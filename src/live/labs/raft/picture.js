/* How the five servers look: each one stands on top of its own list, and the list is a pile of bricks. Row 3 of one pile is
   place 3 in the list, so the same row in all piles is the same place. A brick is glass while the server does not know that
   it is safe, and stone from then on. Colour is the term: of a brick the one it was written in, of a message the one it was
   sent in, of a crown the one its leader was elected in. The line says up to where the list is safe: it is yellow while it
   rises. Customers stand in the row of their booking.
   One function makes the picture out of a cluster (raft.js), for the story and for the live traffic. */
import { createStage as board, tone } from '../../board.js';
import { BLOOD, EASE, FAIL, INK, PAPER, PINK, YELLOW, blend, clamp, lerp, rgba } from '../../ink.js';
import { APPEND, APPENDED, ASKS, CANDIDATE, ELECTION, INSTALL, LEADER, VOTE } from './raft.js';

export const NAMES = ['', 'A', 'B', 'C', 'D', 'E'], SEATS = 24;
const HUES = [0, 1, 2, 3, 5]; export const hue = (term) => (term ? HUES[(term - 1) % HUES.length] : 'plain');
/* how many rows a list may show: three in v0, seven where lists grow. Fewer rows leave more room for the servers */
const WIDE = { size: [14.6, 7], left: 2.1, pitch: 2, w: 1.6, gap: .7, 3: { ground: 6.1, h: .74, head: 2.86, big: 1.06 }, 5: { ground: 6.2, h: .6, head: 2.2, big: .92 }, 7: { ground: 6.32, h: .5, head: 1.62, big: .78 } };
const SMALL = { size: [8, 6], left: 1.06, pitch: 1.2, w: 1.1, gap: .36, 3: { ground: 5.2, h: .74, head: 2.3, big: .8 }, 5: { ground: 5.35, h: .62, head: 1.62, big: .78 }, 7: { ground: 5.42, h: .56, head: 1.32, big: .72 } };
const geo = (narrow, rows) => { const g = narrow ? SMALL : WIDE; return { ...g, ...g[rows], rows: narrow ? Math.min(rows, 5) : rows }; };
/* a brick in words: "7 Ana", "7 free", or the first entry of a new leader, which has no command */
export const words = (e) => { if (!e.cmd) return [`term ${e.term}`, `t${e.term}`]; const [what, seat, who] = e.cmd.split(' '); return what === 'DEL' ? [`${seat} free`, seat] : [`${seat} ${who}`, seat]; };
export const ident = (e) => (e.id ? `e${e.id}` : `t${e.term}`);
/* about how wide a word is, in letters of its size */
const wide = (t) => [...t].reduce((n, x) => n + (/[ il.,:]/.test(x) ? .3 : /[mwMW]/.test(x) ? .95 : /[A-Z?]/.test(x) ? .74 : .6), 0);
const night = (c) => tone(c).map((v) => v * .3), sides = (islands, id) => islands.findIndex((l) => l.includes(id));

/* what a server has: from its memory, or from its disk when it is off */
export function list(c, id) { const s = c.servers[id]; if (s) return { base: s.snapshot.index, log: s.log, safe: s.committed, plan: s.snapshot.data }; const d = c.version > 1 ? c.disks[id] : null; return d ? { base: d.snapshot.index, log: d.log, safe: c.knew[id] ?? 0, plan: d.snapshot.data, off: true } : { base: 0, log: [null], safe: 0, off: true }; }
export const lastOf = (c, id) => { const l = list(c, id); return l.base + l.log.length - 1; };

/* o: { rows, first, quick, part, islands, people, tags, letters, count, mark, chain, zones, rise, from, melt, hurt, focus, clocks, crash, jolt, burst, join }
   first: the lowest row that is seen     part: 0..1 of the running millisecond     islands: [[1, 2], [3, 4, 5]] when the cable is cut     rise: where the line was before this step
   people: { k, row, side, name, say: [words, tone, short], above: words above the head }     tags: { 2: [words, tone] } above a server     letters: messages that fly in this step
   melt: { 2: its list before } for a server that melts entries in this step     chain: bricks that are counted, with count: [brick, words] above one of them     mark: the same without a chain     zones: [first server, last one, words, tone] */
export function picture(c, { W, k: K, narrow }, o = {}) {
  const G = geo(narrow, o.rows || 7), islands = o.islands || [c.ids], order = islands.flat(), apart = islands.length > 1, part = o.part ?? 0;
  const X = (id) => G.left + G.pitch * (order.indexOf(id) + .5) + (apart ? (sides(islands, id) ? .5 : -.5) * G.gap : 0), crack = apart ? G.left + G.pitch * islands[0].length : null, right = X(order.at(-1)) + G.pitch * .5;
  const lists = c.ids.map((id) => list(c, id)), top = Math.max(1, ...lists.map((l) => l.base + l.log.length - 1)), block = Math.max(...lists.map((l) => l.base)), first = o.first ? Math.max(o.first, top - G.rows + 1) : Math.max(1, block - 1, top - G.rows + (block ? 1 : 2)), Y = (i) => G.ground - (i - first + 1) * G.h;
  const boxes = [], bricks = [], lights = [], trays = [], labels = [], links = [], marks = [], has = new Set();
  for (const id of c.ids) {
    const s = c.servers[id], l = lists[id - 1], x = X(id), lead = s?.role === LEADER, asks = s?.role === CANDIDATE, color = (e) => (l.off ? night(hue(e.term)) : hue(e.term));
    boxes.push({ k: `s${id}`, at: [x, G.head], size: G.big, name: narrow ? NAMES[id] : `Server ${NAMES[id]}`, sub: !s ? 'no power' : o.clocks ? `${s.clock}${narrow ? '' : ' ms'}` : `term ${s.term}`, keep: o.clocks, off: !s, act: s ? .3 : 0, ring: s && !lead ? clamp((s.clock - part) / ELECTION[1], 0, 1) : 0, ringTone: s ? (s.role !== LEADER && s.clock < 30 ? 'fail' : hue(s.term)) : 'plain', fill: lead ? 1 : 0, crown: lead ? hue(s.term) : undefined, tag: o.tags && id in o.tags ? o.tags[id] : asks ? [`${s.votes.size} of ${c.n}`, 'gold'] : undefined, focus: o.focus === id, press: `s${id}`, room: G.pitch * .95 });
    trays.push({ k: `f${id}`, at: [x - G.w / 2 - .05, G.ground - .3], size: [G.w + .1, .3], look: 'shelf', off: !s, tone: c.version > 1 ? 'back' : 'ask', disk: c.version > 1 });
    const row = (l, e, i, cover) => { const k = `${ident(e)}@${id}`, [text, short] = words(e); has.add(k); bricks.push({ k, at: [x - G.w / 2, Y(i)], size: [G.w, G.h], text, short, tone: color(e), solid: l.off || (i <= l.safe && c.version > 0), from: o.from?.[k], enter: 'drop', hurt: o.hurt?.includes(k), focus: o.focus === k, ms: o.quick ? 200 : undefined, cover }); };
    /* a block reaches from the floor to its last entry. When the whole list ends below the window, a low one says how long it is */
    const slab = (l, hot, cover) => { const last = l.base + l.log.length - 1; if (l.base < first && last >= first) return; const stump = l.base < first, y = stump ? G.ground - G.h * .6 : Y(l.base), k = `p${l.base}@${id}`, low = stump || l.base === first; has.add(k); bricks.push({ k, at: [x - G.w / 2, y], size: [G.w, G.ground - y], plan: low ? undefined : l.plan, text: low ? `1 to ${stump ? last : l.base}` : undefined, short: `1-${stump ? last : l.base}`, upto: l.base, tone: l.off ? night('plain') : 'plain', solid: true, ms: o.quick ? 260 : hot ? 820 : undefined, hot, up: hot ? .001 : undefined, cover, from: o.from?.[k] }); };
    /* what melts stays there until the block has come down over it */
    const old = o.melt?.[id], melted = `p${l.base}@${id}`; if (old) { if (old.base) slab(old, false, melted); old.log.forEach((e, j) => j && old.base + j >= first && old.base + j <= l.base && row(old, e, old.base + j, melted)); }
    l.log.forEach((e, j) => j && l.base + j >= first && row(l, e, l.base + j)); if (l.base) slab(l, !!old);
    else if (l.log.length > 1 && l.log.length - 1 < first) { const e = l.log.at(-1), k = `${ident(e)}@${id}`; has.add(k); bricks.push({ k, at: [x - G.w / 2, G.ground - G.h * .6], size: [G.w, G.h * .6], tone: color(e), solid: true, text: `1 to ${l.log.length - 1}`, short: `1-${l.log.length - 1}` }); }
  }
  /* messages. News for a list flies from pile to pile in its own row, and so does the answer. Everything else runs along the cable */
  const light = (f, y, t, no, more) => { const a = X(f.from), b = X(f.to), end = f.cut && apart ? crack : f.lost ? b - Math.sign(b - a) * G.pitch * .42 : b; lights.push({ k: f.no, a: [a, y], b: [end, y], t: t === null ? undefined : clamp(t * (b - a) / (end - a), 0, 1), tone: no ? 'fail' : hue(f.term), lost: f.lost, to: `s${f.to}`, ...more }); };
  const show = (f, t, more) => {
    if (f.kind === APPEND && f.entries?.length) return light(f, Y(f.prevIndex + 1) + G.h / 2, t, false, { ...more, text: words(f.entries[0])[narrow ? 1 : 0], brick: [G.w, G.h] });
    if (f.kind === APPENDED && !f.yes) return light(f, Y(Math.max(first, f.index + 1)) + G.h / 2, t, true, more); if (f.kind === APPENDED) { if (f.fresh && f.index >= first) light(f, Y(f.index) + G.h * (t === null ? .5 : .16), t, false, { ...more, small: t !== null }); return; }
    light(f, G.head, t, f.kind === VOTE && !f.yes, more);
  };
  /* what is lost breaks. At a cut only the copy for the nearest server does, the others go out */
  const broke = []; for (const f of o.quick ? c.flying : []) {
    const t = clamp((c.now + part - f.sent) / (f.arrives - f.sent), 0, 1), a = X(f.from), b = X(f.to), news = f.kind === INSTALL ? [[null, f.snapshot.index]] : f.kind === APPEND && f.entries ? f.entries.map((e, j) => [e, f.prevIndex + 1 + j]) : [];
    if (!news.length) { show(f, t); continue; } const x = a + (b - a) * t; if (f.lost && (f.cut && apart ? (x - crack) * (a - crack) < 0 : t > .8)) { if (!f.cut || !apart || f.to === (sides(islands, f.from) ? islands[0].at(-1) : islands[1][0])) for (const [e, i] of news) broke.push(e ? `${ident(e)}@${f.to}` : `p${i}@${f.to}`); continue; }
    for (const [e, i] of news) { const k = e ? `${ident(e)}@${f.to}` : `p${i}@${f.to}`; if (has.has(k) || i < first) continue; has.add(k); const [text, short] = e ? words(e) : []; bricks.push({ k, at: [x - G.w / 2, Y(i)], size: [G.w, e ? G.h : G.ground - Y(i)], text, short, plan: e ? undefined : f.snapshot.data, upto: i, tone: e ? hue(e.term) : 'plain', solid: !e, up: Math.sin(Math.PI * t) * 1.05, ms: 1 }); }
  }
  for (const f of o.letters || []) show(f, null, { wait: f.wait, ms: f.ms });
  /* customers, in the row of their booking: at the left, or at the right when they stand on the other side. Name, then what they heard. With high rows that is two lines */
  const em = Math.max(11.2, 13.5 * K) / ((W - 36 * K) / G.size[0]), two = G.rows < 7 && !narrow;       // the size of the letters, in units of the board
  for (const p of o.people || []) {
    if (p.row < first) continue; const y = Y(p.row) + G.h, side = !!p.side, x = side ? right + (narrow ? .34 : 1.82) : narrow ? .22 : apart ? .22 : .36, said = p.say && (narrow ? p.say[2] ?? p.say[0] : p.say[0]), d = side ? -1 : 1, text = x + d * (narrow ? .19 : two ? .32 : .27), low = y - G.h * .3, say = (at, t, align) => labels.push({ k: `o${p.k}`, at, text: t, plate: p.say[1] || 'plain', size: two ? .92 : .84, align }), name = (at, align) => labels.push({ k: `n${p.k}`, at, text: p.name, size: two ? 1 : .9, align });
    boxes.push({ k: p.k, kind: 'person', at: [x, y - .05], size: G.h * (narrow ? .74 : .92), off: false, act: 0, still: true }); const align = side ? 'right' : 'left'; if (!said) continue;
    if (narrow) side ? say([x + .2, y - G.h * 1.1], said, 'right') : say([text, low], said, 'left'); else if (two) { name([text, y - G.h * .56], align); say([text, y - G.h * .12], said, align); } else if (p.above) say([x + .26, y - G.h * 1.3], `${p.name}: ${said}`, 'right');
    else if (side) { say([text, low], said, 'right'); name([text - (wide(said) + .95) * .84 * em - .07, low], 'right'); } else { name([text, low], 'left'); say([text + wide(p.name) * .9 * em + .07, low], said, 'left'); }
  }
  for (const [k, m] of [['count', o.count], ['mark', o.mark]]) if (m) marks.push({ k, to: m[0], text: m[1], tone: m[2] || 'gold', side: 'top' });
  /* on a phone the servers stand in the way of the second name, so it goes below */
  for (const [a, b, name, tone] of o.zones || []) { const low = narrow && a > 1; trays.push({ k: `z${a}`, at: [X(a) - G.pitch * .49, a > 1 ? .62 : .2], size: [X(b) - X(a) + G.pitch * .98, G.ground + .35 - (a > 1 ? .8 : .2)], look: 'zone', name: low ? undefined : name, tone }); if (low) labels.push({ k: `zn${a}`, at: [X(b) + G.pitch * .45, G.ground + .52], text: name, align: 'right', size: .94 }); }
  if (o.chain) o.chain.slice(1).forEach((k, i) => links.push({ k: `chain${i}`, from: o.chain[i], to: k, tone: 'gold', plain: true, bend: .01 }));
  /* the safe part of the list ends here. When the cable is cut, each side has its own line */
  const lines = (c.version ? islands : []).map((isle, n) => ({ k: n === islands.length - 1 ? 'safe' : 'safe2', ids: isle.filter((id) => c.servers[id]), all: isle, safe: Math.max(0, ...isle.map((id) => lists[id - 1].safe)) })).filter((l) => l.ids.length); for (const l of lines) labels.push({ k: l.k, at: [X(l.all.at(-1)) + G.pitch * .47, G.ground - Math.max(0, l.safe - first + 1) * G.h], text: '' });
  return { size: G.size, quick: !!o.quick, boxes, trays, bricks, links, labels, marks, arc: o.melt ? false : undefined, crash: o.quick ? broke.filter((k) => !has.has(k)) : o.crash, jolt: o.jolt, burst: o.burst, lab: { G, islands, crack, lights, lines, rise: o.rise, empty: top < 2 && lists.every((l) => l.log.length < 2), join: o.join, inside: narrow && (o.people || []).some((p) => p.side) } };
}

/* ---------- drawn for this lab alone ---------- */
const CROWN = [[-13, 0], [-15, -13], [-7, -7], [0, -17], [7, -7], [15, -13], [13, 0]], glows = new Map();
/* a soft round light in any colour */
function glow(t) { if (!glows.has(t)) { const c = tone(t), s = document.createElement('canvas'); s.width = s.height = 64; const g = s.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, rgba(blend(c, [255, 255, 255], .6))); r.addColorStop(.2, rgba(c, .92)); r.addColorStop(.45, rgba(c, .3)); r.addColorStop(1, rgba(c, 0)); g.fillStyle = r; g.fillRect(0, 0, 64, 64); glows.set(t, s); } return glows.get(t); }
function under(api) {
  const { g, pad, X, Y, U, view } = api, L = view.lab; if (!L) return; const { G } = L, k = pad.k, y = Y(G.head), at = (id) => X(pad.get('m', `s${id}`)?.now.x ?? 0);
  /* one cable behind all servers. When it is cut, the ends hang down and the ground is torn */
  g.lineCap = 'round'; L.islands.forEach((isle, n) => {
    const a = at(isle[0]), b = at(isle.at(-1)), d = 16 * k, r = U(G.pitch) * .36, line = () => { g.beginPath(); if (n) { g.moveTo(a - r - d * .4, y + d * 1.5); g.quadraticCurveTo(a - r - d * .1, y, a - r + d * .6, y); } else g.moveTo(a, y); g.lineTo(L.crack === null || n ? b : b + r - d * .6, y); if (L.crack !== null && !n) g.quadraticCurveTo(b + r + d * .1, y, b + r + d * .4, y + d * 1.5); };
    for (const [w, c] of [[7, 'rgba(5,10,15,.9)'], [3.4, '#2A4156'], [1.2, 'rgba(140,180,220,.5)']]) { line(); g.lineWidth = w * k; g.strokeStyle = c; g.stroke(); }
  }); g.lineCap = 'butt';
  if (L.crack !== null) { const x = X(L.crack), h = pad.H, zig = (s) => { for (let i = 0, n = 13; i <= n; i++) { const q = s > 0 ? i : n - i, yy = h * (.04 + .92 * q / n), w = (2.5 + 5 * Math.abs(Math.sin(q * 1.7))) * k * (q === 0 || q === n ? 0 : 1); g.lineTo(x + (q % 2 ? 9 : -9) * k + s * w, yy); } }; g.beginPath(); zig(1); zig(-1); g.closePath(); g.fillStyle = 'rgba(3,6,10,.96)'; g.fill(); g.lineWidth = 1.2; g.strokeStyle = rgba(FAIL, .6); g.stroke(); }
  /* the floors of the customers, and the clocks: a dial around each server that runs empty */
  for (const o of pad.all('m')) { const c = o.now; if (o.it.still) { g.fillStyle = `rgba(150,184,218,${.25 * c.a})`; g.fillRect(X(c.x) - 14 * k, Y(c.y) + 2 * k, (pad.narrow ? 38 : 96) * k * (c.x > G.size[0] / 2 ? -1 : 1) + (c.x > G.size[0] / 2 ? 28 * k : 0), 1.2); } else if (c.ring > .004) { const s = Math.min(U(1), api.V(1) * 1.08) * 2 / 104 * c.size, r = 47 * s, q = 30 * s, a = Math.PI / 2, b = a + Math.PI * 2 * c.ring; g.beginPath(); g.ellipse(X(c.x), Y(c.y), r, r / 2, 0, a, b); g.ellipse(X(c.x), Y(c.y), q, q / 2, 0, b, a, true); g.closePath(); g.fillStyle = rgba(tone(c.ring < .1 ? 'fail' : o.it.ringTone), .5 * c.a * (1 - c.off)); g.fill(); } }
  /* bricks that fly are above the others, and so is a block that comes down. What it has covered is gone */
  for (const o of pad.all('b')) if (o.it.up !== undefined && !o.gone) o.now.up = o.it.up; else if (o.now.up && !o.tw.up) o.now.up = 0;
  for (const o of pad.all('b')) if (o.it.cover && !o.gone) { const c = pad.get('b', o.it.cover); if (c && !c.tw.h) o.now.a = 0; }
}
/* a brick that will not arrive. It looks like the others until it turns red */
function glass({ g, pad, fs }, x, y, w, h, t, text, red) {
  const d = clamp(Math.min(w, h) * .15, 1.5, 8 * pad.k), e = d / 1.74, f = w - d, face = (q, ...at) => { pad.path(...at); g.fillStyle = rgba(blend(blend([8, 16, 26], t, q), FAIL, red)); g.fill(); };
  face(.5, [x, y + e], [x + f, y + e], [x + f, y + h], [x, y + h]); face(.28, [x + f, y + e], [x + w, y], [x + w, y + h - e], [x + f, y + h]); face(.9, [x, y + e], [x + f, y + e], [x + w, y], [x + d, y]);
  const z = clamp((h - e) * .5, 10.5, 19 * pad.k); pad.font(700, z); g.textAlign = 'center'; g.lineJoin = 'round'; g.lineWidth = z * .17; g.strokeStyle = 'rgba(6,11,17,.6)'; g.strokeText(text, x + f / 2, y + e + (h - e) / 2 + z * .36); g.fillStyle = '#fff'; g.fillText(text, x + f / 2, y + e + (h - e) / 2 + z * .36);
}
/* messages: a light with a tail, in the colour of the term. In a story it flies once, in live traffic the cluster says where it is */
function lamps(api, L) {
  const { g, pad, X, Y, U, V, fs, plate } = api;
  L.at ??= pad.time; const dead = (pad.dead ||= new Set()), k = clamp(pad.k, .7, 1.5);
  for (const l of L.lights) {
    const p = l.t ?? (pad.calm ? (l.lost ? .9 : .6) : EASE.ride(clamp(((pad.time - L.at) * 1000 - (l.wait || 0)) / (l.ms || 720), 0, 1))), at = (t) => [X(lerp(l.a[0], l.b[0], t)), Y(l.a[1])]; if (p <= 0) continue; const [x, y] = at(p);
    const w = l.brick && U(l.brick[0]) - 3, h = l.brick && V(l.brick[1]) - 3, z = l.brick ? y - h / 2 - Math.sin(Math.PI * p) * V(.5) : 0;
    if (p > .97 && !dead.has(l.k)) { dead.add(l.k); if (l.brick) pad.shatter(x - w / 2, z, w, h, y + h * 2.2); else if (l.lost) pad.burst(x, y, 7); else { const b = pad.get('m', l.to); if (b) b.beat = pad.time; } } if (p >= 1) continue; if (l.brick) { glass(api, x - w / 2, z, w, h, tone(l.tone), l.text, clamp((p - .6) * 3, 0, .8)); continue; }
    g.save(); g.globalCompositeOperation = 'lighter'; for (let i = 0; i < 8; i++) { const t = p - i * .026; if (t < 0) break; const [u, v] = at(t), r = (l.small ? 9.5 : 14.5) * k * (1 - i * .09); g.globalAlpha = (1 - i / 8) * .95; g.drawImage(glow(l.lost && p > .8 ? 'fail' : l.tone), u - r, v - r, r * 2, r * 2); } g.restore();
    if (l.text) plate(l.text, x, y - 15 * k, fs * .94, l.lost && p > .8 ? PINK : '#24313E', l.lost && p > .8 ? BLOOD : '#E3E8EC');
  }
}
/* a snapshot is the seat plan: the taken seats are dark. On a tall block there is room to say what is inside */
function plan({ g, pad, where, fs }, o) {
  const r = where(o.key), c = o.it.cover && where(o.it.cover), low = c ? c.y + c.h : 0, n = 6, m = SEATS / n, k = pad.k, d = clamp(Math.min(r.w, r.h) * .15, 1.5, 8 * k), w = r.w - d - 9 * k, h = Math.min(r.h - d - 6 * k, w * .72), cw = w / n, ch = h / m, tall = r.h - d - h > fs * 2.6, x0 = r.x + 4.5 * k, y0 = r.y + d + (tall ? (r.h - d - h) * .36 : (r.h - d - h) / 2);
  if (o.it.hot && o.tw.h) { const e = r.y + r.h, q = 11 * k; g.save(); g.globalCompositeOperation = 'lighter'; g.drawImage(glow('plain'), r.x - q, e - q, r.w + 2 * q, 2 * q); g.restore(); g.fillStyle = '#fff'; g.fillRect(r.x, e - 1.5, r.w - d * .4, 2.4); }
  if (ch < 3) return; g.globalAlpha = o.now.a;
  for (let i = 0; i < SEATS; i++) { const x = x0 + (i % n) * cw + 1, y = y0 + Math.floor(i / n) * ch + 1; if (y < low) continue; g.beginPath(); g.roundRect(x, y, cw - 3, ch - 2.5, 2); if (o.it.plan.has(String(i + 1))) { g.fillStyle = '#2F4559'; g.fill(); } else { g.lineWidth = 1; g.strokeStyle = 'rgba(21,32,43,.38)'; g.stroke(); } }
  if (tall && o.it.upto) { pad.font(700, fs); g.fillStyle = INK; g.textAlign = 'center'; const t = `1 to ${o.it.upto}`; g.fillText(g.measureText(t).width > r.w - d - 3 ? `1-${o.it.upto}` : t, x0 + w / 2 - 1, y0 + h + fs * 1.35); } g.globalAlpha = 1;
}
function over(api) {
  const { g, pad, X, Y, view, plate, fs } = api, L = view.lab; if (!L) return; const k = pad.k;
  /* the crown of a leader falls on its head. Its colour is the term */
  for (const o of pad.all('m')) {
    const c = o.now; if (o.it.crown !== undefined) o.hue = o.it.crown; if (!(c.fill > .01) || o.hue === undefined) continue; const r = api.where(o.key), s = clamp(k * 1.12, .85, 1.7);
    g.save(); g.globalAlpha = clamp(c.fill * 2, 0, 1) * c.a; g.translate(X(c.x), r.y - 4 * k - (1 - c.fill) * 36 * k); g.scale(s, s); g.beginPath(); CROWN.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = 'rgba(6,11,17,.9)'; g.stroke(); g.fillStyle = rgba(tone(o.hue)); g.fill(); g.fillStyle = 'rgba(255,255,255,.6)'; g.fillRect(-13, -3.6, 26, 1.6); g.restore();
  }
  for (const o of pad.all('b')) if (o.it.plan) plan(api, o);
  /* the line rises in yellow, and is white when nothing happens */
  for (const l of L.lines) {
    const o = pad.get('c', l.k), a = pad.get('m', `s${l.all[0]}`); if (!o || !a) continue; if (o.level !== undefined && o.to.y < o.level - .01) o.rose = pad.time; o.level = o.to.y; const hot = view.quick ? clamp(1.6 - (pad.time - (o.rose ?? -9)) * 1.5, 0, 1) : l.safe > (L.rise ?? 99) ? 1 : 0;
    const y = Y(o.now.y), x = X(a.now.x - L.G.pitch * .47), b = X(o.now.x), none = l.safe < 1, c = none ? PINK : hot > .5 ? YELLOW : PAPER, w = 2 + hot; g.fillStyle = 'rgba(6,11,17,.55)'; g.fillRect(x, y - w / 2 - 1, b - x, w + 2); g.fillStyle = c; g.fillRect(x, y - w / 2, b - x, w);
    if (l.k === 'safe') { const inner = pad.narrow && (none || L.inside); plate(!none ? 'safe' : L.empty ? 'nothing is safe' : 'not known yet', b + 2 * k, y + (!inner || L.empty ? 0 : none ? 1 : -.85) * fs, fs, c, none ? BLOOD : INK, inner ? 1 : 0); }
  }
  lamps(api, L);
  if (L.crack !== null) { const x = X(L.crack), y = Y(L.G.head); pad.cross(x, y, 10 * k); if (L.join) { pad.hit('join', x - 14 * k, y - 14 * k, 28 * k, 28 * k); if (pad.hot === 'join') { g.lineWidth = 2; g.strokeStyle = PAPER; g.beginPath(); g.arc(x, y, 14 * k, 0, 7); g.stroke(); } } }
}
/* some steps have two pictures: first the messages fly over the last one (view.lead), and then comes what they change */
export function createStage(canvas, o) {
  let next = null; const stage = board(canvas, { ...o, over, under(api) { if (next && api.pad.time >= next.at) { const { view, how } = next; next = null; show(view, how); } under(api); } }), show = stage.set, still = Object.getOwnPropertyDescriptor(stage, 'still').get;
  stage.set = (view, how = {}) => { next = null; if (!view.lead || how.instant || o?.calm) return show(view, how); show(view.lead, how); next = { at: stage.pad.time + view.lead.ms / 1000, view, how }; };
  return Object.defineProperty(stage, 'still', { get: () => !next && still() });
}
