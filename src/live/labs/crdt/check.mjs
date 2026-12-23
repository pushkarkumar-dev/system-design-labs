/* Do the phones on the page do what the real lists do? This plays all versions under traffic, with visitors who press
   things and break things, and writes down what happened and what was on every phone afterwards.
   labs/crdt/tests/page_test.go plays the same with the Go code. node tools/labs_check.mjs crdt --write makes the list
   again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createLive } from './live.js';
import { ITEMS } from './phones.js';

const NAMES = ['ana', 'ben', 'cem'], dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
function cases() {
  const out = [];
  for (const version of [0, 1, 2, 3]) for (const harm of ['off', 'again', 'both', 'year', 'backup', 'hands']) {
    const random = dice(version * 100 + harm.length * 7 + harm.charCodeAt(0)), record = [], live = createLive({ version, gap: 1.5, random, record }), run = (s) => { for (let t = 0; t < s; t += 1 / 30) live.tick(1 / 30); }; run(harm === 'year' ? .1 : 6);
    if (harm !== 'hands') { live[harm](); for (let i = 0; i < 40 && live.busy; i++) run(.5); }
    else for (let i = 0; i < 14; i++) { const n = NAMES[Math.floor(random() * 3)], item = ITEMS[Math.floor(random() * 3)], cable = random() < .3; live.press(cable ? (random() < .5 ? 'cut:ana:ben' : 'cut:ben:cem') : `${live.phones().has(n, item) ? 'take' : 'put'}:${n}:${item}`); run(1); }
    const p = live.phones(); out.push([`case v${version} ${harm}`, `version ${version}`, ...record.slice(record.lastIndexOf('new')), ...NAMES.map((n) => `list ${n} ${p.items(n).join(' ')}`.trim()), ...NAMES.map((n) => `size ${n} ${p.size(n)}`)].join('\n'));
  }
  return '# Made by: node tools/labs_check.mjs crdt --write\n# What the phones on the page did, and what was on their lists afterwards. page_test.go does the same with the real lists.\n\n' + out.join('\n\n') + '\n';
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/crdt/tests/page_cases.txt'), now = cases(); if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/crdt/tests/page_cases.txt is not what the page does now: run it with --write, then go test ./tests');
}
