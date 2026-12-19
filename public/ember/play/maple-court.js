// Built from the exact gameplay footprint. Only scenery outside it may be tall.
import { T, group, mesh, ball, box, cone, rod, batch, rockGeo, shadow, glow } from '../kit.js'
import { WORLDS, MAP_SCALE as S, LANTERNS } from './sim.js'
const { PI, sin, cos } = Math
const red = 0xb8281d,
  wood = 0x632c2a,
  ink = 0x253049,
  gold = 0xe8a345,
  cream = 0xffdf97
// sky, turf, paving, leaf, canopy, water, key light
const swatches = [
  [0xffdf95, 0x89ac55, 0xd4b993, 0xff9a27, 0xc83624, 0x57b0ac, 0xffedcf],
  [0x95e4e2, 0x4b9365, 0xc18755, 0xf5cb51, 0x167871, 0x208da9, 0xfff5d9],
  [0x505497, 0x314965, 0x627294, 0xff8449, 0xa32c56, 0x244077, 0xb7caff],
  [0x8fb2c5, 0x537469, 0x859897, 0xe47736, 0x156456, 0x3a6274, 0xeaf3ff],
  [0xf79673, 0x909744, 0xae8876, 0xf0ac1f, 0xd64a22, 0x557283, 0xffcf92],
  [0xefacc7, 0x537e70, 0xbb8e84, 0xffb048, 0xba3054, 0x356a86, 0xffddd0],
  [0x373660, 0x364554, 0x625674, 0xff7530, 0xab2333, 0x293254, 0xb1c9ff],
  [0xa33848, 0x4c2037, 0x4b3b51, 0xff7825, 0xab1731, 0x541a32, 0xffbe85],
]
const lit = new T.MeshBasicMaterial({ color: 0xffb448 })
function disk(p, c, r, h, x = 0, z = 0) {
  const m = mesh(p, new T.CircleGeometry(r, 64), c, x, h, z)
  m.rotation.x = -PI / 2
  m.castShadow = false
}
function ring(p, c, r, w, h, x = 0, z = 0) {
  const m = mesh(p, new T.RingGeometry(r - w, r, 80), c, x, h, z)
  m.rotation.x = -PI / 2
  m.castShadow = false
}
function crest(p, x, y, z, k, color) {
  const g = group(p, x, y, z)
  for (let i = -2; i <= 2; i++) {
    const a = i * 0.674,
      r = (i === 0 ? 0.48 : abs(i) === 1 ? 0.39 : 0.31) * k
    const b = ball(g, color, sin(a) * r, 0, -cos(a) * r, 0.177 * k, 0.009, r, rockGeo)
    b.rotation.y = -a
  }
  box(g, color, 0, 0, 0.122 * k, 0.047 * k, 0.012, 0.456 * k)
  return g
}
const abs = Math.abs
function house(p, x, z, k, tier) {
  const a = group(p, x, 0, z)
  a.scale.setScalar(k)
  for (let j = 0; j < tier; j++) {
    const w = 2.32 - j * 0.33,
      y = j * 1.53
    box(a, 0xffd898, 0, y + 0.72, 0, w * 1.55, 1.5, w * 1.45)
    for (let i = -3; i <= 3; i++) {
      box(a, wood, i * w * 0.248, y + 0.74, w * 0.736, 0.078, 1.56, 0.14)
      if (i < 3) box(a, lit, (i + 0.5) * w * 0.248, y + 0.793, w * 0.731, w * 0.167, 0.6, 0.032)
    }
    box(a, red, 0, y + 0.41, w * 0.78, w * 1.92, 0.071, 0.076)
    for (let i = 0; i < 4; i++) {
      const b = cone(
        a,
        i ? ink : gold,
        0,
        y + 1.48 + i * 0.148,
        0,
        w * (1.44 - i * 0.184),
        w * (1.54 - i * 0.184),
        0.211,
        4,
      )
      b.rotation.y = PI / 4
    }
  }
  cone(a, gold, 0, tier * 1.53 + 0.72, 0, 0.02, 0.134, 0.88, 8)
}
export function court(scene, index) {
  const stage = index | 0,
    [sky, turf, stone, leaf, crown, water, key] = swatches[stage]
  const night = stage === 2 || stage >= 6,
    world = group(scene),
    tops = [],
    faders = []
  function split(x, z, gate = false) {
    const g = group(scene, x, 0, z)
    const entry = { g, mats: [], x, z, gate, a: 1 }
    faders.push(entry)
    return g
  }
  let seed = 193 + stage
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const rock = (p, c, x, y, z, w, h, d = w) => ball(p, c, x, y, z, w, h, d, rockGeo)
  const WORLD=WORLDS[0], main={x1:6,z0:-4.6,z1:4.4},path={z0:-8.6}
  world.scale.set(S,1,S)
  const cover=group(scene)
  box(world, water, 0, -0.59, 0, 75, 0.11, 75)
  box(world, turf, 0, -0.233, -0.1, 12.27, 0.423, 9.26)
  for (let i = 0; i < 93; i++) {
    const x = rand() * 23 - 11.5,
      z = rand() * 18 - 10
    if (abs(x) < 6.18 && abs(z) < 5) continue
    box(world, night ? 0xffaf70 : 0xb4f1df, x, -0.525, z, 0.15 + rand() * 0.74, 0.01, 0.025)
  }
  // Thresholds are flush. The north span is the only walkable extension.
  for (let i = 0; i < 12; i++)
    box(world, i % 2 ? wood : 0x995339, 0, -0.074, path.z0 + (i + 0.5) / 3, 2.8, 0.144, 0.319)
  for (let s of [-1, 1]) {
    box(world, red, s * 1.49, 0.357, -6.62, 0.086, 0.093, 4.11)
    for (let j = 0; j <= 4; j++) {
      box(world, wood, s * 1.49, 0.032, -4.69 - j * 0.989, 0.137, 1.01, 0.137)
      ball(world, gold, s * 1.49, 0.563, -4.69 - j * 0.989, 0.094)
    }
  }
  const tint = (n) => new T.Color(stone).multiplyScalar(0.81 + n * 0.07)
  if (stage === 1 || stage === 3) {
    for (let i = 0; i < 27; i++) {
      const x = -6 + ((i + 0.5) * 12) / 27
      for (let j = 0; j < 3; j++)
        box(world, tint((i + 2 * j) % 4), x, -0.069, -3.1 + j * 3, 0.433, 0.13, 2.985)
    }
    for (let side of [-1, 1])
      for (let x of [-5, -3, -1, 1, 3, 5]) {
        box(world, ink, x, 0.001, side * 3.27 - 0.1, 1.99, 0.005, 0.16)
        for (let f of [-1, 1]) disk(world, gold, 0.046, 0.006, x + 0.81 * f, side * 3.27 - 0.1)
      }
  } else {
    for (let i = 0; i < 12; i++)
      for (let j = 0; j < 9; j++) {
        const x = i - 5.5,
          z = j - 4.1
        if (stage === 0 && abs(x) > 1 && abs(z) > 0.84 && Math.hypot(x, z) > 3.2 + rand() * 0.66) continue
        if (stage === 4 && (i + j) % 4 === 0) continue
        box(world, tint(Math.floor(rand() * 5)), x, -0.077, z, 0.983, 0.144, 0.983, 0.041)
      }
  }
  // Unique compositions: garden, timber crossing, festival quay, dojo, market, promenade, torch gate, eclipse dais.
  if (stage === 0) {
    for (let s of [-1, 1])
      for (let i = 0; i < 5; i++) {
        const o = rock(
          world,
          tint(i % 4),
          s * (2.16 + i * 0.785),
          -0.023,
          2.91 + sin(i) * 0.31,
          0.382,
          0.031,
          0.259,
        )
        o.rotation.y = rand() * 0.81
      }
  } else if (stage === 1) {
    for (let s of [-1, 1])
      for (let i = -2; i <= 2; i++) {
        box(world, red, 2 * i, 0.001, s * 2.78, 1.98, 0.003, 0.063)
        box(world, cream, 2 * i, 0.001, s * 2.65, 1.98, 0.003, 0.031)
      }
  } else if (stage === 2) {
    for (let x of [-4, 0, 4])
      for (let z of [-2, 2]) {
        ring(world, gold, 1.17, 0.027, 0.001, x, z)
        crest(world, x, 0.002, z, 0.72, 0xcb855a)
      }
  } else if (stage === 4) {
    for (let s of [-1, 1]) {
      box(world, 0x974030, 0, 0.002, 0, 2.25, 0.007, 9.01)
      box(world, gold, s * 0.976, 0.007, 0, 0.041, 0.004, 9.01)
      for (let i = -3; i <= 3; i++)
        box(world, 0xd78345, s * 0.758, 0.009, i * 1.19, 0.24, 0.005, 0.24).rotation.y = 0.785
    }
  } else if (stage === 5) {
    for (const x of [-3, 3]) for (let z = -3; z <= 3; z += 2) {
      ring(world, cream, .7, .032, .004, x, z)
      crest(world, x, .006, z, .48, wood)
    }
  } else if (stage === 6) {
    for (const side of [-1, 1]) for (let z = -3; z <= 3; z += 1.5) {
      box(world, gold, side * 1.25, .004, z, 2.56, .006, .07).rotation.y = side * .31
      disk(world, red, .16, .008, side * 2.65, z - .42)
    }
  } else {
    const boss = stage === 7
    disk(world, boss ? 0x402739 : 0xa59874, 3.88, 0.001)
    for (let i of [1.48, 1.58, 3.52, 3.78]) ring(world, boss ? gold : ink, i, 0.035, 0.005)
    for (let i = 0; i < 32; i++) {
      const a = (i * PI) / 16
      box(
        world,
        i % 4 === 0 ? gold : 0xc66b40,
        3.63 * cos(a),
        0.006,
        3.63 * sin(a),
        0.133,
        0.008,
        0.084,
      ).rotation.y = -a
    }
    crest(world, 0, 0.009, 0, 1.34, boss ? red : wood)
  }
  for (let i = 0; i < 128; i++) {
    const x = rand() * 11.9 - 5.95,
      z = rand() * 8.92 - 4.56
    if (abs(x) < 3 && abs(z) < 2 && i % 7) continue
    rock(world, i % 3 ? leaf : crown, x, 0.012, z, 0.067, 0.008, 0.036).rotation.y = rand() * PI
  }
  // North and lateral architecture remains beyond play bounds.
  box(world, ink, 0, -0.48, -11.4, 29, 0.95, 5.55)
  house(world, 0, -12.1, stage === 7 ? 1.59 : 1.02, stage === 7 ? 4 : 2)
  for (let s of [-1, 1]) {
    for (let i = 0; i < 2; i++)
      house(world, s * (5 + i * 4.7), -11 + rand(), 0.78 + rand() * 0.34, 1 + ((stage + i) % 3))
    if (stage === 4)
      for (let i = 0; i < 3; i++) {
        const x = 7.68 * s,
          z = -4.22 + i * 3
        box(world, wood, x, 0.15, z, 2.41, 1.47, 2.83)
        for (let j = 0; j < 7; j++)
          box(world, j % 2 ? cream : red, x, 1.92, z - 0.418 * (j - 3), 2.63, 0.14, 0.421).rotation.z =
            0.19 * s
        for (let j of [-1, 1]) box(world, wood, x - 0.96 * s, 1, z + j * 1.24, 0.092, 1.9, 0.091)
      }
  }
  for (const o of WORLD.obstacles) {
    if (o.tag === 'rock') {
      const h = o.z > 3.34 ? 0.214 : 0.51
      cone(cover, 0x52516a, o.x, -0.05, o.z, o.r * 0.72, o.r, h, 10)
      rock(cover, stage === 7 ? 0x743741 : turf, o.x, h * 0.38, o.z, o.r * 0.71, h * 0.285, o.r * 0.68)
    } else if (o.tag === 'tree') {
      const p = group(cover, o.x, 0, o.z)
      rock(p, ink, 0, -0.34, 0, 0.701, 0.471, 0.672)
      rock(p, turf, 0, -0.01, 0, 0.553, 0.146, 0.554)
      cone(p, wood, 0, 0.73, 0, o.r * 0.57, o.r, 2.44, 8)
      const top = split(o.x, o.z)
      for (let j = 0; j < 7; j++) {
        const a = j * 2.399,
          x = cos(a) * 0.92,
          z = sin(a) * 0.92
        rod(top, wood, [0, 1.35, 0], [x, 2.48, z], 0.128, 0.064)
        rock(top, j % 3 ? crown : leaf, x, 2.73 + rand() * 0.51, z, 1.09, 0.884)
      }
      rock(top, leaf, 0, 3.67, 0, 1.196, 0.846)
    }
  }
  for (let s of [-1, 1]) {
    for (let j = 0; j < 12; j++) {
      const x = s * (2.63 + rand() * 4.1),
        z = -5.68 - rand() * 3
      rock(world, ink, x, -0.46, z, 1.39, 0.589)
      rock(world, crown, x, 0.02, z, 1.23, 0.57)
      if (stage === 3) {
        for (let k = 0; k < 5; k++)
          cone(
            world,
            k % 2 ? 0x446143 : 0x779354,
            x + k * 0.219,
            1.55,
            z,
            0.055,
            0.088,
            4.11 + rand() * 1.6,
            7,
          )
      } else {
        cone(world, wood, x, 0.57, z, 0.094, 0.249, 2.15, 8)
        rock(world, j % 3 ? crown : leaf, x, 1.95 + rand(), z, 1.31, 1.28)
      }
    }
  }
  // Border reeds, red spider lilies and clusters of wildflowers stay off the path.
  for (let s of [-1, 1])
    for (let j = 0; j < 18; j++) {
      const x = s * (6.06 + rand() * 0.12),
        z = -4.35 + rand() * 8.6
      if (abs(z) < 1.84) continue
      rock(world, turf, x, -0.172, z, 0.232, 0.206, 0.336)
      for (let i = -1; i <= 1; i++) {
        const plant = cone(world, turf, x, 0.098, z + 0.08 * i, 0.008, 0.048, 0.168 + rand() * 0.26, 4)
        plant.rotation.z = i * 0.57
      }
      if (j % 2) rock(world, j % 3 ? leaf : cream, x, 0.206, z, 0.075, 0.067)
    }
  // South rim is kept below ankle height.
  for (const z of [main.z0, main.z1]) {
    for (let s of [-1, 1]) box(world, wood, s * 3.72, 0.004, z, 4.53, 0.048, 0.092)
  }
  box(world, gold, 0, 0.006, main.z1, 2.89, 0.042, 0.092)
  for (let s of [-1, 1]) {
    box(world, wood, main.x1 * s, 0.001, -0.1, 0.09, 0.06, 9)
    for (let z of [-4.35, 3.97]) {
      const x = 6.28 * s
      box(world, wood, x, 0.414, z, 0.22, 1.86, 0.22)
      box(world, gold, x, 1.33, z, 0.27, 0.102, 0.27)
    }
  }
  // Gate lintel is independently faded when a traveller crosses behind it.
  const gate = split(0, -4.72*S, true)
  gate.scale.x=S
  for (let s of [-1, 1]) {
    cone(cover, ink, s * 1.84*S, 0.182, -4.72*S, 0.246, 0.25, 0.407)
    cone(gate, red, s * 1.84, 1.37, 0, 0.153, 0.192, 2.29)
    cone(gate, gold, s * 1.84, 0.482, 0, 0.205, 0.211, 0.08)
    box(gate, red, s * 1.84, 2.421, 0, 0.521, 0.143, 0.482)
  }
  box(gate, red, 0, 2.19, 0, 4.85, 0.157, 0.173)
  box(gate, red, 0, 2.571, 0, 5.22, 0.224, 0.37)
  box(gate, ink, 0, 2.718, 0, 5.56, 0.124, 0.592)
  for (let s of [-1, 1]) box(gate, ink, s * 2.756, 2.79, 0, 0.682, 0.134, 0.603).rotation.z = s * 0.239
  box(gate, gold, 0, 2.393, 0.18, 0.43, 0.602, 0.071)
  box(gate, ink, 0, 2.393, 0.23, 0.361, 0.525, 0.062)
  function lamp(p, x, y, z, k) {
    const g = group(p, x, y, z)
    g.scale.setScalar(k)
    ball(g, night ? lit : red, 0, 0, 0, 0.205, 0.276, 0.205)
    for (const s of [-1, 1]) {
      cone(g, ink, 0, s * 0.244, 0, 0.128, 0.128, 0.075, 8)
      cone(g, gold, 0, s * 0.158, 0, 0.185, 0.185, 0.02)
    }
    cone(g, gold, 0, -0.371, 0, 0.024, 0.061, 0.183)
  }

  for (let s of [-1, 1]) {
    if (stage === 2 || stage >= 6)
      for (let j = 0; j < 6; j++) {
        const x = s * (2.62 + j * 0.76)
        const y = 2.08 - 0.48 * sin(j * 0.58)
        lamp(world, x, y, -5.16, 1.07)
        rod(
          world,
          wood,
          [x, y + 0.25, -5.16],
          [x + 0.76 * s, 2.33 - 0.48 * sin((j + 1) * 0.58), -5.16],
          0.018,
        )
      }
    if (stage === 3 || stage === 7)
      for (let j = 0; j < 3; j++) {
        const x = s * (2.93 + j * 1.31)
        rod(world, gold, [x, 0, -4.99], [x, 2.96, -4.99], 0.047)
        box(world, stage === 3 ? ink : red, x, 1.99, -4.99, 0.721, 1.69, 0.046)
        box(world, gold, x, 1.47, -4.954, 0.519, 0.052, 0.018)
        box(world, cream, x, 2.21, -4.956, 0.315, 0.315, 0.014).rotation.z = PI / 4
      }
  }
  for (const [x, z] of LANTERNS) {
    shadow(cover, x, z, 0.616)
    box(cover, ink, x, 0.115, z, 0.81, 0.23, 0.81, 0.051)
    box(cover, stone, x, 0.262, z, 0.643, 0.102, 0.643, 0.027)
    const p = split(x, z)
    tops.push(p)
    cone(p, ink, 0, 0.499, 0, 0.171, 0.235, 0.416, 8)
    box(p, ink, 0, 0.735, 0, 0.676, 0.107, 0.676, 0.032)
    box(p, glow, 0, 0.978, 0, 0.43, 0.421, 0.43)
    for (let s of [-1, 1])
      for (let d of [-1, 1]) box(p, wood, s * 0.214, 0.978, d * 0.214, 0.057, 0.452, 0.057)
    cone(p, night ? red : ink, 0, 1.305, 0, 0.204, 0.639, 0.284, 4).rotation.y = PI / 4
    ball(p, gold, 0, 1.512, 0, 0.093, 0.132, 0.093)
    if (night) sceneGlow(p)
  }
  function sceneGlow(p) {
    const o = mesh(p, new T.RingGeometry(0.68, 0.706, 32), lit, 0, 0.041, 0)
    o.rotation.x = -PI / 2
  }
  batch(world)
  batch(cover)
  for (let f of faders) {
    batch(f.g)
    f.g.traverse((o) => {
      if (o.isMesh) {
        o.material = o.material.clone()
        o.material.transparent = true
        f.mats.push(o.material)
      }
    })
  }
  return {
    index,
    world,
    tops,
    faders,
    sky,
    sunColor: key,
    dispose() {
      for (let g of [world, cover, ...faders.map((f) => f.g)]) {
        g.removeFromParent()
        g.traverse((o) => o.geometry?.dispose())
      }
      faders.forEach((f) => f.mats.forEach((m) => m.dispose()))
    },
  }
}
