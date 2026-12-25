// 《手機神槍手》末班車 3D（第三人稱）：伺服器與顯示端共用的空間、相機投影、敵人路線、命中區與關卡排程。
// 規格：docs/GUN_THIRD_PERSON.md（視角與平移）＋ docs/GUN_3D_HANDOFF.md（場景、敵人、子彈）。
// 座標：公尺、Y 朝上。玩家站在 z=0 面向 −Z，右手邊是 +X；街景以每秒 6 m 往 +Z 流過。
// 敵人與子彈都用「玩家座標系」（跟著玩家走的座標），不用再疊加街段位移。

export const BPM = 120;
export const BEAT = 60 / BPM;
export const LEVEL_SEC = 60;
export const SPEED = 6;                     // 街景流速（m/s）
export const SEG_LEN = 12;                  // 每段街景長度（m）＝兩秒一段
export const ON_BEAT_WINDOW = 0.1;
export const ON_BEAT_BONUS = 50;
export const INTERCEPT_PTS = 50;

// ---------- 相機（固定，不跟著玩家橫移） ----------
export const CAM = { pos: [0, 3.3, 5.3], rx: -0.21, fov: 58, aspect: 16 / 9, near: 0.05, far: 140 };
export const FIELD = { w: 1600, h: 900 };
const TAN = Math.tan(CAM.fov * Math.PI / 360);
const FWD = [0, Math.sin(CAM.rx), -Math.cos(CAM.rx)];
const UP = [0, Math.cos(CAM.rx), Math.sin(CAM.rx)];
// 世界座標 → 畫面像素（1600×900）。depth = 沿視線方向的距離；ppm = 該深度一公尺是幾個像素
export function worldToScreen(p) {
  const vx = p[0] - CAM.pos[0], vy = p[1] - CAM.pos[1], vz = p[2] - CAM.pos[2];
  const depth = vy * FWD[1] + vz * FWD[2];
  const yc = vy * UP[1] + vz * UP[2];
  const d = Math.max(depth, 1e-3);
  return {
    x: FIELD.w / 2 * (1 + vx / (d * TAN * CAM.aspect)),
    y: FIELD.h / 2 * (1 - yc / (d * TAN)),
    depth, ppm: FIELD.h / 2 / (d * TAN),
  };
}
// 畫面像素 → 從相機出發的射線 { o, d }（d 為單位向量）
export function screenRay(px, py) {
  const nx = (px / (FIELD.w / 2) - 1) * TAN * CAM.aspect, ny = (1 - py / (FIELD.h / 2)) * TAN;
  const d = [nx, ny * UP[1] + FWD[1], ny * UP[2] + FWD[2]];
  const l = Math.hypot(d[0], d[1], d[2]);
  return { o: CAM.pos, d: [d[0] / l, d[1] / l, d[2] / l] };
}
// 射線與球：回傳沿射線的距離，沒打中回傳 null
export function raySphere(ray, c, r) {
  const ox = ray.o[0] - c[0], oy = ray.o[1] - c[1], oz = ray.o[2] - c[2];
  const b = ox * ray.d[0] + oy * ray.d[1] + oz * ray.d[2];
  const disc = b * b - (ox * ox + oy * oy + oz * oz - r * r);
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t > 0 ? t : null;
}
// 射線與軸對齊方塊（min, max）
export function rayBox(ray, min, max) {
  let t0 = 0, t1 = Infinity;
  for (let i = 0; i < 3; i++) {
    const inv = 1 / ray.d[i];
    let a = (min[i] - ray.o[i]) * inv, b = (max[i] - ray.o[i]) * inv;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 > t1) return null;
  }
  return t0;
}

// ---------- 玩家站位 ----------
export const PLAYER_Y = 0.29;               // 滑板底部離地
export const CENTER_Y = PLAYER_Y + 1.21;    // 傷害中心（模型的 Center 節點）
export const MUZZLE_LOCAL = [0.34, 1.439, -1.063];
// 單人居中、可橫移 ±1.55 m；雙人 A 在 −1.24、B 在 +1.24，各自 ±0.65 m（不會重疊）
export function laneOf(side, humans) {
  if (humans < 2) return { base: 0, range: 1.55 };
  return { base: side === 'A' ? -1.24 : 1.24, range: 0.65 };
}
export const SLIDE_MAX_SPEED = 5;           // 正規化位置每秒最多變化量（伺服器限速）

// ---------- 敵人 ----------
// weak = 弱點中心（模型原姿勢局部座標）、wr = 弱點半徑（m）、muzzle = 槍口大約位置、boxes = 身體方塊 [中心, 半邊長]
// lead = 提示拍前幾拍登場、atkWait = 提示拍後幾拍才開始 Attack 動作、shell = 發射重砲
// Attack 動作 1.5 秒：0–0.45 抬槍、0.45–1.0 蓄力、1.0 秒（兩拍）出膛；子彈再飛兩拍抵達
export const RAIL_TYPES = {
  grunt:  { hp: 1, pts: 100, weak: [0, 1.565, 0.55], wr: 0.3,  muzzle: [-0.8, 1.1, 0.9],  boxes: [[[0, 1.05, 0], [0.85, 1.05, 0.5]]], lead: 6, atkWait: 0, shell: false, y: 0.1 },
  runner: { hp: 1, pts: 150, weak: [0, 1.135, 0.55], wr: 0.28, muzzle: [0, 0.49, 0.84],    boxes: [[[0, 0.75, 0], [0.83, 0.75, 0.5]]], lead: 5, atkWait: 0, shell: false, y: 0.1 },
  tank:   { hp: 4, pts: 300, weak: [0, 1.935, 0.55], wr: 0.3,  muzzle: [-1.08, 1.47, 1.33],  boxes: [[[0, 1.25, 0], [1.3, 1.25, 0.6]]], lead: 6, atkWait: 4, shell: true, y: 0.1 },
  drone:  { hp: 1, pts: 200, weak: [0, 0.03, 0.49],  wr: 0.26, muzzle: [0, -0.35, 0.84],   boxes: [[[0, 0, 0.1], [0.56, 0.34, 0.45]]], lead: 6, atkWait: 0, shell: false, y: 0 },
};
export const ATTACK_FIRE = 2;               // Attack 開始後幾拍出膛
export const FLIGHT = 2;                    // 子彈飛幾拍
export const LOCK_FREEZE = 0.9;             // Attack 開始後幾拍把鎖定點定住（0.45 秒，抬槍結束時）
export const DODGE_TOL = { plasma: 0.3, shell: 0.4 }; // 抵達時玩家中心離彈道多近算被打中（m）
export const SHOT_RADIUS = { plasma: 0.36, shell: 0.45 }; // 攔截用的彈體半徑（m）
export const SETTLE_GRACE = 0.1;            // 抵達後延後結算（秒），讓剛送到的平移來得及算

const ease = (u) => 1 - (1 - u) ** 3;
const mix = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
const clamp01 = (v) => Math.max(0, Math.min(1, v));

// 由排程的一筆資料算出這隻敵人的完整時間表與路線
export function planEnemy(s) {
  const T = RAIL_TYPES[s.type], side = s.side;
  const as = s.cue + T.atkWait, fb = as + ATTACK_FIRE, ab = fb + FLIGHT;
  const y = s.type === 'drone' ? 3.5 : T.y;
  let from, hold, exit;
  if (s.type === 'grunt') { from = [side * 6.5, y, s.z - 9]; hold = [s.x, y, s.z]; exit = [side * 7.5, y, s.z - 4]; }
  else if (s.type === 'runner') { from = [-side * 6.5, y, s.z - 13]; hold = [s.x, y, s.z]; exit = [side * 9, y, s.z + 5]; }
  else if (s.type === 'tank') { from = [s.x, y, s.z - 19]; hold = [s.x, y, s.z]; exit = [s.x, y, s.z - 14]; }
  else if (s.atk) { from = [-side * 10, y + 1, s.z - 4]; hold = [s.x, y, s.z]; exit = [side * 11, y + 2, s.z - 3]; }
  else { from = [-side * 10, y, s.z]; hold = [0, y + 0.3, s.z]; exit = [side * 10, y, s.z]; } // 橫飛的加分機：不停
  const sb = s.cue - T.lead;
  // 不攻擊的：提示拍後六拍離場。攻擊的：出膛後一拍開始撤（快腿出膛就走）
  const lb = s.atk ? fb + (s.type === 'runner' ? 0.3 : 1) : s.cue + (s.type === 'drone' ? 0 : 6);
  const eb = lb + (s.type === 'drone' && !s.atk ? T.lead : 3);
  return { type: s.type, side, atk: !!s.atk, teach: !!s.teach, sb, cb: s.cue, as: s.atk ? as : null, fb: s.atk ? fb : null, ab: s.atk ? ab : null, lb, eb, from, hold, exit, cross: s.type === 'drone' && !s.atk };
}
// 敵人在某一拍的位置與動作：{ pos, anim: 'Move'|'Idle'|'Attack', at（動作已播放秒數）, leaving }
export function enemyAt(e, beat) {
  if (e.cross) { // 橫飛：等速通過
    const u = clamp01((beat - e.sb) / (e.eb - e.sb));
    return { pos: mix(e.from, e.exit, u), anim: 'Move', at: (beat - e.sb) * BEAT, leaving: false };
  }
  if (beat >= e.lb) {
    const u = clamp01((beat - e.lb) / (e.eb - e.lb));
    return { pos: mix(e.hold, e.exit, u * u), anim: 'Move', at: (beat - e.lb) * BEAT, leaving: true };
  }
  const arrive = e.cb - 1; // 提示拍的前一拍就停好
  if (beat < arrive) return { pos: mix(e.from, e.hold, ease(clamp01((beat - e.sb) / Math.max(1, arrive - e.sb)))), anim: 'Move', at: (beat - e.sb) * BEAT, leaving: false };
  if (e.as != null && beat >= e.as) return { pos: e.hold, anim: 'Attack', at: (beat - e.as) * BEAT, leaving: false };
  return { pos: e.hold, anim: 'Idle', at: (beat - arrive) * BEAT, leaving: false };
}
export const addv = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const weakWorld = (type, pos) => addv(pos, RAIL_TYPES[type].weak);
export const muzzleWorld = (type, pos) => addv(pos, RAIL_TYPES[type].muzzle);

// 命中判定：射線對一隻敵人。回傳 null | { part: 'head'|'body', t }。pad = 以像素計的容錯
export function hitEnemy(ray, type, pos, padPx = 12) {
  const T = RAIL_TYPES[type], w = weakWorld(type, pos);
  const pad = padPx / worldToScreen(w).ppm;
  const tw = raySphere(ray, w, T.wr + pad);
  if (tw != null) return { part: 'head', t: tw };
  let best = null;
  for (const [c, h] of T.boxes) {
    const t = rayBox(ray, [pos[0] + c[0] - h[0] - pad, pos[1] + c[1] - h[1] - pad, pos[2] + c[2] - h[2]], [pos[0] + c[0] + h[0] + pad, pos[1] + c[1] + h[1] + pad, pos[2] + c[2] + h[2]]);
    if (t != null && (best == null || t < best)) best = t;
  }
  return best == null ? null : { part: 'body', t: best };
}
// 子彈在某一拍的位置：出膛點直線飛向鎖定點，抵達後沿原方向繼續（擦身而過）
export function shotAt(s, beat) {
  const u = (beat - s.fb) / (s.ab - s.fb);
  return mix(s.from, s.to, u);
}

// ---------- 第一關排程（GUN_3D_HANDOFF.md 第四節） ----------
// 每筆：cue = 建議開火拍（節拍圈收到弱點上）、type、side（−1 左 / +1 右）、x / z = 停下的位置、atk = 會開火、teach = 教學彈（第一次沒躲掉不扣血）
const sec = (s) => Math.round(s / BEAT);
export const RAIL_LEVEL = [
  // 0–8 秒：先看攤位掠過，再打兩名鐵罐兵（不開火）
  { cue: sec(4), type: 'grunt', side: -1, x: -2.6, z: -8 },
  { cue: sec(6), type: 'grunt', side: 1, x: 2.6, z: -8 },
  // 8–16 秒：路肩的鐵罐兵射出一顆教學彈（可攔截或側閃，首次失誤不扣血）；14–16 秒留給換彈
  { cue: sec(9), type: 'grunt', side: -1, x: -2.4, z: -9, atk: true, teach: true },
  { cue: sec(12), type: 'grunt', side: 1, x: 2.4, z: -9 },
  // 16–24 秒：左右快腿交替出巷，偵查機橫飛
  { cue: sec(16), type: 'runner', side: -1, x: -1.9, z: -8.5, atk: true },
  { cue: sec(18), type: 'runner', side: 1, x: 1.9, z: -8.5 },
  { cue: sec(19), type: 'drone', side: 1, x: 0, z: -13 },
  { cue: sec(20), type: 'runner', side: -1, x: -1.9, z: -8.5 },
  { cue: sec(22), type: 'runner', side: 1, x: 1.9, z: -8.5, atk: true },
  // 24–30 秒：路障提示向右，鐵門升起露出重甲，第一顆可攔截的重砲
  { cue: sec(26), type: 'tank', side: 1, x: 0.6, z: -11, atk: true },
  // 30–36 秒：重回市場，輪流被鎖定
  { cue: sec(31), type: 'grunt', side: -1, x: -2.5, z: -8.5, atk: true },
  { cue: sec(33), type: 'grunt', side: 1, x: 2.5, z: -8.5, atk: true },
  // 36–40 秒：兩段隧道，補彈，沒有新威脅
  // 40–52 秒：橋面接夜市，一台會開火的無人機，保持輪流攻擊
  { cue: sec(41), type: 'drone', side: 1, x: 2.2, z: -10, atk: true },
  { cue: sec(43), type: 'grunt', side: -1, x: -2.5, z: -8.5 },
  { cue: sec(44), type: 'grunt', side: 1, x: 2.5, z: -8.5, atk: true },
  { cue: sec(46), type: 'runner', side: 1, x: 1.9, z: -8.5 },
  { cue: sec(47), type: 'runner', side: -1, x: -1.9, z: -8.5, atk: true },
  { cue: sec(49), type: 'drone', side: -1, x: -2.2, z: -10, atk: true },
  // 52–60 秒：最後一組重甲和快腿；58 秒前結清飛行物，進站亮燈
  { cue: sec(50), type: 'tank', side: -1, x: -0.6, z: -11, atk: true },   // 重砲 54 秒抵達
  { cue: sec(53), type: 'runner', side: 1, x: 2.0, z: -8.5, atk: true },  // 55 秒抵達
  { cue: sec(55), type: 'runner', side: -1, x: -2.0, z: -8.5 },
].map(planEnemy).sort((a, b) => a.sb - b.sb);

// 街景：第 i 段在 2i–2i+2 秒經過玩家腳下
export function segmentKind(i) {
  if (i < 0) return 'market-1';
  if (i === 18 || i === 19) return 'tunnel';
  if (i === 20) return 'bridge';
  if (i >= 29) return 'station';
  return ['market-1', 'market-2', 'market-3'][i % 3];
}
export const GATE_DIST = 160;               // 鐵門離起點的距離（m）：約 26.7 秒通過玩家
export const GATE_OPEN_AT = 22.6;           // 幾秒開始升起（Open 0.8 秒，提前一秒以上）
export const BARRICADE = { dist: 150, x: -2.7 };  // 路障擺在左側（玩家走不到的地方），提示往右
export const sceneAt = (s) => (s >= 36 && s < 40 ? 'tunnel' : s >= 58 ? 'arrival' : s >= 40 && s < 42 ? 'bridge' : 'market');
export const HINTS = [
  { from: 0, to: 3.5, text: '把手機往左右平移，槍手就跟著移動' },
  { from: 8.5, to: 11, text: '子彈來了！左右移開，或把它打下來' },
  { from: 14, to: 16, text: '槍口朝上 ↑　回正 ↓' },
  { from: 24, to: 26, text: '鐵門後有重甲 · 重砲可以打下來' },
  { from: 36, to: 40, text: '隧道 · 槍口朝上 ↑　回正 ↓' },
];
export function beatError(s) { const f = ((s / BEAT) % 1 + 1) % 1; return Math.min(f, 1 - f) * BEAT; }
