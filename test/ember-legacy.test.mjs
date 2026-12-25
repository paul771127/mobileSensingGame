import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { T, buildHero, disposeHero, poseHero, capturePose } from '../public/ember/kit.js'
import { scores, timing, icon } from '../public/ember/play/legacy/score.js'
import { motion } from '../public/ember/play/legacy/motion.js'
import { effect } from '../public/ember/play/legacy/effects.js'
import { legacyArt } from '../public/ember/play/legacy/bridge.js'
const read = (path) => readFileSync(new URL('../public/ember/' + path, import.meta.url))
const jobs = JSON.parse(read('altar.json'))
const scene = new T.Scene(),
  sound = new Set(),
  paths = new Set(),
  moves = new Set(),
  looks = new Set()
assert.equal(scores.length, 120)
for (const [job, entry] of jobs.entries()) {
  const wav = read('play/legacy/job-' + job + '.wav')
  assert.equal(wav.readUInt32LE(24), 24000)
  assert.equal(wav.readUInt16LE(22), 1)
  const pcm = wav.subarray(wav.indexOf('data') + 8)
  assert.equal(pcm.length, 60000 * 10)
  const group = scores.filter((s) => s.job === job)
  for (const s of group) {
    const { id, index, name, hit } = s
    assert.equal(entry.skills[index].name, name)
    assert.equal(
      icon(s),
      read('play/legacy/icons/' + String(id).padStart(3, '0') + '.svg')
        .toString()
        .trim(),
    )
    paths.add(s.path)
    const cue = pcm.subarray(index * 60000, (index + 1) * 60000)
    assert(cue.some((b) => b !== 0))
    assert.equal(cue.readInt16LE(cue.length - 2), 0)
    sound.add(cue.toString('base64'))
    const { release, end } = timing(s),
      variants = new Set()
    for (let lv = 1; lv <= 5; lv++) {
      const f = effect(scene, s, lv, { x: 1, z: 2, yaw: 0.3 })
      for (const t of [0, hit * 0.5, hit, hit + 0.18, release, release + 0.19, end - 0.01]) {
        f.draw(t)
        const signature = []
        for (const m of f.root.children) {
          const positions = m.instanceMatrix.array.subarray(0, m.count * 16)
          assert(positions.every(Number.isFinite), name)
          assert(m.count <= m.instanceMatrix.count)
          signature.push(m.count, positions[12], positions[13], positions[14])
        }
        if (t === release + 0.19) variants.add(signature.join(','))
      }
      if (lv === 1) looks.add(s.layers.join('/'))
      f.draw(end)
      assert.equal(f.root.visible, false)
      f.dispose()
    }
    assert.equal(variants.size, 5, name)
    assert.equal(scene.children.length, 0)
  }
  for (let race = 0; race < 8; race++) {
    const h = buildHero(scene, race, job)
    for (const s of group) {
      const { hit, poseEnd } = timing(s)
      const sample = (t) => {
        h.root.position.y = 0
        poseHero(h, { t: 0 })
        motion(h, s, t, 0)
        h.root.updateMatrixWorld(true)
        const joints = capturePose(h)
        for (const joint of joints) {
          assert(joint.p.toArray().every(Number.isFinite))
          assert(Math.abs(joint.q.length() - 1) < 0.0001)
        }
        return joints
      }
      const rest = sample(0)
      const peak = sample(hit)
      if (!race) moves.add(peak.map((j) => j.q.toArray().map((x) => x.toFixed(4))).join('/'))
      if (!race) {
        let prev = rest
        for (let i = 1; i <= Math.ceil(poseEnd * 60); i++) {
          const next = sample(i / 60)
          for (const joint of [h.body, h.head, ...h.arms.flatMap((a) => [a.arm, a.elbow])]) {
            const idx = h.joints.indexOf(joint)
            assert(prev[idx].q.angleTo(next[idx].q) < 0.56, s.name + ' frame ' + i)
          }
          prev = next
        }
      }
      const after = sample(poseEnd + 0.01)
      assert(
        rest.every((j, i) => j.q.angleTo(after[i].q) < 0.0001),
        s.name,
      )
    }
    disposeHero(h)
  }
}
for (const set of [paths, sound, moves, looks]) assert.equal(set.size, 120)
const bridge = legacyArt(scene)
for (let i = 0; i < 4; i++) bridge.event({ k: 'legacy', skill: 78 + i, level: 5, id: i, x: 0, z: i })
bridge.draw(0.2)
assert.equal(scene.children.length, 4)
bridge.clear()
assert.equal(scene.children.length, 0)
console.log(
  '✓ 120 distinct motions, layer combinations, SVGs and audio slices · 600 effect levels · 960 race/skill pairs',
)
