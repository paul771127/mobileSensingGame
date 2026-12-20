// 結算卡只讀畫面資料，重畫與購物都不會重新發點。
import { emblem } from './maple-ui.js'
import { SHOP, PERK_KEYS, JOB_COST, priceOf } from './meta.js'

export function progressCard(profile, gained, pending, saved = true) {
  const costs = PERK_KEYS.map(key => ({ name: SHOP[key].name, price: priceOf(profile, key) }))
    .filter(item => item.price != null)
  const job = Object.keys(JOB_COST).find(id => !profile.jobs.includes(Number(id)))
  if (job) costs.push({ name: '新職業', price: JOB_COST[job] })
  costs.sort((a,b) => a.price - b.price)
  const affordable = costs.filter(item => item.price <= profile.points)
  const goal = costs[affordable.length]
  const ready = affordable.at(-1)
  const text = ready ? '可購買' + ready.name : ''
  const target = goal ? '再 ' + (goal.price - profile.points) + ' 點可購買' + goal.name : ''
  return `<span class="rekindle">
    <span class="earnings">${emblem('points')}<b>本戰 +${gained} 點</b><span>持有 ${profile.points} 點</span></span>
    ${goal ? `<progress value="${profile.points}" max="${goal.price}" aria-label="${goal.name}"></progress>` : ''}
    <span>${[text, target].filter(Boolean).join('　·　') || '商店已全部解鎖'}</span>
    ${pending ? `<strong>重試前可選 ${pending} 次強化</strong>` : ''}
    ${saved ? '' : '<strong>瀏覽器無法存檔，點數僅保留至關閉頁面。</strong>'}
  </span>`
}

// 讀取現有快照，說明落敗後保留與不保留的內容（沒有原關重試）。
export function retrySummary(state, player, boss) {
  const fight = boss
    ? '首領剩餘體力 ' + Math.ceil(100 * boss.hp / boss.maxHp) + '%'
    : '第 ' + (state.wave + 1) + '／' + state.waves + ' 波'
  const growth = player ? 'Lv.' + player.level + '　經驗 ' + player.xp + '／' + player.need : ''
  return `<span class="rekindle">
    <span class="earnings">${emblem('sprout')}<b>${fight}</b></span>
    ${player ? `<progress value="${player.xp}" max="${player.need}" aria-label="升級進度"></progress><strong>${growth}</strong>` : ''}
    <span>旅途到此結束，點數與商店物品保留</span>
    <span>開新旅途會重新抽選，等級回到 1</span>
  </span>`
}
