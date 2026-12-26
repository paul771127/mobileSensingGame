// 《末班車》夜班快線・成長：支援卡擴充的 24 張（原本六張仍在 gun-rail-express.js）。
// 所有狀態都掛在 g.rail.grow 底下——只有成長班次才有這個物件，所以標準快線、五關主線、無限守線完全不會跑到這裡。
// 規則的共同底線：額外傷害、濺射、穿透只對普通小兵；不代答題、不碰首領傷害上限；清彈不算玩家攔截；
// 委託的星砂以「局次 + 區號 + 卡」去重，每班合計最多 15，練習 / 測試班次不發。
import { BEAT, CENTER_Y, GROUND, enemyCenter, shotAt, beatError } from '../public/gun/rail-shared.js';
import { EXPRESS } from '../public/gun/rail-levels.js';
import { magOf } from '../public/gun/mods-shared.js';

const SIDES = ['A', 'B'];
// 各卡 I / II / III 級的數值（索引 = 等級），與 album/bond/support.json 的 values 一致
export const SUP = {
  sidestep: [0, 1, 1.5, 2], spring: [0, 1, 1.5, 2], tunnel: [0, 1, 2, 3], weave: [0, 1, 2, 3],
  patch: [0, 6, 5, 4], flare: [0, 1, 2, 3], rescue: [0, 12, 9, 6], coolant: [0, 2, 3, 4],
  lastshot: [0, 1, 2, 3], cadence: [0, 70, 100, 130], relay: [0, 1, 2, 3], burst: [0, 1, 2, 3],
  tinker: [0, 1, 2, 3], split: [0, 1, 2, 3], barrage: [0, 2, 4, 6], forge: [0, 0.5, 1, 1.5],
  signal: [0, 2, 4, 6], prism: [0, 1, 2, 3], focusline: [0, 0.5, 1, 1.5], sonic: [0, 1, 1.5, 2],
  salute: [0, 2, 3, 4], chainpay: [0, 1, 2, 3], runway: [0, 3, 5, 7], finale: [0, 4, 6, 8],
};
export const DUST_CAP = 15;                  // 新增委託每班合計上限（返程保單另計）
const PRISM_RANGE = 8, CADENCE_MIN = 4;
const r3 = (n) => Math.round(n * 1000) / 1000;
const r3v = (v) => v.map(r3);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const freshSide = () => ({ sidestep: 0, spring: false, tunnel: 0, lastDir: 0, weaveZ: 0, spent: 0, free: false, burst: [], barrage: 0, splitZ: 0 });
const freshZone = () => ({ hurt: false, kills: 0, patch: new Set(), patchDone: false, props: new Set(), tinkerDone: false, signal: 0, chain: false });

export function supInit(G) {
  Object.assign(G, { st: { A: freshSide(), B: freshSide() }, zn: freshZone(), flare: 0, rescued: false, tinker: false, runway: false, finale: false, paid: 0 });
}
const GV = (g) => g.rail?.grow || null;
const lvOf = (G, card) => (G && G.cards[card]) || 0;
const say = (g, card, extra) => { g.emit({ k: 'grow', card, lt: r3(g.lt), ...extra }); };
const isMinionShot = (s) => s.srcKind === 'enemy' && !GROUND[s.kind] && !s.decoy;

// ---------- 閃避 ----------
// 完美側閃：擦身返擊（一層、有時限）；左右交鋒（連續兩次反方向 → 回 2 發，成功後清空配對，每區有次數）
export function supPerfect(g, side, dir) {
  const G = GV(g); if (!G) return;
  const st = G.st[side], p = g.players[side];
  let lv = lvOf(G, 'sidestep');
  if (lv) { st.sidestep = g.lt + SUP.sidestep[lv]; say(g, 'sidestep', { side, charge: true }); }
  lv = lvOf(G, 'weave');
  if (lv) {
    if (st.lastDir && dir === -st.lastDir && st.weaveZ < SUP.weave[lv]) {
      st.weaveZ++; st.lastDir = 0;
      const mag = magOf(g, p), n = Math.min(2, mag - p.ammo);
      if (n > 0) p.ammo += n;
      say(g, 'weave', { side, n: Math.max(0, n) });
    } else st.lastDir = dir;
  }
}
// 跳過低欄 / 蹲過高桿：跳板蓄能一層；滑行穿線補到 N 發
export function supObpass(g, side, act) {
  const G = GV(g); if (!G) return;
  const st = G.st[side];
  if (act === 'jump' && lvOf(G, 'spring') && !st.spring) { st.spring = true; say(g, 'spring', { side, charge: true }); }
  if (act === 'duck' && lvOf(G, 'tunnel')) { st.tunnel = SUP.tunnel[lvOf(G, 'tunnel')]; say(g, 'tunnel', { side, charge: true, n: st.tunnel }); }
}

// ---------- 手槍扳機 ----------
// 扣彈之前：節拍裝填的免費彈（不扣彈、不計入已耗數）；壓軸彈 = 扣彈前剩 1 發而且真的扣了
export function supSpend(g, side, p) {
  const G = GV(g); if (!G) return { free: false, last: false };
  const st = G.st[side], free = st.free;
  st.free = false;
  if (!free) st.spent++;
  return { free, last: !free && p.ammo === 1 && lvOf(G, 'lastshot') > 0 };
}
// 射線算完之後、結算傷害之前：這一發對「直接打到的小兵」多幾點傷害。一層的充能在這裡消耗（沒打中也耗）
export function supAim(g, side, first, S) {
  const G = GV(g); if (!G) return 0;
  const st = G.st[side], enemy = first && first.k === 'enemy';
  let extra = 0;
  if (st.sidestep > 0) { const live = g.lt <= st.sidestep; st.sidestep = 0; if (live && enemy) { extra += 1; say(g, 'sidestep', { side, n: 1 }); } }
  if (S.last && enemy) { const n = SUP.lastshot[lvOf(G, 'lastshot')]; extra += n; say(g, 'lastshot', { side, n }); }
  const lv = lvOf(G, 'burst');
  if (lv) {
    if (enemy && !st.burst.includes(first.e.id)) {
      if (st.burst.length === 2) { const n = SUP.burst[lv]; extra += n; st.burst = []; S.burstDone = true; say(g, 'burst', { side, n }); }
      else S.burstAdd = first.e.id;                                             // 命中才算進連續（見 supAfter）
    } else st.burst = [];                                                       // 落空、重複目標：歸零
  }
  return extra;
}
// 手槍這一發結算完：濺射、穿線、標記、連擊保留。deps = gun-rail 給的 { damageEnemy, applyHit, along }
export function supAfter(g, side, ctx, first, ray, hits, ok, S, deps) {
  const G = GV(g); if (!G) return;
  const st = G.st[side], p = g.players[side], enemy = first && first.k === 'enemy' && ok > 0;
  if (S.burstAdd != null) { if (enemy) st.burst.push(S.burstAdd); else st.burst = []; }
  const at = first ? deps.along(ray, first.t) : null;
  if (st.spring) {                                                              // 跳板蓄能：下一發手槍扳機就用掉；打中小兵才濺射（不連鎖、不傷首領）
    st.spring = false;
    if (enemy) {
      const rad = SUP.spring[lvOf(G, 'spring')], near = g.enemies.filter((e) => e !== first.e && dist(enemyCenter(e.type, e.pos), at) <= rad);
      say(g, 'spring', { side, n: near.length, w: r3v(at), r: rad });
      for (const e of near) deps.damageEnemy(g, { ...ctx, indirect: true, splash: true }, e, 1, false, enemyCenter(e.type, e.pos));
    }
  }
  if (st.tunnel > 0) {                                                          // 滑行穿線：每發扳機耗一層；最多再打射線上的第二名小兵，穿不過車體
    st.tunnel--;
    if (enemy) for (const h of hits.slice(1)) {
      if (h.k === 'wall') break;
      if (h.k !== 'enemy' || h.e === first.e || !g.enemies.includes(h.e)) continue;
      ctx.indirect = true;
      if (deps.applyHit(g, ctx, h, ray, (x) => (x.part === 'head' ? 2 : 1))) say(g, 'tunnel', { side, n: 1, w: r3v(deps.along(ray, h.t)), from: r3v(at), left: st.tunnel });
      break;
    }
  }
  if (enemy && first.part === 'head') {
    let lv = lvOf(G, 'prism');
    if (lv) {                                                                   // 稜鏡追蹤：標記附近另一名小兵的弱點（只是標記，不代射）
      const c0 = enemyCenter(first.e.type, first.e.pos);
      const o = g.enemies.filter((e) => e !== first.e).map((e) => [e, dist(enemyCenter(e.type, e.pos), c0)]).filter((x) => x[1] <= PRISM_RANGE).sort((a, b) => a[1] - b[1])[0];
      if (o) { o[0].markUntil = Math.max(o[0].markUntil || 0, g.lt + SUP.prism[lv]); say(g, 'prism', { side, eid: o[0].id }); }
    }
    lv = lvOf(G, 'focusline');
    if (lv && p.ex && !g.enemies.includes(first.e)) {                           // 專注視界：弱點擊破後的連擊保護，和拆解專家取較晚到期的那個
      const until = g.lt + SUP.focusline[lv];
      if (until > p.ex.guard) { p.ex.guard = until; say(g, 'focusline', { side, sec: SUP.focusline[lv] }); }
    }
  }
}
// 一次扳機（任何武器）打完：連鎖委託看同一扳機擊破的小兵數
export function supTrigger(g, ctx) {
  const G = GV(g); if (!G) return;
  if (lvOf(G, 'chainpay') && !G.zn.chain && ctx.kills.length >= 2) { G.zn.chain = true; say(g, 'chainpay', { side: ctx.side, mark: true }); }
}

// ---------- 彈藥 / 改裝 ----------
// 節拍裝填：伺服器接受的「手勢換彈完成」離最近拍點多遠。手動補彈不算。成立 → 下一發手槍免費
export function supReload(g, side, gesture) {
  const G = GV(g); if (!G) return;
  const st = G.st[side], lv = lvOf(G, 'cadence'), enough = st.spent >= CADENCE_MIN;
  st.spent = 0; st.burst = [];
  if (lv && gesture && enough && beatError(g.lt) * 1000 <= SUP.cadence[lv]) { st.free = true; say(g, 'cadence', { side, charge: true }); }
}
// 特殊彈：短促連射的免費發數（拿到雙管時建立，換槍就清）。回傳 true = 這一發不扣特殊彈
export function supSpecial(g, side, wname) {
  const G = GV(g); if (!G) return false;
  const st = G.st[side];
  if (wname === 'twin' && st.barrage > 0) { st.barrage--; if (!st.barrage) say(g, 'barrage', { side, n: 0 }); return true; }
  return false;
}
// 分流電池：分流槍一發打到至少兩名小兵 → 還 1 發，每區有上限
export function supFork(g, side, p) {
  const G = GV(g); if (!G) return;
  const st = G.st[side], lv = lvOf(G, 'split');
  if (lv && st.splitZ < SUP.split[lv] && p.weapon === 'fork') { st.splitZ++; p.special++; say(g, 'split', { side, n: 1 }); }
}
// 拿到武器：拆件拼裝存的彈加到這一把；雙管給免費發數。換槍時清掉臨時狀態
export function supPickup(g, side, weapon) {
  const G = GV(g); if (!G) return;
  const st = G.st[side], p = g.players[side];
  st.barrage = 0; st.burst = [];
  if (weapon === 'pulse') return;
  if (G.tinker) { G.tinker = false; const n = SUP.tinker[lvOf(G, 'tinker')]; p.special += n; say(g, 'tinker', { side, n }); }
  if (weapon === 'twin' && lvOf(G, 'barrage')) { st.barrage = SUP.barrage[lvOf(G, 'barrage')]; say(g, 'barrage', { side, n: st.barrage, charge: true }); }
}
// 特殊彈打完自動切回手槍：換槍接力補手槍彈（每拿一把只會打空一次）
export function supSwap(g, side) {
  const G = GV(g); if (!G) return;
  const st = G.st[side], p = g.players[side], lv = lvOf(G, 'relay');
  st.barrage = 0; st.burst = [];
  if (!lv) return;
  const n = Math.min(SUP.relay[lv], magOf(g, p) - p.ammo);
  if (n > 0) { p.ammo += n; say(g, 'relay', { side, n }); }
}
// 場景物件被射爆：拆件拼裝每兩個（不重複的物件）存一次、每區一次；散熱風幕清掉附近的小兵來彈（不算攔截）
export function supProp(g, side, pr, c) {
  const G = GV(g); if (!G || pr.panel) return;
  const Z = G.zn;
  if (lvOf(G, 'tinker') && !Z.tinkerDone && !Z.props.has(pr.id)) {
    Z.props.add(pr.id);
    if (Z.props.size >= 2) { Z.tinkerDone = true; G.tinker = true; say(g, 'tinker', { side, charge: true }); }
  }
  const lv = lvOf(G, 'coolant');
  if (lv) {
    const R = g.rail, beat = g.lt / BEAT, rad = SUP.coolant[lv];
    const gone = R.shots.filter((s) => !s.done && isMinionShot(s) && g.lt >= s.fs && dist(shotAt(s, beat), c) <= rad);
    for (const s of gone) { s.done = true; s.result = 'cleared'; R.shots.splice(R.shots.indexOf(s), 1); g.emit({ k: 'fizzle', shot: s.id, lt: r3(g.lt) }); }
    if (gone.length) say(g, 'coolant', { side, n: gone.length, w: r3v(c), r: rad });
  }
}
// 破鉚槍敲開盾牆：多開幾秒
export const supForge = (g) => { const G = GV(g), lv = lvOf(G, 'forge'); if (lv) say(g, 'forge', { sec: SUP.forge[lv] }); return lv ? SUP.forge[lv] : 0; };

// ---------- 防衛 ----------
// 攔截修補：玩家直接攔下的來彈（唯一彈 ID）全隊累計，滿了補 1 血，每區一次；滿血時不存
export function supIntercept(g, s) {
  const G = GV(g); if (!G) return;
  const lv = lvOf(G, 'patch'), Z = G.zn;
  if (!lv || Z.patchDone) return;
  Z.patch.add(s.id);
  if (Z.patch.size < SUP.patch[lv]) return;
  Z.patch.clear();
  if (g.hp >= g.rail.maxHp) return;                                             // 滿血：這一輪作廢，重新累積
  Z.patchDone = true; g.hp++;
  g.emit({ k: 'heal', lt: r3(g.lt) }); say(g, 'patch', { n: 1 });
}
// 末班急救：這一顆小兵子彈會讓隊伍歸零 → 每班一次、本區擊破數夠了才擋下（障礙、環境、首領、超時都不擋）
export function supLethal(g, s) {
  const G = GV(g); if (!G) return false;
  const lv = lvOf(G, 'rescue');
  if (!lv || G.rescued || g.hp !== 1 || !isMinionShot(s) || G.zn.kills < SUP.rescue[lv]) return false;
  G.rescued = true; G.zn.hurt = true;                                            // 擋下來不扣血，但這一區不算無傷
  say(g, 'rescue', { side: s.target });
  return true;
}
// 隊伍實際掉血之後：無傷印章作廢；危急信號（血量由 > 1 變成 1）→ 全隊手槍回滿、清掉可攔截的小兵來彈
export function supHurt(g, before) {
  const G = GV(g); if (!G) return;
  G.zn.hurt = true;
  const lv = lvOf(G, 'flare');
  if (!lv || G.flare >= SUP.flare[lv] || !(before > 1 && g.hp === 1)) return;
  G.flare++;
  const R = g.rail;
  for (const sd of SIDES) { const p = g.players[sd]; if (p.connected) p.ammo = Math.max(p.ammo, magOf(g, p)); }
  const gone = R.shots.filter((s) => !s.done && isMinionShot(s));
  for (const s of gone) { s.done = true; s.result = 'cleared'; R.shots.splice(R.shots.indexOf(s), 1); g.emit({ k: 'fizzle', shot: s.id, lt: r3(g.lt) }); }
  say(g, 'flare', { n: gone.length, left: SUP.flare[lv] - G.flare });
}
export function supKill(g, e) { const G = GV(g); if (G) G.zn.kills++; }

// ---------- 偵察 ----------
// 獵手標記：每區最先出現的幾台攻擊型小兵，活著的時候一直標弱點
export function supSpawn(g, e) {
  const G = GV(g); if (!G) return;
  const lv = lvOf(G, 'signal');
  if (lv && e.atk && G.zn.signal < SUP.signal[lv]) { G.zn.signal++; e.mark = true; }
}
// 護艇預報：跨海高架裡有敵人鎖定送電艇 → 標記這個威脅來源（每次鎖定一次）
export function supUpdate(g) {
  const G = GV(g); if (!G) return;
  const lv = lvOf(G, 'sonic');
  if (!lv || !g.rail.skiff) return;
  for (const e of g.enemies) if (e.target === 'skiff' && !e.fired && !e.sonic) { e.sonic = true; e.markUntil = Math.max(e.markUntil || 0, g.lt + SUP.sonic[lv]); say(g, 'sonic', { eid: e.id }); }
}
export const supMarked = (g, e) => !!GV(g) && (!!e.mark || (e.markUntil || 0) > g.lt);

// ---------- 委託（星砂） ----------
function payDust(g, card, n, zone) {
  const G = GV(g), R = g.rail;
  if (!G || !g.album || R.opt?.test || g.practice || g.blown) return 0;
  n = Math.min(n, DUST_CAP - G.paid);
  if (n <= 0) return 0;
  if (!g.album.pay(`${g.run}:S${zone}:${card}`, 0, n)) return 0;
  G.paid += n; say(g, card, { n, dust: true, zone });
  return n;
}
// 都會手動選了快線（不是逾時預設）
export function supPick(g, pick, manual) { const G = GV(g); if (G && lvOf(G, 'runway') && pick === 'R' && manual) G.runway = true; }
// 首領最後一擊：手槍直接命中才算
export function supBossDown(g, ctx) { const G = GV(g); if (G && lvOf(G, 'finale') && ctx && ctx.wname === 'pulse' && !ctx.env && !ctx.auto) G.finale = true; }
// 一區結束（zone = 剛完成的是第幾區，1 起算）：依序發無傷印章、連鎖委託、快線紅利；然後把每區的計數歸零
export function supZone(g, zone, boss = false) {
  const G = GV(g); if (!G) return;
  const Z = G.zn;
  if (lvOf(G, 'salute') && !Z.hurt) payDust(g, 'salute', SUP.salute[lvOf(G, 'salute')], zone);
  if (lvOf(G, 'chainpay') && Z.chain) payDust(g, 'chainpay', SUP.chainpay[lvOf(G, 'chainpay')], zone);
  if (G.runway) { G.runway = false; payDust(g, 'runway', SUP.runway[lvOf(G, 'runway')], 0); }   // 每班一次
  if (boss) return;
  G.zn = freshZone();
  for (const s of SIDES) Object.assign(G.st[s], { sidestep: 0, spring: false, tunnel: 0, lastDir: 0, weaveZ: 0, splitZ: 0, burst: [] });
}
// 通關：首領戰那一區的無傷 / 連鎖，再加謝幕煙火。敗北、退場不補發
export function supEnd(g, result) {
  const G = GV(g); if (!G || result !== 'clear') return;
  supZone(g, EXPRESS.zones + 1, true);
  if (G.finale) payDust(g, 'finale', SUP.finale[lvOf(G, 'finale')], 0);
}
// 快照：HUD 要畫的充能
export function supSnap(g) {
  const G = GV(g); if (!G || !G.st) return null;
  const one = (s) => { const st = G.st[s]; return { sidestep: st.sidestep > g.lt ? r3(st.sidestep - g.lt) : 0, spring: st.spring, tunnel: st.tunnel, free: st.free, burst: st.burst.length, barrage: st.barrage }; };
  return { A: one('A'), B: one('B'), tinker: G.tinker, flare: G.flare, rescued: G.rescued, patch: G.zn.patch.size, kills: G.zn.kills, paid: G.paid };
}
