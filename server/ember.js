// 《燼之旅》連線合作房間：伺服器跑同一份玩法模擬（public/ember/play/sim.js），
// 每個連線各操作一名旅人；種族與職業由伺服器統一抽選後同步給所有人。
// 通關點數與商店物品存在各自的瀏覽器裡：加入時帶上已買的物品，通關時伺服器在狀態中附上旅途 ID 與點數，由各人領進自己的存檔。
import { EmberSim, MAX_PLAYERS } from '../public/ember/play/sim.js';

const TICK_HZ = 60;
// 廣播頻率。客戶端會在兩個快照之間內插、並預測自己的走動，30 Hz 就夠順；想再密一點可用環境變數 EMBER_SEND_HZ 調（上限 60）
export const SEND_HZ = Math.min(TICK_HZ, Math.max(5, Number(process.env.EMBER_SEND_HZ) || 30));
const SEND_MS = 1000 / SEND_HZ;

export function createEmberHub({ newCode, send, info }) {
  const rooms = new Map(); // code -> { code, sim, clients:Set<ws>, seats:Map<cid, sim.seat()：該趟的種族、職業、等級與強化>, last }
  let nextId = 1;

  function roster(room) {
    return [...room.clients].map((ws) => ({ id: ws.ember.id, name: ws.ember.name }));
  }
  function broadcast(room, msg) {
    const data = JSON.stringify(msg);
    for (const ws of room.clients) send(ws, data);
  }
  function leave(ws) {
    const m = ws.ember;
    if (!m) return;
    ws.ember = null;
    const room = rooms.get(m.room);
    if (!room) return;
    room.clients.delete(ws);
    const p = room.sim.players.get(m.id);
    // 記下這趟抽到的組合，同一裝置重新連線時沿用
    if (p && m.cid && p.race >= 0) room.seats.set(m.cid, room.sim.seat(p));
    room.sim.removePlayer(m.id);
    room.last = Date.now();
    broadcast(room, { type: 'ember_roster', players: roster(room) });
  }
  // 回傳 true 表示訊息已處理
  function handle(ws, msg) {
    if (typeof msg.type !== 'string' || !msg.type.startsWith('ember_')) return false;
    if (msg.type === 'ember_join') {
      leave(ws);
      const code = String(msg.room || '').toUpperCase().slice(0, 4);
      let room = rooms.get(code);
      if (code && !room) { send(ws, JSON.stringify({ type: 'ember_error', code: 'no_room', text: '找不到這個房號' })); return true; }
      if (!room) {
        const c = newCode((x) => rooms.has(x));
        room = { code: c, sim: new EmberSim({ story: true, ready: true }), clients: new Set(), seats: new Map(), last: Date.now() };
        rooms.set(c, room);
      }
      if (room.sim.players.size >= MAX_PLAYERS) { send(ws, JSON.stringify({ type: 'ember_error', code: 'full', text: `房間已滿（最多 ${MAX_PLAYERS} 人）` })); return true; }
      const id = 'c' + nextId++;
      const cid = typeof msg.cid === 'string' ? msg.cid.slice(0, 40) : null;
      const seat = cid ? room.seats.get(cid) : null;
      const p = room.sim.addPlayer(id, String(msg.name || '').slice(0, 12), seat && seat.journey === room.sim.journey ? seat : null, msg.perks);
      ws.ember = { room: room.code, id, cid, name: p.name };
      room.clients.add(ws);
      room.last = Date.now();
      send(ws, JSON.stringify({ type: 'ember_joined', room: room.code, you: id, ...info() }));
      broadcast(room, { type: 'ember_roster', players: roster(room) });
      return true;
    }
    if (msg.type === 'ember_ping') { send(ws, JSON.stringify({ type: 'ember_pong', t: Number(msg.t) || 0 })); return true; } // 客戶端量來回延遲，給走動預測用
    const m = ws.ember;
    const room = m && rooms.get(m.room);
    if (!room) return true;
    room.last = Date.now();
    if (msg.type === 'ember_input') room.sim.setInput(m.id, { mx: Number(msg.mx), mz: Number(msg.mz), a: Number(msg.a), d: Number(msg.d), s: Number(msg.s), ah: !!msg.ah, c: !!msg.c, tilt: !!msg.tilt, zero:msg.zero });
    else if (msg.type === 'ember_cmd') {
      const sim = room.sim;
      if (msg.cmd === 'start' && (sim.phase === 'lobby' || sim.phase === 'victory' || sim.phase === 'defeat')) { room.seats.clear(); sim.startJourney(); }
      else if (msg.cmd === 'pause') sim.setPaused(msg.paused, msg.version);
      else if (msg.cmd === 'fast') sim.fastStory(m.id); // 快轉到下一句：在場每個人都按了才跳
      else if (msg.cmd === 'skip') sim.skipStory(m.id); // 略過劇情：在場每個人都按了才跳過
      else if (msg.cmd === 'diff') sim.setDifficulty(m.id, msg.level); // 下一趟旅途的難度，上限是提出者已開放的級數
      else if (msg.cmd === "pick" && (msg.pickId==null || sim.pickId(sim.players.get(m.id))===msg.pickId)) sim.choose(m.id, Number(msg.idx)); // 只能替自己選強化
    } else if (msg.type === 'ember_perks') room.sim.setPerks(m.id, msg.perks); // 在商店買了東西；數值由模擬端夾在合法範圍，旅途中下一趟才生效
    else if (msg.type === 'ember_leave') leave(ws);
    return true;
  }

  let last = Date.now();
  let nextSend = last; // 下一次廣播的預定時刻
  const timer = setInterval(() => {
    const now = Date.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    // 照固定時刻表廣播：挑最接近預定時刻的那一格送，並把預定時刻往後推一個間隔（不是歸零重算），
    // 計時器的誤差就不會累積。舊寫法用累加秒數和門檻比，常常差一點點沒過，30 Hz 實際只送到約 21 次
    const doSend = now >= nextSend - 500 / TICK_HZ;
    if (doSend) { nextSend += SEND_MS; if (nextSend < now - SEND_MS) nextSend = now + SEND_MS; }
    for (const [code, room] of rooms) {
      if (!room.clients.size) { if (now - room.last > 5 * 60 * 1000) rooms.delete(code); continue; }
      try {
        room.sim.step(dt);
        if (doSend) broadcast(room, { type: 'ember_state', state: room.sim.snapshot() });
      } catch (e) {
        console.error(`ember room ${code} error`, e);
        room.sim = new EmberSim({ story: true, ready: true });
        for (const ws of room.clients) room.sim.addPlayer(ws.ember.id, ws.ember.name);
      }
    }
  }, 1000 / TICK_HZ);
  timer.unref?.();

  return { handle, leave, rooms };
}
