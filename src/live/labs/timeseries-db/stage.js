/* What this lab draws: the curve that arrives, the lamps that say which bits are written, the wall of bits on the disk,
   and for v3 the chart with its bars and the three boxes of the store. board.js gives the canvas, the clock and the look.

   view.ts  { curve: { pts: [[slot, value]], slots, y: [lo, hi], now, gaps: [slot], tags: [[slot, words, bad]] },
              card: { time, value, note },
              rows: [{ k, name, short, code, head, tone, count, bad }]      the lamps: the bits that are written
              xor: { old, now, changed, before, after }                     the old value laid on the new one
              wall: { strips: [{ k, t, th, v, vh, bad }], total, per, fresh: [keys that fall now], name }
              chart: { line: [[x, value]], bars: [{ k, x, w, avg, min, max, text, bad }], y, gone, sweep, name, ticks: [[x, words]] }
              numbers: { k, title, list: [[name, value, hot]] }
              shelf: [{ k, name, short, n, bytes, gone, focus }] } */
import { createStage as board } from '../../board.js';
import { EASE, INK, PAPER, SHADE, SOFT, YELLOW, FAIL, GOLD, blend, clamp, lerp, rgba } from '../../ink.js';

export const TIME = [124, 188, 255], VALUE = [255, 185, 138];
const NIGHT = [12, 21, 31], WHITE = [255, 255, 255], HUE = { time: TIME, value: VALUE };

export function createStage(canvas, o = {}) {
  let snap = true, born = new Map(), codes = new Map(), falls = new Map(), places = new Map(), sweeps = new Map(), last = null;

  /* how far a thing is on its way, 0 to 1. A thing that is there already when the picture is set at once is at 1 */
  const since = (pad, map, key, sig, ms, wait = 0) => {
    let q = map.get(key); if (!q || q.sig !== sig) map.set(key, q = { sig, t: snap || pad.calm ? -1e9 : pad.time + wait / 1000 });
    return clamp((pad.time - q.t) * 1000 / ms, 0, 1);
  };

  function panel(g, x, y, w, h, k, fill = 'rgba(7,13,20,.62)', edge = 'rgba(150,184,218,.22)') { g.beginPath(); g.roundRect(x, y, w, h, Math.min(8 * k, 12)); g.fillStyle = fill; g.fill(); g.lineWidth = 1.2; g.strokeStyle = edge; g.stroke(); }

  /* ---------- the curve: what arrives ---------- */
  function curve(api, x, y, w, h) {
    const { g, pad, view, words, plate, fs } = api, c = view.ts.curve, k = pad.k; if (!c) return;
    const [lo, hi] = c.y, X = (i) => x + 8 * k + (i + .5) / c.slots * (w - 16 * k), Y = (v) => y + h - 8 * k - (v - lo) / (hi - lo || 1) * (h - 16 * k);
    panel(g, x, y, w, h, k);
    g.strokeStyle = 'rgba(150,180,210,.16)'; g.lineWidth = 1; for (const i of c.gaps || []) { g.setLineDash([3 * k, 4 * k]); g.strokeStyle = 'rgba(255,122,102,.55)'; g.beginPath(); g.moveTo(X(i), y + 5 * k); g.lineTo(X(i), y + h - 5 * k); g.stroke(); g.setLineDash([]); }
    g.lineJoin = 'round'; g.lineWidth = 2 * k; g.strokeStyle = 'rgba(226,238,248,.55)'; g.beginPath(); let pen = false, prev = -9; for (const [i, v] of c.pts) { if (pen && i - prev < 1.5) g.lineTo(X(i), Y(v)); else g.moveTo(X(i), Y(v)); pen = true; prev = i; } g.stroke();
    const r = clamp((w - 16 * k) / c.slots * .28, 1.6, 4.5 * k);
    for (const [i, v] of c.pts) { const s = since(pad, born, 'p' + i, v, 380); g.fillStyle = '#E2EEF8'; g.beginPath(); g.arc(X(i), lerp(y + 4 * k, Y(v), EASE.fall(s)), r, 0, 7); g.fill(); }
    if (c.now !== undefined && c.now !== null) { const p = c.pts.find(([i]) => i === c.now); if (p) { g.lineWidth = 2.4 * k; g.strokeStyle = YELLOW; g.beginPath(); g.arc(X(p[0]), Y(p[1]), r + 4 * k, 0, 7); g.stroke(); } }
    for (const [i, t, bad] of c.tags || []) { const p = c.pts.find(([j]) => j === i); const z = Math.max(11, fs * .92); g.font = `700 ${z}px Archivo`; const wide = g.measureText(t).width + z; plate(t, clamp(X(i), x + wide / 2 + 2, x + w - wide / 2 - 2), clamp((p ? Y(p[1]) : y + h / 2) - z * 1.25, y + z, y + h - z), z, bad ? '#F3D6CF' : SHADE, bad ? '#51150A' : '#E3E8EC'); }
  }

  /* the point that is being written, in words */
  function card(api, x, y, w, h) {
    const { g, pad, view, words, fs } = api, c = view.ts.card, k = pad.k; if (!c) return; panel(g, x, y, w, h, k);
    const big = clamp(h * .3, 13, 30 * k), small = Math.max(11, fs * .92), note = c.note && h * .56 > small * 3, second = !note && c.bad ? c.note : c.time;
    words(c.value, x + w / 2, y + h * (note ? .44 : .5), 800, big, rgba(blend(VALUE, WHITE, .35)), 'center');
    words(second, x + w / 2, y + h * (note ? .44 : .5) + small * 1.35, 600, small, rgba(blend(TIME, WHITE, .3)), 'center');
    if (note) words(c.note, x + w / 2, y + h - small * .5, 500, small, SOFT, 'center');
  }

  /* ---------- the lamps: one lamp for every bit that is written ---------- */
  function lampGrid(api, x, w, lines) { const { pad } = api, cols = pad.narrow ? 32 : 39, step = w / cols; return { cols, step, at: (j, y, rowH) => [x + (j % cols + .5) * step, y + (Math.floor(j / cols) + .5) * rowH / lines] }; }
  function lamp(g, cx, cy, r, tone, one, mark, a = 1) {
    g.globalAlpha = a; g.fillStyle = one ? rgba(mark ? blend(tone, WHITE, .5) : tone) : rgba(blend(NIGHT, tone, .34));
    g.beginPath(); if (mark) g.roundRect(cx - r, cy - r, r * 2, r * 2, r * .35); else g.arc(cx, cy, r, 0, 7); g.fill();
    if (one) { g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(cx - r * .3, cy - r * .32, r * .28, 0, 7); g.fill(); } else { g.strokeStyle = rgba(tone, .55); g.lineWidth = 1; g.stroke(); }
    g.globalAlpha = 1;
  }
  function rows(api, x, y, w, h) {
    const { g, pad, view, words, fs } = api, list = view.ts.rows, k = pad.k; if (!list?.length) return;
    const labW = pad.narrow ? 40 : 92 * k, cntW = pad.narrow ? 46 : 84 * k, rowH = h / list.length, lines = pad.narrow ? 3 : 2, grid = lampGrid(api, x + labW, w - labW - cntW, lines);
    list.forEach((row, n) => {
      const ry = y + n * rowH, tone = HUE[row.tone], inner = rowH - 8 * k, r = clamp(Math.min(grid.step * .4, inner / lines * .36), 1.6, 11 * k);
      panel(g, x, ry + 3 * k, w, rowH - 6 * k, k, 'rgba(7,13,20,.6)', rgba(tone, .24));
      const z = Math.max(11, fs); words(row.name, x + 10 * k, ry + rowH / 2 + z * .36, 700, z, rgba(blend(tone, WHITE, .35)));
      /* the empty places, so that one lamp of 64 looks like little */
      const free = pad.narrow ? 64 : 78; g.strokeStyle = 'rgba(150,184,218,.14)'; g.lineWidth = 1; for (let j = row.code.length; j < free; j++) { const [cx, cy] = grid.at(j, ry + 4 * k, inner); g.beginPath(); g.arc(cx, cy, r * .72, 0, 7); g.stroke(); }
      const s = since(pad, codes, row.k, row.code + (row.stamp ?? ''), 420);
      for (let j = 0; j < row.code.length; j++) { const [cx, cy] = grid.at(j, ry + 4 * k, inner), p = clamp(s * 1.6 - j / Math.max(1, row.code.length) * .6, 0, 1); if (p > 0) lamp(g, cx, cy, r * (p < 1 ? EASE.pop(p) : 1), tone, row.code[j] === '1', j < row.head); }
      words(row.count, x + w - 8 * k, ry + rowH / 2 + z * .36, 800, z, row.bad ? '#FF9A88' : PAPER, 'right');
      places.set(row.tone, { grid, y: ry + 4 * k, h: inner, r });
    });
  }

  /* the old value, the new one, and under them only the places that differ */
  function xor(api, x, y, w, h) {
    const { g, pad, view, words, fs, plate } = api, q = view.ts.xor, k = pad.k; if (!q) return;
    const labW = pad.narrow ? 46 : 92 * k, lines = pad.narrow ? 2 : 1, cols = 64 / lines, step = (w - labW - 8 * k) / cols, rowH = h / 3, z = Math.max(11, fs);
    const at = (j, n) => [x + labW + (j % cols + .5) * step, y + n * rowH + (Math.floor(j / cols) + .5) * (rowH - 6 * k) / lines + 3 * k];
    const names = ['before', 'now', 'changed'], s = since(pad, codes, 'xor', q.old + q.now + q.changed, 1400);
    [q.old, q.now, q.changed].forEach((bits, n) => {
      const ry = y + n * rowH; panel(g, x, ry + 2 * k, w, rowH - 4 * k, k, n === 2 ? 'rgba(33,27,22,.82)' : 'rgba(7,13,20,.6)', rgba(VALUE, n === 2 ? .55 : .2));
      words(names[n], x + 8 * k, ry + rowH / 2 + z * .36, 700, z, n === 2 ? rgba(blend(VALUE, WHITE, .35)) : SOFT);
      const r = clamp(Math.min(step * .4, (rowH - 8 * k) / lines * .34), 1.5, 9 * k);
      for (let j = 0; j < 64; j++) {
        let [cx, cy] = at(j, n); const one = bits[j] === '1';
        if (n === 2) { const p = clamp((s - .35) * 1.8 - j / 200, 0, 1); if (!one) { g.strokeStyle = 'rgba(150,184,218,.16)'; g.beginPath(); g.arc(cx, cy, r * .7, 0, 7); g.stroke(); continue; } if (p <= 0) continue; const [, from] = at(j, 1); lamp(g, cx, lerp(from, cy, EASE.glide(p)), r, VALUE, true, false); continue; }
        lamp(g, cx, cy, r, VALUE, one, false, n === 0 ? .8 : 1);
      }
    });
    /* the window: from the first difference to the last one */
    if (q.before !== undefined && s > .8) {
      const ry = y + 2 * rowH + 1, from = q.before, to = 63 - q.after;
      g.strokeStyle = YELLOW; g.lineWidth = 2.2 * k;
      for (let line = Math.floor(from / cols); line <= Math.floor(to / cols); line++) { const a = Math.max(from, line * cols), b = Math.min(to, line * cols + cols - 1), [x1] = at(a, 2), [x2] = at(b, 2), [, cy] = at(a, 2), tall = (rowH - 6 * k) / lines; g.beginPath(); g.roundRect(x1 - step / 2, cy - tall / 2 + 1, x2 - x1 + step, tall - 2, 4 * k); g.stroke(); }
    }
  }

  /* ---------- the wall: what is on the disk ---------- */
  function wall(api, x, y, w, h) {
    const { g, pad, view, words, fs } = api, q = view.ts.wall, k = pad.k; if (!q) return;
    const z = Math.max(11, fs), head = z * 1.7, per = pad.narrow ? 64 : 128, cw = (w - 12 * k) / per, room = h - head - 6 * k, ch = clamp(room / 24, 3, cw * 1.4), visible = Math.floor(room / ch);
    panel(g, x, y, w, h, k);
    words(q.name || 'on the disk', x + 8 * k, y + head * .72, 700, z, PAPER);
    const right = [q.total, q.per].filter(Boolean); words(right.join(pad.narrow ? '  ' : '    '), x + w - 8 * k, y + head * .72, 700, z, q.bad ? '#FF9A88' : PAPER, 'right');
    const all = q.strips.reduce((n, s) => n + s.t.length + s.v.length, 0) + (q.skip || 0), rowsAll = Math.ceil(all / per), first = Math.max(0, rowsAll - visible), x0 = x + 6 * k, y0 = y + head;
    let at = q.skip || 0; const fresh = new Set(q.fresh || []);
    const cell = (i) => [x0 + (i % per) * cw, y0 + (Math.floor(i / per) - first) * ch];
    for (const strip of q.strips) {
      const n = strip.t.length + strip.v.length, start = at; at += n; if (Math.floor((start + n - 1) / per) < first) continue;
      const p = fresh.has(strip.k) ? since(pad, falls, strip.k, strip.t + strip.v, 760, (q.fresh.indexOf(strip.k)) * Math.min(90, 900 / q.fresh.length)) : 1;
      for (let j = 0; j < n; j++) {
        const i = start + j, time = j < strip.t.length, bit = time ? strip.t[j] : strip.v[j - strip.t.length]; let [cx, cy] = cell(i); if (cy < y0 - .1) continue;
        const tone = time ? TIME : VALUE, color = strip.bad ? (bit === '1' ? FAIL : blend(NIGHT, FAIL, .5)) : bit === '1' ? tone : blend(NIGHT, tone, .36);
        let cwid = cw - Math.min(1, cw * .16), chei = ch - Math.min(1, ch * .18);
        if (p < 1) { const from = places.get(time ? 'time' : 'value'); if (from) { const jj = time ? j : j - strip.t.length, [lx, ly] = from.grid.at(jj, from.y, from.h), e = EASE.glide(clamp(p * 1.35 - (jj % 77) / 220, 0, 1)); if (e <= 0) continue; cx = lerp(lx - cwid / 2, cx, e); cy = lerp(ly - chei / 2, cy, e); const size = lerp(from.r, 0, e); cwid = Math.max(cwid, size); chei = Math.max(chei, size); } }
        g.fillStyle = rgba(color); g.fillRect(cx, cy, cwid, chei);
      }
      if (strip.focus && p >= 1) { g.strokeStyle = YELLOW; g.lineWidth = 2 * k; let a = start; while (a < start + n) { const [cx, cy] = cell(a), len = Math.min(start + n - a, per - a % per); if (cy >= y0 - .1) g.strokeRect(cx - 1, cy - 1, len * cw + 1, ch + 1); a += len; } }
    }
    if (first > 0) { g.fillStyle = 'rgba(14,24,35,.75)'; g.fillRect(x0, y0 - 1, per * cw, ch * .7); }
  }

  /* ---------- v3: a chart over a long time ---------- */
  function chart(api, x, y, w, h) {
    const { g, pad, view, words, fs } = api, c = view.ts.chart, k = pad.k; if (!c) return; panel(g, x, y, w, h, k);
    const z = Math.max(11, fs), [lo, hi] = c.y, left = x + 8 * k, wide = w - 16 * k, top = y + z * 1.9, low = y + h - z * 1.7, X = (v) => left + v * wide, Y = (v) => low - (v - lo) / (hi - lo || 1) * (low - top);
    words(c.name, x + 8 * k, y + z * 1.25, 700, z, PAPER); if (c.right) words(c.right, x + w - 8 * k, y + z * 1.25, 700, z, c.bad ? '#FF9A88' : PAPER, 'right');
    g.strokeStyle = 'rgba(160,186,212,.3)'; g.lineWidth = 1; g.beginPath(); g.moveTo(left, low + 1); g.lineTo(left + wide, low + 1); g.stroke();
    for (const [v, t] of c.ticks || []) words(t, clamp(X(v), left + 18 * k, left + wide - 18 * k), y + h - z * .45, 500, z * .95, SOFT, v <= .01 ? 'left' : v >= .99 ? 'right' : 'center');
    const gone = c.gone ?? 0, ease = since(pad, sweeps, 'gone' + (c.k || ''), gone, 900);
    if (c.line) { g.lineWidth = 1.4 * k; g.lineJoin = 'round'; for (const [from, to, color] of [[0, gone, `rgba(150,170,190,${.55 * (1 - ease)})`], [gone, 1.01, 'rgba(226,238,248,.75)']]) { g.strokeStyle = color; g.beginPath(); let pen = false; for (const [px, v] of c.line) { if (px < from || px >= to) continue; const yy = Y(v) + (to === gone ? ease * (low - Y(v)) * .9 : 0); if (pen) g.lineTo(X(px), yy); else g.moveTo(X(px), yy); pen = true; } g.stroke(); } }
    if (c.dots) for (const [px, v] of c.line) { g.fillStyle = '#E2EEF8'; g.beginPath(); g.arc(X(px), Y(v), 4 * k, 0, 7); g.fill(); }
    const s = c.bars ? since(pad, sweeps, 'bars', c.bars.map((b) => b.k + ':' + b.avg.toFixed(2)).join(), 1100) : 1;
    (c.bars || []).forEach((b, i) => {
      const p = clamp(s * 1.8 - i / c.bars.length * .8, 0, 1); if (p <= 0) return; const e = EASE.out(p), bx = X(b.x) + 1, bw = Math.max(2, b.w * wide - 2), mid = Y(b.avg), tone = b.bad ? FAIL : TIME;
      g.fillStyle = rgba(tone, .22); g.fillRect(bx, lerp(mid, Y(b.max), e), bw, Math.max(1, (Y(b.min) - Y(b.max)) * e)); g.fillStyle = rgba(tone, .95); g.fillRect(bx, mid - 2 * k, bw, 4 * k);
      g.strokeStyle = rgba(tone, .7); g.lineWidth = 1; g.beginPath(); g.moveTo(bx, lerp(mid, Y(b.max), e)); g.lineTo(bx + bw, lerp(mid, Y(b.max), e)); g.stroke();
      if (b.focus) { g.strokeStyle = YELLOW; g.lineWidth = 2 * k; g.strokeRect(bx - 1, Y(b.max) - 1, bw + 2, Math.max(3, Y(b.min) - Y(b.max)) + 2); }
    });
    for (const [px, v, t, bad] of c.notes || []) { const zz = Math.max(11, fs * .95); g.font = `700 ${zz}px Archivo`; const wid = g.measureText(t).width + zz; api.plate(t, clamp(X(px), x + wid / 2 + 3, x + w - wid / 2 - 3), clamp(Y(v) - zz, top + zz * .8, low - zz), zz, bad ? '#F3D6CF' : SHADE, bad ? '#51150A' : '#E3E8EC'); }
    if (c.sweep !== undefined && !pad.calm && !snap) { const p = since(pad, sweeps, 'light' + c.sweep, 1, 1600); if (p < 1) { const bx = X(p); g.fillStyle = 'rgba(124,188,255,.16)'; g.fillRect(left, top, bx - left, low - top); g.fillStyle = '#E2EEF8'; g.fillRect(bx - 1.2, top, 2.4, low - top); pad.light('ask', bx, (top + low) / 2, 26 * k, .8); } }
  }

  /* four numbers that stand for many points */
  function numbers(api, x, y, w, h) {
    const { g, pad, view, words, fs } = api, q = view.ts.numbers, k = pad.k; if (!q) return;
    const z = Math.max(11, fs), head = z * 1.8; panel(g, x, y, w, h, k, 'rgba(7,13,20,.75)', 'rgba(124,188,255,.4)'); words(q.title, x + 10 * k, y + head * .72, 700, z, PAPER);
    const bw = (w - 8 * k) / q.list.length;
    q.list.forEach(([name, value, hot], i) => {
      const bx = x + 4 * k + i * bw + 3 * k, by = y + head, bh = h - head - 6 * k; g.beginPath(); g.roundRect(bx, by, bw - 6 * k, bh, 6 * k); g.fillStyle = hot ? '#31405A' : 'rgba(150,184,218,.09)'; g.fill(); if (hot) { g.strokeStyle = YELLOW; g.lineWidth = 2 * k; g.stroke(); }
      const big = clamp(bh * .36, 12, 30 * k), s = since(pad, codes, q.k + i, value, 380);
      words(value, bx + (bw - 6 * k) / 2, by + bh * .45 + big * .2 - (1 - EASE.out(s)) * 8 * k, 800, big, PAPER, 'center');
      words(name, bx + (bw - 6 * k) / 2, by + bh - Math.max(5, z * .5), 600, Math.max(11, z * .9), SOFT, 'center');
    });
  }

  /* what the store holds, in three boxes */
  function shelf(api, x, y, w, h) {
    const { g, pad, view, words, fs } = api, list = view.ts.shelf, k = pad.k; if (!list) return;
    const z = Math.max(11, fs), bw = w / list.length;
    list.forEach((b, i) => {
      const bx = x + i * bw + 3 * k, wide = bw - 6 * k, gone = !!b.gone;
      panel(g, bx, y, wide, h, k, gone ? 'rgba(10,16,24,.4)' : 'rgba(20,32,46,.85)', b.focus ? YELLOW : gone ? 'rgba(150,184,218,.14)' : 'rgba(150,184,218,.34)');
      const c = gone ? '#7F8B97' : PAPER, name = pad.narrow && b.short ? b.short : b.name;
      words(name, bx + wide / 2, y + h * .24 + z * .2, 700, z, c, 'center');
      const big = clamp(h * .26, 12, 26 * k); words(b.n, bx + wide / 2, y + h * .57 + big * .2, 800, Math.min(big, z * 1.35), gone ? '#7F8B97' : rgba(blend(i ? TIME : VALUE, WHITE, .35)), 'center');
      words(b.bytes, bx + wide / 2, y + h - Math.max(6, h * .12), 600, z * .95, gone ? '#7F8B97' : SOFT, 'center');
    });
  }

  function under(api) {
    const { pad, view } = api, q = view.ts; if (!q) return;
    const k = pad.k, W = pad.W, H = pad.H, m = pad.narrow ? 5 : 14 * k, w = W - 2 * m;
    if (view !== last) last = view;
    if (q.chart) {
      const chartH = (H - 2 * m) * (q.numbers || q.shelf ? .66 : 1); chart(api, m, m, w, chartH - (q.numbers || q.shelf ? m * .6 : 0));
      const by = m + chartH, bh = H - by - m; if (q.numbers) numbers(api, m, by, w, bh); else shelf(api, m - 3 * k, by, w + 6 * k, bh);
    } else {
      const ch = (H - 2 * m) * (pad.narrow ? .2 : .22), cardW = pad.narrow ? 88 : 150 * k, gap = 6 * k;
      curve(api, m, m, w - cardW - gap, ch); card(api, m + w - cardW, m, cardW, ch);
      const ly = m + ch + gap, lh = (H - 2 * m) * .3; places.clear();
      if (q.xor) xor(api, m, ly, w, lh * 1.12); else rows(api, m, ly, w, lh);
      const wy = ly + lh * (q.xor ? 1.12 : 1) + gap; wall(api, m, wy, w, H - m - wy);
    }
    snap = false;
  }

  const stage = board(canvas, { ...o, under }), set = stage.set;
  stage.set = (view, how) => { if (how?.instant) { snap = true; born.clear(); codes.clear(); falls.clear(); sweeps.clear(); } set(view, how); };
  return stage;
}
