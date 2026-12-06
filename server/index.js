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
import { RpgGame } from './rpg/game.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const CERT_DIR = path.join(__dirname, '..', 'certs');
const THREE_DIR = path.join(__dirname, '..', 'node_modules', 'three');
const PORT = Number(process.env.PORT || 8443);

const MIME = {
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
  // 手機體感 RPG
  if (pathname === '/rpg' || pathname === '/rpg/') pathname = '/rpg/display.html';
  if (pathname === '/rpg/controller' || pathname === '/rpg/c') pathname = '/rpg/controller.html';
  if (pathname === '/rpg/avatar') pathname = '/rpg/avatar.html';   // 角色編輯器（骨架 + 零件）
  if (pathname === '/rpg/avatars.json') {   // 外觀預設（給編輯器讀）
    return fs.readFile(path.join(__dirname, 'rpg', 'content', 'avatars.json'), (err, data) => { if (err) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' }); res.end(data); });
  }

  // Three.js 由 node_modules 直接提供（/vendor/three/… → node_modules/three/…）
  let baseDir = PUBLIC_DIR;
  if (pathname.startsWith('/vendor/three/')) { baseDir = THREE_DIR; pathname = pathname.slice('/vendor/three'.length); }
  const filePath = path.normalize(path.join(baseDir, pathname));
  if (!filePath.startsWith(baseDir)) { res.writeHead(403); return res.end(); }
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': baseDir === THREE_DIR ? 'public, max-age=86400' : 'no-cache' });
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
    this.kind = kind; // tennis | island | rpg
    this.game = kind === 'island' ? new IslandGame() : kind === 'rpg' ? new RpgGame() : new Game();
    this.displays = new Set();
    this.controllers = { A: null, B: null };
    this.lastActivity = Date.now();
  }
  broadcast(msg, { displaysOnly = false } = {}) {
    const data = JSON.stringify(msg);
    for (const ws of this.displays) safeSend(ws, data);
    if (!displaysOnly) for (const side of ['A', 'B']) if (this.controllers[side]) safeSend(this.controllers[side], data);
  }
  isEmpty() {
    return this.displays.size === 0 && !this.controllers.A && !this.controllers.B;
  }
}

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
  if (room && room.kind === 'rpg' && handleRpgMessage(ws, room, msg)) return;
  switch (msg.type) {
    case 'join': {
      // { type:'join', role:'display'|'controller', room?:'ABCD', side?:'A'|'B', name?, game?:'tennis'|'island' }
      leave(ws);
      const code = (msg.room || '').toUpperCase();
      if (msg.role === 'controller' && !rooms.has(code)) {
        return safeSend(ws, JSON.stringify({ type: 'error', code: 'no_room', text: '找不到這個房號' }));
      }
      const r = getOrCreateRoom(code, msg.game === 'island' ? 'island' : msg.game === 'rpg' ? 'rpg' : 'tennis');
      if (msg.role === 'controller' && msg.game && msg.game !== r.kind) {
        const names = { island: '《島口大開》', rpg: '體感 RPG', tennis: '球拍對戰' };
        return safeSend(ws, JSON.stringify({ type: 'error', code: 'wrong_game', text: `這是${names[r.kind]}的房間，請用${names[r.kind]}的手機頁面` }));
      }
      ws.meta.room = r;
      ws.meta.role = msg.role;
      r.lastActivity = Date.now();
      if (msg.role === 'display') {
        r.displays.add(ws);
        safeSend(ws, JSON.stringify({ type: 'joined', role: 'display', room: r.code, game: r.kind, hosts: lanAddresses(), port: PORT, secure: isSecure }));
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
        ws.meta.side = side;
        const name = String(msg.name || '').slice(0, 12) || undefined;
        r.game.setConnected(side, true, name); // 真人手機接手鍵盤除錯位
        r.game.setClient?.(side, cid);         // RPG：存檔跟著手機
        safeSend(ws, JSON.stringify({ type: 'joined', role: 'controller', room: r.code, game: r.kind, side }));
        r.broadcast({ type: 'players', players: { A: r.game.players.A.connected, B: r.game.players.B.connected } });
      }
      safeSend(ws, JSON.stringify({ type: 'state', state: r.game.snapshot() }));
      if (r.kind === 'rpg' && r.game.mapView) safeSend(ws, JSON.stringify({ type: 'map', map: r.game.mapView() }));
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

// 手機體感 RPG 專用訊息；回傳 true 表示已處理。手機與顯示端鍵盤都操作同一位主角。
function handleRpgMessage(ws, room, msg) {
  const game = room.game;
  const isCtrl = ws.meta.role === 'controller';
  const isDisplay = ws.meta.role === 'display';
  // 顯示端鍵盤：沒有手機時才接受
  const kbOK = isDisplay && !room.controllers.A && !room.controllers.B;
  const touch = () => { room.lastActivity = Date.now(); };
  // 雙人：A 位置的手機 = 1P（主角，負責對話 / 選單 / 劇情挑戰 / 感測技能），B 位置 = 2P（隊伍第二人）
  const side = isCtrl ? (ws.meta.side || 'A') : 'A', p1 = side === 'A';
  switch (msg.type) {
    case 'move':  if (isCtrl || kbOK) game.setMove(side, msg.x, msg.y); return true;
    case 'btn':   if (isCtrl || kbOK) { touch(); game.button(String(msg.k || 'A').toUpperCase(), msg.down !== false, side); } return true;
    case 'gest':  if (isCtrl || kbOK) { touch(); game.gesture(String(msg.kind || ''), Number(msg.v), { deg: msg.deg }, side); } return true;
    case 'mic':   if ((isCtrl || kbOK) && p1) game.mic(msg.level, msg.pitch); return true;
    case 'head':  if ((isCtrl || kbOK) && p1) game.heading(msg.deg); return true;
    case 'still': if ((isCtrl || kbOK) && p1) game.still(msg.v); return true;
    case 'spin':  if ((isCtrl || kbOK) && p1) game.spin(msg.deg); return true;
    case 'cfg':   // 1P：攻擊方式；1P / 2P 都能切單人 / 雙人（2P 自己按「加入 / 退出」）
      if (isCtrl && p1 && msg.attack) game.setAttackMode(msg.attack);
      if (isCtrl && typeof msg.coop === 'boolean') { touch(); game.setCoop(msg.coop, side); }
      return true;
    case 'ui':    if (isCtrl || kbOK) { touch(); game.ui(String(msg.action || ''), msg.index, msg.text, side); } return true;
    case 'kb': {  // 顯示端鍵盤玩家上場 / 離場（只在沒有手機時）
      if (!isDisplay || room.controllers.A || room.controllers.B) return true;
      game.setConnected('A', msg.on !== false, '鍵盤', true);
      if (msg.on !== false) game.setClient?.('A', typeof msg.cid === 'string' ? `kb-${msg.cid.slice(0, 32)}` : null);
      room.broadcast({ type: 'players', players: { A: game.players.A.connected, B: game.players.B.connected } });
      return true;
    }
    case 'getmap': safeSend(ws, JSON.stringify({ type: 'map', map: game.mapView() })); return true;
    case 'swing': case 'offset': case 'pose': case 'act': case 'choose': case 'input': case 'bot':
      return true; // 其他遊戲的訊息，忽略
    case 'reset': game.resetMatch(); return true;
  }
  return false;
}

function leave(ws) {
  const r = ws.meta.room;
  if (!r) return;
  if (ws.meta.role === 'display') r.displays.delete(ws);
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
  if (doSend) sendAccum = 0;
  for (const [code, room] of rooms) {
    try {
      room.game.update(dt);
      if (doSend) room.broadcast({ type: 'state', state: room.game.snapshot() });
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
    if (ws.isAlive === false) { ws.terminate(); continue; }
    if (ws.meta?.role === 'controller' && now - ws.lastSeen > 10000) { ws.terminate(); continue; }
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

server.listen(PORT, () => {
  const proto = isSecure ? 'https' : 'http';
  console.log(`\n🎾 Mobile Sensing Game server`);
  console.log(`   球拍對戰顯示端:      ${proto}://localhost:${PORT}/display`);
  console.log(`   島口大開顯示端:      ${proto}://localhost:${PORT}/island`);
  console.log(`   體感 RPG 顯示端:     ${proto}://localhost:${PORT}/rpg`);
  for (const h of lanAddresses()) console.log(`   區網網址:            ${proto}://${h}:${PORT}/`);
  if (!isSecure) {
    const sep = process.platform === 'win32' ? '\\' : '/';
    const ips = lanAddresses().slice(0, 2).join(' ');
    console.log(`   ⚠ 目前是 HTTP。iPhone 需要 HTTPS 才能讀感測器。在專案資料夾執行下面兩行後重新啟動：`);
    console.log(`       mkcert -install`);
    console.log(`       mkcert -key-file certs${sep}key.pem -cert-file certs${sep}cert.pem localhost 127.0.0.1 ${ips}`);
  }
});
