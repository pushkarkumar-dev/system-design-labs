/* Do the clocks on the page do what the real clocks do? This plays all versions under traffic, with visitors who press
   things and break things, and writes down who wrote and read what, and which stamps came out of it.
   labs/logical-clocks/tests/page_test.go plays the same with the Go code. node tools/labs_check.mjs logical-clocks --write
   makes the list again after a change. A second on the page is 1,000 milliseconds in Go, and the page starts at START. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { relation } from './clocks.js';
import { createLive } from './live.js';

const NAMES = ['ana', 'ben', 'cem'], START = 1_700_000_000_000, dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/* a stamp as the Go code prints it */
const print = (v, s) => [() => `${START + s.wall * 1000} ${s.name}`, () => `${s.n} ${s.name}`, () => { const all = Object.keys(s.seen).sort(); return all.length > 9 ? `${all.length} numbers` : `{${all.map((n) => `${n}:${s.seen[n]}`).join(' ')}}`; }, () => `${START + s.wall * 1000}+${s.more} ${s.name}`][v]();
function cases() {
  const out = [];
  for (const version of [0, 1, 2, 3]) for (const harm of ['off', 'slow', 'knew', 'year', 'when', 'many', 'hands']) {
    const random = dice(version * 100 + harm.length * 7 + harm.charCodeAt(0)), record = [], live = createLive({ version, late: 3, wrong: -10, random, record }), run = (s) => { for (let t = 0; t < s; t += 1 / 30) live.tick(1 / 30); }; run(harm === 'off' ? 24 : 4);
    if (harm === 'hands') for (let i = 0; i < 26; i++) { const n = NAMES[Math.floor(random() * 3)], what = version % 3 === 0 && random() < .3 ? 'clock:' + n : 'say:' + n; if (random() < .2) { live.late = 1 + Math.floor(random() * 9); live.changed('late'); } if (live.can(what)) live.press(what); run(1.1); }
    else if (harm !== 'off') { live[harm](); for (let i = 0; i < 60 && live.busy; i++) run(.5); if (live.busy) throw new Error(`v${version} ${harm} does not end`); }
    const chat = live.chat(), log = chat.log(), last = log.slice(-9), pairs = last.flatMap((a, i) => last.slice(i + 1).map((b) => `say ${a.id} ${b.id} ${relation(version, a.stamp, b.stamp)}`));
    out.push([`case v${version} ${harm}`, `version ${version}`, ...record.slice(record.lastIndexOf('new')), ...log.map((e) => `line ${e.id} ${print(version, e.stamp)}`), ...pairs].join('\n'));
  }
  return '# Made by: node tools/labs_check.mjs logical-clocks --write\n# What the people on the page did, and the log that came out of it. page_test.go does the same with the real clocks.\n\n' + out.join('\n\n') + '\n';
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/logical-clocks/tests/page_cases.txt'), now = cases(); if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/logical-clocks/tests/page_cases.txt is not what the page does now: run it with --write, then go test ./tests');
}
