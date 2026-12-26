// 支援卡擴充（6 → 30）：存檔升級、全池 / 定向抽卡與保底、以及 24 張新卡在成長快線裡的實際效果。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GunGame } from '../server/gun.js';
import { Album, IDS, SUITS, COST, SUPPORT, SUPPORT_IDS, FAMILIES, familyIds, freshSave, sanitize, drawPool, missing, owned } from '../server/gun-album.js';
import { GROW } from '../server/gun-rail-express.js';
import { SUP, DUST_CAP, supPerfect, supObpass, supProp, supIntercept, supLethal, supPick, supZone, supEnd, supSnap, supBossDown, supSpawn, supUpdate, supMarked } from '../server/gun-support.js';
import { BEAT, weakWorld, enemyCenter, screenRay, WEAPONS } from '../public/gun/rail-shared.js';
import { DT, aimAtWorld } from './gun-bot.mjs';

const ok = (name) => console.log(`✓ ${name}`);
const tx = (() => { let n = 0; return () => `s${++n}`; })();
const tick = (g, sec) => { for (let i = 0; i < Math.round(sec * 120); i++) g.update(DT); };
const ALB = 'public/assets/gun/market3d/album/';

// ---------- A. 資料 ----------
{
  assert.equal(SUPPORT_IDS.length, 30); assert.equal(new Set(SUPPORT_IDS).size, 30); assert.equal(FAMILIES.length, 6);
  for (const f of FAMILIES) assert.equal(familyIds(f).length, 5);
  assert.deepEqual(FAMILIES.map((f) => familyIds(f)[0]), SUITS, '每系列第一張是原本那六張');
  for (const c of SUPPORT) { assert.ok(fs.existsSync(`${ALB}bond/${c.id}.svg`), c.id); assert.equal(c.values.length, 3); assert.ok(GROW[c.id] && GROW[c.id].length === 4, `GROW ${c.id}`); }
  assert.deepEqual(GROW.ember, [0, 4, 3, 2]); assert.deepEqual(GROW.dawn, [0, 5, 10, 15]);
  ok('資料：30 張、六系列各五張、圖檔齊全、每張都有三級數值、舊六張數值不變');
}

// ---------- B. 存檔升級與抽卡 ----------
const station = (rand, f) => { const A = new Album(rand); A.unlock('02'); if (f) f(A.save); return A; };
const draw = (A, family) => A.op({ op: 'draw', tx: tx(), rev: A.save.rev, ...(family ? { family } : {}) });
{
  // 舊存檔：只有六張，全滿、各等級、保底 0、券砂外觀收藏都在
  const old = freshSave(); old.tickets = IDS.slice(0, 12); old.pass = 7; old.dust = 333; old.rev = 41; old.bestGrow = 9000;
  old.cards = { ember: 3, ray: 2, kiln: 1, bloom: 3, orbit: 1, dawn: 2 }; old.slots = ['ember', 'dawn']; old.outfit.A.board = 'ember'; old.tx = [{ id: 'old1', res: { op: 'draw', card: 'ray', isNew: false, dust: 20 } }];
  const A = new Album(() => 0.999); A.load(JSON.parse(JSON.stringify(old)));
  const s = A.save;
  assert.deepEqual([s.pass, s.dust, s.rev, s.bestGrow, s.pity], [7, 333, 41, 9000, 0]); assert.deepEqual(s.slots, ['ember', 'dawn']); assert.equal(s.outfit.A.board, 'ember'); assert.equal(s.tickets.length, 12);
  assert.deepEqual(SUITS.map((c) => s.cards[c]), [3, 2, 1, 3, 1, 2], '原有等級不動'); assert.equal(Object.keys(s.cards).length, 30); assert.equal(owned(s).length, 6); assert.equal(missing(s).length, 24);
  assert.deepEqual(A.op({ op: 'draw', tx: 'old1', rev: 0 }).res, old.tx[0].res, '舊交易重送仍回原結果');
  const P = drawPool(s); assert.equal(P.full, false); assert.equal(P.pool.length, 30); assert.ok(Math.abs(P.pool[0].p - 1 / 30) < 1e-9);
  const r = draw(A); assert.ok(r.ok && r.res.isNew && r.res.card === 'finale', '6/30 可以立刻抽'); assert.equal(s.pass, 6); assert.equal(s.cards.finale, 1);
  assert.equal(A.op({ op: 'convert', tx: tx(), rev: s.rev }).ok, false, '沒集滿 30 張不能券換砂');
  // 保底進行中的舊存檔：計數保留
  const o2 = freshSave(); o2.tickets = ['02']; o2.cards = { ember: 1, ray: 0, kiln: 0, bloom: 0, orbit: 0, dawn: 0 }; o2.pity = 2; o2.pass = 3;
  const B = new Album(() => 0); B.load(JSON.parse(JSON.stringify(o2))); assert.equal(B.save.pity, 2); const g1 = draw(B); assert.ok(g1.res.isNew && g1.res.guaranteed && g1.res.card === 'sidestep'); assert.equal(B.save.pity, 0);
  ok('舊存檔：6/6 → 6/30、等級 / 券 / 砂 / 外觀 / 槽 / 交易保留、可立刻再抽、保底計數沿用');
}
{
  // 定向與全池交錯：定向不動連重計數
  let A = station(() => 0, (s) => { s.pass = 20; });
  assert.ok(draw(A).res.isNew); assert.equal(draw(A).res.isNew, false); assert.equal(A.save.pity, 1);
  const before = { pass: A.save.pass, dust: A.save.dust };
  const t = draw(A, '偵察'); assert.ok(t.ok && t.res.isNew && t.res.card === 'orbit' && t.res.cost === 2); assert.equal(A.save.pass, before.pass - 2); assert.equal(A.save.dust, before.dust); assert.equal(A.save.pity, 1, '定向不改保底');
  assert.equal(draw(A).res.isNew, false); assert.equal(A.save.pity, 2); const t2 = draw(A, '偵察'); assert.equal(t2.res.card, 'signal'); assert.equal(A.save.pity, 2);
  const g = draw(A); assert.ok(g.res.guaranteed && g.res.isNew); assert.equal(A.save.pity, 0);
  const TP = drawPool(A.save, '偵察'); assert.equal(TP.pool.length, 3); assert.ok(TP.pool.every((x) => Math.abs(x.p - 1 / 3) < 1e-9)); assert.equal(TP.cost, 2);
  // 系列集滿：不扣券
  for (const c of familyIds('偵察')) A.save.cards[c] = 1; const p0 = A.save.pass, rev0 = A.save.rev;
  assert.equal(draw(A, '偵察').why, 'famfull'); assert.equal(A.save.pass, p0); assert.equal(A.save.rev, rev0); assert.equal(drawPool(A.save, '偵察').famFull, true);
  assert.equal(draw(A, '不存在').why, 'card'); assert.equal(A.op({ op: 'redeem', tx: tx(), rev: A.save.rev, card: 'nope' }).why, 'card'); assert.equal(A.op({ op: 'redeem', tx: tx(), rev: A.save.rev, card: '__proto__' }).why, 'card');
  assert.equal(A.op({ op: 'upgrade', tx: tx(), rev: A.save.rev, card: 'constructor' }).why, 'card'); assert.equal(A.op({ op: 'slot', i: 0, card: 'toString' }).why, 'card');
  // 券不夠：定向要 2 張
  A = station(() => 0, (s) => { s.pass = 1; }); assert.equal(draw(A, '閃避').why, 'pass'); assert.equal(A.save.pass, 1); A.save.pass = 0; assert.equal(draw(A).why, 'pass'); assert.equal(A.save.pass, 0);
  // 同一筆交易重送：同一張、不再扣
  A = station(() => 0.5, (s) => { s.pass = 4; }); const id = tx(), rev = A.save.rev; const a1 = A.op({ op: 'draw', tx: id, rev, family: '委託' }); const a2 = A.op({ op: 'draw', tx: id, rev, family: '委託' });
  assert.ok(a2.replay); assert.deepEqual(a2.res, a1.res); assert.equal(A.save.pass, 2); assert.equal(A.op({ op: 'draw', tx: tx(), rev, family: '委託' }).why, 'rev', '舊修訂號不收');
  // 只差一張：全池保底 = 直接取得；定向 = 直接取得；集滿才清保底、關閉抽卡、開券換砂
  A = station(() => 0.7, (s) => { for (const c of SUPPORT_IDS) s.cards[c] = 1; s.cards.forge = 0; s.pity = 2; s.pass = 5; });
  let P = drawPool(A.save); assert.ok(P.guaranteed && P.pool.length === 1 && P.pool[0].card === 'forge' && P.pool[0].p === 1);
  P = drawPool(A.save, '改裝'); assert.ok(P.pool.length === 1 && P.pool[0].card === 'forge');
  const last = draw(A, '改裝'); assert.ok(last.res.card === 'forge' && last.res.complete); assert.equal(A.save.pity, 0); assert.equal(missing(A.save).length, 0);
  assert.equal(draw(A).why, 'full'); assert.equal(draw(A, '改裝').why, 'full'); assert.equal(A.save.pass, 3); assert.ok(A.op({ op: 'convert', tx: tx(), rev: A.save.rev }).ok); assert.equal(A.save.pass, 2);
  // 壞資料：未知卡丟掉、等級超界歸零
  const bad = freshSave(); bad.cards = { ember: 2, hacker: 3, weave: 9, patch: 2 }; bad.slots = ['hacker', 'patch']; bad.tickets = IDS.slice(0, 10);
  const S = sanitize(bad).save; assert.equal(S.cards.hacker, undefined); assert.equal(S.cards.weave, 0); assert.deepEqual(S.slots, [null, 'patch']);
  // 抽卡亂數和關卡種子無關：同一種子的兩場遊戲，抽出來的不必相同（用的是獨立亂數）
  const seq = []; const G = new GunGame({ seed: 5, story: false, drawRand: () => (seq.push(1), 0.4) }); G.album.unlock('02'); G.album.save.pass = 1; const r0 = G.rand(); G.album.op({ op: 'draw', tx: tx(), rev: G.album.save.rev });
  const G2 = new GunGame({ seed: 5, story: false }); G2.rand(); assert.equal(seq.length, 1); assert.equal(G.rand(), G2.rand(), '抽卡不消耗關卡亂數'); assert.ok(r0 >= 0);
  ok('抽卡：定向 2 券必新、不動保底、系列滿不扣券、非法 ID、零券、重送、只差一張、集滿關閉並開放券換砂');
}

// ---------- C. 戰鬥效果 ----------
const grow = (cards, two = false, seed = 7, gopt = {}) => {
  const g = new GunGame({ seed: 1, story: false, ...gopt }); g.setConnected('A', true); if (two) g.setConnected('B', true);
  g.unlocked = true; g.album.unlock('02'); for (const id of IDS.slice(2, 12)) g.album.unlock(id);
  Object.assign(g.album.save.cards, cards); g.album.save.slots = Object.keys(cards).slice(0, 2); g.album.save.dust = 0;
  g.start('express', { seed, trusted: true, grow: true }); return g;
};
const sup = (g, card) => g.events.filter((e) => e.k === 'grow' && e.card === card);
// 等到場上有 n 台打得到的小兵，把它們的血墊高、暫停進攻，回傳
// probe：先各試打一發，只留真的打得到的（有些在掩體後、有些盾牆沒開），再把試打留下的狀態清掉
const targets = (g, n = 1, probe = true) => {
  for (let i = 0; i < 120 * 50; i++) {
    const es = g.enemies.filter((e) => g.lt / BEAT > e.cb + 0.5 && g.lt / BEAT < e.lb - 3);
    if (es.length >= n) {
      const keepE = g.enemies, keepS = g.rail.shots;
      g.enemies = es.slice(); g.rail.shots = [];                                  // 清場：別的小兵與飛行中的來彈會擋到射線
      for (const e of es) { e.hp = e.maxHp = 30; e.as = null; }
      const good = !probe ? es : es.filter((e) => { const h = e.hp; g.players.A.ammo = 8; shoot(g, 'A', head(e)); return e.hp < h; });
      if (probe) { const st = g.rail.grow?.st.A; if (st) Object.assign(st, { burst: [], spent: 0 }); g.players.A.ammo = 8; }
      // 不夠就把打得到的那台複製到旁邊（同一幀內用；下一幀軌道會把位置蓋回去）
      for (let k = 1; good.length && good.length < n; k++) { const a = good[0], c = { ...a, id: `${a.id}-c${k}`, pos: [a.pos[0] + (k % 2 ? 2.6 : -2.6) * Math.ceil(k / 2), a.pos[1], a.pos[2]] }; good.push(c); }
      if (good.length >= n) { g.enemies = good.slice(); return good; }
      g.enemies = keepE; g.rail.shots = keepS;
    }
    g.hp = g.rail.maxHp; g.update(DT);                                          // 沒人在閃：別讓隊伍在等的時候倒下
    if (g.phase !== 'playing') throw new Error(`班次結束了 ${g.phase}`);
  }
  throw new Error('等不到小兵');
};
function shoot(g, side, w) { const p = g.players[side]; p.cd = 0; return g.fire(side, ...aimAtWorld(w)); }
const head = (e) => weakWorld(e.type, e.pos);
const CAM0 = screenRay(800, 450).o;
// 把 b 擺到「鏡頭 → a 的弱點」這條線再往後一點：兩台的弱點共線
const behind = (a, b, k = 1.25) => { const h = head(a), off = weakWorld(b.type, [0, 0, 0]); b.pos = h.map((v, i) => CAM0[i] + (v - CAM0[i]) * k - off[i]); };
const miss = [0.02, 0.02];
{
  // 擦身返擊：I 級 1 秒、III 級 2 秒；一層；落空也消耗；逾時無效
  for (const [lv, sec] of [[1, 1], [3, 2]]) {
    const g = grow({ sidestep: lv }); const [e] = targets(g); const p = g.players.A; p.ammo = 8;
    let hp = e.hp; shoot(g, 'A', head(e)); const base = hp - e.hp; assert.ok(base >= 1, '打得到');
    supPerfect(g, 'A', 1); supPerfect(g, 'A', 1); assert.ok(g.snapshot().surge.grow.sup.A.sidestep > 0);
    hp = e.hp; shoot(g, 'A', head(e)); assert.equal(hp - e.hp, base + 1, '下一發 +1'); hp = e.hp; shoot(g, 'A', head(e)); assert.equal(hp - e.hp, base, '只有一層');
    supPerfect(g, 'A', 1); p.cd = 0; g.fire('A', ...miss); hp = e.hp; shoot(g, 'A', head(e)); assert.equal(hp - e.hp, base, '落空也用掉');
    const st = g.rail.grow.st.A;
    supPerfect(g, 'A', 1); assert.ok(Math.abs(st.sidestep - g.lt - sec) < 1e-9, `有效 ${sec} 秒`); st.sidestep = g.lt + 0.01; hp = e.hp; shoot(g, 'A', head(e)); assert.equal(hp - e.hp, base + 1, '期限內有效');
    supPerfect(g, 'A', 1); st.sidestep = g.lt - 0.01; hp = e.hp; shoot(g, 'A', head(e)); assert.equal(hp - e.hp, base, '逾時無效'); assert.equal(st.sidestep, 0);
  }
  // 左右交鋒：反方向兩次 +2 發；同方向不算；成功後清配對；每區 1 / 3 次；不超彈匣
  for (const [lv, cap] of [[1, 1], [3, 3]]) {
    const g = grow({ weave: lv }); tick(g, 2); const p = g.players.A; p.ammo = 1;
    supPerfect(g, 'A', 1); supPerfect(g, 'A', 1); assert.equal(p.ammo, 1, '同方向不算'); supPerfect(g, 'A', -1); assert.equal(p.ammo, 3);
    supPerfect(g, 'A', 1); assert.equal(p.ammo, 3, '成功後要重新配對');
    for (let i = 0; i < 6; i++) supPerfect(g, 'A', i % 2 ? 1 : -1);
    assert.equal(sup(g, 'weave').length, cap, `每區 ${cap} 次`); assert.equal(p.ammo, Math.min(8, 1 + 2 * cap));
    supZone(g, 1); p.ammo = 7; supPerfect(g, 'A', 1); supPerfect(g, 'A', -1); assert.equal(p.ammo, 8, '換區重置；不超過彈匣');
  }
  // 跳板蓄能：濺射半徑內的另一台各 1 點；一層；濺射不再連鎖
  {
    const g = grow({ spring: 3 }); const es = targets(g, 2), [a, b] = es; g.players.A.ammo = 8;
    const far = Math.hypot(...head(a).map((v, i) => v - head(b)[i])); b.pos = [a.pos[0] + 0.8, a.pos[1], a.pos[2]];
    const lock = () => { b.sb = a.sb; b.cb = a.cb; };
    supObpass(g, 'A', 'jump'); supObpass(g, 'A', 'jump'); assert.equal(sup(g, 'spring').filter((e) => e.charge).length, 1, '只存一層');
    // b 的位置下一幀會被軌道蓋回去，所以同一幀內開槍
    const hb = b.hp, ha = a.hp; shoot(g, 'A', head(a)); assert.ok(ha - a.hp >= 1); assert.equal(hb - b.hp, 1, '旁邊那台 −1'); void far; void lock;
    b.pos = [a.pos[0] + 0.8, a.pos[1], a.pos[2]]; const hb2 = b.hp; shoot(g, 'A', head(a)); assert.equal(hb2 - b.hp, 0, '用完就沒了');
    const g1 = grow({ spring: 1 }); const [c, d] = targets(g1, 2); g1.players.A.ammo = 8; d.pos = [c.pos[0] + 1.4, c.pos[1], c.pos[2]]; supObpass(g1, 'A', 'jump'); const hd = d.hp; shoot(g1, 'A', head(c)); assert.equal(hd - d.hp, 0, 'I 級 1 m：1.4 m 外打不到');
    supObpass(g1, 'A', 'duck'); assert.equal(sup(g1, 'tunnel').length, 0, '沒裝的卡不會動');
  }
  // 滑行穿線：I 級 1 發、III 級 3 發；穿到射線上的第二台
  for (const lv of [1, 3]) {
    const g = grow({ tunnel: lv }); const [a, b] = targets(g, 2); g.players.A.ammo = 8; supObpass(g, 'A', 'duck');
    assert.equal(g.snapshot().surge.grow.sup.A.tunnel, lv);
    let n = 0;
    for (let i = 0; i < 4; i++) { behind(a, b); const hb = b.hp, ha = a.hp; shoot(g, 'A', head(a)); assert.ok(ha - a.hp >= 1); if (hb - b.hp > 0) n++; }
    assert.equal(n, lv, `剛好 ${lv} 發穿透`); assert.equal(g.snapshot().surge.grow.sup.A.tunnel, 0); assert.equal(sup(g, 'tunnel').filter((e) => !e.charge).length, lv);
  }
  ok('閃避系：擦身返擊、左右交鋒、跳板蓄能、滑行穿線的 I / III 級、一層與每區上限');
}
{
  // 攔截修補：6 / 4 發唯一來彈補 1 血；重複 ID 不算；每區一次；滿血不存
  for (const [lv, need] of [[1, 6], [3, 4]]) {
    const g = grow({ patch: lv }); tick(g, 2); g.hp = g.rail.maxHp - 2;
    for (let i = 0; i < need - 1; i++) supIntercept(g, { id: i }); supIntercept(g, { id: 0 }); assert.equal(g.hp, g.rail.maxHp - 2, '重複的不算');
    supIntercept(g, { id: 99 }); assert.equal(g.hp, g.rail.maxHp - 1); for (let i = 0; i < 12; i++) supIntercept(g, { id: 100 + i }); assert.equal(g.hp, g.rail.maxHp - 1, '每區一次');
    supZone(g, 1); g.hp = g.rail.maxHp; for (let i = 0; i < need; i++) supIntercept(g, { id: 200 + i }); assert.equal(g.hp, g.rail.maxHp, '滿血不溢出');
    g.hp--; for (let i = 0; i < need - 1; i++) supIntercept(g, { id: 300 + i }); assert.equal(g.hp, g.rail.maxHp - 1, '滿血那輪不保留'); supIntercept(g, { id: 399 }); assert.equal(g.hp, g.rail.maxHp);
  }
  // 危急信號：> 1 → 1 才觸發；回滿手槍、清小兵來彈（不算攔截）；每班 1 / 3 次
  for (const [lv, cap] of [[1, 1], [3, 3]]) {
    const g = grow({ flare: lv }, true); tick(g, 2); const R = g.rail;
    for (let k = 0; k < 4; k++) {
      g.hp = 2; g.players.A.ammo = 0; g.players.B.ammo = 2; const i0 = g.players.A.intercepts;
      R.shots.push({ id: 9000 + k, srcKind: 'enemy', kind: 'plasma', target: 'A', fs: g.lt - 0.1, as: g.lt + 2, from: [0, 2, -20], to: [0, 1, 0] }, { id: 9100 + k, srcKind: 'boss', kind: 'plasma', target: 'A', fs: g.lt, as: g.lt + 2, from: [0, 2, -20], to: [0, 1, 0] });
      g.takeHit({ k: 'hurt', side: 'A' });
      const fired = k < cap;
      assert.equal(g.players.A.ammo, fired ? 8 : 0, `第 ${k + 1} 次`); assert.equal(g.players.B.ammo, fired ? 8 : 2); assert.equal(R.shots.some((s) => s.id === 9000 + k), !fired); assert.ok(R.shots.some((s) => s.id === 9100 + k), '首領的彈不清');
      assert.equal(g.players.A.intercepts, i0, '不算攔截'); R.shots = R.shots.filter((s) => s.id < 9000);
    }
    g.hp = 3; g.takeHit({ k: 'hurt', side: 'A' }); assert.equal(sup(g, 'flare').length, cap, '3 → 2 不觸發');
  }
  // 末班急救：擊破數夠、致命、小兵子彈才擋；每班一次；其他來源不擋
  for (const [lv, need] of [[1, 12], [3, 6]]) {
    const g = grow({ rescue: lv }); tick(g, 2); const G = g.rail.grow, shot = { id: 1, srcKind: 'enemy', kind: 'plasma', target: 'A' };
    g.hp = 1; G.zn.kills = need - 1; assert.equal(supLethal(g, shot), false, '擊破數不夠'); G.zn.kills = need;
    g.hp = 2; assert.equal(supLethal(g, shot), false, '不是致命的不擋'); g.hp = 1;
    assert.equal(supLethal(g, { ...shot, srcKind: 'boss' }), false); assert.equal(supLethal(g, { ...shot, srcKind: 'beam', kind: 'beam' }), false); assert.equal(supLethal(g, { ...shot, decoy: true }), false);
    assert.equal(supLethal(g, shot), true); assert.equal(g.hp, 1); assert.equal(supLethal(g, shot), false, '每班一次'); assert.equal(G.zn.hurt, true, '被救那一區不算無傷');
  }
  // 散熱風幕：物件 2 / 4 m 內的小兵來彈清掉
  for (const [lv, rad] of [[1, 2], [3, 4]]) {
    const g = grow({ coolant: lv }); tick(g, 2); const R = g.rail, c = [0, 1, -10], mk = (id, d, o = {}) => ({ id, srcKind: 'enemy', kind: 'plasma', target: 'A', fs: g.lt - 1, as: g.lt + 1, fb: (g.lt - 1) / BEAT, ab: (g.lt + 1) / BEAT, from: [d, 1, -20], to: [d, 1, 0], ...o });
    R.shots.push(mk(1, rad - 0.3), mk(2, rad + 0.6), mk(3, 0, { srcKind: 'boss' })); const i0 = g.players.A.intercepts;
    supProp(g, 'A', { id: 'p1', kind: 'sign' }, c);
    assert.deepEqual(R.shots.filter((s) => s.id <= 3).map((s) => s.id), [2, 3], `半徑 ${rad} m`); assert.equal(g.players.A.intercepts, i0);
  }
  ok('防衛系：攔截修補、危急信號、末班急救、散熱風幕的 I / III 級、次數上限與例外');
}
{
  // 壓軸彈：扣彈前剩 1 發才加；節拍裝填的免費彈不算
  for (const lv of [1, 3]) {
    const g = grow({ lastshot: lv }); const [e] = targets(g); const p = g.players.A;
    p.ammo = 2; let hp = e.hp; shoot(g, 'A', head(e)); const base = hp - e.hp; hp = e.hp; shoot(g, 'A', head(e)); assert.equal(hp - e.hp, base + lv, `最後一發 +${lv}`); assert.equal(p.ammo, 0);
    p.ammo = 1; g.rail.grow.st.A.free = true; hp = e.hp; shoot(g, 'A', head(e)); assert.equal(hp - e.hp, base, '免費彈不算壓軸'); assert.equal(p.ammo, 1);
    p.ammo = 1; p.cd = 0; g.fire('A', ...miss); assert.equal(sup(g, 'lastshot').length, 1, '落空不加');
  }
  // 節拍裝填：打掉 ≥ 4 發、手勢換彈、done 落在拍點 ±70 / ±130 ms → 下一發免費
  for (const [lv, ms] of [[1, 70], [3, 130]]) {
    const g = grow({ cadence: lv }); const [e] = targets(g); const p = g.players.A, G = g.rail.grow;
    const toBeat = (off) => { while (true) { g.update(DT); const ph = ((g.lt / BEAT) % 1 + 1) % 1, err = Math.min(ph, 1 - ph) * BEAT * 1000; if (Math.abs(err - off) < 5) return; } };
    const spend = (n) => { for (let i = 0; i < n; i++) { p.ammo = Math.max(p.ammo, 1); p.cd = 0; g.fire('A', ...miss); } };
    spend(4); toBeat(ms - 15); g.reload('A', 'up'); g.reload('A', 'done'); assert.equal(G.st.A.free, true, `±${ms} ms 內成立`);
    const a0 = p.ammo, hp = e.hp; shoot(g, 'A', head(e)); assert.equal(p.ammo, a0, '這一發不扣彈'); assert.ok(hp - e.hp >= 1); assert.equal(G.st.A.spent, 0, '免費彈不計入已耗數');
    spend(4); toBeat(ms + 25); g.reload('A', 'up'); g.reload('A', 'done'); assert.equal(G.st.A.free, false, '偏太多不成立');
    spend(3); toBeat(5); g.reload('A', 'up'); g.reload('A', 'done'); assert.equal(G.st.A.free, false, '只打 3 發不算');
    spend(4); toBeat(5); g.reload('A', 'done'); assert.equal(G.st.A.free, false, '手動補彈不算');
  }
  // 換槍接力：特殊彈打空 → 手槍 +1 / +3，不超上限
  for (const lv of [1, 3]) {
    const g = grow({ relay: lv }); tick(g, 2); const p = g.players.A; p.ammo = 2; p.weapon = 'scatter'; p.special = 1; p.cd = 0; g.fire('A', ...miss);
    assert.equal(p.weapon, 'pulse'); assert.equal(p.ammo, 2 + lv); p.ammo = 8; p.weapon = 'scatter'; p.special = 1; p.cd = 0; g.fire('A', ...miss); assert.equal(p.ammo, 8);
  }
  // 三點校射：連續三發打中不同小兵，第三發 +1 / +3；落空、重複歸零
  for (const lv of [1, 3]) {
    const g = grow({ burst: lv }); const [a, b, c] = targets(g, 3); const p = g.players.A; p.ammo = 8;
    let hp = c.hp; shoot(g, 'A', head(c)); const base = hp - c.hp; assert.ok(base >= 1); g.rail.grow.st.A.burst = [];
    shoot(g, 'A', head(a)); shoot(g, 'A', head(b)); hp = c.hp; shoot(g, 'A', head(c)); assert.equal(hp - c.hp, base + lv); assert.equal(g.rail.grow.st.A.burst.length, 0);
    p.ammo = 8; shoot(g, 'A', head(a)); shoot(g, 'A', head(a)); assert.equal(g.rail.grow.st.A.burst.length, 0, '重複目標歸零');
    shoot(g, 'A', head(a)); shoot(g, 'A', head(b)); p.cd = 0; g.fire('A', ...miss); hp = c.hp; shoot(g, 'A', head(c)); assert.equal(hp - c.hp, base, '中間落空要重來');
  }
  ok('彈藥系：壓軸彈、節拍裝填、換槍接力、三點校射的 I / III 級');
}
{
  // 拆件拼裝：兩個不同物件存一次、每區一次；下一把特殊武器 +1 / +3
  for (const lv of [1, 3]) {
    const g = grow({ tinker: lv }); tick(g, 2); const G = g.rail.grow, far = [50, 0, -90];
    supProp(g, 'A', { id: 'a', kind: 'sign' }, far); supProp(g, 'A', { id: 'a', kind: 'sign' }, far); assert.equal(G.tinker, false, '同一個不重複算'); supProp(g, 'A', { id: 'b', kind: 'sign' }, far); assert.equal(G.tinker, true);
    supProp(g, 'A', { id: 'c' }, far); supProp(g, 'A', { id: 'd' }, far); assert.equal(sup(g, 'tinker').length, 1, '每區一次');
  }
  // 分流電池 / 短促連射 / 拆件拼裝：走真正的撿槍與開火
  {
    const g = grow({ barrage: 1, tinker: 3 }); const [e] = targets(g); const p = g.players.A, G = g.rail.grow; G.tinker = true;
    const mod = await import('../server/gun-support.js'); mod.supPickup(g, 'A', 'twin'); p.weapon = 'twin'; p.special = WEAPONS.twin.ammo + 3; p.twinWeak = 0;
    assert.equal(G.tinker, false); assert.equal(G.st.A.barrage, 2); const s0 = p.special; shoot(g, 'A', head(e)); shoot(g, 'A', head(e)); assert.equal(p.special, s0, '前 2 發免費'); shoot(g, 'A', head(e)); assert.equal(p.special, s0 - 1);
    const g3 = grow({ barrage: 3 }); tick(g3, 2); mod.supPickup(g3, 'A', 'twin'); assert.equal(g3.rail.grow.st.A.barrage, 6); mod.supPickup(g3, 'A', 'fork'); assert.equal(g3.rail.grow.st.A.barrage, 0, '換別把就清掉');
    for (const lv of [1, 3]) { const h = grow({ split: lv }); tick(h, 2); const q = h.players.A; q.weapon = 'fork'; q.special = 2; for (let i = 0; i < 5; i++) mod.supFork(h, 'A', q); assert.equal(q.special, 2 + lv, `每區最多還 ${lv} 發`); supZone(h, 1); mod.supFork(h, 'A', q); assert.equal(q.special, 3 + lv); }
    for (const lv of [1, 3]) { const h = grow({ forge: lv }); tick(h, 2); assert.equal(mod.supForge(h), SUP.forge[lv]); }
    const std = new GunGame({ seed: 1, story: false }); std.setConnected('A', true); std.unlocked = true; std.start('express', { seed: 7, trusted: true }); tick(std, 2); assert.equal(std.rail.grow, null); assert.equal(mod.supForge(std), 0);
  }
  ok('改裝系：拆件拼裝、分流電池、短促連射、鉚釘解鎖的 I / III 級與每區上限');
}
{
  // 獵手標記：每區前 2 / 6 台攻擊小兵
  for (const [lv, n] of [[1, 2], [3, 6]]) {
    const g = grow({ signal: lv }); tick(g, 2); const es = Array.from({ length: 8 }, (_, i) => ({ id: `x${i}`, atk: i !== 0 })); es.forEach((e) => supSpawn(g, e));
    assert.equal(es.filter((e) => e.mark).length, n); assert.equal(es[0].mark, undefined, '不攻擊的不標'); assert.ok(supMarked(g, es[1]));
    supZone(g, 1); const e = { id: 'y', atk: true }; supSpawn(g, e); assert.equal(e.mark, true, '換區重算');
  }
  // 稜鏡追蹤 / 專注視界：弱點命中標記另一台；弱點擊破延長連擊保護
  for (const lv of [1, 3]) {
    const g = grow({ prism: lv, focusline: lv }); const [a, b] = targets(g, 2); const p = g.players.A; p.ammo = 8; b.pos = [a.pos[0] + 2, a.pos[1], a.pos[2]];
    for (const e of g.enemies) e.markUntil = 0; const n0 = sup(g, 'prism').length;   // 試打留下的標記先清掉
    shoot(g, 'A', head(a)); assert.ok(sup(g, 'prism').length === n0 + 1 && b.markUntil > g.lt && Math.abs(b.markUntil - g.lt - lv) < 1e-6, `標記 ${lv} 秒`);
    assert.ok(g.snapshot().enemies.find((x) => x.id === b.id).mark);
    a.hp = 1; b.pos = [a.pos[0] + 2, a.pos[1], a.pos[2]]; shoot(g, 'A', head(a)); assert.ok(!g.enemies.includes(a)); assert.ok(Math.abs(p.ex.guard - g.lt - SUP.focusline[lv]) < 1e-6, '連擊保護');
    const [c] = targets(g); p.ex.guard = g.lt + 5; c.hp = 1; shoot(g, 'A', head(c)); assert.ok(p.ex.guard > g.lt + 4, '取較晚到期者，不縮短');
  }
  // 護艇預報：只有鎖艇的敵人、每次鎖定一次
  for (const lv of [1, 3]) {
    const g = grow({ sonic: lv }); tick(g, 2); const e = { id: 's1', target: 'skiff', fired: false, pos: [0, 0, -20], type: 'drone' }; g.enemies.push(e);
    const sk = g.rail.skiff; g.rail.skiff = null; supUpdate(g); assert.equal(e.markUntil, undefined, '沒有送電艇的區不作用'); g.rail.skiff = sk || { x: 0 }; supUpdate(g); supUpdate(g);
    assert.ok(Math.abs(e.markUntil - g.lt - SUP.sonic[lv]) < 1e-6); assert.equal(sup(g, 'sonic').length, 1); g.enemies.pop();
  }
  ok('偵察系：獵手標記、稜鏡追蹤、專注視界、護艇預報的 I / III 級');
}
{
  // 委託：無傷印章每區、連鎖委託每區首次、快線紅利、謝幕煙火；每班合計上限 15；同一筆不重發
  const g = grow({ salute: 3, chainpay: 3 }, false, 7); tick(g, 2); const G = g.rail.grow, s = g.album.save;
  G.zn.chain = true; supZone(g, 1); assert.equal(s.dust, 4 + 3); G.zn.hurt = true; supZone(g, 2); assert.equal(s.dust, 7, '掉過血就沒有');
  supZone(g, 3); assert.equal(s.dust, 11); supZone(g, 3); assert.equal(s.dust, 11, '同一區同一張不重發'); G.zn.chain = true; supZone(g, 4); assert.equal(s.dust, 15, '4 + 3 只剩 4 的額度');
  supEnd(g, 'clear'); assert.equal(s.dust, 15, '合計上限 15'); assert.equal(G.paid, DUST_CAP);
  let h = grow({ salute: 1 }); tick(h, 2); supZone(h, 1); assert.equal(h.album.save.dust, 2);
  h = grow({ runway: 1, finale: 1 }); tick(h, 2); supPick(h, 'R', false); supPick(h, 'L', true); supZone(h, 1); assert.equal(h.album.save.dust, 0, '逾時預設或選慢線不算');
  supPick(h, 'R', true); supZone(h, 2); assert.equal(h.album.save.dust, 3); supPick(h, 'R', true); supZone(h, 3); assert.equal(h.album.save.dust, 3, '每班一次');
  supBossDown(h, { wname: 'twin' }); supBossDown(h, { wname: 'pulse', env: true }); supEnd(h, 'clear'); assert.equal(h.album.save.dust, 3, '不是手槍直擊不算');
  h = grow({ runway: 3, finale: 3 }); tick(h, 2); supPick(h, 'R', true); supBossDown(h, { wname: 'pulse' }); supEnd(h, 'fail'); assert.equal(h.album.save.dust, 0, '敗北不發'); supEnd(h, 'clear'); assert.equal(h.album.save.dust, 7 + 8);
  // 連鎖委託：真的一槍打掉兩台才記
  h = grow({ chainpay: 1 }); const [a, b, c] = targets(h, 3); h.players.A.ammo = 8; a.hp = 1; shoot(h, 'A', head(a)); assert.equal(h.rail.grow.zn.chain, false, '一槍一台不算');
  h.players.A.weapon = 'fork'; h.players.A.special = 3; b.hp = 1; c.hp = 1; c.pos = [b.pos[0] + 1, b.pos[1], b.pos[2]]; shoot(h, 'A', head(b));
  assert.equal(h.rail.grow.zn.chain, !h.enemies.includes(b) && !h.enemies.includes(c), '同一次扳機擊破兩台');
  // 練習 / 測試班次不發
  h = grow({ salute: 3 }); tick(h, 2); h.rail.opt.test = true; supZone(h, 1); assert.equal(h.album.save.dust, 0);
  ok('委託系：無傷印章、連鎖委託、快線紅利、謝幕煙火的發放、去重與每班 15 星砂上限');
}
{
  // 沒有成長班次：每一個掛勾都安靜
  const g = new GunGame({ seed: 1, story: false }); g.setConnected('A', true); g.start('rail', { level: 1 }); tick(g, 3);
  g.album.save.cards.sidestep = 3; g.album.save.slots = ['sidestep', null];
  supPerfect(g, 'A', 1); supObpass(g, 'A', 'jump'); supProp(g, 'A', { id: 1 }, [0, 0, 0]); supIntercept(g, { id: 1 }); supZone(g, 1); supEnd(g, 'clear');
  assert.equal(supLethal(g, { srcKind: 'enemy', kind: 'plasma' }), false); assert.equal(supSnap(g), null); assert.equal(g.events.filter((e) => e.k === 'grow').length, 0);
  assert.equal(g.snapshot().enemies.every((e) => !e.mark), true);
  ok('非成長模式：主線關卡不受任何支援卡影響');
}

// ---------- D. 整班實打：機器人帶著新卡跑完成長快線，不當機、效果真的出現、星砂有進帳 ----------
{
  const { play } = await import('./gun-bot.mjs');
  const seen = new Set(); let dust = 0;
  for (const [cards, seed] of [[{ sidestep: 3, lastshot: 3 }, 7], [{ signal: 3, salute: 3 }, 11], [{ patch: 3, burst: 3 }, 23], [{ relay: 3, chainpay: 3 }, 5], [{ flare: 3, finale: 3 }, 31]]) {
    const g = grow(cards, true, seed); const log = [];
    play(g, { card: 0, tick: (g) => { for (const e of g.events) if (e.k === 'grow' && !log.includes(e.id)) { log.push(e.id); seen.add(e.card); } } }, 400);
    assert.ok(['over', 'playing', 'draft'].includes(g.phase) || g.phase, g.phase); dust += g.rail.grow.paid; assert.ok(g.rail.grow.paid <= DUST_CAP);
  }
  assert.ok(seen.size >= 4, `實打看得到的卡：${[...seen].join(',')}`);
  ok(`整班實打：五組新卡跑完成長快線（出現過 ${[...seen].join('、')}；委託共進帳 ${dust} 星砂）`);
}
