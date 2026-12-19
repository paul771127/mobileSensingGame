import { T, group, mesh, ball, cone, box, gold, shadow, ramp, disposeHero } from '../kit.js'
const { PI, sin, cos, min, max } = Math
// All persistent effects sample server progress. No per-frame geometry allocation.
const flat = (color, opacity = 1) =>
  new T.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    side: T.DoubleSide,
  })
function hoop(parent, c, r, y, width = 0.045) {
  return mesh(parent, new T.RingGeometry(r - width, r, 56).rotateX(-PI / 2), flat(c, 0.85), 0, y, 0)
}
export function makeZone(scene, z) {
  const g = group(scene, z.x, 0.06, z.z)
  let tick
  if (z.kind === 'gust') {
    g.rotation.y = z.yaw
    const blades = [0, 1, 2, 3].map((i) => {
      const points = [],
        index = []
      for (let n = 0; n <= 36; n++) {
        const u = n / 36,
          a = (u - 0.5) * z.arc,
          taper = sin(PI * u)
        for (const r of [1, 1 - (i ? 0.043 : 0.103) * taper])
          points.push(sin(a) * r, 0.15 + i * 0.12 + 0.2 * taper + 0.18 * sin(6 * u + i), cos(a) * r)
        const k = n * 2
        if (n) index.push(k - 2, k - 1, k, k, k - 1, k + 1)
      }
      const geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
      geo.setIndex(index)
      return mesh(g, geo, flat(i % 2 ? 0x58ead3 : 0xf8ffff))
    })
    tick = (z, t) =>
      blades.forEach((m, i) => {
        const r = max(0.01, z.r - i * 0.29)
        m.scale.set(r, 1, r)
        m.position.y = 0.09 * sin(t * 15 + i)
        m.material.opacity = (1 - i * 0.15) * (1 - 0.45 * z.p)
      })
  } else if (z.kind === 'fire') {
    const bed = mesh(g, new T.CircleGeometry(z.r, 48).rotateX(-PI / 2), flat(0xfb4211, 0.35))
    hoop(g, z.vortex ? 0x61ffc2 : 0xffca5b, z.r, 0.01)
    const coals = Array.from({ length: 18 }, (_, i) => {
      const a = i * 2.4,
        d = z.r * 0.88 * Math.sqrt(i / 18),
        flame = group(g, sin(a) * d, 0, cos(a) * d)
      gem(flame, flat(0xff641a, 0.81), 0, 0.22, 0, 0.2, 0.32)
      gem(flame, flat(0xffec7a), 0, 0.14, 0.06, 0.14, 0.21)
      gem(flame, flat(0xffd968), 0, 0.6, 0, 0.036, 0.07)
      return flame
    })
    tick = (z, t) => {
      bed.material.opacity = 0.32 + 0.075 * sin(t * 13)
      coals.forEach((f, i) => {
        const u = (t * 1.7 + i * 0.37) % 1
        f.scale.y =
          (0.78 + 0.32 * sin(i + t * 9) + 0.15 * cos(i * 7 + t * 16)) * min(1, (1 - z.p) * 9)
        f.rotation.z = 0.26 * sin(t * 6 + i)
        f.children[2].position.y = 0.44 + u
        f.children[2].material.opacity = 1 - u
      })
    }
  } else {
    const ring = hoop(g, 0xffc3dd, z.r, 0)
    const flower = group(g)
    cone(flower, 0x48ab48, 0, 0.16, 0, 0.032, 0.047, 0.32, 6)
    ball(flower, 0xffde68, 0, 0.39, 0, 0.13)
    const petals = Array.from({ length: 6 }, (_, i) => {
      const arm = group(flower, 0, 0.34, 0)
      arm.rotation.y = (i * PI) / 3
      ball(arm, 0x7ed852, 0, -0.2, 0.16, 0.09, 0.048, 0.21).rotation.x = -0.34
      const petal = group(arm)
      ball(petal, i % 2 ? 0xff6496 : 0xffadce, 0, 0, 0.18, 0.137, 0.078, 0.21)
      return petal
    })
    tick = (z, t) => {
      flower.rotation.y = t * 0.93
      ring.material.opacity = (0.7 + 0.25 * sin(t * 6)) * min(1, (1 - z.p) * 6)
      petals.forEach(
        (p, i) => (p.rotation.x = -1.39 + 1.13 * ramp(z.p, 0, 0.16) + 0.13 * sin(4 * t + i)),
      )
    }
  }
  g.traverse((o) => (o.castShadow = false))
  return { g, tick }
}
export function drawZone(v, z, t) {
  v.g.position.set(z.x, 0.06, z.z)
  v.tick(z, t)
}
export function disposeZone(v) {
  disposeHero({ root: v.g })
}

// Keep the cloned traveler's shared geometry separate from the disposable trail.
export function makeThrown(scene, s, hero) {
  const g = group(scene),
    src = hero?.details?.gear?.flight
  g.userData.thrown = true
  const fast = Math.hypot(s.vx, s.vz) > 8,
    ice = s.kind === 'frost'
  const color = ice ? (fast ? 0xe6ffff : 0x43adff) : s.kind === 'arrow' ? 0xffea86 : 0x67ffff
  if (ice) {
    const head = group(g)
    gem(head, flat(color), 0, 0, 0, fast ? 0.083 : 0.15, fast ? 0.46 : 0.3)
    for (const side of [-1, 1])
      gem(head, flat(0x99ecff), side * 0.1, -0.14, 0, 0.054, 0.22).rotation.z = side * 0.48
  } else if(s.knife) {
    const head=group(g)
    gem(head,flat(0x89f4ff),0,.24,0,.106,.44)
    box(head,flat(0xffc451),0,-.13,0,.37,.075,.08)
  } else if (src) {
    const c = src.clone(true)
    c.visible = true
    c.position.set(0, 0, 0)
    c.rotation.set(0, 0, 0)
    c.scale.setScalar(1)
    g.add(c)
    g.userData.shared = c
  } else gem(g, flat(color), 0, 0, 0, 0.16, 0.23)
  if (s.kind !== 'flask') {
    const trail = group(g)
    cone(trail, flat(color, 0.59), 0, -0.52, 0, 0.079, 0, 1, 6)
    cone(trail, flat(0xffffff, 0.81), 0, -0.36, 0, 0.035, 0, 0.7, 6)
    g.userData.trail = trail
    if (s.kind === 'glaive') g.userData.turn = hoop(g, 0xfff595, 1, 0, 0.09)
  }
  return g
}
const up = new T.Vector3(0, 1, 0),
  dir = new T.Vector3()
export function drawThrown(g, s, t, age) {
  const x = s.x + s.vx * age,
    z = s.z + s.vz * age,
    inner = g.children[0],
    data = g.userData
  g.position.set(x, s.kind === 'frost' ? 0.72 : g.scale.y, z)
  if (s.kind === 'flask') {
    const p = min(1, s.p + age / 0.33)
    g.position.y = (0.25 + (1 - p) * 0.9) * g.scale.y + 4 * p * (1 - p) * 1.1
    inner.rotation.set(t * 9, 0, t * 5)
    return
  }
  const trail = data.trail
  dir.set(s.vx, 0, s.vz)
  trail.scale.y = min(2.2, dir.length() * 0.14) / g.scale.y
  trail.quaternion.setFromUnitVectors(up, dir.normalize())
  if (s.kind === 'glaive') {
    inner.rotation.set(PI / 2, 0, t * 26)
    if (s.ret && data.at == null) {
      data.at = t
      trail.children[0].material.color.setHex(0xffb450)
    }
    const u = s.ret ? min(1, (t - data.at) / 0.24) : 1
    data.turn.scale.setScalar(0.38 + u * 1.15)
    data.turn.material.opacity = 1 - u
  } else inner.quaternion.copy(trail.quaternion)
}
export function dropShot(g) {
  g.userData.shared?.removeFromParent()
  if (g.userData.thrown) disposeHero({ root: g })
  else g.removeFromParent()
}
const gem = (parent, color, x, y, z, w, h) => {
  const m = mesh(parent, new T.OctahedronGeometry(1), color, x, y, z)
  m.scale.set(w, h, w)
  return m
}
export function makeCore(scene, e, def) {
  const root = group(scene, e.x, 0, e.z),
    cage = group(root),
    base = group(root)
  const light = new T.MeshBasicMaterial({ color: 0x69ffe8 })
  shadow(base, 0, 0, 0.61)
  cone(base, 0x2e164b, 0, 0.11, 0, 0.41, 0.56, 0.22, 6)
  cone(base, gold, 0, 0.22, 0, 0.46, 0.46, 0.06, 6)
  cone(base, light, 0, 0.26, 0, 0.34, 0.36, 0.03, 6)
  const heart = gem(cage, light, 0, 0, 0, 0.32, 0.63)
  const shards = []
  for (let i = 0; i < 6; i++) {
    const arm = group(cage)
    arm.rotation.y = (i * PI) / 3
    const petal = group(arm, 0, 0, 0.36)
    gem(petal, i % 2 ? 0x6926b6 : 0xaa6dff, 0, 0, 0, 0.165, 0.43)
    gem(petal, gold, 0, 0, 0.115, 0.19, 0.089)
    gem(petal, light, 0, 0, 0.16, 0.125, 0.058)
    shards.push(petal)
  }
  return {
    core: true,
    root,
    light,
    heart,
    cage,
    base,
    shards,
    x: e.x,
    z: e.z,
    last: e,
    react: 0,
    scale: def.scale,
  }
}
export function drawCore(v, e, dt, t, age = 0) {
  const u = e.t + age,
    b = e.state === 'spawn' ? ramp(u, 0, 0.78) : 1,
    d = e.state === 'dead' ? min(1, u / 0.58) : 0
  v.last = e
  v.react = max(0, v.react - dt * 4)
  v.root.scale.setScalar(v.scale * b)
  v.base.scale.setScalar(1 - d)
  v.cage.position.y = 0.98 + 0.08 * sin(t * 3 + e.id)
  v.cage.rotation.y = t * 1.4 + 2 * d
  v.heart.visible = d < 0.16
  v.light.color
    .setHex(e.flash || v.react > 0.35 || d ? 0xffffff : 0x56ffee)
    .lerp(new T.Color(0xffffff), 0.25 + 0.22 * sin(t * 5))
  v.shards.forEach((m, i) => {
    const k = i % 2 ? 1 : -1
    m.position.z = 0.36 + 0.048 * sin(t * 4) + 1.25 * d
    m.position.y = k * 0.17 + (2.4 + k) * d - 3 * d * d
    m.rotation.x = k * 0.34 + d * 5
    m.scale.setScalar(1 - d * d)
  })
}
export const disposeCore = disposeHero

// The warning and its impact share the same contours.
function fault(g, h) {
  for (const side of [-1, 0, 1]) {
    const arm = group(g)
    arm.rotation.y = side * h.arc * 0.31
    const path = []
    for (let i = 0; i <= 10; i++)
      path.push(new T.Vector3(sin(i * 7.8) * i * 0.022, 0.056, i * h.r * 0.098))
    const curve = new T.CurvePath()
    path.slice(1).forEach((v, i) => curve.add(new T.LineCurve3(path[i], v)))
    for (const w of [0.081, 0.033])
      mesh(
        arm,
        new T.TubeGeometry(curve, 20, w, 4, false),
        flat(w > 0.05 ? 0xfb3907 : 0xfff7a1),
        0,
        w > 0.05 ? 0 : 0.066,
        0,
      )
  }
}
// Work on a visual copy so warning and flash end at the same cover on network clients.
export function clipBeam(e, obstacles = []) {
  if (!obstacles.length) return e
  const dx = sin(e.yaw),
    dz = cos(e.yaw)
  for (let d = 0.03; d < e.len; d += 0.06) {
    const x = e.x + d * dx,
      z = e.z + d * dz
    if (
      obstacles.some((o) =>
        o.box
          ? Math.abs(x - o.x) < o.hx && Math.abs(z - o.z) < o.hz
          : Math.hypot(x - o.x, z - o.z) < o.r,
      )
    )
      return { ...e, len: d }
  }
  return e
}
const beams = { ice: 0x54eaff, iceReturn: 0xa3ffff, ray: 0xcd67ff, refraction: 0xff93da }
export function tell(parent, h) {
  if (!h.fx) return
  const g = group(parent)
  let update
  if (h.fx === 'rift') {
    fault(g, h)
    update = (p) => g.scale.setScalar(0.03 + 0.97 * ramp(p, 0, 0.84))
  } else if (h.fx === 'lantern') {
    const bulb = ball(g, flat(0xff5624), 0, 0, 0, 0.21, 0.29, 0.21)
    for (const s of [-1, 1]) cone(g, 0x45173a, 0, s * 0.265, 0, 0.155, 0.155, 0.07, 8)
    cone(g, gold, 0, -0.39, 0, 0.022, 0.057, 0.2, 6)
    for (const y of [-0.14, 0.14]) cone(g, flat(0xffdb75), 0, y, 0, 0.19, 0.19, 0.03, 10)
    update = (p, t) => {
      g.position.y = 0.68 + 0.35 * sin(p * PI)
      g.rotation.z = 0.18 * sin(t * 5 + h.id)
      bulb.material.color.setHex(0xc02329).lerp(new T.Color(0xfffa7a), ramp(p, 0.15, 0.86))
      g.scale.setScalar(0.4 + 0.74 * ramp(p, 0, 0.8))
    }
  } else if (h.fx === 'prism') {
    gem(g, flat(0xd34bff, 0.83), 0, 0.67, 0, 0.31, 0.63)
    gem(g, flat(0xfff3ff), 0, 0.67, 0, 0.16, 0.43)
    update = (p, t) => {
      g.rotation.y = t * 4
      g.scale.setScalar(0.5 + 0.55 * p)
    }
  } else if (beams[h.fx]) {
    const color = beams[h.fx]
    const ray = box(g, flat(color), 0, 0.65, h.len / 2, 0.045, 0.045, h.len)
    const focus = gem(g, flat(color), 0, 0.65, h.fx === 'ice' ? h.len : 0, 0.18, 0.4)
    if (h.fx === 'iceReturn') {
      for (let i = 0; i < 3; i++) hoop(g, color, 0.95, 0.33 + 0.48 * i).position.z = -0.76
    }
    update = (p) => {
      ray.material.opacity = 0.14 + 0.8 * p * p
      focus.scale.y = 0.15 + p * 0.59
    }
  } else if (h.fx === 'blade' || h.fx === 'meteor') {
    if (h.fx === 'blade') {
      gem(g, flat(0xff2866), 0, 0, 0, 0.18, 0.92)
      gem(g, flat(0xffffcc), 0, 0, 0.091, 0.093, 0.81)
      box(g, flat(0xffbc59), 0, 0.63, 0, 0.73, 0.083, 0.096)
    } else {
      gem(g, flat(0xff5214), 0, 0.43, 0, 0.35, 0.83)
      ball(g, flat(0xffdf65), 0, 0, 0, 0.28)
    }
    update = (p) => {
      g.position.y = 0.35 + 3.42 * (1 - p * p)
      g.rotation.y = p * 4
    }
  }
  g.traverse((o) => (o.castShadow = false))
  return (p, t) => {
    g.visible = p > 0
    update?.(p, t)
  }
}
const phaseColors = {
  raksha: 0xff5819,
  queen: 0x8affff,
  oracle: 0xc587ff,
  fox: 0xffb448,
  eclipse: 0xff3462,
}
export function burst(scene, e, state) {
  const phase = e.k === 'phase' && phaseColors[e.type],
    guard = e.k === 'buff' && e.what === 'guard'
  const color =
    phase ||
    beams[e.fx] ||
    { lantern: 0xffbd46, blade: 0xff3871, meteor: 0xff6a24 }[e.fx] ||
    (e.rift
      ? 0xff7624
      : e.pickup
        ? 0xff98cf
        : guard
          ? 0x75eaff
          : e.wall
            ? 0xffa247
            : {
                punch: 0xff7945,
                bash: 0xffcb34,
                chime: e.protect ? 0x68ffac : 0xffdc79,
                flask: 0x7fffd3,
                split: 0xffd16a,
                catch: 0x7affff,
              }[e.k])
  if (!color) return
  const origin = phase ? state.enemies.find((a) => a.id === e.id) : e.from || e
  if (!origin || origin.x == null) return
  const g = group(scene, origin.x, 0.08, origin.z),
    duration = phase ? 1.16 : e.beam ? 0.27 : e.k === 'chime' ? 0.76 : 0.49
  g.rotation.y = e.yaw ?? state.players.find((a) => a.id === e.id)?.yaw ?? 0
  const actions = []
  if (e.beam) {
    for (const w of [e.w, 0.15, 0.06])
      box(
        g,
        flat(w === 0.06 ? 0xffffff : color, w === e.w ? 0.38 : 1),
        0,
        0.65,
        e.len / 2,
        w,
        w,
        e.len,
      )
    actions.push((u) => {
      g.scale.x = 1 - u * u
      g.position.y = 0.08 - 0.29 * u
    })
  } else if (e.rift) {
    fault(g, e)
    for (let i = 0; i < 17; i++) {
      const a = sin(i * 2.4) * e.arc * 0.41,
        r = (0.15 + (0.8 * i) / 17) * e.r
      const m = gem(g, flat(i % 2 ? color : 0xffee66), sin(a) * r, 0, cos(a) * r, 0.12, 1)
      actions.push((u) => {
        m.scale.y = m.position.y = (0.5 + 0.65 * (i % 3)) * sin(PI * Math.sqrt(u))
      })
    }
  } else {
    const chime = e.k === 'chime',
      front = guard || e.k === 'punch' || e.k === 'bash'
    const radius = e.r || (phase ? 2.52 : e.big ? 1.35 : 0.88)
    for (let i = 0; i < (chime ? 4 : 2); i++) {
      const ring = hoop(g, i % 2 ? 0xfffadd : color, 1, 0, chime ? 0.028 : 0.067)
      if (front) ring.rotation.x = PI / 2
      actions.push((u) => {
        const p = ramp(u, i * 0.12, 0.64 + i * 0.12)
        ring.scale.setScalar(radius * p)
        ring.position.y = front ? 0.57 : chime ? 0.04 + 0.16 * i : 0.06
        ring.position.z = front ? (guard ? 0.5 : p * 0.54) : 0
      })
    }
    const count = phase ? (e.type === 'eclipse' ? 7 : 12) : chime ? 8 : 10
    for (let i = 0; i < count; i++) {
      const a = (i * 2 * PI) / count
      const tint =
        phase && e.type === 'eclipse'
          ? [0xff6022, 0x74ff89, 0x458aff, 0xffae23, 0x84ffff, 0xc281ff, 0xff5076][i]
          : i % 2
            ? color
            : 0xfff4bc
      const m = group(g)
      if (chime && e.protect) {
        box(m, flat(color), 0, 0, 0, 0.27, 0.085, 0.08)
        box(m, flat(color), 0, 0, 0, 0.085, 0.29, 0.08)
      } else if (phase && e.type === 'fox') {
        ball(m, flat(tint), 0, 0, 0, 0.17, 0.26, 0.17)
        cone(m, flat(0x511330), 0, 0.23, 0, 0.12, 0.12, 0.08, 8)
      } else {
        const blade = gem(m, flat(tint), 0, 0, 0, phase ? 0.14 : 0.061, phase ? 0.51 : 0.21)
        if (phase && e.type === 'queen') blade.rotation.z = a
        if (phase && e.type === 'oracle') blade.scale.x = 0.29
      }
      actions.push((u) => {
        const theta = a + (phase ? u * 3 : 0),
          r = radius * (phase ? sin(PI * u) : 1 - (1 - u) ** 3)
        m.position.set(
          sin(theta) * r,
          front
            ? 0.6 + cos(theta) * r
            : phase
              ? 0.6 + u * 2 + 0.48 * cos(2 * theta)
              : e.pickup || chime
                ? u * 1.5
                : sin(PI * u) * (0.52 + 0.28 * (i % 3)),
          front ? u : cos(theta) * r,
        )
        if (!phase && !chime) m.rotation.z = a + u * 4
        if (phase && e.type === 'raksha') m.scale.y = 2 * sin(PI * u)
      })
    }
  }
  const mats = []
  g.traverse((o) => {
    o.castShadow = false
    if (o.material) mats.push([o.material, o.material.opacity])
  })
  return {
    g,
    t: 0,
    duration,
    tick(u) {
      for (const f of actions) f(u)
      for (const [m, opacity] of mats) m.opacity = opacity * (1 - u * u)
    },
  }
}
