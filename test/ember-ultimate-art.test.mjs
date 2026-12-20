import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { T, buildHero, poseHero, disposeHero } from '../public/ember/kit.js'
import { ULTS, JOBS, EmberSim } from '../public/ember/play/sim.js'
import { ultimateArt, castPose } from '../public/ember/play/ultimate-art.js'
import { crest } from '../public/ember/play/ultimate-ui.js'

const scene = new T.Scene(),
  fx = ultimateArt(scene)
assert.equal(new Set(ULTS.map((u, i) => crest(i, 0))).size, 8)
function check() {
  scene.updateMatrixWorld()
  scene.traverse((o) => {
    assert(o.matrixWorld.elements.every(Number.isFinite))
    if (o.isInstancedMesh) {
      assert(o.instanceMatrix.array.every(Number.isFinite))
      assert(o.geometry.attributes.position.array.every(Number.isFinite))
    }
  })
}
for (const race of ULTS.keys()) {
  const p = { id: 'p', x: 0, z: 0, yaw: 1.3, race, state: 'chant', chant: 0.55 }
  for (const job of JOBS.keys()) {
    const h = buildHero(scene, race, job)
    for (const elapsed of [null, 0.12, 0.26, 0.57]) {
      poseHero(h, { t: 1 })
      castPose(h, { ...p, state: elapsed === null ? 'chant' : 'idle' }, 1, elapsed)
      check()
    }
    disposeHero(h)
  }
  fx.draw([p], 0.016)
  check()
  fx.draw([], 0.02)
  assert.equal(scene.children.length, 0)
  const sim = new EmberSim({ seed: 1 })
  sim.addPlayer('p')
  sim.startJourney()
  sim.spawnWave(0)
  const hero = sim.players.get('p')
  hero.race = race
  sim.enemies.forEach((e) => (e.state = 'chase'))
  const n = sim.enemies.filter((e) => !e.def.prop && !e.invuln && e.hp > 0).length
  sim.ultimate(hero)
  const e = sim.events.find((e) => e.k === 'ult')
  if ([1, 4].includes(race)) assert.equal(e.targets.length, n)
  if (race === 7) assert.equal(e.targets.length, 3)
  fx.event(e)
  for (let i = 0; i < 13; i++) {
    fx.draw([{ ...p, state: 'idle', chant: 0 }], 0.1)
    check()
  }
  assert.equal(scene.children.length, 0)
}
fx.event({ k: 'chant', what: 'break', x: 0, z: 0 })
fx.draw([], 0.15)
check()
fx.clear()
assert.equal(scene.children.length, 0)
const wav = readFileSync(new URL('../public/ember/play/audio/ultimates.wav', import.meta.url))
const pcm = wav.subarray(wav.indexOf('data') + 8)
assert.equal(wav.readUInt32LE(24), 32000)
assert.equal(pcm.length, 128000 * 10)
const sounds = new Set()
for (let i = 0; i < 10; i++) {
  const cue = pcm.subarray(128000 * i, 128000 * (i + 1))
  assert(cue.some((b) => b))
  sounds.add(cue.toString('base64'))
}
assert.equal(sounds.size, 10)
console.log('✓ 八族十二職詠唱與施放、命中座標、特效回收、八枚圖示與十段音效')
