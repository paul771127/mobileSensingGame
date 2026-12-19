// Readable from the high rear camera. All accents inherit the animated skeleton.
import { T, group, ball, rod, lock } from '../kit.js'
const gold = 0xffcd58,
  cream = 0xfff3cf
export function dress({ race, head, body, tail }) {
  const roots = []
  if (race === 0) {
    ball(head, 0xcb2233, 0, 0.24, 0, 0.57, 0.105, 0.56)
    ball(head, gold, 0, 0.25, -0.545, 0.104)
  }
  if (race === 6) {
    const pack = group(body, 0, 0.26, -0.39)
    ball(pack, 0xdc7421, 0, 0, 0, 0.36, 0.36, 0.27)
    ball(pack, 0x76391f, 0, 0.17, 0, 0.4, 0.22, 0.3)
    rod(pack, 0x612b18, [0, 0.31, 0], [0.12, 0.48, -0.04], 0.07, 0.046)
    ball(pack, gold, 0, 0.08, -0.284, 0.09)
  }
  for (const s of [-1, 1]) {
    const node = group([head, body, tail, body, body, head, body, body][race])
    roots.push(node)
    if (race === 0 || race === 5) {
      node.position.set(
        s * (race === 0 ? 0.05 : 0.41),
        race === 0 ? 0.26 : 0.08,
        -(race === 0 ? 0.5 : 0.19),
      )
      const end = [s * 0.5, -0.39, -0.71]
      lock(node, race === 0 ? 0xec3236 : 0x16c6eb, [0, 0, 0], [s * 0.18, -0.43, -0.29], end, 0.107)
      ball(node, race === 0 ? gold : 0x98ffff, ...end, 0.068)
      if (race === 5)
        lock(node, 0x7ffff9, [0, 0, 0], [s * 0.32, 0.18, -0.18], [s * 0.4, 0.48, -0.3], 0.14)
    }
    if (race === 1 || race === 7) {
      node.position.set(0.13 * s, 0.43, -0.32)
      for (let i = 0; i < 3; i++) {
        const col = (race === 1 ? [0x127654, 0x44c856, 0xbcf74f] : [0xb13374, 0xf65999, 0xffafc5])[i]
        const petal = ball(
          node,
          col,
          s * (0.19 + i * 0.08),
          -0.23 + i * 0.19,
          -0.15,
          0.145,
          0.414,
          0.084,
        )
        petal.rotation.z = s * (0.56 + i * 0.65)
        petal.rotation.x = 0.27
      }
      ball(node, gold, 0, 0, -0.23, 0.092)
    }
    if (race === 2) {
      lock(node, 0xf44c13, [0, 0, 0], [s * 0.62, -0.18, -0.46], [s * 0.63, 0.31, -0.7], 0.18)
      lock(node, cream, [s * 0.57, 0.095, -0.56], [s * 0.68, 0.25, -0.7], [s * 0.52, 0.54, -0.76], 0.106)
    }
    if (race === 3) {
      node.position.set(0.18 * s, 0.37, -0.29)
      const ridge = [
        [0, 0, 0],
        [s * 0.52, 0.44, -0.14],
        [s * 0.85, 0.24, -0.3],
        [s * 0.71, -0.09, -0.31],
        [s * 0.43, -0.24, -0.3],
        [s * 0.17, -0.32, -0.22],
      ]
      const geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.Float32BufferAttribute(ridge.flat(), 3))
      geo.setIndex([0, 1, 5, 1, 4, 5, 1, 3, 4, 1, 2, 3])
      geo.computeVertexNormals()
      node.add(new T.Mesh(geo, membrane))
      for (const i of [0, 2, 4]) rod(node, i === 4 ? 0x842849 : gold, ridge[1], ridge[i], 0.048, 0.016)
    }
    if (race === 4) {
      node.position.set(0.12 * s, 0.42, -0.35)
      lock(node, 0x58b5fd, [0, 0, 0], [0.35 * s, -0.36, -0.25], [0.33 * s, -0.85, -0.4], 0.225)
      ball(node, cream, 0, 0, -0.09, 0.16)
      for (let i = 0; i < 3; i++)
        ball(node, 0xd7ffff, s * 0.233, -0.365, -0.377, 0.034, 0.14, 0.026).rotation.z =
          (i * Math.PI) / 3
    }
    if (race === 6) ball(node, 0xfada51, s * 0.33, 0.29, -0.41, 0.08)
  }
  return (t, gait) => {
    roots.forEach((o, i) => {
      const swing = Math.sin(t * (race === 3 ? 3 : 4) + i * 0.24)
      o.rotation.x = (0.07 + 0.12 * gait) * swing
      if (race === 3) o.rotation.y = (i ? 1 : -1) * (0.12 + swing * (0.15 + 0.2 * gait))
    })
  }
}
const membrane = new T.MeshStandardMaterial({ color: 0xbc2442, side: T.DoubleSide })
