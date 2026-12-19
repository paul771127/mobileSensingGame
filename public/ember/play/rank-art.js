// 裝飾掛在角色的骨架與根節點，由原本的 disposeFoe / releaseActor 一併回收。
import { T, group, ball, box, rod, cone, batch, mesh, ramp, gold } from '../kit.js'

const ivory = 0xffefaf
const crests = {
  saint: [0xff5326, 5],
  tengu: [0x68ffa8, 6],
  dragon: [0x40dfff, 5],
  raksha: [0xff7724, 7],
  queen: [0x9beaff, 6],
  oracle: [0xe283ff, 5],
  fox: [0xff668a, 7],
  eclipse: [0xff315d, 9],
}

// 菁英的雙旗與護肩跟隨軀幹。破甲時旗桿向外倒，殘甲留在肩頭。
function standards(v) {
  const torso = v.body || v.chest
  const flags = []
  for (const side of [-1, 1]) {
    if (v.body) {
      const plate = group(torso, side * 0.395, 0.18, -0.08)
      plate.rotation.z = -side * 0.24
      cone(plate, 0x342738, 0, 0, 0, 0.12, 0.24, 0.22, 6)
      cone(plate, gold, 0, -0.09, 0, 0.23, 0.247, 0.064, 6)
      ball(plate, ivory, 0, 0.018, 0.168, 0.06)
      batch(plate)
    }
    const flag = group(torso, side * 0.23, 0.08, -0.29)
    rod(flag, 0x58382a, [0, 0, 0], [0, 1.17, 0], 0.033)
    cone(flag, gold, 0, 1.22, 0, 0, 0.085, 0.19, 4)
    box(flag, 0xec8115, side * 0.17, 0.86, 0, 0.34, 0.54, 0.046)
    box(flag, ivory, side * 0.17, 1.12, 0, 0.39, 0.046, 0.055)
    box(flag, 0x522339, side * 0.17, 0.875, 0, 0.165, 0.165, 0.065).rotation.z = Math.PI / 4
    box(flag, ivory, side * 0.17, 0.875, 0, 0.074, 0.074, 0.078).rotation.z = Math.PI / 4
    batch(flag)
    flags.push({ flag, side })
  }
  return (e, t) => {
    const stun = e.state === 'broken'
    const fall = stun ? ramp(e.t, 0, 0.37) : e.broken ? 1 : 0
    for (const { flag, side } of flags) {
      flag.rotation.z = -side * (0.45 + fall * 0.84 + 0.055 * Math.sin(4 * t + side))
      flag.rotation.x = -0.13 - 0.09 * Math.sin(3 * t + side)
      flag.scale.setScalar((v.body ? 1 : 0.84) * (1 - fall))
      flag.visible = fall < 1
    }
    if (stun) {
      const weight = ramp(e.t, 0, 0.18) * (1 - ramp(e.t, 1.28, 1.6))
      const joint = v.body || v.pivot
      joint.position.y -= 0.23 * weight
      joint.rotation.x += 0.48 * weight
      joint.rotation.z += 0.08 * Math.sin(t * 8) * weight
    }
  }
}

function jewel(parent, type, color) {
  if (type === 'fox') {
    ball(parent, color, 0, 0.14, 0, 0.102, 0.143, 0.102)
    for (const y of [0, 0.28]) cone(parent, gold, 0, y, 0, 0.071, 0.071, 0.043, 8)
    rod(parent, ivory, [0, 0, 0], [0, -0.13, 0], 0.018)
  } else if (type === 'dragon' || type === 'tengu') {
    for (const s of [-1, 1])
      ball(parent, s === 1 ? color : ivory, s * 0.044, 0.15, 0, 0.064, 0.23, 0.05).rotation.z = -s * 0.38
  } else {
    cone(parent, color, 0, 0.19, 0, 0, 0.129, type === 'eclipse' ? 0.67 : 0.45, 4)
    cone(parent, gold, 0, -0.071, 0, 0.129, 0, 0.16, 4)
    if (type === 'saint' || type === 'queen' || type === 'raksha') {
      for (const s of [-1, 1]) rod(parent, ivory, [0, 0.05, 0], [s * 0.16, 0.25, 0], 0.044, 0.005)
    }
    if (type === 'oracle') box(parent, ivory, 0, 0.07, 0.09, 0.084, 0.084, 0.05).rotation.z = Math.PI / 4
  }
}

// 光冠在頭後方，隨半血咆哮展開。狐仙分身複製同一輪廓，仍靠影子辨真偽。
function crown(v, type) {
  const [color, n] = crests[type]
  const anchor = group(v.root)
  const arc = group(anchor)
  const jewels = group(anchor)
  for (const [r, width, col] of [
    [1.03, 0.024, ivory],
    [0.945, 0.014, color],
  ]) {
    mesh(arc, new T.TorusGeometry(r, width, 6, 40, Math.PI * 1.15), col).rotation.z = -Math.PI * 0.075
  }
  batch(arc)
  for (let i = 0; i < n; i++) {
    const pivot = group(jewels)
    pivot.rotation.z = (i / (n - 1) - 0.5) * Math.PI * 1.08
    jewel(group(pivot, 0, 1.04, 0), type, color)
  }
  batch(jewels)
  anchor.traverse((o) => {
    o.castShadow = false
  })
  let expansion = 0
  return (e, t, dt) => {
    expansion = T.MathUtils.damp(expansion, e.p2 ? 1 : 0, 4.2, dt)
    const entry = e.state === 'spawn' ? ramp(e.t, 0.18, 0.9) : 1
    const exit = e.state === 'dead' ? 1 - ramp(e.t, 0, 0.48) : 1
    const size = type === 'saint' ? 1.35 : 1
    anchor.rotation.y = -v.yaw - 0.15
    anchor.position.set(
      0.095 * size,
      (v.float ? 1.17 : 0.96) * size + (v.air || 0) + 0.036 * Math.sin(t * 2),
      -0.66 * size,
    )
    // 位置跟著鏡頭方向，不隨敵人旋轉穿過頭部。
    anchor.position.applyAxisAngle(up, -v.yaw)
    anchor.scale.setScalar(size * entry * exit * (0.78 + 0.25 * expansion))
    jewels.scale.setScalar(0.94 + 0.13 * expansion + 0.025 * Math.sin(t * 3))
    jewels.rotation.z = 0.061 * Math.sin(t * 1.7)
  }
}
const up = new T.Vector3(0, 1, 0)
export function rankArt(v, def, type) {
  if (def.boss || def.shade) return crown(v, def.model || type)
  if (def.elite) return standards(v)
}
