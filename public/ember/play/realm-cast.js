import {
  T,
  ball,
  box,
  cone,
  rod,
  mesh,
  group,
  lock,
  shadow,
  glow,
  gold,
  ivory,
  rockGeo,
  disposeHero,
  ramp,
} from '../kit.js'
import { atlas } from './realms.js'
const { sin, cos, PI, max, min, hypot } = Math
const types = { sprout: 1, tenguGuard: 1, tideGuard: 2 }
atlas.forEach((a, i) => {
  if (a) types[a[0]] = types[a[2]] = i
})
export const hasCast = (type) => Object.hasOwn(types, type)
const dark = 0x191527
function jewel(p, c, x, y, z, h, w) {
  const o = mesh(p, new T.OctahedronGeometry(1), c, x, y, z)
  o.scale.set(w, h, w)
  return o
}
function halo(p, r, c, y, z) {
  return mesh(p, new T.TorusGeometry(r, 0.033, 6, 40), c, 0, y, z)
}
export function actor(scene, e, def = {}) {
  const { type } = e,
    r = types[type],
    [bossId, , , , , ink, col, , , ,] = atlas[r],
    shine = atlas[r][9]
  const boss = type === bossId,
    guard = type.endsWith('Guard'),
    big = boss || guard
  const root = group(scene),
    pivot = group(root),
    chest = group(pivot),
    head = group(chest, 0, 0.59, 0.056)
  const limbs = [],
    wings = [],
    tails = [],
    orbit = [],
    eyes = []
  const light = new T.MeshBasicMaterial({ color: shine })
  const scale = def.scale ?? (boss ? 1.62 : 0.85)
  root.scale.setScalar(scale)
  shadow(root, 0, 0, big ? 0.56 : 0.42, 0.35)
  const swim = r === 2,
    float = swim || [5, 7].includes(r) || type === 'wisp'
  const face = swim ? 0x2568a8 : r === 3 ? 0xa22a24 : r === 6 ? ivory : ink
  const mantle = r === 4 ? 0x3464ad : ink
  const wide = r === 3 ? 1.34 : 1
  ball(chest, mantle, 0, 0.065, 0, 0.351 * wide, 0.453, 0.29)
  if (!swim) {
    cone(chest, col, 0, -0.137, 0, 0.28 * wide, big ? 0.48 : 0.38, 0.361, 10)
    cone(chest, gold, 0, -0.312, 0, big ? 0.47 : 0.372, big ? 0.49 : 0.39, 0.046, 10)
  }
  ball(chest, gold, 0, 0.014, 0, 0.36 * wide, 0.081, 0.297)
  ball(head, face, 0, 0, 0, 0.444, 0.401, 0.383)
  ball(head, r === 4 ? 0xffdcc0 : r === 6 ? ivory : dark, 0, -0.023, 0.263, 0.389, 0.189, 0.144)
  for (const s of [-1, 1]) {
    const eye = group(head, s * 0.153, 0.01, 0.393)
    eye.rotation.z = s * 0.26
    ball(
      eye,
      r === 4 ? ink : r === 6 ? 0x451233 : glow,
      0,
      0,
      0,
      0.094,
      r === 4 ? 0.086 : r === 6 ? 0.033 : 0.052,
      0.028,
    )
    eyes.push(eye)
    const shoulder = group(chest, s * 0.315 * wide, 0.249, 0),
      elbow = group(shoulder, 0, -0.284, 0),
      hand = group(elbow, 0, -0.226, 0)
    ball(shoulder, col, 0, -0.046, 0, 0.171, 0.208, 0.191)
    cone(shoulder, gold, 0, -0.166, 0, 0.16, 0.155, 0.051, 8)
    ball(elbow, mantle, 0, -0.091, 0, 0.119, 0.179, 0.11)
    ball(hand, face, 0, 0, 0, 0.129)
    const leg = group(pivot, s * 0.186, -0.18, 0)
    if (!float) {
      ball(leg, mantle, 0, -0.123, 0, 0.129, 0.21, 0.127)
      box(leg, dark, 0, -0.315, 0.062, 0.233, 0.182, 0.337, 0.065)
      box(leg, gold, 0, -0.273, 0.077, 0.236, 0.038, 0.33)
    }
    limbs.push({ shoulder, elbow, hand, leg, s })
    const wing = group(chest, s * 0.243, 0.264, -0.171)
    wings.push(wing)
    if (r === 1) {
      if (guard) {
        // 天狗衛持雙短刃，長鼻、扇與展翼留給青竹天狗。
        rod(hand, dark, [0, -.16, 0], [0, .16, 0], .047)
        box(hand, gold, 0, .16, 0, .27, .05, .105)
        lock(hand, ivory, [0, .18, 0], [s*.08, .61, .04], [s*.23, .91, .09], .084)
        lock(wing, ink, [0,0,0], [s*.24,-.17,-.29], [s*.38,-.5,-.35], .12)
      } else if (boss) {
        for (let j = 0; j < 5; j++)
          lock(
            wing,
            [dark, 0x195544, 0x2c8c68, 0x92c952, gold][j],
            [0, 0, 0],
            [0.59 * s, 0.052 * j, -0.38],
            [(1.05 - 0.085 * j) * s, 0.57 - 0.206 * j, -0.48],
            0.113,
          )
        ball(head, 0xcb2c22, s * 0.25, -0.08, 0.288, 0.168, 0.171, 0.11)
        if (s < 0) {
          for (let j = -2; j <= 2; j++) {
            const feather = group(hand)
            feather.rotation.z = j * 0.31
            lock(
              feather,
              j % 2 ? ivory : mainGreen,
              [0, 0, 0],
              [0, 0.48, 0.085],
              [0, 0.876, 0],
              0.124,
            )
            rod(feather, gold, [0, 0, 0.13], [0, 0.72, 0.13], 0.018)
          }
        }
      } else if (type === 'ninja') {
        rod(hand, boot, [0, -0.116, 0], [0, 0.2, 0], 0.046)
        jewel(hand, ivory, 0, 0.416, 0, 0.311, 0.077)
        lock(wing, col, [0, 0, 0], [s * 0.28, 0.26, -0.46], [s * 0.4, 0.07, -0.79], 0.096)
      } else lock(head, col, [0, 0.28, 0], [s * 0.14, 0.63, 0], [s * 0.43, 0.8, 0], 0.125)
    }
    if (swim) {
      for (let i = 0; i < 3; i++)
        lock(
          wing,
          i === 1 ? light : col,
          [0, 0, 0],
          [s * 0.54, 0.32 - 0.19 * i, -0.23],
          [s * (0.85 - 0.17 * i), 0.17 - 0.27 * i, -0.34],
          0.102,
        )
      if (guard) {
        // 潮衛是帶盾的短尾水兵。
        ball(head, col, s*.41,.04,-.04,.105,.23,.17)
        if (s === -1) {
          ball(hand, gold, 0, 0, .16, .363, .423, .124)
          ball(hand, ink, 0, 0, .199, .317, .37, .127)
          jewel(hand, light, 0, 0, .34, .218, .116)
        } else {
          rod(hand, gold, [0,-.37,0],[0,.69,0],.042)
          jewel(hand, col,0,.79,0,.275,.105)
        }
      } else if (boss) {
        lock(
          head,
          gold,
          [0.21 * s, 0.19, 0],
          [0.64 * s, 0.61, -0.23],
          [0.35 * s, 0.81, -0.31],
          0.095,
        )
        lock(
          head,
          ivory,
          [0.19 * s, -0.12, 0.49],
          [0.78 * s, -0.35, 0.68],
          [0.94 * s, 0.19, 0.28],
          0.029,
        )
        for (let j = 0; j < 3; j++)
          jewel(
            head,
            col,
            s * (0.37 + j * 0.065),
            0.12 - j * 0.126,
            -0.056,
            0.236,
            0.099,
          ).rotation.z = -s * 0.98
      } else {
        const tentacle = group(chest, s * 0.15, -0.18, 0)
        lock(tentacle, col, [0, 0, 0], [s * 0.21, -0.33, 0], [s * 0.11, -0.5, 0.19], 0.088)
        tails.push(tentacle)
      }
    }
    if (r === 3) {
      lock(head, ivory, [s * 0.246, 0.21, 0], [s * 0.55, 0.41, 0], [s * 0.47, 0.741, -0.17], 0.128)
      ball(shoulder, dark, 0, 0, 0, 0.283, 0.239, 0.26, rockGeo)
      for (let i = 0; i < 3; i++)
        jewel(shoulder, light, s * 0.113 * i, 0.167, 0.031, 0.23 - 0.035 * i, 0.072).rotation.z =
          -s * i * 0.32
      if (boss) {
        ball(hand, ink, 0, 0, 0, 0.263, 0.281, 0.266, rockGeo)
        cone(hand, light, 0, 0, 0, 0.275, 0.27, 0.055, 8)
      } else ball(hand, light, 0, 0.201, 0, 0.179, 0.178, 0.186, rockGeo)
    }
    if (r === 4) {
      lock(
        head,
        ivory,
        [s * 0.246, 0.2, 0],
        [s * 0.52, 0.09, -0.05],
        [s * 0.46, -0.59, -0.31],
        0.162,
      )
      if (boss)
        for (let i = 0; i < 4; i++)
          jewel(
            wing,
            i % 2 ? light : col,
            s * (0.27 + 0.147 * i),
            0.46 - 0.15 * i,
            -0.36,
            0.646 - 0.062 * i,
            0.101,
          ).rotation.z = -s * (0.32 + 0.41 * i)
      if (s < 0) {
        if (boss) {
          rod(hand, ivory, [0, -0.37, 0], [0, 1, 0], 0.038)
          jewel(hand, light, 0, 1.01, 0, 0.254, 0.128)
        } else
          for (let f of [-1, 1]) {
            lock(hand, ivory, [0, 0, 0], [0, f * 0.54, 0.09], [0, f * 0.64, -0.23], 0.056)
            rod(hand, gold, [0, 0, -0.23], [0, f * 0.64, -0.23], 0.015)
          }
      }
    }
    if (r === 6) {
      cone(head, face, s * 0.269, 0.351, 0, 0, 0.222, 0.53, 4).rotation.z = -s * 0.33
      cone(head, col, s * 0.285, 0.354, 0.108, 0, 0.133, 0.35, 4).rotation.z = -s * 0.33
      for (let j = 0; j < 2; j++)
        box(head, col, s * 0.278, -0.13 - 0.065 * j, 0.307, 0.106, 0.035, 0.047).rotation.z =
          s * 0.36
      ball(hand, light, 0, -0.121, 0, 0.169, 0.218, 0.162)
      cone(hand, dark, 0, -0.311, 0, 0.135, 0.111, 0.084, 8)
    }
    if (r === 7) {
      lock(head, gold, [s * 0.242, 0.13, 0], [s * 0.76, 0.36, 0], [s * 0.42, 0.91, -0.21], 0.128)
      for (let i = 0; i < (boss ? 4 : 1); i++)
        jewel(
          wing,
          i % 2 ? col : dark,
          s * (0.41 + 0.139 * i),
          0.21 - 0.16 * i,
          -0.36,
          0.811,
          0.129,
        ).rotation.z = -s * (0.47 + 0.36 * i)
      jewel(hand, light, 0, 0.423, 0, 0.558, 0.068)
    }
  }
  if (guard) {
    ball(head, ink, 0,.24,-.045,.47,.283,.431)
    cone(head,gold,0,.204,0,.458,.479,.057,10)
    lock(head, r===1 ? 0xd73428 : col, [0,.4,0],[0,.86,-.17],[0,.42,-.71],.147)
    jewel(head, gold,0,.267,.399,.133,.079)
  } else if (r === 1) {
    cone(head, type === 'sprout' ? mainGreen : dark, 0, 0.352, 0, 0.079, 0.56, 0.301, big ? 8 : 12)
    cone(head, gold, 0, 0.213, 0, 0.55, 0.56, 0.033, 12)
    if (big) {
      rod(head, 0xd83122, [0, -0.047, 0.34], [0, -0.033, 0.781], 0.093, 0.055)
      for (let i = -1; i <= 1; i++) ball(head, ivory, i * 0.18, 0.31, 0.332, 0.071)
    } else if (type === 'ninja') ball(head, mainGreen, 0, -0.206, 0, 0.46, 0.149, 0.401)
  }
  if (swim) {
    ball(head, col, 0, -0.162, 0.332, 0.271, 0.132, 0.266)
    ball(head, ivory, 0, -0.247, 0.316, 0.257, 0.088, 0.254)
    if (big) {
      let joint = group(chest, 0, -0.04, -0.15)
      for (let i = 0; i < (guard ? 3 : 8); i++) {
        joint = group(joint, 0, 0, -0.231)
        tails.push(joint)
        ball(joint, face, 0, 0, 0, 0.31 - 0.024 * i, 0.295 - 0.023 * i, 0.28)
        jewel(joint, light, 0, 0.271 - 0.021 * i, 0, 0.168, 0.063)
      }
      for (const s of [-1, 1])
        lock(joint, col, [0, 0, 0], [0.29 * s, 0.08, -0.33], [0.36 * s, 0.33, -0.61], 0.102)
    }
  }
  if (r === 3)
    for (let i = -2; i <= 2; i++)
      lock(
        head,
        i % 2 ? 0xff5123 : light,
        [i * 0.14, 0.25, 0],
        [i * 0.17, 0.61, 0],
        [i * 0.172 + 0.088, 0.75 - 0.115 * Math.abs(i), -0.187],
        0.103,
      )
  if (r === 4 || r === 5) {
    for (let i = -2; i <= 2; i++)
      jewel(
        head,
        i % 2 ? gold : light,
        i * 0.139,
        0.363,
        0,
        0.41 - 0.079 * Math.abs(i),
        0.084,
      ).rotation.z = -i * 0.27
    cone(chest, col, 0, -0.254, 0, 0.29, 0.538, 0.581, 10)
    cone(chest, ivory, 0, -0.55, 0, 0.54, 0.551, 0.067, 10)
  }
  if (r === 5 || r === 7) {
    if (boss) halo(chest, 1, light, 0.529, -0.41)
    for (let i = 0; i < (boss ? 7 : 3); i++) {
      const gem = group(pivot)
      jewel(gem, ink, 0, 0, 0, 0.247, 0.134)
      jewel(gem, light, 0, 0, 0.045, 0.179, 0.115)
      orbit.push(gem)
    }
    jewel(chest, light, 0, 0.169, 0.31, 0.211, 0.114)
  }
  if (r === 6)
    for (let i = 0; i < (boss ? 9 : 1); i++) {
      const o = group(chest, 0, -0.148, -0.126)
      lock(o, ivory, [0, 0, 0], [0, 0.487, -0.73], [0, 1.312, -0.581], 0.183)
      lock(o, col, [0, 0.988, -0.625], [0, 1.26, -0.58], [0, 1.539, -0.693], 0.106)
      tails.push(o)
    }
  // Individual face planes, headdresses and regalia remain readable above the shoulder.
  if (boss) {
    const ornament = (p, x, y, z, k, c) => {
      const o = box(p, c, x, y, z, k, k, 0.044)
      o.rotation.z = PI / 4
      return o
    }
    const medallion = group(chest, 0, 0.211, 0.316)
    if (r !== 5 && r !== 7) {
      ornament(medallion, 0, 0, 0, 0.187, gold)
      ornament(medallion, 0, 0, 0.033, 0.116, light)
    }
    for (const s of [-1, 1]) {
      box(chest, r === 6 ? ivory : gold, 0.12 * s, 0.29, 0.258, 0.053, 0.34, 0.053).rotation.z =
        -s * 0.72
      if (r === 1) {
        lock(
          head,
          ivory,
          [0, 0.096, 0.431],
          [0.18 * s, 0.241, 0.419],
          [s * 0.49, 0.195, 0.246],
          0.062,
        )
        for (let j = 0; j < 3; j++)
          lock(
            head,
            j % 2 ? ink : ivory,
            [s * 0.32, 0, 0.183],
            [s * 0.476, -0.122 - j * 0.092, 0.142],
            [s * 0.53, -0.16 - j * 0.16, 0.034],
            0.068,
          )
        lock(
          head,
          ivory,
          [0.097 * s, -0.124, 0.362],
          [0.16 * s, -0.184, 0.441],
          [s * 0.32, -0.13, 0.421],
          0.041,
        )
        for (let i = 0; i < 3; i++) ball(chest, 0xbc3030, 0.28 * s, 0.198 + i * 0.112, 0.244, 0.064)
      }
      if (r === 2) {
        lock(
          head,
          col,
          [s * 0.063, 0.117, 0.381],
          [s * 0.288, 0.382, 0.296],
          [s * 0.478, 0.404, 0.118],
          0.091,
        )
        ball(head, ink, s * 0.122, -0.093, 0.548, 0.037, 0.027, 0.046)
        cone(head, ivory, s * 0.178, -0.219, 0.49, 0, 0.047, 0.157, 7)
        for (let j = 0; j < 5; j++)
          ball(
            chest,
            j % 2 ? ivory : 0x6ee1df,
            0,
            0.055 - j * 0.111,
            0.28 - j * 0.029,
            0.214 - j * 0.012,
            0.076,
            0.063,
          )
      }
      if (r === 3) {
        lock(
          head,
          dark,
          [s * 0.02, 0.061, 0.4],
          [s * 0.211, 0.201, 0.425],
          [s * 0.394, 0.195, 0.201],
          0.068,
        )
        ball(head, 0xe33e14, s * 0.224, -0.132, 0.296, 0.157, 0.116, 0.091, rockGeo)
        cone(head, ivory, s * 0.208, -0.126, 0.394, 0.009, 0.056, 0.25, 7).rotation.z = s * 0.157
        cone(limbs[s === 1 ? 1 : 0].shoulder, gold, 0, -0.09, 0, 0.285, 0.283, 0.06, 8)
        for (let i = 0; i < 3; i++)
          box(
            chest,
            dark,
            s * 0.108,
            -0.079 * i + 0.044,
            0.318 - i * 0.006,
            0.209,
            0.061,
            0.068,
          ).rotation.z = s * 0.22
      }
      if (r === 4) {
        lock(
          head,
          ivory,
          [0, 0.34, 0.175],
          [s * 0.054, 0.114, 0.514],
          [s * 0.412, 0.05, 0.298],
          0.127,
        )
        lock(
          head,
          0x74caeb,
          [s * 0.32, 0.21, 0.166],
          [s * 0.458, -0.18, 0.289],
          [s * 0.381, -0.59, 0.18],
          0.093,
        )
        jewel(head, light, 0.361 * s, -0.186, 0.289, 0.156, 0.038)
        for (let i = 0; i < 4; i++)
          jewel(
            chest,
            i % 2 ? ivory : 0x449ddf,
            s * (0.052 + 0.099 * i),
            -0.38,
            0.5 - i * 0.052,
            0.224,
            0.084,
          ).rotation.z = 0.137 * i * s
      }
      if (r === 5) {
        lock(
          head,
          col,
          [s * 0.19, 0.31, 0],
          [s * 0.584, 0.043, 0],
          [s * 0.451, -0.484, 0.206],
          0.179,
        )
        box(head, gold, s * 0.297, -0.03, 0.301, 0.046, 0.42, 0.053).rotation.z = -s * 0.21
        jewel(head, light, s * 0.313, -0.151, 0.361, 0.104, 0.044)
        for (let j = 0; j < 3; j++)
          jewel(chest, ink, s * (0.066 + 0.128 * j), -0.26, 0.462 - j * 0.042, 0.32, 0.087)
      }
      if (r === 6) {
        for (let j = 0; j < 3; j++)
          lock(
            head,
            ivory,
            [s * 0.351, 0.054, 0.172],
            [s * 0.5, -0.075 * j, 0.211],
            [s * (0.666 - 0.068 * j), 0.064 - 0.154 * j, 0.176],
            0.093,
          )
        lock(
          head,
          col,
          [s * 0.116, 0.116, 0.397],
          [s * 0.251, 0.176, 0.393],
          [s * 0.373, 0.163, 0.281],
          0.042,
        )
        ball(head, ivory, s * 0.079, -0.135, 0.397, 0.113, 0.073, 0.095)
        for (let j = 0; j < 4; j++)
          box(
            chest,
            gold,
            s * (0.13 + j * 0.069),
            -0.186,
            0.409 - 0.04 * j,
            0.053,
            0.053,
            0.024,
          ).rotation.z = PI / 4
        ball(head, gold, s * 0.387, 0.208, 0.256, 0.078)
      }
      if (r === 7) {
        for (let j = 0; j < 3; j++)
          jewel(
            head,
            j % 2 ? gold : col,
            s * (0.102 + 0.087 * j),
            0.24,
            0.293 - j * 0.054,
            0.363 - 0.074 * j,
            0.082,
          ).rotation.z = -s * (0.33 + 0.21 * j)
        lock(
          head,
          gold,
          [s * 0.039, 0.09, 0.428],
          [s * 0.16, 0.128, 0.44],
          [s * 0.443, 0.221, 0.233],
          0.039,
        )
        for (let j = 0; j < 3; j++)
          box(
            chest,
            j % 2 ? gold : ink,
            s * 0.239,
            0.038 - j * 0.128,
            0.226,
            0.456,
            0.119,
            0.22,
          ).rotation.z = s * 0.28
      }
    }
    if (r === 1) ornament(head, 0, 0.422, 0.316, 0.163, gold)
    if (r === 2) {
      head.scale.x = 1.13
      chest.scale.y = 1.12
    }
    if (r === 3) box(head, dark, 0, -0.166, 0.367, 0.361, 0.086, 0.051)
    if (r === 4) {
      jewel(head, light, 0, 0.192, 0.443, 0.116, 0.054)
      ball(head, 0xead5cb, 0, -0.128, 0.291, 0.307, 0.198, 0.092)
    }
    if (r === 5) {
      halo(head, 0.167, gold, 0, 0.413)
      jewel(head, light, 0, 0, 0.456, 0.131, 0.051)
    }
    if (r === 6) {
      ball(head, dark, 0, -0.108, 0.486, 0.057, 0.032, 0.039)
      jewel(head, col, 0, 0.241, 0.362, 0.126, 0.057)
    }
    if (r === 7) {
      jewel(head, light, 0, 0.244, 0.394, 0.115, 0.046)
      jewel(head, gold, 0, -0.179, 0.365, 0.193, 0.056)
    }
  }
  // 配件直接掛在關節上，沿用肩、手與披風的慣性。
  const lamps = []
  if (def.elite && !boss && r >= 3) {
    for (const { s, hand, shoulder } of limbs) {
      if (r === 3) {
        cone(shoulder, gold, s * 0.1, 0, 0, 0.34, 0.28, 0.13, 8)
        cone(hand, dark, 0, 0.23, 0, 0.31, 0.26, 0.46, 8)
        for (const h of [0.08, 0.25, 0.41])
          cone(hand, h === 0.25 ? light : gold, 0, h, 0, 0.32, 0.32, 0.05, 8)
        for (let i = -1; i <= 1; i++) jewel(hand, light, i * 0.14, 0.49, 0, 0.18, 0.075)
      } else if (r === 4) {
        for (let i = 0; i < 3; i++) {
          const shaft = group(chest, s * (0.28 + i * 0.12), 0.55, -0.32)
          shaft.rotation.z = -s * (0.28 + i * 0.22)
          rod(shaft, gold, [0, -0.6, 0], [0, 0.65, 0], 0.027)
          jewel(shaft, i === 1 ? light : ivory, 0, 0.67, 0, 0.26, 0.083)
        }
        jewel(head, light, s * 0.13, 0.45, 0.23, 0.32, 0.09).rotation.z = -s * 0.45
      } else if (r === 5) {
        const crown = group(chest)
        halo(crown, 0.29, gold, 0, 0)
        jewel(crown, ink, 0, 0, 0, 0.37, 0.21)
        jewel(crown, light, 0, 0, 0.11, 0.24, 0.13)
        orbit.push(crown)
      } else if (r === 6) {
        rod(chest, dark, [0, 0.17, -0.3], [s * 0.84, 1, -0.3], 0.044)
        rod(chest, gold, [0, 1, -0.3], [s * 0.94, 1, -0.3], 0.036)
        const lamp = group(chest, s * 0.83, 1, -0.3)
        lamps.push(lamp)
        ball(lamp, light, 0, -0.34, 0, 0.19, 0.26, 0.19)
        for (const y of [-0.11, -0.57]) cone(lamp, dark, 0, y, 0, 0.14, 0.14, 0.08, 8)
        cone(lamp, 0xe14230, 0, -0.75, 0, 0.025, 0.066, 0.33, 6)
      } else {
        const crescent = mesh(
          hand,
          new T.TorusGeometry(0.46, 0.081, 6, 24, PI * 1.23),
          gold,
          0,
          0.42,
          0,
        )
        crescent.rotation.z = s > 0 ? -0.615 * PI : 0.385 * PI
        jewel(hand, col, s * 0.46, 0.42, 0, 0.32, 0.11)
        lock(shoulder, light, [0, 0, 0], [s * 0.63, 0.1, -0.26], [s * 0.78, 0.64, -0.39], 0.12)
      }
    }
  }
  let ward, veil
  if (type === 'oracle') {
    ward = group(pivot, 0, 0.35, 0)
    const glass = new T.MeshBasicMaterial({
      color: 0x86ffff,
      transparent: true,
      opacity: 0.17,
      depthWrite: false,
    })
    mesh(ward, new T.IcosahedronGeometry(1.31, 1), glass).castShadow = false
    for (const sign of [-1, 1]) {
      const ring = halo(ward, 1.32, light, 0, 0)
      ring.rotation.x = PI / 2 + sign * 0.36
      ring.castShadow = false
    }
  }
  if (def.shade) {
    root.traverse((o) => {
      o.castShadow = false
      if (o.material?.transparent) o.visible = false
    })
    // A broken halo stays visible above the tails when the feet overlap.
    veil = group(root)
    for (const a of [0, PI]) {
      const arc = mesh(head, new T.TorusGeometry(0.53, 0.029, 5, 20, PI * 0.72), light, 0, 0.85, 0)
      arc.rotation.set(PI / 2, 0, a)
      arc.castShadow = false
    }
    for (let i = 0; i < 7; i++) jewel(veil, light, 0, 0, 0, 0.16, 0.052).castShadow = false
  } else if (type === 'fox') {
    const pool = shadow(root, 0, 0, 0.84, 0.64)
    pool.material = pool.material.clone()
    pool.material.opacity = 0.64
  }
  return {
    lamps,
    arrival: 0,
    ward,
    veil,
    realm: r,
    root,
    pivot,
    chest,
    head,
    limbs,
    wings,
    tails,
    orbit,
    light,
    eyes,
    boss: boss && !def.shade,
    float,
    scale,
    type,
    last: e,
    x: e.x,
    z: e.z,
    yaw: e.yaw,
    step: 0,
    gait: 0,
    react: 0,
    load: 0,
    strike: 0,
    air: 0,
    after: 0,
  }
}
const mainGreen = 0x5fbb48,
  boot = 0x612822
export function poseActor(v, e, dt, t, age = 0) {
  const { root, chest, pivot, head, type, realm: r } = v
  const damp = (a, b, k) => a + (b - a) * (1 - Math.exp(-k * dt))
  const beforeX = v.x,
    beforeZ = v.z
  v.last = e
  v.x = damp(v.x, e.x, 29)
  v.z = damp(v.z, e.z, 29)
  const travel = hypot(v.x - beforeX, v.z - beforeZ)
  v.step += (travel * 4.5) / v.scale
  v.gait = damp(v.gait, min(1, travel / max(dt, 0.001) / 2), 13)
  const dy = e.yaw - v.yaw
  v.yaw += Math.atan2(sin(dy), cos(dy)) * (1 - Math.exp(-26 * dt))
  const st = e.state,
    et = e.t + age,
    u = min(1, et / (e.dur || { mark: 0.65, cast: type === 'tide' ? 0.9 : 0.8 }[st] || 1))
  const dead = st === 'dead' ? ramp(et, 0, v.boss ? 1.24 : 0.58) : 0
  const entry = st === 'spawn' ? ramp(et, 0, 0.88) : 1
  const attack = [
    'cast',
    'cut',
    'fan',
    'mark',
    'rain',
    'spit',
    'surge',
    'roar',
    'leap',
    'dash',
  ].includes(st)
  v.after = max(0, v.after - dt)
  v.react = max(0, v.react - dt * 3)
  v.load = damp(v.load, attack ? ramp(u, 0, 0.67) * (1 - ramp(u, 0.78, 1)) : 0, 20)
  v.strike = damp(
    v.strike,
    e.go || st === 'thrust' || v.after > 0.21 ? 1 : attack ? ramp(u, 0.76, 0.97) : 0,
    attack ? 39 : 13,
  )
  const a = v.load,
    b = v.strike,
    w = t * 3.3 + e.id * 0.472,
    step = v.step,
    g = v.gait
  v.air = st === 'leap' ? sin(PI * u) * 2.4 : damp(v.air, 0, 18)
  root.position.set(v.x, 0, v.z)
  root.rotation.y = v.yaw
  root.scale.setScalar(v.scale * (0.1 + 0.9 * entry) * (1 - 0.998 * ramp(dead, 0.54, 1)))
  pivot.position.y =
    (v.float ? 0.91 + 0.078 * sin(w) : 0.59 + 0.043 * g * (1 - cos(2 * step))) +
    v.air -
    0.102 * a -
    0.21 * dead
  pivot.rotation.set(
    0.159 * g - 0.29 * a + 0.42 * b - 0.33 * v.react + dead * 0.98,
    0,
    0.039 * sin(w) * g,
  )
  chest.rotation.y = (r === 2 ? 0.22 : 0.68) * (b - a) + 0.094 * sin(step) * g
  head.rotation.set(
    -0.115 - 0.38 * pivot.rotation.x + 0.045 * sin(w),
    -0.62 * chest.rotation.y,
    0.041 * cos(w),
  )
  head.scale.setScalar(1 + (type === 'tide' ? 0.32 : 0.054) * a)
  if (r === 2 && type !== 'tide') head.scale.x *= 1.13
  v.eyes.forEach((o) => (o.scale.y = 1 - 0.89 * Math.pow(max(0, cos(0.57 * w)), 96)))
  for (const { s, shoulder, elbow, hand, leg } of v.limbs) {
    leg.rotation.x = 0.69 * g * sin(step) * s
    leg.position.y = -0.18 + 0.13 * g * max(0, s * cos(step))
    shoulder.rotation.set(
      -0.4 - 0.52 * s * g * sin(step) - (r === 2 ? 0.56 : 1.4) * a - 1.09 * b,
      0,
      s * (0.35 + 0.48 * a + 0.14 * sin(w) + dead),
    )
    elbow.rotation.x = -0.48 - 0.46 * a + 0.4 * b
    if (r === 1 && s < 0 && v.boss) hand.rotation.x = 1.63 + 0.67 * b + 0.39 * a
    if (r === 4 && s < 0) hand.rotation.x = 1.34 + 0.71 * b + 0.69 * a
    if (r === 7) hand.rotation.x = 1.72 + 0.5 * b + 0.6 * a
  }
  v.wings.forEach((o, i) => {
    o.rotation.x = 0.27 * sin(w) + 0.57 * a - 0.39 * b
    o.rotation.y = (i * 2 - 1) * (0.23 * sin(w + 0.34) + 0.34 * b)
  })
  v.tails.forEach((o, i) => {
    if (r === 6)
      o.rotation.z =
        (i - (v.tails.length - 1) / 2) * (0.397 + 0.069 * a) + 0.095 * sin(w - i * 0.63)
    else {
      o.rotation.y = (type === 'tide' ? 0 : 0.342) + 0.19 * sin(w - 0.7 * i)
      o.rotation.x = 0.096 * cos(w - 0.55 * i) + 0.041 * a
    }
  })
  v.orbit.forEach((o, i) => {
    const angle = (i * 2 * PI) / v.orbit.length + t * (e.p2 ? 1.73 : 0.83)
    o.position.set(1.055 * cos(angle), 0.47 + 0.91 * sin(angle), -0.33 + 0.2 * sin(w + i))
    o.rotation.y = angle
    o.scale.setScalar(0.79 + 0.29 * a + 0.11 * cos(w + i))
  })
  v.lamps.forEach((lamp, i) => {
    lamp.rotation.z = 0.15 * sin(w * 1.2 + i) + 0.36 * (a - b)
  })
  if (v.ward) {
    v.ward.visible = !!e.warded && !dead
    v.ward.rotation.y = t * 1.7
    v.ward.children[0].material.opacity = 0.17 + 0.06 * sin(t * 5) + 0.25 * v.react
  }
  if (v.veil) {
    v.veil.rotation.y = t * 2 + dead * 4
    v.veil.children.forEach((m, i) => {
      const d = 0.7 + dead,
        h = (t * 0.52 + i / 7) % 1
      m.position.set(d * cos(i * 2.4), h * 2, d * sin(i * 2.4))
      m.scale.y = 0.21 * sin(h * PI)
    })
    pivot.position.y += dead * 1.45
    v.arrival = min(1, v.arrival + dt / .32)
    pivot.scale.setScalar((1 - dead) * ramp(v.arrival,0,1))
  }
  v.light.color
    .setHex(e.flash ? 0xffffff : e.p2 ? 0xff5935 : atlas[r][9])
    .lerp(new T.Color(0xffffff), a * 0.45)
}
export function releaseActor(v) {
  disposeHero(v)
}
