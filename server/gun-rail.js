// 《手機神槍手》末班車 3D（第三人稱）的伺服器邏輯：玩家橫移、敵人排程、鎖定 → 發射 → 飛行 → 結算的子彈、射線命中。
// 資料與空間定義在 public/gun/rail-shared.js（與顯示端共用）。這裡的函式都直接操作 GunGame 實例。
import {
  BEAT, LEVEL_SEC, ON_BEAT_WINDOW, ON_BEAT_BONUS, INTERCEPT_PTS, RAIL_TYPES, RAIL_LEVEL, CENTER_Y, SLIDE_MAX_SPEED,
  LOCK_FREEZE, DODGE_TOL, SHOT_RADIUS, SETTLE_GRACE, laneOf, enemyAt, weakWorld, muzzleWorld, hitEnemy, shotAt,
  worldToScreen, screenRay, raySphere, beatError,
} from '../public/gun/rail-shared.js';

const SIDES = ['A', 'B'];
const HEIGHT = { grunt: 2.1, runner: 1.8, tank: 2.5, drone: 0.7 };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const r1 = (v) => Math.round(v * 10) / 10;
const r3 = (v) => Math.round(v * 1000) / 1000;
const r3v = (a) => a.map(r3);

export function railInitPlayer(p) {
  Object.assign(p, { pos: 0, base: 0, range: 1.55, wx: 0, slideSeq: -1, slideT: -Infinity, slideAt: -Infinity, posHist: [], dodged: 0, intercepts: 0, hurtBy: 0 });
}
export function railStart(g) {
  g.rail = { idx: 0, shots: [], shotSeq: 0, turn: 0, taught: false };
  for (const s of SIDES) {
    const p = g.players[s], lane = laneOf(s, g.humans);
    Object.assign(p, { pos: 0, base: lane.base, range: lane.range, wx: lane.base, posHist: [], dodged: 0, intercepts: 0, hurtBy: 0 });
  }
}

// 手機送來的橫向位置：{ p: -1..1, seq, t }。限幅、限速，拒絕重播與過舊的資料
export function railSlide(g, side, msg) {
  const p = g.players[side];
  if (!p || !p.connected) return false;
  const v = Number(msg.p), seq = Number(msg.seq), t = Number(msg.t);
  if (!Number.isFinite(v)) return false;
  if (!p.kb) {
    if (!Number.isFinite(seq) || seq <= p.slideSeq) return false;             // 重播或亂序
    if (Number.isFinite(t) && t < p.slideT - 50) return false;                 // 手機時間倒退：過舊
    p.slideSeq = seq; if (Number.isFinite(t)) p.slideT = Math.max(p.slideT, t);
  }
  const dt = clamp(g.time - p.slideAt, 1 / 120, 0.1);
  const maxStep = SLIDE_MAX_SPEED * dt;
  if (msg.reset) p.pos = clamp(v, -1, 1);                                      // 校正：直接歸位
  else p.pos = clamp(clamp(v, p.pos - maxStep, p.pos + maxStep), -1, 1);
  p.slideAt = g.time;
  p.wx = p.base + p.pos * p.range;
  p.posHist.push({ at: g.time, pos: p.pos });
  while (p.posHist.length > 40) p.posHist.shift();
  return true;
}

function pickTarget(g) {
  const live = SIDES.filter((s) => g.players[s].connected);
  if (!live.length) return 'A';
  return live[g.rail.turn++ % live.length];
}

export function railUpdate(g, dt) {
  g.lt += dt;
  const beat = g.lt / BEAT, R = g.rail;
  // 站位：人數改變時平滑換位（單人居中 ±1.55；雙人各據一側 ±0.65）
  for (const s of SIDES) {
    const p = g.players[s], lane = laneOf(s, g.humans), k = Math.min(1, dt * 3);
    p.base += (lane.base - p.base) * k; p.range += (lane.range - p.range) * k;
    p.wx = p.base + p.pos * p.range;
  }
  while (R.idx < RAIL_LEVEL.length && RAIL_LEVEL[R.idx].sb <= beat) {
    const plan = RAIL_LEVEL[R.idx++], T = RAIL_TYPES[plan.type];
    g.enemies.push({ id: ++g.enemySeq, ...plan, hp: T.hp, maxHp: T.hp, flash: 0, target: null, lockPt: null, fired: false, pos: plan.from, t: 0 });
  }
  for (let i = g.enemies.length - 1; i >= 0; i--) {
    const e = g.enemies[i];
    if (e.flash > 0) e.flash -= dt;
    const st = enemyAt(e, beat);
    e.pos = st.pos; e.t = -st.pos[2];
    if (e.as != null && beat >= e.as && !st.leaving) {
      if (!e.target) { e.target = pickTarget(g); g.emit({ k: 'lock', side: e.target, eid: e.id }); }
      // 抬槍結束就把鎖定點定住：之後玩家移開，子彈照樣飛向舊位置
      if (!e.lockPt && beat >= e.as + LOCK_FREEZE) e.lockPt = [g.players[e.target].wx, CENTER_Y, 0];
    }
    if (e.as != null && !e.fired && beat >= e.fb && e.lockPt) {
      e.fired = true;
      if (e.ab * BEAT <= LEVEL_SEC - 2) { // 最後兩秒不再有來彈
        const kind = RAIL_TYPES[e.type].shell ? 'shell' : 'plasma';
        const shot = { id: ++R.shotSeq, src: e.id, target: e.target, kind, fb: e.fb, ab: e.ab, from: muzzleWorld(e.type, e.pos), to: e.lockPt, teach: e.teach, done: false, result: null };
        R.shots.push(shot);
        g.emit({ k: 'efire', shot: shot.id, eid: e.id, side: e.target, kind });
      }
    }
    if (beat >= e.eb) g.enemies.splice(i, 1);
  }
  // 子彈：只在抵達時結算一次。移出彈道就沒事，沒有按一下就無敵的時間
  for (let i = R.shots.length - 1; i >= 0; i--) {
    const s = R.shots[i];
    if (!s.done && g.lt >= s.ab * BEAT + SETTLE_GRACE) {
      s.done = true;
      const p = g.players[s.target];
      const miss = !p.connected || Math.abs(p.wx - s.to[0]) > DODGE_TOL[s.kind];
      const sc = worldToScreen(s.to);
      if (miss) { s.result = 'pass'; if (p.connected) p.dodged++; g.emit({ k: 'pass', shot: s.id, side: s.target, dir: p.wx >= s.to[0] ? 1 : -1, x: r1(sc.x), y: r1(sc.y) }); }
      else if (s.teach && !R.taught) { s.result = 'graze'; g.emit({ k: 'graze', shot: s.id, side: s.target, x: r1(sc.x), y: r1(sc.y) }); } // 教學彈第一次沒躲掉不扣血
      else {
        s.result = 'hit'; p.hurtBy++;
        g.takeHit({ side: s.target, shot: s.id, x: r1(sc.x), y: r1(sc.y) });
        if (g.phase !== 'playing') return;
      }
      if (s.teach) R.taught = true;
    }
    if (beat > s.ab + 2) R.shots.splice(i, 1);
  }
  if (g.lt >= LEVEL_SEC) {
    g.phase = 'over'; g.phaseTime = 0; g.result = 'clear';
    g.enemies = []; R.shots = [];
    if (!g.blown) g.bestTrain = Math.max(g.bestTrain, g.totalScore);
    g.emit({ k: 'clear' });
  }
}

// 開槍：相機射線打最近的東西（來彈或敵人；不會被自己或搭檔擋住）
export function railFire(g, side, p, a, lag) {
  const beatNow = g.lt / BEAT, R = g.rail;
  p.shots++;
  const lagSec = clamp(Number(lag) || 0, -0.15, 0.4);
  const beat = beatError(g.lt - lagSec) <= ON_BEAT_WINDOW;
  const ray = screenRay(a.x, a.y);
  let best = null;
  for (const s of R.shots) {
    if (s.done || beatNow < s.fb) continue;
    const pos = shotAt(s, beatNow);
    const t = raySphere(ray, pos, SHOT_RADIUS[s.kind] + 10 / worldToScreen(pos).ppm);
    if (t != null && (!best || t < best.t)) best = { t, shot: s, pos };
  }
  for (const e of g.enemies) {
    const h = hitEnemy(ray, e.type, e.pos);
    if (h && (!best || h.t < best.t)) best = { t: h.t, enemy: e, part: h.part };
  }
  if (!best) { p.combo = 0; return { ok: true, hit: false }; }
  const hw = r3v([ray.o[0] + ray.d[0] * best.t, ray.o[1] + ray.d[1] * best.t, ray.o[2] + ray.d[2] * best.t]); // 子彈打到的點
  p.hits++; p.combo++;
  if (beat) p.onBeat++;
  if (best.shot) { // 攔截來彈（誰的都可以打）
    const s = best.shot, sc = worldToScreen(best.pos);
    s.done = true; s.result = 'intercept'; R.shots.splice(R.shots.indexOf(s), 1);
    if (s.teach) R.taught = true;
    const pts = INTERCEPT_PTS + (beat ? ON_BEAT_BONUS : 0);
    p.score += pts; p.intercepts++;
    g.emit({ k: 'intercept', side, shot: s.id, x: r1(sc.x), y: r1(sc.y), w: r3v(best.pos), pts, beat });
    return { ok: true, hit: true, kill: true, beat };
  }
  const e = best.enemy, head = best.part === 'head';
  e.hp -= head ? 2 : 1; e.flash = 0.12;
  if (head) p.weak++;
  if (e.hp <= 0) {
    const mult = 1 + Math.min(p.combo, 20) * 0.05;
    const pts = Math.round(RAIL_TYPES[e.type].pts * (head ? 1.5 : 1) * mult / 10) * 10 + (beat ? ON_BEAT_BONUS : 0);
    p.score += pts; p.kills++;
    g.enemies.splice(g.enemies.indexOf(e), 1); // 出膛前擊破就不會發射；已經飛出去的子彈照飛
    const c = [e.pos[0], e.pos[1] + (e.type === 'drone' ? 0 : HEIGHT[e.type] / 2), e.pos[2]], sc = worldToScreen(c);
    g.emit({ k: 'kill', side, eid: e.id, x: r1(sc.x), y: r1(sc.y), h: r1(HEIGHT[e.type] * sc.ppm), sx: a.x, sy: a.y, w: r3v(c), hw, head, pts, etype: e.type, beat });
    return { ok: true, hit: true, head, kill: true, beat };
  }
  if (beat) p.score += ON_BEAT_BONUS;
  g.emit({ k: 'hit', side, eid: e.id, x: a.x, y: a.y, hw, head, beat });
  return { ok: true, hit: true, head, kill: false, beat };
}

export function railSnapshot(g) {
  const beat = g.lt / BEAT, R = g.rail;
  const players = {};
  for (const s of SIDES) { const p = g.players[s]; players[s] = { pos: r3(p.pos), wx: r3(p.wx), base: r3(p.base), range: r3(p.range), dodged: p.dodged, intercepts: p.intercepts, hurtBy: p.hurtBy }; }
  return {
    players,
    enemies: g.enemies.map((e) => {
      const foot = worldToScreen(e.pos), w = weakWorld(e.type, e.pos), ws = worldToScreen(w), T = RAIL_TYPES[e.type];
      const hPx = HEIGHT[e.type] * foot.ppm, leaving = beat >= e.lb;
      return {
        id: e.id, type: e.type, hp: e.hp, maxHp: e.maxHp, flash: e.flash > 0, side: e.side, atk: e.atk,
        sb: e.sb, cb: e.cross ? null : e.cb, as: e.as, fb: e.fb, ab: e.ab, lb: e.lb, eb: e.eb, from: e.from, hold: e.hold, exit: e.exit, cross: e.cross,
        target: e.target, lockX: e.lockPt ? r3(e.lockPt[0]) : null, fired: e.fired,
        // HUD 用的畫面座標：腳底、身高、弱點
        x: r1(foot.x), y: r1(e.type === 'drone' ? foot.y + hPx / 2 : foot.y), h: r1(hPx),
        wx: r1(ws.x), wy: r1(ws.y), wrx: r1(T.wr * ws.ppm), wry: r1(T.wr * ws.ppm),
        db: e.as, gone: leaving, near: false, atk2: null,
      };
    }),
    shots: R.shots.map((s) => ({ id: s.id, kind: s.kind, target: s.target, fb: s.fb, ab: s.ab, from: r3v(s.from), to: r3v(s.to), done: s.done, result: s.result })),
  };
}
