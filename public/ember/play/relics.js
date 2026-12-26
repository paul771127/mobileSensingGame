// Combat-only relics. Timers use simulation ticks. Cosmetics are snapshots, never hit sources.
export const wonders = {
  owl: ['夜巡羽哨', '閃身落地召喚靈鴞 7 秒，牠每 1.25 秒向附近敵人射出 13 傷害的羽矢。冷卻 10 秒。'],
  echo: [
    '留影織帶',
    '出手後在原地留下分身，0.45 秒後沿原方向模仿職業普攻，造成 30% 基礎傷害，不複製流派效果。',
  ],
  prism: ['返照稜鏡', '閃身穿過火彈、冰彈或砲彈時，將第一發原路彈回，命中造成 36 傷害。'],
  trail: ['燎原履', '每移動 0.6 公尺留下 1.6 秒焰跡，每 0.4 秒造成 7 傷害。同一人的焰跡不重複計傷。'],
  nova: [
    '日蝕蓄爐',
    '累積造成 160 點實際傷害後，下次閃身落地引爆 3.6 公尺內的敵人，造成 54 傷害。裝備追擊不蓄能。',
  ],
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
    nova: ['蓄爐爆發', 'snap'],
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
export function attack(s, p, barrier, blocked, J) {
  if (s.phase !== 'fight') return
  if (equipped(p, 'echo') && J)
    spawn(s, p, 'echo', 'clone', p, 0.5, 0.95, {
      race: p.race,
      job: p.job,
      angle: p.yaw,
      contact: J.contact,
      reach: J.range ?? J.reach ?? J.radius ?? 2.6,
      width: J.width ?? 1,
      arc: J.arc ?? 2.4,
      damage: J.dmg * 0.3,
    })
  if (equipped(p, 'lotus') && ++p.charge.lotus % 5 === 0) {
    for (let i = 0; i < 8; i++) shoot(s, p, 'lotus', p.yaw + (i * PI) / 4)
  }
  if (equipped(p, 'drum') && ++p.charge.drum % 6 === 0) {
    burst(s, p, 'drum', 4)
    for (const q of s.alive()) if (dist(p, q) <= 4 && !blocked(p.x, p.z, q.x, q.z)) barrier(q, 10)
  }
}
export function charge() {
  return {
    owl: 0,
    nova: 0,
    trail: 0.4,
    reflected: false,
    lotus: 0,
    drum: 0,
    comet: 4,
    well: 6,
    storm: 5,
    sundial: 6,
    kite: 0,
  }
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
// Dodge landing is a deliberate release point, after movement and before race dash bonuses.
export function landing(s, p) {
  if (s.phase !== 'fight') return
  if (equipped(p, 'owl') && p.charge.owl <= 0) {
    spawn(s, p, 'owl', 'pet', p, 0.32, 7, { next: 0.24, angle: p.yaw })
    p.charge.owl = 10
  }
  if (equipped(p, 'nova') && p.charge.nova >= 160) {
    p.charge.nova = 0
    wave(s, p, 'nova', 3.6, 54)
  }
}
export function reflect(s, p, shot) {
  if (!equipped(p, 'prism') || p.charge.reflected || !['ember', 'frost', 'cannon'].includes(shot.kind))
    return false
  p.charge.reflected = true
  const angle = Math.atan2(-shot.vx, -shot.vz)
  spawn(s, p, 'prism', 'shot', shot, 0.2, 1.1, { angle, damage: 36 })
  burst(s, p, 'prism', 0.94, shot)
  return true
}
function echo(s, a, p) {
  if (a.fired || a.life > a.max - 0.45 + 1e-8) return
  a.fired = true
  const { angle, job, damage } = a
  if ([2, 8, 10, 11].includes(job)) {
    spawn(s, p, 'echo', 'shot', a, 0.2, a.reach / 10, { angle, damage })
    return
  }
  const dx = sin(angle),
    dz = cos(angle)
  for (const e of s.enemies) {
    if (!alive(e) || s.shielded(a.x, a.z, e)) continue
    const x = e.x - a.x,
      z = e.z - a.z,
      fwd = x * dx + z * dz,
      side = Math.abs(x * dz - z * dx),
      pad = e.def.r
    if (job === 1) {
      if (hypot(fwd - 1.35, side) > 1.25 + pad) continue
    } else if (dist(a, e) > a.reach + pad) continue
    else if ([3, 6, 9].includes(job)) {
      if (fwd < 0 || side > a.width / 2 + pad) continue
    } else if (job !== 5 && fwd < dist(a, e) * Math.cos(a.arc / 2) - pad) continue
    s.hurtEnemy(e, damage, p, { quiet: true, artifact: true, fromX: a.x, fromZ: a.z })
  }
}
function fly(s, p, a, dt, resolve, blocked) {
  const x = p.x + 0.76 * cos(p.yaw),
    z = p.z - 0.76 * sin(p.yaw)
  const f = 1 - Math.exp(-9 * dt)
  const at = { x: a.x + (x - a.x) * f, z: a.z + (z - a.z) * f }
  if (resolve(at, 0.16) || blocked(p.x, p.z, at.x, at.z)) {
    at.x = p.x
    at.z = p.z
  }
  a.x = at.x
  a.z = at.z
  a.next -= dt
  if (a.next > 0) return
  let best = 7,
    target
  for (const e of s.enemies)
    if (alive(e) && dist(a, e) < best && !s.shielded(a.x, a.z, e)) {
      target = e
      best = dist(a, e)
    }
  if (!target) return
  a.next = 1.25
  a.angle = Math.atan2(target.x - a.x, target.z - a.z)
  spawn(s, p, 'owl', 'shot', a, 0.16, 0.95, { angle: a.angle, target: target.id, damage: 13 })
}
function trail(s, p, dt, blocked) {
  const c = p.charge
  if (c.px == null) {
    c.px = p.x
    c.pz = p.z
  }
  const d = hypot(p.x - c.px, p.z - c.pz)
  if (d >= 0.6) {
    if (d < 1.5 && !blocked(c.px, c.pz, p.x, p.z)) {
      spawn(s, p, 'trail', 'track', { x: (c.px + p.x) / 2, z: (c.pz + p.z) / 2 }, 0.58, 1.6, {
        angle: Math.atan2(p.x - c.px, p.z - c.pz),
      })
    }
    c.px = p.x
    c.pz = p.z
  }
  c.trail -= dt
  if (c.trail > 1e-8) return
  c.trail = 0.4
  // Overlapping footprints from one traveler are one damage source per pulse.
  const tracks = s.artifacts.filter((a) => a.owner === p.id && a.kind === 'track')
  for (const e of s.enemies) {
    if (!alive(e)) continue
    const at = tracks.find((a) => dist(a, e) <= a.r + e.def.r && !s.shielded(a.x, a.z, e))
    if (at) s.hurtEnemy(e, 7, p, { quiet: true, artifact: true, fromX: at.x, fromZ: at.z })
  }
}

export function tick(s, dt, resolve, blocked) {
  for (const p of s.alive())
    for (const key of p.bag.items) {
      if (key === 'trail') {
        trail(s, p, dt, blocked)
        continue
      }
      if (key === 'owl') {
        p.charge.owl = Math.max(0, p.charge.owl - dt)
        continue
      }
      if (!['comet', 'kite', 'storm', 'sundial', 'well'].includes(key)) continue
      if (key === 'kite' && equipped(p, 'prism') && p.state === 'dodge') continue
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
    if (owner.state === 'down' && ['clone', 'pet'].includes(a.kind)) {
      a.life = 0
      continue
    }
    if (a.kind === 'clone') echo(s, a, owner)
    else if (a.kind === 'pet') fly(s, owner, a, dt, resolve, blocked)
    else if (a.kind === 'drop') {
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
        s.hurtEnemy(hit, a.damage ?? (a.key === 'comet' ? 32 : 14), owner, {
          artifact: true,
          quiet: true,
        })
        burst(s, owner, a.key, 0.72, a)
      }
    }
  }
  s.artifacts = s.artifacts.filter((a) => a.life > 1e-8)
}
export function snapshot(s) {
  return s.phase === 'fight'
    ? s.artifacts.map(({ id, key, kind, x, z, r, life, max, angle, race, job, contact }) => ({
        id,
        key,
        kind,
        x,
        z,
        r,
        age: 1 - life / max,
        race,
        job,
        contact,
        angle,
      }))
    : []
}
