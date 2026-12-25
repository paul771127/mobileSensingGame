// 《手機神槍手》末班車 3D：Three.js 第三人稱畫面（街景、槍手、敵人、子彈、特效）。
// 相機固定在 (0, 3.30, 5.30)、俯角 0.21 弧度、垂直視角 58°，不跟著槍手橫移；HUD 與準星由 display.js 畫在上層的 2D 畫布。
// 模型在 /assets/gun/market3d/；缺檔就用方塊代替並把路徑記在 missing。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  BEAT, CAM, SPEED, SEG_LEN, PLAYER_Y, CENTER_Y, GATE_DIST, GATE_OPEN_AT, BARRICADE, RAIL_TYPES, DODGE_TOL,
  segmentKind, sceneAt, enemyAt, weakWorld, muzzleWorld, shotAt, screenRay, hitEnemy, worldToScreen,
} from '/gun/rail-shared.js';

const ROOT = '/assets/gun/market3d/';
const FILES = [
  'player/blue', 'player/orange', 'enemy/grunt', 'enemy/runner', 'enemy/tank', 'enemy/drone',
  'fx/burst', 'fx/evade', 'fx/flash', 'fx/impact', 'fx/lock', 'fx/plasma', 'fx/shell', 'fx/trail',
  'scene/market-1', 'scene/market-2', 'scene/market-3', 'scene/tunnel', 'scene/bridge', 'scene/station', 'scene/gate', 'scene/barricade', 'scene/rain', 'scene/skyline',
];
const FALLBACK = { 'enemy/grunt': [1.6, 2.1, 0.9, 0x3fbf9f], 'enemy/runner': [1.6, 1.7, 0.9, 0xf2c230], 'enemy/tank': [2.6, 2.5, 1.2, 0xd9534a], 'enemy/drone': [1.8, 0.6, 0.8, 0x9b6cf0], 'player/blue': [0.9, 2, 0.9, 0x3aa0ff], 'player/orange': [0.9, 2, 0.9, 0xff9f2e], 'fx/plasma': [0.4, 0.4, 0.9, 0xff5364], 'fx/shell': [0.5, 0.5, 1, 0xffb435] };
const SIDES = ['A', 'B'];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);

export function createRailView({ canvas, W = 1600, H = 900 }) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { console.warn('[gun/rail] 無法建立 WebGL，末班車改用 2D 版', e); return { ok: false, missing: [], loading: false }; }
  renderer.setSize(W, H, false);
  const scene = new THREE.Scene();
  const SKY = { market: new THREE.Color(0x0b1433), tunnel: new THREE.Color(0x04060c), bridge: new THREE.Color(0x0e1a40), arrival: new THREE.Color(0x2a2340) };
  scene.background = SKY.market.clone();
  scene.fog = new THREE.Fog(scene.background.getHex(), 45, 118);
  const camera = new THREE.PerspectiveCamera(CAM.fov, CAM.aspect, CAM.near, CAM.far);
  camera.position.set(...CAM.pos); camera.rotation.x = CAM.rx;
  const hemi = new THREE.HemisphereLight(0xbfd0ff, 0x30284a, 1.5), sun = new THREE.DirectionalLight(0xfff0d8, 1.7), amb = new THREE.AmbientLight(0x8090c0, 0.7);
  sun.position.set(3, 9, 6);
  scene.add(hemi, sun, amb);

  // ---------- 載入 ----------
  const assets = {}, missing = [];
  let pending = FILES.length;
  const loader = new GLTFLoader();
  for (const f of FILES) {
    loader.load(`${ROOT}${f}.glb`, (g) => { assets[f] = g; pending--; }, undefined, () => { missing.push(`${ROOT}${f}.glb`); pending--; console.warn(`[gun/rail] 缺模型，用方塊代替：${ROOT}${f}.glb`); });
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
  function updateSegments(dist) {
    const lo = Math.floor((dist - 22) / SEG_LEN), hi = lo + 12;
    for (const [i, s] of segActive) if (i < lo || i > hi) { scene.remove(s.obj); (segPool[s.kind] ||= []).push(s.obj); segActive.delete(i); }
    for (let i = lo; i <= hi; i++) {
      let s = segActive.get(i);
      if (!s) {
        const kind = segmentKind(i);
        let obj = segPool[kind]?.pop();
        if (!obj) {
          obj = assets[`scene/${kind}`] ? assets[`scene/${kind}`].scene.clone(true) : new THREE.Mesh(new THREE.PlaneGeometry(24, SEG_LEN).rotateX(-Math.PI / 2).translate(0, 0, -SEG_LEN / 2), new THREE.MeshStandardMaterial({ color: kind === 'tunnel' ? 0x10131f : 0x1b2a44 }));
        }
        s = { obj, kind }; segActive.set(i, s); scene.add(obj);
      }
      s.obj.position.z = -i * SEG_LEN + dist;
    }
  }
  let skyline = null, rain = null, gate = null, barricade = null;
  function buildStatics() {
    skyline = make('scene/skyline').obj; skyline.position.set(0, 0, -112); scene.add(skyline);
    rain = make('scene/rain').obj; scene.add(rain);
    rain.traverse((m) => { if (m.isMesh) { m.material = m.material.clone(); m.material.transparent = true; m.material.opacity = 0.35; m.material.depthWrite = false; } });
    gate = make('scene/gate'); scene.add(gate.obj);
    if (gate.actions.Open) { gate.actions.Open.play(); gate.actions.Open.paused = true; }
    barricade = make('scene/barricade').obj; scene.add(barricade);
  }

  // ---------- 槍手 ----------
  const players = {};
  function ensurePlayer(side) {
    if (players[side]) return players[side];
    const m = make(side === 'A' ? 'player/blue' : 'player/orange', { ownMaterials: true });
    const box = new THREE.Group(); box.add(m.obj); scene.add(box);       // 外層容器負責平移；動畫只管姿勢
    const p = { ...m, box, x: null, v: 0, lean: 0, opacity: 1, reloading: false, muzzle: m.obj.getObjectByName('Muzzle') };
    for (const n of ['Cruise', 'LeanLeft', 'LeanRight']) if (p.actions[n]) { p.actions[n].play(); p.actions[n].setEffectiveWeight(n === 'Cruise' ? 1 : 0); }
    for (const n of ['Fire', 'Reload', 'Hit']) once(p.actions[n]);
    return (players[side] = p);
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
    p.actions.LeanLeft?.setEffectiveWeight(l); p.actions.LeanRight?.setEffectiveWeight(r); p.actions.Cruise?.setEffectiveWeight(1 - l - r);
    // 換彈：抬槍階段停在一半，回正才播尾段
    const rl = p.actions.Reload;
    if (rl) {
      if (sp.reloading && !p.reloading) { rl.reset().setEffectiveWeight(1).play(); rl.paused = false; rl.timeScale = 1; }
      if (sp.reloading && rl.time >= 0.32) { rl.time = 0.32; rl.paused = true; }
      if (!sp.reloading && p.reloading) { rl.paused = false; rl.timeScale = 1; }
    }
    p.reloading = sp.reloading;
    p.box.position.set(wx, PLAYER_Y, 0);
    p.box.visible = true;
    // 擋到準星或敵人弱點時把自己變淡
    p.opacity += ((fadeOut ? 0.45 : 1) - p.opacity) * Math.min(1, dt * 10);
    p.obj.traverse((m) => { if (m.isMesh) { m.material.opacity = p.opacity; m.material.depthWrite = p.opacity > 0.9; } });
    p.mixer.update(calm ? dt * 0.5 : dt);
  }
  const muzzlePos = (side) => {
    const p = players[side];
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
        m = { ...make(`enemy/${e.type}`), type: e.type, dying: 0, w: { Idle: 0, Move: 1, Attack: 0 }, pos: [0, 0, 0] };
        for (const n of NAMES) if (m.actions[n]) { m.actions[n].play(); m.actions[n].setEffectiveWeight(n === 'Move' ? 1 : 0); }
        if (m.actions.Attack) m.actions.Attack.paused = true;
        once(m.actions.Hit); once(m.actions.Defeat);
        enemies.set(e.id, m); scene.add(m.obj);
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
  function updateShots(state, beat, dt) {
    const seen = new Set();
    for (const s of state.shots || []) {
      if (s.result === 'hit' || s.result === 'graze') continue;      // 打中人：到此為止
      const u = (beat - s.fb) / (s.ab - s.fb);
      if (u < 0 || u > 1.7) continue;
      seen.add(s.id);
      let m = shots.get(s.id);
      if (!m) {
        m = make(`fx/${s.kind}`); m.actions.Spin?.play();
        m.obj.position.copy(V(s.from)); m.obj.lookAt(V(s.to));
        shots.set(s.id, m); scene.add(m.obj);
      }
      m.obj.position.copy(V(shotAt(s, beat)));
      m.mixer.update(dt);
    }
    for (const [id, m] of shots) if (!seen.has(id)) { scene.remove(m.obj); shots.delete(id); }
  }
  function updateLocks(state, wx, dt) {
    const want = new Map();
    for (const e of state.enemies) if (e.target && !e.fired && !e.gone) want.set(`e${e.id}`, { x: e.lockX ?? wx[e.target], frozen: e.lockX != null, from: muzzleWorld(e.type, enemies.get(e.id)?.pos || e.hold), kind: RAIL_TYPES[e.type].shell ? 'shell' : 'plasma' });
    for (const s of state.shots || []) if (!s.done) want.set(`s${s.id}`, { x: s.to[0], frozen: true, from: null, kind: s.kind });
    for (const [key, w] of want) {
      let m = locks.get(key);
      if (!m) {
        m = make('fx/lock'); m.actions.Warn?.play();
        m.obj.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.depthTest = false; o.material.transparent = true; o.renderOrder = 5; } });
        m.line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xff3b4a, transparent: true, opacity: 0.55 }));
        m.line.frustumCulled = false;
        locks.set(key, m); scene.add(m.obj, m.line);
      }
      m.obj.position.set(w.x, CENTER_Y, 0.02);
      m.obj.scale.setScalar((DODGE_TOL[w.kind] + 0.25) / 0.55 * (w.frozen ? 1 : 1.25));   // 還在追人的時候大一點，定住之後縮到實際範圍
      m.line.visible = !!w.from;
      if (w.from) { const a = m.line.geometry.attributes.position; a.setXYZ(0, ...w.from); a.setXYZ(1, w.x, CENTER_Y, 0); a.needsUpdate = true; }
      m.mixer.update(dt);
    }
    for (const [key, m] of locks) if (!want.has(key)) { scene.remove(m.obj, m.line); locks.delete(key); }
  }

  // ---------- 特效 ----------
  const fx = [];
  function spawnFx(name, pos, { scale = 1, lookAt = null, stretch = 0, mirror = false } = {}) {
    if (fx.length > 40) { const old = fx.shift(); scene.remove(old.obj); }
    const m = make(name), clip = assets[name]?.animations[0];
    m.obj.position.copy(pos);
    if (lookAt) m.obj.lookAt(lookAt);
    m.obj.scale.set(mirror ? -scale : scale, scale, stretch || scale);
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
      case 'shot': tracers.push({ side: ev.side, x: ev.x, y: ev.y, to: null, impact: false }); if (players[ev.side]) playOnce(players[ev.side], 'Fire', 0.02); break;
      case 'hit': case 'kill': case 'intercept': {
        const t = [...tracers].reverse().find((x) => x.side === ev.side && !x.to);
        const hw = ev.hw || ev.w;
        if (t && hw) { t.to = V(hw); t.impact = ev.k === 'hit'; }
        if (ev.k === 'hit') { const m = enemies.get(ev.eid); if (m?.actions.Hit) m.actions.Hit.reset().setEffectiveWeight(1).play(); }
        if (ev.k === 'kill') {
          const m = enemies.get(ev.eid);
          if (m) { m.dying = 0.75; if (m.actions.Defeat) { for (const n of NAMES) m.actions[n]?.setEffectiveWeight(0); m.actions.Defeat.reset().setEffectiveWeight(1).play(); } }
          spawnFx('fx/burst', V(ev.w), { scale: ev.etype === 'tank' ? 3.2 : ev.etype === 'drone' ? 1.8 : 2.3 });
        }
        if (ev.k === 'intercept') { spawnFx('fx/burst', V(ev.w), { scale: 1.5 }); const s = shots.get(ev.shot); if (s) { scene.remove(s.obj); shots.delete(ev.shot); } }
        break;
      }
      case 'efire': { const m = enemies.get(ev.eid); if (m) spawnFx('fx/flash', V(muzzleWorld(m.type, m.pos)), { scale: ev.kind === 'shell' ? 2 : 1.3 }); break; }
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
    tracers.length = 0; shake = 0;
    for (const s of SIDES) if (players[s]) { players[s].x = null; players[s].v = 0; players[s].lean = 0; }
  }

  // ---------- 一格畫面 ----------
  // wx = { A, B }：顯示端插值後的槍手世界 X；aims = 準星畫面座標
  let built = false, curSky = 'market';
  const sky = SKY.market.clone();
  function frame(state, lt, dt, { wx, aims }) {
    if (pending > 0) return false;
    if (!built) { buildStatics(); built = true; }
    lastState.ref = state;
    const beat = lt / BEAT, dist = (calm ? Math.round(lt * 2) / 2 : lt) * SPEED;   // 減少動態：街景半秒才跳一格
    updateSegments(dist);
    curSky = sceneAt(lt);
    sky.lerp(SKY[curSky], Math.min(1, dt * 4));
    scene.background.copy(sky); scene.fog.color.copy(sky);
    const dim = curSky === 'tunnel' ? 0.55 : curSky === 'arrival' ? 1.25 : 1;
    hemi.intensity += (1.5 * dim - hemi.intensity) * Math.min(1, dt * 4); sun.intensity += (1.7 * dim - sun.intensity) * Math.min(1, dt * 4);
    skyline.visible = curSky !== 'tunnel';
    rain.visible = (curSky === 'market' || curSky === 'bridge') && lt < 57;
    rain.position.set(0, calm ? 0 : -((lt * 9) % 1.5), 1.5 + (calm ? 0 : (lt * 4) % 1));
    gate.obj.position.z = -GATE_DIST + lt * SPEED; gate.obj.visible = gate.obj.position.z > -110 && gate.obj.position.z < 14;
    if (gate.actions.Open) { gate.actions.Open.time = clamp(lt - GATE_OPEN_AT, 0, 0.79); gate.mixer.update(0); }
    barricade.position.set(BARRICADE.x, 0, -BARRICADE.dist + lt * SPEED); barricade.visible = barricade.position.z > -110 && barricade.position.z < 14;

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
    camera.position.set(...CAM.pos);
    if (shake > 0) { shake = Math.max(0, shake - dt * 3.5); camera.position.x += (Math.random() - 0.5) * 0.14 * shake; camera.position.y += (Math.random() - 0.5) * 0.14 * shake; }
    renderer.render(scene, camera);
    return true;
  }

  return {
    ok: true, frame, onEvent, missing, reset,
    // 算出這一槍在目前畫面上會打到哪（開發用：H 顯示命中範圍時核對）
    probe(x, y) { const ray = screenRay(x, y); for (const m of enemies.values()) { const h = hitEnemy(ray, m.type, m.pos); if (h) return h.part; } return null; },
    resize(pr) { renderer.setSize(Math.round(W * pr), Math.round(H * pr), false); },
    get loading() { return pending > 0; },
    get calm() { return calm; }, set calm(v) { calm = !!v; },
  };
}
