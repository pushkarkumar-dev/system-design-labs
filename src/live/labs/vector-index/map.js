/* The stage of this lab alone: a map of meaning. Every text is a small light on it, texts about the same thing stand in
   one crowd, and a question is a yellow pin that falls onto the map. When a version needs several floors, the map tips
   back and the floors rise out of it. One picture is a plain object:

     wide      how much of the map is seen (1.9 is all of it)      tilt: 0 from above, 1 tipped back
     floors    { k, lev, look: 'map' | 'glass' | 'stone', name, ids, at, topic, code, snap, lit, base, links, cells, grid }
                 at: places of all texts, topic: the topic of each (its number by six, when missing), code: where their codes stand, snap: 1 when they stand on their codes, ids: who is on
                 this floor (all, when missing), lit: a Set of bright ones, links: [from, to, from, to …]
                 cells: { centres, open }, grid: { xs, ys }
     pins      { k, f, at, text, short, hover, post }               a question. hover: still in the air. post: seen up to this floor
     fans      { k, f, at, ids, ms, keep }                          distances that are measured from one place, one after the other
     walks     { k, path: [{ f, id, looked, side }], upto, ms }     a light that goes from text to text. 2: it stands on the third one,
                                                                    2.5: it has looked around from there
     falls     { k, from, to, ids, ms }                             from the codes of these texts down to their whole vectors
     marks     { k, f, at, text, tone, ring, from, side }           a text that was found or missed, with the way from the question
     routes    { k, f, from, to, words }                            first to the right column, then to the right row
     count     { value, text, bad, ms }                             the big number in the corner
     topics    [{ name, at }]                                       names and ground of the crowds */
import { ASK, BLOOD, EASE, FAIL, GOLD, INK, PAPER, PINK, SET, SHADE, SOFT, YELLOW, blend, clamp, createPad, lerp, rgba } from '../../ink.js';

const NIGHT = [11, 20, 30], WHITE = [255, 255, 255], LEAN = .34, TAG = { ok: [PAPER, INK], bad: [PINK, BLOOD], gold: [YELLOW, INK], dark: [SHADE, '#E3E8EC'] };
const TONES = [SET[1], SET[0], SET[2], SET[4], SET[5], SET[3], [232, 226, 218]], tone = (topic) => TONES[topic];

export function createStage(canvas, { calm = false } = {}) {
  let view = null, geo = null, fs = 13, boxes = [], clock = 0;
  const pad = createPad(canvas, { calm, layout: () => { if (view) set(view, { instant: true }); }, draw }), { g, words, plate } = pad;

  /* ---------- a new picture ---------- */
  function set(next, { instant = false, fx = true } = {}) {
    const first = !view; view = next; const show = pad.begin(instant || first) && fx, q = !!next.quick, soon = ['out', q ? 140 : 280], go = ['glide', q ? 420 : 1100];
    pad.item('cam', '', next, { w: next.wide ?? 1.9, tilt: next.tilt ?? 0, n: next.floors.length, deep: next.deep ?? .42, low: next.floors.some((f) => f.look === 'stone') ? 1 : 0 }, { all: go });
    for (const f of next.floors) {
      const [o, fresh] = pad.item('f', f.k, f, { lev: f.lev ?? 0, a: 1, snap: f.snap ?? 0, links: f.links ? 1 : 0, cells: f.cells ? 1 : 0, grid: f.grid ? 1 : 0 }, { all: go, a: ['out', 420], snap: ['line', 1100], links: ['line', q ? 200 : 900], cells: soon, grid: soon }, { a: 0, lev: 0, snap: f.from ?? f.snap ?? 0, links: 0, cells: 0, grid: 0 });
      const n = f.at.length; if (fresh || !show || !o.lum) { o.lum = Array.from({ length: n }, (_, i) => aim(f, i)); o.born = null; o.count = n; } else if (n > o.count) { o.born ||= new Map(); for (let i = o.count; i < n; i++) { o.born.set(i, pad.time + (i - o.count) * (n - o.count > 40 ? .004 : .03)); o.lum[i] = 1; } o.count = n; } else if (n < o.count) { o.lum.length = n; o.count = n; o.born = null; }
      if (!show) o.lum = o.lum.map((_, i) => aim(f, i)); if (f.links) o.net = f.links; if (f.grid) o.net2 = f.grid;
      (f.cells?.centres || []).forEach((c, i) => pad.item('c', f.k + ':' + i, f.cells, { x: c[0], y: c[1], a: 1, open: f.cells.open?.includes(i) ? 1 : 0 }, { all: ['glide', f.cells.ms || 720], a: soon, open: ['out', q ? 160 : 380] }, { a: 0, y: c[1] - (q ? 0 : .25) }));
    }
    for (const p of next.pins || []) { const [o, fresh] = pad.item('p', p.k, p, { x: p.at[0], y: p.at[1], a: 1, up: p.hover ? .4 : 0, soft: p.soft ? 1 : 0, post: p.post ?? 0 }, { all: ['glide', 420], up: [p.hover ? 'out' : 'fall', q ? 260 : 460], a: ['out', q ? 100 : 160], soft: soon }, { up: 1, a: 0, post: 0 }); if ((fresh || o.air) && !p.hover && show) pad.ring(() => P(p.at[0], p.at[1], lev(p.f)), (q ? 15 : 24) * pad.k, q ? 190 : 330, .5); o.air = !!p.hover; }
    for (const f of next.fans || []) pad.item('r', f.k, f, { p: 1, a: 1 }, { p: ['line', f.ms || clamp(f.ids.length * 9, 300, 1800), f.wait || 0], a: soon }, { p: 0, a: 1 });
    for (const w of next.walks || []) { const old = pad.get('w', w.k), to = w.upto ?? w.path.length - .5, from = old && !old.gone ? old.to.p : 0; pad.item('w', w.k, w, { p: to, a: 1 }, { p: ['line', w.ms || clamp((to - from) * (q ? 70 : 330), 120, 3200)], a: soon }, { p: 0, a: 1 }); }
    for (const m of next.marks || []) pad.item('m', m.k, m, { x: m.at[0], y: m.at[1], a: 1, big: 1 }, { all: ['glide', 420, m.wait || 0], a: ['out', 160, m.wait || 0], big: ['pop', q ? 200 : 340, m.wait || 0] }, { a: 0, big: 0 });
    for (const f of next.falls || []) pad.item('v', f.k, f, { p: 1, a: 1 }, { p: ['line', f.ms || 1100], a: soon }, { p: 0, a: 1 });
    for (const r of next.routes || []) pad.item('o', r.k, r, { p: 1, a: 1 }, { p: ['glide', 900], a: soon }, { p: 0, a: 1 });
    for (const t of next.topics || []) pad.item('t', t.name, t, { a: 1, x: t.at[0], y: t.at[1] }, { all: soon, a: ['out', 600] }, { a: 0 });
    /* another thing is counted now: it starts at 0 */
    const was = pad.get('n', ''); if (next.count && was && was.it.text !== next.count.text && show) { was.now.v = 0; was.to.v = null; delete was.tw.v; }
    if (next.count) pad.item('n', '', next.count, { v: next.count.value, a: 1 }, { v: ['line', next.count.ms || (q ? 200 : 420)], a: soon }, { v: 0, a: 0 });
    pad.end(); if (next.jolt && show) pad.jolt(next.jolt);
  }
  /* how bright a text wants to be: 1 was looked at, .6 nothing is going on, less in the dark */
  const aim = (f, i) => (!f.lit ? f.base ?? .62 : f.lit.has(i) ? 1 : f.base ?? .2), lev = (k) => pad.get('f', k)?.now.lev ?? 0;

  /* ---------- where things are ---------- */
  function frame() {
    const c = pad.get('cam', '').now, k = pad.k, small = pad.narrow, mx = small ? 8 : 18 * k, top = small ? 20 : 26 * k, low = (small ? 20 : 26 * k) + c.low * 13 * k, W = pad.W - 2 * mx, H = pad.H - top - low, n = Math.max(1, c.n - 1), q = c.deep;
    const sf = Math.min(W / c.w, H), st = Math.min((W - (small ? 0 : 50 * k)) / (c.w + LEAN), H / (q * (1 + .5 * n))), gap = Math.min((H - q * st) / n, q * st * 1.12), all = q * st + gap * n;
    fs = small ? clamp(12 * k, 11, 13) : clamp(13.6 * k, 11.5, 25); geo = { t: c.tilt, w: c.w, sf, fx: (pad.W - sf * c.w) / 2, fy: top + (H - sf) / 2, st, tx: (pad.W - st * (c.w + LEAN)) / 2 + (small ? 0 : 14 * k), base: top + (H + all) / 2, q, gap, r: clamp(lerp(sf, st, c.tilt) / 461 * 3.5, 1.9, 6.2) };
  }
  const P = (x, y, l = 0) => { const s = geo, t = s.t; return [lerp(s.fx + x * s.sf, s.tx + x * s.st + (1 - y) * LEAN * s.st, t), lerp(s.fy + y * s.sf, s.base - (1 - y) * s.q * s.st - l * s.gap, t)]; };
  const path = (l, list) => { g.beginPath(); list.forEach((p, i) => { const [x, y] = P(p[0], p[1], l); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.closePath(); };
  /* a text on its floor: at its own place, on its code, or on the way between the two */
  function spot(o, i) { const f = o.it, a = f.at[i], s = o.now.snap; if (!a || !s || !f.code) return a; const b = f.code[i], t = EASE.glide(clamp(s * 1.7 - a[0] / 2.6 * .7, 0, 1)); return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]; }
  /* the part of the map that is closer to centre i than to any other: half of the map is cut away for each other centre */
  function cell(list, i) { let poly = [[0, 0], [geo.w, 0], [geo.w, 1], [0, 1]]; const a = list[i].now; for (let j = 0; j < list.length; j++) { if (j === i) continue; const b = list[j].now, nx = b.x - a.x, ny = b.y - a.y, d = (b.x * b.x + b.y * b.y - a.x * a.x - a.y * a.y) / 2, side = (p) => p[0] * nx + p[1] * ny - d, out = []; for (let k = 0; k < poly.length; k++) { const p = poly[k], q = poly[(k + 1) % poly.length], u = side(p), v = side(q); if (u <= 0) out.push(p); if ((u < 0 && v > 0) || (u > 0 && v < 0)) { const t = u / (u - v); out.push([lerp(p[0], q[0], t), lerp(p[1], q[1], t)]); } } poly = out; if (!poly.length) break; } return poly; }

  /* ---------- drawing ---------- */
  function ground(o) {
    const f = o.it, l = o.now.lev, a = o.now.a, w = geo.w, look = f.look || 'map', box = [[-.012, -.02], [w + .012, -.02], [w + .012, 1.02], [-.012, 1.02]], glass = look === 'glass'; g.globalAlpha = a;
    if (look === 'stone') { const d = 11 * pad.k * geo.t, A = P(-.012, 1.02, l), B = P(w + .012, 1.02, l), C = P(w + .012, -.02, l); g.fillStyle = 'rgba(92,108,122,.95)'; g.fillRect(A[0], A[1], B[0] - A[0], d); g.beginPath(); g.moveTo(B[0], B[1]); g.lineTo(C[0], C[1]); g.lineTo(C[0], C[1] + d); g.lineTo(B[0], B[1] + d); g.closePath(); g.fillStyle = 'rgba(66,79,92,.95)'; g.fill(); }
    path(l, box); g.fillStyle = look === 'stone' ? 'rgba(58,72,86,.96)' : glass ? 'rgba(26,48,70,.62)' : 'rgba(9,17,26,.62)'; g.fill(); g.lineWidth = glass ? 1.4 * pad.k : 1.1; g.strokeStyle = look === 'stone' ? 'rgba(214,224,233,.6)' : glass ? 'rgba(140,196,244,.6)' : 'rgba(140,180,220,.3)'; g.stroke();
    if (l < .02 || geo.t < .5 || f.land) for (const t of pad.all('t')) { const [x, y] = [t.now.x, t.now.y], T = tone(t.it.tone ?? view.topics?.indexOf(t.it) ?? 0); g.globalAlpha = a * t.now.a; for (const r of [.27, .2, .125]) { g.beginPath(); for (let i = 0; i <= 28; i++) { const an = i / 28 * 6.2832, z = r * (1 + .09 * Math.sin(an * 3 + x * 9) + .05 * Math.sin(an * 5 + y * 7)), [px, py] = P(clamp(x + Math.cos(an) * z, 0, w), clamp(y + Math.sin(an) * z, 0, 1), l); if (i) g.lineTo(px, py); else g.moveTo(px, py); } g.closePath(); g.fillStyle = rgba(T, .05); g.fill(); g.strokeStyle = rgba(T, .1); g.lineWidth = 1; g.stroke(); } } g.globalAlpha = a;
  }
  function borders(o) {
    const list = pad.all('c').filter((c) => c.key.startsWith(o.key + ':')); if (!list.length) return; const l = o.now.lev;
    for (let i = 0; i < list.length; i++) { const c = list[i].now, poly = cell(list, i); if (poly.length < 3) continue; path(l, poly); if (c.open > .01) { g.globalAlpha = o.now.a * c.a; g.fillStyle = rgba(ASK, .17 * c.open); g.fill(); } g.globalAlpha = o.now.a * Math.min(1, c.a); g.lineWidth = 1.2 * pad.k; g.strokeStyle = 'rgba(176,206,234,.4)'; g.stroke(); }
    for (let i = 0; i < list.length; i++) { const c = list[i].now; if (c.open < .5) continue; path(l, cell(list, i)); g.globalAlpha = c.open; g.lineWidth = 2.2 * pad.k; g.strokeStyle = rgba(blend(ASK, WHITE, .35), .9); g.stroke(); }
    if (o.it.cells?.marks === false) { g.globalAlpha = 1; return; } const s = (pad.narrow ? 4 : 6.5 * pad.k); for (const { now: c } of list) { const [x, y] = P(c.x, c.y, l); g.globalAlpha = c.a * o.now.a; for (const [w, col] of [[4.6, 'rgba(6,11,17,.85)'], [2, '#FFFFFF']]) { g.lineWidth = w * Math.max(.8, pad.k * .85); g.strokeStyle = col; g.lineCap = 'round'; g.beginPath(); g.moveTo(x - s, y); g.lineTo(x + s, y); g.moveTo(x, y - s); g.lineTo(x, y + s); g.stroke(); } g.lineCap = 'butt'; } g.globalAlpha = 1;
  }
  function raster(o) { const { xs, ys } = o.net2, l = o.now.lev; g.globalAlpha = o.now.a * o.now.grid; g.lineWidth = 1.1 * Math.max(.8, pad.k); g.strokeStyle = 'rgba(196,216,236,.3)'; g.beginPath(); for (const x of xs) { g.moveTo(...P(x, 0, l)); g.lineTo(...P(x, 1, l)); } for (const y of ys) { g.moveTo(...P(0, y, l)); g.lineTo(...P(geo.w, y, l)); } g.stroke(); g.globalAlpha = 1; }
  function net(o) { const n = o.net, l = o.now.lev, grow = o.now.links, top = o.it.look === 'glass'; g.globalAlpha = o.now.a * Math.min(1, grow * 2); g.lineWidth = (top ? 1.5 : 1) * Math.max(.8, pad.k * .9); g.strokeStyle = top ? 'rgba(186,218,246,.42)' : 'rgba(150,188,224,.24)'; g.beginPath(); for (let i = 0; i < n.length; i += 2) { const a = o.it.at[n[i]], b = o.it.at[n[i + 1]]; if (!a?.length || !b?.length) continue; g.moveTo(...P(a[0], a[1], l)); g.lineTo(...P(lerp(a[0], b[0], grow), lerp(a[1], b[1], grow), l)); } g.stroke(); g.globalAlpha = 1; }
  /* distances: thin lines that shoot out from the pin, each a little later than the one before */
  function fan(r, o, late) {
    const f = r.it, n = f.ids.length, p = r.now.p, l = o.now.lev, part = clamp(26 / n, .04, .5), every = Math.ceil(n / 750), A = P(f.at[0], f.at[1], l), keep = f.keep ?? clamp(3.4 / Math.sqrt(n), .16, .5); g.lineWidth = 1.15 * Math.max(.8, pad.k * .9);
    const young = [], old = []; for (let i = 0; i < n; i++) { const s = n > 1 ? i / n * (1 - part) : 0, q = clamp((p - s) / part, 0, 1); if (q < .6) late.add(f.ids[i]); if (q <= 0 || i % every) continue; const to = f.to ? f.to[i] : spot(o, f.ids[i]); if (!to) continue; const B = P(...to, l); (q < 1 || p - s < part * 2.2 && p < 1 ? young : old).push([lerp(A[0], B[0], q), lerp(A[1], B[1], q)]); }
    for (const [list, a, c] of [[old, keep, blend(ASK, WHITE, .3)], [young, .85, WHITE]]) { if (!list.length) continue; g.globalAlpha = r.now.a * a; g.strokeStyle = rgba(c); g.beginPath(); for (const b of list) { g.moveTo(A[0], A[1]); g.lineTo(b[0], b[1]); } g.stroke(); } g.globalAlpha = 1;
  }
  function route(r, o) { const f = r.it, l = o.now.lev, p = r.now.p, c = [f.to[0], f.from[1]], a = clamp(p * 2, 0, 1), b = clamp(p * 2 - 1, 0, 1), A = P(...f.from, l), B = P(lerp(f.from[0], c[0], a), c[1], l), C = P(c[0], lerp(c[1], f.to[1], b), l); g.globalAlpha = r.now.a; g.lineCap = 'round'; for (const [w, s] of [[6, 'rgba(6,11,17,.8)'], [2.8, '#FFFFFF']]) { g.lineWidth = w * Math.max(.8, pad.k * .9); g.strokeStyle = s; g.beginPath(); g.moveTo(...A); g.lineTo(...B); if (b > 0) g.lineTo(...C); g.stroke(); } g.lineCap = 'butt'; const s = fs * .96; if (f.words && a > .9) { pad.font(700, s); const side = B[0] < A[0] ? -1 : 1, free = A[0] + side * (13 * Math.max(.9, pad.k) + g.measureText(f.words[0]).width / 2 + s * .5), mid = (A[0] + B[0]) / 2; tag(f.words[0], side > 0 ? Math.max(mid, free) : Math.min(mid, free), A[1] - s * 1.1, s, TAG.dark); } if (f.words && b > .9) tag(f.words[1], (B[0] + C[0]) / 2 + s * 2.6, (B[1] + C[1]) / 2 + s * .5, s, TAG.dark); g.globalAlpha = 1; }
  function dots(o, late, dt) {
    const f = o.it, l = o.now.lev, a = o.now.a, ids = f.ids, n = ids ? ids.length : f.at.length, r0 = geo.r * (f.look === 'glass' && ids ? 1.45 : 1) * (n > 420 ? .66 : 1), piles = f.code && o.now.snap > .97 ? new Map() : null, quick = pad.calm;
    for (let j = 0; j < n; j++) {
      const i = ids ? ids[j] : j; if (!f.at[i]?.length) continue; const want = late.has(i) ? f.base ?? .2 : aim(f, i), b = o.lum[i] = quick ? want : lerp(o.lum[i] ?? want, want, Math.min(1, dt * (want > (o.lum[i] ?? 0) ? 16 : 6))); let [x, y] = spot(o, i);
      if (piles) { const key = x.toFixed(3) + y.toFixed(3), h = piles.get(key); if (h) { h.n++; h.b = Math.max(h.b, b); (h.i.push(i)); } else piles.set(key, { x, y, n: 1, b, i: [i] }); continue; }
      let [px, py] = P(x, y, l), al = a; const t0 = o.born?.get(i); if (t0 !== undefined) { const p = (pad.time - t0) / .42; if (p < 0) continue; if (p < 1) { py -= (1 - EASE.fall(p)) * 90 * pad.k; al *= Math.min(1, p * 3); } else o.born.delete(i); }
      const T = tone(f.topic?.[i] ?? i % 6), r = r0 * (.74 + .4 * b); g.globalAlpha = al; g.fillStyle = rgba(blend(NIGHT, blend(T, WHITE, b > .8 ? .3 * b : 0), .2 + .8 * b)); if (r < 1.7 || n > 900) g.fillRect(px - r, py - r, r * 2, r * 2); else { g.beginPath(); g.arc(px, py, r, 0, 7); g.fill(); }
    }
    /* several texts with the same code are one pile: as big as many */
    if (piles) for (const h of piles.values()) { const [px, py] = P(h.x, h.y, l), r = r0 * (.95 + .52 * Math.sqrt(h.n - 1)); const of = (i) => f.topic?.[i] ?? i % 6; h.i.sort((p, q) => of(p) - of(q)); g.globalAlpha = a; let from = -1.5708; for (let s = 0; s < h.i.length;) { let e = s; while (e < h.i.length && of(h.i[e]) === of(h.i[s])) e++; const to = from + 6.2832 * (e - s) / h.i.length, T = tone(of(h.i[s])); g.beginPath(); g.moveTo(px, py); g.arc(px, py, r, from, to); g.closePath(); g.fillStyle = rgba(blend(NIGHT, blend(T, WHITE, h.b > .8 ? .2 : 0), .2 + .8 * h.b)); g.fill(); from = to; s = e; } g.lineWidth = 1.2; g.strokeStyle = 'rgba(6,11,17,.7)'; g.beginPath(); g.arc(px, py, r, 0, 7); g.stroke(); } g.globalAlpha = 1;
  }
  /* the light that walks. It looks around from where it stands, then moves when something there is closer. From the other
     texts it has seen (side) it only looks around */
  function looks(w, o, late) {
    const { path: list } = w.it, p = w.now.p; g.lineWidth = 1.2 * Math.max(.8, pad.k * .9); g.strokeStyle = 'rgb(214,234,255)';
    for (let j = 0; j < list.length; j++) { if (list[j].f !== o.key) continue; const q = clamp((p - j) * 2.2, 0, 1); if (q < .7) list[j].looked.forEach((i) => late.add(i)); if (q <= 0) continue; const A = P(...o.it.at[list[j].id], o.now.lev); g.globalAlpha = w.now.a * (p - j < 1.1 ? .85 : .32); g.beginPath(); for (const i of list[j].looked) { const B = P(...o.it.at[i], o.now.lev); g.moveTo(...A); g.lineTo(lerp(A[0], B[0], q), lerp(A[1], B[1], q)); } g.stroke(); } g.globalAlpha = 1;
  }
  function walk(w) {
    const { path: list } = w.it, p = w.now.p, at = (j) => { const o = pad.get('f', list[j].f); return o ? P(...o.it.at[list[j].id], o.now.lev) : [0, 0]; }, end = Math.min(list.length - 1, Math.floor(p)), way = []; for (let j = 0; j <= end; j++) if (!list[j].side) way.push(at(j)); let here = way.at(-1); if (!here) return;
    if (p - end > .5 && end + 1 < list.length && !list[end + 1].side) { const to = at(end + 1), t = EASE.glide((p - end - .5) * 2); here = [lerp(here[0], to[0], t), lerp(here[1], to[1], t)]; way.push(here); }
    g.lineJoin = g.lineCap = 'round'; for (const [wd, c, al] of [[6.4, 'rgb(6,11,17)', .8], [2.9, YELLOW, 1]]) { g.globalAlpha = w.now.a * al * (w.it.soft ? .6 : 1); g.lineWidth = wd * Math.max(.75, pad.k * .85); g.strokeStyle = c; g.beginPath(); way.forEach((d, i) => (i ? g.lineTo(...d) : g.moveTo(...d))); g.stroke(); } g.lineCap = 'butt';
    const r = (pad.narrow ? 4 : 5.6 * pad.k) * (w.it.soft ? .7 : 1); if (!w.it.soft) pad.light('gold', here[0], here[1], r * 3.4, w.now.a * .8); g.globalAlpha = w.now.a; g.fillStyle = YELLOW; g.beginPath(); g.arc(here[0], here[1], r, 0, 7); g.fill(); g.lineWidth = 1.6; g.strokeStyle = INK; g.stroke(); g.globalAlpha = 1;
  }
  /* where the question stands on the floors above */
  function post(o) { const { x, y, post: n, a } = o.now, l = lev(o.it.f); if (n < .05) return; const A = P(x, y, l), B = P(x, y, l + n); g.globalAlpha = a * .8; g.setLineDash([2, 5 * pad.k]); g.lineWidth = 1.7 * Math.max(.8, pad.k * .9); g.strokeStyle = YELLOW; g.beginPath(); g.moveTo(...A); g.lineTo(...B); g.stroke(); g.setLineDash([]); const s = .022; for (let i = 1; i <= Math.round(n); i++) { g.lineWidth = 2 * Math.max(.8, pad.k * .9); g.beginPath(); for (const [dx, dy] of [[s, s * 1.6], [s, -s * 1.6]]) { g.moveTo(...P(x - dx, y - dy, l + i)); g.lineTo(...P(x + dx, y + dy, l + i)); } g.stroke(); } g.globalAlpha = 1; }
  function fall(o) {
    const f = o.it, A = pad.get('f', f.from), B = pad.get('f', f.to); if (!A || !B) return; const n = f.ids.length, part = .45; g.lineWidth = 1.3 * Math.max(.8, pad.k * .9);
    f.ids.forEach((i, j) => { const q = clamp((o.now.p - j / n * (1 - part)) / part, 0, 1); if (q <= 0 || !A.it.at[i] || !B.it.at[i]) return; const a = P(...spot(A, i), A.now.lev), b = P(...spot(B, i), B.now.lev), t = q * q * (3 - 2 * q), c = [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]; g.globalAlpha = o.now.a * (q < 1 ? .9 : .34); g.strokeStyle = 'rgb(214,234,255)'; g.beginPath(); g.moveTo(...a); g.lineTo(...c); g.stroke(); if (q < 1) pad.light('back', c[0], c[1], 9 * pad.k, o.now.a); }); g.globalAlpha = 1;
  }
  const tag = (t, x, y, s, [back, front]) => { pad.font(700, s); const w = g.measureText(t).width + s * .95, h = s * 1.5; x = clamp(x, w / 2 + 3, pad.W - w / 2 - 3); y = clamp(y, h / 2 + 2, pad.H - h / 2 - 2); boxes.push([x - w / 2, y - h / 2, w, h]); plate(t, x, y, s, back, front); };
  function mark(o) {
    const m = o.it, l = lev(m.f), [x, y] = P(o.now.x, o.now.y, l), c = m.tone === 'bad' ? FAIL : m.tone === 'gold' ? GOLD : [255, 255, 255], a = o.now.a, k = pad.k, r = geo.r * 1.4 + (pad.narrow ? 2.4 : 4.4 * k) * Math.max(.01, o.now.big); if (a < .02) return; g.globalAlpha = a;
    if (m.from) { const A = P(...m.from, l), t = clamp(o.now.big, 0, 1); for (const [w, s] of [[5, 'rgba(6,11,17,.75)'], [2.2, rgba(c)]]) { g.lineWidth = w * Math.max(.8, k * .85); g.strokeStyle = s; if (m.tone === 'bad') g.setLineDash([5 * k, 5 * k]); g.beginPath(); g.moveTo(...A); g.lineTo(lerp(A[0], x, t), lerp(A[1], y, t)); g.stroke(); g.setLineDash([]); } }
    if (m.ring !== false) for (const [w, s] of [[4.6, 'rgba(6,11,17,.8)'], [2.3, rgba(c)]]) { g.lineWidth = w * Math.max(.8, k * .85); g.strokeStyle = s; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); }
    const t = pad.narrow ? m.short ?? m.text : m.text; if (t) { const s = fs * (m.size || 1), side = m.side || 'bottom'; pad.font(700, s); const w = g.measureText(t).width + s * .95, d = r + s * .95; tag(t, side === 'left' ? x - r - 5 - w / 2 : side === 'right' ? x + r + 5 + w / 2 : x, side === 'top' ? y - d : side === 'bottom' ? y + d : y, s, TAG[m.tone || 'ok'] || TAG.ok); } if (m.check) pad.check(x + r * .9, y - r * .9, clamp(7.5 * k, 6, 12) * Math.max(.01, o.now.big)); g.globalAlpha = 1;
  }
  function pin(o) {
    const p = o.it, c = o.now, l = lev(p.f), [x, y0] = P(c.x, c.y, l), k = pad.narrow ? .72 : Math.max(.8, pad.k) * (view.quick ? .8 : 1), y = y0 - c.up * 150 * k - (p.hover && !pad.calm ? Math.sin(pad.time * 2.4) * 3 * k : 0); if (c.a < .02) return; g.globalAlpha = c.a * .5 * (1 - c.up * .7); g.fillStyle = '#04080C'; g.beginPath(); g.ellipse(x, y0, 7 * k * (1 + c.up), 3 * k * (1 + c.up), 0, 0, 7); g.fill(); g.globalAlpha = c.a * (1 - .45 * c.soft);
    const r = 8.6 * k, h = 23 * k; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x - 2 * k, y - 9 * k, x - r, y - h + 8 * k, x - r, y - h); g.arc(x, y - h, r, Math.PI, 0); g.bezierCurveTo(x + r, y - h + 8 * k, x + 2 * k, y - 9 * k, x, y); g.closePath(); g.lineWidth = 2.6; g.strokeStyle = 'rgba(6,11,17,.85)'; g.stroke(); g.fillStyle = p.tone === 'bad' ? '#FF8E78' : YELLOW; g.fill(); g.fillStyle = INK; g.beginPath(); g.arc(x, y - h, r * .38, 0, 7); g.fill();
    const t = pad.narrow ? p.short ?? p.text : p.text; if (t) tag(t, x, y - h - r - fs * 1.05, fs * (p.hover ? 1.3 : 1.04), TAG.gold); g.globalAlpha = 1;
  }
  function names() {
    /* the names of the crowds stand at the edge of the map, and step back when something else needs the place */
    for (const o of pad.all('t')) { const t = o.it, up = t.at[1] < .5, s = fs * (pad.narrow ? .98 : 1.12), T = tone(t.tone ?? view.topics?.indexOf(t) ?? 0), [x, y] = P(t.at[0], up ? 0 : 1, 0), yy = up ? y + s * 1.15 : y - s * .5; pad.font(700, s); const w = g.measureText(t.name).width, hit = boxes.some((b) => b[0] < x + w / 2 + 4 && b[0] + b[2] > x - w / 2 - 4 && b[1] < yy + 4 && b[1] + b[3] > yy - s); g.globalAlpha = o.now.a * (hit || geo.t > .4 ? 0 : 1) * (1 - geo.t); if (g.globalAlpha > .02) words(t.name, x, yy, 700, s, rgba(blend(T, WHITE, .25)), 'center'); } g.globalAlpha = 1;
  }
  function label(o) { const f = o.it, t = pad.narrow ? f.short ?? f.name : f.name; if (!t || geo.t < .02) return; const [x, y] = P(0, 1.02, o.now.lev), s = fs, th = f.look === 'stone' ? 11 * pad.k : 0; g.globalAlpha = o.now.a * geo.t; pad.font(700, s); const w = words(t, x + 4, y + s * 1.12 + th, 700, s, PAPER); boxes.push([x, y + th, w + 8, s * 1.4]); if (f.sub && !pad.narrow) words(f.sub, x + 12 + w, y + s * 1.12 + th, 500, s * .96, SOFT); g.globalAlpha = 1; }
  function count() {
    const o = pad.get('n', ''); if (!o || o.now.a < .02) return; const c = o.it, z = pad.narrow ? 21 : 36 * pad.k, n = Math.round(o.tw.v ? o.now.v : c.value), x = pad.narrow ? 9 : 20 * pad.k, y = (pad.narrow ? 6 : 16 * pad.k) + z * .8; g.globalAlpha = o.now.a; const col = c.bad ? '#FFA793' : PAPER; const w = words(n.toLocaleString('en-US'), x, y, 700, z, col); pad.font(600, fs * .98); boxes.push([x, y - z * .8, Math.max(w, g.measureText(pad.narrow ? c.short ?? c.text : c.text).width), z * .8 + fs * 1.5]); words(pad.narrow ? c.short ?? c.text : c.text, x + 1, y + fs * 1.32, 600, fs * .98, c.bad ? '#FFA793' : SOFT); g.globalAlpha = 1;
  }
  function draw() {
    if (!view || !pad.get('cam', '')) return; frame(); boxes = []; const dt = clamp(pad.time - clock, 0, .1); clock = pad.time; const floors = pad.all('f').sort((a, b) => a.now.lev - b.now.lev || (a.it.look === 'stone' ? -1 : 1)), of = (type, k) => pad.all(type).filter((o) => o.it.f === k), walks = pad.all('w');
    for (const o of floors) {
      const late = new Set(), k = o.key; ground(o); if (o.now.grid > .01 && o.net2) raster(o); borders(o); if (o.net && o.now.links > .01) net(o); for (const r of of('r', k)) fan(r, o, late); for (const w of walks) looks(w, o, late); dots(o, late, dt); for (const r of of('o', k)) route(r, o); if (view.press && k === floors[0].key) touch();
    }
    for (const o of pad.all('v')) fall(o); for (const o of pad.all('p')) post(o); for (const w of walks) walk(w); for (const o of floors) label(o); for (const o of pad.all('m')) if (!o.it.text) mark(o); for (const o of pad.all('p').sort((a, b) => a.now.y - b.now.y)) pin(o); for (const o of pad.all('m')) if (o.it.text) mark(o); count(); names();
  }
  /* under traffic the whole map can be pressed */
  function touch() { const nx = 24, ny = 12; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = (i + .5) / nx * geo.w, y = (j + .5) / ny, a = P(x - geo.w / nx / 2, y - .5 / ny, 0), b = P(x + geo.w / nx / 2, y + .5 / ny, 0); pad.hit(`ask:${x.toFixed(3)}:${y.toFixed(3)}`, Math.min(a[0], b[0]), a[1], Math.abs(b[0] - a[0]), b[1] - a[1]); } }

  pad.stage.resize();
  return Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(pad.stage), ...Object.getOwnPropertyDescriptors({ set, get view() { return view; }, pad }) });
}
