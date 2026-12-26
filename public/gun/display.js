// 《手機神槍手》顯示端：Canvas 2D。虛擬畫面 1600×900，等比縮放到視窗。
// 伺服器送來敵人在畫面上的位置（腳底 x,y 與身高 h）、玩家準星與事件；這裡只負責畫與播音效。
import { connect, qs } from '/common.js';
import * as sfx from '/gun/sfx.js';
import { createTrainView } from '/gun/train-view.js';
import { BEAT, HINTS as RAIL_HINTS, RAIL_TYPES, CENTER_Y, PLAYER_Y, enemyAt, weakWorld, worldToScreen, sceneAt as railSceneAt, SCENE_NAME, WEAPONS, PROPS, PROP_R, BOSS, BOSS_LINES, BOSS_DEADLINE, ROUTE_SEC, propTarget, propWindow } from '/gun/rail-shared.js';
import { levelOf, skiffCenter, ECHO, FORK, AREA_NAME, EXPRESS, ZONE_KEY } from '/gun/rail-levels.js';
import { propRadius, GROUND } from '/gun/rail-shared.js';
const LVL = () => levelOf(state.level || 1);
const BL = () => state.surge?.bossLv ?? LVL().id;   // 首領是哪一關的（夜班快線的首領是抽的）

const $ = (id) => document.getElementById(id);
const W = 1600, H = 900, HORIZON = 400;
const COLOR = { A: '#3aa0ff', B: '#ff9f2e' };
const SIDES = ['A', 'B'];
const cv = $('cv'), ctx = cv.getContext('2d');
const glCanvas = $('gl');
const stage = $('stage');

let roomCode = (qs('room') || '').toUpperCase();
let joinedMsg = null;
let state = null;
let stateAt = 0;
let lastEventId = 0, skipOldEvents = true;
const isTrain = () => !!state && state.phase !== 'lobby' && (state.mode === 'train' || state.mode === 'range');
const isRail = () => !!state && state.phase !== 'lobby' && state.mode === 'rail';
// 槍手橫向位置：伺服器即時轉送（pos），這裡做插值與有限預測（最多往前推 50 ms）
const net = { A: { p: 0, v: 0, at: -1e9, shown: 0, lat: null, latAt: 0, latNew: false }, B: { p: 0, v: 0, at: -1e9, shown: 0, lat: null, latAt: 0, latNew: false } };
const latLog = [];        // 實測的起步延遲（毫秒）：手機偵測 + 網路 + 這裡畫出來
const aims = { A: { x: W / 2, y: H / 2, tx: W / 2, ty: H / 2, kick: 0 }, B: { x: W / 2, y: H / 2, tx: W / 2, ty: H / 2, kick: 0 } };
const shown = new Map();  // 敵人 id → 平滑後的畫面位置
const fx = [];            // 特效
let shake = 0, hurtFlash = 0, banner = null;

// ---------- 連線 ----------
// 進場畫面：網址沒帶房號就先問「開新房間 / 輸入房號加入」。帶 ?room= 的（邀請連結、重新整理）或 ?auto 直接進；?join=1 表示房間要已經存在
let entered = !!roomCode || qs('auto') != null, joinOnly = qs('join') === '1';
const ws = connect(onMessage, (api) => { if (!entered) return; skipOldEvents = true; api.send({ type: 'join', role: 'display', game: 'gun', room: roomCode, existing: joinOnly || undefined }); if (mouseSide) api.send({ type: 'kb', side: mouseSide, on: true }); sendGfx(); });
import { createStoryView } from '/gun/story-view.js';
const story = createStoryView({ stage: document.getElementById('stage'), send: (m) => ws.send(m), calm: () => !!tv?.calm, setSfxMuted: sfx.setMuted });
addEventListener('pagehide', () => story.leave());
// 我的車票（乘客簿 / 衣櫃 / 支援站）：存檔落在這台顯示器
import { createAlbumView } from '/gun/album-view.js';
const album = createAlbumView({ stage: document.getElementById('stage'), send: (m) => ws.send(m), calm: () => !!tv?.calm, onOutfit: (o) => rv?.setOutfit?.(o) });
const ALBR = '/assets/gun/market3d/album/';
const SUPN = {};   // 支援卡名（資料檔）
fetch(`${ALBR}bond/support.json`).then((r) => r.json()).then((d) => { for (const c of d) SUPN[c.id] = c.name; }).catch(() => {});
const ticketPops = [];   // 戰鬥中剛入冊的票：左上角亮一下小頭像，結算再翻
function saveExpress() {
  try {
    if (state.expressOpen && localStorage.getItem('gunExpressOpen') !== '1') localStorage.setItem('gunExpressOpen', '1');
    if (state.bestExpress > (Number(localStorage.getItem('gunExpressBest')) || 0)) localStorage.setItem('gunExpressBest', String(state.bestExpress));
  } catch { /* ignore */ }
}
function onMessage(msg) {
  if (msg.type === 'joined') {
    joinedMsg = msg; roomCode = msg.room; joinOnly = false;                    // 進來過了：之後斷線重連照舊（伺服器重開也能把房間開回來）
    const u = new URL(location.href);
    if (u.searchParams.get('room') !== roomCode || u.searchParams.has('join')) { u.searchParams.set('room', roomCode); u.searchParams.delete('join'); history.replaceState(null, '', u); }
    $('partyMouse').style.display = msg.mouse ? '' : 'none'; $('keysMouse').style.display = msg.mouse ? '' : 'none';   // 滑鼠試玩只在開發機（伺服器 GUN_MOUSE=1）
    $('entry').style.display = 'none'; $('inviteCode').textContent = roomCode; $('inviteUrl').textContent = inviteUrl();
    $('roomCode').textContent = roomCode; $('roomCodeBig').textContent = roomCode;
    loadQr(); buildHostPicker();
    album.onJoined();
    // 夜班快線：只記「已解鎖」與最佳成績（存在這台顯示器），換房間也帶得走
    try { const xq = qs('express'); if (localStorage.getItem('gunExpressOpen') === '1' || xq) ws.send({ type: 'unlock', best: Number(localStorage.getItem('gunExpressBest')) || 0, fixed: xq === 'fixed', seed: xq && /^\d+$/.test(xq) && xq !== '1' ? Number(xq) : undefined }); } catch { /* 沒有儲存空間：這個房間破關後照樣解鎖 */ }   // ?express=1 直接解鎖、=fixed 固定路線、=數字 指定種子（驗證用）
  } else if (msg.type === 'state') {
    if (msg.state.game !== 'gun') return;
    state = msg.state; stateAt = performance.now();
    if (mouseSide && mouseOk && !state.players[mouseSide].kb) dropMouse();      // 位置被手機接手了
    for (const s of SIDES) if (s !== mouseSide) setAim(s, state.players[s].x, state.players[s].y);   // 自己的滑鼠準星在本機直接跟，不等伺服器繞一圈
    handleEvents(state.events || []);
    story.sync(state); album.sync(state);
    saveExpress();
    const lobby = state.phase === 'lobby';
    $('lobby').style.display = lobby ? 'flex' : 'none';
    $('howto').style.display = lobby ? 'block' : 'none';
    $('roombox').style.display = lobby ? 'none' : 'flex';
    $('keys').style.display = lobby ? 'block' : 'none';
    $('party').style.display = lobby && !state.album?.open ? 'flex' : 'none'; if (!lobby) $('invite').style.display = 'none';
    syncParty();
    const tNow = performance.now();
    for (const s of SIDES) { const n = net[s], sp = state.players[s].pos; if (sp != null && tNow - n.at > 150) { n.p = sp; n.v = 0; } }
  } else if (msg.type === 'album' || msg.type === 'albumRes' || msg.type === 'albumBad') {
    album.onMessage(msg);
  } else if (msg.type === 'aim') {
    perfAim(msg.side);
    if (msg.side !== mouseSide) setAim(msg.side, msg.x, msg.y);
  } else if (msg.type === 'kbRes') {
    if (msg.side === mouseSide && msg.on) { if (msg.ok) mouseOk = true; else { dropMouse(); flashParty(msg.why === 'phone' ? '請用手機當槍' : '這個位置已經有人了'); } }
  } else if (msg.type === 'error' && !joinedMsg) {
    entered = false; showEntry(msg.text || '進不了房間');
  } else if (msg.type === 'pos') {
    const n = net[msg.side], tNow = performance.now(), d = tNow - n.at;
    n.v = d > 2 && d < 200 ? (msg.p - n.p) / (d / 1000) : 0;
    n.p = msg.p; n.at = tNow;
    if (msg.lat != null) { n.lat = msg.lat; n.latAt = tNow; n.latNew = true; }
  }
}
function setAim(side, x, y) { const a = aims[side]; a.tx = W / 2 * (1 + x); a.ty = H / 2 * (1 + y); }

// ---------- QR ----------
let hostIdx = 0;
function controllerUrl() {
  let host = qs('host') || location.hostname;
  if ((host === 'localhost' || host === '127.0.0.1') && joinedMsg?.hosts?.length) host = joinedMsg.hosts[hostIdx % joinedMsg.hosts.length];
  const port = location.port ? `:${location.port}` : '';
  return `${location.protocol}//${host}${port}/gun/controller?room=${roomCode}`;
}
function loadQr() {
  const url = controllerUrl();
  const src = `/qr?text=${encodeURIComponent(url)}`;
  $('qrBig').src = src; $('qrSmall').src = src; $('qrUrl').textContent = url;
}
function buildHostPicker() {
  const box = $('hosts');
  const hosts = joinedMsg?.hosts || [];
  const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (!local || hosts.length < 2) { box.style.display = 'none'; return; }
  box.style.display = 'flex';
  box.replaceChildren(document.createTextNode('QR code 用的 IP：'));
  hosts.forEach((h, i) => {
    const b = document.createElement('button');
    b.textContent = h; b.className = i === hostIdx ? 'on' : '';
    b.onclick = () => { hostIdx = i; loadQr(); buildHostPicker(); };
    box.appendChild(b);
  });
}

// ---------- 事件 → 特效 / 音效 ----------
function handleEvents(events) {
  if (skipOldEvents) { skipOldEvents = false; lastEventId = events.reduce((m, e) => Math.max(m, e.id), 0); return; }
  for (const ev of events) {
    if (ev.id <= lastEventId) continue;
    lastEventId = ev.id;
    const col = COLOR[ev.side] || '#fff';
    if (ev.k === 'start') { trainMode = ev.mode !== 'endless'; railMode = ev.mode === 'rail'; }
    if (ev.k === 'mod') { sfx.play('reload'); continue; }                       // 升級成功 / 被拒：畫面由整備車庫自己更新
    if (ev.k === 'deny') { sfx.play('empty'); continue; }
    if (ev.k === 'ashot') { album.shot(ev.x, ev.y, ev.side); sfx.play('shot'); continue; }
    if (ev.k === 'anav') { album.nav(ev.cmd); continue; }
    if (ev.k === 'ticket') { ticketPops.push({ id: ev.tid, t: 0 }); sfx.play('head'); continue; }
    if (ev.k === 'grow') {                                                      // 支援卡生效：卡名 + 這一次給了什麼（標記類的看敵人身上的框，不另外跳字）
      if (ev.card === 'prism' || ev.card === 'sonic' || ev.card === 'forge') continue;
      const nm = SUPN[ev.card] || ({ recover: '反擊回收' })[ev.card] || '';
      const what = ev.dust ? `+${ev.n} 星砂` : ev.charge ? '就緒' : ({ ember: '+1 發', recover: '+1 發', ray: '保險絲 +1', patch: '保險絲 +1', kiln: `+${ev.n} 發`, dawn: `+${ev.n} 星砂`, weave: `+${ev.n} 發`, relay: `+${ev.n} 發`, split: '+1 發', tinker: `特殊彈 +${ev.n}`, rescue: '擋下致命一擊！', flare: '全隊回滿、清彈', coolant: `清掉 ${ev.n} 枚來彈`, chainpay: '委託達成', sidestep: '+1 傷', lastshot: `+${ev.n} 傷`, burst: `+${ev.n} 傷`, spring: '濺射', tunnel: '貫穿', focusline: '連擊保護' })[ev.card] || '';
      if (nm && !(ev.card === 'barrage' && !ev.charge)) fx.push({ k: 'text', x: ev.side ? (ev.side === 'A' ? W / 2 - 300 : W / 2 + 300) : W / 2, y: 640, t: 0, life: 1.6, text: `${nm}　${what}`, col: '#ffe5ae', size: 30 });
      continue;
    }
    if (ev.k === 'reroll') { playWav('select'); fx.push({ k: 'text', x: W / 2, y: 260, t: 0, life: 1.4, text: `調度特權：重抽！（剩 ${ev.left} 次）`, col: '#ff9ad5', size: 36 }); continue; }
    if (trainMode && handleTrainEvent(ev, col)) continue;
    switch (ev.k) {
      case 'shot':
        aims[ev.side].kick = 1;
        fx.push({ k: 'flash', x: ev.x, y: ev.y, t: 0, life: 0.1, col });
        fx.push({ k: 'hole', x: ev.x, y: ev.y, t: 0, life: 0.9 });
        sfx.play('shot'); break;
      case 'empty':
        fx.push({ k: 'text', x: ev.x, y: ev.y - 50, t: 0, life: 0.7, text: '喀！沒子彈', col: '#ff6b7a', size: 30 });
        sfx.play('empty'); break;
      case 'reload':
        fx.push({ k: 'text', x: aims[ev.side].x, y: aims[ev.side].y - 50, t: 0, life: 0.8, text: '換彈完成', col, size: 30 });
        sfx.play('reload'); break;
      case 'hit':
        sparks(ev.x, ev.y, ev.head ? '#fff27a' : '#ffffff', 8);
        sfx.play('hit'); break;
      case 'kill':
        sparks(ev.x, ev.y, ev.etype === 'tank' ? '#ff7a6b' : ev.etype === 'runner' ? '#ffd84a' : ev.etype === 'drone' ? '#c59bff' : '#6fe3c4', 26, ev.h / 90);
        fx.push({ k: 'ring', x: ev.x, y: ev.y, t: 0, life: 0.35, r: ev.h * 0.5, col });
        fx.push({ k: 'text', x: ev.x, y: ev.y - ev.h * 0.4, t: 0, life: 1, text: `${ev.head ? '爆頭 ' : ''}+${ev.pts}`, col: ev.head ? '#fff27a' : col, size: ev.head ? 44 : 36 });
        sfx.play(ev.head ? 'head' : 'kill'); break;
      case 'hurt':
        hurtFlash = 1; shake = 1; sfx.play('hurt'); break;
      case 'wave':
        banner = { text: `第 ${ev.wave} 波`, t: 0, life: 2.2 }; sfx.play('wave'); break;
      case 'start':
        shown.clear(); break;
      case 'over':
        sfx.play('over'); break;
    }
  }
}
// 末班車模式的事件：命中演出交給 train-view，這裡只處理音效與分數字
let trainMode = false, railMode = false, bossLine = null, hazardNow = null;
const wtext = (w, str, col, size = 34) => { const q = worldToScreen(w); fx.push({ k: 'text', x: q.x, y: q.y - 40, t: 0, life: 1, text: str, col, size }); };
// 末班車 3D 的 HUD：可互動物件的靶心、拾取標記、首領部位與狀態、特殊彈量、反擊倒數
// 第四關（分流、快線燈）與第五關（回聲解碼、乘客數、結局）的 HUD
const SHAPE = ECHO.sign;
// 夜班快線的音效（現成的 wav）；畫面沒解鎖音訊時不播
const wavs = {};
function playWav(name) { if (!sfx.ready() || story.active) return; try { const a = (wavs[name] ||= new Audio(`/assets/gun/market3d/express/sound/${name}.wav`)); a.currentTime = 0; a.volume = 0.7; a.play().catch(() => {}); } catch { /* 沒聲音也能玩 */ } }
const pics = {};
const pic = (src) => { let im = pics[src]; if (!im) { im = pics[src] = new Image(); im.src = src; } return im.complete && im.naturalWidth ? im : null; };
const EXR = '/assets/gun/market3d/express/';
// 夜班快線 HUD：路線（三區 + 首領）、每人的改裝與充能、改裝選擇
function drawExpress(U, lt, playing, pulse) {
  const X = U.ex, x0 = 44, y0 = 136;
  X.zones.forEach((lv, i) => {
    const on = X.zone === i, done = X.zone > i, im = pic(`${EXR}icon/zone-${ZONE_KEY[lv]}.svg`);
    ctx.globalAlpha = done ? 0.45 : 1;
    ctx.fillStyle = on ? '#ffcf4a' : 'rgba(10,14,32,.8)'; ctx.fillRect(x0 + i * 58, y0, 50, 50);
    if (im) ctx.drawImage(im, x0 + i * 58 + 5, y0 + 5, 40, 40);
    ctx.globalAlpha = 1;
  });
  text(`▶ ${LVL().bossName}`, x0 + 3 * 58 + 6, y0 + 34, { size: 22, weight: 900, col: X.zone >= 3 ? '#ff9aa5' : 'rgba(255,255,255,.7)', align: 'left' });
  let y = y0 + 62;
  for (const s of SIDES) {                                                       // 改裝圖示：充能好的那一顆加亮框
    const m = X.mods[s]; if (!m || !state.players[s].connected || !m.own.length) continue;
    ctx.fillStyle = COLOR[s]; ctx.fillRect(x0, y + 4, 6, 36);
    m.own.forEach((id, i) => {
      const im = pic(`${EXR}icon/${id}.svg`), bx = x0 + 14 + i * 46, hot = (id === 'impact' && m.impact) || (id === 'pierce' && m.pierce);
      if (im) ctx.drawImage(im, bx, y, 42, 42);
      if (hot) { ctx.strokeStyle = `rgba(125,246,255,${0.6 + 0.4 * pulse})`; ctx.lineWidth = 4; ctx.strokeRect(bx - 2, y - 2, 46, 46); }
      if (id === 'focus' && m.focus) text('●'.repeat(m.focus), bx + 21, y + 58, { size: 14, col: '#7df6ff' });
    });
    y += 54;
  }
  if (U.grow) {                                                                // 成長模式：這一班鎖定的支援卡
    const names = SUPN, R3 = ['', 'I', 'II', 'III'], sup = U.grow.sup;
    text(`成長　${Object.entries(U.grow.cards).map(([c, lv]) => `${names[c]} ${R3[lv]}${c === 'kiln' && X.zone >= 3 ? `（${SIDES.filter((s) => state.players[s].connected).map((s) => U.grow.kiln[s]).join('／')}）` : c === 'bloom' ? `（${U.grow.rerolls}）` : c === 'patch' && sup ? `（${sup.patch}）` : c === 'rescue' && sup ? (sup.rescued ? '（已用）' : `（擊破 ${sup.kills}）`) : ''}`).join('　') || '沒有裝支援卡'}`, x0, y + 24, { size: 20, weight: 800, col: '#ffe5ae', align: 'left' });
    if (sup) for (const s of SIDES) {                                          // 各人身上的充能：擦身、跳板、穿線、免費彈、連射、三點
      const q = sup[s], p = state.players[s]; if (!p.connected) continue;
      const tags = [q.sidestep > 0 && '擦身', q.spring && '跳板', q.tunnel > 0 && `穿線×${q.tunnel}`, q.free && '免費彈', q.barrage > 0 && `連射×${q.barrage}`, q.burst > 0 && `校射 ${q.burst}/3`].filter(Boolean).join(' · ');
      if (tags) text(tags, s === 'A' ? 40 : W - 40, H - 118, { size: 20, weight: 800, col: '#ffe5ae', align: s === 'A' ? 'left' : 'right' });
    }
  }
  const d = U.draft;
  if (!d || !playing) return;
  ctx.fillStyle = 'rgba(4,6,16,.45)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(4,6,16,.82)'; ctx.fillRect(W / 2 - 420, 70, 840, 150);
  text(`改裝 ${d.n + 1}／2　選一張`, W / 2, 140, { size: 60, weight: 900, col: '#ffe5ae' });
  text(d.done ? '發車！' : `${Math.ceil(d.left)} 秒後自動選　·　${d.duo ? '各自在手機上選' : '射徽章選卡'}`, W / 2, 192, { size: 28, col: d.left < 3 && !d.done ? '#ff9aa5' : '#ffffff' });
  const card = (id, cx, cy, w, sel, off, col) => {
    const im = pic(`${EXR}card/${id}.svg`), h = w * 464 / 360;
    ctx.globalAlpha = off ? 0.3 : 1;
    if (im) ctx.drawImage(im, cx - w / 2, cy - h / 2, w, h);
    else { ctx.fillStyle = '#0b162d'; ctx.fillRect(cx - w / 2, cy - h / 2, w, h); text(EXPRESS.mods[id][0], cx, cy, { size: 26, weight: 900 }); }
    ctx.globalAlpha = 1;
    if (sel) { ctx.strokeStyle = col; ctx.lineWidth = 8; ctx.strokeRect(cx - w / 2 - 6, cy - h / 2 - 6, w + 12, h + 12); text('已確認', cx, cy + h / 2 + 38, { size: 28, weight: 900, col }); }
  };
  if (d.duo) {                                                                   // 雙人：藍在左、橘在右，各兩張；選定後亮自己的顏色
    for (const s of SIDES) {
      const o = d.opts[s]; if (!o) continue;
      const cx = s === 'A' ? W / 2 - 370 : W / 2 + 370, pk = d.pick[s];
      text(state.players[s].name || (s === 'A' ? '藍槍手' : '橘槍手'), cx, 240, { size: 30, weight: 900, col: COLOR[s] });
      o.forEach((id, i) => card(id, cx + (i ? 135 : -135), 440, 230, pk === i, pk != null && pk !== i, COLOR[s]));
    }
  } else {                                                                       // 單人：卡片在改裝門的徽章位置，下面寫名稱與說明
    const s = SIDES.find((k) => d.opts[k]), o = s && d.opts[s], pk = s && d.pick[s];
    if (o) o.forEach((id, i) => {
      const q = worldToScreen([(i ? 1 : -1) * EXPRESS.badge[0], EXPRESS.badge[1], EXPRESS.gantry[2]]), r = EXPRESS.badgeR * q.ppm;
      const cx = W / 2 + (i ? 1 : -1) * 500, cy = 520, cw = 280, off = pk != null && pk !== i;
      ctx.globalAlpha = off ? 0.3 : 1;                                           // 卡片放兩側（名稱與說明在卡上），拉一條線指到門上要射的徽章
      ctx.strokeStyle = pk === i ? COLOR[s] : 'rgba(255,226,122,.8)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx - (i ? 1 : -1) * cw / 2, cy - 120); ctx.lineTo(q.x + (i ? 1 : -1) * (r + 8), q.y); ctx.stroke();
      ctx.globalAlpha = 1;
      card(id, cx, cy, cw, pk === i, off, COLOR[s]);
      if (!rv?.ok) { const im = pic(`${EXR}icon/${id}.svg`); if (im) ctx.drawImage(im, q.x - r, q.y - r, r * 2, r * 2); }   // 2D 備援：門上的徽章用圖示代替
      ctx.strokeStyle = pk === i ? COLOR[s] : `rgba(255,226,122,${0.55 + 0.45 * pulse})`; ctx.lineWidth = pk === i ? 8 : 4; ctx.beginPath(); ctx.arc(q.x, q.y, r + (pk == null ? 5 * pulse : 0), 0, 7); ctx.stroke();
      if (pk == null) text('射這裡', q.x, q.y + r + 34, { size: 24, weight: 900, col: '#ffe27a' });
    });
  }
  if (d.reroll) {                                                               // 調度特權：單人射門上方的徽章；雙人在手機按
    if (d.duo) text('調度特權：手機按「重抽」可以換一組', W / 2, 250, { size: 26, weight: 900, col: '#ff9ad5' });
    else { const q = worldToScreen([EXPRESS.gantry[0], EXPRESS.badge[1] + 1.25, EXPRESS.gantry[2]]), r = 0.55 * q.ppm;
      ctx.fillStyle = 'rgba(40,10,40,.85)'; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, 7); ctx.fill();
      ctx.strokeStyle = `rgba(255,154,213,${0.6 + 0.4 * pulse})`; ctx.lineWidth = 5; ctx.stroke(); text('重抽', q.x, q.y + 10, { size: 26, weight: 900, col: '#ff9ad5' }); }
  }
}
function drawLate(U, lt, playing, pulse) {
  const x0 = 44, y0 = 96;
  if (U.ex) drawExpress(U, lt, playing, pulse);
  if (U.picks) {                                                               // 04：三次分流的結果與終點燈（每條快線讓首領開場少 1 格）
    text('航線', x0, y0 + 18, { size: 22, col: 'rgba(255,255,255,.85)', align: 'left' });
    (U.forks ? U.picks.slice(0, U.forks.length) : U.picks).forEach((pk, i) => { ctx.fillStyle = pk === 'R' ? '#ffcf4a' : pk === 'L' ? '#ff9ad0' : 'rgba(255,255,255,.16)'; ctx.fillRect(x0 + 60 + i * 56, y0, 44, 22); if (pk) text(pk === 'R' ? '快' : '花', x0 + 82 + i * 56, y0 + 18, { size: 18, col: '#1a1230', stroke: false }); });
    const tail = U.mult ? ['快線　擊殺 ×1.5', '#ffcf4a'] : U.next >= 0 && !U.fork ? [`下一站　${AREA_NAME[U.picks[U.next] === 'R' ? 'exchange' : 'orchard']}`, '#ffe5ae'] : U.express ? [`終點燈 ${'●'.repeat(U.express)}`, '#ffcf4a'] : null;
    if (tail) text(tail[0], x0 + 240, y0 + 18, { size: 22, weight: 900, col: tail[1], align: 'left' });
    if (U.fork && playing) { const left = Math.max(0, U.fork.until - lt); text(`選一條路　${left.toFixed(1)}`, W / 2, 452, { size: 34, weight: 900, col: left < 1 ? '#ff9aa5' : '#ffffff' }); }
  }
  if (U.saved != null) {                                                       // 05：乘客數與提示額度
    text(`乘客 ${U.saved}／27`, x0, y0 + 18, { size: 24, weight: 900, col: '#ffe5ae', align: 'left' });
    if (U.hints) text(`終戰提示 ${'◆'.repeat(U.hints)}`, x0 + 190, y0 + 18, { size: 20, col: '#7df6ff', align: 'left' });
    const E = U.echo;
    if (E && playing && U.deadAt == null) {
      const u = lt - E.t0, n = E.seq.length, cw = 78, bx = W / 2 - (n * cw) / 2, by = E.boss ? 430 : 176;
      const cap = E.done != null ? (E.copilot ? '協助復原' : '復原完成！') : u < ECHO.open ? '看順序' : '照順序射';
      text(cap, W / 2, by - 16, { size: 38, weight: 900, col: E.done != null ? '#7dff8a' : u < ECHO.open ? '#7df6ff' : '#ffe27a' });
      for (let k = 0; k < n; k++) {                                              // 步數格：答對的填滿；答案只在該顯示的時候顯示（形狀 + 順序，不只靠顏色）
        const done = k < E.step, lit = u < ECHO.open && u >= k * ECHO.cue && u < (k + 1) * ECHO.cue, show = done || (E.show && (E.open || u >= k * ECHO.cue));
        ctx.fillStyle = done ? 'rgba(125,255,138,.9)' : lit ? 'rgba(255,255,255,.95)' : 'rgba(10,14,32,.8)'; ctx.fillRect(bx + k * cw + 4, by, cw - 8, 56);
        ctx.strokeStyle = k === E.step && E.open && E.done == null ? '#ffffff' : 'rgba(255,255,255,.35)'; ctx.lineWidth = k === E.step && E.open ? 4 : 2; ctx.strokeRect(bx + k * cw + 4, by, cw - 8, 56);
        text(show ? SHAPE[E.seq[k]] : '?', bx + k * cw + cw / 2, by + 42, { size: 38, weight: 900, col: done || lit ? '#10142a' : '#ffffff', stroke: false });
        text(`${k + 1}`, bx + k * cw + 16, by + 18, { size: 14, col: done || lit ? '#10142a' : 'rgba(255,255,255,.7)', stroke: false });
      }
      for (const p of U.props) {                                                 // 牌上：亮牌時標第幾步；被提示的那一面加白色描邊
        if (!p.panel || !ECHO.kinds.includes(p.kind)) continue;
        const q = worldToScreen(propTarget(p, lt)), r = propRadius(p.kind, p.s) * q.ppm, idx = p.panel - 1;
        if (u < ECHO.open) E.seq.forEach((v, k) => { if (v === idx && u >= k * ECHO.cue && u < (k + 1) * ECHO.cue) text(`${k + 1}`, q.x, q.y - r - 12, { size: 44, weight: 900, col: '#ffffff' }); });
        if (E.hint === idx) { ctx.strokeStyle = `rgba(255,255,255,${0.7 + 0.3 * pulse})`; ctx.lineWidth = 9; ctx.beginPath(); ctx.arc(q.x, q.y, r + 10, 0, 7); ctx.stroke(); text('這一面', q.x, q.y + r + 34, { size: 24, weight: 900, col: '#ffffff' }); }
      }
    }
    if (U.deadAt != null && state.phase === 'playing' && !U.ex) {                // 結局四秒：9 → 18 → 27，然後「終點站　家」；最後一秒畫面漸亮
      const u = lt - U.deadAt, n = u < 1 ? 9 : u < 2 ? 18 : 27;
      text(`${n}／27`, W / 2, 300, { size: 110, weight: 900, col: '#ffe5ae' });
      if (u >= 2) text('終點站　家', W / 2, 420, { size: 76, weight: 900, col: '#ffffff' });
      if (u > 3) { ctx.fillStyle = `rgba(255,236,214,${Math.min(0.55, (u - 3) * 0.55)})`; ctx.fillRect(0, 0, W, H); }
    }
  }
  // 支援卡的弱點標記（獵手標記 / 稜鏡追蹤 / 護艇預報）：只是框出來，不代射；減少動態時不閃
  if (playing) for (const e of state.enemies) if (e.mark && !e.gone) { const r = Math.max(26, e.wrx * 2.2), a = tv.calm ? 1 : 0.65 + 0.35 * Math.sin(performance.now() / 120); ctx.save(); ctx.strokeStyle = `rgba(125,246,255,${a})`; ctx.lineWidth = 4; ctx.translate(e.wx, e.wy); ctx.rotate(Math.PI / 4); ctx.strokeRect(-r, -r, r * 2, r * 2); ctx.restore(); }
  if (playing) for (const e of state.enemies) if (e.bonus && !e.atk) { const r = Math.max(34, e.wrx * 2.6); ctx.strokeStyle = '#ffd84a'; ctx.lineWidth = 4; ctx.strokeRect(e.wx - r, e.wy - r, r * 2, r * 2); text('加分', e.wx, e.wy - r - 10, { size: 22, weight: 900, col: '#ffd84a' }); }   // 黃框：不開火的加分機
}
function drawSurge(lt, wx, now) {
  const U = state.surge; if (!U) return;
  const playing = state.phase === 'playing', pulse = 0.5 + 0.5 * Math.sin(now / 90);
  if (playing) for (const p of U.props) { // 只有新的可互動靶心有短促脈衝
    const [w0, w1] = propWindow(p);
    if (p.state !== 'idle' || lt < w0 || lt > w1 || p.live === false) continue;   // 熄滅的閥門不畫靶心
    const q = worldToScreen(propTarget(p, lt)), r = Math.max(14, propRadius(p.kind, p.s) * q.ppm + 8);
    if (p.tag) text(p.tag, q.x, q.y + r + 30, { size: 26, weight: 900, col: '#ffe27a' });
    ctx.strokeStyle = `rgba(255,226,122,${0.55 + 0.45 * pulse})`; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(q.x, q.y, r + 6 * pulse, 0, 7); ctx.stroke();
    if (p.kind === 'truck') text(`冷卻器 ${p.hits}/2`, q.x, q.y - r - 14, { size: 22, col: '#ffe27a' });
    if (p.kind === 'valve' && p.hits) text('再一發！', q.x, q.y - r - 14, { size: 24, weight: 900, col: '#7df6ff' });
  }
  for (const t of U.tokens) { // 標記下方標武器名與槓數；剩不到一秒會閃
    if ((t.taken || []).length && (t.taken || []).length >= SIDES.filter((s) => state.players[s].connected).length) continue;
    const q = worldToScreen(t.pos), W9 = WEAPONS[t.weapon], left = t.until - lt;
    ctx.globalAlpha = left < 1 ? 0.5 + 0.5 * pulse : 1;
    text(W9.name, q.x, q.y + 0.58 * q.ppm + 26, { size: 24, weight: 900, col: t.side ? COLOR[t.side] : W9.col });
    ctx.globalAlpha = 1;
  }
  const B = U.boss;
  if (B && playing) {
    for (const t of B.targets) { ctx.strokeStyle = `rgba(255,95,109,${0.6 + 0.4 * pulse})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(t.x, t.y, t.r + 4 + 5 * pulse, 0, 7); ctx.stroke(); }
    // 中央只顯示當前目標
    const bar = (x, w, hp, max, label) => { ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(x - 2, 150, w + 4, 16); ctx.fillStyle = '#ff5364'; ctx.fillRect(x, 152, w * Math.max(0, hp) / max, 12); text(label, x + w / 2, 186, { size: 18, col: 'rgba(255,255,255,.8)' }); };
    if (B.model) { // 第二、三關：血條與提示由快照給
      const n = B.bars.length; B.bars.forEach((b, i) => bar(n === 2 ? W / 2 - 250 + i * 280 : W / 2 - 220, n === 2 ? 220 : 440, b.hp, b.max, b.label));
      if (B.note && !(B.round && U.echo)) text(B.note, W / 2, B.round ? 414 : 172, { size: 30, weight: 900, col: '#fff27a' });   // 第四、五關的首領比較高：字放到牠下面
      for (const m of B.marks) if (m.crush) { const a = worldToScreen([-m.half - 0.5, 0.1, 0]), b = worldToScreen([m.half + 0.5, 0.1, 0]); text('◀', a.x - 20, a.y - 60, { size: 60, weight: 900, col: '#ff5364' }); text('▶', b.x + 20, b.y - 60, { size: 60, weight: 900, col: '#ff5364' }); }
    }
    else if (B.phase === 1) { bar(W / 2 - 250, 220, B.cannon.L.hp, B.cannon.L.max, '左砲'); bar(W / 2 + 30, 220, B.cannon.R.hp, B.cannon.R.max, '右砲'); }
    if (!B.model && B.phase === 2) text(`扣鎖 ${'◆'.repeat(B.latches)}${'◇'.repeat(BOSS.latches - B.latches)}${B.slam?.lit ? '　拳頭亮了，打！' : ''}`, W / 2, 172, { size: 30, weight: 900, col: B.slam?.lit ? '#fff27a' : '#ff9aa5' });
    if (!B.model && B.phase === 3) bar(W / 2 - 220, 440, B.coreHp, B.coreMax, B.coreOpen ? '核心' : '核心門開啟中…');
    if (B.deadline != null && B.phase < 4 && lt >= B.deadline - 10) text(`${{ 2: '電力即將耗盡', 3: '即將緊急停機', 4: '航線即將被收回', 5: '時刻表即將封鎖' }[BL()] || '列車即將被拖走'}　${Math.max(0, Math.ceil(B.deadline - lt))}`, W / 2, 262, { size: 40, weight: 900, col: '#ff5364' });
  }
  // 第二關：送電艇的三格電；第三關：冷卻電。地面帶：白箭頭指最寬的安全方向，最後 0.4 秒轉琥珀
  if (U.skiff || U.cells != null) {
    const n = U.skiff ? U.skiff.cells : U.cells, col = U.skiff ? '#7dff8a' : '#7df6ff';
    const y0 = 96, x0 = 44;                                                     // 左上、保險絲下面：不擋中央的首領提示
    text(U.skiff ? '送電艇' : '冷卻電', x0, y0 + 18, { size: 22, col: 'rgba(255,255,255,.85)', align: 'left' });
    for (let i = 0; i < 3; i++) { ctx.fillStyle = i < n ? col : 'rgba(255,255,255,.16)'; ctx.fillRect(x0 + 80 + i * 56, y0, 44, 22); }
    const tail = U.skiff?.ward ? ['艇盾', '#7df6ff'] : U.skiff?.jam ? ['干擾中：魚雷多一層盾', '#ff7ad9'] : U.skiff && n === 0 ? ['零電拖行中', '#ff9aa5'] : !U.skiff && n === 0 ? ['沒電：閥門要打兩次', '#ff9aa5'] : null;
    if (tail) text(tail[0], x0 + 256, y0 + 18, { size: 22, weight: 900, col: tail[1], align: 'left' });
    if (U.skiff && playing) { const q = worldToScreen(skiffCenter(U.skiff.x)); if (state.enemies.some((e) => e.target === 'skiff' && !e.fired) || (state.shots || []).some((x) => x.target === 'skiff' && !x.done)) text('◆ 射掉魚雷！', q.x, q.y - 70, { size: 26, weight: 900, col: '#ff7ad9' }); }
  }
  if (playing) for (const sh of state.shots || []) {
    if (sh.done || sh.kind !== 'band') continue;
    const left = sh.ab * BEAT - lt, q = worldToScreen([sh.to[0] + sh.safe * 0.9, 0.1, -0.6]), hot = left < 0.4;
    text(sh.safe < 0 ? '◀' : '▶', q.x, q.y - 30, { size: 64, weight: 900, col: hot ? '#ffb42e' : '#ffffff' });
    const c = worldToScreen([sh.to[0], 0.1, -1.6]); text(sh.band === 'steam' ? '蒸汽帶 · 打閥可關' : sh.band === 'beam' ? '光束' : '沖壓帶', c.x, c.y - 96, { size: 22, weight: 900, col: hot ? '#ffb42e' : '#ff9aa5' });
  }
  // 跳蹲障礙：2 秒前亮出形狀與文字，最後 0.58 秒白邊提醒；每位槍手頭上各自提示
  hazardNow = null;
  if (playing) for (const h of U.hazards || []) {
    const left = h.at - lt; if (h.done || left > 2 || left <= 0) continue;
    hazardNow = h;
    const jump = h.act === 'jump', col = jump ? '#7dffc8' : '#ff8fd0', hot = left < 0.58, label = jump ? '跳 ↑' : '蹲 ↓';
    ctx.fillStyle = 'rgba(6,10,24,.72)'; ctx.fillRect(W / 2 - 190, 176, 380, 84);
    ctx.strokeStyle = hot ? '#ffffff' : col; ctx.lineWidth = hot ? 8 : 4; ctx.strokeRect(W / 2 - 190, 176, 380, 84);
    text(`${label}　${jump ? '手機往上' : '手機往下'}`, W / 2, 232, { size: 44, weight: 900, col });
    for (const sd of SIDES) { const p = state.players[sd]; if (!p.connected) continue; const q = worldToScreen([wx[sd], PLAYER_Y + 2.75, 0]); const did = p.act && p.act.k === h.act && h.at - p.act.at <= (jump ? 0.84 : 0.98); text(did ? '✓' : label, q.x, q.y, { size: hot ? 50 : 38, weight: 900, col: did ? '#ffffff' : col }); }
  }
  drawLate(U, lt, playing, pulse);
  if (story.arriving(state)) text('進站中…', W / 2, 560, { size: 44, weight: 900, col: '#ffe5ae' });
  if (bossLine && playing) { bossLine.t = (performance.now() - (bossLine.t0 ??= performance.now())) / 1000; if (bossLine.t < 2.6) { ctx.globalAlpha = Math.min(1, (2.6 - bossLine.t) * 2); text(bossLine.text, W / 2, BL() === 5 && !state.surge?.ex && state.surge?.deadAt != null ? 620 : LVL().id >= 4 ? 480 : 226, { size: LVL().id >= 4 ? 40 : 46, weight: 900, col: '#ffe5ae' }); ctx.globalAlpha = 1; } }
  // 左下 / 右下：特殊彈量與槓數；反擊倒數跟在角色旁邊
  for (const s of SIDES) {
    const p = state.players[s]; if (!p.connected) continue;
    const x = s === 'A' ? 40 : W - 40, align = s === 'A' ? 'left' : 'right', W9 = WEAPONS[p.weapon || 'pulse'];
    text(`${W9.name}${p.hold ? ' · 連射中' : ''}`, x, H - 86, { size: 22, col: W9.col, align });
    text(p.weapon === 'pulse' ? `${p.ammo}/${p.mag || state.mag}` : String(p.special), x, H - 42, { size: 46, weight: 900, col: W9.col, align });
    ctx.fillStyle = W9.col; for (let i = 0; i < W9.bars; i++) ctx.fillRect(s === 'A' ? x + 120 + i * 16 : x - 132 - i * 16, H - 74, 12, 30);
    if (p.counter > 0 && playing) { const h = worldToScreen([wx[s], PLAYER_Y + 2.45, 0]); text(p.counterOn ? `反擊 +2　${p.counter.toFixed(1)}` : '反擊 +2 待命', h.x, h.y, { size: 24, weight: 900, col: '#7df6ff' }); }
  }
}
// 結算：這一局新入冊的乘客只報數量；回首頁進整備車庫的乘客簿再翻（未讀會留著）
function drawFresh() {
  const ids = state.album?.fresh || []; if (!ids.length) return;
  text(`新乘客 ${ids.length} 位　回主選單到「整備車庫」的乘客簿翻開`, W / 2, 716, { size: 26, weight: 900, col: '#ffcf4a' });
}
function handleTrainEvent(ev, col) {
  tv.onEvent(ev, aims);
  if (railMode) {
    rv?.onEvent?.(ev);
    switch (ev.k) { // 3D 版多出來的事件
      case 'lock': sfx.play('lock'); return true;
      case 'efire': sfx.play(ev.kind === 'shell' ? 'boom' : 'zap'); return true;
      case 'intercept': fx.push({ k: 'text', x: ev.x, y: ev.y - 40, t: 0, life: 0.9, text: `攔截 +${ev.pts}`, col: ev.beat ? '#fff4c8' : col, size: 36 }); sfx.play('head'); return true;
      case 'graze': fx.push({ k: 'text', x: ev.x, y: ev.y - 150, t: 0, life: 1.4, text: '擦到了！下次要移開', col: '#ffe5ae', size: 34 }); sfx.play('hit'); return true;
      case 'pass': fx.push({ k: 'text', x: ev.x, y: ev.y - 150, t: 0, life: ev.perfect ? 1.1 : 0.8, text: ev.perfect ? '完美閃避！反擊 +2' : '閃過！', col: ev.perfect ? '#7df6ff' : COLOR[ev.side], size: ev.perfect ? 42 : 34 }); sfx.play(ev.perfect ? 'head' : 'whoosh'); return true;
      case 'kill': // 三台以上只跳一個「連鎖 ×N」
        if (!ev.quiet) fx.push({ k: 'text', x: ev.x, y: ev.y - ev.h * 0.45, t: 0, life: 0.9, text: `${ev.beat ? '合拍 ' : ''}+${ev.pts}`, col: ev.beat ? '#fff4c8' : col, size: ev.head ? 40 : 34 });
        sfx.play(ev.head ? 'head' : 'kill'); return true;
      case 'chain': fx.push({ k: 'text', x: ev.x, y: ev.y - 90, t: 0, life: 1.2, text: `連鎖 ×${ev.n}　+${ev.pts}`, col: '#ffe27a', size: 46 }); return true;
      case 'shot': aims[ev.side].kick = 1; sfx.play(ev.weapon === 'rail' ? 'zap' : ev.weapon === 'scatter' ? 'boom' : 'shot'); return true;
      case 'pickup': wtext(ev.w, `${WEAPONS[ev.weapon].name}！`, WEAPONS[ev.weapon].col, 40); sfx.play('reload'); return true;
      case 'swap': sfx.play('magout'); return true;
      case 'prop': wtext(ev.w, ev.note ? `${ev.note} +${ev.pts}` : `+${ev.pts}`, col, 32); sfx.play('head'); return true;
      case 'prophit': sfx.play('hit'); return true;
      // 第四、五關
      case 'fork': sfx.play('wave'); return true;
      case 'pick': fx.push({ k: 'text', x: W / 2, y: 360, t: 0, life: 1.6, text: ev.pick === 'R' ? '搶快線！擊殺 ×1.5、投放雙管' : ev.timeout ? '沒人選：走花園（補彈 + 回血）' : '走花園！補彈 + 回血', col: ev.pick === 'R' ? '#ffcf4a' : '#ff9ad0', size: 40 }); sfx.play('head'); return true;
      case 'cut': wtext(ev.w, '截斷！+300', COLOR[ev.side], 36); sfx.play('head'); return true;
      case 'bosscap': wtext(ev.hw, '本輪上限', '#9aa3c7', 24); return true;
      case 'round': return true;
      case 'zone': if (ev.boss) fx.push({ k: 'text', x: W / 2, y: 330, t: 0, life: 2.2, text: `首領　${LVL().bossName}　保險絲 +1`, col: '#ffe5ae', size: 56 }); sfx.play('wave'); return true;   // 區名等選完改裝、發車時才打
      case 'draft': return true;
      case 'draftpick': playWav('select'); fx.push({ k: 'text', x: ev.side === 'A' ? W / 2 - 370 : W / 2 + 370, y: 700, t: 0, life: 1.6, text: `${EXPRESS.mods[ev.mod][0]}${ev.auto ? '（自動）' : ''}`, col: COLOR[ev.side], size: 40 }); return true;
      case 'depart': playWav('depart'); fx.push({ k: 'text', x: W / 2, y: 330, t: 0, life: 2.2, text: `第 ${ev.zone + 1} 區　${levelOf(LVL().express.zones[ev.zone]).name}`, col: '#ffe5ae', size: 56 }); return true;
      case 'ex': {                                                             // 能力觸發：音效 + 槍手頭上一行字
        if (!ev.charge) playWav(ev.mod);
        const say = { recover: `餘電 +${ev.n}`, impact: ev.charge ? '震爆就緒' : '落地反擊！', pierce: ev.charge ? '貫穿就緒' : '貫穿！', salvage: `連擊保護 ${ev.sec?.toFixed?.(0) ?? ''} 秒`, reserve: `緊急供電 +${ev.n}`, focus: `精準 +${ev.pts}` }[ev.mod];
        const h = worldToScreen([state.players[ev.side]?.wx ?? 0, CENTER_Y + 1.5, 0]);
        fx.push({ k: 'text', x: h.x, y: h.y, t: 0, life: 1.1, text: say, col: '#7df6ff', size: 28 });
        return true;
      }
      case 'exopen': fx.push({ k: 'text', x: W / 2, y: 700, t: 0, life: 4, text: '解鎖　夜班快線', col: '#ffcf4a', size: 54 }); return true;
      case 'echo':
        if (ev.ok) { wtext(ev.w, `${ev.step}／${ev.n}`, COLOR[ev.side], 36); sfx.play('head'); }
        else if (ev.ok === false) { wtext(ev.w, '不是這一面', '#ff5364', 30); sfx.play('empty'); }
        else if (ev.done && !ev.boss) fx.push({ k: 'text', x: W / 2, y: 380, t: 0, life: 1.8, text: ev.solo ? `九張車票復原！+${ev.pts}　終戰提示 +1` : '協助復原　九張車票', col: ev.solo ? '#7dff8a' : '#ffe5ae', size: 40 });
        else if (ev.done) sfx.play('reload');
        return true;
      case 'envhit': sfx.play(ev.kind === 'relay' ? 'zap' : 'boom'); return true;
      case 'bosshit': sfx.play('hit'); return true;
      case 'clang': sfx.play('empty'); return true;
      case 'skiffhit': wtext(ev.w, ev.teach ? '漏了一枚！下一枚會掉電' : ev.drag ? '電量歸零 · 改由列車拖行' : '送電艇 −1 格', '#ff7ad9', 34); sfx.play('hurt'); return true;
      case 'ward': if (ev.on) fx.push({ k: 'text', x: W / 2, y: 330, t: 0, life: 1.2, text: '艇盾啟動', col: '#7df6ff', size: 34 }); else if (ev.w) { wtext(ev.w, '艇盾擋下', '#7df6ff', 34); sfx.play('head'); } return true;
      case 'shield': wtext(ev.w, '護盾！再一發', '#ff7ad9', 28); sfx.play('empty'); return true;
      case 'tether': sfx.play('zap'); return true;
      case 'armor': fx.push({ k: 'text', x: W / 2, y: 300, t: 0, life: 0.9, text: '裝甲敲開！', col: '#ff9a3a', size: 34 }); sfx.play('boom'); return true;
      case 'gust': fx.push({ k: 'text', x: W / 2, y: 330, t: 0, life: 1.6, text: '側風！送電艇漂移', col: '#ffe5ae', size: 40 }); sfx.play('wave'); return true;
      case 'coolant': fx.push({ k: 'text', x: W / 2, y: 330, t: 0, life: 1.3, text: state.surge?.boss ? '冷卻！' : '冷卻！盾牆全開', col: '#7df6ff', size: 42 }); sfx.play('wave'); return true;
      case 'cell': if (ev.up) fx.push({ k: 'text', x: 250, y: 150, t: 0, life: 1.2, text: '電量 +1', col: '#7dff8a', size: 30 }); return true;
      case 'band': case 'crush': sfx.play('lock'); return true;
      case 'unlock': case 'propin': case 'level': return true;
      case 'act': sfx.play(ev.act === 'jump' ? 'reload' : 'magout'); return true;
      case 'obpass': { const q = worldToScreen([state.players[ev.side].wx ?? 0, PLAYER_Y + 2.6, 0]); fx.push({ k: 'text', x: q.x, y: q.y, t: 0, life: 0.8, text: ev.act === 'jump' ? '跳過！' : '蹲過！', col: COLOR[ev.side], size: 34 }); sfx.play('head'); return true; }
      case 'obhit': { const q = worldToScreen([ev.wx, PLAYER_Y + 2.6, 0]); fx.push({ k: 'text', x: q.x, y: q.y, t: 0, life: 1.3, text: ({ none: ev.act === 'jump' ? '沒跳！' : '沒蹲！', wrong: '動作錯了！', late: '太晚！', early: '太早！' })[ev.why] || '失誤', col: '#ff5364', size: 40 }); sfx.play('boom'); return true; }
      case 'cannon': wtext(ev.w, `${BL() === 2 ? '渦輪停轉' : BL() === 3 ? '綠鎖拆除' : '砲台擊毀'} +${ev.pts}`, '#ffe27a', 40); sfx.play('boom'); return true;
      case 'latch': wtext(ev.w, `${BL() === 2 ? '繫扣脫落' : BL() === 3 ? '插銷射斷' : '扣鎖破壞'} +${ev.pts}`, '#ffe27a', 40); sfx.play('boom'); return true;
      case 'slam': sfx.play('lock'); return true;
      case 'slamland': sfx.play('boom'); return true;
      case 'volley': sfx.play('lock'); return true;
      case 'boss': bossLine = { text: (LVL().bossLines || BOSS_LINES)[ev.phase], t: 0 }; sfx.play('wave'); return true;
      case 'bossdown': bossLine = { text: `${LVL().bossName}擊破！每人 +${ev.pts}${ev.bonus ? `（剩電 +${ev.bonus}）` : ''}`, t: 0 }; sfx.play('boom'); sfx.play('wave'); return true;
      case 'heal': fx.push({ k: 'text', x: 180, y: 130, t: 0, life: 1.4, text: '保險絲 +1', col: '#7dff8a', size: 32 }); sfx.play('reload'); return true;
      case 'refill': sfx.play('reload'); return true;
      case 'counter': sfx.play('head'); return true;
      case 'over': if (ev.reason === 'timeout') sfx.play('hurt'); return false;
      case 'start': bossLine = null; break;
    }
  }
  switch (ev.k) {
    case 'shot': aims[ev.side].kick = 1; sfx.play('shot'); return true;
    case 'hit': sfx.play(ev.head ? 'head' : 'hit'); return true;
    case 'kill':
      fx.push({ k: 'text', x: ev.x, y: ev.y - ev.h * 0.45, t: 0, life: 0.9, text: `${ev.beat ? '合拍 ' : ''}+${ev.pts}`, col: ev.beat ? '#fff4c8' : col, size: ev.head ? 40 : 34 });
      sfx.play(ev.head ? 'head' : 'kill'); return true;
    case 'reload': sfx.play('reload'); return true;
    case 'hurt': sfx.play('hurt'); return true;
    case 'clear': sfx.play('wave'); return true;
    case 'start': shown.clear(); fx.length = 0; return true;
  }
  return false; // empty、over 等沿用原版
}
function sparks(x, y, col, n, scale = 1) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = (120 + Math.random() * 380) * scale;
    fx.push({ k: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, t: 0, life: 0.35 + Math.random() * 0.4, col, r: 3 + Math.random() * 5 * scale });
  }
}

// ---------- 背景（畫一次存起來） ----------
const bg = document.createElement('canvas'); bg.width = W; bg.height = H;
(function drawBackground() {
  const c = bg.getContext('2d');
  const sky = c.createLinearGradient(0, 0, 0, HORIZON);
  sky.addColorStop(0, '#0d1030'); sky.addColorStop(0.6, '#3b2a63'); sky.addColorStop(1, '#e0785a');
  c.fillStyle = sky; c.fillRect(0, 0, W, HORIZON);
  // 星星
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  c.fillStyle = '#fff';
  for (let i = 0; i < 90; i++) { c.globalAlpha = 0.25 + rnd() * 0.6; c.fillRect(rnd() * W, rnd() * 240, 2, 2); }
  c.globalAlpha = 1;
  // 夕陽
  const sun = c.createRadialGradient(W / 2, HORIZON, 10, W / 2, HORIZON, 260);
  sun.addColorStop(0, 'rgba(255,230,160,.95)'); sun.addColorStop(0.25, 'rgba(255,170,110,.55)'); sun.addColorStop(1, 'rgba(255,140,110,0)');
  c.fillStyle = sun; c.fillRect(0, 0, W, HORIZON);
  // 遠方廢墟剪影
  for (const [col, base, hMin, hMax] of [['#2a2350', 0, 40, 150], ['#191736', 20, 20, 95]]) {
    c.fillStyle = col;
    let x = -20;
    while (x < W) { const w = 40 + rnd() * 90, h = hMin + rnd() * (hMax - hMin); c.fillRect(x, HORIZON - h + base * 0, w, h); if (rnd() < 0.3) c.fillRect(x + w * 0.4, HORIZON - h - 18, 6, 18); x += w + rnd() * 14; }
  }
  // 地面
  const g = c.createLinearGradient(0, HORIZON, 0, H);
  g.addColorStop(0, '#2b2444'); g.addColorStop(0.25, '#1b2a44'); g.addColorStop(1, '#0c1628');
  c.fillStyle = g; c.fillRect(0, HORIZON, W, H - HORIZON);
  c.strokeStyle = 'rgba(120,190,255,.16)'; c.lineWidth = 2;
  for (let i = -14; i <= 14; i++) { c.beginPath(); c.moveTo(W / 2 + i * 26, HORIZON); c.lineTo(W / 2 + i * 300, H); c.stroke(); }
  for (let i = 1; i <= 9; i++) { const k = (i / 9) ** 2.2; const y = HORIZON + (H - HORIZON) * k; c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
  // 防線（敵人走到這裡就會攻擊）
  c.strokeStyle = 'rgba(255,90,90,.35)'; c.lineWidth = 5; c.setLineDash([26, 18]);
  c.beginPath(); c.moveTo(0, 862); c.lineTo(W, 862); c.stroke(); c.setLineDash([]);
})();

// ---------- 畫敵人：單位座標，腳底在 (0,0)、頭頂約 -100 ----------
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
const BODY = {
  grunt:  { main: '#3fbf9f', dark: '#1f6f63', eye: '#fff27a' },
  runner: { main: '#f2c230', dark: '#8a6a12', eye: '#ff5f6d' },
  tank:   { main: '#d9534a', dark: '#7a2622', eye: '#7af0ff' },
};
function drawWalker(e, p) {
  const c = BODY[e.type], s = p.h / 100;
  const step = e.near ? 0 : Math.sin(e.ph * (e.type === 'runner' ? 3 : 1.6));
  const raising = e.near && e.atk != null;
  const windup = raising ? Math.max(0, 1 - e.atk / 0.9) : 0;   // 0 → 1：舉手準備打
  ctx.save();
  ctx.translate(p.x, p.y); ctx.scale(s, s);
  // 影子
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(0, 2, 30, 7, 0, 0, 7); ctx.fill();
  const bob = Math.abs(step) * 2;
  ctx.translate(0, -bob);
  const wide = e.type === 'tank' ? 30 : e.type === 'runner' ? 15 : 22;
  // 腿
  ctx.fillStyle = c.dark;
  const legH = e.type === 'runner' ? 30 : 16;
  rr(-wide * 0.6 - 5, -legH - 2 + step * 4, 10, legH + 2 - step * 4, 4); ctx.fill();
  rr(wide * 0.6 - 5, -legH - 2 - step * 4, 10, legH + 2 + step * 4, 4); ctx.fill();
  // 手
  ctx.strokeStyle = c.dark; ctx.lineWidth = 8; ctx.lineCap = 'round';
  const armY = -56;
  ctx.beginPath(); ctx.moveTo(-wide, armY); ctx.lineTo(-wide - 12, armY + 22 - step * 6); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(wide, armY);
  if (raising) ctx.lineTo(wide + 16, armY - 10 - windup * 34); else ctx.lineTo(wide + 12, armY + 22 + step * 6);
  ctx.stroke();
  if (raising) { ctx.fillStyle = '#ff5f6d'; ctx.beginPath(); ctx.arc(wide + 16, armY - 14 - windup * 34, 8 + windup * 4, 0, 7); ctx.fill(); }
  // 身體
  ctx.fillStyle = c.main; rr(-wide, -68, wide * 2, 68 - legH + 4, e.type === 'runner' ? 14 : 10); ctx.fill();
  ctx.fillStyle = c.dark; rr(-wide + 5, -50, wide * 2 - 10, 9, 4); ctx.fill();
  if (e.type === 'tank') { ctx.fillStyle = c.dark; rr(-wide - 8, -72, 18, 16, 6); ctx.fill(); rr(wide - 10, -72, 18, 16, 6); ctx.fill(); }
  // 頭
  ctx.fillStyle = c.main; ctx.beginPath(); ctx.arc(0, -82, 15, 0, 7); ctx.fill();
  ctx.fillStyle = '#10131f'; rr(-11, -88, 22, 11, 5); ctx.fill();
  ctx.fillStyle = raising && windup > 0.5 ? '#ff3b4a' : c.eye;
  if (e.type === 'grunt') { ctx.beginPath(); ctx.arc(0, -82.5, 4, 0, 7); ctx.fill(); }
  else { ctx.fillRect(-8, -85, 5, 5); ctx.fillRect(3, -85, 5, 5); }
  ctx.strokeStyle = c.dark; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, -97); ctx.lineTo(0, -106); ctx.stroke();
  ctx.fillStyle = c.eye; ctx.beginPath(); ctx.arc(0, -107, 3, 0, 7); ctx.fill();
  // 被打中閃白
  if (e.flash) { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,255,255,.6)'; rr(-wide, -68, wide * 2, 56, 10); ctx.fill(); ctx.beginPath(); ctx.arc(0, -82, 15, 0, 7); ctx.fill(); ctx.globalCompositeOperation = 'source-over'; }
  // 血條（多血的才畫）
  if (e.maxHp > 1) {
    ctx.fillStyle = 'rgba(0,0,0,.6)'; rr(-24, -122, 48, 7, 3); ctx.fill();
    ctx.fillStyle = '#ff6b7a'; rr(-24, -122, 48 * Math.max(0, e.hp) / e.maxHp, 7, 3); ctx.fill();
  }
  ctx.restore();
  // 快要打人的警告
  if (raising) {
    ctx.save(); ctx.globalAlpha = 0.5 + 0.5 * Math.sin(performance.now() / 70);
    ctx.fillStyle = '#ff3b4a'; ctx.font = '900 54px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('!', p.x, p.y - p.h * 1.18); ctx.restore();
  }
}
function drawDrone(e, p) {
  const s = p.h / 100;
  ctx.save(); ctx.translate(p.x, p.y); ctx.scale(s, s);
  const spin = Math.sin(performance.now() / 30);
  ctx.strokeStyle = '#5b3f96'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-48, -24); ctx.lineTo(48, -24); ctx.stroke();
  ctx.fillStyle = 'rgba(220,200,255,.55)';
  ctx.beginPath(); ctx.ellipse(-40, -30, 22 * Math.abs(spin) + 4, 4, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(40, -30, 22 * Math.abs(spin) + 4, 4, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#9b6cf0'; ctx.beginPath(); ctx.ellipse(0, 0, 46, 30, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#5b3f96'; ctx.beginPath(); ctx.ellipse(0, 12, 34, 14, 0, 0, Math.PI); ctx.fill();
  ctx.fillStyle = '#10131f'; ctx.beginPath(); ctx.arc(0, -4, 15, 0, 7); ctx.fill();
  ctx.fillStyle = '#ff5f6d'; ctx.beginPath(); ctx.arc((e.dir || 1) * 4, -4, 7, 0, 7); ctx.fill();
  ctx.restore();
}

// ---------- 末班車畫面 ----------
const tv = createTrainView({ ctx, W, H, COLOR, text: (...a) => text(...a), fallbackBg: bg, drawWalker, drawDrone, drawCrosshairOld: (...a) => drawCrosshair(...a) });
try { tv.calm = qs('calm') != null ? qs('calm') !== '0' : (localStorage.getItem('gunCalm') ?? (matchMedia('(prefers-reduced-motion: reduce)').matches ? '1' : '0')) === '1'; } catch { /* ignore */ }

// ---------- 末班車 3D 畫面（Three.js，動態載入；載不動就退回 2D 版） ----------
let rv = null, rvTried = false;
function sendGfx() { if (rvTried) ws.send({ type: 'gfx', three: !!rv?.ok }); }
(qs('2d') ? Promise.resolve(null) : import('/gun/rail-view.js').then((m) => m.createRailView({ canvas: glCanvas })))
  .catch((e) => { console.warn('[gun/rail] 3D 畫面載入失敗，末班車改用 2D 版', e); return null; })
  .then((v) => { rv = v?.ok ? v : null; rvTried = true; if (rv) { rv.calm = tv.calm; fit(); if (album.save) rv.setOutfit?.(album.save.outfit); } sendGfx(); });

// ---------- 準星 ----------
function drawCrosshair(side, p, dt) {
  const a = aims[side], col = COLOR[side];
  const k = Math.min(1, dt * 28);
  a.x += (a.tx - a.x) * k; a.y += (a.ty - a.y) * k;
  a.kick = Math.max(0, a.kick - dt * 7);
  const r = 34 + a.kick * 16;
  const empty = p.ammo <= 0;
  ctx.save(); ctx.translate(a.x, a.y);
  ctx.globalAlpha = p.reloading ? 0.45 : 1;
  ctx.lineCap = 'round';
  // 外圈黑邊讓準星在亮背景上也看得到
  for (const [w, c] of [[9, 'rgba(0,0,0,.55)'], [4.5, empty ? '#ff5f6d' : col]]) {
    ctx.strokeStyle = c; ctx.lineWidth = w;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.stroke();
    for (let i = 0; i < 4; i++) { const ang = i * Math.PI / 2; ctx.beginPath(); ctx.moveTo(Math.cos(ang) * (r - 12), Math.sin(ang) * (r - 12)); ctx.lineTo(Math.cos(ang) * (r + 14), Math.sin(ang) * (r + 14)); ctx.stroke(); }
  }
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, 4, 0, 7); ctx.fill();
  // 彈匣：準星下方一排小點
  ctx.globalAlpha = 1;
  const n = p.mag || state.mag, gap = 11, x0 = -(n - 1) * gap / 2;
  for (let i = 0; i < n; i++) { ctx.fillStyle = i < p.ammo ? '#ffe27a' : 'rgba(255,255,255,.2)'; ctx.fillRect(x0 + i * gap - 3.5, r + 24, 7, 13); }
  ctx.font = '800 22px system-ui'; ctx.textAlign = 'center';
  const label = p.reloading ? '換彈中…槍口朝前' : empty ? '槍口朝上再朝前換彈！' : p.name;
  ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.strokeText(label, 0, -r - 22);
  ctx.fillStyle = empty || p.reloading ? (Math.sin(performance.now() / 110) > 0 ? '#ff6b7a' : '#fff') : col; ctx.fillText(label, 0, -r - 22);
  ctx.restore();
}

// ---------- 文字工具 ----------
function text(str, x, y, { size = 30, col = '#fff', align = 'center', weight = 800, stroke = true } = {}) {
  ctx.font = `${weight} ${size}px system-ui, "Noto Sans TC", sans-serif`; ctx.textAlign = align;
  if (stroke) { ctx.lineWidth = Math.max(4, size / 6); ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineJoin = 'round'; ctx.strokeText(str, x, y); }
  ctx.fillStyle = col; ctx.fillText(str, x, y);
}
function drawButton(b) {
  if (b.bay) {                                                                  // 首頁下排唯一的大靶：整備車庫（字放在靶的兩側，不擠到上排的關卡名）
    const t = performance.now() / 1000;
    ctx.save(); ctx.fillStyle = 'rgba(8,12,30,.78)'; ctx.strokeStyle = `rgba(216,255,62,${0.55 + 0.35 * Math.sin(t * 3)})`; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.roundRect(b.x - 520, b.y - b.r - 12, 1040, b.r * 2 + 24, 26); ctx.fill(); ctx.stroke(); ctx.restore();
    text('出發前整備', b.x - b.r - 36, b.y - 6, { size: 40, weight: 900, col: '#d8ff3e', align: 'right' });
    text('免費進入 · 不耗子彈', b.x - b.r - 36, b.y + 30, { size: 20, col: 'rgba(255,255,255,.7)', align: 'right' });
    text(`${b.label}${b.dot ? ' ●' : ''}`, b.x + b.r + 36, b.y - 6, { size: 40, weight: 900, col: '#fff', align: 'left' });
    text(b.sub, b.x + b.r + 36, b.y + 30, { size: 20, col: b.dot ? '#ffcf4a' : 'rgba(255,255,255,.7)', align: 'left' });
    b = { ...b, label: '', sub: '' };
  }
  const t = performance.now() / 1000, pulse = 1 + Math.sin(t * 4) * 0.04;
  ctx.save(); ctx.translate(b.x, b.y); ctx.scale(pulse, pulse);
  ctx.globalAlpha = b.locked ? 0.35 : 1;
  const rings = ['#fff', '#ff5f6d', '#fff', '#ff5f6d', '#fff27a'];
  rings.forEach((c, i) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(0, 0, b.r * (1 - i / rings.length), 0, 7); ctx.fill(); });
  ctx.restore();
  const small = b.r < 60;   // 改造靶比較小，字也跟著縮
  if (b.label) text(b.done ? `${b.label} ✓` : b.label, b.x, b.y + b.r + (small ? 30 : 52), { size: small ? 26 : b.r < 75 ? 32 : 40, col: b.locked ? 'rgba(255,255,255,.4)' : b.done ? '#7dff8a' : '#fff' });
  if (b.sub) text(b.sub, b.x, b.y + b.r + (small ? 52 : 86), { size: small ? 15 : 20, col: 'rgba(255,255,255,.7)' });
}
function drawHud() {
  // 血量
  for (let i = 0; i < state.maxHp; i++) {
    const x = 44 + i * 52, y = 50, on = i < state.hp;
    ctx.save(); ctx.translate(x, y); ctx.scale(1.25, 1.25);
    ctx.fillStyle = on ? '#ff5f6d' : 'rgba(255,255,255,.16)';
    ctx.beginPath(); ctx.moveTo(0, 14); ctx.bezierCurveTo(-26, -6, -12, -24, 0, -10); ctx.bezierCurveTo(12, -24, 26, -6, 0, 14); ctx.fill();
    ctx.restore();
  }
  text(`第 ${state.wave} 波`, W / 2, 46, { size: 30, col: '#c9d2ff' });
  text(String(state.score), W / 2, 96, { size: 52 });
  if (state.breakLeft > 0) text(`下一波 ${Math.ceil(state.breakLeft)}…`, W / 2, 140, { size: 26, col: '#d9ff4a' });
  else text(`還有 ${state.left} 台`, W / 2, 134, { size: 22, col: 'rgba(255,255,255,.6)' });
  // 玩家分數
  SIDES.forEach((s) => {
    const p = state.players[s]; if (!p.connected) return;
    const x = s === 'A' ? 30 : W - 30, align = s === 'A' ? 'left' : 'right';
    text(`${p.name}  ${p.score}`, x, H - 52, { size: 28, col: COLOR[s], align });
    text(p.combo > 1 ? `連擊 ×${p.combo}` : ' ', x, H - 20, { size: 22, col: '#fff27a', align });
  });
}

// ---------- 主迴圈 ----------
let last = performance.now();
// ---------- 效能診斷（按 O 或網址加 ?perf=1）：分辨卡頓是畫面掉格，還是手機 / 網路送來的準星資料斷斷續續 ----------
const perf = { on: !!qs('perf'), el: null, n: 0, worst: 0, last: 0, t0: 0, aim: { A: { n: 0, gap: 0, last: 0 }, B: { n: 0, gap: 0, last: 0 } } };
function perfAim(side) { const a = perf.aim[side]; if (!a) return; const t = performance.now(); if (a.last) a.gap = Math.max(a.gap, t - a.last); a.last = t; a.n++; }
function perfFrame(now) {
  if (!perf.on) { if (perf.el) perf.el.style.display = 'none'; return; }
  if (!perf.el) { perf.el = document.createElement('pre'); perf.el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99;margin:0;padding:8px 12px;background:rgba(0,0,0,.78);color:#9dffb0;font:14px/1.5 monospace;border-radius:8px;pointer-events:none'; document.body.appendChild(perf.el); }
  perf.el.style.display = '';
  if (perf.last) perf.worst = Math.max(perf.worst, now - perf.last);
  perf.last = now; perf.n++;
  if (now - perf.t0 < 1000) return;
  const sec = (now - perf.t0) / 1000, row = (sd) => { const a = perf.aim[sd]; const r = `${sd} 準星 ${(a.n / sec).toFixed(0)} 筆/秒　最長間隔 ${a.gap.toFixed(0)} ms`; a.n = 0; a.gap = 0; return r; };
  perf.el.textContent = `畫面 ${(perf.n / sec).toFixed(0)} fps　最慢一格 ${perf.worst.toFixed(0)} ms\n${row('A')}\n${row('B')}\n（正常：60 fps、準星約 30 筆/秒、間隔 < 60 ms）`;
  perf.n = 0; perf.worst = 0; perf.t0 = now;
}
function frame(now) {
  perfFrame(now);
  for (const s of SIDES) album.aim(s, aims[s].x, aims[s].y, !!state?.players[s].connected);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (isRail() && rv) { frameRail(now, dt); requestAnimationFrame(frame); return; }
  if (isTrain()) { frameTrain(now, dt); requestAnimationFrame(frame); return; }
  updateKeyMove(dt);
  if (shake > 0) { shake = Math.max(0, shake - dt * 3); ctx.translate((Math.random() - 0.5) * 28 * shake, (Math.random() - 0.5) * 28 * shake); }
  ctx.drawImage(bg, 0, 0);
  if (state) {
    // 敵人：遠的先畫；位置對最新狀態做一點平滑
    const seen = new Set();
    const list = state.enemies.map((e) => {
      seen.add(e.id);
      let p = shown.get(e.id);
      if (!p) { p = { x: e.x, y: e.y, h: e.h, born: now }; shown.set(e.id, p); }
      const k = Math.min(1, dt * 18);
      p.x += (e.x - p.x) * k; p.y += (e.y - p.y) * k; p.h += (e.h - p.h) * k;
      return [e, p];
    }).sort((u, v) => (u[0].type === 'drone' ? -1 : u[1].y) - (v[0].type === 'drone' ? -1 : v[1].y));
    for (const id of shown.keys()) if (!seen.has(id)) shown.delete(id);
    for (const [e, p] of list) {
      ctx.globalAlpha = Math.min(1, (now - p.born) / 400);
      if (e.type === 'drone') drawDrone(e, p); else drawWalker(e, p);
    }
    ctx.globalAlpha = 1;
  }
  drawFx(dt);
  if (state) {
    if (state.phase === 'lobby') {
      text('🔫 手機神槍手', W / 2, 110, { size: 84, weight: 900 });
      const n = SIDES.filter((s) => state.players[s].connected).length;
      text(n ? '把準星移到靶子上，點手機螢幕開槍就開始' : '等待槍手加入…（掃左邊的 QR code）', W / 2, 190, { size: 30, col: '#d9ff4a' });
      if (n) for (const b of state.buttons) drawButton(b);
      if (rv?.missing.length) text(`末班車 3D 缺 ${rv.missing.length} 個模型，用方塊代替（路徑見 console）`, W / 2, H - 106, { size: 18, col: '#ff9f2e' });
      else if (rvTried && !rv) text('這台裝置跑不動 3D，末班車使用 2D 版', W / 2, H - 106, { size: 18, col: '#ff9f2e' });
      if (tv.missing.length) text(`末班車缺 ${tv.missing.length} 個素材，改用原版繪製（路徑見 console）`, W / 2, H - 80, { size: 18, col: '#ff9f2e' });
    } else {
      if (state.phase !== 'over') drawHud();
      else {
        ctx.fillStyle = 'rgba(5,7,15,.72)'; ctx.fillRect(0, 0, W, H);
        text('防線被突破了', W / 2, 170, { size: 84, weight: 900, col: '#ff6b7a' });
        text(`總分 ${state.score}　·　撐到第 ${state.wave} 波　·　最高 ${state.best}`, W / 2, 250, { size: 38 });
        let y = 320;
        for (const s of SIDES) {
          const p = state.players[s]; if (!p.connected && !p.shots) continue;
          const acc = p.shots ? Math.round(p.hits / p.shots * 100) : 0;
          text(`${p.name || (s === 'A' ? '藍槍手' : '橘槍手')}　${p.score} 分　擊倒 ${p.kills}　命中率 ${acc}%`, W / 2, y, { size: 32, col: COLOR[s] }); y += 48;
        }
        for (const b of state.buttons) drawButton(b);
      }
    }
    if (banner) {
      banner.t += dt; const u = banner.t / banner.life;
      if (u >= 1) banner = null;
      else { ctx.globalAlpha = Math.min(1, u * 6, (1 - u) * 4); text(banner.text, W / 2, 330, { size: 110, weight: 900, col: '#d9ff4a' }); ctx.globalAlpha = 1; }
    }
    for (const s of SIDES) if (state.players[s].connected) drawCrosshair(s, state.players[s], dt);
  } else {
    text('連線中…', W / 2, H / 2, { size: 40 });
  }
  if (hurtFlash > 0) {
    hurtFlash = Math.max(0, hurtFlash - dt * 1.8);
    const g = ctx.createRadialGradient(W / 2, H / 2, 260, W / 2, H / 2, 950);
    g.addColorStop(0, 'rgba(255,0,30,0)'); g.addColorStop(1, `rgba(255,0,30,${0.75 * hurtFlash})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  if (!sfx.ready()) { ctx.setTransform(1, 0, 0, 1, 0, 0); text('🔇 點一下畫面開啟音效', W / 2, H - 46, { size: 22, col: 'rgba(255,255,255,.7)' }); }
  requestAnimationFrame(frame);
}
// 敵人位置對最新狀態做一點平滑；回傳 [[enemy, pos], …]
function smoothEnemies(now, dt) {
  const seen = new Set();
  const list = state.enemies.map((e) => {
    seen.add(e.id);
    let p = shown.get(e.id);
    if (!p) { p = { x: e.x, y: e.y, h: e.h, born: now }; shown.set(e.id, p); }
    const k = Math.min(1, dt * 18);
    p.x += (e.x - p.x) * k; p.y += (e.y - p.y) * k; p.h += (e.h - p.h) * k;
    return [e, p];
  });
  for (const id of shown.keys()) if (!seen.has(id)) shown.delete(id);
  return list;
}
function frameTrain(now, dt) {
  // 關卡時間：以伺服器的時間為準，兩次狀態之間用本機時鐘往前推
  const running = state.phase === 'playing' && !state.paused && state.mode === 'train';
  const lt = state.lt + (running ? Math.min(0.25, (now - stateAt) / 1000) : 0);
  tv.draw(state, lt, dt, smoothEnemies(now, dt), aims, now);
  drawFx(dt);
  if (state.phase === 'over') {
    tv.drawResult(state, drawButton);
    for (const s of SIDES) if (state.players[s].connected) drawCrosshair(s, state.players[s], dt);
  }
  if (tv.calm) text('減少動態：開（V 切換）', W - 20, H - 14, { size: 16, col: 'rgba(255,255,255,.5)', align: 'right' });
  if (!sfx.ready()) text('🔇 點一下畫面開啟音效', W / 2, H - 46, { size: 22, col: 'rgba(255,255,255,.7)' });
}
// ---------- 末班車 3D：一格畫面 ----------
let showDev = !!qs('dev');
const keyHeld = { l: false, r: false };
let kbPos = 0, kbSeq = 0;
// 桌面驗證：按住 A/D 或方向鍵移動滑鼠槍手，放開就停在原地
function updateKeyMove(dt) {
  if (!mouseSide || !state) return;
  const dir = (keyHeld.r ? 1 : 0) - (keyHeld.l ? 1 : 0);
  if (!dir) return;
  kbPos = Math.max(-1, Math.min(1, kbPos + dir * dt * 1.8));
  ws.send({ type: 'slide', side: mouseSide, p: +kbPos.toFixed(3), seq: ++kbSeq, t: Date.now() });
}
function frameRail(now, dt) {
  updateKeyMove(dt);
  const running = state.phase === 'playing' && !state.paused;
  const lt = state.lt + (running ? Math.min(0.25, (now - stateAt) / 1000) : 0);
  const beat = lt / BEAT;
  // 槍手位置：最新一筆 + 速度 × 最多 50 ms，再輕輕平滑
  const wx = {};
  for (const s of SIDES) {
    const n = net[s], sp = state.players[s], age = (now - n.at) / 1000;
    const target = Math.max(-1, Math.min(1, n.p + (age < 0.12 ? n.v * Math.min(age, 0.05) : 0)));
    n.shown += (target - n.shown) * Math.min(1, dt * 40);
    wx[s] = (sp.base ?? 0) + n.shown * (sp.range ?? 1.55);
    if (n.latNew) { // 這一格就會畫出來：手機回報的（偵測 + 上行）加上這裡收到後等了多久，再加半格
      n.latNew = false;
      const total = Math.round(n.lat + (now - n.latAt) + 8);
      latLog.push(total); if (latLog.length > 50) latLog.shift();
      console.info(`[gun/rail] ${s} 起步延遲約 ${total} ms（手機回報 ${n.lat} ms）`);
    }
  }
  ctx.clearRect(0, 0, W, H);
  const ready = rv.frame(state, lt, dt, { wx, aims });
  // 敵人在畫面上的位置由共用的路線函式即時算（不等 30 Hz 的狀態）
  const list = state.enemies.map((e) => {
    const st = enemyAt(e, beat), foot = worldToScreen(st.pos), w = weakWorld(e.type, st.pos), ws2 = worldToScreen(w);
    e.wx = ws2.x; e.wy = ws2.y; e.wrx = e.wry = RAIL_TYPES[e.type].wr * ws2.ppm; e.gone = st.leaving;
    return [e, { x: foot.x, y: foot.y, h: e.h, born: 0, top: worldToScreen([st.pos[0], st.pos[1] + (e.type === 'tank' ? 2.75 : e.type === 'drone' ? 0.6 : 2.3), st.pos[2]]) }];
  });
  if (!ready) { ctx.fillStyle = '#05070f'; ctx.fillRect(0, 0, W, H); text('載入 3D 模型…', W / 2, H / 2, { size: 40 }); }
  for (const [e, p] of list) {
    if (e.maxHp > 1) { // 多血的畫血條
      const bw = 90, bx = p.top.x - bw / 2, by = p.top.y - 8;
      ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(bx - 2, by - 2, bw + 4, 12);
      for (let i = 0; i < e.maxHp; i++) { ctx.fillStyle = i < e.hp ? '#ff5364' : 'rgba(255,255,255,.18)'; ctx.fillRect(bx + i * bw / e.maxHp + 1, by, bw / e.maxHp - 2, 8); }
    }
    if (e.target && !e.fired && !e.gone && state.phase === 'playing') { // 正在瞄準某位槍手：敵人頭上亮警告，顏色是被鎖定的人
      ctx.globalAlpha = 0.6 + 0.4 * Math.sin(now / 70);
      text(e.target === 'skiff' ? '◆' : '!', p.top.x, p.top.y - 22, { size: 64, weight: 900, col: COLOR[e.target] || '#ff7ad9' });
      ctx.globalAlpha = 1;
    }
    if (tv.showZones) { ctx.strokeStyle = '#fff27a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(e.wx, e.wy, e.wrx, 0, 7); ctx.stroke(); }
  }
  // 被鎖定的槍手頭上標名字，雙人時才知道子彈找誰
  if (state.phase === 'playing') for (const s of SIDES) {
    if (!state.players[s].connected) continue;
    const U = state.surge, B = U?.boss;
    const locked = state.enemies.some((e) => e.target === s && !e.fired) || (state.shots || []).some((x) => x.target === s && !x.done)
      || (U?.lamps || []).some((l) => lt < l.at && l.targets.some((t) => t.side === s))
      || (B && B.model && (B.locks.some((l) => l.side === s) || B.marks.some((m) => m.crush)))
      || (B && !B.model && (B.cannon.L.target === s || B.cannon.R.target === s || (B.slam && B.slam.target === s && !B.slam.landed) || (B.volley && B.volley.locks.some((l) => l.side === s))));
    if (locked) { const h = worldToScreen([wx[s], CENTER_Y + 1.25, 0]); text('被鎖定 · 移開！', h.x, h.y, { size: 26, weight: 900, col: '#ff5364' }); }
  }
  drawSurge(lt, wx, now);
  const LV = LVL(), names = LV.sceneName;
  const sceneName = state.surge?.deadAt != null ? names.arrival : state.surge?.boss ? `首領 · ${LV.bossName}` : names[LV.areaAt(lt, state.surge?.picks) || LV.sceneAt(lt)];
  tv.draw(state, lt, dt, list, aims, now, { overlay: true, hints: state.surge?.deadAt != null || hazardNow ? [] : LV.hints,   // 障礙預告時暫時收起其他教學字幕
    sceneName: state.surge?.retry ? `${sceneName} · 再戰（練習）` : sceneName,
    marks: [...(LV.id === 1 ? [[62, 70, 'rgba(0,0,0,.75)']] : []), [LV.routeSec, LV.deadline, 'rgba(255,83,100,.55)']] });
  drawFx(dt);
  if (state.phase === 'over') {
    tv.drawResult(state, drawButton);
    drawFresh();
    for (const s of SIDES) if (state.players[s].connected) drawCrosshair(s, state.players[s], dt);
  }
  if (showDev) drawDev(wx);
  if (tv.calm) text('減少動態：開（V 切換）', W - 20, H - 14, { size: 16, col: 'rgba(255,255,255,.5)', align: 'right' });
  if (!sfx.ready()) text('🔇 點一下畫面開啟音效', W / 2, H - 46, { size: 22, col: 'rgba(255,255,255,.7)' });
}
// 平移偵錯（G）：伺服器位置、畫面上的位置、實測起步延遲
function drawDev(wx) {
  ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(20, H - 190, 520, 130);
  let y = H - 162;
  for (const s of SIDES) {
    const sp = state.players[s]; if (!sp.connected) continue;
    const n = net[s], x0 = 40, wBar = 300, mid = x0 + wBar / 2;
    ctx.fillStyle = 'rgba(255,255,255,.2)'; ctx.fillRect(x0, y, wBar, 4);
    ctx.fillStyle = '#fa0'; ctx.fillRect(mid + (sp.pos ?? 0) * wBar / 2 - 2, y - 9, 4, 22);   // 橘：伺服器
    ctx.fillStyle = COLOR[s]; ctx.fillRect(mid + n.shown * wBar / 2 - 5, y - 5, 10, 14);      // 藍 / 橘：畫面上
    text(`${s} 伺服器 ${(sp.pos ?? 0).toFixed(2)}  畫面 ${n.shown.toFixed(2)}  x=${wx[s].toFixed(2)} m`, x0 + wBar + 12, y + 8, { size: 15, align: 'left', stroke: false });
    y += 36;
  }
  const avg = latLog.length ? Math.round(latLog.reduce((a, b) => a + b, 0) / latLog.length) : null;
  text(latLog.length ? `起步延遲：最近 ${latLog[latLog.length - 1]} ms，平均 ${avg} ms，最大 ${Math.max(...latLog)} ms（${latLog.length} 次）` : '起步延遲：還沒有手機平移資料（鍵盤移動不計）', 40, H - 74, { size: 15, align: 'left', stroke: false });
}
function drawFx(dt) {
  // 新車票的小圖示（不擋戰鬥）：頭像 + 一行字，停 3 秒
  for (let i = ticketPops.length - 1; i >= 0; i--) { const p = ticketPops[i]; p.t += dt; if (p.t > 3.2) ticketPops.splice(i, 1); }
  ticketPops.slice(0, 4).forEach((p, i) => {
    const a = Math.min(1, p.t * 5, (3.2 - p.t) * 3), x = 300 + i * 78, y = 96, im = pic(`${ALBR}portrait/${p.id}.svg`);
    ctx.save(); ctx.globalAlpha = Math.max(0, a);
    ctx.fillStyle = 'rgba(10,14,32,.85)'; ctx.fillRect(x - 3, y - 3, 70, 70); ctx.strokeStyle = '#ffcf4a'; ctx.lineWidth = 3; ctx.strokeRect(x - 3, y - 3, 70, 70);
    if (im) ctx.drawImage(im, x, y, 64, 64);
    if (i === 0) text('新車票', x + 32, y + 92, { size: 20, weight: 900, col: '#ffcf4a' });
    ctx.restore();
  });
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i]; f.t += dt;
    const u = f.t / f.life;
    if (u >= 1) { fx.splice(i, 1); continue; }
    ctx.save();
    if (f.k === 'spark') {
      f.vy += 900 * dt; f.x += f.vx * dt; f.y += f.vy * dt;
      ctx.globalAlpha = 1 - u; ctx.fillStyle = f.col; ctx.fillRect(f.x - f.r / 2, f.y - f.r / 2, f.r, f.r);
    } else if (f.k === 'flash') {
      ctx.globalAlpha = 1 - u; ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, 90);
      g.addColorStop(0, '#fff'); g.addColorStop(0.3, f.col); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(f.x - 90, f.y - 90, 180, 180);
    } else if (f.k === 'hole') {
      ctx.globalAlpha = (1 - u) * 0.8; ctx.fillStyle = '#05070f'; ctx.beginPath(); ctx.arc(f.x, f.y, 6, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 2; ctx.stroke();
    } else if (f.k === 'ring') {
      ctx.globalAlpha = 1 - u; ctx.strokeStyle = f.col; ctx.lineWidth = 8 * (1 - u);
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.4 + u * 1.2), 0, 7); ctx.stroke();
    } else if (f.k === 'text') {
      ctx.globalAlpha = Math.min(1, (1 - u) * 2.5);
      text(f.text, f.x, f.y - u * 70, { size: f.size, col: f.col, weight: 900 });
    }
    ctx.restore();
  }
}
requestAnimationFrame(frame);
if (qs('dev')) window.__gun = { get state() { return state; }, net, latLog, aims, album }; // 開發用：從 console 看目前狀態

// ---------- 視窗縮放 ----------
let scale = 1, offX = 0, offY = 0;
function fit() {
  scale = Math.min(innerWidth / W, innerHeight / H);
  offX = (innerWidth - W * scale) / 2; offY = (innerHeight - H * scale) / 2;
  stage.style.left = `${offX}px`; stage.style.top = `${offY}px`;
  stage.style.transform = `scale(${scale})`;
  rv?.resize?.(Math.max(1, Math.min(2, scale * (devicePixelRatio || 1))));
}
addEventListener('resize', fit); fit();

// ---------- 鍵盤 / 滑鼠試玩 ----------
// 只給開發機測試（伺服器 GUN_MOUSE=1 才會開）：按 M 讓滑鼠當一把槍，左鍵射擊、右鍵或 R 換彈。正式環境一律用手機。
// 多個螢幕進同一間時各自按 M 拿一個位置；伺服器回 kbRes 確認（被別人先拿走就退回）
let mouseSide = null, mouseOk = false;
function dropMouse() { mouseSide = null; mouseOk = false; stage.classList.remove('mouse'); syncParty(); }
function toggleMouse() {
  if (!joinedMsg?.mouse) return;                                                // 正式環境只能用手機當槍；滑鼠 / 鍵盤是開發機的測試後門
  if (mouseSide) { ws.send({ type: 'kb', side: mouseSide, on: false }); mouseSide = null; mouseOk = false; }
  else {
    const free = SIDES.find((s) => !state?.players[s].connected);
    if (!free) { flashParty('兩個位置都有人了'); return; }
    mouseSide = free; mouseOk = false; ws.send({ type: 'kb', side: free, on: true });
  }
  stage.classList.toggle('mouse', !!mouseSide);
  syncParty();
}
const toAim = (e) => ({ x: ((e.clientX - offX) / scale / W) * 2 - 1, y: ((e.clientY - offY) / scale / H) * 2 - 1 });
let lastMouseSend = 0;
addEventListener('pointermove', (e) => {
  if (!mouseSide) return;
  const a = toAim(e), cl = (v) => Math.max(-1, Math.min(1, v));
  setAim(mouseSide, cl(a.x), cl(a.y));                                          // 準星先在本機動，不等伺服器回傳（遠端連線時才不會頓）
  const now = performance.now(); if (now - lastMouseSend < 16) return; lastMouseSend = now;
  ws.send({ type: 'aim', side: mouseSide, ...a });
});
addEventListener('pointerdown', (e) => {
  sfx.unlock();
  if (!mouseSide || e.target.closest('button') || e.target.closest('#album') || e.target.closest('.ui')) return;   // 我的車票開著：滑鼠直接點頁面，不另外送一槍
  if (e.button === 2) ws.send({ type: 'reload', side: mouseSide, stage: 'done' });
  else ws.send({ type: 'fire', side: mouseSide, ...toAim(e) });
});
addEventListener('contextmenu', (e) => { if (mouseSide) e.preventDefault(); });

// ---------- 開房 / 加入 / 邀請 ----------
// 遠端一起玩：每個人各開一個螢幕（同一個房號），再各自拿手機掃自己螢幕上的 QR code 當槍。
function inviteUrl() { const u = new URL(location.href); u.search = ''; u.searchParams.set('room', roomCode); u.searchParams.set('join', '1'); return u.href; }
function showEntry(err) {
  $('entry').style.display = 'flex'; $('entryErr').textContent = err || '';
  if (err) { const i = $('entryCode'); i.focus(); i.select(); }
}
function enter(code, existing) {
  roomCode = code; joinOnly = existing; entered = true; $('entryErr').textContent = '';
  skipOldEvents = true; ws.send({ type: 'join', role: 'display', game: 'gun', room: roomCode, existing: existing || undefined });
}
$('entryNew').onclick = () => { sfx.unlock(); enter('', false); };
const joinTyped = () => { sfx.unlock(); const c = $('entryCode').value.trim().toUpperCase(); if (c.length !== 4) { $('entryErr').textContent = '房號是 4 個字'; return; } enter(c, true); };
$('entryJoin').onclick = joinTyped;
$('entryCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') joinTyped(); });
$('entryCode').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4); });
if (!entered) showEntry();
let partyNote = '', partyNoteT = 0;
function flashParty(t) { partyNote = t; clearTimeout(partyNoteT); partyNoteT = setTimeout(() => { partyNote = ''; syncParty(); }, 2500); syncParty(); }
function syncParty() {
  if (!state) return;
  const seat = (s) => { const p = state.players[s]; return `${s === 'A' ? '藍' : '橘'}：${!p.connected ? '空位' : s === mouseSide ? '你（滑鼠）' : p.kb ? '滑鼠' : '手機'}`; };
  $('partySeats').textContent = partyNote || `${seat('A')}　${seat('B')}`;
  $('partyMouse').textContent = mouseSide ? '放下滑鼠槍（M）' : '用滑鼠當槍（M）';
  $('partyMouse').classList.toggle('on', !!mouseSide);
}
$('partyMouse').onclick = () => { sfx.unlock(); toggleMouse(); };
$('partyInvite').onclick = () => { $('invite').style.display = 'flex'; $('inviteQr').src = $('qrBig').src; $('inviteCopy').textContent = '複製連結'; };
$('inviteClose').onclick = () => { $('invite').style.display = 'none'; };
$('inviteCopy').onclick = async () => {
  const url = inviteUrl(); let ok = false;
  try { await navigator.clipboard.writeText(url); ok = true; } catch { try { const r = document.createRange(); r.selectNodeContents($('inviteUrl')); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); ok = document.execCommand('copy'); } catch { /* 選起來讓玩家自己複製 */ } }
  $('inviteCopy').textContent = ok ? '已複製 ✓' : '已選取，請按 Ctrl+C';
};
addEventListener('keydown', (e) => {
  if (e.target.closest?.('input')) return;                                      // 正在打房號
  sfx.unlock();
  const k = e.key.toLowerCase();
  if (k === 'f') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); }
  else if ((k === 'enter' || k === 'escape') && state?.story) { if (mouseSide) ws.send({ type: 'skip', side: mouseSide }); }   // 滑鼠試玩：Enter 略過劇情
  else if ((k === '1' || k === '2') && state?.surge?.draft && mouseSide) ws.send({ type: 'draft', side: mouseSide, pick: k === '1' ? 0 : 1 });   // 滑鼠試玩：雙人時用 1 / 2 選改裝
  else if (k === 'x' && state?.surge?.draft?.reroll && mouseSide) ws.send({ type: 'draft', side: mouseSide, reroll: true });   // 滑鼠試玩：重抽改裝
  else if (k === 'b' && state && state.phase === 'lobby' && !state.story) ws.send({ type: 'album', op: album.open ? 'close' : 'open', by: mouseSide || undefined });   // 整備車庫：只在首頁
  else if (k === 'escape' && album.open) ws.send({ type: 'album', op: 'close' });
  else if (k === 'm') toggleMouse();
  else if (k === 'r' && mouseSide) ws.send({ type: 'reload', side: mouseSide, stage: 'done' });
  else if (k === '0') ws.send({ type: 'reset' });
  else if ((k === ' ' || k === 's' || k === 'arrowdown') && mouseSide && state?.mode === 'rail' && state.phase === 'playing') { // 空白鍵跳、S / ↓ 蹲（只在 3D 遊戲中攔截；長按的重複事件忽略）
    e.preventDefault(); if (!e.repeat) ws.send({ type: 'act', side: mouseSide, k: k === ' ' ? 'jump' : 'duck' });
  }
  else if (k === 'a' || k === 'arrowleft') keyHeld.l = true;
  else if (k === 'd' || k === 'arrowright') keyHeld.r = true;
  else if (k === 'g') showDev = !showDev;
  else if (k === 'o') perf.on = !perf.on;
  else if (k === 'v') { tv.calm = !tv.calm; if (rv) rv.calm = tv.calm; try { localStorage.setItem('gunCalm', tv.calm ? '1' : '0'); } catch { /* ignore */ } }
  else if (k === 'h') tv.showZones = !tv.showZones;
  else if (k === 't') ws.send({ type: 'start', mode: 'range' });
  else if (k === 'p' && state?.phase === 'lobby') ws.send({ type: 'practice', on: !state.practice });
});
addEventListener('keyup', (e) => { const k = e.key.toLowerCase(); if (k === 'a' || k === 'arrowleft') keyHeld.l = false; else if (k === 'd' || k === 'arrowright') keyHeld.r = false; });
addEventListener('blur', () => { keyHeld.l = keyHeld.r = false; });
if (qs('mouse')) { const t = setInterval(() => { if (state && !mouseSide) { toggleMouse(); clearInterval(t); } }, 100); }
