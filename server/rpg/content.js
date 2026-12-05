// 讀取 RPG 內容（劇情、地圖、角色、敵人、技能、道具、商店）。
// 所有內容都是 server/rpg/content/ 下的 JSON，由 Codex 編寫；這裡只做讀取與基本檢查。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DIRS } from './dir.js';
import { SLOTS, DEFAULT_LOOK, EXPRESSIONS } from '../../public/rpg/avatar.js';

export const CONTENT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'content');

// 不能走的地形字元；其餘都能走。D 門、b 吊橋、= 道路、* 花草、: 地毯、, 沙地、_ 石地板都可走。
export const SOLID_TILES = new Set(['#', 'T', '~', 'W', 'H', 'R', '-', '^', 'f']);

export function loadContent(dir = CONTENT_DIR) {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const c = {
    config: read('config.json'),
    story: read('story.json'),
    characters: read('characters.json'),
    enemies: read('enemies.json'),
    skills: read('skills.json'),
    items: read('items.json'),
    shops: read('shops.json'),
    avatars: read('avatars.json'),
    maps: {},
  };
  for (const k of Object.keys(c)) if (k !== 'config' && k !== 'story' && k !== 'maps') delete c[k]._comment;
  const mapDir = path.join(dir, 'maps');
  for (const f of fs.readdirSync(mapDir)) {
    if (!f.endsWith('.json')) continue;
    const m = read(path.join('maps', f));
    m.w = m.tiles[0].length; m.h = m.tiles.length;
    c.maps[m.id] = m;
  }
  const problems = validate(c);
  if (problems.length) {
    for (const p of problems) console.warn('[rpg content] ' + p);
    if (process.env.RPG_STRICT) throw new Error('RPG content 有錯誤');
  }
  return c;
}

// 角色外觀（紙娃娃）：預設 → avatars.json 依 sprite id 的 preset → 角色 / NPC 自己的 appearance
export function lookOf(c, def, id) {
  const presets = c.avatars?.presets || {};
  const spriteId = def?.sprite || id;
  return { ...DEFAULT_LOOK, ...(presets[spriteId] || presets[id] || {}), ...(def?.appearance || {}) };
}
function checkLook(look, where, need) {
  if (!look) return;
  need(typeof look === 'object', `${where} 的 appearance 必須是物件`);
  if (typeof look !== 'object') return;
  for (const [k, v] of Object.entries(look)) {
    if (SLOTS[k]) need(SLOTS[k].includes(v), `${where} 的 ${k} 款式 "${v}" 不存在（可用：${SLOTS[k].join(' ')}）`);
    else if (k in DEFAULT_LOOK) need(typeof v === 'string' && /^(#[0-9a-f]{6}|hsl\(.*\)|rgb\(.*\))$/i.test(v), `${where} 的 ${k} 顏色 "${v}" 格式錯誤（#rrggbb）`);
    else need(false, `${where} 的 appearance 有未知欄位 ${k}`);
  }
}

// 基本一致性檢查：地圖寬度一致、傳送門 / NPC / 物件在地圖內且不在牆裡、腳本與 id 存在、外觀款式存在
export function validate(c) {
  const out = [];
  const scripts = c.story.scripts || {};
  const need = (cond, text) => { if (!cond) out.push(text); };
  for (const [id, p] of Object.entries(c.avatars?.presets || {})) checkLook(p, `外觀 preset ${id}`, need);
  for (const [id, ch] of Object.entries(c.characters || {})) checkLook(ch.appearance, `角色 ${id}`, need);
  for (const m of Object.values(c.maps)) {
    for (let r = 0; r < m.h; r++) need(m.tiles[r].length === m.w, `地圖 ${m.id} 第 ${r} 列長度 ${m.tiles[r].length} ≠ ${m.w}`);
    const inside = (x, y) => x >= 0 && y >= 0 && x < m.w && y < m.h;
    const solid = (x, y) => SOLID_TILES.has(m.tiles[y][x]);
    need(inside(m.spawn.x, m.spawn.y) && !solid(m.spawn.x, m.spawn.y), `地圖 ${m.id} spawn 不在可走格`);
    for (const p of m.portals || []) {
      need(inside(p.x, p.y) && !solid(p.x, p.y), `地圖 ${m.id} 傳送門 (${p.x},${p.y}) 不在可走格`);
      need(c.maps[p.to], `地圖 ${m.id} 傳送門指向不存在的地圖 ${p.to}`);
      const t = c.maps[p.to];
      const overridden = (x, y, mm) => (mm.overrides || []).some((o) => o.x === x && o.y === y);
      if (t) need(t.tiles[p.ty]?.[p.tx] != null && (!SOLID_TILES.has(t.tiles[p.ty][p.tx]) || overridden(p.tx, p.ty, t)), `地圖 ${m.id} 傳送門目的地 ${p.to} (${p.tx},${p.ty}) 不可走`);
    }
    for (const n of m.npcs || []) {
      need(inside(n.x, n.y) && !solid(n.x, n.y), `地圖 ${m.id} NPC ${n.id} (${n.x},${n.y}) 不在可走格`);
      need(!n.script || scripts[n.script], `地圖 ${m.id} NPC ${n.id} 的腳本 ${n.script} 不存在`);
      need(!n.sprite || typeof n.sprite === 'string', `地圖 ${m.id} NPC ${n.id} sprite 格式錯誤`);
      need(!n.facing || DIRS[n.facing], `地圖 ${m.id} NPC ${n.id} 的 facing 必須是 8 方向之一（${Object.keys(DIRS).join(' ')}）`);
      checkLook(n.appearance, `地圖 ${m.id} NPC ${n.id}`, need);
    }
    for (const o of m.objects || []) {
      need(inside(o.x, o.y), `地圖 ${m.id} 物件 ${o.id} 超出地圖`);
      need(!o.script || scripts[o.script], `地圖 ${m.id} 物件 ${o.id} 的腳本 ${o.script} 不存在`);
      if (o.kind === 'chest') need(c.items[o.item], `地圖 ${m.id} 寶箱 ${o.id} 的道具 ${o.item} 不存在`);
    }
    for (const t of m.triggers || []) need(scripts[t.script], `地圖 ${m.id} 觸發區 ${t.id} 的腳本 ${t.script} 不存在`);
    for (const o of m.overrides || []) need(inside(o.x, o.y) && o.tile?.length === 1, `地圖 ${m.id} override 格式錯誤`);
    for (const sp of m.spawns || []) { need(c.enemies[sp.enemy], `地圖 ${m.id} 生成點敵人 ${sp.enemy} 不存在`); need(inside(sp.x, sp.y) && !solid(sp.x, sp.y), `地圖 ${m.id} 生成點 ${sp.enemy} (${sp.x},${sp.y}) 不在可走格`); }
    need(!m.encounters, `地圖 ${m.id} 還在用舊的 encounters（隨機遭遇）；即時戰鬥請改成 spawns`);
  }
  for (const [id, ch] of Object.entries(c.characters)) for (const s of ch.skills || []) need(c.skills[s.id], `角色 ${id} 技能 ${s.id} 不存在`);
  for (const [id, sk] of Object.entries(c.skills)) if (sk.trigger) need(['thrust','swing','shout','chant','spin','steady','shake','aim'].includes(sk.trigger), `技能 ${id} 的 trigger ${sk.trigger} 未知`);
  for (const [id, e] of Object.entries(c.enemies)) {
    for (const mv of e.moves || []) if (mv.kind === 'skill') need(c.skills[mv.id], `敵人 ${id} 招式 ${mv.id} 不存在`);
    for (const ph of e.phases || []) for (const mv of ph.moves || []) if (mv.kind === 'skill') need(c.skills[mv.id], `敵人 ${id} 階段招式 ${mv.id} 不存在`);
    for (const d of e.drops || []) need(c.items[d.item], `敵人 ${id} 掉落 ${d.item} 不存在`);
  }
  for (const [id, s] of Object.entries(c.shops)) for (const it of s.items) need(c.items[it], `商店 ${id} 道具 ${it} 不存在`);
  need(scripts[c.config.startScript], `config.startScript ${c.config.startScript} 不存在`);
  need(c.maps[c.config.startMap], `config.startMap ${c.config.startMap} 不存在`);
  need(c.characters[c.config.heroId], `config.heroId ${c.config.heroId} 不存在`);
  // 腳本內引用
  const walk = (cmds, where) => {
    for (const cmd of cmds || []) {
      if (!Array.isArray(cmd)) { out.push(`${where}: 指令不是陣列`); continue; }
      const [op, a, b, d] = cmd;
      if (op === 'if') { walk(b, where); walk(d, where); }
      else if (op === 'choice') for (const ch of b || []) walk(ch.then, where);
      else if (op === 'battle') need(c.enemies[a] || (Array.isArray(a) && a.every((e) => c.enemies[e])), `${where}: battle 敵人 ${a} 不存在`);
      else if (op === 'give' || op === 'take') need(c.items[a], `${where}: 道具 ${a} 不存在`);
      else if (op === 'join' || op === 'leave') need(c.characters[a], `${where}: 角色 ${a} 不存在`);
      else if (op === 'warp') need(c.maps[a], `${where}: 地圖 ${a} 不存在`);
      else if (op === 'shop') need(c.shops[a], `${where}: 商店 ${a} 不存在`);
      else if (op === 'say' && d?.expr) need(EXPRESSIONS.includes(d.expr), `${where}: say 的表情 ${d.expr} 不存在（可用：${EXPRESSIONS.join(' ')}）`);
      else if (op === 'expr') need(EXPRESSIONS.includes(b), `${where}: expr 表情 ${b} 不存在（可用：${EXPRESSIONS.join(' ')}）`);
      else if (op === 'call') need(scripts[a], `${where}: 腳本 ${a} 不存在`);
    }
  };
  for (const [id, cmds] of Object.entries(scripts)) walk(cmds, `腳本 ${id}`);
  return out;
}
