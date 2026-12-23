/* Does the page get the numbers that PyTorch gets? This writes down what the model of the page (gpt.js) says to a few texts:
   the chance of every next word, and where the last word looks. labs/transformer/tests/test_page.py asks PyTorch the same.
   It also asks the real models whether what the page says about them is true. node tools/labs_check.mjs transformer --write
   makes the list again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NEVER, answer, cut, quiz } from './cafe.js';
import { Cache, FACTS, WINDOW, modelOf, think, word } from './model.js';

const TEXTS = ['tea for ana. milk for ben. first was', 'tea for ana. milk for ben. who gets milk?', `tea for ben. ${NEVER.join(' for ')}. who gets ${NEVER[0]}?`, 'cake for cem. jam for dia. soup for hal. who gets cake? cem. who gets soup?'];
const MODELS = [[0, true], [1, true], [2, true], [2, false]], fine = (list) => list.map((n) => +n.toFixed(8)), dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

function cases() {
  const out = [];
  for (const [version, mask] of MODELS) TEXTS.forEach((text, i) => {
    const model = modelOf(version, { mask }), it = think(model, cut(text).words); out.push({ name: `${model.name}, text ${i + 1}`, model: model.name, text, chances: fine(it.chance()), looks: it.looks.map((_, floor) => it.look(floor).map(fine)) });
  });
  /* v3: the same text in pieces, and two tables in one cache that nobody empties */
  const pieces = (name, list) => { const model = modelOf(3), cache = new Cache(model), all = []; let it; for (const text of list) { all.push(...cut(text).words); it = think(model, all, cache); } out.push({ name, model: 'v2', pieces: list, chances: fine(it.chance()) }); };
  pieces('v3, word by word', cut(TEXTS[1]).words); pieces('v3, in three pieces', ['tea for ana. milk', 'for ben.', 'who gets milk?']); pieces('v3, a cache that is not emptied', ['tea for ana. milk for ben. first was', 'cake for gus. pie for eli. first was']);
  return '{"written_by": "node tools/labs_check.mjs transformer --write", "cases": [\n' + out.map((c) => '  ' + JSON.stringify(c)).join(',\n') + '\n]}\n';
}

/** the share of right answers of a model */
function right(version, options, count = 60) { const random = dice(5), model = modelOf(version); let n = 0; for (let i = 0; i < count; i++) { const q = quiz(random, options); n += word(think(model, q.words).chance()) === q.right; } return n / count; }

export default function check({ fail, write, root }) {
  const file = join(root, 'labs/transformer/tests/page_cases.json'), now = cases(); if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/transformer/tests/page_cases.json is not what the page does now: run it with --write, then python -m pytest tests/test_page.py');
  const must = (ok, text) => { if (!ok) fail('models', text); };
  must(WINDOW === 24 && FACTS.vocab.length === 23, 'the page says: a window of 24 words, and 23 words that it knows');
  must(right(0, { first: true }) < .75 && right(0, {}) < .75, 'v0 has to guess, for both questions'); must(right(1, { first: true }) > .95, 'v1 has to know who was first'); must(right(1, {}) < .75, 'v1 must not know who gets what'); must(right(2, { first: true }) > .95 && right(2, {}) > .95, 'v2 has to know both');
  const odd = cut(TEXTS[2]).words; must(word(think(modelOf(2), odd).chance()) === answer(odd), 'v2 has to believe a text that it has never seen');
}
