// 測試共用：會玩的機器人（與 gun-express.test.mjs 裡的同一份邏輯），給乘客簿測試跑完整關卡用
import assert from 'node:assert/strict';
import { GunGame } from '../server/gun.js';
import { BEAT, FIELD, RAIL_TYPES, worldToScreen, weakWorld, propTarget, shotAt, bastionOpen, DODGE_TOL } from '../public/gun/rail-shared.js';
import { ACTION, ECHO, PUNCH } from '../public/gun/rail-levels.js';
import { badgePos } from '../server/gun-rail-express.js';

export const DT = 1 / 120;
export const toAim = (x, y) => [x / (FIELD.w / 2) - 1, y / (FIELD.h / 2) - 1];
export const aimAtWorld = (p) => { const s = worldToScreen(p); return toAim(s.x, s.y); };
export let seq = 1e6;
export const newRun = (opt = {}, two = false, gopt = {}) => { const g = new GunGame({ seed: 1, story: false, ...gopt }); g.setConnected('A', true); if (two) g.setConnected('B', true); g.start('express', opt); return g; };
export const collect = (g, log) => { const ids = (log.ids ||= new Set()); for (const e of g.events) if (!ids.has(e.id)) { ids.add(e.id); log.push(e); } };
export const evs = (log, k) => log.filter((e) => e.k === k);
export const act = (g, side, k) => g.act(side, { k, seq: ++seq, t: seq * 16 });
export const ready = (g, side) => { const p = g.players[side]; p.cd = 0; if (p.ammo === 0) { g.reload(side, 'up'); g.reload(side, 'done'); } };
export const shoot = (g, side, w) => { ready(g, side); return g.fire(side, ...aimAtWorld(w)); };
export const panel = (g, pred) => g.rail.props.find((x) => x.state === 'idle' && pred(x));
export const hitPanel = (g, side, pred) => { const p = panel(g, pred); assert.ok(p, '牌在場上'); return shoot(g, side, propTarget(p, g.lt)); };

// 會玩的機器人。o.pick(i) → 'L' | 'R' | null（不選）；o.echo = 'solve'（預設）| 'none' | 'wrong1'（每組先射錯一次）
// o.hazard = false 不跳不蹲；o.core = false 不打核心；o.cut = false 不截斷；o.dodge = false 不閃
export function bot(g, side, o = {}) {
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
export function play(g, o = {}, until = Infinity, log = []) { let k = 0; while (g.phase === 'playing' && g.lt < until - 1e-9 && k++ < 120 * 260) { g.update(DT); collect(g, log); bot(g, 'A', o.A || o); if (g.players.B.connected) bot(g, 'B', o.B || o); if (o.tick) o.tick(g, log); } return log; }
