import { wonders } from './relics.js'
// Server-owned decisions. A fork is shared, subsequent trades belong to each traveler.
import { learned, refined, PATHS, specialPool, applyChoice } from './paths.js'
export const relics = {
  ...wonders,
  heart: ['狂戰之心', '傷害 +30%，受到傷害 +18%'],
  feather: ['風神之羽', '種族大招冷卻縮短 35%'],
  ghost: ['幽靈披風', '閃身落點震出 24 基礎傷害，所有傷害 −15%'],
  furnace: ['熔岩核心', '每次閃身留下 3 秒火場，承受傷害 +20%'],
  dice: ['命運骰子', '每次傷害在 80% 至 130% 間浮動'],
  wolf: ['孤狼之牙', '只剩一敵時傷害 +30%，否則 −6%'],
  mirror: ['裂光鏡', '星術師與機弩手改為三倍發數、單發直擊 −55%，其他職業每三擊震出 38 傷害。移速 −12%'],
  clock: ['停雲沙漏', '完美閃避使敵人動作減慢 50% 持續 1.5 秒，閃身距離 −25%'],
  shell: ['玄武甲', '開場獲得 40 點護盾，移速 −15%'],
  claw: ['赤月爪', '半血以下傷害 +30%，其餘時間 −4%'],
  pike: ['白鷺翎', '距離至少 3 公尺時傷害 +30%，近處 −10%'],
  fang: ['虎牙佩', '距離小於 2 公尺時傷害 +30%，遠處 −17%'],
  oath: ['誓約冠', '有護盾時傷害 +30%，失去護盾後受傷 +11%'],
  ember: ['餘燼燈', '擊殺獲得 9 點護盾，傷害 −12%'],
  greed: ['金蟾印', '每關多得 8 金，受到傷害 +18%'],
  veil: ['霧行靴', '移速 +30%，閃身冷卻 +40%'],
  bell: ['碎星鈴', '受傷反震 44 傷害，閃身冷卻 +30%'],
  bow: ['獵王弦', '對菁英和首領傷害 +30%，對雜兵 −8%'],
  stone: ['鎮山玉', '受到傷害 −28%，閃身距離 −35%'],
  coin: ['富商扳指', '每 10 金增傷 5%（上限 30%），移速 −8%'],
}
export const routes = {
  battle: ['古道・征討', '照常清敵，通關額外獲得 10 金。'],
  elite: ['斷橋・夾擊', '第一波東西兩側各增援一名護衛。通關可挑一件傳說裝備。'],
  bazaar: ['夜市・商人', '出戰前可花 12 金購買傳說裝備，或留錢趕路。'],
  omen: ['迷霧・奇遇', '先遇見一場未知事件。各自決定是否接受交易，再進入戰場。'],
  curse: ['禁地・詛咒', '入場免費挑選傳說裝備，但本關全隊多承受 30% 傷害。'],
  hunt: ['獸徑・狩獵', '18 秒內擊殺金冠目標，清場後每人可挑選傳說裝備。'],
  vault: ['地窖・尋寶', '20 秒內打碎三件木箱或陶瓶，清場後每人多得 22 金。'],
  shrine: ['山門・守護', '別讓敵人靠近青燈消耗燈火，保住青燈通關可挑選傳說裝備。'],
  siege: ['孤城・生存', '守住 60 秒即可過關。每 10 秒援軍抵達，通關可挑選傳說裝備。'],
}
export const bag = () => ({ gold: 6, items: [], strength: 0, risk: 0, step: 0, guard: 0 })
export const has = (p, id) => p.bag.items.includes(id)
export const speed = (p) =>
  (1 + p.bag.step * 0.01) *
  (has(p, 'veil') ? 1.3 : 1) *
  (has(p, 'shell') ? 0.85 : 1) *
  (has(p, 'coin') ? 0.92 : 1) *
  (has(p, 'mirror') ? 0.88 : 1)
export const cooldown = (p) => (has(p, 'veil') ? 1.4 : 1) * (has(p, 'bell') ? 1.3 : 1)
export const reach = (p) => (has(p, 'stone') ? 0.65 : 1) * (has(p, 'clock') ? 0.75 : 1)
export const incoming = (p, route) =>
  (1 + p.bag.risk * 0.01) *
  (route === 'curse' ? 1.3 : 1) *
  (has(p, 'heart') ? 1.18 : 1) *
  (has(p, 'stone') ? 0.72 : 1) *
  (has(p, 'greed') ? 1.18 : 1) *
  (has(p, 'furnace') ? 1.2 : 1) *
  (has(p, 'oath') && !p.shield ? 1.11 : 1)
export function outgoing(s, p, e, carried = 1) {
  const d = Math.hypot(p.x - e.x, p.z - e.z)
  const strength = 1 + p.bag.strength / 100
  let bonus = carried * Math.max(1, strength), penalty = Math.min(1, strength)
  for (const id of p.bag.items) {
    let k = 1
    switch (id) {
      case 'heart':
        k *= 1.3
        break
      case 'ghost':
        k *= 0.85
        break
      case 'dice':
        k *= 0.8 + s.roadRand() * 0.5
        break
      case 'wolf':
        k *= s.enemies.some((q) => q !== e && q.hp > 0 && !q.def.prop) ? 0.94 : 1.3
        break
      case 'claw':
        k *= p.hp < p.maxHp / 2 ? 1.3 : 0.96
        break
      case 'pike':
        k *= d >= 3 ? 1.3 : 0.9
        break
      case 'fang':
        k *= d < 2 ? 1.3 : 0.83
        break
      case 'oath':
        if (p.shield) k *= 1.3
        break
      case 'bow':
        k *= e.def.elite || e.def.boss ? 1.3 : 0.92
        break
      case 'coin':
        k *= 1 + Math.min(0.3, 0.05 * Math.floor(p.bag.gold / 10))
        break
      case 'ember':
        k *= 0.88
        break
    }
    if (k > 1) bonus *= k
    else penalty *= k
  }
  return Math.min(1.3, bonus) * penalty
}
// Each offer lists both sides of a transaction. Nothing is deducted before replacement is confirmed.
export const encounters = [
  [
    '血色祭壇',
    '石盞刻著你的名字。',
    { action: '獻上心血', cap: -20, gear: true },
    { action: '飲下誓酒', risk: 15, strength: 16 },
  ],
  [
    '無聲當鋪',
    '掌櫃只收旅人的記憶。',
    { action: '典當舊物', sell: true, gold: 26 },
    { action: '贖回護符', gold: -10, guard: 10 },
  ],
  [
    '黑羽信使',
    '烏鴉帶來兩卷密令。',
    { action: '解讀密令', gold: -14, refine: true },
    { action: '披上鐵羽', guard: 12, step: -5 },
  ],
  [
    '沉船密庫',
    '船艙開始進水。',
    { action: '扛走重箱', step: -8, gear: true },
    { action: '潛入暗艙', gold: 15, risk: 7 },
  ],
  [
    '山神的秤',
    '一端是刀，一端是盾。',
    { action: '取刀', strength: 14, risk: 10 },
    { action: '取盾', strength: -6, guard: 18 },
  ],
  [
    '失落劍塚',
    '斷劍仍在低鳴。',
    { action: '拔出斷劍', cap: -12, strength: 12 },
    { action: '修復古兵', gold: -16, gear: true },
  ],
  [
    '奔雷驛',
    '守門人要你卸下行囊。',
    { action: '卸下刀鞘', strength: -8, step: 15 },
    { action: '租一匹快馬', gold: -8, step: 7 },
  ],
  [
    '流沙書庫',
    '書頁隨著沙漏消失。',
    { action: '封存名字', guard: 16, cap: -15 },
    { action: '讀禁書', risk: 12, refine: true },
  ],
  [
    '盲眼鐵匠',
    '他能熔掉一件舊物。',
    { action: '熔煉裝備', sell: true, strength: 18 },
    { action: '委託鍛造', gold: -12, gear: true },
  ],
  [
    '琥珀牢籠',
    '囚徒許諾報酬。',
    { action: '徒手破牢', risk: 18, gear: true },
    { action: '換取賞金', gold: 12, cap: -8 },
  ],
  [
    '孤狼契書',
    '簽名後便沒有回頭路。',
    { action: '簽下獵約', strength: 20, step: -9 },
    { action: '購買保險', cap: 20, gold: -9 },
  ],
  [
    '逆流瀑布',
    '瀑布倒映著另一條旅途。',
    { action: '潛入倒影', cap: -16, refine: true },
    { action: '撈取沉金', gold: 17, strength: -5 },
  ],
  [
    '冬眠石像',
    '掌心尚有餘溫。',
    { action: '點燃長明燈', gold: -15, guard: 20 },
    { action: '背負石像', cap: 25, step: -6 },
  ],
  [
    '燈船渡口',
    '船夫開出兩種船資。',
    { action: '磨亮刀刃', gold: -10, strength: 8 },
    { action: '涉水強渡', risk: 9, step: 12 },
  ],
  [
    '封印之門',
    '符紙下藏著一把鑰匙。',
    { action: '點亮符印', risk: 10, guard: 22 },
    { action: '撕下金箔', cap: -10, gold: 20 },
  ],
  [
    '月下棋局',
    '落子無悔。',
    { action: '棄車保帥', sell: true, refine: true },
    { action: '退守一角', strength: -5, gold: 10, guard: 10 },
  ],
  [
    '墜星坑',
    '星砂正在冷卻。',
    { action: '帶走星砂', step: -6, refine: true },
    { action: '淬鍊武器', gold: -18, strength: 15 },
  ],
  [
    '鏡中旅人',
    '倒影向你伸手。',
    { action: '相信倒影', gold: -8, risk: 5, gear: true },
    { action: '踏碎鏡面', cap: -8, step: 8 },
  ],
]
function sample(s, list, n = 1) {
  const a = [...list],
    out = []
  while (a.length && out.length < n) out.push(a.splice(Math.floor(s.roadRand() * a.length), 1)[0])
  return out
}
const stats = {
  gold: '旅金',
  strength: '傷害',
  risk: '承傷',
  step: '移速',
  guard: '每關護盾',
  cap: '體力上限',
}
export function terms(t) {
  return Object.keys(stats)
    .filter((k) => t[k])
    .map(
      (k) =>
        stats[k] +
        (t[k] > 0 ? ' +' : ' ') +
        t[k] +
        (['strength', 'risk', 'step'].includes(k) ? '%' : ''),
    )
    .join(' · ')
}
const pass = { key: 'pass', name: '放棄交易', desc: '保留現有資源和裝備。' }
const opts = (title, story, cards) => ({ kind: 'road', title, story, opts: cards, cur: 0 })
function relicCard(id, t = {}) {
  const [name, desc] = relics[id]
  return { key: id, name, desc, gear: id, t }
}
function choices(s, p) {
  const gear = sample(
    s,
    Object.keys(relics).filter((id) => !has(p, id)),
    3,
  )
  if (s.afterPick === 'camp' && s.route === 'omen') {
    const [title, story, ...deals] = s.encounter
    const cards = deals.map((t, i) => {
      // A traveler with no gear or no school can still barter. Show the exact alternative before confirming.
      if (t.sell && !p.bag.items.length) t = { ...t, sell: false, cap: -15, action: '抵押壽命' }
      if (t.refine && !specialPool(p).some((c) => c.kind === 'refine')) {
        const skill = sample(
          s,
          specialPool(p).filter((c) => c.kind === 'path'),
        )[0]
        t = skill ? { ...t, refine: false, skill } : { ...t, refine: false, strength: 12 }
      }
      // Quote only the available benefit and its proportional cost before confirming.
      const full = t.strength > 0 && p.bag.strength >= 30
      if (t.strength > 0 && !full && p.bag.strength + t.strength > 30) {
        const fraction = (30 - p.bag.strength) / t.strength
        t = { ...t, strength: 30 - p.bag.strength }
        for (const stat of ['risk', 'step', 'cap', 'gold']) if (t[stat]) t[stat] = Math.round(t[stat] * fraction)
      }
      const refine = t.refine
        ? sample(
            s,
            learned(p.build).filter((id) => !refined(p.build, id)),
          )[0]
        : null
      const sold = t.sell ? p.bag.items[0] : null
      const info = t.gear
        ? relicCard(gear[i], t)
        : {
            name:
              t.refine && refine != null
                ? PATHS[p.job][refine][0] + '・精修'
                : t.refine
                  ? '精修機會'
                  : t.action,
            t,
          }
      const locked =
        full ? '奇遇增傷已滿' : t.sell && !sold
          ? '需要裝備'
          : t.refine && refine == null
            ? '需要未精修流派'
            : p.bag.gold + (t.gold || 0) < 0
              ? '旅金不足'
              : p.maxHp + (t.cap || 0) < 40
                ? '上限不可低於 40'
                : p.bag.step + (t.step || 0) < -30
                  ? '移速代價過高'
                  : ''
      if (t.skill)
        return {
          key: 'deal' + i,
          name: t.action + '・' + t.skill.name,
          t,
          locked,
          desc: terms(t) + ' ／ 學得流派：' + t.skill.desc,
        }
      return {
        ...info,
        name: t.refine || t.gear ? t.action + '・' + info.name : info.name,
        key: 'deal' + i,
        refine,
        sold,
        locked,
        desc: [
          sold ? '交出 ' + relics[sold][0] : '',
          terms(t),
          info.desc,
          refine != null ? PATHS[p.job][refine][2] : '',
        ]
          .filter(Boolean)
          .join(' ／ '),
      }
    })
    return opts(title, story, [pass, ...cards])
  }
  const cost = s.afterPick === 'camp' && s.route === 'bazaar' ? 12 : 0
  return opts(
    cost ? '夜市商人' : '傳說遺物',
    cost ? '任選一件，需付 12 旅金。' : '任選一件，滿三件時需指定替換。',
    [
      pass,
      ...gear.map((id) => ({
        ...relicCard(id, { gold: -cost }),
        locked: p.bag.gold < cost ? '旅金不足' : '',
      })),
    ],
  )
}
function open(s, kind, make) {
  s.phase = 'levelup'
  s.afterPick = kind
  s.pt = 0
  s.roundId = (s.roundId || 0) + 1
  for (const p of s.players.values()) {
    p.navSeen = 0
    p.seenA = p.input.a
    p.vote = null
    p.pick = make(p)
  }
}
export function fork(s) {
  const pool = (ids) => {
    const fresh = ids.filter((id) => id !== s.route)
    return sample(s, fresh.length ? fresh : ids)[0]
  }
  const ids = [
    pool(['omen', 'bazaar', 'curse']),
    pool(['hunt', 'vault', 'shrine', 'siege']),
    pool(['battle', 'elite']),
  ]
  const cards = sample(s, ids, 3).map((key) => ({ key, name: routes[key][0], desc: routes[key][1] }))
  s.route = null
  s.mission = {}
  open(s, 'fork', () => opts('選擇岔路', '全隊投票，票數相同時隨機決定。每條路都會推進一小關。', cards))
}
export function decide(s, p, o) {
  if (o.locked) return false
  if (s.afterPick === 'fork') p.vote = o.key
  else if (o.key !== 'pass') {
    if (o.gear && p.bag.items.length === 3 && !o.replace) {
      p.pick = opts('替換裝備', o.name + ' ／ ' + o.desc, [
        pass,
        ...p.bag.items.map((id) => ({
          ...o,
          key: id,
          name: '卸下 ' + relics[id][0],
          desc: relics[id][1],
          replace: id,
        })),
      ])
      s.pt = 0
      return true
    }
    const { t } = o
    for (const k of ['gold', 'strength', 'step', 'risk', 'guard']) p.bag[k] += t[k] || 0
    p.maxHp += t.cap || 0
    p.hp = Math.min(p.hp, p.maxHp)
    if (o.sold || o.replace) p.bag.items = p.bag.items.filter((id) => id !== (o.sold || o.replace))
    if (t.skill) applyChoice(p, [], t.skill)
    if (o.gear) p.bag.items.push(o.gear)
    if (o.refine != null) p.build.refined.push(o.refine)
    s.emit({ k: 'picked', id: p.id, key: o.key, name: o.name })
  }
  p.pick = null
  return true
}
export function finish(s) {
  if (s.afterPick === 'reward') return s.afterClear()
  if (s.afterPick === 'fork') {
    const votes = [...s.players.values()].map((p) => p.vote).filter(Boolean)
    const score = (id) => votes.filter((v) => v === id).length
    const top = Math.max(...votes.map(score))
    s.route = sample(s, new Set(votes.filter((id) => score(id) === top)))[0] || 'battle'
    if (s.route === 'omen') {
      if (!s.deck.length) s.deck = sample(s, encounters, encounters.length)
      s.encounter = s.deck.pop()
    }
    if (['omen', 'bazaar', 'curse'].includes(s.route)) return open(s, 'camp', (p) => choices(s, p))
  }
  s.beginStage()
}
export function rewards(s) {
  const r = s.route,
    m = s.mission
  for (const p of s.players.values())
    p.bag.gold += 8 + (has(p, 'greed') ? 8 : 0) + (r === 'battle' ? 10 : r === 'vault' && m.won ? 22 : 0)
  s.prize = r === 'elite' || r === 'siege' || (r === 'hunt' && m.won) || (r === 'shrine' && m.fire > 0)
}
export function award(s) {
  if (!s.prize) return false
  s.prize = false
  open(s, 'reward', (p) => choices(s, p))
  return true
}
export function missionTick(s, dt) {
  const m = s.mission
  if (s.route === 'hunt' && s.pt <= 18 && !s.enemies.some((e) => e.id === m.target && e.hp > 0))
    m.won = true
  if (
    s.route === 'vault' &&
    s.pt <= 20 &&
    !s.enemies.some((e) => ['jar', 'crate'].includes(e.type) && e.hp > 0)
  )
    m.won = true
  if (
    s.route === 'shrine' &&
    m.fire > 0 &&
    s.enemies.some((e) => !e.def.prop && e.hp > 0 && Math.hypot(e.x - m.x, e.z - m.z) < 1.8)
  )
    m.fire = Math.max(0, m.fire - dt)
  if (s.route === 'siege') {
    if (s.pt >= 60) {
      s.enemies = []
      s.gap = 1
      s.wave = s.realm.stages[s.stage].waves.length - 1
    } else if (s.pt >= m.next) {
      m.next += 10
      if (s.enemies.filter((e) => !e.def.prop).length < 12) s.spawnWave(0, true)
    }
  }
}
export function objective(s) {
  const m = s.mission
  if (!s.route) return ''
  const left = (n) => Math.max(0, Math.ceil(n - s.pt)) + ' 秒'
  const msg = m.won
    ? '任務達成'
    : s.route === 'hunt'
      ? left(18)
      : s.route === 'vault'
        ? left(20)
        : s.route === 'siege'
          ? left(60)
          : s.route === 'shrine'
            ? '燈火 ' + Math.ceil(m.fire) + ' / 12'
            : ''
  return routes[s.route][0] + '　' + msg
}
