// Run with node test/maple-art.test.mjs. No GPU or network required.
import assert from 'node:assert/strict'
import { T, V } from '../public/ember/kit.js'
import { court } from '../public/ember/play/maple-court.js'
import { makeFoe, drawFoe, disposeFoe } from '../public/ember/play/maple-cast.js'
import { ENEMY, LANTERNS } from '../public/ember/play/sim.js'
const scene = new T.Scene()
function validate(o) {
  o.updateMatrixWorld(true)
  o.traverse((child) => {
    assert.ok(child.matrixWorld.elements.every(Number.isFinite))
    if (child.geometry && !child.geometry.boundingSphere) child.geometry.computeBoundingSphere()
    if (child.geometry) assert.ok(Number.isFinite(child.geometry.boundingSphere.radius))
  })
}
for (let i = 0; i < 8; i++) {
  const env = court(scene, i)
  validate(scene)
  assert.deepEqual(
    env.tops.map((g) => [g.position.x, g.position.z]),
    LANTERNS,
  )
  env.dispose()
  assert.equal(scene.children.length, 0)
}
const moves = {
  saint: [
    ['fan', 0.8],
    ['fan', 0.55],
    ['fan', 0.45],
    ['dash', 0.7],
    ['roar', 1.1],
    ['rain', 2.4],
  ],
  guard: [
    ['fan', 0.9],
    ['fan', 0.65],
  ],
  charger: [
    ['aim', 0.75],
    ['charge', 0.37],
    ['dazed', 1.6],
    ['windup', 0.35],
    ['lunge', 0.2],
  ],
  imp: [
    ['windup', 0.35],
    ['lunge', 0.2],
  ],
  lamp: [['cast', 0.8]],
}
for (const hz of [30, 60])
  for (const [type, seq] of Object.entries(moves)) {
    const actor = { id: 1, type, x: 0, z: 0, yaw: 0 }
    const v = makeFoe(scene, actor, ENEMY[type])
    let t = 0
    for (const [state, dur] of [['spawn', 0.9], ...seq, ['dead', 1.24]]) {
      if (state === 'fan' && dur < 0.8) actor.yaw += Math.PI
      const frames = Math.ceil(dur * hz)
      for (let i = 0; i <= frames; i++) {
        const dt = dur / frames
        t += dt
        drawFoe(v, { ...actor, state, t: i * dt, dur }, dt, t)
        validate(v.root)
      }
      if (state === 'fan') {
        const axis = new V(0, 1, 0).applyQuaternion(v.blade.getWorldQuaternion(new T.Quaternion()))
        assert.ok(
          axis.dot(new V(Math.sin(actor.yaw), 0, Math.cos(actor.yaw))) > 0.94,
          'blade must point through fan center at contact',
        )
      }
    }
    disposeFoe(v)
    assert.equal(scene.children.length, 0)
  }
console.log('夕楓城 8 場地、5 敵種、30/60 Hz 姿勢與扇形接觸方向通過')
