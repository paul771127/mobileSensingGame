# 體感 RPG — 給 Codex 的企劃交接（劇情・美術・整體設計）

這份文件交給負責**劇情、美術與整體遊戲設計**的 Codex session。程式（伺服器規則、手機感測、顯示端）由 Claude 負責，已經完成第一版：
引擎是**資料驅動**的，Codex 只要改 `server/rpg/content/` 的 JSON 與放 PNG 到 `public/assets/rpg/`，不需要動程式。

目前裡面的劇情、地圖、角色、敵人全部是**佔位版**（標題寫著「佔位」），用來驗證引擎能從「誕生」一路玩到「打倒魔王」。請整套重寫。

> **美術最重要的一句話**：畫面上現在的人物、敵人、頭像都是程式用幾何圖形畫的佔位圖，**不是**目標畫風，程式也畫不出目標畫風。
> 目標是《棕色塵埃 2》等級的日系手繪角色。請 Codex 用**圖像生成模型**（例如 gpt-image，透明背景、固定角色設定圖 + 多方向生成）或外部授權素材，依 §6 的尺寸 / 排版規格產出 PNG，放進 `public/assets/rpg/` 並列進 `manifest.json`，顯示端會立刻替換掉佔位圖。
> **角色是「骨架 + 零件」拼出來的（紙娃娃）**，不是一個角色一張圖：髮型、五官、上衣、下身、鞋、帽、配件、武器各是一層，`avatars.json` 用 JSON 選款式和顏色就能組出新角色（NPC、夥伴、換裝都靠這個）。美術要畫的是**零件**：每一層、每一款式一張 8 方向 × 4 格的圖（§6），所有零件共用同一個骨架版面。開 `http://<IP>:8443/rpg/avatar` 可以即時拼角色、看 8 方向走路與頭像、複製 JSON。
> 建議流程：先為「骨架」定一張基準圖（child / adult / elder 三種體型的 8 方向站姿），再以它為對位基準生成各零件；敵人只需要一張 3/4 側面立繪。

---

## 1. 遊戲是什麼

- 2.5D 日式王道 RPG，**即時動作戰鬥（ARPG）**：敵人直接在地圖上遊蕩、追擊，不切換戰鬥畫面。
- 畫面語言參考《棕色塵埃 2》：**3D 立體模型盤（diorama）＋ 高精細 2D 手繪角色立牌**，暖色主光、淺景深（tilt-shift）、柔和泛光，深色半透明 UI 配金邊。3D 場景、光影、後製由程式負責；角色 / 敵人 / 頭像的 2D 手繪由 Codex 產出（§6）。
- 角色立牌有 **8 方向**（下、左下、左、左上、上、右上、右、右下），主角、夥伴、NPC、敵人的朝向都是 8 方向；敵人只有一張圖，面向右時鏡射。
- **手機就是搖桿，感測器就是招式**：傾斜手機走路；戰鬥中**向前刺 = 攻擊、橫向揮 = 斬、手腕上抬 = 格擋（剛好擋到是完美格擋，敵人會硬直）**；技能不用選單，直接由感測器觸發：**大喊**（戰吼）、**持續哼唱**（治癒）、**原地轉一圈**（旋風斬）、**靜止兩秒**（集中回復）、**搖晃六下**（蓄力，下一擊加倍）、**按住 B 轉身對準再放開**（火球等遠程技）。手機螢幕只有 A / B / M 三個鍵、技能 / 道具快捷鈕與「鏡射」的選單（沒有感測器時也能點）。
- 從主角**剛出生**開始玩（第一個動作是對著手機「哭出來」），有城鎮、村莊、夥伴、魔王。
- 單人為主（一支手機；第二支手機加入時操作同一位主角，可輪流玩）。伺服器權威、電腦 / 電視顯示畫面。

遊玩方式：`npm start` → 電腦開 `http://<IP>:8443/rpg` → 手機掃 QR code。沒有手機時顯示端按任意鍵進入鍵盤模式（方向鍵 / Z / X / M / 空白鍵 / S / W / Q / E / H / V）。

---

## 2. 引擎已經能做的事（設計時可直接使用）

| 系統 | 內容 |
|---|---|
| 地圖 | ASCII 格子地圖、主題配色（village / field / forest / town / interior / castle）、傳送門、觸發區、NPC（站立 / 隨機走動、條件顯示）、物件（寶箱、記錄點、機關門）、依旗標改變地形（override）、**野外敵人生成點**（`spawns`：巢穴位置、遊蕩半徑、重生秒數、條件） |
| 劇情腳本 | 對話（說話者 + 頭像）、選項、條件分支、旗標、道具 / 金幣、夥伴加入 / 離開、戰鬥、傳送、章節標題卡（直書）、淡出、取名、商店、旅店、記錄、感測器挑戰（可要求重試） |
| 即時戰鬥 | 敵人 AI：遊蕩 → 發現主角追擊 → **蓄力（地面有紅色預告：扇形 = 直擊、圓圈 = 範圍、長條 = 衝撞 / 投射）** → 出招 → 硬直。玩家：刺 / 揮攻擊（手勢力道 = 傷害，力道 ≥ 0.85 會心並打斷蓄力）、上抬格擋（直擊 / 投射 ×0.3，完美格擋 0 傷害 + 敵人硬直；範圍技 ×0.5，要走開）、受傷無敵 0.6 秒、感測器技能（冷卻 + MP，MP 自動回復）、夥伴 AI（自動放技 / 補血 / 普攻，倒下 12 秒後爬起）、投射物、Boss 階段（血量門檻 → 台詞、換招、加攻）、召喚、經驗 / 升級 / 學技、掉落、重生 |
| 其他 | 隨時存檔（跟著手機）、記錄點 / 旅店更新復活點、主角倒下後復活（金幣減半）、結局畫面、試玩戰鬥模式（標題選單第三項：直接在野外開打） |

### 戰鬥技能的觸發方式（`skills.json` 的 `trigger`）

| trigger | 玩家動作 | 建議用途 |
|---|---|---|
| `swing` | 橫向揮手機 | 斬擊、風刃（有這類技能時橫揮就放技，沒 MP 退回普通橫揮） |
| `thrust` | 向前刺 | 突刺技（同上） |
| `shout` | 對手機大喊（音量 ≥ 0.6） | 戰吼、咆哮 |
| `chant` | 持續發聲 1.2 秒 | 治癒之歌、詠唱 |
| `spin` | 一秒內轉滿 360° | 旋風斬 |
| `steady` | 靜止不動 2 秒（沒在移動、附近 1 秒內沒危險） | 集中回復、潛行 |
| `shake` | 上下搖 6 下 | 蓄力（沒有 shake 技能時預設 = 下一擊 ×2） |
| `aim` | 按住 B、轉身對準目標、放開 | 火球、弓箭（±25° 內有敵人會自動吸附） |

技能欄位：`shape`（cone 扇形：`range` + `angle`；circle 圓：`radius`；projectile 飛行物：`speed` + `range`；self / ally / allies）、`cooldown` 秒、`mp`、`power`、`buff: {stat, mul, duration, who}`。

敵人招式欄位：`type`（`strike` 直擊：`range`；`slam` 範圍：`radius`；`charge` 衝撞（需要直線沒牆）；`projectile` 投射；`buff`；`summon`：`summon: [敵人id...]`）、`windup` 蓄力秒數（越長越好躲、傷害可以越高）、`defend` 建議（raise / dodge，手機提示用）。
敵人欄位：`speed` 格/秒、`aggro` 發現距離、`range` 普攻距離、`windup`、`cooldown` 硬直秒、`moves`（依距離自動只抽合適的招）。

### 劇情用感測器挑戰一覽（`sensor` 指令可填的值）

| id | 玩家要做的事 | 用途建議 | 時長 |
|---|---|---|---|
| `thrust` | 圓圈縮到最小時手機**向前短推**（時機 + 力道） | 劍 / 槍普通攻擊、突刺技 | 2.4 s |
| `swing` | 圓圈縮到最小時手機**橫向揮** | 斬擊、杖擊、風刃 | 2.4 s |
| `raise` | 限時內**手腕上抬** | 敵人攻擊的格擋（`defend: "raise"`） | 1.3 s |
| `dodge` | 限時內**往左 / 右傾斜** | 敵人攻擊的閃避（`defend: "dodge"`） | 1.3 s |
| `shout` | **大聲喊**，取最大音量 | 戰吼、咆哮魔法、叫醒 / 嚇跑 | 2 s |
| `chant` | **持續發聲**（哼唱），中斷扣分 | 治癒之歌、詠唱 | 3 s |
| `blow` | **持續吹氣**（低門檻） | 吹熄火焰、吹動風車、吹散霧 | 2.5 s |
| `pitch` | 發出**高音**（可設 `min_hz`） | 共鳴水晶、呼喚鳥 | 2 s |
| `spin` | **像方向盤一樣轉手機**，累計角度 | 旋風斬、轉動齒輪 | 2 s |
| `aim` | **轉身**讓手機正對畫面箭頭方向（相對校正時的「北方」），按 A 或對準 0.5 秒 | 火球、弓箭、星圖門、指南針謎題 | 3.5 s |
| `shake` | **上下搖**，數次數 | 蓄力、掙脫束縛、搖果樹 | 2 s |
| `steady` | **完全靜止** | 集中、吊橋、潛行、調息回復 | 2.5 s |
| `tiltseq` | 依序**往箭頭方向傾斜** | 連續技、舞步、密碼 | 4 s |
| `mash` | **連按 A** | 推門、拔劍、拉繩 | 2 s |

結果 0–1；`>=0.85` PERFECT、`>=0.5` GOOD、`>=0.2` OK、其餘 MISS。腳本裡的 `sensor` 可用 `min` + `retry` 要求達標才過關。
每個挑戰在手機上都有備援按鈕（例如「刺！」），所以設計時不用擔心沒有麥克風的玩家。這些挑戰現在只用在**劇情與機關**（教學、吹熄、過橋、星圖門…），戰鬥本身是即時制。

---

## 3. 請 Codex 交付的東西

1. **故事與世界觀**：遊戲名稱、副標題、主角設定（名字由玩家取）、從誕生 → 童年 → 啟程 → 數個章節 → 魔王 → 結局的大綱；每章的村莊 / 城鎮 / 地城、夥伴加入時機與理由、支線。寫成 `story.json` 的腳本（格式見 §4）。序章請保留「出生時對著手機哭」「童年學走路（傾斜）」「學劍（刺）」這類**用感測器當教學**的橋段，可以改寫文字與情境。
2. **地圖**：每張地圖一個 JSON（§5）。王道 RPG 需要至少：故鄉村、數個城鎮（旅店、商店、記錄點、有台詞的 NPC）、平原 / 森林 / 洞窟 / 城堡等地城、魔王城。地城請設計**用感測器解的機關**（吹熄、吶喊、靜止過橋、對準方向、連續傾斜密碼…）。
3. **角色 / 夥伴**（`characters.json`）：數值、成長、技能學習等級、普通攻擊用哪個感測器動作、台詞口吻。
4. **技能表**（`skills.json`）：玩家技能每招一個 `trigger`（感測器動作）與形狀 / 冷卻；敵人招式標 `type` / `windup` / `defend`。設計原則：**每種感測器動作都要有用武之地**（喊、唱、轉、靜、搖、瞄準），Boss 戰最好逼玩家交替使用。
5. **敵人 / Boss**（`enemies.json`）：外觀描述、數值（HP 要以「幾下打死」思考：小怪 3–5 下、Boss 25–50 下）、移動 / 索敵 / 蓄力參數、招式權重、Boss 階段台詞。地圖上放 `spawns`。
6. **道具 / 商店**（`items.json`、`shops.json`）。
7. **角色外觀**：每個角色 / NPC 在 `avatars.json` 的 `presets`（或角色 / NPC 自己的 `appearance`）用零件款式 + 顏色描述；款式清單見 `public/rpg/avatar.js` 的 `SLOTS`（體型 child / adult / elder、髮型 9 種、眼睛 5、眉 4、嘴 5、鬍 5、上衣 8、下身 4、鞋 4、帽 9、配件 8、武器 8）。用 `/rpg/avatar` 編輯器拼好直接複製 JSON。需要新款式（例如新髮型、新武器）時列清單給程式端，程式端加佔位畫法與層名後，美術零件照 §6 補圖即可。
8. **美術**：依 §6 規格產出 PNG，放進 `public/assets/rpg/` 並列進 `manifest.json`。**風格：《棕色塵埃 2》**——高精細日系手繪動畫角色（乾淨線稿、賽璐璐 + 柔和漸層、髮絲 / 布料 / 金屬質感、大眼高光），地圖上的行走圖約 3 頭身、立繪 / 頭像正常比例；敵人要一眼看出是什麼，Boss 要有份量。色調偏暖、低飽和背景襯高飽和角色；UI 色票：墨 `#0c0a14`、金 `#c9a86a` / `#e8c35a`、米白 `#fff3dc`、紅 `#ff5a5a`、藍 `#8ad8ff`。
9. **音樂 / 音效清單**（選配）：地圖的 `music` 欄位目前只是 id，程式還沒播放；請先列出需要的曲目與情境，之後接 `public/assets/rpg/music/<id>.mp3`。

數值平衡參考（即時制）：物理傷害 ≈ `(攻×1.3 − 防×0.7) × 技能威力 × (0.7 + 0.6×手勢力道)`，力道 ≥ 0.85 會心 ×1.4，蓄力 ×2；魔法用 `魔×1.6 − 防×0.5`。敵人打主角同公式；格擋 ×0.3 / 完美 0 / 範圍技 ×0.5。升級所需經驗 `15 × Lv^1.6`。佔位版 1 級主角（攻 9）打史萊姆（HP 30）3 下、3 級打狼王（HP 300）約 22 下，不格擋會被狼王打死，格擋 / 走位得當就能贏。

驗收：`npm test` 會跑語法檢查與無頭模擬；`RPG_STRICT=1 npm start` 會在內容有錯（傳送門指到牆裡、腳本 id 不存在…）時拒絕啟動並列出問題。改完內容請至少跑一次。

---

## 4. 劇情腳本格式（`server/rpg/content/story.json`）

```json
{ "scripts": { "腳本id": [ ["指令", 參數...], ... ] } }
```

文字裡可用 `{hero}`（主角名）、`{任何旗標}`、`{result}`（上一個挑戰 0–1 或戰鬥 win/lose/flee）。

| 指令 | 說明 |
|---|---|
| `["say", 說話者, 文字]` | 對話。說話者為隊員名或 NPC 名時自動帶頭像；空字串 = 旁白 |
| `["say", 說話者, 文字, {"expr": "smile"}]` | 對話時說話者換表情（地圖上的立牌與對話頭像一起換），這句結束就回中性。不寫 = 中性。可用表情：`neutral` `smile` |
| `["expr", 說話者名或 NPC id, "smile", 秒數]` | 讓角色維持某個表情；省略秒數 = 直到再下 `["expr", 誰, "neutral"]`。戰鬥勝利時隊伍會自動笑 2.5 秒 |
| `["choice", 問題, [ {"text":"選項","then":[...]} , ... ]]` | 選項；`then` 是子腳本 |
| `["if", 條件, [then], [else]]` | 條件見下 |
| `["set", 旗標, 值]`、`["add", 旗標, 增量]` | 值可寫 `"{result}"` |
| `["give", 道具id, 數量]`、`["take", 道具id, 數量]`、`["gold", 增減]` | |
| `["join", 角色id]`、`["leave", 角色id]` | 夥伴 |
| `["battle", 敵人id 或 [多個id], {"boss":true, "loseScript":"id", "canFlee":true, "at":[[x,y],...]}]` | 在主角面前生成這群敵人（即時戰鬥，腳本等到全部打倒才繼續，`result` = `win`）；主角倒下時有 `loseScript` 就跑它，否則 Game Over。`boss` 顯示大血條、`canFlee` 允許走出傳送門逃離、`at` 指定生成格 |
| `["sensor", 挑戰id, {"min":0.5, "retry":true, "fail":"失敗提示", "count":3, "seconds":3, "deg":0, "tol":30, "dir":"left", "seq":["up","left"], "target":10, "hint":"自訂提示"}, "標題文字"]` | 感測器挑戰 |
| `["warp", 地圖id, x, y]` | 淡出傳送 |
| `["title", 大字, 小字]` | 章節標題卡（直書） |
| `["fade"]`、`["wait", 秒]`、`["fx", "flash"]` | 演出 |
| `["name", 提示]` | 玩家輸入主角名字 |
| `["shop", 商店id]`、`["heal"]`、`["respawn"]`（把復活點設在這裡）、`["save"]`、`["damage", 數值]` | |
| `["npc", npc_id, {"x":,"y":,"facing":}]`、`["emote", npc_id, "!"]` | 移動 NPC / 冒出符號 |
| `["call", 腳本id]`、`["ending"]` | 呼叫其他腳本 / 進結局 |

條件語法：`flag`、`!flag`、`flag>=3`、`flag==abc`、`has:道具id`、`party:角色id`、`gold>=8`、`lv>=5`、`result>=0.5`、`result==win`，可用 `&&` 串接。
常用旗標：`age`（序章年齡）、`chapter`（章節，NPC 台詞用）。

---

## 5. 地圖格式（`server/rpg/content/maps/<id>.json`）

```json
{
  "id": "home", "name": "橡樹村", "theme": "village", "music": "village",
  "tiles": [ "TTTTT", "T..=T", "TTT=T" ],
  "spawn": { "x": 3, "y": 1 },
  "spawns": [ { "enemy": "slime", "x": 6, "y": 3, "r": 2.5, "respawn": 25, "cond": "chapter>=2" } ],
  "npcs": [ { "id": "elder", "name": "村長", "sprite": "elder", "x": 2, "y": 1, "facing": "down", "behavior": "still|wander", "script": "talk_elder", "cond": "!quest_done",
             "appearance": { "hat": "crown", "topColor": "#7e5fb8" } } ],
  // sprite = avatars.json 的 preset 名稱（外觀基底）；appearance 可覆寫任一欄位；facing 可用 8 方向名稱（down downleft left upleft up upright right downright）
  "objects": [ { "id": "c1", "kind": "chest", "x": 1, "y": 1, "item": "herb", "qty": 2 },
               { "id": "s1", "kind": "save", "x": 2, "y": 2 },
               { "id": "door1", "kind": "gate", "sprite": "golem_door", "x": 3, "y": 0, "script": "open_door", "cond": "!door_open" } ],
  "overrides": [ { "flag": "door_open", "x": 3, "y": 0, "tile": "." } ],
  "triggers": [ { "id": "boss", "x": 1, "y": 1, "w": 3, "h": 1, "script": "boss_fight", "cond": "!boss_done", "once": true } ],
  "portals": [ { "x": 3, "y": 2, "to": "field", "tx": 15, "ty": 1, "cond": "age>=16" } ]
}
```

- 每列長度必須相同；座標 x = 欄、y = 列，從 0 起算。
- 地形字元：`.` 草 / 地板　`=` 道路　`~` 水（不可走）　`T` 樹　`#` 岩石 / 城牆　`W` 建築牆　`H` 房屋（實心方塊）　`D` 門（可走，放傳送門）　`-` 柵欄　`^` 山　`f` 火焰（不可走，配合 override 熄滅）　`*` 花草　`b` 吊橋　`:` 地毯　`,` 沙　`_` 石地板。
- 不可走：`# T ~ W H R - ^ f`。NPC、寶箱、機關門所在格也不可走。
- 玩家面向某格按 A 會對話 / 開寶箱 / 觸發機關；站在記錄點上按 A 也可以。
- `spawns`：野外敵人的巢穴（必須是可走格）。`r` 遊蕩半徑、`respawn` 打倒後幾秒重生（遠離主角時才重生）、`cond` 條件。敵人會在 `aggro` 距離內發現主角追上來，玩家走出傳送門就能甩掉（劇情戰除外）。
- `theme` 決定配色、天空、霧與光：village / field / forest（綠霧）/ town / interior / castle（暗紫）。

---

## 6. 美術規格（`public/assets/rpg/`，列進 `manifest.json` 的 `files` 才會載入）

目標畫面：**3D 立體模型盤上站著 2D 手繪角色**（《棕色塵埃 2》）。地形、房屋、樹、水、光影、景深、泛光都是程式畫的 3D；Codex 負責的是「貼在場景裡的 2D 畫」。所有圖都用線性過濾顯示（不是像素風），請直接畫高解析。

| 路徑 | 規格 |
|---|---|
| `parts/<層>/<款式>.png` | **角色零件（主要交付物）**：每張 **4 欄 × 8 列**，每格 **192×256**（整張 768×2048），透明背景。列順序：**下、左下、左、左上、上、右上、右、右下**；欄：0 站立、1 走路 A、2 站立、3 走路 B。**所有零件共用同一個骨架版面**（腳底貼齊格子底緣、頭心約在格子上方 1/3、角色佔格寬約 60%），顯示端只是把各層依序疊起來，所以每層都要畫滿該層在 32 格裡的樣子（含走路時手腳位置）。層名與款式名：`legs / arm / head`（款式 = 體型 child adult elder）、`face`（款式 = 眼睛 round sharp happy dot big，含眉與嘴）、`beard`、`hairBack` / `hairFront`（款式 = 髮型 short bob long ponytail spiky bun braid curly）、`top`（tunic robe dress armor vest apron coat kimono）、`bottom`（pants shorts skirt）、`shoes`（boots shoes sandals）、`hat`（cap hood crown helmet ribbon witch headband circlet）、`accBack` / `accFront`（scarf cape glasses earrings bag belt necklace）、`weapon`（sword staff spear dagger bow axe wand）。PNG 零件的顏色以圖為準（`avatars.json` 的顏色欄位只影響程式畫的佔位零件），所以不同膚色 / 髮色請出成不同款式名（例如 `long_teal`），並把新款式名列給程式端加進 `SLOTS`。先交 `hero` 與 `mina` 會用到的零件即可，其餘角色由同一批零件換款式組成。約 3 頭身、乾淨線稿 + 賽璐璐上色 + 柔和漸層 |
| `sprites/<sprite>.png` | （可選）整張角色行走圖，會蓋過零件合成：同樣 **4 欄 × 8 列、192×256**。只建議用在零件系統做不出的特殊角色（魔王人形態等） |
| `enemies/<sprite>.png` | 敵人立繪 **512×512** 透明背景，腳底貼齊底緣，朝向畫面左下 3/4 側面；`size` 欄位控制畫面大小（史萊姆 1、Boss 2–2.6）。受擊會整張閃紅、死亡會淡出上飄，所以不需要分動作 |
| `portraits/<id>.png` | 對話 / 隊伍卡頭像 **512×512**，胸像、正常比例、精細上色（這是最接近「棕色塵埃 2 立繪」的地方，請最用心）；背景透明或深色。沒有圖時程式用零件合成頭像 |
| `parts/face/<眼睛款式>_smile.png` | **笑臉零件**（表情系統）：版面與 `face/<眼睛款式>.png` 完全相同（8 方向 × 4 格），只換成笑的眼睛與嘴。走路一律用中性臉；說話指定 `smile` 或戰鬥勝利時才換。沒有這張圖就退回中性臉，可以分批交付。目前需要：`round_smile` `big_smile` `sharp_smile` `happy_smile` `dot_smile` |
| `portraits/<id>_smile.png` | 笑臉頭像（可選），512×512，與 `portraits/<id>.png` 同構圖只換表情；說話指定 `smile` 時使用，沒有就用一般頭像 |
| `parts/<層>/<款式>.<體型>.png` | **體型專屬零件**（可選）：同一款頭髮 / 帽子 / 臉 / 配件套在不同頭型上對不準時，另畫一張給那個體型，例：`parts/hairFront/short.child.png`（小孩頭比較寬）。只限頭部周圍的層：`face` `beard` `hairBack` `hairFront` `hat` `accBack` `accFront`。體型名：`child` `adult` `elder`（`adult_tan` 共用 `adult`）。表情版寫成 `face/round_smile.child.png`。沒有這張就用通用版。在 `/rpg/avatar` 換體型就能檢查。 |
| `objects/<kind>.png` | 立牌物件 **256×320**，底緣為地面：chest chest_open save wisp fire golem_door star_door（機關門可自訂新名字，填在物件的 `sprite`）。樹、花、門、山、房子現在是 3D，不需要圖 |
| `bg/<theme>.png` | 目前不用（沒有戰鬥畫面）。日後若要做章節插圖 / 過場 CG 可用 **1920×1080** |
| `tiles/`（尚未支援） | 地形由程式畫；若要自訂貼圖（128×128 可重複）請先告知程式端 |

缺檔時一律用程式畫的佔位圖，所以可以分批交付。單檔建議 < 500 KB（PNG）。

---

## 7. 專案位置

```
server/rpg/game.js       規則與狀態（世界、選單、存檔）
server/rpg/dir.js        8 方向（名稱、向量、量化、面前格）
server/rpg/content/avatars.json  角色外觀預設（紙娃娃 JSON）
public/rpg/avatar.js     角色骨架 + 零件：合成 8 方向行走圖與頭像（伺服器也用它驗證款式名）
public/rpg/avatar.html   角色編輯器（/rpg/avatar）
server/rpg/combat.js     即時戰鬥（敵人 AI、玩家攻擊 / 格擋 / 感測器技能、夥伴 AI、投射物）
server/rpg/script.js     劇情腳本直譯器、條件語法
server/rpg/challenge.js  感測器挑戰判定
server/rpg/content/      ← Codex 編輯這裡
public/assets/rpg/       ← Codex 放美術這裡
public/rpg/display.js    Three.js 顯示端：3D 模型盤、光影、景深 / 泛光後製、UI（佔位美術也在這裡畫）
public/rpg/controller.js 手機控制器
test/rpg-loop.test.mjs   無頭模擬：從誕生打到魔王（改劇情後請一併更新測試路線）
```
