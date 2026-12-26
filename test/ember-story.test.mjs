import assert from 'node:assert/strict'
import { Scene } from 'three'
import { scenes } from '../public/ember/play/story/script.js'
import { stage } from '../public/ember/play/story/stage.js'
import { cards } from '../public/ember/play/story/ritual.js'
import { pull, emptyAltar } from '../public/ember/play/legacy/altar.js'
import { speakerAt, duration } from '../public/ember/play/story/dialogue.js'
const scene = new Scene()
assert.equal(new Set(scenes.map((s) => s.id)).size, 50)
for (const shot of scenes) {
  const brief = shot.id.endsWith('-half')
  assert.ok(brief ? shot.lines.length === 1 : new Set(shot.lines.map(([name]) => name)).size >= 2, shot.id)
  const seconds = duration(shot.id)
  shot.lines.forEach(([who, line], i) => {
    assert.ok(who && line, shot.id)
    const turn = speakerAt(shot, (i + 0.5) * seconds / shot.lines.length)
    assert.deepEqual([turn.who, turn.line, turn.index], [who, line, i])
  })
  assert.equal(speakerAt(shot, seconds + .5).index, shot.lines.length - 1)
  const view = stage(scene, shot)
  for (const t of [0, 0.24, 0.77, 1.61, 3.4, seconds / 2, seconds - 0.1]) {
    view.frame(t)
    scene.updateMatrixWorld()
    scene.traverse((o) => assert.ok(o.matrixWorld.elements.every(Number.isFinite), shot.id))
  }
  view.dispose()
  assert.equal(scene.children.length, 0)
}
const profile = { altar: emptyAltar(), points: 950 }
const { results } = pull(profile, 0, 10, () => 0.99)
const list = cards(results, {})
assert.equal(list.length, 10)
assert.equal(list[0].isNew, true)
assert.equal(list[1].prev, 1)
assert.equal(list[1].level, 3)
assert.equal(list[2].prev, 3)
assert.equal(list[2].level, 5)
assert.equal(list[3].sand, 50)
assert.equal(list[3].up, false)
console.log('✓ 50 段劇情演出、八境首領、十連跨級與溢出')

// ---------- 主線接進實戰：觸發、略過、火種取捨、分歧、結局、紀錄、多人 ----------
{
  const { EmberSim, TICK, REALMS } = await import('../public/ember/play/sim.js')
  const tale = await import('../public/ember/play/story/rules.js')
  const meta = await import('../public/ember/play/meta.js')
  const { scenes } = await import('../public/ember/play/story/script.js')
  const assert = (await import('node:assert/strict')).default
  assert.deepEqual(tale.IDS, scenes.map((s) => s.id), '規則端的分鏡 id 與 script.js 一致')
  const run = (s, sec) => { for (let i = 0; i < Math.round(sec / TICK); i++) s.tick() }
  const beats = (s) => (s.log ||= [])
  const make = (n = 1, perks) => { const s = new EmberSim({ seed: 4, story: true, manualPicks: true }); const emit = s.emit.bind(s); s.emit = (e) => { if (e.k === 'story' || e.k === 'flame') beats(s).push(e.brief ? e.id + '!' : e.id || e.key); emit(e) }; for (let i = 0; i < n; i++) s.addPlayer('p' + i, '', null, perks?.[i]); return s }
  const press = (s, id) => { const p = s.players.get(id); s.setInput(id, { mx: 0, mz: 0, a: p.input.a + 1, d: p.input.d }) }
  // 把這一關打完：清掉所有敵人直到過關流程開始
  const win = (s) => { for (let i = 0; i < 4000 && s.phase === 'fight'; i++) { for (const e of s.enemies) if (!e.def.prop) e.hp = 0; s.pending = []; s.tick() } }
  const through = (s) => { for (let i = 0; i < 40 && s.phase === 'story'; i++) run(s, tale.duration(s.story.id) + 0.1) }

  // 沒開劇情（測試預設、舊呼叫端）：流程和以前一樣
  { const s = new EmberSim({ seed: 4 }); s.addPlayer('a'); s.startJourney(); assert.equal(s.phase, 'intro'); assert.equal(s.snapshot().story, null) }

  // 開場：初醒 → 第一境進場，依對話長度播放，播完才進 intro；戰場凍結
  {
    const s = make(); s.startJourney()
    assert.equal(s.phase, 'story'); assert.deepEqual(beats(s), ['wake']); assert.deepEqual(s.snapshot().story, { id: 'wake', t: 0, dur: tale.duration('wake'), skip: [], fast: [] })
    const p = s.players.get('p0'), x = p.x
    s.setInput('p0', { mx: 1, mz: 0, a: 0, d: 0 }); run(s, 1); assert.equal(p.x, x, '過場中不能動'); assert.equal(s.enemies.filter((e) => !e.def.prop).length, 0)
    run(s, tale.duration('wake') - 0.9); assert.deepEqual(beats(s), ['wake', '1-enter'])
    run(s, tale.duration(s.story.id) + 0.1); assert.equal(s.phase, 'intro'); assert.equal(s.snapshot().story, null)
    assert.deepEqual(p.perks.story.seen, ['wake', '1-enter'])
    // 同一趟再進同一段不重播；看過的人下一趟也不播
    const again = make(1, [{ story: { seen: ['wake', '1-enter'], runs: 0 } }]); again.startJourney(); assert.equal(again.phase, 'intro')
    // 走過一趟的人：無名旅人現身
    const vet = make(1, [{ story: { seen: ['wake', '1-enter'], runs: 2 } }]); vet.startJourney(); assert.deepEqual(beats(vet), ['return'])
  }
  // 略過：太早按不算；單人按一下就跳；暫停時不前進
  {
    const s = make(); s.startJourney()
    const dodge = (id) => { const p = s.players.get(id); s.setInput(id, { mx: 0, mz: 0, a: p.input.a, d: p.input.d + 1 }) }
    dodge('p0'); run(s, 0.3); assert.equal(s.story.id, 'wake', '剛開演的連按不算略過')
    // 快轉：攻擊鍵跳到下一句，不跳過整段；最後一句再按才換下一幕
    const span = tale.duration('wake') / scenes.find((x) => x.id === 'wake').lines.length, n = Math.round(tale.duration('wake') / span)
    assert.ok(n >= 2)
    run(s, 0.4); press(s, 'p0'); s.tick(); assert.equal(s.story.id, 'wake'); assert.ok(Math.abs(s.story.t - span) < 0.05, '跳到第二句開頭')
    press(s, 'p0'); s.tick(); assert.ok(s.story.t < span + 0.1, '剛換句的連按不算')
    run(s, 0.4); assert.equal(s.fastStory('p0'), true); s.tick(); assert.ok(n === 2 ? s.story.id === '1-enter' : Math.abs(s.story.t - 2 * span) < 0.05)
    for (let i = 0; i < 10 && s.story.id === 'wake'; i++) { run(s, 0.4); press(s, 'p0'); s.tick() }
    assert.equal(s.story.id, '1-enter', '最後一句快轉＝進下一幕'); assert.equal(s.phase, 'story')
    run(s, 0.7); s.setInput('p0', { mx: 0, mz: 0, a: s.players.get('p0').input.a, d: s.players.get('p0').input.d })
    const back = make(); back.startJourney(); run(back, 0.7); { const p = back.players.get('p0'); back.setInput('p0', { mx: 0, mz: 0, a: p.input.a, d: p.input.d + 1 }) } back.tick(); assert.equal(back.story.id, '1-enter', '閃身鍵略過整段')
    dodge('p0'); s.tick(); assert.equal(s.phase, 'intro', '略過仍可用')
  }
  {
    const s = make(); s.startJourney(); run(s, 0.7); s.skipStory('p0'); s.tick(); assert.equal(s.story.id, '1-enter')
    assert.equal(s.skipStory('p0'), false, '剛換段也要等一下'); run(s, 0.7)
    s.setPaused(true, s.pauseVersion); const t = s.story.t; run(s, 3); assert.equal(s.story.t, t, '暫停凍結劇情'); s.setPaused(false, s.pauseVersion)
    assert.equal(s.skipStory('p0'), true); s.tick(); assert.equal(s.phase, 'intro')
  }
  // 多人：有人沒看過就播；要全員同意才略過；離開的人不算；快照帶進度給重連的人
  {
    const s = make(2, [{ story: { seen: tale.IDS } }, {}]); s.startJourney()
    assert.equal(s.phase, 'story', '隊上有人沒看過就播')
    run(s, 1); s.skipStory('p0'); run(s, 1); assert.equal(s.story.id, 'wake'); assert.deepEqual(s.snapshot().story.skip, ['p0'])
    assert.ok(s.snapshot().story.t > 1.9)
    // 多人快轉：要每個人都按才跳一句
    s.fastStory('p0'); s.tick(); const t0 = s.story.t; assert.deepEqual(s.snapshot().story.fast, ['p0']); run(s, 0.2); assert.ok(s.story.t < t0 + 0.3)
    s.fastStory('p1'); s.tick(); assert.ok(s.story.t > t0 + 1, '兩人都按才快轉'); assert.deepEqual(s.snapshot().story.fast, []); assert.equal(s.story.id, 'wake')
    s.removePlayer('p1'); s.tick(); assert.equal(s.story.id, '1-enter', '沒同意的人離開後就跳過')
  }
  // 整趟主線：菁英殘響、首領登場與半血、終幕、火種三選一與效果、結局；獎勵只結算一次
  const journey = (choices, perks, n = 1) => {
    const s = make(n, perks); s.startJourney(); const p = s.players.get('p0'); p.perks.jobs = [0]
    let settles = 0; const settle = s.settle.bind(s); s.settle = (x) => { settles++; settle(x) }
    const seenPhases = []
    for (let guard = 0; guard < 400 && s.phase !== 'victory'; guard++) {
      through(s)
      for (const q of s.players.values()) q.inv = s.time + 1e6 // 這裡只看劇情流程，不看戰鬥
      if (s.phase === 'intro') run(s, 2.3)
      if (s.phase === 'fight') {
        let boss = s.enemies.find((e) => e.def.boss && !e.def.shade)
        if (boss && boss.state === 'spawn') { run(s, 1); boss = s.enemies.find((e) => e.def.boss && !e.def.shade) }
        if (boss && s.realmIndex === 0 && !seenPhases.includes('half')) { seenPhases.push('half'); const hp0 = p.maxHp; boss.cores = null; s.hurtEnemy(boss, boss.hp * 0.6, null); assert.ok(beats(s).includes('1-half!'), '半血短字幕'); assert.equal(s.phase, 'fight', '半血不暫停戰鬥') }
        win(s)
      }
      if (s.phase === 'levelup') for (const q of s.players.values()) {
        if (!q.pick) continue
        if (q.pick.kind === 'flame') { const want = choices[s.realmIndex]; s.choose(q.id, tale.FLAME_KEYS.indexOf(Array.isArray(want) ? want[q.slot] : want)) } else s.choose(q.id, 0)
      }
      if (s.phase === 'levelup') s.tick()
      if (s.phase === 'clear') run(s, 2.9)
      if (s.phase === 'defeat') throw new Error(`不該落敗 ${s.realmIndex}-${s.stage} ${s.route}`)
    }
    return { s, p, settles }
  }
  {
    for (const q of [0]) void q
    const { s, p, settles } = journey(Array(8).fill('purify'))
    assert.equal(s.phase, 'victory'); assert.equal(s.ending, 'rekindle'); assert.equal(s.snapshot().ending, 'rekindle')
    assert.deepEqual(s.flames, { purify: 8, absorb: 0, leave: 0 })
    assert.equal(settles, 64, '每一關只結算一次，劇情不重複發獎'); assert.equal(s.tally.seq, 64); assert.ok(s.award && s.award.points > 0)
    const order = beats(s)
    assert.deepEqual(order.slice(0, 2), ['wake', '1-enter'])
    for (let n = 1; n <= 8; n++) {
      const i = (id) => order.indexOf(id)
      assert.ok(i(`${n}-enter`) < i(`${n}-elite`) && i(`${n}-elite`) < i(`${n}-boss`) && i(`${n}-boss`) < i(`${n}-clear`), `第 ${n} 境的順序`)
    }
    assert.equal(order.filter((x) => x === 'purify').length, 16, '每境：一次決定事件加一段結果分鏡')
    assert.equal(order[order.length - 1], 'rekindle', '最後是結局')
    assert.equal(new Set(order).size, order.filter((x) => x !== 'purify').length + 1, '分鏡不重播')
  }
  // 分歧的影響
  {
    const s = make(); s.startJourney(); through(s); const p = s.players.get('p0')
    const flame = (key) => { for (const q of s.players.values()) q.flame = key; s.flameDone = () => {}; tale.resolve(s); through(s) }
    p.hp = 10; flame('purify'); assert.equal(p.hp, 10 + Math.round(p.maxHp * tale.HEAL))
    const hp = p.maxHp; flame('leave'); assert.equal(p.maxHp, hp + tale.VIGOR)
    const def = { hp: 1000, boss: true }, before = s.enemyHealth(def)
    flame('absorb'); assert.equal(p.power, tale.POWER); assert.equal(s.enemyHealth(def), Math.round(before * (1 + tale.BOSS_HP)), '吸收後首領更耐打')
    assert.equal(s.enemyHealth({ hp: 100 }), s.enemyHealth({ hp: 100 }), '雜兵不變'); assert.deepEqual(s.flames, { purify: 1, absorb: 1, leave: 1 })
    // 多人投票：多數決，平手依淨化、留下、吸收
    const m = make(3); m.startJourney(); m.flameDone = () => {}
    const cast = (...keys) => { [...m.players.values()].forEach((q, i) => { q.flame = keys[i] }); const n = beats(m).length; tale.resolve(m); m.flameDone = () => {}; through(m); return beats(m)[n] }
    assert.equal(cast('absorb', 'absorb', 'purify'), 'absorb'); assert.equal(cast('absorb', 'leave', 'purify'), 'purify'); assert.equal(cast('absorb', 'leave', null), 'leave')
  }
  // 四種結局與隱藏結局
  {
    const E = tale.ending
    assert.equal(E({ purify: 5, absorb: 2, leave: 1 }, false), 'rekindle'); assert.equal(E({ purify: 1, absorb: 5, leave: 2 }, true), 'king'); assert.equal(E({ purify: 2, absorb: 1, leave: 5 }, true), 'release')
    assert.equal(E({ purify: 4, absorb: 0, leave: 4 }, true), 'last', '隱藏結局'); assert.equal(E({ purify: 4, absorb: 0, leave: 4 }, false), 'rekindle', '沒看過任何結局的人走不出輪迴')
    assert.equal(E({ purify: 3, absorb: 1, leave: 4 }, true), 'release', '吸收過一次就不是隱藏結局'); assert.equal(E({ purify: 3, absorb: 3, leave: 2 }, true), 'rekindle', '同數時淨化優先')
    const king = journey(Array(8).fill('absorb')); assert.equal(king.s.ending, 'king'); assert.equal(beats(king.s).at(-1), 'king')
    const mix = ['purify', 'leave', 'purify', 'leave', 'purify', 'leave', 'purify', 'leave']
    assert.equal(journey(mix).s.ending, 'rekindle'); assert.equal(journey(mix, [{ story: { endings: ['king'] } }]).s.ending, 'last')
  }
  // 劇情存檔：已讀、結局、旅途數；同一趟只記一次；壞資料整理掉
  {
    const pf = meta.emptyProfile()
    assert.equal(tale.mark(pf.story, 'wake'), true); assert.equal(tale.mark(pf.story, 'wake'), false); assert.equal(tale.mark(pf.story, 'nope'), false)
    assert.equal(tale.finish(pf.story, 'j1', 'king'), true); assert.equal(tale.finish(pf.story, 'j1', 'king'), false, '同一趟不重複記'); assert.equal(tale.finish(pf.story, 'j2', null), true)
    assert.deepEqual(pf.story, { seen: ['wake'], endings: ['king'], runs: 2, last: 'j2' })
    assert.deepEqual(meta.cleanProfile(JSON.parse(JSON.stringify(pf))).story, pf.story); assert.deepEqual(meta.carry(pf).story, pf.story)
    assert.deepEqual(meta.cleanProfile({ story: { seen: ['wake', 'x', 'wake', 5], endings: ['last', 'wake'], runs: -3 } }).story, { seen: ['wake'], endings: ['last'], runs: 0, last: '' })
    assert.deepEqual(meta.cleanProfile({}).story, tale.emptyStory(), '舊存檔沒有劇情紀錄')
  }
  console.log('✓ 主線劇情：觸發順序、略過與多人同意、火種取捨與分歧、四結局與隱藏結局、紀錄、獎勵不重複')
}
