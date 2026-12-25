# 《最後的火種》演出交接

基於 Claude 的 1344196。執行 npm start，開啟 /ember/play/story.html，可從主選單的劇情預覽進入。含結局劇透。選幕後可重播、連播、開聲音，三個祭壇範例使用固定結果，不讀寫旅人存檔。直接跳幕可用 /ember/play/story.html#7-boss 或 #last。

## Claude 待接的事件

劇情資產集中在 public/ember/play/story/。script.js 的 scenes 是依序排列的 50 段分鏡與繁中台詞，who、line、title 可直接給字幕層。每段有穩定 id，勿將排序索引存檔。主線尚未自動觸發這些分鏡。

| id | 建議時機 |
| --- | --- |
| wake、altar、return | 初醒、首次造訪祭壇、無名旅人現身 |
| N-enter、N-elite | 第 N 境第 1 關進場、第 4 關菁英倒下。N 是 1 至 8 |
| N-boss、N-half、N-clear | 第 8 關首領登場、首次越過半血、擊敗。沿用 sim.js 的首領名稱與原模型 |
| purify、absorb、leave | 淨化、吸收、留下火種。一次只播放選中的結果 |
| rekindle、king、release、last | 重新點燃、蝕日之王、熄滅輪迴、最後的燈。依劇情紀錄選播一段 |

劇情先以八境共用的記憶祭壇為舞台，境別改變景物、天色、火種、日蝕及首領。要在戰場中直接出現角色，可單獨 import cast.js 的 dengli(parent)、nameless(parent)，使用 root 定位，呼叫 pose(秒數, 動作, 動作已過秒數)，最後 dispose()。燈璃有 idle、talk、joy、guide、fear、sad、sacrifice，旅人有 idle、reach、warn、bow、reveal、leave、vanish。last 的人形變化由舞台處理。

## 過場呼叫

沿用 studio.js 的平行光、半球光和透視鏡頭，在獨立 Three.Scene 內繪製。相機在 +Z，畫面中央偏下預留字幕。使用現有 renderer 切換 scene 就好，不需要多開 WebGL。由呼叫端提供時間、關閉與同意跳過的規則。

```js
import { scenes } from './story/script.js'
import { stage } from './story/stage.js'
import { score } from './story/sound.js'

const shot = scenes.find(s => s.id === '1-boss')
const view = stage(cutscene, shot)
const music = score(shot.track)
music.cue(shot.cue)
// 每幀執行，elapsed 和 dt 均為秒，暫停時凍結 elapsed
view.frame(elapsed, dt)
renderer.render(cutscene, camera)
// 自然結束、略過、離房與回主選單都需執行
view.dispose()
music.close()
```

預覽每段 6.5 秒，動作先完成再持續待機。多人建議由房主或伺服器傳送一次性的事件 id 與起始時間，重連補當前進度。不要在演出層生成實體首領、重算傷害或結算獎勵。半血可用短字幕疊在戰鬥上，若全幕接管鏡頭請一併凍結模擬。由 Claude 實作劇情觸發、火種取捨、結局條件、已讀紀錄和多人同步。

## 聲音與祭壇

lantern 是燈璃主題，wander 用於無名旅人與蝕日，altar 為祭壇樂曲。三首原創配樂以 Sound 製作。chimes.wav 是獨立合成的 12 個音效，每格 2 秒，名稱和順序見 sound.js。共用 audio/mixer.js 的靜音、背景音樂與音效音量，close 會還原原本的曲目。需在使用者操作解鎖音訊之後播放。

正式祭壇已接好。altar-ui.js 先複製 own，執行 pull 或 refine 成功後照原流程存檔同步，最後才由 ritual(results, before) 顯示。十連依序重建每張卡的前一等級，燼砂兌換也可能只增加經驗。略過、Esc、收下不再發獎。演出用原先的 120 枚 SVG，四種品質用星數與顏色區分。單抽或燼砂升級顯示技能效果和代價變化。入口頁需引入 story/ritual.css。

npm test 包含 test/ember-story.test.mjs，涵蓋每段五個取樣時點的變換矩陣、場景移除、十連同招跨級與滿級溢出。手動驗收可用主選單預覽試單抽、十連與傳說「斷鞘」由 3 升 5，再回正式祭壇檢查餘額。
