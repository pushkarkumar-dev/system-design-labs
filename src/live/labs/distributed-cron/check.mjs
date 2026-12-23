/* Does the cron system on the page do what the Go code does? Two lists, made by playing with the page:
   visits        somebody kills nodes, freezes them, fills the mailbox, cuts off the store. Every blow with its second, and every
                 letter that came: for which minute, from which node, at which second
   expressions   when "0 9 13 * 5" is right, and which expressions are refused
   labs/distributed-cron/pkg/cron/page_test.go does the same with the real nodes and the real parser.
   node tools/labs_check.mjs distributed-cron --write makes the lists again after a change. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createLive } from './live.js';
import { hms } from './picture.js';
import { parse } from './when.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const HARMS = ['kill', 'freeze', 'full', 'store', 'all'];

/* writes down everything that happens to the cron system */
function watch(c, log) {
  const say = (words) => log.push(`${hms(c.now)} ${words}`), n = (i) => c.nodes[i], real = { ...c };
  c.kill = (i) => { if (n(i).alive) say(`kill ${i + 1}`); real.kill(i); }; c.begin = (i) => { if (!n(i).alive) say(`start ${i + 1}`); real.begin(i); };
  c.trap = (i, at = 'hand') => { say(`freeze ${i + 1} ${at}`); real.trap(i, at); }; c.wake = (i, next) => { if (n(i).frozen || n(i).trap) say(`wake ${i + 1}`); real.wake(i, next); };
  for (const [o, k, words] of [[c.inbox, 'full', ['mailbox full', 'mailbox works']], [c.store, 'cut', ['store away', 'store back']]]) { let v = o[k]; Object.defineProperty(o, k, { get: () => v, set(x) { if (x !== v) say(words[x ? 0 : 1]); v = x; } }); }
}
function visits(fail) {
  const out = [];
  for (const version of [0, 1, 2, 3]) for (const lease of [5, 15, 30, 60]) {
    const random = dice(version * 100 + lease), live = createLive({ version, lease, random }), c = live.cron, log = [], results = [];
    watch(c, log); const go = (sec) => { for (let i = 0; i < sec * 30; i++) { live.tick(1 / 30); for (const [w, r] of live.events()) if (w === 'result') results.push([live.tell({ guessing: false, to() {} }), r]); } };
    go(1.5); for (let i = 0; i < 6; i++) { if (random() < .45) { const what = `node:${Math.floor(random() * 3)}`; if (live.can(what)) live.press(what); go(.4 + random() * 4); } const id = HARMS[Math.floor(random() * 5)]; live[id](); for (let k = 0; k < 60 && live.busy; k++) go(.25); go(.3 + random() * 3); }
    const ticks = live.ticks.filter((t) => t <= c.now), line = (t) => `= ${hms(t)}${c.letters(t).map((l) => ` ${l.from + 1}@${hms(l.at)}`).sort().join('')}`;
    if (results.length !== 6) fail('cases', `v${version}, lease ${lease}: six blows, and ${results.length} results`);
    out.push([`visit v${version} lease ${lease} from ${hms(c.born)} to ${hms(c.now)}`, ...log, ...ticks.map(line)].join('\n'));
  }
  return out;
}

const FIXED = ['* * * * *', '0 9 13 * 5', '0 9 * * 7', '0 9 * * sun', '0 9 * * MON-FRI', '0 9 */2 * 1', '0 9 13 * */2', '1-30/5 13 * * *', '50/5 13 * * *', '0 0 31 * *', '0 0 29 2 *', '30 6 1 JAN,jul *', '*/20 0 9 * * 1', '5 4 3 2 1',
  '60 * * * *', '* 24 * * *', '0 9 0 * *', '0 9 * 13 *', '0 9 * * 8', '0 9 * *', '1 2 3 4 5 6 7', '9-5 * * * *', '*/0 * * * *', '*/x * * * *', '1/2/3 * * * *', '1-5-7 * * * *', '1, * * * *', 'JAN * * * *', '* * * * FUN', '*-5 * * * *', '5- * * * *', '99/5 * * * *'];
function expressions() {
  const random = dice(5), pick = (list) => list[Math.floor(random() * list.length)], one = (low, high) => low + Math.floor(random() * (high - low + 1));
  const place = (low, high, star) => { const r = random(); if (r < star) return '*'; if (r < star + .1) return `*/${one(1, 9)}`; if (r < star + .2) { const a = one(low, high), b = one(low, high); return `${a}-${b}`; } if (r < star + .3) return `${one(low, high)},${one(low, high)}`; return String(one(low, high + (random() < .03 ? 5 : 0))); };
  const list = [...FIXED]; while (list.length < 90) list.push([place(0, 59, .2), place(0, 23, .35), place(1, 31, .4), place(1, 12, .6), random() < .15 ? pick(['MON', 'tue', 'SUN', 'FRI-SAT']) : place(0, 7, .4)].join(' '));
  const stamp = (t) => new Date(t * 1000).toISOString().slice(0, 19), out = [];
  for (const text of list) {
    let w; try { w = parse(text); } catch { out.push(`when ${text}\nrefused`); continue; }
    const from = Date.UTC(2026, one(0, 11), one(1, 28), one(0, 23), one(0, 59)) / 1000, got = []; let t = from; for (let i = 0; i < 4; i++) { t = w.next(t); if (t === null || t > from + 5 * 366 * 86400) break; got.push(stamp(t)); }
    out.push([`when ${text}`, `after ${stamp(from)}`, ...got.map((g) => `= ${g}`)].join('\n'));
  }
  return out;
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/distributed-cron/tests/page_cases.txt'), head = '# Made by: node tools/labs_check.mjs distributed-cron --write\n# Visits to the machine on the page, blow by blow, and the letters that came. Then expressions, and when they are right.\n# pkg/cron/page_test.go asks the real nodes and the real parser.\n\n';
  const now = head + [...visits(fail), ...expressions()].join('\n\n') + '\n'; if (write) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, now); } else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/distributed-cron/tests/page_cases.txt is not what the page does now: run it with --write, then go test ./...');
}
