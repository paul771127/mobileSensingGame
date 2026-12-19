// Small single-colour emblems; slot colour comes from the card.
const paths = {
  human: 'M12 2L20 7V16L12 22 4 16V7ZM8 11L12 15 16 11M12 6V14',
  forest: 'M4 20Q0 4 21 3Q21 20 4 20L17 7M9 15V9M13 11H17',
  fox: 'M2 3L9 7H15L22 3 20 16 12 22 4 16ZM7 12L10 14M17 12L14 14M11 18H13',
  dragon: 'M3 2L9 9 12 5 15 9 21 2 19 14 12 22 5 14ZM8 13L11 15M16 13L13 15',
  sword: 'M3 21L9 15M4 11L13 20M7 14L18 3 22 2 21 7 10 17',
  hammer: 'M4 22L15 11M8 7L13 2 22 11 17 16ZM9 12L4 7 9 2',
  wand: 'M3 21L12 12M16 2L18 6 22 8 18 10 16 15 14 10 9 8 14 6Z',
  spear: 'M2 22L16 8M11 9L21 3 15 13ZM7 12L12 17',
  slash: 'M2 17Q12 21 22 3Q21 20 2 17ZM3 5L12 14',
  quake: 'M3 13L10 11 8 16 18 12 15 19 22 17M7 3L12 8 17 3',
  star: 'M2 21L10 13M3 15L8 10M10 20L14 16M16 3L21 9 16 14 11 9Z',
  pierce: 'M2 12H21L14 6M21 12L14 18M4 7H9M4 17H9',
  heal: 'M4 12H20M12 4V20M5 5L3 7M19 5L21 7',
  homing: 'M4 12A8 8 0 1 0 20 12 8 8 0 1 0 4 12M12 1V7M12 17V23M1 12H7M17 12H23',
  haste: 'M3 4L11 12 3 20M12 4L20 12 12 20',
  shield: 'M12 2L21 6Q21 17 12 22Q3 17 3 6ZM12 6V17',
  dodge: 'M2 6H12L7 12H19L11 19M2 17H5',
  down: 'M12 2V16M6 11L12 17 18 11M3 21H21',
  // 以下為新增四族八職的暫代圖示（線條簡圖），待正式圖示替換
  rabbit: 'M8 10V3Q10 2 11 9M13 9Q14 2 16 3V10M6 15A6 6 0 1 0 18 15 6 6 0 1 0 6 15M10 14V15M14 14V15',
  gill: 'M2 12Q8 4 16 12Q8 20 2 12M16 12L22 7V17ZM7 11V12',
  tanuki: 'M4 6L8 9H16L20 6 19 15Q12 23 5 15ZM8 13H10M14 13H16M11 17H13',
  deer: 'M9 11L6 3M6 7L3 6M15 11L18 3M18 7L21 6M7 13Q12 9 17 13L12 22Z',
  twin: 'M3 21L14 4 16 3 15 6ZM21 21L10 4 8 3 9 6Z',
  bell: 'M12 3V5M6 17Q6 6 12 5Q18 6 18 17ZM4 17H20M12 17V21',
  fist: 'M6 10H18V17Q12 21 6 17ZM6 10V7H9V10M9 7H12V10M12 7H15V10M15 8H18V10',
  fan: 'M12 21L3 9Q12 2 21 9ZM12 21L8 6M12 21L16 6',
  crossbow: 'M12 2V22M4 8Q12 3 20 8M4 8L12 14 20 8M9 19L12 22 15 19',
  bulwark: 'M12 2L20 5V12Q20 18 12 22Q4 18 4 12V5ZM12 8A3 3 0 1 0 12 14 3 3 0 1 0 12 8',
  flask: 'M10 2H14M10 2V8L5 18Q4 21 7 21H17Q20 21 19 18L14 8V2M7 15H17',
  glaive: 'M12 4A8 8 0 1 0 12 20 8 8 0 1 0 12 4M12 9A3 3 0 1 0 12 15 3 3 0 1 0 12 9M12 1V4M12 20V23M1 12H4M20 12H23',
  snow: 'M12 2V22M3 7L21 17M3 17L21 7M9 4L12 7 15 4M9 20L12 17 15 20',
  tide: 'M2 9Q6 4 10 9T18 9 22 9M2 16Q6 11 10 16T18 16 22 16',
  berry: 'M12 8V3M12 5Q16 2 18 5M6 14A6 6 0 1 0 18 14 6 6 0 1 0 6 14M10 12V13',
  sprout: 'M12 22V11M12 13Q4 13 4 5Q12 5 12 13M12 11Q20 11 20 3Q12 3 12 11',
}
// 編號同 sim.js：種族 0–7、職業 0–11
export const RACE_ICONS = ['human', 'forest', 'fox', 'dragon', 'rabbit', 'gill', 'tanuki', 'deer']
export const JOB_ICONS = ['sword', 'hammer', 'wand', 'spear', 'twin', 'bell', 'fist', 'fan', 'crossbow', 'bulwark', 'flask', 'glaive']
const TECH_ICONS = ['slash', 'quake', 'star', 'pierce', 'twin', 'bell', 'fist', 'fan', 'crossbow', 'bulwark', 'flask', 'glaive']
const TRAIT_ICONS = ['heal', 'homing', 'haste', 'shield', 'snow', 'tide', 'berry', 'sprout']
export function emblem(key) {
  return (
    '<svg class="emblem" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    paths[key] +
    '"/></svg>'
  )
}
export function icons(p) {
  return [
    RACE_ICONS[p.race],
    JOB_ICONS[p.job],
    TECH_ICONS[p.job],
    TRAIT_ICONS[p.race],
  ].map(emblem)
}
