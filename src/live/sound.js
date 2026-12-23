/* Copied from pushkar1005.github.io, dsa-assets/run/sound.js. Its key in the browser's storage is shared: sound stays on or off from site to site.
   Made in the browser: no files. Off until someone asks for them.
   step(v, kind)  a soft mallet note, v 0..1 from low to high        yes() no() win()   answers
   hit()          a cache had it        off() add()  a box switched off, a copy added        hum(level)  0..1, a system in trouble
   note([i, ...], { vol, long })  short notes of your own (home/sound.js) */
const KEY = 'study-sound', SCALE = [0, 2, 4, 7, 9], LOW = 196;
const freq = (i) => LOW * 2 ** ((SCALE[((i % 5) + 5) % 5] + 12 * Math.floor(i / 5)) / 12);

export function createSound() {
  let on = false, ctx = null, out = null, room = null, drone = null, last = 0, hums = 0;
  try { on = localStorage.getItem(KEY) === '1'; } catch { /* private window */ }

  function wake() {
    if (!on) return; if (ctx) { if (ctx.state === 'suspended' && !document.hidden) ctx.resume(); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return; ctx = new A();
    const squeeze = ctx.createDynamicsCompressor(); squeeze.threshold.value = -20; squeeze.ratio.value = 5; squeeze.connect(ctx.destination);
    out = ctx.createGain(); out.gain.value = .9; out.connect(squeeze);
    const n = Math.floor(ctx.sampleRate * 1.1), b = ctx.createBuffer(2, n, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let s = 0; for (let i = 0; i < n; i++) { s += ((Math.random() * 2 - 1) - s) * .35; d[i] = s * (1 - i / n) ** 3.2; } }
    room = ctx.createConvolver(); room.buffer = b; const wet = ctx.createGain(); wet.gain.value = .5; room.connect(wet).connect(out);
  }
  const live = () => on && ctx && ctx.state === 'running' && !document.hidden;

  function tone(f, { at = 0, vol = .2, long = .5, type = 'sine', bend = 0, send = .3 } = {}) {
    const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(), s = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (bend) o.frequency.exponentialRampToValueAtTime(f * bend, t + long * .8);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .005); g.gain.exponentialRampToValueAtTime(.0004, t + long); s.gain.value = send; o.connect(g); g.connect(out); g.connect(s).connect(room); o.start(t); o.stop(t + long + .03); o.onended = () => { g.disconnect(); s.disconnect(); };
  }
  const mallet = (i, o = {}) => { const f = freq(i), vol = o.vol ?? .2, long = o.long ?? .55; tone(f, { ...o, vol, long }); tone(f * 4, { ...o, vol: vol * .16, long: long * .28, send: .1 }); };
  const free = (gap = .045) => { if (!live() || ctx.currentTime - last < gap) return false; last = ctx.currentTime; return true; };

  const api = {
    get on() { return on; },
    toggle() {
      on = !on; try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* private window */ }
      if (on) { wake(); const hi = () => { if (live()) { mallet(5, { vol: .16 }); mallet(8, { at: .1, vol: .16 }); } }; if (ctx) ctx.resume().then(hi); } else { api.hum(0); if (ctx) ctx.suspend(); }
      return on;
    },
    step(v = .3, kind = 'plain') { if (free()) mallet(Math.round(Math.max(0, Math.min(1, v)) * 14), kind === 'soft' ? { vol: .07, long: .3 } : kind === 'bright' ? { vol: .24, long: .85, send: .5 } : { vol: .16 }); },
    hit() { if (free()) { mallet(12, { vol: .12, long: .3 }); mallet(15, { at: .06, vol: .16, long: .6, send: .5 }); } },
    yes() { if (live()) { last = ctx.currentTime; mallet(7, { vol: .17 }); mallet(10, { at: .09, vol: .2, long: .7 }); } },
    no() { if (live()) { last = ctx.currentTime; tone(freq(2), { vol: .16, long: .3, type: 'triangle' }); tone(freq(0), { at: .12, vol: .16, long: .45, type: 'triangle' }); } },
    win() { if (live()) { last = ctx.currentTime + .3; [5, 7, 9, 12].forEach((n, i) => mallet(n, { at: i * .085, vol: .17, long: .9, send: .5 })); } },
    off() { if (live()) { last = ctx.currentTime; tone(210, { vol: .24, long: .42, type: 'triangle', bend: .4 }); } },
    add() { if (live()) { last = ctx.currentTime; mallet(4, { vol: .14, long: .3 }); mallet(6, { at: .07, vol: .16, long: .4 }); } },
    hum(level) {
      const v = Math.max(0, Math.min(1, level || 0)); if (Math.abs(v - hums) < .01 && (v > 0) === !!drone) return; hums = v;
      if (!v || !live()) { if (drone) { const d = drone; drone = null; d.g.gain.setTargetAtTime(0, ctx.currentTime, .12); d.o.forEach((o) => o.stop(ctx.currentTime + .9)); } if (!v) hums = 0; else hums = -1; return; }
      if (!drone) { const g = ctx.createGain(), f = ctx.createBiquadFilter(); f.type = 'lowpass'; g.gain.value = 0; f.connect(g).connect(out); drone = { g, f, o: [98, 98.9, 147.4].map((h) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = h; o.connect(f); o.start(); return o; }) }; }
      drone.g.gain.setTargetAtTime(.01 + v * .028, ctx.currentTime, .25); drone.f.frequency.setTargetAtTime(200 + v * 420, ctx.currentTime, .3);
    },
    note(list, o = {}) { if (free(.03)) list.forEach((i, k) => mallet(i, { ...o, at: k * .1 })); },
    quiet() { api.hum(0); },
    destroy() { api.hum(0); removeEventListener('pointerdown', wake); removeEventListener('keydown', wake); document.removeEventListener('visibilitychange', seen); if (ctx) { const c = ctx; ctx = null; setTimeout(() => c.close(), 400); } },
    /* for tests: what has been made so far */
    get state() { return ctx ? ctx.state : 'none'; },
  };
  const seen = () => { if (!ctx) return; if (document.hidden) ctx.suspend(); else wake(); };
  addEventListener('pointerdown', wake); addEventListener('keydown', wake); document.addEventListener('visibilitychange', seen);
  return api;
}
