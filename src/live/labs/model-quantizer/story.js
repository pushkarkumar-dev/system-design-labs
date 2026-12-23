/* The four episodes, one for each version, about the same weights of GPT-2 (run.json). Every number in them is worked out
   here from those weights with quantizer.js, or was measured on the real model by scripts/page_data.py. */
import { run } from './quantizer.js';
import { FLOATS, RUN, cards, compare, gb, lost, near, papers, row, ruined, usual } from './scene.js';

const W = RUN.rows[0].weights, G = RUN.giant.weights, AT = RUN.giant.at, TIMES = Math.round(Math.abs(G[AT]) / usual(G, [AT]));
const P = RUN.perplexity, n = (x) => Math.round(x).toLocaleString('en-US'), pct = (x) => `${x < .095 ? (100 * x).toFixed(1) : Math.round(100 * x)}%`;
const big = (w) => w.reduce((b, x, i) => (Math.abs(x) > Math.abs(w[b]) ? i : b), 0), smaller = (r) => +((4 * r.w.length) / r.bytes.length).toFixed(1);
const at = (piece, line, mark = line) => [piece, line, mark];
/* a group of 32 of a real row whose farthest weight lies above zero */
const UP = (() => { for (const { weights } of RUN.rows) for (let g = 0; g < 3; g++) { const i = g * 32 + big(weights.slice(g * 32, g * 32 + 32)); if (weights[i] > 0) return { weights, i }; } return { weights: W, i: big(W) }; })();
/* the giant: how large it is, said next to it, and what the ruler of its matrix must reach */
const giant = (r, more = {}) => ({ r, giants: [AT], say: { [AT]: `${TIMES} times a normal one` }, ...more });
const tall = 1.14 * Math.abs(G[AT]), flat = near(G, [AT]);

function episode() { const steps = []; return { steps, step: (say, where, view, extra = {}) => steps.push({ say, at: where, view, sound: 'step', ...extra }) }; }

function v0() {
  const { steps, step } = episode(), r = run(0, W), top = big(W);
  step('A model with 70 billion weights takes **280 GB** as floats. One card here holds 80 GB.', null, cards({ gb: gb(32), say: '# GB as floats' }), { key: true });
  step('Here are 96 weights from one matrix of GPT-2. Each bar is one number, and it takes 4 bytes.', null, row({ r, floats: true, ruler: 0 }));
  step('v0 draws a ruler. Its last line reaches the largest weight, with 127 lines up and 127 down.', at('v0-quantize', 'scale = largest', 'largest(weights)'), row({ r, done: 0, mark: { i: top, text: 'the largest' } }));
  step('Every weight jumps to its nearest line. One byte holds the number of that line.', at('v0-quantize', 'levels = np.round', 'np.round'), row({ r }), { key: true, sound: 'ride' });
  step(`The file is **${r.bytes.length} bytes** for 96 weights and the scale: ${smaller(r)} times smaller than floats.`, at('v0-quantize', 'return scale.tobytes', 'scale.tobytes()'), row({ r }), { ask: { text: 'One byte for each weight and one scale of 4 bytes. **How much smaller than floats is the file?**', options: [['About 4 times', 4], ['8 times', 8], ['32 times', 32]], truth: Math.round((4 * 96) / r.bytes.length) } });
  step(`Red is what got lost on the way. There is hardly any: the error is **${pct(lost(r))}** of the weights.`, at('v0-restore', 'return (levels * scale)', 'levels * scale'), row({ r }));
  step('For the large model that is 70 GB. It fits on one card, with little room left.', null, cards({ gb: gb(8), say: '# GB' }), { key: true });
  step(`GPT-2 out of this file writes on. It hesitates between ${n(P.v0)} words for the next one, as floats ${n(FLOATS)}.`, null, papers({ v: 'v0', count: 1 }), { sound: 'yes' });
  return { steps, end: { say: '<b>Hardly any error, but only 4 times smaller.</b> The model still fills a whole card.', go: 'Next: v1, four bits' } };
}

function v1() {
  const { steps, step } = episode(), r = run(1, W), g = run(1, G), zeros = g.weights.filter((x, i) => i !== AT && x === 0).length;
  step('Four bits for each weight, half as many. Now the ruler has only 15 lines, from −7 to 7.', at('v1-quantize', 'scale = largest', 'np.float32(7)'), row({ r, done: 0 }), { key: true });
  step(`Every weight jumps again. There is red now, but the shape is still there: ${pct(lost(r))} error.`, at('v1-pack', 'return (first', 'second << 4'), row({ r }), { sound: 'ride' });
  step(`96 weights from another matrix. One of them is **${TIMES} times** as large as the others.`, null, row(giant(run(1, G), { floats: true, ruler: 0, reach: flat })), { key: true, sound: 'hit' });
  step('The ruler has to reach the largest weight. So its 15 lines move far apart.', at('v1-quantize', 'scale = largest', 'largest(weights)'), row(giant(g, { done: 0, reach: tall, slow: true })));
  step(`${zeros === 95 ? 'All 95' : zeros} others are closer to zero than to the first line. **They come back as zero.**`, at('v1-quantize', 'levels = np.round', 'np.round'), row(giant(g, { reach: tall, hurt: [0] })), { key: true, sound: 'off', ask: { text: `One weight is ${TIMES} times a normal one. **How many of the other 95 come back as zero?**`, options: [['About 5', 5], ['About half', 48], ['All of them', 95]], truth: zeros > 80 ? 95 : zeros > 20 ? 48 : 5 } });
  step('The file is small: 35 GB for the large model. But what is in it?', at('v1-quantize', 'return scale.tobytes', 'pack(levels)'), cards({ gb: gb(4), say: '# GB' }));
  step(`GPT-2 out of this file cannot write any more. It hesitates between **${n(P.v1)} words**.`, null, papers({ v: 'v1', count: 1 }), { key: true, sound: 'no' });
  return { steps, end: { bad: true, say: '<b>One large weight ruins the ruler for all the others.</b> GPT-2 has such weights.', go: 'Next: v2, a ruler for every 32' } };
}

function v2() {
  const { steps, step } = episode(), r = run(2, G), bad = ruined(r, [AT]).length, plain = run(2, W), next = AT < 31 ? AT + 1 : AT - 1;
  step('The same weights. v2 cuts the row into groups of 32.', at('v2-quantize', 'groups = in_groups', 'in_groups(weights)'), row(giant(r, { floats: true, ruler: 0, reach: flat })), { key: true });
  step('Each group pulls its own ruler up to its own largest weight.', at('v2-quantize', 'size = np.abs', 'max(axis=1)'), row(giant(r, { done: 0, reach: flat })));
  step('The red is gone, except in the group of the large weight.', at('v2-quantize', 'levels = np.round', 'scales[:, None]'), row(giant(r, { reach: flat, hurt: [0] })), { key: true, sound: 'ride' });
  step(`Its ${bad} neighbours are still lost. The other 64 are fine.`, at('v2-quantize', 'scales = size', 'size / np.float32(7)'), row(giant(r, { reach: flat, hurt: [0], mark: { i: next, text: 'same ruler' } })));
  step(`Every ruler is stored too. The file is ${plain.bytes.length} bytes: **${smaller(plain)} times** smaller, not 8.`, at('v2-quantize', 'return scales.tobytes', 'scales.tobytes()'), row({ r: plain }), { key: true, ask: { text: '4 bits for a weight, and a 4-byte scale for each 32. **How much smaller than floats is the file?**', options: [['8 times', 8], ['6.4 times', 6.4], ['5 times', 5]], truth: smaller(plain) } });
  step('For the large model that is 44 GB, five bits for each weight.', null, cards({ gb: gb(5), say: '# GB' }));
  step(`GPT-2 writes again. It hesitates between ${n(P.v2)} words, as floats ${n(FLOATS)}.`, at('v2-restore', 'return (groups * scales', 'groups * scales[:, None]'), papers({ v: 'v2', count: 1 }), { key: true, sound: 'yes' });
  return { steps, end: { say: '<b>A large weight now ruins 31 others, not all of them.</b> But the rulers cost a whole bit a weight.', go: 'Next: v3, the real block' } };
}

function v3() {
  const { steps, step } = episode(), r = run(3, UP.weights), g = run(3, G), top = UP.i;
  step('v3 is the block that llama.cpp calls Q4_0: 2 bytes for the scale, 16 bytes for 32 weights.', at('v3-block', 'blocks = np.empty', 'BLOCK'), row({ r, floats: true }), { key: true });
  step('The weight farthest from zero goes to line −8. So all 16 patterns of 4 bits are used.', at('v3-scale', 'scales = peak', 'np.float32(-8)'), row({ r, done: 0, mark: { i: top, text: 'farthest' } }));
  step('It gets **line −8**, although it is above zero. The scale of this block is negative.', at('v3-scale', 'scales = peak', 'peak / np.float32(-8)'), row({ r, mark: { i: top, text: `line ${String(r.levels[top]).replace("-", "−")}` } }), { key: true, sound: 'ride', ask: { text: 'The farthest weight of this block is above zero. **Which line does it get?**', options: [['Line 7', 7], ['Line −8', -8]], truth: r.levels[top] } });
  step('Every other weight jumps to a line between −8 and 7. There is no line 8.', at('v3-levels', 'levels = levels.clip', 'clip(max=15)'), row({ r }));
  step('With the large weight v3 does what v2 does: only its own block is coarse.', at('v3-scale', 'farthest = np.abs', 'argmax(axis=1)'), row(giant(g, { reach: flat, hurt: [0] })));
  step(`A scale is 2 bytes now. That is **4.5 bits** a weight, ${smaller(run(3, W))} times smaller than floats.`, at('v3-block', 'blocks["scale"]', 'scales'), row({ r: run(3, W) }), { key: true });
  step('For the large model that is 39 GB.', null, cards({ gb: gb(4.5), say: '# GB' }));
  step(`GPT-2 hesitates between ${n(P.v3)} words here. The floats: ${n(FLOATS)}.`, null, papers({ v: 'v3', count: 1 }), { sound: 'yes' });
  step('Five files of the same GPT-2. Only v1 is broken.', at('v3-block', 'return blocks.tobytes'), compare({ focus: 'v3' }), { key: true, sound: 'hit' });
  return { steps, end: { say: '<b>4.5 bits a weight, and GPT-2 still writes.</b> Now damage the file yourself.', go: null } };
}

export const stories = [v0, v1, v2, v3];
