// 燼之祭壇接進實戰：技能資料、抽選與保底、配裝、出招、冷卻、判定與存檔。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { EmberSim, JOBS, TICK } from '../public/ember/play/sim.js'
import { SKILLS, MOVES } from '../public/ember/play/legacy/skills.js'
import { build } from '../scripts/legacy-skills.mjs'
import * as rules from '../public/ember/play/legacy/rules.js'
import { COST, DUP, STEPS, SAND_PER, EPIC_PITY, LEGEND_PITY, levelOf, pull, refine, setSlot, kitOf, cleanAltar } from '../public/ember/play/legacy/altar.js'
import { emptyProfile, cleanProfile, carry, cleanPerks } from '../public/ember/play/meta.js'
import { scores, timing } from '../public/ember/play/legacy/score.js'

const lcg = (seed) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32)
const run = (s, sec) => { for (let i = 0; i < Math.round(sec / TICK); i++) s.tick() }

// ---- 資料 ----
assert.equal(readFileSync(new URL('../public/ember/play/legacy/skills.js', import.meta.url), 'utf8'), build(), 'skills.js 要和 altar.json 一致（node scripts/legacy-skills.mjs）')
assert.equal(SKILLS.length, 120)
SKILLS.forEach((s, i) => { assert.equal(s.id, i); assert.equal(s.name, scores[i].name, '編號與演出對照表一致'); assert.equal(s.active, ![1, 3, 5, 9].includes(i % 10)); assert.equal(s.n.length, 5) })
for (let j = 0; j < 12; j++) for (let t = 0; t < 4; t++) assert.ok(SKILLS.some((s) => s.job === j && s.tier === t), `${JOBS[j]} 每種品質都有招`)
assert.ok(SKILLS.filter((s) => s.active).every((s) => s.move < 6) && SKILLS.filter((s) => !s.active).every((s) => s.move >= 6), '主動招用六種出招手勢')
assert.ok(rules.covered(), '120 招都有實戰規則')

// ---- 抽選、保底、升級、燼砂 ----
{
  assert.deepEqual(COST, { one: 100, ten: 950 }, '抽價是使用者指定的')
  const p = emptyProfile(); p.points = COST.one - 1
  assert.equal(pull(p, 0, 1).ok, false, '點數不足'); assert.equal(p.points, COST.one - 1)
  p.points = 1000000
  const rand = lcg(7), seen = [0, 0, 0, 0]
  let sinceEpic = 0, sinceLegend = 0
  for (let i = 0; i < 400; i++) {
    const r = pull(p, i % 12, 10, rand); assert.ok(r.ok); assert.equal(r.results.length, 10)
    for (const x of r.results) {
      assert.equal(SKILLS[x.id].job, i % 12, '只出指定職業'); seen[x.tier]++
      sinceEpic = x.tier >= 2 ? 0 : sinceEpic + 1; sinceLegend = x.tier === 3 ? 0 : sinceLegend + 1
      assert.ok(sinceEpic < EPIC_PITY && sinceLegend < LEGEND_PITY, '保底')
    }
  }
  assert.equal(p.points, 1000000 - 400 * COST.ten)
  assert.ok(seen[0] > seen[1] && seen[1] > seen[2] && seen[2] > seen[3] && seen[3] > 0, '機率由高到低')
  assert.ok(Object.values(p.altar.own).every((xp) => xp <= STEPS[3]) && p.altar.sand > 0, '滿級後溢出轉成燼砂')
  const q = emptyProfile(); q.points = 1000
  const one = () => 0 // 永遠抽到普通的第一招
  assert.deepEqual(pull(q, 0, 1, one).results[0], { id: 1, tier: 0, isNew: true, level: 1, sand: 0 })
  assert.equal(pull(q, 0, 1, one).results[0].level, 2, '普通重複一次 10 經驗，升到二級')
  assert.equal(levelOf(0), 1); assert.equal(levelOf(STEPS[3]), 5); assert.equal(DUP.length, 4)
  assert.equal(refine(q, 1).ok, false, '燼砂不足'); q.altar.sand = SAND_PER
  assert.ok(refine(q, 1).ok); assert.equal(q.altar.sand, 0); assert.equal(q.altar.own[1], 20)
  assert.equal(refine(q, 2).ok, false, '沒取得的不能換')
  // 配裝
  assert.equal(setSlot(q, 0, 1, 1).ok, false, '不能裝到別的職業'); assert.ok(setSlot(q, 3, 0, 1).ok)
  assert.deepEqual(kitOf(q.altar), { own: { 1: 2 }, slot: { '3-0': 1 } })
  // 存檔來回，壞資料整理掉
  const back = cleanProfile(JSON.parse(JSON.stringify(q)))
  assert.deepEqual(back.altar, q.altar)
  assert.deepEqual(cleanAltar({ own: { 1: 999, 500: 3, x: 1 }, slot: { '0-0': 1, '0-1': 1, '9-0': 1, '0-0x': 1 }, sand: -5 }), { own: { 1: STEPS[3] }, slot: { '0-0': 1 }, sand: 0, epic: 0, legend: 0 })
  assert.deepEqual(cleanProfile({}).altar, { own: {}, slot: {}, sand: 0, epic: 0, legend: 0 }, '舊存檔沒有祭壇資料')
  assert.deepEqual(carry(back).kit, kitOf(q.altar)); assert.deepEqual(cleanPerks(null).kit, { own: {}, slot: {} })
  // 沒指定的組合：該職品質最高的一招
  assert.deepEqual(rules.pick({ own: { 1: 5, 8: 1, 12: 3 }, slot: {} }, 2, 0), { id: 8, lv: 1 })
  assert.deepEqual(rules.pick({ own: { 1: 5, 8: 1 }, slot: { '2-0': 1 } }, 2, 0), { id: 1, lv: 5 })
  assert.equal(rules.pick({ own: { 1: 5 }, slot: {} }, 2, 3), null, '這個職業沒有招')
}

// ---- 實戰 ----
// 快照會取走事件，另外記一份
function watch(s) { s.lgLog = []; const emit = s.emit.bind(s); s.emit = (e) => { if (e.k === 'legacy') s.lgLog.push(e); emit(e) } }
function arena(id, lv = 1, mates = 0) {
  const s = new EmberSim({ seed: 5 }), sk = SKILLS[id]
  const p = s.addPlayer('a', '', null, { kit: { own: { [id]: lv }, slot: {} } })
  for (let i = 0; i < mates; i++) s.addPlayer('m' + i)
  s.startJourney(); run(s, 2.4)
  assert.equal(s.phase, 'fight')
  p.job = sk.job; rules.equip(s, p); rules.rest(s, p)
  s.enemies = s.enemies.filter((e) => e.def.prop); s.pending = []; s.opts.invincible = true
  p.x = 0; p.z = 0; p.yaw = 0
  watch(s)
  const foe = (x, z, hp = 5000) => { const e = s.makeEnemy('imp', x, z, 0); e.state = 'chase'; e.t = 9; e.hp = e.maxHp = hp; e.stag = 99; s.enemies.push(e); return e }
  return { s, p, foe, press: () => s.setInput('a', { mx: 0, mz: 0, a: p.input.a, d: p.input.d, s: p.input.s + 1 }) }
}
const casts = (s) => s.lgLog || []
{
  // 主動：按一次只送一次事件，接觸時刻才有傷害，冷卻中按了沒用
  const { s, p, foe, press } = arena(0, 1)
  const e = foe(0, 1.5)
  press(); s.tick()
  assert.equal(casts(s).length, 1); assert.deepEqual({ ...casts(s)[0], x: 0, z: 0, yaw: 0 }, { k: 'legacy', id: 'a', skill: 0, level: 1, x: 0, z: 0, yaw: 0 })
  assert.equal(p.state, 'legacy'); assert.equal(s.snapshot().players[0].state, 'legacy')
  const snap = s.snapshot().players[0].lg
  assert.equal(snap.id, 0); assert.equal(snap.lv, 1); assert.equal(snap.max, 7); assert.ok(snap.cd > 6.9)
  run(s, timing(scores[0]).hit + 1.9); assert.equal(e.hp, 5000, '環月留鋒 2 秒後才合攏')
  run(s, 0.3); assert.equal(5000 - e.hp, Math.round(rules.UNIT * 0.9), '一級 90%')
  press(); run(s, 1); assert.equal(casts(s).length, 1, '冷卻中不能再放')
  run(s, 5); press(); run(s, 0.1); assert.equal(casts(s).length, 2, '冷卻好了可以再放')
  // 五級傷害照說明
  const b = arena(0, 5), f = b.foe(0, 1.5)
  b.press(); run(b.s, 3.2); assert.equal(5000 - f.hp, Math.round(rules.UNIT * 1.3), '五級 130%')
  // 隔著燈座打不到
  const c = arena(2, 1), g = c.foe(-2, -1.6)
  c.p.x = -2; c.p.z = 1.6; c.p.yaw = Math.PI; c.press(); run(c.s, 1.5)
  assert.equal(g.hp, 5000, '潮線不能隔著燈座傷人')
}
{
  // 沒裝、被動或不在戰鬥中：傳承鍵沒有作用
  const { s, p, press } = arena(1, 1)
  press(); run(s, 0.5); assert.equal(casts(s).length, 0, '被動招不能手動放')
  const t = new EmberSim({ seed: 1 }); const q = t.addPlayer('a'); watch(t); t.startJourney(); run(t, 2.4)
  assert.equal(q.lg, null); assert.equal(t.snapshot().players[0].lg, null)
  t.setInput('a', { mx: 0, mz: 0, a: 0, d: 0, s: 1 }); run(t, 0.5); assert.equal(casts(t).length, 0)
}
{
  // 被動：條件成立自動發動一次，內部冷卻中不重複
  const { s, p, foe } = arena(35, 1) // 貼身短槍：有敵人進入 1 公尺
  const e = foe(0, 0.8)
  run(s, 0.2)
  assert.equal(casts(s).length, 1); assert.equal(casts(s)[0].contact, true)
  assert.equal(5000 - e.hp, Math.round(rules.UNIT * 0.65))
  run(s, 3); assert.equal(casts(s).length, 1); run(s, 2.5); assert.equal(casts(s).length, 2, '冷卻 5 秒後再發動')
}
{
  // 藏鋒：收劍期間正面來的攻擊擋掉並反斬
  const { s, p, foe, press } = arena(7, 1)
  const e = foe(0, 1.2); s.opts.invincible = false
  press(); s.tick()
  assert.equal(s.hurtPlayer(p, 20, 0, 1.2), 'none'); assert.equal(p.hp, p.maxHp); assert.equal(5000 - e.hp, Math.round(rules.UNIT * 1.4))
  // 斷鞘：吃掉護盾加傷，之後一段時間拿不到護盾
  const b = arena(8, 1), f = b.foe(0, 1.4)
  b.p.shield = 20; b.p.shieldT = 10; b.press(); run(b.s, 0.6)
  assert.equal(5000 - f.hp, Math.round(rules.UNIT * (2.1 + 0.6)), '20 點盾追加 60%'); assert.equal(b.p.shield, 0)
  b.p.shield = 9; run(b.s, 0.1); assert.equal(b.p.shield, 0, '代價期間護盾留不住')
  run(b.s, 4); b.p.shield = 9; b.p.shieldT = 10; run(b.s, 0.1); assert.equal(b.p.shield, 9)
  // 喪鐘：全場受傷，之後不能普攻
  const c = arena(58, 1); const far = c.foe(5, -5), low = c.foe(-5, 3); low.hp = 1000
  c.press(); run(c.s, 1)
  assert.equal(5000 - far.hp, Math.round(rules.UNIT * 1.1)); assert.equal(1000 - low.hp, Math.round(rules.UNIT * 1.1) + Math.round(rules.UNIT * 1.2), '低於三成再受一次')
  c.s.setInput('a', { mx: 0, mz: 0, a: c.p.input.a + 1, d: 0, s: c.p.input.s }); run(c.s, 0.3); assert.notEqual(c.p.state, 'attack', '沉默中不能普攻')
  // 同心結：與隊友各得護盾
  const d = arena(50, 1, 1); const mate = d.s.players.get('m0'); mate.x = 1; mate.z = 0
  d.press(); run(d.s, 0.8); assert.equal(d.p.shield, 10); assert.equal(mate.shield, 10)
  // 緩速：凝膠瓶讓雜兵動作變慢，時間到恢復
  const g = arena(106, 1), slowed = g.foe(0, 3)
  g.press(); run(g.s, 0.8); assert.equal(rules.pace(g.s, slowed), 1 - 0.7); run(g.s, 2.2); assert.equal(rules.pace(g.s, slowed), 1)
}
{
  // 換關：冷卻歸零、延遲效果清掉；重連與途中加入照樣裝上
  const { s, p, press } = arena(0, 1)
  press(); run(s, 0.3); assert.ok(s.lgQ.length)
  s.beginStage(); assert.equal(s.lgQ.length, 0); assert.equal(p.lg.ready, 0)
  const late = s.addPlayer('z', '', null, { jobs: [0, 1], kit: { own: { 0: 3, 10: 2 }, slot: {} } })
  assert.equal(late.lg?.lv, late.job === 0 ? 3 : 2, '途中加入依抽到的職業裝上')
}
{
  // 每一招在實戰裡跑一輪都不出錯，快照可以序列化
  for (const sk of SKILLS) {
    const { s, p, foe, press } = arena(sk.id, 5, 1)
    s.opts.invincible = false; p.maxHp = p.hp = 100000
    for (const [x, z] of [[0, 1.2], [0.6, 1.6], [-0.7, 1.4], [0, 4], [2, 2]]) foe(x, z).stag = 0.5
    for (let i = 0; i < 60 * 12; i++) {
      const inp = { mx: i % 240 < 30 ? 1 : 0, mz: 0, a: p.input.a + (i % 24 === 0), d: p.input.d + (i % 200 === 100), s: p.input.s + (i % 50 === 0) }
      s.setInput('a', inp); s.tick()
      if (s.phase !== 'fight') break
    }
    assert.ok(Number.isFinite(p.x + p.z + p.hp), sk.name)
    JSON.stringify(s.snapshot())
    if (sk.active) assert.ok(casts(s).length >= 1, `${sk.name} 放得出來`)
  }
}
console.log('✓ 燼之祭壇：120 招資料、抽選保底、配裝、出招與判定通過')
