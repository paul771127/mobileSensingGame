import { ramp, poseHero, capturePose, blendPose } from '../../kit.js'
import { JOB } from '../sim.js'
import { timing } from './score.js'

// Additive keys at contact (degrees): twist, pitch, arm lift, spread,
// elbow flex, off-hand lift, vertical spring. Keep the weapon's native grip.
const keys = {
  sweep: [42, 4, 12, 29, 7, 6, 0],
  turn: [61, 8, 2, 34, -8, 21, 0],
  thrust: [-19, 21, 6, -7, -16, 5, 0],
  focus: [-22, -8, 19, -8, 27, 50, 0],
  lean: [15, 14, -9, 24, 6, -11, 0],
  lift: [-12, -16, 48, 4, -4, 33, 0.12],
  brace: [-25, 12, 10, -11, 24, 25, 0],
  draw: [48, -4, -17, 16, 6, -22, 0],
  slam: [-5, 29, -26, 0, -7, -12, 0],
  sink: [2, 21, -17, 18, 12, -6, 0],
  strike: [24, 19, 14, 5, -9, -14, 0],
  guard: [-28, 2, 26, -12, 17, 37, 0],
  pound: [10, 24, -11, 7, 2, 2, 0],
  toss: [21, 13, 31, 9, -11, -12, 0.07],
  cast: [-12, -8, 38, 27, -8, 39, 0.08],
  reach: [-19, 7, 15, 8, -8, 42, 0],
  spin: [46, -7, 11, 39, -7, 30, 0.13],
  sidestep: [-29, 9, 8, 32, 4, 14, 0.09],
  lunge: [-16, 26, -2, 7, -13, -27, 0],
  cross: [-18, 4, 12, -16, 8, 38, 0],
  flurry: [25, 8, 9, 17, 9, 9, 0],
  tap: [9, 5, 17, 8, 7, 19, 0],
}
const rad = Math.PI / 180
const rests = new WeakMap()
export function motion(h, s, t, clock = t, overlay = false, blend = 1) {
  const { hit, poseEnd } = timing(s)
  if (t < 0 || t > poseEnd) return
  const passive = [1, 3, 5, 9].includes(s.index)
  const a = ramp(t, 0, hit * 0.65),
    b = ramp(t, hit * 0.55, hit + 0.025),
    c = 1 - ramp(t, hit + 0.07, poseEnd)
  const load = a * (1 - b),
    impact = b * c,
    reach = ramp(t, 0, hit) * (1 - ramp(t, hit + 0.04, poseEnd))
  const [twist, pitch, lift, spread, flex, off, hop] = keys[s.pose]
  const strength = blend * (passive ? 0.42 : 0.84)
  // Active skills take the full native leg, cape and two-hand pose. Passive
  // procs accent an ongoing attack instead of resetting its phase.
  if (!overlay && !passive) {
    // Blend the native windup down for short actions, especially the heavy
    // weapons. Cache joint transforms, not the rest pose itself (breathing).
    let rest = rests.get(h)
    if (!rest) {
      rest = capturePose(h)
      rests.set(h, rest)
    } else
      h.joints.forEach((joint, i) => {
        rest[i].p.copy(joint.position)
        rest[i].q.copy(joint.quaternion)
      })
    const contact = JOB[s.job].contact
    // Cubic Hermite segments share a nonzero derivative through impact.
    const follow = poseEnd - hit
    const slope = Math.min(contact / hit, (1.25 - contact) / follow) * 1.42
    const x = t <= hit ? t / hit : (t - hit) / follow
    const u =
      t <= hit
        ? contact * ramp(x, 0, 1) - slope * hit * x * x * (1 - x)
        : contact + (1.25 - contact) * ramp(x, 0, 1) + slope * follow * x * (1 - x) * (1 - x)
    poseHero(h, { t: clock, swing: u })
    blendPose(h, rest, blend * Math.min(0.83, hit * 1.75))
    if (h.details.gear?.flight) h.details.gear.flight.visible = false
  }
  const count = s.id === 88 ? 10 : s.id === 68 ? 8 : 6
  const rapid =
    s.pose === 'flurry'
      ? Math.sin(((t - hit) * Math.PI * 2) / (s.id === 88 ? 0.1 : 0.085)) *
        ramp(t, hit - 0.04, hit) *
        (1 - ramp(t, hit + count * 0.08, poseEnd))
      : 0
  const y = rad * twist * (impact - 0.58 * load) + 0.14 * rapid
  h.body.rotation.y += y * strength
  h.body.rotation.x += rad * pitch * (impact - 0.5 * load) * strength
  h.body.rotation.z += s.lean * (reach - 0.53 * load) * strength
  h.head.rotation.y -= y * 0.56 * strength
  h.head.rotation.z -= s.lean * reach * 0.52 * strength
  h.head.rotation.x -= rad * pitch * impact * 0.45 * strength
  if (!overlay && !passive)
    h.root.position.y += blend * hop * ramp(t, hit * 0.39, hit) * (1 - ramp(t, hit, hit + 0.28))
  for (const { arm, elbow, s: side } of h.arms) {
    const hand = side < 0 ? lift : off
    arm.rotation.x += strength * (-rad * hand * (reach - 0.48 * load) + rapid * side * 0.29)
    arm.rotation.z += strength * side * rad * spread * (impact - 0.38 * load)
    elbow.rotation.x -= strength * (rad * flex * reach + 0.17 * load + side * 0.23 * rapid)
  }
}
