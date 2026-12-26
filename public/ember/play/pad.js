import {relicIcon} from './relic-icons.js'
import {crest,paintRing} from './ultimate-ui.js'
import { HOLD_NAME, cleanHold, nextHold, gravity, toHold, settleHold, stageBox, toStage, shaker, vertical, gesturer, sameGesture } from './pad-hold.js'
import { MOVES } from './legacy/skills.js'
const el = (id) => document.getElementById(id)
const key = location.hash.slice(1)
let ws,
  online = false,
  expired = false,
  enabled = false,
  origin = null,
  latest = null,
  hold = false,
  x = 0,
  z = 0,
  drag = null,
  view = null,
  hold0 = null,
  rel = 0
const screenAngle = () => (((screen.orientation?.angle ?? window.orientation ?? 0) % 360) + 360) % 360
try {
  hold0 = localStorage.getItem('ember-pad-hold')
} catch {}
// 沒選過握法時，照開啟當下的拿法。
let grip = hold0 === null ? cleanHold(screenAngle()) : cleanHold(hold0)
function layout() {
  const box = stageBox(innerWidth, innerHeight, grip, screenAngle())
  rel = box.rel
  const st = document.body.style
  st.setProperty('--w', box.w + 'px')
  st.setProperty('--h', box.h + 'px')
  st.setProperty('--turn', rel + 'deg')
  document.body.classList.toggle('tall', box.h > box.w)
  el('hold').textContent = HOLD_NAME[grip]
}
// 能鎖就請系統鎖住方向（Android 全螢幕）；鎖不了（iPhone）也沒關係，畫面本來就不跟著轉。
async function lock() {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })
    await screen.orientation?.lock?.(grip === 0 ? 'portrait-primary' : grip === 90 ? 'landscape-primary' : 'landscape-secondary')
  } catch {}
  layout()
}
function setGrip(g, keep) {
  grip = cleanHold(g)
  try {
    localStorage.setItem('ember-pad-hold', grip)
  } catch {}
  layout()
  if (!keep) {
    // 換握法後傾斜的基準跟著換，用新握姿重新歸零。
    origin = null
    neutral()
    if (enabled) hint('已改為' + HOLD_NAME[grip] + ' · 以目前握姿歸零')
  }
}
const write = (m) => {
  if (online && ws.readyState === 1) ws.send(JSON.stringify(m))
}
function move(dx, dz) {
  const len = Math.hypot(dx, dz),
    gain = len < 0.18 ? 0 : Math.min(1, (len - 0.18) / 0.82) / len
  x = dx * gain
  z = dz * gain
  el('dot').firstElementChild.style.transform = 'translate(' + x * 7 + 'px,' + z * 7 + 'px)'
}
// 詠唱大招：上下搖晃手機（或按住「詠唱」鈕）。搖晃時傾斜讀數不可靠，送出的移動歸零。
const shake = shaker()
let grav = null,
  shaking = false,
  chantKey = false
const chanting = () => (shaking = shaking && shake(0, performance.now())) || (chantKey && !view?.rescue)
function send(a = false, d = false, s = false) {
  const c = chanting()
  el('chant').classList.toggle('on', c)
  if (!document.hidden && !el('battle').hidden) write({ type: 'pad_input', x: c ? 0 : x, z: c ? 0 : z, a, d, s, hold, c })
}
// 傳承技能：做出這一招的手勢（或按「傳承」鈕）就出招。詠唱搖晃中不算
const flick = gesturer()
window.addEventListener('devicemotion', (e) => {
  const g = e.accelerationIncludingGravity
  if (document.hidden || !g || !Number.isFinite(g.x)) return
  const v = vertical(grav, [g.x, g.y, g.z])
  grav = v.grav
  shaking = shake(v.a, performance.now())
  const sk = view?.skill
  if (!sk?.active || shaking || view.rescue) return
  const move = flick([g.x - grav[0], g.y - grav[1], g.z - grav[2]], grav, e.rotationRate?.alpha || 0, grip, performance.now())
  if (sameGesture(move, sk.move)) send(false, false, true)
})
function neutral() {
  hold = false
  chantKey = false
  drag = null
  move(0, 0)
  write({ type: 'pad_input', x, z, hold: false })
}
function showGauge(m) {
  const label = el('ult').querySelector('span')
  if (!label) return
  view.rescue = m.rescue
  const progress = m.down ? m.revive : m.chant
  el('chant').disabled = !!(m.rescue || m.down)
  el('chant').textContent = m.rescue ? '搖晃救援' : m.down ? '已倒地' : '按住詠唱'
  el('ultBar').classList.toggle('on', !!progress)
  el('ultBar').firstElementChild.style.width = progress * 100 + '%'
  el('ultBar').firstElementChild.style.background = m.rescue || m.down ? '#69ffb0' : ''
  paintRing(el('ult').querySelector('svg'),m)
  showSkill(m.skillCd)
  if (m.rescue || m.down) {
    const remaining = Math.ceil((1-progress)*10)
    label.textContent = progress ? (m.down ? '隊友救援中' : '持續上下搖晃')+' · 剩 '+remaining+' 秒'
      : m.down ? '倒地 · 等待隊友救援' : '上下搖晃 10 秒救援 · 離開或停搖歸零'
    return
  }
  label.textContent = m.ult + (m.chant ? ' 詠唱 '+Math.round(m.chant*100)+'%' : m.ultReady ? ' 就緒 · 上下搖晃手機詠唱' : (m.ultBroken?' 中斷 ':' 冷卻 ')+m.ultCd+' 秒')
}
function showSkill(cd) {
  const sk = view?.skill, b = el('skill')
  b.hidden = !sk
  if (!sk) return
  b.disabled = !sk.active || cd > 0
  b.textContent = sk.name + (sk.active ? (cd > 0 ? ' ' + cd + ' 秒' : ' · ' + MOVES[sk.move]) : ' · 被動')
}
function show(m) {
  neutral()
  view = m
  showSkill(m.skillCd)
  const picking = m.phase === 'levelup'
  el('paused').hidden = !m.paused
  el('pause').hidden = !m.canPause
  el('battle').hidden = picking || !!m.paused
  // 沒按過「校正」的人：一進戰鬥就以當下握姿自動校正一次，不然會站著不能動
  if (!el('battle').hidden && FIGHTING.includes(m.phase) && !manual && !autoZeroed) { autoZeroed = true; origin = null }
  if (['menu', 'lobby', 'defeat', 'victory'].includes(m.phase)) autoZeroed = false // 下一趟旅途再自動校正一次
  el('pick').hidden = !picking || !!m.paused
  el('seat').textContent = '旅人 ' + m.seat
  el('ult').innerHTML = m.ult ? crest(m.race,m.color)+'<span></span>' : ''
  el('chant').disabled = false
  el('chant').textContent = '按住詠唱'
  el('ultBar').classList.remove('on')
  if (m.ult) showGauge(m)
  const over = { defeat: '全隊倒下 · 稍候按攻擊開新旅途', victory: '通關 · 稍候按攻擊再走一趟' }[m.phase]
  if (over || el('hint').dataset.over) el('hint').textContent = over || (enabled ? '傾斜移動，長按連攻' : '傾斜移動；握姿變了請按校正')
  el('hint').dataset.over = over ? 1 : ''
  // 進關卡的確認：請按一下校正（按過就顯示已確認）
  el('zero').classList.toggle('ask', !!m.ask)
  if (m.ask) hint('請按一下「校正」確認手把')
  else if (m.ready) hint('手把已確認 · 傾斜移動')
  const cards = el('cards'),
    pass = el('pass')
  cards.replaceChildren()
  pass.hidden = true
  if (m.paused || !picking) return
  el('title').textContent = m.title || '等待同伴'
  el('note').textContent = m.note || '選擇完成'
  for (const c of m.cards || []) {
    const button = c.pass ? pass : document.createElement('button')
    button.hidden = false
    button.disabled = !!c.locked
    if (c.pass) button.textContent = c.name
    else {
      const name = document.createElement('b'),
        text = document.createElement('span')
      name.textContent = c.name
      if(c.gear)name.insertAdjacentHTML('afterbegin',relicIcon(c.gear))
      text.textContent = c.desc + (c.locked ? ' · ' + c.locked : '')
      button.append(name, text)
      cards.append(button)
    }
    button.onclick = () => {
      if (view !== m) return
      write({ type: 'pad_pick', idx: c.idx, token: m.token })
      for (const b of el('pick').querySelectorAll('button')) b.disabled = true
    }
  }
  el('stage').scrollTop = 0
}
function connect() {
  ws = new WebSocket(new URL('../../ws', import.meta.url).href.replace(/^http/, 'ws'))
  ws.onopen = () => ws.send(JSON.stringify({ type: 'pad_join', key }))
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data)
    if (m.type === 'pad_view') {
      if (!m.gauge) show(m)
      else if (view?.token === m.token) showGauge(m.gauge)
    }
    if (m.type === 'online') {
      online = true
      el('link').textContent = '已連線'
    }
    if (m.type === 'expired') {
      expired = true
      el('link').textContent = '請重新掃碼'
      ws.close()
    }
  }
  ws.onclose = () => {
    online = false
    show({ phase: 'menu', seat: '—' })
    if (!expired) {
      el('link').textContent = '重新連線中'
      setTimeout(connect, 1400)
    }
  }
}
connect()
setInterval(() => send(), 50)
// 畫面大小固定（使用者指定）：連點兩下、雙指縮放都不能把手把放大，否則按鈕位置會跑掉。
// CSS 的 touch-action 與 viewport 設定之外，這裡再擋一層給不理會那些設定的瀏覽器（iPhone Safari）。
{
  let lastTap = 0
  // 很快的第二下：取消瀏覽器的放大，按鈕的點擊照樣補送（選卡、暫停等用 click 的按鈕不會漏掉）
  document.addEventListener('touchend', (e) => {
    const now = e.timeStamp, quick = now - lastTap < 400
    lastTap = now
    if (!quick || !e.cancelable) return
    e.preventDefault()
    const b = e.target.closest?.('button')
    if (b && !b.disabled) b.click()
  }, { passive: false })
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 && e.cancelable) e.preventDefault() }, { passive: false })
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false })
  addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault() }, { passive: false })
}
for (const id of ['pause', 'pausePick', 'resume']) {
  el(id).onclick = () => {
    if (view?.canPause) write({ type: 'pad_pause', token: view.token })
  }
}
el('attack').onpointerdown = (e) => {
  e.currentTarget.setPointerCapture(e.pointerId)
  hold = true
  send(true)
}
el('attack').onlostpointercapture = () => {
  hold = false
  send()
}
el('dodge').onpointerdown = () => send(false, true)
el('skill').onpointerdown = () => send(false, false, true)
el('chant').onpointerdown = (e) => {
  chantKey = true
  send()
  e.currentTarget.setPointerCapture(e.pointerId)
}
el('chant').onpointerup = el('chant').onpointercancel = () => {
  chantKey = false
  send()
}
el('chant').onlostpointercapture = () => {
  chantKey = false
  send()
}
document.addEventListener('visibilitychange', neutral)
window.addEventListener('blur', neutral)
const hint = (t) => (el('hint').textContent = t)
// 自動啟用體感：不必先按「校正」。Android 一載入就啟用；iPhone 的感測器授權一定要由觸控觸發，所以掛在第一次碰到畫面時
const FIGHTING = ['intro', 'fight', 'clear']
let manual = false, autoZeroed = false, asking = false
async function autoStart() {
  if (enabled || asking || !isSecureContext || !window.DeviceOrientationEvent) return
  asking = true
  try {
    if (DeviceOrientationEvent.requestPermission && (await DeviceOrientationEvent.requestPermission()) !== 'granted') return
    await window.DeviceMotionEvent?.requestPermission?.().catch(() => {})
    if (!enabled) { enabled = true; origin = null } // 下一筆感測資料當作原點
  } catch {} finally { asking = false }
}
if (!window.DeviceOrientationEvent?.requestPermission) autoStart()
document.addEventListener('pointerdown', (e) => { if (!e.target.closest?.('#zero')) autoStart() }, true)
function calibrate() {
  neutral()
  // 橫拿時用重力確認機頂朝哪一邊，方向才不會左右相反。
  const real = settleHold(latest, grip)
  if (real !== grip) setGrip(real, true)
  origin = latest && toHold(latest, grip)
  write({ type: 'pad_zero' })
  hint(origin ? '已校正（' + HOLD_NAME[grip] + '）· 傾斜移動，長按連攻' : '保持握姿，等待感測器')
  setTimeout(() => {
    if (!origin) hint('無感測資料，可拖曳空白處移動')
  }, 2400)
}
el('hold').onclick = () => {
  setGrip(nextHold(grip))
  lock()
}
el('zero').onclick = async () => {
  manual = true
  lock()
  try {
    if (!isSecureContext || !window.DeviceOrientationEvent) throw Error()
    if (
      !enabled &&
      DeviceOrientationEvent.requestPermission &&
      (await DeviceOrientationEvent.requestPermission()) !== 'granted'
    )
      throw Error()
    // iPhone 的搖晃感測要另外授權；拒絕時仍可按住「詠唱」鈕
    if (!enabled) await window.DeviceMotionEvent?.requestPermission?.().catch(() => {})
    enabled = true
    calibrate()
  } catch {
    neutral()
    write({ type: 'pad_zero' })
    hint('體感需 HTTPS 與授權，可拖曳空白處移動')
  }
}
// 系統轉了畫面也只重新排版：內容與傾斜方向都跟握法，不必重新校正。
for (const ev of ['resize', 'orientationchange']) window.addEventListener(ev, layout)
screen.orientation?.addEventListener?.('change', layout)
document.addEventListener('fullscreenchange', layout)
layout()
window.addEventListener('deviceorientation', (e) => {
  if (document.hidden || !Number.isFinite(e.gamma) || !Number.isFinite(e.beta)) return
  latest = gravity(e.beta, e.gamma)
  if (!enabled) return
  const now = toHold(latest, grip)
  if (!origin) {
    origin = now
    hint((manual ? '已校正（' : '已自動校正（') + HOLD_NAME[grip] + '）· 傾斜移動，握姿變了請按校正')
  }
  if (!drag && !el('battle').hidden) move((now[0] - origin[0]) / 0.29, (now[1] - origin[1]) / 0.29)
})
// The empty space doubles as a fallback for browsers without motion permission.
el('battle').onpointerdown = (e) => {
  if (e.target.closest('button') || drag) return
  drag = e
  el('battle').setPointerCapture(e.pointerId)
}
el('battle').onpointermove = (e) => {
  if (drag?.pointerId === e.pointerId)
    move(...toStage((e.clientX - drag.clientX) / 55, (e.clientY - drag.clientY) / 55, rel))
}
el('battle').onlostpointercapture = (e) => {
  if (drag?.pointerId === e.pointerId) {
    drag = null
    move(0, 0)
    send()
  }
}
