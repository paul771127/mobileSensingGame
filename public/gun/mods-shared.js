// 整備車庫的六個強化方向（本房間有效）：零件在每局結束依成績發，回首頁進車庫升級。
// 每項三級，逐級花 1、2、3 個零件。彈匣與快換只用在五關 3D 主線與成長快線；反擊回收只在成長快線。
export const MAG_BASE = 8;
export const MODS = {
  mag:     { name: '彈匣擴充', sub: '手槍容量', max: 3 },
  quick:   { name: '快速換彈', sub: '縮短抬槍行程', max: 3 },
  rate:    { name: '攻速', sub: '縮短射擊間隔', max: 3 },
  dmg:     { name: '傷害', sub: '額外命中傷害', max: 3 },
  armor:   { name: '裝甲', sub: '隊伍保險絲', max: 3 },
  recover: { name: '反擊回收', sub: '完美側閃補彈', max: 3 },
};
export const MOD_KEYS = Object.keys(MODS);
export const freshMods = () => Object.fromEntries(MOD_KEYS.map((k) => [k, 0]));
export const modCost = (lv) => lv + 1;
export const RECOVER_EVERY = [0, 5, 4, 3];   // 反擊回收：每幾次完美側閃回 1 發
export const RELOAD_ANIM = [1, 0.9, 0.8, 0.7];

// 彈匣與快換適用的局：五關 3D 主線（含練習、再戰首領）與成長快線。標準快線、無限守線、2D、靶場、大廳都是原值
export const tuned = (g) => g.mode === 'rail' && g.phase !== 'lobby' && !!g.rail && (!g.rail.L?.express || !!g.rail.grow);
export const magOf = (g, p) => MAG_BASE + (tuned(g) ? p?.mods?.mag || 0 : 0);
export const quickOf = (g, p) => (tuned(g) ? p?.mods?.quick || 0 : 0);

// 快速換彈：縮短「抬槍」的行程，不是計時器。base = 手機校正時的仰角（度）。
// 原門檻 U = clamp(base + 38, 55, 72)；L 級的抬起門檻 = min(U, max(U − 4L, base + 22, 43))；放回線固定 U − 26（遲滯至少 14°）
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const liftBase = (base) => clamp(base + 38, 55, 72);
export function liftAt(base, lv) {
  const U = liftBase(base);
  return lv > 0 ? Math.min(U, Math.max(U - 4 * lv, base + 22, 43)) : U;
}
