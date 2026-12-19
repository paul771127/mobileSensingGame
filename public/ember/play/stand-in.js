import { T } from '../kit.js'
const { PI,sin,cos,min,max }=Math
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
    g.position.set(x, g.scale.y, z)
    inner.quaternion.setFromUnitVectors(up, dir.set(s.vx, 0, s.vz).normalize())
  } else if (s.kind === 'flask') { // 拋物線；落點與進度由模擬決定
    const p = min(1, s.p + age / 0.33)
    g.position.set(x, (0.25 + (1 - p) * 0.9) * g.scale.y + 4 * p * (1 - p) * 1.1, z)
    inner.rotation.set(t * 9, 0, t * 5)
  } else { // 輪刃：平躺旋轉
    g.position.set(x, g.scale.y, z)
    inner.rotation.set(PI / 2, 0, t * 26)
  }
}


// ---------- 千鏡巫王的晶核（暫代模型） ----------
// 介面比照 realm-cast.js：makeCore 對應 actor、drawCore 對應 poseActor（state 為 'dead' 時演出碎裂）、disposeCore 對應 releaseActor
export function makeCore(scene, e, def) {
  const root = new T.Group(); root.position.set(e.x, 0, e.z); scene.add(root)
  const mat = (color, opacity = 1) => new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.9, roughness: 0.3, transparent: opacity < 1, opacity })
  const base = new T.Mesh(new T.CylinderGeometry(0.34, 0.42, 0.16, 6), new T.MeshStandardMaterial({ color: 0x3a2a55, roughness: 0.9 })); base.position.y = 0.08
  const gem = new T.Mesh(new T.OctahedronGeometry(0.34), mat(0x70ffe6)); gem.scale.set(1, 1.7, 1); gem.castShadow = true
  const shell = new T.Mesh(new T.OctahedronGeometry(0.46), mat(0xaf65fc, 0.28)); shell.scale.set(1, 1.6, 1)
  const ring = new T.Mesh(new T.RingGeometry(0.5, 0.62, 32).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0x70ffe6, transparent: true, opacity: 0.7, depthWrite: false })); ring.position.y = 0.04
  root.add(base, gem, shell, ring)
  return { core: true, root, gem, shell, ring, x: e.x, z: e.z, last: e, react: 0, scale: (def && def.scale) || 0.8 }
}
export function drawCore(v, e, dt, t) {
  v.last = e; v.x = e.x; v.z = e.z
  v.react = Math.max(0, v.react - dt * 4)
  const born = e.state === 'spawn' ? Math.min(1, e.t / 0.9) : 1, dead = e.state === 'dead' ? Math.min(1, e.t / 0.58) : 0
  v.root.position.set(e.x, 0, e.z)
  v.root.scale.setScalar(v.scale * born * (1 - dead) + 1e-4)
  v.gem.position.y = v.shell.position.y = 0.95 + 0.07 * Math.sin(t * 2.6 + e.id) + 0.5 * dead
  v.gem.rotation.y = t * 1.4; v.shell.rotation.y = -t * 0.8
  v.gem.material.emissiveIntensity = 0.75 + 0.3 * Math.sin(t * 5 + e.id) + (e.flash || v.react > 0 ? 1.4 : 0)
  v.ring.material.opacity = 0.45 + 0.25 * Math.sin(t * 5 + e.id)
}
export function disposeCore(v) {
  v.root.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose() } })
  v.root.removeFromParent()
}
