// 《燼之旅》燼之祭壇的永久資料：抽選、保底、重複升級、燼砂與配裝。不依賴 DOM，瀏覽器與 Node 測試共用。
// 規則依 docs/ember-altar.md；價格換算成正式遊戲的通關點數（一趟全破約四百點），原型的 100／950 是試抽頁的假點數。
import { SKILLS } from './skills.js'
import { cleanKit } from './rules.js'

export const COST = { one: 10, ten: 95 } // 指定職業單抽、十連
export const RATES = [0.5, 0.3, 0.15, 0.05] // 普通、稀有、史詩、傳說
export const TIERS = ['普通', '稀有', '史詩', '傳說']
export const DUP = [10, 15, 25, 50] // 重複取得時依品質加的經驗
export const STEPS = [10, 30, 60, 100] // 累積經驗達到這些值時升到 2–5 級
export const SAND_PER = 100 // 幾份燼砂換一份重複
export const EPIC_PITY = 10, LEGEND_PITY = 40 // 跨職累積：十抽內至少史詩，四十抽內至少傳說

export const emptyAltar = () => ({ own: {}, slot: {}, sand: 0, epic: 0, legend: 0 })
export const levelOf = (xp) => 1 + STEPS.filter((s) => xp >= s).length
const num = (x) => (Number.isFinite(Number(x)) ? Math.max(0, Math.floor(Number(x))) : 0)
// 存檔裡的 own 記的是累積經驗（0 表示剛取得的一級）
export function cleanAltar(raw) {
  const a = emptyAltar()
  if (!raw || typeof raw !== 'object') return a
  for (const [k, v] of Object.entries(raw.own || {})) if (SKILLS[Number(k)] && String(Number(k)) === k) a.own[k] = Math.min(STEPS[3], num(v))
  a.slot = cleanKit({ own: Object.fromEntries(Object.keys(a.own).map((k) => [k, 1])), slot: raw.slot }).slot
  a.sand = num(raw.sand); a.epic = Math.min(EPIC_PITY - 1, num(raw.epic)); a.legend = Math.min(LEGEND_PITY - 1, num(raw.legend))
  return a
}
// 帶進旅途的那一份：技能編號 → 等級，加上各組合的配裝
export const kitOf = (altar) => ({ own: Object.fromEntries(Object.entries(altar.own).map(([k, xp]) => [k, levelOf(xp)])), slot: { ...altar.slot } })

function gain(altar, id) {
  const s = SKILLS[id], had = id in altar.own
  if (!had) { altar.own[id] = 0; return { id, tier: s.tier, isNew: true, level: 1, sand: 0 } }
  const xp = altar.own[id] + DUP[s.tier], over = Math.max(0, xp - STEPS[3])
  altar.own[id] = Math.min(STEPS[3], xp); altar.sand += over
  return { id, tier: s.tier, isNew: false, level: levelOf(altar.own[id]), sand: over }
}
// 指定職業抽 count 次（1 或 10）。成功回傳 { ok, price, results }；失敗不動資料
export function pull(profile, job, count, rand = Math.random) {
  const price = count === 10 ? COST.ten : count === 1 ? COST.one : null
  if (price == null || !SKILLS.some((s) => s.job === job)) return { ok: false, why: '沒有這種抽法' }
  if (profile.points < price) return { ok: false, why: '點數不足' }
  profile.points -= price
  const a = profile.altar, results = []
  for (let i = 0; i < count; i++) {
    let tier = 0, roll = rand()
    while (tier < 3 && roll >= RATES[tier]) roll -= RATES[tier++]
    if (a.legend + 1 >= LEGEND_PITY) tier = 3
    else if (a.epic + 1 >= EPIC_PITY) tier = Math.max(tier, 2)
    a.epic = tier >= 2 ? 0 : a.epic + 1
    a.legend = tier === 3 ? 0 : a.legend + 1
    const pool = SKILLS.filter((s) => s.job === job && s.tier === tier)
    results.push(gain(a, pool[Math.floor(rand() * pool.length) % pool.length].id))
  }
  return { ok: true, price, results }
}
// 用燼砂換一份已持有、未滿級技能的重複
export function refine(profile, id) {
  const a = profile.altar
  if (!(id in a.own)) return { ok: false, why: '還沒取得這一招' }
  if (a.own[id] >= STEPS[3]) return { ok: false, why: '已經滿級' }
  if (a.sand < SAND_PER) return { ok: false, why: '燼砂不足' }
  a.sand -= SAND_PER
  return { ok: true, result: gain(a, id) }
}
// 配裝：每個種族與職業組合一招；id 為 null 表示交還給自動（該職品質最高的一招）
export function setSlot(profile, race, job, id) {
  const a = profile.altar, key = `${race}-${job}`
  if (!(race >= 0 && race < 8 && job >= 0 && job < 12)) return { ok: false, why: '沒有這個組合' }
  if (id == null) { delete a.slot[key]; return { ok: true } }
  if (!(id in a.own) || SKILLS[id].job !== job) return { ok: false, why: '這一招不能裝在這個職業' }
  a.slot[key] = id
  return { ok: true }
}
