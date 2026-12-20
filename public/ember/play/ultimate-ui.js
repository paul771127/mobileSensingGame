// 40-unit crests: standard, leaf arrow, fox mask, dragon, snow, wave, basalt, blossom.
const paths = [
  'M11 33V8M12 10Q18 5 24 10L33 9L28 15L32 21Q26 24 21 20L12 20ZM18 26L22 30L29 25',
  'M9 30L29 10M19 10H30V21M11 26Q5 11 24 8M15 29Q30 34 32 18M8 22L11 28L17 31',
  'M8 9L17 15L23 15L32 9L29 23L20 32L11 23ZM14 20L17 22M26 20L23 22M20 8V11',
  'M9 31Q9 19 18 17L11 10L23 13L29 8L27 17L33 23L29 27L22 23L18 31ZM22 17L24 18',
  Array.from(
    { length: 6 },
    (_, i) => `<path transform="rotate(${60 * i} 20 20)" d="M20 20V7M16 10L20 14L24 10"/>`,
  ).join(''),
  'M32 24C23 39 5 30 8 18Q10 6 26 9Q16 10 16 20C16 28 29 24 25 18Q23 15 21 19M29 13L32 16',
  'M20 7L31 12L29 25L20 33L11 25L9 12ZM9 12L20 18L31 12M20 18V32M15 10L25 15',
  Array.from(
    { length: 5 },
    (_, i) => `<path transform="rotate(${72 * i} 20 20)" d="M20 18Q11 9 20 7Q29 9 20 18Z"/>`,
  ).join(''),
]
export function crest(race, color) {
  const path = paths[race]
  if (!path) return ''
  const ink = '#' + color.toString(16).padStart(6, '0')
  return `<svg class="ultCrest" aria-hidden="true" width="30" height="30" viewBox="0 0 40 40" style="vertical-align:middle;color:${ink};margin-right:4px" stroke="currentColor" fill="none" stroke-linejoin="round" stroke-linecap="round" stroke-width="2.4"><circle cx="20" cy="20" r="18" fill="#102034" stroke="#62707a"/><g>${path.startsWith('<') ? path : '<path d="' + path + '"/>'}</g><circle cx="20" cy="20" r="18" pathLength="100" transform="rotate(-90 20 20)" stroke-width="3"/></svg>`
}
export function paintRing(svg, p) {
  if (!svg) return
  const q = p.chant || Math.max(0, 1 - p.ultCd / (p.ultMax || 1))
  const arc = svg.lastElementChild
  arc.setAttribute('stroke-dasharray', Math.round(q * 100) + ' 100')
  arc.setAttribute('stroke', p.ultBroken ? '#ff7464' : p.chant ? 'white' : 'currentColor')
  svg.children[1].style.opacity = p.ultCd ? '.48' : '1'
}
