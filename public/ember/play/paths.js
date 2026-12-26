// Cards are paired with the normal upgrade roll. The server owns the choices.
// Each row follows JOB order. Acquisition order defines the attack rotation.
export const PATHS = [
  [
    ['月輪', '迴旋斬掃過整圈，單刀傷害減少 10%', '圓斬半徑再延伸 0.65 公尺'],
    ['斷浪', '只斬正前方 110°，傷害提高 30%', '斬距延伸 1 公尺，擅長隔空截擊'],
    ['踏影', '閃身結束時向周圍 1.8 公尺斬出 14 傷害', '影斬擴至 2.4 公尺並造成 24 傷害'],
  ],
  [
    ['地心', '震波將雜兵拉向落點，方便追擊', '吸引半徑增加 0.8 公尺，牽引更強'],
    ['碎岳', '震波縮小 0.18 公尺，落錘傷害提高 30%', '落點中心 0.65 公尺內再加 26 傷害'],
    ['熔爐', '每次落錘留下 1.5 秒火場', '火場擴大 0.5 公尺，延長至 3 秒'],
  ],
  [
    ['星雨', '扇形發射三彈，每彈直擊與濺射各保留 52%', '再添兩顆外側星彈'],
    ['孤星', '濺射傷害減半，直擊提高 30%', '擊中菁英與首領再加 22 傷害'],
    ['星雲', '星爆半徑增加 1 公尺，直擊減少 15%', '星爆向中心牽引雜兵，濺射傷害加倍'],
  ],
  [
    ['穿楊', '突刺延長 1.5 公尺，槍身寬度減半', '距離超過 2 公尺再加 22 傷害'],
    ['橫掃', '改為寬幅短刺，左右各加 0.85 公尺，射程減 0.65', '命中可使一般敵人硬直 0.65 秒'],
    ['背水', '取消踏步，近身 1.5 公尺內加 18 傷害', '出槍時向四周震出 12 傷害'],
  ],
  [
    ['剪影', '兩刀都命中同一敵人時額外加 14 傷害', '雙中時獲得 3 點護盾'],
    ['花旋', '第二刀掃過整圈，失去雙中加傷', '兩刀皆掃整圈，斬距加 0.45 公尺'],
    ['飛燕', '第二刀改為向前投出一支穿透兩人的飛刀', '第二刀改投三支飛刀'],
  ],
  [
    ['護心', '每兩響賦予附近旅人護盾，音波傷害減少 10%', '每次護盾額外增加 5 點'],
    ['寂雷', '放棄護盾，第三次有效鐘聲再震出 38 傷害', '雷震改為每兩次有效鐘聲發動'],
    ['引魂', '鐘聲範圍增加 0.8 公尺，將雜兵拉向自己', '貼身 1.5 公尺內加 20 傷害'],
  ],
  [
    ['破城', '推距加倍，撞牆加 25 傷害，對不可推動者加一半', '撞牆時震傷周圍敵人 24 點'],
    ['寸勁', '不再擊退，對第一個目標加 19 傷害', '拳頭命中時加速移動 1.5 秒'],
    ['隔山', '拳頭接觸時同步發出 3 公尺拳風，造成 13 傷害', '拳風延伸到 5 公尺並造成 22 傷害'],
  ],
  [
    ['風眼', '扇風改為向四周擴散，射程減 1.3 公尺', '環風將雜兵拉向自己'],
    ['裂空', '風刃縮至 56°，射程加 2 公尺，傷害提高 30%', '風刃擊退力加倍'],
    ['折扇', '同時向前後方展開風刃，各保留 90% 傷害', '前後方風刃各擴至 130°'],
  ],
  [
    ['長虹', '箭穿整排，後續目標也承受完整首擊傷害', '射程加 3 公尺，每穿過一敵再加 9 傷害'],
    ['雀羽', '三箭散射，每箭傷害 60%，不再穿透', '再添兩支外側箭'],
    ['火矢', '箭只中一人，命中留下 1.5 秒火場', '火場擴大並延長至 3 秒'],
  ],
  [
    ['反照', '正面格擋時反震周圍敵人 22 傷害', '格擋改為抵消 80% 傷害'],
    ['壁壘', '舉盾時可擋所有方向，仍無法擋地面技', '成功格擋額外獲得 8 點護盾'],
    ['日蝕', '盾擊改為環擊，失去格擋後的加重傷害', '環擊半徑加 0.65 公尺並擊退雜兵'],
  ],
  [
    ['爆燃', '落瓶即爆，取消持續燃燒，直擊傷害加 28', '爆炸半徑再加 0.9 公尺'],
    ['焦土', '火場半徑加 0.65 公尺，持續加 2 秒，直擊減半', '燃燒每跳傷害加倍'],
    ['焰渦', '火場持續牽引雜兵，燃燒傷害減半', '牽引力加倍'],
  ],
  [
    ['遠月', '輪刃去程多飛 2 公尺，去程加 10 傷害', '去程命中半徑加 0.35 公尺'],
    ['歸潮', '回程額外加 18 傷害，去程傷害減半', '回程將雜兵向旅人拉近'],
    ['輪舞', '輪刃縮短 1 公尺，接住時環斬 16 傷害', '環斬擴至 2.6 公尺並造成 26 傷害'],
  ],
]
export const GIFTS = {
  haste: ['逐風', '攻擊連續命中兩次，移動加速 2 秒'],
  evade: ['流雲', '每次有效出招使種族大招冷卻減少 0.25 秒'],
  thorn: ['荊棘', '受傷時向周圍 2 公尺反擊 14 傷害'],
  mend: ['鏡衣', '完美閃避獲得最大體力 10% 的護盾'],
  hunt: ['追獵', '對體力低於三成的敵人增傷 30%'],
  gamble: ['孤注', '造成傷害提高 30%，承受傷害也提高 15%'],
  shelter: ['結界', '每關開始帶著 20 點護盾，持續 30 秒'],
  blaze: ['燎原', '閃身時在原地留下 2 秒火場'],
  rush: ['先鋒', '對滿血敵人增傷 30%'],
}
export const MASTERY = {
  deep: ['精修', ''],
  riposte: ['返刃', '完美閃避時對周圍 3 公尺反擊 42 傷害'],
  rhythm: ['疊浪', '連續三次出招命中，第三次在身旁震出 26 傷害'],
}

// One randomly chosen school may be scarce this journey. Even the final
// unlearned card still rolls eligibility when the other pools run dry.
export const newBuild = (random) => ({
  scarce: random ? Math.floor(random() * 5) : -1,
  path: null,
  extra: [],
  refined: [],
  mastery: null,
  gifts: [],
})
export const learned = (b) => (b.path == null ? [] : [b.path, ...(b.extra || [])])
export const refined = (b, id) => b.refined?.includes(id) || (b.mastery === 'deep' && b.path === id)
export function nextPath(p) {
  const ids = learned(p.build)
  return ids.length ? ids[(ids.indexOf(p.lastPath) + 1) % ids.length] : null
}
export function buildNames(p) {
  const b = p.build
  if (!b) return []
  return [
    ...learned(b).map((id) => PATHS[p.job][id][0] + (refined(b, id) ? '✦' : '')),
    ...(b.mastery ? [MASTERY[b.mastery][0]] : []),
    ...b.gifts.map((k) => GIFTS[k][0]),
  ]
}

export const SPECIAL_CHANCE = 0.5
export const MAX_GIFTS = 3
export function specialPool(p) {
  const b = p.build,
    pool = [],
    ids = learned(b)
  PATHS[p.job].forEach(([name, desc, next], id) => {
    if (!ids.includes(id)) pool.push({ kind: 'path', id, name, desc, next })
    else if (!refined(b, id)) pool.push({ kind: 'refine', id, name: name + '・精修', desc: next })
  })
  if (!b.mastery)
    for (const [id, [name, desc]] of Object.entries(MASTERY)) {
      if (id !== 'deep') pool.push({ kind: 'mastery', id, name, desc })
    }
  if (b.gifts.length < MAX_GIFTS)
    for (const [id, [name, desc]] of Object.entries(GIFTS)) {
      if (!b.gifts.includes(id)) pool.push({ kind: 'gift', id, name, desc })
    }
  return pool
}
// Independent rolls, weighted towards learning a move. No guaranteed set.
export function attachChoices(p, opts, rand) {
  const eligible = specialPool(p).filter((c) => c.id !== p.build.scarce || rand() < 0.04)
  const schools = eligible.filter((c) => c.kind === 'path')
  const pool = schools.length > 1 && rand() < 0.35 ? schools : eligible
  for (const o of opts) {
    if (!pool.length || rand() >= SPECIAL_CHANCE) continue
    const weight = (c) => (c.kind === 'path' ? 3 : c.kind === 'refine' ? 2 : 1)
    let roll = rand() * pool.reduce((n, c) => n + weight(c), 0)
    o.choice = pool.splice(
      pool.findIndex((c) => (roll -= weight(c)) < 0),
      1,
    )[0]
  }
}
export function applyChoice(p, opts, choice) {
  if (!choice) return
  const { kind, id } = choice,
    b = p.build
  if (!specialPool(p).some((c) => c.kind === kind && c.id === id)) return
  if (kind === 'gift') b.gifts.push(id)
  else if (kind === 'refine') (b.refined ??= []).push(id)
  else if (kind === 'path' && b.path != null) (b.extra ??= []).push(id)
  else b[kind] = id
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
  const ids = learned(p.build)
  if (o.choice?.kind === 'path') ids.push(o.choice.id)
  return [...new Set(ids.map((id) => replacements[p.job + ':' + id] || o.desc))].join(' ／ ') || o.desc
}
