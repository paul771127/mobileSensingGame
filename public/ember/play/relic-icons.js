// Coordinate system is centered at (32,32). The same silhouette appears on the pad and the TV.
const seals = {
  owl: [
    'ffcb71',
    'M-18-17L-5-11H5L18-17L15 5L0 19L-15 5ZM-8-7A5 5 0 1 0-7.99-7ZM8-7A5 5 0 1 0 8.01-7Z',
    'M-8-3V-1M8-3V-1M-3 5L0 9L3 5',
  ],
  echo: ['bc9dff', 'M-19 9L-9-16L1-9L-10 16ZM-4 10L8-14L18-8L6 17Z', 'M-13 2L-7-9M3 4L10-8M-5 16L-1 8'],
  prism: ['62e8ec', 'M-18-3L-6-16H6L18-3L0 18ZM-11-3L0 11L11-3L4-11H-4Z', 'M-19 14L0-6L14 9M6 9H14V1'],
  trail: ['ff8f48', 'M-18 17L-11-4L-9 3L1-18L-1 1L14-12L9 3L19-3L5 16Z', 'M-10 13L-2 7L-4 13L8 6'],
  nova: [
    'ff648e',
    'M0-21L5-9L17-16L11-4L21 1L10 5L16 17L4 11L0 21L-5 10L-17 16L-10 4L-21 0L-9-5L-15-16L-4-10ZM0-8L8 0L0 8L-8 0Z',
    'M-3 0H3M0-3V3',
  ],

  comet: [
    '69eaff',
    'M-19 8Q-17-14 18-19L8-12L18-12L3-5L-6 10ZM-6 0A9 9 0 1 0 -5.99 0Z',
    'M-19-1L-9-12M7 12L16 2M-9 5L-6 3',
  ],
  lotus: [
    'ff94c5',
    'M0 16Q-8 7-18 6L-11 16Z M0 16Q8 7 18 6L11 16Z M-2 11Q-16 6-17-10Q-8-9-5-3Z M2 11Q16 6 17-10Q8-9 5-3Z M0-20Q-10-6 0 8Q10-6 0-20Z',
    'M0-8V1',
  ],
  storm: [
    'ffe05d',
    'M0-19Q-18-20-18-6Q-18 0-10 1L-7-8L8-10L6-4L15-4Q19-13 8-14Z M-3-6L6-7L1 0L10-1L-6 20L-2 6L-11 7Z',
    'M12 9L8 14M-13 10L-15 14',
  ],
  sundial: [
    '72f8ba',
    'M0-20Q-3-14-12-3C-27 24 27 24 12-3Z M0-7A10 10 0 1 0 .01-7Z',
    'M0-3V4L6 6M-17-10L-13-12M16-10L12-12',
  ],
  drum: [
    'ffae5d',
    'M-16-6Q0-14 16-6V10Q0 19-16 10Z M-13-4V8L-6 0L0 11L6 0L13 8V-4L6 4L0-7L-6 4Z',
    'M-19-18L-5-10M19-18L5-10M-17-5Q0 2 17-5',
  ],
  kite: [
    '8bc9ff',
    'M0-19L19-6L0 12L-19-6Z M0-14L-12-6L0-5L0 7L12-5L0-5Z',
    'M0 11Q7 16-2 18L-8 17M-19 2L-12 10M19 2L12 10',
  ],
  frost: [
    'b0ffff',
    'M0-20L5-7L0 10L-5-7Z M-9 8L-18-9L-9-6L-3 10Z M9 8L18-9L9-6L3 10Z M-17 9L0 13L17 9L0 19Z',
    'M0-10V0M12-13L14-18M-12-13L-14-18',
  ],
  well: [
    'c498ff',
    'M-3-6L-3 11L-12 6L-8 4L-19 1L-16 13L-14 10L0 19L14 10L16 13L19 1L8 4L12 6L3 11V-6L8-12L0-20L-8-12Z M0-16L4-12L0-8L-4-12Z',
    'M-11-2H11',
  ],
  heart: ['ff6873', 'M0 18L-17 0C-26-15-6-22 0-10C6-22 26-15 17 0Z', 'M-16 1H-7L-4-5L1 6L5 0H14'],
  feather: ['80ffd1', 'M-13 13Q-14-18 18-19L14-7L4-3L12-3L5 5L-4 6L1 9Z', 'M-17 18L10-12'],
  ghost: [
    'b7a4fc',
    'M-18 17Q-13 7-12-8Q0-27 12-8L18 17L8 11L4 18L-3 11L-11 17L-13 11Z M-8-4Q0-17 8-4L0 4Z',
    'M-4-3L-2-2M4-3L2-2',
  ],
  furnace: [
    'ff844a',
    'M-7 16Q-22 8-13-7L-9 0Q1-6-3-20Q10-14 10 0L15-6Q21 10 7 16Q9 7 0 0Q-9 9-7 16Z',
    'M0 9L0 17',
  ],
  dice: [
    'ff97be',
    'M0-19L17-9V9L0 19L-17 9V-9Z M-3-10L0-12L3-10L0-8Z M-13-3H-9V1H-13Z M-8 4H-4V8H-8Z M7 1H11V5H7Z',
    'M-16-9L0-1L16-9M0-1V17',
  ],
  wolf: ['f8d09c', 'M-16-16L16-11Q17 9-9 20Q-3 7-7-6L-13-4Z', 'M-15-9L14-5M7-2L1 8'],
  mirror: [
    '99eaff',
    'M-16-5L-10-16L7-19L17-6L9 7L-5 10Z M-12-5L-7-13L6-15L13-6L7 4L-4 6Z M-4 7L1 9L-5 20L-11 17Z',
    'M4-15L0-7L5-6L-2 6',
  ],
  clock: [
    'ffe8a1',
    'M-15-17H15L10-6L3 0L12 9L15 17H-15L-12 9L-3 0L-10-6Z M-9-13L0-2L9-13Z M0 3L-9 13H9Z',
    'M-16-18H16M-16 18H16',
  ],
  shell: [
    '71e3c9',
    'M-17-8L0-19L17-8V9L0 19L-17 9Z M-9-4L0-10L9-4V5L0 10L-9 5Z',
    'M-17-8L-8-4M17-8L8-4M0 9V18',
  ],
  claw: ['ff7484', 'M-18 12L-12-12L-5-18Z M-9 18L-1-10L6-16Z M1 17L10-8L18-13Z', 'M-17-1Q-4 6 14 2'],
  pike: ['a2ebff', 'M-15 19L0-4L-3-10L17-18L10 1L5-1Z', 'M-10-4L5 10'],
  fang: ['ffad6c', 'M-16-13L-3-16L-1 4L-7 18Z M3-16L16-13L7 18L1 4Z', 'M-18-10Q0-3 18-10'],
  oath: ['ffe476', 'M-17-9L-7-2L0-17L7-2L17-9L12 10H-12Z M0-5L4 1L0 6L-4 1Z', 'M-11 15H11'],
  ember: [
    'ffa35a',
    'M-14-8L0-14L14-8L11 9L0 14L-11 9Z M-7-5H7V6H-7Z',
    'M0-18V-14M0 12V19M-14-8H14M-11 9H11',
  ],
  greed: [
    'a7ef7b',
    'M-16-7Q-17-20-5-13H5Q17-20 16-7Q24 12 0 14Q-24 12-16-7Z M-12-10H-7V-5H-12Z M7-10H12V-5H7Z',
    'M-10 1Q0 5 10 1M0 7V17',
  ],
  veil: ['c3b2ff', 'M-11-17H5L3 1L17 8V14H-12L-15 6L-10-1Z', 'M-15-12H7M-18 18H11'],
  bell: [
    'ffe081',
    'M-17 9L-12 2Q-14-14 0-14Q14-14 12 2L17 9ZM-5 13H5Q0 23-5 13Z',
    'M0-18V-14M-18-6L-20 0M18-6L20 0',
  ],
  bow: ['acfa85', 'M-18-9Q8-13 10 18L15 12Q14-15-13-15Z', 'M-14-13L12 14M-16 16L16-16M8-16H16V-8'],
  stone: ['90ccfb', 'M-20 12L-7-15L1 0L9-10L19 12Z', 'M-15 16H15M-10-2L-6-6L1 4'],
  coin: [
    'ffca56',
    'M0-18A18 18 0 1 1-.01-18Z M0-9L9 0L0 9L-9 0Z',
    'M0-16V-12M0 16V12M12 0H16M-12 0H-16',
  ],
}
export function relicIcon(id) {
  if (!Object.hasOwn(seals, id)) return ''
  const [c, path, trim] = seals[id]
  return `<svg class="treasure" viewBox="0 0 64 64" aria-hidden="true"><g transform="translate(32 32)" stroke-linejoin="round" stroke-linecap="round"><path fill="#151629" stroke="#daa255" stroke-width="2" d="M-20-29H20L29-20V20L20 29H-20L-29 20V-20Z"/><circle r="25" fill="#${c}" fill-opacity=".13" stroke="#${c}" stroke-opacity=".55"/><path fill-rule="evenodd" fill="#${c}" d="${path}"/><path fill="none" stroke="#fff5dc" stroke-width="2" d="${trim}"/><path fill="#ffda8a" d="M0-32L4-28L0-24L-4-28ZM0 32L4 28L0 24L-4 28Z"/></g></svg>`
}
