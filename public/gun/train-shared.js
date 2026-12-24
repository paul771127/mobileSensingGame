// 《手機神槍手》「末班車」模式：伺服器與顯示端共用的資料（純資料 + 純函式，Node 與瀏覽器都能 import）。
//   第一關「雨棚夜市」：60 秒、120 BPM、固定敵人排程。
// 弱點（紅燈感應器）與身體範圍由素材表換算；伺服器用它判定、顯示端用它對齊圖片，兩邊一定一致。

export const BPM = 120;
export const BEAT = 60 / BPM;            // 每拍 0.5 秒
export const LEVEL_SEC = 60;
export const COUNT_IN = 0;               // 企劃的 0–4 秒本身就是預備段（車門關上、軌道燈逐格亮）
export const ON_BEAT_WINDOW = 0.1;       // 點按時間離最近一拍 ±100 ms 內算合拍
export const ON_BEAT_BONUS = 50;         // 合拍的有效命中加 50 分；脫拍照常造成傷害
export const VANISH = { x: 800, y: 485 };  // 底圖軌道交點
const NEAR_Y = 860;

// 場景時間軸（秒）。0–36 夜市、36–40 隧道（休息段）、40–58 回到夜市、58–60 進站並停留結算
export const SCENES = [
  { from: 0, to: 36, key: 'market' },
  { from: 36, to: 40, key: 'tunnel' },
  { from: 40, to: 58, key: 'market' },
  { from: 58, to: Infinity, key: 'arrival' },
];
export const sceneAt = (sec) => (SCENES.find((s) => sec < s.to) || SCENES[SCENES.length - 1]).key;

// 素材表（像素座標從圖左上算起）。foot = 腳底中心（偵查機為鏡頭中心）、sensor = 紅燈中心、vis = 可見高度
export const SPRITES = {
  grunt:  { file: 'enemy/grunt.png',  w: 500, h: 520, foot: [250, 502], sensor: [264, 190], vis: 482 },
  runner: { file: 'enemy/runner.png', w: 500, h: 520, foot: [250, 495], sensor: [250, 267], vis: 465 },
  tank:   { file: 'enemy/tank.png',   w: 610, h: 610, foot: [305, 590], sensor: [307, 88],  vis: 570 },
  drone:  { file: 'enemy/drone.png',  w: 550, h: 290, foot: [276, 156], sensor: [276, 156], vis: 224 }, // vis = 機身寬
};

// 由素材表換算：弱點中心相對腳底的位置（以 h 為單位；up 為正 = 往上）。約 0.65h、0.49h、0.88h
const weakOf = (s) => ({ dx: (s.sensor[0] - s.foot[0]) / s.vis, up: (s.foot[1] - s.sensor[1]) / s.vis });
// 命中範圍（以 h 為單位）。紅燈是橫條，所以弱點是橢圓：wrx / wry = 半寬 / 半高。
// body = 由下往上的梯形帶 [起始高度, 結束高度, 起始半寬, 結束半寬]，照實際圖形量的：
//   鐵罐兵把手、快腿天線不在範圍內；重甲外肩算身體（普通命中），不算弱點；偵查機只算機身，旋翼不算。
export const SHAPES = {
  grunt:  { ...weakOf(SPRITES.grunt),  wrx: 0.2,   wry: 0.06,  body: [[0, 0.36, 0.47, 0.47], [0.36, 0.94, 0.45, 0.4]] },
  runner: { ...weakOf(SPRITES.runner), wrx: 0.12,  wry: 0.05,  body: [[0, 0.3, 0.48, 0.48], [0.3, 0.82, 0.36, 0.07]] },
  tank:   { ...weakOf(SPRITES.tank),   wrx: 0.075, wry: 0.04,  body: [[0, 0.42, 0.32, 0.3], [0.42, 0.86, 0.53, 0.5], [0.86, 0.99, 0.12, 0.1]] },
  drone:  { dx: 0, up: 0, wrx: 0, wry: 0, rx: 0.5, ry: 0.29 },   // 橢圓機身：半寬 0.5h、半高 0.29h；沒有弱點
};
// lead = 提示拍前幾拍出現；atkDelay = 提示拍後幾拍才傷車（一般兵 4 拍；重甲多留 4 拍給身體連射）
export const TRAIN_TYPES = {
  grunt:  { hp: 1, size: 380, pts: 100, lead: 6,  atkDelay: 4 },
  runner: { hp: 1, size: 330, pts: 150, lead: 5,  atkDelay: 4 },
  tank:   { hp: 4, size: 480, pts: 300, lead: 10, atkDelay: 8 },
  drone:  { hp: 1, size: 120, pts: 200, lead: 0,  atkDelay: 0 },
};

// 投影：深度 t（0 遠 → 1 近）→ 腳底 (x, y) 與身高 h。遠處腳底落在軌道交點的高度，不會懸空。
export function projectTrain(e) {
  if (e.type === 'drone') return { x: e.px, y: e.py, h: TRAIN_TYPES.drone.size };
  const t = Math.max(0, Math.min(1.4, e.t));
  const k = t * t * 0.55 + t * 0.45;
  return {
    x: VANISH.x + e.lane * (150 + 470 * k),
    y: VANISH.y + (NEAR_Y - VANISH.y) * k,
    h: TRAIN_TYPES[e.type].size * (0.28 + 0.72 * k),
  };
}
// 弱點（紅燈）在畫面上的位置與橢圓半徑
export function weakPoint(type, p) {
  const s = SHAPES[type];
  if (!s.wrx) return null;
  return { x: p.x + s.dx * p.h, y: p.y - s.up * p.h, rx: s.wrx * p.h, ry: s.wry * p.h };
}
// 身體在某個高度的半寬（畫面像素）；不在身體範圍回傳 0
export function bodyHalfWidth(type, p, y) {
  const up = (p.y - y) / p.h;
  for (const [u0, u1, w0, w1] of SHAPES[type].body) {
    if (up >= u0 && up <= u1) return (w0 + (w1 - w0) * (up - u0) / (u1 - u0)) * p.h;
  }
  return 0;
}
// 命中判定：先判弱點再判身體。回傳 null | 'body' | 'head'（head = 打中紅燈）
export function hitTestTrain(e, x, y, pad = 8) {
  const p = projectTrain(e), s = SHAPES[e.type];
  if (e.type === 'drone') {
    const u = (x - p.x) / (s.rx * p.h + pad), v = (y - p.y) / (s.ry * p.h + pad);
    return u * u + v * v <= 1 ? 'body' : null;
  }
  const w = weakPoint(e.type, p);
  const u = (x - w.x) / (w.rx + pad), v = (y - w.y) / (w.ry + pad);
  if (u * u + v * v <= 1) return 'head';
  if (y > p.y + pad) return null;
  const bw = bodyHalfWidth(e.type, p, Math.min(y, p.y));
  return bw > 0 && Math.abs(x - p.x) <= bw + pad ? 'body' : null;
}

// ---------- 第一關排程：docs/GUN_LAST_TRAIN.md 的 60 秒表（30 小節、每小節 4 拍） ----------
// at(小節, 拍) → 第幾拍（都從 1 數起）。每筆：[提示拍, 種類, 軌道(-1..1), 停下的深度, 選項]
//   提示拍 = 建議開火點：節拍圈提早兩拍出現、在這一拍收到紅燈上。敵人在「提示拍 − lead」出現，
//   沒被打掉就在「提示拍 + atkDelay」攻擊一次、扣一格後從車側掠過離場。
//   偵查機：提示拍 = 飛進畫面的那一拍，不會攻擊。duo = 只有雙人時才出現（第 21–24 小節左右同時兩台的測試配置）。
const at = (bar, beat = 1) => (bar - 1) * 4 + (beat - 1);
const G = 'grunt', R = 'runner', T = 'tank', D = 'drone';
const L = -0.9, C = 0, RT = 0.9;
export const LEVEL_1 = [
  // 小節 1–2（0–4 秒）：預備，沒有敵人
  // 小節 3–6（4–12 秒）：每小節第 1、3 拍各一台鐵罐兵，左、左、中、右、右、中、左、中 —— 剛好八發
  [at(3, 1), G, L, 0.66], [at(3, 3), G, L * 0.6, 0.6], [at(4, 1), G, C, 0.7], [at(4, 3), G, RT, 0.66],
  [at(5, 1), G, RT * 0.6, 0.6], [at(5, 3), G, C, 0.7], [at(6, 1), G, L, 0.66], [at(6, 3), G, C, 0.7],
  // 小節 7–8（12–16 秒）：不出兵，提示換彈
  // 小節 9–12（16–24 秒）：每小節第 1 拍一台快腿（外側滑入）；第 10、12 小節第 3 拍各補一台鐵罐兵 —— 六發
  [at(9, 1), R, -0.85, 0.72], [at(10, 1), R, 0.85, 0.72], [at(10, 3), G, -0.25, 0.66],
  [at(11, 1), R, -0.7, 0.72], [at(12, 1), R, 0.7, 0.72], [at(12, 3), G, 0.25, 0.66],
  // 小節 13–14（24–28 秒）：只有一台偵查機飛過，放過無損
  [at(13, 1), D, -1, 0],
  // 小節 15–18（28–36 秒）：第 15 小節一台重甲；第 17、18 小節各兩台普通兵（第 1、3 拍）
  [at(15, 1), T, C, 0.7],
  [at(17, 1), G, L, 0.66], [at(17, 3), G, RT, 0.66], [at(18, 1), G, L * 0.5, 0.62], [at(18, 3), G, RT * 0.5, 0.62],
  // 小節 19–20（36–40 秒）：隧道，休息換彈
  // 小節 21–24（40–48 秒）：每小節第 1 拍一台普通兵；第 22、24 小節第 3 拍各一台快腿 —— 六發
  [at(21, 1), G, L, 0.66], [at(22, 1), G, RT, 0.66], [at(22, 3), R, -0.8, 0.72],
  [at(23, 1), G, L * 0.5, 0.62], [at(24, 1), G, RT * 0.5, 0.62], [at(24, 3), R, 0.8, 0.72],
  [at(21, 1), G, RT, 0.6, { duo: true }], [at(22, 1), G, L, 0.6, { duo: true }],
  [at(23, 1), G, RT, 0.6, { duo: true }], [at(24, 1), G, L, 0.6, { duo: true }],
  // 小節 25–26（48–52 秒）：沒有新威脅，最後一次換彈
  // 小節 27–30（52–60 秒）：第 27 小節正中重甲；第 28 小節第 1、3 拍左右各一台普通兵；29 收尾、30 亮燈進站
  [at(27, 1), T, C, 0.7], [at(28, 1), G, -0.75, 0.64], [at(28, 3), G, 0.75, 0.64],
].map(([cue, type, lane, stop, opt = {}]) => ({ cue, type, lane, stop, duo: !!opt.duo, spawn: cue - TRAIN_TYPES[type].lead }))
  .sort((a, b) => a.spawn - b.spawn);

// 畫面提示（秒）：換彈段
export const HINTS = [
  { from: 12, to: 16, text: '槍口朝上 ↑　回正 ↓', reload: true },
  { from: 36, to: 40, text: '隧道 · 槍口朝上 ↑　回正 ↓', reload: true },
  { from: 48, to: 52, text: '最後一次換彈', reload: true },
];

// 一拍裡的位置 → 離最近一拍的時間差（秒）
export function beatError(sec) {
  const f = ((sec / BEAT) % 1 + 1) % 1;
  return Math.min(f, 1 - f) * BEAT;
}
