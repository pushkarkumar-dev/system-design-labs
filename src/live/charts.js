/* Numbers on the board: a table of values, lines, bars, points. Drawn by board.js, inside x, y, w, h in pixels.
   Every chart keeps its numbers in one flat list, so that a change of the numbers can be shown as a move.
     { kind: 'matrix', rows, cols, values: [...], range: [0, 1], tone, minus, rowNames, colNames, focus: { row, col }, show(v), round }
     { kind: 'line', lines: [{ k, points: [[x, y], ...], tone, name, soft }], x: [from, to], y: [from, to], xName, yName, xTicks, yTicks, upto, dots: [{ x, y, text, tone }] }
     { kind: 'bars', bars: [{ k, name, value, text, tone, focus }], max, across: true }
     { kind: 'points', points: [{ k, x, y, tone, text, focus, r }], x: [from, to], y: [from, to], links: [[k, k]], circles: [{ x, y, r, tone }] } */
import { FONT, INK, MONO, PAPER, SOFT, YELLOW, blend, clamp, lerp, rgba } from './ink.js';

const NIGHT = [15, 25, 36], LINE = 'rgba(150,180,210,.2)';
export const flat = (c) => (c.kind === 'matrix' ? c.values : c.kind === 'line' ? c.lines.flatMap((l) => l.points.flat()) : c.kind === 'bars' ? c.bars.map((b) => b.value) : c.points.flatMap((p) => [p.x, p.y]));

export function chart(pad, o, x, y, w, h, tone, small) {
  const { g, words, fit, font, plate } = pad, c = o.it, k = pad.k, N = (i) => (o.old && o.now.p < 1 ? lerp(o.old[i], o.data[i], o.now.p) : o.data[i]), fs = small, a0 = g.globalAlpha;
  const axis = (names = 0) => { const left = x + names, low = y + h; g.strokeStyle = 'rgba(160,186,212,.5)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(left, y); g.lineTo(left, low); g.lineTo(x + w, low); g.stroke(); };

  if (c.kind === 'matrix') {
    const T = tone(c.tone ?? 0), M = tone(c.minus ?? 1), [lo, hi] = c.range || [0, 1], cw = w / c.cols, ch = h / c.rows, gap = clamp(Math.min(cw, ch) * .08, .6, 4), much = cw > (c.show ? 26 : 1e9) && ch > 17;
    for (let r = 0; r < c.rows; r++) for (let q = 0; q < c.cols; q++) {
      const v = N(r * c.cols + q), hole = !Number.isFinite(v), t = hole ? 0 : v < 0 && lo < 0 ? clamp(v / lo, 0, 1) : clamp((v - Math.max(0, lo)) / (hi - Math.max(0, lo)), 0, 1), col = blend(NIGHT, v < 0 && lo < 0 ? M : T, .1 + .82 * t), px = x + q * cw + gap / 2, py = y + r * ch + gap / 2;
      g.fillStyle = hole ? 'rgba(150,180,210,.05)' : rgba(col); if (c.round) { g.beginPath(); g.roundRect(px, py, cw - gap, ch - gap, Math.min(4 * k, cw * .2)); g.fill(); } else g.fillRect(px, py, cw - gap, ch - gap);
      if (much && !hole) { const s = Math.min(ch * .44, cw * .34, 15 * k); if (s >= 10) { font(600, s); g.textAlign = 'center'; g.fillStyle = t > .52 ? INK : '#DCE5ED'; g.fillText(c.show(v, r, q), px + (cw - gap) / 2, py + (ch - gap) / 2 + s * .36); } }
    }
    if (c.focus) { const { row, col } = c.focus; g.strokeStyle = YELLOW; g.lineWidth = Math.max(2, 2.2 * k); const rx = col === undefined ? x : x + col * cw, ry = row === undefined ? y : y + row * ch; g.strokeRect(rx - .5, ry - .5, col === undefined ? w : cw, row === undefined ? h : ch); }
    if (c.rowNames && ch >= 12) c.rowNames.forEach((t, r) => words(t, x - 7 * k, y + (r + .5) * ch + fs * .35, c.focus?.row === r ? 700 : 600, Math.min(fs, ch * .8), c.focus?.row === r ? '#fff' : SOFT, 'right'));
    if (c.colNames && cw >= 14) c.colNames.forEach((t, q) => { const [s, z] = fit(t, t.slice(0, 3), cw - 3, fs, 600); if (s) words(s, x + (q + .5) * cw, y - 7 * k, c.focus?.col === q ? 700 : 600, z, c.focus?.col === q ? '#fff' : SOFT, 'center'); });
    return;
  }
  if (c.kind === 'bars') {
    const max = c.max ?? Math.max(1e-9, ...c.bars.map((b) => b.value)), n = c.bars.length;
    if (c.across !== false) {
      const bh = h / n; font(600, fs); const side = Math.min(w * .42, Math.max(0, ...c.bars.map((b) => g.measureText(b.name || '').width)) + 12 * k), room = w - side - (c.bars.some((b) => b.text) ? 58 * k : 6);
      c.bars.forEach((b, i) => { const by = y + i * bh + bh * .14, H = bh * .72, len = Math.max(2, room * clamp(N(i) / max, 0, 1)), T = tone(b.tone ?? 0); const [t, z] = fit(b.name || '', null, side - 8 * k, Math.min(fs, bh * .7), 600); if (t) words(t, x + side - 9 * k, by + H / 2 + z * .35, b.focus ? 700 : 600, z, b.focus ? '#fff' : SOFT, 'right');
        g.fillStyle = 'rgba(150,180,210,.08)'; g.fillRect(x + side, by, room, H); const f = g.createLinearGradient(0, by, 0, by + H); f.addColorStop(0, rgba(blend(NIGHT, T, .95))); f.addColorStop(1, rgba(blend(NIGHT, T, .7))); g.fillStyle = f; g.fillRect(x + side, by, len, H); if (b.focus) { g.strokeStyle = YELLOW; g.lineWidth = 2 * Math.max(1, k * .9); g.strokeRect(x + side - 1, by - 1, len + 2, H + 2); } if (b.text) words(b.text, x + side + len + 7 * k, by + H / 2 + fs * .36, 700, Math.min(fs, bh * .75), PAPER); });
    } else {
      const bw = w / n, foot = c.bars.some((b) => b.name) ? fs * 1.5 : 0, H = h - foot; g.fillStyle = LINE; g.fillRect(x, y + H, w, 1.2);
      c.bars.forEach((b, i) => { const bx = x + i * bw + bw * .14, W = bw * .72, len = Math.max(1.5, H * clamp(N(i) / max, 0, 1)), T = tone(b.tone ?? 0); const f = g.createLinearGradient(0, y + H - len, 0, y + H); f.addColorStop(0, rgba(blend(NIGHT, T, .96))); f.addColorStop(1, rgba(blend(NIGHT, T, .6))); g.fillStyle = f; g.fillRect(bx, y + H - len, W, len); if (b.focus) { g.strokeStyle = YELLOW; g.lineWidth = 2 * Math.max(1, k * .9); g.strokeRect(bx - 1, y + H - len - 1, W + 2, len + 1); }
        if (b.text && bw > 24) { const [t, z] = fit(b.text, null, bw - 2, fs, 700); if (t) words(t, bx + W / 2, y + H - len - 5 * k, 700, z, PAPER, 'center'); } if (b.name) { const [t, z] = fit(b.name, null, bw - 3, fs, 600); if (t) words(t, bx + W / 2, y + h - fs * .3, b.focus ? 700 : 600, z, b.focus ? '#fff' : SOFT, 'center'); } });
    }
    return;
  }
  /* lines and points stand in a field with two scales */
  const [xa, xb] = c.x, [ya, yb] = c.y, X = (v) => x + (v - xa) / (xb - xa) * w, Y = (v) => y + h - (v - ya) / (yb - ya) * h;
  if (c.kind === 'line' || c.axes) { for (const t of c.yTicks || []) { const [v, s] = Array.isArray(t) ? t : [t, String(t)]; g.fillStyle = LINE; g.fillRect(x, Y(v), w, 1); words(s, x - 7 * k, Y(v) + fs * .35, 500, fs * .94, SOFT, 'right'); } for (const t of c.xTicks || []) { const [v, s] = Array.isArray(t) ? t : [t, String(t)]; words(s, X(v), y + h + fs * 1.35, 500, fs * .94, SOFT, 'center'); } axis(); if (c.yName) words(c.yName, x + 6 * k, y - 7 * k, 600, fs, SOFT); if (c.xName) words(c.xName, x + w, y + h + fs * (c.xTicks ? 2.6 : 1.4), 600, fs, SOFT, 'right'); }
  if (c.kind === 'line') {
    let i = 0; g.save(); g.beginPath(); g.rect(x - 2, y - 14 * k, w + 4, h + 18 * k); g.clip(); const heads = [];
    for (const l of c.lines) {
      const T = tone(l.tone ?? 0), n = l.points.length, end = 1 + (n - 1) * clamp(o.now.upto ?? 1, 0, 1), pts = []; for (let q = 0; q < n; q++, i += 2) if (q < end) pts.push([X(N(i)), Y(N(i + 1))]); else if (q - end < 1 && pts.length) { const [px, py] = pts.at(-1), f = 1 - (q - end), nx = X(N(i)), ny = Y(N(i + 1)); pts.push([lerp(px, nx, f), lerp(py, ny, f)]); } if (!pts.length) continue;
      g.lineJoin = g.lineCap = 'round'; if (l.soft) g.setLineDash([5 * k, 6 * k]); for (const [lw, s] of [[5.5 * k, 'rgba(6,11,17,.8)'], [2.6 * k, rgba(T)]]) { g.lineWidth = lw; g.strokeStyle = s; g.beginPath(); pts.forEach((p, q) => (q ? g.lineTo(...p) : g.moveTo(...p))); g.stroke(); } g.setLineDash([]); g.lineCap = 'butt'; heads.push([pts.at(-1), T, l.name]);
    }
    g.restore(); for (const [[px, py], T] of heads) { g.fillStyle = rgba(T); g.beginPath(); g.arc(px, py, 4 * k, 0, 7); g.fill(); }
    /* a name stands next to the end of its line, and never on another name */
    font(700, fs); const wide = Math.max(0, ...heads.map((q) => (q[2] ? g.measureText(q[2]).width : 0))), out = heads.every(([[px]]) => px + wide + 10 * k < pad.W - 4); let low = -1e9; for (const [[px, py], T, name] of heads.filter((q) => q[2]).sort((p, q) => p[0][1] - q[0][1])) { const ty = Math.max(low + fs * 1.18, out ? py + fs * .35 : py - 9 * k); low = ty; words(name, out ? px + 9 * k : px - 2 * k, ty, 700, fs, rgba(blend(T, [255, 255, 255], .25)), out ? 'left' : 'right'); }
    for (const d of c.dots || []) { g.fillStyle = rgba(tone(d.tone ?? 'back')); g.beginPath(); g.arc(X(d.x), Y(d.y), 4.5 * k, 0, 7); g.fill(); if (d.text) words(d.text, X(d.x), Y(d.y) - 10 * k, 700, fs, PAPER, 'center'); } return;
  }
  const at = new Map(c.points.map((p, i) => [p.k ?? i, [X(N(i * 2)), Y(N(i * 2 + 1))]])); if (c.frame !== false && !c.axes) { g.strokeStyle = LINE; g.lineWidth = 1; g.strokeRect(x, y, w, h); }
  for (const q of c.circles || []) { const T = tone(q.tone ?? 0); g.beginPath(); g.ellipse(X(q.x), Y(q.y), q.r / (xb - xa) * w, q.r / (yb - ya) * h, 0, 0, 7); g.fillStyle = rgba(T, .08); g.fill(); g.strokeStyle = rgba(T, .6); g.lineWidth = 1.4 * k; g.setLineDash([4, 5]); g.stroke(); g.setLineDash([]); }
  g.lineWidth = 1.5 * k; for (const [p, q, t] of c.links || []) { const A = at.get(p), B = at.get(q); if (!A || !B) continue; g.strokeStyle = t === undefined ? 'rgba(160,186,212,.35)' : rgba(tone(t), .9); g.beginPath(); g.moveTo(...A); g.lineTo(...B); g.stroke(); }
  c.points.forEach((p, i) => { const [px, py] = at.get(p.k ?? i), r = (p.r ?? 4.5) * k, T = tone(p.tone ?? 0); g.globalAlpha = a0 * (p.dim ? .3 : 1); if (p.focus) { g.strokeStyle = YELLOW; g.lineWidth = 2.4 * k; g.beginPath(); g.arc(px, py, r + 4 * k, 0, 7); g.stroke(); } g.fillStyle = 'rgba(6,11,17,.7)'; g.beginPath(); g.arc(px, py, r + 1.4 * k, 0, 7); g.fill(); g.fillStyle = rgba(T); g.beginPath(); g.arc(px, py, r, 0, 7); g.fill(); if (p.text) { font(600, fs); const off = r + (p.focus ? 8 : 5) * k, right = px + g.measureText(p.text).width + off > x + w; words(p.text, right ? px - off : px + off, py + fs * .35, p.focus ? 700 : 600, fs, p.focus ? '#fff' : '#D5DCE2', right ? 'right' : 'left'); } g.globalAlpha = a0; });
}
