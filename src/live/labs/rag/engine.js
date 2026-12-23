/* The search of the lab in small, with the rules of labs/rag/src: words() and BM25 (rank_bm25), the vote of v1, the second
   model's order of v2 and the line of v3. The two models are not here: run.json holds what they said about ten questions and
   every passage, from a real run of labs/rag/scripts/page_run.py. labs/rag/tests/test_page.py runs the Python code on the same
   numbers and has to hand over the same passages. */
import RUN from './run.json' with { type: 'json' };

export const LINE = RUN.line, CANDIDATES = 20, GIVEN = 3, READS = 254, LONG = RUN.long.window, FACTS = { machine: RUN.machine, date: RUN.date, command: RUN.command };

/* a short name for every paragraph of the handbook, so that a strip can be told from the next one on a phone */
export const TITLES = ['Arrival times', 'Check out', 'Dogs welcome', 'Quiet at night', 'Fire rules', 'Firewood', 'Laundry room', 'E-12 door open', 'E-17 no drain', 'E-21 no water', 'E-33 much foam', 'E-40 too hot', 'E-47 drum full', 'E-52 coin stuck', 'E-58 no motor', 'Warm water', 'Internet', 'Power socket', 'Canoe rental', 'Swimming', 'Bicycles', 'Bus to town', 'Kiosk, bread', 'Emergency', 'Rubbish', 'Cabin Heron', 'Cabin Kingfisher', 'Cabin Otter', 'Cabin Badger', 'Cancelling', 'Day visitors', 'Parking', 'Mosquitoes', 'Night foxes', 'Lost and found', 'Playground', 'Kitchen', 'Drinking water', 'Fishing card', 'Storm siren', 'Big groups', 'How to pay', 'Winter', 'Tent to borrow', 'Sauna', 'Film night', 'Cabin keys', 'Gas bottles', 'Camper length', 'Grills', 'Lake walk', 'Old sawmill'];

/* the ten questions, with a short name for the buttons */
export const ASKED = RUN.read.questions.map((q) => q.text);
export const Q = { code: 0, puppy: 1, boat: 2, party: 3, bridge: 4, april: 5, pool: 6, sandals: 7, ill: 8, sauna: 9 };

/* the words of a text, the way v1 counts them */
export const words = (t) => t.toLowerCase().match(/[\p{L}\p{N}_]+/gu) || [];

/* BM25 the way rank_bm25.BM25Okapi does it: k1 1.5, b 0.75, and a word in more than half of the texts counts a quarter of the average */
export function bm25(texts) {
  const docs = texts.map(words), n = docs.length, mean = docs.reduce((s, d) => s + d.length, 0) / n, counts = docs.map((d) => d.reduce((m, w) => m.set(w, (m.get(w) || 0) + 1), new Map())), with_ = new Map();
  for (const c of counts) for (const w of c.keys()) with_.set(w, (with_.get(w) || 0) + 1);
  const rare = new Map(); let sum = 0; for (const [w, df] of with_) { const v = Math.log(n - df + .5) - Math.log(df + .5); rare.set(w, v); sum += v; }
  const floor = .25 * sum / rare.size; for (const [w, v] of rare) if (v < 0) rare.set(w, floor);
  return (question) => { const asked = words(question); return docs.map((d, i) => asked.reduce((s, w) => { const f = counts[i].get(w) || 0; return s + (rare.get(w) || 0) * (f * 2.5 / (f + 1.5 * (1 - .75 + .75 * d.length / mean))); }, 0)); };
}

/* best first, and two equal ones stay in the order of the library */
const best = (scores) => scores.map((score, i) => ({ i, score })).sort((a, b) => b.score - a.score || a.i - b.i);

const made = {};
/* the handbook cut in one of two ways: 'read' as long as the embedder reads, 'long' as long as config.json says */
export function library(cut = 'read') {
  if (made[cut]) return made[cut];
  const run = RUN[cut], passages = run.passages.map((p, i) => ({ i, ...p, title: TITLES[p.document] }));
  /* the walk is too long for one passage, so there are two of them with the same name */
  passages.forEach((p) => { const same = passages.filter((q) => q.document === p.document); if (same.length > 1) p.title = `${TITLES[p.document]} ${same.indexOf(p) + 1}`; });
  return (made[cut] = { cut, passages, questions: run.questions, bm25: bm25(passages.map((p) => p.text)) });
}

export const findMeaning = (lib, q) => best(lib.questions[q].meaning);
export const findWords = (lib, text) => best(lib.bm25(text)).slice(0, CANDIDATES).filter((f) => f.score > 0);

/* v1: place 1 of a list gives 1/61 of a vote, place 2 gives 1/62. `add` is the mistake of the second mission: the scores are added up */
export function vote(lists, add = false) {
  const votes = new Map();
  for (const found of lists) found.forEach((one, at) => votes.set(one.i, (votes.get(one.i) || 0) + (add ? one.score : 1 / (60 + at + 1))));
  return [...votes].map(([i, score]) => ({ i, score })).sort((a, b) => b.score - a.score);
}

/* where the first passage with the answer stands in a list, from 1. 0: it is not there */
export const placeOf = (found, right) => found.findIndex((f) => right.includes(f.i)) + 1;

/* one question to one version. q: the number of a question, or the visitor's own words (then only the word search can run).
   given: what the language model gets. outcome: 'ok' the answer is among them, 'lost' it is not, 'junk' the handbook does not
   say and passages are handed over all the same, 'quiet' it does not say and nothing is handed over */
export function search(q, version, { cut = 'read', line = LINE, add = false } = {}) {
  const lib = library(cut), own = typeof q === 'string', text = own ? q : lib.questions[q].text, right = own ? [] : lib.questions[q].right;
  const meaning = own ? [] : findMeaning(lib, q), byWords = findWords(lib, text), votes = vote([meaning.slice(0, CANDIDATES), byWords], add);
  const reader = own ? [] : lib.questions[q].reader, read = own ? [] : votes.slice(0, CANDIDATES).map((f) => ({ i: f.i, score: reader[f.i] })).sort((a, b) => b.score - a.score);
  const list = own ? byWords : [meaning, votes, read, read][version], given = list.slice(0, GIVEN).filter((f) => version < 3 || own || f.score > line).map((f) => f.i);
  const outcome = own ? 'none' : right.length ? (given.some((i) => right.includes(i)) ? 'ok' : 'lost') : given.length ? 'junk' : 'quiet';
  return { q, text, own, lib, right, meaning, words: byWords, votes, read, list, given, outcome };
}

/* the part of a passage that a question is about: where the first of its telling words stands */
const SMALL = new Set('a an and are at be can do does how i in is it my of on or the there to what when where who you your me we am get did has have somebody something'.split(' '));
export function snippet(passage, text, letters) {
  const t = passage.text; if (t.length <= letters) return { text: t, from: 0 };
  const lower = t.toLowerCase(), hits = words(text).filter((w) => !SMALL.has(w)).map((w) => lower.search(new RegExp(`\\b${w}\\b`))).filter((i) => i >= 0), at = hits.length ? Math.min(...hits) : 0;
  let from = Math.max(0, at - Math.floor(letters / 3)); if (from) from = t.indexOf(' ', from) + 1;
  return { text: (from ? '…' : '') + t.slice(from), from };
}
