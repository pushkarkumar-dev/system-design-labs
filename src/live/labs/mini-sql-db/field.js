/* How the database is drawn. A table of 1,000 products is a field of 1,000 small squares, coloured by city: a square that
   is read lights up and stays lit. Above it the steps of a query stand as four gates, and rows climb from their squares
   through the gates to the shopper. v2 puts a sorted list next to the field. The second picture, `shop`, has two tables,
   the index on the order number and the stack of notes of a transaction.
   query({ … }) and shop({ … }) give the view for the board. What only this lab has is drawn here. */
import { createStage } from '../../board.js';
import { FAIL, INK, MONO, PAPER, SOFT, YELLOW, clamp, lerp, rgba } from '../../ink.js';
import { CITIES, N, PRODUCTS } from './db.js';

export const CITY = [[120, 170, 235], [255, 148, 108], [126, 204, 146], [186, 158, 240], [98, 194, 208], [226, 142, 184]];
const colour = (place) => CITY[CITIES.indexOf(PRODUCTS[place].city)];
export const many = (n) => Math.round(n).toLocaleString('en-US');

/* a laptop and a phone, in units of the board */
const WIDE = { size: [14, 7], sql: .4, gate: { x: [.22, 3.05, 5.88, 8.71], y: .66, w: 2.45, h: 1.34 }, answer: { x: 11.5, y: .66, w: 2.3, row: .5, most: 7 }, field: [.22, 2.3, 10.94, 4.1], cols: 50, list: [.22, 2.3, 3.7, 4.1], beside: [4.2, 2.3, 6.96, 4.1], besideCols: 40, legend: 6.76, mia: [12.9, 6.4], row: [1.56, .42] };
const SLIM = { size: [8, 5.9], sql: .3, gate: { x: [.04, 1.55, 3.06, 4.57], y: .52, w: 1.42, h: 1.42 }, answer: { x: 6.18, y: .52, w: 1.78, row: .52, most: 6 }, field: [.06, 2.16, 5.93, 3.3], cols: 40, list: [.06, 2.16, 2.3, 3.3], beside: [2.5, 2.16, 3.5, 3.3], besideCols: 30, legend: 5.72, mia: null, row: [1.3, .4] };
export const GATES = ['scan', 'filter', 'sort', 'limit'];
const NAMES = { scan: 'Scan', filter: 'Filter', sort: 'Sort', limit: 'Limit' };

const spot = (my, place) => { const [x, y, w, h] = my.area, rows = Math.ceil(N / my.cols); return [x + (place % my.cols) * w / my.cols, y + Math.floor(place / my.cols) * h / rows, w / my.cols, h / rows]; };

/* ---------- a query ----------
   sql: [on a laptop, on a phone]. read: the places read, in order, and upto: how many of them are lit. match, answer: places.
   now: the place that is read this moment. gates: { scan: { out, holds, sub }, … }, a missing one is not needed.
   rows: rows that are on their way: { place, at: 'square' | 'scan' | … | 'answer', slot }. shut: Limit has all it wants.
   ask: a key, a new one sends a light down from Limit. index: { step, look } with a sorted list beside the field */
export const query = (s) => (room) => {
  const z = room.narrow ? SLIM : WIDE, a = z.answer, G = z.gate, id = s.id || 'q';
  const area = s.index ? z.beside : z.field, cols = s.index ? z.besideCols : z.cols;
  const my = { z, area, cols, read: s.read || [], match: new Set(s.match || []), answer: new Set(s.answer || []), now: s.now ?? null, sql: s.sql, bad: s.bad, gates: s.gates || {}, shut: !!s.shut, ask: s.ask, askTo: s.askTo, index: s.index, lift: !!s.lift, dark: !!s.dark, id };
  /* a lamp is not counted or handed over before its square is lit. reached(set): how many of them are lit by now */
  my.target = s.upto ?? my.read.length; my.lit = my.target; my.reached = (set, n) => (my.lit < my.target ? Math.min(n, my.read.slice(0, my.lit).filter((p) => set.has(p)).length) : n);
  const v = { size: z.size, my, trays: [], bricks: [], labels: [], marks: [], boxes: [], quick: s.quick, jolt: s.jolt, crash: s.crash };
  v.labels.push({ k: 'upto' + id, at: [-9, -9], value: s.upto ?? my.read.length, show: () => ' ' });
  GATES.forEach((name, i) => {
    const q = my.gates[name]; if (!q || q.out === undefined) return;
    v.labels.push({ k: 'n' + name + id, at: [G.x[i] + .1, G.y + (room.narrow ? .72 : .78)], value: q.out, show: (n) => (name === 'filter' ? many(my.reached(my.match, Math.round(n))) : name === 'limit' && q.of ? `${many(my.reached(my.answer, Math.round(n)))} of ${q.of}` : many(n)), align: 'left', size: room.narrow ? 1.02 : 1.3 });
  });
  const slots = Math.min(a.most, Math.max(1, s.wants ?? 5));
  v.trays.push({ k: 'ans', at: [a.x, a.y], size: [a.w, .44 + slots * a.row], look: 'panel', cells: false, focus: s.won });
  v.labels.push({ k: 'who', at: [a.x + a.w / 2, a.y + .32], text: s.who || (room.narrow ? 'Mia' : 'Mia gets') });
  for (let i = 0; i < slots; i++) v.trays.push({ k: 'slot' + i, at: [a.x + .09, a.y + .44 + i * a.row], size: [a.w - .18, a.row - .07], look: 'zone', tone: 'plain' });
  const gateAt = (name) => [G.x[GATES.indexOf(name)] + (G.w - z.row[0]) / 2, G.y + G.h - z.row[1] - .06];
  for (const r of s.rows || []) {
    const p = PRODUCTS[r.place], home = r.at === 'square', [sx, sy, sw, sh] = spot(my, r.place);
    let at = home ? [sx, sy] : gateAt(r.at === 'answer' ? 'limit' : r.at), size = home ? [sw, sh] : z.row;
    if (r.at === 'answer') { if (r.slot >= slots) continue; at = [a.x + .09, a.y + .44 + r.slot * a.row]; size = [a.w - .18, a.row - .07]; }
    const text = r.at === 'answer' ? (room.narrow ? `${p.id} ${p.city}` : `${p.id} ${p.city}, ${p.price}`) : `${p.id} ${p.city}`;
    v.bricks.push({ k: (r.k || 'r') + r.place, at, size, text: home ? null : text, short: home ? null : String(p.id), tone: colour(r.place), solid: r.at === 'answer', heat: .9, hurt: r.hurt, ms: r.ms, from: home ? undefined : r.from });
  }
  my.answerRows = (s.rows || []).filter((r) => r.at === 'answer' && r.slot < slots); const given = (s.rows || []).filter((r) => r.at === 'answer').length, total = s.total ?? given;
  if (total > slots) v.labels.push({ k: 'more', at: [a.x + a.w / 2, a.y + .44 + slots * a.row + .34], text: `${many(total - slots)} more`, size: .95 });
  if (s.missing) for (let i = given; i < Math.min(slots, given + s.missing); i++) v.bricks.push({ k: 'miss' + i, at: [a.x + .09, a.y + .44 + i * a.row], size: [a.w - .18, a.row - .07], text: 'missing', tone: 'fail', hurt: true });
  if (z.mia) v.boxes.push({ k: 'mia', at: z.mia, kind: 'person', size: .82, act: .2 });
  if (s.mia && z.mia) { if (s.mia.say) v.marks.push({ k: 'say' + s.mia.say, to: [z.mia[0] - .34, z.mia[1] - .62], text: s.mia.say, tone: s.mia.tone || 'plain', side: 'left' }); }
  if (s.mia && !z.mia && s.mia.say) v.marks.push({ k: 'say' + s.mia.say, to: [a.x + a.w / 2, a.y + .5 + slots * a.row], text: s.mia.say, tone: s.mia.tone || 'plain', side: 'bottom' });
  return v;
};

/* ---------- two tables ----------
   sql: the statements of this moment as [words, short], at: the one that runs, bad: it failed.
   orders, payments, notes, index: as in db.js. ghost: an entry that leads to no row. asked: the rows that the question
   `WHERE id = …` gives, as [words]. v: 3 shows the notes */
const SHOP = { size: [14, 7], sql: { y: .25, h: .6 }, idx: [.22, 1.55, 2.3], orders: [3.45, 1.55, 3.7], pays: [7.65, 1.55, 3.0], notes: [11.15, 1.55, 2.65], row: .56, rows: 5, out: [3.45, 5.3, 7.2], mia: [1.3, 6.55] };
const THIN = { size: [8, 5.9], sql: { y: .1, h: .62 }, idx: [.04, 1.35, 1.0], orders: [1.5, 1.35, 2.3], pays: [3.98, 1.35, 1.9], notes: [6.02, 1.35, 1.94], row: .56, rows: 4, out: [1.5, 4.55, 4.4], mia: null };
export const shop = (s) => (room) => {
  const z = room.narrow ? THIN : SHOP, H = z.rows * z.row + .12, v = { size: z.size, trays: [], bricks: [], labels: [], marks: [], boxes: [], links: [], quick: s.quick, jolt: s.jolt, crash: s.crash, burst: s.burst };
  v.my = { shop: true, z, dead: !!s.dead };
  const n = (s.sql || []).length, gap = .12, w = (z.size[0] - .2 - (n - 1) * gap) / Math.max(1, n);
  (s.sql || []).forEach(([long, short], i) => v.bricks.push({ k: 'st' + (s.id || '') + i, at: [.1 + i * (w + gap), z.sql.y], size: [w, z.sql.h], text: room.narrow ? short : long, short, mono: !room.narrow, tone: i === s.at ? (s.bad ? 'bad' : 'gold') : 'plain', focus: i === s.at && !s.bad, hurt: i === s.at && s.bad, solid: i < s.at, heat: i === s.at ? 1 : .35 }));
  const column = (k, [x, y, wide], name, short, extra = {}) => v.trays.push({ k, at: [x, y], size: [wide, H], look: 'panel', cells: false, name: room.narrow ? short : name, ...extra });
  column('tidx', z.idx, 'Index on number', 'Index'); column('tord', z.orders, 'Orders', 'Orders'); column('tpay', z.pays, 'Payments', 'Payments');
  if (s.v === 3) column('tnot', z.notes, 'Notes to undo', 'Notes', { tone: s.notes ? 'gold' : undefined, off: !s.notes, sub: '' });
  /* the newest rows that fit */
  const cut = (list) => list.slice(-z.rows), first = Math.max(0, s.orders.length - z.rows), at = ([x, y, wide], i, inset = .08) => [x + inset, y + .08 + i * z.row], size = ([, , wide], inset = .08) => [wide - inset * 2, z.row - .1];
  cut(s.orders).forEach((o, i) => v.bricks.push({ k: o.k, at: at(z.orders, i), size: size(z.orders), text: room.narrow ? `${o.id} ${o.who}` : `${o.id}: ${o.who}, a lamp`, short: `${o.id} ${o.who}`, tone: o.id % 6, solid: !s.notes || !s.fresh?.includes(o.k), hurt: s.hurt?.includes(o.k), from: s.from?.[o.k], enter: 'drop' }));
  cut(s.payments).forEach((p, i) => v.bricks.push({ k: p.k, at: at(z.pays, i), size: size(z.pays), text: room.narrow ? `${p.id}: ${p.amount}` : `order ${p.id}: paid ${p.amount}`, short: `${p.id}: ${p.amount}`, tone: p.id % 6, solid: !s.notes || !s.fresh?.includes(p.k), enter: 'drop' }));
  if (s.refused) v.bricks.push({ k: 'refused' + s.refused.id, at: at(z.pays, Math.min(z.rows - 1, s.payments.length)), size: size(z.pays), text: `${s.refused.id}: 'ten'`, tone: 'fail', hurt: true, enter: 'drop' });
  if (s.lonely) v.marks.push({ k: 'lonely', to: [z.orders[0] + z.orders[2] / 2, z.orders[1] + .12 + cut(s.orders).length * z.row], text: room.narrow ? 'Not paid' : 'An order without a payment', tone: 'bad', side: 'bottom' });
  /* the index: one entry for each order, and a line to the place of its row */
  cut(s.index).forEach((e, i) => {
    const slot = e.place - first, ghost = e.place >= s.orders.length;
    v.bricks.push({ k: e.k, at: at(z.idx, i), size: size(z.idx), text: room.narrow ? `${e.id}` : `number ${e.id}`, short: `${e.id}`, tone: ghost ? 'fail' : e.id % 6, hurt: ghost, focus: s.lit?.includes(e.id), solid: false, enter: 'drop' });
    if (slot >= 0 && slot < z.rows) v.links.push({ k: 'to' + e.k, from: e.k, to: ghost ? [z.orders[0] + .08, z.orders[1] + .08 + slot * z.row + (z.row - .1) / 2] : s.orders[e.place].k, tone: ghost ? 'bad' : s.lit?.includes(e.id) ? 'gold' : 'plain', soft: ghost, sides: ['right', 'left'], flow: s.lit?.includes(e.id) ? 1 : 0, bend: .3 });
  });
  /* an entry whose row was taken back */
  const lost = cut(s.index).findIndex((e) => e.place >= s.orders.length); if (lost >= 0 && !s.crash) v.marks.push({ k: 'ghost', to: [z.idx[0] + z.idx[2] / 2, z.idx[1] + H + .02], text: room.narrow ? 'Ghost' : 'Leads to no row', tone: 'bad', side: 'bottom' });
  if (s.v === 3) (s.notes || []).forEach((note, i) => v.bricks.push({ k: 'note' + note.table + note.rows, at: [z.notes[0] + .08, z.notes[1] + H - (i + 1) * z.row + .02], size: size(z.notes), text: room.narrow ? (note.table === 'orders' ? 'order' : 'payment') : `take back the ${note.table === 'orders' ? 'order' : 'payment'}`, short: note.table === 'orders' ? 'order' : 'paid', tone: 'gold', solid: true, enter: 'drop' }));
  if (s.asked) {
    const [x, y, wide] = z.out, each = room.narrow ? .5 : .5;
    v.labels.push({ k: 'askq', at: [x, y + .1], text: s.asked.q, mono: true, align: 'left', size: .95 });
    s.asked.rows.forEach((t, i) => v.bricks.push({ k: 'out' + i + s.asked.q, at: [x + i * (wide / 2 + .1), y + .28], size: [wide / 2, each], text: t, tone: s.asked.bad ? 'fail' : 'plain', hurt: s.asked.bad, solid: !s.asked.bad, from: s.asked.from }));
    if (!s.asked.rows.length) v.labels.push({ k: 'none', at: [x, y + .66], text: 'no row', align: 'left', tone: 'fail' });
  }
  if (z.mia) v.boxes.push({ k: 'mia', at: z.mia, kind: 'person', size: .84, act: .2, dim: s.dead });
  if (s.say) v.marks.push({ k: 'say' + s.say, to: z.mia ? [z.mia[0], z.mia[1] - 1.02] : [z.size[0] / 2, z.out[1] + (s.asked ? 1.62 : 1.02)], text: s.say, tone: s.tone || 'plain', side: 'top' });
  return v;
};

/* ---------- drawing ---------- */
function field(api, own) {
  const { g, pad, view } = api, my = view.my, k = pad.k, upto = pad.get('c', 'upto' + my.id)?.now.value ?? my.read.length, shown = Math.round(upto);
  my.lit = shown;
  const state = new Uint8Array(N); for (let i = 0; i < shown && i < my.read.length; i++) { const p = my.read[i]; state[p] = my.match.has(p) ? (my.answer.has(p) ? 3 : 2) : 1; }
  if (own.id !== my.id + view.size[0]) { own.id = my.id + view.size[0]; own.since.fill(-9); own.was.set(state); }
  const lift = my.lift ? api.V(.13) : 0, [ax, ay, aw, ah] = my.area, [sx0, sy0, cw0, ch0] = spot(my, 0), cw = api.U(cw0), ch = api.V(ch0), gap = Math.max(.6, Math.min(cw, ch) * .14);
  if (lift) { g.fillStyle = 'rgba(3,7,11,.6)'; g.fillRect(api.X(ax), api.Y(ay), api.U(aw), api.V(ah)); }
  for (let p = 0; p < N; p++) {
    const [x, y] = spot(my, p), px = api.X(x), py = api.Y(y) - lift, c = colour(p), s = state[p];
    if (state[p] && !own.was[p]) own.since[p] = pad.calm ? -9 : pad.time; own.was[p] = s;
    g.fillStyle = rgba(c, my.dark ? .1 : s === 0 ? .2 : s === 1 ? .66 : 1); g.fillRect(px, py, cw - gap, ch - gap);
    if (s >= 2) { g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = Math.max(1, gap); g.strokeRect(px, py, cw - gap, ch - gap); }
    const fresh = pad.time - own.since[p]; if (fresh >= 0 && fresh < .4) { g.fillStyle = `rgba(255,255,255,${(1 - fresh / .4) * .7})`; g.fillRect(px, py, cw - gap, ch - gap); }
  }
  if (my.now !== null && my.now !== undefined) { const [x, y] = spot(my, my.now), px = api.X(x), py = api.Y(y) - lift, m = Math.max(cw, 7 * k); g.strokeStyle = 'rgba(6,11,17,.9)'; g.lineWidth = 4; g.strokeRect(px - (m - cw) / 2 - 1, py - (m - ch) / 2 - 1, m + 2, m + 2); g.strokeStyle = YELLOW; g.lineWidth = 2.4; g.strokeRect(px - (m - cw) / 2 - 1, py - (m - ch) / 2 - 1, m + 2, m + 2); if (!pad.calm) pad.light('gold', px + cw / 2, py + ch / 2, 22 * k, .7); }
  /* what the colours are */
  const narrow = pad.narrow, size = clamp(api.fs * .9, 10.5, 14 * k), y = api.Y(my.z.legend) + size * .36, lead = narrow ? '' : 'A square is one lamp, its colour is its city.';
  g.font = `500 ${size}px Archivo`; let x = api.X(my.z.field[0]); if (lead) { pad.words(lead, x, y, 500, size, SOFT); g.font = `500 ${size}px Archivo`; x += g.measureText(lead).width + size * 1.4; }
  const each = narrow ? (api.U(my.z.size[0] - .2)) / CITIES.length : size * 5.4;
  CITIES.forEach((name, i) => { g.fillStyle = rgba(CITY[i]); g.fillRect(x + i * each, y - size * .72, size * .72, size * .72); pad.words(name, x + i * each + size * .98, y, 600, size, PAPER); });
}

function gates(api, own) {
  const { g, pad, view } = api, my = view.my, G = my.z.gate, k = pad.k, fs = api.fs; if (own.gid !== my.id) { own.gid = my.id; own.shut = 0; }
  GATES.forEach((name, i) => {
    const q = my.gates[name], x = api.X(G.x[i]), y = api.Y(G.y), w = api.U(G.w), h = api.V(G.h), used = !!q, on = !!q?.on, shut = name === 'limit' && my.shut && my.lit >= my.target;
    /* the pipe to the next gate: asks go left, rows go right */
    if (i < 3) { const x2 = api.X(G.x[i + 1]), mid = y + h * .72; g.strokeStyle = 'rgba(6,11,17,.9)'; g.lineWidth = 7 * k; g.beginPath(); g.moveTo(x + w, mid); g.lineTo(x2, mid); g.stroke(); g.strokeStyle = 'rgba(140,180,220,.55)'; g.lineWidth = 2.2 * k; g.stroke(); }
    g.save(); g.globalAlpha = used ? 1 : .34; g.beginPath(); g.roundRect(x, y, w, h, 7 * k); g.fillStyle = 'rgba(16,30,46,.94)'; g.fill(); g.lineWidth = on ? clamp(2.6 * k, 2, 4) : 1.3; g.strokeStyle = on ? YELLOW : 'rgba(140,180,220,.4)'; g.stroke();
    const size = clamp(fs * 1.02, 11, 17 * k); pad.words(NAMES[name], x + api.U(.1), y + size * 1.15, 700, size, PAPER);
    if (!pad.narrow && q?.sub) { const used2 = g.measureText(NAMES[name]).width, [t, z] = pad.fit(q.sub, null, w - used2 - api.U(.36), size * .86, 500); if (t) pad.words(t, x + w - api.U(.1), y + size * 1.15, 500, z, SOFT, 'right'); }
    if (!used && !pad.narrow) pad.words('not needed', x + api.U(.1), y + size * 2.5, 500, size * .88, SOFT);
    /* what the gate holds: a small slab of its rows */
    const held = q?.holds; if (held?.length) {
      const bx = x + api.U(.1), by = y + api.V(G.h * .66), bw = w - api.U(.2), bh = h - api.V(G.h * .66) - 5 * k, cols = Math.max(10, Math.ceil(Math.sqrt(N * bw / bh))), rows = Math.ceil(N / cols), cw = bw / cols, ch = bh / rows;
      held.forEach((p, j) => { g.fillStyle = rgba(colour(p)); g.fillRect(bx + Math.floor(j / rows) * cw, by + (j % rows) * ch, Math.max(1, cw - .4), Math.max(1, ch - .4)); });
    }
    g.restore();
    /* the tap of Limit: a shutter that comes down on the pipe */
    if (name === 'limit') {
      own.shut = pad.calm || view.still ? (shut ? 1 : 0) : lerp(own.shut || 0, shut ? 1 : 0, .14); if (own.shut > .03) {
        const px = x - api.U(.14), top = y + h * .28, tall = h * .66 * own.shut; g.fillStyle = 'rgba(6,11,17,.9)'; g.fillRect(px - 5 * k, top - 3 * k, 10 * k, tall + 6 * k); g.fillStyle = YELLOW; g.fillRect(px - 3 * k, top, 6 * k, tall);
        if (own.shut > .85) { const z = clamp(fs * .9, 10.5, 14 * k); pad.plate(pad.narrow ? 'closed' : 'Tap closed', x + w / 2, pad.narrow ? y + h - z * .95 : y + h + z * .5, z, YELLOW, INK); }
      }
    }
  });
}

/* the sorted list beside the field: three steps down to one square */
function list(api) {
  const { g, pad, view } = api, my = view.my, ix = my.index; if (!ix) return; const [ax, ay, aw, ah] = my.z.list, k = pad.k, x = api.X(ax), y = api.Y(ay), w = api.U(aw), h = api.V(ah), fs = api.fs, off = ix.look === null || ix.look === undefined;
  const head = h * .11, level = (h - head) / 3, key = off ? 421 : clamp(ix.look, 1, N), starts = [1, Math.floor((key - 1) / 100) * 100 + 1, Math.floor((key - 1) / 10) * 10 + 1], step = [100, 10, 1], size = clamp(fs * .95, 11.2, 15 * k);
  g.save(); g.globalAlpha = off ? .34 : 1;
  pad.words(off ? (pad.narrow ? 'Index on id' : 'Index on id: not for this') : pad.narrow ? 'Index on id' : 'Index on id: a sorted list', x, y + size, 700, size, PAPER);
  let from = null;
  starts.forEach((start, l) => {
    const top = y + head + l * level, lit = !off && ix.step > l, cw = w / 5, ch = (level - size * .7) / 2;
    if (!pad.narrow) pad.words(['which hundred', 'which ten', 'which one'][l], x, top + size * .9, 500, size * .96, SOFT);
    for (let i = 0; i < 10; i++) {
      const first = start + i * step[l], mine = key >= first && key < first + step[l], cx = x + (i % 5) * cw, cy = top + size * 1.2 + Math.floor(i / 5) * ch * .92, on = lit && mine;
      g.fillStyle = on ? YELLOW : 'rgba(40,66,94,.9)'; g.beginPath(); g.roundRect(cx + 1.5, cy, cw - 3, ch * .92 - 6, 3 * k); g.fill();
      const text = String(first), [t, z] = pad.fit(text, null, cw - 5, size, on ? 800 : 500); if (t && (on || !pad.narrow)) { if (on) { pad.font(800, z); g.textAlign = 'center'; g.fillStyle = INK; g.fillText(t, cx + cw / 2, cy + (ch * .92 - 6) / 2 + z * .36); } else pad.words(t, cx + cw / 2, cy + (ch * .92 - 6) / 2 + z * .36, 500, z, PAPER, 'center'); }
      /* the line leaves through the gap between the two rows, so it covers no number */
      if (on && l === 2) from = [cx + cw / 2, top + size * 1.2 + ch * .92 - 3];
    }
  });
  g.restore();
  if (from && ix.step > 2) { const [sx, sy, cw, ch] = spot(my, key - 1), tx = api.X(sx), ty = api.Y(sy) + api.V(ch) / 2, path = () => { g.beginPath(); g.moveTo(from[0], from[1]); g.lineTo(x + w, from[1]); g.bezierCurveTo(x + w + api.U(.9), from[1], tx - api.U(1.1), ty, tx - 3, ty); }; path(); g.lineWidth = 4 * k; g.strokeStyle = 'rgba(6,11,17,.85)'; g.stroke(); path(); g.lineWidth = 2.4 * k; g.strokeStyle = YELLOW; g.stroke(); if (!pad.calm) pad.current(path, .9, 2 * k, '255,250,226'); const q = Math.max(api.U(cw) + 4, 9 * k); g.strokeStyle = YELLOW; g.lineWidth = 2.4; g.strokeRect(tx + api.U(cw) / 2 - q / 2, ty - q / 2, q, q); }
}

/* the statement that runs, on top */
function words(api) {
  const { pad, view } = api, my = view.my; if (!my.sql) return; const text = my.sql[pad.narrow ? 1 : 0], [t, z] = pad.fit(text, null, pad.W - 14, clamp(api.fs * 1.14, 11.5, 19 * pad.k), 600, MONO); if (t) pad.words(t, pad.W / 2, api.Y(my.z.sql) + z * .36, 600, z, my.bad ? '#FF9C8A' : '#8FC4FF', 'center', MONO);
}

function under(api, own) {
  const my = api.view.my; if (my.shop) { if (my.dead) { api.g.fillStyle = 'rgba(3,7,12,.5)'; api.g.fillRect(0, 0, api.pad.W, api.pad.H); } return; }
  words(api); field(api, own); gates(api, own); list(api);
}

/* the places of the answer that still have to wait for their square */
function wait(api) {
  const { g, view } = api, my = view.my; if (my.lit >= my.target) return; const lit = new Set(my.read.slice(0, my.lit)), a = my.z.answer;
  for (const r of my.answerRows) if (!lit.has(r.place)) { g.fillStyle = 'rgb(11,20,31)'; g.strokeStyle = 'rgba(140,180,220,.3)'; g.lineWidth = 1.2; g.setLineDash([4, 4]); g.beginPath(); g.roundRect(api.X(a.x + .09), api.Y(a.y + .44 + r.slot * a.row), api.U(a.w - .18), api.V(a.row - .07), 4); g.fill(); g.stroke(); g.setLineDash([]); }
}

/* the question: a light that goes down from Limit, gate by gate, to the square that is read */
function over(api, own) {
  const { pad, view } = api, my = view.my; if (!my.shop) wait(api);
  if (my.shop || !my.ask || view.still || pad.calm) return; if (own.ask !== my.ask) { own.ask = my.ask; own.askAt = pad.time; }
  const G = my.z.gate, path = [], y = api.Y(G.y) + api.V(G.h) * .72;
  for (let i = 3; i >= 0; i--) if (my.gates[GATES[i]]) path.push([api.X(G.x[i]) + api.U(G.w) / 2, y]);
  if (my.askTo !== null && my.askTo !== undefined) { const [sx, sy, cw, ch] = spot(my, my.askTo); path.push([api.X(sx) + api.U(cw) / 2, api.Y(sy) + api.V(ch) / 2]); }
  const p = (pad.time - own.askAt) / .75; if (p > 1.2 || path.length < 2) return;
  for (let t = 0; t < 8; t++) { const q = (p - t * .035) * (path.length - 1); if (q < 0 || q > path.length - 1) continue; const i = Math.min(path.length - 2, Math.floor(q)), f = q - i; pad.light('gold', lerp(path[i][0], path[i + 1][0], f), lerp(path[i][1], path[i + 1][1], f), 17 * pad.k * (1 - t * .08), (1 - t / 8) * .95); }
}

export function createField(canvas, o = {}) {
  const own = { since: new Float64Array(N), was: new Uint8Array(N) };
  return createStage(canvas, { ...o, under: (api) => under(api, own), over: (api) => over(api, own) });
}
