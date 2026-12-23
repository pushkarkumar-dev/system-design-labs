/* Does the engine on the page do what the real engine does? This writes down every pass for many different crowds: how long
   it takes, who reads how much, who sits where, who waits, and whose every slot of the memory is. The changed engines of the
   two missions are among them. labs/llm-inference/tests/test_page.py serves the same people with the Python engine.
   node tools/labs_check.mjs llm-inference --write makes the list again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LIMIT, TEXTS, WHERE, createRequest, play } from './engine.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/* one line for each pass, and one for each person at the end */
const line = (p) => `${p.start}-${p.end} reads ${Object.entries(p.reads).map(([k, n]) => k + n).join(' ')} seats ${p.seats.map((s) => s || '.').join(' ')} waits ${p.waiting.join(' ') || 'nobody'} memory ${p.memory}${p.wrong.length ? ` wrong ${p.wrong.join(' ')}` : ''}`;
function run(name, version, who, room, how = {}) {
  const people = who.map(({ name: k, at, prompt, answer, limit, stops, leaves }) => createRequest({ prompt, words: Array(prompt + answer).fill(' x'), stops }, { name: k, at, limit, leaves: leaves ?? Infinity })), { passes } = play(version, people, { ...room, how });
  return { name, version, change: Object.keys(how)[0] || null, ...room, people: who, passes: passes.map(line), ends: people.map((r) => `${r.name} ${r.ended} ${r.said} words, first ${r.first}, last ${r.over}`) };
}
function crowd(random, n, { slots }) {
  const int = (a, b) => a + Math.floor(random() * (b - a + 1)); return Array.from({ length: n }, (_, i) => { const prompt = int(1, 9), answer = int(1, 14), limit = Math.min(int(6, 16), slots - prompt + 1), at = int(0, 12) * 50; return { name: 'ABCDEFGH'[i], at, prompt, answer, limit, stops: answer <= limit && random() < .8, leaves: random() < .15 ? at + int(3, 30) * 50 : null }; });
}
export function cases() {
  const out = [0, 1, 2, 3].map((v) => run(`the five of the page in v${v}`, v, ['Ana', 'Ben', 'Cem', 'Dia', 'Eli'].map((name, i) => ({ name, at: 0, prompt: TEXTS[i].prompt, answer: TEXTS[i].words.length - TEXTS[i].prompt, limit: LIMIT, stops: TEXTS[i].stops, leaves: null })), { seats: 4, slots: 48, block: 4 }));
  for (const v of [0, 1, 2, 3]) for (const seed of v === 3 ? [1, 2, 3, 4, 5] : [1, 2]) { const random = dice(v * 100 + seed), room = { seats: 2 + Math.floor(random() * 3), slots: 32, block: [4, 2, 8, 4, 1][seed - 1] }; out.push(run(`a crowd in v${v}, number ${seed}`, v, crowd(random, 7, room), room)); }
  for (const how of [{ forget: false }, { jump: true }]) for (const seed of [1, 2, 3]) { const random = dice(900 + seed), room = { seats: 4, slots: 32, block: 4 }; out.push(run(`${how.jump ? 'the polite queue' : 'the one who came back'}, number ${seed}`, 3, crowd(random, 8, room), room, how)); }
  return out;
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/llm-inference/tests/page_cases.json'), now = `[\n${cases().map((c) => JSON.stringify(c, null, 1)).join(',\n')}\n]\n`; if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/llm-inference/tests/page_cases.json is not what the page does now: run it with --write, then python -m pytest');
  if (!WHERE.machine || !WHERE.date || !WHERE.command) fail('run.json', 'nobody knows where the texts come from'); if (!TEXTS.some((q) => q.wrong)) fail('run.json', 'the words of the missing line are not there: python -m src.texts');
}
