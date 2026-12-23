/* Do the indexes on the page answer like the real ones? This writes down a life of the map for every version and several
   settings: 300 texts, a new topic, many near copies, then 900 texts, with questions all the way. labs/vector-index/tests/page.rs
   does the same with the Rust code. node tools/labs_check.mjs vector-index --write makes the list again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CELLS, LINKS, SEED, WIDTH, WORDS, around, createIndex, dice } from './indexes.js';
import { NEW, TOPICS, makeTexts } from './texts.js';

const bits = (p) => [...new Uint32Array(new Float32Array(p).buffer)].map((x) => x.toString(16).padStart(8, '0')).join(' ');
const SETTINGS = [[0, {}], [1, { open: 1 }], [1, { open: 2 }], [1, { open: 4 }], [2, { ef: 1 }], [2, { ef: 5 }], [2, { ef: 16 }], [2, { ef: 24 }], [3, { open: 1, again: 1 }], [3, { open: 1, again: 10 }], [3, { open: 3, again: 40 }], [3, { open: 4, again: 200 }]];

function life(version, how, seed) {
  const random = dice(seed), texts = makeTexts(10, 900), index = createIndex(version, texts.slice(0, 300)), out = ['more 300'];
  const ask = (at) => { const p = at.map(Math.fround), a = index.search(p, 3, how); out.push(`ask ${bits(p)} ${a.measured} ${a.codes} ${a.hits.map((h) => h.id).join(' ')}`); }, add = (p) => { index.add(p); out.push(`new ${bits(p)}`); };
  const anywhere = () => ask([random() * 2.4, random()]); for (let i = 0; i < 6; i++) anywhere();
  for (let i = 0; i < 16; i++) { add(around(NEW.at, .11, random)); if (i % 5 === 4) anywhere(); } for (let i = 0; i < 4; i++) ask(around(NEW.at, .11, random));
  const spot = around(TOPICS[seed % 6].at, .05, random); for (let i = 0; i < 16; i++) add(around(spot, .014, random)); for (let i = 0; i < 4; i++) ask(around(spot, .014, random));
  texts.slice(300).forEach(index.add); out.push('more 900'); for (let i = 0; i < 6; i++) anywhere(); return out;
}
function cases() {
  const texts = makeTexts(10, 900), head = [`topics ${TOPICS.map((t) => t.at.join(' ')).join(' ')}`, `sizes ${CELLS} ${LINKS} ${WIDTH} ${SEED} ${WORDS}`, ...[0, 1, 299, 899].map((i) => `text ${i} ${bits(texts[i])}`)];
  return '# Made by: node tools/labs_check.mjs vector-index --write\n# What the indexes on the page answered. tests/page.rs asks the real ones. Numbers with eight letters are the bits of an f32.\n'
    + '# ask: the place, distances measured, codes read, the closest three. new: a text arrives. more: texts until there are so many\n\n' + head.join('\n') + '\n\n'
    + SETTINGS.map(([v, how], i) => [`case v${v} ${Object.entries(how).map((e) => e.join(' ')).join(', ')}`.trim(), `version ${v} ${how.open ?? 1} ${how.ef ?? 1} ${how.again ?? 1}`, ...life(v, how, i + 1)].join('\n')).join('\n\n') + '\n';
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/vector-index/tests/page_cases.txt'), now = cases(); if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/vector-index/tests/page_cases.txt is not what the page does now: run it with --write, then cargo test');
}
