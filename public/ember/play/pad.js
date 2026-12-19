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
  view = null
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
function send(a = false, d = false) {
  if (!document.hidden && !el('battle').hidden) write({ type: 'pad_input', x, z, a, d, hold })
}
function neutral() {
  hold = false
  drag = null
  move(0, 0)
  write({ type: 'pad_input', x, z, hold: false })
}
function show(m) {
  neutral()
  view = m
  const picking = m.phase === 'levelup'
  el('paused').hidden = !m.paused
  el('pause').hidden = !m.canPause
  el('battle').hidden = picking || !!m.paused
  el('pick').hidden = !picking || !!m.paused
  el('seat').textContent = '旅人 ' + m.seat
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
  window.scrollTo(0, 0)
}
function connect() {
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host)
  ws.onopen = () => ws.send(JSON.stringify({ type: 'pad_join', key }))
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data)
    if (m.type === 'pad_view') show(m)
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
document.addEventListener('visibilitychange', neutral)
window.addEventListener('blur', neutral)
const hint = (t) => (el('hint').textContent = t)
function calibrate() {
  neutral()
  origin = latest
  write({ type: 'pad_zero' })
  hint(origin ? '已校正 · 傾斜移動，長按連攻' : '保持握姿，等待感測器')
  setTimeout(() => {
    if (!origin) hint('無感測資料，可拖曳空白處移動')
  }, 2400)
}
el('zero').onclick = async () => {
  try {
    if (!isSecureContext || !window.DeviceOrientationEvent) throw Error()
    if (
      !enabled &&
      DeviceOrientationEvent.requestPermission &&
      (await DeviceOrientationEvent.requestPermission()) !== 'granted'
    )
      throw Error()
    enabled = true
    calibrate()
  } catch {
    neutral()
    write({ type: 'pad_zero' })
    hint('體感需 HTTPS 與授權，可拖曳空白處移動')
  }
}
window.addEventListener('orientationchange', () => {
  latest = origin = null
  neutral()
  if (enabled) hint('旋轉螢幕後請重新校正')
})
window.addEventListener('deviceorientation', (e) => {
  if (document.hidden || !Number.isFinite(e.gamma) || !Number.isFinite(e.beta)) return
  const rad = Math.PI / 180,
    a = (screen.orientation?.angle ?? window.orientation ?? 0) * rad
  const dx = Math.sin(e.gamma * rad) * Math.cos(e.beta * rad),
    dz = Math.sin(e.beta * rad)
  latest = [dx * Math.cos(a) + dz * Math.sin(a), dz * Math.cos(a) - dx * Math.sin(a)]
  if (!enabled) return
  if (!origin) {
    origin = latest
    hint('已校正 · 傾斜移動，長按連攻')
  }
  if (!drag && !el('battle').hidden) move((latest[0] - origin[0]) / 0.29, (latest[1] - origin[1]) / 0.29)
})
// The empty space doubles as a fallback for browsers without motion permission.
el('battle').onpointerdown = (e) => {
  if (e.target.closest('button') || drag) return
  drag = e
  el('battle').setPointerCapture(e.pointerId)
}
el('battle').onpointermove = (e) => {
  if (drag?.pointerId === e.pointerId)
    move((e.clientX - drag.clientX) / 55, (e.clientY - drag.clientY) / 55)
}
el('battle').onlostpointercapture = (e) => {
  if (drag?.pointerId === e.pointerId) {
    drag = null
    move(0, 0)
    send()
  }
}
