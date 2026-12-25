// 《手機神槍手》無頭模擬測試：開局、瞄準射擊、彈匣與換彈、敵人突破防線、結算重開
// 執行：node test/gun.test.mjs
import assert from 'node:assert/strict';
import { GunGame, FIELD, MAG_SIZE, MAX_HP, project, hitTest } from '../server/gun.js';

const DT = 1 / 60;
const step = (g, sec) => { for (let i = 0; i < Math.round(sec / DT); i++) g.update(DT); };
const toAim = (x, y) => [x / (FIELD.w / 2) - 1, y / (FIELD.h / 2) - 1];
const aimAtButton = (g, i = 0) => toAim(g.buttons[i].x, g.buttons[i].y);
function shootEnemy(g, side, e, part = 'body') {
  const p = project(e);
  const y = e.type === 'drone' ? p.y : part === 'head' ? p.y - p.h * 0.82 : p.y - p.h * 0.4;
  step(g, 0.15); // 等射速冷卻
  const p2 = project(e);
  return g.fire(side, ...toAim(p2.x, e.type === 'drone' ? p2.y : y + (p2.y - p.y)));
}

// 1. 大廳：沒瞄準靶子不會開始；瞄準正中間的靶子開槍就開始
{
  const g = new GunGame({ seed: 1, story: false });
  g.setConnected('A', true, '測試');
  assert.equal(g.phase, 'lobby');
  assert.equal(g.fire('A', -0.9, -0.9).hit, false);
  assert.equal(g.phase, 'lobby');
  assert.equal(g.players.A.ammo, MAG_SIZE - 1, '大廳也會消耗子彈（可以練換彈）');
  step(g, 0.2);
  g.fire('A', ...aimAtButton(g));
  assert.equal(g.phase, 'playing');
  assert.equal(g.wave, 1);
  assert.equal(g.players.A.ammo, MAG_SIZE, '開局補滿彈匣');
  assert.equal(g.buttons.length, 0);
  assert.equal(g.mode, 'endless');
  console.log('✓ 射靶開始');
}

// 2. 射擊：打中身體扣血、打頭兩倍、打倒得分；沒打中歸零連擊
{
  const g = new GunGame({ seed: 2, story: false });
  g.setConnected('A', true);
  g.start();
  g.enemies.length = 0; g.toSpawn = 0; g.droneTimer = 999;
  const tank = g.spawn('tank', { lane: 0, t: 0.5 });
  assert.equal(hitTest(tank, 10, 10), null);
  let r = shootEnemy(g, 'A', tank);
  assert.deepEqual([r.hit, r.head, r.kill], [true, false, false]);
  assert.equal(tank.hp, 3);
  r = shootEnemy(g, 'A', tank, 'head');
  assert.deepEqual([r.hit, r.head], [true, true]);
  assert.equal(tank.hp, 1);
  r = shootEnemy(g, 'A', tank);
  assert.equal(r.kill, true);
  assert.ok(!g.enemies.includes(tank));
  assert.ok(g.players.A.score >= 300);
  assert.equal(g.players.A.combo, 3);
  step(g, 0.15);
  assert.equal(g.fire('A', -0.95, -0.95).hit, false);
  assert.equal(g.players.A.combo, 0);
  // 近的敵人擋住遠的
  const far = g.spawn('grunt', { lane: 0, t: 0.75 }), near = g.spawn('grunt', { lane: 0, t: 0.9 });
  const pf = project(far);
  assert.ok(hitTest(near, pf.x, pf.y - pf.h * 0.4), '遠的敵人身體落在近的敵人身上');
  step(g, 0.15);
  g.fire('A', ...toAim(pf.x, pf.y - pf.h * 0.4));
  assert.ok(g.enemies.includes(far) && !g.enemies.includes(near));
  console.log('✓ 命中、爆頭、擊倒、遮擋');
}

// 3. 彈匣：打完就是空槍；槍口朝上時不能開槍；朝前才裝好
{
  const g = new GunGame({ seed: 3, story: false });
  g.setConnected('A', true);
  g.start(); g.toSpawn = 0; g.enemies.length = 0; g.droneTimer = 999; g.breakLeft = 999;
  for (let i = 0; i < MAG_SIZE; i++) { step(g, 0.15); assert.equal(g.fire('A', 0, -0.9).ok, true); }
  assert.equal(g.players.A.ammo, 0);
  step(g, 0.15);
  const r = g.fire('A', 0, -0.9);
  assert.deepEqual([r.ok, r.empty], [false, true]);
  g.reload('A', 'up');
  assert.equal(g.players.A.reloading, true);
  assert.equal(g.players.A.ammo, 0, '槍口朝上還沒裝好');
  step(g, 0.15);
  assert.equal(g.fire('A', 0, -0.9).ok, false, '槍口朝上不能開槍');
  g.reload('A', 'done');
  assert.equal(g.players.A.ammo, MAG_SIZE);
  assert.equal(g.players.A.reloading, false);
  step(g, 0.15);
  assert.equal(g.fire('A', 0, -0.9).ok, true);
  // 射速上限
  assert.equal(g.fire('A', 0, -0.9).ok, false);
  console.log('✓ 彈匣與換彈');
}

// 4. 不開槍：敵人走到面前攻擊，血量歸零結束；結算鎖 1.5 秒後射靶再來一局
{
  const g = new GunGame({ seed: 4, story: false });
  g.setConnected('A', true);
  g.start();
  let t = 0;
  while (g.phase === 'playing' && t < 180) { g.update(DT); t += DT; }
  assert.equal(g.phase, 'over', '放著不管會輸');
  assert.equal(g.hp, 0);
  assert.ok(t > 8, `不會一開始就輸（${t.toFixed(1)}s）`);
  const snap = g.snapshot();
  assert.equal(snap.buttons[0].label, '再來一局');
  g.fire('A', ...aimAtButton(g));
  assert.equal(g.phase, 'over', '剛結束時鎖住，避免連射誤觸');
  step(g, 1.6);
  if (g.players.A.ammo === 0) g.reload('A');
  g.fire('A', ...aimAtButton(g));
  assert.equal(g.phase, 'playing');
  assert.equal(g.hp, MAX_HP);
  console.log(`✓ 防線被突破（${t.toFixed(0)} 秒）與重開`);
}

// 5. 自動瞄準的腳本玩家可以撐過好幾波；快照可序列化
{
  const g = new GunGame({ seed: 5, story: false });
  g.setConnected('A', true); g.setConnected('B', true);
  g.start();
  let t = 0, cd = 0;
  while (g.phase === 'playing' && g.wave < 4 && t < 240) {
    g.update(DT); t += DT; cd -= DT;
    if (cd > 0) continue;
    for (const s of ['A', 'B']) {
      const p = g.players[s];
      if (p.ammo === 0) { g.reload(s, 'up'); g.reload(s, 'done'); continue; }
      const tgt = [...g.enemies].sort((u, v) => v.t - u.t)[s === 'A' ? 0 : 1] || g.enemies[0];
      if (!tgt) continue;
      const pr = project(tgt);
      g.fire(s, ...toAim(pr.x, tgt.type === 'drone' ? pr.y : pr.y - pr.h * 0.4));
    }
    cd = 0.35;
  }
  assert.ok(g.wave >= 4, `撐到第 4 波（實際第 ${g.wave} 波，phase=${g.phase}）`);
  const s = JSON.parse(JSON.stringify(g.snapshot()));
  assert.equal(s.game, 'gun');
  assert.ok(s.score > 0 && s.players.A.kills + s.players.B.kills > 10);
  for (const e of s.enemies) assert.ok(Number.isFinite(e.x) && Number.isFinite(e.y) && e.h > 0);
  console.log(`✓ 雙人腳本撐到第 ${g.wave} 波，總分 ${s.score}`);
}

// 6. 離線：沒有人時遊戲暫停
{
  const g = new GunGame({ seed: 6, story: false });
  g.setConnected('A', true); g.start();
  step(g, 3);
  const before = JSON.stringify(g.enemies.map((e) => e.t));
  g.setConnected('A', false);
  step(g, 5);
  assert.equal(JSON.stringify(g.enemies.map((e) => e.t)), before);
  assert.equal(g.hp, MAX_HP);
  console.log('✓ 沒有人時暫停');
}
console.log('全部通過');
