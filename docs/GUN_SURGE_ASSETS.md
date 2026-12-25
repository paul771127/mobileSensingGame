# 雨棚夜市｜3D 素材索引

[關卡表](GUN_SURGE_LEVEL.md) · [實作提示詞](GUN_SURGE_HANDOFF.md) · [模型演示](GUN_SURGE.mp4)

所有下列路徑相對於 /assets/gun/market3d/。材質、頂點色及節點動畫已內嵌，公尺制、Y 向上。沿用 Three.js r170。每個實例獨立使用 AnimationMixer，掛點從實例根節點找。表內時間單位為秒，空掛點是定位用，轉檔時請保留。預覽為分鏡展示，鏡頭略抬高以看清砲口，遊戲判定沿用共用相機。影片中兩砲同時拆解用於對照，不限制玩家的破壞順序。

## 模型與掛點

### 首領

| GLB | 動畫與長度 | 定位或關節 |
|---|---|---|
| `surge/boss/devourer.glb` | ShootL 1.5 / BreakL 0.82 / SlamL 1.75 / ShootR 1.5 / BreakR 0.82 / SlamR 1.75 / Cruise 2 / Expose 0.75 / Barrage 1.5 / Wreck 2 | Core, HammerL, BatteryL, MuzzleL, PortL, HammerR, BatteryR, MuzzleR, PortR |

### 武器與拾取物

| GLB | 動畫與長度 | 定位或關節 |
|---|---|---|
| `surge/weapon/pulse.glb` | Fire 0.149 / Equip 0.29 | Tip |
| `surge/weapon/pulse-token.glb` | Float 1.4 / Collect 0.33 | — |
| `surge/weapon/rail.glb` | Fire 0.149 / Equip 0.29 | Tip |
| `surge/weapon/rail-token.glb` | Float 1.4 / Collect 0.33 | — |
| `surge/weapon/scatter.glb` | Fire 0.149 / Equip 0.29 | BarrelL, BarrelR, Tip |
| `surge/weapon/scatter-token.glb` | Float 1.4 / Collect 0.33 | — |
| `surge/weapon/swarm.glb` | Fire 0.149 / Equip 0.29 | Tip |
| `surge/weapon/swarm-token.glb` | Float 1.4 / Collect 0.33 | — |
| `surge/weapon/twin.glb` | Fire 0.149 / Equip 0.29 | BarrelL, BarrelR, Tip |
| `surge/weapon/twin-token.glb` | Float 1.4 / Collect 0.33 | — |

### 環境物件

| GLB | 動畫與長度 | 定位或關節 |
|---|---|---|
| `surge/prop/cylinder.glb` | Break 0.76 | Target |
| `surge/prop/kiosk.glb` | Open 0.58 | Target |
| `surge/prop/relay.glb` | Break 0.46 | Target |
| `surge/prop/sign.glb` | Drop 0.8 | Target |
| `surge/prop/truck.glb` | Crash 1.1 | Target |

### 場地

| GLB | 動畫與長度 | 定位或關節 |
|---|---|---|
| `surge/stage/cargo.glb` | 靜態 | — |
| `surge/stage/cranes.glb` | 靜態 | — |
| `surge/stage/crossing.glb` | 靜態 | — |
| `surge/stage/quay.glb` | 靜態 | — |

### 特效

| GLB | 動畫與長度 | 定位或關節 |
|---|---|---|
| `surge/fx/arc.glb` | Play 0.34 | — |
| `surge/fx/beam.glb` | Play 0.18 | — |
| `surge/fx/bolt.glb` | Play 0.18 | — |
| `surge/fx/detonate.glb` | Play 0.84 | — |
| `surge/fx/fan.glb` | Play 0.18 | — |
| `surge/fx/lane.glb` | Warn 0.5 | — |
| `surge/fx/perfect.glb` | Play 0.62 | — |
| `surge/fx/recover.glb` | Play 0.62 | — |
| `surge/fx/rocket.glb` | Fly 0.45 | — |
| `surge/fx/scrap.glb` | Play 1.1 | — |
| `surge/fx/shock.glb` | Play 0.62 | — |
| `surge/fx/spark.glb` | Play 0.41 | — |
| `surge/fx/tracer.glb` | Play 0.18 | — |
| `surge/fx/volley.glb` | Play 0.62 | — |
| `surge/fx/wake.glb` | Pass 0.39 | — |

## 場景與綁定

- crossing、cargo、quay 和老街段共用 z=0 到 −12 的接縫。cranes 是附加景，放在 (0,0,−17) 附近，不當成街段。碼頭可重複使用 quay，Boss 保持在玩家座標系，不能跟街景一起回收。明暗交替只調燈光與自發光，無須新的貼圖。
- 武器原點在握把上方，槍口指向 −Z。沿用玩家 Gun 的動畫變換，隱藏原 Gun 所帶的舊槍網格，保留掛點層級。在 Gun 下加獨立容器，局部位置先試 (0,0.04,−0.12)。不要隱藏整個 Gun，否則新槍也會消失。用新槍 Tip 取代舊 Muzzle，雙管可交替從 BarrelL/R 起始。原玩家 Fire 控制手部，新槍 Fire 是槍機後座。切槍時停止舊動作並重設，勿讓不同模型同名動畫互相綁定。
- 拾取標記正面朝 +Z，Float 循環，Collect 單次。命中半徑先試 0.58 m，依實際浮動補償。每種武器有不同槓數，色弱玩家也能辨認。
- 所有 prop 都有 Target。原姿勢下的局部靶心依序為 cylinder (0,0.83,0.415)、relay (0,1.254,0.48)、sign (0,3.94,0.09)、kiosk (0,1.4,0.691)、truck (0,1.302,2.37)。用模型根縮放和旋轉一起換算；標識圈半徑 0.22 m，另給 12 px 瞄準容錯。掛點深度在發光圓片中心附近。Break、Drop、Open、Crash 一律單次並停在尾幀，當次關卡不重生。
- 佈景中的舊裝飾物不可射；只給新可互動靶心顯示短促脈衝。貨車和販售亭寬度超出部分攤位間隙時，安排在路口或縮小模型，連同 Target 一起縮放。

## 吞街者的動作銜接

L/R 採相機看到的左右，即世界 −X/+X。模型根在輪胎底，面向 +Z。下列資料為 Three.js 讀取 GLB 的模型局部值，放到 z=−9 要再加上根位移。預覽採 1 倍尺寸。注意 GLB 的 Core 可在門後，伺服器須先驗證階段再接受傷害。

| 動作 | 關鍵時間 | 位置及處理 |
|---|---|---|
| Cruise | 2 秒循環 | Cab 上下幅度 0.06 m，燈籠擺動。與 Wreck 互斥。 |
| ShootL/R | 0.45 鎖定、1.00 出膛、1.085 後座 | 平時 Port 為 (±3.19,4.24,2.52)，開火時 Muzzle 為 (±3.19,3.956,2.553)。受 Cruise 上下偏移影響。 |
| BreakL/R | 開始即停該側 Shoot，0.82 脫離 | 在原砲位放 detonate，停在尾幀並隱藏 BatteryL/R。切換其他動作後維持已拆狀態。 |
| SlamL/R | 0.79 舉至最高，1.00 落地 | 落地時 Hammer 為 (±2.871,0.325,0.637)，從這裡向鎖定帶發出地波。判定拳面用沿動畫移動的 FistL/R 中心，建議半徑 0.75 m。 |
| Expose | 0.75 完全開門 | 保持 DoorL/R 的打開狀態。Core 原位 (0,2.475,2.43)，判定半徑 0.59 m。 |
| Barrage | 0.75 最大能量 | 從 Heart 正面發射，取變換後的 Core。模型沒有內建飛行物。 |
| Wreck | 0.35 引爆、1.27 車體著地、2.00 停止 | 先取消鎖定與彈體，停止 Cruise、Slam、Barrage，保留開門與已拆砲狀態。疊加 scrap，結束後回收。 |

## 特效怎麼放

- bolt、fan、beam、tracer 沿局部 −Z，原始長度 1 m，外層沿 Z 放大到目標距離。fan 的 X 也乘以距離；需要 12° 半角時可按距離微調。rocket 前端 −Z，Fly 是自旋，飛行路線由實作端驅動。arc 從局部 0 連到 +Z=1，注意正負方向相反。
- detonate 搭配瓦斯桶與砲台，scrap 搭配車體，spark 和 recover 用於取裝、回彈或送電。perfect 放在角色胸前、wake 跟滑板後方。shock 平面旋轉 X=−90° 貼地，volley 正面朝鏡頭，lane 自身已平躺，原長 1 m、寬約 1 m，外層決定警示走廊長寬。
- Play、Pass 單次，Fly、Warn 可循環。圈形與電弧動畫尾端仍有幾何，最後 80 ms 降透明度或直接回收。變更透明度需實例獨立材質。粒子片段限制同時顯示數量，避免多人連射造成堆積。
