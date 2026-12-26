// 連線畫面平滑：快照內插與自己的走動預測（public/ember/play/net-smooth.js）
import assert from 'node:assert/strict'
import { smoother, predictor, INTERP_DELAY } from '../public/ember/play/net-smooth.js'
import { EmberSim, TICK, resolve, useWorld, PLAYER_R } from '../public/ember/play/sim.js'

const { hypot, abs } = Math
// ---------- 內插 ----------
{
  // 敵人以每秒 3 公尺等速前進；快照 30 Hz，但到達時間抖動 ±12 毫秒，偶爾掉一包
  const s = smoother(), speed = 3, snap = (t) => ({ time: t, phase: 'fight', players: [], enemies: [{ id: 1, x: speed * t, z: 0, yaw: 0 }] })
  let rnd = 7; const rand = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647)
  const arrivals = []
  for (let i = 0; i < 120; i++) if (i % 17 !== 5) arrivals.push([i / 30 + 0.04 + (rand() - 0.5) * 0.024, i / 30])
  let next = 0, prev = null, worstStep = 0, worstErr = 0
  for (let f = 0; f < 60 * 3.8; f++) {
    const now = f / 60
    while (next < arrivals.length && arrivals[next][0] <= now) { s.push(snap(arrivals[next][1]), arrivals[next][0]); next++ }
    const t = s.tick(now, 1 / 60), q = s.at('e', 1, t)
    if (!q || now < 0.5) continue
    if (prev !== null) { const step = q.x - prev; assert.ok(step > -1e-9, `畫面不能倒退（${step}）`); worstStep = Math.max(worstStep, abs(step - speed / 60)) }
    prev = q.x
    worstErr = Math.max(worstErr, abs(q.x - speed * (now - 0.04 - INTERP_DELAY)))
  }
  assert.ok(worstStep < 0.03, `每幀位移應接近等速，最大偏差 ${worstStep.toFixed(4)}（直接畫快照會在 0 與 0.1 之間跳）`)
  assert.ok(worstErr < 0.12, `位置應貼近延遲後的真實位置，最大誤差 ${worstErr.toFixed(3)}`)
  // 瞬移（換關、傳送）不內插；暫停或過場時時間不前進
  const k = smoother()
  k.push({ time: 1, phase: 'fight', players: [{ id: 'a', x: 0, z: 0, yaw: 0 }], enemies: [] }, 0)
  k.push({ time: 1.033, phase: 'fight', players: [{ id: 'a', x: 9, z: 0, yaw: 3 }], enemies: [] }, 0.033)
  assert.equal(k.at('p', 'a', 1.01).x, 9, '瞬移直接到位')
  const st = { time: 1.066, phase: 'fight', paused: true, players: [{ id: 'a', x: 9, z: 0, yaw: 3 }, { id: 'b', x: 1, z: 1, yaw: 0 }], enemies: [] }
  k.push(st, 0.066); const t0 = k.tick(0.07, 1 / 60); assert.equal(k.tick(0.5, 1 / 60), t0, '暫停時畫面時間不動')
  const v = k.view(st, t0, 'b'); assert.equal(v.players[1], st.players[1], '自己不經內插'); assert.notEqual(v.players[0], st.players[0]); assert.equal(v.time, st.time)
  k.push({ ...st, players: [st.players[1]] }, 0.1); assert.equal(k.at('p', 'a', 1), null, '離開的人清掉紀錄')
  console.log(`✓ 內插：抖動與掉包下每幀位移穩定（偏差 ${worstStep.toFixed(4)} 公尺）、不倒退、瞬移不拖影、暫停凍結`)
}

// ---------- 走動預測 ----------
{
  // 真的跑一份模擬當伺服器；輸入晚 lat/2 到、快照 30 Hz 且晚 lat/2 到
  const run = (lat, script, seconds) => {
    const sim = new EmberSim({ seed: 5 }); sim.addPlayer('me'); sim.startJourney()
    for (let i = 0; i < 200 && sim.phase !== 'fight'; i++) sim.tick()
    for (const e of sim.enemies) e.hp = 0; sim.pending = []; sim.enemies = []
    const me = sim.players.get('me'); me.inv = 1e9; me.x = 0; me.z = 3; me.yaw = 0; me.vx = me.vz = 0
    useWorld(sim.realmIndex, sim.stage)
    const pred = predictor({ resolve, radius: PLAYER_R })
    const toServer = [], toClient = [], truth = [], out = []
    let seen = null, seenAt = 0
    for (let f = 0; f < seconds * 60; f++) {
      const now = f / 60, inp = { mx: 0, mz: 0, a: 0, d: 0, ...script(now) }
      toServer.push([now + lat / 2, inp])
      while (toServer.length && toServer[0][0] <= now) sim.setInput('me', toServer.shift()[1])
      sim.enemies = []; sim.pending = []; sim.phase = 'fight'; sim.gap = 0
      sim.tick(); sim.events.length = 0
      truth.push({ x: me.x, z: me.z })
      if (f % 2 === 0) toClient.push([now + lat / 2, sim.snapshot().players[0]])
      while (toClient.length && toClient[0][0] <= now) { seen = toClient.shift()[1]; seenAt = now }
      if (!seen) continue
      const p = pred.update(seen, inp, 1 / 60, lat + 0.02 + (now - seenAt))
      out.push({ f, now, x: p.x, z: p.z, yaw: p.yaw, sx: seen.x, sz: seen.z, ms: seen.ms })
    }
    return { out, truth, me }
  }
  for (const lat of [0.04, 0.12, 0.25]) {
    // 0.5 秒起往右走，2.5 秒停下
    const { out, truth } = run(lat, (t) => (t >= 0.5 && t < 2.5 ? { mx: 1 } : {}), 4)
    const at = (t) => out.find((o) => o.now >= t)
    assert.ok(at(0.4).ms > 0, '站著時快照帶走動速度')
    // 反應：按下後 0.1 秒內預測位置就動了，伺服器快照此時還沒動（延遲夠大時）
    const quick = at(0.6)
    assert.ok(quick.x > 0.15, `按下方向 0.1 秒後應已移動（延遲 ${lat}）：${quick.x.toFixed(3)}`)
    if (lat >= 0.12) assert.ok(quick.x - quick.sx > 0.1, '預測領先伺服器快照')
    // 穩定走動：預測位置貼近「伺服器之後會到的位置」，而且每幀位移平順
    let worst = 0, jerk = 0
    for (const o of out) {
      if (o.now < 1 || o.now > 1.6) continue // 這段路上沒有障礙
      const future = truth[Math.min(truth.length - 1, o.f + Math.round(lat / 2 * 60))] // 現在的輸入半個來回後才到伺服器
      worst = Math.max(worst, hypot(o.x - future.x, o.z - future.z))
      const prev = out[out.indexOf(o) - 1]; jerk = Math.max(jerk, abs((o.x - prev.x) - (truth[o.f].x - truth[o.f - 1].x)))
    }
    assert.ok(worst < 0.15, `走動中預測誤差 ${worst.toFixed(3)}（延遲 ${lat}）`)
    assert.ok(jerk < 0.02, `每幀位移應平順，偏差 ${jerk.toFixed(4)}`)
    // 停下後收斂到伺服器位置，不來回彈
    const end = out[out.length - 1]
    assert.ok(hypot(end.x - end.sx, end.z - end.sz) < 0.02, `停下後收斂（差 ${hypot(end.x - end.sx, end.z - end.sz).toFixed(3)}）`)
    const stop = out.filter((o) => o.now > 2.5), peak = Math.max(...stop.map((o) => o.x))
    assert.ok(peak - end.x < 0.12, `停下時回彈 ${(peak - end.x).toFixed(3)} 公尺以內`)
  }
  // 八方向與體感方向和模擬一致；撞牆不會穿過去
  {
    const { out, truth } = run(0.12, (t) => (t < 3 ? { mx: 0.6, mz: -0.9 } : {}), 4.5), end = out[out.length - 1], real = truth[truth.length - 1]
    assert.ok(hypot(end.x - real.x, end.z - real.z) < 0.03, '斜走後和伺服器一致')
    const tilt = run(0.12, (t) => (t < 2 ? { mx: 0.35, mz: 0.2, tilt: true } : {}), 3.5), te = tilt.out[tilt.out.length - 1], tr = tilt.truth[tilt.truth.length - 1]
    assert.ok(hypot(te.x - tr.x, te.z - tr.z) < 0.03, '體感的連續方向也一致')
    const wall = run(0.2, () => ({ mz: 1 }), 6)
    const maxZ = Math.max(...wall.out.map((o) => o.z)), realZ = Math.max(...wall.truth.map((o) => o.z))
    assert.ok(maxZ <= realZ + 0.05, `預測不會走出場地邊界（${maxZ.toFixed(2)} 對 ${realZ.toFixed(2)}）`)
  }
  // 不能自由走動時（出手中）不預測：快照 ms 為 0，位置跟伺服器
  {
    const { out } = run(0.12, (t) => ({ mx: 1, a: t > 1 ? Math.floor((t - 1) * 4) + 1 : 0, ah: t > 1 }), 3)
    const busy = out.filter((o) => o.now > 1.6 && o.ms === 0)
    assert.ok(busy.length > 10, '出手時快照的走動速度為 0')
    for (const o of busy.slice(8)) assert.ok(hypot(o.x - o.sx, o.z - o.sz) < 0.35, `出手中貼著伺服器位置（${hypot(o.x - o.sx, o.z - o.sz).toFixed(2)}）`)
  }
  console.log('✓ 走動預測：按下即動、穩定時貼近伺服器未來位置、停下收斂不回彈、方向規則與碰撞和模擬一致、出手時不預測')
}
