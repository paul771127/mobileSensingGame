// Scrubbable comparison, using the same poses and contact effects as combat.
import { T, buildHero, poseHero, disposeHero } from '../kit.js'
import { stylePose, styleFx } from './style-art.js'
import { disposeFx } from './maple-fx.js'
import { JOB } from './sim.js'
import { PATHS } from './paths.js'
const el = (id) => document.getElementById(id)
const canvas = el('moves'),
  context = canvas.getContext('webgl2', { alpha: true, antialias: true })
if (context) start()
function start() {
  const renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true })
  renderer.setSize(1554, 450, false)
  const scene = new T.Scene(),
    cam = new T.OrthographicCamera(-8.64, 8.64, 2.5, -2.5, 0.1, 60)
  cam.position.set(0, 9, 12)
  cam.lookAt(0, 0.54, 0)
  const sun = new T.DirectionalLight(0xffedcc, 2.6)
  sun.position.set(-4, 8, 4)
  scene.add(sun, new T.HemisphereLight(0xfff7ea, 0xffc3ba, 1.85))
  let views = [],
    deep = false,
    job,
    playing = !matchMedia('(prefers-reduced-motion: reduce)').matches,
    time = 0,
    last = 0
  function rebuild() {
    for (const v of views) {
      disposeHero(v.hero)
      disposeFx(v.art.g)
    }
    job = Number(el('job').value)
    el('names').replaceChildren()
    views = PATHS[job].map(([name], path) => {
      const label = document.createElement('span')
      label.textContent = name + (deep ? ' ✦' : '')
      el('names').append(label)
      const hero = buildHero(scene, 0, job),
        x = (path - 1) * 5.76,
        yaw = 0.49
      hero.root.position.x = x
      hero.root.rotation.y = yaw
      hero.root.scale.setScalar(0.86)
      const art = styleFx(scene, { job, path, deep, x, z: 0, yaw })
      return { hero, art, p: { job, currentPath: path, build: { path, refined: deep ? [path] : [] } } }
    })
    time = JOB[job].contact + 0.12
    draw()
  }
  function draw() {
    el('frame').value = time * 1000
    for (const { hero, art, p } of views) {
      poseHero(hero, { t: time, swing: time })
      stylePose(hero, p, time)
      const u = ((time - JOB[job].contact) * JOB[job].scale) / art.duration
      art.g.visible = u >= 0 && u < 1
      if (art.g.visible) art.tick(u)
    }
    renderer.render(scene, cam)
  }
  function toggle(v) {
    playing = v
    el('pause').textContent = v ? '暫停' : '播放'
  }
  el('job').addEventListener('change', rebuild)
  el('evolve').onclick = () => {
    deep = !deep
    el('evolve').setAttribute('aria-pressed', String(deep))
    const prev = time
    rebuild()
    time = prev
    draw()
  }
  el('pause').onclick = () => toggle(!playing)
  el('frame').oninput = () => {
    toggle(false)
    time = Number(el('frame').value) / 1000
    draw()
  }
  el('stage').hidden = el('controls').hidden = false
  toggle(playing)
  rebuild()
  renderer.setAnimationLoop((now) => {
    if (playing && el('stage').getBoundingClientRect().bottom > 0) {
      time = (time + Math.min(80, now - last) / 1500 / JOB[job].scale) % 1.3
      draw()
    }
    last = now
  })
}
