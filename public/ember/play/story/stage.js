import { speakerAt } from './dialogue.js'
import {
  batch,
  buildHero,
  poseHero,
  T,
  group,
  ball,
  box,
  cone,
  mesh,
  rod,
  glow,
  ramp,
  disposeHero,
} from '../../kit.js'
import { dengli, nameless, jewel, ring, light } from './cast.js'
import { foes } from './script.js'
import { ENEMY } from '../sim.js'
import { actor, poseActor, releaseActor } from '../realm-cast.js'
import { makeFoe, drawFoe, disposeFoe } from '../maple-cast.js'
const { PI, sin, cos } = Math,
  tau = 2 * PI
const colors = [0xff915a, 0x78ffbc, 0x60ddff, 0xff5029, 0xb6edff, 0xd79aff, 0xff7293, 0xff413d]
const skies = [0x733852, 0x135457, 0x174a85, 0x7a2233, 0x40678a, 0x502681, 0x782854, 0x361538]
export function stage(scene, shot) {
  const { realm: r, fx, boss } = shot,
    root = group(scene),
    accent = light(colors[r]),
    gold = light(0xffdc83),
    ink = 0x182038
  const dark = fx === 'king' || fx === 'rage' || fx === 'absorb'
  const sky = light(skies[r]),
    far = light(0x1c1b39),
    near = light(0x10142c)
  const back = mesh(root, new T.PlaneGeometry(100, 60), sky, 0, 2, -16)
  sky.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <opaque_fragment>',
      `outgoingLight=mix(outgoingLight,vec3(.002,.005,.032),smoothstep(.41,.65,vStoryY));
 #include <opaque_fragment>`,
    )
    s.vertexShader =
      'varying float vStoryY;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvStoryY=uv.y;')
    s.fragmentShader = 'varying float vStoryY;\n' + s.fragmentShader
  }
  const sun = group(back, 0, 1.46, 0.5)
  ball(sun, accent, 0, 0, 0, 2.59, 2.59, 0.2)
  const moon = ball(sun, near, 0, 0, 0.22, 2.48, 2.48, 0.22)
  for (const radius of [2.69, 2.86, 3.54]) ring(sun, gold, 0, radius, 0.012).rotation.x = 0
  const vista = group(root)
  for (let i = 0; i < 38; i++) {
    const x = (i % 19) - 9,
      z = i < 19 ? -11 : -7
    cone(
      vista,
      i < 19 ? far : near,
      x * 1.64,
      -1,
      z,
      0.06,
      2.61,
      2 + 2.6 * Math.abs(sin(i * 12.86)) + 0.58 * Math.abs(x),
      6,
    )
  }
  for (const s of [-1, 1]) {
    const gate = group(vista, s * 3.18, 0, -2.6)
    cone(gate, 0x652637, 0, 1.83, 0, 0.119, 0.167, 4)
    for (const y of [0.32, 2.87, 3.56]) cone(gate, 0xe7a446, 0, y, 0, 0.194, 0.194, 0.08)
    for (let i = 0; i < 4; i++) {
      const x = s * (1.8 + i * 0.74),
        y = 3.26 + 0.08 * i * i
      rod(vista, ink, [x, y, -2.5], [x, y - 0.4, -2.5], 0.018)
      ball(vista, accent, x, y - 0.51, -2.5, 0.153, 0.22, 0.153)
      for (const dy of [0.31, 0.71]) cone(vista, ink, x, y - dy, -2.5, 0.112, 0.112, 0.07)
    }
    for (let j = 0; j < 10; j++) {
      const p = group(vista, s * (2.3 + 0.253 * j), 0, -1.1 - (j % 4) * 0.53)
      const h = 1.1 + 1.15 * cos(j * 7) ** 2
      if (r === 1) {
        p.rotation.z = -s * 0.13
        cone(p, 0x14504b, 0, h, 0, 0.055, 0.08, h * 2)
        for (let k = 1; k < 6; k++) ring(p, accent, (h * k) / 3, 0.078, 0.011)
      } else if (r === 0) {
        cone(p, ink, 0, h / 2, 0, 0.041, 0.098, h)
        for (let k = 0; k < 3; k++)
          ball(p, k ? 0xc43d41 : 0xf4842b, s * 0.24 * k, h + 0.23 * sin(k * 3 + j), 0, 0.56, 0.288, 0.48)
      } else if (r === 6) {
        const pole = group(p, 0, h * 0.57)
        cone(p, ink, 0, h * 0.29, 0, 0.03, 0.05, h * 0.58)
        cone(pole, 0xbf1e34, 0, 0.32, 0, 0.21, 0.21, 0.62, 8)
        for (let k = 0; k < 5; k++) ring(pole, gold, 0.14 * k + 0.04, 0.212, 0.009)
        cone(pole, ink, 0, 0.69, 0, 0.08, 0.27, 0.18, 8)
      } else if (r === 2) {
        for (let k = 0; k < 4; k++) ring(p, accent, 0.07 + k * 0.18, 0.18 + k * 0.04, 0.017)
      } else
        jewel(p, j % 3 ? colors[r] : accent, 0, h * 0.53, 0, 0.24, h * 0.79).rotation.z =
          s * 0.24 * sin(j)
    }
  }
  box(vista, 0x882339, 0, 3.5, -2.6, 8.11, 0.201, 0.216)
  box(vista, ink, 0, 3.74, -2.6, 8.5, 0.281, 0.47)
  batch(vista)
  const floor = group(root)
  cone(floor, 0x302842, 0, -0.192, 0, 3.75, 3.98, 0.38, 48)
  const seals = []
  for (let i = 0; i < 8; i++) {
    const a = (i * tau) / 8,
      plinth = group(floor, 2.42 * sin(a), 0, 2.42 * cos(a))
    cone(plinth, ink, 0, 0.23, 0, 0.148, 0.244, 0.46, 8)
    ring(plinth, gold, 0.451, 0.17, 0.02)
    seals.push(jewel(plinth, light(colors[i]), 0, 0.702, 0, 0.107, 0.222))
  }
  for (const radius of [1.35, 1.432, 2.13, 2.72, 2.79, 3.62])
    ring(floor, radius === 2.13 ? accent : gold, 0.015, radius, 0.011)
  for (let i = 0; i < 32; i++) {
    const a = (i * tau) / 32,
      p = group(floor, 1.76 * sin(a), 0.022, 1.76 * cos(a))
    p.rotation.y = a
    jewel(p, i % 4 ? accent : gold, 0, 0, 0, 0.069, 0.019).scale.z = i % 4 ? 0.072 : 0.292
  }
  const girl =
    fx === 'last' ? buildHero(root, 0, 0, { hair: 0x973d22, cloth: 0xffb735, trim: 0xc62b31 }) : null
  if (girl) {
    girl.blade.visible = false
    girl.root.position.set(-0.87, 0, 0.13)
    girl.root.rotation.y = 0.37
    for (const side of [-1, 1]) {
      const bun = group(girl.head, side * 0.31, 0.247, -0.13)
      ball(bun, 0x973d22, 0, 0, 0, 0.138)
      ring(bun, gold, 0.02, 0.142, 0.018)
      rod(bun, 0xec3944, [side * 0.119, 0, 0.059], [side * 0.119, -0.285, 0.059], 0.014)
      jewel(bun, gold, side * 0.119, -0.301, 0.059, 0.036, 0.066)
    }
  }
  const lamp = dengli(root),
    wander = nameless(root)
  lamp.root.position.set(-1.05, 0, 0.33)
  wander.root.position.x = 0.86
  wander.root.visible = !boss && !['wake', '1-enter', 'altar', '1-elite', '1-clear'].includes(shot.id)
  const shard = group(root, -0.17, 1.37, 0.39)
  jewel(shard, accent, 0, 0, 0, 0.108, 0.242)
  ring(shard, gold, 0, 0.268, 0.009).rotation.x = 0.98
  const sparks = Array.from({ length: 96 }, (_, i) =>
    jewel(root, i % 3 ? gold : accent, 0, 0, 0, 0.009 + (i % 4) * 0.004, 0.031),
  )
  const leaf = shot.id === '1-enter' ? group(root) : null
  if (leaf) {
    const outline = new T.Shape()
    outline.moveTo(0, 0)
    for (const [x, y] of [
      [-1, 0.13],
      [-0.64, 0.32],
      [-1.22, 0.8],
      [-0.53, 0.64],
      [-0.74, 1.37],
      [-0.24, 0.97],
      [0, 1.88],
      [0.24, 0.97],
      [0.74, 1.37],
      [0.53, 0.64],
      [1.22, 0.8],
      [0.64, 0.32],
      [1, 0.13],
      [0, 0],
    ])
      outline.lineTo(x, y)
    const red = light(0xff451c)
    red.side = T.DoubleSide
    mesh(leaf, new T.ShapeGeometry(outline), red)
    for (const x of [-1, 0, 1])
      rod(leaf, gold, [0, -0.42, 0.02], [x * 0.69, x === 0 ? 1.43 : 0.52, 0.02], 0.024, 0.008)
    leaf.scale.setScalar(0.19)
  }
  let v, e
  if (boss) {
    const type = foes[r]
    e = { x: 0.48, z: -0.3, yaw: -0.28, type, id: 1, t: 0, state: 'idle', p2: dark }
    v = (r ? actor : makeFoe)(root, e, ENEMY[type])
  }
  function frame(t, dt = 0.016) {
    if (girl) {
      poseHero(girl, { t })
      const w = ramp(t, 1.85, 3.27)
      girl.root.visible = w > 0
      girl.root.scale.setScalar(Math.max(0.001, w * 1.04))
      girl.root.position.y = (1 - w) * 1.85
      girl.head.rotation.x += 0.35 * (1 - ramp(t, 3.16, 4.1))
    }
    if (leaf) {
      const drop = ramp(t, 6.4, 9.38)
      leaf.visible = t > 6.4
      leaf.position.set(
        0.48 + 0.95 * (1 - drop) + 0.13 * sin(2 * t),
        3.99 - 2.72 * drop + 0.07 * sin(3 * t),
        0.77,
      )
      leaf.rotation.set(-0.18 + 0.15 * sin(t * 3), 0.42 * sin(3 * t), 0.49 * cos(t * 2) + 5 * (1 - drop))
    }
    const { who, elapsed } = speakerAt(shot, t)
    const speaking = who === '燈璃'
    const phrase = ramp(elapsed, 0, 0.31) * (1 - ramp(elapsed, 3.3, 4.29))
    lamp.pose(t, shot.pose === 'talk' ? 'idle' : shot.pose)
    if (speaking) {
      lamp.body.rotation.x += 0.087 * Math.sin(elapsed * 7) * phrase
      lamp.body.position.y += 0.04 * Math.sin(elapsed * 5) * phrase
    }
    if (shot.id === 'wake') lamp.root.position.x = -0.75
    if (shot.id === '1-enter') lamp.root.position.x = -0.88
    wander.pose(t, shot.gesture)
    if (who === '無名旅人') wander.head.rotation.x += 0.06 * Math.sin(elapsed * 5) * phrase
    if (v) {
      e.t = t
      ;(r ? poseActor : drawFoe)(v, e, dt, t)
    }
    const rise = ramp(t, 0.25, 2.7),
      burst = ramp(t, 0.44, 1.92)
    moon.position.x = ['last', 'free', 'break', 'wake'].includes(fx) ? 2 * rise : 0.04
    sun.rotation.z = 0.14 * sin(t * 0.44)
    seals.forEach((m, i) => {
      m.rotation.y = t + i
      m.position.y =
        0.691 + 0.081 * sin(t * 2 + i) + (fx === 'king' ? 1.8 * rise : fx === 'break' ? 4 * burst : 0)
    })
    if (fx === 'break') {
      floor.position.y = -1.3 * burst
      floor.scale.set(1 + burst * 0.33, 1, 1 + burst * 0.33)
    }
    if (fx === 'king') {
      sun.scale.setScalar(1 + 0.48 * rise)
      moon.position.x = 0.87 * (1 - rise)
    }
    if (fx === 'leave') {
      shard.position.z = 0.39 + rise
    }
    if (fx === 'return') {
      wander.root.scale.setScalar(0.001 + 0.999 * ramp(t, 0, 0.84))
      wander.root.rotation.y = -0.82 * (1 - ramp(t, 0, 1.14))
    }

    shard.visible = !boss && !leaf && fx !== 'last' && shot.id !== 'wake'
    shard.rotation.y = t * 1.21
    shard.position.y = 1.379 + 0.081 * sin(t * 3) - (fx === 'leave' ? 0.96 * rise : 0)
    shard.scale.setScalar(
      fx === 'absorb' || fx === 'break' ? 1 - 0.999 * burst : fx === 'shard' ? 1.46 : 1,
    )
    if (fx === 'absorb') shard.position.x = 0.86 * burst
    sparks.forEach((m, i) => {
      const u = (t * 0.141 + i * 0.618) % 1,
        a = i * 8 + t * 0.31
      let rad = 0.53 + (3.76 * (i % 19)) / 19,
        y = 4 * u,
        x = 0
      if (fx === 'rage' || fx === 'break') {
        rad = burst * (1 + (i % 9) * 0.6)
        y = 1.36 + sin(i * 49) * burst * 1.84
      }
      if (fx === 'absorb') {
        rad *= 1 - rise
        y = 1.33 + (y - 1.33) * (1 - rise)
        x = 0.86 * rise
      }
      if (fx === 'last') {
        rad *= 0.09 + rise * 0.86
        x = -1.05
        y = 1.86 + u * rise * 3
      }
      if (fx === 'free') {
        y = 4 * u
        rad *= u
      }
      if (fx === 'return' || fx === 'wake') {
        rad *= 1 - u
        y = 3 * u
      }
      m.position.set(x + rad * sin(a), y, rad * cos(a))
      m.rotation.z = a
      m.scale.y = (dark ? 0.091 : 0.042) * sin(PI * u)
      m.visible = fx !== 'absorb' || rise < 1
    })
  }
  return {
    root,
    frame,
    dispose() {
      if (v) (r ? releaseActor : disposeFoe)(v)
      disposeHero({ root })
    },
  }
}
