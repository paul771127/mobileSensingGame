// 《末班車》第四、五關的規則：分流選牌與千眼調度長（04 雲端都會）、回聲解碼與零時星盤（05 中央核心）。
// 規格：docs/GUN_04_METRO.md、docs/GUN_05_NEXUS.md。掛勾的形式跟 gun-rail-stages.js 一樣，登記到同一張 STAGES。
// 選牌與解碼只由伺服器依「有效射擊事件」推進；手機不送任何通關結果。
import { BEAT, CENTER_Y, propTarget } from '../public/gun/rail-shared.js';
import { FORK, forkWave, ECHO, PEACOCK, ORRERY, duelPart } from '../public/gun/rail-levels.js';
import { track } from './gun-album.js';
import { ev, addShot, pickTarget, quiet, bossDown, spawnEnemy, cancelAttack, reserve } from './gun-rail.js';
import { STAGES, enterBoss, bossPos, snapBase, spawnProp, tier } from './gun-rail-stages.js';

const SIDES = ['A', 'B'];
import { magOf } from '../public/gun/mods-shared.js';
import { supPick } from './gun-support.js';
const SGN = { L: -1, R: 1 };
const r3 = (v) => Math.round(v * 1000) / 1000;
const live = (g) => SIDES.filter((s) => g.players[s].connected);
const refillAll = (g) => { for (const s of live(g)) g.players[s].ammo = magOf(g, g.players[s]); ev(g, { k: 'refill', n: 8 }); };   // 各自補到自己的容量
// 清場：選牌 / 解碼開始時收掉場上的來彈與還沒出膛的攻擊
function clearShots(g) {
  const R = g.rail;
  for (const e of g.enemies) cancelAttack(g, e);
  for (const s of R.shots) ev(g, { k: 'fizzle', shot: s.id });
  R.shots = [];
}
const dropProp = (g, id) => { const p = g.rail.props.find((x) => x.id === id); if (p && p.state === 'idle') p.state = 'gone'; };

// ====================== 兩隻首領共用：輪次、炮擊、開甲、單輪傷害上限 ======================
// B.rd = { n（第幾輪，0 起）, t0, boon（截斷成功 / 序列完成）, taken（本輪核心已扣）, broke（破甲那 1 點發了沒）, guns: [...] }
// 一門炮：{ sd: 'L'|'R'|'V'（齊射）, at（Fire 動畫起點）, as（抵達秒數）, target, lockPt, fired, off（被取消）, grp }
function newRound(g, G, extra) {
  const B = g.rail.boss, n = Math.floor((g.lt - g.rail.L.fightAt + 1e-6) / G.round);
  B.rd = { n, t0: g.rail.L.fightAt + n * G.round, boon: false, taken: 0, broke: false, guns: [], refilled: false, ...extra };
  ev(g, { k: 'round', n, lit: B.rd.lit });
  return B.rd;
}
// 排一門炮：arr = 輪內抵達秒數；動畫起點 = 抵達 −（出膛 1 秒 + 飛行 0.65 秒）。share = 跟哪一門共用鎖定位置
function queueGun(g, G, sd, arr, share) {
  const rd = g.rail.boss.rd, as = rd.t0 + arr;
  if (rd.guns.some((x) => x.sd === sd)) return null;
  const gun = { sd, at: as - G.fireAt - G.fly, as, target: null, lockPt: null, fired: false, off: false, share: share || null, grp: sd === 'V' ? `v${rd.n}-${r3(rd.t0)}` : null };
  rd.guns.push(gun);
  return gun;
}
function stepGuns(g, G) {
  const R = g.rail, B = R.boss, lt = g.lt;
  for (const gun of B.rd.guns) {
    if (gun.off || gun.fired || lt < gun.at) continue;
    if (!gun.started) {
      gun.started = true;
      if (quiet(g)) { gun.off = true; continue; }
      const mate = gun.share && B.rd.guns.find((x) => x.sd === gun.share && x.target && !x.off);
      // 共用鎖定位置：同一位玩家、同一個舊位置；各自的抵達時刻都要過 1.5 秒間隔
      gun.target = mate ? (reserve(g, mate.target, gun.as) ? mate.target : null) : pickTarget(g, gun.as);
      if (!gun.target) { gun.off = true; continue; }
      if (mate && mate.lockPt) gun.lockPt = mate.lockPt;
      ev(g, { k: 'lock', side: gun.target, boss: gun.sd });
    }
    if (!gun.lockPt && lt >= gun.at + G.lock) gun.lockPt = [g.players[gun.target].wx, CENTER_Y, 0];
    if (lt >= gun.at + G.fireAt) {
      gun.fired = true;
      const kind = R.level === 4 ? 'dart' : 'glyph', fs = gun.at + G.fireAt;
      for (const sd of gun.sd === 'V' ? ['L', 'R'] : [gun.sd]) addShot(g, { srcKind: 'boss', boss: sd, target: gun.target, kind, fs, as: gun.as, from: duelPart(G, B.pos, G.muzzle, SGN[sd]), to: gun.lockPt, grp: gun.grp });
    }
  }
}
function cancelGun(g, sd) {
  const gun = g.rail.boss.rd.guns.find((x) => x.sd === sd);
  if (!gun) { g.rail.boss.rd.guns.push({ sd, off: true, fired: false, at: Infinity }); return; }   // 還沒排：先佔位，之後不再排
  if (gun.fired || gun.off) return;
  gun.off = true;
  if (gun.target) ev(g, { k: 'unlock', boss: sd });
}
const coreOpen = (g, G) => { const B = g.rail.boss, u = B && B.rd ? g.lt - B.rd.t0 : -1; return !!B && B.phase === 1 && u >= G.openAt + G.open && u <= G.closeAt - G.open; };
const corePos = (g, G) => duelPart(G, g.rail.boss.pos, G.core);
function duelTargets(g, G) { return coreOpen(g, G) ? [{ k: 'core', c: corePos(g, G), r: G.coreR * G.scale }] : []; }
// 核心：每次有效扣 1；同一次扳機的散彈、穿透、連鎖只算一次；單輪上限（單人 5、雙人 8）
function duelDamage(g, G, ctx, b, hw) {
  const B = g.rail.boss, rd = B.rd;
  if (b.k !== 'core' || !coreOpen(g, G)) return false;
  if (ctx.coreHit) return true;
  ctx.coreHit = true;
  const cap = G.cap[B.tier];
  if (rd.taken >= cap) { ev(g, { k: 'bosscap', side: ctx.side, hw, cap }); return true; }
  rd.taken++; B.hp--; B.staggerAt = g.lt; ctx.p.score += 30;
  if (!ctx.indirect && !ctx.env) track(g, 'core');
  ev(g, { k: 'bosshit', side: ctx.side, part: 'core', hw, hp: Math.max(0, B.hp) });
  if (B.hp <= 0) bossDown(g, ctx, corePos(g, G));
  return true;
}
// 破甲：截斷成功 / 按時完成序列，胸甲一開就另扣 1（不算在單輪上限裡）。可以是最後一擊
function breakArmor(g, G) {
  const B = g.rail.boss, rd = B.rd;
  if (rd.broke || !rd.boon || !coreOpen(g, G)) return;
  rd.broke = true; B.hp--; B.staggerAt = g.lt;
  ev(g, { k: 'bosshit', part: 'break', hw: corePos(g, G), hp: Math.max(0, B.hp) });
  if (B.hp <= 0) bossDown(g, { side: live(g)[0] || 'A', p: g.players[live(g)[0] || 'A'] }, corePos(g, G));
}
// 動畫：一次只放一段主要動作（開甲 > 開火 > 待機），受擊另外疊一小段 Stagger
function duelAnims(g, G) {
  const B = g.rail.boss, lt = g.lt, rd = B.rd;
  if (B.phase >= 4) return [{ n: 'Collapse', at: r3(B.t0), hold: 1 }];
  if (B.phase === 0 || !rd) return lt - B.t0 < 1.75 ? [{ n: 'Enter', at: r3(B.t0), hold: 1 }] : [{ n: 'Idle', loop: 1 }];
  const u = lt - rd.t0, a = [];
  if (u >= G.openAt && u < G.closeAt) {
    if (u < G.openAt + G.open) a.push({ n: 'Open', at: r3(rd.t0 + G.openAt), hold: 1 });
    else if (u < G.closeAt - G.open) a.push({ n: 'Exposed', loop: 1 });
    else a.push({ n: 'Close', at: r3(rd.t0 + G.closeAt - G.open), hold: 1 });
    if (B.staggerAt != null && lt - B.staggerAt < 0.31) a.push({ n: 'Stagger', at: r3(B.staggerAt) });
    return a;
  }
  const dur = { L: 1.37, R: 1.37, V: 2 }, name = { L: 'FireL', R: 'FireR', V: 'Volley' };
  const gun = rd.guns.filter((x) => !x.off && x.target && lt >= x.at && lt < x.at + dur[x.sd]).sort((x, y) => y.at - x.at)[0];
  return gun ? [{ n: name[gun.sd], at: r3(gun.at) }] : [{ n: 'Idle', loop: 1 }];
}
function duelSnap(g, G, extra) {
  const B = g.rail.boss, rd = B.rd, lt = g.lt, u = rd ? lt - rd.t0 : -1;
  const locks = rd ? rd.guns.filter((x) => !x.off && !x.fired && x.target).flatMap((x) => (x.sd === 'V' ? ['L', 'R'] : [x.sd]).map((sd) => ({ side: x.target, x: x.lockPt ? r3(x.lockPt[0]) : null, from: duelPart(G, B.pos, G.muzzle, SGN[sd]).map(r3) }))) : [];
  return snapBase(g, {
    model: g.rail.L.bossModel, scale: G.scale, anims: duelAnims(g, G), hide: [], marks: [], locks,
    bars: B.phase === 1 ? [{ label: extra.label, hp: B.hp, max: B.max, hot: !coreOpen(g, G) }] : [],
    // 重連追幀用：輪次、輪起秒、弱點窗、本輪已受傷量與上限
    round: rd ? { n: rd.n, t0: r3(rd.t0), len: G.round, boon: rd.boon, taken: rd.taken, cap: G.cap[B.tier], open: [r3(rd.t0 + G.openAt + G.open), r3(rd.t0 + G.closeAt - G.open)], lit: rd.lit || null } : null,
    note: extra.note(u), ...extra.more,
  });
}
function duelStart(g, G, B) { B.phase = 1; B.t0 = g.lt; B.tier = tier(g); ev(g, { k: 'boss', phase: 1 }); }

// ====================== 04 雲端都會 ======================
const M = (g) => g.rail.metro;
function forkDecide(g, i, pick, by, pr) {
  const R = g.rail, K = M(g), f = K.fork;
  if (K.picks[i]) return;
  K.picks[i] = pick; K.fork = null;
  if (pick === 'R') K.express++;
  g.memo = { ...(g.memo || {}), level: 4, picks: [...K.picks] };
  // 選中的牌翻面（Confirm），另一面收掉；沒人射就走左（花園）
  for (const id of f.props) { const p = R.props.find((x) => x.id === id); if (!p) continue; if ((p.kind === 'express') === (pick === 'R')) { p.conf = g.lt; p.t1 = g.lt + 0.9; } else p.state = 'gone'; }
  const S = forksOf(R)[i].start, ob = (S - FORK.start[i]) / BEAT, lim = R.L.express ? (Math.floor(S / 60) * 60 + 57) / BEAT : Infinity;   // 夜班快線：整段平移到這一區，尾段超界的不出
  K.queue.push(...forkWave(i, pick).map((e) => { const o = { ...e, zl: 4 }; for (const k of ['sb', 'cb', 'as', 'fb', 'ab', 'lb', 'eb']) if (typeof o[k] === 'number') o[k] += ob; return o; }).filter((e) => (e.atk ? e.ab : e.cb) <= lim));
  K.queue.sort((a, b) => a.sb - b.sb);
  if (pick === 'R') R.drops.push({ id: `x${i}`, at: S + FORK.rewardAt, weapon: 'twin', done: false });   // 快線：投放雙管；獎勵以區間去重
  track(g, 'pick', { pick, manual: !!by }); supPick(g, pick, !!by);
  ev(g, { k: 'pick', i, pick, side: by || null, timeout: !by, w: pr ? propTarget(pr, g.lt).map(r3) : [(pick === 'R' ? 1 : -1) * FORK.pos[0], FORK.pos[1], FORK.pos[2]] });
}
// 這一趟有哪幾次分流：正式關卡三次；夜班快線只留第一次
const forksOf = (R) => R.L.forks || FORK.at.map((at, i) => ({ at, start: FORK.start[i] }));
STAGES[4] = {
  init(g, R) {
    // 整關重開：清空分流紀錄。再戰首領：沿用這個房間上一趟的選擇（沒有紀錄就當全走花園）
    const keep = R.from && g.memo && g.memo.level === 4 ? g.memo.picks : null;
    if (!R.from) g.memo = null;
    R.metro = { picks: keep ? [...keep] : R.from ? ['L', 'L', 'L'] : [null, null, null], fork: null, express: keep ? keep.filter((x) => x === 'R').length : 0, queue: [], gave: {}, shown: R.from ? 3 : 0 };
  },
  boss: (g) => updatePeacock(g),
  update(g, dt) { this.route(g, dt); this.boss(g); },
  route(g) {
    const R = g.rail, K = M(g), lt = g.lt, beat = lt / BEAT, F = forksOf(R);
    if (K.shown < F.length && lt >= F[K.shown].at) {                               // 亮出兩面路牌：先清場、停敵火
      const i = K.shown++;
      clearShots(g);
      const mk = (kind, sgn, tag) => spawnProp(g, { kind, panel: 1, fork: i, tag, pos: [sgn * FORK.pos[0], FORK.pos[1], FORK.pos[2]], t0: lt, t1: F[i].at + FORK.show + 0.9 });
      K.fork = { i, t0: F[i].at, until: F[i].at + FORK.show, props: [mk('local', -1, '花園 ＋補給').id, mk('express', 1, '快線 ×1.5').id] };
      ev(g, { k: 'fork', i });
    }
    if (K.fork && lt >= K.fork.until) forkDecide(g, K.fork.i, 'L', null, null); // 逾時走左
    for (let i = 0; i < F.length; i++) {                                       // 花園：區間第 2 秒補滿彈匣、回血 1（每個區間只發一次）
      if (K.picks[i] !== 'L' || K.gave[i] || lt < F[i].start + FORK.rewardAt || lt > F[i].start + FORK.len) continue;
      K.gave[i] = true; refillAll(g);
      if (g.hp < R.maxHp) { g.hp++; ev(g, { k: 'heal' }); }
    }
    while (K.queue.length && K.queue[0].sb <= beat) spawnEnemy(g, K.queue.shift());
  },
  killMult(g) { const K = M(g), lt = g.lt; return forksOf(g.rail).some((f, i) => K.picks[i] === 'R' && lt >= f.start + FORK.multFrom && lt < f.start + FORK.multTo) ? FORK.mult : 1; },
  // 路牌：只收玩家直接點射的第一個交點（連射代扣、穿透到後面的都不算）
  prop(g, ctx, pr) {
    const K = M(g), B = g.rail.boss;
    if (ctx.auto || ctx.firstProp !== pr) return false;
    if (pr.cut) {                                                              // 首領戰：截斷亮側航線
      const rd = B && B.rd;
      if (!rd || rd.boon || g.lt >= rd.t0 + PEACOCK.cutUntil) return false;
      rd.boon = true; pr.conf = g.lt; pr.t1 = g.lt + 0.6;
      cancelGun(g, rd.lit); cancelGun(g, 'V');                                 // 亮側那一發與整次齊射都取消
      track(g, 'cut');
      ev(g, { k: 'cut', side: ctx.side, sd: rd.lit, w: propTarget(pr, g.lt).map(r3) });
      ctx.p.score += 300;
      return 'again';
    }
    if (!K.fork || pr.fork !== K.fork.i) return false;
    forkDecide(g, K.fork.i, pr.kind === 'express' ? 'R' : 'L', ctx.side, pr);
    ctx.p.score += 100;
    return 'again';
  },
  propLive(g, pr) { const K = M(g), rd = g.rail.boss?.rd; return pr.cut ? !!rd && !rd.boon && g.lt < rd.t0 + PEACOCK.cutUntil : !!K.fork && pr.fork === K.fork.i; },
  extra(g) {
    const K = M(g), lt = g.lt;
    return { picks: K.picks, express: K.express, gave: Object.keys(K.gave).map(Number), fork: K.fork && { i: K.fork.i, t0: K.fork.t0, until: K.fork.until }, mult: STAGES[4].killMult(g) > 1,
      next: forksOf(g.rail).findIndex((f, i) => K.picks[i] && lt < f.start), forks: g.rail.L.forks };             // HUD「下一站」：已經選好、還沒開到的那一段
  },
  targets: (g) => duelTargets(g, PEACOCK),
  damage: (g, ctx, b, dmg, hw) => duelDamage(g, PEACOCK, ctx, b, hw),
  snap(g) {
    const B = g.rail.boss, rd = B.rd, G = PEACOCK;
    return duelSnap(g, G, { label: coreOpen(g, G) ? `心核（本輪 ${rd.taken}/${G.cap[B.tier]}）` : '羽屏閉合', more: { express: M(g).express },
      note: (u) => (B.phase !== 1 ? null : u < G.cutUntil ? (rd.boon ? '航線已截斷！' : `截斷亮側航線 ${rd.lit === 'L' ? '◀ 左' : '右 ▶'}`) : u < G.openAt ? (rd.boon ? '躲開剩下的炮火' : '沒截斷：兩側都會開火') : u < G.closeAt - G.open ? (rd.taken >= G.cap[B.tier] ? '本輪打滿了，等下一輪' : '胸甲開了，射紅心！') : '尾羽收回　趁現在換彈') });
  },
};
function updatePeacock(g) {
  const R = g.rail, lt = g.lt, G = PEACOCK;
  const B = enterBoss(g, G, { hp: 0, max: 0, rd: null, staggerAt: null });
  if (!B || B.phase >= 4) return;
  B.pos = bossPos(g, G);
  if (B.phase === 0) {
    if (lt < R.L.fightAt) return;
    duelStart(g, G, B);
    B.max = B.hp = Math.max(G.minHp, G.hp[B.tier] - (R.L.express ? 0 : M(g).express));   // 夜班快線：不帶快線減血              // 每條快線讓開場少 1 格
  }
  if (tier(g) < B.tier && g.humans > 0) { B.tier = tier(g); const to = Math.max(G.minHp, G.hp[B.tier] - M(g).express); if (B.max > to) { B.hp = Math.ceil(B.hp * to / B.max); B.max = to; } }
  if (!B.rd || lt >= B.rd.t0 + G.round) {                                      // 新的一輪：亮一側尾羽，在那一側炮口外放截斷牌
    const n = Math.floor((lt - R.L.fightAt + 1e-6) / G.round), lit = G.lit[n % 4], sgn = SGN[lit];
    const rd = newRound(g, G, { lit });
    queueGun(g, G, 'L', G.arrive.L); queueGun(g, G, 'R', G.arrive.R);          // 未截斷的炮口依序開火；後兩輪加齊射。截斷成功時再個別取消
    if (n % 4 >= G.volleyFrom) queueGun(g, G, 'V', G.arrive.V);
    rd.cutProp = spawnProp(g, { kind: lit === 'L' ? 'local' : 'express', panel: 1, cut: true, tag: '截斷', s: G.cutScale, pos: [sgn * G.cutPos[0], G.cutPos[1], G.cutPos[2]], t0: lt, t1: rd.t0 + G.cutUntil }).id;
  }
  stepGuns(g, G);
  breakArmor(g, G);
}

// ====================== 05 中央核心 ======================
const N = (g) => g.rail.nexus;
// 開一組回聲：route = 沿途第幾組（null = 首領戰）
function echoStart(g, seq, o) {
  const R = g.rail, K = N(g), lt = g.lt;
  clearShots(g);
  const E = K.echo = { id: ++K.echoSeq, seq, t0: o.t0, step: 0, open: false, lastAt: null, hint: null, hintAt: null, assisted: false, done: null, copilot: false, last: null, route: o.route ?? null, boss: o.route == null, tutor: o.route === 0, auto: !!o.auto, props: [] };
  ECHO.kinds.forEach((kind, i) => { E.props.push(spawnProp(g, { kind, panel: i + 1, echo: E.id, s: o.s || 1, pos: o.pos(i), t0: lt, t1: o.t0 + ECHO.len }).id); });
  ev(g, { k: 'echo', start: true, n: seq.length, boss: E.boss });
  return E;
}
// 還會不會再用到這面牌：不會了就翻面（Confirm）
const lastUse = (E, idx) => !E.seq.slice(E.step).includes(idx);
function echoFinish(g, E, side) {
  const K = N(g);
  E.done = g.lt;
  for (const id of E.props) { const p = g.rail.props.find((x) => x.id === id); if (p && p.conf == null) p.conf = g.lt; }
  if (E.boss) { ev(g, { k: 'echo', done: true, boss: true, side }); return; }
  K.saved += ECHO.each; K.rec[E.route] = E.assisted ? 'assist' : 'solo';        // 每組都救回 9 人；獨立完成另得 500 分和一次終戰提示
  if (!E.assisted) { K.hints++; for (const s of live(g)) g.players[s].score += ECHO.solo; }
  g.memo = { ...(g.memo || {}), level: 5, rec: [...K.rec] };
  track(g, 'echo', { len: E.seq.length, solo: !E.assisted, wrong: !!E.wrong, copilot: E.copilot, rec: K.rec });
  ev(g, { k: 'echo', done: true, side, route: E.route, saved: K.saved, solo: !E.assisted, copilot: E.copilot, pts: E.assisted ? 0 : ECHO.solo });
}
function echoUpdate(g) {
  const K = N(g), E = K.echo, lt = g.lt;
  if (!E) return;
  const u = lt - E.t0;
  if (!E.open && u >= ECHO.open) { E.open = true; E.lastAt = lt; refillAll(g); if (E.auto) E.hint = E.seq[0]; }   // 作答開始：免費補彈
  if (E.open && E.done == null && u < ECHO.close) {
    if (E.hintAt != null && lt >= E.hintAt) { E.hint = E.seq[E.step]; E.hintAt = null; }                       // 射錯 0.5 秒後標出下一面
    if (E.hint == null && lt - E.lastAt >= ECHO.stall) { E.hint = E.seq[E.step]; E.assisted = true; ev(g, { k: 'echo', hint: true, stall: true }); }   // 連續 1.5 秒沒進度也提示
  }
  if (E.done == null && u >= ECHO.close) {
    if (E.boss) E.failed = true;                                               // 首領戰沒有副駕：沒答完就吃左炮
    else { E.step = E.seq.length; E.copilot = true; E.assisted = true; echoFinish(g, E, null); }   // 副駕補完：「協助復原」
  }
  if (u >= ECHO.len) { for (const id of E.props) dropProp(g, id); K.echo = null; }
}
function echoHit(g, ctx, pr) {
  const K = N(g), E = K.echo, lt = g.lt;
  if (!E || pr.echo !== E.id || !E.open || E.done != null || lt >= E.t0 + ECHO.close) return false;
  if (ctx.auto || ctx.firstProp !== pr) return false;                          // 連射代扣、穿透到後面的牌都不算
  const idx = pr.panel - 1, want = E.seq[E.step];
  // 雙人搶答：同一步的首發命中後 150 ms 內，另一位打在同一面牌上不判錯
  if (E.last && E.last.panel === idx && lt - E.last.at <= ECHO.dup && E.last.side !== ctx.side && idx !== want) return 'again';
  if (idx !== want) {
    pr.errAt = lt; E.assisted = true; E.wrong = true; E.hintAt = lt + ECHO.errHint;
    ev(g, { k: 'echo', ok: false, side: ctx.side, panel: idx, w: propTarget(pr, lt).map(r3) });
    return false;
  }
  E.step++; E.lastAt = lt; E.last = { panel: idx, at: lt, side: ctx.side }; E.hintAt = null;
  E.hint = E.auto && E.step < E.seq.length ? E.seq[E.step] : null;
  pr.cueAt = lt; if (lastUse(E, idx)) pr.conf = lt;
  ctx.p.score += 100;
  ev(g, { k: 'echo', ok: true, side: ctx.side, panel: idx, step: E.step, n: E.seq.length, w: propTarget(pr, lt).map(r3) });
  if (E.step >= E.seq.length) echoFinish(g, E, ctx.side);
  return 'again';
}
STAGES[5] = {
  init(g, R) {
    const keep = R.from && g.memo && g.memo.level === 5 ? g.memo.rec : null;
    if (!R.from) g.memo = null;
    // 再戰首領：乘客紀錄保留（27 人都已救回），提示額度依沿途三組紀錄重新配發
    const rec = keep ? [...keep] : R.from ? ['assist', 'assist', 'assist'] : [null, null, null];
    R.nexus = { echo: null, echoSeq: 0, next: R.from ? 3 : 0, saved: R.from ? 27 : 0, rec, hints: rec.filter((x) => x === 'solo').length, beamSeq: 0 };
  },
  boss: (g) => updateOrrery(g),
  update(g, dt) { this.route(g, dt); this.boss(g); },
  route(g) {
    const K = N(g), lt = g.lt, EA = g.rail.L.echoAt || ECHO.at;                 // 夜班快線：只留這一區前 60 秒內的兩組
    if (K.next < EA.length && lt >= EA[K.next]) { const i = K.next++; echoStart(g, ECHO.seq[i], { t0: EA[i], route: i, auto: g.practice, pos: (k) => [ECHO.x[k], ECHO.y, ECHO.z] }); }
    echoUpdate(g);
  },
  // 稜鏡：左右各一條地面光束，中央留 1.4 m 以上；兩束同時到，每人至多中一次。單人兩條都算他的，雙人各管自己那一側
  beam(g, e) {
    const K = N(g), lt = g.lt, T = e.ab * BEAT, ps = live(g);
    if (K.echo || !ps.length) return false;
    const grp = `p${++K.beamSeq}`, ids = [], duo = ps.length > 1;
    if (!duo && !reserve(g, ps[0], T)) return false;
    for (const sgn of [-1, 1]) {
      const side = duo ? (sgn < 0 ? 'A' : 'B') : ps[0];
      if (duo && !reserve(g, side, T)) continue;
      const x = sgn * (duo ? 1.5 : 1.1);                                       // 雙人各守半邊：光束往外放，中間的走道兩人都站得到
      ids.push(addShot(g, { src: e.id, srcKind: 'beam', silent: true, band: 'beam', target: side, kind: 'band', fs: lt, as: T, from: [x, 0, -14], to: [x, 0, 0], safe: -sgn, grp }).id);
      ev(g, { k: 'band', side, kind: 'beam', x });
    }
    e.beams = ids;
    return ids.length > 0;
  },
  onKill(g, e) {                                                               // 出膛前擊破：兩條光束一起取消
    if (!e.beams || e.fired) return;
    const R = g.rail;
    for (const id of e.beams) { const s = R.shots.find((x) => x.id === id); if (s && !s.done) { R.shots.splice(R.shots.indexOf(s), 1); ev(g, { k: 'fizzle', shot: id }); } }
  },
  prop: (g, ctx, pr) => echoHit(g, ctx, pr),
  propLive(g, pr) { const E = N(g).echo; return !!E && pr.echo === E.id && E.open && E.done == null && g.lt < E.t0 + ECHO.close; },
  extra(g) {
    const K = N(g), E = K.echo, lt = g.lt;
    const hold = [0, 0.5, 1, 1.5][g.rail.grow?.cards.orbit || 0];   // 回聲筆記：答題開始後序列多留一會（不代答、不加總時限）
    // show = 現在要不要把答案留在畫面上：播放回聲時、第一組全程、練習（輔助）模式；其餘作答時藏起還沒答的
    return { saved: K.saved, rec: K.rec, hints: K.hints,
      echo: E && g.rail.deadAt == null && { id: E.id, t0: E.t0, seq: E.seq, step: E.step, open: E.open, show: !E.open || E.tutor || g.practice || E.done != null || (hold > 0 && lt < E.t0 + ECHO.open + hold), hint: E.done == null && E.open && lt < E.t0 + ECHO.close ? (E.hint ?? (E.tutor && E.step === 0 ? E.seq[0] : null)) : null,
        done: E.done == null ? null : r3(E.done), copilot: E.copilot, assisted: E.assisted, boss: E.boss, route: E.route, failed: !!E.failed } };
  },
  targets: (g) => duelTargets(g, ORRERY),
  damage: (g, ctx, b, dmg, hw) => duelDamage(g, ORRERY, ctx, b, hw),
  snap(g) {
    const B = g.rail.boss, rd = B.rd, G = ORRERY, K = N(g);
    return duelSnap(g, G, { label: coreOpen(g, G) ? `紅眼（本輪 ${rd.taken}/${G.cap[B.tier]}）` : '星盤轉動中', more: { hints: K.hints },
      note: (u) => (B.phase !== 1 ? null : u < ECHO.open ? '看順序' : u < ECHO.close ? (rd.boon ? '序列完成！左炮短路' : '照順序射') : u < G.openAt ? (rd.boon ? '躲開右炮' : '沒答完：兩門炮都會開火') : u < G.closeAt - G.open ? (rd.taken >= G.cap[B.tier] ? '本輪打滿了，等下一輪' : '星盤停轉，射紅眼！') : '收槍　補彈') });
  },
};
function updateOrrery(g) {
  const R = g.rail, lt = g.lt, G = ORRERY, K = N(g);
  const B = enterBoss(g, G, { hp: 0, max: 0, rd: null, staggerAt: null });
  if (!B || B.phase >= 4) return;
  B.pos = bossPos(g, G);
  if (B.phase === 0) {
    if (lt < R.L.fightAt) return;
    duelStart(g, G, B);
    B.max = B.hp = G.hp[B.tier];
  }
  if (tier(g) < B.tier && g.humans > 0) { B.tier = tier(g); const to = G.hp[B.tier]; if (B.max > to) { B.hp = Math.ceil(B.hp * to / B.max); B.max = to; } }
  if (!B.rd || lt >= B.rd.t0 + G.round) {                                      // 新的一輪：星盤前方重現回聲；有提示額度就自動用一枚
    const rd = newRound(g, G, {});
    const hint = K.hints > 0; if (hint) K.hints--;
    const z = G.root[2] + ECHO.bossAhead;
    rd.echo = echoStart(g, ECHO.boss[rd.n % 4], { t0: rd.t0, auto: hint || g.practice, s: ECHO.bossScale, pos: (k) => [(k - 1) * ECHO.bossX, ECHO.bossY, z] });
    rd.hinted = hint;
  }
  const rd = B.rd, u = lt - rd.t0, E = rd.echo;
  if (!rd.boon && E.done != null) { rd.boon = true; cancelGun(g, 'L'); }        // 按時完成：左炮短路
  // 作答在第 7 秒截止之後才知道左炮開不開；第三、四輪改成齊射（完成只剩右炮）
  if (u >= ECHO.close - 1e-6) {
    const volley = rd.n % 4 >= G.volleyFrom;
    if (volley && !rd.boon) queueGun(g, G, 'V', G.arrive.V);
    else {
      if (!rd.boon) queueGun(g, G, 'L', G.arrive.L);
      if (u >= G.arrive.R - G.fireAt - G.fly) queueGun(g, G, 'R', G.arrive.R, 'L');   // 兩發共用鎖定位置
    }
  }
  stepGuns(g, G);
  breakArmor(g, G);
  if (!rd.refilled && u >= G.closeAt) { rd.refilled = true; refillAll(g); }     // 收槍、補彈
}
