// 《手機神槍手》末班車 3D（第三人稱）的伺服器邏輯：玩家橫移、敵人排程、來彈（鎖定 → 發射 → 飛行 → 結算）、
// 五款武器與拾取、環境物件、完美閃避與首領「吞街者」。
// 資料與空間定義在 public/gun/rail-shared.js（與顯示端共用）。這裡的函式都直接操作 GunGame 實例。
// 時基：關卡內一律用 g.lt（關卡秒數）。玩家位置歷史也記 g.lt，才能跟子彈的抵達時刻直接比較。
import {
  BEAT, ON_BEAT_WINDOW, ON_BEAT_BONUS, INTERCEPT_PTS, RAIL_TYPES, ENEMY_HEIGHT, CENTER_Y, SLIDE_MAX_SPEED, ARRIVE_SEC,
  LOCK_FREEZE, DODGE_TOL, SHOT_RADIUS, SETTLE_GRACE, PERFECT_WINDOW, PERFECT_CD, COUNTER_SEC, COUNTER_KEEP, ATTACK_GAP,
  WEAPONS, TOKEN, tokenPos, PROPS, PROP_R, propAt, propTarget, propWindow, signLanding, BOSS, bossZ, bossPart, fistAt,
  GROUND, bastionOpen, propRadius, isFlyer,
  laneOf, planEnemy, enemyAt, weakWorld, muzzleWorld, enemyCenter, hitEnemy, hitSphere, shotAt,
  worldToScreen, screenRay, raySphere, rayBox, beatError,
} from '../public/gun/rail-shared.js';
import { levelOf, LEVEL_COUNT, skiffCenter, ACTION } from '../public/gun/rail-levels.js';
import { STAGES } from './gun-rail-stages.js';
import { expressStage, expressInit, expressPaused, expressAdvance, expressDraftShot, expressOn, expressEmpty, expressSalvage, expressFocus, expressEnd } from './gun-rail-express.js';
import { track, trackStart, payClear, payBoss } from './gun-album.js';
import { supPerfect, supObpass, supSpend, supAim, supAfter, supTrigger, supReload, supSpecial, supFork, supPickup, supSwap, supProp, supForge, supIntercept, supLethal, supHurt, supKill, supSpawn, supUpdate, supMarked, supBossDown, supEnd } from './gun-support.js';
import './gun-rail-stages45.js';                                               // 第四、五關的掛勾（登記到同一張 STAGES）

const SIDES = ['A', 'B'];
// 機甲改造（房間內有效）：零件在每局結束時依成績發；在大廳 / 結算畫面射改造靶升級
import { MODS, modCost, magOf } from '../public/gun/mods-shared.js';
export { MODS, modCost };
const DMG_EVERY = [0, 4, 3, 2];              // 傷害改造：每幾次有效命中多 1 點
const teamHp = (g) => MAX_HP + Math.max(...SIDES.map((s) => (g.players[s].connected ? g.players[s].mods?.armor || 0 : 0)));
const SGN = { L: -1, R: 1 };
const MAX_HP = 5, TAP_CD = 0.11, HOLD_TIMEOUT = 0.6, HIST_SEC = 1.3;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const r1 = (v) => Math.round(v * 10) / 10;
const r3 = (v) => Math.round(v * 1000) / 1000;
const r3v = (a) => a.map(r3);
const along = (ray, t) => [ray.o[0] + ray.d[0] * t, ray.o[1] + ray.d[1] * t, ray.o[2] + ray.d[2] * t];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const dist = (a, b) => len(sub(a, b));

const freshStats = () => ({
  dodged: 0, intercepts: 0, hurtBy: 0, perfects: 0, saves: 0, env: 0,
  weapon: 'pulse', special: 0, hold: false, twinWeak: 0, got: {}, taught: false, threats: [],
  counter: 0, counterLeft: null, perfectAt: -Infinity, dmgN: 0,
  act: null, actSeq: -1, actT: -Infinity, joinLt: -Infinity, cleared: 0, crashed: 0,   // 跳 / 蹲：目前的動作 { k, at }、已過 / 撞到的障礙數
});
export function railInitPlayer(p) {
  Object.assign(p, { pos: 0, base: 0, range: 1.55, wx: 0, slideSeq: -1, slideT: -Infinity, slideAt: -Infinity, seenAt: 0, posHist: [] }, freshStats());
}
// opt.level：第幾關；opt.from：從第幾秒開始（再戰首領，成績註明為練習）；opt.cells：帶進第三關的剩電
export function railStart(g, opt = {}) {
  const from = Number(opt.from) || 0, level = levelOf(opt.level).id, L = levelOf(level);
  g.level = level;
  const R = g.rail = {
    level, L, idx: 0, shots: [], shotSeq: 0, turn: 0, tokens: [], tokenSeq: 0, rockets: [], volleySeq: 0, propSeq: 1000,
    hazards: (L.hazards || []).map((h) => ({ ...h, done: h.at < from, fail: [] })),   // 再戰首領：不補算過去的障礙
    props: L.props.map((p) => ({ ...p, lv: level, state: from ? 'gone' : 'idle', hits: 0, hitAt: null, by: null, fired: false })),
    drops: L.drops.map((d) => ({ ...d, done: d.at < from })), teach: L.teach.map((t, i) => ({ ...t, i, stage: t.at < from ? 3 : 0, targets: [] })),
    maxHp: MAX_HP, gain: null, cancelled: [], healed: false, boss: null, deadAt: null, retry: from > 0, timeout: false, from, opt,
    stage: L.express ? expressStage(L) : STAGES[level] || {}, bossLv: L.express ? L.express.boss : level, shift: L.bossShift || 0,   // 夜班快線：合成的掛勾；首領時間平移
  };
  if (from) { g.lt = from - 2; while (R.idx < L.enemies.length && L.enemies[R.idx].sb * BEAT < from) R.idx++; }
  for (const s of SIDES) {
    const p = g.players[s], lane = laneOf(s, g.humans);
    Object.assign(p, { pos: 0, base: lane.base, range: lane.range, wx: lane.base, posHist: [] }, freshStats(), { grpHit: null, ex: null });
  }
  if (L.express) expressInit(g, R, opt.plan || { seed: 0 });
  trackStart(g, R);                                                             // 乘客簿：這一局自己的計數
  R.maxHp = g.hp = teamHp(g);                                                   // 裝甲改造：取在場最高的一位
  STAGE(g).init?.(g, R, opt);
}
const STAGE = (g) => g.rail.stage;
// 事件：唯一 ID（GunGame.emit）＋ 關卡時間
export const ev = (g, e) => g.emit({ lt: r3(g.lt), ...e });

// ---------- 玩家橫移與位置歷史 ----------
const slotOf = (g, side) => `${g.humans}${side}`;
function pushHist(g, side, extra) {
  const p = g.players[side];
  p.posHist.push({ at: g.lt, wx: p.wx, slot: slotOf(g, side), ...extra });
  while (p.posHist.length > 2 && p.posHist[0].at < g.lt - HIST_SEC) p.posHist.shift();
}
// 手機送來的橫向位置：{ p: -1..1, seq, t }。限幅、限速，拒絕重播與過舊的資料
// 手機自己的時間戳 t 只拿來跟「同一支手機」的上一筆比，不同手機之間不互比；歷史一律記伺服器收到時的關卡時間
// ---------- 跳 / 蹲 ----------
// msg = { k: 'jump' | 'duck', seq, t, lag }。伺服器只記「什麼動作、幾秒開始」，過不過障礙在障礙抵達時依當下姿勢結算；不接受客戶端自報成功
export function railAct(g, side, msg) {
  const p = g.players[side], R = g.rail;
  if (!p || !p.connected || g.phase !== 'playing' || !R) return false;
  const k = msg.k === 'jump' || msg.k === 'duck' ? msg.k : null, seq = Number(msg.seq), t = Number(msg.t);
  if (!k) return false;
  if (!p.kb) {
    if (!Number.isFinite(seq) || seq <= p.actSeq) return false;                // 重播或亂序：丟掉
    if (Number.isFinite(t) && t < p.actT - 50) return false;
    p.actSeq = seq; if (Number.isFinite(t)) p.actT = Math.max(p.actT, t);
  }
  const lt = g.lt;
  if (p.act && lt < p.act.at + ACTION.len) return false;                       // 一次只有一個上下動作（跳蹲互斥、限速）
  // 有限回溯：手勢開始到伺服器收到的延遲，最多算 0.15 秒（跟射擊的延遲補償同一個量級）
  let at = lt - clamp(Number(msg.lag) / 1000 || 0, 0, 0.15);
  // 預先緩衝：按早了一點（有效片段會在障礙前 0.12 秒內結束）就把動畫起點往後挪，畫面與判定一致
  const W = ACTION[k], h = R.hazards.find((x) => !x.done && x.act === k && x.at >= lt);
  if (h && at + W.to < h.at && at + W.to + ACTION.buffer >= h.at) at = h.at - W.to;
  p.act = { k, at };
  ev(g, { k: 'act', side, act: k, at: r3(at) });
  return true;
}
// 障礙抵達（里程 6×T）：T 前 2 秒到通過都在線的玩家各自判定；任何人失敗，全隊共用生命只扣 1
function updateHazards(g) {
  const R = g.rail, lt = g.lt;
  for (const h of R.hazards) {
    if (h.done || lt < h.at) continue;
    h.done = true;
    const fails = [];
    for (const s of SIDES) {
      const p = g.players[s];
      if (!p.connected || p.joinLt > h.at - 2) continue;                       // 剛加入的人從下一道開始
      const a = p.act, u = a ? h.at - a.at : -1, W = ACTION[h.act];
      const ok = !!a && a.k === h.act && u >= W.from - 1e-6 && u <= W.to + 1e-6; // 動作錯、沒做、太早結束、太晚都算失敗
      if (ok) { p.cleared++; ev(g, { k: 'obpass', side: s, hid: h.id, act: h.act }); expressOn(g, h.act, s); supObpass(g, s, h.act); track(g, 'obpass', { hid: h.id }); }
      else { p.crashed++; p.hurtBy++; fails.push(s); ev(g, { k: 'obhit', side: s, hid: h.id, act: h.act, wx: r3(p.wx), why: !a || lt >= a.at + ACTION.len ? 'none' : a.k !== h.act ? 'wrong' : u < W.from ? 'late' : 'early' }); }
    }
    h.fail = fails;
    if (fails.length) { g.takeHit({ obstacle: h.id, sides: fails, x: 800, y: 450, lt: r3(lt) }); if (g.phase !== 'playing') return; } // 直接扣，不經過任何無敵窗；兩人都失敗也只扣一次
  }
}
export function railSlide(g, side, msg) {
  const p = g.players[side];
  if (!p || !p.connected) return false;
  const v = Number(msg.p), seq = Number(msg.seq), t = Number(msg.t);
  if (!Number.isFinite(v)) return false;
  if (!p.kb) {
    if (!Number.isFinite(seq) || seq <= p.slideSeq) return false;             // 重播或亂序
    if (Number.isFinite(t) && t < p.slideT - 50) return false;                 // 手機時間倒退：過舊
    p.slideSeq = seq; if (Number.isFinite(t)) p.slideT = Math.max(p.slideT, t);
  }
  const dt = clamp(g.time - p.slideAt, 1 / 120, 0.1);
  const maxStep = SLIDE_MAX_SPEED * dt;
  if (msg.reset) p.pos = clamp(v, -1, 1);                                      // 校正：直接歸位
  else p.pos = clamp(clamp(v, p.pos - maxStep, p.pos + maxStep), -1, 1);
  p.slideAt = g.time;
  p.wx = p.base + p.pos * p.range;
  pushHist(g, side, msg.reset ? { reset: true } : null);
  return true;
}
// 某一刻的世界 x：前後樣本很近就內插，否則取前一筆（伺服器當時認定的位置）。沒有更早的樣本 → null
function wxAt(p, T) {
  const h = p.posHist;
  let a = null, b = null;
  for (const s of h) { if (s.at <= T) a = s; else { b = s; break; } }
  if (!a) return null;
  if (!b || b.at - a.at > 0.1 || b.reset || b.jump) return a.wx;
  return a.wx + (b.wx - a.wx) * (T - a.at) / (b.at - a.at);
}
// 來彈抵達時刻 T 的判定。回傳 'hit' | 'pass' | 'perfect'
//   受傷與否只看抵達那一刻的位置（延後結算只是等資料，晚移不會過關）
//   完美：抵達前 220 ms 還在危險範圍內，之後向外越界，並一路保持在外到抵達
export function judgeDodge(p, x, T, tol) {
  const at = wxAt(p, T) ?? p.wx;
  if (Math.abs(at - x) <= tol) return 'hit';
  const before = wxAt(p, T - PERFECT_WINDOW);
  if (before == null || Math.abs(before - x) > tol) return 'pass';             // 樣本不足，或早就躲開了
  const win = p.posHist.filter((s) => s.at > T - PERFECT_WINDOW - 0.08 && s.at <= T + SETTLE_GRACE);
  if (!win.length || win.some((s) => s.reset || s.jump || s.slot !== win[0].slot)) return 'pass'; // 校正跳位、切槽、換位
  let out = false;
  for (const s of win) {
    if (s.at <= T - PERFECT_WINDOW || s.at > T) continue;
    const o = Math.abs(s.wx - x) > tol;
    if (out && !o) return 'pass';                                             // 越界後又折回來過
    out = out || o;
  }
  return 'perfect';
}

// ---------- 攻擊排程：每位玩家每 1.5 秒最多一次需要閃避的攻擊 ----------
export function reserve(g, side, T) {
  const p = g.players[side];
  p.threats = p.threats.filter((t) => t > g.lt - 1);
  if (p.threats.some((t) => Math.abs(t - T) < ATTACK_GAP - 1e-6)) return false;
  p.threats.push(T);
  return true;
}
// 輪流挑一位在線玩家；跟他已經排定的攻擊撞期就換另一位，都不行 → null（取消這一發）
export function pickTarget(g, T) {
  const live = SIDES.filter((s) => g.players[s].connected);
  if (!live.length) return null;
  const first = g.rail.turn++ % live.length;
  for (let i = 0; i < live.length; i++) { const s = live[(first + i) % live.length]; if (reserve(g, s, T)) return s; }
  return null;
}
export function addShot(g, o) {
  const R = g.rail;
  const shot = { id: ++R.shotSeq, done: false, result: null, teach: false, hp: 1, ...o, fb: o.fs / BEAT, ab: o.as / BEAT };
  R.shots.push(shot);
  if (!o.silent) ev(g, { k: 'efire', shot: shot.id, eid: o.src ?? null, from: o.srcKind, side: o.target, kind: o.kind });
  return shot;
}
export const quiet = (g) => !g.practice && g.lt >= g.rail.L.deadline - 2;   // 截止前最後兩秒不再有新攻擊

// ---------- 主迴圈 ----------
export function railUpdate(g, dt) {
  if (g.rail.ex && expressPaused(g)) return;                                    // 改裝選擇：里程與戰鬥時鐘暫停
  g.lt += dt;
  if (g.rail.ex) { expressAdvance(g); if (g.rail.ex.draft) return; }            // 區界：清場 → 改裝（下一區的東西等發車才出）/ 首領前整備
  const lt = g.lt, beat = lt / BEAT, R = g.rail;
  // 站位：人數改變時平滑換位（單人居中 ±1.55；雙人各據一側 ±0.65）
  for (const s of SIDES) {
    const p = g.players[s], lane = laneOf(s, g.humans), k = Math.min(1, dt * 3);
    const moving = Math.abs(lane.base - p.base) > 0.02 || Math.abs(lane.range - p.range) > 0.02;
    p.base += (lane.base - p.base) * k; p.range += (lane.range - p.range) * k;
    p.wx = p.base + p.pos * p.range;
    // 補靜止樣本：手機不動時不會送資料，歷史裡也要有「這段時間都站在這裡」
    const last = p.posHist[p.posHist.length - 1];
    if (p.connected && (moving || !last || lt - last.at >= 0.03)) pushHist(g, s, moving ? { jump: true } : null);
    // 反擊倒數：有可以打的目標才開始算 2 秒；沒有目標時最多記 6 秒
    if (p.counter > 0) {
      p.counter -= dt;
      if (p.counterLeft == null && hasTarget(g)) p.counterLeft = COUNTER_SEC;
      else if (p.counterLeft != null) p.counterLeft -= dt;
      if ((p.counterLeft != null && p.counterLeft <= 0) || (p.counterLeft == null && p.counter <= 0)) { p.counter = 0; p.counterLeft = null; }
    }
    // 雙管連射：按住只是意圖，射速由這裡控制。心跳一斷、抬槍、換槍都停
    if (p.hold && (!p.connected || p.weapon !== 'twin' || p.reloading || (!p.kb && g.time - p.seenAt > HOLD_TIMEOUT))) p.hold = false;
    if (p.hold && p.cd <= 0) railTrigger(g, s, p, 0, true);
  }
  if (g.phase !== 'playing') return;
  if (R.deadAt != null) { // 首領已擊破：關閉傷害、停止出怪，4 秒後進站
    if (lt >= R.deadAt + ARRIVE_SEC) finish(g, 'clear');
    return;
  }
  // 補一格共用生命（106 秒）
  if (!R.healed && lt >= R.L.retryAt) { R.healed = true; if (g.hp < R.maxHp) { g.hp++; ev(g, { k: 'heal' }); } }
  // 敵人登場：被取消的增援組別在生成前就略過
  while (R.idx < R.L.enemies.length && R.L.enemies[R.idx].sb <= beat) {
    const plan = R.L.enemies[R.idx++];
    if (plan.group && R.cancelled.includes(plan.group)) continue;
    spawnEnemy(g, plan);
  }
  for (let i = g.enemies.length - 1; i >= 0; i--) {
    const e = g.enemies[i];
    if (e.flash > 0) e.flash -= dt;
    const st = enemyAt(e, beat);
    e.pos = st.pos; e.t = -st.pos[2];
    const T = RAIL_TYPES[e.type];
    if (T.beam) {                                                              // 稜鏡：不鎖人，改在兩側各投一條地面光束（由該關的掛勾建立）
      if (e.as != null && beat >= e.as && !st.leaving && !e.beamed) { e.beamed = true; if (R.hazards.some((b) => Math.abs(b.at - e.ab * BEAT) < ATTACK_GAP) || !STAGE(g).beam?.(g, e)) cancelAttack(g, e); }
      if (e.as != null && e.beamed && !e.fired && beat >= e.fb) { e.fired = true; ev(g, { k: 'efire', eid: e.id, from: 'enemy', kind: 'beam' }); }
    } else if (e.as != null && beat >= e.as && !st.leaving) {
      if (!e.target) {
        // ◆ 鎖送電艇（艇有自己的狀態，不在 players 裡）；★ 輪流鎖玩家，跟地面帶或別的來彈撞期就取消
        e.target = e.skiff ? (R.skiff ? 'skiff' : null) : [...(R.L.bands || []), ...R.hazards].some((b) => Math.abs(b.at - e.ab * BEAT) < ATTACK_GAP) ? null : pickTarget(g, e.ab * BEAT);
        if (!e.target) { cancelAttack(g, e); continue; }                       // 撞期：取消後一發，連紅色預警一起
        ev(g, { k: 'lock', side: e.target, eid: e.id });
      }
      // 抬槍結束就把鎖定點定住：之後玩家移開，子彈照樣飛向舊位置
      if (!e.lockPt && beat >= e.as + LOCK_FREEZE) e.lockPt = e.target === 'skiff' ? skiffCenter(R.skiff.x) : [g.players[e.target].wx, CENTER_Y, 0];
    }
    if (!T.beam && e.as != null && !e.fired && beat >= e.fb && e.lockPt) {
      e.fired = true;
      const o = { src: e.id, srcKind: 'enemy', target: e.target, kind: T.shot || (T.shell ? 'shell' : 'plasma'), hp: e.target === 'skiff' && R.skiff.jam > lt ? 2 : 1, fs: e.fb * BEAT, as: e.ab * BEAT, from: muzzleWorld(e.type, e.pos), to: e.lockPt };
      addShot(g, o);
      if (T.trail) addShot(g, { ...o, fs: o.fs + T.trail, as: o.as + T.trail, silent: true, decoy: true, done: true, result: 'decoy' });   // 警監的第二枚：同一落點的尾跡，不傷人、不能攔
    }
    if (beat >= e.eb) g.enemies.splice(i, 1);
  }
  updateTeach(g);
  updateDrops(g);
  updateProps(g);
  updateRockets(g);
  updateHazards(g);
  if (g.phase !== 'playing') return;
  STAGE(g).update?.(g, dt);
  // 絕對截止：沒擊破就失敗。練習模式取消時間上限
  if (g.phase === 'playing' && R.deadAt == null && !g.practice && lt >= R.L.deadline) { R.timeout = true; finish(g, 'fail'); }
  if (g.phase !== 'playing' || R.deadAt != null) return;
  supUpdate(g);
  settleShots(g);
}
export function spawnEnemy(g, plan) {
  const T = RAIL_TYPES[plan.type];
  const e = { id: ++g.enemySeq, ...plan, lv: plan.zl || g.rail.bossLv, hp: T.hp, maxHp: T.hp, flash: 0, target: null, lockPt: null, fired: false, pos: plan.from, t: 0 };
  g.enemies.push(e);
  supSpawn(g, e);
  return e;
}
export function cancelAttack(g, e) {
  if (e.as == null || e.fired) return false;
  const had = !!e.target;
  e.as = null; e.fb = null; e.ab = null; e.atk = false; e.target = null; e.lockPt = null;
  if (had) ev(g, { k: 'unlock', eid: e.id });
  return true;
}
function hasTarget(g) {
  const beat = g.lt / BEAT;
  if (g.enemies.some((e) => beat < e.lb && e.pos[2] > -16)) return true;
  return bossTargets(g).length > 0;
}
// 血量歸零（不經過 finish）：成長模式的成績與返程保單在這裡結
export function railDown(g) { if (g.rail) expressEnd(g, 'fail'); }
export function railHurt(g, before) { if (g.rail) supHurt(g, before); }          // 隊伍實際掉血之後
export function railReload(g, side, gesture) { if (g.rail && g.phase === 'playing') supReload(g, side, gesture); }
function finish(g, result) {
  const R = g.rail;
  g.phase = 'over'; g.phaseTime = 0; g.result = result;
  g.enemies = []; R.shots = []; R.tokens = []; R.rockets = [];
  for (const s of SIDES) g.players[s].hold = false;
  // 正式成績：練習與「再戰首領」不進排行，也不覆寫連續闖關帶到下一關的狀態
  const formal = !g.blown && !R.retry && !g.practice;
  if (R.L.express) { if (!g.blown && !R.grow) g.bestExpress = Math.max(g.bestExpress || 0, g.totalScore); }   // 成長模式的成績另外記，不蓋標準快線
  else if (!g.blown && !R.retry) { if (R.level === 1) g.bestTrain = Math.max(g.bestTrain, g.totalScore); else g.bestLv[R.level] = Math.max(g.bestLv[R.level] || 0, g.totalScore); }
  if (result === 'clear' && formal && !R.L.express) {
    const was = g.expressOpen;
    g.campaign = { level: R.level, cells: R.skiff ? R.skiff.cells : R.cells ?? null }; g.cleared = Math.max(g.cleared || 0, R.level);
    if (!was && g.expressOpen) ev(g, { k: 'exopen' });                         // 第一次完整破關：解鎖夜班快線
  }
  // 零件：每 4000 分 1 個、通關再加 2、至少 1 個（「再戰吞街者」減半）
  R.gain = {};
  for (const s of SIDES) {
    const p = g.players[s];
    if (!p.connected) continue;
    let n = Math.max(1, Math.floor(p.score / 4000) + (result === 'clear' ? 2 : 0));
    if (R.retry) n = Math.max(1, Math.floor(n / 2));
    p.parts += n; R.gain[s] = n;
  }
  if (result === 'clear') { track(g, 'clear', { cells: R.skiff ? R.skiff.cells : null }); payClear(g, R); if (R.L.express) payBoss(g, R); }
  supEnd(g, result);                                                          // 支援卡：首領區的委託、謝幕煙火
  expressEnd(g, result);
  ev(g, { k: result === 'clear' ? 'clear' : 'over', reason: R.timeout ? 'timeout' : undefined });
}

// 來彈：只在抵達時結算一次。移出彈道就沒事，沒有按一下就無敵的時間
function settleShots(g) {
  const R = g.rail, lt = g.lt;
  for (let i = R.shots.length - 1; i >= 0; i--) {
    const s = R.shots[i];
    if (!s.done && lt >= s.as + SETTLE_GRACE) {
      s.done = true;
      if (s.target === 'skiff') { STAGE(g).torpedo(g, s); continue; }           // 魚雷只在艇的 Center 結算，跟玩家身位無關
      const p = g.players[s.target];
      const sc = worldToScreen(GROUND[s.kind] ? [s.to[0], CENTER_Y, 0] : s.to);
      const j = p.connected ? judgeDodge(p, s.to[0], s.as, DODGE_TOL[s.kind]) : 'gone';
      if (j === 'hit' && s.grp && p.grpHit === s.grp) { s.result = 'dup'; continue; }   // 齊射 / 雙光束共用一個威脅：每人至多中一次
      if (j === 'hit') {
        if (s.grp) p.grpHit = s.grp;
        // 每位玩家一次教學容錯：在第一顆教學彈結算之前，第一次沒躲掉（含 6 秒那顆）只算擦傷
        if (!p.taught) { p.taught = true; s.result = 'graze'; ev(g, { k: 'graze', shot: s.id, side: s.target, x: r1(sc.x), y: r1(sc.y) }); }
        else if (supLethal(g, s)) { s.result = 'saved'; ev(g, { k: 'graze', shot: s.id, side: s.target, x: r1(sc.x), y: r1(sc.y) }); }   // 末班急救：這一顆不扣血
        else {
          s.result = 'hit'; p.hurtBy++;
          g.takeHit({ side: s.target, shot: s.id, x: r1(sc.x), y: r1(sc.y), lt: r3(lt) });
          if (g.phase !== 'playing') return;
        }
      } else {
        // 完美閃避：只有真正擦身的敵彈。地波（碰撞區）、訓練燈的教學彈、練習免傷、冷卻中都只算普通
        const perfect = j === 'perfect' && !GROUND[s.kind] && !s.teach && !g.blown && lt - p.perfectAt >= PERFECT_CD;
        s.result = perfect ? 'perfect' : 'pass';
        if (j !== 'gone') p.dodged++;
        const dir = p.wx >= s.to[0] ? 1 : -1;
        ev(g, { k: 'pass', shot: s.id, side: s.target, dir, x: r1(sc.x), y: r1(sc.y), perfect });
        if (s.band === 'press' && j !== 'gone') track(g, 'press', { at: s.as });
        if (perfect) {
          p.perfects++; p.perfectAt = lt; p.score += 100;
          p.counter = COUNTER_KEEP; p.counterLeft = hasTarget(g) ? COUNTER_SEC : null;
          ev(g, { k: 'perfect', side: s.target, shot: s.id, dir, w: [r3(p.wx), CENTER_Y, 0], pts: 100 });
          track(g, 'perfect', { shot: s.id });
          supPerfect(g, s.target, dir);                                          // 支援卡：擦身返擊、左右交鋒
          expressOn(g, 'perfect', s.target);                                     // 餘電回收：同一枚來彈只會有一次完美閃避
        }
      }
      if (s.teach) p.taught = true;
    }
    if (lt > s.as + (GROUND[s.kind] ? 0.4 : 1)) R.shots.splice(i, 1);
  }
}

// ---------- 教學彈 / 校準彈：路肩訓練燈，每位在線玩家各一顆 ----------
function updateTeach(g) {
  const R = g.rail, lt = g.lt;
  for (const t of R.teach) {
    if (t.stage === 0 && lt >= t.at - 1) {
      t.stage = 1;
      for (const s of SIDES) if (g.players[s].connected && reserve(g, s, t.at + 2)) { t.targets.push({ side: s, lockPt: null }); ev(g, { k: 'lock', side: s, lamp: t.i }); }
    }
    if (t.stage === 1 && lt >= t.at - 0.55) { t.stage = 2; for (const x of t.targets) x.lockPt = [g.players[x.side].wx, CENTER_Y, 0]; }
    if (t.stage === 2 && lt >= t.at) {
      t.stage = 3;
      for (const x of t.targets) addShot(g, { srcKind: 'lamp', lamp: t.i, target: x.side, kind: 'plasma', fs: t.at, as: t.at + 2, from: t.from, to: x.lockPt, teach: true });
    }
  }
}

// ---------- 武器補給 ----------
function updateDrops(g) {
  const R = g.rail, lt = g.lt;
  for (const d of R.drops) {
    if (d.done || lt < d.at) continue;
    d.done = true;
    if (d.refill) { for (const s of SIDES) if (g.players[s].connected) g.players[s].ammo = magOf(g, g.players[s]); ev(g, { k: 'refill', n: 8 }); }
    if (!d.choice && !d.weapon) continue;
    const list = d.choice || [d.weapon], key = d.unless || `d${d.id}`;
    for (const s of SIDES) {
      const p = g.players[s];
      if (!p.connected || p.got[key]) continue;                                // 保底只補給還沒拿到的人
      list.forEach((weapon, k) => R.tokens.push({ id: ++R.tokenSeq, key, weapon, side: s, pos: tokenPos(s, g.humans, k, list.length), from: lt, until: lt + (d.life || TOKEN.life) }));
    }
  }
  for (let i = R.tokens.length - 1; i >= 0; i--) {
    const t = R.tokens[i];
    if (t.follow) { const pr = R.props.find((p) => p.id === t.follow); const c = propTarget(pr, lt); t.pos = [c[0], c[1] + 0.2, c[2] + 0.35]; }
    if (lt >= t.until) R.tokens.splice(i, 1);
  }
}
function tokenHit(g, side, ray) {
  const p = g.players[side];
  let best = null;
  for (const t of g.rail.tokens) {
    if ((t.side && t.side !== side) || p.got[t.key] || g.lt < t.from) continue;
    const d = hitSphere(ray, t.pos, TOKEN.r, 12);
    if (d != null && (!best || d < best.d)) best = { d, t };
  }
  return best && best.t;
}
function equip(g, side, weapon) {
  const p = g.players[side];
  p.weapon = weapon; p.special = weapon === 'pulse' ? 0 : WEAPONS[weapon].ammo; p.twinWeak = 0;
  p.hold = false;                                                              // 換槍一律停火，要重新按下
}
function take(g, side, t) {
  const R = g.rail, p = g.players[side];
  p.got[t.key] = true;
  R.tokens = R.tokens.filter((o) => !(o.key === t.key && o.side === side));    // 二選一：另一個也收掉；別人的那一份不動
  equip(g, side, t.weapon);
  supPickup(g, side, t.weapon);                                                // 拆件拼裝 / 短促連射
  ev(g, { k: 'pickup', side, weapon: t.weapon, tid: t.id, w: r3v(t.pos) });
}

// ---------- 環境物件 ----------
function updateProps(g) {
  const R = g.rail, lt = g.lt;
  for (const pr of R.props) {
    if (pr.pos && pr.state === 'idle' && lt > pr.t1) pr.state = 'gone';          // 首領戰的定點物件：時間到就收回
    if (pr.state !== 'hit' || pr.fired) continue;
    const P = PROPS[pr.kind];
    if (lt < pr.hitAt + (P.delay || 0)) continue;
    pr.fired = true;                                                           // 連鎖固定一次
    if (pr.kind === 'cylinder') {
      const c = propTarget(pr, lt);
      envDamage(g, pr, g.enemies.filter((e) => dist(enemyCenter(e.type, e.pos), c) <= P.radius).map((e) => [e, P.dmg]), c);
    } else if (pr.kind === 'sign') {                                           // 招牌落地才算碰撞
      const c = signLanding(pr, lt);
      envDamage(g, pr, g.enemies.filter((e) => e.type !== 'drone' && Math.abs(e.pos[0] - c[0]) <= P.halfX && Math.abs(e.pos[2] - c[2]) <= P.halfZ).map((e) => [e, P.dmg]), c);
    } else if (pr.kind === 'boiler') {                                         // 鍋爐：3.5 m 內小怪各 3 傷，關著的盾牆也被炸開
      const c = propTarget(pr, lt), near = g.enemies.filter((e) => dist(enemyCenter(e.type, e.pos), c) <= P.radius);
      for (const e of near) if (RAIL_TYPES[e.type].armor) e.openUntil = lt + 3;
      envDamage(g, pr, near.map((e) => [e, P.dmg]), c);
    } else if (pr.kind === 'kiosk') {                                          // 鐵門升起，露出電磁槍；兩人各自可以拿一次
      R.tokens.push({ id: ++R.tokenSeq, key: 'kiosk', weapon: pr.gives, side: null, follow: pr.id, pos: propTarget(pr, lt), from: lt, until: Math.max(lt + 1.2, pr.at + 2) });
    }
  }
}
function triggerProp(g, ctx, pr) {
  const lt = g.lt, P = PROPS[pr.kind];
  if (pr.state !== 'idle') return false;
  const c = propTarget(pr, lt);
  if (PROPS[pr.kind].model) {                                                  // 第二、三關的物件：效果由各關決定（可能要打兩次，或暫時不收）
    const r = STAGE(g).prop(g, ctx, pr, c);
    if (r === 'again') { pr.hits++; ev(g, { k: 'prophit', side: ctx.side, pid: pr.id, w: r3v(c) }); return true; }
    if (!r) return false;
    pr.state = 'hit'; pr.hitAt = lt; pr.by = ctx.side; ctx.p.score += r.pts ?? 100; expressSalvage(g, ctx.side, pr);
    if (!PROPS[pr.kind].delay) pr.fired = true;
    ev(g, { k: 'prop', side: ctx.side, pid: pr.id, kind: pr.kind, w: r3v(c), pts: r.pts ?? 100, note: r.note });
    supProp(g, ctx.side, pr, c);
    return true;
  }
  pr.hits++;
  if (pr.hits < (P.hits || 1)) { ev(g, { k: 'prophit', side: ctx.side, pid: pr.id, w: r3v(c) }); return true; }
  pr.state = 'hit'; pr.hitAt = lt; pr.by = ctx.side;
  ctx.p.score += 100; expressSalvage(g, ctx.side, pr);
  ev(g, { k: 'prop', side: ctx.side, pid: pr.id, kind: pr.kind, w: r3v(c), pts: 100 });
  track(g, 'prop', { pid: pr.id, kind: pr.kind });
  supProp(g, ctx.side, pr, c);
  if (pr.kind === 'relay') {                                                   // 電弧：5 m 內最近三台各扣 1，取消還沒出膛的那一輪
    pr.fired = true;
    const near = g.enemies.map((e) => [e, dist(enemyCenter(e.type, e.pos), c)]).filter((x) => x[1] <= P.radius).sort((a, b) => a[1] - b[1]).slice(0, P.max).map((x) => x[0]);
    ev(g, { k: 'arc', pid: pr.id, from: r3v(c), to: near.map((e) => r3v(enemyCenter(e.type, e.pos))) });
    for (const e of near) cancelAttack(g, e);                                  // 已出膛的子彈照飛
    envDamage(g, pr, near.map((e) => [e, P.dmg]), c);
  } else if (pr.kind === 'truck') {                                            // 冷卻器中彈兩次：失控，標記的援軍不再出現
    pr.fired = true;
    if (pr.group && !g.rail.cancelled.includes(pr.group)) g.rail.cancelled.push(pr.group);
  }
  return true;
}
export function envDamage(g, pr, list, c) {
  const side = pr.by, p = g.players[side];
  const ctx = { side, p, env: true, beat: false, kills: [], pts: 0 };
  for (const [e, dmg] of list) damageEnemy(g, ctx, e, dmg, false, enemyCenter(e.type, e.pos));
  p.env += ctx.kills.length;
  flushKills(g, ctx, worldToScreen(c));
  ev(g, { k: 'envhit', pid: pr.id, kind: pr.kind, w: r3v(c), n: list.length });
}

// ---------- 命中 ----------
// 首領的車體：擋子彈（門後的核心、車後的東西都打不到）
const bossWall = (z) => [[-2.6, 0, z - 2.1], [2.6, 5.75, z + 2.6]];
const fistLit = (g) => { const sl = g.rail.boss?.slam; return !!sl && !sl.hit && g.lt >= sl.at + BOSS.slamLand && g.lt < sl.at + BOSS.slamLand + BOSS.litSec; };
const coreOpen = (g) => { const B = g.rail.boss; return !!B && B.phase === 3 && g.lt >= B.t0 + BOSS.expose; };
export function bossTargets(g) { return STAGE(g).targets ? STAGE(g).targets(g) : []; }
function bossTargets1(g) {
  const B = g.rail.boss, out = [];
  if (!B || B.phase < 1 || B.phase > 3) return out;
  if (B.phase === 1) for (const sd of ['L', 'R']) if (!B.cannon[sd].dead) out.push({ k: 'port', sd, c: bossPart(BOSS.port, SGN[sd], B.z), r: BOSS.portR });
  if (B.phase === 2 && fistLit(g)) out.push({ k: 'fist', sd: B.slam.side, c: fistAt(SGN[B.slam.side], g.lt - B.slam.at, B.z), r: BOSS.fistR });
  if (coreOpen(g)) out.push({ k: 'core', c: bossPart(BOSS.core, 1, B.z), r: BOSS.coreR });
  return out;
}
// 射線上所有打得到的東西，由近到遠
function castAll(g, ray) {
  const R = g.rail, lt = g.lt, beat = lt / BEAT, hits = [];
  for (const s of R.shots) {
    if (s.done || lt < s.fs || GROUND[s.kind]) continue;                       // 地波、紅帶、俯衝標記都不能射掉
    const pos = shotAt(s, beat);
    const t = raySphere(ray, pos, SHOT_RADIUS[s.kind] + 10 / worldToScreen(pos).ppm);
    if (t != null) hits.push({ t, k: 'shot', s, pos });
  }
  for (const e of g.enemies) { const h = hitEnemy(ray, e.type, e.pos); if (h) hits.push({ t: h.t, k: 'enemy', e, part: h.part }); }
  for (const pr of R.props) {
    if (pr.state !== 'idle') continue;
    const [w0, w1] = propWindow(pr);
    if (lt < w0 || lt > w1) continue;
    if (PROPS[pr.kind].model && !STAGE(g).propLive(g, pr)) continue;            // 例如空場時的冷卻閥：標靶熄滅，不浪費電
    const t = hitSphere(ray, propTarget(pr, lt), propRadius(pr.kind, pr.s), 12);
    if (t != null) hits.push({ t, k: 'prop', pr });
  }
  const B = R.boss;
  if (B && B.phase <= 3) {
    const wall = STAGE(g).wall?.(g);
    const t = wall && rayBox(ray, wall[0], wall[1]);
    if (t != null) hits.push({ t, k: 'wall' });
    for (const b of bossTargets(g)) { const tb = hitSphere(ray, b.c, b.r, 10); if (tb != null) hits.push({ t: tb, ...b }); }
  }
  return hits.sort((a, b) => a.t - b.t);
}
function intercept(g, ctx, s, pos) {
  const R = g.rail, p = ctx.p, sc = worldToScreen(pos);
  if (s.done) return false;                                                    // 已經被攔下或結算過：不重複領獎
  if (s.hp > 1) { s.hp--; ev(g, { k: 'shield', shot: s.id, w: r3v(pos) }); return true; } // 干擾塔給的護盾：先打掉一層
  s.done = true; s.result = 'intercept'; R.shots.splice(R.shots.indexOf(s), 1);
  if (s.teach) g.players[s.target].taught = true;
  const ipts = s.kind === 'torpedo' ? 100 : INTERCEPT_PTS;
  p.score += ipts; p.intercepts++;
  const save = s.target !== ctx.side;
  if (save) p.saves++;
  if (!ctx.env && !ctx.indirect) supIntercept(g, s);                           // 攔截修補：只算直接攔下的
  ev(g, { k: 'intercept', side: ctx.side, shot: s.id, x: r1(sc.x), y: r1(sc.y), w: r3v(pos), pts: ipts + (ctx.beat && !ctx.counted ? ON_BEAT_BONUS : 0), beat: ctx.beat, save, kind: s.kind });
  return true;
}
// 反擊：完美閃避後第一次直接有效命中 +2，並補 2 發手槍彈（連射也只加這一次）
export function counterBonus(g, ctx) {
  const p = ctx.p;
  if (ctx.env || ctx.countered || !(p.counter > 0)) return 0;
  ctx.countered = true; p.counter = 0; p.counterLeft = null;
  p.ammo = Math.min(magOf(g, p), p.ammo + 2);
  ev(g, { k: 'counter', side: ctx.side });
  return 2;
}
// 傷害改造：每 N 次直接有效命中多 1 點（環境傷害不算）
export function modBonus(ctx) {
  const n = DMG_EVERY[ctx.p.mods?.dmg || 0];
  if (!n || ctx.env) return 0;
  return ++ctx.p.dmgN % n === 0 ? 1 : 0;
}
function damageEnemy(g, ctx, e, dmg, head, hw) {
  const p = ctx.p;
  if (!g.enemies.includes(e)) return false;                                    // 已經被別人打掉：不重複計分
  if (RAIL_TYPES[e.type].armor && !ctx.env && !bastionOpen(e, g.lt)) {         // 盾牆關著：裝甲彈開，只有金屬火花，不給命中也不給分
    if (ctx.breaker) { e.openUntil = g.lt + WEAPONS.breaker.open + supForge(g); track(g, 'armor'); ev(g, { k: 'armor', side: ctx.side, eid: e.id, hw: r3v(hw) }); return true; } // 破鉚槍第一發：敲開並鎖定開啟 2 秒
    ev(g, { k: 'clang', side: ctx.side, hw: r3v(hw) }); return false;
  }
  e.hp -= dmg + counterBonus(g, ctx) + modBonus(ctx); e.flash = 0.12;
  if (head) p.weak++;
  if (e.hp > 0) { ev(g, { k: 'hit', side: ctx.side, eid: e.id, x: ctx.a?.x, y: ctx.a?.y, hw: r3v(hw), head, beat: ctx.beat && !ctx.env }); return true; }
  const mult = 1 + Math.min(p.combo, 20) * 0.05;
  const pts = Math.round(RAIL_TYPES[e.type].pts * (head ? 1.5 : 1) * mult * (STAGE(g).killMult?.(g) || 1) / 10) * 10;   // 快線區間 ×1.5
  p.score += pts; p.kills++; ctx.pts += pts; supKill(g, e);
  g.enemies.splice(g.enemies.indexOf(e), 1);                                   // 出膛前擊破就不會發射；已經飛出去的子彈照飛
  if (e.target === 'skiff' && !e.fired) track(g, 'lockkill', { eid: e.id });    // 鎖著艇、還沒出膛就被打掉
  if (e.target && !e.fired) ev(g, { k: 'unlock', eid: e.id });
  if (e.bonus) { p.ammo = Math.min(magOf(g, p), p.ammo + 2); ev(g, { k: 'refill', side: ctx.side, n: 2 }); }
  const c = enemyCenter(e.type, e.pos), sc = worldToScreen(c);
  STAGE(g).onKill?.(g, e);
  ctx.kills.push({ k: 'kill', side: ctx.side, eid: e.id, x: r1(sc.x), y: r1(sc.y), h: r1(ENEMY_HEIGHT[e.type] * sc.ppm), sx: ctx.a?.x ?? r1(sc.x), sy: ctx.a?.y ?? r1(sc.y), w: r3v(c), hw: r3v(hw), head, pts, etype: e.type, beat: ctx.beat && !ctx.env, env: !!ctx.env });
  return true;
}
// 三台以上只跳一個「連鎖 ×N」，不讓畫面滿是分數
function flushKills(g, ctx, at) {
  const n = ctx.kills.length;
  for (const k of ctx.kills) ev(g, { ...k, quiet: n >= 3 });
  if (n >= 3) ev(g, { k: 'chain', side: ctx.side, n, pts: ctx.pts, x: r1(at.x), y: r1(at.y) });
}
function damageBoss(g, ctx, b, dmg, hw) { return STAGE(g).damage(g, ctx, b, dmg, hw); }
function damageBoss1(g, ctx, b, dmg, hw) {
  const B = g.rail.boss, p = ctx.p;
  // 伺服器再驗一次階段：門後的核心、毀掉的砲、沒亮的拳頭都不收傷害
  if (b.k === 'port') {
    const c = B.cannon[b.sd];
    if (B.phase !== 1 || c.dead) return false;
    c.hp -= dmg + counterBonus(g, ctx) + modBonus(ctx); p.score += 20;
    ev(g, { k: 'bosshit', side: ctx.side, part: 'port', sd: b.sd, hw: r3v(hw), hp: Math.max(0, c.hp) });
    if (c.hp <= 0) {
      c.hp = 0; c.dead = true; c.deadAt = g.lt;
      if (c.charge) { c.charge = null; ev(g, { k: 'unlock', boss: b.sd }); }   // 蓄力中被打壞：這一發取消；已出膛的照飛
      p.score += 500; ctx.pts += 500;
      ev(g, { k: 'cannon', side: ctx.side, sd: b.sd, w: r3v(b.c), pts: 500 });
      if (B.cannon.L.dead && B.cannon.R.dead) bossPhase(g, 2);
    }
    return true;
  }
  if (b.k === 'fist') {
    if (B.phase !== 2 || !fistLit(g)) return false;
    counterBonus(g, ctx);
    B.slam.hit = true; B.latches--; p.score += 500; ctx.pts += 500;
    ev(g, { k: 'latch', side: ctx.side, sd: b.sd, left: B.latches, w: r3v(b.c), pts: 500 });
    if (B.latches <= 0) bossPhase(g, 3);
    return true;
  }
  if (b.k === 'core') {
    if (!coreOpen(g)) return false;
    B.coreHp -= dmg + counterBonus(g, ctx) + modBonus(ctx); p.score += 30;
    ev(g, { k: 'bosshit', side: ctx.side, part: 'core', hw: r3v(hw), hp: Math.max(0, B.coreHp) });
    if (B.coreHp <= 0) bossDown(g, ctx);
    return true;
  }
  return false;
}
// 一個命中結果套用傷害。回傳是否有效
function applyHit(g, ctx, h, ray, dmg) {
  const hw = along(ray, h.t);
  if (h.k === 'shot') return intercept(g, ctx, h.s, h.pos);
  if (h.k === 'prop') return triggerProp(g, ctx, h.pr);
  if (h.k === 'enemy') return damageEnemy(g, ctx, h.e, dmg(h), h.part === 'head', hw);
  if (h.k === 'wall') { ev(g, { k: 'clang', side: ctx.side, hw: r3v(hw) }); return false; }
  return damageBoss(g, ctx, h, dmg(h), hw);
}

// ---------- 扳機 ----------
// 先看有沒有打到拾取標記（不扣彈、不斷連擊、手槍沒子彈也能拿），再扣彈或判空槍。
// auto = 雙管連射由伺服器代扣的那幾發。回傳 { ok, empty?, hit?, kill?, beat?, pickup? }
export function railTrigger(g, side, p, lag = 0, auto = false) {
  if (g.phase !== 'playing' || !p.connected || p.cd > 0 || p.reloading) return { ok: false };
  const a = g.aimPx(side), ray = screenRay(a.x, a.y), R = g.rail;
  if (R.ex?.draft) { if (auto) return { ok: false }; p.cd = TAP_CD; const hit = expressDraftShot(g, side, ray); return { ok: hit, hit }; }   // 改裝門：射徽章選卡，不扣彈
  if (!auto) {
    const t = tokenHit(g, side, ray);
    if (t) { take(g, side, t); p.cd = TAP_CD; return { ok: true, hit: true, pickup: t.weapon }; }
  }
  if (R.deadAt != null) { p.cd = TAP_CD; return { ok: false }; }                // 進站演出：不再射擊
  const wname = p.weapon, W = WEAPONS[wname];
  let S = null;
  if (wname === 'pulse') {
    if (p.ammo <= 0) { p.cd = TAP_CD; ev(g, { k: 'empty', side, x: a.x, y: a.y }); return { ok: false, empty: true }; }
    S = supSpend(g, side, p);                                                  // 節拍裝填的免費彈不扣、壓軸彈看扣彈前是不是最後一發
    if (!S.free) p.ammo--;                                                     // 天生 8 發彈匣與特殊彈各扣各的
    if (R.ex) expressEmpty(g, side);
  } else if (!supSpecial(g, side, wname)) p.special--;
  p.cd = Math.max(0.07, (W.cd - 0.004) * (1 - 0.1 * (p.mods?.rate || 0)));      // 攻速改造
  p.shots++;
  const lagSec = clamp(Number(lag) || 0, -0.15, 0.4);
  const ctx = { side, p, a, beat: !auto && beatError(g.lt - lagSec) <= ON_BEAT_WINDOW, kills: [], pts: 0, counted: false, auto, wname };
  const hits = g.lt < 0 ? [] : castAll(g, ray);                                 // 預備拍：可以試槍
  const first = hits[0];
  ctx.firstProp = first && first.k === 'prop' ? first.pr : null;                // 選牌 / 解碼只收「直接點射的第一個交點」
  const aimPt = along(ray, first ? first.t : (-9.5 - ray.o[2]) / ray.d[2]);
  ev(g, { k: 'shot', side, x: a.x, y: a.y, weapon: wname, to: r3v(aimPt) });
  let ok = 0;
  if (wname === 'pulse' || wname === 'twin' || wname === 'fork' || wname === 'breaker') {
    ctx.breaker = wname === 'breaker';
    const extra = S ? supAim(g, side, first, S) : 0;                            // 支援卡：這一發對直接命中的小兵多幾點
    if (first) ok += applyHit(g, ctx, first, ray, (h) => {
      if (wname === 'breaker') return h.part === 'head' ? 3 : 2;               // 露出的弱點 3、身體 2
      if (wname !== 'twin') return (h.part === 'head' ? 2 : 1) + (h.k === 'enemy' ? extra : 0);
      return h.part === 'head' && ++p.twinWeak % 4 === 0 ? 2 : 1;                // 弱點每四發另加 1
    }) ? 1 : 0;
    if (wname === 'fork' && ok && first.k !== 'wall') {                        // 分流：由命中點連向 4 m 內另一個目標，先找飛向艇的魚雷，再找小怪
      const o = along(ray, first.t), beatNow = g.lt / BEAT;
      const tor = R.shots.filter((s) => !s.done && s !== first.s && g.lt >= s.fs && !GROUND[s.kind]).map((s) => ({ s, pos: shotAt(s, beatNow) })).filter((x) => dist(x.pos, o) <= W.chain)
        .sort((a, b) => (b.s.target === 'skiff') - (a.s.target === 'skiff') || dist(a.pos, o) - dist(b.pos, o))[0];
      const en = g.enemies.filter((e) => e !== first.e).map((e) => ({ e, c: enemyCenter(e.type, e.pos) })).filter((x) => dist(x.c, o) <= W.chain).sort((a, b) => dist(a.c, o) - dist(b.c, o))[0];
      const pick = tor && tor.s.target === 'skiff' ? tor : en || tor;
      if (pick) {
        const to = pick.s ? pick.pos : pick.c;
        ev(g, { k: 'tether', side, from: r3v(o), to: r3v(to) });
        ctx.indirect = true;                                                   // 連過去的那一下不算直接命中
        if (pick.s) intercept(g, ctx, pick.s, pick.pos); else if (damageEnemy(g, ctx, pick.e, 1, false, pick.c) && first.k === 'enemy') { track(g, 'fork2'); supFork(g, side, p); }
      }
    }
    if (S) supAfter(g, side, ctx, first, ray, hits, ok, S, { damageEnemy, applyHit, along });
  } else if (wname === 'rail') {                                               // 沿射線最多穿三台；穿不過車體（沒開的核心門）
    let n = 0;
    for (const h of hits) {
      if (h.k === 'wall') { applyHit(g, ctx, h, ray); break; }
      if (!applyHit(g, ctx, h, ray, (x) => (x.part === 'head' ? 3 : 2))) continue;
      ok++;
      if (h.k !== 'shot' && h.k !== 'prop' && ++n >= W.pierce) break;
    }
  } else if (wname === 'scatter') {                                            // 槍口前方 12° 半角，最多四個不同目標；直接命中 2，其餘 1
    let n = 0;
    const direct = first && first.k !== 'wall' ? first : null;
    if (first && applyHit(g, ctx, first, ray, () => 2)) { ok++; if (first.k !== 'shot' && first.k !== 'prop') n++; }
    const o = [p.wx, CENTER_Y, 0], d = sub(aimPt, o), dl = len(d) || 1, cos = Math.cos(W.cone * Math.PI / 180);
    const ang = (c) => { const v = sub(c, o); return (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / ((len(v) || 1) * dl); };
    const cand = [];
    for (const e of g.enemies) { if (direct && direct.e === e) continue; const c = enemyCenter(e.type, e.pos), q = ang(c); if (q >= cos) cand.push({ q, k: 'enemy', e, c }); }
    for (const b of bossTargets(g)) { if (direct && direct.k === b.k && direct.sd === b.sd) continue; const q = ang(b.c); if (q >= cos) cand.push({ q, ...b }); }
    cand.sort((x, y) => y.q - x.q);
    ctx.indirect = true;                                                       // 擴散到的不算「直接命中」
    for (const c of cand) {
      if (n >= W.max) break;
      const done = c.k === 'enemy' ? damageEnemy(g, ctx, c.e, 1, false, c.c) : damageBoss(g, ctx, c, 1, c.c);
      if (done) { n++; ok++; }
    }
  } else if (wname === 'swarm') {                                              // 點到來彈 / 物件：立即處理並消耗一輪；否則鎖定準星附近三台
    if (first && (first.k === 'shot' || first.k === 'prop')) ok += applyHit(g, ctx, first, ray) ? 1 : 0;
    else {
      const cand = [];
      for (const e of g.enemies) { const c = enemyCenter(e.type, e.pos), s = worldToScreen(c); cand.push({ d: Math.hypot(s.x - a.x, s.y - a.y), tk: 'enemy', eid: e.id, c }); }
      for (const b of bossTargets(g)) { const s = worldToScreen(b.c); cand.push({ d: Math.hypot(s.x - a.x, s.y - a.y), tk: b.k, sd: b.sd, c: b.c }); }
      const locks = cand.filter((c) => c.d <= W.lockPx).sort((x, y) => x.d - y.d).slice(0, W.locks);
      if (locks.length) {
        const from = [p.wx, CENTER_Y + 0.2, -0.5];
        R.rockets.push({ side, at: g.lt + W.fly, locks, beat: ctx.beat });
        ev(g, { k: 'rockets', side, from: r3v(from), to: locks.map((l) => r3v(l.c)), fly: W.fly });
        ok = -1;                                                               // 落地才知道有沒有打中
      }
    }
  }
  if (p.ex) {                                                                  // 夜班快線的能力：一次扳機最多各觸發一次，可以同時生效
    const combat = first && first.k !== 'prop' && first.k !== 'wall' && ok > 0;  // 機關 / 答題 / 選路不消耗充能
    if (combat && p.ex.impact) {                                               // 落地反擊：命中點 1.8 m 內的其他小怪各 1 傷（不連鎖、不傷首領）
      p.ex.impact = false;
      const o = along(ray, first.t), near = g.enemies.filter((e) => e !== first.e && dist(enemyCenter(e.type, e.pos), o) <= 1.8);
      ev(g, { k: 'ex', side, mod: 'impact', w: r3v(o), n: near.length });
      for (const e of near) damageEnemy(g, ctx, e, 1, false, enemyCenter(e.type, e.pos));
    }
    if (combat && p.ex.pierce) {                                               // 低姿蓄能：沿射線最多兩台不同的小怪；穿不過車體，也不答題
      p.ex.pierce = false;
      let n = first.k === 'enemy' ? 1 : 0, end = along(ray, first.t);
      for (const h of hits.slice(1)) {
        if (n >= 2 || h.k === 'wall') break;
        if (h.k !== 'enemy' || h.e === first.e || !g.enemies.includes(h.e)) continue;
        if (applyHit(g, ctx, h, ray, (x) => (x.part === 'head' ? 2 : 1))) { n++; end = along(ray, h.t); }
      }
      ev(g, { k: 'ex', side, mod: 'pierce', w: r3v(end), from: r3v(along(ray, first.t)), n });
    }
    if (ok >= 0) expressFocus(g, side, !first || ok === 0 ? 'miss' : first.k === 'prop' || first.k === 'shot' ? 'other' : first.k === 'enemy' && first.part !== 'head' ? 'miss' : first.k === 'wall' ? 'miss' : 'weak');
  }
  if (ok > 0) { p.hits++; p.combo++; if (ctx.beat) { p.onBeat++; p.score += ON_BEAT_BONUS; } } // 一次扳機只計一次合拍與連擊
  else if (ok === 0 && !(p.ex && g.lt < p.ex.guard)) p.combo = 0;                // 拆解專家：保護時間內失手不斷連擊
  supTrigger(g, ctx);
  flushKills(g, ctx, a);
  if (wname !== 'pulse' && p.special <= 0 && p.weapon === wname) { equip(g, side, 'pulse'); ev(g, { k: 'swap', side, weapon: 'pulse' }); supSwap(g, side); } // 特殊彈打完切回手槍
  return { ok: true, hit: ok !== 0, kill: ctx.kills.length > 0, beat: ctx.beat && ok > 0 };
}
function updateRockets(g) {
  const R = g.rail;
  for (let i = R.rockets.length - 1; i >= 0; i--) {
    const rk = R.rockets[i];
    if (g.lt < rk.at) continue;
    R.rockets.splice(i, 1);
    const p = g.players[rk.side], ctx = { side: rk.side, p, beat: rk.beat, kills: [], pts: 0, indirect: true };
    let ok = 0;
    for (const l of rk.locks) {                                                // 鎖定後目標消失：不重複計分
      if (l.tk === 'enemy') { const e = g.enemies.find((x) => x.id === l.eid); if (e && damageEnemy(g, ctx, e, 2, false, enemyCenter(e.type, e.pos))) ok++; }
      else { const b = bossTargets(g).find((x) => x.k === l.tk && x.sd === l.sd); if (b && damageBoss(g, ctx, b, 2, b.c)) ok++; }
      if (g.phase !== 'playing' || R.deadAt != null) break;
    }
    if (ok) { p.hits++; p.combo++; if (rk.beat) { p.onBeat++; p.score += ON_BEAT_BONUS; } } else p.combo = 0;
    flushKills(g, ctx, worldToScreen(rk.locks[0].c));
  }
}
// 雙管：按下 / 放開。按住只更新意圖，實際射速在 railUpdate
export function railHold(g, side, on) {
  const p = g.players[side];
  if (!p || !p.connected) return false;
  p.seenAt = g.time;
  p.hold = !!on && g.phase === 'playing' && g.mode === 'rail' && p.weapon === 'twin' && !p.reloading;
  return p.hold;
}

// ---------- 首領：吞街者 ----------
const tier = (g) => (g.humans > 1 ? 1 : 0);
function bossPhase(g, phase) { return bossPhase1(g, phase); }
function bossPhase1(g, phase) {
  const B = g.rail.boss;
  B.phase = phase; B.t0 = g.lt; B.tier = tier(g);
  if (phase === 1) { B.nextCannon = g.lt; B.turn = 0; for (const sd of ['L', 'R']) { B.cannon[sd].max = B.cannon[sd].hp = BOSS.cannonHp[B.tier]; } }
  if (phase === 2) { B.nextSlam = g.lt + BOSS.slamFirst; B.slamTurn = 0; B.latches = BOSS.latches; }
  if (phase === 3) { B.coreMax = B.coreHp = BOSS.coreHp[B.tier]; B.nextVolley = g.lt + BOSS.expose + 0.75; B.volleys = 0; B.volley = null; }
  ev(g, { k: 'boss', phase });
}
export function bossDown(g, ctx, wpos) {
  const R = g.rail, B = R.boss;
  if (R.deadAt != null) return;                                                // 通關分只發一次
  supBossDown(g, ctx);
  B.coreHp = 0; B.phase = 4; B.t0 = g.lt; R.deadAt = g.lt; B.volley = null; B.slam = null;
  for (const s of R.shots) ev(g, { k: 'fizzle', shot: s.id });                  // 先取消鎖定與彈體
  R.shots = []; R.rockets = []; R.tokens = []; g.enemies = [];
  for (const pr of R.props) if (pr.state === 'idle') pr.state = 'gone';
  const bonus = STAGE(g).bonus?.(g) || 0;                                      // 例如第二關每格剩電 +300
  const pts = 2000 + Math.max(0, Math.round(R.L.deadline - g.lt)) * 20 + bonus;
  for (const s of SIDES) { const p = g.players[s]; p.hold = false; if (p.connected) p.score += pts; }
  ev(g, { k: 'bossdown', side: ctx.side, pts, bonus, w: r3v(wpos || bossPart(BOSS.core, 1, B.z)) });
  g.bossStory?.();                                                             // 正式闖關：接尾聲影片
}
function updateBoss(g) {
  const R = g.rail, lt = g.lt;
  let B = R.boss;
  if (!B) {
    if (lt < R.L.routeSec) return;
    B = R.boss = { phase: 0, t0: lt, z: BOSS.zFrom, tier: tier(g), cannon: { L: { hp: 0, max: 0, dead: false, deadAt: null, charge: null, shootAt: null }, R: { hp: 0, max: 0, dead: false, deadAt: null, charge: null, shootAt: null } }, latches: BOSS.latches, slam: null, slamSeq: 0, coreHp: 0, coreMax: 0, volley: null, volleys: 0 };
    ev(g, { k: 'boss', phase: 0 });
  }
  B.z = bossZ(lt - R.shift);
  if (B.phase === 0 && lt >= R.L.fightAt) bossPhase(g, 1);
  // 中途少一人：按剩餘比例降低血量上限（只降不升）
  if (B.phase >= 1 && B.phase <= 3 && tier(g) < B.tier && g.humans > 0) {
    B.tier = tier(g);
    const scale = (hp, max, to) => (max > to ? [Math.ceil(hp * to / max), to] : [hp, max]);
    for (const sd of ['L', 'R']) { const c = B.cannon[sd]; if (!c.dead && B.phase === 1) [c.hp, c.max] = scale(c.hp, c.max, BOSS.cannonHp[B.tier]); }
    if (B.phase === 3) [B.coreHp, B.coreMax] = scale(B.coreHp, B.coreMax, BOSS.coreHp[B.tier]);
  }
  if (B.phase === 1) {                                                         // 兩門砲每 2.5 秒輪流蓄力，1 秒後出膛，飛 1.25 秒
    if (lt >= B.nextCannon) {
      const sd = B.turn++ % 2 ? 'R' : 'L', c = B.cannon[sd];
      B.nextCannon += BOSS.cannonEvery;
      if (!c.dead && !quiet(g)) {
        const target = pickTarget(g, lt + BOSS.cannonCharge + BOSS.cannonFly);
        if (target) { c.charge = { at: lt, target, lockPt: null }; c.shootAt = lt; ev(g, { k: 'lock', side: target, boss: sd }); }
      }
    }
    for (const sd of ['L', 'R']) {
      const c = B.cannon[sd], ch = c.charge;
      if (!ch) continue;
      if (!ch.lockPt && lt >= ch.at + 0.45) ch.lockPt = [g.players[ch.target].wx, CENTER_Y, 0];
      if (lt >= ch.at + BOSS.cannonCharge) {
        c.charge = null;
        addShot(g, { srcKind: 'cannon', boss: sd, target: ch.target, kind: 'plasma', fs: ch.at + BOSS.cannonCharge, as: ch.at + BOSS.cannonCharge + BOSS.cannonFly, from: bossPart(BOSS.muzzle, SGN[sd], B.z), to: ch.lockPt });
      }
    }
  } else if (B.phase === 2) {                                                  // 舉拳 → 1 秒落地 → 地波 0.75 秒抵達；拳頭落地後亮 1.5 秒
    if (lt >= B.nextSlam) {
      B.nextSlam += BOSS.slamEvery;
      const target = quiet(g) ? null : pickTarget(g, lt + BOSS.slamLand + BOSS.waveFly);
      if (target) {
        const x = g.players[target].wx;                                         // 先鎖角色舊位置
        const sd = g.humans > 1 ? (x < 0 ? 'L' : 'R') : (B.slamTurn % 2 ? 'R' : 'L'); // 出拳側朝向被鎖定的玩家
        B.slamTurn++;
        B.slam = { id: ++B.slamSeq, side: sd, at: lt, target, x, landed: false, hit: false };
        ev(g, { k: 'slam', side: target, sd, x: r3(x) });
      }
    }
    const sl = B.slam;
    if (sl && !sl.landed && lt >= sl.at + BOSS.slamLand) {
      sl.landed = true;
      addShot(g, { srcKind: 'wave', boss: sl.side, target: sl.target, kind: 'wave', fs: sl.at + BOSS.slamLand, as: sl.at + BOSS.slamLand + BOSS.waveFly, from: bossPart(BOSS.hammerLand, SGN[sl.side], B.z), to: [sl.x, 0, 0] });
      ev(g, { k: 'slamland', sd: sl.side, w: r3v(bossPart(BOSS.hammerLand, SGN[sl.side], B.z)) });
    }
  } else if (B.phase === 3) {                                                  // 每 3 秒一次環形彈幕：每位玩家只對應一枚實彈
    if (!B.volley && lt >= B.nextVolley) {
      B.nextVolley += BOSS.volleyEvery;
      if (!quiet(g)) { B.volley = { id: ++R.volleySeq, at: lt, locks: null }; B.volleys++; ev(g, { k: 'volley', n: B.volleys }); }
    }
    const v = B.volley;
    if (v) {
      const T = v.at + BOSS.volleyCharge + BOSS.volleyFly;
      if (!v.locks && lt >= v.at + 0.4) { v.locks = []; for (const s of SIDES) if (g.players[s].connected && reserve(g, s, T)) { v.locks.push({ side: s, pt: [g.players[s].wx, CENTER_Y, 0] }); ev(g, { k: 'lock', side: s, boss: 'core' }); } }
      if (lt >= v.at + BOSS.volleyCharge) {
        B.volley = null;
        const from = bossPart(BOSS.core, 1, B.z);
        for (const l of v.locks || []) addShot(g, { srcKind: 'volley', boss: 'core', target: l.side, kind: 'plasma', fs: v.at + BOSS.volleyCharge, as: T, from, to: l.pt });
        // 兩枚偏離軌道的裝飾彈（顏色偏暗，不會打到人）
        const k = v.id % 2 ? 1 : -1;
        ev(g, { k: 'vfire', from: r3v(from), fly: BOSS.volleyFly, decoys: [[k * 3.4, 0.9, 0], [-k * 2.9, 2.6, 0]] });
        if (B.volleys % 2 === 0) spawnEnemy(g, planEnemy({ cue: Math.ceil(lt / BEAT) + 5, type: 'drone', side: k, z: -7.5, y: 3.4, bonus: true })); // 每隔兩輪一架加分機，擊落補 2 發手槍
      }
    }
  }
}
STAGES[1] = { update: updateBoss, boss: updateBoss, targets: bossTargets1, damage: damageBoss1, wall: (g) => bossWall(g.rail.boss.z), snap: bossSnap1 };

// ---------- 快照：重連的顯示端只靠這個還原（不重播事件） ----------
export function railSnapshot(g) {
  const lt = g.lt, beat = lt / BEAT, R = g.rail, B = R.boss;
  const players = {};
  for (const s of SIDES) {
    const p = g.players[s];
    players[s] = {
      pos: r3(p.pos), wx: r3(p.wx), base: r3(p.base), range: r3(p.range), dodged: p.dodged, intercepts: p.intercepts, hurtBy: p.hurtBy,
      act: p.act && g.lt < p.act.at + ACTION.len + 0.3 ? { k: p.act.k, at: r3(p.act.at) } : null, cleared: p.cleared, crashed: p.crashed,
      perfects: p.perfects, saves: p.saves, env: p.env, weapon: p.weapon, special: p.special, hold: p.hold,
      counter: p.counter > 0 ? r1(p.counterLeft ?? Math.min(p.counter, COUNTER_SEC)) : 0, counterOn: p.counter > 0 && p.counterLeft != null,
    };
  }
  const snap = {
    players, maxHp: R.maxHp, gain: R.gain,
    enemies: g.enemies.map((e) => {
      const foot = worldToScreen(e.pos), w = weakWorld(e.type, e.pos), ws = worldToScreen(w), T = RAIL_TYPES[e.type];
      const hPx = ENEMY_HEIGHT[e.type] * foot.ppm, fly = isFlyer(e.type), leaving = beat >= e.lb;
      return {
        id: e.id, type: e.type, lv: e.lv, hp: e.hp, maxHp: e.maxHp, flash: e.flash > 0, side: e.side, atk: e.atk, bonus: e.bonus || undefined,
        sb: e.sb, cb: e.cross ? null : e.cb, as: e.as, fb: e.fb, ab: e.ab, lb: e.lb, eb: e.eb, from: e.from, hold: e.hold, exit: e.exit, cross: e.cross,
        mark: supMarked(g, e) || undefined, target: e.target, lockX: e.lockPt ? r3(e.lockPt[0]) : null, fired: e.fired, openUntil: e.openUntil == null ? undefined : r3(e.openUntil),
        // HUD 用的畫面座標：腳底、身高、弱點
        x: r1(foot.x), y: r1(fly ? foot.y + hPx / 2 : foot.y), h: r1(hPx),
        wx: r1(ws.x), wy: r1(ws.y), wrx: r1(T.wr * ws.ppm), wry: r1(T.wr * ws.ppm),
        db: e.as, gone: leaving, near: false, atk2: null,
      };
    }),
    shots: R.shots.map((s) => ({ id: s.id, kind: s.kind, band: s.band, hp: s.hp > 1 ? s.hp : undefined, safe: s.safe, from: r3v(s.from), to: r3v(s.to), target: s.target, fb: r3(s.fb), ab: r3(s.ab), src: s.srcKind, teach: s.teach || undefined, decoy: s.decoy || undefined, done: s.done, result: s.result })),
    surge: {
      level: R.level, from: R.from,
      hazards: R.hazards.filter((h) => g.lt >= h.at - 3.2 && g.lt < h.at + 1).map((h) => ({ id: h.id, at: h.at, act: h.act, theme: h.theme, done: h.done, fail: h.fail })), retry: R.retry, deadAt: R.deadAt == null ? null : r3(R.deadAt), timeout: R.timeout, cancelled: R.cancelled,
      tokens: R.tokens.map((t) => ({ id: t.id, weapon: t.weapon, side: t.side, pos: r3v(t.pos), from: r3(t.from), until: r3(t.until), taken: t.side ? undefined : SIDES.filter((s) => g.players[s].got[t.key]) })),
      props: R.props.filter((p) => p.state !== 'gone').map((p) => ({ id: p.id, kind: p.kind, lv: p.lv, ext: p.ext, side: p.side, at: p.at, t0: p.t0, t1: p.t1, h0: p.h0, h1: p.h1, pos: p.pos, live: !PROPS[p.kind].model || STAGE(g).propLive(g, p), state: p.state, hits: p.hits, hitAt: p.hitAt == null ? null : r3(p.hitAt),
        s: p.s, panel: p.panel, tag: p.tag, cueAt: p.cueAt == null ? undefined : r3(p.cueAt), errAt: p.errAt == null ? undefined : r3(p.errAt), conf: p.conf == null ? undefined : r3(p.conf) })),
      lamps: R.teach.filter((t) => t.stage > 0 && lt < t.at + 0.6).map((t) => ({ i: t.i, at: t.at, from: t.from, targets: t.targets.map((x) => ({ side: x.side, lockX: x.lockPt ? r3(x.lockPt[0]) : null })) })),
      rockets: R.rockets.map((r) => ({ side: r.side, at: r3(r.at) })),
      boss: B && STAGE(g).snap(g),
    },
  };
  Object.assign(snap.surge, STAGE(g).extra?.(g));
  return snap;
}
function bossSnap1(g) {
  const B = g.rail.boss, R = g.rail;
  return {
        phase: B.phase, t0: r3(B.t0), z: r3(B.z), deadline: g.practice ? null : R.L.deadline,
        cannon: { L: cannonSnap(B.cannon.L), R: cannonSnap(B.cannon.R) },
        latches: B.latches, slam: B.slam && { id: B.slam.id, side: B.slam.side, at: r3(B.slam.at), target: B.slam.target, x: r3(B.slam.x), landed: B.slam.landed, hit: B.slam.hit, lit: fistLit(g) },
        coreHp: B.coreHp, coreMax: B.coreMax, coreOpen: coreOpen(g), volley: B.volley && { at: r3(B.volley.at), locks: (B.volley.locks || []).map((l) => ({ side: l.side, x: r3(l.pt[0]) })) },
        // HUD：目前打得到的部位（畫面座標）
        targets: targetSnap(g),
  };
}
export const targetSnap = (g) => bossTargets(g).map((b) => { const s = worldToScreen(b.c); return { k: b.k, sd: b.sd, x: r1(s.x), y: r1(s.y), r: r1(b.r * s.ppm), w: r3v(b.c) }; });
const cannonSnap = (c) => ({ hp: c.hp, max: c.max, dead: c.dead, deadAt: c.deadAt == null ? null : r3(c.deadAt), shootAt: c.shootAt == null ? null : r3(c.shootAt), target: c.charge ? c.charge.target : null, lockX: c.charge && c.charge.lockPt ? r3(c.charge.lockPt[0]) : null });
