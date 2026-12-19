// 七境守關獸。每個模型各自建立關節，共用 realm-cast 的追蹤、蓄勢與命中時間。
import { T, group, shadow, box, ball, cone, rod, lock, mesh, batch, gold, ivory } from '../kit.js'
const { sin, cos, PI } = Math
const ink = 0x19192e,
  steel = 0x344366,
  jade = 0x219568,
  mint = 0xa8ee60,
  red = 0xc93823
const sides = [-1, 1]
function gem(p, c, x, y, z, w, h = w, d = w) {
  const o = mesh(p, new T.OctahedronGeometry(1), c, x, y, z)
  o.scale.set(w, h, d)
  return o
}
function eye(p, x, y, z, r, c) {
  ball(p, ink, x, y, z, r * 1.15, r * 1.2, r * 0.72)
  ball(p, c, x, y, z + r * 0.46, r * 0.79, r * 0.86, r * 0.39)
  ball(p, ink, x, y, z + r * 0.77, r * 0.35, r * 0.55, r * 0.17)
  ball(p, ivory, x - r * 0.17, y + r * 0.28, z + r * 0.95, r * 0.14)
}
// 交替落足，向前擺腿時提起足尖；甲蟹和蠍子的左右各三足。
function feet(v, pairs, h, w, color) {
  for (const s of sides)
    for (let i = 0; i < pairs; i++) {
      const z = (i - (pairs - 1) / 2) * 0.31
      const leg = group(v.pivot, s * 0.24, 0, z),
        knee = [s * w * 0.66, -h * 0.17, z * 0.37]
      rod(leg, color, [0, 0, 0], knee, 0.084, 0.106)
      ball(leg, gold, ...knee, 0.091)
      rod(leg, ink, knee, [s * w, -h, z * 0.77 + 0.07], 0.082, 0.017)
      batch(leg)
      v.joints.push(({ step, g }) => {
        const stride = s * sin(step + i * PI)
        leg.position.y = 0.112 * g * Math.max(0, stride)
        leg.rotation.x = 0.42 * s * g * cos(step + i * PI)
      })
    }
}
function mantis(v, p) {
  feet(v, 2, 0.7, 0.36, jade)
  ball(p, jade, 0, -0.04, -0.31, 0.31, 0.27, 0.63).rotation.x = 0.32
  rod(p, jade, [0, 0, 0], [0, 0.45, 0.16], 0.2, 0.115)
  cone(p, gold, 0, 0.3, 0.09, 0.16, 0.17, 0.076)
  const head = group(v.chest, 0, 0.55, 0.17)
  ball(head, mint, 0, 0, 0, 0.42, 0.215, 0.26)
  gem(head, ink, 0, -0.11, 0.17, 0.133, 0.15, 0.12)
  for (const s of sides) {
    eye(head, s * 0.29, 0.027, 0.132, 0.144, ivory)
    lock(head, jade, [s * 0.15, 0.1, 0], [s * 0.17, 0.52, -0.05], [s * 0.38, 0.62, -0.2], 0.034)
    ball(head, gold, s * 0.38, 0.62, -0.2, 0.04)
    const arm = group(v.chest, s * 0.19, 0.225, 0.14)
    rod(arm, jade, [0, 0, 0], [s * 0.46, -0.13, 0.18], 0.08, 0.13)
    ball(arm, gold, s * 0.46, -0.13, 0.18, 0.137)
    lock(arm, mint, [s * 0.46, -0.13, 0.18], [s * 0.91, 0.11, 0.34], [s * 0.68, 0.68, 0.53], 0.156)
    lock(arm, ivory, [s * 0.68, 0.62, 0.49], [s * 0.66, 0.16, 0.74], [s * 0.38, -0.21, 0.93], 0.092)
    batch(arm)
    v.joints.push(({ w, a, b }) => {
      arm.rotation.x = 0.11 * sin(w + s) - 0.46 * a + 0.83 * b
      arm.rotation.y = s * (0.36 * a - 0.84 * b)
    })
  }
  batch(head)
  v.joints.push(({ w, a }) => head.rotation.set(-0.22 * a, 0.16 * sin(w), 0.08 * cos(w)))
}
function crab(v, p) {
  feet(v, 3, 0.43, 0.62, red)
  ball(p, red, 0, 0, 0, 0.69, 0.38, 0.49)
  ball(p, ivory, 0, -0.09, 0.14, 0.55, 0.227, 0.394)
  cone(p, 0x167384, 0, 0.24, -0.08, 0.352, 0.613, 0.272, 8)
  cone(p, gold, 0, 0.143, -0.08, 0.59, 0.62, 0.051, 8)
  for (const s of sides) {
    rod(p, red, [s * 0.18, 0.1, 0.29], [s * 0.25, 0.39, 0.32], 0.078)
    eye(p, s * 0.25, 0.437, 0.32, 0.124, ivory)
    const claw = group(v.chest, s * 0.43, 0, 0.19)
    rod(claw, red, [0, 0, 0], [s * 0.38, 0.07, 0.24], 0.11)
    ball(claw, 0xf05a32, s * 0.46, 0.145, 0.32, 0.317, 0.276, 0.252)
    lock(claw, red, [s * 0.56, 0.19, 0.34], [s * 0.77, 0.51, 0.31], [s * 0.4, 0.69, 0.36], 0.168)
    batch(claw)
    const tip = group(claw, s * 0.34, 0.26, 0.34)
    lock(tip, 0xff9545, [0, 0, 0], [-s * 0.21, 0.2, 0], [s * 0.019, 0.37, 0.03], 0.121)
    v.joints.push(({ a, b, w }) => {
      claw.rotation.x = -0.69 * a + 0.47 * b + 0.088 * sin(w + s)
      claw.rotation.y = s * (0.27 * a - 0.54 * b)
      tip.rotation.z = s * (0.16 + 0.44 * a - 0.39 * b + 0.082 * sin(w))
    })
  }
}
function kiln(v, p) {
  for (const s of sides) {
    const foot = group(v.pivot, s * 0.28, -0.41, 0)
    box(foot, ink, 0, 0, 0.06, 0.415, 0.36, 0.5, 0.061)
    box(foot, red, 0, 0.091, 0.06, 0.43, 0.065, 0.51)
    batch(foot)
    v.joints.push(({ step, g }) => {
      foot.position.y = -0.41 + 0.155 * g * Math.max(0, s * sin(step))
      foot.position.z = s * 0.22 * g * cos(step)
    })
  }
  box(p, 0x533344, 0, 0.15, 0, 0.98, 0.93, 0.74, 0.16)
  box(p, ink, 0, 0.15, 0.33, 0.82, 0.55, 0.206, 0.083)
  for (const s of sides) {
    box(p, v.light, s * 0.147, 0.27, 0.448, 0.218, 0.083, 0.04).rotation.z = s * 0.28
    box(p, gold, s * 0.184, 0.36, 0.451, 0.315, 0.043, 0.058).rotation.z = s * 0.23
  }
  for (let i = -2; i <= 2; i++) box(p, 0xff6621, i * 0.11, 0.036, 0.444, 0.059, 0.17, 0.035)
  cone(p, ink, 0, 0.72, -0.07, 0.306, 0.418, 0.41, 8)
  cone(p, gold, 0, 0.925, -0.07, 0.367, 0.367, 0.095, 8)
  const flame = group(v.chest, 0, 0.96, -0.07)
  for (let i = -1; i <= 1; i++)
    lock(
      flame,
      i ? red : v.light,
      [i * 0.13, 0, 0],
      [i * 0.23, 0.21, 0.03],
      [i * 0.24 + 0.067, 0.56 - 0.194 * Math.abs(i), -0.17],
      0.124,
    )
  batch(flame)
  v.joints.push(({ w, a }) => (flame.scale.y = 0.86 + 0.16 * sin(w * 4) + 0.45 * a))
  for (const s of sides) {
    const arm = group(v.chest, s * 0.52, 0.31, 0)
    ball(arm, gold, 0, 0, 0, 0.213)
    for (let i = 0; i < 3; i++)
      box(arm, i === 1 ? 0xff6118 : steel, s * 0.22, -0.15 - i * 0.17, 0.2, 0.51, 0.2, 0.57, 0.048)
    for (let i = -1; i <= 1; i++)
      box(arm, ink, s * 0.22 + i * 0.145, -0.383, 0.467, 0.123, 0.27, 0.166, 0.03)
    batch(arm)
    v.joints.push(({ w, a, b }) => {
      arm.rotation.x = -0.31 - 1.44 * a + 0.54 * b + 0.07 * sin(w + s)
      arm.rotation.z = s * (0.17 + 0.22 * a)
    })
  }
}
// 雪鴞展翅時拉開弓弦，箭沿正前方射出。
function owl(v, p) {
  ball(p, steel, 0, -0.12, 0, 0.423, 0.51, 0.34)
  ball(p, ivory, 0, -0.106, 0.16, 0.33, 0.392, 0.262)
  ball(p, 0xaacfea, 0, 0.31, 0, 0.536, 0.39, 0.39)
  for (const s of sides) {
    ball(p, ivory, s * 0.208, 0.31, 0.277, 0.267, 0.247, 0.156)
    eye(p, s * 0.205, 0.315, 0.392, 0.15, gold)
    lock(p, steel, [s * 0.047, 0.4, 0.415], [s * 0.32, 0.58, 0.4], [s * 0.582, 0.745, -0.05], 0.089)
    const wing = group(v.chest, s * 0.33, 0.082, -0.1)
    for (let i = 0; i < 5; i++)
      lock(
        wing,
        [steel, 0x508bc8, 0x83d6ed, ivory, 0xa5e6ff][i],
        [0, 0, 0],
        [s * 0.49, 0.15 - i * 0.094, -0.18],
        [s * (1.07 - i * 0.133), 0.46 - i * 0.216, -0.38],
        0.123,
      )
    batch(wing)
    v.joints.push(({ w, a, b }) => (wing.rotation.z = s * (0.215 * sin(w * 1.7) + 0.52 * a - 0.29 * b)))
    rod(p, gold, [0, -0.182, 0.52], [s * 0.52, -0.09, 0.473], 0.056)
    rod(p, steel, [s * 0.52, -0.09, 0.473], [s * 0.82, -0.043, 0.2], 0.047)
    gem(p, v.light, s * 0.82, -0.043, 0.2, 0.058, 0.127)
    const string = group(v.chest, s * 0.82, -0.043, 0.2)
    rod(string, ivory, [0, 0, 0], [-s * 0.82, -0.087, 0], 0.011)
    v.joints.push(({ a }) => {
      const draw = 0.31 - 0.23 * a
      string.rotation.y = s * Math.atan2(draw, 0.82)
      string.scale.x = Math.hypot(0.82, draw) / 0.82
    })
  }
  gem(p, gold, 0, 0.193, 0.44, 0.092, 0.134, 0.112)
  box(p, ink, 0, -0.18, 0.46, 0.14, 0.124, 0.61)
  const bolt = group(v.chest, 0, -0.13, 0.51)
  rod(bolt, ivory, [0, 0, 0], [0, 0, 0.5], 0.028)
  gem(bolt, v.light, 0, 0, 0.52, 0.07, 0.07, 0.19)
  v.joints.push(({ a, b }) => {
    bolt.position.z = 0.51 - 0.23 * a + 0.45 * b
    bolt.visible = b < 0.7
  })
}
function crystal(v, p) {
  gem(p, 0x422c78, 0, 0, 0, 0.58, 0.79, 0.55)
  gem(p, 0x8d52d6, 0, 0.039, 0.055, 0.54, 0.69, 0.55)
  const lens = group(v.chest, 0, 0.12, 0.451)
  mesh(lens, new T.TorusGeometry(0.244, 0.045, 8, 8), gold)
  eye(lens, 0, 0, 0.007, 0.217, v.light)
  batch(lens)
  v.joints.push(({ w, a }) => {
    lens.rotation.y = 0.21 * sin(w) * (1 - a)
    lens.scale.setScalar(1 + 0.19 * a)
  })
  for (const s of sides) {
    const shard = group(v.chest, s * 0.69, 0, 0)
    for (let i = 0; i < 3; i++) {
      const x = s * (0.15 * i - 0.13)
      gem(shard, i === 1 ? 0xca64fb : 0x6734b8, x, 0.08 * i, 0, 0.164, 0.459 - 0.082 * i, 0.175)
      gem(shard, v.light, x, 0.08 * i, 0.115, 0.075, 0.184, 0.073)
    }
    batch(shard)
    v.joints.push(({ w, a, b }) => {
      shard.position.y = 0.18 * sin(w + s) + 0.28 * a
      shard.position.x = s * (0.727 + 0.18 * a - 0.19 * b)
      shard.rotation.z = s * (-0.36 + 0.71 * a - 0.44 * b)
    })
  }
}
function lantern(v, p) {
  cone(p, 0xe64420, 0, 0.05, 0, 0.531, 0.421, 0.676, 10)
  for (let i = 0; i < 10; i++) {
    const a = (i * PI) / 5
    rod(p, 0x76213a, [0.43 * sin(a), -0.29, 0.43 * cos(a)], [0.54 * sin(a), 0.39, 0.54 * cos(a)], 0.022)
  }
  cone(p, ink, 0, 0.511, 0, 0.166, 0.778, 0.301, 8)
  for (let i = 0; i < 8; i++) {
    const theta = (i * PI) / 4
    rod(p, gold, [0, 0.74, 0], [0.756 * sin(theta), 0.38, 0.756 * cos(theta)], 0.016)
  }
  cone(p, red, 0, 0.647, 0, 0.131, 0.432, 0.183, 8)
  cone(p, gold, 0, 0.365, 0, 0.78, 0.793, 0.05, 8)
  ball(p, gold, 0, 0.711, 0, 0.115)
  box(p, ink, 0, 0.043, 0.48, 0.66, 0.233, 0.136, 0.05)
  for (const s of sides) ball(p, v.light, s * 0.147, 0.05, 0.562, 0.057, 0.083, 0.049)
  cone(p, gold, 0, -0.296, 0, 0.449, 0.42, 0.1, 10)
  for (let i = 0; i < 7; i++) {
    const a = (i * 2 * PI) / 7,
      s = sin(a),
      c = cos(a)
    const cord = group(v.chest, 0.344 * s, -0.323, 0.344 * c)
    const end = [0.48 * s, -0.442, 0.48 * c]
    lock(cord, red, [0, 0, 0], [0.259 * s, -0.649, 0.259 * c], end, 0.05)
    ball(cord, i % 2 ? gold : v.light, ...end, 0.1, 0.137, 0.1)
    cone(cord, ink, end[0], -0.56, end[2], 0.075, 0.063, 0.06, 8)
    batch(cord)
    v.joints.push(({ a, b, w }) => {
      const spread = 0.29 * sin(w - i * 0.72) + 0.73 * a - 0.37 * b
      cord.rotation.set(-c * spread, 0, s * spread)
    })
  }
}
function scorpion(v, p) {
  feet(v, 3, 0.426, 0.46, 0x7d3044)
  ball(p, ink, 0, 0.06, 0, 0.524, 0.344, 0.51)
  for (let i = 0; i < 3; i++)
    box(p, i === 1 ? red : 0x693452, 0, 0.19, -0.19 + i * 0.182, 0.81, 0.339, 0.22, 0.087)
  for (const s of sides) {
    eye(p, s * 0.164, 0.127, 0.426, 0.104, v.light)
    const blade = group(v.chest, s * 0.372, 0.043, 0.161)
    rod(blade, red, [0, 0, 0], [s * 0.4, 0.048, 0.233], 0.118)
    ball(blade, gold, s * 0.411, 0.055, 0.237, 0.118)
    lock(blade, ivory, [s * 0.39, 0.076, 0.21], [s * 0.75, 0.35, 0.65], [s * 0.25, 0.316, 0.93], 0.136)
    batch(blade)
    v.joints.push(({ a, b, w }) => {
      blade.rotation.x = -0.62 * a + 0.53 * b
      blade.rotation.y = s * (0.48 * a - 0.84 * b + 0.11 * sin(w))
    })
  }
  let tail = group(v.chest, 0, 0.08, -0.328)
  for (let i = 0; i < 7; i++) {
    const segment = group(tail, 0, i ? 0.225 : 0, 0)
    cone(segment, i % 2 ? red : ink, 0, 0.11, 0, 0.135 - i * 0.007, 0.146 - i * 0.007, 0.24, 7)
    cone(segment, gold, 0, 0.199, 0, 0.14 - i * 0.007, 0.14 - i * 0.007, 0.035, 7)
    batch(segment)
    v.joints.push(({ w, a, b }) => {
      segment.rotation.x = (i === 0 ? -1.13 : 0.424) + 0.048 * sin(w - i * 0.42) - a * 0.11 + b * 0.14
      segment.rotation.z = 0.047 * cos(w * 0.7 - i * 0.23)
    })
    tail = segment
  }
  lock(tail, v.light, [0, 0.21, 0], [0, 0.51, 0.052], [0, 0.498, 0.373], 0.13)
}
const species = [null, mantis, crab, kiln, owl, crystal, lantern, scorpion]
const heights = [0, 0.7, 0.43, 0.59, 0.94, 1.01, 1.05, 0.426]
export function elite(scene, e, def, realm, color) {
  const root = group(scene),
    pivot = group(root),
    chest = group(pivot)
  root.scale.setScalar(def.scale)
  const light = new T.MeshBasicMaterial({ color })
  const v = {
    tint: color,
    root,
    pivot,
    chest,
    light,
    realm,
    scale: def.scale,
    type: e.type,
    last: e,
    x: e.x,
    z: e.z,
    yaw: e.yaw,
    air: 0,
    step: 0,
    gait: 0,
    after: 0,
    react: 0,
    load: 0,
    strike: 0,
    joints: [],
    float: realm >= 4 && realm <= 6,
  }
  shadow(root, 0, 0, 0.607, 0.415)
  const shell = group(chest)
  species[realm](v, shell)
  batch(shell)
  return v
}
export function poseElite(v, state, dead) {
  const { a, b, w, g, step } = state
  v.pivot.position.y += heights[v.realm] - (v.float ? 0.91 : 0.59)
  v.pivot.rotation.x *= v.float ? 0.55 : 0.69
  v.chest.rotation.y = (a - b) * 0.36 + 0.036 * g * sin(step)
  for (const joint of v.joints) joint(state)
  v.light.color.setHex(v.tint).lerp(white, v.last.flash ? 1 : 0.54 * a)
  v.chest.rotation.z = 0.04 * sin(w) + dead * 0.59
}
const white = new T.Color(0xffffff)
