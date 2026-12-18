// 《燼之旅》遊玩入口：渲染、輸入、介面與連線。玩法規則全在 sim.js，這裡只把狀態畫出來。
// 單人與同機合作在瀏覽器內直接跑模擬；連線合作改由伺服器跑同一份模擬並廣播狀態。
import * as kit from '../kit.js'
import { EmberSim, RACES, JOBS, TECHNIQUES, RACE_PASSIVES, JOB_NOTES, LANTERNS, ENEMY, MAX_PLAYERS, WORLDS, UPGRADES } from './sim.js'
import { SHOP, PERK_KEYS, cleanProfile, buy, claim, priceOf } from './meta.js'

const { T, V } = kit
const { PI, sin, cos, min, max, abs, hypot } = Math
const $ = (id) => document.getElementById(id)
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt))
const wrap = (a) => { a = (a + PI) % (2 * PI); if (a < 0) a += 2 * PI; return a - PI }
const SLOT_COLORS = [0x59c8ff, 0xffd34d, 0x7dff9a, 0xff8ad1]
const css = (hex) => '#' + hex.toString(16).padStart(6, '0')
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// ---------- 場景：沿用畫廊的燈光、各境場景與斜上方鏡頭 ----------
const scene = new T.Scene()
const camera = new T.PerspectiveCamera(34, 1, 0.1, 85)
const renderer = new T.WebGLRenderer({ antialias: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65))
document.body.prepend(renderer.domElement)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = T.PCFSoftShadowMap
const overlay = $('overlay'), ctx = overlay.getContext('2d')
function resize() {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth, innerHeight)
  const r = Math.min(devicePixelRatio, 2)
  overlay.width = innerWidth * r; overlay.height = innerHeight * r
  overlay.style.width = innerWidth + 'px'; overlay.style.height = innerHeight + 'px'
  ctx.setTransform(r, 0, 0, r, 0, 0)
}
addEventListener('resize', resize)
resize()
const { sun } = kit.lightRig(scene)
// 各境場景：沿用 kit 的主題配色重建庭院；換境時整組換掉
let env = null, realmShown = -1, lanternTops = []
const bambooMat = new T.MeshStandardMaterial({ color: 0x5f9a4a, roughness: 0.8 }), bambooLeaf = new T.MeshStandardMaterial({ color: 0x2f6b3c, roughness: 0.9 })
function setRealm(i) {
  if (i === realmShown) return
  realmShown = i
  if (env) { env.world.traverse((o) => { if (o.isMesh) o.geometry.dispose() }); env.world.removeFromParent() }
  env = kit.environment(scene, i, { splitLanterns: true })
  scene.background = new T.Color(env.sky)
  scene.fog = new T.FogExp2(env.sky, 0.028)
  sun.color.set(env.sunColor)
  // 石燈籠上半部：各自持有材質，遮住旅人時淡出；底座與陰影留在合批內不受影響
  lanternTops = env.tops.map((g, k) => {
    const mats = []
    g.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; mats.push(o.material) } })
    return { g, mats, x: LANTERNS[k][0], z: LANTERNS[k][1], a: 1 }
  })
  // 幽竹祠的竹叢：程式暫代的竹竿與葉簇，位置與碰撞半徑取自 sim.js，待 Codex 製作正式模型
  let n = 0
  for (const o of WORLDS[i].obstacles) {
    if (o.tag !== 'bamboo') continue
    for (let k = 0; k < 7; k++) {
      const a = k * 2.4 + n, d = k ? o.r * (0.35 + 0.5 * ((k * 37 + n * 11) % 10) / 10) : 0, h = 1.5 + ((k * 53 + n * 7) % 10) * 0.08 // 壓低高度，免得擋住後方的旅人
      const stalk = new T.Mesh(new T.CylinderGeometry(0.045, 0.06, h, 6), bambooMat)
      stalk.position.set(o.x + sin(a) * d, h / 2, o.z + cos(a) * d); stalk.rotation.set(0.05 * sin(a * 3), 0, 0.05 * cos(a * 2)); stalk.castShadow = true
      const leaf = new T.Mesh(new T.ConeGeometry(0.24, 0.7, 6), bambooLeaf)
      leaf.position.set(stalk.position.x, h + 0.2, stalk.position.z); leaf.castShadow = true
      env.world.add(stalk, leaf)
    }
    const base = new T.Mesh(new T.CircleGeometry(o.r, 20).rotateX(-PI / 2), new T.MeshBasicMaterial({ color: 0x1d3b2a, transparent: true, opacity: 0.45, depthWrite: false }))
    base.position.set(o.x, 0.012, o.z); env.world.add(base)
    n++
  }
  // 月潮灣：潮池與木樁，同樣是程式暫代，位置取自 sim.js
  for (const o of WORLDS[i].pools) {
    const pool = new T.Mesh(new T.CircleGeometry(o.r, 28).rotateX(-PI / 2), new T.MeshBasicMaterial({ color: 0x2f7fb8, transparent: true, opacity: 0.55, depthWrite: false }))
    pool.position.set(o.x, 0.014, o.z)
    const rim = new T.Mesh(new T.RingGeometry(o.r - 0.07, o.r, 28).rotateX(-PI / 2), new T.MeshBasicMaterial({ color: 0xcfeaff, transparent: true, opacity: 0.7, depthWrite: false }))
    rim.position.set(o.x, 0.016, o.z)
    env.world.add(pool, rim)
  }
  for (const o of WORLDS[i].obstacles) {
    if (o.tag !== 'post') continue
    const post = new T.Mesh(new T.CylinderGeometry(o.r * 0.8, o.r, 1.1, 8), new T.MeshStandardMaterial({ color: 0x6b4a34, roughness: 0.9 }))
    post.position.set(o.x, 0.55, o.z); post.castShadow = true
    env.world.add(post)
  }
}
setRealm(0)
const motes = Array.from({ length: 48 }, () => kit.mesh(scene, new T.OctahedronGeometry(0.043), kit.gold))

// ---------- 旅人與敵人的模型 ----------
const heroes = new Map(), foes = new Map(), shots = new Map(), decals = new Map()
const ringGeo = new T.RingGeometry(0.36, 0.47, 32).rotateX(-PI / 2)
function heroView(p) {
  let v = heroes.get(p.id)
  if (v && (v.race !== p.race || v.job !== p.job)) { dropHero(v); heroes.delete(p.id); v = null }
  if (!v) {
    const hero = kit.buildHero(scene, p.race, p.job)
    hero.root.rotation.order = 'YXZ'
    // 腳下的識別圈不做深度測試，被樹冠或燈籠擋住時仍看得到位置
    const ring = new T.Mesh(ringGeo, new T.MeshBasicMaterial({ color: SLOT_COLORS[p.slot % 4], transparent: true, opacity: 0.85, depthTest: false }))
    ring.renderOrder = 5
    scene.add(ring)
    v = { hero, ring, race: p.race, job: p.job, x: p.x, z: p.z, yaw: p.yaw, state: p.state, swing: -1, hurt: 0, down: 0, from: null, mix: 1 }
    heroes.set(p.id, v)
  }
  return v
}
function dropHero(v) { kit.disposeHero(v.hero); v.ring.material.dispose(); v.ring.removeFromParent() }
const TINT = { imp: [0xff6a3d, 0.38], lamp: [0xffb43a, 0.55], guard: [0x140a26, 0.45], ninja: [0x16302a, 0.7], sprout: [0xa5c95a, 0.6], tenguGuard: [0x1f6b4a, 0.6], tide: [0x3fa7e0, 0.7], tideGuard: [0x1c4f8a, 0.65] }
// 首領暫用旅人模型換色放大，待 Codex 交付正式首領：落楓劍聖＝人族劍士，青竹天狗＝龍裔槍騎士，滄海龍王＝龍裔星術師
const BOSS_LOOK = {
  saint: { race: 0, job: 0, look: { hair: 0xf1ece2, skin: 0xe9c9b0, cloth: 0x5a1220, trim: 0xffb629 } },
  tengu: { race: 3, job: 3, look: { hair: 0x1d2b24, skin: 0xc8452f, cloth: 0x1f5b43, trim: 0xd8e86a } },
  dragon: { race: 3, job: 2, look: { hair: 0xd9f1ff, skin: 0x7fb6d9, cloth: 0x1d3f7a, trim: 0x9fe8ff } },
}
const P2_NAME = { saint: '落楓亂舞', tengu: '竹嵐', dragon: '怒潮' }
function foeView(e) {
  let v = foes.get(e.id)
  if (v) return v
  const def = ENEMY[e.type]
  if (def.boss) {
    const B = BOSS_LOOK[e.type] || BOSS_LOOK.saint
    const hero = kit.buildHero(scene, B.race, B.job, B.look)
    hero.root.scale.setScalar(def.scale)
    v = { boss: true, hero, contact: kit.swingContact[B.job], air: 0, x: e.x, z: e.z, yaw: e.yaw, swing: -1, step: 0, gait: 0, state: e.state, from: null, mix: 1 }
  } else {
    const sp = kit.spirit(scene)
    const mats = []
    sp.p.traverse((o) => {
      if (!o.isMesh) return
      o.material = o.material.clone()
      const tint = TINT[e.type]
      if (tint && o.material.isMeshStandardMaterial && [0x43315b, 0x674978].includes(o.material.color.getHex())) o.material.color.lerp(new T.Color(tint[0]), tint[1])
      if (o.material.isMeshStandardMaterial) mats.push(o.material)
    })
    sp.root.scale.setScalar(def.scale)
    v = { sp, mats, x: e.x, z: e.z, yaw: e.yaw, react: 0, spin: 0 }
  }
  v.type = e.type; v.def = def
  foes.set(e.id, v)
  return v
}
function dropFoe(v) {
  if (v.boss) return kit.disposeHero(v.hero)
  v.sp.p.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose() } })
  v.sp.root.removeFromParent()
}

// ---------- 特效 ----------
const sparks = Array.from({ length: 10 }, () => { const g = kit.sparkBurst(scene); g.visible = false; return { g, t: 9 } })
let sparkAt = 0
function spark(x, y, z, size = 1) {
  const s = sparks[sparkAt++ % sparks.length]
  s.g.position.set(x, y, z); s.t = 0; s.size = size; s.g.visible = true
}
const rings = []
const ringMat = (color) => new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false, side: T.DoubleSide })
function shock(x, z, r, color = 0xfff7bb) {
  const m = new T.Mesh(new T.RingGeometry(0.82, 1, 40).rotateX(-PI / 2), ringMat(color))
  m.position.set(x, 0.05, z); scene.add(m)
  rings.push({ m, r, t: 0 })
}
const puffs = []
const puffGeo = new T.OctahedronGeometry(0.07)
function puff(x, z, color, n = 10, y = 0.8) {
  for (let i = 0; i < n; i++) {
    const m = new T.Mesh(puffGeo, new T.MeshBasicMaterial({ color, transparent: true }))
    const a = Math.random() * 6.28, s = 1 + Math.random() * 2.5
    m.position.set(x, y, z); scene.add(m)
    puffs.push({ m, vx: sin(a) * s, vz: cos(a) * s, vy: 1.5 + Math.random() * 2.5, t: 0 })
  }
}
const floats = [] // 飄字（傷害、回復、狀態）
function floatText(x, y, z, text, color, size = 1) { floats.push({ x, y, z, text, color, size, t: 0 }) }
let shake = 0
const boltMat = new T.MeshBasicMaterial({ color: 0x84ffff }), emberMat = new T.MeshBasicMaterial({ color: 0xff8a3a })
const dangerMat = () => new T.MeshBasicMaterial({ color: 0xff3b2f, transparent: true, opacity: 0.2, depthWrite: false, side: T.DoubleSide })
function decalView(h) {
  let v = decals.get(h.id)
  if (v) return v
  // 敵人招式的地面預兆（暫用程式繪製的色塊）：外框是範圍，內層隨時間填滿，填滿即出手
  let geo
  if (h.kind === 'ring') return ringDecal(h)
  if (h.kind === 'fan') geo = new T.CircleGeometry(h.r, 40, PI / 2 - h.arc / 2, h.arc)
  else if (h.kind === 'circle') geo = new T.CircleGeometry(h.r, 36)
  else geo = new T.PlaneGeometry(h.w, h.len).translate(0, h.len / 2, 0)
  geo.rotateX(PI / 2)
  const g = new T.Group(), base = new T.Mesh(geo, dangerMat()), fill = new T.Mesh(geo, dangerMat())
  fill.material.opacity = 0.42; fill.position.y = 0.004
  g.add(base, fill); g.position.y = 0.03; scene.add(g)
  v = { g, fill, geo }
  decals.set(h.id, v)
  return v
}

// 水圈：半徑一直在變，每格依目前半徑重建圈帶（同時只會有幾個）
const waveMat = () => new T.MeshBasicMaterial({ color: 0x8fdcff, transparent: true, opacity: 0.75, depthWrite: false, side: T.DoubleSide })
function ringDecal(h) {
  const g = new T.Group(), m = new T.Mesh(new T.BufferGeometry(), waveMat())
  g.add(m); g.position.y = 0.05; scene.add(g)
  const v = { g, ring: m, get geo() { return m.geometry } }
  decals.set(h.id, v)
  return v
}

// ---------- 永久資料：通關點數與商店物品，存在這台裝置的瀏覽器裡 ----------
let profile = cleanProfile(null)
try { profile = cleanProfile(JSON.parse(localStorage.getItem('ember-profile'))) } catch { /* 沒有存檔或無痕模式 */ }
function saveProfile() { try { localStorage.setItem('ember-profile', JSON.stringify(profile)) } catch { /* 無痕模式：這次開著還能用，關掉就沒了 */ } }

// ---------- 輸入 ----------
const held = new Set()
const press = [{ a: 0, d: 0 }, { a: 0, d: 0 }, { a: 0, d: 0 }, { a: 0, d: 0 }] // 各本機座位的累計按下次數
const KEYMAP = {
  solo: [{ up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], atk: ['KeyJ', 'KeyZ', 'Mouse0'], dodge: ['KeyK', 'KeyX', 'Space', 'ShiftLeft', 'ShiftRight'] }],
  duo: [
    { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], atk: ['KeyJ', 'KeyF'], dodge: ['KeyK', 'KeyG', 'Space'] },
    { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], atk: ['Period', 'Numpad1', 'Numpad0'], dodge: ['Slash', 'Numpad2', 'NumpadDecimal'] },
  ],
}
let mode = null // solo | duo | net
const keymap = () => (mode === 'duo' ? KEYMAP.duo : KEYMAP.solo)
function keyDown(code) {
  if (held.has(code)) return
  held.add(code)
  keymap().forEach((k, i) => { if (k.atk.includes(code)) press[i].a++; if (k.dodge.includes(code)) press[i].d++ })
}
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return
  if (playing() && /^(Arrow|Space|Slash|Period)/.test(e.code)) e.preventDefault()
  if (e.code === 'Enter' && $('end').classList.contains('on') && !$('shop').classList.contains('on')) $('again').click()
  keyDown(e.code)
})
addEventListener('keyup', (e) => held.delete(e.code))
addEventListener('blur', () => held.clear())
renderer.domElement.addEventListener('mousedown', (e) => { if (e.button === 0) keyDown('Mouse0') })
addEventListener('mouseup', (e) => { if (e.button === 0) held.delete('Mouse0') })
addEventListener('contextmenu', (e) => e.preventDefault())
// 觸控：虛擬搖桿與兩顆按鈕，對應一號座位
const touch = { x: 0, z: 0, atk: false }
if (matchMedia('(pointer:coarse)').matches) $('touch').classList.add('on')
{
  const stick = $('stick'), knob = stick.firstElementChild
  const move = (e) => {
    const r = stick.getBoundingClientRect(), dx = (e.clientX - r.left) / r.width - 0.5, dy = (e.clientY - r.top) / r.height - 0.5
    const d = hypot(dx, dy) || 1, k = min(1, d / 0.5)
    touch.x = (dx / d) * k; touch.z = (dy / d) * k
    knob.style.transform = `translate(${touch.x * 70}%,${touch.z * 70}%)`
  }
  stick.addEventListener('pointerdown', (e) => { stick.setPointerCapture(e.pointerId); move(e) })
  stick.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') move(e) })
  const up = () => { touch.x = touch.z = 0; knob.style.transform = '' }
  stick.addEventListener('pointerup', up); stick.addEventListener('pointercancel', up)
  $('tAtk').addEventListener('pointerdown', () => { press[0].a++; touch.atk = true })
  $('tAtk').addEventListener('pointerup', () => { touch.atk = false })
  $('tDodge').addEventListener('pointerdown', () => { press[0].d++ })
}
const padPrev = new Map()
function readPads() {
  const out = []
  for (const g of navigator.getGamepads ? navigator.getGamepads() : []) {
    if (!g || !g.connected) continue
    const b = (i) => !!(g.buttons[i] && g.buttons[i].pressed)
    let mx = g.axes[0] || 0, mz = g.axes[1] || 0
    if (hypot(mx, mz) < 0.35) mx = mz = 0
    if (b(14)) mx = -1; if (b(15)) mx = 1; if (b(12)) mz = -1; if (b(13)) mz = 1
    const atk = b(0) || b(2), dodge = b(1) || b(5) || b(7)
    const prev = padPrev.get(g.index) || {}
    out.push({ index: g.index, mx, mz, atk, atkDown: atk && !prev.atk, dodgeDown: dodge && !prev.dodge })
    padPrev.set(g.index, { atk, dodge })
  }
  return out
}
// 回傳各本機座位這一格的輸入（pads 為這一格讀到的手把，每格只讀一次以免漏掉按下瞬間）
function localInputs(seats, pads) {
  const maps = keymap(), out = []
  for (let i = 0; i < seats; i++) {
    const k = maps[i]
    let mx = 0, mz = 0, ah = false
    if (k) {
      const on = (list) => list.some((c) => held.has(c))
      mx = (on(k.right) ? 1 : 0) - (on(k.left) ? 1 : 0); mz = (on(k.down) ? 1 : 0) - (on(k.up) ? 1 : 0); ah = on(k.atk)
    }
    if (i === 0 && (touch.x || touch.z || touch.atk)) { mx = mx || touch.x; mz = mz || touch.z; ah = ah || touch.atk }
    // 單人與連線：第一支手把併入一號；同機合作：手把依序當第三、四位
    const pad = mode === 'duo' ? pads[i - 2] : i === 0 ? pads[0] : null
    if (pad) {
      if (pad.mx || pad.mz) { mx = pad.mx; mz = pad.mz }
      if (pad.atkDown) press[i].a++
      if (pad.dodgeDown) press[i].d++
      ah = ah || pad.atk
    }
    out.push({ mx, mz, a: press[i].a, d: press[i].d, ah })
  }
  return out
}

// ---------- 模式：本機模擬或連線 ----------
let sim = null, ws = null, state = null, stateAt = 0, myId = null, lastSent = '', sentAt = 0
const playing = () => !!state && ['intro', 'fight', 'clear', 'levelup'].includes(state.phase)
const show = (id, on) => $(id).classList.toggle('on', on)
function startLocal(kind) {
  mode = kind
  sim = new EmberSim()
  // 同機合作的每個座位都用這台裝置的存檔物品
  sim.addPlayer('k0', $('name').value || '旅人一', null, profile.perks)
  if (kind === 'duo') sim.addPlayer('k1', '旅人二', null, profile.perks)
  sim.startJourney()
  myId = 'k0'
  show('menu', false)
  $('net').textContent = ''
}
function connect(room) {
  mode = 'net'
  let cid = null
  try { cid = localStorage.getItem('ember-cid') || (localStorage.setItem('ember-cid', Math.random().toString(36).slice(2) + Date.now().toString(36)), localStorage.getItem('ember-cid')) } catch { /* 無痕模式 */ }
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`)
  ws.onopen = () => ws.send(JSON.stringify({ type: 'ember_join', room, name: $('name').value, cid, perks: profile.perks }))
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data)
    if (msg.type === 'ember_joined') {
      myId = msg.you
      show('menu', false)
      const host = location.hostname === 'localhost' || location.hostname === '127.0.0.1' ? (msg.hosts && msg.hosts[0]) || location.hostname : location.hostname
      const url = `${location.protocol}//${host}${location.port ? ':' + location.port : ''}/ember/play?room=${msg.room}`
      $('code').textContent = msg.room
      $('link').textContent = url
      $('qr').src = '/qr?text=' + encodeURIComponent(url)
      $('net').innerHTML = `房號 <b>${msg.room}</b>`
      history.replaceState(null, '', '?room=' + msg.room)
    } else if (msg.type === 'ember_roster') {
      $('roster').innerHTML = msg.players.map((p, i) => `<span style="border-color:${css(SLOT_COLORS[i % 4])}">${esc(p.name)}${p.id === myId ? '（你）' : ''}</span>`).join('')
    } else if (msg.type === 'ember_state') { state = msg.state; stateAt = performance.now(); onState() }
    else if (msg.type === 'ember_error') { leaveToMenu(msg.text) }
  }
  ws.onclose = () => { if (mode === 'net') leaveToMenu('連線中斷') }
}
function leaveToMenu(text = '') {
  if (ws) { const w = ws; ws = null; w.onclose = null; try { w.close() } catch { /* 已關閉 */ } }
  mode = null; sim = null; state = null
  for (const v of heroes.values()) dropHero(v); heroes.clear()
  for (const v of foes.values()) dropFoe(v); foes.clear()
  for (const m of shots.values()) m.removeFromParent(); shots.clear()
  for (const v of decals.values()) { v.g.removeFromParent(); v.geo.dispose() } decals.clear()
  show('menu', true); show('lobby', false); show('end', false); show('levelup', false); show('shop', false); drawPoints(); pickKey = ''; setRealm(0)
  $('menuMsg').textContent = text
  $('cards').innerHTML = ''; $('stage').innerHTML = ''; $('boss').style.display = 'none'; $('banner').classList.remove('on'); $('net').textContent = ''
  history.replaceState(null, '', location.pathname)
}
function command(cmd) {
  if (mode === 'net') ws && ws.send(JSON.stringify({ type: 'ember_cmd', cmd }))
  else if (sim) cmd === 'retry' ? sim.retry() : sim.startJourney()
}
// 點選強化：本機直接選，連線交給伺服器
function pick(id, idx) {
  if (mode === 'net') { if (id === myId && ws) ws.send(JSON.stringify({ type: 'ember_cmd', cmd: 'pick', idx })) }
  else if (sim) sim.choose(id, idx)
}
// 商店：主選單與結算畫面都能進。買了立刻存檔；旅途進行中買的東西下一趟才生效
function drawPoints() { for (const el of document.querySelectorAll('.pts')) el.textContent = profile.points }
function drawShop(msg = '') {
  drawPoints()
  $('shopMsg').textContent = msg
  $('shopNote').textContent = `累計通關 ${profile.clears} 次、共得 ${profile.earned} 點。擊敗最後一位首領才會拿到點數；買下的物品永久保留，從下一趟旅途開始生效。`
  $('shopItems').innerHTML = PERK_KEYS.map((k) => {
    const it = SHOP[k], n = profile.perks[k] || 0, price = priceOf(profile, k)
    return `<div class="item"><b>${it.name}</b><i>${'●'.repeat(n)}${'○'.repeat(it.cost.length - n)}</i><span>${it.desc}</span>
      <button data-buy="${k}" ${price == null || price > profile.points ? 'disabled' : ''}>${price == null ? '已買滿' : `${price} 點`}</button></div>`
  }).join('')
}
function syncPerks() {
  if (mode === 'net') { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: 'ember_perks', perks: profile.perks })) }
  else if (sim) for (const id of sim.players.keys()) sim.setPerks(id, profile.perks)
}
$('shopItems').addEventListener('click', (e) => {
  const b = e.target.closest('[data-buy]')
  if (!b) return
  const r = buy(profile, b.dataset.buy)
  if (r.ok) { saveProfile(); syncPerks() }
  drawShop(r.ok ? `買下「${SHOP[b.dataset.buy].name}」` : r.why)
})
$('openShop').onclick = $('endShop').onclick = () => { drawShop(); show('shop', true) }
$('shopBack').onclick = () => show('shop', false)
drawPoints()
$('levelup').addEventListener('click', (e) => {
  const b = e.target.closest('[data-pick]')
  if (b) pick(b.dataset.id, Number(b.dataset.pick))
})
$('solo').onclick = () => startLocal('solo')
$('local').onclick = () => startLocal('duo')
$('host').onclick = () => connect('')
$('join').onclick = () => { const r = $('room').value.trim().toUpperCase(); if (r.length === 4) connect(r); else $('menuMsg').textContent = '請輸入四碼房號' }
$('room').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('join').click() })
$('start').onclick = () => command('start')
$('quit').onclick = $('back').onclick = () => leaveToMenu()
$('again').onclick = () => command(state && state.phase === 'defeat' ? 'retry' : 'start')
$('fresh').onclick = () => command('start')
{
  const q = new URLSearchParams(location.search).get('room')
  if (q) $('room').value = q.toUpperCase().slice(0, 4)
  try { $('name').value = localStorage.getItem('ember-name') || '' } catch { /* 無痕模式 */ }
  $('name').onchange = () => { try { localStorage.setItem('ember-name', $('name').value) } catch { /* 無痕模式 */ } }
}

// ---------- 介面 ----------
let hudKey = '', bannerUntil = 0, phaseSeen = '', pickKey = ''
const UP_ORDER = Object.keys(UPGRADES)
function banner(html, sec) { $('banner').innerHTML = html; $('banner').classList.add('on'); bannerUntil = performance.now() + sec * 1000 }
function rollCards() {
  return '<div class="rolls">' + state.players.map((p) => `<div style="--c:${css(SLOT_COLORS[p.slot % 4])}"><b>${RACES[p.race]}・${JOBS[p.job]}</b><span>${esc(p.name)}</span></div>`).join('') + '</div>'
}
// 每次收到新狀態（本機每格、連線每次廣播）處理一次性的事件
function onState() {
  for (const e of state.events) {
    if (e.k === 'hit') {
      const foe = e.who === 'e'
      spark(e.x, foe ? 1.0 : 1.2, e.z, e.big ? 1.5 : 1)
      floatText(e.x, 1.7, e.z, e.crit ? `會心 ${e.dmg}` : String(e.dmg), foe ? (e.big ? '#ffe28a' : '#ffffff') : '#ff6b55', e.big ? 1.35 : 1)
      if (!foe) shake = max(shake, e.big ? 0.22 : 0.1)
      else { const v = foes.get(e.id); if (v) v.react = 1 }
    } else if (e.k === 'die') puff(e.x, e.z, e.type === 'lamp' ? 0xffb43a : e.type === 'sprout' || e.type === 'tengu' ? 0x9fd06a : 0x8a66b8, ENEMY[e.type].boss ? 40 : 12)
    else if (e.k === 'slam') { shock(e.x, e.z, e.r, e.foe ? 0xff5a3c : 0xfff7bb); if (!e.foe) shake = max(shake, 0.12) }
    else if (e.k === 'slash') { shock(e.x, e.z, e.r, 0xff5a3c); const v = foes.get(e.id); if (v && !v.boss) v.spin = 1 }
    else if (e.k === 'burst') { shock(e.x, e.z, 1.1, 0x84ffff); spark(e.x, 1, e.z, 1.2) }
    else if (e.k === 'block') { spark(e.x, 0.9, e.z, 0.6); floatText(e.x, 1.5, e.z, '擋下', '#cfd8dc', 0.8) }
    else if (e.k === 'bonk') { spark(e.x, 1, e.z, 1.3); floatText(e.x, 1.9, e.z, '暈眩', '#ffe28a'); shake = max(shake, 0.1) }
    else if (e.k === 'perfect') floatText(e.x, 2.1, e.z, '完美閃避', '#7ce6ff', 1.1)
    else if (e.k === 'buff' && e.x != null) floatText(e.x, 2.1, e.z, e.what === 'heal' ? '連擊回氣 +6' : e.what === 'ward' ? '還魂符' : '龍鱗護盾', e.what === 'heal' ? '#7fe07a' : e.what === 'ward' ? '#ffe28a' : '#7ce6ff', 1.05)
    else if (e.k === 'revive') floatText(e.x, 2.1, e.z, '重新站起', '#7fe07a', 1.1)
    else if (e.k === 'roar') { shock(e.x, e.z, 3.6, 0xff5a3c); shake = max(shake, 0.3) }
    else if (e.k === 'cut') { const v = foes.get(e.id); if (v && !v.boss) v.spin = 1; spark(e.x + sin(e.yaw) * 1.6, 1, e.z + cos(e.yaw) * 1.6, 1.4) }
    else if (e.k === 'level') { floatText(e.x, 2.4, e.z, `升級 Lv.${e.level}`, '#ffe28a', 1.25); shock(e.x, e.z, 1.2, 0xffe28a) }
    else if (e.k === 'realm') setRealm(e.index)
    else if (e.k === 'ring') { shock(e.x, e.z, 1.0, 0x8fdcff); puff(e.x, e.z, 0x8fdcff, 8, 0.4) }
    else if (e.k === 'surge') { for (let i = 0; i < 9; i++) puff(e.x + (Math.random() - 0.5) * e.w, -4.2 + i, 0x8fdcff, 4, 0.3); shake = max(shake, 0.12) }
    else if (e.k === 'phase') banner(e.type === 'dragon'
      ? '<h2><small>滄海龍王</small>怒潮</h2><p>龍王召來潮靈；之後兩岸會同時起浪，水圈也變成連吐兩圈</p>'
      : e.type === 'tengu'
      ? '<h2><small>青竹天狗</small>竹嵐</h2><p>天狗召來竹影忍，直線斬變成五連，腳下還會有竹筍破土——看到紅圈就離開</p>'
      : '<h2><small>落楓劍聖</small>落楓亂舞</h2><p>劍聖召來角靈，並開始在腳下落下葉刃——看到紅圈就離開</p>', 2.6)
    else if (e.k === 'stage') {
      const head = e.boss ? '首領' : `小關 ${e.stage + 1}／${state.stages - 1}`
      banner(`<h2><small>第${'一二三四五六七八'[state.realmIndex]}境　${state.realm}　${head}</small>${esc(e.name)}</h2><p>${esc(state.hint)}</p>${e.stage === 0 && state.realmIndex === 0 ? rollCards() : ''}`, e.stage === 0 ? 4.2 : 3)
    } else if (e.k === 'clear') banner(e.realmDone
      ? `<h2><small>${esc(e.realm)}　通關</small>餘燼歸於平靜</h2><p>全員體力回滿，啟程前往下一境</p>`
      : '<h2><small>小關完成</small>餘燼暫熄</h2><p>全員回復體力，倒下的旅人重新站起</p>', 2.4)
  }
  if (state.realmIndex !== realmShown && state.phase !== 'lobby') setRealm(state.realmIndex) // 途中加入或重連時補上
  if (state.phase !== phaseSeen) {
    phaseSeen = state.phase
    show('levelup', state.phase === 'levelup'); pickKey = ''
    if (state.phase === 'levelup') $('banner').classList.remove('on')
    show('lobby', state.phase === 'lobby')
    const over = state.phase === 'defeat' || state.phase === 'victory'
    show('end', over)
    if (over) {
      const win = state.phase === 'victory'
      $('endTitle').textContent = win ? '三境通關' : '旅途中斷'
      $('endText').textContent = win ? '落楓劍聖、青竹天狗與滄海龍王相繼倒下，三境的餘燼歸於平靜。第四境「熔火峰」尚未開放。' : `全員倒在${state.realm}「${state.stageName}」。重試會從這一關重新開始，沿用這趟抽到的種族、職業、等級與強化。`
      $('again').textContent = win ? '再走一趟（重新抽選）' : '再試一次（Enter）'
      $('fresh').style.display = win ? 'none' : ''
      $('endStats').innerHTML = '<tr><th>旅人</th><th>組合</th><th>等級</th><th>造成傷害</th><th>擊倒</th></tr>' + state.players.map((p) => `<tr><td>${esc(p.name)}</td><td>${RACES[p.race]}・${JOBS[p.job]}</td><td>Lv.${p.level}</td><td>${p.dealt}</td><td>${p.kills}</td></tr>`).join('')
      $('banner').classList.remove('on')
      // 通關點數：以旅途 ID 為憑，同一趟只領一次（重新整理或重連也不會多領）
      const got = win ? claim(profile, state.award) : 0
      if (got) saveProfile()
      $('endPoints').innerHTML = !win ? '' : got
        ? `獲得通關點數 <b>+${got}</b>${state.award.flawless ? '（含全程未全滅的加成）' : ''}，目前共 <b class="pts"></b> 點`
        : '這趟旅途的點數已經領過，目前共 <b class="pts"></b> 點'
      $('endShop').style.display = win ? '' : 'none'
      drawPoints()
    }
  }
}
// 強化選擇面板：本機模式列出每位要選的旅人，連線模式只列自己；內容變了才重畫
function updatePicks() {
  if (!state || state.phase !== 'levelup') return
  const mine = state.players.filter((p) => p.pick && (mode !== 'net' || p.id === myId))
  const waiting = state.players.filter((p) => p.pick && !mine.includes(p))
  const key = mine.map((p) => `${p.id}:${p.pend}:${p.pick.cur}:${p.pick.opts.map((o) => o.key)}`).join('|') + '#' + waiting.length
  $('pickTime').textContent = `${Math.ceil(state.pickLeft)} 秒後自動選定`
  if (key === pickKey) return
  pickKey = key
  const keys = (p) => mode === 'duo' ? (p.slot === 0 ? 'A／D 選擇，J 確定' : p.slot === 1 ? '←／→ 選擇，. 確定' : '手把左右選擇，A 確定') : 'A／D 或 ←／→ 選擇，J 確定，也可直接點選'
  $('picks').innerHTML = mine.map((p) => `<div class="pickrow" style="--c:${css(SLOT_COLORS[p.slot % 4])}">
    <h3>${esc(p.name)}　<em>${RACES[p.race]}・${JOBS[p.job]}　Lv.${p.level}</em>${p.pend > 1 ? `　還有 ${p.pend} 次` : ''}<small>${keys(p)}</small></h3>
    <div class="opts">${p.pick.opts.map((o, i) => `<button data-id="${p.id}" data-pick="${i}" class="${i === p.pick.cur ? 'cur' : ''}"><b>${esc(o.name)}</b><span>${esc(o.desc)}</span><i>${'●'.repeat(o.n)}${'○'.repeat(o.max - o.n)}</i></button>`).join('')}</div></div>`).join('')
    + (mine.length ? '' : '<p class="note">你這一關沒有升級。</p>')
    + (waiting.length ? `<p class="note">等待 ${waiting.map((p) => esc(p.name)).join('、')} 選擇強化…</p>` : '')
}
function updateHud(now) {
  if ($('banner').classList.contains('on') && now > bannerUntil) $('banner').classList.remove('on')
  if (!state || state.phase === 'lobby') return
  // 會變動的結構（人數、組合、關卡）才重建，其餘只改寬度
  updatePicks()
  const key = state.players.map((p) => `${p.id}:${p.race}:${p.job}:${p.name}`).join('|') + `#${state.realmIndex}#${state.stage}#${mode}`
  if (key !== hudKey) {
    hudKey = key
    $('cards').innerHTML = state.players.map((p) => `<div class="card" id="card-${p.id}" style="--c:${css(SLOT_COLORS[p.slot % 4])}">
      <h3><span>${esc(p.name)}</span><em>${RACES[p.race]}・${JOBS[p.job]}</em></h3>
      <p>${TECHNIQUES[p.job]}：${JOB_NOTES[p.job]}<br>${RACE_PASSIVES[p.race]}</p>
      <div class="bar"><i></i><i class="sh"></i></div><div class="cd"><i></i></div>
      <div class="xp"><b></b><div><i></i></div></div><div class="ups"></div><div class="tags"></div></div>`).join('')
    const pips = Array.from({ length: state.stages }, (_, i) => `<i class="${i < state.stage ? 'done' : i === state.stage ? 'now' : ''} ${i === state.stages - 1 ? 'boss' : ''}"></i>`).join('')
    document.title = `燼之旅　｜　${state.realm}`
    $('stage').innerHTML = `<b>${state.realm}</b>${state.boss ? '首領' : `小關 ${state.stage + 1}／${state.stages - 1}`}　${esc(state.stageName)}<span id="pips">${pips}</span><small id="wave"></small>`
    $('help').innerHTML = mode === 'duo'
      ? '一號 <kbd>WASD</kbd> 移動 <kbd>J</kbd> 攻擊 <kbd>K</kbd> 閃身<br>二號 方向鍵 移動 <kbd>.</kbd> 攻擊 <kbd>/</kbd> 閃身<br>倒地的同伴：靠近 2.5 秒可扶起'
      : `<kbd>WASD</kbd>／方向鍵 移動　<kbd>J</kbd> 攻擊　<kbd>K</kbd>／<kbd>空白</kbd> 閃身${mode === 'net' ? '<br>倒地的同伴：靠近 2.5 秒可扶起' : ''}`
  }
  const w = $('wave')
  if (w) w.textContent = state.phase === 'fight' && !state.boss ? `第 ${state.wave + 1}／${state.waves} 波　剩餘 ${state.enemies.length}` : ''
  for (const p of state.players) {
    const c = $('card-' + p.id)
    if (!c) continue
    c.classList.toggle('down', p.state === 'down')
    const bar = c.querySelector('.bar')
    bar.classList.toggle('low', p.hp <= p.maxHp * 0.3)
    bar.children[0].style.width = (100 * p.hp) / p.maxHp + '%'
    bar.children[1].style.width = min(100, (100 * p.shield) / p.maxHp) + '%'
    c.querySelector('.cd i').style.width = 100 * (1 - p.cd) + '%'
    // 等級與經驗各人獨立
    c.querySelector('.xp b').textContent = `Lv.${p.level}`
    c.querySelector('.xp i').style.width = min(100, (100 * p.xp) / p.need) + '%'
    const ups = UP_ORDER.filter((k) => p.up[k]).map((k) => `${k === 'tech' ? TECHNIQUES[p.job] : k === 'race' ? RACES[p.race] : UPGRADES[k].name}×${p.up[k]}`).join('　')
    const upEl = c.querySelector('.ups'); if (upEl.textContent !== ups) upEl.textContent = ups
    const tags = []
    if (p.state === 'down') tags.push(p.revive > 0 ? `扶起中 ${Math.round(p.revive * 100)}%` : '倒地——等待同伴扶起')
    if (p.slow) tags.push('潮池減速')
    if (p.ward) tags.push('還魂符')
    if (p.haste) tags.push('狐步加速')
    if (p.homing) tags.push('追擊就緒')
    if (p.pend > 0 && state.phase !== 'levelup') tags.push('過關後選強化')
    if (p.shield > 0) tags.push(`護盾 ${p.shield}`)
    if (p.race === 0 && p.combo % 3 === 2) tags.push('下一擊回氣')
    c.querySelector('.tags').textContent = tags.join('　')
  }
  const boss = state.enemies.find((e) => ENEMY[e.type].boss || ENEMY[e.type].elite)
  $('boss').style.display = boss ? 'block' : 'none'
  if (boss) { $('boss').firstElementChild.textContent = ENEMY[boss.type].name + (boss.p2 && P2_NAME[boss.type] ? '・' + P2_NAME[boss.type] : ''); $('boss').querySelector('i').style.width = (100 * boss.hp) / boss.maxHp + '%' }
}

// ---------- 每格：把狀態畫出來 ----------
const camLook = new V(0, 0.72, 1.5), tmp = new V()
let camDist = 13.4
function project(x, y, z) {
  tmp.set(x, y, z).project(camera)
  return [(tmp.x * 0.5 + 0.5) * innerWidth, (-tmp.y * 0.5 + 0.5) * innerHeight, tmp.z < 1]
}
function drawHero(v, p, dt, t, age) {
  const { hero } = v
  const k = mode === 'net' ? 22 : 60
  v.x = damp(v.x, p.x, k, dt); v.z = damp(v.z, p.z, k, dt)
  if (hypot(v.x - p.x, v.z - p.z) > 3) { v.x = p.x; v.z = p.z }
  v.yaw += wrap(p.yaw - v.yaw) * (1 - Math.exp(-k * dt))
  // 動作切換（出手、閃身、受擊、倒地、接下一擊）時，從目前姿勢以 0.1 秒混合過去
  const swing = p.swing < 0 ? -1 : p.swing + age / kit.swingScale[p.job]
  const dodge = p.dodge < 0 ? -1 : p.dodge + age
  if (p.state !== v.state || (swing >= 0 && swing < v.swing - 0.2) || (swing >= 0 && v.swing < 0)) { v.from = kit.capturePose(hero); v.mix = 0 }
  v.state = p.state; v.swing = swing
  v.hurt = damp(v.hurt, p.state === 'hurt' ? 1 : 0, p.state === 'hurt' ? 30 : 9, dt)
  v.down = damp(v.down, p.state === 'down' ? 1 : 0, 9, dt)
  hero.root.position.set(v.x, 0.34 * v.down, v.z)
  hero.root.rotation.set((-PI / 2) * v.down, v.yaw, 0) // 倒地暫以向後躺平表示，待 Codex 補正式動作
  kit.poseHero(hero, { t, gait: min(1, p.gait) * (1 - v.down), cycle: p.step, swing, dodge, hurt: max(v.hurt, v.down * 0.6) })
  if (v.mix < 1) { v.mix = min(1, v.mix + dt / 0.1); kit.blendPose(hero, v.from, kit.smooth(v.mix)) }
  hero.root.visible = !(p.inv && p.state !== 'down' && p.state !== 'dodge' && Math.floor(t * 14) % 2) // 受擊後的無敵時間閃爍
  v.ring.position.set(v.x, 0.03, v.z)
  v.ring.material.opacity = p.state === 'down' ? 0.35 : 0.85
}
function drawBoss(v, e, dt, t, age) {
  const { hero } = v
  const px = v.x, pz = v.z
  v.x = damp(v.x, e.x, 30, dt); v.z = damp(v.z, e.z, 30, dt)
  v.yaw += wrap(e.yaw - v.yaw) * (1 - Math.exp(-25 * dt))
  const speed = hypot(v.x - px, v.z - pz) / max(dt, 1e-4)
  v.gait = damp(v.gait, min(1, speed / 2.4), 10, dt)
  v.step += (speed * dt / (2.094 * v.def.scale)) * 2 * PI
  // 扇形斬：預兆期間蓄勢，預兆填滿的瞬間正好揮到接觸點（0.457），之後以實際速度收刀
  const et = e.t + age
  let swing = v.swing
  if (e.state === 'fan' || e.state === 'cut') swing = 0.1 + (v.contact - 0.1) * min(1, et / e.dur)
  else if (e.state === 'dash') swing = e.go ? 0.5 : 0.3 * min(1, et / e.dur)
  else if (e.state === 'spit') swing = 0.1 + (v.contact - 0.1) * min(1, et / e.dur)
  else if (['rain', 'roar', 'leap', 'surge'].includes(e.state)) swing = 0.3 + 0.03 * sin(t * 9)
  else if (swing >= 0) { swing += dt; if (swing >= 1.24) swing = -1 }
  if (e.state !== v.state) { v.from = kit.capturePose(hero); v.mix = 0 }
  v.state = e.state; v.swing = swing
  // 躍擊：以拋物線表示騰空（暫代，待 Codex 補正式動作）
  v.air = e.state === 'leap' ? sin(PI * min(1, et / e.dur)) * 3.2 : damp(v.air, 0, 30, dt)
  hero.root.position.set(v.x, e.state === 'spawn' ? -1.2 * (1 - min(1, et / 0.9)) : v.air, v.z)
  hero.root.rotation.y = v.yaw
  kit.poseHero(hero, { t, gait: v.gait, cycle: v.step, swing, dodge: e.go ? 0.37 : -1, hurt: 0 })
  if (v.mix < 1) { v.mix = min(1, v.mix + dt / 0.1); kit.blendPose(hero, v.from, kit.smooth(v.mix)) }
  hero.root.visible = !(e.flash && Math.floor(t * 30) % 2)
}
function drawSpirit(v, e, dt, t, age) {
  const { sp } = v, et = e.t + age
  v.x = damp(v.x, e.x, 30, dt); v.z = damp(v.z, e.z, 30, dt)
  v.yaw += wrap(e.yaw - v.yaw) * (1 - Math.exp(-25 * dt))
  v.react = max(0, v.react - dt * 2.6); v.spin = max(0, v.spin - dt * 3)
  let y = 0.88 + 0.079 * sin(t * 4 + e.id), pitch = 0, roll = 0.07 * sin(4 * t + e.id), scale = 1
  // 以下各狀態的姿勢是用現有角靈模型湊的暫代演出
  if (e.state === 'spawn') { scale = kit.smooth(et / 0.9); y += 0.6 * (1 - scale) }
  else if (e.state === 'aim') { pitch = 0.75 * kit.smooth(et / 0.5); y -= 0.25 * kit.smooth(et / 0.5) } // 壓低雙角
  else if (e.state === 'charge') { pitch = 0.85; y -= 0.3 }
  else if (e.state === 'windup') { pitch = -0.45 * kit.smooth(et / 0.3); scale = 1 + 0.08 * sin(et * 40) }
  else if (e.state === 'lunge') pitch = 0.6
  else if (e.state === 'dazed') { roll = 0.35 * sin(t * 9); y -= 0.35; pitch = 0.3 }
  else if (e.state === 'surge') { pitch = -0.4; y += 0.25 + 0.05 * sin(et * 20) }
  else if (e.state === 'cast') { scale = 1 + (e.type === 'tide' ? 0.35 : 0.2) * kit.smooth(et / 0.8); pitch = -0.3 * kit.smooth(et / 0.8); if (e.type === 'sprout') y -= 0.3 * kit.smooth(et / 0.8) }
  else if (e.state === 'mark') { pitch = -0.5 * kit.smooth(et / 0.4); y -= 0.2 * kit.smooth(et / 0.4); scale = 1 + 0.06 * sin(et * 40) } // 竹影忍收身蓄勢
  else if (e.state === 'thrust') { pitch = 1.0; y -= 0.25 }
  else if (e.state === 'fan' || e.state === 'cut') { const u = min(1, et / e.dur); pitch = -0.5 * kit.smooth(u * 1.4) + 1.1 * kit.smooth((u - 0.8) * 5); y += 0.3 * kit.smooth(u * 1.4) }
  pitch -= v.react * 0.6; y += v.react * 0.247
  sp.root.position.set(v.x, 0, v.z)
  sp.root.rotation.y = v.yaw + v.spin * v.spin * 2 * PI
  sp.p.position.y = y
  sp.p.rotation.set(pitch, 0, roll)
  sp.p.scale.setScalar(scale)
  const lit = e.flash ? 0.55 : e.state === 'cast' ? 0.5 * kit.smooth(et / 0.8) : e.state === 'mark' ? 0.3 * kit.smooth(et / 0.6) : e.state === 'aim' ? 0.25 * kit.smooth(et / 0.6) : 0
  for (const m of v.mats) m.emissive.setRGB(lit, lit * (e.flash ? 1 : 0.45), lit * (e.flash ? 1 : 0.1))
}
function drawWorld(dt, t) {
  const age = mode === 'net' ? min(0.1, (performance.now() - stateAt) / 1000) : 0
  // 旅人
  const seen = new Set()
  for (const p of state.players) { if (p.race < 0) continue; seen.add(p.id); drawHero(heroView(p), p, dt, t, age) }
  for (const [id, v] of heroes) if (!seen.has(id)) { dropHero(v); heroes.delete(id) }
  // 敵人
  seen.clear()
  for (const e of state.enemies) { seen.add(e.id); const v = foeView(e); v.boss ? drawBoss(v, e, dt, t, age) : drawSpirit(v, e, dt, t, age) }
  for (const [id, v] of foes) if (!seen.has(id)) { dropFoe(v); foes.delete(id) }
  // 投射物
  seen.clear()
  for (const s of state.shots) {
    seen.add(s.id)
    let m = shots.get(s.id)
    if (!m) { m = kit.ball(scene, s.kind === 'bolt' ? boltMat : emberMat, 0, 0, 0, s.kind === 'bolt' ? 0.144 : 0.17); m.castShadow = false; shots.set(s.id, m) }
    m.position.set(s.x + s.vx * age, 1.0 + 0.05 * sin(t * 20 + s.id), s.z + s.vz * age)
  }
  for (const [id, m] of shots) if (!seen.has(id)) { m.removeFromParent(); shots.delete(id) }
  // 地面預兆
  seen.clear()
  for (const h of state.hazards) {
    seen.add(h.id)
    const v = decalView(h)
    v.g.position.x = h.x; v.g.position.z = h.z; v.g.rotation.y = h.yaw
    if (h.kind === 'ring') {
      const r = h.r + (mode === 'net' ? 3.2 * age : 0)
      v.ring.geometry.dispose(); v.ring.geometry = new T.RingGeometry(max(0.01, r - h.band / 2), r + h.band / 2, 56).rotateX(-PI / 2)
      v.ring.material.opacity = 0.75 * min(1, (1 - h.p) * 4)
      continue
    }
    const p = min(1, h.p)
    if (h.kind === 'line') v.fill.scale.set(1, 1, max(0.001, p)); else v.fill.scale.setScalar(max(0.001, p))
  }
  for (const [id, v] of decals) if (!seen.has(id)) { v.g.removeFromParent(); v.geo.dispose(); decals.delete(id) }
  // 石燈籠：旅人走到燈後（鏡頭在南面）時淡出上半部
  for (const L of lanternTops) {
    const hide = state.players.some((p) => abs(p.x - L.x) < 0.8 && p.z < L.z + 0.1 && p.z > L.z - 1.9)
    L.a = damp(L.a, hide ? 0.28 : 1, 10, dt)
    for (const m of L.mats) { m.opacity = L.a; m.depthWrite = L.a > 0.95 }
  }
  // 鏡頭：斜上俯角約 40°、垂直視野 34°，跟著旅人的中心；多人散開時拉遠
  const live = state.players.filter((p) => p.race >= 0)
  if (live.length) {
    let cx = 0, cz = 0, spread = 0
    for (const p of live) { cx += p.x / live.length; cz += p.z / live.length }
    // 有菁英或首領時把牠帶進畫面
    const big = state.enemies.find((e) => ENEMY[e.type].boss || ENEMY[e.type].elite)
    if (big) { cx += (big.x - cx) * 0.3; cz += (big.z - cz) * 0.3; spread = hypot(big.x - cx, big.z - cz) * 0.8 }
    for (const p of live) spread = max(spread, hypot(p.x - cx, p.z - cz))
    camLook.x = damp(camLook.x, Math.max(-4.2, Math.min(4.2, cx)), 5, dt)
    camLook.z = damp(camLook.z, Math.max(-6, Math.min(2.6, cz)) + 0.3, 5, dt)
    camDist = damp(camDist, (13.4 + max(0, spread - 2.5) * 1.5) * max(1, 1.32 / camera.aspect), 4, dt)
  }
}
function drawFx(dt, t) {
  for (const s of sparks) {
    if (!s.g.visible) continue
    s.t += dt
    const h = 0.457 + s.t // 與畫廊命中火花相同的時間曲線
    s.g.quaternion.copy(camera.quaternion)
    s.g.scale.setScalar((0.28 + 0.64 * kit.ramp(h, 0.45, 0.63)) * s.size)
    s.g.children.forEach((o) => (o.scale.x = 0.22 * (1 - kit.ramp(h, 0.5, 0.64))))
    if (s.t > 0.2) s.g.visible = false
  }
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i]; r.t += dt
    const u = min(1, r.t / 0.35)
    r.m.scale.setScalar(r.r * (0.3 + 0.7 * kit.smooth(u))); r.m.material.opacity = 0.8 * (1 - u)
    if (u >= 1) { r.m.removeFromParent(); r.m.geometry.dispose(); r.m.material.dispose(); rings.splice(i, 1) }
  }
  for (let i = puffs.length - 1; i >= 0; i--) {
    const p = puffs[i]; p.t += dt; p.vy -= 6 * dt
    p.m.position.x += p.vx * dt; p.m.position.y = max(0.05, p.m.position.y + p.vy * dt); p.m.position.z += p.vz * dt
    p.m.rotation.set(p.t * 5, p.t * 3, 0); p.m.material.opacity = 1 - p.t / 0.8
    if (p.t > 0.8) { p.m.removeFromParent(); p.m.material.dispose(); puffs.splice(i, 1) }
  }
  for (const [i, m] of motes.entries()) {
    m.position.set(7 * sin(76 * i) + 0.5 * sin(i + t), (((i * 4.235 + 8 - t * 0.6) % 8) + 8) % 8, 5 * cos(i * 31) + sin(i + t * 0.72))
    m.rotation.set(t + i, i, t * 2); m.scale.set(1, 0.28, 1.6)
  }
}
function drawOverlay(dt) {
  ctx.clearRect(0, 0, innerWidth, innerHeight)
  if (!state) return
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'
  const unit = Math.max(11, innerWidth / 110)
  // 敵人血條（受傷後才顯示；菁英與首領用上方大血條）
  for (const e of state.enemies) {
    const def = ENEMY[e.type]
    if (def.boss || def.elite || e.hp >= e.maxHp) continue
    const [x, y, ok] = project(e.x, 1.75 * def.scale, e.z)
    if (!ok) continue
    const w = unit * 3.2
    ctx.fillStyle = '#1b0f14cc'; ctx.fillRect(x - w / 2 - 1, y - 3, w + 2, 6)
    ctx.fillStyle = '#ff5a3c'; ctx.fillRect(x - w / 2, y - 2, (w * e.hp) / e.maxHp, 4)
  }
  // 旅人名牌：多人時顯示，倒地者顯示扶起進度
  if (state.players.length > 1) for (const p of state.players) {
    if (p.race < 0) continue
    const [x, y, ok] = project(p.x, p.state === 'down' ? 1.0 : 2.35, p.z)
    if (!ok) continue
    ctx.font = `bold ${unit}px system-ui,sans-serif`
    ctx.lineWidth = 4; ctx.strokeStyle = '#0d1c21cc'; ctx.fillStyle = css(SLOT_COLORS[p.slot % 4])
    const label = p.state === 'down' ? (p.revive > 0 ? `扶起中 ${Math.round(p.revive * 100)}%` : '倒地') : p.name
    ctx.strokeText(label, x, y); ctx.fillText(label, x, y)
  }
  for (let i = floats.length - 1; i >= 0; i--) {
    const f = floats[i]; f.t += dt
    if (f.t > 0.8) { floats.splice(i, 1); continue }
    const [x, y, ok] = project(f.x, f.y + f.t * 1.1, f.z)
    if (!ok) continue
    ctx.globalAlpha = min(1, (0.8 - f.t) * 4)
    ctx.font = `bold ${unit * 1.35 * f.size}px system-ui,sans-serif`
    ctx.lineWidth = 5; ctx.strokeStyle = '#1b0f14'; ctx.fillStyle = f.color
    ctx.strokeText(f.text, x, y); ctx.fillText(f.text, x, y)
    ctx.globalAlpha = 1
  }
}

let last = performance.now()
function frame(now) {
  const dt = min(0.1, (now - last) / 1000), t = now / 1000
  last = now
  const pads = readPads()
  if (mode === 'solo' || mode === 'duo') {
    const want = mode === 'duo' ? min(MAX_PLAYERS, 2 + pads.length) : 1
    // 同機合作：每多接一支手把就多一位旅人
    for (let i = sim.players.size; i < want; i++) sim.addPlayer('k' + i, `旅人${'一二三四'[i]}`, null, profile.perks)
    localInputs(sim.players.size, pads).forEach((inp, i) => sim.setInput('k' + i, inp))
    sim.step(dt)
    state = sim.snapshot(); stateAt = now
    onState()
  } else if (mode === 'net' && ws && ws.readyState === 1) {
    const inp = localInputs(1, pads)[0], s = JSON.stringify(inp)
    if (s !== lastSent || now - sentAt > 250) { lastSent = s; sentAt = now; ws.send(JSON.stringify({ type: 'ember_input', ...inp })) }
  }
  if (state && state.phase !== 'lobby') drawWorld(dt, t)
  drawFx(dt, t)
  // 沿用畫廊的鏡頭參數：仰角 0.693、方位角 -0.15
  shake = max(0, shake - dt * 1.2)
  const sx = shake ? (Math.random() - 0.5) * shake : 0, sy = shake ? (Math.random() - 0.5) * shake : 0
  camera.position.copy(camLook).addScaledVector(tmp.set(sin(-0.15) * cos(0.693), sin(0.693), cos(-0.15) * cos(0.693)), camDist)
  camera.position.x += sx; camera.position.y += sy
  camera.lookAt(camLook.x + sx, camLook.y + sy, camLook.z)
  renderer.render(scene, camera)
  camera.updateMatrixWorld()
  drawOverlay(dt)
  updateHud(now)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

// 供自動化測試與除錯讀取目前狀態
window.__ember = { get state() { return state }, get sim() { return sim }, get mode() { return mode }, heroes, foes }
