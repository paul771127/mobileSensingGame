import * as T from 'three'
import {
  V,
  group,
  mesh,
  ball,
  gold,
  races,
  jobs,
  techniques,
  themes,
  buildHero,
  spirit,
  disposeHero,
  sparkBurst,
  smooth,
  ramp,
  keys,
  environment as buildEnvironment,
} from './kit.js'
const { PI, sin, cos, atan2 } = Math,
  tau = 2 * PI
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
// 建模、場景與姿勢取樣工具已移到 kit.js，與 /ember/play 共用。
let world,
  zone = 0
function environment(id) {
  if (world) {
    world.traverse((o) => o.geometry?.dispose())
    scene.remove(world)
  }
  const env = buildEnvironment(scene, id)
  world = env.world
  scene.background = new T.Color(env.sky)
  scene.fog = new T.FogExp2(env.sky, 0.028)
  sun.color.set(env.sunColor)
}
let hero
const foe = spirit(scene)
const bolt = ball(
  scene,
  new T.MeshBasicMaterial({ color: 0x84ffff }),
  0,
  0,
  0,
  0.14,
)
function equip(race, job) {
  if (hero) disposeHero(hero)
  hero = buildHero(scene, race, job)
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
const flash = sparkBurst(scene)
const motes = Array.from({ length: 48 }, () =>
  mesh(scene, new T.OctahedronGeometry(0.043), gold),
)
environment(0)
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
