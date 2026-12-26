// 《末班車》乘客簿：27 張車票、六套外觀、永久支援卡。
// 這裡是唯一會改存檔的地方。伺服器依「實際發生的戰鬥事件」記帳；顯示端只負責把整份存檔落盤（localStorage）與顯示。
//   - 車票：達成當下就入冊（失敗也保留），每張一生一次送 1 券 10 砂
//   - 經濟：同一局同一項獎勵只發一次（runId + 關 / 區 + 類型）
//   - 抽卡 / 兌換 / 升級：唯一交易 ID + 預期修訂號，一次提交；重送回傳原結果，不重抽
// 外觀沒有任何能力加成；支援卡只在「夜班快線・成長」生效。

import fs from 'node:fs';
export const SAVE_V = 1;
export const SUITS = ['ember', 'ray', 'kiln', 'bloom', 'orbit', 'dawn'];           // 六套外觀（衣櫃、乘客分站用）
// 支援卡：六系列各五張，共 30 張（資料檔的順序只供顯示）。每個系列的第一張是原本那六張，ID 與外觀同名但兩者互不相干
export const SUPPORT = JSON.parse(fs.readFileSync(new URL('../public/assets/gun/market3d/album/bond/support.json', import.meta.url), 'utf8'));
export const SUPPORT_IDS = SUPPORT.map((c) => c.id);
export const FAMILIES = [...new Set(SUPPORT.map((c) => c.family))];
export const familyOf = (id) => SUPPORT.find((c) => c.id === id)?.family;
export const familyIds = (fam) => SUPPORT.filter((c) => c.family === fam).map((c) => c.id);
const isCard = (id) => typeof id === 'string' && SUPPORT_IDS.includes(id);
export const PARTS = ['rider', 'weapon', 'board'];
export const IDS = Array.from({ length: 27 }, (_, i) => String(i + 1).padStart(2, '0'));
export const COST = { draw: 1, aim: 2, redeem: 80, up: [0, 40, 80], dup: 20, convert: 20, ticketPass: 1, ticketDust: 10 };
export const CARD_MAX = 3;
export const SLOT2_AT = 10;
export const BOSS_TICKET = { 1: '02', 2: '07', 3: '12', 4: '17', 5: '27' };
const PRESS_AT = [32, 52, 56, 78, 101];
const L1_PROPS = ['sign', 'cylinder', 'relay', 'truck'];
const SIDES = ['A', 'B'];

const isInt = (n) => Number.isInteger(n) && n >= 0;
const newSid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const noOutfit = () => ({ rider: null, weapon: null, board: null });
export function freshSave() {
  return { v: SAVE_V, sid: newSid(), rev: 0, tickets: [], unread: [], pins: [], outfit: { A: noOutfit(), B: noOutfit() }, pass: 0, dust: 0,
    cards: Object.fromEntries(SUPPORT_IDS.map((c) => [c, 0])), pity: 0, slots: [null, null], bestGrow: 0, tx: [], paid: [] };
}

// 每套三件各自的開放條件：五站各看該站五位乘客（2 位開板、3 位開七槍、5 位開角色）；晨曦看第 27 張與全簿
export function wardrobe(tickets) {
  const has = new Set(tickets), out = {};
  SUITS.slice(0, 5).forEach((id, k) => {
    const ids = IDS.slice(k * 5, k * 5 + 5), n = ids.filter((x) => has.has(x)).length;
    out[id] = { n, of: 5, ids, board: n >= 2, weapon: n >= 3, rider: n >= 5, need: { board: Math.max(0, 2 - n), weapon: Math.max(0, 3 - n), rider: 5 - n } };
  });
  const n = has.size, k27 = has.has('27');
  out.dawn = { n, of: 27, ids: ['26', '27'], board: k27, weapon: k27 && n >= 15, rider: n >= 27, need: { board: k27 ? 0 : 1, weapon: Math.max(k27 ? 0 : 1, 15 - n), rider: 27 - n }, k27 };
  return out;
}
export const slotCount = (tickets) => (tickets.length >= SLOT2_AT ? 2 : 1);
export const stationOpen = (tickets) => tickets.includes('02');
export const owned = (save) => SUPPORT_IDS.filter((c) => save.cards[c] > 0);
export const missing = (save, fam) => (fam ? familyIds(fam) : SUPPORT_IDS).filter((c) => !(save.cards[c] > 0));
// 開抽前給玩家看的實際池與機率。fam = 定向抽（2 券）：只從該系列還沒有的卡裡等機率取一張，不動全池的連重計數
export function drawPool(save, fam) {
  const miss = missing(save);
  if (!miss.length) return { full: true, pool: [], pity: 0, left: 0 };
  if (fam) { const m = missing(save, fam); return { full: false, family: fam, famFull: !m.length, cost: COST.aim, guaranteed: true, pool: m.map((c) => ({ card: c, p: 1 / m.length, have: false })), pity: save.pity, left: Math.max(0, 2 - save.pity) }; }
  const guaranteed = save.pity >= 2;
  const pool = guaranteed ? miss : SUPPORT_IDS;
  return { full: false, cost: COST.draw, guaranteed, pool: pool.map((c) => ({ card: c, p: 1 / pool.length, have: save.cards[c] > 0 })), pity: save.pity, left: Math.max(0, 2 - save.pity) };
}

// 進房檢查：格式不對的欄位改回安全值；整份讀不懂（不是物件、版本比這一版新）回 bad，讓顯示端保留原件
export function sanitize(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { bad: true, why: '不是存檔' };
  if (!isInt(raw.v) || raw.v < 1 || raw.v > SAVE_V) return { bad: true, why: '存檔版本不相容' };
  const s = freshSave(); let fixed = false;
  const mark = () => { fixed = true; };
  if (typeof raw.sid === 'string' && raw.sid.length >= 4 && raw.sid.length <= 40) s.sid = raw.sid; else mark();
  s.rev = isInt(raw.rev) ? raw.rev : (mark(), 0);
  const idList = (v, max = 27) => { if (!Array.isArray(v) || v.length > max) { mark(); return []; } const out = [...new Set(v.filter((x) => IDS.includes(x)))]; if (out.length !== v.length) mark(); return out; };
  s.tickets = idList(raw.tickets).sort();
  if (s.tickets.includes('26') && IDS.some((x) => x !== '26' && !s.tickets.includes(x))) { s.tickets = s.tickets.filter((x) => x !== '26'); mark(); }   // 合照不能比其他人早
  s.unread = idList(raw.unread).filter((x) => s.tickets.includes(x));
  s.pins = idList(raw.pins, 3).filter((x) => !s.tickets.includes(x));
  s.pass = isInt(raw.pass) ? Math.min(raw.pass, 9999) : (mark(), 0);
  s.dust = isInt(raw.dust) ? Math.min(raw.dust, 99999) : (mark(), 0);
  // 舊存檔只有原本六張：其餘 24 張補 0，原有等級、保底、券砂都不動
  for (const c of SUPPORT_IDS) { const lv = raw.cards?.[c]; s.cards[c] = isInt(lv) && lv <= CARD_MAX ? lv : (lv == null ? 0 : (mark(), 0)); }
  s.pity = isInt(raw.pity) && raw.pity <= 2 ? raw.pity : (mark(), 0);
  if (!missing(s).length) s.pity = 0;
  const W = wardrobe(s.tickets);
  for (const side of SIDES) for (const part of PARTS) {
    const id = raw.outfit?.[side]?.[part];
    if (id == null) continue;
    if (SUITS.includes(id) && W[id][part]) s.outfit[side][part] = id; else mark();   // 還沒開放的外觀卸回原裝
  }
  const n = slotCount(s.tickets), sl = Array.isArray(raw.slots) ? raw.slots.slice(0, 2) : (mark(), []);
  sl.forEach((c, i) => { if (c == null) return; if (i < n && isCard(c) && s.cards[c] > 0 && !s.slots.includes(c)) s.slots[i] = c; else mark(); });
  s.bestGrow = isInt(raw.bestGrow) ? raw.bestGrow : (mark(), 0);
  s.tx = Array.isArray(raw.tx) ? raw.tx.filter((t) => t && typeof t.id === 'string' && t.id.length <= 40 && t.res && typeof t.res === 'object').slice(-12) : [];
  s.paid = Array.isArray(raw.paid) ? raw.paid.filter((k) => typeof k === 'string' && k.length <= 40).slice(-60) : [];
  return { save: s, fixed };
}

export class Album {
  constructor(rand = Math.random) {
    this.rand = rand; this.save = freshSave(); this.loaded = false;
    this.fresh = [];            // 這一局新入冊的票（結算翻票用）
    this.onChange = null;       // (why) => 推給顯示端落盤
  }
  // 顯示端帶著本機存檔進房。同一份存檔（sid 相同）且房裡的比較新：留房裡的（顯示端重整不會把進度蓋回去）
  load(raw) {
    const r = sanitize(raw);
    if (r.bad) return { ok: false, why: r.why };
    if (this.loaded && r.save.sid === this.save.sid && this.save.rev >= r.save.rev) return { ok: true, kept: true };
    this.save = r.save; this.loaded = true; this.fresh = [];
    const got = this.check26();
    if (r.fixed || got) this.touch('load');
    return { ok: true, fixed: r.fixed };
  }
  touch(why) { this.save.rev++; this.onChange?.(why); }
  has(id) { return this.save.tickets.includes(id); }
  check26() {                                                                   // 每次入冊或讀檔後重看：其餘 26 位到齊就發合照
    if (this.has('26') || IDS.some((x) => x !== '26' && !this.has(x))) return false;
    this.add('26'); return true;
  }
  add(id) {
    const s = this.save;
    s.tickets.push(id); s.tickets.sort(); s.unread.push(id); s.pins = s.pins.filter((x) => x !== id);
    s.pass += COST.ticketPass; s.dust += COST.ticketDust; this.fresh.push(id);
  }
  // 入冊：回傳這一次新增的票號（可能連帶第 26 張）
  unlock(id) {
    if (!IDS.includes(id) || id === '26' || this.has(id)) return [];
    const n = this.fresh.length;
    this.add(id); this.check26();
    this.touch('ticket');
    return this.fresh.slice(n);
  }
  // 可重複的經濟獎勵：key 去重（存檔裡留最近 60 筆，顯示端重整也不會重領）
  pay(key, pass, dust) {
    const s = this.save;
    if (s.paid.includes(key)) return false;
    s.paid.push(key); if (s.paid.length > 60) s.paid.shift();
    s.pass += pass; s.dust += dust;
    this.touch('pay');
    return true;
  }
  best(score) { if (score > this.save.bestGrow) { this.save.bestGrow = score; this.touch('best'); return true; } return false; }

  // 玩家操作。會動到券 / 砂 / 卡的要帶 tx（唯一交易 ID）與 rev（玩家看到的修訂號）
  op(m) {
    const s = this.save, W = wardrobe(s.tickets);
    const done = (res, why) => { this.touch(why); return { ok: true, res }; };
    const money = ['draw', 'redeem', 'upgrade', 'convert'].includes(m.op);
    if (money) {
      if (typeof m.tx !== 'string' || !m.tx || m.tx.length > 40) return { ok: false, why: 'tx' };
      const old = s.tx.find((t) => t.id === m.tx);
      if (old) return { ok: true, res: old.res, replay: true };                 // 重送：回原結果，不再扣、不再抽
      if (m.rev !== s.rev) return { ok: false, why: 'rev' };                    // 畫面是舊的：請玩家看過最新餘額再按
      if (!stationOpen(s.tickets)) return { ok: false, why: 'closed' };
    }
    const keep = (res) => { s.tx.push({ id: m.tx, res }); if (s.tx.length > 12) s.tx.shift(); return done(res, m.op); };
    switch (m.op) {
      case 'draw': {
        const miss = missing(s);
        if (!miss.length) return { ok: false, why: 'full' };
        if (m.family != null) {                                                 // 定向：2 券，從該系列缺的卡裡等機率取一張；一定是新卡，不動全池的連重計數
          if (!FAMILIES.includes(m.family)) return { ok: false, why: 'card' };
          const fm = missing(s, m.family);
          if (!fm.length) return { ok: false, why: 'famfull' };                 // 系列已滿：不扣券
          if (s.pass < COST.aim) return { ok: false, why: 'pass' };
          const card = fm[Math.min(fm.length - 1, Math.floor(this.rand() * fm.length))];
          s.pass -= COST.aim; s.cards[card] = 1;
          const complete = !missing(s).length; if (complete) s.pity = 0;
          return keep({ op: 'draw', card, isNew: true, dust: 0, guaranteed: false, family: m.family, cost: COST.aim, complete });
        }
        if (s.pass < 1) return { ok: false, why: 'pass' };
        const pool = s.pity >= 2 ? miss : SUPPORT_IDS, card = pool[Math.min(pool.length - 1, Math.floor(this.rand() * pool.length))];
        s.pass--;
        if (s.cards[card] > 0) { s.dust += COST.dup; s.pity++; return keep({ op: 'draw', card, isNew: false, dust: COST.dup, guaranteed: false }); }
        const guaranteed = s.pity >= 2;
        s.cards[card] = 1; s.pity = 0;
        return keep({ op: 'draw', card, isNew: true, dust: 0, guaranteed, complete: !missing(s).length });
      }
      case 'convert': {                                                         // 集滿之後：回程券直接換 20 砂
        if (missing(s).length) return { ok: false, why: 'notfull' };
        if (s.pass < 1) return { ok: false, why: 'pass' };
        s.pass--; s.dust += COST.convert;
        return keep({ op: 'convert', dust: COST.convert });
      }
      case 'redeem': {                                                          // 80 砂指定換缺卡；不動保底
        if (!isCard(m.card) || s.cards[m.card] > 0) return { ok: false, why: 'card' };
        if (s.dust < COST.redeem) return { ok: false, why: 'dust' };
        s.dust -= COST.redeem; s.cards[m.card] = 1;
        if (!missing(s).length) s.pity = 0;
        return keep({ op: 'redeem', card: m.card, isNew: true });
      }
      case 'upgrade': {
        const lv = isCard(m.card) ? s.cards[m.card] : 0;
        if (!isCard(m.card) || !(lv > 0) || lv >= CARD_MAX) return { ok: false, why: 'card' };
        if (s.dust < COST.up[lv]) return { ok: false, why: 'dust' };
        s.dust -= COST.up[lv]; s.cards[m.card] = lv + 1;
        return keep({ op: 'upgrade', card: m.card, lv: lv + 1 });
      }
      case 'slot': {                                                            // 支援槽：全隊共用，第二槽要 10 位乘客，不能同卡疊裝
        const i = m.i === 1 ? 1 : 0, c = m.card ?? null;
        if (i >= slotCount(s.tickets)) return { ok: false, why: 'slot' };
        if (c != null && (!isCard(c) || !(s.cards[c] > 0))) return { ok: false, why: 'card' };
        if (s.slots[i] === c) return { ok: true, res: { op: 'slot' }, same: true };
        if (c != null && s.slots[1 - i] === c) s.slots[1 - i] = null;
        s.slots[i] = c;
        return done({ op: 'slot', i, card: c }, 'slot');
      }
      case 'outfit': {                                                          // A、B 各存一組；三件可混搭，null = 原裝
        const side = m.side === 'B' ? 'B' : m.side === 'A' ? 'A' : null, id = m.suit ?? null;
        if (!side || !PARTS.includes(m.part)) return { ok: false, why: 'part' };
        if (id != null && !(SUITS.includes(id) && W[id][m.part])) return { ok: false, why: 'locked' };
        if (s.outfit[side][m.part] === id) return { ok: true, res: { op: 'outfit' }, same: true };
        s.outfit[side][m.part] = id;
        return done({ op: 'outfit', side, part: m.part, suit: id }, 'outfit');
      }
      case 'pin': {                                                             // 釘一項還沒拿到的挑戰（最多三項）
        if (!IDS.includes(m.id) || this.has(m.id)) return { ok: false, why: 'id' };
        const on = !s.pins.includes(m.id);
        if (on && s.pins.length >= 3) s.pins.shift();
        s.pins = on ? [...s.pins, m.id] : s.pins.filter((x) => x !== m.id);
        return done({ op: 'pin', id: m.id, on }, 'pin');
      }
      case 'read': {
        const ids = m.all ? [...s.unread] : [m.id];
        if (!ids.some((x) => s.unread.includes(x))) return { ok: true, res: { op: 'read' }, same: true };
        s.unread = s.unread.filter((x) => !ids.includes(x));
        return done({ op: 'read' }, 'read');
      }
    }
    return { ok: false, why: 'op' };
  }
}

// ====================== 戰鬥記帳 ======================
// 只在正常主線收集（練習、快線都不算）；整關從頭開始才計數，「再戰首領」只拿得到擊敗型的票。
// 每一局自己的計數放在 R.alb，重玩整關就是一份新的。
export function trackStart(g, R) {
  R.alb = !g.album || g.practice || R.L.express ? null
    : { lv: R.level, full: !R.retry, props: new Set(), haz: new Set(), perf: new Set(), locks: new Set(), press: new Set(), valves: new Set(), picks: [], manual: [], core: 0 };
  if (g.album) g.album.fresh = [];
}
export function track(g, what, d = {}) {
  const T = g.rail?.alb;
  if (!T || g.blown || g.practice) return;
  const give = (id) => { for (const tid of g.album.unlock(id)) g.emit({ k: 'ticket', tid, lt: Math.round(g.lt * 1000) / 1000 }); };
  const lv = T.lv;
  if (what === 'clear') {                                                       // 擊敗型：重試首領也算
    give(BOSS_TICKET[lv]);
    if (T.full && lv === 2) { if (d.cells >= 2) give('06'); if (d.cells >= 3) give('10'); }
    return;
  }
  if (!T.full) return;
  switch (what) {
    case 'prop':                                                                // 第一關：三件不同的場景物件（招牌、氣瓶、繼電箱、冷卻車；武器亭不算）
      if (lv !== 1 || !L1_PROPS.includes(d.kind)) return;
      T.props.add(d.pid); if (d.kind === 'sign') give('03'); if (T.props.size >= 3) give('01');
      return;
    case 'obpass':                                                              // 每道障礙只要有人過就算那一道
      T.haz.add(d.hid);
      if (lv === 1 && T.haz.size >= 5) give('04'); if (lv === 3 && T.haz.size >= 5) give('15'); if (lv === 5 && T.haz.size >= 10) give('24');
      return;
    case 'perfect': if (lv === 1) { T.perf.add(d.shot); if (T.perf.size >= 2) give('05'); } return;
    case 'fork2': if (lv === 2) give('08'); return;
    case 'lockkill': if (lv === 2) { T.locks.add(d.eid); if (T.locks.size >= 2) give('09'); } return;
    case 'press': if (lv === 3) { T.press.add(Math.round(d.at)); if (PRESS_AT.every((t) => T.press.has(t))) give('11'); } return;
    case 'armor': if (lv === 3) give('13'); return;
    case 'valve': if (lv === 3) { T.valves.add(d.pid); if (T.valves.size >= 2) give('14'); } return;
    case 'pick':                                                                // 16 看這一局實際走過的線；18 / 19 只算親手選的三次
      if (lv !== 4) return;
      T.picks.push(d.pick); if (d.manual) T.manual.push(d.pick);
      if (T.picks.includes('L') && T.picks.includes('R')) give('16');
      if (T.manual.filter((x) => x === 'R').length >= 3) give('18');
      if (T.manual.filter((x) => x === 'L').length >= 3) give('19');
      return;
    case 'cut': if (lv === 4) give('20'); return;
    case 'echo':                                                                // 沿途三組；副駕補完的都不算
      if (lv !== 5 || d.copilot) return;
      if (d.len === 4 && d.solo) give('21');
      if (!d.wrong) give('22');
      if (d.rec.length >= 3 && d.rec.every((x) => x === 'solo')) give('23');
      return;
    case 'core': if (lv === 5 && ++T.core >= 3) give('25'); return;
  }
}
// 可重複的經濟獎勵。測試種子 / 固定路線 / 練習不發
export function payClear(g, R) { if (g.album && !g.practice && !g.blown && !R.retry && !R.L.express) g.album.pay(`${g.run}:L${R.level}:clear`, 1, 5); }
export function payZone(g, R, zone) {
  if (!g.album || R.opt?.test || g.practice) return;
  g.album.pay(`${g.run}:X:z${zone}`, zone === 2 ? 1 : 0, 5);
}
export function payBoss(g, R) { if (g.album && !R.opt?.test && !g.practice) g.album.pay(`${g.run}:X:boss`, 1, 10); }
