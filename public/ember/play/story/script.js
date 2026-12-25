import { linesFor } from './dialogue.js'
import { ENEMY, REALMS } from '../sim.js'
export const foes = ['saint', 'tengu', 'dragon', 'raksha', 'queen', 'oracle', 'fox', 'eclipse']
const chapters = [
  [
    '指紋',
    '楓葉背面有字。咦，寫的是你的名字。',
    '城門上有八個手印。最小的那個，只有一盞燈那麼大。',
    '接住這一刀。我想看看，你還記不記得。',
    '上一次，你也是用這隻手替我闔上眼。',
    '劍柄裡藏著第一枚火種。它在跟你的心一起跳。',
  ],
  [
    '歸路',
    '跟著腳印走吧。別踩到竹筍！',
    '每雙腳印都朝祠裡走，只有一行，從香爐一路走了出來。',
    '你循著誰的腳步，走到這裡？',
    '低頭看看。那是你自己的鞋印。',
    '祠裡的名冊記了七百年，每一頁都是同一個筆跡。',
  ],
  [
    '退潮',
    '這裡的鐘不報時。每響一聲，海就還一樣東西。',
    '潮水退去。鐘底露出一副空鎧，胸口刻著「自願」。',
    '守海的人已交出心火。你還要什麼？',
    '聽見了嗎？鐘裡還有人在敲。',
    '我聽見他說，下一次，讓他自己選。',
  ],
  [
    '停戰',
    '別碰那些旗子。底下埋著八族最後一場仗。',
    '八柄兵器的刃口，全朝著祭壇。',
    '史書說我們彼此殘殺？',
    '睜眼看清楚，我們砍的是同一條鎖鏈！',
    '刀痕止於第八環。有人在最後一刻放下了劍。',
  ],
  [
    '雪中人',
    '冰裡那個人……別靠太近。',
    '他有一道舊傷，和你掌心那道一模一樣。',
    '我替你保存的昨天，你敢領回去嗎？',
    '看著他。這就是你點燃世界以後的樣子。',
    '那年我怕天不亮，放下了劍。是我把你留在今天。',
  ],
  [
    '鏡面',
    '把燈遮住吧。有些影子得在暗處才看得見。',
    '鏡面上，旅人摘下面具。你也抬起了手。',
    '你想問他是誰，還是想問自己是哪一次？',
    '打碎我，你們也只有一個明天。',
    '我走到終點，卻又在祭壇醒來。這一次，請你走遠一些。',
  ],
  [
    '少一盞',
    '快看！今年的燈會……還是和從前一樣。',
    '九十九盞燈，第一個位置空著。燈架上刻著「璃」。',
    '小傢伙，你還沒告訴他，天亮的代價？',
    '第一盞燈，當年也有一雙走路的腳。',
    '我記得鞋子進了水。後來，就再也沒冷過。',
  ],
  [
    '日蝕',
    '前面沒有路燈了。最後這段，換你帶我走吧。',
    '八枚火種圍成一圈。中央的凹槽，剛好容得下一盞小燈。',
    '你叫我黑夜。可每次升起的太陽，都要吃掉一個人。',
    '你若殺了我，敢讓明天自己來嗎？',
    '別替我決定。把燈放下，讓我也能伸手。',
  ],
]
const fairy = '燈璃',
  traveler = '無名旅人',
  story = '殘響'
export const scenes = []
function add(id, realm, title, who, line, pose, gesture, fx, cue, track = 'lantern', boss = false) {
  const shot = { id, realm, title, who, line, pose, gesture, fx, cue, track, boss }
  shot.lines = linesFor(shot)
  const first = shot.lines[0]
  shot.who = first[0]
  shot.line = first[1]
  scenes.push(shot)
}
add(
  'wake',
  0,
  '最後的火種',
  fairy,
  '醒醒。先別問我是誰，替我擋一下風，好嗎？',
  'talk',
  'idle',
  'wake',
  'voice',
)
add(
  'altar',
  0,
  '燼之祭壇',
  fairy,
  '八族把招式留在火裡。伸手試試，也許有一招還記得你。',
  'guide',
  'reach',
  'shard',
  'open',
  'altar',
)
add(
  'return',
  0,
  '昨日的約定',
  traveler,
  '你又回來了。這回，別急著替所有人點燈。',
  'fear',
  'reveal',
  'return',
  'silk',
  'wander',
)
chapters.forEach(([title, intro, clue, challenge, rage, after], i) => {
  const key = (phase) => i + 1 + '-' + phase,
    name = ENEMY[foes[i]].name
  const dark = i > 3 ? 'wander' : 'lantern'
  add(
    key('enter'),
    i,
    title,
    fairy,
    intro,
    i === 6 ? 'joy' : i >= 4 ? 'sad' : 'guide',
    'idle',
    'enter',
    'voice',
    dark,
  )
  add(key('elite'), i, title, story, clue, 'fear', 'warn', 'shard', 'shard', 'wander')
  add(key('boss'), i, title, name, challenge, 'fear', 'idle', 'boss', 'eclipse', 'wander', true)
  add(key('half'), i, title, name, rage, 'fear', 'warn', 'rage', 'break', 'wander', true)
  const past = i === 4 || i === 5
  add(
    key('clear'),
    i,
    title,
    past ? traveler : fairy,
    after,
    i < 2 ? 'joy' : 'sad',
    past ? 'reveal' : 'bow',
    'free',
    'free',
    dark,
  )
})
add('purify', 2, '淨化', fairy, '鬆開手。你看，火裡的名字正往家裡飛。', 'joy', 'reach', 'free', 'free')
add(
  'absorb',
  3,
  '吸收',
  traveler,
  '他的力量是你的了。你還記得他的名字嗎？',
  'fear',
  'warn',
  'absorb',
  'king',
  'wander',
)
add(
  'leave',
  1,
  '留下',
  fairy,
  '把它留在這裡吧。說不定明天，有人會循著光找來。',
  'guide',
  'leave',
  'leave',
  'fade',
)
add(
  'rekindle',
  0,
  '重新點燃',
  fairy,
  '醒醒。先別問我是誰……咦，我是不是說過這句話？',
  'talk',
  'vanish',
  'wake',
  'open',
  'altar',
)
add(
  'king',
  7,
  '蝕日之王',
  traveler,
  '王座終於等到了主人。黑夜也有了你的聲音。',
  'fear',
  'reveal',
  'king',
  'king',
  'wander',
)
add(
  'release',
  5,
  '熄滅輪迴',
  story,
  '祭壇裂開了。天際的第一道光，沒有向任何人索取名字。',
  'joy',
  'vanish',
  'break',
  'break',
)
add(
  'last',
  6,
  '最後的燈',
  fairy,
  '我叫燈璃，是第一個走到這裡的旅人。等我一下……我想試試，赤腳踩在草上。',
  'sacrifice',
  'bow',
  'last',
  'free',
)
