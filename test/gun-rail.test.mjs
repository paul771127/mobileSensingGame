// 《手機神槍手》末班車 3D（第三人稱）無頭測試：投影、射線命中、橫移限制、鎖定 → 發射 → 飛行 → 結算、攔截、閃避、通關
// 執行：node test/gun-rail.test.mjs
import assert from 'node:assert/strict';
import { GunGame, MAX_HP } from '../server/gun.js';
import {
  BEAT, CAM, FIELD, RAIL_LEVEL, RAIL_TYPES, CENTER_Y, DODGE_TOL, LEVEL_SEC, laneOf, worldToScreen, screenRay, raySphere,
  enemyAt, weakWorld, hitEnemy, shotAt, segmentKind,
} from '../public/gun/rail-shared.js';

const DT = 1 / 120;
const toAim = (x, y) => [x / (FIELD.w / 2) - 1, y / (FIELD.h / 2) - 1];
const near = (a, b, eps) => Math.abs(a - b) <= eps;
const aimAtWorld = (p) => { const s = worldToScreen(p); return toAim(s.x, s.y); };
let seq = 0;
const slideTo = (g, side, pos) => g.slide(side, { p: pos, seq: ++seq, t: seq * 16 });
// 慢慢移到目標位置（伺服器有限速）
function moveTo(g, side, pos, sec = 0.6) { const n = Math.round(sec / DT); for (let i = 0; i < n; i++) { slideTo(g, side, pos); g.update(DT); } }
const run = (g, until) => { while (g.phase === 'playing' && g.lt < until) g.update(DT); };
const newGame = (two = false) => { const g = new GunGame({ seed: 1 }); g.setConnected('A', true); if (two) g.setConnected('B', true); g.start('rail'); return g; };

// 1. 相機投影：往返一致；玩家腳下在畫面下方中央；遠處往消失點收
{
  for (const p of [[0, 1.5, -8], [-2.6, 1.6, -9], [3, 3.5, -13], [1.2, 0.3, 0]]) {
    const s = worldToScreen(p), ray = screenRay(s.x, s.y);
    assert.ok(raySphere(ray, p, 0.02) != null, `射線穿過 ${p}`);
    assert.ok(s.x > 0 && s.x < FIELD.w && s.y > 0 && s.y < FIELD.h, `${p} 在畫面內`);
  }
  const me = worldToScreen([0, CENTER_Y, 0]);
  assert.ok(near(me.x, 800, 0.01) && me.y > 450 && me.y < 800, '玩家在畫面下半中央');
  assert.ok(worldToScreen([2, 0, -60]).x - 800 < worldToScreen([2, 0, -6]).x - 800, '透視');
  assert.equal(CAM.fov, 58);
  console.log('✓ 相機投影與射線');
}

// 2. 射線命中：弱點 = head、身體 = body、旁邊打不到；每種敵人在自己停下的位置都測
{
  for (const plan of RAIL_LEVEL.filter((e) => !e.cross)) {
    const pos = plan.hold, w = weakWorld(plan.type, pos), sw = worldToScreen(w);
    assert.equal(hitEnemy(screenRay(sw.x, sw.y), plan.type, pos)?.part, 'head', `${plan.type} 弱點`);
    assert.ok(RAIL_TYPES[plan.type].wr * sw.ppm >= 12, `${plan.type} 弱點在畫面上夠大（${(RAIL_TYPES[plan.type].wr * sw.ppm).toFixed(0)} px）`);
    if (plan.type !== 'drone') {
      const sb = worldToScreen([pos[0] + 0.5, pos[1] + 0.4, pos[2]]);
      assert.equal(hitEnemy(screenRay(sb.x, sb.y), plan.type, pos)?.part, 'body', `${plan.type} 身體`);
    }
    assert.equal(hitEnemy(screenRay(sw.x + 320, sw.y), plan.type, pos), null);
  }
  console.log('✓ 弱點 / 身體射線判定');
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
  // 重連：序號歸零後仍被接受，位置保留
  g.setConnected('A', false); g.setConnected('A', true);
  assert.equal(g.slide('A', { p: 0.9, seq: 1, t: 1 }), true, '重連後清掉舊序號');
  // 雙人
  const d = newGame(true);
  moveTo(d, 'A', 1, 0.8); moveTo(d, 'B', -1, 0.8);
  assert.ok(near(d.players.A.wx, -0.59, 0.01) && near(d.players.B.wx, 0.59, 0.01), '雙人相向移到底');
  assert.ok(d.players.B.wx - d.players.A.wx > 1, '角色不重疊');
  // 一人離線 → 剩下的人平滑換到單人站位
  d.setConnected('B', false); slideTo(d, 'A', 0); for (let i = 0; i < 400; i++) { slideTo(d, 'A', 0); d.update(DT); }
  assert.ok(near(d.players.A.base, 0, 0.02) && near(d.players.A.range, 1.55, 0.02));
  console.log('✓ 橫移站位、限幅限速、重播保護、重連');
}

// 4. 不開槍、不移動：敵人確實鎖定 → 發射 → 飛行 → 抵達時才扣一次血；教學彈第一次不扣血
{
  const g = newGame();
  const seen = { lock: 0, efire: 0, hurt: 0, graze: 0, pass: 0 }, ids = new Set();
  let firstFire = null, firstHurtAt = null, shotMid = null;
  while (g.phase === 'playing') {
    g.update(DT);
    for (const ev of g.events) { if (ids.has(ev.id)) continue; ids.add(ev.id); if (ev.k in seen) seen[ev.k]++; if (ev.k === 'efire' && firstFire == null) firstFire = g.lt; if (ev.k === 'hurt' && firstHurtAt == null) firstHurtAt = g.lt; }
    const s = g.rail.shots[0];
    if (s && !shotMid && g.lt / BEAT > s.fb + 1) shotMid = { z: shotAt(s, g.lt / BEAT)[2], from: s.from[2] };
  }
  assert.ok(near(firstFire, 10, 0.05), `教學彈第 10 秒出膛（${firstFire?.toFixed(2)}）`);
  assert.equal(seen.graze, 1, '教學彈第一次沒躲掉：擦傷不扣血');
  assert.ok(shotMid && shotMid.z > shotMid.from && shotMid.z < 0, '子彈在半途');
  assert.ok(firstHurtAt > 18 && firstHurtAt < 18.3, `第一次扣血是第二顆子彈抵達時（${firstHurtAt?.toFixed(2)} 秒），不是倒數`);
  assert.equal(g.result, 'fail'); assert.equal(g.hp, 0); assert.equal(seen.hurt, MAX_HP, '每顆子彈只結算一次');
  assert.equal(seen.pass, 0);
  console.log(`✓ 鎖定 → 發射 → 飛行 → 結算（放著不管第 ${g.lt.toFixed(0)} 秒停車）`);
}

// 5. 側移閃避：鎖定點定住之後移開就擦身而過；從邊界往內移也能躲；移回彈道會被打
{
  const g = newGame();
  run(g, 9.5);                                // 教學彈：9 秒開始抬槍、9.45 秒鎖定、10 秒出膛、11 秒抵達
  const e = g.enemies.find((x) => x.as != null);
  assert.equal(e.target, 'A'); assert.ok(near(e.lockPt[0], 0, 0.01), '鎖定在當時的身位');
  moveTo(g, 'A', 0.5, 0.5);                   // 移開 0.78 m > 0.30 m
  run(g, 11.3);
  assert.equal(g.hp, MAX_HP); assert.equal(g.players.A.dodged, 1, '擦身而過');
  // 第二顆（快腿，16 秒抬槍）：先站到右邊界，被鎖定後往內移
  moveTo(g, 'A', 1, 0.6); run(g, 16.6);
  const e2 = g.enemies.find((x) => x.as != null && x.lockPt);
  assert.ok(near(e2.lockPt[0], 1.55, 0.01), '鎖定在邊界');
  moveTo(g, 'A', 0.5, 0.4); run(g, 18.3);
  assert.equal(g.hp, MAX_HP, '從邊界往內移也躲得掉'); assert.equal(g.players.A.dodged, 2);
  // 第三顆（22 秒抬槍、24 秒抵達）：移開又移回彈道 → 被打中（沒有按一下就無敵）
  run(g, 22.6);
  const lockX = g.enemies.find((x) => x.as != null && x.lockPt).lockPt[0];
  moveTo(g, 'A', -0.5, 0.5); moveTo(g, 'A', (lockX - g.players.A.base) / g.players.A.range, 0.6); run(g, 24.3);
  assert.equal(g.hp, MAX_HP - 1, '移回彈道就被打中');
  assert.ok(DODGE_TOL.shell > DODGE_TOL.plasma);
  console.log('✓ 側移閃避（含邊界往內、移回被打）');
}

// 6. 攔截與出膛前擊破：打掉來彈不扣血；出膛前打倒就不發射；出膛後打倒子彈照飛
{
  const g = newGame();
  run(g, 10.5);
  const s = g.rail.shots[0];
  const r = g.fire('A', ...aimAtWorld(shotAt(s, g.lt / BEAT)));
  assert.equal(r.hit, true); assert.equal(g.players.A.intercepts, 1); assert.equal(g.rail.shots.length, 0);
  run(g, 11.5); assert.equal(g.hp, MAX_HP, '攔截後不結算');
  // 出膛前擊破（快腿 16 秒抬槍、17 秒出膛）
  run(g, 16.5);
  const e = g.enemies.find((x) => x.as != null && x.target);
  g.reload('A');
  assert.equal(g.fire('A', ...aimAtWorld(weakWorld(e.type, e.pos))).kill, true);
  run(g, 18.5); assert.equal(g.hp, MAX_HP); assert.equal(g.rail.shots.length, 0, '出膛前擊破：沒有子彈');
  // 出膛後擊破（22 秒抬槍、23 秒出膛）
  run(g, 23.3);
  const e2 = g.enemies.find((x) => x.fired);
  assert.ok(e2 && g.rail.shots.length === 1);
  assert.equal(g.fire('A', ...aimAtWorld(weakWorld(e2.type, e2.pos))).kill, true);
  run(g, 24.3); assert.equal(g.hp, MAX_HP - 1, '出膛後擊破：子彈照飛');
  console.log('✓ 攔截、出膛前後擊破');
}

// 腳本玩家：提示拍打弱點、來彈就打下來
function play(g, sides) {
  const fired = new Map();
  while (g.phase === 'playing') {
    g.update(DT);
    const beat = g.lt / BEAT;
    for (const side of sides) {
      const p = g.players[side];
      if (p.cd > 0) continue;
      if (p.ammo === 0) { g.reload(side, 'up'); g.reload(side, 'done'); }
      const shot = g.rail.shots.find((s) => !s.done && s.target === side && beat > s.fb + 0.5);
      if (shot) { g.fire(side, ...aimAtWorld(shotAt(shot, beat))); continue; }
      const e = g.enemies.find((x) => !x.cross && beat >= x.cb && beat < x.lb && (fired.get(x.id) || 0) < 4 && (x.id % sides.length === sides.indexOf(side)));
      if (e) { g.fire(side, ...aimAtWorld(weakWorld(e.type, e.pos))); fired.set(e.id, (fired.get(e.id) || 0) + 1); }
    }
  }
}

// 7. 單人、雙人跑完：60 秒通關；雙人輪流被鎖定、可互救；最後兩秒沒有來彈
{
  const g = newGame(); play(g, ['A']);
  assert.equal(g.result, 'clear'); assert.equal(g.hp, MAX_HP);
  assert.ok(g.players.A.kills >= RAIL_LEVEL.filter((e) => !e.cross).length - 1);
  const s = JSON.parse(JSON.stringify(g.snapshot()));
  assert.equal(s.mode, 'rail'); assert.equal(s.buttons[0].mode, 'rail');
  console.log(`✓ 單人通關：擊倒 ${g.players.A.kills}、開槍 ${g.players.A.shots}、${s.score} 分`);
  for (let i = 0; i < 240; i++) g.update(DT);
  g.reload('A'); g.fire('A', ...toAim(s.buttons[0].x, s.buttons[0].y));
  assert.equal(g.phase, 'playing'); assert.equal(g.mode, 'rail'); assert.ok(g.lt < 0.1); assert.equal(g.rail.shots.length, 0);

  const d = newGame(true); const targets = new Set(), ids = new Set(); let lastArrive = 0;
  while (d.phase === 'playing') {
    d.update(DT);
    for (const ev of d.events) { if (!ids.has(ev.id)) { ids.add(ev.id); if (ev.k === 'lock') targets.add(ev.side); } }
    for (const sh of d.rail.shots) lastArrive = Math.max(lastArrive, sh.ab * BEAT);
    // B 不動也不開槍；A 把所有來彈（包含鎖定 B 的）打下來
    const p = d.players.A, beat = d.lt / BEAT;
    if (p.ammo === 0) { d.reload('A', 'up'); d.reload('A', 'done'); }
    const shot = d.rail.shots.find((x) => !x.done && beat > x.fb + 0.5);
    if (shot && p.cd <= 0) d.fire('A', ...aimAtWorld(shotAt(shot, beat)));
  }
  assert.deepEqual([...targets].sort(), ['A', 'B'], '雙人輪流被鎖定');
  assert.equal(d.result, 'clear'); assert.equal(d.hp, MAX_HP, '搭檔可代為擊落');
  assert.ok(d.players.A.intercepts >= 8);
  assert.ok(lastArrive <= LEVEL_SEC - 2, `最後兩秒沒有來彈（最後抵達 ${lastArrive} 秒）`);
  console.log(`✓ 雙人：A 攔下 ${d.players.A.intercepts} 顆（含鎖定 B 的），全隊不掉血`);
}

// 8. 排程：同一位玩家的來彈至少隔一秒；隧道（36–40 秒）沒有抵達；街景段落
{
  const arr = RAIL_LEVEL.filter((e) => e.atk).map((e) => e.ab * BEAT).sort((a, b) => a - b);
  for (let i = 1; i < arr.length; i++) assert.ok(arr[i] - arr[i - 1] >= 1, `來彈間隔 ${arr[i - 1]} → ${arr[i]}`);
  assert.ok(!arr.some((t) => t > 36 && t <= 40.5), '隧道段沒有來彈抵達');
  assert.ok(!RAIL_LEVEL.some((e) => e.cb * BEAT >= 14 && e.cb * BEAT < 16), '14–16 秒留給換彈');
  assert.deepEqual([0, 17, 18, 19, 20, 21, 29].map(segmentKind), ['market-1', 'market-3', 'tunnel', 'tunnel', 'bridge', 'market-1', 'station']);
  for (const e of RAIL_LEVEL) { const st = enemyAt(e, e.cb); if (!e.cross) assert.ok(st.pos[2] <= -7 && st.pos[2] >= -13, '攻擊時保持 7–13 m 可視距離'); }
  console.log(`✓ 排程 ${RAIL_LEVEL.length} 筆、來彈 ${arr.length} 顆`);
}
console.log('全部通過');
