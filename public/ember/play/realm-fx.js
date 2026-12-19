// Staged attack cues, in world metres. Combat resolves actual hits independently.
import { T, group, ball, box, cone, rod, mesh, rockGeo, glow, disposeHero, ramp } from '../kit.js'
import { atlas } from './realms.js'
import { MAIN } from './sim.js'
const { PI, sin, cos, min, max } = Math
export function sigil(scene, r, minor = false) {
  const root = group(scene),
    tick = [],
    mats = []
  const color = (hex, opacity = 1) => {
    const m = new T.MeshBasicMaterial({
      color: hex,
      transparent: true,
      opacity,
      side: T.DoubleSide,
      depthWrite: false,
    })
    mats.push(m)
    return m
  }
  const warn = color(0xff403b, 0.38),
    edge = color(0xffeba1, 0.89),
    active = color(atlas[r]?.[9] ?? 0xff8128, 0.84)
  function disk(p, x, z, R) {
    mesh(p, new T.RingGeometry(R - 0.05, R, 48).rotateX(-PI / 2), edge, x, 0.051, z)
    mesh(p, new T.CircleGeometry(R, 48).rotateX(-PI / 2), warn, x, 0.047, z)
  }
  function ray(g, x, z, X, Z, wide = 0.46) {
    const l = Math.hypot(X - x, Z - z),
      seg = group(g, x, 0, z)
    seg.rotation.y = Math.atan2(X - x, Z - z)
    box(seg, warn, 0, 0.04, l / 2, wide, 0.023, l)
    for (const s of [-1, 1]) box(seg, edge, s * wide * 0.5, 0.058, l / 2, 0.044, 0.021, l)
    const beam = group(seg)
    box(beam, active, 0, 0.55, l / 2, wide * 0.55, 0.24, l)
    box(beam, glow, 0, 0.55, l / 2, 0.065, 0.07, l)
    return beam
  }
  function timed(start, duration, fn) {
    const p = group(root),
      draw = fn(p)
    tick.push((t) => {
      const u = (t - start) / duration
      p.visible = u >= 0 && u < 1
      if (p.visible) draw(u)
    })
  }
  if (r === 0) {
    for (let i = 0; i < 6; i++)
      timed(0.29 * i, 1.28, (g) => {
        const x = 3.1 * sin(i * 2.4),
          z = 1 + 2.2 * cos(i * 2.4)
        disk(g, x, z, 1.03)
        const leaf = group(g, x, 0, z)
        for (let j = -2; j <= 2; j++) {
          const piece = mesh(
            leaf,
            new T.OctahedronGeometry(1),
            j % 2 ? edge : active,
            0.28 * sin(j * 0.74),
            0.28 * cos(j * 0.74),
            0,
          )
          piece.scale.set(0.109, 0.327, 0.066)
          piece.rotation.z = -j * 0.74
        }
        return (u) => {
          leaf.position.y = 4.3 * (1 - u * u)
          leaf.rotation.y = u * PI * 2
        }
      })
  } else if (r === 1) {
    for (let i = 0; i < (minor ? 1 : 2); i++)
      timed(i * 0.88, 1.07, (g) => {
        const beam = ray(g, 0, -1, i ? -4 : 4, 5.9, 1.17)
        for (let j = 0; j < 12; j++)
          ball(
            beam,
            j % 2 ? active : glow,
            0.36 * sin(j),
            0.52 + 0.33 * sin(j * 7),
            0.6 * j,
            0.058,
            0.16,
            0.24,
            rockGeo,
          )
        return (u) => {
          beam.scale.z = max(0.001, ramp(u, 0.69, 0.81))
          beam.scale.y = 0.01 + sin(PI * ramp(u, 0.63, 1)) * 1.45
        }
      })
  } else if (r === 2 && minor) {
    timed(0.43, 2.56, (g) => {
      const wave = mesh(g, new T.RingGeometry(0.94, 1, 80).rotateX(-PI / 2), active, 0, 0.08, -1)
      return (u) => wave.scale.setScalar(0.4 + u * 6)
    })
  } else if (r === 2) {
    const w = MAIN.x1 * 0.5
    for (let i = 0; i < 4; i++)
      timed(i * 0.42, 1.48, (g) => {
        g.position.x = (i - 1.5) * w
        box(g, warn, 0, 0.049, -0.14, w - 0.05, 0.018, 12.7)
        const foam = group(g)
        for (let j = 0; j < 18; j++) {
          const x = w * ((j + 0.5) / 18 - 0.5)
          ball(foam, active, x, 0.38, 0, 0.28, 0.51, 0.37, rockGeo)
          ball(foam, glow, x, 0.81 + 0.07 * sin(j), 0.13, 0.214, 0.145, 0.18, rockGeo)
        }
        return (u) => {
          foam.position.z = -6.2 + 12.4 * ramp(u, 0.45, 1)
          foam.scale.y = 0.08 + 0.89 * sin(PI * ramp(u, 0.34, 1))
        }
      })
  } else if (r === 3) {
    for (let i = 0; i < (minor ? 1 : 4); i++)
      timed(i * 0.34, 1.51, (g) => {
        const x = minor ? 1 : 1.72 * (i - 1.48),
          z = 2 + 0.75 * sin(i * 4)
        disk(g, x, z, 1.13)
        const meteor = ball(g, active, 0, 0, 0, 0.34, 0.42, 0.34, rockGeo)
        const burst = group(g, x, 0, z)
        for (let j = -3; j <= 3; j++) {
          const a = group(burst)
          a.rotation.y = j * 0.887
          box(a, active, 0, 0.083, 0.51, 0.123, 0.081, 1.02)
          cone(a, j % 2 ? edge : active, 0, 0.64, 0.412, 0, 0.158, 1.59, 6).rotation.x = 0.45
        }
        return (u) => {
          const q = ramp(u, 0, 0.63)
          meteor.visible = q < 1
          meteor.position.set(x * q, 0.16 + 1.42 * (1 - q) + 3 * sin(q * PI), -1 + (z + 1) * q)
          burst.scale.setScalar(max(0.001, sin(PI * ramp(u, 0.58, 1))))
        }
      })
  } else if (r === 4 || r === 5) {
    const path = minor
      ? [
          [0, -1],
          [1, 4],
        ]
      : r === 4
        ? [
            [0, -1],
            [3.9 * Math.SQRT2, 1.8 * Math.SQRT2],
            [-3.9 * Math.SQRT2, 1.8 * Math.SQRT2],
            [-1, 5],
          ]
        : [
            [0, -1],
            [-3.9 * Math.SQRT2, -1.8 * Math.SQRT2],
            [3.9 * Math.SQRT2, 1.8 * Math.SQRT2],
            [1, 5.6],
          ]
    for (let j = 1; j < path.length; j++)
      timed((j - 1) * 0.23, 1.99, (g) => {
        const beam = ray(g, ...path[j - 1], ...path[j], r === 4 ? 0.37 : 0.66)
        const gem = mesh(g, new T.OctahedronGeometry(0.31), active, path[j][0], 1.97, path[j][1])
        return (u) => {
          gem.rotation.y = 8 * u
          gem.position.y = 1.89 + 0.19 * sin(u * 11)
          beam.scale.z = max(0.001, ramp(u, 0.46, 0.59))
          beam.scale.y = 0.003 + 1.6 * sin(PI * ramp(u, 0.46, 1))
        }
      })
    if (minor && r === 4)
      timed(0.54, 1.81, (g) => {
        const shot = ray(g, 0, -1, -2.6, 5, 0.26)
        return (u) => {
          shot.scale.z = 0.001 + ramp(u, 0.22, 0.87)
        }
      })
  } else if (r === 6) {
    for (let j = 0; j < 9; j++)
      timed(0.163 * j, 1.4, (g) => {
        const x = j - 4,
          z = 2 + 0.83 * cos(j * 0.79)
        disk(g, x, z, 0.58)
        const lantern = group(g, x, 1, z)
        ball(lantern, active, 0, 0, 0, 0.251, 0.347, 0.251)
        for (const s of [-1, 1]) cone(lantern, edge, 0, 0.31 * s, 0, 0.17, 0.17, 0.07)
        return (u) => {
          lantern.position.y = 0.3 + 1.36 * (1 - ramp(u, 0.16, 0.71))
          lantern.scale.setScalar(0.5 + 0.51 * sin(u * PI) + 0.72 * sin(PI * ramp(u, 0.63, 1)))
        }
      })
  } else {
    for (let i = 0; i < 7; i++)
      timed(0.19 * i, 1.39, (g) => {
        const x = 3 * cos(i * 0.897),
          z = 1 + 2.71 * sin(i * 0.897)
        disk(g, x, z, 0.82)
        const sword = group(g, x, 0, z)
        cone(sword, active, 0, 0.72, 0, 0.148, 0, 1.47, 4)
        box(sword, edge, 0, 1.52, 0, 0.68, 0.088, 0.099)
        cone(sword, glow, 0, 1.69, 0, 0.041, 0.051, 0.44)
        return (u) => {
          sword.position.y = 4.3 * (1 - ramp(u, 0.33, 0.65))
          sword.scale.y = 1 - ramp(u, 0.81, 1)
        }
      })
  }
  root.traverse((o) => {
    o.castShadow = false
    o.receiveShadow = false
  })
  return {
    root,
    update(t) {
      tick.forEach((fn) => fn(t))
    },
    dispose() {
      disposeHero({ root })
      mats.forEach((m) => m.dispose())
    },
  }
}

// Short-lived hit visuals. The centre ray stops at the first piece of cover.
export function impact(scene, e, obstacles) {
  const g = group(scene, e.x, 0, e.z)
  g.rotation.y = e.yaw || 0
  const wave = e.k === 'surge'
  const add = (color, x, y, z, w, h, d) => {
    const mat = new T.MeshBasicMaterial({ color, transparent: true, depthWrite: false })
    const m = wave ? ball(g, mat, x, y, z, w, h, d, rockGeo) : box(g, mat, x, y, z, w, h, d)
    m.castShadow = m.receiveShadow = false
  }
  if (wave) {
    for (let i = 0; i < 55; i++) {
      const z = ((i + 0.45) * e.len) / 55
      add(
        i % 3 ? 0x78dfff : 0xfffbee,
        0.31 * e.w * sin(i * 4),
        0.14,
        z,
        0.41,
        0.27 + 0.18 * sin(i),
        0.59,
      )
    }
  } else {
    let l = 0.1
    for (; l < e.len; l += 0.09) {
      const x = e.x + l * sin(e.yaw),
        z = e.z + l * cos(e.yaw)
      if (
        obstacles.some((o) =>
          o.box
            ? Math.abs(x - o.x) < o.hx && Math.abs(z - o.z) < o.hz
            : Math.hypot(x - o.x, z - o.z) < o.r,
        )
      )
        break
    }
    for (let i = -1; i <= 1; i++)
      add(i ? 0x8fff9a : 0xffffcc, 0.21 * i, 0.19 * i, l / 2, i ? 0.041 : 0.12, 0.063, l)
  }
  return { g, t: 0, wave, straight: true }
}
