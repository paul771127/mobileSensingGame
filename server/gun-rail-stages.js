// 《末班車》第二、三關各自的規則：送電艇護航與逆潮魟（02 跨海高架）、冷卻電／閥門／地面帶與驗票鉗（03 潮汐機廠）。
// 共用的平移、扳機、拾取、來彈結算、快照都在 gun-rail.js；這裡只提供每一關的掛勾：
//   init / update / prop（物件被打中）/ propLive（物件現在收不收命中）/ torpedo（魚雷抵達）/ targets、damage、wall、snap（首領）/ extra（快照）/ bonus
import { BEAT, CENTER_Y, RAIL_TYPES, worldToScreen } from '../public/gun/rail-shared.js';
import { MANTA, PUNCH, SKIFF, skiffCenter } from '../public/gun/rail-levels.js';
import { track } from './gun-album.js';
import { ev, addShot, pickTarget, quiet, bossDown, counterBonus, modBonus, targetSnap } from './gun-rail.js';

const SIDES = ['A', 'B'];
const SGN = { L: -1, R: 1 };
import { magOf } from '../public/gun/mods-shared.js';
const r3 = (v) => Math.round(v * 1000) / 1000;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const part = (root, local, sgn) => [root[0] + local[0] * sgn, root[1] + local[1], root[2] + local[2]];
export const tier = (g) => (g.humans > 1 ? 1 : 0);
const ease = (u) => 1 - (1 - u) ** 3;
export const STAGES = {};

// ---------- 首領共用 ----------
export function enterBoss(g, G, extra) {
  const R = g.rail;
  if (R.boss || g.lt < R.L.routeSec) return R.boss;
  R.boss = { phase: 0, t0: g.lt, tier: tier(g), pos: G.from, ...extra };
  ev(g, { k: 'boss', phase: 0 });
  return R.boss;
}
function setPhase(g, phase) { const B = g.rail.boss; B.phase = phase; B.t0 = g.lt; B.tier = tier(g); ev(g, { k: 'boss', phase }); }
export const bossPos = (g, G) => { const u = ease(clamp((g.lt - g.rail.L.routeSec) / 2, 0, 1)); return G.from.map((v, i) => v + (G.root[i] - v) * u); };
// 中途少一人：按剩餘比例降低血量上限（只降不升，重連不回滿）
function rescale(g, parts, table) {
  const B = g.rail.boss;
  if (!(tier(g) < B.tier) || g.humans === 0) return;
  B.tier = tier(g);
  for (const [o, tb] of parts) if (o.max > tb[B.tier]) { o.hp = Math.ceil(o.hp * tb[B.tier] / o.max); o.max = tb[B.tier]; }
}
export const snapBase = (g, extra) => { const B = g.rail.boss; return { phase: B.phase, t0: r3(B.t0), pos: B.pos.map(r3), deadline: g.practice ? null : g.rail.L.deadline, targets: targetSnap(g), ...extra }; };
export const oneShot = (n, at, dur, lt) => (at != null && lt - at < dur ? [{ n, at: r3(at) }] : []);
export function spawnProp(g, o) { const R = g.rail; const p = { id: ++R.propSeq, state: 'idle', hits: 0, hitAt: null, by: null, fired: false, side: 1, at: o.t0, ...o }; R.props.push(p); ev(g, { k: 'propin', pid: p.id, kind: p.kind }); return p; }
// 首領戰裡的地面壓區：每位玩家只判一次；第一次失誤給一次無傷練習
function zoneHit(g, side, note) {
  const p = g.players[side], sc = worldToScreen([p.wx, CENTER_Y, 0]);
  if (!p.taught) { p.taught = true; ev(g, { k: 'graze', side, x: sc.x, y: sc.y }); return; }
  p.hurtBy++; g.takeHit({ side, x: sc.x, y: sc.y, lt: r3(g.lt), note });
}

// ====================== 02 跨海高架 ======================
const sideAt = (L, t) => { let s = L.skiff[0][1]; for (const [from, sd] of L.skiff) if (t >= from) s = sd; return s; };
function skiffThreat(g) { return g.enemies.some((e) => e.target === 'skiff' && !e.fired) || g.rail.shots.some((s) => s.target === 'skiff' && !s.done) || !!g.rail.boss?.torp; }
function charge(g, n = 1) { const K = g.rail.skiff; if (K.cells >= SKIFF.cells) return false; K.cells = Math.min(SKIFF.cells, K.cells + n); ev(g, { k: 'cell', cells: K.cells, up: true }); return true; }
STAGES[2] = {
  init(g, R, opt) {
    const s0 = sideAt(R.L, Math.max(0, R.from));
    // 再戰首領：艇從兩格開始；正式從頭是滿的三格
    R.skiff = { x: s0 * SKIFF.x, side: s0, cells: R.from ? 2 : SKIFF.cells, ward: false, taught: !!R.from, jam: 0, gustAt: null, drift: 0 };
    for (const p of R.props) if (!p.side) p.side = sideAt(R.L, p.at) || 1;       // 浮標出現在靠艇的那一側
  },
  boss: (g) => updateManta(g),
  update(g, dt) { this.route(g, dt); this.boss(g); },
  route(g, dt) {
    const R = g.rail, K = R.skiff, lt = g.lt, L = R.L;
    // 換側：預告時停穩，威脅結束才換；每次 1.5 秒
    const want = sideAt(L, lt);
    if (want !== K.side && !skiffThreat(g)) {
      const to = want * SKIFF.x, step = (2 * SKIFF.x / SKIFF.move) * dt;
      K.x += clamp(to - K.x, -step, step);
      if (Math.abs(to - K.x) < 1e-3) { K.x = to; K.side = want; }
    }
    // 干擾塔：圓盤亮起後、塔還在的期間，新發射的魚雷多一層護盾；先打掉底座就沒有
    K.jam = 0;
    for (const p of R.props) {
      if (p.kind === 'jammer' && p.state === 'idle' && lt >= p.at && lt < p.at + 3) K.jam = p.at + 3;
      if (p.kind === 'anchor' && !p.clasp && p.state === 'idle' && !p.gusted && lt >= p.at + 1) { p.gusted = true; p.state = 'gone'; K.gustAt = lt; ev(g, { k: 'gust', dir: K.side || 1 }); } // 漏掉繫留扣：側風
    }
    K.drift = K.gustAt != null && lt - K.gustAt < 2 ? 0.6 * Math.sin(Math.PI * (lt - K.gustAt) / 2) * (K.side || 1) : 0; // 只讓艇往外漂再回來，不動玩家的平移基準
  },
  prop(g, ctx, pr) {
    const K = g.rail.skiff, B = g.rail.boss;
    if (pr.clasp) { // 首領腹部的繫扣：一發拆掉
      B.clasps--; ev(g, { k: 'latch', side: ctx.side, left: B.clasps, w: pr.pos, pts: 500 });
      if (B.clasps <= 0) setPhase(g, 3);
      return { pts: 500 };
    }
    if (pr.kind === 'buoy') {
      if (pr.charge || K.ward) return charge(g) ? { pts: 100, note: '補電 +1' } : { pts: 300, note: '滿電 +300' }; // 護盾還在時再命中：補電
      K.ward = true; ev(g, { k: 'ward', on: true });
      return { pts: 100, note: '艇盾' };
    }
    return { pts: 150, note: pr.kind === 'jammer' ? '干擾塔解除' : '繫留扣' };
  },
  propLive: () => true,
  // 魚雷抵達：有盾就吸收；第一枚漏接只閃燈；之後一枚掉一格電。零電改拖行，漏接不再多扣
  torpedo(g, s) {
    const K = g.rail.skiff, w = s.to;
    s.done = true;
    if (K.ward) { K.ward = false; s.result = 'ward'; ev(g, { k: 'ward', on: false, shot: s.id, w }); return; }
    s.result = 'skiff';
    if (!K.taught) { K.taught = true; ev(g, { k: 'skiffhit', shot: s.id, w, cells: K.cells, teach: true }); return; }
    if (K.cells > 0) K.cells--;
    ev(g, { k: 'skiffhit', shot: s.id, w, cells: K.cells, drag: K.cells === 0 });   // 不扣隊伍生命、不斷玩家連擊
  },
  bonus: (g) => g.rail.skiff.cells * 300,
  extra(g) { const K = g.rail.skiff; return { skiff: { x: r3(K.x + K.drift), side: K.side, cells: K.cells, ward: K.ward, jam: K.jam > g.lt, taught: K.taught } }; },
  targets(g) {
    const B = g.rail.boss, out = [];
    if (!B) return out;
    if (B.phase === 1) for (const sd of ['L', 'R']) if (!B.turb[sd].dead) out.push({ k: 'port', sd, c: part(B.pos, MANTA.intake, SGN[sd]), r: MANTA.intakeR });
    if (B.phase === 3 && g.lt >= B.t0 + MANTA.open) out.push({ k: 'core', c: part(B.pos, MANTA.core, 1), r: MANTA.coreR });
    return out;
  },
  damage(g, ctx, b, dmg, hw) {
    const B = g.rail.boss, p = ctx.p;
    if (b.k === 'port') {
      const c = B.turb[b.sd];
      if (B.phase !== 1 || c.dead) return false;
      c.hp -= dmg + counterBonus(g, ctx) + modBonus(ctx); p.score += 20;
      ev(g, { k: 'bosshit', side: ctx.side, part: 'port', sd: b.sd, hw, hp: Math.max(0, c.hp) });
      if (c.hp <= 0) {
        c.hp = 0; c.dead = true; c.deadAt = g.lt;
        if (B.launch && B.launch.sd === b.sd) { B.launch = null; B.torp = false; ev(g, { k: 'unlock', boss: b.sd }); } // 同側還沒出膛的取消
        p.score += 500; ctx.pts += 500; ev(g, { k: 'cannon', side: ctx.side, sd: b.sd, w: b.c, pts: 500 });
        if (B.turb.L.dead && B.turb.R.dead) { setPhase(g, 2); B.next = g.lt + 0.8; B.clasps = MANTA.clasps; }
      }
      return true;
    }
    if (b.k === 'core') {
      if (B.phase !== 3 || g.lt < B.t0 + MANTA.open) return false;             // 核心沒開：不收傷害
      B.coreHp -= dmg + counterBonus(g, ctx) + modBonus(ctx); p.score += 30;
      ev(g, { k: 'bosshit', side: ctx.side, part: 'core', hw, hp: Math.max(0, B.coreHp) });
      if (B.coreHp <= 0) bossDown(g, ctx, part(B.pos, MANTA.core, 1));
      return true;
    }
    return false;
  },
  snap(g) {
    const B = g.rail.boss, lt = g.lt, a = [], hide = [];
    if (B.phase < 4) a.push({ n: 'Spin', loop: 1 });
    if (B.phase <= 1 || B.phase === 3) a.push({ n: 'Glide', loop: 1 });
    for (const sd of ['L', 'R']) {
      const c = B.turb[sd];
      if (c.dead) { a.push({ n: `Stall${sd}`, at: r3(c.deadAt), hold: 1 }); if (lt - c.deadAt > 0.48) hide.push(`Turbine${sd}`); }
      else a.push(...oneShot(`Launch${sd}`, c.launchAt, 1.5, lt));
    }
    if (B.dive) a.push(...oneShot('Dive', B.dive.at + MANTA.diveWarn, 2, lt));
    if (B.phase === 3) a.push({ n: 'Open', at: r3(B.t0), hold: 1 });
    if (B.phase === 4) a.push({ n: 'Splash', at: r3(B.t0), hold: 1 });
    const bars = B.phase === 1 ? [{ label: '左渦輪', hp: B.turb.L.hp, max: B.turb.L.max }, { label: '右渦輪', hp: B.turb.R.hp, max: B.turb.R.max }] : B.phase === 3 ? [{ label: lt >= B.t0 + MANTA.open ? '核心' : '外殼開啟中…', hp: B.coreHp, max: B.coreMax }] : [];
    const L1 = B.launch;
    return snapBase(g, { model: 'skyway/boss/manta', anims: a, hide, bars, note: B.phase === 2 ? `腹部繫扣 ${'◆'.repeat(B.clasps)}${'◇'.repeat(MANTA.clasps - B.clasps)}` : null,
      locks: L1 && L1.target ? [{ side: L1.target, x: L1.lockPt ? r3(L1.lockPt[0]) : null, from: part(B.pos, MANTA.muzzle, SGN[L1.sd]), skiff: L1.target === 'skiff' }] : [],
      marks: B.dive && lt < B.dive.at + MANTA.diveHit ? [{ x: r3(B.dive.x), at: r3(B.dive.at), until: r3(B.dive.at + MANTA.diveHit), half: 0.37 }] : [] });
  },
};
function updateManta(g) {
  const R = g.rail, lt = g.lt, K = R.skiff;
  const B = enterBoss(g, MANTA, { turb: { L: { hp: 0, max: 0, dead: false, deadAt: null, launchAt: null }, R: { hp: 0, max: 0, dead: false, deadAt: null, launchAt: null } }, turn: 0, n: 0, next: 0, launch: null, torp: false, dive: null, clasps: MANTA.clasps, coreHp: 0, coreMax: 0, cyc: null });
  if (!B || B.phase >= 4) return;
  B.pos = bossPos(g, MANTA);
  if (B.phase === 0 && lt >= R.L.fightAt) { setPhase(g, 1); B.next = lt; for (const sd of ['L', 'R']) B.turb[sd].max = B.turb[sd].hp = MANTA.turbineHp[B.tier]; }
  rescale(g, B.phase === 1 ? [[B.turb.L, MANTA.turbineHp], [B.turb.R, MANTA.turbineHp]] : B.phase === 3 ? [[B.core, MANTA.coreHp]] : [], null);
  if (B.phase === 1) {                                                         // 每 3 秒左右交替發射：先朝艇（魚雷），隔次鎖玩家
    if (lt >= B.next) {
      B.next += MANTA.launchEvery;
      const sd = B.turn++ % 2 ? 'R' : 'L', c = B.turb[sd];
      if (!c.dead && !quiet(g)) {
        const toSkiff = B.n++ % 2 === 0;
        const target = toSkiff ? 'skiff' : pickTarget(g, lt + MANTA.launchFire + 1);
        if (target) { B.launch = { sd, at: lt, target, lockPt: null }; B.torp = toSkiff; c.launchAt = lt; ev(g, { k: 'lock', side: target, boss: sd }); }
      }
    }
    const L1 = B.launch;
    if (L1) {
      if (!L1.lockPt && lt >= L1.at + 0.45) L1.lockPt = L1.target === 'skiff' ? skiffCenter(K.x) : [g.players[L1.target].wx, CENTER_Y, 0];
      if (lt >= L1.at + MANTA.launchFire) {
        B.launch = null; B.torp = false;
        const sk = L1.target === 'skiff', fs = L1.at + MANTA.launchFire;
        addShot(g, { srcKind: 'boss', boss: L1.sd, target: L1.target, kind: sk ? 'torpedo' : 'plasma', hp: sk && K.jam > lt ? 2 : 1, fs, as: fs + (sk ? 1.5 : 1), from: part(B.pos, MANTA.muzzle, SGN[L1.sd]), to: L1.lockPt });
      }
    }
  } else if (B.phase === 2) {                                                  // 俯衝：鎖當下位置 → 1.5 秒後在地面標記判一次 → 回升後腹部露出繫扣 2 秒
    if (lt >= B.next) {
      B.next += MANTA.diveEvery;
      const target = quiet(g) ? null : pickTarget(g, lt + MANTA.diveHit);
      if (target) {
        const x = g.players[target].wx;
        B.dive = { at: lt, target, x, clasp: false };
        addShot(g, { srcKind: 'dive', silent: true, target, kind: 'dive', fs: lt, as: lt + MANTA.diveHit, from: [x, 0, -9], to: [x, 0, 0] });
        ev(g, { k: 'slam', side: target, x: r3(x), dive: true });
      }
    }
    const d = B.dive;
    if (d && !d.clasp && lt >= d.at + MANTA.claspAt) { d.clasp = true; spawnProp(g, { kind: 'anchor', clasp: true, pos: MANTA.clasp, t0: lt, t1: lt + MANTA.claspSec }); } // 撲空或撞中都會露出來；漏掉下一輪再出
  } else if (B.phase === 3) {                                                  // 每 3 秒：先向玩家射普通彈，0.75 秒後再向艇射魚雷
    if (!B.coreMax) { B.coreMax = B.coreHp = MANTA.coreHp[B.tier]; B.core = { get hp() { return B.coreHp; }, set hp(v) { B.coreHp = v; }, get max() { return B.coreMax; }, set max(v) { B.coreMax = v; } }; B.next = lt + MANTA.open + 0.5; }
    if (lt >= B.next) {
      B.next += MANTA.coreEvery;
      if (!quiet(g)) { const target = pickTarget(g, lt + 0.75 + 1); B.cyc = { at: lt, target, pt: target ? [g.players[target].wx, CENTER_Y, 0] : null, a: false, b: false }; if (target) ev(g, { k: 'lock', side: target, boss: 'core' }); B.torp = true; }
    }
    const c = B.cyc, from = part(B.pos, MANTA.core, 1);
    if (c) {
      if (!c.a && lt >= c.at + 0.75) { c.a = true; if (c.target) addShot(g, { srcKind: 'boss', boss: 'core', target: c.target, kind: 'plasma', fs: c.at + 0.75, as: c.at + 1.75, from, to: c.pt }); }
      if (!c.b && lt >= c.at + 1.5) { c.b = true; B.torp = false; B.cyc = null; addShot(g, { srcKind: 'boss', boss: 'core', target: 'skiff', kind: 'torpedo', hp: K.jam > lt ? 2 : 1, fs: c.at + 1.5, as: c.at + 3, from, to: skiffCenter(K.x) }); }
    }
  }
}

// ====================== 03 潮汐機廠 ======================
function addCell(g, side) {
  const R = g.rail;
  if (R.cells < 3) { R.cells++; ev(g, { k: 'cell', cells: R.cells, up: true }); return { pts: 100, note: '冷卻 +1' }; }
  const p = g.players[side]; p.ammo = Math.min(magOf(g, p), p.ammo + 2); ev(g, { k: 'refill', side, n: 2 });   // 滿格改補兩發
  return { pts: 100, note: '手槍 +2' };
}
// 冷卻生效：盾牆全開 3 秒、關掉一條已預警但還沒噴發的蒸汽帶，並通知首領
function coolant(g) {
  const R = g.rail, lt = g.lt, B = R.boss;
  for (const e of g.enemies) if (RAIL_TYPES[e.type].armor) e.openUntil = lt + 3;
  const st = R.shots.find((s) => !s.done && s.kind === 'band' && s.band === 'steam');
  if (st) { st.done = true; st.result = 'vented'; R.shots.splice(R.shots.indexOf(st), 1); ev(g, { k: 'fizzle', shot: st.id, steam: true }); }
  if (B && B.phase === 1 && B.punch && B.punch.landed) B.punch.litUntil = Math.max(B.punch.litUntil, B.punch.at + PUNCH.land + PUNCH.litValve); // 綠鎖多亮一會
  if (B && B.phase === 3 && B.cyc && lt < B.cyc.at + PUNCH.hot) { B.cyc.early = lt; if (!B.cyc.fired) { B.cyc.fired = true; if (B.cyc.target) ev(g, { k: 'unlock', boss: 'core' }); B.cyc.target = null; } } // 提前降溫，取消還沒發射的鉚釘
  ev(g, { k: 'coolant' });
}
STAGES[3] = {
  init(g, R, opt) {
    // 承接第二關剩電（最多三格）；從選關或再戰首領進來給一格
    R.cells = R.from ? 1 : clamp(opt.cells ?? 1, 0, 3); R.startCells = R.cells;
    R.bands = R.L.bands.map((b) => ({ ...b, stage: b.at < R.from ? 2 : 0 }));
    if (R.cells === 0 && !R.from) R.props.push({ id: ++R.propSeq, kind: 'valve', at: 3, side: -1, hand: true, state: 'idle', hits: 0, hitAt: null, by: null, fired: false }); // 零電進廠：手動閥，打中回一格
  },
  boss: (g) => updatePunch(g),
  update(g, dt) { this.route(g, dt); this.boss(g); },
  route(g) {
    const R = g.rail, lt = g.lt;
    for (const b of R.bands) {                                                 // 地面帶：提前 1.5 秒鎖在目標玩家原位置
      if (b.stage || lt < b.at - 1.5) continue;
      b.stage = 2;
      const target = pickTarget(g, b.at);
      if (!target) continue;
      const p = g.players[target], x = p.wx;
      addShot(g, { srcKind: 'band', silent: true, band: b.kind, target, kind: 'band', fs: lt, as: b.at, from: [x, 0, -14], to: [x, 0, 0], safe: p.pos <= 0 ? 1 : -1 }); // safe = 比較寬的安全方向
      ev(g, { k: 'band', side: target, kind: b.kind, x: r3(x) });
    }
  },
  prop(g, ctx, pr) {
    const R = g.rail, B = R.boss, lt = g.lt;
    if (pr.kind === 'coupler') {
      if (!pr.pin) return addCell(g, ctx.side);
      B.pins++; ev(g, { k: 'latch', side: ctx.side, left: PUNCH.pinNeed - B.pins, w: pr.pos, pts: 500 }); // 首領戰的插銷算進度，不補電
      if (B.pins >= PUNCH.pinNeed) { setPhase(g, 3); B.next = lt + PUNCH.vent + 0.3; B.coreMax = B.coreHp = PUNCH.coreHp[B.tier]; for (const o of R.props) if (o.pin && o.state === 'idle' && o !== pr) o.state = 'gone'; }
      return { pts: 500 };
    }
    if (pr.kind === 'boiler') return { pts: 100 };
    if (pr.hand) return addCell(g, ctx.side);
    if (R.cells > 0) { R.cells--; ev(g, { k: 'cell', cells: R.cells }); track(g, 'valve', { pid: pr.id }); coolant(g); return { pts: 100, note: '冷卻！' }; }
    // 沒電：手動轉兩次，第一發保留 2 秒
    if (pr.handAt != null && lt - pr.handAt <= 2) { coolant(g); return { pts: 150, note: '手動冷卻！' }; }
    pr.handAt = lt; return 'again';
  },
  // 空場又沒有即將到來的危險時，冷卻閥的標靶熄滅，不浪費電
  propLive(g, pr) {
    if (pr.kind !== 'valve' || pr.hand) return true;
    const R = g.rail, B = R.boss;
    return g.enemies.some((e) => RAIL_TYPES[e.type].armor) || R.shots.some((s) => !s.done && s.band === 'steam') || (!!B && (B.phase === 1 || B.phase === 3));
  },
  extra: (g) => ({ cells: g.rail.cells }),
  wall: (g) => { const z = g.rail.boss.pos[2]; return [[-2.6, 0, z - 2.3], [2.6, 5.6, z + 1.5]]; },
  targets(g) {
    const B = g.rail.boss, out = [], lt = g.lt;
    if (!B) return out;
    const pu = B.punch;
    if (B.phase === 1 && pu && pu.landed && lt < pu.litUntil && !B.latch[pu.sd].dead) out.push({ k: 'latch', sd: pu.sd, c: part(B.pos, PUNCH.latch, SGN[pu.sd]), r: PUNCH.latchR });
    if (coreOpen3(g)) out.push({ k: 'core', c: part(B.pos, PUNCH.core, 1), r: PUNCH.coreR });
    return out;
  },
  damage(g, ctx, b, dmg, hw) {
    const B = g.rail.boss, p = ctx.p;
    if (b.k === 'latch') {
      const c = B.latch[b.sd];
      if (B.phase !== 1 || c.dead || !STAGES[3].targets(g).some((t) => t.k === 'latch' && t.sd === b.sd)) return false;
      c.hp -= dmg + counterBonus(g, ctx) + modBonus(ctx); p.score += 20;
      ev(g, { k: 'bosshit', side: ctx.side, part: 'latch', sd: b.sd, hw, hp: Math.max(0, c.hp) });
      if (c.hp <= 0) {
        c.hp = 0; c.dead = true; c.deadAt = g.lt; p.score += 500; ctx.pts += 500;
        ev(g, { k: 'cannon', side: ctx.side, sd: b.sd, w: b.c, pts: 500 });
        if (B.latch.L.dead && B.latch.R.dead) { setPhase(g, 2); B.next = g.lt + 1; B.pins = 0; B.punch = null; for (const s of g.rail.shots) if (s.kind === 'wave') s.done = true; } // 進新階段：停掉前段還沒結算的地面攻擊
      }
      return true;
    }
    if (b.k === 'core') {
      if (!coreOpen3(g)) return false;                                         // 核心閉合時不扣血
      B.coreHp -= dmg + counterBonus(g, ctx) + modBonus(ctx); p.score += 30;
      ev(g, { k: 'bosshit', side: ctx.side, part: 'core', hw, hp: Math.max(0, B.coreHp) });
      if (B.coreHp <= 0) bossDown(g, ctx, part(B.pos, PUNCH.core, 1));
      return true;
    }
    return false;
  },
  snap(g) {
    const B = g.rail.boss, lt = g.lt, a = [], hide = [];
    if (B.phase < 4) a.push({ n: 'Idle', loop: 1 }, { n: 'Turn', loop: 1 });
    for (const sd of ['L', 'R']) {
      const c = B.latch[sd];
      if (c.dead) { a.push({ n: `Unlock${sd}`, at: r3(c.deadAt), hold: 1 }); if (lt - c.deadAt > 0.55) hide.push(`Lock${sd}`); }
      else a.push(...oneShot(`Punch${sd}`, c.punchAt, 1.72, lt));
    }
    if (B.crush) a.push(...oneShot('Crush', B.crush.at, 1.5, lt));
    if (B.phase === 3) { a.push({ n: 'Vent', at: r3(B.t0), hold: 1 }); if (B.cyc && B.cyc.early == null) a.push(...oneShot('Overload', B.cyc.at, 1.37, lt)); }
    if (B.phase === 4) a.push({ n: 'Shutdown', at: r3(B.t0), hold: 1 });
    const open = coreOpen3(g), pu = B.punch, cy = B.cyc;
    const bars = B.phase === 1 ? [{ label: '左綠鎖', hp: B.latch.L.hp, max: B.latch.L.max }, { label: '右綠鎖', hp: B.latch.R.hp, max: B.latch.R.max }] : B.phase === 3 ? [{ label: open ? '核心（降溫中，打！）' : '核心過熱，等它降溫', hp: B.coreHp, max: B.coreMax, hot: !open }] : [];
    const safe = PUNCH.crushSafe[g.humans > 1 ? 1 : 0];
    return snapBase(g, { model: 'foundry/boss/punchclock', anims: a, hide, bars, note: B.phase === 2 ? `黃插銷 ${'◆'.repeat(PUNCH.pinNeed - B.pins)}${'◇'.repeat(B.pins)}　鉗口夾下時往外側躲` : B.phase === 1 && pu && pu.landed && lt < pu.litUntil ? '綠鎖亮了，打！' : null,
      locks: cy && cy.target ? [{ side: cy.target, x: cy.lockPt ? r3(cy.lockPt[0]) : null, from: part(B.pos, PUNCH.core, 1) }] : [],
      marks: [...(pu && !pu.landed ? [{ x: r3(pu.x), at: r3(pu.at), until: r3(pu.at + PUNCH.land + PUNCH.waveFly), half: 0.38 }] : []),
        ...(B.crush && lt < B.crush.at + PUNCH.crushHit ? [{ x: 0, at: r3(B.crush.at), until: r3(B.crush.at + PUNCH.crushHit), half: safe, crush: true }] : [])] });
  },
};
function coreOpen3(g) {
  const B = g.rail.boss, c = B && B.cyc, lt = g.lt;
  if (!B || B.phase !== 3 || lt < B.t0 + PUNCH.vent || !c) return false;
  return c.early != null || lt >= c.at + PUNCH.hot;                            // 過熱期閉合；打閥可以提前開放
}
const sideValve = (g, sd) => spawnProp(g, { kind: 'valve', boss: true, side: sd, pos: [sd * 2.55, 0.18, -7.8], t0: g.lt, t1: g.lt + 7 });
function updatePunch(g) {
  const R = g.rail, lt = g.lt;
  const mk = () => ({ hp: 0, max: 0, dead: false, deadAt: null, punchAt: null });
  const B = enterBoss(g, PUNCH, { latch: { L: mk(), R: mk() }, turn: 0, rounds: 0, next: 0, punch: null, crush: null, pins: 0, coreHp: 0, coreMax: 0, cyc: null, cycles: 0 });
  if (!B || B.phase >= 4) return;
  B.pos = bossPos(g, PUNCH);
  if (B.phase === 0 && lt >= R.L.fightAt) { setPhase(g, 1); B.next = lt; for (const sd of ['L', 'R']) B.latch[sd].max = B.latch[sd].hp = PUNCH.latchHp[B.tier]; sideValve(g, 1); } // 開場給一支側閥
  if (B.phase === 3 && !B.core) B.core = { get hp() { return B.coreHp; }, set hp(v) { B.coreHp = v; }, get max() { return B.coreMax; }, set max(v) { B.coreMax = v; } };
  rescale(g, B.phase === 1 ? [[B.latch.L, PUNCH.latchHp], [B.latch.R, PUNCH.latchHp]] : B.phase === 3 ? [[B.core, PUNCH.coreHp]] : []);
  if (B.phase === 1) {                                                         // 左右交替沖壓：1 秒落地，地波再走 0.75 秒；落地起綠鎖可打 1.5 秒
    if (lt >= B.next) {
      B.next += PUNCH.punchEvery;
      let sd = B.turn++ % 2 ? 'R' : 'L';
      if (B.latch[sd].dead) sd = sd === 'L' ? 'R' : 'L';                        // 只剩一邊就繼續那一邊
      const target = quiet(g) ? null : pickTarget(g, lt + PUNCH.land + PUNCH.waveFly);
      if (target && !B.latch[sd].dead) {
        const x = g.players[target].wx;
        B.punch = { sd, at: lt, target, x, landed: false, litUntil: 0 }; B.latch[sd].punchAt = lt;
        ev(g, { k: 'slam', side: target, sd, x: r3(x) });
        if (++B.rounds % 2 === 0) sideValve(g, B.rounds % 4 === 0 ? 1 : -1);    // 每兩輪再給一支閥
      }
    }
    const pu = B.punch;
    if (pu && !pu.landed && lt >= pu.at + PUNCH.land) {
      pu.landed = true; pu.litUntil = pu.at + PUNCH.land + PUNCH.lit;
      const from = part(B.pos, PUNCH.face, SGN[pu.sd]);
      addShot(g, { srcKind: 'wave', boss: pu.sd, target: pu.target, kind: 'wave', fs: pu.at + PUNCH.land, as: pu.at + PUNCH.land + PUNCH.waveFly, from, to: [pu.x, 0, 0] });
      ev(g, { k: 'slamland', sd: pu.sd, w: from });
    }
  } else if (B.phase === 2) {                                                  // 鉗口：0.75 秒時中央壓區判一次；1.5 秒回位後亮出兩枚黃插銷 2 秒
    if (lt >= B.next && !quiet(g)) { B.next += PUNCH.crushEvery; B.crush = { at: lt, judged: false, pins: false }; ev(g, { k: 'crush' }); }
    const c = B.crush;
    if (c && !c.judged && lt >= c.at + PUNCH.crushHit) {
      c.judged = true;
      const safe = PUNCH.crushSafe[g.humans > 1 ? 1 : 0];
      for (const s of SIDES) { if (g.players[s].connected && Math.abs(g.players[s].wx) < safe) { zoneHit(g, s, 'crush'); if (g.phase !== 'playing') return; } }
      ev(g, { k: 'slamland', sd: 'C', w: [0, 0.1, -1] });
    }
    if (c && !c.pins && lt >= c.at + PUNCH.pinAt) { c.pins = true; for (const pos of PUNCH.pins) spawnProp(g, { kind: 'coupler', pin: true, pos, t0: lt, t1: lt + PUNCH.pinSec }); }
  } else if (B.phase === 3) {                                                  // 每 4 秒：前 1.5 秒過熱（第 0.94 秒射鉚釘），之後 2.5 秒開放
    if (lt >= B.next) {
      B.next += PUNCH.cycle;
      const q = quiet(g), target = q ? null : pickTarget(g, lt + PUNCH.rivetAt + 1);
      B.cyc = { at: lt, target, lockPt: null, fired: q || !target, early: null };
      if (target) ev(g, { k: 'lock', side: target, boss: 'core' });
      if (++B.cycles % 2 === 1) sideValve(g, B.cycles % 4 === 1 ? -1 : 1);      // 每兩輪送一支閥
    }
    const c = B.cyc;
    if (c && c.target) {
      if (!c.lockPt && lt >= c.at + 0.45) c.lockPt = [g.players[c.target].wx, CENTER_Y, 0];
      if (!c.fired && lt >= c.at + PUNCH.rivetAt) { c.fired = true; addShot(g, { srcKind: 'boss', boss: 'core', target: c.target, kind: 'rivet', fs: c.at + PUNCH.rivetAt, as: c.at + PUNCH.rivetAt + 1, from: part(B.pos, PUNCH.core, 1), to: c.lockPt }); c.target = null; }
    }
  }
}
