/* What this lab looks like. The words of a text stand in a row. A word that looks back gets streams from the words before
   it, each as wide as its share: the streams of one look always fill the same width, because softmax makes shares that add
   up to 1. What has landed stays on the word as a stripe: how much it took from each friend. A second floor holds the same words
   after the first block. The colours belong to the friends, so a word wears the colour of a friend only after it has looked.
     scene({...}) => (room) => view     a picture for the board (../../board.js), for the story and for live traffic
   Drawn here and nowhere else: streams, the stripes, the bars of the scores, the cover over the rest of the text, the lines on which a
   word goes up to the next floor. */
import { createStage as board, tone as colour } from '../../board.js';
import { PAPER, blend, clamp, rgba } from '../../ink.js';
import { isName, isThing } from './cafe.js';

const PLAIN = [150, 178, 206], NIGHT = [8, 16, 26], WHITE = [255, 255, 255];

/* ---------- where things stand, in units of the board ---------- */
const ROOMS = {
  wide: { size: [14, 7.2], left: .35, right: 10.7, h: .96, one: 5.34, low: 5.5, high: 2.56, side: [11.05, 2.75], top: 1, bar: .47, ask: .9 },
  slim: { size: [7, 4.85], left: .04, right: 6.96, h: .58, one: 4.12, low: 4.12, high: 2.28, side: [.1, 6.8], top: .1, bar: .36, ask: .4 },
};
export const roomOf = (room) => (room.narrow ? ROOMS.slim : ROOMS.wide);
/* how wide the words are in the letters of the page, at a size of 10.5 pixels */
const WIDE = { ana: 19.5, ben: 19.8, cem: 22.8, dia: 16.1, eli: 12.5, fay: 16.1, gus: 19.3, hal: 16.1, tea: 17, milk: 22.3, soup: 26, cake: 25.5, rice: 20.2, fish: 19.4, pie: 16.2, jam: 19.3, for: 14.6, who: 22.3, gets: 23.3, '?': 6.4, '.': 3.3 };
/** The left edge and the width of every word, and of the empty place behind them. A word is as wide as its letters. When
    there is no room for all, the oldest words become thin slices, and a full stop is one from the start */
export function places(row, room, gap = 1) {
  const L = roomOf(room), k = room.k, one = Math.min((room.W - (room.narrow ? 16 : 36 * k)) / L.size[0], (room.H - (room.narrow ? 16 : 28 * k)) / L.size[1] * 1.8), all = (L.right - L.left) * one, size = clamp(L.h * (room.H - (room.narrow ? 16 : 28 * k)) / L.size[1] * .46, 11.2, 25 * k);
  const list = [...row.map((w) => w.text), ...Array(+gap).fill('')], thin = room.narrow ? 7 : 11 * k, need = (t, z) => (t === '.' ? thin : t === '' && room.narrow ? 14 : Math.max(t === '?' ? L.ask * one : 0, ((WIDE[t] ?? 23) * z / 10.5 + 5 * Math.min(1.4, k) + (room.narrow ? 2 : .6)) / (room.narrow ? .84 : .79))), sum = (z) => list.reduce((s, t) => s + need(t, z), 0);
  let z = size; while (z > 10.5 && sum(z) > all) z -= .5; z = Math.max(10.5, z); const wide = list.map((t) => need(t, z)); let left = all - wide.reduce((a, b) => a + b, 0);
  const rank = (i) => (i > list.length - 4 ? 2 : isName(list[i]) || isThing(list[i]) ? 1 : 0); for (const r of [0, 1]) for (let i = 0; i < list.length && left < 0; i++) if (rank(i) === r && wide[i] > thin) { left += wide[i] - thin; wide[i] = thin; }
  const f = left < 0 ? all / (all - left) : 1; let x = L.left; const at = wide.map((w) => { const p = [x, w * f / one]; x += p[1]; return p; }); return { at: at.slice(0, row.length), next: gap ? at[row.length] : [x, 0], more: at.slice(row.length), end: x };
}

/** The colour of a friend. The friends who order something are taken in the order of the alphabet, so Ana stays violet and
    Ben orange when they change places. Everything else has none, also a name that the model made up */
const SEATS = [3, 1, 2, 5, 4, 0]; export function colours(words) { const ordered = words.filter((w, i) => isName(w) && words[i - 1] === 'for'), seen = [...new Set(ordered.length ? ordered : words.filter(isName))].sort(); return (w) => { const i = seen.indexOf(w); return i < 0 ? undefined : SEATS[i % SEATS.length]; }; }
/** How much a word took from each friend, as { ana: share, ... }. look: for each head the shares of the words up to this one.
    The heads are equally wide, as their streams are */
export function took(look, words) { const by = {}; for (const shares of look) shares.forEach((v, j) => { if (isName(words[j])) by[words[j]] = (by[words[j]] || 0) + v / look.length; }); return by; }

/** The looks of one word as streams. look: for each head the shares of all words up to this one. bricks: the words as they stand on that floor */
export function streams(floor, bricks, to, look, { only = null, least = .004, of = look?.length, thread = null } = {}) {
  /* threads: the word is looking, and has not decided yet how much it takes from whom */
  if (thread) return thread.filter((j) => j !== to && bricks[j]).map((j) => ({ k: `${floor}0:${bricks[to].id}<${bricks[j].id}`, from: floor + bricks[j].id, to: floor + bricks[to].id, share: 0, before: .5, head: 0, of: 1, far: Math.abs(to - j), thread: true }));
  const out = []; look.forEach((shares, h) => {
    if (only !== null && only !== h) return; const order = [...shares.keys()].filter((j) => j !== to).reverse(); if (shares.length > to) order.push(to); let before = 0;
    for (const j of order) { const share = shares[j]; if (share >= least && bricks[j]) out.push({ k: `${floor}${h}:${bricks[to].id}<${bricks[j].id}`, from: floor + bricks[j].id, to: floor + bricks[to].id, share, before, head: only === null ? h : 0, of: only === null ? of : 1, tone: bricks[j].tone, far: Math.abs(to - j) }); before += share; }
  }); return out;
}

/* ---------- drawing ---------- */
/** A stream: up from a word, over the others, and down on the word that asks */
function stream(api, o) {
  const { g, pad } = api, it = o.it, A = api.where(it.from), B = api.where(it.to), n = o.now; if (!A || !B || n.a < .01) return; const room = Math.min(62 * pad.k, api.U(.92)), full = room / it.of, w = it.thread ? Math.max(1.3, full * n.share) : full * n.share; if (w < .3) return;
  const self = it.from === it.to, x1 = B.x + B.w * .47 - room / 2 + it.head * full + full * (n.before + n.share / 2), spread = Math.min(A.w * .15, 7 * pad.k), x0 = self ? x1 + Math.max(11 * pad.k, w) : A.x + A.w * .47 + (it.head - (it.of - 1) / 2) * spread, y0 = A.y + 4 * pad.k, y1 = B.y + 4 * pad.k;
  const long = Math.abs(x1 - x0), most = api.V(api.view.zone?.[it.to[0]] ?? 4), high = self ? 13 * pad.k + w * .5 : clamp(14 * pad.k + long * most / api.U(8.6), 16 * pad.k + w * .4, it.thread ? Math.min(most, api.V(.62)) : most), T = it.tone === undefined ? PLAIN : colour(it.tone), t = n.grow;
  const line = () => { g.beginPath(); g.moveTo(x0, y0); g.bezierCurveTo(x0, y0 - high * 1.33, x1, y1 - high * 1.33, x1, y1); };
  g.save(); g.globalAlpha = n.a; g.lineCap = 'butt'; if (t < .995) { const len = (long + high * 2.2) * 1.15; g.setLineDash([len * t, len * 2]); }
  if (it.thread) { line(); g.lineWidth = w; g.strokeStyle = 'rgba(214,230,246,.5)'; g.stroke(); g.setLineDash([]); if (t > .9) pad.current(line, .7, 1.4, '240,248,255', 60); g.restore(); return; }
  line(); g.lineWidth = w + 2.4 * Math.min(1.3, pad.k); g.strokeStyle = 'rgba(5,10,16,.6)'; g.stroke(); line(); g.lineWidth = w; const quiet = it.tone === undefined ? .56 : .9; g.strokeStyle = rgba(blend(NIGHT, T, quiet), .94); g.stroke();
  if (w > 5) { line(); g.lineWidth = w * .4; g.strokeStyle = rgba(blend(T, WHITE, .35), it.tone === undefined ? .2 : .45); g.stroke(); } g.setLineDash([]);
  if (t > .9 && w > 2.4) pad.current(line, .85, clamp(w * .16, 1.3, 3.2), '240,248,255', 84); g.restore();
}
/** What a word took, kept on the word itself: a stripe with a piece for each friend, as long as the share. The rest is grey */
function mix(api, o) {
  const { g, pad } = api, A = api.where(o.it.on), n = o.now; if (!A || n.a < .01 || A.w < 12 || A.h < 14) return; const d = clamp(Math.min(A.w, A.h) * .15, 1.5, 8 * pad.k), tall = clamp(A.h * .13, 3.5, 8 * pad.k), y = A.y + A.h - tall - 1.5, x = A.x + 1.5, w = A.w - d - 3; g.save(); g.globalAlpha = n.a;
  g.fillStyle = '#0B131C'; g.fillRect(x - .8, y - .8, w + 1.6, tall + 1.6); g.fillStyle = '#566575'; g.fillRect(x, y, w, tall); let at = x; SEATS.forEach((t, i) => { const part = w * clamp(n['s' + i], 0, 1); if (part > .4) { g.fillStyle = rgba(colour(t)); g.fillRect(at, y, part, tall); at += part; } }); g.restore();
}
/** A score as a bar on a common line: up is a high score, down a low one */
function bar(api, o) {
  const { g, pad, words } = api, it = o.it, A = api.where(it.on), n = o.now; if (!A || n.a < .01) return; const x = A.x + A.w * .47, w = clamp(A.w * .5, 5, 32 * pad.k), y = api.Y(n.base), h = api.V(n.v), T = it.tone === undefined ? PLAIN : colour(it.tone); g.save(); g.globalAlpha = n.a;
  g.fillStyle = rgba(blend(NIGHT, T, it.tone === undefined ? .66 : .92)); g.fillRect(x - w / 2, Math.min(y, y - h), w, Math.max(1.5, Math.abs(h))); g.fillStyle = rgba(blend(T, WHITE, .45), .9); g.fillRect(x - w / 2, y - h - (h < 0 ? 0 : 1.6), w, 1.6);
  if (it.text && A.w > 22 * Math.min(1, pad.k)) words(it.text, x, h < 0 ? y - h + api.fs * 1.15 : y - h - 6 * pad.k, 700, Math.max(10.6, api.fs * .94), PAPER, 'center'); g.restore();
}
/** The cover over the rest of the text */
function cover(api, o) {
  const { g, pad, plate } = api, n = o.now; if (n.a < .01 || n.w < .02) return; const x = api.X(n.x), w = api.U(n.w), y = api.Y(n.y) - 3 * pad.k, h = api.V(n.h) + 5 * pad.k, d = 7 * pad.k; g.save(); g.globalAlpha = n.a;
  pad.path([x, y + d * .6], [x + w, y + d * .6], [x + w + d, y], [x + d, y]); g.fillStyle = '#5B6B7A'; g.fill(); pad.path([x + w, y + d * .6], [x + w + d, y], [x + w + d, y + h - d * .6], [x + w, y + h]); g.fillStyle = '#2A3643'; g.fill();
  g.beginPath(); g.rect(x, y + d * .6, w, h - d * .6); g.clip(); const f = g.createLinearGradient(0, y, 0, y + h); f.addColorStop(0, '#3E4C5A'); f.addColorStop(1, '#2C3946'); g.fillStyle = f; g.fillRect(x, y, w, h); g.strokeStyle = 'rgba(210,226,240,.10)'; g.lineWidth = 5 * pad.k; for (let q = -h; q < w; q += 16 * pad.k) { g.beginPath(); g.moveTo(x + q, y + h); g.lineTo(x + q + h, y); g.stroke(); } g.restore();
  g.globalAlpha = n.a; g.fillStyle = 'rgba(236,244,250,.55)'; g.fillRect(x, y + d * .6, 1.6, h - d * .6); const z = Math.max(10.6, api.fs * .94); pad.font(700, z); if (o.it.text && g.measureText(o.it.text).width + z * 1.4 < w) plate(o.it.text, x + w / 2, y + h * .55, z, '#24313E', '#E3E8EC'); g.globalAlpha = 1;
}
/** The line on which a word goes up by itself: what it saw is added to it, nothing is replaced */
function lift(api, o) { const { g, pad } = api, A = api.where(o.it.from), B = api.where(o.it.to), n = o.now; if (!A || !B || n.a < .01) return; const T = o.it.tone === undefined ? PLAIN : colour(o.it.tone); g.save(); g.globalAlpha = n.a * .4; g.strokeStyle = rgba(T); g.lineWidth = 1.5 * pad.k; g.beginPath(); g.moveTo(A.x + A.w * .47, A.y); g.lineTo(B.x + B.w * .47, B.y + B.h); g.stroke(); g.restore(); }

export function createStage(canvas, o = {}) {
  const under = (api) => {
    const { pad } = api, all = pad.all('flow'), base = api.view.scores; for (const l of pad.all('lift')) lift(api, l); for (const b of pad.all('score')) bar(api, b); if (base) { api.g.fillStyle = 'rgba(160,186,212,.45)'; api.g.fillRect(api.X(base.from), api.Y(base.base), api.U(base.to - base.from), 1.2); }
    all.sort((a, b) => b.it.far - a.it.far); for (const s of all) stream(api, s);
  };
  const stage = board(canvas, { ...o, under, over: (api) => { for (const m of api.pad.all('mix')) mix(api, m); for (const c of api.pad.all('cover')) cover(api, c); } }), { pad } = stage, end = pad.end;
  /* streams, bars and the cover live on the same clock as everything else on the board: they join just before a new picture is complete */
  pad.end = (leave) => {
    const v = stage.view, q = !!v.quick; (v.lifts || []).forEach((l) => pad.item('lift', l.k, l, { a: 1 }, { all: ['out', 400] }, { a: 0 }));
    (v.streams || []).forEach((s) => pad.item('flow', s.k, s, { share: s.share, before: s.before, a: 1, grow: 1 }, { all: ['glide', q ? 180 : 520], grow: ['glide', q ? 260 : 620, (s.wait || 0) + (q ? 0 : Math.min(9, s.far) * 26)], a: ['out', q ? 90 : 180] }, { a: 1, grow: 0 }));
    if (v.scores) v.scores.bars.forEach((b, i) => pad.item('score', b.on, b, { v: b.v, base: v.scores.base, a: 1 }, { all: ['glide', q ? 180 : 520, q ? 0 : i * 22], a: ['out', 200] }, { v: 0, a: 0 }));
    (v.mixes || []).forEach((m) => pad.item('mix', m.on, m, { a: 1, ...m.parts }, { all: ['glide', q ? 260 : 620], a: ['out', q ? 120 : 260, q ? 0 : 620] }, { a: 0 }));
    if (v.cover) pad.item('cover', 'cover', v.cover, { x: v.cover.at[0], w: v.cover.size[0], y: v.cover.at[1], h: v.cover.size[1], a: 1 }, { all: ['glide', q ? 260 : 560], a: ['out', 200] }, { a: 0 }); end(leave);
  };
  return stage;
}

/* ---------- a picture ---------- */
export const percent = (v) => (v > .995 ? '100%' : v < .005 ? '0%' : `${Math.round(v * 100)}%`);
/** row: the words, each { id, text, tone, ... } as a brick of the board knows it. Everything else is optional:
      up       the words on the second floor, [{ id, tone, sub, k, ... }]. k: another key, so that they climb again
      streams  [{ floor: 'a' | 'b', to: place in the row, look: shares for each head, only: one head }]
      scores   { values, show(v, i), scale: the value of the longest bar, share: true when they stand on the words }
      cover    the place of the first word that is covered      gap: false when no empty place waits behind the row
      waits    so many empty places wait behind the row, late: they stay empty      said: { id, text, bad }: a small plate at a word
      cafe     [[place of a name, the thing that friend ordered], ...]: the friends as figures, over their names
      lamps    [true, false, ...]: the last ten answers, right or wrong
      seats    true: the places have numbers                    heap: the words lie in a heap, all but the last `heap`
      chance   { list: [[word, chance, tone, focus], ...], name }
      numbers  { values, name }: a word as the machine has it   switches: the 128 numbers in the middle of the MLP
      count    { value, name, sub }: a big number                light: [floor, from, to]: these words are read right now
      more     (view, L, P, room) => adds whatever else belongs into the view */
export function scene(o) {
  return (room) => {
    const L = roomOf(room), slim = !!room.narrow, two = !!o.up, { row } = o, P = places(row, room, o.waits || +(o.gap !== false)), y = two ? L.low : L.one, last = P.next[0], unit = P.next[1];
    const view = { size: L.size, quick: !!o.quick, bricks: [], trays: [], labels: [], charts: [], marks: [], beams: [], links: [], sends: o.sends || [], streams: [], lifts: [], mixes: [], jolt: o.jolt, burst: o.burst, crash: o.crash };
    const shelf = (k, at, [name, sub] = [], more = {}) => view.trays.push({ k, at: [L.left - .06, at], size: [L.right - L.left + .12, L.h], look: 'shelf', ...(slim ? {} : { name, sub }), ...more });
    shelf('A', y, o.names?.[0] ?? (o.seats ? [] : ['The text']), { tone: 'plain' }); if (two) shelf('B', L.high, o.names?.[1] ?? ['The same words, after one look'], { tone: 0, off: o.up.length === 0 });
    const glass = (w) => w.heat ?? (w.tone !== undefined ? 1 : isName(w.text) || isThing(w.text) ? .74 : .3), heaped = o.heap ? pile(P.at.slice(0, row.length - o.heap).map((p) => p[1]), L, y, slim) : [];
    row.forEach((w, i) => { const h = heaped[i]; view.bricks.push({ ...w, ...(i >= o.cover ? { text: '', sub: undefined } : {}), k: 'a' + w.id, at: h ? [h[0], h[1]] : [P.at[i][0], y], size: [P.at[i][1], L.h], heat: glass(w), press: o.press && !(i >= o.cover) ? 'word:' + i : undefined }); });
    let edge = -1; if (o.seats) row.forEach((w, i) => { const mid = P.at[i][0] + P.at[i][1] * .47, half = (String(i).length * (slim ? .075 : .06) + .04) * (slim ? 1 : 1.05); if (mid - half < edge) return; edge = mid + half; view.labels.push({ k: 'seat' + i, at: [mid, y + L.h + (slim ? .27 : .34)], text: String(i), size: slim ? .92 : .88, tone: 'plain', weight: 600 }); });
    (o.up || []).forEach((u) => { const i = row.findIndex((r) => r.id === u.id); if (i < 0) return; const w = { text: row[i].text, tone: row[i].tone, ...u }; view.bricks.push({ from: 'a' + w.id, ...w, k: w.k ?? 'b' + w.id, at: [P.at[i][0], L.high], size: [P.at[i][1], L.h], heat: glass(w), press: o.press ? 'high:' + i : undefined }); view.lifts.push({ k: w.id, from: 'a' + w.id, to: w.k ?? 'b' + w.id, tone: w.tone }); });
    P.more.forEach(([x, w], i) => view.trays.push({ k: 'gap' + (row.length + i), at: [x + .03, y + .04], size: [w - .08, L.h - .06], look: 'zone', tone: o.late ? 'fail' : 'plain' }));
    if (o.cafe) cafe(view, L, P, o.cafe, slim);
    if (o.said) view.marks.push({ k: 'said', to: 'a' + o.said.id, text: o.said.text, tone: o.said.bad ? 'bad' : 'plain' });
    if (o.cover !== undefined && o.cover < row.length) view.cover = { at: [P.at[o.cover][0], y], size: [last - P.at[o.cover][0], L.h], text: o.coverText ?? 'covered' };
    view.zone = { a: two ? L.low - L.high - L.h - (slim ? .16 : .5) : L.one - (slim ? 1.5 : 1.15), b: L.high - (slim ? 1.2 : .4) };
    /* the stripes. A word says what it took (`took`), or its streams say it: those of the second floor count for the word up there */
    const mixes = new Map(), tones = colours(row.map((w) => w.text)), wear = (key, by) => { if (by) mixes.set(key, Object.fromEntries(SEATS.map((t, i) => ['s' + i, Object.entries(by).reduce((s, [name, v]) => s + (tones(name) === t ? v : 0), 0)]))); };
    (o.up || []).forEach((u) => wear(u.k ?? 'b' + u.id, u.took));
    for (const s of o.streams || []) { const high = s.floor === 'b', bricks = high ? row.map((w) => ({ ...w, ...(o.up.find((u) => u.id === w.id) || {}) })) : row; view.streams.push(...streams(s.floor || 'a', bricks, s.to, s.look, s)); const at = bricks[s.to]; if (at && s.look && s.only == null && at.took !== false) wear(high ? at.k ?? 'b' + at.id : 'a' + at.id, took(s.look, row.map((w) => w.text))); }
    row.forEach((w) => { if (w.took) wear('a' + w.id, w.took); });
    view.mixes = [...mixes].map(([on, parts]) => ({ on, parts }));
    if (o.scores) { const { values, show, share } = o.scores, most = o.scores.scale ?? Math.max(...values.map(Math.abs)), tall = (slim ? .95 : 1.75) / most; view.scores = { base: share ? L.one - .06 : L.one - (slim ? 1.7 : 2.35), from: L.left, to: P.at[values.length - 1][0] + P.at[values.length - 1][1], bars: values.flatMap((v, i) => (Number.isFinite(v) ? [{ on: 'a' + row[i].id, v: v * tall, text: show(v, i), tone: row[i].tone }] : [])) }; }
    let free = L.top; const side = (k, tall, chart) => { view.charts.push({ k, at: [L.side[0], free], size: [L.side[1], tall], ...chart }); free += tall + (slim ? .12 : .62); };
    if (o.numbers) side('numbers', slim ? .5 : .82, { kind: 'matrix', rows: slim ? 2 : 4, cols: slim ? 16 : 8, values: [...o.numbers.values], range: [-1.6, 1.6], tone: 0, minus: 1, ...(slim ? {} : { name: o.numbers.name ?? 'One word, 32 numbers' }) });
    if (o.switches) side('switches', slim ? .72 : 1.24, { kind: 'matrix', rows: slim ? 4 : 8, cols: slim ? 32 : 16, values: [...o.switches].map((v) => Math.max(0, v)), range: [0, 1.4], tone: 2, ...(slim ? {} : { name: '128 switches' }) });
    if (slim && o.count) free += .42; if (o.chance && !(slim && (o.numbers || o.switches))) { const { list, name = 'The next word', sub } = o.chance, n = Math.min(slim ? (o.count ? 2 : 3) : o.numbers ? 4 : 5, list.length); side('next', n * L.bar, { kind: 'bars', max: 1, ...(slim ? {} : { name, sub }), bars: list.slice(0, n).map(([word, value, tone, focus]) => ({ name: word, value, text: percent(value), tone: tone ?? 'plain', focus })) }); }
    if (o.count) view.labels.push({ k: 'count', at: slim ? [L.side[0] + .1, .36] : [L.side[0] + .1, 5.9], align: 'left', value: o.count.value, show: (v) => `${Math.round(v)} ${o.count.name}`, size: slim ? 1.1 : 1.35 }, ...(o.count.sub && !slim ? [{ k: 'count2', at: [L.side[0] + .1, 6.32], align: 'left', text: o.count.sub, size: .95, weight: 500, tone: 'plain' }] : []));
    if (o.lamps && !slim) o.lamps.forEach((ok, i) => view.bricks.push({ k: 'lamp' + i, at: [L.side[0] + .1 + (i % 5) * .5, 4.12 + Math.floor(i / 5) * .5], size: [.5, .5], tone: ok ? 'good' : 'plain', heat: 1, hurt: !ok }));
    if (o.light) { const [floor, a, b] = o.light; if (P.at[a] && P.at[b]) view.beams.push({ k: 'light', at: [P.at[a][0], floor === 'b' ? L.high : y], size: [P.at[b][0] + P.at[b][1] - P.at[a][0], L.h], ms: o.lightMs }); }
    o.more?.(view, L, P, room); return view;
  };
}
/* The café before it is a text: each friend who orders stands over the own name, with what was ordered in its colour.
   list: [[place of the name in the row, the thing], ...] */
function cafe(view, L, P, list, slim) {
  const floor = L.one - (slim ? 1.08 : 1.42); view.boxes = []; view.trays.push({ k: 'table', at: [L.left - .06, floor - .06], size: [L.right - L.left + .12, slim ? .2 : .3], look: 'shelf', tone: 'plain' });
  list.forEach(([at, thing], i) => { const [x, w] = P.at[at], mid = x + w * .47; view.boxes.push({ k: 'who' + at, kind: 'person', at: [mid, floor], size: slim ? .8 : 1.15, act: .4 });
    view.labels.push({ k: 'name' + at, at: [mid, floor + (slim ? .5 : .66)], text: i ? 'Ben' : 'Ana', size: slim ? 1 : 1.1 });
    view.bricks.push({ k: 'order' + at, at: [mid - (slim ? .48 : .6), floor - (slim ? 1.8 : 2.45)], size: slim ? [.96, .5] : [1.2, .66], text: thing, tone: SEATS[i], heat: 1, enter: 'drop' }); });
}
/* a heap of words on the shelf: what a text is to a machine that knows no order. `wide`: how wide they are */
function pile(wide, L, y, slim) {
  const n = wide.length, order = [...Array(n).keys()].sort((a, b) => (a * 7 + 3) % n - (b * 7 + 3) % n || a - b), gap = slim ? .05 : .09, rows = [[]], out = []; let most = wide.reduce((a, b) => a + b + gap, 0) * .42;
  for (const i of order) { let row = rows.at(-1); if (row.length && row.reduce((s, j) => s + wide[j] + gap, wide[i]) > most) { rows.push(row = []); most *= .8; } row.push(i); }
  const mid = L.left + (slim ? 2.5 : 4.1); rows.forEach((row, r) => { let x = mid + (r % 2 ? .22 : -.1) - row.reduce((s, j) => s + wide[j] + gap, 0) / 2; for (const i of row) { out[i] = [x, y - r * (L.h + .015)]; x += wide[i] + gap; } }); return out;
}
