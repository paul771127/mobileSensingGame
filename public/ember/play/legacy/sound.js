// Ten 1.25 s mono cues per class. Shared by combat and the audition page.
const banks = new Map()
export function prepare(ctx, job) {
  if (!banks.has(job)) {
    const url = new URL('./job-' + job + '.wav', import.meta.url)
    banks.set(
      job,
      fetch(url)
        .then((r) => {
          if (!r.ok) throw Error(r.status)
          return r.arrayBuffer()
        })
        .then((b) => ctx.decodeAudioData(b))
        .catch((err) => {
          banks.delete(job)
          console.warn('傳承音效', err)
          return null
        }),
    )
  }
  return banks.get(job)
}
export function cue(ctx, destination, s, lv, delay = 0) {
  let stopped = false
  const at = ctx.currentTime + delay,
    nodes = []
  prepare(ctx, s.job).then((buffer) => {
    if (!buffer || stopped) return
    const play = (offset, gain, rate) => {
      const start = at + offset,
        skip = Math.max(0, ctx.currentTime - start) * rate
      if (skip > 0.28) return
      const source = ctx.createBufferSource(),
        vol = ctx.createGain()
      source.buffer = buffer
      source.playbackRate.value = rate
      vol.gain.value = gain
      source.connect(vol).connect(destination)
      source.onended = () => {
        source.disconnect()
        vol.disconnect()
      }
      nodes.push(source)
      source.start(Math.max(start, ctx.currentTime), s.index * 1.25 + skip, 1.25 - skip)
    }
    play(0, 0.67, 1)
    if (lv >= 3) play(0.083, 0.135, 1.26)
    if (lv === 5) play(0.177, 0.119, 1.5)
  })
  return () => {
    stopped = true
    for (const node of nodes) node.stop()
  }
}
