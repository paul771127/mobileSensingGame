// 《末班車》軌道路徑：每段 12 m 弧長，直道或左右彎（每段轉 15°）。伺服器與顯示端共用同一份取樣。
// 座標：世界 X 向右、Z 向後（玩家朝 −Z）。h = 累計朝向（弧度，右轉為正）：前方 (sin h, 0, −cos h)、右向量 (cos h, 0, sin h)。
// Three.js 的 rotation.y = −h。玩家留在車體座標（原點、朝 −Z），場景用 P(s) 的逆矩陣擺放。
export const SEG = 12;
export const TURN = Math.PI / 12;            // 每段 15°
const K = TURN / SEG;                        // 曲率 π/144
const SIGN = { S: 0, R: 1, L: -1 };

// turnOf(i) → 'S' | 'L' | 'R'（第 i 段；負數與沒列到的都當直道）。回傳可查任意里程姿態的路徑
export function buildPath(turnOf, count = 120) {
  const segs = [];
  let x = 0, z = 0, h = 0;
  for (let i = 0; i < count; i++) {
    const k = K * (SIGN[turnOf(i)] || 0);
    segs.push({ x, z, h, k });
    const e = inSeg({ x, z, h, k }, SEG);
    x = e.x; z = e.z; h = e.h;
  }
  return { segs, count, total: count * SEG };
}
// 段內弧長 d 處的中心姿態
function inSeg(sg, d) {
  const { k } = sg, c = Math.cos(sg.h), s = Math.sin(sg.h);
  let lx, lz;                                // 段的局部座標：入口 (0,0) 朝 −Z
  if (k === 0) { lx = 0; lz = -d; }
  else { const a = k * d; lx = (1 - Math.cos(a)) / k; lz = -Math.sin(a) / k; }
  // 局部 → 世界：繞 Y 轉 −h（右向量 (c, s)、後方 (−s, c)）
  return { x: sg.x + lx * c - lz * s, z: sg.z + lx * s + lz * c, h: sg.h + k * d };
}
// 里程 s 的中心姿態 { x, z, h }。超出兩端沿切線延伸
export function poseAt(path, s) {
  if (s < 0) return { x: 0, z: -s, h: 0 };
  const i = Math.min(path.count - 1, Math.floor(s / SEG));
  return inSeg(path.segs[i], s - i * SEG);
}
// 世界姿態 q 換到「里程 s 的車體座標」：{ x, z, yaw }（yaw 是 Three.js 的 rotation.y）
export function toCar(path, s, q) {
  const p = poseAt(path, s), c = Math.cos(p.h), sn = Math.sin(p.h), dx = q.x - p.x, dz = q.z - p.z;
  return { x: dx * c + dz * sn, z: -dx * sn + dz * c, yaw: -((q.h || 0) - p.h) };
}
// 車體座標裡「前方 ahead 公尺、橫向偏移 x」的軌道點：直道時就是 (x, −ahead)
export function onTrack(path, s, ahead, x = 0) {
  const q = poseAt(path, s + ahead);
  return toCar(path, s, { x: q.x + x * Math.cos(q.h), z: q.z + x * Math.sin(q.h), h: q.h });
}
// 把原本跟車的直線座標 [x, y, z] 彎到軌道上（只移位置，不轉模型：弱點與射線共用同一個結果）
export function bendPos(path, s, p) {
  if (!path) return p;
  const q = onTrack(path, s, -p[2], p[0]);
  return [q.x, p[1], q.z];
}

// 各關的路徑：由 rail-levels.js 登記每一段的轉向
const PATHS = new Map();
export function registerPath(level, turnOf, count) { PATHS.set(level, buildPath(turnOf, count)); }
export const pathOf = (level) => PATHS.get(level) || null;
