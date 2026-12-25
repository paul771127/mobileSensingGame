import { storyBus } from '../audio/mixer.js'
const cues = [
  'voice',
  'silk',
  'eclipse',
  'break',
  'open',
  'flip',
  'legend',
  'level',
  'shard',
  'fade',
  'free',
  'king',
]
let bank
export function score(track) {
  const bus = storyBus(track)
  if (!bus) return { cue() {}, close() {} }
  const { ctx, fx } = bus,
    volume = ctx.createGain()
  volume.connect(fx)
  let closed = false
  bank ??= fetch(new URL('./chimes.wav', import.meta.url))
    .then((r) => r.arrayBuffer())
    .then((b) => ctx.decodeAudioData(b))
    .catch(() => {
      bank = null
    })
  return {
    cue(name, rate = 1, level = 0.67) {
      const i = cues.indexOf(name),
        start = ctx.currentTime
      if (i < 0 || closed || !bank) return
      bank.then((buffer) => {
        if (!buffer || closed || ctx.currentTime - start > 0.55) return
        const src = ctx.createBufferSource(),
          gain = ctx.createGain()
        src.buffer = buffer
        src.playbackRate.value = rate
        gain.gain.value = level
        src.connect(gain).connect(volume)
        src.start(0, i * 2, 2)
      })
    },
    close() {
      closed = true
      bus.release()
      volume.gain.setTargetAtTime(0, ctx.currentTime, 0.034)
      setTimeout(() => volume.disconnect(), 220)
    },
  }
}
