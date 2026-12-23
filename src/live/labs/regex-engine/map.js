/* The picture of the regex engine. On top the pattern as a small railway map: stations and rails, a fork at each "or"
   and each loop. Under it the text, one letter in each field, and under the text the place where the work shows:
   the bush of tries of v0, one flat row of marks for v1, the cards of v2. board.js gives the canvas and the clock,
   this file lays out the map for any pattern and draws everything itself.

   shot({ run, i, ... })  what to show: the run of a search (regex.js) after its i-th look or letter
   picture(shot, o)       a view for the board. o: ms (how long the move to this shot takes), quick
   A view with film: [[view, ms], ...] plays these first, one after the other */
import { createStage } from '../../board.js';
import { BLOOD, EASE, FAIL, GOLD, INK, MONO, PAPER, PINK, SET, SOFT, clamp, lerp, rgba } from '../../ink.js';
import { MATCH, count, nice } from './regex.js';

const BLUE = SET[0], ORANGE = SET[1], GREEN = SET[2], NIGHT = '#0F1A26';

/* ---------- the layout: from the tree of the pattern, in columns and lanes ---------- */
function measure(p) {
  if (p.kind === 'char') return (p.box = { w: 1, up: 0, down: 0 });
  if (p.kind === 'start' || p.kind === 'end') return (p.box = { w: .75, up: 0, down: 0 });
  if (p.kind === 'seq') { const l = p.parts.map(measure); return (p.box = { w: l.reduce((n, b) => n + b.w, 0) || .4, up: Math.max(0, ...l.map((b) => b.up)), down: Math.max(0, ...l.map((b) => b.down)) }); }
  if (p.kind === 'either') { const a = measure(p.a), b = measure(p.b); return (p.box = { w: .55 + Math.max(a.w, b.w) + .45, up: a.up, down: a.down + 1 + b.up + b.down }); }
  const x = measure(p.part);
  if (p.kind === 'maybe') return (p.box = { w: .5 + x.w + .35, up: x.up + 1, down: x.down });
  if (p.kind === 'plus') return (p.box = { w: .2 + x.w + .7, up: x.up, down: x.down + 1 });
  return (p.box = { w: .5 + x.w + .5, up: x.up + 1, down: x.down + 1 });
}
const maps = new WeakMap();
export function layout(m) {
  let L = maps.get(m); if (L) return L;
  const pos = [], over = new Map(), under = new Map(), back = new Map(), box = measure(m.tree);
  function place(p, x, lane) {
    if (p.kind === 'char') { pos[p.id] = [x + .5, lane]; return; } if (p.kind === 'start' || p.kind === 'end') { pos[p.id] = [x + .375, lane]; return; }
    if (p.kind === 'seq') { let at = x; for (const q of p.parts) { place(q, at, lane); at += q.box.w; } return; }
    if (p.kind === 'either') { const w = p.box.w - 1; pos[p.id] = [x + .25, lane]; place(p.a, x + .55 + (w - p.a.box.w) / 2, lane); place(p.b, x + .55 + (w - p.b.box.w) / 2, lane + p.a.box.down + 1 + p.b.box.up); return; }
    const q = p.part, s = m.states[p.id];
    if (p.kind === 'maybe') { pos[p.id] = [x + .22, lane]; place(q, x + .5, lane); over.set(`${p.id}>${s.b}`, lane - q.box.up - 1); return; }
    if (p.kind === 'plus') { place(q, x + .2, lane); pos[p.id] = [x + .2 + q.box.w + .3, lane]; under.set(`${p.id}>${s.a}`, lane + q.box.down + 1); return; }
    pos[p.id] = [x + .25, lane]; place(q, x + .5, lane); back.set(p.id, lane + q.box.down + 1); over.set(`${p.id}>${s.b}`, lane - q.box.up - 1);
  }
  place(m.tree, .45, 0); const w = .45 + box.w + .75; pos[MATCH] = [w - .4, 0];
  /* the way from state a to state b, as corners */
  function route(a, b) {
    const A = a === null ? [0, pos[b][1]] : pos[a], B = pos[b], key = `${a}>${b}`, up = over.get(key), down = under.get(key) ?? (B[0] < A[0] ? back.get(b) : undefined);
    if (up !== undefined) return [A, [A[0] + .08, A[1]], [A[0] + .24, up], [B[0] - .42, up], [B[0] - .26, B[1]], B];
    if (down !== undefined) return [A, [A[0] + .2, A[1]], [A[0] + .2, down], [B[0] - .3, down], [B[0] - .3, B[1]], B];
    if (A[1] === B[1]) return [A, B];
    if (B[1] > A[1]) return [A, [A[0] + .06, A[1]], [A[0] + .34, B[1]], B];
    return [A, [B[0] - .55, A[1]], [B[0] - .24, B[1]], B];
  }
  const edges = [{ a: null, b: m.start }];
  m.states.forEach((s, a) => { for (const b of s.kind === 'split' ? [s.a, s.b] : s.kind === 'match' ? [] : [s.next]) edges.push({ a, b, loop: under.has(`${a}>${b}`) || (back.has(b) && pos[b][0] < pos[a][0]) }); });
  L = { w, up: box.up, down: box.down, pos, route, edges }; maps.set(m, L); return L;
}

/* ---------- what a picture is made of ---------- */
export const shot = (run, i, more = {}) => ({ run, i, done: false, shadow: null, chart: null, say: null, one: false, ...more });
export function picture(s, { ms = 420, quick = false } = {}) { return () => ({ size: [14, 7], quick, sim: { ...s, ms } }); }

export function createMap(canvas, o) {
  let api = null, shown = null, t0 = -99, long = 1, from = null, film = [], wait = 0, outer = null, shelf = [], swept = null;
  const base = createStage(canvas, { ...o, under }), { pad } = base;
  function set(view, how = {}) { film = []; if (view.film?.length && !how.instant && !pad.calm) { film = [...view.film.slice(1), [view, 0]]; wait = view.film[0][1]; put(view.film[0][0], how); } else put(view, how); }
  function roll(dt) { if (!film.length) return; wait -= dt * 1000; let f = null; while (film.length && wait <= 0) { f = film.shift(); wait += f[1]; } if (f) put(f[0]); }
  function put(view, how = {}) {
    base.set(view, how); const d = base.view.sim, quiet = how.instant || pad.calm || !shown, same = shown && shown.run === d.run && shown.i === d.i;
    if (same && !how.instant) { shown = d; return; }
    from = quiet ? null : shown; t0 = quiet ? -99 : pad.time; long = Math.max(60, d.ms * .9);
    if (!quiet && from && d.run?.version === 2 && d.run.frames[d.i]?.swept && from.run === d.run) swept = shelf; shown = d; pad.redraw();
  }
  base.each((dt) => { roll(dt); outer?.(dt); if (p() < 1) pad.redraw(); });
  const p = () => (pad.calm ? 1 : clamp((pad.time - t0) * 1000 / long, 0, 1));

  /* ---------- where things stand, in pixels ---------- */
  function frame(d) {
    const { W, H, narrow, k } = pad, fs = api.fs, L = d.run ? layout(d.run.m) : null, mapH = H * (narrow ? .46 : .45), rowH = narrow ? 26 : 34 * k, rowY = mapH + (narrow ? 4 : 10 * k), workY = rowY + rowH + (narrow ? 6 : 10 * k), workH = H - workY - (narrow ? 3 : 8 * k);
    const right = narrow ? 92 : 190 * k, chart = d.chart && !narrow ? W * .36 : 0, n = d.run ? d.run.text.length : 1, textW = Math.min(W - right - 16 * k, chart ? W - chart - 20 * k : W), x0 = 10 * k;
    const cw = clamp(textW / (n + .6), narrow ? 17 : 24 * k, narrow ? 27 : 44 * k), cols = Math.floor(textW / cw), at = d.at ?? 0, first = n <= cols ? 0 : clamp(Math.round(at - cols * .6), 0, n - cols + 1);
    let map = null;
    if (L) { const ux = Math.min((W - 16 * k) / L.w, (narrow ? 80 : 130) * k), lanes = L.up + L.down + 1, uy = Math.min((mapH - 8) / (lanes + .15), (narrow ? 36 : 60) * k); if (ux >= (narrow ? 27 : 36 * k) && uy >= (narrow ? 13.5 : 19 * k)) { const ox = (W - ux * L.w) / 2, oy = 4 + (mapH - 4 - uy * lanes) / 2 + uy * (L.up + .5); map = { L, ux, uy, at: ([x, y]) => [ox + x * ux, oy + y * uy] }; } }
    return { W, H, narrow, k, fs, mapH, rowY, rowH, workY, workH, x0, cw, cols, first, n, right, chart, map };
  }

  /* ---------- the rails ---------- */
  function trace(pts, r) { const { g } = pad; g.beginPath(); g.moveTo(...pts[0]); for (let i = 1; i < pts.length - 1; i++) g.arcTo(...pts[i], ...pts[i + 1], r); g.lineTo(...pts.at(-1)); }
  function along(pts, t) { const l = pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1])), all = l.reduce((a, b) => a + b, 0); let want = all * clamp(t, 0, 1); for (let i = 0; i < l.length; i++) { if (want <= l[i] || i === l.length - 1) { const u = l[i] ? want / l[i] : 1; return [lerp(pts[i][0], pts[i + 1][0], u), lerp(pts[i][1], pts[i + 1][1], u)]; } want -= l[i]; } return pts[0]; }
  const way = (F, a, b) => F.map.L.route(a, b).map(F.map.at);
  const chainWay = (F, chain) => chain.slice(1).flatMap((b, i) => way(F, chain[i], b).slice(i ? 1 : 0));
  function rails(F, dim) {
    const { g } = pad, { L, ux, uy } = F.map, k = pad.k, r = Math.min(ux, uy) * .3;
    g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
    for (const [w, c] of [[6.5 * k, `rgba(120,152,186,${dim ? .09 : .2})`], [1.8 * k, `rgba(206,222,238,${dim ? .25 : .72})`]]) { g.lineWidth = w; g.strokeStyle = c; for (const e of L.edges) { trace(way(F, e.a, e.b), r); g.stroke(); } }
    /* a loop shows which way it runs */
    for (const e of L.edges) if (e.loop) { const q = way(F, e.a, e.b), x = (q[2][0] + q[3][0]) / 2, y = q[2][1], z = 4.5 * k; g.fillStyle = `rgba(206,222,238,${dim ? .3 : .9})`; g.beginPath(); g.moveTo(x - z, y); g.lineTo(x + z * .7, y - z * .8); g.lineTo(x + z * .7, y + z * .8); g.closePath(); g.fill(); }
    g.restore();
  }
  const size = (F, s) => { const { ux, uy } = F.map, k = pad.k, q = F.run.m.states[s], h = clamp(uy * .68, 15, 36 * k); if (q.kind === 'split') return [9 * k, 9 * k]; if (q.kind === 'match') return [h, h]; const fs = Math.max(11, h * .6); pad.font(700, fs, MONO); const text = q.kind === 'read' ? q.label : q.kind === 'start' ? '^' : '$'; return [clamp(pad.g.measureText(text).width + 10 * k, Math.min(ux * .62, h * 1.15), ux * .94), h, text, fs]; };
  /* one station. look: 'now' the search is here, 'faint' it is in the list and leads nowhere, 'bad', 'yes' */
  function station(F, s, look, dim, a = 1) {
    const { g } = pad, k = pad.k, q = F.run.m.states[s], [x, y] = F.map.at(F.map.L.pos[s]), [w, h, text, fs] = size(F, s), gold = look === 'now';
    g.save(); g.globalAlpha = dim ? .4 : a;
    if (q.kind === 'split') { const r = (gold ? 6 : 4.2) * k; g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = gold ? rgba(GOLD) : '#C3D4E4'; g.fill(); g.lineWidth = 1.6 * k; g.strokeStyle = NIGHT; g.stroke(); g.restore(); return; }
    if (q.kind === 'match') { const yes = look === 'yes' || gold, bad = look === 'bad'; g.beginPath(); g.arc(x, y, h / 2 + 1, 0, 7); g.fillStyle = yes ? rgba(GREEN) : bad ? PINK : NIGHT; g.fill(); g.lineWidth = 2 * k; g.strokeStyle = yes ? rgba(GREEN) : bad ? rgba(FAIL) : '#C3D4E4'; g.stroke(); if (bad) pad.cross(x, y, h * .36, PINK, BLOOD); else pad.check(x, y, h * .36, yes ? rgba(GREEN) : NIGHT, yes ? INK : '#C3D4E4'); g.restore(); return; }
    g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, 5 * k); g.fillStyle = gold ? rgba(GOLD) : look === 'bad' ? PINK : q.kind === 'read' ? '#24384C' : NIGHT; g.fill(); g.lineWidth = (look ? 2.2 : 1.4) * k; g.strokeStyle = look === 'faint' ? rgba(GOLD, .8) : look === 'bad' ? rgba(FAIL) : gold ? '#FFE7A8' : 'rgba(195,212,228,.85)'; g.stroke();
    pad.font(700, fs, MONO); g.textAlign = 'center'; g.fillStyle = gold ? INK : look === 'bad' ? BLOOD : PAPER; g.fillText(text, x, y + fs * .35); g.restore();
  }
  const light = (x, y, r = 6.5) => { const { g } = pad, k = pad.k; g.beginPath(); g.arc(x, y, r * k, 0, 7); g.fillStyle = rgba(GOLD); g.fill(); g.lineWidth = 2 * k; g.strokeStyle = INK; g.stroke(); };
  function note(F, text, x, y, back = PAPER, front = INK, size = 1) { const z = Math.max(10.8, F.fs * .96 * size); pad.font(700, z); const w = pad.g.measureText(text).width + z; pad.plate(text, clamp(x, w / 2 + 2, F.W - w / 2 - 2), clamp(y, z, F.H - z * .8), z, back, front); }

  /* ---------- drawing ---------- */
  function under(a) {
    api = a; const d = a.view.sim; if (!d) return;
    if (d.error || !d.run) { words(d.error || 'No pattern'); return; }
    const F = frame(d.run.version === 0 ? { ...d, at: d.run.frames[d.i]?.at ?? 0 } : { ...d, at: d.i }); F.run = d.run;
    if (d.run.version === 0) runner(F, d); else if (d.run.version === 1) lights(F, d); else cards(F, d);
    if (d.chart && (!F.narrow || d.done)) chart(F, d);
  }
  function words(t) { const { W, H } = pad, fs = api.fs; const list = t.split(' '), lines = ['']; pad.font(700, fs); for (const w of list) { if (pad.g.measureText(lines.at(-1) + w).width > W - 30) lines.push(''); lines[lines.length - 1] += w + ' '; } lines.slice(0, 5).forEach((l, i) => pad.words(l.trim(), W / 2, H * .25 + i * fs * 1.5, 700, fs, PINK, 'center')); }
  function tooLarge(F) { const t = F.narrow ? ['Too large for the picture.', 'The counts are still real.'] : ['This pattern is too large for the picture.', 'The machine still runs, and its counts are real.']; t.forEach((l, i) => pad.words(l, F.W / 2, F.mapH * .45 + i * F.fs * 1.6, i ? 500 : 700, F.fs, i ? SOFT : PAPER, 'center')); }

  /* the text: one field for each letter */
  const fx = (F, i) => F.x0 + (i - F.first) * F.cw;
  function row(F, d, at, bad) {
    const { g } = pad, k = pad.k, y = F.rowY, h = F.rowH, t = d.run.text, z = Math.max(11, Math.min(h * .56, F.cw * .66)), end = Math.min(t.length, F.first + F.cols);
    for (let i = F.first; i < end; i++) {
      const x = fx(F, i), on = i === at; g.beginPath(); g.roundRect(x + 1, y, F.cw - 2, h, 4 * k); g.fillStyle = on ? (bad ? PINK : rgba(GOLD)) : '#1D2D3E'; g.fill(); if (!on) { g.lineWidth = 1; g.strokeStyle = 'rgba(160,190,220,.35)'; g.stroke(); }
      pad.font(700, z, MONO); g.textAlign = 'center'; g.fillStyle = on ? (bad ? BLOOD : INK) : i < at ? PAPER : '#AFBDCB'; g.fillText(t[i] === ' ' ? '␣' : t[i], x + F.cw / 2, y + h * .5 + z * .35);
    }
    if (t.length > F.cols) { const zz = Math.max(10.8, F.fs * .9); pad.words(F.narrow ? `${nice(F.first + 1)} to ${nice(end)} of ${nice(t.length)}` : `letters ${nice(F.first + 1)} to ${nice(end)} of ${nice(t.length)}`, F.x0, y - 5 * k, 600, zz, SOFT); }
    if (at >= t.length && at - F.first < F.cols + 1) { g.fillStyle = rgba(GOLD); g.fillRect(fx(F, t.length) + 2, y, 3.5 * k, h); }
  }
  /* the counter at the right: one large number, and what it counts */
  function counter(F, big, small, bad = false, under2 = null) {
    const fs = F.fs, x = F.W - 8 * pad.k, z = Math.min(F.narrow ? 19 : 30 * pad.k, F.rowH * .86), y = F.rowY + F.rowH * .5;
    const [t, s] = pad.fit(big, null, F.right - 8, z, 750); pad.words(t || big, x, y + s * .34, 750, s, bad ? '#FF9C8A' : PAPER, 'right'); pad.words(small, x, y + F.rowH * .5 + fs * 1.15, 600, Math.max(10.8, fs * .95), SOFT, 'right'); if (under2) pad.words(under2, x, y + F.rowH * .5 + fs * 2.5, 600, Math.max(10.8, fs * .95), SOFT, 'right');
  }
  function verdict(F, d) { if (!d.done || !F.map) return; const r = d.run, [x, y] = F.map.at(F.map.L.pos[MATCH]), t = r.gaveUp ? 'Gave up' : r.crash ? 'No end' : r.found ? 'Yes' : 'No match'; note(F, t, x, y - size(F, MATCH)[1] * .5 - F.fs * (F.narrow ? .9 : 1.1), r.found ? rgba(GREEN) : PINK, r.found ? INK : BLOOD, F.narrow ? 1 : 1.12); }

  /* ---------- v0: one runner, notes at the forks, and a thread for each try ---------- */
  function runner(F, d) {
    const run = d.run, f = run.frames[d.i], was = from && from.run === run ? run.frames[from.i] : null, t = p(), at = f ? f.at : 0, q = f && run.m.states[f.s], dead = !!f?.dead && !d.done;
    bush(F, run, d.i + 1, 1);
    row(F, d, d.done ? -1 : f ? at : 0, dead && (q.kind === 'read' || q.kind === 'end'));
    counter(F, nice(d.count ?? (d.done ? run.looks - (run.gaveUp ? 1 : 0) : d.i + 1)), 'looks', d.done && run.gaveUp, F.narrow ? null : `${nice(deadEnds(run, d.i + 1))} ${deadEnds(run, d.i + 1) === 1 ? 'dead end' : 'dead ends'}`);
    if (!F.map) return tooLarge(F);
    rails(F, false);
    /* the way of the runner: along the rail, or back through the air to the fork where the newest note lies */
    let path = null, jump = 0;
    if (!d.done && t < 1) {
      if (!f) path = null; else if (!was) path = f.prev === null ? way(F, null, f.s) : null;
      else if (d.i === from.i + 1 && !f.note && f.fork !== null) path = way(F, f.fork, f.s);
      else { const A = F.map.at(F.map.L.pos[was.s]), fork = f.fork ?? f.s, B = F.map.at(F.map.L.pos[fork]), C = F.map.at(F.map.L.pos[f.s]), top = Math.min(A[1], B[1]) - F.map.uy * .8, air = Array.from({ length: 9 }, (_, i) => { const u = i / 8; return [lerp(A[0], B[0], u), lerp(lerp(A[1], top, u), lerp(top, B[1], u), u)]; }); path = [...air, ...(f.fork === null ? [C] : way(F, f.fork, f.s).slice(1))]; jump = 1; }
    }
    const arrived = !path || t >= 1;
    for (let s = 0; s < run.m.states.length; s++) station(F, s, f && s === f.s && arrived && !d.done ? (f.dead ? 'bad' : 'now') : d.done && s === MATCH ? (run.found ? 'yes' : 'bad') : null);
    if (path && t < 1) { const [x, y] = along(path, EASE.glide(t)); light(x, y, jump ? 7.5 : 7); }
    else if (f && !d.done) { const [x, y] = F.map.at(F.map.L.pos[f.s]), [, h] = size(F, f.s); light(x, y - h / 2 - 4 * pad.k, 5.5); }
    else if (!f) { const [x, y] = F.map.at([0, F.map.L.pos[run.m.start][1]]); light(x + 6 * pad.k, y, 7); }
    /* the notes: how many lie at each fork */
    if (f && !d.done) { const at2 = new Map(); for (const s of f.open) at2.set(s, (at2.get(s) || 0) + 1); for (const [s, n] of at2) slip(F, s, n); }
    verdict(F, d);
  }
  function slip(F, s, n) {
    const { g } = pad, k = pad.k, [x, y] = F.map.at(F.map.L.pos[s]), z = Math.max(10.8, F.fs * .92), w = Math.max(z * 1.15, 15 * k), h = z * 1.25, top = y - h - 7 * k;
    if (n > 1) { g.fillStyle = 'rgba(214,213,204,.8)'; g.fillRect(x - w / 2 + 3 * k, top - 3 * k, w, h); }
    g.fillStyle = 'rgba(3,7,11,.5)'; g.fillRect(x - w / 2 + 1.5, top + 2, w, h); g.fillStyle = '#F2F0E9'; g.fillRect(x - w / 2, top, w, h); g.fillStyle = INK; pad.font(700, z); g.textAlign = 'center'; g.fillText(String(n), x, top + h * .5 + z * .35);
  }
  /* a root that dies at once (a search that starts behind the ^) gets no row of its own */
  const shownRows = new WeakMap();
  function rowsOf(run) { let r = shownRows.get(run); if (!r) { let n = 0; r = { row: run.threads.map((t, i) => (i && t.parent < 0 && !t.reads.length && !t.forked ? null : n++)) }; r.n = n; shownRows.set(run, r); } return r; }
  const deadEnds = (run, looks) => { const R = rowsOf(run); let n = 0; run.threads.forEach((t, i) => { if (R.row[i] !== null && t.end !== null && t.end <= looks && !t.found) n++; }); return n; };
  function bush(F, run, looks, alpha) {
    const { g } = pad, k = pad.k, R = rowsOf(run), top = F.workY, rowH = Math.min(15 * k, F.workH / Math.max(1, R.n)), y = (i) => top + (R.row[i] + .5) * rowH, x = (c) => F.x0 + clamp(c - F.first, 0, F.cols) * F.cw + F.cw * .18;
    const dense = R.n > 400, every = dense ? Math.max(1, Math.floor(R.n / (F.workH * 5))) : 1, newest = run.frames[looks - 1]?.th, dots = [];
    g.save(); g.globalAlpha = alpha * (dense ? .6 : 1); g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = dense ? 1 : clamp(rowH * .28, 1.1, 2.4 * k); g.strokeStyle = rgba(BLUE, dense ? .8 : .95); g.beginPath();
    let hot = null;
    for (let i = 0; i < run.threads.length; i++) {
      const th = run.threads[i]; if (th.born > looks) break; if (R.row[i] === null || (every > 1 && R.row[i] % every && i !== newest)) continue;
      let n = 0; while (n < th.reads.length && th.reads[n] <= looks) n++; const x1 = x(th.col), x2 = Math.max(x1 + F.cw * .42, x(th.col + n)), yy = y(i), parent = th.parent >= 0 && R.row[th.parent] !== null ? y(th.parent) : null;
      const line = [parent === null ? null : [x1 - F.cw * .1, parent], parent === null ? [x1, yy] : [x1 - F.cw * .1, yy], [x2, yy]];
      if (line[0]) { g.moveTo(...line[0]); if (dense) g.lineTo(line[1][0], yy); else g.quadraticCurveTo(line[1][0], yy, x1 + F.cw * .12, yy); } else g.moveTo(x1, yy); g.lineTo(x2, yy);
      if (i === newest) hot = line; if (th.end !== null && th.end <= looks && rowH > 2) dots.push([x2, yy, th.found]);
    }
    g.stroke();
    for (const [dx, dy, found] of dots) { g.beginPath(); g.arc(dx, dy, clamp(rowH * .4, 1.3, 3.6 * k), 0, 7); g.fillStyle = found ? rgba(GREEN) : rgba(FAIL); g.fill(); }
    if (hot && alpha === 1) { g.lineWidth = Math.max(2, 2.6 * k); g.strokeStyle = rgba(GOLD); g.beginPath(); if (hot[0]) { g.moveTo(...hot[0]); g.quadraticCurveTo(hot[1][0], hot[1][1], hot[1][0] + F.cw * .22, hot[1][1]); } else g.moveTo(...hot[1]); g.lineTo(...hot[2]); g.stroke(); }
    g.restore();
  }

  /* ---------- v1: the lights move together ---------- */
  function lit(F, list, lights2 = 'now') { for (let s = 0; s < F.run.m.states.length; s++) { const n = list?.get(s), q = F.run.m.states[s]; station(F, s, n ? (q.kind === 'start' && F.at > 0 ? 'faint' : s === MATCH ? 'yes' : lights2) : null); } }
  /* lights on their way from the old list to the new one */
  function travel(F, list, t, merges = true) {
    const ways = [...list.ways, ...(merges ? list.merged.slice(0, 12) : [])];
    for (const chain of ways) { if (chain.length < 1) continue; const q = chain[0] === F.run.m.start ? [...way(F, null, chain[0]), ...chainWay(F, chain).slice(1)] : chainWay(F, chain); if (q.length < 2) continue; const [x, y] = along(q, EASE.glide(t)); light(x, y, 6); }
  }
  function times(F, list) { for (const [s, n] of list) if (n > 1 && F.run.m.states[s].kind === 'read') { const [x, y] = F.map.at(F.map.L.pos[s]), [, h] = size(F, s); note(F, `${nice(n)} times`, x, y - h / 2 - F.fs * .75, PINK, BLOOD, .96); } }
  const sum = (list) => { let n = 0; for (const v of list.values()) n += v; return n; };
  function lights(F, d) {
    const run = d.run, f = run.frames[d.i] ?? null, t = p(), moved = f && from && from.run === run && d.i > from.i && t < 1, prev = f && d.i > 0 ? run.frames[d.i - 1] : null; F.at = f ? f.i : 0;
    const at = f ? f.i : 0, over = d.done;
    if (d.shadow) bush(F, d.shadow, Infinity, F.narrow ? .18 : .23);
    row(F, d, over ? -1 : at, false);
    /* one mark under each letter that was read: how many places were lit after it */
    if (f) { const r = Math.min(F.cw * .46, F.narrow ? 10.5 : 15 * pad.k), y = F.workY + r + 1, z = Math.max(10.6, r * .95), { g } = pad;
      /* large numbers need two lines */
      pad.font(700, z); const stagger = run.frames.slice(1, d.i + 1).some((q) => g.measureText(String(Math.min(sum(q.list), 9999))).width + 7 > F.cw + 1);
      for (let i = 1; i <= d.i; i++) { const n = sum(run.frames[i].list), c = i - 1 - F.first; if (c < 0 || c >= F.cols) continue; const x = fx(F, i - 1) + F.cw / 2, many = n > run.m.states.length, text = n <= 9999 ? String(n) : n < 999500 ? `${Math.round(n / 1000)}k` : `${(n / 1e6).toFixed(1)}M`, last = i === d.i && !over; pad.font(700, z); const w = Math.max(r * 2, g.measureText(text).width + 7); const low = stagger && i % 2 === 0 ? r * 2 + 2 : 0; g.beginPath(); g.roundRect(x - w / 2, y - r + low, w, r * 2, r); g.fillStyle = many ? PINK : last ? rgba(GOLD) : '#DCE7F2'; g.fill(); g.fillStyle = many ? BLOOD : INK; g.textAlign = 'center'; g.fillText(text, x, y + z * .35 + low); }
      if (d.i > 0) pad.words(F.narrow ? 'places lit' : 'places lit after each letter', F.x0 + 2, y + r * (stagger ? 3 : 1) + F.fs * 1.2, 600, Math.max(10.8, F.fs * .95), SOFT); }
    const looks = f ? f.looks : 0; counter(F, nice(looks), 'looks', looks > 100 * (run.text.length + 1) || (d.done && run.crash), F.narrow ? null : `${nice(at)} of ${nice(run.text.length)} letters`);
    if (!F.map) return tooLarge(F);
    rails(F, false);
    if (!f) { lit(F, null); return; }
    if (moved && prev) { lit(F, prev.list, 'faint'); travel(F, f.list, t, true); }
    else if (moved) { lit(F, null); travel(F, f.list, t, true); }
    else { lit(F, f.list); times(F, f.list); if (prev && run.text[f.i - 1] !== undefined) for (const [s] of prev.list) { const q = run.m.states[s]; if (q.kind === 'read' && !f.list.has(s) && d.cross) { const [x, y] = F.map.at(F.map.L.pos[s]), [w, h] = size(F, s); pad.cross(x + w / 2, y - h / 2, 6.5 * pad.k); } }
      if (d.one && f.list.merged.length) { const s = f.list.merged[0].at(-1), [x, y] = F.map.at(F.map.L.pos[s]), [, h] = size(F, s); pad.g.lineWidth = 2 * pad.k; pad.g.strokeStyle = PAPER; pad.g.beginPath(); pad.g.arc(x, y, 11 * pad.k, 0, 7); pad.g.stroke(); note(F, 'two ways, one light', x, y - Math.max(h / 2, 11 * pad.k) - F.fs * .85); } }
    if (d.done) station(F, MATCH, run.found ? 'yes' : 'bad');
    verdict(F, d);
  }

  /* ---------- v2: each set of lights is a card ---------- */
  function cards(F, d) {
    const run = d.run, f = run.frames[d.i], t = p(), { g } = pad, k = pad.k, m = run.m;
    const moved = from && from.run === run && d.i > from.i && t < 1, fresh = moved && f && !f.known && f.list, known = !f || f.known || d.i === 0;
    /* the lists as they were after this letter: a sweep throws the older ones away */
    let start = 0; for (let i = d.i; i >= 0; i--) if (run.frames[i].swept) { start = i; break; }
    const all = []; for (let i = start; i <= d.i; i++) { const q = run.frames[i]; if (all[q.card] === undefined) all[q.card] = q.list ? [...q.list.keys()] : run.memo.lists[q.card] ?? []; }
    for (let i = 0; i < (f?.cards ?? 0); i++) all[i] ??= run.memo.lists[i] ?? [];
    const total = f?.cards ?? 0, gap = F.narrow ? 7 : 16 * k, loopH = F.narrow ? 17 : 24 * k, top = F.workY + loopH + (F.narrow ? 6 : 14 * k), roomW = (F.chart ? F.W - F.chart - 12 * k : F.W) - 2 * F.x0;
    /* a few cards are large. Many of them get smaller, and stand in two lines */
    let cw = F.narrow ? 46 : clamp(F.W / 8, 66, 124 * k), ch = F.narrow ? 38 : clamp(F.workH - 46 * k, 40, 84 * k);
    if (total > Math.floor((roomW + gap) / (cw + gap))) { cw = F.narrow ? 40 : clamp(F.W / 13, 46, 76 * k); ch = F.narrow ? 30 : clamp((F.H - top - gap - 4) / 2, 34, 52 * k); }
    const lineH = ch + gap, cols = Math.max(1, Math.floor((roomW + gap) / (cw + gap))), lines = Math.max(1, Math.floor((F.H - top - 2 + gap) / lineH)), fit = cols * lines;
    const list = total <= fit ? Array.from({ length: total }, (_, i) => i) : [...Array.from({ length: fit - 2 }, (_, i) => i), f.card < fit - 2 ? total - 1 : f.card];
    const slot = (n) => { let i = list.indexOf(n); if (i < 0) i = fit - 2; return [F.x0 + (i % cols) * (cw + gap), top + Math.floor(i / cols) * lineH]; };
    row(F, d, d.done ? -1 : (f?.i ?? 0), false);
    /* under each letter the card that it leads to */
    const z = Math.max(10.6, F.fs * .9); for (let i = 1; i <= d.i && F.cw >= 17; i++) { const q = run.frames[i], c = q.i - 1 - F.first; if (c < 0 || c >= F.cols || String(q.card + 1).length * z * .68 > F.cw - 3) continue; pad.words(String(q.card + 1), fx(F, q.i - 1) + F.cw / 2, F.rowY + F.rowH + z * 1.02, q.i === f.i ? 750 : 600, z, q.i === f.i ? rgba(GOLD) : SOFT, 'center'); }
    counter(F, nice(f?.looks ?? 0), 'looks', false, F.narrow ? null : `${nice(total)} ${total === 1 ? 'card' : 'cards'}, ${nice(f?.steps ?? 0)} ${f?.steps === 1 ? 'step' : 'steps'} kept`);
    if (F.map) {
      rails(F, known);
      if (fresh) { const was = new Map((run.memo.lists[f.from] && !f.swept ? run.memo.lists[f.from] : all[run.frames[d.i - 1].card] ?? []).map((s) => [s, 1])); F.at = f.i; lit(F, was, 'faint'); travel(F, f.list, clamp(t / .6, 0, 1), false); }
      else if (!known && f.list) { F.at = f.i; lit(F, f.list); }
      else if (d.i === 0) { F.at = 0; lit(F, new Map((all[f.card] ?? []).map((s) => [s, 1]))); }
      else for (let s = 0; s < m.states.length; s++) station(F, s, null, true);
      if (f && f.known && d.i > 0) note(F, F.narrow ? 'Known: one jump' : 'Known already. The map is not needed.', F.W / 2, F.mapH - F.fs * .5, '#DCE7F2', INK, .96);
    } else tooLarge(F);
    /* the shelf */
    const card = (n, x, y, states, hot, a = 1) => {
      g.save(); g.globalAlpha = a; g.fillStyle = 'rgba(3,7,11,.45)'; g.beginPath(); g.roundRect(x + 2, y + 3, cw, ch, 6 * k); g.fill(); g.fillStyle = '#1B2B3C'; g.beginPath(); g.roundRect(x, y, cw, ch, 6 * k); g.fill(); g.lineWidth = hot ? 3 * k : 1.3; g.strokeStyle = hot ? rgba(GOLD) : 'rgba(190,212,232,.6)'; g.stroke();
      const zz = Math.max(10.8, F.fs * .95); pad.words(String(n + 1), x + 5 * k, y + zz * 1.05, 750, zz, hot ? rgba(GOLD) : PAPER);
      if (F.map) { const L = F.map.L, lx = (v) => x + 4 + v / L.w * (cw - 8), lanes = L.up + L.down, ly = (v) => y + zz * 1.3 + (lanes ? (v + L.up) / lanes : .5) * (ch - zz * 1.3 - 7 * k);
        g.lineWidth = 1; g.strokeStyle = 'rgba(190,212,232,.4)'; for (const e of L.edges) { const q = L.route(e.a, e.b); g.beginPath(); q.forEach(([u, v], i) => (i ? g.lineTo(lx(u), ly(v)) : g.moveTo(lx(u), ly(v)))); g.stroke(); }
        const on = new Set(states); m.states.forEach((s, id) => { if (s.kind === 'split') return; g.beginPath(); g.arc(lx(L.pos[id][0]), ly(L.pos[id][1]), (on.has(id) ? 3.6 : 2) * (F.narrow ? .8 : k), 0, 7); g.fillStyle = on.has(id) ? (id === MATCH ? rgba(GREEN) : '#FFFFFF') : '#5C738A'; g.fill(); }); }
      g.restore();
    };
    shelf = [];
    for (const n of list) { let [x, y] = slot(n); const born = fresh && f.cards > run.frames[d.i - 1].cards && n === f.card && !f.swept; if (born && F.map) { const u = EASE.glide(clamp((t - .55) / .45, 0, 1)); if (t < .55) continue; x = lerp(F.W / 2 - cw / 2, x, u); y = lerp(F.mapH - ch, y, u); } card(n, x, y, all[n] ?? [], n === f?.card && !d.done && !born); shelf.push([x, y, cw, ch]); }
    if (total > fit) { const [x, y] = [F.x0 + ((fit - 1) % cols) * (cw + gap), top + Math.floor((fit - 1) / cols) * lineH], more = `+${nice(total - list.length)}`; for (let i = 3; i >= 0; i--) { g.fillStyle = i ? '#5A3A38' : '#B4402E'; g.beginPath(); g.roundRect(x + i * 3 * k, y - i * 3 * k, cw, ch, 6 * k); g.fill(); } const [w, s] = pad.fit(more, null, cw - 6, F.fs * 1.25, 750); pad.words(w || more, x + cw / 2, y + ch * .48, 750, s, '#fff', 'center'); pad.words('more', x + cw / 2, y + ch * .48 + F.fs * 1.2, 600, Math.max(10.8, F.fs * .95), '#fff', 'center'); }
    /* the pointer jumps from card to card, with the letter that made it jump */
    if (f && d.i > 0 && !d.done && !(fresh && t < 1) && !f.swept) {
      const [ax, ay] = slot(f.from), [bx, by] = slot(f.card), u = EASE.glide(t), self = f.from === f.card, letter = run.text[f.i - 1] ?? '';
      const A = [ax + cw * (self ? .3 : .5), ay], B = [bx + cw * (self ? .7 : .5), by], C = [(A[0] + B[0]) / 2, Math.min(A[1], B[1]) - loopH * 1.5];
      const bez = (v) => [lerp(lerp(A[0], C[0], v), lerp(C[0], B[0], v), v), lerp(lerp(A[1], C[1], v), lerp(C[1], B[1], v), v)];
      g.lineWidth = 2.2 * k; g.strokeStyle = rgba(GOLD); g.beginPath(); g.moveTo(...A); g.quadraticCurveTo(...C, ...B); g.stroke(); const [hx, hy] = bez(t < 1 ? u : 1); light(hx, hy, 5.5);
      const [mx, my] = bez(.5); note(F, letter === ' ' ? '␣' : letter, mx, my, rgba(GOLD), INK, .96);
    }
    if (swept && t < 1) { for (const [x, y, w, h] of swept) pad.shatter(x, y, w, h, F.H - 2); swept = null; }
    if (f?.swept) note(F, F.narrow ? 'Table full: swept' : 'The table was full: all cards were swept away', F.W / 2, F.mapH - F.fs * .5, PINK, BLOOD, .96);
    if (F.map && d.done) { station(F, MATCH, run.found ? 'yes' : 'bad'); verdict(F, d); }
  }

  /* ---------- how many looks for a longer text: one line for each version ---------- */
  function chart(F, d) {
    const { g } = pad, k = pad.k, c = d.chart, fs = Math.max(10.8, F.fs * .94), x = F.narrow ? 40 : F.W - F.chart + 34 * k, w = F.W - x - (F.narrow ? 26 : 34 * k), head = F.narrow ? F.workY : F.workY + fs * 3.1, y = head + (F.narrow ? 18 : fs * 1.9), h = F.H - y - fs * 1.9, top = c.top;
    g.fillStyle = '#122030'; g.fillRect(x - (F.narrow ? 40 : 34 * k), head - 3, F.W, F.H - head + 6);
    pad.words(F.narrow ? 'looks, for n a’s and a b' : 'looks, for n a’s and then a b', x, y - fs * .9, 700, fs, PAPER);
    g.fillStyle = 'rgba(160,186,212,.55)'; g.fillRect(x, y + h, w, 1.2); g.fillRect(x, y, 1.2, h);
    const px = (n) => x + (n - 1) / 29 * w, py = (v) => y + h - Math.min(v, top) / top * h;
    for (const n of [1, 10, 20, 30]) pad.words(String(n), px(n), y + h + fs * 1.2, 500, fs, SOFT, 'center'); pad.words(nice(top), x - 4, y + fs * .75, 500, fs, SOFT, 'right'); pad.words('0', x - 4, y + h, 500, fs, SOFT, 'right');
    const ends = [];
    [[c.v0, ORANGE, 'v0'], [c.v1, BLUE, 'v1'], [c.v2, GREEN, 'v2']].forEach(([list, col, name], j) => {
      g.lineWidth = 2.4 * k; g.lineJoin = 'round'; g.strokeStyle = rgba(col); g.beginPath(); let last = null, out = false;
      for (let n = 1; n <= 30 && !out; n++) { let v = list[n - 1], xx = px(n); if (v > top) { const u = (top - list[n - 2]) / (v - list[n - 2]) || 0; xx = px(n - 1 + u); v = top; out = true; } if (n === 1) g.moveTo(xx, py(v)); else g.lineTo(xx, py(v)); last = [xx, py(v), out]; }
      g.stroke(); ends.push({ name, col, x: last[0], y: last[1], out: last[2], n: list.length, j });
    });
    let low = y + h - 2; for (const e of [...ends].sort((a, b) => b.y - a.y)) { if (e.out) pad.words(`${e.name}, out of the picture`, e.x + 6 * k, y + fs * .9, 700, fs, rgba(e.col)); else { const yy = Math.min(e.y + fs * .35, low); pad.words(e.name, x + w + 6 * k, yy, 700, fs, rgba(e.col)); low = yy - fs * 1.05; } }
    if (c.now >= 1 && c.now <= 30) { g.fillStyle = rgba(GOLD); g.fillRect(px(c.now) - 1, y, 2, h); }
    const line = `v0 at 30: ${c.v0[29] === Infinity ? 'no end' : nice(c.v0[29])}`; if (ends[0].out) note(F, line, x + w * .7, y + h * .5, '#122030', PAPER, .94);
  }

  return Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(base), set: { value: set, enumerable: true }, each: { value: (fn) => { outer = fn; }, enumerable: true }, still: { get: () => base.still && !film.length && p() >= 1, enumerable: true } });
}

/* the looks for 1 to 30 a's and a b, one list for each version */
export function chartOf(run, m, now) {
  const v = { v0: [], v1: [], v2: [], top: 2000, now }; for (let n = 1; n <= 30; n++) { const text = 'a'.repeat(n) + 'b'; v.v0.push(count(m, text).looks); v.v1.push(run(1, text).looks); v.v2.push(run(2, text).looks); } return v;
}
