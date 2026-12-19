import { EmberSim, JOBS, xpNeed } from './sim.js'
import { buildNames } from './paths.js'
import { emblem } from './maple-ui.js'

const $ = (id) => document.getElementById(id)
let sim, p
JOBS.forEach((job, i) => $('job').add(new Option(job, i)))
$('job').value = 8
function reset() {
  sim = new EmberSim({ manualPicks: true })
  p = sim.addPlayer('demo')
  sim.startJourney()
  p.race = 0
  p.job = Number($('job').value)
  $('history').replaceChildren()
  draw()
}
function draw() {
  const n = p.level
  $('trail').textContent = [JOBS[p.job], ...buildNames(p)].join('　›　')
  $('cards').replaceChildren()
  if (n > 12) {
    $('title').textContent = '流派成形'
    $('note').textContent = '實戰中仍能繼續升級。可以換職業，或重新抽卡試另一條路線。'
    return
  }
  sim.gainXp(p, xpNeed(n))
  sim.startPicks('advance')
  const kinds = { path: '流派', mastery: '專精', gift: '奇遇' }
  const seen = [...new Set(p.pick.opts.filter((o) => o.choice).map((o) => kinds[o.choice.kind]))]
  $('title').textContent = '第 ' + n + ' 次強化　' + (seen.join('、') || '基礎強化')
  $('note').textContent = seen.length
    ? '流派、專精與奇遇隨機附在卡上，卡片底部的基礎強化一起生效。這次沒選的之後還可能再出現。'
    : '選擇一項加成。未選的基礎強化之後仍可能出現。'
  p.pick.opts.forEach((o, i) => {
    const c = o.choice,
      button = document.createElement('button')
    button.innerHTML = `<b>${emblem(o.key)}${c ? kinds[c.kind] + '　' + c.name : o.name}</b>${c?.desc || o.desc}${c?.next ? '<em>精修後　' + c.next + '</em>' : ''}${c ? '<small>同時獲得 ' + o.name + '　' + o.desc + '</small>' : ''}`
    button.onclick = () => {
      if (!sim.choose(p.id, i)) return
      const line = document.createElement('li')
      line.textContent = (c ? c.name + ' · ' + c.desc + '　／　' : '') + o.name + ' · ' + o.desc
      $('history').append(line)
      draw()
    }
    $('cards').append(button)
  })
}
$('job').onchange = reset
$('reset').onclick = reset
reset()
