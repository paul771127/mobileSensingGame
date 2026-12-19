import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { EmberSim } from '../public/ember/play/sim.js'
import { createDirector } from '../public/ember/play/audio/director.js'
import { cues } from '../public/ember/play/audio/cues.js'

const audio = (name) => readFileSync(new URL('../public/ember/play/audio/' + name, import.meta.url))
for (const name of ['courtyard', 'saint']) assert.ok(audio(name + '.mp3').length > 500000)
const wav = audio('cues.wav')
assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
assert.equal(wav.readUInt32LE(24), 32000)
assert.equal(wav.readUInt16LE(22), 1)
assert.equal(wav.readUInt16LE(34), 16)
const data = wav.indexOf('data') + 8
let end = 0
assert.equal(Object.keys(cues).length, 41)
for (const [id, [start, length]] of Object.entries(cues)) {
  assert.ok(start >= end && length > 0, id)
  end = start + length
  const stop = data + Math.round(64000 * end)
  assert.ok(stop <= wav.length, id)
  assert.ok(
    wav.subarray(data + Math.round(start * 64000), stop).some((v) => v !== 0),
    id,
  )
}

const sim = new EmberSim({ seed: 1 })
sim.addPlayer('a')
sim.startJourney()
sim.spawnWave(0)
const target = sim.enemies[0],
  player = sim.players.get('a')
target.state = 'chase'
sim.hurtEnemy(target, 1, player)
assert.equal(sim.snapshot().events.find((e) => e.k === 'hit').job, player.job)

const sounds = []
let track, volume
const update = createDirector(
  (id) => {
    assert.ok(cues[id], id)
    sounds.push(id)
  },
  (name, v) => {
    track = name
    volume = v
  },
)
const frame = (props = {}) =>
  update({
    time: 1,
    phase: 'fight',
    stage: 0,
    realmIndex: 0,
    players: [],
    enemies: [],
    events: [],
    shots: [],
    ...props,
  })
const jobs = [0, 1, 2, 3]
const players = (swing) => jobs.map((job) => ({ id: job, job, swing }))
frame({ players: players(0), events: jobs.map((job) => ({ k: 'swing', job })) })
frame({ players: players(0.36), events: [{ k: 'cast' }] })
frame({ players: players(0.4), events: jobs.map((job) => ({ k: 'hit', who: 'e', job })) })
assert.deepEqual(sounds.splice(0), [
  'swordGrip',
  'hammerLift',
  'starGather',
  'spearGrip',
  'starCast',
  'swordCut',
  'hammerFall',
  'spearThrust',
  'swordHit',
  'hammerHit',
  'starHit',
  'spearHit',
])
for (let stage = 0; stage < 5; stage++) {
  frame({ stage })
  assert.equal(track, 'courtyard')
  frame({ stage, phase: 'levelup' })
  assert.ok(volume < 1)
}
const boss = (props) => frame({ stage: 5, boss: true, ...props })
for (const dur of [0.8, 0.55, 0.45]) {
  for (const t of [0, 0.1, 0.3]) boss({ enemies: [{ id: 5, state: 'fan', dur, t }] })
  boss({ events: [{ k: 'slash' }], enemies: [{ id: 5, state: 'fan', dur, t: dur }] })
}
assert.deepEqual(sounds.splice(0), Array(3).fill(['bladeWarn', 'fan']).flat())
assert.equal(track, 'saint')
boss({ events: [{ k: 'die', type: 'saint' }] })
boss()
assert.equal(track, null)
boss({ phase: 'defeat' })
boss({ phase: 'intro' })
assert.equal(track, 'saint')
for(let realmIndex=1;realmIndex<8;realmIndex++){
  frame({realmIndex})
  assert.equal(track,'field'+(realmIndex+1))
  frame({realmIndex,stage:5,boss:true})
  assert.equal(track,'boss'+(realmIndex+1))
}
frame()
update(null)
assert.equal(track, null)
console.log('夕楓城雙曲、41 個音效切片、四職出招與命中、首領連斬與換場通過')
