/* The picture of this lab alone: one scale with two needles, under it two exam sheets with a square for each question.
   The squares flip like the board in a station, the needles jump, and the marks of many exams pile up into hills.
   Between the sheets stands what the step is about: one question opened, the scales for the squares on which the two
   models differ, or a count. A view is plain data, see story.js. */
import { BLOOD, FONT, GOLD, INK, MONO, PAPER, PINK, SET, SHADE, SOFT, YELLOW, EASE, clamp, createPad, lerp, rgba } from '../../ink.js';

/* a square: 0 not asked, 1 right, 2 wrong, 3 knew it and marked wrong, 4 they agree (fades), 5 thrown out */
export const EMPTY = 0, RIGHT = 1, WRONG = 2, KNEW = 3, AGREE = 4, GONE = 5;
const COLOR = [[36, 53, 70], [228, 236, 242], [128, 46, 40], [128, 46, 40], [44, 60, 76], [20, 32, 44]], TINT = [SET[0], SET[1]], LO = 30;
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export function createStage(canvas, { calm = false } = {}) {
  let view = null;
  const pad = createPad(canvas, { calm, layout: () => { if (view) set(view, { instant: true }); }, draw }), { g, words, plate, fit, font } = pad;
  let fs = 13, L = null;

  /* ---------- where things stand ---------- */
  function layout() {
    const W = pad.W, H = pad.H, n = pad.narrow; fs = n ? 11.4 : clamp(13.5 * pad.k, 11.6, 22);
    const m = n ? 6 : 16 * pad.k, top = Math.round(H * (n ? .4 : .37)), axis = top - fs * 1.7, head = fs * (n ? 1.7 : 2.3);
    const cell = Math.floor(Math.min((H - top - head - m) / 10, W * (n ? .335 : .3) / 10) * 2) / 2, side = cell * 10;
    const fields = [{ x: m, y: top + head, w: side }, { x: W - m - side, y: top + head, w: side }];
    const mid = { x: m + side + (n ? 6 : 22 * pad.k), y: top + (n ? 2 : 10), w: W - 2 * (m + side) - (n ? 12 : 44 * pad.k), h: H - top - m - (n ? 2 : 10) };
    const sx = (v) => m + (n ? 8 : 24 * pad.k) + (clamp(v, LO, 100) - LO) / (100 - LO) * (W - 2 * m - (n ? 16 : 48 * pad.k));
    L = { W, H, m, top, axis, head, cell, side, fields, mid, sx, narrow: n };
  }
  /* the place of square i of model s: in its field of 100 (10 squares lie in two rows of 5, bigger) */
  function spot(s, i, count) {
    const f = L.fields[s]; if (count <= 10) { const c = f.w / 5; return { x: f.x + (i % 5) * c, y: f.y + Math.floor(i / 5) * c, w: c }; }
    return { x: f.x + (i % 10) * L.cell, y: f.y + Math.floor(i / 10) * L.cell, w: L.cell };
  }
  /* the pans of the scales in the middle: k-th square of model s */
  function pan(s, k) {
    const { mid } = L, per = Math.max(3, Math.floor(mid.w * .42 / Math.max(5, L.cell * .62))), c = Math.min(L.cell * .72, mid.w * .42 / per);
    const tilt = balance(), cx = mid.x + mid.w * (s ? .76 : .24), cy = mid.y + mid.h * .62 + (s ? 1 : -1) * tilt;
    return { x: cx - per * c / 2 + (k % per) * c, y: cy - (Math.floor(k / per) + 1) * c, w: c, cy, cx, hw: per * c / 2 };
  }
  const balance = () => { const s = view?.mid?.scales; return s ? clamp((s[1] - s[0]) / Math.max(1, s[0] + s[1]) * L.mid.h * .5, -L.mid.h * .13, L.mid.h * .13) : 0; };

  /* ---------- a new picture ---------- */
  function set(next, { instant = false } = {}) {
    view = typeof next === 'function' ? next({ W: pad.W, H: pad.H, k: pad.k, narrow: pad.narrow }) : next; layout();
    const show = pad.begin(instant);
    view.fields.forEach((f, s) => {
      const fly = view.mid?.scales ? [] : null;
      f.cells.forEach((code, i) => {
        const share = typeof f.shares?.[i] === 'number' ? f.shares[i] : null, c = share === null ? COLOR[code] : mix(COLOR[2], COLOR[1], share);
        const turnOver = view.fast ? ['out', 1] : ['out', 120, (i % 10) * 40 + Math.floor(i / 10) * 14];
        let p = spot(s, i, f.cells.length), a = code === AGREE ? .4 : code === GONE ? 0 : 1;
        if (fly && (code === RIGHT) && view.mid.own?.[s]?.includes(i)) p = pan(s, view.mid.own[s].indexOf(i));
        const old = pad.get('q', `${s}:${i}`), before = old?.code, changed = old && !old.gone && before !== code;
        const [o] = pad.item('q', `${s}:${i}`, { s, i }, { x: p.x, y: p.y, w: p.w, a, r: c[0], g: c[1], b: c[2], drop: code === GONE ? 1 : 0 },
          { x: ['glide', 700, (i % 10) * 18], y: ['glide', 700, (i % 10) * 18], a: ['out', 300, (i % 17) * 12], r: turnOver, g: turnOver, b: turnOver, drop: ['line', 700, (i % 13) * 30] }, {});
        /* while exam follows exam the squares only change colour: a flip each time would never end */
        if (view.fast) { delete o.tw.f; o.now.f = 1; }
        else if (show && (changed || f.flip === view.turn && f.flip !== undefined && o.turn !== f.flip)) { o.now.f = 0; o.tw.f = { a: 0, b: 1, t: -((i % 10) * 40 + Math.floor(i / 10) * 14), ms: 260, ease: EASE.line }; }
        o.turn = f.flip; o.code = code; o.seen = !!f.seen?.[i]; o.focus = view.focus === i;
      });
    });
    const sc = view.scale || {};
    (sc.needles || []).forEach((v, s) => { if (v === null || v === undefined) return; pad.item('n', s, { s }, { x: v, a: 1 }, { x: ['pop', 420, (view.fast ? 0 : 500) + s * 60], a: ['out', 200] }, { a: 0, x: v }); });
    (sc.bars || []).forEach((b, s) => { if (!b) return; const mid = (b[0] + b[1]) / 2; pad.item('e', s, { s }, { lo: b[0], hi: b[1], a: 1 }, { lo: ['out', 500, 100], hi: ['out', 500, 100], a: ['out', 200] }, { a: 0, lo: mid, hi: mid }); });
    /* sc.pile: the marks of many exams fall one by one into two hills. sc.faint: the hills stay behind the error bars */
    (sc.hills || []).forEach((bins, s) => { if (!bins) return; for (const v in bins) pad.item('h', `${s}:${v}`, { s, v: +v }, { n: bins[v], a: sc.faint ? .34 : 1 }, { n: sc.pile ? ['line', 1100, ((+v * 37 + s * 53) % 13) * 90] : ['out', 300], a: ['out', 300] }, { n: 0, a: 1 }); });
    /* the four bars of the letters, and the habit behind them */
    const bars = view.mid?.bars; if (bars) bars.vals.forEach((v, i) => pad.item('b', i, { i }, { v: v / bars.max, hab: (bars.habit?.[i] || 0) / bars.max }, { v: ['out', 600, i * 70], hab: ['out', 400] }, { v: 0, hab: 0 }));
    const d = view.mid?.draws; if (d) pad.item('d', 'draws', {}, { up: 1, bar: d.low === undefined ? 0 : 1 }, { up: ['line', 1500], bar: ['out', 500] }, { up: 0, bar: 0 });
    pad.item('m', 'mid', view.mid || {}, { a: view.mid ? 1 : 0 }, { a: ['out', 240] }, { a: 0 });
    pad.end(() => false); pad.redraw();
  }

  /* ---------- drawing ---------- */
  function draw() {
    if (!view || !L) return; const { W, sx, axis, narrow } = L;
    scale(); view.fields.forEach(field); squares(); middle();
    if (view.tag) plate(view.tag, narrow ? W / 2 : W - L.m, narrow ? fs * .95 : fs * 1.1, fs * .92, SHADE, '#E3E8EC', narrow ? .5 : 1);
    if (view.head) words(view.head, L.m, fs * 1.35, 700, fs, PAPER);
  }
  /* the scale from 30 to 100 right answers in 100, the hills of past exams, the error bars, the two needles */
  function scale() {
    const { W, sx, axis, narrow } = L, tall = axis - fs * (narrow ? 3 : 3.2);
    g.fillStyle = 'rgba(160,186,212,.55)'; g.fillRect(sx(LO), axis, sx(100) - sx(LO), 1.5);
    for (let v = LO; v <= 100; v += 10) { g.fillRect(sx(v) - .75, axis, 1.5, 5); words(v === 100 && !narrow ? '100 in 100 right' : String(v), sx(v), axis + fs * 1.25, 500, fs * .92, SOFT, v === 100 && !narrow ? 'right' : 'center'); }
    const hills = pad.all('h').filter((o) => !o.gone); if (hills.length) {
      const top = Math.max(8, ...hills.map((o) => o.to.n)), unit = tall / top, w = sx(LO + 1) - sx(LO);
      for (const o of hills) {
        const { s, v } = o.it, n = o.now.n; if (n * unit < .4 || o.now.a < .02) continue; const x = sx(v) - w / 2 + (s ? w * .14 : 0), bw = Math.max(1.5, w * .86); g.fillStyle = rgba(TINT[s]); g.globalAlpha = .62 * o.now.a;
        if (unit < 3.5 || o.to.n > 40) { g.fillRect(x, axis - n * unit, bw, n * unit); continue; }
        /* each exam is one brick: the newest one still falls */
        const whole = Math.floor(n + 1e-6), part = n - whole; for (let k = 0; k < whole; k++) g.fillRect(x, axis - (k + 1) * unit, bw, unit - 1);
        if (part > .02) { g.globalAlpha = .62 * o.now.a * part; g.fillRect(x, axis - (whole + 1) * unit - (1 - part) * (1 - part) * unit * 5, bw, unit - 1); }
      }
      g.globalAlpha = 1;
    }
    for (const o of pad.all('e')) { const { s } = o.it, y = axis - tall * (s ? .34 : .14), a = sx(o.now.lo), b = sx(o.now.hi); g.globalAlpha = o.now.a; g.strokeStyle = 'rgba(6,11,17,.9)'; g.lineWidth = 6; g.beginPath(); g.moveTo(a, y); g.lineTo(b, y); g.stroke(); g.strokeStyle = rgba(TINT[s]); g.lineWidth = 3; g.beginPath(); g.moveTo(a, y); g.lineTo(b, y); g.moveTo(a, y - 6); g.lineTo(a, y + 6); g.moveTo(b, y - 6); g.lineTo(b, y + 6); g.stroke(); g.globalAlpha = 1; }
    const ns = pad.all('n').filter((o) => !o.gone).sort((p, q) => p.it.s - q.it.s);
    for (const o of ns) {
      const { s } = o.it, x = sx(o.now.x), y = axis - tall - fs * .2, other = ns.find((q) => q !== o), gapx = other ? o.now.x - other.now.x : 0, left = !other ? false : gapx < -.05 || (gapx <= .05 && !s);
      g.globalAlpha = o.now.a; g.strokeStyle = 'rgba(6,11,17,.9)'; g.lineWidth = 4.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x, axis); g.stroke(); g.strokeStyle = rgba(TINT[s]); g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x, axis); g.stroke(); g.fillStyle = rgba(TINT[s]); g.beginPath(); g.arc(x, axis, narrow ? 3 : 4.5 * pad.k, 0, 7); g.fill();
      const name = `${'AB'[s]} ${Math.round(o.now.x)}`; font(700, fs); const wide = g.measureText(name).width + fs * .95;
      /* the plate stays inside the picture, also at 100 */
      plate(name, x, y - fs * .5, fs, rgba(TINT[s]), INK, clamp(other ? (left ? 1.02 : -.02) : .5, (x + wide - W + 1) / wide, (x - 1) / wide)); g.globalAlpha = 1;
    }
  }
  function field(f, s) {
    const at = L.fields[s], y = at.y - fs * (L.narrow ? .55 : .8), name = L.narrow ? 'AB'[s] : f.name;
    g.fillStyle = rgba(TINT[s]); g.beginPath(); g.roundRect(at.x, y - fs * .72, fs * .5, fs * .86, 2); g.fill();
    const w = words(name, at.x + fs * .85, y, 700, fs, PAPER); if (f.score) { const [t, z] = fit(f.score, f.short, at.w - w - fs * 1.6, fs, 600); if (t) words(t, at.x + at.w, y, 600, z, SOFT, 'right'); }
  }
  function squares() {
    const all = pad.all('q');
    for (const o of all) {
      const c = o.now; if (c.a < .02 && !(o.to.drop && c.drop < 1)) continue; const gap = clamp(c.w * .1, .6, 3), f = c.f ?? 1, sq = f < 1 ? Math.abs(Math.cos(f * Math.PI)) : 1, fall = c.drop || 0;
      const x = c.x + gap / 2, y = c.y + gap / 2 + fall * fall * L.cell * 5, w = c.w - gap; if (w <= 0) continue; g.globalAlpha = o.to.drop ? Math.max(0, 1 - fall) : c.a;
      const h = w * Math.max(.08, sq); g.fillStyle = rgba([c.r, c.g, c.b]); g.fillRect(x, y + (w - h) / 2, w, h);
      if (f < .5) continue;
      if (o.code === KNEW) { g.fillStyle = PAPER; g.beginPath(); g.arc(x + w / 2, y + w / 2, Math.max(1.2, w * .2), 0, 7); g.fill(); }
      if (o.seen && !o.to.drop) { g.fillStyle = 'rgba(5,10,16,.55)'; g.fillRect(x, y, w, w); g.strokeStyle = 'rgba(236,238,239,.8)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x + 1, y + w - 1); g.lineTo(x + w - 1, y + 1); g.stroke(); }
      if (o.focus) { g.strokeStyle = YELLOW; g.lineWidth = 2.5; g.strokeRect(x - 1.5, y - 1.5, w + 3, w + 3); }
    }
    g.globalAlpha = 1;
  }
  /* several lines of text in the middle. Gives the next free y */
  function lines(text, x, y, w, weight, size, color, max = 4, mono = false) {
    font(weight, size, mono ? MONO : FONT); const out = ['']; for (const word of text.split(' ')) { const t = out.at(-1) ? `${out.at(-1)} ${word}` : word; if (g.measureText(t).width > w && out.at(-1)) out.push(word); else out[out.length - 1] = t; }
    out.slice(0, max).forEach((l, i) => words(l, x, y + i * size * 1.3, weight, size, color, 'left', mono ? MONO : FONT)); return y + Math.min(max, out.length) * size * 1.3;
  }
  /* the lead of B in 2,000 exams drawn again: a small hill. Red: B was not ahead. Then the error bar under it */
  function draws(d, x, y, w, h) {
    const { narrow } = L, z = fs, o = pad.get('d', 'draws'), up = o?.now.up ?? 1, bar = o?.now.bar ?? 0, { means } = d.draws, count = Math.round(means.length);
    const bins = new Map(); let behind = 0; for (const m of means) { const s = Math.round(m * 102), b = Math.ceil(s / 2); bins.set(b, (bins.get(b) || 0) + 1); if (s <= 0) behind++; }
    const reach = 12, cx = x + w / 2, step = w / (2 * reach + 1), floor = y + h - z * (narrow ? 2.8 : 3.4), tall = floor - y - z * (narrow ? 2.6 : 3.4), top = Math.max(...bins.values()), px = (points) => cx + points / 1.96 * step;
    const [t1, z1] = fit(d.title, d.titleShort, w, z * 1.05, 700); if (t1) words(t1, cx, y + z * 1.1, 700, z1, PAPER, 'center');
    if (!d.draws.low && d.draws.low !== 0) { const [t2, z2] = fit(`red: B not ahead, ${behind.toLocaleString('en-US')} times`, `red: ${behind.toLocaleString('en-US')}`, w, z, 600); if (t2 && up > .97) words(t2, cx, y + z * 2.6, 600, z2, '#FF9C8A', 'center'); }
    for (const [b, n] of bins) { const k = clamp(b, -reach, reach), hh = tall * n / top * clamp(up * 1.6 - (k + reach) / (2 * reach) * .6, 0, 1); if (hh < .5) continue; g.fillStyle = b <= 0 ? rgba([176, 70, 58]) : '#C8D4DE'; g.fillRect(cx + (k - .5) * step - step / 2 + .5, floor - hh, Math.max(1, step - 1), hh); }
    g.fillStyle = 'rgba(160,186,212,.55)'; g.fillRect(x, floor, w, 1.5);
    const zx = px(0); g.strokeStyle = PAPER; g.lineWidth = 1.5; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(zx, floor - tall); g.lineTo(zx, floor + 5); g.stroke(); g.setLineDash([]); words('0', zx, floor + z * 1.3, 700, z, PAPER, 'center');
    if (bar > .02) {
      const lo = d.draws.low * 100, hi = d.draws.high * 100, a = px(lo * bar), b = px(hi * bar), by = floor + z * (narrow ? 1.9 : 2.2); g.globalAlpha = bar; g.strokeStyle = YELLOW; g.lineWidth = 3; g.beginPath(); g.moveTo(a, by); g.lineTo(b, by); g.moveTo(a, by - 6); g.lineTo(a, by + 6); g.moveTo(b, by - 6); g.lineTo(b, by + 6); g.stroke();
      words(`${lo.toFixed(0)}`, a, by + z * 1.15, 700, z, PAPER, 'center'); words(`+${hi.toFixed(0)}`, b, by + z * 1.15, 700, z, PAPER, 'center'); g.globalAlpha = 1;
    } else { words(narrow ? 'B behind' : 'B behind', x, floor + z * 1.3, 600, z * .92, SOFT); words('B ahead', x + w, floor + z * 1.3, 600, z * .92, SOFT, 'right'); }
  }
  function panel(x, y, w, h, fill = 'rgba(8,14,22,.86)') { g.beginPath(); g.roundRect(x, y, w, h, 7); g.fillStyle = fill; g.fill(); g.strokeStyle = 'rgba(160,186,212,.3)'; g.lineWidth = 1; g.stroke(); }
  function middle() {
    const o = pad.get('m', 'mid'), d = view.mid; if (!d || !o) return; const { mid, narrow } = L, { x, y, w, h } = mid, z = fs; g.globalAlpha = o.now.a;
    if (d.q) {
      panel(x, y, w, h); const p = narrow ? 5 : 14 * pad.k, iw = w - 2 * p; let at = y + p + z;
      at = lines(narrow ? d.short : d.q, x + p, at, iw, 700, z, PAPER, narrow ? 2 : 3);
      if (d.choices && !narrow) { d.choices.forEach((c, i) => words(`${'ABCD'[i]}. ${c}`, x + p + (i % 4) * iw / 4, at + z * .2, i === d.answer && d.showAnswer ? 800 : 500, z, i === d.answer && d.showAnswer ? PAPER : SOFT)); at += z * 1.7; }
      if (d.says) for (const s of d.says) {
        at += narrow ? 2 : z * .3; const t = `${'AB'[s.who]}: ${s.text}`, mark = s.mark; at = lines(t, x + p, at + (narrow ? 0 : 2), iw, 600, z, rgba(TINT[s.who]), 2, !narrow);
        if (mark) { plate(mark[0], x + p, at - z * .25, z * .95, mark[1] ? PINK : PAPER, mark[1] ? BLOOD : INK, 0); at += z * 1.35; }
      }
      if (d.bars) {
        const top = at + z * .2, bottom = y + h - z * 1.6 - (d.note ? z * 1.5 : 0), tall = Math.max(10, bottom - top), bw = iw / 4;
        d.bars.vals.forEach((v, i) => {
          const o2 = pad.get('b', i), bx = x + p + i * bw, hh = tall * clamp(o2?.now.v ?? v / d.bars.max, 0, 1), hab = tall * (o2?.now.hab ?? 0);
          g.fillStyle = i === d.bars.pick ? YELLOW : rgba(TINT[d.bars.who], .8); g.fillRect(bx + bw * .18, bottom - hh, bw * .64, hh);
          if (hab > 1) { g.strokeStyle = PAPER; g.lineWidth = 2; g.setLineDash([4, 3]); g.strokeRect(bx + bw * .12, bottom - hab, bw * .76, hab); g.setLineDash([]); }
          words('ABCD'[i], bx + bw / 2, bottom + z * 1.15, 700, z, PAPER, 'center');
        });
      }
      if (d.note) { const [t, s] = fit(d.note, d.noteShort, iw, z * .95, 600); if (t) words(t, x + p, y + h - p * .6, 600, s, SOFT); }
    } else if (d.scales) {
      const t = balance(), by = y + h * .62, ax = x + w * .24, bx = x + w * .76, cx = x + w / 2;
      g.strokeStyle = '#8CA0B4'; g.lineWidth = 3; g.beginPath(); g.moveTo(ax, by - t); g.lineTo(bx, by + t); g.stroke(); g.fillStyle = '#8CA0B4'; g.beginPath(); g.moveTo(cx, by); g.lineTo(cx - 9, by + h * .2); g.lineTo(cx + 9, by + h * .2); g.closePath(); g.fill();
      [0, 1].forEach((s) => { const p = pan(s, 0); g.fillStyle = rgba(TINT[s]); g.fillRect(p.cx - p.hw - 4, p.cy + 1, p.hw * 2 + 8, 3); const label = narrow ? `${'AB'[s]} only: ${d.scales[s]}` : `only ${'AB'[s]} right: ${d.scales[s]}`; const [t2, z2] = fit(label, `${'AB'[s]}: ${d.scales[s]}`, w * .48, z, 700); if (t2) words(t2, p.cx, y + h * .9 + (narrow ? 2 : 0), 700, z2, PAPER, 'center'); });
      if (d.title) { const [t2, z2] = fit(d.title, d.titleShort, w, z, 600); if (t2) words(t2, cx, y + z * 1.1, 600, z2, SOFT, 'center'); }
    } else if (d.draws) {
      draws(d, x, y, w, h);
    } else if (d.big) {
      const cx = x + w / 2; let at = y + h * .34;
      const [t, s] = fit(d.big, d.bigShort, w - 8, z * (narrow ? 1.5 : 2.4), 800); if (t) words(t, cx, at, 800, s, d.bad ? '#FF9C8A' : PAPER, 'center');
      for (const [l, sh] of d.sub || []) { at += z * (narrow ? 1.5 : 1.8); const [t2, z2] = fit(l, sh, w - 8, z * (narrow ? 1 : 1.1), 600); if (t2) words(t2, cx, at, 600, z2, SOFT, 'center'); }
    } else if (d.doc) {
      const p = narrow ? 5 : 12 * pad.k, iw = w - 2 * p; panel(x, y, w, h, 'rgba(222,229,236,.96)'); let at = y + p + z;
      font(800, z); g.fillStyle = INK; g.textAlign = 'left'; const [t, s] = fit(d.title, d.titleShort, iw, z, 800); if (t) { g.fillText(t, x + p, at); } at += z * 1.6;
      /* the forum page, word by word, with the run of words that was found */
      const parts = d.doc.split(' '); let cx = x + p; const size = narrow ? 10.6 : z * .95; font(500, size);
      let cut = false; parts.forEach((word, i) => { const ww = g.measureText(word + ' ').width; if (cx + ww > x + w - p && cx > x + p) { if (at + size * 1.45 > y + h - p) { if (!cut) g.fillText('…', cx, at); cut = true; } else { cx = x + p; at += size * 1.45; } } if (cut) return; const hit = d.run && i >= d.run[0] && i < d.run[0] + d.run[1]; if (hit) { g.fillStyle = YELLOW; g.fillRect(cx - 1, at - size, ww + 1, size * 1.3); } g.fillStyle = INK; font(hit ? 800 : 500, size); g.fillText(word, cx, at); font(500, size); cx += ww; });
    }
    g.globalAlpha = 1;
  }

  pad.stage.resize();
  return Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(pad.stage), ...Object.getOwnPropertyDescriptors({ set, pad, get view() { return view; }, where: () => null, pulse() {} }) });
}
