// 《手機神槍手》「末班車」模式的畫面：場景底圖、流動軌道燈、敵人圖、車窗前景、HUD 與命中演出。
// 素材在 /assets/gun/market/；任何一張缺檔就改用原版繪製（或簡單幾何）並把路徑記在 missing 裡。
import { BEAT, VANISH, SPRITES, SHAPES, HINTS, sceneAt } from '/gun/train-shared.js';
import { levelOf, EXPRESS } from '/gun/rail-levels.js';

const ROOT = '/assets/gun/market/';
const FILES = [
  'scene/market.png', 'scene/tunnel.png', 'scene/arrival.png',
  'scene/lamp.svg', 'scene/post.svg', 'scene/rain.svg', 'scene/shadow.svg', 'scene/cab.svg',
  'enemy/grunt.png', 'enemy/runner.png', 'enemy/tank.png', 'enemy/drone.png',
  'hud/aim-a.svg', 'hud/aim-b.svg', 'hud/ammo-a.svg', 'hud/ammo-b.svg', 'hud/reload.svg', 'hud/fuse.svg', 'hud/beat.svg', 'hud/danger.svg',
  'fx/hit.png', 'fx/critical.png', 'fx/break.png', 'fx/pulse.png',
];
// 命中演出：原尺寸、原圖定位點、寬度起訖（px；break 以 h 為單位）、持續時間
const FX = {
  hit:      { file: 'fx/hit.png',      w: 500, h: 400, ax: 165, ay: 220, from: 90,  to: 145, life: 0.1 },
  critical: { file: 'fx/critical.png', w: 610, h: 590, ax: 305, ay: 305, from: 100, to: 190, life: 0.145 },
  break:    { file: 'fx/break.png',    w: 620, h: 580, ax: 310, ay: 305, from: 0.6, to: 1.25, life: 0.26, byH: true },
  pulse:    { file: 'fx/pulse.png',    w: 600, h: 600, ax: 300, ay: 290, from: 65,  to: 175, life: 0.2 },
};
const SCENE_NAME = { market: '雨棚夜市', tunnel: '隧道', arrival: '進站' };
const lerp = (a, b, u) => a + (b - a) * u;
const clamp01 = (v) => Math.max(0, Math.min(1, v));

const SP_COL = { scatter: '#ffcf4a', rail: '#b78cff', swarm: '#7dff8a', twin: '#ff8fb3' }, SP_BARS = { scatter: 2, rail: 3, swarm: 4, twin: 5 };
export function createTrainView({ ctx, W, H, COLOR, text, fallbackBg, drawWalker, drawDrone, drawCrosshairOld }) {
  // ---------- 預載 ----------
  const images = {}, missing = [];
  let pending = FILES.length;
  for (const f of FILES) {
    const img = new Image();
    img.onload = () => { images[f] = img; pending--; };
    img.onerror = () => { missing.push(ROOT + f); pending--; console.warn(`[gun/train] 缺圖，改用原版繪製：${ROOT + f}`); };
    img.src = ROOT + f;
  }
  const im = (f) => images[f] || null;

  let calm = false;        // 減少動態
  let showZones = false;   // 顯示命中範圍（核對對齊用）
  let curScene = 'market', prevScene = 'market', switchAt = -99;
  const fx = [];           // { kind, x, y, h?, t, life, delay }
  const reloadFlash = { A: 0, B: 0 };
  let shake = 0, hurt = 0;

  // ---------- 場景 ----------
  function drawSceneImage(key) {
    const img = im(`scene/${key}.png`);
    if (img) { ctx.drawImage(img, 0, 0, W, H); return; }
    // 缺圖：原版背景 + 軌道，隧道壓暗、進站打亮
    ctx.drawImage(fallbackBg, 0, 0);
    ctx.fillStyle = key === 'tunnel' ? 'rgba(2,4,10,.82)' : key === 'arrival' ? 'rgba(255,214,150,.16)' : 'rgba(8,16,36,.35)';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(190,210,230,.7)'; ctx.lineWidth = 5;
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(VANISH.x, VANISH.y); ctx.lineTo(VANISH.x + s * 306, VANISH.y + 365); ctx.stroke(); }
  }
  function drawScene(lt) {
    const key = sceneAt(Math.max(0, lt));
    if (key !== curScene) { prevScene = curScene; curScene = key; switchAt = lt; }
    const d = lt - switchAt;                      // 約 250 ms 暗轉：前半畫舊景變暗、後半畫新景變亮
    const inFade = d >= 0 && d < 0.25;
    drawSceneImage(inFade && d < 0.125 ? prevScene : curScene);
    return inFade ? 1 - Math.abs(d - 0.125) / 0.125 : 0;
  }
  function drawLamps(lt, sceneKey) {
    const img = im('scene/lamp.svg');
    const N = 7, f = ((lt / BEAT) % 1 + 1) % 1;
    const onBeat = Math.exp(-f * 5);              // 落拍時最亮，之後衰減
    const flow = calm ? 0 : lt / (BEAT * 4);      // 四拍流過一輪
    const dim = sceneKey === 'arrival' ? 0.5 : 1;
    for (let i = 0; i < N; i++) {
      const p = ((flow + i / N) % 1 + 1) % 1;
      const t = p ** 2.3;                         // 遠密近疏
      const w = 126 * t; if (w < 5) continue;
      const y = VANISH.y + 365 * t;
      ctx.globalAlpha = clamp01(t * 5) * clamp01((1 - p) * 8) * (0.45 + 0.55 * onBeat) * dim;
      for (const s of [-1, 1]) {
        const x = VANISH.x + s * 306 * t;
        if (img) ctx.drawImage(img, x - w / 2, y - w * 0.1875, w, w * 0.375);
        else { ctx.fillStyle = '#ffc452'; ctx.beginPath(); ctx.ellipse(x, y, w / 2, w * 0.16, 0, 0, 7); ctx.fill(); }
      }
    }
    ctx.globalAlpha = 1;
  }
  function drawRain(lt, sceneKey) {
    if (sceneKey !== 'market') return;            // 隧道與車站裡沒有雨
    const img = im('scene/rain.svg'); if (!img) return;
    const ox = calm ? 0 : (lt * 40) % 800, oy = calm ? 0 : (lt * 260) % 450;
    ctx.globalAlpha = 0.2;
    for (let x = -800 + ox; x < W; x += 800) for (let y = -450 + oy; y < H; y += 450) ctx.drawImage(img, x, y, 800, 450);
    ctx.globalAlpha = 1;
  }
  function drawPosts(lt, sceneKey) {
    if (calm || sceneKey !== 'market') return;
    const u = ((lt / (BEAT * 4)) % 1 + 1) % 1;    // 每四拍一根，沿最外側掠過，不進射擊區
    if (u > 0.3) return;
    const q = u / 0.3, img = im('scene/post.svg');
    const hgt = H * (0.9 + 0.5 * q), wid = hgt * 160 / 900, off = 730 + 330 * q;
    ctx.globalAlpha = 0.9 * (1 - q * 0.4);
    for (const s of [-1, 1]) {
      const x = VANISH.x + s * off - wid / 2;
      if (img) ctx.drawImage(img, x, H - hgt, wid, hgt);
      else { ctx.fillStyle = '#0a1020'; ctx.fillRect(x + wid * 0.35, 0, wid * 0.3, H); }
    }
    ctx.globalAlpha = 1;
  }

  // ---------- 敵人 ----------
  function drawEnemy(e, p, beatNow) {
    const S = SPRITES[e.type], img = im(S.file), shadow = im('scene/shadow.svg');
    const sliding = e.cb != null && beatNow < e.cb - 1 && !e.gone;
    if (e.type !== 'drone') {
      const sw = p.h * (sliding && !calm ? 0.95 + 0.06 * Math.sin(e.ph * 3) : 0.9);
      ctx.globalAlpha *= 0.75;
      if (shadow) ctx.drawImage(shadow, p.x - sw / 2, p.y - sw * 0.11, sw, sw * 0.25);
      else { ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.ellipse(p.x, p.y, sw / 2, sw * 0.1, 0, 0, 7); ctx.fill(); }
      ctx.globalAlpha /= 0.75;
    }
    if (img) {
      const k = p.h / S.vis;
      ctx.save();
      ctx.translate(p.x, p.y);
      // 滑入時機身小幅傾斜；停好之後不動，紅燈才瞄得準
      if (sliding && !calm && e.type !== 'drone') ctx.rotate(Math.sin(e.ph * 2.2) * 0.025);
      if (e.type === 'drone' && !calm) ctx.rotate((e.dir || 1) * 0.06);
      ctx.drawImage(img, -S.foot[0] * k, -S.foot[1] * k, S.w * k, S.h * k);
      if (e.flash) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha *= 0.55; ctx.drawImage(img, -S.foot[0] * k, -S.foot[1] * k, S.w * k, S.h * k); }
      ctx.restore();
    } else {
      // 缺圖：原版機器人 + 在真正的弱點位置畫紅燈，不讓玩家瞄錯地方
      if (e.type === 'drone') drawDrone(e, p); else drawWalker(e, p);
      if (e.wx != null) {
        ctx.fillStyle = '#ff3b4a'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(e.wx, e.wy, e.wrx, e.wry, 0, 0, 7); ctx.fill(); ctx.stroke();
      }
    }
    if (e.maxHp > 1 && e.type !== 'drone') {    // 多血的畫血條
      const bw = Math.max(40, p.h * 0.34), bx = p.x - bw / 2, by = p.y - p.h * 1.06;
      ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(bx - 2, by - 2, bw + 4, 10);
      for (let i = 0; i < e.maxHp; i++) { ctx.fillStyle = i < e.hp ? '#ff5364' : 'rgba(255,255,255,.18)'; ctx.fillRect(bx + i * bw / e.maxHp + 1, by, bw / e.maxHp - 2, 6); }
    }
    if (showZones) drawZones(e, p);
  }
  function drawZones(e, p) {
    ctx.save(); ctx.lineWidth = 2;
    const s = SHAPES[e.type];
    if (e.type === 'drone') { ctx.strokeStyle = '#7af0ff'; ctx.beginPath(); ctx.ellipse(p.x, p.y, s.rx * p.h, s.ry * p.h, 0, 0, 7); ctx.stroke(); ctx.restore(); return; }
    ctx.strokeStyle = '#7af0ff';
    for (const [u0, u1, w0, w1] of s.body) {
      ctx.beginPath();
      ctx.moveTo(p.x - w0 * p.h, p.y - u0 * p.h); ctx.lineTo(p.x + w0 * p.h, p.y - u0 * p.h);
      ctx.lineTo(p.x + w1 * p.h, p.y - u1 * p.h); ctx.lineTo(p.x - w1 * p.h, p.y - u1 * p.h); ctx.closePath(); ctx.stroke();
    }
    ctx.strokeStyle = '#fff27a'; ctx.beginPath(); ctx.ellipse(e.wx, e.wy, e.wrx, e.wry, 0, 0, 7); ctx.stroke();
    ctx.fillStyle = '#fff27a'; ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
    ctx.restore();
  }
  // 節拍圈：提示拍前兩拍出現，從大收到紅燈上
  function drawBeatRing(e, beatNow) {
    if (e.cb == null || e.gone || e.wx == null) return;
    const left = e.cb - beatNow;
    if (left > 2 || left < -0.3) return;
    const img = im('hud/beat.svg');
    const small = Math.max(46, e.wrx * 2.5);
    const u = clamp01(left / 2);
    const size = left > 0 ? lerp(small, small + 210, u) : small * (1 + (-left / 0.3) * 0.25);
    ctx.globalAlpha = left > 0 ? clamp01((2 - left) * 3) * 0.95 : clamp01(1 + left / 0.3);
    if (img) ctx.drawImage(img, e.wx - size / 2, e.wy - size / 2, size, size);
    else { ctx.strokeStyle = '#fff4c8'; ctx.lineWidth = 5; ctx.setLineDash([18, 8]); ctx.beginPath(); ctx.arc(e.wx, e.wy, size / 2, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
    ctx.globalAlpha = 1;
  }
  // 危險：只給即將造成傷害的敵人
  function drawDanger(e, p, beatNow, now) {
    if (e.cb == null || e.gone || beatNow < e.cb) return;
    const img = im('hud/danger.svg');
    const urgent = e.ab - beatNow < 1.5;
    const size = 80 * (urgent && !calm ? 1 + 0.12 * Math.sin(now / 60) : 1);
    const x = p.x, y = Math.max(70, p.y - p.h * 1.12 - 50);
    ctx.globalAlpha = urgent ? 1 : 0.6 + 0.3 * Math.sin(now / 160);
    if (img) ctx.drawImage(img, x - size / 2, y - size / 2, size, size);
    else text('!', x, y + 20, { size: 60, col: '#ff5364', weight: 900 });
    ctx.globalAlpha = 1;
  }

  // ---------- 命中演出 ----------
  function addFx(kind, x, y, opt = {}) {
    if (fx.length > 40) fx.shift();
    fx.push({ kind, x, y, h: opt.h || 0, t: -(opt.delay || 0), life: FX[kind].life * (calm ? 1 : 1) });
  }
  function onEvent(ev, aims) {
    switch (ev.k) {
      case 'hit':
        addFx(ev.head ? 'critical' : 'hit', ev.x, ev.y);
        if (ev.beat) addFx('pulse', aims[ev.side].x, aims[ev.side].y);
        break;
      case 'kill': // 先在射擊點給命中回饋，60 ms 後碎片才從機身中心散開
        addFx(ev.head ? 'critical' : 'hit', ev.sx ?? ev.x, ev.sy ?? ev.y);
        addFx('break', ev.x, ev.y, { h: ev.h, delay: 0.06 });
        if (ev.beat) addFx('pulse', aims[ev.side].x, aims[ev.side].y);
        break;
      case 'reload':
        addFx('pulse', aims[ev.side].x, aims[ev.side].y);
        reloadFlash[ev.side] = 0.5;
        break;
      case 'hurt': hurt = 1; if (!calm) shake = 1; break;
      case 'intercept': addFx('critical', ev.x, ev.y); if (ev.beat) addFx('pulse', aims[ev.side].x, aims[ev.side].y); break;
      case 'start': fx.length = 0; curScene = prevScene = 'market'; switchAt = -99; hurt = 0; break;
    }
  }
  function drawFx(dt) {
    // 兩人同時開槍時限制疊加亮度：同時存在的演出越多，各自越淡（一般透明混合，不會全螢幕白閃）
    const active = fx.filter((f) => f.t >= 0).length;
    const cap = active > 3 ? 3 / active : 1;
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i]; f.t += dt;
      if (f.t < 0) continue;
      const u = f.t / f.life;
      if (u >= 1) { fx.splice(i, 1); continue; }
      const F = FX[f.kind], img = im(F.file);
      const grow = calm ? 0.6 : u;                 // 減少動態：不做放大動畫，只淡出
      const wid = (F.byH ? f.h : 1) * lerp(F.from, F.to, grow);
      ctx.save();
      ctx.globalAlpha = (1 - u) * cap;
      if (img) { const k = wid / F.w; ctx.drawImage(img, f.x - F.ax * k, f.y - F.ay * k, wid, F.h * k); }
      else {
        ctx.strokeStyle = f.kind === 'critical' ? '#fff27a' : f.kind === 'pulse' ? '#7af0ff' : '#fff'; ctx.lineWidth = 6;
        ctx.beginPath(); ctx.arc(f.x, f.y, wid / 2, 0, 7); ctx.stroke();
      }
      ctx.restore();                               // 還原透明度與混合狀態
    }
  }

  // ---------- HUD ----------
  function drawFuses(state) {
    const img = im('hud/fuse.svg');
    for (let i = 0; i < state.maxHp; i++) {
      const x = 34 + i * 54, y = 22, on = i < state.hp;
      ctx.globalAlpha = on ? 1 : 0.22;
      if (img) ctx.drawImage(img, x, y, 48, 64);
      else { ctx.fillStyle = on ? '#ffe5ae' : '#fff'; ctx.fillRect(x + 10, y + 6, 28, 52); }
    }
    ctx.globalAlpha = 1;
  }
  function drawHud(state, lt, opt = {}) {
    drawFuses(state);
    text(String(state.score).padStart(6, '0'), W / 2, 62, { size: 50, weight: 900 });
    if (state.mode === 'range') { text('靜止靶場 · 紅燈扣 2 格、身體扣 1 格　（H 顯示命中範圍，0 回大廳）', W / 2, 104, { size: 22, col: '#ffe5ae' }); return; }
    // 路程：60 秒進站，標出隧道
    const bw = 420, bx = W / 2 - bw / 2, by = 84, u = clamp01(lt / state.levelSec);
    ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(bx - 2, by - 2, bw + 4, 12);
    ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.fillRect(bx, by, bw, 8);
    if (opt.marks) { // 3D 版 150 秒：標出隧道與首領戰
      for (const [a, b, col] of opt.marks) { ctx.fillStyle = col; ctx.fillRect(bx + bw * a / state.levelSec, by, bw * (b - a) / state.levelSec, 8); }
    } else { ctx.fillStyle = 'rgba(0,0,0,.75)'; ctx.fillRect(bx + bw * 36 / 60, by, bw * 4 / 60, 8); }
    ctx.fillStyle = '#ffe5ae'; ctx.fillRect(bx, by, bw * u, 8);
    const f = ((lt / BEAT) % 1 + 1) % 1;       // 節拍點：關掉聲音也看得到拍子
    ctx.fillStyle = '#fff'; ctx.globalAlpha = 0.5 + 0.5 * Math.exp(-f * 6);
    ctx.beginPath(); ctx.arc(bx + bw * u, by + 4, 7 + 4 * Math.exp(-f * 6), 0, 7); ctx.fill(); ctx.globalAlpha = 1;
    text(`${opt.sceneName || SCENE_NAME[sceneAt(Math.max(0, lt))]}${state.practice ? ' · 練習' : ''}`, W / 2, 122, { size: 20, col: 'rgba(255,255,255,.75)' });
    if (state.practice && state.blown) text('保險絲已耗盡（練習繼續）', 34, 112, { size: 20, col: '#ff5364', align: 'left' });
    const hint = (opt.hints || HINTS).find((h) => lt >= h.from && lt < h.to);
    if (hint) text(hint.text, W / 2, 210, { size: 44, weight: 900, col: '#ffe5ae' });
    else if (lt < 4 && !opt.hints) text(lt < 2 ? '末班車 · 雨棚夜市' : '跟著軌道燈的拍子，瞄準紅燈', W / 2, 210, { size: 44, weight: 900, col: '#ffe5ae' });
    if (state.paused) text('等待槍手重新連線…', W / 2, 300, { size: 40, col: '#ff5364' });
    for (const s of ['A', 'B']) {
      const p = state.players[s]; if (!p.connected) continue;
      text(p.name, s === 'A' ? 300 : W - 300, H - 14, { size: 22, col: COLOR[s] });
    }
  }
  function drawCrosshair(side, p, a, dt, mag) {
    const aimImg = im(side === 'A' ? 'hud/aim-a.svg' : 'hud/aim-b.svg');
    const ammoImg = im(side === 'A' ? 'hud/ammo-a.svg' : 'hud/ammo-b.svg');
    if (reloadFlash[side] > 0) reloadFlash[side] -= dt;
    if (!aimImg) { drawCrosshairOld(side, p, dt); return; }
    const k = Math.min(1, dt * 28);
    a.x += (a.tx - a.x) * k; a.y += (a.ty - a.y) * k;
    a.kick = Math.max(0, a.kick - dt * 7);
    const empty = p.ammo <= 0, low = p.ammo <= 2;
    const size = 92 * (1 + a.kick * 0.18) * (low && !p.reloading ? 1.1 : 1);   // 剩兩發才放大提示
    ctx.save(); ctx.translate(a.x, a.y);
    ctx.globalAlpha = p.reloading ? 0.5 : 1;
    ctx.drawImage(aimImg, -size / 2, -size / 2, size, size);
    ctx.globalAlpha = 1;
    // 八顆彈點跟著準星走；抬槍時全部顯示空槽，回正補滿
    const gap = 15, x0 = -(mag - 1) * gap / 2, y0 = size / 2 + 10;
    const sp = p.weapon && p.weapon !== 'pulse' ? p.weapon : null;
    if (sp) { // 特殊武器：彈點旁用大數字顯示餘量，槓數代表武器（色弱也認得）
      const col = SP_COL[sp] || '#fff';
      text(String(p.special), 0, y0 + 34, { size: 40, weight: 900, col });
      ctx.fillStyle = col; for (let i = 0; i < SP_BARS[sp]; i++) ctx.fillRect(-SP_BARS[sp] * 5 + i * 10 + 1, y0 + 42, 8, 5);
    }
    for (let i = 0; i < (sp ? 0 : mag); i++) {
      const on = !p.reloading && i < p.ammo;
      ctx.globalAlpha = on ? 1 : 0.22;
      if (ammoImg) ctx.drawImage(ammoImg, x0 + i * gap - 6, y0, 12, 24);
      else { ctx.fillStyle = COLOR[side]; ctx.fillRect(x0 + i * gap - 4, y0, 8, 20); }
    }
    ctx.globalAlpha = 1;
    const rl = im('hud/reload.svg');
    if (p.reloading || empty || reloadFlash[side] > 0) {
      const lit = reloadFlash[side] > 0;        // 回正時亮起
      ctx.globalAlpha = lit ? clamp01(reloadFlash[side] / 0.5) : 0.4 + 0.25 * Math.sin(performance.now() / 120);
      if (rl) ctx.drawImage(rl, -50, -size / 2 - 108, 100, 100);
      ctx.globalAlpha = 1;
      if (!lit) text(p.reloading ? '回正 ↓' : '槍口朝上 ↑', 0, -size / 2 - 116, { size: 22, col: '#ffe5ae' });
    }
    ctx.restore();
  }

  // ---------- 一格畫面 ----------
  // list = [[enemy, 平滑後的位置], …]；回傳後由呼叫端接著畫結算文字
  // opt.overlay = 只畫 HUD、節拍圈、準星與 2D 演出（場景與敵人由 3D 畫面負責）；opt.hints / opt.sceneName 換成該模式自己的提示
  function draw(state, lt, dt, list, aims, now, opt = {}) {
    const beatNow = lt / BEAT;
    if (opt.overlay) {
      drawFx(dt);
      drawHud(state, lt, opt);
      if (state.phase === 'playing') for (const [e] of list) drawBeatRing(e, beatNow);
      for (const s of ['A', 'B']) if (state.players[s].connected) drawCrosshair(s, state.players[s], aims[s], dt, state.mag);
      drawHurt(dt);
      return;
    }
    ctx.save();
    if (shake > 0) { shake = Math.max(0, shake - dt * 3); ctx.translate((Math.random() - 0.5) * 22 * shake, (Math.random() - 0.5) * 22 * shake); }
    const dark = drawScene(lt);
    const key = dark > 0 && lt - switchAt < 0.125 ? prevScene : curScene;
    drawLamps(lt, key);
    // 遠到近：空中機最先，地面兵依腳底 y
    list.sort((u, v) => (u[0].type === 'drone' ? -1 : u[1].y) - (v[0].type === 'drone' ? -1 : v[1].y));
    for (const [e, p] of list) {
      ctx.globalAlpha = Math.min(1, (now - p.born) / 300) * (e.gone ? 0.6 : 1);
      drawEnemy(e, p, beatNow);
      ctx.globalAlpha = 1;
    }
    drawFx(dt);
    drawRain(lt, key);
    if (state.mode === 'train') drawPosts(lt, key);
    if (dark > 0) { ctx.fillStyle = `rgba(3,5,12,${dark * 0.92})`; ctx.fillRect(0, 0, W, H); }
    const cab = im('scene/cab.svg');
    if (cab) ctx.drawImage(cab, 0, 0, W, H);
    ctx.restore();
    drawHud(state, lt);
    // 準星與警告最後畫
    if (state.phase === 'playing') for (const [e] of list) drawBeatRing(e, beatNow);
    for (const s of ['A', 'B']) if (state.players[s].connected) drawCrosshair(s, state.players[s], aims[s], dt, state.mag);
    if (state.phase === 'playing') for (const [e, p] of list) drawDanger(e, p, beatNow, now);
    drawHurt(dt);
  }
  function drawHurt(dt) {
    if (hurt <= 0) return; // 受傷：只有邊緣泛紅，不做全螢幕閃光
    hurt = Math.max(0, hurt - dt * 1.8);
    const g = ctx.createRadialGradient(W / 2, H / 2, 300, W / 2, H / 2, 950);
    g.addColorStop(0, 'rgba(255,83,100,0)'); g.addColorStop(1, `rgba(255,83,100,${(calm ? 0.4 : 0.7) * hurt})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  function drawResult(state, drawButton) {
    const clear = state.result === 'clear', rail = state.mode === 'rail', U = state.surge;
    ctx.fillStyle = clear ? 'rgba(8,12,26,.55)' : 'rgba(3,5,12,.8)'; ctx.fillRect(0, 0, W, H);
    const lv = state.level || 1;
    const RT = { 1: ['港灣站進站 · 車站復電', '列車被吞街者拖走了'], 2: ['抵達發電廠碼頭', '逆潮魟把電攔下了'], 3: ['末班車，乘客 27 名。驗票完成。', '緊急停機 · 驗票未完成'], 4: ['第 27 位乘客已登車', '航線被收回'], 5: ['終點站　家　·　全劇終', '時刻表再次封鎖'] }[lv] || ['進站', '緊急停車'];
    const XL = rail && U?.ex ? levelOf(lv) : null;                               // 夜班快線：路線、改裝、最佳成績
    const title = XL ? (clear ? '夜班快線　準點收班' : U?.timeout ? '夜班快線　誤點' : '夜班快線　中途停駛') : rail ? (clear ? (state.blown || U?.retry ? `練習完成 · ${RT[0]}` : RT[0]) : U?.timeout ? RT[1] : '緊急停車')
      : clear ? (state.blown ? '練習完成 · 末班車進站' : '末班車進站 · 店燈復亮') : '緊急停車';
    text(title, W / 2, 170, { size: 78, weight: 900, col: clear ? '#ffe5ae' : '#ff5364' });
    const note = U?.retry ? '再戰首領：練習成績，正式排行要從頭完成' : state.practice ? (state.blown ? '練習成績（保險絲曾耗盡，不列入最高分）' : '練習成績') : `最高 ${state.best}`;
    text(`隊伍總分 ${state.score}　·　保險絲 ${state.hp}/${state.maxHp}　·　${note}`, W / 2, 240, { size: 34 });
    let y = 310;
    if (XL) {
      text(XL.endLine(), W / 2, 288, { size: 26, col: '#ffcf4a' });
      const own = ['A', 'B'].filter((s) => U.ex.mods[s]?.own.length).map((s) => `${s === 'A' ? '藍' : '橘'}：${U.ex.mods[s].own.map((id) => EXPRESS.mods[id][0]).join('、')}`).join('　　');
      text(`改裝　${own || '—'}　·　快線最佳 ${state.bestExpress}`, W / 2, 322, { size: 24, col: '#7df6ff' }); y = 362;
    }
    if (rail && (lv === 2 || lv === 3)) { // 第二關：剩電帶進機廠；第三關：收尾字幕
      const cells = U?.skiff ? U.skiff.cells : U?.cells;
      const line = lv === 2 ? `送電艇剩 ${cells} 格電${clear ? `（每格 +300）${U?.retry || state.practice ? '' : '　→　帶進潮汐機廠'}` : ''}` : clear ? '車窗倒映出滿車乘客，末排的小孩把一張剪出星星的車票貼上玻璃。' : `冷卻電剩 ${cells} 格`;
      text(line, W / 2, 288, { size: 26, col: '#7dff8a' }); y = 334;
    }
    if (rail && lv === 4 && U?.picks) { text(`航線：${U.picks.map((p) => (p === 'R' ? '快線' : p === 'L' ? '花園' : '—')).join(' → ')}${clear ? '　目的地欄位遭刪除，下一站中央核心' : ''}`, W / 2, 288, { size: 26, col: '#ffcf4a' }); y = 334; }
    if (rail && lv === 5 && U?.rec) {                                             // 結算：五站站名與本局復原紀錄
      text(`乘客 ${U.saved}／27　復原紀錄：${U.rec.map((r, i) => `第 ${i + 1} 組${r === 'solo' ? '獨立完成' : r === 'assist' ? '協助復原' : '—'}`).join('　')}`, W / 2, 288, { size: 24, col: '#7dff8a' });
      if (clear) text('雨棚夜市 → 跨海高架 → 潮汐機廠 → 雲端都會 → 中央核心', W / 2, 322, { size: 22, col: '#ffe5ae' });
      y = 362;
    }
    for (const s of ['A', 'B']) {
      const p = state.players[s]; if (!p.connected && !p.shots) continue;
      const acc = p.shots ? `${Math.round(p.hits / p.shots * 100)}%` : '—';
      const onb = p.hits ? `${Math.round(p.onBeat / p.hits * 100)}%` : '—';   // 合拍率 = 合拍命中 ÷ 全部命中
      text(`${p.name || (s === 'A' ? '藍槍手' : '橘槍手')}　命中 ${acc}　合拍 ${onb}　紅燈 ${p.weak}　擊倒 ${p.kills}${p.dodged != null ? `　閃避 ${p.dodged}　攔截 ${p.intercepts}` : ''}`, W / 2, y, { size: p.dodged != null ? 26 : 30, col: COLOR[s] }); y += rail ? 34 : 46;
      if (rail) { text(`完美閃避 ${p.perfects}　環境擊破 ${p.env}　隊友救援 ${p.saves}${p.cleared != null && p.cleared + p.crashed ? `　障礙 ${p.cleared}/${p.cleared + p.crashed}` : ''}${state.gain?.[s] ? `　·　零件 +${state.gain[s]}（共 ${p.parts}）` : ''}`, W / 2, y, { size: 24, col: '#ffe5ae' }); y += 44; }
    }
    for (const b of state.buttons) drawButton(b);
  }

  return {
    draw, drawResult, onEvent, missing,
    get loading() { return pending > 0; },
    get calm() { return calm; }, set calm(v) { calm = !!v; },
    get showZones() { return showZones; }, set showZones(v) { showZones = !!v; },
  };
}
