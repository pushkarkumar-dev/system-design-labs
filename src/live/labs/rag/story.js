/* The four episodes of the search, and the pictures they are made of. Every place and score comes from engine.js, which orders
   the numbers of a real run. scene() turns one search into a view of strips.js. live.js uses it too. */
import { GIVEN, LINE, Q, library, placeOf, search, snippet, words } from './engine.js';

export const WHO = 'Nora';
const short = (n) => n.toFixed(1), two = (n) => n.toFixed(2), three = (n) => n.toFixed(3);
const SPEC = {
  m: { id: 'm', name: 'By meaning', short: 'Meaning', sub: 'how alike the numbers are', subShort: 'alike', of: (r) => r.meaning, score: two },
  w: { id: 'w', name: 'By words', short: 'Words', sub: 'the words they share', subShort: 'same words', of: (r) => r.words, score: short },
  b: { id: 'b', name: 'Both lists vote', short: 'Votes', sub: 'only the places count', subShort: 'by place', of: (r) => r.votes, score: three },
  f: { id: 'b', name: 'Found by v1', short: 'Found', sub: 'the 20 that get read', subShort: 'best 20', of: (r) => r.votes, score: three },
  x: { id: 'x', name: 'Read again', short: 'Read', sub: 'question and strip together', subShort: 'the reader', of: (r) => r.read, score: short, of_: 'b' },
};

/* one card: the strip at a place of a list */
function row(r, f, place, score, more = {}) {
  const p = r.lib.passages[f.i], cut = snippet(p, r.text, 90), readTo = p.read < p.text.length ? Math.max(0, p.read - cut.from + (cut.from ? 1 : 0)) : undefined;
  return { i: f.i, place, title: p.title, text: cut.text, score, right: r.right.includes(f.i), unread: p.read / p.text.length, readTo, ...more };
}
/* a column: the whole list, best first. The strip with the answer is always in it, at its real place */
export function column(r, key, { upTo = Infinity, hot = null, asked = null, verdict = null, sorted = true } = {}) {
  const spec = SPEC[key]; let list = spec.of(r).slice(0, 20);
  if (key === 'x' && !sorted) list = r.votes.slice(0, 20).map((v) => ({ i: v.i, score: r.lib.questions[r.q].reader[v.i] }));
  const rows = list.map((f, k) => row(r, f, k + 1, k < upTo ? spec.score(f.score) : '', { hot: hot === f.i || (asked !== null && k === asked), hits: key === 'w' ? [...new Set(words(r.text))] : [] }));
  if (key !== 'x') for (const i of r.right) if (!rows.some((x) => x.i === i)) { const all = spec.of(r), at = all.findIndex((f) => f.i === i); rows.push(row(r, { i }, at < 0 ? 0 : at + 1, at < 0 ? (key === 'w' ? 'not found' : 'not listed') : spec.score(all[at].score), { hits: key === 'w' ? [...new Set(words(r.text))] : [] })); }
  return { id: spec.id, name: spec.name, short: spec.short, sub: spec.sub, subShort: spec.subShort, of: spec.of_, rows, verdict };
}

/* what the language model gets, in words */
export function verdict(r) {
  if (r.outcome === 'ok') return { text: 'The answer goes to the model', short: 'Answer in', tone: 'ok' };
  if (r.outcome === 'lost') return { text: r.given.length ? 'The answer is not in the three' : 'The answer is thrown away', short: 'Missed', tone: 'bad' };
  if (r.outcome === 'junk') return { text: r.given.length === 1 ? 'A strip, but no answer in it' : 'Three strips, no answer', short: 'No answer', tone: 'bad' };
  if (r.outcome === 'quiet') return { text: 'The model is not asked', short: 'Not asked', tone: 'ok' };
  return { text: 'Only the word search ran', short: 'Words only', tone: 'plain' };
}
export const stamp = (col) => ({ col, text: 'The handbook does not say', short: 'Not in the book' });
export const lineAt = (col, column_, line) => ({ col, above: column_.rows.filter((x) => Number(x.score) > line).length, text: `line at ${line}` });

/* the pile of strips: every passage with the numbers of its meaning */
export const pile = (cut, right = [], look = 'stack', more = {}) => ({ look, right, slips: library(cut).passages.map((p) => ({ i: p.i, title: p.title, values: p.numbers, read: p.read, length: p.text.length })), ...more });
export const card = (r, numbers = false) => ({ who: WHO, text: r.text, ...(numbers && !r.own ? { numbers: r.lib.questions[r.q].numbers } : {}) });
export function scene(r, cols, more = {}) {
  return { ask: card(r), pile: pile(r.lib.cut, r.right), cols, ...more };
}

/* ---------- v0: by meaning ---------- */
function v0() {
  const code = search(Q.code, 0), puppy = search(Q.puppy, 0), top = code.meaning[0].i, place = placeOf(code.meaning, code.right), P = code.lib.passages, right = code.right;
  const m = (more, r = code) => column(r, 'm', more);
  return {
    steps: [
      { say: 'Nora’s wet washing is stuck in a machine at the campsite. The display says **E-47**.', at: ['v0-find', 'def find('], view: { ask: card(code), machine: 'E-47' }, sound: 'soft' },
      { key: true, say: 'The campsite has a handbook. The helper cuts it into **54 strips**, each a few sentences long.', at: ['v0-cut', 'passages.append'], sound: 'ride', view: { ask: card(code), pile: pile('read', right, 'grid') } },
      { say: 'Before anybody asks, a small model turns every strip into **384 numbers**. Like meaning, like numbers.', at: ['v0-window', 'self.embedder.encode'], sound: 'soft', view: { ask: card(code), pile: pile('read', right, 'grid', { numbers: true }) } },
      { say: 'Nora’s question gets its **384 numbers** too. Such a row of numbers is called an **embedding**.', at: ['v0-find', 'library.models.vectors'], sound: 'step', view: { ask: card(code, true), pile: pile('read', right, 'grid', { numbers: true }) } },
      { key: true, say: `**E-52 comes first:** the coin is stuck. The strip for E-47, with the green edge, is only **${place}th**.`, at: ['v0-find', 'np.argsort'], sound: 'no',
        ask: { text: 'Nora asks about **E-47**. Which strip do you think search by meaning puts first?', options: [['The strip about E-47', right[0]], ['The one about E-52', 13], ['The one about washing', 6]].filter((o, k, all) => all.findIndex((p) => p[1] === o[1]) === k), truth: top },
        view: scene(code, [m({ hot: top })]) },
      { say: `For the model both are one thing: an error message on a washing machine. **${two(code.meaning[0].score)}** and **${two(code.meaning[place - 1].score)}**.`, at: ['v0-find', 'scores = library.vectors'], sound: 'soft', view: scene(code, [m({ hot: right[0] })]) },
      { say: 'The best three strips go to a language model, which writes the answer. **E-47 is not among them.**', at: ['v0-find', 'return [Found'], sound: 'no', view: scene(code, [m({ verdict: verdict(code) })]) },
      { key: true, say: 'Meaning is strong elsewhere. Nora asks about her **puppy**, and **Dogs are welcome** comes first.', at: ['v0-find', 'scores = library.vectors'], sound: 'yes', view: scene(puppy, [m({ hot: puppy.right[0], verdict: verdict(puppy) }, puppy)]) },
    ],
    end: { say: `v0 finds what means the same. A code means little to it, so <b>E-47 lands behind ${P[top].title.slice(0, 4)}</b> and two more.`, go: 'Next: search by words too', bad: true },
  };
}

/* ---------- v1: by meaning and by words ---------- */
function v1() {
  const code = search(Q.code, 1), puppy = search(Q.puppy, 1), right = code.right, place = placeOf(code.meaning, right), rival = code.meaning[0].i, after = placeOf(puppy.votes, puppy.right);
  const m = (r, more) => column(r, 'm', more), w = (r, more) => column(r, 'w', more), b = (r, more) => column(r, 'b', more);
  const empty = { id: 'w', name: 'By words', short: 'Words', sub: 'the words they share', subShort: 'same words', rows: [] };
  return {
    steps: [
      { say: 'Nora asks about E-47 again. This time a second search runs beside the first one: **by words**.', at: ['v1-find', 'by_words = find_words'], view: scene(code, [m(code), empty]), sound: 'soft' },
      { key: true, say: 'It counts the words that the question and a strip share. A word that few strips have counts more.', at: ['v1-words', 'get_scores'], sound: 'ride', view: scene(code, [m(code), w(code)]) },
      { say: '**47** stands in one strip only. By words, E-47 is first. This way of counting is called **BM25**.', at: ['v1-words', 'np.argsort'], sound: 'yes', view: scene(code, [m(code, { hot: right[0] }), w(code, { hot: right[0] })]) },
      { key: true, say: `**E-47 wins.** Place ${place} and place 1 beat a strip that is first in only one of the two lists.`, at: ['v1-vote', 'votes[one.index] +='], sound: 'yes',
        ask: { text: `E-47 is **1st** by words and **${place}th** by meaning. E-52 is **1st** by meaning, lower by words. Who wins?`, options: [['The strip about E-47', right[0]], ['The strip about E-52', rival]], truth: code.votes[0].i },
        view: scene(code, [m(code), w(code), b(code, { hot: right[0] })], { threads: true }) },
      { say: `Scores of ${two(code.meaning[0].score)} and ${short(code.words[0].score)} cannot be added. So only places vote: **1/61** for a 1st place, **1/62** for a 2nd.`, at: ['v1-vote', 'votes[one.index] +='], sound: 'step', view: scene(code, [m(code), w(code), b(code, { hot: right[0] })], { threads: true }) },
      { say: 'The model gets the E-47 strip now. Nora takes a third of her washing out, and the machine runs.', at: ['v1-find', 'return vote'], sound: 'yes', view: scene(code, [m(code), w(code), b(code, { verdict: verdict(code) })], { threads: true }) },
      { key: true, say: 'Next Nora asks about **Pepper**, her puppy. By meaning, **Dogs are welcome** is first again.', at: ['v1-find', 'by_meaning = v0.find'], sound: 'soft', view: scene(puppy, [m(puppy, { hot: puppy.right[0] }), empty]) },
      { say: 'By words, **can** and **bring** match tents, saunas and bicycles. The word **puppy** stands nowhere.', at: ['v1-words', 'if scores[i] > 0'], sound: 'step', view: scene(puppy, [m(puppy), w(puppy)]) },
      { key: true, say: `**${after}th.** A strip that both lists put somewhere beats a strip that only one list puts first.`, at: ['v1-vote', 'return [Found'], sound: 'no',
        ask: { text: 'The dog strip is **1st** by meaning, and not in the word list. Where is it after the vote?', options: [['Still 1st', 1], ['2nd or 3rd', 2], ['Not in the best three', 4]], truth: after > GIVEN ? 4 : after > 1 ? 2 : 1 },
        view: scene(puppy, [m(puppy), w(puppy), b(puppy, { hot: puppy.right[0] })], { threads: true }) },
      { say: 'The model gets three other strips. Nobody has read the question next to the dog strip.', at: ['v1-find', 'return vote'], sound: 'no', view: scene(puppy, [m(puppy), w(puppy), b(puppy, { verdict: verdict(puppy) })], { threads: true }) },
    ],
    end: { say: 'The vote knows <b>places</b> and nothing else. A first place that means little counts like a good one.', go: 'Next: read them again', bad: true },
  };
}

/* ---------- v2: a second model reads question and strip together ---------- */
function v2() {
  const puppy = search(Q.puppy, 2), pool = search(Q.pool, 2), before = placeOf(puppy.votes, puppy.right), after = placeOf(puppy.read, puppy.right);
  const f = (r, more) => column(r, 'f', more), x = (r, more) => column(r, 'x', more), empty = { id: 'x', name: 'Read again', short: 'Read', sub: 'question and strip together', subShort: 'the reader', rows: [] };
  return {
    steps: [
      { say: 'Pepper again. v1 collects its **20 best** strips. Now a second model gets to read them.', at: ['v2-find', 'v1.find(library'], view: scene(puppy, [f(puppy), empty]), sound: 'soft' },
      { key: true, say: 'It reads the **question and one strip together**, as one text, and gives the pair one score.', at: ['v2-read', 'self.reader.predict'], sound: 'step', view: scene(puppy, [f(puppy), x(puppy, { sorted: false, upTo: 1, asked: 0 })], { threads: true }) },
      { say: 'Strip after strip. That is one run of the model for each, so it only gets the best 20.', at: ['v2-find', 'library.models.read'], sound: 'soft', view: scene(puppy, [f(puppy), x(puppy, { sorted: false })], { threads: true }) },
      { key: true, say: '**1st.** It reads that a puppy is a dog, and that **welcome** answers **can I bring**.', at: ['v2-find', 'return sorted'], sound: 'yes',
        ask: { text: `The dog strip is **${before}th** on the list. Where does it stand after the reading?`, options: [[`Still ${before}th`, before], ['1st', 1], ['Further down', 9]], truth: after },
        view: scene(puppy, [f(puppy), x(puppy, { hot: puppy.right[0] })], { threads: true }) },
      { say: 'Nora has her answer. Reading again like this is **reranking**, and the reader is a **cross-encoder**.', at: ['v2-find', 'return sorted'], sound: 'yes', view: scene(puppy, [f(puppy), x(puppy, { verdict: verdict(puppy) })], { threads: true }) },
      { key: true, say: 'Nora asks one more thing: **is there a swimming pool?** The handbook says nothing about one.', at: ['v2-find', 'v1.find(library'], sound: 'soft', view: scene(pool, [f(pool), empty]) },
      { say: `**Three.** Swimming, the dogs and a walk. All score near **${short(pool.read[0].score)}**, and nobody looks at the scores.`, at: ['v2-find', 'return sorted'], sound: 'no',
        ask: { text: 'No strip answers this question. How many strips does v2 hand to the language model?', options: [['None', 0], ['One', 1], ['Three', 3]], truth: pool.given.length },
        view: scene(pool, [f(pool), x(pool)], { threads: true }) },
      { say: 'The model now has a question and three wrong strips. Whatever it says, it says from them.', at: ['v2-find', 'return sorted'], sound: 'no', view: scene(pool, [f(pool), x(pool, { verdict: verdict(pool) })], { threads: true }) },
    ],
    end: { say: 'v2 orders the strips well. But it <b>always hands over three</b>, also when none of them fits.', go: 'Next: draw a line', bad: true },
  };
}

/* ---------- v3: a strip has to be good enough ---------- */
function v3() {
  const pool = search(Q.pool, 3), puppy = search(Q.puppy, 3), sandals = search(Q.sandals, 3), sauna = search(Q.sauna, 3);
  const x = (r, more) => column(r, 'x', more), lined = (r, more = {}, extra = {}) => { const c = x(r, more); return scene(r, [c], { line: lineAt('x', c, LINE), ...extra }); };
  const top = sandals.read[placeOf(sandals.read, sandals.right) - 1].score;
  return {
    steps: [
      { say: 'The reader’s score says how well a strip fits. Here is the swimming pool, as v2 read it.', at: ['v3-line', 'found = v2.find'], view: scene(pool, [x(pool)]), sound: 'soft' },
      { key: true, say: `So v3 draws a **line at ${LINE}**. A strip has to score above it to be handed over.`, at: ['v3-line', 'if one.score > LINE'], sound: 'ride', view: lined(pool) },
      { key: true, say: '**Nothing is above the line**, so the language model is not asked at all. Nora reads that the handbook does not say.', at: ['v3-answer', 'return NOTHING'], sound: 'hit',
        ask: { text: 'The three best strips for the pool all score about **-10**. What does the model get now?', options: [['All three strips', 3], ['Only the best one', 1], ['Nothing, it is not asked', 0]], truth: pool.given.length },
        view: lined(pool, { verdict: verdict(pool) }, { stamp: stamp('x') }) },
      { say: `Her puppy still passes. The dog strip scores **${short(puppy.read[0].score)}**, a little above the line.`, at: ['v3-line', 'if one.score > LINE'], sound: 'yes', view: lined(puppy, { verdict: verdict(puppy), hot: puppy.right[0] }) },
      { say: 'At night the foxes take Nora’s sandals. The reader puts the strip about the foxes in **2nd** place.', at: ['v3-line', 'found = v2.find'], sound: 'soft', view: scene(sandals, [x(sandals, { hot: sandals.right[0] })]) },
      { key: true, say: `**No.** It scores ${short(top)}, below the line. v3 says the handbook does not know, and it does.`, at: ['v3-line', 'if one.score > LINE'], sound: 'no',
        ask: { text: 'The fox strip is **2nd** after the reading. Does v3 hand it to the model?', options: [['Yes, it is 2nd', 'ok'], ['No', 'lost']], truth: sandals.outcome },
        view: lined(sandals, { verdict: verdict(sandals), hot: sandals.right[0] }, sandals.given.length ? {} : { stamp: stamp('x') }) },
      { say: `The score is not a percentage. On a list of 92 questions with an answer, this line throws **19 right strips** away.`, at: ['v3-line', 'if one.score > LINE'], sound: 'soft', view: lined(sandals, { verdict: verdict(sandals), hot: sandals.right[0] }, sandals.given.length ? {} : { stamp: stamp('x') }) },
      { say: `And the sauna strip scores **${short(sauna.read[0].score)}**. It says when the sauna is warm, and not how warm. It passes.`, at: ['v3-line', 'return ['], sound: 'step', view: lined(sauna, { verdict: verdict(sauna), hot: sauna.read[0].i }) },
    ],
    end: { say: 'v3 can <b>say that it does not know</b>. The line also loses right strips, and it only asks how well a strip fits.', go: null, bad: false },
  };
}

export const stories = [v0, v1, v2, v3];
