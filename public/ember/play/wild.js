// Shared by local play and the authoritative room. Props participate in weapon
// collision but never gate a wave, grant XP, or count as a boss's crystal.
const { sin, cos, atan2, hypot, PI } = Math
const dist = (a, b) => hypot(a.x - b.x, a.z - b.z)
export const PROP = Object.fromEntries(
  [
    ['chest', '長腳寶箱', 10],
    ['barrel', '火藥桶', 1],
    ['crate', '木箱', 1],
    ['jar', '陶瓶', 1],
  ].map(([key, name, hp]) => [
    key,
    { name, hp, r: 0.38, still: true, prop: true, speed: 0, scale: 1, xp: 0 },
  ]),
)
export const CHEST_CHANCE = 0.12
// 木箱與陶瓶掉補血品的機率；隊上有站著的煉金師（職業 10）時提高（使用者指定）
export const HEART_CHANCE = 0.15
export const ALCHEMIST_HEART = 0.4
export const heartChance = (s) => (s.alive().some((p) => p.job === 10) ? ALCHEMIST_HEART : HEART_CHANCE)
export const labels = { heart: '體力 +10', ruby: '體力 +30', power: '傷害 +5%', life: '體力上限 +20' }
function event(s, o, text, r = 0, cue = 'block') {
  s.emit({ k: 'wild', x: o.x, z: o.z, text, r, cue })
}
export function populate(s, resolve) {
  const rand = s.fieldRand,
    placed = [...s.alive(), ...s.enemies]
  function spawn(type, r) {
    for (let i = 0; i < 90; i++) {
      const q = { x: rand() * 14 - 7, z: rand() * 10 - 5, r }
      if (resolve(q, r + 0.08) || placed.some((o) => dist(o, q) < r + (o.r ?? 1.5) + 0.7)) continue
      placed.push(q)
      if (PROP[type]) {
        const e = s.makeEnemy(type, q.x, q.z, 0)
        Object.assign(e, { state: 'idle', life: 20, turn: 0 })
        s.enemies.push(e)
        if (type === 'chest') event(s, e, '長腳寶箱！20 秒內擊中十次', 0, 'spawn')
      } else s.devices.push({ ...q, id: s.nextId++, type, cd: 2 + rand() * 2, yaw: 0 })
      return
    }
  }
  const traps = ['lava', 'spikes', 'cannon']
  for (let i = 0, n = rand() < 0.45 ? 2 : 1; i < n; i++) {
    const type = traps.splice(Math.floor(rand() * traps.length), 1)[0]
    spawn(type, type === 'lava' ? 1.15 : type === 'spikes' ? 0.95 : 0.45)
  }
  spawn('barrel', 0.4)
  for (let i = 0; i < 3; i++) spawn(rand() < 0.5 ? 'jar' : 'crate', 0.38)
  if (rand() < CHEST_CHANCE) spawn('chest', 0.4)
}
export function hitProp(s, e, p) {
  if (e.fuse > 0) return false
  if (e.type === 'barrel') {
    e.fuse = 0.75
    e.owner = p?.id
    event(s, e, '快躲開！', 0, 'warn')
    return false
  }
  e.hp--
  e.flash = 0.15
  if (e.type === 'chest') event(s, e, '−1')
  if (e.hp <= 0) {
    const type =
      e.type === 'chest'
        ? ['life', 'power', 'ruby'][Math.floor(s.fieldRand() * 3)]
        : s.fieldRand() < heartChance(s)
          ? 'heart'
          : null
    event(s, e, type ? '掉落寶物' : '', 0, 'shatter')
    if (type) s.drops.push({ id: s.nextId++, type, x: e.x, z: e.z })
  }
  // Breaking scenery must not advance attack streaks.
  return false
}
export function collect(s, blocked) {
  s.drops = s.drops.filter((o) => {
    const health = o.type === 'heart' || o.type === 'ruby'
    const p = s
      .alive()
      .find((p) => dist(p, o) < 1 && (!health || p.hp < p.maxHp) && !blocked(p.x, p.z, o.x, o.z))
    if (!p) return true
    const before = p.hp
    if (health) p.hp = Math.min(p.maxHp, p.hp + (o.type === 'heart' ? 10 : 30))
    else if (o.type === 'life') p.maxHp += 20
    else p.power = (p.power || 0) + 1
    event(s, p, health ? '體力 +' + (p.hp - before) : labels[o.type], 0, health ? 'restore' : 'pickup')
    return false
  })
}
function flee(s, e, p, dt, resolve) {
  e.life -= dt
  if (e.life < 1e-7) {
    e.hp = 0
    event(s, e, '寶箱溜走了')
    return
  }
  e.turn -= dt
  if (e.turn <= 0) {
    const away = atan2(e.x - p.x, e.z - p.z) + (s.fieldRand() - 0.5) * 1.9
    e.turn = 0.45 + s.fieldRand() * 0.6
    for (const d of [0, 1, -1, 1.65, -1.65, PI]) {
      e.goal = away + d
      if (!resolve({ x: e.x + sin(e.goal) * 1.2, z: e.z + cos(e.goal) * 1.2 }, 0.42)) break
    }
  }
  const delta = e.goal - e.yaw
  e.yaw += atan2(sin(delta), cos(delta)) * (1 - Math.exp(-dt * 12))
  const speed = e.flash > 0 ? 0.65 : 2.55
  e.x += sin(e.goal) * dt * speed
  e.z += cos(e.goal) * dt * speed
  if (resolve(e, 0.38)) e.turn = 0
}
export function updateField(s, dt, resolve, blocked) {
  const live = s.alive()
  if (!live.length) return
  const nearest = (o) => live.reduce((a, b) => (dist(a, o) < dist(b, o) ? a : b))
  for (const e of s.enemies) {
    if (!e.def.prop || e.hp <= 0) continue
    if (e.type === 'chest') flee(s, e, nearest(e), dt, resolve)
    if (e.fuse > 0 && (e.fuse -= dt) <= 0) {
      e.hp = 0
      event(s, e, '爆炸', 2.35, 'hammerHit')
      const inside = (o) => dist(o, e) <= 2.35 && !blocked(e.x, e.z, o.x, o.z)
      for (const p of live) if (inside(p)) s.hurtPlayer(p, 18, e.x, e.z, true, false)
      for (const q of s.enemies)
        if (q.hp > 0 && inside(q))
          s.hurtEnemy(q, 55, s.players.get(e.owner), { kb: 6, fromX: e.x, fromZ: e.z, quiet: true })
    }
  }
  for (const o of s.devices) {
    o.cd -= dt
    if (o.type === 'cannon') {
      if (o.cd > 0.9) {
        const p = nearest(o)
        o.yaw = atan2(p.x - o.x, p.z - o.z)
        o.length = 0
        while (
          o.length < 15 &&
          !blocked(
            o.x,
            o.z,
            o.x + sin(o.yaw) * (o.length + 0.25),
            o.z + cos(o.yaw) * (o.length + 0.25),
            0.1,
          )
        )
          o.length += 0.25
      }
      if (o.cd <= 0) {
        s.emit({ k: 'wild', x: o.x, z: o.z, cue: 'bowFire' })
        s.shots.push({
          id: s.nextId++,
          kind: 'cannon',
          x: o.x,
          z: o.z,
          vx: sin(o.yaw) * 7,
          vz: cos(o.yaw) * 7,
          life: 2.2,
          dmg: 12,
        })
        o.cd = 4.5
      }
    } else {
      if (o.type === 'spikes' && o.cd <= 0) o.cd = 3.8
      if (o.type === 'lava' || o.cd < 0.45)
        for (const p of live)
          if (dist(o, p) <= o.r) s.hurtPlayer(p, o.type === 'lava' ? 6 : 12, o.x, o.z, true, false)
    }
  }
  collect(s, blocked)
}
export function fieldSnapshot(s) {
  const r = (n) => Math.round(n * 100) / 100
  return [
    ...s.drops,
    ...s.devices.map((o) => ({ ...o, cd: r(o.cd), yaw: r(o.yaw) })),
    ...s.enemies
      .filter((e) => e.def.prop && e.hp > 0)
      .map((e) => ({
        id: e.id,
        type: e.type,
        x: r(e.x),
        z: r(e.z),
        hp: e.hp,
        life: r(e.life),
        yaw: r(e.yaw),
        flash: e.flash > 0,
        fuse: r(e.fuse || 0),
      })),
  ]
}
