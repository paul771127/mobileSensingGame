// 《末班車》乘客簿的 3D 展示台：自己一個小畫布、自己的載入快取，和遊戲場景完全分開。
//   rider()  衣櫃試穿：角色 + 磁浮板外掛 + 槍，原地慢慢轉身（看得到背部識別燈）
//   ticket() 出票 / 抽卡：票機 Issue → 票夾 Deal（正背兩面貼圖）→ 特效 Reveal；flip() 翻面、file() 回正再收起
// 任何模型載入失敗都回報 false，由呼叫端改用平面圖直接顯示結果。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { WEAPONS } from '/gun/rail-shared.js';

const ROOT = '/assets/gun/market3d/';
const ALB = `${ROOT}album/`;
export const riderFile = (suit, side) => (suit ? `album/rider/${suit}-${side === 'A' ? 'blue' : 'orange'}` : `bends/player/${side === 'A' ? 'blue' : 'orange'}`);
export const weaponFile = (suit, gun) => (suit ? `album/weapon/${suit}-${gun}` : WEAPONS[gun].model || `surge/weapon/${gun}`);
export const boardFile = (suit) => (suit ? `album/board/${suit}` : null);

export function createShowcase(canvas) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); } catch { return null; }
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, canvas.width / canvas.height, 0.1, 60);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x30284a, 1.9), new THREE.AmbientLight(0x8090c0, 0.8));
  const sun = new THREE.DirectionalLight(0xfff0d8, 1.8); sun.position.set(2.5, 5, 6); scene.add(sun);
  const back = new THREE.DirectionalLight(0x9ab8ff, 1.1); back.position.set(-3, 3, -5); scene.add(back);

  const loader = new GLTFLoader(), cache = new Map(), tex = new Map();
  const load = (f) => { if (!cache.has(f)) cache.set(f, new Promise((res) => loader.load(`${ROOT}${f}.glb`, res, undefined, () => res(null)))); return cache.get(f); };
  const texture = (url) => {                                                    // SVG / 圖片當顏色貼圖：sRGB
    if (!tex.has(url)) tex.set(url, new Promise((res) => new THREE.TextureLoader().load(url, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; res(t); }, undefined, () => res(null))));
    return tex.get(url);
  };
  const inst = (g) => { const obj = g.scene.clone(true); const mixer = new THREE.AnimationMixer(obj), actions = {}; for (const c of g.animations || []) actions[c.name] = mixer.clipAction(c); return { obj, mixer, actions }; };
  const once = (a) => { if (a) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } return a; };

  let cur = null, seq = 0, calm = false, running = false, last = 0;
  // 換場：停掉上一段的 mixer、把東西從場景拿掉（幾何與材質留在快取的原件上，這裡只丟複本自己的材質）
  function clear() {
    if (!cur) return;
    for (const m of cur.mixers) m.stopAllAction();
    scene.remove(cur.root);
    for (const m of cur.own || []) m.dispose();
    cur = null;
  }
  function loop(t) {
    if (!running) return;
    const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t;
    if (cur) { cur.tick?.(dt); for (const m of cur.mixers) m.update(calm && cur.kind === 'rider' ? dt * 0.5 : dt); }
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }
  const start = () => { if (!running) { running = true; last = performance.now(); requestAnimationFrame(loop); } };

  // 衣櫃：o = { side, rider, board, weapon, gun }（三件各自的套裝 ID 或 null = 原裝；gun = 展示哪一把槍）
  async function rider(o) {
    const my = ++seq;
    const [gr, gb, gw] = await Promise.all([load(riderFile(o.rider, o.side)), o.board ? load(boardFile(o.board)) : null, load(weaponFile(o.weapon, o.gun || 'pulse'))]);
    if (my !== seq) return true;
    const base = gr || await load(riderFile(null, o.side));                      // 載不到：回原裝
    if (!base || my !== seq) return false;
    const keep = cur?.kind === 'rider' ? cur.root.rotation.y : -0.5;
    clear();
    const m = inst(base), root = new THREE.Group(), own = [];
    root.add(m.obj); root.rotation.y = keep; scene.add(root);
    const mixers = [m.mixer];
    m.actions.Cruise?.play();
    const gun = m.obj.getObjectByName('Gun');
    if (gun && gw) {                                                            // 只藏原槍的網格；Gun 自己的姿態、Muzzle 與新掛架都留著
      gun.traverse((x) => { if (x.isMesh) { x.material = x.material.clone(); x.material.visible = false; own.push(x.material); } });
      const mount = new THREE.Group(); mount.position.set(0, 0.04, -0.12); gun.add(mount);
      const w = inst(gw); mount.add(w.obj); mixers.push(w.mixer); once(w.actions.Equip)?.reset().play();
    }
    const bd = m.obj.getObjectByName('Board');
    if (bd && gb) { const b = inst(gb); bd.add(b.obj); mixers.push(b.mixer); b.actions.CruiseGlow?.play(); }   // 外掛直接掛在 Board 的局部原點
    camera.position.set(0, 1.25, 5.2); camera.lookAt(0, 0.95, 0);
    cur = { kind: 'rider', root, mixers, own, tick: (dt) => { root.rotation.y += dt * (calm ? 0.25 : 0.7); } };
    start();
    return !!gr && (!o.board || !!gb) && !!gw;
  }

  // 出票：o = { front, back, fx: 'stamp' | 'draw' | 'rank', printer }。回傳 false = 模型沒到，請直接顯示平面結果
  async function ticket(o) {
    const my = ++seq;
    const [gh, gf, gp, tf, tb] = await Promise.all([load('album/ui/holder'), o.fx ? load(`album/fx/${o.fx}`) : null, o.printer ? load('album/ui/printer') : null, texture(o.front), texture(o.back)]);
    if (my !== seq) return true;
    if (!gh || !tf || !tb) return false;
    clear();
    const root = new THREE.Group(); scene.add(root);
    const h = inst(gh), mixers = [h.mixer], own = [];
    for (const n of ['Deal', 'Read', 'Return', 'File']) once(h.actions[n]);
    const face = (node, t, flip) => { const mat = new THREE.MeshBasicMaterial({ map: t, transparent: true }); own.push(mat); const p = new THREE.Mesh(new THREE.PlaneGeometry(2, 3), mat); if (flip) p.rotation.y = Math.PI; p.position.z = flip ? -0.012 : 0.012; node?.add(p); };
    face(h.obj.getObjectByName('Front'), tf, false); face(h.obj.getObjectByName('Back'), tb, true);   // 背面繞 Y 轉 π
    root.add(h.obj);
    camera.position.set(0, 0, 9.2); camera.lookAt(0, 0, 0);
    const st = { kind: 'ticket', root, mixers, own, side: 'front', busy: false, h };
    const play = (name) => { h.mixer.stopAllAction(); const a = h.actions[name]; if (a) a.reset().play(); return a ? a.getClip().duration : 0; };   // 一次只播一段，停在末幀
    let wait = 0;
    if (gp && !calm) {                                                          // 票機先吐票（0.64 秒），票夾才出卡
      const p = inst(gp); p.obj.position.set(0, -2.6, -0.6); root.add(p.obj); mixers.push(p.mixer); once(p.actions.Issue)?.reset().play(); wait = 0.64;
      h.obj.visible = false;
    }
    st.t = 0; st.stage = 0;
    st.tick = (dt) => {
      st.t += dt;
      if (st.stage === 0 && st.t >= wait) { st.stage = 1; h.obj.visible = true; st.dealEnd = st.t + play('Deal'); }
      if (st.stage === 1 && st.t >= st.dealEnd - 0.25) {
        st.stage = 2;
        if (gf && !calm) { const f = inst(gf); f.obj.position.set(0, 0, 0.3); root.add(f.obj); mixers.push(f.mixer); once(f.actions.Reveal)?.reset().play(); }
      }
    };
    if (calm) { st.stage = 2; play('Deal'); h.mixer.update(5); }                 // 低動態：直接到位
    cur = st; start();
    return true;
  }
  // 翻面 / 回正（各 0.51 秒）
  function flip() {
    if (cur?.kind !== 'ticket' || cur.stage < 1) return null;
    const h = cur.h; h.mixer.stopAllAction();
    const a = h.actions[cur.side === 'front' ? 'Read' : 'Return']; if (a) { a.reset().play(); if (calm) h.mixer.update(5); }
    cur.side = cur.side === 'front' ? 'back' : 'front';
    return cur.side;
  }
  // 收起：先回正再收（避免上一段殘留）
  function file(done) {
    if (cur?.kind !== 'ticket') { done?.(); return; }
    const st = cur, h = st.h, wasBack = st.side === 'back';
    const go = () => { if (cur !== st) return done?.(); h.mixer.stopAllAction(); h.actions.File?.reset().play(); setTimeout(() => { if (cur === st) clear(); done?.(); }, calm ? 0 : 520); };
    if (wasBack) { flip(); setTimeout(go, calm ? 0 : 520); } else go();
  }
  return {
    rider, ticket, flip, file,
    stop() { seq++; clear(); running = false; renderer.clear(); },
    set calm(v) { calm = !!v; }, get calm() { return calm; },
    get kind() { return cur?.kind || null; },
  };
}
