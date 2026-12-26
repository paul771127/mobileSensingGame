// 《手機神槍手》手機控制器：手機就是槍。
//   槍口 = 手機底部（充電孔那一頭）。槍口指向 → 螢幕上的準星。
//   點螢幕任何地方 = 射擊；槍口朝上再朝前 = 換彈夾；角落「校正」= 把目前槍口方向設為螢幕正中間。
import { connect, qs } from '/common.js';
import * as sfx from '/gun/sfx.js';
import { liftAt, liftBase } from '/gun/mods-shared.js';
import { createSlideEstimator, createLateralReader, calibrationFromSegments, CALIB_PATTERN, createLiftDetector } from '/gun/slide-motion.js';

const $ = (id) => document.getElementById(id);
const joinScreen = $('join'), playScreen = $('play'), calibScreen = $('calibScreen');
const show = (sec) => { for (const x of [joinScreen, calibScreen, playScreen]) x.classList.toggle('on', x === sec); };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

let room = (qs('room') || '').toUpperCase();
let mySide = null;
let joined = false;
let motionOK = false;
let vibrate = true, sound = true;
let actSeq = 0, liftOn = true, lastActAt = 0;   // 跳 / 蹲
try { liftOn = localStorage.getItem('gunLift') !== '0'; } catch { /* ignore */ }
let flipX = false, flipY = false;
// 瞄準範圍：槍口左右轉多少度會從螢幕中間到邊緣（越小越靈敏）
const RANGES = [{ label: '窄（坐得遠）', deg: 13 }, { label: '中', deg: 19 }, { label: '寬（站得近）', deg: 27 }];
let rangeIdx = 1;
const ASPECT = 9 / 16;
let cid = null;
try { cid = localStorage.getItem('cid'); if (!cid) { cid = Math.random().toString(36).slice(2, 12); localStorage.setItem('cid', cid); } } catch { cid = Math.random().toString(36).slice(2, 12); }

$('room').value = room;

// ---------- 連線 ----------
const ws = connect(onMessage, () => { if (joined) sendJoin(); });
function sendJoin() { ws.send({ type: 'join', role: 'controller', game: 'gun', room, side: mySide || qs('side'), name: $('name').value, cid }); }

let lastState = null, ammo = 8, mag = 8, quick = 0;   // mag / quick：伺服器給的「這一局我的」彈匣容量與快換等級（不適用的模式是 8 / 0）
let rtt = null;
// 節拍校準：這支手機從手指碰到螢幕到送出之間的固定延遲（毫秒）。只影響合拍判定，與瞄準取樣補償（70 ms）無關
const TAP_LAGS = [0, 20, 40, 60, 80, 100, -40, -20];
let tapLagIdx = 0;
try { tapLagIdx = Math.max(0, TAP_LAGS.indexOf(Number(localStorage.getItem('gunTapLag') || 0))); } catch { /* ignore */ }
const tapLag = () => Math.round((rtt || 0) / 2 + TAP_LAGS[tapLagIdx]);
function onMessage(msg) {
  if (msg.type === 'joined') {
    mySide = msg.side; room = msg.room; joined = true; sendCalib();
    show(playScreen);
    document.body.className = `side-${mySide}`;
    const u = new URL(location.href); u.searchParams.set('room', room); u.searchParams.set('side', mySide); history.replaceState(null, '', u);
    requestWakeLock();
    sendAim(true);
    stopHold(false);
    est.reset(); slideSeq = 0; lastSlideP = 9; sendSlide(true); // 重連：序號從頭、清掉舊片段，位置照舊
  } else if (msg.type === 'error') {
    $('joinMsg').textContent = msg.text;
    show(joinScreen);
    joined = false;
  } else if (msg.type === 'state') {
    lastState = msg.state;
    const me = msg.state.players?.[mySide];
    if (me) { ammo = me.ammo; mag = me.mag || msg.state.mag; quick = me.quick || 0; setWeapon(me.weapon || 'pulse', me.special || 0); }
    updateCover(msg.state); updateAlbumBar(msg.state);
    playScreen.classList.toggle('rail', msg.state.mode === 'rail' && msg.state.phase === 'playing');   // 跳 / 蹲鍵只在末班車 3D 出現
    if (holding && (msg.state.phase !== 'playing' || weapon !== 'twin')) stopHold(false); // 局末、切回手槍：停火，要重新按下
    render();
  } else if (msg.type === 'pong') {
    const r = Date.now() - msg.t;               // 來回延遲；取平滑值的一半當作點按送到伺服器的時間
    if (r >= 0 && r < 2000) rtt = rtt == null ? r : rtt * 0.7 + r * 0.3;
  } else if (msg.type === 'fire_ack') {
    ammo = msg.ammo;
    if (msg.weapon) setWeapon(msg.weapon, msg.special || 0);
    if (msg.pickup) { buzz([20, 30, 60]); flash('shot', `換上 ${WEAPON_NAME[msg.pickup] || ''}！`, 500); }
    else if (msg.empty) { buzz(8); if (sound) sfx.play('empty'); flash('empty', '沒子彈了！', 400); }
    if (msg.beat && !msg.kill) buzz([10, 20, 10]);
    if (msg.kill) { buzz([15, 40, 30]); if (sound) sfx.play(msg.head ? 'head' : 'kill'); }
    render();
  }
}

// ---------- 武器（由伺服器決定；手機不用開選單切槍） ----------
const WEAPON_NAME = { pulse: '手槍', scatter: '霰彈', rail: '電磁槍', swarm: '追蹤飛彈', twin: '雙管機槍' };
const WEAPON_MAX = { scatter: 6, rail: 5, swarm: 3, twin: 32 };
let weapon = 'pulse', special = 0, holding = false, holdTimer = null;
function setWeapon(w, n) {
  if (w !== weapon && holding) stopHold(false);
  weapon = w; special = n;
}
// 雙管：按住只送「按下 / 放開」的意圖，射速由伺服器控制；按住期間每 0.2 秒送一次心跳，斷了伺服器就停火
function startHold() {
  holding = true;
  ws.send({ type: 'hold', on: true });
  clearInterval(holdTimer);
  holdTimer = setInterval(() => { if (holding && joined) ws.send({ type: 'ping', t: Date.now() }); }, 200);
}
function stopHold(tell = true) {
  if (!holding) return;
  holding = false; clearInterval(holdTimer);
  if (tell && joined) ws.send({ type: 'hold', on: false });
}

// ---------- 畫面 ----------
let flashTimer = null, flashText = null;
function flash(cls, text, ms = 160) {
  const z = $('fireZone');
  z.classList.remove('shot', 'empty'); z.classList.add(cls);
  flashText = text; render();
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { z.classList.remove('shot', 'empty'); flashText = null; render(); }, ms);
}
function render() {
  const s = lastState, me = s?.players?.[mySide];
  $('ammo').innerHTML = weapon === 'pulse'
    ? Array.from({ length: mag }, (_, i) => `<i class="${i < ammo ? 'on' : ''}"></i>`).join('')
    : `<b class="sp sp-${weapon}">${WEAPON_NAME[weapon]} ${special}<small>/${WEAPON_MAX[weapon]}${weapon === 'twin' ? ' · 按住連射' : ''}</small></b>`;
  $('fireZone').classList.toggle('up', reloadState === 'up');
  let big = '點螢幕射擊', sub = '';
  if (reloadState === 'up') { big = '⬇ 槍口朝前'; sub = '彈夾退出了，把槍口放回前方就裝好'; }
  else if (ammo <= 0) { big = '沒子彈了！'; sub = '槍口朝上 ⬆ 再朝前 ⬇ 換彈夾'; }
  else if (!orient) sub = '沒有收到姿態資料，準星不會動（iPhone 需要 HTTPS）';
  else if (s?.phase === 'lobby') sub = '瞄準螢幕上的靶子選模式，點一下開始';
  else if (s?.mode === 'rail' && s.phase === 'playing') sub = slideMode === 'drag' ? '拖下面的滑塊左右移動，躲開子彈' : '把整支手機往左右平移就能移動，躲開子彈';
  else if (s?.phase === 'over') sub = `${s.result === 'clear' ? '進站！' : '結束！'}總分 ${s.score}。射螢幕上的靶子再來一次`;
  else if (ammo <= 2) sub = '快沒子彈了：槍口朝上再朝前換彈夾';
  $('big').textContent = flashText || big;
  $('sub').textContent = sub;
  $('score').textContent = !me || s.phase === 'lobby' ? '' : s.mode === 'endless' ? `第 ${s.wave} 波　我的分數 ${me.score}　連擊 ${me.combo}` : `我的分數 ${me.score}　合拍 ${me.onBeat}　連擊 ${me.combo}`;
  $('roomLabel').textContent = `房號 ${room}  ${ws.open ? '' : '（重新連線中…）'}`;
}

// ---------- 加入 / 校正 ----------
$('go').onclick = async () => {
  room = $('room').value.trim().toUpperCase();
  if (room.length !== 4) { $('joinMsg').textContent = '房號是 4 個字'; return; }
  $('joinMsg').textContent = '';
  sfx.unlock();
  await enableMotion();
  startCalibration();
};
let calibTimer = null;
function startCalibration() {
  show(calibScreen);
  $('calibDone').disabled = true;
  $('calibLive').textContent = '等待姿態感測器…';
  const t0 = performance.now();
  clearInterval(calibTimer);
  calibTimer = setInterval(() => {
    if (orient) {
      const ok = elev < MAX_BASE_ELEV;
      $('calibDone').disabled = !ok;
      $('calibLive').textContent = ok ? `偵測到槍口方向（仰角 ${elev.toFixed(0)}°）` : '槍口太朝上了，請把手機底部指向螢幕';
    } else if (performance.now() - t0 > 2500) {
      $('calibDone').disabled = false;
      $('calibLive').textContent = '沒有收到姿態資料：這支裝置無法瞄準（iPhone 需要 HTTPS）。';
    }
  }, 150);
}
$('calibDone').onclick = () => {
  joinedAt = performance.now();
  clearInterval(calibTimer);
  captureBase();
  if (accelOK && !loadSlideCal() && !qs('nocal')) startMoveCalibration(join);
  else join();
};
function join() { joined = true; sendJoin(); }

async function enableMotion() {
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      const r = await DeviceOrientationEvent.requestPermission();
      if (r !== 'granted') $('joinMsg').textContent = '沒有取得動作感測器權限，無法瞄準。';
    }
  } catch (e) { console.warn(e); }
  // 加速度（左右平移用）要另外要一次權限；被拒絕或沒有資料就改用拖曳條
  try {
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      const r = await DeviceMotionEvent.requestPermission();
      if (r !== 'granted') motionDenied = true;
    }
  } catch (e) { console.warn(e); motionDenied = true; }
  if (!motionOK) {
    window.addEventListener('deviceorientation', onOrientation, { passive: true });
    window.addEventListener('devicemotion', onMotion, { passive: true }); // 被拒絕就不會有事件進來，之後自動改用拖曳條
    motionOK = true;
  }
}

// ---------- 槍口方向 → 準星 ----------
const DEG = Math.PI / 180;
const MAX_BASE_ELEV = 45;      // 校正時槍口仰角超過這個就當作沒在指螢幕
let orient = false;
let yaw = 0, elev = 0;         // 槍口的水平方位（順時針為正）與仰角（度）
let baseYaw = 0, baseElev = 0; // 校正基準：這個方向 = 螢幕正中間
let aimX = 0, aimY = 0;        // 平滑後的準星（-1..1）
const hist = [];               // 最近的準星，開槍時回溯一小段（點螢幕的瞬間手機會晃）

const wrap180 = (d) => ((d + 540) % 360) - 180;

function onOrientation(e) {
  if (e.alpha == null || e.beta == null || e.gamma == null) return;
  // 裝置長軸（+Y，朝手機頂部）在世界座標（東 / 北 / 上）的方向；槍口是反方向
  const cX = Math.cos(e.beta * DEG), sX = Math.sin(e.beta * DEG);
  const cZ = Math.cos(e.alpha * DEG), sZ = Math.sin(e.alpha * DEG);
  const dx = cX * sZ, dy = -cZ * cX, dz = -sX;
  orient = true; rawAlpha = e.alpha; rawBeta = e.beta; rawGamma = e.gamma;
  elev = Math.asin(clamp(dz, -1, 1)) / DEG;
  if (Math.hypot(dx, dy) > 0.4) yaw = Math.atan2(dx, dy) / DEG; // 槍口快要垂直時方位不可信，保留舊值
  updateReload();
  updateAim();
}

// 校正仰角給伺服器：整備車庫用它顯示快速換彈的實際角度，也用它判斷升級有沒有效果
function sendCalib() { if (joined && orient) ws.send({ type: 'calib', elev: +baseElev.toFixed(1) }); }
function captureBase() {
  if (!orient) return false;
  if (elev > MAX_BASE_ELEV) return false;
  baseYaw = yaw; baseElev = elev;
  sendCalib();
  aimX = aimY = 0; hist.length = 0;
  reloadState = 'idle';
  drawDot();
  sendAim(true);
  // 校正同時重設站位：回到自己那一格的正中間
  est.recenter(0); sendSlide(true, true);
  return true;
}

function updateAim() {
  if (reloadState === 'up' || elev > freezeLine()) return; // 換彈動作中準星不動
  const range = RANGES[rangeIdx].deg;
  let tx = wrap180(yaw - baseYaw) / range;
  let ty = -(elev - baseElev) / (range * ASPECT);
  if (flipX) tx = -tx; if (flipY) ty = -ty;
  tx = clamp(tx, -1.1, 1.1); ty = clamp(ty, -1.1, 1.1);
  // 自適應平滑：手穩的時候濾掉抖動，甩動的時候立刻跟上
  const d = Math.hypot(tx - aimX, ty - aimY);
  const k = clamp(0.22 + d * 6, 0.22, 1);
  aimX += (tx - aimX) * k; aimY += (ty - aimY) * k;
  const now = performance.now();
  hist.push({ t: now, x: aimX, y: aimY });
  while (hist.length > 30) hist.shift();
  drawDot();
  sendAim();
}
function drawDot() {
  const l = Math.max(1, Math.hypot(aimX, aimY)); // 小圓點留在圓圈裡
  $('dot').style.transform = `translate(${-50 + aimX / l * 290}%, ${-50 + aimY / l * 290}%)`;
}
let lastAimSent = 0, lastSent = { x: 9, y: 9 };
function sendAim(force = false) {
  if (!joined) return;
  const now = performance.now();
  const changed = Math.abs(aimX - lastSent.x) > 0.002 || Math.abs(aimY - lastSent.y) > 0.002;
  if (!force && (now - lastAimSent < 30 || (!changed && now - lastAimSent < 400))) return;
  lastAimSent = now; lastSent = { x: aimX, y: aimY };
  ws.send({ type: 'aim', x: +aimX.toFixed(4), y: +aimY.toFixed(4) });
}
// 開槍用 70ms 前的準星：手指敲下去那一瞬間槍口會被推歪
function aimForShot() {
  const want = performance.now() - 70;
  for (let i = hist.length - 1; i >= 0; i--) if (hist[i].t <= want) return hist[i];
  return hist[0] || { x: aimX, y: aimY };
}

// ---------- 換彈夾：槍口朝上 → 再朝前 ----------
let reloadState = 'idle'; // idle | up
// 抬槍門檻：零級是原本的 clamp(base + 38, 55, 72)；快速換彈每級少抬 4°（下限 base + 22、43°）。放回線固定在原門檻 − 26
const upThreshold = () => liftAt(baseElev, quick);
const downLine = () => liftBase(baseElev) - 26;
// 準星凍結線：零級照舊（門檻 − 12）。門檻降低後，凍結線不能壓到「往上瞄到畫面頂端」需要的角度，最少留 3° 給抬槍
function freezeLine() {
  const up = upThreshold();
  if (!quick) return up - 12;
  const top = baseElev + RANGES[rangeIdx].deg * ASPECT * 1.1;
  return Math.max(up - 12, Math.min(up - 3, top));
}
function updateReload() {
  if (!joined) return;
  const up = upThreshold();
  if (reloadState === 'idle' && elev > up) {
    reloadState = 'up';
    stopHold();
    ws.send({ type: 'reload', stage: 'up' });
    buzz(25); sfx.play('magout'); render();
  } else if (reloadState === 'up' && elev < downLine()) {
    reloadState = 'idle';
    finishReload();
  }
}
function finishReload() {
  ws.send({ type: 'reload', stage: 'done' });
  ammo = mag;
  buzz([30, 50, 30]); sfx.play('reload');
  flash('shot', '✔ 換好彈夾', 500);
}

// ---------- 射擊：點螢幕任何地方 ----------
$('fireZone').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (!joined) return;
  sfx.unlock();
  est.tap(lastMotionT);                       // 敲螢幕的尖峰不算平移
  if (reloadState === 'up') { flash('empty', '⬇ 先把槍口朝前'); return; }
  lift.mute(performance.now(), 90);          // 點螢幕的震動不算上下手勢
  const a = aimForShot();
  ws.send({ type: 'fire', x: +a.x.toFixed(4), y: +a.y.toFixed(4), lag: tapLag() });
  try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  if (weapon === 'twin') startHold();
  if (weapon === 'pulse') {
    if (ammo <= 0) return;                    // 空槍也可能是在撿武器：等伺服器回覆再決定要不要顯示「沒子彈」
    ammo--;                                   // 先自己扣，伺服器回覆後會校正
  } else special = Math.max(0, special - 1);
  buzz(35); if (sound) sfx.play('shot');
  flash('shot', weapon === 'twin' ? '噠噠噠！' : '砰！');
});
// 放開、取消、失去指標、失焦：一律停火（設定與校正按鈕自己 stopPropagation，不會經過這裡）
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) $('fireZone').addEventListener(t, () => stopHold());
addEventListener('blur', () => stopHold());

// ---------- 角落：校正 / 設定 ----------
$('calib').addEventListener('pointerdown', (e) => {
  e.preventDefault(); e.stopPropagation(); lift.mute(performance.now(), 400);
  const ok = captureBase();
  const b = $('calib');
  b.textContent = ok ? '✔ 已校正' : orient ? '槍口請朝前' : '沒有感測器';
  b.classList.toggle('done', ok);
  if (ok) { buzz(20); toast('準星與站位已歸零'); }
  setTimeout(() => { b.textContent = '⌖ 校正'; b.classList.remove('done'); }, 900);
});
$('gear').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); $('panel').classList.add('on'); });
$('closePanel').onclick = () => $('panel').classList.remove('on');
$('sens').onclick = () => { rangeIdx = (rangeIdx + 1) % RANGES.length; $('sens').textContent = `瞄準範圍：${RANGES[rangeIdx].label}`; };
$('flipX').onclick = () => { flipX = !flipX; $('flipX').textContent = `左右反轉：${flipX ? '開' : '關'}`; };
$('flipY').onclick = () => { flipY = !flipY; $('flipY').textContent = `上下反轉：${flipY ? '開' : '關'}`; };
$('flipUi').onclick = () => { const on = playScreen.classList.toggle('flip'); $('flipUi').textContent = `畫面倒轉（槍口朝前時看得懂）：${on ? '開' : '關'}`; };
const showTapLag = () => { const v = TAP_LAGS[tapLagIdx]; $('tapLag').textContent = `節拍校準：${v > 0 ? '+' : ''}${v} ms（總是太晚就加大）`; };
$('tapLag').onclick = () => { tapLagIdx = (tapLagIdx + 1) % TAP_LAGS.length; showTapLag(); try { localStorage.setItem('gunTapLag', TAP_LAGS[tapLagIdx]); } catch { /* ignore */ } };
showTapLag();
$('liftMode').onclick = () => { liftOn = !liftOn; $('liftMode').textContent = `跳蹲手勢：${liftOn ? '上下平移手機' : '只用按鍵'}`; try { localStorage.setItem('gunLift', liftOn ? '1' : '0'); } catch { /* ignore */ } };
$('liftMode').textContent = `跳蹲手勢：${liftOn ? '上下平移手機' : '只用按鍵'}`;
$('vib').onclick = () => { vibrate = !vibrate; $('vib').textContent = `震動：${vibrate ? '開' : '關'}`; };
$('snd').onclick = () => { sound = !sound; $('snd').textContent = `手機音效：${sound ? '開' : '關'}`; };
$('manualReload').onclick = () => { reloadState = 'idle'; finishReload(); $('panel').classList.remove('on'); };
$('leave').onclick = () => { joined = false; mySide = null; ws.send({ type: 'leave' }); location.href = '/gun/controller'; };

// ---------- 左右平移：手機加速度 → 短時間相對位移 → 正規化站位（−1..1） ----------
// 手機量不到絕對位置，只能估計每一次短移動走了多遠再累加；慢慢移偵測不到、久了會漂，所以有校正鈕和拖曳條。
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const SENS = [{ label: '低', v: 0.7 }, { label: '中', v: 1 }, { label: '高', v: 1.5 }, { label: '最高', v: 2.2 }];
let sensIdx = 1;
const est = createSlideEstimator({ sign: isIOS ? -1 : 1 });   // iOS 的加速度正負號與 Android 相反；量過幅度之後以量到的為準
const readLateral = createLateralReader();
const lift = createLiftDetector({ sign: isIOS ? -1 : 1 });   // 上下平移 → 跳 / 蹲；正負號跟左右一樣，iOS 相反
// 送出跳 / 蹲：lag = 手勢起點到現在（毫秒，含半趟網路延遲），伺服器據此有限回溯
function sendAct(k, startT) {
  const now = performance.now();
  if (!joined || now - lastActAt < 300) return;
  lastActAt = now;
  ws.send({ type: 'act', k, seq: ++actSeq, t: Date.now(), lag: Math.round((startT != null ? Math.max(0, now - startT) : 0) + (rtt || 0) / 2) });
  buzz(k === 'jump' ? 18 : 30);
  const b = $(k === 'jump' ? 'jumpBtn' : 'duckBtn'); b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 220);
}
const isRail = () => lastState?.mode === 'rail' && lastState.phase === 'playing';
// 觸控鍵：手勢不可靠時直接按。自己的區域，不會誤射；支援多指（另一指照樣開火）
for (const [id, k] of [['jumpBtn', 'jump'], ['duckBtn', 'duck']]) {
  $(id).addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (isRail()) sendAct(k, null); });
  for (const t of ['pointerup', 'click']) $(id).addEventListener(t, (e) => { e.preventDefault(); e.stopPropagation(); });
}
let rawAlpha = null, rawBeta = null, rawGamma = null;
let motionDenied = false, accelOK = false, accelGravity = false;
let lastMotionT = 0, motionCount = 0, motionHz = 0, hzT0 = 0;
let slideMode = 'imu';        // imu = 平移手機；drag = 拖曳條
let slideForced = false;      // 玩家自己在設定裡選的
let slideSeq = 0, lastSlideP = 9, lastSlideSent = 0, lastLat = null, devEst = null;
const rec = [];               // 開發用：最近 60 秒的輸入
const dev = !!qs('dev');
function loadSlideCal() {
  try { const c = JSON.parse(localStorage.getItem('gunSlideCal') || 'null'); if (c?.fullL && c?.fullR) { est.setCalibration(c); return c; } } catch { /* ignore */ }
  return null;
}
loadSlideCal();
try { sensIdx = clamp(Number(localStorage.getItem('gunSlideSens') ?? 1), 0, SENS.length - 1); est.setSens(SENS[sensIdx].v); } catch { /* ignore */ }

function onMotion(e) {
  const t = e.timeStamp || performance.now();
  const r = readLateral({ t, acc: e.acceleration, accG: e.accelerationIncludingGravity, rot: e.rotationRate, alpha: rawAlpha, beta: rawBeta, gamma: rawGamma, baseYaw });
  if (!r) return;
  lastMotionT = t; accelGravity = r.gravity;
  motionCount++;
  if (t - hzT0 > 1000) { motionHz = motionCount * 1000 / (t - hzT0); motionCount = 0; hzT0 = t; if (motionHz >= 20) accelOK = true; else if (accelOK && motionHz < 12) accelOK = false; }
  const frozen = reloadState === 'up' || elev > freezeLine();          // 抬槍換彈：只保留最後位置
  const sample = { t, ax: r.ax, other: r.other, av: r.av, frozen };
  devEst = est.feed(sample);
  if (dev) { rec.push({ ...sample, pos: devEst.pos, alpha: rawAlpha, beta: rawBeta, gamma: rawGamma }); while (rec.length && t - rec[0].t > 60000) rec.shift(); }
  // 上下手勢：校正中、抬槍換彈、剛點射完都不收；跟左右估計器各算各的
  const up = lift.feed({ t, az: r.az, lat: r.lat, av: r.av, frozen: frozen || !!moveCal || !playScreen.classList.contains('on') });
  if (up && liftOn && isRail()) sendAct(up.k, up.startT);
  if (moveCal) return;
  if (slideMode !== 'imu') return;
  if (devEst.started) lastLat = Math.round(devEst.startAge + Math.max(0, performance.now() - t) + (rtt || 0) / 2); // 起步 → 送到伺服器大約多久
  sendSlide(devEst.started);
  drawSlide();
}
function sendSlide(force = false, reset = false) {
  if (!joined) return;
  const now = performance.now(), p = +est.pos.toFixed(3);
  if (!force && (now - lastSlideSent < 16 || p === lastSlideP)) return;
  lastSlideSent = now; lastSlideP = p;
  const msg = { type: 'slide', p, seq: ++slideSeq, t: Date.now() };
  if (reset) msg.reset = true;
  if (lastLat != null) { msg.lat = lastLat; lastLat = null; }
  ws.send(msg);
}
function drawSlide() { $('slideKnob').style.left = `${50 + est.pos * 42}%`; }
function setSlideMode(m) {
  slideMode = m;
  playScreen.classList.toggle('drag', m === 'drag');
  $('slideMode').textContent = `左右移動：${m === 'drag' ? '拖曳條' : '平移手機'}`;
  render();
}
// 方向感測器正常但沒有加速度（被拒絕、沒資料、頻率太低）→ 自動改用拖曳條
setInterval(() => {
  if (!joined || slideForced) return;
  const stale = performance.now() - lastMotionT > 1500 || !accelOK;
  if (stale && slideMode === 'imu' && performance.now() - joinedAt > 2500) { setSlideMode('drag'); toast('沒有加速度資料：改用下面的滑塊移動'); }
}, 1000);
let joinedAt = performance.now();

// 拖曳條：相對拖動，鬆手停在原地；跟射擊區分開
let dragId = null, dragX = 0;
const bar = $('slideBar');
const barDir = () => (playScreen.classList.contains('flip') ? -1 : 1);
bar.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); dragId = e.pointerId; dragX = e.clientX; bar.setPointerCapture?.(e.pointerId); });
bar.addEventListener('pointermove', (e) => {
  if (e.pointerId !== dragId) return;
  e.preventDefault();
  const d = (e.clientX - dragX) / (bar.clientWidth * 0.84) * 2 * barDir(); dragX = e.clientX;
  est.setPos(est.pos + d); sendSlide(); drawSlide();
});
for (const t of ['pointerup', 'pointercancel']) bar.addEventListener(t, (e) => { if (e.pointerId === dragId) { dragId = null; sendSlide(true); } });

// 量平移幅度：靜止一秒，再做兩次「中心→左→中心→右→中心」
let moveCal = null;
const MOVE_STEPS = ['← 往左平移', '→ 移回中間', '→ 往右平移', '← 移回中間'];
function startMoveCalibration(done) {
  show(calibScreen);
  for (const id of ['calibDone', 'calibLive', 'calibNote']) $(id).style.display = 'none';
  $('moveCal').style.display = 'flex';
  est.setCalibration({ sign: 1, fullL: 0.12, fullR: 0.12 }); est.recenter(0);
  const segs = [];
  moveCal = { segs, t0: performance.now() };
  const finish = (cal) => {
    clearInterval(moveCal.timer); moveCal = null;
    if (cal) { est.setCalibration(cal); try { localStorage.setItem('gunSlideCal', JSON.stringify(cal)); } catch { /* ignore */ } }
    else if (!loadSlideCal()) est.setCalibration({ sign: isIOS ? -1 : 1 });
    est.recenter(0);
    $('moveCal').style.display = 'none';
    for (const id of ['calibDone', 'calibLive', 'calibNote']) $(id).style.display = '';
    done(cal);
  };
  moveCal.finish = finish;
  moveCal.timer = setInterval(() => {
    const n = segs.length, still = performance.now() - moveCal.t0 < 1000;
    $('moveStep').textContent = still ? '保持不動…' : n >= 8 ? '完成！' : MOVE_STEPS[n % 4];
    $('moveDot').style.left = `${50 + (still ? 0 : [-38, 0, 38, 0][n % 4])}%`;
    $('moveInfo').textContent = `${Math.min(n, 8)} / 8${motionHz ? `　感測器 ${motionHz.toFixed(0)} Hz` : ''}`;
  }, 100);
}
est.onSegment((sg) => {
  if (!moveCal || performance.now() - moveCal.t0 < 1000) return;
  moveCal.segs.push(sg.d); buzz(15);
  if (moveCal.segs.length >= CALIB_PATTERN.length) {
    const cal = calibrationFromSegments(moveCal.segs);
    // 八段裡至少六段方向符合提示才採用，不然請玩家重做
    if (cal.agree >= 6) moveCal.finish({ sign: cal.sign, fullL: +cal.fullL.toFixed(3), fullR: +cal.fullR.toFixed(3) });
    else { moveCal.segs.length = 0; moveCal.t0 = performance.now(); $('moveInfo').textContent = '方向對不起來，再做一次'; }
  }
});
$('moveSkip').onclick = () => moveCal?.finish(null);
$('slideMode').onclick = () => { slideForced = true; setSlideMode(slideMode === 'imu' ? 'drag' : 'imu'); };
const showSens = () => { $('slideSens').textContent = `平移靈敏度：${SENS[sensIdx].label}`; };
$('slideSens').onclick = () => { sensIdx = (sensIdx + 1) % SENS.length; est.setSens(SENS[sensIdx].v); showSens(); try { localStorage.setItem('gunSlideSens', sensIdx); } catch { /* ignore */ } };
showSens();
$('slideCal').onclick = () => {
  $('panel').classList.remove('on');
  if (!accelOK) { toast('這支手機沒有加速度資料，請用拖曳條'); return; }
  startMoveCalibration(() => { show(playScreen); toast('平移幅度已更新'); sendSlide(true, true); });
};
let toastTimer = null;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.style.display = 'block'; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.style.display = 'none'; }, 1600); }

// 開發選項（網址加 ?dev=1）：原始橫向加速度、門檻、估計位置、伺服器位置、取樣頻率；可匯出紀錄給回放測試用
if (dev) {
  $('dev').style.display = 'block';
  const c = $('devCv').getContext('2d'), hist2 = [];
  setInterval(() => {
    if (!devEst) { $('devText').textContent = motionDenied ? '加速度權限被拒' : '沒有加速度資料'; return; }
    const srv = lastState?.players?.[mySide]?.pos;
    hist2.push({ af: devEst.af, th: devEst.th, pos: devEst.pos, srv: srv ?? 0, mv: devEst.moving }); if (hist2.length > 180) hist2.shift();
    c.clearRect(0, 0, 360, 120);
    const line = (col, f) => { c.strokeStyle = col; c.beginPath(); hist2.forEach((h, i) => { const y = f(h); if (i) c.lineTo(i * 2, y); else c.moveTo(0, y); }); c.stroke(); };
    c.fillStyle = 'rgba(255,255,0,.18)'; hist2.forEach((h, i) => { if (h.mv) c.fillRect(i * 2, 0, 2, 120); });
    c.strokeStyle = '#444'; c.beginPath(); c.moveTo(0, 60); c.lineTo(360, 60); c.stroke();
    line('#f66', (h) => 60 - h.th * 5); line('#f66', (h) => 60 + h.th * 5);
    line('#fff', (h) => 60 - h.af * 5);            // 白：濾波後的橫向加速度（±12 m/s²）
    line('#4f8', (h) => 60 - h.pos * 50);          // 綠：手機估計位置
    line('#fa0', (h) => 60 - h.srv * 50);          // 橘：伺服器位置
    $('devText').textContent = `${motionHz.toFixed(0)} Hz ${accelGravity ? '含重力' : '去重力'}  σ ${devEst.sigma.toFixed(2)}  偏差 ${devEst.bias.toFixed(2)}  門檻 ${devEst.th.toFixed(2)}\n${devEst.mode}  估計 ${devEst.pos.toFixed(2)}  伺服器 ${srv?.toFixed(2) ?? '—'}  片段 ${devEst.segCount}  rtt ${rtt?.toFixed(0) ?? '—'} ms\n校正 ${JSON.stringify(est.calibration)}  模式 ${slideMode}`;
  }, 50);
  $('devSave').addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ ua: navigator.userAgent, calibration: est.calibration, hz: motionHz, samples: rec })], { type: 'application/json' }));
    a.download = `gun-slide-${Date.now()}.json`; a.click();
  });
}

function buzz(p) { if (vibrate && navigator.vibrate) navigator.vibrate(p); }

// ---------- 保持連線 / 螢幕常亮 ----------
let wakeLock = null;
async function requestWakeLock() { try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* ignore */ } }
document.addEventListener('visibilitychange', () => {
  if (!joined) return;
  if (document.visibilityState === 'visible') { requestWakeLock(); sendJoin(); }
  else { stopHold(); ws.send({ type: 'leave' }); }
});
addEventListener('pagehide', () => { if (joined) ws.send({ type: 'leave' }); });
setInterval(() => { if (joined && document.visibilityState === 'visible') { ws.send({ type: 'ping', t: Date.now() }); render(); } }, 2000);

if (room) $('go').focus();
render();

// ---------- 防止手機頁面被放大（連點射擊很容易觸發 iOS 的連點放大） ----------
for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(t, (e) => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', (e) => { if (joined) e.preventDefault(); }, { passive: false });
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
document.addEventListener('contextmenu', (e) => e.preventDefault());
let lastTouchEnd = 0;
document.addEventListener('touchend', (e) => {
  const now = Date.now();
  if (now - lastTouchEnd < 350 && !e.target.closest?.('input, textarea, select')) { e.preventDefault(); e.target.closest?.('#panel button, #join button, #calibScreen button')?.click(); }
  lastTouchEnd = now;
}, { passive: false });

// ---------- 劇情過場（準備 / 略過）與夜班快線改裝（兩張卡選一張） ----------
// 影片只在主畫面播；手機蓋住射擊區，避免誤觸。校正鍵在上層，照常可用
const EX_NAME = { recover: '餘電回收', impact: '落地反擊', pierce: '低姿蓄能', salvage: '拆解專家', reserve: '緊急供電', focus: '精準校準' };
let coverKey = '';
function updateCover(s) {
  const st = s.story, d = s.surge?.draft, mine = d && d.opts?.[mySide];
  const on = !!st || (!!mine && s.phase === 'playing');
  $('cover').classList.toggle('on', on); playScreen.classList.toggle('covered', on);
  if (!on) { coverKey = ''; return; }
  if (holding) stopHold(false);
  if (st) {
    const others = ['A', 'B'].filter((k) => k !== mySide && s.players[k].connected);
    $('cards').classList.remove('on'); $('coverSkip').style.display = ''; $('coverReroll').style.display = 'none';
    $('coverTitle').textContent = st.ev === 'intro' ? '準備出發　看主畫面' : '劇情播放中　看主畫面';
    $('coverSkip').disabled = !!st.skip[mySide];
    $('coverSkip').textContent = st.skip[mySide] ? '已同意略過' : '略過';
    $('coverSub').textContent = st.skip[mySide] && others.length ? '等另一位也按略過' : others.length ? '兩人都按才會略過' : '';
    return;
  }
  const picked = d.pick?.[mySide];
  $('cards').classList.add('on'); $('coverSkip').style.display = 'none';
  $('coverTitle').textContent = `改裝 ${d.n + 1}／2　選一張`;
  $('coverSub').textContent = picked != null ? '已確認，等發車' : `${Math.max(0, Math.ceil(d.left))} 秒內沒選：自動選`;
  $('coverReroll').style.display = d.reroll && picked == null ? 'block' : 'none';
  const key = `${d.id}:${mine.join()}:${picked}`;
  if (key === coverKey) return;
  coverKey = key;
  mine.forEach((id, i) => {
    const b = $(`card${i}`);
    b.querySelector('img').src = `/assets/gun/market3d/express/card/${id}.svg`;
    b.setAttribute('aria-label', EX_NAME[id] || id); b.querySelector('span').textContent = '';   // 名稱與說明已經在卡面上
    b.disabled = picked != null; b.classList.toggle('sel', picked === i);
  });
}
$('coverSkip').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (joined) ws.send({ type: 'skip' }); });
for (const i of [0, 1]) $(`card${i}`).addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (joined) ws.send({ type: 'draft', pick: i }); });
$('cover').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); });
$('coverReroll').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (joined) ws.send({ type: 'draft', reroll: true }); });

// ---------- 我的車票：手機上的捷徑 ----------
let albumKey = '';
function updateAlbumBar(s) {
  const A = s.album, idle = !!A && s.phase === 'lobby' && !s.story;              // 整備車庫只在首頁開
  const key = !idle ? '' : A.open ? `open:${A.op}:${A.ask}` : 'closed';
  if (key === albumKey) return;
  albumKey = key;
  const bar = $('albumBar'); bar.classList.toggle('on', !!key);
  if (!key) { bar.innerHTML = ''; return; }
  const btn = (cmd, label, go) => `<button data-cmd="${cmd}" class="${go ? 'go' : ''}">${label}</button>`;
  const mine = A.op === mySide;
  bar.innerHTML = A.open ? `${btn('nav:tab:mods', '強化')}${btn('nav:tab:wardrobe', '換裝')}${btn('nav:tab:station', '支援')}${btn('nav:tab:book', '乘客簿')}${btn('nav:no', '取消')}${btn('nav:mclose', '收下')}${mine ? (A.ask ? btn('give', `交給 ${A.ask}`) : '') : btn('take', A.ask === mySide ? '已請求接手' : '請求接手')}${btn('close', '‹ 首頁', true)}<div class="hint">${mine ? '你在操作：指著電視、點螢幕選；花零件前會再確認一次' : `現在由 ${A.op} 操作`}</div>`
    : btn('open', '整備車庫', true);
}
$('albumBar').addEventListener('pointerdown', (e) => {
  const b = e.target.closest('button'); e.preventDefault(); e.stopPropagation();
  if (!b || !joined) return;
  const c = b.dataset.cmd;
  ws.send(c.startsWith('nav:') ? { type: 'album', op: 'nav', cmd: c.slice(4) } : { type: 'album', op: c });
});
