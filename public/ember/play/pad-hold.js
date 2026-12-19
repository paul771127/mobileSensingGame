// 手機手把的握法：0 直拿、90 橫拿（機頂朝左）、270 橫拿（機頂朝右）。
// 畫面固定跟著握法走，不跟系統的自動旋轉，所以這裡的換算都以機身為準。
export const HOLDS = [0, 90, 270]
export const HOLD_NAME = { 0: '直拿', 90: '橫拿', 270: '橫拿·反向' }
const rad = Math.PI / 180
const turn = (x, y, deg) => {
  const c = Math.round(Math.cos(deg * rad)),
    s = Math.round(Math.sin(deg * rad))
  return [x * c + y * s, y * c - x * s]
}
export const cleanHold = (v) => (HOLDS.includes(+v) ? +v : 0)
export const nextHold = (hold) => HOLDS[(HOLDS.indexOf(cleanHold(hold)) + 1) % HOLDS.length]
// 重力在機身平面上的分量：x 朝機身右緣、y 朝機身下緣。
export function gravity(beta, gamma) {
  return [Math.sin(gamma * rad) * Math.cos(beta * rad), Math.sin(beta * rad)]
}
// 機身座標轉成玩家眼中的右與下。
export const toHold = (g, hold) => turn(g[0], g[1], cleanHold(hold))
// 校正時用重力確認握法：朝下的那一邊若和選的握法明顯不合，就改用實際的握法。
// 直拿與橫拿之間不互換（平放時分不出來），只修正橫拿的左右。
export function settleHold(g, hold) {
  hold = cleanHold(hold)
  if (!g || !hold) return hold
  if (Math.abs(g[0]) < 0.3 || Math.abs(g[0]) < Math.abs(g[1])) return hold
  // 機頂朝左時，機身左緣在下方，重力朝左（x 為負）。
  return g[0] < 0 ? 90 : 270
}
// 系統已經把畫面轉了 screenAngle 度，再補上差額，內容就固定在握法的方向。
export function stageBox(vw, vh, hold, screenAngle = 0) {
  const rel = (((cleanHold(hold) - screenAngle) % 360) + 360) % 360,
    side = rel === 90 || rel === 270
  return { rel, w: side ? vh : vw, h: side ? vw : vh }
}
// 螢幕上的拖曳位移轉成內容座標。
export const toStage = (dx, dy, rel) => turn(dx, dy, rel)
