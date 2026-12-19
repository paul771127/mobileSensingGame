// 燼之旅共用美術套件：由 art.js 抽出的建模與局部姿勢取樣。
// 畫廊（art.js）與玩法（play/）共用同一份模型；這裡不建立 renderer、相機或場景。
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
const { PI, sin, cos, atan2 } = Math,
  tau = 2 * PI,
  V = T.Vector3
export { T, V }
export const materials = new Map()
export function mat(color) {
  if (color.isColor) color = color.getHex()
  if (typeof color === 'object') return color
  if (!materials.has(color))
    materials.set(color, new T.MeshStandardMaterial({ color, roughness: 0.79 }))
  return materials.get(color)
}
export function add(p, o, x = 0, y = 0, z = 0) {
  p.add(o)
  o.position.set(x, y, z)
  return o
}
export const group = (p, ...v) => add(p, new T.Group(), ...v)
export function mesh(p, geom, col, ...v) {
  const o = add(p, new T.Mesh(geom, mat(col)), ...v)
  o.castShadow = o.receiveShadow = true
  return o
}
export const sphere = new T.SphereGeometry(1, 24, 16),
  rockGeo = new T.DodecahedronGeometry(1, 0)
export function ball(p, col, x, y, z, a, b = a, d = a, geo = sphere) {
  let o = mesh(p, geo, col, x, y, z)
  o.scale.set(a, b, d)
  return o
}
export function box(p, col, x, y, z, w, h, d, r = 0) {
  return mesh(
    p,
    r ? new RoundedBoxGeometry(w, h, d, 2, r) : new T.BoxGeometry(w, h, d),
    col,
    x,
    y,
    z,
  )
}
export function cone(p, col, x, y, z, top, base, h, n = 16) {
  return mesh(p, new T.CylinderGeometry(top, base, h, n), col, x, y, z)
}
export function rod(p, col, a, b, r, tip = r) {
  const dir = new V(...b).sub(new V(...a)),
    o = cone(p, col, ...a, tip, r, dir.length())
  o.position.addScaledVector(dir, 0.5)
  o.quaternion.setFromUnitVectors(new V(0, 1, 0), dir.normalize())
  return o
}
export function shadow(p, x, z, r, d = r) {
  const o = ball(p, shade, x, 0.017, z, r, 0.009, d)
  o.castShadow = o.receiveShadow = false
  return o
}
export const shade = new T.MeshBasicMaterial({
  color: 0x301c35,
  transparent: true,
  opacity: 0.2,
  depthWrite: false,
})
export const gold = 0xffb737,
  ivory = 0xfff3d2,
  red = 0xdc2824,
  blue = 0x1264ac,
  navy = 0x152347,
  boot = 0x592e2b,
  hair = 0x382032,
  skin = 0xffb278
export const glow = new T.MeshBasicMaterial({ color: 0xfff7bb })
// A tapered swept lock. Shared silhouette for bangs, ponytail and fur.
export function lock(p, col, a, b, d, r) {
  const curve = new T.QuadraticBezierCurve3(
    ...[a, b, d].map((v) => new V(...v)),
  )
  const g = new T.TubeGeometry(curve, 10, r, 10, false),
    pos = g.attributes.position
  for (let i = 0; i <= 10; i++) {
    const center = curve.getPointAt(i / 10)
    for (let j = 0; j <= 10; j++) {
      const k = i * 11 + j,
        v = new V().fromBufferAttribute(pos, k)
      v.sub(center)
        .multiplyScalar((1 - (i / 10) ** 2) * 0.95 + 0.025)
        .add(center)
      pos.setXYZ(k, v.x, v.y, v.z)
    }
  }
  g.computeVertexNormals()
  return mesh(p, g, col)
}
export const races = [
  '人族',
  '森精靈',
  '赤狐族',
  '龍裔',
  '雪兔族',
  '潮鰓族',
  '山狸族',
  '花鹿族',
]
export const jobs = [
  '劍士',
  '重錘衛',
  '星術師',
  '槍騎士',
  '雙刃客',
  '鳴鈴師',
  '拳鬥士',
  '御風使',
  '機弩手',
  '盾衛',
  '煉金師',
  '輪刃使',
]
export const techniques = [
  '迴旋斬',
  '落岩錘',
  '流星彈',
  '疾風刺',
  '交月剪',
  '迴響鐘',
  '崩山拳',
  '回風扇',
  '穿雲矢',
  '日輪盾擊',
  '星火瓶',
  '弦月迴旋',
]
export function buildHero(parent, race, job, look = {}) {
  const hair =
    look.hair ??
    [
      0x382032, 0xf2c661, 0xb63c19, 0x293674, 0xe8ebff, 0x128493, 0x512834,
      0x9f4731,
    ][race]
  const skin =
    look.skin ??
    [
      0xffb278, 0xffcf9e, 0xffb686, 0xbd785f, 0xffc9b6, 0xffba8e, 0xc47a52,
      0xffb27e,
    ][race]
  const blue =
    look.cloth ??
    [
      0x1264ac, 0x9f3625, 0x6536b9, 0x107768, 0x282253, 0x08867a, 0xbf2724,
      0x39349d, 0x206347, 0x204197, 0x72265b, 0x183149,
    ][job]
  const red =
    look.trim ??
    [
      0xdc2824, 0x174761, 0x15abac, 0xffb629, 0xe4296a, 0xffcf46, 0x283046,
      0x54e4d0, 0xff8d28, 0xf83332, 0x66edbb, 0xc62fb7,
    ][job]
  const root = group(parent),
    hip = group(root),
    body = group(hip),
    head = group(body, 0, 0.94, 0.015),
    eyes = []
  shadow(root, 0, 0, 0.47, 0.33)
  ball(body, blue, 0, 0.275, 0, 0.322, 0.409, 0.235)
  cone(body, blue, 0, 0.008, 0, 0.29, 0.38, 0.27)
  cone(body, ivory, 0, -0.116, 0, 0.373, 0.383, 0.045)
  for (let s of [-1, 1]) {
    box(
      body,
      ivory,
      s * 0.08,
      0.375,
      0.203,
      0.052,
      0.36,
      0.03,
      0.013,
    ).rotation.z = -s * 0.53
    box(body, navy, s * 0.255, 0.02, 0.015, 0.16, 0.24, 0.39, 0.05).rotation.z =
      s * 0.18
  }
  ball(body, boot, 0, 0.108, 0, 0.345, 0.092, 0.279)
  box(body, gold, 0, 0.113, 0.269, 0.142, 0.137, 0.044, 0.022).rotation.z =
    PI / 4
  box(body, navy, 0, 0.113, 0.298, 0.075, 0.075, 0.016).rotation.z = PI / 4
  ball(body, red, 0, 0.56, 0, 0.382, 0.155, 0.32)
  ball(body, red, 0.015, 0.615, 0, 0.365, 0.107, 0.32).rotation.z = 0.12
  const scarf = []
  let link = group(body, 0.11, 0.58, -0.27)
  for (let i = 0; i < 12; i++) {
    link = group(link, 0, 0, i ? -0.103 : 0)
    scarf.push(link)
    box(
      link,
      i === 10 ? gold : red,
      0,
      0,
      -0.055,
      0.183 - i * 0.005,
      0.047,
      0.136,
      0.017,
    )
  }
  ball(head, skin, 0, 0.041, 0.034, 0.476, 0.459, 0.454)
  ball(head, hair, 0, 0.157, -0.062, 0.525, 0.518, 0.512)
  for (let s of [-1, 1]) {
    ball(head, skin, s * 0.448, 0.002, 0.054, 0.085, 0.115, 0.073)
    const eye = group(head, s * 0.183, 0.023, 0.447)
    eye.rotation.y = s * 0.37
    eyes.push(eye)
    ball(eye, 0x2d1924, 0, 0, 0, 0.061, 0.114, 0.027)
    ball(eye, 0x754028, 0, -0.048, 0.014, 0.046, 0.048, 0.017)
    ball(eye, glow, -0.014, 0.045, 0.026, 0.02)
    ball(
      head,
      0xf98564,
      s * 0.285,
      -0.078,
      0.376,
      0.066,
      0.029,
      0.023,
    ).rotation.y = s * 0.62
    ball(
      head,
      0x492231,
      s * 0.182,
      0.168,
      0.436,
      0.09,
      0.023,
      0.018,
    ).rotation.z = s * 0.16
    lock(
      head,
      hair,
      [s * 0.378, 0.35, 0.1],
      [s * 0.499, 0.16, 0.226],
      [s * 0.397, -0.135, 0.262],
      0.117,
    )
    lock(
      head,
      hair,
      [s * 0.32, 0.29, -0.26],
      [s * 0.53, 0.01, -0.15],
      [s * 0.545, -0.22, -0.18],
      0.12,
    )
    lock(
      head,
      hair,
      [s * 0.09, 0.53, 0.16],
      [s * 0.34, 0.46, 0.448],
      [s * 0.428, 0.076, 0.314],
      0.138,
    )
  }
  ball(head, 0xac4341, 0, -0.139, 0.449, 0.049, 0.012, 0.011)
  lock(
    head,
    hair,
    [-0.12, 0.47, 0.243],
    [0.074, 0.361, 0.536],
    [-0.153, 0.135, 0.486],
    0.153,
  )
  lock(
    head,
    hair,
    [0.11, 0.53, 0.113],
    [0.156, 0.418, 0.45],
    [0.266, 0.193, 0.408],
    0.144,
  )
  lock(head, hair, [0, 0.55, 0], [-0.15, 0.75, 0], [-0.27, 0.731, 0.04], 0.073)
  const pony = group(head, 0, 0.44, -0.378)
  ball(pony, red, 0, 0, 0, 0.202, 0.18, 0.164)
  lock(
    pony,
    hair,
    [0, 0.015, -0.071],
    [0, 0.24, -0.53],
    [0.125, -0.36, -0.72],
    0.205,
  )
  lock(
    pony,
    hair,
    [0.005, 0.06, -0.066],
    [0.16, 0.166, -0.53],
    [0.29, -0.105, -0.605],
    0.117,
  )
  box(head, gold, 0.348, 0.31, 0.403, 0.126, 0.126, 0.056, 0.025).rotation.z =
    0.785
  const legs = [],
    arms = []
  for (let s of [-1, 1]) {
    const thigh = group(root),
      shin = group(root),
      foot = group(root)
    ball(thigh, navy, 0, -0.162, 0, 0.148, 0.237, 0.146)
    cone(shin, boot, 0, -0.173, 0, 0.119, 0.104, 0.32)
    cone(shin, gold, 0, -0.083, 0, 0.127, 0.127, 0.061)
    box(foot, boot, 0, 0.109, 0.044, 0.241, 0.185, 0.369, 0.077)
    box(foot, 0x301d31, 0, 0.049, 0.041, 0.251, 0.078, 0.383, 0.033)
    box(foot, 0xb46636, 0, 0.154, 0.131, 0.237, 0.08, 0.072, 0.03)
    legs.push({ s, thigh, shin, foot })
    const arm = group(body, s * 0.289, 0.426, 0),
      elbow = group(arm, 0, -0.316, 0),
      hand = group(elbow, 0, -0.27, 0)
    ball(arm, blue, 0, -0.12, 0, 0.147, 0.218, 0.157)
    cone(arm, ivory, 0, -0.239, 0, 0.153, 0.153, 0.052)
    ball(elbow, boot, 0, -0.148, 0, 0.109, 0.189, 0.111)
    cone(elbow, gold, 0, -0.18, 0, 0.117, 0.117, 0.06)
    ball(hand, 0x41243a, 0, 0, 0, 0.116)
    arms.push({ arm, elbow, hand, s })
  }
  const tail = group(hip, 0, 0.07, -0.23)
  body.scale.set(
    [1, 0.95, 0.97, 1.06, 0.91, 0.97, 1.12, 0.96][race],
    [1, 1.08, 0.93, 1.02, 0.92, 1, 0.91, 1.07][race],
    1,
  )
  if (race === 2) {
    lock(tail, hair, [0, 0, 0], [0, -0.29, -0.6], [0, 0.43, -0.86], 0.195)
    lock(
      tail,
      ivory,
      [0, 0.09, -0.7],
      [0, 0.28, -0.84],
      [0, 0.52, -0.85],
      0.121,
    )
  }
  for (const sign of [-1, 1]) {
    if (race === 1) {
      lock(
        head,
        skin,
        [0.43 * sign, 0.035, 0],
        [0.64 * sign, 0.065, 0],
        [0.82 * sign, 0.31, -0.08],
        0.121,
      )
      ball(head, gold, 0.569 * sign, -0.042, 0.053, 0.048, 0.069, 0.045)
      ball(
        head,
        0x3db479,
        0.33 * sign,
        0.53,
        0.254,
        0.079,
        0.207,
        0.056,
      ).rotation.z = -sign * 0.93
    } else if (race === 2) {
      const ear = group(head, 0.349 * sign, 0.465, 0.012)
      ear.rotation.z = -sign * 0.38
      cone(ear, hair, 0, 0.098, 0, 0, 0.229, 0.56, 4).rotation.y = PI / 4
      cone(ear, 0xffbd9a, 0, 0.097, 0.103, 0, 0.135, 0.382, 4).rotation.y =
        PI / 4
      ear.children[1].rotation.x = -0.29
    } else if (race === 3) {
      lock(
        head,
        gold,
        [0.36 * sign, 0.325, 0.036],
        [0.667 * sign, 0.535, -0.085],
        [0.49 * sign, 0.88, -0.218],
        0.155,
      )
      for (let i = 0; i < 3; i++)
        ball(
          head,
          0x18cdce,
          sign * (0.32 - 0.034 * i),
          -0.038 - 0.035 * i,
          0.352 + 0.018 * i,
          0.033,
          0.022,
          0.027,
          rockGeo,
        )
      const wing = group(body, sign * 0.21, 0.418, -0.16)
      for (let i = 0; i < 3; i++)
        lock(
          wing,
          hair,
          [0, 0, 0],
          [sign * 0.38, -0.07 * i, -0.18],
          [sign * (0.6 - 0.08 * i), 0.18 - 0.21 * i, -0.4],
          0.096,
        )
    } else if (race === 0) {
      box(
        head,
        gold,
        sign * 0.377,
        0.322,
        0.35,
        0.116,
        0.116,
        0.069,
        0.025,
      ).rotation.z = 0.785
    }
    if (job === 1) {
      ball(arms[sign === 1 ? 1 : 0].arm, navy, 0, -0.044, 0, 0.207, 0.184, 0.21)
      cone(
        arms[sign === 1 ? 1 : 0].arm,
        gold,
        0,
        -0.117,
        0,
        0.198,
        0.208,
        0.054,
      )
    }
  }
  const blade = group(arms[0].hand)
  if (job === 0) {
    cone(blade, navy, 0, 0.035, 0, 0.042, 0.042, 0.46)
    cone(blade, gold, 0, -0.18, 0, 0.064, 0.048, 0.071)
    box(blade, gold, 0, 0.226, 0, 0.42, 0.089, 0.137, 0.04)
    box(blade, 0xaef6ff, 0, 0.757, 0, 0.145, 1.013, 0.052, 0.019)
    box(blade, 0x468bc3, 0, 0.755, 0.026, 0.043, 1.011, 0.011)
    cone(blade, 0xdcffff, 0, 1.353, 0, 0, 0.095, 0.204, 4)
  } else if (job === 1) {
    cone(blade, boot, 0, 0.409, 0, 0.047, 0.054, 1.29)
    for (const h of [-0.209, 0.189, 0.83])
      cone(blade, gold, 0, h, 0, 0.087, 0.087, 0.057)
    box(blade, navy, 0, 1.036, 0, 0.689, 0.392, 0.376, 0.056)
    for (const sign of [-1, 1]) {
      box(blade, gold, 0.293 * sign, 1.036, 0, 0.086, 0.441, 0.42, 0.027)
      box(
        blade,
        0xff7642,
        0,
        1.036,
        sign * 0.198,
        0.206,
        0.206,
        0.042,
        0.026,
      ).rotation.z = PI / 4
    }
  } else if (job === 2) {
    cone(blade, 0x442465, 0, 0.223, 0, 0.053, 0.04, 1.39)
    cone(blade, gold, 0, 0.924, 0, 0.138, 0.054, 0.183)
    mesh(blade, new T.TorusGeometry(0.217, 0.032, 8, 32), gold, 0, 1.167, 0)
    mesh(
      blade,
      new T.OctahedronGeometry(0.148),
      new T.MeshBasicMaterial({ color: 0x8dffff }),
      0,
      1.167,
      0,
    )
    cone(body, blue, 0, -0.118, 0, 0.316, 0.432, 0.482)
    cone(body, gold, 0, -0.348, 0, 0.433, 0.441, 0.041)
  } else if (job === 3) {
    cone(blade, boot, 0, 0.285, 0, 0.032, 0.036, 1.79)
    cone(blade, gold, 0, 1.14, 0, 0.085, 0.084, 0.122)
    cone(blade, 0xbdfff4, 0, 1.432, 0, 0, 0.135, 0.515, 4)
    for (let i = 0; i < 3; i++)
      cone(
        blade,
        red,
        0,
        1.045 - i * 0.058,
        0,
        0.066 + i * 0.017,
        0.079 + i * 0.017,
        0.072,
      )
  }
  const details = adorn({
    race,
    job,
    head,
    body,
    arms,
    tail,
    pony,
    blade,
    hair,
    blue,
    red,
  })
  return {
    details,
    race,
    job,
    tail,
    root,
    hip,
    body,
    head,
    pony,
    eyes,
    scarf,
    legs,
    arms,
    blade,
  }
}
// Static environment is batched by material. No collision or gameplay simulation.
export function batch(root) {
  root.updateMatrixWorld(true)
  const batches = new Map(),
    inverse = root.matrixWorld.clone().invert()
  root.traverse((o) => {
    if (!o.isMesh) return
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()
    g.applyMatrix4(new T.Matrix4().multiplyMatrices(inverse, o.matrixWorld))
    if (!batches.has(o.material)) batches.set(o.material, [])
    batches.get(o.material).push(g)
    if (o.geometry !== sphere && o.geometry !== rockGeo) o.geometry.dispose()
  })
  root.clear()
  for (let [material, geos] of batches) {
    let o = mesh(root, mergeGeometries(geos), material)
    if (material.transparent) o.castShadow = o.receiveShadow = false
    geos.forEach((g) => g.dispose())
  }
}
export const themes = [
  ['夕楓城', 0xf9b961, 0xd03e22, 0xff8225, 0x76ae57, 0xcbb490, 0x527780],
  ['幽竹祠', 0xafe9d2, 0x167e61, 0x6dc650, 0x489863, 0x91b793, 0x397978],
  ['月潮灣', 0x839dd6, 0x59458a, 0x8779cc, 0x448caa, 0x94a6cf, 0x245376],
  ['熔火峰', 0xff834b, 0x952436, 0xff6317, 0x843e3f, 0x725169, 0xff531b],
  ['霜雪宮', 0xe2faff, 0x4590a7, 0xf8ffff, 0xc0e2ef, 0xd8e5ef, 0x66adca],
  ['紫晶窟', 0xb998fc, 0x512577, 0xd470f5, 0x7254a1, 0xb192c8, 0x434483],
  ['百燈街', 0xffc698, 0xfa637b, 0xffafb0, 0x70a489, 0xe0b88e, 0x445788],
  ['蝕日殿', 0xee7766, 0x802146, 0xef3741, 0x513159, 0x876480, 0x492c51],
]
let seed
const random = () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
export const lanterns = [
  [-2, 0],
  [3.25, -2.6],
  [-4.75, -3.3],
  [4.65, 2.8],
]
export const sunColors = [
  0xffedc9, 0xfff6dc, 0xbedbff, 0xffaa69, 0xfffaf0, 0xe9c5ff, 0xffdfaa,
  0xffbb99,
]
// 建立一境的場景並合批。回傳 world 節點、天空色與日光色，由呼叫端套到自己的場景。
// opts.splitLanterns：把石燈籠的上半部留成獨立節點（tops），供玩法在遮住玩家時局部淡出；
// 底座與接地陰影仍留在合批內。rocks 為外緣岩石的落點紀錄，供碰撞資料核對。
export function environment(parent, id, opts = {}) {
  const world = group(parent),
    rocks = [],
    tops = []
  seed = 735
  const [, sky, leaves, light, grass, stone, water] = themes[id],
    wood = 0x643034,
    slate = 0x36405a
  box(world, water, 0, -0.67, 0, 90, 0.15, 90)
  box(world, grass, 0, -0.35, 0, 14, 0.675, 11, 0.17)
  box(world, grass, 0, -0.42, -9, 23, 0.78, 9, 0.14)
  for (let i = 0; i < 9; i++)
    box(world, wood, 0, -0.038, -5.43 - i * 0.39, 2.88, 0.071, 0.365, 0.03)
  for (let x = -6; x <= 6; x++)
    for (let z = -5; z <= 5; z++) {
      const dist = Math.hypot((x + 1) * 0.84, z)
      if (dist > 4.3 + random() * 0.7 && !(Math.abs(x) < 2 && z < 0)) continue
      const col = new T.Color(stone).multiplyScalar(
        0.81 + 0.045 * Math.floor(5 * random()),
      )
      const tile = box(world, col, x, -0.059, z, 0.985, 0.117, 0.985, 0.038)
      tile.rotation.y = random() * 0.022
    }
  const rock = (x, y, z, w, h, d, col) => {
    const o = ball(world, col, x, y, z, w, h, d, rockGeo)
    o.rotation.y = random() * 6
    return o
  }
  for (let i = 0; i < 78; i++) {
    let x = random() * 15 - 7.5,
      z = random() * 12 - 6
    if (
      (Math.abs(x) < 6.4 && Math.abs(z) < 4.8) ||
      (z < 0 && Math.abs(x) < 1.65)
    )
      continue
    const big = rock(
      x,
      -0.21,
      z,
      0.63 + random(),
      0.32 + random() * 0.35,
      0.85,
      slate,
    )
    rocks.push({ x, z, w: big.scale.x, d: big.scale.z, yaw: big.rotation.y })
    rock(x, 0.06, z, 0.59, 0.34, 0.54, grass)
  }
  function tree(x, z, k) {
    const p = group(world, x, 0, z)
    p.scale.setScalar(k)
    shadow(p, 0, 0, 1)
    rod(p, wood, [0, -0.2, 0], [0.16, 1.7, 0], 0.33, 0.18)
    for (let i = 0; i < 5; i++) {
      let a = i * 2.4,
        r = i ? 0.91 : 0,
        y = i ? 2.15 + random() * 0.7 : 3.32
      rod(p, wood, [0.12, 0.85, 0], [cos(a) * r, y, sin(a) * r], 0.17, 0.068)
      for (let j = 0; j < 4; j++) {
        const q = ball(
          p,
          j === 0 ? light : leaves,
          cos(a) * r + random() * 0.7 - 0.35,
          y + random() * 0.55,
          sin(a) * r + random() * 0.6 - 0.3,
          0.95,
          0.73,
          0.94,
          rockGeo,
        )
        q.rotation.y = random() * 5
      }
    }
  }
  for (let x = -9; x <= 10; x += 2.3)
    tree(
      Math.abs(x) < 1.6 ? x + 3 : x,
      -6 - random() * 2,
      0.85 + random() * 0.56,
    )
  tree(-6.5, -2, 1.22)
  tree(-7, 1.4, 0.92)
  tree(6, -3, 1.25)
  tree(7.3, 0.17, 1.1)
  tree(7.85, 2.9, 0.85)
  for (let i = 0; i < 110; i++) {
    let x = random() * 14 - 7,
      z = random() * 10 - 5
    if (Math.hypot((x + 1) * 0.84, z) < 4.3) continue
    for (let j = 0; j < 4; j++)
      cone(
        world,
        grass,
        x + j * 0.074,
        0.12,
        z + random() * 0.19,
        0,
        0.066,
        0.19 + random() * 0.27,
        4,
      ).rotation.z = random() - 0.5
    ball(world, i % 2 ? ivory : light, x, 0.26, z, 0.083, 0.08, 0.08, rockGeo)
  }
  for (let i = 0; i < 210; i++) {
    const x = random() * 12 - 6,
      z = random() * 9 - 4.5
    ball(
      world,
      i % 2 ? light : leaves,
      x,
      0.009,
      z,
      0.057,
      0.009,
      0.028,
      rockGeo,
    ).rotation.y = random() * PI
  }
  for (const [x, z] of lanterns) {
    const p = group(world, x, 0, z)
    shadow(p, 0, 0, 0.65)
    box(p, slate, 0, 0.105, 0, 0.81, 0.21, 0.81, 0.055)
    box(p, stone, 0, 0.24, 0, 0.64, 0.11, 0.64, 0.032)
    const q = opts.splitLanterns ? group(parent, x, 0, z) : p
    if (q !== p) tops.push(q)
    cone(q, slate, 0, 0.494, 0, 0.158, 0.239, 0.46, 8)
    box(q, slate, 0, 0.754, 0, 0.696, 0.12, 0.696, 0.042)
    box(q, glow, 0, 0.99, 0, 0.421, 0.411, 0.421)
    for (let s of [-1, 1])
      for (let t of [-1, 1])
        box(q, wood, s * 0.21, 0.99, t * 0.21, 0.056, 0.426, 0.056)
    cone(q, slate, 0, 1.3, 0, 0.211, 0.62, 0.276, 4).rotation.y = 0.7854
    ball(q, gold, 0, 1.49, 0, 0.091, 0.122, 0.091)
    for (let j = 0; j < 7; j++)
      ball(
        p,
        grass,
        cos(j) * 0.46,
        0.066,
        sin(j) * 0.46,
        0.134,
        0.126,
        0.114,
        rockGeo,
      )
  }
  const gate = group(world, 0, 0, -4.72)
  for (let f of [-1, 1]) {
    cone(gate, red, 1.84 * f, 1.47, 0, 0.146, 0.18, 3.2)
    cone(gate, slate, 1.84 * f, 0.29, 0, 0.239, 0.25, 0.58)
    cone(gate, gold, 1.84 * f, 0.59, 0, 0.193, 0.193, 0.075)
    box(gate, red, 1.84 * f, 3.08, 0, 0.52, 0.14, 0.5)
    rod(gate, boot, [f * 1.8, 2.56, 0], [0, 2.21, 0], 0.039)
    for (let i = 1; i <= 3; i++)
      box(
        gate,
        ivory,
        f * i * 0.405,
        2.156 + 0.08 * i,
        0.01,
        0.088,
        0.229,
        0.04,
      ).rotation.z = 0.29 * f
  }
  box(gate, red, 0, 2.64, 0, 4.91, 0.173, 0.169)
  box(gate, red, 0, 3.266, 0, 5.31, 0.222, 0.36)
  box(gate, slate, 0, 3.466, 0, 5.87, 0.224, 0.571, 0.049)
  box(gate, gold, 0, 2.963, 0.193, 0.394, 0.57, 0.098, 0.035)
  box(gate, slate, 0, 2.96, 0.256, 0.33, 0.498, 0.044)
  for (let s of [-1, 1])
    box(gate, slate, s * 2.92, 3.537, 0, 0.588, 0.216, 0.567, 0.03).rotation.z =
      s * 0.25
  if (id === 1)
    for (let i = 0; i < 40; i++)
      cone(
        world,
        grass,
        random() * 15 - 7.5,
        2,
        -5.4 - random(),
        0.06,
        0.1,
        4 + random() * 3,
        8,
      )
  if ([3, 4, 5, 7].includes(id))
    for (let x of [-5.4, 4.9])
      for (let j = 0; j < 8; j++)
        cone(
          world,
          j % 2 ? light : leaves,
          x + random(),
          0.62,
          -3 + random(),
          0,
          0.38,
          1.5 + random() * 1.55,
          5,
        ).rotation.z = random() - 0.5
  if (id === 6)
    for (let i = -7; i <= 7; i++) {
      ball(world, red, i * 0.72, 3.8, -4.3, 0.23, 0.31, 0.23)
      cone(world, gold, i * 0.72, 3.49, -4.3, 0.12, 0.12, 0.068)
    }
  batch(world)
  for (const q of tops) batch(q)
  return { world, tops, rocks, sky, sunColor: sunColors[id] }
}
export function spirit(parent) {
  const root = group(parent),
    p = group(root)
  shadow(root, 0, 0, 0.53, 0.43)
  ball(p, 0x43315b, 0, 0, 0, 0.575, 0.57, 0.473)
  for (let s of [-1, 1]) {
    lock(
      p,
      ivory,
      [s * 0.282, 0.306, 0],
      [s * 0.528, 0.558, 0],
      [s * 0.413, 0.854, 0],
      0.134,
    )
    ball(p, 0xff9641, s * 0.18, 0.044, 0.442, 0.069, 0.118, 0.032).rotation.z =
      s * 0.31
    ball(p, glow, s * 0.167, 0.067, 0.466, 0.028)
    ball(p, 0x674978, s * 0.53, -0.147, 0.164, 0.172, 0.159, 0.176)
    ball(p, ivory, s * 0.093, -0.117, 0.463, 0.041, 0.061, 0.032)
  }
  cone(p, gold, 0, 0.311, 0.428, 0.05, 0.103, 0.184, 4)
  ball(p, red, 0, -0.341, 0, 0.541, 0.112, 0.46)
  ball(p, gold, 0, -0.403, 0.429, 0.095)
  batch(p)
  return { p, root }
}
export function disposeHero(hero) {
  hero.root.removeFromParent()
  hero.root.traverse((o) => {
    if (o.geometry && o.geometry !== sphere && o.geometry !== rockGeo)
      o.geometry.dispose()
    if (
      o.material?.isMeshBasicMaterial &&
      o.material !== shade &&
      o.material !== glow
    )
      o.material.dispose()
  })
}
export function sparkBurst(parent) {
  const flash = group(parent)
  for (let i = 0; i < 9; i++) {
    let sp = mesh(flash, new T.OctahedronGeometry(1), glow)
    sp.position.set(0.6 * cos(i * 2.4), 0.6 * sin(i * 2.4), 0)
    sp.scale.set(0.19, 0.033, 0.033)
    sp.rotation.z = i * 2.4
  }
  return flash
}
export const smooth = (x) => {
  x = T.MathUtils.clamp(x, 0, 1)
  return x * x * (3 - 2 * x)
}
export const ramp = (v, start, end) => smooth((v - start) / (end - start))
export function keys(t, frames) {
  let prev = frames[0]
  for (let f of frames.slice(1)) {
    if (t <= f[0])
      return T.MathUtils.lerp(prev[1], f[1], ramp(t, prev[0], f[0]))
    prev = f
  }
  return prev[1]
}
export function lightRig(scene) {
  const sun = new T.DirectionalLight(0xffebc6, 2.3)
  sun.position.set(-6, 11, 5)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, {
    left: -9,
    right: 9,
    top: 9,
    bottom: -9,
    near: 0.1,
    far: 34,
  })
  sun.shadow.mapSize.set(1536, 1536)
  sun.shadow.bias = -0.00035
  sun.shadow.normalBias = 0.016
  const rim = new T.DirectionalLight(0xffdaa2, 1.65)
  rim.position.set(2, 4, -6)
  const hemi = new T.HemisphereLight(0xfff8f2, 0xffd5c9, 1.55)
  scene.add(sun, rim, hemi)
  return { sun, rim, hemi }
}
// 各職業揮擊的時間倍率與接觸點（以倍率正規化後的時間），取自畫廊 pose()。
export const swingScale = [
  1, 1.23, 1.09, 0.78, 0.81, 1.16, 0.92, 1.04, 0.88, 1.1, 1.16, 1.12,
]
export const swingContact = [
  0.457, 0.499, 0.671, 0.448, 0.34, 0.52, 0.46, 0.49, 0.54, 0.55, 0.73, 0.53,
]
const up = new V(0, 1, 0),
  tmpQ = new T.Quaternion(),
  tmpV = new V()
// 局部姿勢取樣：只擺關節，不動 root 的世界位置與朝向，也不碰鏡頭與渲染。
// 由畫廊 pose() 抽出；繞行示範的圓弧修正改為直線步伐，位移交給呼叫端的碰撞控制器。
//   t      持續時間，秒（呼吸、眨眼、飄動）
//   gait   步態權重 0 至 1
//   cycle  步相，弧度。每走 2.094 單位累積 2π
//   swing  揮擊的正規化時間（秒除以 swingScale[job]），未出手為 -1
//   dodge  閃身的局部時間，秒，未閃身為 -1
//   hurt   受擊後仰權重 0 至 1（暫代姿勢，待 Codex 補正式動作）
export function poseHero(
  hero,
  { t, gait = 0, cycle = 0, swing = -1, dodge = -1, hurt = 0 },
) {
  const { root, hip, body, head, pony, eyes, scarf, legs, arms, blade } = hero
  const { job, tail } = hero
  const facing = root.rotation.y
  const tuck = keys(dodge, [
    [0, 0],
    [0.17, 0.35],
    [0.37, 1],
    [0.66, 0.32],
    [0.96, 0],
  ])
  let prep = keys(swing, [
    [0, 0],
    [0.32, 1],
    [0.55, 0],
  ])
  let strike = keys(swing, [
    [0.3, 0],
    [0.57, 1],
    [0.73, 0.94],
    [1.24, 0],
  ])
  const act = ramp(swing, 0, 0.27) * (1 - ramp(swing, 0.74, 1.24))
  let weight = keys(swing, [
    [0, 0],
    [0.31, -0.125],
    [0.555, 0.295],
    [0.7, 0.27],
    [1.24, 0],
  ])
  const motion = job >= 4 ? techniqueMotion(job, swing) : null
  if (motion) {
    prep = motion.load
    strike = motion.extend
    weight = motion.weight
  }
  const breath = sin(t * PI * 2)
  const height =
    0.755 +
    0.015 * breath +
    0.043 * gait * sin(2 * cycle - 0.9) -
    0.11 * prep -
    0.117 * strike -
    0.222 * tuck -
    0.06 * hurt
  hip.position.set(0.04 * sin(cycle) * gait, height, weight - 0.1 * hurt)
  body.rotation.set(
    0.18 * gait + 0.42 * tuck + 0.19 * strike - 0.5 * hurt,
    -0.19 * gait * sin(cycle) - 0.91 * prep + 1.15 * strike,
    0.061 * cos(cycle) * gait - 0.14 * tuck,
    'YXZ',
  )
  tail.rotation.y = 0.43 * sin(4 * t) + 0.23 * gait * sin(cycle)
  tail.rotation.x = 0.19 * sin(5 * t) + 0.23 * gait
  if (job === 1) {
    body.rotation.y *= 0.34
    body.rotation.x += 0.25 * strike - 0.22 * prep
  }
  if (job === 2) {
    body.rotation.y *= 0.24
    body.rotation.x -= 0.084 * strike
  }
  if (job === 3) {
    body.rotation.y *= 0.31
    body.rotation.x += 0.15 * strike
  }
  if (motion) {
    body.rotation.y = motion.twist - 0.19 * gait * sin(cycle)
    body.rotation.x += motion.lean
  }
  head.rotation.set(
    -0.104 - body.rotation.x * 0.55 + 0.032 * breath,
    0.11 * sin(t * 2.5) - body.rotation.y * 0.73,
    -0.042 * sin(t * 2.2),
  )
  for (let eye of eyes)
    eye.scale.y =
      hurt > 0.3
        ? 0.25
        : 1 - 0.97 * Math.pow(Math.max(0, cos(t * 2.51 - 2.45)), 180)
  pony.rotation.x =
    0.22 * sin(t * 5) + gait * 0.31 * sin(2 * cycle - 0.89) + 0.42 * tuck
  pony.rotation.y = -0.31 * body.rotation.y
  scarf.forEach((o, i) => {
    o.rotation.x =
      i === 0
        ? -0.39 + 0.44 * gait + 0.58 * tuck
        : 0.116 * sin(t * 6 - i * 0.65) + 0.061
    o.rotation.y =
      i === 0 ? -0.98 : -0.101 * cos(t * 5 - i * 0.45) - 0.085 * body.rotation.y
  })
  for (let { s, thigh, shin, foot } of legs) {
    const f = (((cycle / tau + (s === 1 ? 0.5 : 0)) % 1) + 1) % 1
    // Foot is stationary in world space in the support half of a step.
    const z = f < 0.5 ? 0.5 - 2 * f : smooth(2 * f - 1) - 0.5
    const lift = f < 0.5 ? 0 : sin(PI * (2 * f - 1)) ** 2
    // The spear moves its root 0.50 m during normalized phase .30–.448.
    const step = job === 3 ? ramp(swing, 0.3, 0.448) : 0
    const plant = step * (1 - ramp(swing, 0.49, 0.73))
    const footZ =
      (s < 0 ? -0.5 * plant : 0.081 * plant) +
      z * 1.0472 * gait +
      s * (0.082 + 0.147 * strike + 0.179 * tuck)
    const footY =
      0.228 * lift * gait +
      0.11 * tuck +
      (s > 0
        ? 0.144 * sin(PI * step)
        : 0.096 * sin(PI * plant) * (step === 1 ? 1 : 0))
    const x = s * (0.165 + 0.106 * tuck)
    foot.position.set(x, footY, footZ)
    foot.rotation.x = lift * gait * 0.38
    const dy = height - 0.129 - footY,
      dz = footZ - weight
    const mid = atan2(dz, dy),
      bend = Math.acos(Math.min(1, Math.hypot(dy, dz) / 0.76))
    thigh.position.set(x, height, weight)
    thigh.rotation.x = -mid - bend
    shin.position.set(
      x,
      height - 0.38 * cos(mid + bend),
      weight + 0.38 * sin(mid + bend),
    )
    shin.rotation.x = bend - mid
  }
  for (let { s, arm, elbow } of arms) {
    arm.rotation.set(
      -0.25 + s * gait * 0.71 * cos(cycle) + 0.53 * tuck - 0.6 * hurt,
      0,
      s * (0.28 + 0.5 * hurt),
    )
    elbow.rotation.x = -0.61 - 0.46 * gait
    if (s < 0) {
      arm.rotation.x += -1.74 * prep - 1.05 * strike
      arm.rotation.z -= 0.58 * act
      elbow.rotation.x -= 0.6 * prep
    } else {
      arm.rotation.x -= 0.69 * prep
      arm.rotation.x += 0.862 * strike
      arm.rotation.z += 0.56 * strike
    }
  }
  poseDetails(hero, t, gait, cycle, tuck, prep, strike)
  if (motion) {
    poseTechnique(hero, motion, gait, cycle, tuck, hurt)
    return
  }
  const main = arms[0].arm,
    fore = arms[0].elbow
  if (job === 1) {
    main.rotation.x =
      -0.46 + 0.36 * gait * cos(cycle) - 1.98 * prep - 0.66 * strike
    main.rotation.z = -0.41 - 0.28 * prep
    fore.rotation.x = -0.56 - 0.39 * prep
  } else if (job === 2) {
    main.rotation.x =
      -0.48 + 0.29 * gait * cos(cycle) - 0.84 * prep - 0.57 * strike
    main.rotation.z = -0.4 - 0.18 * prep
    fore.rotation.x = -0.52 - 0.35 * prep
    arms[1].arm.rotation.x -= 1.44 * strike
  } else if (job === 3) {
    main.rotation.x =
      -0.33 + 0.23 * gait * cos(cycle) + 0.89 * prep - 1.08 * strike
    main.rotation.z = -0.27 + 0.16 * strike
    fore.rotation.x = -0.76 + 0.61 * strike
  }
  let az = keys(swing, [
    [0, -0.49],
    [0.32, -1.54],
    [0.56, 1.41],
    [0.73, 1.45],
    [1.24, -0.49],
  ])
  let el =
    keys(swing, [
      [0, 0.068],
      [0.31, 1.09],
      [0.51, 0.058],
      [0.68, -0.24],
      [1.24, 0.068],
    ]) +
    0.26 * tuck
  if (job === 1) {
    az = -0.37 - 0.33 * prep + 0.57 * strike
    el =
      keys(swing, [
        [0, 0.49],
        [0.32, 1.82],
        [0.52, -0.32],
        [0.72, -0.36],
        [1.24, 0.49],
      ]) +
      0.26 * tuck
  } else if (job === 2) {
    az = -0.63 + 0.61 * strike
    el = 1.04 + 0.37 * prep - 0.62 * strike
  } else if (job === 3) {
    az = -0.26 + 0.64 * strike
    el = 0.26 + 0.14 * prep - 0.25 * strike + 0.19 * tuck
  }
  blade.parent.updateWorldMatrix(true, false)
  const dir = tmpV
    .set(sin(az) * cos(el), sin(el), cos(az) * cos(el))
    .applyAxisAngle(up, facing)
  const q = blade.parent.getWorldQuaternion(tmpQ).invert()
  blade.quaternion.setFromUnitVectors(up, dir.applyQuaternion(q))
}
// 動作切換時的局部混合：capture 記下目前各關節，blend 以權重 w 由記錄值過渡到剛取樣的姿勢。
export function heroJoints(hero) {
  return [
    hero.hip,
    hero.body,
    hero.head,
    hero.pony,
    hero.tail,
    ...hero.scarf,
    ...hero.legs.flatMap((l) => [l.thigh, l.shin, l.foot]),
    ...hero.arms.flatMap((a) => [a.arm, a.elbow]),
    hero.blade,
    ...hero.details.joints,
  ]
}
export function capturePose(hero) {
  const joints = (hero.joints ??= heroJoints(hero))
  return joints.map((j) => ({ p: j.position.clone(), q: j.quaternion.clone() }))
}
export function blendPose(hero, from, w) {
  const joints = (hero.joints ??= heroJoints(hero))
  joints.forEach((j, i) => {
    j.position.lerpVectors(from[i].p, j.position, w)
    j.quaternion.copy(tmpQ.copy(from[i].q).slerp(j.quaternion, w))
  })
}

// 旅人擴充。活動飾件各有自己的樞軸，姿勢由時間取樣，重播與倒帶不積累狀態。
export const traits = [
  '連擊回氣',
  '靜心追擊',
  '狐步',
  '龍鱗',
  '踏雪',
  '潮息',
  '藏果',
  '春芽',
]
export const accents = [
  0xffdb64, 0xff8846, 0x80eeff, 0xbbffe6, 0xff649a, 0xffdb53, 0xff7028,
  0x5effdd, 0xc0ff62, 0xffcc44, 0x7bffac, 0x98efff,
]
function adorn({
  race,
  job,
  head,
  body,
  arms,
  tail,
  pony,
  blade,
  hair,
  blue,
  red,
}) {
  const joints = [],
    ears = [],
    ribs = []
  function joint(...args) {
    const o = group(...args)
    joints.push(o)
    return o
  }
  if (race >= 4) {
    pony.visible = false
    for (const s of [-1, 1]) {
      const ear = joint(head, s * 0.31, 0.42, 0)
      ears.push(ear)
      if (race === 4) {
        ball(ear, hair, 0, 0.32, 0, 0.144, 0.48, 0.117)
        ball(ear, 0xff91ae, 0, 0.37, 0.072, 0.09, 0.34, 0.054)
        cone(ear, red, 0, 0.157, 0, 0.151, 0.147, 0.086)
        ball(ear, gold, 0, 0.15, 0.145, 0.046)
        if (s === 1) ball(tail, ivory, 0, 0.012, -0.185, 0.21)
      } else if (race === 5) {
        ear.position.set(0.428 * s, 0.135, -0.062)
        for (let k = -1; k <= 1; k++) {
          const fin = group(ear)
          fin.rotation.z = s * k * 0.66
          lock(
            fin,
            0xe13565,
            [0, 0, 0],
            [0.32 * s, 0.044, -0.09],
            [s * (k === 0 ? 0.58 : 0.47), 0.13, -0.2],
            0.109,
          )
          ball(fin, 0xff968c, 0.32 * s, 0.065, -0.08, 0.134, 0.053, 0.045)
        }
        ball(ear, glow, 0.098 * s, 0.014, 0.104, 0.052)
        lock(
          tail,
          hair,
          [0, 0, 0],
          [0, -0.4, -0.58],
          [s * 0.33, 0.19, -0.78],
          0.12,
        )
        lock(
          head,
          0x61ebd8,
          [s * 0.12, 0.57, 0],
          [s * 0.12, 0.77, -0.27],
          [s * 0.14, 0.67, -0.55],
          0.081,
        )
      } else if (race === 6) {
        ball(ear, 0x321e29, 0, 0.04, 0, 0.235, 0.237, 0.128)
        ball(ear, 0xe98f64, 0, 0.04, 0.083, 0.151, 0.153, 0.067)
        if (s === 1) {
          for (let i = 0; i < 6; i++)
            ball(
              tail,
              i % 2 ? 0x43212a : 0xce6c32,
              0,
              -0.19 * Math.sin(i * 0.77),
              -0.117 - i * 0.129,
              0.17 + 0.063 * sin(i * 0.63),
              0.196,
              0.14,
            )
          const leaf = group(head, 0, 0.66, 0.07)
          leaf.rotation.z = -0.38
          ball(leaf, 0x51b33b, 0, 0, 0, 0.31, 0.068, 0.213)
          rod(leaf, 0x285536, [-0.24, 0.06, 0], [0.338, 0.09, 0], 0.017)
        }
      } else {
        ear.position.set(0.425 * s, 0.173, 0)
        ball(ear, hair, 0.135 * s, 0.054, 0, 0.257, 0.118, 0.103).rotation.z =
          s * 0.43
        ball(
          ear,
          ivory,
          0.155 * s,
          0.057,
          0.065,
          0.163,
          0.075,
          0.052,
        ).rotation.z = s * 0.43
        const horn = group(head, 0.274 * s, 0.491, -0.035)
        rod(horn, 0xa95624, [0, 0, 0], [0.23 * s, 0.35, -0.13], 0.086, 0.055)
        for (const [x, y] of [
          [0.13, 0.57],
          [0.428, 0.428],
        ]) {
          rod(
            horn,
            gold,
            [0.196 * s, 0.29, -0.103],
            [x * s, y, -0.154],
            0.052,
            0.027,
          )
          ball(horn, 0xff897d, x * s, y, -0.154, 0.069)
        }
        for (let i = 0; i < 5; i++)
          ball(
            horn,
            0xffafc0,
            0.15 * s + 0.088 * sin((i * tau) / 5),
            0.094 + 0.088 * cos((i * tau) / 5),
            0.117,
            0.074,
          )
        ball(horn, glow, 0.15 * s, 0.094, 0.166, 0.067)
        for (let i = 0; i < 3; i++)
          ball(
            head,
            ivory,
            s * (0.25 + 0.04 * i),
            -0.034 + 0.026 * (i % 2),
            0.415 - 0.031 * i,
            0.02,
          )
      }
    }
  }
  let off, clapper
  if (job === 4) {
    off = joint(arms[1].hand)
    for (const [i, b] of [blade, off].entries()) {
      const c = i ? 0x66f6fb : 0xff75a4
      cone(b, navy, 0, 0, 0, 0.041, 0.041, 0.399)
      cone(b, gold, 0, 0.155, 0, 0.145, 0.123, 0.066, 6)
      lock(
        b,
        ivory,
        [0, 0.186, 0],
        [0, 0.69, 0],
        [0, 0.972, -0.172],
        0.112,
      ).scale.x = 0.49
      lock(
        b,
        c,
        [0, 0.186, 0.049],
        [0, 0.59, 0.121],
        [0, 0.968, -0.157],
        0.066,
      ).scale.x = 0.55
      ball(b, gold, 0, -0.211, 0, 0.061)
    }
  } else if (job === 5) {
    cone(blade, navy, 0, 0.155, 0, 0.043, 0.049, 0.79)
    mesh(blade, new T.TorusGeometry(0.21, 0.031, 8, 32), gold, 0, 0.692, 0)
    clapper = joint(blade, 0, 0.889, 0)
    cone(clapper, gold, 0, -0.179, 0, 0.062, 0.155, 0.248)
    cone(clapper, 0xc45820, 0, -0.307, 0, 0.153, 0.187, 0.047)
    ball(clapper, glow, 0, -0.362, 0, 0.067)
    ball(blade, 0x38eab8, 0, 0.94, 0, 0.092, 0.138, 0.092)
    cone(body, blue, 0, -0.128, 0, 0.318, 0.45, 0.44)
    cone(body, ivory, 0, -0.321, 0, 0.44, 0.46, 0.063)
    for (const { arm } of arms)
      cone(arm, ivory, 0, -0.18, 0, 0.146, 0.214, 0.252)
  } else if (job === 6) {
    for (const { hand, elbow } of arms) {
      cone(elbow, gold, 0, -0.132, 0, 0.166, 0.193, 0.137, 8)
      box(hand, navy, 0, -0.037, 0, 0.42, 0.408, 0.41, 0.109)
      box(hand, red, 0, -0.121, 0, 0.444, 0.173, 0.431, 0.049)
      for (let i = -1; i <= 1; i++)
        box(hand, gold, i * 0.123, -0.223, 0, 0.103, 0.108, 0.316, 0.031)
      for (const s of [-1, 1])
        box(
          hand,
          0xff6420,
          0.208 * s,
          -0.024,
          0,
          0.04,
          0.193,
          0.193,
          0.014,
        ).rotation.x = 0.785
    }
  } else if (job === 7) {
    const paper = joint(blade)
    for (let i = 0; i <= 10; i++) {
      const rib = joint(paper)
      ribs.push(rib)
      rod(rib, gold, [0, -0.1, 0], [0, 0.872, 0], 0.023, 0.014)
      if (i === 10) continue
      for (const [lo, hi, c] of [
        [0.282, 0.612, i % 2 ? 0x00a697 : 0x42d2b8],
        [0.612, 0.688, ivory],
        [0.688, 0.825, i % 2 ? blue : 0x5955c4],
        [0.825, 0.85, gold],
      ]) {
        const g = new T.RingGeometry(lo, hi, 4, 1, PI / 2, 0.235)
        const front = Array.from(g.index.array)
        g.setIndex([...front, ...front.reverse()])
        mesh(rib, g, c, 0, 0, i * 0.003)
      }
      ball(rib, glow, -0.072, 0.746, 0.038, 0.031)
    }
    ball(blade, gold, 0, 0, 0, 0.082)
    for (const { arm } of arms) cone(arm, blue, 0, -0.175, 0, 0.15, 0.23, 0.303)
  }
  const gear = job >= 8 ? createRelic(job, blade, body, arms, red, joint) : null
  return { joints, ears, ribs, off, clapper, gear }
}
function poseDetails(hero, t, gait, cycle, tuck, prep, strike) {
  const { race, details, tail } = hero
  const lag =
    0.09 * sin(t * 4) +
    0.18 * gait * sin(2 * cycle - 0.69) +
    0.33 * tuck +
    0.19 * strike -
    0.12 * prep
  for (const [i, o] of details.ears.entries()) {
    const sign = i * 2 - 1
    o.rotation.z = -sign * ([0.28, 0, 0.38, 0.07][race - 4] + lag * 0.29)
    o.rotation.x =
      race === 4 ? -0.17 - lag - 0.17 * i - 0.29 * gait : lag * 0.56
    o.rotation.y = sign * (race === 5 ? 0.13 + lag * 0.75 : 0.09)
  }
  if (race === 6) tail.rotation.y += 0.45
  if (race === 4) tail.rotation.x *= 0.36
}

export const secondCut = 0.608
function techniqueMotion(job, u) {
  const hit = releaseAt[job] ?? swingContact[job]
  const load = keys(u, [
    [0, 0],
    [hit - 0.154, 1],
    [hit + 0.03, 0],
  ])
  const extend = keys(u, [
    [hit - 0.166, 0],
    [hit, 1],
    [hit + 0.099, 0.96],
    [1.15, 0],
  ])
  const follow = keys(u, [
    [0.417, 0],
    [secondCut, 1],
    [0.71, 0.97],
    [1.18, 0],
  ])
  const sweep = keys(u, [
    [hit - 0.18, 0],
    [hit + 0.125, 1],
    [0.754, 0.98],
    [1.21, 0],
  ])
  const twist = [
    -0.75 * load + 0.87 * extend - 1.36 * follow,
    0.35 * load - 0.36 * extend,
    -0.94 * load + 0.83 * extend,
    -0.88 * load + 1.15 * sweep,
    0.41 * load + 0.47 * extend,
    -0.58 * load + 0.72 * extend,
    -0.96 * load + 0.84 * extend,
    -1.08 * load + 1.25 * sweep,
  ][job - 4]
  const lean =
    job === 5 ? -0.24 * extend - 0.12 * load : job === 6 ? 0.14 * extend : 0
  const weight =
    job === 5
      ? -0.065 * load + 0.025 * extend
      : -0.11 * load + 0.207 * extend + 0.049 * (job === 4 ? follow : 0)
  return { u, load, extend, follow, sweep, twist, lean, weight }
}
// The hand follows the arm, while the weapon direction is specified in hero space.
const localAim = new T.Quaternion(),
  axisX = new V(1, 0, 0)
function aim(hero, weapon, yaw, lift, roll = 0) {
  // Non-uniform body proportions introduce shear in the world matrix.
  weapon.quaternion.identity()
  for (let joint = weapon.parent; joint !== hero.root; joint = joint.parent)
    weapon.quaternion.premultiply(joint.quaternion)
  weapon.quaternion.invert()
  weapon.quaternion.multiply(localAim.setFromAxisAngle(up, yaw))
  weapon.quaternion.multiply(localAim.setFromAxisAngle(axisX, PI / 2 - lift))
  weapon.quaternion.multiply(localAim.setFromAxisAngle(up, roll))
}
function poseTechnique(hero, m, gait, cycle, tuck, hurt) {
  const { arms, blade, job, details } = hero
  const { load: a, extend: b, follow: c, sweep: f, u } = m
  for (const { s, arm, elbow } of arms) {
    const main = s < 0
    let pitch = -0.34,
      side = 0.36,
      bend = 0.68
    if (job === 4) {
      const cut = main ? b : c
      const wind = main ? a : b * (1 - c)
      pitch += 0.36 * wind - 1.08 * cut + (main ? 0.54 * c : 0)
      side += 0.59 * wind - 0.25 * cut
      bend += 0.22 * wind - 0.53 * cut
    } else if (job === 5) {
      pitch -= main ? 1.62 * a + 0.86 * b : 0.53 * a + 0.99 * b
      side += main ? 0.26 * a : 0.66 * b
      bend += 0.28 * a - 0.25 * b
    } else if (job === 6) {
      bend = 1.87 + (main ? 0.15 * a - 1.79 * b : -1.06 * a + 0.16 * b)
      pitch = main ? -0.2 + 0.48 * a - 1.55 * b : -0.31 - 0.69 * a + 0.43 * b
      side = 0.38 + (main ? 0.28 * a - 0.31 * b : -0.22 * a + 0.24 * b)
    } else if (job === 8) {
      pitch -= main ? 0.87 * a + 0.99 * b : 0.51 * a + 0.46 * b
      side -= main ? 0.25 * (a + b) : 0.55 * (a + b)
      bend += main ? -0.37 * (a + b) : 0.47 * (a + b)
    } else if (job === 9) {
      pitch += main ? -0.32 * a - 1.13 * b : -0.91 * a + 0.43 * b
      side += main ? -0.25 * (a + b) : 0.58 * b
      bend += main ? 0.58 * a - 0.53 * b : 0.38 * a
    } else if (job === 10) {
      pitch += main ? -2.41 * a - 0.9 * b : -0.8 * a + 0.58 * b
      side += main ? 0.35 * a - 0.22 * b : 0.56 * b
      bend += main ? 0.49 * a - 0.45 * b : 0.32 * b
    } else if (job === 11) {
      pitch += main ? -0.28 * a - 1.06 * b : 0.48 * a - 0.73 * f
      side += main ? 0.82 * a + 0.35 * f : 0.42 * b
      bend += main ? -0.34 * a - 0.44 * b : 0.21 * f
    } else {
      pitch += main ? -1.47 * a - 0.88 * b : 0.39 * a - 0.61 * b
      side += main ? 0.52 * a + 0.32 * f : 0.79 * b
      bend += main ? 0.15 * a - 0.41 * b : 0.19 * b
    }
    arm.rotation.set(
      pitch + s * gait * 0.51 * cos(cycle) + 0.49 * tuck - 0.56 * hurt,
      0,
      s * (side + 0.41 * hurt),
    )
    elbow.rotation.x = -bend - 0.21 * gait
  }
  if (job === 4) {
    const slash = (start, mid, end) =>
      keys(u, [
        [0, 0],
        [start, -0.83],
        [mid, 0.39],
        [end, 1.66],
        [1.19, 0],
      ])
    aim(
      hero,
      blade,
      -0.96 + 0.37 * b + slash(0.195, 0.34, 0.455),
      0.48 - 0.3 * b + 0.76 * a - 0.29 * b + 0.37 * tuck,
    )
    aim(
      hero,
      details.off,
      0.96 - 0.37 * c - slash(0.443, secondCut, 0.743),
      0.48 - 0.3 * c + 0.59 * b - 0.83 * c + 0.37 * tuck,
    )
  } else if (job === 5) {
    aim(
      hero,
      blade,
      -0.56 + 0.53 * b,
      1.09 + 0.44 * a - 0.57 * b + 0.19 * tuck,
      1.08 - 0.87 * b,
    )
    const dt = Math.max(0, u - 0.44)
    details.clapper.rotation.z =
      0.13 * sin(u * 9) * a +
      0.9 * sin(dt * 23) * Math.exp(-5 * dt) * (1 - ramp(u, 0.94, 1.2)) +
      0.16 * gait * sin(cycle)
  } else if (job === 7) {
    aim(
      hero,
      blade,
      -0.63 - 0.69 * a + 1.45 * f,
      0.9 + 0.45 * a - 0.66 * b + 0.29 * tuck,
      -0.39 + 0.25 * a + 1.14 * b,
    )
    const open = keys(u, [
      [0, 0.74],
      [0.26, 0.055],
      [0.44, 1],
      [0.72, 1],
      [1.2, 0.74],
    ])
    details.ribs.forEach((rib, i) => (rib.rotation.z = (i - 5) * 0.234 * open))
  } else if (job >= 8) poseRelic(hero, m, tuck)
}

// 畫廊飛行道具。實戰可隱藏 flight，讓模擬端決定投射物座標。
export const releaseAt = { 8: 0.386, 10: 0.448, 11: 0.365 }
export const returnCut = 0.862
function createRelic(job, blade, body, arms, trim, joint) {
  const held = joint(blade)
  const flight = job === 9 ? null : joint(body.parent.parent)
  const cable = []
  function ring(p, r, width, color, z = 0) {
    return mesh(p, new T.TorusGeometry(r, width, 8, 32), color, 0, 0, z)
  }
  function vial(p) {
    ball(p, 0x146459, 0, 0.164, 0, 0.202, 0.222, 0.202)
    ball(p, 0x3df6a3, 0, 0.132, 0, 0.208, 0.164, 0.208)
    cone(p, gold, 0, 0.285, 0, 0.163, 0.196, 0.054)
    cone(p, ivory, 0, 0.369, 0, 0.079, 0.101, 0.154)
    cone(p, gold, 0, 0.438, 0, 0.111, 0.11, 0.056)
    cone(p, boot, 0, 0.495, 0, 0.089, 0.076, 0.085)
    for (const s of [-1, 1])
      ball(p, glow, 0.062, 0.18, s * 0.191, 0.033, 0.061, 0.025)
  }
  function disk(p) {
    ring(p, 0.338, 0.051, gold)
    ring(p, 0.286, 0.032, navy)
    for (let i = 0; i < 4; i++) {
      const petal = group(p)
      petal.rotation.z = (i * PI) / 2
      lock(
        petal,
        0x78eaf8,
        [0.176, 0.321, 0],
        [-0.14, 0.503, 0],
        [-0.442, 0.23, 0],
        0.088,
      ).scale.z = 0.46
      ball(petal, trim, 0.163, 0.306, 0, 0.064)
    }
  }
  function dart(p) {
    cone(p, ivory, 0, 0, 0, 0.023, 0.023, 0.74)
    cone(p, 0xa8ff54, 0, 0.412, 0, 0, 0.109, 0.232, 4)
    box(p, trim, 0, -0.29, 0, 0.147, 0.197, 0.029, 0.011)
  }
  if (job === 8) {
    box(blade, boot, 0, 0.233, 0, 0.14, 0.991, 0.133, 0.04)
    box(blade, gold, 0, 0.422, 0, 0.188, 0.184, 0.16, 0.028)
    for (const s of [-1, 1]) {
      lock(
        blade,
        0x12ae85,
        [0, 0.477, 0],
        [s * 0.436, 0.594, 0],
        [s * 0.629, 0.177, 0],
        0.084,
      )
      ball(blade, gold, s * 0.62, 0.19, 0, 0.069)
      cable.push(joint(blade, s * 0.62, 0.19, 0))
      cone(cable.at(-1), ivory, 0, 0.5, 0, 0.011, 0.011, 1, 6)
    }
    const stock = group(body, 0.23, 0.32, -0.24)
    stock.rotation.z = -0.53
    cone(stock, boot, 0, 0, 0, 0.131, 0.114, 0.68)
    cone(stock, gold, 0, 0.308, 0, 0.141, 0.141, 0.064)
    for (let i = -1; i <= 1; i++)
      box(
        stock,
        trim,
        i * 0.077,
        0.444,
        0,
        0.052,
        0.245 + 0.098 * (i === 0),
        0.073,
      )
    dart(held)
    dart(flight)
  } else if (job === 9) {
    ball(held, navy, 0, 0, 0.103, 0.535, 0.59, 0.139)
    ring(held, 0.51, 0.051, gold, 0.133).scale.y = 1.09
    ring(held, 0.304, 0.022, gold, 0.224)
    for (let i = 0; i < 8; i++) {
      const spoke = group(held)
      spoke.rotation.z = (i * PI) / 4
      cone(spoke, ivory, 0, 0.341, 0.211, 0, 0.081, 0.225, 4)
    }
    ball(held, gold, 0, 0, 0.24, 0.218, 0.218, 0.085)
    ball(held, trim, 0, 0, 0.29, 0.138, 0.138, 0.072)
    for (const { arm } of arms) {
      ball(arm, navy, 0, -0.049, 0, 0.192, 0.181, 0.2)
      cone(arm, gold, 0, -0.133, 0, 0.188, 0.197, 0.061)
    }
  } else if (job === 10) {
    vial(held)
    vial(flight)
    box(body, boot, 0, 0.212, -0.239, 0.584, 0.558, 0.324, 0.088)
    for (const s of [-1, 1]) {
      const flask = group(body, 0.314 * s, -0.073, 0.13)
      flask.scale.setScalar(0.52)
      vial(flask)
    }
    cone(body, ivory, 0, -0.093, 0, 0.329, 0.436, 0.31)
  } else {
    disk(held)
    disk(flight)
    held.position.y = 0.34
    for (const { elbow } of arms)
      cone(elbow, trim, 0, -0.13, 0, 0.126, 0.145, 0.153, 8)
  }
  return { held, flight, cable }
}
function poseRelic(hero, { u, load: a, extend: b, sweep: f }, tuck) {
  const { job, blade, root } = hero
  const { held, flight, cable } = hero.details.gear
  if (job === 9) {
    aim(
      hero,
      blade,
      -0.41 + 0.43 * (a + b),
      PI / 2 + 0.23 * a - 0.14 * b + 0.29 * tuck,
    )
    return
  }
  const start = releaseAt[job],
    hit = swingContact[job]
  const out = ramp(u, start, hit)
  const thrown = u >= start
  if (job === 8) {
    aim(
      hero,
      blade,
      -0.56 + 0.59 * (a + b),
      -0.29 + 0.36 * (a + b) + 0.35 * tuck,
      -0.31 + 0.31 * (a + b),
    )
    const pull =
      0.34 -
      0.38 * ramp(u, start - 0.022, start + 0.033) +
      0.38 * ramp(u, 0.74, 1.06)
    held.position.set(0, 0.44 - pull, -0.098)
    cable.forEach((part, i) => {
      part.rotation.z = (i ? 1 : -1) * Math.atan2(0.62, -pull)
      part.scale.y = Math.hypot(0.62, pull)
    })
  } else if (job === 10)
    aim(hero, blade, -0.42, 0.96 + 0.67 * a - 0.94 * b + 0.4 * tuck)
  else
    aim(
      hero,
      blade,
      -0.26 - 1.12 * a + 1.23 * f,
      1.36 - 1.29 * b + 0.34 * tuck,
      0.44 + 0.87 * b,
    )
  const back = job === 11 ? ramp(u, returnCut, 1.024) : 0
  const airborne = thrown && (job === 11 ? u < 1.024 : u < hit)
  held.visible = !thrown || u >= (job === 11 ? 1.024 : 0.91)
  held.scale.setScalar(
    job === 11 || !thrown || u < 0.91
      ? 1
      : Math.max(0.001, ramp(u, 0.91, 1.102)),
  )
  flight.visible = airborne
  if (!airborne) {
    flight.position.set(0, 0, 0)
    flight.rotation.set(0, 0, 0)
    return
  }
  // Follow the moving grip through release, then converge on the gallery target.
  held.getWorldPosition(flight.position)
  root.worldToLocal(flight.position)
  const distance = job === 8 ? 3.16 : job === 10 ? 2.62 : 2.42
  const path = (u - start) / (hit - start)
  const progress = job === 8 ? path : out
  const w = progress * (1 - back)
  flight.position.lerp(tmpV.set(0, job === 10 ? 0.13 : 1.04, distance), w)
  if (job === 10) flight.position.y += 4 * path * (1 - path) * 1.08
  if (job === 11) {
    const arc = ramp(u, hit, returnCut)
    flight.position.z += 1.14 * sin(PI * arc)
    flight.position.x += 0.49 * sin(tau * arc) - 0.38 * sin(PI * back)
  }
  held.getWorldQuaternion(flight.quaternion).normalize()
  flight.quaternion.premultiply(root.getWorldQuaternion(tmpQ).invert())
  if (job === 8)
    flight.quaternion.slerp(
      tmpQ.setFromAxisAngle(axisX, PI / 2),
      ramp(path, 0, 0.47),
    )
  if (job === 10) flight.rotateX(tau * path)
  if (job === 11) flight.rotateZ((4 * tau * (u - start)) / (1.024 - start))
}
