// 體感 RPG 顯示端（ARPG 即時戰鬥）：Three.js 2.5D 立體模型盤（diorama）＋ 立牌角色，
// 參考《棕色塵埃 2》的畫面語言：暖色主光、淺景深（tilt-shift）、柔和泛光、深色半透明 UI 配金邊。
// 美術資源：public/assets/rpg/{sprites,enemies,portraits,objects}/*.png 列在 manifest.json 時自動載入，否則用程式畫的佔位圖。
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { VignetteShader } from 'three/addons/shaders/VignetteShader.js';
import { connect, qs } from '/common.js';
import { avatarSheet, avatarPortrait, lookKey } from '/rpg/avatar.js';

const $ = (id) => document.getElementById(id);
let roomCode = (qs('room') || '').toUpperCase();
let joinedMsg = null, state = null, prevState = null, stateAt = 0, map = null;
window.rpgState = () => state;   // 除錯 / 自動化測試用
window.rpgEntity = (key) => { const e = entities.get(key); return e && { x: e.sprite.position.x, z: e.sprite.position.z }; };
window.rpgInterp = () => ({ n: snaps.length, renderT, clockOff, jitter, t0: snaps[0]?.t, t1: snaps.at(-1)?.t, delay: interpDelay() });
let kbCid = null;
try { kbCid = localStorage.getItem('rpgkb'); if (!kbCid) { kbCid = Math.random().toString(36).slice(2, 10); localStorage.setItem('rpgkb', kbCid); } } catch { kbCid = 'kb'; }
const LOW_FX = qs('fx') === 'low';     // ?fx=low 關閉景深 / 泛光（低階電腦）

// ---------- 美術清單先讀，再連線 ----------
let assetFiles = new Set(), preloadImgs = null;
const assetsReady = fetch('/assets/rpg/manifest.json').then((r) => r.json()).then((m) => {
  assetFiles = new Set(m.files || []);
  // 表情臉（parts/face/<眼睛>_<表情>.png）先載好：表情只維持幾秒，等用到才下載會來不及
  for (const f of assetFiles) { const mm = /^parts\/face\/(.+)\.png$/.exec(f); if (mm && mm[1].includes('_')) partImg('face', mm[1]); }
  // 表情頭像（portraits/<id>_<表情>.png）也先暖好快取，切換時才不會閃空白
  for (const f of assetFiles) if (/^portraits\/.+_[a-z]+\.png$/.test(f)) (preloadImgs ||= []).push(Object.assign(new Image(), { src: '/assets/rpg/' + f }));
}).catch(() => {});

// ---------- 連線 ----------
let ws = { send() {} };
let mapRequested = null;
assetsReady.then(() => { ws = connect(onMessage, (api) => { api.send({ type: 'join', role: 'display', game: 'rpg', room: roomCode }); }); });
function onMessage(msg) {
  if (msg.type === 'joined') {
    joinedMsg = msg; roomCode = msg.room;
    const u = new URL(location.href); if (u.searchParams.get('room') !== roomCode) { u.searchParams.set('room', roomCode); history.replaceState(null, '', u); }
    $('roomCode').textContent = roomCode; $('roomBig').textContent = roomCode;
    loadQr(); buildHostPicker();
  } else if (msg.type === 'state') {
    prevState = state; state = msg.state; stateAt = performance.now(); pushSnap(state);
    if (state.map && (!map || map.id !== state.map.id || map.rev !== state.map.rev)) { const want = `${state.map.id}:${state.map.rev}`; if (mapRequested !== want) { mapRequested = want; ws.send({ type: 'getmap' }); } }
    onState(state);
  } else if (msg.type === 'map') {
    mapRequested = null;
    if (msg.map) { map = msg.map; buildMap(map); }
  }
}

// ---------- QR ----------
let hostIdx = 0;
function controllerUrl() {
  let host = location.hostname;
  if ((host === 'localhost' || host === '127.0.0.1') && joinedMsg?.hosts?.length) host = joinedMsg.hosts[hostIdx % joinedMsg.hosts.length];
  const port = location.port ? `:${location.port}` : '';
  return `${location.protocol}//${host}${port}/rpg/controller?room=${roomCode}`;
}
function loadQr() { const url = controllerUrl(); const src = `/qr?text=${encodeURIComponent(url)}`; $('qrBig').src = src; $('qrSmallImg').src = src; $('qrUrl').textContent = url; }
function buildHostPicker() {
  const box = $('hosts'), hosts = joinedMsg?.hosts || [];
  const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (!local || hosts.length < 2) { box.style.display = 'none'; return; }
  box.style.display = 'flex'; box.replaceChildren();
  hosts.forEach((h, i) => { const b = document.createElement('button'); b.textContent = h; b.className = i === hostIdx ? 'on' : ''; b.onclick = () => { hostIdx = i; loadQr(); buildHostPicker(); }; box.appendChild(b); });
}

// ---------- 渲染器 / 後製 ----------
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 200);
const hemi = new THREE.HemisphereLight(0xfff1d6, 0x6b5a4a, 0.9); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffe2b8, 2.2); sun.position.set(-6, 12, 5); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); sun.shadow.camera.near = 1; sun.shadow.camera.far = 60; sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.02;
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 14, bottom: -14 });
scene.add(sun); scene.add(sun.target);
const fill = new THREE.DirectionalLight(0xbcd4ff, 0.35); fill.position.set(8, 6, -6); scene.add(fill);
const worldGroup = new THREE.Group(); scene.add(worldGroup);
const entityGroup = new THREE.Group(); scene.add(entityGroup);
const fxGroup = new THREE.Group(); scene.add(fxGroup);
// 天空：漸層球
const skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { top: { value: new THREE.Color(0x9fc9ff) }, bottom: { value: new THREE.Color(0xfbe3c4) } },
  vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = clamp(normalize(vP).y * 0.9 + 0.35, 0.0, 1.0); gl_FragColor = vec4(mix(bottom, top, pow(h, 0.8)), 1.0); }' });
const sky = new THREE.Mesh(new THREE.SphereGeometry(120, 24, 12), skyMat); scene.add(sky);
const fx = $('fx'), fctx = fx.getContext('2d');
// 後製：泛光（燈火、魔法、金屬高光）＋ 景深（模型盤的 tilt-shift 感）＋ 暗角
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.42, 0.7, 0.82);
const bokeh = new BokehPass(scene, camera, { focus: 12, aperture: 0.00045, maxblur: 0.011 });
const vignette = new ShaderPass(VignetteShader); vignette.uniforms.offset.value = 1.05; vignette.uniforms.darkness.value = 1.15;
if (!LOW_FX) { composer.addPass(bloom); composer.addPass(bokeh); }
composer.addPass(new OutputPass());
composer.addPass(vignette);
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); fx.width = w * devicePixelRatio; fx.height = h * devicePixelRatio; fx.style.width = `${w}px`; fx.style.height = `${h}px`; }
addEventListener('resize', resize); resize();

// ---------- 主題配色（暖色、低飽和、像手繪背景） ----------
const THEMES = {
  village:  { grass: ['#86b45b', '#9cc46a', '#6f9e4a'], dirt: '#9c7a52', road: ['#cdb48a', '#bfa47a'], stone: ['#9b9589', '#b2aca0'], wood: ['#b48455', '#9e7246'], plaster: '#efe3cc', roof: ['#b85c45', '#a04d3a'], leaf: ['#4f8f3e', '#6aa34a', '#3e7a34'], trunk: '#6b4a30', water: '#4f9fd8', skyTop: 0x8fc3ff, skyBot: 0xfbe6c8, fog: 0xdfe9f2, fogNear: 22, fogFar: 46, sun: 0xffe3b8, sunI: 2.2, hemiI: 0.9, exposure: 1.05 },
  field:    { grass: ['#8db85c', '#a3c96a', '#78a34c'], dirt: '#a07f55', road: ['#d2b88e', '#c3a97e'], stone: ['#a19a8d', '#b6afa2'], wood: ['#b48455', '#9e7246'], plaster: '#efe3cc', roof: ['#b85c45', '#a04d3a'], leaf: ['#4e8c3c', '#68a248', '#3d7532'], trunk: '#6b4a30', water: '#4b9bd6', skyTop: 0x86bdff, skyBot: 0xffe9cc, fog: 0xe3ecf4, fogNear: 24, fogFar: 50, sun: 0xffe6bf, sunI: 2.3, hemiI: 0.95, exposure: 1.05 },
  forest:   { grass: ['#4f7c3c', '#5e8c45', '#3f6a33'], dirt: '#5e4a36', road: ['#8a7658', '#7a684e'], stone: ['#6f7368', '#838779'], wood: ['#7f5d3a', '#6b4d30'], plaster: '#c9bda4', roof: ['#5a4a3a', '#4a3c2e'], leaf: ['#2f6a2e', '#3e7d38', '#245626'], trunk: '#4a3322', water: '#2f6f9f', skyTop: 0x5f8f8a, skyBot: 0xb7c9a6, fog: 0x7f9a86, fogNear: 10, fogFar: 30, sun: 0xd9e8b8, sunI: 1.5, hemiI: 0.7, exposure: 0.95 },
  town:     { grass: ['#8fc06a', '#a3cf78', '#7aab58'], dirt: '#9c8260', road: ['#cfc3ad', '#c0b39c'], stone: ['#c9bfae', '#d9d0c0'], wood: ['#b48455', '#9e7246'], plaster: '#f4ead6', roof: ['#4f6fa8', '#405d92'], leaf: ['#4f8f3e', '#6aa34a', '#3e7a34'], trunk: '#6b4a30', water: '#3f93d4', skyTop: 0x8ac6ff, skyBot: 0xfff0d2, fog: 0xe7eef5, fogNear: 24, fogFar: 52, sun: 0xfff0d0, sunI: 2.4, hemiI: 1.0, exposure: 1.08 },
  interior: { grass: ['#b98a5c', '#c69766', '#a97c50'], dirt: '#6b4a30', road: ['#b98a5c', '#c69766'], stone: ['#9b9589', '#b2aca0'], wood: ['#b98a5c', '#a97c50'], plaster: '#ecdcc0', roof: ['#8a5a3c', '#7a4d32'], leaf: ['#4f8f3e', '#6aa34a', '#3e7a34'], trunk: '#6b4a30', water: '#4f9fd8', skyTop: 0x3a2e2a, skyBot: 0x6b5244, fog: 0x3a2e2a, fogNear: 14, fogFar: 30, sun: 0xffd9a8, sunI: 1.6, hemiI: 0.8, exposure: 1.0 },
  castle:   { grass: ['#5a556a', '#66607a', '#4c475c'], dirt: '#3a3545', road: ['#6c667c', '#7a7489'], stone: ['#5f5a70', '#726c84'], wood: ['#5a4a3a', '#4a3c2e'], plaster: '#6c6680', roof: ['#2f2a3d', '#272233'], leaf: ['#2d4a3a', '#365a44', '#243d30'], trunk: '#3a2a22', water: '#2b3c7c', skyTop: 0x1d1a2c, skyBot: 0x4a3a5c, fog: 0x2a2438, fogNear: 10, fogFar: 32, sun: 0xb8a8ff, sunI: 1.2, hemiI: 0.55, exposure: 0.95 },
};

// ---------- 手繪感材質（程式畫：噴刷 + 筆觸，不用硬邊線） ----------
const texCache = new Map();
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hash(s) { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; }
function paintTex(key, w, h, draw, { repeat = true } = {}) {
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  draw(g, w, h, mulberry(hash(key)));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  texCache.set(key, t); return t;
}
function dabs(g, w, h, rnd, colors, n, r0, r1, alpha = 0.5) { for (let i = 0; i < n; i++) { g.fillStyle = colors[Math.floor(rnd() * colors.length)]; g.globalAlpha = alpha * (0.6 + rnd() * 0.4); const r = r0 + rnd() * (r1 - r0); g.beginPath(); g.ellipse(rnd() * w, rnd() * h, r, r * (0.5 + rnd() * 0.5), rnd() * Math.PI, 0, 7); g.fill(); } g.globalAlpha = 1; }
function grain(g, w, h, rnd, a = 0.08) { for (let i = 0; i < w * h / 24; i++) { g.fillStyle = rnd() < 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`; g.fillRect(rnd() * w, rnd() * h, 2, 2); } }
const shade = (hex, k) => { const c = new THREE.Color(hex); c.offsetHSL(0, 0, k); return `#${c.getHexString()}`; };
function tileTex(kind, theme) {
  const T = THEMES[theme] || THEMES.field;
  return paintTex(`${theme}:${kind}`, 128, 128, (g, w, h, rnd) => {
    switch (kind) {
      case 'grass': g.fillStyle = T.grass[0]; g.fillRect(0, 0, w, h); dabs(g, w, h, rnd, T.grass, 160, 6, 16, 0.55); dabs(g, w, h, rnd, [shade(T.grass[1], 0.08)], 30, 2, 5, 0.5); grain(g, w, h, rnd, 0.05); break;
      case 'dirt': g.fillStyle = T.dirt; g.fillRect(0, 0, w, h); dabs(g, w, h, rnd, [shade(T.dirt, -0.08), shade(T.dirt, 0.06)], 120, 6, 18, 0.5); grain(g, w, h, rnd, 0.07); break;
      case 'road': g.fillStyle = T.road[0]; g.fillRect(0, 0, w, h); dabs(g, w, h, rnd, [T.road[1], shade(T.road[0], 0.06)], 120, 5, 14, 0.5); for (let i = 0; i < 14; i++) { g.fillStyle = shade(T.road[1], -0.12 + rnd() * 0.2); g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 2 + rnd() * 3, 1.5 + rnd() * 2, rnd() * 3, 0, 7); g.fill(); } grain(g, w, h, rnd, 0.05); break;
      case 'sand': g.fillStyle = '#e6d6ad'; g.fillRect(0, 0, w, h); dabs(g, w, h, rnd, ['#d9c79c', '#efe0bd'], 120, 6, 16, 0.5); grain(g, w, h, rnd, 0.04); break;
      case 'stone': { g.fillStyle = T.stone[0]; g.fillRect(0, 0, w, h); const s = 32; for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) { g.fillStyle = shade(T.stone[(x / s + y / s) % 2], (rnd() - 0.5) * 0.08); g.fillRect(x + 1.5, y + 1.5, s - 3, s - 3); } dabs(g, w, h, rnd, [shade(T.stone[0], -0.1), shade(T.stone[1], 0.08)], 60, 3, 9, 0.3); g.strokeStyle = 'rgba(40,30,30,.35)'; g.lineWidth = 2; for (let y = 0; y <= h; y += s) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } for (let x = 0; x <= w; x += s) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } grain(g, w, h, rnd, 0.05); break; }
      case 'floor': { g.fillStyle = T.wood[0]; g.fillRect(0, 0, w, h); const pw = 32; for (let i = 0; i < 4; i++) { g.fillStyle = shade(T.wood[i % 2], (rnd() - 0.5) * 0.08); g.fillRect(i * pw, 0, pw - 2, h); g.strokeStyle = 'rgba(60,35,20,.35)'; g.lineWidth = 1; for (let k = 0; k < 5; k++) { g.beginPath(); const x = i * pw + 4 + rnd() * (pw - 8); g.moveTo(x, 0); g.bezierCurveTo(x + 3, h / 3, x - 3, h * 2 / 3, x + 1, h); g.stroke(); } g.fillStyle = 'rgba(40,20,10,.45)'; g.fillRect(i * pw + pw - 2, 0, 2, h); const by = rnd() * h; g.fillRect(i * pw, by, pw - 2, 2); } grain(g, w, h, rnd, 0.05); break; }
      case 'carpet': g.fillStyle = '#9b3b3b'; g.fillRect(0, 0, w, h); dabs(g, w, h, rnd, ['#a84444', '#8c3333'], 80, 6, 14, 0.5); g.strokeStyle = '#d9b36a'; g.lineWidth = 4; g.strokeRect(10, 10, w - 20, h - 20); g.lineWidth = 1.5; g.strokeRect(18, 18, w - 36, h - 36); break;
      case 'water': g.fillStyle = T.water; g.fillRect(0, 0, w, h); dabs(g, w, h, rnd, [shade(T.water, 0.08), shade(T.water, -0.06)], 60, 10, 30, 0.35); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 2.5; for (let i = 0; i < 7; i++) { const y = rnd() * h, x = rnd() * w; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 12, y - 5, x + 26, y); g.stroke(); } break;
      case 'bridge': g.fillStyle = T.wood[1]; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 16) { g.fillStyle = shade(T.wood[0], (rnd() - 0.5) * 0.1); g.fillRect(0, y + 1, w, 13); } grain(g, w, h, rnd, 0.06); break;
      case 'plaster': g.fillStyle = T.plaster; g.fillRect(0, 0, w, h); dabs(g, w, h, rnd, [shade(T.plaster, -0.05), shade(T.plaster, 0.04)], 90, 8, 20, 0.5); grain(g, w, h, rnd, 0.05); g.fillStyle = 'rgba(80,50,30,.5)'; g.fillRect(0, h - 10, w, 10); g.fillStyle = shade(T.wood[1], -0.1); g.fillRect(0, 0, 6, h); g.fillRect(w - 6, 0, 6, h); break;
      case 'bricks': { g.fillStyle = shade(T.stone[0], -0.08); g.fillRect(0, 0, w, h); const bh = 16, bw = 32; for (let y = 0; y < h; y += bh) { const off = (y / bh) % 2 ? bw / 2 : 0; for (let x = -bw; x < w + bw; x += bw) { g.fillStyle = shade(T.stone[(x / bw + y / bh) & 1 ? 1 : 0], (rnd() - 0.5) * 0.1); g.fillRect(x + off + 1.5, y + 1.5, bw - 3, bh - 3); } } dabs(g, w, h, rnd, ['rgba(0,0,0,.3)', 'rgba(255,255,255,.18)'], 50, 2, 6, 0.6); grain(g, w, h, rnd, 0.05); break; }
      case 'roof': { g.fillStyle = T.roof[1]; g.fillRect(0, 0, w, h); const rh = 16; for (let y = 0; y < h + rh; y += rh) { const off = (y / rh) % 2 ? 12 : 0; for (let x = -24; x < w + 24; x += 24) { g.fillStyle = shade(T.roof[0], (rnd() - 0.5) * 0.1); g.beginPath(); g.moveTo(x + off, y); g.lineTo(x + off + 24, y); g.lineTo(x + off + 24, y + rh - 3); g.arc(x + off + 12, y + rh - 3, 12, 0, Math.PI); g.closePath(); g.fill(); g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = 1.5; g.stroke(); } } grain(g, w, h, rnd, 0.04); break; }
      case 'dark': g.fillStyle = '#1c1824'; g.fillRect(0, 0, w, h); dabs(g, w, h, rnd, ['#241f2e', '#15121c'], 60, 8, 20, 0.5); break;
      default: g.fillStyle = '#f0f'; g.fillRect(0, 0, w, h);
    }
  });
}
function stdMat(tex, opts = {}) { return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0.0, ...opts }); }

// ---------- 角色 / 敵人 / 物件 的佔位圖（手繪風：柔和漸層、細線） ----------
// 角色由 /rpg/avatar.js 的骨架 + 零件合成（8 方向，4 欄 × 8 列）；零件 PNG 列在 manifest 的 parts/ 時自動疊圖
const DIR_ROW = { down: 0, downleft: 1, left: 2, upleft: 3, up: 4, upright: 5, right: 6, downright: 7 };
// 舊的 4 列整張圖（下、左、右、上）：斜向就用左右那一列
const DIR_ROW4 = { down: 0, left: 1, right: 2, up: 3, downleft: 1, upleft: 1, downright: 2, upright: 2 };
const DIR_BY_ANGLE = ['right', 'downright', 'down', 'downleft', 'left', 'upleft', 'up', 'upright'];
function facingOf(vx, vy) { if (!vx && !vy) return 'down'; return DIR_BY_ANGLE[((Math.round(Math.atan2(vy * 0.74, vx) / (Math.PI / 4)) % 8) + 8) % 8]; }   // 0.74 = 鏡頭俯角造成的上下壓縮，與伺服器 dir.js VIEW_SQUASH 相同
// 零件圖：parts/<層>/<款式>.png（4 欄 × 8 列）。載到時 partsVersion++，角色貼圖會重新合成
const partImgs = new Map(); let partsVersion = 0;
function partImg(layer, variant) {
  const url = `/assets/rpg/parts/${layer}/${variant}.png`; if (!hasAsset(url)) return null;
  let e = partImgs.get(url);
  if (!e) { const img = new Image(); e = { img, ok: false }; img.onload = () => { e.ok = true; partsVersion++; }; img.src = url; partImgs.set(url, e); }
  return e.ok ? e.img : null;
}
function rrect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
const sheetCache = new Map();
function charSheetCanvas(look, expr = 'neutral') {
  const key = `${partsVersion}|${expr}|${lookKey(look)}`;
  if (!sheetCache.has(key)) { if (sheetCache.size > 64) sheetCache.clear(); sheetCache.set(key, avatarSheet(look, partImg, undefined, undefined, expr)); }
  return sheetCache.get(key);
}
function enemyCanvas(id) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d');
  g.scale(2, 2);
  const ink = 'rgba(30,20,30,.85)'; g.lineWidth = 2; g.strokeStyle = ink; g.lineJoin = 'round';
  const rad = (x, y, r, c0, c1) => { const gr = g.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r); gr.addColorStop(0, c0); gr.addColorStop(1, c1); return gr; };
  const eye = (x, y, r, angry) => { g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke(); g.fillStyle = angry ? '#c0302a' : '#2a2030'; g.beginPath(); g.arc(x, y + 1, r * 0.55, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x - r * 0.3, y - r * 0.3, r * 0.2, 0, 7); g.fill(); if (angry) { g.beginPath(); g.moveTo(x - r, y - r - 2); g.lineTo(x + r, y - r + 4); g.stroke(); } };
  switch (id) {
    case 'slime': g.fillStyle = rad(56, 70, 50, '#b9f0a0', '#4f9f4a'); g.beginPath(); g.moveTo(16, 104); g.quadraticCurveTo(14, 40, 64, 36); g.quadraticCurveTo(114, 40, 112, 104); g.closePath(); g.fill(); g.stroke(); g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.ellipse(40, 56, 10, 6, -0.5, 0, 7); g.fill(); eye(48, 76, 8); eye(80, 76, 8); g.beginPath(); g.moveTo(54, 94); g.quadraticCurveTo(64, 100, 74, 94); g.stroke(); break;
    case 'bat': g.fillStyle = rad(64, 60, 60, '#9a7ad8', '#4a3080'); g.beginPath(); g.moveTo(64, 70); g.lineTo(10, 40); g.lineTo(26, 72); g.lineTo(40, 60); g.lineTo(52, 80); g.lineTo(64, 70); g.lineTo(76, 80); g.lineTo(88, 60); g.lineTo(102, 72); g.lineTo(118, 40); g.closePath(); g.fill(); g.stroke(); g.beginPath(); g.arc(64, 66, 20, 0, 7); g.fill(); g.stroke(); eye(56, 62, 5, true); eye(72, 62, 5, true); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(58, 78); g.lineTo(62, 86); g.lineTo(66, 78); g.lineTo(70, 86); g.lineTo(74, 78); g.fill(); break;
    case 'goblin': g.fillStyle = rad(64, 46, 30, '#b6d07a', '#6f9440'); g.beginPath(); g.arc(64, 46, 26, 0, 7); g.fill(); g.stroke(); g.beginPath(); g.moveTo(38, 40); g.lineTo(14, 26); g.lineTo(40, 52); g.moveTo(90, 40); g.lineTo(114, 26); g.lineTo(88, 52); g.fill(); g.stroke(); g.fillStyle = rad(64, 88, 30, '#a67a50', '#6a4428'); rrect(g, 44, 70, 40, 36, 8); g.fill(); g.stroke(); g.fillStyle = '#7fa650'; rrect(g, 20, 74, 22, 12, 5); g.fill(); g.stroke(); rrect(g, 86, 74, 22, 12, 5); g.fill(); g.stroke(); eye(54, 44, 6, true); eye(74, 44, 6, true); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(50, 60); g.lineTo(56, 68); g.lineTo(60, 60); g.lineTo(68, 60); g.lineTo(72, 68); g.lineTo(78, 60); g.fill(); g.stroke(); break;
    case 'wolf': case 'wolf_king': { const big = id === 'wolf_king'; g.fillStyle = rad(64, 70, 60, big ? '#f0f2f8' : '#b8bfcc', big ? '#8a90a8' : '#5a6070'); g.beginPath(); g.ellipse(64, 76, 50, 30, 0, 0, 7); g.fill(); g.stroke(); g.beginPath(); g.arc(96, 56, 24, 0, 7); g.fill(); g.stroke(); g.beginPath(); g.moveTo(84, 36); g.lineTo(80, 14); g.lineTo(96, 32); g.moveTo(108, 36); g.lineTo(118, 16); g.lineTo(112, 38); g.fill(); g.stroke(); for (const x of [34, 54, 78, 96]) { g.fillRect(x, 96, 10, 18); g.strokeRect(x, 96, 10, 18); } eye(100, 54, 5, true); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(104, 68); g.lineTo(108, 78); g.lineTo(112, 68); g.lineTo(116, 76); g.lineTo(118, 66); g.fill(); g.stroke(); if (big) { g.fillStyle = '#e8c35a'; g.beginPath(); g.moveTo(80, 30); g.lineTo(86, 18); g.lineTo(92, 28); g.lineTo(98, 16); g.lineTo(104, 28); g.lineTo(110, 18); g.lineTo(114, 34); g.closePath(); g.fill(); g.stroke(); } break; }
    case 'shadow_knight': g.fillStyle = rad(64, 70, 50, '#4a4460', '#1c1826'); rrect(g, 34, 44, 60, 60, 10); g.fill(); g.stroke(); g.beginPath(); g.arc(64, 34, 22, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#ff5a5a'; g.fillRect(50, 30, 28, 6); g.fillStyle = rad(104, 60, 50, '#dde3f0', '#7a829a'); g.fillRect(100, 10, 8, 100); g.strokeRect(100, 10, 8, 100); g.fillStyle = '#6a4aa8'; g.beginPath(); g.moveTo(34, 50); g.lineTo(8, 110); g.lineTo(40, 104); g.fill(); g.stroke(); break;
    case 'demon_lord': g.fillStyle = rad(64, 80, 60, '#7a3a8e', '#2e1038'); g.beginPath(); g.moveTo(20, 118); g.quadraticCurveTo(10, 50, 64, 40); g.quadraticCurveTo(118, 50, 108, 118); g.closePath(); g.fill(); g.stroke(); g.beginPath(); g.arc(64, 36, 22, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#ff4a4a'; g.beginPath(); g.moveTo(46, 24); g.lineTo(28, 2); g.lineTo(50, 14); g.moveTo(82, 24); g.lineTo(100, 2); g.lineTo(78, 14); g.fill(); g.stroke(); eye(56, 36, 5, true); eye(74, 36, 5, true); g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(64, 84, 10, 0, 7); g.fill(); g.stroke(); break;
    default: g.fillStyle = rad(64, 70, 40, '#e86a6a', '#8a2a2a'); g.beginPath(); g.arc(64, 70, 40, 0, 7); g.fill(); g.stroke(); eye(50, 64, 7); eye(78, 64, 7);
  }
  return c;
}
function objectCanvas(kind) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 160; const g = c.getContext('2d'); g.scale(2, 2);
  const ink = 'rgba(30,20,30,.8)'; g.lineWidth = 1.6; g.strokeStyle = ink;
  const rad = (x, y, r, c0, c1) => { const gr = g.createRadialGradient(x, y, r * 0.1, x, y, r); gr.addColorStop(0, c0); gr.addColorStop(1, c1); return gr; };
  switch (kind) {
    case 'chest': case 'chest_open': g.fillStyle = '#8a5a3a'; rrect(g, 8, 36, 48, 34, 5); g.fill(); g.stroke(); g.fillStyle = kind === 'chest_open' ? '#5a3a26' : '#a06a40'; rrect(g, 8, 24, 48, 18, 6); g.fill(); g.stroke(); g.fillStyle = '#e2bd5a'; g.fillRect(28, 38, 8, 12); g.strokeRect(28, 38, 8, 12); g.fillRect(8, 44, 48, 3); if (kind === 'chest_open') { g.fillStyle = rad(32, 30, 16, 'rgba(255,246,190,1)', 'rgba(255,246,190,0)'); g.beginPath(); g.arc(32, 30, 16, 0, 7); g.fill(); } break;
    case 'save': g.fillStyle = rad(32, 40, 30, '#dffaff', '#3fb8e8'); g.beginPath(); g.moveTo(32, 6); g.lineTo(50, 40); g.lineTo(32, 72); g.lineTo(14, 40); g.closePath(); g.fill(); g.stroke(); g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.moveTo(30, 14); g.lineTo(38, 36); g.lineTo(26, 36); g.fill(); break;
    case 'wisp': g.fillStyle = rad(32, 44, 30, '#eafcff', '#4fb8ff'); g.beginPath(); g.moveTo(32, 6); g.quadraticCurveTo(58, 36, 46, 62); g.quadraticCurveTo(32, 76, 18, 62); g.quadraticCurveTo(6, 36, 32, 6); g.fill(); g.fillStyle = '#2a2030'; g.beginPath(); g.arc(27, 50, 2.5, 0, 7); g.arc(37, 50, 2.5, 0, 7); g.fill(); break;
    case 'fire': g.fillStyle = rad(32, 50, 30, '#fff3a0', '#ff6a2e'); g.beginPath(); g.moveTo(32, 6); g.quadraticCurveTo(60, 40, 46, 66); g.quadraticCurveTo(32, 78, 18, 66); g.quadraticCurveTo(4, 40, 32, 6); g.fill(); break;
    case 'golem_door': g.fillStyle = rad(32, 40, 40, '#a7a7b2', '#5a5a66'); rrect(g, 6, 8, 52, 68, 10); g.fill(); g.stroke(); g.fillStyle = '#3a3a46'; g.beginPath(); g.arc(22, 34, 6, 0, 7); g.arc(42, 34, 6, 0, 7); g.fill(); g.beginPath(); g.moveTo(18, 54); g.quadraticCurveTo(32, 48, 46, 54); g.stroke(); g.fillStyle = '#fff'; g.font = 'bold 14px sans-serif'; g.fillText('Zz', 44, 22); break;
    case 'star_door': g.fillStyle = rad(32, 40, 44, '#3a3460', '#1a1830'); rrect(g, 8, 4, 48, 74, 8); g.fill(); g.stroke(); g.fillStyle = '#ffe28a'; for (const [x, y] of [[20, 20], [40, 30], [28, 48], [44, 58], [18, 62]]) { g.beginPath(); g.arc(x, y, 2.5, 0, 7); g.fill(); } g.strokeStyle = 'rgba(255,226,138,.7)'; g.lineWidth = 1; g.beginPath(); g.moveTo(20, 20); g.lineTo(40, 30); g.lineTo(28, 48); g.lineTo(44, 58); g.stroke(); break;
    default: g.fillStyle = '#f0f'; g.fillRect(16, 16, 32, 48);
  }
  return c;
}
// 圖片資源：manifest 列出的才去載；載到時換掉佔位
const imgCache = new Map();
function hasAsset(url) { return assetFiles.has(url.replace(/^\/assets\/rpg\//, '')); }
function spriteTex(src) { const t = src instanceof THREE.Texture ? src : new THREE.CanvasTexture(src); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t; }
function assetTexture(url, fallbackCanvas, onLoad) {
  if (imgCache.has(url)) { const e = imgCache.get(url); if (e.loaded) onLoad?.(e.tex); return e.fallbackTex; }
  const fallbackTex = spriteTex(fallbackCanvas);
  const entry = { fallbackTex, loaded: false, tex: null, waiters: [onLoad].filter(Boolean) };
  imgCache.set(url, entry);
  if (!hasAsset(url)) return fallbackTex;
  const img = new Image();
  img.onload = () => { entry.loaded = true; entry.tex = spriteTex(new THREE.Texture(img)); for (const w of entry.waiters) w(entry.tex); entry.waiters = []; };
  img.onerror = () => { entry.waiters = []; };
  img.src = url;
  return fallbackTex;
}

// ---------- 地圖建構：立體模型盤 ----------
const GROUND_BY_CHAR = { '.': 'grass', '=': 'road', '*': 'grass', 'D': 'road', 's': 'grass', ':': 'carpet', ',': 'sand', '_': 'stone', 'T': 'grass', 'H': 'grass', 'R': 'grass', '^': 'grass', 'f': 'grass', '#': null, 'W': 'floor', '~': null, 'b': null, '-': null };
let mapObjs = [], mapLights = [], waterMats = [], flames = [];
const worldDecor = new Map();
let curTheme = THEMES.field;
function disposeObj(o) { o.traverse?.((n) => { n.geometry?.dispose?.(); if (n.material) (Array.isArray(n.material) ? n.material : [n.material]).forEach((m) => { if (!m.userData.shared) m.dispose(); }); }); }
function instanced(geo, mats, cells, place) {
  const mesh = new THREE.InstancedMesh(geo, mats, cells.length);
  const m4 = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), col = new THREE.Color();
  cells.forEach((cell, i) => { s.set(1, 1, 1); q.identity(); const c = place(cell, p, q, s, i); m4.compose(p, q, s); mesh.setMatrixAt(i, m4); if (c) { col.set(c); mesh.setColorAt(i, col); } });
  mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = true; mesh.receiveShadow = true;
  worldGroup.add(mesh); mapObjs.push(mesh); return mesh;
}
function buildMap(m) {
  for (const o of mapObjs) { worldGroup.remove(o); disposeObj(o); }
  for (const l of mapLights) worldGroup.remove(l);
  mapObjs = []; mapLights = []; waterMats = []; flames = []; worldDecor.clear();
  const theme = m.theme || 'field', T = THEMES[theme] || THEMES.field; curTheme = T;
  skyMat.uniforms.top.value.setHex(T.skyTop); skyMat.uniforms.bottom.value.setHex(T.skyBot);
  scene.fog = new THREE.Fog(T.fog, T.fogNear, T.fogFar);
  sun.color.setHex(T.sun); sun.intensity = T.sunI; hemi.intensity = T.hemiI; renderer.toneMappingExposure = T.exposure;
  const rnd = mulberry(hash(m.id));
  const ground = new Map(), walls = [], houses = [], roofs = [], trees = [], flowers = [], mountains = [], waters = [], bridges = [], doors = [], gaps = [], fires = [];
  const push = (map_, k, v) => { if (!map_.has(k)) map_.set(k, []); map_.get(k).push(v); };
  const at = (c, r) => (m.tiles[r] || '')[c] || '#';
  for (let r = 0; r < m.h; r++) for (let c = 0; c < m.w; c++) {
    const ch = at(c, r);
    let kind = GROUND_BY_CHAR[ch] === undefined ? 'grass' : GROUND_BY_CHAR[ch];
    if (theme === 'interior' && (ch === '.' || ch === 'D' || ch === 's')) kind = 'floor';
    if (theme === 'town' && ch === '=') kind = 'stone';
    if (theme === 'castle' && (ch === '.' || ch === 's')) kind = 'stone';
    if (ch === '#' && theme !== 'castle') kind = 'grass';           // 野外的 # 是山壁 / 樹牆
    if (kind) push(ground, kind, [c, r]);
    if (ch === '#') walls.push([c, r]);
    if (ch === 'W') walls.push([c, r, 'W']);
    if (ch === 'H' || ch === 'R') houses.push([c, r]);
    if (ch === 'T') trees.push([c, r]);
    if (ch === '*') flowers.push([c, r]);
    if (ch === '^') mountains.push([c, r]);
    if (ch === '~') waters.push([c, r]);
    if (ch === 'b') bridges.push([c, r]);
    if (ch === 'D') doors.push([c, r]);
    if (ch === '-') gaps.push([c, r]);
    if (ch === 'f') fires.push([c, r]);
  }
  // 地面：有厚度的方塊，邊緣露出土層 → 浮在空中的模型盤
  const boxGeo = new THREE.BoxGeometry(1, 0.6, 1);
  const dirtMat = stdMat(tileTex('dirt', theme)); dirtMat.userData.shared = true;
  for (const [kind, cells] of ground) {
    const top = stdMat(tileTex(kind, theme), { roughness: kind === 'stone' || kind === 'floor' ? 0.75 : 0.95 });
    const mesh = instanced(boxGeo, [dirtMat, dirtMat, top, dirtMat, dirtMat, dirtMat], cells, ([c, r], p, q, s) => {
      const bump = kind === 'grass' ? (rnd() - 0.5) * 0.05 : 0;
      p.set(c + 0.5, -0.3 + bump, r + 0.5);
      if (kind === 'grass') { const k = 0.9 + rnd() * 0.2; return new THREE.Color(T.grass[Math.floor(rnd() * 3)]).multiplyScalar(k).lerp(new THREE.Color(0xffffff), 0.35); }
      return 0xffffff;
    });
    mesh.castShadow = false;
  }
  // 水：矮一層的沙底 + 半透明水面
  if (waters.length) {
    const sandMat = stdMat(tileTex('sand', theme)); 
    instanced(new THREE.BoxGeometry(1, 0.3, 1), [dirtMat, dirtMat, sandMat, dirtMat, dirtMat, dirtMat], waters, ([c, r], p) => { p.set(c + 0.5, -0.45, r + 0.5); return 0x9fb8c8; }).castShadow = false;
    const wmat = new THREE.MeshStandardMaterial({ map: tileTex('water', theme), transparent: true, opacity: 0.82, roughness: 0.15, metalness: 0.05, color: 0xdff4ff });
    wmat.map = wmat.map.clone(); wmat.map.needsUpdate = true; waterMats.push(wmat);
    const wm = instanced(new THREE.PlaneGeometry(1, 1), wmat, waters, ([c, r], p, q) => { p.set(c + 0.5, -0.12, r + 0.5); q.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)); return null; });
    wm.castShadow = false;
  }
  // 吊橋：木板
  if (bridges.length) { instanced(new THREE.BoxGeometry(0.9, 0.08, 1), stdMat(tileTex('bridge', theme)), bridges, ([c, r], p) => { p.set(c + 0.5, 0.0, r + 0.5); return null; }); for (const [c, r] of bridges) { const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 1), new THREE.MeshStandardMaterial({ color: 0x8a6a46, roughness: 0.9 })); rail.position.set(c + 0.07, 0.25, r + 0.5); rail.castShadow = true; worldGroup.add(rail); mapObjs.push(rail); const rail2 = rail.clone(); rail2.position.x = c + 0.93; worldGroup.add(rail2); mapObjs.push(rail2); } }
  // 斷掉的路：碎石
  for (const [c, r] of gaps) { const rub = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), new THREE.MeshStandardMaterial({ color: 0x6a5a4a, roughness: 1 })); rub.position.set(c + 0.3, -0.25, r + 0.4); worldGroup.add(rub); mapObjs.push(rub); }
  // 牆 / 山壁
  if (walls.length) {
    const wallTex = theme === 'castle' || theme === 'interior' || theme === 'town' ? 'bricks' : 'grass';
    const h = theme === 'castle' ? 1.8 : theme === 'interior' ? 1.5 : 1.1;
    const side = stdMat(tileTex(walls.some((w) => w[2] === 'W') ? (theme === 'interior' ? 'plaster' : 'bricks') : wallTex, theme)); const top = stdMat(tileTex(theme === 'castle' ? 'dark' : wallTex === 'grass' ? 'grass' : 'stone', theme));
    instanced(new THREE.BoxGeometry(1, h, 1), [side, side, top, side, side, side], walls, ([c, r], p, q, s) => { const jitter = wallTex === 'grass' ? 0.85 + rnd() * 0.3 : 1; s.set(1, jitter, 1); p.set(c + 0.5, h * jitter / 2, r + 0.5); return wallTex === 'grass' ? new THREE.Color(T.grass[1]).lerp(new THREE.Color(0xffffff), 0.3) : 0xffffff; });
  }
  // 房屋：牆體 + 斜屋頂（屋頂連成一片）
  if (houses.length) {
    const wallMat = stdMat(tileTex('plaster', theme));
    instanced(new THREE.BoxGeometry(1, 1.5, 1), wallMat, houses, ([c, r], p) => { p.set(c + 0.5, 0.75, r + 0.5); return null; });
    const roofMat = stdMat(tileTex('roof', theme), { roughness: 0.8 });
    const roofGeo = new THREE.BoxGeometry(1.08, 0.5, 1.08);
    instanced(roofGeo, roofMat, houses, ([c, r], p, q, s) => {
      // 判斷屋頂斜向：上下都是房屋 → 平；邊緣往外斜
      const up = at(c, r - 1), dn = at(c, r + 1), lf = at(c - 1, r), rt = at(c + 1, r);
      const isH = (ch) => ch === 'H' || ch === 'R';
      let tilt = 0, axis = 'x';
      if (!isH(up) && isH(dn)) { tilt = 0.5; axis = 'x'; } else if (!isH(dn) && isH(up)) { tilt = -0.5; axis = 'x'; }
      else if (!isH(lf) && isH(rt)) { tilt = -0.5; axis = 'z'; } else if (!isH(rt) && isH(lf)) { tilt = 0.5; axis = 'z'; }
      const ridge = tilt === 0 ? 0.25 : 0;
      p.set(c + 0.5, 1.5 + 0.25 + ridge, r + 0.5); q.setFromEuler(new THREE.Euler(axis === 'x' ? tilt : 0, 0, axis === 'z' ? tilt : 0)); s.set(1, 1, 1);
      return null;
    });
    // 窗戶（發光，吃到泛光）
    const winGeo = new THREE.PlaneGeometry(0.32, 0.36), winMat = new THREE.MeshStandardMaterial({ color: 0xffd98a, emissive: 0xffb84a, emissiveIntensity: theme === 'castle' ? 1.2 : 0.6, roughness: 0.4 });
    const wins = houses.filter(([c, r]) => !['H', 'R'].includes(at(c, r + 1)) && at(c, r + 1) !== 'D' && rnd() < 0.7);
    if (wins.length) instanced(winGeo, winMat, wins, ([c, r], p) => { p.set(c + 0.5, 0.95, r + 1.001); return null; }).castShadow = false;
  }
  // 門：門框 + 門板 + 暖光
  for (const [c, r] of doors) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.15, 0.16), new THREE.MeshStandardMaterial({ color: 0x5a3b26, roughness: 0.9 })); frame.position.set(c + 0.5, 0.575, r + 0.2); frame.castShadow = true; worldGroup.add(frame); mapObjs.push(frame);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), new THREE.MeshStandardMaterial({ color: 0xe2bd5a, metalness: 0.7, roughness: 0.3 })); knob.position.set(c + 0.68, 0.55, r + 0.3); worldGroup.add(knob); mapObjs.push(knob);
    if (mapLights.length < 4 && theme !== 'interior') { const l = new THREE.PointLight(0xffb866, 1.6, 4, 2); l.position.set(c + 0.5, 1.2, r + 0.9); worldGroup.add(l); mapLights.push(l); }
  }
  // 樹：樹幹 + 兩層樹冠（低多邊形、顏色隨機 → 手繪叢林感）
  if (trees.length) {
    const trunkMat = new THREE.MeshStandardMaterial({ color: T.trunk, roughness: 1 });
    instanced(new THREE.CylinderGeometry(0.09, 0.16, 1.0, 7), trunkMat, trees, ([c, r], p, q, s) => { const k = 0.85 + rnd() * 0.35; s.set(k, k, k); p.set(c + 0.5 + (rnd() - 0.5) * 0.25, 0.5 * k, r + 0.5 + (rnd() - 0.5) * 0.25); return null; });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
    const canopies = []; trees.forEach((t, i) => { canopies.push([...t, 0, i]); canopies.push([...t, 1, i]); if (rnd() < 0.5) canopies.push([...t, 2, i]); });
    const rt = mulberry(hash(m.id) + 1);
    instanced(new THREE.IcosahedronGeometry(0.55, 1), leafMat, canopies, ([c, r, layer], p, q, s) => {
      const k = 0.8 + rt() * 0.5, lift = layer === 0 ? 1.05 : layer === 1 ? 1.55 : 1.9, sz = layer === 0 ? 1.15 : layer === 1 ? 0.9 : 0.6;
      s.set(k * sz, k * sz * 0.9, k * sz); p.set(c + 0.5 + (rt() - 0.5) * 0.35, lift * k, r + 0.5 + (rt() - 0.5) * 0.35); q.setFromEuler(new THREE.Euler(rt() * 3, rt() * 3, rt() * 3));
      return new THREE.Color(T.leaf[Math.floor(rt() * 3)]).offsetHSL((rt() - 0.5) * 0.04, 0, (rt() - 0.5) * 0.08);
    });
  }
  // 花：小球
  if (flowers.length) {
    const cells = []; for (const f of flowers) for (let i = 0; i < 5; i++) cells.push(f);
    const fm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, emissive: 0x332211, emissiveIntensity: 0.3 });
    instanced(new THREE.SphereGeometry(0.07, 8, 6), fm, cells, ([c, r], p, q, s) => { p.set(c + 0.15 + rnd() * 0.7, 0.08 + rnd() * 0.08, r + 0.15 + rnd() * 0.7); const k = 0.7 + rnd() * 0.6; s.set(k, k, k); return ['#ff7aa8', '#ffd86a', '#ffffff', '#b58cff', '#ff9a5a'][Math.floor(rnd() * 5)]; }).castShadow = false;
    const stem = new THREE.MeshStandardMaterial({ color: 0x4f8f3e, roughness: 1 });
    instanced(new THREE.CylinderGeometry(0.015, 0.02, 0.14, 5), stem, cells, ([c, r], p) => { p.set(c + 0.5, 0.07, r + 0.5); return null; }).castShadow = false;
  }
  // 山
  if (mountains.length) { instanced(new THREE.ConeGeometry(0.75, 2.2, 6), new THREE.MeshStandardMaterial({ color: 0x8a8ea0, roughness: 1, flatShading: true }), mountains, ([c, r], p, q, s) => { const k = 0.8 + rnd() * 0.5; s.set(k, k, k); p.set(c + 0.5, 1.1 * k - 0.05, r + 0.5); q.setFromEuler(new THREE.Euler(0, rnd() * 3, 0)); return null; }); }
  // 鬼火 / 火：發光立牌 + 點光
  for (const [c, r] of fires) addFlame(c + 0.5, r + 0.5, 'fire');
  // 室內：天花板的陰影感 → 不畫天花，改用深色霧 + 牆頂收邊
}
function addFlame(x, z, kind) {
  const tex = assetTexture(`/assets/rpg/objects/${kind}.png`, objectCanvas(kind), (t) => { mat.map = t; mat.needsUpdate = true; });
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.2, depthWrite: false, color: 0xffffff, toneMapped: false });
  const sp = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.15), mat); sp.position.set(x, 0.55, z);
  const light = new THREE.PointLight(kind === 'fire' ? 0xff9a3a : 0x6fd0ff, 2.2, 5, 2); light.position.set(x, 0.9, z);
  worldGroup.add(sp); worldGroup.add(light); mapObjs.push(sp); mapLights.push(light); flames.push({ sp, light, kind });
}

// ---------- 實體（角色、NPC、物件、敵人、投射物）：面向鏡頭的立牌，會投影子 ----------
const entities = new Map();
const blobGeo = new THREE.CircleGeometry(0.34, 20), ringGeo = new THREE.RingGeometry(0.33, 0.42, 32);
function makeShadow(k = 1) { const s = new THREE.Mesh(blobGeo, new THREE.MeshBasicMaterial({ color: 0x1a1020, transparent: true, opacity: 0.28, depthWrite: false })); s.rotation.x = -Math.PI / 2; s.position.y = 0.012; s.scale.set(k, k, 1); return s; }
function billboardMat(tex) { return new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, toneMapped: true }); }
function billboard(mat, w, h) {
  const geo = new THREE.PlaneGeometry(w, h, 1, 8); geo.translate(0, h / 2, 0);   // 直向切 8 段：待機呼吸要讓腰部以上單獨伸縮
  const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true; mesh.receiveShadow = false;
  mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: mat.map, alphaTest: 0.5 });
  return mesh;
}
// 合成好的行走圖貼圖快取（同外觀 + 同表情共用一張，切表情不必每次重畫）
const sheetTexCache = new Map();
function charSheetTex(look, expr) {
  const key = `${partsVersion}|${expr}|${lookKey(look || {})}`;
  let t = sheetTexCache.get(key);
  if (!t) { if (sheetTexCache.size > 48) { for (const v of sheetTexCache.values()) v.dispose(); sheetTexCache.clear(); } t = spriteTex(charSheetCanvas(look, expr)); sheetTexCache.set(key, t); }
  return t;
}
// 隊伍成員的笑臉行走圖趁空檔先合成，第一次切表情時不卡
const prewarmed = new Set();
function prewarmExpr(look) {
  const k = `${partsVersion}|${lookKey(look || {})}`; if (prewarmed.has(k)) return; prewarmed.add(k);
  const v = partsVersion, later = window.requestIdleCallback || ((f) => setTimeout(f, 400));
  // 零件圖還在陸續載入時（partsVersion 一直變）先不合成，等穩定下來再做，避免白做
  later(() => setTimeout(() => { if (v === partsVersion) for (const ex of ['smile']) charSheetTex(look, ex); else prewarmed.delete(k); }, 800));
}
function charEntity(key, spriteId, look = null, expr = 'neutral', group = entityGroup) {
  let e = entities.get(key);
  const lk = `${partsVersion}|${expr}|${lookKey(look || {})}`;
  if (e) {
    if (e.spriteId !== spriteId) { destroyEntity(key); e = null; }
    else { if (e.lookKey !== lk && !e.pngSheet) { e.lookKey = lk; e.setTex(charSheetTex(look, expr)); } return e; }   // 外觀或表情變了就換貼圖
  }
  const mat = billboardMat(null);
  const sp = billboard(mat, 1.0, 1.333);
  const shadow = makeShadow();
  e = { key, spriteId, lookKey: lk, kind: 'char', sprite: sp, mat, shadow, group, pos: null, frame: 0, facing: 'down', tint: new THREE.Color(1, 1, 1) };
  const setTex = (t) => {
    const tex = t.clone(); tex.needsUpdate = true; e.tex?.dispose();   // 換表情 / 外觀時釋放舊的複本
    // 4 欄 × 8 列（8 方向）為準；舊的 4 欄 × 4 列圖也能用（高寬比 < 2 就當 4 列）
    const img = t.image; e.rows = img && img.width && img.height / img.width < 2 ? 4 : 8;
    tex.repeat.set(1 / 4, 1 / e.rows); e.tex = tex; mat.map = tex; mat.needsUpdate = true; sp.customDepthMaterial.map = tex; sp.customDepthMaterial.needsUpdate = true; applyFrame(e);
  };
  e.setTex = setTex;
  // 整張角色圖 PNG（sprites/<sprite>.png）優先；否則用骨架 + 零件合成
  const sheetUrl = `/assets/rpg/sprites/${spriteId}.png`;
  if (hasAsset(sheetUrl)) { e.pngSheet = true; setTex(assetTexture(sheetUrl, charSheetCanvas(look), setTex)); }
  else setTex(charSheetTex(look, expr));
  group.add(sp); group.add(shadow); entities.set(key, e);
  return e;
}
// 待機呼吸：腳不動，腰部以上隨呼吸微微變高、胸口微微變寬（頭只跟著上下，不變寬）。
// amt 0 = 不呼吸（走路 / 攻擊 / 倒下），1 = 完整呼吸；中間平滑過渡，不會一停下來就跳。
function breathe(e, amt, t, waist = 0.42, period = 2.8, depth = 1) {
  const pos = e.sprite.geometry.attributes.position;
  if (!e.basePos) { e.basePos = Float32Array.from(pos.array); let H = 0; for (let i = 1; i < e.basePos.length; i += 3) H = Math.max(H, e.basePos[i]); e.baseH = H; e.phase = Math.random(); e.breath = 0; }
  e.breath += (amt - e.breath) * 0.12;
  if (e.breath < 0.003) { if (!e.flat) { pos.array.set(e.basePos); pos.needsUpdate = true; e.flat = true; } return; }
  e.flat = false;
  const s = 0.5 - 0.5 * Math.cos((t / period + e.phase) * Math.PI * 2), k = s * e.breath * depth, H = e.baseH, wy = waist * H;
  for (let i = 0; i < pos.count; i++) {
    const x = e.basePos[i * 3], y = e.basePos[i * 3 + 1];
    if (y <= wy) { pos.array[i * 3] = x; pos.array[i * 3 + 1] = y; continue; }
    const u = (y - wy) / (H - wy), chest = Math.sin(Math.min(1, u * 1.4) * Math.PI);
    pos.array[i * 3 + 1] = y + (y - wy) * 0.026 * k;
    pos.array[i * 3] = x * (1 + 0.02 * k * chest);
  }
  pos.needsUpdate = true;
}
function applyFrame(e) { if (!e.tex) return; const rows = e.rows || 8, row = (rows === 4 ? DIR_ROW4 : DIR_ROW)[e.facing] ?? 0; e.tex.offset.set(e.frame / 4, 1 - (row + 1) / rows); }
function imageEntity(key, kind, id, w, h, url) {
  let e = entities.get(key);
  if (e) { if (e.spriteId !== id) { destroyEntity(key); e = null; } else return e; }
  const fallback = kind === 'enemy' ? enemyCanvas(id) : objectCanvas(id);
  const mat = billboardMat(null);
  const sp = billboard(mat, w, h);
  const shadow = makeShadow(w * 0.9);
  e = { key, spriteId: id, kind, sprite: sp, mat, shadow, group: entityGroup, pos: null, baseScale: [w, h], tint: new THREE.Color(1, 1, 1) };
  const setTex = (t) => { mat.map = t; mat.needsUpdate = true; sp.customDepthMaterial.map = t; sp.customDepthMaterial.needsUpdate = true; };
  setTex(assetTexture(url, fallback, setTex));
  entityGroup.add(sp); entityGroup.add(shadow); entities.set(key, e);
  return e;
}
function destroyEntity(key) { const e = entities.get(key); if (!e) return; e.group.remove(e.sprite); e.group.remove(e.shadow); if (e.ring) { e.group.remove(e.ring); e.ring.material.dispose(); } e.mat.dispose(); e.sprite.geometry.dispose(); entities.delete(key); }
function pruneEntities(keep) { for (const k of [...entities.keys()]) if (!keep.has(k)) destroyEntity(k); }
const camQuat = new THREE.Quaternion(), camYawQuat = new THREE.Quaternion(), Y_AXIS = new THREE.Vector3(0, 1, 0);
let billK = 1;
// 立牌保持直立、只左右轉向鏡頭，高度依鏡頭俯角拉長（1 / cos 俯角）：畫面上比例和完全朝向鏡頭時一樣，
// 但上半身不會往後倒，站在建築或牆正前方時頭不會插進牆裡。sy = 這一幀要額外套的垂直縮放
function faceCamera(mesh, sy = 1) { mesh.quaternion.copy(camYawQuat); mesh.scale.y = sy * billK; }

// ---------- 鏡頭 ----------
const camPos = new THREE.Vector3(10, 9, 14), camLook = new THREE.Vector3(10, 0.5, 8);
let shake = 0, jumpCam = true, zoomK = 1;
function updateCamera(dt) {
  let wantPos, wantLook;
  const fight = !!(state?.encounter);
  const wantZoom = fight ? 1.12 : 1;
  zoomK += (wantZoom - zoomK) * (1 - Math.pow(0.02, dt));
  if (state?.hero) {
    let h = interpHero();
    // 雙人：鏡頭往 2P 偏三成，兩個人都在畫面裡
    let q = state.p2?.active && state.party?.[1];
    if (q) q = ipos(`pc:${q.id}`, q.x, q.y);
    if (q) h = { x: h.x * 0.7 + q.x * 0.3, y: h.y * 0.7 + q.y * 0.3 };
    wantLook = new THREE.Vector3(h.x, 0.5, h.y - 0.3);
    wantPos = new THREE.Vector3(h.x, 8.4 * zoomK, h.y + 6.9 * zoomK);
  } else { wantLook = new THREE.Vector3(10, 0, 8); wantPos = new THREE.Vector3(10, 10, 16); }
  const k = 1 - Math.pow(0.0005, dt);
  if (jumpCam) { camPos.copy(wantPos); camLook.copy(wantLook); jumpCam = false; } else { camPos.lerp(wantPos, k); camLook.lerp(wantLook, k); }
  camera.position.copy(camPos);
  if (shake > 0) { camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake; shake = Math.max(0, shake - dt * 1.6); }
  camera.lookAt(camLook);
  camera.updateMatrixWorld(); camQuat.copy(camera.quaternion);
  { const dx = camPos.x - camLook.x, dz = camPos.z - camLook.z, dy = camPos.y - camLook.y;
    camYawQuat.setFromAxisAngle(Y_AXIS, Math.atan2(dx, dz));
    billK = Math.min(1.8, 1 / Math.cos(Math.atan2(dy, Math.hypot(dx, dz)))); }
  // 陽光 / 陰影範圍跟著主角
  sun.target.position.copy(camLook); sun.position.set(camLook.x - 7, 13, camLook.z + 5);
  // 景深對焦在主角
  bokeh.uniforms.focus.value = camPos.distanceTo(camLook);
}
// ---------- 平滑移動：快照緩衝 + 伺服器時間內插 ----------
// 伺服器每秒送 30 次位置，但經過 Wi-Fi / 通道時常常幾包擠在一起到、又停一下，直接用最新位置會一格一格跳。
// 做法：每包記下伺服器時間 now，畫面固定「慢一點點」（約 60~200ms，看網路抖動自動調）播放，
// 在前後兩包之間線性內插；主角、隊友、NPC、敵人、投射物都一樣。換地圖或瞬移（一次差 2 格以上）直接跳過去。
const snaps = [];                 // { t, map, P: Map(key -> [x, y]) }
let clockOff = null, lateN = 0, jitter = 0.03, renderT = null;
function snapPositions(s) {
  const P = new Map();
  if (s.hero) P.set('hero', [s.hero.x, s.hero.y]);
  for (const c of s.party || []) P.set(`pc:${c.id}`, [c.x, c.y]);
  for (const n of s.npcs || []) P.set(`npc:${n.id}`, [n.x, n.y]);
  for (const e of s.enemies || []) P.set(`en:${e.uid}`, [e.x, e.y]);
  for (const p of s.projectiles || []) P.set(`pr:${p.id}`, [p.x, p.y]);
  return P;
}
function pushSnap(s) {
  if (s.now == null) return;
  const mapId = s.map?.id ?? null, last = snaps[snaps.length - 1];
  if (last && (last.map !== mapId || s.now <= last.t - 0.001 || s.now - last.t > 1)) { snaps.length = 0; renderT = null; }
  if (last && s.now === last.t && snaps.length) snaps.pop();
  snaps.push({ t: s.now, map: mapId, P: snapPositions(s) });
  while (snaps.length > 3 && snaps[1].t < s.now - 1.2) snaps.shift();
  // 時鐘：本地時間 - 伺服器時間；取「最早到」的那包當基準（慢慢往上漂，跟得上時鐘飄移），
  // 連續很多包都比基準晚很多（伺服器卡過一次）才整個重設
  const o = performance.now() / 1000 - s.now;
  if (clockOff == null) clockOff = o;
  const late = o - clockOff;
  if (late < 0) { clockOff = o; lateN = 0; }
  else { clockOff += 0.0005; lateN = late > 0.35 ? lateN + 1 : 0; if (lateN > 20) { clockOff = o; lateN = 0; renderT = null; } }
  // 抖動估計：晚到量快升慢降；畫面延遲 = 基本 45ms + 抖動
  const j = Math.max(0, late); jitter += (j - jitter) * (j > jitter ? 0.3 : 0.02);
}
function interpDelay() { return Math.min(0.22, Math.max(0.06, 0.045 + jitter * 1.2)); }
function updateRenderClock(dt) {
  if (clockOff == null || !snaps.length) return;
  const want = performance.now() / 1000 - clockOff - interpDelay();
  if (renderT == null || Math.abs(want - renderT) > 0.4) renderT = want;
  else renderT += dt + (want - renderT) * Math.min(1, dt * 3);   // 播放時間平滑追上，不會倒退或忽快忽慢
}
// key 在 renderT 的內插位置；緩衝不夠時退回最新快照的 (x, y)
function ipos(key, x, y) {
  const L = snaps.length;
  if (L < 2 || renderT == null) return { x, y };
  const pt = (a) => ({ x: a[0], y: a[1] });
  if (renderT >= snaps[L - 1].t) {          // 播放追到最新一包了：沿最後的速度最多再推 50ms，之後停住
    const A = snaps[L - 2], B = snaps[L - 1], a = A.P.get(key), b = B.P.get(key);
    if (!b) return { x, y }; if (!a || Math.hypot(b[0] - a[0], b[1] - a[1]) > 2) return pt(b);
    const k = Math.min(renderT - B.t, 0.05) / Math.max(0.001, B.t - A.t);
    return { x: b[0] + (b[0] - a[0]) * k, y: b[1] + (b[1] - a[1]) * k };
  }
  let i = L - 2; while (i > 0 && snaps[i].t > renderT) i--;
  const A = snaps[i], B = snaps[i + 1], a = A.P.get(key), b = B.P.get(key);
  if (!a && !b) { for (let j = i + 2; j < L; j++) { const c = snaps[j].P.get(key); if (c) return pt(c); } return { x, y }; }
  if (!a) return pt(b); if (!b) return pt(a);
  if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 2) return pt(renderT - A.t < (B.t - A.t) / 2 ? a : b);
  const k = Math.max(0, Math.min(1, (renderT - A.t) / Math.max(0.001, B.t - A.t)));
  return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k };
}
function interpHero() { return state?.hero ? ipos('hero', state.hero.x, state.hero.y) : { x: 0, y: 0 }; }

// ---------- 戰鬥用 3D 特效（地面預告、揮擊弧、格擋、瞄準、技能範圍） ----------
const telegraphs = new Map();   // uid -> mesh
const transientFx = [];          // { mesh, t, dur, update }
function groundMat(color, opacity = 0.45) { return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }); }
function sectorGeo(r, angleDeg) { const a = angleDeg * Math.PI / 180; return new THREE.CircleGeometry(r, 24, -a / 2 + Math.PI / 2, a); }
function addTransient(mesh, dur, update) { mesh.renderOrder = 5; fxGroup.add(mesh); transientFx.push({ mesh, t: 0, dur, update }); }
function updateTransients(dt) {
  for (let i = transientFx.length - 1; i >= 0; i--) { const f = transientFx[i]; f.t += dt; const k = f.t / f.dur; if (k >= 1) { fxGroup.remove(f.mesh); disposeObj(f.mesh); transientFx.splice(i, 1); continue; } f.update(f.mesh, k); }
}
function syncTelegraphs(dt, t) {
  const keep = new Set();
  for (const en of state?.enemies || []) {
    if (!en.windup || !en.alive) continue;
    keep.add(en.uid);
    let tg = telegraphs.get(en.uid);
    const w = en.windup;
    if (!tg || tg.type !== w.type) {
      if (tg) { fxGroup.remove(tg.mesh); disposeObj(tg.mesh); }
      let mesh;
      if (w.type === 'slam') mesh = new THREE.Mesh(new THREE.RingGeometry(0.05, w.radius || 2, 40), groundMat(0xff5a3a, 0.4));
      else if (w.type === 'charge' || w.type === 'projectile') mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.6, w.type === 'charge' ? 5.5 : (w.range || 7)), groundMat(0xff8a3a, 0.35));
      else if (w.type === 'strike') mesh = new THREE.Mesh(sectorGeo((w.range || 1) + 0.4, 90), groundMat(0xff5a3a, 0.45));
      else mesh = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.8, 32), groundMat(w.type === 'buff' ? 0xffd25a : 0x9a5aff, 0.5));
      mesh.rotation.x = -Math.PI / 2; mesh.renderOrder = 4; fxGroup.add(mesh);
      tg = { mesh, type: w.type }; telegraphs.set(en.uid, tg);
    }
    const prog = Math.min(1, w.t / (w.dur || 1)), mesh = tg.mesh;
    const ep = ipos(`en:${en.uid}`, en.x, en.y);
    const ang = Math.atan2(w.dx || 0, -(w.dy || 1));
    if (w.type === 'slam') { mesh.position.set(ep.x, 0.03, ep.y); mesh.scale.set(1, 1, 1); mesh.material.opacity = 0.2 + 0.35 * prog + 0.1 * Math.sin(t * 20); }
    else if (w.type === 'charge' || w.type === 'projectile') { const L = w.type === 'charge' ? 5.5 : (w.range || 7); mesh.position.set(ep.x + (w.dx || 0) * L / 2, 0.03, ep.y + (w.dy || 1) * L / 2); mesh.rotation.set(-Math.PI / 2, 0, -ang); mesh.material.opacity = 0.15 + 0.3 * prog; }
    else if (w.type === 'strike') { mesh.position.set(ep.x, 0.03, ep.y); mesh.rotation.set(-Math.PI / 2, 0, -ang); mesh.material.opacity = 0.2 + 0.4 * prog; }
    else { mesh.position.set(ep.x, 0.03, ep.y); mesh.scale.setScalar(1 + prog * 1.5); }
  }
  for (const [uid, tg] of telegraphs) if (!keep.has(uid)) { fxGroup.remove(tg.mesh); disposeObj(tg.mesh); telegraphs.delete(uid); }
}
// 主角狀態視覺：格擋盾、瞄準箭頭、蓄力光
const guardMesh = new THREE.Mesh(new THREE.SphereGeometry(0.75, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x7fc8ff, transparent: true, opacity: 0.28, depthWrite: false, toneMapped: false })); guardMesh.visible = false; fxGroup.add(guardMesh);
const aimMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 6), groundMat(0xffd25a, 0.45)); aimMesh.rotation.x = -Math.PI / 2; aimMesh.visible = false; fxGroup.add(aimMesh);
const aimTip = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.6, 3), groundMat(0xffd25a, 0.7)); aimTip.visible = false; fxGroup.add(aimTip);
const chargeLight = new THREE.PointLight(0xffd25a, 0, 4, 2); fxGroup.add(chargeLight);
const heroRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 32), groundMat(0xffe9a8, 0.55)); heroRing.rotation.x = -Math.PI / 2; heroRing.visible = false; fxGroup.add(heroRing);

// ---------- 每幀：實體 ----------
let lastMapId = null;
function syncEntities(dt, t) {
  const keep = new Set();
  if (!state) return;
  if (state.map?.id !== lastMapId) { lastMapId = state.map?.id; jumpCam = true; for (const [uid, tg] of telegraphs) { fxGroup.remove(tg.mesh); telegraphs.delete(uid); } }
  const fight = !!state.encounter, C = state.combat;
  const hero = interpHero();
  for (const R of Object.values(rangeInd)) R.g.visible = false;
  // 隊伍
  state.party.forEach((c, i) => {
    const key = `pc:${c.id}`; keep.add(key);
    const e = charEntity(key, c.sprite, c.look, c.expr || 'neutral'); prewarmExpr(c.look);
    e.pos = i === 0 ? hero : ipos(key, c.x, c.y);
    e.facing = c.facing; e.frame = c.moving ? [0, 1, 0, 3][Math.floor(t * 7 + i) % 4] : 0;
    const CC = i === 0 ? C : i === 1 && state.p2?.active ? state.combat2 : null;   // 1P / 2P 的出招、受傷
    const atk = trackAttack(e, CC?.attack);
    if (atk) { e.facing = facingOf(atk.dx, atk.dy); e.frame = atk.p < 0.3 ? 1 : 3; }
    applyFrame(e);
    const hurt = CC?.hurt; const dead = !c.alive;
    e.mat.color.setRGB(1, hurt ? 0.55 : 1, hurt ? 0.55 : 1); if (dead) e.mat.color.setRGB(0.5, 0.5, 0.6);
    const pose = attackPose(atk);
    e.sprite.position.set(e.pos.x + pose.ox, (c.moving ? Math.abs(Math.sin(t * 14 + i)) * 0.04 : 0) + (dead ? -0.25 : 0) + pose.oy, e.pos.y + 0.18 + pose.oz);
    // 雙人時腳下有 1P（金）/ 2P（藍）光圈，一眼分得出誰是誰
    const showRing = !!state.p2?.active && i < 2;
    if (showRing && !e.ring) { e.ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: i === 0 ? 0xffd34d : 0x6fc8ff, transparent: true, opacity: 0.85, depthWrite: false })); e.ring.rotation.x = -Math.PI / 2; e.group.add(e.ring); }
    if (e.ring) { e.ring.visible = showRing; e.ring.position.set(e.pos.x, 0.02, e.pos.y); e.ring.material.opacity = (dead ? 0.35 : 0.85) * (0.8 + 0.2 * Math.sin(t * 4)); }
    e.shadow.position.set(e.pos.x, 0.012, e.pos.y); faceCamera(e.sprite, pose.sy); e.sprite.scale.x = pose.sx; if (pose.lean) e.sprite.rotateZ(pose.lean); e.sprite.visible = true;
    breathe(e, c.moving || dead || atk ? 0 : 1, t + i * 0.7);
    if (i < 2) rangeIndicator(i === 0 ? 'A' : 'B', i === 0 || state.p2?.active ? CC?.next : null, e.pos, dead, t);
  });
  // NPC
  for (const n of state.npcs) {
    const key = `npc:${n.id}`; keep.add(key);
    const e = charEntity(key, n.sprite, n.look, n.expr || 'neutral');
    e.facing = n.facing; e.frame = n.moving ? [0, 1, 0, 3][Math.floor(t * 6) % 4] : 0; applyFrame(e);
    const np = ipos(key, n.x, n.y);
    e.sprite.position.set(np.x, 0, np.y + 0.18); e.shadow.position.set(np.x, 0.012, np.y); faceCamera(e.sprite); e.sprite.visible = true;
    breathe(e, n.moving ? 0 : 1, t);
  }
  // 物件
  for (const o of state.objects) {
    const key = `obj:${o.id}`; keep.add(key);
    const id = o.kind === 'chest' ? (o.opened ? 'chest_open' : 'chest') : o.sprite;
    const e = imageEntity(key, 'object', id, 0.9, 1.1, `/assets/rpg/objects/${id}.png`);
    const glow = o.kind === 'save' || id === 'wisp' || id === 'star_door';
    const bob = glow ? Math.sin(t * 2.5) * 0.08 + 0.1 : 0;
    e.sprite.position.set(o.x, bob, o.y + 0.15); e.shadow.position.set(o.x, 0.012, o.y); faceCamera(e.sprite); e.sprite.visible = true;
    if (glow && !e.light) { e.light = new THREE.PointLight(id === 'wisp' ? 0x6fd0ff : id === 'star_door' ? 0xffe28a : 0x7fe0ff, 1.8, 4, 2); e.light.position.set(o.x, 0.8, o.y); entityGroup.add(e.light); const d0 = destroyEntity; e._light = e.light; }
    if (e.light) e.light.intensity = 1.4 + Math.sin(t * 3) * 0.4;
  }
  // 敵人
  for (const en of state.enemies || []) {
    const key = `en:${en.uid}`; keep.add(key);
    const sz = 1.25 * (en.size || 1);
    const e = imageEntity(key, 'enemy', en.sprite, sz, sz, `/assets/rpg/enemies/${en.sprite}.png`);
    e.pos = ipos(key, en.x, en.y);
    e.deadT = en.alive ? 0 : (e.deadT || 0) + dt;
    const alpha = en.alive ? 1 : Math.max(0, 1 - e.deadT / 0.8);
    e.mat.opacity = alpha; e.mat.transparent = true;
    e.mat.color.setRGB(1, en.hit ? 0.35 : 1, en.hit ? 0.35 : 1);
    if (en.buffed) e.mat.color.lerp(new THREE.Color(1, 0.85, 0.5), 0.3);
    let y = en.fly ? 0.75 + Math.sin(t * 3 + hash(en.uid) % 7) * 0.12 : 0;
    let sx = sz, sy = sz;
    if (en.windup) { const p = Math.min(1, en.windup.t / (en.windup.dur || 1)); sx = sz * (1 + 0.08 * Math.sin(t * 24) * p); sy = sz * (1 - 0.08 * p); }
    if (en.charging) { sx = sz * 1.15; sy = sz * 0.9; }
    if (!en.alive) { y += e.deadT * 0.6; sx = sz * (1 + e.deadT * 0.3); }
    // 敵人立繪只有一張（朝左）：面向右側的方向就水平鏡射，背面維持原圖
    const flip = en.facing && en.facing.includes('right') ? -1 : 1;
    e.sprite.scale.set(flip * sx / e.baseScale[0], sy / e.baseScale[1], 1);
    e.sprite.position.set(e.pos.x, y, e.pos.y + 0.12); e.shadow.position.set(e.pos.x, 0.012, e.pos.y); e.shadow.material.opacity = 0.28 * alpha; e.shadow.scale.setScalar(sz * 0.9 * (en.fly ? 0.7 : 1));
    faceCamera(e.sprite, sy / e.baseScale[1]); e.sprite.visible = alpha > 0.02; e.shadow.visible = alpha > 0.02;
    // 敵人也會呼吸（立繪只有一張，用整體起伏表現）：蓄力 / 衝撞 / 倒下時停，體型越大呼吸越慢
    breathe(e, en.alive && !en.windup && !en.charging ? 1 : 0, t, 0.22, 1.9 + 0.6 * (en.size || 1), 1.3);
    e.sprite.castShadow = en.alive;
  }
  // 投射物：發光球
  for (const p of state.projectiles || []) {
    const key = `pr:${p.id}`; keep.add(key);
    let e = entities.get(key);
    if (!e) {
      const col = p.owner === 'party' ? (p.kind === 'fire' ? 0xff8a3a : 0x8ad8ff) : 0xb86aff;
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), new THREE.MeshBasicMaterial({ color: col, toneMapped: false }));
      const light = new THREE.PointLight(col, 2.5, 3, 2); mesh.add(light);
      const halo = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.25, depthWrite: false, toneMapped: false })); mesh.add(halo);
      e = { key, spriteId: 'proj', kind: 'proj', sprite: mesh, mat: mesh.material, shadow: makeShadow(0.5), group: entityGroup, pos: { x: p.x, y: p.y } };
      entityGroup.add(mesh); entityGroup.add(e.shadow); entities.set(key, e);
    }
    e.pos = ipos(key, p.x, p.y);
    e.sprite.position.set(e.pos.x, 0.6 + Math.sin(t * 12) * 0.03, e.pos.y); e.shadow.position.set(e.pos.x, 0.012, e.pos.y);
  }
  // 清掉消失的實體（連帶燈）
  for (const k of [...entities.keys()]) if (!keep.has(k)) { const e = entities.get(k); if (e.light) entityGroup.remove(e.light); destroyEntity(k); }
  // 主角狀態
  if (C && state.hero) {
    const hx = hero.x, hy = hero.y;
    guardMesh.visible = !!C.guard; guardMesh.position.set(hx, 0.05, hy); guardMesh.material.opacity = 0.2 + 0.12 * Math.sin(t * 14);
    if (C.aim) { const rad = C.aim.deg * Math.PI / 180, dx = Math.sin(rad), dy = -Math.cos(rad); aimMesh.visible = true; aimMesh.position.set(hx + dx * 3, 0.04, hy + dy * 3); aimMesh.rotation.set(-Math.PI / 2, 0, -Math.atan2(dx, -dy)); aimTip.visible = true; aimTip.position.set(hx + dx * 6.1, 0.05, hy + dy * 6.1); aimTip.rotation.set(Math.PI / 2, 0, -Math.atan2(dx, -dy)); aimTip.rotation.set(0, -Math.atan2(dx, -dy), -Math.PI / 2); } else { aimMesh.visible = false; aimTip.visible = false; }
    chargeLight.position.set(hx, 0.8, hy); chargeLight.intensity = C.charged ? 2.5 + Math.sin(t * 10) : 0;
    heroRing.visible = fight; heroRing.position.set(hx, 0.02, hy); heroRing.material.opacity = 0.35 + 0.2 * Math.sin(t * 4);
  } else { guardMesh.visible = aimMesh.visible = aimTip.visible = heroRing.visible = false; chargeLight.intensity = 0; }
  // 水波 / 火光
  for (const wm of waterMats) { wm.map.offset.x += dt * 0.015; wm.map.offset.y += dt * 0.008; }
  for (const f of flames) { f.light.intensity = 2.0 + Math.sin(t * 7 + f.sp.position.z) * 0.5; faceCamera(f.sp, 1 + 0.12 * Math.sin(t * 9 + f.sp.position.x)); }
  syncTelegraphs(dt, t); updateTransients(dt);
}

// ---------- 事件 → 特效（3D + 2D） ----------
const seenFx = new Set();
const bursts = [], numbers = [];
let flashA = 0, flashColor = '255,255,255', banner = null;
function project(x, y, z) { const p = new THREE.Vector3(x, y, z).project(camera); return { x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight, z: p.z }; }
function entityScreen(key, yOff = 0.8) { const e = entities.get(key); if (!e) return null; const v = e.sprite.getWorldPosition(new THREE.Vector3()); return project(v.x, v.y + yOff, v.z); }
function worldScreen(x, y, h = 1.0) { return project(x, h, y); }
function ringBurst(x, y, r, color, dur = 0.5) { const mesh = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.3, 32), groundMat(color, 0.8)); mesh.rotation.x = -Math.PI / 2; mesh.position.set(x, 0.05, y); addTransient(mesh, dur, (m, k) => { m.scale.setScalar(0.3 + r * k * 3.3); m.material.opacity = 0.8 * (1 - k); }); }
function sparkBurst(x, y, color, n = 10, h = 0.6) {
  const g = new THREE.Group(); const dirs = [];
  for (let i = 0; i < n; i++) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), new THREE.MeshBasicMaterial({ color, toneMapped: false })); g.add(s); dirs.push([(Math.random() - 0.5) * 3, Math.random() * 3 + 1, (Math.random() - 0.5) * 3]); }
  g.position.set(x, h, y);
  addTransient(g, 0.6, (m, k) => { m.children.forEach((s, i) => { s.position.set(dirs[i][0] * k, dirs[i][1] * k - 4 * k * k, dirs[i][2] * k); s.material.opacity = 1 - k; s.material.transparent = true; }); });
}
// 平放在地上 / 半空的特效：外層 group 只轉水平朝向（yaw），內層躺平再微微抬起前緣。
// 本地 +Y = 前方；(dx, dy) 是地圖上的方向（y 向下）
function yawOf(dx, dy) { return Math.atan2(-dx, -dy); }
function flatGroup(x, h, y, dx, dy, tilt = 0) { const g = new THREE.Group(); g.position.set(x, h, y); g.rotation.y = yawOf(dx, dy); g.userData.tilt = tilt; return g; }
function flatMesh(geo, mat, tilt = 0) { const m = new THREE.Mesh(geo, mat); m.rotation.x = -Math.PI / 2 + tilt; m.renderOrder = 5; return m; }
function fxMat(color, opacity, add = false) { return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending }); }
function slashArc(x, y, dx, dy, range, angle, color, crit) {
  const g = flatGroup(x, 0.45, y, dx, dy), a = angle * Math.PI / 180;
  const fill = flatMesh(sectorGeo(range, angle), fxMat(color, 0.6), 0.3);
  const edge = flatMesh(new THREE.RingGeometry(range * 0.75, range, 24, 1, -a / 2 + Math.PI / 2, a), fxMat(0xffffff, 0.9), 0.3);
  g.add(fill, edge);
  addTransient(g, crit ? 0.35 : 0.25, (m, k) => { fill.material.opacity = 0.6 * (1 - k); edge.material.opacity = 1 - k; m.scale.setScalar(0.8 + 0.3 * k); });
}
// 普攻的刀光：直刺 = 往前射出的一道尖光；橫揮（連段第三下）= 由一側掃到另一側的弧光
function attackTrail(x, y, dx, dy, atk, range, angle, crit, color) {
  if (atk === 'swing') {
    const a = (angle || 160) * Math.PI / 180, R = (range || 1.2) + 0.2, SEG = 28;
    const g = flatGroup(x, 0.5, y, dx, dy);
    const core = flatMesh(new THREE.RingGeometry(R * 0.72, R, SEG, 1, Math.PI / 2 - a / 2, a), fxMat(0xffffff, 1), 0.28);
    const glow = flatMesh(new THREE.RingGeometry(R * 0.35, R + 0.22, SEG, 1, Math.PI / 2 - a / 2, a), fxMat(color, 0.5, true), 0.28);
    g.add(glow, core); const n = core.geometry.index.count;
    const dur = crit ? 0.42 : 0.34;
    addTransient(g, dur, (m, k) => {
      const reveal = Math.min(1, k / 0.45), fade = k < 0.45 ? 1 : 1 - (k - 0.45) / 0.55;
      const cnt = Math.max(6, Math.ceil(reveal * n / 6) * 6);
      core.geometry.setDrawRange(0, cnt); glow.geometry.setDrawRange(0, cnt);
      core.material.opacity = 0.95 * fade; glow.material.opacity = 0.55 * fade; m.scale.setScalar(0.9 + 0.15 * k);
    });
    if (crit) sparkBurst(x + dx * R * 0.8, y + dy * R * 0.8, 0xffd25a, 8, 0.5);
    return;
  }
  const L = (range || 1.4) + 0.25, g = flatGroup(x, 0.55, y, dx, dy);
  const spear = (w) => { const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(0, 1); sh.closePath(); return new THREE.ShapeGeometry(sh); };
  const core = flatMesh(spear(0.16), fxMat(0xffffff, 1), 0.12), glow = flatMesh(spear(0.46), fxMat(color, 0.5, true), 0.12);
  const tip = flatMesh(new THREE.RingGeometry(0.05, 0.16, 20), fxMat(0xffffff, 0.9, true), 0.12);
  g.add(glow, core, tip);
  addTransient(g, crit ? 0.3 : 0.22, (m, k) => {
    const out = Math.min(1, k / 0.35), ease = 1 - (1 - out) * (1 - out), fade = k < 0.35 ? 1 : 1 - (k - 0.35) / 0.65;
    const len = L * (0.35 + 0.65 * ease), base = 0.2 + 0.25 * ease;
    for (const s of [core, glow]) { s.position.set(0, 0, 0); s.scale.set(1, len, 1); s.translateY(base); }
    core.material.opacity = fade; glow.material.opacity = 0.55 * fade;
    tip.position.set(0, 0, 0); tip.translateY(base + len); tip.scale.setScalar(0.6 + 2.2 * k); tip.material.opacity = 0.9 * (1 - k);
  });
}
// 揮刀時角色本身的動作：先往後縮（蓄）→ 往前衝 + 伸展（出手）→ 收回。用本地時間播，不會跟著 30Hz 快照一格一格
function kf(p, keys) {
  if (p <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (p <= keys[i][0]) { const [p0, v0] = keys[i - 1], [p1, v1] = keys[i]; const u = (p - p0) / (p1 - p0), sm = u * u * (3 - 2 * u); return v0 + (v1 - v0) * sm; }
  return keys[keys.length - 1][1];
}
const POSES = {
  thrust: { push: [[0, 0], [0.18, -0.09], [0.42, 0.34], [0.7, 0.2], [1, 0]], lean: [[0, 0], [0.18, 0.08], [0.42, -0.14], [1, 0]], sx: [[0, 1], [0.18, 1.05], [0.42, 0.95], [1, 1]], sy: [[0, 1], [0.18, 0.95], [0.42, 1.05], [1, 1]] },
  swing:  { push: [[0, 0], [0.28, -0.12], [0.55, 0.3], [0.8, 0.16], [1, 0]], lean: [[0, 0], [0.28, 0.2], [0.55, -0.24], [0.8, -0.1], [1, 0]], sx: [[0, 1], [0.28, 0.95], [0.55, 1.1], [1, 1]], sy: [[0, 1], [0.28, 1.03], [0.55, 0.94], [1, 1]] },
};
function trackAttack(e, A) {
  const nowS = performance.now() / 1000;
  if (A) {
    const fresh = !e.atk || A.kind !== e.atk.kind || A.t < e.atk.lastT - 0.02 || Math.hypot(A.dx - e.atk.dx, A.dy - e.atk.dy) > 0.3;
    if (fresh) e.atk = { kind: A.kind, skill: A.skill, dx: A.dx, dy: A.dy, dur: A.dur || 0.3, start: nowS - (A.t || 0) };
    e.atk.lastT = A.t;
  }
  if (!e.atk) return null;
  const p = (nowS - e.atk.start) / e.atk.dur;
  if (p >= 1) { e.atk = null; return null; }
  return { ...e.atk, p: Math.max(0, p) };
}
function attackPose(atk) {
  const P = { ox: 0, oy: 0, oz: 0, sx: 1, sy: 1, lean: 0 };
  if (!atk) return P;
  const dx = atk.dx || 0, dy = atk.dy || 0;
  if (atk.skill) { const l = Math.sin(atk.p * Math.PI) * 0.25; P.ox = dx * l; P.oz = dy * l; return P; }
  const K = POSES[atk.kind] || POSES.thrust, side = Math.abs(dx) > 0.2 ? Math.sign(dx) : atk.kind === 'swing' ? 1 : 0;
  const push = kf(atk.p, K.push);
  P.ox = dx * push; P.oz = dy * push * 0.8; P.oy = dy < -0.5 ? 0 : Math.max(0, push) * 0.05;
  P.lean = side * kf(atk.p, K.lean);   // rotateZ 正 = 頭往左倒：關鍵格正值 = 往攻擊方向的反側後仰，負值 = 往前壓
  P.sx = kf(atk.p, K.sx); P.sy = kf(atk.p, K.sy);
  return P;
}
// 攻擊範圍預告：附近有敵人時，1P（金）/ 2P（藍）腳前的淡色扇形 = 下一擊打得到的範圍；連段第三下（橫揮）變成橘色大扇形。
// 指向 = 自動瞄準會轉過去的方向（1.8 格內最近的敵人），沒有就是面向。
const rangeInd = {};
function rangeIndicator(side, nx, pos, dead, t) {
  let R = rangeInd[side];
  if (!nx || dead) { if (R) R.g.visible = false; return; }
  const key = `${nx.range}|${nx.angle}`;
  if (!R) { R = rangeInd[side] = { g: new THREE.Group(), key: null, yaw: null }; fxGroup.add(R.g); }
  if (R.key !== key) {
    for (const c of [...R.g.children]) { R.g.remove(c); disposeObj(c); }
    const a = nx.angle * Math.PI / 180;
    R.fill = flatMesh(sectorGeo(nx.range, nx.angle), fxMat(0xffffff, 0.12));
    R.edge = flatMesh(new THREE.RingGeometry(nx.range - 0.07, nx.range, 36, 1, Math.PI / 2 - a / 2, a), fxMat(0xffffff, 0.6));
    // 扇形兩側的邊線：一眼看出「打得到的角度」
    R.sides = [-1, 1].map((sg) => { const geo = new THREE.PlaneGeometry(0.05, nx.range); geo.translate(0, nx.range / 2, 0); const m = flatMesh(geo, fxMat(0xffffff, 0.6)); m.rotation.z = sg * a / 2; return m; });
    for (const m of [R.fill, R.edge, ...R.sides]) m.renderOrder = 3;
    R.g.add(R.fill, R.edge, ...R.sides); R.key = key;
  }
  const col = nx.kind === 'swing' ? 0xff9a3a : side === 'A' ? 0xffd34d : 0x6fc8ff;
  for (const m of [R.fill, R.edge, ...R.sides]) m.material.color.setHex(col);
  R.g.visible = true; R.g.position.set(pos.x, 0.03, pos.y);
  const want = yawOf(nx.dx, nx.dy);
  if (R.yaw == null) R.yaw = want; else { let d = want - R.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); R.yaw += d * 0.35; }
  R.g.rotation.y = R.yaw;
  const pulse = 0.5 + 0.5 * Math.sin(t * 5);
  R.fill.material.opacity = nx.ready ? (nx.lock ? 0.26 : 0.17) + 0.05 * pulse : 0.07;
  R.edge.material.opacity = nx.ready ? (nx.lock ? 0.85 : 0.6) + 0.15 * pulse : 0.25;
  for (const m of R.sides) m.material.opacity = R.edge.material.opacity * 0.7;
}
// 1P / 2P 畫面上（內插後）的位置：刀光跟著角色本人，不會出現在 100ms 後的位置
function fighterPos(side) {
  if (side === 'B') { const c = state?.party?.[1]; return c ? ipos(`pc:${c.id}`, c.x, c.y) : null; }
  return state?.hero ? interpHero() : null;
}
function processFx() {
  if (!state) return;
  for (const f of state.fx || []) {
    if (seenFx.has(f.id)) continue; seenFx.add(f.id);
    const at = (h = 1.0) => f.x != null ? worldScreen(f.x, f.y, h) : { x: innerWidth / 2, y: innerHeight / 2 };
    switch (f.kind) {
      case 'dmg': { const p = at(f.target === 'enemy' ? 1.1 : 1.3); numbers.push({ text: String(f.dmg), x: p.x + (Math.random() - 0.5) * 30, y: p.y, t: 0, color: f.target === 'enemy' ? (f.crit ? '#ffd25a' : '#fff4e0') : f.guarded ? '#8ad8ff' : '#ff6a6a', big: f.crit }); if (f.target === 'enemy') { sparkBurst(f.x, f.y, f.crit ? 0xffd25a : 0xfff0c0, f.crit ? 16 : 7); if (f.crit) { shake = 0.25; bursts.push({ text: f.onoma || 'CRITICAL', x: p.x, y: p.y - 50, t: 0, color: '#ffd25a', rot: -0.1, big: true }); } } else { shake = Math.max(shake, f.guarded ? 0.12 : 0.3); flashA = f.guarded ? 0.1 : 0.28; flashColor = f.guarded ? '140,200,255' : '255,60,60'; } break; }
      case 'guard': { const p = at(1.3); bursts.push({ text: f.perfect ? 'PERFECT GUARD' : 'GUARD', x: p.x, y: p.y - 30, t: 0, color: f.perfect ? '#ffe28a' : '#8ad8ff', rot: 0, big: f.perfect }); ringBurst(f.x, f.y, 0.4, 0x8ad8ff, 0.4); if (f.perfect) { flashA = 0.35; flashColor = '200,230,255'; sparkBurst(f.x, f.y, 0xbfe6ff, 14, 0.8); } break; }
      case 'guardup': ringBurst(f.x, f.y, 0.25, 0x8ad8ff, 0.3); break;
      case 'swipe': { const p = fighterPos(f.side) || f; attackTrail(p.x, p.y, f.dx, f.dy, f.atk, f.range, f.angle, f.crit, f.crit ? 0xffd25a : f.side === 'B' ? 0x8ad8ff : 0xffe9b0); if (f.hit) shake = Math.max(shake, f.crit ? 0.18 : 0.08); break; }
      case 'whiff': break;
      case 'enemyhit': ringBurst(f.x, f.y, 0.25, 0xff6a4a, 0.3); break;
      case 'slam': ringBurst(f.x, f.y, f.radius || 2, 0xff6a4a, 0.55); shake = Math.max(shake, 0.35); break;
      case 'charge': break;
      case 'kill': { const p = at(0.9); sparkBurst(f.x, f.y, 0xfff0c0, 18, 0.7); ringBurst(f.x, f.y, 0.6, 0xffffff, 0.5); numbers.push({ text: `+${f.exp} EXP`, x: p.x, y: p.y - 10, t: 0, color: '#9fe3a8', big: false }); if (f.gold) numbers.push({ text: `+${f.gold} G`, x: p.x, y: p.y + 20, t: 0, color: '#ffd25a', big: false }); if (f.boss) { shake = 0.8; flashA = 0.9; flashColor = '255,255,255'; } break; }
      case 'heal': { const p = at(1.4); if (f.heal) numbers.push({ text: `+${f.heal}`, x: p.x, y: p.y, t: 0, color: '#9fe3a8', big: false }); sparkBurst(f.x, f.y, 0x9fe3a8, 10, 0.3); break; }
      case 'skillfx': { if (f.shape === 'circle') ringBurst(f.x, f.y, f.radius || 2, f.fx === 'fire' ? 0xff8a3a : f.fx === 'wave' ? 0xffd25a : f.fx === 'spin' ? 0xb58cff : 0x8ad8ff, 0.6); else slashArc(f.x, f.y, f.dx || 0, f.dy || 1, f.range || 1.5, 120, f.fx === 'wind' ? 0x9fe3c8 : 0xfff4e0, true); shake = Math.max(shake, 0.2); if (f.onoma) { const p = at(1.6); bursts.push({ text: f.onoma, x: p.x, y: p.y, t: 0, color: '#fff', rot: -0.05, big: false }); } break; }
      case 'buff': ringBurst(f.x, f.y, 0.8, 0xffd25a, 0.6); break;
      case 'summon': ringBurst(f.x, f.y, 1.2, 0x9a5aff, 0.7); flashA = 0.2; flashColor = '120,60,200'; break;
      case 'charged': { const p = at(1.5); bursts.push({ text: 'CHARGED', x: p.x, y: p.y, t: 0, color: '#ffd25a', rot: 0, big: false }); ringBurst(f.x ?? state.hero.x, f.y ?? state.hero.y, 0.5, 0xffd25a, 0.5); break; }
      case 'nomp': bursts.push({ text: 'MP 不足', x: innerWidth / 2, y: innerHeight * 0.4, t: 0, color: '#8ad8ff', rot: 0, big: false }); break;
      case 'nope': bursts.push({ text: '戰鬥中無法離開', x: innerWidth / 2, y: innerHeight * 0.4, t: 0, color: '#ff8a8a', rot: 0, big: false }); break;
      case 'encounter': banner = { text: f.boss ? 'BOSS' : 'ENCOUNTER', sub: f.boss ? '強敵出現' : '敵人出現', t: 0, color: f.boss ? '#ff6a6a' : '#ffd25a' }; shake = 0.4; break;
      case 'victory': banner = { text: 'VICTORY', sub: '敵人全部擊退', t: 0, color: '#ffd25a' }; break;
      case 'levelup': banner = { text: 'LEVEL UP', sub: '', t: 0, color: '#9fe3a8' }; sparkBurst(state.hero?.x ?? 0, state.hero?.y ?? 0, 0x9fe3a8, 20, 0.5); break;
      case 'herodown': flashA = 0.8; flashColor = '255,40,40'; shake = 0.6; break;
      case 'phase': shake = 0.6; flashA = 0.5; flashColor = '180,60,220'; banner = { text: '！！', sub: '', t: 0, color: '#ff6a6a' }; break;
      case 'item': bursts.push({ text: f.text, x: innerWidth / 2, y: innerHeight * 0.4, t: 0, color: '#ffd25a', rot: 0, big: false }); break;
      case 'coop': bursts.push({ text: f.on ? '雙人模式' : '單人模式', x: innerWidth / 2, y: innerHeight * 0.4, t: 0, color: f.on ? '#8ad8ff' : '#ffd25a', rot: 0, big: true }); break;
      case 'join': banner = { text: 'NEW PARTY MEMBER', sub: '夥伴加入', t: 0, color: '#9fe3a8' }; break;
      case 'save': bursts.push({ text: '記錄完成', x: innerWidth / 2, y: innerHeight * 0.4, t: 0, color: '#8ad8ff', rot: 0, big: false }); break;
      case 'chest': sparkBurst(state.hero?.x ?? 0, state.hero?.y ?? 0, 0xffd25a, 14, 0.6); break;
      case 'flash': flashA = 1; flashColor = '255,255,255'; break;
      case 'hurt': shake = 0.3; flashA = 0.3; flashColor = '255,60,60'; break;
      case 'gameover': flashA = 0.6; flashColor = '0,0,0'; break;
    }
  }
}

// ---------- 2D 覆蓋層：數字、橫幅、敵人血條、挑戰 ----------
function drawFx(dt, t) {
  const W = innerWidth, H = innerHeight, g = fctx;
  g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  g.clearRect(0, 0, W, H);
  if (flashA > 0) { g.fillStyle = `rgba(${flashColor},${flashA})`; g.fillRect(0, 0, W, H); flashA = Math.max(0, flashA - dt * 3); }
  // 敵人血條與名字
  if (state?.enemies) for (const en of state.enemies) {
    if (!en.alive || en.boss) continue;
    const p = entityScreen(`en:${en.uid}`, 1.3 * (en.size || 1) + 0.15); if (!p || p.z > 1) continue;
    const w = 64;
    g.save(); g.translate(p.x, p.y);
    g.fillStyle = 'rgba(10,8,16,.7)'; rr(g, -w / 2 - 2, -4, w + 4, 8, 3); g.fill();
    const hp = en.hp / en.maxHp; g.fillStyle = hp > 0.5 ? '#e8c35a' : hp > 0.25 ? '#ff9a3a' : '#ff5a5a'; rr(g, -w / 2, -2.5, w * hp, 5, 2); g.fill();
    g.font = '600 12px "Noto Sans TC", sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(255,245,225,.92)'; g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 4; g.fillText(`${en.name}${en.buffed ? ' ↑' : ''}`, 0, -10);
    g.restore();
  }
  if (state?.challenge) drawChallenge(g, state.challenge, W, H, t);
  // 橫幅（ENCOUNTER / VICTORY / LEVEL UP）
  if (banner) {
    banner.t += dt; const k = banner.t / 2.2;
    if (k >= 1) banner = null; else {
      const a = Math.min(1, banner.t * 4, (2.2 - banner.t) * 2.5), slide = (1 - Math.min(1, banner.t * 3)) * 80;
      g.save(); g.globalAlpha = a; g.translate(W / 2 + slide, H * 0.3);
      const grad = g.createLinearGradient(-W / 2, 0, W / 2, 0); grad.addColorStop(0, 'rgba(10,8,16,0)'); grad.addColorStop(0.3, 'rgba(10,8,16,.75)'); grad.addColorStop(0.7, 'rgba(10,8,16,.75)'); grad.addColorStop(1, 'rgba(10,8,16,0)'); g.fillStyle = grad; g.fillRect(-W / 2, -48, W, 96);
      g.fillStyle = banner.color; g.fillRect(-180, 46, 360, 1.5); g.fillRect(-180, -48, 360, 1.5);
      g.font = '800 54px "Cinzel", "Noto Serif TC", Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = banner.color; g.shadowColor = banner.color; g.shadowBlur = 24; g.fillText(banner.text, 0, -6);
      g.shadowBlur = 0; g.font = '600 16px "Noto Sans TC", sans-serif'; g.fillStyle = 'rgba(255,245,225,.9)'; g.fillText(banner.sub, 0, 30);
      g.restore();
    }
  }
  // 數字 / 字幕
  for (const n of numbers) { n.t += dt; const k = n.t / 1.0; g.save(); g.translate(n.x, n.y - 50 * Math.sin(Math.min(1, k) * Math.PI / 2)); g.globalAlpha = Math.max(0, 1 - Math.max(0, k - 0.6) / 0.4); const s = 1 + 0.5 * Math.max(0, 1 - k * 6); g.scale(s, s); g.font = `800 ${n.big ? 40 : 28}px "Cinzel", "Noto Sans TC", sans-serif`; g.textAlign = 'center'; g.shadowColor = 'rgba(0,0,0,.9)'; g.shadowBlur = 6; g.lineWidth = 4; g.strokeStyle = 'rgba(20,12,24,.9)'; g.strokeText(n.text, 0, 0); g.fillStyle = n.color; g.fillText(n.text, 0, 0); g.restore(); }
  for (const b of bursts) { b.t += dt; const k = b.t / 1.1; g.save(); g.translate(b.x, b.y - 20 * k); g.rotate(b.rot); const s = 1 + 0.25 * Math.max(0, 1 - k * 5); g.scale(s, s); g.globalAlpha = Math.max(0, 1 - Math.max(0, k - 0.6) / 0.4); g.font = `800 ${b.big ? 44 : 24}px "Cinzel", "Noto Sans TC", sans-serif`; g.textAlign = 'center'; g.shadowColor = b.color; g.shadowBlur = 16; g.lineWidth = 5; g.strokeStyle = 'rgba(20,12,24,.85)'; g.strokeText(b.text, 0, 0); g.fillStyle = b.color; g.fillText(b.text, 0, 0); g.restore(); }
  for (let i = numbers.length - 1; i >= 0; i--) if (numbers[i].t > 1.0) numbers.splice(i, 1);
  for (let i = bursts.length - 1; i >= 0; i--) if (bursts[i].t > 1.1) bursts.splice(i, 1);
  // NPC 名牌
  if (state?.hero && state.phase === 'world') for (const n of state.npcs) { if (Math.hypot(n.x - state.hero.x, n.y - state.hero.y) < 1.7 && n.name) { const p = entityScreen(`npc:${n.id}`, 1.5); if (p) tag(g, p.x, p.y, n.name); } }
}
function rr(g, x, y, w, h, r) { rrect(g, x, y, w, h, Math.min(r, h / 2, w / 2)); }
function tag(g, x, y, text) { g.save(); g.font = '600 13px "Noto Sans TC", sans-serif'; const w = g.measureText(text).width + 18; g.fillStyle = 'rgba(12,10,20,.78)'; rr(g, x - w / 2, y - 20, w, 22, 5); g.fill(); g.strokeStyle = 'rgba(201,168,106,.7)'; g.lineWidth = 1; g.stroke(); g.fillStyle = '#fff3dc'; g.textAlign = 'center'; g.fillText(text, x, y - 5); g.restore(); }
const DIR_ARROW = { up: '↑', down: '↓', left: '←', right: '→' };
const GOLD = '#e8c35a', INK = 'rgba(12,10,20,.82)', PALE = '#fff3dc';
function panel(g, x, y, w, h) { g.fillStyle = INK; rr(g, x, y, w, h, 8); g.fill(); g.strokeStyle = 'rgba(201,168,106,.75)'; g.lineWidth = 1.5; g.stroke(); }
function drawChallenge(g, ch, W, H, t) {
  const cx = W / 2, cy = H * 0.5;
  g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
  const prog = Math.min(1, ch.t / ch.dur);
  if (ch.done) {
    const txt = { perfect: 'PERFECT', good: 'GOOD', ok: 'OK', miss: 'MISS' }[ch.grade] || '';
    const col = { perfect: GOLD, good: '#9fe3a8', ok: '#8ad8ff', miss: '#999' }[ch.grade] || '#fff';
    g.font = '800 64px "Cinzel", "Noto Serif TC", serif'; g.shadowColor = col; g.shadowBlur = 24; g.fillStyle = col; g.fillText(txt, cx, cy);
    g.restore(); return;
  }
  const timebar = (y) => { panel(g, cx - 160, y, 320, 14); g.fillStyle = GOLD; rr(g, cx - 157, y + 3, 314 * (1 - prog), 8, 3); g.fill(); };
  switch (ch.kind) {
    case 'thrust': case 'swing': {
      if (ch.target > 1) { g.font = '800 56px "Cinzel", serif'; g.fillStyle = GOLD; g.shadowColor = GOLD; g.shadowBlur = 16; g.fillText(`${ch.count} / ${ch.target}`, cx, cy); break; }
      const R0 = 170, R1 = 44, k = Math.min(1, ch.t / ch.hitAt), r = R0 + (R1 - R0) * k;
      g.beginPath(); g.arc(cx, cy, R1, 0, 7); g.strokeStyle = 'rgba(255,243,220,.9)'; g.lineWidth = 5; g.stroke();
      g.beginPath(); g.arc(cx, cy, r, 0, 7); g.strokeStyle = ch.kind === 'thrust' ? '#ff6a4a' : '#b58cff'; g.lineWidth = 6; g.shadowColor = g.strokeStyle; g.shadowBlur = 14; g.stroke(); g.shadowBlur = 0;
      g.font = '800 40px sans-serif'; g.fillStyle = PALE; g.fillText(ch.kind === 'thrust' ? '→' : '↔', cx, cy);
      break;
    }
    case 'raise': case 'dodge': { timebar(cy + 70); if (ch.kind === 'dodge') { g.font = '800 96px sans-serif'; g.fillStyle = GOLD; g.shadowColor = GOLD; g.shadowBlur = 20; g.fillText(DIR_ARROW[ch.dir] || '', cx, cy - 20); } else { g.font = '800 72px sans-serif'; g.fillStyle = '#8ad8ff'; g.shadowColor = '#8ad8ff'; g.shadowBlur = 20; g.fillText('⤒', cx, cy - 20); } break; }
    case 'shout': case 'chant': case 'blow': case 'pitch': case 'shake': case 'spin': case 'mash': {
      const v = ch.kind === 'shake' || ch.kind === 'mash' ? (ch.count || 0) / (ch.target || 1) : ch.kind === 'spin' ? Math.min(1, (ch.value || 0) / (ch.target || 360)) : (ch.value || 0);
      panel(g, cx - 180, cy - 24, 360, 48); g.fillStyle = ch.kind === 'blow' ? '#8ad8ff' : GOLD; rr(g, cx - 174, cy - 18, 348 * Math.min(1, v), 36, 6); g.fill();
      if (ch.kind === 'pitch' && ch.targetHz) { g.font = '600 16px "Noto Sans TC", sans-serif'; g.fillStyle = PALE; g.fillText(`目標音高 ${Math.round(ch.targetHz)} Hz　現在 ${ch.pitch ? Math.round(ch.pitch) : '—'}`, cx, cy - 46); }
      timebar(cy + 50);
      break;
    }
    case 'aim': {
      g.beginPath(); g.arc(cx, cy, 110, 0, 7); g.fillStyle = INK; g.fill(); g.strokeStyle = 'rgba(201,168,106,.75)'; g.lineWidth = 2; g.stroke();
      const ta = (ch.targetDeg - 90) * Math.PI / 180, ha = ((ch.heading || 0) - 90) * Math.PI / 180;
      g.save(); g.translate(cx, cy); g.rotate(ta); g.fillStyle = GOLD; g.beginPath(); g.moveTo(0, -20); g.lineTo(104, 0); g.lineTo(0, 20); g.lineTo(18, 0); g.closePath(); g.fill(); g.restore();
      g.save(); g.translate(cx, cy); g.rotate(ha); g.strokeStyle = '#ff6a4a'; g.lineWidth = 6; g.shadowColor = '#ff6a4a'; g.shadowBlur = 12; g.beginPath(); g.moveTo(0, 0); g.lineTo(96, 0); g.stroke(); g.restore();
      g.font = '600 16px "Noto Sans TC", sans-serif'; g.fillStyle = PALE; g.fillText('金色箭頭 = 目標　紅線 = 你的朝向', cx, cy + 140);
      break;
    }
    case 'steady': {
      const v = ch.value ?? 1;
      panel(g, cx - 180, cy - 20, 360, 40);
      g.fillStyle = v > 0.7 ? '#9fe3a8' : v > 0.4 ? GOLD : '#ff6a4a'; g.beginPath(); g.arc(cx + (1 - v) * 150 * Math.sin(t * 9), cy, 14, 0, 7); g.shadowColor = g.fillStyle; g.shadowBlur = 14; g.fill(); g.shadowBlur = 0;
      timebar(cy + 60);
      break;
    }
    case 'tiltseq': { g.font = '800 72px sans-serif'; ch.seq.forEach((d, i) => { const x = cx + (i - (ch.seq.length - 1) / 2) * 100; g.fillStyle = i < ch.seqIdx ? '#9fe3a8' : i === ch.seqIdx ? GOLD : 'rgba(255,255,255,.3)'; g.shadowColor = g.fillStyle; g.shadowBlur = i === ch.seqIdx ? 18 : 0; g.fillText(DIR_ARROW[d], x, cy); }); break; }
  }
  g.restore();
}

// ---------- DOM UI ----------
const TRIGGER_GLYPH = { swing: '↔ 橫揮', thrust: '→ 刺', shout: '📣 大喊', chant: '♪ 哼唱', spin: '↻ 轉圈', steady: '… 靜止', shake: '≋ 搖晃', aim: '◎ B+瞄準' };
let dialogShownId = 0, lastMenuSig = '', lastPartySig = '', lastSkillSig = '', lastLogSig = '', nameWasOn = false;
function onState(s) {
  const lobby = s.phase === 'title' && !s.players.A.connected && !s.players.B.connected;
  $('lobby').style.display = lobby ? 'flex' : 'none';
  $('qrSmall').style.display = !lobby && (s.players.A.connected || s.players.B.connected) ? 'flex' : 'none';
  $('qrHint').textContent = s.coop === false && s.players.A.connected ? '單人模式 · M 選單可切雙人' : s.players.A.connected && !s.players.B.connected && !s.players.A.kb ? '第二支手機掃碼 = 2P' : s.p2?.joined ? '2P 已加入' : '手機掃碼加入';
  const world = s.phase === 'world';
  $('hud').style.display = s.hud && world ? 'flex' : 'none';
  if (s.hud) { $('mapName').textContent = s.hud.mapName; $('gold').textContent = `${s.hud.gold} G`; }
  // 隊伍卡
  const showParty = s.party?.length && world && !s.titleCard;
  $('party').style.display = showParty ? 'flex' : 'none';
  if (showParty) {
    const coop = !!s.p2?.active;
    const sig = (coop ? 'co|' : '') + s.party.map((c) => `${c.id}|${c.name}|${c.lv}|${c.hp}|${c.maxHp}|${Math.round(c.mp)}|${c.maxMp}|${c.alive}|${c.buffs.join(',')}|${c.exp}|${c.expr}`).join(';');
    if (sig !== lastPartySig) {
      lastPartySig = sig;
      $('party').innerHTML = s.party.map((c, i) => `<div class="card ${c.alive ? '' : 'dead'} ${i === 0 ? 'lead' : ''}"><div class="face" style="background-image:url(${portraitUrl(c.portrait, c.look, c.expr)})"></div><div class="info"><div class="row"><b>${coop && i < 2 ? `<i class="pl p${i + 1}">${i + 1}P</i>` : ''}${esc(c.name)}</b><span class="lv">Lv ${c.lv}${c.buffs.includes('atk') ? ' <i class="buff">攻↑</i>' : ''}</span></div><div class="bar hp"><i style="width:${100 * c.hp / c.maxHp}%"></i><span>${c.hp} / ${c.maxHp}</span></div><div class="bar mp"><i style="width:${c.maxMp ? 100 * c.mp / c.maxMp : 0}%"></i><span>${Math.floor(c.mp)} / ${c.maxMp}</span></div><div class="bar xp"><i style="width:${100 * c.exp / c.next}%"></i></div></div></div>`).join('');
    }
  }
  // 技能 HUD（主角技能、觸發方式、冷卻）
  const showSkills = world && !s.titleCard && s.skills?.length;
  $('skills').style.display = showSkills ? 'flex' : 'none';
  if (showSkills) {
    const sig = s.skills.map((k) => `${k.id}|${k.ready}|${Math.ceil(k.cd)}`).join(';') + `|${s.combat?.charged}`;
    if (sig !== lastSkillSig) {
      lastSkillSig = sig;
      $('skills').innerHTML = s.skills.map((k) => `<div class="skill ${k.ready ? 'ready' : 'cd'}"><b>${esc(k.name)}</b><span class="trig">${TRIGGER_GLYPH[k.trigger] || k.trigger}</span><span class="mp">${k.mp} MP${k.cd > 0 ? `　${k.cd.toFixed(1)}s` : ''}</span></div>`).join('') + (s.combat?.charged ? '<div class="skill charged"><b>蓄力完成</b><span class="trig">下一擊 ×2</span></div>' : '');
    }
  }
  // Boss 血條
  const boss = s.encounter?.boss;
  $('boss').style.display = boss ? 'block' : 'none';
  if (boss) { $('bossName').textContent = boss.name; $('bossBar').style.width = `${100 * boss.hp / boss.maxHp}%`; }
  // 對話
  const d = s.dialog;
  $('dialog').style.display = d ? 'block' : 'none';
  if (d) {
    if (d.id !== dialogShownId) { dialogShownId = d.id; $('speaker').style.display = d.speaker ? '' : 'none'; $('speaker').textContent = d.speaker; setPortrait(d.portrait, d.look, d.expr); }
    $('dtext').textContent = d.ready ? d.text : d.text.slice(0, Math.floor((s.now - d.at) * 26));
    $('choices').innerHTML = d.choices ? d.choices.map((c, i) => `<div class="choice ${i === d.cursor ? 'on' : ''}">${esc(c.text)}</div>`).join('') : '';
    document.querySelector('#dialog .next').style.display = d.choices ? 'none' : '';
  }
  // 選單
  const m = s.menu, showMenu = m && !lobby;
  $('menu').style.display = showMenu ? 'block' : 'none';
  if (showMenu) {
    const sig = `${m.kind}|${m.title}|${m.sub}|${m.cursor}|${m.items.map((it) => `${it.text}|${it.sub}|${it.disabled}`).join(';')}`;
    if (sig !== lastMenuSig) { lastMenuSig = sig; $('menuTitle').textContent = m.title; $('menuSub').textContent = m.sub || ''; $('menuItems').innerHTML = m.items.map((it, i) => `<div class="mitem ${i === m.cursor ? 'on' : ''} ${it.disabled ? 'off' : ''}">${esc(it.text)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</div>`).join(''); }
  } else lastMenuSig = '';
  // 標題卡 / 淡出 / 結局 / 名字
  $('titleCard').style.display = s.titleCard ? 'flex' : 'none';
  if (s.titleCard) { $('tcText').textContent = s.titleCard.text; $('tcSub').textContent = s.titleCard.sub || ''; $('titleCard').style.opacity = Math.min(1, s.titleCard.t * 3, (2.6 - s.titleCard.t) * 3); }
  $('fade').style.opacity = s.fade || 0;
  $('ending').style.display = s.phase === 'ending' ? 'flex' : 'none';
  if (s.ending) { $('endTitle').textContent = s.ending.title; $('endLines').innerHTML = (s.ending.lines || []).map(esc).join('<br>'); }
  const nameOn = s.prompt?.kind === 'name';
  if (nameOn && !nameWasOn) $('nameField').value = '';
  nameWasOn = nameOn;
  $('nameIn').style.display = nameOn ? 'block' : 'none';
  if (nameOn) { $('namePrompt').textContent = s.prompt.text; if (kbMode && document.activeElement !== $('nameField')) setTimeout(() => $('nameField').focus(), 150); }
  // 挑戰
  $('challenge').style.display = s.challenge && !s.challenge.done ? 'block' : 'none';
  if (s.challenge) { $('chLabel').textContent = s.challenge.label; $('chHint').textContent = s.challenge.hint || ''; }
  // 戰鬥紀錄（小字）
  const logOn = world && s.log?.length;
  $('log').style.display = logOn ? 'block' : 'none';
  if (logOn) { const sig = s.log.map((l) => l.id).join(','); if (sig !== lastLogSig) { lastLogSig = sig; $('logText').innerHTML = s.log.slice(-4).map((l) => `<div>${esc(l.text)}</div>`).join(''); } }
  $('kbHint').textContent = kbMode ? '鍵盤：方向鍵 走　Z/Enter = A（調查 / 攻擊，連按三下第三擊橫掃）　X = B（按住瞄準 / 格擋）　M 選單　空白 刺　S 揮　W 舉起格擋　Q/E 轉身　H 搖　V 喊　C 靜止　1–9 技能 / 選項' : '';
}
const portraitCache = new Map();
function portraitUrl(id, look, expr = 'neutral') {
  if (!id && !look) return '';
  // 正式頭像：先找表情版（portraits/hero_smile.png），沒有就用一般版
  if (id && expr !== 'neutral') { const u = `/assets/rpg/portraits/${id}_${expr}.png`; if (hasAsset(u)) return u; }
  const url = `/assets/rpg/portraits/${id}.png`; if (id && hasAsset(url)) return url;
  const key = `${partsVersion}|${expr}|${lookKey(look || {})}`;
  if (!portraitCache.has(key)) { if (portraitCache.size > 64) portraitCache.clear(); portraitCache.set(key, avatarPortrait(look || {}, 192, partImg, expr).toDataURL()); }
  return portraitCache.get(key);
}
function setPortrait(id, look, expr) { const img = $('portrait'); if (!id && !look) { img.style.display = 'none'; return; } img.style.display = ''; const src = portraitUrl(id, look, expr); if (img.getAttribute('src') !== src) img.src = src; }
function esc(s) { return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

// ---------- 鍵盤（沒有手機時） ----------
let kbMode = false;
const keys = new Set();
function ensureKb() { if (kbMode) return true; if (!state) return false; if (state.players.A.connected || state.players.B.connected) return false; kbMode = true; ws.send({ type: 'kb', on: true, cid: kbCid }); return true; }
addEventListener('keydown', (e) => {
  if (e.target === $('nameField')) { if (e.key === 'Enter') { ws.send({ type: 'ui', action: 'name', text: $('nameField').value }); $('nameField').value = ''; $('nameField').blur(); } return; }
  if (e.key === 'f' || e.key === 'F') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); return; }
  if (!ensureKb()) return;
  if (e.repeat) return;
  keys.add(e.key);
  const k = e.key.toLowerCase();
  if (k === 'z' || k === 'enter') ws.send({ type: 'btn', k: 'A', down: true });
  else if (k === 'x' || k === 'escape') ws.send({ type: 'btn', k: 'B', down: true });
  else if (k === 'm') ws.send({ type: 'btn', k: 'M', down: true });
  else if (k === ' ') { e.preventDefault(); ws.send({ type: 'gest', kind: 'thrust', v: 0.9 }); }
  else if (k === 's') ws.send({ type: 'gest', kind: 'swing', v: 0.9 });
  else if (k === 'w') ws.send({ type: 'gest', kind: 'raise', v: 0.9 });
  else if (k === 'h') ws.send({ type: 'gest', kind: 'shake', v: 0.8 });
  else if (/^[1-9]$/.test(k)) { if (state?.menu || state?.dialog?.choices) ws.send({ type: 'ui', action: 'pick', index: Number(k) - 1 }); else ws.send({ type: 'ui', action: 'skill', index: Number(k) - 1 }); }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) e.preventDefault();
});
addEventListener('keyup', (e) => { keys.delete(e.key); const k = e.key.toLowerCase(); if (k === 'x' || k === 'escape') ws.send({ type: 'btn', k: 'B', down: false }); });
let kbHeading = 0, kbDiag = null;
setInterval(() => {
  if (!kbMode) return;
  let x = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0), y = (keys.has('ArrowDown') ? 1 : 0) - (keys.has('ArrowUp') ? 1 : 0);
  // 斜走放開時兩個鍵很難同時放：剛從斜向變成單一方向的 0.12 秒內仍算斜向，停下來才不會轉成側面
  const now = performance.now();
  if (x && y) { kbDiag = { x, y, at: now }; }
  else if ((x || y) && kbDiag && now - kbDiag.at < 120 && (x === kbDiag.x || y === kbDiag.y)) { x = kbDiag.x; y = kbDiag.y; }
  ws.send({ type: 'move', x, y });
  if (keys.has('q') || keys.has('e')) { const d = (keys.has('e') ? 1 : 0) - (keys.has('q') ? 1 : 0); kbHeading += d * 6; ws.send({ type: 'head', deg: kbHeading }); ws.send({ type: 'spin', deg: 24 }); }
  if (keys.has('v')) ws.send({ type: 'mic', level: 0.9, pitch: 440 });
  ws.send({ type: 'still', v: keys.has('c') || (!x && !y) ? 1 : 0.3 });
}, 50);

// ---------- 主迴圈 ----------
let last = performance.now(), tAcc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now; tAcc += dt;
  updateRenderClock(dt);
  updateCamera(dt);
  syncEntities(dt, tAcc);
  processFx();
  composer.render();
  drawFx(dt, tAcc);
}
requestAnimationFrame(frame);
