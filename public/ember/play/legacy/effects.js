import { T, ramp } from '../../kit.js'
import { ink, timing } from './score.js'
const { sin, cos, PI, max, min } = Math,
  tau = 2 * PI,
  snow = 0xfff7cc,
  gold = 0xffc454
const v = new T.Object3D(),
  up = new T.Vector3(0, 1, 0),
  dir = new T.Vector3(),
  color = new T.Color()
const repeat = (n, f) => {
  for (let i = 0; i < n; i++) f((tau * i) / n, i)
}
// All positions relative to cast origin, +Z forward. No collision or damage here.
export function effect(scene, s, level, event = {}) {
  const root = new T.Group(),
    { hit, release, end } = timing(s)
  root.position.set(event.x || 0, 0.045, event.z || 0)
  root.rotation.y = event.yaw || 0
  scene.add(root)
  const p = ink[s.palette],
    accent = [
      0xffa760, 0xf79946, 0xc687ff, 0x75dcff, 0xff759c, 0xffd97c, 0xff7447, 0x86ffe0, 0x9aef86, 0xffda89,
      0x83fcbf, 0xa995ff,
    ][s.job]
  const bright = level >= 5 ? gold : snow
  const distance = event.range ?? 1.85
  const batches = []
  function pool(geo, opacity, limit = 120) {
    const mat = new T.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      opacity,
    })
    const mesh = new T.InstancedMesh(geo, mat, limit)
    mesh.frustumCulled = false
    mesh.count = 0
    root.add(mesh)
    batches.push([mesh, opacity])
    return (c, x, y, z, w, h, d, yaw = 0, tip = 0, roll = 0) => {
      if (mesh.count >= limit) throw Error(s.name + ' effect budget')
      v.position.set(x, y, z)
      v.scale.set(max(0.0001, w), max(0.0001, h), max(0.0001, d))
      if (yaw === null) v.quaternion.setFromUnitVectors(up, dir.normalize())
      else v.rotation.set(tip, yaw, roll, 'YXZ')
      v.updateMatrix()
      mesh.setMatrixAt(mesh.count, v.matrix)
      mesh.setColorAt(mesh.count++, color.set(c))
    }
  }
  const gem = pool(new T.OctahedronGeometry(), 0.95, 200),
    box = pool(new T.BoxGeometry(), 0.89, 256),
    orb = pool(new T.IcosahedronGeometry(1, 1), 0.34, 48),
    loop = pool(new T.RingGeometry(0.962, 1, 60), 0.86, 28)
  const ring = (c, r, y = 0.03, z = 0, x = 0, angle = -PI / 2) => loop(c, x, y, z, r, r, 1, 0, angle)
  function line(c, x, y, z, X, Y, Z, w = 0.035) {
    dir.set(X - x, Y - y, Z - z)
    box(c, (x + X) / 2, (y + Y) / 2, (z + Z) / 2, w, dir.length(), w, null)
  }
  function arc(c, r, start, length, y, z, slope = 0, width = 0.12) {
    const n = 32
    for (let i = 0; i < n; i++) {
      const u = i / n,
        a = start + length * u,
        b = a + length / n
      line(
        c,
        r * sin(a),
        y + slope * u,
        z + r * cos(a),
        r * sin(b),
        y + slope * (u + 1 / n),
        z + r * cos(b),
        width * (0.12 + sin(PI * u)),
      )
    }
  }
  function draw(t) {
    root.visible = t >= 0 && t < end
    if (!root.visible) return
    for (const [m] of batches) m.count = 0
    const u = ramp(t, 0, hit),
      e = ramp(t, hit - 0.025, hit + 0.22),
      q = ramp(t, release, release + 0.48)
    const a = max(0, t - hit),
      span = end - hit,
      b = a / span,
      phase = a * tau
    const bonus = Math.floor(level / 2)
    const k = level,
      fl = s.lean < 0 ? -1 : 1,
      D = distance
    const parts = (n, fn) => repeat(n + 2 * (k - 1), fn)
    function star(x, y, z, size, c = bright) {
      gem(c, x, y, z, size * 0.22, size, size * 0.22)
      gem(c, x, y, z, size * 0.86, size * 0.17, size * 0.17)
      gem(p, x, y, z, size * 0.24, size * 0.24, size * 0.55)
    }
    function particles(n, z, r, y, height, c, fall = false) {
      parts(n, (w, i) => {
        const l = (a * 1.3 + i * 0.618) % 1,
          d = r * (0.36 + 0.64 * sin(i * 47) ** 2) * e,
          m = 0.085 * sin(l * PI)
        gem(
          i % 3 ? c : bright,
          sin(w) * d,
          y + height * (fall ? 1 - l : l),
          z + cos(w) * d,
          m,
          m * (fall ? 3 : 1.7),
          m * 0.67,
          w,
          fall ? 0.24 : 0,
          0.48 * sin(w),
        )
      })
    }
    // Windup and level evolution. Parallel trails, secondary flare, satellites,
    // then a rotating five-point seal at mastery.
    const charge = sin(u * PI)
    if (charge > 0) ring(p, 1.25 - u * 0.85, 0.06)
    if (k >= 2) arc(accent, 0.78 + 0.52 * e, phase, PI * 1.33, 0.08, 0, 0, 0.044)
    if (k >= 3) particles(6, 0, 1.19, 0.03, 1.18, accent)
    if (k >= 4)
      repeat(4, (w) =>
        star(sin(w + phase) * 0.96, 0.62 + 0.18 * sin(w + phase), cos(w + phase) * 0.96, 0.14, accent),
      )
    if (k === 5) {
      ring(gold, 1.5, 0.022)
      repeat(5, (w) => {
        const A = w + t * 0.9,
          B = A + tau * 0.4
        line(snow, 1.47 * sin(A), 0.06, 1.47 * cos(A), 1.47 * sin(B), 0.06, 1.47 * cos(B), 0.022)
        gem(gold, 1.48 * sin(A), 0.06, 1.48 * cos(A), 0.09, 0.05, 0.21, A)
      })
    }
    if (t >= hit - 0.025)
      for (const layer of s.layers) {
        // Delayed detonations should not appear while the warning is still active.
        if (
          t < release &&
          ((s.id === 10 && layer === 'crater') ||
            (s.id === 74 && layer === 'split') ||
            (s.id === 94 && layer === 'crater') ||
            (s.id === 98 && layer === 'quake') ||
            (s.id === 62 && layer === 'implode') ||
            (s.id === 118 && layer !== 'wheel'))
        )
          continue
        switch (layer) {
          case 'halo':
            ring(p, 1.85 * e)
            ring(snow, 1.73 * e)
            break
          case 'close':
            repeat(9, (w) => {
              const r = (1 - q) * 1.62 * e
              gem(
                bright,
                r * sin(w + phase),
                0.25,
                r * cos(w + phase),
                0.08,
                0.11,
                0.43,
                w + phase + 0.65,
              )
            })
            break
          case 'edge':
          case 'sweep':
          case 'rear':
          case 'riposte':
          case 'slash':
          case 'cross': {
            if (s.id === 4 && layer === 'slash' && a < release - hit) break
            const back = layer === 'rear',
              wide = layer === 'sweep' || layer === 'edge'
            const l = wide ? 4.35 : 2.84,
              tilt = wide ? 0.12 : fl * 0.87
            const start = (back ? PI : 0) - l * 0.5 + fl * (b - 0.33) * 1.7
            arc(p, 1.65 * e, start, l, 0.69 - tilt * 0.5, 0, tilt, 0.19)
            arc(snow, 1.76 * e, start, l, 0.69 - tilt * 0.5, 0, tilt, 0.047)
            if (layer === 'cross') arc(accent, 1.7 * e, start, l, 0.69 + tilt * 0.5, 0, -tilt, 0.12)
            break
          }
          case 'orbit':
          case 'swarm':
          case 'wisps': {
            const wings = layer === 'swarm'
            repeat(wings ? 7 : layer === 'wisps' ? 6 : 3, (w, i) => {
              const A = w + phase * 1.22,
                r = (1.28 + 0.2 * sin(w + t)) * e,
                x = r * sin(A),
                z = r * cos(A),
                y = 0.72 + 0.34 * sin(2 * A)
              if (wings)
                for (const side of [-1, 1])
                  gem(
                    side < 0 ? p : snow,
                    x + 0.075 * side,
                    y,
                    z,
                    0.085,
                    0.21,
                    0.06,
                    A,
                    0,
                    side * (0.68 + 0.46 * sin(24 * t)),
                  )
              else {
                orb(p, x, y, z, 0.18, 0.21, 0.18)
                gem(i % 2 ? bright : p, x, y, z, 0.09, 0.12, 0.24, A + PI / 2)
              }
            })
            break
          }
          case 'line':
          case 'road':
          case 'split':
          case 'return': {
            if (s.id === 2 && layer === 'split' && a < release - hit) break
            const ret = layer === 'return',
              r = layer === 'road' ? 0.65 : layer === 'split' ? 0.26 : 0.07
            for (const d of [-1, 1]) {
              const x = d * r * (ret ? 1 - q : e),
                z = ret ? D * (1 - q) : 0.1
              line(d < 0 ? p : bright, x, 0.06, z, x, 0.06, z + (ret ? 0.64 : (D + 1) * e), 0.045)
              if (layer === 'split') gem(p, x, 0.27, (D + 1) * q, 0.12, 0.25, 0.88, 0, -0.6)
            }
            break
          }
          case 'foam':
            particles(12, 1.2, 1.4, 0.04, 0.51, 0x7cfaff)
            break
          case 'eye':
            ring(p, 0.64 * e, 1.35, 0.9, 0, 0)
            gem(bright, 0, 1.35, 0.9, 0.13, 0.37, 0.11)
            break
          case 'wave':
          case 'rise':
          case 'wipe': {
            const high = layer === 'rise'
            arc(p, (high ? 1.05 : 2.23) * e, -1.72, 3.44, high ? 0.12 + b * 1.9 : 0.29, 0, 0.15, 0.16)
            ring(snow, 2.27 * e, 0.11 + b * 0.25)
            break
          }
          case 'ghost':
            for (const side of [-1, 1]) {
              const x = side * e * (1.12 - q * 0.88)
              orb(p, x, 0.55, 0, 0.25, 0.43, 0.19)
              orb(p, x, 1.1, 0, 0.33, 0.32, 0.31)
              gem(accent, x, 0.56, 0.38, 0.07, 0.07, 0.52, 0.57 * side)
            }
            break
          case 'scars':
          case 'stitch':
          case 'barrage': {
            const n =
              s.id === 5
                ? 1 + bonus
                : layer === 'barrage'
                  ? s.id === 88
                    ? 10
                    : s.id === 68
                      ? 8
                      : 6
                  : layer === 'scars'
                    ? 3
                    : 5
            for (let i = 0; i < n; i++) {
              const d = i % 2 ? 1 : -1,
                x = (i / n - 0.5) * 1.3,
                r =
                  layer === 'barrage'
                    ? max(0, sin(PI * min(1, max(0, (a - i * (s.id === 88 ? 0.1 : 0.085)) / 0.38))))
                    : e
              gem(
                i % 2 ? p : bright,
                x,
                0.72,
                D - 0.24 + 0.12 * sin(i * 3),
                0.079 * r,
                r * 0.86,
                0.05,
                0,
                0.13,
                d * 0.73,
              )
            }
            break
          }
          case 'sparks':
          case 'shards':
          case 'dust':
          case 'coals':
          case 'stars':
          case 'snow':
            particles(
              layer === 'stars' ? 8 : 15,
              layer === 'coals' ? 0 : D,
              1.19,
              0.03,
              layer === 'dust' ? 0.42 : 1.59,
              layer === 'coals' ? 0xff6d18 : p,
            )
            break
          case 'shield':
          case 'mirror':
          case 'heart':
          case 'dome': {
            const heart = layer === 'heart',
              dome = layer === 'dome',
              mirror = layer === 'mirror',
              r = (heart ? 0.37 : dome ? 1.12 : 0.74) * e
            if (heart) {
              for (const d of [-1, 1]) orb(p, d * r * 0.38, 0.91, 0.56, r * 0.59, r * 0.59, 0.12)
              gem(p, 0, 0.74, 0.56, r, r, 0.12)
            } else {
              orb(p, 0, 0.69, dome ? 0 : 0.65, r, r * 1.1, dome ? r : 0.085)
              ring(bright, r, 0.69, dome ? 0 : 0.65, 0, dome ? -PI / 2 : 0)
              if (!dome)
                for (const d of [-1, 1])
                  line(mirror ? accent : snow, d * r * 0.54, 0.68, 0.71, 0, 0.68 + d * r * 0.65, 0.71)
            }
            break
          }
          case 'fracture':
          case 'quake':
          case 'crater': {
            const z = layer === 'crater' ? D : 1
            repeat(8, (w, i) => {
              let x = 0,
                Z = z
              for (let m = 1; m < 5; m++) {
                const d = m * 0.43 * e,
                  A = w + 0.14 * sin(i + m * 4)
                line(
                  m % 2 ? bright : p,
                  x,
                  0.052,
                  Z,
                  d * sin(A),
                  0.052,
                  z + d * cos(A),
                  0.09 - m * 0.014,
                )
                x = d * sin(A)
                Z = z + d * cos(A)
              }
              if (layer !== 'fracture') gem(p, x, 0.12, Z, 0.12, 0.46 * (1 - b), 0.14, w, 0.64)
            })
            break
          }
          case 'comets':
          case 'rain':
          case 'needles':
          case 'fan':
          case 'bolts':
          case 'feathers': {
            const fall = layer === 'rain',
              n =
                { 23: 2 + bonus, 45: 1 + bonus, 49: 2 + bonus, 83: 2 + bonus, 111: 1 + bonus }[s.id] ??
                (fall
                  ? 5 + k - 1
                  : layer === 'bolts' && s.id === 88
                    ? 10
                    : layer === 'comets'
                      ? 8
                      : layer === 'fan'
                        ? 5
                        : 4)
            for (let i = 0; i < n; i++) {
              const A =
                  ((n === 1 ? 0.5 : i / (n - 1)) - 0.5) *
                  (layer === 'comets' ? (tau * (n - 1)) / n : layer === 'bolts' ? 0.41 : 1.55),
                r = (i * 0.37 + a * 1.36) % 1
              const x = sin(A) * (fall ? 1.86 : 3.2 * r),
                z = fall ? D + sin(5 * i) : 3.2 * r * cos(A),
                y = fall ? 3.2 * (1 - r) : 0.68 + 0.23 * sin(i)
              gem(i % 2 ? p : bright, x, y, z, 0.082, 0.081, 0.48, A, fall ? 1.37 : 0)
              if (fall || layer === 'comets') star(x, y, z, 0.17)
            }
            break
          }
          case 'glint':
            star(0.22, 1.25, 0.64, 0.57 * e)
            break
          case 'nail':
          case 'beacon':
          case 'flag':
          case 'bell': {
            const z = layer === 'nail' ? D : 0.87
            if (layer === 'bell') {
              orb(p, 0, 1.7, 0, 0.62, 0.74, 0.62)
              ring(gold, 0.83, 1.21)
              gem(gold, 0, 1.1, 0, 0.17, 0.19, 0.17)
            } else {
              box(bright, 0, e, z, 0.06, e * 2, 0.06)
              if (layer === 'flag')
                for (let j = 0; j < 12; j++)
                  box(
                    j % 5 ? p : snow,
                    0.052 + j * 0.079,
                    1.55 * e,
                    z + 0.12 * sin(j * 0.67 - phase),
                    0.082,
                    e * (j > 8 ? 0.42 : 0.72),
                    0.035,
                  )
              else if (layer === 'beacon') star(0, 1.86 * e, z, 0.46)
              else box(p, 0, 1.42 * e, z, 0.84, 0.38, 0.39, 0, 0, 0.12)
            }
            break
          }
          case 'pull':
          case 'sink':
          case 'implode':
          case 'cyclone': {
            const tornado = layer === 'cyclone',
              z = tornado ? 1.53 : layer === 'pull' ? D : 0
            for (let j = 0; j < 3; j++)
              arc(
                j === 1 ? bright : p,
                tornado ? 0.4 + j * 0.37 : 1.75 - 0.47 * j,
                phase * 1.7 + j * 1.7,
                4.85,
                tornado ? 0.12 + j * 0.47 : 0.04 + j * 0.088,
                z,
                tornado ? 0.95 : 0.25,
                0.09,
              )
            break
          }
          case 'ridge':
          case 'wall':
          case 'pillars':
          case 'fort':
          case 'doors':
          case 'spikes': {
            const flat = layer === 'wall' || layer === 'doors',
              ringed = layer === 'fort' || layer === 'spikes'
            repeat(layer === 'doors' ? 2 : 9, (w, i) => {
              const x = ringed
                ? sin(w) * 1.32
                : layer === 'doors'
                  ? (i ? 1 : -1) * 1.7 * (1 - q)
                  : flat
                    ? (i - 4) * 0.39
                    : 0.29 * sin(i * 7)
              const z = ringed ? cos(w) * 1.32 : flat ? 1.25 : i * 0.38,
                h = (0.68 + 0.47 * sin(i * 7) ** 2) * ramp(a, i * 0.02, i * 0.02 + 0.15)
              if (flat || ringed)
                box(
                  i % 2 ? p : accent,
                  x,
                  h * 0.47,
                  z,
                  layer === 'doors' ? 0.88 : 0.31,
                  h,
                  0.16,
                  ringed ? w : 0,
                )
              else gem(i % 2 ? p : bright, x, 0.14, z, 0.21, h, 0.32, 0, 0.4)
            })
            break
          }
          case 'flame':
          case 'blast':
          case 'burst': {
            const fire = layer === 'flame',
              z = fire ? 1.42 : D
            parts(fire ? 21 : 12, (w, i) => {
              const d = (fire ? 0.55 + 0.7 * sin(14 * i) ** 2 : 1.32) * e,
                y = fire ? 0.31 + 0.31 * sin(phase * 2 + i) : 0.1 + 0.43 * sin(b * PI)
              gem(
                i % 3 ? p : bright,
                d * sin(w),
                y,
                z + d * cos(w),
                0.14,
                fire ? 0.49 + 0.4 * sin(t * 8 + i) ** 2 : 0.32,
                0.14,
                w,
                fire ? 0.24 : 1.04,
              )
            })
            orb(p, 0, 0.39, z, 0.88 * e, 0.73 * e, 0.88 * e)
            break
          }
          case 'pulse':
          case 'beats':
          case 'foot':
          case 'link': {
            for (let i = 0; i < 3; i++) {
              const v = (b * 1.18 + i / 3) % 1
              ring(
                i === 1 ? bright : p,
                0.17 + v * (layer === 'foot' ? 0.91 : 1.94),
                0.06 + v * (layer === 'beats' ? 0.68 : 0.08),
              )
            }
            if (layer === 'link') for (const d of [-1, 1]) line(p, 0, 0.67, 0, d * 1.45, 0.67, 1, 0.069)
            break
          }
          case 'throw':
          case 'comet':
          case 'boomerang':
          case 'wheel':
          case 'twins': {
            const twin = layer === 'twins' || layer === 'boomerang',
              wheel = layer === 'wheel' || layer === 'boomerang'
            for (const d of twin ? [-1, 1] : [0]) {
              const r = wheel ? sin(b * PI) : ramp(a, 0, 0.45),
                x = d * (0.28 + 0.59 * sin(b * PI)),
                y = 0.71 + (wheel ? 0 : 1.13 * sin(r * PI)),
                z = D * r
              if (wheel) {
                ring(p, 0.53, y, z, x)
                repeat(6, (w) =>
                  gem(
                    bright,
                    x + 0.49 * sin(w + t * 12),
                    y,
                    z + 0.49 * cos(w + t * 12),
                    0.068,
                    0.05,
                    0.23,
                    w + t * 12 + 0.6,
                  ),
                )
              } else {
                orb(p, x, y, z, 0.24, 0.24, 0.24)
                gem(bright, x, y, z, 0.11, 0.13, 0.31, 0, t * 6)
              }
            }
            break
          }
          case 'chain':
          case 'thunder':
          case 'chains':
          case 'net': {
            if (layer === 'net') {
              for (let i = -3; i <= 3; i++) {
                line(p, i * 0.39, 0.07, 0, i * 0.39, 0.07, 2.42)
                line(bright, -1.2, 0.07, 1.2 + i * 0.38, 1.2, 0.07, 1.2 + i * 0.38)
              }
            } else
              for (let i = 0; i < 14; i++) {
                const point = (j) =>
                  layer === 'thunder'
                    ? [0.21 * sin(j * 8 + phase), 3.3 - j * 0.23, D]
                    : [(j - 7) * 0.24, 0.62 + 0.19 * sin(j * 8 + phase), D + 0.48 * cos(j * 0.5)]
                line(i % 3 ? p : bright, ...point(i), ...point(i + 1), layer === 'chains' ? 0.095 : 0.06)
              }
            break
          }
          case 'lance':
          case 'jab':
          case 'reflect': {
            const r = (layer === 'jab' ? 1.52 : 3.35) * e
            line(p, 0, 0.72, 0, 0, 0.72, r, 0.12)
            gem(snow, 0, 0.72, r, 0.15, 0.15, 0.64)
            if (layer === 'reflect') line(bright, 0, 0.72, 0.68, 1.41, 0.83, 2.7)
            break
          }
          case 'mist':
          case 'eclipse': {
            if (layer === 'mist')
              repeat(11, (w, i) =>
                orb(p, 1.12 * sin(w + phase), 0.49 + 0.16 * sin(i), D + cos(w + phase), 0.54, 0.4, 0.54),
              )
            else {
              orb(0x170e30, 0, 1.68, D, 0.87, 0.87, 0.87)
              ring(p, 0.94, 1.68, D, 0, -0.39)
              ring(gold, 1.02, 1.68, D, 0, -0.39)
            }
            break
          }
          case 'mines':
          case 'pages':
          case 'frost':
          case 'bloom': {
            repeat(
              s.id === 25 ? 1 + bonus : layer === 'mines' ? 5 : layer === 'pages' ? 4 : 9,
              (w, i) => {
                const A = w + t,
                  d = layer === 'bloom' ? 0.63 : 1.08
                if (layer === 'mines') orb(p, d * sin(A), 0.18, D + d * cos(A), 0.22, 0.22, 0.22)
                else if (layer === 'pages')
                  box(i % 2 ? p : bright, sin(A), 1 + 0.3 * sin(A), cos(A), 0.37, 0.48, 0.02, A, 0.36)
                else
                  gem(
                    i % 3 ? p : bright,
                    d * sin(A) * e,
                    0.27,
                    D + d * cos(A) * e,
                    0.19,
                    layer === 'frost' ? 0.79 : 0.24,
                    0.58,
                    A,
                    layer === 'bloom' ? -1 + e * 0.65 : 0.52,
                  )
              },
            )
            break
          }
          default:
            throw Error('Unknown legacy layer ' + layer)
        }
      }
    for (const [m, opacity] of batches) {
      m.visible = m.count > 0
      m.material.opacity = opacity * (1 - ramp(t, end - 0.44, end))
      m.instanceMatrix.needsUpdate = true
      if (m.instanceColor) m.instanceColor.needsUpdate = true
    }
  }
  return {
    root,
    draw,
    dispose() {
      root.removeFromParent()
      for (const [m] of batches) {
        m.dispose()
        m.material.dispose()
        m.geometry.dispose()
      }
    },
  }
}
