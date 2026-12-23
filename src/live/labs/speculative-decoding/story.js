/* The four episodes of the page, one for each version. The words come out of the real decoder (decoder.js) and the real
   chances. Only the dice are loaded: a story says which word is drawn and where the ball falls, and the decoder throws an
   error when that could not happen. What stays, what goes, what is missing and what it costs is worked out, not written here. */
import { BIG as TABLE, WORDS, bestK, createCosts, createDice, createShapes, createTuner, encode, missing, net, oneByOne, small, speculative, tree } from './decoder.js';
import { BIG, SMALL } from './press.js';
import { count, fan, line, speeds, tested } from './scene.js';

/* dice that fall as the story needs them: the word that is drawn (it has to be possible), or the height of the ball */
function loaded(falls) {
  const dice = createDice(() => 0); let i = 0; dice.pick = (row) => { const t = WORDS.indexOf(falls[i++]); if (!(row[t] > 0)) throw new Error(`${falls[i - 1]} can't be drawn here`); return t; };
  dice.chance = (p) => { dice.last = falls[i++]; return dice.last < p; }; return dice;
}
const name = (t) => (WORDS[t] === '.' ? 'full stop' : WORDS[t]), times = (v) => `${v.toFixed(1)}x`, WAIT = { small: 'v0, one by one' };

/* one episode: the text, the guesses that are open, and step(), which writes down a sentence, a line of code and the picture */
function episode({ text, K = 0, knows = 0, costs = createCosts(), places = 7, tight = places }) {
  const e = { steps: [], K, costs, draft: small(knows), from: 0, lift: 1, call: 0, words: encode(text).map((t, i) => ({ k: 'p' + i, t, i, by: 'you' })), open: [], last: null, lanes: null, pen: null, lit: [] };
  const tokens = () => e.words.map((w) => w.t);
  /* the small model writes. What the big one will say is worked out here too, and shown later */
  e.write = (...falls) => { e.call++; e.last = e.K ? speculative(tokens(), e.draft, TABLE, e.K, loaded(falls)) : oneByOne(tokens(), TABLE, loaded(falls)); const at = e.words.length; e.open = e.last.guesses.map((g, i) => ({ k: `g${e.call}-${i}`, t: g.token, i: at + i, g })); return e.last; };
  /* the ball for guess n. `cols` shows the columns, `ball` lets it fall */
  e.look = (n, ball) => { const o = e.open[n]; o.q = o.g.have; o.p = o.g.want; if (ball) { o.ball = o.g.ball * o.g.have; o.state = o.g.kept ? 'stay' : 'go'; } return o; };
  /* the guesses that stay become text, and the big model adds its own word */
  e.settle = () => { const at = e.words.length, kept = e.open.filter((o) => o.g.kept); e.words.push(...kept.map((o) => ({ k: o.k, t: o.t, i: o.i, by: 'small' })), { k: `b${e.call}`, t: e.last.last.token, i: at + kept.length, by: 'big' }); e.open = []; };
  e.cost = () => e.costs.step(e.last.calls, e.last.guesses.length + 1);
  /* a lane of time: what one step took, or one block for each lift */
  e.lane = (title, short, s, says, more) => ({ name: title, short, blocks: [...Array.from({ length: s.calls }, (_, i) => [e.costs.draft, SMALL, null, true]), [e.costs.step(0, s.guesses.length + 1), BIG, says, true]], ...more });
  e.view = (more = {}) => line({
    from: e.from, places, tight, words: [...e.words], guesses: e.open.map((o, n) => ({ ...o, focus: more.focus === n, dim: more.dim?.includes(n) })), say: true,
    press: { lit: more.lit || e.lit, lift: e.lift, name: 'Big model', ...more.press }, pen: e.pen, lanes: e.lanes, empty: more.empty, gone: more.gone, jolt: more.jolt, bars: e.bars, memory: e.memory, near: more.near === undefined ? e.near : more.near,
  });
  e.step = (say, at, { view, ask, sound = 'step', key = false, ...more } = {}) => { e.steps.push({ say, at, view: view || e.view(more), ask, sound, key }); };
  return e;
}

const five = (from) => [0, 1, 2, 3, 4].map((i) => from + i);
function v0() {
  const e = episode({ text: 'the' }), S = 'v0-step', { step } = e, blocks = [], place = [{ x: 1.9, w: 9.5, y: 4.5, gap: .74 }, { w: 5.85, y: 3.85, gap: .62 }], lane = () => { e.lanes = { total: 5.5, slow: true, place, rows: [{ name: 'Time', short: 'Time', blocks: [...blocks] }] }; };
  const drop = (word) => { const s = e.write(word); e.lift = 0; e.lit = [e.words.length]; e.settle(); blocks.push([e.cost(), BIG, WORDS[s.last.token], true]); lane(); };
  e.near = [[11.75, 6.05], [6.9, 5.3]]; e.lit = [1]; step('Somebody waits for an answer, and this big model writes it. So far there is one word.', [S, 'def one_by_one(', 'context'], { empty: [1] });
  drop('cat'); step('The press comes down, and the next word is there: cat.', [S, 'return [dice.pick(chances)]', 'dice.pick(chances)'], { sound: 'hit', jolt: .7 });
  e.lift = 1; e.lit = [2]; step('For the next word it has to go up again, with all of its weights. **That is the slow part.**', [S, 'chances = target(context)', 'target(context)'], { key: true, sound: 'ride', empty: [2] });
  drop('sits'); step('Down again: sits. Two words, two lifts.', [S, 'return [dice.pick(chances)]', 'dice.pick(chances)'], { sound: 'hit', jolt: .7 });
  for (const w of ['on', 'the', 'mat']) drop(w); step('On, the, mat. Five words took five lifts, one after the other.', ['write', 'new = step(text)', 'step(text)'], { sound: 'hit', jolt: .7, key: true });
  const seats = e.costs.spare; e.lift = 1; step(`Look at its lamps. In the time of one lift it could work on ${seats} words, and only one lamp is on.`, ['time', 'check = max(', 'tokens / self.spare'], { sound: 'soft' });
  const all = e.costs.step(0, 5) / e.costs.step(0, 1); e.lift = 0; e.lit = five(1); e.lanes = { total: 5.5, slow: true, place, rows: [{ name: 'One by one', short: 'v0', blocks: [...blocks], dim: true }, { name: 'All at once', short: 'All', blocks: [[all, BIG, 'five words', true]] }] };
  step('As long as one word. The lift takes the time, not the number of words under it.', ['time', 'check = max(', 'max(1.0, self.batch * tokens / self.spare)'], { sound: 'yes', key: true, jolt: .7, ask: { text: 'Now all five words go under the press at once. **How long does that take?**', options: [['As long as five words', 5], ['Twice as long as one', 2], ['As long as one word', 1]], truth: all } });
  e.from = 5; e.lift = 1; e.lit = [6]; e.lanes = null; step('But it can only work on words that are there, and the next five are not written yet.', [S, 'chances = target(context)', 'context'], { empty: five(e.words.length), sound: 'soft' });
  return { steps: e.steps, end: { bad: true, say: `<b>Five words, five lifts.</b> There are lamps for ${seats} words, and nobody who writes ahead.`, go: 'Next: v1, somebody guesses' } };
}

function v1() {
  const e = episode({ text: 'the', K: 5 }), G = 'v1-guess', C = 'v1-check', { step } = e, first = e.words.length, REST = { rest: true };
  e.near = [[14, 5.1], [8, 4.4]]; e.pen = { i: 1, name: 'Small model' }; step('Here is a small model. It is quick, and it knows one sentence by heart.', [G, 'chances = draft(', 'draft(context + guesses)'], { empty: five(1) });
  const s = e.write('cat', 'sits', 'on', 'the', 'mat', .3, .36, .8, 'under'); e.pen = { i: 5.4, name: 'Small model' };
  step('It writes five words ahead. They are glass: nobody knows yet if they are right.', [G, 'guesses.append(', 'dice.pick(chances)'], { sound: 'ride' });
  e.pen = REST; e.lift = 0; e.lit = [...five(1), 6]; step('The big model looks at all five in one lift. Now it knows what it wants at each of these places.', [C, 'p = target(', 'target(context + guesses)'], { sound: 'hit', jolt: .8, key: true });
  e.near = null; e.lift = 1; e.lit = []; e.look(0); step('First guess: cat. The small model says cat 50 times in 100, the big one 30 times.', [C, 'good = p[i][guess]', 'p[i][guess] / q[i][guess]'], { focus: 0, sound: 'soft' });
  e.look(0, true); step('A ball falls on the orange column, anywhere on it. It ends below the line, so cat stays.', [C, 'if dice.chance(good):', 'dice.chance(good)'], { focus: 0, sound: 'yes', key: true });
  e.look(1, true); step('Sits: 100 against 50. This ball ends below the line as well, and sits stays.', [C, 'if dice.chance(good):', 'dice.chance(good)'], { focus: 1, sound: 'yes' });
  e.look(2, true); step('On: 100 against 45. This time the ball ends above the line, and the guess has to go.', [C, 'if dice.chance(good):', 'dice.chance(good)'], { focus: 2, sound: 'no', key: true });
  const fall = e.open.slice(2).map((q) => q.k), got = s.tokens.length; e.settle(); step('Three. The two behind it fall without a test, and the big model puts its own word in the gap.', [C, 'return guesses[:i]', 'guesses[:i] + [dice.pick(repair)]'], { gone: fall, lit: [3], sound: 'hit', key: true, ask: { text: 'The third of five guesses was wrong. **How many new words does this lift give?**', options: [['None', 0], ['Two', 2], ['Three', 3]], truth: got } });
  const race = (now, says) => { const list = e.words.slice(-now.tokens.length); e.lanes = { total: 3.3, slow: true, rows: [{ name: 'v0, one by one', short: 'v0', dim: true, blocks: list.map((w) => [e.costs.step(0, 1), BIG, WORDS[w.t], true]) }, e.lane('v1, five ahead', 'v1', now, says)] }; };
  race(s, 'one lift for three words'); step('Five quick guesses and one lift. For the same three words v0 needs three lifts.', ['time', 'return draft_calls', 'draft_calls * self.draft + check'], { sound: 'yes' });
  /* the same place, 100 times */
  const p = TABLE[0], q = e.draft[0], hundred = (v) => Math.round(v * 100), N = encode('cat dog mat tree'), said = N.map((t) => ({ name: WORDS[t], t, want: hundred(p[t]), list: [] })), show = (piles, want) => count({ piles, want, title: 'The first guess, 100 times', short: '100 times' });
  for (const t of said) for (let i = 0; i < hundred(q[t.t]); i++) t.list.push({ k: `h${t.t}-${i}`, tone: SMALL }); const many = said.reduce((n, t) => n + Math.max(0, t.list.length - t.want), 0);
  step('Is this still the text of the big model? Take the first place, 100 times. The small one says cat 50 times, mat 50 times.', [G, 'guesses.append(', 'dice.pick(chances)'], { view: show(said), sound: 'soft', key: true });
  const judged = said.map((t) => ({ ...t, list: t.list.map((b, i) => ({ ...b, solid: i < t.want, hurt: i >= t.want })) })); step(`The lines are what the big model wants. Above them the balls say no, ${many} times in all.`, [C, 'if dice.chance(good):', 'dice.chance(good)'], { view: show(judged, true), sound: 'no' });
  const rest = missing(p, q), loose = judged.flatMap((t) => t.list.filter((b) => b.hurt)), right = judged.map((t) => ({ ...t, list: t.list.filter((b) => !b.hurt) })); let i = 0; for (const t of right) for (let n = Math.round(rest[t.t] * many); n > 0; n--) t.list.push({ ...loose[i++], hurt: false, solid: true, tone: BIG });
  step(`And exactly these ${many} are missing: 25 dogs and 20 trees. Every repair is drawn from what is missing.`, ['v1-missing', 'rest = (p - q)', '(p - q).clamp(min=0)'], { view: show(right, true), sound: 'hit', key: true });
  /* a good day and a bad day */
  e.near = [[14, 5.1], [8, 4.4]]; e.lanes = null; e.from = 3; e.lift = 0; e.lit = [...five(4), 9]; e.write('the', 'cat', 'sits', 'on', 'the', .5, .4, .2, .1, .6, 'tree'); e.settle();
  step('On a good day all five stay, and the big model adds one of its own: six words in one lift.', [C, 'return guesses + [', 'guesses + [dice.pick(bonus)]'], { sound: 'hit', jolt: .8 });
  e.near = null; e.from = 9; e.lift = 1; e.lit = []; const bad = e.write('the', 'cat', 'sits', 'on', 'the', .2, '.'); e.look(0, true); step('On a bad day the first guess is wrong already. After tree the big model never says the.', [C, 'if dice.chance(good):', 'dice.chance(good)'], { focus: 0, dim: [1, 2, 3, 4], sound: 'no' });
  const gone = e.open.map((x) => x.k); e.settle(); race(bad, 'one lift for one word'); step('All five fall. Five guesses and a lift, and all of that for one full stop.', ['time', 'return draft_calls', 'draft_calls * self.draft + check'], { gone, lit: [10], sound: 'off', key: true });
  return { steps: e.steps, got, end: { bad: true, say: '<b>The text is right, but not always sooner.</b> With a weak small model v1 loses against v0.', go: 'Next: v2, as far as it pays' } };
}

/* what v2 knows: every guess that was tested, how good each number of guesses would be, and the one it takes */
const say = (n, big) => { const w = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'][n]; return big ? w[0].toUpperCase() + w.slice(1) : w; };
function watcher(costs) {
  const tuner = createTuner(costs), list = [], w = { tuner, learn(K, kept) { tuner.learn(K, kept); for (const t of list) t.age++; for (let i = 0; i < Math.min(kept + 1, K); i++) list.push({ k: list.length, good: i < kept, age: 0 }); } };
  w.memory = () => tested(list, tuner.alpha); w.bars = (c = costs, mark = true) => speeds(tuner.alpha, c, mark); return w;
}
function v2() {
  const e = episode({ text: 'the cat sits on the mat .', places: 8, tight: 7 }), L = 'v2-learn', H = 'v2-choose', { step } = e, w = watcher(e.costs), REST = { rest: true }, show = () => { e.memory = w.memory(); e.bars = w.bars(); };
  for (const o of e.words) o.by = 'small'; for (const kept of [5, 4, 2, 4, 5]) w.learn(5, kept); e.K = w.tuner.choose(); show(); e.from = 5; e.pen = REST; const quiet = () => { e.bars = w.bars(undefined, false); };
  step(`The text was about a cat, and nearly every guess was good. ${say(e.K, true)} guesses pay best, so v2 makes ${say(e.K)}.`, [H, 'return K', 'return K'], { empty: [7, 8, 9, 10, 11] });
  const lift = (...falls) => { e.K = w.tuner.choose(); return e.write(...falls); };
  e.words.push({ k: 'x0', t: WORDS.indexOf('the'), i: 7, by: 'big' }, { k: 'x1', t: WORDS.indexOf('dog'), i: 8, by: 'big' }); e.from = 7; quiet(); let s = e.write('the', 'cat', 'sits', 'on', 'the', .6, 'runs'); e.pen = { i: 13, name: 'Small model' };
  step('Now the text says dog. The small model has never read that word, and it still guesses five words ahead.', ['v1-check', 'p = target(', 'target(context + guesses)'], { sound: 'ride' });
  e.pen = REST; e.lift = 0; e.lit = five(9); e.open[0].state = 'go'; step('The first guess is wrong. After dog the big model never says the.', ['v1-check', 'if dice.chance(good):', 'dice.chance(good)'], { focus: 0, dim: [1, 2, 3, 4], sound: 'no', jolt: .8 });
  let gone = e.open.map((o) => o.k); const seen = s.guesses.filter((g) => g.tested).length; w.learn(e.K, s.kept ?? s.tokens.length - 1); e.memory = w.memory(); e.settle(); e.lift = 1; e.lit = [9];
  step('One. The four behind it fell without a test, so they tell nothing about the small model.', [L, 'tested = min(kept + 1, K)', 'min(kept + 1, K)'], { gone, sound: 'off', key: true, ask: { text: 'Five guesses are gone. v2 counts how many were good. **How many of them were tested?**', options: [['All five', 5], ['One', 1], ['None', 0]], truth: seen } });
  const k0 = e.K, k1 = bestK(w.tuner.alpha, e.costs); show(); e.lit = []; step(`The bars show how fast each number of guesses would be. The best one moves from ${say(k0)} to ${say(k1)}.`, ['v2-best', 'return max(', 'max(range(most + 1), key=speed)'], { key: true });
  quiet(); s = lift('the', 'cat', 'sits', 'on', .5, 'under'); e.open[0].state = 'go'; e.lift = 0; e.lit = [10, 11, 12, 13]; step('Four guesses, and the first one is wrong again.', [H, 'K = optimal_K(', 'optimal_K('], { focus: 0, dim: [1, 2, 3], sound: 'no', jolt: .8 });
  gone = e.open.map((o) => o.k); w.learn(e.K, s.tokens.length - 1); e.settle(); show(); e.lift = 1; e.lit = []; step(`Now ${say(bestK(w.tuner.alpha, e.costs))} pay best. Every bad guess makes the next step more careful.`, [L, 'self.tested = FADE', 'FADE * self.tested'], { gone, sound: 'soft' });
  /* the real dice from here on, until one guess is the best number */
  const real = createDice(dice(10)); let n = 0; while (bestK(w.tuner.alpha, e.costs) > 1 && n < 60) { n++; e.K = w.tuner.choose(); e.call++; e.last = speculative(e.words.map((o) => o.t), e.draft, TABLE, e.K, real); const at = e.words.length; e.open = e.last.guesses.map((g, i) => ({ k: `g${e.call}-${i}`, t: g.token, i: at + i, g })); w.learn(e.K, e.last.tokens.length - 1); e.settle(); }
  e.K = 1; e.from = e.words.length - 6; show(); const top = net(w.tuner.alpha, 1, e.costs); e.lit = [e.words.length - 1];
  step(`${n} lifts later it writes one word ahead. That is the best it can do here: ${times(top)} the speed of v0.`, ['v2-best', 'return max(', 'max(range(most + 1), key=speed)'], { sound: 'yes', key: true });
  const slow = createCosts({ draft: .7 }); e.bars = w.bars(slow); e.lit = []; const zero = bestK(w.tuner.alpha, slow); step('And if the small model were not so small? A guess costs more than it brings, and the best number is zero.', ['time', 'return draft_calls', 'draft_calls * self.draft'], { sound: 'soft', key: !zero });
  e.bars = w.bars(slow, false); e.lift = 0; e.K = 0; e.lit = [e.words.length]; const a = e.words.length; e.call++; e.last = oneByOne(e.words.map((o) => o.t), TABLE, real); e.settle(); step('Then v2 is v0. Every 16 lifts it tries one guess all the same, because the text may change again.', [H, 'if K == 0 and', 'self.steps % TRY_AGAIN == 0'], { sound: 'hit', jolt: .8, lit: [a] });
  return { steps: e.steps, end: { say: '<b>It only stops the loss.</b> With a weak small model v2 is hardly faster than v0.', go: 'Next: v3, a second idea', bad: true } };
}

/* a fair die from a number, so that every visitor sees the same */
function dice(seed) { return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function v3() {
  const e = episode({ text: 'the cat', knows: .5 }), F = 'v3-follow', { step } = e, width = 2, depth = 2, REST = { rest: true }, W = (t) => WORDS.indexOf(t);
  const s = tree([W('the'), W('cat')], e.draft, TABLE, width, depth, loaded(['sits', 'runs', 'on', 'under', 'under', '.', .84, .55, .4, 'the'])), nodes = s.guesses.map((g, i) => ({ k: 'n' + i, t: g.token, up: g.up, level: g.level })), under = (i, top) => { for (let q = i; q >= 0; q = nodes[q].up) if (q === top) return true; return false; };
  let own = null, cols = null; const see = (more = {}) => fan({ words: [...e.words], depth, nodes: nodes.map((n) => ({ ...n })), own, cols, pen: e.pen, lanes: e.lanes, near: cols || e.lanes ? null : [[10.9, 5.6], [8, 4.75]], ...more, press: { lift: 1, name: 'Big model', ...more.press } });
  const put = (say, at, more, extra) => step(say, at, { view: see(more), ...extra });
  nodes.forEach((n) => { n.dim = true; }); put('After cat the small model thinks of sits, and a little of runs. So far it could write only one of them.', ['v3-grow', 'rows = draft(', 'draft(tree.tokens, tree.parents)'], { upto: 1 });
  nodes.forEach((n) => { n.dim = false; }); e.pen = { name: 'Small model' }; put('v3 writes both. The text splits here, and every idea gets a line of its own.', ['v3-grow', 'tree.after[place] = add_guesses', 'add_guesses(tree, place, width, dice)'], { upto: 1 }, { sound: 'ride' });
  put('Both lines go on: on or under after sits, under or a full stop after runs.', ['v3-grow', 'for _ in range(depth):', 'range(depth)'], { upto: 2 }, { sound: 'ride' });
  e.pen = REST; const most = Math.max(...s.guesses.map((g) => g.level)) + 2, line3 = s.guesses.findIndex((g) => g.level === 1); put('Three. Only one line can become the text: two guesses, and one word of the big model.', [F, 'return [token] + follow(', '[token] + follow('], { line: line3 }, { key: true, sound: 'soft', ask: { text: 'Six guesses under one lift. **How many new words can they give at most?**', options: [['Seven', 7], ['Six', 6], ['Three', 3]], truth: most } });
  const deep = s.guesses.findIndex((g) => g.level === 1 && g.up === 1); put('One lift for all six. Every word sees only its own line, as if the others were not there.', ['v3-mask', 'sees[i] = sees[parent]', 'sees[parent]'], { line: deep, press: { lift: 0, on: true } }, { key: true, sound: 'hit', jolt: .8 });
  const show = (i) => { const g = s.guesses[i]; return { k: i, t: g.token, q: g.have, p: g.want, ball: g.ball * g.have, stay: g.kept }; }, [a, b] = [show(0), show(1)], hundred = (v) => Math.round(v * 100);
  cols = [a]; nodes[0].state = 'go'; nodes[0].focus = true; nodes.forEach((n, i) => { if (i && under(i, 0)) n.dim = true; }); put(`First idea: sits, ${hundred(a.q)} against ${hundred(a.p)}. The ball ends above the line. It goes, and its two followers go with it.`, [F, 'good = dice.chance(', 'want[token] / have[token]'], {}, { sound: 'no' });
  cols = [a, b]; const lost = nodes.map((n, i) => (under(i, 0) ? n.k : null)).filter(Boolean); nodes[0].focus = false; nodes[1].state = 'stay'; nodes[1].focus = true; put(`Second idea: runs. It is checked against what is missing now: ${hundred(b.p)} in 100, and it has ${hundred(b.q)}. It stays.`, [F, 'want = missing(want, have)', 'missing(want, have)'], {}, { key: true, sound: 'yes' });
  nodes[1].focus = false; const kept = s.guesses.findIndex((g) => g.level === 1 && g.kept); nodes[kept].state = 'stay'; nodes.forEach((n) => { if (!n.state) n.dim = true; }); own = { k: 'own', t: s.last.token, level: s.tokens.length - 1, up: kept }; cols = null;
  put('This line goes on. Under stays as well, and the big model adds a word of its own.', [F, 'return [token] + follow(', 'follow(guess, tree, p, dice)'], { light: true }, { sound: 'hit' });
  const list = s.tokens.map((t) => [e.costs.step(0, 1), BIG, WORDS[t], true]); e.lanes = { total: 3.3, slow: true, rows: [{ name: 'v0, one by one', short: 'v0', dim: true, blocks: list }, { name: 'v3, six guesses', short: 'v3', blocks: [...Array.from({ length: s.calls }, () => [e.costs.draft, SMALL, null, true]), [e.costs.step(0, s.guesses.length + 1), BIG, 'one lift for three words', true]] }] };
  put('Three words in one lift, although the first idea was wrong. v2 would have got one.', ['time', 'return draft_calls', 'draft_calls * self.draft + check'], { light: true }, { sound: 'yes', key: true });
  /* a full server */
  for (const [i, t] of s.tokens.entries()) e.words.push({ k: i < s.tokens.length - 1 ? nodes[i ? kept : 1].k : 'own', t, i: 2 + i, by: i < s.tokens.length - 1 ? 'small' : 'big' }); const people = 200, full = createCosts({ batch: people }), alone = full.step(0, 1), six = full.step(depth, s.guesses.length + 1); e.lanes = null; e.pen = REST; e.lift = 0;
  e.near = [[14, 5.1], [8, 4.4]]; step(`Now ${people} people use this model at once. Every lamp is taken, without a single guess.`, ['time', 'check = max(', 'self.batch * tokens / self.spare'], { press: { used: full.spare, hot: .5 }, lit: [5], sound: 'soft', key: true, jolt: .8, gone: lost });
  e.near = null; e.lanes = { total: 10, slow: true, rows: [{ name: 'No guesses', short: 'None', blocks: [[alone, BIG, null, true]], say: `${alone.toFixed(1)} lifts` }, { name: 'Six for each', short: 'Six', blocks: [...Array.from({ length: depth }, () => [full.draft, SMALL, null, true]), [six - depth * full.draft, BIG, 'one word and six guesses for everybody', true]], brief: 'for everybody', say: `${six.toFixed(1)}` }] };
  step(`Guesses are not free any more. Six for everybody, and the lift takes ${Math.round(six / alone)} times as long.`, ['time', 'check = max(', 'self.batch * tokens / self.spare'], { press: { used: full.spare, hot: 1 }, sound: 'no' });
  const shape = createShapes(full).choose(), none = shape[1] === 0; e.lift = 1; e.lanes = null; e.near = [[14, 5.1], [8, 4.4]]; step(none ? 'So v3 makes its tree smaller, down to nothing. On a full server it is v0 again.' : 'The tree stays.', ['v3-shape', 'return tokens / self.costs', 'self.costs.step(depth, guesses + 1)'], { press: { used: full.spare, hot: .5 }, lit: [5], sound: 'yes', key: true });
  return { steps: e.steps, end: { say: '<b>Guessing lives from lamps that are free.</b> It makes one answer quicker, and a full server slower.', go: null } };
}

export const stories = [v0, v1, v2, v3];
