# 夕楓城聲音交接

目前八境配樂與切換方式請參閱 [七境交接](ember-realms.md)。
已接入 `/ember/play/` 的單人、同機及連線共用畫面。伺服器和前端請一起更新，保留 `sim.js` 的敵方受擊事件 `hit.job`，它代表攻擊者的職業。播放端不修改碰撞、技能時間或傷害。瀏覽器要先收到點按或鍵盤操作才會開啟聲音。右上角喇叭可靜音或分別調整配樂及音效，設定保存在本機 `ember-audio-v1`。

## 曲目

檔案都放在 `public/ember/play/audio/`。兩曲各 32 小節，採 Web Audio 循環。

- 《暮色過庭》 `courtyard.mp3`，106 BPM，72.45 秒。笛聲和撥弦交替，五個小關連續播放，過關和選強化時降低音量。
- 《落楓決》 `saint.mp3`，144 BPM，53.33 秒。第五小關預載，落楓劍聖登場時切入急促弦樂與低鼓。首領倒下時淡出，過境另有勝利短句。

戰敗與退出會停曲，重試依所在關卡選曲。切到背景時暫停音訊。戰鬥聲音已啟用於八境。購買成功與首次領點分別播放 purchase、award。

## 接點

`play.js` 每份新快照呼叫一次 `soundtrack(state)`。事件只消費一次，請勿逐渲染幀重送。離開呼叫 `soundtrack(null)`。`director.js` 比對新舊快照，`mixer.js` 處理緩衝、淡入淡出、左右聲像、同音合併和動態壓縮。

| 職業 | 起手 swing 事件 | 出招時機 | 命中 hit.job |
|---|---|---|---|
| 劍士 | swordGrip 拔刃 | swing 進度 0.313 時 swordCut 掃風 | 0 · swordHit 金屬顫音 |
| 重錘衛 | hammerLift 提錘 | 0.315 時 hammerFall，slam 觸發 quake | 1 · hammerHit 沉擊 |
| 星術師 | starGather 聚星 | cast 觸發 starCast，burst 觸發 splash | 2 · starHit 晶鈴 |
| 槍騎士 | spearGrip 握槍 | 0.295 時 spearThrust 短促破風 | 3 · spearHit 穿刺 |
| 雙刃客 | twinDraw | 0.24 與 0.536 各一次 twinCut | 4 · twinHit |
| 鳴鈴師 | bellLift | chime 播 bellRing，回復另加 restore | 5 · bellHit |
| 拳鬥士 | fistCoil | 0.36 fistRush，撞牆另加 wall | 6 · fistHit |
| 御風使 | fanOpen | 0.39 fanGust | 7 · fanHit |
| 機弩手 | bowLatch | 0.386 bowFire | 8 · bowHit |
| 盾衛 | shieldRaise | 0.45 shieldDrive，格擋另加 parry | 9 · shieldHit |
| 煉金師 | flaskShake | toss 播 flaskToss，落地 shatter，火場循環 burn | 10 · flaskHit |
| 輪刃使 | glaiveGrip | 0.365 glaiveSpin，回手 catch | 11 · glaiveHit |

雪兔族、潮鰓族、山狸族、花鹿族的提示分別使用 snow、tide、berry、bud 和 pickup。後五境各有第二階段短句，另有地縫、冰柱、稜鏡、快慢箭、燈火、晶核碎裂、狐仙分身與蝕刃落地聲。

進度指快照的正規化動作時間。命中依實際事件，空揮不播放命中聲，受阻由 block 事件觸發。敵人依狀態進入時播放蓄力、咬擊、聚火等聲音，火彈比對新飛彈 ID。首領連斬每刀各有預警與 slash 出刀聲，突進依 go 起跑，另有半血咆哮、落楓亂舞與葉刃落點、倒下。旅人另有閃身、完美閃避、受擊、倒地、復起和強化等提示。

## 維護

`cues.wav` 是 32 kHz 單聲道音效集，`cues.js` 記錄 91 段起點和長度（秒），兩檔同步更新。原創聲音皆由 `art-src/ember/score.py` 合成。正常遊玩直接使用已提交的音檔。重製需 Python、NumPy、SciPy 和 FFmpeg，從專案根目錄執行 `python3 art-src/ember/score.py`，可加 `music` 或 `fx` 僅重製其中一類。

執行 `npm test` 驗證音效切片、模擬事件及換曲邏輯。實機驗收時用手機喇叭和耳機各試一次，特別注意多人連擊下的首領預警、切換分頁後的恢復及戰敗重試。
