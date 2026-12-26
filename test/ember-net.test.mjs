// 《燼之旅》連線合作：實際起伺服器，兩個 WebSocket 客戶端進同一房、開始旅途、各自操作
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { WebSocket } from 'ws';

const PORT = 18000 + Math.floor(Math.random() * 2000);
const server = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((res, rej) => { server.stdout.on('data', (d) => { if (String(d).includes('燼之旅')) res(); }); server.on('exit', () => rej(new Error('伺服器沒有啟動'))); setTimeout(() => rej(new Error('伺服器啟動逾時')), 8000); });

// 劇情過場：所有人都按略過，直到離開劇情
async function skipStory(...cs) {
  for (let i = 0; i < 400 && cs[0].state && cs[0].state.phase === 'story'; i++) { for (const c of cs) if (c.ws.readyState === 1) c.send({ type: 'ember_cmd', cmd: 'skip' }); await new Promise((r) => setTimeout(r, 50)); }
}
function client() {
  const ws = new WebSocket(`ws://localhost:${PORT}`);
  const c = { ws, msgs: [], state: null, events: [] };
  ws.on('message', (raw) => { const m = JSON.parse(raw); if (m.type === 'ember_state') { c.states = (c.states || 0) + 1; c.state = m.state; c.events.push(...m.state.events); } else c.msgs.push(m); });
  c.send = (m) => ws.send(JSON.stringify(m));
  c.wait = async (fn, what, ms = 6000) => { const t0 = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('等不到：' + what); await new Promise((r) => setTimeout(r, 20)); } };
  c.open = new Promise((r) => ws.on('open', r));
  return c;
}
const get = async (path) => { const r = await fetch(`http://localhost:${PORT}${path}`); return { status: r.status, text: await r.text() }; };

try {
  {
    const display=client(), phone=client(), stranger=client()
    await Promise.all([display.open,phone.open,stranger.open])
    display.send({type:'pad_open'})
    const {key}=await display.wait(()=>display.msgs.find(m=>m.type==='pad_key'),'配對碼')
    phone.send({type:'pad_join',key})
    await display.wait(()=>display.msgs.some(m=>m.type==='online'),'手把上線')
    stranger.send({type:'pad_join',key})
    await stranger.wait(()=>stranger.msgs.some(m=>m.type==='expired'),'拒絕重複配對')
    phone.send({type:'pad_input',x:9,z:-.7,a:true,hold:true,d:false,c:1})
    const input=await display.wait(()=>display.msgs.find(m=>m.type==='pad_input'),'傳送體感輸入')
    assert.deepEqual(input,{type:'pad_input',x:1,z:-.7,a:true,d:false,s:false,hold:true,c:false}) // 詠唱旗標只收布林值
    const view={type:"pad_view",token:42,cards:[{name:"破陣"}]}
    display.send(view)
    assert.deepEqual(await phone.wait(()=>phone.msgs.find(m=>m.type==="pad_view"),"個人選卡"),view)
    for(const message of [{type:"pad_pick",token:42,idx:2},{type:"pad_zero"},{type:"pad_pause",token:42}]){
      phone.send(message)
      assert.deepEqual(await display.wait(()=>display.msgs.find(m=>m.type===message.type),"選卡與校正"),message)
    }
    phone.ws.close()
    await display.wait(()=>display.msgs.some(m=>m.type==='offline'),'手把斷線')
    display.ws.close(); stranger.ws.close()
    console.log('✓ 手機配對、拒絕第二手把、輸入與斷線')
    // 顯示端重新整理：帶著原本的配對碼回來就接上同一支手機，手機不必重掃
    {
      const d1 = client(), pad = client()
      await Promise.all([d1.open, pad.open])
      d1.send({ type: 'pad_open' })
      const { key } = await d1.wait(() => d1.msgs.find((m) => m.type === 'pad_key'), '配對碼')
      pad.send({ type: 'pad_join', key }); await d1.wait(() => d1.msgs.some((m) => m.type === 'online'), '上線')
      d1.ws.close(); await new Promise((r) => setTimeout(r, 150))
      assert.ok(!pad.msgs.some((m) => m.type === 'expired'), '顯示端離線時手機不會立刻被踢掉')
      const thief = client(); await thief.open; thief.send({ type: 'pad_join', key })
      await thief.wait(() => thief.msgs.some((m) => m.type === 'expired'), '別的手機不能趁機佔位'); thief.ws.close()
      const d2 = client(); await d2.open
      d2.send({ type: 'pad_open', key })
      assert.equal((await d2.wait(() => d2.msgs.find((m) => m.type === 'pad_key'), '接回配對')).key, key)
      await d2.wait(() => d2.msgs.some((m) => m.type === 'online'), '手機仍在線')
      pad.send({ type: 'pad_zero' }); await d2.wait(() => d2.msgs.some((m) => m.type === 'pad_zero'), '接回後輸入照常')
      const d3 = client(); await d3.open; d3.send({ type: 'pad_open', key })
      assert.notEqual((await d3.wait(() => d3.msgs.find((m) => m.type === 'pad_key'), '另開分頁')).key, key, '配對使用中時，別的分頁拿不到同一組')
      d2.ws.close(); d3.ws.close(); pad.ws.close()
      console.log('✓ 重新整理後接回原本的手機配對')
    }
  }
  // 路由：遊玩入口、畫廊與既有遊戲都還在
  for (const p of ['/ember/play', '/ember/play/play.js', '/ember/play/sim.js', '/ember/kit.js', '/ember', '/ember/art.js', '/island', '/display', '/']) assert.equal((await get(p)).status, 200, p);
  assert.ok((await get('/ember/play')).text.includes('play.js'));
  console.log('✓ /ember/play 可開啟，/ember 畫廊與球拍、島嶼路由保留');

  const a = client(), b = client();
  await a.open; await b.open;
  a.send({ type: 'ember_join', room: '', name: '甲', cid: 'dev-a' });
  const joined = await a.wait(() => a.msgs.find((m) => m.type === 'ember_joined'), '房主加入');
  assert.match(joined.room, /^[A-Z0-9]{4}$/);
  b.send({ type: 'ember_join', room: 'ZZZZ', name: '乙' });
  assert.equal((await b.wait(() => b.msgs.find((m) => m.type === 'ember_error'), '錯誤房號')).code, 'no_room');
  b.send({ type: 'ember_join', room: joined.room.toLowerCase(), name: '乙', cid: 'dev-b' });
  const joinedB = await b.wait(() => b.msgs.find((m) => m.type === 'ember_joined'), '第二人加入');
  await a.wait(() => a.msgs.some((m) => m.type === 'ember_roster' && m.players.length === 2), '名單同步');
  await a.wait(() => a.state && a.state.phase === 'lobby' && a.state.players.length === 2, '大廳狀態');
  console.log('✓ 建房、以房號加入、名單同步');
  // 廣播頻率：照時刻表送，兩秒內應接近 30 Hz（舊寫法因計時器誤差只有約 21 Hz）；連線有協商壓縮；可量來回延遲
  {
    const n0 = a.states, t0 = Date.now();
    await new Promise((r) => setTimeout(r, 2000));
    const hz = (a.states - n0) / ((Date.now() - t0) / 1000);
    assert.ok(hz > 27.5 && hz < 32.5, `廣播頻率應約 30 Hz，實際 ${hz.toFixed(1)}`);
    assert.ok(/permessage-deflate/.test(a.ws.extensions), '狀態快照以 permessage-deflate 壓縮');
    const sent = performance.now(); a.send({ type: 'ember_ping', t: sent });
    const pong = await a.wait(() => a.msgs.find((m) => m.type === 'ember_pong'), '量延遲的回應'); assert.equal(pong.t, sent);
    console.log(`✓ 廣播 ${hz.toFixed(1)} Hz、快照壓縮、來回延遲可量`);
  }

  b.send({ type: 'ember_cmd', cmd: 'start' });
  // 主線劇情：伺服器播開場，兩人看到同一段與同一個進度；一人按略過不夠，兩人都按才換段
  await a.wait(() => a.state.phase === 'story' && a.state.story.id === 'wake', '開場劇情');
  await b.wait(() => b.state && b.state.phase === 'story' && b.state.story.id === 'wake' && b.state.story.t > 0.7, '乙也看到同一段');
  assert.ok(a.events.some((e) => e.k === 'story' && e.id === 'wake'), '劇情事件只送 id');
  a.send({ type: 'ember_cmd', cmd: 'skip' });
  await b.wait(() => b.state.story && b.state.story.skip.length === 1, '甲同意略過');
  await new Promise((r) => setTimeout(r, 300)); assert.equal(b.state.story.id, 'wake', '只有一人同意不會跳過');
  b.send({ type: 'ember_cmd', cmd: 'skip' });
  await a.wait(() => a.state.story && a.state.story.id === '1-enter', '兩人都同意才換下一段');
  await skipStory(a, b);
  console.log('✓ 劇情同步：同一段、同一進度，全員同意才略過');
  await a.wait(() => a.state.phase === 'intro', '開始旅途');
  const mine = (c, id) => c.state.players.find((p) => p.id === id);
  const pa = mine(a, joined.you), pb = mine(a, joinedB.you);
  assert.ok(pa.race >= 0 && pa.job >= 0 && pb.race >= 0 && pb.job >= 0, '伺服器為每人抽選');
  await b.wait(() => b.state && b.state.phase === 'intro', '乙也收到');
  assert.deepEqual(b.state.players.map((p) => [p.id, p.race, p.job]), a.state.players.map((p) => [p.id, p.race, p.job]), '兩端看到相同的抽選結果');
  console.log('✓ 伺服器統一抽選種族與職業並同步');

  const pause = {type:'ember_cmd', cmd:'pause', paused:true, version:a.state.pauseVersion}
  b.send(pause)
  await a.wait(()=>a.state.paused && b.state.paused, '乙暫停全隊')
  const frozen = a.state.time
  a.send(pause)
  await new Promise(resolve=>setTimeout(resolve,200))
  assert.equal(a.state.time,frozen)
  assert.equal(b.state.time,frozen)
  a.send({...pause,paused:false,version:a.state.pauseVersion})
  b.send(pause)
  await b.wait(()=>!a.state.paused && !b.state.paused && b.state.time>frozen, '甲繼續全隊')
  assert.equal(a.state.pauseVersion, pause.version+2)
  console.log('✓ 全隊暫停、同步繼續與過期請求')
  // 各自操作：甲往右走、乙出手；互不影響
  const ax = pa.x, bx = pb.x;
  a.send({ type: 'ember_input', mx: 1, mz: 0, a: 0, d: 0 });
  b.send({ type: 'ember_input', mx: 0, mz: 0, a: 1, d: 0 });
  await b.wait(() => mine(b, joined.you).x > ax + 1, '甲的移動同步到乙');
  assert.ok(Math.abs(mine(b, joinedB.you).x - bx) < 0.2, '乙沒有被甲的輸入帶走');
  assert.ok(b.events.some((e) => e.k === 'swing' && e.id === joinedB.you), '乙的出手事件有廣播');
  a.send({ type: 'ember_input', mx: 0, mz: 0, a: 0, d: 0 });
  // 進關卡的手把確認：倒數結束後還要兩人都按過校正才開打
  await a.wait(() => a.state.ready && a.state.ready.left === 0, '倒數結束'); assert.equal(a.state.phase, 'intro'); assert.equal(a.state.ready.wait.length, 2);
  a.send({ type: 'ember_input', mx: 0, mz: 0, a: 0, d: 0, zero: 1 });
  await b.wait(() => b.state.ready && b.state.ready.wait.length === 1 && b.state.ready.wait[0] === joinedB.you, '甲確認後只等乙');
  b.send({ type: 'ember_input', mx: 0, mz: 0, a: 1, d: 0, zero: 1 });
  await a.wait(() => a.state.phase === 'fight' && a.state.enemies.length === 3, '雙人第一波有三隻赤角靈');
  console.log('✓ 進關卡倒數，全員按過校正才開打');
  await b.wait(() => b.state.phase === 'fight' && b.state.field?.length, '乙收到場景機關');
  const props = state => state.field.filter(o => ['jar','crate','barrel'].includes(o.type)).map(({id,type,x,z})=>[id,type,x,z]);
  assert.equal(props(a.state).length,4);
  assert.deepEqual(props(a.state),props(b.state),'雙方場景物件相同');
  console.log('✓ 兩人各自操作、狀態與事件同步、敵人數量依人數調整');

  // 斷線重連：同一裝置回來沿用這趟的種族與職業
  a.ws.close();
  await b.wait(() => b.state.players.length === 1, '甲離線後移出');
  const a2 = client(); await a2.open;
  a2.send({ type: 'ember_join', room: joined.room, name: '甲', cid: 'dev-a' });
  const rejoined = await a2.wait(() => a2.msgs.find((m) => m.type === 'ember_joined'), '甲重連');
  await a2.wait(() => a2.state && a2.state.players.length === 2, '重連後的狀態');
  const back = mine(a2, rejoined.you);
  assert.deepEqual([back.race, back.job], [pa.race, pa.job], '重連沿用抽選結果');
  console.log('✓ 重新連線沿用該趟的種族與職業');

  // 滿房
  const extra = [client(), client(), client()];
  for (const [i,c] of extra.entries()) {
    await c.open
    c.send({ type: 'ember_join', room: joined.room, name: '客' })
    if(i<2)await c.wait(()=>c.msgs.some(m=>m.type==='ember_joined'), '第'+(3+i)+'人成功入房')
  }
  await b.wait(()=>b.state.players.length===4,'顯示四名玩家')
  await extra[2].wait(() => extra[2].msgs.find((m) => m.type === 'ember_error' && m.code === 'full'), '第五人被擋');
  console.log('✓ 最多四人，第五人收到房間已滿');
  for (const c of [b, a2, ...extra]) c.ws.close();

  // 升級經連線房間：直接驅動房間邏輯（不經網路），確認各人獨立的經驗、只能替自己選強化、重連保留等級
  {
    const { createEmberHub } = await import('../server/ember.js');
    let n = 0;
    const hub = createEmberHub({ newCode: () => 'T' + String(n++).padStart(3, '0'), send: (ws, data) => { ws.last = JSON.parse(data); }, info: () => ({}) });
    const w1 = {}, w2 = {};
    hub.handle(w1, { type: 'ember_join', room: '', name: '甲', cid: 'x1' });
    hub.handle(w2, { type: 'ember_join', room: w1.ember.room, name: '乙', cid: 'x2' });
    hub.handle(w1, { type: 'ember_cmd', cmd: 'start' });
    const sim = hub.rooms.get(w1.ember.room).sim;
    const p1 = sim.players.get(w1.ember.id), p2 = sim.players.get(w2.ember.id);
    sim.gainXp(p1, 30);
    assert.deepEqual([p1.level, p2.level], [2, 1], '只有拿到經驗的人升級');
    sim.afterClear();
    assert.equal(sim.phase, 'levelup'); assert.ok(p1.pick && !p2.pick);
    hub.handle(w2, { type: 'ember_cmd', cmd: 'pick', idx: 0 });
    assert.equal(p1.pend, 1, '別人不能替你選');
    const key = p1.pick.opts[2].key, card1 = p1.pick.opts[2].choice;
    const sameBuild = (c, b) => assert.deepEqual([b.path, b.mastery, b.gifts], [c?.kind === 'path' ? c.id : null, c?.kind === 'mastery' ? c.id : null, c?.kind === 'gift' ? [c.id] : []]); // 卡上隨機附帶的流派、專精或奇遇
    hub.handle(w1, { type: 'ember_cmd', cmd: 'pick', idx: 2 });
    assert.equal(p1.up[key], 1); assert.equal(p1.pend, 0);
    sim.tick(); assert.equal(sim.stage, 1, '選完後前進');
    hub.leave(w1);
    const w3 = {};
    hub.handle(w3, { type: 'ember_join', room: w2.ember.room, name: '甲', cid: 'x1' });
    const back = sim.players.get(w3.ember.id);
    sameBuild(card1, back.build); // 重連保留這趟選到的流派／專精／奇遇
    assert.equal(back.level, 2); assert.equal(back.up[key], 1, '重連保留等級與強化');
    assert.equal(sim.players.get(w2.ember.id).level, 1);
    // 商店物品：加入時帶入、各人各自生效；旅途中更新下一趟才算；通關時狀態附上旅途 ID 與點數
    const w4 = {};
    hub.handle(w4, { type: 'ember_join', room: w2.ember.room, name: '丙', cid: 'x4', perks: { vigor: 2, edge: 99, junk: 1 } });
    const p4 = sim.players.get(w4.ember.id);
    assert.equal(p4.maxHp, 120); assert.equal(p4.perks.edge, 3, '超出上限的值被夾住'); assert.equal(sim.players.get(w2.ember.id).maxHp, 100);
    hub.handle(w2, { type: 'ember_perks', perks: { vigor: 1 } });
    assert.equal(sim.players.get(w2.ember.id).maxHp, 100, '旅途中買的下一趟才生效');
    sim.realmIndex = 7; sim.stage = 7; sim.phase = 'fight'; sim.enemies = []; sim.pending = []; sim.wave = 99;
    for (let i = 0; i < 70; i++) sim.tick();
    // 首領倒下：點數這時已結算（只此一次），接著是終幕、火種表決與結局，全員略過與投票後才進結算畫面
    assert.equal(sim.phase, 'story'); assert.equal(sim.story.id, '8-clear'); const settled = sim.tally.seq;
    for (let i = 0; i < 3000 && sim.phase !== 'victory'; i++) {
      for (const w of [w2, w3, w4]) {
        if (!sim.players.has(w.ember.id)) continue;
        if (sim.phase === 'story') hub.handle(w, { type: 'ember_cmd', cmd: 'skip' });
        else if (sim.players.get(w.ember.id).pick) hub.handle(w, { type: 'ember_cmd', cmd: 'pick', idx: 2 });
      }
      sim.tick();
    }
    assert.equal(sim.tally.seq, settled, '劇情不重複結算'); assert.equal(sim.flames.leave, 1); assert.equal(sim.ending, 'release');
    const snap = sim.snapshot(); assert.equal(snap.ending, 'release');
    assert.equal(snap.phase, 'victory'); assert.equal(snap.award.id, sim.journeyId); assert.ok(snap.award.points >= 100);
    const oldId = sim.journeyId;
    hub.handle(w2, { type: 'ember_cmd', cmd: 'start' });
    assert.notEqual(sim.journeyId, oldId); assert.equal(sim.players.get(w2.ember.id).maxHp, 110); assert.equal(sim.snapshot().award, null);
    // 職業池與難度：各人照自己解鎖的職業抽；難度只能由已開放的人調，下一趟生效
    const w5 = {};
    hub.handle(w5, { type: 'ember_join', room: w2.ember.room, name: '丁', cid: 'x5', perks: { jobs: [3, 11, 12], diff: 2 } });
    hub.handle(w2, { type: 'ember_cmd', cmd: 'diff', level: 2 }); assert.equal(sim.nextDifficulty, 0, '沒開放的人調不動');
    hub.handle(w5, { type: 'ember_cmd', cmd: 'diff', level: 9 }); assert.equal(sim.nextDifficulty, 2);
    assert.equal(sim.difficulty, 0, '這一趟不變');
    const jobs5 = new Set(), jobs2 = new Set();
    for (let i = 0; i < 40; i++) { hub.handle(w2, { type: 'ember_cmd', cmd: 'start' }); sim.phase = 'victory'; jobs5.add(sim.players.get(w5.ember.id).job); jobs2.add(sim.players.get(w2.ember.id).job); }
    assert.equal(sim.difficulty, 2); assert.equal(sim.snapshot().difficulty, 2);
    assert.deepEqual([...jobs5].sort((x, y) => x - y), [0, 1, 3, 11], '伺服器照各人解鎖的職業抽選，含新職業；不存在的編號被濾掉'); assert.deepEqual([...jobs2].sort(), [0, 1]);
    hub.leave(w5);
    console.log('✓ 連線房間：各人照自己的職業池抽選；難度由已開放的人設定，下一趟生效');
    hub.leave(w4);
    console.log('✓ 連線房間：商店物品各自生效、通關時附上旅途 ID 與點數、新旅途換新 ID');
    hub.leave(w2); hub.leave(w3);
    console.log('✓ 連線房間：經驗各自獨立、只能替自己選強化、重連保留等級與強化');
    // 落敗後的成長：逐關獎勵各自一份、重連沿用；有升級待選時重試先進強化選擇，選完回原關
    {
      const meta = await import('../public/ember/play/meta.js');
      const u1 = {}, u2 = {};
      hub.handle(u1, { type: 'ember_join', room: '', name: '戊', cid: 'y1' });
      hub.handle(u2, { type: 'ember_join', room: u1.ember.room, name: '己', cid: 'y2' });
      hub.handle(u1, { type: 'ember_cmd', cmd: 'start' });
      const room = hub.rooms.get(u1.ember.room), s2 = room.sim;
      const q1 = s2.players.get(u1.ember.id), q2 = s2.players.get(u2.ember.id);
      const mine = (id) => { const st = s2.snapshot(); return { id: st.journeyId, ...st.players.find((p) => p.id === id).tally }; };
      const who = [q1.race, q1.job];
      s2.stage = 2; s2.beginStage(); s2.phase = 'fight'; s2.wave = 0; s2.pending = [{}];
      const e = s2.makeEnemy('imp', 0, 0, 0); Object.assign(e, { hp: 999, state: 'chase' }); s2.enemies.push(e);
      s2.hurtEnemy(e, 5, q1); s2.gainXp(q1, 30);
      for (const p of s2.players.values()) { p.hp = 0; p.state = 'down'; }
      s2.tick();
      assert.equal(s2.phase, 'defeat'); assert.equal(s2.snapshot().gain, meta.DEFEAT_POINTS);
      const f1 = meta.emptyProfile(), f2 = meta.emptyProfile();
      for (let i = 0; i < 3; i++) { meta.claimStage(f1, mine(u1.ember.id)); meta.claimStage(f2, mine(u2.ember.id)); }
      assert.deepEqual([f1.points, f2.points], [8, 8], '各自存檔各領一次');
      // 落敗畫面斷線重連：座位帶回累計，不會再領
      hub.leave(u1);
      const u3 = {};
      hub.handle(u3, { type: 'ember_join', room: u2.ember.room, name: '戊', cid: 'y1' });
      assert.equal(meta.claimStage(f1, mine(u3.ember.id)), 0); assert.equal(f1.points, 8);
      const q3 = s2.players.get(u3.ember.id); assert.equal(q3.pend, 1, '重連後待選的升級還在');
      // 落敗後沒有原關重試：舊版客戶端送重試指令也沒有作用，只能開新旅途從頭來
      const j2 = s2.journeyId;
      hub.handle(u2, { type: 'ember_cmd', cmd: 'retry' }); s2.tick();
      assert.equal(s2.phase, 'defeat'); assert.equal(s2.stage, 2); assert.equal(s2.journeyId, j2);
      hub.handle(u2, { type: 'ember_cmd', cmd: 'start' });
      assert.equal(s2.phase, 'story', '新旅途從開場劇情開始'); assert.equal(s2.stage, 0); assert.equal(s2.realmIndex, 0); assert.notEqual(s2.journeyId, j2);
      assert.deepEqual([q3.level, q3.pend, q3.hp], [1, 0, q3.maxHp]); assert.deepEqual(s2.snapshot().tally, { seq: 0, total: 0 });
      hub.leave(u2); hub.leave(u3);
      console.log('✓ 連線房間：逐關獎勵各領一次、重連不重領；落敗後不能原關重試，只能開新旅途');
    }
  }
  console.log('燼之旅連線：全部通過');
} finally {
  server.kill();
}
