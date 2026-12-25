import { ramp } from '../../kit.js'
import { scores, timing } from './score.js'
import { effect } from './effects.js'
import { motion } from './motion.js'
export function legacyArt(scene, sound) {
  const live = []
  function event(e) {
    if (e.k !== 'legacy' || !Number.isInteger(e.skill)) return
    const s = scores[e.skill]
    if (!s || !Number.isFinite(e.x) || !Number.isFinite(e.z)) return
    const lv = Math.max(1, Math.min(5, Math.trunc(e.level) || 1))
    const times = timing(s)
    const age = e.contact ? times.hit : 0
    live.push({
      id: e.id,
      s,
      lv,
      times,
      age,
      start: age,
      fx: effect(scene, s, lv, e),
      stop: sound?.(s, lv, times.hit - age),
    })
  }
  function draw(dt) {
    for (let i = live.length - 1; i >= 0; i--) {
      const a = live[i]
      a.age += dt
      if (a.age >= a.times.end) {
        a.fx.dispose()
        live.splice(i, 1)
      } else a.fx.draw(a.age)
    }
  }
  function pose(hero, p, t) {
    if (!['idle', 'attack', 'legacy'].includes(p.state)) return
    for (let i = live.length - 1; i >= 0; i--) {
      const a = live[i]
      if (a.id === p.id && a.s.job === p.job && a.age < a.times.poseEnd) {
        // Late (already hit) packets start the flash immediately. Blend the
        // skeleton from the current stance instead of jumping to full extension.
        const blend = a.start ? ramp(a.age - a.start, 0, 0.09) : 1
        motion(hero, a.s, a.age, t, p.state === 'attack' || p.gait > 0.12, blend)
        return
      }
    }
  }
  return {
    event,
    draw,
    pose,
    clear() {
      for (const a of live) {
        a.stop?.()
        a.fx.dispose()
      }
      live.length = 0
    },
  }
}
