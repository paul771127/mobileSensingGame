// 《手機神槍手》末班車 3D（第三人稱）：伺服器與顯示端共用的空間、相機投影、敵人路線、命中區與關卡排程。
// 規格：docs/GUN_THIRD_PERSON.md（視角與平移）＋ docs/GUN_3D_HANDOFF.md（場景、敵人、子彈）。
// 座標：公尺、Y 朝上。玩家站在 z=0 面向 −Z，右手邊是 +X；街景以每秒 6 m 往 +Z 流過。
// 敵人與子彈都用「玩家座標系」（跟著玩家走的座標），不用再疊加街段位移。
import { pathOf, bendPos } from './rail-path.js';

export const BPM = 120;
export const BEAT = 60 / BPM;
export const ROUTE_SEC = 110;                // 固定路線的長度（秒）；之後是首領戰
export const BOSS_DEADLINE = 146;            // 首領戰的絕對截止時間
export const LEVEL_SEC = 150;                // 規劃總長（進度條用；實際以擊破首領後 4 秒進站為準）
export const ARRIVE_SEC = 4;                 // 擊破後的進站演出
export const SPEED = 6;                     // 街景流速（m/s）
export const SEG_LEN = 12;                  // 每段街景長度（m）＝兩秒一段
export const ON_BEAT_WINDOW = 0.1;
export const ON_BEAT_BONUS = 50;
export const INTERCEPT_PTS = 50;

// ---------- 相機（固定，不跟著玩家橫移） ----------
export const CAM = { pos: [0, 3.3, 5.3], rx: -0.21, fov: 58, aspect: 16 / 9, near: 0.05, far: 140 };
export const FIELD = { w: 1600, h: 900 };
const TAN = Math.tan(CAM.fov * Math.PI / 360);
const FWD = [0, Math.sin(CAM.rx), -Math.cos(CAM.rx)];
const UP = [0, Math.cos(CAM.rx), Math.sin(CAM.rx)];
// 世界座標 → 畫面像素（1600×900）。depth = 沿視線方向的距離；ppm = 該深度一公尺是幾個像素
export function worldToScreen(p) {
  const vx = p[0] - CAM.pos[0], vy = p[1] - CAM.pos[1], vz = p[2] - CAM.pos[2];
  const depth = vy * FWD[1] + vz * FWD[2];
  const yc = vy * UP[1] + vz * UP[2];
  const d = Math.max(depth, 1e-3);
  return {
    x: FIELD.w / 2 * (1 + vx / (d * TAN * CAM.aspect)),
    y: FIELD.h / 2 * (1 - yc / (d * TAN)),
    depth, ppm: FIELD.h / 2 / (d * TAN),
  };
}
// 畫面像素 → 從相機出發的射線 { o, d }（d 為單位向量）
export function screenRay(px, py) {
  const nx = (px / (FIELD.w / 2) - 1) * TAN * CAM.aspect, ny = (1 - py / (FIELD.h / 2)) * TAN;
  const d = [nx, ny * UP[1] + FWD[1], ny * UP[2] + FWD[2]];
  const l = Math.hypot(d[0], d[1], d[2]);
  return { o: CAM.pos, d: [d[0] / l, d[1] / l, d[2] / l] };
}
// 射線與球：回傳沿射線的距離，沒打中回傳 null
export function raySphere(ray, c, r) {
  const ox = ray.o[0] - c[0], oy = ray.o[1] - c[1], oz = ray.o[2] - c[2];
  const b = ox * ray.d[0] + oy * ray.d[1] + oz * ray.d[2];
  const disc = b * b - (ox * ox + oy * oy + oz * oz - r * r);
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t > 0 ? t : null;
}
// 射線與軸對齊方塊（min, max）
export function rayBox(ray, min, max) {
  let t0 = 0, t1 = Infinity;
  for (let i = 0; i < 3; i++) {
    const inv = 1 / ray.d[i];
    let a = (min[i] - ray.o[i]) * inv, b = (max[i] - ray.o[i]) * inv;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 > t1) return null;
  }
  return t0;
}

// ---------- 玩家站位 ----------
export const PLAYER_Y = 0.29;               // 滑板底部離地
export const CENTER_Y = PLAYER_Y + 1.21;    // 傷害中心（模型的 Center 節點）
export const MUZZLE_LOCAL = [0.34, 1.439, -1.063];
// 單人居中、可橫移 ±1.55 m；雙人 A 在 −1.24、B 在 +1.24，各自 ±0.65 m（不會重疊）
export function laneOf(side, humans) {
  if (humans < 2) return { base: 0, range: 1.55 };
  return { base: side === 'A' ? -1.24 : 1.24, range: 0.65 };
}
export const SLIDE_MAX_SPEED = 5;           // 正規化位置每秒最多變化量（伺服器限速）

// ---------- 敵人 ----------
// weak = 弱點中心（模型原姿勢局部座標）、wr = 弱點半徑（m）、muzzle = 槍口大約位置、boxes = 身體方塊 [中心, 半邊長]
// lead = 提示拍前幾拍登場、atkWait = 提示拍後幾拍才開始 Attack 動作、shell = 發射重砲
// Attack 動作 1.5 秒：0–0.45 抬槍、0.45–1.0 蓄力、1.0 秒（兩拍）出膛；子彈再飛兩拍抵達
// 所以提示到來彈抵達：一般 2 秒、重甲 4 秒
export const RAIL_TYPES = {
  grunt:  { hp: 1, pts: 100, weak: [0, 1.565, 0.55], wr: 0.3,  muzzle: [-0.8, 1.1, 0.9],   boxes: [[[0, 1.05, 0], [0.85, 1.05, 0.5]]], lead: 6, atkWait: 0, shell: false, y: 0.1 },
  runner: { hp: 1, pts: 150, weak: [0, 1.135, 0.55], wr: 0.28, muzzle: [0, 0.49, 0.84],    boxes: [[[0, 0.75, 0], [0.83, 0.75, 0.5]]], lead: 5, atkWait: 0, shell: false, y: 0.1 },
  tank:   { hp: 4, pts: 300, weak: [0, 1.935, 0.55], wr: 0.3,  muzzle: [-1.08, 1.47, 1.33], boxes: [[[0, 1.25, 0], [1.3, 1.25, 0.6]]], lead: 6, atkWait: 4, shell: true, y: 0.1 },
  drone:  { hp: 1, pts: 200, weak: [0, 0.03, 0.49],  wr: 0.26, muzzle: [0, -0.35, 0.84],   boxes: [[[0, 0, 0.1], [0.56, 0.34, 0.45]]], lead: 6, atkWait: 0, shell: false, y: 0 },
  // 第二關 跨海高架：at = 固定停點 [|x|, y, z]；fly = 飛行物；shot = 發射的彈種；flight = 飛幾拍
  kite:    { hp: 1, pts: 120, weak: [0, 0.059, 0.748], wr: 0.25, muzzle: [0, -0.23, 0.86],  boxes: [[[0, 0, 0.05], [1.0, 0.35, 0.6]]], lead: 6, atkWait: 0, at: [2.4, 2.85, -10], fly: true, model: 'skyway/enemy/kite' },
  ray:     { hp: 2, pts: 180, weak: [0, 0.05, 0.68],   wr: 0.25, muzzle: [0, -0.422, 0.81], boxes: [[[0, 0.05, 0.05], [1.1, 0.4, 0.6]]], lead: 6, atkWait: 0, at: [1.68, 1.76, -8.8], fly: true, model: 'skyway/enemy/ray' },
  harpoon: { hp: 2, pts: 200, weak: [0, 1.18, 0.543],  wr: 0.25, muzzle: [0, 0.71, 1.35],   boxes: [[[0, 1.0, 0.1], [0.7, 1.0, 0.8]]], lead: 6, atkWait: 0, at: [2.5, 0.16, -11.5], shot: 'torpedo', flight: 3, model: 'skyway/enemy/harpoon' },
  // 第三關 潮汐機廠：armor = 有裝甲（盾牆只有開甲時能受傷）
  riveter:  { hp: 2, pts: 160, weak: [0, 1.06, 0.57],  wr: 0.25, muzzle: [0, 0.55, 0.932],  boxes: [[[0, 0.85, 0.05], [0.75, 0.8, 0.55]]], lead: 6, atkWait: 0, at: [2.25, 0.12, -9.5], shot: 'rivet', model: 'foundry/enemy/riveter' },
  sparkbug: { hp: 1, pts: 140, weak: [0, 0, 0.47],     wr: 0.25, muzzle: [0, -0.409, 0.663], boxes: [[[0, -0.1, 0.1], [0.7, 0.55, 0.5]]], lead: 6, atkWait: 0, at: [1.75, 2.62, -9], fly: true, shot: 'rivet', model: 'foundry/enemy/sparkbug' },
  bastion:  { hp: 3, pts: 260, weak: [0, 1.447, 0.758], wr: 0.35, muzzle: [0, 0.694, 1.09],  boxes: [[[0, 1.1, 0.1], [0.95, 1.1, 0.8]]], lead: 6, atkWait: 0, at: [1.48, 0.12, -10.4], armor: true, stay: 10, shot: 'rivet', model: 'foundry/enemy/bastion' },
  // 第四關 雲端都會、第五關 中央核心：全是飛行機，模型原點在機身中心。fire = Attack 開始後幾拍出膛（0.85 秒）、flight = 飛幾拍
  // lead 讓入場時刻落在首彈抵達前 2.5 秒（04）／3 秒（05）。trail = 幾秒後再跟一枚不傷人的尾跡；beam = 改投兩條地面光束
  swift:   { hp: 1, pts: 130, weak: [0, 0, 0.58], wr: 0.32, muzzle: [0, -0.31, 0.72], boxes: [[[0, 0, 0.1], [1.3, 0.4, 0.55]]], lead: 2, atkWait: 0, fire: 1.7, flight: 1.3, at: [2.3, 2.9, -9.5], fly: true, shot: 'dart', model: 'metro/enemy/swift' },
  marshal: { hp: 3, pts: 240, weak: [0, 0, 0.58], wr: 0.32, muzzle: [0, -0.31, 0.72], boxes: [[[0, 0.05, 0.1], [0.9, 0.8, 0.55]]], lead: 2, atkWait: 0, fire: 1.7, flight: 1.3, at: [1.9, 2.6, -9.2], fly: true, shot: 'dart', trail: 0.5, killFx: 'metro/fx/plume', model: 'metro/enemy/marshal' },
  scribe:  { hp: 2, pts: 170, weak: [0, 0, 0.58], wr: 0.32, muzzle: [0, -0.31, 0.72], boxes: [[[0.05, -0.15, 0.1], [0.83, 0.82, 0.5]]], lead: 2.8, atkWait: 0, fire: 1.7, flight: 1.5, at: [2.2, 2.8, -9.5], fly: true, shot: 'glyph', model: 'nexus/enemy/scribe' },
  prism:   { hp: 3, pts: 260, weak: [0, 0, 0.58], wr: 0.32, muzzle: [0, -0.31, 0.72], boxes: [[[0, 0, 0.1], [0.89, 0.96, 0.5]]], lead: 2.8, atkWait: 0, fire: 1.7, flight: 1.5, at: [1.8, 3.1, -9.8], fly: true, beam: true, killFx: 'nexus/fx/unlock', model: 'nexus/enemy/prism' },
};
export const ENEMY_HEIGHT = { swift: 0.8, marshal: 1.6, scribe: 1.7, prism: 1.9, grunt: 2.1, runner: 1.8, tank: 2.5, drone: 0.7, kite: 0.9, ray: 1.2, harpoon: 2.0, riveter: 1.7, sparkbug: 1.2, bastion: 2.2 };
export const isFlyer = (type) => type === 'drone' || !!RAIL_TYPES[type].fly;
// 盾牆的開甲：提示前 0.4 秒開始播 Open，動作第 0.37–1.59 秒完全敞開，每 3 秒一次；openUntil = 被冷卻閥 / 破鉚槍 / 鍋爐撐開到幾秒
export const BASTION = { pre: 0.4, from: 0.37, to: 1.59, every: 3, dur: 2 };
export function bastionOpenAt(e, lt) { // 回傳 Open 動作目前的時間（秒）；0 = 關著
  if (e.openUntil != null && lt < e.openUntil) return 1;
  const u = lt - (e.cb * BEAT - BASTION.pre);
  if (u < 0) return 0;
  const c = u % BASTION.every;
  return c < BASTION.dur ? c : 0;
}
export const bastionOpen = (e, lt) => { const t = bastionOpenAt(e, lt); return t >= BASTION.from && t <= BASTION.to; };
export const ATTACK_FIRE = 2;               // Attack 開始後幾拍出膛
export const FLIGHT = 2;                    // 子彈飛幾拍
export const LOCK_FREEZE = 0.9;             // Attack 開始後幾拍把鎖定點定住（0.45 秒，抬槍結束時）
export const DODGE_TOL = { dart: 0.3, glyph: 0.3, plasma: 0.3, shell: 0.4, wave: 0.38, rivet: 0.3, band: 0.36, dive: 0.37 }; // 抵達時玩家中心離彈道多近算被打中（m）
export const SHOT_RADIUS = { dart: 0.34, glyph: 0.34, plasma: 0.36, shell: 0.45, torpedo: 0.38, rivet: 0.34 };
export const GROUND = { wave: 1, band: 1, dive: 1, crush: 1 };   // 地面壓區：不能射掉，也不送完美閃避 // 攔截用的彈體半徑（m）
export const SETTLE_GRACE = 0.1;            // 抵達後延後結算（秒）：只用來等資料，判定點仍是抵達那一刻
export const PERFECT_WINDOW = 0.22;         // 抵達前這麼久還在危險範圍內、抵達時已經在外 = 完美閃避
export const PERFECT_CD = 2;                // 完美閃避的個人冷卻（秒）
export const COUNTER_SEC = 2;               // 反擊：有目標後幾秒內的第一次有效命中
export const COUNTER_KEEP = 6;              // 沒有目標時最多記住幾秒
export const ATTACK_GAP = 1.5;              // 同一位玩家兩次需要閃避的攻擊至少隔這麼久（秒）

const ease = (u) => 1 - (1 - u) ** 3;
const mix = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const rotY = (v, yaw) => { const c = Math.cos(yaw), s = Math.sin(yaw); return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c]; };

// 由排程的一筆資料（cue 已經是拍）算出這隻敵人的完整時間表與路線
export function planEnemy(s) {
  const T = RAIL_TYPES[s.type], side = s.side;
  const as = s.cue + T.atkWait, fb = as + (T.fire ?? ATTACK_FIRE), ab = fb + (T.flight || FLIGHT);
  const y = s.type === 'drone' ? (s.y ?? 3.5) : T.y;
  const cross = s.type === 'drone' && !s.atk && !s.hover;
  let from, hold, exit;
  if (s.type === 'grunt') { from = [side * 6.5, y, s.z - 9]; hold = [s.x, y, s.z]; exit = [side * 7.5, y, s.z - 4]; }
  else if (s.type === 'runner') { from = [-side * 6.5, y, s.z - 13]; hold = [s.x, y, s.z]; exit = [side * 9, y, s.z + 5]; }
  else if (s.type === 'tank') { from = [s.x, y, s.z - 19]; hold = [s.x, y, s.z]; exit = [s.x, y, s.z - 14]; }
  else if (T.at) { // 第二、三關：由同一側進場，停在固定點，撤離時往外退
    const p = [side * T.at[0] + (s.dx || 0), T.at[1], T.at[2] + (s.dz || 0)];
    from = [side * 9.5, p[1] + (T.fly ? 1.6 : 0), p[2] - 7]; hold = p; exit = [side * 10.5, p[1] + (T.fly ? 2.2 : 0), p[2] - 3];
  }
  else if (!cross) { from = [-side * 10, y + 1, s.z - 4]; hold = [s.x, y, s.z]; exit = [side * 11, y + 2, s.z - 3]; }
  else { from = [side * 10, y, s.z]; hold = [0, y + 0.3, s.z]; exit = [-side * 10, y, s.z]; } // 橫飛的加分機：從標示的那一側進場，不停
  const sb = s.sb ?? s.cue - T.lead;                                             // sb：指定較晚的入場時刻（解碼收牌後才現身）
  // 不攻擊的：提示拍後六拍離場。攻擊的：出膛後一拍開始撤（快腿出膛就走）
  // 第二、三關不開火的停 2 秒就走；盾牆不論開不開火都留 5 秒（至少兩次開甲機會）
  const lb = T.stay ? s.cue + T.stay : s.atk ? fb + (s.type === 'runner' ? 0.3 : 1) : s.cue + (cross ? 0 : T.at ? 4 : 6);
  const eb = lb + (cross ? T.lead : 3);
  return { type: s.type, side, atk: !!s.atk, skiff: !!s.skiff, group: s.group || null, bonus: !!s.bonus, sb, cb: s.cue, as: s.atk ? as : null, fb: s.atk ? fb : null, ab: s.atk ? ab : null, lb, eb, from, hold, exit, cross };
}
// 敵人在某一拍的位置與動作：{ pos, anim: 'Move'|'Idle'|'Attack', at（動作已播放秒數）, leaving }
// 有 lv（第幾關）的敵人跟著那一關的軌道彎：伺服器的判定與畫面用同一個位置
export function enemyAt(e, beat) {
  const st = enemyAtStraight(e, beat), path = e.lv && pathOf(e.lv);
  if (path) st.pos = bendPos(path, beat * BEAT * SPEED, st.pos);
  return st;
}
function enemyAtStraight(e, beat) {
  if (e.cross) { // 橫飛：等速通過
    const u = clamp01((beat - e.sb) / (e.eb - e.sb));
    return { pos: mix(e.from, e.exit, u), anim: 'Move', at: (beat - e.sb) * BEAT, leaving: false };
  }
  if (beat >= e.lb) {
    const u = clamp01((beat - e.lb) / (e.eb - e.lb));
    return { pos: mix(e.hold, e.exit, u * u), anim: 'Move', at: (beat - e.lb) * BEAT, leaving: true };
  }
  const arrive = e.cb - 1; // 提示拍的前一拍就停好
  if (beat < arrive) return { pos: mix(e.from, e.hold, ease(clamp01((beat - e.sb) / Math.max(1, arrive - e.sb)))), anim: 'Move', at: (beat - e.sb) * BEAT, leaving: false };
  if (e.as != null && beat >= e.as) return { pos: e.hold, anim: 'Attack', at: (beat - e.as) * BEAT, leaving: false };
  return { pos: e.hold, anim: 'Idle', at: (beat - arrive) * BEAT, leaving: false };
}
export const addv = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const weakWorld = (type, pos) => addv(pos, RAIL_TYPES[type].weak);
export const muzzleWorld = (type, pos) => addv(pos, RAIL_TYPES[type].muzzle);
export const enemyCenter = (type, pos) => [pos[0], pos[1] + (isFlyer(type) ? 0 : ENEMY_HEIGHT[type] / 2), pos[2]];

// 命中判定：射線對一隻敵人。回傳 null | { part: 'head'|'body', t }。pad = 以像素計的容錯
export function hitEnemy(ray, type, pos, padPx = 12) {
  const T = RAIL_TYPES[type], w = weakWorld(type, pos);
  const pad = padPx / worldToScreen(w).ppm;
  const tw = raySphere(ray, w, T.wr + pad);
  if (tw != null) return { part: 'head', t: tw };
  let best = null;
  for (const [c, h] of T.boxes) {
    const t = rayBox(ray, [pos[0] + c[0] - h[0] - pad, pos[1] + c[1] - h[1] - pad, pos[2] + c[2] - h[2]], [pos[0] + c[0] + h[0] + pad, pos[1] + c[1] + h[1] + pad, pos[2] + c[2] + h[2]]);
    if (t != null && (best == null || t < best)) best = t;
  }
  return best == null ? null : { part: 'body', t: best };
}
// 射線對一個球形靶（拾取標記、環境靶心、Boss 部位）；pad 以像素計
export function hitSphere(ray, c, r, padPx = 12) { return raySphere(ray, c, r + padPx / worldToScreen(c).ppm); }
// 子彈在某一拍的位置：出膛點直線飛向鎖定點，抵達後沿原方向繼續（擦身而過）
export function shotAt(s, beat) {
  const u = (beat - s.fb) / (s.ab - s.fb);
  return mix(s.from, s.to, u);
}

// ---------- 武器 ----------
// ammo = 每次拾取的彈量、cd = 射擊間隔（秒）、bars = 標記上的槓數（色弱也認得出來）
export const WEAPONS = {
  pulse:   { name: '手槍',     ammo: 8,  cd: 0.14,  bars: 1, col: '#35edff' },
  scatter: { name: '霰彈',     ammo: 6,  cd: 0.48,  bars: 2, col: '#ffcf4a', cone: 12, max: 4 },
  rail:    { name: '電磁槍',   ammo: 5,  cd: 0.65,  bars: 3, col: '#b78cff', pierce: 3 },
  swarm:   { name: '追蹤飛彈', ammo: 3,  cd: 0.9,   bars: 4, col: '#7dff8a', locks: 3, fly: 0.35, lockPx: 280 },
  twin:    { name: '雙管機槍', ammo: 32, cd: 0.125, bars: 5, col: '#ff8fb3' },
  fork:    { name: '分流槍',   ammo: 8,  cd: 0.33,  bars: 6, col: '#3df2c8', chain: 4, model: 'skyway/weapon/fork' },      // 由命中點連向 4 m 內另一個目標
  breaker: { name: '破鉚槍',   ammo: 6,  cd: 0.48,  bars: 7, col: '#ff9a3a', open: 2, model: 'foundry/weapon/breaker' },   // 第一發打開裝甲 2 秒
};
export const TOKEN = { y: 2.35, z: -6.5, r: 0.58, life: 3 };
// 標記的位置：單人中心偏側；雙人在各自半邊各一份。k / n = 第幾個 / 共幾個（二選一時左右並排）
export function tokenPos(side, humans, k = 0, n = 1) {
  const duo = humans > 1, cx = duo ? (side === 'A' ? -1.75 : 1.75) : (n > 1 ? 0 : -1.1);
  const off = n > 1 ? (k ? 1 : -1) * (duo ? 0.66 : 1.1) : 0;
  return [cx + off, TOKEN.y, TOKEN.z];
}

// ---------- 環境物件 ----------
// target = 原姿勢下的局部靶心、scale = 模型縮放、yaw = 朝向（乘上 side）、anim = 被打中後播的動作與長度
export const PROPS = {
  cylinder: { target: [0, 0.83, 0.415], scale: 1.25, x: 2.6, yaw: 0, anim: ['Break', 0.76], delay: 0.08, radius: 3.6, dmg: 4 },
  relay:    { target: [0, 1.254, 0.48], scale: 1.1, x: 2.6, yaw: 0, anim: ['Break', 0.46], radius: 5, dmg: 1, max: 3 },
  sign:     { target: [0, 3.94, 0.09], scale: 0.85, x: 2.6, yaw: 0, anim: ['Drop', 0.8], delay: 0.59, halfX: 1.6, halfZ: 2.5, dmg: 3, landX: 1.9 },
  kiosk:    { target: [0, 1.4, 0.691], scale: 0.8, x: 3.3, yaw: -0.45, anim: ['Open', 0.58], delay: 0.58 },
  truck:    { target: [0, 1.302, 2.37], scale: 0.85, yaw: 0.95, anim: ['Crash', 1.1], hits: 2, z: -12 },
  // 第二關（skyway）
  buoy:   { target: [0, 0.739, 0.334], scale: 1, x: 2.6, y: 0.35, z: -7.7, anim: ['Release', 0.65], idle: 'Bob', hide: true, model: 'skyway/prop/buoy' },
  jammer: { target: [0, 0.657, 0.383], scale: 1, x: 2.55, y: 0.18, z: -7.8, anim: ['Release', 0.65], idle: 'Scan', hide: true, model: 'skyway/prop/jammer' },
  anchor: { target: [0, 0, 0.187], scale: 1, x: 2.3, y: 2.5, z: -7, anim: ['Release', 0.65], idle: 'Turn', hide: true, model: 'skyway/prop/anchor' },
  // 第三關（foundry）
  valve:   { target: [0, 1.078, 0.763], scale: 1, x: 2.55, y: 0.18, z: -7.8, anim: ['Release', 0.65], hide: true, model: 'foundry/prop/valve' },
  boiler:  { target: [0, 1.061, 0.719], scale: 1, x: 2.55, y: 0.18, z: -7.8, anim: ['Release', 0.65], hide: true, delay: 0.4, radius: 3.5, dmg: 3, model: 'foundry/prop/boiler' },
  coupler: { target: [0, 0, 0.221], scale: 1, x: 2.55, y: 2.62, z: -7.8, anim: ['Release', 0.65], hide: true, model: 'foundry/prop/coupler' },
  // 第四關的路牌（選分流 / 截斷航線）、第五關的回聲牌：panel = 可以重複被打、動畫由 Cue / Confirm / Error 的起始時間決定
  local:   { target: [0, 0, 0.23], scale: 1, anim: ['Confirm', 0.42], panel: true, model: 'metro/prop/local' },
  express: { target: [0, 0, 0.23], scale: 1, anim: ['Confirm', 0.42], panel: true, model: 'metro/prop/express' },
  delta:   { target: [0, 0, 0.23], scale: 1, anim: ['Confirm', 0.42], panel: true, model: 'nexus/prop/delta' },
  diamond: { target: [0, 0, 0.23], scale: 1, anim: ['Confirm', 0.42], panel: true, model: 'nexus/prop/diamond' },
  star:    { target: [0, 0, 0.23], scale: 1, anim: ['Confirm', 0.42], panel: true, model: 'nexus/prop/star' },
};
export const TARGET_R = { local: 0.8, express: 0.8, delta: 0.8, diamond: 0.8, star: 0.8, buoy: 0.24, jammer: 0.24, anchor: 0.24, valve: 0.24, boiler: 0.24, coupler: 0.24 };
export const PROP_R = 0.22;                 // 靶心圓片半徑（乘上模型縮放），另加 12 px 瞄準容錯
export const PROP_Z = -8.8;
// 物件在某一秒的位置：{ pos, yaw, vis }。一般物件提前 2 秒滑到側方、停約 3 秒，再順路往後掠過
export function propAt(p, t) {
  const a = propAtStraight(p, t), path = p.lv && !p.pos && pathOf(p.lv);
  if (path) a.pos = bendPos(path, t * SPEED, a.pos);
  return a;
}
function propAtStraight(p, t) {
  const P = PROPS[p.kind];
  if (p.kind === 'truck') { // 從一側橫切到另一側；車頭斜向鏡頭，看得到冷卻器上的圓靶
    const u = (t - p.t0) / (p.t1 - p.t0);
    return { pos: [p.side * (-11 + 22 * u), 0, P.z], yaw: p.side * P.yaw, vis: u >= 0 && u <= 1 };
  }
  if (p.pos) return { pos: p.pos, yaw: 0, vis: t >= p.t0 && t <= p.t1 };          // 首領戰中直接擺在定點的（繫扣、插銷、閥）
  const t0 = p.at - 2, t1 = p.at + (P.model ? 3 : 1.5) + (p.ext || 0), Z = P.z ?? PROP_Z;        // 第二、三關的物件提示後保留 3 秒
  let z = Z;
  if (t < t0 + 1) z = -34 + (Z + 34) * ease(clamp01(t - t0));
  else if (t > t1) z = Z + (t - t1) * SPEED;
  return { pos: [p.side * P.x, P.y || 0, z], yaw: p.side * (P.yaw || 0), vis: t >= t0 && z < 9 };
}
export function propTarget(p, t) {
  const P = PROPS[p.kind], a = propAt(p, t);
  const k = P.scale * (p.s || 1);                                              // s = 這一個物件自己的縮放（首領戰的小牌）
  return addv(a.pos, rotY([P.target[0] * k, P.target[1] * k, P.target[2] * k], a.yaw));
}
// 物件什麼時候可以打
export function propWindow(p) { return p.pos ? [p.t0, p.t1] : p.kind === 'truck' ? [p.h0, p.h1] : [p.at - 1.6, p.at + (PROPS[p.kind].model ? 3 : 2.6) + (p.ext || 0)]; }
export const propRadius = (kind, s = 1) => (TARGET_R[kind] || PROP_R * PROPS[kind].scale) * s;
// 招牌落地的範圍中心
export const signLanding = (p, t) => { const a = propAt(p, t); return [p.side * PROPS.sign.landX, 0, a.pos[2]]; };

// ---------- 首領：吞街者 ----------
// 模型根在輪胎底、面向 +Z；L/R = 畫面上的左右（世界 −X/+X）。位置都是模型局部值，要再加上根位置
export const BOSS = {
  enterAt: ROUTE_SEC, fightAt: ROUTE_SEC + 2, zFrom: -25, zTo: -9,
  port: [3.19, 4.24, 2.52], portR: 0.5, muzzle: [3.19, 3.956, 2.553],
  cannonHp: [4, 6], cannonEvery: 2.5, cannonCharge: 1, cannonFly: 1.25,
  slamFirst: 0.5, slamEvery: 3, slamLand: 1, waveFly: 0.75, litSec: 1.5, fistR: 0.75, latches: 2,
  hammerLand: [2.871, 0.325, 0.637],
  // 揮拳動作開始後幾秒，拳面中心在哪（由 SlamL 取樣，R 把 x 反過來）
  fist: [[1.0, [3.22, 1.12, 0.24]], [1.25, [3.24, 1.13, 0.26]], [1.5, [3.68, 1.46, 0.75]], [1.75, [4.05, 1.99, 1.1]], [9, [4.05, 1.99, 1.1]]],
  core: [0, 2.475, 2.43], coreR: 0.59, coreHp: [10, 16], expose: 0.75,
  volleyEvery: 3, volleyCharge: 0.75, volleyFly: 1.25,
  wreck: 2, warnAt: BOSS_DEADLINE - 10, quietAt: BOSS_DEADLINE - 2,
};
export const bossZ = (lt) => BOSS.zFrom + (BOSS.zTo - BOSS.zFrom) * ease(clamp01((lt - BOSS.enterAt) / (BOSS.fightAt - BOSS.enterAt)));
export const bossPart = (local, side, z) => [local[0] * side, local[1], local[2] + z];   // side：L = −1、R = +1、中央用 1
export function fistAt(side, sinceSlam, z) {
  const T = BOSS.fist;
  let p = T[0][1];
  for (let i = 0; i < T.length - 1; i++) if (sinceSlam >= T[i][0]) { const u = clamp01((sinceSlam - T[i][0]) / (T[i + 1][0] - T[i][0])); p = mix(T[i][1], T[i + 1][1], u); }
  return bossPart(p, side, z);
}

// ---------- 第一關時間表（docs/GUN_SURGE_LEVEL.md） ----------
// 表內一律用秒；敵人的 cue 在這裡轉成拍，只轉這一次
const L = -1, R = 1;
const SLOTS = [[2.35, -9], [1.75, -8], [0.8, -11], [2.1, -10]];   // 停留點依序輪用
let slot = 0;
// [建議命中秒數, 種類, 左右, 選項]。atk = 會開火（★）、x/z = 指定停留點、hover = 不攻擊但停在場上的飛行機、group = 可被阻止的增援
const E = (sec, type, side, o = {}) => {
  let x = o.x, z = o.z;
  if (type === 'drone') { x ??= side * 2.2; z ??= o.atk || o.hover ? -10 : -13; }
  else if (x == null) { const sl = SLOTS[slot++ % SLOTS.length]; x = side * sl[0]; z = sl[1]; }
  return planEnemy({ cue: Math.round(sec / BEAT * 2) / 2, type, side, x, z, ...o });
};
// 縱列：後面的沿著相機到前排的方向往深處排，畫面上疊在一起（電磁槍一發可以穿過去）
const col = (x, z, dz) => ({ x: x * (CAM.pos[2] - (z - dz)) / (CAM.pos[2] - z), z: z - dz });
export const SURGE_ENEMIES = [
  // 0–10：夜市。先用手槍打兩側紅燈
  E(3, 'grunt', L), E(4, 'grunt', R), E(6, 'grunt', L, { atk: true }), E(9, 'drone', R),
  // 10–20：教學彈、霰彈；16 秒右邊三台聚在一起
  E(14, 'runner', L), E(16, 'grunt', R, { x: 2.3, z: -9.4 }), E(16, 'runner', R, { x: 1.2, z: -8.4 }), E(16.5, 'drone', R, { hover: true, x: 1.9, z: -9, y: 3.1 }), E(18, 'runner', L, { atk: true }),
  // 20–30：招牌壓快腿、油桶炸重甲
  E(21, 'runner', L, { x: -1.9, z: -8.8 }), E(22, 'grunt', L, { x: -2.6, z: -10.2 }), E(23, 'runner', R, { atk: true }), E(26, 'tank', R, { atk: true, x: 1.3, z: -10.4 }), E(27, 'grunt', R, { x: 2.5, z: -11 }), E(28, 'runner', L),
  // 30–42：鐵門裡的電磁槍；35、39 秒各一組縱列
  E(35, 'grunt', L, { x: -1.75, z: -8 }), E(35, 'runner', L, col(-1.75, -8, 1.6)), E(35, 'tank', L, { atk: true, ...col(-1.75, -8, 3.4) }), E(37, 'drone', R),
  E(39, 'runner', R, { x: 1.8, z: -8 }), E(39, 'grunt', R, col(1.8, -8, 1.8)), E(40, 'drone', L, { atk: true }),
  // 42–52：變電箱、雙管機槍
  E(43, 'grunt', L, { atk: true, x: -2.0, z: -9.6 }), E(43, 'runner', L, { x: -1.0, z: -8.6 }), E(44, 'drone', L, { hover: true, x: -1.7, z: -9.2, y: 3.1 }), E(45, 'runner', R, { atk: true }), E(49, 'grunt', L), E(49.5, 'grunt', R), E(50, 'runner', L),
  // 52–62：運輸車；兩名鐵罐兵只有車逃走才出
  E(52, 'runner', R, { atk: true }), E(54, 'drone', L), E(57, 'grunt', L, { atk: true, group: 'T1' }), E(57, 'grunt', R, { group: 'T1' }),
  // 62–70：隧道
  E(66, 'runner', R, { atk: true }), E(67, 'drone', L),
  // 70–82：跨海橋，兩組空襲
  E(73, 'drone', L, { atk: true }), E(73, 'drone', R, { hover: true }), E(74, 'runner', R), E(77, 'drone', R, { atk: true }), E(77, 'drone', L, { hover: true }), E(78, 'grunt', L), E(80, 'runner', R, { atk: true }),
  // 82–96：貨櫃區
  E(83, 'tank', L, { atk: true, x: -1.3, z: -10.4 }), E(84, 'grunt', L, { x: -2.5, z: -11 }), E(85, 'runner', R), E(87, 'drone', R, { atk: true, x: 2.0, z: -9.6 }), E(88, 'grunt', R, { x: 1.6, z: -9 }), E(90, 'runner', L, { atk: true }),
  E(94.5, 'drone', R, { hover: true, group: 'T2' }), E(95, 'runner', L, { group: 'T2' }),
  // 96–104：最後一台重甲擋住出海口（重砲 105 秒抵達）
  E(99, 'grunt', R, { x: 2.2, z: -9.2 }), E(99, 'runner', R, { x: 1.2, z: -8.2 }), E(100, 'runner', L), E(101, 'tank', L, { atk: true, x: -0.9, z: -11 }),
].sort((a, b) => a.sb - b.sb);
// 環境物件：at = 最佳射擊秒數。運輸車：t0–t1 橫切、h0–h1 可以打（要在增援生成前決定）
export const SURGE_PROPS = [
  { kind: 'sign', at: 21, side: L }, { kind: 'cylinder', at: 26, side: R }, { kind: 'kiosk', at: 31, side: R, gives: 'rail' },
  { kind: 'relay', at: 43, side: L },
  { kind: 'truck', side: R, t0: 50.6, t1: 54.4, h0: 51.4, h1: 53.8, at: 52.6, group: 'T1' },
  { kind: 'cylinder', at: 83, side: L }, { kind: 'relay', at: 87, side: R },
  { kind: 'truck', side: L, t0: 88.6, t1: 92, h0: 89.4, h1: 91.2, at: 90.3, group: 'T2' },
].map((p, i) => ({ id: i + 1, ...p }));
// 武器補給：at 秒出現、留 3 秒。only = 只給還沒拿過某個來源的人（33 秒的保底）；choice = 二選一，每人只能拿一種
export const SURGE_DROPS = [
  { at: 13, weapon: 'scatter' }, { at: 33, weapon: 'rail', unless: 'kiosk' }, { at: 48, weapon: 'twin' }, { at: 70, weapon: 'swarm' }, { at: 97, weapon: 'scatter' },
  { at: 106, choice: ['rail', 'twin'], life: 4, heal: 1 },
].map((d, i) => ({ id: i + 1, ...d }));
// 教學彈 / 校準彈：路肩訓練燈在 at 秒發射，飛 2 秒；每位玩家第一次沒躲掉只算擦傷
export const SURGE_TEACH = [{ at: 10, from: [-3.4, 1.7, -13] }, { at: 63, from: [3.4, 1.7, -13] }];
export const BOSS_RETRY_AT = 106;           // 「再戰吞街者」從這一秒開始

// 街景：第 i 段在 2i–2i+2 秒經過玩家腳下。arriveSeg = 擊破首領後從哪一段開始接車站
export function segmentKind(i, arriveSeg = Infinity) {
  if (i >= arriveSeg) return 'station';
  if (i < 0) return 'market-1';
  if ((i >= 12 && i <= 14) || (i >= 26 && i <= 30)) return 'crossing';
  if (i >= 31 && i <= 34) return 'tunnel';
  if (i >= 35 && i <= 40) return 'bridge';
  if (i >= 41 && i <= 51) return 'cargo';
  if (i >= 52) return 'quay';
  return ['market-1', 'market-2', 'market-3'][i % 3];
}
export const sceneAt = (s) => (s >= 62 && s < 70 ? 'tunnel' : s >= 70 && s < 82 ? 'bridge' : s >= 82 && s < 104 ? 'cargo' : s >= 104 ? 'quay' : (s >= 24 && s < 30) || (s >= 52 && s < 62) ? 'crossing' : 'market');
export const SCENE_NAME = { market: '雨棚夜市', crossing: '十字路口', tunnel: '隧道', bridge: '跨海橋', cargo: '貨櫃區', quay: '碼頭', arrival: '港灣站' };
export const HINTS = [
  { from: 0, to: 3, text: '打兩側的紅燈 · 左右平移手機可以移動' },
  { from: 8, to: 11.5, text: '彈到身前，再往旁邊移' },
  { from: 12.5, to: 15.5, text: '射中浮動標記就能換槍' },
  { from: 19.5, to: 22, text: '打斷招牌的吊扣！' },
  { from: 24.5, to: 27, text: '瓦斯桶可以炸掉重甲' },
  { from: 29.5, to: 32.5, text: '射開右邊攤位的鐵門' },
  { from: 44, to: 46.5, text: '「那是阿姨的招牌！」' },
  { from: 50.6, to: 53.5, text: '打運輸車的冷卻器，阻止增援' },
  { from: 58, to: 61, text: '空檔 · 槍口朝上 ↑　回正 ↓' },
  { from: 62, to: 64.5, text: '隧道 · 注意暗處的來彈' },
  { from: 104, to: 108.5, text: '「連我們的燈籠都拿走了！」　左右各一把，選一種' },
];
export const BOSS_LINES = { 0: '吞街者來了', 1: '先拆兩門砲', 2: '躲開紅帶，打亮起的拳頭', 3: '核心打開了！', 4: '擊破！' };
export function beatError(s) { const f = ((s / BEAT) % 1 + 1) % 1; return Math.min(f, 1 - f) * BEAT; }
