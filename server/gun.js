// 《手機神槍手》：手機當槍的射擊遊戲（伺服器權威）
//   手機底部是槍口，指向螢幕瞄準；點手機螢幕射擊；槍口朝上再朝前 = 換彈夾。
//   敵人從遠處走近，走到面前就會攻擊（全隊共用血量）。一到兩人合作，無限波次拚分數。
// 座標：虛擬畫面 1600×900，瞄準 x、y 為 -1..1（0,0 = 螢幕正中間）。

//
// 兩種模式：endless = 原版無限守線；train = 「末班車」節拍關卡（資料與判定在 public/gun/train-shared.js，與顯示端共用）。
import { BEAT, LEVEL_SEC, COUNT_IN, ON_BEAT_WINDOW, ON_BEAT_BONUS, TRAIN_TYPES, LEVEL_1, projectTrain, hitTestTrain, weakPoint, beatError } from '../public/gun/train-shared.js';

import { railInitPlayer, railStart, railUpdate, railTrigger, railHold, railSlide, railAct, railSnapshot, railDown, railHurt, railReload, MODS, modCost } from './gun-rail.js';
import { expressPlan, expressLevelId, expressPick, expressReroll } from './gun-rail-express.js';
import { Album } from './gun-album.js';
import { levelOf, LEVEL_COUNT } from '../public/gun/rail-levels.js';

export const FIELD = { w: 1600, h: 900 };
import { freshMods, magOf, quickOf, liftAt, MOD_KEYS } from '../public/gun/mods-shared.js';
export const MAG_SIZE = 8;
export const MAX_HP = 5;
const SIDES = ['A', 'B'];
const FIRE_CD = 0.11;          // 兩發之間最短間隔（秒）
// 靶場的九個位置：[種類, 深度 t, 畫面 x]
const RANGE_SLOTS = [
  ['grunt', 0.2, 290], ['runner', 0.2, 540], ['tank', 0.2, 800],
  ['grunt', 0.5, 420], ['runner', 0.5, 650], ['tank', 0.5, 1060],
  ['grunt', 0.85, 230], ['runner', 0.85, 830], ['tank', 0.85, 1370],
];
const OVER_LOCK = 1.5;         // 結算後多久才能射「再來一局」
const HORIZON = 400, NEAR_Y = 860;

export const ENEMY_TYPES = {
  grunt:  { hp: 1, speed: 0.085, size: 250, pts: 100, name: '鐵罐兵' },
  runner: { hp: 1, speed: 0.15,  size: 215, pts: 150, name: '快腿' },
  tank:   { hp: 4, speed: 0.05,  size: 330, pts: 300, name: '重甲' },
  drone:  { hp: 1, speed: 330,   size: 95,  pts: 200, name: '偵查機' }, // speed = 每秒橫移像素
};

function mulberry32(a) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const r1 = (v) => Math.round(v * 10) / 10;
const r3 = (v) => Math.round(v * 1000) / 1000;

// 敵人在畫面上的位置：回傳腳底 (x, y) 與身高 h（偵查機的 y 是中心、h 是直徑）
export function project(e) {
  if (e.type === 'drone') return { x: e.px, y: e.py + Math.sin(e.phase) * 18, h: ENEMY_TYPES.drone.size };
  const t = clamp(e.t, 0, 1);
  const k = t * t * 0.55 + t * 0.45;              // 越近放大越快
  const lane = e.lane + (e.type === 'runner' ? Math.sin(e.phase) * 0.22 : 0);
  return {
    x: FIELD.w / 2 + lane * (300 + 420 * k),
    y: HORIZON + (NEAR_Y - HORIZON) * k,
    h: ENEMY_TYPES[e.type].size * (0.3 + 0.7 * k),
  };
}

// 命中判定：回傳 null | 'body' | 'head'
export function hitTest(e, x, y) {
  const p = project(e);
  if (e.type === 'drone') return Math.hypot(x - p.x, y - p.y) <= p.h * 0.5 + 8 ? 'body' : null;
  const pad = 8;
  if (Math.hypot(x - p.x, y - (p.y - p.h * 0.82)) <= p.h * 0.17 + pad) return 'head';
  if (Math.abs(x - p.x) <= p.h * 0.24 + pad && y <= p.y + pad && y >= p.y - p.h * 0.68 - pad) return 'body';
  return null;
}

export class GunGame {
  constructor(opts = {}) {
    this.opts = opts;
    this.rand = opts.seed != null ? mulberry32(opts.seed) : Math.random;
    this.players = {};
    for (const s of SIDES) this.players[s] = { connected: false, name: '', kb: false, bot: false, x: 0, y: 0, ammo: MAG_SIZE, reloading: false, score: 0, shots: 0, hits: 0, kills: 0, combo: 0, cd: 0, onBeat: 0, weak: 0 };
    this.best = 0; this.bestTrain = 0; this.bestLv = {};
    this.memo = null;                                         // 這個房間目前這一關的分流 / 乘客紀錄（再戰首領沿用；整關重開清空）
    this.story = null; this.storySeq = 0; this.run = 0; this.crew = 'solo';   // 劇情過場（主畫面播影片）：{ id, key, dur, t0, ev, skip, then }；run = 局次
    this.level = 1; this.campaign = null; this.cleared = 0;   // 末班車 3D：目前關卡、正式通關後帶到下一關的狀態（剩電）、最遠通到第幾關
    this.practice = false;      // 末班車練習：保險絲耗盡仍跑完，成績註明為練習
    this.mode = 'endless';      // endless | rail（末班車 3D 第三人稱）| train（末班車 2D 備援）| range（2D 靜止靶場）
    this.use3d = true;          // 顯示端不能跑 3D 時設成 false，大廳的末班車靶改進 2D 版
    for (const s of SIDES) { railInitPlayer(this.players[s]); Object.assign(this.players[s], { parts: Math.max(0, Math.floor(opts.parts || 0)), mods: freshMods(), elev: null }); } // 機甲改造：跟著房間位置走，不是帳號進度
    this.album = opts.album === false ? null : new Album(opts.drawRand || Math.random);   // 抽卡用自己的亂數，和關卡種子無關   // 乘客簿（存檔由顯示端落盤，這裡記帳）
    this.bayOp = null; this.bayAsk = null; this.bayTx = [];                    // 整備車庫：誰在操作、誰想接手、最近的升級交易（重送只算一次）
    this.albumOpen = false; this.growPlan = null;                              // 「我的車票」開著；成長班次的預告（三區 + 首領）
    this.eventSeq = 0;
    this.enemySeq = 0;
    this.time = 0;
    this.resetMatch();
  }

  // ---------- 房間介面（與其他遊戲共用） ----------
  setConnected(side, on, name, kb = false) {
    const p = this.players[side];
    if (!p) return;
    p.connected = !!on; p.kb = !!on && !!kb;
    p.name = on ? (name || (kb ? '滑鼠' : side === 'A' ? '藍槍手' : '橘槍手')) : '';
    p.reloading = false; p.hold = false; p.seenAt = this.time;
    if (on) { p.joinLt = this.mode === 'rail' && this.phase === 'playing' ? this.lt : -Infinity; p.act = null; p.actSeq = -1; p.actT = -Infinity; } // 中途加入：障礙從下一道開始算
    if (on && this.phase === 'playing') p.ammo = p.ammo === MAG_SIZE ? magOf(this, p) : Math.min(p.ammo, magOf(this, p));   // 中途加入 / 重連：用自己的容量
    if (!on && this.albumOpen && (this.bayOp === side || this.bayAsk === side)) {   // 操作的人斷線：取消待確認的交易，交給還在場的人
      const o = SIDES.find((k) => k !== side && this.players[k].connected);
      if (this.bayOp === side && o) this.bayOp = o;
      this.bayAsk = null; this.emit({ k: 'anav', cmd: 'cancel' });
    }
    p.slideSeq = -1; p.slideT = -Infinity; p.posHist = []; // 重連：清掉舊序號與舊片段（位置保留）
  }
  setBot() { /* 射擊遊戲沒有電腦搭檔 */ }
  get humans() { return SIDES.filter((s) => this.players[s].connected).length; }

  resetMatch() {
    this.phase = 'lobby';       // lobby | playing | over
    this.albumOpen = false;
    this.phaseTime = 0;
    this.enemies = [];
    this.events = [];
    this.hp = MAX_HP;
    this.wave = 0;
    this.toSpawn = 0; this.spawnTimer = 0; this.breakLeft = 0; this.droneTimer = 8;
    this.lt = -COUNT_IN; this.schedIdx = 0; this.result = null; this.blown = false; // 末班車：關卡時間（秒）、排程指標、clear | fail
    for (const s of SIDES) Object.assign(this.players[s], { ammo: MAG_SIZE, reloading: false, score: 0, shots: 0, hits: 0, kills: 0, combo: 0, cd: 0, onBeat: 0, weak: 0 });
  }
  // opt.level：末班車 3D 第幾關；opt.cells：帶進第三關的剩電（只有「下一關」會帶）
  start(mode = 'endless', opt = {}) {
    // 從大廳正式開第一關：先播開場（不計入關卡時間），播完或略過才真的出發。練習、重試、快線、無限守線都不播
    if (mode === 'rail' && opt.intro && Number(opt.level ?? 1) === 1 && !this.practice && this.opts.story !== false) {
      this.resetMatch();
      return this.beginStory(`00-depart-${this.humans > 1 ? 'duo' : 'solo'}`, 10, 'intro', { mode, opt: { ...opt, intro: false } });
    }
    this.resetMatch();
    this.story = null; this.run++; this.albumOpen = false;
    this.crew = this.humans > 1 ? 'duo' : 'solo';             // 用出發當下的人數選片，之後有人斷線也不換
    const bossRetry = mode === 'railboss', express = mode === 'express';
    if (bossRetry || express) mode = 'rail';
    this.mode = ['train', 'range', 'rail'].includes(mode) ? mode : 'endless';
    this.phase = 'playing';
    this.emit({ k: 'start', mode: this.mode });
    if (this.mode === 'endless') this.nextWave();
    if (this.mode === 'rail') {
      // 夜班快線：伺服器抽這一班的種子 → 三區 + 首領（opt.seed / opt.fixed 供驗證重現）
      const fixed = opt.fixed ?? this.opts.expressFixed;
      const plan = express ? expressPlan(opt.seed != null ? Number(opt.seed) >>> 0 : this.opts.expressSeed != null ? this.opts.expressSeed : Math.floor(this.rand() * 0xffffffff) >>> 0, fixed) : null;
      // 成長模式：出發當下鎖定支援槽裡的卡與等級（全隊共用）
      if (plan && opt.grow && this.album) { const sv = this.album.save; plan.grow = sv.slots.filter(Boolean).map((card) => ({ card, lv: sv.cards[card] })); }
      const test = !!plan && ((opt.seed != null && !opt.trusted) || !!fixed || this.opts.expressSeed != null);   // 指定種子 / 固定路線：不發可重複的獎勵
      this.growPlan = null;
      const L = levelOf(plan ? expressLevelId(plan) : opt.level ?? 1);
      railStart(this, { level: L.id, cells: opt.cells, plan, test, ...(bossRetry ? { from: L.retryAt } : {}) });
      for (const s of SIDES) this.players[s].ammo = magOf(this, this.players[s]);   // 彈匣擴充：五關主線與成長快線才算
      this.emit({ k: 'level', level: L.id });
    }
    if (this.mode === 'range') { this.lt = 0; this.rangeSlots = RANGE_SLOTS.map(() => ({ enemy: null, wait: 0 })); }
  }
  // ---------- 劇情過場 ----------
  // 影片只在主畫面播；伺服器管「哪一支、從什麼時候開始、誰按了略過」。播放期間不收射擊與體感動作
  beginStory(key, dur, ev, then = null) {
    this.story = { id: ++this.storySeq, key, dur, t0: this.time, ev, skip: {}, then };
    for (const s of SIDES) { const p = this.players[s]; p.hold = false; p.reloading = false; }
    this.emit({ k: 'story', key, ev });
  }
  endStory(reason = 'end') {
    const st = this.story; if (!st) return false;
    this.story = null;
    if (this.phase === 'over') this.phaseTime = 0;            // 結算畫面這時才出現：重新起算防誤觸
    if (st.then) this.start(st.then.mode, st.then.opt);
    this.emit({ k: 'storyend', key: st.key, reason });        // 開局會清事件，所以放在最後發
    return true;
  }
  // 略過：單人一按；雙人要目前連線的兩人都同意
  draftReroll(side) { return this.mode === 'rail' && this.phase === 'playing' && !this.story ? expressReroll(this, side) : false; }
  // ---------- 我的車票 ----------
  // 開著的時候不收選關的射擊：每一槍轉成 ashot 事件，由主畫面對到頁面上的按鈕
  albumOp(m, side) {
    if (!this.album || !m || typeof m !== 'object') return { ok: false, why: 'off' };
    const idle = this.phase !== 'playing' && !this.story, lobby = this.phase === 'lobby' && !this.story;
    switch (m.op) {
      case 'open': {                                                            // 整備車庫只在首頁開：過場、戰鬥、結算都不行
        if (!lobby) return { ok: false, why: 'busy' };
        if (!this.albumOpen) { this.bayOp = side && this.players[side]?.connected ? side : SIDES.find((s) => this.players[s].connected) || 'A'; this.bayAsk = null; }
        this.albumOpen = true; this.emit({ k: 'anav', cmd: typeof m.tab === 'string' ? `tab:${m.tab.slice(0, 12)}` : 'open' }); return { ok: true };
      }
      case 'close': this.albumOpen = false; this.bayAsk = null; return { ok: true };
      case 'read': return this.album.op(m);                                     // 已讀標記：不花東西
      case 'nav': if (this.albumOpen && typeof m.cmd === 'string') this.emit({ k: 'anav', cmd: m.cmd.slice(0, 24), side }); return { ok: true };
      case 'take':                                                              // 另一位請求接手；操作的人同意（give）才換
        if (!this.albumOpen || !side || side === this.bayOp || !this.players[side].connected) return { ok: false, why: 'turn' };
        this.bayAsk = side; return { ok: true };
      case 'give':
        if (!this.albumOpen || !this.bayAsk || (side && side !== this.bayOp)) return { ok: false, why: 'turn' };
        this.bayOp = this.bayAsk; this.bayAsk = null; this.emit({ k: 'anav', cmd: 'cancel' }); return { ok: true };
      case 'keep': if (side && side !== this.bayOp) return { ok: false, why: 'turn' }; this.bayAsk = null; return { ok: true };
      case 'growRoll':                                                          // 抽一班成長快線：先給玩家看三區與首領，可以免費換卡再出發
        if (!idle || !this.expressOpen) return { ok: false, why: 'locked' };
        this.growPlan = expressPlan(Math.floor(this.rand() * 0xffffffff) >>> 0);
        return { ok: true, res: this.growPlan };
      case 'growGo':
        if (!idle || !this.expressOpen || !this.growPlan) return { ok: false, why: 'locked' };
        this.start('express', { seed: this.growPlan.seed, trusted: true, grow: true });
        return { ok: true };
    }
    // 以下都會動到東西（升級、換裝、抽卡、兌換、裝卡、釘選）：只在首頁的車庫裡、由目前操作的人送
    if (!lobby || !this.albumOpen) return { ok: false, why: 'busy' };
    if (side && side !== this.bayOp) return { ok: false, why: 'turn' };
    if (m.op === 'mod') return this.upgrade(this.bayOp, m.key, m);
    if (m.op === 'outfit' && side) m = { ...m, side };                           // 手機只能換自己那一側
    return this.album.op(m);
  }
  draftPick(side, i) { return this.mode === 'rail' && this.phase === 'playing' && !this.story ? expressPick(this, side, i) : false; }
  skipStory(side) {
    const st = this.story, p = this.players[side];
    if (!st || !p || !p.connected || st.skip[side]) return false;
    st.skip[side] = true; this.emit({ k: 'storyskip', side });
    if (SIDES.filter((s) => this.players[s].connected).every((s) => st.skip[s])) this.endStory('skip');
    return true;
  }
  // 首領被擊破：正式闖關才接尾聲影片（已含首領退場）。後端原本的四秒進站照跑，結算等影片結束才露出
  bossStory() {
    const R = this.rail;
    if (!R || this.practice || this.blown || R.retry || R.L.express || this.opts.story === false) return;
    const cells = Math.max(0, Math.min(3, Math.round(R.skiff ? R.skiff.cells : 0)));
    const pick = { 1: ['01-skiff', 8], 2: [`02-charge-${cells}`, 8], 3: ['03-passengers', 9], 4: ['04-echo', 8], 5: [`05-home-${this.crew}`, 16] }[R.level];
    if (pick) this.beginStory(pick[0], pick[1], 'end');
  }
  // 夜班快線：這個房間完整破過五關，或顯示端帶著先前存下的解鎖紀錄
  get expressOpen() { return this.cleared >= LEVEL_COUNT || !!this.unlocked; }
  get isTrain() { return this.mode === 'train' || this.mode === 'range'; } // 使用 2D 末班車的投影與弱點判定
  get isLevel() { return this.mode === 'train' || this.mode === 'rail'; }   // 有終點的關卡（通關 / 失敗 / 練習）
  slide(side, msg) { return railSlide(this, side, msg); }
  // 雙管連射的按下 / 放開；seen = 這位玩家的任何訊息（心跳），太久沒有就停火
  hold(side, on) { return railHold(this, side, on); }
  act(side, msg) { return this.mode === 'rail' && !this.story ? railAct(this, side, msg) : false; }   // 跳 / 蹲（只有末班車 3D）
  seen(side) { const p = this.players[side]; if (p) p.seenAt = this.time; }
  // 機甲改造：零件夠就升一級（只能在大廳 / 結算）
  // 只從整備車庫的確認框進來（albumOp 的 mod）。tx = 這一次確認的編號：連點、重送只扣一次；lv = 玩家看到的目前等級
  upgrade(side, key, m = {}) {
    const p = this.players[side];
    if (!p || !p.connected || this.phase !== 'lobby' || !MODS[key]) return { ok: false, why: 'busy' };
    const tx = typeof m.tx === 'string' ? m.tx.slice(0, 40) : null;
    if (!tx) return { ok: false, why: 'tx' };
    const old = this.bayTx.find((t) => t.tx === tx);
    if (old) return { ok: true, res: old.res, replay: true };
    const lv = p.mods[key], cost = modCost(lv), deny = (why) => { this.emit({ k: 'deny', side, mod: key }); return { ok: false, why }; };
    if (lv >= MODS[key].max) return deny('max');
    if (m.lv != null && Number(m.lv) !== lv) return deny('rev');
    if (p.parts < cost) return deny('parts');
    if (key === 'quick') {                                                      // 升了也不會變快就不賣：沒有抬槍資料、或校正角度太高
      if (p.elev == null) return deny('nolift');
      if (liftAt(p.elev, lv + 1) >= liftAt(p.elev, lv)) return deny('noeffect');
    }
    p.parts -= cost; p.mods[key]++;
    const res = { op: 'mod', side, key, lv: p.mods[key], parts: p.parts };
    this.bayTx.push({ tx, res }); if (this.bayTx.length > 12) this.bayTx.shift();
    this.emit({ k: 'mod', side, mod: key, lv: p.mods[key] });
    return { ok: true, res };
  }
  // 手機校正時的仰角（度）：快速換彈用它算抬槍門檻，車庫用它顯示實際角度
  setElev(side, deg) { const p = this.players[side], v = Number(deg); if (p && Number.isFinite(v)) p.elev = Math.round(Math.max(-60, Math.min(80, v)) * 10) / 10; }
  proj(e) { return this.isTrain ? projectTrain(e) : project(e); }

  // 大廳 / 結算畫面的靶子：射它就開始。大廳有兩個（選模式），結算一個（同模式再來）
  get buttons() {
    if (this.phase === 'playing' || this.story || this.albumOpen) return [];
    const un = this.album ? this.album.save.unread.length : 0;
    const rail = this.mode === 'rail' || (this.phase === 'lobby' && this.use3d);
    // 結算只留「下一步」的靶：強化、換裝、抽卡、翻票都回首頁的整備車庫做
    if (this.phase === 'over') {
      const locked = this.phaseTime < OVER_LOCK;
      // 每個結算畫面都有「回主選單」：換關卡、換模式，不必重整頁面
      const menu = { x: this.mode === 'rail' ? 1250 : 1180, y: this.mode === 'rail' ? 560 : 620, r: 58, label: '回主選單', sub: '換關卡 / 模式', lobby: true, locked };
      const over = () => {
      if (this.mode === 'rail') {
          if (this.rail.L.express) return [{ x: FIELD.w / 2, y: 560, r: 75, label: this.rail.grow ? '再跑一班・成長' : '再跑一班', sub: '重新抽三區與首領', mode: 'express', grow: !!this.rail.grow, locked }];
          const L = this.rail.L, level = L.id, cells = this.rail.opt.cells;       // 重試沿用這一局進場時的剩電，不被練習成績覆寫
          if (this.result !== 'clear') return [ // 沒過關：整關重來，或直接再戰首領（成績算練習）
            { x: 660, y: 560, r: 75, label: '射靶重試', sub: `從頭再跑${L.name}`, mode: 'rail', level, cells, locked },
            { x: 940, y: 560, r: 75, label: `再戰${L.bossName}`, sub: `${L.retryAt} 秒開始 · 練習`, mode: 'railboss', level, locked }];
          const again = { x: level < LEVEL_COUNT ? 660 : FIELD.w / 2, y: 560, r: 75, label: '再搭一班', sub: `重跑${L.name}`, mode: 'rail', level, cells, locked };
          if (level >= LEVEL_COUNT) return [again];
          const N = levelOf(level + 1), carry = this.campaign && this.campaign.level === level ? this.campaign.cells : undefined; // 只有正式通關的那一局會把剩電帶過去
          return [again, { x: 940, y: 560, r: 75, label: '下一關', sub: `${N.name}${level === 2 && carry != null ? ` · 帶 ${carry} 格電` : ''}`, mode: 'rail', level: level + 1, cells: level === 2 ? carry : undefined, next: true, locked }];
        }
        return [{ x: FIELD.w / 2, y: this.mode === 'rail' ? 560 : 620, r: this.mode === 'rail' ? 75 : 90, label: this.isLevel ? (this.result === 'clear' ? '再搭一班' : '射靶重試') : '再來一局', mode: this.mode, locked }];
          };
      return [...over(), menu];
    }
    if (this.use3d) return [ // 3D：直接射靶選關
      // 一排七個：無限守線、五關、夜班快線（解鎖後才出現）。兩側的 QR 與說明面板在這一排上面
      { x: 131, y: 545, r: 64, label: '無限守線', sub: '撐越久越好', mode: 'endless', locked: false },
      ...Array.from({ length: LEVEL_COUNT }, (_, i) => i + 1).map((n) => { const L = levelOf(n); return { x: 131 + n * 223, y: 545, r: 64, label: `${n} ${L.name}`, sub: `${this.practice ? '練習 · ' : ''}首領 ${L.bossName}`, mode: 'rail', level: n, done: this.cleared >= n, locked: false }; }),
      ...(this.expressOpen && !this.practice ? [{ x: 1469, y: 545, r: 64, label: '夜班快線', sub: '隨機三區 · 兩次改裝', mode: 'express', express: true, locked: false }] : []),
      // 下排只有一個大靶：整備車庫（免費進入、不耗彈）
      ...(this.album ? [{ x: FIELD.w / 2, y: 790, r: 56, label: '整備車庫', sub: un ? `強化 · 換裝 · 支援 · 新車票 ×${un}` : '強化 · 換裝 · 抽卡與支援 · 乘客簿', album: true, bay: true, dot: un > 0, locked: false }] : []),
    ];
    return [
      { x: 660, y: rail ? 480 : 560, r: rail ? 78 : 85, label: '無限守線', sub: '原版：撐越久越好', mode: 'endless', locked: false },
      { x: 940, y: rail ? 480 : 560, r: rail ? 78 : 85, label: '末班車', sub: this.use3d ? (this.practice ? '誰把夜市裝上車了？· 練習' : '第一關 150 秒 · 首領吞街者') : (this.practice ? '雨棚夜市 60 秒 · 練習' : '第一關 雨棚夜市 60 秒'), mode: this.use3d ? 'rail' : 'train', locked: false },
    ];
  }

  // ---------- 輸入 ----------
  setAim(side, x, y) {
    const p = this.players[side];
    if (!p || !Number.isFinite(x) || !Number.isFinite(y)) return;
    p.x = clamp(x, -1, 1); p.y = clamp(y, -1, 1);
  }
  aimPx(side) { const p = this.players[side]; return { x: FIELD.w / 2 * (1 + p.x), y: FIELD.h / 2 * (1 + p.y) }; }

  // 換彈：stage 'up' = 槍口朝上（彈夾退出，這時不能開槍）；'done' = 槍口回到前方（裝填完成）
  reload(side, stage = 'done') {
    const p = this.players[side];
    if (!p || !p.connected) return false;
    if (stage === 'up') { p.reloading = true; p.hold = false; return true; } // 抬槍：連射也停
    if (stage === 'cancel') { p.reloading = false; return true; }
    const gesture = p.reloading;                                                // 先抬槍（up）再放回 = 手勢；直接 done = 手動補彈
    p.reloading = false;
    if (stage === 'up') p.hold = false;
    const full = magOf(this, p);
    if (p.ammo >= full) return false;
    p.ammo = full;
    if (this.mode === 'rail') railReload(this, side, gesture);                  // 節拍裝填：只認手勢換彈
    this.emit({ k: 'reload', side });
    return true;
  }

  // 射擊。回傳 { ok, empty?, hit?, head?, kill?, beat? }
  //   lag = 這一下點按從手指到伺服器花掉的時間（秒，網路延遲 + 裝置校準），只用來判斷合拍，與瞄準取樣補償無關
  fire(side, x, y, lag = 0) {
    const p = this.players[side];
    if (!p || !p.connected) return { ok: false };
    if (x != null && y != null) this.setAim(side, Number(x), Number(y));
    if (this.story) return { ok: false };                     // 過場中：不收射擊
    // 末班車 3D：拾取、各武器的彈量與射速都在 gun-rail 處理（先看拾取，再扣彈或判空槍）
    if (this.mode === 'rail' && this.phase === 'playing') return railTrigger(this, side, p, lag);
    // 大廳 / 結算畫面：準星在靶上就一定算數，不看彈量也不看換彈狀態
    // （陣亡時常常剛好打空或正抬著槍，以前會卡在結算畫面按不動）。沒對到靶的空射照舊扣彈，可以練換彈
    if (this.phase !== 'playing') {
      if (p.cd > 0) return { ok: false };
      const a = this.aimPx(side);
      if (this.albumOpen) { p.cd = FIRE_CD; this.emit({ k: 'ashot', side, x: a.x, y: a.y }); return { ok: true, hit: false }; }   // 我的車票：這一槍交給頁面
      const btn = this.buttons.find((b) => !b.locked && Math.hypot(a.x - b.x, a.y - b.y) <= b.r + 10);
      if (!btn && p.reloading) return { ok: false };
      p.cd = FIRE_CD;
      if (!btn) {
        if (p.ammo <= 0) { this.emit({ k: 'empty', side, x: a.x, y: a.y }); return { ok: false, empty: true }; }
        p.ammo--; this.emit({ k: 'shot', side, x: a.x, y: a.y });
        return { ok: true, hit: false };
      }
      p.reloading = false; p.ammo = MAG_SIZE;
      this.emit({ k: 'shot', side, x: a.x, y: a.y });
      if (btn.lobby) { this.resetMatch(); return { ok: true, hit: true }; }
      if (btn.album) { this.albumOp({ op: 'open' }, side); return { ok: true, hit: true }; }
      this.start(btn.mode, { level: btn.level, cells: btn.cells, grow: btn.grow, intro: this.phase === 'lobby' }); return { ok: true, hit: true };
    }
    if (p.cd > 0 || p.reloading) return { ok: false };
    p.cd = FIRE_CD;
    const a = this.aimPx(side);
    if (p.ammo <= 0) { this.emit({ k: 'empty', side, x: a.x, y: a.y }); return { ok: false, empty: true }; }
    p.ammo--;
    this.emit({ k: 'shot', side, x: a.x, y: a.y });

    const train = this.isTrain;
    if (train && this.lt < 0) return { ok: true, hit: false }; // 預備拍：可以試槍，不計分
    p.shots++;
    // 合拍：點按時間（扣掉延遲）離最近一拍夠近。脫拍一樣有傷害，只是沒有加成
    const lagSec = clamp(Number(lag) || 0, -0.15, 0.4);
    const beat = train && beatError(this.lt - lagSec) <= ON_BEAT_WINDOW;
    const types = train ? TRAIN_TYPES : ENEMY_TYPES;
    // 由近到遠找第一個被打中的敵人
    const order = [...this.enemies].sort((u, v) => this.depth(v) - this.depth(u));
    for (const e of order) {
      if (e.gone) continue;
      const part = train ? hitTestTrain(e, a.x, a.y) : hitTest(e, a.x, a.y);
      if (!part) continue;
      const head = part === 'head';
      e.hp -= head ? 2 : 1; e.flash = 0.12;
      p.hits++; p.combo++;
      if (head) p.weak++;
      if (beat) p.onBeat++;
      if (e.hp <= 0) {
        const mult = 1 + Math.min(p.combo, 20) * 0.05;
        const pts = Math.round(types[e.type].pts * (head ? 1.5 : 1) * mult / 10) * 10 + (beat ? ON_BEAT_BONUS : 0);
        p.score += pts; p.kills++;
        this.enemies.splice(this.enemies.indexOf(e), 1);
        const pr = this.proj(e);
        // x,y = 機身中心（碎片從這裡散開）；sx,sy = 實際射擊點（命中火花在這裡）
        this.emit({ k: 'kill', side, x: pr.x, y: e.type === 'drone' ? pr.y : pr.y - pr.h * 0.5, h: pr.h, sx: a.x, sy: a.y, head, pts, etype: e.type, beat });
        return { ok: true, hit: true, head, kill: true, beat };
      }
      if (beat) p.score += ON_BEAT_BONUS; // 合拍只給打中目標的那一發，空點不會刷分
      this.emit({ k: 'hit', side, x: a.x, y: a.y, head, beat });
      return { ok: true, hit: true, head, kill: false, beat };
    }
    p.combo = 0;
    return { ok: true, hit: false };
  }
  depth(e) { return e.type === 'drone' ? 0.3 : e.t; }

  // ---------- 波次 ----------
  nextWave() {
    this.wave++;
    this.toSpawn = 4 + this.wave * 2 + (this.humans > 1 ? this.wave : 0);
    this.spawnTimer = 1.2;
    this.breakLeft = 0;
    this.emit({ k: 'wave', wave: this.wave });
  }
  spawn(type, extra = {}) {
    const rnd = this.rand;
    const e = { id: ++this.enemySeq, type, hp: ENEMY_TYPES[type].hp, maxHp: ENEMY_TYPES[type].hp, t: 0, lane: 0, phase: rnd() * 6.28, atk: 0, flash: 0, ...extra };
    if (type === 'drone') {
      e.dir = rnd() < 0.5 ? 1 : -1;
      e.px = e.dir > 0 ? -80 : FIELD.w + 80;
      e.py = 110 + rnd() * 170;
    } else if (extra.lane == null) {
      // 避免跟最近才出來的敵人疊在一起
      let lane = 0;
      for (let i = 0; i < 6; i++) {
        lane = rnd() * 1.8 - 0.9;
        if (!this.enemies.some((o) => o.type !== 'drone' && o.t < 0.25 && Math.abs(o.lane - lane) < 0.3)) break;
      }
      e.lane = lane;
    }
    this.enemies.push(e);
    return e;
  }
  pickType() {
    const r = this.rand(), w = this.wave;
    if (w >= 3 && r < Math.min(0.1 + w * 0.02, 0.25)) return 'tank';
    if (w >= 2 && r < 0.2 + Math.min(w * 0.04, 0.3)) return 'runner';
    return 'grunt';
  }

  // ---------- 主迴圈 ----------
  update(dt) {
    this.time += dt; this.phaseTime += dt;
    for (const s of SIDES) { const p = this.players[s]; if (p.cd > 0) p.cd -= dt; }
    while (this.events.length && this.time - this.events[0].at > 0.7) this.events.shift();
    if (this.story && this.time - this.story.t0 >= this.story.dur) this.endStory('end');
    if (this.phase !== 'playing') return;
    if (this.humans === 0) { // 沒人了：暫停，20 秒後回大廳
      this.idle = (this.idle || 0) + dt;
      if (this.idle > 20) this.resetMatch();
      return;
    }
    this.idle = 0;
    if (this.mode === 'rail') return railUpdate(this, dt);
    if (this.isTrain) return this.updateTrain(dt);

    const speedMul = 1 + Math.min(this.wave - 1, 12) * 0.07;
    // 出怪
    if (this.toSpawn > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawn(this.pickType());
        this.toSpawn--;
        const base = Math.max(0.6, 2.3 - this.wave * 0.14) / (this.humans > 1 ? 1.35 : 1);
        this.spawnTimer = base * (0.7 + this.rand() * 0.6);
      }
    } else if (!this.enemies.some((e) => e.type !== 'drone')) {
      if (this.breakLeft <= 0) this.breakLeft = 3;
      else { this.breakLeft -= dt; if (this.breakLeft <= 0) this.nextWave(); }
    }
    // 偵查機：橫越天空的加分目標
    this.droneTimer -= dt;
    if (this.droneTimer <= 0) { this.spawn('drone'); this.droneTimer = 9 + this.rand() * 8; }

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.flash > 0) e.flash -= dt;
      if (e.type === 'drone') {
        e.px += e.dir * ENEMY_TYPES.drone.speed * dt; e.phase += dt * 4;
        if (e.px < -120 || e.px > FIELD.w + 120) this.enemies.splice(i, 1);
        continue;
      }
      e.phase += dt * (e.type === 'runner' ? 3.2 : 6);
      if (e.t < 1) {
        e.t = Math.min(1, e.t + ENEMY_TYPES[e.type].speed * speedMul * dt);
        if (e.t >= 1) e.atk = 0.9; // 走到面前：先舉手，0.9 秒後打下來
      } else {
        e.atk -= dt;
        if (e.atk <= 0) { e.atk = 2.5; this.hurt(e); if (this.phase !== 'playing') return; }
      }
    }
  }
  // ---------- 末班車：固定排程的節拍關卡 ----------
  // 靜止靶場：三種地面兵各放遠、中、近一台，全部 4 格血（紅燈扣 2、身體扣 1 看得出差別），不會攻擊，打掉 1 秒後補回
  updateRange(dt) {
    RANGE_SLOTS.forEach(([type, t, x], i) => {
      const slot = this.rangeSlots[i];
      if (slot.enemy && this.enemies.includes(slot.enemy)) { if (slot.enemy.flash > 0) slot.enemy.flash -= dt; return; }
      slot.enemy = null; slot.wait -= dt;
      if (slot.wait > 0) return;
      const k = t * t * 0.55 + t * 0.45;
      slot.enemy = { id: ++this.enemySeq, type, hp: 4, maxHp: 4, lane: (x - FIELD.w / 2) / (150 + 470 * k), stop: t, sb: 0, cb: Infinity, ab: Infinity, t, phase: 0, flash: 0, gone: false, leave: 0 };
      this.enemies.push(slot.enemy); slot.wait = 1;
    });
  }
  updateTrain(dt) {
    if (this.mode === 'range') return this.updateRange(dt);
    this.lt += dt;
    const beat = this.lt / BEAT;
    // 依排程出場
    while (this.schedIdx < LEVEL_1.length && LEVEL_1[this.schedIdx].spawn <= beat) {
      const s = LEVEL_1[this.schedIdx++];
      if (s.duo && this.humans < 2) continue;
      const T = TRAIN_TYPES[s.type];
      const e = { id: ++this.enemySeq, type: s.type, hp: T.hp, maxHp: T.hp, lane: s.lane, stop: s.stop, sb: s.spawn, cb: s.cue, ab: s.cue + T.atkDelay, t: 0, phase: 0, flash: 0, gone: false, leave: 0 };
      if (s.type === 'drone') { e.dir = s.lane < 0 ? 1 : -1; e.px = e.dir > 0 ? -140 : FIELD.w + 140; e.py = 150 + (e.id % 3) * 45; }
      this.enemies.push(e);
    }
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.flash > 0) e.flash -= dt;
      e.phase += dt * 4;
      if (e.type === 'drone') { // 空中機只是加分目標，飛過去就沒了，不影響過關
        e.px += e.dir * 300 * dt;
        if (e.px < -160 || e.px > FIELD.w + 160) this.enemies.splice(i, 1);
        continue;
      }
      if (e.gone) { // 攻擊完從車旁掠過
        e.leave += dt; e.t += dt * 1.5;
        if (e.leave > 0.45) this.enemies.splice(i, 1);
        continue;
      }
      // 滑進來：提示拍的前一拍就停好，紅燈不再移動
      const u = clamp((beat - e.sb) / Math.max(1, e.cb - e.sb - 1), 0, 1);
      e.t = e.stop * (1 - (1 - u) ** 3);
      if (beat >= e.ab) { e.gone = true; this.hurt(e); if (this.phase !== 'playing') return; }
    }
    if (this.lt >= LEVEL_SEC) { // 撐到進站：通關
      this.phase = 'over'; this.phaseTime = 0; this.result = 'clear';
      this.enemies = [];
      if (!this.blown) this.bestTrain = Math.max(this.bestTrain, this.totalScore);
      this.emit({ k: 'clear' });
    }
  }

  hurt(e) {
    const pr = this.proj(e);
    this.takeHit({ x: pr.x, y: pr.y - pr.h * 0.5 });
  }
  // 全隊共用血量扣一格；ev 是附在 hurt 事件上的資料
  takeHit(ev) {
    const before = this.hp;
    this.hp = Math.max(0, this.hp - 1);
    if (this.mode === 'rail') railHurt(this, before);                          // 支援卡：危急信號、無傷印章
    for (const s of SIDES) this.players[s].combo = 0;
    this.emit({ k: 'hurt', ...ev });
    if (this.hp <= 0 && this.isLevel && this.practice) { this.blown = true; return; }
    if (this.hp <= 0) {
      this.phase = 'over'; this.phaseTime = 0;
      if (this.mode !== 'endless') { this.result = 'fail'; this.bestTrain = Math.max(this.bestTrain, this.totalScore); }
      else this.best = Math.max(this.best, this.totalScore);
      if (this.mode === 'rail') railDown(this);
      this.emit({ k: 'over' });
    }
  }
  get totalScore() { return this.players.A.score + this.players.B.score; }

  emit(ev) { this.events.push({ id: ++this.eventSeq, at: this.time, ...ev }); }

  snapshot() {
    const players = {};
    for (const s of SIDES) {
      const p = this.players[s];
      players[s] = { connected: p.connected, name: p.name, kb: p.kb, parts: p.parts, mods: p.mods, mag: magOf(this, p), quick: quickOf(this, p), elev: p.elev, x: r3(p.x), y: r3(p.y), ammo: p.ammo, reloading: p.reloading, score: p.score, shots: p.shots, hits: p.hits, kills: p.kills, combo: p.combo, onBeat: p.onBeat, weak: p.weak };
    }
    const train = this.isTrain && this.phase !== 'lobby';
    const beat = this.lt / BEAT;
    const rail = this.mode === 'rail' && this.phase !== 'lobby' ? railSnapshot(this) : null;
    if (rail) for (const s of SIDES) Object.assign(players[s], rail.players[s]);
    const snap = {
      game: 'gun', mode: this.phase === 'lobby' ? null : this.mode, phase: this.phase, phaseTime: r1(this.phaseTime),
      lt: r3(this.lt), levelSec: this.mode === 'rail' ? levelOf(this.level).levelSec : LEVEL_SEC, level: this.mode === 'rail' ? this.level : null, cleared: this.cleared, result: this.result, practice: this.practice, blown: this.blown, paused: this.phase === 'playing' && this.humans === 0,
      wave: this.wave, breakLeft: r1(Math.max(0, this.breakLeft)), left: this.toSpawn + this.enemies.filter((e) => e.type !== 'drone').length,
      hp: this.hp, maxHp: rail ? rail.maxHp : MAX_HP, mag: MAG_SIZE, score: this.totalScore, best: this.mode === 'endless' ? this.best : this.mode === 'rail' && this.level >= 100 ? (this.rail?.grow ? this.album?.save.bestGrow || 0 : this.bestExpress || 0) : this.mode === 'rail' && this.level > 1 ? this.bestLv[this.level] || 0 : this.bestTrain,
      players, buttons: this.buttons, run: this.run, crew: this.crew, expressOpen: this.expressOpen, bestExpress: this.bestExpress || 0,
      album: this.album && { open: this.albumOpen, op: this.bayOp, ask: this.bayAsk, rev: this.album.save.rev, n: this.album.save.tickets.length, fresh: this.album.fresh, grow: this.growPlan },
      story: this.story && { id: this.story.id, key: this.story.key, dur: this.story.dur, at: r3(this.time - this.story.t0), ev: this.story.ev, skip: { A: !!this.story.skip.A, B: !!this.story.skip.B } },
      enemies: rail ? rail.enemies : train ? this.enemies.map((e) => {
        const p = projectTrain(e), w = weakPoint(e.type, p), warn = e.type !== 'drone' && !e.gone && beat >= e.cb;
        return { id: e.id, type: e.type, x: r1(p.x), y: r1(p.y), h: r1(p.h), hp: e.hp, maxHp: e.maxHp, flash: e.flash > 0, ph: r1(e.phase), dir: e.dir,
          wx: w && r1(w.x), wy: w && r1(w.y), wrx: w && r1(w.rx), wry: w && r1(w.ry), cb: Number.isFinite(e.cb) ? e.cb : null, ab: Number.isFinite(e.ab) ? e.ab : null, gone: e.gone,
          near: warn, atk: warn ? r1((e.ab - beat) * BEAT * 0.9) : null };
      }) : this.enemies.map((e) => { const p = project(e); return { id: e.id, type: e.type, x: r1(p.x), y: r1(p.y), h: r1(p.h), hp: e.hp, maxHp: e.maxHp, near: e.t >= 1, atk: e.t >= 1 ? r1(e.atk) : null, flash: e.flash > 0, ph: r1(e.phase), dir: e.dir }; }),
      events: this.events.map(({ at, ...ev }) => ev),
    };
    if (rail) { snap.shots = rail.shots; snap.surge = rail.surge; snap.gain = rail.gain; }
    return snap;
  }
}
