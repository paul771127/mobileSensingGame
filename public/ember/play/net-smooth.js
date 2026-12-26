// 連線模式的畫面平滑：兩個快照之間內插（別人與敵人），以及自己旅人的走動預測。
// 不依賴瀏覽器；伺服器仍是唯一的裁判，這裡只決定「畫在哪」，不影響傷害與碰撞判定。
const { PI, min, max, hypot, atan2, sin, cos, round, exp, ceil } = Math
const wrap = (a) => a - round(a / (2 * PI)) * 2 * PI
const clamp = (v, a, b) => max(a, min(b, v))

export const INTERP_DELAY = 0.05 // 畫面落後伺服器的秒數：一個半廣播間隔（30 Hz），掉一包也還有東西可內插
const MAX_AHEAD = 1.6 // 快照遲到時最多外插到間隔的幾倍
const KEEP = 5 // 每個對象保留幾個快照的位置
const TELEPORT = 3 // 一次跳超過這個距離就不內插

// ---------- 內插 ----------
export function smoother() {
  const tracks = new Map() // 'p'+id／'e'+id → { s:[{t,x,z,yaw}…由舊到新], seen }
  let clock = null, lastTime = 0, lastAt = 0, stamp = 0, frozen = false
  function feed(key, o, t) {
    let k = tracks.get(key)
    const now = { t, x: o.x, z: o.z, yaw: o.yaw || 0 }
    if (!k) tracks.set(key, (k = { s: [now] }))
    else {
      const last = k.s[k.s.length - 1]
      if (t <= last.t + 1e-6) k.s[k.s.length - 1] = { ...now, t: last.t } // 時間沒前進（暫停、過場）：只更新位置
      else if (hypot(o.x - last.x, o.z - last.z) > TELEPORT) k.s = [now]
      else { k.s.push(now); if (k.s.length > KEEP) k.s.shift() }
    }
    k.seen = stamp
  }
  return {
    // 收到一個快照。at 是本機時間（秒）
    push(state, at) {
      stamp++
      frozen = !!state.paused || !['intro', 'fight', 'clear'].includes(state.phase)
      for (const p of state.players) feed('p' + p.id, p, state.time)
      for (const e of state.enemies) feed('e' + e.id, e, state.time)
      for (const [key, k] of tracks) if (k.seen !== stamp) tracks.delete(key)
      lastTime = state.time; lastAt = at
      if (clock === null) clock = state.time
    },
    // 這一幀要畫的伺服器時間。dt 是這一幀的秒數
    tick(at, dt) {
      if (clock === null) return 0
      if (frozen) return clock - INTERP_DELAY
      const est = lastTime + min(0.25, at - lastAt)
      clock += dt
      const err = est - clock
      clock = Math.abs(err) > 0.3 ? est : clock + err * 0.1 // 封包抖動時慢慢跟上，不讓畫面時間跳動
      return clock - INTERP_DELAY
    },
    // 某個旅人或敵人在 t 時刻的位置；沒有紀錄時回傳 null
    at(kind, id, t) {
      const k = tracks.get(kind + id)
      if (!k) return null
      const s = k.s, n = s.length
      if (n < 2 || t <= s[0].t) return { x: s[0].x, z: s[0].z, yaw: s[0].yaw }
      let i = n - 2 // 找出包含 t 的那一段；比最新的還新就用最後一段外插
      while (i > 0 && s[i].t > t) i--
      const a = s[i], b = s[i + 1]
      const u = clamp((t - a.t) / (b.t - a.t), 0, MAX_AHEAD)
      return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, yaw: a.yaw + wrap(b.yaw - a.yaw) * min(1, u) }
    },
    // 把快照換成要畫的版本：位置換成內插後的；skip 是不要動的旅人（自己，交給預測）
    view(state, t, skip) {
      const move = (kind) => (o) => { if (kind === 'p' && o.id === skip) return o; const q = this.at(kind, o.id, t); return q ? { ...o, x: q.x, z: q.z, yaw: q.yaw } : o }
      return { ...state, players: state.players.map(move('p')), enemies: state.enemies.map(move('e')) }
    },
    reset() { tracks.clear(); clock = null },
  }
}

// ---------- 自己的走動預測 ----------
// 伺服器的位置是「大約 lat 秒前的輸入」算出來的。走動時先照本機輸入走，再拿 lat 秒前的預測位置和伺服器比對，把差距慢慢補回來。
// 出手、閃身、倒地、詠唱（伺服器快照的 ms 為 0）不預測，直接跟伺服器。
const HISTORY = 1 // 保留多久的預測紀錄（秒）
export function predictor({ resolve, radius }) {
  let P = null, id = null, vx = 0, vz = 0, yaw = 0, clock = 0
  let hist = [] // { t, x, z }
  const past = (t) => {
    if (!hist.length) return P
    if (t <= hist[0].t) return hist[0]
    for (let i = hist.length - 1; i >= 0; i--) if (hist[i].t <= t) {
      const a = hist[i], b = hist[i + 1]
      if (!b) return a
      const u = (t - a.t) / (b.t - a.t || 1)
      return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u }
    }
    return hist[0]
  }
  return {
    // me：最新快照裡的自己；inp：這一幀的本機輸入；lat：估計的來回延遲（秒）
    update(me, inp, dt, lat) {
      if (!P || id !== me.id || hypot(P.x - me.x, P.z - me.z) > TELEPORT) { P = { x: me.x, z: me.z }; id = me.id; vx = vz = 0; yaw = me.yaw; hist = [] }
      clock += dt
      const speed = me.ms || 0
      // 和模擬同一套方向規則：體感用連續方向，其餘八方向
      let mx = 0, mz = 0
      const len = hypot(inp.mx, inp.mz)
      if (inp.tilt && len > 0.05) { const n = max(1, len); mx = inp.mx / n; mz = inp.mz / n }
      else if (len > 0.3) { const a = round(atan2(inp.mx, inp.mz) / (PI / 4)) * (PI / 4); mx = sin(a); mz = cos(a) }
      if (speed > 0) {
        const k = 1 - exp(-18 * dt)
        vx += (mx * speed - vx) * k; vz += (mz * speed - vz) * k
        if (mx || mz) yaw += clamp(wrap(atan2(mx, mz) - yaw), -14 * dt, 14 * dt)
        else yaw += wrap(me.yaw - yaw) * (1 - exp(-12 * dt))
        const dx = vx * dt, dz = vz * dt, n = max(1, ceil(hypot(dx, dz) / 0.12))
        for (let i = 0; i < n; i++) { P.x += dx / n; P.z += dz / n; resolve(P, radius) }
      } else { vx = vz = 0; yaw += wrap(me.yaw - yaw) * (1 - exp(-30 * dt)) }
      hist.push({ t: clock, x: P.x, z: P.z })
      while (hist.length > 2 && hist[0].t < clock - HISTORY) hist.shift()
      // 對帳：lat 秒前我預測自己在哪，伺服器現在說我在哪
      const then = past(clock - clamp(lat, 0, HISTORY * 0.8))
      const ex = me.x - then.x, ez = me.z - then.z
      const pull = 1 - exp(-(speed > 0 ? 6 : 20) * dt)
      const cx = ex * pull, cz = ez * pull
      P.x += cx; P.z += cz
      for (const h of hist) { h.x += cx; h.z += cz }
      return { x: P.x, z: P.z, yaw }
    },
    reset() { P = null; hist = [] },
  }
}
