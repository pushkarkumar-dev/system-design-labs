/* From the state of the decoder to a picture. The stories and the traffic use the same three scenes: the line of text under
   the press, the fan of v3, and the count of 100 words. Everything stands at places of the text: place 0 is its first word. */
import { WORDS, bestK, net } from './decoder.js';
import { BIG, SMALL } from './press.js';

const BY = { small: SMALL, big: BIG, you: undefined };
const BIGGER = (narrow) => (narrow ? .8 : 1.45);           // words in the text are larger than the board's usual size, on a phone they have to fit
/* where things are, in units of the board */
const ROOM = (narrow) => (narrow
  ? { size: [8, 6.1], x: .15, w: 7.7, words: 2.06, h: .8, press: { x: .1, w: 7.8, h: 1.02, up: .5 }, cols: { y: 5.75, h: 1.95 }, lanes: { x: .86, w: 6.8, y: 4.55, h: .5, gap: .66 }, bars: { x: .3, w: 7.4, y: 4.4, h: 1.6 }, memory: { x: .35, w: 7.3, y: 3.68, h: .4 }, fan: { y: 1.5, h: 2.95 }, above: { h: .78, up: .3 }, below: { y: 4.85, gap: .6 }, pair: { x: 5.2, w: 2.6, y: 4.05, h: 1.9 }, rest: [7.2, 3.5],
      live: { words: 1.78, press: { x: .1, w: 7.8, h: .86, up: .42 }, cols: { y: 3.98, h: 1.2 }, lanes: { x: .86, w: 6.8, y: 4.5, h: .5, gap: .72 }, bars: { x: .3, w: 7.4, y: 4.45, h: 1.25 }, rest: [7.3, 3.2] } }
  : { size: [14, 7.2], x: .3, w: 13.4, words: 2.86, h: .9, press: { x: .2, w: 13.6, h: 1.36, up: .72 }, cols: { y: 6.7, h: 2.05 }, lanes: { x: 2.6, w: 10.9, y: 5, h: .58, gap: .78 }, bars: { x: 7.3, w: 6.2, y: 4.5, h: 2.4 }, memory: { x: .5, w: 6.1, y: 5.2, h: .78 }, fan: { y: 1.95, h: 3.45 }, above: { h: 1.05, up: .42 }, below: { y: 5.78, gap: .7 }, pair: { x: 9.7, w: 4, y: 4.75, h: 2.1 }, rest: [12.6, 4.35],
      live: { words: 2.42, press: { x: .2, w: 13.6, h: 1.16, up: .6 }, cols: { y: 4.95, h: 1.5 }, lanes: { x: 1.2, w: 12.2, y: 5.5, h: .56, gap: .8 }, bars: { x: 7.7, w: 5.8, y: 5.64, h: 1.2 }, rest: [12.7, 3.9] } });

/* v2 in two pictures: how fast each number of guesses would be, and the guesses that were tested */
export function speeds(alpha, costs, mark = true) { const best = bestK(alpha, costs); return { name: 'Speed with 0 to 8 guesses', max: 2.35, list: [0, 1, 2, 3, 4, 5, 6, 7, 8].map((K) => { const v = net(alpha, K, costs); return { k: 'k' + K, name: String(K), value: Math.min(2.35, v), tone: K ? SMALL : BIG, text: K === best ? `${v.toFixed(1)}x` : null, focus: mark && K === best }; }) }; }
export const tested = (tests, alpha) => ({ most: 18, last: tests.length ? tests.at(-1).k : -1, name: 'Guesses that were tested', say: `${Math.round(alpha * 100)} of 100 stay`, tests: tests.slice(-18).map((t) => ({ k: t.k, n: t.k, good: t.good, fade: .95 ** t.age })) });

/* s: { quick, near: [size on a laptop, on a phone] when the lower part is empty, from: the first place that is seen, places: how many (tight: on a phone), words: [{ k, t, i, by }], guesses: [{ k, t, i, state, focus, q, p, ball }],
   press: { lit: [places], lift, used, hot, name }, pen: { i } or { rest }, lanes: { total, rows }, bars, gone: [keys that break], say: numbers on the columns, traces: columns of words that are settled, low: the room of the traffic } */
export const line = (s) => ({ narrow }) => {
  const A = ROOM(narrow), R = s.low ? { ...A, ...A.live } : A, places = narrow ? s.tight ?? s.places : s.places, from = s.from + s.places - places, cw = Math.min(narrow ? 1.5 : 1.86, R.w / places), px = (i) => R.x + (i - from) * cw, seen = (o) => px(o.i) > -cw * 1.2 && px(o.i) < R.size[0] + .2, brick = (o, more) => ({ k: o.k, at: [px(o.i), R.words], size: [cw * .97, R.h], big: BIGGER(narrow), text: WORDS[o.t] === '<end>' ? 'end' : WORDS[o.t], ms: s.low ? 260 : undefined, ...more });
  const view = {
    size: s.near ? s.near[narrow ? 1 : 0] : R.size, quick: s.quick, crash: s.gone, jolt: s.jolt, arc: false, trays: [{ k: 'text', at: [R.x - .1, R.words], size: [R.w + .15, R.h], look: 'shelf', slots: [1, 1], name: narrow || s.low ? undefined : 'The text', tone: 'plain' }],
    bricks: [...s.words.filter(seen).map((o) => brick(o, { solid: true, tone: BY[o.by], enter: o.by === 'big' ? 'drop' : undefined })), ...(s.guesses || []).filter(seen).map((o) => brick(o, { solid: o.state === 'stay', tone: SMALL, hurt: o.state === 'go', focus: o.focus, dim: o.dim }))],
    art: { press: s.press && { ...R.press, y: R.words, ...s.press, lit: (s.press.lit || []).map((i) => px(i) + cw * .47), wide: cw }, pen: s.pen && { ...s.pen, x: s.pen.rest ? R.rest[0] : px(s.pen.i) + cw * .3, y: s.pen.rest ? R.rest[1] : R.words + R.h * .35, name: narrow ? undefined : s.pen.name }, lanes: s.lanes && s.lanes.place?.[narrow ? 1 : 0] !== null && { ...R.lanes, ...s.lanes, ...s.lanes.place?.[narrow ? 1 : 0] } },
  };
  if (s.empty) view.art.slots = { y: R.words, h: R.h, w: cw, list: s.empty.map(px) }; if (s.memory) view.art.memory = { ...R.memory, ...s.memory, name: narrow ? undefined : s.memory.name };
  const list = (s.traces || s.guesses || []).filter((o) => o.q !== undefined && seen(o)).map((o) => ({ k: o.k, x: px(o.i), w: cw, q: o.q, p: o.p, ball: o.ball, stay: o.state === 'stay', dim: o.dim })); if (list.length) view.art.cols = { ...R.cols, list, say: s.say };
  if (s.bars) view.charts = [{ k: 'bars', kind: 'bars', across: false, at: [R.bars.x, R.bars.y], size: [R.bars.w, R.bars.h], name: narrow ? undefined : s.bars.name, bars: s.bars.list, max: s.bars.max }];
  if (s.labels) view.labels = s.labels(R, px, narrow); return view;
};

/* ---------- v3: every idea has its own followers, and together they are a fan ----------
   s: { …, words: the text, before: how many of them are seen, depth, nodes: [{ k, t, up, level, state, dim, focus }], upto: levels that are drawn,
   own: { k, t, level, up }, line: the guess whose own line is lit, cols: [{ k, t, q, p, ball, stay }] } */
export const fan = (s) => ({ narrow }) => {
  const R = ROOM(narrow), F = R.fan, before = narrow ? 1 : s.before ?? 2, cw = Math.min(narrow ? 1.5 : 1.86, R.w / (before + s.depth + 1)), mid = F.y + F.h / 2, h = R.h * .9, root = s.words.at(-1).i, px = (i) => R.x + (i - root + before - 1) * cw, wide = cw * .86, off = (cw - wide) / 2;
  /* every idea shares the room of the one it follows */
  const kids = new Map(); s.nodes.forEach((g, i) => { if (!kids.has(g.up)) kids.set(g.up, []); kids.get(g.up).push(i); });
  const band = [], put = (up, a, b) => (kids.get(up) || []).forEach((i, n, l) => { const one = (b - a) / l.length; band[i] = [a + n * one, a + (n + 1) * one]; put(i, ...band[i]); }); put(-1, 0, 1);
  const y = (i) => (i < 0 ? mid : F.y + F.h * (band[i][0] + band[i][1]) / 2), x = (g) => px(root + 1 + g.level) + off, room = (i) => F.h * (band[i][1] - band[i][0]), upto = s.upto ?? s.depth, drawn = (g) => g.level + .6 <= upto, large = (i) => room(i) > (narrow ? .46 : .4), mine = new Set(); for (let i = s.line ?? -1; i >= 0; i = s.nodes[i].up) mine.add(i);
  const list = [], bricks = s.words.filter((o) => o.i > root - before - (narrow ? 0 : .9)).map((o) => ({ k: o.k, at: [px(o.i) + off, mid - h / 2], size: [wide, h], big: BIGGER(narrow), text: WORDS[o.t] === '<end>' ? 'end' : WORDS[o.t], solid: true, tone: BY[o.by] }));
  s.nodes.forEach((g, i) => {
    if (g.level >= upto) return; const lit = mine.has(i), dim = g.dim || (s.line !== undefined && !lit), show = large(i) || g.state === 'stay', bh = Math.min(h, large(i) ? room(i) * .84 : h), up = g.up < 0 ? null : s.nodes[g.up], from = up ? [x(up) + (large(g.up) || up.state === 'stay' ? wide : .05), y(g.up)] : [px(root) + off + wide, mid];
    list.push({ level: g.level, from, to: [x(g), y(i)], state: lit ? 'stay' : g.state, dim, dot: !show && drawn(g) }); if (show && drawn(g)) bricks.push({ k: g.k, at: [x(g), y(i) - bh / 2], size: [wide, bh], big: BIGGER(narrow), text: WORDS[g.t] === '<end>' ? 'end' : WORDS[g.t], tone: SMALL, solid: g.state === 'stay', hurt: g.state === 'go', dim, focus: g.focus });
  });
  if (s.own) bricks.push({ k: s.own.k, at: [px(root + 1 + s.own.level) + off, y(s.own.up) - h / 2], size: [wide, h], big: BIGGER(narrow), text: WORDS[s.own.t] === '<end>' ? 'end' : WORDS[s.own.t], tone: BIG, solid: true, enter: 'drop' });
  /* one lamp for each guess, above its own level */
  const lit = (s.press?.on ? s.nodes : []).filter(drawn).map((g) => { const l = s.nodes.filter((o) => o.level === g.level); return x(g) + wide * (l.indexOf(g) + .5) / l.length; }); if (s.press?.on) lit.push(px(root) + off + wide / 2);
  const view = { size: s.near ? s.near[narrow ? 1 : 0] : R.size, quick: s.quick, jolt: s.jolt, arc: false, bricks, crash: s.gone, art: { fan: { list, levels: s.depth, upto, light: s.light }, press: s.press && { ...R.press, ...R.above, y: F.y - .1, deep: F.h, ...s.press, lit, wide: .3, soft: true }, pen: s.pen && { ...s.pen, x: s.pen.rest ? .55 : px(root + upto) + cw * .9, y: s.pen.rest ? F.y + F.h * .98 : F.y + .55, name: narrow ? undefined : s.pen.name }, lanes: s.lanes && { ...R.lanes, ...R.below, ...s.lanes } } };
  if (s.cols) { const C = R.pair, step = C.w / 2; view.art.cols = { y: C.y, h: C.h, say: true, list: s.cols.map((o, n) => ({ k: 'c' + o.k, x: C.x + n * step, w: step, q: o.q, p: o.p, ball: o.ball, stay: o.stay })) }; view.labels = s.cols.map((o, n) => ({ k: 'cl' + o.k, at: [C.x + (n + .47) * step, C.y + (narrow ? .36 : .4)], text: WORDS[o.t], size: 1 })); }
  return view;
};

/* ---------- 80 words, as fast as they can: v0 against this version ----------
   s: { total, rows: [{ name, short, blocks, say, up, pen }], title } */
export const race = (s) => ({ narrow }) => ({
  size: narrow ? [8, 5.7] : [14, 7.2], quick: s.quick, labels: [{ k: 'title', at: [narrow ? 4 : 7, narrow ? .5 : .8], text: narrow ? s.short || s.title : s.title, size: narrow ? 1 : 1.2 }],
  art: { lanes: { ...(narrow ? { x: .9, w: 6.75, y: 1.95, h: .75, gap: 1.95 } : { x: 2.5, w: 10.9, y: 2.35, h: .95, gap: 2.3 }), total: s.total, finish: true, large: true, rows: s.rows } },
});

/* ---------- the same place, 100 times ----------
   s: { piles: [{ name, want, list: [{ k, tone, solid, hurt }] }], want: show the lines, quick, note } */
export const count = (s) => ({ narrow }) => {
  const n = s.piles.length, W = narrow ? 8 : 14, base = narrow ? 5.05 : 6.15, per = 5, bw = narrow ? .285 : .44, bh = narrow ? .355 : .42, gap = W / n, bricks = [], labels = [], need = [];
  s.piles.forEach((p, i) => {
    const x = gap * (i + .5) - bw * per / 2; p.list.forEach((b, j) => bricks.push({ k: b.k, at: [x + (j % per) * bw, base - (Math.floor(j / per) + 1) * bh], size: [bw * .98, bh * .98], tone: b.tone, solid: b.solid, hurt: b.hurt, dim: b.dim, ms: s.quick ? undefined : 420 + (j % 23) * 22 }));
    labels.push({ k: 'n' + p.name, at: [gap * (i + .5), base + (narrow ? .42 : .42)], text: narrow ? `${p.name} ${p.n ?? p.list.length}` : p.name, sub: narrow ? undefined : `${p.n ?? p.list.length} of 100`, size: narrow ? 1 : 1.15, tone: p.bad ? 'fail' : undefined }); if (s.want) need.push({ k: p.name, x, w: bw * per, y: base - p.want / per * bh, text: String(p.want), bad: p.bad });
  });
  if (s.title) labels.push({ k: 'title', at: [W / 2, narrow ? .55 : .7], text: narrow ? s.short || s.title : s.title, size: narrow ? 1 : 1.2 });
  return { size: narrow ? [8, 5.7] : [14, 7.2], quick: s.quick, bricks, labels, trays: [{ k: 'floor', at: [.2, base - .1], size: [W - .4, .1], look: 'shelf', tone: 'plain' }], art: { need } };
};

/* ---------- thirty short texts, and the line where each of them has to stop ----------
   s: { texts: [{ before: [words], behind: [words] }] } */
export const texts = (s) => ({ narrow }) => {
  const rows = narrow ? 8 : 10, W = narrow ? 8 : 14, H = narrow ? 5.7 : 7.2, top = narrow ? .95 : .95, h = (H - top - .25) / rows, cw = narrow ? 1.02 : 1.36, line = narrow ? 4.2 : 7.6, bricks = [], list = s.texts.slice(-rows);
  list.forEach((t, j) => { const y = top + j * h, row = t.id; t.before.slice(-(narrow ? 4 : 5)).forEach((w, i, l) => bricks.push({ k: `t${row}-${i - l.length}`, at: [line - (l.length - i) * cw - .06, y], size: [cw * .97, h * .9], text: WORDS[w] === '<end>' ? 'end' : WORDS[w], solid: true, tone: WORDS[w] === '<end>' ? BIG : undefined, dim: false })); t.behind.slice(0, narrow ? 3 : 4).forEach((w, i) => bricks.push({ k: `t${row}+${i}`, at: [line + i * cw + .1, y], size: [cw * .97, h * .9], text: WORDS[w] === '<end>' ? 'end' : WORDS[w], hurt: true, tone: SMALL })); });
  return { size: [W, H], quick: s.quick, bricks, art: { wall: { x: line, y: top - .05, h: rows * h + .05, text: narrow ? 'stop here' : 'every text has to stop here' } } };
};
