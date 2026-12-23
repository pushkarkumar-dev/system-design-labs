/* The picture of this lab: Mira's drawing on the left, the picture that comes out of the noise on the right, and between
   them the model, a small UNet. Every little square shows real numbers: what a layer of the model sees at this step
   (slabs), and the weights of a join (the three squares between a copy and the model). A pipe is as thick as what flows
   through it. Trays of the board that draw nothing themselves carry the places, so that everything moves by itself. */
import { createStage } from '../../board.js';
import { INK, PAPER, YELLOW, blend, clamp, rgba } from '../../ink.js';
import { PIXELS, SIZE, control, heat } from './model.js';

const NIGHT = [13, 22, 32], WHITE = [255, 255, 255], SOFT = '#B9C6D2', RED = [255, 122, 102];
const TONES = { base: [150, 178, 204], mira: [110, 200, 190], ravi: [186, 164, 240] };
export const HUES = ['#FF6A5E', '#4FCB7A', '#5B9DFF'];

/* ---------- where things stand: [x, y, w, h] in units of the board ---------- */
const WIDE = {
  size: [16, 8], sheet: [.25, 1.5, 3.3, 3.3], sheet3: [.45, .62, 2.85, 2.85], floor: [.45, 4.55, 2.85, 2.85],
  copy: [4.55, .5, 1.65, 6.9], base: [7.75, .5, 1.65, 6.9], dec: [9.95, .5, 1.45, 6.9], pic: [11.95, 1.55, 3.8, 3.8],
  levels: [[1.55, 1.65], [3.85, 1.3], [5.85, .95]], join: 6.98,
};
const SLIM = {
  size: [9.6, 6.6], sheet: [.12, 1.3, 2.3, 2.3], sheet3: [.3, .62, 1.95, 1.95], floor: [.3, 3.6, 1.95, 1.95],
  copy: [2.85, .4, 1, 5.6], base: [4.75, .4, 1, 5.6], dec: null, pic: [6.1, 1.25, 3.35, 3.35],
  levels: [[1.35, 1], [3.15, .8], [4.75, .62]], join: 4.3,
};
export const placeOf = (room) => (room.narrow ? SLIM : WIDE);

/* s: { version, sheet: { bits, name, open }, floor: { bits, off } | null, copies: [{ who: 'mira' | 'ravi', which, scale, inside }],
       step, picture, look, word, verdict: true | false | undefined, lines, floorRow, grid: [{ picture, ok }], focus, ruined }
   gives the picture of the board for one room */
export function scene(room, s) {
  const p = placeOf(room), two = s.floor !== undefined && s.floor !== null;
  const T = (k, [x, y, w, h], lab) => ({ k, at: [x, y], size: [w, h], look: 'none', lab });
  const trays = [T('base', p.base, { base: true })];
  if (p.dec) trays.push(T('dec', p.dec, { dec: true }));
  trays.push(T('sheet', two ? p.sheet3 : p.sheet, { sheet: true }), T('pic', p.pic, { pic: true }));
  if (two) trays.push(T('floor', p.floor, { floor: true }));
  (s.copies || []).forEach((c, i) => {
    const home = c.inside ? p.base : [p.copy[0] - i * (room.narrow ? .2 : .34), p.copy[1] + i * (room.narrow ? .2 : .34), p.copy[2], p.copy[3]];
    trays.push(T('copy' + i, home, { copy: i }));
  });
  return { size: p.size, stretch: [.82, 1.3], quick: s.quick, trays, lab: s, jolt: s.jolt };
}

/* ---------- small helpers ---------- */
const place = ({ X, Y, U, V }, o) => ({ x: X(o.now.x), y: Y(o.now.y), w: U(o.now.w), h: V(o.now.h), a: o.now.a });
/* a square of numbers: n x n, from dark (nothing) to the colour (much) */
function squares(g, values, n, x, y, side, T, most) {
  const c = side / n;
  g.fillStyle = rgba(NIGHT); g.fillRect(x, y, side, side);
  for (let q = 0; q < n * n; q++) {
    const v = clamp(values[q] / most, 0, 1) ** .75;
    if (v < .03) continue;
    g.fillStyle = rgba(blend(NIGHT, blend(T, WHITE, v > .8 ? (v - .8) * 2 : 0), v));
    g.fillRect(x + (q % n) * c, y + Math.floor(q / n) * c, c + .6, c + .6);
  }
}
const most = (values) => { let m = 1e-6; for (const v of values) m = Math.max(m, v); return m; };
export const rgbOf = (p, q) => `rgb(${[0, 1, 2].map((c) => Math.round((clamp(p[c * PIXELS + q], -1, 1) + 1) * 127.5)).join(',')})`;
function photo(g, p, x, y, side) {
  const c = side / SIZE;
  for (let q = 0; q < PIXELS; q++) { g.fillStyle = rgbOf(p, q); g.fillRect(x + (q % SIZE) * c, y + Math.floor(q / SIZE) * c, c + .6, c + .6); }
}
/* her lines, as small white squares on top of a picture: this is where the shape was asked for */
function traced(g, bits, x, y, side) {
  const c = side / SIZE, d = Math.max(1.6, c * .34);
  for (let q = 0; q < PIXELS; q++) {
    if (!bits[q]) continue;
    const px = x + (q % SIZE) * c + (c - d) / 2, py = y + Math.floor(q / SIZE) * c + (c - d) / 2;
    g.fillStyle = 'rgba(6,11,17,.85)'; g.fillRect(px - 1, py - 1, d + 2, d + 2); g.fillStyle = '#fff'; g.fillRect(px, py, d, d);
  }
}
/* a frame around the thing that the sentence is about */
function frame(g, x, y, w, h, color, wide = 2) { g.strokeStyle = color; g.lineWidth = wide; g.strokeRect(x - 1, y - 1, w + 2, h + 2); }

/* ---------- where the slabs are ---------- */
function slabs(api, o) {
  const p = api.view.lab.p, r = place(api, o);
  return p.levels.map(([cy, side]) => { const s = Math.min(api.U(side), api.V(side)); return { x: r.x + r.w / 2 - s / 2, y: r.y + api.V(cy - .5) - s / 2, s }; });
}
function stack(api, o, views, T, lit) {
  const { g } = api, at = slabs(api, o);
  g.save(); g.globalAlpha = o.now.a;
  at.forEach(({ x, y, s }, i) => {
    const n = SIZE >> i, values = views?.[i];
    g.fillStyle = 'rgba(3,7,11,.5)'; g.fillRect(x + 3, y + 4, s, s);
    if (values) squares(g, values, n, x, y, s, T, most(values)); else { g.fillStyle = rgba(blend(NIGHT, T, .16)); g.fillRect(x, y, s, s); }
    frame(g, x, y, s, s, lit ? YELLOW : rgba(T, .8), lit ? 2.4 : 1.2);
  });
  g.restore();
  return at;
}

/* a pipe: a dark tube, and lights that run in it. Its width says how much flows */
function pipe(api, points, flow, color, open = true) {
  const { g, pad } = api, k = pad.k, wide = flow > .004 ? clamp((1.5 + flow * 17) * k, 2, 16 * k) : 0;
  const line = () => { g.beginPath(); points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); };
  g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
  line(); g.strokeStyle = 'rgba(160,190,220,.3)'; g.lineWidth = 1.4; if (!open) g.setLineDash([4, 5]); g.stroke(); g.setLineDash([]);
  if (wide) {
    line(); g.strokeStyle = rgba(color, .5); g.lineWidth = wide; g.stroke();
    pad.current(line, .95, Math.max(1.6, wide * .34), color.join(','), 46);
  }
  g.restore();
}

function drawModel(api, s) {
  const { g, pad, words, plate, fs } = api, p = s.p, base = pad.get('t', 'base'), dec = pad.get('t', 'dec');
  if (!base) return;
  const look = s.look, T = TONES.base, at = slabs(api, base), up = dec ? slabs(api, dec) : null, pic = place(api, pad.get('t', 'pic'));
  const flow = (i) => look?.flow[i] ?? 0;
  /* the model's own pipes: from the encoder across to the decoder. The lowest one turns upwards */
  if (up) {
    pipe(api, [[at[0].x + at[0].s, at[0].y + at[0].s / 2], [up[0].x, at[0].y + at[0].s / 2]], flow(0) * .7, T);
    pipe(api, [[at[1].x + at[1].s, at[1].y + at[1].s / 2], [up[1].x, at[1].y + at[1].s / 2]], flow(1) * .7, T);
    pipe(api, [[at[2].x + at[2].s, at[2].y + at[2].s / 2], [up[1].x + up[1].s / 2, at[2].y + at[2].s / 2], [up[1].x + up[1].s / 2, up[1].y + up[1].s]], flow(2) * .7, T);
    pipe(api, [[up[1].x + up[1].s / 2, up[1].y], [up[0].x + up[0].s / 2, up[0].y + up[0].s]], s.step ? .3 : 0, T);
    pipe(api, [[up[0].x + up[0].s, at[0].y + at[0].s / 2], [pic.x, at[0].y + at[0].s / 2]], s.step ? .3 : 0, T);
  } else {
    at.forEach((q, i) => pipe(api, [[q.x + q.s, q.y + q.s / 2], [q.x + q.s + (pic.x - q.x - q.s) * .55, q.y + q.s / 2], [pic.x, pic.y + pic.h * (.25 + .25 * i)]], flow(i) * .5, T));
  }
  for (let i = 0; i < 2; i++) pipe(api, [[at[i].x + at[i].s / 2, at[i].y + at[i].s], [at[i + 1].x + at[i + 1].s / 2, at[i + 1].y]], s.step ? .2 : 0, T);
  /* the noisy picture goes back in: one more step */
  const top = api.Y(.14), from = pic.x + pic.w * .5, to = at[0].x + at[0].s / 2;
  pipe(api, [[from, pic.y - (p.dec ? fs * 2.1 : fs * 2)], [from, top], [to, top], [to, at[0].y]], s.step && s.step < 20 && !s.grid ? .22 : 0, T, false);
  stack(api, base, look?.base, T, s.focus === 'base');
  if (dec) {
    g.save(); g.globalAlpha = dec.now.a;
    up.forEach(({ x, y, s: side }, i) => {
      const n = SIZE >> i, values = look?.up[i === 0 ? 1 : 0];
      g.fillStyle = 'rgba(3,7,11,.5)'; g.fillRect(x + 3, y + 4, side, side);
      if (values) squares(g, values, n, x, y, side, T, most(values)); else { g.fillStyle = rgba(blend(NIGHT, T, .16)); g.fillRect(x, y, side, side); }
      frame(g, x, y, side, side, rgba(T, .8), 1.2);
    });
    g.restore();
  }
  const low = at[2].y + at[2].s + fs * 1.25;
  words(p.dec ? 'the model' : 'model', p.dec ? (at[0].x + at[0].s / 2 + up[0].x + up[0].s / 2) / 2 : at[0].x + at[0].s / 2, low, 700, fs, PAPER, 'center');
  if (p.dec) words('it stays frozen', (at[0].x + at[0].s / 2 + up[0].x + up[0].s / 2) / 2, low + fs * 1.25, 500, fs * .9, SOFT, 'center');
}

/* the copies, their joins, and what comes out of them */
function drawCopies(api, s) {
  const { g, pad, words, fs } = api, p = s.p, base = pad.get('t', 'base');
  const list = (s.copies || []).map((c, i) => ({ c, i, o: pad.get('t', 'copy' + i) })).filter((q) => q.o);
  if (!list.length || !base) return;
  const at = slabs(api, base);
  for (const { c, i, o } of [...list].reverse()) {
    const T = TONES[c.who], mine = slabs(api, o), seen = s.look?.copies[i];
    if (c.inside) { stack(api, o, seen?.seen, T, true); continue; }
    const sheet = place(api, pad.get('t', c.who === 'ravi' ? 'floor' : 'sheet') || pad.get('t', 'sheet'));
    pipe(api, [[sheet.x + sheet.w, sheet.y + sheet.h * .4], [sheet.x + sheet.w + (mine[0].x - sheet.x - sheet.w) * .5, mine[0].y + mine[0].s / 2], [mine[0].x, mine[0].y + mine[0].s / 2]], c.read ? .14 * (c.scale ? 1 : .3) : 0, T);
    stack(api, o, seen?.seen, T, s.focus === 'copy' + i);
    for (let j = 0; j < 2; j++) pipe(api, [[mine[j].x + mine[j].s / 2, mine[j].y + mine[j].s], [mine[j + 1].x + mine[j + 1].s / 2, mine[j + 1].y]], seen ? .14 : 0, T);
  }
  /* the joins: each one is a square of its real weights, on the way from the copy into the model's pipe */
  for (const { c, i, o } of list) {
    if (c.inside || !c.joins) continue;
    const T = c.which === 'random' ? RED : TONES[c.who], mine = slabs(api, o), weights = control(c.which), shift = list.length > 1 ? (i ? 1 : -1) : 0;
    [12, 16, 24].forEach((n, level) => {
      const q = mine[level], into = at[level], side = clamp(Math.min(api.U(p.dec ? .76 : .58), api.V(p.dec ? .76 : .58)) * (1 + level * .12) * (list.length > 1 ? .78 : 1), 14, 90);
      const cx = api.X(p.join), cy = into.y + into.s / 2 + shift * side * .62;
      const flow = s.look?.copies[i]?.flow[level] ?? 0;
      pipe(api, [[q.x + q.s, q.y + q.s / 2], [cx - side / 2, cy]], flow, T);
      pipe(api, [[cx + side / 2, cy], [into.x, into.y + into.s / 2]], flow, T);
      const values = weights[`joins.${level}.weight`].map(Math.abs), zero = most(values) < 1e-5;
      g.fillStyle = 'rgba(3,7,11,.55)'; g.fillRect(cx - side / 2 + 2, cy - side / 2 + 3, side, side);
      squares(g, values, n, cx - side / 2, cy - side / 2, side, T, c.which === 'random' ? .26 : .17);
      frame(g, cx - side / 2, cy - side / 2, side, side, s.focus === 'joins' ? YELLOW : rgba(T, .9), s.focus === 'joins' ? 2.6 : 1.3);
      if (zero && (list.length < 2 || i === 0)) words('0', cx, cy + Math.min(side * .28, fs * .42), 700, clamp(side * .72, 11, fs * 1.35), PAPER, 'center');
    });
  }
  const mine = slabs(api, list[0].o), low = mine[2].y + mine[2].s + fs * 1.25, cx = mine[0].x + mine[0].s / 2;
  if (!list[0].c.inside) {
    words(list.length > 1 ? (p.dec ? 'two copies' : '2 copies') : (p.dec ? 'a copy' : 'copy'), cx, low, 700, fs, PAPER, 'center');
    if (p.dec && list[0].c.joins) words('joins', api.X(p.join), low, 700, fs, s.focus === 'joins' ? YELLOW : PAPER, 'center');
  }
}

/* Mira's drawing and Ravi's floor: 16 x 16 squares on dark paper */
function drawSheet(api, s, o, what) {
  const { g, pad, words, fs } = api, r = place(api, o), side = Math.min(r.w, r.h), x = r.x + (r.w - side) / 2, y = r.y, c = side / SIZE;
  const data = what === 'floor' ? s.floor : s.sheet, T = what === 'floor' ? TONES.ravi : TONES.mira;
  g.save(); g.globalAlpha = o.now.a;
  g.fillStyle = 'rgba(3,7,11,.5)'; g.fillRect(x + 4, y + 5, side, side); g.fillStyle = '#0A121B'; g.fillRect(x, y, side, side);
  g.fillStyle = 'rgba(160,190,220,.09)'; for (let i = 1; i < SIZE; i++) { g.fillRect(x + i * c, y, 1, side); g.fillRect(x, y + i * c, side, 1); }
  for (let q = 0; q < PIXELS; q++) {
    const v = data.bits[q];
    if (v > 0) { g.fillStyle = rgba(blend([10, 18, 27], what === 'floor' ? blend(T, WHITE, .35) : [244, 247, 250], what === 'floor' ? .18 + .82 * v : v)); g.fillRect(x + (q % SIZE) * c + .5, y + Math.floor(q / SIZE) * c + .5, c - 1, c - 1); }
    if (s.paint && what !== 'floor') pad.hit('px:' + q, x + (q % SIZE) * c, y + Math.floor(q / SIZE) * c, c, c);
  }
  frame(g, x, y, side, side, s.focus === what || s.focus === 'both' ? YELLOW : rgba(T, .9), s.focus === what || s.focus === 'both' ? 2.6 : 1.4);
  g.restore();
  words(what === 'floor' ? (s.p.dec ? 'Ravi’s floor' : 'Ravi') : (s.p.dec ? data.title || 'Mira’s drawing' : 'Mira'), x + side / 2, y - fs * .55, 700, fs, PAPER, 'center');
  const note = what === 'floor' ? (data.note ?? (s.p.dec ? 'bright is near' : '')) : data.note;
  if (note) words(note, x + side / 2, y + side + fs * 1.25, 600, fs * .92, data.lost ? '#FFB4A6' : SOFT, 'center');
}

/* the picture that comes out of the noise, or four of them when somebody puts the model to the test */
function drawPicture(api, s, o) {
  const { g, pad, words, plate, fs } = api, r = place(api, o), side = Math.min(r.w, r.h), x = r.x + (r.w - side) / 2, y = r.y;
  g.fillStyle = 'rgba(3,7,11,.55)'; g.fillRect(x + 5, y + 7, side, side);
  if (s.grid) {
    const half = side / 2 - 3;
    s.grid.forEach((q, i) => {
      const gx = x + (i % 2) * (half + 6), gy = y + Math.floor(i / 2) * (half + 6);
      photo(g, q.picture, gx, gy, half);
      if (q.ok !== undefined) {
        if (q.bits) traced(g, q.bits, gx, gy, half);
        if (q.floorRow !== undefined) floorLine(api, gx, gy, half, q.floorRow);
        const rr = clamp(half * .11, 8, 17); (q.ok ? pad.check : pad.cross)(gx + half - rr * .9, gy + half - rr * .9, rr);
      }
      frame(g, gx, gy, half, half, q.ok === false ? '#FF7A66' : 'rgba(250,252,253,.6)', q.ok === false ? 2.6 : 1.2);
    });
  } else {
    photo(g, s.picture, x, y, side);
    if (s.lines) traced(g, s.lines, x, y, side);
    if (s.floorRow !== undefined) floorLine(api, x, y, side, s.floorRow);
    frame(g, x, y, side, side, s.focus === 'picture' ? YELLOW : s.verdict === false ? '#FF7A66' : 'rgba(250,252,253,.75)', s.focus === 'picture' || s.verdict === false ? 2.8 : 1.4);
  }
  const color = HUES[s.word];
  plate(['red', 'green', 'blue'][s.word], x + side / 2, y - fs * 1.2, fs * 1.05, color, INK, .5);
  const under = y + side + fs * 1.45;
  if (s.says) words(s.says, x + side / 2, under, 700, fs, s.verdict === false ? '#FFB4A6' : PAPER, 'center');
  if (s.more) words(s.more, x + side / 2, under + fs * 1.3, 500, fs * .92, SOFT, 'center');
}
function floorLine(api, x, y, side, row) {
  const { g } = api, at = y + (row * side) / SIZE;
  g.save(); g.setLineDash([5, 4]); g.lineWidth = 3.6; g.strokeStyle = 'rgba(6,11,17,.85)'; g.beginPath(); g.moveTo(x, at); g.lineTo(x + side, at); g.stroke(); g.lineWidth = 1.8; g.strokeStyle = rgba(blend(TONES.ravi, WHITE, .4)); g.stroke(); g.restore();
}

function draw(api) {
  const s = api.view?.lab;
  if (!s) return;
  s.p = placeOf({ narrow: api.pad.narrow });
  drawModel(api, s);
  drawCopies(api, s);
  const { pad } = api, sheet = pad.get('t', 'sheet'), floor = pad.get('t', 'floor'), pic = pad.get('t', 'pic');
  if (sheet) drawSheet(api, s, sheet, 'sheet');
  if (floor && s.floor) drawSheet(api, s, floor, 'floor');
  if (pic) drawPicture(api, s, pic);
}

/* ---------- the stage: the board, with these things on it. In "Break it" Mira's sheet can be drawn on with the mouse ---------- */
export function createScene(canvas, o) {
  const stage = createStage(canvas, { ...o, over: draw }), onpress = stage.onpress;
  let touch = null, down = false;
  const paint = (e) => {
    const box = stage.sheet?.();
    if (!down || !touch || !box) return;
    const r = canvas.getBoundingClientRect(), x = Math.floor(((e.clientX - r.left - box.x) / box.side) * SIZE), y = Math.floor(((e.clientY - r.top - box.y) / box.side) * SIZE);
    if (x >= 0 && y >= 0 && x < SIZE && y < SIZE && touch.can('px:' + (y * SIZE + x))) touch.press('px:' + (y * SIZE + x));
  };
  const press = (e) => { down = true; paint(e); }, lift = () => { down = false; };
  canvas.addEventListener?.('pointerdown', press); canvas.addEventListener?.('pointermove', paint);
  globalThis.window?.addEventListener?.('pointerup', lift);
  const set = stage.set, destroy = stage.destroy;
  let size = null;
  return Object.defineProperties({}, {
    ...Object.getOwnPropertyDescriptors(stage),
    onpress: { value(t) { touch = t; onpress(t); } },
    sheet: { value() {
      const sheet = stage.pad.get('t', 'sheet');
      if (!sheet || !size) return null;
      const [cols, rows] = size, W = stage.pad.W, H = stage.pad.H, narrow = stage.pad.narrow;
      /* the same sum as in the board: where one unit of the board is */
      const mx = narrow ? 8 : 18 * stage.pad.k, my = narrow ? 8 : 14 * stage.pad.k;
      let ux = (W - 2 * mx) / cols, uy = (H - 2 * my) / rows; if (ux > uy * 1.3) ux = uy * 1.3; else if (uy > ux / .82) uy = ux / .82;
      const w = sheet.now.w * ux, side = Math.min(w, sheet.now.h * uy);
      return { x: (W - ux * cols) / 2 + sheet.now.x * ux + (w - side) / 2, y: (H - uy * rows) / 2 + sheet.now.y * uy, side };
    } },
    set: { value(view, how = {}) { size = (typeof view === 'function' ? view(stage.room) : view).size; set(view, how); } },
    destroy: { value() { canvas.removeEventListener?.('pointerdown', press); canvas.removeEventListener?.('pointermove', paint); globalThis.window?.removeEventListener?.('pointerup', lift); destroy?.(); } },
  });
}

export { heat };
