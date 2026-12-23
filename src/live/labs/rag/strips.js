/* The picture of the search: a question card, the handbook as 54 paper strips, and columns in which the strips fly into an
   order. The same strip is the same paper in every column, joined by a thread. The strip that holds the answer has a green edge.
   Drawn for this lab. Letters and movement come from ../../ink.js.

   A view is a plain object:
     ask      { who, text, numbers: [..] }          the question card. numbers: 8 of the 384 numbers of the question
     machine  'E-47'                                a washing machine with this on its display
     pile     { slips: [{ i, title, numbers, tokens, read, length }], right: [i], look: 'grid' | 'stack' | 'none', numbers, sweep }
     cols     [{ id, name, short, sub, rows: [{ i, place, title, text, from, score, right, hot, hits: [words], unread }],
                verdict: { text, short, tone: 'ok' | 'bad' | 'plain' } }]        rows: the whole list, best first
     threads  true        a thread for every strip that stands in two columns next to each other
     line     { col, above, text }                  a line in a column: the first `above` rows are over it
     stamp    { col, text, short }                  across a column
     quick    true under traffic */
import { FONT, GOOD, INK, MONO, PAPER, SOFT, YELLOW, clamp, createPad, rgba, lerp } from '../../ink.js';

const GREEN = '#2F9E5B', NOTE = '#4A5967', FADE = '#9AA6B1', MARK = '#BFE0FF';

export function createStage(canvas, { calm = false } = {}) {
  let view = null, raw = null, at = null, first = true;
  const pad = createPad(canvas, { calm, layout: () => { if (raw) set(raw, { instant: true }); }, draw }), { g, font } = pad;
  /* letters on paper: no dark edge, the paper is the edge */
  const ink = (t, x, y, w, s, color = INK, align = 'left', f = FONT) => { font(w, s, f); g.textAlign = align; g.fillStyle = color; g.fillText(t, x, y); return g.measureText(t).width; };
  /* a size that grows with the screen and is never too small to read */
  const px = (n) => Math.max(10.5, n * at.s);
  const blend = (a, b, t) => rgba(a.map((v, i) => lerp(v, b[i], t)));
  /* as many letters as fit into `room`, with a mark that there are more */
  const clip = (t, room, s, w = 500) => { font(w, s); if (g.measureText(t).width <= room) return t; let a = 0, b = t.length; while (a < b) { const m = (a + b + 1) >> 1; if (g.measureText(t.slice(0, m) + '…').width <= room) a = m; else b = m - 1; } return t.slice(0, a).trimEnd() + '…'; };

  /* ---------- where things stand ---------- */
  function layout(v) {
    const { W, H, narrow, k } = pad, s = narrow ? 1 : clamp(k, .8, 1.5), edge = narrow ? 5 : 12 * s, ask = { x: edge, y: narrow ? 4 : 8 * s, w: W - 2 * edge, h: narrow ? 32 : 46 * s };
    const top = ask.y + ask.h + (narrow ? 6 : 12 * s), cols = v.cols || [], stack = !narrow && cols.length && v.pile?.look !== 'none' ? { x: edge, y: top, w: cols.length > 2 ? 58 * s : 96 * s, h: H - top - edge } : null;
    const left = stack ? stack.x + stack.w + 16 * s : edge, room = W - left - edge, gap = narrow ? 7 : (v.threads ? 30 : 22) * s;
    const n = Math.max(1, cols.length), w = Math.min(n === 1 ? 540 * s : 360 * s, (room - gap * (n - 1)) / n), x0 = left + (room - w * n - gap * (n - 1)) / 2;
    const head = narrow ? 30 : 38 * s, foot = narrow ? 20 : 28 * s, slots = narrow ? 4 : 6, under = v.line ? (narrow ? 9 : 15 * s) : 0, rh = Math.min((H - top - head - foot - under - edge / 2) / slots, 56 * s);
    return { W, H, narrow, s, edge, ask, top, stack, left, room, gap, w, x0, head, foot, slots, rh };
  }
  /* which rows of a list are shown: the first ones, and the one with the answer at its real place when it is further down */
  function shown(col) {
    const rows = col.rows, far = rows.findIndex((r, j) => r.right && j >= at.slots);
    return far < 0 ? rows.slice(0, at.slots).map((r, j) => ({ r, j, slot: j })) : [...rows.slice(0, at.slots - 1).map((r, j) => ({ r, j, slot: j })), { r: rows[far], j: far, slot: at.slots - 1, far: true }];
  }

  function set(next, { instant = false, fx = true } = {}) {
    raw = next; view = next; if (!pad.W) return; at = layout(view);
    const v = view, show = pad.begin(instant || first) && fx, q = !!v.quick, go = ['glide', q ? 380 : 850], soon = ['out', q ? 160 : 300];
    first = false;
    if (v.ask) { pad.item('q', '', v.ask, { ...at.ask, a: 1 }, { all: go, a: soon }, { a: 0 }); const card = pad.get('q', ''); if (card && card.said !== v.ask.text) { card.said = v.ask.text; card.since = show ? pad.time : -9; } }
    if (v.machine) pad.item('m', '', v, { a: 1 }, { a: soon }, { a: 0 });

    /* the strips: a big table of them, or a narrow pile beside the columns */
    const slips = v.pile?.slips || [], look = v.pile?.look || 'none', right = new Set(v.pile?.right || []);
    if (look !== 'none' && (look === 'grid' || at.stack)) slips.forEach((p, n) => {
      let to;
      if (look === 'grid') { const per = at.narrow ? 6 : 6, lines = Math.ceil(slips.length / per), gx = at.narrow ? 3 : 7 * at.s, gy = at.narrow ? 3 : 5 * at.s, h = Math.min((at.H - at.top - at.edge - gy * (lines - 1)) / lines, 36 * at.s), w = (at.W - 2 * at.edge - gx * (per - 1)) / per, y0 = at.top + Math.max(0, (at.H - at.top - at.edge - lines * h - (lines - 1) * gy) / 2); to = { x: at.edge + (n % per) * (w + gx), y: y0 + Math.floor(n / per) * (h + gy), w, h }; }
      else { const a = at.stack, step = Math.min((a.h - 34 * at.s) / slips.length, 7 * at.s), h = Math.max(1.5, step - 1.6); to = { x: a.x, y: a.y + 30 * at.s + n * step, w: a.w, h }; }
      pad.item('s', p.i, { ...p, right: right.has(p.i), numbers: v.pile.numbers }, { ...to, a: 1 }, { all: ['glide', q ? 320 : 700, show && !q ? n * 7 : 0], a: soon }, { a: 0, y: to.y - 14 });
    });

    /* the rows of the columns. A strip that is new in a column comes out of the pile, or out of the column before */
    const boxes = [];
    (v.cols || []).forEach((col, c) => {
      const x = at.x0 + c * (at.w + at.gap), y0 = at.top + at.head, gapAt = v.line?.col === col.id ? v.line.above : -1, extra = at.narrow ? 9 : 15 * at.s;
      pad.item('h', col.id, col, { x, y: at.top, w: at.w, a: 1 }, { all: go, a: soon }, { a: 0 });
      shown(col).forEach(({ r, j, slot, far }, n) => {
        const to = { x, y: y0 + slot * at.rh + (gapAt >= 0 && j >= gapAt ? extra : 0), w: at.w, h: at.rh - (at.narrow ? 3 : 6 * at.s) };
        const key = col.id + ':' + r.i, before = c ? (v.cols[c - 1].id + ':' + r.i) : null, source = (before && pad.get('r', before)) || (col.of && pad.get('r', col.of + ':' + r.i)) || pad.get('s', r.i);
        const old = pad.get('r', key), enter = source ? { x: source.to.x, y: source.to.y, w: source.to.w, h: source.to.h, a: source.type === 's' ? .2 : 1 } : { a: 0, x: to.x - 30, y: to.y };
        const late = show && (!old || old.gone) ? n * (q ? 25 : 90) : 0, fade = gapAt >= 0 && j >= gapAt ? 1 : 0;
        pad.item('r', key, { ...r, far, place: r.place, col: col.id }, { ...to, a: 1, fade, hot: r.hot ? 1 : 0, dim: r.dim ? 1 : 0 }, { all: ['glide', q ? 380 : 850, late], a: ['out', 220, late], fade: ['out', 300, late], hot: soon, dim: soon }, enter);
      });
      boxes.push({ col, x, y0 });
    });
    if (v.line) { const b = boxes.find((z) => z.col.id === v.line.col); if (b) pad.item('l', '', v.line, { x: b.x, w: at.w, y: b.y0 + v.line.above * at.rh + (at.narrow ? 3 : 4.5 * at.s), a: 1 }, { all: go, a: soon }, { a: 0 }); }
    if (v.stamp) { const b = boxes.find((z) => z.col.id === v.stamp.col); if (b) pad.item('t', v.stamp.col, v.stamp, { x: b.x + at.w / 2, y: b.y0 + at.rh * (at.slots / 2), a: 1, size: 1 }, { all: ['pop', q ? 260 : 450, show && !q ? 420 : 0], a: ['out', 250, show && !q ? 420 : 0] }, { a: 0, size: 1.8 }); }
    for (const c of v.cols || []) if (c.verdict) { const b = boxes.find((z) => z.col === c); pad.item('v', c.id, c.verdict, { x: b.x, y: b.y0 + at.slots * at.rh + (v.line?.col === c.id ? (at.narrow ? 9 : 15 * at.s) : 0), a: 1 }, { all: go, a: ['out', 260, show && !q ? 650 : 0] }, { a: 0 }); }
    pad.end();
  }

  /* ---------- drawing ---------- */
  const bars = (nums, x, y, w, h) => { const bw = w / nums.length; nums.forEach((n, i) => { const t = clamp(Math.abs(n) * 7, .12, 1); g.fillStyle = n < 0 ? '#C8782F' : '#3D7FC4'; g.fillRect(x + i * bw, y + (h - t * h), Math.max(1, bw - 1), t * h); }); };

  function drawAsk(o) {
    const n = o.now, it = o.it, { narrow, s } = at; g.globalAlpha = n.a; g.fillStyle = PAPER; g.beginPath(); g.roundRect(n.x, n.y, n.w, n.h, narrow ? 7 : 10 * s); g.fill();
    const who = it.who, ws = narrow ? 11 : px(12.5), size = narrow ? 13 : px(17), mid = n.y + n.h / 2; let x = n.x + (narrow ? 7 : 12 * s);
    font(800, ws); const ww = g.measureText(who).width; g.fillStyle = INK; g.beginPath(); g.roundRect(x, mid - ws * .9, ww + 12 * (narrow ? 1 : s), ws * 1.8, 5); g.fill(); ink(who, x + 6 * (narrow ? 1 : s), mid + ws * .36, 800, ws, PAPER); x += ww + 12 * (narrow ? 1 : s) + (narrow ? 6 : 12 * s);
    const barsWide = it.numbers ? (narrow ? 50 : 150 * s) : 0, roomFor = n.x + n.w - x - barsWide - 10;
    font(700, size); const fit = Math.min(size, Math.max(10.5, size * roomFor / g.measureText(it.text).width)), since = pad.time - (o.since ?? -9), typed = calm || since > 1 ? it.text : it.text.slice(0, Math.ceil(it.text.length * clamp(since / .7, 0, 1)));
    ink(clip(typed, roomFor, fit, 700), x, mid + fit * .36, 700, fit);
    if (it.numbers) { const bx = n.x + n.w - barsWide - (narrow ? 4 : 10 * s); bars(it.numbers, bx, n.y + 5, barsWide, narrow ? 12 : 20 * s); ink(narrow ? '384' : '384 numbers', bx + barsWide / 2, n.y + n.h - (narrow ? 4 : 6 * s), 600, narrow ? 10.5 : px(11), NOTE, 'center'); }
    g.globalAlpha = 1;
  }

  function drawMachine(o) {
    const { W, H, narrow, s, top, edge } = at, h = Math.min(H - top - edge - (narrow ? 8 : 20), 330 * s), w = h * .86, x = (W - w) / 2, y = top + (H - top - edge - h) / 2, code = o.it.machine;
    g.globalAlpha = o.now.a; g.fillStyle = '#C9D1D8'; g.beginPath(); g.roundRect(x, y, w, h, w * .07); g.fill(); g.fillStyle = '#AEB9C2'; g.fillRect(x, y + h * .2, w, 2);
    g.fillStyle = '#17222D'; g.beginPath(); g.roundRect(x + w * .46, y + h * .045, w * .46, h * .11, 6); g.fill(); ink(code, x + w * .69, y + h * .045 + h * .055 + Math.max(11, h * .065) * .36, 800, Math.max(11, h * .065), '#FF8A75', 'center', MONO);
    for (const [dx, c] of [[.14, '#7C8B98'], [.3, '#7C8B98']]) { g.fillStyle = c; g.beginPath(); g.arc(x + w * dx, y + h * .1, h * .035, 0, 7); g.fill(); }
    const cx = x + w / 2, cy = y + h * .6, r = h * .29; g.fillStyle = '#8996A2'; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); g.fillStyle = '#1C2935'; g.beginPath(); g.arc(cx, cy, r * .82, 0, 7); g.fill();
    g.save(); g.beginPath(); g.arc(cx, cy, r * .82, 0, 7); g.clip(); [['#5F9BD8', -.45, .35, .52], ['#D98A5B', .3, .45, .56], ['#7FBF8E', -.05, .7, .5], ['#C9C3B0', .5, .08, .34], ['#8C77B8', -.5, -.04, .3], ['#D9B65A', .02, .14, .36]].forEach(([c, dx, dy, q]) => { g.fillStyle = c; g.beginPath(); g.ellipse(cx + dx * r, cy + dy * r, q * r * .75, q * r * .55, dx, 0, 7); g.fill(); }); g.restore();
    g.strokeStyle = 'rgba(236,238,239,.35)'; g.lineWidth = r * .07; g.beginPath(); g.arc(cx, cy, r * .66, 3.5, 4.5); g.stroke(); g.globalAlpha = 1;
  }

  function drawSlip(o) {
    const n = o.now, it = o.it, grid = view.pile?.look === 'grid'; if (n.a < .02) return; g.globalAlpha = n.a;
    g.fillStyle = it.right && view.pile ? '#D6F2DF' : PAPER; g.beginPath(); g.roundRect(n.x, n.y, n.w, n.h, Math.min(4, n.h / 3)); g.fill();
    if (it.right) { g.fillStyle = GREEN; g.fillRect(n.x, n.y, grid ? 4 : n.w, n.h); }
    if (it.read < it.length) { const f = it.read / it.length; g.fillStyle = 'rgba(80,95,110,.55)'; g.fillRect(n.x + n.w * f, n.y, n.w * (1 - f), n.h); }
    if (grid && n.h > 16 && !at.narrow && n.w > 80) {
      const size = px(11), numbers = it.numbers && n.h > 26, y = numbers ? n.y + size + 2 : n.y + n.h / 2 + size * .36;
      ink(clip(it.title, n.w - 12, size, 700), n.x + 8, y, 700, size);
      if (numbers) bars(it.values, n.x + 8, y + 3, n.w - 16, n.y + n.h - y - 6);
    } else if (grid) { g.fillStyle = '#8C98A4'; g.fillRect(n.x + 5, n.y + n.h * .3, n.w * .62, Math.max(1.5, n.h * .12)); if (it.numbers) bars(it.values, n.x + 5, n.y + n.h * .52, n.w - 10, n.h * .36); else g.fillRect(n.x + 5, n.y + n.h * .6, n.w * .46, Math.max(1.5, n.h * .12)); }
    g.globalAlpha = 1;
  }

  function drawHead(o) {
    const n = o.now, c = o.it, { narrow, s } = at, size = narrow ? 11.5 : px(14); g.globalAlpha = n.a;
    const name = clip(narrow && c.short ? c.short : c.name, n.w, size, 800); pad.words(name, n.x + 1, n.y + size + (narrow ? 1 : 2), 800, size);
    if (c.sub) { const small = narrow ? 10.5 : px(11.5), sub = narrow ? c.subShort || c.sub : c.sub; font(500, small); if (g.measureText(sub).width <= n.w) pad.words(sub, n.x + 1, n.y + size + (narrow ? 14 : 18 * s), 500, small, '#B4BEC8'); }
    g.globalAlpha = 1;
  }

  function drawRow(o) {
    const n = o.now, r = o.it, { narrow, s } = at; if (n.a < .03) return; const a = n.a * (1 - .12 * (n.fade || 0)) * (1 - .55 * (n.dim || 0));
    const { x, y, w, h } = n, hot = n.hot || 0, under = n.fade || 0; g.globalAlpha = a;
    if (r.far) { g.fillStyle = SOFT; for (let i = -1; i <= 1; i++) { g.beginPath(); g.arc(x + w / 2 + i * 8, y - (narrow ? 1.5 : 3 * s), 1.5, 0, 7); g.fill(); } }
    g.fillStyle = blend(r.right ? [227, 246, 233] : [236, 238, 239], [141, 154, 168], under); g.beginPath(); g.roundRect(x, y, w, h, narrow ? 4 : 6 * s); g.fill();
    if (r.right) { g.fillStyle = GREEN; g.beginPath(); g.roundRect(x, y, narrow ? 4 : 6 * s, h, [4, 0, 0, 4]); g.fill(); }
    if (hot > .02) { g.strokeStyle = rgba([255, 198, 40], hot); g.lineWidth = narrow ? 2.5 : 3; g.beginPath(); g.roundRect(x - 1, y - 1, w + 2, h + 2, narrow ? 5 : 7 * s); g.stroke(); }
    const left = x + (narrow ? 7 : 12 * s), size = narrow ? 11 : px(13), small = narrow ? 10.5 : px(11.5), one = h < (narrow ? 25 : 34 * s), y1 = one ? y + h / 2 + size * .36 : y + h * .5 - (narrow ? 2 : 3 * s);
    /* below the line the paper is darker, so the letters get darker too */
    const low = under > .5, quiet = low ? INK : NOTE, body = low ? INK : '#384654', place = r.place ? String(r.place) : ' '; const pw = ink(place, left, y1, 800, narrow ? 10.5 : px(12), r.right ? (low ? '#0F3D22' : '#1F7A43') : quiet) + (narrow ? 4 : 7 * s);
    const score = r.score ?? '', sw = score ? (font(700, small), g.measureText(score).width) : 0, room = x + w - (narrow ? 4 : 8 * s) - left - pw;
    /* a narrow card has the score under the name, a wide one has the words of the strip there */
    const thin = w < 200, scoreUp = !thin || one, titleRoom = room - (scoreUp && score ? sw + 6 : 0);
    const tw = ink(clip(r.title, titleRoom, size, 700), left + pw, y1, 700, size);
    /* a strip that is longer than the model reads */
    if (r.unread < 1 && !thin && titleRoom - tw > 90) ink('end not read', left + pw + tw + 10, y1, 700, small, '#9B3A22');
    if (score && scoreUp) ink(score, x + w - (narrow ? 4 : 8 * s), y1, 700, small, INK, 'right', FONT);
    if (!one) {
      const y2 = y1 + (narrow ? 13 : 15 * s);
      if (thin) { if (score) ink(score, left + pw, y2, 600, small, quiet); if (r.unread < 1) { g.fillStyle = FADE; g.fillRect(x + 6, y + h - 4, w - 12, 2); g.fillStyle = INK; g.fillRect(x + 6, y + h - 4, (w - 12) * r.unread, 2); } }
      else if (r.text) {
        const line = clip(r.text, x + w - 8 * s - left, small); font(500, small); const cut = r.readTo ?? line.length;
        for (const word of r.hits || []) { const re = new RegExp(`(^|[^\\p{L}\\p{N}_])(${word})(?![\\p{L}\\p{N}_])`, 'giu'); for (let m; (m = re.exec(line));) { const i = m.index + m[1].length, bx = left + g.measureText(line.slice(0, i)).width, bw = g.measureText(m[2]).width; g.fillStyle = MARK; g.fillRect(bx - 1, y2 - small * .9, bw + 2, small * 1.2); } }
        if (cut >= line.length) ink(line, left, y2, 500, small, body); else { const half = line.slice(0, Math.max(0, cut)), w1 = ink(half, left, y2, 500, small, body); ink(line.slice(half.length), left + w1, y2, 500, small, FADE); g.fillStyle = FADE; g.fillRect(left + w1, y2 - small * .34, x + w - 8 * s - left - w1, 1.2); }
      }
    }
    g.globalAlpha = 1;
  }

  function drawThreads() {
    const cols = view.cols || []; if (!view.threads) return;
    for (let c = 1; c < cols.length; c++) for (const o of pad.all('r')) {
      if (o.it.col !== cols[c].id || o.gone) continue; const from = pad.get('r', cols[c - 1].id + ':' + o.it.i); if (!from || from.gone) continue; const p = from.now, q = o.now, x1 = p.x + p.w, y1 = p.y + p.h / 2, x2 = q.x, y2 = q.y + q.h / 2, right = o.it.right;
      g.strokeStyle = right ? rgba(GOOD, .95 * q.a) : `rgba(185,205,225,${.28 * q.a})`; g.lineWidth = right ? 2.6 : 1.1; g.beginPath(); g.moveTo(x1, y1); g.bezierCurveTo((x1 + x2) / 2, y1, (x1 + x2) / 2, y2, x2, y2); g.stroke();
      if (right) pad.current(() => { g.beginPath(); g.moveTo(x1, y1); g.bezierCurveTo((x1 + x2) / 2, y1, (x1 + x2) / 2, y2, x2, y2); }, q.a * .9, 2.4, '226,250,233', 40);
    }
  }

  /* a bracket beside the three strips that the language model gets */
  function drawGiven() {
    const { narrow, slots } = at; if (slots < 3) return;
    for (const o of pad.all('v')) { const id = o.key, c = (view.cols || []).find((x) => x.id === id); if (!c || view.line?.col === id) continue; const rows = pad.all('r').filter((r) => r.it.col === id && !r.gone && r.it.place >= 1 && r.it.place <= 3 && !r.it.far); if (rows.length < 3) continue;
      const x = Math.max(...rows.map((r) => r.now.x + r.now.w)) + (narrow ? 2 : 4), y0 = Math.min(...rows.map((r) => r.now.y)), y1 = Math.max(...rows.map((r) => r.now.y + r.now.h));
      g.globalAlpha = o.now.a; g.strokeStyle = o.it.tone === 'bad' ? '#FF9E8C' : '#9BE3B1'; g.lineWidth = narrow ? 2 : 3; g.beginPath(); g.moveTo(x - 2, y0); g.lineTo(x + 1, y0); g.lineTo(x + 1, y1); g.lineTo(x - 2, y1); g.stroke(); g.globalAlpha = 1; }
  }
  function drawLine(o) {
    const n = o.now, { narrow, s } = at; g.globalAlpha = n.a; g.strokeStyle = YELLOW; g.lineWidth = 2.5; g.setLineDash([8, 5]); g.beginPath(); g.moveTo(n.x - 4, n.y); g.lineTo(n.x + n.w + 4, n.y); g.stroke(); g.setLineDash([]);
    pad.plate(o.it.text, n.x + n.w - 2, n.y, narrow ? 10.5 : px(11.5), YELLOW, INK, 1); g.globalAlpha = 1;
  }
  function drawVerdict(o) {
    const n = o.now, v = o.it, { narrow, s, w, foot } = at, size = narrow ? 11 : px(13), y = n.y + foot / 2 + (narrow ? 0 : 1); g.globalAlpha = n.a; let x = n.x + 1;
    if (v.tone !== 'plain') { const r = narrow ? 6 : 8 * s; (v.tone === 'ok' ? pad.check : pad.cross)(x + r, y, r, v.tone === 'ok' ? '#9BE3B1' : '#F3D6CF', v.tone === 'ok' ? '#0F3D22' : '#51150A'); x += 2 * r + 5; }
    const t = narrow ? v.short || v.text : v.text, room = n.x + w - x, [fit, fs] = pad.fit(t, v.short, room, size, 700);
    if (fit) pad.words(fit, x, y + fs * .36, 700, fs, v.tone === 'bad' ? '#FF9E8C' : v.tone === 'ok' ? '#9BE3B1' : PAPER); g.globalAlpha = 1;
  }
  function drawStamp(o) {
    const n = o.now, { narrow, s, w } = at, t = narrow ? o.it.short || o.it.text : o.it.text; let size = (narrow ? 13 : 19 * s) * n.size; font(800, size); size = Math.min(size, size * (w * n.size - 14) / g.measureText(t).width);
    size = Math.max(10.5, size); font(800, size); const tw = g.measureText(t).width; g.save(); g.globalAlpha = n.a; g.translate(n.x, n.y); g.rotate(-.05);
    g.fillStyle = '#17222D'; g.strokeStyle = PAPER; g.lineWidth = 2.5; g.beginPath(); g.roundRect(-tw / 2 - 8, -size, tw + 16, size * 2, 6); g.fill(); g.stroke(); ink(t, 0, size * .36, 800, size, PAPER, 'center'); g.restore(); g.globalAlpha = 1;
  }

  function draw() {
    if (!view || !at) return;
    for (const o of pad.all('m')) drawMachine(o);
    const pile = pad.all('s'); for (const o of pile) drawSlip(o);
    if (at.stack && view.pile?.look === 'stack' && pile.length) { const a = at.stack, size = 11.5 * at.s; pad.words('Handbook', a.x, a.y + size, 800, size); pad.words(`${view.pile.slips.length} strips`, a.x, a.y + size * 2.2, 500, px(11), '#B4BEC8'); }
    /* a light goes down the pile: every strip is looked at */
    if (view.pile?.sweep && pile.length && !calm) { const ys = pile.map((o) => o.now.y), top = Math.min(...ys), tall = Math.max(...ys) - top + 6, y = top + ((pad.time * .8) % 1) * tall; for (const o of pile) if (Math.abs(o.now.y - y) < 5) pad.light('ask', o.now.x + o.now.w / 2, o.now.y, Math.min(60, o.now.w * .7), .5); }
    drawThreads();
    for (const o of pad.all('h')) drawHead(o);
    const rows = pad.all('r'); for (const o of rows.filter((o) => (o.now.hot || 0) < .5)) drawRow(o); for (const o of rows.filter((o) => (o.now.hot || 0) >= .5)) drawRow(o);
    drawGiven();
    for (const o of pad.all('l')) drawLine(o);
    for (const o of pad.all('v')) drawVerdict(o);
    for (const o of pad.all('t')) drawStamp(o);
    for (const o of pad.all('q')) { drawAsk(o); if (view.ask) pad.hit('next', o.now.x, o.now.y, o.now.w, o.now.h); }
  }

  pad.stage.resize();
  return Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(pad.stage), ...Object.getOwnPropertyDescriptors({ set, get view() { return view; }, pad }) });
}
