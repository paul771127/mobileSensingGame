import { speakerAt } from './dialogue.js'
import { ramp } from '../../kit.js'
import { REALMS } from '../sim.js'
export function caption(shot, t, who, line, title) {
  const beat = speakerAt(shot, t)
  if (line.textContent !== beat.line) {
    who.textContent = beat.who
    line.textContent = beat.line
    who.style.color = beat.who === '你' ? '#98e1ff' : beat.who === '無名旅人' ? '#aaffed' : '#ffce78'
    if (title)
      title.textContent =
        (shot.id.includes('-') ? REALMS[shot.realm].name + ' ・ ' : '') +
        shot.title +
        '　' +
        (beat.index + 1) +
        ' / ' +
        beat.count
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      line.animate(
        [
          { opacity: 0.35, transform: 'translateY(4px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 185 },
      )
  }
}
export function cameraFor(camera, shot, t) {
  const { index, elapsed } = speakerAt(shot, t)
  const target = (i) => {
    const name = shot.lines[i][0]
    if (shot.id === 'wake') return name === '你' ? -0.22 : -0.63
    if (name === '燈璃' && shot.id !== 'last') return -0.28
    return name === '無名旅人' || (shot.boss && name === shot.who) ? 0.24 : 0
  }
  const a = target(Math.max(0, index - 1)),
    pan = a + (target(index) - a) * ramp(elapsed, 0, 0.75)
  const distance = Math.max(shot.boss ? 7.52 : shot.id === 'wake' ? 5.3 : 6.15, 6.62 / camera.aspect)
  camera.position.set(0.24 * Math.sin(t * 0.36), 2.36, distance + 0.34 * Math.exp(-t * 0.57))
  camera.lookAt(pan, shot.id === 'wake' ? 1.45 : 1.19, 0)
}
