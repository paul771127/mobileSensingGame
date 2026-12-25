import { T, ramp } from '../kit.js'
import { ULTS } from './sim.js'
const { sin, cos, PI } = Math,
  tau = 2 * PI
// Main arm, free arm, spread, torso twist, lean at release.
const gestures = [
  [2.55, 1.15, 0.45, -0.48, -0.23],
  [1.6, 2.32, 0.7, 0.55, -0.18],
  [0.74, 0.74, 1.47, 1.1, 0.08],
  [1.28, 1.28, 0.35, 0, 0.55],
  [2.23, 2.23, 0.95, 0, -0.32],
  [1.63, 0.38, 1.04, -1.12, 0.16],
  [0.38, 0.38, 0.48, 0, 0.43],
  [1.56, 1.88, 1.21, 0.32, -0.12],
]
export function castPose(h, p, t, elapsed) {
  const charging = p.state === 'chant' || p.state === 'rescue'
  if (!charging && (p.state !== 'idle' || elapsed == null || elapsed >= 0.64)) return
  const progress = charging ? p.chant : 1
  const weight = charging ? ramp(progress, 0, 0.1) : 1 - ramp(elapsed, 0.21, 0.64)
  const thrust = charging ? 0 : ramp(elapsed, 0, 0.17)
  const breath = sin(t * 5) * 0.045
  const [left, right, spread, twist, lean] = gestures[p.race]
  const mix = (a, b) => a + (b - a) * thrust
  const pose = (a, b) => a + (b - a) * weight
  const wind = ramp(progress, 0.68, 1)
  h.body.rotation.x = pose(h.body.rotation.x, mix(0.17 + breath - 0.28 * wind, lean))
  h.body.rotation.y = pose(h.body.rotation.y, mix(-twist * 0.32, twist))
  h.head.rotation.x = pose(h.head.rotation.x, mix(0.19 - 0.46 * wind, -lean * 0.6))
  h.head.rotation.y -= h.body.rotation.y * 0.55 * weight
  // Sink into the knees with both feet planted. Same two-link solve as poseHero.
  const sink = weight * mix(0.09 - 0.05 * wind, p.race === 6 ? 0.15 : 0.02)
  h.hip.position.y -= sink
  for (const { thigh, shin, foot } of h.legs) {
    const y = (thigh.position.y -= sink)
    const dz = foot.position.z - thigh.position.z,
      dy = y - 0.129 - foot.position.y
    const a = Math.atan2(dz, dy) + Math.acos(Math.min(1, Math.hypot(dy, dz) / 0.76))
    thigh.rotation.x = -a
    shin.position.y = y - 0.38 * cos(a)
    shin.position.z = thigh.position.z + 0.38 * sin(a)
    shin.rotation.x = a - 2 * Math.atan2(dz, dy)
  }
  for (const { arm, elbow, s } of h.arms) {
    arm.rotation.x = pose(arm.rotation.x, -mix(0.62 + wind * 0.64 + breath, s < 0 ? left : right))
    arm.rotation.z = pose(arm.rotation.z, s * mix(0.62 + breath, spread))
    arm.rotation.y = pose(arm.rotation.y, -s * mix(0.14, 0.06))
    elbow.rotation.x = pose(elbow.rotation.x, -mix(1.06 + breath, 0.28))
  }
}

// Tapered curved volume. A narrow highlight travels along the crest.
function plume(path, shade) {
  const points = [],
    colors = [],
    indices = [],
    ink = new T.Color()
  const n = 48,
    m = 10
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      const u = i / n,
        b = (tau * j) / m,
        k = i * (m + 1) + j
      points.push(...path(u, sin(b), cos(b)))
      shade(ink, u, b).toArray(colors, k * 3)
      if (i < n && j < m) indices.push(k, k + 1, k + m + 1, k + 1, k + m + 2, k + m + 1)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.setIndex(indices)
  return g
}

// A single instanced draw per shape, including all targets of an arena-wide cast.
function effect(scene, x, z) {
  const root = new T.Group(),
    steps = [],
    temp = new T.Object3D(),
    ink = new T.Color()
  scene.add(root)
  root.position.set(x, 0.065, z)
  function batch(shape, n, draw, opacity = 1, light = false) {
    const m = new T.MeshBasicMaterial({
      transparent: true,
      vertexColors: !!shape.attributes.color,
      forceSinglePass: true,
      side: T.DoubleSide,
      depthWrite: false,
      blending: light ? T.AdditiveBlending : T.NormalBlending,
    })
    const o = new T.InstancedMesh(shape, m, n)
    o.frustumCulled = false
    root.add(o)
    function put(i, c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
      temp.position.set(x, y, z)
      temp.rotation.set(rx, ry, rz, 'YXZ')
      temp.scale.set(w, h, d)
      temp.updateMatrix()
      o.setMatrixAt(i, temp.matrix)
      o.setColorAt(i, ink.set(c))
    }
    steps.push((t, a) => {
      m.opacity = a * opacity
      for (let i = 0; i < n; i++) draw(put, i, t, (i * tau) / n)
      o.instanceMatrix.needsUpdate = true
      if (o.instanceColor) o.instanceColor.needsUpdate = true
    })
  }
  const gems = (n, draw, ...opts) => batch(new T.OctahedronGeometry(1), n, draw, ...opts)
  function ring(color, r, width, opacity = 1, n = 1, arc = tau, spin = 0) {
    batch(
      new T.RingGeometry(1 - width, 1, 64, 1, 0, arc),
      n,
      (put, i, t, a) => {
        const k = r(t)
        put(i, color, 0, 0.008, 0, k, k, 1, -PI / 2, a + t * spin)
      },
      opacity,
    )
  }
  return {
    root,
    batch,
    gems,
    ring,
    draw(t, a) {
      for (const f of steps) f(t, a)
    },
    dispose() {
      for (const o of root.children) {
        o.geometry.dispose()
        o.material.dispose()
        o.dispose()
      }
      root.removeFromParent()
    },
  }
}
const white = 0xfff9d8
function sigil(scene, p) {
  const fx = effect(scene, p.x, p.z),
    c = p.rescue ? 0x69ffb0 : ULTS[p.race].color
  fx.ring(0x112347, () => 1.18, 0.96, 0.32)
  fx.ring(c, () => 1.2, 0.025)
  fx.ring(white, () => 1.11, 0.035, 0.95, 8, 0.58, 3)
  fx.ring(c, (t) => 0.55 + 0.19 * t, 0.045, 0.93, 4, 1.35, -5)
  fx.gems(16, (put, i, t, a) => {
    const b = a - 2 * t,
      k = i % 2 ? 0.072 : 0.13
    put(i, i % 2 ? white : c, 0.91 * sin(b), 0.02, 0.91 * cos(b), k * 0.58, 0.024, k * 1.6, 0, b)
  })
  fx.gems(
    32,
    (put, i, t, a) => {
      const v = (i * 0.618 + t * 1.6 + t * t) % 1,
        b = a + t * 6,
        r = (1 - v) * 0.92 + 0.12,
        k = sin(v * PI) * (0.022 + 0.052 * t)
      put(i, i % 3 ? c : white, r * sin(b), v * (0.85 + 0.9 * t), r * cos(b), k, k * 2.6, k, 0, b)
    },
    0.91,
    true,
  )
  fx.batch(
    new T.SphereGeometry(1, 16, 10),
    4,
    (put, i, t) => {
      const k = (0.07 + 0.13 * t) * (1 + i * 0.51) * (1 + 0.07 * sin(t * 23))
      put(i, i ? c : white, 0, 0.91 + 0.46 * t, 0.52, k, k, k)
    },
    0.35,
    true,
  )
  return fx
}
function shatter(scene, e) {
  const f = effect(scene, e.x, e.z)
  f.batch(new T.RingGeometry(0.94, 1.16, 6, 1, 0, 0.47), 12, (put, i, t, a) => {
    const b = a + 0.24,
      r = t * 0.85
    put(
      i,
      i % 2 ? 0xff9a70 : white,
      r * cos(b),
      sin(PI * t) * (0.25 + 0.09 * (i % 4)),
      -r * sin(b),
      1,
      1,
      1,
      -PI / 2 + t * (i % 2 ? 0.68 : -0.68),
      a,
      t * 0.55,
    )
  })
  f.gems(38, (put, i, t, a) => {
    const r = 0.45 + (i % 5) * 0.14 + t * 1.18,
      k = 0.055 * (1 - t * 0.6)
    put(
      i,
      i % 3 ? 0xff654d : white,
      sin(a) * r,
      0.06 + sin(t * PI) * (0.35 + (i % 6) * 0.18),
      cos(a) * r,
      k,
      k * 3,
      k * 0.45,
      t * 8,
      a,
      t * 4,
    )
  })
  return f
}
function cast(scene, e) {
  const f = effect(scene, e.x, e.z),
    { ring, gems, batch } = f,
    c = ULTS[e.race].color
  const rise = (t) => ramp(t, 0, 0.26)
  const targets = e.targets?.length ? e.targets : [e]
  const box = () => new T.BoxGeometry()
  switch (e.race) {
    case 0: // Golden pennants rising behind each ally
      batch(box(), targets.length * 13, (put, i, t) => {
        const q = targets[Math.floor(i / 13)],
          j = i % 13,
          x = q.x - e.x - 0.56,
          z = q.z - e.z - 0.32,
          k = rise(t)
        if (!j) return put(i, white, x, 1.15 * k, z, 0.045, 2.3 * k, 0.045)
        const h = (0.93 - 0.02 * j - 0.29 * sin((j * PI) / 12)) * k
        put(
          i,
          j === 1 || j === 12 || j === 6 ? white : c,
          x + 0.07 * j,
          (2.18 + 0.09 * sin(j * 0.52 - 10 * t)) * k - h / 2,
          z + 0.12 * sin(j * 0.4 - 9 * t),
          0.075,
          h,
          0.04,
        )
      })
      ring(c, (t) => 0.6 + 3.4 * rise(t), 0.04, 0.68, 12, 0.45, 1)
      gems(
        24,
        (put, i, t, a) => put(i, white, sin(a) * 1.3, t * (1 + (i % 4)), cos(a) * 1.3, 0.04, 0.36, 0.04),
        0.8,
        true,
      )
      break
    case 1: // Leaf fletching follows each arrow to the actual hit point
      gems(targets.length * 15, (put, i, t) => {
        const q = targets[Math.floor(i / 15)],
          j = i % 15,
          b = (Math.floor(j / 3) * tau) / 5,
          v = ramp(t, ((j / 3) | 0) * 0.061, 0.38 + ((j / 3) | 0) * 0.061),
          leaf = j % 3
        const y = 3.6 * (1 - v) + (leaf ? 0.81 : 0.37),
          k = 1 - ramp(t, 0.54, 1)
        put(
          i,
          leaf ? c : white,
          q.x - e.x + 0.4 * sin(b) + y * 0.28 + (leaf ? (leaf === 1 ? 0.09 : -0.09) : 0),
          y,
          q.z - e.z + 0.4 * cos(b),
          leaf ? 0.092 : 0.036,
          k * (leaf ? 0.26 : 0.56),
          0.046,
          0,
          0,
          leaf ? (leaf === 1 ? -0.83 : 0.47) : -0.28,
        )
      })
      break
    case 2: // Nine curved flame tails with ivory tips
      ring(c, (t) => e.r * rise(t), 0.048, 0.88, 9, 0.64, 2)
      batch(
        plume(
          (v, x, y) => {
            const b = v * 0.98,
              r = 0.57 + v * (e.r - 0.57),
              w = 0.42 * sin(v * PI) ** 0.74
            return [
              r * sin(b) + x * w * cos(b),
              0.18 + v * v * 1.58 + y * w,
              r * cos(b) - x * w * sin(b),
            ]
          },
          (ink, v, b) =>
            ink
              .set(v > 0.81 ? white : sin(b) > 0.3 ? 0xffc342 : 0xff3718)
              .multiplyScalar(0.74 + 0.26 * cos(b)),
        ),
        9,
        (put, i, t, a) => {
          const k = rise(t)
          put(i, 0xffffff, 0, 0, 0, k, k * (1 + 0.18 * sin(t * 11 + i)), k, 0, a + t * 2.45)
        },
      )
      gems(72, (put, i, t, a) => {
        const r = (2 + (i % 8) * 0.42) * rise(t)
        put(
          i,
          i % 2 ? white : c,
          sin(a + t) * r,
          t * (1 + (i % 4)),
          cos(a + t) * r,
          0.044,
          0.106,
          0.044,
          0,
          a + t,
          0.61,
        )
      })
      break
    case 3:
      ring(0xff5417, (t) => e.r * rise(t), 0.77, 0.29, 7, 0.84, -1)
      batch(
        plume(
          (v, x, y) => {
            const k = (1 - v) ** 0.67
            return [0.52 * x * k + 0.2 * sin(7 * v) + 0.31 * v, v * 2, 0.57 * y * k - 0.36 * v]
          },
          (ink, v, b) => ink.set(v < 0.2 ? white : v < 0.52 + 0.13 * sin(3 * b) ? 0xffb619 : 0xff381c),
        ),
        39,
        (put, i, t, a) => {
          const r = (1.39 + (i % 3) * 1.02) * rise(t),
            k = 0.84 + 0.27 * sin(i * 4 + 17 * t)
          put(i, 0xffffff, r * sin(a), 0.03, r * cos(a), 1, k * rise(t) * (0.6 + (i % 3) * 0.3), 1, 0, a)
        },
        0.88,
      )
      gems(
        78,
        (put, i, t, a) => {
          const r = (1.6 + (i % 3)) * rise(t),
            v = (i * 0.618 + t * 1.6) % 1
          put(i, 0xffdb68, r * sin(a), 0.4 + v * 2.15, r * cos(a), 0.038, 0.15, 0.038, 0.4, a)
        },
        0.9,
        true,
      )
      break
    case 4:
      ring(c, (t) => 15 * ramp(t, 0, 0.72), 0.08, 0.33)
      gems(
        targets.length * 12,
        (put, i, t) => {
          const q = targets[Math.floor(i / 12)],
            b = (i * PI) / 3,
            k = rise(t)
          put(
            i,
            i % 2 ? 0x49aaff : c,
            q.x - e.x + 0.49 * sin(b),
            i % 12 < 6 ? 0.02 : 0.35 * k,
            q.z - e.z + 0.49 * cos(b),
            0.12,
            k * (i % 12 < 6 ? 0.025 : q.frozen === false ? 0 : 0.71),
            i % 12 < 6 ? 0.88 : 0.14,
            0.35,
            b,
          )
        },
        0.85,
      )
      gems(120, (put, i, t, a) => {
        const r = 1 + (i % 13)
        put(i, white, sin(a) * r, 3 * ((i * 0.61 + 1 - t) % 1), cos(a) * r, 0.055, 0.11, 0.055, t * 9, a)
      })
      break
    case 5:
      batch(
        plume(
          (v, x, y) => {
            const b = 4.9 * v,
              r = 0.55 + (e.r - 0.55) * v,
              w = 0.61 * sin(v * PI) ** 0.54
            return [(r + x * w) * sin(b), 0.24 + 0.86 * v * v + y * w * 0.62, (r + x * w) * cos(b)]
          },
          (ink, v, b) =>
            ink.set(cos(b) > 0.82 + 0.12 * sin(v * 32) ? white : sin(b) > 0 ? 0x55eaff : 0x197edc),
        ),
        4,
        (put, i, t, a) => {
          const k = 1 - 0.78 * t
          put(i, 0xffffff, 0, 0, 0, k, 1, k, 0, a + 7 * t)
        },
        0.89,
      )
      gems(96, (put, i, t, a) => {
        const r = (2 + (i % 12) * 0.43) * (1 - 0.78 * t),
          b = a + t * 6
        put(
          i,
          i % 3 ? white : c,
          r * sin(b),
          0.3 + 0.79 * sin(a * 19 + t * 6) ** 2,
          r * cos(b),
          0.15,
          0.05,
          0.05,
          0,
          b,
        )
      })
      ring(0x428aff, (t) => e.r * (1 - 0.85 * t), 0.15, 0.36)
      break
    case 6:
      batch(
        new T.IcosahedronGeometry(1, 1),
        targets.length,
        (put, i, t) => {
          const q = targets[i],
            k = rise(t)
          put(i, c, q.x - e.x, 0.39, q.z - e.z, k, k * 1.21, k, 0, t)
        },
        0.18,
      )
      batch(new T.CylinderGeometry(0.24, 0.32, 1, 6), targets.length * 9, (put, i, t) => {
        const q = targets[Math.floor(i / 9)],
          b = (i * tau) / 9,
          h = (0.52 + 0.27 * (i % 2)) * rise(t)
        put(
          i,
          i % 2 ? 0x985739 : c,
          q.x - e.x + 0.93 * sin(b),
          h * 0.38,
          q.z - e.z + 0.93 * cos(b),
          1,
          h,
          1,
          -0.36,
          b,
        )
      })
      break
    case 7:
      gems(targets.length * 10, (put, i, t) => {
        const q = targets[Math.floor(i / 10)],
          b = (i * tau) / 10,
          k = rise(t)
        put(
          i,
          i % 2 ? c : 0xffdfed,
          q.x - e.x + 0.27 * k * sin(b),
          0.09,
          q.z - e.z + 0.27 * k * cos(b),
          0.14 * k,
          0.1,
          0.27 * k,
          -0.54 + 0.49 * k,
          b,
        )
      })
      gems(62, (put, i, t, a) => {
        const r = 0.51 + t * (1 + (i % 5)),
          b = a + t * 2
        put(
          i,
          i % 3 ? c : white,
          r * sin(b),
          0.14 + sin(t * PI) * (0.65 + (i % 6) * 0.39),
          r * cos(b),
          0.085,
          0.035,
          0.155,
          t * 8 + a,
          b,
          t * 9,
        )
      })
  }
  return f
}
export function ultimateArt(scene) {
  const charges = new Map(),
    bursts = [],
    releases = new Map()
  function event(e) {
    if (e.k === 'ult') {
      bursts.push({ fx: cast(scene, e), age: 0, duration: 1.22 })
      releases.set(e.id, 0)
    }
    if (e.k === 'chant' && e.what === 'break')
      bursts.push({ fx: shatter(scene, e), age: 0, duration: 0.52 })
  }
  function draw(players, dt) {
    for (const [id, f] of charges)
      if (!players.some((p) => p.id === id && p.chant)) {
        f.dispose()
        charges.delete(id)
      }
    for (const p of players) {
      if (p.chant) {
        if (!charges.has(p.id)) charges.set(p.id, sigil(scene, p))
        const f = charges.get(p.id)
        f.root.position.set(p.x, 0.065, p.z)
        f.root.rotation.y = p.yaw
        f.draw(p.chant, ramp(p.chant, 0, 0.07))
      }
      if (releases.has(p.id)) {
        const time = releases.get(p.id) + dt
        if (time >= 0.64 || p.state !== 'idle') releases.delete(p.id)
        else releases.set(p.id, time)
      }
    }
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i],
        t = (b.age += dt) / b.duration
      if (t >= 1) {
        b.fx.dispose()
        bursts.splice(i, 1)
      } else b.fx.draw(t, 1 - ramp(t, 0.51, 1))
    }
  }
  return {
    event,
    draw,
    releases,
    clear() {
      draw([], 2)
      releases.clear()
    },
  }
}
