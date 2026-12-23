/* How the B+ tree is drawn: as the book of a hotel. Each page is a sheet with lines, the pages above have green signposts,
   and from the gap between two signposts a branch leads to the page below. Under the tree is the file: a strip with one
   place for each page. The board (board.js) moves everything from place to place. What only this lab has is drawn here:
   the sheets, the crack, the branches, the arcs from leaf to leaf, the strap and the seal of a packet.

   book(shot(tree, …), { … }) gives the view for the board. A shot is what the pages look like at one moment. */
import { createStage } from '../../board.js';
import { FAIL, INK, SOFT, YELLOW, blend, clamp, lerp, rgba } from '../../ink.js';
import { isLeaf } from './pages.js';

const GREEN = 2;                                             // the colour of the signposts
/* the board on a laptop and on a phone, in units. A low tree gets large pages. When it grows, all of it moves down and gets
   smaller, and the new first page has its place on top. `tree`: for 1, 2, 3 and 4 levels, where the leaves begin, how high
   their lines are together, the step from level to level, how high a page above is, how wide a leaf may be */
const WIDE = { size: [14, 7], edge: .2, foot: .46, gap: .24, side: .1, sign: .8, door: .2, plate: .56, strip: 5.62, high: .86, place: 1, file: [.25, 9.05], log: [9.6, 13.7], who: .8, tree: [[1.75, 2.45, 1.5, .7, 2.5], [2.02, 2.45, 1.5, .7, 2.35], [2.56, 2, 1.18, .6, 2.12], [2.72, 1.88, .84, .5, 2.12]] };
const SLIM = { size: [8, 5.9], edge: .03, foot: .38, gap: .055, side: .05, sign: .56, door: .12, plate: .5, strip: 4.86, high: .6, place: .74, file: [.1, 5.4], log: [5.72, 7.85], who: .74, tree: [[1.5, 2, 1.2, .54, 1.7], [1.84, 1.92, 1.1, .54, 1.5], [2.04, 1.76, .74, .44, 1.45], [2.2, 1.62, .64, .38, 1.45]] };

/* ---------- what the pages look like now ----------
   stage: one stage of a change (pages.js). Then a page that has just cracked off has no way to it yet */
export function shot(t, stage = null, more = {}) {
  const look = (id) => stage?.pages.get(id) || t.look(id), loose = stage?.name === 'crack' ? stage : null, levels = [];
  const node = (id, isLoose) => { const p = look(id), changed = !!stage?.pages.has(id); return p ? { id, leaf: isLeaf(p), keys: [...p.keys], values: [...p.values], next: p.next, children: [...p.children], full: stage?.name === 'full' && stage.at === id, loose: isLoose, saved: !changed && t.saved(id), torn: loose && (id === loose.left ? 'end' : id === loose.right ? 'start' : null) } : { id, leaf: true, lost: true, keys: [], values: [], children: [], loose: isLoose }; };
  let row = loose?.top ? [node(loose.left, true), node(loose.right, true)] : [node(0, false)]; const seen = new Set();
  while (row.length && levels.length < 8) { levels.push(row); row = row.flatMap((p) => p.children.flatMap((c) => { if (seen.has(c)) return []; seen.add(c); const l = [node(c, false)]; if (loose && c === loose.left && !p.children.includes(loose.right)) l.push(node(loose.right, true)); return l; })); }
  const keys = levels.at(-1).flatMap((p) => p.keys);
  return { version: t.version, lines: Math.floor((t.size - 12) / 9), signs: Math.floor((t.size - 11) / 8), levels, rise: loose?.top ? 1 : 0, up: loose ? loose.up : null, upAt: loose ? loose.right : null, upFrom: loose && levels.at(-1).some((p) => p.id === loose.right), safe: t.safe(keys), disk: t.disk.map((d, id) => (d ? { id, n: d.page ? d.page.keys.length : 0, sign: !!d.page && !isLeaf(d.page), bad: !d.page, page: d.page } : null)), count: Math.max(t.count, t.disk.length), free: [...t.free], born: loose ? (loose.top ? { [loose.left]: loose.at, [loose.right]: loose.at } : { [loose.right]: loose.left }) : {}, ...more };
}

/* ---------- where everything stands ---------- */
const units = (z, room) => { const mx = room.narrow ? 8 : 18 * room.k, my = room.narrow ? 8 : 14 * room.k; let x = (room.W - 2 * mx) / z.size[0], y = (room.H - 2 * my) / z.size[1]; if (x > y * 1.8) x = y * 1.8; else if (y > x / .7) y = x / .7; return [x, y]; };
function place(s, z) {
  const at = new Map(), h = s.levels.length, leaves = s.levels.at(-1) || [], n = leaves.length, W = z.size[0], [top, area, step, bar, leaf] = z.tree[clamp(h + (s.rise || 0), 1, 4) - 1], gap = n > 8 ? z.gap * .55 : z.gap, w = Math.min(leaf, (W - 2 * z.edge - (n - 1) * gap) / n); let x = W / 2 - (n * w + (n - 1) * gap) / 2; at.area = area; at.bar = bar; at.top = top - (h - 1 + (s.rise || 0)) * step;
  for (const p of leaves) { at.set(p.id, { p, x, y: top, w, h: area + z.foot + .1, mid: x + w / 2 }); x += w + gap; }
  for (let lv = 1; lv < h; lv++) {
    const row = s.levels[h - 1 - lv], y = top - lv * step, list = row.map((p) => { const c = p.children.map((id) => at.get(id)).filter(Boolean), a = Math.min(...c.map((q) => q.x)), b = Math.max(...c.map((q) => q.x + q.w)), slots = Math.max(p.keys.length, Math.min(s.signs, 5)), most = (W - 2 * z.edge) / row.length - .12, sign = Math.min(z.sign, (Math.max(b - a, most) - z.plate - (slots + 1) * z.door) / slots), wide = slots * sign + (slots + 1) * z.door + z.plate; return { p, slots, sign, w: wide, mid: row.length > 1 && c.length ? (a + b) / 2 : W / 2, y, h: bar }; });
    /* bars must not lie on each other: push to the right, then back from the edge */
    let edge = z.edge; for (const q of list) { q.x = Math.max(edge, q.mid - q.w / 2); edge = q.x + q.w + .12; } edge = W - z.edge; for (const q of [...list].reverse()) { q.x = Math.min(q.x, edge - q.w); edge = q.x - .12; } for (const q of list) at.set(q.p.id, q);
  }
  return at;
}

/* ---------- the view ----------
   way: the pages of a search, the root first. at: the one that is read now (all of the way is yellow). line: a room in yellow.
   only: everything that is not on the way gets dark. writes: pages on their way into the file, with the picture of the
   place before. log: { list, solid, torn, name }. desk: { name, say, tone }. gone: guests who are not in the book any more */
export const book = (s, o = {}) => (room) => {
  const z = room.narrow ? SLIM : WIDE, [ux, uy] = units(z, room), at = place(s, z), way = o.way || [], on = new Set(way), dim = (id) => !!o.only && !on.has(id), who = o.who || ((r) => 'g' + r), born = { ...s.born, ...o.born }, area = at.area, size = z.size;
  const v = { size, trays: [], bricks: [], labels: [], marks: [], boxes: [], crash: o.crash, jolt: o.jolt, burst: o.burst, power: o.power ?? 1, chain: [], quick: o.quick, who }, ms = o.ms || 460;
  /* lines that would be too flat for words stand in two columns */
  const one = area / Math.max(4, s.lines), cols = one * uy >= 14.5 ? 1 : 2, rows = Math.ceil(Math.max(4, s.lines) / cols), rowH = area / rows, pad = room.narrow && cols > 1 ? .015 : z.side;
  for (const [id, q] of at) {
    const { p } = q, focus = o.at === id || (o.focus || []).includes(id), saved = p.saved;
    v.trays.push({ k: 'p' + id, at: [q.x, q.y], size: [q.w, q.h], look: 'none', focus, dim: dim(id), off: saved, from: born[id] === undefined ? undefined : 'p' + born[id], drop: !!o.drop?.includes(id), sheet: { ...p, lines: s.lines, cols, rows, slots: q.slots, sign: q.sign, door: z.door, plate: z.plate, rowH, foot: z.foot, side: pad, press: o.press && p.leaf ? 'in:' + id : undefined } });
    if (p.lost) { v.labels.push({ k: 'x' + id, at: [q.mid, q.y + q.h * .5], text: 'damaged', tone: 'fail' }); continue; }
    const y0 = q.y + .1, deep = p.leaf && p.keys.length > s.lines ? Math.ceil(p.keys.length / cols) : rows, tight = deep > rows ? (area + .06) / deep : rowH, wide = (q.w - 2 * pad) / cols;
    if (p.leaf) p.keys.forEach((r, i) => { const key = who(r, p.values[i]); v.bricks.push({ k: key, at: [q.x + pad + Math.floor(i / deep) * wide, y0 + (i % deep) * tight], size: [wide, tight], text: `${r} ${p.values[i]}`, short: r, solid: s.safe.has(r), focus: o.line === r || !!o.lines?.includes(r), dim: dim(id) || (!!o.only && !!o.line && o.line !== r), hurt: (o.hurt || []).includes(r), ms, enter: o.enter ?? 'drop', from: o.source?.[r], late: o.late, lag: o.scan && !o.quick ? 560 + 420 * (s.levels.at(-1).findIndex((l) => l.id === id) - s.levels.at(-1).findIndex((l) => l.id === o.scan[0]?.[0])) : 0, press: o.press ? 'out:' + r : undefined }); });
    else p.keys.forEach((r, i) => v.bricks.push({ k: 's' + r, at: [q.x + z.door + i * (q.sign + z.door), q.y + .05], size: [q.sign, q.h - .1], text: r, tone: GREEN, solid: saved, dim: dim(id), focus: (o.signs || []).includes(r), ms, from: who(r), late: o.late }));
    v.bricks.push({ k: 'n' + id, at: p.leaf ? [q.mid - z.plate / 2, q.y + q.h - z.foot + .04] : [q.x + q.w - z.plate - .02, q.y + q.h * .5 - .17], size: [z.plate - .04, .34], text: String(id), solid: saved, dim: dim(id), ms, late: o.late, number: true, from: born[id] === undefined ? undefined : 'n' + born[id] });
    p.children.forEach((c, i) => { if (at.has(c)) v.trays.push({ k: 'd' + c, at: [q.x + z.door / 2 + i * (q.sign + z.door), q.y + q.h], size: [.001, .001], look: 'none', door: { child: c, dim: dim(c) || dim(id), lit: way.includes(c) ? way.indexOf(c) : 0 } }); });
    if (p.leaf && p.next && !p.loose) v.chain.push([id, p.next]);
  }
  /* the copy of a number, or a signpost, that has left its page and has no place yet */
  if (s.up !== null) { const l = at.get(s.upAt), w = z.sign; v.bricks.push({ k: 's' + s.up, at: s.rise ? [z.size[0] / 2 - w / 2, at.top + .05] : [l.mid - w / 2, l.y - at.bar - .02], size: [w, at.bar - .1], text: s.up, tone: GREEN, focus: true, from: s.upFrom ? who(s.up) : undefined, ms }); }
  v.scan = o.scan?.length ? o.scan : null; v.way = way; v.walk = o.walk;

  /* the file: one place for each page */
  if (s.version) {
    const n = Math.max(o.places || 7, s.count + 1), w = Math.min(z.place, (z.file[1] - z.file[0]) / n), x0 = z.file[0], y = z.strip; v.trays.push({ k: 'file', at: [x0, y], size: [n * w, z.high], look: 'shelf', slots: [n, 1], side: 'top', name: 'The file', sub: 'one place for each page', off: o.power === 0 });
    const slab = (d, k, more) => ({ k, at: [x0 + d.id * w, y], size: [w, z.high], text: null, tone: d.sign ? GREEN : undefined, page: { n: d.n, lines: s.lines, sign: d.sign, bad: d.bad }, hurt: d.bad, ms: o.fly || 640, ...more });
    s.disk.forEach((d, id) => { if (!d) return; const w2 = (o.writes || []).find((q) => q.id === id); if (s.free.includes(id) && !w2) return; if (w2?.old) v.bricks.push(slab(w2.old, 'f' + id + w2.was, { solid: true, under: 'f' + id + w2.k })); v.bricks.push(slab(d, 'f' + id + (w2 ? w2.k : (o.seal?.[id] ?? '')), { solid: true, from: w2 ? w2.from || 'n' + id : undefined, land: !!w2, focus: (o.read || []).includes(id) })); });
    for (const q of o.riding || []) v.bricks.push(slab(q, 'f' + q.id + q.k, { solid: false, from: q.from || 'n' + q.id }));
    v.places = s.disk.map((d, id) => ({ id, x: x0 + id * w, y, w, h: z.high, free: s.free.includes(id), none: !d })).filter((q) => q.free || !q.none);
  } else v.trays.push({ k: 'file', at: [z.file[0], z.strip], size: [z.size[0] - 2 * z.file[0], z.high * .8], look: 'zone', name: 'No file yet', sub: 'everything is in memory', dim: o.power === 0 });
  if (s.version > 1) {
    const l = o.log || { list: [] }, n = Math.max(l.list.length, room.narrow ? 3 : 4), w = Math.min(z.place, (z.log[1] - z.log[0]) / n); v.trays.push({ k: 'log', at: [z.log[0], z.strip], size: [z.log[1] - z.log[0], z.high], look: 'shelf', side: 'top', name: 'The log', sub: l.list.length ? '' : 'empty', off: o.power === 0, focus: !!l.focus });
    l.list.forEach((d, i) => v.bricks.push({ k: 'l' + l.name + i, at: [z.log[0] + i * w, z.strip], size: [w, z.high], text: null, n: d.id, tone: d.sign ? GREEN : undefined, solid: !!l.solid, land: !!l.land, hurt: !!l.torn && i >= l.torn, page: { n: d.n, lines: s.lines, sign: d.sign }, from: 'n' + d.id, ms: l.ms || 640 }));
    v.packet = l.list.length ? { n: l.list.length, name: l.name, seal: l.torn ? 'broken' : l.solid ? 'whole' : 'soft' } : null;
  }

  /* the guest who asks stands next to the first page. And who is not in the book any more */
  if (o.desk?.say || o.queue) {
    const root = s.levels[0]?.[0], q = root && at.get(root.id), slots = Math.min(s.signs, 5), page = root?.leaf && !s.rise, foot = !q ? .94 : page ? q.y + (room.narrow ? .72 : 1.1) : at.top + at.bar + .14, big = z.who * (!q || s.levels.length + s.rise > 2 ? (room.narrow ? .76 : .84) : 1), side = !q ? 2.38 : page ? q.w / 2 : (slots * z.sign + (slots + 1) * z.door + z.plate) / 2, off = room.narrow ? .42 : .56, x = Math.min(z.size[0] / 2 - side - off, q && !s.rise ? q.x - off : 9), key = o.desk?.k || 'desk';
    if (o.desk?.say) v.boxes.push({ k: key, at: [x, foot], kind: 'person', size: big, act: .2, dim: v.power === 0 });
    /* in the dark nobody speaks */
    if (o.desk?.say && v.power) { v.marks.push({ k: 'says' + key + o.desk.say, to: room.narrow && s.levels.length + s.rise < 4 ? [x, foot - big * 1.16] : [x - big * .34, foot - big * .72], text: o.desk.name ? `${o.desk.name}: ${o.desk.say}` : o.desk.say, tone: o.desk.tone || 'plain', side: room.narrow && s.levels.length + s.rise < 4 ? 'top' : 'left' }); v.asks = o.light ?? o.asks; v.desk = key; }
    /* who waits stands behind, and the last ones are only a number */
    const from = x - (room.narrow ? .62 : 2.15), gap = room.narrow ? .4 : .52, l = (o.queue || []).slice(0, Math.max(0, Math.floor((from - .55) / gap) + 1)), more = (o.more || 0) + (o.queue || []).length - l.length;
    l.forEach((k, i) => v.boxes.push({ k, at: [from - i * gap, foot], kind: 'person', size: big * .8, act: .1, dim: true })); if (more) v.labels.push({ k: 'more', at: [from - (l.length - .35) * gap, foot - .1], text: `+${more}`, align: 'right', size: .95 });
  }
  if (o.gone?.length) {
    const l = o.gone, cols = Math.min(room.narrow ? 2 : 3, l.length), w = room.narrow ? 1.09 : 1.16, h = room.narrow ? .42 : .46, most = cols * 2, x = z.size[0] - z.edge - cols * w - (room.narrow ? .06 : .1), y = room.narrow ? .42 : .46; v.trays.push({ k: 'gone', at: [x - .08, y - .06], size: [cols * w + .16, Math.min(2, Math.ceil(l.length / cols)) * h + .12], look: 'panel', cells: false, tone: 'fail', name: o.goneName || (room.narrow ? 'Not in the book' : 'Not in the book any more'), short: 'Lost' });
    l.slice(0, most).forEach(([r, name], i) => v.bricks.push({ k: 'lost' + r, at: [x + (i % cols) * w, y + Math.floor(i / cols) * h], size: [w, h], text: i === most - 1 && l.length > most ? `${l.length - most + 1} more` : `${r} ${name}`, short: r, hurt: true, tone: 'fail', from: who(r, name), ms: 700 }));
  }
  if (o.power === 0) v.marks.push({ k: 'power', to: [room.narrow ? .9 : 1.05, room.narrow ? .56 : .54], text: o.dark || 'No power', tone: 'bad', side: 'top' }); else if (o.stopped) v.marks.push({ k: 'power', to: [room.narrow ? .9 : 1.05, room.narrow ? .56 : .54], text: 'Stopped', tone: 'bad', side: 'top' });
  return v;
};

/* ---------- drawing ---------- */
const JAG = [.1, .75, -.55, .5, -.8, .65, -.35, .8, -.7, .35, -.5, .6, -.2];
/* the edge where a page broke: from one point to the other, along a zigzag */
function jag(g, x1, y1, x2, y2, size) { const n = JAG.length, dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy) || 1; for (let i = 0; i < n; i++) { const t = (i + .5) / n, d = JAG[i] * size; g.lineTo(x1 + dx * t - dy / l * d, y1 + dy * t + dx / l * d); } g.lineTo(x2, y2); }

function sheet(api, o) {
  const { g, pad } = api, c = o.now, s = o.it.sheet, k = pad.k, al = c.a * (1 - .66 * (c.dim || 0)); if (al < .01) return; let x = api.X(c.x), y = api.Y(c.y); const w = api.U(c.w), h = api.V(c.h), stone = c.off || 0;
  if (s.full && !pad.calm) { o.since ??= pad.time; const q = Math.min(1, (pad.time - o.since) * 1.6); x += Math.sin(pad.time * 46) * 1.5 * k * q; } else o.since = undefined;
  if (s.press && s.keys.length < s.lines) pad.hit(s.press, x, y, w, h); g.save(); g.globalAlpha = al; const f = s.leaf ? clamp(Math.min(w, h) * .13, 5, 17 * k) : 0, r = s.leaf ? 3 * k : 6 * k, size = clamp(5.5 * k, 3.5, 8);
  /* a leaf breaks below its first half, a page above (or a leaf with two columns) in the middle */
  const flat = s.leaf && s.cols < 2, end = s.torn === 'end', begin = s.torn === 'start', fold = f && !(flat ? begin : end);
  const edge = (d) => {
    const X = x + d, Y = y + d; g.beginPath(); if (!s.leaf && !s.torn) return g.roundRect(X, Y, w, h, r); g.moveTo(X, Y);
    if (flat && begin) jag(g, X, Y, X + w, Y, size); else if (fold) { g.lineTo(X + w - f, Y); g.lineTo(X + w, Y + f); } else g.lineTo(X + w, Y);
    if (!flat && end) jag(g, X + w, Y, X + w, Y + h, size); else g.lineTo(X + w, Y + h); if (flat && end) jag(g, X + w, Y + h, X, Y + h, size); else g.lineTo(X, Y + h);
    if (!flat && begin) jag(g, X, Y + h, X, Y, size); g.closePath();
  };
  edge(3.5 * k); g.fillStyle = 'rgba(3,7,11,.5)'; g.fill();
  const T = s.leaf ? [124, 176, 230] : [120, 200, 150], top = blend(blend([14, 25, 38], T, .3), [108, 124, 140], stone), low = blend(blend([10, 19, 29], T, .13), [60, 73, 87], stone), fill = g.createLinearGradient(0, y, 0, y + h); fill.addColorStop(0, rgba(s.lost ? blend(top, FAIL, .3) : top, .96)); fill.addColorStop(1, rgba(s.lost ? blend(low, FAIL, .22) : low, .96));
  edge(0); g.fillStyle = fill; g.fill(); g.lineWidth = c.focus > .5 ? clamp(2.6 * k, 2, 4) : 1.2; g.strokeStyle = c.focus > .5 ? YELLOW : s.full || s.lost ? rgba(FAIL, .95) : rgba(blend(T, [214, 226, 236], stone), .62); g.stroke();
  if (fold) { g.beginPath(); g.moveTo(x + w - f, y); g.lineTo(x + w - f, y + f); g.lineTo(x + w, y + f); g.closePath(); g.fillStyle = rgba(blend(blend([20, 34, 50], T, .55), [196, 208, 219], stone)); g.fill(); g.stroke(); }
  /* free lines, as in a book. In a page above: free places for signposts, and a small mark where each way starts */
  if (s.leaf && !s.lost) {
    const cw = (w - 2 * api.U(s.side)) / s.cols, rh = api.V(s.rowH), spot = (i) => [x + api.U(s.side) + Math.floor(i / s.rows) * cw, y + api.V(.1) + (i % s.rows) * rh]; if (s.press && pad.hot === s.press) { const [a, b] = spot(s.keys.length); g.fillStyle = 'rgba(255,198,40,.2)'; g.fillRect(a, b, cw, rh); }
    g.strokeStyle = `rgba(190,212,234,${.2 + .12 * stone})`; g.lineWidth = 1; g.setLineDash([2.5 * k, 3.5 * k]); for (let i = s.keys.length; i < s.lines; i++) { const [a, b] = spot(i); g.beginPath(); g.moveTo(a + cw * .09, b + .78 * rh); g.lineTo(a + cw * .91, b + .78 * rh); g.stroke(); } g.setLineDash([]);
  }
  if (!s.leaf) { const step = api.U(s.sign + s.door), x0 = x + api.U(s.door), sw = api.U(s.sign); g.setLineDash([3 * k, 3 * k]); g.strokeStyle = 'rgba(180,220,196,.34)'; g.lineWidth = 1; for (let i = s.keys.length; i < s.slots; i++) g.strokeRect(x0 + i * step + 2 * k, y + h * .16, sw - 4 * k, h * .68); g.setLineDash([]); }
  /* too full: it begins to break in the middle, from both sides */
  if (s.full) { const q = clamp(((pad.time - (o.since ?? pad.time)) * 2.2), 0, 1) * .34 + (pad.calm ? .3 : .06); g.lineWidth = 1.8 * k; g.strokeStyle = 'rgba(255,255,255,.9)'; const cut = flat ? y + api.V(.1) + (h - api.V(s.foot + .1)) * (Math.floor(s.keys.length / 2) / s.keys.length) : 0, mid = x + w * (s.leaf ? .5 : .42); for (const side of [0, 1]) { g.beginPath(); if (flat) { const a = side ? x + w : x, b = side ? x + w * (1 - q) : x + w * q; g.moveTo(a, cut); for (let i = 1; i <= 5; i++) g.lineTo(lerp(a, b, i / 5), cut + JAG[i + side * 3] * 5 * k); } else { const a = side ? y + h : y, b = side ? y + h * (1 - q) : y + h * q; g.moveTo(mid, a); for (let i = 1; i <= 4; i++) g.lineTo(mid + JAG[i + side * 3] * 4 * k, lerp(a, b, i / 4)); } g.stroke(); } }
  g.restore();
}
/* from the gap between two signposts down to the page. On the way of a search it lights up, from the top to the bottom */
const at3 = (a, b, c, d, t) => { const q = 1 - t; return q * q * q * a + 3 * q * q * t * b + 3 * q * t * t * c + t * t * t * d; };
function branch(api, door) {
  const { g, pad, view } = api, it = door.it.door, child = pad.get('t', 'p' + it.child); if (!child) return; const a = Math.min(door.now.a, child.now.a) * (it.dim ? .28 : 1); if (a < .02) return; const k = clamp(pad.k, .7, 1.6), x1 = api.X(door.now.x), y1 = api.Y(door.now.y) - 2 * k, x2 = api.X(child.now.x) + api.U(child.now.w) / 2, y2 = api.Y(child.now.y), m = (y2 - y1) * .62;
  const line = () => { g.beginPath(); g.moveTo(x1, y1); g.bezierCurveTo(x1, y1 + m, x2, y2 - m, x2, y2); };
  g.save(); g.globalAlpha = a; g.lineCap = 'round'; for (const [w, c] of [[6.4, 'rgba(5,10,16,.8)'], [3.4, '#2C4358'], [1.3, 'rgba(158,196,232,.62)']]) { line(); g.lineWidth = w * k; g.strokeStyle = c; g.stroke(); }
  if (it.lit) {
    if (door.litAt === undefined) door.litAt = view.still ? -99 : pad.time + (view.quick && !view.walk ? 0 : (it.lit - 1) * (view.walk ? .1 : .34) + (view.asks ? .3 : 0)); const p = pad.calm ? 1 : clamp((pad.time - door.litAt) / (view.quick ? .15 : .36), 0, 1), long = Math.hypot(x2 - x1, y2 - y1) * 1.25 + 8;
    if (p > 0) { if (p < 1) g.setLineDash([long * p, long * 2]); line(); g.lineWidth = 3.4 * k; g.strokeStyle = YELLOW; g.stroke(); g.setLineDash([]); if (p >= 1) pad.current(line, .85, 1.8 * k, '255,250,226'); else pad.light('gold', at3(x1, x1, x2, x2, p), at3(y1, y1 + m, y2 - m, y2, p), 17 * k, .95); }
  } else door.litAt = undefined;
  g.fillStyle = it.lit ? YELLOW : 'rgba(190,232,206,.95)'; g.beginPath(); g.arc(x1, y1, clamp(3 * k, 2, 5), 0, 7); g.fill(); g.restore();
}
/* the question of the guest: a light from him to the first page */
function ask(api) {
  const { pad, view } = api, desk = pad.get('m', view.desk), root = pad.get('t', 'p0'); if (!view.asks || !desk || !root || view.still || pad.calm) return; const p = (pad.time - api.view.asksAt) / (view.quick ? .2 : .34); if (p < 0 || p > 1.25) return; const x1 = api.X(desk.now.x), y1 = api.Y(desk.now.y) - api.V(.55), x2 = api.X(root.now.x) + api.U(.35), y2 = api.Y(root.now.y) + api.V(Math.min(root.now.h, .7)) / 2;
  for (let i = 0; i < 7; i++) { const t = p - i * .05; if (t < 0 || t > 1) continue; pad.light('gold', lerp(x1, x2, t), lerp(y1, y2, t) - Math.sin(Math.PI * t) * 12 * pad.k, 14 * pad.k * (1 - i * .09), (1 - i / 7) * .9); }
}
/* each leaf knows the next one: a thread through their feet, from number to number. Where it leaves out a page, it hangs below it */
function thread(api, view) {
  const { g, pad } = api, k = clamp(pad.k, .7, 1.6), spot = (id) => { const o = pad.get('t', 'p' + id), n = pad.get('b', 'n' + id); return o && !o.gone && n ? { x: api.X(o.now.x), w: api.U(o.now.w), n1: api.X(n.now.x), n2: api.X(n.now.x) + api.U(n.now.w), y: api.Y(n.now.y) + api.V(n.now.h) / 2, low: api.Y(o.now.y) + api.V(o.now.h), a: o.now.a * (1 - .7 * (o.now.dim || 0)) } : null; };
  (view.chain || []).forEach(([a, b]) => {
    const p = spot(a), q = spot(b); if (!p || !q) return; const i = view.scan ? view.scan.findIndex(([c, d]) => c === a && d === b) : -1, far = q.x < p.x || q.x - p.x - p.w > p.w * .6, x1 = p.n2 + 1.5 * k, x2 = q.n1 - 5 * k, deep = p.low - p.y + 15 * k; g.save(); g.globalAlpha = Math.min(p.a, q.a); g.lineCap = 'round';
    const line = () => { g.beginPath(); g.moveTo(x1, p.y); if (!far) g.lineTo(x2, q.y); else g.bezierCurveTo(x1 + (x2 - x1) * .12, p.y + deep * 1.34, x2 - (x2 - x1) * .12, q.y + deep * 1.34, x2, q.y); };
    line(); g.lineWidth = 5 * k; g.strokeStyle = 'rgba(5,10,16,.7)'; g.stroke(); line(); g.lineWidth = 1.9 * k; g.strokeStyle = 'rgba(158,204,244,.9)'; g.stroke(); let gold = 0;
    if (i >= 0) { gold = view.still || pad.calm || (view.quick && i < view.scan.length - 1) ? 1 : clamp((pad.time - view.scanAt - (view.quick ? 0 : .5 + i * .42)) / (view.quick ? .3 : .4), 0, 1); if (gold > 0) { if (gold < 1) g.setLineDash([Math.abs(x2 - x1) * gold, 9999]); line(); g.lineWidth = 3.2 * k; g.strokeStyle = YELLOW; g.stroke(); g.setLineDash([]); if (gold >= 1) pad.current(line, .85, 1.7 * k, '255,250,226'); else pad.light('gold', lerp(x1, x2, gold), p.y, 15 * k, .95); } }
    const s = 4.6 * k; g.beginPath(); g.moveTo(x2 + s, q.y); g.lineTo(x2 - s * .7, q.y - s * .85); g.lineTo(x2 - s * .7, q.y + s * .85); g.closePath(); g.fillStyle = gold >= 1 ? YELLOW : 'rgba(186,220,250,1)'; g.fill(); g.restore();
  });
}
/* the floor of the file. A number belongs to its place, so it stays while a page is on its way. And the places that nobody needs (v3) */
function floor(api, view) {
  const { g, pad } = api, k = pad.k, size = clamp(api.fs * .9, 10.5, 15 * k);
  for (const q of view.places || []) {
    const x = api.X(q.x) + 2 * k, y = api.Y(q.y) + 3 * k, w = api.U(q.w) - 6 * k, h = api.V(q.h) - 5 * k; if (api.U(q.w) > 17) pad.words(String(q.id), x + w / 2, api.Y(q.y) + api.V(q.h) - 2 * k + size * 1.02, 600, size, SOFT, 'center'); if (!q.free) continue;
    g.save(); g.setLineDash([4 * k, 3 * k]); g.lineWidth = 1.5; g.strokeStyle = 'rgba(168,224,176,.9)'; g.fillStyle = 'rgba(120,200,150,.1)'; g.beginPath(); g.roundRect(x, y, w, h, 3 * k); g.fill(); g.stroke(); g.restore();
    const [text, z] = pad.fit('free', null, w - 2, clamp(12 * k, 10.6, 17), 700); if (text) pad.words(text, x + w / 2, y + h / 2 + z * .34, 700, z, '#CFF0D6', 'center');
  }
}

function under(api, own) {
  const { g, pad, view } = api, trays = pad.all('t'); if (view.power === 0 || own.dark > .01) { own.dark = lerp(own.dark, view.power === 0 ? 1 : 0, pad.calm ? 1 : .12); g.fillStyle = `rgba(3,7,12,${.5 * own.dark})`; g.fillRect(0, 0, pad.W, pad.H); }
  for (const o of trays) if (o.it.door) branch(api, o); for (const o of trays) if (o.it.sheet) sheet(api, o); thread(api, view);
}
/* small lines on the stones in the file, so that one sees how full a page is. And the strap with its seal around a packet */
function over(api, own) {
  const { g, pad, view } = api, k = pad.k; ask(api);
  for (const o of pad.all('b')) {
    const s = o.it.page; if (!s) continue; const a = o.now.a * (1 - .66 * (o.now.dim || 0)); if (a < .03) continue; const w = api.U(o.now.w), h = api.V(o.now.h), x = api.X(o.now.x), y = api.Y(o.now.y) - (o.now.up || 0) * .5 * api.V(1), m = Math.min(w, h) * .15, fw = w - m - 5 * k, fh = h - m; if (fw < 5) continue; g.save(); g.globalAlpha = a; const ink = o.now.solid > .5 ? rgba(INK, .82) : 'rgba(236,244,252,.9)';
    if (s.bad) { pad.cross(x + w / 2 - m / 2, y + h * .55, clamp(h * .24, 5, 13)); g.restore(); continue; }
    if (s.sign) { const n = Math.min(s.n, 6), q = fw / Math.max(n, 3); g.fillStyle = ink; for (let i = 0; i < n; i++) { const cx = x + 2.5 * k + (i + .5) * q - (n - Math.max(n, 3)) * q / 2, cy = y + m + fh * .5, r = Math.min(q * .3, fh * .16); g.beginPath(); g.moveTo(cx - r, cy - r); g.lineTo(cx + r * .5, cy - r); g.lineTo(cx + r * 1.2, cy); g.lineTo(cx + r * .5, cy + r); g.lineTo(cx - r, cy + r); g.closePath(); g.fill(); } }
    else { const n = Math.max(s.lines, 4), q = fh * .8 / n, y0 = y + m * .6 + fh * .13; for (let i = 0; i < s.lines; i++) { g.fillStyle = i < s.n ? ink : o.now.solid > .5 ? 'rgba(21,32,43,.14)' : 'rgba(236,244,252,.16)'; g.fillRect(x + fw * .14, y0 + i * q, fw * .8, Math.max(1.4, q * .56)); } }
    g.restore();
  }
  floor(api, view); ribbon(api, view.packet, own);
}
/* a packet in the log: a ribbon around its pages, and one seal for all of them. Half a packet has a torn ribbon */
function ribbon(api, p, own) {
  const { g, pad } = api, k = clamp(pad.k, .72, 1.7), l = p ? Array.from({ length: p.n }, (_, i) => pad.get('b', 'l' + p.name + i)).filter((o) => o && !o.gone && !o.tw.x) : []; if (!p || l.length < p.n) { own.at = undefined; return; }
  if (own.key !== p.name + p.seal || own.at === undefined) { own.key = p.name + p.seal; own.at = pad.time; } const t = pad.calm || api.view.still ? 1 : clamp((pad.time - own.at) / .3, 0, 1), a = l[0], b = l.at(-1), x1 = api.X(a.now.x) - 4 * k, x2 = api.X(b.now.x) + api.U(b.now.w) + 1 * k, y = api.Y(a.now.y) + api.V(a.now.h) * .55, H = 11 * k, mid = (x1 + x2) / 2, R = 13.5 * k, soft = p.seal === 'soft', broken = p.seal === 'broken', back = broken ? '#5A2A26' : soft ? '#24507E' : '#33475B', line = broken ? '#FF9A88' : soft ? '#8FC4FF' : '#E9EDF0';
  const band = (from, to) => { g.fillStyle = back; g.fillRect(from, y - H / 2, to - from, H); g.fillStyle = line; g.fillRect(from, y - H / 2, to - from, 1.5 * k); g.fillRect(from, y + H / 2 - 1.5 * k, to - from, 1.5 * k); };
  g.save(); g.globalAlpha = Math.min(a.now.a, b.now.a); if (broken) { band(x1, mid - R * .9); g.save(); g.translate(mid + R * .9, y); g.rotate(.3); g.translate(-(mid + R * .9), -y); band(mid + R * .9, mid + R * 1.9); g.restore(); } else band(lerp(mid, x1, t), lerp(mid, x2, t));
  const r = R * (t < 1 ? 1.7 - .7 * t : 1); g.fillStyle = 'rgba(5,10,16,.7)'; g.beginPath(); g.arc(mid, y, r + 2.4 * k, 0, 7); g.fill(); if (broken) pad.cross(mid, y, r); else pad.check(mid, y, r, soft ? '#8FC4FF' : '#F4F6F8', '#10202F'); g.restore();
}
/* the moment in which a page breaks: a white line along the crack, and splinters that fall out of it */
function flash(api, cracks) {
  const { g, pad } = api, k = pad.k; for (let i = cracks.length - 1; i >= 0; i--) {
    const c = cracks[i], t = pad.time - c.at, x = api.X(c.x), y = api.Y(c.y), w = api.U(c.w), h = api.V(c.h); if (t > .3 || t < 0) { cracks.splice(i, 1); continue; }
    if (!c.done) { c.done = true; pad.shatter(x, y - 3 * k, Math.max(w, 26 * k), Math.max(h, 8 * k), y + h + 90 * k); if (w > 40) pad.shatter(x + w * .2, y - 3 * k, w * .6, 8 * k, y + 90 * k); }
    g.save(); g.lineCap = g.lineJoin = 'round'; g.globalAlpha = 1 - t / .3; for (const [q, tone] of [[7, 'rgba(150,200,255,.4)'], [2.6, '#fff']]) { g.beginPath(); g.moveTo(x, y); jag(g, x, y, x + w, y + h, 5 * k); g.lineWidth = q * k; g.strokeStyle = tone; g.stroke(); } g.restore();
  }
}
/* The board, and three things it does not know: a sheet that starts as a piece of another one, a stone that is glass until it
   lands, and a line that turns to stone when its page has landed */
export function createBook(canvas, o = {}) {
  const cracks = [], seen = {}, own = { dark: 0 }, s = createStage(canvas, { ...o, under: (api) => under(api, own), over: (api) => { over(api, own); flash(api, cracks); } }), { pad } = s, was = s.set;
  const start = (t, now) => { pad.item('t', t.k, t, now); const o2 = pad.get('t', t.k); for (const f in now) { o2.now[f] = o2.to[f] = now[f]; delete o2.tw[f]; } }, pop = (t) => { const q = t - 1; return 1 + 2.1 * q * q * q + 1.1 * q * q; }, soft = (t) => 1 - (1 - t) ** 3;
  function set(next, how = {}) {
    const calm = how.instant || pad.calm, v = typeof next === 'function' ? next(s.room) : next, moving = !calm && !!s.view, old = moving ? new Set(pad.all('b').filter((b) => !b.gone).map((b) => b.key)) : null, breaks = [];
    if (moving) for (const t of v.trays) {
      const q = pad.get('t', t.k), src = t.from && t.from !== t.k ? pad.get('t', t.from) : null, c = src?.now; if (q && !q.gone) continue;
      if (c && t.sheet.leaf && t.sheet.cols < 2) { const l = t.sheet.keys.map((r, i) => pad.get('b', v.who(r, t.sheet.values[i]))).find((o2) => o2 && !o2.gone), y = l ? l.now.y - .1 : c.y + c.h * .4; start(t, { x: c.x, y, w: c.w, h: Math.max(.5, c.y + c.h - y), a: 1, dim: 0, off: c.off, focus: 0 }); breaks.push({ t, x: c.x, y, w: c.w, h: 0, from: src }); }
      else if (c) { const right = t.sheet.torn === 'start' || t.at[0] > c.x + c.w * .25, half = c.w * .5; start(t, { x: right ? c.x + half : c.x, y: c.y, w: half, h: c.h, a: 1, dim: 0, off: c.off, focus: 0 }); if (right) breaks.push({ t, x: c.x + half, y: c.y, w: 0, h: c.h, from: src }); }
      else if (t.drop) start(t, { x: t.at[0], y: t.at[1] - .9, w: t.size[0], h: t.size[1], a: 0, dim: 0, off: 0, focus: 0 });
    }
    const asks = v.asks, scan = v.scan ? v.scan.flat().join() : ''; if (asks !== seen.asks || !v.quick) { seen.asks = asks; seen.asksAt = pad.time; } if (scan !== seen.scan || !v.quick) { seen.scan = scan; seen.scanAt = pad.time; }
    was((room) => { const q = typeof next === 'function' ? next(room) : next; q.asksAt = seen.asksAt; q.scanAt = seen.scanAt; q.still = calm; return q; }, how);
    /* the old page of a place is there until the new one has landed on it */
    for (const b of v.bricks) { const q = b.under && pad.get('b', b.k); if (!q || q.sunk === b.under) continue; q.sunk = b.under; const x = moving ? pad.get('b', b.under)?.tw.x : null; if (x) q.tw.a = { a: 1, b: 0, t: x.t - x.ms, ms: 90, ease: (t) => t }; else { q.now.a = 0; delete q.tw.a; } }
    if (!moving) return; let longest = 0;
    if (v.quick) for (const o2 of pad.all('t')) for (const f of ['x', 'y', 'w', 'h']) if (o2.tw[f]?.t === 0) o2.tw[f].ms = 280;
    /* a crack: a white line for a moment, splinters, and then the halves fly apart */
    for (const q of breaks) {
      cracks.push({ ...q, at: pad.time }); const keys = new Set([q.t.k, q.from.key]), late = (o2) => { if (!o2) return; delete o2.tw.up; o2.now.up = 0; for (const f of ['x', 'y', 'w', 'h']) if (o2.tw[f]) Object.assign(o2.tw[f], { t: -70, ms: v.quick ? 200 : 520, ease: f === 'x' || f === 'y' ? pop : soft }); };
      for (const o2 of pad.all('t')) if (keys.has(o2.key)) { late(o2); for (const r of o2.it.sheet?.keys || []) late(pad.get('b', o2.it.sheet.leaf ? v.who(r, o2.it.sheet.values[o2.it.sheet.keys.indexOf(r)]) : 's' + r)); late(pad.get('b', 'n' + o2.key.slice(1))); }
    }
    for (const b of v.bricks) { const q = b.lag && b.focus && pad.get('b', b.k); if (q && q.tw.focus?.t === 0) q.tw.focus.t = -b.lag; }
    for (const b of v.bricks) { if (!b.land || old.has(b.k)) continue; const q = pad.get('b', b.k), run = q?.tw.x ? q.tw.x.ms - q.tw.x.t : 0; if (!q) continue; longest = Math.max(longest, run); q.now.solid = 0; q.tw.solid = { a: 0, b: 1, t: -run, ms: 120, ease: (t) => t }; q.now.flash = 0; q.tw.flash = { a: 1, b: 0, t: -run, ms: 460, ease: soft }; }
    for (const b of v.bricks) { const q = b.late && pad.get('b', b.k); if (!q?.tw.solid || b.land || q.tw.solid.t !== 0) continue; q.tw.solid.t = -longest; if (q.tw.flash) { q.now.flash = 0; q.tw.flash.t = -longest; } }
  }
  return Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(s), set: { value: set, writable: true, configurable: true, enumerable: true } });
}
