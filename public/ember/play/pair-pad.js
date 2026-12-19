export function pairPad(press, phase) {
  const el = (id) => document.getElementById(id)
  const modal = el('padDialog'),
    button = el('phone'),
    status = el('padStatus')
  const input = { at: -Infinity, x: 0, z: 0, hold: false }
  let ws
  const offline = () => {
    input.at = -Infinity
    button.textContent = '手機手把'
    status.textContent = '等待手機掃碼'
  }
  el('padClose').onclick = () => modal.close()
  el('padStop').onclick = () => {
    ws?.close()
    ws = null
    offline()
    modal.close()
  }
  button.onclick = async () => {
    modal.showModal()
    if (ws) return
    const link = el('padLink'),
      qr = el('padQr')
    link.hidden = qr.hidden = true
    offline()
    const socket = (ws = new WebSocket(
      (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host,
    ))
    socket.onopen = () => socket.send(JSON.stringify({ type: 'pad_open' }))
    socket.onclose = () => {
      if (ws === socket) {
        ws = null
        offline()
        status.textContent = '連線中斷，請重新開啟配對'
      }
    }
    socket.onmessage = async ({ data }) => {
      if (socket !== ws) return
      const msg = JSON.parse(data)
      if (msg.type === 'pad_key') {
        const url = new URL('pad.html', document.baseURI)
        if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
          try {
            const info = await (await fetch('/info')).json()
            url.hostname = info.hosts[0] || url.hostname
          } catch {}
        }
        if (socket !== ws) return
        url.hash = msg.key
        link.href = url.href
        qr.src = '/qr?text=' + encodeURIComponent(url.href)
        link.hidden = qr.hidden = false
      }
      if (msg.type === 'online') {
        button.textContent = '手機已連線'
        status.textContent = '已配對，返回後選擇遊戲模式'
      }
      if (msg.type === 'offline') offline()
      if (msg.type === 'pad_input') {
        Object.assign(input, { x: msg.x, z: msg.z, hold: msg.hold, at: performance.now() })
        // Only a deliberate button press may confirm a purchase or restart.
        if (msg.a && (msg.hold || phase() === 'fight')) {
          if (['victory', 'defeat'].includes(phase()) && !el('shop').classList.contains('on'))
            el('again').click()
          else press.a++
        }
        if (msg.d) press.d++
      }
    }
  }
  return input
}
