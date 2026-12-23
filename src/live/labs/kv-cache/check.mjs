/* Does the cache on the page do what the real one does? This types many commands into it, with restarts in between, and
   writes down every command with its answer, the keys that are left and, for v3, the log. labs/kv-cache/tests/page.rs
   types the same into the Rust code.
   node tools/labs_check.mjs kv-cache --write makes the list again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCache } from './shelf.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const KEYS = ['soup', 'bread', 'tea', 'rice', 'cake', 'fish', 'salad', 'pie', 'eggs'];

function cases() {
  const out = [];
  for (const version of [0, 2, 3]) for (const [i, places] of [3, 4, 6, 8].entries()) {
    const random = dice(version * 100 + i + 1), pick = (n) => Math.floor(random() * n), cache = createCache({ version, places }), lines = [`case v${version} places ${places}`];
    let now = 1_000_000;
    for (let n = 0; n < 220; n++) {
      now += pick(10) ? pick(900) : 4000 + pick(9000);
      if (n % 55 === 54) { const next = 3 + pick(5); cache.kill(); cache.places = next; cache.open(now); lines.push(`open ${now} ${next}`); continue; }
      const key = KEYS[pick(KEYS.length)], kind = pick(12), value = String(pick(900));
      const words = kind < 4 ? ['GET', key] : kind === 4 ? ['SET', key, value] : kind === 5 ? ['SET', key, value, 'EX', String(1 + pick(20))] : kind < 9 ? ['SET', key, value, 'PX', String(1 + pick(20000))]
        : kind === 9 ? ['SET', key, value, 'PXAT', String(now + pick(20000) - 2000)] : kind === 10 ? ['DEL', key] : ['PEXPIREAT', key, String(now + pick(20000) - 2000)];
      const got = cache.run(words, now);
      lines.push(`run ${now} ${words.join(' ')} > ${got ?? '-'}`);
    }
    now += 3000;
    for (const key of KEYS) lines.push(`run ${now} GET ${key} > ${cache.run(['GET', key], now) ?? '-'}`);
    if (version === 3) lines.push(`log ${cache.lines.map((l) => l.words.join(' ')).join(',')}`);
    out.push(lines.join('\n'));
  }
  return `# Made by: node tools/labs_check.mjs kv-cache --write\n# Commands typed into the cache of the page, with what it answered (- is no value). open is a kill and a restart with\n# that limit. log is what v3 wrote. tests/page.rs types the same into the Rust code.\n\n${out.join('\n\n')}\n`;
}

export default function check({ fail, write, root }) {
  const file = join(root, 'labs/kv-cache/tests/page_cases.txt'), now = cases();
  if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/kv-cache/tests/page_cases.txt is not what the page does now: run the checker with --write, then cargo test');
}
