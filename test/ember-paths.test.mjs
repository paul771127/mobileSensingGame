import assert from 'node:assert/strict'
import { EmberSim, JOB, TICK, xpNeed } from '../public/ember/play/sim.js'
import { PATHS, buildNames } from '../public/ember/play/paths.js'
import { emptyProfile, claimStage, cleanProfile, unlockJob } from '../public/ember/play/meta.js'

function setup(job, path, deep = false, seed = 4) {
  const sim = new EmberSim({ seed })
  const p = sim.addPlayer('a')
  sim.startJourney()
  Object.assign(p, { job, race: 0, x: 0, z: 0, yaw: 0, inv: 0, hitSet: new Set() })
  if (path != null) p.build.path = path
  if (deep) p.build.mastery = 'deep'
  sim.phase = 'fight'
  sim.pending = [{}]
  const foe = (x = 0, z = 1, type = 'charger') => {
    const e = Object.assign(sim.makeEnemy(type, x, z, 0), {
      state: 'chase',
      hp: 1000,
      maxHp: 1000,
      cd: 99,
    })
    sim.enemies.push(e)
    return e
  }
  const attack = () => {
    for (let i = 0; i < 80; i++) sim.strike(p, JOB[job], i / 100, (i + 1) / 100)
  }
  const fly = (frames = 60) => {
    for (let i = 0; i < frames; i++) {
      sim.time += TICK
      sim.updateShots(TICK)
      sim.updateZones(TICK)
    }
  }
  return { p, sim, foe, attack, fly }
}

// No new RNG roll or switch of path on retry / reconnect. Test every class and path.
const rolls = new Set()
for (let j = 0; j < 12; j++)
  for (let path = 0; path < 3; path++) {
    const { sim, p } = setup(j, null, false, j * 3 + path + 1)
    for (let n = 1; n <= 12; n++) {
      sim.gainXp(p, xpNeed(n))
      sim.phase = 'defeat'
      sim.retry()
      const opts = p.pick.opts
      assert.ok(opts.every((o) => o.desc && !o.desc.includes('undefined')))
      const type = { 1: 'path', 3: 'mastery', 5: 'gift', 8: 'gift', 12: 'gift' }[n]
      assert.ok(opts.every((o) => o.choice?.kind === type))
      if (n === 1)
        assert.deepEqual(
          opts.map((o) => o.choice.name),
          PATHS[j].map((row) => row[0]),
        )
      if (n === 3) assert.equal(opts[0].choice.desc, PATHS[j][path][2])
      const i = n === 1 ? path : 0
      sim.choose('a', i)
      assert.equal(sim.choose('a', i), false)
      sim.tick()
      assert.equal(sim.phase, 'intro')
      assert.equal(p.build.path, path)
      assert.equal(sim.stage, 0)
    }
    assert.equal(buildNames(p).length, 5)
    assert.equal(new Set([...p.build.gifts, ...p.build.passed]).size, 9)
    rolls.add(p.build.gifts.join())
    const keep = sim.seat(p)
    sim.removePlayer('a')
    const back = sim.addPlayer('b', '', keep)
    assert.deepEqual(back.build, p.build)
    sim.startJourney()
    assert.deepEqual(buildNames(back), [])
    const battle = setup(j, path, true)
    const target = battle.foe()
    battle.p.aimId = target.id
    battle.foe(0, -1)
    battle.attack()
    battle.fly()
    assert.ok(target.hp < 1000, PATHS[j][path][0])
    JSON.stringify(battle.sim.snapshot(), (key, value) => {
      if (typeof value === 'number') assert.ok(Number.isFinite(value), key)
      return value
    })
  }
assert.ok(rolls.size > 10)

// Specific hit shapes, ranged patterns and support abilities.
for (const path of [0, 1, 2]) {
  const sword = setup(0, path),
    behind = sword.foe(0, -1)
  sword.attack()
  assert.equal(behind.hp < 1000, path === 0)
  const bow = setup(8, path, true)
  const line = [1, 2, 3, 4].map((z) => bow.foe(0, z))
  bow.attack()
  assert.equal(bow.sim.shots.length, path === 1 ? 5 : 1)
  bow.fly(20)
  if (path === 0)
    assert.deepEqual(
      line.map((e) => 1000 - e.hp),
      [23, 32, 41, 50],
    )
  else assert.equal(line[2].hp, 1000)
  assert.equal(bow.sim.zones.length, path === 2 ? 1 : 0)
  bow.fly()
  assert.equal(bow.p.combo, 1)
  const mage = setup(2, path, true)
  const centre = mage.foe(),
    side = mage.foe(1.5, 1)
  mage.attack()
  assert.equal(mage.sim.shots.length, path === 0 ? 5 : 1)
  mage.fly()
  if (path === 1) {
    assert.equal(side.hp, 1000)
    assert.ok(centre.hp <= 961)
  }
  if (path === 2) {
    assert.ok(side.hp < 1000)
    assert.ok(side.kx < 0)
  }
  const hammer = setup(1, path, true),
    goon = hammer.foe(0, 1.8)
  hammer.attack()
  assert.equal(goon.kz < 0, path === 0)
  assert.equal(hammer.sim.zones.length, path === 2 ? 1 : 0)
  const flask = setup(10, path, true)
  flask.p.hp = 50
  flask.p.aimId = flask.foe().id
  flask.attack()
  flask.fly(94)
  assert.equal(flask.sim.zones.length, path === 0 ? 0 : 1)
  assert.equal(flask.p.hp, path === 2 ? 56 : 50)
  const bell = setup(5, path, true)
  bell.p.hp = 50
  bell.foe()
  bell.attack()
  bell.attack()
  assert.equal(bell.p.hp, path === 0 ? 59 : 50)
  const shield = setup(9, path, true)
  shield.p.state = 'attack'
  shield.p.atkT = JOB[9].scale * 0.3
  const foe = shield.foe()
  shield.sim.hurtPlayer(shield.p, 20, 0, -1)
  assert.equal(shield.p.guarded, path === 1)
  if (path === 0) {
    shield.p.inv = 0
    shield.p.state = 'attack'
    shield.p.atkT = JOB[9].scale * 0.3
    shield.sim.hurtPlayer(shield.p, 20, 0, 1)
    assert.equal(foe.hp, 978)
  }
}
{
  const { sim, p, foe } = setup(0, 2, true)
  p.build.gifts = ['mend', 'blaze', 'evade']
  p.hp = 40
  p.input.d++
  const enemy = foe(0, -2)
  sim.updatePlayer(p, TICK)
  assert.equal(sim.zones.length, 1)
  p.dodgeT = 0.2
  sim.hurtPlayer(p, 10, 0, 1)
  assert.ok(p.hp > 40)
  for (let i = 0; i < 40; i++) sim.updatePlayer(p, TICK)
  assert.equal(enemy.hp, 976)
}
{
  const { sim, p } = setup(0)
  sim.gainXp(p, 30)
  sim.phase = 'defeat'
  sim.retry()
  const original = structuredClone(p.pick)
  const seat = sim.seat(p)
  sim.removePlayer('a')
  const back = sim.addPlayer('b', '', seat)
  assert.deepEqual(back.pick, original)
  assert.ok(sim.choose('b', 2))
  sim.tick()
  assert.equal(back.build.path, 2)
}
// Ten fought defeats, repeated delivery and a reload between each attempt.
{
  const { sim, p, foe } = setup(0)
  let profile = emptyProfile()
  for (let i = 0; i < 10; i++) {
    sim.phase = 'fight'
    sim.hurtEnemy(foe(), 1, p)
    p.inv = 0
    sim.hurtPlayer(p, 999, 0, 0)
    sim.tick()
    const s = sim.snapshot(),
      t = { id: s.journeyId, ...s.tally }
    assert.equal(claimStage(profile, t), 8)
    profile = cleanProfile(JSON.parse(JSON.stringify(profile)))
    assert.equal(claimStage(profile, t), 0)
    sim.retry()
  }
  assert.equal(profile.points, 80)
  assert.equal(profile.clears, 0)
  assert.equal(profile.diff, 0)
  assert.ok(unlockJob(profile, 8).ok)
}
// Local players have time to compare choices. Network rooms time out one card at a time.
for (const manualPicks of [true, false]) {
  const { sim, p } = setup(0)
  sim.opts.manualPicks = manualPicks
  sim.gainXp(p, 30 + 54)
  sim.phase = 'defeat'
  sim.retry()
  for (let i = 0; i < 16 * 60; i++) sim.tick()
  assert.equal(p.pend, manualPicks ? 2 : 1)
  assert.equal(sim.phase, 'levelup')
  if (manualPicks) assert.equal(sim.snapshot().pickLeft, null)
}
// Replacing a skill must not leave a dead upgrade.
{
  const { sim, p } = setup(2, 1)
  Object.assign(p.up, { atk: 5, hp: 5, spd: 3, cd: 3, crit: 3, leech: 3, race: 3 })
  assert.equal(sim.offer(p).opts[0].desc, '孤星直擊 +6')
}
{
  const { sim, p, foe } = setup(3, 1)
  p.build.gifts = ['haste', 'evade', 'shelter']
  sim.beginStage()
  assert.equal(p.shield, 20)
  p.dodgeCd = 1
  p.build.mastery = 'rhythm'
  const enemy = foe(p.x, p.z - 0.6)
  for (let i = 0; i < 3; i++) sim.comboResult(p, true)
  assert.equal(p.dodgeCd, 0.25)
  assert.equal(p.haste, 2)
  assert.equal(enemy.hp, 974)
}
{
  const { sim, p, foe } = setup(1, 1)
  p.build.gifts = ['gamble', 'rush', 'hunt']
  const enemy = foe()
  sim.hurtEnemy(enemy, 100, p)
  assert.equal(enemy.hp, 805)
  enemy.hp = 299
  sim.hurtEnemy(enemy, 100, p)
  assert.equal(enemy.hp, 117)
  sim.hurtPlayer(p, 20, 0, 1)
  assert.equal(p.hp, 77)
}
{
  const { sim, p, foe } = setup(1, 0)
  p.build.mastery = 'riposte'
  p.build.gifts = ['thorn']
  const enemy = foe()
  sim.hurtPlayer(p, 10, 0, 1)
  assert.equal(enemy.hp, 986)
  p.state = 'dodge'
  p.dodgeT = 0.2
  sim.hurtPlayer(p, 10, 0, 1)
  assert.equal(enemy.hp, 944)
  sim.hurtPlayer(p, 10, 0, 1)
  assert.equal(enemy.hp, 944)
}
console.log('36 條流派、互斥專精與奇遇、實戰判定、重連、連敗十次解鎖通過')
