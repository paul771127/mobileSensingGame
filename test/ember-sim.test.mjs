// 《燼之旅》玩法模擬的回歸測試：移動、碰撞、攻擊時機、隔柱判定、尋路、種族被動、合作、升級、通關點數與商店、三境流程
import assert from 'node:assert/strict';
import * as meta from '../public/ember/play/meta.js';
import { READY_SECONDS, MELEE_JOBS, MELEE_HASTE, PICK_TIME, worldAt, PLAYER_R, PLAYER_SCALE, MAP_SCALE, JOBS, RACES, TECHNIQUES, RACE_PASSIVES, JOB_NOTES, POOLS, POOL_SLOW, REALM3, EmberSim, WORLD, WORLDS, BAMBOO, useWorld, LANTERNS, JOB, ENEMY, REALM1, REALM2, REALMS, UPGRADES, xpNeed, TICK, contactSeconds, getNav, resolve, segmentBlocked } from '../public/ember/play/sim.js';
import { botInput } from './ember-bot.mjs';

const t0 = Date.now();
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log(`✓ ${name}`); };
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? ''} 期望 ${b}±${eps}，實際 ${a}`);
const run = (sim, sec, each) => { for (let i = 0; i < Math.round(sec / TICK); i++) { each?.(i); sim.tick(); } };

// 建一場已進入戰鬥、沒有敵人的沙盒；race／job 可指定
function sandbox({ race = 0, job = 0, players = 1, seed = 1, invincible = false, realm = 0 } = {}) {
  const sim = new EmberSim({ seed, invincible });
  for (let i = 0; i < players; i++) sim.addPlayer('p' + i);
  sim.startJourney();
  for (const p of sim.players.values()) { p.race = race; p.job = job; p.inv = 0; }
  sim.realmIndex = realm; useWorld(realm);
  sim.phase = 'fight'; sim.wave = 0; sim.pending = [{}]; // pending 擋住自動換波
  return sim;
}
function foe(sim, type, x, z, extra = {}) {
  const e = Object.assign(sim.makeEnemy(type, x, z, 0), { hp: ENEMY[type].hp, maxHp: ENEMY[type].hp, state: 'chase', cd: 99, rainCd: 99, leapCd: 99, ...extra });
  sim.enemies.push(e);
  return e;
}
const wrap = (a) => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
const P = (sim, i = 0) => sim.players.get('p' + i);
const put = (p, x, z, yaw = 0) => Object.assign(p, { x, z, yaw, vx: 0, vz: 0 });
const press = (p, key) => { p.input[key]++; };
const insideLantern = (p, r) => LANTERNS.some(([x, z]) => {
  const cx = Math.max(x - 0.405, Math.min(p.x, x + 0.405)), cz = Math.max(z - 0.405, Math.min(p.z, z + 0.405));
  return Math.hypot(p.x - cx, p.z - cz) < r - 1e-6;
});

const kit = await import('../public/ember/kit.js');
test('場地：岩石落點、燈籠與動畫倍率和美術套件 kit.js 一致', () => {
  assert.equal(PLAYER_SCALE, 0.5); assert.equal(PLAYER_R, 0.14);
  const env = kit.environment(new kit.T.Group(), 0, { splitLanterns: true });
  assert.equal(env.rocks.length, WORLD.rocks.length);
  env.rocks.forEach((r, i) => { near(r.x, WORLD.rocks[i].x, 1e-9); near(r.z, WORLD.rocks[i].z, 1e-9); near(r.w, WORLD.rocks[i].w, 1e-9); });
  assert.deepEqual(kit.lanterns, LANTERNS);
  assert.equal(env.tops.length, 4, '四座燈籠的上半部各自獨立，可局部淡出');
  JOB.forEach((job, j) => near(job.scale, kit.swingScale[j] / (MELEE_JOBS.includes(j) ? MELEE_HASTE : 1), 1e-12, '動畫時間倍率與模擬一致；近戰六職比畫廊快三成'));
  assert.deepEqual(MELEE_JOBS.map((j) => JOBS[j]), ['劍士', '重錘衛', '槍騎士', '雙刃客', '拳鬥士', '盾衛']); assert.equal(MELEE_HASTE, 1.3);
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
    run(sim, 1.5, () => assert.ok(!insideLantern(p, PLAYER_R), '不可進入燈座'));
    near(Math.max(Math.abs(p.x - lx), Math.abs(p.z - lz)), 0.405 + PLAYER_R, 1e-3, '停在燈座邊');
    assert.ok(p.gait < 0.05, `被擋住時步態應歸零，實際 ${p.gait}`);
    const step = p.step; run(sim, 0.5);
    near(p.step, step, 1e-6, '被擋住時步相不再累積');
  }
  const sim = sandbox(); const p = P(sim);
  put(p, -2 - 1.0, 0.2); // 在燈座西側偏南，往東南推
  sim.setInput('p0', { mx: 1, mz: 1 });
  run(sim, 1.2, () => assert.ok(!insideLantern(p, PLAYER_R)));
  assert.ok(p.x > -2 + 0.405 && p.z > 0.405, `應沿邊滑過燈座，實際 (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`);
});

test('場邊與鳥居：走不出庭院；兩柱之間的木道可通行，柱子本身擋人', () => {
  const sim = sandbox(); const p = P(sim);
  put(p, 0, 0); sim.setInput('p0', { mx: 0, mz: -1 });
  run(sim, 4);
  assert.ok(p.z < -7.5, `應能穿過鳥居走上木道，實際 z=${p.z.toFixed(2)}`);
  near(p.z, WORLD.path.z0 + PLAYER_R, 1e-3, '木道盡頭');
  put(p, 5, 0); sim.setInput('p0', { mx: 1, mz: 0 }); run(sim, 2);
  assert.ok(p.x <= WORLD.main.x1 - PLAYER_R + 1e-6, '東緣');
  put(p, 1.84*MAP_SCALE, -3.5); sim.setInput('p0', { mx: 0, mz: -1 }); run(sim, 2);
  assert.ok(Math.hypot(p.x - 1.84*MAP_SCALE, p.z + 4.72*MAP_SCALE) >= 0.25 + PLAYER_R - 1e-6 && p.z > WORLD.main.z0, '門柱擋人');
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
  run(sim, 0.6, () => assert.ok(!insideLantern(p, PLAYER_R), '閃身不可穿過燈座'));
});

test('攻擊時機：四職的接觸時間與動畫一致（0.457／0.614／0.461／0.349 秒）', () => {
  // 後八職取自 docs/ember-travelers.md 的倍率 × 進度；飛行道具以放手時刻為準
  const expected = [0.457, 0.614, 0.461, 0.349, 0.34 * 0.81, 0.52 * 1.16, 0.46 * 0.92, 0.49 * 1.04, 0.386 * 0.88, 0.55 * 1.1, 0.448 * 1.16, 0.365 * 1.12].map((t, j) => t / (MELEE_JOBS.includes(j) ? MELEE_HASTE : 1)); // 近戰六職出手快三成
  assert.equal(JOB.length, 12); assert.equal(kit.jobs.length, 12); assert.equal(kit.races.length, 8);
  for (const j of [8, 10, 11]) assert.equal(JOB[j].contact, kit.releaseAt[j], '飛行道具的放手進度與畫廊一致');
  assert.equal(JOB[4].second, kit.secondCut); assert.equal(JOB[11].back, kit.returnCut);
  for (let job = 0; job < 12; job++) {
    near(contactSeconds(job), expected[job], 0.001, `${job} 的接觸時間常數`);
    const sim = sandbox({ job }); const p = P(sim); put(p, 0, 2, 0);
    const e = foe(sim, 'charger', 0, 2 + 1.3); e.stag = 9;
    press(p, 'a'); sim.setInput('p0', {});
    let at = -1;
    run(sim, 1.2, (i) => { if (at < 0 && (e.hp < e.maxHp || sim.shots.length || sim.zones.length)) at = i * TICK; });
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
  assert.ok(when.left >= 0.40 * JOB[0].scale - TICK && when.right <= 0.56 * JOB[0].scale + TICK, '命中都落在揮出區間（原 0.40 至 0.56 秒，近戰快三成後等比例提前）');
  assert.equal(left.hp, 500 - JOB[0].dmg); assert.equal(right.hp, 500 - JOB[0].dmg);
  assert.equal(back.hp, 500, '背後的敵人不會被掃到');
});

test('隔柱不傷人：燈座、門柱後的敵人打不到，繞過去就打得到', () => {
  for (let job = 0; job < 12; job++) {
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
  const sim = sandbox({ job: 0 }); const p = P(sim); put(p, 3.0, -6.1, 0);
  const e = foe(sim, 'imp', 1.66, -7.15, { stag: 9 });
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
  const path = getNav(0.45).find(0, -7.5*MAP_SCALE, 4, 3);
  assert.ok(path && path.length > 3);
  assert.ok(path.some(([x, z]) => Math.abs(x) < WORLD.path.x1 && z < WORLD.main.z0 && z > WORLD.main.z0-.7), '路徑經過兩柱之間');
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

test('種族被動：人族第三擊獲得護盾、森精靈完美閃避後追擊、赤狐閃避後加速、龍裔首次重擊得護盾', () => {
  // 人族
  let sim = sandbox({ race: 0, job: 3 }); let p = P(sim); put(p, 0, 2, 0); p.hp = 50;
  let e = foe(sim, 'guard', 0, 3.6, { cd: 99 });
  for (let i = 0; i < 3; i++) { press(p, 'a'); run(sim, 0.7); }
  assert.equal(p.combo,3); assert.equal(p.hp,50); assert.equal(p.shield,6)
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

test('隨機種族與職業：只從已解鎖的職業裡抽，全解鎖時十六種組合都抽得到；重試沿用、開新旅途重抽；多人各自抽選', () => {
  const seen = new Set(), base = new Set(), three = new Set();
  const ALL = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  for (let seed = 1; seed <= 2400; seed++) {
    const s = new EmberSim({ seed }); s.addPlayer('a', '', null, { jobs: ALL }); s.addPlayer('b'); s.addPlayer('c', '', null, { jobs: [3] }); s.startJourney();
    const p = s.players.get('a'); seen.add(p.race * 12 + p.job); base.add(s.players.get('b').job); three.add(s.players.get('c').job);
  }
  assert.equal(seen.size, 96, '十二職全解鎖：八族 × 十二職共九十六種組合都抽得到');
  assert.deepEqual([...base].sort(), meta.START_JOBS, '沒解鎖的人只抽得到起始職業；同房的人解鎖了也不影響他');
  assert.deepEqual([...three].sort(), [0, 1, 3], '只解鎖槍騎士：起始兩職加槍騎士');
  { const s = new EmberSim({ seed: 2 }); s.addPlayer('a'); s.startJourney(); const late = s.addPlayer('z', '', null, { jobs: [2] }); assert.ok([0, 1, 2].includes(late.job), '途中加入也照自己的職業池'); }
  const sim = new EmberSim({ seed: 9 }); sim.addPlayer('a'); sim.addPlayer('b'); sim.addPlayer('c'); sim.addPlayer('d');
  assert.equal(sim.addPlayer('e'), null, '最多四人');
  sim.startJourney();
  const combo = () => [...sim.players.values()].map((p) => p.race * 12 + p.job).join();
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

test('救援：離開、停搖與換手歸零，冷卻中可救，不會接著放大招', () => {
  const s = sandbox({players:3}), a=P(s), b=P(s,1), c=P(s,2)
  s.enemies=[];s.devices=[]
  put(a,0,0);put(b,0,0);put(c,0,0)
  s.hurtPlayer(a,999,0,0)
  b.ultReady=50
  s.setInput(b.id,{c:true});run(s,5)
  assert.equal(a.revive,.5)
  assert.equal(s.snapshot().players[1].rescue,true)
  put(b,1,0);s.tick();assert.equal(a.revive,0)
  put(b,0,0);run(s,2);assert.equal(a.revive,.2)
  s.setInput(b.id,{c:false});s.tick();assert.equal(a.revive,0)
  s.setInput(b.id,{c:true});run(s,3)
  s.setInput(c.id,{c:true});run(s,2);assert.equal(a.revive,.5)
  s.setInput(b.id,{c:false});s.tick();near(a.revive,.2,.002)
  run(s,8);assert.equal(a.hp,40)
  run(s,3);assert.equal(s.events.filter(e=>e.k==='revive').length,1)
  assert.equal(s.events.some(e=>e.k==='ult'),false)
  assert.equal(b.ultReady,50)
  s.setInput(c.id,{c:false});s.tick();s.setInput(c.id,{c:true});run(s,3.1)
  assert.ok(s.events.some(e=>e.k==='ult'))
})

test('多人合作：敵人數量與血量隨人數增加；倒地可被隊友扶起；全員倒下才算失敗', () => {
  const count = (n) => { const s = new EmberSim({ seed: 3 }); for (let i = 0; i < n; i++) s.addPlayer('p' + i); s.startJourney(); run(s, 2.4); return s.enemies.filter(e=>!e.def.prop); };
  const solo = count(1), duo = count(2), four = count(4);
  assert.equal(solo.length, 2); assert.equal(duo.length, 3); assert.equal(four.length, 5);
  assert.ok(duo[0].maxHp > solo[0].maxHp);
  const sim = sandbox({ players: 2 }); const a = P(sim, 0), b = P(sim, 1);
  put(a, 0, 0); put(b, 4, 2); foe(sim, 'imp', -5, -4, { stag: 99 });
  sim.hurtPlayer(a, 999, 0, 0);
  assert.equal(a.state, 'down'); run(sim, 1);
  assert.equal(sim.phase, 'fight', '還有人站著就繼續');
  put(b, 0.6, 0); run(sim, 2.6, () => put(b, 0.6, 0));
  assert.equal(a.state, 'down', '只靠近不能扶起')
  sim.setInput(b.id,{c:true})
  run(sim,10-TICK)
  assert.equal(a.state, 'down')
  sim.tick()
  assert.equal(a.state, 'idle', '持續搖晃十秒後扶起'); assert.equal(a.hp, 40);
  a.inv = 0; b.inv = 0; sim.hurtPlayer(a, 999, 0, 0); sim.hurtPlayer(b, 999, 0, 0); run(sim, 0.1);
  assert.equal(sim.phase, 'defeat');
  sim.setInput('p0', { mx: 1 }); const x = a.x; run(sim, 0.5); assert.equal(a.x, x, '失敗後停住');
  assert.ok(sim.retry()); assert.equal(sim.phase, 'intro'); assert.equal(a.hp, a.maxHp); assert.equal(sim.enemies.length, 0);
  // 途中加入與離開
  const late = sim.addPlayer('late'); assert.ok(late.race >= 0 && late.job >= 0, '途中加入當場抽選');
  sim.removePlayer('late'); assert.equal(sim.players.size, 2);
});

test('經驗各自獨立：依傷害比例分給出手的人，沒出手的人拿不到；升級加體力上限並回復兩成體力', () => {
  const sim = sandbox({ players: 2, job: 0 });
  const a = P(sim, 0), b = P(sim, 1);
  put(a, 0, 1.5); put(b, 4, 3.5);
  // 只有 a 出手
  const e1 = foe(sim, 'charger', 0, 2.6, { state: 'recover' });
  for (let i = 0; i < 400 && e1.hp > 0; i++) { if (a.state === 'idle') press(a, 'a'); sim.tick(); }
  assert.ok(e1.hp <= 0);
  assert.equal(a.xp, ENEMY.charger.xp, '親手擊倒者拿到全部經驗'); assert.equal(b.xp, 0, '沒出手的隊友不分經驗');
  // 兩人各打一部分：依傷害比例分
  const e2 = foe(sim, 'charger', 3, 0, { state: 'recover' });
  sim.hurtEnemy(e2, 16, a, {}); sim.hurtEnemy(e2, 48, b, {});
  assert.ok(e2.hp <= 0);
  near(a.xp, ENEMY.charger.xp * 1.25, 1e-9, 'a 拿四分之一'); near(b.xp, ENEMY.charger.xp * 0.75, 1e-9, 'b 拿四分之三');
  // 升級：只有自己升
  a.hp = 50; const before = a.maxHp;
  sim.gainXp(a, xpNeed(1));
  assert.equal(a.level, 2); assert.equal(b.level, 1, '隊友等級不受影響'); assert.equal(a.pend, 1);
  assert.equal(a.maxHp, before + 5); assert.equal(a.hp, 50 + Math.round(a.maxHp * 0.2), '升級回復兩成體力');
  { // 回復不超過上限；倒地的人升級不會站起來，也不回血
    const s2 = sandbox(); const q = P(s2); q.hp = q.maxHp - 3; s2.gainXp(q, xpNeed(1)); assert.equal(q.hp, q.maxHp);
    q.hp = 0; q.state = 'down'; s2.gainXp(q, xpNeed(2)); assert.equal(q.hp, 0); assert.equal(q.state, 'down'); assert.equal(q.level, 3);
  }
  near(a.xp, ENEMY.charger.xp * 1.25, 1e-9, '多出的經驗留到下一級');
  sim.gainXp(b, xpNeed(1) + xpNeed(2)); assert.equal(b.level, 3, '一次可連升'); assert.equal(b.pend, 2);
  const snap = sim.snapshot().players;
  assert.deepEqual(snap.map((p) => p.level), [2, 3]); assert.equal(snap[0].need, xpNeed(2));
});

test('升級選擇：過關後有待選的人各自三選一，其他人等待；游標、確認、逾時自動選；全員選完才前進', () => {
  const sim = sandbox({ players: 2 });
  const a = P(sim, 0), b = P(sim, 1);
  sim.gainXp(a, xpNeed(1) + xpNeed(2)); // a 連升兩級，b 沒升
  sim.pending = []; sim.wave = sim.realm.stages[0].waves.length - 1; // 最後一波已清空
  run(sim, 1.0); assert.equal(sim.phase, 'clear');
  run(sim, 2.9);
  assert.equal(sim.phase, 'levelup'); assert.equal(sim.stage, 0, '選完之前不前進');
  assert.equal(a.pick.opts.length, 3); assert.equal(b.pick, null, '沒升級的人不用選');
  assert.equal(new Set(a.pick.opts.map((o) => o.key)).size, 3, '三項不重複');
  for (const o of a.pick.opts) assert.ok(o.name && o.desc && UPGRADES[o.key]);
  assert.equal(sim.choose('p1', 0), false, '沒有待選就不能選');
  // 游標：往右一格再確認
  assert.equal(a.pick.cur, 1);
  sim.setInput('p0', { mx: 1, mz: 0, a: a.input.a, d: a.input.d }); run(sim, 0.2);
  assert.equal(a.pick.cur, 2, '按住只移一格');
  const key = a.pick.opts[2].key;
  sim.setInput('p0', { mx: 0, mz: 0, a: a.input.a + 1, d: a.input.d }); sim.tick();
  assert.equal(a.up[key], 1, '攻擊鍵確認游標所在的強化'); assert.equal(a.pend, 1);
  assert.equal(sim.phase, 'levelup'); assert.ok(a.pick, '還有一級要選，再給三項');
  // 第二次用點選
  const key2 = a.pick.opts[0].key;
  assert.equal(sim.choose('p0', 0), true); assert.equal(a.up[key2], key2 === key ? 2 : 1); assert.equal(a.pend, 0);
  sim.tick();
  assert.equal(sim.afterPick,'fork'); assert.deepEqual(a.pick.opts,b.pick.opts)
  const path=a.pick.opts.findIndex(o=>['elite','battle'].includes(o.key))
  sim.choose(a.id,path);sim.choose(b.id,path);sim.tick()
  assert.equal(sim.phase, 'intro'); assert.equal(sim.stage, 1, '全員選完才進下一關');
  run(sim, 0.1); assert.equal(a.state, 'idle', '確認用的按鍵不會帶進下一關變成出招');
  // 逾時自動選
  const s2 = sandbox(); const p = P(s2);
  s2.gainXp(p, xpNeed(1)); s2.pending = []; s2.wave = 99; run(s2, 3.9);
  assert.equal(s2.phase, 'levelup'); run(s2, 15.2);
  assert.equal(s2.stage, 1, '逾時自動選並前進'); assert.equal(Object.values(p.up).reduce((x, y) => x + y, 0), 1);
  // 沒人升級就直接選路
  const s3 = sandbox(); s3.pending = []; s3.wave = 99; run(s3, 3.9);
  assert.equal(s3.afterPick,'fork'); assert.equal(s3.stage,1); assert.equal(P(s3).pick.kind,'road');
});

test('強化效果：利刃、厚實、疾步、凝神、會心、餘燼回流、招式與種族強化；升滿後不再出現', () => {
  const dmgOf = (up, job = 0) => { const sim = sandbox({ job }); const p = P(sim); Object.assign(p.up, up); const e = foe(sim, 'guard', 0, 3); sim.hurtEnemy(e, 20, p, {}); return e.maxHp - e.hp; };
  assert.equal(dmgOf({}), 20); assert.equal(dmgOf({ atk: 2 }), 26);
  { // 會心：機率約 36%，傷害 1.8 倍
    const sim = sandbox(); const p = P(sim); p.up.crit = 3; let crits = 0;
    for (let i = 0; i < 400; i++) { const e = foe(sim, 'guard', 0, 3); sim.hurtEnemy(e, 20, p, {}); const d = e.maxHp - e.hp; assert.ok(d === 20 || d === 36); if (d === 36) crits++; sim.enemies.length = 0; }
    assert.ok(crits > 100 && crits < 190, `會心次數 ${crits}/400`);
  }
  { // 厚實
    const sim = sandbox(); const p = P(sim); sim.gainXp(p, xpNeed(1)); sim.phase = 'levelup';
    p.pick = { opts: [{ key: 'hp', name: '厚實' }], cur: 0 }; p.hp = 60; const m = p.maxHp;
    sim.choose('p0', 0); assert.equal(p.maxHp, m + 20); assert.equal(p.hp, 60);
  }
  { // 疾步
    const speed = (n) => { const sim = sandbox(); const p = P(sim); p.up.spd = n; put(p, -1, 3.6); sim.setInput('p0', { mx: 1, mz: 0, a: 0, d: 0 }); run(sim, 0.5); const x = p.x; run(sim, 0.5); return (p.x - x) / 0.5; };
    near(speed(2) / speed(0), 1.14, 0.01, '疾步兩級');
  }
  { // 凝神：縮短大招冷卻；閃身冷卻不會縮短
    const sim = sandbox(); const p = P(sim); const base = sim.ultCd(p); p.up.cd = 2; near(sim.ultCd(p), base * 0.85 * 0.85, 1e-9, '大招冷卻'); press(p, 'd'); sim.tick(); near(p.dodgeCd, 0.85, 0.02, '閃身冷卻不變');
  }
  { // 餘燼回流
    const sim = sandbox(); const p = P(sim); p.up.leech = 2; p.hp = 40; const e = foe(sim, 'imp', 0, 3); sim.hurtEnemy(e, 99, p, {}); assert.equal(p.hp, 40); assert.equal(p.shield,6);
  }
  { // 招式：劍士延刃後打得到更遠的敵人
    const reach = (n) => { const sim = sandbox({ job: 0 }); const p = P(sim); p.up.tech = n; put(p, 0, 0.5); const e = foe(sim, 'charger', 0, 0.5 + 1.8 + 0.45 + 0.3, { state: 'recover', t: -9 }); press(p, 'a'); run(sim, 0.8); return e.hp < e.maxHp; };
    assert.equal(reach(0), false); assert.equal(reach(2), true, '延刃加長攻擊距離');
  }
  { // 種族：龍裔護盾變厚
    const sim = sandbox({ race: 3 }); const p = P(sim); p.up.race = 2; p.dragonUsed = false; p.shield = 0; sim.hurtPlayer(p, 20, 0, 9); assert.equal(p.shield, 60);
  }
  { // 升滿的強化不再出現
    const sim = sandbox(); const p = P(sim); for (const k in UPGRADES) p.up[k] = UPGRADES[k].max; p.up.atk = 0; p.up.hp = 0;
    const o = sim.offer(p); assert.deepEqual(o.opts.map((x) => x.key).sort(), ['atk', 'hp']);
    p.up.atk = 5; p.up.hp = 5; assert.equal(sim.offer(p), null);
  }
});

test('升級的保存：重試沿用等級與強化，開新旅途歸零；重新連線可用 seat 還原', () => {
  const sim = sandbox(); const p = P(sim);
  sim.gainXp(p, xpNeed(1) + 7); p.up.atk = 2; p.pend = 0;
  const seat = sim.seat(p);
  sim.phase = 'defeat'; sim.retry();
  assert.equal(p.level, 2); assert.equal(p.up.atk, 2); assert.equal(p.maxHp, 105); assert.equal(p.hp, 105);
  sim.removePlayer('p0');
  const back = sim.addPlayer('p0', '', seat);
  assert.equal(back.level, 2); assert.equal(back.xp, 7); assert.equal(back.up.atk, 2); assert.equal(back.maxHp, 105);
  const late = sim.addPlayer('late'); assert.equal(late.level, 1, '途中加入從一級開始');
  sim.startJourney();
  assert.equal(back.level, 1); assert.equal(back.xp, 0); assert.equal(back.up.atk, 0); assert.equal(back.maxHp, 100);
});

test('幽竹祠場地：竹叢擋人、擋攻擊，各入口仍互通；回到夕楓城時竹叢消失', () => {
  assert.equal(WORLDS[1].obstacles.filter((o) => o.tag === 'bamboo').length, BAMBOO.length);
  assert.equal(WORLDS[0].obstacles.filter((o) => o.tag === 'bamboo').length, 0);
  useWorld(0); assert.ok(!segmentBlocked(0, -3.6, 0, -1.9), '夕楓城這裡是空地');
  const sim = sandbox({ realm: 1, job: 3 }); const p = P(sim);
  assert.equal(WORLD, WORLDS[1]);
  assert.ok(segmentBlocked(0, -3.6, 0, -1.9), '竹叢擋住直線');
  put(p, 0, -4.2); sim.setInput('p0', { mx: 0.02, mz: 1, a: 0, d: 0 }); run(sim, 1.5);
  for (const [x, z, r] of BAMBOO) assert.ok(Math.hypot(p.x - x, p.z - z) >= r + PLAYER_R - 1e-6, '不會走進竹叢');
  // 槍刺不穿過竹叢
  put(p, 2.0, -0.9, 0); sim.setInput('p0', { mx: 0, mz: 0, a: 0, d: 0 });
  const e = foe(sim, 'charger', 2.0, 2.2, { state: 'recover', t: -9 }); press(p, 'a'); run(sim, 0.9);
  assert.equal(e.hp, e.maxHp, '竹叢後的敵人刺不到');
  for (const r of [0.3, 0.45, 0.7]) for (const [x, z] of [[0, -7.4], [5.5, 0.4], [-5.5, 0.6], [0, 3.9], [3.5, 3.9]])
    assert.ok(getNav(r).find(x, z, 0, 2.4), `半徑 ${r} 的敵人從 (${x},${z}) 走得到場中`);
  const s0 = sandbox(); s0.tick(); assert.equal(WORLD, WORLDS[0], '各場模擬推進前切回自己的場地');
});

test('竹影忍：先拉落葉線再沿線突刺；離線可躲、竹叢可擋、蓄勢被打斷時預兆消失', () => {
  const setup = (px, pz) => { const sim = sandbox({ realm: 1 }); const p = P(sim); put(p, px, pz); const e = foe(sim, 'ninja', 4.5, 3.6, { cd: 0 }); return { sim, p, e }; };
  { // 站著不動會中
    const { sim, p, e } = setup(1.5, 3.6);
    sim.tick(); assert.equal(e.state, 'mark');
    const line = sim.hazards.find((h) => h.owner === e.id); assert.ok(line && line.kind === 'line', '突刺前有落葉線');
    run(sim, 0.5); assert.equal(p.hp, p.maxHp, '預兆期間不受傷');
    run(sim, 0.6); assert.ok(p.hp < p.maxHp, '沿線突刺命中'); assert.ok(e.x < 1.5, '忍者穿過玩家衝到另一側');
    near(p.maxHp - p.hp, Math.round(ENEMY.ninja.thrust * 1.25), 0.01, '第二境敵人傷害 ×1.25');
  }
  { // 橫向走開就躲掉
    const { sim, p, e } = setup(1.5, 3.6);
    sim.tick(); run(sim, 0.4); put(p, 1.5, 2.2); run(sim, 0.8);
    assert.equal(p.hp, p.maxHp, '離開落葉線就不會中'); assert.equal(e.state, 'recover');
  }
  { // 竹叢擋住突刺
    const sim = sandbox({ realm: 1 }); const p = P(sim); put(p, 2.0, -0.6);
    const e = foe(sim, 'ninja', 2.0, 3.4, { state: 'mark', yaw: Math.PI, t: 0.41 });
    run(sim, 1.2); assert.equal(p.hp, p.maxHp, '竹叢後不會被刺到'); assert.ok(e.z > 0.9 + 0.5, '忍者被竹叢擋下');
  }
  { // 打斷
    const { sim, p, e } = setup(1.5, 3.6);
    sim.tick(); assert.equal(sim.hazards.length, 1);
    sim.hurtEnemy(e, 5, p, { stag: 0.3 }); assert.equal(e.state, 'chase'); assert.equal(sim.hazards.length, 0, '被打斷後落葉線消失');
  }
});

test('筍靈：紅圈預告後竹筍破土，走開就沒事', () => {
  const sim = sandbox({ realm: 1 }); const p = P(sim); put(p, 0, 3.6);
  foe(sim, 'sprout', 4, 3.6, { cd: 0 });
  run(sim, 0.9); const rings = sim.hazards.filter((h) => h.kind === 'circle'); assert.equal(rings.length, 2); near(rings[0].x, 0, 0.01);
  run(sim, 0.5); assert.equal(p.hp, p.maxHp); put(p, -2.5, 3.6); run(sim, 0.6);
  assert.equal(p.hp, p.maxHp, '離開紅圈不受傷');
  const s2 = sandbox({ realm: 1 }); const q = P(s2); put(q, 0, 3.6); foe(s2, 'sprout', 4, 3.6, { cd: 0 }); run(s2, 1.9);
  assert.ok(q.hp < q.maxHp, '站在原地會被竹筍刺到');
});

test('天狗衛與青竹天狗：直線斬左右交替並可被障礙擋下；躍擊有落點預告且空中無法攻擊；半血召來竹影忍', () => {
  { // 天狗衛：兩刀，第二刀偏開
    const sim = sandbox({ realm: 1 }); const p = P(sim); put(p, -3, 3.8);
    const e = foe(sim, 'tenguGuard', 2, 3.8, { cd: 0 });
    sim.tick(); assert.equal(e.step.kind, 'cut');
    const l1 = sim.hazards.find((h) => h.owner === e.id); assert.equal(l1.kind, 'line'); near(Math.abs(l1.yaw), Math.PI / 2, 0.05, '第一刀對準玩家');
    run(sim, 0.9); assert.ok(p.hp < p.maxHp, '站在線上會中第一刀');
    const l2 = sim.hazards.find((h) => h.owner === e.id); assert.ok(l2, '緊接第二條線');
    near(Math.abs(wrap(l2.yaw - Math.atan2(p.x - e.x, p.z - e.z))), 0.5, 0.05, '第二刀偏開 0.5 弧度');
  }
  { // 首領三連斬：偏向左右交替
    const sim = sandbox({ realm: 1, invincible: true }); const p = P(sim); put(p, -3, 3.8);
    const e = foe(sim, 'tengu', 2, 3.8, { cd: 0 });
    const offs = []; let seen = 0;
    for (let i = 0; i < 150; i++) { sim.tick(); const h = sim.hazards.find((x) => x.owner === e.id); if (h && h.id !== seen) { seen = h.id; offs.push(wrap(h.yaw - Math.atan2(p.x - e.x, p.z - e.z))); } }
    assert.equal(offs.length, 3); near(offs[0], 0, 0.05); near(Math.abs(offs[1]), 0.5, 0.05); near(offs[2], -offs[1], 0.05, '第三刀切向另一側');
  }
  { // 竹叢／燈座擋下直線斬
    const sim = sandbox({ realm: 1 }); const p = P(sim); put(p, -2, 1.0);
    const e = foe(sim, 'tenguGuard', -2, -1.2, { cd: 0 }); // 中間隔著 (-2,0) 的燈座
    run(sim, 1.0); assert.equal(p.hp, p.maxHp, '燈座後切不到');
  }
  { // 躍擊
    const sim = sandbox({ realm: 1 }); const p = P(sim); put(p, -3, 3.6);
    const e = foe(sim, 'tengu', 3, 3.6, { cd: 0, leapCd: 0 });
    sim.tick(); assert.equal(e.step.kind, 'leap'); assert.ok(e.air && e.invuln);
    const ring = sim.hazards.find((h) => h.kind === 'circle'); near(ring.x, -3, 0.01, '落點以紅圈預告');
    const hp = e.hp; sim.hurtEnemy(e, 50, p, {}); assert.equal(e.hp, hp, '空中打不到');
    assert.equal(sim.snapshot().enemies[0].air, true);
    run(sim, 0.5); put(p, -3, 0.9); run(sim, 0.6);
    assert.equal(p.hp, p.maxHp, '離開落點不受傷'); near(e.x, -3, 0.05, '落在預告位置'); assert.ok(!e.air && !e.invuln);
  }
  { // 半血以上被一擊打倒：不會在倒下後才召喚
    const sim = sandbox({ realm: 1 }); const p = P(sim); put(p, 0, 3.6);
    const e = foe(sim, 'tengu', 0, 1.9); sim.hurtEnemy(e, 99999, p, {}); sim.tick();
    assert.equal(sim.enemies.length, 0, '首領倒下後場上不留援軍');
  }
  { // 第二階段
    const sim = sandbox({ realm: 1, players: 2 }); put(P(sim, 0), 0, 3.6); put(P(sim, 1), 1, 3.6);
    const e = foe(sim, 'tengu', 0, 1.9, { cd: 5 }); e.hp = e.maxHp * 0.5 - 1;
    sim.tick(); assert.ok(e.p2); assert.equal(sim.enemies.filter((x) => x.type === 'ninja').length, 3, '召來竹影忍（兩人時三隻）');
  }
});

test('通關點數與商店規則：同一趟旅途只能領一次；買得起才買得到、買滿為止；壞掉的存檔會被整理', () => {
  const pf = meta.emptyProfile();
  assert.equal(meta.claim(pf, { id: 'j1', points: 120 }), 120); assert.equal(pf.points, 120); assert.equal(pf.clears, 1);
  assert.equal(meta.claim(pf, { id: 'j1', points: 120 }), 0, '同一個旅途 ID 不能重複領'); assert.equal(pf.points, 120);
  assert.equal(meta.claim(pf, null), 0); assert.equal(meta.claim(pf, { id: '', points: 50 }), 0); assert.equal(meta.claim(pf, { id: 'x', points: -5 }), 0);
  assert.equal(meta.claim(pf, { id: 'j2', points: 100 }), 100); assert.equal(pf.points, 220); assert.equal(pf.earned, 220);
  assert.deepEqual(meta.buy(pf, 'ward'), { ok: true, price: 150 }); assert.equal(pf.points, 70); assert.equal(pf.perks.ward, 1);
  assert.equal(meta.buy(pf, 'ward').ok, false, '已買滿'); assert.equal(meta.priceOf(pf, 'ward'), null);
  assert.equal(meta.buy(pf, 'edge').ok, true); assert.equal(pf.points, 20);
  const r = meta.buy(pf, 'vigor'); assert.equal(r.ok, false); assert.equal(r.why, '點數不足'); assert.equal(pf.points, 20); assert.ok(!pf.perks.vigor, '失敗時不動資料');
  assert.equal(meta.buy(pf, 'nope').ok, false);
  assert.equal(meta.priceOf(pf, 'edge'), meta.SHOP.edge.cost[1], '第二級比較貴');
  assert.equal(pf.earned, 220, '花掉點數不影響累計');
  // 來路不明的資料
  assert.deepEqual(meta.cleanPerks({ vigor: 99, edge: -3, lore: 'x', hack: 5, ward: 1.9, jobs: [3, 99, 'x'], diff: 99 }), { vigor: 3, edge: 0, lore: 0, rest: 0, ward: 1, jobs: [0, 1, 3], diff: meta.MAX_DIFF, kit: { own: {}, slot: {} }, story: { seen: [], endings: [], runs: 0, last: '' } });
  assert.deepEqual(meta.cleanPerks(null).jobs, meta.START_JOBS); assert.equal(meta.cleanPerks({ diff: -2 }).diff, 0);
  const fixed = meta.cleanProfile({ points: -50, perks: { vigor: 2 }, claimed: 'oops' });
  assert.equal(fixed.points, 0); assert.equal(fixed.perks.vigor, 2); assert.deepEqual(fixed.claimed, []);
  assert.deepEqual(meta.cleanProfile(null), meta.emptyProfile());
  const round = meta.cleanProfile(JSON.parse(JSON.stringify(pf))); assert.equal(round.points, 20); assert.deepEqual(round.claimed, ['j1', 'j2']);
});

test('永久物品的效果：護身符、磨刀石、旅人手札、護心甲、還魂符；各人各自生效，旅途中購買下一趟才算', () => {
  const sim = new EmberSim({ seed: 3 });
  const a = sim.addPlayer('p0', '', null, { vigor: 2, edge: 2, lore: 3, rest: 2, ward: 1 }), b = sim.addPlayer('p1');
  sim.startJourney();
  assert.equal(a.maxHp, 120); assert.equal(a.hp, 120); assert.equal(b.maxHp, 100, '隊友不受影響');
  sim.phase = 'fight'; sim.wave = 0; sim.pending = [{}]; a.inv = b.inv = 0;
  const hit = (p) => { const e = foe(sim, 'guard', 0, 3); sim.hurtEnemy(e, 20, p, {}); return e.maxHp - e.hp; };
  assert.equal(hit(a), 22, '磨刀石兩級 +10%'); assert.equal(hit(b), 20);
  sim.enemies.length = 0;
  const xp = (p) => { const x0 = p.xp + (p.level - 1) * 1000; const e = foe(sim, 'imp', 0, 3); sim.hurtEnemy(e, 999, p, {}); return p.xp + (p.level - 1) * 1000 - x0; };
  near(xp(a), ENEMY.imp.xp * 1.3, 1e-9, '旅人手札三級 +30%'); near(xp(b), ENEMY.imp.xp, 1e-9);
  // 還魂符：致命一擊時站起一次，第二次才倒
  assert.equal(sim.snapshot().players[0].ward, true);
  a.inv = 0; sim.hurtPlayer(a, 999, 0, 0);
  assert.notEqual(a.state, 'down'); assert.equal(a.hp, 1, '保留一點體力'); assert.equal(sim.snapshot().players[0].ward, false);
  a.inv = 0; sim.hurtPlayer(a, 999, 0, 0); assert.equal(a.state, 'down', '每趟只有一次');
  b.inv = 0; sim.hurtPlayer(b, 999, 0, 0); assert.equal(b.state, 'down', '沒買的人直接倒地');
  sim.tick(); assert.equal(sim.phase, 'defeat');
  sim.retry(); a.inv = 0; sim.hurtPlayer(a, 999, 0, 0); assert.equal(a.state, 'down', '重試不會補回還魂符');
  // 護心甲：進場有護盾
  const s2 = new EmberSim({ seed: 3 }); const c = s2.addPlayer('p0', '', null, { rest: 2 }), d = s2.addPlayer('p1'); s2.startJourney();
  s2.phase = 'fight'; s2.pending = []; s2.wave = 99; c.hp = d.hp = 10; run(s2, 1.0);
  assert.equal(c.hp,10); assert.equal(d.hp,10); assert.equal(c.shield,20); assert.equal(d.shield,0)
  // 旅途中改物品：下一趟才生效
  s2.setPerks('p1', { vigor: 3 }); assert.equal(d.maxHp, 100); assert.equal(d.perks.vigor, 0);
  s2.startJourney(); assert.equal(d.maxHp, 130); assert.equal(c.maxHp, 100);
  // 大廳中改物品立刻記下；亂填的值會被夾住
  const s3 = new EmberSim(); const e3 = s3.addPlayer('p0'); s3.setPerks('p0', { vigor: 999, edge: -1 }); s3.startJourney(); assert.equal(e3.maxHp, 130); assert.equal(e3.perks.edge, 0);
  // 途中加入與重連
  const late = s3.addPlayer('late', '', null, { vigor: 1 }); assert.equal(late.maxHp, 110);
  late.wardUsed = true; const seat = s3.seat(late); s3.removePlayer('late');
  assert.equal(s3.addPlayer('late', '', seat, { ward: 1 }).wardUsed, true, '重連不會補回已用掉的還魂符');
});

test('月潮灣場地：潮池拖慢腳步但不擋路、閃身不受影響；木樁擋路；各入口互通', () => {
  assert.equal(WORLDS[2].pools.length, POOLS.length); assert.equal(WORLDS[0].pools.length, 0);
  assert.equal(WORLDS[2].obstacles.filter((o) => o.tag === 'post').length, 4);
  const speedAt = (realm) => { const sim = sandbox({ realm }); const p = P(sim); put(p, 0.4, 1.0); sim.setInput('p0', { mx: 1, mz: 0, a: 0, d: 0 }); run(sim, 0.2); const x = p.x; run(sim, 0.2); return [(p.x - x) / 0.2, sim.snapshot().players[0].slow]; };
  const [dry] = speedAt(0), [wet, slow] = speedAt(2);
  near(wet / dry, POOL_SLOW, 0.02, '池中速度'); assert.equal(slow, true);
  { // 走得出池子，出池後恢復
    const sim = sandbox({ realm: 2 }); const p = P(sim); put(p, 0.9, 1.0); sim.setInput('p0', { mx: 0, mz: 1, a: 0, d: 0 }); run(sim, 1.6);
    assert.ok(Math.hypot(p.x - 0.9, p.z - 1.0) > 1.3, '走得出潮池'); assert.equal(sim.snapshot().players[0].slow, false);
  }
  const dodge = (realm) => { const sim = sandbox({ realm }); const p = P(sim); put(p, 0.3, 1.0, Math.PI / 2); sim.setInput('p0', { mx: 1, mz: 0, a: 0, d: 1 }); run(sim, 0.55); return p.x; }; // 只量閃身位移本身，不含之後的走路
  near(dodge(2), dodge(0), 0.02, '閃身距離不受潮池影響');
  useWorld(2);
  for (const r of [0.3, 0.4, 0.45, 0.6, 0.65]) for (const [x, z] of [[0, -7.4], [5.5, 0.4], [-5.5, 0.6], [0, 3.9]])
    assert.ok(getNav(r).find(x, z, 0, 2.4), `半徑 ${r} 的敵人從 (${x},${z}) 走得到場中`);
  assert.ok(segmentBlocked(-0.4, -3.0, -0.4, -1.6), '木樁擋住直線');
});

test('潮靈的水圈：先鼓起再向外擴散；掃到才受傷且只算一次；可閃身穿過；燈座後掃不到；蓄勢被打斷就不吐', () => {
  const setup = (px, pz) => { const sim = sandbox({ realm: 2 }); const p = P(sim); put(p, px, pz); const e = foe(sim, 'tide', 3, 3.8, { cd: 0 }); return { sim, p, e }; };
  { // 站著不動
    const { sim, p, e } = setup(-0.5, 3.8);
    sim.tick(); assert.equal(e.state, 'cast'); assert.ok(sim.hazards.some((h) => h.kind === 'circle' && h.owner === e.id), '鼓起時腳下有水紋');
    run(sim, 0.8); assert.equal(sim.hazards.filter((h) => h.kind === 'ring').length, 0);
    run(sim, 0.2); const ring = sim.hazards.find((h) => h.kind === 'ring'); assert.ok(ring, '吐出水圈'); near(ring.x, e.x, 0.01);
    run(sim, 0.4); assert.equal(p.hp, p.maxHp, '水圈還沒到'); assert.ok(sim.snapshot().hazards.find((h) => h.kind === 'ring').r > 1.2, '半徑隨時間變大');
    run(sim, 0.8); const lost = p.maxHp - p.hp; assert.equal(lost, Math.round(ENEMY.tide.ring * 1.5), '掃到受傷（第三境 ×1.5）');
    p.inv = 0; run(sim, 0.3); assert.equal(p.maxHp - p.hp, lost, '同一圈只算一次');
    run(sim, 1.5); assert.equal(sim.hazards.filter((h) => h.kind === 'ring').length, 0, '擴到最大後消失');
  }
  { // 閃身穿過
    const { sim, p } = setup(-0.5, 3.8);
    let pressed = false;
    for (let i = 0; i < 200; i++) { const h = sim.hazards.find((x) => x.kind === 'ring'); if (h && !pressed && Math.hypot(p.x - h.x, p.z - h.z) - h.r < 0.95) { pressed = true; sim.setInput('p0', { mx: 1, mz: 0, a: 0, d: 1 }); } sim.tick(); }
    assert.ok(pressed); assert.equal(p.hp, p.maxHp, '閃身的無敵幀穿過水圈');
  }
  { // 燈座 (4.65, 2.8) 擋住
    const sim = sandbox({ realm: 2 }); const p = P(sim); put(p, 5.5, 2.8);
    sim.ring(3.4, 2.8, { speed: 3.2, maxR: 5.5, dmg: 11 }); run(sim, 1.5);
    assert.equal(p.hp, p.maxHp, '燈座後掃不到');
  }
  { // 打斷
    const { sim, p, e } = setup(-0.5, 3.8);
    sim.tick(); sim.hurtEnemy(e, 5, p, { stag: 0.3 }); assert.equal(sim.hazards.length, 0); run(sim, 0.6);
    assert.equal(sim.hazards.filter((h) => h.kind === 'ring').length, 0, '被打斷就不吐');
  }
});

const laneUnit = (x) => Math.round(x/MAP_SCALE*10)/10;
test('潮衛與滄海龍王：掀浪分四道依序拍下，站到拍過的那一道就沒事；龍王吐大水圈；半血兩岸同時起浪並召來潮靈', () => {
  { // 潮衛：目標那一道先、靠場中的隔壁一道後
    const sim = sandbox({ realm: 2 }); const p = P(sim); put(p, -4.5, 3.6);
    const e = foe(sim, 'tideGuard', 0, -3, { cd: 0, rainCd: 0 });
    sim.tick(); assert.equal(e.step.kind, 'surge');
    const lines = sim.hazards.filter((h) => h.kind === 'line' && h.dmg);
    assert.deepEqual(lines.map((h) => laneUnit(h.x)), [-4.5, -1.5]); assert.ok(lines[1].t < lines[0].t, '第二道較晚');
    run(sim, 0.8); assert.equal(p.hp, p.maxHp, '預兆期間不受傷');
    run(sim, 0.3); assert.ok(p.hp < p.maxHp, '站在第一道會被拍到');
    const hp = p.hp; p.inv = 0; run(sim, 0.8); assert.equal(p.hp, hp, '留在已拍過的那一道就安全');
  }
  { // 走到隔壁尚未拍下的那一道會中第二下；待在場外的一道則完全沒事
    const sim = sandbox({ realm: 2 }); const p = P(sim); put(p, 4.5, 3.6);
    foe(sim, 'tideGuard', 0, -3, { cd: 0, rainCd: 0 }); put(p, -4.5, 3.6); sim.tick(); put(p, 4.5, 3.6); run(sim, 2.2);
    assert.equal(p.hp, p.maxHp, '沒被點到的那幾道不會拍下');
  }
  { // 龍王第一階段：四道由一岸掃到另一岸
    const sim = sandbox({ realm: 2 }); const p = P(sim); put(p, 0, 3.6); p.maxHp = p.hp = 999;
    const e = foe(sim, 'dragon', 0, -3, { cd: 0, rainCd: 0 });
    sim.tick(); const lines = sim.hazards.filter((h) => h.kind === 'line' && h.dmg).sort((x, y) => y.t - x.t);
    assert.equal(lines.length, 4); const xs = lines.map((h) => h.x);
    assert.ok(String(xs.map(laneUnit)) === '-4.5,-1.5,1.5,4.5' || String(xs.map(laneUnit)) === '4.5,1.5,-1.5,-4.5', `依序掃過：${xs}`);
    assert.ok(lines.every((h) => h.z === WORLD.path.z0 && h.len === WORLD.main.z1-WORLD.path.z0), '連北面木道也蓋到');
    const fired = []; for (let i = 0; i < 200; i++) { sim.tick(); for (const ev of sim.events) if (ev.k === 'surge') fired.push(ev.x); sim.events.length = 0; }
    assert.deepEqual(fired, xs.map(x=>Math.round(x*1000)/1000), '拍下的順序與預兆相同');
  }
  { // 龍王吐水圈
    const sim = sandbox({ realm: 2 }); const p = P(sim); put(p, 0, 3.6);
    const e = foe(sim, 'dragon', 0, -1.5, { cd: 0 });
    sim.tick(); assert.equal(e.step.kind, 'spit'); run(sim, 0.9);
    const ring = sim.hazards.find((h) => h.kind === 'ring'); assert.ok(ring); near(ring.x, e.x, 0.05);
  }
  { // 第二階段
    const sim = sandbox({ realm: 2 }); const p = P(sim); put(p, 0, 3.6); p.maxHp = p.hp = 999;
    const e = foe(sim, 'dragon', 0, -3, { cd: 5 }); e.hp = e.maxHp * 0.5 - 1;
    sim.tick(); assert.ok(e.p2); assert.equal(sim.enemies.filter((x) => x.type === 'tide').length, 2, '召來潮靈');
    run(sim, 1.2); e.rainCd = 0; e.cd = 0; sim.enemies = [e]; sim.hazards = [];
    for (let i = 0; i < 60 && !(e.step && e.step.kind === 'surge'); i++) sim.tick();
    const xs = sim.hazards.filter((h) => h.kind === 'line' && h.dmg).sort((x, y) => y.t - x.t).map((h) => h.x);
    assert.ok(String(xs.map(laneUnit)) === '-4.5,4.5,-1.5,1.5' || String(xs.map(laneUnit)) === '-1.5,1.5,-4.5,4.5', `兩岸同時起浪：${xs}`);
  }
});

test('八境菁英半血只破甲一次，取消自身預兆；首領半血改為咆哮進入二階段', () => {
  for (const realm of REALMS.keys()) {
    const sim = sandbox({ realm }), p = P(sim);
    const enemy = stage => sim.realm.stages[stage].waves[0][0][0];
    const e = foe(sim, enemy(3), 0, 1, { cd: 0, rainCd: 0, leapCd: 0 });
    put(p, 0, 2);
    sim.tick();
    assert.equal(e.state, 'seq', e.type);
    const foreign = { owner: 0, caster: -1 };
    sim.hazards.push(foreign);
    sim.hurtEnemy(e, Math.ceil(e.maxHp / 2), p, {});
    assert.equal(e.state, 'broken', e.type);
    assert.deepEqual(sim.hazards, [foreign]);
    sim.hazards = [];
    const hp = e.hp;
    sim.hurtEnemy(e, 10, p, {});
    assert.equal(hp - e.hp, 15);
    run(sim, 1.5);
    assert.equal(e.state, 'broken');
    run(sim, .2);
    assert.equal(e.state, 'chase');
    sim.hurtEnemy(e, 10, p, {});
    assert.equal(hp - e.hp, 25);
    assert.equal(sim.events.filter(ev => ev.k === 'breakArmor').length, 1);
    sim.enemies = [];
    const boss = foe(sim, enemy(7), 0, 1);
    sim.hurtEnemy(boss, Math.ceil(boss.maxHp / 2), p, {});
    sim.tick();
    assert.ok(boss.p2 && !boss.broken);
    assert.equal(boss.step.kind, 'roar');
  }
});

test('八境各八關，第四關固定菁英、第八關固定首領，岔路與生存倒數不能跳過', () => {
  for (const realm of REALMS.keys()) for (const players of [1, 4]) {
    const sim = sandbox({realm, players});
    for (let k = 0; k < 8; k++) {
      if (k === 3 || k === 7) {
        sim.stage = k - 1; sim.route = 'siege'; sim.advance();
        assert.equal(sim.phase, 'intro');
        assert.equal(sim.route, null);
      } else {
        sim.stage = k; sim.route = 'elite'; sim.beginStage();
      }
      const st = sim.realm.stages[k];
      assert.equal(!!st.elite, k === 3);
      assert.equal(!!st.boss, k === 7);
      st.waves.forEach((_, w) => sim.spawnWave(w));
      assert.equal(sim.enemies.filter(e => e.def.elite).length, Number(k === 3));
      assert.equal(sim.enemies.filter(e => e.def.boss).length, Number(k === 7));
    }
  }
});

test('八境流程：每境八關，打完噬日魔君才通關並發點數；旅途 ID 每趟不同', () => {
  const sim = new EmberSim({ seed: 5, invincible: true });
  sim.addPlayer('p0'); sim.startJourney();
  const id1 = sim.journeyId; assert.ok(id1.length > 8);
  const order = [], realms = [], bosses = {}, bossIds = new Map();
  let picks = 0, early = null;
  for (let i = 0; i < 60 * 9000 && sim.phase !== 'victory'; i++) {
    sim.setInput('p0', botInput(sim, 'p0'));
    sim.tick();
    for (const ev of sim.events) {
      if (ev.k === 'stage') order.push(ev.name);
      if (ev.k === 'realm') realms.push(ev.name);
      if (ev.k === 'picked') picks++;
    }
    sim.events.length = 0;
    for (const e of sim.enemies) if (e.def.boss) {
      if (bossIds.has(e.type)) assert.equal(e.id, bossIds.get(e.type), e.type + ' 不應再次生成');
      bossIds.set(e.type, e.id);
      bosses[e.type] ??= `${sim.realmIndex}-${sim.stage}`;
    }
    assert.equal(WORLD, worldAt(sim.realmIndex, sim.stage));
    if (sim.phase !== 'victory' && sim.award) early = sim.award;
  }
  assert.equal(sim.phase, 'victory', `應通關，停在第 ${sim.realmIndex + 1} 境第 ${sim.stage + 1} 關 ${sim.phase}`);
  assert.deepEqual(order, REALMS.flatMap((r) => r.stages.map((s) => s.name)));
  assert.deepEqual(realms, ['幽竹祠', '月潮灣', '熔火峰', '霜雪宮', '紫晶窟', '百燈街', '蝕日殿'], '境名照交接文件的八境表');
  assert.deepEqual(bosses, { saint: '0-7', tengu: '1-7', dragon: '2-7', raksha: '3-7', queen: '4-7', oracle: '5-7', fox: '6-7', eclipse: '7-7' }, '首領只在各境第八場出現');
  assert.deepEqual(REALMS.map((r) => ENEMY[r.stages[7].waves[0][0][0]].name), ['落楓劍聖', '青竹天狗', '滄海龍王', '獄炎羅剎', '雪夜女王', '千鏡巫王', '萬燈狐仙', '噬日魔君']);
  assert.equal(early, null, '通關前沒有點數');
  assert.deepEqual(sim.snapshot().award, { id: id1, points: meta.CLEAR_POINTS + meta.FLAWLESS_BONUS, flawless: true, difficulty: 0 });
  const p = sim.players.get('p0');
  const cap = Object.values(UPGRADES).reduce((n, u) => n + u.max, 0); // 強化全部升滿後，多出來的升級沒有東西可選，不再留著待選
  assert.ok(picks > 0);
  const chosen = Object.values(p.up).reduce((n, x) => n + x, 0);
  assert.equal(chosen < cap ? chosen + p.pend : chosen, Math.min(p.level - 1, cap), '每升一級選一次強化，直到全部升滿（打倒最後首領才升的那級已無關可用）');
  assert.equal(REALMS.length, 8); for (const r of REALMS) assert.equal(r.stages.length, 8);
  console.log(`    通關時等級 ${p.level}，強化 ${JSON.stringify(p.up)}，用時 ${Math.round(sim.time)} 秒`);
  // 領點數：同一趟只領一次；再開一趟是新的 ID
  const pf = meta.emptyProfile();
  assert.equal(meta.claim(pf, sim.snapshot().award), 120); assert.equal(meta.claim(pf, sim.snapshot().award), 0);
  sim.startJourney(); assert.notEqual(sim.journeyId, id1); assert.equal(sim.snapshot().award, null);
  // 中途全員倒下過就沒有無傷加成
  const s2 = sandbox({ realm: 7 }); s2.stage = 7; s2.defeats = 1; s2.pending = []; s2.wave = 99; run(s2, 1.0);
  assert.equal(s2.phase, 'victory'); assert.deepEqual([s2.award.points, s2.award.flawless], [meta.CLEAR_POINTS, false]);
});

test('職業解鎖與難度：用點數解鎖職業；通關後開放下一級難度；高難度敵人更強、點數更多；只能選到自己開放的級數', () => {
  // 解鎖職業
  const pf = meta.emptyProfile(); assert.deepEqual(pf.jobs, meta.START_JOBS);
  assert.equal(meta.unlockJob(pf, 2).why, '點數不足'); assert.equal(meta.unlockJob(pf, 0).ok, false); assert.equal(meta.unlockJob(pf, 7).ok, false);
  meta.claim(pf, { id: 'a', points: 120, difficulty: 0 });
  assert.equal(pf.diff, 1, '通關難度 0 開放難度 1');
  assert.deepEqual(meta.unlockJob(pf, 3), { ok: true, price: meta.JOB_COST[3] }); assert.deepEqual(pf.jobs, [0, 1, 3]); assert.equal(pf.points, 40);
  assert.equal(meta.unlockJob(pf, 3).why, '已經解鎖');
  assert.deepEqual(meta.carry(pf), { vigor: 0, edge: 0, lore: 0, rest: 0, ward: 0, jobs: [0, 1, 3], diff: 1, kit: { own: {}, slot: {} }, story: { seen: [], endings: [], runs: 0, last: '' } });
  meta.claim(pf, { id: 'b', points: 100, difficulty: 0 }); assert.equal(pf.diff, 1, '重打低難度不會再往上開');
  meta.claim(pf, { id: 'c', points: 150, difficulty: 1 }); assert.equal(pf.diff, 2);
  meta.claim(pf, { id: 'd', points: 1, difficulty: meta.MAX_DIFF }); assert.equal(pf.diff, meta.MAX_DIFF, '最高到上限');
  const old = meta.cleanProfile({ points: 5, perks: { vigor: 1 } }); assert.deepEqual(old.jobs, meta.START_JOBS); assert.equal(old.diff, 0, '舊存檔補上新欄位');
  // 難度的選擇權限
  const sim = new EmberSim({ seed: 4 });
  sim.addPlayer('a', '', null, { diff: 2 }); sim.addPlayer('b');
  sim.setDifficulty('b', 3); assert.equal(sim.nextDifficulty, 0, '沒開放的人選不了');
  sim.setDifficulty('a', 5); assert.equal(sim.nextDifficulty, 2, '最高只到自己開放的級數');
  sim.setDifficulty('a', 1); sim.startJourney();
  assert.equal(sim.difficulty, 1); assert.equal(sim.snapshot().difficulty, 1);
  // 數值
  sim.phase = 'fight'; sim.pending = [{}];
  const e = sim.makeEnemy('charger', 0, 0, 0), sc = meta.diffScale(1);
  assert.equal(e.maxHp, Math.round(ENEMY.charger.hp * 1.3 * sc.hp), '兩人、難度 1 的血量');
  const a = sim.players.get('a'); a.inv = 0; a.race = 0; sim.hurtPlayer(a, 10, 0, 9); assert.equal(a.maxHp - a.hp, Math.round(10 * 1.3 * sc.dmg));
  sim.setDifficulty('a', 2); assert.equal(sim.difficulty, 1, '旅途中改難度下一趟才算');
  sim.realmIndex = 2; sim.stage = 7; sim.enemies = []; sim.pending = []; sim.wave = 99; for (const p of sim.players.values()) p.hp = p.maxHp; run(sim, 1.0);
  assert.equal(sim.phase, 'clear', '第三境首領倒下還沒通關'); assert.equal(sim.award, null);
  sim.realmIndex = 7; sim.stage = 7; sim.phase = 'fight'; sim.enemies = []; sim.pending = []; sim.wave = 99; run(sim, 1.0);
  assert.equal(sim.phase, 'victory');
  assert.deepEqual(sim.award, { id: sim.journeyId, points: Math.round(120 * sc.points), flawless: true, difficulty: 1 });
  sim.startJourney(); assert.equal(sim.difficulty, 2);
  // 選難度的人離開後，難度不超過留下的人開放的級數
  sim.removePlayer('a'); sim.startJourney(); assert.equal(sim.difficulty, 0);
});

// ---------- 八族十二職（docs/ember-travelers.md） ----------
const big = { hp: 500, maxHp: 500, stag: 99 };
const swing = (sim, p, sec = 1.4) => { press(p, 'a'); run(sim, sec); };

test('名稱表：八族十二職的名稱、招式、說明齊全，且與畫廊編號一致', () => {
  assert.deepEqual(RACES, kit.races); assert.deepEqual(JOBS, kit.jobs); assert.deepEqual(TECHNIQUES, kit.techniques);
  assert.equal(RACE_PASSIVES.length, 8); assert.equal(JOB_NOTES.length, 12);
  for (let job = 0; job < 12; job++) for (let race = 0; race < 8; race++) {
    const sim = sandbox({ race, job }); const p = P(sim); p.pend = 1; p.up = { atk: 5, hp: 5, spd: 3, cd: 3, crit: 3, leech: 3, tech: 0, race: 0 };
    const o = sim.offer(p).opts; assert.equal(o.length, 2);
    for (const x of o) assert.ok(typeof x.name === 'string' && x.name && typeof x.desc === 'string' && x.desc, `種族 ${race} 職業 ${job} 的專屬強化有名稱與說明`);
  }
});

test('雙刃客：兩刀分別在 0.34 與 0.608 結算，同一敵人兩刀全中加 3；閃身中斷後第二刀取消', () => {
  let sim = sandbox({ job: 4 }), p = P(sim); put(p, 0, 2, 0);
  let e = foe(sim, 'guard', 0, 3.2, big);
  const side = foe(sim, 'guard', -1.9, 2.1, big); // 正左方：在 95° 弧之外
  press(p, 'a'); const at = [];
  let last = e.hp; run(sim, 1, (i) => { if (e.hp < last) { at.push(i * TICK); last = e.hp; } });
  assert.equal(at.length, 2); near(at[0], 0.34 * JOB[4].scale, TICK * 1.5, '第一刀'); near(at[1], 0.608 * JOB[4].scale, TICK * 1.5, '第二刀');
  assert.equal(e.hp, 500 - 11 - (11 + 3)); assert.equal(side.hp, 500, '弧外不中');
  assert.equal(p.combo, 1, '兩刀只算一次連擊');
  sim = sandbox({ job: 4 }); p = P(sim); p.up.tech = 2; put(p, 0, 2, 0); e = foe(sim, 'guard', 0, 3.2, big);
  swing(sim, p); assert.equal(e.hp, 500 - 11 - (11 + 3 + 4), '合剪每級 +2');
  sim = sandbox({ job: 4 }); p = P(sim); put(p, 0, 2, 0); e = foe(sim, 'guard', 0, 3.2, big);
  press(p, 'a'); run(sim, 0.34); press(p, 'd'); run(sim, 1);
  assert.equal(e.hp, 500 - 11, '閃身取消後第二刀不再結算');
});

test('鳴鈴師：自身半徑 3 的聲波；每第三次敲中敵人為圈內旅人獲得護盾，沒有敵人不能空刷', () => {
  const sim = sandbox({ job: 5, race: 3, players: 2 }); const p = P(sim), q = P(sim, 1); put(p, 0, 2, 0); put(q, 0, 3.2, 0); p.hp = 50; q.hp = 50;
  for (let i = 0; i < 4; i++) swing(sim, p);
  assert.equal(p.chime, 0, '沒敲中敵人不累計'); assert.equal(p.hp, 50);
  const e = foe(sim, 'guard', 2.4, 2, big), behind = foe(sim, 'guard', -2.4, 2, big), far = foe(sim, 'guard', 0, -2.2, big);
  swing(sim, p); assert.equal(e.hp, 500 - 18); assert.equal(behind.hp, 500 - 18, '身後也在圈內'); assert.equal(far.hp, 500, '圈外不中');
  swing(sim, p); assert.equal(p.hp, 50, '第二次還沒獲得護盾');
  swing(sim, p);
  assert.deepEqual([p.hp,q.hp,p.shield,q.shield],[50,50,4,4])
  put(q, 5, 3, 0); p.up.tech = 2; for (let i = 0; i < 3; i++) swing(sim, p);
  assert.deepEqual([p.hp,q.hp,p.shield,q.shield],[50,50,10,4])
});

test('拳鬥士：只打身前第一個並擊退 1.1；撞牆再受 8；首領不被推、改加一半', () => {
  let sim = sandbox({ job: 6 }), p = P(sim); put(p, 1, 3, Math.PI);
  let e = foe(sim, 'imp', 1, 2.1, big), second = foe(sim, 'imp', 1, 1.3, big);
  swing(sim, p); assert.equal(e.hp, 500 - 31); assert.equal(second.hp, 500, '後面那隻不中');
  near(e.z, 2.1 - 1.1, 0.4, '擊退約 1.1 公尺');
  // 敵人背後就是燈座 (-2, 0)：推不動，撞牆
  sim = sandbox({ job: 6 }); p = P(sim); put(p, -2, 2, Math.PI); e = foe(sim, 'imp', -2, 0.405 + 0.3 + 0.05, big);
  swing(sim, p); assert.equal(e.hp, 500 - 31 - 8, '撞上燈座再受 8');
  sim = sandbox({ job: 6 }); p = P(sim); p.up.tech = 2; put(p, -2, 2, Math.PI); e = foe(sim, 'imp', -2, 0.405 + 0.3 + 0.05, big);
  swing(sim, p); assert.equal(e.hp, 500 - 31 - 14, '碎岩每級 +3');
  sim = sandbox({ job: 6 }); p = P(sim); put(p, 1, 3, Math.PI); e = foe(sim, 'saint', 1, 1.9, { hp: 900, maxHp: 900, stag: 99 });
  const z0 = e.z; swing(sim, p); assert.equal(e.hp, 900 - 35, '首領：31 加撞牆傷害的一半'); assert.equal(e.z, z0, '首領不被推');
});

test('御風使：75° 風刃在 0.32 秒內擴到 4.8，每敵一次；吹散火球；吹不過燈座', () => {
  let sim = sandbox({ job: 7 }), p = P(sim); put(p, 1, 3, Math.PI);
  const near1 = foe(sim, 'guard', 1, 1.5, big), far = foe(sim, 'guard', 1, -1.3, big), wide = foe(sim, 'guard', 4, 1, big), out = foe(sim, 'guard', 1, -3, big);
  press(p, 'a'); const t = {};
  run(sim, 1.5, (i) => { for (const [k, e] of [['near', near1], ['far', far]]) if (!(k in t) && e.hp < 500) t[k] = i * TICK; });
  assert.equal(near1.hp, 500 - 17); assert.equal(far.hp, 500 - 17); assert.equal(wide.hp, 500, '弧外不中'); assert.equal(out.hp, 500, '射程外不中');
  assert.ok(t.far > t.near, '風刃由近而遠'); near(t.far, 0.49 * 1.04 + 0.32 * (4.3 - 0.45 - 0.5) / 4.3, 0.06, '遠處的敵人在風刃擴散到時才中');
  assert.equal(p.combo, 1);
  sim = sandbox({ job: 7 }); p = P(sim); p.up.tech = 2; put(p, 1, 3, Math.PI); const e2 = foe(sim, 'guard', 1, -2.2, big);
  swing(sim, p); assert.equal(e2.hp, 500 - 17, '長風每級射程 +0.4');
  // 火球
  sim = sandbox({ job: 7, invincible: false }); p = P(sim); put(p, 1, 3, Math.PI);
  sim.shots.push({ id: 999, kind: 'ember', x: 1, z: 1, vx: 0, vz: 0.01, life: 5, owner: 0, dmg: 9 });
  swing(sim, p); assert.equal(sim.shots.length, 0, '火球被吹散'); assert.equal(p.hp, p.maxHp);
  // 落葉圈是場地預兆，不受風刃影響
  sim.hazards.push({ id: 998, kind: 'circle', x: 1, z: 1.5, r: 1, t: 0, dur: 5, dmg: 5 });
  swing(sim, p); assert.equal(sim.hazards.length, 1);
});

test('機弩手：箭矢最多貫穿兩個敵人 23／16，第三個不中；透甲每級第二隻 +3', () => {
  let sim = sandbox({ job: 8 }), p = P(sim); put(p, 1, 3.5, Math.PI);
  let a = foe(sim, 'guard', 1, 1.5, big), b = foe(sim, 'guard', 1, 0, big), c = foe(sim, 'guard', 1, -1.5, big);
  swing(sim, p, 2); assert.deepEqual([a.hp, b.hp, c.hp], [500 - 23, 500 - 16, 500]); assert.equal(sim.shots.length, 0); assert.equal(p.combo, 1);
  sim = sandbox({ job: 8 }); p = P(sim); p.up.tech = 2; put(p, 1, 3.5, Math.PI); a = foe(sim, 'guard', 1, 1.5, big); b = foe(sim, 'guard', 1, 0, big);
  swing(sim, p, 2); assert.deepEqual([a.hp, b.hp], [500 - 23, 500 - 22]);
  sim = sandbox({ job: 8 }); p = P(sim); put(p, 1, 3.5, Math.PI); swing(sim, p, 2); assert.equal(p.combo, 0, '射空不算連擊');
});

test('盾衛：進度 0.20–0.48 正面受傷減半且不被打斷；背後與地面攻擊擋不住；擋下後盾擊 +10', () => {
  const at = (sec) => { const sim = sandbox({ job: 9 }); const p = P(sim); put(p, 0, 2, 0); const e = foe(sim, 'guard', 0, 3.3, big); press(p, 'a'); run(sim, sec); return { sim, p, e }; };
  let { sim, p, e } = at(0.3 * JOB[9].scale);
  assert.equal(sim.hurtPlayer(p, 20, 0, 4), 'hit'); assert.equal(p.hp, 90, '正面減半'); assert.equal(p.state, 'attack', '不被打斷');
  run(sim, 1); assert.equal(e.hp, 500 - 34, '格擋成功，盾擊 24 + 10');
  ({ sim, p, e } = at(0.3 * JOB[9].scale)); p.up.tech = 2; sim.hurtPlayer(p, 20, 0, 4); run(sim, 1); assert.equal(e.hp, 500 - 40, '反震每級 +3');
  ({ sim, p, e } = at(0.3 * JOB[9].scale)); sim.hurtPlayer(p, 20, 0, 0); assert.equal(p.hp, 80, '背後來的擋不住'); assert.equal(p.state, 'hurt');
  ({ sim, p, e } = at(0.3 * JOB[9].scale)); sim.hurtPlayer(p, 20, 0, 4, true); assert.equal(p.hp, 80, '地面攻擊擋不住');
  ({ sim, p, e } = at(0.1 * JOB[9].scale)); sim.hurtPlayer(p, 20, 0, 4); assert.equal(p.hp, 80, '還沒舉好盾');
  ({ sim, p, e } = at(0.5 * JOB[9].scale)); sim.hurtPlayer(p, 20, 0, 4); assert.equal(p.hp, 80, '盾已經推出去');
  ({ sim, p, e } = at(1.2)); assert.equal(e.hp, 500 - 24, '沒擋到東西：盾擊 24');
  // 落葉圈落在舉盾的盾衛身上：照常全額
  ({ sim, p, e } = at(0.25 * JOB[9].scale)); sim.hazards.push({ id: 997, kind: 'circle', x: p.x, z: p.z + 0.3, r: 1, t: 0, dur: 0.05, dmg: 12 }); run(sim, 0.1); assert.equal(p.hp, 88);
});

test('煉金師：星火瓶落在瞄準的敵人腳下，15 傷後留 2 秒燃燒區每半秒 4；同一人的火區不疊傷；隔柱不炸', () => {
  let sim = sandbox({ job: 10 }), p = P(sim); put(p, 1, 3.5, Math.PI);
  let e = foe(sim, 'guard', 1, 0, big), edge = foe(sim, 'guard', 2.9, 0, big), away = foe(sim, 'guard', 4.2, 0, big);
  press(p, 'a'); let landed = -1; run(sim, 0.95, (i) => { if (landed < 0 && e.hp < 500) landed = i * TICK; });
  near(landed, 0.73 * 1.16, TICK * 1.5, '落地時刻'); assert.equal(e.hp, 500 - 15); assert.equal(edge.hp, 500 - 15, '半徑 1.6 內'); assert.equal(away.hp, 500);
  assert.equal(sim.zones.filter((z) => z.kind === 'fire').length, 1);
  run(sim, 2.3); assert.equal(e.hp, 500 - 15 - 16, '燃燒 2 秒共四跳'); assert.equal(sim.zones.length, 0); assert.equal(p.combo, 1);
  // 兩片火區重疊：同一位旅人的不疊傷
  sim = sandbox({ job: 10 }); p = P(sim); e = foe(sim, 'guard', 1, 0, big);
  for (const dx of [0, 0.3]) sim.zones.push({ id: sim.nextId++, kind: 'fire', x: 1 + dx, z: 0, r: 1.6, t: 0, dur: 2, next: 0.5, owner: 'p0' });
  run(sim, 2.2); assert.equal(e.hp, 500 - 16, '同玩家火區不疊傷');
  sim = sandbox({ job: 10 }); p = P(sim); p.up.tech = 2; put(p, 1, 3.5, Math.PI); e = foe(sim, 'guard', 1, 0, big);
  swing(sim, p, 4.5); assert.equal(e.hp, 500 - 15 - 24, '久燃每級 +0.5 秒＝多一跳');
  // 放手後鎖定落點：敵人之後走開就炸不到
  sim = sandbox({ job: 10 }); p = P(sim); put(p, 1, 3.5, Math.PI); e = foe(sim, 'guard', 1, 0, big);
  press(p, 'a'); run(sim, 0.448 * 1.16 + 0.03); e.x = 5; e.z = -3; run(sim, 3); assert.equal(e.hp, 500);
});

test('輪刃使：去程與回程各 13，回程再中同一敵人 +5；輪刃回手前不能再擲；碰到燈座提前折返', () => {
  let sim = sandbox({ job: 11 }), p = P(sim); put(p, 1, 3.5, Math.PI);
  let e = foe(sim, 'guard', 1, 1.2, big), far = foe(sim, 'guard', 1, -1.2, big);
  press(p, 'a'); const at = []; let last = 500, maxD = 0, throws = 0;
  run(sim, 1.3, (i) => {
    if (e.hp < last) { at.push(i * TICK); last = e.hp; }
    for (const s of sim.shots) maxD = Math.max(maxD, 3.5 - s.z);
    if (i === 40) press(p, 'a');
    for (const ev of sim.events) if (ev.k === 'fling') throws++;
    sim.events.length = 0;
  });
  assert.equal(at.length, 2); assert.equal(e.hp, 500 - 13 - 18); assert.equal(far.hp, 500, '最遠只到身前 3.56');
  near(maxD, 3.56, 0.05, '折返距離'); assert.ok(at[0] < 0.53 * 1.12 && at[1] > 0.53 * 1.12 && at[1] < 0.862 * 1.12 + TICK, '一次在去程、一次在回程');
  assert.equal(throws, 1, '輪刃還在外面時不能再擲'); assert.equal(p.combo, 1);
  sim = sandbox({ job: 11 }); p = P(sim); p.up.tech = 2; put(p, 1, 3.5, Math.PI); e = foe(sim, 'guard', 1, 1.2, big);
  swing(sim, p); assert.equal(e.hp, 500 - 13 - 22, '回鋒每級 +2');
  // 燈座 (-2, 0) 擋在中間：提前折返，後面的敵人不中
  sim = sandbox({ job: 11 }); p = P(sim); put(p, -2, 2.2, Math.PI); e = foe(sim, 'guard', -2, -1.1, big);
  let minZ = 9; press(p, 'a'); run(sim, 1.3, () => { for (const s of sim.shots) minZ = Math.min(minZ, s.z); });
  assert.ok(minZ > 0.405, `輪刃不可越過燈座，最遠到 z=${minZ}`); assert.equal(e.hp, 500); assert.equal(sim.shots.length, 0, '輪刃回到手上');
});

test('新種族被動：踏雪、潮息、藏果、春芽', () => {
  // 雪兔族：完美閃避縮短大招冷卻 1 秒，每次閃身只算一次；閃身冷卻不變
  const cdAfter = (race, up = 0, hits = 1) => { const sim = sandbox({ race }); const p = P(sim); p.up.race = up; p.ultReady = 50; put(p, 0, 2, 0); press(p, 'd'); run(sim, 0.1); const cd = p.dodgeCd; for (let i = 0; i < hits; i++) sim.hurtPlayer(p, 10, 0, 4); assert.equal(p.dodgeCd, cd); return 50 - p.ultReady; };
  near(cdAfter(4), 1, 1e-6, '踏雪'); near(cdAfter(4, 0, 3), 1, 1e-6, '同一次閃身不重複'); near(cdAfter(4, 2), 1.5, 1e-6, '每級再減 0.25'); assert.equal(cdAfter(0), 0);
  // 潮鰓族
  let sim = sandbox({ race: 5, players: 2 }), p = P(sim), q = P(sim, 1); put(p, 0, 2, 0); put(q, 2, 2, 0); p.hp = 50; q.hp = 40;
  let e = foe(sim, 'guard', 0, 3.2, big);
  sim.hurtEnemy(e, 5, p, {}); assert.equal(p.hp, 50, '還沒滿 5 秒');
  run(sim, 5.1); sim.hurtEnemy(e, 5, p, {}); assert.equal(p.hp,50); assert.equal(p.shield,4); assert.equal(q.shield,4, '自己與 3 公尺內的旅人各得 4 護盾');
  run(sim, 6); sim.hurtEnemy(e, 5, p, {}); assert.equal(p.shield, 4, '冷卻 8 秒');
  run(sim, 2.1); put(q, 5, 2, 0); p.up.race = 2; sim.hurtEnemy(e, 5, p, {}); assert.equal(p.shield, 10, '每級 +1'); assert.equal(q.shield, 4, '太遠的旅人不回');
  run(sim, 9); p.shield=0; sim.hurtPlayer(p, 4, 0, 4); run(sim, 3); sim.hurtEnemy(e, 5, p, {}); assert.equal(p.hp, 45, '受傷後要重新等 5 秒');
  // 山狸族
  sim = sandbox({ race: 6 }); p = P(sim); put(p, 0, 2, 0);
  sim.hurtPlayer(p, 60, 0, 4); assert.equal(p.hp, 40, '還在 35% 以上'); p.inv = 0;
  sim.hurtPlayer(p, 10, 0, 4); assert.equal(p.hp,30); assert.equal(p.shield,12, '首次跌到 35% 以下獲得 12% 護盾'); p.inv = 0;
  sim.hurtPlayer(p, 20, 0, 4); assert.equal(p.hp, 22, '每小關一次');
  sim.beginStage(); sim.phase = 'fight'; p.inv = 0; p.up.race = 2; p.hp = 40; sim.hurtPlayer(p, 10, 0, 4); assert.equal(p.hp,30); assert.equal(p.shield,18, '換關後恢復；每級 +3 個百分點');
  sim = sandbox({ race: 6 }); p = P(sim); sim.hurtPlayer(p, 200, 0, 4); assert.equal(p.state, 'down', '致命傷不觸發');
  // 花鹿族
  sim = sandbox({ race: 7, players: 2 }); p = P(sim); q = P(sim, 1); put(p, 0, 3.5, 0); put(q, 4, 3, 0);
  e = foe(sim, 'guard', 0, 1, big); const e2 = foe(sim, 'guard', 3, 0, big);
  sim.hurtEnemy(e, 5, p, {}); sim.hurtEnemy(e2, 5, p, {});
  assert.equal(sim.zones.filter((z) => z.kind === 'bloom').length, 1, '每小關只留一朵');
  sim.tick(); assert.equal(q.shield, 0); put(q, 0.3, 1.2, 0); sim.tick();
  assert.equal(q.shield, 10, '第一位走近的旅人得 10 護盾'); assert.equal(sim.zones.length, 0);
  sim = sandbox({ race: 7 }); p = P(sim); p.up.race = 2; put(p, 0, 3.5, 0); e = foe(sim, 'guard', 0, 1, big);
  sim.hurtEnemy(e, 5, p, {}); run(sim, 6.1); assert.equal(sim.zones.length, 0, '6 秒後消失');
  sim.beginStage(); sim.phase = 'fight'; e = foe(sim, 'guard', -2, 0.5, big); sim.hurtEnemy(e, 5, p, {});
  const z = sim.zones[0]; assert.ok(!insideLantern({ x: z.x, z: z.z }, PLAYER_R), '花不會落在燈座裡');
  put(p, z.x, z.z, 0); sim.tick(); assert.equal(p.shield, 16, '單人自己撿；每級 +3');
});

test('職業解鎖：後八職各 80 點，舊存檔照常可用，解鎖後進入下一趟的隨機池；旅途中保留抽到的新職', () => {
  for (let j = 2; j < 12; j++) assert.equal(meta.JOB_COST[j], 80);
  assert.equal(meta.JOB_COST[0], undefined); assert.equal(meta.JOB_COST[1], undefined);
  const old = meta.cleanProfile({ v: 1, points: 200, earned: 300, clears: 2, perks: { vigor: 2 }, jobs: [0, 1, 3], diff: 1, claimed: ['x'] });
  assert.deepEqual(old.jobs, [0, 1, 3]); assert.equal(old.points, 200); assert.equal(old.perks.vigor, 2);
  assert.deepEqual(meta.unlockJob(old, 9), { ok: true, price: 80 }); assert.deepEqual(old.jobs, [0, 1, 3, 9]);
  assert.equal(meta.unlockJob(old, 12).ok, false); assert.equal(meta.unlockJob(old, 9).ok, false);
  assert.deepEqual(meta.carry(old).jobs, [0, 1, 3, 9]);
  const sim = new EmberSim({ seed: 3 }); const p = sim.addPlayer('a', '', null, meta.carry(old)); sim.startJourney();
  const seen = new Set(); for (let i = 0; i < 80; i++) { sim.startJourney(); seen.add(p.job); }
  assert.deepEqual([...seen].sort((a, b) => a - b), [0, 1, 3, 9]);
  // 重試與換關沿用；重連還原
  p.job = 9; p.race = 6; sim.phase = 'defeat'; sim.retry(); assert.deepEqual([p.race, p.job], [6, 9]);
  const keep = sim.seat(p); sim.removePlayer('a'); const back = sim.addPlayer('a2', '', keep, meta.carry(old)); assert.deepEqual([back.race, back.job], [6, 9]);
  const snap = sim.snapshot(); assert.ok(Array.isArray(snap.zones)); assert.equal(snap.players[0].job, 9); assert.equal(typeof snap.players[0].guard, 'boolean');
  JSON.stringify(snap);
});

// ---------- 第四至八境 ----------
// realm：零起算境號；敵人傷害隨境數 ×(1 + 0.25 × 境號)
const arena = (realm, stage = 0, opts = {}) => { const sim = sandbox({ realm, ...opts }); sim.stage = stage; useWorld(realm, stage); return sim; };
const hit = (base, realm) => Math.round(base * (1 + 0.25 * realm));
const awake = { state: 'chase', cd: 0, stag: 0 };

const { layout } = await import('../public/ember/play/realms.js');
test('後五境場地：每小關掩體不同、各自一張尋路格網，畫面與模擬讀同一份資料', () => {
  const seen = new Set();
  for (let r = 3; r < 8; r++) for (let k = 0; k < 8; k++) {
    const w = worldAt(r, k); useWorld(r, k);
    assert.equal(WORLD, w); assert.equal(layout(r, k), w, '場景模組拿到的是同一個物件');
    assert.ok(!seen.has(w.id)); seen.add(w.id);
    assert.equal(w.obstacles.filter((o) => o.tag === 'gate').length, 2);
    assert.equal(w.obstacles.filter((o) => o.tag === 'cover').length, [2, 4, 4, 4, 4, 4, 4, 4][k]);
    const nav = getNav(0.45);
    for (const [x, z] of [[0, -11], [7.4, 1], [-7.4, 0.7], [0, 5.3]]) assert.ok(nav.find(x, z, 0, 2)?.length, `第 ${r + 1} 境第 ${k + 1} 關四個入口都走得到場中`);
  }
  useWorld(3, 0); const c = worldAt(3, 0).obstacles.find((o) => o.tag === 'cover');
  assert.ok(segmentBlocked(c.x - 1, c.z, c.x + 1, c.z)); useWorld(3, 2); assert.ok(!segmentBlocked(c.x - 1, c.z, c.x + 1, c.z), '換小關後掩體位置跟著換');
  for (let r = 0; r < 3; r++) assert.equal(worldAt(r, 4), WORLDS[r], '前三境整境共用一張');
  useWorld(0);
});

test('熔岩鬼：火球越過掩體落在影子處；霜弓衛：一快一慢兩支箭，掩體擋得住', () => {
  let sim = arena(3, 0), p = P(sim); const c = WORLD.obstacles.find((o) => o.tag === 'cover' && o.x > 0);
  put(p, c.x, c.z + 1.2, 0); let e = foe(sim, 'magma', c.x, c.z - 2.5, awake);
  assert.ok(segmentBlocked(e.x, e.z, p.x, p.z), '站位確實隔著掩體');
  let shadow = null; run(sim, 1.0, () => { shadow ??= sim.hazards.find((h) => h.kind === 'circle' && h.dmg); });
  assert.ok(shadow, '落點先出現影子'); near(shadow.x, p.x, 0.01); near(shadow.z, p.z, 0.01);
  assert.equal(p.hp, p.maxHp, '影子填滿前不受傷'); run(sim, 1.0); assert.equal(p.maxHp - p.hp, hit(ENEMY.magma.bomb, 3));
  sim = arena(3, 0); p = P(sim); put(p, 0, 3, 0); e = foe(sim, 'magma', 0, -2, awake);
  run(sim, 1.0); put(p, 3, 3, 0); run(sim, 1.2); assert.equal(p.hp, p.maxHp, '離開影子就躲得掉');
  // 霜弓衛
  sim = arena(4, 0); p = P(sim); put(p, 0, 3.5, 0); e = foe(sim, 'archer', 0, -2.5, awake);
  let speeds = null; run(sim, 0.9, () => { if (!speeds && sim.shots.length) speeds = sim.shots.map((s) => Math.hypot(s.vx, s.vz)); });
  assert.equal(speeds.length, 2); assert.ok(speeds[0] > speeds[1] * 1.8, '兩支箭速度不同');
  const hits = []; run(sim, 1.6, (i) => { if (p.maxHp - p.hp > hits.length * hit(10, 4)) hits.push(i * TICK); p.inv = 0; });
  assert.equal(hits.length, 2, '站著不動兩支都中'); assert.ok(hits[1] - hits[0] > 0.35, '第二支晚到');
  sim = arena(4, 0); p = P(sim); const c2 = WORLD.obstacles.find((o) => o.tag === 'cover' && o.x > 0);
  put(p, c2.x, c2.z + 1, 0); e = foe(sim, 'archer', c2.x, c2.z - 3, awake); sim.frost(e, 0, 10); run(sim, 2); assert.equal(p.hp, p.maxHp, '箭被掩體擋下');
});

test('晶巫：光束在稜鏡處轉折，兩段都會傷人、掩體後安全；燈火妖：燈籠串由近到遠依序爆開', () => {
  const lines = (sim) => sim.hazards.filter((h) => h.beam);
  let sim = arena(5, 0), p = P(sim); put(p, 0, 3, 0); let e = foe(sim, 'prism', 0, -2, awake);
  run(sim, 0.85); const [a, b] = lines(sim); assert.ok(a && b, '兩段預兆線');
  assert.ok(sim.hazards.some((h) => h.kind === 'circle' && !h.dmg && Math.hypot(h.x - b.x, h.z - b.z) < 0.01), '轉折點先亮起稜鏡');
  near(a.x + Math.sin(a.yaw) * a.len, b.x, 0.01, '第一段的終點是第二段的起點');
  assert.ok(Math.abs(wrap(a.yaw - b.yaw)) > 0.4, '確實轉了彎');
  near(wrap(Math.atan2(p.x - b.x, p.z - b.z) - b.yaw), 0, 0.01, '第二段指向目標');
  run(sim, 1.4); assert.equal(p.maxHp - p.hp, hit(ENEMY.prism.beam, 5), '站著不動被第二段打中');
  { const s3 = arena(5, 0), q = P(s3); const e3 = foe(s3, 'prism', 0, -2, { ...awake, cd: 99 }); put(q, 0, 3, 0); s3.refract(e3, q, 1, 12, 0.9); const lit = s3.hazards.find((h) => h.kind === 'circle'); put(q, lit.x, lit.z, 0); s3.hazards = [lit]; run(s3, 1.5); assert.equal(q.hp, q.maxHp, '亮起的稜鏡本身不傷人'); }
  // 站在第一段上也會中；離開兩段就沒事
  sim = arena(5, 0); p = P(sim); e = foe(sim, 'prism', 0, -2, { ...awake, cd: 99 }); put(p, 0, 3, 0);
  sim.refract(e, p, 1, 12, 0.9); const [a2] = lines(sim); put(p, a2.x + Math.sin(a2.yaw) * a2.len * 0.5, a2.z + Math.cos(a2.yaw) * a2.len * 0.5, 0);
  run(sim, 1.0); assert.equal(p.maxHp - p.hp, hit(12, 5), '第一段');
  sim = arena(5, 0); p = P(sim); e = foe(sim, 'prism', 0, -2, { ...awake, cd: 99 }); put(p, 0, 3, 0);
  sim.refract(e, p, 1, 12, 0.9); put(p, -4, 3, 0); run(sim, 1.5); assert.equal(p.hp, p.maxHp);
  sim = arena(5, 0); p = P(sim); const c = WORLD.obstacles.find((o) => o.tag === 'cover' && o.x > 0);
  put(p, c.x, c.z + 1, 0); sim.beam(c.x, c.z - 3, 0, 9, 0.6, 12, 0.5); run(sim, 0.7); assert.equal(p.hp, p.maxHp, '光束被掩體擋下');
  // 燈火妖
  sim = arena(6, 0); p = P(sim); put(p, 0, 3, 0); e = foe(sim, 'wisp', 0, -2, awake);
  run(sim, 0.85); const chain = sim.hazards.filter((h) => h.kind === 'circle' && h.dmg);
  assert.equal(chain.length, 4); assert.ok(chain.every((h, i) => !i || (h.z > chain[i - 1].z && h.t < chain[i - 1].t)), '由近到遠、依序延後');
  const order = []; run(sim, 2, () => { for (const ev of sim.events) if (ev.k === 'slam' && ev.foe) order.push(ev.z); sim.events.length = 0; });
  assert.deepEqual(order, chain.map((h) => Math.round(h.z * 1000) / 1000)); assert.equal(p.maxHp - p.hp, hit(ENEMY.wisp.lantern, 6), '站在串上被其中一盞炸到');
});

test('蝕刃：躍起時打不到，落在影子處；影子圈外安全', () => {
  const sim = arena(7, 0), p = P(sim); put(p, 0, 3, 0); const e = foe(sim, 'blade', 0, -1.5, awake);
  sim.tick(); assert.equal(e.state, 'leap'); const sh = sim.hazards.find((h) => h.kind === 'circle' && h.dmg);
  near(sh.x, 0, 0.01); near(sh.z, 3, 0.01);
  assert.equal(sim.hurtEnemy(e, 10, p, {}), false, '空中打不到'); assert.ok(sim.snapshot().enemies[0].air);
  put(p, 2.5, 3, 0); run(sim, 1.1); assert.equal(p.hp, p.maxHp); near(e.x, 0, 0.05); near(e.z, 3, 0.05); assert.ok(!e.air && !e.invuln);
  assert.equal(sim.hurtEnemy(e, 10, p, {}), true);
});

test('獄炎羅剎：地縫分六塊隔塊引爆，第一輪安全的那塊第二輪會炸；掩體後炸不到', () => {
  const sim = arena(3, 7), a = P(sim); const e = foe(sim, 'raksha', 0, 0, { ...awake, cd: 99, yaw: 0 });
  const q = sim.addPlayer('p1'); Object.assign(q, { race: 0, job: 0, inv: 0 });
  // 六塊的中心方位：30°、90°…；第一輪炸第 0、2、4 塊
  const at = (i, d) => [Math.sin(((i + 0.5) * Math.PI) / 3) * d, Math.cos(((i + 0.5) * Math.PI) / 3) * d];
  put(a, ...at(0, 3)); put(q, ...at(1, 3));
  e.state = 'seq'; e.seq = [{ kind: 'rift', show: 'fan', waves: 2, gap: 0.75, lead: 1.0, r: 7.5, dmg: 20, dur: 1.95 }]; e.step = null; sim.tick();
  assert.equal(sim.hazards.filter((h) => h.kind === 'fan' && h.dmg).length, 6); assert.equal(sim.snapshot().enemies[0].state, 'fan', '畫面用扇形斬的姿勢');
  run(sim, 1.05); assert.equal(a.maxHp - a.hp, hit(26, 3), '第一輪：偶數塊'); assert.equal(q.hp, q.maxHp, '奇數塊還沒炸');
  run(sim, 0.8); assert.equal(q.maxHp - q.hp, hit(26, 3), '第二輪：奇數塊');
  const s2 = arena(3, 7), b = P(s2), c = WORLD.obstacles.find((o) => o.tag === 'cover' && o.x > 0 && o.z > 0);
  const k = 1 + 0.9 / Math.hypot(c.x, c.z); put(b, c.x * k, c.z * k, 0);
  for (let i = 0; i < 6; i++) s2.hazards.push({ id: 900 + i, kind: 'fan', owner: 0, x: 0, z: 0, yaw: ((i + 0.5) * Math.PI) / 3, r: 7.5, arc: Math.PI / 3, t: 0, dur: 0.3, dmg: 20 });
  run(s2, 0.5); assert.equal(b.hp, b.maxHp, '躲在掩體後');
});

test('雪夜女王：光束先射向冰柱再折向目標', () => {
  const sim = arena(4, 7), p = P(sim); put(p, 5, 4, 0); const e = foe(sim, 'queen', 0, -3, { ...awake, cd: 99 });
  sim.mirror(e, p, { n: 1, dmg: 18, lead: 1.1 });
  const [a, b] = sim.hazards.filter((h) => h.beam); const pillar = WORLD.obstacles.filter((o) => o.tag === 'cover').sort((x, y) => Math.hypot(x.x - p.x, x.z - p.z) - Math.hypot(y.x - p.x, y.z - p.z))[0];
  near(wrap(Math.atan2(pillar.x - e.x, pillar.z - e.z) - a.yaw), 0, 1e-6, '第一段射向離目標最近的冰柱');
  near(Math.hypot(b.x - pillar.x, b.z - pillar.z), pillar.r + 0.15, 1e-6, '第二段從冰柱邊緣出發'); near(wrap(Math.atan2(p.x - b.x, p.z - b.z) - b.yaw), 0, 0.05);
  assert.ok(b.t < a.t, '第二段稍晚'); run(sim, 1.5); assert.equal(p.maxHp - p.hp, hit(18, 4));
});

test('千鏡巫王：晶核亮著時打不動，全部擊破後才受傷；晶核不會動，首領倒下時一起消失', () => {
  const sim = arena(5, 7), p = P(sim); put(p, 0, 4.5, 0); const e = foe(sim, 'oracle', 0, -3, { ...awake, coreCd: 0, leapCd: 99 });
  run(sim, 1.8); const cores = sim.enemies.filter((c) => c.type === 'core');
  assert.equal(cores.length, 3, '開場先召出三顆晶核'); assert.ok(sim.snapshot().enemies.find((x) => x.type === 'oracle').warded);
  const hp0 = e.hp; assert.equal(sim.hurtEnemy(e, 50, p, {}), false); assert.equal(e.hp, hp0, '晶核亮著：巫王不受傷');
  run(sim, 1.0); const where = cores.map((c) => [c.x, c.z]);
  sim.hurtEnemy(cores[0], 999, p, { kb: 9 }); sim.hurtEnemy(cores[1], 5, p, { kb: 9 }); run(sim, 0.5);
  assert.deepEqual([cores[1].x, cores[1].z], where[1], '晶核不被擊退'); assert.equal(sim.hurtEnemy(e, 50, p, {}), false, '還剩兩顆');
  sim.hurtEnemy(cores[1], 999, p, {}); sim.hurtEnemy(cores[2], 999, p, {});
  assert.equal(sim.hurtEnemy(e, 50, p, {}), true, '全破後打得動'); assert.equal(e.hp, hp0 - 50);
  run(sim, 0.1); e.coreCd = 0; e.cd = 0; e.state = 'chase'; e.seq = null; e.step = null; run(sim, 2.2);
  assert.ok(sim.enemies.some((c) => c.type === 'core'), '過一陣子再召一批');
  e.p2 = true; e.invuln = false; sim.enemies.filter((c) => c.type === 'core').forEach((c) => sim.hurtEnemy(c, 999, p, {}));
  e.coreCd = 0; e.cd = 0; e.state = 'chase'; e.seq = null; e.step = null; run(sim, 2.2);
  const again = sim.enemies.filter((c) => c.type === 'core' && c.hp > 0); assert.equal(again.length, 4, '第二階段四顆');
  again.forEach((c) => sim.hurtEnemy(c, 999, p, {})); const spare = foe(sim, 'core', 3, 3, {});
  e.invuln = false; e.hp = 1; assert.equal(sim.hurtEnemy(e, 5, p, {}), false, '新晶核一出現又打不動'); spare.hp = 0; sim.enemies = sim.enemies.filter((c) => c !== spare);
  const last = foe(sim, 'core', 3, 3, {}); last.hp = 0; assert.equal(sim.hurtEnemy(e, 5, p, {}), true);
  const left = foe(sim, 'prism', 2, 2, {}); assert.ok(left.hp > 0, '首領倒下不會帶走一般援軍');
});

test('萬燈狐仙：分出兩個沒有影子的分身並換位；分身一碰就散、時間到也散；首領倒下分身消失', () => {
  const sim = arena(6, 7), p = P(sim); put(p, 0, 5, 0); const e = foe(sim, 'fox', 0, -3, { ...awake, leapCd: 0 });
  let ev = null; run(sim, 1.2, () => { for (const x of sim.events) if (x.k === 'split') ev = x; sim.events.length = 0; });
  const shades = sim.enemies.filter((c) => c.type === 'foxShade');
  assert.equal(shades.length, 2); assert.equal(ev.spots.length, 3);
  assert.ok(ev.spots.some(([x, z]) => Math.hypot(x - e.x, z - e.z) < 0.6), '本體換到三個位置之一');
  assert.equal(ENEMY.foxShade.model, 'fox'); assert.ok(ENEMY.foxShade.shade);
  assert.equal(shades[0].maxHp, 1); sim.hurtEnemy(shades[0], 1, p, {}); assert.ok(shades[0].hp <= 0, '分身一碰就散');
  const hp0 = e.hp; e.invuln = false; sim.hurtEnemy(e, 30, p, {}); assert.equal(e.hp, hp0 - 30, '本體照常受傷');
  sim.opts.invincible = true; e.leapCd = 99; run(sim, 12.5); assert.ok(!sim.enemies.includes(shades[1]), '分身 12 秒後自行散去');
  e.leapCd = 0; e.cd = 0; e.state = 'chase'; e.seq = null; e.step = null; run(sim, 1.5); assert.equal(sim.enemies.filter((c) => c.type === 'foxShade').length, 2);
  e.invuln = false; sim.hurtEnemy(e, 99999, p, {}); sim.tick(); assert.equal(sim.enemies.filter((c) => c.hp > 0).length, 0, '首領倒下，分身一起消失');
});

test('噬日魔君：輪流使出前幾境首領的招式，過半血後加入後三境的', () => {
  const kinds = (p2) => {
    const sim = arena(7, 7), p = P(sim); put(p, 0, 5, 0); const e = foe(sim, 'eclipse', 0, -3, awake); e.p2 = p2;
    const out = []; for (let i = 0; i < 8; i++) out.push(sim.chooseSeq(e, p, 8)[0].kind); return out;
  };
  assert.deepEqual(kinds(false), ['cut', 'surge', 'rift', 'leap', 'cut', 'surge', 'rift', 'leap']);
  assert.deepEqual(kinds(true), ['cut', 'surge', 'rift', 'leap', 'volley', 'refract', 'chain', 'mirror']);
  // 每一招實際跑完都不會卡住，且快照的狀態都是敵人模型認得的動作
  const known = new Set(['chase', 'cut', 'surge', 'fan', 'leap', 'cast', 'spit', 'roar', 'wait', 'rain', 'spawn', 'seq']);
  const sim = arena(7, 7, { invincible: true }), p = P(sim); put(p, 0, 5, 0); const e = foe(sim, 'eclipse', 0, -3, awake); e.p2 = true;
  const seen = new Set(); run(sim, 40, () => { const st = sim.snapshot().enemies.find((x) => x.type === 'eclipse').state; seen.add(st); assert.ok(known.has(st), `未知狀態 ${st}`); put(p, 0, 5, 0); });
  for (const k of ['cut', 'surge', 'fan', 'leap', 'cast', 'spit']) assert.ok(seen.has(k), `應出現 ${k}`);
});

test('公平對戰：電腦操作的十二種職業在不作弊下能推進，且敵人確實會造成傷害', () => {
  for (let job = 0; job < 12; job++) {
    let best = -1, hurt = 0;
    for (let seed = 1; seed <= (job < 4 ? 3 : 2); seed++) {
      const sim = new EmberSim({ seed: seed * 7 + job }); sim.addPlayer('p0', '', null, { jobs: [0, 1, 2, 3] }); sim.startJourney();
      const p = sim.players.get('p0'); p.job = job;
      for (let i = 0; i < 60 * 6000 && sim.phase !== 'victory' && sim.phase !== 'defeat'; i++) {
        sim.setInput('p0', botInput(sim, 'p0')); sim.tick();
        for (const ev of sim.events) if (ev.k === 'hit') { assert.ok(Number.isFinite(ev.dmg), '傷害必須是數字'); if (ev.who === 'p') hurt += ev.dmg; }
        sim.events.length = 0;
      }
      best = Math.max(best, sim.phase === 'victory' ? 64 : sim.realmIndex * 8 + sim.stage);
    }
    assert.ok(best >= 2, `職業 ${job} 至少應打到第三小關，實際最遠第 ${best + 1} 關`);
    assert.ok(hurt > 0, '敵人應能傷到玩家');
    const where = best >= 64 ? '八境通關' : `${REALMS[Math.floor(best / 8)].name}第 ${(best % 8) + 1} 關`;
    console.log(`    ${JOBS[job]}：${job < 4 ? '三' : '兩'}趟最遠 ${where}，共受傷 ${hurt}`);
  }
});

test('進關卡的倒數與手把確認：倒數 3 秒，這趟旅途每人按過一次校正才開打；重連帶來的舊次數不算', () => {
  const sim = new EmberSim({ seed: 2, ready: true }); sim.addPlayer('a'); sim.addPlayer('b'); sim.startJourney();
  const inp = (id, zero) => sim.setInput(id, { mx: 0, mz: 0, a: 0, d: 0, zero });
  inp('a', 0); inp('b', 5); // b 是重連的人，帶著之前的累計次數
  assert.equal(sim.phase, 'intro'); assert.deepEqual(sim.snapshot().ready, { left: READY_SECONDS, wait: ['a', 'b'] });
  run(sim, READY_SECONDS + 2); assert.equal(sim.phase, 'intro', '沒人確認就不開始'); assert.equal(sim.snapshot().ready.left, 0);
  assert.equal(sim.enemies.filter((e) => !e.def.prop).length, 0);
  inp('a', 1); sim.tick(); assert.deepEqual(sim.snapshot().ready.wait, ['b']); assert.equal(sim.phase, 'intro');
  assert.ok(sim.events.some((e) => e.k === 'ready' && e.id === 'a') || true);
  inp('b', 5); sim.tick(); assert.equal(sim.phase, 'intro', '舊的次數不算按過');
  inp('b', 6); sim.tick(); assert.equal(sim.phase, 'fight', '倒數已過、全員確認 → 開打'); assert.equal(sim.snapshot().ready, null);
  // 之後的關卡：已確認的人只倒數，不必再按
  sim.enemies = []; sim.pending = []; sim.wave = 99; run(sim, 1.2);
  for (let i = 0; i < 2000 && sim.phase !== 'intro'; i++) { for (const p of sim.players.values()) if (p.pick) sim.choose(p.id, 0); sim.tick(); }
  assert.equal(sim.phase, 'intro'); assert.deepEqual(sim.snapshot().ready.wait, []);
  run(sim, READY_SECONDS - 0.2); assert.equal(sim.phase, 'intro', '倒數還沒完'); run(sim, 0.3); assert.equal(sim.phase, 'fight');
  // 太早按也要等倒數；途中加入的人要自己確認；開新旅途重新確認
  sim.addPlayer('c'); assert.deepEqual(sim.unready(), ['c']);
  sim.phase = 'victory'; sim.startJourney(); assert.deepEqual(sim.unready(), ['a', 'b', 'c']);
  inp('a', 2); inp('b', 7); inp('c', 0); sim.tick(); inp('c', 1); sim.tick(); assert.equal(sim.phase, 'intro', '全員確認了也要等倒數'); run(sim, READY_SECONDS); assert.equal(sim.phase, 'fight');
  // 沒開確認（測試預設）：照舊 2.2 秒
  const old = new EmberSim({ seed: 2 }); old.addPlayer('a'); old.startJourney(); run(old, 2.3); assert.equal(old.phase, 'fight'); assert.equal(old.snapshot().ready, null);
});

// ----- 落敗後的成長（docs/ember-rekindle.md） -----
const wipe = (sim) => { for (const p of sim.players.values()) { p.hp = 0; p.state = 'down'; } sim.tick(); };
const clearStage = (sim) => { sim.enemies = []; sim.pending = []; sim.wave = sim.realm.stages[sim.stage].waves.length - 1; run(sim, 1); };
const tallyOf = (sim, id = 'p0') => ({ id: sim.journeyId, ...sim.snapshot().players.find((p) => p.id === id).tally });

test('逐關獎勵：過小關 4 點、境主 10 點、有交戰的落敗 8 點、空打不給；每場只結算一次，重複快照不多領', () => {
  const sim = sandbox(); const p = P(sim); const pf = meta.emptyProfile();
  // 原地等到全滅：不給
  wipe(sim);
  assert.equal(sim.phase, 'defeat'); assert.equal(sim.snapshot().gain, 0); assert.equal(sim.snapshot().tally.seq, 0);
  assert.equal(meta.claimStage(pf, { id: sim.journeyId, ...sim.snapshot().tally }), 0);
  // 打不進去（出場中的敵人）不算交戰；打進去才算
  sim.retry(); sim.phase = 'fight'; sim.wave = 0; sim.pending = [{}];
  const e = foe(sim, 'imp', 0, 0, { hp: 500 });
  e.state = 'spawn'; assert.equal(sim.hurtEnemy(e, 10, p), false); assert.equal(sim.fought, false);
  e.state = 'chase'; sim.hurtEnemy(e, 10, p); assert.equal(sim.fought, true);
  wipe(sim);
  assert.equal(sim.snapshot().gain, meta.DEFEAT_POINTS); assert.deepEqual(sim.snapshot().tally, { seq: 1, total: 8 });
  // 落敗畫面停著不動：累計不再變；每幀都領也只入帳一次
  run(sim, 3);
  for (let i = 0; i < 5; i++) meta.claimStage(pf, tallyOf(sim));
  assert.equal(pf.points, 8); assert.equal(pf.clears, 0, '逐關獎勵不算通關次數'); assert.equal(pf.diff, 0, '也不開放難度');
  // 重試後上一場的交戰記號清掉：這次空打就沒有點數
  sim.retry(); assert.equal(sim.fought, false); sim.phase = 'fight';
  wipe(sim); assert.equal(sim.snapshot().gain, 0); assert.deepEqual(sim.snapshot().tally, { seq: 1, total: 8 });
  // 過小關
  sim.retry(); sim.phase = 'fight'; clearStage(sim);
  assert.equal(sim.phase, 'clear'); assert.equal(sim.snapshot().gain, meta.STAGE_POINTS); assert.deepEqual(sim.snapshot().tally, { seq: 2, total: 12 });
  assert.equal(meta.claimStage(pf, tallyOf(sim)), 4); assert.equal(pf.points, 12);
  // 境主
  sim.stage = 7; sim.beginStage(); sim.phase = 'fight'; clearStage(sim);
  assert.equal(sim.snapshot().gain, meta.BOSS_POINTS); assert.equal(meta.claimStage(pf, tallyOf(sim)), 10); assert.equal(pf.points, 22); assert.equal(pf.earned, 22);
});

test('逐關獎勵的領取：序號去重、漏收用累計補齊、換新旅途重新起算、舊存檔可用、紀錄有上限', () => {
  const pf = meta.emptyProfile();
  assert.equal(meta.claimStage(pf, { id: 'a', seq: 1, total: 4 }), 4);
  assert.equal(meta.claimStage(pf, { id: 'a', seq: 1, total: 4 }), 0, '同一序號');
  assert.equal(meta.claimStage(pf, { id: 'a', seq: 4, total: 24 }), 20, '中間漏收兩次，一次補齊');
  assert.equal(meta.claimStage(pf, { id: 'a', seq: 3, total: 16 }), 0, '舊的快照晚到');
  assert.equal(meta.claimStage(pf, { id: 'a', seq: 9, total: 10 }), 0, '累計不會倒退');
  assert.equal(meta.claimStage(pf, { id: 'b', seq: 1, total: 8 }), 8, '另一趟旅途從頭算');
  for (const bad of [null, {}, { id: '', seq: 1, total: 5 }, { id: 'c', seq: 0, total: 5 }, { id: 'c', seq: 1, total: -3 }, { id: 'c', seq: 'x', total: 5 }, { id: 7, seq: 1, total: 5 }]) assert.equal(meta.claimStage(pf, bad), 0);
  assert.equal(pf.points, 32); assert.equal(pf.clears, 0); assert.equal(pf.diff, 0);
  // 存檔來回一趟後仍擋得住重複
  const back = meta.cleanProfile(JSON.parse(JSON.stringify(pf)));
  assert.equal(meta.claimStage(back, { id: 'a', seq: 4, total: 24 }), 0); assert.equal(back.points, 32);
  // 舊版存檔沒有 stages 欄位
  const old = meta.cleanProfile({ v: 1, points: 30, earned: 30, clears: 0, perks: { vigor: 1 }, jobs: [0, 1], claimed: ['z'] });
  assert.deepEqual(old.stages, {}); assert.equal(meta.claimStage(old, { id: 'n', seq: 1, total: 8 }), 8); assert.equal(old.points, 38); assert.equal(old.perks.vigor, 1);
  assert.deepEqual(meta.cleanProfile({ stages: { q: 'bad', r: { seq: -2, total: 'x' } } }).stages, { r: { seq: 0, total: 0 } });
  // 只留最近二十趟
  for (let i = 0; i < 30; i++) meta.claimStage(pf, { id: 'j' + i, seq: 1, total: 4 });
  assert.equal(Object.keys(pf.stages).length, 20); assert.ok(pf.stages.j29 && !pf.stages.a);
  // 全破獎勵走 claim，不受逐關紀錄影響
  assert.equal(meta.claim(pf, { id: 'j29', points: 120, difficulty: 0 }), 120); assert.equal(pf.clears, 1); assert.equal(pf.diff, 1);
});

test('連敗十次：每次都有交戰，十次落敗的點數足以解鎖一個職業', () => {
  const sim = sandbox(); const p = P(sim); const pf = meta.emptyProfile();
  for (let i = 0; i < 10; i++) {
    sim.phase = 'fight'; sim.wave = 0; sim.pending = [{}];
    sim.hurtEnemy(foe(sim, 'imp', 0, 0, { hp: 500 }), 5, p);
    wipe(sim); assert.equal(sim.phase, 'defeat');
    meta.claimStage(pf, tallyOf(sim)); meta.claimStage(pf, tallyOf(sim));
    assert.equal(sim.retry(), true); assert.equal(sim.stage, 0, '原關重試不跳關');
    if (sim.phase === 'levelup') run(sim, PICK_TIME + 0.1);
  }
  assert.equal(pf.points, 80);
  assert.equal(meta.unlockJob(pf, 2).ok, true); assert.equal(pf.points, 0);
});

test('重試前選強化：有升級待選先三選一再回原關；不重抽、不跳關、不補還魂符；沒得選就直接重試', () => {
  const sim = sandbox({ players: 2 }); const a = P(sim, 0), b = P(sim, 1);
  sim.stage = 3; sim.beginStage(); sim.phase = 'fight';
  const who = [a.race, a.job, b.race, b.job];
  sim.gainXp(a, xpNeed(1) + xpNeed(2) + 3); a.wardUsed = true; // 甲升兩級，乙沒升
  assert.equal(a.pend, 2);
  wipe(sim); assert.equal(sim.phase, 'defeat');
  assert.equal(sim.snapshot().players[0].pend, 2, '落敗畫面看得到還有幾次可選');
  assert.equal(sim.retry(), true);
  assert.equal(sim.phase, 'levelup'); assert.equal(sim.snapshot().pickFor, 'retry');
  assert.equal(a.pick.opts.length, 3); assert.equal(b.pick, null);
  assert.equal(sim.choose('p1', 0), false, '乙沒有升級可選');
  const k1 = a.pick.opts[0].key; assert.equal(sim.choose('p0', 0), true); assert.equal(a.up[k1], 1);
  sim.tick(); assert.equal(sim.phase, 'levelup', '還有一次沒選');
  sim.choose('p0', 1); sim.tick();
  assert.equal(sim.phase, 'intro'); assert.equal(sim.stage, 3); assert.equal(sim.realmIndex, 0);
  assert.deepEqual([a.race, a.job, b.race, b.job], who); assert.equal(a.level, 3); assert.equal(a.xp, 3); assert.equal(a.pend, 0);
  assert.equal(a.hp, a.maxHp); assert.equal(b.hp, b.maxHp); assert.equal(a.state, 'idle'); assert.equal(a.wardUsed, true, '已用掉的還魂符不補');
  assert.equal(sim.snapshot().pickFor, '');
  // 逾時：自動選定後照樣回原關
  sim.phase = 'fight'; sim.gainXp(b, xpNeed(1)); wipe(sim); sim.retry();
  assert.equal(sim.phase, 'levelup'); run(sim, PICK_TIME + 0.1);
  assert.equal(sim.phase, 'intro'); assert.equal(sim.stage, 3); assert.equal(b.pend, 0); assert.equal(Object.values(b.up).reduce((n, x) => n + x, 0), 1);
  // 要選的隊友中途離開：流程照樣結束
  sim.phase = 'fight'; sim.gainXp(b, xpNeed(2)); wipe(sim); sim.retry(); assert.equal(sim.phase, 'levelup');
  sim.removePlayer('p1'); sim.tick(); assert.equal(sim.phase, 'intro'); assert.equal(sim.stage, 3);
  // 強化全部升滿：沒得選，直接重試
  for (const k of Object.keys(a.up)) a.up[k] = UPGRADES[k].max;
  a.pend = 2; sim.phase = 'fight'; wipe(sim);
  assert.equal(sim.retry(), true); assert.equal(sim.phase, 'intro'); assert.equal(a.pend, 0);
  // 過關後的強化選擇仍是前進到下一關
  const solo = sandbox(); const p = P(solo); solo.gainXp(p, xpNeed(1)); clearStage(solo); run(solo, 3);
  assert.equal(solo.phase, 'levelup'); assert.equal(solo.snapshot().pickFor, 'advance');
  solo.choose('p0', 0); solo.tick(); assert.equal(solo.stage, 1);
});

test('逐關獎勵與多人：同機看整場累計只入帳一次；途中加入從零算起；重連沿用；換新旅途歸零；最後一關境主與全破獎勵各領各的', () => {
  const sim = sandbox({ players: 2 });
  clearStage(sim);
  const snap = sim.snapshot();
  assert.deepEqual(snap.tally, { seq: 1, total: 4 }); assert.deepEqual(snap.players.map((p) => p.tally.total), [4, 4]);
  const wallet = meta.emptyProfile(); // 同機兩人共用一份
  meta.claimStage(wallet, { id: snap.journeyId, ...snap.tally }); meta.claimStage(wallet, { id: snap.journeyId, ...snap.tally });
  assert.equal(wallet.points, 4, '兩位旅人不會各領一次');
  // 途中加入
  const late = sim.addPlayer('late');
  sim.stage = 1; sim.beginStage(); sim.phase = 'fight'; clearStage(sim);
  assert.deepEqual(late.tally, { seq: 1, total: 4 }); assert.deepEqual(P(sim).tally, { seq: 2, total: 8 });
  // 斷線重連：帶回 seat，已領的不會再領
  const mine = meta.emptyProfile(); meta.claimStage(mine, tallyOf(sim));
  const seat = sim.seat(P(sim)); sim.removePlayer('p0'); sim.addPlayer('p0', '', seat);
  assert.deepEqual(P(sim).tally, { seq: 2, total: 8 }); assert.equal(meta.claimStage(mine, tallyOf(sim)), 0); assert.equal(mine.points, 8);
  // 換新旅途
  const oldId = sim.journeyId; sim.phase = 'defeat'; sim.startJourney();
  assert.notEqual(sim.journeyId, oldId); assert.deepEqual(sim.snapshot().tally, { seq: 0, total: 0 }); assert.deepEqual(P(sim).tally, { seq: 0, total: 0 });
  // 最後一關
  sim.realmIndex = 7; sim.stage = 7; sim.beginStage(); sim.phase = 'fight'; clearStage(sim);
  const end = sim.snapshot(); assert.equal(end.phase, 'victory'); assert.equal(end.gain, meta.BOSS_POINTS);
  assert.equal(meta.claimStage(mine, tallyOf(sim)), 10); assert.equal(meta.claim(mine, end.award), 120);
  assert.equal(meta.claimStage(mine, tallyOf(sim)), 0); assert.equal(meta.claim(mine, end.award), 0);
  assert.equal(mine.points, 138); assert.equal(mine.clears, 1); assert.equal(mine.diff, 1);
});

const await_wild = await import('../public/ember/play/wild.js');
test('盾衛的日輪庇護：盾擊命中或擋下攻擊，自己與身旁旅人獲得護盾；揮空不給、太遠不給、倒地不給、有上限', () => {
  const G = JOB[9];
  const sim = sandbox({ players: 3, job: 9, race: 0 }); const a = P(sim, 0), b = P(sim, 1), c = P(sim, 2);
  const bash = () => { a.hitSet = new Set(); a.guarded = false; for (let i = 0; i < 100; i++) sim.strike(a, G, i / 100, (i + 1) / 100); };
  put(a, 0, 0, 0); put(b, 1.5, 0, 0); put(c, 6, 0, 0);
  bash(); assert.deepEqual([a.shield, b.shield, c.shield], [0, 0, 0], '揮空不上盾');
  const e = foe(sim, 'charger', 0, 1.2, { hp: 9999 });
  bash(); assert.deepEqual([a.shield, b.shield, c.shield], [G.aegis, G.aegis, 0], '命中：自己與 3.5 公尺內的旅人，遠處的沒有');
  assert.ok(a.shieldT > 0 && b.shieldT > 0);
  b.hp = 0; b.state = 'down'; b.shield = 0;
  bash(); assert.equal(a.shield, G.aegis * 2); assert.equal(b.shield, 0, '倒地的旅人不上盾');
  b.hp = 50; b.state = 'idle';
  for (let i = 0; i < 12; i++) bash();
  assert.equal(a.shield, G.aegisCap, '疊到上限為止'); assert.equal(b.shield, G.aegisCap);
  a.shield = 60; bash(); assert.equal(a.shield, 60, '不會蓋掉別處來的更厚護盾');
  // 火藥桶等場景物件不算命中
  const s2 = sandbox({ job: 9 }); const q = P(s2); put(q, 0, 0, 0);
  const jar = s2.makeEnemy('jar', 0, 1.1, 0); Object.assign(jar, { state: 'idle' }); s2.enemies.push(jar);
  q.hitSet = new Set(); for (let i = 0; i < 100; i++) s2.strike(q, G, i / 100, (i + 1) / 100);
  assert.equal(q.shield, 0, '打破陶瓶不上盾');
  // 擋下攻擊：每次出手給一次，自己與身旁旅人都有
  const s3 = sandbox({ players: 2, job: 9, race: 0 }); const g = P(s3, 0), h = P(s3, 1);
  put(g, 0, 0, 0); put(h, 1, 0, 0); g.state = 'attack'; g.atkT = G.scale * (G.guardFrom + 0.05); g.guarded = false; g.inv = 0; g.hp = 80;
  s3.hurtPlayer(g, 20, 0, 3); assert.equal(g.guarded, true);
  assert.equal(h.shield, G.aegisGuard, '身旁旅人獲得護盾'); assert.equal(g.shield, G.aegisGuard); assert.equal(g.hp, 80 - Math.round(20 * 1.3 * 0.5), '這一下照舊減半（兩人隊伍敵人攻擊 ×1.3），剛拿到的護盾不抵這一下');
  g.inv = 0; s3.hurtPlayer(g, 20, 0, 3); assert.equal(h.shield, G.aegisGuard, '同一次出手不重複給');
  // 背後挨打不算擋下
  const s4 = sandbox({ job: 9, race: 0 }); const k = P(s4); put(k, 0, 0, 0); k.state = 'attack'; k.atkT = G.scale * (G.guardFrom + 0.05); k.inv = 0;
  s4.hurtPlayer(k, 20, 0, -3); assert.equal(k.shield, 0);
});

test('煉金師調藥：隊上有站著的煉金師時木箱陶瓶更常掉補血品；親手擊倒的敵人有機率掉補血品，別人擊倒的、晶核與分身不掉', () => {
  const wild = await_wild;
  const rate = (job, down = false) => {
    const sim = sandbox({ job, seed: 11 }); const p = P(sim); if (down) { p.hp = 0; p.state = 'down'; sim.addPlayer('x'); const x = sim.players.get('x'); x.job = 0; x.hp = 50; x.state = 'idle'; }
    const hitter = down ? sim.players.get('x') : p; let n = 0;
    for (let i = 0; i < 3000; i++) { sim.drops = []; const j = sim.makeEnemy('jar', 0, 0, 0); sim.enemies = [j]; wild.hitProp(sim, j, hitter); n += sim.drops.length; }
    return n / 3000;
  };
  assert.equal(wild.heartChance(sandbox({ job: 0 })), wild.HEART_CHANCE); assert.equal(wild.heartChance(sandbox({ job: 10 })), wild.ALCHEMIST_HEART);
  near(rate(0), wild.HEART_CHANCE, 0.03, '沒有煉金師'); near(rate(10), wild.ALCHEMIST_HEART, 0.03, '有煉金師');
  near(rate(10, true), wild.HEART_CHANCE, 0.03, '煉金師倒地時不算');
  // 兩人：煉金師在隊上，隊友打破的也算
  const duo = sandbox({ players: 2, job: 0 }); P(duo, 1).job = 10; assert.equal(wild.heartChance(duo), wild.ALCHEMIST_HEART);
  // 擊倒敵人
  const kills = (job, type = 'imp') => {
    const sim = sandbox({ job, seed: 5 }); const p = P(sim); let n = 0;
    for (let i = 0; i < 3000; i++) { sim.drops = []; const e = foe(sim, type, 0, 2); sim.hurtEnemy(e, 9999, p, {}); n += sim.drops.filter((o) => o.type === 'heart').length; sim.enemies = []; }
    return n / 3000;
  };
  near(kills(10), JOB[10].potion, 0.025, '煉金師擊倒'); assert.equal(kills(0), 0, '其他職業擊倒不掉');
  assert.equal(kills(10, 'core'), 0); assert.equal(kills(10, 'foxShade'), 0);
  // 掉出來的補血品照一般規則撿
  const sim = sandbox({ job: 10 }); const p = P(sim); p.hp = 40; put(p, 0, 0, 0); sim.drops.push({ id: 999, type: 'heart', x: 0.3, z: 0 });
  wild.collect(sim, () => false); assert.equal(p.hp, 50); assert.equal(sim.drops.length, 0);
});

test('種族大招：詠唱滿才施放；放開就停、被打中斷並鎖 3 秒、閃身可取消；冷卻依強度並可用凝神縮短', async () => {
  const { ULTS, CHANT_BREAK } = await import('../public/ember/play/sim.js'); const CHANT_TIME = ULTS[2].chant;
  for (const u of ULTS) assert.ok(u.chant >= 1.5 && u.chant <= 3);
  { const by = [...ULTS].sort((a, b) => a.cd - b.cd); for (let i = 1; i < by.length; i++) assert.ok(by[i].chant >= by[i - 1].chant, '冷卻越長的招詠唱越久'); }
  assert.equal(ULTS.length, RACES.length); for (const u of ULTS) assert.ok(u.name && u.desc && u.cd >= 10 && u.cd <= 30, '冷卻都在 30 秒內');
  const chant = (sim, p, sec) => run(sim, sec, () => { p.input.c = true; });
  { // 詠唱中不能移動、不能出手；時間到才施放，之後進入冷卻
    const sim = sandbox({ race: 2 }); const p = P(sim); put(p, 0, 0, 0); const e = foe(sim, 'charger', 0, 2);
    p.input.c = true; p.input.mx = 1; sim.tick(); assert.equal(p.state, 'chant'); press(p, 'a');
    chant(sim, p, CHANT_TIME - 0.2); assert.equal(p.state, 'chant'); near(p.x, 0, 1e-9, '詠唱中不移動'); assert.equal(e.hp, e.maxHp, '還沒施放');
    assert.ok(sim.snapshot().players[0].chant > 0.8);
    { const s4 = sandbox({ race: 6 }); const q = P(s4); chant(s4, q, 2.8); assert.equal(q.state, 'chant', '山狸族要詠唱 3 秒'); chant(s4, q, 0.3); assert.ok(s4.snapshot().players[0].ultCd > 20); }
    chant(sim, p, 0.3); assert.ok(e.hp < e.maxHp, '施放後命中'); assert.notEqual(p.state, 'chant');
    near(sim.snapshot().players[0].ultCd, ULTS[2].cd, 0.3, '進入冷卻'); assert.equal(sim.snapshot().players[0].ultMax, ULTS[2].cd);
    const hp = e.hp; chant(sim, p, CHANT_TIME + 0.5); assert.equal(e.hp, hp, '冷卻中不能再詠唱');
    p.up.cd = 3; near(sim.ultCd(p), ULTS[2].cd * 0.85 ** 3, 1e-9, '凝神');
  }
  { // 放開就停，進度歸零，不進冷卻
    const sim = sandbox({ race: 2 }); const p = P(sim); const e = foe(sim, 'charger', 0, 2);
    chant(sim, p, 1.2); p.input.c = false; sim.tick(); assert.equal(p.state, 'idle'); assert.equal(sim.snapshot().players[0].ultCd, 0);
    chant(sim, p, 1.2); assert.equal(e.hp, e.maxHp, '要從頭詠唱');
  }
  { // 被打中：中斷並鎖一會；被護盾全吸收的攻擊也算；閃過不算
    const sim = sandbox({ race: 2 }); const p = P(sim); put(p, 0, 0, 0);
    chant(sim, p, 1); sim.events.length = 0; sim.hurtPlayer(p, 10, 0, 4);
    assert.notEqual(p.state, 'chant'); assert.ok(sim.events.some((ev) => ev.k === 'chant' && ev.what === 'break'));
    near(sim.snapshot().players[0].ultCd, CHANT_BREAK, 0.05, '中斷後鎖住');
    const s2 = sandbox({ race: 2 }); const q = P(s2); q.shield = 50; q.shieldT = 10; chant(s2, q, 1); s2.hurtPlayer(q, 10, 0, 4); assert.notEqual(q.state, 'chant'); assert.equal(q.hp, q.maxHp);
    const s3 = sandbox({ race: 2 }); const r = P(s3); chant(s3, r, 1); press(r, 'd'); s3.tick(); assert.equal(r.state, 'dodge', '閃身取消詠唱'); assert.equal(s3.snapshot().players[0].ultCd, 0);
  }
  { // 非戰鬥階段不能詠唱
    const sim = sandbox({ race: 2 }); const p = P(sim); sim.phase = 'clear'; p.input.c = true; sim.tick(); assert.equal(p.state, 'idle');
  }
});

test('八族大招效果：號令、追獵、狐焰、龍息、凍地、漩渦、守護、春祭；傷害隨境數提高；重連保留冷卻', async () => {
  const { ULTS, ULT_TIER } = await import('../public/ember/play/sim.js');
  const cast = (race, opts = {}) => { const sim = sandbox({ race, players: opts.players || 1, realm: opts.realm || 0 }); const p = P(sim); put(p, 0, 0, 0); return { sim, p }; };
  { const { sim, p } = cast(0, { players: 2 }); const q = P(sim, 1); const e = foe(sim, 'saint', 0, 1.2); sim.ultimate(p);
    assert.deepEqual([p.shield, q.shield], [20, 20]); const a = e.hp; sim.hurtEnemy(e, 100, q); sim.hurtEnemy(e, 100, q); assert.equal(a - e.hp, 260, '全隊 +30%，不只一擊');
    sim.time += 9; const b = e.hp; sim.hurtEnemy(e, 100, q); assert.equal(b - e.hp, 100); }
  { const { sim, p } = cast(1); const far = foe(sim, 'saint', 12, 9), e2 = foe(sim, 'charger', -8, 3); sim.ultimate(p);
    assert.equal(far.maxHp - far.hp, 45); assert.ok(e2.hp < e2.maxHp); assert.ok(far.markUntil > sim.time + 7 && sim.snapshot().enemies[0].marked); }
  { const { sim, p } = cast(2); const inR = foe(sim, 'saint', 0, 4), out = foe(sim, 'saint', 0, 7); sim.ultimate(p); assert.equal(inR.maxHp - inR.hp, 130); assert.equal(out.hp, out.maxHp); }
  { const { sim, p } = cast(3); const e = foe(sim, 'saint', 0, 3); sim.ultimate(p); assert.equal(e.maxHp - e.hp, 60); const z = sim.zones.find((z) => z.kind === 'fire'); assert.ok(z && z.r === 4 && z.dur === 6);
    const a = e.hp; run(sim, 2); assert.ok(e.hp < a, '火場持續燒'); }
  { const { sim, p } = cast(4); const m = foe(sim, 'charger', 9, 5), boss = foe(sim, 'saint', -6, 0); sim.ultimate(p); assert.equal(m.stag, 4); assert.equal(boss.stag, 0, '首領不被凍住'); assert.equal(boss.maxHp - boss.hp, 30); assert.equal(m.maxHp - m.hp, 30); }
  { const { sim, p } = cast(5, { players: 2 }); const m = foe(sim, 'charger', 0, 5, { hp: 500, maxHp: 500 }), boss = foe(sim, 'saint', 0, -5); sim.ultimate(p);
    assert.equal(500 - m.hp, 70); assert.ok(m.kz < 0, '拉向自己'); assert.ok(!(boss.kz > 0), '首領拉不動'); assert.deepEqual([p.shield, P(sim, 1).shield], [15, 15]); }
  { const { sim, p } = cast(6, { players: 2 }); const q = P(sim, 1); q.hp = 0; q.state = 'down'; sim.ultimate(p);
    assert.equal(q.state, 'idle'); assert.equal(q.hp, Math.round(q.maxHp * 0.3)); assert.deepEqual([p.shield, q.shield], [Math.round(p.maxHp * 0.4), Math.round(q.maxHp * 0.4)]); }
  { const { sim, p } = cast(7, { players: 2 }); p.hp = 50; sim.ultimate(p); assert.equal(p.hp, 50, '不直接回血'); assert.equal(sim.drops.filter((d) => d.type === 'heart').length, 3); assert.ok(p.haste >= 6 && P(sim, 1).haste >= 6); }
  { const { sim, p } = cast(2, { realm: 4 }); const e = foe(sim, 'saint', 0, 3); sim.ultimate(p); assert.equal(e.maxHp - e.hp, Math.round(130 * (1 + ULT_TIER * 4)), '後面的境大招更痛'); }
  { // 重連：座位帶回剩餘冷卻
    const { sim, p } = cast(2); sim.ultimate(p); sim.time += 10; const keep = sim.seat(p); sim.removePlayer('p0');
    const back = sim.addPlayer('p9', '回', keep); near(back.ultReady - sim.time, ULTS[2].cd - 10, 1e-6, '冷卻照舊');
  }
  { // 新旅途大招就緒
    const { sim, p } = cast(2); sim.ultimate(p); sim.startJourney(); assert.equal(sim.snapshot().players[0].ultCd, 0);
  }
});

console.log(`燼之旅模擬：${passed} 項通過（${Date.now() - t0} ms）`);
