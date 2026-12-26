// 《末班車》夜班快線：三個隨機區（各 60 秒）→ 兩次二選一改裝 → 一隻隨機首領。
// 關卡資料由 public/gun/rail-levels.js 的 expressLevel() 依（區域排列、首領）決定性地組出；這裡負責：
//   抽班次（種子）、把各關的掛勾合成一份、區與區之間的清場、改裝選擇（暫停里程與戰鬥時鐘）、六種能力的觸發條件。
// 能力只在判定成立時生效；充能不疊加、跨區清除；機關 / 答題 / 選路 / 選改裝不消耗；任何能力都不抵銷障礙傷害。
import { EXPRESS, EX_IDS, expressId, LEVELS } from '../public/gun/rail-levels.js';
import { raySphere } from '../public/gun/rail-shared.js';
import { STAGES } from './gun-rail-stages.js';
import { payZone } from './gun-album.js';

const SIDES = ['A', 'B'];
import { magOf, RECOVER_EVERY } from '../public/gun/mods-shared.js';
import { SUP, supInit, supZone, supSnap } from './gun-support.js';
const Z = EXPRESS.zoneSec;
const r3 = (v) => Math.round(v * 1000) / 1000;
const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const emit = (g, e) => g.emit({ lt: r3(g.lt), ...e });

// 抽一班：三個不重複的區 + 一隻首領。fixed = 驗證用的固定路線（夜市 → 高架 → 都會 → 千眼調度長）
export function expressPlan(seed, fixed = false) {
  if (fixed) return { seed, zones: [1, 2, 4], boss: 4 };
  const rnd = rng(seed), pool = [1, 2, 3, 4, 5], zones = [];
  while (zones.length < EXPRESS.zones) zones.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  return { seed, zones, boss: 1 + Math.floor(rnd() * 5) };
}
export const expressLevelId = (plan) => expressId(plan.zones, plan.boss);
export const freshEx = () => ({ own: [], impact: false, pierce: false, guard: 0, focus: 0, reserveZone: -1, salv: [] });
const X = (p) => (p.ex ||= freshEx());
export const exHas = (p, id) => !!p.ex && p.ex.own.includes(id);

// ---------- 掛勾合成 ----------
// 沿途用「現在這一區」的那一關規則，首領戰用首領那一關的；物件記得自己是哪一區出的
export function expressStage(L) {
  const { zones, boss } = L.express, route = L.routeSec, used = [...new Set([...zones, boss])];
  const cur = (g) => (g.lt >= route ? boss : zones[Math.min(zones.length - 1, Math.max(0, Math.floor(g.lt / Z)))]);
  const S = (n) => STAGES[n] || {};
  const of = (g, pr) => S(pr?.zl || cur(g));
  return {
    cur,
    init(g, R) { for (const n of used) S(n).init?.(g, R, {}); },
    update(g, dt) { S(cur(g)).route?.(g, dt); S(boss).boss?.(g, dt); },
    prop: (g, ctx, pr, c) => of(g, pr).prop?.(g, ctx, pr, c),
    propLive: (g, pr) => of(g, pr).propLive?.(g, pr) ?? true,
    torpedo: (g, s) => S(2).torpedo(g, s),
    beam: (g, e) => S(5).beam(g, e),
    onKill: (g, e) => S(e.lv).onKill?.(g, e),
    killMult: (g) => S(cur(g)).killMult?.(g) || 1,
    targets: (g) => S(boss).targets?.(g) || [],
    damage: (g, ctx, b, dmg, hw) => S(boss).damage(g, ctx, b, dmg, hw),
    wall: (g) => S(boss).wall?.(g),
    snap: (g) => S(boss).snap(g),
    bonus: (g) => S(boss).bonus?.(g) || 0,
    extra(g) {
      const R = g.rail, E = R.ex, d = E.draft, stage = cur(g);
      return { ...S(stage).extra?.(g), stage, bossLv: boss, ex: { zones, boss, zone: E.zone, log: E.log, seed: E.seed, mods: Object.fromEntries(SIDES.map((s) => [s, g.players[s].ex ? { own: g.players[s].ex.own, impact: g.players[s].ex.impact, pierce: g.players[s].ex.pierce, focus: g.players[s].ex.focus } : null])) },
        grow: R.grow && { cards: R.grow.cards, ember: R.grow.ember, kiln: R.grow.kiln, rerolls: R.grow.rerolls, hold: GROW.orbit[R.grow.cards.orbit || 0], sup: supSnap(g) },
        draft: d && { id: d.id, n: d.n, left: r3(Math.max(0, d.until - g.time)), duo: d.duo, opts: d.opts, pick: d.pick, auto: d.auto, done: d.doneAt != null, reroll: canReroll(g) } };
    },
  };
}
export function expressInit(g, R, plan) {
  R.ex = { seed: plan.seed, zone: 0, draft: null, draftSeq: 0, rnd: rng((plan.seed ^ 0x9E3779B9) >>> 0), log: [] };
  for (const s of SIDES) g.players[s].ex = freshEx();                           // 改裝不跨班次
  // 成長模式：出發時鎖定的永久支援（卡 → 等級）。重抽用自己的亂數序列，不動標準種子抽改裝的順序
  const cards = plan.grow && Object.fromEntries(plan.grow.filter((x) => x && GROW[x.card] && x.lv >= 1 && x.lv <= 3).map((x) => [x.card, x.lv]));
  R.grow = cards ? { cards, ember: { A: 0, B: 0 }, kiln: { A: 0, B: 0 }, rayUsed: false, rerolls: GROW.bloom[cards.bloom || 0], rnd: rng((plan.seed ^ 0x51ED270B) >>> 0) } : null;
  if (R.grow) supInit(R.grow);
}

// ---------- 區與區之間 ----------
function clearZone(g, at) {
  const R = g.rail;
  g.enemies = []; R.shots = []; R.rockets = []; R.tokens = [];
  for (const pr of R.props) if (pr.at == null || pr.at < at) pr.state = 'gone';  // 不把沒打完的機關帶到下一區
  while (R.idx < R.L.enemies.length && R.L.enemies[R.idx].sb * 0.5 < at) R.idx++;
  if (R.metro) { R.metro.queue = []; R.metro.fork = null; }
  if (R.nexus && R.nexus.echo) R.nexus.echo = null;
  for (const s of SIDES) {
    const p = g.players[s];
    Object.assign(p, { threats: [], counter: 0, counterLeft: null, hold: false, grpHit: null });
    if (p.ex) Object.assign(p.ex, { impact: false, pierce: false, guard: 0, focus: 0 });   // 充能跨區清除
  }
}
const refill = (g) => { for (const s of SIDES) if (g.players[s].connected) g.players[s].ammo = magOf(g, g.players[s]); emit(g, { k: 'refill', n: 8 }); };
function startDraft(g, n) {
  const R = g.rail, E = R.ex, on = SIDES.filter((s) => g.players[s].connected);
  const opts = {};
  for (const s of on) {                                                        // 每人兩張，都是自己還沒有的
    const pool = EX_IDS.filter((id) => !X(g.players[s]).own.includes(id)), two = [];
    while (two.length < 2 && pool.length) two.push(pool.splice(Math.floor(E.rnd() * pool.length), 1)[0]);
    opts[s] = two;
  }
  E.draft = { id: ++E.draftSeq, n, t0: g.time, until: g.time + EXPRESS.draftSec, duo: on.length > 1, opts, pick: {}, auto: {}, doneAt: null };
  refill(g);
  emit(g, { k: 'draft', n, did: E.draft.id });
}
// 選定：同一班、同一次改裝、同一位玩家只算一次，不能重選
export function expressPick(g, side, i, auto = false) {
  const R = g.rail, d = R?.ex?.draft, p = g.players[side];
  if (!d || d.doneAt != null || !d.opts[side] || d.pick[side] != null) return false;
  i = i === 1 ? 1 : 0;
  const id = d.opts[side][i];
  if (!id) return false;
  d.pick[side] = i; if (auto) d.auto[side] = true;
  X(p).own.push(id);
  (g.exPref ||= {})[side] = [...new Set([...(g.exPref[side] || []), id])];      // 逾時的時候優先沿用選過的
  R.ex.log.push({ n: d.n, side, id, auto });
  emit(g, { k: 'draftpick', side, mod: id, i, n: d.n, auto });
  return true;
}
// 改裝門的兩枚徽章（單人：直接射）
export const badgePos = (i) => [EXPRESS.gantry[0] + (i ? 1 : -1) * EXPRESS.badge[0], EXPRESS.badge[1], EXPRESS.gantry[2]];
export function expressDraftShot(g, side, ray) {
  const d = g.rail.ex.draft;
  if (!d || d.duo || d.doneAt != null) return false;
  if (canReroll(g) && raySphere(ray, rerollPos(), 0.55) != null) return expressReroll(g, side);
  for (const i of [0, 1]) if (raySphere(ray, badgePos(i), EXPRESS.badgeR) != null) return expressPick(g, side, i);
  return false;
}
// 回傳 true = 這一幀暫停（里程與戰鬥時鐘都不走）
export function expressPaused(g) {
  const R = g.rail, E = R.ex, d = E.draft;
  if (!d) return false;
  const need = Object.keys(d.opts).filter((s) => g.players[s].connected);
  if (d.doneAt == null) {
    if (g.time >= d.until) for (const s of need) if (d.pick[s] == null) { const pref = g.exPref?.[s] || [], k = d.opts[s].findIndex((id) => pref.includes(id)); expressPick(g, s, k === 1 ? 1 : 0, true); }
    if (need.every((s) => d.pick[s] != null)) d.doneAt = g.time;
  } else if (g.time >= d.doneAt + 0.9) { E.draft = null; emit(g, { k: 'depart', zone: E.zone }); return false; }
  return true;
}
// 每幀（時間前進後）：到區界就清場；前兩次接改裝選擇，第三次是首領前的整備
export function expressAdvance(g) {
  const R = g.rail, E = R.ex;
  if (E.zone >= EXPRESS.zones || g.lt < (E.zone + 1) * Z) return;
  const at = (E.zone + 1) * Z;
  g.lt = at; E.zone++;
  clearZone(g, at);
  supZone(g, E.zone);                                                           // 支援卡：這一區的委託結算、每區計數歸零
  payZone(g, R, E.zone);                                                        // 每完整通過一區：先記帳，退回大廳也不會重發
  growTransit(g);
  emit(g, { k: 'zone', zone: E.zone, lv: E.zone < EXPRESS.zones ? R.L.express.zones[E.zone] : null, boss: E.zone >= EXPRESS.zones ? R.L.express.boss : null });
  if (E.zone < EXPRESS.zones) return startDraft(g, E.zone - 1);
  if (g.hp < R.maxHp) { g.hp++; emit(g, { k: 'heal' }); }                       // 首領前：全隊回一格、補滿彈匣
  refill(g);
  if (R.skiff) Object.assign(R.skiff, { cells: 2, ward: false, jam: 0, gustAt: null, drift: 0 });   // 沒有前一關的資料：艇用中性的兩格
  if (R.nexus) R.nexus.hints = 0;                                               // 不帶解碼提示
  if (R.cells != null) R.cells = Math.max(1, R.cells);                          // 機廠機關要能完成
  if (R.grow?.cards.kiln) for (const s of SIDES) if (g.players[s].connected) R.grow.kiln[s] = GROW.kiln[R.grow.cards.kiln];   // 備用彈匣：進首領戰才建立
}

// ---------- 六種能力 ----------
const fx = (g, side, mod, extra) => emit(g, { k: 'ex', side, mod, ...extra });   // 注意：事件自己的 id 是流水號，能力代號放 mod
// 判定成立的時刻：完美側閃 / 跳過低欄 / 蹲過高桿
export function expressOn(g, what, side) {
  const p = g.players[side];
  if (!p.ex) return;
  if (what === 'perfect') {
    const MAG = magOf(g, p);
    if (exHas(p, 'recover') && p.ammo < MAG) { const n = Math.min(EXPRESS.recover, MAG - p.ammo); p.ammo += n; fx(g, side, 'recover', { n }); }
    const G = g.rail.grow, lv = G?.cards.ember;                                // 餘電存摺：先算局內的餘電回收，再補這一發；各人各自累積，可跨區
    // 餘電存摺與車庫的反擊回收共用一個計數：取比較少的那個次數，一次只補一發，滿匣不溢出
    const every = Math.min(lv ? GROW.ember[lv] : 99, RECOVER_EVERY[p.mods?.recover || 0] || 99);
    if (G && every < 99 && ++G.ember[side] >= every) { G.ember[side] = 0; if (p.ammo < MAG) { p.ammo++; emit(g, { k: 'grow', card: lv && GROW.ember[lv] <= every ? 'ember' : 'recover', side, n: 1 }); } }
  }
  else if (what === 'jump' && exHas(p, 'impact') && !p.ex.impact) { p.ex.impact = true; fx(g, side, 'impact', { charge: true }); }
  else if (what === 'duck' && exHas(p, 'pierce') && !p.ex.pierce) { p.ex.pierce = true; fx(g, side, 'pierce', { charge: true }); }
}
// 緊急供電：每一區（含首領戰）第一次打空，自動補四發
export function expressEmpty(g, side) {
  const p = g.players[side], zone = g.rail.ex.zone;
  if (exHas(p, 'reserve') && p.ammo <= 0 && p.ex.reserveZone !== zone) { p.ex.reserveZone = zone; p.ammo = EXPRESS.reserve; fx(g, side, 'reserve', { n: EXPRESS.reserve }); }
  const G = g.rail.grow;                                                       // 備用彈匣：局內緊急供電之後仍是空的才載入；超過匣容的留到下一次
  if (G && G.kiln[side] > 0 && p.ammo <= 0 && zone >= EXPRESS.zones) { const n = Math.min(magOf(g, p), G.kiln[side]); G.kiln[side] -= n; p.ammo = n; emit(g, { k: 'grow', card: 'kiln', side, n, left: G.kiln[side] }); }
}
// 拆解專家：打壞計分的場景物件，連擊保護 +1 秒（最多存 3 秒；同一個物件只算一次）
export function expressSalvage(g, side, pr) {
  const p = g.players[side];
  if (!exHas(p, 'salvage') || pr.panel || p.ex.salv.includes(pr.id)) return;
  p.ex.salv.push(pr.id);
  p.ex.guard = Math.min(g.lt + EXPRESS.guardMax, Math.max(p.ex.guard, g.lt) + EXPRESS.guardStep);
  fx(g, side, 'salvage', { sec: r3(p.ex.guard - g.lt) });
}
// 精準校準：一次扳機算一次。weak = 直擊弱點；miss = 沒打中或打到身體；其餘（機關、攔截）不動
export function expressFocus(g, side, kind) {
  const p = g.players[side];
  if (!exHas(p, 'focus')) return;
  if (kind === 'miss') { p.ex.focus = 0; return; }
  if (kind !== 'weak') return;
  if (++p.ex.focus >= EXPRESS.focusN) { p.ex.focus = 0; p.score += EXPRESS.focusPts; fx(g, side, 'focus', { pts: EXPRESS.focusPts }); }
}

// ---------- 成長模式：永久支援 ----------
// 各卡 I / II / III 級的數值（索引 = 等級）
export const GROW = { ember: [0, 4, 3, 2], ray: [0, 1, 2, 3], kiln: [0, 2, 4, 6], bloom: [0, 1, 1, 2], orbit: [0, 0.5, 1, 1.5], dawn: [0, 5, 10, 15], ...SUP };   // 後 24 張的效果在 gun-support.js
// 晨光補給：I = 第二次轉場補 1；II = 第一次「有缺血」的轉場補 1；III = 兩次轉場各補 1。上限就是血量上限，滿血不留
function growTransit(g) {
  const R = g.rail, G = R.grow, lv = G?.cards.ray, z = R.ex.zone;
  if (!lv || z >= EXPRESS.zones || g.hp >= R.maxHp) return;
  if (lv === 1 ? z !== 2 : lv === 2 ? G.rayUsed : false) return;
  G.rayUsed = true; g.hp++;
  emit(g, { k: 'heal' }); emit(g, { k: 'grow', card: 'ray', n: 1 });
}
// 調度特權：選擇期主動重抽。I 級只換右邊那張；II、III 換整組。每次改裝最多重抽一次；全隊共用次數，一起刷新還沒確認的人
const canReroll = (g) => { const G = g.rail.grow, d = g.rail.ex.draft; return !!G && G.rerolls > 0 && !!d && d.doneAt == null && !d.rerolled; };
export function expressReroll(g, side) {
  const R = g.rail, G = R?.grow, d = R?.ex?.draft;
  if (!d || !canReroll(g) || !g.players[side]?.connected) return false;
  const whole = G.cards.bloom >= 2;
  let changed = 0;
  for (const s of Object.keys(d.opts)) {
    if (d.pick[s] != null) continue;                                            // 已經選好的不變
    const cur = d.opts[s], gone = (d.gone ||= {})[s] ||= [];
    const pool = EX_IDS.filter((id) => !X(g.players[s]).own.includes(id) && !cur.includes(id) && !gone.includes(id));   // 排除持有、目前這兩張、被換走的
    for (const i of whole ? [0, 1] : [1]) {
      if (!cur[i] || !pool.length) continue;                                    // 沒有候選：這一張不換
      gone.push(cur[i]); cur[i] = pool.splice(Math.floor(G.rnd() * pool.length), 1)[0]; changed++;
    }
  }
  if (!changed) return false;                                                   // 完全換不了：不扣次數
  d.rerolled = true; G.rerolls--; d.until = Math.max(d.until, g.time + 6);
  emit(g, { k: 'reroll', side, left: G.rerolls });
  return true;
}
// 重抽徽章（單人可以直接射）：改裝門正上方
export const rerollPos = () => [EXPRESS.gantry[0], EXPRESS.badge[1] + 1.25, EXPRESS.gantry[2]];
// 一班結束：成長成績另外記；返程保單在「至少過一區之後血量歸零或超時」才理賠，每班一次
export function expressEnd(g, result) {
  const R = g.rail, G = R.grow;
  if (!R.L.express || !G || !g.album) return;
  if (!g.blown && !R.opt?.test) g.album.best(g.totalScore);
  const lv = G.cards.dawn;
  if (result !== 'clear' && lv && R.ex.zone >= 1 && !R.opt?.test && !g.practice && g.album.pay(`${g.run}:X:dawn`, 0, GROW.dawn[lv])) emit(g, { k: 'grow', card: 'dawn', n: GROW.dawn[lv] });
}
export const expressZoneName = (L) => L.express.zones.map((lv) => LEVELS[lv].name);
