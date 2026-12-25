// 《手機神槍手》末班車第二關（跨海高架）、第三關（潮汐機廠）與三關銜接的無頭測試
// 執行：node test/gun-levels.test.mjs
import assert from 'node:assert/strict';
import { GunGame, MAX_HP } from '../server/gun.js';
import {
  BEAT, FIELD, RAIL_TYPES, CENTER_Y, DODGE_TOL, GROUND, PROPS, WEAPONS, worldToScreen, screenRay, weakWorld, hitEnemy, shotAt, propTarget, enemyCenter, bastionOpen, tokenPos, propRadius, laneOf,
} from '../public/gun/rail-shared.js';
import { LEVELS, levelOf, MANTA, PUNCH, SKIFF, skiffCenter } from '../public/gun/rail-levels.js';

const DT = 1 / 120;
const toAim = (x, y) => [x / (FIELD.w / 2) - 1, y / (FIELD.h / 2) - 1];
const aimAtWorld = (p) => { const s = worldToScreen(p); return toAim(s.x, s.y); };
let seq = 0;
const slideTo = (g, side, pos) => g.slide(side, { p: pos, seq: ++seq, t: seq * 16 });
const run = (g, until) => { while (g.phase === 'playing' && g.lt < until - 1e-9) g.update(DT); };
const reloadNow = (g, side) => { g.reload(side, 'up'); g.reload(side, 'done'); };
const shoot = (g, side, w) => { g.players[side].cd = 0; if (g.players[side].weapon === 'pulse' && g.players[side].ammo === 0) reloadNow(g, side); return g.fire(side, ...aimAtWorld(w)); };
const newGame = (level, two = false, opt = {}) => { const g = new GunGame({ seed: 1, story: false }); g.setConnected('A', true); if (two) g.setConnected('B', true); g.start(opt.mode || 'rail', { level, ...opt }); if (!opt.hz) g.rail.hazards = []; return g; };   // 預設不含跳蹲障礙（另見 gun-bends.test.mjs）
function tap(g, log, ids) { for (const e of g.events) if (!ids.has(e.id)) { ids.add(e.id); log.push(e); } }
const evs = (log, k) => log.filter((e) => e.k === k);
const button = (g, f) => g.buttons.find(f);
const hitButton = (g, side, b) => { g.players[side].cd = 0; g.players[side].ammo = 8; return g.fire(side, ...toAim(b.x, b.y)); };

// 腳本玩家：閃避（含地面帶、俯衝、鉗口）、拾取、攔截、打物件、打首領、打小怪
function bot(g, side, opt, mem) {
  const p = g.players[side], R = g.rail, beat = g.lt / BEAT, lt = g.lt;
  if (!p.connected) return;
  { const hz = R.hazards.find((x) => !x.done && x.at - g.lt < 0.55); if (hz && !(p.act && g.lt < p.act.at + 1.2)) g.act(side, { k: hz.act, seq: ++seq }); } // 障礙：提前半秒跳 / 蹲
  if (opt.dodge) {
    const threats = R.shots.filter((s) => !s.done && s.target === side && s.as - lt < 1.2);
    const B = R.boss, crush = B && B.crush && lt < B.crush.at + PUNCH.crushHit + 0.1 ? PUNCH.crushSafe[g.humans > 1 ? 1 : 0] + 0.15 : 0;
    let want = mem.want ?? 0;
    const bad = (x) => Math.abs(x) < crush || threats.some((s) => Math.abs(x - s.to[0]) < DODGE_TOL[s.kind] + 0.14);
    if (bad(p.base + want * p.range)) { const c = [-0.95, -0.5, 0, 0.5, 0.95].filter((q) => !bad(p.base + q * p.range)).sort((a, b) => Math.abs(a - p.pos) - Math.abs(b - p.pos)); if (c.length) want = c[0]; }
    mem.want = want; slideTo(g, side, want);
  }
  if (p.cd > 0) return;
  if (p.weapon === 'pulse' && p.ammo === 0) { reloadNow(g, side); return; }
  if (opt.pick) { const t = R.tokens.find((x) => (!x.side || x.side === side) && !p.got[x.key]); if (t) { g.fire(side, ...aimAtWorld(t.pos)); return; } }
  if (opt.intercept) { const s = R.shots.find((x) => !x.done && !GROUND[x.kind] && lt > x.fs + 0.2 && (x.target === 'skiff' || opt.intercept === 'all')); if (s) { g.fire(side, ...aimAtWorld(shotAt(s, beat))); return; } }
  if (opt.props) {
    const snap = g.snapshot().surge.props;
    const pr = R.props.find((x) => x.state === 'idle' && snap.find((q) => q.id === x.id)?.live && (x.pos ? lt >= x.t0 + 0.1 && lt < x.t1 : lt >= x.at - 0.4 && lt <= x.at + 2.5) && (!opt.propFilter || opt.propFilter(x)));
    if (pr) { g.fire(side, ...aimAtWorld(propTarget(pr, lt))); return; }
  }
  if (opt.boss && R.boss) { const t = g.snapshot().surge.boss.targets[0]; if (t) { g.fire(side, ...aimAtWorld(t.w)); return; } }
  if (opt.gun) {
    const e = g.enemies.find((x) => beat >= x.cb - 1 && beat < x.lb && (!RAIL_TYPES[x.type].armor || bastionOpen(x, lt)));
    if (e) g.fire(side, ...aimAtWorld(weakWorld(e.type, e.pos)));
  }
}
function play(g, bots, hook) {
  const mem = {}, log = [], ids = new Set();
  for (const s of Object.keys(bots)) mem[s] = {};
  let n = 0;
  while (g.phase === 'playing' && n++ < 120 * 220) {
    g.update(DT); tap(g, log, ids);
    for (const s of Object.keys(bots)) bot(g, s, bots[s], mem[s]);
    tap(g, log, ids);
    if (hook) hook(g, log);
  }
  return log;
}
const FULL = { dodge: true, gun: true, boss: true, intercept: true, props: true };
const stat = (g, log) => `${g.result} ${g.rail.deadAt?.toFixed(1)}s hp${g.hp} ${g.totalScore}分 kills${g.players.A.kills} hurt${evs(log, 'hurt').length} graze${evs(log, 'graze').length}`;
const BOSSPROPS = { dodge: true, gun: true, boss: true, props: true, propFilter: (x) => !!x.pos && !x.boss };   // 只用手槍：不攔截、不打場景物件，只拆首領身上的繫扣 / 插銷
const part = (root, local, sgn = 1) => [root[0] + local[0] * sgn, root[1] + local[1], root[2] + local[2]];
const keep = (g) => { g.hp = 99; };

// 1. 時間表：每種敵人的弱點在畫面內而且夠大；物件靶心、首領部位都點得到；街段與關卡長度
{
  for (const lv of [2, 3]) {
    const L = LEVELS[lv];
    for (const e of L.enemies) {
      const w = weakWorld(e.type, e.hold), sw = worldToScreen(w);
      assert.equal(hitEnemy(screenRay(sw.x, sw.y), e.type, e.hold)?.part, 'head', `${e.type} 弱點`);
      assert.ok(RAIL_TYPES[e.type].wr * sw.ppm >= 11 && sw.x > 60 && sw.x < 1540 && sw.y > 120 && sw.y < 800, `${e.type} 弱點在畫面內`);
      assert.ok(e.cb * BEAT - e.sb * BEAT >= 2.9, '提前 3 秒進場');
    }
    for (const p of L.props) { const q = worldToScreen(propTarget({ ...p, side: p.side || 1 }, p.at)); assert.ok(q.x > 60 && q.x < 1540 && q.y > 150 && q.y < 760 && propRadius(p.kind) * q.ppm + 12 >= 22, `${p.kind} 靶心`); }
    for (let i = 0; i < 100; i++) assert.ok(typeof L.segmentKind(i) === 'string', '街段');
    assert.ok(L.deadline < L.levelSec && L.retryAt < L.routeSec && L.fightAt === L.routeSec + 2);
  }
  assert.deepEqual([LEVELS[2].routeSec, LEVELS[2].deadline, LEVELS[3].routeSec, LEVELS[3].deadline, LEVELS[3].retryAt], [112, 156, 120, 176, 114]);
  assert.equal(levelOf(9).id, 1, '不認得的關卡回第一關');
  for (const c of [part(MANTA.root, MANTA.intake, -1), part(MANTA.root, MANTA.core), MANTA.clasp, part(PUNCH.root, PUNCH.latch, 1), part(PUNCH.root, PUNCH.core), ...PUNCH.pins, skiffCenter(SKIFF.x)]) { const q = worldToScreen(c); assert.ok(q.x > 100 && q.x < 1500 && q.y > 150 && q.y < 760, `首領部位 ${c}`); }
  console.log(`✓ 時間表：第二關 ${LEVELS[2].enemies.length} 筆 / 物件 ${LEVELS[2].props.length}，第三關 ${LEVELS[3].enemies.length} 筆 / 物件 ${LEVELS[3].props.length} / 地面帶 ${LEVELS[3].bands.length}`);
}

// 2. 第二關護航：第一枚漏接只閃燈、之後一枚掉一格、不扣隊伍生命；零電不再多扣；艇盾吸收；補電；同一魚雷兩人命中只算一次
{
  const g = newGame(2, true); keep(g); const log = [], ids = new Set();
  const plasma = () => evs(log, 'hurt').length;                                  // 站著不動會被 ★ 打到：只算這些，魚雷不該再多扣
  const step = (until) => { while (g.phase === 'playing' && g.lt < until - 1e-9) { g.update(DT); tap(g, log, ids); } };
  step(6.6);   // 6 秒 ◆：6 秒抬槍、7 秒出膛、飛 1.5 秒
  assert.ok(g.enemies.some((e) => e.target === 'skiff'), '魚叉手鎖的是送電艇');
  step(7.3);
  const t1 = g.rail.shots.find((s) => s.target === 'skiff');
  assert.ok(t1 && t1.kind === 'torpedo' && Math.abs(t1.as - t1.fs - 1.5) < 1e-6, '魚雷飛 1.5 秒');
  const a = shoot(g, 'A', shotAt(t1, g.lt / BEAT)), b = shoot(g, 'B', shotAt(t1, g.lt / BEAT)); tap(g, log, ids);
  void b; assert.ok(a.hit && t1.done && evs(log, 'intercept').length === 1 && evs(log, 'intercept')[0].pts >= 100 && g.players.A.intercepts === 1 && g.players.B.intercepts === 0, '同一魚雷兩人命中只計一次（+100）');
  step(17.7);   // 15 秒那枚沒攔：第一次漏接
  assert.equal(evs(log, 'skiffhit').length, 1); assert.ok(evs(log, 'skiffhit')[0].teach && g.rail.skiff.cells === 3, '第一枚漏接只閃燈，不掉電');
  step(26.7);   // 24 秒那枚
  assert.equal(g.rail.skiff.cells, 2, '第二枚掉一格');
  assert.equal(99 - g.hp, plasma(), '魚雷不扣隊伍生命');
  // 艇盾：打浮標（非補電）→ 下一枚被吸收
  g.rail.skiff.cells = 1;
  const bu = g.rail.props.find((p) => p.kind === 'buoy' && p.at === 30 && p.state === 'idle');
  g.rail.props.push({ id: 900, kind: 'buoy', at: g.lt, side: 1, state: 'idle', hits: 0 });
  shoot(g, 'A', propTarget(g.rail.props.at(-1), g.lt)); assert.ok(g.rail.skiff.ward, '浮標替艇上盾');
  g.rail.props.push({ id: 901, kind: 'buoy', at: g.lt, side: 1, state: 'idle', hits: 0 });
  shoot(g, 'A', propTarget(g.rail.props.at(-1), g.lt)); assert.equal(g.rail.skiff.cells, 2, '護盾還在時再命中：補一格電');
  const cellsBefore = g.rail.skiff.cells; step(33.7);   // 31 秒那枚被盾吃掉
  assert.ok(evs(log, 'ward').some((e) => e.on === false && e.shot) && !g.rail.skiff.ward, '艇盾吸收一枚後消失');
  // 零電：再漏也不多扣，也不扣生命
  g.rail.skiff.cells = 0; step(52.7);
  assert.ok(g.rail.skiff.cells === 0 && 99 - g.hp === plasma() && g.phase === 'playing', '零電仍可繼續，漏接不追加扣血');
  assert.ok(evs(log, 'skiffhit').some((e) => e.drag), '零電拖行');
  void bu; void cellsBefore;
  console.log(`✓ 護航：漏接教學、掉電、艇盾、補電、零電拖行（魚雷命中艇 ${evs(log, 'skiffhit').length} 次）`);
}

// 3. 換側、干擾塔、繫留扣、分流槍
{
  const g = newGame(2); keep(g); const log = [], ids = new Set();
  const step = (until) => { while (g.phase === 'playing' && g.lt < until - 1e-9) { g.update(DT); tap(g, log, ids); } };
  assert.equal(g.rail.skiff.x, SKIFF.x, '開場靠右');
  step(10.75); assert.ok(Math.abs(g.rail.skiff.x) < 0.1, '換側走到一半');
  step(11.6); assert.equal(g.rail.skiff.x, -SKIFF.x, '1.5 秒換到左側');
  // 魚雷鎖定期間不換側：22 秒要換到右，但 15 秒 ◆（30 秒抬槍…）這裡直接驗證有威脅時停住
  step(45.9); const x0 = g.rail.skiff.x;                                         // 46 秒本來要換側：放一枚 47.5 秒才到的魚雷
  g.rail.shots.push({ id: 998, kind: 'torpedo', target: 'skiff', done: false, hp: 1, fs: g.lt, as: 47.5, fb: g.lt / BEAT, ab: 95, from: [3, 1, -11], to: skiffCenter(x0) });
  step(47.4); assert.equal(g.rail.skiff.x, x0, '有魚雷威脅時停穩不換側');
  step(49.3); assert.equal(g.rail.skiff.x, -x0, '威脅結束才換側');
  // 干擾塔：圓盤亮起後發射的魚雷多一層護盾，要打兩發
  const g2 = newGame(2); keep(g2); run(g2, 7.2);                                // 24 秒干擾塔（左），24 秒 ◆ 在 49 秒出膛 → 塔在 24+3=27 已收，換一個時間點直接設定
  g2.rail.skiff.jam = 1e9;
  const tor = g2.rail.shots.find((s) => s.target === 'skiff'); assert.ok(tor);
  tor.hp = 2;
  assert.ok(shoot(g2, 'A', shotAt(tor, g2.lt / BEAT)).hit && !tor.done, '護盾擋下第一發');
  assert.ok(shoot(g2, 'A', shotAt(tor, g2.lt / BEAT)).hit && tor.done, '第二發才攔下');
  const g3 = newGame(2); keep(g3); run(g3, 24.2);
  assert.ok(g3.snapshot().surge.skiff.jam, '干擾塔亮起：快照標示干擾中');
  const jm = g3.rail.props.find((p) => p.kind === 'jammer' && p.at === 24); shoot(g3, 'A', propTarget(jm, g3.lt)); g3.update(DT);
  assert.ok(!g3.snapshot().surge.skiff.jam, '打掉底座就解除');
  // 繫留扣：漏掉 → 側風（只讓艇漂，不動玩家）；打掉 → 沒有側風
  const g4 = newGame(2); keep(g4); const l4 = [], i4 = new Set(); while (g4.lt < 42) { g4.update(DT); tap(g4, l4, i4); }
  assert.equal(evs(l4, 'gust').length, 1, '漏掉繫留扣：側風'); assert.equal(g4.players.A.wx, 0, '側風不動玩家的平移');
  const g5 = newGame(2); keep(g5); const l5 = [], i5 = new Set(); run(g5, 40.2); shoot(g5, 'A', propTarget(g5.rail.props.find((p) => p.kind === 'anchor'), g5.lt)); while (g5.lt < 42) { g5.update(DT); tap(g5, l5, i5); }
  assert.equal(evs(l5, 'gust').length, 0, '射斷繫留扣：免去側風');
  // 分流槍：8 發；命中後連向 4 m 內另一個目標，魚雷優先；弱點 2、次要 1
  const g6 = newGame(2); keep(g6); const l6 = [], i6 = new Set();
  run(g6, 11.4); const tk = g6.rail.tokens[0]; assert.equal(tk.weapon, 'fork'); shoot(g6, 'A', tk.pos);
  assert.deepEqual([g6.players.A.weapon, g6.players.A.special], ['fork', 8]);
  run(g6, 16.3);                                                                 // 15 秒 ◆ 的魚雷在 31–32.5 秒飛行；16 秒風箏（左）還在
  const t6 = g6.rail.shots.find((s) => s.target === 'skiff'), e6 = g6.enemies.find((e) => e.type === 'kite');
  assert.ok(t6 && e6, '場上有魚雷與風箏');
  shoot(g6, 'A', weakWorld(e6.type, e6.pos)); tap(g6, l6, i6);
  assert.ok(t6.done && evs(l6, 'tether').length === 1 && evs(l6, 'intercept').length === 1, '分流優先連向魚雷');
  assert.ok(Math.abs(g6.players.A.cd - WEAPONS.fork.cd) < 0.05 && g6.players.A.special === 7, '分流槍 0.33 秒一發');
  console.log('✓ 換側 1.5 秒、威脅時停穩、干擾塔護盾、繫留扣與側風、分流槍連鎖');
}

// 4. 第三關機關：零電進廠、手動閥、冷卻閥開盾與關蒸汽帶、開甲期間重複射閥、空場熄滅、盾牆彈開、破鉚槍、鍋爐、接頭
{
  let g = newGame(3); keep(g);
  assert.equal(g.rail.cells, 1, '從選關進來給一格');
  g = newGame(3, false, { cells: 0 }); keep(g);
  const hv = g.rail.props.find((p) => p.hand); assert.ok(hv && g.rail.cells === 0, '零電進廠：亮起手動閥');
  run(g, 2.8); shoot(g, 'A', propTarget(hv, g.lt)); assert.equal(g.rail.cells, 1, '手動閥回一格');
  g = newGame(3, false, { cells: 0 }); keep(g); run(g, 20); assert.ok(g.phase === 'playing', '漏打手動閥也能繼續');
  // 盾牆：關著彈開、自己張開時才受傷
  g = newGame(3, false, { cells: 2 }); keep(g); const log = [], ids = new Set();
  const step = (until) => { while (g.phase === 'playing' && g.lt < until - 1e-9) { g.update(DT); tap(g, log, ids); } };
  step(5.0); const b1 = g.enemies.find((e) => e.type === 'bastion'); assert.ok(b1 && !bastionOpen(b1, g.lt));
  const sc0 = g.players.A.score; let r = shoot(g, 'A', weakWorld(b1.type, b1.pos)); tap(g, log, ids);
  assert.ok(!r.hit && b1.hp === 3 && g.players.A.score === sc0 && evs(log, 'clang').length === 1, '關著的盾牆：金屬火花，不給命中或得分');
  step(6.3); assert.ok(bastionOpen(b1, g.lt), '提示前 0.4 秒開始張開');
  r = shoot(g, 'A', weakWorld(b1.type, b1.pos)); assert.ok(r.hit && b1.hp === 1, '開甲後弱點 2 傷');
  step(7.7); assert.ok(!bastionOpen(b1, g.lt)); step(9.3); assert.ok(bastionOpen(b1, g.lt), '每 3 秒再開一次');
  // 冷卻閥（14 秒，右）：花一格，場上盾牆立刻開 3 秒，並關掉預警中的蒸汽帶（16 秒）
  step(15.4); // 14 秒 ★ 盾牆（左）在場
  const b2 = g.enemies.find((e) => e.type === 'bastion' && !bastionOpen(e, g.lt));
  assert.ok(g.rail.shots.some((s) => s.band === 'steam' && !s.done), '16 秒蒸汽帶已預警');
  const v = g.rail.props.find((p) => p.kind === 'valve' && p.at === 14); assert.ok(g.snapshot().surge.props.find((p) => p.id === v.id).live);
  r = shoot(g, 'A', propTarget(v, g.lt)); tap(g, log, ids);
  assert.ok(r.hit && g.rail.cells === 1 && evs(log, 'coolant').length === 1, '冷卻閥花一格電');
  assert.ok(b2); assert.ok(bastionOpen(b2, g.lt + 2.9) && !bastionOpen({ ...b2, openUntil: null }, g.lt) , '盾牆立即全開 3 秒');
  assert.ok(!g.rail.shots.some((s) => s.band === 'steam'), '已預警的蒸汽帶被關掉');
  shoot(g, 'A', propTarget(v, g.lt)); tap(g, log, ids); assert.ok(g.rail.cells === 1 && evs(log, 'coolant').length === 1, '成功後的閥門不再收命中（開甲期間重複射閥不多扣電）');
  // 沒電：射兩次手動轉，第一發保留 2 秒
  g.rail.cells = 0; g.rail.props.push({ id: 911, kind: 'valve', at: g.lt, side: -1, state: 'idle', hits: 0 }); const v2 = g.rail.props.at(-1);
  const n0 = evs(log, 'coolant').length;
  shoot(g, 'A', propTarget(v2, g.lt)); tap(g, log, ids); assert.ok(v2.state === 'idle' && evs(log, 'coolant').length === n0, '沒電第一發只轉一半');
  step(g.lt + 2.3); shoot(g, 'A', propTarget(v2, g.lt)); tap(g, log, ids); assert.equal(evs(log, 'coolant').length, n0, '超過 2 秒：重新算第一發');
  step(g.lt + 0.5); shoot(g, 'A', propTarget(v2, g.lt)); tap(g, log, ids); assert.equal(evs(log, 'coolant').length, n0 + 1, '2 秒內第二發：手動冷卻');
  // 空場又沒有危險：閥門標靶熄滅，打了不耗電
  g = newGame(3, false, { cells: 2 }); keep(g); g.rail.idx = 1e9; run(g, 3);
  g.rail.props.push({ id: 912, kind: 'valve', at: g.lt, side: 1, state: 'idle', hits: 0 });
  assert.equal(g.snapshot().surge.props.find((p) => p.id === 912).live, false);
  assert.ok(!shoot(g, 'A', propTarget(g.rail.props.at(-1), g.lt)).hit && g.rail.cells === 2, '空場時閥門熄滅，不浪費電');
  // 接頭：+1 格；滿格改補兩發
  g.rail.props.push({ id: 913, kind: 'coupler', at: g.lt, side: 1, state: 'idle', hits: 0 }); shoot(g, 'A', propTarget(g.rail.props.at(-1), g.lt)); assert.equal(g.rail.cells, 3);
  g.players.A.ammo = 3; g.rail.props.push({ id: 914, kind: 'coupler', at: g.lt, side: -1, state: 'idle', hits: 0 }); g.players.A.cd = 0; g.fire('A', ...aimAtWorld(propTarget(g.rail.props.at(-1), g.lt)));
  assert.ok(g.rail.cells === 3 && g.players.A.ammo === 4, '滿格：改補兩發手槍彈（3 −1 +2）');
  // 破鉚槍：第一發敲開並鎖定開啟 2 秒，之後弱點 3；鍋爐：3.5 m 內各 3 傷、不給冷卻
  g = newGame(3, false, { cells: 1 }); keep(g); run(g, 20.4); shoot(g, 'A', g.rail.tokens[0].pos); assert.deepEqual([g.players.A.weapon, g.players.A.special], ['breaker', 6]);
  run(g, 21.5); const b3 = g.enemies.find((e) => e.type === 'bastion' && !bastionOpen(e, g.lt)); assert.ok(b3, '20 秒的盾牆在場且關著');
  r = shoot(g, 'A', weakWorld(b3.type, b3.pos)); assert.ok(r.hit && b3.hp === 3 && bastionOpen(b3, g.lt + 1.9), '破鉚槍第一發：開甲 2 秒、不扣血');
  r = shoot(g, 'A', weakWorld(b3.type, b3.pos)); assert.ok(r.hit && !g.enemies.includes(b3), '第二發打露出的弱點：3 傷擊破');
  g = newGame(3, false, { cells: 1 }); keep(g); const lg = [], ig = new Set(); run(g, 25.3);   // 25 秒鍋爐（左）＋ 25 鉚、25.5 盾都在左
  const bo = g.rail.props.find((p) => p.kind === 'boiler'), near0 = g.enemies.filter((e) => e.side < 0).length; assert.ok(near0 >= 2);
  shoot(g, 'A', propTarget(bo, g.lt)); const c0 = g.rail.cells; while (g.lt < 25.9) { g.update(DT); tap(g, lg, ig); }
  assert.ok(evs(lg, 'envhit').length === 1 && g.players.A.env >= 2 && g.rail.cells === c0, '鍋爐 0.4 秒後噴發，連關著的盾牆一起炸，不提供冷卻');
  console.log('✓ 機廠機關：零電手動閥、冷卻閥、無電兩段、熄滅、盾牆、破鉚槍、鍋爐、接頭');
}

// 5. 地面帶：預警 1.5 秒、只判一次、帶外安全、落地前躲開又回來照樣被打、首次失誤無傷、射擊無效、不送完美閃避
{
  const scene = (move) => {
    const g = newGame(3); g.rail.idx = 1e9; g.rail.props = []; const log = [], ids = new Set();
    const step = (until, pos) => { while (g.phase === 'playing' && g.lt < until - 1e-9) { if (pos != null) slideTo(g, 'A', pos); g.update(DT); tap(g, log, ids); } };
    step(30.6); const band = g.rail.shots.find((s) => s.kind === 'band'); assert.ok(band && band.band === 'press' && Math.abs(band.as - 32) < 1e-6 && band.to[0] === 0, '32 秒沖壓帶提前 1.5 秒鎖在原位置');
    move(step, g, band); step(32.6); return { g, log, band };
  };
  let o = scene((step, g) => { g.players.A.taught = false; }); assert.ok(evs(o.log, 'graze').length === 2 && o.g.hp === MAX_HP, '首次失誤：無傷練習（16 秒蒸汽帶那次也是）');
  o = scene((step, g) => { g.players.A.taught = true; }); assert.ok(evs(o.log, 'hurt').length === 1 && o.g.hp === MAX_HP - 1, '帶內只判一次、扣一格');
  o = scene((step, g) => { g.players.A.taught = true; step(31.9, 0.6); }); assert.ok(o.g.hp === MAX_HP && evs(o.log, 'pass').length === 1 && !evs(o.log, 'pass')[0].perfect && o.g.players.A.perfects === 0, '帶外安全；地面帶不送完美閃避');
  o = scene((step, g) => { g.players.A.taught = true; step(31.5, 0.6); step(31.98, 0); }); assert.equal(o.g.hp, MAX_HP - 1, '落地前躲開又回來：照樣被打');
  o = scene((step, g, band) => { g.players.A.taught = true; assert.ok(!shoot(g, 'A', [band.to[0], 0.1, -2]).hit); }); assert.equal(o.g.hp, MAX_HP - 1, '紅帶不能射掉');
  // 單、雙人都有安全方向
  for (const two of [false, true]) { const ln = laneOf('A', two ? 2 : 1); assert.ok(ln.range > DODGE_TOL.band + 0.05 && ln.range * 2 > 0.72, '帶寬 0.72 m 躲得掉'); }
  console.log('✓ 地面帶：預警、單次判定、折返、首次容錯、不可射');
}

// 6. 第二關通關：單人只用手槍（不攔截）、單人全力、雙人含中離重連；剩電加分；結果帶進下一關
let carry;
{
  let g = newGame(2); let log = play(g, { A: BOSSPROPS });
  assert.equal(g.result, 'clear', `手槍通關 ${stat(g, log)}`); assert.ok(g.rail.deadAt < LEVELS[2].deadline && g.lt >= g.rail.deadAt + 4 - 0.02, '擊破後 4 秒才結算');
  const p1 = `${g.rail.deadAt.toFixed(1)} 秒、剩 ${g.rail.skiff.cells} 格`;
  g = newGame(2); log = play(g, { A: FULL });
  assert.equal(g.result, 'clear'); assert.equal(evs(log, 'bossdown')[0].bonus, g.rail.skiff.cells * 300, '每格剩電 +300');
  assert.deepEqual(evs(log, 'boss').map((e) => e.phase), [0, 1, 2, 3]);
  assert.deepEqual(g.campaign, { level: 2, cells: g.rail.skiff.cells }, '正式通關：剩電記進連續闖關');
  carry = g; const solo = stat(g, log);
  g = newGame(2, true); let dropped = false, back = false;
  log = play(g, { A: FULL, B: FULL }, (gg) => { if (!dropped && gg.lt >= 60) { dropped = true; gg.setConnected('B', false); } if (dropped && !back && gg.lt >= 63) { back = true; gg.setConnected('B', true); } });
  assert.equal(g.result, 'clear', `雙人 ${stat(g, log)}`);
  const gl = newGame(2, true); keep(gl); const ll = [], il = new Set(); while (gl.lt < 40) { gl.update(DT); tap(gl, ll, il); }
  const locks = evs(ll, 'lock').filter((e) => e.side === 'A' || e.side === 'B'); assert.ok(locks.some((e) => e.side === 'A') && locks.some((e) => e.side === 'B'), '雙人輪流被鎖定');
  console.log(`✓ 第二關：手槍通關 ${p1}；全力 ${solo}；雙人（B 60 秒中離 3 秒）${stat(g, log)}`);
}

// 7. 第三關通關：單人手槍、單人全力、雙人
{
  let g = newGame(3); let log = play(g, { A: BOSSPROPS });
  assert.equal(g.result, 'clear', `手槍通關 ${stat(g, log)}`);
  const p1 = `${g.rail.deadAt.toFixed(1)} 秒`;
  g = newGame(3, false, { cells: 3 }); log = play(g, { A: FULL });
  assert.equal(g.result, 'clear'); assert.deepEqual(evs(log, 'boss').map((e) => e.phase), [0, 1, 2, 3]);
  assert.equal(evs(log, 'band').length, LEVELS[3].bands.length, '十條地面帶都有出現');
  const solo = stat(g, log);
  g = newGame(3, true); log = play(g, { A: FULL, B: FULL });
  assert.equal(g.result, 'clear', `雙人 ${stat(g, log)}`);
  console.log(`✓ 第三關：手槍通關 ${p1}；全力 ${solo}；雙人 ${stat(g, log)}`);
}

// 8. 選關與銜接：大廳三個關卡靶；過關出現「下一關」並帶剩電；練習 / 再戰首領不覆寫；第三關不自動跳回第一關
{
  const g = new GunGame({ seed: 1, story: false }); g.setConnected('A', true);
  assert.deepEqual(g.buttons.filter((b) => b.mode === 'rail').map((b) => b.level), [1, 2, 3, 4, 5], '大廳五個關卡靶');
  hitButton(g, 'A', button(g, (b) => b.level === 2)); assert.ok(g.phase === 'playing' && g.level === 2 && g.snapshot().level === 2 && g.snapshot().levelSec === 160);
  assert.equal(g.buttons.length, 0, '進關後沒有靶可以再切換');
  let log = play(g, { A: FULL }); assert.equal(g.result, 'clear');
  g.rail.skiff.cells = 2; g.campaign.cells = 2;                                  // 假設這一局剩兩格
  g.update(2);
  const nx = button(g, (b) => b.next); assert.ok(nx && nx.level === 3 && nx.cells === 2 && /帶 2 格電/.test(nx.sub), '結算出現「下一關」並標示帶幾格電');
  assert.ok(button(g, (b) => b.label === '再搭一班' && b.level === 2));
  hitButton(g, 'A', nx); assert.ok(g.level === 3 && g.rail.cells === 2, '第三關承接第二關剩電');
  // 第三關失敗 → 重試沿用進場電量；再戰首領給一格、算練習、不覆寫正式狀態
  g.hp = 1; g.players.A.taught = true; g.takeHit({ side: 'A', x: 0, y: 0 }); g.update(DT); assert.ok(g.phase === 'over' && g.result === 'fail');
  g.update(2); const rb = button(g, (b) => b.mode === 'railboss'); assert.ok(/驗票鉗/.test(rb.label) && /114/.test(rb.sub));
  assert.equal(button(g, (b) => b.label === '射靶重試').cells, 2, '重試沿用進場的兩格');
  hitButton(g, 'A', rb); assert.ok(g.level === 3 && g.rail.retry && g.rail.cells === 1 && Math.abs(g.lt - 112) < 0.1, '再戰驗票鉗：114 秒前 2 秒起跑、一格冷卻');
  log = play(g, { A: FULL }); assert.equal(g.result, 'clear');
  assert.deepEqual(g.campaign, { level: 2, cells: 2 }, '練習重試不覆寫正式通關的狀態'); assert.equal(g.cleared, 2);
  g.update(2); assert.ok(button(g, (b) => b.next).level === 4 && g.buttons.filter((b) => b.mode && !b.next).every((b) => b.level === 3), '第三關結算不自動跳回第一關；現在接第四關');
  // 第二關再戰：106 秒、兩格電；練習模式沒有時限
  const g2 = newGame(2, false, { mode: 'railboss' }); assert.ok(g2.rail.skiff.cells === 2 && g2.rail.retry && Math.abs(g2.lt - 104) < 0.1);
  const g3 = newGame(3); keep(g3); g3.practice = true; run(g3, 177); assert.equal(g3.phase, 'playing', '練習沒有首領時限');
  // 第一關過關也接得到第二關；第一關的重試仍是「再戰吞街者」
  const g1 = newGame(1); log = play(g1, { A: { dodge: true, gun: true, boss: true } }); g1.update(2);
  if (g1.result === 'clear') assert.equal(button(g1, (b) => b.next).level, 2); else assert.ok(/吞街者/.test(button(g1, (b) => b.mode === 'railboss').label));
  console.log('✓ 選關、下一關帶電、重試沿用、再戰首領為練習且不覆寫、第三關不跳回');
}

// 9. 首領判定：逾時失敗、最後 2 秒無新攻擊、截止前擊破、核心關著不收傷害、關門前最後一發、俯衝與鉗口、中途少一人
{
  // 逆潮魟：不打就逾時
  let g = newGame(2); keep(g); let log = [], ids = new Set();
  const stepper = (gg, lg, id) => (until) => { while (gg.phase === 'playing' && gg.lt < until - 1e-9) { gg.update(DT); tap(gg, lg, id); } };
  let step = stepper(g, log, ids);
  step(113); assert.ok(!shoot(g, 'A', part(g.rail.boss.pos, MANTA.intake, -1)).hit || g.rail.boss.phase === 0, '登場中不收傷害');
  step(115); const B = g.rail.boss; assert.equal(B.phase, 1); assert.equal(B.turb.L.max, MANTA.turbineHp[0]);
  assert.ok(!shoot(g, 'A', part(B.pos, MANTA.core)).hit, '核心沒開：打不到');
  step(157); assert.ok(g.phase === 'over' && g.result === 'fail' && g.rail.timeout, '156 秒沒擊破：失敗');
  assert.ok(!log.some((e) => (e.k === 'lock' || e.k === 'slam') && e.lt >= 154), '最後 2 秒不發新攻擊');
  // 截止前擊破核心 → 通關
  g = newGame(2); keep(g); log = []; ids = new Set(); step = stepper(g, log, ids); step(115);
  for (const sd of ['L', 'R']) while (!g.rail.boss.turb[sd].dead) shoot(g, 'A', part(g.rail.boss.pos, MANTA.intake, sd === 'L' ? -1 : 1));
  assert.equal(g.rail.boss.phase, 2);
  step(g.lt + 0.9); const dv = g.rail.shots.find((s) => s.kind === 'dive'); assert.ok(dv && Math.abs(dv.as - dv.fs - 1.5) < 0.02, '俯衝 1.5 秒後判定');
  g.players.A.taught = true; const hp0 = g.hp; step(dv.as + 0.3); assert.equal(g.hp, hp0 - 1, '站在俯衝標記裡：扣一格');
  let n = 0; while (g.rail.boss.phase === 2 && n++ < 5000) { const pr = g.rail.props.find((p) => p.clasp && p.state === 'idle'); if (pr) shoot(g, 'A', propTarget(pr, g.lt)); slideTo(g, 'A', g.rail.shots.some((s) => s.kind === 'dive' && !s.done) ? 0.9 : 0); g.update(DT); tap(g, log, ids); }
  assert.equal(g.rail.boss.phase, 3, '兩枚繫扣拆完進核心戰'); assert.equal(evs(log, 'latch').length, 2);
  assert.ok(!shoot(g, 'A', part(g.rail.boss.pos, MANTA.core)).hit, '外殼打開前（0.7 秒）不收傷害');
  step(155.9); g.rail.boss.coreHp = 1; g.rail.shots = [];
  assert.ok(shoot(g, 'A', part(g.rail.boss.pos, MANTA.core)).hit); step(170);
  assert.ok(g.result === 'clear' && !g.rail.timeout, '截止前擊破核心：照樣通關');
  // 驗票鉗
  g = newGame(3, true); keep(g); log = []; ids = new Set(); step = stepper(g, log, ids);
  step(122.1); let P = g.rail.boss; assert.equal(P.latch.L.max, PUNCH.latchHp[1], '雙人綠鎖 5 HP');
  assert.ok(!shoot(g, 'A', part(P.pos, PUNCH.latch, -1)).hit, '沖頭落地前綠鎖不能打');
  step(123.15); const side = P.punch.sd, sg = side === 'L' ? -1 : 1;
  assert.ok(shoot(g, 'A', part(P.pos, PUNCH.latch, sg)).hit && P.latch[side].hp === 4, '落地起綠鎖可打');
  g.setConnected('B', false); g.update(DT); assert.ok(P.latch[side].max === 3 && P.latch[side].hp === 3, '拆到一半少一人：血量按比例降');
  g.setConnected('B', true); g.update(DT); assert.equal(P.latch[side].max, 3, '重連不回滿');
  step(P.punch.at + PUNCH.land + PUNCH.lit + 0.05); assert.ok(!shoot(g, 'A', part(P.pos, PUNCH.latch, sg)).hit, '1.5 秒後綠鎖關閉');
  for (const sd of ['L', 'R']) { P.latch[sd].hp = 1; }
  n = 0; while (P.phase === 1 && n++ < 3000) { g.update(DT); tap(g, log, ids); const t = g.snapshot().surge.boss.targets[0]; if (t) shoot(g, 'A', t.w); }
  assert.equal(P.phase, 2, '兩鎖拆完進鉗口'); assert.ok(!g.rail.shots.some((s) => s.kind === 'wave' && !s.done), '進新階段：前段沒結算的地波取消');
  // 鉗口：中央壓區只判一次；雙人各自往外到 |x| ≥ 1.45
  g.players.A.taught = g.players.B.taught = true; const h1 = g.hp;
  n = 0; while (!P.crush && n++ < 600) g.update(DT);
  slideTo(g, 'B', 1); const t0 = P.crush.at; while (g.lt < t0 + 0.9) { slideTo(g, 'B', 1); g.update(DT); tap(g, log, ids); }
  assert.equal(g.hp, h1 - 1, '鉗口：A 沒往外躲扣一格，B 在外側安全（只判一次）');
  while (g.lt < t0 + PUNCH.pinAt + 0.2) { g.update(DT); tap(g, log, ids); }
  const pins = g.rail.props.filter((p) => p.pin && p.state === 'idle'); assert.equal(pins.length, 2, '回位後亮出兩枚黃插銷');
  const c0 = g.rail.cells; shoot(g, 'A', propTarget(pins[0], g.lt)); assert.ok(P.pins === 1 && g.rail.cells === c0, '插銷算進度、不補電');
  while (g.lt < t0 + PUNCH.pinAt + PUNCH.pinSec + 0.3) g.update(DT);
  assert.ok(!shoot(g, 'A', propTarget(pins[1], g.lt)).hit, '2 秒後插銷收回');
  n = 0; while (P.phase === 2 && n++ < 3000) { for (const s of ['A', 'B']) slideTo(g, s, s === 'A' ? -1 : 1); g.update(DT); const pr = g.rail.props.find((p) => p.pin && p.state === 'idle'); if (pr) shoot(g, 'A', propTarget(pr, g.lt)); }
  assert.equal(P.phase, 3, '未完成的下一輪重出，累計兩枚過關'); assert.equal(P.coreMax, PUNCH.coreHp[1]);
  // 核心：過熱期閉合不扣血；開放期可打；關門前最後一發算、關門後不算；打閥提前開放並取消鉚釘
  n = 0; while (!(P.cyc && g.lt > P.cyc.at + 0.3 && g.lt < P.cyc.at + 0.5) && n++ < 2000) g.update(DT);
  const core = part(P.pos, PUNCH.core); let hp = P.coreHp;
  assert.ok(!shoot(g, 'A', core).hit && P.coreHp === hp, '過熱期：核心閉合不扣血');
  g.rail.cells = 1; const vv = g.rail.props.find((p) => p.kind === 'valve' && p.pos && p.state === 'idle'); assert.ok(vv, '核心戰有送閥');
  shoot(g, 'A', propTarget(vv, g.lt)); assert.ok(shoot(g, 'A', core).hit && P.coreHp < hp, '打閥提前降溫：立刻可打');
  const rv = g.rail.shots.length; while (g.lt < P.cyc.at + 1.2) g.update(DT); assert.equal(g.rail.shots.filter((s) => s.kind === 'rivet').length, 0, '還沒發射的鉚釘被取消'); void rv;
  const end = P.cyc.at + PUNCH.cycle; while (g.lt < end - 0.03) g.update(DT);
  hp = P.coreHp; assert.ok(shoot(g, 'A', core).hit && P.coreHp < hp, '關門前最後一發：算');
  while (g.lt < end + 0.2) g.update(DT); hp = P.coreHp; assert.ok(!shoot(g, 'A', core).hit && P.coreHp === hp, '進入下一輪過熱：不算');
  // 快照可還原：首領模型、位置、動畫起點、部位與標記都在快照裡（重連的顯示端直接擺）
  const sn = JSON.parse(JSON.stringify(g.snapshot())).surge;
  assert.ok(sn.level === 3 && sn.boss.model === 'foundry/boss/punchclock' && sn.boss.anims.some((a) => a.n === 'Vent' && a.hold) && sn.boss.hide.includes('LockL') && sn.boss.bars.length === 1 && sn.cells != null);
  const s2 = JSON.parse(JSON.stringify(carry.snapshot())).surge; assert.ok(s2.skiff && s2.boss.anims.some((a) => a.n === 'Splash') && s2.boss.hide.length === 2);
  // 驗票鉗逾時
  g = newGame(3); keep(g); run(g, 177); assert.ok(g.result === 'fail' && g.rail.timeout, '176 秒沒打贏：緊急停機');
  console.log('✓ 首領：逾時、靜默、截止前擊破、俯衝、繫扣、綠鎖時機、少一人縮血、鉗口、插銷、核心開合、快照還原');
}

// 10. 固定種子重播：同樣的輸入得到同樣的結果
{
  const once = (lv) => { const g = newGame(lv, true); const log = play(g, { A: FULL, B: FULL }); return `${stat(g, log)} ${g.players.B.score}`; };
  for (const lv of [2, 3]) assert.equal(once(lv), once(lv), `第 ${lv} 關重播一致`);
  console.log('✓ 重播一致');
}
console.log('全部通過');
