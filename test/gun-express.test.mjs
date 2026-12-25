// 《手機神槍手》劇情過場與夜班快線：選片 / 略過 / 重連對時、三區 + 首領的組裝、兩次改裝、六種能力、五隻首領各自成戰
// 執行：node test/gun-express.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GunGame } from '../server/gun.js';
import { BEAT, FIELD, RAIL_TYPES, worldToScreen, weakWorld, enemyCenter, propTarget, shotAt, bastionOpen, DODGE_TOL, ATTACK_GAP } from '../public/gun/rail-shared.js';
import { LEVELS, LEVEL_COUNT, pathOf, ACTION, FORK, ECHO, PUNCH, PEACOCK, EXPRESS, EX_IDS, expressId, expressSpec, expressLevel, zoneTurns, levelOf } from '../public/gun/rail-levels.js';
import { poseAt, SEG } from '../public/gun/rail-path.js';
import { expressPlan, expressLevelId, badgePos, expressOn } from '../server/gun-rail-express.js';
import { screenRay } from '../public/gun/rail-shared.js';

const DT = 1 / 120;
const toAim = (x, y) => [x / (FIELD.w / 2) - 1, y / (FIELD.h / 2) - 1];
const aimAtWorld = (p) => { const s = worldToScreen(p); return toAim(s.x, s.y); };
let seq = 1e6;
const newRun = (opt = {}, two = false, gopt = {}) => { const g = new GunGame({ seed: 1, story: false, ...gopt }); g.setConnected('A', true); if (two) g.setConnected('B', true); g.start('express', opt); return g; };
const collect = (g, log) => { const ids = (log.ids ||= new Set()); for (const e of g.events) if (!ids.has(e.id)) { ids.add(e.id); log.push(e); } };
const evs = (log, k) => log.filter((e) => e.k === k);
const act = (g, side, k) => g.act(side, { k, seq: ++seq, t: seq * 16 });
const ready = (g, side) => { const p = g.players[side]; p.cd = 0; if (p.ammo === 0) { g.reload(side, 'up'); g.reload(side, 'done'); } };
const shoot = (g, side, w) => { ready(g, side); return g.fire(side, ...aimAtWorld(w)); };
const panel = (g, pred) => g.rail.props.find((x) => x.state === 'idle' && pred(x));
const hitPanel = (g, side, pred) => { const p = panel(g, pred); assert.ok(p, '牌在場上'); return shoot(g, side, propTarget(p, g.lt)); };

// 會玩的機器人。o.pick(i) → 'L' | 'R' | null（不選）；o.echo = 'solve'（預設）| 'none' | 'wrong1'（每組先射錯一次）
// o.hazard = false 不跳不蹲；o.core = false 不打核心；o.cut = false 不截斷；o.dodge = false 不閃
function bot(g, side, o = {}) {
  const p = g.players[side], R = g.rail, lt = g.lt, beat = lt / BEAT; if (!p.connected) return;
  if (o.hazard !== false) { const hz = R.hazards.find((x) => !x.done && x.at - lt < 0.55); if (hz && !(p.act && lt < p.act.at + ACTION.len)) act(g, side, hz.act); }
  if (o.dodge !== false) {
    const threats = R.shots.filter((s) => !s.done && s.target === side && s.as - lt < 1.2);
    const B0 = R.boss, crush = B0 && B0.crush && lt < B0.crush.at + PUNCH.crushHit + 0.1 ? PUNCH.crushSafe[g.humans > 1 ? 1 : 0] + 0.15 : 0;
    const bad = (x) => Math.abs(x) < crush || threats.some((s) => Math.abs(x - s.to[0]) < DODGE_TOL[s.kind] + 0.12);
    let want = p.want ?? 0; if (bad(p.base + want * p.range)) { const c = [-0.95, -0.6, -0.3, 0, 0.3, 0.6, 0.95].filter((q) => !bad(p.base + q * p.range)).sort((a, b) => Math.abs(a - p.pos) - Math.abs(b - p.pos)); if (c.length) want = c[0]; }
    p.want = want; g.slide(side, { p: want, seq: ++seq, t: seq * 16 });
  }
  if (p.cd > 0 || o.shoot === false) return;
  if (p.ammo === 0) { g.reload(side, 'up'); g.reload(side, 'done'); return; }
  const U = g.snapshot().surge;
  if (U.draft) { if (!U.draft.done && U.draft.pick[side] == null && g.time > (g.rail.ex.draft.t0 + (o.draftWait ?? 0.5)) && o.card !== null) { const i = typeof o.card === 'function' ? o.card(U.draft, side) : o.card ?? 0; if (i == null) return; if (U.draft.duo) g.draftPick(side, i); else g.fire(side, ...aimAtWorld(badgePos(i))); } return; }
  if (U.fork) { const pk = o.pick ? o.pick(U.fork.i) : 'L'; if (pk && lt > U.fork.t0 + 0.6) { const pr = panel(g, (x) => x.fork === U.fork.i && (x.kind === 'express') === (pk === 'R')); if (pr) return void g.fire(side, ...aimAtWorld(propTarget(pr, lt))); } }
  const E = U.echo;
  if (E && E.open && E.done == null && o.echo !== 'none' && lt < E.t0 + ECHO.close - 0.2) {
    const st = (g.botEcho ||= {}); let want = E.seq[E.step];
    if (o.echo === 'wrong1' && st[E.id] !== 1) { st[E.id] = 1; want = (want + 1) % 3; }
    const pr = panel(g, (x) => x.panel === want + 1 && ECHO.kinds.includes(x.kind)); if (pr) return void g.fire(side, ...aimAtWorld(propTarget(pr, lt)));
  }
  const cut = o.cut !== false && panel(g, (x) => x.cut && U.props.find((q) => q.id === x.id)?.live); if (cut && lt > cut.t0 + 0.4) return void g.fire(side, ...aimAtWorld(propTarget(cut, lt)));
  const tor = R.shots.find((x) => !x.done && x.target === 'skiff' && lt > x.fs + 0.2); if (tor) return void g.fire(side, ...aimAtWorld(shotAt(tor, beat)));
  const pr3 = (g.level < 4 || g.level >= 100) && o.props !== false && R.props.find((x) => x.state === 'idle' && !x.panel && !x.cut && U.props.find((q) => q.id === x.id)?.live && (x.pos ? lt >= x.t0 + 0.1 && lt < x.t1 : lt >= x.at - 0.4 && lt <= x.at + 2.5)); if (pr3) return void g.fire(side, ...aimAtWorld(propTarget(pr3, lt)));
  const t = o.core !== false && U.boss?.targets[0]; if (t) return void g.fire(side, ...aimAtWorld(t.w));
  const e = g.enemies.find((x) => !x.cross && beat >= x.cb - 1 && beat < x.lb && (!RAIL_TYPES[x.type].armor || bastionOpen(x, lt))); if (e) g.fire(side, ...aimAtWorld(weakWorld(e.type, e.pos)));
}
function play(g, o = {}, until = Infinity, log = []) { let k = 0; while (g.phase === 'playing' && g.lt < until - 1e-9 && k++ < 120 * 260) { g.update(DT); collect(g, log); bot(g, 'A', o.A || o); if (g.players.B.connected) bot(g, 'B', o.B || o); if (o.tick) o.tick(g, log); } return log; }


const MAG = 8, Z = EXPRESS.zoneSec;
const ok = (name) => console.log(`✓ ${name}`);
const storyGame = (two = false, gopt = {}) => { const g = new GunGame({ seed: 1, ...gopt }); g.setConnected('A', true); if (two) g.setConnected('B', true); return g; };
const press = (g, side, pred) => { const b = g.buttons.find(pred); assert.ok(b, '按鈕在場上'); g.players[side].cd = 0; g.players[side].ammo = 8; g.players[side].reloading = false; return g.fire(side, ...toAim(b.x, b.y)); };
const tick = (g, sec, log) => { for (let i = 0; i < Math.round(sec * 120); i++) { g.update(DT); if (log) collect(g, log); } };
const lv = (n) => (b) => b.mode === 'rail' && b.level === n;
// 跑到下一次改裝選擇出現為止（選擇中關卡時間不走，不能用秒數當終點）
const toDraft = (g, log = []) => { let k = 0; while (g.phase === 'playing' && (!g.rail.ex.draft || g.rail.ex.draft.seen) && k++ < 120 * 120) { g.update(DT); collect(g, log); if (g.rail.ex.draft?.seen) continue; if (g.rail.ex.draft) break; bot(g, 'A', { card: null }); if (g.players.B.connected) bot(g, 'B', { card: null }); } if (g.rail.ex.draft) g.rail.ex.draft.seen = true; return g.rail.ex.draft; };

// ============ A. 劇情過場 ============
// A1. 開場：只有從大廳正式開第一關才播；單 / 雙人分支；播放中不收射擊；不計入關卡時間
{
  const g = storyGame(), log = [];
  press(g, 'A', lv(1));
  assert.deepEqual([g.phase, g.story.key, g.story.dur, g.snapshot().story.ev], ['lobby', '00-depart-solo', 10, 'intro']);
  assert.equal(g.buttons.length, 0, '過場中沒有靶');
  assert.equal(g.fire('A', 0, 0).ok, false, '過場中不收射擊');
  assert.equal(g.act('A', { k: 'jump', seq: ++seq, t: 1 }), false, '過場中不收體感動作');
  tick(g, 4, log);
  assert.ok(Math.abs(g.snapshot().story.at - 4) < 0.02, '重連的顯示端拿到目前秒數');
  tick(g, 5.9, log); assert.equal(g.phase, 'lobby');
  tick(g, 0.2, log);
  assert.deepEqual([g.phase, g.mode, g.level, g.story, g.snapshot().story], ['playing', 'rail', 1, null, null], '播完才出發，結束後不重播');
  assert.ok(g.lt < 0.2, '開場不計入關卡時間');
  assert.equal(evs(log, 'story').length, 1); assert.equal(evs(log, 'storyend')[0].reason, 'end');
  const d = storyGame(true); press(d, 'A', lv(1));
  assert.equal(d.story.key, '00-depart-duo', '雙人用雙人版');
  d.setConnected('B', false); tick(d, 1);
  assert.equal(d.story.key, '00-depart-duo', '開播後有人斷線也不換片');
  for (const [name, make] of [['直接選第三關', (x) => press(x, 'A', lv(3))], ['無限守線', (x) => press(x, 'A', (b) => b.mode === 'endless')], ['練習', (x) => { x.practice = true; press(x, 'A', lv(1)); }]]) {
    const x = storyGame(); make(x); assert.equal(x.story, null, `${name}不播開場`); assert.equal(x.phase, 'playing');
  }
  ok('開場：單 / 雙人分支、播完才出發、不計入關卡時間、其他入口不播');
}
// A2. 略過：單人一按；雙人要目前連線的兩人都同意；重複按不重複算
{
  const g = storyGame(); press(g, 'A', lv(1)); tick(g, 2);
  assert.equal(g.skipStory('B'), false, '沒連線的人不能略過');
  assert.equal(g.skipStory('A'), true); assert.deepEqual([g.story, g.phase, g.level], [null, 'playing', 1]);
  const d = storyGame(true), log = []; press(d, 'A', lv(1)); tick(d, 1, log);
  assert.equal(d.skipStory('A'), true); assert.equal(d.skipStory('A'), false, '同一人只算一次');
  assert.ok(d.story && d.snapshot().story.skip.A && !d.snapshot().story.skip.B, '還差一人');
  assert.equal(d.skipStory('B'), true); assert.equal(d.phase, 'playing');
  const e = storyGame(true); press(e, 'A', lv(1)); tick(e, 1); e.setConnected('B', false);
  assert.equal(e.skipStory('A'), true); assert.equal(e.phase, 'playing', '另一位斷線：剩下的人按就略過');
  const f = storyGame(); press(f, 'A', lv(1)); tick(f, 1); f.endStory('fail');
  assert.deepEqual([f.phase, f.level], ['playing', 1], '影片載入失敗：直接出發');
  ok('略過：單人一按、雙人都同意、斷線者不計、載入失敗直接出發');
}
// A3. 五關尾聲：首領一倒立刻接片（不等四秒）、後端四秒照跑、結算等片子結束、分數不重算
const ENDING = { 1: ['01-skiff', 8], 3: ['03-passengers', 9], 4: ['04-echo', 8] };
function clearLevel(level, two, o = {}, cells) {
  const g = storyGame(two), log = [];
  g.start('rail', { level, cells: o.cells });
  let at = null, score = null;
  play(g, { ...o, tick: () => { if (cells != null && g.rail.skiff && g.rail.deadAt == null) g.rail.skiff.cells = cells; if (g.story && at == null) { at = g.lt; score = g.totalScore; } } }, Infinity, log);
  return { g, log, at, score };
}
for (const n of [1, 3, 4]) {
  const { g, log, at } = clearLevel(n, false);
  assert.equal(g.result, 'clear', `第 ${n} 關通關`);
  const st = evs(log, 'story')[0], down = evs(log, 'bossdown')[0];
  assert.deepEqual([st.key, g.story.dur], ENDING[n]);
  assert.ok(Math.abs(st.at - down.at) < 1e-6 && Math.abs(at - g.rail.deadAt) < 0.02, '擊破的同一刻開播，不等四秒');
  assert.ok(Math.abs(g.lt - (g.rail.deadAt + 4)) < 0.02 && g.phase === 'over', '後端四秒進站照跑');
  assert.ok(g.story && g.buttons.length === 0, '片子沒播完：結算的靶還不出現');
  const score = g.totalScore; tick(g, ENDING[n][1] - 4 + 0.1);
  assert.equal(g.story, null); assert.ok(g.buttons.length > 0 && g.buttons[0].locked, '播完才露出結算，防誤觸重新起算');
  assert.equal(g.totalScore, score, '分數不重算');
  if (n === 1) {                                                                // 結算後重跑第一關：不再播開場
    tick(g, 2.2); press(g, 'A', (b) => b.mode === 'rail' && b.level === 1);
    assert.deepEqual([g.phase, g.story], ['playing', null], '重試不重播開場');
  }
}
ok('尾聲 01 / 03 / 04：擊破即播、四秒進站照跑、結算等片尾、分數不重算、重試不重播');
// A4. 第二關依勝利當下的艇電量選 0～3；第五關依出發時的人數
for (const c of [0, 1, 2, 3]) {
  const { g, log } = clearLevel(2, false, {}, c);
  assert.equal(g.result, 'clear'); assert.equal(evs(log, 'story')[0].key, `02-charge-${c}`, `剩 ${c} 格電`);
}
{
  const a = clearLevel(5, false); assert.equal(evs(a.log, 'story')[0].key, '05-home-solo'); assert.equal(a.g.story.dur, 16);
  const b = clearLevel(5, true, { tick: null }); assert.equal(evs(b.log, 'story')[0].key, '05-home-duo');
  const g = storyGame(true), log = []; g.start('rail', { level: 5 });
  play(g, {}, 100, log); g.setConnected('B', false); play(g, {}, Infinity, log);
  assert.equal(evs(log, 'story')[0].key, '05-home-duo', '中途斷線：照出發時的人數');
  ok('尾聲分支：02 依艇電量 0～3、05 依出發人數（斷線不換）');
}
// A5. 略過尾聲時後端還在進站：片子收掉、等四秒到才結算；失敗 / 再戰首領 / 練習不播
{
  const g = storyGame(), log = []; g.start('rail', { level: 4 });
  play(g, { tick: () => { if (g.story && g.lt > g.rail.deadAt + 1 && g.phase === 'playing') g.skipStory('A'); } }, Infinity, log);
  assert.equal(evs(log, 'storyend')[0].reason, 'skip');
  assert.ok(evs(log, 'storyend')[0].at < evs(log, 'bossdown')[0].at + 1.2 && g.phase === 'over' && g.story == null && g.buttons.length > 0, '略過後等四秒到才結算');
  const f = storyGame(), flog = []; f.start('rail', { level: 4 }); play(f, { core: false, cut: false }, Infinity, flog);
  assert.deepEqual([f.result, evs(flog, 'story').length], ['fail', 0], '逾時失敗不播');
  tick(f, 2.2); press(f, 'A', (b) => b.mode === 'railboss'); const rlog = []; play(f, {}, Infinity, rlog);
  assert.deepEqual([f.result, evs(rlog, 'story').length], ['clear', 0], '再戰首領不播');
  const p = storyGame(), plog = []; p.practice = true; p.start('rail', { level: 4 }); play(p, {}, Infinity, plog);
  assert.deepEqual([p.result, evs(plog, 'story').length], ['clear', 0], '練習不播');
  ok('尾聲：進站中略過、失敗 / 再戰 / 練習不播');
}
// A6. 素材：11 支影片都在，長度對得上
for (const k of ['00-depart-solo', '00-depart-duo', '01-skiff', '02-charge-0', '02-charge-1', '02-charge-2', '02-charge-3', '03-passengers', '04-echo', '05-home-solo', '05-home-duo']) assert.ok(fs.statSync(`public/assets/gun/market3d/story/${k}.mp4`).size > 1e5, `${k}.mp4`);
ok('11 支劇情影片都在');

// ============ B. 夜班快線 ============
// B1. 組裝：300 種（區域排列 × 首領）都要接得起來
{
  let n = 0;
  for (let id = 100; id < 400; id++) {
    const L = levelOf(id), sp = expressSpec(id), path = pathOf(id); n++;
    assert.equal(expressId(sp.zones, sp.boss), id); assert.equal(new Set(sp.zones).size, 3, '三區不重複');
    assert.deepEqual(L.express, sp);
    for (let z = 0; z < 3; z++) { assert.equal(L.turnOf(z * 30), 'S'); assert.equal(L.turnOf(z * 30 + 29), 'S', '每區頭尾各一段直線'); assert.ok(Math.abs(path.segs[(z + 1) * 30].h) < 1e-9, '區界朝向回正（彎道成組）'); }
    for (let i = 90; i < 130; i++) assert.equal(L.turnOf(i), 'S', '首領與進站用直道');
    if (id % 7 === 0) for (let i = 1; i < 130; i++) { const a = poseAt(path, i * SEG - 1e-7), b = poseAt(path, i * SEG + 1e-7); assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 1e-6 && Math.abs(a.h - b.h) < 1e-6, '接縫連續'); }
    for (const e of L.enemies) { const z = Math.floor(e.sb * BEAT / Z), end = (e.atk ? e.ab : e.cb) * BEAT; assert.ok(e.sb * BEAT >= z * Z && end <= z * Z + Z - EXPRESS.quiet + 1e-9, '每區最後三秒不開火，尾段預警不跨區'); assert.equal(e.zl, sp.zones[z]); }
    for (const h of L.hazards) { assert.ok(h.at % Z <= Z - 4, '區尾沒有障礙'); for (const e of L.enemies) if (e.atk) assert.ok(Math.abs(e.ab * BEAT - h.at) >= ATTACK_GAP - 1e-9, '障礙與攻擊抵達仍然錯開'); }
    for (const p of L.props) assert.ok(p.at % Z + 2.5 <= Z - EXPRESS.quiet + 1e-9);
    assert.equal(L.routeSec, 180); assert.equal(L.fightAt, 182); assert.equal(L.deadline - L.fightAt, LEVELS[sp.boss].deadline - LEVELS[sp.boss].fightAt, '首領時間限制照原關');
    assert.equal(L.forks.length, sp.zones.includes(4) ? 1 : 0, '都會只留第一次分流');
    if (sp.zones.includes(4)) { const o = sp.zones.indexOf(4) * Z; assert.equal(L.forks[0].at, o + FORK.at[0]); assert.ok(L.drops.some((d) => d.at === o + 46 && d.refill), '46 秒改成直線補給'); }
    if (sp.zones.includes(5)) { const o = sp.zones.indexOf(5) * Z; assert.deepEqual(L.echoAt, [o + ECHO.at[0], o + ECHO.at[1]], '核心保留 48 秒那組解碼'); assert.ok(!L.hazards.some((h) => h.at === o + 60) && !L.enemies.some((e) => e.zl === 5 && e.atk && e.ab * BEAT > o + 57), '58 秒攻擊與 60 秒障礙移除'); }
    for (const f of [...L.files, ...L.enemyFiles, ...L.bendFiles]) assert.ok(fs.existsSync(`public/assets/gun/market3d/${f}.glb`), `${f}.glb`);
    for (let i = 0; i < 125; i++) for (const pk of ['L', 'R']) { const k = L.segmentKind(i, Infinity, [pk]); const a = L.segAsset(k); if (a) assert.ok(fs.existsSync(`public/assets/gun/market3d/${a}.glb`), a); else assert.ok(fs.existsSync(`public/assets/gun/market3d/scene/${k}.glb`) || sp.zones.includes(1) || sp.boss === 1, `第一關佈景 ${k}`); }
  }
  assert.equal(n, 300);
  for (const id of EX_IDS) for (const f of [`card/${id}.svg`, `card/${id}.glb`, `icon/${id}.svg`, `fx/${id}.glb`, `sound/${id}.wav`]) assert.ok(fs.existsSync(`public/assets/gun/market3d/express/${f}`), f);
  for (const f of ['ui/gantry.glb', 'sound/select.wav', 'sound/depart.wav', ...['market', 'skyway', 'foundry', 'metro', 'nexus'].map((k) => `icon/zone-${k}.svg`)]) assert.ok(fs.existsSync(`public/assets/gun/market3d/express/${f}`), f);
  ok('組裝：300 種路線的區界、彎道、末三秒停火、障礙間隔、分流 / 解碼收尾、素材');
}
// B2. 解鎖與入口；種子可重現；固定路線
{
  const g = storyGame(false, { story: false });
  assert.ok(!g.buttons.some((b) => b.mode === 'express'), '沒破關前沒有快線');
  g.cleared = 4; assert.ok(!g.expressOpen); g.cleared = 5; assert.ok(g.buttons.some((b) => b.mode === 'express'), '五關全破：大廳出現夜班快線');
  const u = storyGame(false, { story: false }); u.unlocked = true; assert.ok(u.buttons.some((b) => b.mode === 'express'), '顯示端帶著解鎖紀錄');
  u.practice = true; assert.ok(!u.buttons.some((b) => b.mode === 'express'), '練習模式不開快線');
  assert.deepEqual(expressPlan(7, true), { seed: 7, zones: [1, 2, 4], boss: 4 }, '固定路線：夜市 → 高架 → 都會 → 千眼調度長');
  const seen = new Set();
  for (let s = 1; s <= 200; s++) { const a = expressPlan(s), b = expressPlan(s); assert.deepEqual(a, b); assert.equal(new Set(a.zones).size, 3); assert.ok(a.boss >= 1 && a.boss <= 5); seen.add(expressLevelId(a)); }
  assert.ok(seen.size > 100, '不同種子抽出不同班次');
  const run = (seed) => { const x = newRun({ seed }), log = []; play(x, {}, Infinity, log); return [x.level, x.result, x.totalScore, x.hp, JSON.stringify(x.rail.ex.log), evs(log, 'draft').length, log.length]; };
  assert.deepEqual(run(20261225), run(20261225), '同一個種子：路線、改裝選項、整局結果完全一樣');
  assert.notDeepEqual(run(20261225).slice(0, 1), run(3).slice(0, 1));
  ok('解鎖入口、固定路線、種子重現');
}
// B3. 固定路線單人整班：區界、兩次改裝（暫停時鐘、免費補彈、不重複、不能重選）、清場、首領前整備、結算
{
  const g = newRun({ fixed: true }), log = [];
  assert.deepEqual([g.level, g.rail.L.express.zones, g.rail.L.express.boss], [expressId([1, 2, 4], 4), [1, 2, 4], 4]);
  assert.deepEqual(g.players.A.ex.own, []);
  const at = {}; let frozen = 0, pauseSec = 0, optsSeen = [], lastLt = g.lt;
  play(g, { draftWait: 1.5, tick: () => {
    const R = g.rail, d = R.ex.draft;
    if (d) { pauseSec += DT; if (g.lt !== R.ex.zone * Z) frozen++; if (!at[`d${d.n}`]) { at[`d${d.n}`] = true; optsSeen.push([...d.opts.A]); assert.equal(g.players.A.ammo, MAG, '改裝時免費補滿'); assert.deepEqual([g.enemies.length, R.shots.length, R.tokens.length, R.rockets.length], [0, 0, 0, 0], '區界清場：不帶投射物與敵人過區'); assert.ok(R.props.every((p) => p.state !== 'idle' || p.at >= R.ex.zone * Z), '上一區的機關收掉'); } }
    assert.ok(g.lt >= lastLt, '時間不倒退'); lastLt = g.lt;
  } }, Infinity, log);
  assert.deepEqual([g.phase, g.result], ['over', 'clear']);
  assert.deepEqual(evs(log, 'zone').map((e) => [e.lt, e.zone, e.lv, e.boss]), [[60, 1, 2, null], [120, 2, 4, null], [180, 3, null, 4]]);
  assert.equal(frozen, 0, '改裝選擇中里程與戰鬥時鐘暫停');
  assert.ok(pauseSec > 4 && pauseSec < 6, `兩次改裝共停了 ${pauseSec.toFixed(1)} 秒（各 1.5 秒選 + 0.9 秒確認）`);
  assert.equal(evs(log, 'draft').length, 2); assert.equal(evs(log, 'depart').length, 2);
  const picks = g.rail.ex.log.map((x) => x.id);
  assert.equal(new Set(picks).size, 2, '兩次改裝不重複'); assert.ok(!optsSeen[1].includes(picks[0]), '第二次的兩張都是還沒有的');
  assert.ok(optsSeen.every((o) => o.length === 2 && o[0] !== o[1]));
  assert.deepEqual(g.players.A.ex.own, picks);
  assert.equal(evs(log, 'pick').length, 1, '都會區只選一次路');
  assert.equal(evs(log, 'story').length, 0, '快線不播劇情'); assert.equal(g.cleared, 0, '不算進關卡進度');
  assert.equal(g.bestExpress, g.totalScore); assert.equal(g.snapshot().best, g.totalScore);
  assert.ok(g.lt > 185 && g.lt < g.rail.L.deadline + 5, `整班 ${g.lt.toFixed(0)} 秒 + 改裝暫停，落在四到六分鐘的目標附近`);
  assert.equal(evs(log, 'heal').filter((e) => e.lt === 180).length <= 1, true);
  tick(g, 2.2);
  assert.deepEqual(g.buttons.filter((b) => b.mode).map((b) => b.label), ['再跑一班']);
  const snap = g.snapshot(); assert.deepEqual(snap.surge.ex.zones, [1, 2, 4]); assert.equal(snap.surge.ex.mods.A.own.length, 2);
  press(g, 'A', (b) => b.mode === 'express');
  assert.deepEqual([g.phase, g.players.A.ex.own.length, g.rail.ex.zone, new Set(g.rail.L.express.zones).size], ['playing', 0, 0, 3], '再跑一班：重新抽班次，改裝清空');
  ok('固定路線整班：區界清場、兩次改裝暫停 / 補彈 / 不重複、結算與再跑一班');
}
// B4. 改裝選擇的規則：不能重選、逾時自動（沿用選過的，否則左邊）、首領前回血補彈
{
  const g = newRun({ fixed: true }), log = [];
  toDraft(g, log);                                           // 不選：停在第一次改裝
  const d = g.rail.ex.draft; assert.ok(d && !d.duo && g.lt === 60);
  assert.equal(g.fire('A', 0, 0.9).ok, false, '沒射中徽章：不選、不扣彈'); assert.equal(g.players.A.ammo, MAG);
  g.players.A.cd = 0; g.fire('A', ...aimAtWorld(badgePos(1)));
  assert.equal(d.pick.A, 1); assert.deepEqual(g.players.A.ex.own, [d.opts.A[1]]);
  g.players.A.cd = 0; g.fire('A', ...aimAtWorld(badgePos(0))); assert.equal(g.draftPick('A', 0), false);
  assert.deepEqual(g.players.A.ex.own, [d.opts.A[1]], '同一次改裝不能重選');
  tick(g, 1, log); assert.equal(g.rail.ex.draft, null, '選完 0.9 秒後發車'); assert.ok(g.lt > 60);
  toDraft(g, log);
  const d2 = g.rail.ex.draft, t0 = g.time; assert.ok(d2 && d2.n === 1);
  tick(g, 9.8, log); assert.ok(g.rail.ex.draft && g.lt === 120, '十秒內等玩家');
  tick(g, 0.4, log); assert.equal(d2.pick.A, 0, '逾時：選左邊'); assert.ok(d2.auto.A && evs(log, 'draftpick').at(-1).auto);
  tick(g, 1, log); assert.equal(g.rail.ex.draft, null);
  // 逾時時優先沿用以前選過的
  const h = newRun({ fixed: true }); toDraft(h); const dh = h.rail.ex.draft; h.exPref = { A: [dh.opts.A[1]] }; tick(h, 10.2); assert.equal(dh.pick.A, 1, '逾時：沿用先前選過的那一張');
  // 首領前：回一格、補滿
  const b = newRun({ fixed: true }); play(b, {}, 179.9); b.hp = 3; b.players.A.ammo = 1; const mx = b.rail.maxHp; tick(b, 0.2);
  assert.deepEqual([b.hp, b.players.A.ammo, b.rail.ex.zone], [4, MAG, 3], '首領前全隊回一格並補滿彈匣'); assert.equal(b.rail.maxHp, mx);
  ok('改裝規則：射徽章、不能重選、十秒逾時自動選、首領前整備');
}
// B5. 雙人：各自選、可以選不一樣；射徽章不算；有人斷線不卡住
{
  const g = newRun({ fixed: true }, true), log = [];
  toDraft(g, log);
  const d = g.rail.ex.draft; assert.ok(d.duo && d.opts.A.length === 2 && d.opts.B.length === 2);
  g.players.A.cd = 0; g.fire('A', ...aimAtWorld(badgePos(0))); assert.equal(d.pick.A, undefined, '雙人不靠射徽章');
  assert.equal(g.draftPick('A', 0), true); tick(g, 2); assert.ok(g.rail.ex.draft && g.lt === 60, '還差一人：不發車');
  assert.equal(g.draftPick('B', 1), true); assert.equal(g.draftPick('B', 0), false);
  assert.deepEqual([g.players.A.ex.own[0], g.players.B.ex.own[0]], [d.opts.A[0], d.opts.B[1]], '兩人各自拿自己的');
  tick(g, 1); assert.equal(g.rail.ex.draft, null);
  toDraft(g, log); const d2 = g.rail.ex.draft; assert.ok(d2);
  assert.ok(!d2.opts.A.includes(g.players.A.ex.own[0]) && !d2.opts.B.includes(g.players.B.ex.own[0]));
  g.draftPick('A', 1); g.setConnected('B', false); tick(g, 1.2);
  assert.equal(g.rail.ex.draft, null, '另一位斷線：不用等他'); assert.equal(g.players.B.ex.own.length, 1);
  g.setConnected('B', true); play(g, {}, Infinity, log);
  assert.equal(g.result, 'clear', '雙人整班通關');
  ok('雙人改裝：各自選、可不同、斷線不卡');
}
// B6. 六種能力
const lined = (g, ray, type, ts) => ts.map((t) => { const w = [ray.o[0] + ray.d[0] * t, ray.o[1] + ray.d[1] * t, ray.o[2] + ray.d[2] * t], k = RAIL_TYPES[type].weak; const e = { id: ++g.enemySeq, type, lv: 1, hp: 3, maxHp: 3, flash: 0, pos: [w[0] - k[0], w[1] - k[1], w[2] - k[2]], cb: 0, lb: 1e9, eb: 1e9, sb: 0, as: null }; g.enemies.push(e); return e; });
const lab = (own) => { const g = newRun({ fixed: true }); play(g, { shoot: false }, 2); g.enemies = []; g.rail.shots = []; g.players.A.ex.own = [...own]; g.players.A.cd = 0; return g; };
const pull = (g, x, y) => { g.players.A.cd = 0; return g.fire('A', ...toAim(x, y)); };
{
  // 餘電回收：完美側閃 +2，不超過彈匣
  const g = lab(['recover']), p = g.players.A, log = [];
  p.ammo = 3; expressOn(g, 'perfect', 'A'); assert.equal(p.ammo, 5);
  p.ammo = 7; expressOn(g, 'perfect', 'A'); assert.equal(p.ammo, MAG, '不超過彈匣上限');
  expressOn(g, 'perfect', 'A'); assert.equal(p.ammo, MAG);
  p.ex.own = []; p.ammo = 2; expressOn(g, 'perfect', 'A'); assert.equal(p.ammo, 2, '沒裝就沒有');
  // 整合：實際打一段，回收次數 = 這段期間彈匣沒滿時的完美閃避次數（每枚來彈只會有一次）
  const r = newRun({ fixed: true }); r.players.A.ex.own = ['recover']; play(r, { tick: () => { if (r.players.A.ammo > 4) r.players.A.ammo = 4; } }, 58, log);
  assert.ok(evs(log, 'ex').filter((e) => e.mod === 'recover').length === evs(log, 'perfect').length, `完美閃避 ${evs(log, 'perfect').length} 次，每次回收一次`);
  ok('餘電回收');
}
{
  // 落地反擊 / 低姿蓄能：障礙判定成立才充能、不疊加、下一次戰鬥扳機才消耗；可同時觸發；爆炸不連鎖
  const g = newRun({ fixed: true }), p = g.players.A, log = [];
  p.ex.own = ['impact', 'pierce'];
  const hz = g.rail.hazards.filter((h) => h.at < 60);
  const jump = hz.find((h) => h.act === 'jump'), duck = hz.find((h) => h.act === 'duck');
  play(g, { shoot: false }, jump.at + 0.1, log);
  assert.deepEqual([p.ex.impact, p.ex.pierce], [true, false], '跳過低欄：落地反擊充能');
  play(g, { shoot: false, hazard: true }, duck.at + 0.1, log);
  assert.deepEqual([p.ex.impact, p.ex.pierce], [true, true], '蹲過高桿：低姿蓄能充能');
  assert.equal(evs(log, 'ex').filter((e) => e.charge).length, 2, '充能不疊加');
  // 沒有做動作（撞到）：不充能，照樣扣血
  const w = newRun({ fixed: true }), wp = w.players.A; wp.ex.own = ['impact', 'pierce']; const hp0 = w.hp;
  play(w, { shoot: false, hazard: false }, jump.at + 0.1);
  assert.deepEqual([wp.ex.impact, w.hp], [false, hp0 - 1], '沒過障礙：不充能，能力也不抵銷障礙傷害');
  // 排好靶：A 在準星上、B 在同一條射線後方、C 更後面；D 在 A 旁邊 1.2 m、E 在 4 m 外
  g.enemies = []; g.rail.shots = [];
  const ray = screenRay(800, 380), [a, b, c] = lined(g, ray, 'grunt', [9, 11.5, 14]);
  const side = (dx) => { const e = lined(g, ray, 'grunt', [9])[0]; e.pos = [e.pos[0] + dx, e.pos[1], e.pos[2]]; return e; };
  const dn = side(1.2), far = side(4);
  p.ammo = 8; const s0 = p.shots; pull(g, 800, 380); collect(g, log);
  assert.equal(p.shots, s0 + 1);
  assert.deepEqual([a.hp, b.hp, c.hp, dn.hp, far.hp], [1, 1, 3, 2, 3], '直擊弱點 2；貫穿到第二台（弱點 2）就停；1.8 m 內的另一台震爆 1；遠的不受影響');
  assert.deepEqual([p.ex.impact, p.ex.pierce], [false, false], '一發同時消耗兩種充能');
  assert.deepEqual(evs(log, 'ex').filter((e) => !e.charge).map((e) => e.mod).sort(), ['impact', 'pierce']);
  pull(g, 800, 380); assert.deepEqual([b.hp, dn.hp], [1, 2], '充能用掉了：下一發是普通子彈');
  // 機關不消耗充能；首領不吃震爆
  const m = newRun({ fixed: true }), mp = m.players.A; mp.ex.own = ['impact', 'pierce'];
  play(m, { shoot: false }, 8); const pr = m.rail.props.find((x) => x.state === 'idle' && x.at > m.lt + 0.5); assert.ok(pr);
  play(m, { shoot: false }, pr.at + 0.3); mp.ex.impact = mp.ex.pierce = true; m.enemies = [];
  mp.cd = 0; mp.ammo = 8; m.fire('A', ...aimAtWorld(propTarget(pr, m.lt)));
  assert.ok(pr.hits > 0 || pr.state === 'hit', '打到機關'); assert.deepEqual([mp.ex.impact, mp.ex.pierce], [true, true], '打機關不消耗充能');
  mp.cd = 0; m.fire('A', 0.95, -0.95); assert.deepEqual([mp.ex.impact, mp.ex.pierce], [true, true], '打空也不消耗');
  play(m, { shoot: false }, 60.05); assert.deepEqual([mp.ex.impact, mp.ex.pierce], [false, false], '跨區清除充能');
  ok('落地反擊、低姿蓄能');
}
{
  // 緊急供電：每區第一次打空補四發；跟換彈同時發生也不會超過彈匣
  const g = lab(['reserve']), p = g.players.A, log = [];
  p.ammo = 1; pull(g, 100, 100); collect(g, log);
  assert.equal(p.ammo, EXPRESS.reserve, '打空自動補四發'); assert.equal(evs(log, 'ex').filter((e) => e.mod === 'reserve').length, 1);
  for (let i = 0; i < 4; i++) pull(g, 100, 100);
  assert.equal(p.ammo, 0, '同一區只有一次'); assert.equal(pull(g, 100, 100).empty, true);
  g.reload('A', 'up'); g.reload('A', 'done'); assert.equal(p.ammo, MAG);
  // 最後一發與換彈手勢同一幀：先補四發、換彈補到滿，不會變 12
  const h = lab(['reserve']), q = h.players.A; q.ammo = 1; pull(h, 100, 100); h.reload('A', 'up'); h.reload('A', 'done'); assert.equal(q.ammo, MAG, '空彈與換彈同時：最多就是滿彈匣');
  h.reload('A', 'up'); q.ammo = 1; assert.equal(pull(h, 100, 100).ok, false, '抬槍換彈中不能開槍，也不會觸發供電'); assert.equal(q.ammo, 1); h.reload('A', 'done');
  // 下一區（含首領戰）重新可用
  const z = newRun({ fixed: true }), zp = z.players.A, zlog = []; zp.ex.own = ['reserve'];
  play(z, { tick: () => { zp.ex.own = ['reserve']; } }, Infinity, zlog);
  const zones = evs(zlog, 'ex').filter((e) => e.mod === 'reserve').map((e) => Math.min(3, Math.floor(e.lt / Z)));
  assert.deepEqual(zones, [...new Set(zones)], '每區至多一次'); assert.ok(zones.length >= 3 && zones.includes(3), `整班觸發 ${zones.length} 次，首領戰也算一區`);
  ok('緊急供電');
}
{
  // 拆解專家：打壞計分物件 → 連擊保護 +1 秒（上限 3 秒、同一物件一次）；選路牌不算
  const g = newRun({ fixed: true }), p = g.players.A, log = []; p.ex.own = ['salvage'];
  play(g, { tick: () => { p.ex.own = ['salvage']; } }, 59, log);
  const props = evs(log, 'prop').filter((e) => e.side === 'A'), sal = evs(log, 'ex').filter((e) => e.mod === 'salvage');
  assert.ok(props.length >= 2 && sal.length === new Set(props.map((e) => e.pid)).size, `打壞 ${props.length} 個物件，各延長一次`);
  assert.ok(sal.every((e) => e.sec <= EXPRESS.guardMax + 1e-9 && e.sec >= EXPRESS.guardStep - 1e-9));
  const h = lab(['salvage']), q = h.players.A; q.combo = 5; q.ex.guard = h.lt + 1; pull(h, 60, 60); assert.equal(q.combo, 5, '保護時間內失手不斷連擊');
  q.ex.guard = h.lt - 0.01; pull(h, 60, 60); assert.equal(q.combo, 0, '過了就照常中斷');
  q.ex.guard = 0; for (const id of [1, 2, 3, 4, 5]) { const pr = { id, kind: 'sign' }; q.ex.salv = q.ex.salv.filter((x) => x !== id); h.rail.props.push(pr); }
  const { expressSalvage } = await import('../server/gun-rail-express.js');
  for (const id of [1, 2, 3, 4, 5]) expressSalvage(h, 'A', { id }); assert.ok(Math.abs(q.ex.guard - (h.lt + 3)) < 1e-9, '最多存 3 秒');
  const g0 = q.ex.guard; expressSalvage(h, 'A', { id: 3 }); assert.equal(q.ex.guard, g0, '同一個物件只算一次');
  q.ex.guard = 0; expressSalvage(h, 'A', { id: 99, panel: 1 }); assert.equal(q.ex.guard, 0, '選路 / 答題的牌不算');
  ok('拆解專家');
}
{
  // 精準校準：連續三次直擊弱點 +150；打到身體或落空就中斷；多目標武器一次扳機只算一次
  const g = lab(['focus']), p = g.players.A, log = [];
  const ray = screenRay(800, 380); let [a] = lined(g, ray, 'grunt', [9]); a.hp = a.maxHp = 99;
  const s0 = p.score; pull(g, 800, 380); pull(g, 800, 380); assert.equal(p.ex.focus, 2);
  pull(g, 800, 380); collect(g, log);
  assert.equal(p.ex.focus, 0); assert.equal(evs(log, 'ex').filter((e) => e.mod === 'focus').length, 1);
  assert.ok(p.score - s0 >= EXPRESS.focusPts, '第三發 +150');
  pull(g, 800, 380); pull(g, 800, 380); pull(g, 60, 60); assert.equal(p.ex.focus, 0, '落空中斷');
  const T = RAIL_TYPES.grunt, bx = [...T.boxes].sort((p1, p2) => Math.hypot(p2[0][0] - T.weak[0], p2[0][1] - T.weak[1]) - Math.hypot(p1[0][0] - T.weak[0], p1[0][1] - T.weak[1]))[0][0];
  const body = worldToScreen([a.pos[0] + bx[0], a.pos[1] + bx[1], a.pos[2] + bx[2]]);
  p.ammo = 8; pull(g, 800, 380); pull(g, 800, 380); assert.equal(p.ex.focus, 2); const r = pull(g, body.x, body.y); assert.ok(r.hit); assert.equal(p.ex.focus, 0, '打到身體中斷');
  p.weapon = 'scatter'; p.special = 9; lined(g, screenRay(830, 380), 'grunt', [9.2]); pull(g, 800, 380); assert.equal(p.ex.focus, 1, '散射一次扳機只算一次');
  ok('精準校準');
}
// B7. 五隻首領各自成戰：沒有前置關卡資料時用中性預設，單 / 雙人都打得完
{
  const cases = [[1, [2, 3, 4]], [2, [1, 3, 4]], [3, [1, 2, 4]], [4, [1, 2, 3]], [5, [1, 2, 3]], [4, [5, 4, 1]], [5, [4, 5, 2]], [2, [3, 2, 5]], [3, [5, 1, 3]]];
  for (const two of [false, true]) for (const [boss, zones] of cases) {
    const g = new GunGame({ seed: 5, story: false }); g.setConnected('A', true); if (two) g.setConnected('B', true);
    g.start('rail', { level: expressId(zones, boss), plan: { seed: 9 } }); g.rail.retry = false;
    const log = []; let seen = false;
    play(g, { pick: () => 'R', tick: () => {
      const R = g.rail, B = R.boss;
      if (!seen && B && B.phase >= 1) {
        seen = true; assert.ok(g.lt >= 182 && g.lt < 182.1, '首領 182 秒開打');
        if (boss === 2) assert.equal(R.skiff.cells, 2, '逆潮魟：艇用中性的兩格');
        if (boss === 3) assert.ok(R.cells >= 1, '驗票鉗：機關至少一格電');
        if (boss === 4) assert.equal(B.max, PEACOCK.hp[two ? 1 : 0], '千眼調度長：不帶快線減血（即使這一班走過快線）');
        if (boss === 5) assert.equal(R.nexus.hints, 0, '零時星盤：不帶解碼提示');
      }
    } }, Infinity, log);
    assert.ok(seen, `首領 ${boss} 有開打`);
    assert.equal(g.result, 'clear', `${two ? '雙人' : '單人'}　區 ${zones.join('-')} ＋ 首領 ${boss}：通關（${g.lt.toFixed(0)} 秒，剩 ${g.hp} 血）`);
    assert.equal(evs(log, 'bossdown').length, 1); assert.equal(evs(log, 'story').length, 0);
    if (zones.includes(4)) assert.equal(evs(log, 'pick').length, 1);
    if (zones.includes(5)) assert.equal(evs(log, 'echo').filter((e) => e.done && !e.boss).length, 2, '核心區兩組解碼');
  }
  ok('五隻首領 × 單 / 雙人，各種區域組合都能獨立打完');
}
// B8. 死亡重開；首領逾時
{
  const g = newRun({ fixed: true }), log = [];
  play(g, { hazard: false, dodge: false, shoot: false }, Infinity, log);
  assert.deepEqual([g.phase, g.result], ['over', 'fail']); assert.ok(g.hp <= 0 && g.lt < 180, `第 ${Math.floor(g.lt / Z) + 1} 區陣亡`);
  tick(g, 2.2); press(g, 'A', (b) => b.mode === 'express');
  assert.deepEqual([g.phase, g.lt < 1, g.rail.ex.zone, g.players.A.ex.own.length, g.hp], ['playing', true, 0, 0, g.rail.maxHp], '再跑一班：從頭、滿血、沒有改裝');
  const t = newRun({ fixed: true }), tlog = []; play(t, { core: false, cut: false }, Infinity, tlog);
  assert.deepEqual([t.result, t.rail.timeout], ['fail', true]); assert.ok(Math.abs(t.lt - t.rail.L.deadline) < 0.05, '首領照原本的時間限制');
  ok('陣亡 / 逾時後再跑一班');
}
// B8b. 結算畫面：陣亡時彈匣打空、或正抬著槍換彈，準星對到靶照樣能重試（以前會卡住）
{
  for (const prep of [(p) => { p.ammo = 0; }, (p) => { p.ammo = 0; p.reloading = true; }]) {
    const g = storyGame(false, { story: false }); g.start('rail', { level: 1 });
    play(g, { hazard: false, dodge: false, shoot: false }); assert.equal(g.result, 'fail'); tick(g, 2.2);
    const p = g.players.A, b = g.buttons.find((x) => x.mode === 'rail'); prep(p); p.cd = 0;
    assert.equal(g.fire('A', ...toAim(b.x, b.y)).hit, true); assert.deepEqual([g.phase, p.ammo, p.reloading], ['playing', 8, false]);
  }
  const l = storyGame(false, { story: false }), q = l.players.A; q.ammo = 0; assert.equal(l.fire('A', -0.95, -0.95).empty, true, '沒對到靶的空射照舊');
  for (const mode of ['rail', 'endless', 'express']) {   // 回主選單：每種結算畫面都有，射了回大廳、可以再選關
    const g = storyGame(false, { story: false }); g.unlocked = true; g.start(mode, { level: 2 });
    play(g, { hazard: false, dodge: false, shoot: false }); assert.equal(g.phase, 'over'); tick(g, 2.2);
    const m = g.buttons.find((x) => x.lobby); assert.ok(m, mode + ' 有回主選單');
    for (const o of g.buttons) if (!o.lobby) assert.ok(Math.hypot(o.x - m.x, o.y - m.y) > o.r + m.r + 20, mode + ' 不和別的靶重疊 ' + JSON.stringify([o.label, o.x, o.y, o.r, m.x, m.y]));
    g.players.A.ammo = 0; g.players.A.cd = 0; g.fire('A', ...toAim(m.x, m.y));
    assert.equal(g.phase, 'lobby'); assert.ok(g.buttons.some((x) => x.level === 3)); assert.ok(!g.buttons.some((x) => x.lobby));
  }
  ok('結算 / 大廳：沒子彈或換彈中也能射靶');
}
// B9. 原本的模式都還在
{
  for (const n of [1, 2, 3, 4, 5]) { const g = storyGame(false, { story: false }); g.start('rail', { level: n }); tick(g, 3); assert.deepEqual([g.phase, g.level, g.rail.ex, g.players.A.ex], ['playing', n, undefined, null]); }
  const e = storyGame(false, { story: false }); e.start('endless'); tick(e, 3); assert.deepEqual([e.phase, e.mode], ['playing', 'endless']);
  assert.equal(LEVEL_COUNT, 5);
  ok('五關與無限守線照常啟動，沒有快線狀態');
}
console.log('全部通過');
