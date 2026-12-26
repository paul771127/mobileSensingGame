import { duration, lineCount } from './dialogue.js'
export { duration }
// 《最後的火種》主線規則：什麼時候播哪一段、火種三選一、分歧的影響、結局條件與已讀紀錄。
// 不依賴 DOM，也不 import script.js（那裡會讀 sim.js，會繞成循環）；分鏡 id 在這裡照同樣的順序列出，測試會比對兩邊一致。
// 演出只是畫面：這裡不生成敵人、不算傷害、不發點數。過關與通關的獎勵仍由 sim.js 原本那一次結算負責。
const { round, min, max } = Math
export const FAST_AFTER = 0.3 // 換句之後多久才接受快轉
export const SKIP_AFTER = 0.6 // 開演多久之後才接受略過（避免連按攻擊時一閃就跳過）
const PHASES = ['enter', 'elite', 'boss', 'half', 'clear']
export const IDS = ['wake', 'altar', 'return', ...[1, 2, 3, 4, 5, 6, 7, 8].flatMap((n) => PHASES.map((p) => `${n}-${p}`)), 'purify', 'absorb', 'leave', 'rekindle', 'king', 'release', 'last']
export const ENDINGS = ['rekindle', 'king', 'release', 'last']
export const ENDING_NAME = { rekindle: '重新點燃', king: '蝕日之王', release: '熄滅輪迴', last: '最後的燈' }
// 每擊敗一位首領，全隊決定這一境的火種怎麼處置（多人時投票）。效果只在這趟旅途內。
export const HEAL = 0.35, POWER = 2, BOSS_HP = 0.08, VIGOR = 12
export const FLAMES = {
  purify: { name: '淨化', desc: `讓火裡的名字回家。全隊回復 ${HEAL * 100}% 體力` },
  absorb: { name: '吸收', desc: `把力量收為己用。全隊傷害 +${POWER * 5}%，但之後每位首領的血量 +${BOSS_HP * 100}%` },
  leave: { name: '留下', desc: `留給之後循光而來的人。全隊體力上限 +${VIGOR}` },
}
export const FLAME_KEYS = Object.keys(FLAMES)
const TIE = ['purify', 'leave', 'absorb'] // 票數相同時的先後

// ---------- 已讀紀錄（存在存檔的 story，並放進 perks 帶進旅途） ----------
export const emptyStory = () => ({ seen: [], endings: [], runs: 0, last: '' })
export function cleanStory(raw) {
  const s = emptyStory()
  if (!raw || typeof raw !== 'object') return s
  const list = (a, ok) => [...new Set(Array.isArray(a) ? a.filter((x) => ok.includes(x)) : [])]
  s.seen = list(raw.seen, IDS); s.endings = list(raw.endings, ENDINGS)
  s.runs = Number.isFinite(Number(raw.runs)) ? max(0, Math.floor(Number(raw.runs))) : 0
  s.last = typeof raw.last === 'string' ? raw.last.slice(0, 80) : ''
  return s
}
// 記下看過的分鏡；回傳有沒有新東西（呼叫端據此存檔）
export function mark(record, id) {
  if (!IDS.includes(id) || record.seen.includes(id)) return false
  record.seen.push(id)
  return true
}
// 一趟旅途結束（落敗或通關）：旅途數加一，通關再記下結局。以旅途 ID 去重，重複收到同一個結算畫面不會多算
export function finish(record, journeyId, ending) {
  if (!journeyId || record.last === journeyId) return false
  record.last = journeyId; record.runs++
  if (ENDINGS.includes(ending) && !record.endings.includes(ending)) record.endings.push(ending)
  return true
}
// 結局。隱藏結局「最後的燈」：整趟沒有吸收過、淨化與留下各至少三次，而且隊上有人看過任何一個結局（知道輪迴的人才走得出去）。
// 其餘看哪一種選得最多：淨化→重新點燃、留下→熄滅輪迴、吸收→蝕日之王；同數時依這個順序。
export function ending(flames, veteran) {
  if (veteran && !flames.absorb && flames.purify >= 3 && flames.leave >= 3) return 'last'
  const top = max(flames.purify, flames.leave, flames.absorb)
  return flames.purify === top ? 'rekindle' : flames.leave === top ? 'release' : 'king'
}

// ---------- 模擬端 ----------
const on = (S) => !!S.opts.story
const records = (S) => [...S.players.values()].map((p) => p.perks.story)
export function reset(S) { S.story = null; S.flames = { purify: 0, absorb: 0, leave: 0 }; S.ending = null }
// 播一串分鏡，播完呼叫 then。已經所有人都看過的不播（force：火種結果與結局一定播）。
// 沒開劇情或沒有要播的就直接 then()。
export function cut(S, ids, then, force = false) {
  const queue = on(S) ? ids.filter((id) => force || records(S).some((r) => !r.seen.includes(id))) : []
  if (!queue.length) return then()
  S.story = { queue, then, id: null, t: 0, skip: new Set(), fast: new Set(), lineAt: 0 }
  S.phase = 'story'; S.pt = 0
  next(S)
}
function next(S) {
  const s = S.story
  if (!s.queue.length) { S.story = null; return s.then() }
  s.id = s.queue.shift(); s.t = 0; s.skip = new Set(); s.fast = new Set(); s.lineAt = 0
  for (const p of S.players.values()) { p.seenA = p.input.a; p.seenD = p.input.d; mark(p.perks.story, s.id) }
  S.emit({ k: 'story', id: s.id })
}
// 劇情階段的每一格：時間到，或在場每個人都按了略過，就換下一段
export function update(S, dt) {
  const s = S.story
  if (!s) { S.phase = 'clear'; S.pt = 0; return }
  s.t += dt
  // 攻擊鍵＝快轉到下一句，閃身鍵＝略過整段；太早的連按直接吃掉
  for (const p of S.players.values()) {
    if (p.input.a !== p.seenA) { p.seenA = p.input.a; if (s.t - s.lineAt >= FAST_AFTER) s.fast.add(p.id) }
    if (p.input.d !== p.seenD) { p.seenD = p.input.d; if (s.t >= SKIP_AFTER) s.skip.add(p.id) }
  }
  for (const set of [s.skip, s.fast]) for (const id of set) if (!S.players.has(id)) set.delete(id)
  if (S.players.size && s.fast.size >= S.players.size) { // 在場每個人都按了快轉：直接跳到下一句（最後一句就結束這一幕）
    const span = duration(s.id) / lineCount(s.id)
    s.t = (Math.floor(s.t / span + 1e-6) + 1) * span; s.lineAt = s.t; s.fast = new Set()
  }
  if (s.t >= duration(s.id) || (S.players.size && s.skip.size >= S.players.size)) next(S)
}
export function fast(S, id) {
  if (S.phase !== 'story' || !S.story || S.paused || !S.players.has(id) || S.story.t - S.story.lineAt < FAST_AFTER) return false
  S.story.fast.add(id)
  return true
}
export function skip(S, id) {
  if (S.phase !== 'story' || !S.story || S.paused || !S.players.has(id) || S.story.t < SKIP_AFTER) return false
  S.story.skip.add(id)
  return true
}
// 進場：第一境開頭的初醒與無名旅人、每境第一關、首領登場
export function entering(S) {
  const n = S.realmIndex + 1, st = S.realm.stages[S.stage], ids = []
  if (S.stage === 0) {
    if (n === 1) { ids.push('wake'); if (records(S).some((r) => r.runs > 0)) ids.push('return') }
    ids.push(`${n}-enter`)
  }
  if (st.boss) ids.push(`${n}-boss`)
  return ids
}
// 過關之後。done()：照原本的流程進入過關或通關階段（獎勵在呼叫這裡之前已經結算過一次，這裡不再碰）
export function cleared(S, st, realmDone, last, done) {
  if (!on(S)) return done()
  const n = S.realmIndex + 1
  if (!realmDone) return st.elite ? cut(S, [`${n}-elite`], done) : done()
  cut(S, [`${n}-clear`], () => {
    // 火種三選一：沿用選強化的畫面與倒數，每人一票
    for (const p of S.players.values()) {
      p.flame = null; p.navSeen = 0; p.seenA = p.input.a; p.seenD = p.input.d
      p.pick = { kind: 'flame', title: `${S.realm.name}的火種`, story: '全隊決定這枚火種的去向（多人時票數最多的為準）', cur: 0, opts: FLAME_KEYS.map((key) => ({ key, ...FLAMES[key] })) }
    }
    S.flameDone = () => (last ? cut(S, [S.ending = ending(S.flames, records(S).some((r) => r.endings.length > 0))], done, true) : done())
    S.phase = 'levelup'; S.pt = 0; S.afterPick = 'flame'
    S.emit({ k: 'levelup', flame: true })
  })
}
// 一位旅人投票
export function vote(S, p, o) {
  if (!FLAMES[o.key]) return false
  p.flame = o.key; p.pick = null
  S.emit({ k: 'picked', id: p.id, key: o.key, name: o.name })
  return true
}
// 所有人都投了：計票、套用效果、播這個選擇的分鏡，然後接回原本的流程
export function resolve(S) {
  const count = { purify: 0, absorb: 0, leave: 0 }
  for (const p of S.players.values()) if (p.flame) count[p.flame]++
  const top = max(...Object.values(count)), key = TIE.find((k) => count[k] === top)
  S.flames[key]++
  for (const p of S.players.values()) {
    p.flame = null
    if (key === 'purify' && p.hp > 0) p.hp = min(p.maxHp, p.hp + round(p.maxHp * HEAL))
    if (key === 'absorb') p.power = (p.power || 0) + POWER
    if (key === 'leave') { p.maxHp += VIGOR; if (p.hp > 0) p.hp += VIGOR }
  }
  S.emit({ k: 'flame', key, name: FLAMES[key].name, realm: S.realmIndex })
  const done = S.flameDone; S.flameDone = null
  cut(S, [key], done, true)
}
// 首領第一次跌破半血：只送一句短字幕，不暫停戰鬥
export function half(S, e) {
  if (!on(S) || e.storyHalf || !e.def.boss || e.def.shade || e.hp <= 0 || e.hp > e.maxHp / 2) return
  e.storyHalf = true
  const id = `${S.realmIndex + 1}-half`
  for (const p of S.players.values()) mark(p.perks.story, id)
  S.emit({ k: 'story', id, brief: true })
}
// 吸收過的火種讓之後的首領更耐打
export const bossHealth = (S, def) => (def.boss && S.flames ? 1 + BOSS_HP * S.flames.absorb : 1)
export const snap = (S) => (S.story ? { id: S.story.id, t: round(S.story.t * 100) / 100, dur: duration(S.story.id), skip: [...S.story.skip], fast: [...S.story.fast] } : null)
