// 劇情腳本直譯器。腳本是指令陣列：["say", 說話者, 文字]、["if", 條件, [then], [else]]、["sensor", 種類, 參數, 提示] …
// 每個指令執行後若需要等待（對話按鍵、選擇、感測器挑戰、戰鬥、淡出），waiting 會被設定，由 game 在事件完成時呼叫 resume()。

export class ScriptRunner {
  constructor(game, cmds, id = null) {
    this.game = game; this.id = id;
    this.frames = [{ cmds: cmds || [], pc: 0 }];
    this.waiting = null; this.vars = {}; this.done = false;
  }

  run() {
    let guard = 0;
    while (!this.done && !this.waiting && guard++ < 1000) this.stepOne();
    if (this.done) this.game.scriptFinished(this);
  }

  resume(value) {
    if (this.waiting?.onResume) this.waiting.onResume(value);
    this.waiting = null;
    this.run();
  }

  stepOne() {
    const f = this.frames[this.frames.length - 1];
    if (!f) { this.done = true; return; }
    if (f.pc >= f.cmds.length) { this.frames.pop(); if (!this.frames.length) this.done = true; return; }
    const cmd = f.cmds[f.pc++];
    if (!Array.isArray(cmd)) return;
    this.exec(cmd, f, f.pc - 1);
  }

  text(s) { return this.game.template(String(s ?? ''), this.vars); }
  value(v) {
    if (typeof v === 'string') { const t = this.text(v); const n = Number(t); return t !== '' && Number.isFinite(n) ? n : t; }
    return v;
  }

  exec(cmd, frame, idx) {
    const g = this.game;
    const [op, a, b, c] = cmd;
    switch (op) {
      case 'say': g.showDialog(this.text(a), this.text(b), c?.portrait, null, c?.expr); this.waiting = { kind: 'say' }; break;
      case 'expr': g.setExpr(this.text(a), b, c); break;   // ["expr", 說話者名 / NPC id, "smile" | "neutral", 秒數（省略 = 直到改回）]
      case 'choice': {
        const items = (b || []).map((ch) => ({ text: this.text(ch.text), sub: ch.sub ? this.text(ch.sub) : '' }));
        g.showDialog('', this.text(a), null, items);
        this.waiting = { kind: 'choice', onResume: (i) => { const ch = b[i]; this.vars.choice = i; if (ch?.then?.length) this.frames.push({ cmds: ch.then, pc: 0 }); } };
        break;
      }
      case 'if': { const branch = evalCond(a, g, this.vars) ? b : c; if (branch?.length) this.frames.push({ cmds: branch, pc: 0 }); break; }
      case 'call': { const s = g.content.story.scripts[a]; if (s) this.frames.push({ cmds: s, pc: 0 }); break; }
      case 'set': g.setFlag(a, this.value(b)); break;
      case 'add': g.setFlag(a, (Number(g.world.flags[a]) || 0) + Number(this.value(b))); break;
      case 'give': g.giveItem(a, b ?? 1, true); break;
      case 'take': g.takeItem(a, b ?? 1); break;
      case 'gold': g.addGold(Number(this.value(a))); break;
      case 'join': g.joinParty(a); break;
      case 'leave': g.leaveParty(a); break;
      case 'heal': g.healParty(); break;
      case 'damage': g.damageParty(Number(this.value(a)) || 0); break;
      case 'respawn': g.setRespawn(); break;
      case 'save': g.saveGame(); break;
      case 'fx': g.pushFx(a, b || {}); break;
      case 'music': g.music = a; break;
      case 'emote': g.emote(a, b); break;
      case 'npc': g.npcCommand(a, b || {}); break;
      case 'wait': this.waiting = { kind: 'wait', until: g.now + Number(a || 1) }; break;
      case 'title': g.showTitle(this.text(a), this.text(b)); this.waiting = { kind: 'title' }; break;
      case 'fade': g.fadeOutIn(() => {}); this.waiting = { kind: 'fade' }; break;
      case 'warp': g.warpTo(a, b, c); this.waiting = { kind: 'fade' }; break;
      case 'name': g.askName(this.text(a || '請輸入名字')); this.waiting = { kind: 'name' }; break;
      case 'shop': g.openShop(a); this.waiting = { kind: 'shop' }; break;
      case 'ending': g.startEnding(); this.done = true; this.frames = []; break;
      case 'battle': {
        const ids = Array.isArray(a) ? a : [a];
        g.startEncounter(ids, b || {}, (result) => { this.vars.result = result; this.resume(); });
        this.waiting = { kind: 'battle' };
        break;
      }
      case 'sensor': {
        const params = { ...(b || {}) }, label = c ? this.text(c) : null;
        if (label) params.label = label;
        g.startChallenge(a, params, (ch) => {
          this.vars.result = ch.result; this.vars.grade = ch.grade;
          const min = params.min ?? 0;
          if (params.retry && ch.result < min) {
            frame.pc = idx;                                   // 重做這個指令
            g.showDialog('', this.text(params.fail || '再試一次！'));
            this.waiting = { kind: 'say' };
            return;
          }
          this.resume();
        });
        this.waiting = { kind: 'challenge' };
        break;
      }
      default: console.warn('[rpg script] 未知指令', op);
    }
  }
}

// 條件：flag、!flag、flag>=3、flag==abc、has:item、party:id、result>=0.5、gold>=8、lv>=5；可用 && 串接
export function evalCond(expr, game, vars = {}) {
  if (expr == null || expr === '' || expr === true) return true;
  if (expr === false) return false;
  return String(expr).split('&&').every((term) => evalTerm(term.trim(), game, vars));
}
function evalTerm(term, game, vars) {
  if (!term) return true;
  if (term.startsWith('!')) return !evalTerm(term.slice(1).trim(), game, vars);
  if (term.startsWith('has:')) return game.itemCount(term.slice(4)) > 0;
  if (term.startsWith('party:')) return !!game.world?.party.some((c) => c.id === term.slice(6));
  const m = term.match(/^([\w.]+)\s*(>=|<=|==|!=|>|<)\s*(.+)$/);
  if (!m) return truthy(lookup(term, game, vars));
  const lhs = lookup(m[1], game, vars), rhsRaw = m[3].trim();
  const rhsNum = Number(rhsRaw);
  const bothNum = rhsRaw !== '' && Number.isFinite(rhsNum) && Number.isFinite(Number(lhs ?? 0));
  const L = bothNum ? Number(lhs ?? 0) : String(lhs ?? ''), R = bothNum ? rhsNum : rhsRaw;
  switch (m[2]) {
    case '>=': return L >= R; case '<=': return L <= R; case '>': return L > R; case '<': return L < R;
    case '==': return L == R; case '!=': return L != R; // eslint-disable-line eqeqeq
  }
  return false;
}
function lookup(name, game, vars) {
  if (name in vars) return vars[name];
  const w = game.world;
  if (!w) return undefined;
  if (name === 'gold') return w.gold;
  if (name === 'lv') return w.party[0]?.lv;
  if (name === 'partySize') return w.party.length;
  return w.flags[name];
}
function truthy(v) { return !(v == null || v === 0 || v === '' || v === false || v === '0'); }
