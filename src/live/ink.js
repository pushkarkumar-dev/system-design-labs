/* The drawing kit of the lab pages: colours, letters, light, and one picture that turns into the next. Every engine
   (floors.js for the log, board.js with charts.js for all others) draws with the same hand. Most of it was first written for floors.js;
   light and colours come from the System Design stage (pushkar1005.github.io, system-design/src/live/stage.js), the idea
   of tweening one picture into the next from dsa-assets/run/scene.js there.

   const pad = createPad(canvas, { calm, layout, draw });
     layout(pad)  the size has changed: work out where things stand (pad.W, pad.H in CSS pixels, pad.k scale, pad.narrow phone)
     draw(pad)    paint one frame: the pad has cleared it already
   An engine's set(view) calls pad.begin(), pad.item(...) for every thing in the view, then pad.end(). Things are found
   again by their key, so whatever changed moves to its new place by itself, and whatever is missing fades out. */

export const PAPER = '#ECEEEF', INK = '#15202B', YELLOW = '#FFC628', SOFT = '#B4BEC8', DIM = '#A9B4BF', PINK = '#F3D6CF', BLOOD = '#51150A', SHADE = '#24313E';
export const FONT = 'Archivo, system-ui, sans-serif', MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace';
/* light: blue asks, white answers, red fails. SET: colours for kinds of things, on the night background */
export const ASK = [124, 188, 255], BACK = [226, 238, 248], FAIL = [255, 122, 102], GOOD = [150, 226, 170], GOLD = [255, 198, 40];
export const SET = [[143, 196, 255], [255, 185, 138], [168, 224, 176], [214, 184, 255], [255, 224, 138], [140, 222, 220]];
export const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rgba = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`, blend = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
/* glide: from place to place. out: arrives softly. fall: drops, jumps once. ride: steady, like a lift. pop: a little too far, then back */
export const EASE = {
  glide: (t) => (t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2), out: (t) => 1 - (1 - t) ** 3, ride: (t) => .55 * t + .45 * t * t * (3 - 2 * t), line: (t) => t,
  fall: (t) => { const a = .72; if (t < a) return (t / a) ** 2; const q = (t - a) / (1 - a); return 1 - .16 * q * (1 - q); }, pop: (t) => { const c = 1.9; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; },
};
function dot(c) { const s = document.createElement('canvas'); s.width = s.height = 64; const g = s.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, rgba(blend(c, [255, 255, 255], .55), 1)); r.addColorStop(.2, rgba(c, .9)); r.addColorStop(.45, rgba(c, .28)); r.addColorStop(1, rgba(c, 0)); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return s; }

export function createPad(canvas, { calm = false, layout = () => {}, draw }) {
  const g = canvas.getContext('2d'), glow = { ask: dot(ASK), back: dot(BACK), fail: dot(FAIL), gold: dot(GOLD) }, live = new Map();
  let W = 0, H = 0, D = 1, k = 1, narrow = false, time = 0, raf = 0, last = 0, want = false, vis = true, dirty = true, shake = 0, onframe = null, quick = calm, seen = new Set();
  let lights = [], shards = [], bits = [], rings = [], hits = [], hot = null, touch = null;

  /* ---------- size ---------- */
  function resize() {
    const r = canvas.getBoundingClientRect(); if (!r.width || !r.height) return; W = r.width; H = r.height; D = Math.min(2, devicePixelRatio || 1); canvas.width = Math.round(W * D); canvas.height = Math.round(H * D);
    narrow = W < 560; k = narrow ? clamp(H / 330, .72, 1) : clamp(Math.min(H / 440, W / 860), .72, 2.1); layout(pad); dirty = true; if (!raf) paint();
  }

  /* ---------- things that move: each has numbers `now` that run to `to` ---------- */
  function put(o, name, to, how = ['glide', 320], instant = quick) {
    if (o.to[name] === to) return; o.to[name] = to; if (instant || o.now[name] === undefined) { o.now[name] = to; delete o.tw[name]; return; }
    const [ease, ms, wait = 0] = how; o.tw[name] = { a: o.now[name], b: to, t: -wait, ms: Math.max(1, ms), ease: EASE[ease] };
  }
  /* begin(instant): a new picture comes. item(type, key, it, fields, how, enter): one thing in it. `fields` are numbers;
     `how` says for each field [ease, ms, wait] (how.all: for the rest); `enter` gives the first value of a field when the thing is new, for example
     { a: 0 } to fade in. Returns [o, fresh]: o.now holds the numbers to draw with, o.it the thing itself.
     end(leave): what was not named any more goes: leave(o) may start its own farewell and return true */
  function begin(instant = false) { quick = instant || calm; seen = new Set(); return !quick; }
  function item(type, key, it, fields, how = {}, enter = {}) {
    const id = type + key; seen.add(id); let o = live.get(id); const fresh = !o || o.gone; if (!o) { o = { type, key, id, now: {}, to: {}, tw: {}, seed: Math.random() * 9, born: time }; live.set(id, o); } o.it = it; o.gone = false;
    for (const f in fields) { if (fresh && !quick && f in enter && o.now[f] === undefined) o.now[f] = enter[f]; put(o, f, fields[f], how[f] || how.all); } return [o, fresh];
  }
  function end(leave = null) {
    for (const [id, o] of live) if (!seen.has(id) && !o.gone) { if (quick) { live.delete(id); continue; } o.gone = true; if (!leave?.(o)) put(o, 'a', 0, ['out', 220]); if (!Object.keys(o.tw).length) live.delete(id); } dirty = true;
  }

  /* ---------- light, splinters, dust. Places are [x, y] in pixels, or a function that gives them, for things that move ---------- */
  const place = (p) => (typeof p === 'function' ? p() : p);
  const spark = (kind, from, to, ms = 420, wait = 0, r = 13) => { if (!calm) lights.push({ kind, from, to, t: -wait, ms, r }); };
  const ring = (at, r = 26, wait = 0, flat = .3) => { if (!calm) rings.push({ at, r, t: -wait / 1000, flat }); };
  function shatter(x, y, w, h, ground = y + 60) { if (calm || shards.length > 700) return; const n = clamp(Math.round(w / 6), 3, 16); for (let i = 0; i < n; i++) { const a = Math.random() * 6.3, q = 30 + Math.random() * 90; shards.push({ x: x + Math.random() * w, y: y + Math.random() * h, vx: Math.cos(a) * q * k, vy: (Math.sin(a) * q * .7 - 70) * k, r: (2.4 + Math.random() * 5.5 * Math.min(1, w / 60)) * k, s: Math.random() * 6, w: (Math.random() - .5) * 14, t: 0, long: .75 + Math.random() * .6, ground, p: Math.random() * 6 }); } }
  function burst(x, y, n = 14) { if (calm) return; for (let i = 0; i < n; i++) { const a = .25 + Math.random() * 2.7, q = 60 + Math.random() * 170; bits.push({ x, y, vx: Math.cos(a) * q * k, vy: Math.sin(a) * q * k, g: 260, t: 0, long: .22 + Math.random() * .35, spark: 1 }); } }
  function dust(x, y, w) { if (calm) return; const n = clamp(Math.round(w / 12), 3, 9); for (let i = 0; i < n; i++) { const side = i % 2 ? 1 : -1; bits.push({ x: x + (side > 0 ? w : 0) - side * Math.random() * w * .3, y: y - 1, vx: side * (18 + Math.random() * 46) * k, vy: -(6 + Math.random() * 22) * k, g: 30, t: 0, long: .35 + Math.random() * .35, r: (1.1 + Math.random() * 1.7) * k }); } }

  /* ---------- drawing ---------- */
  const font = (w, s, f = FONT) => { g.font = `${w} ${s}px ${f}`; }, path = (...p) => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
  /* words on the picture always have a dark edge, and never a glow. Not smaller than 10.5 pixels */
  function words(t, x, y, w, s, color = PAPER, align = 'left', f = FONT) { font(w, s, f); g.textAlign = align; g.lineJoin = 'round'; g.lineWidth = s * .24; g.strokeStyle = 'rgba(6,11,17,.85)'; g.strokeText(t, x, y); g.fillStyle = color; g.fillText(t, x, y); return g.measureText(t).width; }
  /* a word on a small plate. anchor: 0 its left edge is at x, .5 its middle, 1 its right edge */
  function plate(t, x, y, s, back = PAPER, front = INK, anchor = .5) { font(700, s); const w = g.measureText(t).width + s * .95, h = s * 1.5; g.fillStyle = back; g.beginPath(); g.roundRect(x - w * anchor, y - h / 2, w, h, s * .3); g.fill(); g.fillStyle = front; g.textAlign = 'center'; g.fillText(t, x - w * anchor + w / 2, y + s * .36); return w; }
  /* as much of a text as fits: the size shrinks down to 10.5, then the short form, then nothing */
  function fit(t, short, room, s, w = 700, f = FONT) { font(w, s, f); let tw = g.measureText(t).width; if (tw <= room) return [t, s]; if (s * room / tw >= 10.5) return [t, s * room / tw]; if (!short) return [null, s]; tw = g.measureText(short).width; return tw <= room ? [short, s] : s * room / tw >= 10.5 ? [short, s * room / tw] : [null, s]; }
  const light = (kind, x, y, r, a = 1) => { g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = a; g.drawImage(glow[kind], x - r, y - r, r * 2, r * 2); g.restore(); };
  /* small lights that run along a line for as long as something flows. line() makes the path */
  function current(line, a = .9, w = 2, color = '200,228,255', speed = 62) { if (a < .04) return; g.save(); g.lineCap = 'round'; g.lineWidth = w; g.strokeStyle = typeof color === 'string' ? `rgba(${color},${a})` : color; g.setLineDash([9 * k, 37 * k]); g.lineDashOffset = -time * speed * k; line(); g.stroke(); g.restore(); }
  function check(x, y, r, back = PAPER, front = INK) { g.fillStyle = back; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.strokeStyle = front; g.lineWidth = r * .28; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(x - r * .42, y + r * .02); g.lineTo(x - r * .1, y + r * .34); g.lineTo(x + r * .46, y - r * .34); g.stroke(); g.lineCap = 'butt'; }
  function cross(x, y, r, back = PINK, front = BLOOD) { g.fillStyle = back; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.strokeStyle = front; g.lineWidth = r * .28; g.lineCap = 'round'; g.beginPath(); for (const s of [1, -1]) { g.moveTo(x - r * .36, y - r * .36 * s); g.lineTo(x + r * .36, y + r * .36 * s); } g.stroke(); g.lineCap = 'butt'; }

  /* something that can be pressed: call it while drawing. The frame decides what may be pressed right now. pad.hot is under the mouse */
  const hit = (what, x, y, w, h) => { hits.push({ what, x, y, w, h }); };
  const under = (e) => { if (!touch) return null; const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; for (let i = hits.length - 1; i >= 0; i--) { const h = hits[i], px = Math.max(0, (32 - h.w) / 2), py = Math.max(0, (32 - h.h) / 2); if (x >= h.x - px && x <= h.x + h.w + px && y >= h.y - py && y <= h.y + h.h + py && touch.can(h.what)) return h.what; } return null; };
  const warm = (what) => { if (what === hot) return; hot = what; canvas.style.cursor = what === null ? '' : 'pointer'; dirty = true; };
  const move = (e) => warm(under(e)), away = () => warm(null), click = (e) => { const what = under(e); if (what === null) return; warm(null); touch.press(what); };
  canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerleave', away); canvas.addEventListener('click', click);

  function effects() {
    g.globalCompositeOperation = 'lighter'; for (const r of rings) { if (r.t < 0) continue; const [x, y] = place(r.at), q = r.t / .45; g.globalAlpha = (1 - q) * .55; g.strokeStyle = 'rgba(170,214,255,1)'; g.lineWidth = 1.6; g.beginPath(); g.ellipse(x, y, r.r * (.6 + q * .7), r.r * (.6 + q * .7) * r.flat, 0, 0, 7); g.stroke(); } g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    for (const s of shards) { const a = clamp((s.long - s.t) / s.long * 1.5, 0, 1), shine = .55 + .45 * Math.sin(s.t * 18 + s.p); g.save(); g.translate(s.x, s.y); g.rotate(s.s); g.beginPath(); g.moveTo(-s.r, -s.r * .5); g.lineTo(s.r, -s.r * .2); g.lineTo(-s.r * .2, s.r); g.closePath(); g.fillStyle = `rgba(${lerp(110, 225, shine) | 0},${lerp(175, 242, shine) | 0},255,${a * .8})`; g.fill(); g.lineWidth = .8; g.strokeStyle = `rgba(230,244,255,${a * .9})`; g.stroke(); g.restore(); }
    for (const b of bits) { const a = 1 - b.t / b.long; if (b.spark) { g.strokeStyle = `rgba(255,232,170,${a})`; g.lineWidth = 1.7 * k; g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(b.x - b.vx * .035, b.y - b.vy * .035); g.stroke(); } else { g.fillStyle = `rgba(206,222,236,${a * .55})`; g.beginPath(); g.arc(b.x, b.y, b.r * (1 + b.t), 0, 7); g.fill(); } }
  }
  /* a light with its tail: it runs along the straight line, or along `via(t)` when the way is a curve */
  function flying() {
    g.globalCompositeOperation = 'lighter'; for (const l of lights) { if (l.t < 0) continue; const a = place(l.from), b = typeof l.to === 'function' && l.to.length ? null : place(l.to); for (let i = 0; i < 9; i++) { const p = l.t / l.ms - i * .032; if (p < 0) break; const e = l.kind === 'ask' ? p * p * .6 + p * .4 : EASE.glide(Math.min(1, p)), [x, y] = b ? [lerp(a[0], b[0], e), lerp(a[1], b[1], e)] : l.to(Math.min(1, e)), r = l.r * k * (1 - i * .08); g.globalAlpha = (1 - i / 9) * .95 * (p > 1 ? 0 : 1); g.drawImage(glow[l.kind], x - r, y - r, r * 2, r * 2); } } g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  }
  function paint() {
    if (!W) return; hits = []; g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H); g.globalAlpha = 1; if (shake > .02) g.translate(Math.sin(time * 70) * shake * 3 * k, Math.cos(time * 61) * shake * 1.4 * k);
    g.fillStyle = 'rgba(130,160,190,.11)'; const st = 34 * Math.max(.8, k); for (let y = st * .6; y < H; y += st) for (let x = st * .4; x < W; x += st) g.fillRect(x, y, 1.2, 1.2);
    draw(pad); effects(); flying();
  }

  /* ---------- the clock ---------- */
  function tick(t) {
    raf = requestAnimationFrame(tick); const dt = Math.min(.05, (t - last) / 1000 || .016); last = t; if (!(want && vis)) return; onframe?.(dt); if (!calm) time += dt; shake = shake < .02 ? 0 : shake * Math.exp(-dt * 7);
    for (const [id, o] of live) { for (const f in o.tw) { const w = o.tw[f]; w.t += dt * 1000; if (w.t < 0) continue; if (w.t >= w.ms) { o.now[f] = w.b; delete o.tw[f]; } else o.now[f] = lerp(w.a, w.b, w.ease(w.t / w.ms)); dirty = true; } if (o.gone && !Object.keys(o.tw).length) live.delete(id); }
    for (const l of lights) l.t += dt * 1000; lights = lights.filter((l) => l.t < l.ms * 1.2); for (const r of rings) r.t += dt; rings = rings.filter((r) => r.t < .45);
    for (const s of shards) { s.t += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 620 * k * dt; s.s += s.w * dt; if (s.y > s.ground - 2 && s.vy > 0) { s.y = s.ground - 2; s.vy *= -.34; s.vx *= .6; s.w *= .5; } } shards = shards.filter((s) => s.t < s.long);
    for (const b of bits) { b.t += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.vy += b.g * k * dt; } bits = bits.filter((b) => b.t < b.long);
    if (!calm || dirty) { paint(); dirty = false; }
  }
  const eye = new ResizeObserver(resize); eye.observe(canvas); const sight = new IntersectionObserver((l) => { vis = l.at(-1).isIntersecting; }, { rootMargin: '40px' }); sight.observe(canvas);

  const pad = {
    g, calm, glow, put, begin, item, end, spark, ring, shatter, burst, dust, font, path, words, plate, fit, light, current, check, cross, hit,
    jolt(v = 1) { if (!calm) shake = Math.max(shake, v); }, redraw() { dirty = true; }, get(type, key) { return live.get(type + key); }, all(type) { return [...live.values()].filter((o) => o.type === type); },
    get W() { return W; }, get H() { return H; }, get k() { return k; }, get narrow() { return narrow; }, get time() { return time; }, get hot() { return hot; },
    /* what every stage gives to the frame */
    stage: {
      resize, start() { want = true; if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }, stop() { want = false; }, each(fn) { onframe = fn; }, onpress(t) { touch = t; },
      destroy() { cancelAnimationFrame(raf); raf = 0; eye.disconnect(); sight.disconnect(); canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerleave', away); canvas.removeEventListener('click', click); },
      get still() { return !lights.length && ![...live.values()].some((o) => Object.keys(o.tw).length); }, get room() { return { W, H, k, narrow }; },
    },
  };
  return pad;
}
