/* The picture of the document database: a wall with one small tile for each document, a light that runs over what a find
   reads, a register of tabs like an old card catalogue, a pair of scales, and documents opened field by field. Drawn for
   this lab. Light, letters and movement come from ../../ink.js.

   A view is a plain object:
     shapes    for each number 1, 2, 3 … the shape of that document (0 to 4), 255: nothing there
     stone     true: in a file. false: glass, only in memory
     q         { who, text }                        what is asked
     run       a new name starts the light again     read: [numbers in the order they are read], found: [those that fit]
     registers [{ field, tabs: [{ v, n, pick, flash, bad }], more, note }]
     threads   { field, v, ids }                    from a tab (or a pan of the scales) to its tiles
     scales    { a: { label, n }, b: { label, n }, win: 'a' | 'b' }
     cards     [{ title, short, tone, bytes, size, rows: [{ name, value, kind, parts }] }]
     legend    true    hot: [numbers]    fresh: [numbers]    marks: [{ id, text, bad }]    arrive: true
     gone      the memory is empty    dead: the file can not be opened    lost: [numbers]    torn: number    flag: words    jolt */
import { BLOOD, INK, PAPER, PINK, SOFT, YELLOW, blend, clamp, createPad, rgba } from '../../ink.js';

export const TONES = [[118, 146, 176], [104, 170, 240], [110, 200, 140], [180, 148, 240], [240, 150, 90]];
const LEGEND = [['name, city, active', 'plain'], ['and age', '+ age'], ['and phone', '+ phone'], ['and hobbies', '+ hobby'], ['and pet', '+ pet']];
const NIGHT = [16, 25, 35], WHITE = [255, 255, 255], COLS = 40, ROWS = 26, RED = [236, 92, 74];
const num = (v) => v.toLocaleString('en-US');

export function createStage(canvas, { calm = false } = {}) {
  let view = null, raw = null, touch = null, box = null, wasGone = false, stillCalm = calm;
  const pad = createPad(canvas, { calm, layout: () => { if (raw) set(raw, { instant: true }); }, draw }), { g, words, font } = pad;

  /* ---------- where everything stands ---------- */
  function room(v) {
    const { W, H, k, narrow } = pad, m = narrow ? 8 : 18 * k, top = narrow ? 38 : 60 * k, foot = narrow ? 15 : 22 * k;
    const body = { x: m, y: top, w: W - 2 * m, h: H - top - (narrow ? 4 : 10 * k) };
    const cards = v.cards?.length ? v.cards : null, side = v.registers || v.scales;
    let wall = { ...body }, aside = null, desk = null;
    if (cards) {
      const bytes = cards.some((c) => c.bytes);
      if (narrow) {
        const need = bytes ? body.h : Math.min(body.h * .66, 20 + 15 * Math.max(...cards.map((c) => c.rows.length)));
        desk = { x: body.x, y: body.y + body.h - need, w: body.w, h: need }; wall = { ...body, h: Math.max(0, body.h - need - 6) };
      } else {
        const dw = bytes ? body.w * .63 : Math.min(body.w * .34, 300 * k);
        desk = { x: body.x + body.w - dw, y: body.y, w: dw, h: body.h }; wall = { ...body, w: body.w - dw - 22 * k };
      }
    } else if (side) {
      const four = (v.registers?.length || 0) > 2, aw = narrow ? body.w * (four ? .5 : .34) : Math.min(body.w * (four ? .4 : .3), (four ? 360 : 270) * k);
      aside = { x: body.x + body.w - aw, y: body.y, w: aw, h: body.h }; wall = { ...body, w: body.w - aw - (narrow ? 12 : 56 * k) };
    }
    /* the wall: 40 tiles wide, 26 high */
    const low = wall.h < 30, tw = wall.w / COLS, th = low ? 0 : Math.min((wall.h - foot) / ROWS, tw * 1.25), ww = tw * COLS, hh = th * ROWS;
    const at = { x: wall.x + (wall.w - ww) / 2, y: wall.y + Math.max(0, (wall.h - hh - foot) / 2), w: ww, h: hh };
    return { m, top, foot, body, wall: at, aside, desk, narrow, k, low };
  }
  const tile = (w, id) => { const tw = w.w / COLS, th = w.h / ROWS, i = id - 1; return { x: w.x + (i % COLS) * tw, y: w.y + Math.floor(i / COLS) * th, w: tw, h: th }; };
  const middle = (w, id) => { const t = tile(w, id); return [t.x + t.w / 2, t.y + t.h / 2]; };

  /* ---------- the right side: registers or scales ---------- */
  function boxes(a, registers) {
    const n = registers.length, two = n > 2, gap = pad.narrow ? 4 : 10 * pad.k;
    if (two) return registers.map((r, i) => ({ x: a.x + (i % 2) * (a.w / 2 + gap / 2), y: a.y + Math.floor(i / 2) * (a.h / 2 + gap / 2), w: a.w / 2 - gap / 2, h: a.h / 2 - gap / 2 }));
    const rows = registers.map((r) => r.tabs.length + 1), all = rows.reduce((s, x) => s + x, 0); let y = a.y;
    return registers.map((r, i) => { const h = (a.h - gap * (n - 1)) * rows[i] / all, b = { x: a.x, y, w: a.w, h }; y += h + gap; return b; });
  }
  function tabBox(b, count, j) {
    const head = pad.narrow ? 13 : 22 * pad.k, h = Math.min((b.h - head) / Math.max(1, count), pad.narrow ? 24 : 46 * pad.k);
    return { x: b.x, y: b.y + head + j * h, w: b.w, h: h - (pad.narrow ? 1.5 : 4 * pad.k) };
  }
  function anchor(v, at) {
    const t = v.threads; if (!t || !at.aside) return null;
    if (t.field === 'scales') { const p = pans(at.aside, v.scales, tilt(v.scales))[t.v]; return [p.x - p.w / 2, p.y + p.h - 5]; }
    const bs = boxes(at.aside, v.registers), i = v.registers.findIndex((r) => r.field === t.field); if (i < 0) return null;
    const r = v.registers[i], j = r.tabs.findIndex((x) => x.v === (t.v === true ? 'yes' : t.v === false ? 'no' : String(t.v))); if (j < 0) return null;
    const b = tabBox(bs[i], r.tabs.length, j); return [b.x, b.y + b.h / 2];
  }
  const tilt = (s) => (s ? clamp((s.b.n - s.a.n) / Math.max(1, s.a.n + s.b.n), -1, 1) * .2 : 0);
  function pans(a, s, angle) {
    const cx = a.x + a.w / 2, cy = a.y + a.h * .2, half = a.w * .27, drop = a.h * .2, w = Math.min(a.w * .46, 140 * pad.k), h = Math.min(a.h * .26, pad.narrow ? 46 : 80 * pad.k);
    const at = (side) => ({ x: cx + side * half * Math.cos(angle), y: cy + side * half * Math.sin(angle) + drop, w, h, hx: cx + side * half * Math.cos(angle), hy: cy + side * half * Math.sin(angle) });
    return { cx, cy, a: at(-1), b: at(1) };
  }

  /* ---------- a new picture ---------- */
  function set(next, { instant = false, fx = true } = {}) {
    const first = !view; raw = next; view = typeof next === 'function' ? next({ W: pad.W, H: pad.H, k: pad.k, narrow: pad.narrow }) : next; if (!pad.W) return;
    const v = view, at = room(v), show = pad.begin(instant || first) && fx, q = !!v.quick; stillCalm = !show;
    const glide = ['glide', q ? 260 : 700], soon = ['out', 260];
    pad.item('w', '', v, { ...at.wall, a: at.low ? 0 : 1, stone: v.stone ? 1 : 0 }, { all: glide, a: soon, stone: ['out', 500] }, { a: 0 });
    /* the light over the wall: a new run starts it again */
    const read = v.read || [], few = read.length <= 12, ms = v.ms ?? (few ? 380 + 160 * read.length : 1900);
    const [light, fresh] = v.run ? pad.item('s', v.run, v, { p: 1 }, { p: ['line', ms, v.wait || 0] }, { p: 0 }) : [null, false];
    if (light) {
      const pos = new Int32Array(Math.max(v.shapes.length, ...read, 0) + 1).fill(-1); read.forEach((id, i) => { pos[id] = i; });
      light.data = { pos, found: new Set(v.found || []) };
      if (fresh && show && few && !v.arrive) { const from = anchor(v, at) || [at.body.x + 90 * at.k, at.top - 14 * at.k]; read.forEach((id, i) => { pad.spark('gold', from, middle(at.wall, id), 420, (v.wait || 0) + 130 * i, 15); pad.ring(middle(at.wall, id), 18 * at.k, (v.wait || 0) + 420 + 130 * i, 1); }); }
    }
    if (v.arrive && v.run) pad.item('a', v.run, v, { p: 1 }, { p: ['line', 1200] }, { p: 0 });
    for (const id of v.fresh || []) pad.item('f', String(id), { id }, { d: 0 }, { d: ['fall', 720, 120] }, { d: 1 });
    for (const id of v.hot || []) pad.item('h', String(id), { id }, { a: 1 }, { a: ['out', 260, 80] }, { a: 0 });
    if (v.gone && !wasGone && show && !at.low) { const th = at.wall.h / ROWS; for (let r = 0; r < 25; r++) pad.shatter(at.wall.x, at.wall.y + r * th, at.wall.w, th, at.wall.y + at.wall.h + 6); }
    wasGone = !!v.gone;
    /* the right side */
    if (at.aside && v.registers) { const bs = boxes(at.aside, v.registers); v.registers.forEach((r, i) => { pad.item('r', r.field, r, { ...bs[i], a: 1 }, { all: glide, a: ['out', 320, v.build ? 0 : 60] }, { a: 0, x: bs[i].x + 60 }); r.tabs.forEach((t, j) => { const b = tabBox(bs[i], r.tabs.length, j); pad.item('t', r.field + ':' + t.v, { ...t, r }, { ...b, a: 1, n: t.n, pull: t.pick || t.flash ? 1 : 0, bad: t.bad ? 1 : 0 }, { all: glide, a: ['out', 240, v.build ? 180 + 70 * j : 40], n: ['out', q ? 200 : 600, 300], pull: ['pop', 380, v.wait || 0], bad: soon }, { a: 0, x: b.x + 40 }); }); }); }
    if (at.aside && v.scales) { const s = v.scales; pad.item('c', '', s, { x: at.aside.x, y: at.aside.y, w: at.aside.w, h: at.aside.h, a: 1, angle: tilt(s), na: s.a.n, nb: s.b.n, win: s.win ? 1 : 0 }, { all: glide, a: soon, angle: ['pop', 900, 350], na: ['out', 600], nb: ['out', 600], win: ['out', 300, 200] }, { a: 0, angle: 0, na: 0, nb: 0 }); }
    if (v.threads && at.aside) pad.item('l', v.threads.field + ':' + v.threads.v + ':' + (v.run || ''), v, { p: 1 }, { p: ['out', v.threads.ids.length > 20 ? 1500 : 550, v.wait || 0] }, { p: 0 });
    /* the opened documents */
    if (at.desk) {
      const list = v.cards, gap = at.narrow ? 6 : 14 * at.k, beside = at.narrow && !list[0].bytes && list.length > 1;
      const high = (c) => (c.rows.length + (c.bytes ? 2 : 1)) , all = list.reduce((s, c) => s + high(c), 0), each = Math.min(at.narrow ? 17 : 34 * at.k, (at.desk.h - gap * (list.length - 1) - (at.narrow ? 4 : 16 * at.k) * list.length) / (beside ? Math.max(...list.map(high)) : all));
      let y = at.desk.y + (at.narrow ? 0 : Math.max(0, (at.desk.h - all * each - gap * (list.length - 1) - 16 * at.k * list.length) / 2));
      list.forEach((c, i) => {
        const h = high(c) * each + (at.narrow ? 4 : 16 * at.k), w = beside ? (at.desk.w - gap) / 2 : at.desk.w, x = beside ? at.desk.x + i * (w + gap) : at.desk.x, cy = beside ? at.desk.y + at.desk.h - h : y;
        pad.item('d', c.title + (c.bytes ? 'b' : ''), c, { x, y: cy, w, h, row: each, a: 1, p: 1 }, { all: glide, a: ['out', 260, 100 * i], p: ['line', 900, 160 + 100 * i] }, { a: 0, x: x + 50, p: 0 }); y += h + gap;
      });
    }
    pad.item('q', '', v, { a: v.q ? 1 : 0 }, { a: soon }, { a: 0 });
    (v.marks || []).forEach((mk, i) => pad.item('m', String(mk.id), mk, { a: 1 }, { a: ['out', 240, show ? 900 + 120 * i : 0] }, { a: 0 }));
    pad.end(); if (v.jolt && show) pad.jolt(v.jolt);
  }

  /* ---------- painting ---------- */
  const rr = (x, y, w, h, r, fill, stroke, lw = 1) => { g.beginPath(); g.roundRect(x, y, w, h, r); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); } };
  const say = (t, x, y, w, s, color, align) => words(t, x, y, w, s, color, align);
  /* a text as wide as it may be: smaller, then the short one, then nothing */
  const fit = (t, short, max, s, w = 700) => pad.fit(t, short, max, s, w);

  function wall(o, light, arrive) {
    const v = o.it, at = o.now; if (at.h < 4 || at.a < .02) return; const tw = at.w / COLS, th = at.h / ROWS, gap = Math.max(1, Math.min(tw, th) * .2), stone = at.stone, t = pad.time;
    const p = light ? light.now.p : 0, read = light?.it.read || [], count = read.length, reached = p * count, data = light?.data, fallen = new Map(pad.all('f').map((f) => [f.it.id, f.now.d]));
    g.save(); g.globalAlpha = at.a;
    /* what holds the wall: a shelf of stone, or only the outline of the memory */
    rr(at.x - 5, at.y - 5, at.w + 10, at.h + 10, 7, stone > .5 ? 'rgba(92,110,130,.22)' : null, stone > .5 ? 'rgba(160,184,208,.35)' : 'rgba(150,190,230,.22)', 1);
    const lost = new Set(v.lost || []), dim = light && p >= 1 && count < v.shapes.length * .7;
    for (let id = 1; id <= COLS * ROWS; id++) {
      const s = v.shapes[id - 1] ?? 255, x = at.x + ((id - 1) % COLS) * tw, y = at.y + Math.floor((id - 1) / COLS) * th, w = tw - gap, h = th - gap, r = Math.min(2.5, w / 4);
      if (lost.has(id)) { rr(x, y, w, h, r, 'rgba(236,92,74,.9)'); continue; }
      if (s === 255) { if (id <= 1000) { g.fillStyle = 'rgba(150,175,200,.11)'; g.fillRect(x + w / 2 - 1, y + h / 2 - 1, 2, 2); } continue; }
      if (arrive && arrive.now.p < (((id - 1) % COLS) / COLS) * .7 + (Math.floor((id - 1) / COLS) / ROWS) * .3) continue;
      const i = data ? data.pos[id] : -1, passed = i >= 0 && i < reached, front = passed && p < 1 && i > reached - Math.max(1, count * .035), hit = passed && data.found.has(id);
      let tone = TONES[s], alpha = 1; if (v.dead) tone = RED;
      const drop = fallen.get(id), yy = drop ? y - drop * Math.min(90, at.h * .35) : y;
      if (hit) { rr(x - 1.5, y - 1.5, w + 3, h + 3, r, PAPER, YELLOW && '#fff', 1); g.fillStyle = INK; g.fillRect(x + w / 2 - 1.5, y + h / 2 - 1.5, 3, 3); continue; }
      if (front && count > 12) { rr(x - .5, yy - .5, w + 1, h + 1, r, YELLOW); continue; }
      if (passed) { rr(x, yy, w, h, r, rgba(blend(tone, [170, 214, 255], .72), .95)); continue; }
      if (dim) alpha = .38;
      if (stone > .5) { rr(x, yy, w, h, r * .5, rgba(blend(tone, NIGHT, .1), alpha)); g.fillStyle = rgba(blend(tone, WHITE, .55), alpha); g.fillRect(x + .5, yy, w - 1, Math.max(1, h * .2)); g.fillStyle = rgba(NIGHT, alpha * .45); g.fillRect(x, yy + h - Math.max(1, h * .2), w, Math.max(1, h * .2)); }
      else if (w < 9) rr(x + .4, yy + .4, w - .8, h - .8, 1, rgba(tone, .42 * alpha), rgba(blend(tone, WHITE, .5), .7 * alpha), .8);
      else rr(x + .7, yy + .7, w - 1.4, h - 1.4, 2.5, rgba(tone, .16 * alpha), rgba(blend(tone, WHITE, .5), alpha), 1.1);
    }
    /* glass: a slow shine goes over it */
    if (stone < .5 && !v.gone && !calm) { const sx = at.x + ((t * 90) % (at.w + 260)) - 130; g.save(); g.beginPath(); g.rect(at.x, at.y, at.w, at.h); g.clip(); const gr = g.createLinearGradient(sx, at.y, sx + 90, at.y + 40); gr.addColorStop(0, 'rgba(210,235,255,0)'); gr.addColorStop(.5, 'rgba(210,235,255,.11)'); gr.addColorStop(1, 'rgba(210,235,255,0)'); g.fillStyle = gr; g.fillRect(at.x, at.y, at.w, at.h); g.restore(); }
    if (v.torn) { const b = tile(at, v.torn); rr(b.x - 2, b.y - 2, (b.w + 3) / 2, b.h + 3, 1, '#ec5c4a'); rr(b.x - 2, b.y - 2, b.w + 3, b.h + 3, 2, null, '#ff8a78', 1.5); }
    for (const f of pad.all('h')) { const b = tile(at, f.it.id); g.globalAlpha = at.a * f.now.a; rr(b.x - 3, b.y - 3, b.w + 4, b.h + 4, 3, null, YELLOW, 2.2); }
    g.globalAlpha = at.a;
    /* under the wall: what the colours mean, or where the wall is */
    const s = pad.narrow ? 10.8 : 13 * pad.k, y = at.y + at.h + (pad.narrow ? 12 : 18 * pad.k);
    /* the colours need room: on a narrow wall the line says where the documents are kept instead */
    if (v.legend && at.w >= 300) {
      const used = [...new Set(v.shapes)].filter((x) => x < 5).sort(), texts = used.map((x) => LEGEND[x][pad.narrow || at.w < 560 ? 1 : 0]); font(600, s);
      const wide = texts.reduce((a, b) => a + g.measureText(b).width + s * 2.1, 0), z = Math.max(10.5, s * Math.min(1, at.w / wide)); let x = at.x; font(600, z);
      used.forEach((u, i) => { rr(x, y - z * .75, z * .75, z * .75, 2, rgba(TONES[u])); const got = say(texts[i], x + z * 1.05, y, 600, z, SOFT); x += got + z * 2.1; });
    } else if (!v.flag) { const [text] = fit(v.gone ? 'memory: empty' : v.dead ? 'the file can not be opened' : stone > .5 ? 'stone: kept in a file' : 'glass: only in memory', null, at.w, s, 600); if (text) say(text, at.x, y, 600, s, v.gone || v.dead ? PINK : SOFT); }
    if (v.flag) { const [text, z] = fit(v.flag, null, at.w - 8, s, 700); if (text) pad.plate(text, at.x, y - s * .3, z, v.flagBad ? PINK : PAPER, v.flagBad ? BLOOD : INK, 0); }
    if (v.gone || v.dead) { const big = pad.narrow ? 14 : 24 * pad.k; say(v.dead ? 'locked' : 'empty', at.x + at.w / 2, at.y + at.h / 2 + big * .35, 800, big, PINK, 'center'); }
    g.restore();
  }

  function threads(o, wallNow, at) {
    const v = o.it, from = anchor(view, at); if (!from || !v.threads) return; const ids = v.threads.ids, many = ids.length > 20, p = o.now.p;
    g.save(); g.lineCap = 'round'; g.lineWidth = many ? .8 : 1.8 * Math.max(.8, pad.k); g.strokeStyle = many ? `rgba(190,224,255,${Math.max(.07, Math.min(.3, 40 / ids.length))})` : 'rgba(190,224,255,.85)';
    for (let i = 0; i < ids.length; i++) {
      const q = clamp(p * 1.5 - (i / ids.length) * .5, 0, 1); if (!q) continue; const [x, y] = middle(wallNow, ids[i]), mx = (from[0] + x) / 2;
      /* a part of the curve from the tab to the tile */
      const c = [from, [mx, from[1]], [mx, y], [x, y]], mix = (a, b) => [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q], a1 = mix(c[0], c[1]), a2 = mix(c[1], c[2]), a3 = mix(c[2], c[3]), b1 = mix(a1, a2), b2 = mix(a2, a3), end = mix(b1, b2);
      g.beginPath(); g.moveTo(...from); g.bezierCurveTo(...a1, ...b1, ...end); g.stroke();
    }
    g.restore();
  }

  function register(o) {
    const r = o.it, b = o.now, s = pad.narrow ? 10.8 : 13.5 * pad.k; g.save(); g.globalAlpha = b.a;
    const [head, z] = fit(r.note || `index on ${r.field}`, r.field, b.w, s, 700); if (head) say(head, b.x + 2, b.y + (pad.narrow ? 9.5 : 14 * pad.k), 700, z, r.note ? PINK : SOFT);
    g.restore();
  }
  function tab(o) {
    const t = o.it, b = o.now, k = pad.k, pull = b.pull * (pad.narrow ? 6 : 14 * k), x = b.x - pull, s = clamp(b.h * .56, 10.6, pad.narrow ? 12 : 16 * k); g.save(); g.globalAlpha = b.a;
    const bad = b.bad > .5, on = t.pick || t.flash, back = bad ? PINK : on ? YELLOW : 'rgba(64,84,108,.95)', front = bad ? BLOOD : on ? INK : PAPER;
    rr(x, b.y, b.w, b.h, pad.narrow ? 3 : 5 * k, back); if (!on && !bad) { g.fillStyle = 'rgba(190,214,236,.35)'; g.fillRect(x + 1, b.y, b.w - 2, 1.4); }
    const count = num(Math.round(b.n)); font(700, s); const cw = g.measureText(count).width, mid = b.y + b.h / 2 + s * .36, pad2 = pad.narrow ? 4 : 9 * k;
    const [label, z] = fit(t.v, t.v.slice(0, 3), b.w - cw - pad2 * 3, s, 700);
    g.textAlign = 'left'; g.fillStyle = front; if (label) { font(700, z); g.fillText(label, x + pad2, mid); }
    font(800, s); g.textAlign = 'right'; g.fillText(count, x + b.w - pad2, mid); g.restore();
  }

  function scales(o) {
    const s = o.it, b = o.now, k = pad.k, P = pans(b, s, b.angle); g.save(); g.globalAlpha = b.a;
    g.strokeStyle = 'rgba(190,214,236,.9)'; g.lineWidth = 3 * Math.max(.8, k); g.lineCap = 'round';
    g.beginPath(); g.moveTo(P.cx, P.cy); g.lineTo(P.cx, b.y + b.h * .84); g.moveTo(P.cx - b.w * .14, b.y + b.h * .84); g.lineTo(P.cx + b.w * .14, b.y + b.h * .84); g.moveTo(P.a.hx, P.a.hy); g.lineTo(P.b.hx, P.b.hy); g.stroke();
    g.fillStyle = PAPER; g.beginPath(); g.arc(P.cx, P.cy, 4.5 * Math.max(.8, k), 0, 7); g.fill();
    for (const side of ['a', 'b']) {
      const p = P[side], won = s.win === side && b.win > .5, n = Math.round(side === 'a' ? b.na : b.nb), big = Math.min(p.h * .46, pad.narrow ? 17 : 32 * k), small = pad.narrow ? 10.6 : 13 * k;
      g.lineWidth = 1.2; g.strokeStyle = 'rgba(190,214,236,.7)'; g.beginPath(); g.moveTo(p.hx, p.hy); g.lineTo(p.x - p.w * .38, p.y); g.moveTo(p.hx, p.hy); g.lineTo(p.x + p.w * .38, p.y); g.stroke();
      rr(p.x - p.w / 2, p.y, p.w, p.h, 6, won ? YELLOW : 'rgba(64,84,108,.95)');
      g.textAlign = 'center'; g.fillStyle = won ? INK : PAPER; font(800, big); g.fillText(num(n), p.x, p.y + p.h * .54);
      const [label, z] = fit(s[side].label, s[side].label.split(' = ')[1], p.w - 6, small, 700); if (label) { font(700, z); g.fillText(label, p.x, p.y + p.h - (pad.narrow ? 4 : 9 * k)); }
    }
    if (s.win && b.win > .5) say('shorter', P[s.win].x, P[s.win].y + P[s.win].h + (pad.narrow ? 13 : 20 * k), 700, pad.narrow ? 11 : 14 * k, YELLOW, 'center');
    g.restore();
  }

  function card(o) {
    const c = o.it, b = o.now, k = pad.k, row = b.row, s = clamp(row * .58, 10.6, pad.narrow ? 11.5 : 16 * k), pd = pad.narrow ? 5 : 12 * k; if (b.a < .02) return; g.save(); g.globalAlpha = b.a;
    rr(b.x, b.y, b.w, b.h, 8, 'rgba(20,31,44,.97)', 'rgba(160,190,220,.4)', 1); g.fillStyle = rgba(TONES[c.tone]); g.fillRect(b.x, b.y + 8, 3.5, b.h - 16);
    let y = b.y + (pad.narrow ? 1 : 7 * k) + row * .72;
    rr(b.x + pd, y - s * .82, s * .82, s * .82, 2, rgba(TONES[c.tone]));
    const [title, tz] = fit(c.title, c.short, b.w - pd * 2 - s * 1.4 - (c.bytes ? s * 5 : 0), s, 800); if (title) say(title, b.x + pd + s * 1.3, y, 800, tz, PAPER);
    if (c.bytes) say(`${c.size} bytes`, b.x + b.w - pd, y, 700, s, SOFT, 'right');
    if (!c.bytes) {
      font(600, s); const key = Math.max(...c.rows.map((r) => g.measureText(r.name).width)) + s;
      c.rows.forEach((r, i) => {
        if (b.p * c.rows.length < i + .2) return; y += row; say(r.name, b.x + pd, y, 600, s, SOFT);
        const [val, z] = fit(r.value, null, b.w - pd * 2 - key, s, 700); if (val) say(val, b.x + pd + key, y, 700, z, PAPER);
      });
    } else {
      /* one field, one row of cells: the length of the name, the name, the kind, for a text its length, the value */
      const w = b.w - pd * 2, share = [.11, .25, .2, .11, .33], head = ['length', 'name', 'kind', 'length', 'value']; let x = b.x + pd; y += row;
      head.forEach((t, j) => { const [text, z] = fit(t, t === 'length' ? 'len' : null, w * share[j] - 3, Math.max(10.6, s * .85), 600); if (text) say(text, x + 3, y - row * .12, 600, z, SOFT); x += w * share[j]; });
      c.rows.forEach((r, i) => {
        if (b.p * c.rows.length < i + .2) return; y += row; x = b.x + pd;
        const text = r.kind === 'text', cells = [String(r.name.length), r.name, r.kind, text ? String(r.value.length - 2) : '', text ? r.value.slice(1, -1) : r.value];
        cells.forEach((t, j) => {
          const cw = w * share[j]; if (t !== '') {
            const len = j === 0 || j === 3, back = j === 2 ? 'rgba(124,188,255,.92)' : j === 4 ? PAPER : len ? 'rgba(52,70,92,1)' : 'rgba(88,112,142,1)';
            rr(x, y - row * .74, cw - 2, row - 2, 3, back); const [val, z] = fit(t, t.slice(0, 5), cw - 7, s, 700);
            if (val) { font(700, z); g.textAlign = 'center'; g.fillStyle = j === 2 || j === 4 ? INK : PAPER; g.fillText(val, x + (cw - 2) / 2, y - row * .74 + (row - 2) / 2 + z * .36); }
          } x += cw;
        });
      });
    }
    g.restore();
  }

  /* what Nia asks, and the two numbers that matter */
  function question(o, light, at) {
    const v = o.it, k = pad.k, s = pad.narrow ? 12 : 17 * k, h = pad.narrow ? 25 : 36 * k, y = pad.narrow ? 6 : 12 * k, x = at.m;
    const numbers = light && light.it.run && !light.it.arrive, nw = numbers ? (pad.narrow ? 138 : 290 * k) : 0;
    if (v.q && o.now.a > .02) {
      g.save(); g.globalAlpha = o.now.a; const who = pad.narrow ? '' : `${v.q.who} asks`; font(700, s * .82); const ww = who ? g.measureText(who).width + 12 * k : 0;
      if (who) say(who, x, y + h / 2 + s * .3, 700, s * .82, SOFT);
      const room2 = at.body.w - ww - nw - 12, [text, z] = fit(v.q.text, v.q.text.replace(/ and /, ', ').replace(/active = /, 'active '), room2 - h - 6, s, 700);
      if (text) { font(700, z); const w = g.measureText(text).width + h + s * .6; rr(x + ww, y, w, h, h / 2, PAPER); g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.arc(x + ww + h * .45, y + h * .45, h * .17, 0, 7); g.moveTo(x + ww + h * .57, y + h * .57); g.lineTo(x + ww + h * .72, y + h * .72); g.stroke(); g.textAlign = 'left'; g.fillStyle = INK; g.fillText(text, x + ww + h * .9, y + h / 2 + z * .36); }
      g.restore();
    }
    if (numbers) {
      const read = light.it.read || [], p = light.now.p, done = Math.round(p * read.length), found = light.data.found; let hits = 0; for (let i = 0; i < done; i++) if (found.has(read[i])) hits++;
      const big = pad.narrow ? 19 : 34 * k, small = pad.narrow ? 10.8 : 14 * k, right = pad.W - at.m, base = y + h / 2 + big * .34, bad = read.length >= 100 && read.length > 20 * Math.max(1, found.size), none = light.it.bad;
      font(800, big); const fw = g.measureText(num(Math.max(found.size, 0))).width;
      say(num(hits), right, base, 800, big, none ? PINK : PAPER, 'right');
      font(600, small); const fl = g.measureText('found').width; say('found', right - fw - 6, base, 600, small, SOFT, 'right');
      const rx = right - fw - fl - (pad.narrow ? 16 : 34 * k); font(800, big); const rw = g.measureText(num(read.length)).width;
      say(num(done), rx, base, 800, big, bad || none ? '#FF8F7E' : PAPER, 'right'); say('read', rx - rw - 6, base, 600, small, SOFT, 'right');
    }
  }

  function draw() {
    if (!view) return; const at = room(view), w = pad.get('w', ''), lights = pad.all('s').filter((o) => !o.gone), light = view.run ? lights.find((o) => o.key === view.run) : null, arrive = view.arrive ? pad.get('a', view.run) : null;
    box = w?.now; if (w) wall(w, light, arrive);
    for (const o of pad.all('l')) if (!o.gone && w && !at.low) threads(o, w.now, at);
    for (const o of pad.all('r')) register(o); for (const o of pad.all('t')) tab(o); for (const o of pad.all('c')) scales(o);
    for (const o of pad.all('d')) card(o);
    if (w && !at.low) for (const o of pad.all('m')) { const b = tile(w.now, o.it.id), s = pad.narrow ? 11 : 14 * pad.k, up = b.y - w.now.y > s * 2.4; g.save(); g.globalAlpha = o.now.a; font(700, s); const half = g.measureText(o.it.text).width / 2 + s * .6, x = clamp(b.x + b.w / 2, w.now.x + half, w.now.x + w.now.w - half); pad.plate(o.it.text, x, up ? b.y - s * .95 : b.y + b.h + s * .95, s, o.it.bad ? PINK : PAPER, o.it.bad ? BLOOD : INK); g.restore(); }
    const q = pad.get('q', ''); if (q) question(q, light, at);
  }

  /* a tile can be pressed: it opens its document */
  const where = (e) => { if (!touch || !box || !view) return null; const r = canvas.getBoundingClientRect(), x = e.clientX - r.left - box.x, y = e.clientY - r.top - box.y; if (x < 0 || y < 0 || x >= box.w || y >= box.h) return null; const id = Math.floor(y / (box.h / ROWS)) * COLS + Math.floor(x / (box.w / COLS)) + 1; return view.shapes[id - 1] !== undefined && view.shapes[id - 1] !== 255 && touch.can(id) ? id : null; };
  const move = (e) => { canvas.style.cursor = where(e) === null ? '' : 'pointer'; }, click = (e) => { const id = where(e); if (id !== null) touch.press(id); };
  canvas.addEventListener('pointermove', move); canvas.addEventListener('click', click);

  pad.stage.resize();
  const mine = { onpress(t) { touch = t; }, destroy() { canvas.removeEventListener('pointermove', move); canvas.removeEventListener('click', click); pad.stage.destroy(); } };
  return Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(pad.stage), ...Object.getOwnPropertyDescriptors(mine), ...Object.getOwnPropertyDescriptors({ set, get view() { return view; }, pad }) });
}
