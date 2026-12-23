/* Does the database on the page do what the real one does? This writes down points, the bytes the page packs them into,
   and what its store answers. labs/timeseries-db/tests/page.rs gives the same points to the Rust code.
   node tools/labs_check.mjs timeseries-db --write makes the list again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DAY, HOUR, MINUTE, START, SIGNALS, createStore, pack, series, toBits } from './pack.js';

const hex = (v) => toBits(v).toString(16).padStart(16, '0'), line = (p) => `point ${p.time} ${hex(p.value)}`;
/* twenty minutes of a signal, with one point lost, one late, one far off and a day of silence */
function troubled(signal) {
  const list = series(121, signal); list.splice(20, 1); list[40].time += 64; list[50].time += 3; list[60].value = -(Math.round(list[60].value * 100) + 37.5);
  for (const p of list.slice(80)) p.time += DAY; return list;
}
function cases() {
  const out = [];
  for (const signal of Object.keys(SIGNALS)) for (const version of [0, 1, 2]) { const list = troubled(signal); out.push([`case pack ${signal} v${version}`, ...list.map(line), `bytes ${pack(version, list).hex}`].join('\n')); }
  for (const [name, signal, n, later] of [['fresh', 'cents', 130, 0], ['two hours', 'whole', 720, 0], ['a day later', 'sine', 720, DAY + HOUR], ['a week later', 'cents', 720, 8 * DAY]]) {
    const store = createStore(), list = series(n, signal); for (const p of list) store.insert(p); if (later) store.expire(START + later);
    const z = store.size(), rows = [`case store ${name}`, ...list.map(line), `expire ${later ? START + later : 0}`, `size ${z.packed} ${z.fresh} ${z.minutes} ${z.hours}`];
    for (const step of [MINUTE, 10 * MINUTE, HOUR, 2 * HOUR, 30_000]) { const c = store.chart(START, START + n * 10_000, step); rows.push(`chart ${step} ${c.read}`, ...c.bars.map((b) => `bar ${b.time} ${b.count} ${hex(b.sum)} ${hex(b.min)} ${hex(b.max)}`)); }
    out.push(rows.join('\n'));
  }
  return '# Made by: node tools/labs_check.mjs timeseries-db --write\n# Points, the bytes the page packs them into, and what its store answers. tests/page.rs asks the real code.\n\n' + out.join('\n\n') + '\n';
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/timeseries-db/tests/page_cases.txt'), now = cases(); if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/timeseries-db/tests/page_cases.txt is not what the page does now: run it with --write, then cargo test');
}
