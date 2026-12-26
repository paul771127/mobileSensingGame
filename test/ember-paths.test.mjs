import assert from 'node:assert/strict'
import { EmberSim, JOB, TICK, xpNeed } from '../public/ember/play/sim.js'
import { PATHS, learned, buildNames, attachChoices, specialPool, MAX_GIFTS, SPECIAL_CHANCE } from '../public/ember/play/paths.js'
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
const rolls = new Set(), firstSeen = []
for (let j = 0; j < 12; j++)
  for (let path = 0; path < 3; path++) {
    const { sim, p } = setup(j, null, false, j * 3 + path + 1)
    // 特殊卡全隨機：沒有固定第幾次出現。每次都走「落敗 → 重試前選強化 → 回原關」，確認重試不換流派
    let firstPath = 0
    for (let n = 1; n <= 28; n++) {
      sim.gainXp(p, xpNeed(n))
      sim.phase = 'defeat'
      sim.retry()
      const opts = p.pick.opts, had = structuredClone(p.build)
      assert.ok(opts.every((o) => o.desc && !o.desc.includes('undefined')))
      const special = opts.filter((o) => o.choice).map((o) => o.choice)
      assert.equal(new Set(special.map((c) => c.kind + c.id)).size, special.length, '同一次不會抽到重複的特殊卡')
      for (const c of special) {
        assert.ok(c.name && c.desc && !c.desc.includes('undefined'))
        if (c.kind === 'path') { assert.ok(!learned(had).includes(c.id)); assert.equal(c.name, PATHS[j][c.id][0]) }
        if(c.kind==='refine'){assert.ok(learned(had).includes(c.id));assert.ok(!had.refined.includes(c.id));assert.equal(c.desc,PATHS[j][c.id][2])}
        if (c.kind === 'mastery') { assert.equal(had.mastery, null); if (c.id === 'deep') { assert.notEqual(had.path, null, '精修要先有流派'); assert.equal(c.desc, PATHS[j][had.path][2]) } }
        if (c.kind === 'gift') { assert.ok(had.gifts.length < MAX_GIFTS); assert.ok(!had.gifts.includes(c.id)) }
      }
      // 想走的那條流派出現就拿；否則有特殊卡就拿第一張，沒有就拿第一張基礎強化
      let i = opts.findIndex((o) => o.choice?.kind === 'path' && o.choice.id === path)
      if (i < 0) i = opts.findIndex((o) => o.choice && o.choice.kind !== 'path')
      if (i < 0) i = opts.findIndex((o) => !o.choice)
      if (i < 0) i = 0
      const took = opts[i].choice
      if (took?.kind === 'path' && !firstPath) firstPath = n
      sim.choose('a', i)
      assert.equal(sim.choose('a', i), false)
      sim.tick()
      assert.equal(sim.phase, 'intro')
      assert.equal(sim.stage, 0)
      // 選了才變；沒選的不會被鎖掉，已選的不會被改
      if (had.path != null) assert.equal(p.build.path, had.path)
      if (had.mastery) assert.equal(p.build.mastery, had.mastery)
      assert.deepEqual(p.build.gifts.slice(0, had.gifts.length), had.gifts)
      assert.ok(p.build.gifts.length <= MAX_GIFTS)
      if (took?.kind === 'path') assert.equal(learned(p.build).at(-1), took.id)
      if(took?.kind==='refine')assert.ok(p.build.refined.includes(took.id))
    }
    firstSeen.push(firstPath)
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
// 流派不是固定第幾次出現：不同旅途第一次拿到流派的時機不同，也不是每趟第一次強化就有
assert.ok(new Set(firstSeen).size >= 4, '拿到流派的時機應該有變化：' + firstSeen.join())
assert.ok(firstSeen.some((n) => n !== 1))
assert.ok(firstSeen.filter((n) => n > 0).length >= 30, '二十八次強化內幾乎都遇得到想要的流派：' + firstSeen.join())
// 每張卡各自擲骰：約五成附帶特殊卡；全空、一張、兩張、三張都會出現；三種特殊卡會混在同一次裡
{
  let seed = 7
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
  const counts = [0, 0, 0, 0], kinds = new Set(), mixed = new Set()
  let total = 0
  for (let i = 0; i < 4000; i++) {
    const p = { job: i % 12, build: { path: i % 2 ? i % 3 : null, mastery: null, gifts: [], passed: [] } }
    const opts = [{}, {}, {}]
    attachChoices(p, opts, rand)
    const got = opts.filter((o) => o.choice).map((o) => o.choice.kind)
    counts[got.length]++; total += got.length
    for (const k of got) kinds.add(k)
    if (new Set(got).size > 1) mixed.add([...new Set(got)].sort().join('+'))
  }
  assert.ok(counts.every((n) => n > 100), counts.join())
  assert.ok(Math.abs(total / 12000 - SPECIAL_CHANCE) < 0.03, '附帶機率 ' + total / 12000)
  assert.deepEqual([...kinds].sort(), ['gift', 'mastery', 'path','refine'])
  assert.ok(mixed.size >= 3, [...mixed].join())
  // 都拿滿之後就只剩基礎強化
  const full = { job: 0, build: { path: 1, extra:[0,2], refined:[0,1,2], mastery: 'rhythm', gifts: ['haste', 'evade', 'thorn'], passed: [] } }
  assert.equal(specialPool(full).length, 0)
  const opts = [{}, {}, {}]; attachChoices(full, opts, () => 0); assert.ok(opts.every((o) => !o.choice))
  // 不到三張卡（強化快升滿）也照樣擲骰
  const two = [{}, {}]; attachChoices({ job: 3, build: { path: null, mastery: null, gifts: [], passed: [] } }, two, () => 0); assert.ok(two.every((o) => o.choice))
}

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
    assert.equal(side.hp, 994, '孤星保留一半濺射')
    assert.equal(centre.hp, 969, '直擊 24 × 1.3 四捨五入')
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
  assert.equal(flask.p.hp, 50)
  const bell = setup(5, path, true)
  bell.p.hp = 50
  bell.foe()
  bell.attack()
  bell.attack()
  assert.equal(bell.p.hp, 50); assert.equal(bell.p.shield,path===0?9:0)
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
  assert.equal(p.hp,40);assert.equal(p.shield,10)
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
  const card = original.opts[2].choice
  assert.ok(sim.choose('b', 2))
  sim.tick()
  // 重連後選到的就是斷線前看到的那張卡
  assert.equal(back.build.path, card?.kind === 'path' ? card.id : null)
  assert.equal(back.build.mastery, card?.kind === 'mastery' ? card.id : null)
  assert.deepEqual(back.build.gifts, card?.kind === 'gift' ? [card.id] : [])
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
  assert.ok(sim.offer(p).opts[0].desc.startsWith("孤星直擊 +6"))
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
  assert.equal(p.dodgeCd, 1) // 流雲不再縮短閃身冷卻
  assert.equal(p.ultReady, -0.75) // 每次有效出招大招冷卻 -0.25 秒
  assert.equal(p.haste, 2)
  assert.equal(enemy.hp, 974)
}
{
  const { sim, p, foe } = setup(1, 1)
  p.build.gifts = ['gamble', 'rush', 'hunt']
  const enemy = foe()
  sim.hurtEnemy(enemy, 100, p)
  assert.equal(enemy.hp, 870, '滿血時先鋒與孤注合計最多 +30%')
  enemy.hp = 299
  sim.hurtEnemy(enemy, 100, p)
  assert.equal(enemy.hp, 169, '低血時追獵與孤注合計最多 +30%')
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
