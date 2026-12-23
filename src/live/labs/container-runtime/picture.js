/* The picture of this lab: Ada's computer as a room seen a little from above, and two terminals below it.
   scene(world, x) turns the small Linux (linux.js) into one picture. The stage draws all of it itself: the processes as
   little figures, the plate with the host's name, the memory tank, the cabinet with Ada's files, the three glass walls that
   rise out of the floor, the stone layers of the image with a sheet of glass over them, and the terminals.
   Only createPad (ink.js) is shared: it moves the numbers from one picture to the next. */
import { BLOOD, FAIL, FONT, GOLD, INK, MONO, PAPER, PINK, SHADE, SOFT, YELLOW, blend, clamp, createPad, lerp, rgba } from '../../ink.js';
import { NAME, n, term } from './linux.js';

/* x: term (which command), asked (not answered yet), sight, focus, old: 'link' | 'cut', second, door, live */
export function scene(w, x = {}) {
  const v = w.version;
  return {
    v, host: w.hostName, pen: v ? w.inName : null, crowd: v < 2 ? w.copies : 0, own: v >= 2 && !w.dead ? w.copies : 0, count: w.copies ? w.copies + 1 : 0,
    mb: w.hostMB, ownMB: w.ownMB, limit: w.memory, dead: w.dead, files: { letter: w.files.has('letter'), etc: w.files.has('etc'), bin: w.files.has('bin') }, marks: w.marks.size > 0, gone: w.imageLeft() === 0,
    sight: x.sight ? (w.ps().some(([, p]) => p === 'db') ? 'all' : 'wall') : null, term: x.term ? term(w, x.term, x.asked) : { in: [], out: term(w, 'ps').out, badIn: false, badOut: false },
    focus: x.focus ?? null, old: x.old ?? null, second: !!x.second, door: !!x.door, quick: !!x.live,
  };
}

/* ---------- where things stand, on a laptop and on a phone ---------- */
const WIDE = {
  size: [14, 7.6], floor: [1.66, 4.92], host: [7, .3, .76], tank: [.55, .5, .8, 2.15], tankText: [.95, 2.95, 3.25], cab: [11.35, .34, 2.4, 2.7], cabText: [12.55, 3.36], count: [7, 1.3], copy: .1,
  db: [2.35, 3.1], web: [2.55, 4.4], ada: [11.75, 4.4], other: .8, me: [5.55, 3.62], tall: 1.12, wall: [[4.3, 9.9, 2.66, 4.02], [3.86, 10.34, 2.44, 4.38], [3.42, 10.78, 2.22, 4.74]], rise: .6,
  pen: [8.3, 1.9], own: [4.5, 2.46, .32, .88], stone: [6.5, 9.6, 2.42, 3.5], in: 2.22, out: 1.82, door: [7, 4.7], term: [[.12, 5.04, 6.82, 2.46], [7.06, 5.04, 6.82, 2.46]],
  names: { sh: 'sh', motd: 'motd', passwd: 'passwd' }, walls: ['what it sees', 'how much it uses', 'which files'], titles: [['the program', 'Ada types'], ['inside the container', 'on the host']],
};
const PHONE = {
  size: [8, 6.2], floor: [1.28, 4.14], host: [4, .2, .55], tank: [.36, .22, .54, 1.12], tankText: [.64, 1.62, 1.95], cab: [6.45, .16, 1.45, 1.56], cabText: [7.15, 2.02], count: [4, 1.06], copy: .1,
  db: [.66, 2.78], web: [.66, 3.72], ada: [7.34, 3.72], other: .66, me: [2.7, 3.12], tall: .84, wall: [[1.9, 6.1, 2.42, 3.46], [1.66, 6.34, 2.22, 3.76], [1.42, 6.58, 2.04, 4.08]], rise: .34,
  pen: [5.15, 1.66], own: [2.0, 2.3, .2, .5], stone: [3.55, 5.98, 2.3, 3.04], in: 2.0, out: 1.55, door: [4, 4.05], term: [[.08, 4.3, 3.9, 1.84], [4.02, 4.3, 3.9, 1.84]],
  names: { sh: 'sh', motd: 'motd', passwd: 'users' }, walls: ['sees', 'uses', 'files'], titles: [['program', 'Ada types'], ['inside', 'on the host']],
};
const BLUE = [124, 188, 255], GREY = [148, 170, 192], GLASS = [160, 214, 255], frac = (v) => v - Math.floor(v);

export function createStage(canvas, { calm = false } = {}) {
  let view = null, L = WIDE, ux = 60, uy = 60, fs = 13, shown = { term: null }, had = {}, seen = 'all';
  /* something that was there a moment ago is not there any more: true once */
  const lost = (k, there) => { const was = had[k]; had[k] = there; return was === true && !there; };
  const pad = createPad(canvas, { calm, layout: () => {}, draw }), { g, font, path } = pad;
  /* nothing that is written gets smaller than 10.5 pixels */
  const words = (t, x, y, w, s, ...more) => pad.words(t, x, y, w, Math.max(10.5, s), ...more), plate = (t, x, y, s, ...more) => pad.plate(t, x, y, Math.max(10.5, s), ...more);
  const X = (x) => x * ux, Y = (y) => y * uy, at = (p) => [X(p[0]), Y(p[1])];
  const val = (k, f = 'a') => pad.get('x', k)?.now[f] ?? 0;
  const text = (t) => [...t.in, '|', ...t.out].join('\n'), size = (t) => t.in.join('').length + t.out.join('').length;

  /* ---------- a new picture ---------- */
  function set(next, { instant = false } = {}) {
    const first = !view, was = view; view = next; L = pad.narrow ? PHONE : WIDE;
    if (instant) had = {}; const show = pad.begin(instant || first), q = !!next.quick, changed = !was || text(was.term) !== text(next.term), wait = show && !q && changed && next.term.in.length ? 420 : 0;
    const item = (k, fields, ms = 500, later = wait) => pad.item('x', k, {}, fields, { all: ['glide', q ? Math.min(ms, 380) : ms, later] })[0];
    for (let i = 0; i < 3; i++) item(`w${i}`, { a: next.v > i ? 1 : 0 }, 800, 0);
    item('dim', { n: next.v >= 1 && next.sight !== 'all' ? 1 : 0, t: next.v >= 2 ? 1 : 0, f: next.v >= 3 ? 1 : 0 }, 700, 0);
    item('me', { enter: next.door ? 0 : 1, dead: next.dead ? 1 : 0 }, 650);
    item('crowd', { out: next.crowd, own: next.own }, 1400);
    item('mem', { host: next.mb / 1000, own: next.ownMB / next.limit }, 1100);
    item('files', { letter: +next.files.letter, etc: +next.files.etc, bin: +next.files.bin }, 420);
    item('image', { a: next.v >= 3 && !next.door ? 1 : 0, marks: next.marks ? 1 : 0, second: next.second ? 1 : 0, gone: next.gone ? 1 : 0 }, 650, next.marks ? wait : 0);
    item('old', { a: next.old ? 1 : 0, cut: next.old === 'cut' ? 1 : 0 }, 600, 0);
    item('sight', { a: next.sight ? 1 : 0 }, 600); seen = next.sight ?? seen; // lines that fade keep their ends
    item('name', { hacked: next.host !== NAME ? 1 : 0, pen: next.pen === 'hacked' ? 1 : 0 }, 300);
    /* the terminals type only what is new */
    const [t] = pad.item('x', 'term', {}, {});
    if (changed) { const a = shown.term, b = next.term; let same = 0; if (a) for (const side of ['in', 'out']) for (let i = 0; i < b[side].length && a[side][i] === b[side][i]; i++) same += b[side][i].length; t.now.c = same; delete t.to.c; pad.put(t, 'c', size(b), ['line', q ? 240 : Math.max(200, wait)]); if (!show || q) t.now.c = size(b); }
    else t.now.c ??= size(next.term);
    shown = { term: next.term };
    pad.end();
    if (show && !q && changed && next.term.in.length && ux) { const to = target(next); if (to) pad.spark('ask', () => head(), () => to(), 420, 0, 14); }
  }
  const head = () => [X(L.me[0]), Y(L.me[1] - L.tall * .8)];
  function target(s) {
    if (s.focus === 'name') return () => (s.v ? at(L.pen) : [X(L.host[0]), Y(L.host[2])]);
    if (s.focus === 'tank') return () => (s.v >= 2 ? [X(L.own[0] + L.own[2] / 2), Y(L.own[1] + L.own[3] / 2)] : [X(L.tank[0] + L.tank[2]), Y(L.tank[1] + L.tank[3] * .6)]);
    if (s.focus === 'files') return () => (s.v >= 3 ? [X((L.stone[0] + L.stone[1]) / 2), Y(L.stone[2] + .2)] : [X(L.cab[0]), Y(L.cab[1] + L.cab[3] / 2)]);
    return null;
  }

  /* ---------- small tools ---------- */
  const box = (x, y, w, h, r, fill, stroke, lw = 1) => { g.beginPath(); g.roundRect(x, y, w, h, r); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.lineWidth = lw; g.strokeStyle = stroke; g.stroke(); } };
  const gold = (x, y, w, h, r = 6) => box(x - 4, y - 4, w + 8, h + 8, r, null, YELLOW, clamp(2.6 * pad.k, 2, 3.6));
  /* a process: a little figure. x, y are its feet, h its height */
  function figure(x, y, h, color, { a = 1, dead = 0, eyes = 1 } = {}) {
    if (a < .02) return; const s = h / 48; g.save(); g.globalAlpha = a; g.translate(x, y); g.fillStyle = 'rgba(3,7,11,.4)'; g.beginPath(); g.ellipse(0, 0, 17 * s, 5 * s, 0, 0, 7); g.fill();
    if (dead) { g.translate(8 * s * dead, -11 * s * dead); g.rotate(Math.PI / 2 * dead); } g.scale(s, s); const c = blend(color, [96, 108, 120], dead);
    box(-9, -9, 6, 10, 2, rgba(blend(c, [10, 20, 30], .45))); box(3, -9, 6, 10, 2, rgba(blend(c, [10, 20, 30], .45))); box(-14, -29, 28, 23, 8, rgba(blend(c, [16, 30, 46], .18)), 'rgba(6,11,17,.65)', 1.4); box(-12, -48, 24, 18, 7, rgba(blend(c, [255, 255, 255], .2)), 'rgba(6,11,17,.65)', 1.4);
    if (eyes) { g.strokeStyle = INK; g.fillStyle = INK; g.lineWidth = 2; for (const ex of [-5, 5]) { g.beginPath(); if (dead > .5) { g.moveTo(ex - 2.4, -42); g.lineTo(ex + 2.4, -37); g.moveTo(ex + 2.4, -42); g.lineTo(ex - 2.4, -37); g.stroke(); } else { g.arc(ex, -39.5, 2.3, 0, 7); g.fill(); } } }
    g.restore();
  }
  const label = (t, x, y, a = 1, back = 'rgba(9,15,22,.86)', front = '#DDE6EE', z = fs) => { if (a < .02) return; g.globalAlpha = a; plate(t, x, y, z, back, front); g.globalAlpha = 1; };

  /* ---------- the room ---------- */
  function room() {
    const [top, bottom] = L.floor, W = pad.W;
    let f = g.createLinearGradient(0, 0, 0, Y(top)); f.addColorStop(0, '#111C28'); f.addColorStop(1, '#1B2B3B'); g.fillStyle = f; g.fillRect(0, 0, W, Y(top));
    f = g.createLinearGradient(0, Y(top), 0, Y(bottom)); f.addColorStop(0, '#182736'); f.addColorStop(1, '#24384B'); path([X(.45), Y(top)], [W - X(.45), Y(top)], [W, Y(bottom)], [0, Y(bottom)]); g.fillStyle = f; g.fill();
    g.strokeStyle = 'rgba(150,184,218,.13)'; g.lineWidth = 1; g.beginPath(); const mid = L.size[0] / 2;
    for (let i = -6; i <= 6; i++) { g.moveTo(X(mid + i * mid / 6.4), Y(top)); g.lineTo(X(mid + i * mid / 5.9), Y(bottom)); }
    for (const q of [.18, .42, .7]) { const y = lerp(top, bottom, q); g.moveTo(X(.45) * (1 - q), Y(y)); g.lineTo(W - X(.45) * (1 - q), Y(y)); }
    g.stroke(); g.fillStyle = 'rgba(150,184,218,.34)'; g.fillRect(X(.45), Y(top), W - X(.9), 1.4); g.fillRect(0, Y(bottom), W, 1.4);
  }
  /* the name of the computer, on the back wall */
  function hostName() {
    const [x, y0, y1] = L.host, hacked = val('name', 'hacked') > .5; if (lost('host', !hacked)) { pad.burst(X(x), Y(y1), 22); pad.jolt(1); } if (!(pad.narrow && view.focus === 'name')) words('host name', X(x), Y(y0), 500, fs * .9, SOFT, 'center');
    font(700, fs * 1.15); const w = Math.max(g.measureText(view.host).width, g.measureText(NAME).width) + fs * 2, h = fs * 1.9;
    box(X(x) - w / 2, Y(y1) - h / 2, w, h, 5, hacked ? PINK : '#D5DEE6', 'rgba(6,11,17,.7)', 1.5);
    for (const d of [-1, 1]) { g.fillStyle = '#5A6E82'; g.beginPath(); g.arc(X(x) + d * (w / 2 - fs * .5), Y(y1), fs * .17, 0, 7); g.fill(); }
    g.textAlign = 'center'; g.fillStyle = hacked ? BLOOD : INK; font(700, fs * 1.15); g.fillText(view.host, X(x), Y(y1) + fs * .42);
    if (view.focus === 'name' && view.v === 0) gold(X(x) - w / 2, Y(y1) - h / 2, w, h);
    pad.hit('rename', X(x) - w / 2, Y(y1) - h / 2, w, h);
  }
  /* the memory of the computer */
  function tank() {
    const [tx, ty, tw, th] = L.tank, x = X(tx), y = Y(ty), w = X(tw), h = Y(th), level = clamp(val('mem', 'host'), 0, 1), dim = val('dim', 't');
    g.globalAlpha = 1 - .62 * dim; box(x, y, w, h, w * .22, 'rgba(8,16,26,.85)', 'rgba(150,200,240,.55)', 1.6);
    if (level > .005) { g.save(); g.beginPath(); g.roundRect(x + 2, y + 2, w - 4, h - 4, w * .18); g.clip(); const top = y + h - (h - 4) * level - 2; g.fillStyle = rgba(FAIL, .82); g.fillRect(x, top, w, y + h - top); g.fillStyle = 'rgba(255,220,210,.9)'; g.fillRect(x, top + (pad.calm ? 0 : Math.sin(pad.time * 3) * 1.5), w, 2); g.restore(); }
    for (let i = 1; i < 5; i++) { g.fillStyle = 'rgba(190,215,240,.3)'; g.fillRect(x + 2, y + h * i / 5, w * .28, 1.2); }
    const [cx, a, b] = L.tankText; g.globalAlpha = 1; words('memory', X(cx), Y(a), 600, fs * .95, dim > .5 ? '#8D9AA7' : PAPER, 'center');
    if (level > .02) words(`${n(Math.round(level * 1000))} MB`, X(cx), Y(b), 700, fs * .95, '#FFC2B6', 'center');
    if (view.focus === 'tank' && view.v < 2) gold(x, y, w, h, w * .22);
    pad.hit('eat', x, y, w, h);
  }
  /* Ada's files: a cabinet with three drawers */
  function cabinet() {
    const [cx, cy, cw, ch] = L.cab, x = X(cx), y = Y(cy), w = X(cw), h = Y(ch), whole = view.files.letter && view.files.etc && view.files.bin, dim = view.focus === 'cabinet' || !whole ? 0 : val('dim', 'f'), d = Math.min(X(.22), 14);
    g.globalAlpha = 1 - .6 * dim; path([x + w, y], [x + w + d, y - d * .6], [x + w + d, y + h - d * .6], [x + w, y + h]); g.fillStyle = '#14222F'; g.fill(); path([x, y], [x + d, y - d * .6], [x + w + d, y - d * .6], [x + w, y]); g.fillStyle = '#4A637B'; g.fill(); box(x, y, w, h, 3, '#263A4E', 'rgba(6,11,17,.6)', 1.4);
    ['letter', 'etc', 'bin'].forEach((name, i) => {
      const rh = (h - 4) / 3, ry = y + 2 + i * rh, here = val('files', name), m = Math.max(2, rh * .09);
      box(x + 4, ry + m, w - 8, rh - 2 * m, 3, '#111E2B', 'rgba(150,184,218,.3)');
      if (lost(name, here > .5)) { pad.shatter(x + 6, ry + m + 2, w - 12, rh - 2 * m - 4, ry + rh + 20); pad.jolt(.7); }
      if (here > .02) {
        g.globalAlpha = here * (1 - .6 * dim); const letter = name === 'letter'; box(x + 6, ry + m + 2, w - 12, rh - 2 * m - 4, 3, letter ? '#EEF1F3' : '#B9C7D4', null);
        if (letter) { const ew = Math.min(rh * .7, w * .2, pad.narrow ? 11 : 99), eh = ew * .62, ex = x + (pad.narrow ? 9 : 12), ey = ry + rh / 2 - eh / 2; box(ex, ey, ew, eh, 1.5, '#fff', '#5A6E82', 1.2); path([ex, ey], [ex + ew / 2, ey + eh * .6], [ex + ew, ey]); g.strokeStyle = '#5A6E82'; g.stroke(); }
        font(700, fs); g.textAlign = 'center'; g.fillStyle = INK; g.fillText(name, x + w * .58, ry + rh / 2 + fs * .36);
      } else { words('gone', x + w / 2, ry + rh / 2 + fs * .36, 700, fs, '#FFB4A6', 'center'); }
      g.globalAlpha = 1 - .6 * dim;
    });
    g.globalAlpha = 1; words('Ada’s files', X(L.cabText[0]), Y(L.cabText[1]), 600, fs * .95, dim > .5 ? '#8D9AA7' : PAPER, 'center');
    if ((view.focus === 'files' && view.v < 3) || view.focus === 'cabinet') gold(x, y - d * .6, w + d, h + d * .6);
    pad.hit('wipe', x, y, w, h);
  }
  /* the host's disk, still hanging in the container as /old: a line to the cabinet */
  function oldLink() {
    const a = val('old'); if (a < .02) return; const cut = val('old', 'cut'), p = [X(L.stone[1] - .1), Y(L.stone[3] - .25)], q = [X(L.cab[0]), Y(L.cab[1] + L.cab[3] * .78)], mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    g.save(); g.globalAlpha = a; g.setLineDash([7 * pad.k, 5 * pad.k]); g.lineWidth = 2.4 * pad.k; g.strokeStyle = cut > .5 ? rgba(FAIL, .8) : rgba(PINK_RGB, .95);
    for (const [from, to] of [[p, mid], [q, mid]]) { g.beginPath(); g.moveTo(...from); g.lineTo(lerp(from[0], to[0], 1 - .45 * cut), lerp(from[1], to[1], 1 - .45 * cut)); g.stroke(); }
    g.setLineDash([]); if (cut > .5) pad.cross(mid[0], mid[1], 7 * Math.max(1, pad.k)); g.restore();
  }
  /* a wall of glass around the process. part: 'back' stands behind everything, 'front' before it */
  function wall(i, part) {
    const r = val(`w${i}`); if (part === 'front' && lost(`down${i}`, r < .03)) pad.dust(X(L.wall[i][0]), Y(L.wall[i][3]), X(L.wall[i][1] - L.wall[i][0])); if (r < .01) return; const [x1, x2, yb, yf] = L.wall[i], h0 = Y(L.rise) * r, d = X(.16), low = .55, a = [X(x1) + d, Y(yb)], b = [X(x2) - d, Y(yb)], c = [X(x2), Y(yf)], e = [X(x1), Y(yf)], up = (p) => [p[0], p[1] - h];
    let h = h0;
    const pane = (p, q, alpha) => { path(p, q, up(q), up(p)); g.fillStyle = rgba(GLASS, alpha); g.fill(); g.strokeStyle = rgba(GLASS, .55); g.lineWidth = 1.2; g.stroke(); g.beginPath(); g.moveTo(...up(p)); g.lineTo(...up(q)); g.strokeStyle = rgba([230, 244, 255], .92); g.lineWidth = 2; g.stroke(); };
    g.globalAlpha = Math.min(1, r * 1.5);
    if (part === 'back') { path(a, b, c, e); g.fillStyle = rgba(GLASS, .045); g.fill(); pane(a, b, .07); pane(e, a, .05); pane(b, c, .05); }
    else {
      h *= low; pane(e, c, .12); g.save(); path(e, c, up(c), up(e)); g.clip(); g.strokeStyle = rgba([255, 255, 255], .16); g.lineWidth = X(.18); g.beginPath(); for (const q of [.04, .09]) { const sx = lerp(e[0], c[0], q + i * .03); g.moveTo(sx, e[1]); g.lineTo(sx + h * .7, e[1] - h); } g.stroke(); g.restore();
      if (view.focus === `wall${i}`) { path(e, c, up(c), up(e)); g.strokeStyle = YELLOW; g.lineWidth = clamp(2.6 * pad.k, 2, 3.6); g.stroke(); }
    }
    g.globalAlpha = 1;
  }
  function wallNames() {
    for (let i = 0; i < 3; i++) { const r = val(`w${i}`); if (r < .6) continue; const [x1, x2, , yf] = L.wall[i]; g.globalAlpha = (r - .6) / .4; plate(L.walls[i], X((x1 + x2) / 2 + (pad.narrow ? (i - 1) * 1.15 : 0)), Y(yf), fs * .9, view.focus === `wall${i}` ? YELLOW : '#14283B', view.focus === `wall${i}` ? INK : '#D6ECFF'); g.globalAlpha = 1; }
  }
  /* the image: files on stone that nobody can change, and a sheet of glass where changes go */
  function image() {
    const a = val('image'); if (a < .02) return; const [x1, x2, yt, yb] = L.stone, two = val('image', 'second'), marks = val('image', 'marks'), x = X(x1), w = X(x2 - x1), top = Y(yt), slab = Y((yb - yt) * .34), sy = Y(yb) - slab, d = Math.min(X(.14), 9);
    if (lost('image', val('image', 'gone') <= .5)) { pad.shatter(x, top, w, Y(yb - yt), Y(yb) + 10); pad.jolt(1); }
    if (val('image', 'gone') > .5) { g.save(); g.setLineDash([6 * pad.k, 5 * pad.k]); box(x, top, w, Y(yb - yt), 6, null, rgba(FAIL, .8), 1.6); g.restore(); words('the image is gone', x + w / 2, top + Y(yb - yt) / 2 + fs * .36, 700, fs, '#FFB4A6', 'center'); return; }
    g.save(); g.globalAlpha = a; g.translate(0, -(1 - a) * Y(.4));
    path([x, sy], [x + d, sy - d * .7], [x + w + d, sy - d * .7], [x + w, sy]); g.fillStyle = '#F2F5F7'; g.fill(); path([x + w, sy], [x + w + d, sy - d * .7], [x + w + d, sy + slab - d * .7], [x + w, sy + slab]); g.fillStyle = '#7C8C9C'; g.fill(); box(x, sy, w, slab, 2, '#C3CED8', 'rgba(16,25,35,.6)', 1.2);
    font(700, Math.max(10.5, fs * .92)); g.textAlign = 'center'; g.fillStyle = INK; g.fillText(two > .5 ? 'one image' : 'image', x + w / 2, sy + slab / 2 + fs * .33);
    const fh = sy - top - Y(.1), gap = X(.07), titles = [], sheet = (sx, sw, red, names, title) => {
      const tw = (sw - gap * 4) / 3; ['sh', 'motd', 'passwd'].forEach((f, i) => { const fx = sx + gap + i * (tw + gap), fy = sy - fh - Y(.02); box(fx, fy, tw, fh, 2.5, '#AEBCC9', 'rgba(16,25,35,.55)'); if (names) { font(700, Math.max(10.5, fs * .82)); g.textAlign = 'center'; g.fillStyle = INK; g.fillText(L.names[f], fx + tw / 2, fy + fh * .7); } });
      const gy = sy - fh - Y(.12); path([sx, sy - Y(.1)], [sx + sw, sy - Y(.1)], [sx + sw + d, gy], [sx + d, gy]); g.fillStyle = rgba(GLASS, .2); g.fill(); g.strokeStyle = rgba([225, 242, 255], .9); g.lineWidth = 1.5; g.stroke();
      if (red > .02) { g.strokeStyle = rgba(FAIL, red); g.lineWidth = Math.max(2, 3 * pad.k); g.lineCap = 'round'; for (let i = 0; i < 3; i++) { const fx = sx + gap + i * (tw + gap) + tw / 2, fy = sy - fh * .78, r = Math.min(tw, fh) * .26; g.beginPath(); g.moveTo(fx - r, fy - r * .8); g.lineTo(fx + r, fy + r * .8); g.moveTo(fx + r, fy - r * .8); g.lineTo(fx - r, fy + r * .8); g.stroke(); } g.lineCap = 'butt'; }
      if (title) titles.push([title, sx + sw / 2 + d, gy - fs * .5]);
    };
    if (two > .5) { sheet(x, w / 2 - X(.04), marks, false, 'sheet 1'); sheet(x + w / 2 + X(.04), w / 2 - X(.04) - d, 0, false, 'sheet 2'); } else sheet(x, w - d, marks, true, 'sheet');
    if (view.focus === 'files') gold(x, top, w + d, Y(yb) - top);
    for (const t of titles) plate(...t, fs * .86, '#14283B', '#D6ECFF');   // after the yellow frame, which runs through this place
    g.restore(); pad.hit('wipe', x, top, w, Y(yb) - top);
  }
  /* the small tank of the container, with its limit as a lid */
  function ownTank() {
    const a = val('w1'); if (a < .5) return; const [tx, ty, tw, th] = L.own, x = X(tx), y = Y(ty), w = X(tw), h = Y(th) * a, level = clamp(val('mem', 'own'), 0, 1);
    box(x, y, w, h, w * .2, 'rgba(8,16,26,.9)', 'rgba(150,200,240,.7)', 1.4); if (level > .005) box(x + 2, y + h - (h - 4) * level - 2, w - 4, (h - 4) * level, 2, rgba(level >= 1 ? FAIL : BLUE, .9)); box(x - 3, y - 4, w + 6, 5, 2, '#E3ECF4', 'rgba(6,11,17,.6)');
    words(`${view.limit} MB`, x + w / 2, y + h + fs * 1.05, 700, fs * .9, level >= 1 ? '#FFC2B6' : PAPER, 'center');
    if (view.focus === 'tank') gold(x - 3, y - 4, w + 6, h + 4);
  }
  /* what the program can see: lines from its eyes. They end at the first wall */
  function sight() {
    const a = val('sight'); if (a < .02) return; const [hx, hy] = head(), [x1, x2, yb, yf] = L.wall[0]; g.save(); g.lineWidth = 2 * pad.k; g.strokeStyle = rgba(BLUE, .95); g.fillStyle = rgba(BLUE, 1); g.setLineDash([6 * pad.k, 5 * pad.k]); g.lineDashOffset = -pad.time * 30;
    for (const p of [L.db, L.web, L.ada]) {
      let tx = X(p[0]), ty = Y(p[1] - L.tall * L.other * .6); const wall = seen === 'wall';
      if (wall) { const sx = tx > hx ? (X(x2) - hx) / (tx - hx) : (X(x1) - hx) / (tx - hx), sy = ty > hy ? (Y(yf - L.rise) - hy) / (ty - hy) : (Y(yb - L.rise) - hy) / (ty - hy), q = Math.min(1, Math.abs(sx), Math.abs(sy)); tx = lerp(hx, tx, q); ty = lerp(hy, ty, q); }
      const ex = lerp(hx, tx, a), ey = lerp(hy, ty, a); g.beginPath(); g.moveTo(hx, hy); g.lineTo(ex, ey); g.stroke(); if (a > .95) { g.beginPath(); g.arc(ex, ey, 3.4 * Math.max(1, pad.k), 0, 7); g.fill(); }
    }
    g.restore();
  }
  /* a thousand small processes */
  function crowd() {
    const many = Math.round(val('crowd', 'out')); if (many < 1) return; const [top, bottom] = L.floor, h = Math.max(8, Y(.24)), w = h * .62;
    g.save(); g.lineWidth = 1; g.strokeStyle = 'rgba(6,11,17,.75)';
    for (let i = 0; i < many; i++) {
      const x = X(.2 + frac(.5 + i * .7548776662) * (L.size[0] - .4)), y = Y(top + .12 + frac(.5 + i * .5698402909) * (bottom - top - .14));
      g.fillStyle = i % 3 ? '#7CBCFF' : '#A9D2FF'; g.beginPath(); g.roundRect(x - w / 2, y - h * .62, w, h * .62, 2); g.fill(); g.stroke(); g.beginPath(); g.arc(x, y - h * .8, w * .42, 0, 7); g.fill(); g.stroke();
    }
    g.restore();
  }
  function copies() {
    const many = Math.round(val('crowd', 'own')); if (many < 1) return; const [x1, x2] = L.wall[0], h = Y(L.tall * .34), image = view.v === 3, per = image ? 20 : 10;
    const from = image ? x1 + .5 : L.me[0] + (x2 - x1) * .12, to = x2 - .35, low = L.me[1] + (image ? .16 : 0);
    for (let i = many - 1; i >= 0; i--) { const row = Math.floor(i / per); figure(X(from + (i % per + (row % 2) * .5) * (to - from) / per), Y(low - (row % (image ? 3 : 6)) * (image ? .08 : .2)), h, BLUE, { eyes: 0 }); }
  }
  /* the two terminals */
  function terminals() {
    let left = val('term', 'c'); const s = view.term, titles = L.titles[view.v ? 1 : 0];
    [['in', s.badIn], ['out', s.badOut]].forEach(([side, bad], i) => {
      const [tx, ty, tw, th] = L.term[i], x = X(tx), y = Y(ty), w = X(tw), h = Y(th), z = pad.narrow ? clamp(fs, 10.6, 11.6) : clamp(Y(.25), 12, 22), bar = z * 1.7;
      box(x, y, w, h, 8, '#070D14', i ? 'rgba(160,190,220,.4)' : view.v ? rgba(GLASS, .85) : 'rgba(160,190,220,.4)', i || !view.v ? 1.2 : 2);
      box(x + 1, y + 1, w - 2, bar, [7, 7, 0, 0], i ? '#22303E' : '#1B3A55'); words(titles[i], x + z * .8, y + bar * .68, 700, z, PAPER);
      s[side].forEach((line, j) => {
        const shownPart = line.slice(0, Math.max(0, Math.round(left))); left -= line.length; if (!shownPart) return; const cmd = line.startsWith('$'), ly = y + bar + (h - bar) * (j + .72) / 3;
        font(cmd ? 500 : 700, z, MONO); g.textAlign = 'left'; const fit = Math.min(1, (w - z * 1.2) / g.measureText(line).width); font(cmd ? 500 : 700, Math.max(10.5, z * fit), MONO);
        g.fillStyle = cmd ? '#8FA9C2' : bad ? '#FFB4A6' : '#F1F4F6'; g.fillText(shownPart, x + z * .7, ly);
      });
    });
  }

  function draw() {
    if (!view) return; L = pad.narrow ? PHONE : WIDE; ux = pad.W / L.size[0]; uy = pad.H / L.size[1]; fs = pad.narrow ? clamp(11.4 * pad.k, 11, 12) : clamp(Math.min(uy * .215, ux * .2), 11.5, 21);
    room(); hostName(); tank(); cabinet(); oldLink();
    for (let i = 2; i >= 0; i--) wall(i, 'back');
    const dim = 1 - .66 * val('dim', 'n'), others = [['812 db', L.db], ['977 web', L.web], ['4311 sh', L.ada]];
    for (const [, p] of others) { figure(X(p[0]), Y(p[1]), Y(L.tall * L.other), GREY, { a: dim }); pad.hit('fork', X(p[0]) - 18, Y(p[1] - L.tall * L.other), 36, Y(L.tall * L.other)); }
    sight(); ownTank(); image();
    /* the program, and the one it has on the second sheet */
    const enter = val('me', 'enter'), dead = val('me', 'dead'), mx = lerp(L.door[0], L.me[0], enter), my = lerp(L.door[1], L.me[1], enter);
    if (lost('alive', dead < .5)) { pad.burst(X(mx), Y(my - L.tall * .5), 18); pad.jolt(.8); }
    figure(X(mx), Y(my), Y(L.tall), BLUE, { dead }); copies();
    if (val('image', 'second') > .02) figure(X(L.stone[1] + .3), Y(L.stone[3] + .1), Y(L.tall * .62), [168, 224, 176], { a: val('image', 'second') });
    pad.hit('ps', X(mx) - 22, Y(my - L.tall), 44, Y(L.tall));
    for (let i = 0; i < 3; i++) wall(i, 'front'); wallNames(); crowd();
    for (const [name, p] of others) label(name, X(p[0]), Y(p[1]) + fs * .95, Math.max(.62, dim), 'rgba(9,15,22,.9)', dim < .6 ? '#9DACBA' : '#DDE6EE', fs * .92);
    if (view.count) label(`${n(view.count)} running`, X(L.count[0]), Y(L.count[1]), 1, view.count > 100 ? PINK : SHADE, view.count > 100 ? BLOOD : '#E3E8EC', fs * 1.05);
    /* its numbers: the one inside, and the one the host knows */
    const headY = my - L.tall;
    if (view.door) label('new program', X(mx), Y(headY) - fs, 1, SHADE, '#E3E8EC');
    else if (view.dead) label('killed', X(mx), Y(L.in), 1, PINK, BLOOD, fs * 1.05);
    else if (view.v === 0) label('4312 sh', X(mx), Y(L.in), 1, view.focus === 'figure' ? YELLOW : PAPER, INK);
    else { label('inside: 1', X(mx), Y(L.in), 1, view.focus === 'figure' ? YELLOW : PAPER, INK); label('on host: 4312', X(mx), Y(L.out), 1, view.focus === 'host' ? YELLOW : SHADE, view.focus === 'host' ? INK : '#E3E8EC'); }
    if (view.pen !== null && val('w0') > .7) label(view.pen, X(L.pen[0]), Y(L.pen[1]), (val('w0') - .7) / .3, view.pen === 'hacked' ? (view.focus === 'name' ? YELLOW : PAPER) : view.focus === 'name' ? YELLOW : '#CBE6FF', INK);
    terminals();
  }

  pad.stage.resize();
  return Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(pad.stage), ...Object.getOwnPropertyDescriptors({ set, get view() { return view; }, where: () => null, pulse() {}, pad }) });
}
const PINK_RGB = [243, 214, 207];
