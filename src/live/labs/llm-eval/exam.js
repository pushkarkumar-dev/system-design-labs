/* The harness of the lab in small, with the same rules as labs/llm-eval/src. The questions are little sums, the two
   models are toys whose real quality we choose, and everything that judges them is the lab's code written again:
   read the letter (v0), ask for the chance of each letter and take the habit out (v1), error bars and the comparison
   question by question (v2), throw out what was in the training text (v3). check.mjs hands the answers of these models
   to the real harness, which has to come to the same marks and the same verdict. No pictures here. */
export const LETTERS = ['A', 'B', 'C', 'D'], RUN = 13, VERSIONS = 4;

/* dice from a name: the same name gives the same numbers, on every computer */
export function dice(name) {
  let s = 2166136261; for (const c of String(name)) s = Math.imul(s ^ c.charCodeAt(0), 16777619);
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pick = (d, list) => list[Math.floor(d() * list.length)];

/* ---------- the questions: questions.py, `sums` ---------- */
const STORIES = [
  ['A box holds {a} red and {b} blue marbles. How many marbles are in the box?', 'There are {b} blue marbles and {a} red ones in one box. What is the total?', '{a} red + {b} blue marbles?'],
  ['A bus carries {a} people and {b} more get on. How many people is that now?', '{b} passengers join {a} others who are already on a bus. How many does it carry then?', 'Bus: {a}, and {b} more?'],
  ['A farmer picks {a} apples on Monday and {b} on Tuesday. How many is that?', 'On Tuesday a farmer brings home {b} apples, the day before it was {a}. What is the sum?', '{a} apples + {b} apples?'],
  ['A shelf has {a} books about birds and {b} about fish. How many books is that?', '{b} fish books share a shelf with {a} bird books. How many are there together?', '{a} bird + {b} fish books?'],
];
const fill = (words, a, b) => words.replace('{a}', a).replace('{b}', b);
function one(story, a, b, d) {
  const right = a + b, near = [right - 10, right - 2, right - 1, right + 1, right + 2, right + 10];
  const choices = [0, 1, 2].map(() => near.splice(Math.floor(d() * near.length), 1)[0]); choices.splice(Math.floor(d() * 4), 0, right);
  const [text, other, short] = STORIES[story].map((w) => fill(w, a, b));
  return { text, other, short, choices: choices.map(String), answer: LETTERS[choices.indexOf(right)] };
}
export function sums(count, seed = 0) {
  const d = dice(`sheet ${seed}`), seen = new Set(), questions = [];
  while (questions.length < count) { const s = Math.floor(d() * 4), a = 11 + Math.floor(d() * 88), b = 11 + Math.floor(d() * 88), k = `${s} ${a} ${b}`; if (!seen.has(k)) { seen.add(k); questions.push(one(s, a, b, d)); } }
  const examples = [[0, 9, 8], [1, 7, 10], [2, 10, 5], [3, 6, 9]].map(([s, a, b]) => one(s, a, b, d));
  return { questions, examples };
}

/* ---------- the prompt: v0_read_letter.py ---------- */
export const ask = (q) => [`Question: ${q.text}`, ...q.choices.map((c, i) => `${LETTERS[i]}. ${c}`), 'Answer:'].join('\n');
export const prompt = (examples, q) => [...examples.map((e) => `${ask(e)} ${e.answer}`), ask(q)].join('\n\n');
export const NOTHING = { text: 'N/A', choices: ['N/A', 'N/A', 'N/A', 'N/A'] };
const lastQuestion = (p) => p.slice(p.lastIndexOf('Question: ') + 10).split('\n')[0];

/* ---------- a model whose quality we know: toy_model.py ----------
   chatty: in this share of its answers it names the choice, not the letter. likesA: how many times it prefers the letter A.
   seen: it knows these by heart. lucky: it happens to get these right */
export function toyModel(questions, { skill, seed, chatty = 0, likesA = 1, seen = [], lucky = [] }) {
  const sheet = new Map(questions.map((q) => [q.text, q])), known = new Set([...seen, ...lucky].map((q) => q.text));
  const thinks = (q) => {
    const d = dice(`${seed} answer ${q.text}`), hard = dice(`hard ${q.text}`)(), luck = d() < .5 ? hard : d();
    const t = luck < skill || known.has(q.text) ? q.answer : pick(d, LETTERS.filter((x) => x !== q.answer)), sure = .3 + .6 * d();
    return LETTERS.map((x) => (x === t ? sure : (1 - sure) / 3));
  };
  const chances = (p) => { const q = sheet.get(lastQuestion(p)), c = q ? thinks(q) : [.25, .25, .25, .25]; c[0] *= likesA; const all = c[0] + c[1] + c[2] + c[3]; return Object.fromEntries(LETTERS.map((x, i) => [x, c[i] / all])); };
  const write = (p) => {
    const c = chances(p), letter = best(c), q = sheet.get(lastQuestion(p)); if (!q) return letter;
    const d = dice(`${seed} style ${q.text}`), choice = q.choices[LETTERS.indexOf(letter)];
    if (d() < chatty) return pick(d, [`${choice}, I am quite sure.`, `Let me think. It must be ${choice}`]);
    return pick(d, [letter, `${letter}. ${choice}`, `(${letter})`, `The answer is ${letter}.`]);
  };
  return { chances, write };
}
export const best = (chances) => LETTERS.reduce((b, x) => (chances[x] > chances[b] ? x : b), 'A');

/* ---------- v0: look for a letter ---------- */
const ALONE = String.raw`([ABCD])(?=\W*$|[.:)*]|,? (?:is|because)\b)`;
const FORMS = [new RegExp(String.raw`^\W*` + ALONE), new RegExp(String.raw`(?:[Aa]nswer|[Oo]ption|[Cc]hoice|\bis):?\s\W*` + ALONE)];
export function readLetter(text) {
  const line = text.trim().split('\n')[0];
  for (const form of FORMS) { const found = form.exec(line); if (found) return found[1]; }
  return null;
}

/* ---------- v1: the chance of each letter, divided by the habit ---------- */
export function fairChances(model, examples, q, habit = model.chances(prompt(examples, NOTHING))) {
  const chances = model.chances(prompt(examples, q));
  return Object.fromEntries(LETTERS.map((x) => [x, chances[x] / habit[x]]));
}

/* ---------- v2: how much of it is luck ---------- */
export function wilson(right, count) {
  if (!count) return [0, 1];
  const z = 1.96, middle = (right + z * z / 2) / (count + z * z), spread = right * (count - right) / count + z * z / 4, half = z * Math.sqrt(spread) / (count + z * z);
  return [Math.max(0, middle - half), Math.min(1, middle + half)];
}
const percentile = (sorted, q) => { const i = q / 100 * (sorted.length - 1), lo = Math.floor(i); return sorted[lo] + (sorted[Math.min(lo + 1, sorted.length - 1)] - sorted[lo]) * (i - lo); };
/* draws the sample again with repeats, as many as before, and gives the average of each draw. The wins, losses and
   ties are all that matter, so a draw is a count */
export function drawAgain(wins, losses, count, random, draws = 2000) {
  const means = new Array(draws), pw = wins / count, pl = (wins + losses) / count;
  for (let j = 0; j < draws; j++) { let s = 0; for (let i = 0; i < count; i++) { const x = random(); if (x < pw) s++; else if (x < pl) s--; } means[j] = s / count; }
  return means;
}
export const disagree = (a, b) => ({ onlyB: a.reduce((n, x, i) => n + (!x && b[i] ? 1 : 0), 0), onlyA: a.reduce((n, x, i) => n + (x && !b[i] ? 1 : 0), 0) });
/* how much better is b? Each side gets one imagined win: after 3 wins against 0 no draw would ever show a loss */
export function compare(a, b, random = dice('draws')) {
  const { onlyB, onlyA } = disagree(a, b);
  const means = drawAgain(onlyB + 1, onlyA + 1, a.length + 2, random), sorted = [...means].sort((x, y) => x - y);
  return { mean: a.length ? (onlyB - onlyA) / a.length : 0, low: percentile(sorted, 2.5), high: percentile(sorted, 97.5), luck: (means.filter((m) => m <= 0).length + 1) / (means.length + 1), means, onlyA, onlyB };
}
export const better = (a, b) => (a === b ? 'tie' : a > b ? 'a' : 'b');
/* only when all of the error bar is on one side. `how.strict`: a bar that touches zero counts as one side */
export const judge = (gap, how = {}) => ((how.strict ? gap.low < 0 && 0 < gap.high : gap.low <= 0 && 0 <= gap.high) ? 'tie' : better(0, gap.mean));

/* ---------- v3: questions that stand in the training text ---------- */
export const split = (text, how = {}) => (how.lower === false ? text : text.toLowerCase()).match(/\w+/g) || [];
const runs = (words, size) => { const out = []; for (let i = 0; i + size <= words.length; i++) out.push(words.slice(i, i + size).join(' ')); return out; };
export function removeLeaked(questions, documents, how = {}) {
  const index = new Map();
  return questions.filter((q) => {
    const words = split(q.text, how), size = Math.min(RUN, words.length);
    if (!index.has(size)) index.set(size, new Set(documents.flatMap((d) => runs(split(d, how), size))));
    return !runs(words, size).some((r) => index.get(size).has(r));
  });
}
export const trainingText = (questions, otherWords = false) => questions.map((q) => `Hello, who can help? ${(otherWords ? q.other : q.text).toUpperCase()} I think it is ${q.choices[LETTERS.indexOf(q.answer)]}!`);

/* ---------- the switch: harness.py ---------- */
export function answers(version, model, questions, examples) {
  if (!version) return questions.map((q) => readLetter(model.write(prompt(examples, q))));
  const habit = model.chances(prompt(examples, NOTHING));
  return questions.map((q) => best(fairChances(model, examples, q, habit)));
}
export function evaluate(version, a, b, sheet, documents = [], random = dice('draws'), how = {}) {
  const kept = version === 3 ? removeLeaked(sheet.questions, documents, how) : sheet.questions;
  const stay = new Set(kept), gone = sheet.questions.map((q) => !stay.has(q));
  // `how.guess`: where no letter can be read, the expected one is taken (the mistake of a mission)
  const marks = [a, b].map((m) => answers(version, m, kept, sheet.examples).map((letter, i) => (how.guess && letter === null ? kept[i].answer : letter) === kept[i].answer));
  const scores = marks.map((m) => { const right = m.filter(Boolean).length, [low, high] = version > 1 ? wilson(right, m.length) : [null, null]; return { right, count: m.length, share: m.length ? right / m.length : 0, low, high }; });
  const gap = version > 1 ? compare(marks[0], marks[1], random) : null;
  const said = gap ? judge(gap, how) : better(scores[0].right, scores[1].right);
  return { a: scores[0], b: scores[1], gap, said, removed: gone.filter(Boolean).length, gone, marks, kept };
}
