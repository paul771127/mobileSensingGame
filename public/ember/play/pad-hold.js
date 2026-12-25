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
// 上下搖晃偵測（詠唱大招）。餵入沿重力方向的線性加速度（m/s²）與時間（毫秒）：
// 一上一下交替超過門檻、連續 need 次且間隔不超過 gap 才算在搖；停下 gap 毫秒後結束。
// 傾斜移動幾乎沒有線性加速度，不會誤觸。
export function shaker({ peak = 4, gap = 450, need = 3 } = {}) {
  let last = -Infinity,
    count = 0,
    sign = 0
  return (a, t) => {
    if (t - last > gap) count = sign = 0
    if (Math.abs(a) >= peak && Math.sign(a) !== sign) {
      count++
      last = t
      sign = Math.sign(a)
    }
    return count >= need
  }
}
// 重力方向用低通估計，回傳加速度扣掉重力後沿重力方向的分量。
export function vertical(prev, g, keep = 0.96) {
  const grav = prev ? prev.map((v, i) => v * keep + g[i] * (1 - keep)) : [...g],
    n = Math.hypot(...grav) || 1
  return { grav, a: g.reduce((s, v, i) => s + (v - grav[i]) * grav[i], 0) / n }
}
// 傳承技能的出招手勢。六種主動手勢分成三類，同一類的兩個方向都算（短促的來回動作，
// 加速與煞車的峰值正負相反，分不準先後；各家手機的加速度正負號也不一致）：
// 0、1 轉腕（繞螢幕法線的角速度）、2、3 前推／回收（握法的前後）、4、5 左甩／右甩（握法的左右）。
// lin：扣掉重力後的加速度（機身座標，x 朝右緣、y 朝上緣、z 朝螢幕外，m/s²）；grav：重力估計；
// spin：繞螢幕法線的角速度（度/秒，逆時針為正）。回傳手勢編號，沒有就是 -1；觸發後 quiet 毫秒內不再觸發。
export const sameGesture = (a, b) => a >= 0 && b >= 0 && a >> 1 === b >> 1
export function gesturer({ twist = 260, jerk = 9, quiet = 650 } = {}) {
  let until = -Infinity
  return (lin, grav, spin, hold, t) => {
    if (t < until) return -1
    // 去掉沿重力方向的分量：上下搖晃是詠唱，不算出招
    const n = Math.hypot(...grav) || 1,
      along = lin.reduce((s, v, i) => s + (v * grav[i]) / n, 0),
      flat = lin.map((v, i) => v - (along * grav[i]) / n)
    const [right, down] = toHold([flat[0], -flat[1]], hold)
    let move = -1
    if (Math.abs(spin) >= twist) move = spin < 0 ? 0 : 1
    else if (Math.max(Math.abs(right), Math.abs(down)) >= jerk)
      move = Math.abs(down) >= Math.abs(right) ? (down < 0 ? 2 : 3) : right < 0 ? 4 : 5
    if (move >= 0) until = t + quiet
    return move
  }
}
// 螢幕上的拖曳位移轉成內容座標。
export const toStage = (dx, dy, rel) => turn(dx, dy, rel)
