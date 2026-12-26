// 《末班車》整備車庫：強化改裝、換裝、抽卡與支援、乘客簿（首頁上的一層頁面；只在首頁開）。
// 強化（零件、等級）是本房間有效、各人各自的；票、支援卡、衣櫃是這台螢幕的永久收藏。
// 會花東西的操作都要先選、再在確認框按一次；伺服器回成功才更新畫面。
// 存檔：伺服器記帳，這裡把整份存檔落盤在這台顯示器（localStorage）。同房間的第二個螢幕只讀。
// 操作：滑鼠直接點；手機 / 體感的每一槍由伺服器轉成 ashot 事件，這裡對到準星底下的按鈕。
// 抽卡、升級的結果一定是「存檔已寫入」之後才播動畫；低動態或模型沒到就直接顯示結果。
import { createShowcase } from '/gun/album-3d.js';
import { MODS, MOD_KEYS, modCost, liftAt, liftBase, RECOVER_EVERY } from '/gun/mods-shared.js';
import { EXPRESS, levelOf } from '/gun/rail-levels.js';

const ALB = '/assets/gun/market3d/album/';
const KEY = 'gunAlbum', KEY_PREV = 'gunAlbumPrev', KEY_BAD = 'gunAlbumBad';
const IDS = Array.from({ length: 27 }, (_, i) => String(i + 1).padStart(2, '0'));
const SUITS = ['ember', 'ray', 'kiln', 'bloom', 'orbit', 'dawn'];
const SUIT = { ember: '燈街赤狐', ray: '逆潮翼鰭', kiln: '熔爐重裝', bloom: '櫻庭信使', orbit: '星盤巡守', dawn: '晨曦歸航' };
const STATION = ['雨棚夜市', '跨海高架', '潮汐機廠', '雲端都會', '中央核心'];
const PART = { board: '磁浮板', weapon: '七槍塗裝', rider: '角色' };
const GUNS = { pulse: '手槍', scatter: '散彈', rail: '電磁', swarm: '蜂群', twin: '雙管', fork: '分流', breaker: '破鉚' };
// 支援卡：六系列各五張（album/bond/support.json）。等級文字直接用資料檔的 values（索引 0–2 = I–III），不解析中文
const CARD = {}, FAMS = [];
const NOTE = { ember: '每人各自累積，可跨區', ray: '全隊共用，滿血不留', kiln: '打空時自動載入', bloom: '全隊共用次數', dawn: '每班一次' };
// 當班用不用得到（只是提示，照樣可以裝）：指定關卡，或三區裡要掉得到那把槍
const NEED = { orbit: { lv: 5, text: '中央核心' }, forge: { lv: 3, zoneOnly: true, text: '潮汐機廠' }, sonic: { lv: 2, zoneOnly: true, text: '跨海高架' }, runway: { lv: 4, zoneOnly: true, text: '雲端都會' }, split: { weapon: 'fork', text: '分流槍' }, barrage: { weapon: 'twin', text: '雙管機槍' } };
function loadCards(list) {
  for (const c of list) { CARD[c.id] = { ...c, lv: c.values.map((v) => `${c.desc}：${v} ${c.unit}`), note: NOTE[c.id] || '' }; if (!FAMS.includes(c.family)) FAMS.push(c.family); }
}
const famIds = (f) => Object.keys(CARD).filter((c) => CARD[c].family === f);
const ROMAN = ['', 'I', 'II', 'III'];
const COST = { redeem: 80, up: [0, 40, 80] };
const ROUTES = [['續航', ['mag', 'quick']], ['火力', ['rate', 'dmg']], ['生存', ['armor', 'recover']]];
const SIDE_NAME = { A: '藍槍手 A', B: '橘槍手 B' };
const WHY = { famfull: '這個系列已經集滿', parts: '零件不夠', max: '已經滿級', turn: '現在不是你在操作（可以請求接手）', nolift: '沒有這支手機的校正角度', noeffect: '校正角度太高，升級不會更快：請重新校正', tx: '請再按一次', pass: '回程券不夠', dust: '星砂不夠', rev: '餘額剛剛變了，請再按一次', closed: '通過雨棚夜市才會開支援站', full: '30 張都有了', card: '這張現在不能這樣做', slot: '收藏滿 10 位才開第二槽', locked: '還沒開放', busy: '現在不能開', notfull: '還沒集滿' };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const CSS = `
#album { position: absolute; inset: 0; display: none; z-index: 30; background: linear-gradient(#070b1c, #0b1230); color: #eef2ff; font-size: 20px; user-select: none; }
#album.on { display: block; }
#album button { font: inherit; color: inherit; cursor: pointer; border: 2px solid #33407a; background: #141c3d; border-radius: 12px; padding: 8px 16px; }
#album button:disabled { opacity: .4; cursor: default; }
#album button.on, #album button.go { background: #d8ff3e; color: #10131f; border-color: #d8ff3e; font-weight: 900; }
#album button.warn { border-color: #ffb454; color: #ffd9a0; }
#album .top { position: absolute; left: 0; right: 0; top: 0; height: 84px; display: flex; align-items: center; gap: 12px; padding: 0 24px; background: rgba(4,6,16,.6); border-bottom: 2px solid #232c58; }
#album .top h1 { font-size: 30px; margin: 0 6px 0 0; font-weight: 900; white-space: nowrap; }
#album .top .tab { font-size: 21px; padding: 9px 13px; white-space: nowrap; }
#album .res { margin-left: auto; display: flex; align-items: center; gap: 6px; font-size: 24px; font-weight: 900; }
#album .res img { width: 34px; height: 34px; }
#album .badge { font-size: 14px; color: #aab4e6; max-width: 150px; line-height: 1.2; }
#album .badge.warn { color: #ffb454; }
#album .body { position: absolute; left: 20px; right: 20px; top: 96px; bottom: 14px; }
#album .rows { position: absolute; left: 0; top: 0; width: 1130px; bottom: 0; display: flex; flex-direction: column; gap: 6px; }
#album .row { flex: 1; display: flex; gap: 8px; align-items: stretch; }
#album .row .lab { width: 142px; display: flex; flex-direction: column; justify-content: center; font-weight: 900; font-size: 22px; line-height: 1.25; }
#album .row .lab small { font-size: 15px; color: #aab4e6; font-weight: 600; }
#album .tk { flex: 1; max-width: 190px; position: relative; display: flex; gap: 8px; align-items: center; text-align: left; padding: 6px 8px; font-size: 15px; line-height: 1.25; overflow: hidden; }
#album .tk img { width: 74px; height: 74px; flex: none; border-radius: 10px; background: #0a0f24; object-fit: cover; }
#album .tk b { display: block; font-size: 20px; }
#album .tk.lock { color: #aab4e6; border-style: dashed; }
#album .tk.sel { border-color: #d8ff3e; box-shadow: 0 0 0 3px rgba(216,255,62,.35); }
#album .tk .dot { position: absolute; right: 6px; top: 6px; width: 16px; height: 16px; border-radius: 50%; background: #ff5d73; }
#album .tk .pin { position: absolute; right: 6px; bottom: 4px; font-size: 14px; color: #ffcf4a; }
#album .cover { flex: 2.2; border: 2px dashed #33407a; border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 16px; color: #aab4e6; overflow: hidden; text-align: center; }
#album .cover img { width: 100%; height: 100%; object-fit: cover; }
#album .side { position: absolute; right: 0; top: 0; bottom: 0; width: 410px; background: rgba(4,6,16,.55); border: 2px solid #232c58; border-radius: 18px; padding: 14px; display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center; }
#album .flip { width: 270px; height: 405px; perspective: 1400px; flex: none; }
#album .flip .in { width: 100%; height: 100%; position: relative; transform-style: preserve-3d; transition: transform .5s; }
#album .flip.back .in { transform: rotateY(180deg); }
#album.calm .flip .in { transition: none; }
#album .flip img { position: absolute; inset: 0; width: 100%; height: 100%; backface-visibility: hidden; border-radius: 14px; }
#album .flip img.b { transform: rotateY(180deg); }
#album .side h2 { margin: 2px 0 0; font-size: 28px; } #album .side .muted { color: #aab4e6; font-size: 17px; }
#album .side .story { font-size: 19px; line-height: 1.45; text-align: left; }
#album .side .acts { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; margin-top: auto; }
#album table { border-collapse: separate; border-spacing: 6px; }
#album td, #album th { padding: 0; font-size: 18px; } #album th { color: #aab4e6; font-weight: 700; }
#album .cell { width: 236px; height: 78px; font-size: 17px; line-height: 1.25; }
#album .cell.try { border-color: #7df6ff; } #album .cell.eq { background: #26407a; border-color: #d8ff3e; }
#album .cell small { display: block; color: #aab4e6; font-size: 14px; }
#album .suitlab { width: 150px; text-align: left; font-weight: 900; font-size: 20px; line-height: 1.2; } #album .suitlab small { display: block; font-size: 14px; color: #aab4e6; font-weight: 600; }
#album .showcap { position: absolute; right: 0; bottom: 0; width: 520px; text-align: center; font-size: 18px; color: #cfd6ff; line-height: 1.35; }
#album #albGl { position: absolute; display: none; width: 520px; height: 680px; }   /* 高解析螢幕：繪圖緩衝會放大，版面尺寸要固定 */
#album .fams { position: absolute; left: 0; top: 0; width: 1090px; height: 54px; display: flex; gap: 8px; align-items: center; font-size: 20px; }
#album .fams b { margin-right: 6px; color: #ffe5ae; white-space: nowrap; } #album .fams button { padding: 8px 12px; font-size: 18px; white-space: nowrap; }
#album .cards { position: absolute; left: 0; top: 62px; width: 1090px; bottom: 0; display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; }
#album .sc { border: 2px solid #33407a; border-radius: 16px; background: #10183a; padding: 10px; display: flex; flex-direction: column; gap: 5px; text-align: left; font-size: 16px; line-height: 1.3; min-width: 0; }
#album .sc .lvs { display: flex; flex-wrap: wrap; gap: 4px 6px; align-items: baseline; } #album .sc .lvs i { font-style: normal; border: 1px solid #33407a; border-radius: 8px; padding: 1px 6px; } #album .sc .lvs i.now { border-color: #d8ff3e; }
#album .sc .lvs small { color: #aab4e6; width: 100%; } #album .sc .muted { color: #aab4e6; font-size: 14px; } #album .sc .warn { color: #ffb454; font-size: 14px; }
#album .sc.none { border-style: dashed; color: #aab4e6; } #album .sc.in { border-color: #d8ff3e; }
#album .sc img { width: 150px; height: 225px; border-radius: 10px; flex: none; align-self: center; }
#album .sc.none img { filter: grayscale(1) brightness(.5); }
#album .sc > b:first-of-type { font-size: 20px; } #album .sc .now { color: #d8ff3e; }
#album .sc .b { margin-top: auto; display: flex; gap: 5px; flex-wrap: wrap; } #album .sc button { padding: 6px 8px; font-size: 16px; }
#album .panel { position: absolute; right: 0; top: 0; bottom: 0; width: 440px; background: rgba(4,6,16,.55); border: 2px solid #232c58; border-radius: 18px; padding: 14px 16px; display: flex; flex-direction: column; gap: 8px; font-size: 18px; line-height: 1.35; }
#album .panel h3 { margin: 4px 0 0; font-size: 22px; color: #ffe5ae; } #album .panel .muted { color: #aab4e6; font-size: 16px; }
#album .pool { display: flex; flex-wrap: wrap; gap: 4px 10px; font-size: 16px; } #album .pool span.have { color: #8b93bd; }
#album .big { font-size: 26px; padding: 14px; }
#album .modal { position: absolute; inset: 0; background: rgba(3,5,14,.88); display: none; z-index: 5; flex-direction: column; align-items: center; justify-content: flex-end; padding-bottom: 26px; gap: 10px; text-align: center; }
#album .modal.on { display: flex; }
#album .modal h2 { margin: 0; font-size: 40px; color: #ffe5ae; } #album .modal p { margin: 0; font-size: 22px; max-width: 900px; line-height: 1.4; }
#album .modal .flat { position: absolute; left: 50%; top: 40px; width: 360px; height: 540px; margin-left: -180px; }
#album .modal .acts { display: flex; gap: 12px; } #album .modal button { font-size: 24px; padding: 12px 26px; }
#album .who { display: flex; gap: 8px; align-items: center; font-size: 18px; font-weight: 800; }
#album .who span { padding: 6px 10px; border-radius: 10px; border: 2px solid #33407a; white-space: nowrap; }
#album .who span.op { border-color: #d8ff3e; color: #d8ff3e; }
#album .who span.off { opacity: .35; }
#album .who button { padding: 6px 12px; font-size: 16px; }
#album .mods { position: absolute; left: 550px; top: 0; width: 500px; bottom: 0; display: flex; flex-direction: column; gap: 8px; }
#album .mods h3 { margin: 0; font-size: 24px; color: #ffe5ae; display: flex; justify-content: space-between; } #album .mods h3 small { color: #aab4e6; font-size: 16px; font-weight: 600; }
#album .mod { flex: 1; display: flex; align-items: center; gap: 14px; text-align: left; padding: 8px 18px; font-size: 17px; }
#album .mod b { font-size: 24px; display: block; } #album .mod .lv { margin-left: auto; font-size: 22px; font-weight: 900; color: #d8ff3e; white-space: nowrap; }
#album .mod.sel { border-color: #d8ff3e; box-shadow: 0 0 0 3px rgba(216,255,62,.35); } #album .mod small { color: #aab4e6; font-size: 15px; }
#album .panel .bigval { font-size: 40px; font-weight: 900; color: #d8ff3e; line-height: 1.2; }
#album .panel .route { font-size: 15px; color: #aab4e6; } #album .panel .route b { color: #ffe5ae; }
#album .panel .warn { color: #ffb454; }
#album .bayname { position: absolute; left: 0; bottom: 0; width: 520px; text-align: center; font-size: 18px; color: #cfd6ff; line-height: 1.35; }
#album .confirm { position: absolute; inset: 84px 0 0 0; background: rgba(3,5,14,.82); display: none; z-index: 7; align-items: center; justify-content: center; }
#album .confirm.on { display: flex; }
#album .confirm .box { width: 620px; background: #0c1230; border: 3px solid #d8ff3e; border-radius: 22px; padding: 26px 30px; text-align: center; display: flex; flex-direction: column; gap: 12px; }
#album .confirm h2 { margin: 0; font-size: 34px; color: #ffe5ae; } #album .confirm .v { font-size: 44px; font-weight: 900; color: #d8ff3e; } #album .confirm p { margin: 0; font-size: 22px; color: #cfd6ff; }
#album .confirm .acts { display: flex; gap: 14px; justify-content: center; margin-top: 8px; } #album .confirm button { font-size: 26px; padding: 14px 34px; }
#album .ch { position: absolute; width: 34px; height: 34px; margin: -17px 0 0 -17px; border-radius: 50%; border: 4px solid #37a0ff; box-shadow: 0 0 0 2px rgba(0,0,0,.6); pointer-events: none; z-index: 9; display: none; }
#album .ch.b { border-color: #ff9a3a; }
#album .toast { position: absolute; left: 50%; bottom: 20px; transform: translateX(-50%); background: #1b2450; border: 2px solid #ffb454; border-radius: 12px; padding: 10px 20px; font-size: 20px; z-index: 8; display: none; }
#album .sysbox { position: absolute; right: 20px; top: 92px; width: 430px; background: #0c1230; border: 2px solid #33407a; border-radius: 16px; padding: 14px; z-index: 6; display: none; flex-direction: column; gap: 8px; font-size: 17px; line-height: 1.35; }
#album .sysbox.on { display: flex; }
`;

export function createAlbumView({ stage, send: send0, calm = () => false, onOutfit = () => {} }) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const el = document.createElement('div'); el.id = 'album';
  el.innerHTML = '<div class="top"></div><div class="body"></div><canvas id="albGl" width="520" height="680"></canvas><div class="sysbox"></div><div class="modal"></div><div class="confirm"></div><div class="ch a"></div><div class="ch b"></div><div class="toast"></div><input type="file" accept="application/json,.json" style="display:none">';
  stage.appendChild(el);
  let send = send0;
  const $ = (q) => el.querySelector(q);
  const gl = $('#albGl'), fileIn = $('input[type=file]');
  let show = null, showTried = false;
  const showcase = () => { if (!showTried) { showTried = true; show = createShowcase(gl); } if (show) show.calm = calm(); return show; };

  let passengers = null;
  let cardsReady = false;
  fetch(`${ALB}bond/support.json`).then((r) => r.json()).then((d) => { loadCards(d); cardsReady = true; render(); }).catch(() => {});
  fetch(`${ALB}passengers.json`).then((r) => r.json()).then((d) => { passengers = Object.fromEntries(d.map((p) => [p.id, p])); render(); }).catch(() => { passengers = {}; });

  let save = null, writer = false, guest = false, memOnly = false, lastWritten = -1, open = false;
  let famSel = null, tab = 'mods', modSel = 'mag', ask = null, busy = false, actor = null, sel = '01', flipped = false, wside = 'A', tryOn = { rider: null, weapon: null, board: null }, gun = 'pulse', sys = false;
  let modal = null, queue = [], plan = null, state = null, txN = 0;
  const pending = new Map();   // tx → 要在結果回來（且已落盤）之後做的事

  // ---------- 存檔 ----------
  const store = { get(k) { try { return localStorage.getItem(k); } catch { memOnly = true; return null; } }, set(k, v) { try { localStorage.setItem(k, v); return true; } catch { memOnly = true; return false; } } };
  try { guest = sessionStorage.getItem('gunGuest') === '1' || new URLSearchParams(location.search).get('guest') === '1'; } catch { /* ignore */ }
  function onJoined() {
    if (guest) return send({ type: 'album', load: null });
    const raw = store.get(KEY);
    if (raw == null) return send({ type: 'album', load: null });
    let obj = null;
    try { obj = JSON.parse(raw); } catch { /* 毀損 */ }
    if (!obj || typeof obj !== 'object') { store.set(KEY_BAD, raw); toast('存檔讀不出來：原件已另外保留，可到「存檔」還原備份'); return send({ type: 'album', load: null }); }
    send({ type: 'album', load: obj });
  }
  function persist() {
    if (!save || !writer || guest) return;
    if (save.rev === lastWritten) return;
    const cur = store.get(KEY);
    if (cur && cur.length > 2) { try { const o = JSON.parse(cur); if (o.sid !== save.sid || save.rev - (o.rev || 0) >= 1 && (JSON.parse(store.get(KEY_PREV) || '{"at":0}').at || 0) < Date.now() - 600000) store.set(KEY_PREV, JSON.stringify({ at: Date.now(), save: o })); } catch { /* ignore */ } }
    if (store.set(KEY, JSON.stringify(save))) lastWritten = save.rev;
  }
  function onMessage(msg) {
    if (msg.type === 'album') {
      save = msg.save; writer = !!msg.writer;
      persist(); onOutfit(save.outfit);
      render();
    } else if (msg.type === 'albumBad') {
      const raw = store.get(KEY); if (raw) store.set(KEY_BAD, raw);
      toast(`存檔無法使用（${msg.why}）：原件已另外保留`); send({ type: 'album', load: null });
    } else if (msg.type === 'albumRes') {
      const f = pending.get(msg.tx); pending.delete(msg.tx);
      if (msg.op === 'mod') busy = false;
      if (!msg.ok) { if (WHY[msg.why]) toast(WHY[msg.why]); return render(); }
      if (msg.res?.op === 'mod' && !msg.replay) toast(`${MODS[msg.res.key].name} 升到 Lv ${msg.res.lv}`);
      if (f) f(msg.res); else if (msg.res?.op === 'draw' || msg.res?.op === 'redeem' || msg.res?.op === 'upgrade' || msg.res?.op === 'convert') result(msg.res);   // 手機送的操作：主畫面一樣播結果
      if (msg.op === 'growRoll') plan = msg.res;
      render();
    }
  }
  const rawSend = send;
  send = (m) => rawSend(m.type === 'album' && actor ? { ...m, by: actor } : m);   // 準星射中的按鈕：帶上是誰射的（伺服器只收目前操作的人）
  const money = (op, extra = {}) => { const tx = `${Date.now().toString(36)}-${++txN}`; pending.set(tx, result); send({ type: 'album', op, tx, rev: save.rev, ...extra }); };
  // 確認框：先看花費與結果，再按一次才送出；取消、切頁、換人操作、斷線都清掉，不扣東西
  function confirmBox(c) { ask = c; renderAsk(); }
  function renderAsk() {
    const C = $('.confirm'); C.classList.toggle('on', !!ask);
    if (ask) C.innerHTML = `<div class="box"><h2>${esc(ask.title)}</h2>${ask.val ? `<div class="v">${esc(ask.val)}</div>` : ''}<p>${esc(ask.text)}</p><div class="acts"><button data-act="no">取消</button><button class="go" data-act="yes">${esc(ask.yes || '確認')}</button></div></div>`;
  }
  const opSide = () => state?.album?.op || 'A';
  const me = () => state?.players?.[opSide()];
  // 六個強化方向：目前數值 → 下一級
  function modInfo(key, p) {
    const lv = p?.mods?.[key] || 0, max = lv >= MODS[key].max, cost = max ? 0 : modCost(lv), n = lv + 1;
    const pct = (l) => (l ? `−${l * 10}%` : '原間隔'), every = (t, l) => (l ? `每 ${t[l]} 次` : '無');
    let now, next, note, block = null;
    if (key === 'mag') { now = `${8 + lv} 發`; next = `${8 + n} 發`; note = '每級多 1 發，滿級可裝 11 發。只加手槍，不改特殊武器；用在五關主線與成長快線。'; }
    else if (key === 'quick') {
      const e = p?.elev;
      if (e == null) { now = lv ? `Lv ${lv}` : '原抬槍角度'; next = `少抬 ${4 * n}°`; note = '沒有收到這支手機的校正角度（滑鼠 / 鍵盤換彈本來就是立即完成）。用手機加入並校正後才能升級。'; block = 'nolift'; }
      else {
        const U = liftBase(e), a = liftAt(e, lv), b = liftAt(e, n);
        now = `抬到 ${a.toFixed(0)}°`; next = `抬到 ${b.toFixed(0)}°`;
        note = `依你的校正角度計算（校正仰角 ${e.toFixed(0)}°，放回線 ${(U - 26).toFixed(0)}°）。縮短抬槍的行程，不是固定秒數；手動換彈本來就立即完成。用在五關主線與成長快線。`;
        if (!max && b >= a) { block = 'noeffect'; note = `校正時槍口太高（仰角 ${e.toFixed(0)}°），再升級也不會更快。請把手機拿平一點、按「校正」之後再來。`; }
      }
    } else if (key === 'rate') { now = pct(lv); next = pct(n); note = '縮短武器冷卻，最低間隔 0.07 秒。'; }
    else if (key === 'dmg') { const t = [0, 4, 3, 2]; now = every(t, lv); next = every(t, n); note = '有效直擊累積達標，額外造成 1 點傷害。'; }
    else if (key === 'armor') { now = `${5 + lv} 格`; next = `${5 + n} 格`; note = '隊伍保險絲上限。雙人取較高等級，全隊共享。'; }
    else { now = lv ? `每 ${RECOVER_EVERY[lv]} 次回 1 發` : '無'; next = `每 ${RECOVER_EVERY[Math.min(3, n)]} 次回 1 發`; note = '完美側閃累積達標回 1 發，滿匣不溢出。僅限成長快線，與餘電存摺擇優（取次數少的那個）。'; }
    return { lv, max, cost, now, next, note, block };
  }

  // ---------- 動畫 / 結果 ----------
  function toast(text) { const t = $('.toast'); t.textContent = text; t.style.display = 'block'; clearTimeout(toast.h); toast.h = setTimeout(() => { t.style.display = 'none'; }, 3200); }
  function result(res) {
    if (((res.op === 'draw' && res.isNew) || res.op === 'redeem') && CARD[res.card]) famSel = CARD[res.card].family;
    if (res.op === 'draw') openModal({ kind: 'card', title: res.isNew ? `新支援卡　${CARD[res.card].name}` : `${CARD[res.card].name}（已擁有）`, sub: res.isNew ? `${CARD[res.card].lv[0]}${res.guaranteed ? '　·　保底' : ''}` : `重複卡轉成 ${res.dust} 星砂`, front: `${ALB}bond/${res.card}.svg`, back: `${ALB}ui/ticket.svg`, fx: res.isNew ? 'draw' : 'rank' });
    else if (res.op === 'redeem') openModal({ kind: 'card', title: `兌換　${CARD[res.card].name}`, sub: CARD[res.card].lv[0], front: `${ALB}bond/${res.card}.svg`, back: `${ALB}ui/ticket.svg`, fx: 'draw' });
    else if (res.op === 'upgrade') openModal({ kind: 'card', title: `${CARD[res.card].name}　升到 ${ROMAN[res.lv]} 級`, sub: CARD[res.card].lv[res.lv - 1], front: `${ALB}bond/${res.card}.svg`, back: `${ALB}ui/ticket.svg`, fx: 'rank' });
    else if (res.op === 'convert') toast(`回程券換成 ${res.dust} 星砂`);
  }
  function openModal(m) {
    modal = { side: 'front', flat: true, ...m }; flipped = false;
    renderModal();
    const sc = !calm() && showcase();
    if (!sc) return;                                                            // 低動態：直接顯示結果
    place('modal');
    sc.ticket({ front: m.front, back: m.back, fx: m.fx, printer: m.kind === 'ticket' }).then((ok) => { if (!modal || modal !== lastModal) return; modal.flat = !ok; if (!ok) gl.style.display = 'none'; renderModal(); });
  }
  let lastModal = null;
  function renderModal() {
    const M = $('.modal'); lastModal = modal;
    M.classList.toggle('on', !!modal);
    if (!modal) { if ((tab === 'wardrobe' || tab === 'mods') && open) preview(); else { gl.style.display = 'none'; show?.stop(); } return; }
    const more = queue.length ? `<button data-act="next">下一張（還有 ${queue.length} 張）</button><button data-act="takeall">全部收下</button>` : '';
    M.innerHTML = `${modal.flat ? `<div class="flat flip ${modal.side === 'back' ? 'back' : ''}"><div class="in"><img src="${modal.front}"><img class="b" src="${modal.back}"></div></div>` : ''}
      <h2>${esc(modal.title)}</h2><p>${esc(modal.side === 'back' && modal.backText ? modal.backText : modal.sub || '')}</p>
      <div class="acts">${modal.kind === 'ticket' ? `<button data-act="mflip">${modal.side === 'back' ? '看正面' : '翻到背面'}</button>` : ''}${more}<button class="go" data-act="mclose">收下</button></div>`;
  }
  function closeModal(then) {
    const done = () => { modal = null; renderModal(); render(); then?.(); };
    if (show && show.kind === 'ticket' && !modal?.flat && !calm()) show.file(done); else done();
  }
  // 新票：只播第一張的出票動畫，其餘在同一個畫面往下看，或全部收下
  function revealTicket(id) {
    const p = passengers?.[id]; if (!p) return;
    sel = id; send({ type: 'album', op: 'read', id });
    openModal({ kind: 'ticket', title: `${id}　${p.name}　${p.role}`, sub: `入冊　+1 回程券　+10 星砂　·　${p.unlock}`, backText: p.story, front: `${ALB}front/${id}.svg`, back: `${ALB}back/${id}.svg`, fx: 'stamp' });
  }
  function place(where) {                                                       // 展示用的畫布：衣櫃在右邊，出票在正中間
    gl.style.display = 'block'; gl.style.zIndex = where === 'modal' ? 6 : 1;
    if (where === 'modal') { gl.style.left = '540px'; gl.style.top = '6px'; gl.style.right = ''; } else if (where === 'left') { gl.style.left = '20px'; gl.style.right = ''; gl.style.top = '86px'; } else { gl.style.left = ''; gl.style.right = '20px'; gl.style.top = '100px'; }
  }
  function preview() {
    const sc = showcase(); if (!sc) return;
    if (tab === 'mods') { place('left'); sc.rider({ side: opSide(), ...(save.outfit[opSide()] || {}), gun: 'pulse' }); return; }   // 強化頁：左邊展示操作者現在的裝備
    place('wardrobe');
    sc.rider({ side: wside, ...tryOn, gun });
  }

  // ---------- 畫面 ----------
  const W = () => {                                                             // 與伺服器同一套開放規則（這裡只用來顯示缺額）
    const has = new Set(save.tickets), out = {};
    SUITS.slice(0, 5).forEach((id, k) => { const ids = IDS.slice(k * 5, k * 5 + 5), n = ids.filter((x) => has.has(x)).length; out[id] = { n, ids, board: n >= 2, weapon: n >= 3, rider: n >= 5, need: { board: 2 - n, weapon: 3 - n, rider: 5 - n } }; });
    const n = has.size, k = has.has('27');
    out.dawn = { n, ids: ['27', '26'], board: k, weapon: k && n >= 15, rider: n >= 27, need: { board: k ? 0 : 1, weapon: Math.max(k ? 0 : 1, 15 - n), rider: 27 - n }, dawn: true, k };
    return out;
  };
  const needText = (s, part, w) => (s === 'dawn' ? (part === 'board' ? '拿到第 27 張票' : part === 'weapon' ? (w.k ? `再 ${15 - w.n} 張（任意 15 張）` : '要第 27 張票，共 15 張') : `集滿全簿（還差 ${27 - w.n} 張）`) : `${STATION[SUITS.indexOf(s)]}再 ${w.need[part]} 位`);
  function render() {
    if (!open || !save || !passengers || !cardsReady) return;
    el.classList.toggle('calm', calm());
    const ro = !writer;
    const badge = guest ? ['訪客模式：這一次不會存檔', 1] : ro ? ['唯讀：由另一個螢幕負責存檔', 1] : memOnly ? ['這個瀏覽器不能儲存：本次只存在記憶體', 1] : ['此螢幕共用存檔（兩位玩家一起收集）', 0];
    const A = state?.album || {}, P = state?.players || {};
    const who = ['A', 'B'].map((s) => `<span class="${A.op === s ? 'op' : ''} ${P[s]?.connected ? '' : 'off'}">${A.op === s ? '▶ ' : ''}${s}　零件 ${P[s]?.parts ?? 0}</span>`).join('')
      + (A.ask ? `<button class="warn" data-act="give">${A.ask} 想接手：交給 ${A.ask}</button><button data-act="keep">不換</button>` : (P.A?.connected && P.B?.connected ? `<button data-act="take" data-any="1">換 ${A.op === 'A' ? 'B' : 'A'} 操作</button>` : ''));
    $('.top').innerHTML = `<h1>整備車庫</h1>
      ${[['mods', '強化改裝'], ['wardrobe', '換裝'], ['station', '抽卡與支援'], ['book', '乘客簿']].map(([k, n]) => `<button class="tab ${tab === k ? 'on' : ''}" data-act="tab:${k}">${n}${k === 'book' && save.unread.length ? ` ●${save.unread.length}` : ''}</button>`).join('')}
      <div class="who">${who}</div>
      <div class="res"><img src="${ALB}ui/pass.svg" alt="回程券">${save.pass}<img src="${ALB}ui/dust.svg" alt="星砂" style="margin-left:10px">${save.dust}</div>
      <div class="badge ${badge[1] ? 'warn' : ''}">${badge[0]}</div>
      <button data-act="sys">存檔</button><button class="go" data-act="close">‹ 首頁</button>`;
    $('.sysbox').classList.toggle('on', sys);
    if (sys) $('.sysbox').innerHTML = `<b>存檔在這台螢幕的瀏覽器裡</b><span>收集 ${save.tickets.length}／27　·　修訂 ${save.rev}</span>
      <button data-act="export">匯出備份檔</button><button data-act="import" ${ro ? 'disabled' : ''}>匯入備份檔</button>
      <button data-act="restore" ${ro || !store.get(KEY_PREV) ? 'disabled' : ''}>還原上一份自動備份</button>
      <button data-act="guest" class="warn">${guest ? '離開訪客模式（重新整理）' : '訪客模式（公用螢幕：不存檔）'}</button>
      <span style="color:#aab4e6">跨裝置同步要等有帳號的版本；換螢幕請用匯出 / 匯入。</span>`;
    const body = $('.body');
    if (tab === 'mods') body.innerHTML = modsHtml();
    else if (tab === 'book') body.innerHTML = bookHtml();
    else if (tab === 'wardrobe') body.innerHTML = wardrobeHtml();
    else body.innerHTML = stationHtml();
    renderAsk();
    if (!modal) { if (tab === 'wardrobe' || tab === 'mods') preview(); else { gl.style.display = 'none'; show?.stop(); } }
  }
  function modsHtml() {
    const s = opSide(), p = me() || {}, parts = p.parts || 0, I = modInfo(modSel, p), fit = save.outfit[s] || {};
    const rows = MOD_KEYS.map((k) => { const i = modInfo(k, p); return `<button class="mod ${modSel === k ? 'sel' : ''}" data-act="mod:${k}"><span><b>${MODS[k].name}</b><small>${MODS[k].sub}　·　${i.now}</small></span><span class="lv">Lv ${i.lv} / 3</span></button>`; }).join('');
    const short = !I.max && parts < I.cost;
    const routes = ROUTES.map(([n, ks]) => `<b>${n}</b> ${ks.map((k) => MODS[k].name).join('＋')}`).join('　');
    const btn = I.max ? '<button class="big" disabled>已經滿級</button>'
      : `<button class="big go" data-act="buy:${modSel}" ${short || I.block ? 'disabled' : ''}>升級　−${I.cost} 零件</button>`;
    return `<div class="bayname"><b style="font-size:22px;color:#fff">${SIDE_NAME[s]}${p.name ? `　${esc(p.name)}` : ''}</b><br>角色 ${fit.rider ? SUIT[fit.rider] : '原裝'} ／ 武器 ${fit.weapon ? SUIT[fit.weapon] : '原裝'} ／ 磁浮板 ${fit.board ? SUIT[fit.board] : '原裝'}</div>
      <div class="mods"><h3>機甲改裝<small>本房間有效 · 各人各自升級</small></h3>${rows}</div>
      <div class="panel"><h3>${I.max ? '已滿級' : '下一級'} / ${MODS[modSel].name}</h3>
        <div class="bigval">${I.max ? I.now : `${I.now} → ${I.next}`}</div><span>${I.note}</span>
        <span class="muted">目前 Lv ${I.lv} / 3　·　每級花 1、2、3 個零件</span>
        <h3>可用零件　${parts}</h3>
        ${I.max ? '' : `<span>升級後剩餘　<b>${Math.max(0, parts - I.cost)}</b> 零件</span>`}
        ${short ? `<span class="warn">零件不夠（還差 ${I.cost - parts}）。每局結束依成績發零件。</span>` : ''}${I.block && !I.max ? '<span class="warn">這一項現在升了沒有效果，先不賣。</span>' : ''}
        ${btn}
        <span class="route" style="margin-top:auto">建議路線（只是建議，不會自動花）<br>${routes}</span>
        <span class="muted">零件與改裝等級只在這個房間有效；回主選單會保留，新房間重新開始。票、支援卡、衣櫃是永久收藏。</span></div>`;
  }
  function bookHtml() {
    const has = new Set(save.tickets), w = W(), ro = !writer;
    const tk = (id) => {
      const p = passengers[id], own = has.has(id);
      return `<button class="tk ${own ? '' : 'lock'} ${sel === id ? 'sel' : ''}" data-act="sel:${id}"><img src="${own ? `${ALB}portrait/${id}.svg` : `${ALB}ui/unknown.svg`}" alt="">
        <span>${own ? `<b>${esc(p.name)}</b>${esc(p.role)}` : `<b>${id}　？</b>${esc(p.unlock)}`}</span>${save.unread.includes(id) ? '<i class="dot"></i>' : ''}${save.pins.includes(id) ? '<i class="pin">📌 已釘選</i>' : ''}</button>`;
    };
    const rows = STATION.map((name, k) => { const s = SUITS[k], ids = IDS.slice(k * 5, k * 5 + 5); return `<div class="row"><div class="lab">${name}<small>${w[s].n}／5　${SUIT[s]}</small></div>${ids.map(tk).join('')}</div>`; }).join('');
    const all = has.size >= 27;
    const last = `<div class="row"><div class="lab">終點<small>${has.size}／27</small></div>${tk('26')}${tk('27')}<div class="cover">${all ? `<img src="${ALB}ui/group.svg" alt="全車合照">` : `集滿 27 位，全車合照會出現在這裡（還差 ${27 - has.size} 位）`}</div></div>`;
    const p = passengers[sel], own = has.has(sel), k = Math.min(4, Math.floor((Number(sel) - 1) / 5)), stn = Number(sel) > 25 ? null : SUITS[k];
    const side = `<div class="side"><div class="flip ${flipped && own ? 'back' : ''}"><div class="in"><img src="${own ? `${ALB}front/${sel}.svg` : `${ALB}ui/unknown.svg`}"><img class="b" src="${own ? `${ALB}back/${sel}.svg` : `${ALB}ui/ticket.svg`}"></div></div>
      ${own ? `<h2>${esc(p.name)}</h2><div class="muted">${esc(p.role)}　·　${esc(p.zone)}　·　${esc(p.item)}</div><div class="story">${esc(flipped ? p.story : p.unlock)}</div>`
        : `<h2>${sel}　還沒上車</h2><div class="muted">${esc(p.zone)}</div><div class="story">解鎖條件：${esc(p.unlock)}${stn ? `<br>這一站目前 ${w[stn].n}／5 位` : ''}</div>`}
      <div class="acts">${own ? `<button data-act="flip">${flipped ? '看正面' : '翻到背面讀故事'}</button>` : `<button data-act="pin:${sel}" ${ro ? 'disabled' : ''}>${save.pins.includes(sel) ? '取消釘選' : '📌 釘成下一局的目標'}</button>`}
      ${save.unread.length ? `<button data-act="readall" ${ro ? 'disabled' : ''}>全部收下（${save.unread.length}）</button>` : ''}</div></div>`;
    return `<div class="rows">${rows}${last}</div>${side}`;
  }
  function wardrobeHtml() {
    const w = W(), fit = save.outfit[wside], ro = !writer;
    const cell = (s, part) => {
      const okk = s == null || w[s][part], eq = (fit[part] ?? null) === s, tr = (tryOn[part] ?? null) === s;
      return `<td><button class="cell ${eq ? 'eq' : ''} ${tr ? 'try' : ''}" data-act="wear:${part}:${s ?? ''}">${eq ? '✔ 穿著中' : okk ? (s == null ? '恢復原裝' : '可以穿') : '🔒 試穿'}<small>${okk ? (tr && !eq ? '點一下穿上' : '') : needText(s, part, w[s])}</small></button></td>`;
    };
    const row = (s) => `<tr><td class="suitlab">${s ? SUIT[s] : '原裝'}<small>${s ? (s === 'dawn' ? `全簿 ${w.dawn.n}／27` : `${STATION[SUITS.indexOf(s)]} ${w[s].n}／5`) : '藍 / 橘 維修員'}</small></td>${['board', 'weapon', 'rider'].map((p) => cell(s, p)).join('')}${s && !(w[s].board && w[s].weapon && w[s].rider) ? `<td><button data-act="miss:${s}" style="font-size:16px;padding:8px 10px">看缺哪幾位</button></td>` : '<td></td>'}</tr>`;
    const lockTry = ['rider', 'weapon', 'board'].filter((p) => tryOn[p] && !w[tryOn[p]][p]);
    return `<div style="position:absolute;left:0;top:0;width:1040px">
      <div style="display:flex;gap:10px;align-items:center;margin-bottom:6px"><b style="font-size:24px">替誰換裝</b><button class="${wside === 'A' ? 'on' : ''}" data-act="wside:A">藍槍手</button><button class="${wside === 'B' ? 'on' : ''}" data-act="wside:B">橘槍手</button>
        <span style="color:#aab4e6;font-size:17px">三件可以混搭；外觀不影響命中、傷害與判定${ro ? '（唯讀）' : ''}</span></div>
      <table><tr><th></th><th>${PART.board}</th><th>${PART.weapon}</th><th>${PART.rider}</th><th></th></tr>${row(null)}${SUITS.map(row).join('')}</table>
      <div style="display:flex;gap:6px;align-items:center;margin-top:8px;flex-wrap:wrap"><span style="color:#aab4e6;font-size:17px">展示的槍</span>${Object.entries(GUNS).map(([k, n]) => `<button class="${gun === k ? 'on' : ''}" data-act="gun:${k}" style="padding:6px 12px;font-size:17px">${n}</button>`).join('')}</div></div>
      <div class="showcap">${wside === 'A' ? '藍槍手' : '橘槍手'}　${['rider', 'weapon', 'board'].map((p) => `${PART[p]}：${tryOn[p] ? SUIT[tryOn[p]] : '原裝'}`).join('　')}${lockTry.length ? '<br><span style="color:#ffb454">試穿中（還沒開放的不會帶進遊戲）</span>' : ''}</div>`;
  }
  // 這一班用不用得到這張卡（plan = 已經抽好的班次；沒抽就不提示）
  function unused(c) {
    const N = NEED[c]; if (!plan || !N) return null;
    if (N.lv) return plan.zones.includes(N.lv) || (!N.zoneOnly && plan.boss === N.lv) ? null : `本班沒有${N.text}：這張用不到`;
    const got = plan.zones.some((lv) => (N.weapon === 'twin' && lv === 4) || (levelOf(lv).drops || []).some((d) => d.at <= EXPRESS.zoneSec - 8 && (d.weapon === N.weapon || d.choice?.includes(N.weapon))));
    return got ? null : `本班三區沒有${N.text}掉落：可能用不到`;
  }
  function stationHtml() {
    const all = Object.keys(CARD), openSt = save.tickets.includes('02'), ro = !writer, miss = all.filter((c) => !(save.cards[c] > 0)), full = !miss.length;
    const slots = save.tickets.length >= 10 ? 2 : 1, guar = save.pity >= 2;
    const fam = FAMS.includes(famSel) ? famSel : FAMS[0], ids = famIds(fam), fmiss = ids.filter((c) => !(save.cards[c] > 0));
    const pct = (n) => `${(100 / n).toFixed(1)}%`;
    const tabs = FAMS.map((f) => { const n = famIds(f).filter((c) => save.cards[c] > 0).length; return `<button class="${f === fam ? 'on' : ''}" data-act="fam:${f}">${f}　${n}／5</button>`; }).join('');
    const cards = ids.map((c) => {
      const lv = save.cards[c] || 0, C = CARD[c], si = save.slots.indexOf(c), warn = unused(c);
      const odds = lv ? (full || guar ? '' : `全池 ${pct(all.length)}（重複 → 20 砂）`) : `全池 ${pct(guar ? miss.length : all.length)}　·　定向 ${pct(fmiss.length)}`;
      const btn = lv === 0 ? `<button data-act="redeem:${c}" ${ro || !openSt || save.dust < COST.redeem ? 'disabled' : ''}>80 砂指定兌換</button>`
        : `${lv < 3 ? `<button data-act="up:${c}" ${ro || save.dust < COST.up[lv] ? 'disabled' : ''}>升 ${ROMAN[lv + 1]} 級　${COST.up[lv]} 砂</button>` : '<span class="now">已滿級</span>'}
           ${si >= 0 ? `<button class="on" data-act="unslot:${si}" ${ro ? 'disabled' : ''}>卸下（槽 ${si + 1}）</button>` : `<button data-act="slot:${c}" ${ro ? 'disabled' : ''}>裝備</button>`}`;
      return `<div class="sc ${lv ? '' : 'none'} ${si >= 0 ? 'in' : ''}"><img src="${ALB}bond/${c}.svg" alt=""><b>${esc(C.name)}　${lv ? ROMAN[lv] : '未取得'}</b>
        <span>${esc(C.desc)}</span>
        <span class="lvs">${C.values.map((v, i) => `<i class="${lv === i + 1 ? 'now' : ''}">${ROMAN[i + 1]} ${esc(v)}</i>`).join('')}<small>${esc(C.unit)}</small></span>
        ${C.note ? `<span class="muted">${C.note}</span>` : ''}${warn ? `<b class="warn">${warn}</b>` : ''}<span class="muted">${odds}</span><div class="b">${btn}</div></div>`;
    }).join('');
    const one = (list) => (list.length === 1 ? `直接取得「${CARD[list[0]].name}」` : `${list.length} 張缺卡各 ${pct(list.length)}`);
    const draw = !openSt ? '<span class="muted">通過雨棚夜市（拿到魚丸攤主的票）才會開支援站。</span>'
      : full ? `<span>30 張都有了：抽卡已關閉。回程券可以直接換星砂。</span><button class="big" data-act="convert" ${ro || save.pass < 1 ? 'disabled' : ''}>1 券換 20 星砂</button>`
        : `<span><b>全池</b>　${guar ? `保底：必出新卡，${one(miss)}` : `30 張各 ${pct(all.length)}；抽到已有的換 20 砂`}</span>
           <span class="muted">${guar ? '這一抽只從缺卡裡抽' : `再連續 ${2 - save.pity} 次重複，下一抽必出新卡`}</span>
           <button class="big go" data-act="draw" ${ro || save.pass < 1 ? 'disabled' : ''}>全池抽一張（1 回程券）</button>
           <span><b>定向・${fam}</b>　${fmiss.length ? `必出新卡，${one(fmiss)}` : '這個系列已經集滿'}</span>
           <button class="big" data-act="aim:${fam}" ${ro || save.pass < 2 || !fmiss.length ? 'disabled' : ''}>定向抽「${fam}」（2 回程券）</button>`;
    const slotRow = [0, 1].map((i) => (i >= slots ? `<span class="muted">槽 2：收藏滿 10 位才開（目前 ${save.tickets.length}）</span>` : `<span>槽 ${i + 1}：<b>${save.slots[i] ? `${CARD[save.slots[i]].name} ${ROMAN[save.cards[save.slots[i]]]}` : '空'}</b></span>`)).join('');
    const exOpen = !!state?.expressOpen;
    const zone = (n) => STATION[n - 1];
    const growBox = !exOpen ? '<span class="muted">五關全破、解鎖夜班快線之後才能出發。</span>'
      : plan ? `<span>這一班：<b>${plan.zones.map(zone).join(' → ')}</b><br>首領：<b>${['', '吞街者', '逆潮魟', '驗票鉗', '千眼調度長', '零時星盤'][plan.boss]}</b></span><span class="muted">可以先換卡再出發（免費）。</span>
          <div style="display:flex;gap:8px"><button data-act="groll">重抽班次</button><button class="go big" style="flex:1" data-act="ggo">出發・成長</button></div>`
        : '<button class="big" data-act="groll">抽一班（先看三區與首領）</button>';
    return `<div class="fams"><b>持有 ${all.length - miss.length}／${all.length}</b>${tabs}</div><div class="cards">${cards}</div><div class="panel">
      <h3>永久抽卡</h3><span class="muted">只用遊戲裡拿到的回程券；沒有付費或限時，機率就是這裡寫的。</span>${draw}
      <h3>支援槽（全隊共用）</h3>${slotRow}
      <h3>夜班快線・成長</h3><span class="muted">支援卡只在這個模式生效；成績另外記，不蓋標準快線。最佳 ${save.bestGrow || 0}</span>${growBox}</div>`;
  }

  // ---------- 操作 ----------
  function act(a) {
    if (!save) return;
    const [k, v, v2] = a.split(':');
    if (modal && !['mflip', 'mclose', 'next', 'takeall'].includes(k)) return;
    if (ask && !['yes', 'no', 'tab', 'close'].includes(k)) return;              // 確認框開著：只收確認 / 取消；切頁、回首頁會清掉它
    switch (k) {
      case 'tab': tab = v; sys = false; ask = null; break;                       // 切頁清空確認框
      case 'no': ask = null; break;
      case 'yes': { const go = ask.go; ask = null; renderAsk(); go(); return; }
      case 'mod': modSel = v; break;
      case 'buy': {
        const p = me(), I = modInfo(v, p);
        if (busy || I.max || I.block || (p?.parts || 0) < I.cost) { toast(I.max ? WHY.max : I.block ? WHY[I.block] : WHY.parts); break; }
        confirmBox({ title: `升級確認　${MODS[v].name} Lv ${I.lv + 1}`, val: `${I.now} → ${I.next}`, text: `${SIDE_NAME[opSide()]} 花費 ${I.cost} 零件，剩餘 ${p.parts - I.cost}。`, yes: '確認升級',
          go: () => { busy = true; send({ type: 'album', op: 'mod', key: v, lv: I.lv, tx: `m${Date.now().toString(36)}-${++txN}` }); setTimeout(() => { busy = false; }, 3000); } });
        return;
      }
      case 'take': send({ type: 'album', op: 'take', by: actor || (opSide() === 'A' ? 'B' : 'A') }); return;
      case 'give': send({ type: 'album', op: 'give' }); return;
      case 'keep': send({ type: 'album', op: 'keep' }); return;
      case 'close': send({ type: 'album', op: 'close' }); return;
      case 'sys': sys = !sys; break;
      case 'sel': sel = v; flipped = false; if (save.unread.includes(v)) { revealTicket(v); return; } break;
      case 'flip': flipped = !flipped; break;
      case 'pin': send({ type: 'album', op: 'pin', id: v }); return;
      case 'readall': send({ type: 'album', op: 'read', all: true }); return;
      case 'mflip': modal.side = modal.side === 'front' ? 'back' : 'front'; if (!modal.flat) show?.flip(); renderModal(); return;
      case 'mclose': closeModal(); return;
      case 'next': { const id = queue.shift(); closeModal(() => revealNoAnim(id)); return; }
      case 'takeall': queue = []; send({ type: 'album', op: 'read', all: true }); closeModal(); return;
      case 'wside': wside = v; tryOn = { ...save.outfit[wside] }; break;
      case 'gun': gun = v; break;
      case 'wear': {
        const s = v2 || null, ok = s == null || W()[s][v];
        tryOn[v] = s;
        if (ok && (save.outfit[wside][v] ?? null) !== s) send({ type: 'album', op: 'outfit', side: wside, part: v, suit: s });
        break;
      }
      case 'miss': { const w = W()[v], id = (v === 'dawn' ? IDS : w.ids).find((x) => !save.tickets.includes(x)); if (id) { tab = 'book'; sel = id; flipped = false; } break; }
      case 'fam': famSel = v; break;
      case 'aim': { const fm = famIds(v).filter((c) => !(save.cards[c] > 0)); confirmBox({ title: `定向抽「${v}」`, val: '−2 回程券', text: `剩餘 ${save.pass - 2} 張回程券。必出新卡：${fm.length === 1 ? `直接取得「${CARD[fm[0]].name}」` : `${fm.length} 張缺卡各 ${(100 / fm.length).toFixed(1)}%`}。`, yes: '確認抽卡', go: () => money('draw', { family: v }) }); return; }
      case 'draw': confirmBox({ title: '全池抽一張支援卡', val: '−1 回程券', text: `剩餘 ${save.pass - 1} 張回程券。${save.pity >= 2 ? '這一抽必出新卡。' : '重複卡會換成 20 星砂。'}`, yes: '確認抽卡', go: () => money('draw') }); return;
      case 'convert': confirmBox({ title: '回程券換星砂', val: '1 券 → 20 星砂', text: `剩餘 ${save.pass - 1} 張回程券。`, yes: '確認兌換', go: () => money('convert') }); return;
      case 'redeem': confirmBox({ title: `指定兌換　${CARD[v].name}`, val: `−${COST.redeem} 星砂`, text: `剩餘 ${save.dust - COST.redeem} 星砂。${CARD[v].lv[0]}`, yes: '確認兌換', go: () => money('redeem', { card: v }) }); return;
      case 'up': { const lv = save.cards[v] || 0; confirmBox({ title: `${CARD[v].name}　升到 ${ROMAN[lv + 1]} 級`, val: `−${COST.up[lv]} 星砂`, text: `剩餘 ${save.dust - COST.up[lv]} 星砂。${CARD[v].lv[lv]}`, yes: '確認升級', go: () => money('upgrade', { card: v }) }); return; }
      case 'slot': { const n = save.tickets.length >= 10 ? 2 : 1, i = save.slots.slice(0, n).indexOf(null); send({ type: 'album', op: 'slot', i: i < 0 ? 0 : i, card: v }); return; }
      case 'unslot': send({ type: 'album', op: 'slot', i: Number(v), card: null }); return;
      case 'groll': send({ type: 'album', op: 'growRoll' }); return;
      case 'ggo': send({ type: 'album', op: 'growGo' }); return;
      case 'export': { const a2 = document.createElement('a'); a2.href = URL.createObjectURL(new Blob([JSON.stringify(save, null, 1)], { type: 'application/json' })); a2.download = `last-train-album-${save.tickets.length}.json`; a2.click(); toast('已匯出備份檔'); return; }
      case 'import': fileIn.click(); return;
      case 'restore': { try { const o = JSON.parse(store.get(KEY_PREV)); if (o?.save) { send({ type: 'album', load: o.save, force: true }); toast('已還原上一份自動備份'); } } catch { toast('沒有可用的備份'); } return; }
      case 'guest': { try { if (guest) sessionStorage.removeItem('gunGuest'); else sessionStorage.setItem('gunGuest', '1'); } catch { /* ignore */ } const u = new URL(location.href); u.searchParams.delete('guest'); location.href = u; return; }
    }
    render();
  }
  function revealNoAnim(id) {                                                  // 第二張以後：不再播出票，直接看票
    const p = passengers?.[id]; if (!p) return;
    sel = id; send({ type: 'album', op: 'read', id });
    modal = { kind: 'ticket', flat: true, side: 'front', title: `${id}　${p.name}　${p.role}`, sub: `入冊　+1 回程券　+10 星砂　·　${p.unlock}`, backText: p.story, front: `${ALB}front/${id}.svg`, back: `${ALB}back/${id}.svg` };
    gl.style.display = 'none'; show?.stop(); renderModal();
  }
  fileIn.addEventListener('change', async () => {
    const f = fileIn.files[0]; fileIn.value = '';
    if (!f) return;
    try { const o = JSON.parse(await f.text()); if (!o || typeof o !== 'object' || !Array.isArray(o.tickets)) throw new Error('x'); send({ type: 'album', load: o, force: true }); toast('已匯入備份檔'); } catch { toast('這個檔案不是乘客簿的備份'); }
  });
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) { e.stopPropagation(); act(b.dataset.act); } });

  function setOpen(on, s) {
    if (on === open) return;
    open = on; el.classList.toggle('on', on);
    if (!on) { modal = null; queue = []; sys = false; ask = null; busy = false; $('.confirm').classList.remove('on'); $('.modal').classList.remove('on'); gl.style.display = 'none'; show?.stop(); return; }
    tab = 'mods'; wside = s?.album?.op || 'A';                                   // 每次進來先到強化改裝；換裝預設替操作的人換
    if (save) tryOn = { ...save.outfit[wside] };
    plan = s?.album?.grow || null;
    render();                                                                    // 新票不自動翻：乘客簿分頁上有未讀數，點紅點那張才出票
  }
  return {
    onJoined, onMessage,
    sync(s) { const was = state; state = s; if (s.album) {
      if (open && was && (was.album?.op !== s.album.op || was.album?.ask !== s.album.ask || ['A', 'B'].some((k) => was.players[k].parts !== s.players[k].parts || was.players[k].connected !== s.players[k].connected || was.players[k].elev !== s.players[k].elev || JSON.stringify(was.players[k].mods) !== JSON.stringify(s.players[k].mods)))) { if (was.album?.op !== s.album.op) ask = null; render(); } if (open && s.album.grow !== undefined && JSON.stringify(s.album.grow) !== JSON.stringify(plan)) { plan = s.album.grow; render(); } setOpen(!!s.album.open, s); } },
    nav(cmd) { if (!open) return; if (cmd === 'cancel') { ask = null; busy = false; render(); return; } if (cmd.startsWith('tab:')) act(cmd); else if (['close', 'mclose', 'mflip', 'next', 'takeall', 'no'].includes(cmd)) { const b = el.querySelector(`[data-act="${cmd}"]`); if (b && !b.disabled) act(cmd); } },
    // 體感 / 手機的一槍：x、y 是舞台座標（1600×900）
    shot(x, y, side) {
      if (!open) return;
      const r = stage.getBoundingClientRect(), k = r.width / 1600;
      const hit = document.elementFromPoint(r.left + x * k, r.top + y * k)?.closest?.('#album [data-act]');
      if (!hit || hit.disabled) return;
      if (side && side !== opSide() && !hit.dataset.any) { toast(`現在由 ${opSide()} 操作：射右上的「換 ${side} 操作」請求接手`); return; }   // 另一位的準星只能請求接手
      actor = side || null;
      try { act(hit.dataset.act); } finally { actor = null; }
    },
    aim(side, x, y, on) { const c = $(side === 'A' ? '.ch.a' : '.ch.b'); c.style.display = open && on ? 'block' : 'none'; c.style.left = `${x}px`; c.style.top = `${y}px`; },
    get open() { return open; }, get save() { return save; }, get guest() { return guest; },
  };
}
