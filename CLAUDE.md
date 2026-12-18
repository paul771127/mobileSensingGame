# 燼之旅開發交接

先閱讀 docs/ember-handoff.md、public/ember/art.js 和 server/index.js。使用 npm ci、npm test、npm start。保留 /ember 動作畫廊及其他既有遊戲。使用現有角色和動作，沿用斜上方第三人稱鏡頭。Claude Code 負責玩法程式和測試，美術與創意由 Codex 負責。需要新增美術時請列出資產清單。

第一階段請新增 /ember/play，先完成可玩的單人原型。開新旅途隨機抽種族和職業，支援八方向移動、閃身、四職攻擊、障礙碰撞、角靈追擊、受傷與勝敗重試。實測不能穿過燈座或隔柱傷人，攻擊時間與動畫同步。完成後報告啟動方法、按鍵、測試和未完成項目。

後續依交接文件加入多人合作、升級、八境各五小關及首領、通關點數、商店、職業解鎖和難度提升。

## 目前進度

第一階段已完成：`/ember/play` 可單人、同機合作與連線合作，內容為第一境夕楓城的五個小關與首領。做法、按鍵、測試與待補美術見 docs/ember-play.md。模型與姿勢取樣已抽到 public/ember/kit.js，畫廊與玩法共用；玩法規則在 public/ember/play/sim.js，不依賴瀏覽器，改動後請跑 npm test。

## 夕楓城美術已整合

以本分支的 `public/ember/play/` 為可玩版。請先讀 `docs/ember-maple.md` 和 `docs/ember-play.md`。敵人逐招檢視頁為 `/ember/play/studio.html`，美術測試為 `node test/maple-art.test.mjs`。沿用 `sim.js` 的接觸時刻與場地座標。開發下一境時請先為場地和敵人依 realm 選取模組，避免不同境共用 stage 索引。
