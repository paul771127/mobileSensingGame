import assert from 'node:assert/strict'
import { Scene } from 'three'
import { scenes } from '../public/ember/play/story/script.js'
import { stage } from '../public/ember/play/story/stage.js'
import { cards } from '../public/ember/play/story/ritual.js'
import { pull, emptyAltar } from '../public/ember/play/legacy/altar.js'
const scene = new Scene()
assert.equal(new Set(scenes.map((s) => s.id)).size, 50)
for (const shot of scenes) {
  const view = stage(scene, shot)
  for (const t of [0, 0.24, 0.77, 1.61, 3.4]) {
    view.frame(t)
    scene.updateMatrixWorld()
    scene.traverse((o) => assert.ok(o.matrixWorld.elements.every(Number.isFinite), shot.id))
  }
  view.dispose()
  assert.equal(scene.children.length, 0)
}
const profile = { altar: emptyAltar(), points: 950 }
const { results } = pull(profile, 0, 10, () => 0.99)
const list = cards(results, {})
assert.equal(list.length, 10)
assert.equal(list[0].isNew, true)
assert.equal(list[1].prev, 1)
assert.equal(list[1].level, 3)
assert.equal(list[2].prev, 3)
assert.equal(list[2].level, 5)
assert.equal(list[3].sand, 50)
assert.equal(list[3].up, false)
console.log('✓ 50 段劇情演出、八境首領、十連跨級與溢出')
