// Art IDs are zero based like sim.realmIndex. Later maps export proposed cover, not gameplay.
import {
  T,
  group,
  box,
  ball,
  cone,
  rod,
  mesh,
  rockGeo,
  batch,
  glow,
  gold,
  ivory,
  sunColors,
  themes,
  disposeHero,
} from '../kit.js'
import { WORLDS, REALMS, MAP_SCALE as S, MAIN, PATH } from './sim.js'
const { PI, sin, cos } = Math
export const atlas = [
  null,
  [
    'tengu',
    '青竹天狗',
    'ninja',
    '竹影忍',
    '落葉雙切',
    0x183f39,
    0x80c665,
    0xe3dcb0,
    0x406c59,
    0xaffe78,
    '竹露初鳴',
    '兩斷',
  ],
  [
    'dragon',
    '滄海龍王',
    'tide',
    '潮靈',
    '四道怒濤',
    0x172858,
    0x38bdd1,
    0xcb946a,
    0x194c80,
    0x94f5ff,
    '月泊',
    '逆潮',
  ],
  [
    'raksha',
    '獄炎羅剎',
    'magma',
    '熔岩鬼',
    '裂地連爆',
    0x321d31,
    0xcd3523,
    0x876054,
    0xec4522,
    0xffad38,
    '赤土行',
    '獄門鼓',
  ],
  [
    'queen',
    '雪夜女王',
    'archer',
    '霜弓衛',
    '冰鏡折光',
    0x263471,
    0x8cbefc,
    0xaccfee,
    0x3563a9,
    0xd8ffff,
    '六瓣雪',
    '白夜圓舞',
  ],
  [
    'oracle',
    '千鏡巫王',
    'prism',
    '晶巫',
    '晶核折射',
    0x311957,
    0xaf65fc,
    0x9476ac,
    0x271342,
    0x70ffe6,
    '石中星',
    '萬象稜鏡',
  ],
  [
    'fox',
    '萬燈狐仙',
    'wisp',
    '燈火妖',
    '燈影分身',
    0x5c1530,
    0xea3429,
    0xbc8565,
    0x302447,
    0xffcf5f,
    '夜市小調',
    '狐火巡遊',
  ],
  [
    'eclipse',
    '噬日魔君',
    'blade',
    '蝕刃',
    '七境輪轉',
    0x17122d,
    0x862859,
    0x685572,
    0x240d29,
    0xff8156,
    '殘照',
    '天光盡處',
  ],
]
const routes = [
  null,
  null,
  null,
  '炭火渡口 爐心長橋 黑石礦脈 鐵鎖崖口 沸岩祭場',
  '雪松關 冰河迴廊 琉璃階 凝霜庭 極光王座',
  '微光入口 晶簇階地 倒影潭 共鳴石柱 七稜鏡室',
  '暮色碼頭 紅紙傘巷 雙拱橋 燈籠市集 花火樓',
  '斷柱門 沉星臺 燼灰長廊 血月庭 最後日晷',
]
export function stageTitle(r, k) {
  return REALMS[r]?.stages[k].name ?? (k === 5 ? atlas[r][1] : routes[r].split(' ')[k])
}
export function layout(r, k) {
  if (WORLDS[r]) return WORLDS[r]
  const obs = []
  for (const s of [-1, 1]) {
    obs.push({ x: s * 1.84, z: -4.72, r: 0.25, tag: 'gate' })
    for (const [x, z] of [
      [[3.6, -2]],
      [
        [2.1, 1.3],
        [4, -2],
      ],
      [
        [3, 0],
        [1.3, -2.8],
      ],
      [
        [4, 2],
        [2, -1],
      ],
      [
        [3, -2],
        [3, 2],
      ],
      [
        [3.9, -1.8],
        [3.9, 1.8],
      ],
    ][k]) {
      obs.push({ x: x * s, z: k === 5 ? z : z * s, r: r === 5 ? 0.49 : 0.42, tag: 'cover' })
    }
  }
  for (const o of obs) {
    o.x *= S
    o.z *= S
  }
  return { main: MAIN, path: PATH, obstacles: obs, pools: [] }
}
function circle(p, c, x, y, z, r, w) {
  return mesh(
    p,
    (w ? new T.RingGeometry(r - w, r, 64) : new T.CircleGeometry(r, 48)).rotateX(-PI / 2),
    c,
    x,
    y,
    z,
  )
}
function spire(p, x, y, z, h, c, tip) {
  const g = group(p, x, y, z)
  cone(g, c, 0, 0.37 * h, 0, 0.16 * h, 0.21 * h, 0.74 * h, 6)
  cone(g, tip, 0, 0.87 * h, 0, 0, 0.16 * h, 0.26 * h, 6)
  return g
}
function lamp(p, x, y, z, c) {
  ball(p, c, x, y, z, 0.224, 0.297, 0.224, rockGeo)
  for (let i of [-1, 1]) cone(p, 0x441d27, x, y + i * 0.26, z, 0.146, 0.146, 0.067, 8)
  cone(p, gold, x, y - 0.4, z, 0.046, 0.024, 0.21)
}
export function realmCourt(scene, r, k) {
  const [, , , , , ink, main, stone, sea, light] = atlas[r],
    boss = k === 5
  const world = group(scene),
    p = group(world),
    faders = [],
    map = layout(r, k)
  const sky = new T.Color(themes[r][1]).lerp(new T.Color(ink), [0.12, 0.28, 0.04, 0.42, 0.26, 0.54][k])
  const tint = new T.Color(stone).lerp(new T.Color(main), [0.03, 0.11, 0.01, 0.2, 0.08, 0.19][k])
  const own = [],
    cover = group(world)
  p.scale.set(S, 1, S)
  function fade(g, x, z) {
    batch(g)
    const mats = g.children.map((o) => {
      o.material = o.material.clone()
      o.material.transparent = true
      return o.material
    })
    own.push(...mats)
    faders.push({ g, x, z, mats, a: 1 })
  }
  // Walkable surfaces end at the simulated outer ledge, including the narrow north bridge.
  box(p, sea, 0, -0.77, 0, 64, 0.2, 60)
  box(p, ink, 0, -0.405, -0.1, 12.14, 0.73, 9.14)
  const plank = r === 2 || r === 6
  const nx = plank ? 4 : 10,
    nz = plank ? 20 : 8
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const x = ((i + 0.5) * 12) / nx - 6,
        z = ((j + 0.5) * 9) / nz - 4.6
      const c = tint.clone().multiplyScalar(0.96 + 0.053 * sin(i * 489 + j * 12 + k))
      box(p, c, x, -0.057, z, 12 / nx - 0.012, 0.11, 9 / nz - 0.012)
      if (plank && j % 2 === 0) cone(p, ink, x - 1.27, 0.002, z, 0.029, 0.029, 0.006, 6)
    }
  for (let i = 0; i < 12; i++)
    box(p, i % 2 ? stone : tint, 0, -0.097, -4.6 - (i + 0.5) / 3, 2.8, 0.19, 0.323)
  for (const s of [-1, 1]) {
    box(p, ink, s * 1.47, -0.027, -6.6, 0.14, 0.27, 4)
    box(p, ink, s * 6.06, -0.064, -0.1, 0.13, 0.24, 9.15)
    for (const z of [-4.59, 4.4]) box(p, ink, 3.72 * s, -0.068, z, 4.62, 0.22, 0.135)
    for (const z of [-4.59, 4.4]) box(p, light, 3.72 * s, 0.009, z, 4.5, 0.01, 0.043)
  }
  // Six floor inlays: dotted trail, twin lanes, three medallions, diamond, trial circle, boss seal.
  const mark = new T.Color(stone).lerp(new T.Color(ink), 0.37)
  if (k < 2) {
    for (let j = -4; j <= 4; j++)
      for (const s of k ? [1, -1] : [0]) {
        box(p, mark, s * 2, 0.003, j, 0.33, 0.006, 0.33).rotation.y = PI / 4
        box(p, tint, s * 2, 0.007, j, 0.22, 0.006, 0.22).rotation.y = PI / 4
      }
  } else if (k === 2) for (const x of [-3, 0, 3]) circle(p, mark, x, 0.004, 0, 1.25, 0.061)
  else if (k === 3)
    for (let i = 0; i < 4; i++) {
      const o = group(p)
      o.rotation.y = (i * PI) / 2 + PI / 4
      box(o, mark, 0, 0.003, 2.83, 5.66, 0.006, 0.069)
    }
  else {
    for (const a of [3.43, 3.29, 1.17]) circle(p, boss ? light : mark, 0, 0.004, 0, a, 0.035)
    for (let i = 0; i < (boss ? 16 : 8); i++) {
      const o = group(p)
      o.rotation.y = (i * PI) / (boss ? 8 : 4)
      box(o, mark, 0, 0.004, 2.96, 0.24, 0.007, 0.24).rotation.y = PI / 4
      if (boss) box(o, light, 0, 0.006, 0.79, 0.057, 0.01, 0.51)
    }
  }
  if (r === 7) circle(p, ink, 0, 0.003, 0, 4.21, 0.21)
  for (const o of map.pools) {
    circle(cover, main, o.x, 0.009, o.z, o.r)
    circle(cover, light, o.x, 0.012, o.z, o.r, 0.054)
    circle(cover, sea, o.x, 0.011, o.z, o.r * 0.77)
  }
  function bamboo(g, x, z, h) {
    const a = group(g, x, 0, z)
    cone(a, 0x447938, 0, h / 2, 0, 0.072, 0.099, h, 7)
    for (let j = 1; j < 5; j++) {
      cone(a, 0x93bb54, 0, (h * j) / 5, 0, 0.104, 0.104, 0.052, 7)
      if (j > 2)
        for (const s of [-1, 1])
          ball(
            a,
            j === 3 ? ink : main,
            0.19 * s,
            (h * j) / 5 + 0.08,
            0.04,
            0.295,
            0.048,
            0.092,
            rockGeo,
          ).rotation.z = s * 0.56
    }
    return a
  }
  function pillar(g, x, z, h) {
    if (r === 1) bamboo(g, x, z, h)
    if (r === 2 || r === 6) {
      cone(g, 0x64342e, x, h / 2, z, 0.194, 0.25, h, 9)
      for (const f of [0.68, 0.75, 0.82]) cone(g, gold, x, h * f, z, 0.238, 0.239, 0.048, 9)
      if (r === 6) lamp(g, x, h + 0.29, z, main)
    }
    if (r === 3 || r === 7) {
      cone(g, ink, x, h / 2, z, 0.32, 0.38, h, r === 3 ? 6 : 10)
      for (const d of [0.17, 0.9]) cone(g, light, x, h * d, z, 0.368, 0.37, 0.077, 10)
    }
    if (r === 4 || r === 5) spire(g, x, 0, z, h, main, light)
  }
  for (const o of map.obstacles) {
    const { x, z, tag } = o
    if (tag === 'rock') {
      ball(cover, ink, x, -0.15, z, o.r, 0.25 + o.r * 0.28, o.r, rockGeo)
      continue
    }
    const g = group(world, x, 0, z)
    if (o.box) box(cover, ink, x, 0.13, z, o.hx * 2, 0.26, o.hz * 2)
    else cone(cover, ink, x, 0.074, z, o.r, o.r, 0.15, 10)
    if (tag === 'bamboo' || (tag === 'tree' && r === 1)) {
      for (let i = -1; i <= 1; i++)
        bamboo(g, i * o.r * 0.56, i * 0.13, 1.9 + 0.43 * cos(i * 3 + x)).rotation.z = -i * 0.079
    } else if (o.box) {
      cone(g, ink, 0, 0.54, 0, 0.19, 0.27, 0.66, 6)
      box(g, light, 0, 1, 0, 0.43, 0.45, 0.43)
      cone(g, ink, 0, 1.34, 0, 0.11, 0.55, 0.31, 4).rotation.y = PI / 4
      ball(g, gold, 0, 1.53, 0, 0.092)
    } else pillar(g, 0, 0, tag === 'gate' ? 2.45 : tag === 'post' ? 1.05 : 1.84)
    fade(g, x, z)
  }
  // Landmark silhouettes beyond the playable edges.
  for (let i = 0; i < 36; i++) {
    const x = (i % 2 ? 1 : -1) * (2.24 + ((i * 3.71) % 12)),
      z = -6.8 - ((i * 7.33) % 9),
      h = 2.4 + 1.7 * sin(i * 52 + k)
    if (r === 1) bamboo(p, x, z, h + 2).rotation.z = 0.1 * cos(i)
    if (r === 2) {
      const boat = group(p, x, -0.47, z)
      boat.rotation.y = sin(i)
      if (i % 4 === 0) {
        box(boat, ink, 0, 0, 0, 2, 0.36, 0.76)
        rod(boat, ink, [0, 0, 0], [0, 2.8, 0], 0.048)
        cone(boat, ivory, 0, 1.58, 0, 0.3, 0.76, 1.83, 3).scale.z = 0.16
      } else ball(p, ink, x, -0.5, z, 1.1, h * 0.48, 1, rockGeo)
    }
    if (r === 3) {
      cone(p, ink, x, h * 0.5 - 0.77, z, 0.65, 1.02, h, 6)
      cone(p, main, x, h - 0.73, z, 0.62, 0.65, 0.098, 6)
    }
    if (r === 4 || r === 5)
      spire(p, x, -0.6, z, h * 1.41, i % 2 ? main : ink, light).rotation.z = 0.33 * sin(i)
    if (r === 7) pillar(p, x, z, h * 1.35)
  }
  if (r === 6 || r === 1 || r === 4) {
    for (const s of [-1, 1])
      for (let j = 0; j < 4; j++) {
        const g = group(p, s * (3.82 + j * 3.38), -0.54, -7.4 - (j % 2) * 1.9)
        for (let l = 0; l < 1 + ((j + k) % 3); l++) {
          box(g, r === 4 ? main : ink, 0, 1 + l * 1.74, 0, 2.92, 1.92, 2.64)
          for (let b = -2; b <= 2; b++) box(g, light, b * 0.51, 1.14 + l * 1.74, 1.34, 0.37, 0.75, 0.08)
          cone(g, r === 6 ? 0x262038 : ink, 0, 2.18 + l * 1.74, 0, 0.97, 2.76, 0.79, 4).rotation.y =
            PI / 4
          box(g, gold, 0, 1.79 + l * 1.74, 1.92, 3.84, 0.077, 0.08)
        }
      }
  }
  if (r === 6 || r === 1) {
    for (let j = 0; j < 13; j++) {
      const x = j - 6,
        y = 3.59 + 0.026 * x * x
      rod(p, ink, [x, y, -5.82], [x + 1, 3.59 + 0.026 * (x + 1) ** 2, -5.82], 0.027)
      if (r === 6) lamp(p, x, y - 0.31, -5.82, j % 2 ? main : light)
      else box(p, ivory, x, y - 0.24, -5.82, 0.17, 0.48, 0.01).rotation.z = 0.16 * sin(j)
    }
  }
  if (r === 7 || r === 2) {
    const moon = group(p, 0, 4.15, -11)
    ball(moon, r === 7 ? 0x160e20 : glow, 0, 0, 0, 2.1, 2.1, 0.24)
    for (const radius of [2.15, 2.32]) mesh(moon, new T.TorusGeometry(radius, 0.046, 6, 64), light)
  }
  for (const s of [-1, 1])
    for (let i = 0; i < 12; i++) {
      const x = s * (7.6 + 0.99 * sin(i * 13)),
        z = i - 6
      if (r === 1) bamboo(p, x, z, 1.2 + 0.73 * sin(i))
      else if (r === 4) ball(p, ivory, x, -0.43, z, 0.86, 0.92 + 0.36 * sin(i), 0.96, rockGeo)
      else if (r === 6) lamp(p, x, 0.46, z, i % 2 ? main : light)
      else if (r === 2) box(p, light, x, -0.544, z, 0.83, 0.016, 0.08)
      else if (i % 3 === 0) pillar(p, x, z, 1.53 + 0.87 * sin(i * 3))
    }
  // Distinct landmarks for the five approaches and the sanctum.
  for (const s of [-1, 1]) {
    const arch = group(p, s * 4.12, 0, -5.93)
    if (k === 0) {
      for (const d of [-1, 1]) pillar(arch, d * 0.88, 0, 2.38)
      box(arch, ink, 0, 2.38, 0, 2.72, 0.249, 0.42)
      box(arch, light, 0, 2.23, 0, 2.62, 0.066, 0.31)
      lamp(arch, 0, 1.68, 0, light)
    } else if (k === 1) {
      for (let j = 0; j < 7; j++) {
        const x = s * 6.64,
          z = j * 1.21 - 4.04
        box(p, ink, x, -0.17, z, 1, 0.22, 1.14)
        pillar(p, x, z, 0.44 + j * 0.16)
        box(p, light, x, 0.23 + j * 0.16, z, 0.19, 0.194, 0.19).rotation.z = PI / 4
      }
    } else if (k === 2) {
      for (let j = -1; j <= 1; j++) {
        const g = group(arch, j * 0.87, 1.42 + 0.37 * cos(j * 3), 0)
        mesh(g, new T.TorusGeometry(0.46, 0.042, 6, 32), light)
        spire(g, 0, -0.32, 0, 0.71, main, light)
        rod(g, ink, [0, -1.65, 0], [0, -0.46, 0], 0.081)
      }
    } else if (k === 3) {
      for (let j = 0; j < 5; j++) {
        const x = s * (2.11 + j * 0.805)
        rod(p, ink, [x, 0, -5.23], [x, 2.92, -5.23], 0.041)
        box(p, main, x, 1.88, -5.19, 0.62, 1.66, 0.05)
        box(p, light, x, 1.81, -5.145, 0.327, 0.327, 0.033).rotation.z = PI / 4
        box(p, ink, x, 1.81, -5.12, 0.19, 0.19, 0.021).rotation.z = PI / 4
      }
    } else if (k === 4) {
      for (let j = 0; j < 4; j++) {
        box(arch, ink, 0, j * 0.27, 0.18 * j, 3.36 - 0.47 * j, 0.357, 1.17)
        box(arch, light, 0, j * 0.27 + 0.104, 0.18 * j + 0.593, 3.36 - 0.47 * j, 0.046, 0.035)
      }
      mesh(arch, new T.TorusGeometry(1.07, 0.093, 8, 36), main, 0, 1.86, 0)
      mesh(arch, new T.TorusGeometry(0.89, 0.023, 6, 36), light, 0, 1.86, 0)
    } else {
      for (let j = 0; j < 3; j++) {
        const x = s * (2.71 + j * 1.19),
          h = 2.36 + 0.76 * cos(j * PI)
        pillar(p, x, -5.46, h)
        const top = group(p, x, h + 0.37, -5.46)
        if (r === 1 || r === 6) lamp(top, 0, 0, 0, light)
        else mesh(top, new T.OctahedronGeometry(0.293), light)
      }
    }
  }
  // Border scenery and paving motifs are seeded by district, never placed in a lane.
  for (let i = 0; i < 76; i++) {
    const s = i % 2 ? 1 : -1,
      x = s * (6.68 + 1.53 * (0.5 + 0.5 * sin(i * 76))),
      z = -5.22 + ((i * 1.73) % 10.55)
    const h = 0.34 + 0.23 * cos(i * 13 + k)
    if (r === 1) {
      ball(p, ink, x, -0.29, z, 0.64, 0.56, 0.65, rockGeo)
      ball(p, i % 3 ? main : 0x25713d, x, 0.084, z, 0.58, h, 0.49, rockGeo)
      for (let j = -1; j <= 1; j++)
        ball(
          p,
          i % 2 ? light : ivory,
          x + 0.21 * j,
          h * 0.91,
          z + 0.13 * sin(j),
          0.064,
          0.052,
          0.064,
          rockGeo,
        )
    }
    if (r === 2) {
      box(p, main, x, -0.564, z, h + 0.18, 0.033, 0.051)
      if (i % 6 === 0) {
        ball(p, ink, x, -0.58, z, 0.51, 0.58, 0.46, rockGeo)
        for (let j = -1; j <= 1; j++)
          rod(p, 0xff9485, [x, -0.3, z], [x + 0.18 * j, h, z + 0.113 * j], 0.058, 0.016)
      }
    }
    if (r === 3 || r === 7) {
      ball(p, ink, x, -0.49, z, h + 0.157, h * 1.6, h + 0.26, rockGeo)
      if (i % 3 === 0) box(p, light, x, -0.53, z, 1.45, 0.05, 0.096).rotation.y = 0.82 * sin(i)
    }
    if (r === 4 || r === 5) {
      spire(p, x, -0.56, z, 0.81 + 1.93 * h, i % 2 ? main : light, i % 3 ? stone : light).rotation.z =
        0.44 * sin(i * 7)
      if (r === 4) ball(p, ivory, x, -0.328, z, 0.67, 0.54, 0.522, rockGeo)
    }
  }
  for (const s of [-1, 1]) {
    for (let j = 0; j < 5; j++) {
      const x = s * (2.44 + 0.84 * j),
        z = -5.39 - 0.16 * sin(j)
      if (r === 1 || r === 4) {
        ball(p, ink, x, -0.251, z, 0.59, 0.55, 0.66, rockGeo)
        ball(p, r === 1 ? main : ivory, x, 0.052, z, 0.62, 0.423, 0.57, rockGeo)
      }
      if (r === 2 || r === 6) {
        box(p, ink, x, 0.018, z, 0.86, 0.134, 1.25)
        pillar(p, x, z + 0.49, 0.78)
        if (r === 2) rod(p, gold, [x, 0.49, z + 0.49], [x + s * 0.84, 0.49, z + 0.49], 0.023)
      }
      if (r === 3 || r === 5 || r === 7) pillar(p, x, z, 0.68 + 1.18 * (0.5 + 0.5 * cos(k + j * 3)))
    }
    if (r === 6) {
      for (let j = 0; j < 4; j++) {
        const x = 7.58 * s,
          z = -4.18 + j * 2.57
        box(p, ink, x, 0.24, z, 1.8, 1.65, 2.38)
        box(p, 0x371e35, x, 1.66, z, 2.31, 0.161, 2.55)
        for (let n = -2; n <= 2; n++) {
          box(
            p,
            n % 2 ? main : ivory,
            x - 0.68 * s,
            1.42,
            z + 0.451 * n,
            1.16,
            0.08,
            0.446,
          ).rotation.z = s * 0.41
          box(p, light, x - 0.91 * s, 0.521, z + 0.441 * n, 0.08, 0.722, 0.31)
        }
      }
    }
    for (let n = 0; n < 20; n++) {
      const x = (5.76 - 0.14 * sin(n * 1.3)) * s,
        z = -4.16 + 0.438 * n
      box(p, mark, x, 0.004, z, 0.129, 0.008, 0.13).rotation.y = PI / 4
    }
  }
  for (let i = 0; i < 64; i++) {
    const x = 5.82 * sin(77.68 * i + k),
      z = 4.18 * cos(i * 17.8 + k)
    if (r === 1 || r === 6)
      ball(p, i % 2 ? main : gold, x, 0.013, z, 0.117, 0.009, 0.038, rockGeo).rotation.y = i
    if (r === 3 || r === 4 || r === 7)
      box(p, mark, x, 0.006, z, 0.19 + 0.18 * cos(i), 0.007, 0.022).rotation.y = i
    if (r === 2 || r === 5)
      box(p, i % 2 ? light : mark, x, 0.007, z, 0.054, 0.009, 0.054).rotation.y = PI / 4
  }
  batch(p)
  batch(cover)
  const points = new T.BufferGeometry(),
    pos = new T.BufferAttribute(new Float32Array(72 * 3), 3)
  points.setAttribute('position', pos)
  const pm = new T.PointsMaterial({
    size: r === 4 ? 0.082 : 0.057,
    color: light,
    transparent: true,
    opacity: 0.81,
    depthWrite: false,
  })
  own.push(pm)
  const dust = new T.Points(points, pm)
  dust.frustumCulled = false
  world.add(dust)
  dust.scale.set(S, 1, S)
  return {
    index: r + '-' + k,
    world,
    faders,
    sky,
    sunColor: sunColors[r],
    map,
    update(t) {
      for (let i = 0; i < 72; i++) {
        const a = i * 17.42 + t * 0.69,
          up = [3, 5, 6, 7].includes(r)
        const y = (i * 2.47 + t * (up ? 0.77 : 0.53)) % 6
        pos.setXYZ(
          i,
          ((i * 6.17) % 17) - 8.5 + 0.44 * sin(a),
          up ? y : 6 - y,
          ((i * 4.37) % 13) - 8 + 0.28 * cos(a),
        )
      }
      pos.needsUpdate = true
    },
    dispose() {
      disposeHero({ root: world })
      own.forEach((m) => m.dispose())
    },
  }
}
