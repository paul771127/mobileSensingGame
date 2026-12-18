import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
const { PI, sin, cos, sqrt, atan2 } = Math,
  tau = 2 * PI,
  V = T.Vector3
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(34, 1, 0.1, 85)
const renderer = new T.WebGLRenderer({
  antialias: true,
  preserveDrawingBuffer: true,
})
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65))
document.body.prepend(renderer.domElement)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = T.PCFSoftShadowMap
function resize() {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth, innerHeight)
}
onresize = resize
resize()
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
const materials = new Map()
function mat(color) {
  if (color.isColor) color = color.getHex()
  if (typeof color === 'object') return color
  if (!materials.has(color))
    materials.set(color, new T.MeshStandardMaterial({ color, roughness: 0.79 }))
  return materials.get(color)
}
function add(p, o, x = 0, y = 0, z = 0) {
  p.add(o)
  o.position.set(x, y, z)
  return o
}
const group = (p, ...v) => add(p, new T.Group(), ...v)
function mesh(p, geom, col, ...v) {
  const o = add(p, new T.Mesh(geom, mat(col)), ...v)
  o.castShadow = o.receiveShadow = true
  return o
}
const sphere = new T.SphereGeometry(1, 24, 16),
  rockGeo = new T.DodecahedronGeometry(1, 0)
function ball(p, col, x, y, z, a, b = a, d = a, geo = sphere) {
  let o = mesh(p, geo, col, x, y, z)
  o.scale.set(a, b, d)
  return o
}
function box(p, col, x, y, z, w, h, d, r = 0) {
  return mesh(
    p,
    r ? new RoundedBoxGeometry(w, h, d, 2, r) : new T.BoxGeometry(w, h, d),
    col,
    x,
    y,
    z,
  )
}
function cone(p, col, x, y, z, top, base, h, n = 16) {
  return mesh(p, new T.CylinderGeometry(top, base, h, n), col, x, y, z)
}
function rod(p, col, a, b, r, tip = r) {
  const dir = new V(...b).sub(new V(...a)),
    o = cone(p, col, ...a, tip, r, dir.length())
  o.position.addScaledVector(dir, 0.5)
  o.quaternion.setFromUnitVectors(new V(0, 1, 0), dir.normalize())
  return o
}
function shadow(p, x, z, r, d = r) {
  const o = ball(p, shade, x, 0.017, z, r, 0.009, d)
  o.castShadow = o.receiveShadow = false
  return o
}
const shade = new T.MeshBasicMaterial({
  color: 0x301c35,
  transparent: true,
  opacity: 0.2,
  depthWrite: false,
})
const gold = 0xffb737,
  ivory = 0xfff3d2,
  red = 0xdc2824,
  blue = 0x1264ac,
  navy = 0x152347,
  boot = 0x592e2b,
  hair = 0x382032,
  skin = 0xffb278
const glow = new T.MeshBasicMaterial({ color: 0xfff7bb })
// A tapered swept lock. Shared silhouette for bangs, ponytail and fur.
function lock(p, col, a, b, d, r) {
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
const races = ['人族', '森精靈', '赤狐族', '龍裔']
const jobs = ['劍士', '重錘衛', '星術師', '槍騎士']
const techniques = ['迴旋斬', '落岩錘', '流星彈', '疾風刺']
function buildHero(race, job) {
  const hair = [0x382032, 0xf2c661, 0xb63c19, 0x293674][race]
  const skin = [0xffb278, 0xffcf9e, 0xffb686, 0xbd785f][race]
  const blue = [0x1264ac, 0x9f3625, 0x6536b9, 0x107768][job]
  const red = [0xdc2824, 0x174761, 0x15abac, 0xffb629][job]
  const root = group(scene),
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
  body.scale.set([1, 0.95, 0.97, 1.06][race], [1, 1.08, 0.93, 1.02][race], 1)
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
    } else {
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
  } else {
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
  return {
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
function batch(root) {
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
const themes = [
  ['夕楓城', 0xf9b961, 0xd03e22, 0xff8225, 0x76ae57, 0xcbb490, 0x527780],
  ['幽竹祠', 0xafe9d2, 0x167e61, 0x6dc650, 0x489863, 0x91b793, 0x397978],
  ['月潮灣', 0x839dd6, 0x59458a, 0x8779cc, 0x448caa, 0x94a6cf, 0x245376],
  ['熔火峰', 0xff834b, 0x952436, 0xff6317, 0x843e3f, 0x725169, 0xff531b],
  ['霜雪宮', 0xe2faff, 0x4590a7, 0xf8ffff, 0xc0e2ef, 0xd8e5ef, 0x66adca],
  ['紫晶窟', 0xb998fc, 0x512577, 0xd470f5, 0x7254a1, 0xb192c8, 0x434483],
  ['百燈街', 0xffc698, 0xfa637b, 0xffafb0, 0x70a489, 0xe0b88e, 0x445788],
  ['蝕日殿', 0xee7766, 0x802146, 0xef3741, 0x513159, 0x876480, 0x492c51],
]
let world,
  seed,
  zone = 0
const random = () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
const lanterns = [
  [-2, 0],
  [3.25, -2.6],
  [-4.75, -3.3],
  [4.65, 2.8],
]
function environment(id) {
  if (world) {
    world.traverse((o) => o.geometry?.dispose())
    scene.remove(world)
  }
  world = group(scene)
  seed = 735
  const [, sky, leaves, light, grass, stone, water] = themes[id],
    wood = 0x643034,
    slate = 0x36405a
  scene.background = new T.Color(sky)
  scene.fog = new T.FogExp2(sky, 0.028)
  sun.color.set(
    [
      0xffedc9, 0xfff6dc, 0xbedbff, 0xffaa69, 0xfffaf0, 0xe9c5ff, 0xffdfaa,
      0xffbb99,
    ][id],
  )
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
    rock(x, -0.21, z, 0.63 + random(), 0.32 + random() * 0.35, 0.85, slate)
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
    cone(p, slate, 0, 0.494, 0, 0.158, 0.239, 0.46, 8)
    box(p, slate, 0, 0.754, 0, 0.696, 0.12, 0.696, 0.042)
    box(p, glow, 0, 0.99, 0, 0.421, 0.411, 0.421)
    for (let s of [-1, 1])
      for (let t of [-1, 1])
        box(p, wood, s * 0.21, 0.99, t * 0.21, 0.056, 0.426, 0.056)
    cone(p, slate, 0, 1.3, 0, 0.211, 0.62, 0.276, 4).rotation.y = 0.7854
    ball(p, gold, 0, 1.49, 0, 0.091, 0.122, 0.091)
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
}
function spirit() {
  const root = group(scene),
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
let hero
const foe = spirit()
const bolt = ball(
  scene,
  new T.MeshBasicMaterial({ color: 0x84ffff }),
  0,
  0,
  0,
  0.14,
)
function equip(race, job) {
  if (hero) {
    scene.remove(hero.root)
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
  hero = buildHero(race, job)
  el('race').value = race
  el('job').value = job
  el('actions').children[3].textContent = techniques[job]
  time = 0
}
function roll() {
  const prior = hero ? hero.race * jobs.length + hero.job : -1
  const count = races.length * jobs.length
  let id = Math.floor(Math.random() * (count - (prior >= 0 ? 1 : 0)))
  if (prior >= 0 && id >= prior) id++
  equip(Math.floor(id / jobs.length), id % jobs.length)
}
const flash = group(scene)
for (let i = 0; i < 9; i++) {
  let sp = mesh(flash, new T.OctahedronGeometry(1), glow)
  sp.position.set(0.6 * cos(i * 2.4), 0.6 * sin(i * 2.4), 0)
  sp.scale.set(0.19, 0.033, 0.033)
  sp.rotation.z = i * 2.4
}
const motes = Array.from({ length: 48 }, () =>
  mesh(scene, new T.OctahedronGeometry(0.043), gold),
)
environment(0)
const smooth = (x) => {
  x = T.MathUtils.clamp(x, 0, 1)
  return x * x * (3 - 2 * x)
}
const ramp = (v, start, end) => smooth((v - start) / (end - start))
function keys(t, frames) {
  let prev = frames[0]
  for (let f of frames.slice(1)) {
    if (t <= f[0])
      return T.MathUtils.lerp(prev[1], f[1], ramp(t, prev[0], f[0]))
    prev = f
  }
  return prev[1]
}
const clips = ['連續演出', '待機', '繞行', '揮斬', '閃身'],
  lengths = [10, 5, 5, 2.4, 2.8]
let clip = 0,
  time = 0,
  playing = true,
  slow = false,
  close = false,
  focus = 0
const up = new V(0, 1, 0)
function pose(t) {
  const { root, hip, body, head, pony, eyes, scarf, legs, arms, blade } = hero
  const { job, tail } = hero
  const walk = clip === 0 || clip === 2
  const attackTime = clip === 0 ? t - 5.05 : clip === 3 ? t - 0.42 : -1
  const swing = attackTime / [1, 1.23, 1.09, 0.78][job]
  const dodge = clip === 0 ? t - 6.62 : clip === 4 ? t - 0.39 : -1
  // Linear middle section with integrated acceleration and deceleration.
  let u = walk ? T.MathUtils.clamp((t - 0.32) / 4, 0, 1) : 0
  const easeDist = (q) =>
    q < 0.1 ? 5 * q * q : q > 0.9 ? 0.9 - 5 * (1 - q) ** 2 : q - 0.05
  let angle = (tau * easeDist(u)) / 0.9,
    speed = Math.min(1, u * 10, (1 - u) * 10)
  const retreat = keys(dodge, [
    [0, 0],
    [0.2, 0.073],
    [0.53, -1.67],
    [0.92, -1.76],
    [1.9, 0],
  ])
  const tuck = keys(dodge, [
    [0, 0],
    [0.17, 0.35],
    [0.37, 1],
    [0.66, 0.32],
    [0.96, 0],
  ])
  const prep = keys(swing, [
    [0, 0],
    [0.32, 1],
    [0.55, 0],
  ])
  const strike = keys(swing, [
    [0.3, 0],
    [0.57, 1],
    [0.73, 0.94],
    [1.24, 0],
  ])
  const act = ramp(swing, 0, 0.27) * (1 - ramp(swing, 0.74, 1.24))
  const weight = keys(swing, [
    [0, 0],
    [0.31, -0.125],
    [0.555, 0.295],
    [0.7, 0.27],
    [1.24, 0],
  ])
  const yaw = 0.89 * (1 - ramp(t, 0, 0.42) + ramp(t, 4.22, 4.79))
  const facing = walk ? angle + yaw : 0.89
  root.position.set(
    -2 + 2 * cos(angle) + retreat * sin(0.89),
    0,
    2 * sin(angle) + retreat * cos(0.89),
  )
  root.rotation.y = facing
  const breath = sin(t * PI * 2),
    phase = angle * 6,
    returning = ramp(dodge, 0.92, 1.12) * (1 - ramp(dodge, 1.7, 1.9))
  const gait = speed + returning,
    cycle = phase + tau * ramp(dodge, 0.92, 1.9)
  const height =
    0.755 +
    0.015 * breath +
    0.043 * gait * sin(2 * cycle - 0.9) -
    0.11 * prep -
    0.117 * strike -
    0.222 * tuck
  hip.position.set(0.04 * sin(cycle) * gait, height, weight)
  body.rotation.set(
    0.18 * gait + 0.42 * tuck + 0.19 * strike,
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
  head.rotation.set(
    -0.104 - body.rotation.x * 0.55 + 0.032 * breath,
    0.11 * sin(t * 2.5) - body.rotation.y * 0.73,
    -0.042 * sin(t * 2.2),
  )
  for (let eye of eyes)
    eye.scale.y = 1 - 0.97 * Math.pow(Math.max(0, cos(t * 2.51 - 2.45)), 180)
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
    const f = (cycle / tau + (s === 1 ? 0.5 : 0)) % 1
    // Foot is stationary in world space in the support half of a step.
    const z = f < 0.5 ? 0.5 - 2 * f : smooth(2 * f - 1) - 0.5
    const lift = f < 0.5 ? 0 : sin(PI * (2 * f - 1)) ** 2
    let footZ = z * 1.0472 * gait + s * (0.082 + 0.147 * strike + 0.179 * tuck)
    let footY = 0.228 * lift * gait + 0.11 * tuck
    const x =
      s * (0.165 + 0.106 * tuck) +
      speed * (2 - s * 0.165) * (cos((z * PI) / 6) - 1)
    footZ += speed * ((2 - s * 0.165) * sin((z * PI) / 6) - z * 1.0472)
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
      -0.25 + s * gait * 0.71 * cos(cycle) + 0.53 * tuck,
      0,
      s * 0.28,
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
  const dir = new V(
    sin(az) * cos(el),
    sin(el),
    cos(az) * cos(el),
  ).applyAxisAngle(up, facing)
  const q = blade.parent.getWorldQuaternion(new T.Quaternion()).invert()
  blade.quaternion.setFromUnitVectors(up, dir.applyQuaternion(q))
  const range = [1, 1.22, 1.86, 1.24][job]
  const contact = [0.457, 0.499, 0.671, 0.448][job]
  if (job === 2) {
    const from = blade.localToWorld(new V(0, 1.167, 0))
    bolt.position
      .copy(from)
      .lerp(
        new V(1.27 * range, 1.04, 1.03 * range),
        ramp(swing, 0.423, contact),
      )
    bolt.scale.setScalar(0.144 * ramp(swing, 0.19, 0.408))
  }
  bolt.visible = job === 2 && swing > 0.19 && swing < contact
  const hitTime = swing - contact + 0.457
  flash.visible = hitTime > 0.457 && hitTime < 0.64
  flash.position.set(1.13 * range, job === 1 ? 0.8 : 1.08, 1.03 * range)
  flash.scale.setScalar(0.28 + 0.64 * ramp(hitTime, 0.45, 0.63))
  flash.children.forEach(
    (o) => (o.scale.x = 0.22 * (1 - ramp(hitTime, 0.5, 0.64))),
  )
  const reaction = keys(hitTime, [
    [0.457, 0],
    [0.56, 1],
    [0.96, 0],
  ])
  foe.root.position.set(
    1.27 * range + 0.46 * reaction,
    0,
    1.03 * range + 0.4 * reaction,
  )
  foe.root.rotation.y = atan2(
    root.position.x - foe.root.position.x,
    root.position.z - foe.root.position.z,
  )
  foe.p.position.y = 0.88 + 0.079 * sin(t * 4) + reaction * 0.247
  foe.p.rotation.set(-reaction * 0.6, 0, 0.07 * sin(4 * t))
  for (let [i, m] of motes.entries()) {
    m.position.set(
      7 * sin(76 * i) + 0.5 * sin(i + t),
      (((i * 4.235 + 8 - t * 0.6) % 8) + 8) % 8,
      5 * cos(i * 31) + sin(i + t * 0.72),
    )
    m.rotation.set(t + i, i, t * 2)
    m.scale.set(1, 0.28, 1.6)
  }
  const look = new V(
    root.position.x * 0.65 + 0.26,
    0.72,
    root.position.z * 0.65,
  )
  look.lerp(root.position.clone().add(new V(0, 1.06, 0)), focus)
  const dist =
    T.MathUtils.lerp(10.7, 5.6, focus) * Math.max(1, 1.32 / camera.aspect)
  const elev = T.MathUtils.lerp(0.693, 0.25, focus),
    azimuth = T.MathUtils.lerp(-0.15, 0.29, focus)
  camera.position
    .copy(look)
    .addScaledVector(
      new V(sin(azimuth) * cos(elev), sin(elev), cos(azimuth) * cos(elev)),
      dist,
    )
  camera.lookAt(look)
  renderer.render(scene, camera)
}
const el = (id) => document.getElementById(id)
function choose(i) {
  clip = i
  time = 0
  Array.from(el('actions').children).forEach((b, j) =>
    b.setAttribute('aria-pressed', i === j),
  )
}
clips.forEach((name, i) => {
  let b = document.createElement('button')
  b.textContent = name
  b.onclick = () => choose(i)
  el('actions').append(b)
})
choose(0)
races.forEach((name, i) => el('race').add(new Option(name, i)))
jobs.forEach((name, i) => el('job').add(new Option(name, i)))
el('race').onchange = el('job').onchange = () =>
  equip(+el('race').value, +el('job').value)
el('roll').onclick = roll
roll()
themes.forEach(([n], i) =>
  el('place').add(new Option('0' + (i + 1) + '　' + n, i)),
)
function change(i) {
  zone = (i + 8) % 8
  el('place').value = zone
  environment(zone)
}
el('prev').onclick = () => change(zone - 1)
el('next').onclick = () => change(zone + 1)
el('place').onchange = (e) => change(+e.target.value)
el('view').onclick = () => {
  close = !close
  el('view').textContent = close ? '斜上視角' : '角色近景'
}
el('slow').onclick = () => {
  slow = !slow
  el('slow').setAttribute('aria-pressed', slow)
}
el('pause').onclick = () => {
  playing = !playing
  el('pause').textContent = playing ? 'Ⅱ' : '▶'
}
let last = performance.now()
function frame(now) {
  let dt = Math.min(0.1, (now - last) / 1000)
  last = now
  if (playing) time = (time + dt * (slow ? 0.5 : 1)) % lengths[clip]
  focus = T.MathUtils.damp(focus, +close, 6, dt)
  pose(time)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
