// 《末班車》3D 畫面的光影：寫實取向的算圖（模型本身不換，換的是光、材質反應與後製）。
//   - 主光投影（柔邊陰影）＋ 天空 / 地面補光 ＋ 霓虹色輪廓光；色調跟著每一關的霧色走
//   - 環境反射（夜間街景的環境貼圖）；路面與建物依表面朝向算濕度：朝上的面有水窪、會反光
//   - 發光材質（招牌、燈籠、弱點燈）加亮，配合泛光；電影色調映射、暗角
//   - 槍口火光、爆炸會短暫照亮周圍
// 畫質三檔：2 = 全開、1 = 關泛光、0 = 再關陰影。沒指定（?gfx=）時依實際幀率自動往下調，不會往上跳。
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// 不投影也不接影：特效、雨、遠景、懸浮的卡片與介面
const NO_SHADOW = /(^|\/)fx\/|^scene\/(rain|skyline)$|\/stage\/(dusk|furnace|horizon|eclipse|cranes|cables|windfarm)$|^express\/(card|ui)\/|^album\/(fx|ui)\//;
// 場景（街道、月台、橋面）才算濕度；角色與敵人不套，免得機體看起來泡過水
const IS_STAGE = /^scene\/|\/stage\/|^bends\/stage\//;
const KEY = new THREE.Color(0xdfe6ff), RIM = new THREE.Color(0xff9fe0);
const SUN = 3.6, HEMI = 0.5, AMB = 0.12, RIMK = 0.3, ENV = 0.55, GLOW = 0.7;   // 主光、天空補光、環境光、輪廓光、環境反射、發光材質倍率

const VIGNETTE = {
  uniforms: { tDiffuse: { value: null }, uVig: { value: 0.32 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform sampler2D tDiffuse; uniform float uVig; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); float v = smoothstep(0.86, 0.3, length(vUv - 0.5)); c.rgb *= mix(1.0 - uVig, 1.0, v); gl_FragColor = c; }',
};

// 夜間街景的環境：深藍天、兩側霓虹、頭頂一點暖光。只拿來算反射與環境光，不會直接看到
function buildEnv(renderer) {
  const s = new THREE.Scene(); s.background = new THREE.Color(0x05070f);
  const slab = (w, h, d, x, y, z, hex, k) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k) })); m.position.set(x, y, z); s.add(m); };
  slab(60, 1, 60, 0, 22, 0, 0x2a4a90, 1.7);            // 天空
  slab(1, 9, 30, -16, 5, -6, 0xff48c8, 1.2);              // 左邊的霓虹
  slab(1, 9, 30, 16, 5, -6, 0x3fe0ff, 1.2);               // 右邊的霓虹
  slab(6, 1, 4, 0, 14, -16, 0xffd9a0, 1.6);              // 前上方的暖燈
  slab(60, 1, 60, 0, -3, 0, 0x0a0c16, 1);               // 地面
  const pm = new THREE.PMREMGenerator(renderer), tex = pm.fromScene(s, 0.03).texture;
  pm.dispose(); s.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  return tex;
}

export function createLighting(renderer, scene, camera, { W, H, quality = null }) {
  renderer.toneMapping = THREE.NeutralToneMapping;                               // 亮部不洗白：霓虹保住原本的顏色
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.environment = buildEnv(renderer);
  scene.environmentIntensity = ENV;

  const hemi = new THREE.HemisphereLight(0x9fb4ff, 0x241a33, HEMI), amb = new THREE.AmbientLight(0x8090c0, AMB);
  const sun = new THREE.DirectionalLight(KEY.getHex(), SUN), rim = new THREE.DirectionalLight(RIM.getHex(), RIMK);
  sun.position.set(3.5, 18, 9);                                                 // 近乎從頭頂偏後方打下來：兩側高樓的影子不會蓋掉整條街 sun.target.position.set(0, 0, -14);
  rim.position.set(-9, 4, -24); rim.target.position.set(0, 1, -4);
  const sc = sun.shadow.camera; sc.left = -22; sc.right = 22; sc.top = 30; sc.bottom = -30; sc.near = 1; sc.far = 70;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.05; sun.shadow.radius = 3;
  scene.add(hemi, amb, sun, sun.target, rim, rim.target);
  // 火光：固定三盞點光輪流用（數量不變，就不會每開一槍重編著色器）
  const flashes = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xffffff, 0, 16, 2); scene.add(l); return l; });

  // ---------- 材質 ----------
  const uWet = { value: 1 };
  function wetPatch(m) {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uWet = uWet;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLp = position;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
uniform float uWet; varying vec3 vLp;
float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ // 表面細節：髒污讓大色塊不那麼平；朝上的面依濕度變亮滑，低窪處積水
  vec3 wN = inverseTransformDirection(normal, viewMatrix);
  float grime = n3(vLp * 2.3) * 0.6 + n3(vLp * 9.0) * 0.4;
  float up = smoothstep(0.55, 0.95, wN.y);
  float puddle = up * smoothstep(0.52, 0.72, n3(vLp * vec3(0.45, 0.45, 0.3) + 7.0)) * uWet;
  float wet = up * uWet * 0.75;
  diffuseColor.rgb *= mix(0.86, 1.06, grime) * mix(1.0, 0.82, max(wet * 0.6, puddle));
  roughnessFactor = clamp(mix(roughnessFactor + (grime - 0.5) * 0.3, 0.3, wet), 0.05, 1.0);
  roughnessFactor = mix(roughnessFactor, 0.06, puddle);
}`);
    };
    m.customProgramCacheKey = () => 'railwet1';
  }
  // 發光面（招牌、燈籠、標線、弱點燈）：自己的底色也當成光源的一部分，不吃場景的光也不反射——
  // 這樣整體壓暗之後它們還是原本設計的顏色，不會被環境光染色
  function glowPatch(m) {
    m.roughness = 1; m.metalness = 0; m.envMapIntensity = 0;
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance = totalEmissiveRadiance * ${GLOW.toFixed(2)} + diffuseColor.rgb * 0.8; diffuseColor.rgb *= 0.08;`);
    };
    m.customProgramCacheKey = () => 'railglow1';
  }
  // 模型載入後整理一次：陰影旗標、發光加亮、場景材質的濕度
  function prep(name, root) {
    const shade = !NO_SHADOW.test(name), stage = IS_STAGE.test(name) && shade;
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = shade; o.receiveShadow = shade;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m || m.userData.lit) continue;
        m.userData.lit = true;
        if (m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.01) { glowPatch(m); continue; }
        if (!m.isMeshStandardMaterial) continue;
        if (stage) wetPatch(m);
        else { m.roughness = Math.min(m.roughness, 0.5); m.metalness = Math.max(m.metalness, 0.35); }   // 機體、武器：帶一點金屬光澤
      }
    });
  }

  // ---------- 後製 ----------
  let composer = null, bloom = null, size = [W, H];
  function buildComposer() {
    const rt = new THREE.WebGLRenderTarget(size[0], size[1], { type: THREE.HalfFloatType, samples: 4 });
    composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(size[0] / 2, size[1] / 2), 0.32, 0.5, 0.95);
    composer.addPass(bloom);
    composer.addPass(new ShaderPass(VIGNETTE));
    composer.addPass(new OutputPass());
  }

  // ---------- 畫質 ----------
  let q = 2, auto = quality == null, acc = 0, frames = 0, cool = 0;
  function setQuality(n) {
    q = Math.max(0, Math.min(2, n | 0));
    const sh = q >= 1;
    if (renderer.shadowMap.enabled !== sh) { renderer.shadowMap.enabled = sh; sun.castShadow = sh; scene.traverse((o) => { if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.needsUpdate = true; }); }
    if (q >= 2 && !composer) { try { buildComposer(); } catch (e) { console.warn('[gun/rail] 後製開不起來，改直接算圖', e); composer = null; q = 1; } }
  }
  setQuality(quality == null ? 2 : quality);

  // ---------- 每幀 ----------
  const fogC = new THREE.Color(), tmp = new THREE.Color();
  let dimNow = 1;
  // fog：這一區的霧色（主光與輪廓光往它偏）；dim：整體亮度（隧道壓暗、進站調亮）；wet：路面濕度 0–1
  function mood({ fog, dim = 1, wet = 0.5 }, dt) {
    const k = Math.min(1, dt * 4);
    fogC.setHex(fog); dimNow += (dim - dimNow) * k;
    sun.color.lerp(tmp.copy(KEY).lerp(fogC, 0.3), k); rim.color.lerp(tmp.copy(RIM).lerp(fogC, 0.5), k);
    hemi.color.lerp(tmp.setHex(0x9fb4ff).lerp(fogC, 0.25), k);
    sun.intensity = SUN * dimNow; rim.intensity = RIMK * Math.min(1, dimNow + 0.3); hemi.intensity = HEMI * dimNow; amb.intensity = AMB * Math.max(0.5, dimNow);
    scene.environmentIntensity = ENV * Math.max(0.35, dimNow);
    uWet.value += (wet - uWet.value) * k;
  }
  function flash(pos, hex, power = 1) {
    const l = flashes.reduce((a, b) => (b.intensity < a.intensity ? b : a));
    l.position.copy(pos); l.color.setHex(hex); l.intensity = 26 * power;
  }
  function render(dt) {
    for (const l of flashes) if (l.intensity > 0) { l.intensity *= Math.exp(-dt * 13); if (l.intensity < 0.05) l.intensity = 0; }
    if (q >= 2 && composer) composer.render(dt); else renderer.render(scene, camera);
    // 自動降檔：連續 90 幀平均低於約 28 fps 就降一檔（分頁在背景時的超長幀不算）
    if (auto && q > 0 && dt < 0.25) {
      if (cool > 0) cool -= dt;
      else { acc += dt; if (++frames >= 90) { if (acc / frames > 0.036) { setQuality(q - 1); cool = 3; console.info(`[gun/rail] 幀率偏低，畫質降到 ${q}`); } acc = 0; frames = 0; } }
    }
  }
  function resize(w, h) { size = [w, h]; composer?.setSize(w, h); bloom?.resolution.set(w / 2, h / 2); }

  return { prep, mood, flash, render, resize, setQuality, get quality() { return q; }, hemi, sun };
}
