const el = (id) => document.getElementById(id)
const stick = el('stick'),
  hint = el('hint'),
  sense = el('sense')
const key = location.hash.slice(1)
let ws,
  enabled = false,
  zero = null,
  tilt = [0, 0],
  finger = null,
  hold = false,
  lastSwing = 0,
  expired = false
function connect() {
  const socket = (ws = new WebSocket(
    (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host,
  ))
  socket.onopen = () => socket.send(JSON.stringify({ type: 'pad_join', key }))
  socket.onmessage = ({ data }) => {
    expired = JSON.parse(data).type === 'expired'
    el('link').textContent = expired ? '配對無效，請重新掃碼' : '已連線'
    if (expired) socket.close()
  }
  socket.onclose = () => {
    if (!expired) {
      el('link').textContent = '重新連線中'
      setTimeout(connect, 1400)
    }
  }
}
connect()
function send(a = false, d = false) {
  if (ws.readyState !== 1 || expired) return
  const [x, z] = finger || tilt
  ws.send(JSON.stringify({ type: 'pad_input', x, z, a, d, hold }))
}
setInterval(() => {
  if (!document.hidden) send()
}, 50)
function vector(x, z) {
  const len = Math.hypot(x, z)
  const v = len < 0.2 ? [0, 0] : [x / Math.max(1, len), z / Math.max(1, len)]
  el('nub').style.transform = 'translate(' + 70 * v[0] + '%,' + 70 * v[1] + '%)'
  return v
}
function move(e) {
  const r = stick.getBoundingClientRect()
  finger = vector(
    (e.clientX - r.left - r.width / 2) / (0.38 * r.width),
    (e.clientY - r.top - r.height / 2) / (0.38 * r.height),
  )
  send()
}
stick.onpointerdown = (e) => {
  stick.setPointerCapture(e.pointerId)
  move(e)
}
stick.onpointermove = (e) => {
  if (stick.hasPointerCapture(e.pointerId)) move(e)
}
stick.onlostpointercapture = () => {
  finger = null
  vector(...tilt)
  send()
}
el('attack').onpointerdown = (e) => {
  e.target.setPointerCapture(e.pointerId)
  hold = true
  send(true)
}
el('attack').onlostpointercapture = () => {
  hold = false
  send()
}
el('dodge').onpointerdown = () => send(false, true)
function reset() {
  hold = false
  finger = null
  zero = null
  tilt = vector(0, 0)
  send()
}
document.addEventListener('visibilitychange', reset)
window.addEventListener('blur', reset)
window.addEventListener('orientationchange', reset)
el('zero').onclick = () => {
  reset()
  hint.textContent = enabled ? '請維持自然握姿，重新校正中' : '請先開啟體感'
}
sense.onclick = async () => {
  reset()
  if (enabled) {
    enabled = false
    sense.textContent = '開啟體感'
    hint.textContent = '已切換為觸控'
    return
  }
  if (!isSecureContext || !window.DeviceOrientationEvent) {
    hint.textContent = '體感需 HTTPS 及感測器支援，請用觸控搖桿。'
    return
  }
  try {
    const perm = await Promise.all(
      [window.DeviceOrientationEvent, window.DeviceMotionEvent].map(async (C) =>
        C?.requestPermission ? C.requestPermission() : 'granted',
      ),
    )
    if (perm[0] !== 'granted') throw Error()
    enabled = true
    sense.textContent = '關閉體感'
    hint.textContent = '請維持自然握姿，等待感測器'
    setTimeout(() => {
      if (enabled && !zero) hint.textContent = '尚未收到傾斜資料，請用搖桿或檢查感測器權限。'
    }, 2500)
  } catch {
    hint.textContent = '未取得感測器權限，仍可用觸控。'
  }
}
window.addEventListener('deviceorientation', (e) => {
  if (!enabled || document.hidden || !Number.isFinite(e.gamma) || !Number.isFinite(e.beta)) return
  if (!zero) {
    zero = [e.gamma, e.beta]
    hint.textContent = '已校正。傾斜移動，短揮或按鍵攻擊。'
  }
  const a = ((screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI) / 180
  const dx = (e.gamma - zero[0]) / 19,
    dz = (e.beta - zero[1]) / 19
  if (!finger) tilt = vector(dx * Math.cos(a) + dz * Math.sin(a), dz * Math.cos(a) - dx * Math.sin(a))
})
window.addEventListener('devicemotion', (e) => {
  if (!enabled || document.hidden || !e.acceleration || hold || performance.now() - lastSwing < 460)
    return
  const { x, y, z } = e.acceleration
  if (Math.hypot(x, y, z) > 10) {
    lastSwing = performance.now()
    send(true)
  }
})
