// 《手機神槍手》手機控制器：手機就是槍。
//   槍口 = 手機底部（充電孔那一頭）。槍口指向 → 螢幕上的準星。
//   點螢幕任何地方 = 射擊；槍口朝上再朝前 = 換彈夾；角落「校正」= 把目前槍口方向設為螢幕正中間。
import { connect, qs } from '/common.js';
import * as sfx from '/gun/sfx.js';

const $ = (id) => document.getElementById(id);
const joinScreen = $('join'), playScreen = $('play'), calibScreen = $('calibScreen');
const show = (sec) => { for (const x of [joinScreen, calibScreen, playScreen]) x.classList.toggle('on', x === sec); };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

let room = (qs('room') || '').toUpperCase();
let mySide = null;
let joined = false;
let motionOK = false;
let vibrate = true, sound = true;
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

let lastState = null, ammo = 8, mag = 8;
let rtt = null;
// 節拍校準：這支手機從手指碰到螢幕到送出之間的固定延遲（毫秒）。只影響合拍判定，與瞄準取樣補償（70 ms）無關
const TAP_LAGS = [0, 20, 40, 60, 80, 100, -40, -20];
let tapLagIdx = 0;
try { tapLagIdx = Math.max(0, TAP_LAGS.indexOf(Number(localStorage.getItem('gunTapLag') || 0))); } catch { /* ignore */ }
const tapLag = () => Math.round((rtt || 0) / 2 + TAP_LAGS[tapLagIdx]);
function onMessage(msg) {
  if (msg.type === 'joined') {
    mySide = msg.side; room = msg.room; joined = true;
    show(playScreen);
    document.body.className = `side-${mySide}`;
    const u = new URL(location.href); u.searchParams.set('room', room); u.searchParams.set('side', mySide); history.replaceState(null, '', u);
    requestWakeLock();
    sendAim(true);
  } else if (msg.type === 'error') {
    $('joinMsg').textContent = msg.text;
    show(joinScreen);
    joined = false;
  } else if (msg.type === 'state') {
    lastState = msg.state;
    const me = msg.state.players?.[mySide];
    if (me) { ammo = me.ammo; mag = msg.state.mag; }
    render();
  } else if (msg.type === 'pong') {
    const r = Date.now() - msg.t;               // 來回延遲；取平滑值的一半當作點按送到伺服器的時間
    if (r >= 0 && r < 2000) rtt = rtt == null ? r : rtt * 0.7 + r * 0.3;
  } else if (msg.type === 'fire_ack') {
    ammo = msg.ammo;
    if (msg.beat && !msg.kill) buzz([10, 20, 10]);
    if (msg.kill) { buzz([15, 40, 30]); if (sound) sfx.play(msg.head ? 'head' : 'kill'); }
    render();
  }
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
  $('ammo').innerHTML = Array.from({ length: mag }, (_, i) => `<i class="${i < ammo ? 'on' : ''}"></i>`).join('');
  $('fireZone').classList.toggle('up', reloadState === 'up');
  let big = '點螢幕射擊', sub = '';
  if (reloadState === 'up') { big = '⬇ 槍口朝前'; sub = '彈夾退出了，把槍口放回前方就裝好'; }
  else if (ammo <= 0) { big = '沒子彈了！'; sub = '槍口朝上 ⬆ 再朝前 ⬇ 換彈夾'; }
  else if (!orient) sub = '沒有收到姿態資料，準星不會動（iPhone 需要 HTTPS）';
  else if (s?.phase === 'lobby') sub = '瞄準螢幕上的靶子選模式，點一下開始';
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
  clearInterval(calibTimer);
  captureBase();
  joined = true;
  sendJoin();
};

async function enableMotion() {
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      const r = await DeviceOrientationEvent.requestPermission();
      if (r !== 'granted') $('joinMsg').textContent = '沒有取得動作感測器權限，無法瞄準。';
    }
  } catch (e) { console.warn(e); }
  if (!motionOK) {
    window.addEventListener('deviceorientation', onOrientation, { passive: true });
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
  orient = true;
  elev = Math.asin(clamp(dz, -1, 1)) / DEG;
  if (Math.hypot(dx, dy) > 0.4) yaw = Math.atan2(dx, dy) / DEG; // 槍口快要垂直時方位不可信，保留舊值
  updateReload();
  updateAim();
}

function captureBase() {
  if (!orient) return false;
  if (elev > MAX_BASE_ELEV) return false;
  baseYaw = yaw; baseElev = elev;
  aimX = aimY = 0; hist.length = 0;
  reloadState = 'idle';
  drawDot();
  sendAim(true);
  return true;
}

function updateAim() {
  if (reloadState === 'up' || elev > upThreshold() - 12) return; // 換彈動作中準星不動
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
const upThreshold = () => clamp(baseElev + 38, 55, 72);
function updateReload() {
  if (!joined) return;
  const up = upThreshold();
  if (reloadState === 'idle' && elev > up) {
    reloadState = 'up';
    ws.send({ type: 'reload', stage: 'up' });
    buzz(25); sfx.play('magout'); render();
  } else if (reloadState === 'up' && elev < up - 26) {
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
  if (reloadState === 'up') { flash('empty', '⬇ 先把槍口朝前'); return; }
  const a = aimForShot();
  ws.send({ type: 'fire', x: +a.x.toFixed(4), y: +a.y.toFixed(4), lag: tapLag() });
  if (ammo <= 0) { buzz(8); if (sound) sfx.play('empty'); flash('empty', '沒子彈了！', 400); return; }
  ammo--; // 先自己扣，伺服器回覆後會校正
  buzz(35); if (sound) sfx.play('shot');
  flash('shot', '砰！');
});

// ---------- 角落：校正 / 設定 ----------
$('calib').addEventListener('pointerdown', (e) => {
  e.preventDefault(); e.stopPropagation();
  const ok = captureBase();
  const b = $('calib');
  b.textContent = ok ? '✔ 已校正' : orient ? '槍口請朝前' : '沒有感測器';
  b.classList.toggle('done', ok);
  if (ok) buzz(20);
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
$('vib').onclick = () => { vibrate = !vibrate; $('vib').textContent = `震動：${vibrate ? '開' : '關'}`; };
$('snd').onclick = () => { sound = !sound; $('snd').textContent = `手機音效：${sound ? '開' : '關'}`; };
$('manualReload').onclick = () => { reloadState = 'idle'; finishReload(); $('panel').classList.remove('on'); };
$('leave').onclick = () => { joined = false; mySide = null; ws.send({ type: 'leave' }); location.href = '/gun/controller'; };

function buzz(p) { if (vibrate && navigator.vibrate) navigator.vibrate(p); }

// ---------- 保持連線 / 螢幕常亮 ----------
let wakeLock = null;
async function requestWakeLock() { try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* ignore */ } }
document.addEventListener('visibilitychange', () => {
  if (!joined) return;
  if (document.visibilityState === 'visible') { requestWakeLock(); sendJoin(); }
  else ws.send({ type: 'leave' });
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
