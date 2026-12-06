// 手機體感 RPG 伺服器端：世界地圖移動、NPC、觸發、劇情腳本、感測器挑戰、即時戰鬥（ARPG，見 combat.js）、選單、存檔。
// 內容（劇情 / 地圖 / 角色 / 敵人）全部來自 content/*.json；這個檔案只有規則與狀態。
// 座標：地圖格子 (c, r)，角色位置為連續座標，格子 (c, r) 佈滿 [c, c+1) × [r, r+1)。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadContent, SOLID_TILES, lookOf } from './content.js';
import { EXPRESSIONS } from '../../public/rpg/avatar.js';
import { Challenge, CHALLENGES } from './challenge.js';
import { ScriptRunner, evalCond } from './script.js';
import { Combat } from './combat.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_SAVE_DIR = path.join(__dirname, '..', '..', 'saves', 'rpg');
const HERO_R = 0.3;
import { DIRS, CARDINAL, facingOf, opposite, normalizeFacing, frontCells } from './dir.js';
const SAVE_VERSION = 1;
const DEFAULT_NAME = '阿爾';

let sharedContent = null;
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

export class RpgGame {
  // opts.content：測試可注入內容；opts.saveDir：存檔資料夾（null = 不寫檔）；opts.seed：固定亂數
  constructor(opts = {}) {
    this.opts = { saveDir: DEFAULT_SAVE_DIR, seed: null, content: null, ...opts };
    this.content = this.opts.content || (sharedContent ||= loadContent());
    this.rng = this.opts.seed != null ? mulberry32(this.opts.seed) : Math.random;
    this.players = { A: this.newPlayer('A'), B: this.newPlayer('B') };
    this.cid = null;
    this.exprs = new Map();   // 表情：'pc:<id>' / 'npc:<id>' → { expr, until }（until = Infinity 表示直到改回）
    this.combat = new Combat(this);
    this.coop = true;   // 遊玩人數：雙人 = 第二支手機操作隊伍第二人；單人 = 夥伴由電腦操作。整個房間共用，換新遊戲 / 讀檔也保留
    this.resetMatch();
  }

  // ---------- 與 index.js 的共同介面 ----------
  newPlayer(side) { return { side, connected: false, name: '', kb: false, bot: false }; }
  setConnected(side, on, name, kb = false) {
    const p = this.players[side]; if (!p) return;
    p.connected = !!on; p.kb = on ? !!kb : false; if (on && name) p.name = name;
    if (side === 'B' && !on) { if (this.world) this.world.p2 = null; this.input2 = { move: { x: 0, y: 0 }, moveEasing: false }; }
    if (on && !kb) for (const s of ['A', 'B']) if (s !== side && this.players[s].kb) { this.players[s].connected = false; this.players[s].kb = false; }
  }
  // 隨時切換單人 / 雙人（1P 的選單或設定、2P 自己的「加入 / 退出」都可以）
  setCoop(on, side = 'A') {
    on = !!on; if (this.coop === on) return false;
    this.coop = on;
    if (!on) { if (this.world) this.world.p2 = null; this.input2 = { move: { x: 0, y: 0 }, moveEasing: false }; this.combat.resetP2(); }
    const c2 = this.world?.party?.[1], who = c2 ? c2.name : '隊伍第二人';
    const p2here = this.players.B.connected && !this.players.B.kb;
    this.pushLog(on ? (p2here ? `雙人模式：2P 操作${who}` : '雙人模式：第二支手機掃 QR 就是 2P') : `單人模式：${who}交給電腦`);
    this.pushFx('coop', { on, by: side });
    return true;
  }
  coopLabel() {
    const c2 = this.world?.party?.[1], p2here = this.players.B.connected && !this.players.B.kb;
    if (!this.coop) return `單人　${c2 ? `${c2.name}由電腦操作　` : ''}（選這裡切成雙人）`;
    return `雙人　${p2here ? (c2 ? `2P 操作${c2.name}` : '2P 已連線，等夥伴加入') : '第二支手機掃 QR 加入'}　（選這裡切成單人）`;
  }
  setBot() { /* 單人 RPG 沒有電腦搭檔 */ }
  // 存檔跟著 1P 的手機；2P 的手機不改存檔對象
  setClient(side, cid) { if (side === 'B') return; if (cid) { this.cid = String(cid).slice(0, 40); if (this.phase === 'title') this.openTitleMenu(); } }
  hasController() { return this.players.A.connected || this.players.B.connected; }

  resetMatch() {
    this.now = 0;
    this.phase = 'title';        // title | world | gameover | ending
    this.world = null; this.demo = false;
    this.script = null; this.challenge = null; this.challengeCb = null;
    this.menu = null; this.dialog = null; this.dialogSeq = 0; this.titleCard = null; this.fade = null; this.prompt = null;
    this.fx = []; this.fxSeq = 0; this.logs = []; this.logSeq = 0; this.music = 'title';
    this.input = { move: { x: 0, y: 0 }, mic: { level: 0, pitch: null, at: -9 }, heading: 0, still: 1, attackMode: 'button' };
    this.input2 = { move: { x: 0, y: 0 }, moveEasing: false };   // 2P 的手機輸入
    this.nav = { dir: null, nextAt: 0 };
    this.mapRev = 0; this.insideTriggers = new Set(); this.ending = null;
    this.combat?.onMapLoaded();
    this.openTitleMenu();
  }

  // ---------- 標題 ----------
  openTitleMenu() {
    const has = this.hasSave();
    this.menu = { kind: 'title', title: this.content.config.title, sub: this.content.config.subtitle, cursor: has ? 1 : 0, canCancel: false, items: [
      { text: '新遊戲', sub: '從誕生開始' },
      { text: '繼續冒險', sub: has ? '讀取這支手機的記錄' : '沒有記錄', disabled: !has },
      { text: '試玩戰鬥', sub: '直接在野外和敵人打一場，測試感測器' },
      { text: () => `遊玩人數：${this.coop ? '雙人' : '單人'}`, sub: () => this.coopLabel() },
    ], onPick: (i) => { if (i === 0) this.newGame(); else if (i === 1) this.loadGame(); else if (i === 2) this.demoBattle(); else this.setCoop(!this.coop); } };
  }
  newGame() {
    this.exprs.clear();
    const cfg = this.content.config;
    this.phase = 'world'; this.menu = null; this.music = null;
    this.world = {
      mapId: null, hero: { x: 0, y: 0, facing: 'down', moving: false, anim: 0 }, trail: [],
      flags: {}, party: [this.makeChar(cfg.heroId)], inventory: {}, gold: 0,
      opened: [], onceDone: [], npcState: {}, respawn: null, playTime: 0, steps: 0, saves: 0,
    };
    this.loadMap(cfg.startMap, cfg.startPos.x, cfg.startPos.y);
    this.world.respawn = { mapId: cfg.startMap, x: cfg.startPos.x, y: cfg.startPos.y };
    this.runScript(cfg.startScript);
  }
  demoBattle() {
    const cfg = this.content.config;
    this.newGame(); this.script = null; this.dialog = null; this.titleCard = null; this.demo = true;
    const hero = this.world.party[0]; hero.name = '勇者';
    for (let i = 0; i < 4; i++) this.levelUp(hero);
    const ids = Object.keys(this.content.characters).filter((id) => id !== cfg.heroId);
    if (ids[0]) { this.joinParty(ids[0]); for (let i = 0; i < 4; i++) this.levelUp(this.world.party[1]); }
    this.giveItem('herb', 3); this.giveItem('ether', 2);
    const wild = Object.values(this.content.maps).filter((m) => m.spawns?.length);
    const demoMap = wild.find((m) => m.theme === 'field') || wild.sort((a, b) => b.spawns.length - a.spawns.length)[0] || this.content.maps[cfg.startMap];
    this.loadMap(demoMap.id, demoMap.spawn.x, demoMap.spawn.y);
    this.combat.enemies = []; this.combat.respawns = [];   // 試玩只留腳本生成的那幾隻
    const pool = Object.entries(this.content.enemies).filter(([, e]) => !e.boss).map(([id]) => id);
    const ids2 = [pool[0], pool[1 % pool.length], pool[2 % pool.length]].filter(Boolean);
    this.startEncounter(ids2, { canFlee: true }, () => { this.pushLog('試玩結束：按 M 回到標題，或繼續在野外走走'); });
  }

  // ---------- 角色 ----------
  makeChar(id) {
    const d = this.content.characters[id];
    const s = d.stats;
    return { id, name: d.name, title: d.title || '', sprite: d.sprite || id, portrait: d.portrait || id, look: lookOf(this.content, d, id), attack: d.attack || 'thrust', weapon: d.weapon || '',
      lv: 1, exp: 0, hp: s.hp, maxHp: s.hp, mp: s.mp, maxMp: s.mp, atk: s.atk, def: s.def, spd: s.spd, mag: s.mag,
      skills: (d.skills || []).filter((x) => x.lv <= 1).map((x) => x.id), buffs: {}, alive: true, defending: false };
  }
  expToNext(lv) { return Math.round(15 * Math.pow(lv, 1.6)); }
  gainExp(c, exp) {
    c.exp += exp; const ups = [];
    while (c.exp >= this.expToNext(c.lv)) { c.exp -= this.expToNext(c.lv); ups.push(this.levelUp(c)); }
    return ups;
  }
  levelUp(c) {
    const d = this.content.characters[c.id], g = d.growth || {};
    c.lv++;
    const grow = (k, stat) => { const v = Math.round((g[k] || 0) * c.lv) - Math.round((g[k] || 0) * (c.lv - 1)); c[stat] += v; return v; };
    c.maxHp += Math.round(g.hp || 0); c.hp = Math.min(c.maxHp, c.hp + Math.round(g.hp || 0));
    c.maxMp += Math.round(g.mp || 0); c.mp = Math.min(c.maxMp, c.mp + Math.round(g.mp || 0));
    grow('atk', 'atk'); grow('def', 'def'); grow('spd', 'spd'); grow('mag', 'mag');
    const learned = [];
    for (const s of d.skills || []) if (s.lv === c.lv && !c.skills.includes(s.id)) { c.skills.push(s.id); learned.push(this.content.skills[s.id].name); }
    this.pushFx('levelup', { who: c.id });
    return { id: c.id, name: c.name, lv: c.lv, learned };
  }
  joinParty(id) {
    if (!this.world || this.world.party.some((c) => c.id === id)) return;
    this.world.party.push(this.makeChar(id));
    this.pushFx('join', { who: id }); this.pushLog(`${this.content.characters[id].name} 加入了隊伍！`);
  }
  leaveParty(id) { if (!this.world) return; const i = this.world.party.findIndex((c) => c.id === id); if (i > 0) this.world.party.splice(i, 1); }
  healParty() { for (const c of this.world.party) { c.hp = c.maxHp; c.mp = c.maxMp; c.alive = true; c.buffs = {}; } }
  damageParty(n) { for (const c of this.world.party) if (c.alive) c.hp = Math.max(1, c.hp - n); this.pushFx('hurt'); }
  itemCount(id) { return this.world?.inventory[id] || 0; }
  giveItem(id, qty = 1, announce = false) {
    if (!this.world || !this.content.items[id]) return;
    this.world.inventory[id] = (this.world.inventory[id] || 0) + qty;
    const name = this.content.items[id].name;
    this.pushLog(`獲得 ${name} ×${qty}`);
    if (announce) this.pushFx('item', { text: `獲得 ${name}${qty > 1 ? ` ×${qty}` : ''}` });
  }
  takeItem(id, qty = 1) { if (!this.world) return; this.world.inventory[id] = Math.max(0, (this.world.inventory[id] || 0) - qty); if (!this.world.inventory[id]) delete this.world.inventory[id]; }
  addGold(n) { if (!this.world) return; this.world.gold = Math.max(0, this.world.gold + Math.round(n)); }
  setFlag(name, value) {
    if (!this.world) return;
    this.world.flags[name] = value;
    const map = this.map();
    if (map?.overrides?.some((o) => o.flag === name)) this.mapRev++;
  }
  setRespawn() { if (this.world) this.world.respawn = { mapId: this.world.mapId, x: Math.floor(this.world.hero.x), y: Math.floor(this.world.hero.y) }; }

  // ---------- 文字 ----------
  template(s, vars = {}) {
    return s.replace(/\{(\w+)\}/g, (_, k) => {
      if (k === 'hero') return this.world?.party[0]?.name ?? '';
      if (k in vars) { const v = vars[k]; return typeof v === 'number' ? String(Math.round(v * 100) / 100) : String(v); }
      if (k === 'gold') return String(this.world?.gold ?? 0);
      const f = this.world?.flags[k]; return f == null ? '' : String(f);
    });
  }

  // ---------- 地圖 ----------
  map() { return this.world ? this.content.maps[this.world.mapId] : null; }
  loadMap(mapId, x, y) {
    const w = this.world, m = this.content.maps[mapId];
    if (!m) throw new Error(`地圖 ${mapId} 不存在`);
    w.mapId = mapId;
    w.hero.x = x + 0.5; w.hero.y = y + 0.5; w.hero.moving = false;
    w.trail = []; w.p2 = null;   // 2P 換地圖後重新出現在主角身後
    this.npcs = (m.npcs || []).map((n) => {
      const saved = w.npcState[`${mapId}:${n.id}`];
      return { def: n, id: n.id, x: saved?.x ?? n.x, y: saved?.y ?? n.y, facing: normalizeFacing(saved?.facing ?? n.facing), move: null, nextMoveAt: this.now + 1 + this.rng() * 3, emote: null };
    });
    this.insideTriggers = new Set();
    this.mapRev++;
    this.music = m.music || null;
    this.combat.onMapLoaded();
  }
  tileAt(c, r) {
    const m = this.map(); if (!m) return '#';
    if (c < 0 || r < 0 || c >= m.w || r >= m.h) return '#';
    for (const o of m.overrides || []) if (o.x === c && o.y === r && this.world.flags[o.flag]) return o.tile;
    return m.tiles[r][c];
  }
  tilesWithOverrides() {
    const m = this.map(); if (!m) return [];
    const rows = m.tiles.map((row) => row.split(''));
    for (const o of m.overrides || []) if (this.world.flags[o.flag]) rows[o.y][o.x] = o.tile;
    return rows.map((r) => r.join(''));
  }
  mapView() {
    const m = this.map(); if (!m) return null;
    return { id: m.id, rev: this.mapRev, name: this.template(m.name || m.id), theme: m.theme || 'field', w: m.w, h: m.h, tiles: this.tilesWithOverrides(), music: m.music || null };
  }
  visibleNpcs() { return this.npcs.filter((n) => evalCond(n.def.cond, this)); }
  visibleObjects() { const m = this.map(); return (m?.objects || []).filter((o) => evalCond(o.cond, this) && !(o.kind === 'chest' && this.world.opened.includes(o.id) && o.hideWhenOpened)); }
  blockedAt(c, r, { ignoreHero = false } = {}) {
    if (SOLID_TILES.has(this.tileAt(c, r))) return true;
    for (const n of this.visibleNpcs()) { const [nx, ny] = n.move ? [n.move.tx, n.move.ty] : [n.x, n.y]; if (nx === c && ny === r) return true; if (n.move && n.x === c && n.y === r) return true; }
    for (const o of this.visibleObjects()) if (o.x === c && o.y === r && (o.kind === 'chest' || o.kind === 'gate')) return true;
    if (!ignoreHero && this.world) { const h = this.world.hero; if (Math.floor(h.x) === c && Math.floor(h.y) === r) return true; }
    return false;
  }
  heroCanStand(x, y) {
    const cells = new Set();
    for (const dx of [-HERO_R, HERO_R]) for (const dy of [-HERO_R, HERO_R]) cells.add(`${Math.floor(x + dx)},${Math.floor(y + dy)}`);
    for (const k of cells) { const [c, r] = k.split(',').map(Number); if (this.blockedAt(c, r, { ignoreHero: true })) return false; }
    return true;
  }

  // ---------- 主迴圈 ----------
  update(dt) {
    this.now += dt;
    if (this.world) this.world.playTime += dt;
    this.updateFade(dt);
    this.updateNav();
    if (this.titleCard) { this.titleCard.t += dt; if (this.titleCard.t > 2.6) this.closeTitle(); }
    if (this.challenge) {
      const ch = this.challenge;
      if (!ch.done) ch.update(dt);
      if (ch.done) { ch.doneAt ??= this.now; if (this.now - ch.doneAt > 0.9) { const cb = this.challengeCb; this.challenge = null; this.challengeCb = null; cb?.(ch); } }
    }
    if (this.script?.waiting?.kind === 'wait' && this.now >= this.script.waiting.until) this.script.resume();
    if (this.phase === 'world') { this.updateWorld(dt); this.combat.update(dt); }
    this.fx = this.fx.filter((f) => this.now - f.t < 3);
  }
  busy() { return !!(this.fade || this.script || this.menu || this.challenge || this.dialog || this.titleCard || this.prompt); }
  // 暫停世界（敵人 / 主角都不動）：對話、選單、挑戰…；腳本正在等一場戰鬥結束時不算暫停
  paused() { return !!(this.fade || this.menu || this.challenge || this.dialog || this.titleCard || this.prompt || (this.script && this.script.waiting?.kind !== 'battle')); }
  inFight() { return !!this.combat.encounter; }
  updateWorld(dt) {
    const w = this.world, h = w.hero;
    if (this.paused()) { h.moving = false; this.updateP2(dt, true); this.updateNpcs(dt, true); return; }
    const mv = this.input.move;
    const mag = Math.hypot(mv.x, mv.y);
    h.moving = false;
    if (mag > 0.08) {
      const speed = this.content.config.walkSpeed || 3.6;
      const k = Math.min(1, mag);
      const vx = mv.x / mag * k * speed, vy = mv.y / mag * k * speed;
      const x0 = h.x, y0 = h.y;
      if (this.heroCanStand(h.x + vx * dt, h.y)) h.x += vx * dt;
      if (this.heroCanStand(h.x, h.y + vy * dt)) h.y += vy * dt;
      const moved = Math.hypot(h.x - x0, h.y - y0);
      if (!this.input.moveEasing) h.facing = facingOf(mv.x, mv.y, h.facing);   // 8 方向，含遲滯；回正途中不改
      if (moved > 1e-4) {
        h.moving = true; h.anim += moved;
        w.steps += moved;
        const last = w.trail[0];
        if (!last || Math.hypot(last.x - h.x, last.y - h.y) > 0.12) { w.trail.unshift({ x: h.x, y: h.y, facing: h.facing }); if (w.trail.length > 60) w.trail.pop(); }
        if (this.checkPortal()) return;
        this.checkTriggers();
      }
    } else this.insideTriggersRefresh();
    this.updateP2(dt, false);
    this.updateNpcs(dt, false);
  }
  // ---------- 雙人：2P 操作隊伍第二人 ----------
  // 條件：第二支手機連著（不是鍵盤）、在地圖上、隊伍至少兩人。夥伴還沒加入時 2P 等待。
  p2Wanted() { const w = this.world; return !!(w && this.coop && this.phase === 'world' && this.players.B.connected && !this.players.B.kb && w.party.length >= 2); }
  p2Active() { return this.p2Wanted() && !!this.world.p2; }
  // 2P 能走的範圍：以主角為中心的橢圓（約一個畫面），走不出鏡頭
  p2Leash(x, y) { const h = this.world.hero; return Math.hypot((x - h.x) / 6, (y - h.y) / 3.6); }
  updateP2(dt, paused) {
    const w = this.world;
    if (!this.p2Wanted()) { w.p2 = null; return; }
    if (!w.p2) { const at = this.partyPositions(true)[1]; w.p2 = { x: at.x, y: at.y, facing: at.facing || w.hero.facing, moving: false, anim: 0 }; }
    const p = w.p2, c = w.party[1];
    p.moving = false;
    if (paused) return;
    const mv = this.input2.move, mag = Math.hypot(mv.x, mv.y);
    if (c.alive && mag > 0.08) {
      const speed = (this.content.config.walkSpeed || 3.6) * Math.min(1, mag);
      const vx = mv.x / mag * speed * dt, vy = mv.y / mag * speed * dt, x0 = p.x, y0 = p.y;
      const ok = (x, y) => this.heroCanStand(x, y) && (this.p2Leash(x, y) <= 1 || this.p2Leash(x, y) < this.p2Leash(p.x, p.y));
      if (ok(p.x + vx, p.y)) p.x += vx;
      if (ok(p.x, p.y + vy)) p.y += vy;
      if (!this.input2.moveEasing) p.facing = facingOf(mv.x, mv.y, p.facing);
      const moved = Math.hypot(p.x - x0, p.y - y0);
      if (moved > 1e-4) { p.moving = true; p.anim += moved; }
    }
    // 主角走遠了：把 2P 拉回畫面內；被牆擋住或差太遠就直接傳到主角身後
    const L = this.p2Leash(p.x, p.y);
    if (L > 1) {
      const h = w.hero, dx = h.x - p.x, dy = h.y - p.y, d = Math.hypot(dx, dy) || 1, step = (this.content.config.walkSpeed || 3.6) * 1.2 * dt;
      const nx = p.x + dx / d * step, ny = p.y + dy / d * step;
      if (L < 1.8 && this.heroCanStand(nx, ny)) { p.x = nx; p.y = ny; p.moving = true; p.anim += step; p.facing = facingOf(dx, dy, p.facing); }
      else { const at = this.partyPositions(true)[1]; p.x = at.x; p.y = at.y; }
    }
  }
  checkPortal() {
    const m = this.map(), h = this.world.hero;
    const c = Math.floor(h.x), r = Math.floor(h.y);
    const p = (m.portals || []).find((p) => p.x === c && p.y === r && evalCond(p.cond, this));
    if (!p) return false;
    if (this.inFight() && !this.combat.encounter.opts.canFlee) { if (this.now - (this.lastNoFleeAt || -9) > 2) { this.lastNoFleeAt = this.now; this.pushLog('戰鬥中無法離開！'); this.pushFx('nope', {}); } return false; }
    if (this.inFight()) { this.combat.clearEncounter(); this.pushLog('逃走了…'); }
    this.warpTo(p.to, p.tx, p.ty);
    return true;
  }
  insideTriggersRefresh() {
    const m = this.map(), h = this.world.hero;
    for (const t of m.triggers || []) { const inside = h.x >= t.x && h.x < t.x + (t.w || 1) && h.y >= t.y && h.y < t.y + (t.h || 1); if (!inside) this.insideTriggers.delete(t.id); }
  }
  checkTriggers() {
    const m = this.map(), h = this.world.hero;
    if (this.script || this.inFight()) return;   // 戰鬥中 / 劇情中跑來跑去不會再觸發別的劇情
    for (const t of m.triggers || []) {
      const inside = h.x >= t.x && h.x < t.x + (t.w || 1) && h.y >= t.y && h.y < t.y + (t.h || 1);
      if (!inside) { this.insideTriggers.delete(t.id); continue; }
      if (this.insideTriggers.has(t.id)) continue;
      this.insideTriggers.add(t.id);
      const onceKey = `${m.id}:${t.id}`;
      if (t.once && this.world.onceDone.includes(onceKey)) continue;
      if (!evalCond(t.cond, this)) continue;
      if (t.once) this.world.onceDone.push(onceKey);
      this.world.hero.moving = false;
      this.runScript(t.script);
      return;
    }
  }
  updateNpcs(dt, frozen) {
    for (const n of this.npcs) {
      if (n.move) {
        n.move.t += dt;
        if (n.move.t >= n.move.dur) { n.x = n.move.tx; n.y = n.move.ty; n.move = null; this.world.npcState[`${this.world.mapId}:${n.id}`] = { x: n.x, y: n.y, facing: n.facing }; }
        continue;
      }
      if (frozen || n.def.behavior !== 'wander' || this.now < n.nextMoveAt) continue;
      n.nextMoveAt = this.now + 1.5 + this.rng() * 3;
      const d = CARDINAL[Math.floor(this.rng() * 4)];   // NPC 走格子，只走正向
      const [dx, dy] = DIRS[d];
      const tx = n.x + dx, ty = n.y + dy;
      n.facing = d;
      if (Math.abs(tx - n.def.x) > 2 || Math.abs(ty - n.def.y) > 2) continue;
      if (this.blockedAt(tx, ty)) continue;
      const h = this.world.hero; if (Math.hypot(h.x - (tx + 0.5), h.y - (ty + 0.5)) < 0.9) continue;
      n.move = { fx: n.x, fy: n.y, tx, ty, t: 0, dur: 0.55 };
    }
  }
  npcPos(n) { if (!n.move) return [n.x, n.y]; const k = Math.min(1, n.move.t / n.move.dur); return [n.move.fx + (n.move.tx - n.move.fx) * k, n.move.fy + (n.move.ty - n.move.fy) * k]; }
  npcCommand(id, o) {
    const n = this.npcs.find((x) => x.id === id); if (!n) return;
    if (o.x != null) n.x = o.x; if (o.y != null) n.y = o.y; if (o.facing) n.facing = o.facing;
    this.world.npcState[`${this.world.mapId}:${n.id}`] = { x: n.x, y: n.y, facing: n.facing };
  }
  emote(who, mark) { const n = this.npcs.find((x) => x.id === who); if (n) n.emote = { mark, until: this.now + 1.5 }; this.pushFx('emote', { who, mark }); }
  partyPositions(ignoreP2 = false) {
    const w = this.world, out = [];
    out.push({ x: w.hero.x, y: w.hero.y, facing: w.hero.facing, moving: w.hero.moving });
    for (let i = 1; i < w.party.length; i++) {
      if (i === 1 && !ignoreP2 && this.p2Active()) { const p = w.p2; out.push({ x: p.x, y: p.y, facing: p.facing, moving: p.moving }); continue; }
      const want = i * 0.85; let acc = 0, prev = { x: w.hero.x, y: w.hero.y }, got = null;
      for (const p of w.trail) { const d = Math.hypot(p.x - prev.x, p.y - prev.y); if (acc + d >= want) { const k = d ? (want - acc) / d : 0; got = { x: prev.x + (p.x - prev.x) * k, y: prev.y + (p.y - prev.y) * k, facing: p.facing }; break; } acc += d; prev = p; }
      if (!got) {   // 還沒有足跡（剛進地圖）：站在主角背後
        const [fx, fy] = DIRS[w.hero.facing] || [0, 1]; const last = w.trail[w.trail.length - 1] || prev; const acc2 = w.trail.length ? Math.hypot(last.x - w.hero.x, last.y - w.hero.y) : 0;
        const left = Math.max(0, want - acc2); let bx = last.x - fx * left, by = last.y - fy * left;
        if (!this.heroCanStand(bx, by)) { bx = last.x; by = last.y; }
        got = { x: bx, y: by, facing: last.facing || w.hero.facing };
      }
      out.push({ ...got, moving: w.hero.moving });
    }
    return out;
  }

  // ---------- 互動 ----------
  interact() {
    const w = this.world, h = w.hero;
    const front = frontCells(h.x, h.y, h.facing);
    const hc = Math.floor(h.x), hr = Math.floor(h.y);
    const npc = this.visibleNpcs().find((n) => !n.move && front.some(([c, r]) => n.x === c && n.y === r));
    if (npc) {
      npc.facing = facingOf(h.x - (npc.x + 0.5), h.y - (npc.y + 0.5), opposite(h.facing));   // 轉向主角
      if (npc.def.script) this.runScript(npc.def.script); else this.showDialog(npc.def.name || '', '……');
      return true;
    }
    const obj = this.visibleObjects().find((o) => front.some(([c, r]) => o.x === c && o.y === r) || (o.x === hc && o.y === hr));
    if (obj) return this.useObject(obj);
    return false;
  }
  useObject(o) {
    switch (o.kind) {
      case 'chest': {
        if (this.world.opened.includes(o.id)) { this.showDialog('', '寶箱是空的。'); return true; }
        this.world.opened.push(o.id);
        this.giveItem(o.item, o.qty || 1);
        this.pushFx('chest', { id: o.id });
        this.showDialog('', `打開寶箱，獲得了 ${this.content.items[o.item].name}${(o.qty || 1) > 1 ? ` ×${o.qty}` : ''}！`);
        return true;
      }
      case 'save': this.runScript(o.script || 'save_point'); return true;
      default: if (o.script) { this.runScript(o.script); return true; }
    }
    return false;
  }

  // ---------- 腳本 / 對話 / 標題卡 / 淡出 ----------
  runScript(id) {
    const cmds = this.content.story.scripts[id];
    if (!cmds) { console.warn('[rpg] 腳本不存在', id); return; }
    this.runInlineScript(cmds, id);
  }
  runInlineScript(cmds, id = null) {
    if (this.script) { this.scriptQueue ??= []; this.scriptQueue.push({ cmds, id }); return; }
    this.world.hero.moving = false;
    this.script = new ScriptRunner(this, cmds, id);
    this.script.run();
  }
  scriptFinished(s) {
    if (this.script === s) this.script = null;
    const next = this.scriptQueue?.shift();
    if (next) this.runInlineScript(next.cmds, next.id);
  }
  showDialog(speaker, text, portrait = null, choices = null, expr = null) {
    const cps = 26;
    this.dialog = { id: ++this.dialogSeq, speaker, text, portrait: portrait || this.portraitFor(speaker), choices, cursor: 0, at: this.now, readyAt: this.now + Math.min(3.5, text.length / cps), skip: false,
      expr: EXPRESSIONS.includes(expr) ? expr : null, speakerKey: this.speakerKey(speaker) };
  }
  // 說話者對應的實體：隊伍成員（依名字）或 NPC（依名字或 id）
  speakerKey(who) {
    if (!who) return null;
    const c = this.world?.party.find((x) => x.name === who || x.id === who); if (c) return `pc:${c.id}`;
    const n = this.npcs?.find((x) => (x.def.name || '') === who || x.id === who); if (n) return `npc:${n.id}`;
    return null;
  }
  // 表情：說話中那一句的表情優先，其次是 expr 指令 / 勝利設定的表情，沒有就是中性（走路的預設）
  setExpr(who, expr, seconds = null) {
    const key = who.includes(':') ? who : this.speakerKey(who); if (!key) return false;
    if (!expr || expr === 'neutral') this.exprs.delete(key);
    else if (EXPRESSIONS.includes(expr)) this.exprs.set(key, { expr, until: seconds > 0 ? this.now + seconds : Infinity });
    return true;
  }
  exprOf(key) {
    const d = this.dialog; if (d?.expr && d.speakerKey === key) return d.expr;
    const e = this.exprs.get(key); if (!e) return 'neutral';
    if (e.until <= this.now) { this.exprs.delete(key); return 'neutral'; }
    return e.expr;
  }
  portraitFor(speaker) {
    if (!speaker) return null;
    const c = this.world?.party.find((x) => x.name === speaker); if (c) return c.portrait;
    const n = this.npcs?.find((x) => (x.def.name || '') === speaker); if (n) return n.def.portrait || n.def.sprite || null;
    return null;
  }
  // 頭像對應的外觀：先找隊伍成員，再找 NPC，最後用 avatars.json 的 preset（portrait id 當 sprite id）
  lookForPortrait(id) {
    if (!id) return null;
    const c = this.world?.party.find((x) => x.portrait === id || x.id === id); if (c) return c.look;
    const n = this.npcs?.find((x) => (x.def.portrait || x.def.sprite) === id); if (n) return this.npcLook(n);
    return lookOf(this.content, { sprite: id }, id);
  }
  npcLook(n) { return n.look ||= lookOf(this.content, { sprite: n.def.sprite || 'villager', appearance: n.def.appearance }, n.def.sprite || 'villager'); }
  dialogAdvance() {
    const d = this.dialog; if (!d) return;
    if (this.now < d.readyAt && !d.skip) { d.skip = true; return; }
    if (d.choices) { const i = d.cursor; this.dialog = null; this.script?.waiting?.kind === 'choice' ? this.script.resume(i) : null; return; }
    this.dialog = null;
    if (this.script?.waiting?.kind === 'say') this.script.resume();
  }
  showTitle(text, sub) { this.titleCard = { text, sub, t: 0 }; this.pushFx('title'); }
  closeTitle() { this.titleCard = null; if (this.script?.waiting?.kind === 'title') this.script.resume(); }
  fadeOutIn(then, dur = 0.45) { this.fade = { t: 0, dur, stage: 'out', then }; }
  updateFade(dt) {
    const f = this.fade; if (!f) return;
    f.t += dt;
    if (f.stage === 'out' && f.t >= f.dur) { f.stage = 'in'; f.t = 0; try { f.then?.(); } catch (e) { console.error(e); } }
    else if (f.stage === 'in' && f.t >= f.dur) { this.fade = null; if (this.script?.waiting?.kind === 'fade') this.script.resume(); }
  }
  fadeAlpha() { const f = this.fade; if (!f) return 0; return f.stage === 'out' ? Math.min(1, f.t / f.dur) : Math.max(0, 1 - f.t / f.dur); }
  warpTo(mapId, x, y) { this.world.hero.moving = false; this.fadeOutIn(() => this.loadMap(mapId, x, y)); }
  askName(text) { this.prompt = { kind: 'name', text, maxLen: 8 }; }
  setName(text) {
    if (!this.prompt || this.prompt.kind !== 'name') return;
    const name = String(text || '').trim().slice(0, 8) || DEFAULT_NAME;
    this.world.party[0].name = name;
    this.prompt = null;
    if (this.script?.waiting?.kind === 'name') this.script.resume();
  }
  startEnding() {
    this.phase = 'ending'; this.ending = { ...this.content.config.ending, t: 0, at: this.now }; this.music = 'ending'; this.scriptQueue = [];
    this.combat.clearEncounter(); this.menu = null; this.dialog = null;
  }

  // ---------- 挑戰 ----------
  startChallenge(kind, params, cb) {
    if (!CHALLENGES[kind]) { console.warn('[rpg] 未知挑戰', kind); kind = 'mash'; }
    this.challenge = new Challenge(kind, params, this.now);
    this.challengeCb = cb;
    // 用最近一次的感測狀態初始化（朝向、靜止度）
    this.challenge.input({ type: 'head', deg: this.input.heading });
    this.pushFx('challenge', { ch: kind });
  }

  // ---------- 即時戰鬥（規則在 combat.js；這裡只有和劇情 / 流程的接點） ----------
  // 腳本或觸發點叫出一群敵人；全部打倒 → cb('win')。opts: { boss, loseScript, canFlee, at:[[x,y]...] }
  startEncounter(enemyIds, opts = {}, cb = null) {
    if (!this.world) return;
    this.combat.startEncounter(enemyIds, opts, cb);
    if (opts.boss) this.music = 'boss';
  }
  // 主角 HP 歸零（combat.js 呼叫）
  heroDown() {
    const enc = this.combat.encounter, opts = enc?.opts || {};
    this.pushFx('herodown', {});
    if (enc && opts.loseScript && this.content.story.scripts[opts.loseScript]) {
      this.combat.clearEncounter();
      for (const c of this.world.party) { c.alive = true; c.hp = Math.max(1, c.hp); }
      this.runScript(opts.loseScript); return;
    }
    if (this.demo) { this.resetMatch(); return; }
    this.gameOver();
  }
  // 選單 / 手機面板用道具（戰鬥中也能用，不暫停）
  useItem(itemId, who = 0) {
    const def = this.content.items[itemId], c = this.world?.party[who];
    if (!def || !c || this.itemCount(itemId) <= 0 || def.key) return false;
    if (!def.heal && !def.mp) return false;
    this.takeItem(itemId, 1);
    if (def.heal) c.hp = Math.min(c.maxHp, c.hp + def.heal);
    if (def.mp) c.mp = Math.min(c.maxMp, c.mp + def.mp);
    c.alive = true;
    const pos = this.partyPositions()[who];
    this.pushFx('heal', { x: pos.x, y: pos.y, heal: def.heal || 0, who: c.id }); this.pushLog(`${c.name} 使用了${def.name}`);
    return true;
  }
  gameOver() {
    this.phase = 'gameover'; this.script = null; this.scriptQueue = []; this.dialog = null; this.challenge = null; this.combat.clearEncounter(); this.music = 'gameover';
    const rs = this.world.respawn;
    this.menu = { kind: 'gameover', title: '全員倒下了…', sub: '', cursor: 0, canCancel: false, items: [
      { text: '在記錄點復活', sub: rs ? `回到 ${this.template(this.content.maps[rs.mapId]?.name || rs.mapId)}，金幣減半` : '', disabled: !rs },
      { text: '回到標題', sub: '' },
    ], onPick: (i) => { if (i === 0) this.revive(); else this.resetMatch(); } };
    this.pushFx('gameover');
  }
  revive() {
    const rs = this.world.respawn;
    this.menu = null; this.phase = 'world';
    this.healParty(); this.world.gold = Math.floor(this.world.gold / 2);
    this.fadeOutIn(() => this.loadMap(rs.mapId, rs.x, rs.y));
  }

  // ---------- 選單 / 商店 ----------
  currentMenu() { return this.menu; }
  openMainMenu() {
    const w = this.world;
    this.menu = { kind: 'main', title: '選單', sub: `${w.gold} 金幣`, cursor: 0, canCancel: true, items: [
      { text: '道具', sub: `${Object.values(w.inventory).reduce((s, n) => s + n, 0)} 個` },
      { text: '狀態', sub: w.party.map((c) => `${c.name} Lv${c.lv}`).join('　') },
      { text: '記錄', sub: this.opts.saveDir ? '隨時可記錄；復活點只在記錄點 / 旅店更新' : '（這個環境無法寫檔）' },
      { text: () => `遊玩人數：${this.coop ? '雙人' : '單人'}`, sub: () => this.coopLabel() },
      { text: '回到標題', sub: '未記錄的進度會消失' },
      { text: '關閉', sub: '' },
    ], onPick: (i) => {
      if (i === 0) this.openItemMenu();
      else if (i === 1) this.openStatus();
      else if (i === 2) { const ok = this.saveGame(); this.menu = null; this.showDialog('', ok ? '記錄完成。' : '無法寫入記錄檔。'); }
      else if (i === 3) this.setCoop(!this.coop);
      else if (i === 4) this.resetMatch();
      else this.menu = null;
    } };
  }
  openItemMenu() {
    const items = this.content.items;
    const list = Object.entries(this.world.inventory).filter(([, n]) => n > 0).map(([id, n]) => ({ id, n, def: items[id] })).filter((x) => x.def);
    this.menu = { kind: 'items', title: '道具', sub: '', cursor: 0, canCancel: true, onCancel: () => this.openMainMenu(),
      items: list.length ? list.map((x) => ({ text: `${x.def.name} ×${x.n}`, sub: x.def.desc || '', id: x.id, disabled: !!x.def.key || !(x.def.heal || x.def.mp) })) : [{ text: '（沒有道具）', disabled: true }],
      onPick: (i) => { const it = list[i]; if (!it) return; this.openItemTarget(it.id); } };
  }
  openItemTarget(itemId) {
    const def = this.content.items[itemId];
    this.menu = { kind: 'target', title: `對誰使用 ${def.name}？`, sub: '', cursor: 0, canCancel: true, onCancel: () => this.openItemMenu(),
      items: this.world.party.map((c) => ({ text: c.name, sub: `HP ${c.hp}/${c.maxHp}　MP ${c.mp}/${c.maxMp}` })),
      onPick: (i) => { if (this.useItem(itemId, i)) this.openItemMenu(); } };
  }
  openStatus() {
    this.menu = { kind: 'status', title: '狀態', sub: '', cursor: 0, canCancel: true, onCancel: () => this.openMainMenu(),
      items: this.world.party.map((c) => ({ text: `${c.name}　Lv${c.lv}　${c.title}`, sub: `HP ${c.hp}/${c.maxHp}　MP ${c.mp}/${c.maxMp}　攻 ${Math.round(c.atk)} 防 ${Math.round(c.def)} 速 ${Math.round(c.spd)} 魔 ${Math.round(c.mag)}　下一級 ${this.expToNext(c.lv) - c.exp} EXP　技能：${c.skills.map((s) => this.content.skills[s].name).join('、') || '—'}` })),
      onPick: () => this.openMainMenu() };
  }
  openShop(shopId) {
    const shop = this.content.shops[shopId], items = this.content.items;
    const build = () => {
      const cursor = this.menu?.kind === 'shop' ? this.menu.cursor : 0;
      this.menu = { kind: 'shop', title: shop.name, sub: `持有 ${this.world.gold} 金幣`, cursor, canCancel: true,
        items: shop.items.map((id) => ({ text: items[id].name, sub: `${items[id].price} 金幣　${items[id].desc || ''}　持有 ${this.itemCount(id)}`, price: items[id].price, disabled: this.world.gold < items[id].price })),
        onPick: (i) => { const id = shop.items[i]; if (this.world.gold < items[id].price) return; this.addGold(-items[id].price); this.giveItem(id, 1); this.pushFx('buy'); build(); },
        onCancel: () => { this.menu = null; if (this.script?.waiting?.kind === 'shop') this.script.resume(); } };
    };
    build();
  }
  menuPick(i) {
    const m = this.menu;
    if (m) { if (i == null) i = m.cursor; const it = m.items[i]; if (!it || it.disabled) return; m.cursor = i; m.onPick?.(i); }
  }
  menuCancel() {
    const m = this.menu;
    if (m) { if (!m.canCancel) return; if (m.onCancel) m.onCancel(); else this.menu = null; }
  }
  menuMove(delta) {
    if (this.dialog?.choices) { const n = this.dialog.choices.length; this.dialog.cursor = (this.dialog.cursor + delta + n) % n; return; }
    const m = this.menu;
    if (m) { const n = m.items.length; if (!n) return; let c = m.cursor; for (let k = 0; k < n; k++) { c = (c + delta + n) % n; if (!m.items[c].disabled) break; } m.cursor = c; }
  }
  menuCursor(i) {
    if (this.dialog?.choices) { if (i >= 0 && i < this.dialog.choices.length) this.dialog.cursor = i; return; }
    if (this.menu) { if (i >= 0 && i < this.menu.items.length) this.menu.cursor = i; }
  }
  updateNav() {
    const listOpen = this.dialog?.choices || this.menu;
    const mv = this.input.move;
    const mag = Math.hypot(mv.x, mv.y);
    let dir = null;
    if (mag > 0.5) dir = Math.abs(mv.x) > Math.abs(mv.y) ? (mv.x > 0 ? 'right' : 'left') : (mv.y > 0 ? 'down' : 'up');
    if (!dir || mag < 0.35) { if (mag < 0.35) this.nav.dir = null; return; }
    if (!listOpen || this.challenge) return;
    if (dir !== this.nav.dir || this.now >= this.nav.nextAt) {
      this.nav.dir = dir; this.nav.nextAt = this.now + 0.36;   // 持續傾斜時每 0.36 秒移動一格
      this.menuMove(dir === 'up' || dir === 'left' ? -1 : 1);
    }
  }

  // ---------- 輸入 ----------
  setMove(side, x, y) {
    const mx = clamp(Number(x) || 0, -1, 1), my = clamp(Number(y) || 0, -1, 1);
    if (side === 'B') { const I = this.input2, prev = Math.hypot(I.move.x, I.move.y), mag = Math.hypot(mx, my); I.moveEasing = mag < prev - 0.02 && mag < 0.6; I.move = { x: mx, y: my }; return; }
    // 放開搖桿 / 手機回正時，兩軸不會同時歸零：傾斜量正在變小就不改朝向，停下來才不會突然轉成正面或側面
    const prev = Math.hypot(this.input.move.x, this.input.move.y), mag = Math.hypot(mx, my);
    this.input.moveEasing = mag < prev - 0.02 && mag < 0.6;
    this.input.move = { x: mx, y: my };
    if (this.challenge) this.challenge.input({ type: 'move', x: mx, y: my });
  }
  // 按鍵：A = 調查 / 對話 / 確定（戰鬥中沒有東西可調查就是刺擊）；B 按住 = 瞄準技能（有的話）/ 放開施放，否則格擋；M = 選單
  button(k, down = true, side = 'A') {
    if (side === 'B') return this.buttonP2(k, down);
    if (!down) { if (k === 'B' && this.phase === 'world') this.combat.aimEnd(); return; }
    if (this.challenge) { this.challenge.input({ type: 'btn', k, down: true }); return; }
    if (this.fade) return;
    if (this.phase === 'ending') { if (k === 'A' && this.now - this.ending.at > 1.5) this.resetMatch(); return; }
    if (this.titleCard) { if (k === 'A' && this.titleCard.t > 0.6) this.closeTitle(); return; }
    if (this.prompt) { if (k === 'A') this.setName(DEFAULT_NAME); return; }
    if (this.dialog) { if (k === 'A') this.dialogAdvance(); return; }
    if (this.menu) { if (k === 'A') this.menuPick(); else if (k === 'B' || k === 'M') this.menuCancel(); return; }
    if (this.phase !== 'world' || this.paused()) return;
    if (k === 'A') { if (!this.interact()) this.combat.attackButton(); }
    else if (k === 'B') { if (!this.combat.aimStart()) this.combat.guard(); }
    else if (k === 'M') this.openMainMenu();
  }
  // 2P：A 攻擊（連段）、B 格擋。對話、選單、調查、劇情挑戰都由 1P 操作
  buttonP2(k, down) {
    if (!down || this.phase !== 'world' || this.paused() || !this.p2Active()) return;
    if (k === 'A') this.combat.attackButton('B');
    else if (k === 'B') this.combat.guard('B');
  }
  // 面前有 NPC / 物件可以互動嗎（向前刺的時候用來分辨「調查」還是「攻擊」）
  facingInteractable() {
    const h = this.world.hero, front = frontCells(h.x, h.y, h.facing), hc = Math.floor(h.x), hr = Math.floor(h.y);
    if (this.visibleNpcs().some((n) => !n.move && front.some(([c, r]) => n.x === c && n.y === r))) return true;
    return this.visibleObjects().some((o) => front.some(([c, r]) => o.x === c && o.y === r) || (o.x === hc && o.y === hr));
  }
  // 手機設定的攻擊方式：button = 按 A 攻擊（預設）；motion = 向前推 / 側揮手機攻擊。只影響提示文字，兩種輸入都照收
  setAttackMode(mode) { this.input.attackMode = mode === 'motion' ? 'motion' : 'button'; }
  // 手勢（手機 DeviceMotion 判斷出來的）：thrust 向前刺、swing 橫揮、raise 上抬、shake 搖晃
  gesture(kind, v = 0.6, extra = {}, side = 'A') {
    if (side === 'B') {   // 2P 體感模式：刺 / 揮 = 普通攻擊、舉 = 格擋
      if (this.phase !== 'world' || this.paused() || !this.p2Active()) return;
      if (kind === 'thrust' || kind === 'swing') this.combat.attackBy(this.combat.fighter('B'), kind, v);
      else if (kind === 'raise') this.combat.guard('B');
      return;
    }
    if (this.challenge) { this.challenge.input({ type: 'gest', kind, v, deg: extra.deg }); return; }
    if (this.phase !== 'world') return;
    if (kind === 'thrust' && (this.dialog || this.titleCard)) { this.button('A'); return; }
    if (this.paused()) return;
    switch (kind) {
      case 'thrust': if (!this.combat.enemies.some((e) => e.alive) && this.facingInteractable()) this.interact(); else this.combat.thrust(v); break;   // 沒敵人時向前刺 = 調查
      case 'swing': this.combat.swing(v); break;
      case 'raise': this.combat.guard(); break;
      case 'shake': this.combat.shake(); break;
    }
  }
  mic(level, pitch = null) {
    this.input.mic = { level: clamp(Number(level) || 0, 0, 1), pitch: pitch == null ? null : Number(pitch), at: this.now };
    if (this.challenge) this.challenge.input({ type: 'mic', level: this.input.mic.level, pitch: this.input.mic.pitch });
    else if (this.phase === 'world' && !this.paused()) this.combat.mic(this.input.mic.level);
  }
  heading(deg) { this.input.heading = Number(deg) || 0; if (this.challenge) this.challenge.input({ type: 'head', deg: this.input.heading }); else this.combat.aimUpdate(this.input.heading); }
  still(v) { this.input.still = clamp(Number(v) ?? 1, 0, 1); if (this.challenge) this.challenge.input({ type: 'still', v: this.input.still }); }
  spin(deg) { if (this.challenge) this.challenge.input({ type: 'spin', deg: Number(deg) || 0 }); else if (this.phase === 'world' && !this.paused()) this.combat.spin(Number(deg) || 0); }
  ui(action, index, text, side = 'A') {
    if (side === 'B') {   // 2P 只能放自己的技能、用道具給自己
      if (this.phase !== 'world' || this.paused() || !this.p2Active()) return;
      if (action === 'skill') this.combat.useSkill(Number(index) || 0, 0.7, 'B');
      else if (action === 'item') this.useItem(String(text || index), 1);
      return;
    }
    switch (action) {
      case 'pick': if (this.dialog?.choices) { this.dialog.cursor = clamp(Number(index) || 0, 0, this.dialog.choices.length - 1); this.dialogAdvance(); } else this.menuPick(Number(index)); break;
      case 'cursor': this.menuCursor(Number(index)); break;
      case 'cancel': this.button('B'); break;
      case 'name': this.setName(text); break;
      case 'btn': this.button(String(index)); break;
      case 'skill': if (this.phase === 'world' && !this.paused()) this.combat.useSkill(Number(index) || 0); break;
      case 'item': if (this.phase === 'world' && this.world && !this.menu) this.useItem(String(text || index), 0); break;
    }
  }

  // ---------- 存檔 ----------
  savePath() { return this.opts.saveDir && this.cid ? path.join(this.opts.saveDir, `${this.cid.replace(/[^\w-]/g, '_')}.json`) : null; }
  hasSave() { const p = this.savePath(); return !!(p && fs.existsSync(p)); }
  saveGame() {
    const p = this.savePath(); if (!p || !this.world || this.demo) return false;
    try {
      fs.mkdirSync(path.dirname(p), { recursive: true });
      const w = this.world; w.saves++;
      const data = { version: SAVE_VERSION, savedAt: Date.now(), mapId: w.mapId, x: Math.floor(w.hero.x), y: Math.floor(w.hero.y), facing: w.hero.facing,
        flags: w.flags, party: w.party, inventory: w.inventory, gold: w.gold, opened: w.opened, onceDone: w.onceDone, npcState: w.npcState, respawn: w.respawn, playTime: w.playTime, steps: w.steps, saves: w.saves };
      fs.writeFileSync(p, JSON.stringify(data));
      this.pushFx('save'); this.pushLog('記錄完成');
      return true;
    } catch (e) { console.error('[rpg] 存檔失敗', e); return false; }
  }
  loadGame() {
    const p = this.savePath(); if (!p || !fs.existsSync(p)) return false;
    try {
      const d = JSON.parse(fs.readFileSync(p, 'utf8'));
      this.newGame(); this.script = null; this.scriptQueue = []; this.dialog = null; this.titleCard = null;
      const w = this.world;
      Object.assign(w, { flags: d.flags || {}, party: d.party || w.party, inventory: d.inventory || {}, gold: d.gold || 0, opened: d.opened || [], onceDone: d.onceDone || [], npcState: d.npcState || {}, respawn: d.respawn || w.respawn, playTime: d.playTime || 0, steps: d.steps || 0, saves: d.saves || 0 });
      for (const c of w.party) { c.buffs = {}; c.defending = false; c.alive = c.hp > 0; if (!c.alive) c.downT = 1; }
      this.loadMap(this.content.maps[d.mapId] ? d.mapId : this.content.config.startMap, d.x, d.y);
      w.hero.facing = normalizeFacing(d.facing);
      this.pushFx('load');
      return true;
    } catch (e) { console.error('[rpg] 讀檔失敗', e); this.resetMatch(); return false; }
  }

  // ---------- 事件 / 快照 ----------
  pushFx(kind, data = {}) { this.fx.push({ ...data, id: ++this.fxSeq, kind, t: this.now }); }   // kind / id / t 不會被資料欄位蓋掉
  pushLog(text) { this.logs.push({ id: ++this.logSeq, text, t: this.now }); if (this.logs.length > 40) this.logs.shift(); }
  menuView() {
    const m = this.currentMenu(); if (!m) return null;
    return { kind: m.kind, title: m.title || '', sub: m.sub || '', cursor: m.cursor, canCancel: m.canCancel !== false, actor: m.actor ?? null, items: m.items.map((it) => ({ text: val(it.text), sub: val(it.sub) || '', disabled: !!it.disabled, side: it.side || null, idx: it.idx ?? null })) };
  }
  snapshot() {
    const w = this.world, cfg = this.content.config;
    const s = {
      game: 'rpg', phase: this.phase, now: r3(this.now), coop: this.coop, title: cfg.title, subtitle: cfg.subtitle, music: this.music,
      players: { A: pv(this.players.A), B: pv(this.players.B) },
      wantMic: !!(this.challenge?.def.mic) || (this.phase === 'world' && this.inFight()),
      menu: this.menuView(), dialog: null, challenge: null, titleCard: this.titleCard, prompt: this.prompt, ending: this.ending,
      fade: r2(this.fadeAlpha()), fx: this.fx, log: this.logs.slice(-6),
      map: null, hero: null, party: [], npcs: [], objects: [], hud: null, enemies: [], projectiles: [], combat: null, encounter: null, skills: [],
    };
    if (this.dialog) { const d = this.dialog; s.dialog = { id: d.id, speaker: d.speaker, text: d.text, portrait: d.portrait, look: this.lookForPortrait(d.portrait), expr: d.expr || (d.speakerKey ? this.exprOf(d.speakerKey) : 'neutral'), choices: d.choices, cursor: d.cursor, at: r2(d.at), ready: this.now >= d.readyAt || d.skip }; }
    if (this.challenge) {
      s.challenge = { ...this.challenge.view(), doneAt: this.challenge.doneAt == null ? null : r2(this.challenge.doneAt) };
      const ch = s.challenge;
      if (this.input.attackMode === 'button' && (ch.kind === 'thrust' || ch.kind === 'swing') && !this.challenge.params.hint)
        ch.hint = ch.target > 1 ? `按 A 鍵 ${ch.target} 下` : '圓圈縮到最小的瞬間按 A 鍵';
    }
    if (w) {
      const m = this.map(), pos = this.partyPositions();
      s.map = { id: m.id, rev: this.mapRev, name: this.template(m.name || m.id), theme: m.theme || 'field', w: m.w, h: m.h };
      s.hero = { x: r3(w.hero.x), y: r3(w.hero.y), facing: w.hero.facing, moving: w.hero.moving, anim: r2(w.hero.anim) };
      s.party = w.party.map((c, i) => ({ id: c.id, name: c.name, title: c.title, sprite: c.sprite, portrait: c.portrait, look: c.look || lookOf(this.content, this.content.characters[c.id], c.id), expr: this.exprOf(`pc:${c.id}`), lv: c.lv, hp: c.hp, maxHp: c.maxHp, mp: c.mp, maxMp: c.maxMp, alive: c.alive, exp: c.exp, next: this.expToNext(c.lv), buffs: Object.keys(c.buffs).filter((k) => c.buffs[k].until > this.now),
        x: r3(pos[i].x), y: r3(pos[i].y), facing: pos[i].facing, moving: pos[i].moving }));
      s.npcs = this.visibleNpcs().map((n) => { const [x, y] = this.npcPos(n); return { id: n.id, name: n.def.name || '', sprite: n.def.sprite || 'villager', look: this.npcLook(n), expr: this.exprOf(`npc:${n.id}`), x: r3(x + 0.5), y: r3(y + 0.5), facing: n.facing, moving: !!n.move, emote: n.emote && n.emote.until > this.now ? n.emote.mark : null }; });
      s.objects = this.visibleObjects().map((o) => ({ id: o.id, kind: o.kind, sprite: o.sprite || o.kind, x: o.x + 0.5, y: o.y + 0.5, opened: o.kind === 'chest' && w.opened.includes(o.id) }));
      s.hud = { gold: w.gold, mapName: s.map.name, chapter: w.flags.chapter || 0, age: w.flags.age ?? null, playTime: Math.floor(w.playTime), steps: Math.floor(w.steps), demo: this.demo, wild: !!(m.spawns?.length) };
      const cv = this.combat.view();
      s.enemies = cv.enemies; s.projectiles = cv.projectiles; s.combat = cv.hero; s.encounter = cv.encounter; s.skills = cv.skills;
      s.combat2 = cv.p2; s.skills2 = cv.skills2;
      { const c2 = w.party[1]; s.p2 = { coop: this.coop, joined: this.players.B.connected && !this.players.B.kb, active: this.p2Active(), id: c2?.id || null, name: c2?.name || null, alive: c2 ? c2.alive : null, downT: c2 && !c2.alive ? r2(Math.max(0, c2.downT || 0)) : 0 }; }
      s.items = Object.entries(w.inventory).filter(([id, n]) => n > 0 && this.content.items[id] && (this.content.items[id].heal || this.content.items[id].mp)).map(([id, n]) => ({ id, n, name: this.content.items[id].name }));
    }
    return s;
  }
}

function val(v) { return typeof v === 'function' ? v() : v; }   // 選單文字可以是函式：每次快照重算（例：遊玩人數）
function pv(p) { return { connected: p.connected, name: p.name, kb: p.kb }; }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function r2(v) { return Math.round(v * 100) / 100; }
function r3(v) { return Math.round(v * 1000) / 1000; }
