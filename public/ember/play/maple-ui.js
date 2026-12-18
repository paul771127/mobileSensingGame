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
export function emblem(key) {
  return (
    '<svg class="emblem" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    paths[key] +
    '"/></svg>'
  )
}
export function icons(p) {
  return [
    ['human', 'forest', 'fox', 'dragon'][p.race],
    ['sword', 'hammer', 'wand', 'spear'][p.job],
    ['slash', 'quake', 'star', 'pierce'][p.job],
    ['heal', 'homing', 'haste', 'shield'][p.race],
  ].map(emblem)
}
