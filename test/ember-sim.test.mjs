// 《燼之旅》玩法模擬的回歸測試：移動、碰撞、攻擊時機、隔柱判定、尋路、種族被動、合作與整境流程
import assert from 'node:assert/strict';
import { EmberSim, WORLD, LANTERNS, JOB, ENEMY, REALM1, TICK, contactSeconds, getNav, resolve, segmentBlocked } from '../public/ember/play/sim.js';
import { botInput } from './ember-bot.mjs';

const t0 = Date.now();
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log(`✓ ${name}`); };
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? ''} 期望 ${b}±${eps}，實際 ${a}`);
const run = (sim, sec, each) => { for (let i = 0; i < Math.round(sec / TICK); i++) { each?.(i); sim.tick(); } };

// 建一場已進入戰鬥、沒有敵人的沙盒；race／job 可指定
function sandbox({ race = 0, job = 0, players = 1, seed = 1, invincible = false } = {}) {
  const sim = new EmberSim({ seed, invincible });
  for (let i = 0; i < players; i++) sim.addPlayer('p' + i);
  sim.startJourney();
  for (const p of sim.players.values()) { p.race = race; p.job = job; p.inv = 0; }
  sim.phase = 'fight'; sim.wave = 0; sim.pending = [{}]; // pending 擋住自動換波
  return sim;
}
function foe(sim, type, x, z, extra = {}) {
  const def = ENEMY[type];
  const e = { id: sim.nextId++, type, def, x, z, yaw: 0, kx: 0, kz: 0, hp: def.hp, maxHp: def.hp, state: 'chase', t: 0, cd: 99, stag: 0, flash: 0, target: null, path: null, repath: 0, hitSet: null, seq: null, step: null, p2: false, rainCd: 99, ...extra };
  sim.enemies.push(e);
  return e;
}
const P = (sim, i = 0) => sim.players.get('p' + i);
const put = (p, x, z, yaw = 0) => Object.assign(p, { x, z, yaw, vx: 0, vz: 0 });
const press = (p, key) => { p.input[key]++; };
const insideLantern = (p, r) => LANTERNS.some(([x, z]) => {
  const cx = Math.max(x - 0.405, Math.min(p.x, x + 0.405)), cz = Math.max(z - 0.405, Math.min(p.z, z + 0.405));
  return Math.hypot(p.x - cx, p.z - cz) < r - 1e-6;
});

const kit = await import('../public/ember/kit.js');
test('場地：岩石落點、燈籠與動畫倍率和美術套件 kit.js 一致', () => {
  const env = kit.environment(new kit.T.Group(), 0, { splitLanterns: true });
  assert.equal(env.rocks.length, WORLD.rocks.length);
  env.rocks.forEach((r, i) => { near(r.x, WORLD.rocks[i].x, 1e-9); near(r.z, WORLD.rocks[i].z, 1e-9); near(r.w, WORLD.rocks[i].w, 1e-9); });
  assert.deepEqual(kit.lanterns, LANTERNS);
  assert.equal(env.tops.length, 4, '四座燈籠的上半部各自獨立，可局部淡出');
  kit.swingScale.forEach((s, j) => assert.equal(s, JOB[j].scale, '動畫時間倍率與模擬一致'));
});

test('八方向移動：八個方向速度相同，斜向不會變快，面向跟著轉', () => {
  for (let k = 0; k < 8; k++) {
    const sim = sandbox(); const p = P(sim); put(p, 0.5, 1.5);
    const a = (k * Math.PI) / 4;
    sim.setInput('p0', { mx: Math.sin(a), mz: Math.cos(a) });
    run(sim, 0.3);
    const x0 = p.x, z0 = p.z;
    run(sim, 0.3);
    near(Math.hypot(p.x - x0, p.z - z0), JOB[0].speed * 0.3, 0.02, `方向 ${k * 45}° 的速度`);
    near(Math.atan2(p.x - x0, p.z - z0), Math.atan2(Math.sin(a), Math.cos(a)), 1e-3, '行進方向');
    near(Math.cos(p.yaw - a), 1, 1e-3, '面向');
    assert.ok(p.gait > 0.9 && p.step > 3, `步態與步相有累積 ${p.gait} ${p.step}`);
  }
  // 類比搖桿的任意角度會量化到 45° 的倍數
  const sim = sandbox(); const p = P(sim); put(p, 0, 2);
  sim.setInput('p0', { mx: 0.9, mz: 0.3 });
  run(sim, 0.5);
  near(p.z, 2, 1e-6, '18° 的輸入視為正右');
});

test('碰撞：直撞燈座會停下、腳步停止；斜推會貼邊滑行；不會穿過燈座', () => {
  for (const [lx, lz] of LANTERNS) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const sim = sandbox(); const p = P(sim);
    put(p, lx - dx * 1.2, lz - dz * 1.2);
    sim.setInput('p0', { mx: dx, mz: dz });
    run(sim, 1.5, () => assert.ok(!insideLantern(p, 0.28), '不可進入燈座'));
    near(Math.max(Math.abs(p.x - lx), Math.abs(p.z - lz)), 0.405 + 0.28, 1e-3, '停在燈座邊');
    assert.ok(p.gait < 0.05, `被擋住時步態應歸零，實際 ${p.gait}`);
    const step = p.step; run(sim, 0.5);
    near(p.step, step, 1e-6, '被擋住時步相不再累積');
  }
  const sim = sandbox(); const p = P(sim);
  put(p, -2 - 1.0, 0.2); // 在燈座西側偏南，往東南推
  sim.setInput('p0', { mx: 1, mz: 1 });
  run(sim, 1.2, () => assert.ok(!insideLantern(p, 0.28)));
  assert.ok(p.x > -2 + 0.405 && p.z > 0.405, `應沿邊滑過燈座，實際 (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`);
});

test('場邊與鳥居：走不出庭院；兩柱之間的木道可通行，柱子本身擋人', () => {
  const sim = sandbox(); const p = P(sim);
  put(p, 0, 0); sim.setInput('p0', { mx: 0, mz: -1 });
  run(sim, 3);
  assert.ok(p.z < -7.5, `應能穿過鳥居走上木道，實際 z=${p.z.toFixed(2)}`);
  near(p.z, WORLD.path.z0 + 0.28, 1e-3, '木道盡頭');
  put(p, 5, 0); sim.setInput('p0', { mx: 1, mz: 0 }); run(sim, 2);
  assert.ok(p.x <= WORLD.main.x1 - 0.28 + 1e-6, '東緣');
  put(p, 1.84, -3.5); sim.setInput('p0', { mx: 0, mz: -1 }); run(sim, 2);
  assert.ok(Math.hypot(p.x - 1.84, p.z + 4.72) >= 0.25 + 0.28 - 1e-6 && p.z > -4.6, '門柱擋人');
});

test('閃身：八方向位移一致，無輸入時向後快退，撞到燈座就停，冷卻中不能連閃', () => {
  for (let k = 0; k < 8; k++) {
    const sim = sandbox(); const p = P(sim); put(p, 1, 1.5);
    const a = (k * Math.PI) / 4;
    sim.setInput('p0', { mx: Math.sin(a), mz: Math.cos(a), d: 1 });
    sim.tick(); sim.setInput('p0', { mx: 0, mz: 0, d: 1 });
    run(sim, 0.5);
    near(Math.hypot(p.x - 1, p.z - 1.5), 2.5, 0.08, `方向 ${k * 45}° 的閃身距離`);
  }
  let sim = sandbox(), p = P(sim); put(p, 1, 1.5, 0);
  sim.setInput('p0', { d: 1 }); run(sim, 0.6);
  near(p.z, 1.5 - 2.5, 0.05, '無方向鍵時向後退'); near(p.yaw, 0, 1e-6, '快退保留面向');
  sim.setInput('p0', { d: 2 }); run(sim, 0.1);
  assert.equal(p.state, 'idle', '冷卻中不能再閃');
  sim = sandbox(); p = P(sim); put(p, -2 - 1.2, -1.2); // 對角閃向燈座
  sim.setInput('p0', { mx: 1, mz: 1, d: 1 });
  run(sim, 0.6, () => assert.ok(!insideLantern(p, 0.28), '閃身不可穿過燈座'));
});

test('攻擊時機：四職的接觸時間與動畫一致（0.457／0.614／0.461／0.349 秒）', () => {
  const expected = [0.457, 0.614, 0.461, 0.349];
  for (let job = 0; job < 4; job++) {
    near(contactSeconds(job), expected[job], 0.001, `${job} 的接觸時間常數`);
    const sim = sandbox({ job }); const p = P(sim); put(p, 0, 2, 0);
    const e = foe(sim, 'charger', 0, 2 + 1.3); e.stag = 9;
    press(p, 'a'); sim.setInput('p0', {});
    let at = -1;
    run(sim, 1.2, (i) => { if (at < 0 && (e.hp < e.maxHp || sim.shots.length)) at = i * TICK; });
    assert.ok(at >= 0, `職業 ${job} 應命中或出手`);
    near(at, expected[job], TICK * 1.5, `職業 ${job} 的實際結算時間`);
  }
});

test('劍士：刀刃由左向右掃過，逐一命中；每刀對同一敵人只結算一次', () => {
  const sim = sandbox({ job: 0 }); const p = P(sim); put(p, 0, 1, 0);
  const left = foe(sim, 'imp', -0.6, 2.2, { stag: 9 }), right = foe(sim, 'imp', 0.6, 2.2, { stag: 9 }), back = foe(sim, 'imp', 0, -0.4, { stag: 9 });
  left.hp = right.hp = back.hp = left.maxHp = right.maxHp = back.maxHp = 500;
  p.yaw = 0; p.input.mz = 0; press(p, 'a');
  const when = {};
  run(sim, 1.0, (i) => { for (const [n, e] of [['left', left], ['right', right]]) if (!(n in when) && e.hp < 500) when[n] = i * TICK; });
  assert.ok(when.left < when.right, `左側（-X）應先被掃到：${JSON.stringify(when)}`);
  assert.ok(when.left >= 0.40 - TICK && when.right <= 0.56 + TICK, '命中都落在 0.40 至 0.56 秒的揮出區間');
  assert.equal(left.hp, 500 - JOB[0].dmg); assert.equal(right.hp, 500 - JOB[0].dmg);
  assert.equal(back.hp, 500, '背後的敵人不會被掃到');
});

test('隔柱不傷人：燈座、門柱後的敵人打不到，繞過去就打得到', () => {
  for (let job = 0; job < 4; job++) {
    // 玩家在燈座 (-2,0) 南側，敵人在北側，正對著打
    let sim = sandbox({ job }), p = P(sim); put(p, -2, 0.75, Math.PI);
    let e = foe(sim, 'charger', -2, -0.95, { stag: 9 });
    p.input.mz = -1; sim.tick(); p.input.mz = 0; press(p, 'a');
    run(sim, 2.2);
    assert.equal(e.hp, e.maxHp, `職業 ${job} 不可隔著燈座傷人`);
    // 同樣距離、沒有遮蔽時打得到
    sim = sandbox({ job }); p = P(sim); put(p, 1, 2.2, Math.PI);
    e = foe(sim, 'charger', 1, 2.2 - 1.7, { stag: 9 });
    press(p, 'a'); run(sim, 2.2);
    assert.ok(e.hp < e.maxHp, `職業 ${job} 在空地應命中`);
  }
  // 雙人分居門柱兩側：柱後的敵人不被劍掃到
  const sim = sandbox({ job: 0 }); const p = P(sim); put(p, 2.45, -4.3, 0);
  const e = foe(sim, 'imp', 1.3, -5.15, { stag: 9 });
  assert.ok(segmentBlocked(p.x, p.z, e.x, e.z), '測試站位確實被門柱擋住');
  p.yaw = Math.atan2(e.x - p.x, e.z - p.z); press(p, 'a'); run(sim, 1);
  assert.equal(e.hp, e.maxHp);
});

test('星彈與火彈都會被燈座擋下', () => {
  const sim = sandbox({ job: 2 }); const p = P(sim); put(p, -2, 2.5, Math.PI);
  const e = foe(sim, 'charger', -2, -2.2, { stag: 9 });
  press(p, 'a'); run(sim, 2);
  assert.equal(e.hp, e.maxHp, '星彈應撞在燈座上');
  assert.equal(sim.shots.length, 0);
  // 燈角靈隔著燈座沒有視線，不會白白吐火；有視線時火彈會傷人
  const s2 = sandbox(); const q = P(s2); put(q, -2, 1.2);
  const lamp = foe(s2, 'lamp', -2, -3.5, { cd: 0 });
  run(s2, 0.5);
  assert.notEqual(lamp.state, 'cast', '沒有視線時不出手');
  run(s2, 6, () => { q.x = -2; q.z = 1.2; });
  assert.ok(q.hp < q.maxHp, '繞出視線後火彈命中');
});

test('尋路：敵人繞過燈座追到玩家，途中不進入障礙；路徑穿過鳥居', () => {
  const sim = sandbox({ invincible: true }); const p = P(sim); put(p, -2, 1.0);
  const e = foe(sim, 'imp', -2, -1.2);
  const nav = getNav(e.def.r);
  assert.ok(!nav.clear(e.x, e.z, p.x, p.z), '直線被燈座擋住');
  let reached = false;
  run(sim, 4, () => { put(p, -2, 1.0); assert.ok(!insideLantern(e, e.def.r - 0.02), '敵人不可穿過燈座'); if (Math.hypot(e.x - p.x, e.z - p.z) < 0.9) reached = true; });
  assert.ok(reached, '應繞過燈座到達玩家身邊');
  const path = getNav(0.45).find(0, -7.5, 4, 3);
  assert.ok(path && path.length > 3);
  assert.ok(path.some(([x, z]) => Math.abs(x) < 1.4 && z < -4.6 && z > -5.2), '路徑經過兩柱之間');
  for (const [x, z] of path.slice(0, -1)) { const q = { x, z }; assert.equal(resolve(q, 0.44), 0, `路徑節點 (${x},${z}) 不應在障礙內`); }
  // 首領體型較大，也找得到路
  assert.ok(getNav(ENEMY.guard.r).find(0, -7.5, -4.8, 3.5));
});

test('赤角靈：先有預兆線再突進；撞上燈座會暈眩且此時受傷加重；閃身的無敵幀可躲過', () => {
  let sim = sandbox(); let p = P(sim); put(p, 1.0, 3.0);
  let e = foe(sim, 'charger', 1.0, -1.5, { cd: 0 });
  let sawLine = false, chargedAt = -1;
  run(sim, 1.2, (i) => { put(p, 1.0, 3.0); if (sim.hazards.some((h) => h.kind === 'line')) sawLine = true; if (chargedAt < 0 && e.state === 'charge') chargedAt = i * TICK; });
  assert.ok(sawLine && chargedAt >= 0.7, `突進前應有 0.75 秒預兆，實際 ${chargedAt}`);
  run(sim, 1);
  assert.ok(p.hp === p.maxHp - ENEMY.charger.charge, `站著不動會被撞：hp=${p.hp}`);
  // 誘使撞燈：玩家站在燈座正後方
  sim = sandbox(); p = P(sim); put(p, -2, 0.9);
  e = foe(sim, 'charger', -2, -3.6, { cd: 0, state: 'charge', yaw: 0, hitSet: new Set(), moved: 0 });
  run(sim, 1, () => put(p, -2, 0.9));
  assert.equal(e.state, 'dazed', '撞上燈座應暈眩');
  assert.equal(p.hp, p.maxHp);
  sim.hurtEnemy(e, 20, p); assert.equal(e.hp, e.maxHp - 30, '暈眩時受傷 1.5 倍');
  // 完美閃避
  sim = sandbox(); p = P(sim); put(p, 1, 2, Math.PI);
  e = foe(sim, 'charger', 1, 2 - 1.6, { cd: 0, state: 'charge', yaw: 0, hitSet: new Set(), moved: 0 });
  sim.setInput('p0', { mx: 1, mz: 0, d: 1 });
  run(sim, 0.6);
  assert.equal(p.hp, p.maxHp, '無敵幀內不受傷');
  assert.ok(sim.events.some((v) => v.k === 'perfect'), '記為完美閃避');
});

test('種族被動：人族第三擊回復、森精靈完美閃避後追擊、赤狐閃避後加速、龍裔首次重擊得護盾', () => {
  // 人族
  let sim = sandbox({ race: 0, job: 3 }); let p = P(sim); put(p, 0, 2, 0); p.hp = 50;
  let e = foe(sim, 'guard', 0, 3.6, { cd: 99 });
  for (let i = 0; i < 3; i++) { press(p, 'a'); run(sim, 0.7); }
  assert.equal(p.combo, 3); assert.equal(p.hp, 56, '第三次連續命中回復 6');
  put(p, 0, -2, Math.PI); press(p, 'a'); run(sim, 0.7);
  assert.equal(p.combo, 0, '揮空會中斷連擊');
  // 森精靈
  sim = sandbox({ race: 1, job: 0 }); p = P(sim); put(p, 1, 2, 0);
  e = foe(sim, 'charger', 1, 0.4, { cd: 0, state: 'charge', yaw: 0, hitSet: new Set(), moved: 0 });
  sim.setInput('p0', { mx: 1, mz: 0, d: 1 }); run(sim, 0.7);
  assert.ok(p.homing, '完美閃避後獲得追擊');
  sim.setInput('p0', { mx: 0, mz: 0, d: 1 });
  sim.enemies = []; e = foe(sim, 'guard', p.x - 1.2, p.z - 0.9, { cd: 99 }); p.yaw = 0.3; // 目標在斜後方
  press(p, 'a'); run(sim, 0.8);
  assert.equal(e.hp, e.maxHp - Math.round(JOB[0].dmg * 1.5), '追擊自動轉向目標並加重 1.5 倍');
  assert.ok(!p.homing, '追擊只作用一次');
  // 赤狐族
  sim = sandbox({ race: 2 }); p = P(sim); put(p, -1, 2);
  sim.setInput('p0', { mx: 1, mz: 0, d: 1 }); run(sim, 0.6);
  assert.ok(p.haste > 0);
  const x0 = p.x; run(sim, 0.5);
  near((p.x - x0) / 0.5, JOB[0].speed * 1.35, 0.15, '加速 35%');
  const human = sandbox({ race: 0 }); const h = P(human); human.setInput('p0', { mx: 1, mz: 0, d: 1 }); run(human, 0.6);
  assert.ok(!(h.haste > 0), '其他種族沒有加速');
  // 龍裔
  sim = sandbox({ race: 3 }); p = P(sim);
  assert.equal(sim.hurtPlayer(p, 10, 0, 0), 'hit'); assert.equal(p.hp, 90, '輕擊不觸發');
  p.inv = 0; sim.hurtPlayer(p, 20, 0, 0);
  assert.equal(p.hp, 80, '首次重擊減半'); assert.equal(p.shield, 30);
  p.inv = 0; p.state = 'idle'; sim.hurtPlayer(p, 20, 0, 0);
  assert.equal(p.hp, 80); assert.equal(p.shield, 10, '護盾吸收後續傷害');
  sim.beginStage(); assert.ok(!P(sim).dragonUsed, '每小關重置');
});

test('隨機種族與職業：十六種組合都抽得到；重試沿用、開新旅途重抽；多人各自抽選', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 400; seed++) { const s = new EmberSim({ seed }); s.addPlayer('a'); s.startJourney(); const p = s.players.get('a'); seen.add(p.race * 4 + p.job); }
  assert.equal(seen.size, 16);
  const sim = new EmberSim({ seed: 9 }); sim.addPlayer('a'); sim.addPlayer('b'); sim.addPlayer('c'); sim.addPlayer('d');
  assert.equal(sim.addPlayer('e'), null, '最多四人');
  sim.startJourney();
  const combo = () => [...sim.players.values()].map((p) => p.race * 4 + p.job).join();
  const first = combo();
  assert.ok(new Set(first.split(',')).size > 1, '多人不是同一組');
  sim.phase = 'defeat'; assert.ok(sim.retry()); assert.equal(combo(), first, '重試沿用該趟結果');
  sim.stage = 3; sim.beginStage(); assert.equal(combo(), first, '換關沿用');
  let changed = false; for (let i = 0; i < 5; i++) { sim.startJourney(); if (combo() !== first) changed = true; }
  assert.ok(changed, '開新旅途重新抽選'); assert.equal(sim.stage, 0);
});

test('護法與首領：扇形斬有預兆、躲在燈座後可擋下；首領扇形斬後必接回身斬', () => {
  let sim = sandbox(); let p = P(sim); put(p, 0.5, 2.6);
  let e = foe(sim, 'guard', 0.5, 0.8, { cd: 0, yaw: 0 });
  let fanSeen = 0; run(sim, 0.85, () => { put(p, 0.5, 2.6); if (sim.hazards.some((h) => h.kind === 'fan')) fanSeen++; });
  assert.ok(fanSeen > 40 && p.hp === p.maxHp, '預兆期間不受傷');
  run(sim, 0.2, () => put(p, 0.5, 2.6));
  assert.equal(p.hp, p.maxHp - 20, '預兆結束才結算');
  // 燈座遮蔽
  sim = sandbox(); p = P(sim); put(p, -2, 0.75);
  e = foe(sim, 'guard', -2, -1.2, { cd: 0, yaw: 0 });
  e.seq = [{ kind: 'fan', dur: 0.5, turn: 0, track: 0, arc: 1.9, r: 3, dmg: 20 }]; e.state = 'seq';
  run(sim, 0.7, () => { put(p, -2, 0.75); e.x = -2; e.z = -1.2; });
  assert.equal(p.hp, p.maxHp, '燈座擋下扇形斬');
  // 首領：正面一刀後轉身再一刀，站在背後的人會被第二刀砍到
  sim = sandbox({ players: 2 }); p = P(sim, 0); const q = P(sim, 1);
  e = foe(sim, 'saint', 0, 0, { cd: 0, yaw: 0, target: 'p0' });
  const hold = () => { put(p, 0, 1.8); put(q, 0, -1.8); e.x = 0; e.z = 0; };
  hold(); run(sim, 0.9, hold);
  assert.ok(p.hp < p.maxHp && q.hp === q.maxHp, '第一刀只砍正面');
  run(sim, 0.6, hold);
  assert.ok(q.hp < q.maxHp, '回身斬砍到背後');
  // 半血進入第二階段：召來小角靈，之後會放落楓亂舞
  e.hp = e.maxHp * 0.4; run(sim, 0.2, hold);
  assert.ok(e.p2 && sim.enemies.filter((v) => v.type === 'imp').length === 3, '雙人時召來三隻小角靈');
  sim.enemies = [e]; e.rainCd = 0; let circles = 0; run(sim, 14, () => { hold(); p.hp = q.hp = 100; p.state = q.state = 'idle'; circles = Math.max(circles, sim.hazards.filter((h) => h.kind === 'circle').length); });
  assert.ok(circles >= 2, '第二階段出現落葉圈');
});

test('多人合作：敵人數量與血量隨人數增加；倒地可被隊友扶起；全員倒下才算失敗', () => {
  const count = (n) => { const s = new EmberSim({ seed: 3 }); for (let i = 0; i < n; i++) s.addPlayer('p' + i); s.startJourney(); run(s, 2.4); return s.enemies; };
  const solo = count(1), duo = count(2), four = count(4);
  assert.equal(solo.length, 2); assert.equal(duo.length, 3); assert.equal(four.length, 5);
  assert.ok(duo[0].maxHp > solo[0].maxHp);
  const sim = sandbox({ players: 2 }); const a = P(sim, 0), b = P(sim, 1);
  put(a, 0, 0); put(b, 4, 2); foe(sim, 'imp', -5, -4, { stag: 99 });
  sim.hurtPlayer(a, 999, 0, 0);
  assert.equal(a.state, 'down'); run(sim, 1);
  assert.equal(sim.phase, 'fight', '還有人站著就繼續');
  put(b, 0.6, 0); run(sim, 2.6, () => put(b, 0.6, 0));
  assert.equal(a.state, 'idle', '隊友靠近 2.5 秒後扶起'); assert.equal(a.hp, 40);
  a.inv = 0; b.inv = 0; sim.hurtPlayer(a, 999, 0, 0); sim.hurtPlayer(b, 999, 0, 0); run(sim, 0.1);
  assert.equal(sim.phase, 'defeat');
  sim.setInput('p0', { mx: 1 }); const x = a.x; run(sim, 0.5); assert.equal(a.x, x, '失敗後停住');
  assert.ok(sim.retry()); assert.equal(sim.phase, 'intro'); assert.equal(a.hp, a.maxHp); assert.equal(sim.enemies.length, 0);
  // 途中加入與離開
  const late = sim.addPlayer('late'); assert.ok(late.race >= 0 && late.job >= 0, '途中加入當場抽選');
  sim.removePlayer('late'); assert.equal(sim.players.size, 2);
});

test('整境流程：五個小關全清才生成首領，擊敗首領才通關', () => {
  const sim = new EmberSim({ seed: 5, invincible: true });
  sim.addPlayer('p0'); sim.startJourney();
  const order = [];
  let bossSeenAt = -1;
  for (let i = 0; i < 60 * 900 && sim.phase !== 'victory'; i++) {
    sim.setInput('p0', botInput(sim, 'p0'));
    sim.tick();
    for (const ev of sim.events) if (ev.k === 'stage') order.push(ev.name);
    sim.events.length = 0;
    if (bossSeenAt < 0 && sim.enemies.some((e) => e.type === 'saint')) bossSeenAt = sim.stage;
    assert.ok(sim.stage < 5 || !sim.enemies.length || sim.realmBossOk !== false);
  }
  assert.equal(sim.phase, 'victory', `應通關，停在第 ${sim.stage + 1} 關 ${sim.phase}`);
  assert.deepEqual(order, REALM1.stages.map((s) => s.name));
  assert.equal(order.length, 6, '五個小關加首領');
  assert.equal(bossSeenAt, 5, '首領只在第六場出現');
});

test('公平對戰：電腦操作的四種職業在不作弊下能推進，且敵人確實會造成傷害', () => {
  for (let job = 0; job < 4; job++) {
    let best = -1, hurt = 0;
    for (let seed = 1; seed <= 3; seed++) {
      const sim = new EmberSim({ seed: seed * 7 + job }); sim.addPlayer('p0'); sim.startJourney();
      const p = sim.players.get('p0'); p.job = job;
      for (let i = 0; i < 60 * 600 && sim.phase !== 'victory' && sim.phase !== 'defeat'; i++) {
        sim.setInput('p0', botInput(sim, 'p0')); sim.tick();
        for (const ev of sim.events) if (ev.k === 'hit' && ev.who === 'p') hurt += ev.dmg;
        sim.events.length = 0;
      }
      best = Math.max(best, sim.phase === 'victory' ? 6 : sim.stage);
    }
    assert.ok(best >= 2, `職業 ${job} 至少應打到第三小關，實際最遠第 ${best + 1} 關`);
    assert.ok(hurt > 0, '敵人應能傷到玩家');
    console.log(`    ${['劍士', '重錘衛', '星術師', '槍騎士'][job]}：三趟最遠 ${best >= 6 ? '通關' : `第 ${best + 1} 關`}，共受傷 ${hurt}`);
  }
});

console.log(`燼之旅模擬：${passed} 項通過（${Date.now() - t0} ms）`);
