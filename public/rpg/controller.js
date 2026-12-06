// 體感 RPG 手機控制器：配對 → 持握校正 → 傾斜走路 / 選選單、手勢（刺 / 揮 / 舉 / 搖）、轉動、朝向、靜止度、麥克風。
// 即時戰鬥：向前刺 = 攻擊、橫揮 = 斬、上抬 = 格擋、大喊 / 哼唱 / 轉圈 / 靜止 / 搖晃 = 對應技能、按住 B 轉身瞄準放開施放。
// 螢幕上同時鏡射選單、選項、技能與道具按鈕，沒有感測器也能用點按完成所有操作。
import { connect, qs } from '/common.js';

const $ = (id) => document.getElementById(id);
const joinScreen = $('join'), playScreen = $('play'), calibScreen = $('calibScreen');
const show = (sec) => { for (const x of [joinScreen, calibScreen, playScreen]) x.classList.toggle('on', x === sec); };

let room = (qs('room') || '').toUpperCase();
// 攻擊方式：button = 按 A 攻擊（預設，走路傾斜不會誤觸）；motion = 向前推 / 側揮手機攻擊
let atkMode = 'button'; try { if (localStorage.getItem('rpgAtk') === 'motion') atkMode = 'motion'; } catch {}
let joined = false, motionOK = false, vibrate = true, flipY = false, flipX = false, sensIdx = 1, showDebug = false;
const SENS = [{ label: '低', th: 9.5 }, { label: '中', th: 7.5 }, { label: '高', th: 5.8 }];
let cid = null;
try { cid = localStorage.getItem('cid'); if (!cid) { cid = Math.random().toString(36).slice(2, 12); localStorage.setItem('cid', cid); } } catch { cid = Math.random().toString(36).slice(2, 12); }
$('room').value = room;

// ---------- 連線 ----------
const ws = connect(onMessage, () => { $('conn').textContent = '已連線'; if (joined) sendJoin(); });
function sendJoin() { ws.send({ type: 'join', role: 'controller', game: 'rpg', room, cid }); ws.send({ type: 'cfg', attack: atkMode }); }
let state = null, mySide = 'A';   // A = 1P（主角）、B = 2P（隊伍第二人）
function onMessage(msg) {
  if (msg.type === 'joined') {
    room = msg.room; joined = true; mySide = msg.side || 'A';
    show(playScreen);
    $('roomLabel').innerHTML = `房號 <b>${room}</b>　<b class="pl ${mySide === 'B' ? 'p2' : 'p1'}">${mySide === 'B' ? '2P' : '1P'}</b>`;
    setAtkMode(atkMode);
    const u = new URL(location.href); u.searchParams.set('room', room); history.replaceState(null, '', u);
    requestWakeLock();
  } else if (msg.type === 'error') {
    $('joinMsg').textContent = msg.text; show(joinScreen); joined = false;
  } else if (msg.type === 'state') { state = msg.state; renderState(msg.state); }
}

// ---------- 畫面鏡射 ----------
let lastSig = '';
function renderState(s) {
  renderCoop(s);
  if (mySide === 'B') return renderP2(s);
  const ch = s.challenge, menu = s.menu, dlg = s.dialog;
  // 挑戰
  const chOn = !!ch;
  $('chBox').style.display = chOn ? 'flex' : 'none';
  if (chOn) {
    $('chLabel').textContent = ch.done ? gradeText(ch.grade) : ch.label;
    $('chHint').textContent = ch.done ? '' : ch.hint || '';
    $('chBtn').style.display = ch.btn && !ch.done ? '' : 'none';
    $('chBtn').textContent = ch.btn || '';
    let v = ch.value || 0;
    if (ch.kind === 'thrust' || ch.kind === 'swing') v = ch.target > 1 ? ch.count / ch.target : ch.hitAt ? Math.max(0, 1 - Math.abs(ch.t - ch.hitAt) / ch.hitAt) : 0;
    if (ch.kind === 'aim') v = Math.max(0, 1 - Math.abs(angleDiff(headRel, ch.targetDeg)) / 90);
    $('chMeter').firstElementChild.style.width = `${Math.round(v * 100)}%`;
  }
  $('micBox').style.display = micOn ? 'flex' : 'none';
  // 名字
  const nameOn = s.prompt?.kind === 'name';
  $('nameBox').style.display = nameOn ? 'flex' : 'none';
  if (nameOn) { $('namePrompt').textContent = s.prompt.text; if (document.activeElement !== $('nameIn')) setTimeout(() => $('nameIn').focus(), 50); }
  // 清單：對話選項 > 選單
  let items = null, cursor = 0, title = '', kind = '';
  if (dlg?.choices) { items = dlg.choices; cursor = dlg.cursor; title = dlg.text; kind = 'choice'; }
  else if (menu) { items = menu.items; cursor = menu.cursor; title = menu.title + (menu.sub ? `　${menu.sub}` : ''); kind = menu.kind; }
  const sig = items ? `${kind}|${title}|${cursor}|${items.map((it) => `${it.text}|${it.sub || ''}|${it.disabled ? 1 : 0}`).join(';')}` : '';
  if (sig !== lastSig) {
    lastSig = sig;
    $('listTitle').style.display = items ? '' : 'none'; $('listTitle').textContent = title;
    $('list').innerHTML = items ? items.map((it, i) => `<button class="item ${i === cursor ? 'on' : ''}" data-i="${i}" ${it.disabled ? 'disabled' : ''}><b>${esc(it.text)}</b>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</button>`).join('') : '';
  }
  // 大字提示
  let look = '請看電腦螢幕', sub = '傾斜走路 · A 對話 / 調查 · M 選單';
  if (s.phase === 'title') { look = s.title; sub = '點選單項目，或傾斜選擇後按 A'; }
  else if (s.phase === 'ending') { look = '完'; sub = '按 A 回到標題'; }
  else if (s.phase === 'gameover') { look = '全員倒下…'; sub = '選一個選項'; }
  else if (chOn) { look = ''; sub = ''; }
  else if (nameOn) { look = ''; sub = ''; }
  else if (dlg) { look = dlg.choices ? '' : '…'; sub = dlg.choices ? '' : '按 A 繼續（向前推也可以）'; }
  else if (menu) { look = ''; sub = ''; }
  else if (s.encounter) { const b = s.encounter.boss; look = b ? `${b.name}` : `敵人剩 ${s.encounter.remaining}`; sub = atkMode === 'button' ? 'A 攻擊（連按三連段）· B 格擋 · 點下方技能' : '向前刺攻擊 · 橫揮斬 · 上抬格擋 · 喊 / 轉 / 搖 / 靜止放技能'; }
  else if (s.enemies?.length) { sub = atkMode === 'button' ? '附近有敵人：A 攻擊，B 格擋' : '附近有敵人：刺 / 揮攻擊，上抬格擋，B 瞄準'; }
  else if (s.titleCard) { look = s.titleCard.text; sub = s.titleCard.sub || ''; }
  if (!gestFlashing) { $('look').innerHTML = look ? `${esc(look)}<small>${esc(sub)}</small>` : `<small>${esc(sub)}</small>`; }
  // 技能 / 道具快捷鈕（世界中、沒開選單時）
  const quick = s.phase === 'world' && !menu && !dlg && !chOn && !nameOn && !s.titleCard;
  const sk = quick ? (s.skills || []) : [], qitems = quick ? (s.items || []) : [];
  const qsig = `${sk.map((k) => `${k.id}|${k.ready}|${Math.ceil(k.cd)}`).join(";")}#${qitems.map((it) => `${it.id}|${it.n}`).join(';')}#${s.combat?.charged ? 1 : 0}`;
  if (qsig !== lastQuick) {
    lastQuick = qsig;
    $("quick").style.display = sk.length || qitems.length ? 'grid' : 'none';
    $('quick').innerHTML = sk.map((k, i) => `<button class="qbtn skill ${k.ready ? '' : 'cd'}" data-skill="${i}" ${k.ready ? '' : 'disabled'}><b>${esc(k.name)}</b><small>${esc(trigLabel(k.trigger))}${k.cd > 0 ? ` · ${k.cd.toFixed(1)}s` : ''}</small></button>`).join('')
      + qitems.map((it) => `<button class="qbtn item" data-item="${esc(it.id)}"><b>${esc(it.name)}</b><small>×${it.n}</small></button>`).join('');
  }
  $('hpRow').style.display = quick && s.party?.length ? 'flex' : 'none';
  if (quick && s.party?.length) { const h = s.party[0]; $('hpBar').firstElementChild.style.width = `${100 * h.hp / h.maxHp}%`; $('mpBar').firstElementChild.style.width = `${h.maxMp ? 100 * h.mp / h.maxMp : 0}%`; $('hpTxt').textContent = `HP ${h.hp}/${h.maxHp}`; }
}
// 按鍵模式：技能鈕直接點就施放（瞄準類自動對準最近的敵人），感測動作只是另一種選擇
function trigLabel(t) { if (atkMode !== 'button') return TRIG[t] || t; return t === 'swing' || t === 'thrust' || t === 'aim' ? '👆 點這裡' : `👆 或 ${TRIG[t] || t}`; }
// 2P 畫面：只顯示自己角色的狀態、技能；對話 / 選單 / 劇情挑戰由 1P 操作
let lastP2Sig = '';
function renderP2(s) {
  for (const id of ['chBox', 'nameBox', 'listTitle', 'list']) $(id).style.display = 'none';
  $('micBox').style.display = 'none';
  const P = s.p2, busy = s.menu || s.dialog || s.challenge || s.prompt || s.titleCard;
  let look = '你是 2P', sub = '等 1P 開始遊戲';
  $('p2Join').style.display = s.coop === false ? '' : 'none';
  if (s.coop === false) { look = '目前是單人模式'; sub = '按下面的「加入 2P」就能一起玩；1P 也能在選單切換'; }
  else if (s.phase === 'world' && P) {
    if (!P.active) { look = '等待夥伴加入'; sub = '第二位隊友加入隊伍後，你就能操作他'; }
    else if (busy) { look = P.name; sub = '1P 操作中（對話 / 選單 / 挑戰）'; }
    else if (!P.alive) { look = `${P.name} 倒下了`; sub = `${Math.ceil(P.downT || 0)} 秒後站起來`; }
    else { look = `2P · ${P.name}`; sub = atkMode === 'button' ? '傾斜走路 · A 攻擊（連按三連段）· B 格擋 · 點技能' : '傾斜走路 · 刺 / 揮攻擊 · 上抬格擋 · 點技能'; }
  } else if (s.phase === 'gameover') { look = '全員倒下…'; sub = '等 1P 選擇'; }
  else if (s.phase === 'ending') { look = '完'; sub = ''; }
  if (!gestFlashing) $('look').innerHTML = `${esc(look)}<small>${esc(sub)}</small>`;
  const quick = s.phase === 'world' && P?.active && !busy;
  const sk = quick ? (s.skills2 || []) : [], qitems = quick ? (s.items || []) : [];
  const qsig = `${sk.map((k) => `${k.id}|${k.ready}|${Math.ceil(k.cd)}`).join(';')}#${qitems.map((it) => `${it.id}|${it.n}`).join(';')}`;
  if (qsig !== lastP2Sig) {
    lastP2Sig = qsig;
    $('quick').style.display = sk.length || qitems.length ? 'grid' : 'none';
    $('quick').innerHTML = sk.map((k, i) => `<button class="qbtn skill ${k.ready ? '' : 'cd'}" data-skill="${i}" ${k.ready ? '' : 'disabled'}><b>${esc(k.name)}</b><small>👆 點這裡${k.cd > 0 ? ` · ${k.cd.toFixed(1)}s` : ''}</small></button>`).join('')
      + qitems.map((it) => `<button class="qbtn item" data-item="${esc(it.id)}"><b>${esc(it.name)}</b><small>×${it.n}</small></button>`).join('');
  }
  const c = P?.active ? s.party?.[1] : null;
  $('hpRow').style.display = c ? 'flex' : 'none';
  if (c) { $('hpBar').firstElementChild.style.width = `${100 * c.hp / c.maxHp}%`; $('mpBar').firstElementChild.style.width = `${c.maxMp ? 100 * c.mp / c.maxMp : 0}%`; $('hpTxt').textContent = `${c.name} HP ${c.hp}/${c.maxHp}`; }
}
const TRIG = { swing: '↔ 橫揮', thrust: '→ 刺', shout: '📣 大喊', chant: '♪ 哼唱', spin: '↻ 轉圈', steady: '… 靜止', shake: '≋ 搖晃', aim: '◎ 按住 B 瞄準' };
let lastQuick = '';
$('quick').addEventListener('click', (e) => {
  const b = e.target.closest('.qbtn'); if (!b || b.disabled) return;
  if (b.dataset.skill != null) ws.send({ type: 'ui', action: 'skill', index: Number(b.dataset.skill) });
  else if (b.dataset.item) ws.send({ type: 'ui', action: 'item', text: b.dataset.item });
  buzz(12); flash('g');
});
function gradeText(g) { return { perfect: '★ 會心！', good: '○ 漂亮！', ok: '△ 還行', miss: '× 失手…' }[g] || ''; }
function esc(s) { return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
$('list').addEventListener('click', (e) => { const b = e.target.closest('.item'); if (!b || b.disabled) return; ws.send({ type: 'ui', action: 'pick', index: Number(b.dataset.i) }); buzz(12); });
$('nameOk').onclick = () => { ws.send({ type: 'ui', action: 'name', text: $('nameIn').value }); $('nameIn').blur(); };
$('nameIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('nameOk').click(); });
$('chBtn').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  const ch = state?.challenge; if (!ch) return;
  if (ch.mic) ws.send({ type: 'mic', level: 0.75, pitch: 440 });
  else if (ch.kind === 'spin') ws.send({ type: 'spin', deg: 180 });
  else if (ch.kind === 'shake') ws.send({ type: 'gest', kind: 'shake', v: 0.6 });
  else if (ch.kind === 'raise') ws.send({ type: 'gest', kind: 'raise', v: 0.6 });
  else ws.send({ type: 'gest', kind: ch.kind, v: 0.6 });
  buzz(15);
});
for (const k of ['A', 'B', 'M']) $(`btn${k}`).addEventListener('pointerdown', (e) => { e.preventDefault(); ws.send({ type: 'btn', k, down: true }); flash(k === 'A' ? 'A' : 'B'); buzz(10); });
// B 放開 = 瞄準技能發射（按住期間手機朝向就是瞄準方向）
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('btnB').addEventListener(ev, (e) => { e.preventDefault(); ws.send({ type: 'btn', k: 'B', down: false }); });
$('gear').onclick = () => $('settings').classList.toggle('on');

// ---------- 加入 / 校正 ----------
$('go').onclick = async () => {
  room = $('room').value.trim().toUpperCase();
  if (room.length !== 4) { $('joinMsg').textContent = '房號是 4 個字'; return; }
  $('joinMsg').textContent = '';
  await enableMotion();
  if ($('micOpt').checked) await enableMic();
  startCalibration();
};
let calibTimer = null;
function startCalibration() {
  show(calibScreen);
  $('calibDone').disabled = true; $('calibLive').textContent = '等待姿態感測器…';
  const t0 = performance.now();
  clearInterval(calibTimer);
  calibTimer = setInterval(() => {
    if (orient) { $('calibDone').disabled = false; $('calibLive').textContent = `偵測到姿態：仰角 ${pitchDeg.toFixed(0)}°、左右傾 ${rollDeg.toFixed(0)}°、朝向 ${headDeg.toFixed(0)}°`; }
    else if (performance.now() - t0 > 2500) { $('calibDone').disabled = false; $('calibLive').textContent = '沒有收到姿態資料：將只能用螢幕按鈕操作。'; }
  }, 150);
}
$('calibDone').onclick = () => { clearInterval(calibTimer); captureBase(); joined = true; sendJoin(); };
$('calib').onclick = () => { captureBase(); flash('g', '已重新校正'); };
// 角度歸零鈕：長按 0.6 秒（外圈跑滿）→ 把現在的握姿當成「不動」；短按只提示
{
  const z = $('zero'), HOLD = 600; let t0 = 0, raf = 0;
  const stop = () => { cancelAnimationFrame(raf); raf = 0; z.style.setProperty('--p', 0); };
  const tick = () => {
    const p = Math.min(1, (performance.now() - t0) / HOLD); z.style.setProperty('--p', p);
    if (p < 1) { raf = requestAnimationFrame(tick); return; }
    stop(); t0 = 0;
    if (!orient) { flash('g', '沒有姿態感測器'); return; }
    captureBase(); buzz([30, 40, 30]); flash('g', '角度已歸零');
    z.classList.add('done'); setTimeout(() => z.classList.remove('done'), 500);
  };
  z.addEventListener('pointerdown', (e) => { e.preventDefault(); z.setPointerCapture?.(e.pointerId); t0 = performance.now(); buzz(10); stop(); raf = requestAnimationFrame(tick); });
  const up = () => { if (t0 && performance.now() - t0 < HOLD) flash('g', '長按歸零'); t0 = 0; stop(); };
  z.addEventListener('pointerup', up); z.addEventListener('pointercancel', up); z.addEventListener('contextmenu', (e) => e.preventDefault());
}
$('leave').onclick = () => { joined = false; ws.send({ type: 'leave' }); location.href = '/rpg/controller'; };

async function enableMotion() {
  try {
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      const r = await DeviceMotionEvent.requestPermission();
      if (r !== 'granted') $('joinMsg').textContent = '沒有取得動作感測器權限，仍可用按鈕操作。';
    }
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') await DeviceOrientationEvent.requestPermission().catch(() => {});
  } catch (e) { console.warn(e); }
  if (!motionOK) {
    window.addEventListener('devicemotion', onMotion, { passive: true });
    window.addEventListener('deviceorientation', onOrientation, { passive: true });
    motionOK = true;
  }
  if (!window.isSecureContext) $('joinMsg').textContent = '非 HTTPS 連線：iPhone 將無法使用感測器與麥克風。';
}

// ---------- 姿態：傾斜走路、朝向 ----------
const DEG = Math.PI / 180;
let orient = null, pitchDeg = 0, rollDeg = 0, headDeg = 0, headRel = 0;
let basePitch = 35, baseRoll = 0, baseHead = 0;
let moveX = 0, moveY = 0;
const DEAD = 6, FULL = 24;
function rotMatrix(alpha, beta, gamma) {
  const cX = Math.cos(beta * DEG), sX = Math.sin(beta * DEG), cY = Math.cos(gamma * DEG), sY = Math.sin(gamma * DEG), cZ = Math.cos(alpha * DEG), sZ = Math.sin(alpha * DEG);
  return { m11: cZ * cY - sZ * sX * sY, m12: -cX * sZ, m13: cY * sZ * sX + cZ * sY, m21: cY * sZ + cZ * sX * sY, m22: cZ * cX, m23: sZ * sY - cZ * cY * sX, m31: -cX * sY, m32: sX, m33: cX * cY };
}
function onOrientation(e) {
  if (e.alpha == null || e.beta == null || e.gamma == null) return;
  const m = rotMatrix(e.alpha, e.beta, e.gamma);
  orient = m;
  pitchDeg = Math.asin(clamp(m.m32, -1, 1)) / DEG;
  rollDeg = Math.asin(clamp(m.m31, -1, 1)) / DEG;
  headDeg = Math.atan2(m.m12, m.m22) / DEG;          // 手機前方在水平面的方位（順時針為正）
  headRel = angleDiff(headDeg, baseHead);
  updateMove();
}
function captureBase() { if (!orient) return; basePitch = pitchDeg; baseRoll = rollDeg; baseHead = headDeg; headRel = 0; moveX = moveY = 0; sendMove(true); buzz(20); }
function curve(deg) { const a = Math.abs(deg); if (a < DEAD) return 0; const t = clamp((a - DEAD) / (FULL - DEAD), 0, 1); return Math.sign(deg) * Math.pow(t, 1.3); }
let lastMoveSent = 0, lastSent = { x: 9, y: 9 };
function updateMove() {
  if (!joined) return;
  const now = performance.now();
  if (atkMode !== 'button' && (bursting || now - lastGestureAt < 250)) return;   // 體感模式：揮手機時不算走路
  // 圓形死區：兩軸合起來算傾斜量，方向保持手機實際傾斜的角度（各軸分開算會把斜向壓成上下左右）
  let rx = -(rollDeg - baseRoll), ry = pitchDeg - basePitch;
  const tilt = Math.hypot(rx, ry), amt = Math.abs(curve(tilt));
  let mx = tilt ? rx / tilt * amt : 0, my = tilt ? ry / tilt * amt : 0;
  if (flipX) mx = -mx; if (flipY) my = -my;
  moveX = mx; moveY = my;
  $('tilt').firstElementChild.style.transform = `translate(${-50 + mx * 160}%, ${-50 + my * 160}%)`;
  sendMove();
}
function sendMove(force = false) {
  const now = performance.now();
  const changed = Math.abs(moveX - lastSent.x) > 0.02 || Math.abs(moveY - lastSent.y) > 0.02;
  const zeroEdge = (moveX === 0 && moveY === 0) && (lastSent.x !== 0 || lastSent.y !== 0);
  if (!force && !zeroEdge && (now - lastMoveSent < 50 || (!changed && now - lastMoveSent < 300))) return;
  lastMoveSent = now; lastSent = { x: moveX, y: moveY };
  ws.send({ type: 'move', x: +moveX.toFixed(2), y: +moveY.toFixed(2) });
}
// 朝向、靜止度、轉動：定時送（挑戰需要時才送得密）
setInterval(() => {
  if (!joined || !orient) return;
  const k = state?.challenge?.kind;
  const fighting = !!(state?.encounter || state?.enemies?.length) && state?.phase === 'world';
  if (k === 'aim' || state?.combat?.aim || Math.random() < 0.2) ws.send({ type: 'head', deg: Math.round(headRel) });
  if (k === 'steady' || fighting || Math.random() < 0.3) ws.send({ type: 'still', v: +stillness().toFixed(2) });
  if ((k === 'spin' || fighting) && spinAcc > 2) { ws.send({ type: 'spin', deg: Math.round(spinAcc) }); spinAcc = 0; } else if (k !== 'spin' && !fighting) spinAcc = 0;
}, 100);

// ---------- 手勢：刺 / 揮 / 舉 / 搖；轉動；靜止度 ----------
let accSign = 1, accSignAcc = 0, accSignLocked = false;
function detectAccSign(e) {
  const g = e.accelerationIncludingGravity;
  if (!g || g.x == null || !orient || accSignLocked) return;
  const m = orient, dot = g.x * m.m31 + g.y * m.m32 + g.z * m.m33;
  accSignAcc += Math.sign(dot);
  if (Math.abs(accSignAcc) >= 30) { accSign = accSignAcc > 0 ? 1 : -1; accSignLocked = true; }
}
let bursting = false, burstStart = 0, peak = 0, peakReached = false, classified = false, vSum = { x: 0, y: 0, z: 0 };
let lastGestureAt = -9999, lastShakeAt = -9999, lastShakeSign = 0, spinAcc = 0, lastMotionT = 0;
let debugAcc = 0, lastClass = '';
const magHist = [];
function onMotion(e) {
  detectAccSign(e);
  const raw = e.acceleration || e.accelerationIncludingGravity;
  if (!raw || raw.x == null || !orient) return;
  const now = performance.now();
  const dt = lastMotionT ? Math.min(0.1, (now - lastMotionT) / 1000) : 0.016; lastMotionT = now;
  const m = orient, a = { x: raw.x * accSign, y: raw.y * accSign, z: raw.z * accSign };
  const w = { x: m.m11 * a.x + m.m12 * a.y + m.m13 * a.z, y: m.m21 * a.x + m.m22 * a.y + m.m23 * a.z, z: m.m31 * a.x + m.m32 * a.y + m.m33 * a.z };
  const mag = Math.hypot(w.x, w.y, w.z);
  debugAcc = mag;
  magHist.push(mag); if (magHist.length > 30) magHist.shift();
  const rr = e.rotationRate;
  if (rr && rr.alpha != null) { spinAcc += Math.abs(rr.alpha) * dt; gyroMag = Math.hypot(rr.alpha, rr.beta, rr.gamma); }
  const th = SENS[sensIdx].th;
  const chKind = state?.challenge?.kind;
  // 搖晃：上下方向反覆超過門檻
  if (Math.abs(w.z) > th * 0.85 && now - lastShakeAt > 110 && Math.sign(w.z) !== lastShakeSign) {
    lastShakeAt = now; lastShakeSign = Math.sign(w.z);
    ws.send({ type: 'gest', kind: 'shake', v: clamp((Math.abs(w.z) - th) / th, 0, 1) }); if (chKind === 'shake') { flash('g', '搖！'); buzz(8); }
  }
  if (!bursting) {
    if (mag > th && now - lastGestureAt > 250) { bursting = true; burstStart = now; peak = mag; peakReached = false; classified = false; vSum = { ...w }; }
  } else {
    if (mag > peak) peak = mag; else if (!peakReached && mag < peak * 0.8) peakReached = true;
    if (!peakReached) { vSum.x += w.x; vSum.y += w.y; vSum.z += w.z; }
    const dur = now - burstStart;
    if ((peakReached || dur > 140) && !classified) { classified = true; classify(now, th); }
    if ((mag < th * 0.5 && dur > 60) || dur > 300) bursting = false;
  }
}
let gyroMag = 0;
function stillness() {
  if (magHist.length < 10) return 1;
  const mean = magHist.reduce((s, v) => s + v, 0) / magHist.length;
  const sd = Math.sqrt(magHist.reduce((s, v) => s + (v - mean) ** 2, 0) / magHist.length);
  return clamp(1 - sd / 1.4 - gyroMag / 90, 0, 1);
}
function classify(now, th) {
  if (state?.challenge?.kind === 'shake') return;
  const m = orient;
  let fx = m.m12, fy = m.m22; const fl = Math.hypot(fx, fy) || 1; fx /= fl; fy /= fl;
  const up = vSum.z, fwd = vSum.x * fx + vSum.y * fy, lat = -vSum.x * fy + vSum.y * fx;
  const horiz = Math.hypot(fwd, lat);
  let kind = null;
  if (up > 0 && up > 1.15 * horiz) kind = 'raise';
  else if (fwd > 0 && fwd > 1.1 * Math.abs(up) && fwd > 1.2 * Math.abs(lat)) kind = 'thrust';
  else if (Math.abs(lat) > 1.1 * Math.abs(up) && Math.abs(lat) > 1.2 * Math.abs(fwd)) kind = 'swing';
  lastClass = `${kind || '-'} up ${up.toFixed(0)} fwd ${fwd.toFixed(0)} lat ${lat.toFixed(0)}`;
  if (!kind) return;
  // 按鍵模式：手機只拿來傾斜走路，刺 / 揮 / 舉（格擋）都不送，改按 A / B（劇情挑戰中照送，兩種都能過）
  if (atkMode === 'button' && !state?.challenge) return;
  lastGestureAt = now;
  const v = clamp((peak - th) / (th * 2.2), 0, 1);
  ws.send({ type: 'gest', kind, v: +v.toFixed(2) });
  flash('g', { raise: '⤒ 舉起', thrust: '→ 刺！', swing: '↔ 揮！' }[kind]);
  buzz(kind === 'raise' ? 15 : [20, 30, 25]);
}

// ---------- 麥克風 ----------
let micOn = false, audioCtx = null, analyser = null, micBuf = null, floorDb = -60, micTimer = null;
async function enableMic() {
  if (micOn) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const src = audioCtx.createMediaStreamSource(stream);
    analyser = audioCtx.createAnalyser(); analyser.fftSize = 2048; analyser.smoothingTimeConstant = 0;
    src.connect(analyser);
    micBuf = new Float32Array(analyser.fftSize);
    micOn = true; $('micBtn').textContent = '麥克風：開';
    clearInterval(micTimer); micTimer = setInterval(micTick, 80);
  } catch (e) { console.warn(e); $('joinMsg').textContent = '沒有取得麥克風權限：需要聲音的技能可用螢幕按鈕代替。'; }
}
function micTick() {
  if (!analyser) return;
  if (audioCtx.state === 'suspended') audioCtx.resume();
  analyser.getFloatTimeDomainData(micBuf);
  let sum = 0; for (let i = 0; i < micBuf.length; i++) sum += micBuf[i] * micBuf[i];
  const rms = Math.sqrt(sum / micBuf.length), db = 20 * Math.log10(rms + 1e-7);
  floorDb = Math.min(db, floorDb + 0.05);                  // 噪音底慢慢上浮、立即下探
  if (floorDb < -75) floorDb = -75;
  const level = clamp((db - floorDb - 8) / 32, 0, 1);
  const pitch = level > 0.15 ? detectPitch(micBuf, audioCtx.sampleRate) : null;
  $('micMeter').firstElementChild.style.width = `${Math.round(level * 100)}%`;
  $('micTxt').textContent = pitch ? `${Math.round(pitch)} Hz` : '';
  if (joined) ws.send({ type: 'mic', level: +level.toFixed(2), pitch: pitch ? Math.round(pitch) : null });
}
function detectPitch(buf, sr) {
  // 簡易自相關：找 80–1000 Hz 的最佳延遲
  const n = buf.length, minLag = Math.floor(sr / 1000), maxLag = Math.floor(sr / 80);
  let best = -1, bestLag = 0;
  for (let lag = minLag; lag <= maxLag; lag += 2) {
    let c = 0; for (let i = 0; i < n - lag; i += 4) c += buf[i] * buf[i + lag];
    if (c > best) { best = c; bestLag = lag; }
  }
  if (bestLag === 0) return null;
  let e = 0; for (let i = 0; i < n; i += 4) e += buf[i] * buf[i];
  return best / e > 0.25 ? sr / bestLag : null;
}
$('micBtn').onclick = async () => { if (micOn) { clearInterval(micTimer); analyser = null; micOn = false; $('micBtn').textContent = '麥克風：關'; } else await enableMic(); };

// ---------- 回饋 ----------
let gestFlashing = false, gestTimer = null;
function flash(kind, text) {
  const main = $('main');
  main.classList.remove('flash-A', 'flash-B', 'flash-g'); main.classList.add(`flash-${kind}`);
  if (text) { gestFlashing = true; $('gest').textContent = text; }
  clearTimeout(gestTimer);
  gestTimer = setTimeout(() => { gestFlashing = false; $('gest').textContent = ''; main.classList.remove('flash-A', 'flash-B', 'flash-g'); if (state) renderState(state); }, 400);
}
function buzz(p) { if (vibrate && navigator.vibrate) navigator.vibrate(p); }
$('sens').onclick = () => { sensIdx = (sensIdx + 1) % SENS.length; $('sens').textContent = `手勢靈敏度：${SENS[sensIdx].label}`; };
function setAtkMode(m) {
  atkMode = m; try { localStorage.setItem('rpgAtk', m); } catch {}
  $('atkMode').textContent = `操作：${m === 'button' ? '按鍵（傾斜只用來走路）' : '體感（揮 / 刺 / 舉手機）'}`;
  $('btnA').innerHTML = mySide === 'B' ? `A<small>攻擊</small>` : `A<small>${m === 'button' ? '確定 / 調查 / 攻擊' : '確定 / 調查 / 刺'}</small>`;
  $('btnB').innerHTML = mySide === 'B' ? 'B<small>格擋</small>' : 'B<small>格擋 / 按住瞄準</small>';
  $('btnM').style.display = mySide === 'B' ? 'none' : '';
  document.body.classList.toggle('p2', mySide === 'B');
  if (joined) ws.send({ type: 'cfg', attack: m });
  lastQuick = ''; lastP2Sig = '';
  if (state) renderState(state);
}
// 遊玩人數：隨時切換。1P = 切整個房間的單人 / 雙人；2P = 自己加入 / 退出
function renderCoop(s) {
  const on = s?.coop !== false;
  $('coopBtn').textContent = mySide === 'B' ? (on ? '退出 2P（切回單人）' : '加入 2P（切成雙人）') : `遊玩人數：${on ? '雙人' : '單人'}（點一下切換）`;
}
function sendCoop(on) { ws.send({ type: 'cfg', coop: on }); buzz(20); flash('g', on ? '切成雙人' : '切成單人'); }
$('coopBtn').onclick = () => sendCoop(state?.coop === false);
$('p2Join').onclick = () => sendCoop(true);
$('atkMode').onclick = () => setAtkMode(atkMode === 'button' ? 'motion' : 'button');
setAtkMode(atkMode);
$('flipY').onclick = () => { flipY = !flipY; $('flipY').textContent = `前後反轉：${flipY ? '開' : '關'}`; };
$('flipX').onclick = () => { flipX = !flipX; $('flipX').textContent = `左右反轉：${flipX ? '開' : '關'}`; };
$('vib').onclick = () => { vibrate = !vibrate; $('vib').textContent = `震動：${vibrate ? '開' : '關'}`; };
$('dbg').onclick = () => { showDebug = !showDebug; $('dbg').textContent = `除錯數值：${showDebug ? '開' : '關'}`; $('debug').style.display = showDebug ? '' : 'none'; };
$('debug').style.display = 'none';
setInterval(() => { if (showDebug) $('debug').textContent = `acc ${debugAcc.toFixed(1)} sign ${accSignLocked ? (accSign > 0 ? '+' : '-') : '?'} th ${SENS[sensIdx].th}\npitch ${(pitchDeg - basePitch).toFixed(0)}° roll ${(rollDeg - baseRoll).toFixed(0)}° head ${headRel.toFixed(0)}° still ${stillness().toFixed(2)}\n${lastClass}`; }, 150);

// ---------- 保持連線 / 螢幕常亮 / 防縮放 ----------
let wakeLock = null;
async function requestWakeLock() { try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* ignore */ } }
document.addEventListener('visibilitychange', () => { if (!joined) return; if (document.visibilityState === 'visible') { requestWakeLock(); sendJoin(); } else ws.send({ type: 'leave' }); });
addEventListener('pagehide', () => { if (joined) ws.send({ type: 'leave' }); });
setInterval(() => { if (joined && document.visibilityState === 'visible') ws.send({ type: 'ping', t: Date.now() }); }, 2000);
for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(t, (e) => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
let lastTouchEnd = 0;
document.addEventListener('touchend', (e) => { const now = Date.now(); if (now - lastTouchEnd < 350 && !e.target.closest?.('input, textarea, select')) { e.preventDefault(); } lastTouchEnd = now; }, { passive: false });

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function angleDiff(a, b) { let d = (a - b) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return d; }
if (room) $('go').focus();
