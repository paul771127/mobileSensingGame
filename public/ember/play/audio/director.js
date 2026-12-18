// One director per client. Network and local games feed this the same snapshots.
// Thresholds use normalized animation time, so cancelling an attack also cancels its release.
const grips = ['swordGrip', 'hammerLift', 'starGather', 'spearGrip']
const releases = ['swordCut', 'hammerFall', null, 'spearThrust']
const impacts = ['swordHit', 'hammerHit', 'starHit', 'spearHit']
const enemyCues = {
  spawn: 'spawn',
  aim: 'warn',
  charge: 'rush',
  windup: 'warn',
  lunge: 'snap',
  cast: 'kindle',
  fan: 'bladeWarn',
  dash: 'dashWarn',
  rain: 'leaves',
}
const common = {
  dodge: 'dodge',
  cast: 'starCast',
  burst: 'splash',
  block: 'block',
  down: 'down',
  bonk: 'bonk',
  perfect: 'perfect',
  buff: 'buff',
  revive: 'level',
  level: 'level',
  picked: 'buff',
  slash: 'fan',
  roar: 'roar',
  defeat: 'defeat',
  victory: 'victory',
}
export function createDirector(play, music) {
  let previous,
    ended = false
  return function update(s) {
    if (!s || s.realmIndex !== 0 || s.phase === 'lobby') {
      previous = null
      ended = false
      music(null)
      return
    }
    const fresh =
      !previous ||
      previous.journeyId !== s.journeyId ||
      previous.stage !== s.stage ||
      s.time < previous.time ||
      (previous.phase === 'defeat' && s.phase === 'intro')
    if (fresh) {
      previous = null
      ended = false
    }
    const players = new Map(s.players.map((p) => [p.id, p]))
    for (const e of s.events) {
      const x = e.x ?? players.get(e.id)?.x ?? 0
      let cue = common[e.k],
        gain = 1
      switch (e.k) {
        case 'swing':
          cue = grips[e.job]
          gain = 0.67
          break
        case 'hit':
          cue = e.who === 'p' ? 'hurt' : (impacts[e.job] ?? 'block')
          gain = e.crit ? 1.18 : 1
          break
        case 'slam':
          cue = e.foe ? 'leafHit' : 'quake'
          break
        case 'die':
          ended ||= e.type === 'saint'
          cue = e.type === 'saint' ? 'saintDown' : 'vanish'
          break
        case 'clear':
          cue = e.realmDone ? 'victory' : 'clear'
          break
      }
      if (cue) play(cue, x, gain)
    }
    if (s.phase === 'defeat' || s.phase === 'victory' || (s.boss && ['levelup', 'clear'].includes(s.phase)))
      ended = true
    music(
      ended ? null : s.boss ? 'saint' : 'courtyard',
      s.phase === 'levelup' || s.phase === 'clear' ? 0.39 : 1,
    )
    for (const p of s.players) {
      const release = releases[p.job],
        threshold = [0.313, 0.315, 0, 0.295][p.job]
      const last = previous?.players.find((a) => a.id === p.id)?.swing ?? -1
      if (release && p.swing >= threshold && (last < threshold || p.swing < last - 0.17)) play(release, p.x)
    }
    for (const e of s.enemies) {
      const old = previous?.enemies.find((a) => a.id === e.id)
      const first = !old || old.state !== e.state || e.t < old.t - 0.04 || old.dur !== e.dur
      if (first && enemyCues[e.state] && e.t < 0.26)
        play(enemyCues[e.state], e.x, e.type === 'imp' ? 0.57 : 0.82)
      if (e.go && !old?.go) play('dash', e.x)
    }
    for (const shot of s.shots) {
      if (shot.kind === 'ember' && !previous?.shots.some((a) => a.id === shot.id)) play('fireball', shot.x)
    }
    previous = s
  }
}
