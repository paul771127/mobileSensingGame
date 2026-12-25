// 《手機神槍手》「末班車」模式無頭測試：選模式、弱點對齊、合拍 / 脫拍、休息段、通關 / 失敗 / 重試、原版回歸
// 執行：node test/gun-train.test.mjs
import assert from 'node:assert/strict';
import { GunGame, FIELD, MAG_SIZE, MAX_HP } from '../server/gun.js';
import { BEAT, LEVEL_1, LEVEL_SEC, SHAPES, SPRITES, TRAIN_TYPES, projectTrain, hitTestTrain, weakPoint, sceneAt } from '../public/gun/train-shared.js';

const DT = 1 / 120;
const toAim = (x, y) => [x / (FIELD.w / 2) - 1, y / (FIELD.h / 2) - 1];
const near = (a, b, eps) => Math.abs(a - b) <= eps;

// 1. 素材表換算出的弱點高度：約 0.65h、0.49h、0.88h（不是舊版一律 0.82h）
{
  assert.ok(near(SHAPES.grunt.up, 0.65, 0.01) && near(SHAPES.runner.up, 0.49, 0.01) && near(SHAPES.tank.up, 0.88, 0.01));
  assert.ok(near(SHAPES.grunt.dx, 14 / 482, 1e-9), '鐵罐兵紅燈偏右 14 px');
  for (const k of Object.keys(SPRITES)) assert.ok(SPRITES[k].file.startsWith('enemy/'));
  console.log('✓ 弱點位置由素材表換算');
}

// 2. 遠中近三種距離、三種地面兵：紅燈 = 弱點（2 傷害），身體 = 普通（1 傷害）；裝飾部位打不到
{
  for (const type of ['grunt', 'runner', 'tank']) for (const t of [0.15, 0.5, 0.85]) {
    const e = { type, lane: 0.3, t }, p = projectTrain(e), w = weakPoint(type, p);
    assert.equal(hitTestTrain(e, w.x, w.y), 'head', `${type} t=${t} 紅燈`);
    assert.equal(hitTestTrain(e, p.x, p.y - p.h * 0.2), 'body', `${type} t=${t} 身體`);
    assert.equal(hitTestTrain(e, p.x + p.h * 0.7, p.y - p.h * 0.3), null);
    assert.equal(hitTestTrain(e, w.x + w.rx * 0.9, w.y, 0), 'head', '紅燈是橫條，左右兩端也算');
    assert.equal(hitTestTrain(e, w.x, w.y - w.ry * 2.2, 0) === 'head', false, '紅燈上方不算弱點');
    assert.ok(p.y >= 485, '腳底不高於軌道交點（不懸空）');
  }
  const runner = { type: 'runner', lane: 0, t: 0.6 }, pr = projectTrain(runner);
  assert.equal(hitTestTrain(runner, pr.x, pr.y - pr.h * 0.95), null, '快腿天線不算');
  assert.equal(hitTestTrain(runner, pr.x + pr.h * 0.2, pr.y - pr.h * 0.82, 0), null, '快腿是三角形，上面窄');
  assert.equal(hitTestTrain(runner, pr.x, pr.y - pr.h * 0.82, 0) === 'head', false, '舊版頭部位置在快腿身上不是弱點');
  const tank = { type: 'tank', lane: 0, t: 0.6 }, pt = projectTrain(tank);
  assert.equal(hitTestTrain(tank, pt.x + pt.h * 0.42, pt.y - pt.h * 0.7), 'body', '重甲外肩是普通命中，不是弱點');
  assert.equal(hitTestTrain(tank, pt.x + pt.h * 0.3, pt.y - pt.h * 0.93, 0), null, '重甲頭旁邊是空的');
  const grunt = { type: 'grunt', lane: 0, t: 0.6 }, pg = projectTrain(grunt);
  assert.equal(hitTestTrain(grunt, pg.x, pg.y - pg.h * 0.82), 'body', '鐵罐兵 0.82h 只是普通命中');
  const drone = { type: 'drone', px: 500, py: 200 };
  assert.equal(hitTestTrain(drone, 500, 200), 'body');
  assert.equal(hitTestTrain(drone, 500 + 110, 200), null, '偵查機旋翼不算');
  console.log('✓ 遠中近弱點 / 身體判定');
}

// 3. 大廳兩個靶：原版與末班車都進得去
{
  const g = new GunGame({ seed: 1, story: false });
  g.setConnected('A', true);
  assert.deepEqual(g.buttons.filter((b) => b.mode).map((b) => b.mode), ['endless', 'rail', 'rail', 'rail', 'rail', 'rail'], '預設進 3D 版（五關）');
  g.use3d = false; // 顯示端不能跑 3D：改進 2D 版
  assert.deepEqual(g.buttons.map((b) => b.mode), ['endless', 'train']);
  g.fire('A', ...toAim(g.buttons[1].x, g.buttons[1].y));
  assert.equal(g.phase, 'playing'); assert.equal(g.mode, 'train');
  assert.equal(g.snapshot().mode, 'train');
  const g2 = new GunGame({ seed: 1, story: false });
  g2.setConnected('A', true);
  g2.fire('A', ...toAim(g2.buttons[0].x, g2.buttons[0].y));
  assert.equal(g2.mode, 'endless'); assert.equal(g2.wave, 1);
  console.log('✓ 大廳選模式');
}

// 腳本玩家：每台地面兵在提示拍打紅燈（重甲補第二發），空彈匣就換彈
function play(g, { sides = ['A'], offset = 0, skipDrones = true, stopAt = Infinity } = {}) {
  const fired = new Map(); // id → 已開槍數
  let quiet = true, t = 0;
  while (g.phase === 'playing' && t < 80 && g.lt < stopAt) {
    g.update(DT); t += DT;
    const beat = g.lt / BEAT;
    if (g.lt >= 36 && g.lt < 39 && g.enemies.some((e) => e.type !== 'drone' && beat >= e.cb - 2 && !e.gone)) quiet = false; // 隧道裡不該有需要開槍的提示
    for (const e of [...g.enemies]) {
      if (e.gone || (e.type === 'drone' && skipDrones)) continue;
      const n = fired.get(e.id) || 0;
      const due = e.type === 'drone' ? e.sb + 2 : e.cb + n + offset / BEAT; // 第 n 發在提示拍 + n 拍
      if (beat < due || n >= 4) continue;
      const side = sides[e.id % sides.length], p = g.players[side];
      if (p.ammo === 0) { g.reload(side, 'up'); g.reload(side, 'done'); }
      if (p.cd > 0) continue;
      const pr = projectTrain(e), w = weakPoint(e.type, pr);
      g.fire(side, ...toAim(w ? w.x : pr.x, w ? w.y : pr.y));
      fired.set(e.id, n + 1);
    }
  }
  return { quiet, t };
}

// 4. 單人合拍跑完：60 秒通關、不掉血、隧道沒有敵人、空中機沒打也能過關
{
  const g = new GunGame({ seed: 2, story: false });
  g.setConnected('A', true); g.start('train');
  const { quiet } = play(g);
  assert.equal(g.phase, 'over'); assert.equal(g.result, 'clear');
  assert.equal(g.hp, MAX_HP);
  assert.ok(quiet, '36–40 秒隧道是休息段');
  const p = g.players.A, ground = LEVEL_1.filter((s) => !s.duo && s.type !== 'drone');
  assert.equal(p.kills, ground.length, '地面兵全打掉、空中機一台都沒打');
  assert.equal(p.onBeat, p.hits, '全部合拍');
  assert.equal(p.weak, p.hits, '全部打在紅燈');
  assert.ok(p.shots > MAG_SIZE * 3, '中途一定要換彈');
  assert.equal(g.snapshot().players.A.onBeat, p.hits);
  const s = JSON.parse(JSON.stringify(g.snapshot()));
  assert.equal(s.result, 'clear'); assert.equal(s.buttons[0].mode, 'train');
  console.log(`✓ 單人合拍通關：擊倒 ${p.kills}、開槍 ${p.shots}、${p.score} 分`);
  // 通關後射靶重試
  for (let i = 0; i < 200; i++) g.update(DT);
  if (g.players.A.ammo === 0) g.reload('A');
  g.fire('A', ...toAim(g.buttons[0].x, g.buttons[0].y));
  assert.equal(g.phase, 'playing'); assert.equal(g.mode, 'train'); assert.ok(g.lt < 0.1); assert.equal(g.players.A.score, 0);
  console.log('✓ 通關後重試');
}

// 5. 雙人：多出 duo 敵人，一樣能通關
{
  const g = new GunGame({ seed: 3, story: false });
  g.setConnected('A', true); g.setConnected('B', true); g.start('train');
  play(g, { sides: ['A', 'B'], skipDrones: false });
  assert.equal(g.result, 'clear');
  const kills = g.players.A.kills + g.players.B.kills;
  assert.equal(kills, LEVEL_1.length, '雙人含 duo 與空中機全部打掉');
  assert.ok(g.players.A.kills > 5 && g.players.B.kills > 5);
  console.log(`✓ 雙人通關：擊倒 ${kills}`);
}

// 6. 脫拍也有傷害，只是沒有合拍加成；延遲補償會把晚到的點按拉回拍點
{
  const g = new GunGame({ seed: 4, story: false });
  g.setConnected('A', true); g.start('train');
  play(g, { offset: 0.25, stopAt: 11 });
  const p = g.players.A;
  assert.ok(p.kills >= 4, '半拍外開槍一樣打得掉');
  assert.equal(p.onBeat, 0, '但不算合拍');
  assert.equal(g.hp, MAX_HP);
  const g2 = new GunGame({ seed: 4, story: false });
  g2.setConnected('A', true); g2.start('train');
  while (g2.lt < 4.2) g2.update(DT);            // 第 8.4 拍：晚了 0.2 秒
  const e = g2.enemies.find((x) => x.type === 'grunt'), w = weakPoint('grunt', projectTrain(e));
  const before = g2.players.A.score;
  assert.equal(g2.fire('A', ...toAim(w.x, w.y), 0.2).beat, true, '回報 200 ms 延遲 → 算合拍');
  const withBeat = g2.players.A.score - before;
  const g3 = new GunGame({ seed: 4, story: false });
  g3.setConnected('A', true); g3.start('train');
  while (g3.lt < 4.2) g3.update(DT);
  assert.equal(g3.fire('A', ...toAim(w.x, w.y), 0).beat, false);
  assert.equal(withBeat - g3.players.A.score, 50, '合拍 +50 分');
  // 空點不能刷分
  const s0 = g3.players.A.score; while (g3.lt < 4.5) g3.update(DT);
  g3.fire('A', -0.95, -0.95);
  assert.equal(g3.players.A.score, s0); assert.equal(g3.players.A.onBeat, 0); assert.equal(g3.players.A.combo, 0);
  console.log('✓ 脫拍傷害與延遲補償');
}

// 7. 放著不管：停車失敗；失敗後也能射靶重試；斷線時關卡時間暫停
{
  const g = new GunGame({ seed: 5, story: false });
  g.setConnected('A', true); g.start('train');
  while (g.lt < 3) g.update(DT);
  g.setConnected('A', false);
  const lt = g.lt; for (let i = 0; i < 600; i++) g.update(DT);
  assert.equal(g.lt, lt, '沒有人時關卡時間不走');
  g.setConnected('A', true);
  let t = 0; while (g.phase === 'playing' && t < 70) { g.update(DT); t += DT; }
  assert.equal(g.result, 'fail'); assert.equal(g.hp, 0); assert.ok(g.lt < LEVEL_SEC);
  for (let i = 0; i < 200; i++) g.update(DT);
  g.fire('A', ...toAim(g.buttons[0].x, g.buttons[0].y));
  assert.equal(g.phase, 'playing'); assert.equal(g.hp, MAX_HP);
  console.log(`✓ 失敗（${g.snapshot().levelSec} 秒關卡撐到第 ${Math.round(lt + t)} 秒）與重試`);
}

// 8. 排程與場景時間軸
{
  assert.deepEqual([0, 35.9, 36, 39.9, 40, 57.9, 58, 60].map(sceneAt), ['market', 'market', 'tunnel', 'tunnel', 'market', 'market', 'arrival', 'arrival']);
  const solo = LEVEL_1.filter((s) => !s.duo);
  const cues = (a, b) => solo.filter((s) => s.cue * BEAT >= a && s.cue * BEAT < b).map((s) => s.type[0]).join('');
  assert.equal(cues(0, 4), ''); assert.equal(cues(4, 12), 'gggggggg', '第 3–6 小節八台鐵罐兵');
  assert.equal(cues(12, 16), ''); assert.equal(cues(16, 24), 'rrgrrg'); assert.equal(cues(24, 28), 'd');
  assert.equal(cues(28, 36), 'tgggg'); assert.equal(cues(36, 40), '', '隧道休息段'); assert.equal(cues(40, 48), 'ggrggr');
  assert.equal(cues(48, 52), ''); assert.equal(cues(52, 60), 'tgg');
  for (const s of solo) if (s.type !== 'drone') assert.ok((s.cue + TRAIN_TYPES[s.type].atkDelay) * BEAT <= 58, '進站前全部結束');
  assert.equal(LEVEL_1.filter((s) => s.duo).length, 4);
  console.log(`✓ 排程 ${LEVEL_1.length} 筆、場景時間軸`);
}
console.log('全部通過');
