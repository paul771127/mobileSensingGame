// 即時戰鬥（ARPG）：敵人直接在地圖上遊蕩 / 追擊，不切換戰鬥畫面。
// 玩家：向前刺 / 橫揮 = 攻擊（力道 = 手勢強度）、手腕上抬 = 格擋（剛好擋到是完美格擋）、
//       技能由感測器直接觸發：喊（shout）、持續哼唱（chant）、轉動（spin）、靜止（steady）、搖（shake）、按住 B 轉身放開（aim）、橫揮（swing）。
// 敵人：蓄力（畫面上有預告）→ 出招：直擊 strike / 範圍 slam / 衝撞 charge / 投射 projectile / 強化 buff / 召喚 summon。
import { SOLID_TILES } from './content.js';
import { evalCond } from './script.js';

import { DIRS as DIRV, facingOf, opposite } from './dir.js';
const ATTACKS = {
  thrust: { range: 1.4, angle: 70, power: 1.0, dur: 0.3, cd: 0.45, onoma: 'ザン！', fx: 'slash' },
  swing:  { range: 1.2, angle: 160, power: 0.8, dur: 0.35, cd: 0.5, onoma: 'ブン！', fx: 'slash' },
};
const BASIC_ENEMY_MOVE = { name: '攻擊', type: 'strike', power: 1.0, onoma: 'ドカッ', fx: 'hit', defend: 'raise' };
const COMBO_WINDOW = 0.9, ATTACK_BUFFER = 0.6;   // 按鍵連段：上一擊出手後 0.9 秒內再按算連段；冷卻中按下會記住（最多 0.6 秒，涵蓋整段冷卻）
const IFRAMES = 0.6, GUARD_DUR = 0.7, PERFECT_GUARD = 0.25, COMPANION_DOWN = 12;
// 玩家操作中的角色（1P = 主角、2P = 隊伍第二人）的戰鬥狀態
const freshFighter = () => ({ attack: null, attackCd: 0, guardT: 0, guardAge: 9, hurtT: 0, charged: false, aim: null, combo: 0, comboAt: -9, buffered: null });

export class Combat {
  constructor(game) {
    this.game = game; this.rng = game.rng;
    this.enemies = []; this.projectiles = []; this.respawns = []; this.seq = 0;
    this.encounter = null;
    this.hero = freshFighter(); this.p2 = freshFighter();
    this.skillCd = {}; this.compCd = {};
    this.sensor = { spinAcc: 0, spinT: 0, shakeN: 0, shakeT: 0, stillT: 0, chantT: 0, micLevel: 0, micAt: -9 };
    this.lastDangerAt = -9;
  }

  // ---------- 地圖 / 生成 ----------
  onMapLoaded() {
    this.enemies = []; this.projectiles = []; this.respawns = [];
    for (const st of [this.hero, this.p2]) { st.attack = null; st.guardT = 0; st.hurtT = 0; st.aim = null; st.buffered = null; }
    if (this.encounter) { this.encounter = null; }
    const m = this.game.map();
    for (const sp of m?.spawns || []) if (evalCond(sp.cond, this.game)) this.spawnEnemy(sp.enemy, sp.x + 0.5, sp.y + 0.5, { spawn: sp });
  }
  spawnEnemy(id, x, y, opts = {}) {
    const def = this.game.content.enemies[id]; if (!def) return null;
    const e = { uid: `e${++this.seq}`, id, def, name: def.name, sprite: def.sprite || id, size: def.size || 1, fly: !!def.fly, boss: !!def.boss,
      x, y, facing: 'down', hp: def.hp, maxHp: def.hp, atk: def.atk, defense: def.def, mag: def.mag || 0,
      speed: def.speed ?? 2.2, aggro: def.aggro ?? 4.5, range: def.range ?? 1.0, windup: def.windup ?? 0.6, cooldown: def.cooldown ?? 1.3,
      alive: true, deadT: 0, state: 'idle', t: 0, move: null, dir: [0, 1], hitT: 0, buffs: {}, atkMul: 1, phaseIdx: 0, moves: def.moves || [{ kind: 'attack', w: 1 }],
      spawn: opts.spawn || null, home: { x, y }, wanderTo: null, nextWander: this.game.now + 1 + this.rng() * 3, specialCd: 0,
      scripted: !!opts.scripted, encounterId: opts.encounterId || null, charge: null };
    this.enemies.push(e);
    return e;
  }
  // 腳本 / 觸發召喚的遭遇：敵人出現在主角前方，全部打倒才算贏
  startEncounter(ids, opts = {}, cb = null) {
    const g = this.game, h = g.world.hero;
    const enc = { id: `enc${++this.seq}`, opts, cb, uids: [], boss: null, at: g.now };
    const at = Array.isArray(opts.at) ? opts.at : [];
    ids.forEach((id, i) => {
      let pos = at[i] ? { x: at[i][0] + 0.5, y: at[i][1] + 0.5 } : this.findSpawnSpot(h.x, h.y, h.facing, 2.6 + i * 0.9, i);
      const e = this.spawnEnemy(id, pos.x, pos.y, { scripted: true, encounterId: enc.id });
      if (e) { e.state = 'chase'; enc.uids.push(e.uid); if (e.boss && !enc.boss) enc.boss = e.uid; }
    });
    this.encounter = enc;
    g.pushFx('encounter', { boss: !!enc.boss });
    g.pushLog(ids.length === 1 ? `${this.game.content.enemies[ids[0]].name} 出現了！` : '敵人出現了！');
  }
  findSpawnSpot(x, y, facing, dist, i) {
    const order = [facing, 'left', 'right', 'up', 'down', opposite(facing)].filter((d, k, a) => DIRV[d] && a.indexOf(d) === k);
    const ok = (px, py) => this.walkable(px, py, false) && this.walkable(px + 0.3, py + 0.3, false) && this.walkable(px - 0.3, py - 0.3, false) && this.walkable(px + 0.3, py - 0.3, false) && this.walkable(px - 0.3, py + 0.3, false);
    for (const dd of [dist, dist * 0.7, 1.3]) for (const d of order) {
      const [dx, dy] = DIRV[d];
      for (const side of [(i % 2 ? 1 : -1) * Math.floor((i + 1) / 2) * 0.9, 0, 0.9, -0.9]) {
        const px = x + dx * dd + (dy !== 0 ? side : 0), py = y + dy * dd + (dx !== 0 ? side : 0);
        if (ok(px, py)) return { x: px, y: py };
      }
    }
    return { x: x + (i + 1) * 0.3, y };
  }
  clearEncounter() {
    if (!this.encounter) return;
    for (const e of this.enemies) if (e.encounterId === this.encounter.id) { e.alive = false; e.deadT = 9; }
    this.encounter = null;
  }

  walkable(x, y, fly) {
    const t = this.game.tileAt(Math.floor(x), Math.floor(y));
    if (fly && t === '~') return true;
    return !SOLID_TILES.has(t);
  }
  moveEntity(e, dx, dy, fly = false, r = 0.3) {
    const can = (x, y) => this.walkable(x - r, y - r, fly) && this.walkable(x + r, y - r, fly) && this.walkable(x - r, y + r, fly) && this.walkable(x + r, y + r, fly);
    let moved = false;
    if (dx && can(e.x + dx, e.y)) { e.x += dx; moved = true; }
    if (dy && can(e.x, e.y + dy)) { e.y += dy; moved = true; }
    return moved;
  }
  // 兩點之間沒有牆（衝撞 / 投射用）
  lineClear(x0, y0, x1, y1, fly = false) {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(d / 0.25));
    for (let i = 1; i <= n; i++) { const k = i / n; if (!this.walkable(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, fly)) return false; }
    return true;
  }
  heroPos() { return this.game.world.hero; }
  // 雙人：fighter = { side, char（隊伍裡的角色）, pos（地圖座標 / 朝向）, st（戰鬥狀態）}；2P 沒上場時只有 1P
  fighters() {
    const g = this.game, w = g.world; if (!w) return [];
    const out = [{ side: 'A', char: w.party[0], pos: w.hero, st: this.hero }];
    if (g.p2Active?.()) out.push({ side: 'B', char: w.party[1], pos: w.p2, st: this.p2 });
    return out;
  }
  resetP2() { this.p2 = freshFighter(); }   // 切回單人：清掉 2P 出招 / 格擋 / 緩衝
  fighter(side = 'A') { return this.fighters().find((f) => f.side === side) || null; }
  fighterOfChar(c) { return this.fighters().find((f) => f.char === c) || null; }
  // 敵人要打誰：活著的玩家裡最近的那個；已經鎖定的目標要近很多才換人，免得來回轉頭
  targetFor(e) {
    const fs = this.fighters().filter((f) => f.char.alive);
    if (!fs.length) return this.fighters()[0];
    const dist = (f) => Math.hypot(f.pos.x - e.x, f.pos.y - e.y);
    let best = fs.reduce((a, b) => (dist(b) < dist(a) ? b : a));
    const cur = fs.find((f) => f.side === e.tgt);
    if (cur && cur !== best && dist(cur) - dist(best) < 1.5) best = cur;
    e.tgt = best.side;
    return best;
  }
  partyPositions() { return this.game.partyPositions(); }
  statOf(c, k) { const base = k === 'atk' ? c.atk * (c.atkMul || 1) : k === 'def' ? (c.defense ?? c.def) : c[k]; const b = c.buffs?.[k]; return base * (b && b.until > this.game.now ? b.mul : 1); }
  damage(attacker, target, skill, mult) {
    const vary = 0.9 + this.rng() * 0.2;
    // 即時制：單發傷害比回合制低，靠連續出手累積（怪物 HP 也相對調高）
    const base = skill.kind === 'mag' ? this.statOf(attacker, 'mag') * 1.6 - this.statOf(target, 'def') * 0.5 : this.statOf(attacker, 'atk') * 1.3 - this.statOf(target, 'def') * 0.7;
    return Math.max(1, Math.round(Math.max(1, base) * (skill.power || 1) * mult * vary));
  }
  heroFacingVec() { const h = this.heroPos(); return DIRV[h.facing] || [0, 1]; }
  nearestEnemy(x, y, maxD = 99, pred = null) {
    let best = null, bd = maxD;
    for (const e of this.enemies) { if (!e.alive || (pred && !pred(e))) continue; const d = Math.hypot(e.x - x, e.y - y); if (d < bd) { bd = d; best = e; } }
    return best;
  }

  // ---------- 主迴圈 ----------
  update(dt) {
    const g = this.game;
    if (!g.world || g.phase !== 'world' || g.paused()) return;
    const now = g.now, hero = g.world.party[0];
    // 1P / 2P 計時器
    for (const H of [this.hero, this.p2]) {
      H.attackCd = Math.max(0, H.attackCd - dt);
      if (H.attack) { H.attack.t += dt; if (H.attack.t >= H.attack.dur) H.attack = null; }
      H.guardT = Math.max(0, H.guardT - dt); H.guardAge += dt; H.hurtT = Math.max(0, H.hurtT - dt);
    }
    for (const f of this.fighters()) { const H = f.st; if (H.buffered != null) { if (now - H.buffered > ATTACK_BUFFER) H.buffered = null; else if (H.attackCd <= 0 && !H.attack) { H.buffered = null; this.comboAttack(f); } } }
    for (const c of g.world.party) {
      if (c.alive) c.mp = Math.min(c.maxMp, c.mp + (g.content.config.mpRegen ?? 0.6) * dt);
      else if (c !== hero) { c.downT = (c.downT || 0) - dt; if (c.downT <= 0) { c.alive = true; c.hp = Math.max(1, Math.round(c.maxHp * 0.3)); g.pushLog(`${c.name} 站起來了`); } }
    }
    for (const k of Object.keys(this.skillCd)) this.skillCd[k] = Math.max(0, this.skillCd[k] - dt);
    // 感測器累積：靜止 → 集中；持續發聲 → 詠唱
    const mv = g.input.move, moving = Math.hypot(mv.x, mv.y) > 0.15;
    const S = this.sensor;
    if (!moving && g.input.still >= 0.8 && now - this.lastDangerAt > 1.0) { S.stillT += dt; if (S.stillT >= 2.0 && this.triggerSkill('steady', g.input.still)) S.stillT = 0.5; } else S.stillT = 0;
    if (now - S.micAt < 0.4 && S.micLevel >= 0.22) { S.chantT += dt; if (S.chantT >= 1.2 && this.triggerSkill('chant', Math.min(1, S.micLevel * 1.5))) S.chantT = 0; } else S.chantT = 0;
    if ((S.spinT -= dt) <= 0) S.spinAcc = 0;
    if ((S.shakeT -= dt) <= 0) S.shakeN = 0;
    // 敵人
    for (const e of this.enemies) this.updateEnemy(e, dt);
    this.enemies = this.enemies.filter((e) => e.alive || (e.deadT += dt) < 1.0);
    // 重生
    for (let i = this.respawns.length - 1; i >= 0; i--) { const r = this.respawns[i]; if (now >= r.at) { this.respawns.splice(i, 1); const d = Math.hypot(r.spawn.x + 0.5 - this.heroPos().x, r.spawn.y + 0.5 - this.heroPos().y); if (d < 5) r.at = now + 5; else this.spawnEnemy(r.spawn.enemy, r.spawn.x + 0.5, r.spawn.y + 0.5, { spawn: r.spawn }); } }
    // 投射物
    this.updateProjectiles(dt);
    // 夥伴 AI
    this.updateCompanions(dt);
    // 遭遇結束
    if (this.encounter) {
      const left = this.enemies.filter((e) => e.alive && e.encounterId === this.encounter.id).length;
      if (left === 0) { const enc = this.encounter; this.encounter = null; g.world.flags.battlesWon = (g.world.flags.battlesWon || 0) + 1; g.pushFx('victory'); g.pushLog('勝利！'); for (const c of g.world.party) if (c.alive) g.setExpr(`pc:${c.id}`, 'smile', 2.5); enc.cb?.('win'); }
    }
  }

  // ---------- 敵人 AI ----------
  updateEnemy(e, dt) {
    if (!e.alive) return;
    const g = this.game, now = g.now, tg = this.targetFor(e), h = tg.pos;
    e.hitT = Math.max(0, e.hitT - dt); e.specialCd = Math.max(0, e.specialCd - dt);
    const dx = h.x - e.x, dy = h.y - e.y, d = Math.hypot(dx, dy) || 0.001;
    const faceTo = (vx, vy) => { e.facing = facingOf(vx, vy, e.facing); };
    switch (e.state) {
      case 'stagger': e.t += dt; if (e.t > 0.9) { e.state = 'recover'; e.t = 0.6; } return;
      case 'windup': {
        e.t += dt;
        if (e.move.type === 'strike') { e.dir = [dx / d, dy / d]; faceTo(dx, dy); }   // 直擊會跟著轉向，衝撞 / 範圍技方向鎖定
        if (d < 2.5) this.lastDangerAt = now;
        if (e.t >= (e.move.windup ?? e.windup)) this.executeMove(e);
        return;
      }
      case 'act': {
        e.t += dt;
        const c = e.charge;
        const step = 11 * dt;
        const ok = this.moveEntity(e, c.dx * step, c.dy * step, e.fly, 0.3);
        if (!c.hit && d < 0.8) { c.hit = true; this.damageSide(tg.side, e, e.move, 1); }
        if (!ok || e.t > 0.55) { e.state = 'recover'; e.t = 0; e.charge = null; }
        return;
      }
      case 'recover': e.t += dt; if (e.t >= e.cooldown) { e.state = 'idle'; e.t = 0; } return;
    }
    const aggro = e.scripted ? 99 : e.aggro;
    if (d <= aggro && tg.char.alive) {
      e.state = 'chase';
      const mv = this.pickUsableMove(e, d);
      if (mv) { e.move = mv; e.state = 'windup'; e.t = 0; e.dir = [dx / d, dy / d]; faceTo(dx, dy); if (mv.type === 'buff' || mv.type === 'summon') e.specialCd = 8; g.pushFx('telegraph', { uid: e.uid, type: mv.type }); return; }
      const stopAt = Math.max(0.6, e.range - 0.15);
      if (d > stopAt) {
        let vx = dx / d, vy = dy / d;
        for (const o of this.enemies) { if (o === e || !o.alive) continue; const ox = e.x - o.x, oy = e.y - o.y, od = Math.hypot(ox, oy); if (od < 0.8 && od > 0) { vx += ox / od * 0.6; vy += oy / od * 0.6; } }
        const L = Math.hypot(vx, vy) || 1;
        const step = Math.min(e.speed * dt, d - stopAt);
        if (!this.moveEntity(e, vx / L * step, vy / L * step, e.fly)) {
          // 被牆擋住：試著只走一軸，再不行就沿牆繞（往垂直方向走）
          if (!(this.moveEntity(e, 0, vy / L * step, e.fly) || this.moveEntity(e, vx / L * step, 0, e.fly))) {
            e.detour ??= (this.rng() < 0.5 ? 1 : -1);
            if (!this.moveEntity(e, -vy / L * step * e.detour, vx / L * step * e.detour, e.fly)) e.detour = -e.detour;
          }
        } else e.detour = null;
        faceTo(vx, vy);
      } else faceTo(dx, dy);
    } else {
      e.state = 'idle';
      if (now >= e.nextWander) { e.nextWander = now + 2 + this.rng() * 3; const r = e.spawn?.r ?? 2.5; e.wanderTo = { x: e.home.x + (this.rng() * 2 - 1) * r, y: e.home.y + (this.rng() * 2 - 1) * r }; }
      if (e.wanderTo) { const wx = e.wanderTo.x - e.x, wy = e.wanderTo.y - e.y, wd = Math.hypot(wx, wy); if (wd < 0.1) e.wanderTo = null; else { const s = Math.min(e.speed * 0.45 * dt, wd); if (!this.moveEntity(e, wx / wd * s, wy / wd * s, e.fly)) e.wanderTo = null; faceTo(wx, wy); } }
    }
  }
  moveDef(e, mv) {
    if (mv.kind !== 'skill') return { ...BASIC_ENEMY_MOVE, range: e.range, windup: e.windup };
    const sk = this.game.content.skills[mv.id]; if (!sk) return { ...BASIC_ENEMY_MOVE, range: e.range, windup: e.windup };
    return { name: sk.name, type: sk.type || (sk.kind === 'buff' ? 'buff' : sk.target === 'allies' ? 'slam' : 'strike'), kind: sk.kind || 'phys', power: sk.power ?? 1, onoma: sk.onoma || 'ドン', fx: sk.fx || 'hit', defend: sk.defend || 'raise',
      range: sk.range ?? e.range, radius: sk.radius ?? 2.2, windup: sk.windup ?? e.windup, buff: sk.buff, summon: sk.summon, id: mv.id };
  }
  pickUsableMove(e, d) {
    const cands = [], h = (this.fighter(e.tgt) || this.fighter('A')).pos;
    for (const mv of e.moves) {
      const md = this.moveDef(e, mv);
      let ok = false;
      switch (md.type) {
        case 'strike': ok = d <= md.range + 0.25; break;
        case 'slam': ok = d <= md.radius * 0.9; break;
        case 'charge': ok = d >= 1.6 && d <= 6.5 && this.lineClear(e.x, e.y, h.x, h.y, e.fly); break;
        case 'projectile': ok = d >= 1.2 && d <= (md.range || 7) && this.lineClear(e.x, e.y, h.x, h.y, true); break;
        case 'buff': ok = e.specialCd <= 0 && !(e.buffs.atk && e.buffs.atk.until > this.game.now); break;
        case 'summon': ok = e.specialCd <= 0 && this.enemies.filter((o) => o.alive && o.summonedBy === e.uid).length < 3; break;
      }
      if (ok) cands.push({ md, w: mv.w || 1 });
    }
    if (!cands.length) return null;
    const total = cands.reduce((s, c) => s + c.w, 0); let r = this.rng() * total;
    for (const c of cands) { r -= c.w; if (r <= 0) return c.md; }
    return cands[0].md;
  }
  executeMove(e) {
    const g = this.game, md = e.move, side = this.fighter(e.tgt) ? e.tgt : 'A', h = this.fighter(side).pos;
    const d = Math.hypot(h.x - e.x, h.y - e.y);
    e.state = 'recover'; e.t = 0;
    switch (md.type) {
      case 'strike': {
        const [fx, fy] = e.dir, dot = ((h.x - e.x) * fx + (h.y - e.y) * fy) / (d || 1);
        if (d <= md.range + 0.45 && dot > 0.2) this.damageSide(side, e, md, 1); else g.pushFx('whiff', { x: e.x, y: e.y });
        g.pushFx('enemyhit', { x: e.x + e.dir[0] * 0.7, y: e.y + e.dir[1] * 0.7, onoma: md.onoma, fx: md.fx });
        break;
      }
      case 'slam': {
        const pos = this.partyPositions();
        g.world.party.forEach((c, i) => { if (!c.alive) return; const cd = Math.hypot(pos[i].x - e.x, pos[i].y - e.y); if (cd <= md.radius) { const f = this.fighterOfChar(c); if (f) this.damageSide(f.side, e, md, 1); else this.damageCompanion(c, pos[i], e, md); } });
        g.pushFx('slam', { x: e.x, y: e.y, radius: md.radius, onoma: md.onoma, fx: md.fx });
        break;
      }
      case 'charge': e.state = 'act'; e.charge = { dx: e.dir[0], dy: e.dir[1], hit: false }; g.pushFx('charge', { uid: e.uid }); break;
      case 'projectile': this.projectiles.push({ id: ++this.seq, x: e.x, y: e.y, dx: e.dir[0], dy: e.dir[1], speed: 6, range: md.range || 7, dist: 0, owner: 'enemy', src: e, md, kind: md.fx || 'orb' }); break;
      case 'buff': if (md.buff) { e.buffs[md.buff.stat] = { mul: md.buff.mul, until: g.now + (md.buff.duration || md.buff.turns * 3 || 8) }; g.pushFx('buff', { x: e.x, y: e.y, onoma: md.onoma }); g.pushLog(`${e.name} 的攻擊力上升了！`); } break;
      case 'summon': { const ids = md.summon || ['slime']; ids.forEach((id, i) => { const p = this.findSpawnSpot(e.x, e.y, ['left', 'right', 'up', 'down'][i % 4], 1.4, i); const m = this.spawnEnemy(id, p.x, p.y, { scripted: e.scripted, encounterId: e.encounterId }); if (m) { m.summonedBy = e.uid; m.state = 'chase'; if (this.encounter && m.encounterId === this.encounter.id) this.encounter.uids.push(m.uid); } }); g.pushFx('summon', { x: e.x, y: e.y, onoma: md.onoma }); g.pushLog(`${e.name} 召喚了手下！`); break; }
    }
  }
  damageHero(e, md, mult) { return this.damageSide('A', e, md, mult); }
  damageSide(side, e, md, mult) {
    const g = this.game, f = this.fighter(side); if (!f) return;
    const hero = f.char, H = f.st, h = f.pos;
    if (!hero.alive || H.hurtT > 0) return;
    let m = mult;
    let guarded = false, perfect = false;
    if (H.guardT > 0) { guarded = true; if (md.type === 'strike' || md.type === 'projectile') { perfect = H.guardAge <= PERFECT_GUARD; m *= perfect ? 0 : 0.3; } else m *= 0.5; }
    const dmg = m === 0 ? 0 : this.damage(e, hero, md, m);
    if (dmg > 0) {
      hero.hp = Math.max(0, hero.hp - dmg); H.hurtT = IFRAMES;
      const dx = h.x - e.x, dy = h.y - e.y, d = Math.hypot(dx, dy) || 1;
      if (g.heroCanStand(h.x + dx / d * 0.4, h.y + dy / d * 0.4)) { h.x += dx / d * 0.4; h.y += dy / d * 0.4; }
      g.pushFx('dmg', { x: h.x, y: h.y, dmg, target: side === 'A' ? 'hero' : 'party', guarded, onoma: guarded ? 'ガキン' : md.onoma });
      g.pushLog(`${side === 'B' ? `${hero.name} ` : ''}${guarded ? '格擋！' : ''}受到 ${dmg} 傷害`);
      if (hero.hp <= 0) {
        hero.alive = false;
        if (side === 'A') g.heroDown();
        else { hero.downT = COMPANION_DOWN; H.attack = null; H.buffered = null; g.pushLog(`${hero.name} 倒下了…${COMPANION_DOWN} 秒後會站起來`); }
      }
    } else {
      g.pushFx('guard', { x: h.x, y: h.y, perfect, side });
      g.pushLog(perfect ? '完美格擋！' : '格擋成功');
      if (perfect) { e.state = 'stagger'; e.t = 0; e.hitT = 0.4; }
    }
  }
  damageCompanion(c, pos, e, md) {
    const g = this.game;
    const dmg = this.damage(e, c, md, 1);
    c.hp = Math.max(0, c.hp - dmg);
    g.pushFx('dmg', { x: pos.x, y: pos.y, dmg, target: 'party' });
    if (c.hp <= 0) { c.alive = false; c.downT = COMPANION_DOWN; g.pushLog(`${c.name} 倒下了…`); }
  }

  // ---------- 投射物 ----------
  updateProjectiles(dt) {
    const g = this.game;
    for (const p of this.projectiles) {
      const step = p.speed * dt; p.x += p.dx * step; p.y += p.dy * step; p.dist += step;
      if (p.dist > p.range || !this.walkable(p.x, p.y, true)) { p.dead = true; g.pushFx('whiff', { x: p.x, y: p.y }); continue; }
      if (p.owner === 'enemy') { const f = this.fighters().find((f) => f.char.alive && Math.hypot(f.pos.x - p.x, f.pos.y - p.y) < 0.5); if (f) { this.damageSide(f.side, p.src, p.md, 1); p.dead = true; } }
      else { const e = this.nearestEnemy(p.x, p.y, 0.55 * 1.2); if (e) { this.hitEnemy(e, this.damage(p.src, e, p.skill, p.mult), p.crit, p.src, p.skill); p.dead = true; } }
    }
    this.projectiles = this.projectiles.filter((p) => !p.dead);
  }

  // ---------- 玩家攻擊 / 格擋 / 技能 ----------
  heroAttack(kind, v = 0.6) { return this.attackBy(this.fighter('A'), kind, v); }
  attackBy(f, kind, v = 0.6) {
    if (!f) return false;
    const g = this.game, H = f.st, h = f.pos, hero = f.char;
    if (!hero.alive || H.attackCd > 0 || H.attack) return false;
    const A = ATTACKS[kind] || ATTACKS.thrust;
    const [fx, fy, near] = this.aimOf(h);
    if (near) h.facing = facingOf(fx, fy, h.facing);
    H.attack = { kind, t: 0, dur: A.dur, dx: fx, dy: fy, range: A.range, angle: A.angle };
    H.attackCd = A.cd;
    let mult = (0.7 + 0.6 * Math.min(1, v)) * A.power * (H.charged ? 2 : 1);
    const crit = v >= 0.85 || H.charged;
    if (v >= 0.85) mult *= 1.4;
    H.charged = false;
    const hits = this.enemiesInCone(h.x, h.y, fx, fy, A.range, A.angle);
    for (const e of hits) this.hitEnemy(e, this.damage(hero, e, { kind: 'phys', power: 1 }, mult), crit, h, { fx: A.fx, onoma: A.onoma });
    g.pushFx('swipe', { x: h.x, y: h.y, dx: fx, dy: fy, atk: kind, range: A.range, angle: A.angle, hit: hits.length > 0, crit, side: f.side });
    if (!hits.length) g.pushFx('whiff', { x: h.x + fx, y: h.y + fy });
    return true;
  }
  // 瞄準輔助：附近（1.8 格內）有敵人就轉向最近的那隻，否則朝面向
  aimOf(h) {
    const near = this.nearestEnemy(h.x, h.y, 1.8);
    if (near) { const fx = near.x - h.x, fy = near.y - h.y, L = Math.hypot(fx, fy) || 1; return [fx / L, fy / L, true]; }
    const [fx, fy] = DIRV[h.facing] || [0, 1]; const L = Math.hypot(fx, fy) || 1; return [fx / L, fy / L, false];
  }
  // 下一擊的預告（畫面上的攻擊範圍）：附近 5 格內有活著的敵人才給
  nextView(f) {
    if (!f || !f.char.alive || !this.nearestEnemy(f.pos.x, f.pos.y, 5)) return null;
    const H = f.st, step = this.game.now - H.comboAt <= COMBO_WINDOW ? (H.combo % 3) + 1 : 1;
    const kind = step === 3 ? 'swing' : 'thrust', A = ATTACKS[kind], [dx, dy, lock] = this.aimOf(f.pos);
    return { kind, step, dx: r2(dx), dy: r2(dy), lock, range: A.range, angle: A.angle, ready: H.attackCd <= 0 && !H.attack };
  }
  attackView(H) { return H.attack ? { kind: H.attack.kind, t: r2(H.attack.t), dur: H.attack.dur, dx: r2(H.attack.dx), dy: r2(H.attack.dy), range: H.attack.range, angle: H.attack.angle, skill: H.attack.skill || null } : null; }
  enemiesInCone(x, y, fx, fy, range, angleDeg) {
    const cos = Math.cos(angleDeg / 2 * Math.PI / 180), out = [];
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dx = e.x - x, dy = e.y - y, d = Math.hypot(dx, dy);
      if (d > range + e.size * 0.35) continue;
      if (d < 0.3 || (dx * fx + dy * fy) / (d || 1) >= cos) out.push(e);
    }
    return out;
  }
  hitEnemy(e, dmg, crit, source, skill = {}) {
    const g = this.game;
    if (!e.alive) return;
    e.hp = Math.max(0, e.hp - dmg); e.hitT = 0.3;
    const sx = source?.x ?? this.heroPos().x, sy = source?.y ?? this.heroPos().y;
    const dx = e.x - sx, dy = e.y - sy, d = Math.hypot(dx, dy) || 1;
    if (!e.boss) this.moveEntity(e, dx / d * 0.35, dy / d * 0.35, e.fly);
    if (e.state === 'windup' && crit && !e.boss) { e.state = 'stagger'; e.t = 0; }
    g.pushFx('dmg', { x: e.x, y: e.y, dmg, crit, target: 'enemy', onoma: skill.onoma || 'ドン', fx: skill.fx || 'hit' });
    if (e.hp <= 0) return this.killEnemy(e);
    const ph = e.def.phases?.[e.phaseIdx];
    if (ph && e.hp / e.maxHp < ph.hpBelow) {
      e.phaseIdx++;
      if (ph.atkMul) e.atkMul *= ph.atkMul;
      if (ph.moves) e.moves = ph.moves;
      if (ph.say) g.showDialog(e.name, ph.say);
      g.pushFx('phase', { x: e.x, y: e.y });
    }
  }
  killEnemy(e) {
    const g = this.game, w = g.world;
    e.alive = false; e.deadT = 0; e.state = 'dead';
    let exp = e.def.exp || 0, gold = e.def.gold || 0;
    g.addGold(gold);
    const alive = w.party.filter((c) => c.alive);
    const ups = [];
    for (const c of alive) ups.push(...g.gainExp(c, exp));
    for (const d of e.def.drops || []) if (this.rng() < d.p) g.giveItem(d.item, d.qty || 1, true);
    w.flags.kills = (w.flags.kills || 0) + 1;
    g.pushFx('kill', { x: e.x, y: e.y, exp, gold, name: e.name, boss: e.boss });
    g.pushLog(`打倒了 ${e.name}！經驗值 +${exp}　金幣 +${gold}`);
    for (const u of ups) g.pushLog(`${u.name} 升到 ${u.lv} 級！${u.learned.length ? `學會了 ${u.learned.join('、')}` : ''}`);
    if (e.spawn && !e.scripted) this.respawns.push({ spawn: e.spawn, at: g.now + (e.spawn.respawn ?? 30) });
  }
  guard(side = 'A') {
    const f = this.fighter(side); if (!f || !f.char.alive) return;
    const H = f.st;
    if (H.guardT > 0 && H.guardAge < 0.3) return;
    H.guardT = GUARD_DUR; H.guardAge = 0; this.game.pushFx('guardup', { x: f.pos.x, y: f.pos.y, side });
  }
  // 按鍵攻擊（A）：連按 = 刺 → 刺 → 橫掃（第三下範圍大、必定會心，可打斷敵人蓄力）。
  // 不會觸發「揮 / 刺」類技能，技能另用手機技能鈕或對應的感測動作。
  attackButton(side = 'A') {
    const f = this.fighter(side); if (!f || !f.char.alive) return false;
    const H = f.st;
    if (H.attackCd > 0 || H.attack) { H.buffered = this.game.now; return true; }
    return this.comboAttack(f);
  }
  comboAttack(f = this.fighter('A')) {
    if (!f) return false;
    const H = f.st, now = this.game.now;
    const step = now - H.comboAt <= COMBO_WINDOW ? (H.combo % 3) + 1 : 1;
    const ok = step === 3 ? this.attackBy(f, 'swing', 0.9) : this.attackBy(f, 'thrust', 0.6);
    if (ok) { H.combo = step; H.comboAt = now; }
    return ok;
  }
  swing(v) { if (!this.triggerSkill('swing', v)) this.heroAttack('swing', v); }
  thrust(v) { if (!this.triggerSkill('thrust', v)) this.heroAttack('thrust', v); }
  mic(level) { const S = this.sensor; S.micLevel = level; S.micAt = this.game.now; if (level >= 0.6) this.triggerSkill('shout', level); }
  spin(deg) { const S = this.sensor; S.spinAcc += Math.abs(deg); S.spinT = 1.0; if (S.spinAcc >= 360 && this.triggerSkill('spin', Math.min(1, S.spinAcc / 540))) S.spinAcc = 0; }
  shake() { const S = this.sensor; S.shakeN++; S.shakeT = 1.2; if (S.shakeN >= 6) { S.shakeN = 0; if (!this.triggerSkill('shake', 1)) { this.hero.charged = true; this.game.pushFx('charged', { x: this.heroPos().x, y: this.heroPos().y }); this.game.pushLog('蓄力完成！下一擊威力加倍'); } } }
  aimStart() { const sk = this.heroSkills().find((s) => s.trigger === 'aim'); if (!sk) return false; this.hero.aim = { skill: sk.id, deg: this.game.input.heading }; return true; }
  aimUpdate(deg) { if (this.hero.aim) this.hero.aim.deg = deg; }
  aimEnd() {
    const a = this.hero.aim; if (!a) return false; this.hero.aim = null;
    const rad = a.deg * Math.PI / 180, dir = [Math.sin(rad), -Math.cos(rad)];   // 0° = 面向螢幕 = 畫面上方
    const h = this.heroPos(); h.facing = facingOf(dir[0], dir[1], h.facing);
    // 有敵人在 ±25° 內就吸附
    const near = this.nearestEnemy(h.x, h.y, 8, (e) => { const dx = e.x - h.x, dy = e.y - h.y, d = Math.hypot(dx, dy) || 1; return (dx * dir[0] + dy * dir[1]) / d > Math.cos(25 * Math.PI / 180); });
    const power = near ? 1 : 0.6;
    const useDir = near ? [(near.x - h.x), (near.y - h.y)] : dir;
    return this.castSkill(this.game.world.party[0], h, this.game.content.skills[a.skill], power, useDir);
  }
  heroSkills(side = 'A') { const f = this.fighter(side); if (!f) return []; return f.char.skills.map((id) => ({ id, ...this.game.content.skills[id] })).filter((s) => s.name); }
  triggerSkill(trigger, power, dir = null) {
    const hero = this.game.world.party[0]; if (!hero.alive) return false;
    for (const sk of this.heroSkills()) {
      if (sk.trigger !== trigger) continue;
      if (this.skillCd[`${hero.id}:${sk.id}`] > 0 || hero.mp < (sk.mp || 0)) continue;
      return this.castSkill(hero, this.heroPos(), sk, power, dir);
    }
    return false;
  }
  useSkill(index, power = 0.7, side = 'A') {
    const f = this.fighter(side); if (!f) return false;
    const sk = this.heroSkills(side)[index]; if (!sk) return false;
    const hero = f.char, h = f.pos;
    if (sk.trigger === 'shake') { f.st.charged = true; this.game.pushFx('charged', { x: h.x, y: h.y }); return true; }
    if (sk.trigger === 'aim') { const near = this.nearestEnemy(h.x, h.y, 8); return this.castSkill(hero, h, sk, power, near ? [near.x - h.x, near.y - h.y] : DIRV[h.facing] || [0, 1]); }
    return this.castSkill(hero, h, sk, power, null);
  }
  castSkill(caster, pos, sk, power, dir) {
    const g = this.game, key = `${caster.id}:${sk.id}`;
    if (!sk || !caster.alive) return false;
    if ((this.skillCd[key] || 0) > 0) return false;
    const cf = this.fighterOfChar(caster);
    if (caster.mp < (sk.mp || 0)) { if (cf) { g.pushFx('nomp', { side: cf.side }); g.pushLog(`${cf.side === 'B' ? `${caster.name}：` : ''}魔力不夠！`); } return false; }
    caster.mp -= sk.mp || 0;
    this.skillCd[key] = sk.cooldown ?? 1.5;
    const mult = 0.6 + 0.8 * Math.min(1, power), crit = power >= 0.85;
    let [fx, fy] = dir || (cf ? DIRV[cf.pos.facing] || [0, 1] : [0, -1]);
    const L = Math.hypot(fx, fy) || 1; fx /= L; fy /= L;
    const shape = sk.shape || (sk.target === 'enemies' ? 'circle' : sk.target === 'enemy' ? 'cone' : sk.target);
    if (cf) { cf.st.attack = { kind: sk.trigger || 'skill', t: 0, dur: 0.4, dx: fx, dy: fy, range: sk.range || 1.4, angle: sk.angle || 120, skill: sk.name }; cf.st.attackCd = Math.max(cf.st.attackCd, 0.3); }
    g.pushLog(`${caster.name} 使出 ${sk.name}！`);
    if (sk.kind === 'phys' || sk.kind === 'mag') {
      if (shape === 'projectile') { this.projectiles.push({ id: ++this.seq, x: pos.x, y: pos.y, dx: fx, dy: fy, speed: sk.speed || 7, range: sk.range || 7, dist: 0, owner: 'party', src: caster, skill: sk, mult: mult * (crit ? 1.35 : 1), crit, kind: sk.fx || 'fire' }); }
      else {
        const targets = shape === 'circle' ? this.enemies.filter((e) => e.alive && Math.hypot(e.x - pos.x, e.y - pos.y) <= (sk.radius || 2)) : this.enemiesInCone(pos.x, pos.y, fx, fy, sk.range || 1.4, sk.angle || 120);
        for (const e of targets) this.hitEnemy(e, this.damage(caster, e, sk, mult * (crit ? 1.35 : 1)), crit, caster, sk);
        g.pushFx('skillfx', { x: pos.x, y: pos.y, dx: fx, dy: fy, fx: sk.fx, onoma: sk.onoma, shape, radius: sk.radius || 2, range: sk.range || 1.4, hits: targets.length });
      }
    } else if (sk.kind === 'heal') {
      const list = sk.target === 'allies' ? g.world.party.filter((c) => c.alive) : sk.target === 'ally' ? [g.world.party.find((c) => c.alive && c.hp / c.maxHp < 0.99) || g.world.party[0]] : [caster];
      const posList = this.partyPositions();
      for (const c of list) { const h = Math.round(c.maxHp * (sk.power || 0.3) * Math.min(1.6, mult)); const real = Math.min(h, c.maxHp - c.hp); c.hp += real; const i = g.world.party.indexOf(c); g.pushFx('heal', { x: posList[i]?.x ?? pos.x, y: posList[i]?.y ?? pos.y, heal: real, onoma: sk.onoma }); }
    } else if (sk.kind === 'buff') {
      if (sk.buff) { const who = sk.buff.who === 'self' ? [caster] : g.world.party.filter((c) => c.alive); for (const c of who) c.buffs[sk.buff.stat] = { mul: sk.buff.mul, until: g.now + (sk.buff.duration || (sk.buff.turns || 3) * 3) }; g.pushLog(`${sk.buff.who === 'self' ? caster.name : '全隊'}的攻擊力上升了！`); }
      if (sk.power > 0) { const targets = this.enemies.filter((e) => e.alive && Math.hypot(e.x - pos.x, e.y - pos.y) <= (sk.radius || 3)); for (const e of targets) this.hitEnemy(e, Math.max(1, Math.round(this.statOf(caster, 'mag') * 1.6 * sk.power * mult)), crit, caster, sk); }
      g.pushFx('skillfx', { x: pos.x, y: pos.y, fx: sk.fx, onoma: sk.onoma, shape: 'circle', radius: sk.radius || 3, hits: 0 });
    }
    return true;
  }

  // ---------- 夥伴 AI ----------
  updateCompanions(dt) {
    const g = this.game, party = g.world.party, pos = this.partyPositions(), hero = party[0];
    for (let i = 1; i < party.length; i++) {
      const c = party[i]; if (!c.alive || this.fighterOfChar(c)) continue;   // 2P 操作中的角色不用 AI
      const p = pos[i];
      this.compCd[c.id] = Math.max(0, (this.compCd[c.id] || 0) - dt);
      if (this.compCd[c.id] > 0) continue;
      const skills = c.skills.map((id) => ({ id, ...g.content.skills[id] }));
      const heal = skills.find((s) => s.kind === 'heal');
      if (heal && hero.hp / hero.maxHp < 0.45 && c.mp >= (heal.mp || 0)) { if (this.castSkill(c, p, heal, 0.8, null)) { this.compCd[c.id] = 6; continue; } }
      const target = this.nearestEnemy(p.x, p.y, 6.5);
      if (!target) continue;
      const atkSk = skills.filter((s) => (s.kind === 'mag' || s.kind === 'phys') && c.mp >= (s.mp || 0)).sort((a, b) => (b.power || 0) - (a.power || 0))[0];
      if (atkSk) { const d = [target.x - p.x, target.y - p.y]; if (this.castSkill(c, p, atkSk, 0.75, d)) { this.compCd[c.id] = 2.6; continue; } }
      // 沒魔力：普通攻擊近身敵人
      const dd = Math.hypot(target.x - p.x, target.y - p.y);
      if (dd < 1.4) { this.hitEnemy(target, this.damage(c, target, { kind: 'phys', power: 0.8 }, 1), false, c, { fx: 'slash', onoma: 'ペシ' }); this.compCd[c.id] = 1.2; }
    }
  }

  // ---------- 快照 ----------
  skillView(side) {
    const f = this.fighter(side); if (!f) return [];
    const c = f.char;
    return this.heroSkills(side).map((s) => ({ id: s.id, name: s.name, trigger: s.trigger, mp: s.mp || 0, cd: r2(this.skillCd[`${c.id}:${s.id}`] || 0), ready: (this.skillCd[`${c.id}:${s.id}`] || 0) <= 0 && c.mp >= (s.mp || 0) && c.alive, desc: s.desc || '' }));
  }
  view() {
    const g = this.game, H = this.hero, hero = g.world.party[0];
    const enc = this.encounter, boss = enc?.boss ? this.enemies.find((e) => e.uid === enc.boss) : null;
    return {
      enemies: this.enemies.map((e) => ({ uid: e.uid, id: e.id, name: e.name, sprite: e.sprite, x: r3(e.x), y: r3(e.y), facing: e.facing, hp: e.hp, maxHp: e.maxHp, alive: e.alive, size: e.size, fly: e.fly, boss: e.boss, state: e.state, hit: e.hitT > 0,
        windup: e.state === 'windup' && e.move ? { type: e.move.type, t: r2(e.t), dur: e.move.windup ?? e.windup, radius: e.move.radius, range: e.move.range, dx: r2(e.dir[0]), dy: r2(e.dir[1]) } : null,
        charging: e.state === 'act', buffed: !!(e.buffs.atk && e.buffs.atk.until > g.now) })),
      projectiles: this.projectiles.map((p) => ({ id: p.id, x: r3(p.x), y: r3(p.y), kind: p.kind, owner: p.owner })),
      hero: { attack: this.attackView(H), next: this.nextView(this.fighter('A')),
        guard: H.guardT > 0, hurt: H.hurtT > 0, charged: H.charged, aim: H.aim ? { deg: r2(H.aim.deg) } : null },
      encounter: enc ? { boss: boss ? { name: boss.name, hp: boss.hp, maxHp: boss.maxHp } : null, remaining: this.enemies.filter((e) => e.alive && e.encounterId === enc.id).length } : null,
      skills: this.skillView('A'),
      p2: (() => { const f = this.fighter('B'); if (!f) return null; const P = f.st; return { attack: this.attackView(P), next: this.nextView(f), guard: P.guardT > 0, hurt: P.hurtT > 0, charged: P.charged }; })(),
      skills2: this.skillView('B'),
    };
  }
}
function r2(v) { return Math.round(v * 100) / 100; }
function r3(v) { return Math.round(v * 1000) / 1000; }
