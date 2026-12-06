// 感測器挑戰：戰鬥出招、劇情關卡共用的「用手機做一個動作」小遊戲。
// 輸入事件由 game.js 轉進來：gest（刺 / 揮 / 舉 / 搖）、mic（音量、音高）、head（朝向）、still（靜止度）、spin（轉動角度）、btn、move。
// 結果 result 為 0..1，grade 為 perfect / good / ok / miss。

export const CHALLENGES = {
  thrust: { label: '向前刺！', hint: '圓圈縮到最小的瞬間，手機向前短推', dur: 2.4, hitAt: 1.6, btn: '刺！', gest: 'thrust' },
  swing:  { label: '橫向揮砍！', hint: '圓圈縮到最小的瞬間，手機往側邊揮', dur: 2.4, hitAt: 1.6, btn: '揮！', gest: 'swing' },
  raise:  { label: '舉起手機格擋！', hint: '敵人攻擊落下前，手腕把手機往上抬', dur: 1.3, btn: '擋！', gest: 'raise' },
  dodge:  { label: '往{dir}傾斜閃開！', hint: '敵人攻擊落下前，把手機往指定方向傾', dur: 1.3, btn: '閃！' },
  shout:  { label: '大聲喊！', hint: '對著手機麥克風喊，越大聲越強', dur: 2.0, mic: true, btn: '喊（備援）' },
  chant:  { label: '持續哼唱…', hint: '對著麥克風持續發聲，中斷會扣分', dur: 3.0, mic: true, btn: '唱（備援）' },
  blow:   { label: '對著麥克風吹氣…', hint: '持續吹氣，吹得越久越穩越好', dur: 2.5, mic: true, btn: '吹（備援）' },
  pitch:  { label: '發出高音～', hint: '聲音越高越好', dur: 2.0, mic: true, btn: '唱（備援）' },
  spin:   { label: '轉動手機！', hint: '像轉方向盤一樣原地轉手機，轉越多圈越強', dur: 2.0, target: 540, btn: '轉！' },
  aim:    { label: '轉身對準目標', hint: '轉動身體，讓手機正對畫面上的箭頭方向，按 A 確認', dur: 3.5, tol: 45 },
  shake:  { label: '用力搖！', hint: '上下用力搖手機', dur: 2.0, target: 10, btn: '搖！' },
  steady: { label: '保持不動…', hint: '把手機拿穩，完全靜止', dur: 2.5 },
  tiltseq:{ label: '跟著箭頭傾斜', hint: '依序把手機往箭頭方向傾斜', dur: 4.0 },
  mash:   { label: '連按 A！', hint: '快速連按 A 鍵', dur: 2.0, target: 12 },
};
const DIR_TEXT = { left: '左', right: '右', up: '前', down: '後' };

export class Challenge {
  constructor(kind, params = {}, now = 0) {
    const def = CHALLENGES[kind];
    if (!def) throw new Error(`未知的挑戰 ${kind}`);
    this.kind = kind; this.def = def; this.params = params;
    this.t0 = now; this.t = 0;
    this.dur = params.seconds ?? params.dur ?? def.dur;
    this.hitAt = def.hitAt != null ? Math.min(def.hitAt, this.dur - 0.5) : null;
    this.target = params.target ?? params.count ?? def.target ?? 1;
    this.dir = params.dir || 'left';
    this.seq = params.seq || ['up', 'left', 'down', 'right'];
    this.seqIdx = 0; this.neutral = true;
    this.count = 0; this.value = 0; this.peak = 0; this.acc = 0; this.activeT = 0; this.sampleT = 0;
    this.lastLevel = 0; this.lastPitch = null; this.heading = 0; this.aimHold = 0;
    this.still = 1; this.stillSamples = 0; this.stillSum = 0;
    this.done = false; this.result = null; this.grade = null; this.hits = [];
    if (kind === 'thrust' || kind === 'swing') { if (this.target > 1) { this.dur = params.seconds ?? 8; this.hitAt = null; } }
    this.targetDeg = params.deg ?? 0;
    this.tol = params.tol ?? def.tol ?? 45;
    this.label = (params.label || def.label).replace('{dir}', DIR_TEXT[this.dir] || this.dir);
  }

  update(dt) {
    if (this.done) return;
    this.t += dt;
    const k = this.kind;
    if (k === 'chant' || k === 'blow' || k === 'pitch') {
      const th = k === 'blow' ? 0.12 : 0.22;
      let ok = this.lastLevel >= th && this.t - this.sampleT < 0.4;
      if (k === 'pitch') ok = ok && this.lastPitch != null && this.lastPitch >= (this.params.min_hz ?? 250);
      if (ok) this.activeT += dt;
      this.value = Math.min(1, this.activeT / (this.dur * 0.8));
    } else if (k === 'steady') {
      this.value = this.stillSamples ? this.stillSum / this.stillSamples : 1;
    } else if (k === 'aim') {
      const err = angleDiff(this.heading, this.targetDeg);
      if (Math.abs(err) < 8) { this.aimHold += dt; if (this.aimHold > 0.5) return this.finish(1); } else this.aimHold = 0;
      this.value = Math.max(0, 1 - Math.abs(err) / this.tol);
    }
    if (this.t >= this.dur) this.timeout();
  }

  timeout() {
    const k = this.kind;
    switch (k) {
      case 'thrust': case 'swing': this.finish(this.target > 1 ? this.count / this.target : 0); break;
      case 'raise': case 'dodge': this.finish(0); break;
      case 'shout': this.finish(Math.min(1, this.peak * 1.15)); break;
      case 'chant': case 'blow': case 'pitch': this.finish(Math.min(1, this.activeT / (this.dur * 0.8))); break;
      case 'spin': this.finish(Math.min(1, this.acc / this.target)); break;
      case 'aim': this.finish(Math.max(0, 1 - Math.abs(angleDiff(this.heading, this.targetDeg)) / this.tol)); break;
      case 'shake': case 'mash': this.finish(Math.min(1, this.count / this.target)); break;
      case 'steady': this.finish(this.stillSamples ? this.stillSum / this.stillSamples : 0.5); break;
      case 'tiltseq': this.finish(this.seqIdx / this.seq.length); break;
      default: this.finish(0);
    }
  }

  // 回傳 true 表示事件被這個挑戰吃掉
  input(ev) {
    if (this.done) return false;
    const k = this.kind;
    switch (ev.type) {
      case 'gest': {
        const v = clamp(Number(ev.v) || 0.5, 0, 1);
        if ((k === 'thrust' || k === 'swing') && (ev.kind === this.def.gest || ev.kind === 'thrust' || ev.kind === 'swing')) {
          // 同類手勢都接受（手機分不準刺 / 揮時不懲罰），但不同種類力道打八折
          const same = ev.kind === this.def.gest ? 1 : 0.8;
          if (this.target > 1) { this.count++; this.hits.push(this.t); if (this.count >= this.target) this.finish(1); return true; }
          const timing = this.hitAt == null ? 1 : Math.max(0, 1 - Math.abs(this.t - this.hitAt) / 0.5);
          this.finish(clamp((0.5 * timing + 0.5 * (0.35 + 0.65 * v)) * same, 0, 1), { timing, v });
          return true;
        }
        if (k === 'raise' && (ev.kind === 'raise' || ev.kind === 'jump')) { this.finish(1, { v }); return true; }
        if (k === 'shake' && ev.kind === 'shake') { this.count++; this.value = Math.min(1, this.count / this.target); if (this.count >= this.target) this.finish(1); return true; }
        if (k === 'spin' && ev.kind === 'spin') { this.acc += Math.abs(Number(ev.deg) || 0); this.value = Math.min(1, this.acc / this.target); if (this.acc >= this.target) this.finish(1); return true; }
        return false;
      }
      case 'spin': if (k === 'spin') { this.acc += Math.abs(Number(ev.deg) || 0); this.value = Math.min(1, this.acc / this.target); if (this.acc >= this.target) this.finish(1); return true; } return false;
      case 'mic': {
        if (!this.def.mic) return false;
        const level = clamp(Number(ev.level) || 0, 0, 1);
        this.lastLevel = level; this.lastPitch = ev.pitch == null ? null : Number(ev.pitch); this.sampleT = this.t;
        if (k === 'shout') { if (level > this.peak) this.peak = level; this.value = level; if (this.peak >= 0.97) this.finish(1); }
        return true;
      }
      case 'head': this.heading = Number(ev.deg) || 0; return k === 'aim';
      case 'still': {
        const s = clamp(Number(ev.v) ?? 1, 0, 1);
        this.still = s;
        if (k === 'steady' && this.t > 0.3) { this.stillSum += s; this.stillSamples++; }
        return k === 'steady';
      }
      case 'btn': {
        if (!ev.down) return false;
        if ((k === 'thrust' || k === 'swing') && ev.k === 'A') return this.input({ type: 'gest', kind: this.def.gest, v: 0.75 });   // 按鍵攻擊模式
        if (k === 'mash' && ev.k === 'A') { this.count++; this.value = Math.min(1, this.count / this.target); if (this.count >= this.target) this.finish(1); return true; }
        if (k === 'aim' && ev.k === 'A') { this.finish(Math.max(0, 1 - Math.abs(angleDiff(this.heading, this.targetDeg)) / this.tol)); return true; }
        return false;
      }
      case 'move': {
        const x = Number(ev.x) || 0, y = Number(ev.y) || 0;
        const mag = Math.hypot(x, y);
        const dir = Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'down' : 'up');
        if (k === 'dodge') { if (mag > 0.55 && dir === this.dir) { this.finish(1); return true; } return false; }
        if (k === 'tiltseq') {
          if (mag < 0.3) { this.neutral = true; return true; }
          if (this.neutral && mag > 0.6) {
            this.neutral = false;
            if (dir === this.seq[this.seqIdx]) { this.seqIdx++; this.value = this.seqIdx / this.seq.length; if (this.seqIdx >= this.seq.length) this.finish(1); }
          }
          return true;
        }
        if (k === 'steady' && this.t > 0.3) { this.stillSum += Math.max(0, 1 - mag * 2); this.stillSamples++; return true; }
        return false;
      }
    }
    return false;
  }

  finish(result, extra = {}) {
    if (this.done) return;
    this.done = true;
    this.result = clamp(result, 0, 1);
    this.grade = this.result >= 0.85 ? 'perfect' : this.result >= 0.5 ? 'good' : this.result >= 0.2 ? 'ok' : 'miss';
    this.extra = extra;
  }

  view() {
    return {
      kind: this.kind, label: this.label, hint: this.params.hint || this.def.hint, btn: this.def.btn || null, mic: !!this.def.mic,
      t: r2(this.t), dur: this.dur, hitAt: this.hitAt, value: r2(this.value), count: this.count, target: this.target,
      dir: this.kind === 'dodge' ? this.dir : null, seq: this.kind === 'tiltseq' ? this.seq : null, seqIdx: this.seqIdx,
      targetDeg: this.kind === 'aim' ? this.targetDeg : null, heading: this.kind === 'aim' ? r2(this.heading) : null,
      done: this.done, result: this.result == null ? null : r2(this.result), grade: this.grade,
    };
  }
}

export function angleDiff(a, b) { let d = (a - b) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return d; }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function r2(v) { return Math.round(v * 100) / 100; }
