import * as T from 'three'
import {
  V,
  group,
  mesh,
  ball,
  gold,
  races,
  poseHero,
  swingScale,
  swingContact,
  secondCut,
  returnCut,
  traits,
  accents,
  jobs,
  techniques,
  themes,
  buildHero,
  spirit,
  disposeHero,
  sparkBurst,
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
  el('trait').textContent = traits[race] + '　·　' + techniques[job]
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
// 畫廊的預演特效，局部 +Z 為出招方向。
const fx = group(scene)
const arcs = Array.from({ length: 3 }, (_, i) => {
  const material = new T.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  })
  const o = mesh(fx, new T.RingGeometry(0.94, 1, 64, 1, 0, tau), material)
  o.castShadow = o.receiveShadow = false
  o.rotation.x = -PI / 2
  return o
})
function showArt(job, u, root) {
  fx.position.copy(root.position)
  fx.rotation.y = root.rotation.y
  arcs.forEach((o, i) => {
    o.visible = false
    if (job < 4 || job === 8 || job === 11) return
    const bell = job === 5 || job === 10,
      dual = job === 4,
      fan = job === 7
    if (dual && i === 2) return
    const dt =
      u - (dual && i ? secondCut : swingContact[job]) - (dual ? 0 : i * 0.056)
    const age =
      (dt + (dual ? 0.099 : fan ? 0.128 : 0)) /
      (bell ? 0.439 : fan ? 0.377 : 0.216)
    if (age <= 0 || age >= 1) return
    o.visible = true
    o.material.color.set(dual && i ? 0x8af6ff : accents[job])
    o.material.opacity = 0.87 * sin(PI * age)
    o.position.set(
      0,
      bell ? 0.08 + i * 0.13 : 1.04,
      dual
        ? 0.37
        : job === 10
          ? 2.62
          : bell
            ? 0
            : fan
              ? age * 2
              : 0.93 + 0.58 * age,
    )
    o.rotation.set(job === 6 || job === 9 ? 0 : PI / 2, 0, 0)
    const size = bell
      ? 0.36 + age * 3.5
      : dual
        ? 1.22 + 0.46 * age
        : fan
          ? 0.51 + age * 1.48
          : 0.15 + 0.43 * age
    o.scale.set(size, size, 1)
    const count = o.geometry.index.count
    const length = dual ? 0.248 : fan ? 0.28 : 1
    const start = dual ? 0.07 + 0.129 * (i ? age : 1 - age) : fan ? 0.11 : 0
    o.geometry.setDrawRange(
      6 * Math.round((count * start) / 6),
      6 * Math.round((count * length) / 6),
    )
  })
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

function pose(t) {
  const { root, blade } = hero
  const { job } = hero
  const walk = clip === 0 || clip === 2
  const attackTime = clip === 0 ? t - 5.05 : clip === 3 ? t - 0.42 : -1
  const swing = attackTime / swingScale[job]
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
  poseHero(hero, { t, gait, cycle, swing, dodge })
  const range = [
    1, 1.22, 1.86, 1.24, 0.93, 1.26, 0.79, 1.42, 1.94, 0.83, 1.61, 1.48,
  ][job]
  const contact =
    job === 4 && swing > 0.55
      ? secondCut
      : job === 11 && swing > 0.78
        ? returnCut
        : swingContact[job]
  showArt(job, swing, root)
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
  foe.root.scale.setScalar(1 - ramp(focus, 0.31, 0.81))
  foe.root.visible = focus < 0.81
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
  look.lerp(root.position.clone().add(new V(0, 1.39, 0)), focus)
  const dist =
    T.MathUtils.lerp(10.7, 6.95, focus) * Math.max(1, 1.32 / camera.aspect)
  const elev = T.MathUtils.lerp(0.693, 0.25, focus),
    azimuth = T.MathUtils.lerp(-0.15, 0.6, focus)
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
