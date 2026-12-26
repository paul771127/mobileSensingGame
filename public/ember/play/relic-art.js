import { T, group, rod, ball, mesh, disposeHero } from '../kit.js'
const color = {
  comet: 0x69eaff,
  lotus: 0xff94c5,
  storm: 0xffe05d,
  sundial: 0x72f8ba,
  drum: 0xffae5d,
  kite: 0x8bc9ff,
  frost: 0xb0ffff,
  well: 0xc498ff,
}
const { sin, cos, PI } = Math
function make(scene, { key, kind, r }) {
  const root = group(scene),
    body = group(root),
    tint = new T.MeshBasicMaterial({ color: color[key] }),
    shine = new T.MeshBasicMaterial({ color: 0xfff4cf })
  const ring = (p, r, d = 0.024, m = tint) => {
    const o = mesh(p, new T.TorusGeometry(r, d, 5, 40), m)
    o.rotation.x = PI / 2
    return o
  }
  const shard = (p, m, x, y, z, w, h) => {
    const o = mesh(p, new T.OctahedronGeometry(), m, x, y, z)
    o.scale.set(w, h, w)
    return o
  }
  if (kind === 'shot') {
    if (key === 'comet') {
      ball(body, shine, 0, 0, 0, 0.145)
      ring(body, 0.223, 0.038).rotation.x = 0.69
      for (let i = 1; i <= 5; i++) ball(body, tint, 0, 0, -i * 0.15, 0.106 - i * 0.016)
    } else {
      for (let i = -1; i <= 1; i++) {
        const petal = shard(body, i ? tint : shine, i * 0.105, 0, 0.01, 0.09, 0.29)
        petal.rotation.set(PI / 2, 0, -i * 0.57)
      }
    }
  } else if (kind === 'drop') {
    ring(root, r, 0.025).position.y = 0.06
    ring(root, r * 0.81, 0.012, shine).position.y = 0.055
    if (key === 'storm') {
      const path = [
        [0.15, 0.43],
        [-0.15, 0.02],
        [0.11, 0.04],
        [-0.14, -0.37],
      ]
      for (let i = 1; i < path.length; i++) rod(body, tint, [...path[i - 1], 0], [...path[i], 0], 0.067)
      ring(body, 0.42, 0.019, shine).rotation.x = 0.29
    } else {
      ball(body, tint, 0, -0.05, 0, 0.215)
      shard(body, tint, 0, 0.12, 0, 0.198, 0.34)
      ball(body, shine, -0.07, 0.006, 0.19, 0.053)
      ring(body, 0.29, 0.021, shine).rotation.x = 0.9
    }
  } else if (key === 'kite') {
    const guard = group(body, 0, 0.56)
    guard.rotation.x = -0.53
    for (const sign of [-1, 1]) {
      rod(guard, tint, [0, 0.72, 0], [sign * 0.59, 0.14, 0], 0.051)
      rod(guard, shine, [sign * 0.59, 0.14, 0], [0, -0.68, 0], 0.047)
      for (let j = 0; j < 3; j++)
        shard(
          guard,
          j === 1 ? shine : tint,
          sign * (0.64 - j * 0.13),
          0.21 - j * 0.22,
          0,
          0.078,
          0.42 - j * 0.065,
        ).rotation.z = -sign * 1.12
    }
    shard(guard, tint, 0, 0, 0, 0.25, 0.49)
  } else {
    ring(body, r, 0.033)
    if (key === 'drum' || key === 'well') ring(body, r * 0.76, 0.018, shine)
    for (let i = 0; i < 8; i++) {
      const spoke = group(body)
      spoke.rotation.y = (i * PI) / 4
      const tip = group(spoke, 0, 0, r * 0.84)
      if (key === 'storm' && i % 2 === 0) {
        rod(tip, tint, [0, 0, 0], [0.23, 0.87, 0], 0.05)
        rod(tip, shine, [0.23, 0.87, 0], [-0.11, 0.8, 0], 0.04)
        rod(tip, tint, [-0.11, 0.8, 0], [0.09, 1.95, 0], 0.04)
      } else if (key === 'well') {
        const path = new T.CatmullRomCurve3([
          new T.Vector3(0, 0.04, r * 0.87),
          new T.Vector3(0.51, 0.09, r * 0.58),
          new T.Vector3(0.57, 0.16, r * 0.31),
          new T.Vector3(0.23, 0.07, r * 0.11),
        ])
        mesh(spoke, new T.TubeGeometry(path, 10, 0.035, 5), i % 2 ? tint : shine)
        shard(tip, tint, 0, 0.1, 0, 0.145, 0.26).rotation.x = 1.02
      } else if (key === 'drum') {
        rod(tip, shine, [0, 0.12, 0], [0, 0.56, 0], 0.051)
        rod(tip, shine, [-0.2, 0.34, 0], [0.2, 0.34, 0], 0.051)
      } else {
        const o = shard(tip, i % 2 ? tint : shine, 0, 0.18, 0, 0.076, key === 'frost' ? 0.65 : 0.24)
        o.rotation.x = key === 'frost' ? 0.51 : 1.39
        if (key === 'frost') {
          o.scale.x = o.scale.z = 0.16
          shard(tip, tint, 0.29, 0.27, 0.12, 0.1, 0.41).rotation.z = -0.67
        }
      }
    }
  }
  return {
    root,
    body,
    dispose() {
      disposeHero({ root })
    },
  }
}
export function drawRelics(scene, views, list, t) {
  const keep = new Set()
  for (const a of list) {
    let v = views.get(a.id)
    if (!v) {
      v = make(scene, a)
      views.set(a.id, v)
    }
    keep.add(a.id)
    const { body, root } = v
    root.position.set(a.x, 0.07, a.z)
    if (a.kind === 'shot') {
      root.rotation.y = a.angle
      body.position.y = 0.51
      body.rotation.z = t * (a.key === 'lotus' ? 12 : 5)
    } else if (a.kind === 'drop') {
      body.position.y = 0.69 + 0.09 * sin(t * 4)
      body.rotation.y = 0.65 * sin(t * 2)
      body.rotation.x = -0.48
      root.scale.setScalar(a.age > 0.77 ? 0.85 + 0.15 * cos(t * 20) : 1)
    } else {
      const u = a.age
      body.rotation.y = u * (a.key === 'well' ? 2.2 : 0.54)
      body.scale.setScalar(a.key === 'well' ? 1 - u : Math.min(1, 0.24 + u * 2.9))
      body.scale.y = Math.max(0.02, sin(u * PI))
      body.traverse((o) => {
        if (!o.material) return
        o.material.transparent = true
        o.material.depthWrite = false
        o.material.opacity = Math.min(1, 2 * (1 - u))
      })
    }
  }
  for (const [id, v] of views)
    if (!keep.has(id)) {
      v.dispose()
      views.delete(id)
    }
}
