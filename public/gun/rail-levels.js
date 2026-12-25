// 《末班車》三關的關卡定義：時長、街段、時間表、提示、首領時間。伺服器與顯示端共用。
// 第一關的資料在 rail-shared.js（SURGE_*）；第二、三關的表在這裡，一律用秒寫，建立排程時轉成拍（只轉一次）。
import {
  BEAT, RAIL_TYPES, planEnemy, segmentKind as seg1, sceneAt as scene1, SCENE_NAME, HINTS, SURGE_ENEMIES, SURGE_PROPS, SURGE_DROPS, SURGE_TEACH,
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

// ---------- 04 雲端都會、05 中央核心（docs/GUN_04_METRO.md、GUN_05_NEXUS.md） ----------
// 表上寫的是「首彈抵達秒數」：先扣飛行與蓄力，再定 Attack 起點與入場時刻。mark = 會開火；沒有 = 黃框加分機
// hold = [from, to]：這段時間（解碼）不能現身也不能標記 → 入場延到收牌；來不及留 1.5 秒預警就取消這一發
export function arrivePlan(sec, type, side, mark, o = {}) {
  const T = RAIL_TYPES[type], pre = T.fire + T.flight;                          // Attack 開始到抵達（拍）
  const cue = sec / BEAT - pre, hold = o.hold;
  let sb, atk = !!mark;
  if (hold && cue - T.lead < hold[1] / BEAT && sec > hold[0]) { sb = hold[1] / BEAT; if (cue < sb && sec - hold[1] < 1.5) atk = false; }
  const e = planEnemy({ cue: Math.max(cue, sb ?? -Infinity), type, side, atk, bonus: !mark, sb, ...o });
  if (atk && sb != null && cue < sb) { e.as = sb; e.fb = sec / BEAT - T.flight; e.ab = sec / BEAT; e.lb = e.fb + 1; e.eb = e.lb + 3; }   // 現身就標記，抵達時刻不變
  return e;
}
const arrive = (rows, holds = []) => rows.map(([sec, type, side, mark]) => arrivePlan(sec, type, side, mark, { hold: holds.find((h) => sec > h[0] && sec - 3.2 < h[1]) })).sort((a, b) => a.sb - b.sb);
const W4 = 'swift', M4 = 'marshal', C5 = 'scribe', P5 = 'prism';
// 分流：10、46、82 秒亮出兩面路牌 4 秒；20、56、92 秒起換佈景，每段 20 秒
export const FORK = { at: [10, 46, 82], show: 4, start: [20, 56, 92], len: 20, pos: [1.65, 2.25, -11], rewardAt: 2, multFrom: 3, multTo: 19, mult: 1.5,
  // 各分流的敵波（相對區間起點的抵達秒數）；第二次分流左右互換
  garden: [[4, W4, L, 1], [12, W4, R, 1], [9, M4, R, 0]], express: [[3, M4, R, 1], [10, W4, L, 1], [11.5, W4, R, 1], [13, M4, L, 1]] };
export const forkWave = (i, pick) => (pick === 'R' ? FORK.express : FORK.garden).map(([sec, type, side, mark]) => arrivePlan(FORK.start[i] + sec, type, i === 1 ? -side : side, mark)).sort((a, b) => a.sb - b.sb);
const METRO = {
  id: 4, key: 'metro', name: '雲端都會', title: '04 雲端都會 · 逆向放行', levelSec: 186, routeSec: 120, fightAt: 122, deadline: 182, retryAt: 116,
  sky: 0x785394, fog: [0xad749b, 16, 66], backdrop: ['metro/stage/horizon', [0, -4, -74]], rain: false,
  enemies: arrive([[3, W4, L, 1], [17, M4, R, 1], [43, W4, L, 1], [53, W4, R, 1], [79, W4, R, 1], [89, M4, L, 1]]),
  props: [], teach: [],
  drops: ids([{ at: 116, choice: ['twin', 'fork'], life: 4, heal: 1, refill: true }]),
  loop: 'runway', end: 'station',
  sceneName: { metro: '雲端都會', boss: '首領 · 千眼調度長', arrival: '中央核心入口' },
  hints: [
    { from: 0, to: 4, text: '「載客 27，核准 0。」搶回調度權，替乘客找一條回家的路' },
    { from: 10, to: 14, text: '射左走花園，射右搶快線' },
    { from: 46, to: 50, text: '補給還是加分？' },
    { from: 82, to: 86, text: '最後一次分流：每條快線讓調度長開場少 1 格' },
    { from: 116, to: 119.5, text: '補給到了　選一把' },
  ],
  bossLines: { 0: '千眼調度長展開羽屏', 1: '截斷亮側航線，等胸甲打開', 4: '第 27 位乘客已登車。目的地欄位遭刪除。' },
  enemyFiles: ['metro/enemy/swift', 'metro/enemy/marshal'],
  files: ['metro/boss/peacock', 'metro/prop/local', 'metro/prop/express', 'metro/fx/dart', 'metro/fx/plume', 'metro/fx/slipstream', 'metro/stage/horizon', 'scene/station', 'skyway/weapon/fork', 'skyway/weapon/fork-token'],
  bossModel: 'metro/boss/peacock', bossName: '千眼調度長',
  endLine: () => '「第 27 位乘客已登車。目的地欄位遭刪除。」',
};
// 回聲解碼：0 = △ delta（左）、1 = ◇ diamond（中）、2 = ★ star（右）
export const ECHO = { at: [12, 48, 86], seq: [[0, 1], [2, 0, 1], [1, 2, 0, 2]], len: 8, cue: 0.5, open: 2, close: 7, stall: 1.5, errHint: 0.5, dup: 0.15,
  kinds: ['delta', 'diamond', 'star'], sign: ['△', '◇', '★'], x: [-2.2, 0, 2.2], y: 2.35, z: -10, each: 9, solo: 500,
  boss: [[0, 2, 1], [1, 0, 2], [2, 1, 0, 1], [0, 1, 2, 0]], bossX: 1.65, bossY: 2.75, bossAhead: 1.8, bossScale: 0.74 };
const HOLDS5 = ECHO.at.map((t) => [t, t + ECHO.len]);
const NEXUS = {
  id: 5, key: 'nexus', name: '中央核心', title: '05 中央核心 · 把終點寫回去', levelSec: 206, routeSec: 128, fightAt: 130, deadline: 202, retryAt: 124,
  sky: 0x0a0921, fog: [0x432233, 20, 84], backdrop: ['nexus/stage/eclipse', [0, 0, -70]], rain: false,
  enemies: arrive([...[[3, L], [9, R], [23, L], [31, R], [39, L], [46, R], [64, L], [74, R], [83, L], [98, R], [105, L], [113, R], [122, L]].map(([t, sd]) => [t, C5, sd, 1]),
    ...[[29, R], [58, L], [67, R], [80, L], [116, R]].map(([t, sd]) => [t, P5, sd, 1])], HOLDS5),
  props: [], teach: [],
  drops: ids([{ at: 21, weapon: 'fork' }, { at: 62, weapon: 'swarm' }, { at: 95, weapon: 'twin' }, { at: 124, choice: ['rail', 'twin'], life: 4, heal: 1, refill: true }]),
  loop: 'axis', end: 'station',
  sceneName: { nexus: '中央核心', boss: '最終首領 · 零時星盤', arrival: '終點站　家' },
  hints: [
    { from: 0, to: 4, text: '中控把 27 位乘客標成「無目的地」。每組訊號是九張車票' },
    { from: 27.2, to: 30, text: '稜鏡會投下兩條光束，站到中間的空隙' },
    { from: 124, to: 127.5, text: '補給到了　選一把' },
  ],
  bossLines: { 0: '零時星盤開始轉動', 1: '照順序射回聲，等星盤停轉', 4: '終點站　家' },
  enemyFiles: ['nexus/enemy/scribe', 'nexus/enemy/prism'],
  files: ['nexus/boss/orrery', 'nexus/prop/delta', 'nexus/prop/diamond', 'nexus/prop/star', 'nexus/fx/pulse', 'nexus/fx/sundown', 'nexus/fx/unlock', 'nexus/stage/eclipse', 'scene/station', 'skyway/weapon/fork', 'skyway/weapon/fork-token'],
  bossModel: 'nexus/boss/orrery', bossName: '零時星盤',
  endLine: () => '黑底漸亮成清晨的天空。發車表最後一欄寫著：終點站　家。',
};
// 兩隻首領共用的節奏（輪內秒數）：槍在 Fire 動畫第 1 秒出膛、飛 0.65 秒；胸甲 Open 0.45 秒後可打，最後 0.45 秒 Close
export const DUEL = { fireAt: 1, fly: 0.65, lock: 0.45, open: 0.45, cap: [5, 8], scale: 1.17, root: [0, 4.18, -8.2], from: [0, 10, -42], muzzle: [2.053, -0.688, 0.799] };
export const PEACOCK = { ...DUEL, hp: [12, 20], minHp: 6, round: 15, rounds: 4, lit: ['L', 'R', 'R', 'L'], cutUntil: 3, cutPos: [3.55, 3.45, -7.2], cutScale: 0.6,
  arrive: { L: 4.2, R: 5.7, V: 7.7 }, volleyFrom: 2, openAt: 8, closeAt: 13, core: [0, -0.676, 1.248], coreR: 0.46 };
export const ORRERY = { ...DUEL, hp: [14, 24], round: 18, rounds: 4, arrive: { L: 9.3, R: 10.8, V: 10.8 }, volleyFrom: 2, openAt: 11, closeAt: 16, core: [0, 0, 1.644], coreR: 0.8 };
export const duelPart = (G, pos, local, sgn = 1) => [pos[0] + local[0] * G.scale * sgn, pos[1] + local[1] * G.scale, pos[2] + local[2] * G.scale];

const SURGE = {
  id: 1, key: 'surge', name: '雨棚夜市', title: '01 誰把夜市裝上車了？', levelSec: 150, routeSec: 110, fightAt: 112, deadline: 146, retryAt: 106,
  enemies: SURGE_ENEMIES, props: SURGE_PROPS, drops: SURGE_DROPS, teach: SURGE_TEACH, segmentKind: seg1, sceneAt: scene1, sceneName: SCENE_NAME, hints: HINTS, bossName: '吞街者',
};
export const LEVELS = { 1: SURGE, 2: SKYWAY, 3: FOUNDRY, 4: METRO, 5: NEXUS };
export const LEVEL_COUNT = 5;
export const levelOf = (n) => LEVELS[n] || (n >= 100 ? expressLevel(n) : null) || SURGE;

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
  // 第四關：分流區間（第四欄 = 第幾次分流）只換區域，彎度與出口兩條線共用
  4: [[0, 'rooftop', 'SSRRSSLLSS'], [10, 'orchard', 'SLLSSRRSSS', 0], [20, 'rooftop', 'SRSSSLSS'], [28, 'orchard', 'SRRSLLSSSS', 1], [38, 'rooftop', 'SLSSSRSS'], [46, 'orchard', 'SLLSRRSSSS', 2], [56, 'runway', 'SSSS']],
  5: [[0, 'vault', 'SSLLSRRS'], [8, 'vault', 'SSSRRLLS'], [16, 'mirror', 'SLLSSRRS'], [24, 'mirror', 'SSSSRLLR'], [32, 'abyss', 'SRRSLLSS'], [40, 'abyss', 'LRSSSSSS'], [48, 'axis', 'SLLSRRSS'], [56, 'axis', 'SRLLRSSS']],
};
// 障礙：T = 玩家通過的關卡秒數（里程 6×T），全寬、不能繞、不能射掉。theme = 模型款式
const HAZARDS = {
  1: [[5.5, 'jump', 'market'], [17.5, 'duck', 'market'], [61.5, 'jump', 'works'], [72, 'duck', 'coast'], [95, 'jump', 'works']],
  2: [[5.5, 'duck', 'coast'], [23, 'jump', 'coast'], [47.5, 'duck', 'coast'], [72, 'jump', 'coast'], [95, 'duck', 'coast']],
  3: [[6, 'jump', 'works'], [37, 'duck', 'works'], [49, 'jump', 'works'], [71.5, 'duck', 'works'], [108.5, 'jump', 'works']],
  4: [[6, 'jump'], [27, 'duck'], [36, 'jump'], [63, 'jump'], [72, 'duck'], [99, 'duck'], [108, 'jump'], [114, 'duck']].map(([t, a]) => [t, a, 'metro']),
  5: [[6, 'duck'], [25, 'jump'], [35, 'duck'], [43, 'jump'], [60, 'duck'], [70, 'jump'], [77, 'duck'], [101, 'jump'], [109, 'duck'], [119, 'jump']].map(([t, a]) => [t, a, 'nexus']),
};
// 障礙模型：第四、五關在各自的資料夾（{key}/hazard/{key}-{jump|duck}），前三關共用 bends/hazard/
export const hazardAsset = (h) => (h.theme === 'metro' || h.theme === 'nexus' ? `${h.theme}/hazard/${h.theme}-${h.act}` : `bends/hazard/${h.theme}-${h.act}`);
const AREA_ROOT = { rooftop: 'metro', orchard: 'metro', exchange: 'metro', runway: 'metro', vault: 'nexus', mirror: 'nexus', abyss: 'nexus', axis: 'nexus' };
const BRANCH = { L: 'orchard', R: 'exchange' };                                  // 分流結果 → 區域；還沒決定先用花園
const WORD = { S: 'straight', L: 'left', R: 'right' };
export const AREA_NAME = { shrine: '廟口', arcade: '電玩街', trawlers: '漁船外堤', cape: '燈塔岬角', glass: '水下觀察廊', smelter: '澆鑄線',
  rooftop: '天台霓虹街', orchard: '空中花園', exchange: '懸軌轉乘站', runway: '雲海起降台', vault: '記憶庫', mirror: '紅鏡門', abyss: '失重深井', axis: '零時軸' };
// 動作的有效片段（從動畫起點算，秒）：跳在 0.31–0.84 離地夠高，蹲在 0.22–0.98 維持低姿。整段動畫 1.2 秒；可預先緩衝 0.12 秒
export const ACTION = { jump: { from: 0.31, to: 0.84 }, duck: { from: 0.22, to: 0.98 }, len: 1.2, buffer: 0.12 };
export const HAZARD = { see: 3, label: 2, flash: 0.58, hide: 0.08, ext: 1.5 };
for (const n of [1, 2, 3, 4, 5]) {
  const L = LEVELS[n], over = new Map();
  for (const [from, area, seq, branch] of BENDS[n]) [...seq].forEach((c, i) => over.set(from + i, { area, turn: c, branch }));
  // picks = 這個房間三次分流的結果（['L','R',null]）；只有第四關用得到，其他關忽略。全域的 LEVELS 與路徑不因選擇而改
  const areaOf = (o, picks) => (o.branch != null ? BRANCH[picks?.[o.branch]] || BRANCH.L : o.area);
  if (L.loop) { L.segmentKind = (i, arriveSeg = Infinity) => (i >= arriveSeg ? L.end : `${L.loop}-straight`); L.sceneAt = (s) => (s >= L.routeSec ? 'boss' : L.key); }
  const kind0 = L.segmentKind, asset0 = L.segAsset, scene0 = L.sceneAt, names0 = L.sceneName;
  L.over = over;
  L.turnOf = (i) => over.get(i)?.turn || 'S';
  L.segmentKind = (i, arriveSeg = Infinity, picks) => (i < arriveSeg && over.has(i) ? `${areaOf(over.get(i), picks)}-${WORD[over.get(i).turn]}` : kind0(i, arriveSeg));  // 進站優先
  L.segAsset = (kind) => { const [area, dir] = kind.split('-'); return dir && AREA_NAME[area] ? `${AREA_ROOT[area] || 'bends'}/stage/${kind}` : kind === 'station' ? 'scene/station' : asset0 ? asset0(kind) : null; };
  L.sceneName = { ...names0, ...AREA_NAME };
  L.areaAt = (s, picks) => { const o = over.get(Math.floor(s / 2)); return o ? areaOf(o, picks) : null; };   // 顯示名稱依覆寫後的段落
  L.sceneAt0 = scene0;
  L.hazards = HAZARDS[n].map(([at, act, theme], i) => ({ id: i + 1, at, act, theme }));
  const near = (t, d) => L.hazards.some((h) => Math.abs(h.at - t) <= d);
  // 障礙預警期間的物件與補給：可射擊／拾取時間延長 1.5 秒
  L.props = L.props.map((p) => (near(p.at, 2) ? { ...p, ext: HAZARD.ext } : p));
  L.drops = L.drops.map((d) => (near(d.at, 2.5) ? { ...d, life: (d.life || 3) + HAZARD.ext } : d));
  const kinds = new Set();
  for (const o of over.values()) for (const a of o.branch != null ? Object.values(BRANCH) : [o.area]) kinds.add(`${a}-${WORD[o.turn]}`);   // 分流的兩種區域都先進快取
  if (L.loop) kinds.add(`${L.loop}-straight`);
  L.bendFiles = [...[...kinds].map((k) => L.segAsset(k)), ...new Set(L.hazards.map(hazardAsset))];
  if (n === 1) L.hints = [{ from: 0, to: 3.4, text: '新動作：手機短促往上＝跳　往下＝蹲（也可以按手機上的跳／蹲鍵）' }, ...L.hints.filter((h) => h.from >= 3.4 || h.to <= 0)];   // 開場示範兩種動作
  registerPath(n, L.turnOf);
}

// ====================== 夜班快線：三個隨機區（各 60 秒）＋一隻隨機首領 ======================
// 關卡編號 = 100 + 區域排列 × 5 +（首領 − 1）。伺服器與顯示端用同一個編號各自組出同一份關卡資料（決定性的，不靠傳輸）。
// 每區取該關的前 60 秒重新收尾：末三秒停火（尾段預警超界的敵人整組移除）、彎道補回正、障礙只留 56 秒前的。
export const ZONE_KEY = { 1: 'market', 2: 'skyway', 3: 'foundry', 4: 'metro', 5: 'nexus' };
export const EXPRESS = { zoneSec: 60, zones: 3, quiet: 3, draftSec: 10, gantry: [0, 0, -8], badge: [1.69, 2.33, 0], badgeR: 0.84, impactR: 1.8, reserve: 4, recover: 2, focusN: 3, focusPts: 150, guardStep: 1, guardMax: 3,
  mods: { recover: ['餘電回收', '完美側閃回復兩發彈藥'], impact: ['落地反擊', '跳過障礙後，下一發震爆'], pierce: ['低姿蓄能', '蹲過橫桿後，下一發貫穿'],
    salvage: ['拆解專家', '破壞場景物件延長連擊'], reserve: ['緊急供電', '每區首次空彈自動補四發'], focus: ['精準校準', '連中三次弱點獲得額外分數'] } };
export const EX_IDS = Object.keys(EXPRESS.mods);
const PERMS = [];
for (let a = 1; a <= 5; a++) for (let b = 1; b <= 5; b++) for (let c = 1; c <= 5; c++) if (a !== b && b !== c && a !== c) PERMS.push([a, b, c]);
export const expressId = (zones, boss) => 100 + PERMS.findIndex((q) => q.every((v, i) => v === zones[i])) * 5 + (boss - 1);
export const expressSpec = (id) => { const k = id - 100, zones = PERMS[Math.floor(k / 5)]; return zones ? { zones, boss: k % 5 + 1 } : null; };
const BEAT_KEYS = ['sb', 'cb', 'as', 'fb', 'ab', 'lb', 'eb'];
const EXPRESS_CACHE = new Map();
// 這一區的 30 段轉向：頭尾各留一段直線，從尾端把沒成對的彎改回直線，直到出口朝向回正
export function zoneTurns(L) {
  const t = Array.from({ length: 30 }, (_, i) => L.turnOf(i));
  t[0] = 'S'; t[29] = 'S';
  const net = () => t.reduce((n, c) => n + (c === 'R') - (c === 'L'), 0);
  for (let i = 28; i > 0 && net() !== 0; i--) if ((t[i] === 'R' && net() > 0) || (t[i] === 'L' && net() < 0)) t[i] = 'S';
  return t;
}
export function expressLevel(id) {
  if (EXPRESS_CACHE.has(id)) return EXPRESS_CACHE.get(id);
  const spec = expressSpec(id);
  if (!spec) return null;
  const { zones, boss } = spec, Z = EXPRESS.zoneSec, Lb = LEVELS[boss], route = Z * zones.length, routeB = Lb.routeSec, last = Z - EXPRESS.quiet;
  const turns = zones.flatMap((lv) => zoneTurns(LEVELS[lv]));
  const enemies = [], props = [], drops = [], hazards = [], bands = [], skiff = [], hints = [];
  zones.forEach((lv, z) => {
    const L = LEVELS[lv], off = z * Z, ob = off / BEAT;
    for (const e of L.enemies) {
      const end = (e.atk ? e.ab : e.cb) * BEAT;                                 // 開火的看抵達、加分機看亮燈
      if (e.sb < 0 || end > last) continue;
      const o = { ...e, zl: lv }; for (const k of BEAT_KEYS) if (typeof o[k] === 'number') o[k] += ob;
      enemies.push(o);
    }
    L.props.forEach((p, i) => { if (p.at + 2.5 <= last) props.push({ ...p, id: (z + 1) * 100 + i, at: p.at + off, zl: lv }); });
    for (const d of L.drops) if (d.at <= Z - 8) drops.push({ ...d, id: `z${z}-${d.id}`, at: d.at + off, unless: undefined });
    for (const h of L.hazards) if (h.at <= Z - 4) hazards.push({ ...h, at: h.at + off });
    for (const b of L.bands || []) if (b.at <= Z - 4) bands.push({ ...b, id: `z${z}-${b.id}`, at: b.at + off });
    if (lv === 2) for (const [from, sd] of L.skiff) if (from < Z) skiff.push([from + off, sd]);
    hints.push({ from: off, to: off + 3.2, text: `夜班快線　第 ${z + 1} 區　${L.name}` });
    if (lv === 4) { drops.push({ id: `z${z}-supply`, at: off + 46, refill: true }); hints.push({ from: off + 10, to: off + 14, text: '射左走花園，射右搶快線' }); }   // 第二次選牌改成直線補給
  });
  if (boss === 2) skiff.push([route, skiff.length ? skiff[skiff.length - 1][1] : 1]);   // 逆潮魟要有艇：沒抽到高架也給一艘
  hints.push({ from: route - 3, to: route + 1.5, text: `前方首領　${Lb.bossName}　補一格保險絲、補滿彈匣` });
  const zi = (s) => Math.min(zones.length - 1, Math.max(0, Math.floor(s / Z)));
  const zoneOf = (i) => LEVELS[zones[Math.min(zones.length - 1, Math.floor(i / 30))]];
  const bseg = (i) => Math.floor(routeB / 2) + (i - zones.length * 30);
  const views = zones.map((lv, z) => { const L = LEVELS[lv]; return { id: lv, sky: L.sky, fog: L.fog, backdrop: L.backdrop, backdropFrom: L.backdropFrom != null ? L.backdropFrom + z * Z : undefined, sceneAt: (t) => L.sceneAt(t - z * Z) }; });
  const bossView = { id: boss, sky: Lb.sky, fog: Lb.fog, backdrop: Lb.backdrop, backdropFrom: Lb.backdropFrom != null ? Lb.backdropFrom - routeB + route : undefined, sceneAt: (t) => Lb.sceneAt(routeB + (t - route)) };
  const used = [...new Set([...zones, boss])];
  const owner = new Map();
  const L = {
    id, key: 'express', express: { zones, boss }, name: '夜班快線', title: '夜班快線', bossShift: route - routeB,
    routeSec: route, fightAt: route + 2, deadline: route + 2 + (Lb.deadline - Lb.fightAt), levelSec: route + 2 + (Lb.deadline - Lb.fightAt) + 4, retryAt: route - 4,
    enemies: enemies.sort((a, b) => a.sb - b.sb), props, drops, hazards: hazards.map((h, i) => ({ ...h, id: i + 1 })), teach: [], bands, skiff, hints,
    forks: zones.includes(4) ? [{ at: zones.indexOf(4) * Z + FORK.at[0], start: zones.indexOf(4) * Z + FORK.start[0] }] : [],
    echoAt: zones.includes(5) ? [zones.indexOf(5) * Z + ECHO.at[0], zones.indexOf(5) * Z + ECHO.at[1]] : [],
    skiffWin: zones.includes(2) ? [zones.indexOf(2) * Z, zones.indexOf(2) * Z + Z] : null,
    turnOf: (i) => (i >= 0 && i < turns.length ? turns[i] : 'S'),
    segmentKind: (i, arriveSeg = Infinity, picks) => {
      if (i >= turns.length || i >= arriveSeg) return Lb.segmentKind(bseg(i), arriveSeg === Infinity ? Infinity : bseg(arriveSeg), picks);
      const Lz = zoneOf(Math.max(0, i)), k0 = Lz.segmentKind(((i % 30) + 30) % 30, Infinity, picks), [area, dir] = k0.split('-');
      return dir && AREA_NAME[area] ? `${area}-${WORD[i < 0 ? 'S' : turns[i]]}` : k0;
    },
    segAsset: (kind) => owner.get(kind) ?? null,                                   // 佈景種類 → 出產它的那一關的檔案（沒有就落回第一關原本的）
    sceneAt: (s) => (s >= route ? 'boss' : LEVELS[zones[zi(s)]].sceneAt(s - zi(s) * Z)),
    areaAt: (s, picks) => (s >= route ? null : LEVELS[zones[zi(s)]].areaAt(s - zi(s) * Z, picks)),
    sceneName: Object.assign({}, ...used.map((lv) => LEVELS[lv].sceneName), { boss: `首領 · ${Lb.bossName}`, arrival: '夜班快線　收班' }),
    view: (t) => (t >= route - 1 ? bossView : views[zi(t)]),
    zoneAt: (t) => (t >= route ? null : zones[zi(t)]),
    bossLines: Lb.bossLines, bossModel: Lb.bossModel, bossName: Lb.bossName, endLine: () => `本班路線：${zones.map((lv) => LEVELS[lv].name).join(' → ')} → ${Lb.bossName}`,
    sky: Lb.sky, fog: Lb.fog, backdrop: null,
    enemyFiles: [...new Set(used.flatMap((lv) => LEVELS[lv].enemyFiles || []))],
    files: [...new Set([...used.flatMap((lv) => LEVELS[lv].files || []), 'express/ui/gantry', ...EX_IDS.flatMap((k) => [`express/card/${k}`, `express/fx/${k}`])])],
  };
  // 每一段用得到的佈景都列進預載（分流兩種區域都算）
  for (let i = -3; i < turns.length + 50; i++) for (const pk of ['L', 'R']) for (const arr of [Infinity, turns.length + 2]) {
    const k = L.segmentKind(i, arr, [pk, pk, pk]), own = i >= turns.length || i >= arr ? Lb : zoneOf(Math.max(0, i));
    if (!owner.has(k)) owner.set(k, own.segAsset(k) || null);
  }
  L.bendFiles = [...new Set([...[...owner.values()].filter(Boolean), ...L.hazards.map(hazardAsset)])];
  registerPath(id, L.turnOf, 170);                                               // 新路線自己取樣（不沿用原關 120 段的路徑）
  EXPRESS_CACHE.set(id, L);
  return L;
}
export { pathOf };
