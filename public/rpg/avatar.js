// 角色骨架 + 可替換零件（紙娃娃系統）
// 一個角色 = 一份 look（外觀設定）：體型、膚色、髮型、五官、上衣、下身、鞋、帽、配件、武器…每個部位各自可換。
// 顯示端用這個模組把 look 合成 4 欄 × 8 列的行走圖（8 方向）與頭像；
// 美術零件 PNG（parts/<部位>/<款式>.png，同樣 4 欄 × 8 列）存在時直接疊圖，否則用程式畫的佔位零件。
// 伺服器 dir.js 的 8 方向名稱與這裡的列順序一致：down downleft left upleft up upright right downright。

export const DIR_ROW = { down: 0, downleft: 1, left: 2, upleft: 3, up: 4, upright: 5, right: 6, downright: 7 };
export const DIR8 = Object.keys(DIR_ROW);
export const FRAMES = 4;   // 欄：0 站立、1 走路 A、2 站立、3 走路 B
export const FW = 96, FH = 128;   // 佔位零件每格尺寸（邏輯座標 48×64 再放大 2 倍）

// 每個部位可選的款式（第一個是預設）。顏色欄位另列。
export const SLOTS = {
  body: ['child', 'adult', 'elder', 'adult_tan'],   // adult_tan：骨架同 adult，零件 PNG 另畫深膚色
  hair: ['short', 'bob', 'long', 'ponytail', 'spiky', 'bun', 'braid', 'curly', 'bald'],
  eyes: ['round', 'sharp', 'happy', 'dot', 'big'],
  brows: ['normal', 'angry', 'worried', 'none'],
  mouth: ['smile', 'neutral', 'open', 'cat', 'frown'],
  beard: ['none', 'stubble', 'short', 'long', 'mustache'],
  top: ['tunic', 'robe', 'dress', 'armor', 'vest', 'apron', 'coat', 'kimono'],
  bottom: ['pants', 'shorts', 'skirt', 'none'],
  shoes: ['boots', 'shoes', 'sandals', 'barefoot'],
  hat: ['none', 'cap', 'hood', 'crown', 'helmet', 'ribbon', 'witch', 'headband', 'circlet'],
  accessory: ['none', 'scarf', 'cape', 'glasses', 'earrings', 'bag', 'belt', 'necklace'],
  weapon: ['none', 'sword', 'staff', 'spear', 'dagger', 'bow', 'axe', 'wand'],
};
// 表情：neutral 是走路的預設（閉嘴無表情）；其他表情用 face/<眼睛款式>_<表情>.png，沒有圖就退回中性臉
export const EXPRESSIONS = ['neutral', 'smile'];
export const COLORS = ['skin', 'hairColor', 'eyeColor', 'topColor', 'topAccent', 'bottomColor', 'shoesColor', 'hatColor', 'accColor', 'weaponColor'];
export const DEFAULT_LOOK = {
  body: 'child', skin: '#f7dcc2', hair: 'short', hairColor: '#4a3328', eyes: 'round', eyeColor: '#3a2a3a', brows: 'normal', mouth: 'smile', beard: 'none',
  top: 'tunic', topColor: '#6f8fd0', topAccent: '#f3e8d2', bottom: 'pants', bottomColor: '#3a3448', shoes: 'shoes', shoesColor: '#5a3a2a',
  hat: 'none', hatColor: '#c4453b', accessory: 'none', accColor: '#d9b24a', weapon: 'none', weaponColor: '#d8dde8',
};
export function normalizeLook(look) {
  const L = { ...DEFAULT_LOOK, ...(look || {}) };
  for (const [slot, opts] of Object.entries(SLOTS)) if (!opts.includes(L[slot])) L[slot] = opts[0];
  return L;
}
export function lookKey(look) { const L = normalizeLook(look); return Object.keys(DEFAULT_LOOK).map((k) => L[k]).join('|'); }

// ---------- 骨架：各體型的關節位置（邏輯座標 48×64，腳底在 y=62） ----------
const BODY = {
  child: { headR: 14, headY: 20, torsoY: 32, torsoH: 22, torsoW: 22, armY: 34, armH: 14, legY: 50, legH: 12, legGap: 6 },
  adult: { headR: 12, headY: 15, torsoY: 25, torsoH: 24, torsoW: 20, armY: 27, armH: 17, legY: 47, legH: 15, legGap: 5 },
  elder: { headR: 12, headY: 18, torsoY: 28, torsoH: 22, torsoW: 20, armY: 30, armH: 15, legY: 48, legH: 14, legGap: 5, hunch: 1.5 },
};
BODY.adult_tan = BODY.adult;   // 膚色變體共用骨架
const dirH = (dir) => dir.includes('left') ? -1 : dir.includes('right') ? 1 : 0;
const dirV = (dir) => dir.includes('down') ? 1 : dir.includes('up') ? -1 : 0;
// 一格的姿勢：腿擺幅、身體上下、手臂擺幅
export function pose(dir, frame) {
  const legSwing = frame === 1 ? 5 : frame === 3 ? -5 : 0;
  return { legSwing, bob: frame % 2 ? -1 : 0, armSwing: -legSwing * 0.6, hx: dirH(dir), vy: dirV(dir), diag: dirH(dir) !== 0 && dirV(dir) !== 0 };
}

// ---------- 小工具 ----------
export function shade(hex, k) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return hex;
  const n = parseInt(m[1], 16); const ch = (s) => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * (1 + k) + (k > 0 ? 255 * k * 0.4 : 0))));
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}
function rrect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
const INK = 'rgba(40,24,30,.85)';

// 計算一格的骨架點，零件畫法都從這裡拿座標
function rig(L, dir, frame) {
  const B = BODY[L.body] || BODY.child, P = pose(dir, frame);
  const { hx, vy, diag, bob, legSwing, armSwing } = P;
  const shift = diag ? hx * 1.5 : 0;
  const tw = B.torsoW - (diag ? 2 : 0), tx = 24 - tw / 2 + shift, ty = B.torsoY + bob;
  const head = { x: 24 + shift * 0.7, y: B.headY + bob + (B.hunch || 0), r: B.headR };
  const arms = {};
  for (const s of [-1, 1]) {
    const far = hx !== 0 && s === -hx;   // 面向側的手臂在前（近）、另一側在後（遠）
    const w = diag && far ? 5 : 7;       // 斜向時遠側手臂較細
    const ax = s < 0 ? tx + 1 - w : tx + tw - 1;
    arms[s] = { x: ax, y: B.armY + bob + (hx !== 0 ? s * armSwing : 0), w, h: B.armH, far, hidden: far && vy === 0 && !diag };   // 純側面時遠側手臂被身體擋住
  }
  const legs = {};
  for (const s of [-1, 1]) legs[s] = { x: 24 + s * B.legGap + (hx !== 0 ? s * legSwing * 0.6 : 0) + shift - 5, y: B.legY + (s > 0 ? legSwing : -legSwing) * 0.5, w: 10, h: B.legH };
  const sideNear = hx < 0 ? -1 : 1;   // 面向側（握武器的手）
  const hand = { x: arms[sideNear].x + arms[sideNear].w / 2, y: arms[sideNear].y + arms[sideNear].h };
  return { B, P, hx, vy, diag, bob, legSwing, shift, torso: { x: tx, y: ty, w: tw, h: B.torsoH }, head, arms, legs, hand, sideNear };
}

// ---------- 零件畫法（程式佔位）：每個部位一組函式，簽名 (g, R, L) ----------
const grad = (g, x0, y0, x1, y1, c) => { const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, shade(c, 0.08)); gr.addColorStop(1, shade(c, -0.12)); return gr; };
const fillStroke = (g) => { g.fill(); g.stroke(); };

const DRAW = {
  // 腿（膚色或褲色由 bottom 決定，這裡先畫膚色腿）
  legs(g, R, L) { for (const s of [-1, 1]) { const l = R.legs[s]; g.fillStyle = grad(g, 0, l.y, 0, l.y + l.h, L.skin); rrect(g, l.x, l.y, l.w, l.h, 3); fillStroke(g); } },
  bottom: {
    pants(g, R, L) { for (const s of [-1, 1]) { const l = R.legs[s]; g.fillStyle = grad(g, 0, l.y, 0, l.y + l.h, L.bottomColor); rrect(g, l.x, l.y, l.w, l.h - 2, 3); fillStroke(g); } },
    shorts(g, R, L) { for (const s of [-1, 1]) { const l = R.legs[s]; g.fillStyle = grad(g, 0, l.y, 0, l.y + 6, L.bottomColor); rrect(g, l.x - 0.5, l.y, l.w + 1, l.h * 0.5, 3); fillStroke(g); } },
    skirt(g, R, L) { const t = R.torso; const y = t.y + t.h - 4, w = t.w + 8; g.fillStyle = grad(g, 0, y, 0, y + 9, L.bottomColor); g.beginPath(); g.moveTo(t.x + 2, y); g.lineTo(t.x + t.w - 2, y); g.lineTo(t.x + t.w / 2 + w / 2, y + 9); g.lineTo(t.x + t.w / 2 - w / 2, y + 9); g.closePath(); fillStroke(g); },
    none() {},
  },
  shoes: {
    boots(g, R, L) { for (const s of [-1, 1]) { const l = R.legs[s]; g.fillStyle = grad(g, 0, l.y + l.h - 6, 0, l.y + l.h, L.shoesColor); rrect(g, l.x - 0.5, l.y + l.h - 6, l.w + 1, 6, 2.5); fillStroke(g); } },
    shoes(g, R, L) { for (const s of [-1, 1]) { const l = R.legs[s]; g.fillStyle = L.shoesColor; rrect(g, l.x - 0.5, l.y + l.h - 3.5, l.w + 1, 3.5, 2); fillStroke(g); } },
    sandals(g, R, L) { for (const s of [-1, 1]) { const l = R.legs[s]; g.fillStyle = L.shoesColor; g.fillRect(l.x, l.y + l.h - 2, l.w, 2); g.strokeRect(l.x, l.y + l.h - 2, l.w, 2); } },
    barefoot() {},
  },
  torsoBase(g, R, L, color) { const t = R.torso; g.fillStyle = grad(g, t.x, t.y, t.x + t.w, t.y + t.h, color); rrect(g, t.x, t.y, t.w, t.h, 6); fillStroke(g); },
  top: {
    tunic(g, R, L) { DRAW.torsoBase(g, R, L, L.topColor); const t = R.torso; g.fillStyle = L.topAccent; g.globalAlpha = 0.9; g.fillRect(t.x + t.w / 2 - 3 + (R.diag ? R.hx * 2 : 0), t.y + 4, 6, 14); g.globalAlpha = 1; },
    robe(g, R, L) { const t = R.torso; g.fillStyle = grad(g, t.x, t.y, t.x + t.w, t.y + t.h + 12, L.topColor); g.beginPath(); g.moveTo(t.x + 3, t.y); g.lineTo(t.x + t.w - 3, t.y); g.lineTo(t.x + t.w + 4, 61); g.lineTo(t.x - 4, 61); g.closePath(); fillStroke(g); g.fillStyle = L.topAccent; g.globalAlpha = 0.85; g.fillRect(t.x + t.w / 2 - 2 + (R.diag ? R.hx * 2 : 0), t.y + 2, 4, t.h + 8); g.globalAlpha = 1; },
    dress(g, R, L) { const t = R.torso; g.fillStyle = grad(g, t.x, t.y, t.x + t.w, t.y + t.h + 10, L.topColor); g.beginPath(); g.moveTo(t.x + 2, t.y); g.lineTo(t.x + t.w - 2, t.y); g.lineTo(t.x + t.w - 1, t.y + 10); g.lineTo(t.x + t.w + 5, 60); g.lineTo(t.x - 5, 60); g.lineTo(t.x + 1, t.y + 10); g.closePath(); fillStroke(g); g.fillStyle = L.topAccent; g.fillRect(t.x + 2, t.y + 11, t.w - 4, 2); },
    armor(g, R, L) { DRAW.torsoBase(g, R, L, L.topColor); const t = R.torso; g.fillStyle = grad(g, t.x, t.y, t.x + t.w, t.y + t.h, '#c9ced8'); rrect(g, t.x + 1, t.y + 1, t.w - 2, t.h * 0.6, 5); fillStroke(g); g.fillStyle = L.topAccent; g.fillRect(t.x + t.w / 2 - 1.5, t.y + 3, 3, t.h * 0.5); for (const s of [-1, 1]) { const a = R.arms[s]; g.fillStyle = '#b8bec9'; rrect(g, a.x - 1, a.y - 1, a.w + 2, 6, 3); fillStroke(g); } },
    vest(g, R, L) { DRAW.torsoBase(g, R, L, L.topAccent); const t = R.torso; g.fillStyle = grad(g, t.x, t.y, t.x + t.w, t.y + t.h, L.topColor); for (const s of [-1, 1]) { const x = s < 0 ? t.x : t.x + t.w / 2 + 2; rrect(g, x, t.y, t.w / 2 - 2, t.h, 4); fillStroke(g); } },
    apron(g, R, L) { DRAW.torsoBase(g, R, L, L.topColor); const t = R.torso; g.fillStyle = grad(g, 0, t.y + 6, 0, t.y + t.h + 6, L.topAccent); g.beginPath(); g.moveTo(t.x + 5, t.y + 6); g.lineTo(t.x + t.w - 5, t.y + 6); g.lineTo(t.x + t.w - 2, t.y + t.h + 6); g.lineTo(t.x + 2, t.y + t.h + 6); g.closePath(); fillStroke(g); },
    coat(g, R, L) { const t = R.torso; g.fillStyle = grad(g, t.x, t.y, t.x + t.w, t.y + t.h + 8, L.topColor); rrect(g, t.x - 1, t.y, t.w + 2, t.h + 8, 5); fillStroke(g); g.strokeStyle = L.topAccent; g.lineWidth = 1.5; g.beginPath(); g.moveTo(t.x + t.w / 2, t.y + 2); g.lineTo(t.x + t.w / 2, t.y + t.h + 6); g.stroke(); g.strokeStyle = INK; g.lineWidth = 1.2; g.fillStyle = L.topAccent; g.beginPath(); g.moveTo(t.x + 2, t.y); g.lineTo(t.x + t.w / 2, t.y + 6); g.lineTo(t.x + t.w - 2, t.y); g.closePath(); g.fill(); },
    kimono(g, R, L) { const t = R.torso; g.fillStyle = grad(g, t.x, t.y, t.x + t.w, t.y + t.h + 10, L.topColor); g.beginPath(); g.moveTo(t.x + 1, t.y); g.lineTo(t.x + t.w - 1, t.y); g.lineTo(t.x + t.w + 3, 61); g.lineTo(t.x - 3, 61); g.closePath(); fillStroke(g); g.strokeStyle = L.topAccent; g.lineWidth = 2; g.beginPath(); g.moveTo(t.x + 4, t.y); g.lineTo(t.x + t.w / 2 + 1, t.y + 12); g.stroke(); g.strokeStyle = INK; g.lineWidth = 1.2; g.fillStyle = L.topAccent; g.fillRect(t.x - 1, t.y + t.h - 6, t.w + 2, 5); g.strokeRect(t.x - 1, t.y + t.h - 6, t.w + 2, 5); },
  },
  arm(g, R, L, s) { const a = R.arms[s]; const sleeve = ['robe', 'coat', 'kimono', 'dress'].includes(L.top) ? L.topColor : null; g.fillStyle = grad(g, 0, a.y, 0, a.y + a.h, sleeve || L.skin); rrect(g, a.x, a.y, a.w, a.h, 3); fillStroke(g); if (sleeve) { g.fillStyle = L.skin; rrect(g, a.x + 0.5, a.y + a.h - 4, a.w - 1, 4, 2); fillStroke(g); } },
  head(g, R, L) { const h = R.head; g.fillStyle = grad(g, h.x - h.r, h.y - h.r, h.x + h.r, h.y + h.r, L.skin); g.beginPath(); g.arc(h.x, h.y, h.r, 0, 7); fillStroke(g); if (R.vy >= 0 && R.hx !== 0) { g.beginPath(); g.ellipse(h.x - R.hx * h.r * 0.9, h.y + 2, 2, 3, 0, 0, 7); fillStroke(g); } },
  face(g, R, L) {
    const h = R.head, k = h.r / 14, { hx, vy } = R; if (vy < 0 && hx === 0) return;
    const ey = h.y + 3 * k;
    let eyes;
    if (vy >= 0) eyes = vy > 0 ? (hx === 0 ? [-7, 7] : hx < 0 ? [-11.5, 1] : [-1, 11.5]) : (hx < 0 ? [-8] : [8]);
    else eyes = [hx < 0 ? -13 : 13];
    const irisTop = L.eyeColor, irisBot = shade(L.eyeColor, 0.35);
    for (const dx of eyes) {
      const ex = h.x + dx * k, back = vy < 0;
      const W = (L.eyes === 'big' ? 4.6 : L.eyes === 'dot' ? 2.2 : 4) * k * (back ? 0.4 : 1), H = (L.eyes === 'big' ? 6.2 : L.eyes === 'sharp' ? 4.6 : L.eyes === 'dot' ? 2.4 : 5.5) * k * (back ? 0.7 : 1);
      if (L.eyes === 'happy') { g.strokeStyle = INK; g.lineWidth = 1.8; g.beginPath(); g.arc(ex, ey + 1, 3.5 * k, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); g.lineWidth = 1.2; }
      else if (L.eyes === 'dot') { g.fillStyle = irisTop; g.beginPath(); g.ellipse(ex, ey, W, H, 0, 0, 7); g.fill(); }
      else {
        g.fillStyle = '#fff'; g.beginPath(); if (L.eyes === 'sharp') { g.moveTo(ex - W, ey + H * 0.4); g.quadraticCurveTo(ex, ey - H, ex + W, ey - H * 0.2); g.lineTo(ex + W * 0.6, ey + H * 0.6); g.closePath(); } else g.ellipse(ex, ey, W, H, 0, 0, 7); fillStroke(g);
        if (!back) { const ir = g.createLinearGradient(0, ey - H, 0, ey + H); ir.addColorStop(0, irisTop); ir.addColorStop(1, irisBot); g.fillStyle = ir; g.beginPath(); g.ellipse(ex + hx * 0.9 * k, ey + 1, W * 0.65, H * 0.7, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(ex - 1 * k, ey - 1 * k, 1.2 * k, 0, 7); g.fill(); }
      }
      if (L.brows !== 'none' && !back) { g.strokeStyle = shade(L.hairColor, -0.2); g.lineWidth = 1.6; g.beginPath(); const by = ey - 4.5 * k; if (L.brows === 'angry') { g.moveTo(ex - 4.5 * k, by - 1.5 - (dx < 0 ? 1 : -1)); g.lineTo(ex + 4.5 * k, by - 1.5 + (dx < 0 ? 1 : -1)); } else if (L.brows === 'worried') { g.moveTo(ex - 4.5 * k, by - 1 + (dx < 0 ? 1 : -1)); g.lineTo(ex + 4.5 * k, by - 1 - (dx < 0 ? 1 : -1)); } else { g.moveTo(ex - 4.5 * k, by); g.quadraticCurveTo(ex, by - 2, ex + 4.5 * k, by); } g.stroke(); g.strokeStyle = INK; g.lineWidth = 1.2; }
    }
    if (vy > 0) {
      const mx = h.x + hx * 5 * k, my = h.y + 10.5 * k; g.strokeStyle = INK; g.beginPath();
      if (L.mouth === 'smile') { g.moveTo(mx - 2.5, my); g.quadraticCurveTo(mx, my + 2, mx + 2.5, my); }
      else if (L.mouth === 'neutral') { g.moveTo(mx - 2, my + 0.5); g.lineTo(mx + 2, my + 0.5); }
      else if (L.mouth === 'frown') { g.moveTo(mx - 2.5, my + 1.5); g.quadraticCurveTo(mx, my - 0.5, mx + 2.5, my + 1.5); }
      else if (L.mouth === 'cat') { g.moveTo(mx - 3, my); g.quadraticCurveTo(mx - 1.5, my + 2, mx, my); g.quadraticCurveTo(mx + 1.5, my + 2, mx + 3, my); }
      else if (L.mouth === 'open') { g.fillStyle = '#7a2a3a'; g.beginPath(); g.ellipse(mx, my + 0.5, 2.2, 2.6, 0, 0, 7); g.fill(); }
      g.stroke();
      g.fillStyle = 'rgba(255,120,120,.35)'; g.beginPath(); if (hx <= 0) g.ellipse(h.x - 10 * k + hx * 2, h.y + 7 * k, 2.5, 1.5, 0, 0, 7); if (hx >= 0) g.ellipse(h.x + 10 * k + hx * 2, h.y + 7 * k, 2.5, 1.5, 0, 0, 7); g.fill();
    }
  },
  beard: {
    none() {},
    stubble(g, R, L) { if (R.vy <= 0 && R.hx === 0) return; const h = R.head; g.fillStyle = shade(L.hairColor, 0.1); g.globalAlpha = 0.35; g.beginPath(); g.arc(h.x + R.hx * 2, h.y + 6, h.r * 0.7, 0.2, Math.PI - 0.2); g.fill(); g.globalAlpha = 1; },
    short(g, R, L) { if (R.vy < 0 && R.hx === 0) return; const h = R.head; g.fillStyle = grad(g, 0, h.y + 4, 0, h.y + h.r + 4, L.hairColor); g.beginPath(); g.arc(h.x + R.hx * 1.5, h.y + 4, h.r * 0.85, 0.15, Math.PI - 0.15); g.closePath(); fillStroke(g); if (R.vy > 0) { g.fillStyle = L.skin; g.beginPath(); g.ellipse(h.x + R.hx * 5, h.y + 10, 3.5, 2.2, 0, 0, 7); g.fill(); } },
    long(g, R, L) { if (R.vy < 0 && R.hx === 0) return; const h = R.head; g.fillStyle = grad(g, 0, h.y + 4, 0, h.y + h.r + 14, L.hairColor); g.beginPath(); g.moveTo(h.x - h.r * 0.8 + R.hx * 2, h.y + 4); g.quadraticCurveTo(h.x + R.hx * 3, h.y + h.r + 16, h.x + h.r * 0.8 + R.hx * 2, h.y + 4); g.closePath(); fillStroke(g); },
    mustache(g, R, L) { if (R.vy <= 0) return; const h = R.head, mx = h.x + R.hx * 5; g.fillStyle = L.hairColor; g.beginPath(); g.moveTo(mx, h.y + 9); g.quadraticCurveTo(mx - 4, h.y + 7, mx - 6, h.y + 10); g.quadraticCurveTo(mx - 3, h.y + 10.5, mx, h.y + 9.6); g.quadraticCurveTo(mx + 3, h.y + 10.5, mx + 6, h.y + 10); g.quadraticCurveTo(mx + 4, h.y + 7, mx, h.y + 9); g.fill(); },
  },
  // 頭髮分兩層：hairBack 在頭後面（長髮、馬尾），hairFront 蓋在頭上（瀏海 / 頭頂）
  hairBack(g, R, L) {
    const h = R.head, c = L.hairColor; if (L.hair === 'bald') return;
    g.fillStyle = grad(g, 0, h.y - h.r, 0, h.y + h.r + 20, c);
    if (L.hair === 'long') { g.beginPath(); g.moveTo(h.x - h.r - 1, h.y); g.lineTo(h.x - h.r - 3, h.y + h.r + 16); g.lineTo(h.x + h.r + 3, h.y + h.r + 16); g.lineTo(h.x + h.r + 1, h.y); g.closePath(); fillStroke(g); }
    else if (L.hair === 'bob') { g.beginPath(); g.moveTo(h.x - h.r - 1, h.y - 2); g.lineTo(h.x - h.r - 1.5, h.y + h.r * 0.8); g.lineTo(h.x + h.r + 1.5, h.y + h.r * 0.8); g.lineTo(h.x + h.r + 1, h.y - 2); g.closePath(); fillStroke(g); }
    else if (L.hair === 'ponytail') { const px = h.x - R.hx * (R.vy === 0 ? h.r + 4 : 4), sway = R.P.legSwing * 0.4; g.beginPath(); g.moveTo(px - 4, h.y - 6); g.quadraticCurveTo(px - 6 + sway, h.y + h.r + 6, px, h.y + h.r + 14); g.quadraticCurveTo(px + 6 + sway, h.y + h.r + 6, px + 4, h.y - 6); g.closePath(); fillStroke(g); }
    else if (L.hair === 'braid') { const px = h.x - R.hx * (R.vy === 0 ? h.r + 2 : 3) + (R.vy > 0 ? 0 : 0); for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(px + (i % 2 ? 2 : -2), h.y + h.r - 2 + i * 5, 3.5, 3.5, 0, 0, 7); fillStroke(g); } }
    else if (L.hair === 'curly') { for (let i = 0; i < 7; i++) { const a = Math.PI * (0.1 + i * 0.13); g.beginPath(); g.arc(h.x + Math.cos(a) * (h.r + 1), h.y + Math.sin(a) * (h.r - 2) + 2, 4.5, 0, 7); fillStroke(g); } }
  },
  hairFront(g, R, L) {
    const h = R.head, c = L.hairColor, { hx, vy } = R; if (L.hair === 'bald') { g.fillStyle = 'rgba(255,255,255,.4)'; g.beginPath(); g.ellipse(h.x - 6, h.y - 10, 5, 1.8, -0.6, 0, 7); g.fill(); return; }
    g.fillStyle = grad(g, 0, h.y - h.r, 0, h.y + h.r, c);
    const r = h.r + 0.5, top = h.y - 3;
    g.beginPath(); g.arc(h.x, top, r, Math.PI, 0);
    if (L.hair === 'spiky') { const n = 8; for (let i = n; i >= 0; i--) { const x = h.x + r - (i * 2 * r) / n; g.lineTo(x, i % 2 ? top + 1 : top + 6); } }
    else { g.lineTo(h.x + r, top + 7 + (hx > 0 ? -3 : 0)); g.lineTo(h.x + 10 + hx * 2, top + 3); g.lineTo(h.x + 6 + hx * 3, top + 9); g.lineTo(h.x + hx * 3, top + 3); g.lineTo(h.x - 6 + hx * 3, top + 9); g.lineTo(h.x - 10 + hx * 2, top + 3); g.lineTo(h.x - r, top + 7 + (hx < 0 ? -3 : 0)); }
    g.closePath(); fillStroke(g);
    if (L.hair === 'spiky') { for (const [dx, len] of [[-9, 6], [-3, 9], [4, 8], [10, 5]]) { g.beginPath(); g.moveTo(h.x + dx - 3, top - r + 4); g.lineTo(h.x + dx + hx * 2, top - r - len); g.lineTo(h.x + dx + 3, top - r + 4); g.closePath(); fillStroke(g); } }   // 頭頂翹起的髮束
    // 背面：後腦勺整片頭髮
    if (vy < 0) { g.beginPath(); if (hx === 0) g.arc(h.x, h.y + 1, h.r - 1, 0, Math.PI); else g.ellipse(h.x - hx * 4, h.y + 1, h.r - 4, h.r - 2, 0, 0, Math.PI); fillStroke(g); }
    if (L.hair === 'bun') { g.beginPath(); g.arc(h.x - hx * 3, h.y - h.r - 2 + (vy < 0 ? 2 : 0), 5, 0, 7); fillStroke(g); }
    if (L.hair === 'curly') { for (let i = 0; i < 5; i++) { const a = Math.PI * (1.05 + i * 0.22); g.beginPath(); g.arc(h.x + Math.cos(a) * r, top + Math.sin(a) * r + 1, 4.5, 0, 7); fillStroke(g); } }
    g.fillStyle = 'rgba(255,255,255,.45)'; g.beginPath(); g.ellipse(h.x - 6, h.y - 10, 5, 1.8, -0.6, 0, 7); g.fill();
  },
  hat: {
    none() {},
    cap(g, R, L) { const h = R.head, t = h.y - h.r + 2; g.fillStyle = grad(g, 0, t - 6, 0, t + 6, L.hatColor); g.beginPath(); g.arc(h.x, t + 3, h.r + 1, Math.PI, 0); g.closePath(); fillStroke(g); if (R.vy >= 0) { g.beginPath(); g.ellipse(h.x + R.hx * 6, t + 3, h.r * 0.9 + (R.hx ? 3 : 0), 2.5, 0, 0, 7); fillStroke(g); } },
    hood(g, R, L) { const h = R.head; g.fillStyle = grad(g, 0, h.y - h.r, 0, h.y + h.r, L.hatColor); g.beginPath(); g.arc(h.x, h.y, h.r + 2.5, Math.PI * 1.02, Math.PI * 1.98); g.lineTo(h.x + h.r + 3, h.y + h.r + 2); g.lineTo(h.x - h.r - 3, h.y + h.r + 2); g.closePath(); fillStroke(g); if (R.vy < 0) { g.beginPath(); g.arc(h.x, h.y + 1, h.r + 1, 0, Math.PI); fillStroke(g); } },
    crown(g, R, L) { const h = R.head, t = h.y - h.r + 1; g.fillStyle = grad(g, 0, t - 7, 0, t + 2, L.hatColor); g.beginPath(); g.moveTo(h.x - 9, t + 2); g.lineTo(h.x - 9, t - 6); g.lineTo(h.x - 4.5, t - 2); g.lineTo(h.x, t - 8); g.lineTo(h.x + 4.5, t - 2); g.lineTo(h.x + 9, t - 6); g.lineTo(h.x + 9, t + 2); g.closePath(); fillStroke(g); g.fillStyle = '#e24a6a'; g.beginPath(); g.arc(h.x, t - 1, 1.6, 0, 7); g.fill(); },
    helmet(g, R, L) { const h = R.head; g.fillStyle = grad(g, 0, h.y - h.r, 0, h.y + 4, L.hatColor); g.beginPath(); g.arc(h.x, h.y - 1, h.r + 2, Math.PI, 0); g.lineTo(h.x + h.r + 2, h.y + 4); g.lineTo(h.x - h.r - 2, h.y + 4); g.closePath(); fillStroke(g); g.fillStyle = '#e8c45a'; g.fillRect(h.x - 1.5, h.y - h.r - 4, 3, 7); g.strokeRect(h.x - 1.5, h.y - h.r - 4, 3, 7); },
    ribbon(g, R, L) { const h = R.head, x = h.x - R.hx * 2 + 7, y = h.y - h.r + 3; g.fillStyle = L.hatColor; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + s * 6, y - 4); g.lineTo(x + s * 6, y + 4); g.closePath(); fillStroke(g); } g.beginPath(); g.arc(x, y, 2, 0, 7); fillStroke(g); },
    witch(g, R, L) { const h = R.head, t = h.y - h.r + 2; g.fillStyle = grad(g, 0, t - 20, 0, t + 4, L.hatColor); g.beginPath(); g.ellipse(h.x, t + 1, h.r + 7, 3.5, 0, 0, 7); fillStroke(g); g.beginPath(); g.moveTo(h.x - h.r + 1, t + 1); g.quadraticCurveTo(h.x + 2, t - 10, h.x + 6 - R.hx * 4, t - 22); g.quadraticCurveTo(h.x + 4, t - 8, h.x + h.r - 1, t + 1); g.closePath(); fillStroke(g); g.fillStyle = L.accColor; g.fillRect(h.x - 7, t - 3, 14, 3); },
    headband(g, R, L) { const h = R.head, y = h.y - h.r + 5; g.fillStyle = L.hatColor; g.beginPath(); g.ellipse(h.x, y, h.r + 0.5, 2.2, 0, 0, 7); fillStroke(g); },
    circlet(g, R, L) { const h = R.head, y = h.y - h.r + 5; g.strokeStyle = L.hatColor; g.lineWidth = 2; g.beginPath(); g.ellipse(h.x, y, h.r + 0.5, 2.5, 0, 0, 7); g.stroke(); g.strokeStyle = INK; g.lineWidth = 1.2; g.fillStyle = '#8ad8ff'; g.beginPath(); g.arc(h.x + R.hx * 2, y + 2, 1.8, 0, 7); fillStroke(g); },
  },
  // 配件分前後：cape / bag 的帶子…依方向決定畫在身體前或後
  accBack(g, R, L) {
    const t = R.torso;
    if (L.accessory === 'cape' && R.vy >= 0) { g.fillStyle = grad(g, 0, t.y, 0, 62, L.accColor); g.beginPath(); g.moveTo(t.x - 1 + R.hx * 2, t.y + 1); g.lineTo(t.x + t.w + 1 + R.hx * 2, t.y + 1); g.lineTo(t.x + t.w + 5 - R.hx * 3, 60); g.lineTo(t.x - 5 - R.hx * 3, 60); g.closePath(); fillStroke(g); }
    if (L.accessory === 'bag' && R.vy < 0) { g.fillStyle = L.accColor; rrect(g, t.x - 4 + R.hx * 6, t.y + 8, 10, 9, 3); fillStroke(g); }
  },
  accFront(g, R, L) {
    const t = R.torso, h = R.head;
    switch (L.accessory) {
      case 'cape': if (R.vy < 0) { g.fillStyle = grad(g, 0, t.y, 0, 62, L.accColor); g.beginPath(); g.moveTo(t.x - 2, t.y + 1); g.lineTo(t.x + t.w + 2, t.y + 1); g.lineTo(t.x + t.w + 5, 60); g.lineTo(t.x - 5, 60); g.closePath(); fillStroke(g); } else { g.fillStyle = L.accColor; g.beginPath(); g.arc(t.x + t.w / 2, t.y + 2, 2.2, 0, 7); fillStroke(g); } break;
      case 'scarf': g.fillStyle = grad(g, 0, t.y - 3, 0, t.y + 6, L.accColor); rrect(g, t.x - 1, t.y - 3, t.w + 2, 6, 3); fillStroke(g); if (R.vy >= 0) { rrect(g, t.x + t.w / 2 + R.hx * 4 - 2, t.y + 2, 5, 12, 2); fillStroke(g); } break;
      case 'glasses': if (R.vy < 0 && R.hx === 0) break; { const k = h.r / 14, ey = h.y + 3 * k; g.strokeStyle = shade(L.accColor, -0.2); g.lineWidth = 1.4; const xs = R.vy > 0 ? (R.hx === 0 ? [-7, 7] : R.hx < 0 ? [-11.5, 1] : [-1, 11.5]) : [R.hx < 0 ? -8 : 8]; for (const dx of xs) { g.beginPath(); g.ellipse(h.x + dx * k, ey, 5 * k, 4.5 * k, 0, 0, 7); g.stroke(); } if (xs.length === 2) { g.beginPath(); g.moveTo(h.x + (xs[0] + 5) * k, ey); g.lineTo(h.x + (xs[1] - 5) * k, ey); g.stroke(); } g.strokeStyle = INK; g.lineWidth = 1.2; } break;
      case 'earrings': if (R.vy < 0 && R.hx === 0) break; g.fillStyle = L.accColor; for (const s of [-1, 1]) { if (R.hx === s && R.vy >= 0) continue; g.beginPath(); g.arc(h.x + s * (h.r - 1) + R.hx * 1, h.y + 5, 1.6, 0, 7); fillStroke(g); } break;
      case 'bag': if (R.vy >= 0) { g.strokeStyle = shade(L.accColor, -0.3); g.lineWidth = 2; g.beginPath(); g.moveTo(t.x + 3, t.y + 1); g.lineTo(t.x + t.w - 2, t.y + t.h - 2); g.stroke(); g.strokeStyle = INK; g.lineWidth = 1.2; g.fillStyle = L.accColor; rrect(g, t.x + t.w - 6 + R.hx * 2, t.y + t.h - 8, 10, 9, 3); fillStroke(g); } break;
      case 'belt': g.fillStyle = shade(L.accColor, -0.3); g.fillRect(t.x, t.y + t.h - 6, t.w, 4); g.strokeRect(t.x, t.y + t.h - 6, t.w, 4); g.fillStyle = L.accColor; g.fillRect(t.x + t.w / 2 - 2.5 + R.hx * 2, t.y + t.h - 7, 5, 6); g.strokeRect(t.x + t.w / 2 - 2.5 + R.hx * 2, t.y + t.h - 7, 5, 6); break;
      case 'necklace': if (R.vy < 0) break; g.strokeStyle = L.accColor; g.lineWidth = 1.4; g.beginPath(); g.arc(t.x + t.w / 2 + R.hx * 2, t.y - 1, 5, 0.2, Math.PI - 0.2); g.stroke(); g.fillStyle = L.accColor; g.beginPath(); g.arc(t.x + t.w / 2 + R.hx * 2, t.y + 5, 2, 0, 7); fillStroke(g); g.strokeStyle = INK; g.lineWidth = 1.2; break;
    }
  },
  weapon: {
    none() {},
    sword(g, R, L) { const x = R.hand.x - 2, y = R.hand.y; g.fillStyle = grad(g, x, 0, x + 4, 0, L.weaponColor); g.fillRect(x, y - 28, 4, 28); g.strokeRect(x, y - 28, 4, 28); g.fillStyle = '#c9a86a'; g.fillRect(x - 3, y - 4, 10, 3); g.strokeRect(x - 3, y - 4, 10, 3); g.fillStyle = '#5a3a2a'; g.fillRect(x + 0.5, y - 1, 3, 5); },
    dagger(g, R, L) { const x = R.hand.x - 1.5, y = R.hand.y; g.fillStyle = L.weaponColor; g.beginPath(); g.moveTo(x, y - 2); g.lineTo(x + 1.5, y - 14); g.lineTo(x + 3, y - 2); g.closePath(); fillStroke(g); g.fillStyle = '#5a3a2a'; g.fillRect(x - 1, y - 2, 5, 2); g.fillRect(x + 0.5, y, 2, 4); },
    staff(g, R, L) { const x = R.hand.x - 1.5, top = R.torso.y - 16; g.fillStyle = '#9a6b3a'; g.fillRect(x, top, 3, 60 - top); g.strokeRect(x, top, 3, 60 - top); g.fillStyle = L.weaponColor; g.beginPath(); g.arc(x + 1.5, top - 2, 5, 0, 7); fillStroke(g); },
    wand(g, R, L) { const x = R.hand.x - 1, y = R.hand.y; g.fillStyle = '#7a4a2a'; g.fillRect(x, y - 14, 2.5, 16); g.strokeRect(x, y - 14, 2.5, 16); g.fillStyle = L.weaponColor; g.beginPath(); g.moveTo(x + 1.2, y - 20); g.lineTo(x + 4, y - 15); g.lineTo(x + 1.2, y - 12); g.lineTo(x - 1.6, y - 15); g.closePath(); fillStroke(g); },
    spear(g, R, L) { const x = R.hand.x - 1.5, top = R.torso.y - 24; g.fillStyle = '#9a6b3a'; g.fillRect(x, top, 3, 61 - top); g.strokeRect(x, top, 3, 61 - top); g.fillStyle = L.weaponColor; g.beginPath(); g.moveTo(x + 1.5, top - 9); g.lineTo(x + 5, top); g.lineTo(x - 2, top); g.closePath(); fillStroke(g); },
    axe(g, R, L) { const x = R.hand.x - 1.5, y = R.hand.y; g.fillStyle = '#9a6b3a'; g.fillRect(x, y - 26, 3, 28); g.strokeRect(x, y - 26, 3, 28); g.fillStyle = L.weaponColor; g.beginPath(); g.moveTo(x + 3, y - 26); g.quadraticCurveTo(x + 13, y - 22, x + 3, y - 12); g.closePath(); fillStroke(g); },
    bow(g, R, L) { const x = R.hand.x, y = R.hand.y - 8; g.strokeStyle = '#7a4a2a'; g.lineWidth = 2.5; g.beginPath(); g.arc(x - 6 * R.sideNear, y, 16, -Math.PI * 0.42 + (R.sideNear < 0 ? Math.PI : 0) * 0 , Math.PI * 0.42, false); g.stroke(); g.strokeStyle = '#eee'; g.lineWidth = 1; g.beginPath(); g.moveTo(x - 6 * R.sideNear + 16 * Math.cos(-Math.PI * 0.42), y + 16 * Math.sin(-Math.PI * 0.42)); g.lineTo(x - 6 * R.sideNear + 16 * Math.cos(Math.PI * 0.42), y + 16 * Math.sin(Math.PI * 0.42)); g.stroke(); g.strokeStyle = INK; g.lineWidth = 1.2; },
  },
};

// ---------- 疊圖順序（依方向） ----------
// 每個項目：[部位名, 畫法]；partImg 存在的部位改疊 PNG
function layers(R, L) {
  const { vy, hx } = R;
  const far = hx === 0 ? -1 : -hx, near = -far;   // 側面 / 斜向時遠側手臂先畫
  const armFar = ['arm', (g) => { if (!R.arms[far].hidden) DRAW.arm(g, R, L, far); }];
  const armNear = ['arm', (g) => DRAW.arm(g, R, L, near)];
  const weapon = ['weapon', (g) => DRAW.weapon[L.weapon](g, R, L)];
  const legs = ['legs', (g) => DRAW.legs(g, R, L)], bottom = ['bottom', (g) => DRAW.bottom[L.bottom](g, R, L)], shoes = ['shoes', (g) => DRAW.shoes[L.shoes](g, R, L)];
  const top = ['top', (g) => DRAW.top[L.top](g, R, L)], head = ['head', (g) => DRAW.head(g, R, L)], face = ['face', (g) => DRAW.face(g, R, L)];
  const beard = ['beard', (g) => DRAW.beard[L.beard](g, R, L)], hairBack = ['hairBack', (g) => DRAW.hairBack(g, R, L)], hairFront = ['hairFront', (g) => DRAW.hairFront(g, R, L)];
  const hat = ['hat', (g) => DRAW.hat[L.hat](g, R, L)], accBack = ['accBack', (g) => DRAW.accBack(g, R, L)], accFront = ['accFront', (g) => DRAW.accFront(g, R, L)];
  if (vy < 0) return [weapon, hairBack, armFar, legs, shoes, bottom, top, accFront, armNear, head, face, hairFront, beard, hat, accBack];   // 背面：武器與五官被身體 / 頭髮擋住
  return [accBack, hairBack, armFar, legs, shoes, bottom, top, head, face, beard, hairFront, hat, accFront, armNear, weapon];
}

// 疊圖層 → 決定款式的 look 欄位（美術零件 PNG 的路徑：parts/<層>/<款式>.png）
export const PART_KEY = { legs: 'body', arm: 'body', head: 'body', face: 'eyes', beard: 'beard', hairBack: 'hair', hairFront: 'hair', hat: 'hat', accBack: 'accessory', accFront: 'accessory', weapon: 'weapon', top: 'top', bottom: 'bottom', shoes: 'shoes' };
export const LAYERS = Object.keys(PART_KEY);

// 畫一格（邏輯座標 48×64，呼叫端自行 scale / translate）
// partImg(layer, variant) 回傳 HTMLImageElement（4 欄 × 8 列的零件圖）或 null
export function drawFrame(g, look, dir, frame, partImg = null, expr = 'neutral') {
  const smile = expr === 'smile';
  // 佔位臉：中性照 look 的 mouth / eyes 畫；笑 = 張口 + 瞇眼
  const L = normalizeLook(smile ? { ...look, mouth: 'open', eyes: look?.eyes === 'dot' ? 'dot' : 'happy' } : look);
  const baseEyes = normalizeLook(look).eyes, R = rig(L, dir, frame);
  g.save(); g.lineWidth = 1.2; g.strokeStyle = INK; g.lineJoin = 'round'; g.lineCap = 'round';
  for (const [slot, fn] of layers(R, L)) {
    const variant = slot === 'face' ? baseEyes : L[PART_KEY[slot]];
    if (variant === 'none' && slot !== 'bottom') continue;
    const img = partImg && findPart(partImg, slot, variant, slot === 'face' ? expr : 'neutral', L.body);
    if (img) { const cw = img.width / FRAMES, ch = img.height / DIR8.length; g.drawImage(img, frame * cw, DIR_ROW[dir] * ch, cw, ch, 0, 0, 48, 64); }
    else fn(g);
  }
  g.restore();
}

// 找零件 PNG 的順序（有列在 manifest 的才會回傳圖）：
//   表情版優先（face/round_smile.png），再來是一般版；
//   頭部周圍的零件可以按體型另畫一版（hairFront/short.child.png），沒有就用通用版。
//   身體本身（legs / arm / head）的款式就是體型，不再找體型版。adult_tan 的骨架同 adult，共用 .adult 版。
export const BODY_FIT_LAYERS = new Set(['face', 'beard', 'hairBack', 'hairFront', 'hat', 'accBack', 'accFront']);
export function partCandidates(slot, variant, expr = 'neutral', body = 'adult') {
  const vs = expr !== 'neutral' ? [`${variant}_${expr}`, variant] : [variant];
  if (!BODY_FIT_LAYERS.has(slot)) return vs;
  const b = body === 'adult_tan' ? 'adult' : body;
  return vs.flatMap((v) => [`${v}.${b}`, v]);
}
function findPart(partImg, slot, variant, expr, body) {
  for (const v of partCandidates(slot, variant, expr, body)) { const img = partImg(slot, v); if (img) return img; }
  return null;
}

// 合成整張行走圖：4 欄 × 8 列
export function avatarSheet(look, partImg = null, fw = FW, fh = FH, expr = 'neutral') {
  const c = document.createElement('canvas'); c.width = fw * FRAMES; c.height = fh * DIR8.length; const g = c.getContext('2d');
  for (const dir of DIR8) for (let f = 0; f < FRAMES; f++) { g.save(); g.translate(f * fw, DIR_ROW[dir] * fh); g.scale(fw / 48, fh / 64); drawFrame(g, look, dir, f, partImg, expr); g.restore(); }
  return c;
}

// 頭像：正面站姿放大取上半身
export function avatarPortrait(look, size = 192, partImg = null, expr = 'neutral') {
  const c = document.createElement('canvas'); c.width = size; c.height = size; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, size); gr.addColorStop(0, '#3a2e3e'); gr.addColorStop(1, '#1d1724'); g.fillStyle = gr; g.fillRect(0, 0, size, size);
  const L = normalizeLook(look), B = BODY[L.body] || BODY.child, k = size / 48 * 1.35;
  g.save(); g.translate(size / 2 - 24 * k, size * 0.56 - B.headY * k); g.scale(k, k); drawFrame(g, { ...L, weapon: 'none' }, 'down', 0, partImg, expr); g.restore();
  return c;
}

// 隨機外觀（編輯器用）
export function randomLook(rnd = Math.random) {
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const hsl = (h, s, l) => `hsl(${Math.round(h)} ${Math.round(s)}% ${Math.round(l)}%)`;
  const look = {};
  for (const [slot, opts] of Object.entries(SLOTS)) look[slot] = pick(opts);
  look.skin = pick(['#f9e1cc', '#f7dcc2', '#ebcaa8', '#d9a97a', '#b07a4a', '#7a4a2a']);
  look.hairColor = pick(['#2f2f2f', '#4a3328', '#7a4426', '#9a6a44', '#ec9a3a', '#e2e2e2', '#5bc1b7', '#8a66c2', '#c4453b', '#f0d070']);
  look.eyeColor = pick(['#3a2a3a', '#2a7a88', '#4a7a3a', '#7a4a2a', '#8a66c2', '#c0302a']);
  look.topColor = hsl(rnd() * 360, 45 + rnd() * 30, 40 + rnd() * 25); look.topAccent = hsl(rnd() * 360, 30 + rnd() * 40, 70 + rnd() * 20);
  look.bottomColor = hsl(rnd() * 360, 20 + rnd() * 30, 20 + rnd() * 30); look.shoesColor = pick(['#5a3a2a', '#2a2a2a', '#8a5a3a', '#c9ced8']);
  look.hatColor = hsl(rnd() * 360, 40 + rnd() * 40, 35 + rnd() * 30); look.accColor = hsl(rnd() * 360, 50 + rnd() * 40, 45 + rnd() * 30); look.weaponColor = pick(['#d8dde8', '#9ff0ff', '#f0d070', '#c0302a']);
  return look;
}
