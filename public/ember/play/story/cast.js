import { T, group, ball, cone, rod, mesh, lock, shadow, glow, ramp, disposeHero } from '../../kit.js'
const { sin, cos, PI } = Math,
  tau = 2 * PI
const brass = 0xe49735,
  silk = 0xffca45,
  milk = 0xfff1ce,
  red = 0xc32c38,
  night = 0x17203f,
  indigo = 0x344769
export const ring = (p, c, y, r, d) => {
  const m = mesh(p, new T.TorusGeometry(r, d, 6, 56), c, 0, y, 0)
  m.rotation.x = PI / 2
  return m
}
export const jewel = (p, c, x, y, z, w, h = w) => {
  const m = mesh(p, new T.OctahedronGeometry(), c, x, y, z)
  m.scale.set(w, h, w)
  return m
}
export const light = (color) => new T.MeshBasicMaterial({ color })
const sides = [-1, 1]
export function dengli(parent) {
  const root = group(parent),
    body = group(root),
    face = group(body),
    fire = group(body, 0, 0.35),
    eyes = [],
    wings = [],
    tails = []
  ball(body, silk, 0, 0, 0, 0.4, 0.386, 0.36)
  ball(face, milk, 0, -0.026, 0.132, 0.356, 0.322, 0.28)
  for (let j = 0; j < 8; j++) {
    const a = ((j + 0.5) * tau) / 8
    if (cos(a) > 0.8) continue
    const path = new T.CatmullRomCurve3(
      [-1, -0.5, 0, 0.5, 1].map(
        (v) =>
          new T.Vector3(
            0.407 * sin(a) * Math.sqrt(1 - 0.61 * v * v),
            v * 0.309,
            0.369 * cos(a) * Math.sqrt(1 - 0.61 * v * v),
          ),
      ),
    )
    mesh(body, new T.TubeGeometry(path, 12, 0.015, 5), brass)
  }
  for (const s of sides) {
    ring(body, brass, s * 0.299, 0.25, 0.032)
    const eye = group(face, s * 0.125, 0.002, 0.392)
    eyes.push(eye)
    ball(eye, 0x42243a, 0, 0, 0, 0.036, 0.067, 0.021)
    ball(eye, glow, -0.009, 0.027, 0.018, 0.012)
    ball(face, 0xff8767, s * 0.198, -0.062, 0.36, 0.051, 0.023, 0.017)
    const wing = group(body, s * 0.33, 0, -0.06)
    wings.push(wing)
    for (let i = 0; i < 3; i++) {
      const feather = group(wing)
      feather.rotation.z = s * (0.85 - i * 0.57)
      ball(feather, i === 1 ? milk : glow, s * (0.228 - i * 0.04), 0, 0, 0.256 - i * 0.051, 0.068, 0.04)
    }
    const tail = group(body, s * 0.103, -0.31)
    tails.push(tail)
    rod(tail, red, [0, 0, 0], [0, -0.23, 0], 0.012)
    ball(tail, brass, 0, -0.23, 0, 0.047)
    cone(tail, red, 0, -0.321, 0, 0.024, 0.055, 0.15)
  }
  ball(face, night, 0, -0.061, 0.406, 0.033, 0.014, 0.011)
  cone(body, brass, 0, 0.333, 0, 0.115, 0.267, 0.093)
  ring(body, red, 0.356, 0.16, 0.019)
  jewel(face, red, 0, 0.23, 0.335, 0.041, 0.066)
  lock(fire, 0xff791b, [-0.04, 0, 0], [0.115, 0.16, 0], [0.018, 0.401, 0], 0.129)
  lock(fire, glow, [0, 0, 0.08], [0.011, 0.08, 0.12], [0.038, 0.251, 0.1], 0.073)
  const aura = new T.PointLight(0xff9b25, 1.7, 3)
  body.add(aura)
  const shade = shadow(root, 0, 0, 0.35)
  function pose(t, action = 'idle', age = t) {
    const w = ramp(age, 0, 0.52),
      v = (a) => (action === a ? w : 0),
      fear = v('fear'),
      joy = v('joy'),
      sad = v('sad'),
      guide = v('guide'),
      sac = v('sacrifice'),
      talk = v('talk'),
      wave = sin(t * 3),
      beat = sin(age * 8)
    body.position.set(
      0.069 * sin(t * 2) + guide * 0.28 + fear * 0.022 * sin(t * 33),
      1.68 + 0.083 * wave + joy * 0.18 * beat + talk * 0.041 * beat - sad * 0.33 + sac * 0.64,
      0,
    )
    body.rotation.set(
      0.044 * wave + 0.37 * sad - 0.18 * fear + 0.083 * beat * talk,
      0.18 + guide * 0.74 + 0.12 * sin(t * 1.7) + tau * joy * ramp(age, 0.6, 1.37),
      0.107 * sin(t * 2.4) - 0.22 * guide,
    )
    body.scale.setScalar(1 - 0.999 * ramp(age, 1.3, 2.65) * sac)
    fire.scale.set(1, 1 + 0.11 * sin(t * 12) + joy * 0.38 - sad * 0.42, 1)
    fire.rotation.z = 0.15 * wave
    aura.intensity = 1.7 + 0.22 * wave + 4 * sac
    eyes.forEach((o, i) => {
      const s = sides[i]
      o.scale.y = 1 - 0.93 * Math.pow(Math.max(0, cos(2.14 * t)), 90) - sad * 0.29
      o.scale.y = Math.max(0.064, o.scale.y)
      o.rotation.z = -s * 0.31 * sad
      wings[i].rotation.set(
        0,
        s * (0.45 + 0.55 * sin(t * 12) + fear * 0.23 * sin(t * 26)),
        s * (0.16 * sin(t * 12 - 0.55) - sad * 0.72 + joy * 0.38),
      )
      tails[i].rotation.z =
        s * (0.21 + 0.11 * sin(3 * t - 0.6)) + 0.25 * sin(2 * t - 0.45) + guide * 0.36
    })
    if (shade) shade.visible = sac < 0.7
  }
  pose(0)
  return { root, body, pose, dispose: () => disposeHero({ root }) }
}
export function nameless(parent) {
  const root = group(parent),
    waist = group(root, 0, 0.76),
    chest = group(waist),
    head = group(chest, 0, 0.953),
    arms = [],
    cape = [],
    wind = [],
    blue = light(0x74fff7)
  shadow(root, 0, 0, 0.62)
  for (const s of sides) {
    const leg = group(root, s * 0.195, 0, s * 0.073)
    leg.rotation.y = s * 0.24
    ball(leg, night, 0, 0.54, 0, 0.159, 0.336, 0.177)
    cone(leg, indigo, 0, 0.282, 0, 0.125, 0.092, 0.31)
    ring(leg, brass, 0.367, 0.121, 0.017)
    ball(leg, night, 0, 0.106, 0.059, 0.142, 0.103, 0.217)
    ball(leg, 0x6a3941, 0, 0.051, 0.064, 0.147, 0.05, 0.222)
  }
  cone(chest, night, 0, 0.341, 0, 0.342, 0.238, 0.694)
  cone(waist, indigo, 0, 0.002, 0, 0.26, 0.434, 0.413, 10)
  cone(waist, brass, 0, -0.181, 0, 0.428, 0.439, 0.03, 10)
  cone(chest, 0x703044, 0, 0.173, 0, 0.308, 0.302, 0.137)
  jewel(chest, brass, 0, 0.17, 0.318, 0.088)
  jewel(chest, blue, 0, 0.17, 0.377, 0.043)
  for (const s of sides) {
    rod(chest, brass, [s * 0.226, 0.671, 0.177], [0, 0.274, 0.305], 0.024)
    const shoulder = group(chest, s * 0.335, 0.572),
      elbow = group(shoulder, 0, -0.349)
    arms.push({ shoulder, elbow })
    cone(shoulder, indigo, 0, -0.17, 0, 0.13, 0.172, 0.34)
    ball(shoulder, night, 0, 0, 0, 0.18, 0.14, 0.195)
    ring(shoulder, brass, -0.038, 0.177, 0.017)
    cone(elbow, 0x66384a, 0, -0.115, 0, 0.123, 0.083, 0.271)
    ring(elbow, brass, -0.212, 0.092, 0.02)
    ball(elbow, night, 0, -0.316, 0, 0.096, 0.128, 0.093)
    ball(elbow, night, -s * 0.077, -0.287, 0.064, 0.051, 0.076, 0.045)
  }
  for (let j = -3; j <= 3; j++) {
    const fold = group(chest, j * 0.089, 0.581, -0.191)
    cape.push(fold)
    cone(fold, j % 2 ? night : indigo, 0, -0.59, 0, 0.108, 0.191, 1.18, 7)
    cone(fold, brass, 0, -1.164, 0, 0.193, 0.196, 0.029, 7)
  }
  const blade = group(waist, 0.413, 0.099, 0.177)
  blade.rotation.set(0.97, 0, -0.34)
  rod(blade, night, [0, -1.106, 0], [0, 0.39, 0], 0.052, 0.036)
  for (const y of [-1.087, 0, 0.363])
    cone(blade, brass, 0, y, 0, y === 0 ? 0.123 : 0.056, y === 0 ? 0.123 : 0.056, 0.046)
  for (let i = 1; i < 7; i++) ring(blade, red, i * 0.05, 0.042, 0.009)
  ball(head, night, 0, 0, 0, 0.434, 0.451, 0.403)
  ball(head, milk, 0, -0.016, 0.169, 0.386, 0.392, 0.315)
  for (const s of sides) {
    const ear = cone(head, milk, s * 0.278, 0.256, 0.23, 0.009, 0.138, 0.399, 5)
    ear.rotation.z = -s * 0.35
    const socket = ball(head, night, s * 0.161, -0.025, 0.451, 0.122, 0.055, 0.03)
    socket.rotation.set(0, s * 0.36, s * 0.285)
    ball(head, blue, s * 0.157, -0.026, 0.477, 0.065, 0.019, 0.014).rotation.copy(socket.rotation)
    for (let i = 0; i < 2; i++)
      rod(
        head,
        red,
        [s * (0.208 + i * 0.068), -0.107, 0.426 - i * 0.042],
        [s * (0.138 + i * 0.053), -0.228, 0.391 - i * 0.024],
        0.023,
        0.004,
      )
    lock(
      head,
      indigo,
      [s * 0.356, 0.175, 0.205],
      [s * 0.407, -0.088, 0.218],
      [s * 0.316, -0.445, 0.28],
      0.086,
    )
  }
  jewel(head, red, 0, 0.143, 0.457, 0.054, 0.104)
  jewel(head, night, 0, -0.15, 0.459, 0.038, 0.023)
  const hat = group(head, 0, 0.252, -0.036)
  hat.rotation.x = -0.125
  cone(hat, 0x884332, 0, 0.151, 0, 0.104, 0.781, 0.319, 32)
  for (let i = 0; i <= 6; i++)
    ring(hat, i === 0 ? brass : 0xb66938, i * 0.047 - 0.008, 0.774 - 0.099 * i, i === 0 ? 0.026 : 0.009)
  for (let i = 0; i < 16; i++)
    rod(
      hat,
      0xd48847,
      [0, 0.347, 0],
      [0.777 * sin((i * PI) / 8), -0.01, 0.777 * cos((i * PI) / 8)],
      0.009,
    )
  jewel(hat, brass, 0, 0.339, 0, 0.086)
  for (let i = 0; i < 3; i++)
    ball(chest, i === 1 ? 0xf44032 : red, 0, 0.645 - i * 0.06, 0.062, 0.427, 0.114, 0.415).rotation.z =
      (i - 1) * 0.156
  let end = group(chest, 0.27, 0.626, -0.27)
  for (let i = 0; i < 8; i++) {
    wind.push(end)
    ball(end, i === 6 ? brass : red, 0.099, 0, 0, 0.131, 0.091 - i * 0.005, 0.037)
    end = group(end, 0.188)
  }
  function pose(t, action = 'idle', age = t) {
    const w = ramp(age, 0, 0.68),
      v = (a) => (action === a ? w : 0),
      bow = v('bow') * (1 - 0.86 * ramp(age, 1.52, 2.53)),
      warn = v('warn'),
      reach = v('reach'),
      reveal = v('reveal'),
      leave = v('leave'),
      wave = sin(t * 2.35)
    waist.position.y = 0.754 + 0.012 * wave - 0.046 * bow
    chest.rotation.set(
      0.025 + 0.019 * wave + 0.441 * bow - 0.069 * warn,
      0.1 * sin(t * 0.93) - reach * 0.22,
      0.026 * sin(t * 1.65),
    )
    head.rotation.set(
      0.045 + 0.28 * bow - 0.16 * reveal + 0.042 * sin(t * 1.88),
      -0.31 + warn * 0.54 - reach * 0.33 + 0.077 * wave,
      0.05 * sin(t * 1.51),
    )
    hat.rotation.x = -0.125 - 0.36 * reveal + 0.036 * bow
    arms.forEach(({ shoulder, elbow }, i) => {
      const s = sides[i],
        up = i ? reveal : reach + 0.75 * warn
      shoulder.rotation.set(
        -0.084 - 0.035 * wave - up * (i ? 1.43 : 1.12) - 0.43 * bow,
        -s * (bow * 0.66 + up * 0.31),
        s * (0.193 + 0.052 * wave + 0.188 * up),
      )
      elbow.rotation.x = -0.24 - 0.88 * bow - up * (i ? 1.36 : 0.32) - 0.07 * sin(t * 2 - 0.48)
    })
    cape.forEach((o, i) =>
      o.rotation.set(0.233 + 0.079 * sin(t * 2 + i * 0.64) - 0.36 * bow, 0, (i - 3) * 0.118),
    )
    wind.forEach((o, i) =>
      o.rotation.set(
        0,
        i ? 0.034 * sin(3 * t - i * 0.5) : 0.51,
        i ? 0.124 * sin(4 * t - i * 0.66) : 0.173 + 0.19 * wave,
      ),
    )
    waist.rotation.y = leave * 0.87
    root.scale.setScalar(1 - 0.999 * v('vanish') * ramp(age, 0.63, 1.94))
  }
  pose(0)
  return { root, head, pose, dispose: () => disposeHero({ root }) }
}
