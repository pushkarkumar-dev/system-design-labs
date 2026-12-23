/* What this lab draws: the tree of names that hangs from the top, the light that walks from the resolver to a name server
   and back, the resolver's notebook where each line has a ring of time, and a name as beads on a string. Only the pad and
   the frame come from board.js.

   view.dns { version, clock (s), root: questions the root has had, said: { zone: words of its last reply },
     down: { zone: true }, addr: { name: the new address }, name: the name that is asked, who: 'Ana',
     hops [{ from, to: 'you' | 'res' | 'liar' | a zone, kind: 'q' | 'a' | 'no' | 'liar', text, wait, ms (story) or t (live),
     lost, thrown, believed }], lines: null or [{ key, name, says, kind: 'a' | 'way' | 'no' | 'alias', left 0..1, secs, at }],
     res: [words, tone], resAt, bubble: { ana: [words, tone] }, note: { text, left, secs, bad }, beads, focus, press }
   `wait`, `at` and `resAt` count in milliseconds from the moment when the picture comes. */
import { createStage as board } from '../../board.js';
import { BLOOD, EASE, FAIL, INK, PAPER, PINK, SHADE, SOFT, YELLOW, clamp, lerp, rgba } from '../../ink.js';
import { machine } from '../../machines.js';
import { bare, left as lasts } from './film.js';
import { FALSE } from './names.js';

const BLUE = [116, 178, 244], GREEN = [130, 214, 160], ORANGE = [255, 172, 92], VIOLET = [196, 168, 250], RED = [236, 92, 74];
const KIND = { a: BLUE, way: GREEN, no: ORANGE, alias: VIOLET };
const PLATES = { plain: [PAPER, INK], bad: [PINK, BLOOD], good: ['#CDEFD8', '#0F3B22'], gold: [YELLOW, INK], dark: [SHADE, '#E3E8EC'] };
/* where each part of the tree hangs: how far across, how far down, what hangs above it */
const NODES = {
  '.': [.5, .065, 'root'], 'com.': [.19, .36, 'com', '.'], 'org.': [.45, .36, 'org', '.'], 'test.': [.75, .36, 'test', '.'],
  'example.com.': [.19, .645, 'example.com', 'com.'], 'shop.test.': [.625, .645, 'shop.test', 'test.'], 'bank.test.': [.875, .645, 'bank.test', 'test.'],
};
const LEAVES = {
  'www.example.com.': [.09, .915, 'www', 'example.com.', '192.0.2.80'], 'mail.example.com.': [.31, .915, 'mail', 'example.com.', '192.0.2.25'],
  'www.shop.test.': [.625, .915, 'www', 'shop.test.', 'alias'], 'www.bank.test.': [.875, .915, 'www', 'bank.test.', '203.0.113.80'],
};
/* an address that the stranger made up, or no address at all */
const wrong = (text) => text === FALSE || !/^\d/.test(text);
const tailOf = (address) => (/^\d/.test(address) ? '.' + address.split('.').at(-1) : address);

export function createStage(canvas, o = {}) {
  let snap = true, t0 = 0, last = null, before = null, prev = null;
  const ys = new Map(), ghosts = [], arrived = new WeakSet();

  function plan(pad) {
    const { W, H, narrow } = pad;
    if (narrow) return {
      W, H, narrow, s: .52, z: 11, nh: 18, tx: 4, tw: W - 8, ty: 5, th: H * .535 - 4,
      res: [W * .2, H * .775], you: [W * .11, H - 14], book: { x: W * .27, y: H * .555, w: W * .73 - 3, h: H * .445 - 2, head: 15 },
      beads: { x: 4, w: W - 8, y: H * .72 }, stranger: [W - 25, 27],
    };
    const s = clamp(Math.min(H / 480, W / 930), .62, 1.8), z = clamp(13.4 * s, 11.2, 21);
    return {
      W, H, narrow, s, z, nh: z * 2.05, tx: W * .385, tw: W * .615 - 8, ty: 6, th: H * .8,
      res: [W * .345, H - z * 2.1], you: [W * .09, H - z * 2.1], book: { x: 8, y: 8, w: W * .325, h: H * .655, head: z * 2 },
      beads: { x: W * .395, w: W * .605 - 8, y: H * .895 }, stranger: [W - 46 * s, H * .14],
    };
  }
  const at = (P, id) => { const n = NODES[id] || LEAVES[id]; return [P.tx + P.tw * n[0], P.ty + P.th * n[1]]; };
  const port = (P, who) => (who === 'res' ? [P.res[0] + (P.narrow ? 6 : 16 * P.s), P.res[1] - (P.narrow ? 26 : 50 * P.s)] : who === 'you' ? [P.you[0], P.you[1] - (P.narrow ? 14 : 30 * P.s)] : who === 'liar' ? [P.stranger[0], P.stranger[1]] : at(P, who));
  /* the way between two things, as a curve of three points that is the same in both directions */
  function way(P, from, to) {
    const back = from !== 'res', other = back ? from : to, A = port(P, 'res'), B = port(P, other);
    const C = other === 'you' ? [(A[0] + B[0]) / 2, Math.min(A[1], B[1]) - (P.narrow ? 4 : 18 * P.s)] : other === 'liar' ? [(A[0] + B[0]) / 2, B[1]] : [lerp(A[0], B[0], .06), lerp(B[1], A[1], .1)];
    return back ? [B, C, A] : [A, C, B];
  }
  const on = ([a, c, b], t) => { const u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]; };
  function curve(g, w, from = 0, to = 1) { g.beginPath(); g.moveTo(...on(w, from)); for (let i = 1; i <= 24; i++) g.lineTo(...on(w, lerp(from, to, i / 24))); g.stroke(); }
  function box(api, x, y, w, h, { r = 7, back = 'rgba(7,13,20,.86)', line = 'rgba(150,184,218,.4)', wide = 1.3, dash = false } = {}) {
    const { g } = api; g.beginPath(); g.roundRect(x, y, w, h, r); if (back) { g.fillStyle = back; g.fill(); } if (dash) g.setLineDash([5, 5]); g.lineWidth = wide; g.strokeStyle = line; g.stroke(); g.setLineDash([]);
  }
  function ring(g, x, y, r, share, color, wide) {
    g.lineWidth = wide; g.strokeStyle = 'rgba(150,184,218,.2)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
    if (share > .003) { g.strokeStyle = rgba(color); g.beginPath(); g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(.02, share)); g.stroke(); }
  }

  /* ---------- the tree ---------- */
  function tree(api, P, v, focus, shown) {
    const { g, pad, words, plate } = api, z = P.z;
    const branch = (a, b, wide, dim) => { const [x0, y0] = a, [x1, y1] = b, mid = (y0 + y1) / 2; g.lineCap = 'round'; g.lineWidth = wide + 3; g.strokeStyle = 'rgba(5,10,15,.75)'; g.beginPath(); g.moveTo(x0, y0); g.bezierCurveTo(x0, mid, x1, mid, x1, y1); g.stroke(); g.lineWidth = wide; g.strokeStyle = dim ? 'rgba(120,146,170,.28)' : 'rgba(128,164,196,.55)'; g.stroke(); g.lineCap = 'butt'; };
    for (const [id, [, , , up]] of Object.entries(NODES)) if (up) branch(at(P, up), at(P, id), up === '.' ? 4 * P.s + 1 : 3 * P.s + .8, v.down[up] || v.down[id]);
    for (const [id, [, , , up]] of Object.entries(LEAVES)) branch(at(P, up), at(P, id), 1.6 * P.s + .6, v.down[up]);
    /* there are many more than these */
    for (const id of ['com.', 'org.', 'test.']) { const [x, y] = at(P, id); for (let i = 0; i < 3; i++) { g.fillStyle = `rgba(128,164,196,${.55 - i * .15})`; g.beginPath(); g.arc(x + (P.narrow ? 24 : z * 2.4) + i * (P.narrow ? 7 : z * .75), y, 1.8 * P.s + .5, 0, 7); g.fill(); } }
    for (const [id, [, , label]] of Object.entries(NODES)) {
      const [x, y] = at(P, id), off = !!v.down[id], gold = focus === id, size = id === '.' ? z * 1.12 : z;
      pad.font(800, size); const w = g.measureText(label).width + size * (P.narrow ? 1.5 : 2.3), h = P.nh * (id === '.' ? 1.12 : 1);
      if (gold) { g.lineWidth = 3; g.strokeStyle = YELLOW; g.beginPath(); g.roundRect(x - w / 2 - 4, y - h / 2 - 4, w + 8, h + 8, 11); g.stroke(); }
      box(api, x - w / 2, y - h / 2, w, h, { back: off ? '#0B1017' : '#1B2E40', line: off ? rgba(FAIL, .85) : 'rgba(176,208,240,.62)', dash: off });
      /* the small lamp of a machine */
      if (!P.narrow) { g.fillStyle = off ? rgba(FAIL, .9) : rgba(GREEN, .95); g.beginPath(); g.arc(x - w / 2 + size * .6, y, size * .17, 0, 7); g.fill(); }
      words(label, x + (P.narrow ? 0 : size * .35), y + size * .36, 800, size, off ? '#95A2AE' : PAPER, 'center');
    }
    for (const [name, [, , label, up, usual]] of Object.entries(LEAVES)) {
      const [x, y] = at(P, name), asked = v.name === name, moved = v.addr[name], gold = focus === 'n:' + name, address = moved || usual;
      const w = P.narrow ? 36 : z * 6.6, h = P.narrow ? 25 : z * 2.6;
      if (gold) { g.lineWidth = 3; g.strokeStyle = YELLOW; g.beginPath(); g.roundRect(x - w / 2 - 3, y - h / 2 - 3, w + 6, h + 6, 10); g.stroke(); }
      box(api, x - w / 2, y - h / 2, w, h, { r: P.narrow ? 9 : 12, back: asked ? '#22415C' : 'rgba(10,18,27,.92)', line: moved ? rgba(ORANGE, .95) : asked ? rgba(BLUE, .95) : 'rgba(150,184,218,.34)', wide: asked || moved ? 2 : 1.2 });
      words(label, x, y - (P.narrow ? 1 : z * .12), 800, z, PAPER, 'center');
      words(P.narrow ? tailOf(address) : address, x, y + (P.narrow ? 10.5 : z * .98), 600, P.narrow ? 10.6 : Math.max(10.8, z * .84), moved ? '#FFC08A' : SOFT, 'center');
      if (v.press) { pad.hit('n:' + name, x - w / 2, y - h / 2, w, h); if (pad.hot === 'n:' + name) box(api, x - w / 2, y - h / 2, w, h, { r: 12, back: null, line: PAPER, wide: 2 }); }
    }
    /* what each server has said, and how often the root was asked */
    for (const [id, text] of Object.entries(shown.said)) {
      const [x, y] = at(P, id), size = P.narrow ? 10.8 : Math.max(10.8, z * .92), short = P.narrow ? tailOf(text) : text; pad.font(700, size); const w = g.measureText(short).width + size;
      if (id === '.') plate(short, x + (P.narrow ? 25 : z * 3.2), y, size, PAPER, INK, 0); else plate(short, clamp(x, w / 2 + 2, P.W - w / 2 - 2), y + P.nh / 2 + size * .95, size, text === 'no such name' ? PINK : PAPER, text === 'no such name' ? BLOOD : INK);
    }
    if (shown.root) { const [x, y] = at(P, '.'); plate(P.narrow ? `${shown.root}\u00d7` : shown.root === 1 ? 'asked once' : `asked ${shown.root} times`, x - (P.narrow ? 25 : z * 3.2), y, P.narrow ? 10.8 : Math.max(10.8, z * .92), SHADE, '#E3E8EC', 1); }
    if (v.down['.']) { const [x, y] = at(P, '.'); plate('down', x + (P.narrow ? 36 : z * 5), y, P.narrow ? 10.8 : z, PINK, BLOOD); }
  }

  /* ---------- the two computers, and the stranger ---------- */
  function laptop(api, x, y, s, dark = false) {
    const { g } = api, w = 50 * s, h = 32 * s;
    g.fillStyle = 'rgba(3,7,11,.5)'; g.beginPath(); g.ellipse(x, y, w * .68, 5 * s, 0, 0, 7); g.fill();
    box(api, x - w / 2, y - h - 6 * s, w, h, { r: 4 * s, back: dark ? '#3A1915' : '#14202D', line: dark ? rgba(FAIL, .9) : 'rgba(196,222,250,.8)', wide: 1.8 });
    g.fillStyle = dark ? rgba(FAIL, .28) : 'rgba(116,178,244,.2)'; g.fillRect(x - w / 2 + 4 * s, y - h - 2 * s, w - 8 * s, h - 8 * s);
    g.fillStyle = dark ? '#7A3B33' : '#7C93AA'; g.beginPath(); g.roundRect(x - w * .66, y - 6 * s, w * 1.32, 5 * s, 2 * s); g.fill();
  }
  function people(api, P, v, focus, shown) {
    const { g, pad, words, plate } = api, z = P.z, [rx, ry] = P.res, [ux, uy] = P.you, ms = P.narrow ? .5 : P.s * .95;
    g.save(); g.translate(rx, ry - (P.narrow ? 3 : 6 * P.s)); g.scale(ms, ms); machine(g, 'app', 0, 0, { t: pad.calm ? 1 : pad.time, act: shown.busy ? 1 : .2, pulse: 0, off: false, hot: 0, fill: 0 }); g.restore();
    if (focus === 'res') { g.lineWidth = 3; g.strokeStyle = YELLOW; g.beginPath(); g.ellipse(rx, ry - (P.narrow ? 3 : 6 * P.s), 52 * ms, 26 * ms, 0, 0, 7); g.stroke(); }
    words('resolver', rx, ry + (P.narrow ? 10 : z * 1.45), 700, z, PAPER, 'center');
    laptop(api, ux, uy - (P.narrow ? 0 : 4 * P.s), P.narrow ? .5 : P.s);
    if (focus === 'ana') { g.lineWidth = 3; g.strokeStyle = YELLOW; g.beginPath(); g.ellipse(ux, uy - 4 * P.s, 44 * P.s, 12 * P.s, 0, 0, 7); g.stroke(); }
    const who = v.who || 'Ana', has = v.note ? v.note.text : shown.got;
    words(P.narrow && /^\d/.test(has || '') ? `${who} ${tailOf(has)}` : who, ux, uy + (P.narrow ? 10.5 : z * 1.45), 700, z, PAPER, 'center');
    if (P.narrow && has && wrong(has)) pad.cross(ux + 21, uy - 12, 7);
    /* what stands above them */
    const slot = P.narrow ? ry - 36 : null, bubble = (text, tone, x, y) => { const size = P.narrow ? 11 : z * .98, [b, f] = PLATES[tone] || PLATES.plain; pad.font(700, size); const w = g.measureText(text).width + size; plate(text, clamp(x, w / 2 + 3, (P.narrow ? P.book.x : P.W) - w / 2 - 3), y, size, b, f); };
    const top = uy - (P.narrow ? 0 : 58 * P.s);
    if (shown.ana) bubble(shown.ana[0], shown.ana[1], ux, P.narrow ? slot : top - z * .4);
    else if (v.note) card(api, P, v.note);
    else if (shown.got && !P.narrow) bubble(shown.got, wrong(shown.got) ? 'bad' : 'good', ux, top - z * .4);
    if (shown.res && !(P.narrow && shown.ana)) bubble(shown.res[0], shown.res[1], rx, P.narrow ? slot : ry - 70 * P.s - z * .5);
    if (v.hops.some((h) => h.from === 'liar')) { const [sx, sy] = P.stranger; laptop(api, sx, sy + (P.narrow ? 8 : 18 * P.s), P.narrow ? .48 : P.s, true); words('stranger', sx, sy + (P.narrow ? 19 : 18 * P.s + z * 1.3), 700, P.narrow ? 10.8 : z, '#FFB4A6', 'center'); }
  }
  /* what Ana's own computer has written down */
  function card(api, P, note) {
    const { g, words } = api, z = P.z, color = note.bad ? RED : BLUE;
    if (P.narrow) { ring(g, P.you[0] + 25, P.you[1] - 10, 6, note.left, color, 2.5); return; }
    const w = z * 9.4, h = z * 2.9, x = 6, y = P.you[1] - 56 * P.s - h;
    box(api, x, y, w, h, { back: note.bad ? '#3A1915' : '#14202D', line: rgba(color, .9), wide: 1.6 });
    ring(g, x + z * 1.25, y + h / 2, z * .78, note.left, color, z * .3);
    words(note.text, x + z * 2.5, y + z * 1.25, 700, z, PAPER); words(`for ${lasts(note.secs)}`, x + z * 2.5, y + z * 2.4, 500, Math.max(10.8, z * .88), SOFT);
  }

  /* ---------- the notebook ---------- */
  function book(api, P, v, focus, shown) {
    const { g, pad, words, fs } = api, B = P.book, z = P.z;
    if (v.lines === null) {
      if (v.beads && P.narrow) return;
      box(api, B.x, B.y, B.w, B.h, { back: null, line: 'rgba(150,184,218,.24)', dash: true });
      words('no notebook', B.x + B.w / 2, B.y + B.h / 2 - z * .25, 700, z * 1.1, SOFT, 'center'); words('it forgets everything', B.x + B.w / 2, B.y + B.h / 2 + z * 1.35, 500, z, SOFT, 'center'); return;
    }
    if (v.beads && P.narrow) return;
    g.fillStyle = 'rgba(3,7,11,.45)'; g.beginPath(); g.roundRect(B.x + 2, B.y + 4, B.w, B.h, 9); g.fill();
    box(api, B.x, B.y, B.w, B.h, { back: '#121E2A', line: 'rgba(150,184,218,.45)' });
    words(P.narrow ? 'notebook' : 'the resolver\u2019s notebook', B.x + (P.narrow ? 6 : z * .8), B.y + B.head * (P.narrow ? .72 : .68), 700, z, PAPER);
    words(`${Math.floor(shown.clock / 60)}:${String(Math.floor(shown.clock % 60)).padStart(2, '0')}`, B.x + B.w - (P.narrow ? 6 : z * .8), B.y + B.head * (P.narrow ? .72 : .68), 600, z, SOFT, 'right');
    const lh = P.narrow ? (B.h - B.head - 1) / 5 : Math.min(z * 3.1, (B.h - B.head - 6) / 6), two = lh >= z * 2.5, room = Math.max(1, Math.floor((B.h - B.head - 1) / lh));
    const list = shown.lines, more = list.length > room ? list.length - room + 1 : 0, part = more ? list.slice(more) : list;
    if (!list.length && !ghosts.length) words('still empty', B.x + B.w / 2, B.y + B.head + (B.h - B.head) / 2, 500, z, SOFT, 'center');
    const yOf = (i) => B.y + B.head + lh * i + lh / 2, x = B.x + (P.narrow ? 3 : 6), w = B.w - (P.narrow ? 6 : 12);
    const draw = (l, y, alpha, share) => {
      const color = l.says === FALSE ? RED : KIND[l.kind], gold = focus === l.key, h = lh - (P.narrow ? 2 : 4), r = Math.min(h * .33, P.narrow ? 6 : z * .9);
      g.save(); g.globalAlpha *= alpha;
      box(api, x, y - h / 2, w, h, { r: 5, back: l.says === FALSE ? '#3A1915' : 'rgba(32,49,66,.96)', line: gold ? YELLOW : rgba(color, .35), wide: gold ? 2.6 : 1 });
      ring(g, x + r + (P.narrow ? 4 : 8), y, r, share, color, Math.max(2.4, r * .36));
      const tx = x + r * 2 + (P.narrow ? 9 : 18), name = l.kind === 'way' ? bare(l.name) : bare(l.name);
      const says = l.kind === 'way' ? 'ask there' : l.kind === 'alias' ? (P.narrow ? 'an alias' : `is ${bare(l.says)}`) : P.narrow && l.kind === 'no' ? 'no' : l.says;
      const color2 = l.says === FALSE ? '#FFB4A6' : l.kind === 'way' ? '#A8E6BE' : l.kind === 'no' ? '#FFC08A' : l.kind === 'alias' ? '#D8C6FF' : '#CFE4FF';
      if (two) {
        const [t, tz] = pad.fit(name, null, w - (tx - x) - z * 4.6, z); if (t) words(t, tx, y - z * .14, 700, tz, PAPER);
        words(says, tx, y + z * 1.04, 600, Math.max(10.8, z * .9), color2);
        words(lasts(l.secs), x + w - 8, y - z * .14, 600, Math.max(10.8, z * .9), SOFT, 'right');
      } else {
        pad.font(600, P.narrow ? 10.6 : z * .92); const sw = g.measureText(says).width;
        const [t, tz] = pad.fit(name, l.kind === 'a' || l.kind === 'no' ? name.split('.')[0] : null, w - (tx - x) - sw - (P.narrow ? 12 : 20), P.narrow ? 11 : z); if (t) words(t, tx, y + tz * .36, 700, tz, PAPER);
        words(says, x + w - (P.narrow ? 5 : 8), y + (P.narrow ? 3.8 : z * .34), 600, P.narrow ? 10.6 : Math.max(10.8, z * .92), color2, 'right');
      }
      g.restore();
    };
    part.forEach((l, i) => {
      const want = yOf(i + (more ? 1 : 0)), have = ys.get(l.key); const y = snap || pad.calm || have === undefined ? want : lerp(have, want, .22); ys.set(l.key, y);
      const pop = shown.fresh(l); if (pop < 1) { const k = Math.max(.6, EASE.pop(pop)); g.save(); g.translate(x + w / 2, y); g.scale(k, k); g.translate(-x - w / 2, -y); draw(l, y, Math.min(1, pop * 2), l.share); g.restore(); } else draw(l, y, 1, l.share);
    });
    if (more) words(`${more} older lines`, B.x + B.w / 2, yOf(0) + z * .36, 500, z, SOFT, 'center');
    /* a line whose time is over runs empty, and goes out */
    for (const q of ghosts) { const t = (pad.time - q.at) / 1.3; if (t < 1 && q.slot < room) draw({ ...q.line, secs: q.line.secs * (1 - clamp(t / .6, 0, 1)) }, yOf(q.slot), 1 - clamp((t - .6) / .4, 0, 1), q.line.share * (1 - clamp(t / .6, 0, 1))); }
  }

  /* ---------- a name as beads ---------- */
  function beads(api, P, b) {
    const { g, pad, words } = api, B = P.beads, items = b.items, units = items.reduce((n, i) => n + (i.gap ? .7 : 1), 0), d = Math.min(B.w / units, P.narrow ? 20.5 : 31 * P.s), r = d * .47, z = Math.max(10.7, r * 1.08);
    let x = B.x + (B.w - units * d) / 2; const xs = items.map((i) => { const w = i.gap ? .7 : 1, c = x + d * w / 2; x += d * w; return c; }), y = B.y;
    words(b.title, B.x + B.w / 2, y - r - (P.narrow ? 8 : P.z * .55), 600, P.z, SOFT, 'center');
    g.strokeStyle = 'rgba(196,222,250,.6)'; g.lineWidth = 2; g.beginPath(); g.moveTo(xs[0], y); g.lineTo(xs.at(-1), y); g.stroke();
    const ptr = items.findIndex((i) => i.ptr !== undefined);
    if (ptr >= 0) { const to = xs[items[ptr].ptr], from = xs[ptr], deep = P.narrow ? 24 : r * 2.4; g.lineWidth = 2.6; g.strokeStyle = rgba(ORANGE); g.beginPath(); g.moveTo(from, y + r); g.bezierCurveTo(from, y + r + deep, to, y + r + deep, to, y + r + 3); g.stroke(); g.fillStyle = rgba(ORANGE); g.beginPath(); g.moveTo(to, y + r); g.lineTo(to - 5, y + r + 8); g.lineTo(to + 5, y + r + 8); g.closePath(); g.fill(); }
    items.forEach((i, k) => {
      if (i.gap) return; const cx = xs[k], number = i.n !== undefined;
      g.beginPath(); g.arc(cx, y, r, 0, 7); g.fillStyle = i.ptr !== undefined ? rgba(ORANGE) : number ? PAPER : '#1D3346'; g.fill(); g.lineWidth = 1.4; g.strokeStyle = 'rgba(6,11,17,.9)'; g.stroke(); if (!number && i.c) { g.lineWidth = 1.2; g.strokeStyle = rgba(BLUE, .8); g.stroke(); }
      if (i.ptr !== undefined) { g.strokeStyle = INK; g.lineWidth = 2; g.lineCap = 'round'; g.beginPath(); g.arc(cx, y + r * .08, r * .42, Math.PI, Math.PI * 1.9); g.stroke(); g.beginPath(); g.moveTo(cx - r * .7, y - r * .1); g.lineTo(cx - r * .42, y + r * .3); g.lineTo(cx - r * .08, y - r * .1); g.stroke(); g.lineCap = 'butt'; }
      else { pad.font(800, z); g.textAlign = 'center'; g.fillStyle = number ? INK : '#fff'; g.fillText(number ? String(i.n) : i.c, cx, y + z * .36); }
      if (b.hl === k) { g.lineWidth = 3; g.strokeStyle = YELLOW; g.beginPath(); g.arc(cx, y, r + 3, 0, 7); g.stroke(); }
    });
  }

  /* ---------- the walking light ---------- */
  function lights(api, P, v, now) {
    const { g, pad, plate } = api; let trip = 0; const many = v.hops.filter((h) => h.kind === 'q' && h.from === 'res').length > 4;
    for (const h of v.hops) {
      const n = h.kind === 'q' && h.from === 'res' ? ++trip : 0, p = h.t ?? (now - h.wait) / h.ms; if (p <= 0) continue;
      const w = way(P, h.from, h.to), done = p >= 1, e = EASE.ride(clamp(p, 0, 1)), door = h.from === 'you' || h.to === 'you', bad = h.kind === 'liar';
      if (h.kind === 'q' || bad) { g.lineWidth = door ? 1.4 : 2; g.strokeStyle = bad ? rgba(FAIL, .75) : h.lost ? rgba(FAIL, .6) : 'rgba(150,204,255,.55)'; if (done) g.setLineDash([4, 6]); curve(g, w, 0, h.lost ? Math.min(e, .9) : e); g.setLineDash([]); }
      if (done) {
        if (!arrived.has(h)) { arrived.add(h); if (!snap && h.t === undefined && !h.past) { const [x, y] = on(w, 1); if (h.lost || h.thrown) { pad.burst(x, y, 10); pad.jolt(.5); } else pad.ring([x, y], 26); } }
        if (n && !many && !v.quiet && !P.narrow) { const [x, y] = on(w, h.to === '.' ? .4 : h.to === 'com.' || h.to === 'org.' || h.to === 'test.' ? .5 : .62), rr = P.narrow ? 7.5 : P.z * .72; g.fillStyle = '#24415C'; g.strokeStyle = 'rgba(196,222,250,.9)'; g.lineWidth = 1.4; g.beginPath(); g.arc(x, y, rr, 0, 7); g.fill(); g.stroke(); pad.font(800, P.narrow ? 10.8 : Math.max(10.8, P.z * .9)); g.textAlign = 'center'; g.fillStyle = '#fff'; g.fillText(String(n), x, y + (P.narrow ? 3.9 : P.z * .33)); }
        if (h.lost) { const [x, y] = on(w, .9); pad.cross(x, y, P.narrow ? 7 : 10 * P.s); }
        if (h.thrown) { const [x, y] = on(w, .86); pad.cross(x, y, P.narrow ? 8 : 12 * P.s); }
        continue;
      }
      const [x, y] = on(w, h.lost ? Math.min(e, .9) : e), R = (P.narrow ? 10 : 17 * P.s);
      for (let i = 0; i < 6; i++) { const q = e - i * .04; if (q < 0) break; const [lx, ly] = on(w, q); pad.light(bad || h.kind === 'no' ? 'fail' : h.kind === 'a' ? 'back' : 'ask', lx, ly, R * (1 - i * .1), (1 - i / 6) * .85); }
      if (h.kind === 'q') { g.fillStyle = SHADE; g.strokeStyle = 'rgba(6,11,17,.85)'; g.lineWidth = 2; const rr = P.narrow ? 7.5 : 10.5 * clamp(P.s, .9, 1.5); g.beginPath(); g.arc(x, y, rr, 0, 7); g.fill(); g.stroke(); pad.font(800, P.narrow ? 11 : Math.max(11, P.z)); g.textAlign = 'center'; g.fillStyle = PAPER; g.fillText('?', x, y + (P.narrow ? 4 : P.z * .36)); }
      else { const size = P.narrow ? 10.8 : P.z, text = P.narrow && !bad ? tailOf(h.text) : h.text; pad.font(700, size); const wide = g.measureText(text).width + size; plate(text, clamp(x, wide / 2 + 2, P.W - wide / 2 - 2), y - (P.narrow ? 4 : 6), size, bad || h.kind === 'no' ? PINK : PAPER, bad || h.kind === 'no' ? BLOOD : INK); }
    }
  }

  /* ---------- one picture ---------- */
  function under(api) {
    const { view, pad, g } = api, v = view.dns; if (!v) return; const P = plan(pad), still = snap || pad.calm, now = still ? 1e9 : (pad.time - t0) * 1000, old = before || v;
    const p = (h) => h.t ?? (now - h.wait) / h.ms, flying = v.hops.find((h) => { const q = p(h); return q > 0 && q < 1; });
    const got = [...v.hops].reverse().find((h) => h.to === 'you' && p(h) >= 1);
    const said = {}; for (const [id, text] of Object.entries(v.said || {})) if (!v.hops.some((h) => h.from === id) || v.hops.some((h) => h.from === id && p(h) >= 1)) said[id] = text;
    const moving = v.hops.some((h) => p(h) < 1);
    const focus = flying ? (flying.to === 'res' ? (flying.from === 'you' ? 'res' : flying.from === 'liar' ? null : flying.from) : flying.to === 'you' ? 'ana' : flying.to) : moving ? null : v.focus;
    /* the notebook as it stands now: a line comes when the reply that makes it has arrived */
    const q = EASE.glide(clamp(now / 1100, 0, 1)), had = new Map((old.lines || []).map((l) => [l.key, l]));
    const lines = (v.lines || []).filter((l) => l.at === undefined || now >= l.at || (had.has(l.key) && old !== v)).map((l) => { const was = had.get(l.key); return { ...l, share: v.live || !was || old === v || l.at !== undefined ? l.left : lerp(was.left, l.left, q) }; });
    if (prev && !still) prev.forEach((l, slot) => { if (!lines.some((m) => m.key === l.key) && !ghosts.some((x) => x.line.key === l.key)) ghosts.push({ line: l, slot, at: pad.time }); });
    while (ghosts.length && (pad.time - ghosts[0].at > 1.3 || lines.some((l) => l.key === ghosts[0].line.key))) ghosts.shift();
    prev = lines;
    const fresh = (l) => (still || l.at === undefined ? 1 : clamp((now - l.at) / 260, 0, 1));
    const shown = { said, lines, fresh, clock: v.live || old === v ? v.clock : lerp(old.clock, v.clock, clamp(now / 800, 0, 1)), busy: !!flying, got: got?.text, root: v.root - v.hops.filter((h) => h.kind === 'q' && h.to === '.' && p(h) < 1).length, ana: now >= (v.bubbleAt || 0) ? v.bubble?.ana : null, res: now >= (v.resAt || 0) ? v.res : null };
    tree(api, P, { ...v, down: now >= (v.downAt || 0) ? v.down : {} }, focus, shown); if (!(v.beads && P.narrow)) people(api, P, v, focus, shown); book(api, P, v, focus, shown); if (v.beads) beads(api, P, v.beads); lights(api, P, v, now);
    g.globalAlpha = 1; snap = false;
  }

  const stage = board(canvas, { ...o, under }), set = stage.set;
  stage.set = (view, how) => {
    if (how?.instant) { snap = true; ghosts.length = 0; ys.clear(); prev = null; }
    if (view !== last) { before = how?.instant || !last ? null : (typeof last === 'function' ? null : last.dns); t0 = how?.instant ? -1e9 : stage.pad.time; last = view; }
    set({ size: [10, 10], ...view }, how);
  };
  return stage;
}
