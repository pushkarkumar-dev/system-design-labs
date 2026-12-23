/* Speculative decoding of labs/speculative-decoding in the browser: the same small language, the same rules, the same
   use of the dice as the Python code. Nothing here knows about pictures. The dice of every case in
   labs/speculative-decoding/tests/page_cases.json were rolled here, and tests/test_page.py plays them again with the
   real code: it has to write the same words, in the same number of calls. */

export const WORDS = 'the a cat dog sits runs on under mat tree and . <end>'.split(' '), END = WORDS.indexOf('<end>');
/* what may follow each word, and how often: the big model */
const SENTENCES = {
  the: { cat: .30, dog: .25, mat: .25, tree: .20 }, a: { dog: .30, tree: .30, cat: .25, mat: .15 }, cat: { sits: .50, runs: .30, and: .15, '.': .05 }, dog: { runs: .50, sits: .30, and: .15, '.': .05 },
  sits: { on: .45, under: .25, '.': .25, and: .05 }, runs: { '.': .35, under: .30, and: .20, on: .15 }, on: { the: .70, a: .30 }, under: { the: .60, a: .40 }, mat: { '.': .75, and: .25 }, tree: { '.': .70, and: .30 },
  and: { the: .45, a: .25, sits: .15, runs: .15 }, '.': { the: .45, '<end>': .30, a: .25 }, '<end>': { the: .60, a: .40 },
};
/* the small model has learned this one sentence, and starts it again when it is over */
const LEARNED = 'the cat sits on the mat .';
export const encode = (t) => t.split(' ').map((w) => WORDS.indexOf(w)), decode = (l) => l.map((t) => WORDS[t]).join(' ');
const sum = (l) => l.reduce((a, b) => a + b, 0), part = (l) => { const s = sum(l); return s ? l.map((v) => v / s) : l; };

export const BIG = WORDS.map((w) => WORDS.map((after) => SENTENCES[w][after] || 0));
const SENTENCE = (() => {
  const seen = encode(LEARNED), rows = WORDS.map(() => WORDS.map(() => 0)), common = WORDS.map(() => 0); seen.forEach((t, i) => { rows[t][seen[(i + 1) % seen.length]]++; common[t]++; });
  return rows.map((r) => part(sum(r) ? r : common));
})();
/* knows 1: a copy of the big model. knows 0: nothing but its sentence */
export const small = (knows) => BIG.map((r, w) => r.map((v, t) => knows * v + (1 - knows) * SENTENCE[w][t]));

/* the dice: chance() is one roll, pick() is one roll. `rolls` keeps them when somebody wants to play them again */
export function createDice(random, rolls = null) {
  const dice = { rolls, last: 0, roll() { const u = dice.last = random(); rolls?.push(u); return u; }, chance: (p) => dice.roll() < p, pick(row) { let c = 0; const up = row.map((v) => (c += v)), r = dice.roll() * c, i = up.findIndex((v) => v > r); return i < 0 ? row.length - 1 : i; } }; return dice;
}

/* ---------- what a call costs: speedup.py ---------- */
export const createCosts = ({ draft = .2, spare = 153, batch = 1 } = {}) => ({ draft, spare, batch, step(calls, tokens) { return calls * this.draft + Math.max(1, this.batch * tokens / this.spare); } });
export const expected = (alpha, K) => { let s = 0; for (let i = 0; i <= K; i++) s += alpha ** i; return s; };
export const net = (alpha, K, costs) => expected(alpha, K) * costs.step(0, 1) / costs.step(K, K + 1);
export function bestK(alpha, costs, most = 8) { let best = 0, top = -1; for (let K = 0; K <= most; K++) { const s = net(alpha, K, costs); if (s > top) { top = s; best = K; } } return best; }

/* ---------- the four versions. Each gives { tokens, guesses, last, calls }: `last` is the word of the big model at the end ----------
   a guess is { token, up: the guess before it or -1, level, n: first, second or third idea, tested, kept, want, have, ball } */
export const missing = (p, q) => { const rest = p.map((v, i) => Math.max(0, v - q[i])); return sum(rest) ? part(rest) : p; };
const without = (q, token) => part(q.map((v, i) => (i === token ? 0 : v)));

export function oneByOne(text, big, dice) { const p = big[text.at(-1)], token = dice.pick(p); return { tokens: [token], guesses: [], last: { token, kind: 'own', from: p }, calls: 0 }; }

export function speculative(text, draft, big, K, dice, how = {}) {
  const guesses = [], tokens = [], fix = how.repair === false ? (p) => p : missing; let at = text.at(-1);
  for (let i = 0; i < K; i++) { const q = draft[at], token = dice.pick(q); guesses.push({ token, up: i - 1, level: i, n: 0, have: q[token], row: q, before: at }); at = token; }
  for (const g of guesses) { const p = big[g.before]; g.tested = true; g.want = p[g.token]; g.kept = dice.chance(g.want / g.have); g.ball = dice.last; if (g.kept) { tokens.push(g.token); continue; } const rest = fix(p, g.row), token = dice.pick(rest); return { tokens: [...tokens, token], guesses, last: { token, kind: 'repair', from: rest }, calls: K }; }
  const p = big[at], token = dice.pick(p); return { tokens: [...tokens, token], guesses, last: { token, kind: K ? 'bonus' : 'own', from: p }, calls: K };
}

const FADE = .95, TRY_AGAIN = 16;
export function createTuner(costs, most = 8) {
  const t = { costs, steps: 0, kept: 1, tested: 2, get alpha() { return t.kept / t.tested; }, choose() { t.steps++; const K = bestK(t.alpha, t.costs, most); return !K && t.steps % TRY_AGAIN === 0 ? 1 : K; }, learn(K, kept) { if (!K) return; t.kept = FADE * t.kept + kept; t.tested = FADE * t.tested + Math.min(kept + 1, K); } }; return t;
}

/* v3: a tree of guesses. Every level is one call of the small model */
export function tree(text, draft, big, width, depth, dice) {
  const guesses = [], after = new Map(), root = text.at(-1); let level = [-1];
  for (let d = 0; d < depth; d++) { const next = []; for (const place of level) { let q = draft[place < 0 ? root : guesses[place].token]; const mine = []; while (mine.length < width && sum(q) > 0) { const token = dice.pick(q); q = without(q, token); mine.push(guesses.length); guesses.push({ token, up: place, level: d, n: mine.length - 1 }); } after.set(place, mine); next.push(...mine); } level = next; }
  const tokens = [], tests = []; let place = -1;
  for (;;) {
    const at = place < 0 ? root : guesses[place].token; let want = big[at], have = draft[at], down = false;
    for (const i of after.get(place) || []) { const g = guesses[i]; g.tested = true; g.want = want[g.token]; g.have = have[g.token]; g.kept = dice.chance(g.want / g.have); g.ball = dice.last; tests.push([g.n, g.kept]); if (g.kept) { tokens.push(g.token); place = i; down = true; break; } want = missing(want, have); have = without(have, g.token); }
    if (!down) { const token = dice.pick(want), kind = !guesses.length ? 'own' : (after.get(place) || []).length ? 'repair' : 'bonus'; return { tokens: [...tokens, token], guesses, last: { token, kind, from: want }, calls: depth, tests }; }
  }
}

const TREE_FADE = .98, SHAPES = [[1, 0]]; for (const w of [1, 2, 3]) for (let d = 1; d < 9; d++) SHAPES.push([w, d]);
export const leaves = (width, depth) => { let n = 0; for (let l = 1; l <= depth; l++) n += width ** l; return n; };
export function createShapes(costs) {
  const t = {
    costs, steps: 0, kept: [1, 1, 1], tested: [2, 2, 2], hit(width) { let wrong = 1; for (let n = 0; n < width; n++) wrong *= 1 - t.kept[n] / t.tested[n]; return 1 - wrong; },
    speed: ([width, depth]) => expected(t.hit(width), depth) / t.costs.step(depth, leaves(width, depth) + 1),
    choose() { t.steps++; let best = SHAPES[0], top = -1; for (const s of SHAPES) { const v = t.speed(s); if (v > top) { top = v; best = s; } } return !best[1] && t.steps % TRY_AGAIN === 0 ? [1, 1] : best; },
    learn(tests) { for (const [n, good] of tests) { t.kept[n] = TREE_FADE * t.kept[n] + (good ? 1 : 0); t.tested[n] = TREE_FADE * t.tested[n] + 1; } },
  }; return t;
}

/* ---------- decoder.py: one text. next() is one step, with what it cost ----------
   how: what a mission changed. repair: false draws again from the big model, cut: false does not cut behind the end */
export function createWriter({ version, prompt = [0], knows = .7, K = 5, costs = createCosts(), dice, end = null, length = Infinity, how = {}, tuner = null }) {
  const w = { version, text: [...prompt], start: prompt.length, costs, K, how, end, length, draft: small(knows), time: 0, calls: 0, draftCalls: 0, guessed: 0, kept: 0, over: false, tuner: tuner || (version === 2 ? createTuner(costs) : version === 3 ? createShapes(costs) : null) };
  w.next = () => {
    let s, k = w.K, shape = null; if (version === 0) s = oneByOne(w.text, BIG, dice); else if (version === 1) s = speculative(w.text, w.draft, BIG, w.K, dice, how); else if (version === 2) { k = w.tuner.choose(); s = speculative(w.text, w.draft, BIG, k, dice, how); w.tuner.learn(k, s.tokens.length - 1); } else { shape = w.tuner.choose(); s = tree(w.text, w.draft, BIG, ...shape, dice); w.tuner.learn(s.tests); }
    s.K = version === 0 ? 0 : k; s.shape = shape; s.cost = w.costs.step(s.calls, s.guesses.length + 1); s.kept = s.tokens.length - 1; w.time += s.cost; w.calls++; w.draftCalls += s.calls; w.guessed += s.guesses.length; w.kept += s.kept;
    /* what comes behind the end was computed, but nobody gets it */
    s.all = s.tokens; s.tokens = s.tokens.slice(0, w.length - (w.text.length - w.start)); const i = w.end === null ? -1 : s.tokens.indexOf(w.end); if (i >= 0 && how.cut !== false) s.tokens = s.tokens.slice(0, i + 1); w.text.push(...s.tokens); w.over = i >= 0 || w.text.length - w.start >= w.length; return s;
  };
  Object.defineProperties(w, { words: { get: () => w.text.length - w.start }, speedup: { get: () => (w.time ? w.words * w.costs.step(0, 1) / w.time : 1) }, new: { get: () => w.text.slice(w.start) } }); return w;
}
