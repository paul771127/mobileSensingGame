import assert from 'node:assert/strict'
import { Scene } from 'three'
import { EmberSim, TICK, JOB, ENEMY, resolve, segmentBlocked } from '../public/ember/play/sim.js'
import { outgoing, relics } from '../public/ember/play/journey.js'
import { relicIcon } from '../public/ember/play/relic-icons.js'
import { drawRelics } from '../public/ember/play/relic-art.js'
import { tick, wonders } from '../public/ember/play/relics.js'
function arena(n = 1) {
  const s = new EmberSim({ seed: 1 })
  for (let i = 0; i < n; i++) s.addPlayer(String(i))
  s.startJourney()
  s.phase = 'fight'
  const party = [...s.players.values()]
  party.forEach((p, i) =>
    Object.assign(p, { x: i * 0.8, z: 0, race: 0, job: 0, yaw: 0, inv: 0, state: 'idle' }),
  )
  const e = s.makeEnemy('charger', 0, 2, 0)
  e.state = 'chase'
  s.enemies = [e]
  return [s, e, ...party]
}
function run(s, n) {
  for (let i = 0; i < n; i++) tick(s, TICK, resolve, segmentBlocked)
}
for (const [i, factor] of [1, 1.3, 1.6, 1.9].entries()) {
  const [s, e, p] = arena(i + 1)
  assert.equal(s.snapshot().partyFactor, factor)
  for (const type of ['charger', 'guard', 'saint'])
    assert.equal(s.enemyHealth(ENEMY[type]), Math.round(ENEMY[type].hp * factor))
  const hp = p.hp
  s.hurtPlayer(p, 10, 0, 1)
  assert.equal(hp - p.hp, Math.round(10 * factor))
  assert.equal(s.enemyHealth(ENEMY.chest), 10)
  if (i) {
    e.hp = Math.floor(e.maxHp * 0.6)
    s.removePlayer(String(i))
    assert.ok(Math.abs(e.hp / e.maxHp - 0.6) < 0.03)
  }
}
{
  const [s, e, p] = arena()
  p.bag.items = ['wolf']
  assert.equal(outgoing(s, p, e), 1.3)
  s.enemies.push(s.makeEnemy('jar', 1, 1, 0))
  assert.equal(outgoing(s, p, e), 1.3)
  s.enemies.push(s.makeEnemy('imp', 1, 1, 0))
  assert.equal(outgoing(s, p, e), 0.94)
  p.bag.items = ['bow']
  assert.equal(outgoing(s, p, e), 0.92)
  const boss = s.makeEnemy('saint', 0, 4, 0)
  s.enemies = [boss]
  p.bag.items = ['wolf', 'bow', 'heart']
  assert.equal(outgoing(s, p, boss), 1.3)
  p.bag.items = ['wolf', 'bow', 'fang']
  assert.equal(outgoing(s, p, boss), 1.3 * 0.83)
}
{
  const [s, e, p] = arena()
  p.bag.items = ['comet']
  run(s, 239)
  assert.equal(s.artifacts.length, 0)
  tick(s, TICK, resolve, () => true)
  assert.equal(s.artifacts.length, 0)
  p.charge.comet = 0
  run(s, 1)
  assert.equal(s.snapshot().artifacts[0].kind, 'shot')
  run(s, 16)
  assert.equal(e.hp, e.maxHp - 32)
}
{
  const [s, e, p, q] = arena(2)
  p.bag.items = ['lotus', 'drum']
  p.job = 4
  for (let i = 0; i < 6; i++) {
    p.hitSet = new Set()
    s.strike(p, JOB[4], 0.31, 0.36)
    s.strike(p, JOB[4], 0.59, 0.63)
    if (i === 3) assert.equal(s.artifacts.length, 0)
  }
  assert.equal(s.artifacts.filter((a) => a.kind === 'shot').length, 8)
  assert.equal(q.shield, 10)
  assert.equal(p.shield, 10)
  const seat = s.seat(p)
  s.removePlayer(p.id)
  const back = s.addPlayer('again', '', seat)
  assert.equal(back.charge.lotus, 6)
  s.beginStage()
  assert.equal(back.charge.lotus, 0)
  assert.equal(s.artifacts.length, 0)
}
for (const key of ['storm', 'sundial']) {
  const [s, e, p, q] = arena(2)
  p.bag.items = [key]
  s.relicRand = () => 0.95
  p.charge[key] = 0
  run(s, 1)
  assert.equal(s.artifacts.length, 0)
  s.relicRand = () => 0
  p.charge[key] = 0
  run(s, 1)
  const drop = s.artifacts[0]
  assert.equal(drop.kind, 'drop')
  q.ultReady = s.time + 10
  q.dodgeCd = 0.8
  q.x = drop.x
  q.z = drop.z
  run(s, 1)
  assert.equal(s.artifacts[0].kind, 'burst')
  run(s, 12)
  assert.equal(s.artifacts[0].kind, 'burst', '隊友沒有裝備也能看到拾取特效')
  run(s, 25)
  assert.equal(s.artifacts.length, 0)
  if (key === 'storm') assert.equal(e.hp, e.maxHp - 48)
  else {
    assert.equal(q.ultReady, s.time + 6)
    assert.equal(q.dodgeCd, 0)
  }
}
{
  const [s, e, p] = arena()
  p.bag.items = ['well', 'kite', 'frost']
  p.charge.well = 0
  s.shots = [
    { kind: 'arrow', x: 0, z: 1, life: 1 },
    { kind: 'ember', x: 0, z: 1, life: 1 },
  ]
  run(s, 1)
  assert.ok(e.kz < 0)
  assert.equal(s.shots.length, 1)
  assert.equal(s.shots[0].kind, 'arrow')
  p.state = 'dodge'
  p.dodgeT = 0.22
  assert.equal(s.hurtPlayer(p, 12, 0, 1), 'dodged')
  assert.equal(e.stag, 1)
  assert.equal(e.hp, e.maxHp - 44)
  const state = s.snapshot().artifacts
  s.paused = true
  s.tick()
  assert.deepEqual(s.snapshot().artifacts, state)
}
const scene = new Scene(),
  views = new Map()
const icons = Object.keys(relics).map(relicIcon)
assert.ok(icons.every(Boolean))
assert.equal(new Set(icons).size, 28)
for (const key in wonders) {
  for (const kind of ['burst', 'drop', 'shot']) {
    const a = { key, kind, id: 1, r: 1, x: 1, z: 1, age: 0.4, angle: 1 }
    drawRelics(scene, views, [a], 2)
    scene.updateMatrixWorld()
    scene.traverse((o) => assert.ok(o.matrixWorld.elements.every(Number.isFinite)))
    drawRelics(scene, views, [], 2)
    assert.equal(scene.children.length, 0)
  }
}
console.log('✓ 一至四人倍率、裝備上限、八種觸發與重連、28 枚圖示及特效回收')
