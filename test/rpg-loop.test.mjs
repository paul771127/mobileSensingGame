// 以正常入口模擬《把黎明還給你》的主線、兩條支線與即時戰鬥。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { RpgGame } from '../server/rpg/game.js';
import { Challenge } from '../server/rpg/challenge.js';
import { facingOf, opposite, frontCells, DIRS } from '../server/rpg/dir.js';
import { loadContent, lookOf, validate } from '../server/rpg/content.js';
import { SLOTS, DEFAULT_LOOK, normalizeLook, lookKey, partCandidates } from '../public/rpg/avatar.js';

const DT = 1 / 60;
const SAVE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'rpg-test-'));
const VERBOSE = !!process.env.VERBOSE;
let frames = 0;
function tick(g, n = 1) { for (let i = 0; i < n; i++) { g.update(DT); frames++; if (frames > 60 * 60 * 60) throw new Error('模擬超過一小時，可能卡住'); } }
function seconds(g, s) { tick(g, Math.round(s / DT)); }
const log = (...a) => { if (VERBOSE) console.log(...a); };

function newGame(opts = {}) {
  const g = new RpgGame({ saveDir: SAVE_DIR, seed: 7, ...opts });
  g.setConnected('A', true, '測試', true);
  g.setClient('A', opts.cid || 'tester');
  return g;
}

// ---------- 自動回應挑戰 ----------
const seen = new Set();   // 出現過的挑戰種類
function autoChallenge(g, quality = 'good') {
  const ch = g.challenge; if (!ch) return;
  seen.add(ch.kind);
  if (ch.done) return;
  if (quality === 'bad') return; // 什麼都不做，等超時
  switch (ch.kind) {
    case 'thrust': case 'swing':
      if (ch.target > 1) { if (!ch._lastAt || ch.t - ch._lastAt > 0.25) { ch._lastAt = ch.t; g.gesture(ch.kind, 0.8); } }
      else if (ch.hitAt == null || ch.t >= ch.hitAt - DT / 2) g.gesture(ch.kind, 0.95);
      break;
    case 'raise': g.gesture('raise', 0.8); break;
    case 'dodge': g.setMove('A', ch.dir === 'left' ? -1 : ch.dir === 'right' ? 1 : 0, ch.dir === 'up' ? -1 : ch.dir === 'down' ? 1 : 0); break;
    case 'shout': g.mic(0.95); break;
    case 'chant': case 'blow': g.mic(0.6); break;
    case 'pitch': g.mic(0.6, 420); break;
    case 'spin': g.spin(150); break;
    case 'aim': g.heading(ch.targetDeg); break;
    case 'shake': g.gesture('shake'); break;
    case 'steady': g.still(1); g.setMove('A', 0, 0); break;
    case 'tiltseq': { const d = ch.seq[ch.seqIdx]; const t = Math.floor(ch.t * 10) % 2; if (t) g.setMove('A', d === 'left' ? -1 : d === 'right' ? 1 : 0, d === 'up' ? -1 : d === 'down' ? 1 : 0); else g.setMove('A', 0, 0); break; }
    case 'mash': g.button('A'); break;
  }
}

// 處理所有「擋住玩家」的狀態：對話、標題卡、挑戰、戰鬥、淡出；回傳 true 表示有處理
function handleInterrupts(g, quality = 'good') {
  if (g.challenge) { autoChallenge(g, quality); tick(g); return true; }
  if (g.prompt?.kind === 'name') { g.ui('name', null, '小勇'); tick(g); return true; }
  if (g.titleCard) { if (g.titleCard.t > 0.6) g.button('A'); tick(g); return true; }
  if (g.dialog) {
    if (g.dialog.choices) { g.ui('pick', g.dialog._pick ?? 0); tick(g); return true; }
    if (g.phase !== 'world') throw new Error(`非 world 卻有對話：phase=${g.phase} speaker=${g.dialog.speaker} text=${g.dialog.text} script=${g.script?.id} waiting=${g.script?.waiting?.kind}`);
    g.button('A'); tick(g); return true;
  }
  if (g.menu) return false;                 // 選單（商店等）由測試自己操作
  if (g.phase === 'world' && !g.paused() && fightTick(g, quality)) return true;
  if (g.fade || g.script) { tick(g); return true; }
  return false;
}
function settle(g, quality = 'good', maxSec = 120) {
  let t = 0;
  while (handleInterrupts(g, quality)) { t += DT; if (t > maxSec) throw new Error(`settle 超時：phase=${g.phase} script=${!!g.script} enc=${!!g.combat.encounter} threats=${threats(g).map((e) => `${e.id}@${e.x.toFixed(1)},${e.y.toFixed(1)} ${e.state} t=${e.t?.toFixed(2)} mv=${e.move?.type}/${e.move?.windup ?? e.windup} hero=${g.world.hero.x.toFixed(1)},${g.world.hero.y.toFixed(1)} mv=${JSON.stringify(g.input.move)}`)} hp=${g.world?.party.map((c) => c.hp)} challenge=${g.challenge?.kind} dialog=${g.dialog?.text}`); }
  g.setMove('A', 0, 0);
}

// ---------- 即時戰鬥的腳本玩家 ----------
// 威脅：遭遇戰的敵人，或已經靠近到會追過來的野外敵人
function threats(g) {
  if (!g.world) return [];
  const h = g.world.hero;
  const from = [Math.floor(h.x), Math.floor(h.y)];
  // 野外敵人：靠得夠近、而且走得到（隔著牆 / 水的不算，真人會直接走開）
  return g.combat.enemies.filter((e) => e.alive && (e.encounterId || (Math.hypot(e.x - h.x, e.y - h.y) < e.aggro + 0.6 && bfs(g, from, [Math.floor(e.x), Math.floor(e.y)]))));
}
const fights = { guards: 0, dodges: 0, potions: 0, skills: 0 };
function fightTick(g, quality) {
  const ts = threats(g); if (!ts.length) return false;
  const h = g.world.hero, hero = g.world.party[0], H = g.combat.hero;
  if (quality === 'bad') { g.setMove('A', 0, 0); tick(g); return true; }       // 呆站著挨打
  if (hero.hp < hero.maxHp * 0.4) { const it = ['potion', 'herb'].find((id) => g.itemCount(id) > 0); if (it && g.useItem(it, 0)) fights.potions++; }
  ts.sort((a, b) => Math.hypot(a.x - h.x, a.y - h.y) - Math.hypot(b.x - h.x, b.y - h.y));
  const danger = ts.find((e) => (e.state === 'windup' && Math.hypot(e.x - h.x, e.y - h.y) < (e.move.type === 'slam' ? e.move.radius + 0.6 : 3.2)) || e.state === 'act');
  if (danger) {
    const md = danger.move, dx = h.x - danger.x, dy = h.y - danger.y, d = Math.hypot(dx, dy) || 1;
    if (md.type === 'strike' || md.type === 'projectile') {       // 直擊：快出手時才舉起格擋（完美格擋）
      g.setMove('A', 0, 0);
      if (danger.t >= (md.windup ?? danger.windup) - 0.22 && H.guardT <= 0) { g.gesture('raise', 0.8); fights.guards++; }
    } else { g.setMove('A', dx / d, dy / d); fights.dodges++; }    // 範圍 / 衝撞：往反方向走開
    tick(g); return true;
  }
  const e = ts[0]; let dx = e.x - h.x, dy = e.y - h.y, d = Math.hypot(dx, dy) || 1;
  if (d > 1.15) {
    // 不在隔壁格：照 BFS 一格一格走過去（直線容易被樹角卡住）
    const path = bfs(g, [Math.floor(h.x), Math.floor(h.y)], [Math.floor(e.x), Math.floor(e.y)]);
    if (path && path.length > 2) { dx = path[1][0] + 0.5 - h.x; dy = path[1][1] + 0.5 - h.y; d = Math.hypot(dx, dy) || 1; }
    g.setMove('A', dx / d, dy / d);
  }
  else {
    g.setMove('A', 0, 0);
    if (g.combat.view().skills.find((s) => s.id === 'fireball')?.ready) {
      const mpBefore = hero.mp;
      g.button('B');
      g.heading(Math.atan2(dx, -dy) * 180 / Math.PI);
      g.button('B', false);
      if (hero.mp < mpBefore) fights.skills++;
    }
    if (H.attackCd <= 0 && !H.attack) g.gesture('thrust', 0.72);
  }
  tick(g); return true;
}
function killAll(g, maxSec = 120) { let t = 0; while (threats(g).length || g.combat.encounter) { if (!handleInterrupts(g)) tick(g); t += DT; if (t > maxSec) throw new Error('killAll 超時'); } }

// ---------- 走路 ----------
function bfs(g, from, to) {
  const m = g.map();
  const key = (c, r) => `${c},${r}`;
  const prev = new Map([[key(...from), null]]);
  const q = [from];
  while (q.length) {
    const [c, r] = q.shift();
    if (c === to[0] && r === to[1]) break;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nc = c + dx, nr = r + dy;
      if (nc < 0 || nr < 0 || nc >= m.w || nr >= m.h || prev.has(key(nc, nr))) continue;
      if (g.blockedAt(nc, nr, { ignoreHero: true }) && !(nc === to[0] && nr === to[1])) continue;
      prev.set(key(nc, nr), [c, r]); q.push([nc, nr]);
    }
  }
  if (!prev.has(key(...to))) return null;
  const path = []; let cur = to;
  while (cur) { path.unshift(cur); cur = prev.get(key(...cur)); }
  return path;
}
// 走到格子 (c, r) 中心。途中的遭遇 / 觸發會自動處理；若觸發把人傳走就回傳 false
function walkTo(g, c, r, maxSec = 90) {
  let t = 0;
  const mapStart = g.world.mapId;
  for (;;) {
    settle(g);
    if (!g.world) throw new Error(`world 消失：phase=${g.phase} menu=${g.menu?.kind} logs=${g.logs.slice(-8).map((l) => l.text).join(" / ")}`);
    if (g.world.mapId !== mapStart || g.phase !== "world") { g.setMove("A", 0, 0); return false; }
    const h = g.world.hero;
    const from = [Math.floor(h.x), Math.floor(h.y)];
    if (from[0] === c && from[1] === r && Math.hypot(h.x - c - 0.5, h.y - r - 0.5) < 0.15) { g.setMove('A', 0, 0); tick(g); return true; }
    const path = bfs(g, from, [c, r]);
    assert.ok(path, `從 ${from} 走不到 (${c},${r})（地圖 ${g.world.mapId}）`);
    const next = path.length > 1 ? path[1] : path[0];
    const tx = next[0] + 0.5, ty = next[1] + 0.5;
    const dx = tx - h.x, dy = ty - h.y, d = Math.hypot(dx, dy) || 1;
    const k = Math.min(1, d / 0.3);
    const mapBefore = g.world.mapId;
    g.setMove('A', dx / d * k, dy / d * k);
    tick(g);
    t += DT;
    if (g.world.mapId !== mapBefore) { g.setMove('A', 0, 0); return false; }
    if (t > maxSec) throw new Error(`走到 (${c},${r}) 超時，現在在 (${h.x.toFixed(2)},${h.y.toFixed(2)}) phase=${g.phase} hp=${g.world.party.map(c=>c.hp)} flags=${JSON.stringify(g.world.flags)} busy=${g.busy()} menu=${g.menu?.kind} dialog=${g.dialog?.text} script=${!!g.script} fade=${!!g.fade} enc=${!!g.combat.encounter} canStandUp=${g.heroCanStand(h.x, h.y - 0.1)} tileUp=${g.tileAt(Math.floor(h.x), Math.floor(h.y) - 1)} inside=${[...g.insideTriggers]}`);
  }
}
function face(g, dir) { g.world.hero.facing = dir; }
function talk(g, c, r, dir) { walkTo(g, c, r); face(g, dir); g.button('A'); tick(g); settle(g); }
function pressA(g) { g.button('A'); tick(g); }

// ======================================================================
// 1. 完整流程
// ======================================================================
{
  const g = newGame();
  assert.equal(g.phase, 'title');
  assert.equal(g.menu.kind, 'title');
  assert.ok(g.menu.items[1].disabled, '一開始沒有存檔');
  g.menuPick(0); tick(g);
  assert.equal(g.phase, 'world');
  assert.equal(g.world.mapId, 'hero_house');
  assert.ok(g.titleCard, '序章標題卡');

  // 序章：喊叫 → 取名
  let sawName = false;
  while (g.script) {
    if (g.prompt?.kind === 'name') sawName = true;
    handleInterrupts(g);
  }
  assert.ok(seen.has('shout') && sawName, '序章應有喊叫挑戰與取名');
  assert.equal(g.world.party[0].name, '小勇');
  assert.ok(g.world.flags.spirit > 0.5, `哭聲應記錄為 spirit，得到 ${g.world.flags.spirit}`);
  assert.equal(g.world.flags.age, 5);
  assert.ok(g.world.inventory.wooden_sword == null);

  // 五歲：走到門口觸發
  walkTo(g, 5, 6);
  walkTo(g, 5, 7);
  assert.ok(seen.has('thrust'), '十歲應有刺三下挑戰');
  assert.equal(g.world.flags.age, 16);
  assert.equal(g.world.flags.chapter, 1);
  assert.equal(g.itemCount('wooden_sword'), 1);

  // 跟母親說話（面向上）
  talk(g, 3, 3, 'up');
  // 出門 → 村莊
  walkTo(g, 5, 8); settle(g);
  assert.equal(g.world.mapId, 'home');
  // 村長
  talk(g, 10, 8, 'up');
  assert.equal(g.world.flags.quest_herb, 1);
  // 存檔點
  walkTo(g, 9, 8); pressA(g);
  assert.ok(g.dialog?.choices, '存檔點應跳出選擇');
  g.ui('pick', 0); tick(g); settle(g);
  assert.ok(fs.existsSync(path.join(SAVE_DIR, 'tester.json')), '應寫出存檔');
  assert.deepEqual(g.world.respawn, { mapId: 'home', x: 9, y: 8 });
  // 雜貨攤買藥草
  const goldBeforeShop = g.world.gold;
  const herbsBeforeShop = g.itemCount('herb');
  talk(g, 18, 12, 'up');
  // settle 把對話按掉後商店選單打開
  assert.equal(g.menu?.kind, 'shop');
  g.menuPick(0); tick(g);
  assert.equal(g.itemCount('herb'), herbsBeforeShop + 1);
  assert.equal(g.world.gold, goldBeforeShop - 10);
  g.menuCancel(); tick(g); settle(g);
  assert.equal(g.menu, null);

  // 選單：道具 → 狀態 → 關閉
  g.button('M'); tick(g); assert.equal(g.menu.kind, 'main');
  g.menuPick(1); tick(g); assert.equal(g.menu.kind, 'status');
  g.menuCancel(); tick(g); assert.equal(g.menu.kind, 'main');
  g.menuPick(5); tick(g); assert.equal(g.menu, null);

  // 出村 → 平原 → 森林
  walkTo(g, 12, 15); settle(g);
  assert.equal(g.world.mapId, 'field');
  assert.ok(g.combat.enemies.length >= 5, '平原應有野外敵人在遊蕩');
  const killsBefore = g.world.flags.kills || 0;
  talk(g, 10, 3, 'left');
  assert.equal(g.itemCount('blue_ribbon'), 1);
  walkTo(g, 0, 12); settle(g);
  assert.equal(g.world.mapId, 'forest');
  assert.ok((g.world.flags.kills || 0) > killsBefore, '穿過平原應打倒幾隻敵人');
  log('平原打倒', (g.world.flags.kills || 0) - killsBefore, '隻', fights);
  // 引魂火擋路：站在東邊面向西吹熄
  assert.equal(bfs(g, [22, 12], [15, 14]), null, '引魂火熄滅前走不過去');
  talk(g, 20, 12, 'left');
  assert.equal(g.world.flags.wisp_out, 1, '引魂火應被吹熄');
  assert.ok(seen.has('blow'));
  assert.equal(g.tileAt(19, 12), '.');
  // 寶箱
  walkTo(g, 15, 14); face(g, 'right'); pressA(g); settle(g);
  assert.equal(g.itemCount('ether'), 1, '森林寶箱應給魔力水');
  // 吊橋
  walkTo(g, 6, 12);
  walkTo(g, 6, 11);
  assert.ok(seen.has('steady'), '吊橋應有保持平衡挑戰');
  assert.equal(g.world.flags.bridge_done, 1);
  // 回聲鐘門
  talk(g, 11, 5, 'up');
  assert.equal(g.world.flags.golem_open, 1);
  // 白角守林獸
  const wonBeforeBoss = g.world.flags.battlesWon || 0;
  walkTo(g, 11, 2);
  assert.equal(g.phase, 'world', `守林獸戰後應仍在世界，現在 ${g.phase}`);
  assert.equal(g.world.flags.boss_wolf, 1, '應擊敗白角守林獸');
  assert.ok((g.world.flags.battlesWon || 0) > wonBeforeBoss);
  assert.equal(g.combat.encounter, null, '遭遇戰結束後應清掉');
  assert.equal(g.itemCount('moonherb'), 1, '擊敗白角守林獸應獲得曦根');
  assert.ok(g.world.party[0].lv >= 3, `主角應升級，現在 Lv${g.world.party[0].lv}`);

  // 回村交任務
  walkTo(g, 23, 12); settle(g); assert.equal(g.world.mapId, 'field');
  walkTo(g, 15, 0); settle(g); assert.equal(g.world.mapId, 'home');
  talk(g, 16, 3, 'up');
  assert.equal(g.itemCount('blue_ribbon'), 0);
  assert.equal(g.world.flags.ribbon_done, 1);
  talk(g, 10, 8, 'up');
  assert.equal(g.world.flags.road_open, 1); assert.equal(g.world.flags.chapter, 2); assert.equal(g.itemCount('moonherb'), 0);
  // 棲潮港
  walkTo(g, 12, 15); settle(g);
  assert.equal(g.tileAt(28, 12), '=', '道路應已修好');
  walkTo(g, 29, 12); settle(g); assert.equal(g.world.mapId, 'town');
  // 旅店（錢夠）
  assert.ok(g.world.gold >= 8);
  g.world.party[0].hp = 5;
  talk(g, 6, 6, 'up');
  assert.equal(g.world.party[0].hp, g.world.party[0].maxHp, '旅店應回滿血');
  assert.deepEqual(g.world.respawn.mapId, 'town');
  // 米娜加入
  talk(g, 14, 9, 'up');
  assert.equal(g.world.party.length, 2); assert.equal(g.world.party[1].id, 'mina');
  assert.ok(!g.visibleNpcs().some((n) => n.id === 'mina'), '加入後廣場上的米娜消失');
  // 潮骨洞：高音支線與必經的四向水盤。
  talk(g, 11, 3, 'up');
  assert.equal(g.world.flags.castle_open, 1);
  walkTo(g, 12, 0); settle(g);
  assert.equal(g.world.mapId, 'cave');
  assert.equal(bfs(g, [7, 12], [7, 1]), null, '洩洪門關著時不能穿越潮骨洞');
  talk(g, 3, 9, 'up');
  assert.equal(g.itemCount('ferry_whistle'), 1);
  assert.ok(seen.has('pitch'));
  talk(g, 7, 6, 'up');
  assert.equal(g.world.flags.sluice_open, 1);
  assert.ok(seen.has('tiltseq'));
  talk(g, 12, 3, 'down');
  walkTo(g, 7, 0); settle(g);
  assert.equal(g.world.mapId, 'pass');

  talk(g, 5, 7, 'up');
  assert.deepEqual(g.world.party.map((c) => c.id), ['hero', 'mina', 'ferryman']);
  assert.equal(g.world.flags.whistle_returned, 1);
  assert.equal(g.itemCount('ferry_whistle'), 0);
  talk(g, 4, 5, 'up');
  talk(g, 7, 3, 'up');
  assert.equal(g.world.flags.keep_open, 1);
  walkTo(g, 8, 0); settle(g);
  assert.equal(g.world.mapId, 'castle');
  // 鐘衛
  walkTo(g, 8, 9); settle(g);
  assert.equal(g.world.flags.knight_down, 1, '鐘衛應被打倒');
  // 星圖門（aim）
  talk(g, 8, 6, 'up');
  assert.equal(g.world.flags.star_open, 1);
  assert.ok(seen.has('aim'));
  // 晦冕王 → 以四向傾斜放出晨光 → 回到家門前
  seen.delete('tiltseq');
  walkTo(g, 8, 3); settle(g);
  assert.ok(seen.has('tiltseq'), '終章必須重用潮骨洞學到的四向傾斜');
  assert.equal(g.world.flags.dawn_released, 1, '完成終章傾斜機關後才放出晨光');
  assert.equal(g.world.mapId, 'hero_house');
  assert.equal(g.phase, 'world', '回家後應由玩家自己走到門前');
  walkTo(g, 5, 6); settle(g);
  assert.equal(g.phase, 'ending', `應進入結局，現在 ${g.phase}`);
  const snap = g.snapshot();
  assert.equal(snap.ending.title, '把黎明還給你');
  assert.equal(g.world.flags.chapter, 5);
  g.button('A'); tick(g); // 太快按不理
  seconds(g, 2); g.button('A'); tick(g);
  assert.equal(g.phase, 'title');
  assert.ok(fights.guards > 0 && fights.dodges > 0 && fights.skills > 0, '腳本玩家應有格擋、走位與瞄準施法');
  console.log(`✓ 完整流程：${frames} 幀，玩了 ${(frames / 60 / 60).toFixed(1)} 分鐘遊戲時間；戰鬥統計 ${JSON.stringify(fights)}`);
}

// ======================================================================
// 2. 存檔 / 讀檔
// ======================================================================
{
  const g = newGame();
  assert.ok(!g.menu.items[1].disabled, '同一支手機應看到存檔');
  g.menuPick(1); tick(g);
  assert.equal(g.phase, 'world');
  assert.equal(g.world.mapId, 'home');
  assert.equal(g.world.flags.quest_herb, 1);
  assert.equal(g.world.party[0].name, '小勇');
  const other = newGame({ cid: 'nobody' });
  assert.ok(other.menu.items[1].disabled, '別支手機沒有存檔');
  console.log('✓ 存檔 / 讀檔');
}

// ======================================================================
// 3. 全滅 → 復活
// ======================================================================
{
  const g = newGame({ cid: 'loser' });
  g.menuPick(0); tick(g);
  while (g.script) handleInterrupts(g);
  g.world.gold = 100; g.setRespawn();
  g.startEncounter(['demon_lord'], { boss: true }, () => {});
  assert.equal(g.combat.enemies.filter((e) => e.alive).length, 1);
  settle(g, 'bad', 240);
  assert.equal(g.phase, 'gameover');
  assert.equal(g.menu.kind, 'gameover');
  g.menuPick(0); tick(g); settle(g);
  assert.equal(g.phase, 'world');
  assert.equal(g.world.gold, 50);
  assert.equal(g.world.party[0].hp, g.world.party[0].maxHp);
  console.log('✓ 全滅後復活');
}

// ======================================================================
// 4. 試玩戰鬥 + 逃跑
// ======================================================================
{
  const g = newGame({ cid: 'demo' });
  g.menuPick(2); tick(g);
  assert.equal(g.phase, 'world');
  assert.ok(g.combat.encounter, '試玩應直接在地圖上開打');
  assert.equal(g.combat.enemies.filter((e) => e.alive).length, 3);
  assert.equal(g.world.party.length, 2);
  const s0 = g.snapshot();
  assert.equal(s0.enemies.length, 3); assert.ok(s0.skills.length >= 1); assert.ok(s0.hud.demo);
  // 感測器技能：喊叫 → 戰吼（若主角有）、搖晃 6 下 → 蓄力
  for (let i = 0; i < 6; i++) g.gesture('shake');
  assert.ok(g.combat.hero.charged || g.world.party[0].skills.some((id) => g.content.skills[id].trigger === 'shake'), '搖晃應蓄力');
  killAll(g);
  assert.equal(g.combat.encounter, null);
  assert.ok((g.world.flags.kills || 0) >= 3);
  const hero = g.world.party[0];
  g.healParty();
  g.setMove('A', 0, 0);
  g.mic(0.9);
  assert.ok(hero.buffs.atk, '喊聲應觸發應鐘攻擊強化');
  hero.hp = Math.floor(hero.maxHp / 2);
  const hp = hero.hp;
  g.still(0);
  for (let i = 0; i < 80; i++) { g.mic(0.4); tick(g); }
  assert.ok(hero.hp > hp, '持續發聲應觸發返潮歌');
  g.spin(360);
  assert.equal(g.combat.view().skills.find((skill) => skill.id === 'whirlwind').ready, false, '轉動應觸發渡風輪');
  g.still(1);
  seconds(g, 3);
  assert.equal(g.combat.view().skills.find((skill) => skill.id === 'focus').ready, false, '持續靜止應觸發聽息');
  g.button('M'); tick(g); assert.equal(g.menu.kind, 'main');
  g.menuPick(4); tick(g);
  assert.equal(g.phase, 'title', '回到標題');
  console.log('✓ 試玩戰鬥（即時）');
}

// ======================================================================
// 5. 挑戰判定
// ======================================================================
{
  const run = (kind, params, feed, sec = 5) => { const ch = new Challenge(kind, params, 0); for (let t = 0; t < sec && !ch.done; t += DT) { feed(ch, t); ch.update(DT); } return ch; };
  let ch = run('thrust', {}, (c, t) => { if (t >= 1.6 && !c.done) c.input({ type: 'gest', kind: 'thrust', v: 1 }); });
  assert.equal(ch.grade, 'perfect', `準時全力刺應 perfect，得到 ${ch.result}`);
  ch = run('thrust', {}, (c, t) => { if (t >= 0.2 && !c.done) c.input({ type: 'gest', kind: 'thrust', v: 0.3 }); });
  assert.ok(ch.result < 0.5, `太早且無力應低分，得到 ${ch.result}`);
  ch = run('thrust', {}, () => {});
  assert.equal(ch.grade, 'miss');
  ch = run('shout', {}, (c) => c.input({ type: 'mic', level: 0.5 }));
  assert.ok(ch.result > 0.5 && ch.result < 0.65, `喊 0.5 → ${ch.result}`);
  ch = run('blow', {}, (c, t) => { if (t < 1.0) c.input({ type: 'mic', level: 0.3 }); else c.input({ type: 'mic', level: 0 }); });
  assert.ok(ch.result > 0.3 && ch.result < 0.7, `吹一半時間 → ${ch.result}`);
  ch = run('steady', {}, (c) => c.input({ type: 'still', v: 0.2 }));
  assert.ok(ch.result < 0.3, `手抖 → ${ch.result}`);
  ch = run('aim', { deg: 30 }, (c) => c.input({ type: 'head', deg: 32 }));
  assert.equal(ch.result, 1, '對準並保持應滿分');
  ch = run('aim', { deg: 30, tol: 45 }, (c, t) => { c.input({ type: 'head', deg: 75 }); if (t > 1) c.input({ type: 'btn', k: 'A', down: true }); });
  assert.ok(ch.result < 0.05, `偏 45° 按下 → ${ch.result}`);
  ch = run('dodge', { dir: 'left' }, (c) => c.input({ type: 'move', x: -0.8, y: 0 }));
  assert.equal(ch.result, 1);
  ch = run('dodge', { dir: 'left' }, (c) => c.input({ type: 'move', x: 0.8, y: 0 }));
  assert.equal(ch.result, 0, '閃錯方向');
  ch = run('shake', {}, (c, t) => { if (Math.floor(t * 20) % 2 === 0) c.input({ type: 'gest', kind: 'shake' }); });
  assert.equal(ch.result, 1);
  ch = run('spin', {}, (c) => c.input({ type: 'spin', deg: 30 }));
  assert.equal(ch.result, 1);
  ch = run('tiltseq', { seq: ['up', 'left'] }, (c, t) => { const d = c.seq[c.seqIdx]; const on = Math.floor(t * 4) % 2 === 0; c.input({ type: 'move', x: on ? (d === 'left' ? -1 : 0) : 0, y: on ? (d === 'up' ? -1 : 0) : 0 }); });
  assert.equal(ch.result, 1);
  ch = run('mash', { target: 5 }, (c) => c.input({ type: 'btn', k: 'A', down: true }));
  assert.equal(ch.result, 1);
  ch = run('thrust', { count: 3 }, (c, t) => { if (Math.floor(t * 4) % 2 === 0 && (!c._l || t - c._l > 0.3)) { c._l = t; c.input({ type: 'gest', kind: 'thrust', v: 0.5 }); } });
  assert.equal(ch.count, 3);
  console.log('✓ 挑戰判定');
}

// ======================================================================
// 6. 快照可序列化、沒有 NaN
// ======================================================================
{
  const g = newGame({ cid: 'snap' });
  g.menuPick(0); tick(g);
  for (let i = 0; i < 300; i++) { handleInterrupts(g); const s = JSON.stringify(g.snapshot()); assert.ok(!s.includes('NaN') && !s.includes('null,null'), '快照不應有 NaN'); }
  const m = g.mapView();
  assert.equal(m.tiles.length, m.h);
  console.log('✓ 快照');
}

// ======================================================================
// 7. 8 方向朝向 + 紙娃娃外觀
// ======================================================================
{
  assert.equal(facingOf(1, 0), 'right'); assert.equal(facingOf(0, 1), 'down'); assert.equal(facingOf(-1, -1), 'upleft'); assert.equal(facingOf(0.7, 0.7), 'downright'); assert.equal(facingOf(-1, 0.3), 'left');
  assert.equal(facingOf(1, 0.6, 'right'), 'right', '扇區邊界附近應保留原方向（遲滯；角度以畫面上看起來的為準）');
  assert.equal(facingOf(1, 0.85, 'right'), 'downright');
  assert.equal(facingOf(0.5, -0.866, 'up'), 'upright', '地面上偏 30° 在畫面上已接近斜向，要用斜向圖');
  assert.equal(opposite('upleft'), 'downright'); assert.equal(opposite('down'), 'up');
  assert.equal(Object.keys(DIRS).length, 8);
  const cells = frontCells(5.5, 5.5, 'downright'); assert.deepEqual(cells, [[6, 6], [6, 5], [5, 6]]);
  assert.deepEqual(frontCells(5.5, 5.5, 'up'), [[5, 4]]);
  // 走斜向時主角朝向是斜的，夥伴 / NPC 也只會有 8 個合法方向
  const g = newGame({ cid: 'dir8' }); g.menuPick(0); tick(g);
  for (let i = 0; i < 60; i++) { handleInterrupts(g); if (g.phase === 'world' && !g.paused()) g.setMove('A', 0.7, 0.7); tick(g); }
  assert.ok(DIRS[g.world.hero.facing], '主角朝向必須是 8 方向之一');
  // 放開時兩軸不同時歸零：傾斜量變小途中不改朝向
  g.setMove('A', 0.7, 0.7); tick(g, 5); const f0 = g.world.hero.facing;
  g.setMove('A', 0.4, 0.05); tick(g, 3); g.setMove('A', 0.2, 0); tick(g, 3); g.setMove('A', 0, 0); tick(g);
  assert.equal(g.world.hero.facing, f0, '回正途中不該轉成側面');
  g.setMove('A', 0, 0.8); tick(g, 3); assert.equal(g.world.hero.facing, 'down', '重新推下去要轉向');
  g.setMove('A', 0, 0);
  // 外觀：preset → appearance 覆寫；款式一定合法；驗證器會抓錯的款式
  const c = loadContent();
  const hero = lookOf(c, c.characters.hero, 'hero'); assert.equal(hero.weapon, 'sword');
  const custom = lookOf(c, { sprite: 'guard', appearance: { hat: 'crown' } }, 'x'); assert.equal(custom.hat, 'crown'); assert.equal(custom.top, 'armor');
  for (const [slot, opts] of Object.entries(SLOTS)) for (const p of Object.values(c.avatars.presets)) assert.ok(!(slot in p) || opts.includes(p[slot]), `preset 款式 ${slot}=${p[slot]} 不存在`);
  assert.equal(normalizeLook({ hair: 'nope' }).hair, SLOTS.hair[0]);
  assert.notEqual(lookKey({ hair: 'long' }), lookKey(DEFAULT_LOOK));
  const bad = structuredClone(c); bad.characters.hero.appearance = { hat: 'sombrero' };
  assert.ok(validate(bad).some((p) => p.includes('sombrero')), '驗證器應抓到不存在的款式');
  const snap = g.snapshot(); assert.ok(snap.party[0].look && SLOTS.body.includes(snap.party[0].look.body), '快照要帶 look');
  console.log('✓ 8 方向 + 紙娃娃外觀');
}

// ======================================================================
// 8. 表情：走路中性、說話可指定、expr 指令、勝利會笑、驗證器抓錯字
// ======================================================================
{
  const g = newGame({ cid: 'expr' }); g.menuPick(0); tick(g);
  const heroName = () => g.world.party[0].name;
  const pcExpr = () => g.snapshot().party[0].expr;
  assert.equal(pcExpr(), 'neutral', '預設是中性臉');
  // say 帶表情：說話中笑，對話結束回中性
  g.script = null; g.scriptQueue = []; g.dialog = null; g.titleCard = null; g.prompt = null;
  g.showDialog(heroName(), '早安！', null, null, 'smile');
  let snap = g.snapshot(); assert.equal(snap.dialog.expr, 'smile'); assert.equal(snap.party[0].expr, 'smile', '說話者本人也要笑');
  g.dialog = null; assert.equal(pcExpr(), 'neutral', '對話結束回中性');
  // 不認得的表情當作沒指定
  g.showDialog(heroName(), '……', null, null, 'laugh'); assert.equal(g.snapshot().dialog.expr, 'neutral'); g.dialog = null;
  // expr 指令：限時
  g.setExpr(heroName(), 'smile', 1); assert.equal(pcExpr(), 'smile');
  for (let i = 0; i < 70; i++) tick(g);
  assert.equal(pcExpr(), 'neutral', '限時表情到時回中性');
  g.setExpr('pc:hero', 'smile'); assert.equal(pcExpr(), 'smile'); g.setExpr('pc:hero', 'neutral'); assert.equal(pcExpr(), 'neutral');
  // 勝利：隊伍笑 2.5 秒
  g.demoBattle(); tick(g);
  for (const e of g.combat.enemies) { e.hp = 0; e.alive = false; }
  for (let i = 0; i < 5; i++) tick(g);
  assert.equal(g.snapshot().party[0].expr, 'smile', '打贏要笑');
  for (let i = 0; i < 200; i++) tick(g);
  assert.equal(g.snapshot().party[0].expr, 'neutral', '幾秒後回中性');
  // 驗證器
  const c = loadContent(); const bad = structuredClone(c);
  bad.story.scripts.__t = [['say', 'x', 'y', { expr: 'grin' }], ['expr', 'x', 'angry']];
  const probs = validate(bad);
  assert.ok(probs.some((p) => p.includes('grin')) && probs.some((p) => p.includes('angry')), '驗證器要抓到不存在的表情');
  console.log('✓ 表情切換');
  // 體型專屬零件：頭部周圍的層先找 <款式>.<體型>，身體與衣服不找；adult_tan 共用 adult 版
  assert.deepEqual(partCandidates('hairFront', 'short', 'neutral', 'child'), ['short.child', 'short']);
  assert.deepEqual(partCandidates('face', 'round', 'smile', 'adult_tan'), ['round_smile.adult', 'round_smile', 'round.adult', 'round']);
  assert.deepEqual(partCandidates('top', 'vest', 'neutral', 'child'), ['vest']);
  assert.deepEqual(partCandidates('head', 'child', 'neutral', 'child'), ['child']);
  // manifest 列的每個檔案都要真的存在
  const man = JSON.parse(fs.readFileSync(new URL('../public/assets/rpg/manifest.json', import.meta.url)));
  for (const f of man.files) assert.ok(fs.existsSync(new URL('../public/assets/rpg/' + f, import.meta.url)), 'manifest 列了不存在的檔案：' + f);
  console.log('✓ 體型專屬零件');
}

// ======================================================================
// 9. 按鍵攻擊：A 連按 = 刺 → 刺 → 橫掃；冷卻中先記住；不吃技能 MP；挑戰也收 A
// ======================================================================
{
  const g = newGame({ cid: 'btnatk' });
  g.menuPick(2); tick(g);
  assert.equal(g.phase, 'world'); assert.ok(!g.facingInteractable(), '面前要沒有可調查的東西');
  const H = g.combat.hero, hero = g.world.party[0];
  const waitCd = () => { for (let i = 0; i < 120 && (H.attackCd > 0 || H.attack); i++) tick(g); };
  const swingSkill = g.combat.heroSkills().find((s) => s.trigger === 'swing');
  const kinds = [];
  for (let i = 0; i < 4; i++) { waitCd(); g.button('A'); kinds.push(`${H.combo}:${H.attack?.kind}`); }
  assert.deepEqual(kinds, ['1:thrust', '2:thrust', '3:swing', '1:thrust'], `連段順序不對：${kinds}`);
  if (swingSkill) assert.equal(g.combat.skillCd[`${hero.id}:${swingSkill.id}`] || 0, 0, '按鍵攻擊不該觸發揮類技能');
  // 停太久連段重來
  waitCd(); g.button('A'); seconds(g, 1.5); g.button('A'); assert.equal(H.combo, 1, '超過連段時間要從第一下開始');
  // 冷卻中按下：記住，冷卻一好自動出手
  const before = H.comboAt; g.button('A'); assert.ok(H.buffered != null, '冷卻中的按鍵要先記著');
  waitCd(); assert.ok(H.comboAt > before && H.buffered == null, '冷卻結束應自動出手');
  // 劇情挑戰：按 A 也算刺；提示文字依攻擊方式切換
  const run = (kind, params, feed, sec = 9) => { const ch = new Challenge(kind, params, 0); for (let t = 0; t < sec && !ch.done; t += DT) { feed(ch, t); ch.update(DT); } return ch; };
  let ch = run('thrust', { count: 3 }, (c, t) => { if (!c._l || t - c._l > 0.3) { c._l = t; c.input({ type: 'btn', k: 'A', down: true }); } });
  assert.equal(ch.count, 3, '按 A 三下要算刺三下');
  ch = run('thrust', {}, (c, t) => { if (t >= 1.6 && !c.done) c.input({ type: 'btn', k: 'A', down: true }); });
  assert.ok(ch.result >= 0.85, `準時按 A 應該 perfect，得到 ${ch.result}`);
  g.challenge = new Challenge('thrust', { count: 3 }, g.now);
  assert.match(g.snapshot().challenge.hint, /按 A/, '按鍵模式提示要說按 A');
  g.setAttackMode('motion'); assert.doesNotMatch(g.snapshot().challenge.hint, /按 A/, '體感模式維持原提示');
  g.setAttackMode('button'); g.challenge = null;
  // 刀光特效：fx 的種類不能被資料欄位蓋掉（swipe 帶的是 atk = thrust / swing）
  waitCd(); seconds(g, 1.5); g.fx = []; g.button('A');
  const sw = g.fx.find((f) => f.kind === 'swipe');
  assert.ok(sw && sw.atk === 'thrust' && sw.range === 1.4 && sw.angle === 70 && sw.side === 'A', '普攻要送出 swipe 特效（含招式 / 範圍）');
  g.pushFx('x', { kind: 'oops', id: -1 }); assert.equal(g.fx.at(-1).kind, 'x', 'pushFx 的 kind 不能被蓋掉');
  // 攻擊範圍預告：附近沒敵人不給；有敵人時指向自動瞄準的方向，第三下預告橫掃
  for (const e of g.combat.enemies) e.alive = false;
  waitCd(); assert.equal(g.snapshot().combat.next, null, '附近沒敵人不顯示範圍');
  const h = g.world.hero, foe = g.combat.spawnEnemy(Object.keys(g.content.enemies)[0], h.x + 1.2, h.y);
  const freeze = () => { foe.x = h.x + 1.2; foe.y = h.y; foe.state = 'idle'; foe.t = 0; foe.hp = foe.maxHp = 99999; };
  freeze(); H.buffered = null; H.comboAt = -9; waitCd(); freeze();
  let nx = g.snapshot().combat.next;
  assert.ok(nx && nx.kind === 'thrust' && nx.step === 1 && nx.lock && nx.ready && nx.dx > 0.9, `範圍預告要鎖定右邊的敵人：${JSON.stringify(nx)}`);
  g.combat.hero.combo = 2; g.combat.hero.comboAt = g.now; freeze();
  nx = g.snapshot().combat.next; assert.equal(nx.kind, 'swing', '連段第三下預告橫掃'); assert.equal(nx.angle, 160);
  foe.alive = false;
  console.log('✓ 按鍵攻擊連段');
}

// ======================================================================
// 10. 雙人：2P 操作隊伍第二人
// ======================================================================
{
  const g = newGame({ cid: 'coop' });
  g.setConnected('A', true); g.setClient('A', 'coop'); g.setConnected('B', true); g.setClient('B', 'someone-else');
  assert.equal(g.cid, 'coop', '存檔只跟 1P 的手機');
  g.menuPick(2); tick(g, 3);
  assert.equal(g.world.party.length, 2); assert.ok(g.p2Active(), '隊伍兩人 + 第二支手機 → 2P 上場');
  let s = g.snapshot(); assert.ok(s.p2.active && s.p2.id === g.world.party[1].id); assert.ok(s.skills2.length >= 1, '2P 有自己的技能列');
  for (const e of g.combat.enemies) { e.alive = false; e.deadT = 9; } g.combat.encounter = null; tick(g);
  // 2P 自己走，主角不動
  const h0 = { x: g.world.hero.x, y: g.world.hero.y }, x0 = g.world.p2.x;
  g.setMove('B', 1, 0); seconds(g, 0.4);
  assert.ok(g.world.p2.x > x0 + 0.3, '2P 要能走'); assert.equal(g.world.hero.x, h0.x, '主角不受 2P 搖桿影響');
  assert.equal(g.snapshot().party[1].x, Math.round(g.world.p2.x * 1000) / 1000, '快照裡第二人的位置就是 2P');
  seconds(g, 5); assert.ok(g.p2Leash(g.world.p2.x, g.world.p2.y) <= 1.05, '2P 走不出畫面');
  g.setMove('B', 0, 0); tick(g);
  // 2P 攻擊 / 格擋 / 技能
  g.button('A', true, 'B'); assert.ok(g.combat.p2.attack, '2P 按 A 會攻擊'); assert.equal(g.combat.hero.attack, null, '1P 不受影響');
  g.button('B', true, 'B'); assert.ok(g.combat.p2.guardT > 0, '2P 按 B 格擋');
  seconds(g, 1);
  const c2 = g.world.party[1]; c2.mp = c2.maxMp;
  g.ui('skill', 0, null, 'B'); assert.ok(Object.keys(g.combat.skillCd).some((k) => k.startsWith(c2.id + ':') && g.combat.skillCd[k] > 0), '2P 能放自己的技能');
  // 2P 不能動選單 / 劇情
  g.button('M', true, 'B'); assert.equal(g.menu, null, '選單只給 1P 開');
  // 敵人打比較近的玩家
  const e = g.combat.spawnEnemy(Object.keys(g.content.enemies)[0], g.world.p2.x + 1, g.world.p2.y);
  g.world.hero.x = g.world.p2.x - 4; tick(g, 2);
  assert.equal(e.tgt, 'B', '敵人要追比較近的 2P');
  // 2P 倒下 → 不能動 → 一段時間後站起來
  g.combat.p2.hurtT = 0; g.combat.p2.guardT = 0; c2.hp = 1;
  g.combat.damageSide('B', e, { type: 'strike', power: 9, kind: 'phys' }, 9);
  assert.equal(c2.alive, false, '2P 會倒下'); assert.equal(g.phase, 'world', '2P 倒下不是全滅');
  e.alive = false; tick(g);
  const px = g.world.p2.x; g.setMove('B', -1, 0); seconds(g, 0.3); assert.equal(g.world.p2.x, px, '倒下時不能走'); g.setMove('B', 0, 0);
  seconds(g, 13); assert.ok(c2.alive, '2P 一段時間後站起來');
  // 隨時切換單人 / 雙人：切單人 → 第二人交回 AI、2P 輸入無效；再切雙人 → 2P 回來
  assert.ok(g.p2Active());
  g.button('M'); tick(g); const coopIdx = g.menu.items.findIndex((it) => /遊玩人數/.test(typeof it.text === 'function' ? it.text() : it.text));
  assert.ok(coopIdx >= 0, '主選單要有遊玩人數'); assert.match(g.snapshot().menu.items[coopIdx].text, /雙人/);
  g.menuPick(coopIdx); tick(g);
  assert.equal(g.coop, false); assert.ok(!g.p2Active(), '切單人後 2P 下場'); assert.equal(g.world.p2, null);
  assert.match(g.snapshot().menu.items[coopIdx].text, /單人/, '選單文字即時更新'); assert.equal(g.snapshot().p2.coop, false);
  g.menuCancel(); tick(g);
  g.button('A', true, 'B'); assert.equal(g.combat.p2.attack, null, '單人時 2P 按鍵無效');
  tick(g, 3); const ai = g.snapshot().party[1]; assert.ok(Number.isFinite(ai.x), '第二人改由 AI 跟隨');
  g.setCoop(true, 'B'); tick(g, 3); assert.ok(g.p2Active(), '2P 自己按加入就回到雙人');
  // 標題選單也能切；設定跨新遊戲保留
  g.setCoop(false); g.resetMatch(); assert.equal(g.coop, false, '回標題後保留單人設定');
  const ti = g.menu.items.length - 1; assert.match(g.snapshot().menu.items[ti].text, /單人/);
  g.menuPick(ti); assert.equal(g.coop, true, '標題選單切回雙人'); assert.equal(g.menu.kind, 'title', '切換後還停在標題');
  g.menuPick(2); tick(g, 3); assert.ok(g.p2Active(), '雙人開新遊戲 2P 直接上場');
  // 2P 離線：回到 AI 跟隨
  g.setConnected('B', false); tick(g);
  assert.equal(g.p2Active(), false); assert.equal(g.world.p2, null);
  // 夥伴還沒加入：2P 等待
  const g2 = newGame({ cid: 'coop2' }); g2.setConnected('B', true); g2.menuPick(0); tick(g2, 3);
  assert.equal(g2.p2Active(), false, '只有主角時 2P 等待');
  console.log('✓ 雙人（2P 操作隊伍第二人）');
}

fs.rmSync(SAVE_DIR, { recursive: true, force: true });
console.log('\n全部通過 ✓');
