// 《末班車》三關的關卡定義：時長、街段、時間表、提示、首領時間。伺服器與顯示端共用。
// 第一關的資料在 rail-shared.js（SURGE_*）；第二、三關的表在這裡，一律用秒寫，建立排程時轉成拍（只轉一次）。
import {
  BEAT, planEnemy, segmentKind as seg1, sceneAt as scene1, SCENE_NAME, HINTS, SURGE_ENEMIES, SURGE_PROPS, SURGE_DROPS, SURGE_TEACH,
} from './rail-shared.js';
import { registerPath, pathOf } from './rail-path.js';

const L = -1, R = 1;
// [秒, 種類, 左右, 記號]：'p' = ★ 鎖玩家、's' = ◆ 鎖送電艇、沒有 = 不開火的加分目標
const plan = (rows) => rows.map(([sec, type, side, mark, o]) => planEnemy({ cue: Math.round(sec / BEAT * 2) / 2, type, side, atk: !!mark, skiff: mark === 's', ...o })).sort((a, b) => a.sb - b.sb);
const ids = (list) => list.map((x, i) => ({ id: i + 1, ...x }));
// 街段：rows = [到第幾秒為止, [循環的段落…]]；首領戰用 loop
const segTable = (rows, loop, end) => (i, arriveSeg = Infinity) => {
  if (i >= arriveSeg) return end;
  if (i < 0) return rows[0][1][0];
  let from = 0;
  for (const [to, kinds] of rows) { if (i * 2 < to) return kinds[(i - from / 2) % kinds.length]; from = to; }
  return loop[(i - from / 2) % loop.length];
};

// ---------- 02 跨海高架：最後三格電 ----------
const K = 'kite', Y = 'ray', H = 'harpoon';
const SKYWAY = {
  id: 2, key: 'skyway', name: '跨海高架', title: '02 跨海高架 · 最後三格電', levelSec: 160, routeSec: 112, fightAt: 114, deadline: 156, retryAt: 106,
  sky: 0x714986, fog: [0xa65093, 30, 150], backdrop: ['skyway/stage/dusk', [0, -1, -45]], rain: false,
  enemies: plan([
    [3, K, L], [5, K, R], [6, H, L, 's'], [9, Y, R],
    [13, K, R, 'p'], [15, H, L, 's'], [16, K, L], [18, Y, R, 'p'], [20, K, L],
    [24, H, R, 's'], [25, K, R], [27, Y, L, 'p'], [29, K, R, 'p'], [31, H, L, 's'],
    [36, Y, L, 'p'], [37, K, L], [38, Y, R, 'p'], [42, H, L, 's'], [44, K, R],
    [48, K, R], [50, H, R, 's'], [51, Y, R], [53, K, L, 'p'], [55, Y, R, 'p'],
    [60, K, L], [60, K, R], [61, Y, R, 'p'], [63, H, L, 's'], [66, H, R, 's'], [68, K, L],
    [74, Y, L, 'p'], [76, K, R, 'p'], [78, H, L, 's'], [79, K, L], [80, Y, R],
    [84, K, L, 'p'], [85, Y, R], [86, H, R, 's'], [88, K, L, 'p', { dz: -1.2 }], [90, H, L, 's'], [91, K, L],
    [96, Y, R, 'p'], [98, H, L, 's'], [99, K, L], [100, K, R, 'p'], [102, H, R, 's'],
  ]),
  // 物件：side 0 = 跟送電艇同一側（生成時決定）。charge = 直接充電的浮標
  props: ids([
    { kind: 'buoy', at: 15, side: 0 }, { kind: 'jammer', at: 24, side: L }, { kind: 'buoy', at: 30, side: 0 }, { kind: 'anchor', at: 40, side: R },
    { kind: 'buoy', at: 53, side: 0, charge: true }, { kind: 'jammer', at: 65, side: L }, { kind: 'anchor', at: 72, side: L }, { kind: 'buoy', at: 77, side: 0 },
    { kind: 'buoy', at: 95, side: 0, charge: true }, { kind: 'jammer', at: 99, side: R },
  ]),
  drops: ids([{ at: 11, weapon: 'fork' }, { at: 35, weapon: 'twin' }, { at: 59, weapon: 'swarm' }, { at: 83, weapon: 'fork' }, { at: 107, choice: ['fork', 'twin'], life: 4, heal: 1, refill: true }]),
  teach: [],
  // 送電艇靠哪一側：[從第幾秒, 側]（有威脅時等威脅結束才換）
  skiff: [[0, R], [10, L], [22, R], [46, L], [70, R], [82, L], [106, R]],
  segmentKind: segTable([[10, ['signal', 'causeway', 'causeway', 'cables', 'causeway']], [22, ['windfarm', 'causeway', 'cables']], [34, ['cables', 'cables', 'causeway', 'causeway', 'windfarm', 'windfarm']],
    [46, ['breakwater', 'breakwater', 'breakwater', 'signal', 'causeway', 'causeway']], [58, ['windfarm', 'causeway', 'cables']], [70, ['causeway', 'causeway', 'windfarm', 'windfarm', 'cables', 'cables']],
    [82, ['breakwater', 'breakwater', 'breakwater', 'breakwater', 'signal', 'causeway']], [94, ['cables', 'windfarm', 'causeway']], [106, ['signal', 'causeway', 'causeway', 'windfarm', 'cables', 'causeway']], [112, ['causeway']]],
  ['causeway', 'causeway', 'windfarm', 'causeway'], 'causeway'),   // 首領戰不放有橫梁的段落
  segAsset: (kind) => `skyway/stage/${kind}`,
  sceneAt: (s) => (s >= 112 ? 'boss' : 'skyway'),
  sceneName: { skyway: '跨海高架', boss: '首領 · 逆潮魟', arrival: '發電廠碼頭' },
  hints: [
    { from: 0, to: 4, text: '「看到那三盞綠燈嗎？幫我把它們送到對岸。」' },
    { from: 5.5, to: 9, text: '射掉粉色魚雷！它只打送電艇' },
    { from: 10.5, to: 13.5, text: '分流槍：打中後會連向另一個目標' },
    { from: 14, to: 17, text: '打浮標，替送電艇上一層盾' },
    { from: 22.5, to: 25.5, text: '干擾塔會替魚雷加護盾，先打底座' },
    { from: 38.5, to: 41.5, text: '射斷繫留扣，免去一次側風' },
    { from: 47, to: 49.5, text: '側風來了，送電艇會往外漂' },
    { from: 51.5, to: 54.5, text: '補電浮標：打中恢復一格電' },
    { from: 106, to: 111, text: '「那不是風機，牠在等我們。」　選一把' },
  ],
  bossLines: { 0: '逆潮魟撲過來了', 1: '拆雙翼，別漏掉魚雷', 2: '引牠撲空，打掉腹部繫扣', 3: '朝粉色核心開火', 4: '擊破！' },
  enemyFiles: ['skyway/enemy/kite', 'skyway/enemy/ray', 'skyway/enemy/harpoon'],
  files: ['skyway/boss/manta', 'skyway/prop/anchor', 'skyway/prop/buoy', 'skyway/prop/jammer', 'skyway/prop/skiff', 'skyway/weapon/fork', 'skyway/weapon/fork-token',
    ...['discharge', 'foam', 'gust', 'tether', 'torpedo', 'vortex', 'ward'].map((n) => `skyway/fx/${n}`), ...['breakwater', 'cables', 'causeway', 'dusk', 'signal', 'windfarm'].map((n) => `skyway/stage/${n}`)],
  bossModel: 'skyway/boss/manta', bossName: '逆潮魟',
  endLine: (cells) => (cells >= 3 ? '「這三盞燈，夠把整座廠喊醒。」' : cells > 0 ? `「還剩 ${cells} 格，省著用。」` : '「別鬆手，進廠還有一支手搖閥。」'),
};

// ---------- 03 潮汐機廠：末班驗票 ----------
const V = 'riveter', B = 'bastion', S = 'sparkbug';
const FOUNDRY = {
  id: 3, key: 'foundry', name: '潮汐機廠', title: '03 潮汐機廠 · 末班驗票', levelSec: 180, routeSec: 120, fightAt: 122, deadline: 176, retryAt: 114,
  sky: 0x281b33, fog: [0x96361a, 18, 70], backdrop: ['foundry/stage/furnace', [0, 0, -24]], backdropFrom: 116,   // 爐輪只在首領場地出現 rain: false,
  enemies: plan([
    [4, V, L], [6, B, R], [9, S, L, 'p'],
    [14, B, L, 'p'], [17, V, R, 'p'], [20, B, R], [21, V, L, 'p'],
    [25, V, L], [25.5, B, L, 'p'], [27, S, R, 'p'], [33, V, R, 'p'], [34, S, L],
    [38, S, R, 'p'], [40, B, L], [41, B, R], [44, V, L, 'p'], [45, V, R],
    [49, B, L], [49, V, L], [52, S, R, 'p'], [56, V, L, 'p'], [59, S, R],
    [62, B, R], [63, V, L], [64, B, L, 'p'], [66, S, R, 'p'], [68, S, L],
    [74, B, L, 'p'], [75, B, R], [79, V, R, 'p'], [80, S, L], [81, V, L, 'p'],
    [85, S, R, 'p'], [88, B, R], [89, B, L], [91, V, R, 'p'], [93, V, R, null, { dz: -1.3 }], [94, S, L, 'p'],
    [97, S, R], [97, V, R, 'p'], [98, V, L], [101, B, R, 'p'], [104, V, L, 'p'],
    [108, B, L], [108, B, R], [111, S, R, 'p'], [113, V, L],
  ]),
  props: ids([
    { kind: 'coupler', at: 9, side: R }, { kind: 'valve', at: 14, side: R }, { kind: 'boiler', at: 25, side: L }, { kind: 'coupler', at: 37, side: L }, { kind: 'valve', at: 40, side: R },
    { kind: 'boiler', at: 49, side: L }, { kind: 'coupler', at: 61, side: R }, { kind: 'valve', at: 63, side: R }, { kind: 'boiler', at: 63, side: L }, { kind: 'coupler', at: 85, side: L },
    { kind: 'valve', at: 88, side: R }, { kind: 'boiler', at: 93, side: R }, { kind: 'coupler', at: 105, side: R }, { kind: 'valve', at: 109, side: L },
  ]),
  drops: ids([{ at: 20, weapon: 'breaker' }, { at: 45, weapon: 'rail' }, { at: 69, refill: true }, { at: 74, weapon: 'breaker' }, { at: 97, weapon: 'scatter' }, { at: 115, choice: ['breaker', 'rail'], life: 4, heal: 1, refill: true }]),
  teach: [],
  // 地面帶：at = 判定秒（提前 1.5 秒預警）。steam = 可以打閥解除的蒸汽帶；press = 只能移動躲的沖壓帶
  bands: ids([{ at: 16, kind: 'steam' }, { at: 32, kind: 'press' }, { at: 42, kind: 'steam' }, { at: 52, kind: 'press' }, { at: 56, kind: 'press' }, { at: 65, kind: 'steam' },
    { at: 78, kind: 'press' }, { at: 90, kind: 'steam' }, { at: 101, kind: 'press' }, { at: 111, kind: 'steam' }]),
  segmentKind: segTable([[12, ['forge', 'forge', 'coolant', 'coolant', 'coolant', 'coolant']], [24, ['press', 'press', 'press', 'coolant', 'coolant', 'coolant']], [36, ['dynamos', 'dynamos', 'forge', 'forge', 'press', 'press']],
    [48, ['coolant', 'coolant', 'coolant', 'coolant', 'forge', 'forge']], [60, ['press', 'dynamos', 'forge']], [72, ['coolant', 'coolant', 'coolant', 'dynamos', 'dynamos', 'dynamos']],
    [84, ['forge', 'forge', 'kiln', 'kiln', 'kiln', 'kiln']], [96, ['press', 'press', 'press', 'coolant', 'coolant', 'coolant']], [108, ['dynamos', 'dynamos', 'press', 'press', 'kiln', 'kiln']],
    [120, ['coolant', 'coolant', 'coolant', 'kiln', 'kiln', 'kiln']]], ['kiln'], 'station'),
  segAsset: (kind) => (kind === 'station' ? 'scene/station' : `foundry/stage/${kind}`),
  sceneAt: (s) => (s >= 120 ? 'boss' : 'foundry'),
  sceneName: { foundry: '潮汐機廠', boss: '首領 · 驗票鉗', arrival: '終點站' },
  hints: [
    { from: 0, to: 3.5, text: '「等綠燈，再動手。紅的那顆是鍋爐！」' },
    { from: 5, to: 8, text: '盾牆要等它自己張開才打得進去' },
    { from: 12.5, to: 16, text: '打冷卻閥：花一格電，盾牆全開、關掉蒸汽帶' },
    { from: 19, to: 22, text: '破鉚槍：第一發敲開裝甲' },
    { from: 23.5, to: 26.5, text: '橘色鍋爐會炸開旁邊的小怪' },
    { from: 29.5, to: 32.5, text: '紅帶落下前，往白箭頭的方向移開' },
    { from: 36, to: 38.5, text: '黃色接頭：補一格冷卻電' },
    { from: 114, to: 119, text: '補給到了　選一把' },
  ],
  bossLines: { 0: '驗票鉗降下來了', 1: '等沖頭落下，拆兩側綠鎖', 2: '鉗口張開時，射斷黃插銷', 3: '等核心降溫，打掉過載環', 4: '末班車，乘客 27 名。驗票完成。' },
  enemyFiles: ['foundry/enemy/riveter', 'foundry/enemy/sparkbug', 'foundry/enemy/bastion'],
  files: ['foundry/boss/punchclock', 'foundry/prop/boiler', 'foundry/prop/coupler', 'foundry/prop/valve', 'foundry/weapon/breaker', 'foundry/weapon/breaker-token',
    ...['fissure', 'grind', 'heat', 'piston', 'rivet', 'slag', 'steam'].map((n) => `foundry/fx/${n}`), ...['coolant', 'dynamos', 'forge', 'furnace', 'kiln', 'press'].map((n) => `foundry/stage/${n}`)],
  bossModel: 'foundry/boss/punchclock', bossName: '驗票鉗',
  endLine: () => '車窗倒映出滿車乘客，末排的小孩把一張剪出星星的車票貼上玻璃。',
};

const SURGE = {
  id: 1, key: 'surge', name: '雨棚夜市', title: '01 誰把夜市裝上車了？', levelSec: 150, routeSec: 110, fightAt: 112, deadline: 146, retryAt: 106,
  enemies: SURGE_ENEMIES, props: SURGE_PROPS, drops: SURGE_DROPS, teach: SURGE_TEACH, segmentKind: seg1, sceneAt: scene1, sceneName: SCENE_NAME, hints: HINTS, bossName: '吞街者',
};
export const LEVELS = { 1: SURGE, 2: SKYWAY, 3: FOUNDRY };
export const LEVEL_COUNT = 3;
export const levelOf = (n) => LEVELS[n] || SURGE;

// ---------- 首領的幾何（模型局部值，要加上根位置） ----------
export const MANTA = {
  root: [0, 3.5, -9.5], from: [0, 9, -40], intake: [2.97, 0.188, 1.932], intakeR: 0.46, muzzle: [1.708, -0.523, 2.034], turbineHp: [5, 8],
  launchEvery: 3, launchFire: 1, diveEvery: 4, diveWarn: 0.25, diveHit: 1.5, clasp: [0, 2.2, -8.3], claspAt: 2, claspSec: 2, clasps: 2,
  core: [0, -0.276, 2.26], coreR: 0.54, coreHp: [12, 19], open: 0.7, coreEvery: 3,
};
export const PUNCH = {
  root: [0, 0, -9.5], from: [0, 0, -30], latch: [3.18, 4.151, 2.495], latchR: 0.48, face: [3.18, 0.051, 1.676], latchHp: [3, 5],
  punchEvery: 3.5, land: 1, waveFly: 0.75, lit: 1.5, litValve: 3, crushEvery: 4, crushHit: 0.75, crushSafe: [0.55, 1.45], pinAt: 1.5, pinSec: 2, pins: [[-1.5, 2.4, -6.7], [1.5, 2.4, -6.7]], pinNeed: 2,
  core: [0, 2.649, 2.126], coreR: 0.67, coreHp: [14, 22], vent: 0.7, cycle: 4, hot: 1.5, rivetAt: 0.94,
};
export const SKIFF = { y: 1.15, z: -4.8, x: 1.65, center: [0, 0.1, 0.76], move: 1.5, cells: 3 };
export const skiffCenter = (x) => [x + SKIFF.center[0], SKIFF.y + SKIFF.center[1], SKIFF.z + SKIFF.center[2]];

// ---------- 彎道與區域覆寫、跳蹲障礙（docs/GUN_BENDS_ROUTE.md） ----------
// [起始段號, 素材前綴, 依序放置]：S 直、L 左彎、R 右彎，每個字母一段（12 m、2 秒）；每兩組一左一右，朝向回到原方向
const BENDS = {
  1: [[2, 'shrine', 'SRRS'], [6, 'arcade', 'SLLS'], [16, 'arcade', 'SLLS'], [20, 'shrine', 'SRRS'], [35, 'trawlers', 'RRS'], [38, 'cape', 'LLS']],
  2: [[1, 'cape', 'SLLS'], [5, 'trawlers', 'SRRS'], [12, 'trawlers', 'SRRS'], [16, 'cape', 'LLS'], [23, 'cape', 'SRRS'], [27, 'trawlers', 'SLLS'], [41, 'trawlers', 'LLS'], [44, 'cape', 'SRRS']],
  3: [[2, 'glass', 'SRRS'], [6, 'smelter', 'SLLS'], [12, 'smelter', 'SLLS'], [16, 'glass', 'SRRS'], [29, 'glass', 'SLLS'], [33, 'smelter', 'SRRS'], [46, 'smelter', 'SRRS'], [50, 'glass', 'SLLS']],
};
// 障礙：T = 玩家通過的關卡秒數（里程 6×T），全寬、不能繞、不能射掉。theme = 模型款式
const HAZARDS = {
  1: [[5.5, 'jump', 'market'], [17.5, 'duck', 'market'], [61.5, 'jump', 'works'], [72, 'duck', 'coast'], [95, 'jump', 'works']],
  2: [[5.5, 'duck', 'coast'], [23, 'jump', 'coast'], [47.5, 'duck', 'coast'], [72, 'jump', 'coast'], [95, 'duck', 'coast']],
  3: [[6, 'jump', 'works'], [37, 'duck', 'works'], [49, 'jump', 'works'], [71.5, 'duck', 'works'], [108.5, 'jump', 'works']],
};
const WORD = { S: 'straight', L: 'left', R: 'right' };
export const AREA_NAME = { shrine: '廟口', arcade: '電玩街', trawlers: '漁船外堤', cape: '燈塔岬角', glass: '水下觀察廊', smelter: '澆鑄線' };
// 動作的有效片段（從動畫起點算，秒）：跳在 0.31–0.84 離地夠高，蹲在 0.22–0.98 維持低姿。整段動畫 1.2 秒；可預先緩衝 0.12 秒
export const ACTION = { jump: { from: 0.31, to: 0.84 }, duck: { from: 0.22, to: 0.98 }, len: 1.2, buffer: 0.12 };
export const HAZARD = { see: 3, label: 2, flash: 0.58, hide: 0.08, ext: 1.5 };
for (const n of [1, 2, 3]) {
  const L = LEVELS[n], over = new Map();
  for (const [from, area, seq] of BENDS[n]) [...seq].forEach((c, i) => over.set(from + i, { area, turn: c, kind: `${area}-${WORD[c]}` }));
  const kind0 = L.segmentKind, asset0 = L.segAsset, scene0 = L.sceneAt, names0 = L.sceneName;
  L.over = over;
  L.turnOf = (i) => over.get(i)?.turn || 'S';
  L.segmentKind = (i, arriveSeg = Infinity) => (i < arriveSeg && over.has(i) ? over.get(i).kind : kind0(i, arriveSeg));  // 進站優先
  L.segAsset = (kind) => (AREA_NAME[kind.split('-')[0]] && kind.includes('-') ? `bends/stage/${kind}` : asset0 ? asset0(kind) : null);
  L.sceneName = { ...names0, ...AREA_NAME };
  L.areaAt = (s) => over.get(Math.floor(s / 2))?.area || null;                   // 顯示名稱依覆寫後的段落
  L.sceneAt0 = scene0;
  L.hazards = HAZARDS[n].map(([at, act, theme], i) => ({ id: i + 1, at, act, theme }));
  const near = (t, d) => L.hazards.some((h) => Math.abs(h.at - t) <= d);
  // 障礙預警期間的物件與補給：可射擊／拾取時間延長 1.5 秒
  L.props = L.props.map((p) => (near(p.at, 2) ? { ...p, ext: HAZARD.ext } : p));
  L.drops = L.drops.map((d) => (near(d.at, 2.5) ? { ...d, life: (d.life || 3) + HAZARD.ext } : d));
  L.bendFiles = [...new Set([...over.values()].map((o) => `bends/stage/${o.kind}`)), ...new Set(L.hazards.map((h) => `bends/hazard/${h.theme}-${h.act}`))];
  if (n === 1) L.hints = [{ from: 0, to: 3.4, text: '新動作：手機短促往上＝跳　往下＝蹲（也可以按手機上的跳／蹲鍵）' }, ...L.hints.filter((h) => h.from >= 3.4 || h.to <= 0)];   // 開場示範兩種動作
  registerPath(n, L.turnOf);
}
export { pathOf };
