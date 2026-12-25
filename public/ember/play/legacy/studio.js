import { T, buildHero, disposeHero, poseHero } from '../../kit.js'
import { dress } from '../heritage.js'
import { RACES } from '../sim.js'
import { scores, timing } from './score.js'
import { effect } from './effects.js'
import { motion } from './motion.js'
import { cue, prepare } from './sound.js'
const jobs = await (await fetch('../altar.json')).json()
const el = (id) => document.getElementById(id),
  canvas = el('scene')
const params = new URLSearchParams(location.search)
function param(key, min, max) {
  const n = Number(params.get(key))
  return Number.isInteger(n) && n >= min && n <= max ? n : min
}
const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6))
const scene = new T.Scene(),
  cam = new T.OrthographicCamera(-4, 4, 3, -3, 0.1, 50)
const light = new T.DirectionalLight(0xffebc8, 2.15)
light.position.set(4, 7, 3)
scene.add(light, new T.HemisphereLight(0xfff7ef, 0xffe2db, 1.85))
function floor(geom, c, alpha, z = 0) {
  const m = new T.Mesh(
    geom,
    new T.MeshBasicMaterial({ color: c, transparent: true, opacity: alpha, depthWrite: false }),
  )
  m.rotation.x = -Math.PI / 2
  m.position.set(0, -0.01, z)
  scene.add(m)
}
floor(new T.CircleGeometry(3.45, 96), 0x375750, 0.45, 0.65)
for (const r of [1, 2, 3.32, 3.44]) floor(new T.RingGeometry(r - 0.015, r, 96), 0xe3cb95, 0.27, 0.65)
for (let j = 0; j < 36; j++)
  floor(
    new T.RingGeometry(j % 3 ? 3.22 : 3.08, 3.3, 2, 1, (j * Math.PI) / 18, 0.013),
    0xffdf9b,
    0.46,
    0.65,
  )
floor(new T.CircleGeometry(0.42, 32), 0x000000, 0.3)
let id = param('id', 0, 119),
  race = param('race', 0, 7),
  level = param('lv', 1, 5),
  time = 0,
  playing = !matchMedia('(prefers-reduced-motion: reduce)').matches,
  slow = false,
  angle = 0.48,
  hero,
  sway,
  fx,
  ctx,
  stop,
  enabled = false
const spec = () => scores[id],
  duration = () => timing(spec()).end + 0.48
function resize() {
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  const d = Math.max(2.47, (3.19 * h) / w)
  renderer.setSize(w, h, false)
  Object.assign(cam, { left: (-d * w) / h, right: (d * w) / h, top: d, bottom: -d })
  cam.updateProjectionMatrix()
  if (hero) draw()
}
new ResizeObserver(resize).observe(canvas)
resize()
function buttons(id, items, current, fun) {
  el(id).replaceChildren(
    ...items.map((item, i) => {
      const b = document.createElement('button')
      b.innerHTML = item
      b.setAttribute('aria-pressed', String(i === current))
      b.onclick = () => fun(i)
      return b
    }),
  )
}
function draw() {
  const s = spec(),
    { hit, release, end } = timing(s)
  hero.root.position.set(0, 0, 0)
  hero.root.rotation.set(0, 0, 0)
  poseHero(hero, { t: time })
  motion(hero, s, time)
  sway(time, 0)
  hero.root.position.y *= 0.59
  fx.draw(time)
  cam.position.set(7 * Math.sin(angle), 6.55, 7 * Math.cos(angle) + 0.65)
  cam.lookAt(0, 0.71, 0.65)
  renderer.render(scene, cam)
  el('timeline').value = (1000 * time) / duration()
  const phase = time < hit ? '起手' : time < release ? '蓄勢' : time < end ? '釋放' : '收勢'
  el('phase').textContent =
    phase +
    '　' +
    time.toFixed(2) +
    ' s　／　接觸 ' +
    hit.toFixed(2) +
    ' s' +
    (release > hit ? '　延遲效果 ' + release.toFixed(2) + ' s' : '')
  el('pause').textContent = playing ? '暫停' : '播放'
}
function replay() {
  time = 0
  playing = true
  stop?.()
  if (enabled) stop = cue(ctx, ctx.destination, spec(), level, spec().hit * (slow ? 2 : 1))
  draw()
}
function icon(i) {
  return 'legacy/icons/' + String(i).padStart(3, '0') + '.svg'
}
function build(keep = false) {
  const s = spec(),
    job = jobs[s.job],
    skill = job.skills[s.index]
  if (skill.name !== s.name) throw Error('技能順序不符 ' + s.name)
  if (!hero || hero.job !== s.job || hero.race !== race) {
    if (hero) disposeHero(hero)
    hero = buildHero(scene, race, s.job)
    hero.race = race
    hero.root.scale.setScalar(0.59)
    sway = dress(hero)
  }
  fx?.dispose()
  fx = effect(scene, s, level)
  el('crest').src = icon(id)
  el('tag').textContent = job.job + ' · ' + skill.path + ' · ' + skill.kind + ' · Lv.' + level
  el('skill').textContent = s.name
  el('job').textContent = job.job
  el('number').textContent = String(id + 1).padStart(3, '0') + ' / 120'
  const [description, cost] = skill.levels[level - 1].split('!')
  el('desc').textContent = description
  if (cost) {
    const note = document.createElement('em')
    note.textContent = ' 代價　' + cost
    el('desc').append(note)
  }
  el('hint').textContent =
    (skill.kind === '被動' ? '共鳴手勢' : '施放手勢') +
    '　' +
    skill.move +
    '　｜　基礎冷卻 ' +
    skill.cd +
    ' 秒'
  buttons(
    'jobs',
    jobs.map((j) => j.job),
    s.job,
    (i) => {
      id = i * 10
      build()
    },
  )
  buttons(
    'skills',
    job.skills.map((v, i) => '<img alt="" src="' + icon(s.job * 10 + i) + '">' + v.name),
    s.index,
    (i) => {
      id = s.job * 10 + i
      build()
    },
  )
  buttons(
    'levels',
    [1, 2, 3, 4, 5].map((n) => 'Lv.' + n),
    level - 1,
    (i) => {
      level = i + 1
      build(true)
    },
  )
  history.replaceState(null, '', '?id=' + id + '&lv=' + level + '&race=' + race)
  if (enabled) prepare(ctx, s.job)
  if (!keep) {
    time = s.hit + 0.27
    if (playing) replay()
  }
  draw()
}
el('race').innerHTML = RACES.map((r) => '<option>' + r + '</option>').join('')
el('race').selectedIndex = race
el('race').onchange = () => {
  race = el('race').selectedIndex
  build(true)
}
el('speed').onclick = () => {
  slow = !slow
  el('speed').textContent = slow ? '原速' : '慢放'
  replay()
}
el('pause').onclick = () => {
  playing = !playing
  stop?.()
  if (playing && enabled && time < spec().hit)
    stop = cue(ctx, ctx.destination, spec(), level, (spec().hit - time) * (slow ? 2 : 1))
  draw()
}
el('replay').onclick = replay
el('timeline').oninput = (e) => {
  playing = false
  stop?.()
  time = (e.target.value / 1000) * duration()
  draw()
}
el('sound').onclick = async () => {
  if (enabled) {
    enabled = false
    stop?.()
    el('sound').textContent = '開啟音效'
    return
  }
  ctx ??= new AudioContext()
  await ctx.resume()
  if (!(await prepare(ctx, spec().job))) {
    el('sound').textContent = '載入失敗，重試'
    return
  }
  enabled = true
  el('sound').textContent = '靜音'
  replay()
}
canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId)
canvas.onpointermove = (e) => {
  if (canvas.hasPointerCapture(e.pointerId)) {
    angle -= e.movementX * 0.012
    draw()
  }
}
let last = performance.now()
function frame(now) {
  if (playing) {
    time += Math.min(0.08, (now - last) / 1000) * (slow ? 0.5 : 1)
    if (time > duration()) replay()
    else draw()
  }
  last = now
  requestAnimationFrame(frame)
}
build()
requestAnimationFrame(frame)
