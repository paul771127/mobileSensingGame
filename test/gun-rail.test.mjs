// 《手機神槍手》末班車 3D 改版（150 秒 + 首領吞街者）無頭測試
// 執行：node test/gun-rail.test.mjs
// 舊版 60 秒關卡的案例都留著（1–6 組），時間點改成新時間表；原本「撐到 60 秒就通關」的斷言（舊第 7 組）
// 改成「核心擊破後 4 秒才通關」，並新增武器、物件、完美閃避、首領、改造的案例。
import assert from 'node:assert/strict';
import { GunGame, MAX_HP } from '../server/gun.js';
import { judgeDodge } from '../server/gun-rail.js';
import {
  BEAT, CAM, FIELD, RAIL_TYPES, CENTER_Y, DODGE_TOL, LEVEL_SEC, BOSS_DEADLINE, BOSS, WEAPONS, SURGE_ENEMIES, SURGE_PROPS, laneOf, worldToScreen, screenRay, raySphere,
  enemyAt, weakWorld, hitEnemy, shotAt, segmentKind, propTarget, propAt, tokenPos, fistAt, bossPart, enemyCenter,
} from '../public/gun/rail-shared.js';

const DT = 1 / 120;
const toAim = (x, y) => [x / (FIELD.w / 2) - 1, y / (FIELD.h / 2) - 1];
const near = (a, b, eps) => Math.abs(a - b) <= eps;
const aimAtWorld = (p) => { const s = worldToScreen(p); return toAim(s.x, s.y); };
let seq = 0;
const slideTo = (g, side, pos, extra) => g.slide(side, { p: pos, seq: ++seq, t: seq * 16, ...extra });
function moveTo(g, side, pos, sec = 0.6) { const n = Math.round(sec / DT); for (let i = 0; i < n; i++) { slideTo(g, side, pos); g.update(DT); } }
const run = (g, until) => { while (g.phase === 'playing' && g.lt < until - 1e-9) g.update(DT); };
const newGame = (two = false, mode = 'rail') => { const g = new GunGame({ seed: 1, story: false }); g.setConnected('A', true); if (two) g.setConnected('B', true); g.start(mode); if (g.rail) g.rail.hazards = []; return g; };   // 這個檔的場景不含跳蹲障礙（另見 gun-bends.test.mjs）
const reloadNow = (g, side) => { g.reload(side, 'up'); g.reload(side, 'done'); };
const shoot = (g, side, w) => { g.players[side].cd = 0; return g.fire(side, ...aimAtWorld(w)); };
// 事件收集（去重）
function tap(g, log, ids) { for (const e of g.events) if (!ids.has(e.id)) { ids.add(e.id); log.push(e); } }
const wxToPos = (p, x) => Math.max(-1, Math.min(1, (x - p.base) / p.range));

// 腳本玩家。opt：dodge 躲來彈、gun 打敵人、boss 打首領、pick 撿武器、props 打物件、intercept 攔截
function bot(g, side, opt, mem) {
  const p = g.players[side], R = g.rail, beat = g.lt / BEAT;
  if (!p.connected) return;
  { const hz = R.hazards.find((x) => !x.done && x.at - g.lt < 0.55); if (hz && !(p.act && g.lt < p.act.at + 1.2)) g.act(side, { k: hz.act, seq: ++seq }); } // 障礙：提前半秒跳 / 蹲
  if (opt.dodge) {
    const threats = R.shots.filter((s) => !s.done && s.target === side && s.as - g.lt < 1.1);
    let want = mem.want ?? 0;
    if (threats.length) {
      const bad = (x) => threats.some((s) => Math.abs(x - s.to[0]) < DODGE_TOL[s.kind] + 0.25);
      if (bad(p.base + want * p.range)) { const c = [-0.9, -0.45, 0, 0.45, 0.9].filter((q) => !bad(p.base + q * p.range)).sort((a, b) => Math.abs(a - p.pos) - Math.abs(b - p.pos)); if (c.length) want = c[0]; }
    }
    mem.want = want; slideTo(g, side, want);
  }
  if (p.cd > 0) return;
  if (p.weapon === 'pulse' && p.ammo === 0) { reloadNow(g, side); return; }
  if (opt.pick) { const t = R.tokens.find((x) => (!x.side || x.side === side) && !p.got[x.key]); if (t) { g.fire(side, ...aimAtWorld(t.pos)); return; } }
  if (opt.intercept) { const s = R.shots.find((x) => !x.done && x.kind !== 'wave' && g.lt > x.fs + 0.25 && (opt.intercept === 'all' || x.target === side)); if (s) { g.fire(side, ...aimAtWorld(shotAt(s, beat))); return; } }
  if (opt.props) { const pr = R.props.find((x) => x.state === 'idle' && g.lt >= (x.kind === 'truck' ? x.h0 + 0.1 : x.at - 0.5) && g.lt <= (x.kind === 'truck' ? x.h1 : x.at + 1)); if (pr) { g.fire(side, ...aimAtWorld(propTarget(pr, g.lt))); return; } }
  if (opt.boss && R.boss) { const t = g.snapshot().surge.boss.targets[0]; if (t) { g.fire(side, ...aimAtWorld(t.w)); return; } }
  if (opt.gun) {
    const e = g.enemies.find((x) => !x.cross && beat >= x.cb - 1 && beat < x.lb) || g.enemies.find((x) => x.bonus);
    if (e) g.fire(side, ...aimAtWorld(e.type === 'drone' && e.cross ? enemyCenter(e.type, e.pos) : weakWorld(e.type, e.pos)));
  }
}
function play(g, bots, hook) {
  const mem = {}, log = [], ids = new Set();
  for (const s of Object.keys(bots)) mem[s] = {};
  let n = 0;
  while (g.phase === 'playing' && n++ < 120 * 200) {
    g.update(DT); tap(g, log, ids);
    for (const s of Object.keys(bots)) bot(g, s, bots[s], mem[s]);
    tap(g, log, ids);
    if (hook) hook(g, log);
  }
  return log;
}
const FULL = { dodge: true, gun: true, boss: true };

// 1. 相機投影：往返一致；玩家腳下在畫面下方中央；遠處往消失點收
{
  for (const p of [[0, 1.5, -8], [-2.6, 1.6, -9], [3, 3.5, -13], [1.2, 0.3, 0]]) {
    const s = worldToScreen(p), ray = screenRay(s.x, s.y);
    assert.ok(raySphere(ray, p, 0.02) != null, `射線穿過 ${p}`);
    assert.ok(s.x > 0 && s.x < FIELD.w && s.y > 0 && s.y < FIELD.h, `${p} 在畫面內`);
  }
  const me = worldToScreen([0, CENTER_Y, 0]);
  assert.ok(near(me.x, 800, 0.01) && me.y > 450 && me.y < 800, '玩家在畫面下半中央');
  assert.equal(CAM.fov, 58);
  console.log('✓ 相機投影與射線');
}

// 2. 射線命中：每種敵人在自己停下的位置都測；物件靶心、拾取標記、首領部位都在畫面內而且夠大
{
  for (const plan of SURGE_ENEMIES.filter((e) => !e.cross)) {
    const pos = plan.hold, w = weakWorld(plan.type, pos), sw = worldToScreen(w);
    assert.equal(hitEnemy(screenRay(sw.x, sw.y), plan.type, pos)?.part, 'head', `${plan.type} 弱點`);
    assert.ok(RAIL_TYPES[plan.type].wr * sw.ppm >= 11, `${plan.type} 弱點在畫面上夠大（${(RAIL_TYPES[plan.type].wr * sw.ppm).toFixed(0)} px）`);
    assert.equal(hitEnemy(screenRay(sw.x + 320, sw.y), plan.type, pos), null);
    assert.ok(sw.x > 60 && sw.x < FIELD.w - 60 && sw.y > 40, `${plan.type}@${plan.cb * BEAT}s 弱點在畫面內`);
  }
  for (const p of SURGE_PROPS) { const s = worldToScreen(propTarget(p, p.at)); assert.ok(s.x > 100 && s.x < 1500 && s.y > 80 && s.y < 700, `${p.kind} 靶心在畫面內`); }
  for (const sd of [-1, 1]) { const s = worldToScreen(bossPart(BOSS.port, sd, BOSS.zTo)); assert.ok(s.y > 60 && s.x > 200 && s.x < 1400, '砲口在畫面內'); }
  console.log('✓ 弱點 / 物件 / 首領部位的畫面位置');
}

// 3. 站位：單人 ±1.55、雙人各據一側不重疊；限幅、限速、拒絕重播；停下不回中
{
  const g = newGame();
  assert.deepEqual(laneOf('A', 1), { base: 0, range: 1.55 });
  moveTo(g, 'A', -1, 0.8);
  assert.ok(near(g.players.A.wx, -1.55, 0.01), '左移到底');
  for (let i = 0; i < 240; i++) g.update(DT);
  assert.ok(near(g.players.A.wx, -1.55, 0.01), '停留兩秒不自動回中');
  slideTo(g, 'A', 5);
  assert.ok(g.players.A.pos < -0.4, '一步跳到右邊被限速擋下');
  moveTo(g, 'A', 5, 1);
  assert.equal(g.players.A.pos, 1, '超出範圍被限幅');
  const before = g.players.A.pos;
  assert.equal(g.slide('A', { p: 0, seq: 3, t: 0 }), false, '舊序號（重播）被拒');
  assert.equal(g.players.A.pos, before);
  assert.equal(g.slide('A', { p: NaN, seq: ++seq }), false);
  g.setConnected('A', false); g.setConnected('A', true);
  assert.equal(g.slide('A', { p: 0.9, seq: 1, t: 1 }), true, '重連後清掉舊序號');
  const d = newGame(true);
  moveTo(d, 'A', 1, 0.8); moveTo(d, 'B', -1, 0.8);
  assert.ok(near(d.players.A.wx, -0.59, 0.01) && near(d.players.B.wx, 0.59, 0.01), '雙人相向移到底');
  d.setConnected('B', false); for (let i = 0; i < 400; i++) { slideTo(d, 'A', 0); d.update(DT); }
  assert.ok(near(d.players.A.base, 0, 0.02) && near(d.players.A.range, 1.55, 0.02));
  // 位置歷史：記關卡時間與世界 x，保留至少一秒；不動也有靜止樣本
  const h = d.players.A.posHist;
  assert.ok(h[h.length - 1].at - h[0].at >= 1 && h.every((s) => Number.isFinite(s.wx) && s.at <= d.lt + 1e-9), '歷史至少一秒、時基是 g.lt');
  for (let i = 0; i < 120; i++) d.update(DT);
  assert.ok(d.lt - d.players.A.posHist.at(-1).at < 0.05, '伺服器更新時補靜止樣本');
  console.log('✓ 橫移站位、限幅限速、重播保護、重連、位置歷史');
}

// 4. 不開槍、不移動：鎖定 → 發射 → 飛行 → 抵達時才扣一次血；每人一次教學容錯
//    【改】舊版是「教學彈 10 秒出膛、擦傷一次、之後每顆扣血到停車」；新版第一顆來彈是 6 秒的鐵罐兵（8 秒抵達，吃掉容錯）
{
  const g = newGame();
  const log = play(g, {});
  const of = (k) => log.filter((e) => e.k === k);
  assert.equal(of('graze').length, 1, '第一次沒躲掉：擦傷不扣血');
  assert.ok(near(of('graze')[0].lt, 8.1, 0.03), `擦傷在 8 秒抵達時（${of('graze')[0].lt}）`);
  assert.ok(of('efire').some((e) => e.from === 'lamp' && near(e.lt, 10, 0.02)), '訓練燈 10 秒發射教學彈');
  assert.ok(near(of('hurt')[0].lt, 12.1, 0.03), '第二次（教學彈 12 秒抵達）才扣血，不是倒數扣血');
  assert.equal(g.result, 'fail'); assert.equal(g.hp, 0); assert.equal(of('hurt').length, MAX_HP, '每顆子彈只結算一次');
  assert.equal(of('pass').length, 0);
  console.log(`✓ 鎖定 → 發射 → 飛行 → 結算（放著不管第 ${g.lt.toFixed(0)} 秒停車）`);
}

// 5. 側移閃避：鎖定點定住之後移開就擦身而過；從邊界往內移也能躲；移回彈道會被打
{
  const g = newGame();
  run(g, 6.6);                                // 鐵罐兵：6 秒抬槍、6.45 秒鎖定、7 秒出膛、8 秒抵達
  const e = g.enemies.find((x) => x.as != null);
  assert.equal(e.target, 'A'); assert.ok(near(e.lockPt[0], 0, 0.01), '鎖定在當時的身位');
  moveTo(g, 'A', 0.5, 0.5);                   // 移開 0.78 m > 0.30 m
  run(g, 8.3);
  assert.equal(g.hp, MAX_HP); assert.equal(g.players.A.dodged, 1, '擦身而過');
  moveTo(g, 'A', 1, 0.6); run(g, 9.6);        // 教學彈（9.45 秒鎖定）：站在右邊界被鎖，再往內移
  assert.ok(near(g.snapshot().surge.lamps[0].targets[0].lockX, 1.55, 0.01), '鎖定在邊界');
  moveTo(g, 'A', 0.5, 0.4); run(g, 12.3);
  assert.equal(g.hp, MAX_HP, '從邊界往內移也躲得掉'); assert.equal(g.players.A.dodged, 2);
  run(g, 18.6);                               // 快腿 18 秒抬槍、20 秒抵達：移開又移回彈道 → 被打中
  const lockX = g.enemies.find((x) => x.lockPt).lockPt[0];
  g.players.A.taught = true;
  moveTo(g, 'A', -0.5, 0.5); moveTo(g, 'A', wxToPos(g.players.A, lockX), 0.6); run(g, 20.3);
  assert.equal(g.hp, MAX_HP - 1, '移回彈道就被打中');
  console.log('✓ 側移閃避（含邊界往內、移回被打）');
}

// 6. 攔截與出膛前擊破
{
  const g = newGame();
  run(g, 7.5);
  const s = g.rail.shots[0];
  assert.equal(shoot(g, 'A', shotAt(s, g.lt / BEAT)).hit, true); assert.equal(g.players.A.intercepts, 1); assert.equal(g.rail.shots.length, 0);
  run(g, 8.5); assert.equal(g.hp, MAX_HP, '攔截後不結算'); assert.equal(g.players.A.dodged, 0, '攔截不算閃避');
  run(g, 18.5);                               // 快腿 18 秒抬槍、19 秒出膛
  const e = g.enemies.find((x) => x.as != null && x.target);
  reloadNow(g, 'A');
  assert.equal(shoot(g, 'A', weakWorld(e.type, e.pos)).kill, true);
  run(g, 20.5); assert.equal(g.hp, MAX_HP); assert.ok(!g.rail.shots.some((x) => x.src === e.id), '出膛前擊破：沒有子彈');
  run(g, 24.3);                               // 快腿 23 秒抬槍、24 秒出膛
  const e2 = g.enemies.find((x) => x.fired);
  g.players.A.taught = true;
  assert.equal(shoot(g, 'A', weakWorld(e2.type, e2.pos)).kill, true);
  run(g, 25.3); assert.equal(g.hp, MAX_HP - 1, '出膛後擊破：子彈照飛');
  console.log('✓ 攔截、出膛前後擊破');
}

// 7. 完美閃避的邊界（快腿 18 秒抬槍、20 秒抵達，容差 0.30 m）
{
  const T = 20;
  // 在抵達前 lead 秒開始往右移（限速 7.75 m/s，越過 0.3 m 約 40 ms）
  const scene = (lead, after) => {
    const g = newGame(); g.players.A.taught = true;
    const log = [], ids = new Set();
    run(g, 17); g.hp = MAX_HP; run(g, T - lead);
    while (g.lt < T + 0.4 && g.phase === 'playing') { if (after) after(g); else slideTo(g, 'A', 0.6); g.update(DT); tap(g, log, ids); }
    return { g, log, p: g.players.A };
  };
  let r = scene(0.34);
  assert.equal(r.p.dodged, 1); assert.equal(r.p.perfects, 0, '提早 300 ms 就在外面：普通閃避');
  r = scene(0.14);
  assert.equal(r.p.perfects, 1, '提前 100 ms 越界且保持在外：完美');
  assert.equal(r.g.hp, MAX_HP); assert.ok(r.log.some((e) => e.k === 'perfect') && r.log.find((e) => e.k === 'pass').perfect);
  assert.ok(near(r.g.lt, T + 0.4, DT * 1.5), '完美閃避不縮放關卡時間（隊友的拍點不變）');
  // 反擊：下一次有效命中 +2，補 2 發手槍；只有一次
  { const g = r.g, p = r.p; assert.ok(p.counter > 0);
    run(g, 26.5); assert.equal(p.counter, 0, '沒打：超過時限就失效'); }
  { const q = scene(0.14), g = q.g, p = q.p;
    run(g, 21.2); const e = g.enemies.find((x) => x.type === 'grunt'); p.ammo = 3; g.rail.props[0].state = 'gone';
    const tank = { ...e, id: 999, type: 'tank', hp: 4, maxHp: 4 }; g.enemies.push(tank); tank.pos = [0, 0.1, -9]; tank.hold = tank.from = tank.exit = tank.pos; tank.sb = 0; tank.cb = 0; tank.lb = 1e9; tank.eb = 1e9; tank.as = null;
    shoot(g, 'A', [0.6, 1.0, -9]);            // 身體 1 + 反擊 2
    assert.equal(tank.hp, 1, '反擊 +2'); assert.equal(p.ammo, 4, '扣 1 發、補 2 發'); assert.equal(p.counter, 0);
    shoot(g, 'A', [0.6, 1.0, -9]); assert.equal(tank.hp, 0, '只加第一個有效傷害'); }
  r = scene(-0.05);
  assert.equal(r.g.hp, MAX_HP - 1, '抵達後 50 ms 才移出：仍受傷'); assert.equal(r.p.perfects, 0);
  r = scene(0.2, (g) => slideTo(g, 'A', g.lt < T - 0.09 ? 0.6 : 0));
  assert.equal(r.g.hp, MAX_HP - 1, '越界後又回到彈道：仍受傷');
  // 校正跳位、重連都不送完美
  r = scene(0.14, (g) => slideTo(g, 'A', 0.6, { reset: true }));
  assert.equal(r.p.dodged, 1); assert.equal(r.p.perfects, 0, '校正跳位不算完美');
  r = scene(0.3, (g) => { if (near(g.lt, T - 0.15, DT / 2)) { g.setConnected('A', false); g.setConnected('A', true); } slideTo(g, 'A', g.lt < T - 0.12 ? 0 : 0.6); });
  assert.equal(r.p.perfects, 0, '重連後樣本不足：不算完美'); assert.equal(r.g.hp, MAX_HP);
  // 已被隊友攔截：不能重複領獎
  { const g = newGame(true); g.players.A.taught = g.players.B.taught = true; const log = [], ids = new Set();
    run(g, T - 0.6); const s = g.rail.shots.find((x) => !x.done); const who = s.target, mate = who === 'A' ? 'B' : 'A';
    shoot(g, mate, shotAt(s, g.lt / BEAT));
    while (g.lt < T + 0.4) { if (g.lt > T - 0.14) slideTo(g, who, 0.9); g.update(DT); tap(g, log, ids); }
    assert.equal(g.players[who].perfects, 0); assert.equal(g.players[who].dodged, 0); assert.equal(g.players[mate].saves, 1, '替隊友攔截記一次救援');
    assert.ok(!log.some((e) => e.k === 'pass' || e.k === 'perfect')); }
  // 冷卻 2 秒不疊加；judgeDodge 直接驗
  const P = { wx: 1, posHist: [{ at: 0, wx: 0, slot: '1A' }, { at: 0.9, wx: 0, slot: '1A' }, { at: 0.95, wx: 0.5, slot: '1A' }, { at: 1, wx: 0.5, slot: '1A' }] };
  assert.equal(judgeDodge(P, 0, 1, 0.3), 'perfect'); assert.equal(judgeDodge(P, 0, 0.92, 0.3), 'hit');
  assert.equal(judgeDodge({ wx: 1, posHist: [{ at: 0.9, wx: 0, slot: '1A' }, { at: 1, wx: 0.5, slot: '1A' }] }, 0, 1, 0.3), 'pass', '前面樣本不足降為普通');
  assert.equal(judgeDodge({ ...P, posHist: P.posHist.map((s, i) => ({ ...s, slot: i < 2 ? '2A' : '1A' })) }, 0, 1, 0.3), 'pass', '切槽不算');
  console.log('✓ 完美閃避：早移普通、晚移完美、過晚受傷、折返受傷、攔截 / 校正 / 重連不領獎、反擊只加一次');
}

// 8. 武器：拾取不扣彈、空槍也能拿；霰彈群擊；電磁穿透；飛彈鎖定；雙管按住連射與各種停火
{
  const g = newGame(); const p = g.players.A; g.hp = 99;      // 這一組不躲子彈
  run(g, 13.2);
  assert.equal(g.rail.tokens.length, 1); assert.deepEqual(g.rail.tokens[0].pos, tokenPos('A', 1));
  p.ammo = 0; p.combo = 3;
  const r = shoot(g, 'A', g.rail.tokens[0].pos);
  assert.equal(r.pickup, 'scatter'); assert.equal(p.weapon, 'scatter'); assert.equal(p.special, 6); assert.equal(p.ammo, 0, '手槍剩彈保留'); assert.equal(p.combo, 3, '不斷連擊'); assert.equal(p.shots, 0);
  reloadNow(g, 'A'); assert.equal(p.ammo, 8); assert.equal(p.special, 6, '抬槍只補手槍');
  run(g, 16.2);                               // 右邊三台聚在一起
  const grp = g.enemies.filter((e) => e.side === 1 && !e.cross);
  assert.equal(grp.length, 3);
  const k0 = p.kills; shoot(g, 'A', enemyCenter('grunt', grp.find((e) => e.type === 'grunt').pos));
  assert.equal(p.kills - k0, 3, '霰彈一發群擊三台'); assert.equal(p.special, 5); assert.equal(p.ammo, 8, '特殊彈不扣手槍彈匣'); assert.equal(p.hits, 1, '一次扳機只計一次命中 / 連擊');
  assert.ok(g.events.some((e) => e.k === 'chain' && e.n === 3), '三台以上只跳一個連鎖');
  // 射速由伺服器控制
  p.cd = 0; shoot(g, 'A', [0, 3, -9]); const c = p.cd; assert.ok(near(c, WEAPONS.scatter.cd, 0.01));
  assert.equal(g.fire('A', 0, 0).ok, false, '冷卻中不能再射');
  for (let i = 0; i < 4; i++) shoot(g, 'A', [0, 6, -9]);
  assert.equal(p.weapon, 'pulse', '特殊彈打完切回手槍'); assert.equal(p.ammo, 8);
  // 電磁槍：35 秒左邊縱列（鐵、快、重），一發穿三台
  run(g, 34.6); p.weapon = 'rail'; p.special = 5;
  const colm = g.enemies.filter((e) => e.side === -1 && !e.cross).sort((a, b) => b.pos[2] - a.pos[2]);
  assert.equal(colm.length, 3);
  const h0 = colm.map((e) => e.hp); shoot(g, 'A', enemyCenter('grunt', colm[0].pos));
  assert.deepEqual(colm.map((e, i) => h0[i] - Math.max(e.hp, h0[i] - 2) >= 1), [true, true, true], '沿射線穿三台');
  // 追蹤飛彈：鎖準星附近最多三台，0.35 秒後各 2 點；目標先消失不重複計分
  run(g, 49.2); p.weapon = 'swarm'; p.special = 3;
  const live = g.enemies.filter((e) => !e.cross); assert.ok(live.length >= 2);
  const kb = p.kills; shoot(g, 'A', enemyCenter(live[0].type, live[0].pos));
  assert.equal(g.rail.rockets.length, 1); const nl = g.rail.rockets[0].locks.length; assert.ok(nl >= 2 && nl <= 3);
  g.enemies.splice(g.enemies.indexOf(live[0]), 1);      // 被別人先打掉
  run(g, g.lt + 0.4); assert.equal(p.kills - kb, nl - 1, '消失的目標不計分');
  // 雙管：按住連射 8 發 / 秒
  p.weapon = 'twin'; p.special = 32; p.cd = 0;
  const hb = () => g.seen('A');
  g.setAim('A', 0, -0.9); g.fire('A'); g.hold('A', true);
  let s0 = p.special; for (let i = 0; i < 120; i++) { hb(); g.update(DT); }
  assert.ok(near(s0 - p.special, 8, 1), `按住一秒約 8 發（${s0 - p.special}）`);
  g.hold('A', false); s0 = p.special; for (let i = 0; i < 60; i++) { hb(); g.update(DT); } assert.equal(p.special, s0, '放開就停');
  g.hold('A', true); for (let i = 0; i < 120; i++) g.update(DT);   // 沒有心跳
  assert.ok(s0 - p.special <= 5 && !p.hold, '心跳逾時就停火');
  g.hold('A', true); g.reload('A', 'up'); assert.equal(p.hold, false, '抬槍停火'); g.reload('A', 'done');
  g.hold('A', true); g.setConnected('A', false); g.setConnected('A', true); assert.equal(p.hold, false, '斷線停火');
  g.hold('A', true); p.special = 1; hb(); for (let i = 0; i < 30; i++) { hb(); g.update(DT); }
  assert.equal(p.weapon, 'pulse'); assert.equal(p.hold, false, '轉回手槍要重新按下'); const a0 = p.ammo; for (let i = 0; i < 60; i++) { hb(); g.update(DT); } assert.equal(p.ammo, a0);
  console.log('✓ 五款武器：拾取、霰彈群擊、電磁穿透、飛彈鎖定、雙管連射與停火');
}

// 9. 環境物件
{
  // 招牌（21 秒，左）：落地才有傷害，壓住先頭快腿
  let g = newGame(); run(g, 21.0);
  let pr = g.rail.props.find((x) => x.kind === 'sign'); const runner = g.enemies.find((e) => e.type === 'runner' && e.side === -1);
  shoot(g, 'A', propTarget(pr, g.lt)); assert.equal(pr.state, 'hit');
  run(g, g.lt + 0.5); assert.ok(g.enemies.includes(runner), '招牌還沒落地：沒有傷害');
  run(g, g.lt + 0.2); assert.ok(!g.enemies.includes(runner), '落地才壓到'); assert.ok(g.players.A.env >= 1);
  // 瓦斯桶（26 秒，右）：兩人同一刻齊射只爆一次，炸掉重甲
  g = newGame(true); run(g, 26.0);
  pr = g.rail.props.find((x) => x.kind === 'cylinder'); const tank = g.enemies.find((e) => e.type === 'tank');
  const log = [], ids = new Set();
  shoot(g, 'A', propTarget(pr, g.lt)); shoot(g, 'B', propTarget(pr, g.lt)); tap(g, log, ids);
  run(g, g.lt + 0.2); tap(g, log, ids);
  assert.equal(log.filter((e) => e.k === 'prop').length, 1, '全隊只結算一次'); assert.equal(log.filter((e) => e.k === 'envhit').length, 1);
  assert.ok(!g.enemies.includes(tank), '瓦斯桶炸掉重甲'); assert.equal(g.players.A.score > 0 && g.players.B.env, 0);
  // 變電箱（43 秒，左）：取消還沒出膛的，已出膛的照飛
  g = newGame(); g.players.A.taught = true; g.hp = 99; run(g, 43.2); g.hp = MAX_HP;
  pr = g.rail.props.find((x) => x.kind === 'relay'); const grunt = g.enemies.find((e) => e.type === 'grunt' && e.as != null);
  assert.ok(grunt.target && !grunt.fired);
  const tk = g.enemies.find((e) => e.type === 'tank'); if (tk) g.enemies.splice(g.enemies.indexOf(tk), 1);
  const flying = { id: 777, done: false, kind: 'plasma', target: 'A', fs: g.lt - 0.2, as: g.lt + 1.5, fb: (g.lt - 0.2) / BEAT, ab: (g.lt + 1.5) / BEAT, from: [3, 2, -10], to: [0, CENTER_Y, 0], srcKind: 'enemy' };
  g.rail.shots.push(flying);
  shoot(g, 'A', propTarget(pr, g.lt));
  assert.ok(g.rail.shots.includes(flying), '已出膛的子彈不清除');
  assert.ok(!g.enemies.includes(grunt) || grunt.as == null, '未出膛的這一輪取消');
  run(g, g.lt + 1.7); assert.equal(g.hp, MAX_HP - 1, '飛行中的那顆照樣抵達');
  // 運輸車（52 秒）：打兩次冷卻器 → 增援（57 秒兩名鐵罐兵）不出現；放走就會出現
  g = newGame(); play(g, { A: { dodge: true } }, (x) => { if (x.lt > 56.9) x.phase = 'stop'; });
  assert.equal(g.enemies.filter((e) => e.group === 'T1').length, 2, '車逃走：增援出現');
  g = newGame(); play(g, { A: { dodge: true, props: true } }, (x) => { if (x.lt > 56.9) x.phase = 'stop'; });
  assert.ok(g.rail.cancelled.includes('T1')); assert.equal(g.enemies.filter((e) => e.group === 'T1').length, 0, '車被擊破：增援取消');
  assert.equal(g.rail.props.find((x) => x.kind === 'truck').hits, 2);
  // 鐵門（31 秒）＋ 33 秒保底：拿過的人不重複補
  g = newGame(true); run(g, 30.5); pr = g.rail.props.find((x) => x.kind === 'kiosk');
  shoot(g, 'A', propTarget(pr, g.lt)); run(g, g.lt + 0.7);
  const tok = g.rail.tokens.find((t) => t.key === 'kiosk'); assert.ok(tok, '鐵門升起後露出電磁槍');
  assert.equal(shoot(g, 'A', tok.pos).pickup, 'rail'); g.players.A.special = 2;
  run(g, 33.1);
  assert.deepEqual(g.rail.tokens.filter((t) => t.key === 'kiosk').map((t) => t.side), ['B'], '保底只補沒拿到的人');
  assert.equal(g.players.A.special, 2, '已取得者不加彈');
  // 同一刻兩人各拿各的，互不消耗
  const tb = g.rail.tokens.find((t) => t.side === 'B'); assert.equal(shoot(g, 'A', tb.pos).pickup, undefined, 'A 拿不到 B 的那一份');
  assert.equal(shoot(g, 'B', tb.pos).pickup, 'rail');
  g = newGame(true); run(g, 13.1); const [ta, tb2] = ['A', 'B'].map((s) => g.rail.tokens.find((t) => t.side === s));
  assert.equal(shoot(g, 'A', ta.pos).pickup, 'scatter'); assert.equal(shoot(g, 'B', tb2.pos).pickup, 'scatter'); assert.equal(g.rail.tokens.length, 0);
  console.log('✓ 物件：招牌落地才傷害、瓦斯桶只爆一次、變電箱不清出膛彈、運輸車取消增援、鐵門保底不重複');
}

// 10. 單人只用手槍通關：不拿武器也能拆兩砲、破兩個扣鎖、打破核心。【改】取代舊版「60 秒到就通關」
let soloLog;
{
  const noTokens = (x) => { x.rail.tokens.length = 0; };   // 補給一出現就收掉：保證全程只有手槍
  const g = newGame(); const log = soloLog = play(g, { A: FULL }, noTokens);
  const p = g.players.A, of = (k) => log.filter((e) => e.k === k);
  assert.equal(g.result, 'clear', `單人手槍通關（停在 ${g.lt.toFixed(1)} 秒，hp ${g.hp}，階段 ${g.rail.boss?.phase}）`);
  assert.equal(of('pickup').length, 0); assert.equal(of('cannon').length, 2); assert.equal(of('latch').length, 2); assert.equal(of('bossdown').length, 1, '通關分只發一次');
  assert.ok(near(g.lt, g.rail.deadAt + 4, 0.02), '擊破後 4 秒進站'); assert.ok(g.rail.deadAt < BOSS_DEADLINE && g.lt <= LEVEL_SEC);
  assert.ok(!log.some((e) => (e.k === 'efire' || e.k === 'lock' || e.k === 'hurt') && e.lt > g.rail.deadAt), '擊破後沒有新攻擊也不再受傷');
  for (let i = 1; i < log.length; i++) { assert.ok(log[i].id > log[i - 1].id, '事件 ID 唯一遞增'); assert.ok((log[i].lt ?? 0) >= (log[i - 1].lt ?? -9) - 1e-6 || log[i].lt == null, '事件依時間排序'); }
  assert.equal(g.enemies.length + g.rail.shots.length + g.rail.tokens.length + g.rail.rockets.length, 0, '結束時物件全部回收');
  const snap = JSON.parse(JSON.stringify(g.snapshot()));
  assert.equal(snap.levelSec, 150); assert.equal(snap.buttons[0].mode, 'rail'); assert.ok(snap.gain.A >= 3, '通關發零件');
  console.log(`✓ 單人手槍通關：${g.rail.deadAt.toFixed(1)} 秒擊破、擊倒 ${p.kills}、開槍 ${p.shots}、閃避 ${p.dodged}、剩 ${g.hp} 格、${snap.score} 分`);
  // 固定種子重播：事件完全一致
  const g2 = newGame(); const log2 = play(g2, { A: FULL }, noTokens);
  assert.deepEqual(log2.map((e) => [e.id, e.k, e.lt]), log.map((e) => [e.id, e.k, e.lt]), '重播一致');
  // 連續重開：狀態清乾淨
  for (let i = 0; i < 240; i++) g.update(DT);
  reloadNow(g, 'A'); g.players.A.cd = 0; g.fire('A', ...toAim(snap.buttons[0].x, snap.buttons[0].y));
  assert.equal(g.phase, 'playing'); assert.ok(g.lt < 0.1); assert.equal(g.rail.boss, null); assert.equal(g.rail.deadAt, null); assert.equal(g.players.A.score, 0); assert.equal(g.players.A.weapon, 'pulse');
}

// 11. 雙人：輪流被鎖定、先後拆不同的砲、中離重連、血量按人數
{
  const g = newGame(true); let dropped = false, back = false, hpAtDrop = null;
  const cannonBy = {};
  const log = play(g, { A: { ...FULL, pick: true, props: true }, B: { ...FULL, pick: true, intercept: 'all' } }, (x, lg) => {
    const B = x.rail.boss;
    if (B && B.phase === 1 && !dropped && x.lt > 113.2) { dropped = true; hpAtDrop = [B.cannon.L.max, B.cannon.R.max]; x.setConnected('B', false); }
    if (dropped && !back && x.lt > 116) { back = true; x.setConnected('B', true, 'b'); }
  });
  for (const e of log.filter((x) => x.k === 'cannon')) cannonBy[e.sd] = e.side;
  const locks = new Set(log.filter((e) => e.k === 'lock').map((e) => e.side));
  assert.deepEqual([...locks].sort(), ['A', 'B'], '雙人輪流被鎖定');
  assert.deepEqual(hpAtDrop, [6, 6], '雙人砲台 6 HP');
  assert.equal(g.result, 'clear', `雙人通關（${g.lt.toFixed(1)} 秒，階段 ${g.rail.boss?.phase}，hp ${g.hp}）`);
  assert.equal(Object.keys(cannonBy).length, 2);
  assert.ok(g.players.B.saves >= 1, '替隊友攔截'); assert.ok(log.filter((e) => e.k === 'pickup').length >= 4);
  assert.equal(log.filter((e) => e.k === 'bossdown' || e.k === 'clear').length, 2, '重連不重發通關');
  // 少一人：上限按比例下降
  const h = newGame(true); play(h, { A: { dodge: true }, B: { dodge: true } }, (x) => { if (x.lt > 112.5) x.phase = 'stop'; });
  h.phase = 'playing'; h.rail.boss.cannon.L.hp = 3; h.setConnected('B', false); h.update(DT);
  assert.equal(h.rail.boss.cannon.L.max, 4); assert.equal(h.rail.boss.cannon.L.hp, 2); assert.equal(h.rail.boss.cannon.R.hp, 4);
  console.log(`✓ 雙人通關：${g.rail.deadAt.toFixed(1)} 秒擊破，砲 L←${cannonBy.L} R←${cannonBy.R}，B 救援 ${g.players.B.saves} 次，B 中離 3 秒後重連`);
}

// 12. 首領：超時失敗、最後兩秒沒有新攻擊、「再戰吞街者」從 106 秒、練習取消時限
{
  const g = newGame(); const log = play(g, { A: { dodge: true, gun: true } });
  assert.equal(g.result, 'fail'); assert.ok(g.rail.timeout && near(g.lt, BOSS_DEADLINE, 0.02), '146 秒截止：沒擊破就失敗（不會自動死亡）');
  assert.ok(g.hp > 0);
  assert.ok(!log.some((e) => ['lock', 'slam', 'volley'].includes(e.k) && e.lt >= BOSS.quietAt) && !log.some((e) => e.k === 'efire' && e.from !== 'wave' && e.lt >= BOSS.quietAt + 1.01), '最後 2 秒沒有新攻擊');
  for (let i = 0; i < 240; i++) g.update(DT);
  const s = g.snapshot(); const btn = s.buttons.find((b) => b.mode === 'railboss'); assert.ok(btn && s.buttons.some((b) => b.mode === 'rail'));
  reloadNow(g, 'A'); g.players.A.cd = 0; g.fire('A', ...toAim(btn.x, btn.y));
  assert.equal(g.phase, 'playing'); assert.ok(near(g.lt, 104, 0.05)); assert.equal(g.hp, MAX_HP); assert.equal(g.players.A.ammo, 8); assert.ok(g.rail.retry);
  const best = g.bestTrain; const log2 = play(g, { A: { ...FULL, pick: true } });
  assert.equal(g.result, 'clear'); assert.equal(g.bestTrain, best, '再戰的分數算練習，不進排行');
  assert.ok(log2.some((e) => e.k === 'pickup') && !log2.some((e) => e.k === 'kill' && e.lt < 106), '106 秒補給照常、前面的敵人不重播');
  // 練習：沒有時間上限
  const pg = new GunGame({ seed: 1, story: false }); pg.setConnected('A', true); pg.practice = true; pg.start('rail');
  play(pg, { A: { dodge: true, gun: true } }, (x) => { if (x.lt > 150) x.phase = 'stop'; });
  assert.ok(pg.lt > 150 && pg.result == null, '練習模式取消時間上限');
  console.log('✓ 首領超時失敗、最後 2 秒無新攻擊、106 秒再戰、練習無時限');
}

// 13. 首領階段與判定：門後的核心 / 砲口不能偷打；拳面跟著動畫；地波在雙人各自的 ±0.65 m 內躲得掉
{
  const g = newGame(true); play(g, { A: { dodge: true }, B: { dodge: true } }, (x) => { if (x.lt > 112.3) x.phase = 'stop'; }); g.phase = 'playing';
  const B = g.rail.boss, core = bossPart(BOSS.core, 1, B.z);
  g.players.A.weapon = 'rail'; g.players.A.special = 5;
  shoot(g, 'A', core); assert.equal(B.coreHp, 0); assert.equal(B.phase, 1, '核心在門後：第一階段打不到（電磁槍也穿不過）');
  assert.ok(g.events.some((e) => e.k === 'clang'));
  const hpL = B.cannon.L.hp; g.players.A.weapon = 'pulse'; reloadNow(g, 'A');
  shoot(g, 'A', bossPart(BOSS.port, -1, B.z)); assert.equal(B.cannon.L.hp, hpL - 1, '砲口沒有爆頭倍率');
  B.cannon.L.hp = 1; B.cannon.R.hp = 1; shoot(g, 'A', bossPart(BOSS.port, -1, B.z)); shoot(g, 'B', bossPart(BOSS.port, 1, B.z));
  assert.equal(B.phase, 2); shoot(g, 'A', bossPart(BOSS.port, -1, B.z)); assert.equal(B.cannon.L.hp, 0, '毀掉的砲不再收傷害');
  // 揮拳：鎖舊位置 → 1 秒落地 → 地波 0.75 秒；拳頭只在落地後 1.5 秒內可打，判定點跟著拳面
  moveTo(g, 'A', 1, 0.3); moveTo(g, 'B', -1, 0.2);          // 兩人擠到內側邊界
  run(g, B.t0 + 0.52); const sl = B.slam; assert.ok(sl); const tgt = sl.target, P = g.players[tgt], x0 = sl.x;
  assert.ok(near(x0, P.wx, 0.01), '紅帶鎖在當時的位置');
  shoot(g, 'A', fistAt(sl.side === 'L' ? -1 : 1, 1.1, B.z)); assert.equal(B.latches, 2, '還沒落地：拳頭不能打');
  const away = tgt === 'A' ? -1 : 1; let n = 0; while (g.lt < sl.at + 1.9) { slideTo(g, tgt, away); g.update(DT); n++; }
  assert.equal(g.hp, MAX_HP, '在自己的 ±0.65 m 內移開就躲過地波'); assert.ok(Math.abs(P.wx - x0) > 0.38 + 0.3);
  assert.equal(P.perfects, 0, '地波（碰撞區）不送完美');
  const f1 = fistAt(sl.side === 'L' ? -1 : 1, g.lt - sl.at, B.z); assert.ok(!near(f1[1], fistAt(1, 1.0, B.z)[1], 0.05), '拳面位置隨動畫移動');
  shoot(g, 'B', f1); assert.equal(B.latches, 1, '亮起的拳頭：任一人可補射');
  shoot(g, 'A', f1); assert.equal(B.latches, 1, '同一拳只破一個扣鎖');
  // 站著不動會被地波打到；地波不能射掉
  run(g, B.nextSlam + 1.3); const w = g.rail.shots.find((s) => s.kind === 'wave'); assert.ok(w);
  const hp0 = g.hp, ic = g.players.A.intercepts; shoot(g, 'A', [w.to[0], 0.3, -3]); assert.equal(g.players.A.intercepts, ic, '地波不能攔截');
  g.players.A.taught = g.players.B.taught = true; run(g, w.as + 0.2); assert.equal(g.hp, hp0 - 1, '留在紅帶上會受傷');
  console.log('✓ 首領：階段驗證、拳面判定、地波可躲不可射');
}

// 14. 快照足以還原（重連的顯示端）；機甲改造
{
  const g = newGame(); play(g, { A: { ...FULL, props: true, pick: true } }, (x) => { if (x.lt > 118) x.phase = 'stop'; }); g.phase = 'playing';
  const s = JSON.parse(JSON.stringify(g.snapshot())), u = s.surge;
  assert.ok(u.props.every((p) => p.state && 'hitAt' in p) && u.props.some((p) => p.state === 'hit'), '破壞狀態與時間');
  assert.ok(u.boss && u.boss.phase >= 1 && 't0' in u.boss && u.boss.cannon.L && 'coreHp' in u.boss && 'latches' in u.boss && Array.isArray(u.boss.targets));
  for (const k of ['weapon', 'special', 'counter', 'hold', 'perfects', 'env', 'saves']) assert.ok(k in s.players.A, `玩家快照有 ${k}`);
  assert.ok(Array.isArray(u.tokens) && Array.isArray(u.cancelled));
  // 改造：零件不夠不能升；升級後攻速、傷害、血量生效
  const m = newGame(); m.phase = 'lobby'; const p = m.players.A;
  let txn = 0; const up = (k) => m.upgrade('A', k, { tx: `t${++txn}` }).ok;         // 升級只從整備車庫的確認框進來（細節在 gun-bay 測試）
  assert.equal(up('rate'), false);
  p.parts = 6; assert.ok(up('rate') && up('dmg') && up('armor')); assert.equal(p.parts, 3);
  assert.ok(!m.snapshot().buttons.some((b) => b.mod), '首頁沒有改造靶'); assert.ok(up('armor')); assert.equal(p.mods.armor, 2); assert.equal(p.parts, 1);
  m.start('rail'); assert.equal(m.hp, MAX_HP + 2); assert.equal(m.snapshot().maxHp, 7); assert.deepEqual(p.mods, { mag: 0, quick: 0, rate: 1, dmg: 1, armor: 2, recover: 0 }, '重開保留改造');
  run(m, 3.2); shoot(m, 'A', [0, 8, -9]); assert.ok(near(p.cd, (0.14 - 0.004) * 0.9, 0.002), '攻速 −10%');
  m.playing = 0; run(m, 26.2); const tank = m.enemies.find((e) => e.type === 'tank'); p.dmgN = 3; reloadNow(m, 'A');
  shoot(m, 'A', [tank.pos[0] + 0.6, 0.8, tank.pos[2]]); assert.equal(tank.hp, 2, '傷害改造：第 4 次有效命中 +1');
  console.log('✓ 快照欄位、機甲改造');
}

// 15. 排程：來彈間隔、增援在運輸車可打時間之後才生成、街景段落
{
  const arr = SURGE_ENEMIES.filter((e) => e.atk).map((e) => e.ab * BEAT).concat([12, 65]).sort((a, b) => a - b);
  for (let i = 1; i < arr.length; i++) assert.ok(arr[i] - arr[i - 1] >= 1.5, `來彈間隔 ${arr[i - 1]} → ${arr[i]}`);
  assert.ok(Math.max(...arr) <= 105, '最後一發 105 秒前抵達');
  for (const t of SURGE_PROPS.filter((p) => p.kind === 'truck')) for (const e of SURGE_ENEMIES.filter((x) => x.group === t.group)) assert.ok(e.sb * BEAT >= t.h1, '增援在可打時間結束後才生成');
  assert.deepEqual([0, 12, 30, 31, 34, 35, 40, 41, 51, 52, 70].map((i) => segmentKind(i)), ['market-1', 'crossing', 'crossing', 'tunnel', 'tunnel', 'bridge', 'bridge', 'cargo', 'cargo', 'quay', 'quay']);
  assert.equal(segmentKind(64, 64), 'station'); assert.equal(segmentKind(63, 64), 'quay');
  for (const e of SURGE_ENEMIES) { const st = enemyAt(e, e.cb); if (!e.cross) assert.ok(st.pos[2] <= -7 && st.pos[2] >= -15, '攻擊時保持可視距離'); }
  for (const p of SURGE_PROPS) assert.ok(propAt(p, p.at).vis);
  console.log(`✓ 排程 ${SURGE_ENEMIES.length} 筆、來彈 ${arr.length} 顆、物件 ${SURGE_PROPS.length} 件`);
}
console.log('全部通過');
