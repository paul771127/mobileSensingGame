// 《手機神槍手》：手機當槍的射擊遊戲（伺服器權威）
//   手機底部是槍口，指向螢幕瞄準；點手機螢幕射擊；槍口朝上再朝前 = 換彈夾。
//   敵人從遠處走近，走到面前就會攻擊（全隊共用血量）。一到兩人合作，無限波次拚分數。
// 座標：虛擬畫面 1600×900，瞄準 x、y 為 -1..1（0,0 = 螢幕正中間）。

export const FIELD = { w: 1600, h: 900 };
export const MAG_SIZE = 8;
export const MAX_HP = 5;
const SIDES = ['A', 'B'];
const FIRE_CD = 0.11;          // 兩發之間最短間隔（秒）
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
    for (const s of SIDES) this.players[s] = { connected: false, name: '', kb: false, bot: false, x: 0, y: 0, ammo: MAG_SIZE, reloading: false, score: 0, shots: 0, hits: 0, kills: 0, combo: 0, cd: 0 };
    this.best = 0;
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
    p.reloading = false;
  }
  setBot() { /* 射擊遊戲沒有電腦搭檔 */ }
  get humans() { return SIDES.filter((s) => this.players[s].connected).length; }

  resetMatch() {
    this.phase = 'lobby';       // lobby | playing | over
    this.phaseTime = 0;
    this.enemies = [];
    this.events = [];
    this.hp = MAX_HP;
    this.wave = 0;
    this.toSpawn = 0; this.spawnTimer = 0; this.breakLeft = 0; this.droneTimer = 8;
    for (const s of SIDES) Object.assign(this.players[s], { ammo: MAG_SIZE, reloading: false, score: 0, shots: 0, hits: 0, kills: 0, combo: 0, cd: 0 });
  }
  start() {
    this.resetMatch();
    this.phase = 'playing';
    this.emit({ k: 'start' });
    this.nextWave();
  }

  // 大廳 / 結算畫面中央的靶子：射它就開始
  get button() {
    if (this.phase === 'playing') return null;
    return { x: FIELD.w / 2, y: 600, r: 95, label: this.phase === 'over' ? '再來一局' : '射我開始', locked: this.phase === 'over' && this.phaseTime < OVER_LOCK };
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
    if (stage === 'up') { p.reloading = true; return true; }
    if (stage === 'cancel') { p.reloading = false; return true; }
    p.reloading = false;
    if (p.ammo === MAG_SIZE) return false;
    p.ammo = MAG_SIZE;
    this.emit({ k: 'reload', side });
    return true;
  }

  // 射擊。回傳 { ok, empty?, hit?, head?, kill? }
  fire(side, x, y) {
    const p = this.players[side];
    if (!p || !p.connected) return { ok: false };
    if (x != null && y != null) this.setAim(side, Number(x), Number(y));
    if (p.cd > 0 || p.reloading) return { ok: false };
    p.cd = FIRE_CD;
    const a = this.aimPx(side);
    if (p.ammo <= 0) { this.emit({ k: 'empty', side, x: a.x, y: a.y }); return { ok: false, empty: true }; }
    p.ammo--;
    this.emit({ k: 'shot', side, x: a.x, y: a.y });

    const btn = this.button;
    if (btn) {
      if (!btn.locked && Math.hypot(a.x - btn.x, a.y - btn.y) <= btn.r + 10) { this.start(); return { ok: true, hit: true }; }
      return { ok: true, hit: false };
    }
    p.shots++;
    // 由近到遠找第一個被打中的敵人
    const order = [...this.enemies].sort((u, v) => this.depth(v) - this.depth(u));
    for (const e of order) {
      const part = hitTest(e, a.x, a.y);
      if (!part) continue;
      const head = part === 'head';
      e.hp -= head ? 2 : 1; e.flash = 0.12;
      p.hits++; p.combo++;
      if (e.hp <= 0) {
        const mult = 1 + Math.min(p.combo, 20) * 0.05;
        const pts = Math.round(ENEMY_TYPES[e.type].pts * (head ? 1.5 : 1) * mult / 10) * 10;
        p.score += pts; p.kills++;
        this.enemies.splice(this.enemies.indexOf(e), 1);
        const pr = project(e);
        this.emit({ k: 'kill', side, x: pr.x, y: e.type === 'drone' ? pr.y : pr.y - pr.h * 0.5, h: pr.h, head, pts, etype: e.type });
        return { ok: true, hit: true, head, kill: true };
      }
      this.emit({ k: 'hit', side, x: a.x, y: a.y, head });
      return { ok: true, hit: true, head, kill: false };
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
    if (this.phase !== 'playing') return;
    if (this.humans === 0) { // 沒人了：暫停，20 秒後回大廳
      this.idle = (this.idle || 0) + dt;
      if (this.idle > 20) this.resetMatch();
      return;
    }
    this.idle = 0;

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
  hurt(e) {
    this.hp = Math.max(0, this.hp - 1);
    for (const s of SIDES) this.players[s].combo = 0;
    const pr = project(e);
    this.emit({ k: 'hurt', x: pr.x, y: pr.y - pr.h * 0.5 });
    if (this.hp <= 0) {
      this.phase = 'over'; this.phaseTime = 0;
      this.best = Math.max(this.best, this.totalScore);
      this.emit({ k: 'over' });
    }
  }
  get totalScore() { return this.players.A.score + this.players.B.score; }

  emit(ev) { this.events.push({ id: ++this.eventSeq, at: this.time, ...ev }); }

  snapshot() {
    const players = {};
    for (const s of SIDES) {
      const p = this.players[s];
      players[s] = { connected: p.connected, name: p.name, kb: p.kb, x: r3(p.x), y: r3(p.y), ammo: p.ammo, reloading: p.reloading, score: p.score, shots: p.shots, hits: p.hits, kills: p.kills, combo: p.combo };
    }
    return {
      game: 'gun', phase: this.phase, phaseTime: r1(this.phaseTime),
      wave: this.wave, breakLeft: r1(Math.max(0, this.breakLeft)), left: this.toSpawn + this.enemies.filter((e) => e.type !== 'drone').length,
      hp: this.hp, maxHp: MAX_HP, mag: MAG_SIZE, score: this.totalScore, best: this.best,
      players, button: this.button,
      enemies: this.enemies.map((e) => { const p = project(e); return { id: e.id, type: e.type, x: r1(p.x), y: r1(p.y), h: r1(p.h), hp: e.hp, maxHp: e.maxHp, near: e.t >= 1, atk: e.t >= 1 ? r1(e.atk) : null, flash: e.flash > 0, ph: r1(e.phase), dir: e.dir }; }),
      events: this.events.map(({ at, ...ev }) => ev),
    };
  }
}
