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
}
// Coloured silhouette, ivory highlights and a dark key line at HUD scale.
const seals = {
  vigor: ['ff6256', 'M5 6L12 1 19 6V22H5Z', 'M12 3V7M8 12L12 17 16 12'],
  edge: ['87cadc', 'M2 15L13 4 22 8 21 14 10 22 2 20Z', 'M3 15L10 17 21 9M10 17V21'],
  lore: [
    '6cbfff',
    'M3 4Q7 2 12 6Q17 2 21 4V20Q16 18 12 22Q7 18 3 20Z',
    'M12 6V21M6 8L9 9M15 9L18 8M6 13L9 14',
  ],
  rest: [
    'eb9b48',
    'M8 8L5 2 12 4 18 2 16 8Q28 22 12 22Q-4 22 8 8Z',
    'M7 8H17M12 8L15 13M8 17L11 14',
  ],
  ward: ['f67fb4', 'M3 4L15 1 21 20 9 23Z', 'M8 7L14 5M11 11L15 12 13 17Z'],
  points: ['ffb837', 'M12 1L21 6V18L12 23 3 18V6Z', 'M12 5L17 12 12 19 7 12Z'],
  atk: ['ff6b46', 'M3 21L10 9 22 2 16 14Z', 'M6 11L13 18M12 12L18 6'],
  hp: ['ff7d90', 'M12 22C-10 7 7 -3 12 7C18 -4 33 8 12 22Z', 'M8 12H16M12 8V16'],
  spd: ['70cff8', 'M1 5H14L22 12 12 20 5 19 12 12 4 10Z', 'M2 14H7M8 8L14 10'],
  cd: ['67e6cf', 'M4 2H20L15 12 20 22H4L9 12Z', 'M8 6H16L12 11ZM9 18L12 15 15 18'],
  crit: ['ffca4a', 'M12 1L15 9 23 12 15 15 12 23 9 15 1 12 9 9Z', 'M3 3L6 6M18 18L21 21M12 10V14'],
  leech: ['f47660', 'M12 1Q30 22 12 22Q-6 22 12 1Z', 'M8 13H16M12 9V17'],
  tech: ['ffe35d', 'M2 5L12 10 22 5 19 16 12 22 5 16Z', 'M8 12L12 16 16 12M12 2V6'],
  race: [
    '9ae677',
    'M2 7Q10 8 12 17Q13 7 22 7Q21 21 12 21Q3 21 2 7Z',
    'M12 3L15 6 12 9 9 6ZM6 12L12 19 18 12',
  ],
  rabbit: [
    'b3eaff',
    'M7 10C-2 -3 10 -1 11 8H13C16 -3 26 -1 17 10Q25 21 12 22Q-1 21 7 10Z',
    'M6 4L9 9M18 4L15 9M8 14V15M16 14V15M11 18H13',
  ],
  gill: [
    '47e4dc',
    'M2 12L6 4 9 6 12 1 15 6 18 4 22 12 19 19 12 22 5 19Z',
    'M4 11L8 14M20 11L16 14M9 10L12 7 15 10M10 17Q12 19 14 17',
  ],
  tanuki: [
    'eda56c',
    'M4 10Q-1 0 9 5L12 4 15 5Q25 0 20 10L22 16 12 22 2 16Z',
    'M5 11L10 14 6 15M19 11L14 14 18 15M11 18H13M9 8H15',
  ],
  deer: [
    'ffb5ce',
    'M6 11L2 9Q2 16 6 16L12 23 18 16Q22 16 22 9L17 11 12 7Z',
    'M9 9L5 6V2M5 6L2 5M15 9L19 6V2M19 6L22 5M9 14V15M15 14V15M12 18V19',
  ],
  twin: [
    '62dbff',
    'M2 2L7 4 19 19 17 21 3 8ZM22 2L17 4 5 19 7 21 21 8Z',
    'M3 13L10 19M21 13L14 19M7 7L12 12 18 6',
  ],
  bell: [
    'ffcc54',
    'M10 6Q7 1 12 2Q17 1 14 6Q20 7 20 15L22 18H2L4 15Q4 7 10 6Z',
    'M5 14H19M9 20Q12 24 15 20M12 7V10',
  ],
  fist: [
    'ff8050',
    'M3 12V7L6 5 9 6 12 3 15 5 19 4 22 8 19 17 17 22H7L6 18 2 15Z',
    'M6 11L12 12 11 16H7M9 6V9M15 5V9M7 18H18',
  ],
  fan: ['51e4c7', 'M2 9Q12 -4 22 9L12 22Z', 'M12 20L7 6M12 20V4M12 20L17 6M5 12Q12 6 19 12'],
  crossbow: [
    'eeb65e',
    'M2 14L7 5 12 7 17 5 22 14 15 10 14 22H10L9 10Z',
    'M12 16V2M9 5L12 2 15 5M3 14L12 17 21 14',
  ],
  bulwark: [
    'ffba47',
    'M12 2L22 6Q22 18 12 23Q2 18 2 6Z',
    'M12 6L17 11 12 17 7 11ZM4 8L7 11M20 8L17 11',
  ],
  flask: [
    '76ee84',
    'M8 2H16V6H15V9Q27 20 16 22H8Q-3 20 9 9V6H8Z',
    'M9 6H15M6 14Q9 12 12 14T18 14M10 18H11M15 17H15.5',
  ],
  glaive: [
    '51dbe8',
    'M12 1L14 5Q22 6 23 15L19 13Q18 21 9 23L11 19Q3 18 1 9L5 11Q5 4 12 1ZM12 8L8 12 12 16 16 12Z',
    'M9 7L14 5M17 16L19 13M5 11L7 15',
  ],
  crosscut: [
    'ffa14a',
    'M1 3Q15 8 23 21Q8 14 1 3ZM3 22Q7 9 22 2Q18 14 3 22Z',
    'M5 6L18 17M6 18L17 6',
  ],
  echo: ['85ffb0', 'M12 5L17 12 12 19 7 12Z', 'M5 7Q1 12 5 17M19 7Q23 12 19 17M12 10V14M10 12H14'],
  crush: ['ff8644', 'M1 9L14 12 9 6 20 9 23 15 17 20 7 16 14 15Z', 'M3 5L7 7M5 21L10 20M18 5L20 2'],
  gust: [
    '6affdf',
    'M1 14Q13 14 15 4C27 3 23 17 16 13Q21 7 17 8Q14 19 1 14Z',
    'M3 10Q11 10 11 4M7 19Q17 22 20 16',
  ],
  through: ['ffd672', 'M2 10H14L12 5 23 12 12 19 14 14H2L6 12Z', 'M7 4V7M7 17V20M10 12H17'],
  sun: [
    'ffac39',
    'M12 1L15 6 21 3 18 9 23 12 18 15 21 21 15 18 12 23 9 18 3 21 6 15 1 12 6 9 3 3 9 6Z',
    'M12 7A5 5 0 1 1 11.99 7',
  ],
  wildfire: [
    'ff6842',
    'M12 1Q19 5 17 12L21 8Q25 21 12 23Q-2 20 6 8L8 12Q13 9 12 1Z',
    'M12 12Q6 20 12 20Q18 20 12 12Z',
  ],
  returnCut: [
    '63d7ff',
    'M3 4L8 7Q24 1 22 14Q20 23 7 21Q27 15 12 10L14 15 2 12Z',
    'M3 18H10M15 8Q20 9 18 14',
  ],
  snow: [
    '98eaff',
    'M12 1L15 9 22 6 17 12 22 18 15 15 12 23 9 15 2 18 7 12 2 6 9 9Z',
    'M12 7V17M7 9L17 15M7 15L17 9',
  ],
  tide: [
    '47bfff',
    'M2 16Q6 16 10 8Q17 -2 22 10Q12 6 15 15Q17 19 22 16Q14 27 2 16Z',
    'M4 12L7 8M14 7Q9 13 12 17',
  ],
  berry: [
    'ff687a',
    'M11 9Q4 9 3 2Q11 1 12 7Q14 1 22 3Q19 9 14 9C26 12 19 22 12 22C4 22 -1 11 11 9Z',
    'M8 14L10 12M13 8L16 5M12 17H16',
  ],
  sprout: [
    '95eb6d',
    'M12 20Q0 18 2 5Q12 6 12 13Q12 3 22 2Q23 16 12 20Z',
    'M12 22V15L18 8M12 17L6 11',
  ],
}
// 編號同 sim.js：種族 0–7、職業 0–11
export const RACE_ICONS = ['human', 'forest', 'fox', 'dragon', 'rabbit', 'gill', 'tanuki', 'deer']
export const JOB_ICONS = [
  'sword',
  'hammer',
  'wand',
  'spear',
  'twin',
  'bell',
  'fist',
  'fan',
  'crossbow',
  'bulwark',
  'flask',
  'glaive',
]
const TECH_ICONS = [
  'slash',
  'quake',
  'star',
  'pierce',
  'crosscut',
  'echo',
  'crush',
  'gust',
  'through',
  'sun',
  'wildfire',
  'returnCut',
]
const TRAIT_ICONS = ['shield', 'homing', 'haste', 'shield', 'snow', 'tide', 'berry', 'sprout']
export function emblem(key) {
  if (seals[key]) {
    const [tint, shape, detail] = seals[key]
    return `<svg class="emblem" viewBox="0 0 24 24" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round"><path fill="#${tint}" fill-rule="evenodd" stroke="#30192a" stroke-width="1.4" d="${shape}"/><path fill="none" stroke="#fffbe2" stroke-width="1.8" d="${detail}"/></svg>`
  }
  return (
    '<svg class="emblem" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    paths[key] +
    '"/></svg>'
  )
}
export function icons(p) {
  return [RACE_ICONS[p.race], JOB_ICONS[p.job], TECH_ICONS[p.job], TRAIT_ICONS[p.race]].map(emblem)
}
