import { T, V, group, mesh, ball, box, cone, rockGeo, sphere, ramp, smooth } from '../kit.js'
const { PI, sin, cos, abs, min, max, hypot } = Math
const bright = (color) => new T.MeshBasicMaterial({ color, side: T.DoubleSide })
const pale = bright(0xffed9c),
  red = bright(0xff4a28),
  blue = bright(0x63ebff),
  core = bright(0xfffbe8)
const diamond = new T.OctahedronGeometry(1)
export function disposeFx(g) {
  g.removeFromParent()
  g.traverse((o) => {
    if (o.geometry && ![diamond, rockGeo, sphere].includes(o.geometry)) o.geometry.dispose()
    if (o.material?.transparent) o.material.dispose()
  })
}
export function warning(g, h, realm=0) {
  const mark = group(g, 0, 0.012, 0)
  if (h.kind === 'line') {
    if(realm===2 && h.w>3){
      const wave=group(mark)
      mark.userData.wave=wave
      for(let i=0;i<13;i++){
        const x=h.w*((i+.5)/13-.5)
        ball(wave,blue,x,.094,0,.24,.134+.065*sin(i*4),.156,rockGeo)
        ball(wave,core,x,.216+.065*sin(i*4),.035,.19,.057,.096,rockGeo)
      }
    } else if(realm===1){
      for(let i=1;i<h.len;i++)ball(mark,blue,sin(i*5)*h.w*.32,.022,i,.055,.032,.178,rockGeo).rotation.y=i*.75
    }
    for (let s of [-1, 1]) {
      box(mark, pale, s * h.w * 0.5, 0, h.len / 2, 0.037, 0.009, h.len)
      for (let z = 0.9; z < h.len; z += 1.53)
        box(mark, pale, s * 0.128, 0, z, 0.06, 0.012, 0.353).rotation.y = -s * 0.815
    }
  } else {
    const span = h.arc || PI * 2,
      start = PI / 2 - span * 0.5
    const rim = mesh(mark, new T.RingGeometry(h.r - 0.049, h.r, 64, 1, start, span), pale)
    rim.rotation.x = PI / 2
    if (h.kind === 'fan')
      for (let s of [-1, 1]) {
        const edge = group(mark)
        edge.rotation.y = s * h.arc * 0.5
        box(edge, pale, 0, 0, h.r / 2, 0.034, 0.012, h.r)
      }
  }
  if(h.kind==='circle'&&realm===1){
    const shoot=group(mark)
    for(let i=-1;i<=1;i++)cone(shoot,i?pale:core,i*.21,.39,0,0,.187,i?.86:1.29,6).rotation.z=-i*.23
    mark.userData.leaf=shoot
  }else if (h.kind === 'circle' && !h.fx) {
    const leaf = group(mark)
    for (let i = -2; i <= 2; i++) {
      const p = mesh(leaf, diamond, i % 2 ? red : pale, sin(i * 0.683) * 0.213, cos(i * 0.683) * 0.225, 0)
      p.rotation.z = -i * 0.683
      p.scale.set(0.097, 0.285, 0.054)
    }
    cone(leaf, red, 0, -0.232, 0, 0.066, 0, 0.63, 5)
    mark.userData.leaf = leaf
  }
  mark.traverse((o) => {
    o.castShadow = o.receiveShadow = false
  })
  return mark
}
export function projectile(parent, s) {
  const g = group(parent)
  const c = s.kind === 'bolt' ? blue : red
  ball(g, c, 0, 0, 0, 0.187, 0.187, 0.236)
  ball(g, core, 0, 0.048, 0.081, 0.123, 0.142, 0.181)
  for (let i = 1; i <= 7; i++) {
    const a = mesh(g, diamond, i % 2 ? c : core, ((i % 2) - 0.5) * 0.076, 0, -i * 0.129)
    a.scale.set(0.118 - i * 0.013, 0.104 - i * 0.012, 0.259)
  }
  g.traverse((o) => (o.castShadow = false))
  return g
}
export function arcEffect(scene, e) {
  const g = group(scene, e.x, 1.08, e.z)
  g.rotation.y = e.yaw
  const span = e.arc
  for (let i = 0; i < 3; i++) {
    const r = e.r - i * 0.132
    const m = mesh(
      g,
      new T.RingGeometry(r - (i ? 0.064 : 0.107), r, 48, 1, PI / 2 - span / 2, span),
      new T.MeshBasicMaterial({
        color: i === 0 ? 0xfff4bc : i === 1 ? 0xff6521 : 0xffb335,
        side: T.DoubleSide,
        transparent: true,
        depthWrite: false,
      }),
    )
    m.rotation.x = PI / 2
    m.position.y = 0.08 * i
    m.castShadow = false
  }
  return { g, t: 0 }
}
export function statusFx(parent) {
  const g = group(parent)
  const shield = mesh(
    g,
    sphere,
    new T.MeshBasicMaterial({
      color: 0x70eaff,
      opacity: 0.19,
      transparent: true,
      wireframe: false,
      depthWrite: false,
    }),
    0,
    1,
    0,
  )
  shield.scale.set(0.86, 1.24, 0.86)
  for (let i = 0; i < 5; i++) {
    const a = mesh(g, diamond, blue)
    a.scale.set(0.06, 0.183, 0.06)
  }
  g.traverse((o) => (o.castShadow = false))
  return g
}
export function updateStatus(g, p, t) {
  g.visible = !!(p.shield || p.inv || p.homing || p.haste)
  if (!g.visible) return
  g.position.set(p.x, 0, p.z)
  g.children[0].visible = p.shield > 0
  g.children.slice(1).forEach((o, i) => {
    const a = t * 4 + i * PI * 0.4
    o.position.set(0.69 * sin(a), p.homing ? 1.96 : p.haste ? 0.16 : 1 + 0.42 * sin(t * 5 + i), 0.69 * cos(a))
    o.rotation.z = p.haste ? 1.16 : 0.29 * sin(t + i)
    o.material = p.homing ? pale : p.haste ? core : blue
  })
}
// Post-sample gestures. No local input or simulated movement is generated here.
export function gesture(v, p, state, t, dt, dodge, swing) {
  const { body, head, hip, arms, legs, root, eyes } = v.hero
  const down = v.down
  if (down > 0.001) {
    root.rotation.x = -1.44 * down
    root.position.y = down * (0.389 + 0.015 * sin(t * 3))
    body.rotation.x = body.rotation.x * (1 - down) + 0.082 * down
    head.rotation.x += 0.216 * down
    for (const eye of eyes) eye.scale.y *= 1 - 0.94 * down
    for (const { arm, s, elbow } of arms) {
      arm.rotation.z += s * 0.67 * down
      elbow.rotation.x += 0.354 * down
    }
    for (const { thigh, foot, s } of legs) {
      thigh.rotation.x -= 0.12 * down
      foot.rotation.z = s * 0.37 * down
    }
  } else for (const l of legs) l.foot.rotation.z = 0
  if (dodge >= 0) {
    const u = ramp(dodge, 0.14, 0.3) * (1 - ramp(dodge, 0.42, 0.68))
    const toward = v.dx * sin(v.yaw) + v.dz * cos(v.yaw)
    const side = v.dx * cos(v.yaw) - v.dz * sin(v.yaw)
    body.rotation.x += 0.395 * u * toward
    body.rotation.z -= 0.49 * u * side
    hip.position.y += 0.139 * u
    for (const { s, arm } of arms) arm.rotation.z += s * 0.48 * u
  }
  const helping =
    p.state === 'idle' && state.players.some((q) => q.state === 'down' && hypot(q.x - p.x, q.z - p.z) < 1.3)
  v.aid = T.MathUtils.damp(v.aid || 0, helping ? 1 : 0, 12, dt)
  hip.position.y -= 0.185 * v.aid
  body.rotation.x += 0.49 * v.aid
  arms[1].arm.rotation.x -= 0.92 * v.aid
  const show = state.phase === 'intro' && state.stage === 0
  const done = ['clear', 'victory'].includes(state.phase)
  if ((show || done) && swing < 0) {
    const u = ramp(state.pt, 0.03, 0.46) * (1 - ramp(state.pt, 1.29, 1.91))
    body.rotation.y += 0.47 * u
    head.rotation.y -= 0.26 * u
    arms[1].arm.rotation.z += (done ? 2.38 : 1.07) * u
    arms[1].elbow.rotation.x -= 0.576 * u
    if (done) root.position.y += 0.238 * sin(PI * ramp(state.pt, 0.22, 0.72))
  }
}

// A short ribbon follows the actual weapon transform on each client, including
// cancelled animations. Only the simulation may decide whether it hit anything.
export function makeTrail(scene, job) {
  const g = new T.BufferGeometry()
  const pos = new T.BufferAttribute(new Float32Array(6 * 7), 3)
  g.setAttribute('position', pos)
  const idx = []
  for (let i = 0; i < 12; i += 2) idx.push(i, i + 1, i + 2, i + 2, i + 1, i + 3)
  g.setIndex(idx)
  const material = new T.MeshBasicMaterial({
    side: T.DoubleSide,
    depthWrite: false,
    transparent: true,
    opacity: 0.52,
    color: [0xd6fcff, 0xffb947, 0x99ffff, 0x6bffb5, 0xd6fcff, 0xffe28a, 0xffb947, 0xbdfff4, 0xffffff, 0xffe28a, 0xffffff, 0xffffff][job],
  })
  const o = new T.Mesh(g, material)
  scene.add(o)
  o.frustumCulled = false
  o.visible = false
  return { o, pos, job, samples: [] }
}
export function updateTrail(v, t, swing, trail=v.trail, blade=v.hero.blade) {
  const { o, pos, job, samples } = trail
  // 主手取武器末端：雙刃、鈴、扇、盾沿主手武器拉出；拳套與飛行道具（from > end）不畫
  const from = [0.345, 0.394, 0.42, 0.285, 0.26, 0.42, 9, 0.4, 9, 0.45, 9, 9][job],
    end = [0.61, 0.642, 0.65, 0.49, 0.68, 0.6, 0, 0.58, 0, 0.62, 0, 0][job]
  if(trail===v.offTrail)o.material.color.setHex(0xffba72)
  if (trail===v.offTrail ? swing>=.47 && swing<=.78 : swing >= from && swing <= end) {
    const tip = [1.45, 1.248, 1.26, 1.69, 1, 1, 1, 1, 1, 0.6, 1, 1][job]
    samples.unshift({
      t,
      a: blade.localToWorld(new V(0, tip - 0.42, 0)),
      b: blade.localToWorld(new V(0, tip, 0)),
    })
  }
  while (samples.length > 7 || (samples.length && t - samples.at(-1).t > 0.128)) samples.pop()
  o.visible = samples.length > 1
  if (!o.visible) return
  for (const [i, { a, b }] of samples.entries()) {
    pos.setXYZ(2 * i, a.x, a.y, a.z)
    pos.setXYZ(2 * i + 1, b.x, b.y, b.z)
  }
  pos.needsUpdate = true
  o.material.opacity = 0.46 * (1 - ramp(t - samples[0].t, 0, 0.128))
  o.geometry.setDrawRange(0, (samples.length - 1) * 6)
}
