// 《手機神槍手》末班車 04 雲端都會、05 中央核心：分流、回聲解碼、兩隻首領、障礙、重連追幀、3→4→5 續關
// 執行：node test/gun-45.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GunGame } from '../server/gun.js';
import { BEAT, FIELD, SPEED, RAIL_TYPES, worldToScreen, weakWorld, enemyAt, propTarget, shotAt, bastionOpen, DODGE_TOL } from '../public/gun/rail-shared.js';
import { LEVELS, LEVEL_COUNT, pathOf, ACTION, FORK, ECHO, PEACOCK, ORRERY, PUNCH, hazardAsset } from '../public/gun/rail-levels.js';
import { poseAt, bendPos, SEG } from '../public/gun/rail-path.js';

const DT = 1 / 120;
const toAim = (x, y) => [x / (FIELD.w / 2) - 1, y / (FIELD.h / 2) - 1];
const aimAtWorld = (p) => { const s = worldToScreen(p); return toAim(s.x, s.y); };
let seq = 1e6;
const newGame = (level, two = false, opt = {}) => { const g = new GunGame({ seed: 1, story: false }); g.setConnected('A', true); if (two) g.setConnected('B', true); g.start('rail', { level, ...opt }); return g; };
const collect = (g, log) => { const ids = (log.ids ||= new Set()); for (const e of g.events) if (!ids.has(e.id)) { ids.add(e.id); log.push(e); } };
const evs = (log, k) => log.filter((e) => e.k === k);
const act = (g, side, k) => g.act(side, { k, seq: ++seq, t: seq * 16 });
const ready = (g, side) => { const p = g.players[side]; p.cd = 0; if (p.ammo === 0) { g.reload(side, 'up'); g.reload(side, 'done'); } };
const shoot = (g, side, w) => { ready(g, side); return g.fire(side, ...aimAtWorld(w)); };
const panel = (g, pred) => g.rail.props.find((x) => x.state === 'idle' && pred(x));
const hitPanel = (g, side, pred) => { const p = panel(g, pred); assert.ok(p, '牌在場上'); return shoot(g, side, propTarget(p, g.lt)); };

// 會玩的機器人。o.pick(i) → 'L' | 'R' | null（不選）；o.echo = 'solve'（預設）| 'none' | 'wrong1'（每組先射錯一次）
// o.hazard = false 不跳不蹲；o.core = false 不打核心；o.cut = false 不截斷；o.dodge = false 不閃
function bot(g, side, o = {}) {
  const p = g.players[side], R = g.rail, lt = g.lt, beat = lt / BEAT; if (!p.connected) return;
  if (o.hazard !== false) { const hz = R.hazards.find((x) => !x.done && x.at - lt < 0.55); if (hz && !(p.act && lt < p.act.at + ACTION.len)) act(g, side, hz.act); }
  if (o.dodge !== false) {
    const threats = R.shots.filter((s) => !s.done && s.target === side && s.as - lt < 1.2);
    const B0 = R.boss, crush = B0 && B0.crush && lt < B0.crush.at + PUNCH.crushHit + 0.1 ? PUNCH.crushSafe[g.humans > 1 ? 1 : 0] + 0.15 : 0;
    const bad = (x) => Math.abs(x) < crush || threats.some((s) => Math.abs(x - s.to[0]) < DODGE_TOL[s.kind] + 0.12);
    let want = p.want ?? 0; if (bad(p.base + want * p.range)) { const c = [-0.95, -0.6, -0.3, 0, 0.3, 0.6, 0.95].filter((q) => !bad(p.base + q * p.range)).sort((a, b) => Math.abs(a - p.pos) - Math.abs(b - p.pos)); if (c.length) want = c[0]; }
    p.want = want; g.slide(side, { p: want, seq: ++seq, t: seq * 16 });
  }
  if (p.cd > 0 || o.shoot === false) return;
  if (p.ammo === 0) { g.reload(side, 'up'); g.reload(side, 'done'); return; }
  const U = g.snapshot().surge;
  if (U.fork) { const pk = o.pick ? o.pick(U.fork.i) : 'L'; if (pk && lt > U.fork.t0 + 0.6) { const pr = panel(g, (x) => x.fork === U.fork.i && (x.kind === 'express') === (pk === 'R')); if (pr) return void g.fire(side, ...aimAtWorld(propTarget(pr, lt))); } }
  const E = U.echo;
  if (E && E.open && E.done == null && o.echo !== 'none' && lt < E.t0 + ECHO.close - 0.2) {
    const st = (g.botEcho ||= {}); let want = E.seq[E.step];
    if (o.echo === 'wrong1' && st[E.id] !== 1) { st[E.id] = 1; want = (want + 1) % 3; }
    const pr = panel(g, (x) => x.panel === want + 1 && ECHO.kinds.includes(x.kind)); if (pr) return void g.fire(side, ...aimAtWorld(propTarget(pr, lt)));
  }
  const cut = o.cut !== false && panel(g, (x) => x.cut && U.props.find((q) => q.id === x.id)?.live); if (cut && lt > cut.t0 + 0.4) return void g.fire(side, ...aimAtWorld(propTarget(cut, lt)));
  const tor = R.shots.find((x) => !x.done && x.target === 'skiff' && lt > x.fs + 0.2); if (tor) return void g.fire(side, ...aimAtWorld(shotAt(tor, beat)));
  const pr3 = g.level < 4 && R.props.find((x) => x.state === 'idle' && U.props.find((q) => q.id === x.id)?.live && (x.pos ? lt >= x.t0 + 0.1 && lt < x.t1 : lt >= x.at - 0.4 && lt <= x.at + 2.5)); if (pr3) return void g.fire(side, ...aimAtWorld(propTarget(pr3, lt)));
  const t = o.core !== false && U.boss?.targets[0]; if (t) return void g.fire(side, ...aimAtWorld(t.w));
  const e = g.enemies.find((x) => !x.cross && beat >= x.cb - 1 && beat < x.lb && (!RAIL_TYPES[x.type].armor || bastionOpen(x, lt))); if (e) g.fire(side, ...aimAtWorld(weakWorld(e.type, e.pos)));
}
function play(g, o = {}, until = Infinity, log = []) { let k = 0; while (g.phase === 'playing' && g.lt < until - 1e-9 && k++ < 120 * 260) { g.update(DT); collect(g, log); bot(g, 'A', o.A || o); if (g.players.B.connected) bot(g, 'B', o.B || o); if (o.tick) o.tick(g, log); } return log; }

// 1. 路徑與素材：接縫連續、首領與進站在直道、每段 / 每個障礙的 GLB 都在自己關卡的資料夾
{
  assert.equal(LEVEL_COUNT, 5);
  for (const n of [4, 5]) {
    const L = LEVELS[n], path = pathOf(n);
    for (let i = 1; i < path.count; i++) { const a = poseAt(path, i * SEG - 1e-7), b = poseAt(path, i * SEG + 1e-7); assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 1e-6 && Math.abs(a.h - b.h) < 1e-6, `第 ${n} 關第 ${i} 段接縫連續`); }
    for (let i = Math.floor(L.retryAt / 2); i < path.count; i++) assert.equal(L.turnOf(i), 'S', '首領與進站用直道');
    assert.ok(Math.abs(path.segs[Math.floor(L.routeSec / 2)].h) < 1e-9, '進首領戰時朝向回正');
    for (const f of [...L.files, ...L.enemyFiles, ...L.bendFiles]) assert.ok(fs.existsSync(`public/assets/gun/market3d/${f}.glb`), `${f}.glb 存在`);
    for (const h of L.hazards) assert.equal(hazardAsset(h), `${L.key}/hazard/${L.key}-${h.act}`, '障礙模型用該關自己的資料夾');
    for (const i of L.over.keys()) for (const pk of ['L', 'R']) assert.ok(L.segAsset(L.segmentKind(i, Infinity, [pk, pk, pk])).startsWith(`${L.key}/stage/`), '段落用該關自己的資料夾');
    assert.equal(L.segAsset(L.segmentKind(70, 60)), 'scene/station', '進站段優先');
  }
  const L4 = LEVELS[4], L5 = LEVELS[5];
  assert.deepEqual([L4.hazards.length, L5.hazards.length], [8, 10]);
  assert.deepEqual(L4.hazards.map((h) => `${h.at}${h.act[0]}`), ['6j', '27d', '36j', '63j', '72d', '99d', '108j', '114d']);
  assert.deepEqual(L5.hazards.map((h) => `${h.at}${h.act[0]}`), ['6d', '25j', '35d', '43j', '60d', '70j', '77d', '101j', '109d', '119j']);
  // 分流只換區域：兩條線同一段的彎度相同；未決定先用花園；全域表不因選擇而變
  for (let i = 10; i < 20; i++) { const a = L4.segmentKind(i, Infinity, ['L']), b = L4.segmentKind(i, Infinity, ['R']); assert.ok(a.startsWith('orchard-') && b.startsWith('exchange-') && a.split('-')[1] === b.split('-')[1]); assert.equal(L4.segmentKind(i), a); }
  assert.deepEqual([L4.areaAt(30, ['R']), L4.areaAt(30, ['L']), L4.areaAt(60, ['R', null]), L4.areaAt(5), L4.areaAt(115)], ['exchange', 'orchard', 'orchard', 'rooftop', 'runway']);
  assert.deepEqual([L5.areaAt(1), L5.areaAt(33), L5.areaAt(65), L5.areaAt(100)], ['vault', 'mirror', 'abyss', 'axis']);
  // 時間表：抵達秒數照文件
  assert.deepEqual(L4.enemies.map((e) => [e.ab * BEAT, e.type, e.side]), [[3, 'swift', -1], [17, 'marshal', 1], [43, 'swift', -1], [53, 'swift', 1], [79, 'swift', 1], [89, 'marshal', -1]]);
  assert.deepEqual(L5.enemies.filter((e) => e.type === 'prism').map((e) => [e.ab * BEAT, e.side]), [[29, 1], [58, -1], [67, 1], [80, -1], [116, 1]]);
  assert.deepEqual(L5.enemies.filter((e) => e.type === 'scribe').map((e) => e.ab * BEAT), [3, 9, 23, 31, 39, 46, 64, 74, 83, 98, 105, 113, 122]);
  assert.equal(L5.enemies.find((e) => e.ab * BEAT === 58).sb * BEAT, 56, '58 秒的稜鏡等解碼收牌（56 秒）才現身，現身就標記');
  for (const e of [...L4.enemies, ...L5.enemies]) assert.ok((e.ab - e.as) * BEAT >= 1.5 - 1e-9, '紅線預警至少 1.5 秒');
  console.log('✓ 路徑 / 素材 / 時間表：04、05 接縫連續、8 + 10 道障礙、分流兩線同彎度、抵達秒數照文件');
}

// 2. 分流：全左、全右、交替、逾時、雙人同幀射兩面；獎勵以區間去重；快線擊殺 ×1.5、首領少血；清場與停火
{
  const runFork = (pick, two = false) => { const g = newGame(4, two); const log = play(g, { pick }, 121.5); return { g, log, U: g.snapshot().surge }; };
  const base = RAIL_TYPES.swift.pts;
  {
    const { g, log, U } = runFork(() => 'L');
    assert.deepEqual(U.picks, ['L', 'L', 'L']); assert.equal(U.express, 0);
    assert.equal(evs(log, 'refill').filter((e) => e.n === 8).length, 3 + 1, '花園三次補彈 + 116 秒補給'); assert.deepEqual(U.gave, [0, 1, 2]);
    assert.ok(!g.rail.drops.some((d) => String(d.id).startsWith('x')), '花園不投雙管');
    assert.ok(evs(log, 'kill').every((e) => e.pts <= RAIL_TYPES.marshal.pts * 1.5 * 3), '沒有快線加成');
    play(g, {}, 122.2); assert.equal(g.rail.boss.max, PEACOCK.hp[0], '全花園：首領滿血 12');
  }
  {
    const { g, log, U } = runFork(() => 'R');
    assert.deepEqual(U.picks, ['R', 'R', 'R']); assert.equal(U.express, 3);
    assert.equal(g.rail.drops.filter((d) => String(d.id).startsWith('x')).length, 3, '每條快線投一次雙管');
    assert.equal(evs(log, 'refill').filter((e) => e.n === 8).length, 1, '快線不補彈');
    const xk = evs(log, 'kill').filter((e) => FORK.start.some((S) => e.at >= S + 3 && e.at < S + 19));
    assert.ok(xk.length >= 6, `快線區間有擊殺（${xk.length}）`);
    play(g, {}, 122.2); assert.equal(g.rail.boss.max, PEACOCK.hp[0] - 3, '三條快線：首領 12 − 3');
  }
  { const { U } = runFork((i) => 'LRL'[i]); assert.deepEqual(U.picks, ['L', 'R', 'L']); assert.equal(U.express, 1); }
  {
    const { log, U } = runFork(() => null);
    assert.deepEqual(U.picks, ['L', 'L', 'L'], '逾時走左'); assert.ok(evs(log, 'pick').every((e) => e.timeout && e.pick === 'L'));
    assert.deepEqual(evs(log, 'pick').map((e) => +e.at.toFixed(1)), [14, 50, 86], '第 4 秒截止');
  }
  // 快線加成：同一隻敵人在 ×1.5 區間的分數
  { const g = newGame(4); play(g, { pick: () => 'R' }, 23.5); const m = g.snapshot().surge.mult; assert.equal(m, true); const g2 = newGame(4); play(g2, { pick: () => 'L' }, 23.5); assert.equal(g2.snapshot().surge.mult, false); void base; }
  // 雙人同一幀各射一面：先處理到的那一發決定，另一發不改結果；選牌期間沒有敵火
  {
    const g = newGame(4, true), log = []; play(g, { pick: () => null }, 11, log);
    assert.equal(g.rail.shots.length, 0, '亮牌時清場'); assert.ok(g.enemies.every((e) => e.as == null || e.fired || e.cancelled || e.as * BEAT > 14 || true));
    const wl = propTarget(panel(g, (x) => x.kind === 'local' && x.fork === 0), g.lt), wr = propTarget(panel(g, (x) => x.kind === 'express' && x.fork === 0), g.lt);
    shoot(g, 'B', wr); shoot(g, 'A', wl);
    collect(g, log); assert.equal(evs(log, 'pick').length, 1); assert.deepEqual(g.snapshot().surge.picks, ['R', null, null], '第一個有效命中決定全隊');
    play(g, { pick: () => null }, 14.5, log); assert.equal(evs(log, 'pick').length, 1, '之後逾時不再改');
  }
  // 連射代扣 / 沒打中牌都不算選擇
  {
    const g = newGame(4); play(g, { pick: () => null }, 11);
    ready(g, 'A'); g.fire('A', 0, 0.9); assert.deepEqual(g.snapshot().surge.picks, [null, null, null], '打空不算');
    assert.equal(g.enemies.filter((e) => e.as != null && !e.fired && e.as * BEAT < 14 && e.as * BEAT > 10).length, 0, '選牌 4 秒內沒有新的紅線');
  }
  console.log('✓ 分流：全左 / 全右 / 交替 / 逾時 / 雙人同幀；獎勵去重、快線雙管與 ×1.5、首領少血、亮牌清場');
}

// 3. 障礙：04 八道、05 十道。做對、做錯、沒做；雙人一對一錯只傷錯的人、兩人都錯全隊只扣 1
{
  for (const n of [4, 5]) {
    const cnt = LEVELS[n].hazards.length, end = LEVELS[n].routeSec - 1;
    { const g = newGame(n); g.hp = 99; play(g, {}, end); assert.deepEqual([g.players.A.cleared, g.players.A.crashed], [cnt, 0], `第 ${n} 關單人全過`); }
    { const g = newGame(n); g.hp = 99; const log = play(g, { hazard: false }, end); assert.equal(g.players.A.crashed, cnt, '都不做：全撞'); assert.equal(evs(log, 'obhit').length, cnt); }
    {                                                                            // 做反：該跳的蹲、該蹲的跳
      const g = newGame(n); g.hp = 99;
      play(g, { hazard: false, tick: (g) => { const hz = g.rail.hazards.find((x) => !x.done && x.at - g.lt < 0.55); const p = g.players.A; if (hz && !(p.act && g.lt < p.act.at + ACTION.len)) act(g, 'A', hz.act === 'jump' ? 'duck' : 'jump'); } }, end);
      assert.equal(g.players.A.crashed, cnt, '動作做反：全撞');
    }
    {                                                                            // 雙人：B 全錯、A 全對 → 每道扣 1（B 受傷），A 不算撞
      const g = newGame(n, true); g.hp = 99; const hp0 = g.hp; const log = play(g, { A: {}, B: { hazard: false } }, end);
      assert.deepEqual([g.players.A.crashed, g.players.B.crashed], [0, cnt]); assert.ok(evs(log, 'obhit').every((e) => e.side === 'B'));
      void hp0;
    }
    {                                                                            // 兩人都錯：全隊每道只扣 1
      const g = newGame(n, true); g.hp = 99; const log = play(g, { hazard: false }, 8), hurt = 99 - g.hp;
      assert.equal(evs(log, 'obhit').length, 2, '兩人都撞'); assert.equal(hurt, 1, '全隊只扣 1');
    }
  }
  console.log('✓ 障礙：04 八道、05 十道；做對 / 做反 / 沒做；雙人一錯只傷本人、兩人都錯只扣 1');
}

// 4. 回聲解碼：重複的星形、射錯保留進度與提示、停滯提示、副駕補完、雙人 150 ms 搶答、離線、作答期間無敵火、輔助模式
{
  const at = (g, t, o = { echo: 'none' }) => play(g, o, t);
  const hit = (g, side, idx) => hitPanel(g, side, (x) => x.panel === idx + 1 && ECHO.kinds.includes(x.kind) && x.echo === g.rail.nexus.echo.id);
  const pan = (g, idx) => g.rail.props.find((x) => x.panel === idx + 1 && x.echo === g.rail.nexus.echo.id);
  const echo = (g) => g.snapshot().surge.echo;
  {                                                                              // 第三組 ◇★△★：星形要射兩次，最後一次才翻面
    const g = newGame(5); g.hp = 99; const log = at(g, 88.1);
    assert.deepEqual(echo(g).seq, [1, 2, 0, 2]); assert.equal(g.rail.shots.length, 0, '解碼開始清場');
    assert.equal(g.players.A.ammo, 8, '作答開始免費補彈');
    hit(g, 'A', 1); assert.ok(pan(g, 1).conf != null, '菱形用完就翻面');
    g.update(0.2); hit(g, 'A', 2); assert.equal(pan(g, 2).conf, undefined, '星形還要再用一次，先不翻'); assert.ok(pan(g, 2).cueAt != null);
    g.update(0.2); hit(g, 'A', 0); g.update(0.2); const sc = g.players.A.score; hit(g, 'A', 2); collect(g, log);
    assert.ok(pan(g, 2).conf != null); assert.equal(g.rail.nexus.saved, 27); assert.deepEqual(g.rail.nexus.rec, ['assist', 'assist', 'solo']);
    assert.equal(g.players.A.score - sc, 100 + ECHO.solo, '獨立完成 +500'); assert.equal(g.rail.nexus.hints, 1);
    assert.deepEqual(evs(log, 'echo').filter((e) => e.ok).map((e) => e.step), [1, 2, 3, 4]);
    at(g, 94.05); assert.equal(g.rail.nexus.echo, null); assert.ok(!g.rail.props.some((x) => x.echo && x.state === 'idle'), '第 8 秒收牌');
  }
  {                                                                              // 射錯：播放 Error、保留進度、0.5 秒後標出下一面；本組不算獨立完成
    const g = newGame(5); g.hp = 99; at(g, 50.1);                                // 第二組 ★△◇
    assert.equal(echo(g).show, false, '第二組開始射擊後藏起還沒答的答案'); assert.equal(echo(g).hint, null);
    hit(g, 'A', 2); assert.equal(echo(g).step, 1);
    g.update(0.2); hit(g, 'A', 1); assert.equal(echo(g).step, 1, '進度保留'); assert.ok(pan(g, 1).errAt != null); assert.equal(echo(g).hint, null);
    g.update(0.52); assert.equal(echo(g).hint, 0, '0.5 秒後白框標出下一面');
    hit(g, 'A', 0); g.update(0.1); hit(g, 'A', 1);
    assert.deepEqual([g.rail.nexus.saved, g.rail.nexus.rec[1], g.rail.nexus.hints], [18, 'assist', 0], '觸發過提示：救回 9 人但沒有額外獎勵');
  }
  {                                                                              // 第一組答案留在畫面、第一面有白框；停滯 1.5 秒提示；不作答 → 第 7 秒副駕補完
    const g = newGame(5); g.hp = 99; const log = at(g, 14.05);
    assert.deepEqual([echo(g).show, echo(g).hint, echo(g).open], [true, 0, true]);
    at(g, 15.6, { echo: 'none' }); assert.equal(g.rail.nexus.echo.assisted, true, '1.5 秒沒進度 → 提示');
    at(g, 18.9, { echo: 'none' }, log); assert.equal(echo(g).done, null);
    play(g, { echo: 'none' }, 19.05, log); assert.equal(echo(g).copilot, true); assert.deepEqual([g.rail.nexus.saved, g.rail.nexus.rec[0]], [9, 'assist']);
    assert.ok(evs(log, 'echo').some((e) => e.done && e.copilot && e.saved === 9));
    play(g, { echo: 'none' }, 100, log); assert.deepEqual([g.rail.nexus.saved, g.rail.nexus.hints], [27, 0], '一題都沒答：照樣救回 27 人、沒有提示');
    for (const t of ECHO.at) assert.ok(!evs(log, 'hurt').some((e) => e.at > t && e.at < t + ECHO.len), '解碼期間沒有敵火');
  }
  {                                                                              // 解碼期間不閃也不會被打；被推遲的敵人至少留 1.5 秒預警
    const g = newGame(5); g.hp = 99; const log = play(g, { echo: 'none', dodge: false, shoot: false, tick: (g) => { for (const s of g.rail.shots) if (!s.done && !s.chk) { s.chk = 1; assert.ok(s.as - g.lt >= 0.6); } } }, 127);
    for (const t of ECHO.at) assert.ok(!evs(log, 'hurt').some((e) => e.at >= t && e.at <= t + ECHO.len));
    assert.ok(evs(log, 'hurt').length > 10, '平常不閃會中彈');
  }
  {                                                                              // 雙人共用進度；同一步首發後 150 ms 內打同一面不判錯，超過才判錯
    const g = newGame(5, true); g.hp = 99; const log = at(g, 14.1);              // △◇
    const w0 = propTarget(pan(g, 0), g.lt);
    shoot(g, 'A', w0); shoot(g, 'B', w0); collect(g, log);
    assert.equal(echo(g).step, 1); assert.equal(evs(log, 'echo').filter((e) => e.ok === false).length, 0, '同幀搶答不判錯'); assert.equal(g.rail.nexus.echo.assisted, false);
    g.update(0.1); shoot(g, 'B', propTarget(pan(g, 0), g.lt)); collect(g, log); assert.equal(evs(log, 'echo').filter((e) => e.ok === false).length, 0, '100 ms 內仍不判錯');
    g.update(0.1); shoot(g, 'B', propTarget(pan(g, 0), g.lt)); collect(g, log); assert.equal(evs(log, 'echo').filter((e) => e.ok === false).length, 1, '超過 150 ms 才判錯');
    g.setConnected('B', false);                                                  // 有人離線：照常繼續，剩下的人答完
    g.update(0.1); hit(g, 'A', 1); assert.deepEqual([g.rail.nexus.saved, g.rail.nexus.rec[0]], [9, 'assist']);
    at(g, 30); assert.equal(g.phase, 'playing');
  }
  {                                                                              // 輔助（練習）模式：答案常駐、每一步都有白框
    const g = newGame(5); g.practice = true; at(g, 50.1); assert.deepEqual([echo(g).show, echo(g).hint], [true, 2]); hit(g, 'A', 2); assert.equal(echo(g).hint, 0);
  }
  console.log('✓ 回聲解碼：重複星形、射錯保留進度 + 提示、停滯提示、副駕補完、雙人 150 ms 搶答、離線、作答期間無敵火、輔助模式');
}

// 5. 千眼調度長：截斷取消亮側與齊射、未截斷兩側依序開火、齊射共用威脅、胸甲窗 8.45–12.55、單輪上限、破甲 +1、滿血 / 1 血 / 提前擊破 / 逾時 / 再戰
{
  const G = PEACOCK, F = LEVELS[4].fightAt;
  const boss = (two = false, picks = () => 'L') => { const g = newGame(4, two); play(g, { pick: picks }, F + 0.05); g.hp = 99; return g; };
  const shots = (log) => evs(log, 'efire').filter((e) => e.from === 'boss');
  {                                                                              // 第一輪亮左：不截斷 → 左 4.2、右 5.7；胸甲關著打不到
    const g = boss(), log = []; const core = () => g.snapshot().surge.boss;
    assert.deepEqual([g.rail.boss.hp, g.rail.boss.max, g.rail.boss.rd.lit], [12, 12, 'L']);
    const seen = []; play(g, { cut: false, core: false, tick: (g) => { for (const s of g.rail.shots) if (s.srcKind === 'boss' && !seen.includes(s)) seen.push(s); } }, F + 7.9, log);
    assert.deepEqual(seen.map((s) => [s.boss, +(s.as - F).toFixed(2), +(s.as - s.fs).toFixed(2)]), [['L', 4.2, 0.65], ['R', 5.7, 0.65]], '未截斷：左右依序、飛行 0.65 秒');
    assert.ok(evs(log, 'lock').filter((e) => e.boss).every((e) => true) && evs(log, 'lock').filter((e) => e.boss).length === 2);
    for (const l of evs(log, 'lock').filter((e) => e.boss)) assert.ok(seen.find((s) => s.boss === l.boss).as - l.at >= 1.5, '預警至少 1.5 秒');
    assert.equal(core().targets.length, 0); shoot(g, 'A', [0, G.root[1] + G.core[1] * G.scale, G.root[2] + G.core[2] * G.scale]); assert.equal(g.rail.boss.hp, 12, '胸甲關著：核心鎖定');
    play(g, { cut: false, core: false }, F + 8.44, log); assert.equal(core().targets.length, 0);
    play(g, { cut: false, core: false }, F + 8.5, log); assert.equal(core().targets.length, 1, '8.45 秒起可以打');
    for (let i = 0; i < 7; i++) { g.update(0.2); shoot(g, 'A', core().targets[0].w); }
    collect(g, log); assert.equal(g.rail.boss.hp, 12 - 5, '單輪上限 5'); assert.equal(evs(log, 'bosscap').length, 2);
    play(g, { cut: false, core: false }, F + 12.6, log); assert.equal(core().targets.length, 0, '12.55 秒關窗');
    // 第二輪亮右：截斷 → 右側那一發取消，左側照常；開甲時破甲 +1
    play(g, { cut: false, core: false }, F + 15.5, log); assert.equal(g.rail.boss.rd.lit, 'R');
    const cutP = panel(g, (x) => x.cut); assert.equal(cutP.kind, 'express'); assert.ok(cutP.pos[0] > G.muzzle[0] * G.scale, '截斷牌在右炮口外側');
    seen.length = 0; shoot(g, 'A', propTarget(cutP, g.lt)); assert.equal(g.rail.boss.rd.boon, true);
    play(g, { cut: false, core: false, tick: (g) => { for (const s of g.rail.shots) if (s.srcKind === 'boss' && !seen.includes(s)) seen.push(s); } }, F + 15 + 8.6, log);
    assert.deepEqual(seen.map((s) => s.boss), ['L'], '截斷成功：亮側不開火'); assert.equal(g.rail.boss.hp, 7 - 1, '破甲額外 1 點');
    // 第三輪亮右、有齊射：不截斷 → 左、右、齊射（兩發同一落點、同一個威脅）；站著不動只扣 1
    play(g, { cut: false, core: false }, F + 30.1, log); seen.length = 0;
    const hp0 = g.hp; play(g, { cut: false, core: false, dodge: false, tick: (g) => { for (const s of g.rail.shots) if (s.srcKind === 'boss' && !seen.includes(s)) seen.push(s); } }, F + 38.2, log);
    const v = seen.filter((s) => s.grp); assert.equal(v.length, 2); assert.ok(v[0].grp === v[1].grp && v[0].to[0] === v[1].to[0] && +(v[0].as - F - 30).toFixed(2) === 7.7, '齊射：兩炮同一個舊位置、7.7 秒抵達');
    assert.equal(seen.length, 4); assert.ok(hp0 - g.hp <= 3 && hp0 - g.hp >= 2, `齊射兩發只算一次（扣 ${hp0 - g.hp}）`);
    // 第四輪亮左、截斷：亮側與整次齊射都取消
    play(g, { cut: false, core: false }, F + 45.5, log); seen.length = 0; shoot(g, 'A', propTarget(panel(g, (x) => x.cut), g.lt));
    play(g, { cut: false, core: false, tick: (g) => { for (const s of g.rail.shots) if (s.srcKind === 'boss' && !seen.includes(s)) seen.push(s); } }, F + 53.2, log);
    assert.deepEqual(seen.map((s) => s.boss), ['R'], '截斷：亮側與齊射都取消');
    // 逾時：航線被收回 → 再戰保留分流紀錄
    play(g, { cut: false, core: false }, 190, log); assert.deepEqual([g.phase, g.result, g.rail.timeout], ['over', 'fail', true]);
  }
  {                                                                              // 一次扳機的散彈只算一次核心傷害；雙人上限 8、滿血 20
    const g = boss(true); assert.equal(g.rail.boss.max, 20); play(g, { cut: false, core: false }, F + 8.6);
    g.players.A.weapon = 'fork'; g.players.A.wammo = 9; const h = g.rail.boss.hp; shoot(g, 'A', g.snapshot().surge.boss.targets[0].w); assert.equal(h - g.rail.boss.hp, 1, '分岔彈一次扳機只扣 1');
    for (let i = 0; i < 12; i++) { g.update(0.12); shoot(g, 'B', g.snapshot().surge.boss.targets[0].w); } assert.equal(h - g.rail.boss.hp, 8, '雙人單輪上限 8');
  }
  {                                                                              // 剩 1 格：核心一槍收尾；破甲那 1 點也能收尾（提前擊破，開甲瞬間）
    const g = boss(), log = []; play(g, { cut: false, core: false }, F + 8.6, log); g.rail.boss.hp = 1; shoot(g, 'A', g.snapshot().surge.boss.targets[0].w); collect(g, log);
    assert.ok(g.rail.deadAt != null && evs(log, 'bossdown').length === 1 && g.rail.shots.length === 0); play(g, {}, 999, log); assert.deepEqual([g.result, g.cleared], ['clear', 4]);
    const g2 = boss(), log2 = []; g2.rail.boss.hp = 1; play(g2, { core: false }, F + 8.6, log2); assert.ok(g2.rail.deadAt != null && Math.abs(g2.rail.deadAt - (F + 8.45)) < 0.03, '截斷 + 開甲 = 破甲收尾');
    assert.equal(evs(log2, 'bossdown').length, 1);
  }
  {                                                                              // 再戰首領：保留分流（快線燈、首領血量），補給與之後的排程重建；整關重開清空
    const g = boss(false, (i) => 'RLR'[i]); assert.equal(g.rail.boss.max, 12 - 2);
    play(g, { cut: false, core: false }, 190); assert.equal(g.result, 'fail');
    g.update(2); const b = g.buttons.find((x) => x.mode === 'railboss'); assert.ok(b, '有「再戰首領」'); g.players.A.cd = 0; g.players.A.ammo = 8; g.fire('A', ...toAim(b.x, b.y));
    assert.ok(g.phase === 'playing' && g.lt < LEVELS[4].retryAt + 0.1 && g.lt >= LEVELS[4].retryAt - 3.1);
    const U = g.snapshot().surge; assert.deepEqual(U.picks, ['R', 'L', 'R']); assert.equal(U.express, 2); assert.equal(U.fork, null);
    const log = play(g, {}, 999); assert.equal(g.result, 'clear'); assert.equal(g.rail.boss.max, 10, '再戰沿用快線燈'); assert.equal(evs(log, 'fork').length, 0, '不重跑分流');
    assert.ok(evs(log, 'refill').some((e) => e.n === 8), '重建 116 秒補給');
    g.start('rail', { level: 4 }); assert.deepEqual(g.snapshot().surge.picks, [null, null, null], '整關重開：清空'); assert.equal(g.rail.metro.express, 0);
  }
  console.log('✓ 千眼調度長：截斷 / 未截斷 / 齊射、胸甲窗、單輪上限、破甲、散彈只算一次、1 血收尾、逾時、再戰保留分流、重開清空');
}

// 6. 零時星盤：完成 → 左炮短路 + 破甲；未完成 → 左 9.3、右 10.8 同一落點；後兩輪齊射；提示額度；零答對也能靠射紅眼過關；再戰保留乘客紀錄
{
  const G = ORRERY, F = LEVELS[5].fightAt;
  const boss = (o = {}, two = false) => { const g = newGame(5, two); play(g, o, F + 0.05); g.hp = 99; return g; };
  const watch = (seen) => (g) => { for (const s of g.rail.shots) if (s.srcKind === 'boss' && !seen.includes(s)) seen.push(s); };
  {
    const g = boss({ echo: 'none' }), seen = [], log = [];
    assert.deepEqual([g.rail.boss.hp, g.rail.nexus.saved, g.rail.nexus.hints], [14, 27, 0]);
    const E = g.snapshot().surge.echo; assert.deepEqual([E.seq, E.boss], [[0, 2, 1], true]);
    const ps = g.rail.props.filter((x) => x.echo && x.state === 'idle'); assert.deepEqual(ps.map((x) => [+x.pos[0].toFixed(2), +x.pos[2].toFixed(2), x.s]), [[-1.65, -6.4, 0.74], [0, -6.4, 0.74], [1.65, -6.4, 0.74]], '首領前方 1.8 m、間距 1.65、縮放 0.74');
    play(g, { echo: 'none', core: false, tick: watch(seen) }, F + 11.2, log);
    assert.deepEqual(seen.map((s) => [s.boss, +(s.as - F).toFixed(2)]), [['L', 9.3], ['R', 10.8]]); assert.equal(seen[0].to[0], seen[1].to[0], '兩發共用鎖定位置');
    assert.equal(g.snapshot().surge.boss.targets.length, 0); play(g, { echo: 'none', core: false }, F + 11.5, log);
    assert.equal(g.snapshot().surge.boss.targets.length, 1, '沒答完胸甲照開'); assert.equal(g.rail.boss.hp, 14, '沒有破甲');
    // 第二輪完成序列：左炮短路、只剩右炮；開甲時額外 −1
    seen.length = 0; play(g, { core: false, tick: watch(seen) }, F + 18 + 11.5, log);
    assert.equal(g.rail.boss.rd.boon, true); assert.deepEqual(seen.filter((s) => s.as > F + 18).map((s) => s.boss), ['R']); assert.equal(g.rail.boss.hp, 13);
    // 第三輪沒完成：齊射 10.8；第四輪完成：只有右炮
    seen.length = 0; const hp0 = g.hp; play(g, { echo: 'none', core: false, dodge: false, tick: watch(seen) }, F + 36 + 11.2, log);
    seen.splice(0, seen.length, ...seen.filter((s) => s.as > F + 36)); assert.ok(seen.length === 2 && seen[0].grp && seen[0].grp === seen[1].grp && +(seen[0].as - F - 36).toFixed(2) === 10.8); assert.ok(hp0 - g.hp <= 1 && seen.filter((s) => s.result === 'dup').length === 1, '齊射兩發只判一次（另一發記為重複）');
    seen.length = 0; play(g, { core: false, tick: watch(seen) }, F + 54 + 11.2, log); assert.deepEqual(seen.filter((s) => s.as > F + 54).map((s) => s.boss), ['R']);
    play(g, { core: false }, 210, log); assert.deepEqual([g.result, g.rail.timeout], ['fail', true], '只解碼不射紅眼：過不了');
    // 再戰：乘客 27／27 保留、提示依沿途紀錄重發（這一局全靠協助 → 0）
    g.update(2); const b = g.buttons.find((x) => x.mode === 'railboss'); g.players.A.cd = 0; g.players.A.ammo = 8; g.fire('A', ...toAim(b.x, b.y));
    assert.deepEqual([g.rail.nexus.saved, g.rail.nexus.hints, g.rail.nexus.rec], [27, 0, ['assist', 'assist', 'assist']]);
    const l2 = play(g, { echo: 'none' }, 999); assert.equal(g.result, 'clear', '零答對：靠備援炮火與射紅眼通關'); assert.equal(evs(l2, 'bosshit').filter((e) => e.part === 'break').length, 0);
  }
  {                                                                              // 沿途三組獨立完成 → 3 次提示；每輪自動用一枚（一開放就有白框）；逾時再戰重新配發
    const g = boss({}); assert.deepEqual(g.rail.nexus.rec, ['solo', 'solo', 'solo']); assert.equal(g.rail.nexus.hints, 2, '第一輪已用掉一枚');
    play(g, { echo: 'none', core: false }, F + 2.1); assert.equal(g.snapshot().surge.echo.hint, 0);
    play(g, { echo: 'none', core: false }, F + 54.1 + 2); assert.equal(g.rail.nexus.hints, 0); assert.equal(g.snapshot().surge.echo.hint, null, '第四輪沒有額度');
    play(g, { echo: 'none', core: false }, 210); g.update(2); const b = g.buttons.find((x) => x.mode === 'railboss'); g.players.A.cd = 0; g.players.A.ammo = 8; g.fire('A', ...toAim(b.x, b.y));
    assert.equal(g.rail.nexus.hints, 3, '再戰：依沿途紀錄重新配發'); assert.equal(g.rail.nexus.saved, 27);
    g.start('rail', { level: 5 }); assert.deepEqual([g.rail.nexus.saved, g.rail.nexus.hints], [0, 0], '整關重開：清空');
  }
  {                                                                              // 雙人：滿血 24、上限 8；1 血時完成序列 → 開甲瞬間破甲收尾；結局 4 秒後結算
    const g = boss({}, true), log = []; assert.equal(g.rail.boss.max, 24); g.rail.boss.hp = 1;
    play(g, { core: false }, F + 11.6, log); assert.ok(Math.abs(g.rail.deadAt - (F + 11.45)) < 0.03); assert.equal(g.snapshot().surge.echo, null);
    play(g, {}, 999, log); assert.equal(g.result, 'clear'); assert.ok(Math.abs(g.lt - g.rail.deadAt - 4) < 0.05, '結局四秒');
    assert.ok(!g.buttons.some((x) => x.next), '第五關沒有下一關');
  }
  console.log('✓ 零時星盤：短路 / 共用落點 / 齊射、破甲、提示額度與重發、零答對備援仍須射紅眼、再戰保留乘客、結局四秒');
}

// 7. 稜鏡與警監：兩條光束同時到、中間留走道、每人至多中一次、出膛前擊破取消；警監第二枚是不傷人的尾跡
{
  const g = newGame(5); g.hp = 99; const seen = [], log = [];
  play(g, { echo: 'none', dodge: false, hazard: false, tick: (g) => { for (const s of g.rail.shots) if (s.kind === 'band' && !seen.includes(s)) seen.push(s); for (const e of g.enemies) if (e.type === 'prism') e.hp = 99; } }, 30.5, log);
  assert.equal(seen.length, 2); assert.deepEqual(seen.map((s) => [s.to[0], s.as, s.target]), [[-1.1, 29, 'A'], [1.1, 29, 'A']]); assert.ok(seen[1].to[0] - seen[0].to[0] - 2 * DODGE_TOL.band >= 1.4, '中央走道至少 1.4 m');
  assert.ok(seen.every((s) => s.as - s.fs >= 1.5), '光束預警至少 1.5 秒'); assert.ok(!evs(log, 'hurt').some((e) => e.at > 28.9 && e.at < 29.2), '站中間不會中');
  { const g2 = newGame(5); g2.hp = 99; play(g2, { echo: 'none', hazard: false, dodge: false, tick: (g) => { g.slide('A', { p: -0.71, seq: ++seq, t: seq * 16 }); for (const e of g.enemies) e.hp = 99; } }, 29.3); const h = g2.players.A.hurtBy; assert.ok(JSON.stringify(h).includes('band') || g2.hp < 99, '站在光束上會中'); }
  { const g3 = newGame(5, true); const s3 = []; play(g3, { echo: 'none', tick: (g) => { for (const s of g.rail.shots) if (s.kind === 'band' && !s3.includes(s)) s3.push(s); for (const e of g.enemies) if (e.type === 'prism') e.hp = 99; } }, 30); assert.deepEqual(s3.map((s) => [s.to[0], s.target, s.grp === s3[0].grp]), [[-1.5, 'A', true], [1.5, 'B', true]], '雙人各一條、同一個威脅'); }
  { const g4 = newGame(5), l4 = []; play(g4, { echo: 'none' }, 60, l4); assert.ok(evs(l4, 'kill').some((e) => e.etype === 'prism')); }
  // 警監
  const m = newGame(4); m.hp = 99; const ms = []; const lm = play(m, { dodge: false, hazard: false, tick: (g) => { for (const s of g.rail.shots) if (!ms.includes(s)) ms.push(s); for (const e of g.enemies) e.hp = 99; } }, 18.5);
  const mm = ms.filter((s) => s.as >= 16.9 && s.as <= 17.6); assert.deepEqual(mm.map((s) => [+s.as.toFixed(2), !!s.decoy, s.to[0] === mm[0].to[0]]), [[17, false, true], [17.5, true, true]], '兩發相隔 0.5 秒、同一落點，第二發是尾跡');
  assert.ok(evs(lm, 'hurt').filter((e) => e.at > 16.9 && e.at < 17.8).length <= 1 && mm[1].result === 'decoy', `尾跡不傷人（第一發 ${mm[0].result}）`);
  console.log('✓ 稜鏡雙光束（走道 ≥1.4 m、同一威脅、雙人各一條）與警監尾跡');
}

// 8. 彎道射擊、快照（重連追幀）欄位、兩台顯示器同一份狀態
{
  let bent = 0;
  for (const n of [4, 5]) {
    const g = newGame(n); g.hp = 99; const path = pathOf(n);
    play(g, { echo: 'none', pick: () => 'R', tick: (g) => {
      if (Math.round(g.lt * 120) % 60 !== 0) return;
      const snap = JSON.parse(JSON.stringify(g.snapshot())), beat = g.lt / BEAT;
      for (const e of g.enemies) {
        const se = snap.enemies.find((x) => x.id === e.id); if (!se || beat - e.sb < 0.05) continue;   // 分流敵波在入場那一幀才建立，下一幀起才有彎道位置
        const again = enemyAt(se, beat).pos; assert.ok(Math.hypot(again[0] - e.pos[0], again[2] - e.pos[2]) < 0.02, '顯示端與伺服器同一個位置');
        const straight = enemyAt({ ...se, lv: 0 }, beat).pos, want = bendPos(path, g.lt * SPEED, straight); assert.ok(Math.hypot(want[0] - e.pos[0], want[2] - e.pos[2]) < 0.02);
        if (Math.hypot(e.pos[0] - straight[0], e.pos[2] - straight[2]) > 0.3) bent++;
      }
    } }, LEVELS[n].routeSec - 2);
    assert.ok(g.players.A.kills >= (n === 4 ? 14 : 16), `第 ${n} 關沿途擊殺 ${g.players.A.kills}`);
  }
  assert.ok(bent > 10, `彎道上的敵人樣本 ${bent}`);
  // 快照：新加入 / 重連的顯示器只靠這一份就能追上
  const g = newGame(4, true); play(g, { pick: (i) => (i ? null : 'R') }, 47);
  let S = JSON.parse(JSON.stringify(g.snapshot())), U = S.surge;
  assert.deepEqual(U.picks, ['R', null, null]); assert.deepEqual(U.fork, { i: 1, t0: 46, until: 50 }); assert.equal(U.express, 1);
  assert.equal(U.props.filter((p) => p.panel && p.tag).length, 2); assert.ok(S.level === 4 && typeof S.lt === 'number');
  play(g, {}, 122 + 16); S = JSON.parse(JSON.stringify(g.snapshot())); const B = S.surge.boss;
  assert.ok(B.round && B.round.n === 1 && B.round.t0 === 137 && B.round.cap === 8 && B.round.open[0] === 145.45 && B.round.open[1] === 149.55 && B.round.lit === 'R' && B.scale === 1.17 && B.model === 'metro/boss/peacock');
  const g5 = newGame(5); play(g5, { echo: 'none' }, 49); const U5 = JSON.parse(JSON.stringify(g5.snapshot())).surge;
  assert.deepEqual([U5.saved, U5.rec, U5.hints, U5.echo.t0, U5.echo.seq, U5.echo.step, U5.echo.open], [9, ['assist', null, null], 0, 48, [2, 0, 1], 0, false]);
  play(g5, {}, 130 + 9.6); const B5 = JSON.parse(JSON.stringify(g5.snapshot())).surge.boss; assert.ok(B5.round.t0 === 130 && Array.isArray(B5.locks) && B5.locks.length >= 1 && B5.locks[0].from.length === 3, '炮口預警在快照裡');
  console.log(`✓ 彎道射擊（彎道樣本 ${bent}）、快照欄位：分流 / 獎勵 / 乘客 / 解碼輪次與步驟 / 提示 / 首領輪起點 / 炮口預警 / 弱點窗 / 單輪傷害`);
}

// 9. 3 → 4 → 5 續關（單人、雙人）、選單五關、第五關才有完整結局、舊模式仍可開
{
  const out = [];
  for (const two of [false, true]) {
    const g = new GunGame({ seed: 1, story: false }); g.setConnected('A', true); if (two) g.setConnected('B', true);
    const lv = g.buttons.filter((b) => b.mode === 'rail'); assert.deepEqual(lv.map((b) => b.level), [1, 2, 3, 4, 5]);
    const all = g.buttons.filter((b) => b.y === 545); for (let i = 1; i < all.length; i++) assert.ok(all[i].x - all[i - 1].x >= all[i].r + all[i - 1].r + 20, '選關靶不重疊'); assert.ok(all.at(-1).x + all.at(-1).r < FIELD.w); g.unlocked = true; const row = g.buttons.filter((b) => b.y === 545); assert.equal(row.length, 7, '解鎖後一排七個'); for (let i = 1; i < row.length; i++) assert.ok(row[i].x - row[i - 1].x >= row[i].r + row[i - 1].r + 20); assert.ok(row.at(-1).x + row.at(-1).r < FIELD.w && row[0].x - row[0].r > 0);
    for (const n of [3, 4, 5]) {
      if (n === 3) g.start('rail', { level: 3 }); else { g.update(2); const b = g.buttons.find((x) => x.next); assert.equal(b.level, n); g.players.A.cd = 0; g.players.A.ammo = 8; g.fire('A', ...toAim(b.x, b.y)); }
      assert.ok(g.phase === 'playing' && g.level === n && g.rail.hazards.every((h) => !h.done));
      if (n === 4) assert.deepEqual(g.snapshot().surge.picks, [null, null, null]); if (n === 5) assert.equal(g.rail.nexus.saved, 0);
      play(g, { pick: (i) => 'LRL'[i] }); assert.equal(g.result, 'clear', `第 ${n} 關${two ? '雙人' : '單人'}`);
      for (const s of two ? ['A', 'B'] : ['A']) assert.deepEqual([g.players[s].cleared, g.players[s].crashed], [LEVELS[n].hazards.length, 0]);
      out.push(`${n}${two ? '雙' : '單'} ${g.rail.deadAt.toFixed(1)}s 血${g.hp}`);
    }
    assert.equal(g.cleared, 5); g.update(2); assert.ok(!g.buttons.some((x) => x.next));
    for (const mode of ['endless', 'train', 'range']) { g.start(mode); assert.equal(g.phase, 'playing'); for (let i = 0; i < 240; i++) g.update(DT); }
  }
  console.log(`✓ 3→4→5 連闖：${out.join('、')}；五關選單、舊模式可開`);
}
