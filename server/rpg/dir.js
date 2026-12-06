// 8 方向朝向（主角、夥伴、NPC、敵人共用）
// 名稱固定：down downleft left upleft up upright right downright（順時針，從畫面下方開始）
const S = Math.SQRT1_2;
export const DIR8 = ['down', 'downleft', 'left', 'upleft', 'up', 'upright', 'right', 'downright'];
export const CARDINAL = ['up', 'down', 'left', 'right'];
export const DIRS = {
  down: [0, 1], downleft: [-S, S], left: [-1, 0], upleft: [-S, -S],
  up: [0, -1], upright: [S, -S], right: [1, 0], downright: [S, S],
};
// 以「向右 = 0°、順時針（畫面 y 向下）」排列的八個扇區
const BY_ANGLE = ['right', 'downright', 'down', 'downleft', 'left', 'upleft', 'up', 'upright'];
const SECTOR = Math.PI / 4;
// 把移動向量量化成 8 方向。給 current 時在扇區邊界加 ±6° 的遲滯，避免傾斜輸入抖動時朝向閃爍
// 鏡頭從斜上方約 48° 俯看：地面上的上下距離在畫面上只剩約 0.74 倍。
// 朝向依「畫面上看起來的方向」判斷，斜著走時才會換成斜向圖，不會看起來斜走卻是正面 / 背面圖。
export const VIEW_SQUASH = 0.74;
export function facingOf(vx, vy, current = 'down') {
  if (!vx && !vy) return DIRS[current] ? current : 'down';
  const a = Math.atan2(vy * VIEW_SQUASH, vx);
  if (DIRS[current]) {
    const ci = BY_ANGLE.indexOf(current), center = ci * SECTOR;
    let diff = Math.abs(a - center); if (diff > Math.PI) diff = 2 * Math.PI - diff;
    if (diff <= SECTOR / 2 + Math.PI / 30) return current;
  }
  return BY_ANGLE[((Math.round(a / SECTOR) % 8) + 8) % 8];
}
export function opposite(d) { const i = DIR8.indexOf(d); return i < 0 ? 'up' : DIR8[(i + 4) % 8]; }
export function normalizeFacing(d, fallback = 'down') { return DIRS[d] ? d : fallback; }
export function isDiagonal(d) { return !CARDINAL.includes(d) && !!DIRS[d]; }
// 面前的格子：斜向時除了斜前方，也接受左右兩個正向鄰格（調查 / 對話比較寬鬆）
export function frontCells(x, y, facing) {
  const [dx, dy] = DIRS[facing] || DIRS.down;
  const cells = [[Math.floor(x + dx * 0.8), Math.floor(y + dy * 0.8)]];
  if (isDiagonal(facing)) {
    cells.push([Math.floor(x + Math.sign(dx) * 0.8), Math.floor(y)]);
    cells.push([Math.floor(x), Math.floor(y + Math.sign(dy) * 0.8)]);
  }
  return cells;
}
