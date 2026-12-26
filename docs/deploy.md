# 部署到子路徑（例如 https://forgelab.stream/game/）

## 架構

- 一支 Node.js 程式（`server/index.js`，ESM）同時提供靜態網頁與 WebSocket，沒有建置步驟、沒有資料庫。
- 依賴只有 `ws`、`qrcode`、`three`（都是純 JavaScript，沒有原生模組）。`three` 由伺服器從 `node_modules/three` 以 `/vendor/three/…` 提供，所以前端不能只當靜態檔案放，要連同 Node 一起跑。
- 開發與測試用的是 Node.js 22；建議用 Node.js 22 LTS（20 應可，未測）。
- 玩家同步只用原生 WebSocket（`ws` 套件，不是 Socket.IO、不用 WebRTC／UDP）。連線路徑是「網站根目錄 + `ws`」，掛在 `/game/` 時就是 `wss://forgelab.stream/game/ws`。伺服器不檢查路徑，任何路徑的升級請求都接受。
- 網頁裡的資源、連結、QR 碼與 WebSocket 全部是相對路徑，可以放在任何子路徑下。目錄頁（`/ember`、`/ember/play`、`/island`）會用相對轉址補上結尾斜線。

## 環境變數

| 變數 | 預設 | 說明 |
| --- | --- | --- |
| `PORT` | 8443 | 監聽埠 |
| `HOST` | 不設＝所有網卡 | 設 `127.0.0.1` 就只給本機的反向代理連 |
| `EMBER_SEND_HZ` | 30 | 燼之旅連線每秒廣播幾次狀態（5～60）。客戶端有內插與預測，30 就夠；調高只會增加流量 |
| `BASE_PATH` | 空 | 反向代理**沒有**去掉前綴時才需要，例如 `/game`。用 Caddy 的 `handle_path` 就不用設 |

專案根目錄有 `certs/key.pem` 與 `certs/cert.pem` 時會自己開 HTTPS（給區網手機用）。放在 Caddy 後面時不要放憑證，讓它跑 HTTP。

## 步驟（Ubuntu 24.04）

```bash
sudo useradd --system --home /opt/mobile-sensing-game --shell /usr/sbin/nologin game
sudo mkdir -p /opt/mobile-sensing-game
sudo unzip mobile-sensing-game.zip -d /opt/mobile-sensing-game
cd /opt/mobile-sensing-game && sudo npm ci --omit=dev
sudo chown -R game:game /opt/mobile-sensing-game
sudo cp deploy/mobile-sensing-game.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now mobile-sensing-game
```

把 `deploy/Caddyfile.snippet` 的內容放進 Caddy 的站台區塊後 `sudo systemctl reload caddy`。Cloudflare Tunnel 照原本指向 Caddy 即可，不需要額外設定（只用 HTTP 與 WebSocket）。

驗證：

```bash
curl -I http://127.0.0.1:8443/ember/play/
```

然後開 `https://forgelab.stream/game/`（合集首頁）或 `https://forgelab.stream/game/ember/play/`（燼之旅）。

## 狀態與存檔

- 玩家的點數、商店、祭壇、劇情紀錄存在各自瀏覽器的 localStorage（以網域為單位，和同網域其他網站共用配額但鍵名不同）。
- 房間、旅途進度只在伺服器記憶體裡：重啟服務會中斷進行中的房間。只能跑單一程序，不能開多個實例做負載平衡。
- 伺服器不寫任何檔案（除了啟動時確保 `certs/` 目錄存在），不需要備份。

## 注意

- 手機感測器（傾斜、搖晃）需要 HTTPS，經 Cloudflare 的網址符合。
- Cloudflare 會中斷長時間沒有流量的 WebSocket；遊戲連線每秒都有資料，伺服器另有 ping，正常遊玩不受影響。
- 本機開發時連線房間的 QR 碼會換成區網 IP；正式網址下直接用目前的網址。

## 連線順暢度

- 伺服器每秒模擬 60 格、照固定時刻表每秒廣播 30 次狀態（`server/ember.js`）。舊版用累加秒數判斷，計時器誤差會讓實際只剩約 21 次，已修正；部署端若有暫時改成 `SEND_HZ=60`、`acc >= 1/SEND_HZ - 0.006` 的修補，換上這版後請移除。
- WebSocket 已開 permessage-deflate（門檻 512 位元組、等級 1），每個約 5 KB 的快照壓到約 1.5 KB，30 Hz 時每位玩家約 45 KB/s。
- 客戶端（`public/ember/play/net-smooth.js`）在兩個快照之間內插別人與敵人，畫面比伺服器晚約 50 毫秒；自己的走動照本機輸入先走，再和伺服器對帳。`play.js` 的 `drawHero` 不需要再手動調 `k`。
