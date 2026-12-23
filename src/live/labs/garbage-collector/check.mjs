/* Do the collectors on the page do what the real ones do? This writes down small random programs, and what the page's
   collectors did with them: the slot of each new object, the looks of each stop, and which slots are still in use after it.
   labs/garbage-collector/tests/page.rs runs the same programs with the Rust code.
   node tools/labs_check.mjs garbage-collector --write makes the list again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHeap } from './heap.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
function program(version, seed) {
  const random = dice(version * 100 + seed), roll = (n) => Math.floor(random() * n), heap = createHeap({ version }), out = [`case v${version} ${seed}`], link = (a, b) => { heap.link(a, b); out.push(`link ${a.h} ${b.h}`); }, unlink = (a, b) => { heap.unlink(a, b); out.push(`unlink ${a.h} ${b.h}`); }, root = (o) => { heap.root(o); out.push(`root ${o.h}`); };
  const stop = (word, run) => { run(); out.push(`${word} took ${heap.stops.at(-1)} left ${heap.all().map((o) => o.h).join(' ')}`.trim()); };
  for (let i = 0; i < 120; i++) {
    const held = [...heap.held()], one = () => held[roll(held.length)], what = held.length ? roll(13) : 0;
    if (what < 4) { const o = heap.alloc('x'); out.push(`alloc ${o.h}`); if (!held.length || !roll(3)) root(o); else link(one(), o); } else if (what < 6) link(one(), one()); else if (what < 7) root(one());
    else if (what < 9) { const from = one(); if (from.refs.length) unlink(from, heap.at(from.refs[roll(from.refs.length)])); }
    else if (what < 10) { const from = one(), other = one(); if (from.refs.length) { const to = heap.at(from.refs.at(-1)); link(other, to); unlink(from, to); } }
    else if (what < 11) { const o = heap.at(heap.roots[roll(heap.roots.length)]); heap.drop(o); out.push(`drop ${o.h}`); }
    else if (version === 0) stop('all', heap.collect); else if (version === 1) (roll(6) ? stop('small', heap.small) : stop('full', heap.full)); else { const n = 1 + roll(6); stop(`step ${n}`, () => heap.step(n)); }
  }
  return out.join('\n');
}
function cases() { const out = []; for (const version of [0, 1, 2]) for (let seed = 1; seed <= 8; seed++) out.push(program(version, seed)); return '# Made by: node tools/labs_check.mjs garbage-collector --write\n# Random programs, and what the collectors of the page did with them. tests/page.rs asks the real ones.\n\n' + out.join('\n\n') + '\n'; }

export default function check({ fail, write, root }) {
  const file = join(root, 'labs/garbage-collector/tests/page_cases.txt'), now = cases(); if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/garbage-collector/tests/page_cases.txt is not what the page does now: run it with --write, then cargo test');
}
