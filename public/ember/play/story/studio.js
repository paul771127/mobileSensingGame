import { duration } from './dialogue.js'
import { caption, cameraFor } from './conversation.js'
import * as T from 'three'
import { stage } from './stage.js'
import { scenes } from './script.js'
import { REALMS } from '../sim.js'
import { ritual } from './ritual.js'
import { SKILLS } from '../legacy/skills.js'
import { score } from './sound.js'
const $ = (s) => document.querySelector(s),
  select = $('select')
const renderer = new T.WebGLRenderer({ canvas: $('canvas'), antialias: true })
const camera = new T.PerspectiveCamera(34, 1, 0.1, 100),
  scene = new T.Scene()
scene.add(new T.HemisphereLight(0xffefda, 0x917cb4, 1.67))
function spot(color, x, y, z, power) {
  const l = new T.DirectionalLight(color, power)
  l.position.set(x, y, z)
  scene.add(l)
}
spot(0xffdda1, 3, 6, 4, 2.1)
spot(0xb6cfff, -1, 3, -4, 3.2)
function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6))
  renderer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
resize()
addEventListener('resize', resize)
let view,
  index,
  age,
  auto = false,
  sound = false,
  music,
  track
scenes.forEach(({ title, realm, id }, i) =>
  select.add(
    new Option(
      i + 1 + ' · ' + (i >= 46 ? '結局 ⚠ ' : i < 3 ? '序章 ' : REALMS[realm].name + ' ') + title,
      id,
    ),
  ),
)
function play(i) {
  index = (i + scenes.length) % scenes.length
  const shot = scenes[index]
  select.selectedIndex = index
  caption(shot, 0, $('span'), $('p'))
  view?.dispose()
  view = stage(scene, shot)
  age = 0
  if (sound) {
    if (track !== shot.track) {
      music?.close()
      track = shot.track
      music = score(track)
    }
    music.cue(shot.cue)
  }
}
select.onchange = () => play(select.selectedIndex)
$('#prev').onclick = () => play(index - 1)
$('#next').onclick = () => play(index + 1)
$('#replay').onclick = () => play(index)
$('#auto').onclick = () => {
  $('#auto').textContent = (auto = !auto) ? '停止連播' : '連播'
}
$('#music').onclick = () => {
  sound = !sound
  $('#music').textContent = sound ? '關閉聲音' : '開啟聲音'
  if (sound) play(index)
  else {
    music?.close()
    track = null
  }
}
function demo(ids, up = false) {
  music?.close()
  track = null
  const modal = ritual(
    ids.map((id) => ({ id, tier: SKILLS[id].tier, isNew: !up, level: up ? 5 : 1, sand: 0 })),
    up ? { 8: 50 } : {},
  )
  modal.addEventListener('close', () => play(index))
}
$('#one').onclick = () => demo([2])
$('#ten').onclick = () => demo([1, 0, 3, 2, 6, 9, 5, 7, 4, 8])
$('#refine').onclick = () => demo([8], true)
play(
  Math.max(
    0,
    scenes.findIndex((s) => s.id === location.hash.slice(1)),
  ),
)
let last = performance.now()
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  if (document.querySelector('.ritual[open]')) return
  age += dt
  if (age >= duration(scenes[index].id) && auto) {
    // The altar, retry and alternate endings are separate scenes, not consecutive events.
    const id = scenes[index].id
    if (id === 'wake') play(scenes.findIndex((s) => s.id === '1-enter'))
    else if (id.includes('-') && id !== '8-clear') play(index + 1)
    else {
      auto = false
      $('#auto').textContent = '連播'
    }
  }
  view.frame(age, dt)
  caption(scenes[index], age, $('span'), $('p'))
  cameraFor(camera, scenes[index], age)
  renderer.render(scene, camera)
})
