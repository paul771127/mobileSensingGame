import { rankArt } from './rank-art.js'
import { T, lightRig, themes } from '../kit.js'
import { realmCourt, atlas, stageTitle } from './realms.js'
import { makeCore, drawCore } from './battle-fx.js'
import { actor, poseActor, releaseActor } from './realm-cast.js'
import { sigil } from './realm-fx.js'
import { trackFor } from './audio/director.js'
const $ = (id) => document.getElementById(id)
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(36, 1, 0.1, 92)
const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6))
renderer.shadowMap.enabled = true
renderer.shadowMap.type = T.PCFSoftShadowMap
document.body.prepend(renderer.domElement)
const { sun, rim } = lightRig(scene)
Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13 })
sun.shadow.camera.updateProjectionMatrix()
function resize() {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth, innerHeight)
}
onresize = resize
resize()
const audio = document.querySelector('audio')
let env,
  fx = [],
  cast = [],
  r,
  k,
  t = 0,
  wide = false,
  slow = false,
  pause = false,
  listen = false,
  view = 0
const query = new URLSearchParams(location.search)
for (let i = 1; i < 8; i++)
  $('realm').add(new Option('第' + '一二三四五六七八'[i] + '境　' + themes[i][0], i))
function music() {
  const song = trackFor(r, k === 7)
  if (audio.dataset.song !== song) {
    audio.dataset.song = song
    audio.src = 'audio/' + song + '.mp3'
  }
  if (listen)
    audio.play().catch(() => {
      if (audio.dataset.song === song) $('listen').textContent = '重新播放'
    })
  else audio.pause()
  $('listen').textContent = listen ? 'Ⅱ 配樂' : '▶ 配樂'
}
function change(i, j) {
  r = i
  k = j
  t = 0
  $('realm').value = r
  $('stage').replaceChildren()
  for (let n = 0; n < 8; n++)
    $('stage').add(new Option((n + 1 + (n === 7 ? '・首領' : n === 3 ? '・菁英' : '')) + '　' + stageTitle(r, n), n))
  $('stage').value = k
  env?.dispose()
  fx.forEach((o) => o.dispose())
  cast.forEach(releaseActor)
  env = realmCourt(scene, r, k)
  scene.background = env.sky
  scene.fog = new T.FogExp2(env.sky, 0.024)
  sun.color.set(env.sunColor)
  rim.color.set(atlas[r][9])
  const [id, name, enemy, , skill] = atlas[r],
    boss = k === 7
  const type = boss
    ? id
    : r === 1
      ? [enemy, enemy, 'sprout', 'tenguGuard', enemy, enemy, 'sprout'][k]
      : r === 2 && k === 3
        ? 'tideGuard'
        : enemy
  const roster = boss
    ? r === 6
      ? [id, id, id]
      : [id]
    : k === 0 || k === 3
      ? [type]
      : [type, enemy, r === 1 && k > 1 ? 'sprout' : enemy]
  if (boss && r === 5) roster.push('core', 'core')
  cast = roster.map((type, n) => {
    const e = {
      id: n + 1,
      type,
      x: n === 0 ? 0 : n === 1 ? -3.3 : 3.3,
      z: n === 0 ? -1 : 0.21,
      yaw: n === 0 ? 0 : n === 1 ? 0.47 : -0.47,
    }
    if (type === 'core') return makeCore(scene, e, { scale: 0.8 })
    const v = actor(scene, e, {
      elite: k === 3,
      shade: boss && n > 0,
      scale: boss ? 1.85 : k === 3 ? 1.45 : 1.12,
    })
    v.rank = rankArt(v, {boss, elite:k===4}, type)
    return v
  })
  fx = (r === 7 && boss ? [7, 0, 1, 2, 3, 4, 5, 6] : [r]).map((q) => sigil(scene, q, !boss))
  $('info').innerHTML =
    '<small>美術演練　♫ ' +
    atlas[r][boss ? 11 : 10] +
    '</small>' +
    (boss ? name + '　·　' + skill : stageTitle(r, k))
  music()
}
$('realm').onchange = () => change(+$('realm').value, k)
$('stage').onchange = () => change(r, +$('stage').value)
$('prev').onclick = () => change(r === 1 ? 7 : r - 1, k)
$('next').onclick = () => change((r % 7) + 1, k)
for (const id of ['wide', 'slow', 'pause', 'listen'])
  $(id).onclick = () => {
    const active =
      id === 'wide'
        ? (wide = !wide)
        : id === 'slow'
          ? (slow = !slow)
          : id === 'pause'
            ? (pause = !pause)
            : (listen = !listen)
    $(id).setAttribute('aria-pressed', active)
    if (id === 'pause') $(id).textContent = pause ? '繼續' : '暫停'
    if (id === 'listen') music()
  }
change(Math.min(7, Math.max(1, Math.trunc(+query.get('realm') || 2) - 1)), 7)
let then = performance.now()
function render(now) {
  const dt = Math.min(0.08, (now - then) / 1000) * (slow ? 0.5 : 1) * (pause ? 0 : 1)
  then = now
  t += dt
  const cycle = t % 4.56,
    at = cycle - 0.84
  env.update(t)
  fx.forEach((o, i) => {
    o.root.visible = i === Math.floor(t / 4.56) % fx.length
    if (o.root.visible) o.update(at)
  })
  for (const [i, v] of cast.entries()) {
    const u = at - i * 0.11,
      cut = r === 1 && k === 7 && u > 0.88
    const dur = r === 1 ? 0.84 : r === 2 ? 1.75 : 1.25
    const active = u >= 0 && u < (cut ? 1.72 : dur)
    const st =
      r === 1
        ? 'cut'
        : r === 2
          ? 'surge'
          : r === 3
            ? 'fan'
            : r === 4
              ? 'spit'
              : r === 5
                ? 'cast'
                : r === 6
                  ? 'roar'
                  : 'rain'
    const e = {
      ...v.last,
      t: active ? u - (cut ? 0.88 : 0) : cycle,
      dur,
      state: active ? st : 'chase',
      warded: r === 5 && k === 7,
      p2: Math.floor(t / 4.56) % 2 === 1,
    }
    if (r === 1 && k === 7) e.yaw = active ? (cut ? -0.53 : 0.53) : 0.09
    if (r === 6 && i && k === 7) v.root.visible = at > -0.3 && at < 2.96
    if (v.core) drawCore(v, e, dt, t)
    else poseActor(v, e, dt, t)
    v.rank?.(e,t,dt)
  }
  view = T.MathUtils.damp(view, +wide, 6, 0.04)
  const dist = (11.8 + 19.3 * view) * Math.max(1, 1.24 / camera.aspect)
  const pitch = 0.312 + 0.486 * view
  const y = 1.62 - 1.44 * view,
    z = -0.32 - 1.65 * view
  camera.position.set(dist * 0.121, y + dist * Math.sin(pitch), z + dist * Math.cos(pitch))
  camera.lookAt(0, y, z)
  renderer.render(scene, camera)
  requestAnimationFrame(render)
}
requestAnimationFrame(render)
