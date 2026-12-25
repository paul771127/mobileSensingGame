import { ritual } from './story/ritual.js'
// 燼之祭壇的畫面：指定職業抽選、收藏與升級、燼砂兌換、各種族職業組合的配裝。
// 規則都在 legacy/altar.js，這裡只畫畫面並把結果交回 play.js 存檔與同步。
import { RACES, JOBS } from './sim.js'
import { SKILLS, MOVES } from './legacy/skills.js'
import { COST, TIERS, STEPS, SAND_PER, EPIC_PITY, LEGEND_PITY, levelOf, pull, refine, setSlot } from './legacy/altar.js'
import { pick } from './legacy/rules.js'
import { kitOf } from './legacy/altar.js'

const $ = (id) => document.getElementById(id)
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const icon = (id) => `<img class="lgIcon" alt="" src="legacy/icons/${String(id).padStart(3, '0')}.svg">`
export const skillIcon = icon
// getProfile：目前的存檔；changed：資料變了（存檔、同步到模擬或伺服器、重畫點數）
export function altarUi(getProfile, changed) {
  let job = 0, race = -1, last = []
  function draw(msg = '') {
    const profile = getProfile(), a = profile.altar, kit = kitOf(a)
    $('altarMsg').textContent = msg
    $('altarInfo').innerHTML = `持有 <b>${profile.points}</b> 點　燼砂 <b>${a.sand}</b>　距史詩保底 ${EPIC_PITY - a.epic} 抽、傳說保底 ${LEGEND_PITY - a.legend} 抽`
    $('altarJobs').innerHTML = JOBS.map((n, j) => `<button data-job="${j}" class="${j === job ? 'go' : ''}">${n}<small>${SKILLS.filter((s) => s.job === j && s.id in a.own).length}/10</small></button>`).join('')
    $('altarRace').innerHTML = `<option value="-1">配裝對象：所有種族</option>` + RACES.map((n, r) => `<option value="${r}" ${r === race ? 'selected' : ''}>配裝對象：${n}</option>`).join('')
    $('altarOne').textContent = `抽 1 次（${COST.one} 點）`; $('altarOne').disabled = profile.points < COST.one
    $('altarTen').textContent = `抽 10 次（${COST.ten} 點）`; $('altarTen').disabled = profile.points < COST.ten
    $('altarGot').innerHTML = last.map((r) => `<span class="tier${r.tier}">${icon(r.id)}${esc(SKILLS[r.id].name)}<small>${r.isNew ? '新取得' : r.sand ? `滿級 · 燼砂 +${r.sand}` : `Lv.${r.level}`}</small></span>`).join('')
    const worn = (id) => { const rs = RACES.map((_, r) => r).filter((r) => pick(kit, r, job)?.id === id); return rs.length === 8 ? '所有種族' : rs.map((r) => RACES[r]).join('、') }
    $('altarList').innerHTML = SKILLS.filter((s) => s.job === job).map((s) => {
      const own = s.id in a.own, xp = a.own[s.id] || 0, lv = own ? levelOf(xp) : 1, on = own ? worn(s.id) : ''
      const next = STEPS[lv - 1]
      return `<div class="item lg tier${s.tier} ${own ? '' : 'none'}"><b>${icon(s.id)}${esc(s.name)}</b>
        <i>${TIERS[s.tier]} · ${s.path} · ${s.active ? '主動　' + MOVES[s.move] : '被動'} · 冷卻 ${s.cd} 秒${own ? ` · Lv.${lv}${next ? `（${xp}/${next}）` : '（滿級）'}` : ' · 未取得'}</i>
        <span>${esc(s.text[lv - 1])}${s.cost[lv - 1] ? `<em>代價：${esc(s.cost[lv - 1])}</em>` : ''}</span>
        ${on ? `<small class="worn">已裝備：${on}</small>` : ''}
        <div class="row">${own ? `<button data-equip="${s.id}">裝備</button>` : ''}${own && lv < 5 ? `<button data-refine="${s.id}" ${a.sand < SAND_PER ? 'disabled' : ''}>燼砂升級（${SAND_PER}）</button>` : ''}<a href="legacy.html?id=${s.id}&lv=${lv}" target="_blank" rel="noopener">演出 ↗</a></div></div>`
    }).join('')
  }
  const act = (r, ok) => { if (r.ok) changed(); draw(r.ok ? ok : r.why) }
  $('altarJobs').addEventListener('click', (e) => { const b = e.target.closest('[data-job]'); if (b) { job = Number(b.dataset.job); last = []; draw() } })
  $('altarRace').onchange = () => { race = Number($('altarRace').value) }
  for (const [id, n] of [['altarOne', 1], ['altarTen', 10]]) $(id).onclick = () => {
    const before = { ...getProfile().altar.own }
    const r = pull(getProfile(), job, n)
    if (r.ok) { last = r.results }
    act(r, `抽了 ${n} 次`)
    if (r.ok) ritual(r.results, before)
  }
  $('altarList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-equip],[data-refine]')
    if (!b) return
    const profile = getProfile()
    if (b.dataset.refine) {
      const before = { ...profile.altar.own }
      const r = refine(profile, Number(b.dataset.refine))
      if (r.ok) last = [r.result]
      act(r, `「${SKILLS[b.dataset.refine].name}」獲得一份重複`)
      if (r.ok) ritual(last, before)
      return
    }
    const id = Number(b.dataset.equip)
    let r = { ok: true }
    for (const t of race < 0 ? RACES.map((_, i) => i) : [race]) r = setSlot(profile, t, job, id)
    act(r, `${race < 0 ? '所有種族' : RACES[race]}的${JOBS[job]}裝上「${SKILLS[id].name}」，下一趟旅途生效`)
  })
  return { draw }
}
