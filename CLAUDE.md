# 燼之旅開發交接

先閱讀 docs/ember-handoff.md、public/ember/art.js 和 server/index.js。使用 npm ci、npm test、npm start。保留 /ember 動作畫廊及其他既有遊戲。使用現有角色和動作，沿用斜上方第三人稱鏡頭。Claude Code 負責玩法程式和測試，美術與創意由 Codex 負責。需要新增美術時請列出資產清單。

第一階段請新增 /ember/play，先完成可玩的單人原型。開新旅途隨機抽種族和職業，支援八方向移動、閃身、四職攻擊、障礙碰撞、角靈追擊、受傷與勝敗重試。實測不能穿過燈座或隔柱傷人，攻擊時間與動畫同步。完成後報告啟動方法、按鍵、測試和未完成項目。

後續依交接文件加入多人合作、升級、八境各八關、通關點數、商店、職業解鎖和難度提升。

## 目前進度

第一至四階段與八境已完成：`/ember/play` 可單人、同機合作與連線合作，內容為八境表的八境（夕楓城至蝕日殿），每境八關，第 4 關固定菁英、第 8 關固定首領；有升級與強化選擇、通關點數與餘燼商店、職業解鎖、難度提升。夕楓城已用 Codex 的正式美術（maple-*.js），第二、三境已接上 realms.js 與 realm-cast.js。經驗與等級每位旅人各自計算（依傷害比例分配），不做隊伍共用池——這是使用者指定的。境名與首領一律照 docs/ember-handoff.md 的八境表（第四境是熔火峰），不要自創名稱。做法、按鍵、測試與美術交接見 docs/ember-play.md。模型與姿勢取樣已抽到 public/ember/kit.js，畫廊與玩法共用；玩法規則在 public/ember/play/sim.js，永久資料（點數、商店）規則在 public/ember/play/meta.js，兩者都不依賴瀏覽器，改動後請跑 npm test。前三境的場地在 sim.js 的 `WORLDS`，後五境每小關的掩體在 `COVER`（由 `worldAt(境, 小關)` 產生，realms.js 的 `layout` 讀同一份）；各境的波次在 `REALMS`。

## 夕楓城美術已整合

以本分支的 `public/ember/play/` 為可玩版。請先讀 `docs/ember-maple.md` 和 `docs/ember-play.md`。敵人逐招檢視頁為 `/ember/play/studio.html`，美術測試為 `node test/maple-art.test.mjs`。沿用 `sim.js` 的接觸時刻與場地座標。開發下一境時請先為場地和敵人依 realm 選取模組，避免不同境共用 stage 索引。

夕楓城前七關與落楓劍聖的配樂、四職及敵人音效已接入。請讀 [聲音交接](docs/ember-audio.md)，保留敵方受擊事件的攻擊者職業欄位 `hit.job`，前後端一起更新。

八族十二職美術已在 /ember 動作畫廊展示，也已接入實戰：`/ember/play` 的單人、合作、連線都會抽八族與已解鎖的十二職，後八職各 80 點解鎖。規格見 [新增旅人設計與接觸時間](docs/ember-travelers.md)，數值在 `sim.js` 的 `JOB`（近戰六職——劍士、重錘衛、槍騎士、雙刃客、拳鬥士、盾衛——出手快三成是使用者指定的，`MELEE_HASTE`；JOB 表與畫廊的 kit.swingScale 保留美術原速，實戰畫面讀換算後的 `JOB[job].scale`），飛行道具與持續區域是快照的 `shots`、`zones`。後八職的音效、圖示與實戰特效已接入，事件規格在 `docs/ember-play.md` 的「七、八族十二職」。

## 雙倍地圖及七境巡覽

請先看 [七境交接](docs/ember-realms.md)。第二至八境都已接入實戰，場景、敵人、首領、預演特效與音樂也可在 /ember/play/realms.html 查看。後五境的菁英、晶核與部分特效已接入，事件規格在 `docs/ember-play.md` 的「八、後五境」。地圖面積已擴為兩倍，請共用 MAIN、PATH 和對應小關的掩體資料。

## 落敗後的進度

請讀 [原關重試與永久成長](docs/ember-rekindle.md)。落敗後沒有原關重試，結算畫面只能開新旅途從頭來——這是使用者指定的（按鈕已移除，伺服器不接受 retry 指令；`sim.retry` 只留作模擬端測試用，不要再接回介面）。點數與商店照舊保留。逐關獎勵（小關 4、境主 10、有交戰的落敗 8）、落敗畫面的商店與重試前選強化都已接入：模擬端 `sim.settle` 每場結算一次，存檔端 `meta.claimStage` 以旅途 ID 加序號去重，和全破的 `claim` 分開。結算畫面沿用 rekindle.js 的元件。

## 技能流派

請讀 [十二職流派與專精](docs/ember-paths.md)。選卡、試選和遊戲共用 paths.js 與 sim.js，保留快照和重連座位的 build。流派、專精與奇遇是隨機附在強化卡上的，沒有固定第幾次出現——這是使用者指定的。單人及同機不倒數，連線 15 秒。試選入口為 /ember/play/paths.html。同職多流派按取得順序出招，個別精修。場內掉落、機關和補給規則見同一份文件。升級回復兩成體力是使用者指定的（`sim.js` 的 `LEVEL_HEAL`），其餘回血只靠拾取補給。盾衛替自己與身旁旅人上盾（`JOB[9]` 的 aegis 系列）、煉金師提高補血品掉落（`JOB[10].potion` 與 `wild.js` 的 `ALCHEMIST_HEART`）也是使用者指定的。路線和奇遇只保留到本趟結束，商店與點數維持跨旅途。

## 岔路、傳說裝備、奇遇與手機手把

請讀 [岔路與旅金](docs/ember-journey.md)。戰鬥和選擇共用 journey.js 與 sim.js，旅金只屬於當趟旅途。進場交易不可因重試而重複領取。手機手把在主選單配對，與多人房間碼分開。同機依座位配對，手機可校正方向和直接選卡。手機手把可選直拿或橫拿，畫面固定在握法方向、不跟系統自動旋轉，校正依握法換算（pad-hold.js）——這是使用者指定的。手把畫面大小固定，連點兩下或雙指都不能放大（pad.html 的 viewport 與 touch-action、pad.js 的觸控攔截）——也是使用者指定的。八族衝刺與人數倍率見同一份文件。

## 種族大招與詠唱

每族一招大招（`sim.js` 的 `ULTS`，規格見 docs/ember-travelers.md 的「種族大招」）：手機上下搖晃或按住詠唱鍵 各族指定時間（1.5～3 秒）後施放，被打中就中斷，冷卻依強度而定且全部在 30 秒內——這是使用者指定的。閃身冷卻不能被任何卡片、裝備或被動縮短，原本縮短閃身冷卻的（凝神、流雲、風神之羽、踏雪）一律改成縮短大招冷卻——也是使用者指定的。輸入欄位是 `c`，前後端與手把（pad.js、pair-pad.js、server/ember-pad.js、server/ember.js）一起更新。八族施放與詠唱動作在 ultimate-art.js，主畫面與手機共用 ultimate-ui.js，音效由 audio/mixer.js 播放 ultimates.wav。接線與測試見 docs/ember-travelers.md。更新時一起部署 server/ember-pad.js、server/ember.js 和網頁。

## 燼之祭壇

[傳承技能原型與資料格式](docs/ember-altar.md) 收錄十二職 120 招及五級成長。試抽頁位於 `/ember/altar.html`，與正式遊戲存檔分開。

120 招已備妥動作、五級特效、SVG 及音效。展示頁為 `/ember/play/legacy.html`。120 招已接進實戰（單人、同機、連線）：規則在 `legacy/rules.js`，由 `sim.js` 在出招、命中、受傷等時機呼叫；抽選、升級與配裝在 `legacy/altar.js`，存在存檔的 `altar`，畫面是主選單的「燼之祭壇」（`altar-ui.js`）。單抽 100 點、十連 950 點是使用者指定的（`altar.js` 的 `COST`）。技能資料 `legacy/skills.js` 由 `node scripts/legacy-skills.mjs` 從 `altar.json` 產生，不要手改。輸入欄位是 `s`（累計按下次數），前後端與手把一起更新；每次發動只送一次 `legacy` 事件。接線、和說明文字的出入與缺的美術見 [實戰接線](docs/ember-altar.md#實戰接線)，測試為 `node test/ember-altar.test.mjs`。

## 最後的火種與祭壇演出

請先讀 docs/ember-story-art.md。/ember/play/story.html 有 50 段分鏡、燈璃、無名旅人、八境首領、四結局及祭壇試演。劇情已接進實戰（單人、同機、連線）：規則在 `story/rules.js`、播放在 `story/theater.js`，`EmberSim` 要給 `story: true` 才播（測試預設關閉）；觸發時機、快轉到下一句與略過整段（兩者都要保留是使用者指定的；連線需全員同意）、火種三選一、四結局與隱藏結局、`profile.story` 存檔見 docs/ember-story-art.md 的「主線接線」。劇情不另外發獎，點數仍只由原本的 `settle` 結算一次。請沿用 story/script.js 的 id。正式祭壇已於 altar-ui.js 接上單抽、十連與燼砂強化演出，不要再次扣點或發獎。

## 連線順暢度與部署

部署說明見 docs/deploy.md：網頁全部用相對路徑（可掛在 /game/ 這類子路徑下），WebSocket 連「網站根目錄/ws」，新增連結或資源時不要寫以 / 開頭的絕對路徑。連線模式伺服器照時刻表每秒廣播 30 次（`server/ember.js`），客戶端用 `net-smooth.js` 內插別人與敵人、預測自己的走動（快照的 `ms` 是目前走動速度，不能自由走動時為 0）；只影響畫在哪，判定仍以伺服器為準。測試為 `node test/ember-smooth.test.mjs`。

## 操作方式（使用者指定）

電腦版強制用手機手把：鍵盤、滑鼠與實體手把都不能操作旅人（`play.js` 的 `localInputs`、`keyDown`），鍵盤只留 P 暫停與劇情的 Enter／Esc；開始前每位旅人都要有配對好的手機（`needPads`），手機斷線會自動暫停，暫停畫面有「配對手機手把」。配對碼存在分頁的 sessionStorage，重新整理後伺服器保留配對 120 秒可接回（`server/ember-pad.js` 的 `GRACE_MS`）。手機版（觸控裝置，`MOBILE`）用這支手機自己的傾斜操作，畫面上方有「校正」，其他操作和手機手把相同（搖晃詠唱、手勢放傳承），畫面上只有衝刺與攻擊兩顆鈕、縮小排在螢幕底部，沒有傳承與詠唱鈕；虛擬搖桿和這兩顆鈕只在沒有感測器時出現。每一關開始前倒數 3 秒（`sim.js` 的 `READY_SECONDS`），這趟旅途每位旅人都按過一次「校正」才開打（`opts.ready`，測試預設關閉；輸入欄位 `zero` 是累計次數，快照的 `ready` 是 `{left, wait}`）。這些都不要改回去。
