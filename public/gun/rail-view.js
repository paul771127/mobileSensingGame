// 《手機神槍手》末班車 3D：Three.js 第三人稱畫面（街景、槍手、敵人、子彈、特效）。
// 相機固定在 (0, 3.30, 5.30)、俯角 0.21 弧度、垂直視角 58°，不跟著槍手橫移；HUD 與準星由 display.js 畫在上層的 2D 畫布。
// 模型在 /assets/gun/market3d/；缺檔就用方塊代替並把路徑記在 missing。
import * as THREE from 'three';
import { EXPRESS } from '/gun/rail-levels.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  BEAT, CAM, SPEED, SEG_LEN, PLAYER_Y, CENTER_Y, RAIL_TYPES, DODGE_TOL, ARRIVE_SEC, PROPS, BOSS, SURGE_TEACH,
  enemyAt, weakWorld, muzzleWorld, shotAt, screenRay, hitEnemy, worldToScreen, propAt, bossPart, GROUND, WEAPONS, bastionOpenAt,
} from '/gun/rail-shared.js';
import { levelOf, LEVEL_COUNT, SKIFF, skiffCenter, pathOf, ACTION, HAZARD, hazardAsset, ECHO } from '/gun/rail-levels.js';
import { poseAt, toCar, onTrack, SEG } from '/gun/rail-path.js';

const ROOT = '/assets/gun/market3d/';
const FILES = [
  'bends/player/blue', 'bends/player/orange', 'bends/fx/up', 'bends/fx/down', 'bends/fx/land', 'bends/fx/crash', 'enemy/grunt', 'enemy/runner', 'enemy/tank', 'enemy/drone',
  'fx/burst', 'fx/evade', 'fx/flash', 'fx/impact', 'fx/lock', 'fx/plasma', 'fx/shell', 'fx/trail',
  'scene/market-1', 'scene/market-2', 'scene/market-3', 'scene/tunnel', 'scene/bridge', 'scene/station', 'scene/rain', 'scene/skyline',
  // 第一關改版的美術包（surge/）：首領、武器與拾取標記、可互動物件、場地、特效
  'surge/boss/devourer',
  ...['pulse', 'rail', 'scatter', 'swarm', 'twin'].flatMap((w) => [`surge/weapon/${w}`, `surge/weapon/${w}-token`]),
  ...['cylinder', 'kiosk', 'relay', 'sign', 'truck'].map((n) => `surge/prop/${n}`),
  ...['cargo', 'cranes', 'crossing', 'quay'].map((n) => `surge/stage/${n}`),
  ...['arc', 'beam', 'bolt', 'detonate', 'fan', 'lane', 'perfect', 'recover', 'rocket', 'scrap', 'shock', 'spark', 'tracer', 'volley', 'wake'].map((n) => `surge/fx/${n}`),
];
const STAGE = { crossing: 'surge/stage/crossing', cargo: 'surge/stage/cargo', quay: 'surge/stage/quay' };
const segAsset1 = (kind) => STAGE[kind] || `scene/${kind}`;
const enemyModel = (type) => RAIL_TYPES[type].model || `enemy/${type}`;
const SHOT_MODEL = { torpedo: 'skyway/fx/torpedo', rivet: 'foundry/fx/rivet', dart: 'metro/fx/dart', glyph: 'nexus/fx/pulse' };
const PROP_FX = { buoy: 'skyway/fx/discharge', jammer: 'skyway/fx/discharge', anchor: 'skyway/fx/foam', valve: 'foundry/fx/steam', boiler: 'foundry/fx/slag', coupler: 'foundry/fx/grind' };
const SHOT_FX = { pulse: 'surge/fx/tracer', twin: 'surge/fx/bolt', rail: 'surge/fx/beam', scatter: 'surge/fx/fan', fork: 'surge/fx/tracer', breaker: 'surge/fx/bolt' };
const FALLBACK = { 'enemy/grunt': [1.6, 2.1, 0.9, 0x3fbf9f], 'enemy/runner': [1.6, 1.7, 0.9, 0xf2c230], 'enemy/tank': [2.6, 2.5, 1.2, 0xd9534a], 'enemy/drone': [1.8, 0.6, 0.8, 0x9b6cf0], 'player/blue': [0.9, 2, 0.9, 0x3aa0ff], 'player/orange': [0.9, 2, 0.9, 0xff9f2e], 'fx/plasma': [0.4, 0.4, 0.9, 0xff5364], 'fx/shell': [0.5, 0.5, 1, 0xffb435] };
import { RELOAD_ANIM } from '/gun/mods-shared.js';
import { createLighting } from '/gun/rail-light.js';
const SIDES = ['A', 'B'];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const BOSS_BAND = DODGE_TOL.wave;

export function createRailView({ canvas, W = 1600, H = 900 }) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { console.warn('[gun/rail] 無法建立 WebGL，末班車改用 2D 版', e); return { ok: false, missing: [], loading: false }; }
  renderer.setSize(W, H, false);
  const scene = new THREE.Scene();
  const SKY = { market: new THREE.Color(0x0b1433), crossing: new THREE.Color(0x0d1736), tunnel: new THREE.Color(0x020308), bridge: new THREE.Color(0x0e1a40), cargo: new THREE.Color(0x0a1428), quay: new THREE.Color(0x10162e), arrival: new THREE.Color(0x2a2340) };
  scene.background = SKY.market.clone();
  scene.fog = new THREE.Fog(scene.background.getHex(), 45, 118);
  const camera = new THREE.PerspectiveCamera(CAM.fov, CAM.aspect, CAM.near, CAM.far);
  camera.position.set(...CAM.pos); camera.rotation.x = CAM.rx;
  // 光影與後製都在 rail-light.js（主光投影、環境反射、濕路面、泛光、火光）。?gfx=0|1|2 指定畫質，不指定就依幀率自動調
  const gq = new URLSearchParams(location.search).get('gfx');
  const LT = createLighting(renderer, scene, camera, { W, H, quality: gq != null && /^[012]$/.test(gq) ? Number(gq) : null });
  const MUZZLE_OFF = new THREE.Vector3(0, 1.4, -0.8);
  const WET = { 1: 1, 2: 0.7, 3: 0.25, 4: 0.5, 5: 0.3 };                       // 各關路面濕度：夜市下雨、高架靠海、機廠乾熱
  const FLASH = { 'fx/flash': [0xffb060, 0.5], 'fx/burst': [0xffc890, 0.8], 'fx/impact': [0x7fe8ff, 0.3], 'surge/fx/detonate': [0xff9a40, 1.8], 'surge/fx/spark': [0xfff0b0, 0.5], 'surge/fx/shock': [0x9fd8ff, 0.9] };

  // ---------- 載入 ----------
  const assets = {}, missing = [];
  let pending = FILES.length;
  const loader = new GLTFLoader(), asked = new Set(), bad = new Set();
  function load(files) {
    for (const f of files) {
      if (asked.has(f)) continue;
      asked.add(f); if (!FILES.includes(f)) pending++;
      loader.load(`${ROOT}${f}.glb`, (g) => { LT.prep(f, g.scene); assets[f] = g; pending--; }, undefined, () => { missing.push(`${ROOT}${f}.glb`); bad.add(f); pending--; console.warn(`[gun/rail] 缺模型，用方塊代替：${ROOT}${f}.glb`); });
    }
  }
  load(FILES);
  // 第二、三關的模型進關才載入（不一次載三關）；過關結算時先在背景載下一關
  const preload = (n) => { const L = levelOf(n); load([...(L.files || []), ...(L.enemyFiles || []), ...(L.bendFiles || [])]); };   // 含這一關用到的彎道區域與障礙
  let LV = levelOf(1), backdrop = null;
  preload(1);
  // 換關時釋放別關的模型（基本包與目前這一關留著），五關不會一起常駐
  function release() {
    const keep = new Set([...FILES, ...(LV.files || []), ...(LV.enemyFiles || []), ...(LV.bendFiles || []), ...skinFiles()]);
    for (const f of Object.keys(assets)) {
      if (f.startsWith('album/weapon/') && SIDES.some((s) => players[s]?.wkey === f)) continue;   // 手上正拿著的塗裝
      if (keep.has(f)) continue;
      assets[f].scene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose(); } });
      delete assets[f]; asked.delete(f);
    }
    for (const k of Object.keys(segPool)) delete segPool[k];
  }
  // 產生一份模型：{ obj, mixer, actions }
  function make(name, { ownMaterials = false } = {}) {
    const g = assets[name];
    let obj;
    if (g) obj = g.scene.clone(true);
    else {
      const fb = FALLBACK[name] || [0.5, 0.5, 0.5, 0xffffff];
      obj = new THREE.Mesh(new THREE.BoxGeometry(fb[0], fb[1], fb[2]), new THREE.MeshStandardMaterial({ color: fb[3] }));
      if (name.startsWith('enemy/') || name.startsWith('player/')) obj.geometry.translate(0, name === 'enemy/drone' ? 0 : fb[1] / 2, 0);
      const wrap = new THREE.Group(); wrap.add(obj); obj = wrap;
    }
    if (ownMaterials) obj.traverse((m) => { if (m.isMesh) { m.material = m.material.clone(); m.material.transparent = true; } });
    const mixer = new THREE.AnimationMixer(obj), actions = {};
    for (const clip of g?.animations || []) actions[clip.name] = mixer.clipAction(clip);
    return { obj, mixer, actions };
  }
  const once = (a) => { if (!a) return null; a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; return a; };

  // ---------- 街景：每段 12 m，以每秒 6 m 往 +Z 流過 ----------
  const segPool = {}, segActive = new Map();
  function updateSegments(dist, arriveSeg) {
    const lo = Math.floor((dist - 22) / SEG_LEN), hi = lo + 12, path = pathOf(LV.id);
    for (const [i, s] of segActive) if (i < lo || i > hi) { scene.remove(s.obj); (segPool[s.kind] ||= []).push(s.obj); segActive.delete(i); }
    for (let i = lo; i <= hi; i++) {
      let s = segActive.get(i);
      const kind = LV.segmentKind(i, arriveSeg, lastState.ref?.surge?.picks), segAsset = (k) => LV.segAsset(k) || segAsset1(k);   // 彎道區域 → 這一關自己的場景 → 第一關原本的
      if (s && s.kind !== kind) { scene.remove(s.obj); (segPool[s.kind] ||= []).push(s.obj); segActive.delete(i); s = null; } // 擊破首領後，前方的碼頭換成車站
      if (!s) {
        let obj = segPool[kind]?.pop();
        if (!obj) {
          obj = assets[segAsset(kind)] ? assets[segAsset(kind)].scene.clone(true) : new THREE.Mesh(new THREE.PlaneGeometry(24, SEG_LEN).rotateX(-Math.PI / 2).translate(0, 0, -SEG_LEN / 2), new THREE.MeshStandardMaterial({ color: kind === 'tunnel' ? 0x10131f : 0x1b2a44 }));
        }
        s = { obj, kind }; segActive.set(i, s); scene.add(obj);
      }
      if (!s.obj.userData.mixed) {                                               // 風機、齒輪、裝飾沖壓機：循環播放（不參與判定）
        s.obj.userData.mixed = true;
        const clips = assets[segAsset(kind)]?.animations || [];
        if (clips.length) { const mx = s.obj.userData.mixer = new THREE.AnimationMixer(s.obj); for (const c of clips) mx.clipAction(c).play(); }
      }
      if (s.obj.userData.mixer && !calm) s.obj.userData.mixer.setTime(lastState.lt || 0);
      // 段首的世界姿態換到車體座標：位置與朝向每幀一起更新（池化重用的物件也在這裡重設完整姿態）
      const q = toCar(path, dist, i < 0 ? { x: 0, z: -i * SEG_LEN, h: 0 } : path.segs[Math.min(i, path.count - 1)]);
      s.obj.position.set(q.x, 0, q.z); s.obj.rotation.y = q.yaw;
    }
  }
  let skyline = null, rain = null, cranes = null;
  function buildStatics() {
    skyline = make('scene/skyline').obj; skyline.position.set(0, 0, -112); scene.add(skyline);
    rain = make('scene/rain').obj; scene.add(rain);
    rain.traverse((m) => { if (m.isMesh) { m.material = m.material.clone(); m.material.transparent = true; m.material.opacity = 0.35; m.material.depthWrite = false; } });
    cranes = make('surge/stage/cranes').obj; cranes.visible = false; scene.add(cranes);
  }

  // 換關：街景段落全部換掉，遠景換成這一關的
  function setLevel(n) {
    if (LV.id === n) return;
    LV = levelOf(n); preload(n);
    for (const [i, sg] of segActive) { scene.remove(sg.obj); (segPool[sg.kind] ||= []).push(sg.obj); segActive.delete(i); }
    if (backdrop) { scene.remove(backdrop.obj); backdrop = null; }
    release();
  }

  // ---------- 槍手 ----------
  const players = {};
  // ---------- 外觀（乘客簿的衣櫃）：A、B 各一組，角色 / 槍 / 磁浮板分開；只載目前穿的，載不到就用原裝 ----------
  let outfit = { A: {}, B: {} };
  const COLOR_OF = { A: 'blue', B: 'orange' };
  const riderKey = (side) => { const s = outfit[side]?.rider, k = s && `album/rider/${s}-${COLOR_OF[side]}`; return k && assets[k] ? k : `bends/player/${COLOR_OF[side]}`; };
  const boardKey = (side) => { const s = outfit[side]?.board, k = s && `album/board/${s}`; return k && assets[k] ? k : null; };
  const weaponKey = (side, name) => { const s = outfit[side]?.weapon, k = s && `album/weapon/${s}-${name}`; if (k && !asked.has(k)) load([k]); return k && assets[k] ? k : WEAPONS[name].model || `surge/weapon/${name}`; };
  function skinFiles() { const out = []; for (const s of SIDES) { const o = outfit[s] || {}; if (o.rider) out.push(`album/rider/${o.rider}-${COLOR_OF[s]}`); if (o.board) out.push(`album/board/${o.board}`); } return out; }
  function setOutfit(o) { outfit = { A: { ...(o?.A || {}) }, B: { ...(o?.B || {}) } }; load(skinFiles()); }
  const dropOwn = (obj) => obj.traverse((m) => { if (m.isMesh && m.material?.dispose) m.material.dispose(); });   // 只丟這一份自己複製的材質；幾何與貼圖留在原件上
  function ensurePlayer(side) {
    const key = riderKey(side), old = players[side];
    if (old && old.key === key) return old;
    if (old) {                                                                  // 換角色：回收舊的 mixer、材質與外掛
      old.mixer.stopAllAction(); old.wm?.mixer.stopAllAction(); old.bm?.mixer.stopAllAction();
      scene.remove(old.box); dropOwn(old.box);
    }
    const m = make(key, { ownMaterials: true });
    const box = new THREE.Group(); box.add(m.obj); scene.add(box);       // 外層容器負責平移；動畫只管姿勢
    const p = { ...m, key, side, box, x: old ? old.x : null, v: old ? old.v : 0, lean: old ? old.lean : 0, opacity: 1, reloading: false, muzzle: m.obj.getObjectByName('Muzzle'), gun: m.obj.getObjectByName('Gun'), board: m.obj.getObjectByName('Board'), weapon: null, wkey: null, wm: null, bm: null, bkey: null, barrel: 0 };
    // 新槍掛在 Gun 底下的獨立容器：沿用 Gun 的動畫變換，只藏掉原本的舊槍網格（不能藏整個 Gun，否則新槍也不見）。
    // Gun 可能被載成 Group（底下才是網格）：逐一藏原裝網格，Gun 自己的姿態、Muzzle 與新掛架都留著
    if (p.gun) {
      p.gun.traverse((x) => { if (x.isMesh) { x.material = x.material.clone(); x.material.visible = false; x.userData.hiddenGun = true; } });
      p.mount = new THREE.Group(); p.mount.position.set(0, 0.04, -0.12); p.gun.add(p.mount);
    }
    for (const n of ['Cruise', 'LeanLeft', 'LeanRight']) if (p.actions[n]) { p.actions[n].play(); p.actions[n].setEffectiveWeight(n === 'Cruise' ? 1 : 0); }
    for (const n of ['Fire', 'Reload', 'Hit']) once(p.actions[n]);
    return (players[side] = p);
  }
  function setWeapon(p, name) {
    if (!p.mount) return;
    const wkey = weaponKey(p.side, name);                                       // 槍種 + 塗裝一起當鍵：換塗裝、塗裝載好了都會換
    if (p.wkey === wkey) return;
    if (p.wm) { p.wm.mixer.stopAllAction(); p.mount.remove(p.wm.obj); dropOwn(p.wm.obj); }   // 切槍：停掉舊動作，不讓不同模型的同名動畫互相綁定
    const first = p.weapon == null || p.weapon === name;                        // 同一把槍只是換塗裝：不重播上膛
    p.weapon = name; p.wkey = wkey;
    p.wm = make(wkey, { ownMaterials: true });
    once(p.wm.actions.Fire); once(p.wm.actions.Equip);
    p.mount.add(p.wm.obj);
    p.tips = ['Tip', 'BarrelL', 'BarrelR'].map((n) => p.wm.obj.getObjectByName(n));
    if (!first) p.wm.actions.Equip?.reset().play();
  }
  function playOnce(p, name, fade = 0.04) { const a = p.actions[name]; if (!a) return; a.reset().setEffectiveWeight(1).fadeIn(fade).play(); a.paused = false; a.timeScale = 1; }
  function updatePlayer(side, sp, wx, dt, fadeOut) {
    const p = ensurePlayer(side);
    if (p.x == null) p.x = wx;
    const v = dt > 0 ? (wx - p.x) / dt : 0;
    p.x = wx; p.v += (v - p.v) * Math.min(1, dt * 18);
    // 依橫移速度的方向與大小調整傾身：約 100 ms 內跟上，三個權重合計為 1；停下就站直，位置留在原地
    const want = calm ? 0 : clamp(p.v / 1.6, -1, 1);
    p.lean += (want - p.lean) * (1 - Math.exp(-dt / 0.1));
    const l = Math.max(0, -p.lean), r = Math.max(0, p.lean);
    // 跳 / 蹲：動畫時間跟伺服器的起始時間走（低動態也一樣追幀）；播放期間壓低巡航與傾身，免得稀釋姿勢
    const a = sp.act, au = a ? lastState.lt - a.at : -1, on = a && au >= 0 && au < ACTION.len;
    const aw = on ? Math.min(1, au / 0.08, (ACTION.len - au) / 0.12) : 0, rest = 1 - 0.92 * aw;
    for (const n of ['Jump', 'Duck']) { const act = p.actions[n]; if (!act) continue; const me = on && (a.k === 'jump') === (n === 'Jump'); if (me) pose(p, n, au, aw); else act.setEffectiveWeight(0); }
    if (p.wasAct && !on && p.wasAct === 'jump') spawnFx('bends/fx/land', new THREE.Vector3(wx, 0.234, 0), { rotX: -Math.PI / 2, scale: 1.2 });
    p.wasAct = on ? a.k : null;
    p.actions.LeanLeft?.setEffectiveWeight(l * rest); p.actions.LeanRight?.setEffectiveWeight(r * rest); p.actions.Cruise?.setEffectiveWeight((1 - l - r) * rest);
    // 換彈：抬槍階段停在一半，回正才播尾段
    const rl = p.actions.Reload;
    if (rl) {
      const rs = 1 / (RELOAD_ANIM[sp.quick || 0] || 1);                        // 快速換彈：動作縮成 90 / 80 / 70%（補彈時間仍由伺服器決定）
      if (sp.reloading && !p.reloading) { rl.reset().setEffectiveWeight(1).play(); rl.paused = false; rl.timeScale = rs; }
      if (sp.reloading && rl.time >= 0.32) { rl.time = 0.32; rl.paused = true; }
      if (!sp.reloading && p.reloading) { rl.paused = false; rl.timeScale = rs; }
    }
    p.reloading = sp.reloading;
    p.box.position.set(wx, PLAYER_Y, 0);
    p.box.visible = true;
    // 擋到準星或敵人弱點時把自己變淡
    p.opacity += ((fadeOut ? 0.45 : 1) - p.opacity) * Math.min(1, dt * 10);
    setWeapon(p, sp.weapon || 'pulse');
    // 磁浮板外掛：直接掛在 Board 的局部原點（Board 是整個角色動作的父節點，不隱藏、不另外套跳躍）；原裝板只卸下外掛
    const bkey = boardKey(side);
    if (p.bkey !== bkey && p.board) {
      if (p.bm) { p.bm.mixer.stopAllAction(); p.board.remove(p.bm.obj); dropOwn(p.bm.obj); p.bm = null; }
      p.bkey = bkey;
      if (bkey) { p.bm = make(bkey, { ownMaterials: true }); p.board.add(p.bm.obj); p.bm.actions.CruiseGlow?.play(); once(p.bm.actions.Boost); }
    }
    p.bm?.mixer.update(calm ? 0 : dt);
    p.obj.traverse((m) => { if (m.isMesh && !m.userData.hiddenGun) { m.material.opacity = p.opacity; m.material.depthWrite = p.opacity > 0.9; } });
    p.mixer.update(calm ? dt * 0.5 : dt);
    p.wm?.mixer.update(dt);
  }
  const muzzlePos = (side) => {
    const p = players[side];
    if (p?.tips) { // 新槍的 Tip；雙管交替從左右槍管出
      const tip = (p.tips[1] && p.tips[2] ? p.tips[1 + (p.barrel++ % 2)] : null) || p.tips[0];
      if (tip) { p.box.updateMatrixWorld(true); return tip.getWorldPosition(new THREE.Vector3()); }
    }
    if (p?.muzzle) { p.box.updateMatrixWorld(true); return p.muzzle.getWorldPosition(new THREE.Vector3()); }
    return new THREE.Vector3((p?.x || 0) + 0.34, PLAYER_Y + 1.44, -1.06);
  };

  // ---------- 敵人 ----------
  const enemies = new Map();       // id → { obj, mixer, actions, type, dying, pos }
  const NAMES = ['Idle', 'Move', 'Attack'];
  function updateEnemies(state, beat, dt) {
    const seen = new Set();
    for (const e of state.enemies) {
      seen.add(e.id);
      let m = enemies.get(e.id);
      if (!m) {
        m = { ...make(enemyModel(e.type)), type: e.type, dying: 0, w: { Idle: 0, Move: 1, Attack: 0 }, pos: [0, 0, 0] };
        for (const n of NAMES) if (m.actions[n]) { m.actions[n].play(); m.actions[n].setEffectiveWeight(n === 'Move' ? 1 : 0); }
        if (m.actions.Attack) m.actions.Attack.paused = true;
        once(m.actions.Hit); once(m.actions.Defeat);
        enemies.set(e.id, m); scene.add(m.obj);
      }
      if (m.actions.Open) {                                                    // 盾牆：開甲跟著伺服器的時間，被冷卻 / 破鉚撐開時停在全開
        const ot = bastionOpenAt({ ...e, openUntil: e.openUntil }, lastState.lt);
        pose(m, 'Open', ot, ot > 0 ? 1 : 0);
      }
      const st = enemyAt(e, beat);
      m.pos = st.pos; m.obj.position.set(...st.pos);
      const k = Math.min(1, dt * 12);
      for (const n of NAMES) { m.w[n] += ((st.anim === n ? 1 : 0) - m.w[n]) * k; m.actions[n]?.setEffectiveWeight(m.w[n]); }
      if (m.actions.Attack) m.actions.Attack.time = clamp(st.anim === 'Attack' ? st.at : 0, 0, m.actions.Attack.getClip().duration - 0.01); // 抬槍、蓄力、出膛跟著伺服器的拍子走
      m.mixer.update(dt);
    }
    for (const [id, m] of enemies) {
      if (seen.has(id)) continue;
      if (m.dying > 0) { m.dying -= dt; m.mixer.update(dt); if (m.dying > 0) continue; }
      scene.remove(m.obj); enemies.delete(id);
    }
  }

  // ---------- 敵方子彈、鎖定圈 ----------
  const shots = new Map();         // id → { obj, mixer, data }
  const locks = new Map();         // key → { obj, mixer, line }
  const slow = new Map();          // 被完美閃避的子彈 id
  function updateShots(state, beat, dt) {
    const seen = new Set();
    for (const s of state.shots || []) {
      if (s.result === 'hit' || s.result === 'graze') continue;      // 打中人：到此為止
      let b = beat;
      const sl = slow.get(s.id);                 // 完美閃避：只有這顆擦身而過的殘彈放慢（0.35 倍、0.32 秒），其他東西照常
      if (sl) b = s.ab + Math.min(beat - s.ab, 0.32 / BEAT) * 0.35 + Math.max(0, beat - s.ab - 0.32 / BEAT);
      const u = (b - s.fb) / (s.ab - s.fb);
      if (s.kind === 'band' || s.kind === 'dive') continue;                      // 地面帶另外畫（updateBands）
      if (u < 0 || u > (s.kind === 'wave' ? 1.05 : s.target === 'skiff' ? 1 : 1.7)) continue;
      if (s.done && s.target === 'skiff') continue;
      seen.add(s.id);
      let m = shots.get(s.id);
      if (!m) {
        if (s.kind === 'wave') { m = make('surge/fx/shock'); m.obj.rotation.x = -Math.PI / 2; m.obj.scale.setScalar(0.55); for (const a of Object.values(m.actions)) a.play(); } // 地波：貼地的衝擊圈
        else { m = make(SHOT_MODEL[s.kind] || `fx/${s.kind}`, { ownMaterials: !!s.decoy }); if (s.decoy) m.obj.traverse((o) => { if (o.isMesh) o.material.opacity = 0.4; });   // 尾跡：半透明、不傷人
          (m.actions.Spin || m.actions.Fly)?.play(); if (s.kind === 'torpedo') m.obj.scale.setScalar(1.5); m.obj.position.copy(V(s.from)); m.obj.lookAt(V(s.to)); }
        shots.set(s.id, m); scene.add(m.obj);
      }
      m.obj.position.copy(V(shotAt(s, b)));
      if (s.kind === 'wave') m.obj.position.y = 0.06;
      m.mixer.update(dt);
    }
    for (const [id, m] of shots) if (!seen.has(id)) { scene.remove(m.obj); shots.delete(id); }
  }
  function updateLocks(state, wx, dt) {
    const want = new Map();
    const U = state.surge, B = U?.boss, skc = U?.skiff ? skiffCenter(U.skiff.x) : null;
    for (const e of state.enemies) if (e.target && !e.fired && !e.gone) want.set(`e${e.id}`, { x: e.target === 'skiff' ? skc[0] : e.lockX ?? wx[e.target], pos: e.target === 'skiff' ? skc : null, frozen: e.lockX != null, from: muzzleWorld(e.type, enemies.get(e.id)?.pos || e.hold), kind: RAIL_TYPES[e.type].shot || (RAIL_TYPES[e.type].shell ? 'shell' : 'plasma') });
    for (const s of state.shots || []) if (!s.done && !GROUND[s.kind]) want.set(`s${s.id}`, { x: s.to[0], pos: s.target === 'skiff' ? s.to : null, frozen: true, from: null, kind: s.kind });
    for (const [i, l] of (B?.locks || []).entries()) want.set(`b${i}${l.side}`, { x: l.skiff ? skc[0] : l.x ?? wx[l.side], pos: l.skiff ? skc : null, frozen: l.x != null, from: l.from, kind: 'plasma' });
    for (const l of U?.lamps || []) for (const t of l.targets) if (lastState.lt < l.at) want.set(`l${l.i}${t.side}`, { x: t.lockX ?? wx[t.side], frozen: t.lockX != null, from: l.from, kind: 'plasma' }); // 訓練燈
    if (B && B.cannon && B.phase === 1) for (const sd of ['L', 'R']) { const c = B.cannon[sd]; if (c.target) want.set(`c${sd}`, { x: c.lockX ?? wx[c.target], frozen: c.lockX != null, from: bossPart(BOSS.muzzle, sd === 'L' ? -1 : 1, B.z), kind: 'plasma' }); }
    if (B && B.volley) for (const l of B.volley.locks) want.set(`v${l.side}`, { x: l.x, frozen: true, from: bossPart(BOSS.core, 1, B.z), kind: 'plasma' });
    for (const [key, w] of want) {
      let m = locks.get(key);
      if (!m) {
        m = make('fx/lock'); m.actions.Warn?.play();
        m.obj.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.depthTest = false; o.material.transparent = true; o.renderOrder = 5; } });
        m.line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xff3b4a, transparent: true, opacity: 0.55 }));
        m.line.frustumCulled = false;
        locks.set(key, m); scene.add(m.obj, m.line);
      }
      if (w.pos) m.obj.position.set(w.pos[0], w.pos[1], w.pos[2] + 0.5); else m.obj.position.set(w.x, CENTER_Y, 0.02);
      m.obj.scale.setScalar(((DODGE_TOL[w.kind] || 0.4) + 0.25) / 0.55 * (w.frozen ? 1 : 1.25));   // 還在追人的時候大一點，定住之後縮到實際範圍
      m.line.visible = !!w.from;
      if (w.from) { const a = m.line.geometry.attributes.position; a.setXYZ(0, ...w.from); if (w.pos) a.setXYZ(1, ...w.pos); else a.setXYZ(1, w.x, CENTER_Y, 0); a.needsUpdate = true; }
      m.mixer.update(dt);
    }
    for (const [key, m] of locks) if (!want.has(key)) { scene.remove(m.obj, m.line); locks.delete(key); }
  }

  // ---------- 特效 ----------
  const fx = [];
  function spawnFx(name, pos, { scale = 1, lookAt = null, stretch = 0, mirror = false, clip: clipName = null, rotX = 0, wide = 0 } = {}) {
    if (fx.length > 48) { const old = fx.shift(); scene.remove(old.obj); }      // 限制同時顯示的數量，多人連射不會堆積
    const anims = assets[name]?.animations || [];
    const m = make(name), clip = (clipName && anims.find((c) => c.name === clipName)) || anims[0]; // 指定名稱就按名稱播，不是只拿第一段
    m.obj.position.copy(pos);
    if (FLASH[name] && !calm) LT.flash(pos, FLASH[name][0], FLASH[name][1] * Math.min(1.6, scale / 1.6));   // 火光照亮周圍（減少動態時不閃）
    if (lookAt) m.obj.lookAt(lookAt);
    m.obj.scale.set((mirror ? -scale : scale) * (wide || 1), scale, stretch || scale);
    if (rotX) m.obj.rotation.x = rotX;
    if (clip) once(m.actions[clip.name]).play();
    m.life = clip ? clip.duration : 0.15;
    fx.push(m); scene.add(m.obj);
  }
  const tracers = [];              // 等同一批事件處理完才知道打到哪裡
  const lastState = { ref: null, beat: 0 };
  function flushTracers() {
    for (const t of tracers.splice(0)) {
      const from = muzzlePos(t.side);
      let to = t.to;
      if (t.weapon === 'swarm') { spawnFx('fx/flash', from, { scale: 0.9 }); continue; }   // 飛彈另外飛
      const fxName = SHOT_FX[t.weapon];
      if (fxName && to) { // 新武器的彈道：模型沿 −Z 長 1 m，拉到目標距離；霰彈的扇形連 X 也跟著距離放大
        const len = from.distanceTo(to);
        spawnFx(fxName, from, { lookAt: from.clone().multiplyScalar(2).sub(to), stretch: len, wide: t.weapon === 'scatter' ? len * 0.95 : 0 });
        spawnFx('fx/flash', from, { scale: t.weapon === 'rail' ? 1.1 : 0.7 });
        if (t.impact) spawnFx('fx/impact', to, { scale: 1.1 });
        continue;
      }
      if (!to) { // 沒打中東西：射線與地面的交點，或前方遠點
        const ray = screenRay(t.x, t.y);
        let d = 45;
        if (ray.d[1] < -0.02) d = Math.min(d, -ray.o[1] / ray.d[1]);
        to = new THREE.Vector3(ray.o[0] + ray.d[0] * d, ray.o[1] + ray.d[1] * d, ray.o[2] + ray.d[2] * d);
      }
      const len = from.distanceTo(to);
      // trail 模型沿本地 −Z 長 1.78 m：讓 −Z 指向目標再拉長
      spawnFx('fx/trail', from, { lookAt: from.clone().multiplyScalar(2).sub(to), stretch: len / 1.78 });
      spawnFx('fx/flash', from, { scale: 0.7 });
      if (t.to && t.impact) spawnFx('fx/impact', to, { scale: 1.1 });
    }
  }
  let shake = 0, calm = false;
  function onEvent(ev) {
    switch (ev.k) {
      case 'shot': tracers.push({ side: ev.side, x: ev.x, y: ev.y, to: ev.to ? V(ev.to) : null, weapon: ev.weapon, impact: false, aimed: !!ev.to }); if (players[ev.side]) { playOnce(players[ev.side], 'Fire', 0.02); players[ev.side].wm?.actions.Fire?.reset().play(); if (!calm) LT.flash(players[ev.side].obj.position.clone().add(MUZZLE_OFF), 0x9fe8ff, 0.35); } break;
      case 'hit': case 'kill': case 'intercept': {
        const t = [...tracers].reverse().find((x) => x.side === ev.side && (!x.to || x.aimed));
        const hw = ev.hw || ev.w;
        if (t && hw && !ev.env && t.weapon !== 'scatter' && t.weapon !== 'rail') { t.to = V(hw); t.aimed = false; t.impact = ev.k === 'hit'; }
        if (ev.k === 'hit') { const m = enemies.get(ev.eid); if (m?.actions.Hit) m.actions.Hit.reset().setEffectiveWeight(1).play(); }
        if (ev.k === 'kill') {
          const m = enemies.get(ev.eid);
          if (m) { m.dying = 0.75; if (m.actions.Defeat) { for (const n of NAMES) m.actions[n]?.setEffectiveWeight(0); m.actions.Defeat.reset().setEffectiveWeight(1).play(); } }
          if (RAIL_TYPES[ev.etype]?.killFx) spawnFx(RAIL_TYPES[ev.etype].killFx, V(ev.w), { scale: 2.2 });
          spawnFx('fx/burst', V(ev.w), { scale: ev.etype === 'tank' || ev.etype === 'bastion' ? 3.2 : RAIL_TYPES[ev.etype]?.fly || ev.etype === 'drone' ? 1.8 : 2.3 });
        }
        if (ev.k === 'intercept') { spawnFx('fx/burst', V(ev.w), { scale: 1.5 }); const s = shots.get(ev.shot); if (s) { scene.remove(s.obj); shots.delete(ev.shot); } }
        break;
      }
      case 'efire': {
        const m = enemies.get(ev.eid);
        if (m) spawnFx('fx/flash', V(muzzleWorld(m.type, m.pos)), { scale: ev.kind === 'shell' ? 2 : 1.3 });
        else { const s = lastState.ref?.shots?.find((x) => x.id === ev.shot); if (s && s.kind !== 'wave') spawnFx('fx/flash', V(s.from), { scale: 1.8 }); }
        break;
      }
      case 'perfect': { // 青色光圈在胸前、滑板後方留殘影；低動態只亮光圈
        const c = V(ev.w);
        spawnFx('surge/fx/perfect', new THREE.Vector3(c.x, c.y, 0.25), { scale: 1.1 });
        if (!calm) { spawnFx('surge/fx/wake', new THREE.Vector3(c.x - ev.dir * 0.5, PLAYER_Y, 0.2), { mirror: ev.dir < 0 }); slow.set(ev.shot, true); }
        if (!calm) players[ev.side]?.bm?.actions.Boost?.reset().play();        // 板的外掛：完美閃避後噴一下（0.51 秒）
        break;
      }
      case 'counter': case 'refill': case 'heal':
        for (const sd of ev.side ? [ev.side] : SIDES) if (players[sd]?.box.visible) spawnFx('surge/fx/recover', new THREE.Vector3(players[sd].x || 0, CENTER_Y, 0.3), { scale: 0.9 });
        break;
      case 'pickup': {
        spawnFx(`${WEAPONS[ev.weapon].model || `surge/weapon/${ev.weapon}`}-token`, V(ev.w), { clip: 'Collect' });
        spawnFx('surge/fx/spark', V(ev.w), { scale: 1.4 });
        const tk = [...tokens.entries()].find(([, m]) => m.tid === ev.tid && m.solo); if (tk) { scene.remove(tk[1].obj); tokens.delete(tk[0]); }
        break;
      }
      case 'prophit': spawnFx('surge/fx/spark', V(ev.w), { scale: 1.2 }); break;
      case 'prop': spawnFx('surge/fx/spark', V(ev.w), { scale: 1.6 }); if (PROP_FX[ev.kind]) spawnFx(PROP_FX[ev.kind], V(ev.w), { scale: ev.kind === 'boiler' ? 3 : 1.8 }); if (ev.kind === 'boiler' && !calm) shake = 0.6; break;
      // 第二、三關
      case 'skiffhit': spawnFx('skyway/fx/foam', V(ev.w), { scale: 1.8 }); spawnFx('fx/impact', V(ev.w), { scale: 1.6 }); if (skiff) { once(skiff.actions.Hit)?.reset().setEffectiveWeight(1).play(); } if (!calm && !ev.teach) shake = 0.35; break;
      case 'ward': if (!ev.on && ev.w) spawnFx('skyway/fx/discharge', V(ev.w), { scale: 2 }); break;
      case 'shield': spawnFx('skyway/fx/discharge', V(ev.w), { scale: 1 }); break;
      case 'tether': { const a = V(ev.from), b = V(ev.to); spawnFx('skyway/fx/tether', a, { lookAt: b, stretch: a.distanceTo(b), scale: 2 }); spawnFx('surge/fx/spark', b, { scale: 1.2 }); break; } // tether 是 +Z 朝目標
      case 'armor': spawnFx('foundry/fx/grind', V(ev.hw), { scale: 1.4 }); break;
      case 'gust': spawnFx('skyway/fx/gust', new THREE.Vector3(0, 1.6, -4), { scale: 5, mirror: ev.dir < 0 }); break;
      case 'coolant': for (const m of enemies.values()) if (m.actions.Open) spawnFx('foundry/fx/steam', new THREE.Vector3(m.pos[0], m.pos[1] + 1.2, m.pos[2] + 0.8), { scale: 2 }); spawnFx('foundry/fx/steam', new THREE.Vector3(0, 1.2, -5), { scale: 3 }); break;
      case 'cell': if (lastState.ref?.surge?.skiff && ev.up) spawnFx('skyway/fx/discharge', V(skiffCenter(lastState.ref.surge.skiff.x)), { scale: 1.5 }); break;
      case 'arc': for (const to of ev.to) { const a = V(ev.from), b = V(to); spawnFx('surge/fx/arc', a, { lookAt: b, stretch: a.distanceTo(b) }); spawnFx('surge/fx/spark', b, { scale: 1.2 }); } break; // arc 是 +Z 朝目標
      case 'envhit':
        if (ev.kind === 'cylinder') { spawnFx('surge/fx/detonate', V(ev.w), { scale: 1.7 }); if (!calm) shake = 0.7; }
        if (ev.kind === 'sign') { spawnFx('surge/fx/shock', new THREE.Vector3(ev.w[0], 0.06, ev.w[2]), { rotX: -Math.PI / 2, scale: 2 }); if (!calm) shake = 0.4; }
        break;
      case 'rockets': for (const to of ev.to) rockets.push({ ...make('surge/fx/rocket'), from: V(ev.from), to: V(to), t: 0, fly: ev.fly }); for (const r of rockets) if (!r.obj.parent) { r.actions.Fly?.play(); scene.add(r.obj); } break;
      case 'bosshit': spawnFx('fx/impact', V(ev.hw), { scale: 1.3 }); break;
      case 'clang': spawnFx('surge/fx/spark', V(ev.hw), { scale: 0.6 }); break;
      case 'cannon': spawnFx('surge/fx/detonate', V(ev.w), { scale: 1.3 }); if (!calm) shake = 0.6; break;
      case 'level': setLevel(ev.level); break;
      // 第四、五關
      case 'pick': spawnFx('metro/fx/slipstream', V(ev.w), { scale: 1.8 }); break;
      case 'ex': {                                                              // 夜班快線的能力：在觸發點（沒有就在槍手身上）放一次 Burst
        const pl = players[ev.side], at = ev.w ? V(ev.w) : new THREE.Vector3(pl ? pl.box.position.x : 0, 1.3, -0.4);
        spawnFx(`express/fx/${ev.mod}`, at, { scale: ev.w ? 1.5 : 1.1 });
        break;
      }
      case 'cut': spawnFx('metro/fx/slipstream', V(ev.w), { scale: 1.4 }); spawnFx('surge/fx/spark', V(ev.w), { scale: 2 }); break;
      case 'echo': if (ev.ok && ev.w) spawnFx('nexus/fx/unlock', V(ev.w), { scale: 1.5 }); else if (ev.ok === false && ev.w) spawnFx('surge/fx/spark', V(ev.w), { scale: 0.8 }); break;
      case 'obhit': if (players[ev.side]) { playOnce(players[ev.side], 'Hit'); spawnFx('bends/fx/crash', new THREE.Vector3(ev.wx, ev.act === 'jump' ? 0.9 : 1.9, -0.2), { scale: 2.6 }); if (!calm) shake = 0.8; } break;
      case 'latch': spawnFx('surge/fx/detonate', V(ev.w), { scale: 0.9 }); spawnFx('surge/fx/spark', V(ev.w), { scale: 2 }); break;
      case 'slamland': spawnFx('surge/fx/shock', new THREE.Vector3(ev.w[0], 0.06, ev.w[2]), { rotX: -Math.PI / 2, scale: 1.6 }); if (!calm) shake = 0.5; break;
      case 'volley': if (lastState.ref?.surge?.boss) spawnFx('surge/fx/volley', V(bossPart(BOSS.core, 1, lastState.ref.surge.boss.z)).add(new THREE.Vector3(0, 0, 0.7)), { scale: 1.5 }); break;
      case 'vfire': for (const d of ev.decoys) { const m = make('fx/plasma', { ownMaterials: true }); m.obj.traverse((o) => { if (o.isMesh) { o.material.opacity = 0.35; o.material.color?.multiplyScalar(0.45); } }); m.actions.Spin?.play(); decoys.push({ ...m, from: V(ev.from), to: V(d), t: 0, fly: ev.fly }); scene.add(m.obj); } break; // 偏離軌道的裝飾彈：顏色偏暗
      case 'bossdown': {
        const c = V(ev.w);
        spawnFx('surge/fx/detonate', c, { scale: 2.6 });
        if (bossLv() === 4) spawnFx('metro/fx/plume', c, { scale: 3.4 }); if (bossLv() === 5) spawnFx('nexus/fx/sundown', c, { scale: 4.2 });
        for (let i = 0; i < (calm ? 2 : 6); i++) spawnFx('surge/fx/scrap', new THREE.Vector3(c.x + (i - 2.5) * 1.3, c.y + ((i * 7) % 3) - 0.6, c.z + 0.6), { scale: 2.2 });
        if (!calm) shake = 1;
        break;
      }
      case 'pass': { // 擦身而過：在彈道那一側拉一道風切
        const s = lastState.ref?.shots?.find((x) => x.id === ev.shot);
        if (s) spawnFx('fx/evade', new THREE.Vector3(s.to[0], CENTER_Y - 0.2, 0.6), { mirror: ev.dir > 0 });
        break;
      }
      case 'graze': case 'hurt':
        if (ev.side && players[ev.side]) {
          playOnce(players[ev.side], 'Hit');
          spawnFx('fx/impact', new THREE.Vector3(players[ev.side].x || 0, CENTER_Y, 0.3), { scale: ev.k === 'hurt' ? 2.4 : 1.4 });
          if (ev.k === 'hurt' && !calm) shake = 1;
        }
        break;
      case 'start': reset(); break;
    }
  }
  function reset() {
    for (const m of enemies.values()) scene.remove(m.obj); enemies.clear();
    for (const m of shots.values()) scene.remove(m.obj); shots.clear();
    for (const m of locks.values()) scene.remove(m.obj, m.line); locks.clear();
    for (const m of fx) scene.remove(m.obj); fx.length = 0;
    for (const m of tokens.values()) scene.remove(m.obj); tokens.clear();
    for (const m of props.values()) scene.remove(m.obj); props.clear();
    for (const m of [...rockets, ...decoys, ...lanes.values()]) scene.remove(m.obj); rockets.length = 0; decoys.length = 0; lanes.clear();
    if (boss) { scene.remove(boss.obj); boss = null; }
    if (skiff) { scene.remove(skiff.obj, skiff.ward.obj); skiff = null; }
    for (const m of bands.values()) scene.remove(m.obj); bands.clear();
    for (const m of hazards.values()) scene.remove(m.obj, m.cue.obj); hazards.clear();
    slow.clear(); lastVolleyAt = null;
    tracers.length = 0; shake = 0;
    for (const s of SIDES) if (players[s]) { players[s].x = null; players[s].v = 0; players[s].lean = 0; }
  }

  // ---------- 拾取標記、環境物件、首領（全部由快照的狀態與起始時間決定姿勢：重連直接還原，不重播） ----------
  const tokens = new Map(), props = new Map(), rockets = [], decoys = [], lanes = new Map();
  let boss = null, lastVolleyAt = null, skiff = null;
  const bands = new Map(), hazards = new Map();
  // 把一段動畫釘在指定時間（暫停著由我們設定 time）
  function pose(m, name, t, w = 1) {
    const a = m.actions[name]; if (!a) return;
    if (!a.isRunning() && !a.paused) { a.play(); }
    a.paused = true; a.setEffectiveWeight(w); a.time = clamp(t, 0, a.getClip().duration - 0.001);
  }
  function updateTokens(U, dt) {
    const seen = new Set();
    for (const t of U?.tokens || []) {
      const key = `${t.id}`;
      seen.add(key);
      let m = tokens.get(key);
      if (!m) { m = { ...make(`${WEAPONS[t.weapon].model || `surge/weapon/${t.weapon}`}-token`), tid: t.id, solo: !!t.side }; m.actions.Float?.play(); tokens.set(key, m); scene.add(m.obj); }
      m.obj.position.set(...t.pos);
      const pop = clamp((lastState.lt - t.from) / 0.2, 0, 1), fade = clamp((t.until - lastState.lt) / 0.3, 0, 1);
      m.obj.scale.setScalar(0.95 * pop * (0.4 + 0.6 * fade));
      m.mixer.update(dt);
    }
    for (const [key, m] of tokens) if (!seen.has(key)) { scene.remove(m.obj); tokens.delete(key); }
  }
  function updateProps(U, lt) {
    const seen = new Set();
    for (const p of U?.props || []) {
      const P = PROPS[p.kind];
      let a = propAt(p, lt);
      if (p.kind === 'truck' && p.state === 'hit') { const h = propAt(p, p.hitAt); a = { pos: [h.pos[0], 0, h.pos[2] + (lt - p.hitAt) * SPEED * 0.6], yaw: h.yaw, vis: h.pos[2] + (lt - p.hitAt) * SPEED * 0.6 < 9 }; } // 失控：停在原地被街景帶走
      if (!a.vis) continue;
      seen.add(p.id);
      let m = props.get(p.id);
      if (P.hide && p.state === 'hit' && lt - p.hitAt > P.anim[1]) { seen.delete(p.id); continue; } // 播完 Release 就收掉
      if (!m) { m = make(P.model || `surge/prop/${p.kind}`); m.obj.scale.setScalar(P.scale); props.set(p.id, m); scene.add(m.obj); }
      m.obj.position.set(...a.pos); m.obj.rotation.y = a.yaw;
      if (P.panel) {                                                             // 路牌 / 回聲牌：亮牌（Cue）、翻面（Confirm）、射錯（Error）都由快照裡的起始時間決定
        const E = U.echo, idx = p.panel - 1;
        let cue = p.cueAt != null && lt - p.cueAt < ECHO.cue ? lt - p.cueAt : -1;
        if (cue < 0 && E && ECHO.kinds.includes(p.kind) && lt < E.t0 + ECHO.open) E.seq.forEach((v, k) => { const u = lt - (E.t0 + k * ECHO.cue); if (v === idx && u >= 0 && u < ECHO.cue) cue = u; });   // 回聲播放：每 0.5 秒亮一面
        if (cue < 0 && !ECHO.kinds.includes(p.kind) && p.live !== false && p.conf == null) cue = lt % ECHO.cue;                  // 等人選的路牌：一直閃
        const err = p.errAt != null && lt - p.errAt < 0.24;
        pose(m, 'Cue', Math.max(0, cue), cue >= 0 && p.conf == null && !err ? 1 : 0);
        pose(m, 'Confirm', p.conf != null ? lt - p.conf : 0, p.conf != null ? 1 : 0);
        pose(m, 'Error', err ? lt - p.errAt : 0, err ? 1 : 0);
        m.obj.scale.setScalar(P.scale * (p.s || 1) * (cue >= 0 && !calm ? 1 + 0.14 * Math.sin(Math.PI * cue / ECHO.cue) : 1));   // 亮牌時同時膨脹，不只靠顏色
        m.mixer.update(0); continue;
      }
      if (P.model) {                                                             // 第二、三關：待機循環 → 命中播 Release
        const idle = p.state !== 'hit';
        if (P.idle) pose(m, P.idle, lt % (m.actions[P.idle]?.getClip().duration || 1), idle ? 1 : 0);
        if (p.kind === 'valve') pose(m, 'Turn', p.hits ? Math.min(0.63, lt % 0.64) : 0, idle ? 1 : 0); // 手動閥：轉到一半
        pose(m, 'Release', idle ? 0 : lt - p.hitAt, idle ? 0 : 1);
        const k = p.live === false ? 0.82 : 1; m.obj.scale.setScalar(P.scale * k);
        m.mixer.update(0); continue;
      }
      if (p.kind === 'sign' && p.side > 0) m.obj.scale.x = -P.scale;             // 右側的招牌鏡射，往路中央倒
      pose(m, P.anim[0], p.state === 'hit' ? lt - p.hitAt : 0);                  // 單次、停在尾幀：保留破壞後的姿勢
      m.mixer.update(0);
    }
    for (const [id, m] of props) if (!seen.has(id)) { scene.remove(m.obj); props.delete(id); }
  }
  // 送電艇：位置、剩電的三盞燈、艇盾，全部讀快照
  function updateSkiff(U, lt, dt) {
    const K = U?.skiff;
    if (!K) { if (skiff) { scene.remove(skiff.obj, skiff.ward.obj); skiff = null; } return; }
    if (!skiff) {
      skiff = make('skyway/prop/skiff'); skiff.cells = [1, 2, 3].map((i) => skiff.obj.getObjectByName(`Cell${i}`)); skiff.actions.Cruise?.play();
      skiff.ward = make('skyway/fx/ward'); skiff.ward.actions.Pulse?.play(); skiff.x = K.x;
      scene.add(skiff.obj, skiff.ward.obj);
    }
    skiff.x += (K.x - skiff.x) * Math.min(1, dt * 10);
    const drag = K.cells === 0 ? 0.25 : 0;                                      // 零電：熄燈、改由列車拖行（沉一點）
    skiff.obj.position.set(skiff.x, SKIFF.y - drag + (calm ? 0 : Math.sin(lt * 2.2) * 0.04), SKIFF.z);
    skiff.obj.rotation.z = (K.x - skiff.x) * -0.25;
    skiff.cells.forEach((c, i) => { if (c) c.visible = i < K.cells; });
    skiff.ward.obj.visible = !!K.ward; skiff.ward.obj.position.set(skiff.x, SKIFF.y + 0.25, SKIFF.z + 1.3); skiff.ward.obj.scale.setScalar(1.25);
    skiff.mixer.update(dt); skiff.ward.mixer.update(dt);
  }
  // 跳蹲障礙：固定在軌道里程 6×T，跟著軌道朝向；提前 3 秒可見、2 秒亮出箭頭，穿過後 0.08 秒收掉（判定在伺服器，跟這裡無關）
  function updateHazards(U, lt, dist, dt) {
    const seen = new Set(), path = pathOf(LV.id);
    for (const h of U?.hazards || []) {
      const left = h.at - lt;
      if (left > HAZARD.see || left < -HAZARD.hide) continue;
      seen.add(h.id);
      let m = hazards.get(h.id);
      if (!m) {
        m = make(hazardAsset(h), { ownMaterials: true }); m.actions.Warn?.play();
        m.obj.traverse((o) => { if (o.isMesh) { o.material.opacity = 0.72; o.material.depthWrite = false; } });   // 半透明：不擋後面的補給與物件
        m.cue = make(h.act === 'jump' ? 'bends/fx/up' : 'bends/fx/down'); m.cue.actions.Cue?.play();
        hazards.set(h.id, m); scene.add(m.obj, m.cue.obj);
      }
      const q = onTrack(path, dist, h.at * SPEED - dist);
      m.obj.position.set(q.x, 0, q.z); m.obj.rotation.y = q.yaw;
      m.cue.obj.visible = left <= HAZARD.label && left > 0.25;                   // 箭頭在路面上方 2.86 m，接近時隱藏
      m.cue.obj.position.set(q.x, 2.86, q.z); m.cue.obj.rotation.y = q.yaw; m.cue.obj.scale.setScalar(left < HAZARD.flash ? 1.9 : 1.5);
      m.mixer.update(dt * (left < HAZARD.flash ? 2 : 1)); m.cue.mixer.update(dt);
    }
    for (const [id, m] of hazards) if (!seen.has(id)) { scene.remove(m.obj, m.cue.obj); hazards.delete(id); }
  }
  // 地面警示帶：沖壓 / 蒸汽帶（第三關）、俯衝與鉗口標記（首領）
  function updateBands(state, B, lt, dt) {
    const want = new Map();
    for (const s of state.shots || []) if (!s.done && (s.kind === 'band' || s.kind === 'dive') && lt < s.ab * BEAT) want.set(`s${s.id}`, { x: s.to[0], half: s.kind === 'band' ? 0.36 : 0.37, fx: s.band && s.band !== 'beam' ? 'foundry/fx/piston' : 'surge/fx/lane', hot: s.ab * BEAT - lt < 0.4 });
    for (const [i, m] of (B?.marks || []).entries()) if (!m.crush || lt < m.until) want.set(`m${i}${m.at}`, { x: m.x, half: m.half, fx: 'surge/fx/lane', hot: m.until - lt < 0.4 });
    for (const [key, w] of want) {
      let m = bands.get(key);
      if (!m) { m = make(assets[w.fx] ? w.fx : 'surge/fx/lane'); m.actions.Warn?.play(); bands.set(key, m); scene.add(m.obj); }
      m.obj.position.set(w.x, 0.05, -4.2); m.obj.scale.set(w.half * 2 / (w.fx.includes('piston') ? 0.9 : 1), 1, 9.6);
      m.mixer.update(dt * (w.hot ? 2.5 : 1));
    }
    for (const [key, m] of bands) if (!want.has(key)) { scene.remove(m.obj); bands.delete(key); }
  }
  // 第二、三關的首領：模型、位置、每段動畫的起點與要藏的零件都在快照裡，這裡只照著擺
  function updateBossGeneric(B, lt) {
    if (boss && boss.model !== B.model) { scene.remove(boss.obj); boss = null; }
    if (!boss) { boss = make(B.model); boss.model = B.model; scene.add(boss.obj); }
    boss.obj.position.set(...B.pos); if (B.scale) boss.obj.scale.setScalar(B.scale);
    const on = new Map(B.anims.map((a) => [a.n, a]));
    for (const n of Object.keys(boss.actions)) {
      const a = on.get(n);
      if (!a) { pose(boss, n, 0, 0); continue; }
      pose(boss, n, a.loop ? lt % boss.actions[n].getClip().duration : lt - a.at, 1);
    }
    boss.obj.traverse((o) => { if (o.name && (o.name.startsWith('Turbine') || o.name.startsWith('Lock'))) o.visible = !B.hide.includes(o.name); });
    boss.mixer.update(0);
  }
  function updateBoss(U, lt, dt) {
    const B = U?.boss;
    if (!B) { if (boss) { scene.remove(boss.obj); boss = null; } return; }
    if (B.model) return updateBossGeneric(B, lt);
    if (!boss) { boss = make('surge/boss/devourer'); boss.bat = { L: boss.obj.getObjectByName('BatteryL'), R: boss.obj.getObjectByName('BatteryR') }; scene.add(boss.obj); }
    boss.obj.position.set(0, 0, B.z);
    const dead = B.phase >= 4;
    pose(boss, 'Cruise', lt % 2, dead ? 0 : 1);
    for (const sd of ['L', 'R']) {
      const c = B.cannon[sd];
      const shooting = !c.dead && c.shootAt != null && lt - c.shootAt < 1.5;
      pose(boss, `Shoot${sd}`, shooting ? lt - c.shootAt : 0, shooting ? 1 : 0);
      pose(boss, `Break${sd}`, c.dead ? lt - c.deadAt : 0, c.dead ? 1 : 0);
      if (boss.bat[sd]) boss.bat[sd].visible = !(c.dead && lt - c.deadAt > 0.82);   // 拆掉之後維持已拆狀態
      const sl = B.slam && B.slam.side === sd && lt - B.slam.at < 1.75 ? B.slam : null;
      pose(boss, `Slam${sd}`, sl ? lt - sl.at : 0, sl && !dead ? 1 : 0);
    }
    pose(boss, 'Expose', B.phase >= 3 ? (B.phase === 3 ? lt - B.t0 : 1) : 0, B.phase >= 3 ? 1 : 0); // 開門後保持打開
    if (B.volley) lastVolleyAt = B.volley.at;
    const bt = lastVolleyAt == null ? 9 : lt - lastVolleyAt;
    pose(boss, 'Barrage', bt < 1.5 ? bt : 0, bt < 1.5 && !dead ? 1 : 0);
    pose(boss, 'Wreck', dead ? lt - B.t0 : 0, dead ? 1 : 0);
    boss.mixer.update(0);
    // 揮拳的紅色警示走廊：鎖在舊位置，到地波抵達為止
    const want = new Map();
    if (B.phase === 2 && B.slam && lt < B.slam.at + BOSS.slamLand + BOSS.waveFly) want.set(B.slam.id, B.slam);
    for (const [id, sl] of want) {
      let m = lanes.get(id);
      if (!m) { m = make('surge/fx/lane'); m.actions.Warn?.play(); lanes.set(id, m); scene.add(m.obj); }
      m.obj.position.set(sl.x, 0.05, -4.2); m.obj.scale.set(BOSS_BAND * 2, 1, 9.6);
      m.mixer.update(dt);
    }
    for (const [id, m] of lanes) if (!want.has(id)) { scene.remove(m.obj); lanes.delete(id); }
  }
  const bossLv = () => (LV.express ? LV.express.boss : LV.id);
  // ---------- 夜班快線：改裝門 ----------
  // 門在前方 8 m（Arrive 之後循環 Pulse）；單人把兩張卡掛在門上的 Left / Right 節點，直接射徽章。雙人各自在手機選，門上只亮確認色
  let gantry = null;
  function updateDraft(U, state, dt) {
    const d = U?.draft;
    if (!d) { if (gantry) { scene.remove(gantry.obj); gantry = null; } return; }
    if (!gantry || gantry.id !== d.id) {
      if (gantry) scene.remove(gantry.obj);
      gantry = make('express/ui/gantry'); gantry.id = d.id; gantry.t = 0; gantry.cards = []; gantry.picked = null;
      gantry.obj.position.set(...EXPRESS.gantry); scene.add(gantry.obj);
      once(gantry.actions.Arrive)?.play(); gantry.actions.Pulse?.play();
      const side = SIDES.find((s) => d.opts[s]);
      if (!d.duo && side) d.opts[side].forEach((id, i) => {
        const c = make(`express/card/${id}`), node = gantry.obj.getObjectByName(i ? 'Right' : 'Left');
        c.i = i; c.actions.Float?.play();
        if (node) node.add(c.obj); else { c.obj.position.set((i ? 1 : -1) * EXPRESS.badge[0], EXPRESS.badge[1], 0); gantry.obj.add(c.obj); }
        gantry.cards.push(c);
      });
      gantry.side = side;
    }
    const pk = gantry.side ? d.pick[gantry.side] : null;
    if (pk != null && gantry.picked == null) {                                   // 選定：選中的 Select，另一張 Dismiss
      gantry.picked = pk;
      for (const c of gantry.cards) { c.actions.Float?.stop(); once(c.actions[c.i === pk ? 'Select' : 'Dismiss'])?.play(); }
    }
    const step = calm ? 0 : dt; gantry.t += dt;
    if (calm && gantry.t < 0.1) gantry.mixer.setTime(0.62);                      // 低動態：直接到位，不播進場
    gantry.mixer.update(step);
    for (const c of gantry.cards) c.mixer.update(calm && gantry.picked == null ? 0 : dt);
  }
  function updateFlyers(dt) {
    for (const list of [rockets, decoys]) for (let i = list.length - 1; i >= 0; i--) {
      const r = list[i]; r.t += dt;
      const u = r.t / r.fly;
      if (u >= (list === decoys ? 1.5 : 1)) { scene.remove(r.obj); list.splice(i, 1); continue; }
      r.obj.position.lerpVectors(r.from, r.to, u);
      if (list === rockets) { r.obj.position.y += Math.sin(Math.PI * u) * 0.8; r.obj.lookAt(r.from.clone().multiplyScalar(2).sub(r.to)); } // rocket 前端是 −Z
      r.mixer.update(dt);
    }
  }

  // ---------- 一格畫面 ----------
  // wx = { A, B }：顯示端插值後的槍手世界 X；aims = 準星畫面座標
  let built = false, curSky = 'market', bank = 0;
  const sky = SKY.market.clone(), DAWN = new THREE.Color(0xf4b98c);
  function frame(state, lt, dt, { wx, aims }) {
    if (state.level && state.level !== LV.id) setLevel(state.level);
    if (state.phase === 'over' && state.result === 'clear' && state.level < LEVEL_COUNT) preload(state.level + 1);
    if (pending > 0) return false;
    if (!built) { buildStatics(); built = true; }
    lastState.ref = state; lastState.lt = lt;
    const U = state.surge, deadAt = U?.deadAt;
    // 擊破首領後：列車 4 秒內減速停靠（多走一段 12 m），前方接上車站；沒擊破就不會進站
    let run = lt, arriveSeg = Infinity;
    if (deadAt != null) { const u = clamp(lt - deadAt, 0, ARRIVE_SEC); run = deadAt + u - u * u / (2 * ARRIVE_SEC); arriveSeg = Math.floor(deadAt * SPEED / SEG_LEN) + 1; }
    const beat = lt / BEAT, dist = run * SPEED;                    // 低動態也逐幀更新位置與朝向（只取消側傾與震動）
    updateSegments(dist, arriveSeg);
    const VW = LV.view ? LV.view(lt) : LV, one = VW.id === 1;                 // 夜班快線：天色、霧、遠景跟著現在這一區（首領前一秒換成首領場地）
    if (backdrop && backdrop.of !== VW) { scene.remove(backdrop.obj); backdrop = null; }
    curSky = deadAt != null && lt - deadAt > 1.5 ? 'arrival' : one ? VW.sceneAt(lt) : 'level';
    if (one) { sky.lerp(SKY[curSky], Math.min(1, dt * 4)); scene.background.copy(sky); scene.fog.color.copy(sky); scene.fog.near = 45; scene.fog.far = 118; }
    else { sky.setHex(VW.sky); scene.background.copy(sky); scene.fog.color.setHex(VW.fog[0]); scene.fog.near = VW.fog[1]; scene.fog.far = VW.fog[2]; }
    if (LV.id === 5 && deadAt != null) { const k = clamp(lt - deadAt - 3, 0, 1); if (k > 0) { sky.lerp(DAWN, k); scene.background.copy(sky); scene.fog.color.copy(sky); } }   // 結局最後一秒：黑底漸亮成清晨
    if (!one && !backdrop && VW.backdrop) { backdrop = make(VW.backdrop[0], { ownMaterials: VW.id >= 4 }); backdrop.of = VW; if (VW.id >= 4) backdrop.obj.traverse((o) => { if (o.isMesh) { o.material.fog = false; o.material.transparent = false; } });   // 遠景不吃霧，才看得到地平線
      backdrop.obj.position.set(...VW.backdrop[1]); for (const a of Object.values(backdrop.actions)) a.play(); scene.add(backdrop.obj); }
    if (backdrop) { backdrop.mixer.update(calm || deadAt != null ? 0 : dt); const bf = VW.backdropFrom; backdrop.obj.visible = bf == null || (lt >= bf && deadAt == null); if (bf != null) backdrop.obj.position.z = VW.backdrop[1][2] - Math.max(0, bf + 4 - lt) * SPEED; }
    // 隧道：熄掉環境主光，只留輪廓；66 秒場內短暫亮起
    const dim = curSky === 'tunnel' ? (lt >= 66 && lt < 66.7 ? 1.1 : 0.22) : curSky === 'arrival' ? 1.25 : 1;
    LT.mood({ fog: scene.fog.color.getHex(), dim, wet: curSky === 'tunnel' ? 0.2 : WET[VW.id] ?? 0.5 }, dt);
    // 遠景保留世界方位：放在玩家前方世界 −Z 的固定距離，相對鏡頭反轉累計朝向（轉彎時地標會換到視野另一邊）
    const hd = poseAt(pathOf(LV.id), dist).h, far = (obj, d, y = 0) => { obj.position.set(-d * Math.sin(hd), y, -d * Math.cos(hd)); obj.rotation.y = hd; };
    far(skyline, 78);
    if (backdrop && VW.backdropFrom == null) far(backdrop.obj, VW.id >= 4 ? -VW.backdrop[1][2] : 58, VW.backdrop[1][1]);
    const kNow = pathOf(LV.id).segs[Math.max(0, Math.min(pathOf(LV.id).count - 1, Math.floor(dist / SEG)))].k;
    bank += ((calm ? 0 : -kNow * 1.6) - bank) * Math.min(1, dt * 3);            // 過彎時鏡頭微微側傾；低動態取消
    skyline.visible = one && curSky !== 'tunnel';
    rain.visible = one && (curSky === 'market' || curSky === 'crossing' || curSky === 'bridge');
    rain.position.set(0, calm ? 0 : -((lt * 9) % 1.5), 1.5 + (calm ? 0 : (lt * 4) % 1));
    // 吊車：跟著街景靠近到 z=−17 就留在首領兩側；擊破後再被街景帶走
    const cz = Math.min(-17, -17 - (LV.routeSec - 2 - lt) * SPEED) + (deadAt != null ? (run - deadAt) * SPEED : 0);
    cranes.visible = bossLv() === 1 && cz > -120 && cz < 20; cranes.position.set(0, 0, cz);
    updateHazards(U, lt, dist, dt);
    updateDraft(U, state, dt);
    updateProps(U, lt); updateTokens(U, dt); updateBoss(U, lt, dt); updateFlyers(dt); updateSkiff(U, lt, dt); updateBands(state, U?.boss, lt, dt);

    updateEnemies(state, beat, dt);
    updateShots(state, beat, dt);
    updateLocks(state, wx, dt);
    for (const s of SIDES) {
      const sp = state.players[s];
      if (!sp.connected) { if (players[s]) players[s].box.visible = false; continue; }
      // 這位槍手在畫面上的範圍：擋到任何準星或敵人弱點就變淡
      const top = worldToScreen([wx[s], PLAYER_Y + 2.15, 0]), bot = worldToScreen([wx[s], PLAYER_Y, 0]), half = 0.62 * bot.ppm;
      const inside = (x, y) => Math.abs(x - bot.x) < half && y > top.y - 30 && y < bot.y;
      let fade = SIDES.some((o) => state.players[o].connected && inside(aims[o].x, aims[o].y));
      for (const m of enemies.values()) { if (fade || m.dying > 0) break; const w = worldToScreen(weakWorld(m.type, m.pos)); fade = inside(w.x, w.y); }
      updatePlayer(s, sp, wx[s], dt, fade);
    }
    flushTracers();
    for (let i = fx.length - 1; i >= 0; i--) { const m = fx[i]; m.life -= dt; m.mixer.update(dt); if (m.life <= 0) { scene.remove(m.obj); fx.splice(i, 1); } }
    camera.position.set(...CAM.pos); camera.rotation.z = bank;
    if (shake > 0) { shake = Math.max(0, shake - dt * 3.5); camera.position.x += (Math.random() - 0.5) * 0.14 * shake; camera.position.y += (Math.random() - 0.5) * 0.14 * shake; }
    LT.render(dt);
    return true;
  }

  return {
    ok: true, frame, onEvent, missing, reset, setOutfit,
    // 算出這一槍在目前畫面上會打到哪（開發用：H 顯示命中範圍時核對）
    probe(x, y) { const ray = screenRay(x, y); for (const m of enemies.values()) { const h = hitEnemy(ray, m.type, m.pos); if (h) return h.part; } return null; },
    resize(pr) { renderer.setSize(Math.round(W * pr), Math.round(H * pr), false); LT.resize(Math.round(W * pr), Math.round(H * pr)); },
    get quality() { return LT.quality; },
    get loading() { return pending > 0; },
    get calm() { return calm; }, set calm(v) { calm = !!v; },
  };
}
