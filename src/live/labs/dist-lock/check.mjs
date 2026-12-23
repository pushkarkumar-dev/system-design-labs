/* Do the locks on the page do what the Go code does? This plays the four episodes, and traffic with every disturbance, and
   writes down every call to the lock and the account with its answer. labs/dist-lock/tests/page_test.go makes the same
   calls on the real locks, and each answer has to be the same. node tools/labs_check.mjs dist-lock --write makes the file
   again after a change; then run go test ./tests/ */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createBank } from './lock.js';
import { createLive } from './live.js';
import { stories } from './story.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/* a bank that writes down what is done with it */
function writer(lines) {
  return (version, options) => {
    const b = createBank(version, options); let ms = 0; lines.push(`bank ${version}`);
    const real = Object.fromEntries(['acquire', 'read', 'save', 'release', 'sleep', 'restart'].map((m) => [m, b[m]]));
    const say = (words) => { if (ms) { lines.push(`sleep ${ms}`); ms = 0; } lines.push(words); };
    b.sleep = (d) => { ms += d; real.sleep(d); };
    b.restart = () => { say('restart'); real.restart(); };
    for (const m of ['acquire', 'release']) b[m] = (w) => { const r = real[m](w); say(`${m} ${w} ${r}`); return r; };
    b.read = (w) => { const r = real.read(w); say(`read ${w} ${r.ok ? r.value : 'refused'}`); return r; };
    b.save = (w, to) => { const r = real.save(w, to); say(`save ${w} ${to} ${r.ok ? 'ok' : 'refused'}`); return r; };
    return b;
  };
}
function cases() {
  const out = [];
  stories.forEach((story, v) => { const lines = [`case the episode of v${v}`]; story(writer(lines)); out.push(lines.join('\n')); });
  for (const version of [0, 1, 2, 3]) for (const [i, harm] of ['sleep', 'crash', 'restart'].entries()) {
    const lines = [`case v${version}, ${harm}`], live = createLive({ version, random: dice(version * 10 + i + 1), make: writer(lines) });
    const run = (seconds) => { for (let t = 0; t < seconds * 20; t++) { live.tick(1 / 20); live.tell({ task: true, to() {} }); live.events(); } };
    run(6); live[harm](); run(30); out.push([...lines, `balance ${live.balance}`].join('\n'));
  }
  return '# Made by: node tools/labs_check.mjs dist-lock --write\n# Every call that the page made to its lock and account, with the answer. tests/page_test.go asks the real ones.\n\n' + out.join('\n\n') + '\n';
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/dist-lock/tests/page_cases.txt'), now = cases(); if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/dist-lock/tests/page_cases.txt is not what the page does now: run it with --write, then go test ./tests/');
}
