/* The board: the stage of every lab that is not about floors. Machines and wires come from the System Design stage
   (pushkar1005.github.io, system-design/src/live/stage.js), bricks of glass and stone from floors.js.

   One picture is a plain object, a "view", or a function (room) => view when a phone needs another arrangement
   (room = { W, H, k, narrow }). Everything is measured in units of the board: size: [12, 7] is 12 wide and 7 high.
   Things are found again by their key k: what has a new place moves there, what is missing fades out.

     size [w, h]   cam [x, y]   quick: true for live traffic   crash: true or [keys] breaks what is missing now   jolt: 1 shakes
     boxes   { k, at: [x, y], kind, name, sub, off, act 0..1, hot 0..1, fill 0..1, ring 0..1, ringTone, tag: [words, tone], focus, dim, size, room, press }   at: the middle of its floor
     wires   { from, to, bend, cut, dim, flow 0..1, focus }                       a cable between two boxes
     sends   { k, from, to, t 0..1 (live) or ms, wait (story), text, tone, lost }    a light on its way, along a cable or a link
     trays   { k, at, size, look: 'panel' | 'shelf' | 'zone' | 'none', slots: [columns, rows], name, sub, side: 'top' | 'left' | 'front', tone, off, focus, dim }
     bricks  { k, on: tray, i: slot, span: [w, h] } or { k, at, size }, and { text, short, sub, mono, tone, solid, heat 0..1, hurt, tick, focus, dim, n, from: key of the brick it comes from, enter: 'drop', press }
     links   { from, to, tone, soft, cut, flow, text, bend, sides: ['right', 'left'], plain }     an arrow between any two things (a key or [x, y])
     marks   { k, to: key or [x, y], text, tone, side: 'top' | 'bottom' | 'left' | 'right' }        a small plate that points at something
     labels  { k, at, text or value + show(v), sub, size, tone, align, mono, plate }
     beams   { k, at, size }   a light that reads      axes { k, at, size: w, from, to, ticks: [[v, words]], now }
     charts  { k, at, size, name, sub, ...see charts.js }
   Glass is not safe yet, stone is. Yellow marks one thing: what it is about right now. */
import { ASK, BACK, BLOOD, EASE, FAIL, FONT, GOLD, GOOD, INK, MONO, PAPER, PINK, SET, SHADE, SOFT, YELLOW, blend, clamp, createPad, lerp, rgba } from './ink.js';
import { TALL, add, machine } from './machines.js';
import { at as along, curve } from './geom.js';
import { chart, flat } from './charts.js';

const TONE = { ask: ASK, back: BACK, fail: FAIL, good: GOOD, gold: GOLD, plain: [170, 196, 220] }, NIGHT = [8, 16, 26], WHITE = [255, 255, 255];
export const tone = (t) => (Array.isArray(t) ? t : typeof t === 'number' ? SET[((t % SET.length) + SET.length) % SET.length] : TONE[t] || ASK);
const TAGS = { plain: [PAPER, INK], bad: [PINK, BLOOD], gold: [YELLOW, INK], dark: [SHADE, '#E3E8EC'] }, tag = (t) => TAGS[t] || TAGS.plain;

/* under(api), over(api): what a lab draws itself, below or above everything else. kinds: { name: [height, draw] }, see add() in machines.js */
export function createStage(canvas, { calm = false, under = null, over = null, kinds = null } = {}) {
  for (const k in kinds || {}) add(k, ...kinds[k]);
  let view = null, raw = null, cam = null, u = [40, 40], org = [0, 0], fs = 13; const ways = new Map();
  const pad = createPad(canvas, { calm, layout: () => { if (raw) set(raw, { instant: true }); }, draw }), { g, words, plate, fit, font } = pad;
  const room = () => ({ W: pad.W, H: pad.H, k: pad.k, narrow: pad.narrow }), X = (x) => org[0] + (x - cam.now.x) * u[0], Y = (y) => org[1] + (y - cam.now.y) * u[1];
  const many = (o) => o?.now && Object.keys(o.tw).length > 0;

  /* ---------- a new picture ---------- */
  const inside = (t) => t.inset ?? (t.look === 'shelf' || t.look === 'none' ? 0 : .14);
  function slot(t, i, span = [1, 1]) { const [c, r] = t.slots || [1, 1], p = inside(t), cw = (t.size[0] - 2 * p) / c, ch = (t.size[1] - 2 * p) / r; return { x: t.at[0] + p + (i % c) * cw, y: t.at[1] + p + Math.floor(i / c) * ch, w: cw * span[0], h: ch * span[1] }; }
  function set(next, { instant = false, fx = true } = {}) {
    raw = next; const first = !view; view = typeof next === 'function' ? next(room()) : next; const show = pad.begin(instant || first) && fx, q = !!view.quick, go = ['glide', q ? 170 : 460], soon = ['out', q ? 130 : 260], pop = ['pop', q ? 180 : 320];
    [cam] = pad.item('cam', '', view, { x: view.cam?.[0] ?? 0, y: view.cam?.[1] ?? 0, w: view.size[0], h: view.size[1] }, { all: ['glide', q ? 260 : 620] });
    const trays = new Map((view.trays || []).map((t) => [t.k, t]));
    for (const t of trays.values()) pad.item('t', t.k, t, { x: t.at[0], y: t.at[1], w: t.size[0], h: t.size[1], a: 1, dim: t.dim ? 1 : 0, off: t.off ? 1 : 0, focus: t.focus ? 1 : 0 }, { all: go, a: soon }, { a: 0 });
    for (const b of view.boxes || []) { const [o, fresh] = pad.item('m', b.k, b, { x: b.at[0], y: b.at[1], a: 1, dim: b.dim ? 1 : 0, off: b.off ? 1 : 0, act: b.act ?? .25, hot: b.hot ?? 0, fill: b.fill ?? 0, ring: b.ring ?? 0, focus: b.focus ? 1 : 0, size: b.size ?? 1, tag: b.tag ? 1 : 0 }, { all: go, a: soon, ring: ['line', q ? 60 : 420], tag: pop, off: soon }, { a: 0, tag: 0 }); if (b.tag) o.said = b.tag; if (!fresh && show && b.off && !o.was) { const r = px(o); pad.burst(r.x + r.w / 2, r.y + r.h * .35, 10); } o.was = !!b.off; }
    let n = 0; for (const b of view.bricks || []) {
      const t = b.on === undefined ? null : trays.get(b.on); if (b.on !== undefined && !t) throw new Error(`brick ${b.k}: there is no tray ${b.on}`);
      const p = t ? slot(t, b.i ?? 0, b.span) : { x: b.at[0], y: b.at[1], w: b.size?.[0] ?? 1, h: b.size?.[1] ?? 1 }, c = tone(b.tone), old = pad.get('b', b.k), known = old && !old.gone, src = !known && b.from !== undefined ? pad.get('b', b.from) || pad.get('m', b.from) : null, wait = known || q ? 0 : Math.min(n++, 14) * 45;
      const far = known ? Math.hypot(old.to.x - p.x, old.to.y - p.y) : src ? 9 : 0, enter = src ? { x: src.now.x - (src.type === 'm' ? p.w / 2 : 0), y: src.now.y - (src.type === 'm' ? p.h : 0), w: src.now.w ?? p.w, h: src.now.h ?? p.h, a: 0 } : b.enter === 'drop' ? { y: p.y - 1.4, a: 0 } : { a: 0 };
      const run = b.ms ?? (q ? 170 : far > 3 ? 620 : 440), [o] = pad.item('b', b.k, b, { x: p.x, y: p.y, w: p.w, h: p.h, a: 1, dim: b.dim ? 1 : 0, solid: b.solid ? 1 : 0, hurt: b.hurt ? 1 : 0, tick: b.tick ? 1 : 0, focus: b.focus ? 1 : 0, heat: b.heat ?? 1, r: c[0], g: c[1], b: c[2] },
        { all: ['glide', run, wait], y: b.enter === 'drop' && !known && !src ? ['fall', q ? 200 : 420, wait] : ['glide', run, wait], a: ['out', q ? 110 : 200, wait], solid: ['out', 240, wait], dim: soon, hurt: soon, focus: soon, heat: ['out', q ? 140 : 320], tick: pop, r: soon, g: soon, b: soon }, enter);
      if (far > 1.6 && !(known && o.on !== undefined && o.on === b.on) && !calm && !instant && !first && view.arc !== false) { o.now.up = 0; o.tw.up = { a: 1, b: 0, t: -wait, ms: run, ease: (v) => 1 - Math.sin(Math.PI * v) }; }
      if (show && b.solid && known && !o.stone) { o.now.flash = 0; o.tw.flash = { a: 1, b: 0, t: 0, ms: 420, ease: EASE.out }; } o.stone = !!b.solid; o.on = b.on;
    }
    for (const w of view.wires || []) pad.item('w', w.from + '>' + w.to, w, { a: 1, dim: w.dim ? 1 : 0, cut: w.cut ? 1 : 0, flow: w.flow ?? 0, focus: w.focus ? 1 : 0 }, { all: soon }, { a: 0 });
    for (const l of view.links || []) pad.item('l', l.k ?? l.from + '>' + l.to, l, { a: 1, cut: l.cut ? 1 : 0, flow: l.flow ?? 0, dim: l.dim ? 1 : 0, grow: 1 }, { all: soon, grow: ['glide', q ? 170 : 420, q ? 0 : 160] }, { a: 0, grow: 0 });
    for (const s of view.sends || []) { const [o, fresh] = pad.item('s', s.k, s, { p: s.t ?? (s.lost ? .56 : 1), a: 1 }, { p: s.t === undefined ? [s.lost ? 'line' : 'ride', s.ms || 900, s.wait || 0] : ['line', 1], a: ['out', 90] }, { p: s.t ?? 0, a: s.wait ? 0 : 1 }); if (s.t !== undefined) { o.now.p = s.t; delete o.tw.p; } if (fresh) o.done = false; }
    for (const m of view.marks || []) { const p = aim(m.to, m.side); pad.item('k', m.k, m, { x: p[0], y: p[1], a: 1 }, { all: go, a: soon }, { a: 0 }); }
    for (const l of view.labels || []) pad.item('c', l.k, l, { x: l.at[0], y: l.at[1], a: l.dim ? .4 : 1, value: l.value ?? 0 }, { all: go, a: soon, value: ['out', q ? 200 : 700] }, { a: 0 });
    for (const b of view.beams || []) pad.item('r', b.k, b, { x: b.at[0], y: b.at[1], w: b.size[0], h: b.size[1], a: 1 }, { all: ['glide', b.ms || (q ? 120 : 460)], a: soon }, { a: 0 });
    for (const a of view.axes || []) pad.item('a', a.k, a, { x: a.at[0], y: a.at[1], w: a.size, a: 1, now: a.now ?? a.from }, { all: go, now: ['line', q ? 60 : 460] }, { a: 0 });
    for (const c of view.charts || []) {
      const [o] = pad.item('h', c.k, c, { x: c.at[0], y: c.at[1], w: c.size[0], h: c.size[1], a: 1, dim: c.dim ? 1 : 0, upto: c.upto ?? 1 }, { all: go, a: soon, upto: ['line', c.ms || (q ? 200 : 1100)] }, { a: 0, upto: c.upto === undefined ? 1 : 0 }), data = flat(c);
      if (!o.data || o.data.length !== data.length || !show) { o.data = data; o.old = null; o.now.p = 1; delete o.tw.p; } else if (data.some((v, i) => v !== o.data[i])) { const p = o.now.p; o.old = o.old && p < 1 ? o.data.map((v, i) => lerp(o.old[i], v, p)) : o.data; o.data = data; o.now.p = 0; o.tw.p = { a: 0, b: 1, t: 0, ms: c.ms || (q ? 180 : 620), ease: EASE.glide }; }
    }
    pad.end((o) => { if (o.type === 's') { pad.put(o, 'a', 0, ['out', 120]); return true; } if (o.type !== 'b' || !show || !(view.crash === true || view.crash?.includes?.(o.key))) return false; const r = px(o); pad.shatter(r.x, r.y, r.w, r.h, r.y + r.h + u[1] * .8); return true; });
    if (view.jolt && show) pad.jolt(view.jolt); for (const k of (show && view.burst) || []) { const r = where(k); if (r) pad.burst(r.x + r.w / 2, r.y + r.h / 2, 16); }
  }

  /* ---------- where things are, in pixels ---------- */
  function frame() {
    const c = cam.now, mx = pad.narrow ? 8 : 18 * pad.k, my = pad.narrow ? 8 : 14 * pad.k, [lo, hi] = view.stretch || [.7, 1.8]; let ux = (pad.W - 2 * mx) / c.w, uy = (pad.H - 2 * my) / c.h; if (ux > uy * hi) ux = uy * hi; else if (uy > ux / lo) uy = ux / lo;
    u = [ux, uy]; org = [(pad.W - ux * c.w) / 2, (pad.H - uy * c.h) / 2]; fs = pad.narrow ? clamp(12.5 * pad.k, 11.5, 13) : Math.max(11.2, 13.5 * pad.k);
  }
  const big = (o) => clamp(Math.min(u[0], u[1] * 1.08) * 2 / 104, .4, 2.3) * (o.now.size ?? 1), tall = (o) => TALL[o.it.kind || 'app'];
  function px(o) {
    const c = o.now; if (o.type === 'm') { const s = big(o); return { x: X(c.x) - 38 * s, y: Y(c.y) - tall(o) * s * .92, w: 76 * s, h: tall(o) * s * .92 + 14 * s }; }
    if (o.type === 'c') return { x: X(c.x), y: Y(c.y), w: 0, h: 0 }; const gap = o.type === 'b' ? clamp(Math.min(c.w * u[0], c.h * u[1]) * .07, 1, 5) : 0; return { x: X(c.x) + gap / 2, y: Y(c.y) + gap / 2 - (c.up || 0) * .5 * u[1], w: c.w * u[0] - gap, h: c.h * u[1] - gap };
  }
  const find = (k) => { for (const t of ['b', 'm', 't', 'h', 'c']) { const o = pad.get(t, k); if (o) return o; } return null; };
  function where(ref) { if (Array.isArray(ref)) return { x: X(ref[0]), y: Y(ref[1]), w: 0, h: 0 }; const o = find(ref); return o ? px(o) : null; }
  /* the middle of the side of a thing that a mark points at, in units */
  function aim(ref, side = 'top') { if (Array.isArray(ref)) return ref; const o = find(ref); if (!o) return [0, 0]; const t = o.to, w = t.w ?? 0, h = t.h ?? 0; if (o.type === 'm') return side === 'top' ? [t.x, t.y - tall(o) * .92 * 2 / 104] : [t.x, t.y + .3]; return side === 'top' ? [t.x + w / 2, t.y] : side === 'bottom' ? [t.x + w / 2, t.y + h] : side === 'left' ? [t.x, t.y + h / 2] : [t.x + w, t.y + h / 2]; }
  const cable = (w) => { const a = pad.get('m', w.from), b = pad.get('m', w.to); return a && b ? curve([a.now.x, a.now.y], [b.now.x, b.now.y], w.bend).map((p) => [X(p[0]), Y(p[1])]) : null; };
  function arrow(l) {
    const A = where(l.from), B = where(l.to); if (!A || !B) return null; const dx = B.x + B.w / 2 - A.x - A.w / 2, dy = B.y + B.h / 2 - A.y - A.h / 2, s = l.sides || (Math.abs(dx) > Math.abs(dy) * 1.15 ? (dx > 0 ? ['right', 'left'] : ['left', 'right']) : dy > 0 ? ['bottom', 'top'] : ['top', 'bottom']);
    const end = (R, side) => (side === 'right' ? [R.x + R.w, R.y + R.h / 2, 1, 0] : side === 'left' ? [R.x, R.y + R.h / 2, -1, 0] : side === 'top' ? [R.x + R.w / 2, R.y, 0, -1] : [R.x + R.w / 2, R.y + R.h, 0, 1]), a = end(A, s[0]), b = end(B, s[1]), d = Math.max(14, Math.hypot(b[0] - a[0], b[1] - a[1]) * (l.bend ?? .4)), e = 5 * pad.k;
    return [[a[0], a[1]], [a[0] + a[2] * d, a[1] + a[3] * d], [b[0] + b[2] * (d + e), b[1] + b[3] * (d + e)], [b[0] + b[2] * e, b[1] + b[3] * e]];
  }
  /* the way of a light: along the cable or the link between two things, in either direction, or straight */
  function way(from, to) {
    for (const [a, b, back] of [[from, to, false], [to, from, true]]) { const w = pad.get('w', a + '>' + b), l = w ? null : pad.get('l', a + '>' + b), c = w ? cable(w.it) : l ? arrow(l.it) : null; if (c) return (t) => along(c, back ? 1 - t : t); }
    const A = where(from), B = where(to); if (!A || !B) return null; const a = [A.x + A.w / 2, A.y + A.h / 2], b = [B.x + B.w / 2, B.y + B.h / 2]; return (t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
  }

  /* ---------- drawing ---------- */
  const bez = (c) => { g.beginPath(); g.moveTo(...c[0]); g.bezierCurveTo(...c[1], ...c[2], ...c[3]); }, seen = (o) => o.now.a * (1 - .66 * (o.now.dim || 0));
  function wire(o) {
    const c = cable(o.it); if (!c) return; const n = o.now, s = clamp(big({ now: {} }), .55, 1.6), cut = n.cut > .5; g.globalAlpha = seen(o); g.lineCap = 'round';
    bez(c); g.lineWidth = 8 * s; g.strokeStyle = 'rgba(5,10,15,.9)'; g.stroke(); g.lineWidth = 4 * s; g.strokeStyle = cut ? '#2B3138' : '#263A4D'; g.stroke(); g.lineWidth = 1.4 * s; g.strokeStyle = cut ? 'rgba(255,122,102,.55)' : n.focus > .5 ? 'rgba(255,198,40,.75)' : 'rgba(140,180,220,.42)'; if (cut) g.setLineDash([5, 6]); g.stroke(); g.setLineDash([]); g.lineCap = 'butt';
    if (n.flow > .02 && !cut) pad.current(() => bez(c), n.flow * .9, 2 * s); if (cut) { const m = along(c, .5); pad.cross(m[0], m[1], 8.5 * s); } g.globalAlpha = 1;
  }
  function link(o) {
    const l = o.it, c = arrow(l); if (!c) return; const n = o.now, T = n.cut > .5 ? FAIL : tone(l.tone ?? 'plain'), wd = clamp(2 * pad.k, 1.6, 3), end = n.grow; g.save(); g.globalAlpha = seen(o); if (end < .99) { const len = Math.hypot(c[3][0] - c[0][0], c[3][1] - c[0][1]) * 1.4 + 20; g.setLineDash([len * end, len * 2]); } else if (l.soft || n.cut > .5) g.setLineDash([5 * pad.k, 5 * pad.k]);
    bez(c); g.lineCap = l.soft ? 'butt' : 'round'; g.lineWidth = wd * 2.6; g.strokeStyle = 'rgba(6,11,17,.75)'; g.stroke(); g.lineWidth = wd; g.strokeStyle = rgba(T, .95); g.stroke(); g.setLineDash([]);
    if (n.flow > .02) pad.current(() => bez(c), n.flow, wd * .9, '236,246,255'); if (!l.plain && end > .9) { const p = along(c, 1), q = along(c, .9), d = Math.atan2(p[1] - q[1], p[0] - q[0]), r = 5.5 * clamp(pad.k, .85, 1.7); g.translate(p[0], p[1]); g.rotate(d); g.beginPath(); g.moveTo(r * .9, 0); g.lineTo(-r, -r * .85); g.lineTo(-r, r * .85); g.closePath(); g.fillStyle = rgba(T); g.strokeStyle = 'rgba(6,11,17,.75)'; g.lineWidth = 1.5; g.stroke(); g.fill(); }
    g.restore(); if (l.text && end > .6) { const m = along(c, l.textAt ?? .5); g.globalAlpha = seen(o); plate(l.text, m[0], m[1], fs * .94, SHADE, '#E3E8EC'); g.globalAlpha = 1; }
  }
  function tray(o) {
    const c = o.now, it = o.it, look = it.look || 'panel', x = X(c.x), y = Y(c.y), w = c.w * u[0], h = c.h * u[1], T = tone(it.tone ?? 'plain'), k = pad.k, off = c.off; if (x > pad.W + 60 || x + w < -60) return; g.globalAlpha = seen(o); const [n, m] = it.slots || [1, 1], p = inside(it);
    if (look === 'shelf') {
      /* a floor to stand on: the top goes back, the front carries the name */
      const y1 = y + h, dx = clamp(26 * k, 12, 46), dy = dx / 1.74, t = thick(it), lit = 1 - off; const face = () => pad.path([x - 4 * k, y1], [x + w + 4 * k, y1], [x + w + 4 * k + dx, y1 - dy], [x - 4 * k + dx, y1 - dy]); const top = g.createLinearGradient(0, y1 - dy, 0, y1); top.addColorStop(0, rgba(T, .05 + .06 * lit)); top.addColorStop(1, rgba(T, .08 + .18 * lit)); face(); g.fillStyle = top; g.fill(); g.strokeStyle = rgba(T, .16 + .16 * lit); g.lineWidth = 1; g.stroke();
      if (n > 1 && w / n > 13) { g.save(); face(); g.clip(); g.strokeStyle = rgba(T, .16 * lit + .05); g.beginPath(); for (let i = 1; i < n; i++) { g.moveTo(x + w * i / n - 1, y1); g.lineTo(x + w * i / n - 1 + dx, y1 - dy); } g.stroke(); g.restore(); }
      const f = g.createLinearGradient(0, y1, 0, y1 + t); f.addColorStop(0, rgba(blend([26, 40, 54], T, .2 * lit + .06))); f.addColorStop(1, rgba(blend([14, 23, 32], T, .06))); g.fillStyle = f; g.fillRect(x - 4 * k, y1, w + 8 * k, t); pad.path([x + w + 4 * k, y1], [x + w + 4 * k + dx, y1 - dy], [x + w + 4 * k + dx, y1 - dy + t], [x + w + 4 * k, y1 + t]); g.fillStyle = '#101B26'; g.fill(); g.fillStyle = c.focus > .5 ? YELLOW : rgba(T, .22 + .36 * lit); g.fillRect(x - 4 * k, y1 - .8, w + 8 * k, c.focus > .5 ? 3 * k : 1.6);
    } else if (look !== 'none') {
      const r = Math.min(8 * k, 12), zone = look === 'zone'; g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = zone ? rgba(T, .06) : 'rgba(7,13,20,.62)'; g.fill(); if (zone || off > .5) g.setLineDash([6 * k, 6 * k]); g.lineWidth = c.focus > .5 ? 2.4 * k : 1.3; g.strokeStyle = c.focus > .5 ? YELLOW : rgba(T, zone ? .55 : it.tone === undefined ? .3 : .6); g.stroke(); g.setLineDash([]);
      if (!zone && n * m > 1 && it.cells !== false) { const cw = (w - 2 * p * u[0]) / n, ch = (h - 2 * p * u[1]) / m, gap = clamp(Math.min(cw, ch) * .07, 1, 5); if (cw > 7 && ch > 7) { g.fillStyle = `rgba(150,184,218,${.075 * (1 - off * .5)})`; for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) g.fillRect(x + p * u[0] + i * cw + gap / 2, y + p * u[1] + j * ch + gap / 2, cw - gap, ch - gap); } }
    }
    if (it.name) title(o, x, y, w, h, look); g.globalAlpha = 1;
  }
  const thick = (it) => (it.name && (it.side ?? 'front') === 'front' ? fs * 1.75 : 7 * pad.k);
  function title(o, x, y, w, h, look) {
    const it = o.it, side = it.side ?? (look === 'shelf' ? 'front' : 'top'), c = o.now.off > .5 ? '#A9B4BF' : PAPER, s = it.sub && o.now.off <= .5 ? it.sub : it.sub || '';
    if (side === 'left') { const max = Math.max(30, x - 12 * pad.k), [t, z] = fit(it.name, it.short, max, fs * 1.08, 700); if (t) words(t, x - 10 * pad.k, y + h / 2 + (s && !pad.narrow ? -z * .12 : z * .36), 700, z, c, 'right'); if (s && !pad.narrow) { const [t2, z2] = fit(s, null, max, fs * .94, 500); if (t2) words(t2, x - 10 * pad.k, y + h / 2 + z2 * 1.12, 500, z2, SOFT, 'right'); } return; }
    const front = side === 'front', zone = look === 'zone', bx = front ? x + 4 * pad.k : zone ? x + 10 * pad.k : x + 1, by = front ? y + h + thick(it) * .5 + fs * .36 : zone ? y + fs * 1.35 : y - 7 * pad.k, max = w - (zone ? 20 : 6) * pad.k, [t, z] = fit(it.name, it.short, max, fs, 700); if (!t) return; const tw = words(t, bx, by, 700, z, c); if (s) { const [t2, z2] = fit(s, null, max - tw - 8 * pad.k, fs * .94, 500); if (t2) words(t2, bx + tw + 8 * pad.k, by, 500, z2, SOFT); }
  }
  function brick(o) {
    const c = o.now, it = o.it, al = seen(o), r = px(o), { x, y, w, h } = r; if (al < .01 || x > pad.W + 30 || x + w < -30 || w < 1 || h < 1) return; const T = [c.r, c.g, c.b], s = c.solid, heat = clamp(c.heat, 0, 1), tint = it.tone === undefined ? 0 : .42, k = pad.k; g.globalAlpha = al;
    const f0 = blend(blend(NIGHT, T, .12 + .5 * heat), blend([226, 233, 239], T, tint), s), f1 = blend(blend(NIGHT, T, .08 + .3 * heat), blend([184, 197, 209], T, tint), s); if (it.press !== undefined) pad.hit(it.press, x, y, w, h);
    if (w < 9 || h < 9) { g.fillStyle = rgba(f0); g.fillRect(x, y, w, h); if (c.focus > .5) { g.strokeStyle = YELLOW; g.lineWidth = 1.6; g.strokeRect(x - .5, y - .5, w + 1, h + 1); } g.globalAlpha = 1; return; }
    const d = clamp(Math.min(w, h) * .15, 1.5, 8 * k), dy = d / 1.74, fw = w - d, fh = h - dy, fy = y + dy, lift = (c.up || 0) * .5 * u[1]; g.fillStyle = `rgba(3,7,11,${.45 - .25 * (c.up || 0)})`; g.beginPath(); g.roundRect(x + 2 * k, y + 3 * k + lift, w, h, 3 * k); g.fill();
    pad.path([x + fw, fy], [x + w, y], [x + w, y + fh], [x + fw, y + h]); g.fillStyle = rgba(blend(blend(NIGHT, T, .1 + .22 * heat), blend([104, 120, 135], T, tint * .5), s)); g.fill(); pad.path([x, fy], [x + fw, fy], [x + w, y], [x + d, y]); g.fillStyle = rgba(blend(blend(blend(NIGHT, T, .2 + .75 * heat), WHITE, .12 * heat), blend([244, 247, 249], T, tint * .7), s)); g.fill();
    const f = g.createLinearGradient(0, fy, 0, fy + fh); f.addColorStop(0, rgba(f0)); f.addColorStop(1, rgba(f1)); g.fillStyle = f; g.fillRect(x, fy, fw, fh); if (c.hurt > .02) { g.fillStyle = rgba(FAIL, .55 * c.hurt); g.fillRect(x, fy, fw, fh); }
    g.lineWidth = 1; g.strokeStyle = rgba(blend(blend(blend(NIGHT, T, .25 + .6 * heat), WHITE, .1), [248, 250, 251], s), .9); g.strokeRect(x + .5, fy + .5, fw - 1, fh - 1);
    const label = it.text === undefined || it.text === null ? '' : String(it.text); if (label) {
      const f8 = it.mono ? MONO : FONT, two = it.sub && fh > fs * 2.5, [t, z] = fit(label, it.short, fw - 5 * Math.min(1.4, k), clamp(fh * (two ? .34 : .5), 10.5, 19 * k * (it.big || 1)), 700, f8), y2 = fy + fh * .5 + z * .72 + 1, tight = two ? Math.max(0, clamp(z * .72, 10.5, 15 * k) * .74 + z * .26 + 1.5 - (fh * .08 + z * .36 + 1)) : 0, low = Math.min(tight / 2, Math.max(0, fh * .5 - z * .72 - 4)), ty = fy + fh * (two ? .42 : .5) + z * .36 - tight + low, ink = s > .5 ? INK : '#fff';
      if (t) { font(700, z, f8); g.textAlign = 'center'; if (s < .5) { g.lineWidth = z * .17; g.lineJoin = 'round'; g.strokeStyle = 'rgba(6,11,17,.6)'; g.strokeText(t, x + fw / 2, ty); } g.fillStyle = ink; g.fillText(t, x + fw / 2, ty); if (two) { const [t2, z2] = fit(it.sub, null, fw - 5, clamp(z * .72, 10.5, 15 * k), 600, f8); if (t2) { font(600, z2, f8); if (s < .5) { g.lineWidth = z2 * .17; g.strokeText(t2, x + fw / 2, y2 + low); } g.fillText(t2, x + fw / 2, y2 + low); } } }
    }
    if (c.flash > .02) { g.fillStyle = `rgba(255,255,255,${c.flash * c.flash * .85})`; g.fillRect(x, y, w, h); } if (c.focus > .02) { g.strokeStyle = rgba(GOLD, c.focus); g.lineWidth = clamp(2.6 * k, 2, 4); g.strokeRect(x - 1, y - 1, w + 2, h + 2); }
    if (it.n !== undefined && w > 15) { const z = clamp(fs * .9, 10.5, 15 * k); words(String(it.n), x + fw / 2, y + h + z * 1.02, 600, z, SOFT, 'center'); } if (c.tick > .02) pad.check(x + fw - 1, fy, clamp(8.5 * k, 6, 13) * c.tick); g.globalAlpha = 1;
  }
  function box(o) {
    const c = o.now, it = o.it, s = big(o), x = X(c.x), y = Y(c.y), al = seen(o), kind = it.kind || 'app', off = c.off > .5; if (al < .01) return; g.globalAlpha = al; const beat = o.beat === undefined ? 0 : Math.exp(-(pad.time - o.beat) * 3.2);
    g.save(); g.translate(x, y); g.scale(s, s); g.save(); g.scale(1, .5); const p = g.createRadialGradient(0, 0, 4, 0, 0, 60); p.addColorStop(0, 'rgba(6,11,17,.85)'); p.addColorStop(1, 'rgba(6,11,17,0)'); g.fillStyle = p; g.beginPath(); g.arc(0, 0, 60, 0, 7); g.fill(); g.restore();
    const oval = (r, w, color, from = 0, to = 7) => { g.lineWidth = w; g.strokeStyle = color; g.beginPath(); g.ellipse(0, 0, r, r / 2, 0, from, to); g.stroke(); }; if (kind !== 'people' && kind !== 'person') oval(47, 3, 'rgba(120,150,180,.2)'); if (c.ring > .005 && !off) oval(47, 3.6, rgba(tone(it.ringTone ?? 'ask'), .95), Math.PI / 2, Math.PI / 2 + Math.PI * 2 * clamp(c.ring, 0, 1)); if (c.focus > .02) oval(54, 3.4, rgba(GOLD, c.focus));
    const copies = Math.min(3, it.copies || 0); for (let i = copies; i >= 0; i--) { g.globalAlpha = al * (i ? .75 : 1); machine(g, kind, -i * 17, -i * 8.5, { t: pad.calm ? 1 : pad.time + o.seed, act: off ? 0 : c.act, pulse: beat, off, hot: c.hot, fill: c.fill }); } g.restore(); g.globalAlpha = al; if (it.press !== undefined) { const r = px(o); pad.hit(it.press, r.x, r.y, r.w, r.h); if (pad.hot === it.press) { g.lineWidth = 2 * s; g.strokeStyle = PAPER; g.beginPath(); g.ellipse(x, y, 54 * s, 27 * s, 0, 0, 7); g.stroke(); } }
    if (it.name) { const max = (it.room ?? 2.7) * u[0], z0 = clamp(14.5 * s, 11.5, 19 * pad.k), [t, z] = fit(it.name, it.short, max, z0, 700), sub = it.sub && (!pad.narrow || it.keep) ? fit(it.sub, null, max, clamp(12.4 * s, 11, 16 * pad.k), 500) : [null]; if (t) { font(700, z); let w = g.measureText(t).width; if (sub[0]) { font(500, sub[1]); w = Math.max(w, g.measureText(sub[0]).width); } const ty = y + 30 * s, gold = c.focus > .5, H = z * 1.42 + (sub[0] ? sub[1] * 1.28 : 0); g.fillStyle = gold ? YELLOW : 'rgba(9,15,22,.84)'; g.beginPath(); g.roundRect(x - w / 2 - 6, ty, w + 12, H, 4); g.fill(); g.textAlign = 'center'; font(700, z); g.fillStyle = gold ? INK : off ? '#A9B4BF' : '#F1F4F6'; g.fillText(t, x, ty + z * 1.07); if (sub[0]) { font(500, sub[1]); g.fillStyle = gold ? INK : '#B4BEC8'; g.fillText(sub[0], x, ty + z * 1.36 + sub[1] * .92); } } }
    if (off && it.tag === undefined) plate(it.offText || 'Off', x, y - 20 * s, fs, PINK, BLOOD); if (c.tag > .02 && o.said) { g.globalAlpha = al * Math.min(1, c.tag); const [back, front] = tag(o.said[1]); plate(o.said[0], x, y - (tall(o) * .92 + 13) * s, fs * Math.min(1.05, c.tag), back, front); } g.globalAlpha = 1;
  }
  function send(o) {
    const s = o.it, f = way(s.from, s.to); if (!f) return; const p = o.now.p, back = s.tone === 'back', died = s.lost && p > .5, a = o.now.a * (s.t !== undefined && s.lost ? clamp(1 - (p - .5) * 5, 0, 1) : 1); if (a < .02 || (p <= 0 && s.t === undefined && o.tw.p?.t < 0)) return;
    if (!o.done && p >= (s.lost ? .55 : .985)) { o.done = true; const [x, y] = f(p); if (s.lost) pad.burst(x, y, 8); else { const b = pad.get('m', s.to); if (b) b.beat = pad.time; } }
    const kind = died ? 'fail' : s.tone === 'gold' ? 'gold' : s.tone === 'fail' ? 'fail' : back ? 'back' : 'ask', R = (back ? 13 : 15) * clamp(big({ now: {} }), .7, 1.6), gone = s.t === undefined && p >= 1 && !s.stay; if (!gone) for (let i = 0; i < 7; i++) { const t = p - i * .028; if (t < 0) break; const [x, y] = f(t); pad.light(kind, x, y, R * (1 - i * .09), (1 - i / 7) * .95 * a); }
    if (s.text && !gone) { const [x, y] = f(p); g.globalAlpha = a; const [b, t] = died ? tag('bad') : s.tone === 'gold' ? tag('gold') : back ? tag('plain') : tag('dark'); plate(s.text, x, y - 15 * clamp(big({ now: {} }), .8, 1.6), fs * .96, b, t); g.globalAlpha = 1; }
  }
  function mark(o) {
    const m = o.it, x = X(o.now.x), y = Y(o.now.y), side = m.side || 'top', [back, front] = tag(m.tone), z = fs, d = 7 * pad.k; g.globalAlpha = o.now.a; const dir = side === 'top' ? [0, -1] : side === 'bottom' ? [0, 1] : side === 'left' ? [-1, 0] : [1, 0], bob = pad.calm || !m.bob ? 0 : Math.sin(pad.time * 4) * 2.5 * pad.k, ax = x + dir[0] * (3 * pad.k + bob), ay = y + dir[1] * (3 * pad.k + bob);
    font(700, z); const w = m.text ? g.measureText(m.text).width + z * .95 : 0; g.fillStyle = back; g.beginPath(); g.moveTo(ax, ay); if (dir[1]) { g.lineTo(ax - d * .8, ay + dir[1] * d); g.lineTo(ax + d * .8, ay + dir[1] * d); } else { g.lineTo(ax + dir[0] * d, ay - d * .8); g.lineTo(ax + dir[0] * d, ay + d * .8); } g.closePath(); g.fill();
    if (m.text) { const cx = dir[0] ? ax + dir[0] * (d + w / 2 - 1) : clamp(ax, w / 2 + 3, pad.W - w / 2 - 3), cy = dir[1] ? ay + dir[1] * (d + z * .75 - 1) : ay; plate(m.text, cx, cy, z, back, front); } g.globalAlpha = 1;
  }
  function label(o) {
    const l = o.it, z = clamp(fs * (l.size ?? 1), 11, 60 * pad.k), t = l.value === undefined ? l.text : (l.show || String)(many(o) ? o.now.value : l.value), x = X(o.now.x), y = Y(o.now.y), c = l.tone === undefined ? PAPER : rgba(blend(tone(l.tone), WHITE, .2)); g.globalAlpha = o.now.a; if (l.plate) { const [b, f] = tag(l.plate); plate(t, x, y - z * .36, z, b, f, l.align === 'left' ? 0 : l.align === 'right' ? 1 : .5); } else words(t, x, y, l.weight ?? 700, z, c, l.align || 'center', l.mono ? MONO : FONT); if (l.sub) words(l.sub, x, y + fs * 1.35, 500, fs * .96, SOFT, l.align || 'center'); g.globalAlpha = 1;
  }
  function beam(o) { const c = o.now, x = X(c.x), y = Y(c.y), w = c.w * u[0], h = c.h * u[1], t = tone(o.it.tone ?? 'ask'); g.save(); g.globalCompositeOperation = 'lighter'; const f = g.createLinearGradient(x, 0, x + w, 0); f.addColorStop(0, rgba(t, .02)); f.addColorStop(.5, rgba(t, .26 * c.a)); f.addColorStop(1, rgba(t, .02)); g.fillStyle = f; g.fillRect(x, y, w, h); g.restore(); g.strokeStyle = rgba(blend(t, WHITE, .5), .9 * c.a); g.lineWidth = 1.6; g.strokeRect(x, y, w, h); }
  function axis(o) {
    const a = o.it, x = X(o.now.x), y = Y(o.now.y), w = o.now.w * u[0], at = (v) => x + (v - a.from) / (a.to - a.from) * w; g.globalAlpha = o.now.a; g.fillStyle = 'rgba(160,186,212,.5)'; g.fillRect(x, y, w, 1.3); for (const [v, t] of a.ticks || []) { const q = at(v); if (q < x - 2 || q > x + w + 2) continue; g.fillRect(q, y, 1.3, 6 * pad.k); words(t, q, y + 6 * pad.k + fs * 1.05, 500, fs * .94, SOFT, 'center'); }
    if (a.now !== undefined) { const q = clamp(at(o.now.now), x, x + w), top = a.up === undefined ? y : Y(a.up); g.fillStyle = YELLOW; g.fillRect(q - 1.2, top, 2.4, y - top + 2); if (a.nowText) plate(a.nowText, q, y + 1, fs * .92, YELLOW, INK); } g.globalAlpha = 1;
  }
  function graph(o) { const c = o.now, x = X(c.x), y = Y(c.y), w = c.w * u[0], h = c.h * u[1]; g.save(); g.globalAlpha = seen(o); if (o.it.name) { const [t, z] = fit(o.it.name, o.it.short, Math.max(w, 60), fs, 700), up = (o.it.kind === 'matrix' && o.it.colNames ? 24 : o.it.yName ? 24 : 8) * pad.k; if (t) { const tw = words(t, x, y - up, 700, z, PAPER); if (o.it.sub) { const [t2, z2] = fit(o.it.sub, null, w - tw - 8 * pad.k, fs * .94, 500); if (t2) words(t2, x + tw + 8 * pad.k, y - up, 500, z2, SOFT); } } } chart(pad, o, x, y, w, h, tone, fs * .96); g.restore(); }

  const api = { g, pad, X, Y, U: (w) => w * u[0], V: (h) => h * u[1], where, way, tone, words, plate, get fs() { return fs; }, get view() { return view; } };
  function draw() {
    if (!view || !cam) return; frame(); under?.(api); const trays = pad.all('t'); for (const o of trays) if (o.it.look === 'zone') tray(o); for (const o of pad.all('w')) wire(o); for (const o of trays) if (o.it.look !== 'zone') tray(o); for (const o of pad.all('h')) graph(o); for (const o of pad.all('a')) axis(o);
    const links = pad.all('l'); for (const o of links) if (!o.it.above) link(o); const things = [...pad.all('m'), ...pad.all('b')].sort((p, q) => (p.now.up || 0) - (q.now.up || 0) || (p.now.y + (p.type === 'b' ? p.now.h : 0)) - (q.now.y + (q.type === 'b' ? q.now.h : 0)) || p.now.x - q.now.x); for (const o of things) (o.type === 'm' ? box : brick)(o);
    for (const o of links) if (o.it.above) link(o); for (const o of pad.all('r')) beam(o); for (const o of pad.all('s')) send(o); for (const o of pad.all('c')) label(o); for (const o of pad.all('k')) mark(o); over?.(api);
  }
  pad.stage.resize();
  return Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(pad.stage), ...Object.getOwnPropertyDescriptors({ set, get view() { return view; }, where: (k) => (view && cam ? where(k) : null), pulse(k) { const o = pad.get('m', k); if (o) o.beat = pad.time; }, pad }) });
}
