// One director per client. Network and local games feed this the same snapshots.
// Thresholds use normalized animation time, so cancelling an attack also cancels its release.
// Order: 劍士 重錘衛 星術師 槍騎士 雙刃客 鳴鈴師 拳鬥士 御風使 機弩手 盾衛 煉金師 輪刃使
const grips = [
  'swordGrip',
  'hammerLift',
  'starGather',
  'spearGrip',
  'twinDraw',
  'bellLift',
  'fistCoil',
  'fanOpen',
  'bowLatch',
  'shieldRaise',
  'flaskShake',
  'glaiveGrip',
]
const releases = [
  'swordCut',
  'hammerFall',
  null,
  'spearThrust',
  'twinCut',
  null,
  'fistRush',
  'fanGust',
  'bowFire',
  'shieldDrive',
  null,
  'glaiveSpin',
]
const impacts = [
  'swordHit',
  'hammerHit',
  'starHit',
  'spearHit',
  'twinHit',
  'bellHit',
  'fistHit',
  'fanHit',
  'bowHit',
  'shieldHit',
  'flaskHit',
  'glaiveHit',
]
const thresholds = [0.313, 0.315, 0, 0.295, 0.24, 0, 0.36, 0.39, 0.386, 0.45, 0, 0.365]
const enemyCues = {
  mark: 'bladeWarn',
  thrust: 'dash',
  cut: 'bladeWarn',
  leap: 'rush',
  surge: 'leaves',
  spit: 'kindle',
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
  cut: 'fan',
  surge: 'splash',
  ring: 'splash',
  dodge: 'dodge',
  cast: 'starCast',
  toss: 'flaskToss',
  flask: 'shatter',
  bloom: 'bud',
  catch: 'catch',
  split: 'split',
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
const rulers = ['saint', 'tengu', 'dragon', 'raksha', 'queen', 'oracle', 'fox', 'eclipse']
export function trackFor(i, boss) {
  return i === 0 ? (boss ? 'saint' : 'courtyard') : (boss ? 'boss' : 'field') + (i + 1)
}
export function createDirector(play, music) {
  let previous,
    ended = false
  return function update(s) {
    if (!s || !rulers[s.realmIndex] || s.phase === 'lobby') {
      previous = null
      ended = false
      music(null)
      return
    }
    const fresh =
      !previous ||
      previous.journeyId !== s.journeyId ||
      previous.realmIndex !== s.realmIndex ||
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
        case 'chime':
          play('bellRing', x)
          if (e.protect) cue = 'parry'
          break
        case 'wild':
          cue = e.cue
          break
        case 'buff':
          if (e.pickup) cue = 'pickup'
          else if (e.what === 'guard') cue = 'parry'
          else if (['berry', 'tide'].includes(e.what)) cue = e.what
          break
        case 'perfect':
          if (players.get(e.id)?.race === 4) cue = 'snow'
          break
        case 'bonk':
          if (e.wall) cue = 'wall'
          break
        case 'phase':
          if (rulers.indexOf(e.type) >= 3) cue = e.type + 'Phase'
          break
        case 'cut':
          if (e.beam) cue = e.fx?.startsWith('ice') ? 'ice' : 'ray'
          break
        case 'slash':
          if (e.rift) cue = 'rift'
          break
        case 'slam':
          cue = e.foe
            ? { blade: 'blade', lantern: 'lantern', meteor: 'rift' }[e.fx] || 'leafHit'
            : 'quake'
          break
        case 'die':
          ended ||= e.type === rulers[s.realmIndex]
          cue =
            e.type === 'core'
              ? 'coreBreak'
              : e.type === rulers[s.realmIndex]
                ? 'saintDown'
                : 'vanish'
          break
        case 'clear':
          cue = e.realmDone ? 'victory' : 'clear'
          break
      }
      if (cue) play(cue, x, gain)
    }
    if (
      s.phase === 'defeat' ||
      s.phase === 'victory' ||
      (s.boss && ['levelup', 'clear'].includes(s.phase))
    )
      ended = true
    music(
      ended ? null : trackFor(s.realmIndex, s.boss),
      s.phase === 'levelup' || s.phase === 'clear' ? 0.39 : 1,
    )
    for (const p of s.players) {
      const release = releases[p.job],
        threshold = thresholds[p.job]
      const last = previous?.players.find((a) => a.id === p.id)?.swing ?? -1
      if (p.job === 4 && p.swing >= 0.536 && last < 0.536) play('twinCut', p.x, 0.86)
      if (release && p.swing >= threshold && (last < threshold || p.swing < last - 0.17))
        play(release, p.x)
    }
    for (const e of s.enemies) {
      const old = previous?.enemies.find((a) => a.id === e.id)
      const first = !old || old.state !== e.state || e.t < old.t - 0.04 || old.dur !== e.dur
      if (first && enemyCues[e.state] && e.t < 0.26)
        play(enemyCues[e.state], e.x, e.type === 'imp' ? 0.57 : 0.82)
      if (e.go && !old?.go) play('dash', e.x)
    }
    for (const shot of s.shots) {
      if (shot.kind === 'frost' && !previous?.shots.some((a) => a.id === shot.id))
        play('frost', shot.x)
      if (shot.kind === 'ember' && !previous?.shots.some((a) => a.id === shot.id))
        play('fireball', shot.x)
    }
    previous = s
  }
}
