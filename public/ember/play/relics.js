// Combat-only relics. Timers use simulation ticks. Cosmetics are snapshots, never hit sources.
export const wonders = {
  comet: ['巡天珠', '每 4 秒向 8 公尺內最近的可見敵人發射追蹤法球，造成 32 傷害。'],
  lotus: ['千瓣輪', '每出手 5 次，向八方射出飛刃，每刃 14 傷害。貼身容易命中多刃。'],
  storm: ['雷公籽', '每 5 秒有 40% 機率落下一顆雷籽。任一隊員拾取後，對周圍 3.5 公尺敵人造成 48 傷害。'],
  sundial: ['借時露', '每 6 秒有 45% 機率凝出時露。拾取者大招冷卻減 4 秒，立即重置閃身。'],
  drum: ['同心鼓', '每出手 6 次，自身與 4 公尺內的隊友獲得 10 點護盾。'],
  kite: ['避矢鳶', '自動攔截身邊 2.5 公尺內一發敵方火彈、冰彈或砲彈，冷卻 3 秒。'],
  frost: ['霜踏簪', '完美閃避後震出冰刺，對 3 公尺內敵人造成 26 傷害，可打斷的普通敵人硬直 1 秒。'],
  well: ['沉星錨', '每 6 秒牽引 4 公尺內的普通敵人，造成 18 傷害。菁英與首領只受到傷害。'],
}
const { hypot, sin, cos, PI } = Math
const dist = (a, b) => hypot(a.x - b.x, a.z - b.z)
const alive = (e) => e.hp > 0 && !e.def.prop && e.state !== 'spawn' && !e.invuln
const equipped = (p, key) => p.bag.items.includes(key)
function spawn(s, p, key, kind, at, r, life, extra = {}) {
  s.artifacts.push({
    id: s.nextId++,
    owner: p.id,
    key,
    kind,
    x: at.x,
    z: at.z,
    r,
    life,
    max: life,
    ...extra,
  })
}
function burst(s, p, key, r, at = p) {
  spawn(s, p, key, 'burst', at, r, 0.56)
  const feedback = {
    drum: ['同心護盾', 'shieldRaise'],
    kite: ['攔截', 'block'],
    sundial: ['時露・閃身就緒', 'pickup'],
    storm: ['雷擊', 'snap'],
  }
  if (feedback[key]) {
    const [text, cue] = feedback[key]
    s.emit({ k: 'wild', x: at.x, z: at.z, text, cue })
  }
}
function wave(s, p, key, r, damage) {
  burst(s, p, key, r)
  for (const e of s.enemies) {
    if (!alive(e) || dist(p, e) > r + e.def.r || s.shielded(p.x, p.z, e)) continue
    const mob = !e.def.boss && !e.def.elite && !e.def.still
    s.hurtEnemy(e, damage, p, {
      artifact: true,
      quiet: true,
      kb: mob && key === 'well' ? -12 : 0,
      stag: mob && key === 'frost' ? 1 : 0,
      fromX: p.x,
      fromZ: p.z,
    })
  }
}
function shoot(s, p, key, angle, target) {
  spawn(s, p, key, 'shot', p, 0.18, key === 'lotus' ? 0.5 : 1.2, { angle, target })
}
export function perfect(s, p) {
  if (equipped(p, 'frost')) wave(s, p, 'frost', 3, 26)
}
export function attack(s, p, barrier, blocked) {
  if (s.phase !== 'fight') return
  if (equipped(p, 'lotus') && ++p.charge.lotus % 5 === 0) {
    for (let i = 0; i < 8; i++) shoot(s, p, 'lotus', p.yaw + (i * PI) / 4)
  }
  if (equipped(p, 'drum') && ++p.charge.drum % 6 === 0) {
    burst(s, p, 'drum', 4)
    for (const q of s.alive()) if (dist(p, q) <= 4 && !blocked(p.x, p.z, q.x, q.z)) barrier(q, 10)
  }
}
export function charge() {
  return { lotus: 0, drum: 0, comet: 4, well: 6, storm: 5, sundial: 6, kite: 0 }
}
function drop(s, p, key, resolve, blocked) {
  if (s.artifacts.some((a) => a.kind === 'drop' && a.owner === p.id && a.key === key)) return
  if (s.relicRand() >= (key === 'storm' ? 0.4 : 0.45)) return
  for (let i = 0; i < 12; i++) {
    const a = s.relicRand() * 2 * PI,
      d = 1.5 + s.relicRand() * 2.2,
      at = { x: p.x + sin(a) * d, z: p.z + cos(a) * d }
    if (
      resolve(at, 0.42) ||
      blocked(p.x, p.z, at.x, at.z, 0.25) ||
      s.artifacts.some((q) => q.kind === 'drop' && dist(at, q) < 1)
    )
      continue
    spawn(s, p, key, 'drop', at, 0.66, 5)
    s.emit({
      k: 'wild',
      x: at.x,
      z: at.z,
      text: key === 'storm' ? '拾取・雷擊' : '拾取・減冷卻',
      cue: 'spawn',
    })
    break
  }
}
function trigger(s, p, key, resolve, blocked) {
  const c = p.charge
  if (key === 'comet') {
    let target,
      best = 8
    for (const e of s.enemies) {
      if (!alive(e) || dist(p, e) > best || s.shielded(p.x, p.z, e)) continue
      best = dist(p, e)
      target = e
    }
    if (!target) return
    shoot(s, p, key, Math.atan2(target.x - p.x, target.z - p.z), target.id)
  } else if (key === 'kite') {
    const i = s.shots.findIndex(
      (q) =>
        q.life > 0 &&
        ['ember', 'frost', 'cannon'].includes(q.kind) &&
        dist(q, p) <= 2.5 &&
        !blocked(p.x, p.z, q.x, q.z),
    )
    if (i < 0) return
    const [q] = s.shots.splice(i, 1)
    burst(s, p, key, 1.1, q)
  } else if (key === 'well') wave(s, p, key, 4, 18)
  else drop(s, p, key, resolve, blocked)
  c[key] = { comet: 4, kite: 3, well: 6, storm: 5, sundial: 6 }[key]
}
export function tick(s, dt, resolve, blocked) {
  for (const p of s.alive())
    for (const key of p.bag.items) {
      if (!Object.hasOwn(wonders, key) || ['lotus', 'drum', 'frost'].includes(key)) continue
      p.charge[key] -= dt
      if (p.charge[key] < 1e-8) trigger(s, p, key, resolve, blocked)
    }
  for (const a of [...s.artifacts]) {
    a.life -= dt
    // An ally who collected a drop can own the burst without equipping the relic.
    if (a.kind === 'burst') continue
    const owner = s.players.get(a.owner)
    if (!owner || !equipped(owner, a.key)) {
      a.life = 0
      continue
    }
    if (a.kind === 'drop') {
      const q = s.alive().find((p) => dist(p, a) <= a.r && !blocked(p.x, p.z, a.x, a.z))
      if (!q) continue
      a.life = 0
      if (a.key === 'storm') wave(s, q, a.key, 3.5, 48)
      else {
        q.ultReady = Math.max(s.time, (q.ultReady || 0) - 4)
        q.dodgeCd = 0
        burst(s, q, a.key, 1.2)
      }
    } else if (a.kind === 'shot') {
      const target = a.target != null && s.enemies.find((e) => e.id === a.target && alive(e))
      if (target) a.angle = Math.atan2(target.x - a.x, target.z - a.z)
      const x = a.x + sin(a.angle) * dt * 10,
        z = a.z + cos(a.angle) * dt * 10
      if (blocked(a.x, a.z, x, z, 0.09) || resolve({ x, z }, 0.09)) {
        a.life = 0
        continue
      }
      a.x = x
      a.z = z
      const hit = s.enemies.find((e) => alive(e) && dist(e, a) <= e.def.r + a.r && !s.shielded(x, z, e))
      if (hit) {
        a.life = 0
        s.hurtEnemy(hit, a.key === 'comet' ? 32 : 14, owner, { artifact: true, quiet: true })
        burst(s, owner, a.key, 0.72, a)
      }
    }
  }
  s.artifacts = s.artifacts.filter((a) => a.life > 1e-8)
}
export function snapshot(s) {
  return s.phase === 'fight'
    ? s.artifacts.map(({ id, key, kind, x, z, r, life, max, angle }) => ({
        id,
        key,
        kind,
        x,
        z,
        r,
        age: 1 - life / max,
        angle,
      }))
    : []
}
