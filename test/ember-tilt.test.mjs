import assert from 'node:assert/strict'
import { EmberSim, ENEMY, DASH_TRAITS } from '../public/ember/play/sim.js'
function setup(race = 0, n = 1) {
  const s = new EmberSim({ seed: 1 })
  for (let i = 0; i < n; i++) s.addPlayer('k' + i)
  s.startJourney()
  s.phase = 'fight'
  s.pending = [{}]
  const p = Object.assign(s.players.get('k0'), {
    race,
    job: 0,
    x: 0,
    z: 0,
    inv: 0,
    dashOrigin: { x: 0, z: 0 },
  })
  const e = Object.assign(s.makeEnemy('charger', 0, 1, 0), { state: 'chase', cd: 99 })
  s.enemies.push(e)
  return { s, p, e }
}
for (const [i, factor] of [1, 1.3, 1.6, 1.9].entries()) {
  const { s, p, e } = setup(0, i + 1)
  assert.equal(e.hp, Math.round(ENEMY.charger.hp * factor))
  assert.equal(s.makeEnemy('saint', 0, 0, 0).hp, 1500 * factor)
  const hp = p.hp
  s.hurtPlayer(p, 10, 1, 1)
  assert.equal(hp - p.hp, 10 * factor)
}
{
  const { s, e, p } = setup()
  e.hp = 32
  s.addPlayer('join')
  assert.equal(e.hp, 42)
  s.removePlayer('join')
  assert.equal(e.hp, 32)
  s.setInput(p.id, { tilt: true, zero: 1 })
  s.tick()
  assert.equal(p.yaw, Math.PI)
  s.setInput(p.id, { tilt: true, zero: 1, mx: 0.32, mz: -0.9 })
  for (let i = 0; i < 12; i++) s.tick()
  assert.ok(Math.abs(p.yaw - Math.atan2(0.32, -0.9)) < 0.001)
}
const effects = [
  (s, p) => p.valor === s.time + 3,
  (s, p, e) => e.markUntil === s.time + 4,
  (s, p, e) => e.hp < e.maxHp,
  (s) => s.zones.some((z) => z.kind === 'fire'),
  (s, p, e) => e.stag === 1.4,
  (s, p, e) => e.kz < 0,
  (s, p) => p.shield === 12,
  (s, p) => p.haste === 3,
]
assert.equal(effects.length, DASH_TRAITS.length)
effects.forEach((effect, i) => {
  const { s, p, e } = setup(i)
  s.raceDash(p)
  assert.ok(effect(s, p, e), DASH_TRAITS[i][0])
  assert.equal(p.dashReady, s.time + 5)
})
console.log('✓ 一至四人攻防倍率、動態血量、體感校正與連續轉向、八族衝刺')
{
  const { s, p } = setup()
  s.step(0.1)
  const time = s.time
  s.setPaused(true, 0)
  s.setInput(p.id, { a: 1, d: 1 })
  s.step(0.25)
  s.tick()
  assert.equal(s.time, time)
  s.setPaused(false, 1)
  s.tick()
  assert.equal(p.state, 'idle')
  s.gainXp(p, 30)
  s.startPicks('advance')
  const pick = p.pick
  assert.ok(pick)
  s.setPaused(true, 2)
  assert.equal(s.choose(p.id, 1), false)
  for (let i = 0; i < 240; i++) s.step(0.25)
  assert.equal(s.pt, 0)
  assert.equal(p.pick, pick)
  s.setPaused(false, 3)
  assert.equal(s.choose(p.id, 1), true)
  console.log('✓ 暫停保留選卡、倒數與戰鬥進度，不累積按鍵')
}
{
  const H = await import('../public/ember/play/pad-hold.js')
  const near = (a, b) => assert.ok(Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9, a + ' ≠ ' + b)
  // 握姿朝自己傾 30 度當中立點，再往「玩家眼中的右、前」傾，三種握法都要得到同一個方向。
  // 機身座標的重力：x 朝右緣、y 朝下緣。玩家眼中的 (右, 下) 在各握法對應的機身方向如下。
  const device = { 0: (r, d) => [r, d], 90: (r, d) => [-d, r], 270: (r, d) => [d, -r] }
  for (const hold of H.HOLDS) {
    const rest = device[hold](0, 0.5)
    assert.equal(H.settleHold(rest, hold), hold)
    const origin = H.toHold(rest, hold)
    near(origin, [0, 0.5])
    for (const [r, d] of [[0.2, 0], [-0.2, 0], [0, -0.2], [0.15, 0.1]]) {
      const now = H.toHold(device[hold](r, 0.5 + d), hold)
      near([now[0] - origin[0], now[1] - origin[1]], [r, d])
    }
  }
  // 感測器角度換成重力：直拿時機頂抬起（beta 正）下緣朝下，右傾（gamma 正）朝右。
  near(H.gravity(30, 0), [0, 0.5])
  assert.ok(H.gravity(0, 30)[0] > 0.49)
  // gamma 跨過 ±90 度時角度會跳號，重力分量仍然連續（橫拿立起來時會遇到）。
  assert.ok(Math.abs(H.gravity(20, 89.9)[0] - H.gravity(160, -89.9)[0]) < 0.01)
  // 橫拿選錯邊，校正時依重力改正；平放或直拿不亂換。
  assert.equal(H.settleHold(device[270](0, 0.5), 90), 270)
  assert.equal(H.settleHold(device[90](0, 0.5), 270), 90)
  assert.equal(H.settleHold([0.05, 0.02], 90), 90)
  assert.equal(H.settleHold(device[90](0, 0.5), 0), 0)
  assert.equal(H.settleHold(null, 270), 270)
  // 系統有沒有自動旋轉，內容都固定在握法的方向。
  assert.deepEqual(H.stageBox(390, 800, 90, 0), { rel: 90, w: 800, h: 390 })
  assert.deepEqual(H.stageBox(800, 390, 90, 90), { rel: 0, w: 800, h: 390 })
  assert.deepEqual(H.stageBox(800, 390, 0, 90), { rel: 270, w: 390, h: 800 })
  assert.deepEqual(H.stageBox(800, 390, 270, 90), { rel: 180, w: 800, h: 390 })
  assert.deepEqual(H.stageBox(390, 800, 0, 0), { rel: 0, w: 390, h: 800 })
  // 內容順時針轉 90 度後，螢幕上往下拖是內容的往右。
  near(H.toStage(0, 1, 90), [1, 0])
  near(H.toStage(1, 0, 90), [0, -1])
  near(H.toStage(1, 2, 0), [1, 2])
  assert.equal(H.nextHold(0), 90)
  assert.equal(H.nextHold(270), 0)
  assert.equal(H.cleanHold('45'), 0)
  console.log('✓ 手機握法：直拿與橫拿的傾斜方向、校正判斷左右、不隨系統旋轉的版面')
}
{
  const H = await import('../public/ember/play/pad-hold.js')
  // 上下搖晃：每 120 毫秒一上一下、幅度 9 m/s²
  let on = H.shaker(), t = 0, seen = []
  for (let i = 0; i < 10; i++) seen.push(on(i % 2 ? -9 : 9, (t += 120)))
  assert.deepEqual(seen.slice(0, 3), [false, false, true], '連續三下才算在搖')
  assert.ok(seen.slice(2).every(Boolean))
  assert.equal(on(0, t + 300), true, '兩下之間的空檔仍算在搖')
  assert.equal(on(0, t + 500), false, '停下不到半秒就結束')
  assert.equal(on(9, t + 600), false, '停過之後要重新搖三下')
  // 單方向的推動、慢慢傾斜、太輕的晃動都不算
  on = H.shaker(); assert.ok(![1, 2, 3, 4, 5].some((i) => on(9, i * 100)), '同方向不算')
  on = H.shaker(); assert.ok(![1, 2, 3, 4, 5, 6].some((i) => on(i % 2 ? 2 : -2, i * 100)), '太輕不算')
  on = H.shaker(); assert.ok(![1, 2, 3, 4].some((i) => on(i % 2 ? 9 : -9, i * 700)), '太慢不算')
  // 沿重力方向的分量：靜止時為零；傾斜（重力方向慢慢變）幾乎為零；上下晃才有讀數
  let v = H.vertical(null, [0, 6, 7.7]); assert.equal(v.a, 0)
  for (let i = 0; i < 60; i++) v = H.vertical(v.grav, [0.05 * i, 6, 7.7]); assert.ok(Math.abs(v.a) < 1.5, '傾斜不誤觸 ' + v.a)
  v = H.vertical([0, 6, 7.7], [0, 6 * 2, 7.7 * 2]); assert.ok(v.a > 7, '往上甩')
  v = H.vertical([0, 6, 7.7], [8, 6, 7.7]); assert.ok(Math.abs(v.a) < 1, '左右晃不算上下')
  console.log('✓ 手機詠唱：上下搖晃偵測、停下即止、傾斜與左右晃不誤觸')
  // 傳承技能的出招手勢：轉腕、前後、左右三類；上下搖晃與傾斜不算；觸發後短時間內不重複
  const flat = [0, 0, 9.8], G = () => H.gesturer()
  assert.equal(G()([0, 0, 0], flat, -300, 0, 0), 0, '順時針轉腕'); assert.equal(G()([0, 0, 0], flat, 300, 0, 0), 1, '逆時針轉腕')
  assert.equal(G()([0, 12, 0], flat, 0, 0, 0), 2, '直拿：機頂方向是前'); assert.equal(G()([0, -12, 0], flat, 0, 0, 0), 3)
  assert.equal(G()([-12, 0, 0], flat, 0, 0, 0), 4); assert.equal(G()([12, 0, 0], flat, 0, 0, 0), 5)
  assert.equal(G()([0, 12, 0], flat, 0, 90, 0) >> 1, 2, '橫拿：機身的上下變成左右'); assert.equal(G()([12, 0, 0], flat, 0, 90, 0) >> 1, 1, '橫拿：機身的左右變成前後')
  assert.equal(G()([0, 0, 14], flat, 0, 0, 0), -1, '上下搖晃是詠唱，不算出招'); assert.equal(G()([3, 3, 0], flat, 80, 0, 0), -1, '傾斜移動不算')
  const g = G(); assert.equal(g([0, 12, 0], flat, 0, 0, 1000), 2); assert.equal(g([0, -12, 0], flat, 0, 0, 1200), -1, '煞車的反向峰值不重複觸發'); assert.equal(g([0, 12, 0], flat, 0, 0, 1700), 2)
  assert.ok(H.sameGesture(2, 3) && H.sameGesture(4, 5) && H.sameGesture(0, 1) && !H.sameGesture(1, 2) && !H.sameGesture(-1, -1))
  console.log('✓ 傳承手勢：三類六種、握法換算、不和詠唱與傾斜混淆')
}
