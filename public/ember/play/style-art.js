import { T, group, mesh, ramp } from '../kit.js'
import { refined } from './paths.js'
import { JOB } from './sim.js'
const { PI, sin, cos } = Math,
  tau = 2 * PI
// Shoulder turn, forward pitch, weapon elevation, spread, stance cant (degrees).
// Each row follows PATHS order. The underlying foot plants and release times stay intact.
const moves = [
  [
    [31, -7, 8, 26, -11],
    [-26, 15, -29, -12, 6],
    [8, 11, 17, 8, 19],
  ],
  [
    [-28, 2, -12, 21, 9],
    [5, 16, -27, -8, -5],
    [26, 7, 15, 10, -14],
  ],
  [
    [18, -8, -16, 32, -7],
    [-6, 14, 9, -10, 4],
    [-26, -6, -32, 12, 12],
  ],
  [
    [-8, 15, -9, -6, 3],
    [35, -4, 12, 28, -12],
    [-22, 5, 22, 5, 14],
  ],
  [
    [-17, 10, -15, -17, 5],
    [36, -8, 16, 23, -14],
    [8, 14, -22, 10, 14],
  ],
  [
    [-6, -13, -29, 10, -5],
    [22, 16, 20, -7, -11],
    [-31, 4, -8, 32, 10],
  ],
  [
    [29, 14, 6, 19, -12],
    [-14, 2, -16, -9, 5],
    [-5, 15, 18, 29, 10],
  ],
  [
    [32, -6, -18, 23, -12],
    [-17, 13, 13, -5, 8],
    [-32, 1, 9, 33, -6],
  ],
  [
    [-8, 10, -10, -6, 3],
    [20, -6, 4, 24, -12],
    [-24, -10, -23, 6, 12],
  ],
  [
    [-26, 6, -8, 18, 11],
    [4, 13, 13, -7, -3],
    [32, -6, -14, 28, -14],
  ],
  [
    [22, 11, 13, 5, -11],
    [-14, -9, -30, 14, 6],
    [-31, 2, 8, 28, 14],
  ],
  [
    [13, 14, -18, 6, 6],
    [-28, -9, 16, -3, 13],
    [31, 3, 9, 32, -13],
  ],
]
export function stylePose(h, p, t) {
  const id = p.currentPath
  if (id == null || t <= 0 || t >= 0.94) return
  const c = JOB[p.job].contact,
    deep = refined(p.build, id)
  const [turn, lean, lift, spread, tilt] = moves[p.job][id].map((v) => (v * PI) / 180)
  // Weight shifts first. The arm lags the torso, then absorbs the recoil.
  const beat = (x) =>
    ramp(x, 0, c * 0.6) * (-0.62 + 1.62 * ramp(x, c * 0.6, c)) * (1 - ramp(x, c + 0.035, 0.86))
  const wind = ramp(t, 0, c * 0.64) * (1 - ramp(t, c * 0.64, c))
  const echo = deep ? ramp(t, c, c + 0.13) * (1 - ramp(t, c + 0.13, 0.88)) : 0
  const a = beat(t + 0.018) * (deep ? 1.18 : 1) - 0.45 * echo
  const b = beat(t - 0.025) + 0.34 * echo
  h.body.rotation.y += a * turn
  h.body.rotation.x += a * lean
  h.body.rotation.z += tilt * b
  h.head.rotation.y -= a * turn * 0.65
  h.head.rotation.x -= lean * a * 0.55
  h.head.rotation.z -= tilt * b * 0.52
  h.hip.position.x += tilt * a * 0.22
  h.hip.position.z += lean * a * 0.27
  for (const { s, arm, elbow } of h.arms) {
    arm.rotation.x += lift * b * (s < 0 ? 1 : -0.52) - wind * 0.18
    arm.rotation.z += s * spread * (0.65 * wind + 0.88 * b)
    elbow.rotation.x -= 0.29 * wind + 0.19 * echo
  }
}
const paints = [
  [0x6fefff, 0xffaa4b, 0xca8bff],
  [0x74dcce, 0xffda72, 0xff5423],
  [0x99deff, 0xffea99, 0xcb77ff],
  [0x79fff0, 0xffb453, 0xff6494],
  [0x70ceff, 0xff84cb, 0x94ffbf],
  [0x6dffff, 0xaf96ff, 0x52e7ad],
  [0xf69046, 0xffdb95, 0x83f6ff],
  [0x66ffe6, 0xffedaa, 0xa5beff],
  [0x63e5ff, 0xd2ff86, 0xff6225],
  [0xffd888, 0x68bfff, 0xc268ff],
  [0xff693d, 0xffbe46, 0x8affdb],
  [0x91bbff, 0x59ffec, 0xff89a9],
]
// Parameterized trails in attack-local space. Width tapers to a point at both ends.
export function styleFx(scene, e) {
  const { job, path, deep } = e
  const g = group(scene, e.x, 0.09, e.z)
  g.rotation.y = e.yaw
  const layer = group(g),
    bloom = group(g)
  const ink = (color) =>
    new T.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: T.DoubleSide })
  const color = ink(paints[job][path]),
    light = ink(0xfff9cf),
    gold = ink(0xffce50)
  function stroke(fn, w = 0.11, mat = color, parent = layer) {
    const pts = [],
      indices = []
    for (let i = 0; i <= 32; i++) {
      const u = i / 32,
        d = w * Math.pow(sin(PI * u), 0.65)
      pts.push(...fn(u, -d), ...fn(u, d))
      const j = 2 * i
      if (i) indices.push(j - 2, j - 1, j, j, j - 1, j + 1)
    }
    const geom = new T.BufferGeometry()
    geom.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
    geom.setIndex(indices)
    mesh(parent, geom, mat).castShadow = false
  }
  const repeat = (n, f) => {
    for (let i = 0; i < n; i++) f((i * tau) / n, i)
  }
  const arc = (r, span = tau, axis = 0, y = 0.25, z = 0, bank = 0, m = color) =>
    stroke(
      (u, d) => {
        const a = axis + span * (u - 0.5)
        return [sin(a) * (r + d), y + bank * sin(a), z + cos(a) * (r + d)]
      },
      0.105,
      m,
    )
  const ray = (a, r, m = color, w = 0.09, bend = 0) =>
    stroke(
      (u, d) => {
        const z = 0.25 + u * r,
          x = d + bend * sin(u * PI)
        return [sin(a) * z + cos(a) * x, 0.38 + 0.17 * sin(u * PI), cos(a) * z - sin(a) * x]
      },
      w,
      m,
    )
  const fan = (n, step, r) =>
    repeat(n, (_, i) => ray((i - (n - 1) / 2) * step, r, i % 2 ? light : color))
  const coil = (n, r, z = 0) =>
    repeat(n, (a) =>
      stroke(
        (u, d) => [
          sin(a + u * 3) * (r * u + d),
          0.12 + 0.32 * (1 - u),
          z + cos(a + u * 3) * (r * u + d),
        ],
        0.085,
      ),
    )
  const crown = (n, r, z = 0, h = 1) =>
    repeat(n, (a, i) =>
      stroke(
        (u, d) => [
          sin(a) * r * (1 + u * 0.25) + cos(a) * d,
          0.04 + h * u,
          z + cos(a) * r * (1 + u * 0.25) - sin(a) * d,
        ],
        0.11,
        i % 3 ? color : light,
      ),
    )
  const hoop = (z, r, k = 0) =>
    stroke((u, d) => [sin(u * tau) * (r + d), 0.55 + cos(u * tau) * (r + d), z + sin(u * tau) * k])
  switch (job * 3 + path) {
    case 0:
      arc(deep ? 2.45 : 1.8)
      arc(1.45, 4, 1, 0.35, 0, 0.21, light)
      break
    case 1:
      arc(1.9, 1.4, 0, 0.44, 0, -0.36)
      ray(0, deep ? 2.6 : 1.65, light)
      break
    case 2:
      repeat(3, (a) => ray(a, 1.3, color, 0.13, 0.5))
      break
    case 3:
      coil(4, 1.45, 1.35)
      break
    case 4:
      crown(7, 0.65, 1.35, 1.3)
      arc(0.9, tau, 0, 0.05, 1.35)
      break
    case 5:
      repeat(3, (_, i) => arc(0.52 + i * 0.39, 5, i * 2, 0.08 + i * 0.09, 1.35))
      break
    case 6:
      fan(deep ? 5 : 3, 0.24, 1.62)
      break
    case 7:
      hoop(0.85, 0.55)
      ray(0, 2.35, light, 0.13)
      break
    case 8:
      repeat(3, (a, i) => hoop(0.9, 0.45 + i * 0.12, cos(a) * 0.7))
      break
    case 9:
      ray(0, 3.95)
      hoop(1.4, 0.31)
      hoop(2.3, 0.22)
      break
    case 10:
      arc(1.97, 1.55, 0, 0.45, 0, 0.32)
      fan(3, 0.46, 1.25)
      break
    case 11:
      crown(8, 0.89)
      ray(0, 1.33)
      break
    case 12:
      for (const d of [-1, 1]) arc(1.35, 1.72, 0, 0.55, 0, d * 0.65, d === 1 ? color : light)
      break
    case 13:
      repeat(6, (a) => ray(a, 1.5, color, 0.15, 0.4))
      break
    case 14:
      for (const d of [-1, 1]) ray(0.32 * d, 1.65, color, 0.12, d * 0.38)
      break
    case 15:
      repeat(3, (_, i) => arc(1 + i * 0.61, tau, i, 0.2 + i * 0.17))
      break
    case 16:
      repeat(6, (a) =>
        stroke((u, d) => [
          cos(a) * (1 + u + d),
          1.64 * (1 - u),
          sin(a) * (1 + u) + d + 0.09 * sin(u * 22),
        ]),
      )
      break
    case 17:
      coil(5, 2.55)
      break
    case 18:
      fan(5, 0.29, 1.52)
      hoop(1.35, 0.6)
      break
    case 19:
      repeat(3, (_, i) => hoop(0.72 + i * 0.23, 0.31 + i * 0.09))
      break
    case 20:
      for (const d of [-1, 1]) ray(d * 0.16, 2.65, color, 0.14, 0.2 * d)
      break
    case 21:
      repeat(3, (a) => arc(2, 2, a, 0.45, 0, 0.36))
      break
    case 22:
      repeat(3, (_, i) => arc(1 + i * 0.73, 0.68, 0, 0.33, 0, 0.25))
      break
    case 23:
      for (const a of [0, PI]) arc(2, deep ? 2.26 : 1.31, a)
      break
    case 24:
      ray(0, 3.1)
      for (const d of [-1, 1]) ray(0.08 * d, 2, light, 0.048)
      break
    case 25:
      fan(deep ? 5 : 3, 0.22, 2.18)
      arc(1.2, 1.55)
      break
    case 26:
      for (const d of [-1, 1]) ray(d * 0.06, 1.65, color, 0.14, 0.4 * d)
      crown(5, 0.31, 0.9, 0.78)
      break
    case 27:
      hoop(0.86, 0.65)
      fan(5, 0.51, 1.38)
      break
    case 28:
      crown(10, 1.08, 0, 1.12)
      arc(1.08)
      break
    case 29:
      arc(1.53, tau, 0, 0.6, 0, 0.55)
      arc(1.16, tau, 0, 0.6, 0, -0.55, light)
      break
    case 30:
      crown(7, 0.46, 0.96, 0.76)
      fan(3, 0.35, 1.22)
      break
    case 31:
      repeat(3, (_, i) => arc(0.7 + i * 0.3, 2.1, 0, 0.12 + i * 0.18))
      break
    case 32:
      coil(3, 0.84, 0.81)
      hoop(0.82, 0.54, 0.63)
      break
    case 33:
      arc(1.6, 2, 0, 0.5, 0, -0.35)
      ray(0, 2.2)
      break
    case 34:
      for (const d of [-1, 1]) ray(d * 0.02, 2, color, 0.1, 0.68 * d)
      break
    case 35:
      repeat(4, (a) => arc(1.5, 1.27, a, 0.38, 0, 0.23))
      break
  }
  if (deep) {
    // Delayed gold filigree and a second silhouette of the actual technique.
    const echo = layer.clone()
    echo.traverse((o) => {
      if (o.isMesh) o.material = gold
    })
    bloom.add(echo)
    repeat(6, (a) =>
      stroke(
        (u, d) => [
          sin(a) * (1.02 + u * 0.55) + cos(a) * d,
          0.06,
          cos(a) * (1.02 + u * 0.55) - sin(a) * d,
        ],
        0.09,
        light,
        bloom,
      ),
    )
  }
  return {
    g,
    t: 0,
    duration: deep ? 0.53 : 0.37,
    tick(u) {
      const k = 1 - (1 - u) ** 3
      layer.scale.setScalar(0.46 + 0.54 * k)
      if ([2, 3, 13, 17, 21, 32, 35].includes(job * 3 + path)) layer.rotation.y = k * 1.4
      color.opacity = 0.94 * (1 - ramp(u, 0.22, 0.94))
      light.opacity = 0.91 * (1 - ramp(u, 0.38, 1))
      bloom.visible = u > 0.12
      bloom.scale.setScalar(0.54 + 0.61 * ramp(u, 0.12, 0.88))
      bloom.position.y = 0.28 * u
      gold.opacity = 0.85 * sin(PI * ramp(u, 0.12, 1))
    },
  }
}
