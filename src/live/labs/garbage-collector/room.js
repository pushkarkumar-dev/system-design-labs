/* The picture of the garbage collector. The memory is a room: glass balls hang from the ceiling on threads, the program
   stands on the ceiling, garbage lies on the floor. Below runs a tape of time, red where the program stood still.
   board.js moves things from one picture to the next, this file draws them.

   picture({ size, balls, threads, people, room, tape, walk, quick, labels, marks }) gives a view for the board:
     balls    { k, x, y, r, paint 0..1, old, age, text, short, focus, hurt, note, fall, wait, enter, pop, sway: [phase, depth], press }
     threads  { from: key or [x, y] on the ceiling, to: key or [x, y] in the air, bend, focus, bad, name }
     people   { k, x, name, dim }
     room     { top, thick, floor, base, run: does the program work, state, used, places, cells: [key of the ball in each place], sweep: [[place, ms]], gap, legend: [[words, paint, stone]] }
     tape     { x, y, w, h, span, parts: [['work' | 'stop', looks]], ms, name, left: the name stands next to it }
     walk     [{ from, to, wait }]   the light of the collector, from ball to ball; wait in ms */
import { createStage } from '../../board.js';
import { EASE, FAIL, FONT, GOLD, INK, PAPER, SOFT, blend, clamp, lerp, rgba } from '../../ink.js';

const BLUE = [124, 188, 255], NIGHT = [13, 22, 32], POINT = [1e-4, 1e-4], some = (n, one) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`;

export function picture({ size, balls = [], threads = [], people = [], ...more }) {
  return {
    size, arc: false, ...more,
    bricks: [...people.map((p) => ({ k: p.k, at: [p.x, more.room.top], size: POINT, heat: 0, dim: p.dim, man: p, enter: p.enter })), ...balls.map((b) => ({ k: b.k, at: [b.x, b.y], size: POINT, heat: b.paint ?? 0, solid: b.old, focus: b.focus, hurt: b.hurt, enter: b.enter, from: b.from, ball: b }))],
    links: threads.map((t) => ({ k: t.name || `${t.from}>${t.to}`, from: `~${t.from}`, to: `~${t.to}`, thread: t })),
  };
}

/* one ball: a pearl of glass, or a stone when it is old, and the paint of the collector: 0 none, .5 grey, 1 black */
const GLASS = [[255, 255, 255, 1], [206, 226, 246, .94], [122, 160, 200, .9], [246, 251, 255, 1]], STONE = [[196, 201, 205, 1], [160, 167, 173, 1], [108, 116, 124, 1], [214, 219, 223, 1]], GREY = [[168, 178, 188, 1], [108, 119, 131, 1], [66, 76, 87, 1], [226, 233, 240, 1]], BLACK = [[74, 88, 102, 1], [15, 21, 28, 1], [4, 7, 11, 1], [244, 249, 253, 1]];
const four = (a, b, t) => a.map((v, i) => lerp(v, b[i], t)), mix = (a, b, t) => a.map((c, i) => four(c, b[i], t)), css = (c) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${c[3]})`, GRAIN = [[-.42, .2, .1], [.3, -.38, .08], [.46, .3, .12], [-.1, .56, .09], [-.52, -.3, .07], [.08, -.62, .06]];
function ball(g, x, y, R, { paint, stone, age, hurt = 0 }) {
  const base = mix(GLASS, STONE, Math.max(stone, age * .38)), [a, b, c, rim] = paint < .5 ? mix(base, GREY, paint * 2) : mix(GREY, BLACK, paint * 2 - 1); g.beginPath(); g.arc(x, y, R, 0, 7);
  if (R < 3.6) { g.fillStyle = css(b); g.fill(); return; }
  const f = g.createRadialGradient(x - R * .34, y - R * .4, R * .06, x, y, R); f.addColorStop(0, css(a)); f.addColorStop(.5, css(b)); f.addColorStop(1, css(c)); g.fillStyle = f; g.fill(); if (hurt > .02) { g.fillStyle = rgba(FAIL, .6 * hurt); g.fill(); }
  if (stone > .3 && paint < .6) { g.fillStyle = `rgba(70,78,86,${.5 * stone * (1 - paint)})`; for (const [u, v, r] of GRAIN) { g.beginPath(); g.arc(x + u * R, y + v * R, Math.max(.7, r * R), 0, 7); g.fill(); } }
  g.beginPath(); g.arc(x, y, R, 0, 7); g.lineWidth = clamp(R * .075, 1, 2.2); g.strokeStyle = css(rim); g.stroke(); const shine = (1 - .75 * stone) * lerp(.95, .55, paint); if (R > 6) { g.fillStyle = `rgba(255,255,255,${shine})`; g.beginPath(); g.ellipse(x - R * .4, y - R * .5, R * .23, R * .12, -.7, 0, 7); g.fill(); }
}

export function createRoom(canvas, o) {
  let last = 0, beat = 0, run = 1, long = null, mem = null, pops = []; const smooth = new WeakMap(), base = createStage(canvas, { ...o, under }), { pad } = base;

  /* ---------- a new picture ---------- */
  function set(view, how = {}) {
    const before = new Map(pad.all('b').filter((b) => !b.gone && b.it.ball).map((b) => [b.key, b])); base.set(view, how); const v = base.view, quiet = how.instant || pad.calm || !before.size;
    const sum = v.tape ? v.tape.parts.reduce((n, p) => n + p[1], 0) : 0; if (!long || quiet || v.quick || sum < long.b) long = { a: sum, b: sum, t: 0, ms: 1 }; else if (sum !== long.b) long = { a: long.b, b: sum, t: 0, ms: v.tape.ms || 500 };
    mem = { now: v.room.cells || [], was: (!quiet && mem?.now) || [], sweep: quiet ? [] : (v.room.sweep || []).map(([h, ms]) => [h, pad.time + ms / 1000]), gap: (v.room.gap || 60) / 1000 };
    if (quiet) { run = v.room.run ? 1 : 0; pops = []; return; }
    for (const b of pad.all('b')) { const it = b.it.ball; if (!it || b.gone) continue; const fresh = (f) => { const w = b.tw[f]; if (!w || w.seen) return null; w.seen = true; return w; }; if (it.fall) for (const f of ['x', 'y']) { const w = fresh(f); if (w) Object.assign(w, { ease: f === 'y' ? EASE.fall : EASE.out, ms: 560, t: -(it.wait || 0) }); } else if (it.wait) for (const f of ['heat', 'solid']) { const w = fresh(f); if (w) w.t = -it.wait; } }
    for (const w of v.walk || []) pad.spark('back', () => spot(w.from), () => spot(w.to), w.ms || 260, w.wait || 0, w.r || 12);
    /* what the sweep has deleted bursts, one after the other */
    let n = 0; const late = new Map(); for (const [k, b] of before) { const now = pad.get('b', k); if (now && !now.gone) continue; const wait = v.pops?.[k] ?? (v.quick ? 0 : 70 * n++); late.set(b.it.k, wait); if (now?.tw.a) now.tw.a = { a: 1, b: 0, t: -wait, ms: 90, ease: EASE.line }; pops.push({ at: pad.time + wait / 1000, b }); }
    for (const l of pad.all('l')) if (l.gone && l.tw.a && l.it.thread) { const w = Math.min(late.get(l.it.thread.to) ?? 1e9, late.get(l.it.thread.from) ?? 1e9); if (w < 1e9) { l.tw.a = { a: 1, b: 0, t: -w, ms: 90, ease: EASE.line }; l.late = true; } }
  }
  /* ---------- where things are, in pixels ---------- */
  let api = null; const unit = () => Math.min(api.U(1), api.V(1)), size = (b) => (b.it.ball.r || .3) * unit(), text = () => (pad.narrow ? 11.5 : Math.max(10.8, 13.5 * pad.k));
  function where(b) { const s = b.it.ball?.sway; if (!s || pad.calm) return [api.X(b.now.x), api.Y(b.now.y)]; const age = pad.time - b.born, w = Math.sin(beat * .9 + s[0]) * 1.6 + (age < 3 ? Math.sin(age * 5.2 - s[1] * .5) * 7 * Math.exp(-age * 1.5) : 0); return [api.X(b.now.x) + w * s[1] * pad.k, api.Y(b.now.y)]; }
  const spot = (ref) => { if (Array.isArray(ref)) return [api.X(ref[0]), api.Y(ref[1])]; const b = pad.get('b', ref); return b ? where(b) : [-99, -99]; };

  /* ---------- drawing ---------- */
  function under(a) {
    api = a; const v = a.view, r = v.room; if (!r) return; const dt = clamp(pad.time - last, 0, .1); last = pad.time; run = pad.calm ? +r.run : clamp(run + (r.run ? 1 : -1) * dt * 5, 0, 1); beat += dt * run; if (long && long.t < long.ms) long.t = pad.calm ? long.ms : Math.min(long.ms, long.t + dt * 1000);
    ceiling(r); floor(r); if (v.tape) tape(v.tape); const { g } = pad;
    for (const l of pad.all('l')) if (l.it.thread) thread(l); const list = pad.all('b').filter((b) => b.it.ball).sort((p, q) => p.now.y - q.now.y); for (const b of list) one(b); for (const b of pad.all('b')) if (b.it.man) person(b);
    pops = pops.filter((p) => { if (p.at > pad.time) return true; const [x, y] = where(p.b), R = size(p.b); pad.shatter(x - R, y - R, R * 2, R * 2, a.Y(r.floor)); pad.ring([x, y], R * 1.2, 0, 1); return false; }); g.globalAlpha = 1;
  }
  function ceiling(r) {
    const { g } = pad, x0 = 0, x1 = pad.W, y = api.Y(r.top), h = api.V(r.thick), dy = Math.min(10 * pad.k, y * .3), fs = text(), cold = 1 - run;
    const top = g.createLinearGradient(0, y - dy, 0, y); top.addColorStop(0, rgba(BLUE, .03)); top.addColorStop(1, rgba(blend(BLUE, [120, 130, 140], cold), .2)); g.fillStyle = top; g.fillRect(x0, y - dy, x1, dy); const f = g.createLinearGradient(0, y, 0, y + h); f.addColorStop(0, rgba(blend([40, 60, 80], [58, 38, 38], cold))); f.addColorStop(1, rgba(blend([18, 29, 40], [28, 20, 22], cold))); g.fillStyle = f; g.fillRect(x0, y, x1, h);
    g.fillStyle = rgba(blend(BLUE, FAIL, cold), .75); g.fillRect(x0, y - .8, x1, 1.8); if (run > .05) pad.current(() => { g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); }, run * .9, 2.2 * pad.k);
    const name = pad.narrow ? 'Program' : 'The program', w = pad.words(name, 10 * pad.k + 4, y + h * .5 + fs * .36, 700, fs, PAPER); if (r.state) pad.words(r.state, 10 * pad.k + 4 + w + 7 * pad.k, y + h * .5 + fs * .36, 600, fs * .96, cold > .5 ? '#FFB3A3' : SOFT);
    let lx = 10 * pad.k + 4; const ly = y * .42, lr = 7.5 * pad.k; for (const [t, paint, stone] of r.legend || []) { ball(g, lx + lr, ly, lr, { paint, stone, age: stone }); lx += lr * 2 + 6 * pad.k; lx += pad.words(t, lx, ly + fs * .36, 600, fs * .96, SOFT) + 16 * pad.k; }
  }
  function floor(r) {
    const { g } = pad, y = api.Y(r.floor), h = api.V(r.base), dy = Math.min(16 * pad.k, api.V(.32)), fs = text(), held = (i) => { const b = pad.get('b', mem.now[i] ?? mem.was[i]); return b && b.now.a >= .5 ? b : null; }, used = mem.now.length ? mem.now.reduce((n, _, i) => n + (held(i) ? 1 : 0), 0) : r.used, full = r.places && used / r.places > .92; g.beginPath(); g.moveTo(0, y); g.lineTo(pad.W, y); g.lineTo(pad.W, y - dy); g.lineTo(0, y - dy); g.closePath(); const t = g.createLinearGradient(0, y - dy, 0, y); t.addColorStop(0, rgba(BLUE, .02)); t.addColorStop(1, rgba(BLUE, .15)); g.fillStyle = t; g.fill();
    const f = g.createLinearGradient(0, y, 0, y + h); f.addColorStop(0, rgba([31, 47, 63])); f.addColorStop(1, rgba([16, 26, 36])); g.fillStyle = f; g.fillRect(0, y, pad.W, h); g.fillStyle = 'rgba(150,184,218,.5)'; g.fillRect(0, y - .8, pad.W, 1.6); if (!r.places) return;
    /* the memory: one small cell for each place */
    const base = y + h * .5 + fs * .36, x = 10 * pad.k + 4, w = pad.words('Memory', x, base, 700, fs, PAPER), said = `${used.toLocaleString('en-US')} of ${r.places.toLocaleString('en-US')} places`; pad.font(600, fs * .96); const w2 = g.measureText(said).width, from = x + w + 9 * pad.k, end = pad.W - x - w2 - 9 * pad.k, room = Math.min(end - from, r.places * 17 * pad.k), cell = room / r.places, hh = clamp(h * .42, 6, 15 * pad.k), yy = y + h * .5 - hh / 2;
    g.fillStyle = 'rgba(150,184,218,.16)'; if (cell < 3) { g.fillRect(from, yy, room, hh); g.fillStyle = rgba(full ? FAIL : BLUE, .85); g.fillRect(from, yy, room * clamp(used / r.places, 0, 1), hh); }
    else for (let i = 0; i < r.places; i++) {
      const b = held(i), px = from + i * cell, pw = Math.max(1, cell - Math.max(1, cell * .18)); g.fillStyle = 'rgba(150,184,218,.16)'; g.fillRect(px, yy, pw, hh); if (!b) continue; const c = b.now, p = c.heat; g.fillStyle = rgba(p > .5 ? blend([112, 124, 136], [13, 19, 26], p * 2 - 1) : blend(blend(full && !r.run ? FAIL : BLUE, [206, 216, 226], c.solid), [112, 124, 136], p * 2), .95); g.fillRect(px, yy, pw, hh); if (p > .6) { g.strokeStyle = `rgba(232,239,245,${p})`; g.lineWidth = 1; g.strokeRect(px + .5, yy + .5, pw - 1, hh - 1); }
    }
    /* the sweep: it looks at one place after the other */
    const here = cell < 3 ? null : mem.sweep.findLast(([, t]) => pad.time >= t); if (here && pad.time < here[1] + mem.gap * 1.6) { const px = from + here[0] * cell; g.strokeStyle = rgba(GOLD); g.lineWidth = 2; g.strokeRect(px - 1.5, yy - 3, Math.max(4, cell), hh + 6); }
    pad.words(said, from + room + 9 * pad.k, base, 600, fs * .96, full ? '#FFB3A3' : SOFT);
  }
  function tape(t) {
    const { g } = pad, x = api.X(t.x), y = api.Y(t.y), w = api.U(t.w), h = api.V(t.h), fs = text(), now = long ? lerp(long.a, long.b, EASE.ride(clamp(long.t / long.ms, 0, 1))) : 0, unit1 = w / t.span, shift = Math.max(0, now - t.span); g.save(); g.fillStyle = 'rgba(6,12,18,.7)'; g.beginPath(); g.roundRect(x - 3, y - 3, w + 6, h + 6, 4); g.fill();
    let at = 0, end = -99; for (const [kind, n] of t.parts) {
      const a = clamp(at - shift, 0, t.span), b = clamp(Math.min(at + n, now) - shift, 0, t.span); at += n; if (b <= a) continue; const px = x + a * unit1, pw = Math.max((b - a) * unit1, kind === 'stop' ? 1.6 : 0); g.fillStyle = kind === 'stop' ? rgba(FAIL, .95) : rgba(BLUE, .3); g.fillRect(px, y, pw, h);
      if (kind === 'stop' && b - a >= n - .5 && n >= (t.least ?? 0)) { const s = String(Math.round(n)); pad.font(700, fs); const tw = g.measureText(s).width; if (px + pw / 2 - tw / 2 > end + 5) { pad.words(s, px + pw / 2, y - 7 * pad.k, 700, fs, '#FFC3B6', 'center'); end = px + pw / 2 + tw / 2; } }
    }
    const nx = x + clamp(now - shift, 0, t.span) * unit1; g.fillStyle = PAPER; g.fillRect(nx - 1, y - 4, 2, h + 8); g.restore(); if (t.name) pad.words(t.name, t.left ? 10 * pad.k + 4 : x, t.left ? y + h / 2 + fs * .36 : y + h + fs * 1.35, 600, fs * .96, SOFT); if (t.key && !pad.narrow) { let kx = x + w; pad.font(600, fs * .96); for (const [c, s] of [[FAIL, 'stands still'], [BLUE, 'the program works']]) { kx -= g.measureText(s).width; pad.words(s, kx, y + h + fs * 1.35, 600, fs * .96, SOFT); kx -= 15 * pad.k; g.fillStyle = rgba(c, c === BLUE ? .5 : .95); g.fillRect(kx, y + h + fs * .62, 9 * pad.k, 9 * pad.k); kx -= 14 * pad.k; } }
  }
  function thread(l) {
    const t = l.it.thread, air = Array.isArray(t.to), b = air ? null : pad.get('b', t.to), a = Array.isArray(t.from) ? null : pad.get('b', t.from); if ((!b && !air) || (!a && !Array.isArray(t.from))) return; const { g } = pad, A = a ? where(a) : spot(t.from), B = b ? where(b) : spot(t.to), Ra = a ? size(a) : 0, Rb = b ? size(b) : 0, dx = B[0] - A[0], dy = B[1] - A[1], len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, al = l.now.a * Math.min(a ? a.now.a : 1, l.gone || !b ? 1 : b.now.a), k = pad.k; if (al < .02 || len < Ra + Rb + Math.min(9 * k, Rb)) return;
    const side = (t.bend || 0) * Math.min(len * .5, 46 * k), nx = -uy * side, ny = ux * side, P = [A[0] + ux * Ra + nx * .45, A[1] + uy * Ra + ny * .45], Q = [B[0] - ux * (Rb + 1) + nx * .45, B[1] - uy * (Rb + 1) + ny * .45], M = [(P[0] + Q[0]) / 2 + nx, (P[1] + Q[1]) / 2 + ny], big = Rb > 9, ink = t.focus ? rgba(GOLD, .95) : t.bad ? rgba(FAIL, .95) : 'rgba(196,217,238,.92)';
    const line = (from, to) => { g.beginPath(); for (let i = 0; i <= 8; i++) { const q = lerp(from, to, i / 8), u = 1 - q, x = u * u * P[0] + 2 * u * q * M[0] + q * q * Q[0], y = u * u * P[1] + 2 * u * q * M[1] + q * q * Q[1]; if (i) g.lineTo(x, y); else g.moveTo(x, y); } }, wide = clamp((big || t.bad ? 1.9 : 1.2) * k, 1, 3), draw = (from, to) => { line(from, to); g.lineWidth = wide * 2.6; g.strokeStyle = 'rgba(6,11,17,.6)'; g.stroke(); g.lineWidth = wide; g.strokeStyle = ink; g.stroke(); };
    g.save(); g.lineCap = 'round'; g.globalAlpha = l.gone ? 1 : al; if (!a) { g.beginPath(); g.arc(A[0], A[1] + 2.5 * k, 2.6 * k, 0, 7); g.lineWidth = 1.5 * k; g.strokeStyle = 'rgba(206,224,242,.95)'; g.stroke(); }
    /* a thread that was cut springs back to both ends */
    if (l.gone && b && !b.gone && !l.late) { g.globalAlpha = Math.min(1, al * 1.6); draw(0, .5 * al); draw(1 - .5 * al, 1); g.restore(); return; }
    draw(0, l.now.grow); if (air) { const r = 4.5 * k; g.beginPath(); g.moveTo(Q[0] - r, Q[1] - r); g.lineTo(Q[0] + r, Q[1] + r); g.moveTo(Q[0] + r, Q[1] - r); g.lineTo(Q[0] - r, Q[1] + r); g.lineWidth = 2.2 * k; g.stroke(); } else if (big && l.now.grow > .9) { const ex = Q[0] - M[0], ey = Q[1] - M[1], d = Math.atan2(ey, ex), r = clamp(5.2 * k, 4, 9); g.translate(Q[0], Q[1]); g.rotate(d); g.beginPath(); g.moveTo(1, 0); g.lineTo(-r * 1.5, -r * .8); g.lineTo(-r * 1.5, r * .8); g.closePath(); g.fillStyle = t.focus ? rgba(GOLD) : t.bad ? rgba(FAIL) : 'rgba(214,230,246,1)'; g.fill(); } g.restore();
  }
  function one(b) {
    const { g } = pad, c = b.now, it = b.it.ball, [x, y] = where(b), R = size(b), al = c.a * (1 - .6 * c.dim); if (al < .02 || x < -40 || x > pad.W + 40) return; let s = smooth.get(b); if (s === undefined) s = it.age ? 1 : 0; s = pad.calm ? +!!it.age : lerp(s, it.age ? 1 : 0, .12); smooth.set(b, s);
    g.globalAlpha = al; if (it.press !== undefined) { pad.hit(it.press, x - R, y - R, R * 2, R * 2); if (pad.hot === it.press) { g.beginPath(); g.arc(x, y, R + 4, 0, 7); g.lineWidth = 2; g.strokeStyle = PAPER; g.stroke(); } }
    ball(g, x, y, R, { paint: c.heat, stone: c.solid, hurt: c.hurt, age: s }); if (c.focus > .02) { g.beginPath(); g.arc(x, y, R + 2.5 * pad.k, 0, 7); g.lineWidth = clamp(2.8 * pad.k, 2, 4.4); g.strokeStyle = rgba(GOLD, c.focus); g.stroke(); }
    if (it.text && R > 9) { const [t, z] = pad.fit(it.text, it.short, R * (pad.narrow ? 1.92 : 1.74), clamp(R * .56, 10.8, 17 * pad.k), 700); if (t) { pad.font(700, z); g.textAlign = 'center'; if (c.heat > .28) { g.lineWidth = z * .24; g.lineJoin = 'round'; g.strokeStyle = 'rgba(6,11,17,.8)'; g.strokeText(t, x, y + z * .36); } g.fillStyle = c.heat > .28 ? '#fff' : INK; g.fillText(t, x, y + z * .36); } }
    /* the note of v1: a small collection has to look here too */
    if (it.note) { const z = Math.max(10.8, text() * .92); if (R > 9) pad.plate(pad.narrow ? 'note' : 'note: look here', x - R - 5 * pad.k, y - R * .1, z, 'rgb(255,198,40)', INK, 1); else { g.beginPath(); g.arc(x - R * .9, y - R * .9, Math.max(2.4, R * .5), 0, 7); g.fillStyle = rgba(GOLD); g.fill(); } } g.globalAlpha = 1;
  }
  function person(b) {
    const { g } = pad, c = b.now, it = b.it.man, s = clamp(unit() / 58, .55, 1.7) * (it.size || 1), x = api.X(c.x), y = api.Y(c.y) - 2, h = 26 * s, al = c.a * (1 - .5 * c.dim); if (al < .02) return; const body = blend([132, 162, 194], [92, 104, 116], (1 - run) * .7); g.save(); g.globalAlpha = al; g.translate(x, y); if (!pad.calm) g.rotate(Math.sin(pad.time * 1.25 * run + b.seed) * .04);
    g.fillStyle = rgba(body); g.beginPath(); g.moveTo(-9 * s, 0); g.quadraticCurveTo(-8 * s, -h + 5 * s, 0, -h + 3 * s); g.quadraticCurveTo(8 * s, -h + 5 * s, 9 * s, 0); g.ellipse(0, 0, 9 * s, 3.4 * s, 0, 0, Math.PI); g.closePath(); g.fill(); g.beginPath(); g.arc(0, -h - 3.5 * s, 6.8 * s, 0, 7); g.fillStyle = rgba(blend(body, [255, 255, 255], .25)); g.fill(); g.restore();
    if (it.name) { const z = text(); g.globalAlpha = c.a; pad.words(it.name, x, api.Y(api.view.room.top) + api.V(api.view.room.thick) * .5 + z * .36, 600, z * .96, '#E3E8EC', 'center', FONT); } g.globalAlpha = 1;
  }
  return Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(base), set: { value: set, enumerable: true }, still: { get: () => base.still && !pops.length && (!long || long.t >= long.ms), enumerable: true } });
}
export { some };
