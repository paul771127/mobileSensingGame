// 《末班車》整備車庫：首頁入口、結算不再有強化靶、六個強化方向、彈匣容量、快速換彈門檻、操作權、交易去重
// 執行：node test/gun-bay.test.mjs
import assert from 'node:assert/strict';
import { GunGame, MAG_SIZE } from '../server/gun.js';
import { MODS, MOD_KEYS, modCost, magOf, quickOf, liftAt, liftBase, RECOVER_EVERY, RELOAD_ANIM } from '../public/gun/mods-shared.js';
import { expressOn, GROW } from '../server/gun-rail-express.js';
import { FIELD } from '../public/gun/rail-shared.js';
import { DT, play, toAim } from './gun-bot.mjs';

const ok = (name) => console.log(`✓ ${name}`);
const mk = (two = false, gopt = {}) => { const g = new GunGame({ seed: 1, story: false, ...gopt }); g.setConnected('A', true); if (two) g.setConnected('B', true); return g; };
const tick = (g, sec) => { for (let i = 0; i < Math.round(sec * 120); i++) g.update(DT); };
let n = 0; const tx = () => `b${++n}`;
const buy = (g, key, side, extra = {}) => g.albumOp({ op: 'mod', key, tx: tx(), ...extra }, side);
const shootAt = (g, side, x, y) => { g.players[side].cd = 0; return g.fire(side, ...toAim(x, y)); };

// ---------- A. 規格表 ----------
{
  assert.deepEqual(MOD_KEYS, ['mag', 'quick', 'rate', 'dmg', 'armor', 'recover']);
  for (const k of MOD_KEYS) assert.equal(MODS[k].max, 3);
  assert.deepEqual([0, 1, 2].map(modCost), [1, 2, 3], '逐級 1、2、3 個零件');
  assert.deepEqual(RECOVER_EVERY, [0, 5, 4, 3]); assert.deepEqual(RELOAD_ANIM, [1, 0.9, 0.8, 0.7]);
  // 快速換彈：U = clamp(base + 38, 55, 72)；T(L) = min(U, max(U − 4L, base + 22, 43))；放回線 U − 26，遲滯 ≥ 14°
  for (let base = -30; base <= 45; base += 1) {
    const U = liftBase(base); assert.equal(U, Math.max(55, Math.min(72, base + 38))); assert.equal(liftAt(base, 0), U, '零級是原門檻');
    for (const L of [1, 2, 3]) {
      const T = liftAt(base, L);
      assert.ok(T <= liftAt(base, L - 1) && T >= U - 12 && T >= 43 && T >= base + 22, `base ${base} L${L}`);
      assert.ok(T - (U - 26) >= 14, '放回線之上至少留 14°');
    }
  }
  assert.deepEqual([0, 1, 2, 3].map((L) => liftAt(0, L)), [55, 51, 47, 43], '平拿：55 → 51 → 47 → 43');
  assert.deepEqual([0, 1, 2, 3].map((L) => liftAt(40, L)), [72, 68, 64, 62], '仰角 40°：第三級被 base + 22 擋住');
  assert.deepEqual([0, 1, 2, 3].map((L) => liftAt(50, L)), [72, 72, 72, 72], '校正過高：升級沒有效果');
  ok('規格：六個方向、花費、快速換彈門檻與遲滯');
}

// ---------- B. 首頁入口與結算 ----------
{
  const g = mk();
  const bay = g.buttons.find((b) => b.album); assert.ok(bay && bay.bay && bay.label === '整備車庫' && !bay.locked);
  assert.equal(g.buttons.filter((b) => b.mode).length, 6, '無限守線 + 五關'); g.unlocked = true; assert.equal(g.buttons.filter((b) => b.mode).length, 7, '解鎖後七個模式');
  assert.ok(!g.buttons.some((b) => b.mod), '首頁沒有改造靶');
  for (const o of g.buttons) if (!o.album) assert.ok(Math.hypot(o.x - bay.x, o.y - bay.y) > o.r + bay.r + 60, '大靶不和選關靶重疊');
  assert.ok(bay.y + bay.r < FIELD.h && bay.y - bay.r > 545 + 64 + 100, '在選關名稱下面、畫面裡面');
  // 零彈也能開；免費、不耗彈
  g.players.A.ammo = 0; g.players.A.parts = 3; assert.ok(shootAt(g, 'A', bay.x, bay.y).hit); assert.equal(g.albumOpen, true); assert.equal(g.players.A.parts, 3); assert.equal(g.bayOp, 'A');
  assert.deepEqual(g.buttons, [], '開著：背後的選關全部擋住');
  shootAt(g, 'A', 131 + 223, 545); assert.equal(g.phase, 'lobby', '射到第一關的位置不會出發'); assert.ok(g.events.some((e) => e.k === 'ashot' && e.side === 'A'));
  for (const [x, y] of [[560, 775], [800, 775], [1040, 775], [1250, 775]]) shootAt(g, 'A', x, y);
  assert.deepEqual(g.players.A.mods, { mag: 0, quick: 0, rate: 0, dmg: 0, armor: 0, recover: 0 }, '一射不會扣零件'); assert.equal(g.players.A.parts, 3);
  g.albumOp({ op: 'close' }); assert.equal(g.albumOpen, false);
  // 舊靶區：首頁
  for (const [x, y] of [[560, 775], [1040, 775], [1250, 775]]) { shootAt(g, 'A', x, y); assert.equal(g.albumOpen, false); }   // 中間那一格現在是車庫大靶
  assert.equal(g.players.A.parts, 3); assert.equal(g.phase, 'lobby');
  ok('首頁：整備車庫大靶、零彈可開、開著擋住選關、舊靶區沒有作用');

  // 各種結算：只有「下一步」的靶；舊靶區不能升級、扣零件或開頁面
  const over = (g2, want, name) => {
    tick(g2, 2.4); assert.equal(g2.phase, 'over', name);
    const b = g2.buttons; assert.ok(!b.some((x) => x.mod || x.album), `${name}：沒有強化 / 車庫靶`); assert.ok(b.some((x) => x.lobby), `${name}：回主選單`);
    assert.deepEqual(b.filter((x) => !x.lobby).map((x) => x.label.replace(/再戰.*/, '再戰首領')), want, name);
    const parts = g2.players.A.parts, mods = JSON.stringify(g2.players.A.mods);
    for (const [x, y] of [[560, 745], [800, 745], [1040, 745], [1250, 745], [560, 775], [1250, 775]]) { shootAt(g2, 'A', x, y); assert.equal(g2.phase, 'over'); assert.equal(g2.albumOpen, false); }
    assert.equal(g2.players.A.parts, parts); assert.equal(JSON.stringify(g2.players.A.mods), mods);
    for (const op of ['open', 'mod', 'draw', 'outfit', 'redeem', 'upgrade', 'slot', 'convert', 'pin']) assert.equal(g2.albumOp({ op, key: 'rate', tx: tx(), rev: g2.album.save.rev, side: 'A', part: 'board', suit: null, card: 'ember', i: 0, id: '09' }, 'A').ok, false, `${name}：結算不能 ${op}`);
    assert.equal(g2.players.A.parts, parts);
  };
  let w = mk(); w.start('rail', { level: 1 }); w.players.A.parts = 9; play(w, {}); assert.equal(w.result, 'clear'); over(w, ['再搭一班', '下一關'], '第一關通關');
  w = mk(); w.start('rail', { level: 1 }); play(w, { hazard: false, dodge: false, shoot: false }); assert.equal(w.result, 'fail'); over(w, ['射靶重試', '再戰首領'], '第一關失敗（沒有下一關）');
  w = mk(); w.start('rail', { level: 5 }); w.hp = 99; play(w, {}); assert.equal(w.result, 'clear'); over(w, ['再搭一班'], '終章（沒有第六關）');
  w = mk(); w.start('railboss', { level: 2 }); play(w, { hazard: false, dodge: false, shoot: false }); over(w, ['射靶重試', '再戰首領'], '再戰首領');
  w = mk(); w.unlocked = true; w.start('express', {}); play(w, { hazard: false, dodge: false, shoot: false }); over(w, ['再跑一班'], '標準快線');
  w = mk(); w.start('endless'); w.hp = 1; w.takeHit?.(); if (w.phase !== 'over') { w.hp = 0; w.phase = 'over'; w.phaseTime = 0; } over(w, ['再來一局'], '無限守線');
  w = mk(false, { use3d: false }); w.start('train'); w.phase = 'over'; w.result = 'fail'; w.phaseTime = 0; over(w, ['射靶重試'], '2D 末班車');
  // 過場與戰鬥中
  w = mk(false, { story: true }); w.start('rail', { level: 1, intro: true }); assert.ok(w.story); assert.equal(w.albumOp({ op: 'open' }, 'A').ok, false, '過場不能開');
  w = mk(); w.start('rail', { level: 1 }); tick(w, 1); w.players.A.parts = 9; assert.equal(w.albumOp({ op: 'open' }, 'A').ok, false); assert.equal(buy(w, 'rate', 'A').ok, false, '戰鬥中不能升級'); assert.equal(w.players.A.parts, 9);
  ok('結算：五關勝敗、終章、再戰首領、快線、無限守線、2D 都只有下一步的靶；舊靶區與各種操作都被擋');
}

// ---------- C. 升級：確認後才扣、去重、不足與滿級、回主選單保留、新房間重來 ----------
{
  const g = mk(); const p = g.players.A; p.parts = 7;
  assert.equal(buy(g, 'mag', 'A').ok, false, '車庫沒開不能買'); g.albumOp({ op: 'open' }, 'A');
  const t1 = tx(); let r = g.albumOp({ op: 'mod', key: 'mag', tx: t1, lv: 0 }, 'A'); assert.ok(r.ok && r.res.lv === 1 && r.res.parts === 6);
  r = g.albumOp({ op: 'mod', key: 'mag', tx: t1, lv: 0 }, 'A'); assert.ok(r.ok && r.replay, '重送同一筆'); assert.equal(p.parts, 6); assert.equal(p.mods.mag, 1, '連點 / 重送只扣一次');
  assert.equal(g.albumOp({ op: 'mod', key: 'mag', tx: tx(), lv: 0 }, 'A').why, 'rev', '畫面上的等級已經過期'); assert.equal(p.parts, 6);
  assert.equal(g.albumOp({ op: 'mod', key: 'mag' }, 'A').why, 'tx', '沒有交易編號'); assert.equal(g.albumOp({ op: 'mod', key: 'nope', tx: tx() }, 'A').ok, false);
  assert.ok(buy(g, 'mag', 'A').ok && buy(g, 'mag', 'A').ok); assert.equal(p.mods.mag, 3); assert.equal(p.parts, 1);
  assert.equal(buy(g, 'mag', 'A').why, 'max'); assert.equal(buy(g, 'rate', 'A').ok, true); assert.equal(buy(g, 'rate', 'A').why, 'parts'); assert.equal(p.parts, 0, '滿級、不足都不扣');
  // 快速換彈：沒有校正資料 / 校正過高不賣
  p.parts = 9; assert.equal(buy(g, 'quick', 'A').why, 'nolift'); g.setElev('A', 50); assert.equal(buy(g, 'quick', 'A').why, 'noeffect'); assert.equal(p.parts, 9);
  g.setElev('A', 40); assert.ok(buy(g, 'quick', 'A').ok && buy(g, 'quick', 'A').ok); assert.equal(buy(g, 'quick', 'A').ok, true, '64 → 62 還有一點'); assert.equal(g.snapshot().players.A.elev, 40);
  // 回主選單保留；新房間重來
  g.albumOp({ op: 'close' }); g.start('rail', { level: 1 }); tick(g, 1); g.resetMatch(); assert.equal(p.mods.mag, 3); assert.equal(g.phase, 'lobby');
  const g2 = mk(); assert.deepEqual(g2.players.A.mods, { mag: 0, quick: 0, rate: 0, dmg: 0, armor: 0, recover: 0 }); assert.equal(g2.players.A.parts, 0);
  ok('升級：車庫內確認才扣、重送只扣一次、不足 / 滿級 / 無效不扣、回主選單保留、新房間重來');
}

// ---------- D. 雙人：誰開誰操作、請求接手、斷線取消 ----------
{
  const g = mk(true); g.players.A.parts = 5; g.players.B.parts = 5;
  g.albumOp({ op: 'open' }, 'B'); assert.equal(g.bayOp, 'B'); assert.equal(g.snapshot().album.op, 'B');
  assert.equal(buy(g, 'rate', 'A').why, 'turn', '不是操作的人'); assert.equal(g.players.A.parts, 5);
  assert.ok(buy(g, 'rate', 'B').ok); assert.equal(g.players.B.mods.rate, 1); assert.equal(g.players.A.mods.rate, 0, '零件與性能是各人的');
  assert.equal(g.albumOp({ op: 'draw', tx: tx(), rev: g.album.save.rev }, 'A').why, 'turn');
  assert.equal(g.albumOp({ op: 'take' }, 'B').ok, false); assert.ok(g.albumOp({ op: 'take' }, 'A').ok); assert.equal(g.snapshot().album.ask, 'A');
  assert.equal(g.albumOp({ op: 'give' }, 'A').ok, false, '要操作的人同意'); assert.ok(g.albumOp({ op: 'give' }, 'B').ok); assert.equal(g.bayOp, 'A'); assert.ok(g.events.some((e) => e.k === 'anav' && e.cmd === 'cancel'), '換手：清掉確認框');
  assert.ok(buy(g, 'armor', 'A').ok); assert.equal(buy(g, 'armor', 'B').why, 'turn');
  // 主畫面代轉（by）與滑鼠（沒有 side）
  assert.equal(g.albumOp({ op: 'mod', key: 'dmg', tx: tx() }, null).ok, true, '主畫面滑鼠：替目前操作的人'); assert.equal(g.players.A.mods.dmg, 1);
  // 操作的人斷線
  const n0 = g.events.length; g.setConnected('A', false); assert.equal(g.bayOp, 'B'); assert.ok(g.events.slice(n0).some((e) => e.k === 'anav' && e.cmd === 'cancel'), '斷線：取消待確認的交易');
  assert.ok(buy(g, 'mag', 'B').ok);
  ok('雙人：誰開誰操作、另一人被擋、請求接手要同意、斷線交給在場的人');
}

// ---------- E. 彈匣容量 ----------
{
  const g = mk(true); g.players.A.mods.mag = 3;
  assert.equal(g.snapshot().players.A.mag, 8, '首頁：原值'); assert.equal(g.players.A.ammo, MAG_SIZE);
  g.start('rail', { level: 1 }); assert.deepEqual([g.players.A.ammo, g.players.B.ammo], [11, 8], '開局各自的容量');
  let s = g.snapshot(); assert.deepEqual([s.players.A.mag, s.players.B.mag, s.mag], [11, 8, 8]);
  tick(g, 3.5);
  for (const k of ['A', 'B']) { const p = g.players[k]; p.ammo = 2; assert.ok(g.reload(k, 'done')); }
  assert.deepEqual([g.players.A.ammo, g.players.B.ammo], [11, 8], '換彈補到各自的容量'); assert.equal(g.reload('A', 'done'), false, '滿了不重複補');
  g.players.A.ammo = 10; g.players.B.ammo = 7;                                     // +2 的補給不超過各自上限
  g.players.A.ammo = Math.min(magOf(g, g.players.A), g.players.A.ammo + 2); g.players.B.ammo = Math.min(magOf(g, g.players.B), g.players.B.ammo + 2);
  assert.deepEqual([g.players.A.ammo, g.players.B.ammo], [11, 8]);
  // 重連：容量不變、不白拿子彈
  g.players.A.ammo = 4; g.setConnected('A', false); g.setConnected('A', true); assert.equal(g.players.A.ammo, 4); assert.equal(g.snapshot().players.A.mag, 11);
  // 特殊武器不受影響
  g.players.A.weapon = 'scatter'; g.players.A.special = 6; assert.equal(g.snapshot().players.A.special, 6);
  g.resetMatch(); assert.equal(g.players.A.ammo, 8); assert.equal(g.snapshot().players.A.mag, 8, '離開適用模式恢復原值');
  // 第五關的全隊補彈：A 11、B 8 同時補
  const f = mk(true); f.players.A.mods.mag = 3; f.start('rail', { level: 5 }); f.hp = 99;
  let seen = false; for (let i = 0; i < 120 * 60 && !seen; i++) { f.players.A.ammo = 1; f.players.B.ammo = 1; const k0 = f.events.length; f.update(DT); if (f.events.slice(k0).some((e) => e.k === 'refill' && !e.side)) { seen = true; assert.deepEqual([f.players.A.ammo, f.players.B.ammo], [11, 8], '同時補給：各補到自己的容量'); } }
  assert.ok(seen, '第五關有全隊補彈');
  // 不適用的模式：無限守線、標準快線
  const e = mk(); e.players.A.mods.mag = 3; e.players.A.mods.quick = 2; e.start('endless'); assert.equal(e.players.A.ammo, 8); assert.equal(e.snapshot().players.A.mag, 8); assert.equal(quickOf(e, e.players.A), 0);
  const x = mk(); x.unlocked = true; x.players.A.mods.mag = 3; x.players.A.mods.quick = 2; x.start('express', {}); assert.equal(x.players.A.ammo, 8); s = x.snapshot(); assert.deepEqual([s.players.A.mag, s.players.A.quick], [8, 0], '標準快線不套用');
  // 成長快線：套用，轉場補彈也用自己的容量
  const gr = mk(); gr.unlocked = true; gr.players.A.mods.mag = 2; gr.players.A.mods.quick = 1; gr.start('express', { grow: true }); assert.equal(gr.players.A.ammo, 10); s = gr.snapshot(); assert.deepEqual([s.players.A.mag, s.players.A.quick], [10, 1]);
  let got = false; for (let i = 0; i < 120 * 80 && !got && gr.phase === 'playing'; i++) { gr.hp = 99; gr.players.A.ammo = 1; const k0 = gr.events.length; gr.update(DT); if (gr.events.slice(k0).some((v) => v.k === 'refill' && !v.side)) { got = true; assert.equal(gr.players.A.ammo, 10, '快線轉場補到 10'); } }
  assert.ok(got, '成長快線有轉場補彈');
  // 主線的快換等級送到手機
  const q = mk(); q.players.A.mods.quick = 3; q.start('rail', { level: 2 }); assert.equal(q.snapshot().players.A.quick, 3); q.resetMatch(); assert.equal(q.snapshot().players.A.quick, 0);
  ok('彈匣：開局、換彈、補給、重連、A 11 / B 8 同時補、離開恢復；標準快線 / 無限守線不套用，成長快線套用');
}

// ---------- F. 反擊回收：只在成長快線，與餘電存摺共用計數、擇優、滿匣不溢出 ----------
{
  const run = (recover, ember, grow = true) => {
    const g = mk(); g.unlocked = true; g.album.unlock('02'); g.players.A.mods.recover = recover;
    if (ember) { g.album.save.cards.ember = ember; g.album.save.slots = ['ember', null]; }
    g.start('express', { grow }); const p = g.players.A; const out = [];
    for (let i = 0; i < 12; i++) { p.ammo = 3; expressOn(g, 'perfect', 'A'); out.push(p.ammo - 3); }
    return { g, out };
  };
  assert.deepEqual(run(1, 0).out, [0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0], 'I：每 5 次');
  assert.deepEqual(run(3, 0).out.slice(0, 6), [0, 0, 1, 0, 0, 1], 'III：每 3 次');
  assert.deepEqual(run(1, 3).out.slice(0, 4), [0, 1, 0, 1], '餘電存摺 III（2 次）比較少：用它，只補一發');
  assert.deepEqual(run(3, 1).out.slice(0, 6), [0, 0, 1, 0, 0, 1], '反擊回收 III（3 次）比存摺 I（4 次）少');
  assert.equal(GROW.ember[1], 4);
  assert.deepEqual(run(3, 0, false).out, Array(12).fill(0), '標準快線不算');
  const { g } = run(3, 0); const p = g.players.A; p.ammo = magOf(g, p); for (let i = 0; i < 3; i++) expressOn(g, 'perfect', 'A'); assert.equal(p.ammo, magOf(g, p), '滿匣不溢出');
  ok('反擊回收：5 / 4 / 3 次、與餘電存摺擇優只補一發、標準快線不算、滿匣不溢出');
}

// ---------- G. 既有強化與收藏不變 ----------
{
  const g = mk(true); g.players.A.mods.armor = 1; g.players.B.mods.armor = 3; g.start('rail', { level: 1 }); assert.equal(g.snapshot().maxHp, 8, '裝甲：雙人取最高');
  const a = mk(); a.album.unlock('02'); a.album.save.pass = 2; a.albumOp({ op: 'open' }, 'A');
  const r = a.albumOp({ op: 'draw', tx: tx(), rev: a.album.save.rev }, 'A'); assert.ok(r.ok && r.res.card); assert.equal(a.album.save.pass, 1, '車庫裡照常抽卡');
  assert.ok(a.albumOp({ op: 'pin', id: '09' }, 'A').ok); assert.ok(a.album.save.pins.includes('09'));
  a.albumOp({ op: 'close' }); a.start('rail', { level: 1 }); a.resetMatch(); assert.equal(a.album.save.pass, 1); assert.ok(a.album.save.tickets.includes('02'), '收藏不丟');
  ok('裝甲取最高；車庫裡照常抽卡、釘選；開局與回主選單不動收藏');
}
console.log('全部通過');
