// 測試用的電腦玩家：看得到模擬內部狀態，會走位、出手、看到預兆就閃身。
// 只供流程與平衡測試，不是遊戲內的電腦搭檔。
import { JOB, segmentBlocked, getNav } from '../public/ember/play/sim.js';

const wrap = (a) => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };

// 強化偏好：先攻擊與體力
const PREFER = ['atk', 'hp', 'tech', 'crit', 'leech', 'race', 'cd', 'spd'];
const botPick = (p) => {
  if(p.pick.kind==='road'){
    const i=p.pick.opts.findIndex(o=>['battle','vault','hunt','shrine'].includes(o.key))
    return i<0?0:i
  }
  let best = 0; p.pick.opts.forEach((o, i) => { if (PREFER.indexOf(o.key) < PREFER.indexOf(p.pick.opts[best].key)) best = i; }); return best; };

// 熔池或地刺擋在去路上時改走切線繞過去，不要直直走進去又退出來。
const detours = new WeakMap();
function skirt(sim, id, inp) {
  const p = sim.players.get(id), len = Math.hypot(inp.mx || 0, inp.mz || 0);
  if (!p || len < 1e-6) return inp;
  const hx = inp.mx / len, hz = inp.mz / len;
  const foe = sim.enemies.reduce((m, e) => (e.def.prop ? m : Math.min(m, Math.hypot(e.x - p.x, e.z - p.z))), 1e9);
  for (const o of sim.devices || []) {
    if (o.type !== 'lava' && o.type !== 'spikes') continue;
    const cx = o.x - p.x, cz = o.z - p.z, d = Math.hypot(cx, cz), R = o.r + 0.6;
    const along = cx * hx + cz * hz, cross = cx * hz - cz * hx;
    if (along <= 0 || along > 3.5 || along > foe - 0.5 || Math.abs(cross) >= R) continue;
    // 目標在熔池正後方時，微小位移會讓左右切線每幀互換。短暫維持繞行方向。
    const prev = detours.get(p);
    const side = prev?.hazard === o && sim.time < prev.until ? prev.side : cross >= 0 ? 1 : -1;
    detours.set(p, { hazard: o, side, until: sim.time + 0.45 });
    const base = Math.atan2(cx, cz);
    const a = base - side * (d > R ? Math.asin(R / d) + 0.2 : Math.PI / 2 + 0.3);
    inp.mx = Math.sin(a) * len; inp.mz = Math.cos(a) * len;
    break;
  }
  return inp;
}
export function botInput(sim, id) { return skirt(sim, id, think(sim, id)); }
function think(sim, id) {
  const p = sim.players.get(id);
  const inp = { mx: 0, mz: 0, a: p.input.a, d: p.input.d, ah: false };
  if (sim.phase === 'levelup') { if (p.pick) sim.choose(id, botPick(p)); return inp; }
  if (!p || p.state === 'down') return inp;
  const nav = getNav(0.3);
  const goto = (x, z) => {
    let gx = x, gz = z;
    if (!nav.clear(p.x, p.z, x, z)) {
      const path = nav.find(p.x, p.z, x, z);
      if (path) { let i = path.length - 1; for (; i > 0; i--) if (nav.clear(p.x, p.z, path[i][0], path[i][1])) break; [gx, gz] = path[i]; }
    }
    inp.mx = gx - p.x; inp.mz = gz - p.z;
  };
  // 先看危險：預兆線、扇形、落葉圈、近身起手、飛來的火彈
  let danger = null;
  const warn = (d) => { if (!danger || d.left < danger.left) danger = d; }; // 同時有好幾個預兆時先躲最快到的
  for (const h of sim.hazards) {
    const dx = p.x - h.x, dz = p.z - h.z, d = Math.hypot(dx, dz);
    const left = (1 - h.t / h.dur) * h.dur;
    if (h.kind === 'ring') { // 水圈：快掃到時朝圓心閃身穿過去
      const gap = d - h.r;
      if (gap > -0.2 && gap < 1.3 && !segmentBlocked(h.x, h.z, p.x, p.z)) warn({ away: [-dx, -dz], left: Math.max(0, gap) / h.speed * 0.8 });
    } else if (h.kind === 'circle') { if (d < h.r + 0.4) warn({ away: [dx || 1, dz], left }); }
    else if (h.kind === 'fan') { if (d < h.r + 0.5 && Math.abs(wrap(Math.atan2(dx, dz) - h.yaw)) < h.arc / 2 + 0.25) warn({ away: [dx, dz], left, far: h.r + 0.8 - d }); }
    else if (h.kind === 'line') {
      const fx = Math.sin(h.yaw), fz = Math.cos(h.yaw), along = dx * fx + dz * fz, side = dx * fz - dz * fx;
      if (along > -0.5 && along < h.len + 1 && Math.abs(side) < h.w / 2 + 0.6) warn({ away: [fz * (side >= 0 ? 1 : -1), -fx * (side >= 0 ? 1 : -1)], left });
    }
  }
  for (const e of sim.enemies) {
    const d = Math.hypot(e.x - p.x, e.z - p.z);
    if ((e.state === 'charge' || e.state === 'lunge' || e.state === 'thrust' || (e.step && e.step.go)) && d < 3) {
      const fx = Math.sin(e.yaw), fz = Math.cos(e.yaw), side = (p.x - e.x) * fz - (p.z - e.z) * fx;
      danger = { away: [fz * (side >= 0 ? 1 : -1), -fx * (side >= 0 ? 1 : -1)], left: 0 };
    }
  }
  // 場內機關：點燃的火藥桶、砲台鎖定線、岩漿與地刺（站在範圍內就往外走）
  for (const e of sim.enemies) if (e.def.prop && e.fuse > 0) { const dx = p.x - e.x, dz = p.z - e.z; if (Math.hypot(dx, dz) < 2.8 && !segmentBlocked(e.x, e.z, p.x, p.z)) warn({ away: [dx || 1, dz], left: 1 }); }
  for (const o of sim.devices || []) {
    const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz);
    if (o.type === 'cannon') {
      if (o.cd > 1.1) continue; // 快開火才躲
      const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw), along = dx * fx + dz * fz, side = dx * fz - dz * fx;
      if (along > 0 && along < (o.length || 15) + 0.5 && Math.abs(side) < 0.6) warn({ away: [fz * (side >= 0 ? 1 : -1), -fx * (side >= 0 ? 1 : -1)], left: Math.max(0, o.cd) });
    } else if ((o.type === 'lava' || o.type === 'spikes') && sim.pt > 30 && d < o.r + 0.55) {
      // 久攻不下時沿熔池或地刺邊緣繞行，避免和對岸的弓手僵持。
      warn({away:[dx*.25-dz,dz*.25+dx],left:1})
    } else if (d < o.r + 0.35) warn({ away: [dx || 1, dz], left: 1 });
  }
  for (const s of sim.shots) {
    if (s.kind === 'cannon') { // 砲彈：側移讓開
      const dx = p.x - s.x, dz = p.z - s.z, sp = Math.hypot(s.vx, s.vz), along = (dx * s.vx + dz * s.vz) / sp, side = (dx * s.vz - dz * s.vx) / sp;
      if (along > 0 && along < 3 && Math.abs(side) < 0.6) warn({ away: [(s.vz / sp) * (side >= 0 ? 1 : -1), (-s.vx / sp) * (side >= 0 ? 1 : -1)], left: along / sp });
      continue;
    }
    if (s.kind !== 'ember') continue;
    const dx = p.x - s.x, dz = p.z - s.z, sp = Math.hypot(s.vx, s.vz);
    const along = (dx * s.vx + dz * s.vz) / sp, side = (dx * s.vz - dz * s.vx) / sp;
    if (along > 0 && along < 2.2 && Math.abs(side) < 0.7) danger = { away: [(s.vz / sp) * (side >= 0 ? 1 : -1), (-s.vx / sp) * (side >= 0 ? 1 : -1)], left: along / sp };
  }
  if (danger) {
    inp.mx = danger.away[0]; inp.mz = danger.away[1];
    if (danger.left < 0.3 && p.dodgeCd <= 0 && p.state !== 'dodge') inp.d = p.input.d + 1;
    return inp;
  }
  // 補給：附近沒有敵人逼近時，順路去撿（補血品只在受傷時撿）
  const foes = sim.enemies.filter((e) => !e.def.prop);
  const near = foes.reduce((m, e) => Math.min(m, Math.hypot(e.x - p.x, e.z - p.z)), 1e9);
  const hurt = p.hp < p.maxHp;
  let loot = null, ld = 1e9;
  for (const o of sim.drops || []) {
    if ((o.type === 'heart' || o.type === 'ruby') && !hurt) continue;
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (d < ld) { ld = d; loot = o; }
  }
  if (loot && (ld < 3 || near > 3.5 || p.hp < p.maxHp * 0.4)) { goto(loot.x, loot.z); return inp; }
  // 找最近、打得到的敵人。木箱、陶瓶與寶箱只在順手時打（受傷才找補給）；火藥桶不碰
  let tgt = null, bd = 1e9;
  for (const e of sim.enemies) {
    if (e.type === 'barrel' || (e.def.prop && e.type !== 'chest' && !hurt)) continue;
    if (e.def.prop && Math.hypot(e.x - p.x, e.z - p.z) > (near > 4 ? 30 : 2.2)) continue;
    const d = Math.hypot(e.x - p.x, e.z - p.z) + (e.type === 'lamp' || e.type === 'sprout' ? -1.5 : 0) + (e.air ? 50 : 0) + (e.def.cores && sim.coresLit() ? 99 : 0); if (d < bd) { bd = d; tgt = e; }
  }
  if (!tgt) { if (Math.hypot(p.x, p.z - 1.5) > 0.5) goto(0, 1.5); return inp; }
  const J = JOB[p.job], d = Math.hypot(tgt.x - p.x, tgt.z - p.z);
  const range = [1.5, 2.0, 6, 2.4, 1.3, 2.4, 1.1, 3.6, 6, 1.2, 3.6, 2.8][p.job] + tgt.def.r;
  const sight = !segmentBlocked(p.x, p.z, tgt.x, tgt.z, 0.15);
  if (d <= range && sight && tgt.state !== 'spawn') {
    inp.mx = tgt.x - p.x; inp.mz = tgt.z - p.z; // 出手時面向目標
    inp.a = p.input.a + (p.state === 'idle' || p.atkT / J.scale > 0.66 ? 1 : 0);
  } else goto(tgt.x, tgt.z);
  return inp;
}
