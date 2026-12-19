// 夕楓城角色。取樣時間用秒，位移永遠由 EmberSim 擁有。
import {
  T,
  V,
  group,
  box,
  ball,
  rod,
  cone,
  mesh,
  shadow,
  lock,
  glow,
  rockGeo,
  sphere,
  keys,
  ramp,
  smooth,
  batch,
} from '../kit.js'
const { sin, cos, PI, abs, min, max, hypot, atan2 } = Math
const ink = 0x211937,
  iron = 0x394568,
  red = 0xb82631,
  brass = 0xffbb48,
  bone = 0xffedbd,
  white = 0xfff4df
const sides = [-1, 1],
  up = new V(0, 1, 0)
const light = (c) => new T.MeshBasicMaterial({ color: c })
const fire = light(0xff5b17),
  shine = light(0xffe38e)
function hoop(p, c, r, y, w = 0.024) {
  const o = mesh(p, new T.TorusGeometry(r, w, 5, 48), c, 0, y, 0)
  o.rotation.x = PI / 2
  o.castShadow = false
  return o
}
function petal(p, c, x, y, z, r) {
  const o = ball(p, c, x, y, z, r, 0.29 * r, 0.54 * r, rockGeo)
  o.castShadow = false
  return o
}
function weapon(hand, saint) {
  const edge = group(hand)
  cone(edge, ink, 0, 0, 0, 0.049, 0.049, 0.71)
  for (let i = -3; i <= 3; i++) cone(edge, brass, 0, i * 0.096, 0, 0.055, 0.055, 0.022)
  cone(edge, brass, 0, 0.31, 0, 0.177, 0.177, 0.067, 8)
  if (saint) {
    // The blade spine curves gently toward the cutting tip.
    for (let i = 0; i < 8; i++) {
      const y = 0.45 + i * 0.24,
        x = i * i * 0.0028
      const slab = box(edge, white, x, y, 0, 0.163 - i * 0.009, 0.257, 0.052)
      slab.rotation.z = -0.023 * i
      box(edge, iron, x - 0.034, y, 0.026, 0.063, 0.25, 0.02).rotation.z = slab.rotation.z
    }
    cone(edge, glow, 0.181, 2.365, 0, 0, 0.077, 0.27, 4).rotation.z = -0.19
  } else {
    cone(edge, 0x563241, 0, 0.93, 0, 0.057, 0.057, 1.48)
    cone(edge, brass, 0, 1.56, 0, 0.104, 0.084, 0.23)
    for (let s of sides) {
      lock(edge, iron, [0, 1.65, 0], [s * 0.36, 1.74, 0], [s * 0.4, 2.22, 0], 0.156)
      lock(edge, brass, [0, 1.71, 0.09], [s * 0.29, 1.78, 0.09], [s * 0.4, 2.22, 0.02], 0.074)
    }
    cone(edge, white, 0, 1.99, 0, 0, 0.126, 0.82, 4)
  }
  batch(edge)
  return edge
}
function saint(model) {
  const waist = group(model),
    chest = group(waist),
    mask = group(chest, 0, 1.04, 0.03)
  const boots = [],
    arms = [],
    streamers = []
  cone(chest, ink, 0, 0.366, 0, 0.466, 0.318, 0.735)
  for (let i = 0; i < 4; i++) {
    cone(
      chest,
      i % 2 ? red : 0x842038,
      0,
      0.17 + i * 0.132,
      0,
      0.39 + i * 0.021,
      0.409 + i * 0.021,
      0.115,
      10,
    )
    cone(chest, brass, 0, 0.125 + i * 0.132, 0, 0.41 + i * 0.021, 0.415 + i * 0.021, 0.021, 10)
  }
  cone(chest, ink, 0, 0.05, 0, 0.448, 0.468, 0.164)
  box(chest, brass, 0, 0.08, 0.46, 0.175, 0.175, 0.046, 0.02).rotation.z = 0.785
  ball(chest, red, 0, 0.752, 0, 0.53, 0.146, 0.48)
  // Lacquered kabuto, ivory mane, crescent crest and dark half-mask.
  ball(mask, ink, 0, 0.017, 0, 0.463, 0.44, 0.44)
  ball(mask, red, 0, -0.067, 0.196, 0.376, 0.33, 0.306)
  ball(mask, ink, 0, -0.154, 0.367, 0.32, 0.2, 0.156)
  cone(mask, iron, 0, 0.284, 0, 0.267, 0.615, 0.37, 12)
  cone(mask, brass, 0, 0.112, 0, 0.602, 0.635, 0.042, 12)
  box(mask, brass, 0, 0.29, 0.509, 0.193, 0.193, 0.073, 0.015).rotation.z = 0.785
  ball(mask, fire, 0, 0.287, 0.559, 0.063)
  for (let i = -2; i <= 2; i++)
    lock(mask, white, [i * 0.134, 0.124, -0.28], [i * 0.27, -0.065, -0.64], [i * 0.33, -0.86, -0.66], 0.165)
  for (const s of sides) {
    lock(mask, brass, [s * 0.074, 0.263, 0.45], [s * 0.446, 0.274, 0.464], [s * 0.643, 0.858, 0.268], 0.092)
    lock(mask, white, [s * 0.356, 0.058, 0.064], [s * 0.546, -0.186, 0.187], [s * 0.414, -0.65, 0.31], 0.137)
    ball(mask, glow, s * 0.166, 0, 0.461, 0.112, 0.035, 0.025).rotation.z = s * 0.31
    cone(mask, bone, s * 0.2, -0.152, 0.488, 0.006, 0.047, 0.163).rotation.z = -s * 0.24
    for (let i = 0; i < 3; i++) {
      const a = group(chest, s * (0.48 + 0.049 * i), 0.68 - i * 0.129, 0)
      a.rotation.z = s * 0.25
      box(a, ink, 0, 0, 0, 0.378, 0.155, 0.64, 0.042)
      box(a, brass, 0, -0.057, 0, 0.391, 0.041, 0.65, 0.009)
      for (let j of sides) ball(a, red, j * 0.082, 0.012, 0.324, 0.035)
    }
    const boot = group(model)
    box(boot, ink, 0, 0.119, 0.041, 0.32, 0.236, 0.467, 0.078)
    box(boot, brass, 0, 0.058, 0.05, 0.331, 0.051, 0.468, 0.016)
    const thigh = group(model),
      shin = group(model)
    ball(thigh, ink, 0, -0.236, 0, 0.198, 0.339, 0.196)
    cone(shin, iron, 0, -0.234, 0, 0.167, 0.113, 0.47)
    for (let i of [0, 1])
      cone(shin, brass, 0, -0.12 - i * 0.224, 0, 0.17 - i * 0.024, 0.17 - i * 0.024, 0.044)
    const flap = group(waist, s * 0.253, 0, 0)
    for (let i = 0; i < 4; i++) {
      box(flap, i % 2 ? 0x702437 : red, 0, -0.122 - i * 0.119, 0, 0.422, 0.162, 0.734, 0.034)
      box(flap, brass, 0, -0.179 - i * 0.119, 0, 0.425, 0.024, 0.74)
    }
    boots.push({ s, boot, thigh, shin, flap })
    const arm = group(chest, s * 0.44, 0.54, 0),
      elbow = group(arm, 0, -0.435, 0),
      hand = group(elbow, 0, -0.4, 0)
    ball(arm, red, 0, -0.201, 0, 0.205, 0.305, 0.202)
    cone(elbow, iron, 0, -0.207, 0, 0.172, 0.12, 0.411)
    cone(elbow, brass, 0, -0.298, 0, 0.154, 0.158, 0.056)
    ball(hand, ink, 0, 0, 0, 0.149)
    arms.push({ s, arm, elbow, hand })
    const links = []
    let tip = group(chest, s * 0.197, 0.74, -0.355)
    for (let i = 0; i < 7; i++) {
      tip = group(tip, 0, 0, i ? -0.174 : 0)
      box(tip, i === 5 ? brass : red, 0, 0, -0.09, 0.16, 0.047, 0.192)
      links.push(tip)
    }
    streamers.push({ s, links })
  }
  batch(mask)
  return { waist, chest, mask, boots, arms, streamers, blade: weapon(arms[0].hand, true) }
}
function demon(model, type) {
  const imp = type === 'imp',
    lamp = type === 'lamp',
    guard = type === 'guard'
  const body = group(model),
    face = group(body),
    jaw = group(body, 0, -0.19, 0.403)
  const hooves = []
  const shell = guard ? 0x7e3540 : lamp ? 0xeb6622 : imp ? 0xf47424 : 0x78233e
  const horns = [],
    arms = [],
    eyes = []
  ball(face, shell, 0, 0, 0, 0.522, lamp ? 0.594 : 0.51, 0.485)
  ball(face, ink, 0, 0.012, 0.253, 0.454, 0.351, 0.279)
  ball(face, guard ? 0x6e2842 : red, 0, -0.336, 0, 0.498, 0.122, 0.43)
  ball(face, brass, 0, -0.39, 0.39, 0.086)
  ball(jaw, shell, 0, -0.069, 0.04, 0.197, 0.085, 0.097)
  for (const s of sides) {
    const horn = group(body, s * 0.277, 0.276, 0.05)
    horns.push({ horn, s })
    if (guard) {
      // 橫向角盔與向上彎的象牙，從高處仍能看見前伸的豬鼻。
      lock(horn, bone, [0, 0, 0], [s * 0.78, 0.05, 0], [s * 0.66, 0.44, 0.17], 0.154)
      lock(face, shell, [s*.36,.19,.06], [s*.67,.17,-.04], [s*.71,-.117,.036], .123)
      lock(jaw,bone,[s*.165,-.06,.137],[s*.417,-.082,.32],[s*.318,.225,.336],.095)
      ball(jaw,ink,s*.086,.017,.339,.039,.057,.023)
      box(face,brass,s*.162,.157,.481,.293,.062,.079,.02).rotation.z=s*.3
      box(face, iron, s * 0.374, 0.126, 0.273, 0.202, 0.414, 0.25, 0.04).rotation.z = s * 0.33
    } else if (imp) {
      cone(horn, bone, 0, 0.129, 0, 0, 0.121, 0.388, 7).rotation.z = -s * 0.45
      lock(face, shell, [s * 0.33, 0.127, 0], [s * 0.621, 0.311, 0], [s * 0.71, 0.124, -0.215], 0.134)
    } else if (lamp) {
      lock(horn, brass, [0, 0, 0], [s * 0.26, 0.231, 0], [s * 0.16, 0.381, 0], 0.071)
    } else {
      lock(horn, bone, [0, 0, 0], [s * 0.303, 0.42, -0.125], [s * 0.121, 0.54, 0.49], 0.129)
      cone(horn, brass, 0, 0.056, 0, 0.136, 0.152, 0.096)
    }
    const eye = group(body, s * 0.161, 0.044, 0.507)
    eye.rotation.z = s * (imp ? 0.16 : 0.38)
    ball(eye, lamp ? glow : shine, 0, 0, 0, imp ? 0.075 : 0.094, imp ? 0.109 : 0.051, 0.028)
    eyes.push(eye)
    cone(jaw, white, s * 0.109, -0.015, 0.096, 0.004, 0.042, 0.12)
    const arm = group(body, s * 0.474, -0.047, 0.104),
      hand = group(arm, 0, -0.198, 0.136)
    ball(hand, guard ? iron : shell, 0, 0, 0, 0.148, 0.156, 0.169)
    for (let j of sides) cone(hand, bone, j * 0.052, -0.029, 0.153, 0, 0.052, 0.135).rotation.x = 1.79
    if (guard) {
      box(arm, brass, 0, 0.014, 0, 0.33, 0.105, 0.39, 0.045)
      box(arm, iron, 0, 0.081, 0, 0.3, 0.121, 0.359, 0.036)
    }
    arms.push({ s, arm, hand })
  }
  if (lamp) {
    for (let i = 0; i < 8; i++) {
      const a = (i * PI) / 4
      rod(face, brass, [0.493 * sin(a), -0.32, 0.444 * cos(a)], [0.49 * sin(a), 0.35, 0.444 * cos(a)], 0.023)
    }
    cone(face, ink, 0, 0.468, 0, 0.198, 0.544, 0.242, 8)
    hoop(face, brass, 0.535, 0.364)
    for (let i = -1; i <= 1; i++) rod(face, red, [i * 0.067, -0.414, 0], [i * 0.115, -0.81, 0], 0.044, 0.02)
  } else if (guard) {
    ball(jaw,0xcb6450,0,0,.18,.23,.145,.174)
    ball(face, shell, 0,-.06,-.255,.57,.474,.623)
    for (const side of sides) for (const fore of sides) {
      const hoof = group(model, side * .303, .36, fore * .28 - .14)
      ball(hoof, shell, 0, -.06, 0, .158, .226, .173)
      box(hoof, iron, 0, -.244, .022, .235, .221, .284, .045)
      box(hoof, brass, 0, -.185, .022, .25, .059, .287)
      batch(hoof)
      hooves.push({hoof, fore, side})
    }
    cone(face, iron, 0, 0.371, 0, 0.22, 0.577, 0.267, 8)
    hoop(face, brass, 0.568, 0.241)
    lock(face, red, [0, 0.49, 0], [0, 0.915, -0.04], [0, 0.466, -0.646], 0.136)
  } else {
    for (let i = -1; i <= 1; i++)
      lock(
        face,
        imp ? bone : red,
        [i * 0.108, 0.394, 0],
        [i * 0.156, 0.542, -0.066],
        [i * 0.163, 0.681, -0.23],
        0.077,
      )
  }
  batch(face)
  const flame = group(body, 0, 0.626, 0),
    orb = group(body, 0, -0.135, 0.619)
  if (lamp) {
    lock(flame, fire, [0, 0, 0], [0.112, 0.26, 0], [-0.017, 0.544, 0], 0.178)
    ball(flame, glow, 0, 0.131, 0.122, 0.095, 0.187, 0.092)
    ball(orb, fire, 0, 0, 0, 0.204)
    ball(orb, glow, 0, 0, 0.122, 0.135)
  }
  const stars = group(model)
  for (let i = 0; i < 3; i++) {
    const a = (i * PI * 2) / 3
    mesh(stars, new T.OctahedronGeometry(0.108), shine, 0.414 * cos(a), 0, 0.414 * sin(a))
  }
  return {
    body,
    horns,
    hooves,
    arms,
    eyes,
    jaw,
    flame,
    orb,
    stars,
    blade: guard ? weapon(arms[0].hand, false) : null,
  }
}
export function makeFoe(scene, e, def) {
  const root = group(scene),
    model = group(root),
    boss = e.type === 'saint'
  const size = { charger: 1, imp: 0.68, lamp: 0.88, guard: 1.43, saint: 1 }[e.type]
  model.scale.setScalar(size)
  shadow(root, 0, 0, def.r * 1.19, def.r * 0.86)
  const rig = boss ? saint(model) : demon(model, e.type)
  const sigil = group(root, 0, 0.037, 0)
  hoop(sigil, shine, def.r * 1.32, 0)
  for (let i = 0; i < 10; i++) {
    const a = (i * PI) / 5
    petal(sigil, i % 2 ? fire : shine, 0.75 * cos(a), 0, 0.75 * sin(a), 0.105).rotation.y = -a
  }
  const aura = group(root)
  if (boss) for (let i = 0; i < 15; i++) petal(aura, i % 2 ? fire : shine, 0, 0, 0, 0.134)
  return {
    ...rig,
    root,
    model,
    boss,
    sigil,
    aura,
    size,
    def,
    type: e.type,
    x: e.x,
    z: e.z,
    yaw: e.yaw,
    step: 0,
    gait: 0,
    react: 0,
    pose: {},
    state: '',
    last: e,
  }
}
export function disposeFoe(v) {
  v.root.removeFromParent()
  v.root.traverse((o) => {
    if (o.geometry && o.geometry !== sphere && o.geometry !== rockGeo) o.geometry.dispose()
  })
}
function follow(v, key, target, dt, speed = 17) {
  const a = v.pose[key] ?? target
  return (v.pose[key] = T.MathUtils.damp(a, target, speed, dt))
}
function wrap(a) {
  return atan2(sin(a), cos(a))
}
function aimBlade(v, yaw, elevation) {
  const b = v.blade
  b.parent.updateWorldMatrix(true, false)
  const aim = new V(sin(yaw) * cos(elevation), sin(elevation), cos(yaw) * cos(elevation))
  aim.applyAxisAngle(up, v.yaw).applyQuaternion(b.parent.getWorldQuaternion(new T.Quaternion()).invert())
  b.quaternion.setFromUnitVectors(up, aim)
}
export function drawFoe(v, e, dt, t, age = 0) {
  const et = e.t + age,
    st = e.state,
    fan = st === 'fan',
    u = min(1, et / (e.dur || 1))
  const x = v.x,
    z = v.z
  v.x = T.MathUtils.damp(x, e.x, 42, dt)
  v.z = T.MathUtils.damp(z, e.z, 42, dt)
  const travel = hypot(v.x - x, v.z - z)
  v.gait = T.MathUtils.damp(v.gait, min(1, travel / max(0.001, dt * 2.2)), 14, dt)
  v.step += (travel * PI) / 1.27
  // Blend only the visual joints across interruptions. Never damp the server clock.
  const changed = st !== v.state || e.t < v.last.t - 0.05 || e.dur !== v.last.dur
  if (changed && v.state) {
    const joints = v.boss
      ? [v.chest, v.mask, ...v.arms.flatMap((a) => [a.arm, a.elbow]), v.blade]
      : [v.body, ...v.arms.map((a) => a.arm), v.blade].filter(Boolean)
    v.transition = joints.map((j) => [j, j.quaternion.clone()])
    v.mix = 0
  }
  const turn = fan && e.dur <= 0.66
  if (turn && changed) v.turnStart = v.yaw
  if (turn && v.turnStart != null) {
    const diff = wrap(e.yaw - v.turnStart)
    v.yaw = v.turnStart + (abs(diff) > 3 ? abs(diff) : diff) * ramp(u, 0, 0.62)
  } else v.yaw += wrap(e.yaw - v.yaw) * (1 - Math.exp(-25 * dt))
  v.state = st
  v.last = e
  const dead = st === 'dead' ? ramp(et, 0, v.boss ? 1.24 : 0.58) : 0
  const spawn = st === 'spawn' ? ramp(et, 0, 0.9) : 1
  const appear = st === 'spawn' ? ramp(et, 0.06, 0.52) : 1
  v.root.position.set(v.x, 0, v.z)
  v.root.rotation.y = v.yaw
  v.model.scale.setScalar(v.size * max(0.001, appear * (1 - ramp(dead, 0.65, 1))))
  v.model.position.y = (1 - spawn) * 1.53
  v.sigil.visible = spawn < 1 || dead > 0
  v.sigil.rotation.y = t * 3
  v.sigil.scale.setScalar(1.43 * (1 - spawn) + 0.78 * sin(dead * PI))
  v.sigil.children.slice(1).forEach((p, i) => (p.position.y = sin(i + t * 8) * 0.154 + 0.32 + dead * 1.14))
  v.react = max(0, v.react - dt * 3.8)
  const hit = sin(v.react * PI),
    idle = t * 3.4 + e.id
  const wind = fan ? ramp(u, 0, 0.59) : 0
  const cut = fan ? ramp(u, 0.72, 1) : 0
  if (fan) v.after = 0
  if (!fan) v.after = max(0, (v.after || 0) - dt)
  const finish = v.after ? sin(min(1, v.after / 0.35) * PI * 0.5) : 0
  const swing = follow(v, 'swing', wind * (1 - cut) - finish * 0.88, dt, fan && u > 0.69 ? 45 : 16)
  const dash = st === 'dash',
    rush = follow(v, 'rush', e.go ? 1 : 0, dt, 26)
  const draw = follow(v, 'draw', dash && !e.go ? smooth(u) : 0, dt)
  const rain = follow(v, 'rain', st === 'rain' ? 1 : 0, dt, 9),
    roar = follow(v, 'roar', st === 'roar' ? sin(PI * u) : 0, dt)
  const landing = sin(PI * ramp(et, 0.38, 0.87)) * (st === 'spawn' ? 1 : 0)
  if (v.boss) {
    const { waist, chest, mask, boots, arms, streamers } = v
    const run = v.gait * (1 - rush),
      f = v.step
    const lower = 0.24 * landing + 0.18 * draw + 0.24 * rush + 0.123 * abs(swing) + 0.68 * dead
    const y = 1.065 - lower + 0.017 * sin(idle) + 0.055 * run * sin(f * 2)
    waist.position.set(0.042 * run * sin(f), y, 0.128 * follow(v, 'shift', cut, dt, 19))
    chest.rotation.set(
      0.146 * run + 0.46 * rush + 0.32 * draw - 0.42 * roar + 1.17 * dead - 0.16 * hit,
      -0.94 * swing - 0.52 * draw + 0.17 * run * sin(f),
      -0.11 * swing + 0.21 * dead,
      'YXZ',
    )
    mask.rotation.set(
      -0.095 - 0.4 * chest.rotation.x + 0.48 * dead - 0.29 * roar,
      -0.77 * chest.rotation.y,
      0.031 * sin(idle),
    )
    for (let { s, boot, thigh, shin, flap } of boots) {
      const phase = (f / (2 * PI) + (s > 0 ? 0.5 : 0)) % 1,
        lift = phase < 0.5 ? 0 : sin(PI * (phase * 2 - 1)) ** 2
      const footZ =
        (phase < 0.5 ? 0.5 - 2 * phase : smooth(phase * 2 - 1) - 0.5) * 1.27 * run +
        s * (0.122 + 0.239 * abs(swing) + 0.38 * rush + 0.21 * draw) +
        0.32 * dead
      const pivot = turn ? sin(PI * ramp(u, s < 0 ? 0 : 0.27, s < 0 ? 0.35 : 0.64)) : 0
      const h = 0.26 * lift * run + 0.11 * rush * (1 + s) + 0.18 * pivot
      const X = s * (0.239 + 0.081 * abs(swing))
      boot.position.set(X, h, footZ)
      boot.rotation.x = 0.31 * lift * run + 0.23 * pivot
      const dy = y - 0.15 - h,
        dz = footZ - waist.position.z
      const a = atan2(dz, dy),
        b = Math.acos(min(1, hypot(dy, dz) / 1.14))
      thigh.position.set(X, y, waist.position.z)
      thigh.rotation.x = -a - b
      shin.position.set(X, y - 0.57 * cos(a + b), waist.position.z + 0.57 * sin(a + b))
      shin.rotation.x = b - a
      flap.rotation.set(-0.53 * footZ, 0, s * (0.18 + 0.25 * run + 0.19 * abs(swing)))
    }
    for (const { s, arm, elbow } of arms) {
      arm.rotation.set(
        -0.21 + s * 0.61 * run * cos(f) - 0.98 * abs(swing) - 0.69 * roar - 1.67 * rain - 0.53 * rush,
        0,
        s * (0.32 + 0.36 * abs(swing) + 0.93 * roar + 0.67 * rain),
      )
      elbow.rotation.x = -0.71 - 0.68 * max(0, swing) - 0.62 * draw + 0.37 * dead
    }
    for (const { s, links } of streamers)
      links.forEach((p, i) => {
        p.rotation.x = i ? 0.103 * sin(t * 6 - i * 0.72) : -0.68 + 0.65 * run + 0.92 * rush
        p.rotation.y = i ? 0.078 * sin(t * 5 - i * 0.5) : s * 0.64 + 0.43 * swing
      })
    v.aura.visible = !!(rain > 0.02 || roar > 0.02 || e.p2)
    v.aura.children.forEach((o, i) => {
      const a = i * 2.4 + t * 3,
        r = 0.76 + rain * 1.59 + roar * 1.53
      o.position.set(
        r * cos(a),
        0.22 + ((i * 0.37 + t * 0.71) % 1) * (0.61 + rain * 3.2 + roar * 2),
        r * sin(a),
      )
      o.rotation.set(a, a * 2, 0)
    })
  } else {
    const { body, horns, arms, eyes, jaw, flame, orb, stars } = v
    const load = st === 'aim' ? ramp(et, 0, 0.71) : st === 'charge' ? 1 : 0
    const aim = follow(v, 'aim', load, dt, 21),
      charge = follow(v, 'charge', st === 'charge' ? 1 : 0, dt, 28)
    const bite = follow(v, 'bite', st === 'windup' ? ramp(et, 0, 0.32) : st === 'lunge' ? -1 : 0, dt, 31)
    const cast = follow(v, 'cast', st === 'cast' ? ramp(et, 0, 0.78) : 0, dt, 23)
    const dizzy = st === 'dazed' ? 1 - ramp(et, 1.35, 1.6) : 0
    const bounce = sin(idle * (v.type === 'imp' ? 1.87 : 1.22))
    body.position.y =
      0.897 +
      0.073 * bounce -
      0.249 * aim -
      0.25 * dizzy +
      0.21 * hit +
      0.163 * cast +
      0.127 * abs(swing) -
      0.14 * landing -
      0.264 * dead
    body.rotation.set(
      0.57 * aim - 0.45 * bite - 0.58 * hit - 0.34 * cast + 0.28 * dizzy + 0.8 * dead,
      -0.72 * swing,
      0.065 * bounce + 0.304 * dizzy * sin(t * 9) + 0.28 * dead,
    )
    body.scale.set(1 + 0.09 * aim, 1 - 0.116 * aim + 0.057 * cast, 1 + 0.09 * charge)
    if (v.type === 'guard') {
      body.position.y -= .147
      body.scale.x *= 1.13
      body.rotation.z += .066 * v.gait * sin(v.step)
      for (const {hoof,fore,side} of v.hooves) {
        const stride = side * fore * v.gait
        hoof.position.z = fore * .28 - .14 + .19 * stride * sin(v.step * 2)
        hoof.position.y = .36 + .117 * max(0, stride * cos(v.step * 2)) - .28 * dead
      }
    }
    for (const { horn, s } of horns)
      horn.rotation.set(
        0.58 * aim + 0.084 * sin(idle - 0.35) - 0.24 * hit,
        0,
        s * (0.105 * dizzy * sin(t * 12) + 0.038 * bounce),
      )
    for (const { s, arm } of arms)
      arm.rotation.set(
        -0.33 +
          0.52 * s * v.gait * sin(v.step * 2) -
          0.95 * abs(swing) +
          0.92 * charge +
          0.62 * bite -
          0.54 * cast,
        0,
        s * (0.28 + 0.31 * bounce + 0.43 * cast),
      )
    jaw.rotation.x = 0.59 * max(0, bite) + 0.76 * cast
    jaw.position.y = -0.19 - 0.104 * max(0, bite) - 0.08 * cast
    for (const eye of eyes)
      eye.scale.y = dizzy || hit > 0.75 ? 0.16 : 1 - 0.92 * Math.pow(max(0, cos(idle * 0.71)), 98)
    stars.visible = dizzy > 0
    stars.position.y = 1.74
    stars.rotation.y = t * 5
    flame.scale.setScalar(0.79 + 0.073 * sin(t * 13) + 0.54 * cast)
    orb.scale.setScalar(max(0.001, cast))
    orb.visible = st === 'cast'
  }
  if (v.blade) {
    // Continuous blade sweep across the damage direction, then a trailing recovery.
    const yaw = fan
      ? -0.65 - 1.36 * wind + 2.01 * cut
      : follow(v, 'blade', -0.65 + 0.56 * rush - 0.81 * draw + 1.81 * finish, dt, 19)
    if (fan) v.pose.blade = yaw
    const elevation = 0.03 + 0.47 * max(0, swing) + 1.36 * rain + 0.69 * roar - 0.19 * draw + 0.083 * dead
    aimBlade(v, yaw, elevation)
  }
  if (v.transition) {
    v.mix += dt / (st === 'lunge' ? 0.065 : 0.108)
    const w = smooth(v.mix)
    for (const [j, q] of v.transition) j.quaternion.slerp(q, 1 - w)
    if (v.mix >= 1) v.transition = null
  }
}
