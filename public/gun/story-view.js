// 《末班車》劇情過場的影片覆層（只在主畫面）。伺服器決定播哪一支、從哪一秒起、誰同意略過；這裡負責載入、對時、
// 自動播放被擋時靜音重試、載入失敗回報（伺服器就回到原本的尾聲），以及只預載下一支可能用到的影片。
const ROOT = '/assets/gun/market3d/story/';
export const STORY_TITLE = {
  '00-depart-solo': '開場　星孔車票', '00-depart-duo': '開場　星孔車票', '01-skiff': '回收艙裡的送電艇',
  '02-charge-0': '零電　扳下手動閥', '02-charge-1': '送電　一格', '02-charge-2': '送電　兩格', '02-charge-3': '送電　滿格',
  '03-passengers': '車窗裡的乘客', '04-echo': '核准 27 人　目的地空白', '05-home-solo': '終點站　家', '05-home-duo': '終點站　家',
};
const LOAD_TIMEOUT = 7000;

export function createStoryView({ stage, send, calm, setSfxMuted }) {
  const box = document.createElement('div');
  box.id = 'story';
  box.style.cssText = 'position:absolute;inset:0;z-index:40;background:#000;display:none;';
  // 保留 16:9 全畫面（contain），不裁到上下字幕；行動瀏覽器內嵌播放
  box.innerHTML = '<video playsinline webkit-playsinline preload="auto" style="position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000"></video>'
    + '<div id="storyCap" style="position:absolute;left:0;right:0;top:36px;text-align:center;font-size:34px;font-weight:900;color:#ffe5ae;text-shadow:0 2px 8px #000;display:none"></div>'
    + '<button id="storyTap" style="position:absolute;inset:0;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.6);border:0;color:#ffe5ae;font-size:44px;font-weight:900;cursor:pointer">▶ 點一下播放　·　或在手機按「略過」</button>'
    + '<div id="storyBar" style="position:absolute;right:28px;bottom:22px;display:flex;gap:14px;align-items:center;font-size:20px;color:rgba(255,255,255,.82);text-shadow:0 1px 4px #000">'
    + '<button id="storySound" style="display:none;font-size:20px;font-weight:800;padding:8px 14px;border-radius:12px;border:2px solid #ffe5ae;background:rgba(10,14,30,.8);color:#ffe5ae;cursor:pointer">🔇 開聲</button>'
    + '<span id="storySkip"></span></div>';
  stage.appendChild(box);
  const video = box.querySelector('video'), cap = box.querySelector('#storyCap'), soundBtn = box.querySelector('#storySound'), skipEl = box.querySelector('#storySkip');
  const tap = box.querySelector('#storyTap');
  tap.addEventListener('click', (e) => { e.stopPropagation(); tap.style.display = 'none'; video.muted = wantMuted; video.play().then(showSound, () => { video.muted = true; video.play().then(showSound, () => { tap.style.display = 'flex'; }); }); });
  let cur = null, timer = null, frozen = false, last = null, preEl = null, preKey = null;
  const failed = new Set();
  let wantMuted = false;
  try { wantMuted = localStorage.getItem('gunStoryMute') === '1'; } catch { /* 沒有儲存空間也能播 */ }
  const stats = { opened: 0, failed: 0, mutedRetry: 0, seeks: 0, blocked: 0 };

  const showSound = () => { soundBtn.style.display = video.muted ? 'inline-block' : 'none'; };
  soundBtn.addEventListener('click', (e) => {
    e.stopPropagation(); video.muted = false; wantMuted = false;
    try { localStorage.setItem('gunStoryMute', '0'); } catch { /* ignore */ }
    video.play().catch(() => { video.muted = true; }).finally(showSound);
  });
  function fail(st, why) {
    if (!cur || cur.id !== st.id) return;
    failed.add(st.id); stats.failed++; last = { run: st.run, ev: st.ev, why };
    close(); send({ type: 'story', fail: true, id: st.id, why });
  }
  function start() {
    // 先照偏好播；被瀏覽器擋下就靜音重試並露出「開聲」鍵；還是不行就回報失敗（手機上仍可略過）
    video.muted = wantMuted;
    const st = cur;
    video.play().then(showSound, () => {
      if (cur !== st) return;
      stats.mutedRetry++; video.muted = true;
      video.play().then(showSound, () => { if (cur === st) { stats.blocked++; tap.style.display = 'flex'; } });   // 連靜音都不給播：留一顆播放鍵（點一下就算使用者操作），手機也能直接略過
    });
  }
  function open(st) {
    if (cur) close();
    cur = { id: st.id, key: st.key, ev: st.ev, run: st.run, fix: 0 }; frozen = false; stats.opened++;
    box.style.display = 'block'; tap.style.display = 'none'; setSfxMuted(true);
    cap.textContent = STORY_TITLE[st.key] || '';
    if (preKey === st.key && preEl) { preEl.removeAttribute('src'); preEl.load(); preKey = null; }   // 讓出預載的連線，快取照用
    video.src = ROOT + st.key + '.mp4';
    const c = cur;
    video.onerror = () => fail(c, 'error');
    video.onloadedmetadata = () => { if (cur !== c) return; try { video.currentTime = Math.min(Math.max(0, st.at), Math.max(0, st.dur - 0.2)); } catch { /* ignore */ } };
    clearTimeout(timer);
    timer = setTimeout(() => { if (cur === c && video.readyState < 2) fail(c, 'timeout'); }, LOAD_TIMEOUT);   // 弱網：載不動就回原本的尾聲
    if (calm()) { cap.style.display = 'block'; video.muted = true; video.onseeked = () => { frozen = true; }; video.onloadedmetadata = () => { try { video.currentTime = st.dur * 0.55; } catch { /* ignore */ } }; video.load(); }   // 低動態：定格 + 文字
    else { cap.style.display = 'none'; start(); }
  }
  function close() {
    clearTimeout(timer); timer = null;
    video.onerror = video.onloadedmetadata = video.onseeked = null;
    try { video.pause(); } catch { /* ignore */ }
    video.removeAttribute('src'); video.load();                                // 釋放已播資源
    box.style.display = 'none'; setSfxMuted(false); cur = null;
  }
  // 只預載下一支：大廳 → 開場；關卡中 → 這一關的尾聲（第二關依目前剩電，只先取片頭）
  function preload(state) {
    let key = null, light = false;
    const duo = ['A', 'B'].filter((s) => state.players[s].connected).length > 1;
    if (state.phase === 'lobby' && !state.practice) key = `00-depart-${duo ? 'duo' : 'solo'}`;
    else if (state.phase === 'playing' && state.mode === 'rail' && !state.practice && state.level <= 5 && !state.surge?.retry) {
      const cells = Math.max(0, Math.min(3, Math.round(state.surge?.skiff?.cells ?? 0)));
      key = { 1: '01-skiff', 2: `02-charge-${cells}`, 3: '03-passengers', 4: '04-echo', 5: `05-home-${state.crew || (duo ? 'duo' : 'solo')}` }[state.level];
      light = state.level === 2 && !state.surge?.boss;
    }
    if (key === preKey) return;
    if (preEl) { preEl.removeAttribute('src'); preEl.load(); }
    preKey = key;
    if (!key) return;
    preEl = preEl || document.createElement('video');
    preEl.muted = true; preEl.preload = light ? 'metadata' : 'auto'; preEl.src = ROOT + key + '.mp4';
  }
  // 每次收到狀態就對一次時：開新片、追上重連後的秒數、片子結束就收掉
  function sync(state) {
    const st = state.story;
    if (!st) { if (cur) { last = { run: state.run, ev: cur.ev, why: 'end' }; close(); } preload(state); return; }
    if (failed.has(st.id)) return;
    if (!cur || cur.id !== st.id) open({ ...st, run: state.run });
    else if (!calm() && tap.style.display === 'none' && video.readyState >= 2 && !video.seeking && Math.abs(video.currentTime - st.at) > (cur.fix < 2 ? 0.4 : 1.5) && st.at < st.dur - 0.3) { stats.seeks++; cur.fix++;   // 起播慢了先對齊一兩次，之後只追大的落差（重連、切分頁）
      try { video.currentTime = st.at; } catch { /* ignore */ } if (video.paused) start(); }
    const need = ['A', 'B'].filter((s) => state.players[s].connected);
    skipEl.textContent = need.length ? `手機按「略過」${need.length > 1 ? `　${need.map((s) => `${s === 'A' ? '藍' : '橘'}${st.skip[s] ? '✓' : '…'}`).join(' ')}` : ''}` : '';
  }
  // 背景分頁切回來：重新對時
  document.addEventListener('visibilitychange', () => { if (!document.hidden && cur && !calm() && video.paused && tap.style.display === 'none') start(); });
  return {
    sync, stats,
    get active() { return !!cur; },
    get frozen() { return frozen; },
    get video() { return video; },
    // 略過或失敗後，伺服器還在跑四秒進站：畫面提示「進站中」
    arriving: (state) => !cur && !state.story && !!last && last.run === state.run && last.ev === 'end' && state.phase === 'playing' && state.surge?.deadAt != null,
    leave() { if (cur) close(); if (preEl) { preEl.removeAttribute('src'); preEl.load(); } preKey = null; },
  };
}
