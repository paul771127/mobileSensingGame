// 《燼之旅》燼之祭壇：120 招傳承技能的實戰規則。不依賴 DOM，瀏覽器、伺服器與 Node 測試共用。
// sim.js 在固定的幾個時機呼叫這裡（出招、命中、受傷、閃身、擊倒……），這裡只透過模擬端既有的
// hurtEnemy、movePlayer、fireField 等入口改動戰況，傷害一樣受掩體、強化與難度影響。
// 各級數值取自 skills.js 的 n（由 altar.json 的說明文字產生），這裡不另外抄一份。
// 百分比以 UNIT 為 100%。說明文字裡較細的機制（穿彈、分攤、失去追蹤等）以現有判定近似，對照表見 docs/ember-altar.md。
import { SKILLS } from './skills.js'
import { scores, timing } from './score.js'

const { PI, sin, cos, atan2, hypot, min, max, abs, round } = Math
const TAU = PI * 2
export const UNIT = 28 // 說明裡的 100% 傷害
export const CAST_LOCK = 0.6 // 主動招起手最長定身秒數
const wrap = (a) => { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI }
const r3 = (v) => round(v * 1000) / 1000
const OWN_SHOTS = new Set(['bolt', 'arrow', 'flask', 'glaive'])
let env = null // sim.js 啟動時交給這裡的工具：{ JOB, resolve, MAIN }
export const bind = (tools) => { env = tools }

// ---------- 配裝 ----------
// kit：旅人從存檔帶進旅途的祭壇資料 { own: { 技能編號: 等級 }, slot: { '種族-職業': 技能編號 } }
// 每個種族與職業組合只裝一招；沒有指定的組合用該職業品質最高、等級最高的一招。
export function cleanKit(raw) {
  const own = {}, slot = {}
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw.own || {})) {
      const id = Number(k), lv = Math.floor(Number(v))
      if (SKILLS[id] && String(id) === k && lv >= 1) own[id] = min(5, lv)
    }
    for (const [k, v] of Object.entries(raw.slot || {})) {
      const [r, j] = k.split('-').map(Number), id = Number(v)
      if (r >= 0 && r < 8 && j >= 0 && j < 12 && `${r}-${j}` === k && SKILLS[id]?.job === j && own[id]) slot[k] = id
    }
  }
  return { own, slot }
}
export function pick(kit, race, job) {
  if (!kit) return null
  let id = kit.slot[`${race}-${job}`]
  if (id == null) {
    const mine = Object.keys(kit.own).map(Number).filter((i) => SKILLS[i].job === job)
    if (!mine.length) return null
    id = mine.sort((a, b) => SKILLS[b].tier - SKILLS[a].tier || kit.own[b] - kit.own[a] || a - b)[0]
  }
  return { id, lv: kit.own[id] }
}
// 抽完種族與職業、重連或換關時呼叫
export function equip(S, p) {
  const got = p.race >= 0 && p.job >= 0 ? pick(p.perks?.kit, p.race, p.job) : null
  p.lg = got ? { id: got.id, lv: got.lv, ready: 0, m: {}, sw: [] } : null
}
export function rest(S, p) { // 每小關開始：清掉上一關留下的狀態，冷卻歸零
  if (p.lg) { p.lg.ready = 0; p.lg.m = {}; p.lg.sw = [] }
  p.noAtk = 0; p.noShield = 0; p.lgT = 0; p.lgDrum = null; p.lgPace = null
  p.seenS = p.input.s || 0; p.bufS = 0
}
export function clear(S) { S.lgQ = []; S.lgWards = []; S.lgDepth = 0 }

// ---------- 工具 ----------
const mob = (e) => !e.def.boss && !e.def.elite && !e.def.still
const live = (e) => e.hp > 0 && e.state !== 'spawn' && !e.def.prop
const foes = (S) => S.enemies.filter(live)
const dist = (a, b) => hypot(a.x - b.x, a.z - b.z)
const near = (S, x, z, r) => foes(S).filter((e) => hypot(e.x - x, e.z - z) <= r + e.def.r && !S.shielded(x, z, e))
const sorted = (list, x, z) => list.sort((a, b) => hypot(a.x - x, a.z - z) - hypot(b.x - x, b.z - z))
const nearest = (S, x, z, r = 99, skip) => sorted(near(S, x, z, r).filter((e) => e !== skip), x, z)[0]
function line(S, x, z, yaw, len, w) {
  const fx = sin(yaw), fz = cos(yaw)
  return sorted(foes(S).filter((e) => {
    const dx = e.x - x, dz = e.z - z, f = dx * fx + dz * fz, s = dx * fz - dz * fx
    return f >= -e.def.r && f <= len + e.def.r && abs(s) <= w / 2 + e.def.r && !S.shielded(x, z, e)
  }), x, z)
}
const cone = (S, x, z, yaw, r, half) => near(S, x, z, r).filter((e) => abs(wrap(atan2(e.x - x, e.z - z) - yaw)) <= half)
function hit(S, p, e, pct, o = {}) {
  if (!e || e.hp <= 0 || p.state === 'down') return false
  S.lgDepth++
  try { return S.hurtEnemy(e, pct * UNIT / 100, p, { quiet: true, kb: o.kb ?? 1, stag: o.stag ?? 0, fromX: o.x, fromZ: o.z }) } finally { S.lgDepth-- }
}
function blast(S, p, x, z, r, pct, o = {}) {
  const list = near(S, x, z, r)
  for (const e of list) hit(S, p, e, pct, { kb: 2, x, z, ...o })
  S.emit({ k: 'pulse', id: p.id, x: r3(x), z: r3(z), r })
  return list
}
const later = (S, sec, fn) => { S.lgQ.push({ at: S.time + sec, fn }) }
const every = (S, dur, period, fn) => { for (let t = period; t <= dur + 1e-6; t += period) later(S, t, fn) }
function shield(S, p, amt) {
  if (p.state === 'down' || p.noShield > S.time) return
  p.shield = min(p.maxHp, p.shield + amt); p.shieldT = max(p.shieldT, 10)
  S.emit({ k: 'buff', id: p.id, what: 'shield', x: r3(p.x), z: r3(p.z) })
}
const slow = (S, e, pct, sec) => { if (mob(e)) e.lgSlow = { f: 1 - pct / 100, until: S.time + sec } }
const stun = (e, sec) => { if (mob(e)) e.stag = max(e.stag || 0, sec) }
const vuln = (S, e, pct, sec) => { e.lgVuln = { m: 1 + pct / 100, until: S.time + sec } }
function tug(e, x, z, str) { // 正值拉向 (x, z)，負值推開
  if (!mob(e)) return
  const d = hypot(x - e.x, z - e.z) || 1
  e.kx += ((x - e.x) / d) * str; e.kz += ((z - e.z) / d) * str
}
const burning = (S, e) => e.lgBurn > S.time || (e.burn && Object.values(e.burn).some((t) => S.time - t < 1))
function burn(S, p, e, pct, sec) {
  e.lgBurn = S.time + sec
  every(S, sec, 1, () => hit(S, p, e, pct, { kb: 0 }))
}
const enemyShots = (S) => S.shots.filter((s) => !OWN_SHOTS.has(s.kind) && s.life > 0)
function eat(S, list, cap = 99) { // 清掉敵彈，回傳清掉幾顆
  let n = 0
  for (const s of list) { if (n >= cap) break; s.life = -1; n++; S.emit({ k: 'block', x: r3(s.x), z: r3(s.z) }) }
  return n
}
const shotsNear = (S, x, z, r) => enemyShots(S).filter((s) => hypot(s.x - x, s.z - z) <= r)
const mates = (S, p, r) => S.alive().filter((q) => q !== p && dist(q, p) <= r)
const glide = (S, p, dx, dz) => S.movePlayer(p, dx, dz)
function put(e, x, z) { e.x = x; e.z = z; e.kx = e.kz = 0; env.resolve(e, e.def.r) }
const ahead = (c, d, side = 0) => ({ x: c.x + sin(c.yaw) * d + cos(c.yaw) * side, z: c.z + cos(c.yaw) * d - sin(c.yaw) * side })
const ward = (S, x, z, r, sec, pct, ground = false) => { S.lgWards.push({ x, z, r, until: S.time + sec, m: 1 - pct / 100, ground }) }
const lock = (S, p, sec) => { p.state = 'legacy'; p.lgT = sec; p.atkT = -1 }
const noAtk = (S, p, sec) => { p.noAtk = S.time + sec }

// ---------- 主動招：在接觸時刻結算。c = { S, p, n 各級數字, m 記憶, x, z, yaw 起手時的位置與面向 } ----------
// now：起手當下就要生效的部分（架勢、代價）
const A = {
  // 劍士
  0: (c) => later(c.S, c.n[0], () => blast(c.S, c.p, c.x, c.z, 2.4, c.n[1])),
  2: (c) => later(c.S, c.n[0], () => { const L = line(c.S, c.x, c.z, c.yaw, 7, 0.9); for (const e of L) hit(c.S, c.p, e, L.length === 1 ? c.n[1] : c.n[2]) }),
  4: (c) => later(c.S, c.n[0], () => {
    const { S, p } = c
    if (p.state === 'down') return
    const d = hypot(c.x - p.x, c.z - p.z)
    for (const e of line(S, p.x, p.z, atan2(c.x - p.x, c.z - p.z), d, 1.2)) hit(S, p, e, c.n[1])
    for (const e of near(S, c.x, c.z, 1.2)) hit(S, p, e, c.n[1])
    p.x = c.x; p.z = c.z; env.resolve(p, env.PLAYER_R)
    S.emit({ k: 'pulse', id: p.id, x: r3(p.x), z: r3(p.z), r: 1.2 })
  }),
  6: (c) => { for (const e of cone(c.S, c.x, c.z, c.yaw, 2.2, 0.8)) { if (mob(e)) { stun(e, c.n[0]); hit(c.S, c.p, e, 40, { kb: 0 }) } else hit(c.S, c.p, e, c.n[1]) } },
  7: { now: (c) => { c.m.parry = { until: c.S.time + c.n[0] + 0.25, pct: c.n[1] } } },
  8: (c) => {
    const { S, p } = c, bonus = min(c.n[2], p.shield * c.n[1])
    p.shield = 0; p.noShield = S.time + c.n[3]
    for (const e of cone(S, c.x, c.z, c.yaw, 2.6, 1)) hit(S, p, e, c.n[0] + bonus, { kb: 4, stag: 0.3 })
  },
  // 重錘衛
  10: (c) => {
    const t = ahead(c, c.n[0])
    for (const e of near(c.S, t.x, t.z, c.n[1])) tug(e, t.x, t.z, 7)
    later(c.S, c.n[2], () => blast(c.S, c.p, t.x, t.z, c.n[1], c.n[3]))
  },
  12: (c) => {
    const t = ahead(c, 1.6), L = near(c.S, t.x, t.z, 1.1)
    if (!L.length) { c.p.state = 'hurt'; c.p.hurtT = c.n[2]; return }
    for (const e of L) hit(c.S, c.p, e, c.n[1], { kb: 5, stag: 0.5 })
    c.S.emit({ k: 'pulse', id: c.p.id, x: r3(t.x), z: r3(t.z), r: 1.1 })
  },
  14: (c) => { for (const e of cone(c.S, c.x, c.z, c.yaw, 3, 0.9)) { if (burning(c.S, e)) hit(c.S, c.p, e, c.n[1]); hit(c.S, c.p, e, 40); burn(c.S, c.p, e, 15, c.n[0]) } },
  16: (c) => { const t = ahead(c, 1.2); every(c.S, c.n[0], 0.1, () => eat(c.S, shotsNear(c.S, t.x, t.z, 1.3))) },
  17: (c) => { for (const q of [c.p, ...mates(c.S, c.p, 4)]) { q.lgDrum = { pct: c.n[0], by: c.p.id }; c.S.emit({ k: 'buff', id: q.id, what: 'haste' }) } },
  18: {
    now: (c) => { c.m.frail = { until: c.S.time + 0.9, m: 1 + c.n[2] / 100 } },
    hit: (c) => {
      const { S, p } = c, b = ahead(c, -1.5)
      let thrown = false
      for (const e of cone(S, c.x, c.z, c.yaw, 2.4, 0.9)) { if (mob(e)) { put(e, b.x, b.z); stun(e, 0.5); thrown = true } else hit(S, p, e, c.n[1], { kb: 0 }) }
      if (thrown) blast(S, p, b.x, b.z, 1.8, c.n[0])
    },
  },
  // 星術師
  20: (c) => {
    const t = ahead(c, 4), L = near(c.S, t.x, t.z, 3.2)
    for (let i = 0; i < c.n[0] && L.length; i++) later(c.S, i * 0.12, () => hit(c.S, c.p, L[i % L.length], c.n[1]))
  },
  22: (c) => {
    const e = line(c.S, c.x, c.z, c.yaw, 12, 0.6)[0]
    if (!e) return
    const d = hypot(e.x - c.x, e.z - c.z)
    hit(c.S, c.p, e, d < c.n[3] ? c.n[4] : min(c.n[2], 100 + d * c.n[1]), { kb: 4, stag: 0.3 })
  },
  24: (c) => { const t = ahead(c, 3); c.m.mist = { until: c.S.time + c.n[0], x: t.x, z: t.z, pct: c.n[1], next: 0 } },
  26: (c) => {
    const { S, p } = c
    const side = near(S, c.x + cos(c.yaw), c.z - sin(c.yaw), 1.2).length ? -1 : 1
    glide(S, p, cos(c.yaw) * c.n[0] * side, -sin(c.yaw) * c.n[0] * side)
    every(S, c.n[1], 0.2, () => { for (const e of near(S, c.x, c.z, 4)) tug(e, c.x, c.z, 2.5) })
  },
  27: (c) => {
    let left = c.n[1]
    every(c.S, c.n[0], 0.1, () => {
      const t = ahead({ ...c, x: c.p.x, z: c.p.z, yaw: c.p.yaw }, 1.2), got = eat(c.S, shotsNear(c.S, t.x, t.z, 1.6), left)
      left -= got
      for (let i = 0; i < got; i++) hit(c.S, c.p, nearest(c.S, c.p.x, c.p.z, 9), c.n[2])
    })
  },
  28: (c) => { for (const e of blast(c.S, c.p, c.x, c.z, 3.5, c.n[0], { kb: 4 })) stun(e, c.n[1]); noAtk(c.S, c.p, c.n[2]) },
  // 槍騎士
  30: (c) => { line(c.S, c.x, c.z, c.yaw, 9, 0.8).forEach((e, i) => hit(c.S, c.p, e, c.n[2] * (1 + min(i, c.n[1]) * c.n[0] / 100), { kb: 2 })) },
  32: (c) => { const t = ahead(c, 2.2); for (const e of near(c.S, c.x, c.z, 2.6)) { tug(e, t.x, t.z, 6); slow(c.S, e, c.n[0], c.n[1]); hit(c.S, c.p, e, 40, { kb: 0 }) } },
  34: (c) => { c.m.fort = { until: c.S.time + c.n[0], x: c.x, z: c.z, pct: c.n[1], next: 0 }; c.p.lgPace = { until: c.S.time + c.n[0], f: 1 - c.n[2] / 100 } },
  36: (c) => {
    const { S, p } = c, q = sorted(mates(S, p, 12), p.x, p.z)[0]
    const t = q ? { x: q.x, z: q.z } : ahead(c, 4), d = max(0, hypot(t.x - c.x, t.z - c.z) - (q ? 0.7 : 0)), yaw = atan2(t.x - c.x, t.z - c.z)
    for (const e of line(S, c.x, c.z, yaw, d, 1.1)) hit(S, p, e, c.n[0], { kb: 3 })
    p.yaw = yaw; glide(S, p, sin(yaw) * d, cos(yaw) * d); shield(S, p, c.n[1])
  },
  37: { now: (c) => { c.m.brace = { until: c.S.time + c.n[0] + 0.2, pct: c.n[1], seen: new Set() } } },
  38: (c) => {
    const { S, p } = c
    for (const e of line(S, c.x, c.z, c.yaw, c.n[0], 1.1)) hit(S, p, e, c.n[1], { kb: 3 })
    glide(S, p, sin(c.yaw) * c.n[0], cos(c.yaw) * c.n[0]); lock(S, p, c.n[2])
    later(S, 0.2, () => blast(S, p, p.x, p.z, 2, c.n[1]))
  },
  // 雙刃客
  40: (c) => { const e = nearest(c.S, c.x, c.z, 3); if (e) e.lgSew = { until: c.S.time + c.n[0], left: c.n[2], pct: c.n[1], by: c.p.id, next: 0 } },
  42: (c) => every(c.S, c.n[0], 0.5, () => { if (c.p.state !== 'down') blast(c.S, c.p, c.p.x, c.p.z, 2.2, c.n[1] / 2, { kb: 0 }) }),
  44: (c) => {
    const t = ahead(c, 3.5)
    for (const e of line(c.S, c.x, c.z, c.yaw, 5, 1)) hit(c.S, c.p, e, 50)
    later(c.S, 0.35, () => { for (const e of line(c.S, c.x, c.z, c.yaw, 5, 1)) hit(c.S, c.p, e, 50); blast(c.S, c.p, t.x, t.z, 1.4, c.n[0]) })
  },
  46: (c) => {
    const { S, p } = c, e = nearest(S, c.x, c.z, 2.5)
    if (!e) return
    const a = atan2(e.x - p.x, e.z - p.z), d = e.def.r + 0.6
    p.x = e.x + sin(a) * d; p.z = e.z + cos(a) * d; env.resolve(p, env.PLAYER_R); p.yaw = a + PI
    hit(S, p, e, 40, { kb: 0 }); burn(S, p, e, c.n[0], c.n[1])
  },
  47: (c) => { for (const e of near(c.S, c.x, c.z, 3)) slow(c.S, e, 80, c.n[0]); c.p.haste = max(c.p.haste, c.n[0]); c.S.emit({ k: 'buff', id: c.p.id, what: 'haste' }) },
  48: {
    now: (c) => { c.p.hp = max(1, c.p.hp - round(c.p.hp * c.n[1] / 100)) },
    hit: (c) => { for (let i = 0; i < 6; i++) later(c.S, i * 0.12, () => { for (const e of cone(c.S, c.p.x, c.p.z, c.p.yaw, 2.2, 1)) hit(c.S, c.p, e, c.n[0], { kb: 0.5 }) }) },
  },
  // 鳴鈴師
  50: (c) => {
    const { S, p } = c, q = sorted(mates(S, p, 8), p.x, p.z)[0]
    shield(S, p, c.n[1])
    if (q) shield(S, q, c.n[1]); else later(S, c.n[2], () => shield(S, p, c.n[1]))
  },
  52: (c) => {
    const seen = new Map()
    for (let i = 0; i < 3; i++) later(c.S, i * 0.5, () => {
      for (const e of blast(c.S, c.p, c.x, c.z, 3, c.n[0], { kb: 1 })) seen.set(e, (seen.get(e) || 0) + 1)
      if (i === 2) for (const [e, k] of seen) if (k === 3) hit(c.S, c.p, e, c.n[1])
    })
  },
  54: (c) => {
    const t = ahead(c, 3)
    every(c.S, c.n[0], 0.2, () => { for (const e of near(c.S, t.x, t.z, 4.5)) tug(e, t.x, t.z, 2.5) })
    later(c.S, c.n[0], () => blast(c.S, c.p, t.x, t.z, 2.5, c.n[1]))
  },
  56: (c) => { eat(c.S, shotsNear(c.S, c.x, c.z, c.n[0] + 0.5)); c.S.emit({ k: 'pulse', id: c.p.id, x: r3(c.x), z: r3(c.z), r: c.n[0] + 0.5 }) },
  57: (c) => later(c.S, 0.4, () => { for (const q of [c.p, ...mates(c.S, c.p, 5)]) q.lgDrum = { pct: c.n[0], by: c.p.id } }),
  58: (c) => {
    for (const e of foes(c.S)) { const low = e.hp < e.maxHp * c.n[1] / 100; hit(c.S, c.p, e, c.n[0], { kb: 0 }); if (low) hit(c.S, c.p, e, c.n[2], { kb: 0 }) }
    noAtk(c.S, c.p, c.n[3]); c.p.ultReady = max(c.p.ultReady || 0, c.S.time + c.n[3])
  },
  // 拳鬥士
  60: (c) => {
    const e = cone(c.S, c.x, c.z, c.yaw, 2, 1)[0]
    if (!e) return
    if (!mob(e)) return hit(c.S, c.p, e, c.n[1])
    tug(e, c.x, c.z, -14); stun(e, 0.5)
    later(c.S, 0.35, () => blast(c.S, c.p, e.x, e.z, 1.8, c.n[0]))
  },
  62: (c) => { const e = cone(c.S, c.x, c.z, c.yaw, c.n[2], 1.1)[0]; if (e) later(c.S, c.n[0], () => hit(c.S, c.p, e, c.n[1], { kb: 4, stag: 0.4 })) },
  64: (c) => { line(c.S, c.x, c.z, c.yaw, 6, 1).forEach((e, i) => hit(c.S, c.p, e, i ? c.n[1] : c.n[0], { kb: 2 })) },
  66: { now: (c) => { c.m.root = { until: c.S.time + c.n[0] + 0.3, amt: c.n[1], left: c.n[2] } } },
  67: (c) => {
    const { S, p } = c, L = cone(S, c.x, c.z, c.yaw, 7, 0.7), e = L[L.length - 1]
    if (!e) return
    if (mob(e)) { const t = ahead(c, 0.9); put(e, t.x, t.z) } else {
      const a = atan2(e.x - p.x, e.z - p.z), d = max(0, dist(e, p) - e.def.r - 0.6)
      glide(S, p, sin(a) * d, cos(a) * d)
    }
    hit(S, p, e, c.n[0], { kb: 0, stag: 0.3 })
  },
  68: (c) => { c.m.gates = { until: c.S.time + c.n[0], pct: c.n[1] / 2, next: 0 }; c.m.frail = { until: c.S.time + c.n[0], m: 1 + c.n[2] / 100 } },
  // 御風使
  70: (c) => every(c.S, c.n[0], 0.5, () => { if (c.p.state !== 'down') for (const e of blast(c.S, c.p, c.p.x, c.p.z, 2.6, c.n[1] / 2, { kb: 0 })) tug(e, c.p.x, c.p.z, -5) }),
  72: (c) => {
    const fx = sin(c.yaw), fz = cos(c.yaw)
    const k = eat(c.S, enemyShots(c.S).filter((s) => { const f = (s.x - c.x) * fx + (s.z - c.z) * fz, d = abs((s.x - c.x) * fz - (s.z - c.z) * fx); return f > 0 && f < c.n[0] && d < 0.8 }))
    for (const e of line(c.S, c.x, c.z, c.yaw, c.n[0], 1)) hit(c.S, c.p, e, min(c.n[1], c.n[2] + 20 * k), { kb: 3 })
  },
  74: (c) => later(c.S, c.n[0], () => {
    for (const e of near(c.S, c.x, c.z, 3.2)) { tug(e, c.x, c.z, 6); hit(c.S, c.p, e, 50, { kb: 0 }) }
    later(c.S, 0.25, () => blast(c.S, c.p, c.x, c.z, 1.4, c.n[1], { kb: 0 }))
  }),
  76: (c) => every(c.S, c.n[1], 0.2, () => {
    const fx = sin(c.yaw), fz = cos(c.yaw)
    for (const q of c.S.alive()) { const f = (q.x - c.x) * fx + (q.z - c.z) * fz, d = abs((q.x - c.x) * fz - (q.z - c.z) * fx); if (f > -0.5 && f < c.n[0] && d < 0.9) q.haste = max(q.haste, 0.35) }
  }),
  77: (c) => {
    const k = eat(c.S, enemyShots(c.S).filter((s) => hypot(s.x - c.x, s.z - c.z) < 3.5 && abs(wrap(atan2(s.x - c.x, s.z - c.z) - c.yaw)) < 1), c.n[2])
    const e = cone(c.S, c.x, c.z, c.yaw, 9, 0.6)[0] || nearest(c.S, c.x, c.z, 9)
    if (e) blast(c.S, c.p, e.x, e.z, 1.2, c.n[0] + c.n[1] * k)
  },
  78: (c) => {
    const t = ahead(c, 2), { S, p } = c
    every(S, c.n[0], 0.25, () => {
      const e = nearest(S, t.x, t.z, 12)
      if (e) { const d = dist(e, t) || 1, s = min(d, 0.75); t.x += ((e.x - t.x) / d) * s; t.z += ((e.z - t.z) / d) * s }
      for (const f of near(S, t.x, t.z, 1.6)) hit(S, p, f, c.n[1] / 4, { kb: 0, x: t.x, z: t.z })
      S.emit({ k: 'pulse', id: p.id, x: r3(t.x), z: r3(t.z), r: 1.6 })
      const d = dist(p, t)
      if (p.state !== 'down' && d > 0.3) glide(S, p, ((t.x - p.x) / d) * c.n[2] * 0.25, ((t.z - p.z) / d) * c.n[2] * 0.25)
    })
  },
  // 機弩手
  80: (c) => { for (const e of line(c.S, c.x, c.z, c.yaw, 10, 0.7)) { stun(e, c.n[0]); hit(c.S, c.p, e, mob(e) ? 40 : 40 + c.n[1], { kb: 0 }) } },
  82: (c) => {
    const pts = [-0.5, -0.25, 0, 0.25, 0.5].map((a) => ({ x: c.x + sin(c.yaw + a) * 3.5, z: c.z + cos(c.yaw + a) * 3.5 })), count = new Map()
    later(c.S, 0.6, () => { for (const t of pts) { for (const e of near(c.S, t.x, t.z, 1.3)) { const k = count.get(e) || 0; if (k < c.n[1]) { count.set(e, k + 1); hit(c.S, c.p, e, c.n[0], { x: t.x, z: t.z }) } } c.S.emit({ k: 'burst', x: r3(t.x), z: r3(t.z), r: 1.3 }) } })
  },
  84: (c) => {
    const t = ahead(c, 2.5), seen = new Set()
    const sweep = () => { for (const e of line(c.S, t.x - cos(c.yaw) * 4, t.z + sin(c.yaw) * 4, c.yaw + PI / 2, 8, 1.6)) if (!seen.has(e)) { seen.add(e); hit(c.S, c.p, e, c.n[0]); burn(c.S, c.p, e, c.n[1], c.n[2]) } }
    sweep(); every(c.S, 2, 0.25, sweep)
  },
  86: (c) => {
    let armed = true
    every(c.S, 8, 0.15, () => { const e = armed && near(c.S, c.x, c.z, 0.9)[0]; if (e) { armed = false; hit(c.S, c.p, e, c.n[0], { kb: 0 }); stun(e, c.n[1]) } })
  },
  87: (c) => { glide(c.S, c.p, -sin(c.yaw) * c.n[0], -cos(c.yaw) * c.n[0]); every(c.S, c.n[1], 0.1, () => eat(c.S, shotsNear(c.S, c.x, c.z, 2))) },
  88: (c) => {
    for (let i = 0; i < c.n[1]; i++) later(c.S, i * c.n[0] / c.n[1], () => hit(c.S, c.p, line(c.S, c.p.x, c.p.z, c.yaw, 9, 0.5)[0], c.n[2], { kb: 0.5 }))
    noAtk(c.S, c.p, c.n[0] + c.n[3])
  },
  // 盾衛
  90: { now: (c) => { c.m.mirror = { until: c.S.time + c.n[0] + 0.2, pct: c.n[1] * 0.4 } } },
  92: (c) => { c.m.wall = { until: c.S.time + c.n[0] }; c.p.lgPace = { until: c.S.time + c.n[0], f: 1 - c.n[1] / 100 } },
  94: (c) => {
    const t = ahead(c, 2.5)
    every(c.S, c.n[0], 0.2, () => { for (const e of near(c.S, t.x, t.z, 3.5)) tug(e, t.x, t.z, 2.5) })
    later(c.S, c.n[0], () => blast(c.S, c.p, t.x, t.z, 2.4, c.n[1]))
  },
  96: (c) => {
    for (const e of line(c.S, c.x, c.z, c.yaw, c.n[0], 1.3)) { hit(c.S, c.p, e, 50, { kb: 0 }); tug(e, c.x + sin(c.yaw) * dist(e, c), c.z + cos(c.yaw) * dist(e, c), -6) }
    glide(c.S, c.p, sin(c.yaw) * c.n[0], cos(c.yaw) * c.n[0]); c.m.guard = { until: c.S.time + 1, m: 1 - c.n[1] / 100 }
  },
  97: (c) => {
    const { S, p } = c, q = sorted([...S.players.values()].filter((o) => o !== p && dist(o, p) <= 10), p.x, p.z)[0]
    if (q) { const a = atan2(q.x - p.x, q.z - p.z), d = max(0, dist(q, p) - 0.6); glide(S, p, sin(a) * d, cos(a) * d) }
    shield(S, p, c.n[0])
  },
  98: (c) => {
    const { S, p } = c
    c.m.guard = { until: S.time + c.n[0], m: 1 - c.n[1] / 100 }
    S.lgWards.push({ x: c.x, z: c.z, r: 4, until: S.time + c.n[0], m: 0.5, not: p.id })
    later(S, c.n[0], () => { if (p.state === 'down') return; blast(S, p, p.x, p.z, 3, c.n[2], { kb: 4 }); c.m.frail = { until: S.time + c.n[3], m: 1 + c.n[4] / 100 } })
  },
  // 煉金師
  100: (c) => later(c.S, 0.45, () => {
    const a = ahead(c, 3, -0.7), b = ahead(c, 3, 0.7), mid = ahead(c, 3)
    blast(c.S, c.p, a.x, a.z, 1.5, c.n[1]); blast(c.S, c.p, b.x, b.z, 1.5, c.n[1])
    for (const e of near(c.S, mid.x, mid.z, 0.9)) hit(c.S, c.p, e, c.n[0])
  }),
  102: (c) => { c.m.oil = { until: c.S.time + 10, x: c.x, z: c.z, yaw: c.yaw, len: c.n[0], dur: c.n[1], pct: c.n[2] } },
  104: (c) => {
    const { S, p } = c, mine = S.zones.filter((z) => z.kind === 'fire' && z.owner === p.id).slice(0, c.n[2])
    S.zones = S.zones.filter((z) => !mine.includes(z))
    const e = cone(S, c.x, c.z, c.yaw, 7, 0.7)[0], t = e ? { x: e.x, z: e.z } : ahead(c, 4)
    later(S, 0.4, () => blast(S, p, t.x, t.z, 1.8, c.n[0] + c.n[1] * mine.length, { kb: 3 }))
  },
  106: (c) => {
    const e = cone(c.S, c.x, c.z, c.yaw, 6, 0.7)[0], t = e ? { x: e.x, z: e.z } : ahead(c, 3.5)
    for (const f of near(c.S, t.x, t.z, 1.8)) { if (mob(f)) slow(c.S, f, c.n[0], c.n[1]); else hit(c.S, c.p, f, c.n[2]) }
    c.S.emit({ k: 'burst', x: r3(t.x), z: r3(t.z), r: 1.8 })
  },
  107: (c) => ward(c.S, c.x, c.z, 2.5, c.n[1], c.n[0], true),
  108: (c) => later(c.S, 0.9, () => {
    const { S, p } = c
    for (const e of near(S, c.x, c.z, 4)) hit(S, p, e, hypot(e.x - c.x, e.z - c.z) <= 1.8 + e.def.r ? c.n[0] : c.n[1], { kb: 4, x: c.x, z: c.z })
    S.emit({ k: 'pulse', id: p.id, x: r3(c.x), z: r3(c.z), r: 4 })
    if (p.state !== 'down' && hypot(p.x - c.x, p.z - c.z) < 1) { p.hp = max(1, p.hp - round(p.maxHp * c.n[2] / 100)); S.emit({ k: 'hit', who: 'p', id: p.id, x: r3(p.x), z: r3(p.z), dmg: round(p.maxHp * c.n[2] / 100), big: true }) }
  }),
  // 輪刃使
  110: (c) => { const t = ahead(c, 3.56); every(c.S, c.n[0], 0.25, () => blast(c.S, c.p, t.x, t.z, 1.3, c.n[1] / 4, { kb: 0 })) },
  112: (c) => {
    const g = c.S.shots.find((s) => s.kind === 'glaive' && s.owner === c.p.id), t = g ? { x: g.x, z: g.z } : ahead(c, 3)
    for (const e of line(c.S, c.p.x, c.p.z, atan2(t.x - c.p.x, t.z - c.p.z), hypot(t.x - c.p.x, t.z - c.p.z), 1.1)) hit(c.S, c.p, e, c.n[0])
  },
  114: (c) => every(c.S, c.n[0], 0.5, () => { if (c.p.state === 'down') return; blast(c.S, c.p, c.p.x, c.p.z, 1.9, c.n[1], { kb: 0 }); eat(c.S, shotsNear(c.S, c.p.x, c.p.z, 1.9)) }),
  116: (c) => {
    const { S, p } = c, side = near(S, c.x + cos(c.yaw), c.z - sin(c.yaw), 1.2).length ? -1 : 1
    glide(S, p, cos(c.yaw) * c.n[0] * side, -sin(c.yaw) * c.n[0] * side)
    for (const e of line(S, c.x, c.z, atan2(p.x - c.x, p.z - c.z), hypot(p.x - c.x, p.z - c.z), 2.4)) hit(S, p, e, c.n[1])
  },
  117: (c) => { const t = ahead(c, 2); c.m.anchor = { until: c.S.time + c.n[0], x: t.x, z: t.z, pct: c.n[1], next: 0 } },
  118: (c) => {
    const t = ahead(c, 5)
    noAtk(c.S, c.p, c.n[3])
    later(c.S, 0.5, () => {
      const L = near(c.S, t.x, t.z, 3.2), count = new Map()
      for (let i = 0, k = 0; i < c.n[0] && L.length && k < c.n[0] * 4; k++) {
        const e = L[k % L.length]
        if ((count.get(e) || 0) >= c.n[2]) { if ([...L].every((f) => (count.get(f) || 0) >= c.n[2])) break; continue }
        count.set(e, (count.get(e) || 0) + 1); later(c.S, i++ * 0.08, () => hit(c.S, c.p, e, c.n[1], { x: t.x, z: t.z }))
      }
      c.S.emit({ k: 'pulse', id: c.p.id, x: r3(t.x), z: r3(t.z), r: 3.2 })
    })
  },
}

// ---------- 被動招：條件成立就自動發動，cd 是內部冷卻。fire(c) 回傳 true 才算發動成功 ----------
// combo(c, 這次出手打中的不重複敵人, 全部命中紀錄)、hit(c, e)、tick(c)、hurt(c, 資訊)、perfect(c, 來源)、dodge(c, 起點)、kill(c, e)、guard(c)、mateDown(c)
const uniq = (a) => [...new Set(a)]
const P = {
  1: { combo: (c, es) => es.length >= c.n[0] && fire(c) && cone(c.S, c.p.x, c.p.z, c.p.yaw + PI, 2.2, 1.1).forEach((e) => hit(c.S, c.p, e, c.n[1])) },
  3: { combo: (c, es) => {
    if (c.m.armed) { c.m.armed = false; return }
    c.m.streak = es.length === 1 && es[0] === c.m.last ? (c.m.streak || 1) + 1 : 1; c.m.last = es.length === 1 ? es[0] : null
    if (c.m.streak >= 2 && fire(c)) { c.m.armed = true; c.m.streak = 0 }
  }, out: (c) => (c.m.armed ? 1 + c.n[0] / 100 : 1) },
  5: { dodge: (c, from) => {
    const { S, p } = c, L = line(S, from.x, from.z, atan2(p.x - from.x, p.z - from.z), hypot(p.x - from.x, p.z - from.z), 1).slice(0, 3)
    if (L.length && fire(c)) for (const e of L) for (let i = 0; i < c.n[0]; i++) later(S, 0.3 + 0.15 * i, () => hit(S, p, e, c.n[1], { kb: 0 }))
  } },
  9: { combo: (c) => { const idle = c.S.time - (c.m.at ?? -9); c.m.at = c.S.time; if (idle >= c.n[0] + 0.7 && fire(c)) { c.p.haste = max(c.p.haste, c.n[2]); c.S.emit({ k: 'buff', id: c.p.id, what: 'haste' }) } } },
  11: { combo: (c, es) => {
    if (es.length < c.n[0] || !fire(c)) return
    const x = es.reduce((a, e) => a + e.x, 0) / es.length, z = es.reduce((a, e) => a + e.z, 0) / es.length
    every(c.S, c.n[2], 0.25, () => { for (const e of near(c.S, x, z, 2)) slow(c.S, e, c.n[1], 0.3) })
  } },
  13: { combo: (c, es) => { const e = es.find((f) => c.m.last?.includes(f)); c.m.last = es; if (e && fire(c)) { vuln(c.S, e, c.n[0], c.n[1]); c.m.last = [] } } },
  15: { combo: (c, es) => { const { S, p } = c; if ((es.some((e) => burning(S, e)) || S.zones.some((z) => z.kind === 'fire' && z.owner === p.id && hypot(z.x - p.x, z.z - p.z) < z.r + 1)) && fire(c)) shield(S, p, c.n[0]) } },
  19: { hurt: (c, h) => { if (h.dmg > 0 && c.p.state !== 'down' && fire(c)) { c.p.kx *= 1 - c.n[0] / 100; c.p.kz *= 1 - c.n[0] / 100; blast(c.S, c.p, c.p.x, c.p.z, 1.8, c.n[1]) } } },
  21: { combo: (c, es) => { if (es.length >= 2 && fire(c)) for (let i = 0; i < c.n[1]; i++) later(c.S, 0.12 * (i + 1), () => hit(c.S, c.p, es[i % 2], c.n[2], { kb: 0 })) } },
  23: { hit: (c, e) => { c.m.k = e === c.m.last ? (c.m.k || 1) + 1 : 1; c.m.last = e; if (c.m.k >= c.n[0] && fire(c)) { c.m.k = 0; for (let i = 0; i < c.n[1]; i++) later(c.S, 0.2 * (i + 1), () => hit(c.S, c.p, e, c.n[2], { kb: 0 })) } } },
  25: { combo: (c, es) => { if (es.length === 1 && fire(c)) { const { x, z } = es[0]; for (let i = 0; i < c.n[0]; i++) later(c.S, 0.4 * (i + 1), () => blast(c.S, c.p, x, z, 1, c.n[1])) } } },
  29: {
    tick: (c) => { const still = c.p.state === 'idle' && hypot(c.p.vx, c.p.vz) < 0.2; c.m.still = still ? (c.m.still || 0) + c.dt : 0; if (c.m.still >= c.n[0] && !c.m.armed && c.S.time >= c.lg.ready) c.m.armed = true },
    hit: (c, e) => { if (c.m.armed && fire(c)) { c.m.armed = false; c.m.still = 0; line(c.S, e.x, e.z, c.p.yaw, 4, 1).filter((f) => f !== e).slice(0, c.n[2]).forEach((f) => hit(c.S, c.p, f, c.n[1])) } },
  },
  31: { hit: (c, e) => { if (dist(c.p, e) - e.def.r >= 0.75 * env.JOB[3].length * 0.8 && fire(c)) hit(c.S, c.p, e, c.n[0], { kb: 0 }) } },
  33: { combo: (c, es) => { if (es.length >= 2 && fire(c)) for (const s of [-0.9, 0.9]) { const t = ahead({ x: c.p.x, z: c.p.z, yaw: c.p.yaw }, 0, s); for (const e of line(c.S, t.x, t.z, c.p.yaw, 3.2, 0.7)) hit(c.S, c.p, e, c.n[0]) } } },
  35: { tick: (c) => { const e = c.S.time >= c.lg.ready && near(c.S, c.p.x, c.p.z, c.n[0])[0]; if (e && fire(c)) { hit(c.S, c.p, e, c.n[1], { kb: 3 }); stun(e, 0.4) } } },
  39: { tick: (c) => { const e = c.S.time >= c.lg.ready && near(c.S, c.p.x, c.p.z, c.n[0]).find((f) => abs(wrap(atan2(f.x - c.p.x, f.z - c.p.z) - c.p.yaw)) > 2); if (e && fire(c)) hit(c.S, c.p, e, c.n[1], { kb: 3, stag: 0.3 }) } },
  41: { combo: (c, es, all) => { const e = es.find((f) => all.filter((g) => g === f).length >= 2); if (e && fire(c)) hit(c.S, c.p, e, c.n[0]) } },
  43: { hit: (c, e) => {
    c.m.log = (c.m.log || []).filter((h) => c.S.time - h.t <= c.n[0]); c.m.log.push({ e, t: c.S.time })
    if (uniq(c.m.log.map((h) => h.e)).length >= 3 && fire(c)) { c.m.log = []; for (let i = 0; i < c.n[1]; i++) later(c.S, 0.12 * (i + 1), () => hit(c.S, c.p, nearest(c.S, c.p.x, c.p.z, 5), c.n[2], { kb: 0 })) }
  } },
  45: { hit: (c, e) => { if (dist(c.p, e) >= c.n[0] && fire(c)) for (let i = 0; i < c.n[1]; i++) later(c.S, 0.1 * (i + 1), () => hit(c.S, c.p, e, c.n[2], { kb: 0 })) } },
  49: { perfect: (c, from) => { const e = nearest(c.S, from.x, from.z, 12); if (e && fire(c)) for (let i = 0; i < c.n[0]; i++) later(c.S, 0.1 * (i + 1), () => hit(c.S, c.p, e, c.n[1], { kb: 0 })) } },
  51: { hurt: (c, h) => { if (h.hadShield && c.p.shield <= 0 && fire(c)) { for (const e of near(c.S, c.p.x, c.p.z, 2.5)) tug(e, c.p.x, c.p.z, -8); c.m.guard = { until: c.S.time + c.n[1], m: 1 - c.n[0] / 100 } } } },
  53: { combo: (c, es) => { const idle = c.S.time - (c.m.at ?? -9); c.m.at = c.S.time; if (idle >= c.n[0] + 0.7 && es.length && fire(c)) for (const e of es) hit(c.S, c.p, e, c.n[1], { kb: 0 }) } },
  55: { combo: (c, es) => { if (es.length >= c.n[0] && fire(c)) for (const e of es) slow(c.S, e, c.n[1], c.n[2]) } },
  59: {
    hurt: (c) => { if (!c.m.half && c.p.hp > 0 && c.p.hp < c.p.maxHp / 2) { c.m.half = true; if (fire(c)) ward(c.S, c.p.x, c.p.z, 3, c.n[1], c.n[0]) } },
    mateDown: (c) => { if (fire(c)) ward(c.S, c.p.x, c.p.z, 3, c.n[1], c.n[0]) },
  },
  61: { hit: (c, e) => {
    const M = env.MAIN, edge = min(e.x - M.x0, M.x1 - e.x, e.z - M.z0, M.z1 - e.z)
    if (mob(e) && edge < 1 && fire(c)) later(c.S, 0.15, () => blast(c.S, c.p, e.x, e.z, c.n[0], c.n[1]))
  } },
  63: { combo: (c, es) => {
    const still = c.m.at && hypot(c.p.x - c.m.at.x, c.p.z - c.m.at.z) < 0.3; c.m.at = { x: c.p.x, z: c.p.z }
    c.m.k = still ? (c.m.k || 1) + 1 : 1
    if (c.m.k >= 2 && es.length && fire(c)) { c.m.k = 0; for (const e of es) vuln(c.S, e, c.n[0], c.n[1]) }
  } },
  65: { hit: (c, e) => {
    if (mob(e) || !fire(c)) return
    const L = cone(c.S, e.x, e.z, atan2(e.x - c.p.x, e.z - c.p.z), 3.2, 0.9).filter((f) => f !== e)
    if (L.length) for (const f of L) hit(c.S, c.p, f, c.n[0]); else hit(c.S, c.p, e, c.n[0], { kb: 0 })
  } },
  69: { tick: (c) => { if (c.S.time >= c.lg.ready && near(c.S, c.p.x, c.p.z, 2.2).length >= c.n[0] && fire(c)) c.m.steady = c.S.time + c.n[1] } },
  71: { combo: (c, es) => { if (es.length >= 2 && fire(c)) every(c.S, c.n[1], 0.1, () => { for (const s of shotsNear(c.S, c.p.x, c.p.z, 5)) if (!s.lgSlowed) { s.lgSlowed = true; s.vx *= 1 - c.n[0] / 100; s.vz *= 1 - c.n[0] / 100; s.life /= 1 - c.n[0] / 100 } }) } },
  73: { combo: (c, es) => { if (es.length === 1 && fire(c)) { const { x, z, yaw } = c.p; later(c.S, c.n[0], () => { for (const e of line(c.S, x, z, yaw, 5.5, 1.2)) hit(c.S, c.p, e, c.n[1]) }) } } },
  75: { hurt: (c, h) => {
    const { S, p } = c
    if (h.dmg <= 0 || p.state === 'down' || abs(wrap(atan2(h.x - p.x, h.z - p.z) - p.yaw)) < 2 || !fire(c)) return
    const { x, z } = p
    glide(S, p, sin(p.yaw) * c.n[0], cos(p.yaw) * c.n[0]); blast(S, p, x, z, 2, c.n[1])
  } },
  79: { tick: (c) => { c.m.run = hypot(c.p.vx, c.p.vz) > 1 ? (c.m.run || 0) + c.dt : 0 }, inc: (c, h) => (h.ground && c.m.run >= c.n[0] && fire(c) ? (c.m.run = 0, 1 - c.n[1] / 100) : 1) },
  81: { combo: (c, es) => { if (es.length >= 2 && fire(c)) hit(c.S, c.p, sorted([...es], c.p.x, c.p.z)[es.length - 1], c.n[0]) } },
  83: { hit: (c, e) => { const o = dist(c.p, e) - e.def.r <= c.n[0] && nearest(c.S, c.p.x, c.p.z, 8, e); if (o && fire(c)) for (let i = 0; i < c.n[1]; i++) later(c.S, 0.1 * (i + 1), () => hit(c.S, c.p, o, c.n[2], { kb: 0 })) } },
  85: { hit: (c, e) => { if (burning(c.S, e) && fire(c)) for (const f of sorted(near(c.S, e.x, e.z, 4).filter((g) => g !== e), e.x, e.z).slice(0, c.n[0])) { hit(c.S, c.p, f, c.n[1]); burn(c.S, c.p, f, 15, 2) } } },
  89: { hit: (c, e) => {
    if (c.m.armed) { c.m.armed = false; c.m.k = 0; return }
    c.m.k = e === c.m.last ? (c.m.k || 1) + 1 : 1; c.m.last = e
    if (c.m.k >= c.n[0] && fire(c)) c.m.armed = true
  }, out: (c) => (c.m.armed ? 1.8 * (1 + c.n[1] / 100) : 1) },
  91: { guard: (c) => { c.m.stored = min(c.n[1], 30 * c.n[0]) }, combo: (c, es) => { if (c.m.stored && es.length && fire(c)) { for (const e of es) hit(c.S, c.p, e, c.m.stored); c.m.stored = 0 } } },
  93: { guard: (c) => { if (fire(c)) for (const q of [c.p, ...mates(c.S, c.p, 3.5)]) shield(c.S, q, c.n[0]) } },
  95: { combo: (c, es) => { if (es.length >= 2 && fire(c)) for (let i = 0; i < c.n[0]; i++) later(c.S, 0.3 * (i + 1), () => blast(c.S, c.p, c.p.x, c.p.z, 2, c.n[1], { kb: 1 })) } },
  99: { tick: (c) => {
    const low = c.p.hp <= c.p.maxHp * c.n[0] / 100, saving = c.p.state === 'rescue'
    if (((low && !c.m.low) || (saving && !c.m.saving)) && fire(c)) shield(c.S, c.p, c.n[1])
    c.m.low = low; c.m.saving = saving
  } },
  101: { combo: (c, es) => { if (es.length >= c.n[0] && fire(c)) { const e = sorted([...es], c.p.x, c.p.z)[es.length - 1]; later(c.S, 0.2, () => blast(c.S, c.p, e.x, e.z, 1.5, c.n[1])) } } },
  103: { tick: (c) => {
    const { S, p } = c
    if ((c.m.t = (c.m.t || 0) + c.dt) < 0.5) return
    c.m.t = 0
    const mine = S.zones.filter((z) => z.kind === 'fire' && z.owner === p.id)
    for (const e of foes(S)) {
      e.lgCook = mine.some((z) => hypot(z.x - e.x, z.z - e.z) < z.r + e.def.r) ? (e.lgCook || 0) + 0.5 : 0
      if (e.lgCook >= c.n[0] && fire(c)) { e.lgCook = 0; S.fireField(p.id, e.x, e.z, c.n[1], c.n[2]) }
    }
  } },
  105: { burnt: (c, e) => {
    e.lgBoil = (e.lgBoil || []).filter((t) => c.S.time - t <= c.n[0]); e.lgBoil.push(c.S.time)
    if (e.lgBoil.length >= c.n[1] && fire(c)) { e.lgBoil = []; for (const f of blast(c.S, c.p, e.x, e.z, 1.8, c.n[2], { kb: 0 })) tug(f, e.x, e.z, 4) }
  } },
  109: { kill: (c, e) => { if (fire(c)) { const { x, z } = e; later(c.S, c.n[0], () => blast(c.S, c.p, x, z, 1.6, c.n[1])) } } },
  111: { hit: (c, e) => { if (dist(c.p, e) >= min(c.n[0], 3) && fire(c)) for (let i = 0; i < c.n[1]; i++) later(c.S, 0.1 * (i + 1), () => blast(c.S, c.p, e.x, e.z, 1.2, c.n[2], { kb: 0 })) } },
  113: { combo: (c, es) => {
    if (es.length < 2 || !fire(c)) return
    const { x, z } = c.p, far = sorted([...es], x, z)[es.length - 1], yaw = atan2(far.x - x, far.z - z), len = hypot(far.x - x, far.z - z), seen = new Set()
    every(c.S, c.n[0], 0.2, () => { for (const e of line(c.S, x, z, yaw, len, 0.8)) if (!seen.has(e)) { seen.add(e); hit(c.S, c.p, e, c.n[1], { kb: 0 }) } })
  } },
  115: { combo: (c, es) => { if (es.length && hypot(c.p.vx, c.p.vz) > 1 && fire(c)) { for (const e of line(c.S, c.p.x, c.p.z, c.p.yaw, 3, 1.4)) hit(c.S, c.p, e, c.n[0]); c.p.haste = max(c.p.haste, 1) } } },
  119: { combo: (c, es, all) => { if (es.some((f) => all.filter((g) => g === f).length >= 2) && fire(c)) shield(c.S, c.p, c.n[0]) } },
}

const ctx = (S, p) => ({ S, p, lg: p.lg, m: p.lg.m, n: SKILLS[p.lg.id].n[p.lg.lv - 1], x: p.x, z: p.z, yaw: p.yaw, dt: 1 / 60 })
// 被動發動：過了內部冷卻才成功，並送出一次演出事件
function fire(c) {
  const { S, p } = c
  if (S.time < c.lg.ready || p.state === 'down') return false
  c.lg.ready = S.time + SKILLS[c.lg.id].cd
  S.emit({ k: 'legacy', id: p.id, skill: c.lg.id, level: c.lg.lv, x: r3(p.x), z: r3(p.z), yaw: r3(p.yaw), contact: true })
  return true
}
const passive = (p) => (p.lg && !SKILLS[p.lg.id].active ? P[p.lg.id] : null)
const run = (S, p, name, ...args) => { const h = passive(p)?.[name]; if (h && S.phase === 'fight') h(ctx(S, p), ...args) }

// ---------- sim.js 呼叫的入口 ----------
// 每格、每位旅人：主動招的輸入與起手定身，被動招的輪詢，以及跟著旅人走的架勢
export function update(S, p, dt) {
  const inp = p.input
  if (p.noShield > S.time) p.shield = 0 // 斷鞘的代價：這段時間拿不到護盾
  if (inp.s !== p.seenS) { p.seenS = inp.s; p.bufS = 0.3 } else if (p.bufS > 0) p.bufS -= dt
  if (p.state === 'legacy' && (p.lgT -= dt) <= 0) p.state = 'idle'
  const lg = p.lg
  if (!lg || p.state === 'down' || S.phase !== 'fight') return
  const sk = SKILLS[lg.id], c = ctx(S, p), m = lg.m
  if (sk.active) {
    if (p.bufS > 0 && S.time >= lg.ready && (p.state === 'idle' || p.state === 'attack')) cast(S, p, c, sk)
  } else passive(p)?.tick?.(c)
  // 攔馬：正面闖進來的敵人各吃一次
  if (m.brace?.until > S.time) for (const e of cone(S, p.x, p.z, p.yaw, 2.4, 1.1)) if (!m.brace.seen.has(e)) { m.brace.seen.add(e); hit(S, p, e, m.brace.pct, { kb: 4 }); stun(e, 0.8) }
  // 照返、鐵壁行軍：身前的敵彈
  if (m.mirror?.until > S.time) for (const s of shotsNear(S, p.x + sin(p.yaw) * 0.8, p.z + cos(p.yaw) * 0.8, 1.3)) { eat(S, [s]); hit(S, p, S.enemies.find((e) => e.id === s.owner && live(e)) || nearest(S, p.x, p.z, 12), m.mirror.pct, { kb: 0 }) }
  if (m.wall?.until > S.time) eat(S, shotsNear(S, p.x + sin(p.yaw) * 0.9, p.z + cos(p.yaw) * 0.9, 1.4))
  // 油路：碰到火場就整條點燃
  if (m.oil?.until > S.time) {
    const o = m.oil, pts = [0.25, 0.5, 0.75, 1].map((k) => ({ x: o.x + sin(o.yaw) * o.len * k, z: o.z + cos(o.yaw) * o.len * k }))
    if (S.zones.some((z) => z.kind === 'fire' && pts.some((t) => hypot(z.x - t.x, z.z - t.z) < z.r + 0.6))) {
      m.oil = null
      every(S, o.dur, 0.5, () => { for (const e of line(S, o.x, o.z, o.yaw, o.len, 1.6)) hit(S, p, e, o.pct / 2, { kb: 0 }) })
      for (const t of pts) S.emit({ k: 'burst', x: r3(t.x), z: r3(t.z), r: 0.8 })
    }
  }
}
function cast(S, p, c, sk) {
  const spec = A[sk.id], at = timing(scores[sk.id]).hit
  p.bufS = 0
  if (p.state === 'attack') S.endSwing(p)
  const t = S.aimTarget(p, 6, 0.9)
  if (t && !p.input.tilt) p.yaw = atan2(t.x - p.x, t.z - p.z)
  else if (hypot(p.input.mx, p.input.mz) > 0.3) p.yaw = atan2(p.input.mx, p.input.mz)
  c.yaw = p.yaw
  p.lg.ready = S.time + sk.cd
  lock(S, p, min(at, CAST_LOCK))
  S.emit({ k: 'legacy', id: p.id, skill: sk.id, level: p.lg.lv, x: r3(p.x), z: r3(p.z), yaw: r3(p.yaw) })
  spec.now?.(c)
  const land = typeof spec === 'function' ? spec : spec.hit
  if (land) later(S, at, () => { if (p.state !== 'down' && p.lg === c.lg) land(c) })
}
// 每格一次：到時間的延遲效果
export function flush(S) {
  if (!S.lgQ.length) return
  const due = S.lgQ.filter((q) => q.at <= S.time)
  if (!due.length) return
  S.lgQ = S.lgQ.filter((q) => q.at > S.time)
  for (const q of due.sort((a, b) => a.at - b.at)) q.fn()
  S.lgWards = S.lgWards.filter((w) => w.until > S.time)
}
// 旅人打中敵人之後（傳承技能自己造成的傷害不再觸發）
export function onHit(S, p, e, quiet) {
  if (S.lgDepth || !p || S.phase !== 'fight') return
  if (p.lg) {
    const m = p.lg.m
    p.lg.sw.push(e)
    run(S, p, 'hit', e)
    if (quiet) run(S, p, 'burnt', e)
    const tickle = (o, fn) => { if (o?.until > S.time && S.time >= o.next) { o.next = S.time + 0.3; fn(o) } }
    tickle(m.mist, (o) => hypot(e.x - o.x, e.z - o.z) < 3 && blast(S, p, e.x, e.z, 1.2, o.pct, { kb: 0 }))
    tickle(m.fort, (o) => hypot(p.x - o.x, p.z - o.z) < 3 && hit(S, p, e, o.pct, { kb: 0 }))
    tickle(m.gates, (o) => hit(S, p, e, o.pct, { kb: 0 }))
    tickle(m.anchor, (o) => hit(S, p, nearest(S, o.x, o.z, 5), o.pct, { kb: 0, x: o.x, z: o.z }))
  }
  const sew = e.lgSew
  if (sew && sew.by === p.id && sew.until > S.time && sew.left > 0 && S.time >= sew.next) { sew.next = S.time + 0.25; sew.left--; hit(S, p, e, sew.pct, { kb: 0 }) }
}
// 一次出手結算完（近戰收招、飛行道具全數消失）
export function onCombo(S, p, landed) {
  if (S.phase !== 'fight') return
  if (landed && p.lgDrum) { const d = p.lgDrum; p.lgDrum = null; const t = { x: p.x + sin(p.yaw) * 1.2, z: p.z + cos(p.yaw) * 1.2 }; blast(S, p, t.x, t.z, 2, d.pct) }
  if (!p.lg) return
  const all = p.lg.sw; p.lg.sw = []
  if (landed) run(S, p, 'combo', uniq(all).filter((e) => !e.def.prop), all)
  else if (passive(p)?.combo) { const m = p.lg.m; m.streak = 0; m.k = 0 }
}
// 旅人打出去的傷害倍率
export function outgoing(S, p, e) {
  let m = e.lgVuln?.until > S.time ? e.lgVuln.m : 1
  if (!S.lgDepth && p.lg) { const h = passive(p)?.out; if (h) m *= h(ctx(S, p)) }
  return m
}
// 旅人受到的傷害倍率。回傳 0 表示整個擋掉
export function incoming(S, p, fromX, fromZ, ground) {
  let k = 1
  for (const w of S.lgWards) if (w.until > S.time && w.not !== p.id && (!w.ground || ground) && hypot(p.x - w.x, p.z - w.z) <= w.r) k *= w.m
  const lg = p.lg
  if (!lg) return k
  const m = lg.m, front = abs(wrap(atan2(fromX - p.x, fromZ - p.z) - p.yaw)) <= 1.2
  m.hadShield = p.shield > 0
  if (m.parry?.until > S.time && front && !ground) { // 藏鋒：擋下正面攻擊並反斬
    const pct = m.parry.pct; m.parry = null
    for (const e of cone(S, p.x, p.z, p.yaw, 2.6, 1.2)) hit(S, p, e, pct, { kb: 4, stag: 0.4 })
    S.emit({ k: 'buff', id: p.id, what: 'guard', x: r3(p.x), z: r3(p.z) })
    return 0
  }
  if (m.guard?.until > S.time) k *= m.guard.m
  if (m.frail?.until > S.time) k *= m.frail.m
  if (m.wall?.until > S.time && front) k *= 0.5
  const h = passive(p)?.inc
  if (h && S.phase === 'fight') k *= h(ctx(S, p), { ground })
  return k
}
// 旅人受傷結算之後
export function onHurt(S, p, dmg, fromX, fromZ) {
  const lg = p.lg
  if (!lg) return
  const m = lg.m
  if (m.root?.until > S.time) { p.kx = p.kz = 0; if (m.root.left > 0) { m.root.left--; shield(S, p, m.root.amt) } }
  if (m.steady > S.time && p.state === 'hurt') { p.state = 'idle'; p.kx = p.kz = 0 }
  run(S, p, 'hurt', { dmg, x: fromX, z: fromZ, hadShield: m.hadShield })
  if (p.state === 'down') for (const q of S.alive()) run(S, q, 'mateDown')
}
export const onPerfect = (S, p, fromX, fromZ) => run(S, p, 'perfect', { x: fromX, z: fromZ })
export const onDodge = (S, p, from) => { if (from) run(S, p, 'dodge', from) }
export const onKill = (S, p, e) => { if (!e.def.prop) run(S, p, 'kill', e) }
export const onGuard = (S, p) => run(S, p, 'guard')
// 敵人的行動速度倍率（緩速）
export const pace = (S, e) => (e.lgSlow?.until > S.time ? e.lgSlow.f : 1)
// 旅人的移動速度倍率（孤城、鐵壁行軍的代價）
export const stride = (S, p) => (p.lgPace?.until > S.time ? p.lgPace.f : 1)
// 快照：裝著哪一招、剩餘冷卻
export const snap = (S, p) => (p.lg ? { id: p.lg.id, lv: p.lg.lv, cd: r3(max(0, p.lg.ready - S.time)), max: SKILLS[p.lg.id].cd } : null)
// 測試用：每一招都有規則
export const covered = () => SKILLS.every((s) => (s.active ? A[s.id] : P[s.id]))
