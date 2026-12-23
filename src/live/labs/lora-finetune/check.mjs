/* Does the model on the page come to the same words as the lab? This writes down what the page's trainings and servers do.
   labs/lora-finetune/tests/test_page.py does the same with the Python code. After a change of the page:
   node tools/labs_check.mjs lora-finetune --write */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, NEWER, PLAIN, QUESTIONS, RUN, SIZE, START, TRAINED, createServer, encode, finetune, forget, learn, wordOf, write } from './model.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const packed = (list) => Buffer.from(list.buffer, list.byteOffset, list.byteLength).toString('base64'), short = (v) => +v.toPrecision(5);
const startFor = (rank) => { const random = dice(rank); return Float32Array.from({ length: rank * SIZE }, () => (random() * 2 - 1) / 8); };
const OWN = ['hello my friend, your box is on the bus.', ...PLAIN.slice(1)];

/* rank 0 is v0: a whole copy learns. from: what A looks like before the first step */
function lesson(name, answers, rank, from) {
  forget(RUN.words.length); learn(answers.join(' ')); const m = finetune(answers, rank ? { rank, from } : { strips: false }), at = rank ? [1, 2, 10, 50, 100] : [1, 2, 10, 60], says = QUESTIONS.map((q) => (rank ? write(q, BASE.W, m) : write(q, m.W)));
  return { name, answers, rank, ...(rank ? { A: packed(from) } : {}), steps: at, losses: at.map((i) => short(m.losses[i - 1])), learned: m.learned, kept: m.kept, says: rank === 1 ? null : says, right: says.filter((s, i) => s === answers[i]).length };
}
/* asks: [before which pass, who, which question]. Every pass is written down as [number of the ask, word] */
const ASKS = [[0, 'harbour', 0], [0, 'manor', 1], [2, 'granny', 0], [3, 'harbour', 2], [3, 'yogi', 1], [4, 'robot', 0], [9, 'manor', 2], [14, 'harbour', 1]];
function serve(version, how = {}) {
  const q = createServer({ version, how }), log = [], answers = []; for (const who of Object.keys(TRAINED)) q.add(who, version ? TRAINED[who] : { W: BASE.W });
  for (let pass = 0; answers.length < ASKS.length || answers.some((a) => !a.done); pass++) { for (const [at, who, k] of ASKS) if (at === pass) answers.push(q.ask(who, QUESTIONS[k], { n: answers.length })); const was = q.wearing; q.come(); if (version === 2 && q.wearing !== was) log.push(['wear', q.wearing]); const out = q.pass(); if (out.length) log.push(['pass', ...out.map(([a, w]) => [a.n, w])]); }
  return { version, lock: how.lock !== false, asks: ASKS, log, says: answers.map((a) => a.words.map(wordOf).join(' ')), passes: q.passes, swaps: q.swaps, numbers: q.numbers() };
}
function cases() {
  const V = RUN.voices, lessons = [lesson('pirate, all weights', V.harbour.answers, 0), lesson('butler, all weights', V.manor.answers, 0), ...Object.keys(V).map((who) => lesson(who, V[who].answers, 4, START)), lesson('your own bot', OWN, 4, START), lesson('rank 1', V.harbour.answers, 1, startFor(1)), lesson('rank 2', V.manor.answers, 2, startFor(2)), lesson('rank 8', V.yogi.answers, 8, startFor(8)), lesson('both strips start at zero', V.manor.answers, 4, new Float32Array(4 * SIZE))]; forget(RUN.words.length);
  return { made: 'node tools/labs_check.mjs lora-finetune --write', lessons, servers: [serve(2), serve(3), serve(2, { lock: false })], refused: !createServer({ version: 2, base: NEWER }).add('harbour', TRAINED.harbour), end: encode('<end>')[0] };
}
/* the same words and nearly the same numbers: the last digits depend on the machine */
const same = (a, b) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= 1e-3 * Math.max(1e-2, Math.abs(a)) : a && b && typeof a === 'object' && typeof b === 'object' ? Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => same(a[k], b[k])) : a === b);

export default function check({ fail, write: save, root }) {
  const file = join(root, 'labs/lora-finetune/tests/page_cases.json'), now = cases();
  if (save) writeFileSync(file, JSON.stringify(now) + '\n'); else if (!existsSync(file) || !same(JSON.parse(readFileSync(file, 'utf8')), now)) fail('cases', 'labs/lora-finetune/tests/page_cases.json is not what the page does now: run it with --write, then python -m pytest');
  if (/STAND-IN/.test(RUN.machine)) fail('run', 'run.json is not a real run of the lab');
}
