// A pad controls one browser, never a player ID supplied by the phone.
import { randomBytes } from 'node:crypto'
export function padRelay(send) {
  const displays = new Map()
  const notify = (ws, data) => send(ws, JSON.stringify(data))
  function leave(ws) {
    const pair = ws.padPair
    if (!pair) return
    ws.padPair = null
    if (pair.display === ws) {
      displays.delete(pair.key)
      if (pair.pad) {
        pair.pad.padPair = null
        notify(pair.pad, { type: 'expired' })
      }
    } else {
      pair.pad = null
      notify(pair.display, { type: 'offline' })
    }
  }
  function handle(ws, m) {
    if (m?.type === 'pad_open' && !ws.padPair) {
      const key = randomBytes(18).toString('hex')
      ws.padPair = { key, display: ws, pad: null }
      displays.set(key, ws.padPair)
      notify(ws, { type: 'pad_key', key })
      return true
    }
    if (m?.type === 'pad_join' && !ws.padPair) {
      const pair = displays.get(m.key)
      if (!pair || pair.pad) {
        notify(ws, { type: 'expired' })
        return true
      }
      ws.padPair = pair
      pair.pad = ws
      notify(pair.display, { type: 'online' })
      notify(ws, { type: 'online' })
      return true
    }
    const pair = ws.padPair
    if (!pair) return false
    if (pair.display === ws && m?.type === 'pad_view' && pair.pad && JSON.stringify(m).length < 8192) {
      notify(pair.pad, m)
    }
    if (
      pair.pad === ws &&
      m?.type === 'pad_pick' &&
      Number.isSafeInteger(m.token) &&
      Number.isInteger(m.idx) &&
      m.idx >= 0 &&
      m.idx < 4
    ) {
      notify(pair.display, { type: 'pad_pick', token: m.token, idx: m.idx })
    }
    if (pair.pad === ws && m?.type === 'pad_pause' && Number.isSafeInteger(m.token))
      notify(pair.display, { type: 'pad_pause', token: m.token })
    if (pair.pad === ws && m?.type === 'pad_zero') notify(pair.display, { type: 'pad_zero' })
    if (pair.pad === ws && m?.type === 'pad_input') {
      const axis = (v) => (Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0)
      notify(pair.display, {
        type: 'pad_input',
        x: axis(m.x),
        z: axis(m.z),
        a: m.a === true,
        d: m.d === true,
        s: m.s === true,
        hold: m.hold === true,
        c: m.c === true,
      })
    }
    return true
  }
  return { handle, leave }
}
