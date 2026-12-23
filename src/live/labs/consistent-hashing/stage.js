/* What only this lab draws: the clock of v0, the ring of v1 to v3, the lights that run along it, and the magnifying glass
   in the middle. Columns, carts and the database are board.js. A place on the ring is a number from 0 to 1, clockwise
   from the top.

   view.ring   { c, r, arcs: [[k, from, to, tone, band]], hours, marks: [[place, short name, tone]], plates, trail, bare, two }
   view.walks  [{ k, way: [['mid'], ['round', from, to], ['to', key]], kind, ms, wait, t }]   lights; with t (0..1) under traffic
   view.loupe  { at: [x, y], w, pos, from, to, marks: [[place, short name, tone, skip]], upto }
   view.press  [{ what, at, size, tone }]   columns that can be pressed */
import { createStage as board } from '../../board.js';
import { EASE, FAIL, INK, PAPER, SHADE, SOFT, blend, clamp, lerp, rgba } from '../../ink.js';

const NIGHT = [9, 17, 27], WHITE = [255, 255, 255], angle = (p) => (p - .25) * Math.PI * 2;
/* one quiet colour for each server */
export const TONES = [[122, 178, 255], [255, 180, 118], [150, 216, 150], [203, 168, 255], [108, 214, 212], [255, 156, 196], [214, 206, 160]];

export function createStage(canvas, o = {}) {
  let snap = true, seen = new Set(), last = null, dead = []; const nums = new Map(), runs = new Map();

  /* a number on its way to a new value. `how` is only asked when the value has changed: (old) => [ms, wait] */
  function going(pad, key, to, how, enter = to) {
    seen.add(key); let q = nums.get(key); if (!q) nums.set(key, q = { a: enter, b: enter, t: 0, ms: 1 }); if (snap || pad.calm) { q.a = q.b = to; return to; }
    const now = () => { const p = (pad.time - q.t) * 1000 / q.ms; return p <= 0 ? q.a : p >= 1 ? q.b : lerp(q.a, q.b, EASE.glide(p)); }, v = now(); if (q.b !== to) { const [ms, wait = 0] = how(v); q.a = v; q.b = to; q.ms = ms; q.t = pad.time + wait / 1000; } return now();
  }
  const moving = (pad, key) => { const q = nums.get(key); return !!q && (pad.time - q.t) * 1000 < q.ms; };

  function under(api) {
    const { g, pad, X, Y, U, view, words, plate, fs } = api, ring = view.ring; seen = new Set(); if (!ring || ring.none) { snap = false; last = view; return; } const k = pad.k, x = X(ring.c[0]), y = Y(ring.c[1]), R = U(ring.r), W = U(ring.band), deep = clamp(W * .3, 3, 14);
    const stroke = (rad, w, color, a = 0, b = Math.PI * 2, dy = 0) => { g.beginPath(); g.arc(x, y + dy, rad, a, b); g.lineWidth = w; g.strokeStyle = color; g.stroke(); }; g.lineCap = 'butt';
    /* a plate as thick as a coin */
    stroke(R, W + 9 * k, 'rgba(3,7,11,.4)', 0, 7, deep + 4 * k); stroke(R, W + 2, '#0A131C', 0, 7, deep); stroke(R, W + 2, '#1A2938', 0, 7, deep * .45); stroke(R, W + 2, '#16222F');
    const W2 = U(ring.two ? .15 : 0), R2 = R - W / 2 - U(.05) - W2 / 2; if (W2) { stroke(R2, W2 + 2, '#0A131C', 0, 7, deep * .7); stroke(R2, W2 + 2, '#16222F'); }
    /* the pieces. A new one opens backwards from its server, over the piece it takes from. What a dead server had stays dark until the next one covers it */
    const fresh = last && last !== view && !snap; if (fresh && last.ring && last.ring.arcs !== ring.arcs && !ring.clock) { const now = new Set(ring.arcs.map((a) => a[0])); dead = [...dead.filter((d) => pad.time - d.t < 1.7), ...last.ring.arcs.filter((a) => !now.has(a[0])).map((a) => ({ a, t: pad.time }))]; } last = view; if (snap) dead = [];
    const late = [], piece = (from, to, tone, band, dim) => { const C = tone === null ? [70, 88, 106] : TONES[tone]; g.beginPath(); g.arc(x, y, band ? R2 : R, angle(from) - .0012, angle(to) + .0012); g.lineWidth = band ? W2 : W; g.strokeStyle = rgba(blend(NIGHT, C, dim ? .16 : .66)); g.stroke(); };
    for (const { a, t } of dead) if (pad.time - t < 1.7) piece(a[1], a[2], a[3], a[4], true);
    for (const [id, from, to, tone, band] of ring.arcs) {
      const wave = ring.arcs.length > 40 ? to * 700 : 0, isNew = !nums.has('f' + id), t = going(pad, 't' + id, to, () => [720, 0], ring.clock ? 1 : to), f = going(pad, 'f' + id, from, (old) => (ring.clock ? [720] : from < old ? [isNew ? 620 : 760, wave] : [1, 760 + wave]), ring.clock ? 1 : to);
      if (moving(pad, 'f' + id)) late.push([f, t, tone, band]); else if (t > f) piece(f, t, tone, band);
    }
    late.forEach((l) => l[1] - l[0] > .00002 && piece(...l))
    /* light from above, and the two edges */
    const shine = g.createLinearGradient(0, y - R, 0, y + R); shine.addColorStop(0, 'rgba(255,255,255,.2)'); shine.addColorStop(.5, 'rgba(255,255,255,.02)'); shine.addColorStop(1, 'rgba(0,0,0,.22)'); stroke(R, W, shine); stroke(R + W / 2, 1.2, 'rgba(226,238,248,.42)'); stroke(R - W / 2, 1.2, 'rgba(226,238,248,.2)'); if (W2) stroke(R2 - W2 / 2, 1.1, 'rgba(226,238,248,.24)');

    const at = (p, rad) => [x + Math.cos(angle(p)) * rad, y + Math.sin(angle(p)) * rad], bar = (p, a, b, w, color) => { const [x1, y1] = at(p, a), [x2, y2] = at(p, b); g.lineWidth = w; g.strokeStyle = color; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
    if (ring.clock) {
      /* the hours: every server has one, all of the same size */
      const n = ring.hours; for (let i = 0; i < n; i++) { const p = going(pad, 'h' + i, i / n, () => [720], 1), mid = going(pad, 'm' + i, (i + .5) / n, () => [720], 1); bar(p, R - W / 2 - 1, R + W / 2 + 1, 2 * k, '#0B1118'); const z = Math.max(11, fs), [hx, hy] = at(mid, R - W / 2 - z * .95); words(String(i), hx, hy + z * .36, 700, z, '#DCE5ED', 'center'); }
    } else if (ring.bare) {
      /* four billion places: only the start has a name */
      for (let i = 0; i < 60; i++) bar(i / 60, R + W / 2 - (i % 15 ? W * .3 : W * .62), R + W / 2, i % 15 ? 1 : 1.8, 'rgba(180,206,232,.5)');
    }
    if (!ring.clock) { bar(0, R + W * .5, R + W * .82, 1.6, 'rgba(180,206,232,.7)'); const z = Math.max(11, fs * .9), [zx, zy] = at(0, R - W / 2 - (W2 ? W2 + U(.05) : 0)); words('0', zx, zy + z * 1.2, 600, z, SOFT, 'center'); }
    /* where the servers stand. On a phone the plates are on the ring, because the middle has no room for them */
    const few = ring.marks.length <= 24, put = [], plates = []; if (few || ring.lines) for (const [p, name, tone] of ring.marks) { if (!few && !ring.lines.endsWith(name)) continue;
      const s = going(pad, 'n' + p, 1, () => [420], 0), w = few ? 3 * k : 1; bar(p, R - W / 2 - (few ? U(.13) * s : 0), lerp(R - W / 2, R + W / 2 + (few ? 2 * k : U(.1)), s), few ? w : 1.6 * k, few ? PAPER : rgba(blend(TONES[tone], WHITE, .35))); if (!few || !ring.plates) continue;
      const z = Math.max(11, fs * .92), top = pad.narrow ? R : R - W / 2 - U(.17) - z * .95; let px, py, free = false; for (let row = 0; row < (pad.narrow ? 2 : 3) && !free; row++) { [px, py] = at(p, top - row * z * 1.75); free = !put.some(([qx, qy]) => Math.abs(qx - px) < z * 2.15 && Math.abs(qy - py) < z * 1.6); } if (!free) continue; put.push([px, py]); plates.push([name, px, py, z, tone, s]);
    }
    /* the way of one cart, from its place to its server */
    if (ring.trail) { const { from, to, ms = 900, wait = 0, soft } = ring.trail, e = going(pad, 'trail' + ring.trail.k, to, () => [ms, wait], from), wide = clamp(W * .26, 3, 8); if (e - from > .0004) { g.lineCap = 'round'; for (const [w, c] of [[wide + 3, 'rgba(6,11,17,.75)'], [wide, soft ? '#DCE8F2' : '#FFC628']]) { g.beginPath(); g.arc(x, y, R, angle(from), angle(e)); g.lineWidth = w; g.strokeStyle = c; g.stroke(); } g.lineCap = 'butt'; const [ax, ay] = at(e, R), d = angle(e) + Math.PI / 2, s = wide * 1.7; g.save(); g.translate(ax, ay); g.rotate(d); g.beginPath(); g.moveTo(s * 1.25, 0); g.lineTo(-s * .5, -s); g.lineTo(-s * .5, s); g.closePath(); g.fillStyle = soft ? '#DCE8F2' : '#FFC628'; g.strokeStyle = 'rgba(6,11,17,.75)'; g.lineWidth = 1.6; g.stroke(); g.fill(); g.restore(); } }
    for (const [name, px, py, z, tone, s] of plates) { g.globalAlpha = clamp(s, 0, 1); plate(name, px, py, z, rgba(blend(TONES[tone], WHITE, .3)), INK); g.globalAlpha = 1; }
    if (view.loupe) loupe(api, at, R - W / 2 - (W2 ? W2 + U(.05) : 0));
    for (const p of view.press || []) { const w = U(p.size[0]), h = api.V(p.size[1]), px = X(p.at[0]), py = Y(p.at[1]); pad.hit(p.what, px, py, w, h); if (pad.hot === p.what) { g.fillStyle = 'rgba(255,122,102,.16)'; g.strokeStyle = rgba(FAIL, .9); g.lineWidth = 2 * k; g.beginPath(); g.roundRect(px - 3 * k, py - 3 * k, w + 6 * k, h + 6 * k, 8 * k); g.fill(); g.stroke(); } }
    for (const key of nums.keys()) if (!seen.has(key)) nums.delete(key); snap = false;
  }

  /* a small piece of the ring, made larger: the marks after one cart */
  function loupe(api, at, rim) {
    const { g, pad, X, Y, U, view, plate, fs } = api, l = view.loupe, k = pad.k, w = U(l.w), h = U(.3), x = X(l.at[0]) - w / 2, y = Y(l.at[1]), s = going(pad, 'loupe' + l.k, 1, () => [420], 0), to = (p) => x + clamp((p - l.from) / (l.to - l.from), 0, 1) * w, a = clamp(s, 0, 1); g.save(); g.globalAlpha = a;
    const [px, py] = at(l.pos, rim); g.beginPath(); g.moveTo(px, py); g.lineTo(x, y); g.lineTo(x + w, y); g.closePath(); g.fillStyle = 'rgba(170,214,255,.07)'; g.fill(); g.strokeStyle = 'rgba(170,214,255,.3)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(px, py); g.lineTo(x + w, y); g.stroke();
    g.fillStyle = 'rgba(3,7,11,.6)'; g.fillRect(x - 2, y + 4 * k, w + 4, h); let left = l.from; for (const [p, , tone] of [...l.marks, [l.to, '', l.end]]) { const e = Math.min(p, l.to); g.fillStyle = rgba(blend(NIGHT, TONES[tone], .66)); g.fillRect(to(left), y, to(e) - to(left) + .5, h); left = e; } g.strokeStyle = 'rgba(226,238,248,.5)'; g.lineWidth = 1.2; g.strokeRect(x, y, w, h);
    const z = Math.max(10.6, fs * .86), named = []; for (const [p, , , skip] of l.marks) { g.fillStyle = skip ? 'rgba(236,238,239,.6)' : PAPER; g.fillRect(to(p) - 1.4 * k, y - 3 * k, 2.8 * k, h + 8 * k); }
    for (const [p, name, tone, skip] of [...l.marks].sort((q, r) => q[3] - r[3])) { const wide = z * 2.05; let lx = to(p); for (const q of named) if (!skip && Math.abs(q - lx) < wide) lx = q + wide; if (named.some((q) => Math.abs(q - lx) < wide) || (skip && lx > x + w + 14 * k)) continue; named.push(lx); g.globalAlpha = a * (skip ? .5 : 1); plate(name, lx, y + h + 8 * k + z * .8, z, skip ? SHADE : rgba(blend(TONES[tone], WHITE, .3)), skip ? '#C9D2DA' : INK); g.globalAlpha = a; }
    const me = to(l.pos), end = going(pad, 'way' + l.k, l.upto ?? l.pos, () => [l.ms || 700, l.wait ?? 250], l.pos), ex = to(end), cy = y + h / 2; if (ex - me > 2) { g.lineCap = 'round'; for (const [lw, c] of [[7 * k, 'rgba(6,11,17,.75)'], [4 * k, '#FFC628']]) { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.moveTo(me, cy); g.lineTo(ex - 3 * k, cy); g.stroke(); } g.lineCap = 'butt'; g.fillStyle = '#FFC628'; g.beginPath(); g.moveTo(ex + 1.5 * k, cy); g.lineTo(ex - 6.5 * k, cy - 5.5 * k); g.lineTo(ex - 6.5 * k, cy + 5.5 * k); g.closePath(); g.fill(); }
    g.fillStyle = '#FFC628'; g.beginPath(); g.moveTo(me, y - 1); g.lineTo(me - 5 * k, y - 8 * k); g.lineTo(me + 5 * k, y - 8 * k); g.closePath(); g.fill(); g.fillRect(me - 1.3 * k, y, 2.6 * k, h); g.restore();
  }

  /* ---------- lights: from the middle to the ring, along it, and across to a column ---------- */
  function route(api, way) {
    const { X, Y, U, view, where } = api, { c, r } = view.ring, x = X(c[0]), y = Y(c[1]), R = U(r), legs = []; let pen = null; const line = (b) => { if (pen) { const a = pen, len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len > 1) legs.push([len, (t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]]); } pen = b; };
    for (const [what, a, b] of way) { if (what === 'mid') line([x, y - U(.1)]); else if (what === 'round') { const on = (p) => [x + Math.cos(angle(p)) * R, y + Math.sin(angle(p)) * R]; line(on(a)); if (b - a > .0005) legs.push([(b - a) * Math.PI * 2 * R * .7, (t) => on(lerp(a, b, t))]); pen = on(b); } else { const q = where(a); if (q) line([q.x + q.w / 2, q.y + q.h / 2]); } }
    const all = legs.reduce((n, l) => n + l[0], 0); return all ? { all, at(t) { let d = clamp(t, 0, 1) * all; for (const [len, f] of legs) { if (d <= len) return f(d / len); d -= len; } return legs.at(-1)[1](1); } } : null;
  }
  function over(api) {
    const { pad, view, fs, plate } = api, now = new Set(); if (!view.ring) return; const size = clamp(12 * pad.k, 8, 22);
    for (const l of view.walks || []) {
      let p = l.t; if (p === undefined) { now.add(l.k); if (!runs.has(l.k)) runs.set(l.k, pad.time); if (pad.calm) continue; p = ((pad.time - runs.get(l.k)) * 1000 - (l.wait || 0)) / (l.ms || 900); if (p >= 1.12) continue; } if (p <= 0) continue;
      const way = route(api, l.way); if (!way) continue; const ease = l.t === undefined ? EASE.ride(clamp(p, 0, 1)) : p, tail = 34 * pad.k / way.all; for (let i = 0; i < 8; i++) { const q = ease - i * tail / 5; if (q < 0) break; const [px, py] = way.at(q); pad.light(l.kind || 'ask', px, py, size * (1 - i * .08), (1 - i / 8) * (p > 1 ? clamp(1 - (p - 1) * 9, 0, 1) : 1)); }
      if (l.text && p < 1) { const [px, py] = way.at(ease); plate(l.text, px, py - size * 1.25, Math.max(10.6, fs * .9), l.kind === 'fail' ? '#F3D6CF' : SHADE, l.kind === 'fail' ? '#51150A' : '#E3E8EC'); }
    }
    for (const id of runs.keys()) if (!now.has(id)) runs.delete(id);
  }

  const stage = board(canvas, { ...o, under, over }), set = stage.set; stage.set = (view, how) => { if (how?.instant) { snap = true; runs.clear(); } set(view, how); }; return stage;
}
