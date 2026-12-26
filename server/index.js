// 伺服器：靜態網頁 + WebSocket 房間 + 遊戲主迴圈
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { Game } from './game.js';
import { IslandGame } from './island.js';
import { GunGame } from './gun.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const CERT_DIR = path.join(__dirname, '..', 'certs');
const THREE_DIR = path.join(__dirname, '..', 'node_modules', 'three');
const PORT = Number(process.env.PORT || 8443);
// 手機神槍手只能用手機當槍。GUN_MOUSE=1 是開發機測試用的後門：允許顯示端用滑鼠 / 鍵盤占一個位置
const GUN_MOUSE = process.env.GUN_MOUSE === '1';
const HOST = process.env.HOST || undefined;                                    // 例如 127.0.0.1：只給本機的反向代理連
// 掛在子路徑底下（例如 BASE_PATH=/game → https://example.com/game/）。反向代理有沒有先把前綴去掉都可以。
// 前端的程式與頁面都用「/gun/…、/assets/…」這種從根開始的網址，所以送出去之前把它們改成帶前綴的。
const BASE = (process.env.BASE_PATH || '').replace(/\/+$/, '').replace(/^(?!\/)(?=.)/, '/');
const REBASE = /(["'`(])\/(gun|assets|vendor|island|common\.js|style\.css|qr|info|display|controller|c)(?=[/?"'`)])/g;
const rebase = (text) => text.replace(REBASE, `$1${BASE}/$2`).replace(/\$\{port\}\/(?=[a-z])/g, `\${port}${BASE}/`).replace(/href="\/"/g, `href="${BASE}/"`);

const MEDIA = new Set(['.mp4', '.wav']);
const MIME = {
  '.mp4': 'video/mp4',
  '.wav': 'audio/wav',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
  '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream',
};

// ---------- HTTP ----------
async function handleHttp(req, res) {
  const url = new URL(req.url, 'http://localhost');
  let pathname = decodeURIComponent(url.pathname);

  if (BASE) {
    if (pathname === BASE) { res.writeHead(302, { Location: `${BASE}/${url.search}` }); return res.end(); }
    if (pathname.startsWith(`${BASE}/`)) pathname = pathname.slice(BASE.length);
  }
  if (pathname === '/qr') {
    const text = url.searchParams.get('text') || '';
    const svg = await QRCode.toString(text, { type: 'svg', margin: 1, width: 400 });
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
    return res.end(svg);
  }
  if (pathname === '/info') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ hosts: lanAddresses(), port: PORT, secure: isSecure }));
  }

  if (pathname === '/') pathname = '/index.html';
  if (pathname === '/display') pathname = '/display.html';
  if (pathname === '/controller' || pathname === '/c') pathname = '/controller.html';
  // 《島口大開》
  if (pathname === '/island' || pathname === '/island/') pathname = '/island/display.html';
  if (pathname === '/island/controller' || pathname === '/island/c') pathname = '/island/controller.html';

  // 《手機神槍手》
  if (pathname === '/gun' || pathname === '/gun/') pathname = '/gun/display.html';
  if (pathname === '/gun/controller' || pathname === '/gun/c') pathname = '/gun/controller.html';

  // Three.js 由 node_modules 直接提供（/vendor/three/… → node_modules/three/…）
  let baseDir = PUBLIC_DIR;
  if (pathname.startsWith('/vendor/three/')) { baseDir = THREE_DIR; pathname = pathname.slice('/vendor/three'.length); }
  const filePath = path.normalize(path.join(baseDir, pathname));
  if (!filePath.startsWith(baseDir)) { res.writeHead(403); return res.end(); }
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    const ext = path.extname(filePath).toLowerCase();
    if (BASE && baseDir === PUBLIC_DIR && (ext === '.html' || ext === '.js' || ext === '.css') && !pathname.startsWith('/assets/')) data = Buffer.from(rebase(data.toString('utf8')));
    const head = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': baseDir === THREE_DIR ? 'public, max-age=86400' : 'no-cache' };
    // 影片 / 音效：支援分段請求（iOS Safari 沒有 206 就不播，重連後也才能直接跳到目前秒數）
    const m = MEDIA.has(ext) && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (MEDIA.has(ext)) head['Accept-Ranges'] = 'bytes';
    if (m && (m[1] || m[2])) {
      const size = data.length, from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])), to = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
      if (from >= size || from > to) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
      res.writeHead(206, { ...head, 'Content-Range': `bytes ${from}-${to}/${size}`, 'Content-Length': to - from + 1 });
      return res.end(data.subarray(from, to + 1));
    }
    res.writeHead(200, { ...head, 'Content-Length': data.length });
    res.end(data);
  });
}

let isSecure = false;
let server;
const keyPath = path.join(CERT_DIR, 'key.pem');
const certPath = path.join(CERT_DIR, 'cert.pem');
try { fs.mkdirSync(CERT_DIR, { recursive: true }); } catch { /* ignore */ }
if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
  server = https.createServer({ key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) }, handleHttp);
  isSecure = true;
} else {
  server = http.createServer(handleHttp);
}

// ---------- 房間 ----------
const rooms = new Map(); // code -> Room

class Room {
  constructor(code, kind = 'tennis') {
    this.code = code;
    this.kind = kind; // tennis | island | gun
    this.game = kind === 'island' ? new IslandGame() : kind === 'gun' ? new GunGame({ parts: Number(process.env.GUN_TEST_PARTS) || 0 }) :   // GUN_TEST_PARTS：只給本機測試整備車庫用的起始零件
       new Game();
    this.displays = new Set();
    this.controllers = { A: null, B: null };
    this.lastActivity = Date.now();
    this.writer = null;   // 乘客簿：負責落盤的那一個顯示端（其他螢幕只讀）
    if (this.game.album) this.game.album.onChange = (why) => this.sendAlbum(why);
  }
  sendAlbum(why, only) {
    const A = this.game.album; if (!A) return;
    for (const ws of only ? [only] : [...this.displays, this.controllers.A, this.controllers.B]) if (ws) safeSend(ws, JSON.stringify({ type: 'album', save: A.save, why, writer: ws === this.writer, loaded: A.loaded }));
  }
  // tick = 主迴圈的定時廣播。手槍遊戲的手機只需要自己的彈量、階段、劇情與改裝選擇：
  // 給手機精簡版、每秒 10 次（事件觸發的廣播照樣立刻送），不再每秒 30 次灌整份場景（原本每支手機約 100 KB/s，Wi-Fi 一弱就塞車、斷線、瞄準卡頓）
  broadcast(msg, { displaysOnly = false, tick = false } = {}) {
    const data = JSON.stringify(msg);
    for (const ws of this.displays) safeSend(ws, data);
    if (displaysOnly) return;
    let forPhone = data;
    if (msg.type === 'state' && msg.state?.game === 'gun') {
      if (tick && (this.phoneTick = ((this.phoneTick || 0) + 1) % 3) !== 0) return;
      forPhone = JSON.stringify({ type: 'state', state: slimGunState(msg.state) });
    }
    for (const side of ['A', 'B']) { const ws = this.controllers[side]; if (ws && !(tick && ws.bufferedAmount > 65536)) safeSend(ws, forPhone); }   // 手機那頭塞住了就跳過這一拍，不越積越多
  }
  isEmpty() {
    return this.displays.size === 0 && !this.controllers.A && !this.controllers.B;
  }
}

const KINDS = { tennis: '球拍對戰', island: '《島口大開》', gun: '《手機神槍手》' };

function newRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    let code = '';
    for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
    if (!rooms.has(code)) return code;
  }
}

function getOrCreateRoom(code, kind) {
  if (code && rooms.has(code)) return rooms.get(code);
  const c = code && /^[A-Z0-9]{4}$/.test(code) ? code : newRoomCode();
  const room = new Room(c, kind);
  rooms.set(c, room);
  return room;
}

function slimGunState(s) {
  const pl = (p) => ({ connected: p.connected, name: p.name, mag: p.mag, quick: p.quick, parts: p.parts, ammo: p.ammo, weapon: p.weapon, special: p.special, score: p.score, combo: p.combo, onBeat: p.onBeat, kb: p.kb });
  return { game: s.game, phase: s.phase, mode: s.mode, mag: s.mag, wave: s.wave, score: s.score, result: s.result, level: s.level, story: s.story, album: s.album, expressOpen: s.expressOpen, players: { A: pl(s.players.A), B: pl(s.players.B) }, surge: s.surge ? { draft: s.surge.draft || null } : null };
}
function safeSend(ws, data) {
  if (ws && ws.readyState === 1) { try { ws.send(data); } catch { /* ignore */ } }
}

// ---------- WebSocket ----------
const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
  ws.meta = { room: null, role: null, side: null };
  ws.isAlive = true;
  ws.lastSeen = Date.now();
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    ws.lastSeen = Date.now();
    try { handleMessage(ws, msg); } catch (e) { console.error('message error', e); }
  });

  ws.on('close', () => leave(ws));
});

function handleMessage(ws, msg) {
  const room = ws.meta.room;
  if (room && room.kind === 'island' && handleIslandMessage(ws, room, msg)) return;
  if (room && room.kind === 'gun' && handleGunMessage(ws, room, msg)) return;
  switch (msg.type) {
    case 'join': {
      // { type:'join', role:'display'|'controller', room?:'ABCD', side?:'A'|'B', name?, game?:'tennis'|'island' }
      leave(ws);
      const code = (msg.room || '').toUpperCase();
      if (msg.role === 'controller' && !rooms.has(code)) {
        return safeSend(ws, JSON.stringify({ type: 'error', code: 'no_room', text: '找不到這個房號' }));
      }
      // 顯示端「輸入房號加入」：房間要已經存在，打錯房號不會默默開一間新的
      if (msg.role === 'display' && msg.existing && !rooms.has(code)) {
        return safeSend(ws, JSON.stringify({ type: 'error', code: 'no_room', text: '找不到這個房號' }));
      }
      if (msg.role === 'display' && rooms.has(code) && KINDS[msg.game] && rooms.get(code).kind !== msg.game) {
        return safeSend(ws, JSON.stringify({ type: 'error', code: 'wrong_game', text: `這是${KINDS[rooms.get(code).kind]}的房間` }));
      }
      const r = getOrCreateRoom(code, KINDS[msg.game] ? msg.game : 'tennis');
      if (msg.role === 'controller' && msg.game && msg.game !== r.kind) {
        return safeSend(ws, JSON.stringify({ type: 'error', code: 'wrong_game', text: `這是${KINDS[r.kind]}的房間，請用${KINDS[r.kind]}的手機頁面` }));
      }
      ws.meta.room = r;
      ws.meta.role = msg.role;
      r.lastActivity = Date.now();
      if (msg.role === 'display') {
        r.displays.add(ws);
        safeSend(ws, JSON.stringify({ type: 'joined', role: 'display', room: r.code, game: r.kind, hosts: lanAddresses(), port: PORT, secure: isSecure, mouse: (r.kind === 'gun' && GUN_MOUSE) || undefined }));
      } else {
        const cid = typeof msg.cid === 'string' ? msg.cid.slice(0, 40) : null;
        // 同一支手機重連：踢掉舊連線、接回原位
        for (const sd of ['A', 'B']) {
          const old = r.controllers[sd];
          if (old && old !== ws && cid && old.meta.cid === cid) {
            r.controllers[sd] = null; old.meta.room = null; old.meta.role = null; old.meta.side = null;
            try { old.terminate(); } catch { /* ignore */ }
            if (!msg.side) msg.side = sd;
          }
        }
        let side = msg.side;
        if (!side || r.controllers[side]) {
          // 沒指定或被占用：優先拿完全沒人的位置，其次是電腦 / 鍵盤占著的位置（真人接手）
          const free = ['A', 'B'].filter((sd) => !r.controllers[sd]);
          side = free.find((sd) => !r.game.players[sd].connected) || free[0] || null;
        }
        if (!side) return safeSend(ws, JSON.stringify({ type: 'error', code: 'full', text: '房間已滿' }));
        ws.meta.cid = cid;
        r.controllers[side] = ws;
        if (r.kbOwner) r.kbOwner[side] = null;                                   // 手機接手：原本用滑鼠占這個位置的螢幕會從狀態裡看到
        ws.meta.side = side;
        const name = String(msg.name || '').slice(0, 12) || undefined;
        r.game.setConnected(side, true, name); // 真人手機接手鍵盤除錯位
        safeSend(ws, JSON.stringify({ type: 'joined', role: 'controller', room: r.code, game: r.kind, side }));
        r.broadcast({ type: 'players', players: { A: r.game.players.A.connected, B: r.game.players.B.connected } });
      }
      safeSend(ws, JSON.stringify({ type: 'state', state: r.game.snapshot() }));
      break;
    }
    case 'swing': {
      if (!room || ws.meta.role !== 'controller') return;
      room.lastActivity = Date.now();
      const hit = room.game.swing(ws.meta.side, msg);
      safeSend(ws, JSON.stringify({ type: 'swing_ack', hit, quality: hit ? room.game.lastEvent?.text : null }));
      break;
    }
    case 'bot': {
      // { type:'bot', side:'A'|'B', on:true|false }  讓空位由電腦代打
      if (!room) return;
      const side = msg.side === 'A' || msg.side === 'B' ? msg.side : null;
      if (!side || room.controllers[side]) return; // 有真人就不給電腦
      room.game.setBot(side, msg.on !== false);
      room.broadcast({ type: 'players', players: { A: room.game.players.A.connected, B: room.game.players.B.connected } });
      break;
    }
    case 'move': {
      // { type:'move', x:-1..1, y:-1..1 }  手機姿態移動
      if (!room || ws.meta.role !== 'controller') return;
      room.game.setMove(ws.meta.side, Number(msg.x), Number(msg.y));
      break;
    }
    case 'offset': {
      // { type:'offset', x, y }  手機平移位移（公尺，玩家座標）
      if (!room || ws.meta.role !== 'controller') return;
      room.game.setOffset(ws.meta.side, Number(msg.x), Number(msg.y));
      break;
    }
    case 'pose': {
      // { type:'pose', r, f, u }  拍頭方向單位向量（玩家座標）
      if (!room || ws.meta.role !== 'controller') return;
      room.game.setPose(ws.meta.side, Number(msg.r), Number(msg.f), Number(msg.u));
      break;
    }
    case 'leave': {
      // 手機切到背景 / 關閉頁面：立刻視為離線，但保留 socket，回前景再 join
      leave(ws);
      break;
    }
    case 'reset': {
      if (!room) return;
      room.game.resetMatch();
      break;
    }
    case 'ping': {
      safeSend(ws, JSON.stringify({ type: 'pong', t: msg.t, serverTime: Date.now() }));
      break;
    }
  }
}

// 《島口大開》專用訊息；回傳 true 表示已處理
function handleIslandMessage(ws, room, msg) {
  const game = room.game;
  const isCtrl = ws.meta.role === 'controller';
  const isDisplay = ws.meta.role === 'display';
  switch (msg.type) {
    case 'move':   // 手機雙軸傾斜 { x:-1..1, y:-1..1 }
      if (isCtrl) game.setMove(ws.meta.side, msg.x, msg.y);
      return true;
    case 'act':    // { kind:'jump'|'hit' }
      if (isCtrl && (msg.kind === 'jump' || msg.kind === 'hit')) { room.lastActivity = Date.now(); game.action(ws.meta.side, msg.kind); }
      return true;
    case 'choose': // 手機螢幕選技能 { cursor?, confirm? }
      if (isCtrl) { room.lastActivity = Date.now(); game.choosePick(ws.meta.side, msg); }
      return true;
    case 'kb': {   // 顯示端鍵盤除錯玩家 { side, on }：只能占用沒有手機的位置
      const side = msg.side === 'A' || msg.side === 'B' ? msg.side : null;
      if (!isDisplay || !side || room.controllers[side]) return true;
      game.setConnected(side, msg.on !== false, '鍵盤', true);
      room.broadcast({ type: 'players', players: { A: game.players.A.connected, B: game.players.B.connected } });
      return true;
    }
    case 'input': { // 顯示端鍵盤輸入 { side, x, y, act? }
      const side = msg.side === 'A' || msg.side === 'B' ? msg.side : null;
      if (!isDisplay || !side || room.controllers[side] || !game.players[side].kb) return true;
      if (msg.x != null || msg.y != null) game.setMove(side, msg.x ?? 0, msg.y ?? 0);
      if (msg.act === 'jump' || msg.act === 'hit') game.action(side, msg.act);
      return true;
    }
    case 'bot': {  // { side?, on } 電腦搭檔：占用沒有手機的位置；手機自己送時預設給另一邊
      let side = msg.side === 'A' || msg.side === 'B' ? msg.side : null;
      if (!side && isCtrl) side = ws.meta.side === 'A' ? 'B' : 'A';
      if (!side) side = !game.players.A.connected ? 'A' : !game.players.B.connected ? 'B' : game.players.A.bot ? 'A' : game.players.B.bot ? 'B' : null;
      if (!side || room.controllers[side]) return true;
      game.setBot(side, msg.on !== false);
      room.broadcast({ type: 'players', players: { A: game.players.A.connected, B: game.players.B.connected } });
      return true;
    }
    case 'swing': case 'offset': case 'pose':
      return true; // 球拍遊戲的訊息，島上忽略
    case 'reset':
      game.resetMatch();
      return true;
    case 'restart': // 結算畫面按 Enter：直接再來一局
      if (game.phase === 'win' || game.phase === 'lose') game.restart();
      return true;
  }
  return false;
}

// 《手機神槍手》專用訊息；回傳 true 表示已處理
function handleGunMessage(ws, room, msg) {
  const game = room.game;
  const isCtrl = ws.meta.role === 'controller';
  const isDisplay = ws.meta.role === 'display';
  // 手機用自己的位置；顯示端的滑鼠除錯玩家要指定 side，且只能操作沒有手機的位置
  let side = null;
  if (isCtrl) side = ws.meta.side;
  // 多個螢幕進同一間（遠端一起玩）：滑鼠占的位置只有占位的那個螢幕能操作
  const kbOwner = (room.kbOwner ||= { A: null, B: null });
  if (!isCtrl && isDisplay && (msg.side === 'A' || msg.side === 'B') && !room.controllers[msg.side] && (!kbOwner[msg.side] || kbOwner[msg.side] === ws)) side = msg.side;
  const sendPlayers = () => room.broadcast({ type: 'players', players: { A: game.players.A.connected, B: game.players.B.connected } });
  if (isCtrl && side) game.seen(side); // 心跳：任何訊息都算；連射中太久沒消息就停火
  switch (msg.type) {
    case 'act': { // { k: 'jump' | 'duck', seq, t, lag } 跳 / 蹲：伺服器記起始時間，障礙抵達時才結算
      if (!side || (isDisplay && !game.players[side].kb)) return true;
      if (isDisplay) game.seen(side);
      room.lastActivity = Date.now();
      if (game.act(side, msg)) room.broadcast({ type: 'state', state: game.snapshot() });
      return true;
    }
    case 'hold': { // { on } 雙管連射：按下 / 放開。射速由伺服器控制
      if (!side || (isDisplay && !game.players[side].kb)) return true;
      if (isDisplay) game.seen(side);
      game.hold(side, !!msg.on);
      return true;
    }
    case 'aim': {  // { x:-1..1, y:-1..1 } 槍口指向（0,0 = 螢幕正中間）；立刻轉給顯示端，準星不用等下一次狀態廣播
      if (!side || (isDisplay && !game.players[side].kb)) return true;
      game.setAim(side, Number(msg.x), Number(msg.y));
      const p = game.players[side];
      room.broadcast({ type: 'aim', side, x: p.x, y: p.y }, { displaysOnly: true });
      return true;
    }
    case 'fire': { // { x?, y?, lag? } 點手機螢幕射擊；lag = 這一下點按的延遲（毫秒），只用來判斷合拍
      if (!side || (isDisplay && !game.players[side].kb)) return true;
      room.lastActivity = Date.now();
      const res = game.fire(side, msg.x, msg.y, Number(msg.lag) / 1000);
      const p = game.players[side];
      if (isCtrl) safeSend(ws, JSON.stringify({ type: 'fire_ack', ...res, ammo: p.ammo, weapon: p.weapon, special: p.special }));
      room.broadcast({ type: 'state', state: game.snapshot() }); // 開槍結果馬上送，不等 30Hz
      return true;
    }
    case 'calib': { if (isCtrl && side) game.setElev(side, msg.elev); return true; }   // 手機校正仰角：算快速換彈的抬槍門檻
    case 'reload': { // { stage:'up'|'done'|'cancel' } 槍口朝上 → 再朝前
      if (!side || (isDisplay && !game.players[side].kb)) return true;
      room.lastActivity = Date.now();
      game.reload(side, msg.stage === 'up' || msg.stage === 'cancel' ? msg.stage : 'done');
      return true;
    }
    case 'kb': {   // 顯示端滑鼠除錯玩家 { side, on }
      const sd = msg.side === 'A' || msg.side === 'B' ? msg.side : null;
      if (!isDisplay || !sd) return true;
      if (!GUN_MOUSE) { safeSend(ws, JSON.stringify({ type: 'kbRes', side: sd, on: msg.on !== false, ok: false, why: 'phone' })); return true; }   // 正式環境：只收手機
      const on = msg.on !== false, mine = kbOwner[sd] === ws;
      // 位置已經有人（手機，或別的螢幕的滑鼠）：不給，回報讓那個螢幕把滑鼠模式關掉
      if (room.controllers[sd] || (on ? game.players[sd].connected && !mine : !mine && !!kbOwner[sd])) { safeSend(ws, JSON.stringify({ type: 'kbRes', side: sd, on, ok: false })); return true; }
      kbOwner[sd] = on ? ws : null;
      game.setConnected(sd, on, '滑鼠', true);
      safeSend(ws, JSON.stringify({ type: 'kbRes', side: sd, on, ok: true }));
      sendPlayers();
      return true;
    }
    case 'swing': case 'move': case 'offset': case 'pose': case 'bot': case 'act':
      return true; // 其他遊戲的訊息，這裡忽略
    case 'reset':
      game.resetMatch();
      return true;
    case 'slide': { // { p:-1..1, seq, t, reset? } 橫向站位（手機平移 / 拖曳條；顯示端鍵盤玩家要帶 side）
      if (!side || (isDisplay && !game.players[side].kb)) return true;
      if (game.slide(side, msg)) room.broadcast({ type: 'pos', side, p: game.players[side].pos, lat: Number(msg.lat) || undefined }, { displaysOnly: true });
      return true;
    }
    case 'draft': {  // 夜班快線改裝：手機選卡（或顯示端替鍵盤 / 滑鼠玩家送）
      if (!side || (isDisplay && !game.players[side].kb)) return true;
      if (msg.reroll ? game.draftReroll(side) : game.draftPick(side, Number(msg.pick))) room.broadcast({ type: 'state', state: game.snapshot() });
      return true;
    }
    case 'unlock':   // 顯示端帶著本機存的解鎖紀錄與最佳成績回來
      if (isDisplay) { game.unlocked = true; if (msg.fixed) game.opts.expressFixed = true; if (Number.isFinite(msg.seed)) game.opts.expressSeed = msg.seed >>> 0; game.bestExpress = Math.max(game.bestExpress || 0, Math.min(9999999, Number(msg.best) || 0)); }
      return true;
    case 'album': {  // 乘客簿：顯示端帶存檔進房（load）、或玩家操作（op）
      const A = game.album; if (!A) return true;
      if (msg.load !== undefined) {
        if (!isDisplay) return true;
        // 第一個帶存檔進來的顯示端負責落盤；之後進來的螢幕只讀（除非它拿的是同一份存檔而原本的已經離開）
        const mine = !room.writer || room.writer === ws || !room.displays.has(room.writer);
        if (msg.force && mine && game.phase !== 'playing') A.loaded = false;        // 匯入 / 還原備份：整份換掉（遊戲中不換）
        const r = msg.load === null ? { ok: true, fresh: true } : !mine ? { ok: true, readonly: true } : A.load(msg.load);
        if (!r.ok) { safeSend(ws, JSON.stringify({ type: 'albumBad', why: r.why })); return true; }
        if (!r.readonly && (!room.writer || !room.displays.has(room.writer))) { room.writer = ws; A.loaded = true; }
        room.sendAlbum('load', ws);
        return true;
      }
      if (isDisplay && ws !== room.writer && !['open', 'close', 'nav'].includes(msg.op)) return true;   // 第二螢幕只讀
      const from = isCtrl ? ws.meta.side : side;
      const r = game.albumOp(msg, isCtrl ? ws.meta.side : msg.by === 'A' || msg.by === 'B' ? msg.by : null);   // 主畫面代轉準星射中的按鈕時帶 by
      const out = JSON.stringify({ type: 'albumRes', op: msg.op, tx: msg.tx, from, ok: r.ok, why: r.why, res: r.res, replay: !!r.replay, rev: A.save.rev });
      for (const d of room.displays) safeSend(d, out);
      if (isCtrl) safeSend(ws, out);
      room.broadcast({ type: 'state', state: game.snapshot() });
      return true;
    }
    case 'skip': {   // 略過劇情：手機按鍵，或顯示端替鍵盤 / 滑鼠玩家送
      if (!side || (isDisplay && !game.players[side].kb)) return true;
      if (game.skipStory(side)) room.broadcast({ type: 'state', state: game.snapshot() });
      return true;
    }
    case 'story':    // 顯示端：影片載入失敗或逾時 → 回到原本的尾聲 / 直接出發
      if (isDisplay && msg.fail && game.story && game.story.id === msg.id) { game.endStory('fail'); room.broadcast({ type: 'state', state: game.snapshot() }); }
      return true;
    case 'gfx':      // 顯示端回報能不能跑 3D（不能就讓末班車靶改進 2D 版）
      if (isDisplay) game.use3d = msg.three !== false;
      return true;
    case 'practice': // 顯示端：末班車練習模式開關（大廳才能切）
      if (isDisplay && game.phase === 'lobby') game.practice = !!msg.on;
      return true;
    case 'start':  // 顯示端除錯：{ mode:'range' } 進靜止靶場核對弱點對齊
      if (isDisplay && msg.mode === 'range' && game.phase === 'lobby') game.start('range');
      return true;
  }
  return false;
}

function leave(ws) {
  const r = ws.meta.room;
  if (!r) return;
  if (ws.meta.role === 'display') {
    r.displays.delete(ws);
    // 這個螢幕用滑鼠占的位置跟著放掉，不留一個沒人操作的槍手
    for (const sd of ['A', 'B']) if (r.kbOwner?.[sd] === ws) {
      r.kbOwner[sd] = null;
      if (r.kind === 'gun' && !r.controllers[sd]) { r.game.setConnected(sd, false); r.broadcast({ type: 'players', players: { A: r.game.players.A.connected, B: r.game.players.B.connected } }); }
    }
  }
  if (ws.meta.role === 'controller' && ws.meta.side && r.controllers[ws.meta.side] === ws) {
    r.controllers[ws.meta.side] = null;
    r.game.setConnected(ws.meta.side, false);
    r.broadcast({ type: 'players', players: { A: r.game.players.A.connected, B: r.game.players.B.connected } });
  }
  ws.meta.room = null; ws.meta.role = null; ws.meta.side = null;
}

// ---------- 主迴圈 ----------
const TICK_HZ = 60;
const SEND_HZ = 30;
let lastTick = Date.now();
let sendAccum = 0;
setInterval(() => {
  const now = Date.now();
  let dt = (now - lastTick) / 1000;
  lastTick = now;
  if (dt > 0.1) dt = 0.1;
  sendAccum += dt;
  const doSend = sendAccum >= 1 / SEND_HZ;
  if (doSend) sendAccum %= 1 / SEND_HZ;   // 留下餘數：以前歸零，實際只有每秒 20 次左右
  for (const [code, room] of rooms) {
    try {
      room.game.update(dt);
      if (doSend) room.broadcast({ type: 'state', state: room.game.snapshot() }, { tick: true });
    } catch (e) {
      console.error(`room ${code} update error, resetting match`, e);
      try { room.game.resetMatch(); } catch { rooms.delete(code); }
    }
    if (room.isEmpty() && now - room.lastActivity > 10 * 60 * 1000) rooms.delete(code);
  }
}, 1000 / TICK_HZ);

// 心跳：5 秒一次協定層 ping；控制器另外要求 10 秒內有應用層訊息（手機每 2 秒 ping），否則視為死連線
setInterval(() => {
  const now = Date.now();
  for (const ws of wss.clients) {
    // 連續兩次（10 秒）沒回應才當成死連線：Wi-Fi 偶爾頓一下不要就把人踢掉重連
    if (ws.isAlive === false && (ws.missed = (ws.missed || 0) + 1) >= 2) { ws.terminate(); continue; }
    if (ws.isAlive !== false) ws.missed = 0;
    if (ws.meta?.role === 'controller' && now - ws.lastSeen > 15000) { ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch { /* ignore */ }
  }
}, 5000);

// 列出區網 IPv4，把實體 Wi-Fi / 乙太網路排前面，虛擬介面（VMware、Hyper-V、WSL、Docker、Tailscale…）排後面
function lanAddresses() {
  const out = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      out.push({ address: a.address, name, score: scoreInterface(name, a.address) });
    }
  }
  out.sort((x, y) => y.score - x.score);
  return out.map((x) => x.address);
}

function scoreInterface(name, ip) {
  const n = name.toLowerCase();
  let score = 0;
  if (/wi-?fi|wlan|無線|wireless|en0|en1/.test(n)) score += 30;
  if (/^(ethernet|乙太|eth\d|enp|eno|區域連線)/.test(n)) score += 20;
  if (/vethernet|vmware|vmnet|virtualbox|vbox|hyper-v|wsl|docker|tailscale|zerotier|hamachi|vpn|tun|tap|bridge|loopback|default switch/.test(n)) score -= 50;
  if (/^192\.168\.|^10\./.test(ip)) score += 10;
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip)) score -= 40; // CGNAT（Tailscale）
  if (/^169\.254\./.test(ip)) score -= 60;
  if (/^192\.168\.(56|99|188|52)\.1$|\.1$/.test(ip)) score -= 15;    // 常見虛擬網卡閘道位址
  return score;
}

process.on('uncaughtException', (e) => console.error('uncaughtException', e));
process.on('unhandledRejection', (e) => console.error('unhandledRejection', e));

server.listen(PORT, HOST, () => {
  if (HOST || BASE) console.log(`   監聽 ${HOST || '所有介面'}:${PORT}　子路徑 ${BASE || '/'}`);
  const proto = isSecure ? 'https' : 'http';
  console.log(`\n🎾 Mobile Sensing Game server`);
  console.log(`   球拍對戰顯示端:      ${proto}://localhost:${PORT}/display`);
  console.log(`   島口大開顯示端:      ${proto}://localhost:${PORT}/island`);
  console.log(`   手機神槍手顯示端:    ${proto}://localhost:${PORT}/gun`);
  for (const h of lanAddresses()) console.log(`   區網網址:            ${proto}://${h}:${PORT}/`);
  if (!isSecure) {
    const sep = process.platform === 'win32' ? '\\' : '/';
    const ips = lanAddresses().slice(0, 2).join(' ');
    console.log(`   ⚠ 目前是 HTTP。iPhone 需要 HTTPS 才能讀感測器。在專案資料夾執行下面兩行後重新啟動：`);
    console.log(`       mkcert -install`);
    console.log(`       mkcert -key-file certs${sep}key.pem -cert-file certs${sep}cert.pem localhost 127.0.0.1 ${ips}`);
  }
});
