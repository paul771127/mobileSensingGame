import assert from 'node:assert/strict'
import { T, buildHero, poseHero, heroJoints, disposeHero } from '../public/ember/kit.js'
import { EmberSim, JOB, TICK, resolve, segmentBlocked } from '../public/ember/play/sim.js'
import { learned, applyChoice, attachChoices, specialPool } from '../public/ember/play/paths.js'
import { styleFx, stylePose } from '../public/ember/play/style-art.js'
import { drawField } from '../public/ember/play/wild-art.js'
import { disposeFx } from '../public/ember/play/maple-fx.js'
import { collect, updateField } from '../public/ember/play/wild.js'

function arena(seed = 9) {
  const s = new EmberSim({ seed }),
    p = s.addPlayer('a')
  s.startJourney()
  Object.assign(p, { x: 0, z: 0, job: 0, race: 1, inv: 0 })
  s.phase = 'fight'
  s.pending = [{}]
  const prop = (type, x = 0, z = 1) => {
    const e = Object.assign(s.makeEnemy(type, x, z, 0), { state: 'idle', life: 20 })
    s.enemies.push(e)
    return e
  }
  return { s, p, prop }
}
// Sample full runs, always prioritizing new paths when available.
let incomplete = 0,
  multi = 0,
  complete = 0,
  chests = 0
for (let seed = 1; seed <= 300; seed++) {
  const { p, s } = arena(seed)
  s.spawnWave(0)
  const snap = s.snapshot()
  assert.ok(snap.field.some((o) => o.type === 'barrel'))
  if (snap.field.some((o) => o.type === 'chest')) chests++
  for (let i = 0; i < 28; i++) {
    const opts = [{}, {}, {}]
    attachChoices(p, opts, s.rand)
    const paths = opts.filter((o) => o.choice?.kind === 'path')
    if (paths.length >= 2) multi++
    applyChoice(p, opts, (paths[0] || opts.find((o) => o.choice))?.choice)
  }
  if (learned(p.build).length < 3) incomplete++
  if (p.build.refined.length === 3) complete++
}
console.log({ chests, incomplete, complete, multi })
assert.ok(chests > 15 && chests < 60 && incomplete > 10 && complete > 30 && multi > 100)
{
  const { s, p } = arena()
  for (const [kind, id] of [
    ['path', 2],
    ['path', 0],
    ['refine', 0],
    ['path', 1],
  ]) {
    const c = specialPool(p).find((c) => c.kind === kind && c.id === id)
    assert.ok(c)
    applyChoice(p, [], c)
  }
  p.input.ah = true
  for (let i = 0; i < 160; i++) s.tick()
  assert.deepEqual(
    s.events
      .filter((e) => e.k === 'style')
      .slice(0, 4)
      .map((e) => [e.path, e.deep]),
    [
      [2, false],
      [0, true],
      [1, false],
      [2, false],
    ],
  )
}
for (const [i, type] of ['life', 'power', 'ruby'].entries()) {
  const { s, p, prop } = arena()
  s.addPlayer('b')
  s.difficulty = 5
  const c = prop('chest')
  p.up.atk = 5
  p.up.crit = 3
  p.hp = 50
  s.fieldRand = () => i / 3 + 0.01
  for (let j = 1; j <= 10; j++) {
    s.hurtEnemy(c, 999, p)
    assert.equal(c.hp, 10 - j)
  }
  s.hurtEnemy(c, 99, p)
  assert.equal(p.xp, 0)
  assert.deepEqual(
    s.drops.map((o) => o.type),
    [type],
  )
  p.z = 1
  collect(s, segmentBlocked)
  assert.equal(s.drops.length, 0)
  assert.equal(p.hp, type === 'ruby' ? 80 : 50)
  assert.equal(p.maxHp, type === 'life' ? 120 : 100)
  if (type === 'power') {
    p.up.atk = p.up.crit = 0
    const enemy = prop('guard')
    enemy.hp = 200
    s.hurtEnemy(enemy, 100, p)
    assert.equal(enemy.hp, 95)
    const seat = s.seat(p)
    s.removePlayer('a')
    const q = s.addPlayer('a', '', seat)
    assert.equal(q.power, 1)
    assert.equal(q.hp, 50)
    s.startJourney()
    assert.equal(q.power, 0)
  }
}
{
  const { s, prop } = arena()
  const c = prop('chest')
  s.pending = []
  s.wave = 99
  s.hurtEnemy(c, 100, s.players.get('a'))
  for (let i = 0; i < 1199; i++) s.tick()
  assert.ok(c.hp === 9 && Math.hypot(c.x, c.z - 1) > 1)
  s.tick()
  assert.ok(!s.enemies.includes(c) && !s.drops.length)
}
{
  const { s, p, prop } = arena()
  const e = prop('guard', 0.5, 0.5),
    barrel = prop('barrel')
  const hp = e.hp
  s.hurtEnemy(barrel, 2, p)
  for (let i = 0; i < 40; i++) updateField(s, TICK, resolve, segmentBlocked)
  assert.equal(p.hp, 100)
  for (let i = 0; i < 7; i++) updateField(s, TICK, resolve, segmentBlocked)
  assert.equal(p.hp, 82)
  assert.equal(e.hp, hp - 55)
  s.fieldRand = () => 0.14999
  for (const type of ['jar', 'crate']) {
    s.hurtEnemy(prop(type, 0, 0), 1, p)
    collect(s, segmentBlocked)
  }
  assert.equal(p.hp, 100)
  s.fieldRand = () => 0.15
  s.hurtEnemy(prop('crate'), 1, p)
  assert.equal(s.drops.length, 0)
}
for (const type of ['lava', 'spikes', 'cannon']) {
  const { s, p, prop } = arena()
  const e = prop('guard', 0, -0.4),
    hp = e.hp
  s.devices = [
    { type, x: 0, z: type === 'cannon' ? -1 : 0, r: 1, cd: type === 'cannon' ? 0 : 0.2, yaw: 0 },
  ]
  updateField(s, TICK, resolve, segmentBlocked)
  for (let i = 0; i < 15; i++) s.updateShots(TICK)
  assert.ok(p.hp < 100)
  assert.equal(e.hp, hp)
}
const scene = new T.Scene(),
  views = new Map()
drawField(
  scene,
  views,
  ['chest', 'crate', 'barrel', 'jar', 'lava', 'spikes', 'cannon', 'heart', 'life', 'power', 'ruby'].map(
    (type, id) => ({ id, type, x: 0, z: 0, r: 1, cd: 0.4, length: 4 }),
  ),
  0.3,
  TICK,
)
assert.equal(views.size, 11)
drawField(scene, views, [], 0, 0)
assert.equal(scene.children.length, 0)
for (let job = 0; job < 12; job++) {
  const hero = buildHero(scene, job % 8, job)
  const poses = new Set()
  for (let path = 0; path < 3; path++)
    for (const deep of [false, true]) {
      const p = { job, currentPath: path, build: { path, refined: deep ? [path] : [] } }
      const art = styleFx(scene, { job, path, deep, x: 0, z: 0, yaw: 0 })
      const joints = heroJoints(hero)
      let previous
      for (let i = 0; i <= 60; i++) {
        const t = i / 60
        poseHero(hero, { t, swing: t })
        const base = hero.body.rotation.y
        stylePose(hero, p, t)
        const delta = hero.body.rotation.y - base
        if (previous != null) assert.ok(Math.abs(delta - previous) < 0.22)
        previous = delta
        if (i === Math.round(JOB[job].contact * 60))
          poses.add([delta, hero.body.rotation.x, hero.arms[0].arm.rotation.z].join())
        art.tick(t)
        for (const joint of joints) assert.ok(joint.quaternion.toArray().every(Number.isFinite))
      }
      art.g.traverse((o) => {
        if (o.geometry) assert.ok(o.geometry.attributes.position.array.every(Number.isFinite))
      })
      disposeFx(art.g)
    }
  assert.equal(poses.size, 6)
  disposeHero(hero)
  assert.equal(scene.children.length, 0)
}
console.log('混搭、掉落、機關、寶箱逃脫、36 流派與精修姿勢、特效回收通過')
