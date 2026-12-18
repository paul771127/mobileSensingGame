// 《燼之旅》旅途之外的永久資料：通關點數與餘燼商店。
// 不依賴 DOM，瀏覽器、伺服器與 Node 測試共用。這裡只管資料與規則，存放位置由呼叫端決定（瀏覽器存在 localStorage）。
// 永久資料與單趟旅途的等級、強化分開：等級與強化每趟歸零，這裡的東西跨旅途保留。

// 商店物品。cost 為各級價格，買到第 n 級付 cost[n-1]。效果由 sim.js 讀取 perks 後套用。
export const SHOP = {
  vigor: { name: '護身符', cost: [40, 70, 100], desc: '每級：啟程時體力上限 +10' },
  edge: { name: '磨刀石', cost: [50, 80, 120], desc: '每級：造成的傷害 +5%' },
  lore: { name: '旅人手札', cost: [30, 60, 90], desc: '每級：獲得的經驗 +10%' },
  rest: { name: '乾糧袋', cost: [40, 80], desc: '每級：過關時多回復一成體力' },
  ward: { name: '還魂符', cost: [150], desc: '每趟旅途一次：倒地時立刻以半數體力站起' },
}
export const PERK_KEYS = Object.keys(SHOP)

// 通關獎勵：擊敗最後一位首領才發。全程沒有全員倒下過再加一筆。
export const CLEAR_POINTS = 100
export const FLAWLESS_BONUS = 20

export const emptyProfile = () => ({ v: 1, points: 0, earned: 0, clears: 0, perks: {}, claimed: [] })

// 把來路不明的 perks（存檔、連線訊息）整理成合法值：只留已知物品，等級夾在 0 到上限之間
export function cleanPerks(raw) {
  const out = {}
  for (const k of PERK_KEYS) {
    const n = Math.floor(Number(raw && raw[k]))
    out[k] = Number.isFinite(n) ? Math.max(0, Math.min(SHOP[k].cost.length, n)) : 0
  }
  return out
}
// 讀回存檔時用：壞掉或缺欄位的資料一律補成可用的樣子
export function cleanProfile(raw) {
  const p = emptyProfile()
  if (!raw || typeof raw !== 'object') return p
  const num = (x) => (Number.isFinite(Number(x)) ? Math.max(0, Math.floor(Number(x))) : 0)
  p.points = num(raw.points); p.earned = num(raw.earned); p.clears = num(raw.clears)
  p.perks = cleanPerks(raw.perks)
  p.claimed = Array.isArray(raw.claimed) ? raw.claimed.filter((x) => typeof x === 'string').slice(-60) : []
  return p
}
// 下一級的價格；已買滿回傳 null
export function priceOf(profile, key) {
  const item = SHOP[key]
  if (!item) return null
  const n = (profile.perks && profile.perks[key]) || 0
  return n < item.cost.length ? item.cost[n] : null
}
// 購買一級。成功回傳 { ok: true }，失敗回傳原因；失敗時不動資料
export function buy(profile, key) {
  const price = priceOf(profile, key)
  if (!SHOP[key]) return { ok: false, why: '沒有這件物品' }
  if (price == null) return { ok: false, why: '已經買滿' }
  if (profile.points < price) return { ok: false, why: '點數不足' }
  profile.points -= price
  profile.perks[key] = ((profile.perks && profile.perks[key]) || 0) + 1
  return { ok: true, price }
}
// 領取通關點數。同一個旅途 ID 只能領一次（重新整理、重新連線、重複收到通關狀態都不會多領）
export function claim(profile, award) {
  if (!award || typeof award.id !== 'string' || !award.id || !(award.points > 0)) return 0
  if (profile.claimed.includes(award.id)) return 0
  profile.claimed.push(award.id)
  if (profile.claimed.length > 60) profile.claimed.splice(0, profile.claimed.length - 60)
  const pts = Math.floor(award.points)
  profile.points += pts; profile.earned += pts; profile.clears++
  return pts
}
