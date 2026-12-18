// 《燼之旅》玩法模擬。純邏輯，不依賴 DOM 或 three.js：
// 瀏覽器（單人、同機合作）與伺服器（連線合作）、Node 測試共用同一份。
// 座標沿用美術：Y 向上、XZ 為地面、零偏航面向 +Z、正偏航轉向 +X、1 單位約 1 公尺。

const { PI, sin, cos, atan2, hypot, min, max, abs, floor, round } = Math
const TAU = PI * 2
export const TICK = 1 / 60
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x) }
const wrap = (a) => { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI }
const r3 = (v) => round(v * 1000) / 1000
function lcg(seed) { // mulberry32：種子相鄰時前幾個輸出也不相關
  let s = seed >>> 0
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

export const RACES = ['人族', '森精靈', '赤狐族', '龍裔']
export const JOBS = ['劍士', '重錘衛', '星術師', '槍騎士']
export const TECHNIQUES = ['迴旋斬', '落岩錘', '流星彈', '疾風刺']
export const RACE_PASSIVES = [
  '連擊回氣：連續第三次命中回復體力',
  '靜心追擊：完美閃避後，下一擊自動追蹤並加重',
  '狐步：閃避後短暫加速',
  '龍鱗：每小關首次受到重擊時減傷並獲得護盾',
]
export const JOB_NOTES = [
  '橫掃身前大範圍，可同時命中多個敵人',
  '出手慢、傷害高，落點範圍震退並打斷敵人',
  '遠距星彈，命中後小範圍濺射；會被障礙物擋下',
  '出手最快，直線貫穿並向前踏步',
]

// ---------- 職業 ----------
// scale：動畫時間倍率。以下時間皆為「正規化時間」＝秒 ÷ scale，與 kit.poseHero 的 swing 相同。
// contact 取自畫廊 pose()，換算成秒即交接表的 0.457 / 0.614 / 0.461（出手）/ 0.349。
export const JOB = [
  { scale: 1, contact: 0.457, from: 0.4, to: 0.56, dmg: 22, reach: 1.8, speed: 3.6, aim: 2.2 },
  { scale: 1.23, contact: 0.499, dmg: 44, ahead: 1.35, radius: 1.25, speed: 3.3, aim: 2.6 },
  { scale: 1.09, contact: 0.423, dmg: 24, splash: 12, splashR: 1.1, boltSpeed: 13, range: 9, speed: 3.6, aim: 9 },
  { scale: 0.78, contact: 0.448, dmg: 18, length: 2.9, width: 0.38, lunge: 0.5, speed: 3.6, aim: 3.2 },
]
export const contactSeconds = (job) => JOB[job].contact * JOB[job].scale
// 劍刃在水平面上相對於面向的方位角（與 kit.poseHero 的 az 關鍵格相同區段）
const swordAz = (n) => -1.54 + 2.95 * smooth((n - 0.32) / 0.24)
const CHAIN_AT = 0.66 // 之後可接下一擊
const FREE_AT = 0.74 // 之後可移動
const SWING_END = 1.24

const PLAYER_R = 0.28
const PLAYER_HP = 100
const DODGE = { start: 0.14, moveFrom: 0.2, moveTo: 0.53, iFrom: 0.16, iTo: 0.58, free: 0.6, end: 0.96, dist: 2.5, cd: 0.85 }
const HEAVY = 15 // 單次傷害達此值視為重擊

// ---------- 場地：夕楓城庭院 ----------
export const LANTERNS = [[-2, 0], [3.25, -2.6], [-4.75, -3.3], [4.65, 2.8]]
function courtyard() {
  // 外緣岩石由美術以固定種子擺放；這裡重現同一串亂數取得落點（test 會與 kit.environment 的紀錄核對）。
  let seed = 735
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  for (let x = -6; x <= 6; x++) for (let z = -5; z <= 5; z++) {
    const dist = hypot((x + 1) * 0.84, z)
    if (dist > 4.3 + random() * 0.7 && !(abs(x) < 2 && z < 0)) continue
    random(); random()
  }
  const rocks = []
  for (let i = 0; i < 78; i++) {
    const x = random() * 15 - 7.5, z = random() * 12 - 6
    if ((abs(x) < 6.4 && abs(z) < 4.8) || (z < 0 && abs(x) < 1.65)) continue
    const w = 0.63 + random(); random(); random(); random()
    rocks.push({ x, z, w })
  }
  const main = { x0: -6.0, x1: 6.0, z0: -4.6, z1: 4.4 } // 庭院可走範圍（岩石圈以內）
  const path = { x0: -1.4, x1: 1.4, z0: -8.6, z1: -4.6 } // 穿過鳥居的北面木道
  const obstacles = []
  for (const [x, z] of LANTERNS) obstacles.push({ tag: 'lantern', box: true, x, z, hx: 0.405, hz: 0.405 })
  for (const s of [-1, 1]) obstacles.push({ tag: 'gate', x: 1.84 * s, z: -4.72, r: 0.25 })
  for (const [x, z, k] of [[-6.5, -2, 1.22], [-7, 1.4, 0.92], [6, -3, 1.25], [7.3, 0.17, 1.1], [7.85, 2.9, 0.85]])
    obstacles.push({ tag: 'tree', x: x + 0.05 * k, z, r: 0.3 * k })
  for (const k of rocks) obstacles.push({ tag: 'rock', x: k.x, z: k.z, r: 0.42 * (k.w + 0.85) })
  // 只留會碰到可走範圍的障礙
  const near = (o) => {
    const r = (o.box ? hypot(o.hx, o.hz) : o.r) + 0.9
    const inRect = (q) => o.x > q.x0 - r && o.x < q.x1 + r && o.z > q.z0 - r && o.z < q.z1 + r
    return inRect(main) || inRect(path)
  }
  return { main, path, rocks, obstacles: obstacles.filter(near) }
}
export const WORLD = courtyard()
const OBS = WORLD.obstacles

// 圓心可在的範圍＝庭院內縮 r ∪ 木道內縮 r；回傳是否被邊界擋住
function clampArea(p, r) {
  const M = WORLD.main, P = WORLD.path
  const mx = clamp(p.x, M.x0 + r, M.x1 - r), mz = clamp(p.z, M.z0 + r, M.z1 - r)
  if (mx === p.x && mz === p.z) return false
  const cx = clamp(p.x, P.x0 + r, P.x1 - r), cz = clamp(p.z, P.z0 + r, M.z0 + r)
  if (cx === p.x && cz === p.z) return false
  const dm = (mx - p.x) ** 2 + (mz - p.z) ** 2, dc = (cx - p.x) ** 2 + (cz - p.z) ** 2
  if (dm <= dc) { p.x = mx; p.z = mz } else { p.x = cx; p.z = cz }
  return true
}
// 把半徑 r 的圓推出所有障礙與邊界。回傳 0＝沒碰到、1＝碰到邊界、2＝碰到障礙物
export function resolve(p, r) {
  let hit = 0
  for (let k = 0; k < 3; k++) {
    let moved = false
    for (const o of OBS) {
      if (o.box) {
        const cx = clamp(p.x, o.x - o.hx, o.x + o.hx), cz = clamp(p.z, o.z - o.hz, o.z + o.hz)
        let dx = p.x - cx, dz = p.z - cz
        const d2 = dx * dx + dz * dz
        if (d2 >= r * r) continue
        if (d2 > 1e-10) { const d = Math.sqrt(d2); p.x += (dx / d) * (r - d); p.z += (dz / d) * (r - d) }
        else { // 圓心在方塊內：沿最淺的軸推出
          dx = p.x - o.x; dz = p.z - o.z
          if (o.hx - abs(dx) < o.hz - abs(dz)) p.x = o.x + (dx < 0 ? -1 : 1) * (o.hx + r)
          else p.z = o.z + (dz < 0 ? -1 : 1) * (o.hz + r)
        }
      } else {
        const dx = p.x - o.x, dz = p.z - o.z, rr = r + o.r, d2 = dx * dx + dz * dz
        if (d2 >= rr * rr) continue
        const d = Math.sqrt(d2) || 1e-6
        p.x += (dx / d) * (rr - d); p.z += (dz / d) * (rr - d)
      }
      moved = true; hit = 2
    }
    if (clampArea(p, r)) { moved = true; if (!hit) hit = 1 }
    if (!moved) break
  }
  return hit
}
// 線段是否被障礙物擋住（pad 為加粗量）。用於近戰隔柱判定、投射物與敵人視線。
export function segmentBlocked(ax, az, bx, bz, pad = 0) {
  const dx = bx - ax, dz = bz - az
  for (const o of OBS) {
    if (o.box) {
      let t0 = 0, t1 = 1, ok = true
      for (const [a, d, c, h] of [[ax, dx, o.x, o.hx + pad], [az, dz, o.z, o.hz + pad]]) {
        if (abs(d) < 1e-9) { if (a < c - h || a > c + h) { ok = false; break } }
        else {
          let u = (c - h - a) / d, v = (c + h - a) / d
          if (u > v) [u, v] = [v, u]
          t0 = max(t0, u); t1 = min(t1, v)
          if (t0 > t1) { ok = false; break }
        }
      }
      if (ok) return o
    } else {
      const l2 = dx * dx + dz * dz
      const t = l2 > 1e-12 ? clamp(((o.x - ax) * dx + (o.z - az) * dz) / l2, 0, 1) : 0
      const r = o.r + pad
      if ((ax + dx * t - o.x) ** 2 + (az + dz * t - o.z) ** 2 < r * r) return o
    }
  }
  return null
}
function pointBlocked(x, z, pad) {
  for (const o of OBS) {
    if (o.box) { if (abs(x - o.x) < o.hx + pad && abs(z - o.z) < o.hz + pad) return true }
    else if ((x - o.x) ** 2 + (z - o.z) ** 2 < (o.r + pad) ** 2) return true
  }
  return false
}
const inArea = (x, z, r) => { const p = { x, z }; return !clampArea(p, r) }

// ---------- 尋路：依敵人半徑各建一張格網，A* 加視線拉直 ----------
const CELL = 0.25, GX0 = -6.5, GZ0 = -9, GW = 52, GH = 56
const navs = new Map()
export function getNav(radius) {
  const key = round(radius * 20)
  if (!navs.has(key)) navs.set(key, new Nav(key / 20))
  return navs.get(key)
}
class Nav {
  constructor(r) {
    this.r = r
    this.blocked = new Uint8Array(GW * GH)
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
      const x = GX0 + (i + 0.5) * CELL, z = GZ0 + (j + 0.5) * CELL
      this.blocked[j * GW + i] = !inArea(x, z, r) || pointBlocked(x, z, r + 0.03) ? 1 : 0
    }
    this.g = new Float32Array(GW * GH); this.from = new Int32Array(GW * GH); this.mark = new Uint32Array(GW * GH); this.stamp = 0
  }
  cell(x, z) { return [clamp(floor((x - GX0) / CELL), 0, GW - 1), clamp(floor((z - GZ0) / CELL), 0, GH - 1)] }
  free(i, j) { return i >= 0 && j >= 0 && i < GW && j < GH && !this.blocked[j * GW + i] }
  nearestFree(x, z) {
    const [ci, cj] = this.cell(x, z)
    if (this.free(ci, cj)) return [ci, cj]
    for (let ring = 1; ring < 12; ring++) {
      let best = null, bd = 1e9
      for (let j = cj - ring; j <= cj + ring; j++) for (let i = ci - ring; i <= ci + ring; i++) {
        if (max(abs(i - ci), abs(j - cj)) !== ring || !this.free(i, j)) continue
        const d = (GX0 + (i + 0.5) * CELL - x) ** 2 + (GZ0 + (j + 0.5) * CELL - z) ** 2
        if (d < bd) { bd = d; best = [i, j] }
      }
      if (best) return best
    }
    return null
  }
  // 以半徑 r 走直線是否暢通（沿線取樣格網；略過起點附近，避免被擠進障礙時卡死）
  clear(ax, az, bx, bz) {
    const d = hypot(bx - ax, bz - az), n = Math.ceil(d / 0.12)
    for (let k = 0; k <= n; k++) {
      const t = n ? k / n : 0
      if (t * d < 0.3 && k < n) continue
      const [i, j] = this.cell(ax + (bx - ax) * t, az + (bz - az) * t)
      if (this.blocked[j * GW + i]) return false
    }
    return true
  }
  find(ax, az, bx, bz) {
    const s = this.nearestFree(ax, az), e = this.nearestFree(bx, bz)
    if (!s || !e) return null
    const start = s[1] * GW + s[0], goal = e[1] * GW + e[0]
    const stamp = ++this.stamp, { g, from, mark } = this
    const heap = [], hf = []
    const push = (c, f) => { let i = heap.length; heap.push(c); hf.push(f); while (i > 0) { const p = (i - 1) >> 1; if (hf[p] <= f) break; heap[i] = heap[p]; hf[i] = hf[p]; i = p } heap[i] = c; hf[i] = f }
    const pop = () => {
      const top = heap[0], c = heap.pop(), f = hf.pop(), n = heap.length
      if (n) { let i = 0; for (;;) { let k = 2 * i + 1; if (k >= n) break; if (k + 1 < n && hf[k + 1] < hf[k]) k++; if (hf[k] >= f) break; heap[i] = heap[k]; hf[i] = hf[k]; i = k } heap[i] = c; hf[i] = f }
      return top
    }
    const h = (c) => { const dx = abs((c % GW) - e[0]), dz = abs(floor(c / GW) - e[1]); return max(dx, dz) + 0.4142 * min(dx, dz) }
    g[start] = 0; from[start] = -1; mark[start] = stamp; push(start, h(start))
    const closed = new Uint8Array(GW * GH)
    while (heap.length) {
      const c = pop()
      if (c === goal) {
        const out = []
        for (let k = c; k !== -1; k = from[k]) out.push([GX0 + ((k % GW) + 0.5) * CELL, GZ0 + (floor(k / GW) + 0.5) * CELL])
        out.reverse(); out.push([bx, bz])
        return out
      }
      if (closed[c]) continue
      closed[c] = 1
      const ci = c % GW, cj = floor(c / GW)
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue
        const ni = ci + di, nj = cj + dj
        if (!this.free(ni, nj)) continue
        if (di && dj && (!this.free(ci + di, cj) || !this.free(ci, cj + dj))) continue // 不切角
        const n = nj * GW + ni, cost = g[c] + (di && dj ? 1.4142 : 1)
        if (mark[n] === stamp && g[n] <= cost) continue
        g[n] = cost; from[n] = c; mark[n] = stamp; push(n, cost + h(n))
      }
    }
    return null
  }
}

// ---------- 敵人 ----------
export const ENEMY = {
  imp: { name: '小角靈', hp: 32, r: 0.3, speed: 3.2, scale: 0.62, bite: 7 },
  charger: { name: '赤角靈', hp: 64, r: 0.45, speed: 2.1, scale: 1, bite: 8, charge: 18 },
  lamp: { name: '燈角靈', hp: 46, r: 0.4, speed: 2.3, scale: 0.85, ember: 10 },
  guard: { name: '護法角靈', hp: 340, r: 0.7, speed: 1.9, scale: 1.55, elite: true },
  saint: { name: '落楓劍聖', hp: 1500, r: 0.55, speed: 2.5, scale: 1.6, boss: true },
}
// 第一境：夕楓城。五個小關依序為新敵、雙向夾擊、地形應用、混合敵群、首領招式預演，之後才生成首領。
// 每波為 [敵種, 入口, 數量]；入口 N＝北面木道、S＝南緣、E／W＝東西緣。
export const REALM1 = {
  name: '夕楓城',
  stages: [
    { name: '初遇赤角靈', hint: '赤角靈壓低雙角後會直線突進——看準地上的預兆線再閃身',
      waves: [[['charger', 'N', 2]], [['charger', 'N', 1], ['charger', 'E', 1], ['charger', 'W', 1]]] },
    { name: '雙向夾擊', hint: '角靈同時從北面木道與南緣現身，別被夾在中間',
      waves: [[['imp', 'N', 2], ['imp', 'S', 2]], [['charger', 'N', 1], ['charger', 'S', 1], ['imp', 'E', 2], ['imp', 'W', 1]]] },
    { name: '燈影攻防', hint: '石燈籠能擋下火彈；誘使突進的角靈撞上燈座，牠會暈眩',
      waves: [[['lamp', 'N', 1], ['lamp', 'E', 1], ['charger', 'W', 1]], [['lamp', 'W', 1], ['lamp', 'S', 1], ['charger', 'N', 1], ['charger', 'E', 1]]] },
    { name: '混合敵群', hint: '先處理遠處吐火的燈角靈，再回頭收拾近身的',
      waves: [[['imp', 'S', 3], ['lamp', 'N', 1], ['charger', 'N', 1]], [['charger', 'E', 1], ['charger', 'W', 1], ['lamp', 'N', 1], ['imp', 'S', 2]],
        [['charger', 'N', 2], ['lamp', 'E', 1], ['imp', 'S', 3]]] },
    { name: '護法試刀', hint: '護法角靈的扇形斬之後可能接回身斬——這正是落楓劍聖的招式',
      waves: [[['guard', 'N', 1], ['imp', 'S', 2]], [['guard', 'N', 1], ['lamp', 'E', 1], ['charger', 'W', 1]]] },
    { name: '落楓劍聖', boss: true, hint: '扇形斬後必接回身斬；等牠收刀的空檔再出手',
      waves: [[['saint', 'N', 1]]] },
  ],
}
const SPAWN = { N: [0, -7.4, 0.7, 0.9], S: [0, 3.9, 3.6, 0.3], E: [5.5, 0.4, 0.3, 2.2], W: [-5.5, 0.6, 0.3, 2.0] }
const START_SPOTS = [[0, 2.4], [-1.3, 2.9], [1.3, 2.9], [0, 3.6]]

export const MAX_PLAYERS = 4

export class EmberSim {
  // opts：seed 亂數種子、invincible 玩家不受傷（流程測試用）
  constructor(opts = {}) {
    this.opts = opts
    this.rand = lcg(opts.seed ?? ((Date.now() ^ (Math.random() * 2 ** 32)) >>> 0))
    this.players = new Map()
    this.enemies = []; this.shots = []; this.hazards = []; this.events = []; this.pending = []
    this.nextId = 1
    this.phase = 'lobby' // lobby → intro → fight → clear → …→ victory；全員倒下為 defeat
    this.stage = 0; this.wave = -1; this.pt = 0; this.time = 0; this.acc = 0; this.journey = 0; this.gap = 0
    this.realm = REALM1
  }

  // ----- 玩家進出與輸入 -----
  // keep：重新連線時帶回該趟已抽到的 { race, job }，不重抽
  addPlayer(id, name, keep) {
    if (this.players.has(id)) return this.players.get(id)
    const used = new Set([...this.players.values()].map((p) => p.slot))
    let slot = 0
    while (used.has(slot)) slot++
    if (slot >= MAX_PLAYERS) return null
    const p = {
      id, slot, name: String(name || `旅人${slot + 1}`).slice(0, 12), race: -1, job: -1,
      x: 0, z: 0, yaw: PI, vx: 0, vz: 0, kx: 0, kz: 0,
      hp: PLAYER_HP, maxHp: PLAYER_HP, shield: 0, shieldT: 0,
      state: 'idle', atkT: -1, dodgeT: -1, hurtT: 0, inv: 0, dodgeCd: 0, gait: 0, step: 0,
      haste: 0, homing: false, combo: 0, dragonUsed: false, revive: 0,
      input: { mx: 0, mz: 0, a: 0, d: 0, ah: false }, seenA: 0, seenD: 0, bufA: 0, bufD: 0,
      dealt: 0, kills: 0,
    }
    this.players.set(id, p)
    if (this.phase !== 'lobby') { // 途中加入：當場抽選並落在起點
      if (keep && keep.race >= 0 && keep.job >= 0) { p.race = keep.race; p.job = keep.job } else this.roll(p)
      this.place(p)
    }
    return p
  }
  removePlayer(id) { this.players.delete(id) }
  // mx、mz：移動向量（+x 向右、+z 朝鏡頭，即畫面下方）；a、d：攻擊與閃身的累計按下次數；ah：攻擊鍵是否按住
  setInput(id, inp) {
    const p = this.players.get(id)
    if (!p) return
    const i = p.input
    if (Number.isFinite(inp.mx)) i.mx = clamp(inp.mx, -1, 1)
    if (Number.isFinite(inp.mz)) i.mz = clamp(inp.mz, -1, 1)
    if (Number.isFinite(inp.a)) i.a = inp.a
    if (Number.isFinite(inp.d)) i.d = inp.d
    i.ah = !!inp.ah
  }
  roll(p) { p.race = floor(this.rand() * RACES.length); p.job = floor(this.rand() * JOBS.length) }
  place(p) {
    const [x, z] = START_SPOTS[p.slot % START_SPOTS.length]
    Object.assign(p, { x, z, yaw: PI, vx: 0, vz: 0, kx: 0, kz: 0, state: p.hp > 0 ? 'idle' : 'down', atkT: -1, dodgeT: -1, hurtT: 0, inv: 1, dodgeCd: 0, gait: 0, revive: 0, bufA: 0, bufD: 0 })
    p.seenA = p.input.a; p.seenD = p.input.d
  }

  // ----- 旅途流程 -----
  // 開新旅途：每位玩家各抽一次種族與職業；重試與換關沿用該趟結果
  startJourney() {
    if (!this.players.size) return false
    this.journey++
    for (const p of this.players.values()) { this.roll(p); p.dealt = 0; p.kills = 0; p.hp = p.maxHp }
    this.stage = 0
    this.beginStage()
    return true
  }
  retry() {
    if (this.phase !== 'defeat') return false
    for (const p of this.players.values()) p.hp = p.maxHp
    this.beginStage()
    return true
  }
  beginStage() {
    this.enemies = []; this.shots = []; this.hazards = []; this.pending = []
    this.wave = -1; this.pt = 0; this.gap = 0; this.phase = 'intro'
    for (const p of this.players.values()) {
      if (p.hp <= 0) p.hp = round(p.maxHp * 0.5)
      Object.assign(p, { shield: 0, shieldT: 0, dragonUsed: false, haste: 0, homing: false, combo: 0 })
      this.place(p)
    }
    const st = this.realm.stages[this.stage]
    this.emit({ k: 'stage', stage: this.stage, name: st.name, boss: !!st.boss })
  }
  spawnWave(w) {
    this.wave = w
    const st = this.realm.stages[this.stage]
    const extra = max(0, this.players.size - 1)
    const list = []
    for (const [type, gate, n] of st.waves[w]) for (let i = 0; i < n; i++) list.push([type, gate])
    // 多人：雜兵數量隨人數增加，菁英與首領改為加厚血量
    const grunts = list.filter(([t]) => !ENEMY[t].elite && !ENEMY[t].boss)
    for (let i = 0; i < round(grunts.length * 0.5 * extra); i++) list.push(grunts[i % grunts.length])
    const count = {}
    for (const [type, gate] of list) {
      const def = ENEMY[type], [sx, sz, jx, jz] = SPAWN[gate]
      const k = (count[gate] = (count[gate] || 0) + 1)
      const p = { x: sx + (this.rand() * 2 - 1) * jx, z: sz + (this.rand() * 2 - 1) * jz - (gate === 'N' ? (k - 1) * 0.5 : 0) }
      resolve(p, def.r)
      const hp = round(def.hp * (1 + (def.elite || def.boss ? 0.75 : 0.25) * extra))
      this.enemies.push({
        id: this.nextId++, type, def, x: p.x, z: p.z, yaw: atan2(-p.x, 1 - p.z), kx: 0, kz: 0,
        hp, maxHp: hp, state: 'spawn', t: 0, cd: 0.6 + this.rand() * 0.8, stag: 0, flash: 0,
        target: null, path: null, repath: this.rand() * 0.3, hitSet: null, seq: null, step: null, p2: false, rainCd: 4, dir: 0, moved: 0,
      })
    }
    this.emit({ k: 'wave', wave: w, of: st.waves.length })
  }
  emit(e) { this.events.push(e) }
  alive() { return [...this.players.values()].filter((p) => p.state !== 'down') }

  // ----- 時間推進 -----
  step(dt) {
    this.acc += min(dt, 0.25)
    while (this.acc >= TICK) { this.tick(); this.acc -= TICK }
  }
  tick() {
    const dt = TICK
    this.time += dt; this.pt += dt
    if (this.phase === 'lobby' || this.phase === 'defeat') return
    for (const p of this.players.values()) this.updatePlayer(p, dt)
    if (this.phase === 'victory') return
    if (this.phase === 'intro') { if (this.pt >= 2.2) { this.phase = 'fight'; this.pt = 0; this.spawnWave(0) } return }
    if (this.phase === 'clear') {
      if (this.pt >= 2.8) { this.stage++; this.beginStage() }
      return
    }
    for (const e of this.enemies) this.updateEnemy(e, dt)
    this.separate()
    this.updateShots(dt)
    this.updateHazards(dt)
    this.enemies = this.enemies.filter((e) => e.hp > 0)
    if (this.players.size && !this.alive().length) { this.phase = 'defeat'; this.pt = 0; this.emit({ k: 'defeat' }); return }
    if (!this.enemies.length && !this.pending.length) {
      this.gap += dt
      const st = this.realm.stages[this.stage]
      if (this.gap >= 0.9) {
        this.gap = 0
        if (this.wave + 1 < st.waves.length) this.spawnWave(this.wave + 1)
        else {
          this.shots = []; this.hazards = []
          const last = this.stage + 1 >= this.realm.stages.length
          this.phase = last ? 'victory' : 'clear'; this.pt = 0
          for (const p of this.players.values()) { // 過關：倒地者起身，全員回復部分體力
            if (p.state === 'down') { p.state = 'idle'; p.hp = round(p.maxHp * 0.5); p.inv = 1 }
            else p.hp = min(p.maxHp, p.hp + round(p.maxHp * 0.35))
          }
          this.emit({ k: last ? 'victory' : 'clear', stage: this.stage })
        }
      }
    } else this.gap = 0
  }

  // ----- 玩家 -----
  updatePlayer(p, dt) {
    const J = JOB[p.job], inp = p.input
    p.inv = max(0, p.inv - dt); p.dodgeCd = max(0, p.dodgeCd - dt); p.haste = max(0, p.haste - dt)
    if (p.shieldT > 0 && (p.shieldT -= dt) <= 0) p.shield = 0
    if (inp.a !== p.seenA) { p.seenA = inp.a; p.bufA = 0.25 } else if (inp.ah && p.bufA <= 0) p.bufA = 0.06
    if (inp.d !== p.seenD) { p.seenD = inp.d; p.bufD = 0.2 }
    p.bufA -= dt; p.bufD -= dt
    // 八方向：把輸入量化到 45° 的倍數
    let mx = 0, mz = 0
    if (hypot(inp.mx, inp.mz) > 0.3) { const a = round(atan2(inp.mx, inp.mz) / (PI / 4)) * (PI / 4); mx = sin(a); mz = cos(a) }
    const before = { x: p.x, z: p.z }
    let want = 0

    if (p.state === 'down') {
      // 倒地：隊友靠近 2.5 秒可扶起
      const helper = this.alive().some((q) => hypot(q.x - p.x, q.z - p.z) < 1.3)
      p.revive = helper ? p.revive + dt / 2.5 : max(0, p.revive - dt)
      if (p.revive >= 1) { p.state = 'idle'; p.hp = round(p.maxHp * 0.4); p.inv = 1.5; p.revive = 0; this.emit({ k: 'revive', id: p.id, x: r3(p.x), z: r3(p.z) }) }
      p.gait = 0
      return
    }
    if (p.atkT >= 0 && p.state !== 'attack') { p.atkT += dt; if (p.atkT / J.scale >= SWING_END) p.atkT = -1 }
    if (p.dodgeT >= 0 && p.state !== 'dodge') { p.dodgeT += dt; if (p.dodgeT >= DODGE.end) p.dodgeT = -1 }

    if (p.state === 'hurt') {
      p.hurtT -= dt
      if (p.hurtT <= 0) p.state = 'idle'
    }
    // 閃身：可取消攻擊；有方向鍵往該方向，否則向後快退
    if (p.bufD > 0 && p.dodgeCd <= 0 && (p.state === 'idle' || p.state === 'attack')) {
      p.bufD = 0; p.state = 'dodge'; p.dodgeT = DODGE.start; p.dodgeCd = DODGE.cd; p.atkT = -1; p.perfect = false
      if (mx || mz) {
        p.ddx = mx; p.ddz = mz
        if (mx * sin(p.yaw) + mz * cos(p.yaw) > -0.3) p.yaw = atan2(mx, mz) // 向後則保留面向，演出快退
      } else { p.ddx = -sin(p.yaw); p.ddz = -cos(p.yaw) }
      this.emit({ k: 'dodge', id: p.id })
    }
    if (p.state === 'dodge') {
      const u0 = smooth((p.dodgeT - DODGE.moveFrom) / (DODGE.moveTo - DODGE.moveFrom))
      p.dodgeT += dt
      const u1 = smooth((p.dodgeT - DODGE.moveFrom) / (DODGE.moveTo - DODGE.moveFrom))
      this.movePlayer(p, p.ddx * (u1 - u0) * DODGE.dist, p.ddz * (u1 - u0) * DODGE.dist)
      if (p.dodgeT >= DODGE.free) {
        p.state = 'idle'
        if (p.race === 2) { p.haste = 1.6; this.emit({ k: 'buff', id: p.id, what: 'haste' }) } // 赤狐族：閃避後加速
      }
    }
    // 出手
    if (p.bufA > 0 && (p.state === 'idle' || (p.state === 'attack' && p.atkT / J.scale >= CHAIN_AT))) {
      if (p.state === 'attack') this.endSwing(p)
      p.bufA = 0; p.state = 'attack'; p.atkT = 0; p.hitSet = new Set(); p.landed = false; p.resolved = false
      p.tracking = p.homing; p.homing = false
      if (mx || mz) p.yaw = atan2(mx, mz)
      const t = this.aimTarget(p, p.tracking ? 9 : J.aim, p.tracking ? PI : 0.9)
      if (t) p.yaw = atan2(t.x - p.x, t.z - p.z)
      p.aimId = t ? t.id : 0
      this.emit({ k: 'swing', id: p.id, job: p.job })
    }
    if (p.state === 'attack') {
      const n0 = p.atkT / J.scale
      p.atkT += dt
      const n1 = p.atkT / J.scale
      if (p.tracking && n1 < J.contact) { // 森精靈追擊：接觸前持續對準目標
        const t = this.enemies.find((e) => e.id === p.aimId && e.hp > 0)
        if (t) p.yaw = atan2(t.x - p.x, t.z - p.z)
      }
      this.strike(p, J, n0, n1)
      if (n1 >= FREE_AT) { p.state = 'idle'; this.endSwing(p) }
    }
    // 走動
    if (p.state === 'idle') {
      const speed = J.speed * (p.haste > 0 ? 1.35 : 1)
      const k = 1 - Math.exp(-18 * dt)
      p.vx += (mx * speed - p.vx) * k; p.vz += (mz * speed - p.vz) * k
      if (mx || mz) p.yaw += clamp(wrap(atan2(mx, mz) - p.yaw), -14 * dt, 14 * dt)
      this.movePlayer(p, p.vx * dt, p.vz * dt)
      want = hypot(p.vx, p.vz) / J.speed
    } else { p.vx = 0; p.vz = 0 }
    // 擊退
    if (p.kx || p.kz) {
      this.movePlayer(p, p.kx * dt, p.kz * dt)
      const f = Math.exp(-9 * dt); p.kx *= f; p.kz *= f
      if (hypot(p.kx, p.kz) < 0.05) p.kx = p.kz = 0
    }
    // 步相以碰撞後的實際位移累積；被擋住時腳步停下
    const moved = hypot(p.x - before.x, p.z - before.z)
    if (p.state === 'idle') {
      p.step += (moved / 2.094) * TAU
      want = min(want, moved / (J.speed * dt) + 0.02)
    }
    p.gait += (clamp(want, 0, 1.2) - p.gait) * (1 - Math.exp(-12 * dt))
    if (p.gait < 0.01) p.gait = 0
  }
  movePlayer(p, dx, dz) {
    const n = max(1, Math.ceil(hypot(dx, dz) / 0.12))
    for (let i = 0; i < n; i++) { p.x += dx / n; p.z += dz / n; resolve(p, PLAYER_R) }
  }
  // 出手時的輔助瞄準：在 range 內、與面向夾角小於 cone 的最近敵人，且不能隔著障礙
  aimTarget(p, range, cone) {
    let best = null, bd = 1e9
    for (const e of this.enemies) {
      if (e.state === 'spawn') continue
      const d = hypot(e.x - p.x, e.z - p.z)
      if (d > range + e.def.r || d >= bd) continue
      if (abs(wrap(atan2(e.x - p.x, e.z - p.z) - p.yaw)) > cone) continue
      if (segmentBlocked(p.x, p.z, e.x, e.z)) continue
      best = e; bd = d
    }
    return best
  }
  // 依職業在動畫的接觸時間結算。n0、n1 為這一格前後的正規化時間。
  strike(p, J, n0, n1) {
    const fx = sin(p.yaw), fz = cos(p.yaw), bonus = p.tracking ? 1.5 : 1
    const crossed = n0 < J.contact && n1 >= J.contact
    if (p.job === 0) {
      // 劍士：刀刃在 0.40 至 0.56 間由左向右掃過，逐格比對方位角；每刀對同一敵人只結算一次
      if (n1 <= J.from || n0 >= J.to) return
      const a0 = swordAz(max(n0, J.from)), a1 = swordAz(min(n1, J.to))
      for (const e of this.enemies) {
        if (p.hitSet.has(e.id) || e.state === 'spawn') continue
        const dx = e.x - p.x, dz = e.z - p.z, d = hypot(dx, dz)
        if (d > J.reach + e.def.r) continue
        const pad = Math.asin(min(1, e.def.r / max(d, e.def.r)))
        const b = wrap(atan2(dx, dz) - p.yaw)
        if (b < a0 - pad || b > a1 + pad) continue
        if (this.coverBetween(p, e)) { p.hitSet.add(e.id); continue }
        p.hitSet.add(e.id)
        this.hurtEnemy(e, J.dmg * bonus, p, { kb: 3.5, stag: 0.22 })
      }
    } else if (p.job === 1 && crossed) {
      // 重錘衛：錘頭落在身前，落點周圍一圈
      const cx = p.x + fx * J.ahead, cz = p.z + fz * J.ahead
      this.emit({ k: 'slam', x: r3(cx), z: r3(cz), r: J.radius })
      for (const e of this.enemies) {
        if (e.state === 'spawn' || hypot(e.x - cx, e.z - cz) > J.radius + e.def.r) continue
        if (this.coverBetween(p, e)) continue
        this.hurtEnemy(e, J.dmg * bonus, p, { kb: 6, stag: 0.5, fromX: cx, fromZ: cz })
      }
    } else if (p.job === 2 && crossed) {
      // 星術師：此刻星彈離杖，之後由投射物自己判定
      const t = p.tracking ? this.enemies.find((e) => e.id === p.aimId && e.hp > 0) : null
      this.shots.push({
        id: this.nextId++, kind: 'bolt', x: p.x + fx * 0.75, z: p.z + fz * 0.75, vx: fx * J.boltSpeed, vz: fz * J.boltSpeed,
        life: J.range / J.boltSpeed, owner: p.id, dmg: J.dmg * bonus, homing: t ? t.id : 0,
      })
      p.resolved = true // 是否命中交給星彈回報
      this.emit({ k: 'cast', id: p.id })
    } else if (p.job === 3) {
      // 槍騎士：接觸前向前踏步，接觸時沿直線貫穿；槍尖被障礙擋住就到此為止
      const s0 = smooth((n0 - 0.3) / (J.contact - 0.3)), s1 = smooth((n1 - 0.3) / (J.contact - 0.3))
      if (s1 > s0) this.movePlayer(p, fx * (s1 - s0) * J.lunge, fz * (s1 - s0) * J.lunge)
      if (!crossed) return
      let len = J.length
      for (let s = 0.2; s <= J.length; s += 0.1) if (pointBlocked(p.x + fx * s, p.z + fz * s, 0)) { len = s; this.emit({ k: 'block', x: r3(p.x + fx * s), z: r3(p.z + fz * s) }); break }
      for (const e of this.enemies) {
        if (e.state === 'spawn') continue
        const dx = e.x - p.x, dz = e.z - p.z
        const along = dx * fx + dz * fz, side = abs(dx * fz - dz * fx)
        if (along < -e.def.r || along > len + e.def.r || side > J.width + e.def.r) continue
        this.hurtEnemy(e, J.dmg * bonus, p, { kb: 4, stag: 0.2 })
      }
    }
    if (p.job !== 0 && crossed && p.job !== 2) this.endSwing(p)
  }
  // 近戰不可隔柱傷人：玩家到敵人邊緣之間若有障礙就擋下
  coverBetween(p, e) {
    const d = hypot(e.x - p.x, e.z - p.z) || 1e-6, k = max(0, d - e.def.r) / d
    const o = segmentBlocked(p.x, p.z, p.x + (e.x - p.x) * k, p.z + (e.z - p.z) * k)
    if (o) this.emit({ k: 'block', x: r3(o.x), z: r3(o.z) })
    return !!o
  }
  // 一次出手結算完畢：人族連擊計數
  endSwing(p) {
    if (p.resolved) return
    p.resolved = true
    this.comboResult(p, p.landed)
  }
  comboResult(p, landed) {
    if (!landed) { p.combo = 0; return }
    p.combo++
    if (p.race === 0 && p.combo % 3 === 0 && p.state !== 'down') { // 人族：連續第三次命中回復體力
      p.hp = min(p.maxHp, p.hp + 6)
      this.emit({ k: 'buff', id: p.id, what: 'heal', x: r3(p.x), z: r3(p.z) })
    }
  }
  hurtEnemy(e, dmg, p, { kb = 0, stag = 0, fromX, fromZ } = {}) {
    if (e.hp <= 0 || e.state === 'spawn' || e.invuln) return false
    if (e.state === 'dazed') dmg *= 1.5
    dmg = round(dmg)
    e.hp -= dmg; e.flash = 0.25
    if (p) { p.dealt += dmg; p.landed = true }
    const ox = fromX ?? (p ? p.x : e.x), oz = fromZ ?? (p ? p.z : e.z)
    const d = hypot(e.x - ox, e.z - oz) || 1
    if (!e.def.boss && !e.def.elite) {
      e.kx += ((e.x - ox) / d) * kb; e.kz += ((e.z - oz) / d) * kb
      // 一般敵人受擊會中斷蓄勢；突進中與暈眩中不變
      if (stag && e.state !== 'charge' && e.state !== 'dazed') { e.stag = max(e.stag, stag); if (e.state !== 'chase') { e.state = 'chase'; e.t = 0 } }
    }
    this.emit({ k: 'hit', who: 'e', id: e.id, x: r3(e.x), z: r3(e.z), dmg, big: dmg >= 40 })
    if (e.hp <= 0) {
      if (p) p.kills++
      this.hazards = this.hazards.filter((h) => h.owner !== e.id)
      this.emit({ k: 'die', id: e.id, type: e.type, x: r3(e.x), z: r3(e.z) })
    }
    return true
  }
  // 回傳 'hit'、'dodged'（無敵幀閃過，算完美閃避）或 'none'
  hurtPlayer(p, dmg, fromX, fromZ) {
    if (p.state === 'down') return 'none'
    if (p.state === 'dodge' && p.dodgeT >= DODGE.iFrom && p.dodgeT <= DODGE.iTo) {
      if (!p.perfect) {
        p.perfect = true
        if (p.race === 1) p.homing = true // 森精靈：下一擊追蹤目標
        this.emit({ k: 'perfect', id: p.id, x: r3(p.x), z: r3(p.z) })
      }
      return 'dodged'
    }
    if (p.inv > 0) return 'none'
    if (this.opts.invincible) return 'none'
    const heavy = dmg >= HEAVY
    if (p.race === 3 && heavy && !p.dragonUsed) { // 龍裔：首次重擊減半並獲得護盾
      p.dragonUsed = true; dmg *= 0.5; p.shield = 30; p.shieldT = 10
      this.emit({ k: 'buff', id: p.id, what: 'shield', x: r3(p.x), z: r3(p.z) })
    } else if (p.shield > 0) { const a = min(p.shield, dmg); p.shield -= a; dmg -= a }
    dmg = round(dmg)
    p.hp -= dmg; p.inv = 0.7; p.combo = 0
    const d = hypot(p.x - fromX, p.z - fromZ) || 1, kb = heavy ? 7 : 4
    p.kx = ((p.x - fromX) / d) * kb; p.kz = ((p.z - fromZ) / d) * kb
    this.emit({ k: 'hit', who: 'p', id: p.id, x: r3(p.x), z: r3(p.z), dmg, big: heavy })
    if (p.hp <= 0) {
      p.hp = 0; p.state = 'down'; p.atkT = -1; p.dodgeT = -1; p.revive = 0; p.kx = p.kz = 0
      this.emit({ k: 'down', id: p.id, x: r3(p.x), z: r3(p.z) })
    } else if (dmg > 0) { p.state = 'hurt'; p.hurtT = heavy ? 0.4 : 0.25; p.atkT = -1; p.dodgeT = -1 }
    return 'hit'
  }

  // ----- 敵人 -----
  pickTarget(e) {
    let best = null, bd = 1e9
    for (const p of this.players.values()) {
      if (p.state === 'down') continue
      const d = hypot(p.x - e.x, p.z - e.z) - (p.id === e.target ? 1 : 0) // 黏著原目標
      if (d < bd) { bd = d; best = p }
    }
    e.target = best ? best.id : null
    return best
  }
  moveEnemy(e, dx, dz) {
    const n = max(1, Math.ceil(hypot(dx, dz) / 0.15))
    let hit = 0
    for (let i = 0; i < n; i++) { e.x += dx / n; e.z += dz / n; hit = max(hit, resolve(e, e.def.r)) }
    return hit
  }
  // 朝目標移動：直線暢通就直走，否則走 A* 路徑上最遠的可見節點
  seek(e, tx, tz, speed, dt) {
    const nav = getNav(e.def.r)
    if (e.ghost) {
      // 被擊退或突進後卡進比身體窄的夾縫：角靈是飄浮的靈體，直接滑回最近的空地
      const gd = hypot(e.ghost[0] - e.x, e.ghost[1] - e.z), gs = min(speed * dt, gd)
      if (gd < 0.05) e.ghost = null
      else { e.x += ((e.ghost[0] - e.x) / gd) * gs; e.z += ((e.ghost[1] - e.z) / gd) * gs }
      return
    }
    const sx = e.x, sz = e.z
    let gx = tx, gz = tz
    e.repath -= dt
    if (nav.clear(e.x, e.z, tx, tz)) e.path = null
    else {
      if (!e.path || e.repath <= 0) { e.path = nav.find(e.x, e.z, tx, tz); e.repath = 0.35 + this.rand() * 0.15 }
      if (e.path && e.path.length) {
        let i = e.path.length - 1
        for (; i > 0; i--) if (nav.clear(e.x, e.z, e.path[i][0], e.path[i][1])) break
        if (i > 0) e.path.splice(0, i)
        if (e.path.length > 1 && hypot(e.path[0][0] - e.x, e.path[0][1] - e.z) < 0.2) e.path.shift()
        gx = e.path[0][0]; gz = e.path[0][1]
      }
    }
    const d = hypot(gx - e.x, gz - e.z)
    if (d < 0.02) return
    e.yaw += clamp(wrap(atan2(gx - e.x, gz - e.z) - e.yaw), -8 * dt, 8 * dt)
    const s = min(speed * dt, d)
    this.moveEnemy(e, ((gx - e.x) / d) * s, ((gz - e.z) / d) * s)
    // 每半秒檢查一次淨位移（夾縫裡會被來回推擠，單看一格會誤判成有在動）
    if (!e.probe || this.time - e.probe.t > 0.75) e.probe = { x: sx, z: sz, t: this.time }
    else if (this.time - e.probe.t >= 0.5) {
      if (hypot(e.x - e.probe.x, e.z - e.probe.z) < speed * 0.1) {
        const c = nav.nearestFree(e.x, e.z)
        if (c) e.ghost = [GX0 + (c[0] + 0.5) * CELL, GZ0 + (c[1] + 0.5) * CELL]
        e.path = null
      }
      e.probe = null
    }
  }
  face(e, p, rate, dt) { e.yaw += clamp(wrap(atan2(p.x - e.x, p.z - e.z) - e.yaw), -rate * dt, rate * dt) }
  setState(e, s) { e.state = s; e.t = 0 }
  touch(e, p, pad = 0.08) { return hypot(p.x - e.x, p.z - e.z) < e.def.r + PLAYER_R + pad }
  updateEnemy(e, dt) {
    const def = e.def
    e.t += dt; e.cd -= dt; e.flash = max(0, e.flash - dt)
    if (e.kx || e.kz) {
      this.moveEnemy(e, e.kx * dt, e.kz * dt)
      const f = Math.exp(-8 * dt); e.kx *= f; e.kz *= f
      if (hypot(e.kx, e.kz) < 0.05) e.kx = e.kz = 0
    }
    if (e.state === 'spawn') { if (e.t >= 0.9) this.setState(e, 'chase'); return }
    if (e.stag > 0) { e.stag -= dt; return }
    const tgt = this.pickTarget(e)
    if (!tgt) return
    const d = hypot(tgt.x - e.x, tgt.z - e.z)
    if (def.elite || def.boss) return this.updateBig(e, tgt, d, dt)

    switch (e.state) {
      case 'chase': {
        if (e.type === 'lamp') {
          const sight = !segmentBlocked(e.x, e.z, tgt.x, tgt.z, 0.12)
          if (sight && e.cd <= 0 && d < 8) { this.setState(e, 'cast'); break }
          if (!sight || d > 6) this.seek(e, tgt.x, tgt.z, def.speed, dt) // 沒有視線就繞出來
          else if (d < 3) { // 被貼近就後撤
            this.face(e, tgt, 8, dt)
            this.moveEnemy(e, ((e.x - tgt.x) / d) * def.speed * dt, ((e.z - tgt.z) / d) * def.speed * dt)
          } else this.face(e, tgt, 6, dt)
          break
        }
        if (d < def.r + PLAYER_R + 0.55 && e.cd <= 0) { this.setState(e, 'windup'); break }
        if (e.type === 'charger' && e.cd <= 0 && d > 2.2 && d < 6 && getNav(def.r).clear(e.x, e.z, tgt.x, tgt.z)) {
          this.setState(e, 'aim')
          this.hazards.push({ id: this.nextId++, kind: 'line', owner: e.id, x: e.x, z: e.z, yaw: e.yaw, len: 7, w: def.r * 2, t: 0, dur: 0.75 })
          break
        }
        if (d > def.r + PLAYER_R + 0.2) this.seek(e, tgt.x, tgt.z, def.speed, dt)
        else this.face(e, tgt, 8, dt)
        break
      }
      case 'windup': // 近身啃咬的起手
        if (e.t < 0.2) this.face(e, tgt, 10, dt)
        if (e.t >= 0.35) { this.setState(e, 'lunge'); e.hitSet = new Set() }
        break
      case 'lunge':
        this.moveEnemy(e, sin(e.yaw) * 6.5 * dt, cos(e.yaw) * 6.5 * dt)
        this.strikePlayers(e, def.bite, 0.1)
        if (e.t >= 0.2) { this.setState(e, 'recover'); e.cd = 0.9 + this.rand() * 0.4 }
        break
      case 'aim': // 赤角靈壓低雙角，前 0.5 秒還會修正方向
        if (e.t < 0.5) this.face(e, tgt, 5, dt)
        if (e.t >= 0.75) { this.setState(e, 'charge'); e.hitSet = new Set(); e.moved = 0 }
        break
      case 'charge': {
        const want = 9.5 * dt, bx = e.x, bz = e.z
        const hit = this.moveEnemy(e, sin(e.yaw) * want, cos(e.yaw) * want)
        const went = (e.x - bx) * sin(e.yaw) + (e.z - bz) * cos(e.yaw)
        e.moved += went
        this.strikePlayers(e, def.charge, 0.12)
        if (hit && went < want * 0.5) {
          // 撞上障礙物（燈座、樹、岩石、門柱）會暈眩；撞到場邊只是停下
          if (hit === 2) { this.setState(e, 'dazed'); this.emit({ k: 'bonk', x: r3(e.x), z: r3(e.z) }) }
          else { this.setState(e, 'recover') }
          e.cd = 2.2 + this.rand() * 0.8
        } else if (e.t >= 0.75) { this.setState(e, 'recover'); e.cd = 2.2 + this.rand() * 0.8 }
        break
      }
      case 'dazed': if (e.t >= 1.6) this.setState(e, 'chase'); break
      case 'recover': if (e.t >= 0.65) this.setState(e, 'chase'); break
      case 'cast': // 燈角靈聚火後吐出火彈
        this.face(e, tgt, 6, dt)
        if (e.t >= 0.8) {
          const a = e.yaw
          this.shots.push({ id: this.nextId++, kind: 'ember', x: e.x + sin(a) * (def.r + 0.1), z: e.z + cos(a) * (def.r + 0.1), vx: sin(a) * 6, vz: cos(a) * 6, life: 2.2, owner: e.id, dmg: def.ember })
          this.setState(e, 'recover'); e.cd = 2.2 + this.rand() * 0.9
        }
        break
    }
  }
  strikePlayers(e, dmg, pad) {
    for (const p of this.players.values()) {
      if (e.hitSet.has(p.id) || !this.touch(e, p, pad)) continue
      const res = this.hurtPlayer(p, dmg, e.x, e.z)
      if (res !== 'none') e.hitSet.add(p.id)
    }
  }
  // 護法角靈與落楓劍聖：以「招式序列」驅動，每一步都有地面預兆
  updateBig(e, tgt, d, dt) {
    const def = e.def, boss = !!def.boss
    if (boss && !e.p2 && e.hp <= e.maxHp * 0.5) {
      // 第二階段：震退周圍、召來小角靈，之後加入落楓亂舞
      e.p2 = true; e.seq = [{ kind: 'roar', dur: 1.1 }]; e.step = null; e.state = 'seq'
      this.hazards = this.hazards.filter((h) => h.owner !== e.id)
      this.emit({ k: 'phase', id: e.id })
    }
    if (e.state !== 'seq') {
      e.rainCd -= dt
      if (e.cd <= 0) {
        const fan = (dur, turn, track) => ({ kind: 'fan', dur, turn, track, arc: boss ? 2.1 : 1.9, r: boss ? 3.4 : 3.0, dmg: boss ? 24 : 20 })
        if (boss && e.p2 && e.rainCd <= 0) { e.seq = [{ kind: 'rain', dur: 2.4 }, { kind: 'wait', dur: 0.6 }]; e.rainCd = 10 }
        else if (boss && d > 4.2 && getNav(def.r).clear(e.x, e.z, tgt.x, tgt.z)) {
          e.seq = [{ kind: 'dash', dur: 0.7, len: 8, speed: 14, dmg: 20 }]
          if (e.p2) e.seq.push(fan(0.5, 0, 0.25))
          e.seq.push({ kind: 'wait', dur: 1.0 })
        } else if (d < (boss ? 2.7 : 2.4)) {
          // 扇形斬；首領必接回身斬，護法在背後有人或隨機時才接
          e.seq = [fan(boss ? 0.8 : 0.9, 0, 0.45)]
          const behind = [...this.players.values()].some((p) => p.state !== 'down' && hypot(p.x - e.x, p.z - e.z) < 3.4 && abs(wrap(atan2(p.x - e.x, p.z - e.z) - e.yaw)) > 1.9)
          if (boss || behind || this.rand() < 0.35) e.seq.push(fan(boss ? 0.55 : 0.65, PI, 0))
          if (boss && e.p2) e.seq.push(fan(0.45, PI, 0))
          e.seq.push({ kind: 'wait', dur: boss ? 1.1 : 1.0 })
        }
        if (e.seq) { e.state = 'seq'; e.step = null }
      }
      if (e.state !== 'seq') {
        const sp = def.speed * (e.p2 ? 1.25 : 1)
        if (d > def.r + PLAYER_R + 0.9) this.seek(e, tgt.x, tgt.z, sp, dt)
        else this.face(e, tgt, 5, dt)
        return
      }
    }
    // 執行序列
    if (!e.step) {
      e.step = e.seq.shift()
      if (!e.step) { e.seq = null; this.setState(e, 'chase'); e.cd = boss ? (e.p2 ? 0.35 : 0.6) : 0.8; return }
      e.t = 0
      const s = e.step
      if (s.kind === 'fan') {
        e.yaw = wrap(e.yaw + s.turn)
        this.hazards.push({ id: this.nextId++, kind: 'fan', owner: e.id, x: e.x, z: e.z, yaw: e.yaw, r: s.r, arc: s.arc, t: 0, dur: s.dur })
      } else if (s.kind === 'dash') {
        this.face(e, tgt, 99, 1)
        this.hazards.push({ id: this.nextId++, kind: 'line', owner: e.id, x: e.x, z: e.z, yaw: e.yaw, len: s.len, w: 1.3, t: 0, dur: s.dur })
      } else if (s.kind === 'roar') {
        e.invuln = true
        for (const p of this.players.values()) {
          const pd = hypot(p.x - e.x, p.z - e.z) || 1
          if (pd < 3.6 && p.state !== 'down') { p.kx = ((p.x - e.x) / pd) * 9; p.kz = ((p.z - e.z) / pd) * 9 }
        }
        const n = 2 + max(0, this.players.size - 1)
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + 0.6, q = { x: e.x + sin(a) * 2.2, z: e.z + cos(a) * 2.2 }
          resolve(q, ENEMY.imp.r)
          this.enemies.push({ id: this.nextId++, type: 'imp', def: ENEMY.imp, x: q.x, z: q.z, yaw: a, kx: 0, kz: 0, hp: ENEMY.imp.hp, maxHp: ENEMY.imp.hp, state: 'spawn', t: 0, cd: 0.5, stag: 0, flash: 0, target: null, path: null, repath: 0, hitSet: null })
        }
        this.emit({ k: 'roar', x: r3(e.x), z: r3(e.z) })
      }
    }
    const s = e.step
    if (s.kind === 'fan') {
      if (e.t < s.track) this.face(e, tgt, 4, dt)
      if (e.t >= s.dur) {
        this.emit({ k: 'slash', id: e.id, x: r3(e.x), z: r3(e.z), yaw: r3(e.yaw), r: s.r, arc: s.arc })
        for (const p of this.players.values()) {
          const pd = hypot(p.x - e.x, p.z - e.z)
          if (pd > s.r + PLAYER_R || abs(wrap(atan2(p.x - e.x, p.z - e.z) - e.yaw)) > s.arc / 2) continue
          if (segmentBlocked(e.x, e.z, p.x, p.z)) continue // 躲在燈籠後可擋下
          this.hurtPlayer(p, s.dmg, e.x, e.z)
        }
        e.step = null
      }
    } else if (s.kind === 'dash') {
      if (e.t < s.dur - 0.25) this.face(e, tgt, 5, dt)
      else if (e.t >= s.dur) {
        if (!s.go) { s.go = true; s.left = s.len; e.hitSet = new Set() }
        const want = min(s.speed * dt, s.left), bx = e.x, bz = e.z
        const hit = this.moveEnemy(e, sin(e.yaw) * want, cos(e.yaw) * want)
        const went = (e.x - bx) * sin(e.yaw) + (e.z - bz) * cos(e.yaw)
        s.left -= want
        this.strikePlayers(e, s.dmg, 0.3)
        if (s.left <= 0.01 || (hit && went < want * 0.5)) e.step = null
      }
    } else if (s.kind === 'rain') {
      // 落楓亂舞：分三波在每位玩家腳下落下葉刃
      for (const at of [0, 0.6, 1.2]) if (e.t >= at && e.t - dt < at)
        for (const p of this.players.values()) if (p.state !== 'down')
          this.hazards.push({ id: this.nextId++, kind: 'circle', owner: 0, x: p.x + p.vx * 0.3, z: p.z + p.vz * 0.3, r: 1.25, t: 0, dur: 0.95, dmg: 16 })
      if (e.t >= s.dur) e.step = null
    } else if (e.t >= s.dur) { e.invuln = false; e.step = null }
  }
  // 敵人互相推開；被玩家擋住時由敵人讓位
  separate() {
    const es = this.enemies
    for (let i = 0; i < es.length; i++) {
      const a = es[i]
      const rush = a.state === 'charge' || a.state === 'lunge' || (a.step && a.step.kind === 'dash')
      for (let j = i + 1; j < es.length; j++) {
        const b = es[j], dx = b.x - a.x, dz = b.z - a.z, rr = a.def.r + b.def.r, d = hypot(dx, dz)
        if (d >= rr) continue
        const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0, k = (rr - d) * 0.5
        const wa = a.def.boss || a.def.elite ? 0.2 : 1, wb = b.def.boss || b.def.elite ? 0.2 : 1
        a.x -= nx * k * wa; a.z -= nz * k * wa; b.x += nx * k * wb; b.z += nz * k * wb
      }
      if (!rush) for (const p of this.players.values()) {
        if (p.state === 'down') continue
        const dx = a.x - p.x, dz = a.z - p.z, rr = a.def.r + PLAYER_R, d = hypot(dx, dz)
        if (d >= rr || d < 1e-6) continue
        a.x += (dx / d) * (rr - d); a.z += (dz / d) * (rr - d)
      }
      if (!a.ghost) resolve(a, a.def.r)
    }
  }
  updateShots(dt) {
    for (const s of this.shots) {
      if (s.homing) { // 森精靈追擊的星彈會轉向目標
        const t = this.enemies.find((e) => e.id === s.homing && e.hp > 0)
        if (t) { const sp = hypot(s.vx, s.vz), a = atan2(s.vx, s.vz) + clamp(wrap(atan2(t.x - s.x, t.z - s.z) - atan2(s.vx, s.vz)), -6 * dt, 6 * dt); s.vx = sin(a) * sp; s.vz = cos(a) * sp }
      }
      s.x += s.vx * dt; s.z += s.vz * dt; s.life -= dt
      const owner = this.players.get(s.owner)
      if (pointBlocked(s.x, s.z, 0.1) || !inArea(s.x, s.z, -0.6)) {
        s.life = -1; this.emit({ k: 'block', x: r3(s.x), z: r3(s.z) })
        if (s.kind === 'bolt' && owner) this.comboResult(owner, false)
        continue
      }
      if (s.kind === 'bolt') {
        const hit = this.enemies.find((e) => e.state !== 'spawn' && e.hp > 0 && hypot(e.x - s.x, e.z - s.z) < e.def.r + 0.22)
        if (hit) {
          const J = JOB[2]
          if (owner) owner.landed = false
          this.hurtEnemy(hit, s.dmg, owner, { kb: 3, stag: 0.2, fromX: s.x - s.vx, fromZ: s.z - s.vz })
          for (const e of this.enemies) if (e !== hit && e.hp > 0 && hypot(e.x - s.x, e.z - s.z) < J.splashR + e.def.r) this.hurtEnemy(e, J.splash, owner, { kb: 2, fromX: s.x, fromZ: s.z })
          if (owner) this.comboResult(owner, true)
          this.emit({ k: 'burst', x: r3(s.x), z: r3(s.z) })
          s.life = -1
        } else if (s.life <= 0 && owner) this.comboResult(owner, false)
      } else {
        for (const p of this.players.values()) {
          if (hypot(p.x - s.x, p.z - s.z) > PLAYER_R + 0.2) continue
          const res = this.hurtPlayer(p, s.dmg, s.x - s.vx, s.z - s.vz)
          if (res === 'hit') { s.life = -1; break }
        }
      }
    }
    this.shots = this.shots.filter((s) => s.life > 0)
  }
  updateHazards(dt) {
    for (const h of this.hazards) {
      h.t += dt
      if (h.owner) {
        const e = this.enemies.find((q) => q.id === h.owner)
        if (e) { h.x = e.x; h.z = e.z; h.yaw = e.yaw }
      } else if (h.kind === 'circle' && h.t >= h.dur) {
        this.emit({ k: 'slam', x: r3(h.x), z: r3(h.z), r: h.r, foe: true })
        for (const p of this.players.values()) if (hypot(p.x - h.x, p.z - h.z) < h.r + PLAYER_R * 0.5) this.hurtPlayer(p, h.dmg, h.x, h.z)
      }
    }
    this.hazards = this.hazards.filter((h) => h.t < h.dur)
  }

  // ----- 輸出給畫面或連線的狀態 -----
  snapshot() {
    const st = this.realm.stages[this.stage]
    const out = {
      phase: this.phase, time: r3(this.time), pt: r3(this.pt), journey: this.journey,
      realm: this.realm.name, stage: this.stage, stages: this.realm.stages.length, stageName: st.name, hint: st.hint, boss: !!st.boss,
      wave: this.wave, waves: st.waves.length,
      players: [...this.players.values()].map((p) => ({
        id: p.id, slot: p.slot, name: p.name, race: p.race, job: p.job, x: r3(p.x), z: r3(p.z), yaw: r3(p.yaw),
        hp: p.hp, maxHp: p.maxHp, shield: round(p.shield), state: p.state,
        swing: p.atkT < 0 ? -1 : r3(p.atkT / JOB[p.job].scale), dodge: r3(p.dodgeT), gait: r3(p.gait), step: r3(p.step),
        cd: r3(p.dodgeCd / DODGE.cd), haste: p.haste > 0, homing: p.homing, combo: p.combo, inv: p.inv > 0, revive: r3(p.revive),
        dealt: p.dealt, kills: p.kills,
      })),
      enemies: this.enemies.map((e) => ({
        id: e.id, type: e.type, x: r3(e.x), z: r3(e.z), yaw: r3(e.yaw), hp: max(0, e.hp), maxHp: e.maxHp,
        state: e.state === 'seq' && e.step ? e.step.kind : e.state, t: r3(e.t), dur: e.step ? e.step.dur : 0,
        go: !!(e.step && e.step.go), flash: e.flash > 0, p2: !!e.p2, stag: e.stag > 0,
      })),
      shots: this.shots.map((s) => ({ id: s.id, kind: s.kind, x: r3(s.x), z: r3(s.z), vx: r3(s.vx), vz: r3(s.vz) })),
      hazards: this.hazards.map((h) => ({ id: h.id, kind: h.kind, x: r3(h.x), z: r3(h.z), yaw: r3(h.yaw || 0), r: h.r, arc: h.arc, len: h.len, w: h.w, p: r3(h.t / h.dur) })),
      events: this.events,
    }
    this.events = []
    return out
  }
}
