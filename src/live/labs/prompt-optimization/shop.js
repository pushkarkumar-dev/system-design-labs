/* The shop, the toy model and the four versions, with the same rules as the Python files in labs/prompt-optimization:
   tickets.py, toy_llm.py, v0 to v3 and optimizer.py. The dice are Python's own (random.Random), so seed 0 is the same
   shop here and in a terminal. No pictures. tests/test_page.py checks that both sides agree (see check.mjs). */

export const TEAMS = ['billing', 'shipping', 'returns', 'account'];
export const RULES = ['refund', 'address', 'voucher', 'customs'];
export const TOPICS = {
  invoice: ['billing', ['The invoice shows the wrong price for my {thing}.', 'Please send me the invoice for the {thing}.', 'You took the money for my {thing} twice.']],
  parcel: ['shipping', ['Where is the parcel with my {thing}?', 'The parcel with the {thing} went to my neighbour.', 'My {thing} is three days late.']],
  password: ['account', ['I forgot my password and cannot order the {thing}.', 'The password mail does not arrive, I want my {thing}.', 'I cannot sign in to buy a {thing}.']],
  exchange: ['returns', ['I want to exchange my {thing}.', 'Can I exchange the {thing} for a bigger one?', 'The {thing} is too small for me.']],
  refund: ['returns', ['When do I get the refund for my {thing}?', 'The refund for the {thing} is too low.', 'I want my money back for the {thing}.']],
  address: ['shipping', ['I moved, please change the address for my {thing}.', 'The address on the order for the {thing} is wrong.', 'Send the {thing} to my office, not to my home.']],
  voucher: ['account', ['The voucher does not work for the {thing}.', 'I got a voucher, can I use it for a {thing}?', 'The code for ten percent off the {thing} fails.']],
  customs: ['billing', ['The customs office has my {thing}.', 'The customs form for the {thing} is missing.', 'My {thing} is stuck at the border.']],
};
const THINGS = 'kettle lamp jacket backpack tent blanket radio clock chair mirror teapot scarf'.split(' ');
export const INSTRUCTION = 'Which team takes care of this ticket? Answer with one word: billing, shipping, returns or account.';
export const DEMOS = 5, FEW = 5;

/* ---------- random.Random of CPython: the Mersenne Twister, and the ways it draws ---------- */
export function createRandom(seed = 0) {
  const mt = new Uint32Array(624), key = []; let s = Math.abs(Math.trunc(seed)), at = 625;
  do { key.push(s % 4294967296 >>> 0); s = Math.floor(s / 4294967296); } while (s);
  mt[0] = 19650218; for (let i = 1; i < 624; i++) mt[i] = Math.imul(1812433253, mt[i - 1] ^ (mt[i - 1] >>> 30)) + i;
  let i = 1, j = 0;
  for (let k = Math.max(624, key.length); k; k--) { mt[i] = (mt[i] ^ Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1664525)) + key[j] + j; i++; j++; if (i >= 624) { mt[0] = mt[623]; i = 1; } if (j >= key.length) j = 0; }
  for (let k = 623; k; k--) { mt[i] = (mt[i] ^ Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1566083941)) - i; i++; if (i >= 624) { mt[0] = mt[623]; i = 1; } }
  mt[0] = 0x80000000;
  const word = () => {
    if (at >= 624) { for (let k = 0; k < 624; k++) { const y = (mt[k] & 0x80000000) | (mt[(k + 1) % 624] & 0x7fffffff); mt[k] = mt[(k + 397) % 624] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0); } at = 0; }
    let y = mt[at++]; y ^= y >>> 11; y ^= (y << 7) & 0x9d2c5680; y ^= (y << 15) & 0xefc60000; return (y ^ (y >>> 18)) >>> 0;
  };
  const random = () => { const a = word() >>> 5, b = word() >>> 6; return (a * 67108864 + b) / 9007199254740992; };
  const below = (n) => { const bits = 32 - Math.clz32(n); let r = word() >>> (32 - bits); while (r >= n) r = word() >>> (32 - bits); return r; };
  const choice = (list) => list[below(list.length)];
  /* k different ones of 0 .. n-1 */
  const places = (n, k) => {
    let size = 21; if (k > 5) size += 4 ** Math.ceil(Math.log(k * 3) / Math.log(4));
    if (n <= size) { const pool = Array.from({ length: n }, (_, q) => q), out = []; for (let q = 0; q < k; q++) { const p = below(n - q); out.push(pool[p]); pool[p] = pool[n - q - 1]; } return out; }
    const seen = new Set(); for (let q = 0; q < k; q++) { let p = below(n); while (seen.has(p)) p = below(n); seen.add(p); } return [...seen];
  };
  const sample = (list, k) => places(list.length, k).map((q) => list[q]);
  const weighted = (list, weights) => { let sum = 0; const cum = weights.map((w) => (sum += w)), x = random() * sum; let q = 0; while (q < list.length - 1 && cum[q] <= x) q++; return list[q]; };
  return { random, below, choice, places, sample, weighted };
}

/* ---------- tickets.py ---------- */
export function tickets(count, seed) {
  const dice = createRandom(seed), names = Object.keys(TOPICS);
  return dice.places(90000, count).map((q) => {
    const number = 10000 + q, topic = dice.choice(names), [team, sentences] = TOPICS[topic], sentence = dice.weighted(sentences, [4, 4, 2]), thing = dice.choice(THINGS);
    return { ticket: `Order ${number}: ${sentence.replace('{thing}', thing)}`, team, topic, thing, line: names.indexOf(topic) * 3 + sentences.indexOf(sentence) };
  });
}
export function shop(seed = 0, pool = 20, validation = 40, test = 100, hidden = 1000) {
  const every = tickets(pool + validation + test + hidden, seed); let at = 0; const pile = (n) => every.slice(at, (at += n));
  return { pool: pile(pool), validation: pile(validation), test: pile(test), hidden: pile(hidden) };
}

/* ---------- toy_llm.py: the model ---------- */
const LITTLE = new Set('i my me a an the and or not to for of at on in it is does do had got get can cannot with who when where what please you your want one order'.split(' '));
const IDEAS = { billing: 'invoice price money refund voucher code percent', shipping: 'parcel neighbour late send days customs border', returns: 'exchange bigger small back', account: 'password mail sign address' };
export const OTHER_NAMES = { billing: 'payments', shipping: 'delivery', returns: 'exchanges', account: 'login' };
const SKIP = new Set([...LITTLE, ...THINGS, 'team']), known = new Map();
export function important(text) {
  let w = known.get(text); if (!w) { w = new Set((text.toLowerCase().match(/[a-z]+/g) || []).filter((x) => !SKIP.has(x))); if (known.size > 6000) known.clear(); known.set(text, w); } return w;
}
const shared = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n; };
function likeAnExample(ticket, demos) {
  let best = null, most = 0;
  for (const demo of demos) { const [text, team = ''] = demo.split('\nTeam: '), n = shared(ticket, important(text)); if (n > most) [best, most] = [team.trim(), n]; }
  return best;
}
export function ownIdea(ticket) {
  let best = null, most = -1; for (const [team, words] of Object.entries(IDEAS)) { const n = shared(ticket, new Set(words.split(' '))); if (n > most) [best, most] = [team, n]; } return best;
}
export function toyLlm(prompt) {
  const parts = prompt.split('Ticket: '), last = parts.pop(), ticket = important(last), team = likeAnExample(ticket, parts.slice(1)) || ownIdea(ticket);
  return parts.join('').includes(team) ? ` ${team}` : ` ${OTHER_NAMES[team]}`;
}

/* ---------- v0: a prompt, an answer, a score ---------- */
export function promptText(prompt, ticket) {
  return [prompt.instruction, ...prompt.demos.map((d) => `Ticket: ${d.ticket}\nTeam: ${d.team}`), `Ticket: ${ticket}\nTeam:`].join('\n\n');
}
export const answer = (llm, prompt, ticket) => (llm(promptText(prompt, ticket)).split(/\s+/).filter(Boolean)[0] || '').replace(/^[.,:]+|[.,:]+$/g, '').toLowerCase();
export const marks = (llm, prompt, examples) => examples.map((e) => answer(llm, prompt, e.ticket) === e.team);
export const share = (list) => list.filter(Boolean).length / list.length;
export const score = (llm, prompt, examples) => share(marks(llm, prompt, examples));

/* ---------- v1 and v2 ---------- */
export const firstDemos = (pool, instruction = INSTRUCTION) => ({ instruction, demos: pool.slice(0, DEMOS) });
export function trial(llm, pool, validation, dice, instructions = [INSTRUCTION]) {
  const prompt = { instruction: dice.choice(instructions), demos: dice.sample(pool, DEMOS) };
  const right = marks(llm, prompt, validation);
  return { prompt, right, score: share(right) };
}
export const search = (llm, pool, validation, trials, dice, instructions) => Array.from({ length: trials }, () => trial(llm, pool, validation, dice, instructions));
/* the first of the best, like max() in Python */
export const winner = (history) => history.reduce((best, t) => (t.score > best.score ? t : best), history[0]);
export function bestOf(prompts, examples, truth) {
  const comb = (n, k) => { let c = 1; for (let i = 0; i < k; i++) c = (c * (n - i)) / (i + 1); return c; };
  let average = 0, below = 0, one = 0;
  for (let k = 0; k <= examples; k++) { one += comb(examples, k) * truth ** k * (1 - truth) ** (examples - k); average += (k / examples) * (one ** prompts - below); below = one ** prompts; }
  return average;
}

/* ---------- v3: a limit for the calls, and tickets that had no part in the choice ---------- */
export class OutOfCalls extends Error {}
export function limited(llm, calls) {
  const f = (prompt) => { if (f.left <= 0) throw new OutOfCalls('no calls left'); f.left--; f.used++; return llm(prompt); };
  f.left = calls; f.used = 0; return f;
}
/* `how` is for the missions: envelope false tests the winner with the choosing tickets, aside false keeps no calls back */
export function honestSearch(llm, data, trials, dice, calls = 5000, instructions, how = {}) {
  const test = how.envelope === false ? data.validation : data.test, inner = limited(llm, calls - (how.aside === false ? 0 : test.length)), history = [];
  try { for (let i = 0; i < trials; i++) history.push(trial(inner, data.pool, data.validation, dice, instructions)); } catch (e) { if (!(e instanceof OutOfCalls)) throw e; }
  if (!history.length) throw new RangeError(`${calls} calls are not enough for one trial and the test`);
  const best = winner(history);
  return { prompt: best.prompt, chosenWith: best.score, score: score(llm, best.prompt, test), trials: history.length, history };
}

/* ---------- optimizer.py: the switch ---------- */
export function optimize(version, llm, data, { seed = 0, trials = 10, calls = 5000, instructions = [INSTRUCTION], how } = {}) {
  const counted = limited(llm, calls), few = data.validation.slice(0, FEW), dice = createRandom(seed);
  let prompt, says, done = 1;
  if (version === 0) { prompt = { instruction: instructions[0], demos: [] }; says = score(counted, prompt, few); }
  else if (version === 1) { prompt = firstDemos(data.pool, instructions[0]); says = score(counted, prompt, few); }
  else if (version === 2) { const best = winner(search(counted, data.pool, few, trials, dice, instructions)); prompt = best.prompt; says = best.score; done = trials; }
  else { const r = honestSearch(counted, data, trials, dice, calls, instructions, how); prompt = r.prompt; says = r.score; done = r.trials; }
  return { prompt, says, truth: score(llm, prompt, data.hidden), trials: done, calls: counted.used };
}

/* ---------- the truth, fast: how toy_llm answers a ticket when the five examples are given by their place in the pile.
   For the instruction of the lab, which names all four teams. check.mjs compares it with toyLlm itself. ---------- */
/* the words that two tickets share only depend on their two sentences, not on the order number or the thing.
   So there is one small table for all 24 sentences */
const LINES = Object.values(TOPICS).flatMap(([, sentences]) => sentences);
let table = null;
function shares() {
  if (!table) { const words = LINES.map((s) => important(s.replace('{thing}', ''))); table = { pair: words.map((a) => words.map((b) => shared(a, b))), own: words.map(ownIdea) }; }
  return table;
}
export function quick(data, pile) {
  const { pair, own } = shares(), rows = data[pile].map((e) => ({ n: data.pool.map((d) => pair[e.line][d.line]), own: own[e.line], team: e.team }));
  const right = (row, set) => { let best = null, most = 0; for (const d of set) if (row.n[d] > most) { most = row.n[d]; best = data.pool[d].team; } return (best ?? row.own) === row.team; };
  return { rows, right, marks: (set) => rows.map((r) => right(r, set)), score: (set) => { let n = 0; for (const r of rows) if (right(r, set)) n++; return n / rows.length; } };
}
/* which example the model copies for a ticket, or -1 when it goes by its own idea */
export function copies(data, set, ticket) {
  const w = important(ticket); let best = -1, most = 0; for (const d of set) { const n = shared(w, important(data.pool[d].ticket)); if (n > most) { most = n; best = d; } } return best;
}
