/* What this lab draws: a small table of a shop, below it the file as one long tape, the cells that fly from the one to
   the other, the gates of v2 and v3, and the reading head. Eight of the 4,000 orders are drawn. The sizes on the tape
   and every number come from file.js. board.js gives the canvas, the clock and the look.

   view.cs  { judge: gates judged so far, mark: { id } | { cols }, foot: the footer is shown, fold: only the runs are folded,
              data: 'sorted' | 'shuffled' | 'late', layout: null | 0..3, how,
              q: null | 'sum' | 'day3' | 'order17' | 'write', run: the head runs (or has run), t: 0..1 under traffic,
              gates: true, title, who, bars: true, chart: true, cmp: { title, rows: [[words, bytes, bad]] }, focus: column, wrong } */
import { createStage as board } from '../../board.js';
import { EASE, INK, PAPER, SOFT, YELLOW, blend, clamp, lerp, rgba } from '../../ink.js';
import { CITIES, COLS, QUESTIONS, ROWS, ask, kb, layout, needs, table } from './file.js';

const NIGHT = [12, 21, 31], WHITE = [255, 255, 255];
export const TONE = { id: [172, 188, 208], day: [112, 178, 255], city: [255, 172, 112], amount: [134, 214, 156] };
const HEAD = { id: ['order', 'order'], day: ['day', 'day'], city: ['city', 'city'], amount: ['cents', 'cents'] };
export const SAMPLES = [17, 592, 1041, 1592, 2091, 2594, 3093, 3596];
const RUN = 1700, FLY = 950;

/* where the samples are in a file: [id, place, row], in the order of the file */
const placed = {};
const samples = (data) => (placed[data] ??= table(data).map((r, at) => [r.id, at, r]).filter(([id]) => SAMPLES.includes(id)));

/* The pieces of the tape, from left to right. x and w are pixels from the start of the tape. A piece has the bytes that
   it stands for, so that the counter can grow with the head. */
function tapeOf(cs, width, narrow) {
  const { data, layout: v, how } = cs, file = layout(v, data, how), scale = width / layout(0, data).size, pieces = [], groups = [];
  const rows = samples(data), foot = narrow ? 9 : 16; let x = 0;
  const put = (p) => { pieces.push({ ...p, x }); x += p.w; };
  if (v === 0) {
    const share = ROWS / rows.length, part = [...file.widths]; part.forEach((w, i) => (part[i] = w + 4 / COLS.length));
    for (const [id, , row] of rows) COLS.forEach((col, i) => put({ key: `${id}:${col}`, col, id, value: row[col], w: (share * part[i] * (file.data / ROWS / file.row) * (width - foot)) / file.data, bytes: share * part[i], group: 0 }));
  } else if (v === 1) {
    for (const col of COLS) { const len = file.groups[0].blocks[col].len; for (const [id, , row] of rows) put({ key: `${id}:${col}`, col, id, value: row[col], w: (len * scale) / rows.length, bytes: len / rows.length, group: 0 }); }
  } else {
    const gap = narrow ? 3 : 6;
    file.groups.forEach((g, n) => {
      if (n) x += gap;
      const from = x, mine = rows.filter(([, at]) => at >= g.from && at < g.from + g.rows);
      for (const col of COLS) {
        const b = g.blocks[col], start = x, base = { col, group: n };
        const cells = (w, more = {}) => { const list = mine.length ? mine : [null]; for (const m of list) put({ ...base, ...(m ? { key: `${m[0]}:${col}`, id: m[0], value: m[2][col] } : { key: `blank${n}:${col}` }), w: w / list.length, bytes: b.len / list.length, ...more }); };
        if (b.kind === 'runs') {
          const w = Math.max(narrow ? 9 : 13, b.len * scale), list = table(data).slice(g.from, g.from + g.rows), days = [...new Set(list.map((r) => r[col]))];
          for (const m of mine) pieces.push({ ...base, key: `${m[0]}:${col}`, id: m[0], value: m[2][col], x: start + 2, w: w - 4, bytes: 0, folded: true });
          put({ ...base, key: `fold${n}:${col}`, w, bytes: b.len, fold: days.map((d) => [d, list.filter((r) => r[col] === d).length]) });
        } else if (b.kind === 'list' && col === 'city' && !cs.fold) {
          const words = [...new Set(table(data).slice(g.from, g.from + g.rows).map((r) => r.city))];
          const w = Math.max(narrow ? 9 : 20, b.len * scale);
          for (const m of mine.length ? mine : [null]) put({ ...base, key: m ? `${m[0]}:${col}` : `blank${n}:${col}`, id: m?.[0], value: m && !narrow ? words.indexOf(m[2][col]) : '', w: w / Math.max(1, mine.length), bytes: b.len / Math.max(1, mine.length), code: true });
        } else cells((cs.fold && col === 'city' ? layout(2, data).groups[n].blocks.city.len : b.len) * scale);
      }
      groups.push({ n, x: from, w: x - from, blocks: g.blocks });
    });
  }
  const end = { key: 'footer', x, w: foot, bytes: file.footer, footer: true }; pieces.push(end);
  return { pieces, groups, end: x + foot, file, width };
}

const marked = (cs, id, col, group) => (cs.mark.id !== undefined ? id === cs.mark.id : cs.mark.cols.includes(col) && group === 0);

/* is this piece read for the question? */
function isRead(cs, piece, tape, answer) {
  if (cs.q === 'write') return true;
  if (piece.footer) return true;
  const q = QUESTIONS[cs.q];
  if (cs.layout === 0) return cs.q === 'order17' ? piece.id === 17 : true;
  return answer.open[piece.group] && needs(q, piece.col);
}

export function createStage(canvas, o = {}) {
  let snap = true; const moves = new Map(), clocks = new Map();
  const since = (pad, key, sig, ms, wait = 0) => {
    let c = clocks.get(key); if (!c || c.sig !== sig) clocks.set(key, c = { sig, t: snap || pad.calm ? -1e9 : pad.time + wait / 1000 });
    return clamp(((pad.time - c.t) * 1000) / ms, 0, 1);
  };
  /* a thing goes from where it is to where it has to be, a little later for each one that comes after it */
  function glide(pad, key, to, wait, from = null, lift = 0) {
    let m = moves.get(key); const sig = to.map((v) => Math.round(v)).join();
    if (!m) { m = { sig, a: from && !snap && !pad.calm ? from : to, b: to, t: pad.time + wait / 1000, lift: from ? lift : 0 }; moves.set(key, m); }
    else if (m.sig !== sig) { m.a = m.now || m.b; m.b = to; m.sig = sig; m.lift = lift; m.t = pad.time + wait / 1000; }
    if (snap || pad.calm) { m.a = m.b = to; m.t = -1e9; }
    const p = clamp(((pad.time - m.t) * 1000) / FLY, 0, 1), e = EASE.glide(p);
    m.now = m.a.map((v, i) => lerp(v, m.b[i], e)); const far = Math.abs(m.a[1] - m.b[1]);
    m.now[1] -= Math.sin(Math.PI * e) * (far > 30 ? 0 : m.lift);
    return { r: m.now, p };
  }

  /* each column has its shade and its pattern */
  function cell(g, k, x, y, w, h, col, lit, a = 1) {
    const tone = TONE[col], fill = blend(NIGHT, tone, lit === 1 ? 0.74 : lit === -1 ? 0.13 : 0.36);
    g.save(); g.globalAlpha = a; g.beginPath(); g.roundRect(x, y, Math.max(1, w), h, Math.min(3 * k, w / 3)); g.fillStyle = rgba(fill); g.fill(); g.clip();
    g.strokeStyle = g.fillStyle = rgba(blend(tone, WHITE, lit === 1 ? 0.5 : 0), lit === -1 ? 0.14 : 0.34); g.lineWidth = Math.max(1, 1.4 * k); const s = Math.max(5, 7 * k);
    if (col === 'day') for (let yy = y + s / 2; yy < y + h; yy += s) for (let xx = x + s / 2; xx < x + w; xx += s) g.fillRect(xx - 1, yy - 1, 2, 2);
    if (col === 'city') { g.beginPath(); for (let d = -h; d < w; d += s) { g.moveTo(x + d, y + h); g.lineTo(x + d + h, y); } g.stroke(); }
    if (col === 'amount') { g.beginPath(); for (let yy = y + s / 2; yy < y + h; yy += s) { g.moveTo(x, yy); g.lineTo(x + w, yy); } g.stroke(); }
    g.restore();
    g.globalAlpha = a; g.beginPath(); g.roundRect(x + 0.5, y + 0.5, Math.max(1, w - 1), h - 1, Math.min(3 * k, w / 3)); g.lineWidth = 1; g.strokeStyle = rgba(tone, lit === -1 ? 0.3 : lit === 1 ? 1 : 0.7); g.stroke(); g.globalAlpha = 1;
  }
  /* a value in a cell, only if it fits */
  function value(api, t, x, y, w, h, size, color, weight = 700) {
    const { g, words } = api; if (t === '' || t === undefined) return; g.font = `${weight} ${size}px Archivo`;
    if (g.measureText(t).width <= w - 3) words(String(t), x + w / 2, y + h / 2 + size * 0.36, weight, size, color, 'center');
  }
  const panel = (g, x, y, w, h, k, fill = 'rgba(7,13,20,.66)', edge = 'rgba(150,184,218,.2)') => { g.beginPath(); g.roundRect(x, y, w, h, Math.min(8 * k, 12)); g.fillStyle = fill; g.fill(); g.lineWidth = 1.2; g.strokeStyle = edge; g.stroke(); };

  /* ---------- the way of the reading head ---------- */
  function route(cs, tape, answer) {
    const read = tape.pieces.filter((p) => !p.folded && isRead(cs, p, tape, answer)), runs = [];
    for (const p of read.filter((q) => !q.footer)) { const last = runs.at(-1); if (last && p.x - last.to < 8) { last.to = p.x + p.w; last.list.push(p); } else runs.push({ from: p.x, to: p.x + p.w, list: [p] }); }
    const foot = read.find((p) => p.footer), footRun = { from: foot.x, to: foot.x + foot.w, list: [foot] };
    const order = cs.q === 'write' ? [...runs, footRun] : [footRun, ...runs];
    const long = order.reduce((n, r) => n + (r.to - r.from), 0), JUMP = 0.09, jumps = order.length - 1, walk = Math.max(0.3, 1 - JUMP * jumps);
    let t = 0; for (const [i, r] of order.entries()) { if (i) { r.jump = t; t += Math.min(JUMP, (1 - walk) / Math.max(1, jumps)); } r.t0 = t; t += ((r.to - r.from) / long) * walk; r.t1 = t; }
    return { order, scale: t || 1 };
  }
  /* where the head is at time p, and how many of the bytes it has read */
  function headAt(way, p, total) {
    const t = p * way.scale, all = way.order.reduce((n, r) => n + r.list.reduce((s, q) => s + q.bytes, 0), 0); let got = 0, x = null, hop = 0;
    for (const [i, r] of way.order.entries()) {
      const bytes = r.list.reduce((s, q) => s + q.bytes, 0);
      if (t >= r.t1) { got += bytes; x = r.to; continue; }
      if (t >= r.t0) { const f = (t - r.t0) / (r.t1 - r.t0 || 1); got += bytes * f; x = lerp(r.from, r.to, f); }
      else { const prev = way.order[i - 1], f = prev ? clamp((t - r.jump) / (r.t0 - r.jump || 1), 0, 1) : 0; x = prev ? lerp(prev.to, r.from, EASE.glide(f)) : r.from; hop = Math.sin(Math.PI * f); }
      break;
    }
    return { x, hop, bytes: p >= 1 ? total : Math.round((got / (all || 1)) * total), at: t };
  }

  /* ---------- the table of the shop ---------- */
  const columns = (w) => { const share = { id: 0.2, day: 0.16, city: 0.4, amount: 0.24 }; let x = 0; return COLS.map((col) => { const c = { col, x, w: share[col] * w }; x += c.w; return c; }); };
  function shop(api, x, y, w, h, cs, state, spots) {
    const { g, pad, words, fs } = api, k = pad.k, rows = samples(cs.data), rowH = h / (rows.length + 1), z = clamp(rowH * 0.66, 10.5, fs * 1.05), cols = columns(w);
    for (const c of cols) words(HEAD[c.col][0], x + c.x + c.w / 2, y + rowH * 0.7, 800, Math.max(11, Math.min(z, fs)), rgba(blend(TONE[c.col], WHITE, 0.3)), 'center');
    rows.forEach(([id, , row], i) => {
      const { r } = glide(pad, `row${id}`, [x, y + rowH * (i + 1)], 0);
      const late = cs.data === 'late' && i === rows.length - 1;
      for (const c of cols) {
        const lit = state.get(`${id}:${c.col}`) ?? 0;
        cell(g, k, r[0] + c.x + 1, r[1] + 1, c.w - 2, rowH - 2, c.col, lit);
        value(api, c.col === 'id' ? String(id) : c.col === 'amount' ? row.amount.toLocaleString('en-US') : String(row[c.col]), r[0] + c.x, r[1], c.w, rowH, z, lit === -1 ? '#8D99A6' : PAPER, lit === 1 ? 800 : 600);
        spots.set(`${id}:${c.col}`, [r[0] + c.x + 1, r[1] + 1, c.w - 2, rowH - 2]);
      }
      if (late || (cs.mark?.id === id)) { g.strokeStyle = YELLOW; g.lineWidth = 2 * k; g.strokeRect(r[0], r[1], w, rowH); }
    });
  }

  /* ---------- the question, the counter, and the versions side by side ---------- */
  function panelRight(api, x, y, w, h, cs, shown, size) {
    const { g, pad, words, fs, plate } = api, k = pad.k, z = Math.max(11, fs), narrow = pad.narrow;
    panel(g, x, y, w, h, k);
    const cx = x + w / 2;
    let top = y + z * 1.5;
    /* a phone has no room to say who asks */
    if (cs.who && !(narrow && cs.bars)) words(cs.who, cx, top, 700, z, SOFT, 'center'); else top -= z * 1.2;
    const lines = [].concat(cs.title || []);
    lines.forEach((t, i) => words(t, cx, top + z * (1.35 + i * 1.25), 800, narrow ? z : z * 1.18, PAPER, 'center'));
    top += z * (narrow ? 1.9 : 1.35 + Math.max(1, lines.length) * 1.25);
    const room = y + h - top;
    if (cs.cmp) {
      const max = Math.max(...cs.cmp.rows.map((r) => r[1])), rowH = Math.min(room / cs.cmp.rows.length, z * 3.6), s = since(pad, 'cmp', cs.cmp.title, 800), now = cs.cmp.rows.map((r, i) => glide(pad, `cmp${i}`, [r[1], 0], 0).r[0]);
      cs.cmp.rows.forEach(([name, bytes, bad], i) => {
        const ry = top + i * rowH, bw = (w - 20 * k) * (Math.min(max, now[i]) / max) * EASE.out(s);
        words(name, x + 10 * k, ry + z, 700, z, PAPER); words(cs.cmp.kb ? kb(Math.round(now[i])) : `${bytes.toLocaleString('en-US')} B`, x + w - 10 * k, ry + z, 800, z, bad ? '#FF9A88' : PAPER, 'right');
        g.fillStyle = bad ? '#B4503F' : cs.cmp.kb ? (i ? '#E2EEF8' : '#5E7C9C') : rgba(blend(NIGHT, TONE.amount, 0.7)); g.fillRect(x + 10 * k, ry + z * 1.4, bw, Math.max(6, rowH - z * 2.1));
      });
      return;
    }
    if (!cs.q || cs.layout === null) return;
    const writing = cs.q === 'write', big = narrow ? 18 : clamp(room * (cs.bars ? 0.26 : 0.34), 17, 40 * k);
    words(shown === null ? '? KB' : kb(shown), cx, top + big * 0.9, 800, big, shown === null ? SOFT : PAPER, 'center');
    words(writing ? 'written again' : `read, of ${kb(size)}`, cx, top + big * 0.9 + z * 1.35, 600, z, SOFT, 'center');
    if (cs.wrong && shown !== null) plate(cs.wrong, cx, top + big * 0.9 + z * 2.9, z, '#F3D6CF', '#51150A');
    if (!cs.bars) return;
    const from = top + big * 0.9 + z * (cs.wrong ? (narrow ? 3.5 : 4) : narrow ? 1.8 : 2.3), left = y + h - from - 4 * k, n = 4, rowH = left / n, max = layout(0, cs.data).size;
    if (rowH < (narrow ? 8 : 14)) return;
    const lab = narrow ? 18 : 28 * k, val = narrow ? 42 : 72 * k;
    for (let v = 0; v <= cs.layout; v++) {
      const cur = v === cs.layout, bytes = cur ? shown : ask(v, cs.q, cs.data, cs.how).read, ry = from + v * rowH, tall = Math.min(rowH - 3 * k, 16 * k), zz = clamp(tall, 10.5, z);
      words(`v${v}`, x + 8 * k, ry + tall / 2 + zz * 0.36, 800, zz, cur ? PAPER : SOFT);
      const bw = (w - 16 * k - lab - val) * ((bytes || 0) / max);
      g.fillStyle = 'rgba(150,184,218,.12)'; g.fillRect(x + 8 * k + lab, ry, w - 16 * k - lab - val, tall);
      g.fillStyle = cur ? '#E2EEF8' : '#5E7C9C'; if (bytes) g.fillRect(x + 8 * k + lab, ry, Math.max(2, bw), tall);
      words(bytes === null ? '?' : kb(bytes), x + w - 8 * k, ry + tall / 2 + zz * 0.36, 800, zz, cur ? PAPER : SOFT, 'right');
    }
  }

  /* the three questions against the four versions */
  function chart(api, x, y, w, h, cs) {
    const { g, pad, words, fs } = api, k = pad.k, z = Math.max(11, fs), names = [['sum', 'sum of all'], ['day3', 'only day 3'], ['order17', 'order 17']];
    panel(g, x, y, w, h, k); words(pad.narrow ? 'KB read for each question' : 'KB read for each question, version by version', x + w / 2, y + z * 1.6, 800, z, PAPER, 'center');
    const s = since(pad, 'chart', cs.data, 1400), gw = w / names.length, low = y + h - z * 3, high = y + z * 3.6, max = layout(0, cs.data).size;
    names.forEach(([q, name], i) => {
      const gx = x + i * gw, bw = (gw - 16 * k) / 4, all = [0, 1, 2, 3].map((v) => ask(v, q, cs.data, cs.how).read), best = Math.min(...all);
      words(name, gx + gw / 2, y + h - z * 0.6, 800, z, PAPER, 'center');
      all.forEach((bytes, v) => {
        const p = EASE.out(clamp(s * 1.7 - (i * 4 + v) / 24, 0, 1)), bx = gx + 8 * k + v * bw, tall = Math.max(2, (low - high) * (bytes / max) * p);
        g.fillStyle = bytes === best ? '#E2EEF8' : '#5E7C9C'; g.fillRect(bx + 2, low - tall, bw - 4, tall);
        words(`v${v}`, bx + bw / 2, low + z * 1.15, 600, z, SOFT, 'center');
        words(bytes < 1000 ? '0.2' : String(Math.round(bytes / 1000)), bx + bw / 2, low - tall - 4 * k, 800, z, PAPER, 'center');
      });
    });
  }

  /* ---------- what the head has read by now. The table and the tape both show it ---------- */
  function reading(pad, cs, width) {
    const none = { state: new Map(), shown: null, size: 0 };
    if (cs.layout === null) return none;
    const tape = tapeOf(cs, width, pad.narrow), answer = cs.q && cs.q !== 'write' ? ask(cs.layout, cs.q, cs.data, cs.how) : { size: tape.file.size, open: tape.groups.map(() => true) };
    const total = cs.q === 'write' ? tape.file.size : answer.read;
    /* the head starts when the cells have landed */
    let p = null;
    if (cs.q && cs.run) p = cs.t !== undefined ? cs.t : since(pad, 'head', `${cs.q} ${cs.layout} ${cs.data}`, RUN, FLY * 0.5);
    const way = p === null ? null : route(cs, tape, answer), head = way ? headAt(way, p, total) : null;
    const passed = (piece) => way.order.some((r) => r.list.includes(piece) && head.at >= r.t0 + (r.t1 - r.t0) * clamp((piece.x - r.from) / (r.to - r.from || 1), 0, 1));
    const lit = new Map(), state = new Map();
    for (const piece of tape.pieces) lit.set(piece, !head ? 0 : passed(piece.folded ? tape.pieces.find((q) => q.key === `fold${piece.group}:${piece.col}`) : piece) ? 1 : head.at > 0.12 ? -1 : 0);
    for (const piece of tape.pieces) if (piece.id) state.set(`${piece.id}:${piece.col}`, lit.get(piece));
    return { tape, answer, head, p, lit, state, shown: head ? head.bytes : null, size: answer.size };
  }

  /* ---------- the tape, its gates and the head ---------- */
  function tapeArea(api, x, y, w, h, cs, spots, now) {
    const { g, pad, words, fs, plate } = api, k = pad.k, z = Math.max(11, fs), narrow = pad.narrow;
    const titleH = z * 1.5, gateH = z * 2.1, top = y + titleH + gateH, below = cs.layout === 3 ? z * 3.3 : 4 * k, tall = Math.min(h - titleH - gateH - below, narrow ? 46 : 92 * k);
    words(narrow ? 'the file on the disk' : 'the file on the disk, byte after byte', x, y + z, 800, z, PAPER);
    panel(g, x - 4 * k, top - 4 * k, w + 8 * k, tall + 8 * k, k, 'rgba(4,9,15,.72)');
    if (cs.layout === null) { words('still empty', x + w / 2, top + tall / 2 + z * 0.36, 600, z, SOFT, 'center'); return; }
    const { tape, answer, head, p } = now;
    words(kb(tape.file.size), x + w, y + z, 700, z, SOFT, 'right');
    const later = [];
    tape.pieces.forEach((piece, i) => {
      const lit = now.lit.get(piece);
      if (piece.footer) { const { r } = glide(pad, 'footer', [x + piece.x + 1, top, piece.w - 2, tall], 0); g.fillStyle = lit === 1 ? '#C9D6E4' : '#33465C'; g.beginPath(); g.roundRect(...r, 3 * k); g.fill(); return; }
      later.push([piece, lit, i]);
    });
    const judged = cs.gates && cs.layout >= 2 ? (head ? (head.at > 0.06 ? 99 : 0) : cs.judge || 0) : 0;
    for (const [piece, lit, i] of later) {
      const hidden = piece.group < judged && !answer.open[piece.group];
      const to = [x + piece.x + 0.5, top, Math.max(1.5, piece.w - 1), tall];
      if (piece.fold) {
        const s = since(pad, piece.key, String(cs.layout), 320, FLY * 0.9); if (s <= 0) continue;
        cell(g, k, to[0], to[1], to[2], to[3], piece.col, lit, s);
        if (hidden) continue;
        piece.fold.forEach(([v], j) => value(api, String(v), to[0], to[1] + j * to[3] / piece.fold.length, to[2], to[3] / piece.fold.length, 11, PAPER, 800));
        continue;
      }
      const from = piece.id ? spots.get(`${piece.id}:${piece.col}`) : null;
      const { r, p: flown } = glide(pad, piece.key, to, Math.min(i, 40) * (cs.layout === 3 ? 6 : 22), from, cs.layout === 3 ? 0 : tall * 0.5);
      if (piece.folded && flown >= 1) continue;
      cell(g, k, r[0], r[1], r[2], r[3], piece.col, lit);
      const v = piece.value, text = piece.id === undefined ? '' : piece.col === 'amount' ? Number(v).toLocaleString('en-US') : String(v);
      if (!hidden && (!narrow || piece.col === 'day')) value(api, text, r[0], r[1], r[2], r[3], 11, lit === -1 ? '#8D99A6' : PAPER, lit === 1 ? 800 : 600);
      if ((cs.data === 'late' && piece.id === samples('late').at(-1)[0]) && !head) { g.strokeStyle = YELLOW; g.lineWidth = 2 * k; g.strokeRect(...r); }
    }
    if (cs.mark) {
      g.strokeStyle = YELLOW; g.lineWidth = 2.2 * k;
      for (const piece of tape.pieces) if (!piece.folded && marked(cs, piece.id, piece.col, piece.group)) { g.beginPath(); g.roundRect(x + piece.x, top - 1, Math.max(2, piece.w), tall + 2, 3 * k); g.stroke(); }
    }
    if (cs.foot) { const f = tape.pieces.at(-1); g.strokeStyle = YELLOW; g.lineWidth = 2.4 * k; g.strokeRect(x + f.x, top - 2, f.w, tall + 4); plate(narrow ? 'footer' : 'the footer says where each band is', x + f.x + f.w, top - z * 1.1, z, YELLOW, INK, 1); }
    /* how much shorter the tape is than the one of v2 */
    if (cs.layout === 3) {
      const old = tapeOf({ ...cs, layout: 2, how: {} }, w, narrow).end, s = since(pad, 'saved', `${cs.data}`, 600, FLY * 1.3);
      if (s > 0 && old - tape.end > 40) { g.globalAlpha = s; g.setLineDash([5 * k, 5 * k]); g.strokeStyle = 'rgba(180,200,220,.5)'; g.lineWidth = 1.2; g.strokeRect(x + tape.end + 4, top, old - tape.end - 4, tall); g.setLineDash([]); g.font = `700 ${z}px Archivo`; words(g.measureText('saved, compared with v2').width < old - tape.end - 12 ? 'saved, compared with v2' : 'saved', x + (tape.end + old) / 2 + 2, top + tall / 2 + z * 0.36, 700, z, SOFT, 'center'); g.globalAlpha = 1; }
    }
    /* what the thin blocks of v3 stand for */
    if (cs.layout === 3) {
      const s = since(pad, 'under', `${cs.data} ${!!cs.fold}`, 400, FLY * 0.9); g.globalAlpha = s;
      for (const gr of tape.groups) {
        const runs = tape.pieces.find((q) => q.key === `fold${gr.n}:day`); if (!runs) continue;
        const long = runs.fold.map(([v, n]) => `${n}×${v}`).join(' '), short = `×${runs.fold.map(([v]) => v).join(' ×')}`;
        g.font = `800 ${z}px Archivo`; const t = g.measureText(long).width <= gr.w - 4 ? long : short;
        words(t, x + gr.x + gr.w / 2, top + tall + z * 1.45, 800, z, rgba(blend(TONE.day, WHITE, 0.3)), 'center');
      }
      if (!cs.fold) words(`${narrow ? '' : 'city list: '}${CITIES.map((c, i) => `${i} ${c}`).join(narrow ? '  ' : ',  ')}`, x, top + tall + z * 2.9, 700, z, rgba(blend(TONE.city, WHITE, 0.3)));
      g.globalAlpha = 1;
    }
    /* the gates */
    if (cs.layout >= 2 && cs.gates) {
      const col = cs.q === 'order17' ? 'id' : 'day', judged = head ? (head.at > 0.06 ? tape.groups.length : 0) : cs.judge || 0;
      for (const gr of tape.groups) {
        const s = since(pad, `gate${gr.n}`, `${cs.data} ${cs.layout >= 2}`, 420, FLY * 1.1 + gr.n * 90); if (s <= 0) continue;
        const range = gr.blocks[col].range, gx = x + gr.x, shut = gr.n < judged, open = !shut || answer.open[gr.n];
        const d = since(pad, `door${gr.n}`, String(!open), 340);
        const down = open ? 1 - d : d;
        if (down > 0.01) {
          const hh = tall * EASE.out(down); g.save(); g.beginPath(); g.rect(gx, top - 1, gr.w, hh + 1); g.clip(); g.fillStyle = 'rgba(34,48,64,.86)'; g.fillRect(gx, top - 1, gr.w, hh + 1); g.strokeStyle = 'rgba(160,188,214,.34)'; g.lineWidth = 1.4; for (let yy = top + hh - 2; yy > top; yy -= 7 * k) { g.beginPath(); g.moveTo(gx, yy); g.lineTo(gx + gr.w, yy); g.stroke(); } g.restore();
          g.fillStyle = '#A9BCD0'; g.fillRect(gx, top + hh - 3 * k, gr.w, 3 * k);
          if (down > 0.9) words('shut', gx + gr.w / 2, top + tall / 2 + z * 0.36, 800, z, '#C6D4E2', 'center');
        }
        const long = `${narrow ? '' : col === 'id' ? 'order ' : 'day '}${range[0]} to ${range[1]}`, name = narrow ? `${range[0]}-${range[1]}` : long;
        g.globalAlpha = s; const py = y + titleH + gateH * 0.45 - (1 - EASE.out(s)) * 10 * k;
        g.strokeStyle = 'rgba(190,210,230,.55)'; g.lineWidth = 2 * k; g.beginPath(); g.moveTo(gx + 2, top - 3 * k); g.lineTo(gx + 2, py); g.lineTo(gx + gr.w - 2, py); g.lineTo(gx + gr.w - 2, top - 3 * k); g.stroke();
        plate(name, gx + gr.w / 2, py, z, open ? PAPER : '#3D4C5E', open ? INK : '#D5DEE8');
        g.globalAlpha = 1;
      }
    }
    if (head && p < 1) {
      const hx = x + head.x, lift = head.hop * 16 * k;
      g.fillStyle = YELLOW; g.fillRect(hx - 1.5, top - 6 * k - lift, 3, tall + 12 * k); g.beginPath(); g.moveTo(hx - 7 * k, top - 16 * k - lift); g.lineTo(hx + 7 * k, top - 16 * k - lift); g.lineTo(hx, top - 5 * k - lift); g.closePath(); g.fill(); pad.light('gold', hx, top + tall / 2 - lift, 30 * k, 0.55);
    }
  }

  function under(api) {
    const { pad, view } = api, cs = view.cs; if (!cs) return;
    const k = pad.k, W = pad.W, H = pad.H, narrow = pad.narrow, m = narrow ? 6 : 14 * k, w = W - 2 * m;
    const topH = (H - 2 * m) * (narrow ? 0.54 : 0.57), tableW = w * (narrow ? 0.57 : 0.46), gap = narrow ? 6 : 16 * k;
    const tapeY = m + topH + (narrow ? 3 : 10 * k), spots = new Map(), now = reading(pad, cs, w);
    if (cs.chart) chart(api, m, m, w, topH, cs);
    else {
      shop(api, m, m, tableW, topH, cs, now.state, spots);
      panelRight(api, m + tableW + gap, m, w - tableW - gap, topH, cs, now.shown, now.size);
    }
    /* the tape is drawn last, so that the cells fly over the table */
    tapeArea(api, m, tapeY, w, H - m - tapeY, cs, spots, now);
    snap = false;
  }

  const stage = board(canvas, { ...o, under });
  const set = stage.set;
  stage.set = (view, how) => { if (how?.instant) { snap = true; moves.clear(); clocks.clear(); } set(view, how); };
  return stage;
}
