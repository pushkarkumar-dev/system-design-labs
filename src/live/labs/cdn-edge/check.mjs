/* Do the machines on the page do what the Go code does? Here the page's own simulation plays a few events in each version
   and writes down what came out. labs/cdn-edge/pkg/cdn/page_test.go plays the same events against the real code.
   node tools/labs_check.mjs cdn-edge --write makes the list again after a change. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createWorld } from './edge.js';

/* one visit: city, how it was answered, the edition it got, and how long it took in milliseconds */
function play(version, how) {
  const w = createWorld(version, { cities: 3 }), lines = [], log = [];
  const visit = (city, count = 1) => { const l = w.visit(city, count); log.push({ city, count, l }); };
  for (const [ms, what, city, count] of how) { w.run(ms); if (what === 'visit') visit(city, count); else if (what === 'down') w.setDown(true); else if (what === 'up') w.setDown(false); else { w.goal(); w.cities.forEach((c) => c.purge()); w.region?.purge(); } }
  w.run(5000);
  let i = 0; for (const [ms, what, city, count] of how) {
    if (what !== 'visit') { lines.push(`${ms} ${what}`); continue; }
    const seen = {}; for (const v of log[i++].l) { const k = `${v.status === 200 ? v.how : v.status}:${v.status === 200 ? v.score : 0}:${v.done - v.at}`; seen[k] = (seen[k] || 0) + 1; }
    lines.push(`${ms} visit ${city} ${count} ${Object.entries(seen).sort().map(([k, n]) => `${k}:${n}`).join(' ')}`);
  }
  return `case v${version}\n${lines.join('\n')}\nasked ${w.asked}`;
}
const EVENTS = [
  [[0, 'visit', 0, 100], [2000, 'visit', 0, 1], [9000, 'visit', 0, 100], [3000, 'visit', 0, 1]],
  [[0, 'visit', 0, 1], [2000, 'down'], [23000, 'visit', 0, 100], [80000, 'visit', 0, 1], [1000, 'up'], [3000, 'visit', 0, 1]],
  [[0, 'visit', 0, 5], [0, 'visit', 1, 5], [3000, 'visit', 2, 1], [1500, 'change'], [10, 'visit', 0, 3], [0, 'visit', 1, 3], [2000, 'visit', 2, 1]],
];
function cases() {
  return `# Made by: node tools/labs_check.mjs cdn-edge --write
# Milliseconds since the line before, what happens, and for a visit: city, how many, then each outcome as how:edition:waited:how many.
# page_test.go asks the real machines the same.

` + [0, 1, 2].flatMap((v) => EVENTS.map((e) => play(v, e))).join('\n\n') + '\n';
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/cdn-edge/pkg/cdn/testdata/page_cases.txt'), now = cases(); if (write) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, now); } else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'testdata/page_cases.txt is not what the page does now: run it with --write, then go test');
}
