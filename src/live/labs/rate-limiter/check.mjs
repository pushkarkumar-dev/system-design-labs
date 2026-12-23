/* Do the doors on the page say what the real limiters say? This writes down who came when in the page's own traffic, and
   what its doors answered. labs/rate-limiter/pkg/ratelimit/page_test.go asks the Go code the same.
   node tools/labs_check.mjs rate-limiter --write makes the list again after a change. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createDoor, createRedis } from './limits.js';
import { createLive } from './live.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }, DT = 1 / 30;
/* the tries of one run: nothing but traffic and a pressed bot, or one of the disasters */
function traffic(version, harm, seed) {
  const random = dice(version * 100 + seed), live = createLive({ version, rate: 6 + seed * 13, random }); for (let t = 0; t < 1 + random() * 6; t += DT) live.tick(DT);
  if (!harm) { for (let i = 0; i < 4; i++) { live.press('bot'); for (let t = 0, end = 2 + random() * 7; t < end; t += DT) live.tick(DT); } return live.world(); }
  live[harm](); for (let i = 0; i < 4000 && !live.result; i++) { live.tick(DT); if (live.busy) live.tell().acts[0]?.[1](); } return live.world();
}
/* the same doors once more, now with whole milliseconds, because that is what Redis gives */
function cases() {
  const out = []; for (const version of [0, 1, 2, 3]) for (const [harm, seed] of [[null, 1], [null, 3], ['wait', 1], ['doors', 2], ['restart', 3], ['redis', 1]]) {
    const { book, doors } = traffic(version, harm, seed), redis = version === 3 ? createRedis() : null, all = Array.from({ length: doors }, () => createDoor(version, { redis })), lines = [`case v${version} ${harm || 'press'} ${seed}`, `version ${version} doors ${doors}`];
    for (const q of book) { if (q.what) { if (q.what === 'restart') all.forEach((d) => d.restart()); else if (redis) redis.off = true; lines.push(q.what); continue; } const t = Math.round(q.t), a = all[q.door].allow('bot', t); lines.push(`${t} ${q.door} ${a.silent ? 'silent 0' : a.ok ? `in ${a.left}` : `no ${a.wait}`}`); } out.push(lines.join('\n'));
  }
  return '# Made by: node tools/labs_check.mjs rate-limiter --write\n# Who came when on the page (milliseconds, door), and what its doors said: in and how many more, no and how long to wait.\n# page_test.go asks the real limiters the same.\n\n' + out.join('\n\n') + '\n';
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/rate-limiter/pkg/ratelimit/testdata/page_cases.txt'), now = cases(); if (write) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, now); } else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'testdata/page_cases.txt is not what the page does now: run it with --write, then go test');
}
