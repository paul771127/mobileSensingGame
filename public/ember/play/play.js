import {relicIcon} from './relic-icons.js'
import {drawRelics} from './relic-art.js'
const relicViews=new Map()
import {legacyArt} from './legacy/bridge.js'
import {SKILLS, MOVES} from './legacy/skills.js'
import {altarUi, skillIcon} from './altar-ui.js'
import {theater, shotOf} from './story/theater.js'
import {gravity, toHold, cleanHold, shaker, vertical, gesturer, sameGesture} from './pad-hold.js'
import {smoother, predictor} from './net-smooth.js'
import {resolve as simResolve, useWorld as simWorld, PLAYER_R} from './sim.js'
import * as tale from './story/rules.js'
import {ultimateArt,castPose} from './ultimate-art.js'
import {crest,paintRing} from './ultimate-ui.js'
import {rankArt} from './rank-art.js'
import {dress} from './heritage.js'
import {relics,routes,terms} from './journey.js'
import {pairPad} from './pair-pad.js'
import { stylePose,styleFx } from './style-art.js'
import { drawField } from './wild-art.js'
import { labels } from './wild.js'
const fieldViews=new Map()
import { PATHS, buildNames, refined } from './paths.js'
import {retrySummary, progressCard} from './rekindle.js'
import {installSound, soundtrack, rewardSound, legacySound} from './audio/mixer.js'
import {emblem,icons,JOB_ICONS} from './maple-ui.js'
import {makeTrail,updateTrail,warning,projectile,arcEffect,disposeFx,gesture,statusFx,updateStatus} from './maple-fx.js'
import {court} from './maple-court.js'
import {makeFoe,drawFoe,disposeFoe} from './maple-cast.js'
// 《燼之旅》遊玩入口：渲染、輸入、介面與連線。玩法規則全在 sim.js，這裡只把狀態畫出來。
// 單人與同機合作在瀏覽器內直接跑模擬；連線合作改由伺服器跑同一份模擬並廣播狀態。
import * as kit from '../kit.js'
import { RESCUE_RADIUS, RESCUE_SECONDS, PLAYER_SCALE, MAP_SCALE, EmberSim, RACES, JOBS, TECHNIQUES, RACE_PASSIVES, DASH_TRAITS, ULTS, JOB, JOB_NOTES, ENEMY, MAX_PLAYERS, UPGRADES } from './sim.js'
import { SHOP, PERK_KEYS, JOB_COST, cleanProfile, buy, claim, claimStage, priceOf, unlockJob, carry } from './meta.js'
import {impact} from './realm-fx.js'
import {atlas,realmCourt} from './realms.js'
import {hasCast,actor,poseActor,releaseActor} from './realm-cast.js'
import {makeZone,drawZone,disposeZone,makeThrown,drawThrown,makeCore,drawCore,disposeCore,dropShot,tell,burst,clipBeam} from './battle-fx.js'

const { T, V } = kit
const { PI, sin, cos, min, max, abs, hypot } = Math
const $ = (id) => document.getElementById(id)
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt))
const wrap = (a) => { a = (a + PI) % (2 * PI); if (a < 0) a += 2 * PI; return a - PI }
installSound()
const SLOT_COLORS = [0x59c8ff, 0xffd34d, 0x7dff9a, 0xff8ad1]
const css = (hex) => '#' + hex.toString(16).padStart(6, '0')
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// ---------- 場景：沿用畫廊的燈光、各境場景與斜上方鏡頭 ----------
const scene = new T.Scene()
const ultArt = ultimateArt(scene)
const legacy = legacyArt(scene,legacySound)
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
const {sun,hemi,rim}=kit.lightRig(scene)
Object.assign(sun.shadow.camera,{left:-13,right:13,top:13,bottom:-13})
sun.shadow.camera.updateProjectionMatrix()
let env
function setCourt(realm, stage){
 const key = realm === 0 ? stage : realm+'-'+stage
 if(env?.index===key)return
 env?.dispose()
 env = realm === 0 ? court(scene, stage) : realmCourt(scene, realm, stage)
 scene.background=new T.Color(env.sky)
 scene.fog=new T.FogExp2(env.sky,realm === 0 ? .022 : .028)
 sun.color.set(env.sunColor)
 const night = realm === 0 && (stage === 2 || stage === 6)
 hemi.intensity=night?1.12:1.49
 rim.color.set(night?0x86caff:realm === 0 && stage===7?0xff6a42:0xffe9c2)
}
setCourt(0, 0)
const motes = Array.from({ length: 48 }, () => kit.mesh(scene, new T.OctahedronGeometry(0.043), kit.gold))

// ---------- 旅人與敵人的模型 ----------
const heroes = new Map(), foes = new Map(), shots = new Map(), decals = new Map(), zones = new Map()
const ringGeo = new T.RingGeometry(0.36, 0.47, 32).rotateX(-PI / 2)
function heroView(p) {
  let v = heroes.get(p.id)
  if (v && (v.race !== p.race || v.job !== p.job)) { dropHero(v); heroes.delete(p.id); v = null }
  if (!v) {
    const hero = kit.buildHero(scene, p.race, p.job)
    hero.sway = dress(hero)
    hero.root.scale.setScalar(PLAYER_SCALE)
    hero.root.rotation.order = 'YXZ'
    // 腳下的識別圈不做深度測試，被樹冠或燈籠擋住時仍看得到位置
    const ring = new T.Mesh(ringGeo, new T.MeshBasicMaterial({ color: SLOT_COLORS[p.slot % 4], transparent: true, opacity: 0.85, depthTest: false }))
    ring.scale.setScalar(PLAYER_SCALE)
    ring.renderOrder = 5
    scene.add(ring)
    v = { hero, ring, trail:makeTrail(scene,p.job),offTrail:p.job===4?makeTrail(scene,4):null,status:statusFx(scene),dx:0,dz:0, race: p.race, job: p.job, x: p.x, z: p.z, yaw: p.yaw, state: p.state, swing: -1, hurt: 0, down: 0, from: null, mix: 1 }
    v.status.scale.setScalar(PLAYER_SCALE)
    heroes.set(p.id, v)
  }
  return v
}
function dropHero(v) { disposeFx(v.trail.o);if(v.offTrail)disposeFx(v.offTrail.o);disposeFx(v.status); kit.disposeHero(v.hero); v.ring.material.dispose(); v.ring.removeFromParent() }
const fallen=[],arcs=[],bursts=[]
const P2_NAME = {saint:'落楓亂舞',tengu:'竹嵐',dragon:'怒潮',...Object.fromEntries(atlas.slice(3).map(a=>[a[0],a[4]]))}
const P2_HINT = {
  saint: '劍聖召來角靈，並開始在腳下落下葉刃——看到紅圈就離開',
  tengu: '天狗召來竹影忍，直線斬變成五連，腳下還會有竹筍破土——看到紅圈就離開',
  dragon: '龍王召來潮靈；之後兩岸會同時起浪，水圈也變成連吐兩圈',
  raksha: '羅剎召來熔岩鬼；地縫改成連炸三輪，還會降下火球雨',
  queen: '女王召來霜弓衛；光束同時經兩根冰柱反射，箭也變成五向',
  oracle: '巫王召來晶巫；之後一次召四顆晶核、折線變成三道',
  fox: '狐仙召來燈火妖；分身更頻繁，燈籠串變成五串',
  eclipse: '魔君召來蝕刃，並加入雪夜女王、千鏡巫王與萬燈狐仙的招式',
}
// 混合波次依敵種選取模型。
function foeView(e){
 let v=foes.get(e.id)
 const def=ENEMY[e.type],model=def.model||e.type
 if(v&&v.sim!==e.type){dropFoe(v);v=null}
 if(!v){
  v=def.still?makeCore(scene,e,def):hasCast(model)?actor(scene,{...e,type:model},def):makeFoe(scene,e,def)
  v.rank = rankArt(v,def,e.type)
  v.sim=e.type
  foes.set(e.id,v)
 }
 return v
}
function dropFoe(v){v.core?disposeCore(v):v.realm?releaseActor(v):disposeFoe(v)}
function poseFoe(v,e,dt,t,age) {
  const pose = v.core ? drawCore : v.realm ? poseActor : drawFoe
  pose(v,e,dt,t,age)
  v.rank?.(e,t,dt)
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
const puffGeo = new T.OctahedronGeometry(0.104).scale(1,.27,.58)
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
const dangerMat = () => new T.MeshBasicMaterial({ color: 0xff3b2f, transparent: true, opacity: 0.2, depthWrite: false, side: T.DoubleSide })
function decalView(h) {
  let v = decals.get(h.id)
  if (v) return v
  if(h.kind==="line" && h.fx)h=clipBeam(h,env.map?.obstacles)
  // 敵人招式的地面預兆（金邊與進度填色）：外框是範圍，內層隨時間填滿，填滿即出手
  let geo
  if (h.kind === 'ring') return ringDecal(h)
  if (h.kind === 'fan') geo = new T.CircleGeometry(h.r, 40, PI / 2 - h.arc / 2, h.arc)
  else if (h.kind === 'circle') geo = new T.CircleGeometry(h.r, 36)
  else geo = new T.PlaneGeometry(h.w, h.len).translate(0, h.len / 2, 0)
  geo.rotateX(PI / 2)
  const g = new T.Group(), base = new T.Mesh(geo, dangerMat()), fill = new T.Mesh(geo, dangerMat())
  fill.material.opacity = 0.42; fill.position.y = 0.004
  g.add(base, fill); g.position.y = 0.03; scene.add(g)
  v = { g, fill, geo, mark:warning(g,h,state.realmIndex) }
  v.tell=tell(g,h)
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
let savedOk = true // 存檔寫不進去（無痕模式等）時，結算卡會提醒點數只留到關閉頁面
function saveProfile() { try { localStorage.setItem('ember-profile', JSON.stringify(profile)); savedOk = true } catch { savedOk = false } }

// ---------- 輸入 ----------
const held = new Set()
const press = [{ a: 0, d: 0, s: 0 }, { a: 0, d: 0, s: 0 }, { a: 0, d: 0, s: 0 }, { a: 0, d: 0, s: 0 }] // 各本機座位的累計按下次數
const KEYMAP = {
  solo: [{ up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], atk: ['KeyJ', 'KeyZ', 'Mouse0'], dodge: ['KeyK', 'KeyX', 'Space', 'ShiftLeft', 'ShiftRight'], ult: ['KeyL', 'KeyC'], skill: ['KeyI', 'KeyV'] }],
  duo: [
    { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], atk: ['KeyJ', 'KeyF'], dodge: ['KeyK', 'KeyG', 'Space'], ult: ['KeyL', 'KeyH'], skill: ['KeyI', 'KeyT'] },
    { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], atk: ['Period', 'Numpad1', 'Numpad0'], dodge: ['Slash', 'Numpad2', 'NumpadDecimal'], ult: ['Comma', 'Numpad3'], skill: ['KeyM', 'Numpad4'] },
  ],
}
let mode = null // solo | duo | net
const keymap = () => (mode === 'duo' ? KEYMAP.duo : KEYMAP.solo)
function keyDown(code) {
  if (held.has(code)) return
  held.add(code)
  // 鍵盤與滑鼠不再出招（使用者指定：電腦版強制用手機手把）；這裡只記按住的鍵給介面用
}
addEventListener('keydown', (e) => {
  if (document.querySelector(".ritual[open]")) return
  if (e.target.tagName === 'INPUT' || e.target.closest?.('#sound') && ['Space', 'Enter'].includes(e.code)) return
  if (playing() && e.code === 'KeyP') {
    if (!e.repeat) togglePause()
    return
  }
  if (state?.paused) return
  if (playing() && /^(Arrow|Space|Slash|Period)/.test(e.code)) e.preventDefault()
  if (e.code === 'Enter' && !e.repeat && endReady()) $('again').click()
  keyDown(e.code)
})
addEventListener('keyup', (e) => held.delete(e.code))
addEventListener('blur', () => held.clear())
renderer.domElement.addEventListener('mousedown', (e) => { if (e.button === 0) keyDown('Mouse0') })
addEventListener('mouseup', (e) => { if (e.button === 0) held.delete('Mouse0') })
addEventListener('contextmenu', (e) => e.preventDefault())
// 觸控：虛擬搖桿與兩顆按鈕，對應一號座位
const touch = { x: 0, z: 0, atk: false, ult: false, shake: false }
// 手機版＝觸控裝置：用這支手機自己的傾斜操作。電腦版一律要配對手機手把，鍵盤與實體手把不能操作旅人（使用者指定）
const MOBILE = matchMedia('(pointer:coarse)').matches
if (MOBILE) { $('touch').classList.add('on'); document.body.classList.add('mobile') }
// 手機版的傾斜：握法跟著畫面方向（直拿、橫拿），按「校正」以當下握姿為原點
const tilt = { on: false, origin: null, latest: null, x: 0, z: 0, zero: 0 }
const gripNow = () => cleanHold(((screen.orientation?.angle ?? window.orientation ?? 0) + 360) % 360)
addEventListener('deviceorientation', (e) => {
  if (!MOBILE || document.hidden || !Number.isFinite(e.beta) || !Number.isFinite(e.gamma)) return
  tilt.latest = gravity(e.beta, e.gamma)
  if (!tilt.on) return
  const now = toHold(tilt.latest, gripNow())
  if (!tilt.origin) tilt.origin = now
  const clampAxis = (v) => max(-1, min(1, v))
  tilt.x = clampAxis((now[0] - tilt.origin[0]) / 0.29); tilt.z = clampAxis((now[1] - tilt.origin[1]) / 0.29)
  if (hypot(tilt.x, tilt.z) < 0.12) tilt.x = tilt.z = 0
})
// 手機版的搖晃與手勢，和手機手把相同：上下搖晃＝詠唱（也用來救援），做出傳承技能的手勢＝出招
const ownShake = shaker(), ownFlick = gesturer()
let ownGrav = null
addEventListener('devicemotion', (e) => {
  const g = e.accelerationIncludingGravity
  if (!MOBILE || !tilt.on || document.hidden || !g || !Number.isFinite(g.x)) return
  const v = vertical(ownGrav, [g.x, g.y, g.z]), now = performance.now()
  ownGrav = v.grav
  touch.shake = ownShake(v.a, now)
  const me = state?.players.find((p) => p.id === (mode === 'net' ? myId : 'k0')), sk = me?.lg && SKILLS[me.lg.id]
  if (!sk?.active || touch.shake || me.rescue || !playing() || state.paused) return
  if (sameGesture(ownFlick([g.x - ownGrav[0], g.y - ownGrav[1], g.z - ownGrav[2]], ownGrav, e.rotationRate?.alpha || 0, gripNow(), now), sk.move)) press[0].s++
})
for (const ev of ['orientationchange', 'resize']) addEventListener(ev, () => { tilt.origin = null; tilt.x = tilt.z = 0 }) // 轉了畫面：以新的握姿重新歸零
$('tZero').addEventListener('click', async () => {
  try {
    if (!tilt.on && window.DeviceOrientationEvent?.requestPermission && (await DeviceOrientationEvent.requestPermission()) !== 'granted') throw Error()
    if (!tilt.on) await window.DeviceMotionEvent?.requestPermission?.().catch(() => {})
    tilt.on = isSecureContext && !!window.DeviceOrientationEvent
  } catch { tilt.on = false }
  tilt.origin = null; tilt.x = tilt.z = 0
  tilt.zero++ // 送進模擬：進關卡的手把確認
  $('tZero').textContent = tilt.on ? '校正' : '校正（無感測器，用搖桿）'
  $('touch').classList.toggle('nosensor', !tilt.on) // 沒有感測器才顯示虛擬搖桿
})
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
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('tAtk').addEventListener(ev, () => { touch.atk = false })
  $('tDodge').addEventListener('pointerdown', () => { press[0].d++ })
  $('tSkill').addEventListener('pointerdown', () => { press[0].s++ })
  $('tUlt').addEventListener('pointerdown', (e) => { $('tUlt').setPointerCapture(e.pointerId); touch.ult = true })
  $('tUlt').addEventListener('lostpointercapture', () => { touch.ult = false })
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
    const atk = b(0) || b(2), dodge = b(1) || b(5) || b(7), ult = b(3) || b(4), skill = b(6) // Y 或 LB 按住詠唱；LT 傳承技能
    const prev = padPrev.get(g.index) || {}
    out.push({ index: g.index, mx, mz, atk, ult, atkDown: atk && !prev.atk, dodgeDown: dodge && !prev.dodge, skillDown: skill && !prev.skill })
    if (b(9) && !prev.start) togglePause()
    padPrev.set(g.index, { atk, dodge, skill, start: b(9) })
  }
  return out
}
// 回傳各本機座位這一格的輸入（pads 為這一格讀到的手把，每格只讀一次以免漏掉按下瞬間）
// 結算畫面要先停留一下才接受按鍵或手機的攻擊鍵：連按攻擊時全隊倒下，不能一閃就開新旅途（落敗與通關都停 3 秒）
const endReady=()=>!!state&&$('end').classList.contains('on')&&!$('shop').classList.contains('on')&&!$('altar').classList.contains('on')&&['defeat','victory'].includes(state.phase)&&state.pt>=3
const phone=pairPad(press,pick,()=>{if(endReady())$('again').click()},requestPause)
function localInputs(seats, pads) {
  const maps = keymap(), out = []
  for (let i = 0; i < seats; i++) {
    const k = null // 鍵盤不再操作旅人（使用者指定：電腦版強制用手機手把；手機版用傾斜與觸控）
    let mx = 0, mz = 0, ah = false, c = false
    if (k) {
      const on = (list) => list.some((c) => held.has(c))
      mx = (on(k.right) ? 1 : 0) - (on(k.left) ? 1 : 0); mz = (on(k.down) ? 1 : 0) - (on(k.up) ? 1 : 0); ah = on(k.atk); c = on(k.ult)
    }
    if (i === 0 && (touch.ult || touch.shake)) c = true
    if (i === 0 && (touch.x || touch.z || touch.atk)) { mx = mx || touch.x; mz = mz || touch.z; ah = ah || touch.atk }
    const own = i === 0 && MOBILE && tilt.on && !touch.shake && !mx && !mz && (tilt.x || tilt.z) // 搖晃期間不移動 // 手機版：這支手機自己的傾斜
    if (own) { mx = tilt.x; mz = tilt.z }
    // 單人與連線：第一支手把併入一號；同機合作：手把依序當第三、四位
    const pad = null // 實體手把同樣停用
    if (pad) {
      if (pad.mx || pad.mz) { mx = pad.mx; mz = pad.mz }
      if (pad.atkDown) press[i].a++
      if (pad.dodgeDown) press[i].d++
      if (pad.skillDown) press[i].s++
      ah = ah || pad.atk; c = c || pad.ult
    }
    const remote=phone.input(i)
    const lean=!!remote&&!mx&&!mz
    if(lean){mx=remote.x||0;mz=remote.z||0}
    out.push({ mx, mz, a: press[i].a, d: press[i].d, s: press[i].s, ah:ah||!!remote?.hold, c:c||!!remote?.chant, tilt:lean||!!own, zero:(phone.zero(i)||0)+(i===0?tilt.zero:0) })
  }
  return out
}

// ---------- 模式：本機模擬或連線 ----------
let sim = null, ws = null, state = null, stateAt = 0, myId = null, lastSent = '', sentAt = 0
const playing = () => !!state && ['intro', 'fight', 'clear', 'levelup', 'story'].includes(state.phase)
const show = (id, on) => $(id).classList.toggle('on', on)
function requestPause(paused, version) {
  if (!playing()) return
  if (mode === 'net') {
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({type:'ember_cmd',cmd:'pause',paused,version}))
  } else sim.setPaused(paused, version)
}
function togglePause() {
  if (playing()) requestPause(!state.paused, state.pauseVersion)
}
$('pause').onclick = $('resume').onclick = togglePause
// 暫停時重新配對手把（重新整理或手機斷線後用）
$('pausePair').onclick = () => phone.show('', padSeats().find((i) => !phone.online(i)) ?? 0)
const padSeats = () => (MOBILE ? [] : mode === 'duo' ? [...Array(sim?.players.size || 2).keys()] : [0])
let padsWere = ''
// 暫停中回主選單：這趟旅途不保留，所以要按兩下確認（已入帳的逐關點數不受影響）
const MENU_ASK = '回主選單', MENU_SURE = '再按一次確認（這趟旅途不保留）'
$('toMenu').onclick = () => {
  if ($('toMenu').textContent !== MENU_SURE) { $('toMenu').textContent = MENU_SURE; return }
  leaveToMenu()
}
let pausedAt = null, frozenTime = 0
function pauseUI() {
  const paused = !!state?.paused
  $('pause').hidden = !playing() || paused
  $('paused').hidden = !paused
  if (paused && pausedAt === null) {
    pausedAt = performance.now()
    held.clear()
    touch.x = touch.z = 0
    touch.atk = false
    $('sound').open = false
    $('toMenu').textContent = MENU_ASK
    $('pausePair').hidden = MOBILE
    $('resume').focus()
  } else if (!paused && pausedAt !== null) {
    const elapsed = performance.now() - pausedAt
    frozenTime += elapsed
    bannerUntil += elapsed
    pausedAt = null
  }
}
// 電腦版：開始前每位旅人都要有配對好的手機
function needPads(n, text) {
  if (MOBILE) return false
  for (let i = 0; i < n; i++) if (!phone.online(i)) { phone.show(text + '（' + '一二三四'[i] + '號還沒配對）', i); return true }
  return false
}
function startLocal(kind) {
  if (kind === 'solo' && needPads(1, '電腦版要用手機當手把，請先掃碼配對')) return
  if (kind === 'duo' && needPads(max(2, phone.count()), '同機合作每位旅人各用一支手機，請依序配對')) return
  mode = kind
  sim = new EmberSim({ manualPicks: true, story: true, ready: true })
  // 同機合作的每個座位都用這台裝置的存檔物品
  sim.addPlayer('k0', $('name').value || '旅人一', null, carry(profile))
  if (kind === 'duo') for(let i=1;i<max(2,phone.count());i++)sim.addPlayer('k'+i,'旅人'+'一二三四'[i],null,carry(profile))
  sim.setDifficulty('k0', wantDiff)
  sim.startJourney()
  myId = 'k0'
  show('menu', false)
  $('net').textContent = ''
}
// ---------- 連線畫面平滑 ----------
// 別人與敵人：在兩個快照之間內插。自己：照本機輸入先走，再和伺服器對帳。只影響畫在哪，判定仍以伺服器為準
const netSmooth = smoother(), netMe = predictor({ resolve: simResolve, radius: PLAYER_R })
let netRtt = null, pingAt = 0, netInput = null, netShown = null
function netView(dt, now) {
  netShown = null
  if (mode !== 'net' || !state || !['intro', 'fight', 'clear'].includes(state.phase)) return
  const shown = netSmooth.view(state, netSmooth.tick(now / 1000, dt), myId)
  const i = shown.players.findIndex((p) => p.id === myId), me = shown.players[i]
  if (me && me.race >= 0 && netInput) {
    simWorld(state.realmIndex, state.stage) // 碰撞用目前這一關的障礙
    // 這個快照裡的我，是「來回延遲＋一格模擬＋快照到手後又過了多久」之前的輸入算出來的
    shown.players[i] = { ...me, ...netMe.update(me, netInput, dt, (netRtt ?? 0.08) + 0.02 + min(0.1, (now - stateAt) / 1000)) }
  }
  netShown = shown
}
// 用平滑後的狀態畫這一段（事件、介面與存檔仍讀原本的快照）
function drawWith(fn) {
  if (!netShown) return fn()
  const real = state
  state = netShown
  try { fn() } finally { state = real }
}
function connect(room) {
  if (needPads(1, '電腦版要用手機當手把，請先掃碼配對')) return
  mode = 'net'
  netSmooth.reset(); netMe.reset(); netRtt = null
  let cid = null
  try { cid = localStorage.getItem('ember-cid') || (localStorage.setItem('ember-cid', Math.random().toString(36).slice(2) + Date.now().toString(36)), localStorage.getItem('ember-cid')) } catch { /* 無痕模式 */ }
  ws = new WebSocket(new URL('../../ws', import.meta.url).href.replace(/^http/, 'ws')) // 相對於網站根目錄，放在子路徑（例如 /game/）下也能連
  ws.onopen = () => ws.send(JSON.stringify({ type: 'ember_join', room, name: $('name').value, cid, perks: carry(profile) }))
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data)
    if (msg.type === 'ember_joined') {
      myId = msg.you
      if (!room && wantDiff) ws.send(JSON.stringify({ type: 'ember_cmd', cmd: 'diff', level: wantDiff })) // 開房的人帶入自己選的難度
      show('menu', false)
      const host = location.hostname === 'localhost' || location.hostname === '127.0.0.1' ? (msg.hosts && msg.hosts[0]) || location.hostname : location.hostname
      const link = new URL(location.href); link.hostname = host; link.search = '?room=' + msg.room; link.hash = ''
      const url = link.href
      $('code').textContent = msg.room
      $('link').textContent = url
      $('qr').src = '../../qr?text=' + encodeURIComponent(url)
      $('net').innerHTML = `房號 <b>${msg.room}</b>`
      history.replaceState(null, '', '?room=' + msg.room)
    } else if (msg.type === 'ember_roster') {
      $('roster').innerHTML = msg.players.map((p, i) => `<span style="border-color:${css(SLOT_COLORS[i % 4])}">${esc(p.name)}${p.id === myId ? '（你）' : ''}</span>`).join('')
    } else if (msg.type === 'ember_state') { state = msg.state; stateAt = performance.now(); netSmooth.push(state, stateAt / 1000); onState() }
    else if (msg.type === 'ember_pong') { const r = (performance.now() - msg.t) / 1000; if (r >= 0 && r < 2) netRtt = netRtt === null ? r : netRtt + (r - netRtt) * 0.3 }
    else if (msg.type === 'ember_error') { leaveToMenu(msg.text) }
  }
  ws.onclose = () => { if (mode === 'net') leaveToMenu('連線中斷') }
}
function leaveToMenu(text = '') {
  cinema.close(); soloBeat = null; $('storyBrief').hidden = true
  legacy.clear()
  ultArt.clear()
  soundtrack(null)
  if (ws) { const w = ws; ws = null; w.onclose = null; try { w.close() } catch { /* 已關閉 */ } }
  mode = null; sim = null; state = null; pauseUI()
  for (const v of heroes.values()) dropHero(v); heroes.clear()
  for (const v of foes.values()) dropFoe(v); foes.clear();for(const {v} of fallen)dropFoe(v);fallen.length=0;setCourt(0, 0);hudKey=null;phaseSeen=null
  for (const m of shots.values()) dropShot(m); shots.clear()
  for (const v of zones.values()) disposeZone(v); zones.clear()
  for(const a of arcs)disposeFx(a.g)
  for(const b of bursts)disposeFx(b.g)
  bursts.length=0
  drawRelics(scene,relicViews,[],0)
  drawField(scene,fieldViews,[],0,0)
  arcs.length=0;floats.length=0
  for (const v of decals.values()) { disposeFx(v.g) } decals.clear()
  show('menu', true); show('lobby', false); show('end', false); show('levelup', false); show('shop', false); show('altar', false); drawPoints(); drawDiff(); pickKey = ''
  $('menuMsg').textContent = text
  $('cards').innerHTML = ''; $('stage').innerHTML = ''; $('boss').style.display = 'none'; $('banner').classList.remove('on'); $('net').textContent = ''
  history.replaceState(null, '', location.pathname)
}
function command(cmd) {
  if (mode === 'net') ws && ws.send(JSON.stringify({ type: 'ember_cmd', cmd }))
  else if (sim) { sim.setDifficulty('k0', wantDiff); sim.startJourney() }
}
// 點選強化：本機直接選，連線交給伺服器
function pick(id, idx, pickId) {
  if (mode === 'net') { if (id === myId && ws) ws.send(JSON.stringify({ type: 'ember_cmd', cmd: 'pick', idx,pickId })) }
  else if (sim && (!pickId||sim.players.get(id)?.pick&&sim.pickId(sim.players.get(id))===pickId)) sim.choose(id, idx)
}
// 商店：主選單與結算畫面都能進。買了立刻存檔；旅途進行中買的東西下一趟才生效
function drawPoints() { for (const el of document.querySelectorAll('.pts')) el.textContent = profile.points }
function drawShop(msg = '') {
  drawPoints()
  $('shopMsg').textContent = msg
  $('shopNote').textContent = `累計通關 ${profile.clears} 次、共得 ${profile.earned} 點。每過一小關 4 點、擊敗境主 10 點、有交戰的落敗 8 點，八境全破另有通關獎勵；買下的物品永久保留，從下一趟旅途開始生效。`
  $('shopItems').innerHTML = PERK_KEYS.map((k) => {
    const it = SHOP[k], n = profile.perks[k] || 0, price = priceOf(profile, k)
    return `<div class="item"><b>${emblem(k)}${it.name}</b><i>${'●'.repeat(n)}${'○'.repeat(it.cost.length - n)}</i><span>${it.desc}</span>
      <button data-buy="${k}" ${price == null || price > profile.points ? 'disabled' : ''}>${price == null ? '已買滿' : `${price} 點`}</button></div>`
  }).join('') + Object.keys(JOB_COST).map((j) => {
    const own = profile.jobs.includes(Number(j))
    return `<div class="item"><b>${emblem(JOB_ICONS[j])}${JOBS[j]}</b><i>職業解鎖</i><span>解鎖後，開新旅途時有機會抽到${JOBS[j]}（${TECHNIQUES[j]}）。目前可抽：${profile.jobs.map((k) => JOBS[k]).join('、')}</span>
      <button data-job="${j}" ${own || JOB_COST[j] > profile.points ? 'disabled' : ''}>${own ? '已解鎖' : `${JOB_COST[j]} 點`}</button></div>`
  }).join('')
}
// 難度：通關後開放下一級。這裡選的是「下一趟旅途」的難度；連線時送給伺服器，房裡任何已開放的人都能調
let wantDiff = 0
try { wantDiff = Math.max(0, Math.min(profile.diff, Number(localStorage.getItem('ember-diff')) || 0)) } catch { /* 無痕模式 */ }
function drawDiff() {
  const shown = mode === 'net' && state ? state.nextDifficulty : wantDiff
  for (const row of document.querySelectorAll('.diffRow')) {
    row.style.display = profile.diff > 0 || shown > 0 ? '' : 'none'
    row.querySelector('b').textContent = shown ? `難度 ${shown}` : '一般'
    row.querySelector('small').textContent = shown ? `敵人體力 +${shown * 25}%、傷害 +${shown * 20}%，通關點數 +${shown * 50}%` : `已開放到難度 ${profile.diff}`
  }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-diff]')
  if (!b) return
  const cur = mode === 'net' && state ? state.nextDifficulty : wantDiff
  wantDiff = Math.max(0, Math.min(profile.diff, cur + Number(b.dataset.diff)))
  try { localStorage.setItem('ember-diff', wantDiff) } catch { /* 無痕模式 */ }
  if (mode === 'net') ws && ws.send(JSON.stringify({ type: 'ember_cmd', cmd: 'diff', level: wantDiff }))
  else if (sim) sim.setDifficulty('k0', wantDiff)
  drawDiff()
})
function syncPerks() {
  if (mode === 'net') { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: 'ember_perks', perks: carry(profile) })) }
  else if (sim) for (const id of sim.players.keys()) sim.setPerks(id, carry(profile))
}
$('shopItems').addEventListener('click', (e) => {
  const b = e.target.closest('[data-buy],[data-job]')
  if (!b) return
  const job = b.dataset.job, r = job ? unlockJob(profile, Number(job)) : buy(profile, b.dataset.buy)
  if (r.ok) { rewardSound(); saveProfile(); syncPerks() }
  drawShop(r.ok ? (job ? `解鎖「${JOBS[job]}」` : `買下「${SHOP[b.dataset.buy].name}」`) : r.why)
})
$('openShop').onclick = $('endShop').onclick = () => { drawShop(); show('shop', true) }
// 燼之祭壇：抽選、升級與配裝；變動後存檔並同步到模擬或伺服器（下一趟旅途生效）
const altar = altarUi(() => profile, () => { saveProfile(); syncPerks(); drawPoints() })
$('openAltar').onclick = $('endAltar').onclick = () => {
  altar.draw(); show('altar', true)
  if (!profile.story.seen.includes('altar')) soloBeat = { id: 'altar', t: 0 } // 第一次造訪祭壇：燈璃的引導（只在這台機器播，不影響旅途）
}
$('altarBack').onclick = () => { show('altar', false); drawDefeatCard() }
$('shopBack').onclick = () => { show('shop', false); drawDefeatCard() } // 重畫餘額與下一個目標；重畫不會再領點數
drawPoints(); drawDiff()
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
$('again').onclick = () => command('start') // 落敗後沒有原關重試，只能開新旅途（使用者指定）
$('fresh').onclick = () => command('start')
{
  const q = new URLSearchParams(location.search).get('room')
  if (q) $('room').value = q.toUpperCase().slice(0, 4)
  try { $('name').value = localStorage.getItem('ember-name') || '' } catch { /* 無痕模式 */ }
  $('name').onchange = () => { try { localStorage.setItem('ember-name', $('name').value) } catch { /* 無痕模式 */ } }
}

// ---------- 介面 ----------
let hudKey = '', bannerUntil = 0, phaseSeen = '', pickKey = '', diffSeen = -1
const UP_ORDER = Object.keys(UPGRADES)
let heldBanner = null // 過場中來的橫幅（關卡名、抽到的種族職業）留到過場結束再顯示
function banner(html, sec) { if (state?.phase === 'story') { heldBanner = [html, sec]; return } $('banner').innerHTML = html; $('banner').classList.add('on'); bannerUntil = performance.now() + sec * 1000 }
function rollCards() {
  return '<div class="rolls">' + state.players.map((p) => `<div style="--c:${css(SLOT_COLORS[p.slot % 4])}"><b>${RACES[p.race]}・${JOBS[p.job]}</b><span>${esc(p.name)}</span></div>`).join('') + '</div>'
}
// 每次收到新狀態（本機每格、連線每次廣播）處理一次性的事件
const THROWN = new Set(['arrow', 'flask', 'glaive','frost'])
const BUFF_TEXT = { // 飄字、地面圈顏色、字色
  ward: ['還魂符', 0xffe28a, '#ffe28a'], shield: ['護盾', 0x73ffff, '#7ce6ff'],
  tide: ['潮息', 0x7fd8ff, '#8fdcff'], berry: ['藏果', 0xffb86a, '#ffc98a'], guard: ['格擋', 0xffe28a, '#ffe28a'],
}
// 逐關獎勵入帳：模擬端每次結算把累計值與序號放進快照，這裡憑旅途 ID 與序號領一次。
// 同機共用一份錢包，看整場的累計；連線各自存檔，看自己那一份（途中加入的人從加入後算起）
function creditStage() {
  const mine = mode === 'net' ? state.players.find((p) => p.id === myId)?.tally : state.tally
  if (!mine || !state.journeyId) return 0
  const got = claimStage(profile, { id: state.journeyId, seq: mine.seq, total: mine.total })
  if (got) { saveProfile(); syncPerks(); drawPoints() }
  return got
}
let defeatGain = 0
function drawDefeatCard() {
  if (!state || state.phase !== 'defeat') return
  const mine = state.players.filter((p) => mode !== 'net' || p.id === myId)
  const boss = state.enemies.find(e => ENEMY[e.type]?.boss)
  $('endPoints').innerHTML = progressCard(profile, defeatGain, 0, savedOk) + retrySummary(state, mine[0], boss)
}
function stageLabel(stage, count) {
  return `第 ${stage.stage + 1}／${count} 關${stage.boss ? '・首領' : stage.elite ? '・菁英' : ''}`
}
function onState() {
  pauseUI()
  soundtrack(state)
  const credited = creditStage()
  for (const e of state.events) {
    legacy.event(e)
    ultArt.event(e)
    if(e.k==='wild'){
      if(e.text)floatText(e.x,1.55,e.z,e.text,'#ffdf79',1.08)
      if(e.r)shock(e.x,e.z,e.r,0xff5727)
      puff(e.x,e.z,e.r?0xff5727:0xffbf5b,e.r?26:6,e.r?1.3:.26)
    }
    const art=e.k==='style'?styleFx(scene,e):burst(scene,e.beam?clipBeam(e,env.map?.obstacles):e,state)
    if(art)bursts.push(art)
    if(e.k==='split'){
      const real=foes.get(e.id),dest=state.enemies.find(a=>a.id===e.id)
      if(real&&dest){real.x=dest.x;real.z=dest.z}
    }
    if (e.k === 'hit') {
      const foe = e.who === 'e'
      spark(e.x, foe ? 1.0 : 1.2, e.z, e.big ? 1.5 : 1)
      floatText(e.x, 1.7, e.z, e.crit ? `會心 ${e.dmg}` : String(e.dmg), foe ? (e.big ? '#ffe28a' : '#ffffff') : '#ff6b55', e.big ? 1.35 : 1)
      if (!foe) {shake=max(shake,e.big?.22:.1);const h=heroes.get(e.id);if(h){h.hurtTime=0;h.hitLength=e.big?.4:.25}}
      else { const v = foes.get(e.id); if (v) v.react = 1 }
    } else if(e.k==='die'){
      const v=foes.get(e.id)
      if(v){foes.delete(e.id);fallen.push({v,et:0})}
    }
    else if (e.k === 'slam') { shock(e.x, e.z, e.r, e.foe ? 0xff5a3c : 0xfff7bb); if(!e.foe){shake=max(shake,.12);shock(e.x,e.z,e.r*.71,0xffbc42);puff(e.x,e.z,0xffac28,14,.16)} }
    else if (e.k === 'slash') { if(!e.rift)arcs.push(arcEffect(scene,e)); const v = foes.get(e.id); if(v){v.after=.35;} if(e.rift){puff(e.x+sin(e.yaw)*e.r*.5,e.z+cos(e.yaw)*e.r*.5,0xff7a2e,10,.2);shake=max(shake,.14)} }
    else if (e.k === 'pulse') { shock(e.x,e.z,e.r,0x92ffec); puff(e.x,e.z,0xffde79,9,.44) }
    else if (e.k === 'burst') { if(e.r!==0)shock(e.x,e.z,e.r??1.1,0x84ffff);puff(e.x,e.z,0x70faff,14,.75); spark(e.x, 1, e.z, 1.2) }
    else if (e.k === 'block') { spark(e.x, 0.9, e.z, 0.6); floatText(e.x, e.core ? 2.4 : 1.5, e.z, e.core ? '晶核護體——先擊破晶核' : '擋下', e.core ? '#b9a2ff' : '#cfd8dc', e.core ? 1 : 0.8) }
    else if (e.k === 'split') { puff(e.from.x, e.from.z, 0xffcf5f, 16, 0.6); for (const [x, z] of e.spots) { puff(x, z, 0xffcf5f, 10, 0.6); shock(x, z, 0.9, 0xffcf5f) } }
    else if (e.k === 'cores') banner('<h2><small>千鏡巫王</small>晶核護體</h2><p>場上有發亮的晶核時巫王打不動——先把晶核全部擊破</p>', 2.2)
    else if (e.k === 'bonk') { spark(e.x, 1, e.z, 1.3); floatText(e.x, 1.9, e.z, '暈眩', '#ffe28a'); shake = max(shake, 0.1) }
    else if (e.k === 'raceDash') {
      const [name,,color] = DASH_TRAITS[e.race]
      shock(e.x,e.z,e.r,color)
      puff(e.x,e.z,color,12,.35)
      floatText(e.x,1.6,e.z,name,css(color),1.1)
    }
    else if (e.k === 'ult') {
      const U = ULTS[e.race]
      shake=max(shake,.13)
      floatText(e.x,2.5,e.z,U.name,css(U.color),1.6)
    }
    else if (e.k === 'chant') {
      if (e.what === 'start') { floatText(e.x,2.2,e.z,'詠唱 '+ULTS[e.race].name,css(ULTS[e.race].color),1) }
      else if (e.what === 'break') { floatText(e.x,2.2,e.z,'詠唱中斷','#ff8a7a',1.1) }
    }
    else if (e.k === 'perfect'){shock(e.x,e.z,1.04,0x7ce6ff);floatText(e.x,2.1,e.z,'完美閃避','#7ce6ff',1.1)}
    else if(e.k==='buff'&&e.x!=null) {const [text,hex,color]=BUFF_TEXT[e.what]||BUFF_TEXT.shield;shock(e.x,e.z,.85,hex);floatText(e.x, 2.1, e.z, text, color, 1.05)}
    // 新職業：位置與範圍都來自模擬事件
    else if (e.k === 'punch') { if (e.hit) { spark(e.x, 1, e.z, 1.5); shake = max(shake, 0.1) } }
    else if (e.k === 'bash') { shock(e.x, e.z, 0.9, e.big ? 0xffd36a : 0xfff7bb); if (e.big) { spark(e.x, 1, e.z, 1.6); shake = max(shake, 0.12) } }
    else if (e.k === 'flask') { shock(e.x, e.z, e.r, 0xffb52e); puff(e.x, e.z, 0x54f0a8, 12, 0.3); spark(e.x, 0.6, e.z, 1.4) }
    else if (e.k === 'bloom') { puff(e.x, e.z, 0xff9ac4, 8, 0.3); floatText(e.x, 1.6, e.z, '春芽', '#ffb7d5', 0.95) }
    else if (e.k === 'revive') floatText(e.x, 2.1, e.z, '重新站起', '#7fe07a', 1.1)
    else if (e.k === 'roar') { shock(e.x, e.z, 3.6, 0xff5a3c); shake = max(shake, 0.3) }
    else if (e.k === 'cut') { if(!e.beam){arcs.push(impact(scene,e,env.map?.obstacles||[]));spark(e.x + sin(e.yaw) * 1.6, 1, e.z + cos(e.yaw) * 1.6, 1.4)} const v = foes.get(e.id); if(v)v.after=.35 }
    else if (e.k === 'level') { floatText(e.x, 2.4, e.z, `升級 Lv.${e.level}`, '#ffe28a', 1.25); shock(e.x, e.z, 1.2, 0xffe28a) }
    else if (e.k === 'ring') { shock(e.x, e.z, 1.0, 0x8fdcff); puff(e.x, e.z, 0x8fdcff, 8, 0.4) }
    else if (e.k === 'surge') { arcs.push(impact(scene,e)); for (let i = 0; i < 18; i++) puff(e.x + (Math.random() - 0.5) * e.w, e.z+e.len*(i+.5)/18, 0x8fdcff, 4, 0.3); shake = max(shake, 0.12) }
    else if (e.k === 'breakArmor') {
      puff(e.x,e.z,0xffb534,18,1.25)
      shock(e.x,e.z,1.35,0xffdb74)
      floatText(e.x,2.8,e.z,'破甲！傷害 +50%','#ffeb9e',1.15)
    }
    else if (e.k === 'story') { seeStory(e.id); if (e.brief) brief(e.id) }
    else if (e.k === 'flame') banner(`<h2><small>${esc(state.realm)}的火種</small>${esc(e.name)}</h2><p>${esc(tale.FLAMES[e.key].desc)}</p>`, 3)
    else if (e.k === 'phase') banner(`<h2><small>${ENEMY[e.type].name}</small>${P2_NAME[e.type] || '第二階段'}</h2><p>${P2_HINT[e.type] || ''}</p>`, 2.6)
    else if (e.k === 'stage') {
      const head = stageLabel(e, state.stages)
      banner(`<h2><small>第${'一二三四五六七八'[state.realmIndex]}境　${state.realm}　${head}</small>${esc(e.name)}</h2><p>${esc(routes[state.route]?.[1]||state.hint)}</p>${e.stage === 0 && state.realmIndex === 0 ? rollCards() : ''}`, e.stage === 0 ? 4.2 : 3)
    } else if (e.k === 'clear') { const pts = e.points ? `<p><span class="award">${emblem('points')}餘燼點數 <b>+${e.points}</b></span>　持有 ${profile.points} 點</p>` : ''; banner(e.realmDone
      ? `<h2><small>${esc(e.realm)}　通關</small>餘燼歸於平靜</h2><p>啟程前往下一境</p>${pts}`
      : `<h2><small>小關完成</small>餘燼暫熄</h2><p>打破木箱或陶瓶尋找補給，倒下的旅人重新站起</p>${pts}`, 2.4) }
  }
  if (state.phase !== phaseSeen) {
    phaseSeen = state.phase
    if (heldBanner && state.phase !== 'story') { const b = heldBanner; heldBanner = null; if (['intro', 'fight', 'clear'].includes(state.phase)) banner(...b) }
    show('levelup', state.phase === 'levelup'); pickKey = ''
    $('pickTitle').textContent = state.pickFor === 'retry' ? '重試前選擇強化' : '選擇強化'
    if (state.phase !== 'defeat' && state.phase !== 'victory') { show('shop', false); show('altar', false) } // 隊友按了重試或開新旅途：收起商店
    if (state.phase === 'levelup') $('banner').classList.remove('on')
    show('lobby', state.phase === 'lobby')
    const over = state.phase === 'defeat' || state.phase === 'victory'
    show('end', over)
    if (over) {
      const win = state.phase === 'victory'
      $('endTitle').textContent = win ? (state.ending ? `結局・${tale.ENDING_NAME[state.ending]}` : '八境通關') : '餘燼未熄'
      if (tale.finish(profile.story, state.journeyId, win ? state.ending : null)) { saveProfile(); syncPerks() } // 劇情紀錄：走過幾趟、達成哪些結局（同一趟只記一次）
      $('endText').textContent = win ? '從落楓劍聖到噬日魔君，八位首領相繼倒下，八境的餘燼歸於平靜。' : `${state.realm}「${state.stageName}」　${state.hint}`
      $('again').textContent = win ? '再走一趟（重新抽選）' : '開新旅途（重新抽選）'
      $('fresh').style.display = 'none'
      $('endStats').innerHTML = '<tr><th>旅人</th><th>組合</th><th>等級</th><th>造成傷害</th><th>擊倒</th></tr>' + state.players.map((p) => `<tr><td>${esc(p.name)}</td><td>${RACES[p.race]}・${JOBS[p.job]}<br>${buildNames(p).join(' · ')}</td><td>Lv.${p.level}</td><td>${p.dealt}</td><td>${p.kills}</td></tr>`).join('')
      $('banner').classList.remove('on')
      // 通關點數：以旅途 ID 為憑，同一趟只領一次（重新整理或重連也不會多領）
      const was = profile.diff
      const got = win ? claim(profile, state.award) : 0
      if (got) { rewardSound(true); saveProfile(); syncPerks() }
      if (credited && !win) rewardSound()
      defeatGain = win ? 0 : state.gain // 這一場結算的點數（重連後再看到同一份結算，顯示不變、也不會再入帳）
      drawDefeatCard()
      if (win) $('endPoints').innerHTML = got
        ? `<span class="award">${emblem("points")}獲得通關點數 <b>+${got}</b></span>${state.award.flawless ? '（含全程未全滅的加成）' : ''}${state.award.difficulty ? `（難度 ${state.award.difficulty}）` : ''}，目前共 <b class="pts"></b> 點${profile.diff > was ? `　·　開放<b>難度 ${profile.diff}</b>` : ''}`
        : '這趟旅途的點數已經領過，目前共 <b class="pts"></b> 點'
      drawPoints()
    }
    drawDiff()
  }
  if (mode === 'net' && state.nextDifficulty !== diffSeen) { diffSeen = state.nextDifficulty; drawDiff() }
}
// 強化選擇面板：本機模式列出每位要選的旅人，連線模式只列自己；內容變了才重畫
function pickCard(p,o,i) {
  if(p.pick.kind==='road'){
    const icon={battle:'sword',elite:'dragon',shrine:'shield',vault:'points',bazaar:'points',omen:'forest',hunt:'homing',curse:'fox',siege:'quake',pass:'pierce'}[o.key]||'star'
    const foot=o.locked||(state.pickFor==='fork'?'投票前往':o.replace?'換下此件':o.gear?'傳說裝備':o.key==='pass'?'不消耗資源':'接受條件')
    return `<button data-id="${p.id}" data-pick="${i}" class="roadCard ${i===p.pick.cur?'cur':''}" ${o.locked?'disabled':''}>
      <b>${relicIcon(o.replace||o.gear)||emblem(icon)}${esc(o.name)}</b><span>${esc(o.desc)}</span><small>${esc(foot)}</small></button>`
  }
  const choice=o.choice
  const title=choice ? `${{refine:'進化',path:'流派',mastery:'專精',gift:'奇遇'}[choice.kind]}　${choice.name}` : o.name
  const mark=choice ? {refine:'star',path:'sun',mastery:'tech',gift:'star'}[choice.kind] : ({purify:'hp',absorb:'atk',leave:'ward'}[p.pick.kind==='flame'&&o.key] || o.key)
  const dots='●'.repeat(o.n)+'○'.repeat(o.max-o.n)
  const bonus=choice ? `<small>${emblem(o.key)} 同時獲得 ${esc(o.name)}　${esc(o.desc)}</small>` : ''
  const future=choice?.next ? `<span class="future">精修後　${esc(choice.next)}</span>` : ''
  return `<button data-id="${p.id}" data-pick="${i}" class="${i===p.pick.cur?'cur':''}">
    <b>${emblem(mark)}${esc(title)}</b><span>${esc(choice?.desc || o.desc)}</span>${future}${bonus}
    <i>${choice ? '強化' : ''} ${dots}</i></button>`
}
function pathLine(p) {
  if (p.pick.kind === 'flame') return `<div class="pathLine"><strong>${esc(p.pick.story)}</strong><span>這趟旅途　淨化 ${state.flames.purify}　吸收 ${state.flames.absorb}　留下 ${state.flames.leave}</span></div>`
  if(p.pick.kind==='road'){
    const bag=p.bag
    return `<div class="pathLine"><strong>旅金 ${bag.gold}　體力 ${p.hp}/${p.maxHp}　裝備 ${bag.items.length}/3　裝備、奇遇、流派與被動增傷合計上限 30%</strong>
      <span>${esc(terms({...bag,gold:0}))}</span><span>${esc(p.pick.story)}</span>
      ${bag.items.map(id=>'<span class="relic">'+relicIcon(id)+relics[id].join(' ・ ')+'</span>').join('')}</div>`
  }
  const names=buildNames(p)
  const journey=names.length ? `<strong>${names.join('　›　')}</strong>` : ''
  // 流派、專精、奇遇都是隨機附在卡上的，沒有固定第幾次出現
  const tip=p.pick.opts.some(o=>o.choice) ? '<span>流派依取得順序輪替出招，各派分開精修 ✦。錯過可能不再出現</span>' : ''
  return `<div class="pathLine">${journey}${tip}</div>`
}
function updatePicks() {
  if (!state || state.phase !== 'levelup') return
  const mine = state.players.filter((p) => p.pick && (mode !== 'net' || p.id === myId))
  const waiting = state.players.filter((p) => p.pick && !mine.includes(p))
  const first=mine[0]?.pick
  const trade=['camp','reward'].includes(state.pickFor)
  $('pickTitle').textContent=first?.title||(state.pickFor==='retry'?'重試前選擇強化':!first?'等待同伴':'選擇強化')
  const key = state.pickFor+mine.map((p) => `${p.id}:${p.pend}:${p.pick.cur}:${p.pick.opts.map((o) => o.key + (o.choice?.name||""))}`).join('|') + '#' + waiting.length
  $('pickTime').textContent = state.pickLeft == null ? '可慢慢選擇' : `${Math.ceil(state.pickLeft)} 秒後自動選定`
  if(first?.kind==='road')$('pickTime').textContent=state.pickLeft==null?'可慢慢選擇，旅金和裝備只保留至本趟結束':Math.ceil(state.pickLeft)+' 秒後'+(trade?'自動放棄交易':'按游標投票')
  if (key === pickKey) return
  pickKey = key
  const keys = (p) => mode === 'duo' ? (p.slot === 0 ? 'A／D 選擇，J 確定' : p.slot === 1 ? '←／→ 選擇，. 確定' : '手把左右選擇，A 確定') : '直接點選，或在手機手把上選'
  $('picks').innerHTML = mine.map((p) => `<div class="pickrow" style="--c:${css(SLOT_COLORS[p.slot % 4])}">
    <h3>${esc(p.name)}　<em>${RACES[p.race]}・${JOBS[p.job]}　Lv.${p.level}</em>${p.pend > 1 ? `　還有 ${p.pend} 次` : ''}<small>${keys(p)}</small></h3>
    ${pathLine(p)}
    <div class="opts">${p.pick.opts.map((o,i)=>pickCard(p,o,i)).join('')}</div></div>`).join('')
    + (mine.length ? '' : '<p class="note">等待同伴完成選擇。</p>')
    + (waiting.length ? `<p class="note">等待 ${waiting.map((p) => esc(p.name)).join('、')} 做出選擇…</p>` : '')
}
// 手把狀態：電腦版的手機斷線就自動暫停，暫停畫面顯示哪一支沒連上
function padWatch() {
  const seats = playing() ? padSeats() : [], off = seats.filter((i) => !phone.online(i))
  const sig = seats.map((i) => (phone.online(i) ? 1 : 0)).join('')
  if (playing() && off.length && sig !== padsWere && !state.paused) requestPause(true, state.pauseVersion)
  padsWere = sig
  $('pausePads').textContent = off.length ? off.map((i) => '一二三四'[i] + '號手把未連線').join('、') + '——請重新配對' : seats.length ? '手把都已連線' : ''
}
// 進關卡的倒數與手把確認
function readyHud() {
  const r = state && !state.paused && state.phase === 'intro' ? state.ready : null
  $('ready').classList.toggle('on', !!r)
  const mine = !!r && r.wait.includes(mode === 'net' ? myId : 'k0')
  $('tZero').classList.toggle('ask', mine)
  if (!r) return
  const who = state.players.filter((p) => r.wait.includes(p.id)).map((p) => esc(p.name))
  const html = `<b>${r.left > 0 ? Math.ceil(r.left) : '…'}</b>` + (who.length
    ? `<span class="wait">請按一下「校正」確認手把：${who.join('、')}</span><span>握好手機再按，確認後才開始</span>`
    : '<span class="ok">手把已確認</span><span>握姿變了可以再按一次「校正」</span>')
  if ($('ready').innerHTML !== html) $('ready').innerHTML = html
}
function updateHud(now) {
  if ($('banner').classList.contains('on') && now > bannerUntil) $('banner').classList.remove('on')
  if (!state || state.phase === 'lobby') return
  // 會變動的結構（人數、組合、關卡）才重建，其餘只改寬度
  updatePicks()
  const key = state.players.map((p) => `${p.id}:${p.race}:${p.job}:${p.name}:${buildNames(p).join()}:${p.bag.items.join()}:${p.bag.gold}:${p.lg?.id}`).join('|') + `#${state.realmIndex}#${state.stage}#${mode}`
  if (key !== hudKey) {
    hudKey = key
    $('cards').innerHTML = state.players.map((p) => {const [race,job,tech,trait]=icons(p);return `<div class="card" id="card-${p.id}" style="--c:${css(SLOT_COLORS[p.slot % 4])}">
      <h3><span>${crest(p.race,ULTS[p.race]?.color)}${esc(p.name)}</span><em>${race}${RACES[p.race]} ${job}${JOBS[p.job]}</em></h3>
      ${buildNames(p).length ? '<div class="pathBadge">'+buildNames(p).join(' · ')+'</div>' : ''}
      <div class="gearLine">◆ ${p.bag.gold}　${p.bag.items.map(id=>relicIcon(id)+relics[id][0]).join(' · ')}</div>
      <p>${tech}${TECHNIQUES[p.job]}　${p.build?.extra?.length ? '依流派順序輪替，✦ 為精修' : p.build?.path!=null ? PATHS[p.job][p.build.path][1] : JOB_NOTES[p.job]}<br>${trait}${RACE_PASSIVES[p.race]}<br>衝刺・${DASH_TRAITS[p.race]?.slice(0,2).join('　') || ''}<br>大招・${ULTS[p.race] ? ULTS[p.race].name+'　'+ULTS[p.race].desc+'（詠唱 '+ULTS[p.race].chant+' 秒，冷卻 '+ULTS[p.race].cd+' 秒）' : ''}${p.lg ? '<br>'+skillIcon(p.lg.id)+'傳承・'+SKILLS[p.lg.id].name+' Lv.'+p.lg.lv+'（'+(SKILLS[p.lg.id].active?MOVES[SKILLS[p.lg.id].move]+'，冷卻 '+SKILLS[p.lg.id].cd+' 秒':'被動')+'）　'+esc(SKILLS[p.lg.id].text[p.lg.lv-1]) : ''}</p>
      <div class="bar"><i></i><i class="sh"></i></div><div class="cd"><i></i></div><div class="cd ult"><i></i></div>${p.lg ? '<div class="cd lg"><i></i></div>' : ''}
      <div class="xp"><b></b><div><i></i></div></div><div class="ups"></div><div class="tags"></div></div>`}).join('')
    const pips = Array.from({ length: state.stages }, (_, i) => `<i class="${i < state.stage ? 'done' : i === state.stage ? 'now' : ''} ${i === state.stages - 1 ? 'boss' : i === 3 ? 'elite' : ''}"></i>`).join('')
    document.title = `燼之旅　｜　${state.realm}`
    $('stage').innerHTML = `<b>${state.realm}</b>${stageLabel(state, state.stages)}　${esc(state.stageName)}${state.difficulty ? `　難度 ${state.difficulty}` : ''}${state.partyFactor>1?`　敵人血量與攻擊 ×${state.partyFactor}`:""}<span id="pips">${pips}</span><small id="wave"></small>`
    $('help').innerHTML = MOBILE
      ? '傾斜移動　搖晃詠唱　底部按鈕攻擊、衝刺'
      : '用手機手把操作：傾斜移動，按鈕攻擊與閃身　<kbd>P</kbd> 暫停（可重新配對手把）' + (mode !== 'solo' ? '<br>倒地的同伴：站進隊友圈內，持續搖晃手機或按住詠唱鍵 10 秒復活' : '')
  }
  const w = $('wave')
  if (w) w.textContent = state.phase === 'fight' && !state.boss ? state.objective+' '+(state.route==='siege'?'':`第 ${state.wave + 1}／${state.waves} 波　剩餘 ${state.enemies.length}`) : ''
  for (const p of state.players) {
    const c = $('card-' + p.id)
    if (!c) continue
    c.classList.toggle('down', p.state === 'down')
    paintRing(c.querySelector('.ultCrest'),p)
    const bar = c.querySelector('.bar')
    bar.classList.toggle('low', p.hp <= p.maxHp * 0.3)
    bar.children[0].style.width = (100 * p.hp) / p.maxHp + '%'
    bar.children[1].style.width = min(100, (100 * p.shield) / p.maxHp) + '%'
    c.querySelector('.cd i').style.width = 100 * (1 - p.cd) + '%'
    { const u = c.querySelector('.ult i'); u.style.width = 100 * (p.chant || (p.ultMax ? 1 - min(1, p.ultCd / p.ultMax) : 0)) + '%'; u.classList.toggle('chant', !!p.chant) }
    { const g = c.querySelector('.lg i'); if (g && p.lg) g.style.width = 100 * (1 - min(1, p.lg.cd / p.lg.max)) + '%' } // 傳承技能的冷卻 // 大招：平常是冷卻進度，詠唱時是詠唱進度
    // 等級與經驗各人獨立
    c.querySelector('.xp b').textContent = `Lv.${p.level}`
    c.querySelector('.xp i').style.width = min(100, (100 * p.xp) / p.need) + '%'
    const ups = UP_ORDER.filter((k) => p.up[k]).map((k) => `${k === 'tech' ? TECHNIQUES[p.job] : k === 'race' ? RACES[p.race] : UPGRADES[k].name}×${p.up[k]}`).join('　')
    const upEl = c.querySelector('.ups'); if (upEl.textContent !== ups) upEl.textContent = ups
    const tags = []
    if (p.rescue) tags.push(p.chant ? '救援中 '+Math.ceil((1-p.chant)*RESCUE_SECONDS)+' 秒' : '搖晃或按住詠唱 10 秒救援')
    else if (p.race >= 0 && p.state !== 'down') tags.push(p.chant ? `詠唱 ${ULTS[p.race].name} ${Math.round(p.chant*100)}%` : '大招・'+ULTS[p.race].name + (p.ultCd ? (p.ultBroken?' 中斷 ':' ')+Math.ceil(p.ultCd)+'秒' : ' 就緒'))
    if (p.nova!=null) tags.push(p.nova>=160?'閃身引爆':'蓄爐 '+p.nova+'/160')
    if (p.owl!=null) tags.push(p.owl?'羽哨 '+p.owl+'秒':'閃身召鴞')
    if (p.lotus!=null) tags.push('千瓣輪 '+p.lotus+'/5')
    if (p.drum!=null) tags.push('同心鼓 '+p.drum+'/6')
    if (p.rally) tags.push('號令 傷害 +30%')
    if (p.race >= 0) tags.push(DASH_TRAITS[p.race][0] + (p.dashCd ? ' '+Math.ceil(p.dashCd)+'秒' : '就緒'))
    if (p.valor) tags.push('下一擊 +45%')
    if (p.state === 'down') tags.push(p.revive > 0 ? `扶起中 ${Math.round(p.revive * 100)}%` : '倒地——等待同伴扶起')
    if (state.timeSlow) tags.push('停雲・敵人減速')
    if (p.slow) tags.push('潮池減速')
    if (p.ward) tags.push('還魂符')
    if (p.haste) tags.push('移動加速')
    if (p.homing) tags.push('追擊就緒')
    if (p.pend > 0 && state.phase !== 'levelup') tags.push('過關可強化')
    if (p.shield > 0) tags.push(`護盾 ${p.shield}`)
    if (p.build?.mastery === 'rhythm' && p.combo % 3 === 2) tags.push('下一擊震波')
    if(p.nextPath!=null)tags.unshift('下招 '+PATHS[p.job][p.nextPath][0]+(refined(p.build,p.nextPath)?'✦':''))
    if(p.power)tags.push('傷害 +'+5*p.power+'%')
    if (p.race === 0 && p.combo % 3 === 2) tags.push('下一擊護身')
    if (p.guard) tags.push('舉盾中'); else if (p.guarded) tags.push('盾擊加重')
    if (p.job === 5 && p.chime === p.chimeEvery-1) tags.push(p.nextPath===1?'下一響雷震':'下一響護盾')
    if (p.tide) tags.push('潮息就緒')
    if (p.berry) tags.push('藏果')
    if (p.bloom) tags.push('春芽')
    const line=c.querySelector('.tags')
    const label=tags.join('　')
    const glyph=p.state==='down'?'down':p.shield?'shield':p.haste?'haste':p.homing?'homing':'dodge'
    const value=label||(p.cd>0?'閃身冷卻':'閃身就緒')
    if(line.dataset.key!==glyph+value){line.dataset.key=glyph+value;line.innerHTML=emblem(glyph)+esc(value)}
  }
  const boss = state.enemies.find((e) => ENEMY[e.type].boss)
  $('boss').style.display = boss ? 'block' : 'none'
  if (boss) {
    $('boss').classList.toggle('awakened',boss.p2)
    $('boss').firstElementChild.textContent = (boss.p2 ? 'Ⅱ　' : 'Ⅰ　') + ENEMY[boss.type].name + (boss.p2 && P2_NAME[boss.type] ? '・' + P2_NAME[boss.type] : ''); $('boss').querySelector('i').style.width = (100 * boss.hp) / boss.maxHp + '%' }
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
  const k = mode === 'net' ? 40 : 60 // 連線的位置已經內插（別人）或預測（自己）過，這裡只留一點餘裕
  if(p.state==='dodge'&&v.state!=='dodge'){v.dodgeStart=v.yaw;v.dx=-sin(v.yaw);v.dz=-cos(v.yaw)}
  if(p.state==='dodge'){
    const len=hypot(p.x-v.x,p.z-v.z)
    if(len>.018){v.dx=(p.x-v.x)/len;v.dz=(p.z-v.z)/len}
  }
  v.x = damp(v.x, p.x, k, dt); v.z = damp(v.z, p.z, k, dt)
  if (hypot(v.x - p.x, v.z - p.z) > 3) { v.x = p.x; v.z = p.z }
  const targetYaw=p.state==='dodge'&&abs(wrap(v.dodgeStart-p.yaw))>1.1?v.dodgeStart:p.yaw
  v.yaw += wrap(targetYaw - v.yaw) * (1 - Math.exp(-k * dt))
  // 動作切換（出手、閃身、受擊、倒地、接下一擊）時，從目前姿勢以 0.1 秒混合過去
  const swing = p.swing < 0 ? -1 : p.swing + age / JOB[p.job].scale // 實戰的揮擊長度以模擬為準（近戰比畫廊快三成）
  const dodge = p.dodge < 0 ? -1 : p.dodge + age
  if (p.state !== v.state || (swing >= 0 && swing < v.swing - 0.2) || (swing >= 0 && v.swing < 0)) { v.from = kit.capturePose(hero); v.mix = 0 }
  v.state = p.state; v.swing = swing
  v.hurtTime=(v.hurtTime??1)+dt; const reaction=v.hurtTime/(v.hitLength||.25)
  v.hurt=kit.ramp(reaction,0,.25)*(1-kit.ramp(reaction,.25,1))*(v.hitLength===.4?1:.68)
  v.down = damp(v.down, p.state === 'down' ? 1 : 0, 5.8, dt)
  hero.root.position.set(v.x, 0, v.z)
  hero.root.rotation.set(0,v.yaw,0)
  kit.poseHero(hero, { t, gait: min(1, p.gait) * (1 - v.down), cycle: p.step, swing, dodge, hurt: max(v.hurt, v.down * 0.6) })
  hero.sway(t,p.gait * (1-v.down))
  gesture(v,p,state,t,dt,dodge,swing)
  stylePose(hero,p,swing)
  legacy.pose(hero,p,t)
  castPose(hero,p,t,ultArt.releases.get(p.id))
  hero.root.position.y *= PLAYER_SCALE
  updateStatus(v.status,p,t)
  if (v.mix < 1) { v.mix = min(1, v.mix + dt / 0.1); kit.blendPose(hero, v.from, kit.smooth(v.mix)) }
  // 飛行道具由模擬決定位置：模型上畫廊用的飛行件一律隱藏；自己的藥瓶或輪刃還在外面時，手上那件也不顯示
  const gear = hero.details && hero.details.gear
  if (gear && gear.flight) { gear.flight.visible = false; if (p.job !== 8 && state.shots.some((s) => s.owner === p.id && (s.kind === 'flask' || s.kind === 'glaive'))) gear.held.visible = false }
  hero.root.visible=true;updateTrail(v,t,swing);if(v.offTrail)updateTrail(v,t,swing,v.offTrail,hero.details.off)
  v.ring.position.set(v.x, 0.03, v.z)
  const down = p.state === 'down'
  v.ring.scale.setScalar(down ? RESCUE_RADIUS/.47 : PLAYER_SCALE)
  v.ring.material.color.set(down ? 0x69ffb0 : SLOT_COLORS[p.slot % 4])
  v.ring.material.opacity = down ? .52 + .18*sin(5*t) : .85
}
function drawWorld(dt, t) {
  legacy.draw(dt)
  ultArt.draw(state.players,dt)
  setCourt(state.realmIndex, state.stage)
  env.update?.(t)
  drawRelics(scene,relicViews,state.artifacts||[],state.time)
  drawField(scene,fieldViews,state.field||[],t,dt)
  const age = mode === 'net' ? min(0.1, (performance.now() - stateAt) / 1000) : 0
  // 旅人
  const seen = new Set()
  for (const p of state.players) { if (p.race < 0) continue; seen.add(p.id); drawHero(heroView(p), p, dt, t, age) }
  for (const [id, v] of heroes) if (!seen.has(id)) { dropHero(v); heroes.delete(id) }
  // 敵人
  seen.clear()
  for (const e of state.enemies) { seen.add(e.id); const v = foeView(e); poseFoe(v,e,dt,t,age) }
  for (const [id, v] of foes) if (!seen.has(id)) { dropFoe(v); foes.delete(id) }
  // 投射物
  seen.clear()
  for (const s of state.shots) {
    seen.add(s.id)
    let m = shots.get(s.id)
    if (THROWN.has(s.kind)) { // 箭、藥瓶、輪刃：用旅人模型上的飛行件
      if (!m) { m = makeThrown(scene, s, heroes.get(s.owner)?.hero); m.scale.setScalar(s.kind==="frost"?1:PLAYER_SCALE); shots.set(s.id, m) }
      drawThrown(m, s, t, age)
      continue
    }
    if (!m) { m = projectile(scene,s); shots.set(s.id, m) }
    m.rotation.y=Math.atan2(s.vx,s.vz);m.rotation.z=t*6
    m.position.set(s.x + s.vx * age, (s.kind === 'bolt' ? PLAYER_SCALE : 1) + 0.05 * sin(t * 20 + s.id), s.z + s.vz * age)
  }
  for (const [id, m] of shots) if (!seen.has(id)) { dropShot(m); shots.delete(id) }
  // 旅人留下的區域：風刃、燃燒區、春芽
  seen.clear()
  for (const z of state.zones || []) {
    seen.add(z.id)
    let v = zones.get(z.id)
    if (!v) { v = makeZone(scene, z); zones.set(z.id, v) }
    drawZone(v, z, t)
  }
  for (const [id, v] of zones) if (!seen.has(id)) { disposeZone(v); zones.delete(id) }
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
    v.tell?.(p,t)
    const leaf=v.mark.userData.leaf
    if(v.mark.userData.wave)v.mark.userData.wave.position.z=h.len*p
    if(leaf){leaf.position.y=state.realmIndex===1?-.86+1.11*kit.ramp(p,.71,1):4.3*(1-p*p)+.2;leaf.rotation.y=p*6.28}
    v.mark.position.y=.012+.003*sin(t*13)
    v.fill.material.opacity=.31+.37*p
    if (h.kind === 'line') v.fill.scale.set(1, 1, max(0.001, p)); else v.fill.scale.setScalar(max(0.001, p))
  }
  for (const [id, v] of decals) if (!seen.has(id)) { disposeFx(v.g); decals.delete(id) }
  // 石燈籠：旅人走到燈後（鏡頭在南面）時淡出上半部
  const actors=[...state.players,...state.enemies]
  for (const L of env.faders) {
    const hide = actors.some((p) => abs(p.x-L.x)<(L.gate?3.1:abs(L.x)>5.8?2.3:.81) && p.z<L.z+.6 && p.z>L.z-4)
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
    camLook.x = damp(camLook.x, Math.max(-4.2*MAP_SCALE, Math.min(4.2*MAP_SCALE, cx)), 5, dt)
    camLook.y=damp(camLook.y,big?1.59:.83,5,dt)
    camLook.z = damp(camLook.z, Math.max(-6*MAP_SCALE, Math.min(2.6*MAP_SCALE, cz)) + 0.3, 5, dt)
    camDist = damp(camDist, (15.1 + max(0, spread - 2.5) * 1.5) * max(1, 1.32 / camera.aspect), 4, dt)
  }
}
function drawFx(dt, t) {
  for(let i=bursts.length-1;i>=0;i--){
    const b=bursts[i];b.t+=dt
    if(b.t>=b.duration){disposeFx(b.g);bursts.splice(i,1)}
    else b.tick(b.t/b.duration)
  }
  for(let i=arcs.length-1;i>=0;i--){
    const a=arcs[i];a.t+=dt
    const u=min(1,a.t/.245)
    if(!a.straight)a.g.scale.setScalar(.78+.22*kit.smooth(u))
    a.g.position.y=a.wave?.38*sin(PI*u):1.19-u*.47
    for(const o of a.g.children)o.material.opacity=1-u*u
    if(u>=1){disposeFx(a.g);arcs.splice(i,1)}
  }
  for(let i=fallen.length-1;i>=0;i--){
    const f=fallen[i],v=f.v
    f.et+=dt
    poseFoe(v,{...v.last,state:'dead',go:false,t:f.et},dt,t)
    if(f.et>=(v.boss?1.24:.58)){
      puff(v.x,v.z,v.boss?0xff5935:0xffbc4e,v.boss?31:9)
      dropFoe(v);fallen.splice(i,1)
    }
  }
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
  for(const o of state.field||[]){
    const chest=o.type==='chest'
    if(!chest&&!labels[o.type])continue
    const [x,y,ok]=project(o.x,chest?1.64:.94,o.z)
    if(!ok)continue
    const label=chest?'寶箱 '+o.hp+'/10　'+Math.ceil(o.life)+' 秒':labels[o.type]
    ctx.font='bold '+(unit+1)+'px system-ui,sans-serif'
    ctx.lineWidth=4;ctx.strokeStyle='#251427';ctx.fillStyle=chest&&o.life<5?'#ff8065':'#ffe597'
    ctx.strokeText(label,x,y);ctx.fillText(label,x,y)
  }
  // 首領獨佔上方血條；菁英在頭頂標示，分身保持原有辨識方式。
  for (const e of state.enemies) {
    const def = ENEMY[e.type]
    if(e.marked){
      const [x,y]=project(e.x,2.15*def.scale,e.z)
      ctx.font='bold '+unit+'px system-ui';ctx.fillStyle='#70ff94';ctx.strokeStyle='#10392c';ctx.lineWidth=4
      ctx.strokeText('獵印 +25%',x,y);ctx.fillText('獵印 +25%',x,y)
    }
    if(e.id===state.target){
      const [tx,ty]=project(e.x,1.8*def.scale,e.z)
      ctx.font='bold '+(unit+4)+'px system-ui';ctx.fillStyle='#ffdd55';ctx.strokeStyle='#392032';ctx.lineWidth=4
      ctx.strokeText('♛ 獵物',tx,ty);ctx.fillText('♛ 獵物',tx,ty)
    }
    if (def.boss || def.shade || (!def.elite && e.hp >= e.maxHp)) continue
    const [x, y, ok] = project(e.x, 1.75 * def.scale, e.z)
    if (!ok) continue
    const w = unit * (def.elite ? 5 : 3.2)
    if (def.elite && e.id !== state.target && !e.marked) {
      const label = e.state === 'broken' ? '破甲　+50%' : '菁英・' + def.name
      ctx.font = 'bold ' + unit + 'px system-ui'
      ctx.strokeStyle = '#321a16'; ctx.lineWidth = 4; ctx.fillStyle = '#ffdb8a'
      ctx.strokeText(label, x, y - unit); ctx.fillText(label, x, y - unit)
    }
    ctx.fillStyle = '#1b0f14cc'; ctx.fillRect(x - w / 2 - 1, y - 3, w + 2, 6)
    ctx.fillStyle = e.state === 'broken' ? '#fff5c1' : def.elite ? '#ffb342' : '#ff5a3c'; ctx.fillRect(x - w / 2, y - 2, (w * e.hp) / e.maxHp, 4)
  }
  // 詠唱進度條：浮在詠唱者頭上，滿了就施放
  for (const p of state.players) {
    if (!p.chant || p.race < 0) continue
    const [x, y0, ok] = project(p.x, 3.25 * PLAYER_SCALE, p.z)
    if (!ok) continue
    const U = ULTS[p.race], w = unit * 7, h = max(6, unit * 0.55), y = y0 - unit * (state.players.length > 1 ? 1.5 : 0.4)
    ctx.fillStyle = '#120b1ee0'; ctx.fillRect(x - w / 2 - 2, y - h / 2 - 2, w + 4, h + 4)
    ctx.fillStyle = '#3a2a4a'; ctx.fillRect(x - w / 2, y - h / 2, w, h)
    ctx.fillStyle = p.rescue ? '#6ef5b3' : css(U.color); ctx.fillRect(x - w / 2, y - h / 2, w * min(1, p.chant), h)
    ctx.font = `bold ${unit * 0.9}px system-ui,sans-serif`; ctx.lineWidth = 4; ctx.strokeStyle = '#120b1ecc'; ctx.fillStyle = '#fff'
    const label = p.rescue ? `救援 · 剩 ${Math.ceil((1-p.chant)*RESCUE_SECONDS)} 秒` : `詠唱 ${U.name}`
    ctx.strokeText(label, x, y - h / 2 - unit * 0.45); ctx.fillText(label, x, y - h / 2 - unit * 0.45)
  }
  // 旅人名牌：多人時顯示，倒地者顯示扶起進度
  if (state.players.length > 1) for (const p of state.players) {
    if (p.race < 0) continue
    const [x, y, ok] = project(p.x, (p.state === 'down' ? 1.35 : 3.25) * PLAYER_SCALE, p.z)
    if (!ok) continue
    ctx.font = `bold ${unit}px system-ui,sans-serif`
    ctx.lineWidth = 4; ctx.strokeStyle = '#0d1c21cc'; ctx.fillStyle = css(SLOT_COLORS[p.slot % 4])
    const label = p.state === 'down' ? (p.revive > 0 ? `扶起中 ${Math.round(p.revive * 100)}%` : '倒地 · 進圈救援') : p.name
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
// 每一格包在 try 裡：某一格出錯不能讓整個迴圈停掉（停掉後畫面凍結、按鈕看起來沒反應），錯誤顯示在畫面上方便回報
// ---------- 主線劇情 ----------
// 模擬（或伺服器）決定播哪一段、播到哪；這裡照快照畫，並把看過的分鏡記進存檔
const cinema = theater($('story'))
let soloBeat = null, briefUntil = 0
function seeStory(id) { if (tale.mark(profile.story, id)) { saveProfile(); syncPerks() } }
function brief(id) {
  const s = shotOf(id)
  if (!s) return
  $('storyBrief').firstElementChild.textContent = s.who; $('storyBrief').lastElementChild.textContent = s.line
  $('storyBrief').hidden = false; briefUntil = performance.now() + 4500
}
// kind：'skip' 略過整段、'fast' 快轉到下一句
const storyCmd = (kind) => {
  if (soloBeat) {
    const total = tale.duration(soloBeat.id), span = total / shotOf(soloBeat.id).lines.length
    if (kind === 'skip') { if (soloBeat.t >= tale.SKIP_AFTER) soloBeat.t = total }
    else soloBeat.t = min(total, (Math.floor(soloBeat.t / span + 1e-6) + 1) * span)
    return
  }
  if (state?.phase !== 'story') return
  if (mode === 'net') { if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'ember_cmd', cmd: kind })) }
  else if (sim) for (const id of sim.players.keys()) kind === 'skip' ? sim.skipStory(id) : sim.fastStory(id) // 同機共用一個畫面：按一下就全員同意
}
const skipStory = () => storyCmd('skip')
$('storySkip').onclick = skipStory
$('storyFast').onclick = () => storyCmd('fast')
addEventListener('keydown', (e) => { if (e.repeat || !(soloBeat || state?.phase === 'story') || state?.paused) return
  if (e.code === 'Escape') skipStory()
  else if (e.code === 'Enter' || (soloBeat && e.code === 'Space')) storyCmd('fast')
})
function playStory(dt, now) {
  if (!$('storyBrief').hidden && now > briefUntil) $('storyBrief').hidden = true
  const s = state?.phase === 'story' ? state.story : null
  if (s) {
    soloBeat = null
    if (!cinema.open(s.id)) return false
    seeStory(s.id)
    const age = s.t + (mode === 'net' && !state.paused ? min(0.5, (now - stateAt) / 1000) : 0), n = state.players.length
    cinema.frame(renderer, age, dt, s.dur, n > 1 && mode === 'net' ? `快轉 ${s.fast.length}／${n}　略過 ${s.skip.length}／${n}（全員同意才生效）` : '攻擊鍵或 Enter 快轉到下一句，閃身鍵或 Esc 略過整段')
    return true
  }
  if (soloBeat && !state) { // 主選單上的單機分鏡（初訪祭壇）
    if (!cinema.open(soloBeat.id)) { soloBeat = null; return false }
    soloBeat.t += dt
    if (soloBeat.t < tale.duration(soloBeat.id)) { cinema.frame(renderer, soloBeat.t, dt, tale.duration(soloBeat.id), 'Enter 快轉到下一句，Esc 略過'); return true }
    seeStory(soloBeat.id); soloBeat = null
  }
  cinema.close()
  return false
}
function frame(now) {
  try { step(now) } catch (e) { window.emberReport?.(e) }
  requestAnimationFrame(frame)
}
function step(now) {
  const dt = min(0.1, (now - last) / 1000), t = (now - frozenTime) / 1000
  last = now
  const pads = readPads()
  if (mode === 'solo' || mode === 'duo') {
    const want = mode === 'duo' ? min(MAX_PLAYERS, max(phone.count(), 2)) : 1
    // 同機合作：每多接一支手把就多一位旅人
    for (let i = sim.players.size; i < want; i++) sim.addPlayer('k' + i, `旅人${'一二三四'[i]}`, null, carry(profile))
    localInputs(sim.players.size, pads).forEach((inp, i) => sim.setInput('k' + i, inp))
    sim.step(dt)
    state = sim.snapshot(); stateAt = now
    onState()
  } else if (mode === 'net' && ws && ws.readyState === 1) {
    const inp = localInputs(1, pads)[0], s = JSON.stringify(inp)
    if (s !== lastSent || now - sentAt > 250) { lastSent = s; sentAt = now; ws.send(JSON.stringify({ type: 'ember_input', ...inp })) }
    netInput = inp
    if (now - pingAt > 2000) { pingAt = now; ws.send(JSON.stringify({ type: 'ember_ping', t: now })) }
  }
  phone.sync(state,mode,myId)
  padWatch(); readyHud()
  if (state?.paused) return
  if (playStory(dt, now)) return // 過場中：畫劇情，不畫戰場
  netView(dt, now)
  if (state && state.phase !== 'lobby') drawWith(() => drawWorld(dt, t))
  drawFx(dt, t)
  // 沿用畫廊的鏡頭參數：仰角 0.693、方位角 -0.15
  shake = max(0, shake - dt * 1.2)
  const sx = shake ? (Math.random() - 0.5) * shake : 0, sy = shake ? (Math.random() - 0.5) * shake : 0
  camera.position.copy(camLook).addScaledVector(tmp.set(sin(-0.15) * cos(0.693), sin(0.693), cos(-0.15) * cos(0.693)), camDist)
  camera.position.x += sx; camera.position.y += sy
  camera.lookAt(camLook.x + sx, camLook.y + sy, camLook.z)
  renderer.render(scene, camera)
  camera.updateMatrixWorld()
  drawWith(() => drawOverlay(dt))
  updateHud(now)
}
requestAnimationFrame(frame)

// 供自動化測試與除錯讀取目前狀態
window.__ember = { get state() { return state }, get sim() { return sim }, get mode() { return mode }, heroes, foes, get net() { return { rtt: netRtt, shown: netShown } } }
