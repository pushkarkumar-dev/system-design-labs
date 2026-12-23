/* Does the decoder on the page do what the lab's code does? This writes down texts of the page, together with every roll of
   the dice. labs/speculative-decoding/tests/test_page.py plays the same rolls with the Python code, and has to get the same
   words in the same number of calls. node tools/labs_check.mjs speculative-decoding --write makes the list again. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { END, createCosts, createDice, createWriter, decode, encode } from './decoder.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/* six digits are enough, and both sides read exactly the same number */
const short = (random) => () => Math.floor(random() * 1e6) / 1e6;
function cases() {
  const out = []; let seed = 0;
  for (const version of [0, 1, 2, 3]) for (const knows of version ? [0, .3, .7, 1] : [0]) for (const [draft, batch] of version ? [[.2, 1], [.7, 1], [.2, 200]] : [[.2, 1], [.2, 200]]) for (const end of [null, END]) {
    if (end && draft === .7) continue; const K = version === 1 ? [1, 5, 8][seed % 3] : 5, prompt = encode(['the', 'the cat', 'a dog sits'][seed % 3]), rolls = [];
    const w = createWriter({ version, prompt, knows, K, costs: createCosts({ draft, batch }), dice: createDice(short(dice(++seed)), rolls), end, length: version === 3 ? 14 : 40 }); while (!w.over) w.next();
    out.push({ version: `v${version}`, knows, K, draft, batch, end: !!end, length: w.length, prompt: decode(prompt), text: decode(w.new), calls: w.calls, draftCalls: w.draftCalls, guessed: w.guessed, kept: w.kept, time: +w.time.toFixed(6), rolls });
  }
  return `[\n${out.map((c) => JSON.stringify(c)).join(',\n')}\n]\n`;
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/speculative-decoding/tests/page_cases.json'), now = cases(); if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/speculative-decoding/tests/page_cases.json is not what the page does now: run it with --write, then pytest');
}
