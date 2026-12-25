// 《手機神槍手》手機左右平移估計的輸入回放測試：用合成的加速度訊號（含雜訊、偏差、取樣抖動）餵給估計器。
// 涵蓋：靜止、左移停留、反向煞車、回中、大小距離、半途反向、短時間中斷、純轉腕、點射尖峰、換彈、重新校正、校正流程。
// 這些是模擬訊號，不能代替實機；實機錄到的紀錄（手機 ?dev=1 可匯出）可以用同一個 replay() 重播。
// 執行：node test/gun-slide.test.mjs
import assert from 'node:assert/strict';
import { createSlideEstimator, calibrationFromSegments, createLateralReader, rotationMatrix, CALIB_PATTERN } from '../public/gun/slide-motion.js';

let seed = 12345;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg}：${a.toFixed(3)} 應該接近 ${b}（±${eps}）`);

// 腳本 → 樣本。每一段：{ still: 秒 } | { move: 公尺（負 = 左）, T: 秒 } | { gap: 毫秒 } | { twist: 秒 } | { tap: true } | { reload: 秒 } | { recenter: true }
// move 用一個完整正弦的加速度：先推再煞車，位移 = A·T²/(2π)
function build(script, { hz = 60, noise = 0.08, bias = 0, jitter = 0.15 } = {}) {
  const out = []; let t = 1000;
  const step = () => (1000 / hz) * (1 + (rnd() - 0.5) * 2 * jitter);
  const push = (ax, extra = {}) => { out.push({ t, ax: ax + bias + gauss() * noise, other: Math.abs(gauss() * noise), av: Math.abs(gauss() * 4), ...extra }); t += step(); };
  for (const s of script) {
    if (s.still != null) { const end = t + s.still * 1000; while (t < end) push(0); }
    else if (s.move != null) {
      const A = s.move * 2 * Math.PI / (s.T * s.T), t0 = t, end = t + s.T * 1000;
      while (t < end) push(A * Math.sin(2 * Math.PI * (t - t0) / (s.T * 1000)), s.tapAt != null && !out.tapped && t - t0 > s.tapAt * 1000 ? (out.tapped = true, { tap: true }) : {});
      out.tapped = false;
    }
    else if (s.asym) { // 慢慢推、急煞（煞車的衝量還多 extra 倍，模擬感測器低估了起步）：半正弦接半正弦
      const [v, T1, T2, extra = 0] = s.asym, t0 = t;
      while (t < t0 + T1 * 1000) push(v * Math.PI / (2 * T1) * Math.sin(Math.PI * (t - t0) / (T1 * 1000)));
      const t1 = t;
      while (t < t1 + T2 * 1000) push(-(1 + extra) * v * Math.PI / (2 * T2) * Math.sin(Math.PI * (t - t1) / (T2 * 1000)));
    }
    else if (s.gap != null) t += s.gap;
    else if (s.twist != null) { const t0 = t, end = t + s.twist * 1000; while (t < end) push(1.6 * Math.sin(2 * Math.PI * (t - t0) / 250), { av: 260, other: 2.5 }); }
    else if (s.tap) { push(7, { tap: true, other: 9 }); push(-5, { other: 6 }); }              // 敲螢幕：一兩筆樣本的尖峰，主要沿螢幕法線
    else if (s.reload != null) { const t0 = t, end = t + s.reload * 1000; while (t < end) push(4 * Math.sin(2 * Math.PI * (t - t0) / 400), { frozen: true, av: 200, other: 6 }); }
    else if (s.recenter) out.push({ recenter: true });
  }
  return out;
}
function replay(samples, opt) {
  const est = createSlideEstimator({ full: FULL, ...opt }), trace = [], segs = [];
  est.onSegment((s) => segs.push(s));
  let last = { pos: 0 }, firstStart = null;
  for (const s of samples) {
    if (s.recenter) { est.recenter(); continue; }
    if (s.tap) est.tap(s.t);
    last = est.feed(s);
    if (last.started && firstStart == null) firstStart = s.t;
    trace.push({ t: s.t, pos: last.pos });
  }
  return { est, pos: last.pos, trace, segs, firstStart, posAt: (ms) => { let p = 0; for (const x of trace) { if (x.t > 1000 + ms) break; p = x.pos; } return p; } };
}
const FULL = 0.16; // 測試用的滿幅：0.16 m = 1.0（手機上還沒校正時的預設是 0.12）

// 1. 靜止五秒（含固定偏差）：不動
{
  const r = replay(build([{ still: 5 }], { bias: 0.35 }));
  assert.equal(r.segs.length, 0, '靜止不該有片段'); assert.equal(r.pos, 0);
  near(r.est.stats.bias, 0.35, 0.05, '學到偏差');
  console.log('✓ 靜止（含偏差）不動');
}

// 2. 左移 → 保持 2 秒：停在左邊不回中；煞車不算反向；起步延遲夠短
{
  const r = replay(build([{ still: 1.2 }, { move: -0.12, T: 0.35 }, { still: 2 }]));
  assert.equal(r.segs.length, 1, '煞車沒有被算成另一次移動');
  near(r.pos, -0.12 / FULL, 0.12, '左移 12 cm');
  near(r.posAt(1700), r.pos, 0.03, '停下後 0.15 秒就到位');
  near(r.posAt(3400), r.pos, 1e-9, '保持兩秒不自動回中');
  const onset = r.firstStart - 2200;
  assert.ok(onset > 0 && onset < 100, `起步偵測 ${onset.toFixed(0)} ms（要 < 100）`);
  assert.ok(Math.abs(r.posAt(1200 + 180)) > 0.1, '移動到一半畫面就開始跟（不等動作結束才跳）');
  console.log(`✓ 左移停留、煞車不反向（起步偵測 ${onset.toFixed(0)} ms）`);
}

// 3. 左移 → 停 → 回中 → 右移 → 停 → 回中：回中誤差
{
  const s = [{ still: 1.2 }, { move: -0.14, T: 0.35 }, { still: 2 }, { move: 0.14, T: 0.35 }, { still: 0.6 }, { move: 0.14, T: 0.35 }, { still: 2 }, { move: -0.14, T: 0.35 }, { still: 1 }];
  const errs = [];
  for (const hz of [60, 100, 30]) {
    const r = replay(build(s, { hz }));
    assert.equal(r.segs.length, 4, `${hz} Hz 四段`);
    errs.push(Math.abs(r.pos));
    near(r.pos, 0, 0.15, `${hz} Hz 回中誤差`);
    assert.ok(r.posAt(1200 + 350 + 2000 + 350 + 600 + 350 + 1000) > 0.6, '經過中央後可以繼續向右');
  }
  console.log(`✓ 左右來回，回中誤差 ${errs.map((e) => (e * 100).toFixed(0) + '%').join(' / ')}（60 / 100 / 30 Hz，實際取樣間隔）`);
}

// 4. 小移與大移有距離差；超過範圍被限幅
{
  const small = replay(build([{ still: 1.2 }, { move: 0.05, T: 0.28 }, { still: 1 }])).pos;
  const big = replay(build([{ still: 1.2 }, { move: 0.13, T: 0.36 }, { still: 1 }])).pos;
  near(small, 0.05 / FULL, 0.1, '小移'); near(big, 0.13 / FULL, 0.12, '大移');
  assert.ok(big > small + 0.3, '距離差看得出來');
  assert.equal(replay(build([{ still: 1.2 }, { move: 0.4, T: 0.4 }, { still: 1 }])).pos, 1, '限幅');
  console.log(`✓ 小移 ${small.toFixed(2)}、大移 ${big.toFixed(2)}、超出限幅`);
}

// 5. 半途反向：左移還沒停穩就往右，最後在右邊
{
  const r = replay(build([{ still: 1.2 }, { move: -0.1, T: 0.32 }, { move: 0.2, T: 0.38 }, { still: 1.5 }]));
  assert.ok(r.segs.length >= 2, '新動作可以立刻反向');
  near(r.pos, 0.1 / FULL, 0.25, '半途反向後的位置');
  assert.ok(r.pos > 0.3, '最後在右邊');
  console.log(`✓ 半途反向（最後 ${r.pos.toFixed(2)}，理想 ${(0.1 / FULL).toFixed(2)}）`);
}

// 6. 短時間中斷：靜止中掉樣不動；移動中掉樣保留已經走到的位置、不暴衝
{
  const a = replay(build([{ still: 1.2 }, { move: -0.12, T: 0.35 }, { still: 0.5 }, { gap: 400 }, { still: 1 }]));
  near(a.pos, -0.12 / FULL, 0.12, '靜止中掉樣');
  const b = replay(build([{ still: 1.2 }, { move: -0.12, T: 0.17 }, { gap: 300 }, { still: 1.5 }])); // 只收到前半（加速段）就斷
  assert.ok(b.pos <= 0 && b.pos > -0.75, `移動中掉樣不暴衝（${b.pos.toFixed(2)}）`);
  near(b.posAt(3000), b.pos, 1e-9, '掉樣後保留最後位置');
  console.log('✓ 短時間中斷');
}

// 7. 純轉腕、點射尖峰、換彈：都不會把角色推走；確實橫移時點射仍然會動
{
  assert.equal(replay(build([{ still: 1.2 }, { twist: 1.5 }, { still: 1 }])).pos, 0, '轉腕');
  const taps = [{ still: 1.2 }]; for (let i = 0; i < 8; i++) taps.push({ tap: true }, { still: 0.18 });
  assert.equal(replay(build(taps)).pos, 0, '快速點射');
  const rl = replay(build([{ still: 1.2 }, { move: 0.1, T: 0.33 }, { still: 0.6 }, { reload: 1.2 }, { still: 1 }]));
  near(rl.pos, 0.1 / FULL, 0.12, '換彈保留位置'); assert.equal(rl.segs.length, 1, '換彈期間沒有片段');
  const mv = replay(build([{ still: 1.2 }, { move: -0.12, T: 0.35, tapAt: 0.12 }, { still: 1 }]));
  near(mv.pos, -0.12 / FULL, 0.14, '移動中點射');
  console.log('✓ 轉腕 / 點射 / 換彈不誤動，移動中點射照常');
}

// 8. 重新校正：站位歸零，之後照常
{
  const r = replay(build([{ still: 1.2 }, { move: 0.12, T: 0.35 }, { still: 0.8 }, { recenter: true }, { still: 0.5 }, { move: -0.08, T: 0.3 }, { still: 1 }]));
  near(r.pos, -0.08 / FULL, 0.1, '校正後從中央算起');
  console.log('✓ 重新校正');
}

// 9. 校正流程：兩次「中心→左→中心→右→中心」→ 正負號與左右各自的滿幅；感測器反向也認得出來
{
  const script = [{ still: 1.2 }];
  for (const d of CALIB_PATTERN) script.push({ move: d * (d < 0 ? 0.2 : 0.2) * (script.length % 4 < 2 ? 1 : 1), T: 0.38 }, { still: 0.5 });
  for (const flip of [1, -1]) {
    const samples = build(script).map((s) => ({ ...s, ax: s.ax * flip }));
    const r = replay(samples);
    assert.equal(r.segs.length, 8, '八段');
    const c = calibrationFromSegments(r.segs.map((s) => s.d));
    assert.equal(c.sign, flip, '正負號'); assert.equal(c.agree, 8);
    near(c.fullL, 0.2, 0.04, '左側滿幅'); near(c.fullR, 0.2, 0.04, '右側滿幅');
    // 套用之後：左移 20 cm = 滿幅
    const est = createSlideEstimator(c); let p = 0;
    for (const s of build([{ still: 1.2 }, { move: -0.2, T: 0.38 }, { still: 0.6 }])) p = est.feed({ ...s, ax: s.ax * flip }).pos;
    near(p, -1, 0.15, '校正後滿幅');
  }
  assert.equal(calibrationFromSegments([0.1, 0.2]), null);
  console.log('✓ 校正流程（含感測器反向）');
}

// 10. 已知限制：慢慢移（加速度低於門檻）偵測不到——所以保留拖曳條
{
  const r = replay(build([{ still: 1.2 }, { move: -0.12, T: 1.6 }, { still: 1 }])); // 峰值加速度約 0.3 m/s²
  assert.equal(r.segs.length, 0);
  console.log('✓ 慢移（峰值 0.3 m/s²）偵測不到：已知限制');
}

// 實機回報「往左卻先往左再往右」：長動作不往回扣、急煞（煞車衝量多三成）不反彈
{
  const mono = (r, dir, label) => { let peak = 0; for (const x of r.trace) { peak = Math.max(peak, dir * x.pos); assert.ok(dir * x.pos > peak - 0.06, `${label}：走過去之後不該退回來（${x.pos.toFixed(2)}，最遠 ${(dir * peak).toFixed(2)}）`); } };
  const long = replay(build([{ still: 1.2 }, { move: -0.14, T: 0.75 }, { still: 1.5 }]));
  mono(long, -1, '0.75 秒的長動作'); assert.ok(long.pos < -0.6, `長動作有走到（${long.pos.toFixed(2)}）`);
  const hard = replay(build([{ still: 1.2 }, { asym: [-0.6, 0.3, 0.12, 0.3] }, { still: 1.5 }]));
  mono(hard, -1, '急煞'); assert.equal(hard.segs.length, 1, '急煞沒有被當成反向');
  const gentle = replay(build([{ still: 1.2 }, { move: 0.06, T: 0.45 }, { still: 1 }]));   // 峰值約 1.9 m/s² 的輕移
  assert.ok(gentle.pos > 0.2, `輕移也有反應（${gentle.pos.toFixed(2)}）`);
  console.log(`✓ 長動作 / 急煞不退回、輕移有反應（${long.pos.toFixed(2)}、${hard.pos.toFixed(2)}、${gentle.pos.toFixed(2)}）`);
}

// 11. DeviceMotion → 橫向分量：用校正時的水平右軸，不直接讀手機 X 軸
{
  const read = createLateralReader();
  // 手機平放、螢幕朝上、頂端朝北（alpha=0）：槍口（底部）朝南，玩家面向南，右手邊是西。手機 +X 是東 = 玩家的左邊
  const a = read({ t: 0, acc: { x: 1, y: 0, z: 0 }, alpha: 0, beta: 0, gamma: 0, baseYaw: 180 });
  near(a.ax, -1, 1e-9, '平放'); near(a.other, 0, 1e-9, '沒有其他分量');
  // 任意握法（抬頭 30°、滾轉 50°、方位 70°）：世界座標往玩家右邊的加速度，換到裝置座標再讀回來
  const alpha = 70, beta = 30, gamma = 50, R = rotationMatrix(alpha, beta, gamma);
  const yaw = Math.atan2(R[1] * -1, R[4] * -1) * 180 / Math.PI;            // 槍口 = −Y 的方位
  const right = [Math.cos(yaw * Math.PI / 180), -Math.sin(yaw * Math.PI / 180), 0];
  const dev = { x: R[0] * right[0] + R[3] * right[1], y: R[1] * right[0] + R[4] * right[1], z: R[2] * right[0] + R[5] * right[1] }; // Rᵀ·right
  const b = read({ t: 16, acc: dev, alpha, beta, gamma, baseYaw: yaw, rot: { alpha: 3, beta: 4, gamma: 0 } });
  near(b.ax, 1, 1e-9, '滾轉後仍讀到右軸'); near(b.av, 5, 1e-9, '角速度');
  // 只有含重力的值：靜止時重力被扣掉
  const rg = createLateralReader(); let last = null;
  for (let i = 0; i < 120; i++) last = rg({ t: i * 16, accG: { x: -R[6] * 9.81, y: -R[7] * 9.81, z: -R[8] * 9.81 }, alpha, beta, gamma, baseYaw: yaw });
  near(last.ax, 0, 1e-6, '含重力靜止'); assert.equal(last.gravity, true);
  assert.equal(read({ t: 1, acc: { x: null }, accG: null, alpha: 0, beta: 0, gamma: 0, baseYaw: 0 }), null, '沒有加速度資料');
  console.log('✓ 姿態旋轉與水平右軸');
}
console.log('全部通過');
