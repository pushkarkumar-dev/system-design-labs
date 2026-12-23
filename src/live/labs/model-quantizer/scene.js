/* From the numbers to a picture. The stories and the traffic use the same four scenes: a row of weights with its ruler and
   its file, the cards of a server, two sheets on which GPT-2 writes, and the four versions side by side. */
import RUN from './run.json' with { type: 'json' };
import { lost, ruined } from './quantizer.js';
import { SCALE, WEIGHT } from './rulers.js';

export { RUN };
export const FLOATS = RUN.perplexity.floats;
const ROOM = (narrow) => (narrow
  ? { size: [8, 6.5], row: { x: .72, w1: 7.1, y: 2.05, up: 1.6, gap: .14, stepAt: 16 }, wall: { x: .42, w1: 7.3, y: 5.86, h: 1.25 }, cols: [48, 54] }
  : { size: [14, 7.2], row: { x: .95, w1: 9.1, y: 3.4, up: 2.5, gap: .2 }, wall: { x: 10.85, w1: 2.8, y: 5.9, h: 4.5 }, cols: [16, 18] });
export const num = (v) => { const a = Math.abs(v); return a >= 100 ? String(Math.round(v)) : a >= 9.95 ? v.toFixed(1) : a >= .995 ? v.toFixed(2) : a >= .0995 ? v.toFixed(3) : v.toFixed(4); };
const size = (list) => Math.sqrt(list.reduce((s, x) => s + x * x, 0) / list.length);
/* how far the picture reaches: a little more than the largest weight that is no giant */
export const near = (w, giants = []) => 1.14 * Math.max(...w.filter((_, i) => !giants.includes(i)).map(Math.abs)), usual = (w, giants = []) => size(w.filter((_, i) => !giants.includes(i)));
const FLOAT = (n) => ({ bytes: Array(4 * n).fill(0), map: Array.from({ length: 4 * n }, (_, i) => ({ of: [Math.floor(i / 4)], float: Math.floor(i / 4) })) });

/* s: { r: what run() gave, done: weights that are pressed (all when missing), floats: true before anything has happened, reach, slow, ruler: 0 hides the levels,
   giants: [places], say: { place: words }, focus, dim(i), hurt: [groups], numbers, live, bad: a damaged byte, mark: { i, text, side }, title, no: 'file' leaves the file out } */
export const row = (s) => ({ narrow }) => {
  const R = ROOM(narrow), { r } = s, n = r.w.length, split = r.size < n, done = s.floats ? 0 : s.done ?? n, up = r.high > 7 ? [127, 64, 0, -64, -127] : narrow ? [r.high, 0, r.low] : Array.from({ length: r.high - r.low + 1 }, (_, i) => r.low + i), reach = s.reach ?? near(r.w, s.giants), full = ROOM(narrow).row;
  const parts = n / r.size, gap = split ? full.gap : 0, one = (full.w1 - gap * (parts - 1)) / n, px = (i) => full.x + (i + .5) * one + Math.floor(i / r.size) * gap, file = s.floats ? FLOAT(n) : r;
  const view = { size: R.size, jolt: s.jolt, art: {
    field: { ...full, w: r.w, back: r.weights, size: r.size, split, scales: r.scales, low: r.low, high: r.high, done, reach, slow: s.slow, live: s.live, press: s.press, ruler: s.ruler ?? 1, giants: s.giants, say: s.say, sayLeft: s.giants?.some((i) => px(i) > full.x + full.w1 * .72), focus: s.focus, dim: s.dim, hurt: s.hurt, numbers: s.ruler === 0 ? null : s.numbers ?? up, steps: s.ruler === 0 || r.size < 24 ? null : r.scales.map((x) => [`one step is ${num(Math.abs(x))}`, num(Math.abs(x))]) },
    wall: s.no === 'file' ? null : { ...R.wall, cols: R.cols[r.v === 3 && !s.floats ? 1 : 0], bytes: file.bytes, map: file.map, levels: r.levels, size: r.size, count: n, high: r.high, done: s.floats ? n : done, floats: 4 * n, scalesFirst: r.v < 3, bad: s.bad, all: [`As floats: ${4 * n} bytes`, `${4 * n} bytes as floats`], name: `${file.bytes.length} bytes`, sub: s.floats ? '' : narrow ? `for ${n} weights, ${+r.bits.toFixed(2)} bits each` : `${+r.bits.toFixed(2)} bits each` },
  } };
  if (s.mark) { const w = r.w[s.mark.i], h = Math.max(-1, Math.min(1, w / reach)) * full.up; view.marks = [{ k: 'one', to: [px(s.mark.i), full.y - Math.max(0, h) - .12], text: s.mark.text, side: 'top', tone: 'gold' }]; }
  if (s.title) view.labels = [{ k: 'title', at: narrow ? [full.x, .2] : [full.x - .1, .42], text: s.title, size: narrow ? 1 : 1.1, align: 'left' }];
  return view;
};

/* the model on the cards of a server. gb: what it takes */
export const cards = (s) => ({ narrow }) => ({ size: narrow ? [8, 5.6] : [14, 7.2], jolt: s.jolt, art: { cards: { ...(narrow ? { x: .3, y: 1, w: 1.72, h: 2.5, gap: .17, sayAt: 1.1 } : { x: 1.6, y: 1.5, w: 2.5, h: 3.7, gap: .27, sayAt: 1.05 }), n: 4, room: 80, gb: s.gb, name: ['one card, 80 GB', '80 GB'], say: s.say } } });

/* GPT-2 writes, once as it is and once out of a small file. n: how many letters are there (all when missing) */
export const papers = (s) => ({ narrow }) => {
  const P = narrow ? { size: [8, 6.4], x: .3, w: 7.4, h: 1.95, at: (i) => [.3, .75 + i * 2.95] } : { size: [14, 7.2], w: 6.35, h: 3.1, at: (i) => [.45 + i * 6.75, 1.15] }, list = [['floats', 'GPT-2, as it is', FLOATS], [s.v, `GPT-2 out of the file of ${s.v}`, RUN.perplexity[s.v]]];
  return { size: P.size, jolt: s.jolt, art: { paper: list.map(([k, name, p], i) => { const [x, y] = P.at(i), t = RUN.texts[k]; return { k: k + (s.run ?? ''), x, y, w: P.w, h: P.h, name, start: RUN.prompt, text: t, n: s.n === undefined ? t.length : Math.min(t.length, s.n), live: s.live, bad: i > 0 && p > 5 * FLOATS }; }) },
    labels: s.count === undefined ? [] : list.flatMap(([k, , p], i) => { const [x, y] = P.at(i), bad = p > 5 * FLOATS; return [{ k: 'p' + i, at: narrow ? [x + P.w, y + P.h + .42] : [x, y + P.h + 1.28], value: i && s.count === 0 ? FLOATS : p, show: (v) => `${Math.round(v).toLocaleString('en-US')} words`, size: narrow ? 1.35 : 1.9, tone: bad ? 'fail' : undefined, align: narrow ? 'right' : 'left' }, { k: 'q' + i, at: [x, y + P.h + (narrow ? .42 : .55)], text: 'It hesitates between', size: 1, align: 'left' }]; }) };
};

/* the four versions: how small, and how well GPT-2 still writes */
export const compare = (s) => ({ narrow }) => {
  const names = ['floats', 'v0', 'v1', 'v2', 'v3'], bits = [32, 8, 4, 5, 4.5], say = (v) => Math.round(v).toLocaleString('en-US'), bar = (list, text, tone, max) => list.map((v, i) => ({ k: names[i], name: names[i], value: Math.min(v, max), text: text(v), tone: v > max ? 'fail' : tone, focus: s.focus === names[i] }));
  const A = narrow ? { size: [8, 6.6], one: [[.3, .75], [7.4, 2.35]], two: [[.3, 3.85], [7.4, 2.35]] } : { size: [14, 7.2], one: [[.5, 1.3], [5.9, 4.9]], two: [[7.3, 1.3], [6.3, 4.9]] };
  return { size: A.size, charts: [
    { k: 'bits', kind: 'bars', at: A.one[0], size: A.one[1], name: 'Bits for one weight', bars: bar(bits, String, WEIGHT, 32), max: 32 },
    { k: 'ppl', kind: 'bars', at: A.two[0], size: A.two[1], name: narrow ? 'GPT-2 hesitates between' : 'GPT-2 hesitates between so many words', bars: bar(names.map((n) => RUN.perplexity[n]), say, SCALE, 90), max: 90 },
  ] };
};
export const gb = (bits) => (70 * bits) / 8;
export { lost, ruined };
