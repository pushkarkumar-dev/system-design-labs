/* The picture of the stream processor: a field with two clocks. To the right is when a cup of coffee was sold, upwards
   when the office heard of it. Under the field runs the track of the train, under that the results, and in v3 a plate of
   stone. story.js and live.js say what is there (`facts`), this file says where it stands and draws the dots, the lines,
   the train and the tunnel. Times are seconds after 12:00:00.
   facts: { v, view: { wide: [from, seconds], narrow: [from, seconds] }, now, size, step, sales: [{ id, sold, heard, state: 'open' | 'done'
     | 'late', focus, from }], lids: [{ start, end, at, focus }], results: [{ start, end, text, short, bad, focus }], line: [[sold, heard]],
     tag, train, tunnel: [from, to], plate: { next, open, last: [text, short] }, dark, marks, sends, onTime, crash, jolt, quick } */
import { createStage } from '../../board.js';
import { rgba, FAIL, GOLD, INK, PAPER, SHADE, SOFT, clamp } from '../../ink.js';

const CUP = [255, 214, 165], LINE = [140, 222, 220];
export const clock = (s, seconds = false) => `${12 + Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}${seconds ? ':' + String(Math.floor(s % 60)).padStart(2, '0') : ''}`;

export function picture(f, { narrow }) {
  const v = f.v, [t0, span] = f.view[narrow ? 'narrow' : 'wide'], size = f.size || 60, step = f.step || size;
  const L = narrow ? 1.05 : 1.55, R = narrow ? 7.72 : 11.55, top = narrow ? .66 : .55, B = narrow ? 3.3 : 4.5, H = B + (v === 3 ? 2.72 : 1.82) - (narrow ? .1 : 0), lift = narrow ? .08 : 0;
  const X = (s) => L + (s - t0) / span * (R - L), Y = (h) => B - (h - t0) / span * (B - top), seen = (s) => s >= t0 - .01 && s <= t0 + span + .01;
  const trays = [], bricks = [], labels = [], marks = [], dots = [], drop = f.quick ? undefined : 'drop';

  /* a window is a column. In v0 it lies on its side: what counts is when we heard of a sale */
  for (let s = Math.floor(t0 / step) * step; s < t0 + span - 6; s += step) {
    if (s < t0 - .01) continue;
    const a = X(s), b = Math.min(X(s + step), R), lo = Y(s), hi = Math.max(Y(s + step), top);
    trays.push(v === 0 ? { k: 'col' + s, at: [L, hi + .025], size: [R - L, lo - hi - .05], off: f.dark } : { k: 'col' + s, at: [a + .025, top], size: [b - a - .05, B - top], off: f.dark });
    if (X(s) < R - .7) labels.push({ k: 'x' + s, at: [X(s), B + .86], text: clock(s, s % 60 !== 0), size: .94, tone: 'plain', weight: 500, align: s === t0 && narrow ? 'left' : 'center' });
    if (v === 0 ? s > t0 : s > t0 && !narrow) labels.push({ k: 'y' + s, at: [L - .1, Y(s) + .08], text: clock(s, s % 60 !== 0), size: .94, tone: 'plain', weight: 500, align: 'right' });
  }
  if (!(f.marks || []).some((m) => m.track !== undefined && X(m.sold) > R - 3)) labels.push({ k: 'xtitle', at: [R - .12, B - .14], text: narrow ? 'sold' : 'when it was sold', align: 'right', size: .98 });
  labels.push({ k: 'ytitle', at: [.08, top - .2], text: narrow ? 'heard' : 'when the office heard', align: 'left', size: .98 });

  /* a lid is stone, and lies where the column was closed. Its sum drops into the row of results */
  for (const l of f.lids || []) {
    if (l.start < t0 - .01 || X(l.start) > R - .5) continue;
    const y = Math.max(Y(l.at), top + .06), a = X(l.start) + .05, w = Math.min(X(l.end), R) - a - .05;
    bricks.push(v === 0 ? { k: 'lid' + l.start, at: [R - .24, Y(Math.min(l.end, t0 + span)) + .06], size: [.21, Y(l.start) - Y(Math.min(l.end, t0 + span)) - .12], solid: true, enter: drop, focus: l.focus }
      : { k: 'lid' + l.start, at: [a, y - .075], size: [w, .15], solid: true, enter: drop, focus: l.focus });
  }
  for (const r of f.results || []) {
    if (r.start < t0 - .01 || X(r.start) > R - .5) continue;
    const a = X(r.start) + .06, w = Math.min(X(r.start + step), R) - a - .06;
    bricks.push({ k: 'res' + r.start, at: [a, B + 1.06 - lift], size: [w, .64], text: r.text, short: r.short, solid: true, hurt: r.bad, focus: r.focus, from: r.from === false ? undefined : 'lid' + r.start, enter: drop });
  }
  labels.push({ k: 'row', at: [L - .12, B + 1.47 - lift], text: narrow ? 'Omar' : 'Omar gets', align: 'right', size: .98 });

  if (v === 3 && f.plate) {
    const y = B + 1.93 - lift * 1.5, parts = [['next', .25], ['open', .34], ['last', .41]]; let x = L;
    for (const [k, part] of parts) { const w = (R - L) * part, t = f.plate[k]; bricks.push({ k: 'p:' + k, at: [x, y], size: [w - .05, .66], text: t[0], short: t[1], solid: true, focus: f.plate.focus === k }); if (k === 'open') bricks.push({ k: 'anchor', at: [x + w / 2, y + .1], size: [.001, .001] }); x += w; }
    labels.push({ k: 'saved', at: [L - .12, y + .42], text: 'saved', align: 'right', size: .98 });
  }

  /* the dots. An invisible brick carries each one, so that it falls and moves as everything on the board does */
  for (const s of f.sales || []) {
    if (!seen(s.sold) || s.heard < t0 - .01) continue;
    /* a sale that arrives above the field, on a narrow screen, waits at its upper edge */
    let y = Y(Math.min(s.heard, t0 + span - 3));
    if (s.state === 'late') { const lid = (f.lids || []).find((l) => s.sold >= l.start && s.sold < l.start + step); if (lid) y = Math.max(top + .1, Math.min(y, Math.max(Y(lid.at), top + .06) - (narrow ? .22 : .2))); }
    const x = X(s.sold);
    bricks.push({ k: 's' + s.id, at: [x - .0005, y], size: [.001, .001], enter: drop, from: s.from });
    dots.push({ k: 's' + s.id, state: s.state, focus: s.focus, foot: [x, Y(s.sold)], late: s.heard - s.sold > 3 });
  }
  if (f.line?.length) { const [s, h] = f.line.at(-1); bricks.push({ k: 'wm', at: [X(Math.max(t0, s)), Y(Math.min(h, t0 + span))], size: [.001, .001] }); }
  if (f.train !== undefined && f.train !== null) bricks.push({ k: 'train', at: [X(clamp(f.train, t0, t0 + span)), B + .3], size: [.001, .001] });
  for (const m of f.marks || []) { if (!seen(m.sold)) continue; marks.push({ k: m.k, to: [X(m.sold) + (m.dx || 0), m.track !== undefined ? B + m.track : Y(Math.min(m.heard, t0 + span - 3))], text: narrow ? m.short ?? m.text : m.text, tone: m.tone, side: (narrow && m.narrowSide) || m.side }); }

  const draw = { v, quick: f.quick, L, R, top, B, X, Y, t0, span, narrow, dots, line: f.line?.map(([s, h]) => [X(Math.max(t0, s)), Y(clamp(h, t0, t0 + span))]), tag: f.tag, tunnel: f.tunnel && f.tunnel[1] > t0 && f.tunnel[0] < t0 + span ? f.tunnel.map((s) => X(clamp(s, t0, t0 + span))) : null, dark: f.dark, now: f.now !== undefined && f.now <= t0 + span && f.now >= t0 ? Y(f.now) : null, onTime: f.onTime };
  return { size: [narrow ? 8 : 12, H], quick: f.quick, trays, bricks, labels, marks, sends: f.sends || [], crash: f.crash, jolt: f.jolt, arc: false, draw };
}

/* ---------- drawn for this lab alone ---------- */
function train(api, x, y, narrow, hidden) {
  const { g, U, V, words } = api, w = Math.max(U(.95), 46), h = Math.max(V(.3), 11), car = w / 3;
  for (let i = 0; i < 3; i++) {
    const a = x - w + i * car;
    g.fillStyle = i === 1 ? '#E8C39A' : '#B9CCDF'; g.strokeStyle = 'rgba(6,11,17,.9)'; g.lineWidth = 1.4; g.beginPath(); g.roundRect(a + 1, y - h / 2, car - 2, h, i === 2 ? [3, h * .6, 3, 3] : 3); g.fill(); g.stroke();
    if (i !== 1 || narrow) { g.fillStyle = 'rgba(16,28,42,.85)'; for (let j = 0; j < 2; j++) g.fillRect(a + car * (.18 + j * .36), y - h * .28, car * .26, h * .34); }
    g.fillStyle = '#0B1118'; for (const q of [.24, .76]) { g.beginPath(); g.arc(a + car * q, y + h / 2 + 1, Math.max(2, h * .17), 0, 7); g.fill(); g.strokeStyle = 'rgba(160,190,220,.8)'; g.lineWidth = 1; g.stroke(); }
  }
  if (!narrow && h >= 15 && !hidden) words('Nina', x - w / 2, y + 4.2, 800, 11.5, PAPER, 'center');
}

function over(api) {
  const { g, pad, X, Y, U, V, view, words, plate } = api, d = view.draw, k = pad.k;
  if (!d) return;
  const x0 = X(d.L), x1 = X(d.R), y0 = Y(d.top), y1 = Y(d.B), at = (key) => { const o = pad.get('b', key); return o ? { x: X(o.now.x + o.now.w / 2), y: Y(o.now.y + o.now.h / 2), a: o.now.a } : null; };
  /* heard at once: the slanted line */
  g.save(); g.beginPath(); g.moveTo(x0, y1); g.lineTo(x1, y0); g.strokeStyle = 'rgba(190,210,232,.3)'; g.lineWidth = 1.3; g.setLineDash([3 * k, 5 * k]); g.stroke(); g.setLineDash([]); g.restore();
  if (d.onTime && !d.narrow) { words('a sale that is heard at once', X(d.L + (d.R - d.L) * .42), Y(d.B - (d.B - d.top) * .24), 500, pad.k * 12.5, SOFT); words('lands on the slanted line', X(d.L + (d.R - d.L) * .42), Y(d.B - (d.B - d.top) * .24) + pad.k * 16, 500, pad.k * 12.5, SOFT); }
  /* now: how far the clock of the office has come */
  if (d.now !== null && d.now !== undefined && !d.dark) { const o = Y(d.now); g.beginPath(); g.moveTo(x0, o); g.lineTo(x1, o); g.strokeStyle = 'rgba(236,238,239,.22)'; g.lineWidth = 1; g.stroke(); if (!d.narrow && o < y1 - 40) words('now', x1 - 6, o - 4, 500, 11.5 * clamp(k, 1, 1.4), SOFT, 'right'); }

  /* the line that climbs behind the newest sale. It is drawn as far as its head has come */
  /* under traffic the head is taken from the numbers, so that it never trails behind its own line */
  const head = d.line && (d.quick ? { x: X(d.line.at(-1)[0]), y: Y(d.line.at(-1)[1]) } : at('wm'));
  if (head) {
    g.save(); g.lineJoin = 'round'; g.lineCap = 'round'; g.beginPath();
    let last = null; for (const [ux, uy] of d.line) { const p = [Math.min(X(ux), head.x), Math.max(Y(uy), head.y)]; if (last) g.lineTo(...p); else g.moveTo(...p); last = p; } g.lineTo(head.x, head.y);
    g.strokeStyle = 'rgba(6,11,17,.8)'; g.lineWidth = 6 * k; g.stroke(); g.strokeStyle = rgba(LINE, .95); g.lineWidth = 2.6 * k; g.stroke();
    g.beginPath(); g.arc(head.x, head.y, 4.5 * clamp(k, .8, 1.6), 0, 7); g.fillStyle = rgba(LINE); g.fill(); g.restore();
    /* its name stands under the slanted line, where no dot can ever be */
    if (d.tag) {
      const z = Math.max(11, 12.5 * k); g.font = `700 ${z}px Archivo, sans-serif`; const w = g.measureText(d.tag).width + z, low = head.y > y1 - z * 4;
      const x = clamp(head.x + (low ? -w / 2 : 12 + w / 2), x0 + w / 2 + 2, x1 - w / 2 - 2), diagonal = y1 - (x - w / 2 - x0) / (x1 - x0) * (y1 - y0);
      plate(d.tag, x, low ? Math.max(head.y - z * 1.25, y0 + z) : Math.min(diagonal + z * 1.1, y1 - z), z, rgba(LINE), INK);
    }
  }

  if (d.dark) { g.fillStyle = 'rgba(2,5,9,.66)'; g.fillRect(x0 - 2, y0 - 2, x1 - x0 + 4, y1 - y0 + 4); plate('no power', x0 + (x1 - x0) * .7, y0 + (y1 - y0) * .66, Math.max(13, 16 * k), SHADE, '#E3E8EC'); }

  /* the dots. A late one drags a thin line: how long it was on its way */
  const r = d.narrow ? 3.5 : clamp(6.2 * k, 5, 11);
  for (const q of d.dots) {
    const p = at(q.k); if (!p) continue; const late = q.state === 'late';
    g.globalAlpha = p.a;
    if (q.late) { const fx = X(q.foot[0]), fy = Y(q.foot[1]); g.beginPath(); g.moveTo(fx, fy); g.lineTo(p.x, p.y); g.strokeStyle = late ? rgba(FAIL, .9) : 'rgba(236,238,239,.55)'; g.lineWidth = 1.2 * clamp(k, 1, 1.7); g.stroke(); g.beginPath(); g.moveTo(fx - r * .7, fy); g.lineTo(fx + r * .7, fy); g.stroke(); }
    g.beginPath(); g.arc(p.x, p.y, r, 0, 7);
    g.fillStyle = 'rgba(8,16,26,.9)'; g.fill();
    g.fillStyle = late ? rgba(FAIL) : rgba(CUP, { done: 1, open: .34, new: 0 }[q.state]); g.fill();
    g.lineWidth = q.state === 'open' ? 1.7 : 1.2; g.strokeStyle = q.state === 'open' ? rgba(CUP) : q.state === 'new' ? rgba(CUP, .6) : 'rgba(6,11,17,.9)'; g.stroke();
    if (late) { g.beginPath(); g.moveTo(p.x - r * .4, p.y - r * .4); g.lineTo(p.x + r * .4, p.y + r * .4); g.moveTo(p.x + r * .4, p.y - r * .4); g.lineTo(p.x - r * .4, p.y + r * .4); g.strokeStyle = '#3A0E07'; g.lineWidth = 1.4; g.stroke(); }
    if (q.focus) { g.beginPath(); g.arc(p.x, p.y, r + 3.5, 0, 7); g.strokeStyle = rgba(GOLD); g.lineWidth = 2.4; g.stroke(); }
    g.globalAlpha = 1;
  }

  /* the track, the train and the tunnel */
  const ty = Y(d.B + .3), foot = Y(d.B + .53);
  g.beginPath(); g.moveTo(x0, foot); g.lineTo(x1, foot); g.strokeStyle = 'rgba(160,190,220,.45)'; g.lineWidth = 1.8; g.stroke();
  g.strokeStyle = 'rgba(160,190,220,.3)'; g.lineWidth = 1; g.beginPath(); for (let s = Math.ceil(d.t0 / 10) * 10; s <= d.t0 + d.span; s += 10) { const x = X(d.X(s)); g.moveTo(x, foot); g.lineTo(x, foot + (s % 60 === 0 ? 6 : 3)); } g.stroke();
  const t = at('train'); if (t) train(api, t.x, ty, d.narrow, d.tunnel && t.x > X(d.tunnel[0]) && t.x - U(.95) < X(d.tunnel[1]));
  if (d.tunnel) {
    const a = X(d.tunnel[0]), b = X(d.tunnel[1]), h = foot - Y(d.B + .03), round = Math.min(h * .9, (b - a) / 3);
    g.beginPath(); g.moveTo(a, foot); g.quadraticCurveTo(a, foot - h, a + round, foot - h); g.lineTo(b - round, foot - h); g.quadraticCurveTo(b, foot - h, b, foot); g.closePath(); g.fillStyle = '#24384C'; g.fill(); g.strokeStyle = 'rgba(170,200,230,.6)'; g.lineWidth = 1.4; g.stroke();
    words('tunnel', (a + b) / 2, foot - h / 2 + 4, 700, Math.max(11, 12 * clamp(k, 1, 1.3)), PAPER, 'center');
  }
}

export const stage = (canvas, o) => createStage(canvas, { ...o, over });
