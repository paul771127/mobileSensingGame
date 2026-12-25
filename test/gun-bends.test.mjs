// 《手機神槍手》末班車：彎道路徑、三關區域接縫、跨彎射擊、跳蹲障礙（單 / 雙人）、上下手勢偵測
// 執行：node test/gun-bends.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GunGame, MAX_HP } from '../server/gun.js';
import { BEAT, FIELD, SPEED, RAIL_TYPES, worldToScreen, screenRay, weakWorld, hitEnemy, enemyAt, propTarget, propAt, bastionOpen, shotAt, GROUND, DODGE_TOL } from '../public/gun/rail-shared.js';
import { LEVELS, pathOf, ACTION, HAZARD, PUNCH } from '../public/gun/rail-levels.js';
import { buildPath, poseAt, toCar, onTrack, bendPos, SEG, TURN } from '../public/gun/rail-path.js';
import { createLiftDetector, createSlideEstimator, LIFT } from '../public/gun/slide-motion.js';

const DT = 1 / 120;
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const toAim = (x, y) => [x / (FIELD.w / 2) - 1, y / (FIELD.h / 2) - 1];
const aimAtWorld = (p) => { const s = worldToScreen(p); return toAim(s.x, s.y); };
let seq = 0;
const newGame = (level, two = false, opt = {}) => { const g = new GunGame({ seed: 1, story: false }); g.setConnected('A', true); if (two) g.setConnected('B', true); g.start(opt.mode || 'rail', { level, ...opt }); return g; };
const run = (g, until, log) => { const ids = (log && (log.ids ||= new Set())); while (g.phase === 'playing' && g.lt < until - 1e-9) { g.update(DT); if (log) for (const e of g.events) if (!ids.has(e.id)) { ids.add(e.id); log.push(e); } } };
const evs = (log, k) => log.filter((e) => e.k === k);
const act = (g, side, k, extra) => g.act(side, { k, seq: ++seq, t: seq * 16, ...extra });
const shoot = (g, side, w) => { const p = g.players[side]; p.cd = 0; if (p.weapon === 'pulse' && p.ammo === 0) { g.reload(side, 'up'); g.reload(side, 'done'); } return g.fire(side, ...aimAtWorld(w)); };

// 1. 路徑：12 m 接縫位置與切線連續、端點等於模型的 Exit、每組彎道結束朝向回正、任意里程重新定位
{
  const one = buildPath((i) => 'SRL'[i] || 'S', 6);
  assert.deepEqual([one.segs[1].x, one.segs[1].z, one.segs[1].h], [0, -12, 0], '直段出口 (0,0,−12)');
  const ex = one.segs[2];                                                        // 右彎出口
  assert.ok(near(ex.x, 1.562, 5e-4) && near(ex.z, -12 - 11.863, 5e-4) && near(ex.h, TURN), '右彎端點 (1.562, −11.863)、轉 15°');
  const lp = buildPath((i) => (i === 0 ? 'L' : 'S'), 2).segs[1]; assert.ok(near(lp.x, -1.562, 5e-4) && near(lp.h, -TURN), '左彎鏡射');
  for (const n of [1, 2, 3]) {
    const path = pathOf(n), L = LEVELS[n];
    for (let i = 1; i < path.count; i++) {                                       // 每個接縫：上一段尾端 = 下一段入口（位置與朝向）
      const a = poseAt(path, i * SEG - 1e-7), b = poseAt(path, i * SEG + 1e-7);
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 1e-6 && Math.abs(a.h - b.h) < 1e-6, `第 ${n} 關第 ${i} 段接縫連續`);
    }
    let len = 0, prev = poseAt(path, 0);
    for (let j = 1; j <= 12000; j++) { const q = poseAt(path, j * 0.05); len += Math.hypot(q.x - prev.x, q.z - prev.z); prev = q; }
    assert.ok(Math.abs(len - 600) < 0.01, '里程沿中心線累計（車速 6 m/s、每段 2 秒）');
    // 每一組覆寫都成對：結束時朝向回到 0，但世界位置有側移
    const kinds = [...L.over.keys()].sort((a, b) => a - b);
    for (const i of kinds) if (!L.over.has(i + 1)) assert.ok(Math.abs(path.segs[i + 1].h) < 1e-9 || L.over.has(i + 2) === false && Math.abs(path.segs[i + 1].h) < 0.53, '彎道段落');
    for (let i = 0; i < path.count; i++) if (!L.over.has(i)) assert.ok(Math.abs(path.segs[i].h) < 1e-9, `第 ${n} 關原有直段 ${i} 朝向為 0`);
    assert.ok(Math.max(...path.segs.map((s) => Math.abs(s.x))) > 5, '轉彎後留下側向位移（不把 X 設回 0）');
    // 首領戰與進站都在直道上
    for (let i = Math.floor(L.retryAt / 2); i < path.count; i++) assert.equal(L.turnOf(i), 'S', '首領與進站用直道');
    // 任意時間重新定位：姿態只由里程決定，不累加
    for (const s of [0, 13.37, 77.7, 250.123, 480]) { const q = toCar(path, s, poseAt(path, s)); assert.ok(Math.abs(q.x) < 1e-9 && Math.abs(q.z) < 1e-9 && Math.abs(q.yaw) < 1e-12); }
    // 素材：表上每一段與每個障礙的 GLB 都在
    for (const f of L.bendFiles) assert.ok(fs.existsSync(`public/assets/gun/market3d/${f}.glb`), `${f}.glb 存在`);
    for (const i of kinds) assert.ok(/^bends\/stage\/[a-z]+-(straight|left|right)$/.test(L.segAsset(L.segmentKind(i))), '覆寫段用 bends/stage/');
    assert.equal(L.segAsset(L.segmentKind(4, 3)) === L.segAsset(L.segmentKind(4)), false, '進站段優先於覆寫');
  }
  // 直道：車體座標就是 (x, −d)
  const st = onTrack(pathOf(3), 60 * SEG, 7, 1.2); assert.ok(near(st.x, 1.2) && near(st.z, -7) && near(st.yaw, 0));
  assert.deepEqual(LEVELS[1].segmentKind(2), 'shrine-straight'); assert.deepEqual([3, 4, 6, 7].map((i) => LEVELS[1].turnOf(i)), ['R', 'R', 'S', 'L']);
  assert.equal(LEVELS[2].areaAt(6), 'cape'); assert.equal(LEVELS[1].areaAt(30), null, '沒覆寫的時段用原本的場景名');
  console.log('✓ 路徑：接縫連續、端點等於 Exit、里程、朝向回正、首領直道、重新定位、素材齊全');
}

// 2. 跨彎射擊：彎道上的敵人跟著軌道移位；伺服器位置 = 共用換算 = 快照畫面座標；對準看得到的弱點打得中
{
  let bent = 0, shots = 0, blocked = 0;
  for (const n of [1, 2, 3]) {
    const g = newGame(n); g.hp = 99; g.rail.hazards = [];
    while (g.phase === 'playing' && g.lt < LEVELS[n].routeSec - 4) {
      g.update(DT);
      if (Math.round(g.lt * 120) % 60 !== 0) continue;                           // 每半秒檢查一次
      const snap = JSON.parse(JSON.stringify(g.snapshot())), beat = g.lt / BEAT, path = pathOf(n);
      for (const e of g.enemies) {
        const se = snap.enemies.find((x) => x.id === e.id), again = enemyAt(se, beat).pos;   // 顯示端用快照算出來的位置
        assert.ok(Math.hypot(again[0] - e.pos[0], again[2] - e.pos[2]) < 0.02, '顯示端與伺服器同一個位置');
        const straight = enemyAt({ ...se, lv: 0 }, beat).pos, off = Math.hypot(e.pos[0] - straight[0], e.pos[2] - straight[2]);
        const want = bendPos(path, g.lt * SPEED, straight); assert.ok(Math.hypot(want[0] - e.pos[0], want[2] - e.pos[2]) < 0.02);
        if (off > 0.3) bent++;
        if (beat < e.cb || beat >= e.lb || e.cross || (RAIL_TYPES[e.type].armor && !bastionOpen(e, g.lt))) continue;
        const w = weakWorld(e.type, e.pos), q = worldToScreen(w);
        assert.ok(q.x > 40 && q.x < 1560 && q.y > 100 && q.y < 820, `第 ${n} 關 ${g.lt.toFixed(1)} 秒 ${e.type} 弱點在畫面內（x ${q.x.toFixed(0)}）`);
        assert.equal(hitEnemy(screenRay(q.x, q.y), e.type, e.pos)?.part, 'head');
        if (se.wx != null) assert.ok(Math.hypot(se.wx - q.x, se.wy - q.y) < 3, '快照的弱點畫面座標一致');
        const tot = () => g.enemies.reduce((n, x) => n + x.hp, 0); const hp = tot(); const r = shoot(g, 'A', w); shots++;   // 前面有別台擋住時打到的是前面那台
        if (!(tot() < hp)) { assert.ok(r.hit || r.pickup, `第 ${n} 關 ${g.lt.toFixed(1)} 秒對準弱點至少打到東西`); blocked++; }   // 被前面的物件 / 拾取標記擋住
        break;
      }
      for (const p of g.rail.props) { if (p.state !== 'idle' || p.pos || g.lt < p.at - 1 || g.lt > p.at + 1) continue; const a = propAt(p, g.lt), q = worldToScreen(propTarget(p, g.lt)); assert.ok(a.vis && q.x > 40 && q.x < 1560, `${p.kind} 跟彎後仍在畫面內`); }
    }
  }
  // 出膛後直線飛向鎖定點：不再跟著彎扭
  const g = newGame(1); g.rail.hazards = []; g.hp = 99; run(g, 7.3);              // 6 秒 ★ 的子彈在右彎裡飛
  const s = g.rail.shots.find((x) => !x.done && !GROUND[x.kind]); assert.ok(s);
  const a = shotAt(s, g.lt / BEAT), from = [...s.from], to = [...s.to]; run(g, 7.6); const b = shotAt(s, g.lt / BEAT);
  assert.deepEqual([s.from, s.to], [from, to], '彈道端點出膛後固定');
  const cr = (b[0] - a[0]) * (to[2] - from[2]) - (b[2] - a[2]) * (to[0] - from[0]); assert.ok(Math.abs(cr) < 1e-6, '沿直線飛');
  assert.ok(bent > 30 && shots > 60 && blocked <= 4, `被擋住 ${blocked} 次`);
  console.log(`✓ 跨彎射擊：${shots} 次對準弱點全中，其中敵人被彎道移位超過 0.3 m 的取樣 ${bent} 次；彈道出膛後不再扭`);
}

// 3. 動作邊界：跳 0.31–0.84、蹲 0.22–0.98；動作錯、沒做、太早、太晚都失敗；預先緩衝 0.12 秒；互斥與重送
{
  const T = LEVELS[1].hazards[0].at;                                             // 5.5 秒 跳
  const scene = (at, k = 'jump', extra) => { const g = newGame(1); const log = []; run(g, at, log); const ok = k ? act(g, 'A', k, extra) : null; run(g, T + 0.2, log); return { g, log, ok }; };
  const passed = (o) => evs(o.log, 'obpass').length === 1 && o.g.hp === MAX_HP;
  const failed = (o, why) => evs(o.log, 'obhit').length === 1 && o.g.hp === MAX_HP - 1 && (!why || evs(o.log, 'obhit')[0].why === why);
  assert.ok(passed(scene(T - 0.58)), '頂點對準障礙：過');
  assert.ok(passed(scene(T - 0.32)), '起跳後 0.32 秒：過'); assert.ok(failed(scene(T - 0.29), 'late'), '起跳太晚（0.29 秒）：撞');
  assert.ok(passed(scene(T - 0.83)), '0.83 秒：過');
  let o = scene(T - 0.9); assert.ok(passed(o) && near(o.g.players.A.act.at, T - ACTION.jump.to, 1e-6), '早 0.06 秒：延後動畫起點（緩衝 0.12 秒內）');
  assert.ok(failed(scene(T - 1.0), 'early'), '早太多（已落地）：撞');
  assert.ok(failed(scene(T - 0.5, 'duck'), 'wrong'), '該跳卻蹲：撞');
  assert.ok(failed(scene(T - 0.5, null), 'none'), '完全沒輸入也會結算');
  o = scene(T - 3); assert.ok(failed(o, 'none'), '很早以前跳過一次：不算');
  const Td = LEVELS[1].hazards[1].at;                                            // 17.5 秒 蹲
  const duck = (at, k = 'duck') => { const g = newGame(1); g.rail.hazards[0].done = true; const log = []; run(g, at, log); act(g, 'A', k); run(g, Td + 0.2, log); return { g, log }; };
  const dp = (o) => evs(o.log, 'obpass').length === 1 && !evs(o.log, 'obhit').length, df = (o, why) => evs(o.log, 'obhit').length === 1 && evs(o.log, 'obhit')[0].why === why;   // 這一段站著不動會被來彈打到，只看障礙事件
  assert.ok(dp(duck(Td - 0.23)) && dp(duck(Td - 0.97)) && df(duck(Td - 0.2), 'late') && df(duck(Td - 1.15), 'early') && df(duck(Td - 0.5, 'jump'), 'wrong'), '蹲的邊界');
  // 互斥、限速、重送、回溯
  const g = newGame(1); run(g, 2);
  assert.ok(act(g, 'A', 'jump')); const at0 = g.players.A.act.at;
  assert.ok(!act(g, 'A', 'duck') && !act(g, 'A', 'jump'), '一次只有一個上下動作');
  run(g, 2 + ACTION.len + 0.01); assert.ok(g.act('A', { k: 'duck', seq: 1e6, t: 1e9 }));
  run(g, g.lt + ACTION.len + 0.01); assert.ok(!g.act('A', { k: 'jump', seq: 1e6 }) && !g.act('A', { k: 'jump', seq: 3 }), '同序號 / 舊序號重送：丟掉');
  assert.ok(!g.act('A', { k: 'fly', seq: 2e6 }), '不認得的動作');
  assert.ok(g.act('A', { k: 'jump', seq: 2e6 + 1, lag: 9999 }) && near(g.players.A.act.at, g.lt - 0.15, 1e-6), '回溯最多 0.15 秒');
  assert.ok(at0 === 2 || near(at0, 2, 0.01));
  const g0 = new GunGame({ seed: 1, story: false }); g0.setConnected('A', true); assert.ok(!g0.act('A', { k: 'jump', seq: 1 }), '大廳不收'); g0.start('endless'); assert.ok(!g0.act('A', { k: 'jump', seq: 2 }), '無限守線不收');
  // 動作不凍結其他輸入：跳的時候照樣能射擊、平移；跳蹲不給無敵（來彈照樣要躲）
  const g2 = newGame(1); g2.rail.hazards = []; g2.players.A.taught = true; run(g2, 7.4); act(g2, 'A', 'jump'); assert.ok(g2.slide('A', { p: 0, seq: ++seq, t: seq * 16 }) !== false);
  run(g2, 8.3); assert.equal(g2.hp, MAX_HP - 1, '跳起來躲不掉來彈');
  console.log('✓ 動作邊界、緩衝、動作錯、沒輸入、互斥、重送、回溯、不給無敵');
}

// 4. 雙人各自判定：兩人都錯只扣 1、一對一錯只有錯的人受傷、都對不扣；剛加入與離線不判；不被別的扣血吞掉
{
  const T = LEVELS[2].hazards[0].at;                                             // 第二關 5.5 秒 蹲
  const scene = (fn) => { const g = newGame(2, true); const log = []; run(g, T - 0.6, log); fn(g, log); run(g, T + 0.3, log); return { g, log }; };
  let o = scene(() => {}); assert.ok(o.g.hp === MAX_HP - 1 && evs(o.log, 'obhit').length === 2 && evs(o.log, 'hurt').length === 1, '兩人都沒蹲：共用生命只扣一次，兩人都播受傷');
  assert.deepEqual(evs(o.log, 'hurt')[0].sides, ['A', 'B']); assert.deepEqual([o.g.players.A.crashed, o.g.players.B.crashed], [1, 1]);
  o = scene((g) => { act(g, 'A', 'duck'); }); assert.ok(o.g.hp === MAX_HP - 1 && evs(o.log, 'obhit').length === 1 && evs(o.log, 'obhit')[0].side === 'B' && evs(o.log, 'obpass')[0].side === 'A', 'A 蹲了 B 沒蹲：只有 B 受傷');
  assert.deepEqual([o.g.players.A.cleared, o.g.players.A.crashed, o.g.players.B.crashed], [1, 0, 1]);
  o = scene((g) => { act(g, 'A', 'duck'); act(g, 'B', 'jump'); }); assert.ok(o.g.hp === MAX_HP - 1 && evs(o.log, 'obhit')[0].side === 'B' && evs(o.log, 'obhit')[0].why === 'wrong');
  o = scene((g) => { act(g, 'A', 'duck'); act(g, 'B', 'duck'); }); assert.ok(o.g.hp === MAX_HP && evs(o.log, 'obpass').length === 2 && evs(o.log, 'hurt').length === 0, '兩人都對：不扣');
  o = scene((g) => { act(g, 'A', 'duck'); g.setConnected('B', false); }); assert.ok(o.g.hp === MAX_HP && evs(o.log, 'obhit').length === 0, '離線的人不判');
  o = scene((g) => { act(g, 'A', 'duck'); g.setConnected('B', false); g.setConnected('B', true); }); assert.ok(o.g.hp === MAX_HP && evs(o.log, 'obhit').length === 0, '預警後才加入：從下一道開始');
  // 同一刻另有扣血：兩筆都算，障礙不被吞掉；每道障礙只結算一次
  o = scene((g) => { act(g, 'A', 'duck'); }); const g = o.g; assert.equal(g.rail.hazards[0].done, true); g.update(1); assert.equal(g.hp, MAX_HP - 1, '同一道不重複扣');
  const gx = newGame(2, true); run(gx, T - 0.001); gx.takeHit({ side: 'A', x: 0, y: 0 }); gx.update(DT); assert.equal(gx.hp, MAX_HP - 2, '剛被打中也照樣結算障礙');
  // 生命歸零：停車；練習模式繼續但照樣顯示失血
  const g1 = newGame(2); g1.hp = 1; run(g1, T + 0.1); assert.ok(g1.phase === 'over' && g1.result === 'fail');
  const gp = newGame(2); gp.practice = true; gp.hp = 1; const lp = []; run(gp, T + 0.1, lp); assert.ok(gp.phase === 'playing' && gp.blown && gp.hp === 0 && evs(lp, 'hurt').length === 1, '練習：繼續跑、標記失血');
  // 再戰首領、續關：不補算過去的障礙；首領戰沒有跳蹲
  for (const n of [1, 2, 3]) { const gb = newGame(n, false, { mode: 'railboss' }); assert.ok(gb.rail.hazards.every((h) => h.done), '再戰首領不補算'); assert.ok(LEVELS[n].hazards.length === 5 && LEVELS[n].hazards.every((h) => h.at < LEVELS[n].retryAt + 3 && h.at < LEVELS[n].routeSec)); }
  // 快照：動作類型與起始時間、障礙清單（重連的顯示端直接還原）
  const gs = newGame(3); run(gs, 5.5); act(gs, 'A', 'jump'); gs.update(DT); const sn = JSON.parse(JSON.stringify(gs.snapshot()));
  assert.deepEqual(sn.players.A.act.k, 'jump'); assert.ok(near(sn.players.A.act.at, 5.5, 0.02) && sn.surge.hazards.length === 1 && sn.surge.hazards[0].act === 'jump' && sn.surge.hazards[0].theme === 'works');
  console.log('✓ 雙人障礙：都錯扣一次、一對一錯、都對、離線 / 剛加入不判、不重複、歸零停車、練習、再戰不補算、快照');
}

// 5. 障礙不跟來彈撞期；障礙旁的物件與補給延長 1.5 秒；第三關 16 秒仍是蒸汽帶
{
  for (const n of [1, 2, 3]) {
    const g = newGame(n, true); g.hp = 999; const arrivals = new Set(), log = [];
    while (g.phase === 'playing' && g.lt < LEVELS[n].routeSec) { g.update(DT); for (const s of g.rail.shots) if (s.target !== 'skiff') arrivals.add(s.as); }
    for (const h of LEVELS[n].hazards) for (const t of arrivals) assert.ok(Math.abs(t - h.at) >= 1.5, `第 ${n} 關障礙 ${h.at} 與 ${t.toFixed(2)} 秒抵達的攻擊相隔不到 1.5 秒`);
    void log;
  }
  assert.deepEqual(LEVELS[2].props.filter((p) => p.ext).map((p) => p.at).filter((t) => t === 72 || t === 95), [72, 95]);
  assert.deepEqual(LEVELS[3].props.filter((p) => p.ext).map((p) => `${p.kind}${p.at}`), ['coupler37', 'boiler49', 'valve109']);
  assert.ok(LEVELS[3].bands.some((b) => b.at === 16 && b.kind === 'steam') && !LEVELS[3].hazards.some((h) => h.at === 16));
  const g = newGame(3, false, { cells: 2 }); g.hp = 99; run(g, 37 + 3 + 1.2);     // 37 秒接頭：原本 40 秒收，現在多 1.5 秒
  const c = g.rail.props.find((p) => p.kind === 'coupler' && p.at === 37); assert.ok(shoot(g, 'A', propTarget(c, g.lt)).hit && g.rail.cells === 3, '障礙旁的接頭可射時間延長');
  console.log('✓ 障礙與來彈不撞期、物件延長、蒸汽帶保留');
}

// 6. 三關含障礙通關（單人、雙人），續關接到下一關；低動態不影響判定（伺服器沒有低動態分支）
{
  function bot(g, side) {
    const p = g.players[side], R = g.rail, lt = g.lt, beat = lt / BEAT; if (!p.connected) return;
    const hz = R.hazards.find((x) => !x.done && x.at - lt < 0.55); if (hz && !(p.act && lt < p.act.at + ACTION.len)) act(g, side, hz.act);
    const threats = R.shots.filter((s) => !s.done && s.target === side && s.as - lt < 1.2), B = R.boss;
    const crush = B && B.crush && lt < B.crush.at + PUNCH.crushHit + 0.1 ? PUNCH.crushSafe[g.humans > 1 ? 1 : 0] + 0.15 : 0;
    const bad = (x) => Math.abs(x) < crush || threats.some((s) => Math.abs(x - s.to[0]) < DODGE_TOL[s.kind] + 0.14);
    let want = p.want ?? 0; if (bad(p.base + want * p.range)) { const c = [-0.95, -0.5, 0, 0.5, 0.95].filter((q) => !bad(p.base + q * p.range)).sort((a, b) => Math.abs(a - p.pos) - Math.abs(b - p.pos)); if (c.length) want = c[0]; }
    p.want = want; g.slide(side, { p: want, seq: ++seq, t: seq * 16 });
    if (p.cd > 0) return;
    if (p.weapon === 'pulse' && p.ammo === 0) { g.reload(side, 'up'); g.reload(side, 'done'); return; }
    const tor = R.shots.find((x) => !x.done && x.target === 'skiff' && lt > x.fs + 0.2); if (tor) return void g.fire(side, ...aimAtWorld(shotAt(tor, beat)));
    const snap = g.snapshot().surge;
    const pr = R.props.find((x) => x.state === 'idle' && snap.props.find((q) => q.id === x.id)?.live && (x.pos ? lt >= x.t0 + 0.1 && lt < x.t1 : lt >= x.at - 0.4 && lt <= x.at + 2.5)); if (pr) return void g.fire(side, ...aimAtWorld(propTarget(pr, lt)));
    const t = snap.boss?.targets[0]; if (t) return void g.fire(side, ...aimAtWorld(t.w));
    const e = g.enemies.find((x) => !x.cross && beat >= x.cb - 1 && beat < x.lb && (!RAIL_TYPES[x.type].armor || bastionOpen(x, lt))); if (e) g.fire(side, ...aimAtWorld(weakWorld(e.type, e.pos)));
  }
  const out = [];
  for (const two of [false, true]) {
    const g = new GunGame({ seed: 1, story: false }); g.setConnected('A', true); if (two) g.setConnected('B', true);
    for (const n of [1, 2, 3]) {
      if (n === 1) g.start('rail', { level: 1 }); else { g.update(2); const b = g.buttons.find((x) => x.next); assert.equal(b.level, n); g.players.A.cd = 0; g.players.A.ammo = 8; g.fire('A', ...toAim(b.x, b.y)); }
      assert.ok(g.phase === 'playing' && g.level === n && g.rail.hazards.length === 5 && g.rail.hazards.every((h) => !h.done), '續關：障礙從頭、不沿用上一關');
      let k = 0; while (g.phase === 'playing' && k++ < 120 * 220) { g.update(DT); bot(g, 'A'); if (two) bot(g, 'B'); }
      assert.equal(g.result, 'clear', `第 ${n} 關${two ? '雙人' : '單人'}`);
      for (const s of two ? ['A', 'B'] : ['A']) assert.deepEqual([g.players[s].cleared, g.players[s].crashed], [5, 0], '五道障礙都過');
      out.push(`${n}${two ? '雙' : '單'} ${g.rail.deadAt.toFixed(1)}s 血${g.hp}`);
    }
  }
  console.log(`✓ 三關含障礙連闖：${out.join('、')}`);
}

// 7. 上下手勢：往上＝跳、往下＝蹲，只觸發一次（回程不反向觸發）；點射尖峰、橫移、慢抬、轉腕、抬槍換彈、感測中斷、校正都不觸發
{
  const HZ = 60, step = 1000 / HZ;
  // 一段手勢 = [加速度, 毫秒]…；回傳所有觸發
  const feed = (det, segs, o = {}) => { const hits = []; let t = o.t0 || 1000; for (const [az, ms, extra] of segs) for (let u = 0; u < ms; u += step) { const noise = 0.08 * Math.sin(t * 0.7); const r = det.feed({ t, az: az + noise, lat: 0.15, av: 20, ...extra }); if (r) hits.push({ ...r, at: t }); t += step; } return hits; };
  const rest = [0, 500];
  const up = [[3.2, 110], [-3.2, 110], [0, 250], [-2.6, 120], [2.6, 120], [0, 400]];   // 往上推再回到原位
  let h = feed(createLiftDetector(), [rest, ...up]);
  assert.ok(h.length === 1 && h[0].k === 'jump', `往上推一次只觸發一個跳（${h.map((x) => x.k)}）`);
  assert.ok(Math.abs(h[0].startT - 1500) <= 2 * step && h[0].at - h[0].startT >= LIFT.brakeFrom && h[0].at - h[0].startT <= LIFT.brakeTo, '送出的是第一段起始時刻');
  h = feed(createLiftDetector(), [rest, ...up.map(([a, ms]) => [-a, ms])]); assert.ok(h.length === 1 && h[0].k === 'duck', '往下推＝蹲');
  h = feed(createLiftDetector({ sign: -1 }), [rest, ...up]); assert.ok(h.length === 1 && h[0].k === 'duck', 'iOS 正負號相反');
  h = feed(createLiftDetector(), [rest, ...up, ...up]); assert.equal(h.length, 2, '連做兩次：兩次');
  const none = (segs, msg) => assert.equal(feed(createLiftDetector(), [rest, ...segs, [0, 400]]).length, 0, msg);
  none([[7, 17], [-5, 17], [2, 17]], '點射的孤立尖峰');
  none([[0.8, 300], [-0.8, 300]], '慢慢抬高（低於門檻）');
  none([[3, 110, { lat: 4 }], [-3, 110, { lat: 4 }]], '主要是左右平移');
  none([[3, 110, { av: 400 }], [-3, 110, { av: 400 }]], '純轉腕');
  none([[3, 110, { frozen: true }], [-3, 110, { frozen: true }]], '抬槍換彈 / 校正中');
  none([[2.5, 600]], '只有單向、沒有煞車（換姿勢）');
  const d = createLiftDetector(); let t = 1000; const got = [];
  for (let i = 0; i < 40; i++) { const r = d.feed({ t, az: i > 30 && i < 34 ? 3 : 0.05, lat: 0.1, av: 10 }); if (r) got.push(r); t += i === 33 ? 400 : step; }   // 中途感測中斷
  for (let i = 0; i < 8; i++) { const r = d.feed({ t, az: -3, lat: 0.1, av: 10 }); if (r) got.push(r); t += step; }
  assert.equal(got.length, 0, '感測中斷：重來');
  const dm = createLiftDetector(); dm.mute(1500, 300); assert.equal(feed(dm, [rest, ...up.slice(0, 2), [0, 300]]).length, 0, '校正 / 點按後短暫不收');
  // 雜訊大的裝置：門檻跟著提高
  const dn = createLiftDetector(); for (let i = 0, tt = 0; i < 600; i++, tt += step) dn.feed({ t: tt, az: 0.5 * Math.sin(i * 1.3), lat: 0.1, av: 5 }); assert.ok(dn.threshold > LIFT.th, `靜止雜訊的 4 倍（${dn.threshold.toFixed(2)}）`);
  // 垂直手勢不會累積成左右位移（左右估計器看到的是 other 很大的樣本）
  const est = createSlideEstimator({ sign: 1 }); let tt = 0; for (const [az, ms] of [rest, ...up]) for (let u = 0; u < ms; u += step) { est.feed({ t: tt, ax: 0.05 * Math.sin(tt), other: Math.abs(az), av: 20, frozen: false }); tt += step; }
  assert.ok(Math.abs(est.pos) < 0.05, `上下手勢不動左右位置（${est.pos.toFixed(3)}）`);
  console.log('✓ 上下手勢：跳 / 蹲各一次、回程不反觸發、iOS 反號、尖峰 / 慢抬 / 橫移 / 轉腕 / 換彈 / 中斷 / 校正都不觸發');
}
void HAZARD;
console.log('全部通過');
