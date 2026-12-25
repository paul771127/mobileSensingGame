// 《手機神槍手》音效：全部用 WebAudio 合成，不需要音檔。第一次使用者操作後呼叫 unlock()。
let ctx = null, noiseBuf = null;
export function unlock() {
  try {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
  } catch { /* 沒有音效也能玩 */ }
  return !!ctx;
}
export const ready = () => !!ctx && ctx.state === 'running';

function noise() {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const n = ctx.createBufferSource(); n.buffer = noiseBuf; return n;
}
function env(gain, t0, peak, dur) {
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
}
function burst({ at = 0, dur = 0.12, vol = 0.5, freq = 1800, type = 'lowpass', q = 0.7 }) {
  const t0 = ctx.currentTime + at, n = noise(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  env(g, t0, vol, dur);
  n.connect(f).connect(g).connect(ctx.destination); n.start(t0); n.stop(t0 + dur + 0.02);
}
function tone({ at = 0, dur = 0.12, vol = 0.3, from = 440, to = from, type = 'square' }) {
  const t0 = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(from, t0); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
  env(g, t0, vol, dur);
  o.connect(g).connect(ctx.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}

const SOUNDS = {
  shot() { burst({ dur: 0.16, vol: 0.7, freq: 2400 }); tone({ dur: 0.1, vol: 0.5, from: 220, to: 50, type: 'triangle' }); },
  empty() { burst({ dur: 0.03, vol: 0.35, freq: 3500, type: 'highpass' }); },
  reload() { burst({ dur: 0.04, vol: 0.4, freq: 2500, type: 'bandpass', q: 3 }); burst({ at: 0.16, dur: 0.06, vol: 0.5, freq: 1400, type: 'bandpass', q: 2 }); },
  magout() { burst({ dur: 0.05, vol: 0.35, freq: 900, type: 'bandpass', q: 2 }); },
  hit() { tone({ dur: 0.06, vol: 0.25, from: 900, to: 500 }); },
  kill() { tone({ dur: 0.09, vol: 0.25, from: 520, to: 780 }); tone({ at: 0.08, dur: 0.12, vol: 0.25, from: 780, to: 1040 }); },
  head() { tone({ dur: 0.07, vol: 0.28, from: 1040, to: 1300 }); tone({ at: 0.07, dur: 0.16, vol: 0.28, from: 1560, to: 1560 }); },
  hurt() { tone({ dur: 0.35, vol: 0.5, from: 160, to: 45, type: 'sawtooth' }); burst({ dur: 0.25, vol: 0.5, freq: 500 }); },
  wave() { tone({ dur: 0.12, vol: 0.2, from: 440 }); tone({ at: 0.13, dur: 0.12, vol: 0.2, from: 554 }); tone({ at: 0.26, dur: 0.22, vol: 0.2, from: 659 }); },
  zap() { tone({ dur: 0.18, vol: 0.3, from: 1400, to: 260, type: 'sawtooth' }); },                       // 敵人開火
  boom() { tone({ dur: 0.3, vol: 0.4, from: 300, to: 60, type: 'sawtooth' }); burst({ dur: 0.2, vol: 0.4, freq: 700 }); }, // 重砲
  lock() { tone({ dur: 0.05, vol: 0.16, from: 1250 }); tone({ at: 0.09, dur: 0.05, vol: 0.16, from: 1250 }); },      // 被鎖定
  whoosh() { burst({ dur: 0.22, vol: 0.4, freq: 1200, type: 'bandpass', q: 1.2 }); },                         // 子彈擦身而過
  over() { tone({ dur: 0.3, vol: 0.3, from: 392, to: 330, type: 'triangle' }); tone({ at: 0.3, dur: 0.6, vol: 0.3, from: 262, to: 131, type: 'triangle' }); },
};
let muted = false;
export const setMuted = (on) => { muted = !!on; };   // 劇情影片播放時：關掉原本的勝利音效，避免重複
export function play(name) {
  if (muted || !ready() || !SOUNDS[name]) return;
  try { SOUNDS[name](); } catch { /* ignore */ }
}
