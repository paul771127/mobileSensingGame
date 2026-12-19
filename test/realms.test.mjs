import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { T } from '../public/ember/kit.js'
import { WORLDS, ENEMY, useWorld, getNav } from '../public/ember/play/sim.js'
import { atlas, stageTitle, realmCourt } from '../public/ember/play/realms.js'
import { actor, poseActor, releaseActor } from '../public/ember/play/realm-cast.js'
import { sigil } from '../public/ember/play/realm-fx.js'
import { trackFor } from '../public/ember/play/audio/director.js'
const scene = new T.Scene()
function check() {
  scene.updateMatrixWorld(true)
  scene.traverse((o) => assert.ok(o.matrixWorld.elements.every(Number.isFinite)))
}
const area = (q) => (q.x1 - q.x0) * (q.z1 - q.z0)
for (const map of WORLDS) {
  useWorld(map.id)
  for (const radius of [0.3, 0.45, 0.7]) {
    const nav = getNav(radius)
    for (const [x, z] of [
      [0, -11.1],
      [7.43, 1],
      [-7.42, 0.7],
      [0, 5.3],
    ])
      assert.ok(nav.find(x, z, 0, 2)?.length)
  }
}
useWorld(0)
const songs = new Set()
for (let i = 1; i < atlas.length; i++) {
  const labels = new Set()
  for (let k = 0; k <= 5; k++) {
    const env = realmCourt(scene, i, k)
    labels.add(stageTitle(i, k))
    assert.equal(env.index, i + '-' + k)
    const { main, path, obstacles } = env.map
    assert.ok(Math.abs(area(main) + area(path) - 238.4) < 1e-8)
    if (WORLDS[i]) assert.equal(env.map, WORLDS[i])
    for (const o of obstacles.filter((o) => o.tag !== 'rock'))
      assert.ok(env.faders.some((f) => f.x === o.x && f.z === o.z))
    env.update(3.2)
    check()
    env.dispose()
    assert.equal(scene.children.length, 0)
  }
  assert.equal(labels.size, 6)
  for (const boss of [false, true]) {
    const name = trackFor(i, boss)
    const data = readFileSync(new URL('../public/ember/play/audio/' + name + '.mp3', import.meta.url))
    assert.ok(data.length > 400000)
    songs.add(name)
    const fx = sigil(scene, i, !boss)
    for (let j = 0; j < 80; j++) {
      fx.update(j / 24)
      check()
    }
    fx.dispose()
  }
  for (const type of [
    atlas[i][0],
    atlas[i][2],
    ...(i === 1 ? ['sprout', 'tenguGuard'] : i === 2 ? ['tideGuard'] : []),
  ]) {
    const e = { type, id: 1, x: 0, z: 0, yaw: 0 }
    const v = actor(scene, e, ENEMY[type])
    for (const state of ['spawn', 'chase', 'cut', 'cast', 'leap', 'surge', 'roar', 'dead']) {
      for (let j = 0; j <= 40; j++) {
        poseActor(
          v,
          { ...e, state, t: j / 30, dur: 1.1, x: Math.sin(j / 15), p2: j > 20 },
          1 / 30,
          j / 30,
        )
        check()
      }
    }
    releaseActor(v)
    assert.equal(scene.children.length, 0)
  }
}
assert.equal(songs.size, 14)
console.log('雙倍場地與尋路、42 場景、七境敵人及首領演出、14 首配樂通過')
