import assert from 'node:assert/strict'
import { T, buildHero, disposeHero } from '../public/ember/kit.js'
import { ENEMY, EmberSim, UPGRADES } from '../public/ember/play/sim.js'
import { PERK_KEYS } from '../public/ember/play/meta.js'
import { actor, poseActor, releaseActor } from '../public/ember/play/realm-cast.js'
import { atlas } from '../public/ember/play/realms.js'
import {
  makeCore,
  drawCore,
  disposeCore,
  makeZone,
  drawZone,
  disposeZone,
  makeThrown,
  drawThrown,
  dropShot,
  tell,
  burst,
  clipBeam,
} from '../public/ember/play/battle-fx.js'
import { disposeFx } from '../public/ember/play/maple-fx.js'
import { icons, emblem } from '../public/ember/play/maple-ui.js'
import { createDirector } from '../public/ember/play/audio/director.js'
import { cues } from '../public/ember/play/audio/cues.js'

import { rankArt } from '../public/ember/play/rank-art.js'
import { makeFoe, drawFoe, disposeFoe } from '../public/ember/play/maple-cast.js'

const scene = new T.Scene()
function check() {
  scene.updateMatrixWorld(true)
  scene.traverse((o) => assert.ok(o.matrixWorld.elements.every(Number.isFinite)))
}
const origin = { x: 0, z: 0, yaw: 0, id: 1, t: 0, state: 'spawn' }
for (const [type, def] of Object.entries(ENEMY)) {
  if (!def.elite && !def.boss) continue
  const maple = type === 'guard' || type === 'saint'
  const e = { ...origin, type: def.model || type }
  const v = (maple ? makeFoe : actor)(scene, e, def)
  const pose = maple ? drawFoe : poseActor
  const rank = rankArt(v, def, type)
  if (def.elite && !def.shade) {
    assert.ok(maple ? v.hooves.length === 4 : v.joints.length > 0, type + ' 應使用獨立菁英骨架')
    for (const hz of [30,60]) {
      for (const state of ['chase', 'fan', 'cast', 'leap', 'broken']) {
        for (let j=0;j<=hz;j++){
          const frame = { ...e, state, t:j/hz, dur:1, x:Math.sin(j/hz), broken:state==='broken' }
          pose(v,frame,1/hz,j/hz)
          rank(frame,j/hz,1/hz)
          check()
        }
      }
    }
  }
  const states = def.boss || def.shade ? ['spawn','chase','roar','dead'] : ['spawn','chase','broken','dead']
  for (const state of states) {
    const frame = { ...e, state, t: .26, p2: state === 'roar', broken: state === 'broken' }
    pose(v, frame, 1/60, 2)
    rank(frame, 2, 1/60)
    check()
  }
  if (maple) disposeFoe(v)
  else releaseActor(v)
  assert.equal(scene.children.length, 0)
}
for (const type of [
  'magmaChief',
  'archerChief',
  'prismChief',
  'wispChief',
  'bladeChief',
  'oracle',
  'foxShade',
]) {
  const def = ENEMY[type],
    e = { ...origin, type: def.model || type }
  const v = actor(scene, e, def)
  for (const state of ['spawn', 'chase', 'dead']) {
    poseActor(v, { ...e, t: 0.27, state, warded: true }, 1 / 30, 2)
    check()
    if (v.ward) assert.equal(v.ward.visible, state !== 'dead')
    if (def.shade) v.root.traverse((o) => assert.equal(o.castShadow, false))
  }
  releaseActor(v)
}
const core = makeCore(scene, origin, ENEMY.core)
for (const state of ['spawn', 'chase', 'dead']) {
  drawCore(core, { ...origin, state, t: 0.38, flash: true }, 1 / 60, 2)
  check()
}
assert.ok(core.shards.every((o) => o.position.z > 1))
disposeCore(core)
for (const kind of ['fire', 'bloom', 'gust']) {
  const z = { ...origin, kind, r: 1.6, arc: 1.31 }
  const v = makeZone(scene, z)
  for (const p of [0, 0.5, 1]) {
    drawZone(v, { ...z, p }, 2)
    check()
  }
  disposeZone(v)
}
for (const [kind, job] of [
  ['arrow', 8],
  ['glaive', 11],
  ['flask', 10],
  ['frost', null],
]) {
  const hero = job ? buildHero(scene, 0, job) : null
  let freed = false
  hero?.details.gear.flight.traverse((o) =>
    o.geometry?.addEventListener('dispose', () => (freed = true)),
  )
  for (const vx of [5.2, 11]) {
    const s = { ...origin, vx, vz: 0, p: 0.36, kind }
    const g = makeThrown(scene, s, hero)
    drawThrown(g, s, 0, 0.05)
    drawThrown(g, { ...s, ret: true, vx: -vx }, 0.1, 0.04)
    check()
    dropShot(g)
    assert.equal(freed, false)
  }
  if (hero) disposeHero(hero)
}
const sim = new EmberSim()
sim.lanterns(0, 0, 0, 3, 10)
sim.refract(origin, { x: 1, z: 3 }, 1, 5, 0.9)
sim.beam(0, 0, 0, 4, 0.6, 10, 0.9, 0, 'ice')
sim.beam(0, 0, 0, 4, 0.6, 10, 0.9, 0.3, 'iceReturn')
const hazards = sim.snapshot().hazards
assert.deepEqual(
  new Set(hazards.map((h) => h.fx)),
  new Set(['lantern', 'prism', 'ray', 'refraction', 'ice', 'iceReturn']),
)
assert.ok(clipBeam(hazards.at(-1), [{ x: 0, z: 2, r: 0.5 }]).len < 1.6)
assert.equal(hazards.at(-1).len, 4)
for (const h of [
  ...hazards,
  ...['rift', 'blade', 'meteor'].map((fx) => ({ ...origin, fx, r: 5, arc: 1.05 })),
]) {
  const g = new T.Group()
  scene.add(g)
  const update = tell(g, h)
  for (const p of [0, 0.45, 1]) {
    update(p, 1)
    check()
  }
  disposeFx(g)
}
sim.updateHazards(2)
const events = sim.snapshot().events
assert.equal(events.filter((e) => e.beam).length, 4)
assert.equal(events.filter((e) => e.fx === 'lantern').length, 3)
for (const e of [
  ...events,
  ...atlas.slice(3).map(([type]) => ({ k: 'phase', type, id: 1 })),
  { k: 'slash', rift: true, r: 6, arc: 1.05 },
  { k: 'buff', what: 'guard' },
  { k: 'buff', pickup: true },
  { k: 'chime', heal: true, r: 3 },
  { k: 'bonk', wall: true },
  { k: 'bash' },
  { k: 'punch' },
  { k: 'catch' },
  { k: 'flask' },
]) {
  const b = burst(scene, { ...origin, ...e }, { players: [], enemies: [origin] })
  for (const u of [0, 0.3, 0.7, 1]) {
    b.tick(u)
    check()
  }
  disposeFx(b.g)
}
assert.equal(scene.children.length, 0)
const art = new Set([...PERK_KEYS, ...Object.keys(UPGRADES), 'points'].map(emblem))
const sounds = new Set()
for (let job = 4; job < 12; job++) {
  const player = { job, race: 4 + (job % 4), id: 1, x: 0, swing: 0.49 }
  icons(player).forEach((svg) => art.add(svg))
  const update = createDirector(
    (id) => {
      assert.ok(cues[id], id)
      sounds.add(id)
    },
    () => {},
  )
  const events = [
    { k: 'swing', job },
    { k: 'hit', who: 'e', job },
  ]
  if (job === 5) events.push({ k: 'chime' })
  if (job === 10) events.push({ k: 'toss' })
  update({ players: [player], events, enemies: [], shots: [], realmIndex: 3, phase: 'fight' })
}
assert.equal(sounds.size, 24)
assert.equal(art.size, 38)
for (const svg of art) assert.ok(!svg.includes('undefined'))
console.log('後五境演出、特效回收、38 枚圖示與八職 24 個獨立音效通過')
