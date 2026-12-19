// Cards are paired with the normal upgrade roll. The server owns the choices.
// Each row follows JOB order. Columns are exclusive for the entire journey.
export const PATHS = [
  [
    ['月輪', '迴旋斬掃過整圈，單刀傷害減少 10%', '圓斬半徑再延伸 0.65 公尺'],
    ['斷浪', '只斬正前方 80°，傷害提高 55%', '斬距延伸 1 公尺，擅長隔空截擊'],
    ['踏影', '閃身結束時向周圍 1.8 公尺斬出 14 傷害', '影斬擴至 2.4 公尺並造成 24 傷害'],
  ],
  [
    ['地心', '震波將雜兵拉向落點，方便追擊', '吸引半徑增加 0.8 公尺，牽引更強'],
    ['碎岳', '震波縮小 0.35 公尺，落錘傷害提高 60%', '落點中心 0.65 公尺內再加 26 傷害'],
    ['熔爐', '每次落錘留下 1.5 秒火場', '火場擴大 0.5 公尺，延長至 3 秒'],
  ],
  [
    ['星雨', '扇形發射三彈，每彈直擊與濺射各保留 52%', '再添兩顆外側星彈'],
    ['孤星', '捨棄濺射，直擊提高 65%', '擊中菁英與首領再加 22 傷害'],
    ['星雲', '星爆半徑增加 1 公尺，直擊減少 15%', '星爆向中心牽引雜兵，濺射傷害加倍'],
  ],
  [
    ['穿楊', '突刺延長 1.5 公尺，槍身寬度減半', '距離超過 2 公尺再加 22 傷害'],
    ['橫掃', '改為寬幅短刺，左右各加 0.85 公尺，射程減 0.65', '命中可使一般敵人硬直 0.65 秒'],
    ['背水', '取消踏步，近身 1.5 公尺內加 18 傷害', '出槍時向四周震出 12 傷害'],
  ],
  [
    ['剪影', '兩刀都命中同一敵人時額外加 14 傷害', '雙中時回復 3 體力'],
    ['花旋', '第二刀掃過整圈，失去雙中加傷', '兩刀皆掃整圈，斬距加 0.45 公尺'],
    ['飛燕', '第二刀改為向前投出一支穿透兩人的飛刀', '第二刀改投三支飛刀'],
  ],
  [
    ['長生', '每兩響回復一次，音波傷害減少 10%', '每次回復額外治療 5 體力'],
    ['寂雷', '放棄治療，第三次有效鐘聲再震出 38 傷害', '雷震改為每兩次有效鐘聲發動'],
    ['引魂', '鐘聲範圍增加 0.8 公尺，將雜兵拉向自己', '貼身 1.5 公尺內加 20 傷害'],
  ],
  [
    ['破城', '推距加倍，撞牆加 25 傷害，對不可推動者加一半', '撞牆時震傷周圍敵人 24 點'],
    ['寸勁', '不再擊退，對第一個目標加 19 傷害', '拳頭命中時加速移動 1.5 秒'],
    ['隔山', '拳頭接觸時同步發出 3 公尺拳風，造成 13 傷害', '拳風延伸到 5 公尺並造成 22 傷害'],
  ],
  [
    ['風眼', '扇風改為向四周擴散，射程減 1.3 公尺', '環風將雜兵拉向自己'],
    ['裂空', '風刃縮至 38°，射程加 2 公尺，傷害提高 60%', '風刃擊退力加倍'],
    ['折扇', '同時向前後方展開風刃，各保留 90% 傷害', '前後方風刃各擴至 130°'],
  ],
  [
    ['長虹', '箭穿整排，後續目標也承受完整首擊傷害', '射程加 3 公尺，每穿過一敵再加 9 傷害'],
    ['雀羽', '三箭散射，每箭傷害 60%，不再穿透', '再添兩支外側箭'],
    ['火矢', '箭只中一人，命中留下 1.5 秒火場', '火場擴大並延長至 3 秒'],
  ],
  [
    ['反照', '正面格擋時反震周圍敵人 22 傷害', '格擋改為抵消 80% 傷害'],
    ['壁壘', '舉盾時可擋所有方向，仍無法擋地面技', '成功格擋額外回復 8 體力'],
    ['日蝕', '盾擊改為環擊，失去格擋後的加重傷害', '環擊半徑加 0.65 公尺並擊退雜兵'],
  ],
  [
    ['爆燃', '落瓶即爆，取消持續燃燒，直擊傷害加 28', '爆炸半徑再加 0.9 公尺'],
    ['焦土', '火場半徑加 0.65 公尺，持續加 2 秒，直擊減半', '燃燒每跳傷害加倍'],
    ['暖泉', '火場每秒治療圈內旅人 3 體力，燃燒傷害減半', '每秒治療提升至 6 體力'],
  ],
  [
    ['遠月', '輪刃去程多飛 2 公尺，去程加 10 傷害', '去程命中半徑加 0.35 公尺'],
    ['歸潮', '回程額外加 18 傷害，去程傷害減半', '回程將雜兵向旅人拉近'],
    ['輪舞', '輪刃縮短 1 公尺，接住時環斬 16 傷害', '環斬擴至 2.6 公尺並造成 26 傷害'],
  ],
]
export const GIFTS = {
  haste: ['逐風', '攻擊連續命中兩次，移動加速 2 秒'],
  evade: ['流雲', '每次有效出招使閃身冷卻減少 0.25 秒'],
  thorn: ['荊棘', '受傷時向周圍 2 公尺反擊 14 傷害'],
  mend: ['春雨', '完美閃避回復最大體力的 10%'],
  hunt: ['追獵', '對體力低於三成的敵人增傷 40%'],
  gamble: ['孤注', '造成傷害提高 30%，承受傷害也提高 15%'],
  shelter: ['結界', '每關開始帶著 20 點護盾，持續 30 秒'],
  blaze: ['燎原', '閃身時在原地留下 2 秒火場'],
  rush: ['先鋒', '對滿血敵人增傷 50%'],
}
export const MASTERY = {
  deep: ['精修', ''],
  riposte: ['返刃', '完美閃避時對周圍 3 公尺反擊 42 傷害'],
  rhythm: ['疊浪', '連續三次出招命中，第三次在身旁震出 26 傷害'],
}
export const newBuild = () => ({ path: null, mastery: null, gifts: [], passed: [] })
export function buildNames(p) {
  const b = p.build
  if (!b) return []
  return [
    ...(b.path != null ? [PATHS[p.job][b.path][0]] : []),
    ...(b.mastery ? [MASTERY[b.mastery][0]] : []),
    ...b.gifts.map((key) => GIFTS[key][0]),
  ]
}

// 特殊卡（流派、專精、奇遇）全憑隨機：每次強化的每張卡各有 SPECIAL_CHANCE 的機率附帶一張，
// 沒有「第幾次一定出現什麼」的排程，也不保證出現；沒選的之後還可能再抽到。
// 仍然成立的限制：流派一趟只能有一條、專精一個、奇遇最多 MAX_GIFTS 個；精修要先有流派才會出現。
export const SPECIAL_CHANCE = 0.4
export const MAX_GIFTS = 3
export function specialPool(p) {
  const b = p.build, pool = []
  if (b.path == null) PATHS[p.job].forEach(([name, desc, next], id) => pool.push({ kind: 'path', id, name, desc, next }))
  if (!b.mastery) for (const [id, [name, desc]] of Object.entries(MASTERY)) {
    if (id !== 'deep') pool.push({ kind: 'mastery', id, name, desc })
    else if (b.path != null) { const path = PATHS[p.job][b.path]; pool.push({ kind: 'mastery', id, name: path[0] + '・精修', desc: path[2] }) }
  }
  if (b.gifts.length < MAX_GIFTS) for (const [id, [name, desc]] of Object.entries(GIFTS)) {
    if (!b.gifts.includes(id)) pool.push({ kind: 'gift', id, name, desc })
  }
  return pool
}
export function attachChoices(p, opts, rand) {
  const pool = specialPool(p)
  for (const o of opts) {
    if (!pool.length || rand() >= SPECIAL_CHANCE) continue
    o.choice = pool.splice(Math.floor(rand() * pool.length), 1)[0]
  }
}
export function applyChoice(p, opts, choice) {
  if (!choice) return
  if (choice.kind === 'gift') { if (!p.build.gifts.includes(choice.id) && p.build.gifts.length < MAX_GIFTS) p.build.gifts.push(choice.id) }
  else if (p.build[choice.kind] == null) p.build[choice.kind] = choice.id
}

// Replace bonuses that would be lost when a path removes part of a skill.
const replacements = {
  '2:1': '孤星直擊 +6',
  '4:1': '每刀傷害 +2',
  '4:2': '飛刀首擊 +3',
  '5:1': '雷震傷害 +8',
  '6:1': '寸勁傷害 +4',
  '8:0': '每箭基礎傷害 +3',
  '8:1': '散射每支箭傷害 +2',
  '8:2': '火矢命中傷害 +4',
  '9:2': '環擊傷害 +4',
  '10:0': '爆燃傷害 +6',
}
export function techText(p, o) {
  const path = o.choice?.kind === 'path' ? o.choice.id : p.build.path
  return replacements[p.job + ':' + path] || o.desc
}
