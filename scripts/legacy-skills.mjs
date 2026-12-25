// 由 public/ember/altar.json 產生 public/ember/play/legacy/skills.js：模擬、介面與測試共用同一份技能資料。
// 修改 altar.json 後執行 node scripts/legacy-skills.mjs；test/ember-altar.test.mjs 會檢查兩者一致。
import { readFileSync, writeFileSync } from 'node:fs'
const root = new URL('..', import.meta.url)
const jobs = JSON.parse(readFileSync(new URL('public/ember/altar.json', root), 'utf8'))
export const MOVES = ['順時針轉腕', '逆時針轉腕', '向前短推', '向胸前短收', '向左短甩', '向右短甩', '抬起機頭再回正', '壓低機頭再回正', '左傾再回正', '右傾再回正']
export function build() {
  const out = []
  jobs.forEach((J, job) => J.skills.forEach((s, index) => {
    const move = MOVES.indexOf(s.move)
    if (move < 0) throw new Error(`未知手勢 ${s.move}`)
    out.push({ id: job * 10 + index, job, name: s.name, cd: s.cd, tier: s.tier, active: s.kind === '主動', path: s.path, move,
      text: s.levels.map((t) => t.split('!')[0]), cost: s.levels.map((t) => t.split('!')[1] || ''),
      // 每一級說明裡的數字，依出現順序；規則端用它取各級數值，不另外抄一份
      n: s.levels.map((t) => (t.match(/\d+(?:\.\d+)?/g) || []).map(Number)) })
  }))
  return `// 由 scripts/legacy-skills.mjs 從 altar.json 產生，請勿手改。\nexport const MOVES = ${JSON.stringify(MOVES)}\nexport const SKILLS = ${JSON.stringify(out).replace(/\},\{"id"/g, '},\n{"id"')}\n`
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) writeFileSync(new URL('public/ember/play/legacy/skills.js', root), build())
