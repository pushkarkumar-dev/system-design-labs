/* Does the tree on the page do what the real tree does? This writes down two things. "work": many inserts and deletes, and
   after each of them the checksum of all pages. "crash": the files that the page leaves behind when something is broken in
   "Break it", and what a search and a range find in them afterwards. labs/btree-kv/tests/page.rs does the same with the Rust
   code. node tools/labs_check.mjs btree-kv --write makes the list again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createLive } from './live.js';
import { crc32, createTree, encode, hex, sizeFor } from './pages.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const NAMES = 'Ana Ben Cem Dia Eli Fay Gus Hal Ida Jon Kim Leo Mia Ned Ola Pia'.split(' '), ROOMS = Array.from({ length: 90 }, (_, i) => String(10 + i));

/* first the house fills up, then it gets nearly empty, then it fills again */
function work(version, lines) {
  const random = dice(version * 100 + lines), pick = (l) => l[Math.floor(random() * l.length)], t = createTree({ version, size: sizeFor(lines) }), steps = [];
  const sum = () => crc32(version ? t.file() : Uint8Array.from(Array.from({ length: t.count }, (_, id) => [...encode(t.look(id), t.size)]).flat())).toString(16);
  for (let i = 0; i < 120; i++) { const here = ROOMS.filter((r) => t.has(r)), comes = !here.length || random() < (i < 45 || i > 95 ? .85 : .12), room = pick(comes ? ROOMS : here), name = pick(NAMES); t.commit(comes ? t.insert(room, name) : t.remove(room)); steps.push(`${comes ? `+${room} ${name}` : `-${room}`} ${sum()}`); }
  return `work ${version} ${t.size}\n${steps.join('\n')}`;
}
/* the traffic of "Break it", until something is broken. Then the files, and everything that can still be found in them */
function crash(version, lines, harm, seed) {
  const random = dice(version * 1000 + lines * 100 + seed * 10 + harm.length), live = createLive({ version, lines, rate: 90, random }), run = (s) => { for (let t = 0; t < s && !live.down; t += 1 / 30) live.tick(1 / 30); }; run(1.5 + seed * 2.3); live[harm](); run(60);
  /* after a kill the system still has everything that the program wrote */
  const t = live.tree, now = t.twin(); if (live.down === 'program') while (now.land() !== null);
  const out = [`crash ${version} ${t.size} ${harm} ${seed}`, `file ${hex(now.file())}`, `log ${hex(live.down === 'program' ? now.logNow : now.log)}`], { error } = t.open(); if (error) return [...out, `refused ${error}`].join('\n');
  const finds = [], fails = {}; for (const r of ROOMS) { try { const n = t.get(r); if (n !== null) finds.push(`${r} ${n}`); } catch (e) { if (!e.damage) throw e; (fails[e.message] ||= []).push(r); } } const all = t.range('10', '99');
  return [...out, `finds ${finds.join(' ')}`, ...Object.keys(fails).sort().map((e) => `${e} ${fails[e].join(' ')}`), all.error ? `stops ${all.error}` : `range ${all.records.flat().join(' ')}`].join('\n');
}
export const cases = () => ['# Made by: node tools/labs_check.mjs btree-kv --write\n# What the tree on the page did: work, with the checksum of all pages after each step, and the files after crashes.\n# tests/page.rs asks the real tree.', ...[0, 1, 2, 3].flatMap((v) => [4, 5, 8].map((l) => work(v, l))), ...[1, 2, 3].flatMap((v) => ['kill', 'plug', 'tear'].flatMap((h) => [1, 2, 3, 4].map((s) => crash(v, s % 2 ? 4 : 6, h, s))))].join('\n\n') + '\n';

export default function check({ fail, write, root }) {
  const file = join(root, 'labs/btree-kv/tests/page_cases.txt'), now = cases(); if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/btree-kv/tests/page_cases.txt is not what the page does now: run it with --write, then cargo test');
}
