// 第二境以後的暫代場景與暫代敵人。夕楓城已有 Codex 的正式美術（maple-court.js、maple-cast.js），
// 這裡只負責還沒有正式美術的部分，介面比照那兩個模組，之後每完成一境就把該境從這裡移走。
//   standCourt(scene, realm)            對應 court(scene, stage)：回傳 { index, sky, sunColor, faders, dispose }
//   isStandIn(type)                     這種敵人是否還沒有正式模型
//   makeStandIn / drawStandIn / disposeStandIn   對應 makeFoe / drawFoe / disposeFoe
import * as kit from '../kit.js'
import { LANTERNS, WORLDS } from './sim.js'

const { T } = kit
const { PI, sin, cos, min, max, hypot } = Math
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt))
const wrap = (a) => { a = (a + PI) % (2 * PI); if (a < 0) a += 2 * PI; return a - PI }

// ---------- 場景 ----------
export function standCourt(scene, realm) {
  const env = kit.environment(scene, realm, { splitLanterns: true })
  const own = [] // 這裡自己建的幾何與材質，換景時釋放
  const add = (geo, mat, x, y, z, shadow = false) => {
    const m = new T.Mesh(geo, mat)
    m.position.set(x, y, z); m.castShadow = shadow
    env.world.add(m); own.push(mat)
    return m
  }
  const flat = (color, opacity) => new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })
  // 石燈籠上半部：各自持有材質，遮住旅人時淡出；底座與陰影留在合批內不受影響
  const faders = env.tops.map((g, k) => {
    const mats = []
    g.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; mats.push(o.material) } })
    return { g, mats, x: LANTERNS[k][0], z: LANTERNS[k][1], gate: false, a: 1 }
  })
  // 幽竹祠的竹叢：位置與碰撞半徑取自 sim.js
  const stalkMat = new T.MeshStandardMaterial({ color: 0x5f9a4a, roughness: 0.8 }), leafMat = new T.MeshStandardMaterial({ color: 0x2f6b3c, roughness: 0.9 })
  let n = 0
  for (const o of WORLDS[realm].obstacles) {
    if (o.tag === 'bamboo') {
      for (let k = 0; k < 7; k++) {
        const a = k * 2.4 + n, d = k ? o.r * (0.35 + 0.5 * ((k * 37 + n * 11) % 10) / 10) : 0, h = 1.5 + ((k * 53 + n * 7) % 10) * 0.08 // 壓低高度，免得擋住後方的旅人
        const x = o.x + sin(a) * d, z = o.z + cos(a) * d
        add(new T.CylinderGeometry(0.045, 0.06, h, 6), stalkMat, x, h / 2, z, true).rotation.set(0.05 * sin(a * 3), 0, 0.05 * cos(a * 2))
        add(new T.ConeGeometry(0.24, 0.7, 6), leafMat, x, h + 0.2, z, true)
      }
      add(new T.CircleGeometry(o.r, 20).rotateX(-PI / 2), flat(0x1d3b2a, 0.45), o.x, 0.012, o.z)
      n++
    } else if (o.tag === 'post') { // 月潮灣的木樁
      add(new T.CylinderGeometry(o.r * 0.8, o.r, 1.1, 8), new T.MeshStandardMaterial({ color: 0x6b4a34, roughness: 0.9 }), o.x, 0.55, o.z, true)
    }
  }
  // 月潮灣的潮池
  for (const o of WORLDS[realm].pools) {
    add(new T.CircleGeometry(o.r, 28).rotateX(-PI / 2), flat(0x2f7fb8, 0.55), o.x, 0.014, o.z)
    add(new T.RingGeometry(o.r - 0.07, o.r, 28).rotateX(-PI / 2), flat(0xcfeaff, 0.7), o.x, 0.016, o.z)
  }
  return {
    index: 'realm' + realm, world: env.world, faders, sky: env.sky, sunColor: env.sunColor,
    dispose() {
      for (const g of [env.world, ...faders.map((f) => f.g)]) { g.removeFromParent(); g.traverse((o) => o.geometry?.dispose()) }
      faders.forEach((f) => f.mats.forEach((m) => m.dispose()))
      new Set(own).forEach((m) => m.dispose())
    },
  }
}

// ---------- 敵人 ----------
// 雜兵與菁英：畫廊的角靈縮放染色。首領：旅人模型換色放大。
const TINT = { ninja: [0x16302a, 0.7], sprout: [0xa5c95a, 0.6], tenguGuard: [0x1f6b4a, 0.6], tide: [0x3fa7e0, 0.7], tideGuard: [0x1c4f8a, 0.65] }
const BOSS_LOOK = {
  tengu: { race: 3, job: 3, look: { hair: 0x1d2b24, skin: 0xc8452f, cloth: 0x1f5b43, trim: 0xd8e86a } }, // 青竹天狗＝龍裔槍騎士
  dragon: { race: 3, job: 2, look: { hair: 0xd9f1ff, skin: 0x7fb6d9, cloth: 0x1d3f7a, trim: 0x9fe8ff } }, // 滄海龍王＝龍裔星術師
}
export const isStandIn = (type) => type in TINT || type in BOSS_LOOK

export function makeStandIn(scene, e, def) {
  let v
  const B = BOSS_LOOK[e.type]
  if (B) {
    const hero = kit.buildHero(scene, B.race, B.job, B.look)
    hero.root.scale.setScalar(def.scale)
    v = { boss: true, hero, contact: kit.swingContact[B.job], air: 0, swing: -1, step: 0, gait: 0, state: e.state, from: null, mix: 1 }
  } else {
    const sp = kit.spirit(scene), mats = []
    sp.p.traverse((o) => {
      if (!o.isMesh) return
      o.material = o.material.clone()
      const tint = TINT[e.type]
      if (tint && o.material.isMeshStandardMaterial && [0x43315b, 0x674978].includes(o.material.color.getHex())) o.material.color.lerp(new T.Color(tint[0]), tint[1])
      if (o.material.isMeshStandardMaterial) mats.push(o.material)
    })
    sp.root.scale.setScalar(def.scale)
    v = { sp, mats, react: 0, spin: 0 }
  }
  return Object.assign(v, { standIn: true, type: e.type, def, x: e.x, z: e.z, yaw: e.yaw })
}
export function disposeStandIn(v) {
  if (v.boss) return kit.disposeHero(v.hero)
  v.sp.p.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose() } }) // 只清自己的身體；影子與共用球體不動
  v.sp.root.removeFromParent()
}
export function drawStandIn(v, e, dt, t, age = 0) {
  const et = e.t + age
  const px = v.x, pz = v.z
  v.x = damp(v.x, e.x, 30, dt); v.z = damp(v.z, e.z, 30, dt)
  v.yaw += wrap(e.yaw - v.yaw) * (1 - Math.exp(-25 * dt))
  if (v.boss) {
    const { hero } = v
    const speed = hypot(v.x - px, v.z - pz) / max(dt, 1e-4)
    v.gait = damp(v.gait, min(1, speed / 2.4), 10, dt)
    v.step += (speed * dt / (2.094 * v.def.scale)) * 2 * PI
    // 有預兆的招式：預兆期間蓄勢，填滿的瞬間正好揮到接觸點，之後以實際速度收招
    let swing = v.swing
    if (['fan', 'cut', 'spit'].includes(e.state)) swing = 0.1 + (v.contact - 0.1) * min(1, et / e.dur)
    else if (e.state === 'dash') swing = e.go ? 0.5 : 0.3 * min(1, et / e.dur)
    else if (['rain', 'roar', 'leap', 'surge'].includes(e.state)) swing = 0.3 + 0.03 * sin(t * 9)
    else if (swing >= 0) { swing += dt; if (swing >= 1.24) swing = -1 }
    if (e.state !== v.state) { v.from = kit.capturePose(hero); v.mix = 0 }
    v.state = e.state; v.swing = swing
    // 躍擊：以拋物線表示騰空
    v.air = e.state === 'leap' ? sin(PI * min(1, et / e.dur)) * 3.2 : damp(v.air, 0, 30, dt)
    hero.root.position.set(v.x, e.state === 'spawn' ? -1.2 * (1 - min(1, et / 0.9)) : v.air, v.z)
    hero.root.rotation.y = v.yaw
    kit.poseHero(hero, { t, gait: v.gait, cycle: v.step, swing, dodge: e.go ? 0.37 : -1, hurt: 0 })
    if (v.mix < 1) { v.mix = min(1, v.mix + dt / 0.1); kit.blendPose(hero, v.from, kit.smooth(v.mix)) }
    hero.root.visible = !(e.flash && Math.floor(t * 30) % 2)
    return
  }
  const { sp } = v
  v.react = max(0, v.react - dt * 2.6); v.spin = max(0, v.spin - dt * 3)
  let y = 0.88 + 0.079 * sin(t * 4 + e.id), pitch = 0, roll = 0.07 * sin(4 * t + e.id), scale = 1
  if (e.state === 'spawn') { scale = kit.smooth(et / 0.9); y += 0.6 * (1 - scale) }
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
  const lit = e.flash ? 0.55 : e.state === 'cast' ? 0.5 * kit.smooth(et / 0.8) : e.state === 'mark' ? 0.3 * kit.smooth(et / 0.6) : 0
  for (const m of v.mats) m.emissive.setRGB(lit, lit * (e.flash ? 1 : 0.45), lit * (e.flash ? 1 : 0.1))
}


// ---------- 新職業與新種族的暫代實戰特效 ----------
// 位置、半徑、進度全由模擬端的 zones／shots 決定，這裡只負責畫。正式特效到位後可整段替換。
const flat = (color, opacity) => new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: T.DoubleSide })
export function makeZone(scene, z) {
  const g = new T.Group(); g.position.set(z.x, 0.06, z.z); scene.add(g)
  if (z.kind === 'gust') { // 御風使的風刃：扇形弧帶，半徑每格更新
    g.rotation.y = z.yaw
    for (let i = 0; i < 3; i++) { const m = new T.Mesh(new T.BufferGeometry(), flat(i ? 0x9ff5e6 : 0xf2fffb, i ? 0.4 : 0.8)); m.position.y = 0.5 + 0.25 * i; g.add(m) }
  } else if (z.kind === 'fire') { // 煉金師的燃燒區
    g.add(new T.Mesh(new T.CircleGeometry(z.r, 40).rotateX(-PI / 2), flat(0xff6a1f, 0.3)))
    g.add(new T.Mesh(new T.RingGeometry(z.r - 0.08, z.r, 48).rotateX(-PI / 2), flat(0xffd36a, 0.85)))
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, r = z.r * (0.25 + 0.6 * ((i * 0.37) % 1))
      const f = new T.Mesh(new T.ConeGeometry(0.13, 0.5, 5), flat(i % 2 ? 0xffb52e : 0x54f0a8, 0.85)); f.position.set(sin(a) * r, 0.25, cos(a) * r); g.add(f)
    }
  } else { // 花鹿族的春芽
    g.add(new T.Mesh(new T.RingGeometry(z.r - 0.05, z.r, 40).rotateX(-PI / 2), flat(0xffb7d5, 0.7)))
    const bud = new T.Group(); bud.position.y = 0.3; g.add(bud)
    for (let i = 0; i < 5; i++) { const p = new T.Mesh(new T.SphereGeometry(0.13, 8, 6), new T.MeshBasicMaterial({ color: 0xff9ac4 })); p.scale.set(1, 0.45, 1.7); p.rotation.y = (i * PI * 2) / 5; p.position.set(sin(p.rotation.y) * 0.17, 0, cos(p.rotation.y) * 0.17); bud.add(p) }
    bud.add(new T.Mesh(new T.SphereGeometry(0.09, 8, 6), new T.MeshBasicMaterial({ color: 0xffe28a })))
  }
  return { g, kind: z.kind }
}
export function drawZone(v, z, t) {
  v.g.position.set(z.x, 0.06, z.z)
  if (v.kind === 'gust') {
    v.g.children.forEach((m, i) => {
      const r = max(0.3, z.r - i * 0.35)
      m.geometry.dispose(); m.geometry = new T.RingGeometry(max(0.05, r - 0.22), r, 32, 1, PI / 2 - z.arc / 2, z.arc).rotateX(PI / 2)
      m.material.opacity = (i ? 0.4 : 0.8) * (1 - 0.6 * z.p)
    })
  } else if (v.kind === 'fire') {
    v.g.children[0].material.opacity = (0.24 + 0.08 * sin(t * 17)) * min(1, (1 - z.p) * 5)
    v.g.children.slice(2).forEach((f, i) => { f.scale.y = 0.6 + 0.6 * Math.abs(sin(t * 9 + i * 1.7)); f.position.y = 0.25 * f.scale.y; f.visible = z.p < 0.96 })
  } else { v.g.children[1].rotation.y = t * 1.5; v.g.children[1].position.y = 0.3 + 0.06 * sin(t * 4); v.g.children[0].material.opacity = 0.7 * min(1, (1 - z.p) * 6) }
}
export function disposeZone(v) {
  v.g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose() } })
  v.g.removeFromParent()
}
// 飛行道具（箭、藥瓶、輪刃）：複製該旅人模型上的 gear.flight，幾何與材質與模型共用，所以移除時只拿掉、不可 dispose
export function makeThrown(scene, s, hero) {
  const g = new T.Group(); scene.add(g)
  const src = hero && hero.details && hero.details.gear && hero.details.gear.flight
  if (src) { const c = src.clone(true); c.visible = true; c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); c.scale.setScalar(1); g.add(c) }
  else g.add(new T.Mesh(new T.OctahedronGeometry(0.16), new T.MeshBasicMaterial({ color: 0xfff4bc }))) // 主人已離開房間
  g.userData.thrown = s.kind
  return g
}
const up = new T.Vector3(0, 1, 0), dir = new T.Vector3()
export function drawThrown(g, s, t, age) {
  const x = s.x + s.vx * age, z = s.z + s.vz * age, inner = g.children[0]
  if (s.kind === 'arrow') { // 箭身沿模型 Y 軸：轉到飛行方向
    g.position.set(x, 1.0, z)
    inner.quaternion.setFromUnitVectors(up, dir.set(s.vx, 0, s.vz).normalize())
  } else if (s.kind === 'flask') { // 拋物線；落點與進度由模擬決定
    const p = min(1, s.p + age / 0.33)
    g.position.set(x, 0.25 + (1 - p) * 0.9 + 4 * p * (1 - p) * 1.1, z)
    inner.rotation.set(t * 9, 0, t * 5)
  } else { // 輪刃：平躺旋轉
    g.position.set(x, 1.0, z)
    inner.rotation.set(PI / 2, 0, t * 26)
  }
}
