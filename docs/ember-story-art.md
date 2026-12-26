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

預覽與實戰共用 story/dialogue.js 的對話時間，動作先完成再持續待機。多人建議由房主或伺服器傳送一次性的事件 id 與起始時間，重連補當前進度。不要在演出層生成實體首領、重算傷害或結算獎勵。半血可用短字幕疊在戰鬥上，若全幕接管鏡頭請一併凍結模擬。由 Claude 實作劇情觸發、火種取捨、結局條件、已讀紀錄和多人同步。

## 聲音與祭壇

lantern 是燈璃主題，wander 用於無名旅人與蝕日，altar 為祭壇樂曲。三首原創配樂以 Sound 製作。chimes.wav 是獨立合成的 12 個音效，每格 2 秒，名稱和順序見 sound.js。共用 audio/mixer.js 的靜音、背景音樂與音效音量，close 會還原原本的曲目。需在使用者操作解鎖音訊之後播放。

正式祭壇已接好。altar-ui.js 先複製 own，執行 pull 或 refine 成功後照原流程存檔同步，最後才由 ritual(results, before) 顯示。十連依序重建每張卡的前一等級，燼砂兌換也可能只增加經驗。略過、Esc、收下不再發獎。演出用原先的 120 枚 SVG，四種品質用星數與顏色區分。單抽或燼砂升級顯示技能效果和代價變化。入口頁需引入 story/ritual.css。

npm test 包含 test/ember-story.test.mjs，涵蓋每段五個取樣時點的變換矩陣、場景移除、十連同招跨級與滿級溢出。手動驗收可用主選單預覽試單抽、十連與傳說「斷鞘」由 3 升 5，再回正式祭壇檢查餘額。

## 主線接線（Claude）

劇情已接進 `/ember/play` 的單人、同機與連線。規則在 `story/rules.js`（不依賴瀏覽器，由 `sim.js` 呼叫），畫面在 `story/theater.js`（沿用主畫面的 renderer，另開一個 Scene 畫 `stage()`，配樂用 `score()`），`play.js` 依快照播放。`new EmberSim({ story: true })` 才會播；正式遊戲與伺服器都開，測試預設關閉。

| 時機 | 分鏡 | 做法 |
| --- | --- | --- |
| 開新旅途 | wake，走過一趟以上的人再接 return | 全幕，戰場凍結（phase `story`） |
| 每境第 1 關進場 | N-enter | 全幕 |
| 第 4 關菁英倒下 | N-elite | 全幕，獎勵結算之後 |
| 第 8 關首領登場 | N-boss | 全幕 |
| 首領第一次跌破半血 | N-half | 只疊一句短字幕，不暫停戰鬥（事件帶 `brief: true`） |
| 首領倒下 | N-clear → 火種三選一 → purify／absorb／leave 其中一段 | 全幕；選擇沿用選強化的畫面 |
| 第八境選完火種 | rekindle／king／release／last 其中一段 | 全幕，播完才進結算畫面 |
| 主選單第一次開祭壇 | altar | 只在本機播，不進模擬 |

- **同步**：模擬每換一段送一次 `{k:'story', id}`，快照的 `story` 是 `{id, t, dur, skip:[已同意略過的旅人]}`，重連的人照 `t` 接上。每段長度由 `duration(id)` 決定，每句 4.4 秒，半血戰鬥字幕 4.5 秒。暫停時劇情也凍結。
- **快轉與略過**（使用者指定兩者都要有）：快轉＝跳到下一句，最後一句再按就進下一幕——攻擊鍵、Enter 或畫面上的「快轉」，換句 0.3 秒後才算（`FAST_AFTER`）。略過＝跳過整段——閃身鍵、Esc 或畫面上的「略過」，開演 0.6 秒後才算。手機手把同樣是攻擊快轉、閃身略過。單人與同機按一下就生效；連線要在場每個人都按（指令 `ember_cmd` 的 `fast`／`skip`，快照 `story.fast`／`story.skip` 是已同意的人），有人離開就不算他。隊上所有人都看過的分鏡不再播；火種結果與結局每次都播。
- **火種取捨**：每人一票，多數決，平手依淨化、留下、吸收；連線 15 秒未選就照游標投。淨化＝全隊回復 35% 體力；吸收＝全隊傷害 +10%，之後每位首領血量 +8%（可疊）；留下＝全隊體力上限 +12。效果只在這趟旅途內。
- **結局**：淨化最多→重新點燃，留下最多→熄滅輪迴，吸收最多→蝕日之王（同數時依這個順序）。隱藏結局「最後的燈」：整趟沒吸收過、淨化與留下各至少三次，而且隊上有人看過任何一個結局。快照的 `ending` 與 `flames` 給結算畫面用。
- **存檔**：`profile.story = { seen, endings, runs, last }`，存分鏡 id 不存索引；經 `perks.story` 帶進旅途，模擬用它判斷要不要播。`runs` 與 `endings` 在結算畫面以旅途 ID 去重記一次。
- **獎勵**：過關與通關的點數仍只由原本那一次 `settle` 結算，劇情只是把「進入過關／通關階段」延到播完之後，不另外發獎；祭壇演出照 Codex 的接法，沒有再扣點或發獎。

測試在 `test/ember-story.test.mjs` 後半與 `test/ember-net.test.mjs`。數值（35%、+10%、+8%、+12、隱藏結局條件）是 Claude 暫定的，要改請改 `story/rules.js` 開頭的常數與 `ending()`。

還缺的美術：火種三選一目前借用強化卡的圖示（愛心、劍、護符），需要淨化／吸收／留下三枚專用圖示；結算畫面只有結局名稱的文字，沒有四結局各自的插圖或徽記；手機手把在過場中沒有專用畫面（照常顯示按鈕，按攻擊即同意略過）。

## 對話版更新

42 段完整過場有角色交談，八段首領半血台詞維持短字幕。首玩由 wake 接 1-enter。預覽連播也會跳過獨立的祭壇教學與重試，止於最後一境，分歧與結局請從下拉選單選看。story/dialogue.js 提供每幕對話與秒數，story/conversation.js 依快照時間切換說話人、字幕和鏡頭。每幕長度請用 duration(id)，顯示用 shot.lines，半血提醒仍可讀 shot.who 和 shot.line。重啟伺服器並重新整理客戶端，讓多人用同一份時間表。影片及實戰皆為繁中字幕搭配音效和音樂，沒有語音配音。
