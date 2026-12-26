// Shared by the server clock, the in-game theater and the preview. No rendering imports.
const you = '你',
  lamp = '燈璃',
  mask = '無名旅人'
const conversations = {
  wake: [
    [lamp, '醒醒！幫我擋一下風，火快熄了！'],
    [you, '……一盞會說話的燈？這是哪裡？'],
    [lamp, '我叫燈璃。這裡是燼之祭壇。你已經睡了七天。'],
    [you, '七天？那為什麼天還沒亮？'],
    [lamp, '黑日吞掉了太陽。八境的守火人，只搶回八枚火種。'],
  ],
  '1-enter': [
    [you, '找回八枚火種，就能讓天再亮起來嗎？'],
    [lamp, '先去夕楓城吧。第一枚火種在落楓劍聖手裡。'],
    [you, '等等，這片楓葉上……怎麼有我的名字？'],
    [lamp, '是劍聖的筆跡。走，我們去問問他。'],
  ],
  altar: [
    [you, '火裡怎麼有人在練劍？'],
    [lamp, '那是八族留下的記憶。挑個職業，試著喚醒一招。'],
    [you, '如果抽到我會的招式呢？'],
    [lamp, '記憶會疊在一起。攢夠經驗，那一招就會升級。'],
  ],
  return: [
    [mask, '這次，你還記得我嗎？'],
    [you, '那副面具……我倒下前，最後看見的就是你。'],
    [mask, '我也曾在這裡醒來。這趟路，別急著替別人點燈。'],
  ],
  '1-boss': [
    [you, '楓葉上的名字，是你寫的？'],
    ['落楓劍聖', '是你要我寫的。你說，下次見面，你會忘了我。'],
    [you, '那就讓我的劍替我想起來。'],
  ],
  '1-clear': [
    [lamp, '劍柄裂開了。快看，第一枚火種！'],
    [you, '裡面有人在喊他的名字……'],
    [lamp, '火種裡也住著人。要放他走、借他的力量，還是留在這裡？'],
  ],
  purify: [
    [you, '你守得夠久了。回家吧。'],
    [lamp, '看，火裡的名字飛走了。連傷口都暖了起來。'],
  ],
  absorb: [
    [you, '我需要這份力量，才能走到最後。'],
    [mask, '那你記得，剛才那個人叫什麼名字嗎？'],
  ],
  leave: [
    [you, '把火留在路口吧。'],
    [lamp, '好。要是還有人像你一樣迷了路，就看得見它了。'],
  ],
  rekindle: [
    [you, '祭壇又亮了。天亮了，燈璃，你看！'],
    ['殘響', '日光照上祭壇。你閉了一下眼，再睜開時，掌心又落滿灰燼。'],
    [lamp, '醒醒！幫我擋一下風……咦，我是不是說過這句話？'],
  ],
  king: [
    [you, '我吸收了這麼多火種。為什麼黑日還在？'],
    [mask, '抬頭看看。它在等你下令。'],
    [you, '原來我坐上的，是噬日魔君的王座。'],
  ],
  release: [
    [you, '一路留下的火光，從八境連到了這裡。'],
    [lamp, '那就不需要這座祭壇了。來，跟我一起推！'],
    ['殘響', '石環裂開。第一道晨光越過山頭，這一次，沒有人消失。'],
  ],
  last: [
    [you, '不用再找人點燈了。你看，沿途的火一直亮著。'],
    [lamp, '七百年了……我終於又踩到地面了。'],
    [you, '那，第一位旅人，妳想先去哪裡？'],
    [lamp, '哪裡都好。這次換我牽著你走。'],
  ],
}
// Keep each realm's original clue, challenge and reveal, giving the traveler a voice.
const replies = [
  ['', '那個小手印……燈璃，妳來過這裡？', '', ''],
  [
    '離開夕楓城以後，這行腳印怎麼又繞回祠門口？',
    '所以這些腳印，是那些失蹤的旅人留下的？',
    '我跟著一行從香爐走出來的腳印。',
    '翻到最後一頁。這字……是我寫的。',
  ],
  [
    '剛才那一聲鐘響，怎麼把海水震退了？',
    '在海底守了這麼久，他真的願意嗎？',
    '我想親口問他，現在還願不願意。',
    '那這一次，我們先聽他把話說完。',
  ],
  [
    '八族的旗子怎麼全倒在一塊？',
    '如果他們在互相廝殺，為什麼刀口都朝外？',
    '史書還說，最後一個活著的就是你。',
    '誰放下了劍？那道缺口，我好像見過。',
  ],
  [
    '冰裡那個人，為什麼也戴著那副面具？',
    '這道疤，是我小時候摔的。他怎麼也有？',
    '讓冰融化吧。我要聽他親口說。',
    '所以，放下第八把劍的人……是我？',
  ],
  [
    '鏡子裡明明有兩個人，怎麼只有一個影子？',
    '我沒想抬手。剛才，是他在動。',
    '我想知道，怎麼才能讓這一切停下來。',
    '下次醒來，我要記住的不只是自己的名字。',
  ],
  [
    '燈璃，妳連那家糖鋪在哪兒都記得？',
    '燈璃？妳怎麼躲到我身後了？',
    '要是她不想說，就由你告訴我。',
    '妳成了第一盞燈。那之前，妳也是旅人？',
  ],
  [
    '這回我走前面。妳靠近一點。',
    '這個凹槽……不行。我不會把妳放進去。',
    '那我今天就要把這條規矩一起打破。',
    '好。我們一起選，誰也不用替誰犧牲。',
  ],
]
export function linesFor(shot) {
  if (conversations[shot.id]) return conversations[shot.id]
  const phase = shot.id.split('-')[1]
  const original = [shot.who, shot.line]
  if (phase === 'half') return [original]
  const reply = [you, replies[shot.realm][['enter', 'elite', 'boss', 'clear'].indexOf(phase)]]
  return phase === 'enter' ? [reply, original] : [original, reply]
}
// 這一幕有幾句（快轉用）
export const lineCount = (id) => (id.endsWith('-half') ? 1 : (conversations[id]?.length ?? 2))
export function duration(id) {
  if (id.endsWith('-half')) return 4.5
  return (conversations[id]?.length ?? 2) * 4.4
}
export function speakerAt(shot, t) {
  const lines = shot.lines,
    span = duration(shot.id) / lines.length
  const index = Math.min(lines.length - 1, Math.floor(Math.max(0, t) / span))
  const [who, line] = lines[index]
  return { who, line, index, elapsed: t - index * span, count: lines.length }
}
