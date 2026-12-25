// 《手機神槍手》手機左右平移估計：把 DeviceMotion 的加速度變成「正規化橫向位置」（−1..1）。
// 純函式、沒有 DOM，手機端與 Node 的輸入回放測試（test/gun-slide.test.mjs）共用。
//
// 瀏覽器 IMU 量得到加速度與朝向，量不到絕對位置。這裡只做「短時間相對位移」：
//   每個片段從近似靜止開始 → 橫向加速度超過個人雜訊門檻約 35 ms 就開始（含約 60 ms 前置樣本）
//   → 用實際樣本間隔做短窗積分（最長 450 ms），邊積分邊輸出 → 煞車把速度降到零就結束
//   → 位移加到上次停留的位置。停下來就停在那裡，不會自己回中央。
// 慢慢移（加速度低於門檻）偵測不到、長時間累積一定會漂，所以另外有校正鈕與拖曳條。

export const SLIDE_DEFAULTS = {
  lpMs: 35,        // 低通時間常數
  onsetMs: 35,     // 超過門檻多久才算起步
  preMs: 60,       // 起步時往回補多久的樣本
  maxWinMs: 900,   // 單一片段最長積分時間（實機的手部移動常常超過半秒）
  restMs: 100,     // 靜止多久把速度歸零、片段結案
  gapMs: 100,      // 樣本中斷超過這麼久就清掉暫存
  thMin: 0.6,      // 起步門檻下限（m/s²）
  noiseK: 3.5,     // 門檻 = max(thMin, noiseK × 靜止雜訊標準差)
  restFrac: 0.5,   // 低於門檻的幾成算靜止
  twistFree: 60,   // 角速度（°/s）低於這個不影響門檻：平移時手腕本來就會帶一點轉動
  twistRef: 100,   // 超過 twistFree 之後每多這麼多，門檻加一倍：轉腕不算平移
  tapMs: 70,       // 點射之後多久內不開新片段（已經在移動的不受影響）
  dominance: 0.4,  // 起步期間橫向分量至少要有垂直＋前後分量的幾成
  revV: 0.25,      // 煞車結束後，反向推力要超過這個（m/s）而且超過上一段峰值速度的 revFrac 才算立刻反向的新動作
  revFrac: 0.8,    // 煞車的殘餘不可能比原本的速度還大；真的反向才會
  softMs: 80,      // 片段結案時的位移修正花多久補上（避免畫面跳）
  full: 0.12,      // 還沒校正時，往一側滿幅的手部位移（m）
};

const sgn = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const median = (a) => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; };

export function createSlideEstimator(options = {}) {
  const o = { ...SLIDE_DEFAULTS, ...options };
  let sign = options.sign || 1;                 // 感測器正向是不是玩家的右邊（校正時決定）
  let fullL = options.fullL || o.full, fullR = options.fullR || o.full;
  let sens = options.sens || 1;
  let lastT = null, bias = 0, noiseVar = 0.01, af = 0;
  let mode = 'rest';                            // rest | move | settle
  let pre = [];                                 // 前置樣本 { t, a, dt }
  let overMs = 0, overSign = 0, domA = 0, domO = 0, tapUntil = -Infinity;
  let seg = null;                               // { dir, v, d, t0, peak }
  let basePos = 0, soft = 0;                    // 已結案的位置、尚未補完的修正量
  let lastDir = 0, lastPeak = 0, candD = 0, cand = 0, candMs = 0, stillMs = 0, settleMs = 0;
  let segCount = 0, startAge = 0;               // startAge：起步時，從第一筆超過門檻的樣本算起過了幾毫秒
  const listeners = [];

  const norm = (d) => d / (d < 0 ? fullL : fullR) * sens;
  const preview = () => clamp(basePos + (seg ? norm(seg.d) : 0), -1, 1);
  function clearTransient() { seg = null; pre = []; overMs = 0; overSign = 0; cand = 0; candMs = 0; stillMs = 0; af = 0; mode = 'rest'; }
  // 取消進行中的片段但保留畫面上的位置（掉樣、換彈）
  function hold() { if (seg) basePos = preview(); clearTransient(); }

  function begin(dir, t0, v0 = 0, d0 = 0) { seg = { dir, v: v0, d: d0, t0, peak: Math.abs(v0) }; mode = 'move'; stillMs = 0; segCount++; }
  function finish(t, timedOut) {
    const T = (t - seg.t0) / 1000;
    let d = seg.d;
    // 窗長到了還沒停：就停在已經走到的地方，不往回扣（往回扣會讓角色先過去又退回來）
    const before = preview();
    basePos = clamp(basePos + norm(d), -1, 1);
    soft += before - basePos;                   // 修正量慢慢補上
    const info = { dir: seg.dir, d, raw: seg.d, T, timedOut };
    lastDir = seg.dir; lastPeak = seg.peak; cand = timedOut ? seg.v : 0; candD = 0; candMs = 0; stillMs = 0; settleMs = 0;
    seg = null; mode = 'settle'; overMs = 0; overSign = 0;
    for (const fn of listeners) fn(info);         // 最後才通知：聽的人可能會重設估計器
  }

  // 一筆樣本：t 毫秒、ax 橫向加速度（m/s²，已去重力）、other 垂直與前後分量的大小、av 角速度（°/s）、frozen 抬槍換彈中
  function feed({ t, ax, other = 0, av = 0, frozen = false }) {
    let started = false;
    if (lastT == null || !(t > lastT)) { lastT = lastT == null ? t : lastT; return out(false); }
    const dtMs = t - lastT; lastT = t;
    if (dtMs > o.gapMs) { hold(); return out(false); }            // 掉樣：保留位置、清暫存
    if (!Number.isFinite(ax)) { hold(); return out(false); }
    const dt = dtMs / 1000;
    const a = ax * sign - bias;
    af += (a - af) * (1 - Math.exp(-dtMs / o.lpMs));
    soft *= Math.exp(-dtMs / o.softMs);
    if (frozen) { hold(); return out(false); }
    const sigma = Math.sqrt(noiseVar);
    const th = Math.max(o.thMin, o.noiseK * sigma) * (1 + Math.max(0, av - o.twistFree) / o.twistRef);
    pre.push({ t, a, dt });
    while (pre.length && t - pre[0].t > o.preMs) pre.shift();

    if (mode === 'rest') {
      if (Math.abs(af) > th) {
        const s = sgn(af);
        if (s !== overSign) { overSign = s; overMs = 0; domA = 0; domO = 0; }
        overMs += dtMs; domA += Math.abs(a) * dt; domO += other * dt;
        if (overMs >= o.onsetMs && t > tapUntil && domA >= o.dominance * domO) {
          let v = 0, d = 0;
          for (const p of pre) { v += p.a * p.dt; d += v * p.dt; }  // 前置樣本一起積
          begin(overSign, pre[0].t - pre[0].dt * 1000, v, d);
          started = true; startAge = overMs;
        }
      } else {
        overMs = 0; overSign = 0;
        if (Math.abs(af) < th * o.restFrac && av < 40) {            // 靜止：學偏差與雜訊
          const k = Math.min(1, dt / 1.0);
          bias += (ax * sign - bias) * k;
          noiseVar += (a * a - noiseVar) * k;
        }
      }
    } else if (mode === 'move') {
      seg.v += a * dt; seg.d += seg.v * dt;
      seg.peak = Math.max(seg.peak, seg.v * seg.dir);
      if (seg.v * seg.dir <= 0 && seg.peak > 0.03) finish(t, false);  // 煞車把速度降到零：這次移動結束
      else if (t - seg.t0 >= o.maxWinMs) finish(t, true);
      else { // 已經靜止了速度卻沒剛好歸零（感測器偏差）：一樣結案，不要拖到窗長用完
        if (Math.abs(af) < th * o.restFrac && seg.peak > 0.03) stillMs += dtMs; else stillMs = 0;
        if (stillMs >= o.restMs) { seg.v = 0; finish(t, false); }
      }
    } else { // settle：等靜止。這期間的煞車殘餘不算移動；只有明顯的反向推力才是立刻反向的新動作
      settleMs += dtMs;
      if (Math.abs(af) > th) { cand += a * dt; candD += cand * dt; candMs += dtMs; stillMs = 0; }
      else { if (Math.abs(af) < th * o.restFrac) stillMs += dtMs; else stillMs = 0; }
      if (stillMs >= o.restMs || settleMs > 700) { mode = 'rest'; cand = 0; candMs = 0; overMs = 0; overSign = 0; }
      else if (sgn(cand) === -lastDir && Math.abs(cand) > Math.max(o.revV, lastPeak * o.revFrac) && candMs >= o.onsetMs && t > tapUntil) {
        startAge = candMs;
        begin(sgn(cand), t - candMs, cand, sgn(candD) === sgn(cand) ? candD : 0);  // 判定期間已經走的那一段也算進去
        started = true;
      }
    }
    return out(started);
  }
  function out(started) {
    return { pos: clamp(preview() + soft, -1, 1), target: preview(), moving: mode === 'move', mode, started, startAge, af, th: Math.max(o.thMin, o.noiseK * Math.sqrt(noiseVar)), v: seg ? seg.v : 0, d: seg ? seg.d : 0, bias, sigma: Math.sqrt(noiseVar), segCount };
  }

  return {
    feed,
    tap(t) { tapUntil = t + o.tapMs; if (mode === 'rest') { overMs = 0; overSign = 0; } },
    recenter(p = 0) { basePos = clamp(p, -1, 1); soft = 0; clearTransient(); },
    setPos(p) { basePos = clamp(p, -1, 1); soft = 0; if (seg) clearTransient(); },   // 拖曳條 / 鍵盤直接指定
    reset() { lastT = null; hold(); },                                                // 重連、感測器重啟
    setCalibration(c) { if (c.sign) sign = c.sign; if (c.fullL) fullL = c.fullL; if (c.fullR) fullR = c.fullR; },
    setSens(v) { sens = v; },
    onSegment(fn) { listeners.push(fn); },
    get pos() { return clamp(preview() + soft, -1, 1); },
    get calibration() { return { sign, fullL, fullR }; },
    get stats() { return { bias, sigma: Math.sqrt(noiseVar), mode }; },
  };
}

// 校正：玩家做兩次「中心→左→中心→右→中心」，應該得到八段位移：左、右（回）、右、左（回）×2。
// 由這八段決定感測器正負號與左右兩側各自的滿幅（中位數）。段數不對回傳 null。
export const CALIB_PATTERN = [-1, 1, 1, -1, -1, 1, 1, -1];
export function calibrationFromSegments(ds) {
  if (ds.length < CALIB_PATTERN.length) return null;
  const s = ds.slice(0, CALIB_PATTERN.length);
  const corr = s.reduce((m, d, i) => m + d * CALIB_PATTERN[i], 0);
  const sign = corr >= 0 ? 1 : -1;
  const left = [0, 1, 4, 5].map((i) => Math.abs(s[i])), right = [2, 3, 6, 7].map((i) => Math.abs(s[i]));
  const agree = s.filter((d, i) => sgn(d) * sign === CALIB_PATTERN[i]).length;
  return { sign, fullL: clamp(median(left), 0.04, 0.6), fullR: clamp(median(right), 0.04, 0.6), agree };
}

// ---------- DeviceMotion → 橫向加速度 ----------
const DEG = Math.PI / 180;
// 裝置座標 → 世界座標（東、北、上）的旋轉矩陣：R = Rz(alpha)·Rx(beta)·Ry(gamma)（W3C DeviceOrientation）
export function rotationMatrix(alpha, beta, gamma) {
  const cZ = Math.cos(alpha * DEG), sZ = Math.sin(alpha * DEG), cX = Math.cos(beta * DEG), sX = Math.sin(beta * DEG), cY = Math.cos(gamma * DEG), sY = Math.sin(gamma * DEG);
  return [
    cZ * cY - sZ * sX * sY, -cX * sZ, cY * sZ * sX + cZ * sY,
    cY * sZ + cZ * sX * sY, cZ * cX, sZ * sY - cZ * cY * sX,
    -cX * sY, sX, cX * cY,
  ];
}
// 產生一個轉換器：每筆 DeviceMotion 加上當下姿態 → { ax, other, av }
//   ax 沿「校正時的水平右軸」（槍口方位 baseYaw 的右手邊），不是手機的 X 軸，所以手機怎麼握、有沒有滾轉都一樣。
//   優先用已去重力的 acceleration；只有含重力的值時，轉到世界座標後減掉慢速追蹤的平均（重力與感測器偏差）。
export function createLateralReader() {
  const g = [0, 0, 0]; let gInit = false, lastT = null;
  return function read({ t, acc, accG, rot, alpha, beta, gamma, baseYaw }) {
    const useAcc = acc && acc.x != null && acc.y != null && acc.z != null;
    const src = useAcc ? acc : accG;
    if (!src || src.x == null || alpha == null || beta == null || gamma == null) return null;
    const R = rotationMatrix(alpha, beta, gamma);
    let wx = R[0] * src.x + R[1] * src.y + R[2] * src.z, wy = R[3] * src.x + R[4] * src.y + R[5] * src.z, wz = R[6] * src.x + R[7] * src.y + R[8] * src.z;
    if (!useAcc) {
      const dt = lastT == null ? 0 : Math.min(0.1, (t - lastT) / 1000);
      if (!gInit) { g[0] = wx; g[1] = wy; g[2] = wz; gInit = true; }
      else { const k = Math.min(1, dt / 0.8); g[0] += (wx - g[0]) * k; g[1] += (wy - g[1]) * k; g[2] += (wz - g[2]) * k; }
      wx -= g[0]; wy -= g[1]; wz -= g[2];
    }
    lastT = t;
    const c = Math.cos(baseYaw * DEG), s = Math.sin(baseYaw * DEG);
    const ax = wx * c - wy * s;                 // 右軸 = (cos yaw, −sin yaw, 0)
    const fwd = wx * s + wy * c;                // 槍口方向 = (sin yaw, cos yaw, 0)
    const av = rot ? Math.hypot(rot.alpha || 0, rot.beta || 0, rot.gamma || 0) : 0;
    return { ax, other: Math.hypot(fwd, wz), av, gravity: !useAcc, az: wz, lat: Math.hypot(wx, wy) };   // az = 去重力後的世界垂直加速度（跳 / 蹲手勢用）
  };
}

// ---------- 上下平移手勢：整支手機短促往上＝跳、往下＝蹲 ----------
// 用去重力後的世界垂直加速度 az（不是機身 Y 軸）。判定：第一段超過門檻而且明顯大於橫向分量，維持一小段時間，
// 接著在時窗內看到反向的煞車才成立；以第一段的方向為準，回程與煞車不會再觸發反方向。
// 回傳的 startT 是第一段開始的時刻（不是確認的時刻），送給伺服器當動作起點。這些數值都還要靠實機調整。
export const LIFT = { th: 1.0, noiseK: 4, ratio: 1.4, sustain: 35, brakeFrom: 80, brakeTo: 260, brakeK: 0.6, refractory: 520, gap: 120, maxAv: 260 };
export function createLiftDetector({ sign = 1 } = {}) {
  let sigma = 0.12, st = 'idle', dir = 0, t0 = 0, lastT = null, quietUntil = -Infinity, peak = 0, held = 0;
  const reset = (until) => { st = 'idle'; dir = 0; peak = 0; held = 0; if (until != null) quietUntil = Math.max(quietUntil, until); };
  return {
    get sigma() { return sigma; }, get state() { return st; },
    get threshold() { return Math.max(LIFT.th, LIFT.noiseK * sigma); },
    mute(t, ms) { reset(t + ms); },                    // 校正、點射之後短暫不收
    // sample = { t（毫秒）, az, lat, av（度/秒）, frozen（抬槍換彈 / 校正中）}
    feed({ t, az, lat = 0, av = 0, frozen = false }) {
      const a = az * sign, gap = lastT != null && t - lastT > LIFT.gap, dt = lastT == null ? 0 : t - lastT;
      lastT = t;
      if (gap || frozen) { reset(t + 200); return null; }                       // 感測中斷、抬槍換彈：整個重來，而且再等一下
      const th = Math.max(LIFT.th, LIFT.noiseK * sigma), mag = Math.abs(a);
      if (st === 'idle' && mag < 0.6) sigma += (mag - sigma) * 0.02;            // 靜止雜訊（只在安靜時更新）
      if (t < quietUntil) return null;
      if (st === 'idle') {
        if (mag > th && mag > LIFT.ratio * lat && av < LIFT.maxAv) { st = 'rise'; dir = Math.sign(a); t0 = t; peak = mag; held = 0; }
        return null;
      }
      if (st === 'rise') {                                                       // 第一段：同方向維持 35 ms 才算（濾掉點射的孤立尖峰）
        if (av >= LIFT.maxAv) { reset(t + 150); return null; }                  // 純轉腕
        if (Math.sign(a) === dir && mag > 0.5 * th) {
          held += dt; peak = Math.max(peak, mag);
          if (mag < LIFT.ratio * lat * 0.7 && lat > th) { reset(t + 100); return null; }   // 其實是橫移或前後甩
          if (held >= LIFT.sustain) st = 'armed';
          return null;
        }
        reset(); return null;
      }
      // armed：等反向煞車
      const el = t - t0;
      if (el > LIFT.brakeTo) { reset(t + 120); return null; }                    // 一直沒煞車：是慢慢抬高或換姿勢，不算
      if (Math.sign(a) === -dir && mag > LIFT.brakeK * th) {
        if (el < LIFT.brakeFrom) { reset(t + 150); return null; }               // 太快反向：震動 / 敲擊
        const out = { k: dir > 0 ? 'jump' : 'duck', startT: t0, peak };
        reset(t + LIFT.refractory);                                              // 回程不再觸發反方向
        return out;
      }
      if (Math.sign(a) === dir) peak = Math.max(peak, mag);
      return null;
    },
  };
}
