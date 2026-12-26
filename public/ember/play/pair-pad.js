import { relics, terms } from './journey.js'
import { buildNames } from './paths.js'
import { ULTS } from './sim.js'
import { SKILLS } from './legacy/skills.js'
const el = (id) => document.getElementById(id)
function card(o, idx) {
  const c = o.choice
  return {
    idx,
    gear: o.replace || o.gear,
    pass: o.key === 'pass',
    name: c?.name || o.name,
    locked: o.locked,
    desc: c
      ? [c.desc, c.next && '精修後 ' + c.next, '另得 ' + o.name + ' · ' + o.desc]
          .filter(Boolean)
          .join(' ／ ')
      : o.desc,
  }
}
export function pairPad(press, choose, retry, pause) {
  const modal = el('padDialog'),
    selector = el('padSeat'),
    button = el('phone')
  const seats = press.map(() => ({ online: false, at: -Infinity, zero: 0, serial: 0 }))
  function draw() {
    const seat = seats[+selector.value]
    const link = el('padLink'),
      qr = el('padQr')
    link.hidden = qr.hidden = !seat.url
    if (seat.url && link.href !== seat.url) {
      link.href = seat.url
      qr.src = '../../qr?text=' + encodeURIComponent(seat.url)
    }
    if (!seat.url) link.removeAttribute('href')
    el('padStatus').textContent = seat.online
      ? '已配對，可切換座位繼續配對'
      : seat.ws
        ? '等待手機掃碼'
        : '未連線，請重新開啟配對'
    const n = seats.filter((s) => s.online).length
    button.textContent = n ? '已配對 ' + n + ' 支手機' : '手機手把'
  }
  function offline(s) {
    s.online = false
    s.at = -Infinity
    s.signature = null
    s.view = null
    s.hold = s.chant = false
    draw()
  }
  const saved = (i) => { try { return sessionStorage.getItem('ember-pad-' + i) } catch { return null } }
  const save = (i, key) => { try { key ? sessionStorage.setItem('ember-pad-' + i, key) : sessionStorage.removeItem('ember-pad-' + i) } catch {} }
  function open(index = +selector.value) {
    const s = seats[index]
    if (s.ws) return draw()
    const socket = (s.ws = new WebSocket(new URL('../../ws', import.meta.url).href.replace(/^http/, 'ws')))
    draw()
    socket.onopen = () => socket.send(JSON.stringify({ type: 'pad_open', key: saved(index) || undefined })) // 帶上次的 key：重新整理後接回同一支手機
    socket.onclose = () => {
      if (s.ws === socket) {
        s.ws = null
        s.url = null
        offline(s)
      }
    }
    socket.onmessage = async ({ data }) => {
      if (s.ws !== socket) return
      const m = JSON.parse(data)
      if (m.type === 'pad_key') {
        const url = new URL('pad.html', document.baseURI)
        if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
          try {
            const info = await (await fetch(new URL('../../info', import.meta.url))).json()
            url.hostname = info.hosts[0] || url.hostname
          } catch {}
        }
        if (s.ws !== socket) return
        url.hash = m.key
        save(index, m.key)
        s.url = url.href
        draw()
      }
      if (m.type === 'online') {
        s.online = true
        s.signature = null
        draw()
      }
      if (m.type === 'offline') offline(s)
      if (!s.online) return
      if (m.type === 'pad_pause' && s.view?.token === m.token && s.view.canPause)
        pause(!s.view.paused, s.view.version)
      if (s.view?.paused) return
      if (m.type === 'pad_pick') {
        const v = s.view
        if (v?.pickId && v.token === m.token && v.cards.some((c) => c.idx === m.idx && !c.locked)) {
          s.view = null
          choose(v.id, m.idx, v.pickId)
        }
      }
      if (m.type === 'pad_zero') {
        s.zero++
        s.x = s.z = 0
        s.at = performance.now()
      }
      if (m.type === 'pad_input') {
        const v = s.view
        Object.assign(s, { x: m.x, z: m.z, hold: m.hold, chant: m.c, at: performance.now() })
        if (!v || v.phase === 'levelup') return
        if (m.a) {
          if (['defeat', 'victory'].includes(v.phase)) retry()
          else press[index].a++
        }
        if (m.d) press[index].d++
        if (m.s) press[index].s++
      }
    }
  }
  selector.onchange = () => open()
  const showDialog = (text = '', seat) => {
    if (seat != null) selector.value = seat
    el('padAsk').textContent = text
    if (!modal.open) modal.showModal()
    open()
  }
  button.onclick = () => showDialog()
  seats.forEach((_, i) => { if (saved(i)) open(i) }) // 重新整理：把上次配對的手機接回來
  el('padClose').onclick = () => modal.close()
  el('padStop').onclick = () => {
    const s = seats[+selector.value]
    save(+selector.value, null)
    s.ws?.close()
    s.ws = null
    s.url = null
    offline(s)
    modal.close()
  }
  return {
    show: showDialog,
    online: (i) => seats[i].online,
    zero: (i) => seats[i].zero, // 按過幾次校正（不看連線狀態：按下那一刻就算）
    count() {
      return seats.reduce((n, s, i) => (s.online ? i + 1 : n), 0)
    },
    input(i) {
      const s = seats[i]
      if (!s.online || performance.now() - s.at > 450 || s.view?.paused || s.view?.phase === 'levelup') return null
      return s
    },
    sync(state, mode, myId) {
      seats.forEach((s, index) => {
        if (!s.online || s.ws?.readyState !== 1) return
        const id = mode === 'net' ? (index === 0 ? myId : null) : 'k' + index
        const p = state?.players.find((q) => q.id === id)
        const phase = p ? state.phase : 'menu',
          pick = phase === 'levelup' ? p.pick : null
        const ultReady = !!p && p.race >= 0 && !p.ultCd
        const ask = !!p && !!state.ready && state.ready.wait.includes(id) // 進關卡的確認：還沒按過校正
        const key = [id, phase, state?.journeyId, state?.pauseVersion, pick && p.pickId, p?.race, p?.lg?.id, ask, state?.stage, state?.realmIndex].join('/')
        // Update only the gauge. A full view resets held buttons and motion input.
        const battle = p && p.race >= 0 && ['intro','fight','clear'].includes(phase)
        const gauge = battle ? {
          race:p.race, color:ULTS[p.race].color, ult:ULTS[p.race].name, ultReady,
          rescue:p.rescue, down:p.state==='down', revive:Math.floor(p.revive*100)/100,
          chant:Math.floor(p.chant*100)/100, ultCd:Math.ceil(p.ultCd), ultMax:p.ultMax, ultBroken:p.ultBroken,
          skillCd:p.lg ? Math.ceil(p.lg.cd) : 0
        } : null
        const tick = gauge && [gauge.rescue,gauge.down,gauge.revive,gauge.chant,gauge.ultCd,gauge.ultMax,gauge.ultBroken,gauge.skillCd].join('/')
        if (s.signature === key) {
          if (gauge && s.tick !== tick) {
            s.tick = tick
            s.ws.send(JSON.stringify({type:'pad_view',token:s.view.token,gauge}))
          }
          return
        }
        s.tick = tick
        s.signature = key
        const view = (s.view = { type: 'pad_view', token: ++s.serial, id, phase, seat: index + 1 })
        view.canPause = ['intro','fight','clear','levelup','story'].includes(phase)
        view.paused = view.canPause && state.paused
        view.version = state?.pauseVersion
        if (battle) Object.assign(view,gauge)
        view.ask = ask; view.ready = !!state?.ready
        if (battle && p.lg) { const k = SKILLS[p.lg.id]; view.skill = { id: k.id, name: k.name, move: k.move, active: k.active } }
        if (pick && !view.paused) {
          Object.assign(view, {
            pickId: p.pickId,
            title: pick.title || (state.pickFor === 'retry' ? '重試強化' : '選擇強化'),
            note: [
              pick.story,
              terms(p.bag),
              '體力 ' + p.hp + '/' + p.maxHp,
              ...buildNames(p),
              ...p.bag.items.map((i) => relics[i][0]),
            ]
              .filter(Boolean)
              .join(' · '),
            cards: pick.opts.map(card),
          })
        }
        s.ws.send(JSON.stringify(view))
      })
    },
  }
}
