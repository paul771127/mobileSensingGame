import { SKILLS } from '../legacy/skills.js'
import { DUP, TIERS, levelOf } from '../legacy/altar.js'
import { score } from './sound.js'

export function cards(results, before) {
  const levels = new Map()
  return results.map((r) => {
    const { id, level, tier, isNew, sand } = r,
      prev = levels.get(id) ?? levelOf(before[id] || 0)
    levels.set(id, level)
    const xp = isNew ? 0 : DUP[tier] - sand
    const up = level > prev
    return {
      ...r,
      prev,
      up,
      label: isNew ? '初次喚醒' : up ? 'Lv.' + prev + ' → ' + level : 'Lv.' + level,
      detail: [xp ? '經驗 +' + xp : '', sand ? '燼砂 +' + sand : ''].filter(Boolean).join(' · '),
    }
  })
}
const palette = ['#b9efde', '#63cfff', '#df9eff', '#ffce53']
const ornament = Array.from(
  { length: 16 },
  (_, i) =>
    '<path transform="rotate(' +
    i * 22.5 +
    ')" d="M0 -210 Q28 -192 0 -121 Q-28 -192 0 -210 L6 -223 L0 -232 L-6 -223 Z M0 -180 L0 -203"/>',
).join('')
export function ritual(results, before = {}) {
  if (document.querySelector('.ritual[open]') || !results.length) return
  const list = cards(results, before),
    many = list.length > 1
  const music = score('altar'),
    d = document.createElement('dialog')
  const highest = Math.max(...list.map((r) => r.tier))
  d.className = 'ritual' + (many ? ' many' : '')
  d.style.setProperty('--lit', palette[highest])
  d.setAttribute('aria-label', '燼之祭壇 · 喚醒記憶')
  d.innerHTML = `<svg viewBox="-240 -240 480 480" class="seal" aria-hidden="true"><g stroke="currentColor" fill="none"><circle r="116"/><circle r="213"/><circle r="237" stroke-dasharray="2 8"/>${ornament}</g></svg>
 <header>燼 之 祭 壇 <b>記憶凝聚中</b></header>
 <section>${list
   .map(
     (
       r,
       i,
     ) => `<article style="--c:${palette[r.tier]};--delay:${0.6 + i * 0.17}s" class="rank${r.tier}${r.up ? ' raised' : ''}">
 <small>${'✦'.repeat(r.tier + 1)}　${TIERS[r.tier]}</small>
 <img alt="" src="${new URL('../legacy/icons/' + String(r.id).padStart(3, '0') + '.svg', import.meta.url)}">
 <strong>${SKILLS[r.id].name}</strong>
 <b>${r.label}</b><small>${r.detail}</small></article>`,
   )
   .join('')}</section>
 <footer><div></div><button autofocus>略過演出</button></footer>`
  document.body.append(d)
  for (let i = 0; i < 56; i++) {
    const spark = document.createElement('i')
    spark.style.cssText =
      '--x:' +
      Math.random() * 100 +
      '%;--t:' +
      (1.8 + Math.random() * 3) +
      's;animation-delay:-' +
      Math.random() * 5 +
      's'
    d.append(spark)
  }
  d.showModal()
  const timers = [],
    btn = d.querySelector('button')
  let done = false
  function clear() {
    timers.forEach(clearTimeout)
  }
  const after = (ms, fn) => timers.push(setTimeout(fn, ms))
  function finish() {
    if (done) return
    done = true
    clear()
    d.classList.add('shown')
    d.querySelector('header b').textContent = list.some((r) => r.up)
      ? '記憶昇華'
      : highest === 3
        ? '傳說甦醒'
        : '火種歸來'
    if (!many) {
      const { id, level, up, prev } = list[0],
        s = SKILLS[id]
      const compare = (lines) =>
        up && lines[prev - 1] !== lines[level - 1]
          ? lines[prev - 1] + ' → ' + lines[level - 1]
          : lines[level - 1]
      d.querySelector('footer div').textContent =
        compare(s.text) + (s.cost[level - 1] ? '　代價 ' + compare(s.cost) : '')
    }
    btn.textContent = '收下'
  }
  btn.onclick = () => (done ? d.close() : finish())
  d.onclose = () => {
    clear()
    music.close()
    d.remove()
  }
  music.cue('open')
  list.forEach((r, i) =>
    after(860 + i * 170, () => {
      music.cue('flip', 0.86 + i * 0.041, many ? 0.25 : 0.56)
      if (r.tier === 3) music.cue('legend', 1, 0.5)
      if (r.up) music.cue('level', 0.9 + 0.045 * r.level, many ? 0.32 : 0.74)
    }),
  )
  after(1650 + (list.length - 1) * 170, finish)
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) finish()
  return d
}
