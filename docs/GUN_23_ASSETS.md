# 跨海高架與潮汐機廠｜3D 素材清單

相對於 `public/assets/gun/market3d/`，動畫長度以秒計。空節點供槍口、目標和傷害判定掛接。所有路徑區分大小寫。

## 02 跨海高架

| GLB | 動畫與長度 | 掛點 |
|---|---|---|
| `skyway/boss/manta.glb` | LaunchL 1.5 / StallL 0.48 / LaunchR 1.5 / StallR 0.48 / Glide 2 / Spin 1 / Dive 2 / Open 0.7 / Splash 1.7 | Core, IntakeL, MuzzleL, IntakeR, MuzzleR |
| `skyway/enemy/harpoon.glb` | Move 1.2 / Idle 2 / Attack 1.5 / Hit 0.256 / Defeat 0.72 | WeakPoint, Muzzle |
| `skyway/enemy/kite.glb` | Move 1.2 / Idle 2 / Attack 1.5 / Hit 0.256 / Defeat 0.72 | WeakPoint, Muzzle |
| `skyway/enemy/ray.glb` | Move 1.2 / Idle 2 / Attack 1.5 / Hit 0.256 / Defeat 0.72 | WeakPoint, Muzzle |
| `skyway/fx/discharge.glb` | Play 0.79 | — |
| `skyway/fx/foam.glb` | Play 0.79 | — |
| `skyway/fx/gust.glb` | Play 1 | — |
| `skyway/fx/tether.glb` | Pulse 0.37 | — |
| `skyway/fx/torpedo.glb` | Fly 0.54 | — |
| `skyway/fx/vortex.glb` | Pulse 1.2 | — |
| `skyway/fx/ward.glb` | Pulse 1.2 | — |
| `skyway/prop/anchor.glb` | Turn 2.36 / Release 0.65 | Target |
| `skyway/prop/buoy.glb` | Bob 2 / Release 0.65 | Target |
| `skyway/prop/jammer.glb` | Scan 1.72 / Release 0.65 | Target |
| `skyway/prop/skiff.glb` | Lose1 0.28 / Lose2 0.28 / Lose3 0.28 / Cruise 2 / Hit 0.48 / Dock 1.88 | Center |
| `skyway/stage/breakwater.glb` | 靜態 | — |
| `skyway/stage/cables.glb` | 靜態 | — |
| `skyway/stage/causeway.glb` | 靜態 | — |
| `skyway/stage/dusk.glb` | 靜態 | — |
| `skyway/stage/signal.glb` | 靜態 | — |
| `skyway/stage/windfarm.glb` | Turn 7 | — |
| `skyway/weapon/fork.glb` | Fire 0.22 / Equip 0.26 | Tip |
| `skyway/weapon/fork-token.glb` | Float 2 / Collect 0.34 | — |

## 03 潮汐機廠

| GLB | 動畫與長度 | 掛點 |
|---|---|---|
| `foundry/boss/punchclock.glb` | Turn 3 / PunchL 1.72 / UnlockL 0.55 / PunchR 1.72 / UnlockR 0.55 / Idle 2 / Crush 1.5 / Vent 0.7 / Overload 1.37 / Shutdown 1.8 | Core, LatchL, FaceL, LatchR, FaceR |
| `foundry/enemy/bastion.glb` | Open 2 / Move 1.2 / Idle 2 / Attack 1.5 / Hit 0.256 / Defeat 0.72 | WeakPoint, Muzzle |
| `foundry/enemy/riveter.glb` | Move 1.2 / Idle 2 / Attack 1.5 / Hit 0.256 / Defeat 0.72 | WeakPoint, Muzzle |
| `foundry/enemy/sparkbug.glb` | Move 1.2 / Idle 2 / Attack 1.5 / Hit 0.256 / Defeat 0.72 | WeakPoint, Muzzle |
| `foundry/fx/fissure.glb` | Pulse 0.37 | — |
| `foundry/fx/grind.glb` | Play 0.79 | — |
| `foundry/fx/heat.glb` | Pulse 1.2 | — |
| `foundry/fx/piston.glb` | Warn 0.5 | — |
| `foundry/fx/rivet.glb` | Fly 0.54 | — |
| `foundry/fx/slag.glb` | Play 0.79 | — |
| `foundry/fx/steam.glb` | Play 1 | — |
| `foundry/prop/boiler.glb` | Release 0.65 | Target |
| `foundry/prop/coupler.glb` | Release 0.65 | Target |
| `foundry/prop/valve.glb` | Turn 0.64 / Release 0.65 | Target |
| `foundry/stage/coolant.glb` | 靜態 | — |
| `foundry/stage/dynamos.glb` | Cycle 5 | — |
| `foundry/stage/forge.glb` | 靜態 | — |
| `foundry/stage/furnace.glb` | Cycle 10 | — |
| `foundry/stage/kiln.glb` | Cycle 5 | — |
| `foundry/stage/press.glb` | Cycle 2 | — |
| `foundry/weapon/breaker.glb` | Fire 0.22 / Equip 0.26 | Tip |
| `foundry/weapon/breaker-token.glb` | Float 2 / Collect 0.34 | — |

## 定位與動畫

公尺制、Y 向上，玩家朝 −Z，敵人與標記朝 +Z。路段長 12 m，入口 z=0、出口 z=−12。dusk 與 furnace 為遠景，預覽分別放 (0,−1,−45)、(0,0,−24)。第二關預覽背景 #714986、霧色 #A65093、指數密度 0.012；第三關依序為 #281B33、#96361A、0.029。風機、齒輪及沖壓機旁的 Cycle 或 Turn 循環；裝飾沖壓機不參與扣血。Boss 場地別讓前方橋框／橫梁遮住可射擊點。

以下是模型原比例、單獨播放 Attack 到第 1.00 秒時，從 Three.js 讀取的局部座標。射擊前停下移動動畫，避免掛點偏離伺服器。WeakPoint 建議半徑 0.25 m，bastion 0.35 m，再加顯示端原有的像素容錯。身體另算較寬的命中區，翼尖與天線不判弱點。

| 名稱 | WeakPoint | Muzzle |
|---|---|---|
| kite | 0, 0.059, 0.748 | 0, −0.230, 0.860 |
| ray | 0, 0.050, 0.680 | 0, −0.422, 0.810 |
| harpoon | 0, 1.180, 0.543 | 0, 0.710, 1.350 |
| sparkbug | 0, 0, 0.470 | 0, −0.409, 0.663 |
| riveter | 0, 1.060, 0.570 | 0, 0.550, 0.932 |
| bastion | 0, 1.447, 0.758 | 0, 0.694, 1.090 |

- manta：Glide 和 Spin 循環。原姿勢 IntakeL/R 在 (±2.97,0.188,1.932)，射擊時讓 Glide 淡到基準姿態。Launch 第 1 秒該側 Muzzle 為 (±1.708,−0.523,2.034)。Intake 命中半徑 0.46 m。Stall 結束隱藏該側 Turbine。進入 Dive 停止 Glide，兩者會改 Hull。Open 完成固定尾幀，Core 為 (0,−0.276,2.26)，半徑 0.54 m。Splash 動畫在機體落海前把根沿 X 移出橋面，避免穿過鐵軌。
- punchclock：Idle 帶動外鎖，Turn 帶動核心。LatchL/R 為 (±3.18,4.151,2.495)，半徑 0.48 m。Punch 第 1 秒 FaceL/R 為 (±3.18,0.051,1.676)。Unlock 後隱藏該 Lock，Crush 復位後才掛外部插銷。Vent 完成停在尾幀，原比例 Core 為 (0,2.649,2.126)。Overload 放大會影響深度，顯示取實際座標。Shutdown 前停掉其他改動 Frame 和 Rotor 的動作。
- skyway/prop/skiff 的 Center 在 (0,0.1,0.76)。Cell1 在艇尾左邊，Cell3 右邊。其餘物件用 Target。buoy、jammer、anchor 的靶心分別為 (0,0.739,0.334)、(0,0.657,0.383)、(0,0,0.187)。valve、boiler、coupler 依序為 (0,1.078,0.763)、(0,1.061,0.719)、(0,0,0.221)。標靶建議半徑 0.24 m 加 12 px。播放 Release 後隱藏。閥門只播 Turn 直到成功，再回收。
- torpedo、rivet 前端沿 +Z，Fly 只負責旋轉。tether、fissure 從局部原點到 +Z=1，放在兩點間，外層 Z 縮放為距離。ward 為艇盾，vortex 為蓄力，heat 為過熱，最後一幀仍有幾何，須回收。piston 是貼地警示帶，外層按實際傷害寬度與路徑長度縮放。gust 由左向右，可水平旋轉 180°；foam、steam、slag、grind、discharge 均為單次演出。
- fork、breaker 掛在玩家 Gun 下，沿 −Z 從 Tip 發射。切換時保留手部動畫，隱藏原槍網格，標記朝 +Z。外層控制實際世界位移與縮放，內層保留模型動畫。重用物件時清除殘留的縮小、隱藏與動畫權重。
