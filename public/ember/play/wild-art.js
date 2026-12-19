import { T, group, ball, box, cone, rod, mesh, shadow, disposeHero } from '../kit.js'
const { sin, cos, PI } = Math
const brass = 0xffc254,
  iron = 0x38324c,
  wood = 0xad5229
const bright = (color, opacity = 1) =>
  new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: T.DoubleSide })
function rim(g, r, color, y = 0.055, w = 0.05) {
  const o = mesh(g, new T.RingGeometry(r - w, r, 48), bright(color), 0, y, 0)
  o.rotation.x = -PI / 2
  return o
}
function make(scene, o) {
  const g = group(scene, o.x, 0, o.z),
    b = group(g)
  const red = 0xff4928
  let tick = () => {}
  if (o.type === 'chest' || o.type === 'crate') {
    const chest = o.type === 'chest'
    shadow(g, 0, 0, 0.51, 0.36)
    box(b, chest ? 0x782447 : wood, 0, 0.35, 0, 0.81, 0.64, 0.61, 0.05)
    box(b, chest ? 0xdd3950 : 0xe28742, 0, 0.61, 0, 0.82, 0.23, 0.63, 0.09)
    for (const s of [-1, 1]) {
      box(b, chest ? brass : 0xffc477, s * 0.31, 0.36, 0, 0.09, 0.74, 0.665, 0.03)
      box(b, chest ? brass : 0xf1a952, 0, 0.36 + s * 0.28, 0, 0.86, 0.07, 0.68)
      if (!chest) box(b, 0xffc477, 0, 0.35, 0.318, 0.095, 0.78, 0.045).rotation.z = s * 0.89
    }
    if (chest) {
      box(b, brass, 0, 0.39, 0.36, 0.22, 0.23, 0.07, 0.04)
      ball(b, iron, 0, 0.41, 0.397, 0.043)
      box(b, iron, 0, 0.36, 0.395, 0.04, 0.08, 0.02)
      for (const s of [-1, 1]) ball(b, bright(0xfff691), s * 0.19, 0.48, 0.33, 0.046, 0.076, 0.03)
      const legs = [-1, 1].map((s) => {
        const leg = group(g, 0.19 * s, 0.54, 0)
        rod(leg, iron, [0, 0, 0], [0, -0.25, 0.075], 0.055)
        const knee = group(leg, 0, -0.25, 0.075)
        ball(knee, brass, 0, 0, 0, 0.077)
        rod(knee, iron, [0, 0, 0], [0, -0.23, -0.065], 0.05)
        box(knee, 0xe94739, 0, -0.21, 0, 0.16, 0.15, 0.3, 0.06)
        return { s, leg, knee }
      })
      tick = (q, t) => {
        const a = t * 17
        b.position.y = 0.49 + 0.07 * sin(a) ** 2
        b.rotation.z = 0.1 * cos(a)
        b.rotation.x = q.flash ? -0.21 : 0.11
        for (const { s, leg, knee } of legs) {
          leg.rotation.x = s * 0.77 * sin(a)
          knee.rotation.x = 0.12 + 0.8 * Math.max(0, s * cos(a))
        }
      }
    }
  } else if (o.type === 'jar') {
    shadow(g, 0, 0, 0.38, 0.3)
    ball(g, 0x2c94a6, 0, 0.32, 0, 0.32, 0.37, 0.32)
    cone(g, 0x225785, 0, 0.66, 0, 0.16, 0.12, 0.22)
    cone(g, brass, 0, 0.77, 0, 0.2, 0.2, 0.075)
    cone(g, iron, 0, 0.81, 0, 0.13, 0.13, 0.02)
    cone(g, 0xfff3cd, 0, 0.35, 0, 0.323, 0.324, 0.09)
  } else if (o.type === 'barrel') {
    shadow(g, 0, 0, 0.46, 0.35)
    cone(g, 0xd12c28, 0, 0.43, 0, 0.37, 0.37, 0.82, 12)
    for (const h of [0.14, 0.7]) cone(g, iron, 0, h, 0, 0.39, 0.39, 0.095, 12)
    cone(g, wood, 0, 0.85, 0, 0.34, 0.34, 0.04)
    for (const s of [-1, 1]) box(g, 0xffefaa, 0, 0.42, 0.375, 0.075, 0.43, 0.04).rotation.z = s * 0.8
    rod(g, iron, [0, 0.84, 0], [0.17, 1.08, 0], 0.043)
    const flame = ball(g, bright(0xffd422), 0.17, 1.09, 0, 0.12)
    const zone = rim(g, 2.35, red)
    tick = (q, t) => {
      zone.visible = flame.visible = q.fuse > 0
      zone.material.opacity = 0.75 + 0.25 * cos(28 * t)
    }
  } else if (o.type === 'cannon') {
    cone(g, iron, 0, 0.22, 0, 0.39, 0.51, 0.44, 8)
    cone(g, brass, 0, 0.44, 0, 0.42, 0.42, 0.095, 8)
    ball(b, iron, 0, 0.58, 0, 0.35)
    rod(b, iron, [0, 0.64, 0], [0, 0.64, 0.74], 0.25, 0.19)
    rod(b, brass, [0, 0.64, 0.56], [0, 0.64, 0.73], 0.24)
    rod(b, bright(red), [0, 0.64, 0.73], [0, 0.64, 0.76], 0.15)
    const line = box(b, bright(red), 0, 0.08, 0, 0.105, 0.025, 1)
    tick = (q, t) => {
      line.visible = q.cd <= 0.9
      line.position.z = q.length / 2
      line.scale.z = q.length
      line.material.opacity = 0.76 + 0.24 * cos(t * 23)
    }
  } else if (o.type === 'lava') {
    cone(g, bright(0xe83c15), 0, 0.025, 0, o.r, o.r, 0.04, 32)
    rim(g, o.r, 0xffda48)
    for (let i = 0; i < 15; i++) {
      const a = i * 2.4,
        r = Math.sqrt(i / 15) * 0.93
      ball(
        b,
        i % 3 ? bright(0xffac0e) : 0x633338,
        r * cos(a),
        0.046,
        r * sin(a),
        0.12 + i * 0.004,
        0.055,
        0.112,
      )
    }
    tick = (_, t) => {
      b.position.y = 0.021 * sin(t * 4)
      b.rotation.y = t * 0.19
    }
  } else if (o.type === 'beacon') {
    const circle = rim(g, 1.8, 0x5affdf)
    cone(g, iron, 0, 0.27, 0, 0.22, 0.41, 0.54, 8)
    cone(g, brass, 0, 0.55, 0, 0.4, 0.25, 0.14, 8)
    const glow = mesh(b, new T.OctahedronGeometry(0.34), bright(0x5affdf))
    tick = (q, t) => {
      glow.visible = circle.visible = q.fire > 0
      glow.position.y = 1 + 0.09 * sin(t * 4)
      glow.rotation.y = t * 2
      circle.material.opacity = 0.35 + (0.5 * q.fire) / 12
    }
  } else if (o.type === 'spikes') {
    cone(g, iron, 0, 0.02, 0, o.r, o.r, 0.05, 12)
    const light = rim(g, o.r, red, 0.06, 0.076)
    for (let i = 0; i < 9; i++) {
      const x = i ? cos((i * PI) / 4) * 0.62 : 0,
        z = i ? sin((i * PI) / 4) * 0.62 : 0
      cone(g, 0x171325, x, 0.055, z, 0.16, 0.16, 0.03, 8)
      cone(b, 0xdddff7, x, 0.48, z, 0, 0.135, 0.84, 6)
    }
    tick = (q, t) => {
      light.material.opacity = q.cd < 0.45 ? 1 : q.cd < 1.4 ? 0.6 + 0.4 * sin(t * 25) : 0.15
      b.scale.y = 0.1 + 0.9 * Math.max(0, Math.min(1, (0.47 - q.cd) * 18, q.cd * 16))
    }
  } else {
    const c = { heart: 0x65ff95, ruby: 0xff4781, power: 0xff9c23, life: 0x70e7ff }[o.type]
    rim(g, 0.38, c)
    mesh(b, new T.OctahedronGeometry(0.27), bright(c, 0.9))
    for (const z of [-0.2, 0.2]) {
      box(b, 0xffffff, 0, 0, z, 0.065, 0.31, 0.06)
      if (o.type !== 'power') box(b, 0xffffff, 0, 0, z, 0.28, 0.065, 0.06)
      else
        for (const s of [-1, 1])
          box(b, brass, s * 0.06, 0.09, z, 0.055, 0.18, 0.05).rotation.z = s * 0.73
    }
    tick = (_, t) => {
      b.position.y = 0.49 + 0.08 * sin(t * 4)
      b.rotation.y = t * 1.6
    }
  }
  return { g, tick }
}
export function drawField(scene, views, items, t, dt) {
  const seen = new Set()
  for (const o of items) {
    seen.add(o.id)
    if (!views.has(o.id)) views.set(o.id, make(scene, o))
    const { g, tick } = views.get(o.id)
    g.position.lerp(new T.Vector3(o.x, 0, o.z), 1 - Math.exp(-dt * 32))
    const a = (o.yaw || 0) - g.rotation.y
    g.rotation.y += Math.atan2(sin(a), cos(a)) * (o.type === 'chest' ? 1 - Math.exp(-dt * 20) : 1)
    tick(o, t)
  }
  for (const [id, v] of views)
    if (!seen.has(id)) {
      disposeHero({ root: v.g })
      views.delete(id)
    }
}
