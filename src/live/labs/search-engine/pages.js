/* The picture of the search engine: a shelf with pages, a list for every word, and the answer the way a search page shows it.
   Drawn for this lab. Light, letters and movement come from ../../ink.js.

   A view is a plain object, or a function (room) => view when a phone needs another arrangement:
     cols     how much of the width the index gets (1: all of it, there is no answer yet). On a phone it is the height
     shelf    how much of its height the shelf gets, disk: the same for the disk, the lists get the rest
     ask      { text, hues: { word: number }, tests: ['ok' | 'bad' | 'mixed' | ''] }        the question in the search field, and how the five went
     pages    { doc, name, text, hues, rank, off, dim, hurt, press, thick }     rank: its place in the answer
     lists    { word, hue, docs: [{ doc, count }], dim, finger, kept: Set, from: 'pages' | 'disk', steps: [[step, count, bytes]] }
     mode     'docs' 4 bytes an entry, 'counts' 8 bytes, 'steps' as many as it needs
     bars     { doc: [{ hue, count, slow, wide }] }    slow, wide missing: every time the word is there counts the same
     points   { doc: number }     read 0..1: a light goes over every word     count { value, text, short, bad }
     files    { k, name, slot: 0 | 1, part: 0..1, parts: [[bytes, hue]], hurt }     on the disk, one behind the other
     diskSub  words next to "Disk"                                     power: false: the memory is dark
     size     'big' or 'huge' lists, ghost: bytes an entry had before    outlines how long the list was
     marks    { k, page | word + at, text, tone }                      jolt: 1 shakes, quick: true for live traffic */
import { BLOOD, INK, PAPER, PINK, SOFT, YELLOW, blend, clamp, createPad, lerp, rgba } from '../../ink.js';

/* a word of the question has one colour everywhere: light on the night, deep on paper */
const LIGHT = [[143, 196, 255], [255, 185, 138], [168, 224, 176]], DEEP = [[40, 112, 206], [214, 100, 24], [44, 142, 74]], GREY = [150, 172, 194], WALL = [236, 240, 244];
const light = (h) => (h === undefined || h < 0 ? GREY : LIGHT[h % 3]), deep = (h) => DEEP[h % 3], SHAPE = .76;
const cut = (text) => text.split(/\s+/).filter(Boolean).map((t) => ({ t, w: t.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase() }));

export function createStage(canvas, { calm = false } = {}) {
  let raw = null, view = null, at = null, fs = 13;
  const pad = createPad(canvas, { calm, layout: () => { if (raw) set(raw, { instant: true }); }, draw }), { g, words, plate, font } = pad, cuts = new Map(), parts = (t) => { if (!cuts.has(t)) cuts.set(t, cut(t)); return cuts.get(t); };

  /* ---------- where everything stands ---------- */
  function room(v) {
    const { W, H, k, narrow } = pad, mx = narrow ? 9 : 22 * k, my = narrow ? 8 : 15 * k, gap = narrow ? 7 : 34 * k, all = (v.cols ?? 1) >= 1, cols = all ? 1 : narrow ? v.small ?? .38 : v.cols; fs = narrow ? clamp(12 * k, 11, 13) : clamp(13.6 * k, 11.5, 25);
    const fh = v.ask ? (narrow ? 25 : 35 * k) : 0, low = fh ? fh + (narrow ? 6 : 13 * k) : 0, over = narrow && !all ? low : 0, left = narrow ? { x: mx, y: my + over, w: W - 2 * mx, h: (H - 2 * my - over) * cols - (all ? 0 : gap / 2) } : { x: mx, y: my, w: (W - 2 * mx) * cols - (all ? 0 : gap / 2), h: H - 2 * my }, right = narrow ? { x: mx, y: left.y + left.h + gap, w: W - 2 * mx, h: H - my - left.y - left.h - gap } : { x: left.x + left.w + gap, y: my, w: W - 2 * mx - left.w - gap, h: H - 2 * my };
    const field = all || narrow ? { x: narrow ? mx : W / 2 - 200 * k, y: my, w: narrow ? W - 2 * mx : 400 * k, h: fh } : { x: right.x, y: right.y, w: right.w, h: fh }; if (all) { left.y += low; left.h -= low; } else if (!narrow) { right.y += low; right.h -= low; }
    const sh = left.h * (narrow && !all ? 0 : v.shelf ?? 0), dh = left.h * (v.disk ?? 0) * (narrow && v.disk ? 1.42 : 1), shelf = { x: left.x, y: left.y, w: left.w, h: sh }, disk = { x: left.x, y: left.y + left.h - dh, w: left.w, h: dh }, lists = { x: left.x, y: left.y + sh, w: left.w, h: left.h - sh - dh };
    return { left, right, field, shelf, disk, lists, narrow, k };
  }
  /* the shelf: one row or two, whatever makes the pages larger */
  function slots(n, a) { let best = null; for (const r of [1, 2]) { const per = Math.ceil(n / r), gx = 12 * at.k, gy = 15 * at.k, h = Math.min((a.h - 8 * at.k - gy * (r - 1)) / r, (a.w - gx * (per - 1)) / per / SHAPE, 260 * at.k); if (!best || h > best.h * 1.35) best = { r, per, gx, gy, h, w: h * SHAPE }; } const { per, gx, gy, h, w, r } = best, tall = r * h + (r - 1) * gy, y0 = a.y + Math.max(0, (a.h - 8 * at.k - tall) / 2); return (i) => { const row = Math.floor(i / per), inRow = Math.min(per, n - row * per), x0 = a.x + (a.w - inRow * w - (inRow - 1) * gx) / 2; return { x: x0 + (i % per) * (w + gx), y: y0 + row * (h + gy), w, h }; }; }
  const places = (n, a) => { const h = Math.min(a.h / Math.max(n, at.narrow ? 2 : 3), (at.narrow ? 62 : 104) * at.k); return (i) => ({ x: a.x, y: a.y + i * h, w: a.w, h }); };

  /* ---------- a new picture ---------- */
  function set(next, { instant = false, fx = true } = {}) {
    raw = next; const first = !view; view = typeof next === 'function' ? next({ W: pad.W, H: pad.H, k: pad.k, narrow: pad.narrow }) : next; if (!pad.W) return; at = room(view);
    const v = view, show = pad.begin(instant || first) && fx, q = !!v.quick, go = ['glide', q ? 420 : 900], soon = ['out', q ? 160 : 320], fits = Math.max(1, Math.floor(at.right.h / (at.narrow ? 25 : 46 * at.k))), pages = (v.pages || []).map((p) => (p.rank >= fits ? { ...p, rank: undefined, dim: true } : p)), ranked = pages.filter((p) => p.rank !== undefined).length;
    if (v.ask) pad.item('q', '', v.ask, { ...at.field, a: 1 }, { all: go, a: soon }, { a: 0 }); const typed = pad.get('q', ''); if (typed && typed.said !== v.ask?.text) { typed.said = v.ask?.text; typed.since = show && !v.ask?.still ? pad.time : -9; }
    const slot = slots(Math.max(1, pages.length), at.shelf), row = places(ranked, at.right), noShelf = !(at.shelf.h > 0);
    pages.forEach((p, i) => {
      const s = slot(i), inRow = p.rank !== undefined, r = inRow ? row(p.rank) : null, ph = inRow ? r.h - 9 * at.k : s.h, to = inRow ? { x: r.x, y: r.y + 4 * at.k, h: ph, w: ph * SHAPE } : noShelf ? { x: at.shelf.x, y: at.lists.y - 30, h: 30, w: 24 } : s;
      if (!noShelf) pad.item('s', p.doc, p, { ...s, a: p.off ? 0 : inRow ? 1 : 0 }, { all: go, a: soon }, { a: 0 });
      const old = pad.get('p', p.doc), late = inRow && show && old?.it.rank === undefined ? 90 * p.rank : 0; pad.item('p', p.doc, p, { ...to, a: p.off || (noShelf && !inRow) ? 0 : 1, dim: p.dim ? 1 : 0, hurt: p.hurt ? 1 : 0, thick: p.thick || 0 }, { all: [go[0], go[1], late], a: soon, dim: soon, hurt: soon }, { a: 0, y: inRow ? to.y + 24 * at.k : to.y - 90 * at.k });
      if (inRow) pad.item('r', p.doc, p, { ...r, a: 1, pts: v.points?.[p.doc] ?? 0 }, { all: go, a: ['out', 300, late + (q ? 60 : 420)], pts: ['out', q ? 300 : 800, 300] }, { a: 0 });
    });
    /* the lists */
    const lists = v.lists || [], units = { docs: 4, counts: 8, steps: 2 }[v.mode || 'docs'], two = lists.length > (at.narrow ? 5 : 4) && at.lists.w > 300 ? 2 : 1, per = Math.ceil(lists.length / two), lw = at.lists.w / two - (two - 1) * 14 * at.k, air = lists.some((l) => l.finger !== undefined) ? (at.narrow ? 17 : 32 * at.k) : 0, rh = Math.min((at.lists.h - 6 * at.k - 2 * air) / Math.max(1, per), (two > 1 ? 42 : { big: 92, huge: 150 }[v.size] || 66) * at.k); font(700, fs);
    const label = Math.max(0, ...lists.map((l) => g.measureText(l.word).width)) + fs * 1.7, long = (l) => (v.mode === 'steps' ? l.steps.reduce((s, x) => s + x[2], 0) : l.docs.length * units), most = Math.max(1, ...lists.map((l) => l.docs.length)), unit = Math.min({ big: 14, huge: 20 }[v.size] * at.k || 9.5 * at.k, (lw - label - most * 4 * at.k) / Math.max(1, ...lists.map(long))), bh = Math.min(rh * (two > 1 ? .74 : .56), ({ big: 48, huge: 84 }[v.size] || 40) * at.k), y0 = at.lists.y + (at.lists.h - rh * per) / 2;
    lists.forEach((l, i) => {
      const x = at.lists.x + Math.floor(i / per) * (lw + 28 * at.k), y = y0 + (i % per) * rh, mid = y + rh / 2; pad.item('l', l.word, l, { x, y: mid - bh / 2, w: label, h: bh, a: 1, dim: l.dim ? 1 : 0 }, { all: go, a: soon, dim: soon }, { a: 0 }); let bx = x + label + 6 * at.k;
      l.docs.forEach((d, j) => {
        const w = (v.mode === 'steps' ? l.steps[j][2] : units) * unit, home = l.from === 'disk' ? { x: at.disk.x + at.disk.w * (.2 + .5 * (i + j / 9) / lists.length), y: at.disk.y, w: 8, h: 8 } : pad.get('p', d.doc)?.now, late = l.from && show ? (l.from === 'disk' ? 40 * j + 120 * i : 170 * (d.doc - 1) + 22 * i) : 0, enter = l.from && home ? { a: 1, x: home.x + home.w * .3, y: home.y + home.h * .5, w: 8 * at.k, h: 5 * at.k } : { a: 0, y: mid - bh / 2 - 18 * at.k, x: bx };
        pad.item('b', l.word + ':' + d.doc, { ...d, l, step: l.steps?.[j], i: j, bytes: v.mode === 'steps' ? l.steps[j][2] : units, huge: v.size === 'huge' }, { x: bx, y: mid - bh / 2, w, h: bh, a: 1, m: units === 4 ? 0 : units === 8 ? 1 : 2, on: l.kept?.has(d.doc) || l.hit?.has(d.doc) ? 1 : 0, dim: l.dim || (l.kept && !l.kept.has(d.doc)) ? 1 : 0 }, { all: [l.from ? 'glide' : go[0], l.from ? 850 : go[1], late], a: ['out', 200, late], on: soon, dim: soon }, enter); bx += w + 4 * at.k;
      });
      if (v.ghost) pad.item('g', l.word, l, { x: x + label + 6 * at.k, y: mid - bh / 2, w: l.docs.length * (v.ghost * unit + 4 * at.k) - 4 * at.k, h: bh, a: 1 }, { all: go, a: ['out', 500, 300] }, { a: 0 });
      if (l.finger !== undefined && l.docs.length) { const j = Math.min(l.finger, l.docs.length - 1), b = pad.get('b', l.word + ':' + l.docs[j].doc), past = l.finger >= l.docs.length ? b.to.w + 5 * at.k : 0; pad.item('f', l.word, { up: i > 0, past }, { x: b.to.x + b.to.w / 2 + past, y: i > 0 ? mid + bh / 2 : mid - bh / 2, a: past ? .35 : 1 }, { all: ['glide', q ? 200 : 460], a: soon }, { a: 0, y: i > 0 ? mid + bh : mid - bh }); }
    });
    /* the bars of the answer */
    const all = pages.filter((p) => p.rank !== undefined).flatMap((p) => v.bars?.[p.doc] || []), top = Math.max(at.narrow ? 8 : 10, ...all.map((b) => b.count)), widest = Math.max(.0001, ...all.map((b) => b.wide ?? 0));
    for (const p of pages) if (p.rank !== undefined) (v.bars?.[p.doc] || []).forEach((b, j, l) => pad.item('t', p.doc + ':' + j, { ...b, doc: p.doc, j, n: l.length }, { n: b.count, u: 1 / top, sq: b.slow === undefined ? 0 : 1, slow: b.slow ?? 1.2, wide: b.slow === undefined ? 1 : b.wide / widest, a: 1 }, { all: ['glide', q ? 420 : 1300], n: ['out', q ? 420 : 1100, q ? 0 : 350], a: soon }, { n: 0, a: 0 }));
    /* the disk comes only after the lists have made room for it. A file that is there already is whole, one that is written grows */
    const room0 = show && v.disk && !pad.get('d', '') ? 520 : 0, later = ['out', 300, room0];
    if (v.disk) pad.item('d', '', v, { ...at.disk, a: 1 }, { all: go, a: later }, { a: 0, y: at.disk.y + 30 });
    for (const f of v.files || []) pad.item('e', f.k, f, { slot: f.slot, part: f.part ?? 1, hurt: f.hurt ? 1 : 0, a: 1 }, { slot: ['glide', 700, 200], part: ['line', q ? 700 : 1200, room0], hurt: soon, a: later }, { a: 0, part: (f.part ?? 1) < 1 ? 0 : 1 });
    if (v.count) pad.item('n', '', v.count, { v: v.count.value, a: 1 }, { v: ['line', v.count.ms || (q ? 200 : 700)], a: soon }, { v: 0, a: 0 });
    pad.item('w', '', v, { read: v.read ?? 0, off: v.power === false ? 1 : 0, shelf: noShelf ? 0 : 1, a: 1 }, { read: ['line', v.read ? 2600 : 10], off: ['out', 260], shelf: soon });
    for (const m of v.marks || []) pad.item('m', m.k, m, { a: 1 }, { a: ['out', 220, show ? m.wait || 0 : 0] }, { a: 0 });
    pad.end((o) => { if (o.type === 'b' && show && v.power === false && !q) { pad.shatter(o.now.x, o.now.y, o.now.w, o.now.h, at.lists.y + at.lists.h); } return false; }); if (v.jolt && show) pad.jolt(v.jolt);
  }

  /* ---------- paper ---------- */
  function lines(o, z, w) { const key = `${z.toFixed(1)}:${w.toFixed(0)}`; if (o.set?.key === key && o.set.text === o.it.text) return o.set; font(500, z); const space = g.measureText(' ').width, list = []; let x = 0, y = 0; parts(o.it.text).forEach((p, i) => { const tw = g.measureText(p.t).width; if (x && x + tw > w) { x = 0; y++; } list.push({ ...p, i, x, y, tw }); x += tw + space; }); return (o.set = { key, text: o.it.text, list, rows: y + 1 }); }
  function sheet(o, before, total) {
    const p = o.it, { x, y, w, h, a, dim, hurt, thick } = o.now; if (a < .02) return; const k = at.k, look = pad.get('w', '')?.now || {}, hot = pad.hot === p.doc; g.save(); g.globalAlpha = a * lerp(1, .3, dim); if (hot) g.translate(0, -4 * k);
    for (let i = Math.round(thick); i > 0; i--) { g.fillStyle = i % 2 ? '#B9C2CA' : '#D3DADF'; g.beginPath(); g.roundRect(x + i * 1.7 * k, y - i * 1.7 * k, w, h, 3 * k); g.fill(); }
    g.shadowColor = 'rgba(2,7,13,.55)'; g.shadowBlur = 14 * k; g.shadowOffsetY = 5 * k; const paper = g.createLinearGradient(x, y, x, y + h); paper.addColorStop(0, rgba(blend([246, 247, 246], [250, 214, 205], hurt))); paper.addColorStop(1, rgba(blend([222, 227, 230], [238, 190, 178], hurt))); g.fillStyle = paper; g.beginPath(); g.roundRect(x, y, w, h, 3.5 * k); g.fill(); g.shadowColor = 'transparent';
    const num = clamp(h * .16, Math.min(11, h * .62), 24 * k), m = Math.max(3, w * .09); if (num >= 10.4) { font(800, num); g.fillStyle = INK; g.textAlign = 'left'; g.fillText(p.doc, x + m, y + m * .7 + num * .8); font(600, Math.max(10.5, num * .62)); if (p.name && w > 74 * k && g.measureText(p.name).width < w - 2 * m - num * .9) { g.fillStyle = 'rgba(21,32,43,.72)'; g.fillText(p.name, x + m + num * .95, y + m * .7 + num * .8); } }
    /* the text: letters when there is room for them, small bars when there is not */
    const top = y + m * .7 + num * 1.32, tw = w - 2 * m, room = y + h - m - top, z = clamp(w * .088, 6, 15 * k), real = z >= 10.4, set = lines(o, real ? z : 11, real ? tw : 150), lh = real ? z * 1.36 : clamp(room / Math.max(6, Math.min(set.rows, 12)), 2.4, 9 * k), sc = real ? 1 : tw / 150, now = look.read * total;
    if (h > 26) for (const t of set.list) { const ty = top + t.y * lh; if (ty + lh * .8 > y + h - m * .5) break; const hue = p.hues?.[t.w], tx = x + m + t.x * sc, ww = t.tw * sc, seen = look.read > 0 && look.read < 1 ? before + t.i - now : 9; if (real) { if (hue !== undefined) { g.fillStyle = rgba(light(hue), .95); g.beginPath(); g.roundRect(tx - 2, ty - z * .06, ww + 4, z * 1.22, 3); g.fill(); } if (seen <= 0 && seen > -7) { g.fillStyle = `rgba(255,198,40,${1 + seen / 7})`; g.fillRect(tx - 2, ty - z * .06, ww + 4, z * 1.22); } font(hue !== undefined ? 700 : 500, z); g.fillStyle = INK; g.fillText(t.t, tx, ty + z * .86); } else { g.fillStyle = seen <= 0 && seen > -7 ? YELLOW : hue !== undefined ? rgba(deep(hue)) : 'rgba(21,32,43,.24)'; g.fillRect(tx, ty + lh * .18, Math.max(1.5, ww - sc * 2), Math.max(1.6, lh * (hue !== undefined ? .7 : .5))); } }
    if (hurt > .02) { g.strokeStyle = `rgba(255,122,102,${hurt})`; g.lineWidth = 2 * k; g.beginPath(); g.roundRect(x, y, w, h, 3.5 * k); g.stroke(); } g.restore(); if (p.press && a > .5) pad.hit(p.doc, x, y, w, h);
  }

  /* ---------- lists and fingers ---------- */
  function list(o) { const l = o.it, { x, y, w, h, a, dim } = o.now, c = light(l.hue); g.globalAlpha = a * lerp(1, .32, dim); g.fillStyle = l.hue === undefined ? 'rgba(150,172,194,.16)' : rgba(c, .95); g.beginPath(); g.roundRect(x, y, w, h, 5 * at.k); g.fill(); font(700, fs); g.fillStyle = l.hue === undefined ? '#D8E1E9' : INK; g.textAlign = 'left'; g.fillText(l.word, x + fs * .7, y + h / 2 + fs * .36); g.globalAlpha = 1; }
  function brick(o) {
    const b = o.it, { x, y, w, h, a, m, on, dim } = o.now; if (a < .02) return; const k = at.k, c = light(b.l.hue), body = blend([26, 42, 60], c, .2 + .16 * on); g.globalAlpha = a * lerp(1, .38, dim); g.fillStyle = rgba(body, .96); g.beginPath(); g.roundRect(x, y, w, h, Math.min(4 * k, w / 4)); g.fill(); g.strokeStyle = on > .5 ? rgba(c, 1) : rgba(c, .6); g.lineWidth = (on > .5 ? 2 : 1.1) * k; g.stroke(); g.fillStyle = rgba([255, 255, 255], .13); g.fillRect(x + 2, y + 1, Math.max(0, w - 4), 1.4 * k);
    if (b.huge) { const n = b.bytes, cw = w / n; g.fillStyle = rgba(c, .85); for (let i = 0; i < n; i++) g.fillRect(x + i * cw + 1.5 * k, y + h + 7 * k, Math.max(1, cw - 3 * k), 7 * k); }
    if (h > 13) {
      const z = Math.min(b.huge && !at.narrow ? fs * 1.5 : fs * 1.08, h * .74), t = String(b.doc), mix = clamp(m, 0, 1), last = clamp(m - 1, 0, 1), put = (text, cx, cy, s, al, weight = 700) => { if (al < .05 || s < 10.4) return; g.globalAlpha = a * al * lerp(1, .5, dim); font(weight, s); if (g.measureText(text).width > w - 1) return; g.textAlign = 'center'; g.fillStyle = PAPER; g.fillText(text, cx, cy + s * .36); }, half = w * .29, tall = w < h * 1.5 && h > 26; font(700, z); const room = tall || g.measureText(t + b.count + '×').width + 14 * k < w;
      if (last < 1) { put(t, x + (tall || !room ? w / 2 : lerp(w / 2, half, mix)), y + h * (tall ? lerp(.5, .3, mix) : .5), tall ? Math.min(z, h * .42) : z, 1 - last); if (mix > .02 && room) { g.globalAlpha = a * mix * (1 - last) * .5; g.fillStyle = rgba(c, .8); if (tall) g.fillRect(x + 2, y + h * .52, w - 4, 1); else g.fillRect(x + w * .54, y + h * .2, 1, h * .6); if (room) put(b.count + '×', x + w * (tall ? .5 : .77), y + h * (tall ? .74 : .5), tall ? Math.min(z * .92, h * .38) : z * .92, mix * (1 - last), 600); } }
      if (last > 0 && b.step) { const s = b.huge && !at.narrow ? Math.min(fs * 1.4, h * .36, w * .3) : Math.min(fs * .98, h * .42); put(String(b.step[0]), x + w / 2, y + h * .3, Math.max(10.5, s), last); put(String(b.step[1]), x + w / 2, y + h * .74, Math.max(10.5, s * .96), last * .8, 500); g.globalAlpha = a * last * .45; g.fillStyle = rgba(c, .9); g.fillRect(x + 2, y + h * .52, w - 4, 1); }
    } g.globalAlpha = 1;
  }
  function finger(o) {
    const { x, y, a } = o.now, k = at.k, up = o.it.up, s = up ? 1 : -1, l = at.narrow ? 19 : 36 * k, r = at.narrow ? 4.8 : 8.6 * k, tip = y + s * (2 * k + (pad.calm ? 0 : Math.sin(pad.time * 5 + (up ? 2 : 0)) * 1.3 * k)); g.globalAlpha = a; g.fillStyle = 'rgba(2,7,13,.5)'; g.beginPath(); g.roundRect(x - r + 1.5 * k, Math.min(tip, tip + s * l) + 2.5 * k, 2 * r, l, r); g.fill();
    const skin = g.createLinearGradient(x - r, 0, x + r, 0); skin.addColorStop(0, '#FFD65C'); skin.addColorStop(.6, YELLOW); skin.addColorStop(1, '#DB9E0C'); g.fillStyle = skin; g.beginPath(); g.roundRect(x - r, Math.min(tip, tip + s * l), 2 * r, l, [up ? r : 2, up ? r : 2, up ? 2 : r, up ? 2 : r]); g.fill(); g.fillStyle = 'rgba(255,246,214,.92)'; g.beginPath(); g.roundRect(x - r * .58, tip + (up ? r * .4 : -r * .4 - r * 1.25), r * 1.16, r * 1.25, r * .5); g.fill(); g.strokeStyle = 'rgba(120,82,0,.5)'; g.lineWidth = 1; for (const q of [.56, .66]) { g.beginPath(); g.moveTo(x - r * .6, tip + s * l * q); g.lineTo(x + r * .6, tip + s * l * q); g.stroke(); } g.globalAlpha = 1;
  }

  /* ---------- the answer ---------- */
  const share = (n, slow) => n / (n + slow);
  function result(o) {
    const p = o.it, { x, y, w, h, a, pts } = o.now, k = at.k, ph = h - 9 * k, sx = x + ph * SHAPE + (at.narrow ? 9 : 16 * k), bars = pad.all('t').filter((t) => t.it.doc === p.doc && !t.gone), good = p.rank === 0 && view.points; if (a < .02) return; g.globalAlpha = a;
    if (p.rank > 0) { g.fillStyle = 'rgba(160,185,210,.14)'; g.fillRect(x, y - 1, w, 1); }
    const has = view.points && view.points[p.doc] !== undefined, z = at.narrow ? 13 : 19 * k, end = x + w - (has ? (at.narrow ? 32 : 50 * k) : 0); if (has) { const t = view.whole ? String(Math.round(pts)) : pts.toFixed(2); words(t, x + w, y + h / 2 + z * .36, 700, z, p.hurt ? '#FFA793' : good ? PAPER : SOFT, 'right'); }
    const title = !at.narrow || !bars.length, tz = fs * 1.02; if (title && p.name) words(p.name, sx, y + (bars.length ? h * .22 : h * .36) + tz * .2, 700, tz, PAPER); if (p.tag && title) { font(700, tz); const at0 = sx + g.measureText(p.name || '').width + 9 * k; plate(p.tag, at0, y + (bars.length ? h * .22 : h * .36) - tz * .16, Math.max(10.6, fs * .86), p.tagTone === 'bad' ? PINK : 'rgba(226,238,248,.16)', p.tagTone === 'bad' ? BLOOD : PAPER, 0); }
    if (!bars.length && p.text && !at.narrow) { const s = Math.max(10.5, fs * .92); font(500, s); let line = '', n = 0; const max = end - sx; for (const t of p.text.split(' ')) { if (line && g.measureText(line + t).width > max) { words(line.trim(), sx, y + h * .36 + tz * .2 + s * 1.45 * ++n, 500, s, SOFT); line = ''; if (n === 2 || y + h * .36 + s * 1.45 * (n + 1) > y + h - 4) { line = null; break; } } line += t + ' '; } if (line) words(line.trim(), sx, y + h * .36 + tz * .2 + s * 1.45 * ++n, 500, s, SOFT); }
    if (!bars.length && at.narrow && p.name) { /* a phone shows the name only */ }
    const y0 = title ? y + h * .34 : y + 4, y1 = y + h - (title ? 9 * k : 5), lh = Math.min((y1 - y0) / Math.max(1, bars.length), 23 * k), full = end - sx - 6 * k, mid = title ? y0 + 3 * k : (y0 + y1) / 2 - lh * bars.length / 2;
    for (const t of bars) { const s = t.now, b = t.it, c = light(b.hue), ty = mid + b.j * lh + lh * .12, th = lh * .74, tube = full * s.wide, n = Math.max(0, s.n), edge = (i) => lerp(i * s.u * full, share(i, s.slow) * tube, s.sq); g.globalAlpha = a * s.a;
      if (s.sq > .02) { g.globalAlpha = a * s.a * s.sq; g.fillStyle = rgba(c, .1); g.beginPath(); g.roundRect(sx, ty, tube, th, 3 * k); g.fill(); g.strokeStyle = rgba(c, .5); g.lineWidth = 1; g.stroke(); g.fillStyle = rgba(WALL, .9); g.fillRect(sx + tube - 1.2 * k, ty - 2.5 * k, 2.4 * k, th + 5 * k); g.globalAlpha = a * s.a; }
      const many = Math.ceil(n - .001); for (let i = 0; i < many; i++) { const e0 = edge(i), e1 = edge(Math.min(n, i + 1)), bw = e1 - e0; if (bw < .15) continue; const seam = bw > 3.2 ? 1.1 * k : bw > 1.6 ? .5 : 0; g.fillStyle = rgba(blend(c, [255, 255, 255], i % 2 ? .05 : .2), .96); if (bw > 7) { g.beginPath(); g.roundRect(sx + e0, ty, bw - seam, th, 2 * k); g.fill(); } else g.fillRect(sx + e0, ty, bw - seam, th); } }
    g.globalAlpha = 1;
  }

  /* ---------- the search field, the shelf, the disk ---------- */
  function field(o) {
    const { x, y, w, h, a } = o.now, k = at.k, t = o.it.text, z = Math.min(h * .5, fs * 1.25), n = calm || o.since < 0 ? t.length : Math.min(t.length, Math.floor((pad.time - o.since) * 26)), off = pad.get('w', '')?.now.off || 0; g.globalAlpha = a * (1 - .75 * off); g.fillStyle = '#F2F4F5'; g.beginPath(); g.roundRect(x, y, w, h, h / 2); g.fill(); g.strokeStyle = 'rgba(21,32,43,.62)'; g.lineWidth = 2 * k; g.beginPath(); g.arc(x + h * .52, y + h * .47, h * .17, 0, 7); g.moveTo(x + h * .64, y + h * .6); g.lineTo(x + h * .77, y + h * .74); g.stroke();
    let tx = x + h * .98, left = n; const yy = y + h / 2 + z * .36; g.textAlign = 'left'; for (const part of t.split(/(\s+)/)) { if (left <= 0) break; const bit = part.slice(0, left), hue = o.it.hues?.[part.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')]; left -= part.length; font(hue !== undefined ? 700 : 500, z); const tw = g.measureText(bit).width; if (tx + tw > x + w - h * .4) break; if (hue !== undefined) { g.fillStyle = rgba(light(hue)); g.beginPath(); g.roundRect(tx - 3 * k, y + h * .2, tw + 6 * k, h * .6, 4 * k); g.fill(); } g.fillStyle = INK; g.fillText(bit, tx, yy); tx += tw; }
    const seen = o.it.tests; if (seen) { const r = h * (at.narrow ? .27 : .24); seen.forEach((v, i) => { const cx = x + w - h * .5 - (seen.length - 1 - i) * r * 2.5, cy = y + h / 2; if (v === 'ok') pad.check(cx, cy, r, '#2C8E4A', '#FFFFFF'); else if (v === 'bad') pad.cross(cx, cy, r, '#C8412B', '#FFFFFF'); else { g.fillStyle = v ? '#8494A3' : 'rgba(21,32,43,.12)'; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); if (v) { font(800, r * 1.5); g.fillStyle = '#fff'; g.textAlign = 'center'; if (r * 1.5 >= 10.4) g.fillText('?', cx, cy + r * .54); } } }); g.textAlign = 'left'; }
    const c = view.count; if (c && at.narrow && at.right.h > 0 && (view.cols ?? 1) < 1) { font(700, z); g.textAlign = 'right'; g.fillStyle = c.bad ? '#A3240F' : INK; g.fillText(`${c.value} ${c.short ?? c.text}`, x + w - h * .5, yy); g.textAlign = 'left'; }
    if (!calm && (n < t.length || pad.time % 1.1 < .6)) { g.fillStyle = 'rgba(21,32,43,.7)'; g.fillRect(tx + 2 * k, y + h * .24, 1.6 * k, h * .52); } g.globalAlpha = 1;
  }
  function shelves() {
    const look = pad.get('w', '').now; if (look.shelf < .02) return; const rows = new Map(); for (const o of pad.all('s')) { const s = o.now, y = Math.round(o.to.y + o.to.h); const r = rows.get(y) || { y: s.y + s.h, x0: 1e9, x1: -1e9 }; r.x0 = Math.min(r.x0, s.x); r.x1 = Math.max(r.x1, s.x + s.w); rows.set(y, r); if (o.now.a > .03 && o.it.rank !== undefined) { g.globalAlpha = o.now.a * .8; g.setLineDash([4, 4]); g.strokeStyle = 'rgba(170,196,220,.55)'; g.lineWidth = 1; g.beginPath(); g.roundRect(s.x, s.y, s.w, s.h, 3 * at.k); g.stroke(); g.setLineDash([]); const z = clamp(s.h * .2, 10.6, 20 * at.k); font(700, z); g.fillStyle = 'rgba(180,200,220,.6)'; g.textAlign = 'center'; g.fillText(o.it.doc, s.x + s.w / 2, s.y + s.h / 2 + z * .36); } }
    g.globalAlpha = look.shelf; for (const r of rows.values()) { const x = r.x0 - 14 * at.k, w = r.x1 - r.x0 + 28 * at.k, t = 6 * at.k, s = g.createLinearGradient(0, r.y, 0, r.y + t); s.addColorStop(0, '#8FA6BC'); s.addColorStop(.25, '#4C647B'); s.addColorStop(1, '#2A3D50'); g.fillStyle = s; g.beginPath(); g.roundRect(x, r.y, w, t, 2 * at.k); g.fill(); } g.globalAlpha = 1;
  }
  function disk(o) {
    const { x, y, w, h, a } = o.now, k = at.k, lean = 14 * k, face = Math.min(12 * k, h * .2), low = y + h - face - fs * 1.5, top = y + 6 * k, sub = o.it.diskSub, files = pad.all('e'); g.globalAlpha = a; const s = g.createLinearGradient(0, top, 0, low); s.addColorStop(0, '#4E6174'); s.addColorStop(1, '#66798C'); g.fillStyle = s; g.beginPath(); g.moveTo(x + lean, top); g.lineTo(x + w - lean, top); g.lineTo(x + w, low); g.lineTo(x, low); g.closePath(); g.fill(); g.fillStyle = '#37485A'; g.fillRect(x, low, w, face); g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(x, low, w, 1.2 * k);
    const tw = words('Disk', x + 2, y + h - fs * .28, 700, fs, PAPER); if (sub) words(sub, x + 10 * k + tw, y + h - fs * .28, 500, fs * .96, files.some((f) => f.it.hurt) ? '#FFA793' : SOFT);
    const z = Math.max(10.5, fs * .84); font(600, z); const room = Math.max(0, ...files.map((f) => g.measureText(f.it.name).width)) + 12 * k, fw = w - 4 * lean - room, bh = Math.min((low - top) * .33, 32 * k);
    for (const f of files) {
      const { slot, part, hurt } = f.now, by = top + (low - top) * lerp(.13, .56, slot), x0 = x + 2 * lean, total = f.it.parts.reduce((q, p) => q + p[0], 0); let bx = x0, left = fw * part; g.globalAlpha = a * f.now.a; g.fillStyle = 'rgba(14,24,35,.5)'; g.fillRect(x0 - 3 * k, by - 3 * k, fw + 6 * k, bh + 6 * k);
      for (const [bytes, hue] of f.it.parts) { const pw = Math.min(left, bytes / total * fw); if (pw <= .2) break; left -= pw; g.fillStyle = hurt > .5 ? 'rgba(255,150,130,.85)' : hue === undefined ? 'rgba(206,217,228,.66)' : rgba(light(hue), .98); g.fillRect(bx, by, Math.max(.8, pw - (pw > 2.4 ? 1 : 0)), bh); bx += pw; }
      g.strokeStyle = hurt > .5 ? 'rgba(255,122,102,.95)' : 'rgba(226,238,248,.55)'; g.setLineDash(part < .995 ? [5, 4] : []); g.lineWidth = 1.2 * k; g.strokeRect(x0 - 3 * k, by - 3 * k, fw + 6 * k, bh + 6 * k); g.setLineDash([]); if (bh > 8) words(f.it.name, x0 + fw + 9 * k, by + bh / 2 + z * .36, 600, z, PAPER);
    } g.globalAlpha = 1;
  }
  function count(o) { if (at.narrow && (view.cols ?? 1) < 1) return; const c = o.it, z = at.narrow ? 20 : 34 * at.k, n = Math.round(o.tw.v ? o.now.v : c.value), low = at.lists.y + at.lists.h, x = at.left.x + 1, y = view.disk ? at.lists.y + z : (view.cols ?? 1) >= 1 && !at.narrow ? at.field.y + z * .72 : low - fs * 1.5; g.globalAlpha = o.now.a; const col = c.bad ? '#FFA793' : PAPER, w = words(n.toLocaleString('en-US'), x, y, 700, z, col); words(at.narrow ? c.short ?? c.text : c.text, x + w + 8 * at.k, y, 600, fs, c.bad ? '#FFA793' : SOFT); g.globalAlpha = 1; }
  function mark(o) { const m = o.it, z = fs * .95; let x, y, s = m.side === 'bottom' ? 1 : -1; if (m.page !== undefined) { const p = pad.get('p', m.page)?.now; if (!p || p.a < .6) return; x = p.x + p.w / 2; y = s > 0 ? p.y + p.h : p.y; } else { const b = pad.get('b', m.word + ':' + m.at)?.now; if (!b) return; x = b.x + b.w / 2; y = s > 0 ? b.y + b.h : b.y; } g.globalAlpha = o.now.a; font(700, z); const w = g.measureText(m.text).width + z; x = clamp(x, w / 2 + 4, pad.W - w / 2 - 4); const bad = m.tone === 'bad', gold = m.tone === 'gold'; g.fillStyle = bad ? PINK : gold ? YELLOW : PAPER; g.beginPath(); g.moveTo(x - 5, y + s * 8 * at.k); g.lineTo(x + 5, y + s * 8 * at.k); g.lineTo(x, y + s * 2 * at.k); g.fill(); plate(m.text, x, y + s * (8 * at.k + z * .75), z, bad ? PINK : gold ? YELLOW : PAPER, bad ? BLOOD : INK); g.globalAlpha = 1; }

  function draw() {
    if (!view || !at || !pad.get('w', '')) return; const look = pad.get('w', '').now; if (look.shelf > 0) shelves(); const pages = pad.all('p').sort((a, b) => (a.it.rank ?? -1) - (b.it.rank ?? -1) || a.it.doc - b.it.doc); let sum = 0; const before = new Map(); for (const o of [...pages].sort((a, b) => a.it.doc - b.it.doc)) { before.set(o, sum); sum += parts(o.it.text || '').length; }
    const d = pad.get('d', ''); if (d) disk(d); g.save(); if (look.off > .02) g.globalAlpha = 1 - look.off * .8; for (const o of pad.all('g')) { const { x, y, w, h, a } = o.now; g.globalAlpha = a * .8; g.setLineDash([6, 5]); g.strokeStyle = rgba(light(o.it.hue), .6); g.lineWidth = 1.2; g.strokeRect(x, y, w, h); g.setLineDash([]); g.globalAlpha = 1; } for (const o of pad.all('l')) list(o); for (const o of pad.all('b')) brick(o); for (const o of pad.all('f')) finger(o); g.restore();
    for (const o of pages) if (o.it.rank === undefined) sheet(o, before.get(o), sum); for (const o of pad.all('r')) result(o); for (const o of pages) if (o.it.rank !== undefined) sheet(o, before.get(o), sum); const q = pad.get('q', ''); if (q) field(q); for (const o of pad.all('n')) count(o); for (const o of pad.all('m')) mark(o);
  }
  pad.stage.resize();
  return Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(pad.stage), ...Object.getOwnPropertyDescriptors({ set, get view() { return view; }, pad }) });
}
