import { rankArt } from './rank-art.js'
import { arcEffect, disposeFx, projectile } from './maple-fx.js'
// Isolated viewer. Same rig and seconds as play.js, no writes to the live simulation.
import { T, V, lightRig } from '../kit.js'
import { REALM1, ENEMY } from './sim.js'
import { court } from './maple-court.js'
import { makeFoe, drawFoe, disposeFoe } from './maple-cast.js'
const el = (id) => document.getElementById(id),
  scene = new T.Scene(),
  camera = new T.PerspectiveCamera(34, 1, 0.1, 85)
const renderer = new T.WebGLRenderer({ antialias: true })
renderer.shadowMap.enabled = true
renderer.shadowMap.type = T.PCFSoftShadowMap
document.body.prepend(renderer.domElement)
const { sun } = lightRig(scene)
function resize() {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setPixelRatio(Math.min(1.5, devicePixelRatio))
  renderer.setSize(innerWidth, innerHeight)
}
resize()
addEventListener('resize', resize)
const clips = {
  enter: [
    '現身',
    [
      ['spawn', 0.9],
      ['chase', 0.54],
    ],
  ],
  bite: [
    '啃咬',
    [
      ['windup', 0.35],
      ['lunge', 0.2],
      ['recover', 0.65],
    ],
  ],
  charge: [
    '衝撞與暈眩',
    [
      ['aim', 0.75],
      ['charge', 0.42],
      ['dazed', 1.6],
    ],
  ],
  cast: [
    '聚火吐彈',
    [
      ['cast', 0.8],
      ['recover', 0.65],
    ],
  ],
  guard: [
    '護法二連斬',
    [
      ['fan', 0.9],
      ['fan', 0.65],
      ['wait', 1],
    ],
  ],
  fan: [
    '劍聖三連斬',
    [
      ['fan', 0.8],
      ['fan', 0.55],
      ['fan', 0.45],
      ['wait', 1.1],
    ],
  ],
  dash: [
    '踏楓突進',
    [
      ['dash', 0.7 + 8 / 14],
      ['wait', 0.7],
    ],
  ],
  roar: [
    '半血咆哮',
    [
      ['roar', 1.1],
      ['wait', 0.5],
    ],
  ],
  rain: [
    '落楓亂舞',
    [
      ['rain', 2.4],
      ['wait', 0.6],
    ],
  ],
  hurt: ['受擊', [['hurt', 0.5]]],
  end: ['退場', [['dead', 1.28]]],
}
const takes = {
  saint: ['fan', 'dash', 'roar', 'rain'],
  guard: ['guard'],
  imp: ['bite'],
  lamp: ['cast'],
  charger: ['charge', 'bite'],
}
const fireball = projectile(scene, { kind: 'ember' })
let slash
let env,
  v,
  type,
  track,
  duration,
  now = 0,
  paused = false,
  slow = false,
  wide = false,
  index = -1,
  prior = 0
function selectTrack() {
  const key = el('clip').value,
    seq = key === 'all' ? ['enter', ...takes[type], 'hurt', 'end'] : [key]
  track = []
  duration = 0
  for (const k of seq) {
    let yaw = 0
    for (const [state, len] of clips[k][1]) {
      if (state === 'fan' && len < 0.8) yaw += Math.PI
      track.push({ state, len, start: duration, yaw, k })
      duration += len
    }
  }
  el('seek').max = duration
  reset()
}
function reset() {
  if (slash) {
    disposeFx(slash.g)
    slash = null
  }
  if (v) disposeFoe(v)
  v = makeFoe(scene, { id: 1, type, x: 0, z: 0, yaw: 0 }, ENEMY[type])
  v.rank = rankArt(v, ENEMY[type], type)
  now = 0
  prior = 0
  index = -1
}
function selectType() {
  type = el('type').value
  el('clip').replaceChildren(new Option('連續演出', 'all'))
  for (const k of ['enter', ...takes[type], 'hurt', 'end']) el('clip').add(new Option(clips[k][0], k))
  selectTrack()
}
function level() {
  const i = +el('level').value
  env?.dispose()
  env = court(scene, i)
  scene.background = new T.Color(env.sky)
  scene.fog = new T.FogExp2(env.sky, 0.022)
  sun.color.set(env.sunColor)
  el('type').value = REALM1.stages[i].waves[0][0][0]
  selectType()
}
function sample(time) {
  const j = Math.max(
    0,
    track.findLastIndex((a) => a.start <= time),
  )
  const a = track[j],
    local = time - a.start,
    dt = Math.max(0, time - prior)
  const e = { id: 1, x: 0, z: 0, type, state: a.state, dur: a.len, t: local, yaw: a.yaw }
  if (a.k === 'dash') {
    e.z = -4 + Math.min(8, Math.max(0, (local - 0.7) * 14))
    if (a.state === 'wait') e.z = 4
    else {
      e.dur = 0.7
      e.go = local >= 0.7
    }
  }
  if (a.k === 'charge') e.z = a.state === 'aim' ? -2 : a.state === 'charge' ? local * 9.5 - 2 : 1.99
  if (a.k === 'bite') e.z = a.state === 'windup' ? -0.65 : a.state === 'lunge' ? local * 6.5 - 0.65 : 0.65
  if (index !== j) {
    if (track[index]?.state === 'fan') {
      v.after = 0.35
      if (slash) disposeFx(slash.g)
      const boss = type === 'saint'
      slash = arcEffect(scene, {
        x: 0,
        z: 0,
        yaw: track[index].yaw,
        arc: boss ? 2.1 : 1.9,
        r: boss ? 3.4 : 3,
      })
    }
    if (a.state === 'hurt') v.react = 1
    if (track[index]?.k !== a.k) {
      v.x = e.x
      v.z = e.z
    }
    index = j
  }
  fireball.visible = a.k === 'cast' && a.state === 'recover'
  if (fireball.visible) fireball.position.set(0, 1, 0.5 + local * 6)
  if (slash) {
    slash.t += dt
    for (const m of slash.g.children) m.material.opacity = Math.max(0, 1 - slash.t / 0.236)
    if (slash.t > 0.236) {
      disposeFx(slash.g)
      slash = null
    }
  }
  drawFoe(v, e, dt, time)
  v.rank?.(e,time,dt)
  prior = time
}
function render(t) {
  if (t < prior) reset()
  while (t - prior > 1 / 60) sample(prior + 1 / 60)
  sample(t)
  const size = { saint: 8.67, guard: 8.07, imp: 4.28, lamp: 5.62, charger: 5.26 }[type]
  const look = new V(0, wide ? 0.55 : size * 0.153, wide ? -0.41 : v.z)
  for (const f of env.faders) {
    const hidden = !wide && f.gate && v.z < -3
    for (const m of f.mats) {
      m.opacity = hidden ? 0.17 : 1
      m.depthWrite = !hidden
    }
  }
  camera.position
    .copy(look)
    .addScaledVector(
      wide ? new V(-0.13, 0.64, 0.76) : new V(0.31, 0.256, 0.915),
      (wide ? 17 * Math.SQRT2 : size) * Math.max(1, 1.29 / camera.aspect),
    )
  camera.lookAt(look)
  renderer.render(scene, camera)
  el('status').textContent = clips[track[index].k][0] + ' ・ ' + t.toFixed(2) + ' s'
  el('seek').value = t
}
REALM1.stages.forEach((s, i) => el('level').add(new Option((i + 1 + (s.boss ? '・首領' : s.elite ? '・菁英' : '')) + '　' + s.name, i)))
for (const k of Object.keys(takes)) el('type').add(new Option(ENEMY[k].name, k))
el('level').value = REALM1.stages.length - 1
level()
el('level').onchange = level
el('type').onchange = selectType
el('clip').onchange = selectTrack
function pause(on) {
  paused = on
  el('play').textContent = paused ? '播放' : '暫停'
}
el('play').onclick = () => pause(!paused)
el('speed').onclick = () => {
  slow = !slow
  el('speed').setAttribute('aria-pressed', slow)
}
el('camera').onclick = () => {
  wide = !wide
  el('camera').textContent = wide ? '角色近景' : '場地全景'
}
el('seek').oninput = () => {
  pause(true)
  const t = +el('seek').value
  if (t < prior) reset()
  now = t
}
let last = performance.now()
function frame(ts) {
  if (!paused) now = (now + Math.min(0.1, (ts - last) / 1000) * (slow ? 0.5 : 1)) % duration
  last = ts
  if (now < prior) {
    const target = now
    reset()
    now = target
  }
  render(now)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
