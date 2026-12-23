/* The picture of the small TCP. On top Ana's words in a row, and in v1 and later the window that slides over them.
   In the middle a long tube between two computers: packets travel right, answers travel left. Below it what Ben has
   read, and above that row the early words that wait behind a hole. Both rows use the same columns, so a gap is
   seen where it is. story.js and live.js say what is there (`facts`), this file says where it stands.
   facts: { version, anchor, total, row: [{ i, word, state: 'done' | 'way' | 'may' | 'later' | 'gone', focus }], window: [from, to],
            clock: { i, left 0..1 }, tube: [{ k, back, p 0..1, text, sub, from, bad, press, gold }], detour: [{ k, p, text, sub }],
            ben: [{ k, i, word, n, bad }], held: [{ k, i, word, n }], hole: i, ana, bob: { tag, act, ring }, chart, narrow, crash } */
import { createStage } from '../../board.js';
import { FAIL, FONT, INK, PAPER, SOFT, rgba } from '../../ink.js';

const WIDE = [.7, 1.8];
const place = (narrow, v) => (narrow
  ? { w: 8, h: v === 3 ? 5.75 : 5.1, cols: 9, cw: .866, x0: .1, lead: 1, sy: .62, sh: .74, t: [.66, 7.34, 1.74, 3.16], lane: [2.1, 2.8], hy: 3.25, by: 3.9, bh: .76, ana: [.3, 2.62], ben: [7.7, 2.62], size: .5, pw: .72, ph: .62, aw: .68, chart: [.3, 5.12, 7.5, .5] }
  : { w: 14, h: v === 3 ? 8.5 : 7.05, cols: 12, lead: 3, cw: .825, x0: 2.05, sy: .5, sh: .92, t: [1.75, 12.25, 2.1, 3.85], lane: [2.56, 3.42], hy: 4.2, by: 5.35, bh: .9, ana: [.92, 3.7], ben: [13.08, 3.7], size: 1.05, pw: .94, ph: .76, aw: .86, chart: [2.55, 7.2, 9.3, 1.05] });

export function picture(f, room) {
  const { narrow } = room, v = f.version, L = place(narrow, v), quick = !!f.quick, bricks = [], labels = [], boxes = [], marks = [], charts = [];
  f.first = Math.max(0, Math.min(f.anchor - L.lead, f.total - L.cols));       /* some history, then the window */
  const col = (i) => L.x0 + (i - f.first) * L.cw, inside = (i) => i >= f.first && i < f.first + L.cols, pace = quick ? 90 : 620;

  /* Ana's row. Stone: Ben has confirmed it */
  for (const b of f.row) {
    if (!inside(b.i)) continue;
    const look = { done: { solid: true }, way: { tone: 0, heat: 1 }, may: { tone: 0, heat: .5 }, later: { tone: 0, heat: .14, dim: true }, gone: { heat: .05, dim: true } }[b.state];
    bricks.push({ k: (f.pre ?? 's:') + b.i, at: [col(b.i) + .04, L.sy], size: [L.cw - .06, L.sh], text: b.word, n: v ? (f.base ?? 100) + b.i * 100 : undefined, focus: b.focus, ms: quick ? 120 : 380, ...look });
  }
  if (narrow) labels.push({ k: 'ana', at: [L.x0 + .05, .2], text: 'Ana sends', align: 'left', size: 1 }, { k: 'ben', at: [L.x0 + .05, L.by + L.bh + .3], text: 'Ben reads', align: 'left', size: 1 });
  else labels.push({ k: 'ana', at: [L.x0 - .14, L.sy + .58], text: 'Ana sends', align: 'right', size: 1.05 }, { k: 'ben', at: [L.x0 - .14, L.by + .57], text: 'Ben reads', align: 'right', size: 1.05 });

  /* the tube. A packet splits off Ana's row, and later becomes a word of Ben's */
  const [tx0, tx1] = L.t, along = (p, w) => tx0 + .08 + Math.max(0, Math.min(1, p)) * (tx1 - tx0 - w - .16);
  for (const m of f.tube) {
    if (m.back) { bricks.push({ k: m.k, at: [along(1 - m.p, L.aw), L.lane[1] - (narrow ? .3 : .36)], size: [L.aw, narrow ? .6 : .72], text: narrow || v === 3 || !m.need ? m.text : 'need', sub: m.need ? (narrow || v === 3 ? undefined : m.text) : m.sub, short: m.text, tone: m.tone ?? 2, heat: .95, hurt: m.bad, press: m.press, ms: pace }); continue; }
    bricks.push({ k: m.k, at: [along(m.p, L.pw), L.lane[0] - L.ph / 2], size: [L.pw, L.ph], text: m.text, sub: m.sub, short: m.short, tone: m.tone ?? 0, heat: 1, hurt: m.bad, press: m.press, focus: m.gold, from: m.from, ms: pace });
  }
  /* the long way round */
  for (const m of f.detour || []) {
    const q = m.p, x = tx0 + (tx1 - tx0) * (.38 + .24 * q), y = L.t[3] + (narrow ? .12 : .14) - L.ph * .28;
    bricks.push({ k: m.k, at: [x - L.pw / 2, y], size: [L.pw, L.ph * .78], text: m.text, tone: 3, heat: .95, ms: pace });
  }

  /* Ben: what waits behind the hole, and below it what he has read */
  for (const h of f.held) if (inside(h.i)) bricks.push({ k: h.k, at: [col(h.i) + .04, L.hy], size: [L.cw - .08, L.bh * .84], text: h.word, sub: narrow ? undefined : String((f.base ?? 100) + h.i * 100), tone: 0, heat: .85, focus: h.focus, ms: quick ? 160 : 700 });
  for (const b of f.ben) if (inside(b.i)) bricks.push({ k: b.k, at: [col(b.i) + .04, L.by], size: [L.cw - .06, L.bh], text: b.word, n: v && !narrow ? b.n : undefined, solid: true, hurt: b.bad, focus: b.focus, ms: quick ? 200 : 760 });

  boxes.push({ k: 'anaBox', kind: 'computer', at: L.ana, size: L.size, name: 'Ana', room: 1.6, act: f.ana?.act ?? .4, ring: f.ana?.ring, ringTone: 'ask', tag: f.ana?.tag, off: f.ana?.off });
  boxes.push({ k: 'benBox', kind: 'computer', at: L.ben, size: L.size, name: 'Ben', room: 1.6, act: f.bob?.act ?? .4, ring: f.bob?.ring, tag: f.bob?.tag, off: f.bob?.off });

  if (v === 3 && f.chart) {
    const [x, y, w, h] = L.chart;
    const [t, n] = f.chart.points.at(-1);
    charts.push({ k: 'win', kind: 'line', at: [x, y], size: [w, h], name: narrow ? '' : 'Window: blocks that may be on the way', x: f.chart.x, y: [0, 11], ms: quick ? 90 : 700, lines: [{ k: 'cwnd', points: f.chart.points, tone: 0 }], dots: [{ x: t, y: n, text: String(Math.floor(n)) }] });
  }
  for (const m of f.marks || []) marks.push(m);
  /* on a phone a block is too small for the board's own lettering: we write on it ourselves, without the margin */
  const own = [];
  if (narrow) for (const b of bricks) if (b.text) { own.push({ k: b.k, text: String(b.text), size: b.size, solid: b.solid, dim: b.dim }); b.text = ''; delete b.sub; delete b.short; }
  return { size: [L.w, L.h], stretch: WIDE, quick, phone: narrow, own, bricks, labels, boxes, marks, charts, crash: f.crash, jolt: f.jolt, L, f };
}

/* ---------- drawn for this lab alone ---------- */
function computer({ S, P, box, poly, lamp, blink }) {
  box(-21, -13, 0, 42, 30, 4, S.pulse * .5 + .06);
  box(-19, -15, 4, 38, 6, 30, S.pulse * .5 + S.act * .2);
  poly([P(-15, -9, 8), P(15, -9, 8), P(15, -9, 30), P(-15, -9, 30)], lamp(.14 + .3 * S.act), lamp(.5));
  for (const [i, z] of [25, 20, 15].entries()) poly([P(-11, -9, z), P(-11 + 12 + 6 * blink(i + 1, 3), -9, z), P(-11 + 12 + 6 * blink(i + 1, 3), -9, z - 2.4), P(-11, -9, z - 2.4)], lamp(.35 + .4 * S.act), null);
  for (const x of [-13, -5, 3, 11]) poly([P(x - 2, 3, 4.4), P(x + 3, 3, 4.4), P(x + 3, 8, 4.4), P(x - 2, 8, 4.4)], lamp(.2), null);
}
/* the tube, the empty places of both rows and the way round */
function under({ g, pad, X, Y, U, V, view }) {
  const { L, f } = view, k = pad.k, [a, b, c, d] = L.t, x0 = X(a), x1 = X(b), y0 = Y(c), y1 = Y(d), mid = (y0 + y1) / 2, pinch = f.narrow ? (y1 - y0) * .26 : 0, xm = (x0 + x1) / 2, wide = U(.9);
  g.strokeStyle = 'rgba(150,180,210,.16)'; g.lineWidth = 1; g.setLineDash([3 * k, 4 * k]);
  for (let i = 0; i < L.cols; i++) for (const [y, h] of [[L.sy, L.sh], [L.by, L.bh]]) { g.beginPath(); g.roundRect(X(L.x0 + i * L.cw + .07), Y(y) + 2, U(L.cw - .14), V(h) - 4, 4 * k); g.stroke(); }
  g.setLineDash([]);
  const wall = () => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(xm - wide, y0); g.bezierCurveTo(xm - wide / 2, y0, xm - wide / 2, y0 + pinch, xm, y0 + pinch); g.bezierCurveTo(xm + wide / 2, y0 + pinch, xm + wide / 2, y0, xm + wide, y0); g.lineTo(x1, y0); g.lineTo(x1, y1); g.lineTo(xm + wide, y1); g.bezierCurveTo(xm + wide / 2, y1, xm + wide / 2, y1 - pinch, xm, y1 - pinch); g.bezierCurveTo(xm - wide / 2, y1 - pinch, xm - wide / 2, y1, xm - wide, y1); g.lineTo(x0, y1); g.closePath(); };
  const fill = g.createLinearGradient(0, y0, 0, y1); fill.addColorStop(0, 'rgba(96,136,176,.34)'); fill.addColorStop(.18, 'rgba(22,36,50,.75)'); fill.addColorStop(.82, 'rgba(14,24,35,.82)'); fill.addColorStop(1, 'rgba(96,136,176,.28)');
  wall(); g.fillStyle = fill; g.fill(); g.strokeStyle = f.narrow ? rgba(FAIL, .8) : 'rgba(170,200,228,.55)'; g.lineWidth = 1.4 * k; g.stroke();
  for (const x of [x0, x1]) { g.beginPath(); g.ellipse(x, mid, 7 * k, (y1 - y0) / 2, 0, 0, 7); g.fillStyle = '#0D1721'; g.fill(); g.strokeStyle = 'rgba(170,200,228,.7)'; g.stroke(); }
  /* which way each half goes */
  g.strokeStyle = 'rgba(190,215,240,.17)'; g.lineWidth = 2 * k; g.lineCap = 'round';
  for (const [lane, dir] of [[L.lane[0], 1], [L.lane[1], -1]]) for (let i = 1; i < 6; i++) { const x = x0 + (x1 - x0) * i / 6, y = Y(lane), s = 4.5 * k; g.beginPath(); g.moveTo(x - s * dir * .6, y - s); g.lineTo(x + s * dir * .6, y); g.lineTo(x - s * dir * .6, y + s); g.stroke(); }
  if (f.detour?.length) { const p0 = X(a + (b - a) * .3), p1 = X(a + (b - a) * .7), low = y1 + V(.52); g.setLineDash([5 * k, 5 * k]); g.strokeStyle = 'rgba(214,184,255,.65)'; g.lineWidth = 1.6 * k; g.beginPath(); g.moveTo(p0, y1); g.bezierCurveTo(p0 + U(.3), low, p0 + U(.5), low, xm, low); g.bezierCurveTo(p1 - U(.5), low, p1 - U(.3), low, p1, y1); g.stroke(); g.setLineDash([]); }
}
/* the window over Ana's row, the hole in Ben's, and the timer */
function over({ g, pad, X, Y, U, V, view, words, fs }) {
  const { L, f } = view, k = pad.k, col = (i) => L.x0 + (i - f.first) * L.cw;
  if (f.window) {
    const a = Math.max(f.window[0], f.first), b = Math.min(f.window[1], f.first + L.cols, f.total);
    if (b > a) {
      const x = X(col(a)) + 1, y = Y(L.sy) - 5 * k, w = U((b - a) * L.cw) - 2, h = V(L.sh) + 10 * k + fs * 1.15;
      g.strokeStyle = 'rgba(232,242,252,.92)'; g.lineWidth = 2.2 * k; g.beginPath(); g.roundRect(x, y, w, h, 7 * k); g.stroke();
      const n = Math.floor(f.window[1] - f.window[0]), text = n === 1 ? 'window: 1' : `window: ${n}`;
      /* a small window: its name goes beside it, clear of the clock, and on a phone of "Ana sends" */
      if (w < U(2.6)) words(text, Math.max(x + w + 6 * k, view.phone ? X(L.x0) + fs * 7 : 0), y - 4 * k, 700, fs * .95, PAPER, 'left');
      else words(text, x + w - 4 * k, y - 4 * k, 700, fs * .95, PAPER, 'right');
    }
  }
  if (f.clock && f.clock.i >= f.first && f.clock.i < f.first + L.cols) {
    const x = X(col(f.clock.i)) + 8 * k, y = Y(L.sy) - 2 * k, R = Math.max(8, 10 * k), left = Math.max(0, Math.min(1, f.clock.left)), top = -Math.PI / 2;
    g.beginPath(); g.arc(x, y, R, 0, 7); g.fillStyle = '#0B141D'; g.fill(); g.lineWidth = 2.6 * k; g.strokeStyle = 'rgba(120,150,180,.35)'; g.stroke();
    g.strokeStyle = left < .25 ? rgba(FAIL, 1) : '#D5E9FC'; g.beginPath(); g.arc(x, y, R, top - Math.PI * 2 * left, top); g.stroke();
    g.lineWidth = 1.6 * k; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(top - Math.PI * 2 * left) * R * .62, y + Math.sin(top - Math.PI * 2 * left) * R * .62); g.stroke();
  }
  if (f.hole !== null && f.hole !== undefined && f.hole >= f.first && f.hole < f.first + L.cols) {
    const x = X(col(f.hole) + .05), y = Y(L.by) + 1, w = U(L.cw - .1), h = V(L.bh) - 2;
    g.fillStyle = rgba(FAIL, .12); g.strokeStyle = rgba(FAIL, .95); g.lineWidth = 2 * k; g.setLineDash([6 * k, 5 * k]); g.beginPath(); g.roundRect(x, y, w, h, 5 * k); g.fill(); g.stroke(); g.setLineDash([]);
    words('?', x + w / 2, y + h / 2 + fs * .45, 700, fs * 1.3, SOFT, 'center');
  }
  for (const m of view.own) {
    const o = pad.get('b', m.k); if (!o || o.gone) continue;
    const w = U(m.size[0]), h = V(m.size[1]), x = X(o.now.x), y = Y(o.now.y) - (o.now.up || 0) * .5 * V(1);      /* a block in flight jumps */
    g.font = `700 12px ${FONT}`;
    const z = Math.max(10.5, Math.min(13, h * .55, 12 * (w - 4) / g.measureText(m.text).width)), cx = x + w * .44, cy = y + h * .58 + z * .36;
    g.globalAlpha = (o.now.a ?? 1) * (m.dim ? .45 : 1); g.textAlign = 'center';
    if (m.solid) { g.font = `700 ${z}px ${FONT}`; g.fillStyle = INK; g.fillText(m.text, cx, cy); } else words(m.text, cx, cy, 700, z, PAPER, 'center');
    g.globalAlpha = 1;
  }
}
export const stage = (canvas, o) => createStage(canvas, { ...o, under, over, kinds: { computer: [40, computer] } });
