/* What stands where. The story and the traffic both describe one moment as a small object, and scene() turns it into a
   view for board.js and stage.js: left the clock or the ring, right the memory of the servers, under it the database.

   m = { version, servers: [names in the order of the columns], alive: Set, router, columns: Map name => [carts],
         who: the cart in the middle, on: Set of carts on the ring, show: { … what the step wants to be seen } } */
import { ALL, SERVERS } from './ring.js';
import { FAIL } from '../../ink.js';
import { TONES } from './stage.js';

export const ROWS = 16, short = (name) => name.replace('cache.', ''), tone = (name) => SERVERS.indexOf(name), commas = (n) => Math.round(n).toLocaleString('en-US'), name = (key) => key[0].toUpperCase() + key.slice(1);

/* the board is 7 units high, and as wide as the room allows. Everything on it is square */
export function plan({ W, H, k, narrow }) {
  const mx = narrow ? 8 : 18 * k, my = narrow ? 8 : 14 * k, w = Math.max(10.7, Math.min(16.5, 7 * (W - 2 * mx) / (H - 2 * my))), px = Math.min((W - 2 * mx) / w, (H - 2 * my) / 7), cx = narrow ? 3 : 3.12 + (w - 14) * .2;
  return { size: [w, 7], px, narrow, c: [cx, narrow ? 3.4 : 3.5], r: 2.22, band: .36, left: cx + (narrow ? 3.25 : 3.55), right: w - .08, top: .95, high: 3.95, bead: narrow ? .19 : .2 };
}

/* carts on the ring: one beside the other, and outwards where it is too tight */
const nests = new Map();
function nest(keys, router, p) { const id = p.narrow + keys.map((key) => router.h(key)).join(); let out = nests.get(id); if (out) return out; const gap = p.bead * 1.02 / (2 * Math.PI * (p.r + p.band / 2 + .16)), rows = [[], [], [], []]; out = new Map(); for (const key of [...keys].sort((a, b) => router.h(a) - router.h(b))) { const at = router.h(key) / ALL, l = rows.findIndex((r) => r.every((q) => Math.min(Math.abs(q - at), 1 - Math.abs(q - at)) >= gap)), row = l < 0 ? 3 : l; rows[row].push(at); out.set(key, [at, row]); } if (nests.size > 60) nests.clear(); nests.set(id, out); return out; }
export const place = (router, key) => router.h(key) / ALL;

/* the pieces of the ring: each mark has the places between the mark before it and itself. band 1: who has the copy */
const cut = new WeakMap();
export function pieces(router, two = false) {
  const m = router.marks, n = m.length, old = cut.get(m); if (old?.two === two) return old.out; const out = []; for (let i = 0; i < n; i++) { const to = m[i].pos / ALL, from = (m[(i + n - 1) % n].pos / ALL) - (i ? 0 : 1); out.push([m[i].node + m[i].pos, n === 1 ? to - 1 : from, to, tone(m[i].node), 0]); if (two) { let j = 1; while (j < n && m[(i + j) % n].node === m[i].node) j++; if (j < n) out.push(['c' + m[i].node + m[i].pos, from, to, tone(m[(i + j) % n].node), 1]); } } cut.set(m, { two, out }); return out;
}
export const clock = (nodes) => nodes.map((n, i) => ['hour' + i, i / nodes.length, (i + 1) / nodes.length, tone(n), 0]);

export function scene(m) {
  const { version, servers, alive, router, ring: now = router, columns, who = null, on = [], show = {} } = m;
  return (room) => {
    const p = plan(room), n = servers.length, cw = (p.right - p.left) / n, gap = Math.min(.12, cw * .1), [cx, cy] = p.c, wide = (cw - gap) * p.px, col = (i) => p.left + i * cw + gap / 2, trays = [], bricks = [], labels = [], marks = [], boxes = [], press = [];
    /* the carts on the ring */
    if (version && on.length) { const spots = nest(on, router, p); for (const [key, [at, row]] of spots) { const a = (at - .25) * 2 * Math.PI, rr = p.r + p.band / 2 + .15 + row * p.bead * 1.02, me = key === who, s = p.bead * (me ? 1.15 : .92), own = show.bare && !me ? '' : router.owner(key); bricks.push({ k: 'r:' + key, at: [cx + Math.cos(a) * rr - s / 2, cy + Math.sin(a) * rr - s / 2], size: [s, s], tone: show.hurt?.has(key) ? FAIL : own ? TONES[tone(own)] : undefined, focus: me, dim: show.dim && !show.dim.has(key), from: show.rise?.(key), press: show.press && !me ? 'cart:' + key : undefined, ms: show.ms }); if (me && show.flag !== false) marks.push({ k: 'flag', to: 'r:' + key, text: name(key), tone: 'gold', side: Math.abs(Math.cos(a)) > .5 ? (Math.cos(a) > 0 ? 'right' : 'left') : Math.sin(a) > 0 ? 'bottom' : 'top' }); } }
    /* the servers: a column of carts for each */
    servers.forEach((s, i) => {
      const up = alive.has(s), l = columns.get(s) || [], T = TONES[tone(s)], x = col(i); trays.push({ k: s, at: [x, p.top], size: [cw - gap, p.high], look: 'panel', slots: [2, ROWS], inset: .03, cells: false, tone: T, off: !up, dim: show.only && !show.only.includes(s), focus: show.look === s });
      labels.push({ k: 't' + s, at: [x + (cw - gap) / 2, p.top - .17], text: wide > 4.5 * Math.max(11, 13.5 * room.k) && !p.narrow ? s : short(s), size: 1, tone: up ? T : undefined, dim: !up }); if (show.press && up) press.push({ what: 'server:' + s, at: [x, p.top], size: [cw - gap, p.high] });
      let j = 0; for (const key of l) { const right = router.owners(key).includes(s), stale = show.stale?.has(key + s), at = j++; if (at >= 2 * ROWS) continue; const own = right || !up ? s : router.owner(key), isMe = key === who && show.me !== false; bricks.push({ k: `c:${key}@${s}`, on: s, i: (ROWS - 1 - (at >> 1)) * 2 + at % 2, text: p.narrow ? undefined : key, tone: show.hurt?.has(key) ? FAIL : TONES[tone(own || s)], solid: version === 3 && !stale && !show.hurt?.has(key) && (show.solid ? show.solid.has(key) : true), dim: stale || (show.dim && !show.dim.has(key)), focus: isMe && right && show.found !== false, tick: show.tick?.has(key + s), from: show.from?.(key, s), enter: show.enter, ms: show.ms }); }
      if (l.length > 2 * ROWS) labels.push({ k: 'more' + s, at: [x + (cw - gap) / 2, p.top + .3], text: `+${l.length - 2 * ROWS}`, plate: 'plain', size: .9 });
      if (show.counts && up) { const v = show.counts[s] ?? 0; labels.push({ k: 'n' + s, at: [x + (cw - gap) / 2, p.top + p.high + (p.narrow ? .52 : .48)], value: v, show: (v) => String(Math.round(v)), size: p.narrow ? 1.15 : 1.4, tone: show.much?.(s, v) ? 'fail' : undefined }); }
      if (!up && !p.narrow) labels.push({ k: 'x' + s, at: [x + (cw - gap) / 2, p.top + p.high * .5], text: show.gone || 'gone', plate: 'bad', size: .95 });
    });
    /* the database is the floor under all of them */
    const floor = 6.1; trays.push({ k: 'db', at: [p.left, floor], size: [p.right - p.left - (p.narrow ? .3 : .42), .1], look: 'shelf', name: p.narrow && show.dbTag ? '' : 'The database', sub: p.narrow || show.dbTag ? '' : 'slow, but it has every cart', side: 'front', dim: show.db === undefined && show.quiet }); boxes.push({ k: 'store', at: [p.right - (p.narrow ? .75 : .95), floor + .02], kind: 'db', size: p.narrow ? .5 : .46, act: show.db ? .9 : .15, hot: Math.min(1, (show.db || 0) / 24) }); if (show.dbTag) labels.push({ k: 'rush', at: [p.right - (p.narrow ? 1.35 : 1.75), floor + (p.narrow ? .47 : .42)], text: show.dbTag, plate: 'bad', align: 'right', size: .95 });
    /* the middle: who asks, their number, and what the version makes of it */
    if (who && !show.big) {
      const ask = show.number, tight = p.narrow && version === 0, low = show.loupe ? -.32 : tight ? -.32 : 0; boxes.push({ k: 'me', kind: 'person', at: [cx, cy - .42 + low], size: p.narrow ? .5 : .56, act: .4, tag: show.say ? [show.say, show.sad ? 'bad' : 'plain'] : undefined }); labels.push({ k: 'me', at: [cx, cy - .02 + low], text: m.label || name(who), size: 1.02 });
      if (ask) labels.push({ k: 'num', at: [cx, cy + (tight ? .38 : .36) + low], value: router.h(who), show: commas, mono: !tight, size: p.narrow ? 1 : 1.04 });
      if (show.rule) labels.push({ k: 'rule', at: [cx, cy + (tight ? .74 : .78) + low], text: show.rule, mono: true, size: 1.1 }); if (show.answer) labels.push({ k: 'ans', at: [cx, cy + (show.rule ? (tight ? 1.26 : 1.22) : .84) + low], text: show.answer, plate: show.sad ? 'bad' : 'plain', size: 1 });
    }
    if (show.big) { const [n, text] = show.big, bad = n > 0; labels.push({ k: 'big', at: [cx, cy + .28], value: n, show: (v) => String(Math.round(v)), size: p.narrow ? 3 : 4.2, tone: bad ? 'fail' : 'good' }, { k: 'big2', at: [cx, cy + .78], text, size: 1.05 }); }
    const ring = version === 0 ? (show.ring === false ? null : { clock: true, hours: now.nodes.length, arcs: clock(now.nodes), marks: [] }) : { arcs: show.bare ? [] : pieces(show.old || now, version === 3 && show.two !== false), marks: show.marks === false ? [] : now.marks.map((q) => [q.pos / ALL, short(q.node), tone(q.node)]), plates: true, lines: show.lines, bare: show.bare, zero: true, two: version === 3 && show.two !== false };
    if (ring) { ring.c = p.c; ring.r = p.r; ring.band = p.band; ring.trail = show.trail; }
    return { size: p.size, stretch: [1, 1], quick: !!show.quick, crash: show.crash, jolt: show.jolt, burst: show.burst, trays, bricks, boxes, labels, marks, ring: ring || { c: p.c, r: p.r, band: p.band, arcs: [], marks: [], clock: true, hours: 0, none: true }, walks: show.walks, press, loupe: show.loupe ? { ...show.loupe, at: [cx, cy + (p.narrow ? .5 : .46)], w: p.narrow ? 2.7 : 2.85 } : null };
  };
}

/* the marks after one cart, for the magnifying glass: `count` of them, and a bit to the left */
export function glass(router, key, count, owners = []) {
  const n = router.marks.length, i = router.next(key), at = place(router, key), list = [], had = new Set(); for (let j = 0; j < count; j++) { const m = router.marks[(i + j) % n], turn = i + j >= n ? 1 : 0, skip = had.has(m.node) || !owners.includes(m.node); had.add(m.node); list.push([m.pos / ALL + turn, short(m.node), tone(m.node), skip]); }
  const far = list.at(-1)[0], left = (far - at) * .16; return { pos: at, from: at - left, to: far + left * .5, marks: list, end: tone(router.marks[(i + count) % n].node) };
}
