/* Does the runtime on the page decide like the real one? This writes down random visits to rooms.js: who calls, which room
   each call gets (a new one, one from the photo, a free one), how it ends, whether its ticket was seen before, and how many
   rooms are free. labs/faas-runtime/pkg/faas/page_test.go plays the same visits with the real Runtime.
   node tools/labs_check.mjs faas-runtime --write makes the list again after a change. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRuntime } from './rooms.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
function visit(version, seed) {
  const random = dice(version * 100 + seed), log = [`case v${version} seed ${seed}`], ids = new Map();
  const note = (what, x, free) => {
    if (what === 'call') { ids.set(x.id, ids.size + 1); log.push(`call ${ids.size} ${x.kind}`); }
    else if (what === 'end') log.push(`end ${ids.get(x.id)} ${x.from} ${x.error ?? 'ok'} ${x.error ? '-' : x.again ? 'seen' : 'new'} free ${free}`);
    else log.push(`idle ${x} free ${free}`);
  };
  const r = createRuntime({ version, keep: 3000, random, note });
  for (let i = 0; i < 26; i++) {
    const many = random() < .2 ? 2 + Math.floor(random() * 9) : 1;
    for (let k = 0; k < many; k++) { const q = random(); r.call({ kind: q < .1 ? 'crash' : q < .16 ? 'hang' : 'ok' }); }
    r.until(r.now + (random() < .12 ? 4000 + random() * 3000 : [7, 60, 180, 900, 1300][Math.floor(random() * 5)]));
  }
  r.until(r.now + 3000);
  return log.join('\n');
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/faas-runtime/testdata/page_cases.txt');
  const cases = [0, 1, 2, 3].flatMap((v) => [1, 2, 3].map((seed) => visit(v, seed)));
  const now = '# Made by: node tools/labs_check.mjs faas-runtime --write\n# Visits to the runtime on the page, and what became of every call. pkg/faas/page_test.go asks the real Runtime.\n\n' + cases.join('\n\n') + '\n';
  if (write) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, now); } else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/faas-runtime/testdata/page_cases.txt is not what the page does now: run it with --write, then go test ./...');
}
