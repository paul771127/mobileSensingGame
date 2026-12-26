import * as relic from './relics.js'
import * as road from './journey.js'
// 《燼之旅》玩法模擬。純邏輯，不依賴 DOM 或 three.js：
// 瀏覽器（單人、同機合作）與伺服器（連線合作）、Node 測試共用同一份。
// 座標沿用美術：Y 向上、XZ 為地面、零偏航面向 +Z、正偏航轉向 +X、1 單位約 1 公尺。

import {PROP,populate,collect,updateField,hitProp,fieldSnapshot} from './wild.js'
import { learned, refined, nextPath, newBuild, attachChoices, applyChoice, techText } from './paths.js'
import * as legacy from './legacy/rules.js'
import * as story from './story/rules.js'
import { cleanPerks, CLEAR_POINTS, FLAWLESS_BONUS, STAGE_POINTS, BOSS_POINTS, DEFEAT_POINTS, MAX_DIFF, diffScale } from './meta.js'

const { PI, sin, cos, atan2, hypot, min, max, abs, floor, round } = Math
const TAU = PI * 2
export const TICK = 1 / 60
export const RESCUE_SECONDS = 10
export const RESCUE_RADIUS = 0.75
const RESCUE_TICKS = Math.round(RESCUE_SECONDS / TICK)
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x) }
const wrap = (a) => { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI }
const r3 = (v) => round(v * 1000) / 1000
function lcg(seed) { // mulberry32：種子相鄰時前幾個輸出也不相關
  let s = seed >>> 0
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

// 編號與 kit.js 的 races、jobs、techniques 相同（八族十二職）
export const RACES = ['人族', '森精靈', '赤狐族', '龍裔', '雪兔族', '潮鰓族', '山狸族', '花鹿族']
export const JOBS = ['劍士', '重錘衛', '星術師', '槍騎士', '雙刃客', '鳴鈴師', '拳鬥士', '御風使', '機弩手', '盾衛', '煉金師', '輪刃使']
export const TECHNIQUES = ['迴旋斬', '落岩錘', '流星彈', '疾風刺', '交月剪', '迴響鐘', '崩山拳', '回風扇', '穿雲矢', '日輪盾擊', '星火瓶', '弦月迴旋']
export const DASH_TRAITS = [
  ['破陣','3 秒內下一次命中增傷 45%',0xffcf59],
  ['獵印','標記最近敵人 4 秒，全隊對它增傷 25%',0x70ff94],
  ['狐焰','起點爆出 18 傷害並擊退',0xff672a],
  ['龍息','衝刺起點留下 3 秒火場',0xff4537],
  ['霜足','落地凍住附近雜兵 1.4 秒',0xb4e8ff],
  ['洄游','落地將周圍雜兵拉向自己',0x39dfff],
  ['石甲','落地獲得 12 點護盾',0xffaa5c],
  ['花徑','附近隊友與自己加速 3 秒',0xff92cc],
]
// 種族大招：按住詠唱鍵（手機上下搖晃）詠唱各招的 chant 秒後施放；詠唱中不能移動與出手，被打中就中斷。
// cd 與詠唱時間 chant 都依強度而定（越強越久），cd 全部在 30 秒內（使用者指定）；傷害隨境數提高（ULT_TIER）。名稱與數值是程式端暫定的。
export const CHANT_BREAK = 3 // 被打斷後要等幾秒才能再詠唱
export const ULT_TIER = 0.35
export const ULTS = [
  { name: '破陣號令', desc: '全隊 8 秒內傷害 +30%，並獲得 20 點護盾', cd: 20, chant: 2.0, color: 0xffcf59, r: 4 },
  { name: '萬葉追獵', desc: '標記場上所有敵人 8 秒（全隊對它增傷 25%），各受 45 傷害', cd: 18, chant: 1.8, color: 0x70ff94, r: 6 },
  { name: '九尾狐焰', desc: '身邊 5 公尺爆出 130 傷害並擊退', cd: 16, chant: 1.5, color: 0xff672a, r: 5 },
  { name: '龍息焚野', desc: '身邊 4 公尺 60 傷害，留下 6 秒大火場', cd: 20, chant: 2.0, color: 0xff4537, r: 4 },
  { name: '霜天凍地', desc: '凍住場上所有雜兵 4 秒，所有敵人受 30 傷害', cd: 24, chant: 2.4, color: 0xb4e8ff, r: 7 },
  { name: '怒潮漩渦', desc: '7 公尺內雜兵被捲到身邊並受 70 傷害，全隊獲得 15 點護盾', cd: 18, chant: 1.8, color: 0x39dfff, r: 7 },
  { name: '磐石守護', desc: '全隊獲得體力上限 40% 的護盾，倒地的旅人立刻起身', cd: 30, chant: 3.0, color: 0xffaa5c, r: 5 },
  { name: '百花春祭', desc: '身邊開出 3 個補血品，全隊加速 6 秒', cd: 26, chant: 2.6, color: 0xff92cc, r: 4 },
]
export const RACE_PASSIVES = [
  '連擊護身：連續第三次命中獲得護盾',
  '靜心追擊：完美閃避後，下一擊自動追蹤並加重',
  '狐步：閃避後短暫加速',
  '龍鱗：每小關首次受到重擊時減傷並獲得護盾',
  '踏雪：完美閃避後，大招冷卻縮短 1 秒',
  '潮息：一陣子沒受傷後，下一次命中讓自己與身旁的旅人獲得護盾',
  '藏果：每小關首次體力見底時獲得護盾',
  '春芽：每小關首次命中在敵人腳下留花，走近的旅人獲得護盾',
]
export const JOB_NOTES = [
  '橫掃身前大範圍，可同時命中多個敵人',
  '出手慢、傷害高，落點範圍震退並打斷敵人',
  '遠距星彈，命中後小範圍濺射；會被障礙物擋下',
  '出手最快，直線貫穿並向前踏步',
  '連出兩刀；同一個敵人兩刀都中會加傷',
  '震開身邊一圈；每第三次敲中敵人讓周圍旅人獲得護盾',
  '重拳擊退身前第一個敵人，撞牆再受傷',
  '扇形風刃向外擴散，可吹散小型飛彈',
  '直線箭矢最多貫穿兩個敵人；會被障礙物擋下',
  '舉盾時正面受傷減半，擋下後盾擊加重；盾擊命中或擋下攻擊，自己與身旁旅人獲得護盾',
  '拋瓶到敵人腳下爆開，留下一片燃燒區；擊倒的敵人與場上的木箱陶瓶更容易掉補血品',
  '擲出輪刃再飛回手中，去程回程各算一次',
]

// ---------- 職業 ----------
// scale：動畫時間倍率。以下時間皆為「正規化時間」＝秒 ÷ scale，與 kit.poseHero 的 swing 相同。
// contact 取自畫廊 pose()，換算成秒即交接表的 0.457 / 0.614 / 0.461（出手）/ 0.349。
export const JOB = [
  { scale: 1, contact: 0.457, from: 0.4, to: 0.56, dmg: 22, reach: 1.8, speed: 3.6, aim: 2.2 },
  { scale: 1.23, contact: 0.499, dmg: 44, ahead: 1.35, radius: 1.25, speed: 3.3, aim: 2.6 },
  { scale: 1.09, contact: 0.423, dmg: 24, splash: 12, splashR: 1.1, boltSpeed: 13, range: 9, speed: 3.6, aim: 9 },
  { scale: 0.78, contact: 0.448, dmg: 18, length: 2.9, width: 0.38, lunge: 0.5, speed: 3.6, aim: 3.2 },
  // 以下八職的倍率、進度與數值取自 docs/ember-travelers.md
  // 雙刃客：兩刀在 contact 與 second（kit.secondCut）；身前 reach、總弧 arc；同敵兩刀全中第二刀加 both
  { scale: 0.81, contact: 0.34, second: 0.608, dmg: 11, reach: 1.65, arc: (95 * PI) / 180, both: 3, speed: 3.7, aim: 2 },
  // 鳴鈴師：以自己為圓心的聲波；每第三次有效出招讓圈內旅人獲得護盾 protect
  { scale: 1.16, contact: 0.52, dmg: 18, radius: 3, protect: 4, speed: 3.5, aim: 2.8 },
  // 拳鬥士：身前長 length、寬 width 的首個目標；擊退 push，撞牆再受 wall
  { scale: 0.92, contact: 0.46, dmg: 31, length: 1.45, width: 0.95, push: 1.1, wall: 8, speed: 3.7, aim: 1.9 },
  // 御風使：總弧 arc 的風刃在 grow 秒內擴到 range
  { scale: 1.04, contact: 0.49, dmg: 17, arc: (75 * PI) / 180, range: 4.8, grow: 0.32, speed: 3.6, aim: 4.6 },
  // 機弩手：contact 即 kit.releaseAt[8] 出箭；最多貫穿兩隻，第二隻受 second
  { scale: 0.88, contact: 0.386, dmg: 23, second: 16, boltSpeed: 15, range: 9, speed: 3.6, aim: 9 },
  // 盾衛：進度 guardFrom–guardTo 正面 guardArc 受傷減半；向前 reach 盾擊，擋下過再加 extra
  { scale: 1.1, contact: 0.55, guardFrom: 0.2, guardTo: 0.48, guardArc: (110 * PI) / 180, dmg: 24, reach: 1.5, width: 1.2, extra: 10, speed: 3.3, aim: 2,
    // 日輪庇護（使用者指定）：盾擊打中敵人給 aegis 點護盾，擋下攻擊給 aegisGuard 點；自己與 aegisR 公尺內的旅人都有，由此疊到 aegisCap 為止
    aegis: 5, aegisGuard: 10, aegisR: 3.5, aegisCap: 30 },
  // 煉金師：contact 即 kit.releaseAt[10] 放手，land 落地；半徑 radius 爆開，留 burn 秒燃燒區每 every 秒 burnDmg
  { scale: 1.16, contact: 0.448, land: 0.73, dmg: 15, radius: 1.6, burn: 2, every: 0.5, burnDmg: 4, range: 4.5, toss: 3.2, speed: 3.6, aim: 4.5,
    // 調藥（使用者指定）：親手擊倒的敵人有 potion 的機率掉補血品；隊上有煉金師時木箱陶瓶的補血掉落率見 wild.js
    potion: 0.1 },
  // 輪刃使：contact 即 kit.releaseAt[11] 放手，out 到最遠處，back（kit.returnCut）回到手中；回程再中同敵加 again
  { scale: 1.12, contact: 0.365, out: 0.53, back: 0.862, dmg: 13, again: 5, reach: 3.56, speed: 3.6, aim: 3.8 },
]
// 近戰職業出手加快三成（使用者指定）：劍士、重錘衛、槍騎士、雙刃客、拳鬥士、盾衛。
// 整段揮擊（起手、接觸、收招、可接下一擊的時刻）等比例縮短；JOB 表上寫的是美術原始倍率，這裡才換算成實戰倍率。
// 畫廊的 kit.swingScale 維持原速，實戰畫面改讀 JOB[job].scale。
export const MELEE_JOBS = [0, 1, 3, 4, 6, 9]
export const MELEE_HASTE = 1.3
for (const j of MELEE_JOBS) JOB[j].scale /= MELEE_HASTE
export const contactSeconds = (job) => JOB[job].contact * JOB[job].scale
// 劍刃在水平面上相對於面向的方位角（與 kit.poseHero 的 az 關鍵格相同區段）
const swordAz = (n) => -1.54 + 2.95 * smooth((n - 0.32) / 0.24)
const CHAIN_AT = 0.66 // 之後可接下一擊
const FREE_AT = 0.74 // 之後可移動
const SWING_END = 1.24

export const PLAYER_SCALE = 0.5
export const PLAYER_R = 0.28 * PLAYER_SCALE
const PLAYER_HP = 100
const DODGE = { start: 0.14, moveFrom: 0.2, moveTo: 0.53, iFrom: 0.16, iTo: 0.58, free: 0.6, end: 0.96, dist: 2.5, cd: 0.85 }
const HEAVY = 15 // 單次傷害達此值視為重擊

// ---------- 場地：夕楓城庭院 ----------
export const LANTERNS = [[-2, 0], [3.25, -2.6], [-4.75, -3.3], [4.65, 2.8]]
// Double surface area, retaining actor, cover and weapon dimensions.
export const MAP_SCALE = Math.SQRT2
export const MAIN = { x0: -6*MAP_SCALE, x1: 6*MAP_SCALE, z0: -4.6*MAP_SCALE, z1: 4.4*MAP_SCALE }
export const PATH = { x0: -1.4*MAP_SCALE, x1: 1.4*MAP_SCALE, z0: -8.6*MAP_SCALE, z1: MAIN.z0 }
function courtyard(id, extra = [], pools = []) {
  // 外緣岩石由美術以固定種子擺放；這裡重現同一串亂數取得落點（test 會與 kit.environment 的紀錄核對）。
  let seed = 735
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  for (let x = -6; x <= 6; x++) for (let z = -5; z <= 5; z++) {
    const dist = hypot((x + 1) * 0.84, z)
    if (dist > 4.3 + random() * 0.7 && !(abs(x) < 2 && z < 0)) continue
    random(); random()
  }
  const rocks = []
  for (let i = 0; i < 78; i++) {
    const x = random() * 15 - 7.5, z = random() * 12 - 6
    if ((abs(x) < 6.4 && abs(z) < 4.8) || (z < 0 && abs(x) < 1.65)) continue
    const w = 0.63 + random(); random(); random(); random()
    rocks.push({ x, z, w })
  }
  const main = MAIN, path = PATH
  const obstacles = []
  for (const [x, z] of LANTERNS) obstacles.push({ tag: 'lantern', box: true, x, z, hx: 0.405, hz: 0.405 })
  for (const s of [-1, 1]) obstacles.push({ tag: 'gate', x: 1.84 * s, z: -4.72, r: 0.25 })
  for (const [x, z, k] of [[-6.5, -2, 1.22], [-7, 1.4, 0.92], [6, -3, 1.25], [7.3, 0.17, 1.1], [7.85, 2.9, 0.85]])
    obstacles.push({ tag: 'tree', x: x + 0.05 * k, z, r: 0.3 * k })
  for (const k of rocks) obstacles.push({ tag: 'rock', x: k.x, z: k.z, r: 0.42 * (k.w + 0.85) })
  for (const [x, z, r, tag = 'bamboo'] of extra) obstacles.push({ tag, x, z, r })
  for (const o of obstacles) if (['gate','tree','rock'].includes(o.tag)) {
    o.x *= MAP_SCALE; o.z *= MAP_SCALE
  }
  // 只留會碰到可走範圍的障礙
  const near = (o) => {
    const r = (o.box ? hypot(o.hx, o.hz) : o.r) + 0.9
    const inRect = (q) => o.x > q.x0 - r && o.x < q.x1 + r && o.z > q.z0 - r && o.z < q.z1 + r
    return inRect(main) || inRect(path)
  }
  return { id, main, path, rocks, pools: pools.map(([x, z, r]) => ({ x, z, r })), obstacles: obstacles.filter(near) }
}
// 幽竹祠「多岔竹徑」：在同一座庭院裡立起竹叢，把場地切成幾條岔路（竹叢模型為程式暫代，待 Codex 製作正式地形）
export const BAMBOO = [[0, -2.75, 0.5], [0.25, -1.55, 0.45], [-3.7, 1.6, 0.5], [-2.8, 2.5, 0.45], [2.0, 0.9, 0.5], [2.9, 0.1, 0.45], [-0.6, 0.9, 0.4]]
// 各境的場地資料：夕楓城、幽竹祠、月潮灣（定義在下方）
// 月潮灣「潮池與架高木棧道」：潮池是會拖慢腳步的淺水（不擋路、不擋攻擊），棧道以幾根木樁表示（擋路）。
// 位置為程式暫定，待 Codex 製作正式地形後對齊。
export const POOLS = [[-3.3, -1.9, 1.25], [0.9, 1.0, 1.3], [3.7, 0.3, 1.0], [-1.5, 3.3, 0.95], [1.6, -3.4, 0.9]]
export const POSTS = [[-0.4, -2.3, 0.28, 'post'], [1.6, -1.0, 0.28, 'post'], [-3.5, 2.2, 0.28, 'post'], [2.7, 2.0, 0.28, 'post']]
export const POOL_SLOW = 0.6
export const WORLDS = [courtyard(0), courtyard(1, BAMBOO), courtyard(2, POSTS, POOLS)]
export const inPool = (x, z) => WORLD.pools.some((o) => hypot(x - o.x, z - o.z) < o.r)
// 目前生效的場地。碰撞、視線與尋路都看它；每個 EmberSim 在推進前會切到自己所在的境。
export let WORLD = WORLDS[0]
let OBS = WORLD.obstacles
// 第四境以後：每一小關的掩體位置不同（配置取自 Codex 的七境場地提案，場景 realms.js 也讀這一份）。
// 每筆是東半邊的掩體座標（未乘 MAP_SCALE），西半邊對稱擺放；最後一筆是首領場。
const COVER = [[[3.6, -2]], [[2.1, 1.3], [4, -2]], [[3, 0], [1.3, -2.8]], [[3, -2], [3, 2]], [[4, 2], [2, -1]], [[2.5, 2.7], [4.4, -.6]], [[1.7, -2.4], [4.3, 1.6]], [[3.9, -1.8], [3.9, 1.8]]]
const stageWorlds = new Map()
// r：境（零起算），k：小關（7 為首領場）。前三境整境共用一張場地，之後每小關一張
export function worldAt(r, k = 0) {
  if (WORLDS[r]) return WORLDS[r]
  const key = r * 10 + k
  if (!stageWorlds.has(key)) {
    const obstacles = []
    for (const side of [-1, 1]) {
      obstacles.push({ x: side * 1.84 * MAP_SCALE, z: -4.72 * MAP_SCALE, r: 0.25, tag: 'gate' })
      for (const [x, z] of COVER[k] || COVER[0]) obstacles.push({ x: x * side * MAP_SCALE, z: (k === 7 ? z : z * side) * MAP_SCALE, r: r === 5 ? 0.49 : 0.42, tag: 'cover' })
    }
    stageWorlds.set(key, { id: 100 + key, main: MAIN, path: PATH, rocks: [], pools: [], obstacles })
  }
  return stageWorlds.get(key)
}
export function useWorld(i, k = 0) { WORLD = worldAt(i, k); OBS = WORLD.obstacles; return WORLD }

// 圓心可在的範圍＝庭院內縮 r ∪ 木道內縮 r；回傳是否被邊界擋住
function clampArea(p, r) {
  const M = WORLD.main, P = WORLD.path
  const mx = clamp(p.x, M.x0 + r, M.x1 - r), mz = clamp(p.z, M.z0 + r, M.z1 - r)
  if (mx === p.x && mz === p.z) return false
  const cx = clamp(p.x, P.x0 + r, P.x1 - r), cz = clamp(p.z, P.z0 + r, M.z0 + r)
  if (cx === p.x && cz === p.z) return false
  const dm = (mx - p.x) ** 2 + (mz - p.z) ** 2, dc = (cx - p.x) ** 2 + (cz - p.z) ** 2
  if (dm <= dc) { p.x = mx; p.z = mz } else { p.x = cx; p.z = cz }
  return true
}
// 把半徑 r 的圓推出所有障礙與邊界。回傳 0＝沒碰到、1＝碰到邊界、2＝碰到障礙物
export function resolve(p, r) {
  let hit = 0
  for (let k = 0; k < 3; k++) {
    let moved = false
    for (const o of OBS) {
      if (o.box) {
        const cx = clamp(p.x, o.x - o.hx, o.x + o.hx), cz = clamp(p.z, o.z - o.hz, o.z + o.hz)
        let dx = p.x - cx, dz = p.z - cz
        const d2 = dx * dx + dz * dz
        if (d2 >= r * r) continue
        if (d2 > 1e-10) { const d = Math.sqrt(d2); p.x += (dx / d) * (r - d); p.z += (dz / d) * (r - d) }
        else { // 圓心在方塊內：沿最淺的軸推出
          dx = p.x - o.x; dz = p.z - o.z
          if (o.hx - abs(dx) < o.hz - abs(dz)) p.x = o.x + (dx < 0 ? -1 : 1) * (o.hx + r)
          else p.z = o.z + (dz < 0 ? -1 : 1) * (o.hz + r)
        }
      } else {
        const dx = p.x - o.x, dz = p.z - o.z, rr = r + o.r, d2 = dx * dx + dz * dz
        if (d2 >= rr * rr) continue
        const d = Math.sqrt(d2) || 1e-6
        p.x += (dx / d) * (rr - d); p.z += (dz / d) * (rr - d)
      }
      moved = true; hit = 2
    }
    if (clampArea(p, r)) { moved = true; if (!hit) hit = 1 }
    if (!moved) break
  }
  return hit
}
// 線段是否被障礙物擋住（pad 為加粗量）。用於近戰隔柱判定、投射物與敵人視線。
export function segmentBlocked(ax, az, bx, bz, pad = 0) {
  const dx = bx - ax, dz = bz - az
  for (const o of OBS) {
    if (o.box) {
      let t0 = 0, t1 = 1, ok = true
      for (const [a, d, c, h] of [[ax, dx, o.x, o.hx + pad], [az, dz, o.z, o.hz + pad]]) {
        if (abs(d) < 1e-9) { if (a < c - h || a > c + h) { ok = false; break } }
        else {
          let u = (c - h - a) / d, v = (c + h - a) / d
          if (u > v) [u, v] = [v, u]
          t0 = max(t0, u); t1 = min(t1, v)
          if (t0 > t1) { ok = false; break }
        }
      }
      if (ok) return o
    } else {
      const l2 = dx * dx + dz * dz
      const t = l2 > 1e-12 ? clamp(((o.x - ax) * dx + (o.z - az) * dz) / l2, 0, 1) : 0
      const r = o.r + pad
      if ((ax + dx * t - o.x) ** 2 + (az + dz * t - o.z) ** 2 < r * r) return o
    }
  }
  return null
}
function pointBlocked(x, z, pad) {
  for (const o of OBS) {
    if (o.box) { if (abs(x - o.x) < o.hx + pad && abs(z - o.z) < o.hz + pad) return true }
    else if ((x - o.x) ** 2 + (z - o.z) ** 2 < (o.r + pad) ** 2) return true
  }
  return false
}
const inArea = (x, z, r) => { const p = { x, z }; return !clampArea(p, r) }

// ---------- 尋路：依敵人半徑各建一張格網，A* 加視線拉直 ----------
const CELL = 0.25, GX0 = Math.floor(MAIN.x0), GZ0 = Math.floor(PATH.z0), GW = Math.ceil((MAIN.x1-GX0)/CELL), GH = Math.ceil((MAIN.z1-GZ0)/CELL)
const navs = new Map()
export function getNav(radius) {
  const key = WORLD.id * 1000 + round(radius * 20)
  if (!navs.has(key)) navs.set(key, new Nav(round(radius * 20) / 20))
  return navs.get(key)
}
class Nav {
  constructor(r) {
    this.r = r
    this.blocked = new Uint8Array(GW * GH)
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
      const x = GX0 + (i + 0.5) * CELL, z = GZ0 + (j + 0.5) * CELL
      this.blocked[j * GW + i] = !inArea(x, z, r) || pointBlocked(x, z, r + 0.03) ? 1 : 0
    }
    this.g = new Float32Array(GW * GH); this.from = new Int32Array(GW * GH); this.mark = new Uint32Array(GW * GH); this.stamp = 0
  }
  cell(x, z) { return [clamp(floor((x - GX0) / CELL), 0, GW - 1), clamp(floor((z - GZ0) / CELL), 0, GH - 1)] }
  free(i, j) { return i >= 0 && j >= 0 && i < GW && j < GH && !this.blocked[j * GW + i] }
  nearestFree(x, z) {
    const [ci, cj] = this.cell(x, z)
    if (this.free(ci, cj)) return [ci, cj]
    for (let ring = 1; ring < 12; ring++) {
      let best = null, bd = 1e9
      for (let j = cj - ring; j <= cj + ring; j++) for (let i = ci - ring; i <= ci + ring; i++) {
        if (max(abs(i - ci), abs(j - cj)) !== ring || !this.free(i, j)) continue
        const d = (GX0 + (i + 0.5) * CELL - x) ** 2 + (GZ0 + (j + 0.5) * CELL - z) ** 2
        if (d < bd) { bd = d; best = [i, j] }
      }
      if (best) return best
    }
    return null
  }
  // 以半徑 r 走直線是否暢通（沿線取樣格網；略過起點附近，避免被擠進障礙時卡死）
  clear(ax, az, bx, bz) {
    const d = hypot(bx - ax, bz - az), n = Math.ceil(d / 0.12)
    for (let k = 0; k <= n; k++) {
      const t = n ? k / n : 0
      if (t * d < 0.3 && k < n) continue
      const [i, j] = this.cell(ax + (bx - ax) * t, az + (bz - az) * t)
      if (this.blocked[j * GW + i]) return false
    }
    return true
  }
  find(ax, az, bx, bz) {
    const s = this.nearestFree(ax, az), e = this.nearestFree(bx, bz)
    if (!s || !e) return null
    const start = s[1] * GW + s[0], goal = e[1] * GW + e[0]
    const stamp = ++this.stamp, { g, from, mark } = this
    const heap = [], hf = []
    const push = (c, f) => { let i = heap.length; heap.push(c); hf.push(f); while (i > 0) { const p = (i - 1) >> 1; if (hf[p] <= f) break; heap[i] = heap[p]; hf[i] = hf[p]; i = p } heap[i] = c; hf[i] = f }
    const pop = () => {
      const top = heap[0], c = heap.pop(), f = hf.pop(), n = heap.length
      if (n) { let i = 0; for (;;) { let k = 2 * i + 1; if (k >= n) break; if (k + 1 < n && hf[k + 1] < hf[k]) k++; if (hf[k] >= f) break; heap[i] = heap[k]; hf[i] = hf[k]; i = k } heap[i] = c; hf[i] = f }
      return top
    }
    const h = (c) => { const dx = abs((c % GW) - e[0]), dz = abs(floor(c / GW) - e[1]); return max(dx, dz) + 0.4142 * min(dx, dz) }
    g[start] = 0; from[start] = -1; mark[start] = stamp; push(start, h(start))
    const closed = new Uint8Array(GW * GH)
    while (heap.length) {
      const c = pop()
      if (c === goal) {
        const out = []
        for (let k = c; k !== -1; k = from[k]) out.push([GX0 + ((k % GW) + 0.5) * CELL, GZ0 + (floor(k / GW) + 0.5) * CELL])
        out.reverse(); out.push([bx, bz])
        return out
      }
      if (closed[c]) continue
      closed[c] = 1
      const ci = c % GW, cj = floor(c / GW)
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue
        const ni = ci + di, nj = cj + dj
        if (!this.free(ni, nj)) continue
        if (di && dj && (!this.free(ci + di, cj) || !this.free(ci, cj + dj))) continue // 不切角
        const n = nj * GW + ni, cost = g[c] + (di && dj ? 1.4142 : 1)
        if (mark[n] === stamp && g[n] <= cost) continue
        g[n] = cost; from[n] = c; mark[n] = stamp; push(n, cost + h(n))
      }
    }
    return null
  }
}

// ---------- 敵人 ----------
export const ENEMY = {
  ...PROP,
  imp: { name: '小角靈', hp: 32, r: 0.3, speed: 3.2, scale: 0.62, bite: 7, xp: 5 },
  charger: { name: '赤角靈', hp: 64, r: 0.45, speed: 2.1, scale: 1, bite: 8, charge: 18, xp: 9 },
  lamp: { name: '燈角靈', hp: 46, r: 0.4, speed: 2.3, scale: 0.85, ember: 10, xp: 9 },
  guard: { name: '護法角靈', hp: 340, r: 0.7, speed: 1.9, scale: 1.55, elite: true, xp: 45 },
  saint: { name: '落楓劍聖', hp: 1500, r: 0.55, speed: 2.5, scale: 1.6, boss: true, summon: 'imp', xp: 160 },
  // 幽竹祠
  ninja: { name: '竹影忍', hp: 44, r: 0.35, speed: 2.9, scale: 0.8, thrust: 13, xp: 11 },
  sprout: { name: '筍靈', hp: 36, r: 0.38, speed: 1.8, scale: 0.75, spike: 10, xp: 10 },
  tenguGuard: { name: '天狗衛', hp: 300, r: 0.65, speed: 2.1, scale: 1.45, elite: true, xp: 60 },
  tengu: { name: '青竹天狗', hp: 1350, r: 0.55, speed: 2.7, scale: 1.6, boss: true, summon: 'ninja', xp: 220 },
  // 月潮灣
  tide: { name: '潮靈', hp: 42, r: 0.4, speed: 2.0, scale: 0.9, ring: 11, xp: 13 },
  tideGuard: { name: '潮衛', hp: 250, r: 0.65, speed: 2.0, scale: 1.5, elite: true, xp: 75 },
  dragon: { name: '滄海龍王', hp: 1150, r: 0.6, speed: 2.4, scale: 1.7, boss: true, summon: 'tide', xp: 300 },
  // 菁英使用獨立骨架，model 指定所屬境的美術索引。
  // 熔火峰
  magma: { name: '熔岩鬼', hp: 48, r: 0.42, speed: 2.0, scale: 0.95, bomb: 12, xp: 15 },
  magmaChief: { name: '鎔爐炎衛', model: 'magma', hp: 260, r: 0.65, speed: 2.0, scale: 1.45, elite: true, xp: 90 },
  raksha: { name: '獄炎羅剎', hp: 1000, r: 0.6, speed: 2.4, scale: 1.7, boss: true, summon: 'magma', xp: 340 },
  // 霜雪宮
  archer: { name: '霜弓衛', hp: 44, r: 0.38, speed: 2.3, scale: 0.9, arrow: 10, xp: 16 },
  archerChief: { name: '冰鏡弓將', model: 'archer', hp: 250, r: 0.62, speed: 2.1, scale: 1.45, elite: true, xp: 100 },
  queen: { name: '雪夜女王', hp: 950, r: 0.55, speed: 2.5, scale: 1.65, boss: true, summon: 'archer', xp: 380 },
  // 紫晶窟。晶核 core 不會動也不攻擊；還有晶核亮著時千鏡巫王不受傷害
  prism: { name: '晶巫', hp: 46, r: 0.4, speed: 2.0, scale: 0.9, beam: 12, xp: 17 },
  prismChief: { name: '琉光晶衛', model: 'prism', hp: 250, r: 0.62, speed: 2.0, scale: 1.45, elite: true, xp: 110 },
  core: { name: '晶核', hp: 55, r: 0.4, speed: 0, scale: 0.8, still: true, xp: 4 },
  oracle: { name: '千鏡巫王', hp: 850, r: 0.55, speed: 2.2, scale: 1.65, boss: true, summon: 'prism', cores: true, xp: 420 },
  // 百燈街。分身 foxShade 與本體同模型但沒有影子，一碰就散
  wisp: { name: '燈火妖', hp: 42, r: 0.36, speed: 2.4, scale: 0.85, lantern: 10, xp: 18 },
  wispChief: { name: '巡夜燈使', model: 'wisp', hp: 240, r: 0.6, speed: 2.3, scale: 1.45, elite: true, xp: 120 },
  foxShade: { name: '燈影分身', model: 'fox', hp: 1, r: 0.55, speed: 2.6, scale: 1.65, elite: true, shade: true, xp: 0 },
  fox: { name: '萬燈狐仙', hp: 850, r: 0.55, speed: 2.6, scale: 1.65, boss: true, summon: 'wisp', xp: 460 },
  // 蝕日殿
  blade: { name: '蝕刃', hp: 50, r: 0.38, speed: 2.8, scale: 0.9, bite: 9, drop: 13, xp: 19 },
  bladeChief: { name: '殘月刃衛', model: 'blade', hp: 260, r: 0.62, speed: 2.4, scale: 1.45, elite: true, xp: 130 },
  eclipse: { name: '噬日魔君', hp: 1000, r: 0.6, speed: 2.6, scale: 1.75, boss: true, summon: 'blade', xp: 520 },
}
// 站在遠處施法的雜兵。LOBBERS 的招式是拋過去或從地下來的，不需要視線
const CASTERS = new Set(['lamp', 'sprout', 'tide', 'magma', 'archer', 'prism', 'wisp'])
const LOBBERS = new Set(['sprout', 'magma', 'wisp'])
// 第四境以後雜兵的出招（施法 0.8 秒後呼叫）；各自設定下一次出招的冷卻
const NEW_CAST = {
  // 熔岩鬼：火球落在目標稍前方，落點先出現影子
  magma(sim, e, tgt, def) { sim.hazards.push({ id: sim.nextId++, kind: 'circle', fx: 'meteor', owner: 0, x: tgt.x + tgt.vx * 0.5, z: tgt.z + tgt.vz * 0.5, r: 1.25, t: 0, dur: 1.05, dmg: def.bomb }); e.cd = 2.8 + sim.rand() * 0.9 },
  // 霜弓衛：一快一慢兩支箭
  archer(sim, e, tgt, def) { sim.frost(e, e.yaw, def.arrow); e.cd = 2.6 + sim.rand() * 0.9 },
  // 晶巫：一道折線
  prism(sim, e, tgt, def) { sim.refract(e, tgt, 1, def.beam, 0.9); e.cd = 3.2 + sim.rand() * 1.0; e.side = -e.side },
  // 燈火妖：一串四盞燈籠
  wisp(sim, e, tgt, def) { sim.lanterns(e.x, e.z, atan2(tgt.x - e.x, tgt.z - e.z), 4, def.lantern, def.r + 0.9); e.cd = 3.0 + sim.rand() * 0.9 },
}
// 第一境：夕楓城。五個小關依序為新敵、雙向夾擊、地形應用、混合敵群、首領招式預演，之後才生成首領。
// 每波為 [敵種, 入口, 數量]；入口 N＝北面木道、S＝南緣、E／W＝東西緣。
export const REALM1 = {
  name: '夕楓城',
  stages: [
    { name: '初遇赤角靈', hint: '赤角靈壓低雙角後會直線突進——看準地上的預兆線再閃身',
      waves: [[['charger', 'N', 2]], [['charger', 'N', 1], ['charger', 'E', 1], ['charger', 'W', 1]]] },
    { name: '雙向夾擊', hint: '角靈同時從北面木道與南緣現身，別被夾在中間',
      waves: [[['imp', 'N', 2], ['imp', 'S', 2]], [['charger', 'N', 1], ['charger', 'S', 1], ['imp', 'E', 2], ['imp', 'W', 1]]] },
    { name: '燈影攻防', hint: '石燈籠能擋下火彈；誘使突進的角靈撞上燈座，牠會暈眩',
      waves: [[['lamp', 'N', 1], ['lamp', 'E', 1], ['charger', 'W', 1]], [['lamp', 'W', 1], ['lamp', 'S', 1], ['charger', 'N', 1], ['charger', 'E', 1]]] },
    { elite: true, name: '護法試刀', hint: '繞到護法背後躲開正面斬。菁英半血破甲，趁機追擊！',
      waves: [[['guard', 'N', 1], ['imp', 'S', 2]], [['imp', 'N', 1], ['lamp', 'E', 1], ['charger', 'W', 1]]] },
    { name: '混合敵群', hint: '先處理遠處吐火的燈角靈，再回頭收拾近身的',
      waves: [[['imp', 'S', 3], ['lamp', 'N', 1], ['charger', 'N', 1]], [['charger', 'E', 1], ['charger', 'W', 1], ['lamp', 'N', 1], ['imp', 'S', 2]],
        [['charger', 'N', 2], ['lamp', 'E', 1], ['imp', 'S', 3]]] },
    { name: '踏燈長街', hint: '先沿街邊逼近燈角靈，別讓火彈封住退路。',
      waves: [[['lamp', 'E', 1], ['lamp', 'W', 1], ['imp', 'S', 2]], [['charger', 'N', 1], ['lamp', 'S', 1], ['imp', 'W', 2]]] },
    { name: '朱門夜襲', hint: '第一波從南北夾擊，第二波注意兩側突進。',
      waves: [[['charger', 'N', 1], ['charger', 'S', 1], ['imp', 'E', 2]], [['charger', 'E', 1], ['charger', 'W', 1], ['lamp', 'N', 1], ['lamp', 'S', 1]]] },
    { name: '落楓劍聖', boss: true, hint: '扇形斬後必接回身斬；等牠收刀的空檔再出手',
      waves: [[['saint', 'N', 1]]] },
  ],
}
// 第二境：幽竹祠。竹叢把庭院切成岔路；竹影忍以落葉線預告突刺，首領青竹天狗交替切出兩條直線。
export const REALM2 = {
  name: '幽竹祠',
  stages: [
    { name: '竹影初現', hint: '竹影忍會先在地上拉出一條落葉線，隨即沿線突刺——離開那條線',
      waves: [[['ninja', 'N', 2]], [['ninja', 'E', 1], ['ninja', 'W', 1], ['ninja', 'N', 1]]] },
    { name: '竹徑夾擊', hint: '岔路兩頭都有敵人；別在竹叢之間被堵住',
      waves: [[['ninja', 'N', 1], ['imp', 'S', 3]], [['ninja', 'E', 1], ['ninja', 'W', 1], ['charger', 'N', 1], ['imp', 'S', 2]]] },
    { name: '破土筍陣', hint: '筍靈會讓竹筍從腳下破土，紅圈出現就走開；竹叢能擋下突刺與火彈',
      waves: [[['sprout', 'N', 1], ['sprout', 'E', 1], ['ninja', 'W', 1]], [['sprout', 'W', 1], ['sprout', 'S', 1], ['lamp', 'N', 1], ['ninja', 'E', 1]]] },
    { elite: true, name: '天狗衛試刃', hint: '天狗衛會接連切出兩條直線——第二條的角度不同，別往同一邊躲',
      waves: [[['tenguGuard', 'N', 1], ['ninja', 'S', 1]], [['ninja', 'N', 1], ['sprout', 'E', 1], ['ninja', 'W', 1]]] },
    { name: '竹林亂陣', hint: '先清掉遠處的筍靈與燈角靈，再對付穿梭的竹影忍',
      waves: [[['ninja', 'N', 2], ['sprout', 'S', 1], ['imp', 'E', 2]], [['charger', 'N', 1], ['ninja', 'W', 1], ['sprout', 'E', 1], ['lamp', 'S', 1]],
        [['ninja', 'N', 2], ['ninja', 'S', 1], ['sprout', 'W', 1], ['charger', 'E', 1]]] },
    { name: '竹橋飛影', hint: '東西兩翼的突刺會交錯，先繞向一側。',
      waves: [[['ninja', 'E', 1], ['ninja', 'W', 1], ['sprout', 'N', 1]], [['sprout', 'S', 1], ['ninja', 'N', 2], ['imp', 'E', 2]]] },
    { name: '鳴風石階', hint: '躲開破土的竹筍，再借竹叢擋住衝刺。',
      waves: [[['sprout', 'E', 1], ['sprout', 'W', 1], ['charger', 'S', 1]], [['ninja', 'W', 1], ['ninja', 'E', 1], ['lamp', 'N', 1], ['sprout', 'S', 1]]] },
    { name: '青竹天狗', boss: true, hint: '直線斬左右交替；牠躍起時看地上的紅圈，貼近時當心風扇把你吹開',
      waves: [[['tengu', 'N', 1]]] },
  ],
}
// 第三境：月潮灣。潮池拖慢腳步；潮靈吐出向外擴散的水圈，首領滄海龍王沿岸依序掀浪。
export const REALM3 = {
  name: '月潮灣',
  stages: [
    { name: '潮靈初現', hint: '潮靈鼓起後會吐出一圈向外擴散的水圈——算準時機閃身穿過，或躲到燈座後面',
      waves: [[['tide', 'N', 2]], [['tide', 'E', 1], ['tide', 'W', 1], ['imp', 'N', 2]]] },
    { name: '兩岸夾擊', hint: '兩邊的水圈會交錯；先解決一邊，別同時被兩圈夾住',
      waves: [[['tide', 'E', 1], ['tide', 'W', 1], ['imp', 'S', 2]], [['tide', 'N', 1], ['ninja', 'E', 1], ['ninja', 'W', 1], ['imp', 'S', 2]]] },
    { name: '潮池淺灘', hint: '踩進潮池腳步會變慢，閃身不受影響；別在水裡等水圈和突進',
      waves: [[['charger', 'N', 1], ['tide', 'E', 1], ['tide', 'W', 1]], [['charger', 'E', 1], ['charger', 'W', 1], ['tide', 'N', 1], ['sprout', 'S', 1]]] },
    { elite: true, name: '潮衛試浪', hint: '潮衛會讓你腳下那一道和旁邊一道先後掀浪——等旁邊那道過了再踏過去',
      waves: [[['tideGuard', 'N', 1], ['tide', 'S', 1]], [['tide', 'N', 1], ['tide', 'E', 1], ['imp', 'W', 2]]] },
    { name: '怒潮亂陣', hint: '先清掉吐水圈的潮靈，場面就單純得多',
      waves: [[['tide', 'N', 2], ['ninja', 'S', 1], ['imp', 'E', 2]], [['charger', 'N', 1], ['tide', 'W', 1], ['lamp', 'E', 1], ['ninja', 'S', 1]],
        [['tide', 'N', 1], ['tide', 'S', 1], ['sprout', 'W', 1], ['charger', 'E', 1]]] },
    { name: '回流渡口', hint: '先離開淺灘，拉開兩道水圈的間距。',
      waves: [[['tide', 'S', 1], ['ninja', 'N', 2]], [['tide', 'E', 1], ['tide', 'W', 1], ['imp', 'N', 2]]] },
    { name: '聽潮長堤', hint: '沿堤側走，穿過水圈後反擊。',
      waves: [[['tide', 'N', 1], ['lamp', 'E', 1], ['lamp', 'W', 1]], [['tide', 'S', 1], ['tide', 'N', 1], ['charger', 'E', 1], ['ninja', 'W', 1]]] },
    { name: '滄海龍王', boss: true, hint: '掀浪時整片場地分四道依序拍下，站到已經拍過的那一道；牠吐的大水圈要閃身穿過',
      waves: [[['dragon', 'N', 1]]] },
  ],
}
// 第四至八境。境名、首領與招式主題照 docs/ember-handoff.md 的八境表；小關名用 Codex 的場景提案（realms.js 的 routes）。
// 第四境：熔火峰。熔岩鬼拋出有落點影子的火球；首領獄炎羅剎把周圍分成六塊，隔塊引爆地縫。
export const REALM4 = {
  name: '熔火峰',
  stages: [
    { name: '炭火渡口', hint: '熔岩鬼拋出的火球會越過掩體——看地上的落點影子，影子填滿前離開',
      waves: [[['magma', 'N', 2]], [['magma', 'E', 1], ['magma', 'W', 1], ['imp', 'N', 2]]] },
    { name: '爐心長橋', hint: '火球從兩頭拋來；別停在同一個地方太久',
      waves: [[['magma', 'N', 1], ['magma', 'S', 1], ['imp', 'E', 2]], [['magma', 'E', 1], ['magma', 'W', 1], ['charger', 'N', 1], ['imp', 'S', 2]]] },
    { name: '黑石礦脈', hint: '玄武岩擋得住突進與水圈，擋不住從天而降的火球',
      waves: [[['charger', 'N', 1], ['magma', 'E', 1], ['tide', 'W', 1]], [['magma', 'N', 2], ['charger', 'E', 1], ['ninja', 'W', 1]]] },
    { elite: true, name: '沸岩祭場', hint: '鎔爐炎衛讓腳邊的地面隔塊裂開——站到沒有發紅的那幾塊',
      waves: [[['magmaChief', 'N', 1], ['magma', 'S', 1]], [['magma', 'N', 1], ['magma', 'E', 1], ['imp', 'W', 2]]] },
    { name: '鐵鎖崖口', hint: '先處理遠處拋火球的熔岩鬼，再回頭收拾近身的',
      waves: [[['magma', 'N', 2], ['imp', 'S', 3]], [['charger', 'E', 1], ['charger', 'W', 1], ['magma', 'N', 1], ['tide', 'S', 1]],
        [['magma', 'N', 2], ['ninja', 'E', 1], ['ninja', 'W', 1], ['imp', 'S', 2]]] },
    { name: '爐灰棧道', hint: '火球會越過掩體，看到落點就換邊。',
      waves: [[['magma', 'E', 1], ['magma', 'W', 1], ['imp', 'N', 2]], [['magma', 'S', 1], ['ninja', 'E', 1], ['ninja', 'W', 1]]] },
    { name: '赤鐵封門', hint: '突進與落火交錯，先引開赤角靈。',
      waves: [[['charger', 'N', 1], ['charger', 'S', 1], ['magma', 'W', 1]], [['magma', 'E', 1], ['magma', 'W', 1], ['sprout', 'N', 1], ['imp', 'S', 2]]] },
    { name: '獄炎羅剎', boss: true, hint: '地縫隔塊引爆：先站在沒發紅的那塊，第一輪炸完立刻換到剛炸過的那塊',
      waves: [[['raksha', 'N', 1]]] },
  ],
}
// 第五境：霜雪宮。霜弓衛一次射出一快一慢兩支箭；首領雪夜女王讓光束經冰柱反射。
export const REALM5 = {
  name: '霜雪宮',
  stages: [
    { name: '雪松關', hint: '霜弓衛一次射兩支箭，一快一慢——躲過第一支別急著站回原位',
      waves: [[['archer', 'N', 2]], [['archer', 'E', 1], ['archer', 'W', 1], ['imp', 'N', 2]]] },
    { name: '冰河迴廊', hint: '兩邊的箭會交錯；躲到冰柱後面可以擋下',
      waves: [[['archer', 'E', 1], ['archer', 'W', 1], ['imp', 'S', 2]], [['archer', 'N', 2], ['charger', 'S', 1], ['imp', 'E', 2]]] },
    { name: '琉璃階', hint: '冰柱擋得住箭，擋不住熔岩鬼的火球',
      waves: [[['archer', 'N', 1], ['magma', 'E', 1], ['ninja', 'W', 1]], [['archer', 'E', 1], ['archer', 'W', 1], ['magma', 'N', 1], ['charger', 'S', 1]]] },
    { elite: true, name: '極光王座', hint: '冰鏡弓將的光束先射向冰柱，再折向你——看第二段預兆線的方向',
      waves: [[['archerChief', 'N', 1], ['archer', 'S', 1]], [['archer', 'N', 1], ['archer', 'E', 1], ['imp', 'W', 2]]] },
    { name: '凝霜庭', hint: '弓手站得遠——用掩體靠近，或先清掉近身的',
      waves: [[['archer', 'N', 2], ['imp', 'S', 3]], [['archer', 'E', 1], ['tide', 'W', 1], ['charger', 'N', 1], ['magma', 'S', 1]],
        [['archer', 'N', 2], ['archer', 'S', 1], ['ninja', 'E', 1], ['ninja', 'W', 1]]] },
    { name: '飛雪獵徑', hint: '弓手從兩翼包抄，借冰柱切斷射線。',
      waves: [[['archer', 'E', 1], ['archer', 'W', 1], ['imp', 'S', 2]], [['archer', 'N', 1], ['ninja', 'E', 1], ['ninja', 'W', 1]]] },
    { name: '碎冰關隘', hint: '留意慢箭，等第二箭擦身後再靠近。',
      waves: [[['archer', 'S', 1], ['tide', 'N', 1], ['charger', 'W', 1]], [['archer', 'N', 1], ['archer', 'E', 1], ['magma', 'W', 1], ['imp', 'S', 2]]] },
    { name: '雪夜女王', boss: true, hint: '光束經冰柱反射後才打到你；離反射的冰柱遠一點，看清第二段的方向再走',
      waves: [[['queen', 'N', 1]]] },
  ],
}
// 第六境：紫晶窟。晶巫先點亮一顆稜鏡，光束在那裡轉折；首領千鏡巫王要先擊破發亮的晶核才打得動。
export const REALM6 = {
  name: '紫晶窟',
  stages: [
    { name: '微光入口', hint: '晶巫先在旁邊點亮稜鏡，光束會在那裡轉折——兩段預兆線都要避開',
      waves: [[['prism', 'N', 2]], [['prism', 'E', 1], ['prism', 'W', 1], ['imp', 'N', 2]]] },
    { name: '晶簇階地', hint: '兩道折線會交叉；站在兩段線都沒蓋到的地方',
      waves: [[['prism', 'E', 1], ['prism', 'W', 1], ['imp', 'S', 2]], [['prism', 'N', 2], ['archer', 'S', 1], ['imp', 'E', 2]]] },
    { name: '倒影潭', hint: '水晶柱擋得住光束的任一段',
      waves: [[['prism', 'N', 1], ['archer', 'E', 1], ['charger', 'W', 1]], [['prism', 'E', 1], ['prism', 'W', 1], ['magma', 'N', 1], ['ninja', 'S', 1]]] },
    { elite: true, name: '七稜鏡室', hint: '琉光晶衛一次射出一道折線，轉折後特別長',
      waves: [[['prismChief', 'N', 1], ['prism', 'S', 1]], [['prism', 'N', 1], ['prism', 'E', 1], ['imp', 'W', 2]]] },
    { name: '共鳴石柱', hint: '折線、箭與火球同時來；優先打掉最近的施法者',
      waves: [[['prism', 'N', 2], ['imp', 'S', 3]], [['prism', 'E', 1], ['archer', 'W', 1], ['magma', 'N', 1], ['charger', 'S', 1]],
        [['prism', 'N', 2], ['prism', 'S', 1], ['tide', 'E', 1], ['ninja', 'W', 1]]] },
    { name: '斜光棧橋', hint: '注意折線末端，別在稜鏡旁停步。',
      waves: [[['prism', 'N', 1], ['ninja', 'W', 1], ['ninja', 'E', 1]], [['prism', 'S', 1], ['prism', 'W', 1], ['imp', 'E', 2]]] },
    { name: '裂晶迴廊', hint: '先避開箭線，再切入晶巫身旁。',
      waves: [[['prism', 'N', 1], ['archer', 'E', 1], ['imp', 'W', 2]], [['prism', 'W', 1], ['prism', 'E', 1], ['charger', 'N', 1], ['lamp', 'S', 1]]] },
    { name: '千鏡巫王', boss: true, hint: '場上還有發亮的晶核時巫王打不動——先把晶核全部擊破',
      waves: [[['oracle', 'N', 1]]] },
  ],
}
// 第七境：百燈街。燈火妖點燃一串燈籠；首領萬燈狐仙會分出沒有影子的分身。
export const REALM7 = {
  name: '百燈街',
  stages: [
    { name: '暮色碼頭', hint: '燈火妖朝你點燃一串燈籠，由近到遠依序爆開——往旁邊走，別沿著那一串後退',
      waves: [[['wisp', 'N', 2]], [['wisp', 'E', 1], ['wisp', 'W', 1], ['imp', 'N', 2]]] },
    { name: '紅紙傘巷', hint: '兩串燈籠會交叉；留意哪一串先亮',
      waves: [[['wisp', 'E', 1], ['wisp', 'W', 1], ['imp', 'S', 2]], [['wisp', 'N', 2], ['prism', 'S', 1], ['imp', 'E', 2]]] },
    { name: '雙拱橋', hint: '燈籠是拋過來的，掩體擋不住；箭與光束才擋得住',
      waves: [[['wisp', 'N', 1], ['archer', 'E', 1], ['charger', 'W', 1]], [['wisp', 'E', 1], ['wisp', 'W', 1], ['prism', 'N', 1], ['ninja', 'S', 1]]] },
    { elite: true, name: '花火樓', hint: '巡夜燈使的燈籠串更長；貼近時當心牠的掃擊',
      waves: [[['wispChief', 'N', 1], ['wisp', 'S', 1]], [['wisp', 'N', 1], ['wisp', 'E', 1], ['imp', 'W', 2]]] },
    { name: '燈籠市集', hint: '場面最亂的一關；先清掉會放範圍招的',
      waves: [[['wisp', 'N', 2], ['imp', 'S', 3]], [['wisp', 'E', 1], ['magma', 'W', 1], ['archer', 'N', 1], ['charger', 'S', 1]],
        [['wisp', 'N', 2], ['wisp', 'S', 1], ['prism', 'E', 1], ['ninja', 'W', 1]]] },
    { name: '流螢汀洲', hint: '從燈串側面突破包圍。',
      waves: [[['wisp', 'W', 1], ['wisp', 'E', 1], ['ninja', 'N', 1]], [['wisp', 'S', 1], ['tide', 'E', 1], ['imp', 'W', 2]]] },
    { name: '夜市盡頭', hint: '燈火點亮時，先找兩串燈籠之間的空隙。',
      waves: [[['wisp', 'N', 1], ['archer', 'W', 1], ['charger', 'S', 1]], [['wisp', 'E', 1], ['wisp', 'W', 1], ['prism', 'S', 1], ['imp', 'N', 2]]] },
    { name: '萬燈狐仙', boss: true, hint: '狐仙會分成三隻：沒有影子的是分身，一碰就散；找有影子的本體打',
      waves: [[['fox', 'N', 1]]] },
  ],
}
// 第八境：蝕日殿。蝕刃躍起後落在影子上；首領噬日魔君輪流使出前七境首領的招式。
export const REALM8 = {
  name: '蝕日殿',
  stages: [
    { name: '斷柱門', hint: '蝕刃躍起後會落在地上的影子處——影子出現就離開那一圈',
      waves: [[['blade', 'N', 2]], [['blade', 'E', 1], ['blade', 'W', 1], ['imp', 'N', 2]]] },
    { name: '沉星臺', hint: '蝕刃在空中打不到；等牠落地再出手',
      waves: [[['blade', 'N', 1], ['blade', 'S', 1], ['imp', 'E', 2]], [['blade', 'E', 1], ['blade', 'W', 1], ['wisp', 'N', 1], ['imp', 'S', 2]]] },
    { name: '燼灰長廊', hint: '前幾境的敵人都回來了；斷柱擋得住箭與光束',
      waves: [[['blade', 'N', 1], ['archer', 'E', 1], ['prism', 'W', 1]], [['blade', 'E', 1], ['blade', 'W', 1], ['magma', 'N', 1], ['wisp', 'S', 1]]] },
    { elite: true, name: '最後日晷', hint: '殘月刃衛躍擊之後接兩道直線斬',
      waves: [[['bladeChief', 'N', 1], ['blade', 'S', 1]], [['blade', 'N', 1], ['blade', 'E', 1], ['wisp', 'W', 1]]] },
    { name: '血月庭', hint: '七境的招式混在一起；看清地上每一種預兆',
      waves: [[['blade', 'N', 2], ['tide', 'S', 1], ['ninja', 'E', 1]], [['blade', 'E', 1], ['prism', 'W', 1], ['archer', 'N', 1], ['magma', 'S', 1]],
        [['blade', 'N', 2], ['blade', 'S', 1], ['wisp', 'E', 1], ['charger', 'W', 1]]] },
    { name: '逆月浮橋', hint: '躍擊落地時繞到蝕刃身後。',
      waves: [[['blade', 'N', 1], ['blade', 'S', 1], ['lamp', 'E', 1]], [['blade', 'W', 1], ['prism', 'N', 1], ['archer', 'E', 1]]] },
    { name: '殘陽王門', hint: '引開躍擊，再直取後排燈火妖。',
      waves: [[['blade', 'E', 1], ['blade', 'W', 1], ['wisp', 'N', 1]], [['blade', 'N', 1], ['blade', 'S', 1], ['wisp', 'E', 1], ['magma', 'W', 1]]] },
    { name: '噬日魔君', boss: true, hint: '魔君輪流使出前七境首領的招式——直線斬、掀浪、地縫、折線、燈籠串，你都見過了',
      waves: [[['eclipse', 'N', 1]]] },
  ],
}
export const REALMS = [REALM1, REALM2, REALM3, REALM4, REALM5, REALM6, REALM7, REALM8]
// 掀浪把場地沿東西向分成四道，各寬 3 公尺
const LANES = 4, LANE_W = (MAIN.x1-MAIN.x0)/LANES, LANE_X0 = MAIN.x0
const laneOf = (x) => clamp(floor((x - LANE_X0) / LANE_W), 0, LANES - 1)

// ---------- 升級 ----------
// 經驗與等級每位旅人各自計算：擊倒敵人時，依各人對牠造成的傷害比例分配經驗。
// 升級當下體力上限 +5 ；過關後每升一級可從三項強化中選一項。只在這趟旅途內有效。
export const xpNeed = (level) => 30 + 24 * (level - 1)
export const UPGRADES = {
  atk: { name: '利刃', max: 5, desc: '造成的傷害 +15%' },
  hp: { name: '厚實', max: 5, desc: '體力上限 +20' },
  spd: { name: '疾步', max: 3, desc: '移動速度 +7%' },
  cd: { name: '凝神', max: 3, desc: '種族大招冷卻縮短 15%' }, // 閃身冷卻不能縮短（使用者指定），原本的輕身改成這張
  crit: { name: '會心', max: 3, desc: '12% 機率造成 1.8 倍傷害' },
  leech: { name: '餘燼回流', max: 3, desc: '親手擊倒敵人時獲得 3 點護盾' },
  tech: { max: 3 }, // 職業招式強化
  race: { max: 3 }, // 種族被動強化
}
const TECH_UP = [
  '延刃：迴旋斬的攻擊距離 +0.25', '裂地：落岩錘的落點半徑 +0.25', '星爆：流星彈的濺射半徑 +0.3、濺射傷害 +50%', '長槍：疾風刺的貫穿距離 +0.5',
  '合剪：同一敵人兩刀全中的加傷 +2', '餘韻：迴響鐘的護盾量 +1', '碎岩：崩山拳的撞牆傷害 +3', '長風：回風扇的射程 +0.4',
  '透甲：穿雲矢對第二個敵人的傷害 +3', '反震：格擋後盾擊的加傷 +3', '久燃：星火瓶的燃燒時間 +0.5 秒', '回鋒：弦月迴旋回程再中同一敵人的加傷 +2',
]
const RACE_UP = [
  '連擊護身的護盾量 +4', '靜心追擊的傷害倍率 +0.35', '狐步的加速時間 +0.8 秒', '龍鱗的護盾 +15',
  '踏雪縮短的大招冷卻再 +0.25 秒', '潮息的護盾量 +1', '藏果的護盾量 +3%', '春芽的護盾 +3',
]
export const READY_SECONDS = 3 // 進關卡的倒數秒數（使用者指定要先倒數並確認校正）
export const LEVEL_HEAL = 0.2 // 升級時回復的體力，占體力上限的比例
export const PICK_TIME = 15 // 選強化的時限，逾時自動選游標所在的那一項
function barrier(p,amt,duration=10) {
  p.shield = min(p.maxHp,p.shield+amt)
  p.shieldT=max(duration,p.shieldT)
}
const active=p=>p.currentPath??p.build.path
// 可以掉補血品的敵人：不含場景物件、晶核與分身
const droppable = (e) => !e.def.prop && !e.def.still && !e.def.shade
const chimePeriod = (p,path=active(p)) => path === 0 || (path === 1 && refined(p.build,1)) ? 2 : 3
const newUps = () => ({ atk: 0, hp: 0, spd: 0, cd: 0, crit: 0, leech: 0, tech: 0, race: 0 })

const SPAWN = { N: [0, -7.4, 0.7, 0.9], S: [0, 3.9, 3.6, 0.3], E: [5.5, 0.4, 0.3, 2.2], W: [-5.5, 0.6, 0.3, 2.0] }
const START_SPOTS = [[0, 2.4], [-1.3, 2.9], [1.3, 2.9], [0, 3.6]]

export const MAX_PLAYERS = 4

export class EmberSim {
  // opts：seed 亂數種子、invincible 玩家不受傷（流程測試用）
  constructor(opts = {}) {
    this.paused = false
    this.pauseVersion = 0
    this.pickIds=new WeakMap(); this.nextPickId=1
    this.opts = opts
    this.relicRand=lcg((opts.seed??Math.random()*2**32)^0x5fa9)
    this.roadRand=lcg((opts.seed??Math.random()*2**32)^0x7712)
    this.roundId=0
    this.styleRand=lcg((opts.seed??Math.random()*2**32)^0xbb17)
    this.fieldRand=lcg((opts.seed??Math.random()*2**32)^0x5ea1)
    this.rand = lcg(opts.seed ?? ((Date.now() ^ (Math.random() * 2 ** 32)) >>> 0))
    this.players = new Map()
    this.devices=[]; this.drops=[]; this.artifacts=[]
    this.enemies = []; this.shots = []; this.hazards = []; this.zones = []; this.events = []; this.pending = []
    this.nextId = 1
    this.phase = 'lobby' // lobby → intro → fight → clear → …→ victory；全員倒下為 defeat
    this.stage = 0; this.wave = -1; this.pt = 0; this.time = 0; this.acc = 0; this.journey = 0; this.gap = 0
    this.realmIndex = 0
    this.journeyId = ''; this.defeats = 0; this.award = null
    // 逐關獎勵：fought 這一場有沒有打傷敵人；tally 這趟旅途累計結算了幾次、幾點；gain 這一場剛結算的點數；afterPick 選完強化後要做什麼
    this.fought = false; this.tally = { seq: 0, total: 0 }; this.gain = 0; this.afterPick = 'advance'
    this.difficulty = 0; this.nextDifficulty = 0
    legacy.bind({ JOB, resolve, MAIN, PLAYER_R }); legacy.clear(this)
    story.reset(this) // 主線劇情：opts.story 為真才會播（正式遊戲與伺服器開啟，測試預設關閉）
  }
  get realm() { return REALMS[this.realmIndex] }
  get tier() { return this.realmIndex } // 境數越後，敵人越強

  // ----- 玩家進出與輸入 -----
  // keep：重新連線時帶回 seat(p) 記下的該趟資料（種族、職業、等級與強化），不重抽
  // perks：這位旅人在餘燼商店買的永久物品（見 meta.js），由呼叫端從存檔帶入
  addPlayer(id, name, keep, perks) {
    if (this.players.has(id)) return this.players.get(id)
    const used = new Set([...this.players.values()].map((p) => p.slot))
    let slot = 0
    while (used.has(slot)) slot++
    if (slot >= MAX_PLAYERS) return null
    const p = {
      id, slot, name: String(name || `旅人${slot + 1}`).slice(0, 12), race: -1, job: -1,
      x: 0, z: 0, yaw: PI, vx: 0, vz: 0, kx: 0, kz: 0,
      hp: PLAYER_HP, maxHp: PLAYER_HP, shield: 0, shieldT: 0,
      state: 'idle', atkT: -1, dodgeT: -1, hurtT: 0, inv: 0, dodgeCd: 0, gait: 0, step: 0,
      haste: 0, homing: false, combo: 0, dragonUsed: false, revive: 0,
      bells:[0,0,0], chime: 0, calm: 0, tideCd: 0, berryUsed: false, bloomUsed: false, guarded: false,
      input: { mx: 0, mz: 0, a: 0, d: 0, s: 0, ah: false }, seenA: 0, seenD: 0, seenS: 0, bufS: 0, lg: null, bufA: 0, bufD: 0,
      charge:relic.charge(), bag:road.bag(), burstStep:0, relicHits:0, dealt: 0, kills: 0,
      xp: 0, level: 1, pend: 0, up: newUps(), build: newBuild(), pick: null, navSeen: 0,
      perks: cleanPerks(perks), nextPerks: null, wardUsed: false,
      tally: { seq: 0, total: 0 }, // 這位旅人在這趟旅途領到的逐關獎勵（途中加入的人從零算起）
    }
    this.players.set(id, p)
    this.resizeEnemies()
    if (this.phase !== 'lobby') { // 途中加入：當場抽選並落在起點
      if (keep && keep.race >= 0 && keep.job >= 0) {
        Object.assign(p, { race: keep.race, job: keep.job, level: keep.level || 1, xp: keep.xp || 0, pend: keep.pend || 0, up: { ...newUps(), ...keep.up } })
        p.maxHp = keep.maxHp || PLAYER_HP; p.hp=keep.hp??p.maxHp; p.power=keep.power||0; p.lastPath=keep.lastPath; p.wardUsed = !!keep.wardUsed
        if(keep.bag)p.bag=structuredClone(keep.bag)
        p.ultBroken=keep.ultBroken
        p.ultReady=this.time+(keep.ultLeft||0) // 重連不會讓大招冷卻歸零
        if(keep.roomStep===this.roomStep){
          p.dashReady=keep.dashReady||0;p.valor=keep.valor||0
          p.burstStep=keep.burstStep||0
          p.relicHits=keep.relicHits||0
          p.charge={...relic.charge(),...keep.charge}
        }
        if (keep.build) p.build = structuredClone(keep.build)
        if(this.phase==='levelup' && ['fork','camp','reward'].includes(this.afterPick)){
          if(keep.roundId===this.roundId){p.pick=keep.pick;p.vote=keep.vote}
        }else if (this.phase === 'levelup' && p.pend) {
          p.pick = !keep.pick?.kind && keep.pick || this.offer(p)
          if (!p.pick) p.pend = 0
        }
        if (keep.tally) p.tally = { seq: keep.tally.seq | 0, total: keep.tally.total | 0 }
      } else { this.roll(p); p.build=newBuild(this.styleRand); p.maxHp = p.hp = PLAYER_HP + 10 * p.perks.vigor }
      legacy.equip(this, p) // 傳承技能：依抽到的種族與職業裝上
      this.place(p)
      if(keep && keep.roomStep===this.roomStep)p.dodgeCd=keep.dodgeCd||0
    }
    return p
  }
  removePlayer(id) { if(this.players.delete(id))this.resizeEnemies() }
  get partyFactor() { return (10+3*max(0,this.players.size-1))/10 }
  enemyHealth(def) {
    if(def.prop||def.shade)return def.hp
    return round(def.hp*this.partyFactor*(1+.45*this.tier)*diffScale(this.difficulty).hp*story.bossHealth(this,def))
  }
  resizeEnemies(){
    for(const e of this.enemies){
      if(e.hp<=0||e.def.prop||e.def.shade)continue
      const hp=this.enemyHealth(e.def)
      if(e.maxHp===hp)continue
      const ratio=hp/e.maxHp
      e.hp=max(1,round(e.hp*ratio))
      e.maxHp=hp
      for(const id in e.dmgBy)e.dmgBy[id]*=ratio
    }
  }
  pickId(p) {
    if(!p?.pick)return 0
    if(!this.pickIds.has(p.pick))this.pickIds.set(p.pick,this.nextPickId++)
    return this.pickIds.get(p.pick)
  }
  // 這趟旅途中該旅人的進度，供重新連線時還原
  seat(p) { return { ultBroken:p.ultBroken, ultLeft:max(0,(p.ultReady||0)-this.time),dashReady:p.dashReady,valor:p.valor,roomStep:this.roomStep,burstStep:p.burstStep,relicHits:p.relicHits,charge:{...p.charge},dodgeCd:p.dodgeCd,bag:structuredClone(p.bag),roundId:this.roundId,vote:p.vote, journey: this.journey, race: p.race, job: p.job, level: p.level, xp: p.xp, pend: p.pend, up: { ...p.up }, build: structuredClone(p.build), pick: p.pick, hp:p.hp, power:p.power, lastPath:p.lastPath, maxHp: p.maxHp, wardUsed: p.wardUsed, tally: { ...p.tally } } }
  // 選下一趟旅途的難度。只能選到提出的人已開放的級數；開新旅途時生效
  setDifficulty(id, d) {
    const p = this.players.get(id)
    if (!p) return false
    const cap = (p.nextPerks || p.perks).diff
    this.nextDifficulty = clamp(floor(Number(d)) || 0, 0, min(MAX_DIFF, cap))
    return true
  }
  // 更新永久物品。旅途進行中買的東西從下一趟旅途才生效，免得半路改變數值
  setPerks(id, perks) {
    const p = this.players.get(id)
    if (!p) return false
    if (this.phase === 'lobby') p.perks = cleanPerks(perks); else p.nextPerks = cleanPerks(perks)
    return true
  }
  // mx、mz：移動向量（+x 向右、+z 朝鏡頭，即畫面下方）；a、d：攻擊與閃身的累計按下次數；ah：攻擊鍵是否按住
  setInput(id, inp) {
    const p = this.players.get(id)
    if (!p) return
    const i = p.input
    if (Number.isFinite(inp.mx)) i.mx = clamp(inp.mx, -1, 1)
    if (Number.isFinite(inp.mz)) i.mz = clamp(inp.mz, -1, 1)
    if (Number.isFinite(inp.a)) i.a = inp.a
    if (Number.isFinite(inp.d)) i.d = inp.d
    if (Number.isFinite(inp.s)) i.s = inp.s // 傳承技能：累計按下次數
    i.c = !!inp.c // 詠唱大招（按住或搖晃中）
    i.ah = !!inp.ah
    i.tilt=!!inp.tilt
    if(p.zero===undefined)p.zero=Number.isSafeInteger(inp.zero)?inp.zero:0 // 第一筆只當基準（重連的人帶著舊的累計次數，不算按過）
    if(Number.isSafeInteger(inp.zero)&&inp.zero>0&&inp.zero!==p.zero){
      p.zero=inp.zero
      p.faceForward=true
      if (!p.ok) { p.ok = true; this.emit({ k: 'ready', id: p.id }) } // 按過校正：這趟旅途的手把確認完成
    }
  }
  // 種族八選一；職業只從這位旅人已解鎖的職業裡抽
  roll(p) { p.race = floor(this.rand() * RACES.length); p.job = p.perks.jobs[floor(this.rand() * p.perks.jobs.length)] }
  place(p) {
    const [x, z] = START_SPOTS[p.slot % START_SPOTS.length]
    Object.assign(p, { x, z, yaw: PI, vx: 0, vz: 0, kx: 0, kz: 0, state: p.hp > 0 ? 'idle' : 'down', atkT: -1, dodgeT: -1, hurtT: 0, inv: 1, dodgeCd: 0, gait: 0, revive: 0, rescueId: null, rescueTicks: 0, rescueHeld: false, bufA: 0, bufD: 0 })
    p.seenA = p.input.a; p.seenD = p.input.d
    legacy.rest(this, p)
  }

  // ----- 旅途流程 -----
  // 開新旅途：每位玩家各抽一次種族與職業；重試與換關沿用該趟結果
  startJourney() {
    if (!this.players.size) return false
    this.route=null; this.prize=false; this.deck=[]
    this.journey++
    // 旅途 ID：通關點數以它為憑，同一趟只能領一次
    this.journeyId = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10) + '-' + this.journey
    this.defeats = 0; this.award = null; this.tally = { seq: 0, total: 0 }; this.gain = 0
    story.reset(this)
    for (const p of this.players.values()) p.ok = false // 每趟旅途重新確認一次手把
    for (const p of this.players.values()) if (p.nextPerks) { p.perks = p.nextPerks; p.nextPerks = null }
    // 難度不超過在場旅人中開放得最高的那一位（選難度的人可能已經離開）
    this.difficulty = min(this.nextDifficulty, max(0, ...[...this.players.values()].map((p) => p.perks.diff)))
    for (const p of this.players.values()) {
      this.roll(p)
      legacy.equip(this, p)
      const hp = PLAYER_HP + 10 * p.perks.vigor // 護身符
      Object.assign(p, { charge:relic.charge(), bag:road.bag(), burstStep:0, relicHits:0, dealt: 0, kills: 0, xp: 0, level: 1, pend: 0, up: newUps(), build: newBuild(this.styleRand), pick: null, maxHp: hp, hp, ultReady: 0, ultBroken:false, rally: 0, chant: 0, power:0, lastPath:null, wardUsed: false, tally: { seq: 0, total: 0 } })
    }
    this.stage = 0; this.realmIndex = 0
    this.beginStage()
    return true
  }
  // 原關重試：保留角色、等級、經驗與強化。有人還有升級沒選就先選，選完再回原關
  retry() {
    if (this.phase !== 'defeat') return false
    if (!this.startPicks('retry')) this.restage()
    return true
  }
  restage() {
    for (const p of this.players.values()) p.hp = p.maxHp
    this.beginStage()
  }
  // 結算一筆逐關獎勵。整場只在過關或落敗的那一格呼叫一次；之後快照裡的累計值不再變動，客戶端憑序號去重
  settle(points) {
    this.gain = points
    this.tally = { seq: this.tally.seq + 1, total: this.tally.total + points }
    for (const p of this.players.values()) p.tally = { seq: p.tally.seq + 1, total: p.tally.total + points }
  }
  beginStage() {
    const st = this.realm.stages[this.stage]
    if (st.boss || st.elite) this.route = null
    useWorld(this.realmIndex, this.stage)
    this.devices=[]; this.drops=[]; this.artifacts=[]
    this.enemies = []; this.shots = []; this.hazards = []; this.zones = []; this.pending = []
    this.wave = -1; this.pt = 0; this.gap = 0; this.phase = 'intro'
    this.roomStep=(this.roomStep||0)+1
    this.slowUntil=0
    this.mission={fire:12,x:0,z:0,next:10,won:false}
    legacy.clear(this)
    this.fought = false; this.gain = 0
    for (const p of this.players.values()) {
      if (p.hp <= 0) p.hp = round(p.maxHp * 0.5)
      Object.assign(p, { currentPath:null, shield: 0, shieldT: 0, dragonUsed: false, berryUsed: false, bloomUsed: false, guarded: false, bells:[0,0,0], chime: 0, calm: 0, tideCd: 0, haste: 0, homing: false, combo: 0 })
      p.dashReady=0;p.valor=0;p.dashOrigin=null
      p.burstStep=0; p.relicHits=0; p.charge=relic.charge()
      const guard=p.bag.guard+(road.has(p,'shell')?40:0)
      if(guard)barrier(p,guard,30)
      if(p.perks.rest)barrier(p,10*p.perks.rest,30)
      if(p.build.gifts.includes('shelter'))barrier(p,20,30)
      this.place(p)
    }
    this.emit({ k: 'stage', stage: this.stage, realm: this.realmIndex, name: st.name, elite: !!st.elite, boss: !!st.boss })
    story.cut(this, story.entering(this), () => { this.phase = 'intro'; this.pt = 0 }) // 進場劇情播完才開打
  }
  spawnWave(w,reinforcement=false) {
    this.wave = w
    const st = this.realm.stages[this.stage]
    const extra = max(0, this.players.size - 1)
    const list = []
    for (const [type, gate, n] of st.waves[w]) {
      if (reinforcement && (ENEMY[type].elite || ENEMY[type].boss)) continue
      for (let i = 0; i < n; i++) list.push([type, gate])
    }
    // 多人：雜兵數量隨人數增加，菁英與首領改為加厚血量
    const grunts = list.filter(([t]) => !ENEMY[t].elite && !ENEMY[t].boss)
    for (let i = 0; i < round(grunts.length * 0.5 * extra); i++) list.push(grunts[i % grunts.length])
    // 斷橋第一波從兩側增援，守關菁英只在固定關卡登場。
    if (!w && !reinforcement && this.route === 'elite' && grunts.length) {
      const escort = grunts[0][0]
      list.push([escort, 'E'], [escort, 'W'])
    }
    const count = {}
    for (const [type, gate] of list) {
      const def = ENEMY[type], [sx, sz, jx, jz] = SPAWN[gate]
      const k = (count[gate] = (count[gate] || 0) + 1)
      const p = { x: sx + (this.rand() * 2 - 1) * jx, z: sz + (this.rand() * 2 - 1) * jz - (gate === 'N' ? (k - 1) * 0.5 : 0) }
      p.x *= MAP_SCALE; p.z *= MAP_SCALE
      resolve(p, def.r)
      this.enemies.push(this.makeEnemy(type, p.x, p.z, atan2(-p.x, 1 - p.z)))
    }
    if(w===0&&!reinforcement){
      if(this.route==='hunt')this.mission.target=this.enemies[floor(this.roadRand()*this.enemies.length)].id
      if(this.route==='shrine')resolve(this.mission,.55)
      populate(this,resolve)
    }
    this.emit({ k: 'wave', wave: w, of: st.waves.length })
  }
  makeEnemy(type, x, z, yaw) {
    const def = ENEMY[type], hp = this.enemyHealth(def)
    return {
      id: this.nextId++, type, def, x, z, yaw, kx: 0, kz: 0,
      hp, maxHp: hp, state: 'spawn', t: 0, cd: 0.6 + this.rand() * 0.8, stag: 0, flash: 0,
      target: null, path: null, repath: this.rand() * 0.3, hitSet: null, seq: null, step: null, p2: false,
      rainCd: 4, leapCd: 3, coreCd: 0.5, turn: 0, side: this.rand() < 0.5 ? 1 : -1, moved: 0, dmgBy: {},
    }
  }
  emit(e) { this.events.push(e) }
  alive() { return [...this.players.values()].filter((p) => p.state !== 'down') }

  // ----- 時間推進 -----
  // Requests describe the state the caller saw. Two simultaneous presses cannot undo each other.
  setPaused(value, version) {
    if (typeof value !== 'boolean' || value === this.paused || version !== this.pauseVersion) return
    if (!['intro','fight','clear','levelup','story'].includes(this.phase)) return
    this.paused = value
    this.pauseVersion++
    for (const p of this.players.values()) {
      p.seenA = p.input.a
      p.seenD = p.input.d
      p.input.mx = p.input.mz = 0
      p.input.ah = false
      p.bufA = p.bufD = 0
    }
  }
  step(dt) {
    if (this.paused) return
    this.acc += min(dt, 0.25)
    while (this.acc >= TICK) { this.tick(); this.acc -= TICK }
  }
  tick() {
    if (this.paused) return
    const dt = TICK
    this.time += dt; this.pt += dt
    if (this.phase === 'lobby' || this.phase === 'defeat') return
    if (this.phase === 'story') return story.update(this, dt) // 劇情演出中：戰場凍結
    useWorld(this.realmIndex, this.stage)
    if (this.phase === 'levelup') return this.updatePicks()
    for (const p of this.players.values()) this.updatePlayer(p, dt)
    if (this.phase === 'victory') return
    // 進關卡：先倒數；開了確認（opts.ready）時還要每位旅人這趟旅途都按過一次校正才開打
    if (this.phase === 'intro') { if (this.pt >= (this.opts.ready ? READY_SECONDS : 2.2) && !this.unready().length) { this.phase = 'fight'; this.pt = 0; this.spawnWave(0) } return }
    if (this.phase === 'clear') {
      collect(this,segmentBlocked)
      if (this.pt >= 2.8) this.afterClear()
      return
    }
    legacy.flush(this) // 傳承技能的延遲效果
    const enemyDt=this.time<this.slowUntil?dt*.5:dt
    for (const e of this.enemies) if (e.hp > 0) this.updateEnemy(e, enemyDt * legacy.pace(this, e)) // 這一格已被打倒的不再行動（否則首領會在倒下後才召喚援軍）
    this.separate()
    updateField(this,dt,resolve,segmentBlocked)
    this.updateZones(dt)
    relic.tick(this,dt,resolve,segmentBlocked)
    this.updateShots(dt)
    this.updateHazards(dt)
    this.updateRescues()
    this.enemies = this.enemies.filter((e) => e.hp > 0)
    if (this.players.size && !this.alive().length) {
      this.phase = 'defeat'; this.pt = 0; this.defeats++
      if (this.fought) this.settle(DEFEAT_POINTS) // 有打傷敵人的落敗才給點數；原地等到全滅不給
      this.emit({ k: 'defeat', points: this.gain }); return
    }
    road.missionTick(this,dt)
    if(this.route==='siege'&&this.pt<60)return
    if (!this.enemies.some(e=>!e.def.prop) && !this.pending.length) {
      this.gap += dt
      const st = this.realm.stages[this.stage]
      // Allow a chase already in progress to finish, without requiring a chest kill.
      if (this.wave + 1 >= st.waves.length && this.enemies.some(e=>e.type==='chest' && e.hp<10)) {
        this.gap=0
        return
      }
      if (this.gap >= 0.9) {
        this.gap = 0
        if (this.wave + 1 < st.waves.length) this.spawnWave(this.wave + 1)
        else {
          this.shots = []; this.hazards = []; this.zones = []
          road.rewards(this)
          this.devices=[]; this.enemies=[]
          const realmDone = this.stage + 1 >= this.realm.stages.length // 擊敗這一境的首領
          const last = realmDone && this.realmIndex + 1 >= REALMS.length
          this.phase = 'clear'; this.pt = 0
          for (const p of this.players.values()) { // 過關：倒地者起身
            this.stopRescue(p)
            p.revive = 0
            if (p.state === 'down') { p.state = 'idle'; p.hp = round(p.maxHp * 0.5); p.inv = 1 }
          }
          // 通關點數：最後一位首領倒下才發；全程沒有全員倒下過再加一筆。每位旅人各自領進自己的存檔
          if (last) this.award = { id: this.journeyId, points: round((CLEAR_POINTS + (this.defeats ? 0 : FLAWLESS_BONUS)) * diffScale(this.difficulty).points), flawless: !this.defeats, difficulty: this.difficulty }
          this.settle(realmDone ? BOSS_POINTS : STAGE_POINTS) // 逐關獎勵；最後一位首領另外還有上面的通關獎勵
          // 獎勵到這裡已經結算完（只此一次）。接著是劇情：菁英的殘響、首領的終幕、火種取捨與結局，播完才進入過關或通關階段
          const points = this.gain, stageNow = this.stage, realmName = this.realm.name
          story.cleared(this, st, realmDone, last, () => {
            this.phase = last ? 'victory' : 'clear'; this.pt = 0
            this.emit({ k: last ? 'victory' : 'clear', stage: stageNow, realmDone, realm: realmName, points })
          })
        }
      }
    } else this.gap = 0
  }

  unready() { return this.opts.ready ? [...this.players.values()].filter((p) => !p.ok).map((p) => p.id) : [] }
  skipStory(id) { return story.skip(this, id) }
  fastStory(id) { return story.fast(this, id) }
  // 小關結束後：有人還有升級沒選就先選強化，否則直接前進
  afterClear() { if (!road.award(this) && !this.startPicks('advance')) this.advance() }
  // 進入強化選擇。next 記下選完之後要做什麼：'advance' 前進到下一關，'retry' 回原關重打。
  // 沒有人有東西可選（沒升級，或強化已全部升滿）就回傳 false，由呼叫端直接往下走
  startPicks(next) {
    for (const p of this.players.values()) {
      p.pick = p.pend > 0 ? this.offer(p) : null
      if (!p.pick) p.pend = 0
      p.navSeen = 0; p.seenA = p.input.a; p.seenD = p.input.d
    }
    if (![...this.players.values()].some((p) => p.pick)) return false
    this.phase = 'levelup'; this.pt = 0; this.afterPick = next
    this.emit({ k: 'levelup', retry: next === 'retry' })
    return true
  }
  // 前進到下一小關；打完首領則進入下一境
  advance() {
    if (this.stage + 1 >= this.realm.stages.length) { this.realmIndex++; this.stage = 0; this.emit({ k: 'realm', index: this.realmIndex, name: this.realm.name }) }
    else this.stage++
    useWorld(this.realmIndex,this.stage)
    const next = this.realm.stages[this.stage]
    if (this.stage > 0 && !next.elite && !next.boss) return road.fork(this)
    this.route=null
    this.beginStage()
  }
  // 從還沒升滿的強化裡隨機給三項
  offer(p) {
    const keys = Object.keys(UPGRADES).filter((k) => p.up[k] < UPGRADES[k].max)
    for (let i = keys.length - 1; i > 0; i--) { const j = floor(this.rand() * (i + 1)); [keys[i], keys[j]] = [keys[j], keys[i]] }
    const opts = keys.slice(0, 3).map((key) => ({
      key, n: p.up[key], max: UPGRADES[key].max,
      name: key === 'tech' ? TECHNIQUES[p.job] : key === 'race' ? RACES[p.race] : UPGRADES[key].name,
      desc: key === 'tech' ? TECH_UP[p.job] : key === 'race' ? RACE_UP[p.race] : UPGRADES[key].desc,
    }))
    attachChoices(p, opts, this.rand)
    for (const o of opts) if (o.key === "tech") o.desc = techText(p,o)
    return opts.length ? { opts, cur: min(1, opts.length - 1) } : null
  }
  // 選定強化。idx 省略時取游標所在的那一項
  choose(id, idx) {
    if (this.paused) return false
    const p = this.players.get(id)
    if (this.phase !== 'levelup' || !p || !p.pick) return false
    const o = p.pick.opts[Number.isInteger(idx) ? idx : p.pick.cur]
    if (!o) return false
    if (p.pick.kind === 'flame') { p.seenA = p.input.a; return story.vote(this, p, o) }
    if(p.pick.kind==='road'){
      p.seenA=p.input.a
      return road.decide(this,p,o)
    }
    if (o.choice) p.build = structuredClone(p.build)
    applyChoice(p, p.pick.opts, o.choice)
    p.up[o.key]++
    if (o.key === 'hp') p.maxHp += 20
    p.pend--
    p.pick = p.pend > 0 ? this.offer(p) : null
    if (!p.pick) p.pend = 0
    else if (!this.opts.manualPicks) this.pt = 0
    this.emit({ k: 'picked', id: p.id, key: o.key, name: o.name })
    return true
  }
  // 選強化期間：左右移動游標、攻擊鍵確認；所有人選完才繼續
  updatePicks() {
    for (const p of this.players.values()) {
      if (!p.pick) continue
      const dir = p.input.mx > 0.5 ? 1 : p.input.mx < -0.5 ? -1 : 0
      if (dir !== p.navSeen) { p.navSeen = dir; if (dir) p.pick.cur = clamp(p.pick.cur + dir, 0, p.pick.opts.length - 1) }
      if (p.input.a !== p.seenA) { p.seenA = p.input.a; this.choose(p.id) }
      else if (!this.opts.manualPicks && this.pt >= PICK_TIME) this.choose(p.id,p.pick.kind==='road'&&this.afterPick!=='fork'?0:p.pick.cur)
    }
    if (![...this.players.values()].some((p) => p.pick)) {
      for (const p of this.players.values()) { p.seenA = p.input.a; p.seenD = p.input.d }
      if (this.afterPick === 'flame') story.resolve(this)
      else if (this.afterPick === 'retry') this.restage()
      else if(this.afterPick==='advance')this.advance()
      else road.finish(this)
    }
  }
  gainXp(p, amount) {
    p.xp += amount
    while (p.xp >= xpNeed(p.level)) {
      p.xp -= xpNeed(p.level); p.level++; p.pend++; p.maxHp += 5
      // 升級回復兩成體力（使用者指定）；倒地的人不會因此站起
      if (p.state !== 'down' && p.hp > 0) p.hp = min(p.maxHp, p.hp + round(p.maxHp * LEVEL_HEAL))
      this.emit({ k: 'level', id: p.id, level: p.level, x: r3(p.x), z: r3(p.z) })
    }
  }

  // 盾衛的日輪庇護：自己與 aegisR 公尺內站著的旅人獲得護盾。由這招疊加的護盾以 aegisCap 為上限，不會蓋掉別處來的更厚護盾
  aegis(p, amt) {
    const G = JOB[9]
    for (const q of this.alive()) {
      if (hypot(q.x - p.x, q.z - p.z) > G.aegisR) continue
      const to = max(q.shield, min(G.aegisCap, q.shield + amt))
      if (to > q.shield) { q.shield = to; q.shieldT = max(q.shieldT, 10); this.emit({ k: 'buff', id: q.id, what: 'shield', x: r3(q.x), z: r3(q.z) }) }
    }
  }

  // ----- 玩家 -----
  rescueTarget(p) {
    if (this.phase !== 'fight' || p.state === 'down' || this.players.size < 2) return null
    let target = null, distance = RESCUE_RADIUS
    for (const q of this.players.values()) {
      if (q.state !== 'down') continue
      const d = hypot(p.x - q.x, p.z - q.z)
      if (d <= distance) { target = q; distance = d }
    }
    return target
  }
  stopRescue(p) {
    if (p.state === 'rescue') p.state = 'idle'
    p.rescueId = null
    p.rescueTicks = 0
  }
  // After movement, knockback and damage. Each helper owns a timer, never sum or transfer it.
  updateRescues() {
    for (const q of this.players.values()) q.revive = 0
    for (const p of this.players.values()) {
      if (p.rescueId == null) continue
      const q = this.players.get(p.rescueId)
      if (p.state !== 'rescue' || q?.state !== 'down' || hypot(p.x-q.x,p.z-q.z) > RESCUE_RADIUS) {
        this.stopRescue(p)
        continue
      }
      q.revive = max(q.revive, ++p.rescueTicks / RESCUE_TICKS)
      if (p.rescueTicks < RESCUE_TICKS) continue
      q.state = 'idle'; q.hp = round(q.maxHp * 0.4); q.inv = 1.5; q.revive = 0
      for (const helper of this.players.values()) if (helper.rescueId === q.id) this.stopRescue(helper)
      this.emit({ k: 'revive', id: q.id, x: r3(q.x), z: r3(q.z) })
    }
  }
  updatePlayer(p, dt) {
    const J = JOB[p.job], inp = p.input
    p.inv = max(0, p.inv - dt); p.dodgeCd = max(0, p.dodgeCd - dt); p.haste = max(0, p.haste - dt)
    p.calm += dt; p.tideCd = max(0, p.tideCd - dt)
    if (p.shieldT > 0 && (p.shieldT -= dt) <= 0) p.shield = 0
    if (inp.a !== p.seenA) { p.seenA = inp.a; p.bufA = 0.25 } else if (inp.ah && p.bufA <= 0) p.bufA = 0.06
    if (inp.d !== p.seenD) { p.seenD = inp.d; p.bufD = 0.2 }
    p.bufA -= dt; p.bufD -= dt
    // 體感保留連續方向和傾角，其餘輸入維持八方向。
    let mx = 0, mz = 0
    if(p.faceForward&&p.state==='idle'){p.yaw=PI;p.faceForward=false;p.vx=p.vz=0}
    if(inp.tilt&&hypot(inp.mx,inp.mz)>.05){
      const n=max(1,hypot(inp.mx,inp.mz))
      mx=inp.mx/n;mz=inp.mz/n
    }else if (hypot(inp.mx, inp.mz) > 0.3) { const a = round(atan2(inp.mx, inp.mz) / (PI / 4)) * (PI / 4); mx = sin(a); mz = cos(a) }
    const before = { x: p.x, z: p.z }
    let want = 0

    if (p.state === 'down') {
      p.gait = 0; p.ms = 0
      return
    }
    if (p.atkT >= 0 && p.state !== 'attack') { p.atkT += dt; if (p.atkT / J.scale >= SWING_END) p.atkT = -1 }
    if (p.dodgeT >= 0 && p.state !== 'dodge') { p.dodgeT += dt; if (p.dodgeT >= DODGE.end) p.dodgeT = -1 }

    if (p.state === 'hurt') {
      p.hurtT -= dt
      if (p.hurtT <= 0) p.state = 'idle'
    }
    if (!inp.c) p.rescueHeld = false
    if (p.state === 'rescue' && (!inp.c || mx || mz || (p.bufD > 0 && p.dodgeCd <= 0))) this.stopRescue(p)
    // 閃身：可取消攻擊；有方向鍵往該方向，否則向後快退
    if (p.bufD > 0 && p.dodgeCd <= 0 && (p.state === 'idle' || p.state === 'attack' || p.state === 'chant' || p.state === 'legacy')) {
      p.bufD = 0; p.state = 'dodge'; p.dodgeT = DODGE.start; p.dodgeCd = DODGE.cd * road.cooldown(p); // 閃身冷卻只會變長不會縮短（使用者指定）
      p.chant = 0
      p.atkT = -1; p.perfect = false
      if (mx || mz) {
        const len=inp.tilt?hypot(mx,mz):1; p.ddx = mx/len; p.ddz = mz/len
        if (inp.tilt || mx * sin(p.yaw) + mz * cos(p.yaw) > -0.3) p.yaw = atan2(mx, mz) // 向後則保留面向，演出快退
      } else { const dir=inp.tilt?1:-1; p.ddx = dir*sin(p.yaw); p.ddz = dir*cos(p.yaw) }
      p.charge.reflected=false
      p.dashOrigin={x:p.x,z:p.z}
      if(road.has(p,'furnace'))this.fireField(p.id,p.x,p.z,1.45,3)
      if (p.build.gifts.includes('blaze')) this.fireField(p.id, p.x, p.z, 1.25, 2)
      this.emit({ k: 'dodge', id: p.id })
    }
    if (p.state === 'dodge') {
      const u0 = smooth((p.dodgeT - DODGE.moveFrom) / (DODGE.moveTo - DODGE.moveFrom))
      p.dodgeT += dt
      const u1 = smooth((p.dodgeT - DODGE.moveFrom) / (DODGE.moveTo - DODGE.moveFrom))
      this.movePlayer(p, p.ddx * (u1 - u0) * DODGE.dist*road.reach(p), p.ddz * (u1 - u0) * DODGE.dist*road.reach(p))
      if (p.dodgeT >= DODGE.free) {
        p.state = 'idle'
        relic.landing(this,p)
        legacy.onDodge(this, p, p.dashOrigin)
        if(road.has(p,"ghost"))this.pulse(p,2,24)
        if (p.job === 0 && learned(p.build).includes(2)) {
          const deep = refined(p.build,2)
          this.pulse(p, deep ? 2.4 : 1.8, deep ? 24 : 14)
          this.emit({k:'style',job:0,path:2,deep,x:r3(p.x),z:r3(p.z),yaw:r3(p.yaw)})
        }
        // 落地震波先結算，避免立即耗掉人族的破陣。
        if(this.phase==='fight' && p.dashOrigin && this.time>=(p.dashReady||0))this.raceDash(p)
        if (p.race === 2) { p.haste = 1.6 + 0.8 * p.up.race; this.emit({ k: 'buff', id: p.id, what: 'haste' }) } // 赤狐族：閃避後加速
      }
    }
    // 種族大招：按住詠唱，滿了就施放；放開、離開戰鬥或冷卻未到就停
    // Nearby rescue takes precedence even during ultimate cooldown. Require a fresh
    // press after rescue so continuing to shake cannot accidentally fire an ultimate.
    if (inp.c && p.state === 'idle') {
      const target = this.rescueTarget(p)
      if (target) {
        p.rescueHeld = true
        if (!mx && !mz) {
          p.state = 'rescue'; p.rescueId = target.id; p.rescueTicks = 0
          p.atkT = p.dodgeT = -1
          p.bufA = 0
        }
      }
    }
    const canUlt = !p.rescueHeld && this.phase === 'fight' && p.race >= 0 && this.time >= (p.ultReady || 0)
    if (p.state === 'idle' && inp.c && canUlt) { p.state = 'chant'; p.chant = 0; this.emit({ k: 'chant', id: p.id, what: 'start', race: p.race, x: r3(p.x), z: r3(p.z) }) }
    if (p.state === 'chant') {
      if (!inp.c || !canUlt) { p.state = 'idle'; p.chant = 0; this.emit({ k: 'chant', id: p.id, what: 'stop' }) }
      else if ((p.chant += dt) >= ULTS[p.race].chant) { p.state = 'idle'; p.chant = 0; this.ultimate(p) }
    }
    legacy.update(this, p, dt) // 傳承技能：主動招的輸入、被動招的條件
    // 出手
    // 輪刃使：輪刃還沒回到手上不能再擲
    const away = p.job === 11 && this.shots.some((s) => s.kind === 'glaive' && s.owner === p.id)
    if (p.bufA > 0 && !away && !(p.noAtk > this.time) && (p.state === 'idle' || (p.state === 'attack' && p.atkT / J.scale >= CHAIN_AT))) {
      if (p.state === 'attack') this.endSwing(p)
      p.currentPath=nextPath(p)
      p.bufA = 0; p.state = 'attack'; p.atkT = 0; p.hitSet = new Set(); p.landed = false; p.resolved = false; p.guarded = false
      p.tracking = p.homing; p.homing = false
      if (mx || mz) p.yaw = atan2(mx, mz)
      const t = this.aimTarget(p, p.tracking ? 9 : J.aim, p.tracking ? PI : 0.9)
      if (t && (!inp.tilt || p.tracking)) p.yaw = atan2(t.x - p.x, t.z - p.z)
      p.aimId = t ? t.id : 0
      this.emit({ k: 'swing', id: p.id, job: p.job })
    }
    if (p.state === 'attack') {
      const n0 = p.atkT / J.scale
      p.atkT += dt
      const n1 = p.atkT / J.scale
      if (p.tracking && n1 < J.contact) { // 森精靈追擊：接觸前持續對準目標
        const t = this.enemies.find((e) => e.id === p.aimId && e.hp > 0)
        if (t) p.yaw = atan2(t.x - p.x, t.z - p.z)
      }
      this.strike(p, J, n0, n1)
      if (n1 >= FREE_AT) { p.state = 'idle'; this.endSwing(p) }
    }
    // 走動
    if (p.state === 'idle') {
      p.slow = inPool(p.x, p.z) // 潮池拖慢腳步（閃身不受影響）
      const speed = J.speed * legacy.stride(this, p) * road.speed(p) * (p.haste > 0 ? 1.35 : 1) * (1 + 0.07 * p.up.spd) * (p.slow ? POOL_SLOW : 1)
      p.ms = speed // 快照帶給連線客戶端做走動預測
      const k = 1 - Math.exp(-18 * dt)
      p.vx += (mx * speed - p.vx) * k; p.vz += (mz * speed - p.vz) * k
      if (mx || mz) p.yaw += clamp(wrap(atan2(mx, mz) - p.yaw), -14 * dt, 14 * dt)
      this.movePlayer(p, p.vx * dt, p.vz * dt)
      want = hypot(p.vx, p.vz) / J.speed
    } else { p.vx = 0; p.vz = 0; p.ms = 0 }
    // 擊退
    if (p.kx || p.kz) {
      this.movePlayer(p, p.kx * dt, p.kz * dt)
      const f = Math.exp(-9 * dt); p.kx *= f; p.kz *= f
      if (hypot(p.kx, p.kz) < 0.05) p.kx = p.kz = 0
    }
    // 步相以碰撞後的實際位移累積；被擋住時腳步停下
    const moved = hypot(p.x - before.x, p.z - before.z)
    if (p.state === 'idle') {
      p.step += (moved / (2.094 * PLAYER_SCALE)) * TAU
      want = min(want, moved / (J.speed * dt) + 0.02)
    }
    p.gait += (clamp(want, 0, 1.2) - p.gait) * (1 - Math.exp(-12 * dt))
    if (p.gait < 0.01) p.gait = 0
  }
  // 大招冷卻：強化「凝神」每級 -15%，風神之羽 -35%
  ultCd(p) { return ULTS[p.race].cd * 0.85 ** p.up.cd * (road.has(p, 'feather') ? 0.65 : 1) }
  ultimate(p) {
    const U = ULTS[p.race], k = 1 + ULT_TIER * this.tier, party = this.alive()
    p.ultBroken = false
    p.ultReady = this.time + this.ultCd(p)
    const foes = this.enemies.filter((e) => !e.def.prop && e.hp > 0 && e.state !== 'spawn' && !e.invuln)
    const mob = (e) => !e.def.boss && !e.def.elite && !e.def.still
    // Capture positions before damage, knockback and pickup processing.
    const flowers = p.race === 7 ? [0,1,2].map(i=>({x:p.x+sin(i*TAU/3)*.8,z:p.z+cos(i*TAU/3)*.8})) : []
    const focus = [1,4].includes(p.race) ? foes : p.race === 0 ? party : p.race === 6 ? [...this.players.values()] : flowers
    const targets = focus.map(q=>({x:r3(q.x),z:r3(q.z),...(p.race===4?{frozen:mob(q)}:{})}))
    this.emit({ k: 'ult', id: p.id, race: p.race, x: r3(p.x), z: r3(p.z), r: U.r, targets })
    switch (p.race) {
      case 0: for (const q of party) { q.rally = this.time + 8; barrier(q, 20) } break
      case 1: for (const e of foes) { this.hurtEnemy(e, 45 * k, p, { quiet: true }); e.markUntil = this.time + 8 } break
      case 2: this.pulse(p, 5, 130 * k, p.x, p.z, 9); break
      case 3: this.pulse(p, 4, 60 * k, p.x, p.z, 4); this.fireField(p.id, p.x, p.z, 4, 6, round(8 * k)); break
      case 4: for (const e of foes) { if (mob(e)) e.stag = max(e.stag, 4); this.hurtEnemy(e, 30 * k, p, { quiet: true }) } break
      case 5:
        this.pulse(p, 7, 70 * k, p.x, p.z, 0)
        for (const e of foes) if (mob(e) && e.hp > 0 && hypot(e.x - p.x, e.z - p.z) <= 7 && !segmentBlocked(p.x, p.z, e.x, e.z)) { e.kx = (p.x - e.x) * 7; e.kz = (p.z - e.z) * 7 }
        for (const q of party) barrier(q, 15)
        break
      case 6:
        for (const q of this.players.values()) {
          if (q.state === 'down') { q.state = 'idle'; q.hp = round(q.maxHp * 0.3); q.inv = 1.5; q.revive = 0; this.emit({ k: 'revive', id: q.id, x: r3(q.x), z: r3(q.z) }) }
          barrier(q, round(q.maxHp * 0.4))
        }
        break
      case 7:
        for (const point of flowers) this.drops.push({ id: this.nextId++, type: 'heart', ...point })
        for (const q of party) q.haste = max(q.haste, 6)
        break
    }
  }
  raceDash(p){
    p.dashReady=this.time+5
    const event=(q,r)=>this.emit({k:'raceDash',id:p.id,race:p.race,x:r3(q.x),z:r3(q.z),r})
    const near=(q,r)=>hypot(q.x-p.x,q.z-p.z)<=r&&!segmentBlocked(p.x,p.z,q.x,q.z)
    const foes=this.enemies.filter(e=>!e.def.still&&e.hp>0&&e.state!=='spawn'&&!e.invuln)
    switch(p.race){
      case 0:p.valor=this.time+3;event(p,1);break
      case 1:{
        const target=foes.filter(e=>near(e,6)).sort((a,b)=>hypot(a.x-p.x,a.z-p.z)-hypot(b.x-p.x,b.z-p.z))[0]
        if(target){target.markUntil=this.time+4;event(target,.85)}
        else p.dashReady=0
        break
      }
      case 2:this.pulse(p,1.85,18,p.dashOrigin.x,p.dashOrigin.z,8);event(p.dashOrigin,1.85);break
      case 3:this.fireField(p.id,p.dashOrigin.x,p.dashOrigin.z,1.65,3,6);event(p.dashOrigin,1.65);break
      case 4:
      case 5:
        for(const e of foes)if(!e.def.boss&&!e.def.elite&&near(e,2.6)){
          if(p.race===4)e.stag=max(e.stag,1.4)
          else {e.kx=(p.x-e.x)*7;e.kz=(p.z-e.z)*7}
        }
        event(p,2.6);break
      case 6:barrier(p,12);event(p,1);break
      case 7:for(const q of this.alive())if(near(q,3.5))q.haste=max(q.haste,3)
        event(p,3.5);break
    }
  }
  movePlayer(p, dx, dz) {
    const n = max(1, Math.ceil(hypot(dx, dz) / 0.12))
    for (let i = 0; i < n; i++) { p.x += dx / n; p.z += dz / n; resolve(p, PLAYER_R) }
  }
  // 出手時的輔助瞄準：在 range 內、與面向夾角小於 cone 的最近敵人，且不能隔著障礙
  aimTarget(p, range, cone) {
    let best = null, bd = 1e9
    for (const e of this.enemies) {
      if (e.hp<=0 || e.fuse>0 || e.state === 'spawn') continue
      const d = hypot(e.x - p.x, e.z - p.z)
      if (d > range + e.def.r || d >= bd) continue
      if (abs(wrap(atan2(e.x - p.x, e.z - p.z) - p.yaw)) > cone) continue
      if (segmentBlocked(p.x, p.z, e.x, e.z)) continue
      best = e; bd = d
    }
    return best
  }
  // Secondary hits share cover and damage rules but cannot recursively advance a combo.
  pulse(p, r, dmg, x = p.x, z = p.z, kb = 2, quiet = true) {
    if (p.state === 'down') return
    for (const e of this.enemies) {
      if (hypot(e.x - x, e.z - z) <= r + e.def.r && !this.shielded(x, z, e))
        this.hurtEnemy(e, dmg, p, { quiet, kb, fromX: x, fromZ: z })
    }
    this.emit({ k: 'pulse', id: p.id, x: r3(x), z: r3(z), r })
  }
  fireField(owner, x, z, r, dur, burn = 4, vortex = 0) {
    this.zones.push({ id: this.nextId++, kind: 'fire', x, z, r, t: 0, dur, next: JOB[10].every, owner, burn, vortex })
  }
  // A volley reports a single combo result after its last projectile disappears.
  volley(p, kind, count, spec) {
    const split=road.has(p,'mirror')&&[2,8].includes(p.job)
    if(split){
      count*=3
      spec={...spec,dmg:spec.dmg*.45,next:(spec.next??0)*.45}
    }
    const volley = { remaining: count, any: false }
    const speed = JOB[kind === 'bolt' ? 2 : 8].boltSpeed
    for (let i = 0; i < count; i++) {
      const offset = i - (count - 1) / 2, a = p.yaw + offset * (split ? .11 : .28)
      const dx = sin(a), dz = cos(a), d = kind === 'bolt' ? 0.75 : 0.7
      const x = p.x + dx * d, z = p.z + dz * d
      const blocked = !!segmentBlocked(p.x, p.z, x, z)
      this.shots.push({ ...spec, id: this.nextId++, kind, x, z, blocked,
        vx: dx * speed, vz: dz * speed, owner: p.id, homing: offset ? 0 : spec.homing,
        hit: new Set(), any: false, volley })
    }
  }
  finishShot(s, owner) {
    if (!owner || s.auxiliary) return
    if (!s.volley) return this.comboResult(owner, !!s.any)
    s.volley.any ||= s.any
    if (--s.volley.remaining === 0) this.comboResult(owner, s.volley.any)
  }
  // 依職業在動畫的接觸時間結算。n0、n1 為這一格前後的正規化時間。
  strike(p, J, n0, n1) {
    const fx = sin(p.yaw), fz = cos(p.yaw), bonus = p.tracking ? 1.5 + 0.35 * p.up.race : 1, tech = p.up.tech
    const path = active(p), deep = refined(p.build,path)
    const crossed = n0 < J.contact && n1 >= J.contact
    if(crossed)relic.attack(this,p,barrier,segmentBlocked,J)
    if(crossed&&![2,8].includes(p.job)&&road.has(p,'mirror')&&++p.relicHits%3===0)this.pulse(p,2.7,38)
    if(crossed && path!=null){
      p.lastPath=path
      this.emit({k:'style',job:p.job,path,deep,x:r3(p.x),z:r3(p.z),yaw:r3(p.yaw)})
    }
    if (p.job === 0) {
      // 劍士：刀刃在 0.40 至 0.56 間由左向右掃過，逐格比對方位角；每刀對同一敵人只結算一次
      if (n1 <= J.from || n0 >= J.to) return
      if (path === 0 && crossed) this.emit({ k: 'pulse', x: r3(p.x), z: r3(p.z), r: J.reach + .25 * tech + (deep ? .65 : 0) })
      const a0 = swordAz(max(n0, J.from)), a1 = swordAz(min(n1, J.to))
      for (const e of this.enemies) {
        if (p.hitSet.has(e.id) || e.state === 'spawn') continue
        const dx = e.x - p.x, dz = e.z - p.z, d = hypot(dx, dz)
        if (d > J.reach + 0.25 * tech + e.def.r + (deep && path === 0 ? .65 : deep && path === 1 ? 1 : 0)) continue
        const pad = Math.asin(min(1, e.def.r / max(d, e.def.r)))
        const b = wrap(atan2(dx, dz) - p.yaw)
        if (path === 0 ? !crossed : (b < a0 - pad || b > a1 + pad)) continue
        if (path === 1 && abs(b) > PI * 55 / 180 + pad) continue
        if (this.coverBetween(p, e)) { p.hitSet.add(e.id); continue }
        p.hitSet.add(e.id)
        this.hurtEnemy(e, J.dmg * bonus * (path === 0 ? .9 : 1), p, { pathBoost:path===1, kb: 3.5, stag: 0.22 })
      }
    } else if (p.job === 1 && crossed) {
      // 重錘衛：錘頭落在身前，落點周圍一圈
      const cx = p.x + fx * J.ahead, cz = p.z + fz * J.ahead
      const rad = J.radius + 0.25 * tech + (path === 1 ? -.18 : path === 0 && deep ? .8 : 0)
      if (path === 2 && !segmentBlocked(p.x,p.z,cx,cz)) this.fireField(p.id,cx,cz,rad+(deep?.5:0),deep?3:1.5)
      this.emit({ k: 'slam', x: r3(cx), z: r3(cz), r: rad })
      for (const e of this.enemies) {
        if (e.state === 'spawn' || hypot(e.x - cx, e.z - cz) > rad + e.def.r) continue
        if (this.coverBetween(p, e)) continue
        const damage = path === 1 ? J.dmg * bonus + (deep && hypot(e.x-cx,e.z-cz)<=.65 ? 26 : 0) : J.dmg * bonus
        this.hurtEnemy(e, damage, p, { pathBoost:path===1, kb: path === 0 ? (deep ? -12 : -7) : 6, stag: 0.5, fromX: cx, fromZ: cz })
      }
    } else if (p.job === 2 && crossed) {
      // 星術師：此刻星彈離杖，之後由投射物自己判定
      const t = p.tracking ? this.enemies.find((e) => e.id === p.aimId && e.hp > 0) : null
      this.volley(p, 'bolt', path === 0 ? (deep ? 5 : 3) : 1, {
        life: J.range / J.boltSpeed, dmg: J.dmg * bonus * (path === 0 ? .52 : path === 2 ? .85 : 1),
        homing: t?.id || 0, path, deep,
      })
      p.resolved = true // 是否命中交給星彈回報
      this.emit({ k: 'cast', id: p.id })
    } else if (p.job === 3) {
      // 槍騎士：接觸前向前踏步，接觸時沿直線貫穿；槍尖被障礙擋住就到此為止
      const s0 = smooth((n0 - 0.3) / (J.contact - 0.3)), s1 = smooth((n1 - 0.3) / (J.contact - 0.3))
      if (s1 > s0 && path !== 2) this.movePlayer(p, fx * (s1 - s0) * J.lunge, fz * (s1 - s0) * J.lunge)
      if (!crossed) return
      if (path === 2 && deep) this.pulse(p, 1.5, 12)
      let len = J.length + 0.5 * tech + (path === 0 ? 1.5 : path === 1 ? -.65 : 0)
      const width = path === 0 ? J.width / 2 : path === 1 ? J.width + .85 : J.width
      for (let s = 0.2; s <= len; s += 0.1) if (pointBlocked(p.x + fx * s, p.z + fz * s, 0)) { len = s; this.emit({ k: 'block', x: r3(p.x + fx * s), z: r3(p.z + fz * s) }); break }
      for (const e of this.enemies) {
        if (e.state === 'spawn') continue
        const dx = e.x - p.x, dz = e.z - p.z
        const along = dx * fx + dz * fz, side = abs(dx * fz - dz * fx)
        if (along < -e.def.r || along > len + e.def.r || side > width + e.def.r || this.coverBetween(p,e)) continue
        const extra = path === 0 && deep && along > 2 ? 22 : path === 2 && hypot(dx,dz) <= 1.5 ? 18 : 0
        this.hurtEnemy(e, J.dmg * bonus + extra, p, { kb: 4, stag: path === 1 && deep ? .65 : .2 })
      }
    } else if (p.job === 4) {
      // 雙刃客：兩刀各結算一次。p.hitSet 記第一刀砍中的敵人，第二刀再中同一個就加傷
      for (const cut of [0, 1]) {
        const at = cut ? J.second : J.contact
        if (!(n0 < at && n1 >= at)) continue
        if (path === 2 && cut) {
          this.volley(p, 'arrow', deep ? 3 : 1, { life: .4, dmg: 16 * bonus + 3*tech, next: 12, left: 2, homing: 0, auxiliary: true })
          continue
        }
        const circle = path === 1 && (cut || deep)
        const reach = J.reach + (path === 1 && deep ? .45 : 0)
        if (circle) this.emit({ k:'pulse', x:r3(p.x), z:r3(p.z), r:reach })
        for (const e of this.enemies) {
          if (e.state === 'spawn') continue
          const dx = e.x - p.x, dz = e.z - p.z, d = hypot(dx, dz)
          if (d > reach + e.def.r) continue
          const pad = Math.asin(min(1, e.def.r / max(d, e.def.r)))
          if (!circle && abs(wrap(atan2(dx, dz) - p.yaw)) > J.arc / 2 + pad) continue
          if (this.coverBetween(p, e)) continue
          const both = cut && p.hitSet.has(e.id) && path !== 1
          const extra = both ? J.both + 2 * tech + (path === 0 ? 14 : 0) : 0
          if (!this.hurtEnemy(e, J.dmg * bonus + extra + (path === 1 ? tech*2 : 0), p, { kb: 2, stag: 0.18 })) continue
          if (!cut) p.hitSet.add(e.id)
          if (both && path === 0 && deep) barrier(p,3)
        }
      }
    } else if (p.job === 5 && crossed) {
      // 鳴鈴師：以自己為圓心的聲波，隔著障礙傳不過去；每第三次敲中敵人，圈內旅人（含自己）獲得護盾
      const r = J.radius + (path === 2 ? .8 : 0)
      let any = false
      for (const e of this.enemies) {
        const d = hypot(e.x-p.x,e.z-p.z)
        if (e.state === 'spawn' || d > r + e.def.r || this.coverBetween(p, e)) continue
        const dmg = J.dmg * bonus * (path === 0 ? .9 : 1) + (path === 2 && deep && d <= 1.5 ? 20 : 0)
        any = this.hurtEnemy(e, dmg, p, { kb: path === 2 ? -7 : 2.5, stag: .25 }) || any
      }
      // Separate counters prevent alternating two- and three-beat moves from starving one another.
      if(any)p.chime=path==null?p.chime+1:++p.bells[path]
      const toll = any && p.chime % chimePeriod(p) === 0
      const protect = toll && path !== 1
      if (toll && !protect) this.pulse(p,r,38+8*tech)
      if (protect) for (const q of this.alive()) if (hypot(q.x - p.x, q.z - p.z) <= r) {
        barrier(q,J.protect + tech + (deep && path === 0 ? 5 : 0))
        this.emit({ k: 'buff', id: q.id, what: 'shield', x: r3(q.x), z: r3(q.z) })
      }
      this.emit({ k: 'chime', id: p.id, x: r3(p.x), z: r3(p.z), r, protect })
    } else if (p.job === 6 && crossed) {
      // 拳鬥士：只打身前最近的一個。一般敵人被推開，推不滿（撞到障礙或邊界）再受撞牆傷害；菁英與首領推不動，改加一半
      let best = null, ba = 1e9
      for (const e of this.enemies) {
        if (e.state === 'spawn') continue
        const dx = e.x - p.x, dz = e.z - p.z, along = dx * fx + dz * fz
        if (along < 0 || along > J.length + e.def.r || abs(dx * fz - dz * fx) > J.width / 2 + e.def.r || along >= ba) continue
        if (this.coverBetween(p, e)) continue
        best = e; ba = along
      }
      if (path === 2) this.zones.push({id:this.nextId++, kind:'gust',owner:p.id,x:p.x,z:p.z,yaw:p.yaw,
        arc:PI/3,r:.5,maxR:deep?5:3,t:0,dur:.26,dmg:deep?22:13,kb:0,hit:new Set(),auxiliary:true})
      if (best && path === 1) {
        if (this.hurtEnemy(best, J.dmg * bonus + 19 + 4*tech, p, {stag:.4}) && deep) p.haste = 1.5
      } else if (best) {
        const push = path === 0 ? J.push * 2 : J.push
        const wall = J.wall + 3 * tech + (path === 0 ? 25 : 0)
        if (best.def.boss || best.def.elite || best.def.still) this.hurtEnemy(best, J.dmg * bonus + wall / 2, p, {})
        else {
          this.hurtEnemy(best, J.dmg * bonus, p, { stag: 0.4 })
          if (best.hp > 0) {
            const x0 = best.x, z0 = best.z
            this.moveEnemy(best, fx * push, fz * push)
            if ((best.x - x0) * fx + (best.z - z0) * fz < push * 0.8) {
              this.hurtEnemy(best, wall, p, {})
              if (deep && path === 0) this.pulse(p,1.6,24,best.x,best.z)
              this.emit({ k: 'bonk', wall: true, x: r3(best.x), z: r3(best.z) })
            }
          }
        }
      }
      this.emit({ k: 'punch', id: p.id, x: r3(p.x + fx * 0.9), z: r3(p.z + fz * 0.9), hit: !!best })
    } else if (p.job === 7 && crossed) {
      // 御風使：風刃自此刻向外擴散，之後由風刃自己判定
      const arc = path === 0 ? TAU : path === 1 ? 56*PI/180 : path === 2 && deep ? 130*PI/180 : J.arc
      const first = this.zones.length
      for (const yaw of path === 2 ? [p.yaw, p.yaw+PI] : [p.yaw]) this.zones.push({
        id: this.nextId++, kind: 'gust', x: p.x, z: p.z, yaw, arc, r: .5,
        maxR: J.range + .4 * tech + (path === 0 ? -1.3 : path === 1 ? 2 : 0),
        kb: deep && path === 0 ? -7 : deep && path === 1 ? 10 : 5,
        t: 0, dur: J.grow, owner: p.id, pathBoost:path===1, dmg: J.dmg * bonus * (path === 2 ? .9 : 1),
        hit: new Set(), any: false, auxiliary: yaw !== p.yaw,
      })
      if(path===2)this.zones[first].partner=this.zones[first+1]
      p.resolved = true
      this.emit({ k: 'gust', id: p.id, x: r3(p.x), z: r3(p.z) })
    } else if (p.job === 8 && crossed) {
      // 機弩手：此刻出箭，之後由箭矢自己判定
      const t = p.tracking ? this.enemies.find((e) => e.id === p.aimId && e.hp > 0) : null
      this.volley(p,'arrow',path === 1 ? (deep ? 5 : 3) : 1,{
        life: (J.range + (path === 0 && deep ? 3 : 0)) / J.boltSpeed,
        dmg: J.dmg * bonus * (path === 1 ? .6 : 1) + ([3,2,4][path] || 0)*tech, next: J.second + 3 * tech,
        left: path === 0 ? Infinity : path == null ? 2 : 1, homing: t?.id || 0, path, deep,
      })
      p.resolved = true
      this.emit({ k: 'loose', id: p.id })
    } else if (p.job === 9 && crossed) {
      // 盾衛：向前盾擊；這次出手擋下過攻擊就加重
      const dealtBefore = p.dealt
      if (path === 2) {
        this.pulse(p, J.reach + (deep ? .65 : 0), J.dmg * bonus + 4*tech, p.x, p.z, deep ? 10 : 5, false)
      } else {
        const extra = p.guarded ? J.extra + 3 * tech : 0
        for (const e of this.enemies) {
          if (e.state === 'spawn') continue
          const dx = e.x - p.x, dz = e.z - p.z, along = dx * fx + dz * fz
          if (along < -e.def.r || along > J.reach + e.def.r || abs(dx * fz - dz * fx) > J.width / 2 + e.def.r) continue
          if (this.coverBetween(p, e)) continue
          this.hurtEnemy(e, J.dmg * bonus + extra, p, { kb: 5, stag: 0.4 })
        }
        this.emit({ k: 'bash', id: p.id, x: r3(p.x + fx), z: r3(p.z + fz), big: !!extra })
      }
      if (p.dealt > dealtBefore) this.aegis(p, J.aegis) // 盾擊打中敵人：自己與身旁旅人上盾
    } else if (p.job === 10 && crossed) {
      // 煉金師：放手當下鎖定落點。瞄準的敵人仍在射程內且看得到就落在牠腳下，否則落在身前（被障礙擋住就落在障礙前）
      const t = this.enemies.find((e) => e.id === p.aimId && e.hp > 0)
      let tx, tz
      if (t && hypot(t.x - p.x, t.z - p.z) <= J.range + t.def.r && !segmentBlocked(p.x, p.z, t.x, t.z)) { tx = t.x; tz = t.z }
      else {
        let d = 0.4
        while (d < J.toss && !pointBlocked(p.x + fx * (d + 0.1), p.z + fz * (d + 0.1), 0.15) && inArea(p.x + fx * (d + 0.1), p.z + fz * (d + 0.1), 0.2)) d += 0.1
        tx = p.x + fx * d; tz = p.z + fz * d
      }
      const x0 = p.x + fx * 0.4, z0 = p.z + fz * 0.4, dur = (J.land - J.contact) * J.scale
      this.shots.push({ id: this.nextId++, kind: 'flask', x: x0, z: z0, x0, z0, tx, tz, vx: (tx - x0) / dur, vz: (tz - z0) / dur, t: 0, dur, life: 1, owner: p.id, path, deep, dmg: J.dmg * bonus })
      p.resolved = true
      this.emit({ k: 'toss', id: p.id })
    } else if (p.job === 11 && crossed) {
      // 輪刃使：此刻放手，飛到身前 reach 處折返，回到主人手上
      const x0 = p.x + fx * 0.5, z0 = p.z + fz * 0.5
      this.shots.push({
        id: this.nextId++, kind: 'glaive', x: x0, z: z0, x0, z0, dx: fx, dz: fz, vx: fx, vz: fz, reach: J.reach - 0.5 + (path === 0 ? 2 : path === 2 ? -1 : 0), path, deep,
        t: 0, out: (J.out - J.contact) * J.scale, back: (J.back - J.out) * J.scale, ret: false, life: 1,
        owner: p.id, dmg: J.dmg * bonus, hitOut: new Set(), hitBack: new Set(), any: false,
      })
      p.resolved = true
      this.emit({ k: 'fling', id: p.id })
    }
    if (crossed && [1, 3, 5, 6, 9].includes(p.job)) this.endSwing(p)
  }
  // 近戰不可隔柱傷人：玩家到敵人邊緣之間若有障礙就擋下
  coverBetween(p, e) {
    const d = hypot(e.x - p.x, e.z - p.z) || 1e-6, k = max(0, d - e.def.r) / d
    const o = segmentBlocked(p.x, p.z, p.x + (e.x - p.x) * k, p.z + (e.z - p.z) * k)
    if (o) this.emit({ k: 'block', x: r3(o.x), z: r3(o.z) })
    return !!o
  }
  // 一次出手結算完畢：人族連擊計數
  endSwing(p) {
    if (p.resolved) return
    p.resolved = true
    this.comboResult(p, p.landed)
  }
  comboResult(p, landed) {
    legacy.onCombo(this, p, landed)
    if (!landed) { p.combo = 0; return }
    p.combo++
    if (p.build.gifts.includes('haste') && p.combo % 2 === 0) p.haste = 2
    if (p.build.gifts.includes('evade')) p.ultReady = (p.ultReady || 0) - .25
    if (p.build.mastery === 'rhythm' && p.combo % 3 === 0) this.pulse(p,2.5,26)
    if (p.race === 0 && p.combo % 3 === 0 && p.state !== 'down') { // 人族：連續第三次命中獲得護盾
      barrier(p,6 + 4 * p.up.race)
      this.emit({ k: 'buff', id: p.id, what: 'shield', x: r3(p.x), z: r3(p.z) })
    }
  }
  // quiet：由投射物或持續區域造成，不動這次出手的命中紀錄（它們自己回報連擊結果）
  hurtEnemy(e, dmg, p, { kb = 0, stag = 0, fromX, fromZ, quiet = false, artifact = false, pathBoost = false } = {}) {
    if (e.hp <= 0 || e.state === 'spawn' || e.invuln) return false
    if(e.def.prop)return dmg>0 && hitProp(this,e,p)
    if (e.def.cores && this.coresLit()) { // 千鏡巫王：還有晶核亮著就打不動
      if (!quiet) this.emit({ k: 'block', x: r3(e.x), z: r3(e.z), core: true })
      return false
    }
    if (e.state === 'dazed' || e.state === 'broken') dmg *= 1.5
    let crit = false
    if (p) { // 強化：利刃、會心
      if(e.markUntil>this.time)dmg*=1.25
      if(!artifact&&p.valor>this.time){dmg*=1.45;p.valor=0}
      if(p.rally>this.time)dmg*=1.3 // 人族大招：全隊增傷
      let carried = legacy.outgoing(this,p,e) * (pathBoost ? 1.3 : 1)
      if (p.build.gifts.includes('hunt') && e.hp < .3 * e.maxHp) carried *= 1.3
      if (p.build.gifts.includes('rush') && e.hp === e.maxHp) carried *= 1.3
      if (p.build.gifts.includes('gamble')) carried *= 1.3
      dmg *= road.outgoing(this,p,e,carried) * (1+.05*(p.power||0)) * (1 + 0.15 * p.up.atk) * (1 + 0.05 * p.perks.edge) // 磨刀石
      if (p.up.crit && this.rand() < 0.12 * p.up.crit) { dmg *= 1.8; crit = true }
    }
    dmg = round(dmg)
    if (p && !artifact && dmg>0 && road.has(p,'nova') && p.charge.nova<160) {
      p.charge.nova=min(160,p.charge.nova+min(dmg,e.hp))
      if(p.charge.nova>=160)this.emit({k:'wild',x:p.x,z:p.z,text:'蓄爐已滿・閃身引爆',cue:'pickup'})
    }
    if (p && dmg > 0) this.fought = true // 這一場有交戰（無敵、晶核護體等沒打進去的不算）
    if (p) { p.dealt += dmg; if (!quiet) p.landed = true; e.dmgBy[p.id] = (e.dmgBy[p.id] || 0) + min(dmg, e.hp) }
    if (p && p.race === 5 && p.calm >= 5 && p.tideCd <= 0 && p.state !== 'down') this.tide(p)
    if (p && p.race === 7 && !p.bloomUsed) this.bloom(p, e)
    e.hp -= dmg; e.flash = 0.25
    story.half(this, e)
    // 菁英半血破甲一次。只撤掉自己的預兆，已射出的箭與其他敵人的攻擊仍有效。
    if (e.def.elite && !e.def.shade && !e.broken && e.hp > 0 && e.hp <= e.maxHp / 2) {
      e.broken = true
      e.seq = e.step = null
      this.setState(e, 'broken')
      this.hazards = this.hazards.filter(h => h.owner !== e.id && h.caster !== e.id)
      this.emit({ k:'breakArmor', id:e.id, x:r3(e.x), z:r3(e.z) })
    }
    const ox = fromX ?? (p ? p.x : e.x), oz = fromZ ?? (p ? p.z : e.z)
    const d = hypot(e.x - ox, e.z - oz) || 1
    if (!e.def.boss && !e.def.elite && !e.def.still) {
      e.kx += ((e.x - ox) / d) * kb; e.kz += ((e.z - oz) / d) * kb
      // 一般敵人受擊會中斷蓄勢；突進中與暈眩中不變
      if (stag && e.state !== 'charge' && e.state !== 'dazed' && e.state !== 'thrust') {
        e.stag = max(e.stag, stag)
        if (e.state !== 'chase') { e.state = 'chase'; e.t = 0; this.hazards = this.hazards.filter((h) => h.owner !== e.id) } // 蓄勢被打斷，預兆一併消失
      }
    }
    this.emit({ k: 'hit', who: 'e', job: p?.job, id: e.id, x: r3(e.x), z: r3(e.z), dmg, big: dmg >= 40 || crit, crit })
    if (e.hp <= 0) {
      // 煉金師調藥：親手擊倒的敵人有機率掉補血品
      if (p && p.job === 10 && droppable(e) && this.fieldRand() < JOB[10].potion) this.drops.push({ id: this.nextId++, type: 'heart', x: e.x, z: e.z })
      if (p) { legacy.onKill(this, p, e); p.kills++; if(road.has(p,'ember')&&p.state!=='down')barrier(p,9); if (p.up.leech && p.state !== 'down') barrier(p,3 * p.up.leech) }
      // 經驗各自計算：依每位旅人對牠造成的傷害比例分配
      const total = Object.values(e.dmgBy).reduce((a, b) => a + b, 0)
      if (total > 0) for (const [pid, d] of Object.entries(e.dmgBy)) {
        const q = this.players.get(pid)
        if (q) this.gainXp(q, e.def.xp * (1 + 0.3 * this.tier) * (1 + 0.1 * q.perks.lore) * (d / total)) // 旅人手札
      }
      this.hazards = this.hazards.filter((h) => h.owner !== e.id)
      this.emit({ k: 'die', id: e.id, type: e.type, x: r3(e.x), z: r3(e.z) })
      // 首領倒下：牠的晶核與分身一起消失
      if (e.def.boss) for (const m of this.enemies) if (m.hp > 0 && (m.type==='core' || m.def.shade)) { m.hp = 0; this.emit({ k: 'die', id: m.id, type: m.type, x: r3(m.x), z: r3(m.z) }) }
    }
    if(!artifact) legacy.onHit(this, p, e, quiet) // 放在最後：傳承技能追加的傷害不會和這一下的擊倒結算交疊
    return true
  }
  // 潮鰓族：一陣子沒受傷後的下一次命中，為自己與 3 公尺內體力比例最低的另一位旅人獲得護盾。
  tide(p) {
    const amt = 4 + p.up.race
    const mate = this.alive().filter((q) => q !== p && hypot(q.x - p.x, q.z - p.z) <= 3).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]
    p.tideCd = 8
    for (const q of mate ? [p, mate] : [p]) {
      barrier(q,amt)
      this.emit({ k: 'buff', id: q.id, what: 'tide', x: r3(q.x), z: r3(q.z) })
    }
  }
  // 花鹿族：每小關首次命中，在敵人腳下留一朵花；落點在障礙裡就移到最近可走處
  bloom(p, e) {
    p.bloomUsed = true
    let x = e.x, z = e.z
    if (pointBlocked(x, z, PLAYER_R) || !inArea(x, z, PLAYER_R)) {
      const nav = getNav(PLAYER_R), c = nav.nearestFree(x, z)
      if (c) { x = GX0 + (c[0] + 0.5) * CELL; z = GZ0 + (c[1] + 0.5) * CELL }
    }
    this.zones.push({ id: this.nextId++, kind: 'bloom', x, z, r: 0.75, t: 0, dur: 6, owner: p.id, amt: 10 + 3 * p.up.race })
    this.emit({ k: 'bloom', id: p.id, x: r3(x), z: r3(z) })
  }
  // 回傳 'hit'、'dodged'（無敵幀閃過，算完美閃避）或 'none'。ground：從地面來的攻擊（落葉、水環、掀浪），盾擋不住
  hurtPlayer(p, dmg, fromX, fromZ, ground = false, enemy = true) {
    if (p.state === 'down') return 'none'
    if (p.state === 'dodge' && p.dodgeT >= DODGE.iFrom && p.dodgeT <= DODGE.iTo) {
      if (!p.perfect) {
        p.perfect = true
        if (p.build.mastery === 'riposte') this.pulse(p,3,42)
        relic.perfect(this,p)
        legacy.onPerfect(this, p, fromX, fromZ)
        if (p.build.gifts.includes('mend')) barrier(p,round(.1*p.maxHp))
        if (p.race === 1) p.homing = true // 森精靈：下一擊追蹤目標
        if (p.race === 4) p.ultReady = (p.ultReady || 0) - (1 + 0.25 * p.up.race) // 雪兔族：大招冷卻縮短，每次閃身只算一次
        if(road.has(p,'clock'))this.slowUntil=this.time+1.5
        this.emit({ k: 'perfect', id: p.id, x: r3(p.x), z: r3(p.z) })
      }
      return 'dodged'
    }
    if (p.inv > 0) return 'none'
    if (this.opts.invincible) return 'none'
    if (p.state === 'chant') { // 詠唱中被打中就中斷，隔一會才能再詠唱
      p.state = 'idle'; p.chant = 0; p.ultBroken = true; p.ultReady = max(p.ultReady || 0, this.time + CHANT_BREAK)
      this.emit({ k: 'chant', id: p.id, what: 'break', x: r3(p.x), z: r3(p.z) })
    }
    const kept = legacy.incoming(this, p, fromX, fromZ, ground) // 傳承技能的減傷、架勢與代價
    if (!kept) { p.inv = max(p.inv, 0.4); return 'none' }
    dmg *= kept
    if(enemy)dmg*=this.partyFactor
    dmg*=road.incoming(p,this.route)
    dmg *= (1 + 0.25 * this.tier) * diffScale(this.difficulty).dmg // 後面的境、較高的難度，敵人打得更痛
    if (p.build.gifts.includes('gamble')) dmg *= 1.15
    // 盾衛：舉盾期間正面來的攻擊減半，不被打斷也不被擊退；這次出手的盾擊加重
    let guard = false, aegisNow = false
    if (p.job === 9 && p.state === 'attack' && !ground) {
      const G = JOB[9], n = p.atkT / G.scale
      const path=active(p), deep=refined(p.build,path)
      guard = n >= G.guardFrom && n <= G.guardTo && (path===1 || abs(wrap(atan2(fromX - p.x, fromZ - p.z) - p.yaw)) <= G.guardArc / 2)
      if (guard) {
        dmg *= path===0 && deep ? .2 : .5
        if (path===0) this.pulse(p,2.2,22)
        if (path===1 && deep) barrier(p,8)
        aegisNow = !p.guarded // 擋下攻擊：這一下結算完再上盾（每次出手一次）
        p.guarded = true
        legacy.onGuard(this, p)
        this.emit({ k: 'buff', id: p.id, what: 'guard', x: r3(p.x), z: r3(p.z) })
      }
    }
    const heavy = dmg >= HEAVY
    if (p.race === 3 && heavy && !p.dragonUsed) { // 龍裔：首次重擊減半並獲得護盾
      p.dragonUsed = true; dmg *= 0.5; p.shield = 30 + 15 * p.up.race; p.shieldT = 10
      this.emit({ k: 'buff', id: p.id, what: 'shield', x: r3(p.x), z: r3(p.z) })
    } else if (p.shield > 0) { const a = min(p.shield, dmg); p.shield -= a; dmg -= a }
    dmg = round(dmg)
    p.hp -= dmg; p.inv = 0.7; p.combo = 0
    if (dmg > 0) p.calm = 0
    if(dmg>0&&road.has(p,'bell'))this.pulse(p,2.4,44)
    if (dmg > 0 && p.build.gifts.includes('thorn')) this.pulse(p,2,14)
    const d = hypot(p.x - fromX, p.z - fromZ) || 1, kb = guard ? 0 : heavy ? 7 : 4
    p.kx = ((p.x - fromX) / d) * kb; p.kz = ((p.z - fromZ) / d) * kb
    this.emit({ k: 'hit', who: 'p', id: p.id, x: r3(p.x), z: r3(p.z), dmg, big: heavy })
    if (p.hp <= 0 && p.perks.ward && !p.wardUsed) { // 還魂符：每趟旅途一次
      p.wardUsed = true; p.hp = 1; p.inv = 1.5
      this.emit({ k: 'buff', id: p.id, what: 'ward', x: r3(p.x), z: r3(p.z) })
    }
    if (p.race === 6 && !p.berryUsed && p.hp > 0 && p.hp <= p.maxHp * 0.35) { // 山狸族：每小關首次見底且還站著，獲得護盾
      p.berryUsed = true; barrier(p,round(p.maxHp * (0.12 + 0.03 * p.up.race)))
      this.emit({ k: 'buff', id: p.id, what: 'berry', x: r3(p.x), z: r3(p.z) })
    }
    if (p.hp <= 0) {
      p.hp = 0; p.state = 'down'; p.atkT = -1; p.dodgeT = -1; p.revive = 0; p.kx = p.kz = 0
      this.emit({ k: 'down', id: p.id, x: r3(p.x), z: r3(p.z) })
    } else if (dmg > 0 && !guard) { p.state = 'hurt'; p.hurtT = heavy ? 0.4 : 0.25; p.atkT = -1; p.dodgeT = -1 }
    if (aegisNow && p.state !== 'down') this.aegis(p, JOB[9].aegisGuard) // 盾衛擋下攻擊：自己與身旁旅人上盾
    legacy.onHurt(this, p, dmg, fromX, fromZ)
    return 'hit'
  }

  // ----- 敵人 -----
  pickTarget(e) {
    let best = null, bd = 1e9
    for (const p of this.players.values()) {
      if (p.state === 'down') continue
      const d = hypot(p.x - e.x, p.z - e.z) - (p.id === e.target ? 1 : 0) // 黏著原目標
      if (d < bd) { bd = d; best = p }
    }
    e.target = best ? best.id : null
    return best
  }
  moveEnemy(e, dx, dz) {
    const n = max(1, Math.ceil(hypot(dx, dz) / 0.15))
    let hit = 0
    for (let i = 0; i < n; i++) { e.x += dx / n; e.z += dz / n; hit = max(hit, resolve(e, e.def.r)) }
    return hit
  }
  // 朝目標移動：直線暢通就直走，否則走 A* 路徑上最遠的可見節點
  seek(e, tx, tz, speed, dt) {
    const nav = getNav(e.def.r)
    if (e.ghost) {
      // 被擊退或突進後卡進比身體窄的夾縫：角靈是飄浮的靈體，直接滑回最近的空地
      const gd = hypot(e.ghost[0] - e.x, e.ghost[1] - e.z), gs = min(speed * dt, gd)
      if (gd < 0.05) e.ghost = null
      else { e.x += ((e.ghost[0] - e.x) / gd) * gs; e.z += ((e.ghost[1] - e.z) / gd) * gs }
      return
    }
    const sx = e.x, sz = e.z
    let gx = tx, gz = tz
    e.repath -= dt
    if (nav.clear(e.x, e.z, tx, tz)) e.path = null
    else {
      if (!e.path || e.repath <= 0) { e.path = nav.find(e.x, e.z, tx, tz); e.repath = 0.35 + this.rand() * 0.15 }
      if (e.path && e.path.length) {
        let i = e.path.length - 1
        for (; i > 0; i--) if (nav.clear(e.x, e.z, e.path[i][0], e.path[i][1])) break
        if (i > 0) e.path.splice(0, i)
        if (e.path.length > 1 && hypot(e.path[0][0] - e.x, e.path[0][1] - e.z) < 0.2) e.path.shift()
        gx = e.path[0][0]; gz = e.path[0][1]
      } else {
        // 目標躲在這個體型走不進去的角落（例如燈座與岩石間的窄縫）：靈體直接飄過去，免得雙方隔著障礙僵持
        const d = hypot(tx - e.x, tz - e.z), s = min(speed * 0.6 * dt, d)
        if (d > 0.02) { e.yaw += clamp(wrap(atan2(tx - e.x, tz - e.z) - e.yaw), -8 * dt, 8 * dt); e.x += ((tx - e.x) / d) * s; e.z += ((tz - e.z) / d) * s; e.drift = this.time }
        return
      }
    }
    const d = hypot(gx - e.x, gz - e.z)
    if (d < 0.02) return
    e.yaw += clamp(wrap(atan2(gx - e.x, gz - e.z) - e.yaw), -8 * dt, 8 * dt)
    const s = min(speed * dt, d)
    this.moveEnemy(e, ((gx - e.x) / d) * s, ((gz - e.z) / d) * s)
    // 每半秒檢查一次淨位移（夾縫裡會被來回推擠，單看一格會誤判成有在動）
    if (!e.probe || this.time - e.probe.t > 0.75) e.probe = { x: sx, z: sz, t: this.time }
    else if (this.time - e.probe.t >= 0.5) {
      if (hypot(e.x - e.probe.x, e.z - e.probe.z) < speed * 0.1) {
        const c = nav.nearestFree(e.x, e.z)
        if (c) e.ghost = [GX0 + (c[0] + 0.5) * CELL, GZ0 + (c[1] + 0.5) * CELL]
        e.path = null
      }
      e.probe = null
    }
  }
  face(e, p, rate, dt) { e.yaw += clamp(wrap(atan2(p.x - e.x, p.z - e.z) - e.yaw), -rate * dt, rate * dt) }
  setState(e, s) { e.state = s; e.t = 0 }
  touch(e, p, pad = 0.08) { return hypot(p.x - e.x, p.z - e.z) < e.def.r + PLAYER_R + pad }
  updateEnemy(e, dt) {
    const def = e.def
    e.t += dt; e.cd -= dt; e.flash = max(0, e.flash - dt)
    if (e.kx || e.kz) {
      this.moveEnemy(e, e.kx * dt, e.kz * dt)
      const f = Math.exp(-8 * dt); e.kx *= f; e.kz *= f
      if (hypot(e.kx, e.kz) < 0.05) e.kx = e.kz = 0
    }
    if (e.state === 'spawn') { if (e.t >= 0.9) this.setState(e, 'chase'); return }
    if (e.state === 'broken') {
      if (e.t >= 1.6) { this.setState(e, 'chase'); e.cd = 0.4 }
      return
    }
    if (def.still) return // 晶核：不動也不攻擊
    if (def.shade && (e.life -= dt) <= 0) { e.hp = 0; this.emit({ k: 'die', id: e.id, type: e.type, x: r3(e.x), z: r3(e.z) }); return } // 分身時間到就散去
    if (e.stag > 0) { e.stag -= dt; return }
    const tgt = this.pickTarget(e)
    if (!tgt) return
    const d = hypot(tgt.x - e.x, tgt.z - e.z)
    if (def.elite || def.boss) return this.updateBig(e, tgt, d, dt)

    switch (e.state) {
      case 'chase': {
        if (e.type === 'ninja') {
          // 竹影忍：在中距離橫向遊走，有視線就拉出落葉線再沿線突刺
          const sight = !segmentBlocked(e.x, e.z, tgt.x, tgt.z, 0.2)
          if (sight && e.cd <= 0 && d > 1.4 && d < 6.5) {
            this.setState(e, 'mark'); this.face(e, tgt, 99, 1)
            this.hazards.push({ id: this.nextId++, kind: 'line', owner: e.id, x: e.x, z: e.z, yaw: e.yaw, len: 7, w: 0.75, t: 0, dur: 0.65 })
            break
          }
          if (!sight || d > 5) this.seek(e, tgt.x, tgt.z, def.speed, dt)
          else {
            this.face(e, tgt, 8, dt)
            const back = d < 2.6 ? -1 : 0 // 太近就邊退邊繞
            const mx = ((tgt.x - e.x) / d) * back + ((tgt.z - e.z) / d) * e.side, mz = ((tgt.z - e.z) / d) * back - ((tgt.x - e.x) / d) * e.side
            const ml = hypot(mx, mz) || 1
            if (this.moveEnemy(e, (mx / ml) * def.speed * 0.8 * dt, (mz / ml) * def.speed * 0.8 * dt)) e.side = -e.side
          }
          break
        }
        if (e.type === 'blade' && e.cd <= 0 && d > 1.6 && d < 7) {
          // 蝕刃：躍起後落在目標腳下，落點先出現影子；空中打不到
          const q = { x: tgt.x + tgt.vx * 0.3, z: tgt.z + tgt.vz * 0.3 }
          resolve(q, def.r)
          this.setState(e, 'leap'); this.face(e, tgt, 99, 1)
          Object.assign(e, { fx: e.x, fz: e.z, tx: q.x, tz: q.z, invuln: true, air: true })
          this.hazards.push({ id: this.nextId++, kind: 'circle', fx: 'blade', owner: 0, x: q.x, z: q.z, r: 1.0, t: 0, dur: 1, dmg: def.drop })
          break
        }
        if (CASTERS.has(e.type)) {
          const sight = LOBBERS.has(e.type) || !segmentBlocked(e.x, e.z, tgt.x, tgt.z, 0.12) // 筍靈從地下出招、火球與燈籠是拋的，不需要視線
          if (sight && e.cd <= 0 && d < (e.type === 'tide' ? 5.5 : 8)) {
            this.setState(e, 'cast')
            // 潮靈鼓起時腳下先出現一小圈水紋
            if (e.type === 'tide') this.hazards.push({ id: this.nextId++, kind: 'circle', owner: e.id, x: e.x, z: e.z, r: 0.8, t: 0, dur: 0.9 })
            break
          }
          if (!sight || d > 6) this.seek(e, tgt.x, tgt.z, def.speed, dt) // 沒有視線就繞出來
          else if (d < 3) { // 被貼近就後撤
            this.face(e, tgt, 8, dt)
            this.moveEnemy(e, ((e.x - tgt.x) / d) * def.speed * dt, ((e.z - tgt.z) / d) * def.speed * dt)
          } else this.face(e, tgt, 6, dt)
          break
        }
        if (d < def.r + PLAYER_R + 0.55 && e.cd <= 0) { this.setState(e, 'windup'); break }
        if (e.type === 'charger' && e.cd <= 0 && d > 2.2 && d < 6 && getNav(def.r).clear(e.x, e.z, tgt.x, tgt.z)) {
          this.setState(e, 'aim')
          this.hazards.push({ id: this.nextId++, kind: 'line', owner: e.id, x: e.x, z: e.z, yaw: e.yaw, len: 7, w: def.r * 2, t: 0, dur: 0.75 })
          break
        }
        if (d > def.r + PLAYER_R + 0.2) this.seek(e, tgt.x, tgt.z, def.speed, dt)
        else this.face(e, tgt, 8, dt)
        break
      }
      case 'windup': // 近身啃咬的起手
        if (e.t < 0.2) this.face(e, tgt, 10, dt)
        if (e.t >= 0.35) { this.setState(e, 'lunge'); e.hitSet = new Set() }
        break
      case 'lunge':
        this.moveEnemy(e, sin(e.yaw) * 6.5 * dt, cos(e.yaw) * 6.5 * dt)
        this.strikePlayers(e, def.bite, 0.1)
        if (e.t >= 0.2) { this.setState(e, 'recover'); e.cd = 0.9 + this.rand() * 0.4 }
        break
      case 'aim': // 赤角靈壓低雙角，前 0.5 秒還會修正方向
        if (e.t < 0.5) this.face(e, tgt, 5, dt)
        if (e.t >= 0.75) { this.setState(e, 'charge'); e.hitSet = new Set(); e.moved = 0 }
        break
      case 'charge': {
        const want = 9.5 * dt, bx = e.x, bz = e.z
        const hit = this.moveEnemy(e, sin(e.yaw) * want, cos(e.yaw) * want)
        const went = (e.x - bx) * sin(e.yaw) + (e.z - bz) * cos(e.yaw)
        e.moved += went
        this.strikePlayers(e, def.charge, 0.12)
        if (hit && went < want * 0.5) {
          // 撞上障礙物（燈座、樹、岩石、門柱）會暈眩；撞到場邊只是停下
          if (hit === 2) { this.setState(e, 'dazed'); this.emit({ k: 'bonk', x: r3(e.x), z: r3(e.z) }) }
          else { this.setState(e, 'recover') }
          e.cd = 2.2 + this.rand() * 0.8
        } else if (e.t >= 0.75) { this.setState(e, 'recover'); e.cd = 2.2 + this.rand() * 0.8 }
        break
      }
      case 'dazed': if (e.t >= 1.6) this.setState(e, 'chase'); break
      case 'recover': if (e.t >= 0.65) this.setState(e, 'chase'); break
      case 'mark': // 落葉線：前 0.4 秒還會修正方向
        if (e.t < 0.4) this.face(e, tgt, 6, dt)
        if (e.t >= 0.65) { this.setState(e, 'thrust'); e.hitSet = new Set(); e.moved = 7 }
        break
      case 'thrust': { // 沿線突刺，撞到障礙就停
        const want = min(24 * dt, e.moved), bx = e.x, bz = e.z
        const hit = this.moveEnemy(e, sin(e.yaw) * want, cos(e.yaw) * want)
        const went = (e.x - bx) * sin(e.yaw) + (e.z - bz) * cos(e.yaw)
        e.moved -= want
        this.strikePlayers(e, def.thrust, 0.15)
        if (e.moved <= 0.01 || (hit && went < want * 0.5)) { this.setState(e, 'recover'); e.cd = 2.3 + this.rand() * 0.9; e.side = -e.side }
        break
      }
      case 'leap': { // 蝕刃躍擊：傷害由落點的影子圈結算
        const u = smooth(min(1, e.t))
        e.x = e.fx + (e.tx - e.fx) * u; e.z = e.fz + (e.tz - e.fz) * u
        if (e.t >= 1) { e.x = e.tx; e.z = e.tz; e.invuln = false; e.air = false; this.setState(e, 'recover'); e.cd = 2.6 + this.rand() * 0.9 }
        break
      }
      case 'cast': // 燈角靈聚火後吐出火彈；筍靈讓竹筍從目標腳下破土
        this.face(e, tgt, 6, dt)
        if (e.t >= 0.8 && NEW_CAST[e.type]) { NEW_CAST[e.type](this, e, tgt, def); this.setState(e, 'recover'); break }
        if (e.type === 'tide') {
          if (e.t >= 0.9) { this.ring(e.x, e.z, { speed: 3.2, maxR: 5.5, dmg: def.ring }); this.setState(e, 'recover'); e.cd = 3.4 + this.rand() * 1.0 }
        } else if (e.t >= 0.8 && e.type === 'sprout') {
          for (const lead of [0, 0.55]) this.hazards.push({ id: this.nextId++, kind: 'circle', owner: 0, x: tgt.x + tgt.vx * lead, z: tgt.z + tgt.vz * lead, r: 0.95, t: 0, dur: 0.9, dmg: def.spike })
          this.setState(e, 'recover'); e.cd = 2.6 + this.rand() * 0.9
        } else if (e.t >= 0.8) {
          const a = e.yaw
          this.shots.push({ id: this.nextId++, kind: 'ember', x: e.x + sin(a) * (def.r + 0.1), z: e.z + cos(a) * (def.r + 0.1), vx: sin(a) * 6, vz: cos(a) * 6, life: 2.2, owner: e.id, dmg: def.ember })
          this.setState(e, 'recover'); e.cd = 2.2 + this.rand() * 0.9
        }
        break
    }
  }
  // 向外擴散的水圈：圈帶掃到才受傷，每人只算一次；可以閃身穿過，障礙物後方掃不到
  ring(x, z, { speed, maxR, dmg, band = 0.5, r0 = 0.5 }) {
    this.hazards.push({ id: this.nextId++, kind: 'ring', owner: 0, x, z, r: r0, r0, speed, band, dmg, hit: new Set(), t: 0, dur: (maxR - r0) / speed })
    this.emit({ k: 'ring', x: r3(x), z: r3(z) })
  }
  strikePlayers(e, dmg, pad) {
    for (const p of this.players.values()) {
      if (e.hitSet.has(p.id) || !this.touch(e, p, pad)) continue
      const res = this.hurtPlayer(p, dmg, e.x, e.z)
      if (res !== 'none') e.hitSet.add(p.id)
    }
  }
  // 菁英與首領以「招式序列」驅動，每一步都有地面預兆。這裡依敵種決定下一串招式，沒有合適的就回傳 null 繼續追。
  chooseSeq(e, tgt, d) {
    const def = e.def, boss = !!def.boss
    const open = () => getNav(def.r).clear(e.x, e.z, tgt.x, tgt.z)
    // 目標躲在掩體後就不對著掩體空揮，改為繞過去（回傳 null 會繼續追）；落擊與躍擊不需要視線
    const sight = !segmentBlocked(e.x, e.z, tgt.x, tgt.z)
    if (e.type === 'guard' || e.type === 'saint') {
      const fan = (dur, turn, track) => ({ kind: 'fan', dur, turn, track, arc: boss ? 2.1 : 1.9, r: boss ? 3.4 : 3.0, dmg: boss ? 24 : 20 })
      if (boss && e.p2 && e.rainCd <= 0) { e.rainCd = 10; return [{ kind: 'rain', dur: 2.4, r: 1.25, dmg: 16 }, { kind: 'wait', dur: 0.6 }] }
      if (boss && d > 4.2 && open()) {
        const seq = [{ kind: 'dash', dur: 0.7, len: 8, speed: 14, dmg: 20 }]
        if (e.p2) seq.push(fan(0.5, 0, 0.25))
        return [...seq, { kind: 'wait', dur: 1.0 }]
      }
      if (sight && d < (boss ? 2.7 : 2.4)) {
        // 護法只斬正面，繞背可安全反擊。劍聖才會回身追斬。
        const seq = [fan(boss ? 0.8 : 0.9, 0, 0.45)]
        if (boss) seq.push(fan(0.55, PI, 0))
        if (boss && e.p2) seq.push(fan(0.45, PI, 0))
        return [...seq, { kind: 'wait', dur: boss ? 1.1 : 1.0 }]
      }
      return null
    }
    if (e.type === 'tideGuard' || e.type === 'dragon') {
      // 月潮灣：潮衛與滄海龍王。掀浪把場地分四道依序拍下，不需要視線
      const surge = (cols, gap, dmg) => ({ kind: 'surge', cols, gap, lead: 0.95, dmg, dur: 0.95 + gap * (cols.length - 1) + 0.15 })
      const tail = { kind: 'fan', dur: 0.75, turn: 0, track: 0.4, arc: 2.6, r: boss ? 3.2 : 2.9, dmg: boss ? 22 : 18 }
      if (!boss) {
        if (e.rainCd <= 0 && d < 9) { // 目標腳下那一道，再來是靠場中的隔壁一道
          const L = laneOf(tgt.x)
          e.rainCd = 6.5
          return [surge([L, L < LANES / 2 ? L + 1 : L - 1], 0.6, 15), { kind: 'wait', dur: 0.7 }]
        }
        return sight && d < 2.5 ? [tail, { kind: 'wait', dur: 1.0 }] : null
      }
      if (e.rainCd <= 0) {
        e.rainCd = e.p2 ? 7.5 : 9.5
        const flip = this.rand() < 0.5
        // 第一階段由一岸掃到另一岸；第二階段兩岸同時起浪往中間合攏，或由中間往兩岸推
        const cols = e.p2 ? (flip ? [0, 3, 1, 2] : [1, 2, 0, 3]) : flip ? [0, 1, 2, 3] : [3, 2, 1, 0]
        return [surge(cols, e.p2 ? 0.4 : 0.5, 20), { kind: 'wait', dur: 0.6 }]
      }
      if (sight && d < 2.6 && this.rand() < 0.65) return [tail, { kind: 'wait', dur: 0.9 }] // 貼身時多半甩尾，偶爾直接吐水圈
      if (d < 8.5) {
        const spit = { kind: 'spit', dur: 0.85, speed: 3.4, maxR: 7.5, dmg: 16 }
        return e.p2 ? [spit, { ...spit, dur: 0.55 }, { kind: 'wait', dur: 1.0 }] : [spit, { kind: 'wait', dur: 1.1 }]
      }
      return null
    }
    const p2 = !!e.p2, wait = (dur) => ({ kind: 'wait', dur })
    const sweep = (dmg, arc = 2.2) => ({ kind: 'fan', dur: 0.8, turn: 0, track: 0.45, arc, r: boss ? 3.3 : 3.0, dmg })
    // 地縫：周圍分六塊，隔塊引爆；waves 輪，每輪換另一半
    const rift = (waves, lead, dmg, r) => ({ kind: 'rift', show: 'fan', waves, gap: 0.75, lead, r, dmg, dur: lead + 0.75 * (waves - 1) + 0.2 })
    const volley = (n, dmg, dur = 0.8) => ({ kind: 'volley', show: 'cast', dur, n, dmg })
    const mirror = (n, dmg) => ({ kind: 'mirror', show: 'spit', dur: 1.6, lead: 1.1, n, dmg })
    const refract = (n, dmg) => ({ kind: 'refract', show: 'cast', dur: 1.45, lead: 0.95, n, dmg })
    const chain = (yaws, dmg, n = 6) => ({ kind: 'chain', show: 'cast', dur: 0.9 + 0.22 * n, yaws, n, dmg })
    if (e.type === 'magmaChief' || e.type === 'raksha') {
      // 熔火峰：鎔爐炎衛與獄炎羅剎。分區引爆地縫，不需要視線
      if (boss && p2 && e.rainCd <= 0) { e.rainCd = 9; return [{ kind: 'rain', dur: 2.4, r: 1.25, dmg: 15 }, wait(0.6)] } // 火球雨
      if (e.leapCd <= 0 && d < 9) { e.leapCd = boss ? (p2 ? 6 : 8) : 7; return [boss ? rift(p2 ? 3 : 2, 1.0, 20, 7.5) : rift(1, 1.1, 16, 5.5), wait(0.7)] }
      return sight && d < 2.6 ? [sweep(boss ? 22 : 18), wait(1.0)] : null
    }
    if (e.type === 'archerChief' || e.type === 'queen') {
      // 霜雪宮：冰鏡弓將與雪夜女王。光束經冰柱反射；平時射一快一慢的箭
      if (e.leapCd <= 0 && d < 12) { e.leapCd = boss ? (p2 ? 6.5 : 8.5) : 7.5; return [mirror(boss && p2 ? 2 : 1, boss ? 18 : 15), wait(0.8)] }
      if (sight && d < 2.5) return [sweep(boss ? 20 : 16), wait(0.9)]
      if (sight && d < 10) return boss && p2 ? [volley(5, 11), wait(1.0)] : [volley(boss ? 3 : 1, 11), wait(1.1)]
      return null
    }
    if (e.type === 'prismChief' || e.type === 'oracle') {
      // 紫晶窟：琉光晶衛與千鏡巫王。巫王先召出晶核護體；晶核全破後過一陣子再召
      if (def.cores && e.coreCd <= 0 && !this.coresLit()) { e.coreCd = 20; return [{ kind: 'cores', show: 'roar', dur: 1.0, n: p2 ? 4 : 3 }, wait(0.5)] }
      if (sight && d < 2.5 && this.rand() < 0.6) return [sweep(boss ? 20 : 16), wait(0.9)]
      return d < 11 ? [refract(boss ? (p2 ? 3 : 2) : 1, boss ? 18 : 15), wait(0.9)] : null
    }
    if (e.type === 'wispChief' || e.type === 'fox' || e.type === 'foxShade') {
      // 百燈街：巡夜燈使、萬燈狐仙與牠的分身。狐仙定時分身換位；分身照樣點燈籠，但一碰就散
      if (boss && e.leapCd <= 0) { e.leapCd = p2 ? 11 : 15; return [{ kind: 'split', show: 'roar', dur: 0.8 }, wait(0.4)] }
      if (sight && d < 2.5 && this.rand() < 0.6) return [sweep(def.shade ? 10 : boss ? 18 : 16, 2.4), wait(0.9)]
      return d < 9 ? [chain(boss ? (p2 ? [-0.7, -0.35, 0, 0.35, 0.7] : [-0.4, 0, 0.4]) : [0], def.shade ? 10 : boss ? 16 : 13, boss || def.shade ? 6 : 7), wait(1.0)] : null
    }
    if (e.type === 'bladeChief' || e.type === 'eclipse') {
      // 蝕日殿：殘月刃衛與噬日魔君。魔君輪流使出前七境首領的招式，過半血後加入後三境的
      const line = (dur, turn, track) => ({ kind: 'cut', dur, turn, track, len: 11, w: 1.2, dmg: boss ? 20 : 16 })
      const side = this.rand() < 0.5 ? 1 : -1
      const drop = { kind: 'leap', dur: 0.95, r: boss ? 1.9 : 1.6, dmg: boss ? 20 : 16 }
      if (!boss) {
        if (e.leapCd <= 0 && d > 2.5) { e.leapCd = 6; return [drop, line(0.7, 0, 0.4), line(0.5, 0.5 * side, 0), wait(1.0)] }
        return sight && d < 8 ? [line(0.85, 0, 0.45), line(0.6, 0.5 * side, 0), wait(1.0)] : null
      }
      const rest = wait(p2 ? 0.6 : 0.9)
      if (sight && d < 2.6 && this.rand() < 0.45) return [sweep(22), { ...sweep(22), dur: 0.55, turn: PI, track: 0 }, rest] // 落楓劍聖的扇形斬接回身斬
      const moves = p2 ? ['cut', 'surge', 'rift', 'drop', 'volley', 'refract', 'chain', 'mirror'] : ['cut', 'surge', 'rift', 'drop']
      switch (moves[e.turn++ % moves.length]) {
        case 'cut': return [line(0.75, 0, 0.4), line(0.5, 0.5 * side, 0), line(0.5, -0.5 * side, 0), rest] // 青竹天狗
        case 'surge': { // 滄海龍王
          const cols = this.rand() < 0.5 ? [0, 1, 2, 3] : [3, 2, 1, 0]
          return [{ kind: 'surge', cols, gap: 0.5, lead: 0.95, dmg: 20, dur: 0.95 + 0.5 * 3 + 0.15 }, rest]
        }
        case 'rift': return [rift(2, 1.0, 20, 7.5), rest] // 獄炎羅剎
        case 'drop': return [drop, rest]
        case 'volley': return [volley(5, 13), rest] // 雪夜女王
        case 'refract': return [refract(2, 18), rest] // 千鏡巫王
        case 'chain': return [chain([-0.4, 0, 0.4], 16), rest] // 萬燈狐仙
        default: return [mirror(1, 20), rest]
      }
    }
    // 幽竹祠：天狗衛與青竹天狗。直線斬先對準目標，之後幾刀左右交替偏開
    const cut = (dur, turn, track) => ({ kind: 'cut', dur, turn, track, len: 11, w: 1.2, dmg: boss ? 20 : 16 })
    const side = this.rand() < 0.5 ? 1 : -1
    if (!boss) return sight && d < 8 ? [cut(0.85, 0, 0.45), cut(0.6, 0.5 * side, 0), { kind: 'wait', dur: 1.0 }] : null
    if (e.p2 && e.rainCd <= 0) { e.rainCd = 11; return [{ kind: 'rain', dur: 2.4, r: 1.0, dmg: 13 }, { kind: 'wait', dur: 0.5 }] }
    if (e.leapCd <= 0 && d > 3) { e.leapCd = 7; return [{ kind: 'leap', dur: 0.95, r: 1.9, dmg: 20 }, { kind: 'wait', dur: 0.5 }] }
    if (!sight) return null
    if (d < 2.6) return [{ kind: 'fan', dur: 0.7, turn: 0, track: 0.4, arc: 2.4, r: 3.2, dmg: 12, push: 11 }, { kind: 'wait', dur: 0.6 }] // 風扇：傷害低但吹得遠
    if (d < 9.5) {
      const seq = [cut(0.75, 0, 0.4), cut(0.5, 0.5 * side, 0), cut(0.5, -0.5 * side, 0)]
      if (e.p2) seq.push(cut(0.42, 0.25 * side, 0), cut(0.42, -0.25 * side, 0))
      return [...seq, { kind: 'wait', dur: 1.0 }]
    }
    return null
  }
  updateBig(e, tgt, d, dt) {
    const def = e.def, boss = !!def.boss
    if (boss && !e.p2 && e.hp <= e.maxHp * 0.5) {
      // 第二階段：震退周圍、召來援軍，之後加入範圍落擊
      e.p2 = true; e.seq = [{ kind: 'roar', dur: 1.1 }]; e.step = null; e.state = 'seq'
      if (e.air) { e.air = false; resolve(e, def.r) }
      this.hazards = this.hazards.filter((h) => h.owner !== e.id)
      this.emit({ k: 'phase', id: e.id, type: e.type })
    }
    if (e.state !== 'seq') {
      e.rainCd -= dt; e.leapCd -= dt
      if (!this.coresLit()) e.coreCd -= dt
      if (e.cd <= 0) {
        e.seq = this.chooseSeq(e, tgt, d)
        if (e.seq) { e.state = 'seq'; e.step = null }
      }
      if (e.state !== 'seq') {
        const sp = def.speed * (e.p2 ? 1.25 : 1)
        if (d > def.r + PLAYER_R + 0.9 || segmentBlocked(e.x, e.z, tgt.x, tgt.z)) this.seek(e, tgt.x, tgt.z, sp, dt)
        else this.face(e, tgt, 5, dt)
        return
      }
    }
    // 執行序列
    if (!e.step) {
      e.step = e.seq.shift()
      if (!e.step) { e.seq = null; this.setState(e, 'chase'); e.cd = boss ? (e.p2 ? 0.35 : 0.6) : 0.8; return }
      e.t = 0
      const firstHazard = this.hazards.length
      const s = e.step
      if (s.kind === 'fan') {
        e.yaw = wrap(e.yaw + s.turn)
        this.hazards.push({ id: this.nextId++, kind: 'fan', owner: e.id, x: e.x, z: e.z, yaw: e.yaw, r: s.r, arc: s.arc, t: 0, dur: s.dur })
      } else if (s.kind === 'cut') {
        e.yaw = wrap(atan2(tgt.x - e.x, tgt.z - e.z) + s.turn)
        this.hazards.push({ id: this.nextId++, kind: 'line', owner: e.id, x: e.x, z: e.z, yaw: e.yaw, len: s.len, w: s.w, t: 0, dur: s.dur })
      } else if (s.kind === 'dash') {
        this.face(e, tgt, 99, 1)
        this.hazards.push({ id: this.nextId++, kind: 'line', owner: e.id, x: e.x, z: e.z, yaw: e.yaw, len: s.len, w: 1.3, t: 0, dur: s.dur })
      } else if (s.kind === 'surge') {
        // 掀浪：各道依 cols 的順序先後亮起預兆，預兆填滿時整道拍下（由 updateHazards 結算）
        s.cols.forEach((c, i) => this.hazards.push({ id: this.nextId++, kind: 'line', owner: 0, x: LANE_X0 + LANE_W * (c + 0.5), z: PATH.z0, yaw: 0, len: MAIN.z1-PATH.z0, w: LANE_W, t: -s.gap * i, dur: s.lead, dmg: s.dmg }))
        this.emit({ k: 'surgeStart', id: e.id })
      } else if (s.kind === 'spit') {
        this.hazards.push({ id: this.nextId++, kind: 'circle', owner: e.id, x: e.x, z: e.z, r: 1.1, t: 0, dur: s.dur })
      } else if (s.kind === 'leap') {
        // 躍起：落點以紅圈預告，空中無法被攻擊
        const q = { x: tgt.x, z: tgt.z }
        resolve(q, def.r)
        Object.assign(s, { fx: e.x, fz: e.z, tx: q.x, tz: q.z })
        e.invuln = true; e.air = true
        this.face(e, tgt, 99, 1)
        this.hazards.push({ id: this.nextId++, kind: 'circle', fx: ['eclipse','bladeChief'].includes(e.type) ? 'blade' : 'leap', owner: 0, x: q.x, z: q.z, r: s.r, t: 0, dur: s.dur, dmg: s.dmg })
      } else if (s.kind === 'rift') {
        // 地縫：以此刻的位置為圓心分六塊，第一輪炸偶數塊、下一輪炸奇數塊（由 updateHazards 結算）
        for (let w = 0; w < s.waves; w++) for (let i = w % 2; i < 6; i += 2)
          this.hazards.push({ id: this.nextId++, kind: 'fan', fx: 'rift', owner: 0, x: e.x, z: e.z, yaw: wrap(e.yaw + ((i + 0.5) * TAU) / 6), r: s.r, arc: TAU / 6, t: -s.gap * w, dur: s.lead, dmg: s.dmg })
        this.emit({ k: 'rift', id: e.id, x: r3(e.x), z: r3(e.z) })
      } else if (s.kind === 'mirror') {
        this.face(e, tgt, 99, 1); this.mirror(e, tgt, s)
      } else if (s.kind === 'refract') {
        this.face(e, tgt, 99, 1); this.refract(e, tgt, s.n, s.dmg, s.lead)
      } else if (s.kind === 'chain') {
        this.face(e, tgt, 99, 1)
        for (const a of s.yaws) this.lanterns(e.x, e.z, e.yaw + a, s.n, s.dmg, def.r + 0.9)
      } else if (s.kind === 'split' || s.kind === 'cores') {
        e.invuln = true
      } else if (s.kind === 'roar') {
        e.invuln = true
        for (const p of this.players.values()) {
          const pd = hypot(p.x - e.x, p.z - e.z) || 1
          if (pd < 3.6 && p.state !== 'down') { p.kx = ((p.x - e.x) / pd) * 9; p.kz = ((p.z - e.z) / pd) * 9 }
        }
        const n = 2 + max(0, this.players.size - 1), kind = def.summon || 'imp'
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + 0.6, q = { x: e.x + sin(a) * 2.2, z: e.z + cos(a) * 2.2 }
          resolve(q, ENEMY[kind].r)
          this.enemies.push(this.makeEnemy(kind, q.x, q.z, a))
        }
        this.emit({ k: 'roar', x: r3(e.x), z: r3(e.z) })
      }
      // 地面預兆的 owner 決定是否跟隨施法者，另記 caster 供破甲取消定點攻擊。
      if (def.elite && !def.shade) {
        for (let i = firstHazard; i < this.hazards.length; i++) this.hazards[i].caster = e.id
      }
    }
    const s = e.step
    if (s.kind === 'fan') {
      if (e.t < s.track) this.face(e, tgt, 4, dt)
      if (e.t >= s.dur) {
        this.emit({ k: 'slash', id: e.id, x: r3(e.x), z: r3(e.z), yaw: r3(e.yaw), r: s.r, arc: s.arc })
        for (const p of this.players.values()) {
          const pd = hypot(p.x - e.x, p.z - e.z)
          if (pd > s.r + PLAYER_R || abs(wrap(atan2(p.x - e.x, p.z - e.z) - e.yaw)) > s.arc / 2) continue
          if (segmentBlocked(e.x, e.z, p.x, p.z)) continue // 躲在燈籠後可擋下
          if (this.hurtPlayer(p, s.dmg, e.x, e.z) === 'hit' && s.push) { p.kx = ((p.x - e.x) / (pd || 1)) * s.push; p.kz = ((p.z - e.z) / (pd || 1)) * s.push }
        }
        e.step = null
      }
    } else if (s.kind === 'cut') {
      if (e.t < s.track) this.face(e, tgt, 4, dt)
      if (e.t >= s.dur) {
        // 直線斬：從身前切到 len 遠；障礙物後方切不到
        const fx = sin(e.yaw), fz = cos(e.yaw)
        this.emit({ k: 'cut', id: e.id, x: r3(e.x), z: r3(e.z), yaw: r3(e.yaw), len: s.len })
        for (const p of this.players.values()) {
          const dx = p.x - e.x, dz = p.z - e.z, along = dx * fx + dz * fz
          if (along < 0 || along > s.len || abs(dx * fz - dz * fx) > s.w / 2 + PLAYER_R * 0.5) continue
          if (segmentBlocked(e.x, e.z, p.x, p.z)) continue
          this.hurtPlayer(p, s.dmg, e.x, e.z)
        }
        e.step = null
      }
    } else if (s.kind === 'dash') {
      if (e.t < s.dur - 0.25) this.face(e, tgt, 5, dt)
      else if (e.t >= s.dur) {
        if (!s.go) { s.go = true; s.left = s.len; e.hitSet = new Set() }
        const want = min(s.speed * dt, s.left), bx = e.x, bz = e.z
        const hit = this.moveEnemy(e, sin(e.yaw) * want, cos(e.yaw) * want)
        const went = (e.x - bx) * sin(e.yaw) + (e.z - bz) * cos(e.yaw)
        s.left -= want
        this.strikePlayers(e, s.dmg, 0.3)
        if (s.left <= 0.01 || (hit && went < want * 0.5)) e.step = null
      }
    } else if (s.kind === 'leap') {
      const u = smooth(min(1, e.t / s.dur))
      e.x = s.fx + (s.tx - s.fx) * u; e.z = s.fz + (s.tz - s.fz) * u
      if (e.t >= s.dur) { e.x = s.tx; e.z = s.tz; e.invuln = false; e.air = false; e.step = null }
    } else if (s.kind === 'spit') {
      if (e.t >= s.dur) { this.ring(e.x, e.z, { speed: s.speed, maxR: s.maxR, dmg: s.dmg, band: 0.55, r0: 0.8 }); e.step = null }
    } else if (s.kind === 'rain') {
      // 範圍落擊（落楓亂舞／竹筍陣）：分三波落在每位玩家腳下
      for (const at of [0, 0.6, 1.2]) if (e.t >= at && e.t - dt < at)
        for (const p of this.players.values()) if (p.state !== 'down')
          this.hazards.push({ id: this.nextId++, kind: 'circle', fx: e.type === 'raksha' ? 'meteor' : undefined, owner: 0, x: p.x + p.vx * 0.3, z: p.z + p.vz * 0.3, r: s.r, t: 0, dur: 0.95, dmg: s.dmg })
      if (e.t >= s.dur) e.step = null
    } else if (s.kind === 'volley') {
      // 一快一慢的箭，n 個方向散開
      if (e.t < s.dur - 0.2) this.face(e, tgt, 6, dt)
      if (e.t >= s.dur) {
        for (let i = 0; i < s.n; i++) this.frost(e, e.yaw + (i - (s.n - 1) / 2) * 0.3, s.dmg)
        e.step = null
      }
    } else if (s.kind === 'cores' && e.t >= s.dur) {
      // 晶核：繞著場中央一圈
      const a0 = this.rand() * TAU
      for (let i = 0; i < s.n; i++) {
        const a = a0 + (i * TAU) / s.n, q = { x: sin(a) * 4.2, z: -0.4 + cos(a) * 3.4 }
        resolve(q, ENEMY.core.r + 0.1)
        this.enemies.push(this.makeEnemy('core', q.x, q.z, a))
      }
      this.emit({ k: 'cores', id: e.id, n: s.n })
      e.invuln = false; e.step = null
    } else if (s.kind === 'split' && e.t >= s.dur) {
      // 分身：本體與兩個分身換到場中央周圍的三個位置，誰在哪裡是隨機的
      for (const m of this.enemies) if (m.def.shade && m.hp > 0) { m.hp = 0; this.emit({ k: 'die', id: m.id, type: m.type, x: r3(m.x), z: r3(m.z) }) }
      const a0 = this.rand() * TAU, real = floor(this.rand() * 3), from = { x: r3(e.x), z: r3(e.z) }
      const spots = [0, 1, 2].map((i) => { const q = { x: sin(a0 + (i * TAU) / 3) * 3.8, z: -0.4 + cos(a0 + (i * TAU) / 3) * 3.2 }; resolve(q, def.r); return q })
      spots.forEach((q, i) => {
        if (i === real) { e.x = q.x; e.z = q.z; e.path = null; return }
        const m = this.makeEnemy('foxShade', q.x, q.z, atan2(-q.x, -q.z))
        Object.assign(m, { state: 'chase', cd: 0.6 + this.rand() * 0.6, life: 12, leapCd: 99, p2: e.p2 })
        this.enemies.push(m)
      })
      this.face(e, tgt, 99, 1)
      this.emit({ k: 'split', id: e.id, from, spots: spots.map((q) => [r3(q.x), r3(q.z)]) })
      e.invuln = false; e.step = null
    } else if (e.t >= s.dur) { e.invuln = false; e.step = null }
  }
  // ----- 第四境以後的招式零件 -----
  coresLit() { return this.enemies.some((c) => c.type==='core' && c.hp > 0) }
  // 光束：owner 0 的直線預兆，填滿時沿線結算（障礙後方打不到）。delay 秒後才開始填
  beam(x, z, yaw, len, w, dmg, lead, delay = 0, fx = delay ? 'refraction' : 'ray') {
    this.hazards.push({ id: this.nextId++, kind: 'line', beam: true, fx, owner: 0, x, z, yaw, len, w, t: -delay, dur: lead, dmg })
  }
  // 霜箭：同方向一快一慢兩支
  frost(e, yaw, dmg) {
    const r = e.def.r + 0.1
    for (const speed of [11, 5.2]) this.shots.push({ id: this.nextId++, kind: 'frost', x: e.x + sin(yaw) * r, z: e.z + cos(yaw) * r, vx: sin(yaw) * speed, vz: cos(yaw) * speed, life: 11 / speed, owner: e.id, dmg })
  }
  // 折線：先點亮旁邊的稜鏡，光束射到稜鏡後折向目標。n 道分居左右
  refract(e, tgt, n, dmg, lead) {
    const d = hypot(tgt.x - e.x, tgt.z - e.z), base = atan2(tgt.x - e.x, tgt.z - e.z)
    for (let i = 0; i < n; i++) {
      const side = (i % 2 ? -1 : 1) * (e.side || 1), a = base + side * (0.55 + 0.25 * floor(i / 2)), reach = clamp(d * 0.6, 2, 4.5)
      const q = { x: e.x + sin(a) * reach, z: e.z + cos(a) * reach }
      clampArea(q, 0.3)
      const a1 = atan2(q.x - e.x, q.z - e.z), a2 = atan2(tgt.x - q.x, tgt.z - q.z)
      this.hazards.push({ id: this.nextId++, kind: 'circle', fx: 'prism', owner: 0, x: q.x, z: q.z, r: 0.4, t: 0, dur: lead + 0.3 }) // 稜鏡亮起（不傷人）
      this.beam(e.x, e.z, a1, hypot(q.x - e.x, q.z - e.z), 0.55, dmg, lead)
      this.beam(q.x, q.z, a2, 9, 0.55, dmg, lead, 0.3)
    }
  }
  // 冰柱反射：光束射向離目標最近的 n 根冰柱（場上的掩體），再從冰柱折向目標；沒有冰柱就直射
  mirror(e, tgt, s) {
    const near = (o) => hypot(o.x - tgt.x, o.z - tgt.z)
    const pillars = WORLD.obstacles.filter((o) => o.tag === 'cover').sort((a, b) => near(a) - near(b)).slice(0, s.n)
    if (!pillars.length) return this.beam(e.x, e.z, atan2(tgt.x - e.x, tgt.z - e.z), 11, 0.6, s.dmg, s.lead, 0, 'ice')
    for (const o of pillars) {
      const a1 = atan2(o.x - e.x, o.z - e.z), a2 = atan2(tgt.x - o.x, tgt.z - o.z)
      this.beam(e.x, e.z, a1, max(0.5, hypot(o.x - e.x, o.z - e.z) - o.r), 0.5, s.dmg, s.lead, 0, 'ice')
      this.beam(o.x + sin(a2) * (o.r + 0.15), o.z + cos(a2) * (o.r + 0.15), a2, 10, 0.6, s.dmg, s.lead, 0.3, 'iceReturn')
    }
  }
  // 燈籠串：沿 yaw 方向一串圓圈，由近到遠依序爆開；燈籠是拋的，不受掩體影響
  lanterns(x, z, yaw, n, dmg, start = 1.2) {
    for (let i = 0; i < n; i++) {
      const lx = x + sin(yaw) * (start + 1.15 * i), lz = z + cos(yaw) * (start + 1.15 * i)
      if (!inArea(lx, lz, 0)) break
      this.hazards.push({ id: this.nextId++, kind: 'circle', fx: 'lantern', owner: 0, x: lx, z: lz, r: 0.85, t: -0.22 * i, dur: 0.9, dmg })
    }
  }
  // 敵人互相推開；被玩家擋住時由敵人讓位
  separate() {
    const es = this.enemies
    for (let i = 0; i < es.length; i++) {
      const a = es[i]
      if (a.air) continue // 躍在空中，不推擠也不受地形限制
      const rush = a.state === 'charge' || a.state === 'lunge' || a.state === 'thrust' || (a.step && a.step.kind === 'dash')
      for (let j = i + 1; j < es.length; j++) {
        const b = es[j]
        if (b.air) continue
        const dx = b.x - a.x, dz = b.z - a.z, rr = a.def.r + b.def.r, d = hypot(dx, dz)
        if (d >= rr) continue
        const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0, k = (rr - d) * 0.5
        const wa = a.def.still ? 0 : a.def.boss || a.def.elite ? 0.2 : 1, wb = b.def.still ? 0 : b.def.boss || b.def.elite ? 0.2 : 1
        a.x -= nx * k * wa; a.z -= nz * k * wa; b.x += nx * k * wb; b.z += nz * k * wb
      }
      if (!rush && !a.def.still) for (const p of this.players.values()) {
        if (p.state === 'down') continue
        const dx = a.x - p.x, dz = a.z - p.z, rr = a.def.r + PLAYER_R, d = hypot(dx, dz)
        if (d >= rr || d < 1e-6) continue
        a.x += (dx / d) * (rr - d); a.z += (dz / d) * (rr - d)
      }
      if (!a.ghost && !(this.time - a.drift < 0.05)) resolve(a, a.def.r)
    }
  }
  updateShots(dt) {
    for (const s of this.shots) {
      if (s.kind === 'flask' || s.kind === 'glaive') { this.updateThrown(s, dt); continue }
      if (s.homing) { // 森精靈追擊的星彈會轉向目標
        const t = this.enemies.find((e) => e.id === s.homing && e.hp > 0)
        if (t) { const sp = hypot(s.vx, s.vz), a = atan2(s.vx, s.vz) + clamp(wrap(atan2(t.x - s.x, t.z - s.z) - atan2(s.vx, s.vz)), -6 * dt, 6 * dt); s.vx = sin(a) * sp; s.vz = cos(a) * sp }
      }
      s.x += s.vx * dt; s.z += s.vz * dt; s.life -= dt
      const owner = this.players.get(s.owner)
      if (s.blocked || pointBlocked(s.x, s.z, 0.1) || !inArea(s.x, s.z, -0.6)) {
        s.life = -1; this.emit({ k: 'block', x: r3(s.x), z: r3(s.z) })
        if (s.kind === 'bolt' || s.kind === 'arrow') this.finishShot(s,owner)
        continue
      }
      if (s.kind === 'bolt') {
        const hit = this.enemies.find((e) => e.state !== 'spawn' && e.hp > 0 && hypot(e.x - s.x, e.z - s.z) < e.def.r + 0.22 && !this.shielded(s.x, s.z, e))
        if (hit) {
          const J = JOB[2]
          const extra = s.path===1 && s.deep && (hit.def.elite || hit.def.boss) ? 22 : 0
          s.any = this.hurtEnemy(hit,s.dmg+extra+(s.path===1?6*(owner?.up.tech||0):0),owner,{pathBoost:s.path===1,kb:3,stag:.2,fromX:s.x-s.vx,fromZ:s.z-s.vz,quiet:true})
          const r = J.splashR + (owner ? .3*owner.up.tech : 0) + (s.path===2 ? 1 : 0)
          const splash = J.splash * (owner ? 1+.5*owner.up.tech : 1) * (s.path===0 ? .52 : s.path===1 ? .5 : s.path===2 && s.deep ? 2 : 1)
          if(r) for (const e of this.enemies) {
            if(e===hit || e.hp<=0 || hypot(e.x-s.x,e.z-s.z)>=r+e.def.r || this.shielded(s.x,s.z,e))continue
            s.any = this.hurtEnemy(e,splash,owner,{kb:s.path===2 && s.deep ? -8 : 2,fromX:s.x,fromZ:s.z,quiet:true}) || s.any
          }
          this.emit({ k: 'burst', x: r3(s.x), z: r3(s.z), r })
          s.life = -1
        }
        if (s.life <= 0) this.finishShot(s,owner)
      } else if (s.kind === 'arrow') {
        // 多發與貫穿共用飛行判定，單箭對每個敵人只結算一次。
        for (const e of this.enemies) {
          if (s.left <= 0 || s.hit.has(e.id) || e.state === 'spawn' || e.hp <= 0 || hypot(e.x - s.x, e.z - s.z) > e.def.r + 0.2 || this.shielded(s.x,s.z,e)) continue
          const damage=s.path===0 ? s.dmg+(s.deep ? s.hit.size*9 : 0) : s.hit.size ? s.next : s.dmg
          s.hit.add(e.id)
          const landed=this.hurtEnemy(e, damage, owner, { kb: 2.5, stag: 0.2, fromX: s.x - s.vx, fromZ: s.z - s.vz, quiet: true })
          if (landed || e.def.prop) {
            s.any ||= landed; s.homing = 0; s.left--
            if(s.path===2)this.fireField(s.owner,s.x,s.z,s.deep?1.9:1.3,s.deep?3:1.5)
          }
        }
        if (s.left <= 0) s.life = -1
        if (s.life <= 0) this.finishShot(s,owner)
      } else {
        for (const p of this.players.values()) {
          if (hypot(p.x - s.x, p.z - s.z) > PLAYER_R + 0.2) continue
          const res = this.hurtPlayer(p, s.dmg, s.x - s.vx, s.z - s.vz, false, s.kind!=='cannon')
          if (res === 'dodged' && relic.reflect(this,p,s)) { s.life=-1;break }
          if (res === 'hit') { s.life = -1; break }
        }
      }
    }
    this.shots = this.shots.filter((s) => s.life > 0)
  }
  // 從 (x, z) 到敵人邊緣之間是否隔著障礙：爆炸、火區、風刃都不能隔柱傷人
  shielded(x, z, e) {
    const d = hypot(e.x - x, e.z - z) || 1e-6, k = max(0, d - e.def.r) / d
    return !!segmentBlocked(x, z, x + (e.x - x) * k, z + (e.z - z) * k)
  }
  // 星火瓶與輪刃：不走等速直線，各依動畫時間飛行
  updateThrown(s, dt) {
    const owner = this.players.get(s.owner), tech = owner ? owner.up.tech : 0
    s.t += dt
    if (s.kind === 'flask') {
      const J = JOB[10], u = min(1, s.t / s.dur)
      s.x = s.x0 + (s.tx - s.x0) * u; s.z = s.z0 + (s.tz - s.z0) * u; s.p = u
      if (u < 1) return
      const r=J.radius+(s.path===1 ? .65 : s.path===0 && s.deep ? .9 : 0)
      const dmg=s.path===0 ? s.dmg+28+6*tech : s.path===1 ? s.dmg*.5 : s.dmg
      let any = false
      for (const e of this.enemies) {
        if (e.state === 'spawn' || hypot(e.x - s.x, e.z - s.z) > r + e.def.r || this.shielded(s.x, s.z, e)) continue
        any = this.hurtEnemy(e, dmg, owner, { kb: 2, stag: 0.2, fromX: s.x, fromZ: s.z, quiet: true }) || any
      }
      if(s.path!==0)this.fireField(s.owner,s.x,s.z,r,J.burn+.5*tech+(s.path===1?2:0),
        J.burnDmg*(s.path===2?.5:s.path===1&&s.deep?2:1),s.path===2?(s.deep?6:3):0)
      this.emit({ k: 'flask', x: r3(s.x), z: r3(s.z), r })
      if (owner) this.comboResult(owner, any)
      s.life = -1
      return
    }
    const J = JOB[11], px = s.x, pz = s.z
    if (!s.ret) {
      const u = min(1, s.t / s.out), d = s.reach * (1 - (1 - u) ** 2)
      const nx = s.x0 + s.dx * d, nz = s.z0 + s.dz * d
      if (pointBlocked(nx, nz, 0.12) || !inArea(nx, nz, 0)) { // 碰到障礙或邊界：提前折返
        s.ret = true; s.t = 0; s.bx = s.x; s.bz = s.z
        this.emit({ k: 'block', x: r3(nx), z: r3(nz) })
      } else {
        s.x = nx; s.z = nz
        if (u >= 1) { s.ret = true; s.t = 0; s.bx = nx; s.bz = nz }
      }
    } else {
      const u = min(1, s.t / s.back), k = u * u, hx = owner ? owner.x : s.x0, hz = owner ? owner.z : s.z0
      s.x = s.bx + (hx - s.bx) * k; s.z = s.bz + (hz - s.bz) * k
      if (pointBlocked(s.x, s.z, 0.05)) s.dull = true // 主人繞到障礙後面：輪刃照樣飛回，但之後不再傷人
      if (u >= 1) {
        s.life = -1
        if (owner) {
          if(s.path===2)this.pulse(owner,s.deep?2.6:1.8,s.deep?26:16)
          this.emit({ k: 'catch', id: owner.id, x: r3(hx), z: r3(hz) })
          this.comboResult(owner, s.any)
        }
      }
    }
    if (dt > 0) { s.vx = (s.x - px) / dt; s.vz = (s.z - pz) / dt }
    if (s.dull || s.life <= 0) return
    // 去程與回程各自記錄命中；回程再中去程打過的敵人加傷
    const set = s.ret ? s.hitBack : s.hitOut
    for (const e of this.enemies) {
      if (set.has(e.id) || e.state === 'spawn' || e.hp <= 0 || hypot(e.x - s.x, e.z - s.z) > e.def.r + 0.38 + (s.path===0 && s.deep && !s.ret ? .35 : 0) || this.shielded(s.x,s.z,e)) continue
      set.add(e.id)
      const again = s.ret && s.hitOut.has(e.id) ? J.again + 2 * tech : 0
      const dmg = s.path===1 ? (s.ret ? s.dmg+18 : s.dmg*.5) : s.dmg+(s.path===0&&!s.ret?10:0)
      const pull = s.path===1 && s.deep && s.ret && owner
      if (this.hurtEnemy(e, dmg + again, owner, { kb: pull ? -8 : 1.5, stag: 0.15, fromX: pull ? owner.x : px, fromZ: pull ? owner.z : pz, quiet: true })) s.any = true
    }
  }
  // 旅人留在場上的區域：風刃、燃燒區、春芽
  updateZones(dt) {
    for (const z of this.zones) {
      z.t += dt
      const owner = this.players.get(z.owner)
      if (z.kind === 'gust') {
        z.r = 0.5 + (z.maxR - 0.5) * min(1, z.t / z.dur)
        const inside = (x, y, r) => {
          const dx = x - z.x, dz = y - z.z, d = hypot(dx, dz)
          return d <= z.r + r && abs(wrap(atan2(dx, dz) - z.yaw)) <= z.arc / 2 + Math.asin(min(1, r / max(d, r, 1e-6)))
        }
        for (const e of this.enemies) {
          if (z.hit.has(e.id) || e.state === 'spawn' || !inside(e.x, e.z, e.def.r)) continue
          z.hit.add(e.id)
          if (this.shielded(z.x, z.z, e)) continue // 風刃吹不過障礙
          if (this.hurtEnemy(e, z.dmg, owner, { pathBoost:z.pathBoost, kb: z.kb ?? 5, stag: 0.25, fromX: z.x, fromZ: z.z, quiet: true })) z.any = true
        }
        // 吹散小型飛彈（燈靈的火球）；首領的落葉與場地機關不是飛彈，不受影響
        for (const s of this.shots) if ((s.kind === 'ember' || s.kind === 'frost') && inside(s.x, s.z, 0.1)) { s.life = -1; this.emit({ k: 'block', x: r3(s.x), z: r3(s.z) }) }
        if (z.t >= z.dur && owner && !z.auxiliary) this.comboResult(owner, z.any || z.partner?.any)
      } else if (z.kind === 'fire') {
        const J = JOB[10]
        while (z.t >= z.next && z.next <= z.dur + 1e-6) {
          z.next += J.every
          for (const e of this.enemies) {
            if (e.state === 'spawn' || e.hp <= 0 || hypot(e.x - z.x, e.z - z.z) > z.r + e.def.r || this.shielded(z.x, z.z, e)) continue
            e.burn ??= {}
            if (this.time - (e.burn[z.owner] ?? -9) < J.every - 0.05) continue // 同一位旅人的火區重疊時不疊傷
            e.burn[z.owner] = this.time
            this.hurtEnemy(e, z.burn ?? J.burnDmg, owner, { quiet: true, kb:-z.vortex||0, fromX:z.x, fromZ:z.z })
          }
        }
      } else if (z.kind === 'bloom') {
        const q = this.alive().find((q) => hypot(q.x - z.x, q.z - z.z) <= z.r)
        if (q) { // 第一位走近的旅人得到護盾（單人時自己撿）
          q.shield += z.amt; q.shieldT = 10; z.t = z.dur
          this.emit({ k: 'buff', id: q.id, what: 'shield', pickup: true, x: r3(q.x), z: r3(q.z) })
        }
      }
    }
    this.shots = this.shots.filter((s) => s.life > 0)
    this.zones = this.zones.filter((z) => z.t < z.dur)
  }
  updateHazards(dt) {
    for (const h of this.hazards) {
      h.t += h.owner && this.time<this.slowUntil ? dt*.5 : dt
      if (h.owner) {
        const e = this.enemies.find((q) => q.id === h.owner)
        if (e) { h.x = e.x; h.z = e.z; h.yaw = e.yaw }
      } else if (h.kind === 'ring') {
        h.r = h.r0 + h.speed * max(0, h.t)
        for (const p of this.players.values()) {
          if (h.hit.has(p.id) || abs(hypot(p.x - h.x, p.z - h.z) - h.r) > h.band / 2 + PLAYER_R * 0.5) continue
          if (segmentBlocked(h.x, h.z, p.x, p.z)) continue
          if (this.hurtPlayer(p, h.dmg, h.x, h.z, true) !== 'none') h.hit.add(p.id) // 命中或閃過都只算一次
        }
      } else if (h.kind === 'circle' && h.dmg && h.t >= h.dur) { // 沒有 dmg 的圈只是標記（例如亮起的稜鏡）
        this.emit({ k: 'slam', fx: h.fx, x: r3(h.x), z: r3(h.z), r: h.r, foe: true })
        for (const p of this.players.values()) if (hypot(p.x - h.x, p.z - h.z) < h.r + PLAYER_R * 0.5) this.hurtPlayer(p, h.dmg, h.x, h.z, true)
      } else if (h.kind === 'fan' && h.dmg && h.t >= h.dur) {
        // 地縫：這一塊引爆。掩體後方炸不到
        this.emit({ k: 'slash', x: r3(h.x), z: r3(h.z), yaw: r3(h.yaw), r: h.r, arc: h.arc, rift: true })
        for (const p of this.players.values()) {
          if (hypot(p.x - h.x, p.z - h.z) > h.r + PLAYER_R || abs(wrap(atan2(p.x - h.x, p.z - h.z) - h.yaw)) > h.arc / 2) continue
          if (segmentBlocked(h.x, h.z, p.x, p.z)) continue
          this.hurtPlayer(p, h.dmg, h.x, h.z, true)
        }
      } else if (h.kind === 'line' && h.beam && h.t >= h.dur) {
        // 光束：沿線結算；障礙物後方打不到
        const fx = sin(h.yaw), fz = cos(h.yaw)
        this.emit({ k: 'cut', fx: h.fx, w: h.w, x: r3(h.x), z: r3(h.z), yaw: r3(h.yaw), len: h.len, beam: true })
        for (const p of this.players.values()) {
          const dx = p.x - h.x, dz = p.z - h.z, along = dx * fx + dz * fz
          if (along < 0 || along > h.len || abs(dx * fz - dz * fx) > h.w / 2 + PLAYER_R * 0.5) continue
          if (segmentBlocked(h.x, h.z, p.x, p.z)) continue
          this.hurtPlayer(p, h.dmg, h.x, h.z)
        }
      } else if (h.kind === 'line' && h.dmg && h.t >= h.dur) {
        // 掀浪：整道從北到南一起拍下。yaw 固定為 0（朝 +Z），所以直接比 x 與 z
        this.emit({ k: 'surge', x: r3(h.x), z: r3(h.z), w: h.w, len: h.len })
        for (const p of this.players.values()) if (abs(p.x - h.x) < h.w / 2 && p.z >= h.z && p.z <= h.z + h.len) this.hurtPlayer(p, h.dmg, p.x, h.z, true)
      }
    }
    this.hazards = this.hazards.filter((h) => h.t < h.dur)
  }

  // ----- 輸出給畫面或連線的狀態 -----
  snapshot() {
    const st = this.realm.stages[this.stage]
    const out = {
      artifacts:relic.snapshot(this), partyFactor:this.partyFactor,
      timeSlow:this.time<this.slowUntil,route:this.route,objective:road.objective(this),target:this.mission?.target,
      paused: this.paused, pauseVersion: this.pauseVersion,
      phase: this.phase, time: r3(this.time), pt: r3(this.pt), journey: this.journey, journeyId: this.journeyId, difficulty: this.difficulty, nextDifficulty: this.nextDifficulty, award: this.phase === 'victory' ? this.award : null,
      story: story.snap(this), flames: this.flames, ending: this.ending,
      ready: this.opts.ready && this.phase === 'intro' ? { left: r3(max(0, READY_SECONDS - this.pt)), wait: this.unready() } : null,
      tally: this.tally, gain: this.gain, pickFor: this.phase === 'levelup' ? this.afterPick : '',
      realm: this.realm.name, realmIndex: this.realmIndex, realms: REALMS.length, pickLeft: this.opts.manualPicks ? null : this.phase === 'levelup' ? r3(max(0, PICK_TIME - this.pt)) : 0,
      stage: this.stage, stages: this.realm.stages.length, stageName: st.name, hint: st.hint, elite: !!st.elite, boss: !!st.boss,
      wave: this.wave, waves: st.waves.length,
      players: [...this.players.values()].map((p) => ({
        id: p.id, slot: p.slot, name: p.name, race: p.race, job: p.job, x: r3(p.x), z: r3(p.z), yaw: r3(p.yaw),
        hp: p.hp, maxHp: p.maxHp, shield: round(p.shield), state: p.state,
        swing: p.atkT < 0 ? -1 : r3(p.atkT / JOB[p.job].scale), dodge: r3(p.dodgeT), gait: r3(p.gait), step: r3(p.step),
        cd: r3(min(1,p.dodgeCd / DODGE.cd)), haste: p.haste > 0, homing: p.homing, combo: p.combo, inv: p.inv > 0, revive: r3(p.revive),
        nova:road.has(p,'nova')?p.charge.nova:undefined,
        owl:road.has(p,'owl')?Math.ceil(p.charge.owl):undefined,
        lotus:p.bag.items.includes('lotus')?p.charge.lotus%5:undefined,
        drum:p.bag.items.includes('drum')?p.charge.drum%6:undefined,
        lg:legacy.snap(this,p),ultCd:r3(max(0,(p.ultReady||0)-this.time)),ultBroken:!!p.ultBroken && p.ultReady>this.time,ultMax:p.ultBroken && p.ultReady>this.time?CHANT_BREAK:p.race>=0?r3(this.ultCd(p)):0,rescue:p.state==='rescue'||!!this.rescueTarget(p),chant:p.state==='rescue'?r3(p.rescueTicks/RESCUE_TICKS):p.state==='chant'?r3(p.chant/ULTS[p.race].chant):0,rally:p.rally>this.time,pickId:this.pickId(p),dashCd:r3(max(0,(p.dashReady||0)-this.time)),valor:p.valor>this.time,bag:p.bag,vote:p.vote,dealt: p.dealt, kills: p.kills,
        perks: p.perks, slow: !!p.slow, ward: !!p.perks.ward && !p.wardUsed,
        // 新種族與新職業的狀態：舉盾中、鐘聲計數、潮息／藏果／春芽是否可用
        guard: p.job === 9 && p.state === 'attack' && p.atkT / JOB[9].scale >= JOB[9].guardFrom && p.atkT / JOB[9].scale <= JOB[9].guardTo, guarded: !!p.guarded && p.state === 'attack',
        chime: (p.bells[nextPath(p)]??p.chime) % chimePeriod(p,nextPath(p)), chimeEvery: chimePeriod(p,nextPath(p)), tide: p.race === 5 && p.calm >= 5 && p.tideCd <= 0, berry: p.race === 6 && !p.berryUsed, bloom: p.race === 7 && !p.bloomUsed,
        ms: ['intro', 'fight', 'clear'].includes(this.phase) && p.state === 'idle' ? r3(p.ms || 0) : 0, // 目前的走動速度；不能自由走動時為 0（連線預測用）
        power:p.power||0, currentPath:active(p), nextPath:nextPath(p), level: p.level, xp: round(p.xp), need: xpNeed(p.level), pend: p.pend, up: p.up, build: p.build, pick: p.pick, tally: p.tally,
      })),
      field:[...fieldSnapshot(this),...(this.route==='shrine'&&this.phase==='fight'?[{type:'beacon',id:'beacon',x:this.mission.x,z:this.mission.z,fire:this.mission.fire}]:[])],
      enemies: this.enemies.filter(e=>!e.def.prop).map((e) => ({
        broken:!!e.broken, marked:e.markUntil>this.time,id: e.id, type: e.type, x: r3(e.x), z: r3(e.z), yaw: r3(e.yaw), hp: max(0, e.hp), maxHp: e.maxHp,
        state: e.state === 'seq' && e.step ? e.step.show || e.step.kind : e.state, t: r3(e.t), dur: e.step ? e.step.dur : 0,
        go: !!(e.step && e.step.go), flash: e.flash > 0, p2: !!e.p2, stag: e.stag > 0, air: !!e.air, warded: !!e.def.cores && this.coresLit(),
      })),
      shots: this.shots.map((s) => ({ id: s.id, kind: s.kind, knife: s.auxiliary, x: r3(s.x), z: r3(s.z), vx: r3(s.vx), vz: r3(s.vz), owner: s.owner, ...(s.kind === 'flask' ? { p: r3(s.p || 0), tx: r3(s.tx), tz: r3(s.tz) } : s.kind === 'glaive' ? { ret: s.ret } : null) })),
      zones: this.zones.map((z) => ({ id: z.id, kind: z.kind, vortex: z.vortex, x: r3(z.x), z: r3(z.z), yaw: r3(z.yaw || 0), r: r3(z.r), arc: z.arc, owner: z.owner, p: r3(min(1, z.t / z.dur)) })),
      hazards: this.hazards.map((h) => ({ id: h.id, kind: h.kind, fx: h.fx, x: r3(h.x), z: r3(h.z), yaw: r3(h.yaw || 0), r: h.kind === 'ring' ? r3(h.r) : h.r, arc: h.arc, len: h.len, w: h.w, band: h.band, p: r3(max(0, h.t) / h.dur) })),
      events: this.events,
    }
    this.events = []
    return out
  }
}
