import assert from 'node:assert/strict'
import { EmberSim, ENEMY, DASH_TRAITS } from '../public/ember/play/sim.js'
function setup(race = 0, n = 1) {
  const s = new EmberSim({ seed: 1 })
  for (let i = 0; i < n; i++) s.addPlayer('k' + i)
  s.startJourney()
  s.phase = 'fight'
  s.pending = [{}]
  const p = Object.assign(s.players.get('k0'), {
    race,
    job: 0,
    x: 0,
    z: 0,
    inv: 0,
    dashOrigin: { x: 0, z: 0 },
  })
  const e = Object.assign(s.makeEnemy('charger', 0, 1, 0), { state: 'chase', cd: 99 })
  s.enemies.push(e)
  return { s, p, e }
}
for (const [i, factor] of [1, 1.3, 1.6, 1.9].entries()) {
  const { s, p, e } = setup(0, i + 1)
  assert.equal(e.hp, Math.round(ENEMY.charger.hp * factor))
  assert.equal(s.makeEnemy('saint', 0, 0, 0).hp, 1500 * factor)
  const hp = p.hp
  s.hurtPlayer(p, 10, 1, 1)
  assert.equal(hp - p.hp, 10 * factor)
}
{
  const { s, e, p } = setup()
  e.hp = 32
  s.addPlayer('join')
  assert.equal(e.hp, 42)
  s.removePlayer('join')
  assert.equal(e.hp, 32)
  s.setInput(p.id, { tilt: true, zero: 1 })
  s.tick()
  assert.equal(p.yaw, Math.PI)
  s.setInput(p.id, { tilt: true, zero: 1, mx: 0.32, mz: -0.9 })
  for (let i = 0; i < 12; i++) s.tick()
  assert.ok(Math.abs(p.yaw - Math.atan2(0.32, -0.9)) < 0.001)
}
const effects = [
  (s, p) => p.valor === s.time + 3,
  (s, p, e) => e.markUntil === s.time + 4,
  (s, p, e) => e.hp < e.maxHp,
  (s) => s.zones.some((z) => z.kind === 'fire'),
  (s, p, e) => e.stag === 1.4,
  (s, p, e) => e.kz < 0,
  (s, p) => p.shield === 12,
  (s, p) => p.haste === 3,
]
assert.equal(effects.length, DASH_TRAITS.length)
effects.forEach((effect, i) => {
  const { s, p, e } = setup(i)
  s.raceDash(p)
  assert.ok(effect(s, p, e), DASH_TRAITS[i][0])
  assert.equal(p.dashReady, s.time + 5)
})
console.log('✓ 一至四人攻防倍率、動態血量、體感校正與連續轉向、八族衝刺')
{
  const { s, p } = setup()
  s.step(0.1)
  const time = s.time
  s.setPaused(true, 0)
  s.setInput(p.id, { a: 1, d: 1 })
  s.step(0.25)
  s.tick()
  assert.equal(s.time, time)
  s.setPaused(false, 1)
  s.tick()
  assert.equal(p.state, 'idle')
  s.gainXp(p, 30)
  s.startPicks('advance')
  const pick = p.pick
  assert.ok(pick)
  s.setPaused(true, 2)
  assert.equal(s.choose(p.id, 1), false)
  for (let i = 0; i < 240; i++) s.step(0.25)
  assert.equal(s.pt, 0)
  assert.equal(p.pick, pick)
  s.setPaused(false, 3)
  assert.equal(s.choose(p.id, 1), true)
  console.log('✓ 暫停保留選卡、倒數與戰鬥進度，不累積按鍵')
}
