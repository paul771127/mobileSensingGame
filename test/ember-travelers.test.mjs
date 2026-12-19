import { dress } from '../public/ember/play/heritage.js'
import assert from 'node:assert/strict'
import {
  T,
  buildHero,
  poseHero,
  disposeHero,
  heroJoints,
  blendPose,
  capturePose,
  races,
  traits,
  jobs,
  techniques,
  swingScale,
  swingContact,
  secondCut,
  releaseAt,
  returnCut,
} from '../public/ember/kit.js'
const scene = new T.Scene()
for (const list of [races, traits]) assert.equal(list.length, 8)
for (const list of [jobs, techniques, swingScale, swingContact])
  assert.equal(list.length, 12)
for (const race of races.keys())
  for (const job of jobs.keys()) {
    const h = buildHero(scene, race, job)
    const sway = dress(h)
    h.root.rotation.y = 0.89
    const joints = heroJoints(h)
    const sample = (time, opts = {}) => {
      poseHero(h, { t: time, swing: time / swingScale[job], ...opts })
      sway(time, opts.gait ?? 0)
      h.root.updateMatrixWorld(true)
      for (const j of joints)
        assert.ok(
          j.matrixWorld.elements.every(Number.isFinite),
          [race, job, time, j.name].join('/'),
        )
    }
    sample(0, { swing: -1 })
    const idle = capturePose(h)
    for (let n = 0; n <= 80; n++) sample((n / 60) * swingScale[job])
    if (releaseAt[job]) {
      const { held, flight } = h.details.gear
      sample(0, { swing: releaseAt[job] })
      assert.ok(!held.visible && flight.visible)
      assert.ok(
        held
          .getWorldPosition(new T.Vector3())
          .distanceTo(flight.getWorldPosition(new T.Vector3())) < 1e-6,
      )
      sample(0, { swing: 1.12 })
      assert.ok(held.visible && !flight.visible)
      if (job === 11) {
        for (const swing of [swingContact[11], returnCut]) {
          sample(0, { swing })
          assert.ok(
            flight.position.distanceTo(new T.Vector3(0, 1.04, 2.42)) < 1e-6,
          )
        }
      }
    }
    for (const u of [
      swingContact[job],
      ...(job === 4 ? [secondCut] : job === 11 ? [returnCut] : []),
    ]) {
      sample(u * swingScale[job])
      const a = capturePose(h)
      sample(0.3, { dodge: 0.33, swing: -1, hurt: 0.7 })
      sample(0.7, { gait: 1, cycle: 0.6, swing: -1 })
      sample(u * swingScale[job])
      joints.forEach((j, i) => {
        assert.ok(
          j.quaternion.angleTo(a[i].q) < 1e-6,
          [race, job, i, j.quaternion.length()].join('/'),
        )
        assert.ok(j.position.distanceTo(a[i].p) < 1e-7)
      })
    }
    blendPose(h, idle, 0)
    sample(0, { swing: 1.32 })
    joints.forEach((j, i) => {
      assert.ok(
        j.quaternion.angleTo(idle[i].q) < 0.04,
        [race, job, i].join('/'),
      )
      assert.ok(j.position.distanceTo(idle[i].p) < 1e-6)
    })
    disposeHero(h)
    assert.equal(scene.children.length, 0)
  }
console.log('旅人畫廊 96 組模型、姿勢取樣、動作重播與收招通過')
