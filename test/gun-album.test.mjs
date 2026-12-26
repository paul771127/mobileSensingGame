// 《末班車》乘客簿：27 張票的解鎖判定、存檔檢查、外觀開放、抽卡保底、星砂升級、支援槽、成長模式的六張支援卡
// 執行：node test/gun-album.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GunGame } from '../server/gun.js';
import { Album, IDS, SUITS, PARTS, COST, freshSave, sanitize, wardrobe, drawPool, slotCount, track, missing } from '../server/gun-album.js';
import { GROW, expressReroll, rerollPos, expressOn, expressEmpty } from '../server/gun-rail-express.js';
import { BEAT, FIELD, weakWorld, enemyCenter, RAIL_TYPES, bastionOpen, WEAPONS } from '../public/gun/rail-shared.js';
import { EXPRESS, EX_IDS } from '../public/gun/rail-levels.js';
import { DT, play, bot, collect, evs, aimAtWorld, toAim, act } from './gun-bot.mjs';

const ok = (name) => console.log(`✓ ${name}`);
const mk = (lv, two = false, gopt = {}) => { const g = new GunGame({ seed: 1, story: false, ...gopt }); g.setConnected('A', true); if (two) g.setConnected('B', true); if (lv) g.start('rail', { level: lv }); return g; };
const has = (g, ...ids) => ids.every((id) => g.album.save.tickets.includes(id));
const none = (g, ...ids) => ids.every((id) => !g.album.save.tickets.includes(id));
const tick = (g, sec) => { for (let i = 0; i < Math.round(sec * 120); i++) g.update(DT); };
const tx = (() => { let n = 0; return () => `t${++n}`; })();
const fire = (g, side, w) => { const p = g.players[side]; p.cd = 0; if (p.ammo === 0 && !p.special) p.ammo = 8; return g.fire(side, ...aimAtWorld(w)); };
const equip = (g, side, weapon) => { const p = g.players[side]; p.weapon = weapon; p.special = WEAPONS[weapon].ammo; p.twinWeak = 0; };
const ALB = 'public/assets/gun/market3d/album/';

// ---------- A. 素材與資料 ----------
{
  const P = JSON.parse(fs.readFileSync(ALB + 'passengers.json', 'utf8'));
  assert.deepEqual(P.map((x) => x.id), IDS, '27 位，兩位數字串 ID');
  for (const id of IDS) for (const d of ['front', 'back', 'portrait']) assert.ok(fs.existsSync(`${ALB}${d}/${id}.svg`), `${d}/${id}`);
  for (const s of SUITS) {
    assert.ok(fs.existsSync(`${ALB}board/${s}.glb`) && fs.existsSync(`${ALB}bond/${s}.svg`));
    for (const c of ['blue', 'orange']) assert.ok(fs.existsSync(`${ALB}rider/${s}-${c}.glb`));
    for (const w of ['pulse', 'scatter', 'rail', 'swarm', 'twin', 'fork', 'breaker']) assert.ok(fs.existsSync(`${ALB}weapon/${s}-${w}.glb`), `${s}-${w}`);
  }
  for (const f of ['ui/printer.glb', 'ui/holder.glb', 'ui/unknown.svg', 'ui/ticket.svg', 'ui/lock.svg', 'ui/dust.svg', 'ui/pass.svg', 'ui/group.svg', 'fx/stamp.glb', 'fx/draw.glb', 'fx/rank.glb']) assert.ok(fs.existsSync(ALB + f), f);
  ok('素材齊全：27 張雙面票與頭像、六套 × 角色 / 板 / 七槍、票機與特效');
}

// ---------- B. 存檔 ----------
{
  const A = new Album(); let pushes = 0; A.onChange = () => pushes++;
  assert.deepEqual(A.unlock('02'), ['02']); assert.deepEqual(A.unlock('02'), [], '同一張不重發');
  assert.deepEqual([A.save.pass, A.save.dust, A.save.unread.length, pushes], [1, 10, 1, 1]);
  assert.deepEqual(A.unlock('26'), [], '合照不能直接領'); assert.deepEqual(A.unlock('99'), []);
  // 26 / 27 最後入冊的兩種順序
  const B1 = new Album(); for (const id of IDS) if (id !== '26' && id !== '27') B1.unlock(id);
  assert.ok(!B1.has('26')); assert.deepEqual(B1.unlock('27'), ['27', '26'], '最後拿到 27：連帶發合照'); assert.deepEqual([B1.save.pass, B1.save.dust], [27, 270]);
  const B2 = new Album(); for (const id of IDS) if (id !== '26' && id !== '13') B2.unlock(id);
  assert.ok(B2.has('27') && !B2.has('26')); assert.deepEqual(B2.unlock('13'), ['13', '26'], '先有 27、最後補齊其他人：也發合照');
  // 讀檔後重看 26（存檔裡缺這一張也補得回來）
  const raw = JSON.parse(JSON.stringify(B2.save)); raw.tickets = raw.tickets.filter((x) => x !== '26');
  const B3 = new Album(); assert.ok(B3.load(raw).ok); assert.ok(B3.has('26'), '讀檔後補發合照');
  // 進房檢查
  assert.ok(sanitize(null).bad && sanitize('x').bad && sanitize([]).bad && sanitize({ v: 99 }).bad, '讀不懂的整份退回');
  const dirty = { ...freshSave(), tickets: ['01', '01', 'xx', '26'], pass: -3, dust: 2.5, cards: { ember: 9, ray: 2 }, pity: 7, slots: ['ray', 'ray'], outfit: { A: { rider: 'ember', board: 'nope' }, B: {} }, unread: ['05'], pins: ['01', '07'] };
  const r = sanitize(dirty); assert.ok(r.fixed && !r.bad);
  assert.deepEqual(r.save.tickets, ['01']); assert.deepEqual([r.save.pass, r.save.dust, r.save.cards.ember, r.save.cards.ray, r.save.pity], [0, 0, 0, 2, 0]);
  assert.deepEqual(r.save.slots, ['ray', null], '不能同卡疊裝、第二槽要十位乘客'); assert.deepEqual(r.save.outfit.A, { rider: null, weapon: null, board: null }, '沒開放的外觀卸回原裝');
  assert.deepEqual(r.save.unread, []); assert.deepEqual(r.save.pins, ['07'], '已入冊的不再釘');
  const big = sanitize({ ...freshSave(), tickets: Array(40).fill('01') }); assert.deepEqual(big.save.tickets, [], '陣列長度超過上限');
  // 顯示端重整：同一份存檔而房裡比較新 → 留房裡的
  const C = new Album(); C.load(freshSave()); const old = JSON.parse(JSON.stringify(C.save)); C.unlock('01');
  assert.ok(C.load(old).kept); assert.ok(C.has('01')); const other = freshSave(); C.load(other); assert.ok(!C.has('01'), '換了一份存檔就照新的');
  ok('存檔：入冊獎勵一次、26 / 27 兩種順序、進房檢查、重整不回捲');
}

// ---------- C. 外觀開放 ----------
{
  const W = (t) => wardrobe(t);
  assert.deepEqual([W(['01']).ember.board, W(['01', '03']).ember.board, W(['01', '03']).ember.weapon, W(['01', '03', '05']).ember.weapon, W(['01', '02', '03', '04']).ember.rider, W(['01', '02', '03', '04', '05']).ember.rider], [false, true, false, true, false, true]);
  assert.equal(W(['06', '07']).ray.board, true); assert.equal(W(['06', '07']).ember.board, false, '各站分開算');
  const t14 = IDS.slice(0, 13).concat('27'), t15 = IDS.slice(0, 14).concat('27');
  assert.deepEqual([W(['27']).dawn.board, W(IDS.slice(0, 20)).dawn.board, W(t14).dawn.weapon, W(t15).dawn.weapon, W(IDS.slice(0, 15)).dawn.weapon, W(IDS.slice(0, 26)).dawn.rider, W(IDS).dawn.rider], [true, false, false, true, false, false, true]);
  const A = new Album(); A.unlock('27'); for (const id of IDS.slice(0, 13)) A.unlock(id);
  assert.equal(A.op({ op: 'outfit', side: 'A', part: 'weapon', suit: 'dawn' }).ok, false); A.unlock('14');
  assert.equal(A.op({ op: 'outfit', side: 'A', part: 'weapon', suit: 'dawn' }).ok, true, '15 張之前先拿到小宇也不漏發');
  assert.equal(A.op({ op: 'outfit', side: 'B', part: 'board', suit: 'ember' }).ok, true); assert.equal(A.op({ op: 'outfit', side: 'B', part: 'rider', suit: 'kiln' }).ok, false, '沒開放不能穿');
  assert.equal(A.op({ op: 'outfit', side: 'B', part: 'board', suit: null }).ok, true); assert.deepEqual(A.save.outfit, { A: { rider: null, weapon: 'dawn', board: null }, B: { rider: null, weapon: null, board: null } }, 'A、B 各存一組，可個別恢復原裝');
  assert.deepEqual([slotCount(IDS.slice(0, 9)), slotCount(IDS.slice(0, 10))], [1, 2]);
  ok('衣櫃：2 / 3 / 5 位開板、七槍、角色；晨曦看第 27 張、15 張與全簿；A、B 各存');
}

// ---------- D. 抽卡、保底、星砂 ----------
{
  const station = (rand) => { const A = new Album(rand); A.unlock('02'); return A; };
  const draw = (A) => A.op({ op: 'draw', tx: tx(), rev: A.save.rev });
  // 沒過夜市：支援站沒開
  const Z = new Album(); Z.unlock('01'); assert.equal(Z.op({ op: 'draw', tx: tx(), rev: Z.save.rev }).why, 'closed');
  // 最壞情況：亂數永遠抽到「已擁有」的那幾張 → 第 88 抽集滿（1 + 29 × 3）
  let A = station(() => 0); A.save.pass = 100;
  let n = 0, firstNew = null; while (missing(A.save).length) { const r = draw(A); assert.ok(r.ok); n++; if (n === 1) firstNew = r.res.isNew; if (n > 120) break; }
  assert.equal(firstNew, true, '第一抽必是新卡'); assert.equal(n, 88, '最慢第 88 抽集齊'); assert.equal(A.save.pass, 12); assert.equal(A.save.dust, 10 + 58 * COST.dup, '58 次重複各轉 20 砂');
  assert.equal(draw(A).why, 'full', '滿池關閉抽取'); assert.equal(drawPool(A.save).full, true); assert.equal(A.save.pity, 0);
  const cv = A.op({ op: 'convert', tx: tx(), rev: A.save.rev }); assert.ok(cv.ok); assert.equal(A.save.pass, 11); assert.equal(A.save.dust, 10 + 1160 + 20, '集滿後券直接換 20 砂');
  // 運氣好 30 抽就滿
  let k = 0; A = station(() => (k++ % 30) / 30 + 0.01); A.save.pass = 30; for (let i = 0; i < 30; i++) assert.equal(draw(A).res.isNew, true); assert.equal(missing(A.save).length, 0); assert.equal(A.save.pity, 0);
  // 池與機率的說明
  A = station(() => 0); A.save.pass = 9; assert.deepEqual(drawPool(A.save).pool.map((x) => +x.p.toFixed(4)), Array(30).fill(0.0333)); draw(A); draw(A); draw(A);
  const P = drawPool(A.save); assert.ok(P.guaranteed && P.pool.length === 29 && P.pool.every((x) => !x.have && x.p === 1 / 29), '連兩次重複：下一抽只從缺卡抽');
  // 無券連點、重送、修訂號
  A = station(() => 0.5); assert.equal(A.save.pass, 1); const t1 = tx(), rev = A.save.rev;
  const r1 = A.op({ op: 'draw', tx: t1, rev }); assert.ok(r1.ok && r1.res.isNew);
  const r2 = A.op({ op: 'draw', tx: t1, rev }); assert.ok(r2.ok && r2.replay); assert.deepEqual(r2.res, r1.res, '重送回原結果'); assert.equal(A.save.pass, 0);
  assert.equal(A.op({ op: 'draw', tx: tx(), rev }).why, 'rev', '舊畫面送來的不收'); for (let i = 0; i < 5; i++) assert.equal(draw(A).why, 'pass'); assert.equal(A.save.pass, 0, '沒有負餘額');
  const saved = JSON.parse(JSON.stringify(A.save)); const A2 = new Album(() => 0.9); A2.load(saved);
  assert.deepEqual(A2.op({ op: 'draw', tx: t1, rev: 0 }).res, r1.res, '存檔回復後重送仍是原結果，不能離線重抽');
  // 指定兌換、升級封頂
  A = station(() => 0); A.save.dust = 79; assert.equal(A.op({ op: 'redeem', tx: tx(), rev: A.save.rev, card: 'orbit' }).why, 'dust'); A.save.dust = 400; A.save.pity = 1;
  assert.ok(A.op({ op: 'redeem', tx: tx(), rev: A.save.rev, card: 'orbit' }).ok); assert.deepEqual([A.save.cards.orbit, A.save.dust, A.save.pity], [1, 320, 1], '兌換不重置保底');
  assert.equal(A.op({ op: 'redeem', tx: tx(), rev: A.save.rev, card: 'orbit' }).why, 'card'); assert.equal(A.op({ op: 'upgrade', tx: tx(), rev: A.save.rev, card: 'ray' }).why, 'card', '沒有的卡不能升');
  assert.ok(A.op({ op: 'upgrade', tx: tx(), rev: A.save.rev, card: 'orbit' }).ok); assert.ok(A.op({ op: 'upgrade', tx: tx(), rev: A.save.rev, card: 'orbit' }).ok);
  assert.deepEqual([A.save.cards.orbit, A.save.dust], [3, 200], 'I→II 40、II→III 80'); assert.equal(A.op({ op: 'upgrade', tx: tx(), rev: A.save.rev, card: 'orbit' }).why, 'card', '封頂');
  // 支援槽
  A.save.cards.ray = 1; assert.equal(A.op({ op: 'slot', i: 1, card: 'ray' }).why, 'slot'); assert.ok(A.op({ op: 'slot', i: 0, card: 'orbit' }).ok); assert.equal(A.op({ op: 'slot', i: 0, card: 'kiln' }).why, 'card');
  for (const id of IDS.slice(2, 11)) A.unlock(id); assert.ok(A.op({ op: 'slot', i: 1, card: 'orbit' }).ok); assert.deepEqual(A.save.slots, [null, 'orbit'], '同卡不疊裝：移過去');
  assert.ok(A.op({ op: 'slot', i: 0, card: 'ray' }).ok); assert.ok(A.op({ op: 'slot', i: 1, card: null }).ok); assert.deepEqual(A.save.slots, ['ray', null]);
  // 釘選與已讀
  assert.ok(A.op({ op: 'pin', id: '20' }).res.on); assert.equal(A.op({ op: 'pin', id: '02' }).ok, false); A.unlock('20'); assert.deepEqual(A.save.pins, [], '入冊後自動取下');
  assert.ok(A.save.unread.length > 0); A.op({ op: 'read', id: '20' }); assert.ok(!A.save.unread.includes('20')); A.op({ op: 'read', all: true }); assert.deepEqual(A.save.unread, []);
  ok('支援站：1/30 等機率、連兩重複保底、最慢 88 抽、滿池關閉、指定兌換、升級封頂、無券連點、重送不重抽');
}

// ---------- E. 解鎖判定：每張的正例與差一項 ----------
{
  const T = (lv, f, two = false) => { const g = mk(lv, two); f(g); return g; };
  // 01、03
  let g = T(1, (g) => { track(g, 'prop', { pid: 1, kind: 'cylinder' }); track(g, 'prop', { pid: 2, kind: 'relay' }); track(g, 'prop', { pid: 2, kind: 'relay' }); track(g, 'prop', { pid: 9, kind: 'kiosk' }); });
  assert.ok(none(g, '01', '03'), '兩件 + 武器亭 + 同一件重複：還不夠'); track(g, 'prop', { pid: 3, kind: 'sign' }); assert.ok(has(g, '01', '03'));
  // 04 / 15 / 24
  for (const [lv, need, id] of [[1, 5, '04'], [3, 5, '15'], [5, 10, '24']]) {
    g = T(lv, (g) => { for (let i = 0; i < need - 1; i++) { track(g, 'obpass', { hid: i }); track(g, 'obpass', { hid: i }); } });
    assert.ok(none(g, id), `${id} 差一道`); track(g, 'obpass', { hid: 99 }); assert.ok(has(g, id));
  }
  g = T(2, (g) => { for (let i = 0; i < 6; i++) track(g, 'obpass', { hid: i }); }); assert.deepEqual(g.album.save.tickets, [], '第二關的跳蹲沒有票');
  // 05
  g = T(1, (g) => { track(g, 'perfect', { shot: 7 }); track(g, 'perfect', { shot: 7 }); }); assert.ok(none(g, '05'), '同一個威脅算一次'); track(g, 'perfect', { shot: 8 }); assert.ok(has(g, '05'));
  // 06 / 10 同發；07
  g = T(2, (g) => track(g, 'clear', { cells: 1 })); assert.ok(has(g, '07') && none(g, '06', '10'));
  g = T(2, (g) => track(g, 'clear', { cells: 2 })); assert.ok(has(g, '06', '07') && none(g, '10'));
  g = T(2, (g) => track(g, 'clear', { cells: 3 })); assert.ok(has(g, '06', '07', '10'), '滿電同時給 06 和 10'); assert.equal(evs(g.events, 'ticket').length, 3);
  // 08、09
  g = T(2, (g) => { track(g, 'lockkill', { eid: 4 }); track(g, 'lockkill', { eid: 4 }); }); assert.ok(none(g, '09')); track(g, 'lockkill', { eid: 5 }); assert.ok(has(g, '09')); track(g, 'fork2'); assert.ok(has(g, '08'));
  // 11：五道沖壓帶
  g = T(3, (g) => { for (const at of [32, 52, 56, 78]) track(g, 'press', { at }); track(g, 'press', { at: 16 }); }); assert.ok(none(g, '11'), '少一道'); track(g, 'press', { at: 101 }); assert.ok(has(g, '11'));
  // 13、14
  g = T(3, (g) => { track(g, 'valve', { pid: 1 }); track(g, 'valve', { pid: 1 }); }); assert.ok(none(g, '14')); track(g, 'valve', { pid: 2 }); track(g, 'armor'); assert.ok(has(g, '13', '14'));
  // 16 / 18 / 19：18、19 只算親手選的
  g = T(4, (g) => { track(g, 'pick', { pick: 'R', manual: true }); track(g, 'pick', { pick: 'R', manual: true }); }); assert.ok(none(g, '16', '18')); track(g, 'pick', { pick: 'R', manual: true }); assert.ok(has(g, '18') && none(g, '16', '19'));
  g = T(4, (g) => { track(g, 'pick', { pick: 'L', manual: true }); track(g, 'pick', { pick: 'L', manual: true }); track(g, 'pick', { pick: 'L', manual: false }); }); assert.ok(none(g, '19', '16'), '逾時走左不算親手選');
  g = T(4, (g) => { for (let i = 0; i < 3; i++) track(g, 'pick', { pick: 'L', manual: true }); }); assert.ok(has(g, '19') && none(g, '18', '16'));
  g = T(4, (g) => { track(g, 'pick', { pick: 'L', manual: false }); track(g, 'pick', { pick: 'R', manual: true }); track(g, 'cut'); }); assert.ok(has(g, '16', '20') && none(g, '18', '19'));
  // 21 / 22 / 23
  const e = (o) => ({ len: 2, solo: true, wrong: false, copilot: false, rec: ['solo', null, null], ...o });
  g = T(5, (g) => track(g, 'echo', e({ solo: false, wrong: false }))); assert.ok(has(g, '22') && none(g, '21', '23'), '停滯提示：沒錯射仍給 22');
  g = T(5, (g) => track(g, 'echo', e({ solo: false, wrong: true }))); assert.ok(none(g, '21', '22', '23'), '射錯：都沒有');
  g = T(5, (g) => track(g, 'echo', e({ len: 4, copilot: true, solo: false }))); assert.ok(none(g, '21', '22', '23'), '副駕補完不算');
  g = T(5, (g) => { track(g, 'echo', e({ len: 4, solo: false, wrong: true, rec: ['solo', 'solo', 'assist'] })); }); assert.ok(none(g, '21', '23'), '四步組不是獨立完成');
  g = T(5, (g) => { track(g, 'echo', e({ len: 3, solo: true, rec: ['solo', 'solo', null] })); }); assert.ok(none(g, '21', '23'), '三步組不算 21；只有兩組不算 23');
  g = T(5, (g) => { track(g, 'echo', e({ len: 4, solo: true, rec: ['solo', 'solo', 'solo'] })); }); assert.ok(has(g, '21', '22', '23'));
  // 25
  g = T(5, (g) => { track(g, 'core'); track(g, 'core'); }); assert.ok(none(g, '25')); track(g, 'core'); assert.ok(has(g, '25'));
  // 關卡不對不給；練習、再戰首領、快線不收
  g = T(3, (g) => { track(g, 'core'); track(g, 'core'); track(g, 'core'); track(g, 'cut'); track(g, 'fork2'); track(g, 'prop', { pid: 1, kind: 'sign' }); }); assert.deepEqual(g.album.save.tickets, []);
  g = mk(0); g.practice = true; g.start('rail', { level: 1 }); assert.equal(g.rail.alb, null, '練習不收集');
  g = mk(0); g.start('express', {}); assert.equal(g.rail.alb, null, '快線不能代替主線');
  g = mk(0); g.start('railboss', { level: 2 }); for (let i = 0; i < 9; i++) track(g, 'obpass', { hid: i }); track(g, 'lockkill', { eid: 1 }); track(g, 'lockkill', { eid: 2 }); track(g, 'fork2');
  assert.deepEqual(g.album.save.tickets, []); track(g, 'clear', { cells: 3 }); assert.deepEqual(g.album.save.tickets, ['07'], '再戰首領只拿得到擊敗型');
  ok('解鎖判定：25 個事件條件的正例與差一項、關卡限定、練習 / 快線 / 再戰首領');
}

// ---------- F. 接線：真的打一遍 ----------
{
  const run = (lv, o = {}, two = false) => { const g = mk(lv, two); const log = play(g, o); return { g, log }; };
  let r = run(1); assert.equal(r.g.result, 'clear'); assert.ok(has(r.g, '01', '02', '03', '04'), '第一關：物件、首領、招牌、五道跳蹲');
  assert.deepEqual(evs(r.log, 'ticket').map((e) => e.tid).sort(), r.g.album.save.tickets, '每張票各亮一次小圖示');
  assert.deepEqual([r.g.album.save.pass, r.g.album.save.dust], [4 + 1, 40 + 5], '四張票 + 通關獎勵'); assert.deepEqual(r.g.snapshot().album.fresh.sort(), ['01', '02', '03', '04']);
  // 重玩：票不重發，通關獎勵再給一次；同一局不重領
  const g1 = r.g; g1.start('rail', { level: 1 }); assert.deepEqual(g1.album.fresh, [], '新的一局：清空本局新票'); play(g1); assert.deepEqual([g1.album.save.tickets.length, g1.album.save.pass, g1.album.save.dust], [4, 6, 50]);
  assert.equal(g1.album.pay(`${g1.run}:L1:clear`, 1, 5), false, '同一局同一項只發一次');
  // 失敗也保留已達成的票（沒通關 → 沒有 02）
  r = run(1, { core: false }); assert.equal(r.g.result, 'fail'); assert.ok(has(r.g, '01', '03', '04') && none(r.g, '02')); assert.deepEqual([r.g.album.save.pass, r.g.album.save.dust], [3, 30], '失敗沒有通關獎勵');
  r = run(1, { hazard: false, props: false }); assert.ok(none(r.g, '01', '03', '04'), '不跳不蹲、不打物件');
  r = run(2); assert.ok(has(r.g, '06', '07', '10'), '第二關滿電：06 與 10 同發'); assert.equal(r.g.rail.skiff.cells, 3);
  r = run(3); assert.ok(has(r.g, '11', '12', '14', '15'));
  r = run(3, { dodge: false }); assert.ok(none(r.g, '11'), '不閃沖壓帶');
  r = run(4, { pick: () => 'R' }); assert.ok(has(r.g, '17', '18', '20') && none(r.g, '16', '19'));
  r = run(4, { pick: () => 'L' }); assert.ok(has(r.g, '17', '19') && none(r.g, '16', '18'));
  r = run(4, { pick: () => null, cut: false }); assert.ok(has(r.g, '17') && none(r.g, '16', '18', '19', '20'), '三次都逾時走左：不給 19；沒截斷：不給 20');
  r = run(4, { pick: (i) => (i === 1 ? 'R' : 'L') }, true); assert.ok(has(r.g, '16', '17') && none(r.g, '18', '19'), '18 / 19 要分兩局拿');
  r = run(5); assert.ok(has(r.g, '21', '22', '23', '24', '25', '27')); assert.ok(!r.g.album.has('26'));
  r = run(5, { echo: 'wrong1' }, true); assert.ok(has(r.g, '24', '25', '27') && none(r.g, '21', '22', '23'), '每組先射錯一次');
  r = run(5, { echo: 'none' }); assert.ok(none(r.g, '21', '22', '23'), '全交給副駕');
  r = run(5, { hazard: false }); assert.ok(none(r.g, '24'));
  // 練習與再戰首領
  let g = mk(0); g.practice = true; g.start('rail', { level: 1 }); play(g); assert.deepEqual([g.album.save.tickets.length, g.album.save.pass], [0, 0], '練習：沒有票也沒有獎勵');
  g = mk(0); g.start('railboss', { level: 3 }); play(g); assert.equal(g.result, 'clear'); assert.deepEqual(g.album.save.tickets, ['12']); assert.deepEqual([g.album.save.pass, g.album.save.dust], [1, 10], '再戰首領：只有擊敗型的票，沒有通關獎勵');
  ok('接線：五關實打、06/10 同發、18/19 分局、21–23 的提示 / 錯射 / 副駕、失敗保留、練習與再戰首領');
}
{
  // 05：兩次完美側閃（兩顆不同的來彈）
  const g = mk(1); g.players.A.taught = true; let seq = 5e6, want = 0;
  while (g.phase === 'playing' && g.lt < 70 && !g.album.has('05')) {
    const p = g.players.A, s = g.rail.shots.find((x) => !x.done && x.target === 'A' && x.kind !== 'band');
    if (s && s.as - g.lt <= 0.14 && s.as - g.lt > 0) want = p.wx >= s.to[0] ? (p.pos > 0.3 ? -0.9 : 0.9) : -0.9;
    g.slide('A', { p: want, seq: ++seq, t: seq * 16 }); g.hp = 5; g.update(DT);
  }
  assert.ok(g.album.has('05'), '兩次完美側閃'); assert.ok(g.rail.alb.perf.size >= 2);
  // 08：分流槍同一扳機打到兩台
  const f = mk(2); tick(f, 10); while (f.enemies.length < 2 && f.lt < 60) f.update(DT);
  const [e1, e2] = f.enemies; e2.pos = [e1.pos[0] + 1.2, e1.pos[1], e1.pos[2]]; e1.hp = 5; e2.hp = 5; equip(f, 'A', 'fork');
  fire(f, 'A', weakWorld(e1.type, e1.pos)); assert.ok(f.album.has('08'), '分流槍一次打中兩台'); assert.ok(e1.hp < 5 && e2.hp < 5);
  const f2 = mk(2); tick(f2, 10); while (f2.enemies.length < 1 && f2.lt < 60) f2.update(DT); equip(f2, 'A', 'fork'); f2.enemies.length = 1; f2.enemies[0].hp = 5;
  fire(f2, 'A', weakWorld(f2.enemies[0].type, f2.enemies[0].pos)); assert.ok(!f2.album.has('08'), '旁邊沒有第二台');
  // 09：兩名鎖著艇、還沒出膛的敵人
  const k = mk(2); tick(k, 10); while (k.enemies.length < 2 && k.lt < 60) k.update(DT);
  const kill = (e) => { e.hp = 1; e.target = 'skiff'; e.fired = false; fire(k, 'A', weakWorld(e.type, e.pos)); };
  kill(k.enemies[0]); assert.ok(!k.album.has('09')); while (k.enemies.length < 1 && k.lt < 80) k.update(DT);
  const e3 = k.enemies[0]; e3.hp = 1; e3.target = 'skiff'; e3.fired = true; fire(k, 'A', weakWorld(e3.type, e3.pos)); assert.ok(!k.album.has('09'), '已經出膛的不算');
  while (k.enemies.length < 1 && k.lt < 100) k.update(DT); kill(k.enemies[0]); assert.ok(k.album.has('09'));
  // 13：破鉚槍敲開還有甲的盾牆
  const b = mk(3); let arm = null; while (b.phase === 'playing' && b.lt < 110 && !(arm = b.enemies.find((x) => RAIL_TYPES[x.type].armor && !bastionOpen(x, b.lt) && x.pos[2] > -14))) { b.update(DT); bot(b, 'A', { shoot: false }); b.hp = 5; }
  assert.ok(arm, '場上有盾牆'); fire(b, 'A', enemyCenter(arm.type, arm.pos)); assert.ok(!b.album.has('13'), '手槍打在甲上不算');
  equip(b, 'A', 'breaker'); fire(b, 'A', enemyCenter(arm.type, arm.pos)); assert.ok(b.album.has('13'));
  ok('接線：05 完美側閃、08 分流雙中、09 鎖艇擊破、13 破甲');
}

// ---------- G. 快線的經濟與成長模式 ----------
{
  // 標準快線通關：2 券 25 砂；票一張都不會有
  let g = mk(0); g.unlocked = true; g.start('express', {}); play(g); assert.equal(g.result, 'clear');
  assert.deepEqual([g.album.save.pass, g.album.save.dust, g.album.save.tickets.length], [2, 25, 0]);
  // 指定種子 / 固定路線：不發
  g = mk(0); g.start('express', { seed: 5 }); play(g); assert.deepEqual([g.album.save.pass, g.album.save.dust], [0, 0], '測試種子不發');
  g = mk(0); g.start('express', { fixed: true }); play(g); assert.deepEqual([g.album.save.pass, g.album.save.dust], [0, 0]);
  // 第二區之後敗北：1 券 10 砂；退回大廳再開也不重發
  g = mk(0); g.start('express', {}); play(g, {}, 125); assert.equal(g.rail.ex.zone, 2); assert.deepEqual([g.album.save.pass, g.album.save.dust], [1, 10]);
  g.hp = 0; g.takeHit?.({ side: 'A' }); g.resetMatch(); assert.deepEqual([g.album.save.pass, g.album.save.dust], [1, 10]);

  // 成長模式
  const toDraft = (g) => { let k = 0; while (g.phase === 'playing' && !g.rail.ex.draft && k++ < 120 * 70) { g.update(DT); bot(g, 'A', {}); if (g.players.B.connected) bot(g, 'B', {}); } return g.rail.ex.draft; };
  const grow = (cards, slots, two = false, seed) => { const g = mk(0, two); g.unlocked = true; g.album.unlock('02'); for (const id of IDS.slice(2, 12)) g.album.unlock(id); Object.assign(g.album.save.cards, cards); g.album.save.slots = slots; g.album.save.pass = 0; g.album.save.dust = 0;
    if (seed != null) g.start('express', { seed, trusted: true, grow: true }); else { assert.ok(g.albumOp({ op: 'growRoll' }).ok); const plan = g.snapshot().album.grow; assert.equal(plan.zones.length, 3); assert.ok(g.albumOp({ op: 'growGo' }).ok); assert.equal(g.rail.ex.seed, plan.seed, '出發的就是預告的那一班'); } return g; };
  g = grow({ ember: 2, ray: 3 }, ['ember', 'ray']); assert.deepEqual(g.rail.grow.cards, { ember: 2, ray: 3 }, '出發時鎖定'); g.album.save.slots = [null, null]; assert.deepEqual(g.rail.grow.cards, { ember: 2, ray: 3 });
  assert.equal(g.rail.opt.test, false); assert.equal(g.snapshot().surge.grow.cards.ember, 2);
  // 標準種子順序不變：同一個種子，成長與標準抽到的改裝選項一樣
  const a = mk(0); a.start('express', { seed: 99 }); const b2 = grow({ bloom: 3 }, ['bloom'], false, 99);
  assert.deepEqual(toDraft(b2).opts, toDraft(a).opts, '成長模式不動標準種子的改裝順序');
  // 餘電存摺：II 級每 3 次完美側閃補 1 發（各人各自累積），彈量不超上限
  g = grow({ ember: 2 }, ['ember'], true, 7); tick(g, 3); const pA = g.players.A, pB = g.players.B; pA.ammo = 3; pB.ammo = 3;
  expressOn(g, 'perfect', 'A'); expressOn(g, 'perfect', 'A'); assert.equal(pA.ammo, 3); expressOn(g, 'perfect', 'B'); expressOn(g, 'perfect', 'A'); assert.deepEqual([pA.ammo, pB.ammo, g.rail.grow.ember.A, g.rail.grow.ember.B], [4, 3, 0, 1]);
  pA.ammo = 8; for (let i = 0; i < 3; i++) expressOn(g, 'perfect', 'A'); assert.deepEqual([pA.ammo, g.rail.grow.ember.A], [8, 0], '滿彈：計數照清、不超上限');
  pA.ex.own.push('recover'); pA.ammo = 5; g.rail.grow.ember.A = 2; expressOn(g, 'perfect', 'A'); assert.equal(pA.ammo, 8, '先算局內餘電回收 +2，再補本卡 +1');
  // 晨光補給
  const ray = (lv, hp1, hp2) => { const g = grow({ ray: lv }, ['ray'], false, 7); const out = []; play(g, { card: 0, tick: (g) => { if (g.rail.ex.zone === 0 && g.lt > 59.5 && g.lt < 59.6) g.hp = hp1; if (g.rail.ex.zone === 1 && g.lt > 119.5 && g.lt < 119.6) g.hp = hp2; if (g.rail.ex.draft && !g.rail.ex.draft.seen) { g.rail.ex.draft.seen = true; out.push(g.hp); } } }, 125); return out; };
  assert.deepEqual(ray(1, 3, 3), [3, 4], 'I：只有第二次轉場補 1'); assert.deepEqual(ray(2, 5, 3), [5, 4], 'II：第一次有缺血的轉場'); assert.deepEqual(ray(2, 3, 3), [4, 3], 'II：只一次');
  assert.deepEqual(ray(3, 3, 3), [4, 4], 'III：兩次各補 1'); assert.deepEqual(ray(3, 5, 5), [5, 5], '滿血不留');
  // 備用彈匣：進首領戰才有；局內緊急供電先結算
  g = grow({ kiln: 2 }, ['kiln'], true, 7); play(g, {}, 30); assert.deepEqual(g.rail.grow.kiln, { A: 0, B: 0 }); g.players.A.ammo = 0; expressEmpty(g, 'A'); assert.equal(g.players.A.ammo, 0, '沿途不生效');
  play(g, {}, 181); assert.equal(g.rail.ex.zone, 3); assert.deepEqual(g.rail.grow.kiln, { A: 4, B: 4 }, '每人各 4 發');
  const q = g.players.A; q.ex.own = ['reserve']; q.ex.reserveZone = -1; q.ammo = 0; expressEmpty(g, 'A'); assert.deepEqual([q.ammo, g.rail.grow.kiln.A], [EXPRESS.reserve, 4], '先用局內緊急供電');
  q.ammo = 0; expressEmpty(g, 'A'); assert.deepEqual([q.ammo, g.rail.grow.kiln.A], [4, 0]); q.ammo = 0; expressEmpty(g, 'A'); assert.equal(q.ammo, 0, '用完就沒了'); assert.equal(g.rail.grow.kiln.B, 4);
  g = grow({ kiln: 3 }, ['kiln'], false, 7); g.rail.ex.zone = 3; g.rail.grow.kiln.A = 6; g.players.A.ammo = 0; expressEmpty(g, 'A'); assert.deepEqual([g.players.A.ammo, g.rail.grow.kiln.A], [6, 0]);
  g.rail.grow.kiln.A = 11; g.players.A.ammo = 0; expressEmpty(g, 'A'); assert.deepEqual([g.players.A.ammo, g.rail.grow.kiln.A], [8, 3], '超過匣容留到下一次');
  // 調度特權
  g = grow({ bloom: 1 }, ['bloom'], false, 7); let d = toDraft(g); let before = [...d.opts.A]; assert.equal(g.snapshot().surge.draft.reroll, true);
  assert.ok(g.draftReroll('A')); assert.equal(d.opts.A[0], before[0], 'I：只換右邊'); assert.ok(d.opts.A[1] !== before[1] && !before.includes(d.opts.A[1])); assert.equal(g.rail.grow.rerolls, 0);
  assert.equal(g.draftReroll('A'), false, '單次選擇最多重抽一次'); assert.equal(g.snapshot().surge.draft.reroll, false);
  g = grow({ bloom: 3 }, ['bloom'], true, 7); d = toDraft(g); before = { A: [...d.opts.A], B: [...d.opts.B] }; g.draftPick('B', 0); const keepB = [...d.opts.B];
  assert.ok(g.draftReroll('A')); assert.ok(d.opts.A.every((x) => !before.A.includes(x)), '整組換掉，不含被換走的'); assert.deepEqual(d.opts.B, keepB, '已選的人不變'); assert.equal(g.rail.grow.rerolls, 1, '全隊共用一次');
  assert.equal(g.draftReroll('B'), false); g.draftPick('A', 0); tick(g, 1.2); d = toDraft(g); assert.ok(d && d.n === 1); assert.ok(g.draftReroll('B'), 'III：第二次改裝還能再換一次'); assert.equal(g.rail.grow.rerolls, 0);
  for (const s of ['A', 'B']) assert.ok(d.opts[s].every((x) => !g.players[s].ex.own.includes(x)), '排除已持有');
  // 候選不足：只換有候選的；完全換不了不扣次數
  g = grow({ bloom: 2 }, ['bloom'], false, 7); d = toDraft(g); g.players.A.ex.own = EX_IDS.filter((x) => !d.opts.A.includes(x)).slice(0, 3); const o0 = [...d.opts.A];
  assert.ok(g.draftReroll('A')); assert.ok(d.opts.A[0] !== o0[0] && d.opts.A[1] === o0[1], '只有一張候選：只換一張'); assert.equal(g.rail.grow.rerolls, 0);
  g = grow({ bloom: 2 }, ['bloom'], false, 7); d = toDraft(g); g.players.A.ex.own = EX_IDS.filter((x) => !d.opts.A.includes(x)); assert.equal(g.draftReroll('A'), false); assert.equal(g.rail.grow.rerolls, 1, '換不了：不扣次數');
  // 單人：射改裝門上方的重抽徽章
  g = grow({ bloom: 2 }, ['bloom'], false, 7); d = toDraft(g); before = [...d.opts.A]; g.players.A.cd = 0; g.fire('A', ...aimAtWorld(rerollPos())); assert.ok(d.rerolled && d.opts.A.every((x) => !before.includes(x)));
  g = mk(0); g.start('express', { seed: 7 }); d = toDraft(g); assert.equal(g.draftReroll('A'), false, '標準快線沒有重抽');
  // 回聲筆記：序列多留的秒數
  assert.deepEqual(GROW.orbit, [0, 0.5, 1, 1.5]); g = grow({ orbit: 3 }, ['orbit'], false, 7); assert.equal(g.snapshot().surge.grow.hold, 1.5);
  // 返程保單：過一區之後血量歸零才理賠，每班一次；沒過第一區不賠；測試局不賠
  const dawn = (until, o = {}) => { const g = grow({ dawn: 2 }, ['dawn'], false, o.seed); if (o.test) g.rail.opt.test = true; play(g, {}, until); const base = g.album.save.dust; while (g.phase === 'playing') { g.hp = 1; g.takeHit({ side: 'A' }); g.update(DT); } return [g.result, g.album.save.dust - base]; };
  assert.deepEqual(dawn(70), ['fail', 10]); assert.deepEqual(dawn(30), ['fail', 0], '第一區就倒：不賠'); assert.deepEqual(dawn(70, { test: true }), ['fail', 0]);
  // 成長成績另外記，不蓋標準快線
  g = grow({ ray: 1 }, ['ray']); play(g); assert.equal(g.result, 'clear'); assert.ok(g.album.save.bestGrow > 0); assert.equal(g.bestExpress || 0, 0, '不寫進標準成績'); assert.equal(g.snapshot().best, g.album.save.bestGrow);
  assert.deepEqual([g.album.save.pass, g.album.save.dust], [2, 25], '成長快線一樣發 2 券 25 砂'); assert.ok(g.buttons.find((x) => x.mode === 'express').grow, '結算：再跑一班・成長');
  ok('快線經濟與成長模式：六張支援卡、重抽候選、出發鎖定、成績分開、標準種子順序不變');
}

// ---------- H. 我的車票：開關、射擊轉交、選關鎖住 ----------
{
  const g = mk(0); const tk = g.buttons.find((b) => b.album); assert.ok(tk && tk.label === '整備車庫');
  for (const o of g.buttons) if (!o.album) assert.ok(Math.hypot(o.x - tk.x, o.y - tk.y) > o.r + tk.r + 12, '不和別的靶重疊');
  g.players.A.cd = 0; g.fire('A', ...toAim(tk.x, tk.y)); assert.equal(g.albumOpen, true); assert.deepEqual(g.buttons, [], '開著的時候沒有選關靶');
  tick(g, 0.3); const lv1 = 131 + 223; g.fire('A', ...toAim(lv1, 545)); assert.equal(g.phase, 'lobby', '射到原本第一關的位置也不會開始'); assert.ok(g.events.some((e) => e.k === 'ashot' && Math.abs(e.x - lv1) < 1));
  g.albumOp({ op: 'close' }); assert.equal(g.albumOpen, false); assert.ok(g.buttons.length >= 7);
  g.albumOp({ op: 'open' }); g.start('rail', { level: 1 }); assert.equal(g.albumOpen, false, '開始遊戲就收起來'); assert.equal(g.albumOp({ op: 'open' }).ok, false, '戰鬥中不能開');
  play(g, { hazard: false, dodge: false, shoot: false }); tick(g, 2.2); assert.ok(!g.buttons.find((b) => b.album), '結算畫面沒有入口：回首頁才整備'); assert.ok(g.buttons.find((b) => b.lobby)); assert.equal(g.albumOp({ op: 'open' }).ok, false);
  g.resetMatch(); g.album.unlock('01'); assert.ok(g.buttons.find((b) => b.album).dot, '有未讀：亮小圓點');
  // 手機只能換自己那一側的外觀
  g.album.unlock('03'); g.players.B.connected = true; g.albumOp({ op: 'open' }, 'B'); g.albumOp({ op: 'outfit', side: 'A', part: 'board', suit: 'ember' }, 'B'); g.albumOp({ op: 'close' }); assert.deepEqual([g.album.save.outfit.A.board, g.album.save.outfit.B.board], [null, 'ember']);
  // 關掉乘客簿的房間（opts.album === false）照常運作
  const off = mk(1, false, { album: false }); play(off, {}, 20); assert.equal(off.album, null);
  ok('我的車票：大廳與結算的入口、開著時射擊轉交頁面、手機只換自己的外觀');
}
console.log('全部通過');
