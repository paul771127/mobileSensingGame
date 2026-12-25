import {cue, prepare} from '../legacy/sound.js'
import { cues } from './cues.js'
import { createDirector, trackFor } from './director.js'

const levels = { music: 48, fx: 74, muted: false }
const key = 'ember-audio-v1'
try {
  const saved = JSON.parse(localStorage.getItem(key))
  for (const k of ['music', 'fx'])
    if (Number.isFinite(saved?.[k])) levels[k] = Math.max(0, Math.min(100, saved[k]))
  levels.muted = saved?.muted === true
} catch {}
const buffers = new Map(),
  pending = new Map(),
  recent = new Map(),
  voices = new Set()
let ctx,
  master,
  bgm,
  fx,
  active,
  wanted,
  attenuation = 1,
  failed = false
const fixed = new Set(['victory', 'clear', 'defeat', 'click', 'level'])
const priorities = new Set([
  ...fixed,
  'roar',
  'saintDown',
  'dashWarn',
  'bladeWarn',
  'warn',
  'leaves',
  'perfect',
])
function load(id) {
  if (!ctx || pending.has(id) || buffers.has(id)) return
  const url = new URL(id === 'cues' || id === 'ultimates' ? id + '.wav' : id + '.mp3', import.meta.url)
  const request = fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error(r.statusText)
      return r.arrayBuffer()
    })
    .then((data) => ctx.decodeAudioData(data))
    .then((buf) => {
      // Bound decoded PCM memory on phones. A playing source retains its own buffer.
      buffers.set(id, buf)
      const songs = [...buffers.keys()].filter((k) => k !== 'cues' && k !== 'ultimates')
      if (songs.length > 2) buffers.delete(songs.find((k) => k !== (interlude?.name || wanted) && k !== id))
      if (id === (interlude?.name || wanted)) switchTrack()
    })
    .catch((error) => {
      console.warn('旅途音訊載入失敗', id, error)
      failed = true
    })
    .finally(() => pending.delete(id))
  pending.set(id, request)
}
function gainNode(target, value) {
  const node = ctx.createGain()
  node.gain.value = value
  node.connect(target)
  return node
}
let paused = false
function unlock() {
  if (paused) return
  if (!ctx) {
    try {
      ctx = new AudioContext({ latencyHint: 'interactive' })
      const limit = ctx.createDynamicsCompressor()
      limit.threshold.value = -9
      limit.ratio.value = 10
      limit.attack.value = 0.003
      limit.release.value = 0.17
      limit.connect(ctx.destination)
      master = gainNode(limit, levels.muted ? 0 : 0.89)
      bgm = gainNode(master, levels.music * 0.0065 * attenuation)
      fx = gainNode(master, levels.fx * 0.0082)
    } catch {
      ctx = null
      return
    }
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {})
  if (!levels.muted) {
    load('cues')
    load('ultimates')
    load(wanted || 'courtyard')
  }
}
function save() {
  try {
    localStorage.setItem(key, JSON.stringify(levels))
  } catch {}
  if (!ctx) return
  master.gain.setTargetAtTime(levels.muted ? 0 : 0.89, ctx.currentTime, 0.014)
  bgm.gain.setTargetAtTime(levels.music * 0.0065 * attenuation, ctx.currentTime, 0.03)
  fx.gain.setTargetAtTime(levels.fx * 0.0082, ctx.currentTime, 0.03)
}
function switchTrack() {
  const selection = interlude?.name || wanted
  if (!ctx || active?.name === selection) return
  const at = ctx.currentTime
  if (active) {
    const { source, node } = active
    node.gain.cancelScheduledValues(at)
    node.gain.setTargetAtTime(0, at, 0.22)
    source.stop(at + 1.2)
    active = null
  }
  if (!selection || !buffers.has(selection)) return
  const source = ctx.createBufferSource(),
    node = gainNode(bgm, 0)
  source.buffer = buffers.get(selection)
  source.loop = true
  source.connect(node)
  source.onended = () => {
    source.disconnect()
    node.disconnect()
  }
  source.start(at)
  node.gain.setTargetAtTime(1, at, 0.21)
  active = { source, node, name: selection }
}
function music(name, volume = 1) {
  if (attenuation !== volume) {
    attenuation = volume
    if (ctx) bgm.gain.setTargetAtTime(levels.music * 0.0065 * volume, ctx.currentTime, 0.18)
  }
  if (name === wanted) return
  wanted = name
  if (name && !levels.muted) load(name)
  switchTrack()
}
function play(id, x = 0, strength = 1) {
  if (!ctx || levels.muted || !levels.fx || document.hidden || !buffers.has('cues') || !cues[id])
    return
  const now = ctx.currentTime,
    important = priorities.has(id)
  // Coalesce simultaneous splash damage and duplicate telegraphs without muting other weapons.
  if (
    now - (recent.get(id) ?? -1) < (id === 'click' ? 0.038 : 0.069) ||
    (!important && voices.size >= 14)
  )
    return
  recent.set(id, now)
  const [offset, duration] = cues[id]
  const source = ctx.createBufferSource(),
    gain = gainNode(fx, (strength * (important ? 0.83 : 0.7)) / Math.sqrt(1 + voices.size * 0.09))
  const pan = ctx.createStereoPanner()
  pan.pan.value = Math.max(-0.66, Math.min(0.66, x * 0.103))
  source.buffer = buffers.get('cues')
  source.playbackRate.value = fixed.has(id) ? 1 : 0.966 + Math.random() * 0.068
  source.connect(pan).connect(gain)
  source.onended = () => {
    voices.delete(source)
    source.disconnect()
    gain.disconnect()
    pan.disconnect()
  }
  voices.add(source)
  source.start(now, offset, duration)
}
const direct = createDirector(play, music)
// One shared fire bed, even if all four alchemists throw at once.
let fire
function burning(active) {
  if (!ctx || !buffers.has('cues') || !!fire === active) return
  const now = ctx.currentTime
  if (!active) {
    fire.gain.gain.setTargetAtTime(0, now, 0.035)
    fire.source.stop(now + 0.16)
    fire = null
    return
  }
  const source = ctx.createBufferSource(),
    gain = gainNode(fx, 0.21)
  const [offset, duration] = cues.burn
  source.buffer = buffers.get('cues')
  source.loop = true
  source.loopStart = offset
  source.loopEnd = offset + duration
  source.connect(gain)
  source.onended = () => {
    source.disconnect()
    gain.disconnect()
  }
  source.start(now, offset)
  fire = { source, gain }
}
// One shared two-second loop. Follow snapshots so reconnects and dodge cancels also work.
let chorus
function ultimateSound(s) {
  const bank = buffers.get('ultimates')
  if (!ctx || !bank) return
  const now = ctx.currentTime
  const charge = s?.phase === 'fight' ? Math.max(0, ...s.players.map(p => p.chant || 0)) : 0
  function voice(slot, level) {
    const source = ctx.createBufferSource(), node = gainNode(fx, level)
    source.buffer = bank
    source.connect(node)
    source.onended = () => { source.disconnect(); node.disconnect() }
    if (slot === 0) {
      source.loop = true
      source.loopEnd = 2
      source.start(now)
    } else source.start(now, slot * 2, 2)
    return {source,node}
  }
  if (charge) {
    chorus ??= voice(0, 0)
    chorus.source.playbackRate.setTargetAtTime(.9 + charge * .36, now, .06)
    chorus.node.gain.setTargetAtTime(.16 + charge * .23, now, .05)
  } else if (chorus) {
    chorus.node.gain.setTargetAtTime(0, now, .018)
    chorus.source.stop(now + .1)
    chorus = null
  }
  if (levels.muted || document.hidden) return
  const slots = new Set()
  for (const e of s?.events || []) {
    if (e.k === 'ult') slots.add(2 + e.race)
    if (e.k === 'chant' && e.what === 'break') slots.add(1)
  }
  for (const slot of slots) voice(slot, .78 / Math.sqrt(slots.size))
}
export function legacySound(s,lv,delay) {
  if (ctx && !levels.muted && !document.hidden) return cue(ctx,fx,s,lv,delay)
}
export function soundtrack(s) {
  if (paused !== !!s?.paused) {
    paused = !!s?.paused
    if (ctx && !document.hidden) (paused ? ctx.suspend() : ctx.resume()).catch(() => {})
  }
  if (paused) return
  if(ctx && !levels.muted && s?.phase==='intro') {
    for(const p of s.players) if(p.job>=0) prepare(ctx,p.job)
  }
  ultimateSound(s)
  burning(s?.phase === 'fight' && !!s.zones?.some((z) => z.kind === 'fire'))
  if (s && s.stage === s.stages - 2 && !levels.muted && !failed) load(trackFor(s.realmIndex, true))
  direct(s)
}
export function rewardSound(award = false) {
  play(award ? 'award' : 'purchase')
}
export function installSound() {
  const panel = document.querySelector('#sound'),
    mute = document.querySelector('#mute')
  panel.ontoggle = () => {
    if (!panel.open && panel.contains(document.activeElement)) document.activeElement.blur()
  }
  const refresh = () => {
    mute.textContent = levels.muted ? '開啟聲音' : '全部靜音'
    panel
      .querySelector('summary')
      .setAttribute('aria-label', levels.muted ? '聲音設定，已靜音' : '聲音設定')
    panel.classList.toggle('silent', levels.muted)
  }
  refresh()
  for (const id of ['music', 'fx']) {
    const slider = panel.querySelector('[name=' + id + ']')
    slider.value = levels[id]
    slider.oninput = () => {
      levels[id] = Number(slider.value)
      save()
    }
    if (id === 'fx') slider.onchange = () => play('click')
  }
  mute.onclick = () => {
    levels.muted = !levels.muted
    unlock()
    save()
    refresh()
  }
  document.addEventListener(
    'pointerdown',
    (e) => {
      unlock()
      if (!panel.contains(e.target)) panel.open = false
    },
    true,
  )
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') panel.open = false
      if (!e.repeat) unlock()
    },
    true,
  )
  document.addEventListener(
    'click',
    (e) => {
      if (e.target.closest('button,summary') && !e.target.closest('#touch')) play('click', 0, 0.55)
    },
    true,
  )
  document.addEventListener('visibilitychange', () => {
    if (ctx) (paused || document.hidden ? ctx.suspend() : ctx.resume()).catch(() => {})
  })
}

// Temporary score for cutscenes. The battle director keeps tracking changes underneath.
let interlude
export function storyBus(track) {
  unlock()
  if (!ctx) return null
  const token = {}
  interlude = {token, name: '../story/' + track}
  load(interlude.name)
  switchTrack()
  return {ctx, fx, release() {
    if (interlude?.token !== token) return
    interlude = null
    if (wanted) load(wanted)
    switchTrack()
  }}
}
