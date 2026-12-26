import assert from 'node:assert/strict'
import { EmberSim, TICK } from '../public/ember/play/sim.js'
import * as road from '../public/ember/play/journey.js'
function start(n = 1, seed = 1) {
  const s = new EmberSim({ seed, manualPicks: true, invincible: true })
  for (let i = 0; i < n; i++) s.addPlayer(String(i))
  s.startJourney()
  s.advance()
  return [s, ...s.players.values()]
}
for (const strength of [20, 30]) {
  const [s, p] = start()
  s.deck = [road.encounters.find(([name]) => name === '孤狼契書')]
  p.vote = 'omen'
  p.bag.strength = strength
  road.finish(s)
  const offer = p.pick.opts[1]
  if (strength === 30) assert.equal(offer.locked, '奇遇增傷已滿')
  else {
    assert.equal(offer.t.strength, 10)
    assert.equal(offer.t.step, -4)
  }
}
function vote(s, p, key) {
  const index = p.pick.opts.findIndex((o) => o.key === key)
  assert.ok(index >= 0)
  assert.ok(s.choose(p.id, index))
}
function find(key, n = 1) {
  for (let seed = 1; seed < 200; seed++) {
    const [s, p, ...rest] = start(n, seed)
    if (!p.pick.opts.some((o) => o.key === key)) continue
    for (const q of [p, ...rest]) vote(s, q, key)
    s.tick()
    assert.equal(s.route, key)
    return [s, p, ...rest]
  }
  throw new Error(key)
}
{
  const [s, p, q, r] = start(3)
  const [a, b] = p.pick.opts
  vote(s, p, a.key)
  vote(s, q, b.key)
  const seat = s.seat(q)
  s.removePlayer(q.id)
  const back = s.addPlayer('back', '', seat)
  assert.equal(back.pick, null)
  assert.equal(back.vote, b.key)
  vote(s, r, b.key)
  s.tick()
  assert.equal(s.route, b.key)
}
for (const key of Object.keys(road.routes)) {
  const [s, p] = find(key)
  if (p.pick) {
    assert.ok(s.choose(p.id, 0))
    s.tick()
  }
  assert.equal(s.phase, 'intro')
  s.pt = 2.2
  s.tick()
  assert.equal(s.phase, 'fight')
  assert.ok(s.snapshot().objective.includes(road.routes[key][0]))
  if (key === 'elite') {
    const base = s.realm.stages[s.stage].waves[0].reduce((count, wave) => count + wave[2], 0)
    assert.equal(s.enemies.filter(e => !e.def.prop).length, base + 2)
    assert.ok(!s.enemies.some(e => e.def.elite))
  }
  if (key === 'shrine') {
    const lamp = s.snapshot().field.find((o) => o.type === 'beacon')
    assert.ok(lamp)
    Object.assign(s.enemies[0], { x: lamp.x, z: lamp.z })
    road.missionTick(s, 1)
    assert.equal(s.mission.fire, 11)
  }
  if (key === 'hunt') assert.ok(s.enemies.some((e) => e.id === s.mission.target))
  if (key === 'siege') {
    s.pt = 10
    s.tick()
    assert.equal(s.mission.next, 20)
    s.pt = 60
  }
  s.enemies = []
  s.wave = 99
  s.gap = 1
  s.tick()
  assert.equal(s.phase, 'clear')
  assert.equal(p.bag.gold, 14 + (key === 'vault' ? 22 : key === 'battle' ? 10 : 0))
  s.pt = 3
  s.tick()
  if (['hunt', 'elite', 'siege', 'shrine'].includes(key)) {
    assert.equal(s.afterPick, 'reward')
    assert.ok(s.choose(p.id, 1))
    assert.equal(p.bag.items.length, 1)
  }
}
{
  const [s, p] = find('bazaar')
  const item = p.pick.opts[1].gear
  assert.ok(item && p.pick.opts[1].locked)
  assert.equal(s.choose(p.id, 1), false)
  assert.equal(s.choose(p.id, 0), true)
}
{
  const [s, p] = find('battle')
  p.bag.items = ['heart', 'wolf', 'greed']
  p.bag.gold = 18
  s.phase = 'levelup'
  s.afterPick = 'fork'
  p.vote = 'bazaar'
  road.finish(s)
  const item = p.pick.opts[1].gear
  s.choose(p.id, 1)
  assert.equal(p.bag.gold, 18)
  assert.ok(p.pick.opts[2].replace)
  const seat = s.seat(p)
  s.removePlayer(p.id)
  const q = s.addPlayer('back', '', seat)
  assert.deepEqual(q.bag, p.bag)
  assert.ok(s.choose(q.id, 2))
  assert.deepEqual(q.bag.items, ['heart', 'greed', item])
  assert.equal(q.bag.gold, 6)
  assert.equal(s.choose(q.id, 1), false)
  s.tick()
  s.phase = 'defeat'
  s.retry()
  assert.equal(s.route, 'bazaar')
  assert.equal(q.bag.gold, 6)
  assert.deepEqual(q.bag.items, ['heart', 'greed', item])
  s.startJourney()
  assert.deepEqual(q.bag, road.bag())
}
for (const event of road.encounters)
  for (const idx of [1, 2]) {
    const [s, p] = start()
    p.bag.gold = 40
    p.bag.items = ['veil']
    p.build.path = 0
    s.deck = [event]
    p.vote = 'omen'
    road.finish(s)
    const o = p.pick.opts[idx]
    assert.ok(!o.locked, event[0])
    const before = JSON.stringify([p.bag, p.build, p.maxHp])
    assert.ok(s.choose(p.id, idx))
    assert.notEqual(JSON.stringify([p.bag, p.build, p.maxHp]), before)
    assert.ok(p.hp <= 100 && p.hp <= p.maxHp)
    assert.ok(p.bag.gold >= 0)
  }
{
  const [s, p] = find('battle')
  const e = s.makeEnemy('guard', 1, 1, 0)
  for (const id of Object.keys(road.relics)) {
    p.bag.items = [id]
    for (const v of [
      road.speed(p),
      road.incoming(p, s.route),
      road.outgoing(s, p, e),
      road.reach(p),
      road.cooldown(p),
    ])
      assert.ok(Number.isFinite(v) && v > 0)
  }
  p.bag.items = ['feather']
  p.job = 0
  { const withFeather = s.ultCd(p); p.bag.items = []; assert.ok(Math.abs(withFeather - 0.65 * s.ultCd(p)) < 1e-9); p.bag.items = ['feather'] }
  for (let i = 1; i <= 3; i++) {
    p.input.d++
    s.updatePlayer(p, TICK)
    assert.equal(p.dodgeCd, 0.85) // 風神之羽不再縮短閃身冷卻，改為縮短大招冷卻
    p.dodgeCd = 0
    p.state = 'idle'
  }
}
console.log('九條岔路、多人表決、三十三件遺物、十八個奇遇、換裝與重連通過')
{
  const [s, p] = find('battle')
  p.job = 8
  p.bag.items = ['mirror']
  s.volley(p, 'arrow', 3, { life: 0.3, dmg: 20, next: 10 })
  assert.equal(s.shots.length, 9)
  assert.equal(s.shots[0].dmg, 9)
  p.bag.items = ['clock']
  Object.assign(p, { state: 'dodge', dodgeT: 0.2, perfect: false })
  assert.equal(s.hurtPlayer(p, 15, 0, 0), 'dodged')
  assert.equal(s.snapshot().timeSlow, true)
  s.time += 1.6
  assert.equal(s.snapshot().timeSlow, false)
}
{
  const [s, p] = start()
  s.deck = [road.encounters[2]]
  p.vote = 'omen'
  p.bag.gold = 20
  road.finish(s)
  assert.ok(p.pick.opts[1].t.skill)
  s.choose(p.id, 1)
  assert.notEqual(p.build.path, null)
  assert.equal(p.bag.gold, 6)
}

{
  const [s,p] = find('battle')
  Object.assign(p,{burstStep:2,relicHits:2,dodgeCd:.7})
  const seat=s.seat(p)
  s.removePlayer(p.id)
  const back=s.addPlayer('back','',seat)
  assert.deepEqual([back.burstStep,back.relicHits,back.dodgeCd],[2,2,.7])
  s.beginStage()
  assert.deepEqual([back.burstStep,back.relicHits,back.dodgeCd],[0,0,0])
}
