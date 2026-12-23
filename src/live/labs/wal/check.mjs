/* Does the log on the page do what the real log does? This writes down the files that the page's log leaves behind after
   many different crashes, and which records it says come back. labs/wal/tests/page.rs opens the same files with the Rust
   code. node tools/labs_check.mjs wal --write makes the list again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createLive } from './live.js';
import { hex } from './log.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
function cases() {
  const out = [];
  for (const version of [1, 2, 3]) for (const harm of ['kill', 'plug', 'tear', 'flip']) for (const seed of [1, 2, 3]) {
    const random = dice(version * 1000 + seed * 10 + harm.length), live = createLive({ version, rate: 120 + seed * 160, random }); for (let t = 0; t < 2.4 + seed * 1.6; t += 1 / 30) live.tick(1 / 30);
    live[harm](); for (let i = 0; i < 400 && harm === 'tear' && !live.down; i++) live.tick(1 / 30); if (harm === 'flip') { if (!live.hurt) continue; live.kill(); }
    const { log } = live, files = log.bytes(), note = log.note, got = log.open();
    out.push([`case v${version} ${harm} ${seed}`, `version ${version}`, `note ${note}`, ...files.map((f) => `file ${f.first} ${hex(f.bytes).join('')}`), ...(got.refused ? ['refused'] : got.back.map((r) => `back ${r.n} ${r.text}`))].join('\n'));
  }
  return '# Made by: node tools/labs_check.mjs wal --write\n# The files of the log on the page after a crash, and the records it says come back. tests/page.rs asks the real log.\n\n' + out.join('\n\n') + '\n';
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/wal/tests/page_cases.txt'), now = cases(); if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/wal/tests/page_cases.txt is not what the page does now: run it with --write, then cargo test');
}
