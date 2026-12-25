// 《燼之旅》旅途之外的永久資料：通關點數與餘燼商店。
// 不依賴 DOM，瀏覽器、伺服器與 Node 測試共用。這裡只管資料與規則，存放位置由呼叫端決定（瀏覽器存在 localStorage）。
// 永久資料與單趟旅途的等級、強化分開：等級與強化每趟歸零，這裡的東西跨旅途保留。

import { cleanKit } from './legacy/rules.js'
import { emptyStory, cleanStory } from './story/rules.js'
import { emptyAltar, cleanAltar, kitOf } from './legacy/altar.js'

// 商店物品。cost 為各級價格，買到第 n 級付 cost[n-1]。效果由 sim.js 讀取 perks 後套用。
export const SHOP = {
  vigor: { name: '護身符', cost: [40, 70, 100], desc: '每級：啟程時體力上限 +10' },
  edge: { name: '磨刀石', cost: [50, 80, 120], desc: '每級：造成的傷害 +5%' },
  lore: { name: '旅人手札', cost: [30, 60, 90], desc: '每級：獲得的經驗 +10%' },
  rest: { name: '護心甲', cost: [40, 80], desc: '每級：每關開始獲得 10 點護盾，持續 30 秒' },
  ward: { name: '還魂符', cost: [150], desc: '每趟旅途一次：致命傷保留 1 點體力' },
}
export const PERK_KEYS = Object.keys(SHOP)

// 職業解鎖：每次開新旅途從「已解鎖的職業」裡抽。起始職業人人都有，其餘用通關點數解鎖。
// 職業編號同 sim.js 的 JOBS：0 劍士、1 重錘衛、2 星術師、3 槍騎士、4 雙刃客、5 鳴鈴師、6 拳鬥士、7 御風使、8 機弩手、9 盾衛、10 煉金師、11 輪刃使
// 解鎖只擴大下一趟的隨機職業池；八個種族不用解鎖，一開始就都在種族池裡
export const START_JOBS = [0, 1]
const ALL_JOBS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
export const JOB_COST = Object.fromEntries(ALL_JOBS.filter((j) => !START_JOBS.includes(j)).map((j) => [j, 80]))

// 難度：通關難度 n 之後開放難度 n+1。每高一級敵人更耐打、打得更痛，通關點數也更多
export const MAX_DIFF = 5
export const diffScale = (d) => ({ hp: 1 + 0.25 * d, dmg: 1 + 0.2 * d, points: 1 + 0.5 * d })

// 通關獎勵：擊敗最後一位首領才發。全程沒有全員倒下過再加一筆。
export const CLEAR_POINTS = 100
export const FLAWLESS_BONUS = 20
// 逐關獎勵：每過一小關、每擊敗一名境主各發一筆；有打傷敵人的落敗也發一筆（原地等到全滅不發）
// 這些和上面的通關獎勵分開算，不增加通關次數，也不開放難度
export const STAGE_POINTS = 4
export const BOSS_POINTS = 10
export const DEFEAT_POINTS = 8

export const emptyProfile = () => ({ v: 1, points: 0, earned: 0, clears: 0, perks: cleanItems(null), jobs: [...START_JOBS], diff: 0, claimed: [], stages: {}, altar: emptyAltar(), story: emptyStory() })

function cleanItems(raw) {
  const out = {}
  for (const k of PERK_KEYS) {
    const n = Math.floor(Number(raw && raw[k]))
    out[k] = Number.isFinite(n) ? Math.max(0, Math.min(SHOP[k].cost.length, n)) : 0
  }
  return out
}
const cleanJobs = (raw) => ALL_JOBS.filter((j) => START_JOBS.includes(j) || (Array.isArray(raw) && raw.includes(j)))
const cleanDiff = (raw) => { const n = Math.floor(Number(raw)); return Number.isFinite(n) ? Math.max(0, Math.min(MAX_DIFF, n)) : 0 }
// 一位旅人帶進旅途的永久資料：物品等級、已解鎖的職業 jobs、已開放的最高難度 diff。
// 來路不明的值（存檔、連線訊息）在這裡整理成合法值：只留已知物品，等級夾在上限內，起始職業一定在
export function cleanPerks(raw) {
  return { ...cleanItems(raw), jobs: cleanJobs(raw && raw.jobs), diff: cleanDiff(raw && raw.diff), kit: cleanKit(raw && raw.kit), story: cleanStory(raw && raw.story) }
}
// 從存檔取出要帶進旅途的那一份
export const carry = (profile) => cleanPerks({ ...profile.perks, jobs: profile.jobs, diff: profile.diff, kit: kitOf(profile.altar || emptyAltar()), story: profile.story })
// 讀回存檔時用：壞掉或缺欄位的資料一律補成可用的樣子
export function cleanProfile(raw) {
  const p = emptyProfile()
  if (!raw || typeof raw !== 'object') return p
  const num = (x) => (Number.isFinite(Number(x)) ? Math.max(0, Math.floor(Number(x))) : 0)
  p.points = num(raw.points); p.earned = num(raw.earned); p.clears = num(raw.clears)
  p.perks = cleanItems(raw.perks); p.jobs = cleanJobs(raw.jobs); p.diff = cleanDiff(raw.diff)
  p.story = cleanStory(raw.story) // 主線劇情：看過的分鏡、達成的結局、走過幾趟
  p.altar = cleanAltar(raw.altar) // 燼之祭壇：收藏、保底、燼砂與配裝
  p.claimed = Array.isArray(raw.claimed) ? raw.claimed.filter((x) => typeof x === 'string').slice(-60) : []
  // 逐關獎勵的領取紀錄：旅途 ID → 已領到第幾次結算、累計幾點。舊存檔沒有這一欄，從零開始
  if (raw.stages && typeof raw.stages === 'object') for (const [id, t] of Object.entries(raw.stages).slice(-STAGE_KEEP)) {
    if (t && typeof t === 'object') p.stages[id] = { seq: num(t.seq), total: num(t.total) }
  }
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
// 解鎖職業
export function unlockJob(profile, job) {
  const cost = JOB_COST[job]
  if (cost == null) return { ok: false, why: '沒有這個職業' }
  if (profile.jobs.includes(job)) return { ok: false, why: '已經解鎖' }
  if (profile.points < cost) return { ok: false, why: '點數不足' }
  profile.points -= cost
  profile.jobs = cleanJobs([...profile.jobs, job])
  return { ok: true, price: cost }
}
// 領取通關點數。通關的難度若是目前開放的最高級，順便開放下一級。同一個旅途 ID 只能領一次（重新整理、重新連線、重複收到通關狀態都不會多領）
export function claim(profile, award) {
  if (!award || typeof award.id !== 'string' || !award.id || !(award.points > 0)) return 0
  if (profile.claimed.includes(award.id)) return 0
  profile.claimed.push(award.id)
  if (profile.claimed.length > 60) profile.claimed.splice(0, profile.claimed.length - 60)
  const pts = Math.floor(award.points)
  profile.points += pts; profile.earned += pts; profile.clears++
  profile.diff = Math.max(profile.diff, cleanDiff((award.difficulty | 0) + 1))
  return pts
}

// 領取逐關獎勵（過關、擊敗境主、有交戰的落敗）。tally 是模擬端給的這趟旅途累計：{ id 旅途 ID, seq 第幾次結算, total 累計點數 }。
// 以旅途 ID 加結算序號去重：同一個序號重複收到（每幀快照、重新整理、重新連線）不會多領；中間漏收幾次則用累計值一次補齊。
// 和 claim 分開：這裡不動通關次數與難度。回傳這次實際入帳的點數
const STAGE_KEEP = 20
export function claimStage(profile, tally) {
  if (!tally || typeof tally.id !== 'string' || !tally.id) return 0
  const seq = Math.floor(Number(tally.seq)), total = Math.floor(Number(tally.total))
  if (!(seq > 0) || !(total > 0)) return 0
  if (!profile.stages) profile.stages = {}
  const had = profile.stages[tally.id] || { seq: 0, total: 0 }
  if (seq <= had.seq || total <= had.total) return 0
  const gain = total - had.total
  delete profile.stages[tally.id] // 重新插入，讓最近的旅途排在最後
  profile.stages[tally.id] = { seq, total }
  const ids = Object.keys(profile.stages)
  for (const id of ids.slice(0, Math.max(0, ids.length - STAGE_KEEP))) delete profile.stages[id]
  profile.points += gain; profile.earned += gain
  return gain
}
