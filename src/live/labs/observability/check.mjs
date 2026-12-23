/* Do the four versions on the page say what the real ones say? This serves eight groups of customers with the page's shop,
   and writes down every answer. labs/observability/pkg/shop/page_test.go serves the same people in the real shop and asks
   again. node tools/labs_check.mjs observability --write makes the list again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createLive } from './live.js';
import { SERVICES, createVersion, ids, own, slowest, visit } from './watch.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const bread = (n) => Array.from({ length: n }, (_, i) => [`customer-${i + 1}`, 'bread']);
const mixed = (seed, n) => { const r = dice(seed), items = ['bread', 'bread', 'bread', 'cake', 'wine', 'eggs', 'ice']; return Array.from({ length: n }, (_, i) => [`customer-${i + 1}`, items[Math.floor(r() * items.length)]]); };
const GROUPS = [
  { name: 'the story of the page', buys: [['fay', 'cake'], ['gus', 'wine'], ...bread(98)] }, { name: 'nobody has to wait', buys: bread(12) }, { name: 'a crash', buys: [...bread(5), ['fay', 'eggs'], ...bread(5)] }, { name: 'one that hangs', buys: [...bread(3), ['fay', 'ice'], ...bread(2)] },
  { name: 'a bit of everything', buys: mixed(5, 40) }, { name: 'orders forgets the number', forgets: 'orders', buys: [['fay', 'cake'], ['gus', 'wine'], ['ana', 'bread']] }, { name: 'the gateway forgets the number', forgets: 'gateway', buys: [['fay', 'cake'], ['gus', 'wine'], ['ana', 'eggs']] }, { name: 'a log of ten lines', keep: 10, buys: mixed(9, 12) },
];
function serve({ name, forgets = '', keep = 10000, buys }) {
  const v = [0, 1, 2, 3].map((n) => createVersion(n, { keep, newID: ids(3) })); let time = 0;
  for (const [customer, item] of buys) { const pieces = visit(v[3], { customer, item, time, forgets }); for (const r of pieces) for (const one of v) one.done(r); time += pieces.at(-1).ms; }
  const [mean, bars, log, tracing] = v, of = (fn) => SERVICES.map(fn), asked = [...new Set(buys.filter(([c, item], i) => item !== 'bread' || i === buys.length - 1).map(([c]) => c))];
  return {
    name, forgets, keep, buys, mean: of(mean.mean), bars: of(bars.bars), failed: of(bars.failed), p99: bars.percentile('gateway', 99), rows: bars.rows.size, lines: log.find(() => true).map((r) => [r.service, r.customer, r.status, r.ms].join(' ')).sort(),
    traces: asked.flatMap((c) => { const line = tracing.log.find((r) => r.customer === c && r.service === 'gateway')[0]; if (!line) return []; const spans = tracing.trace(line.trace); return [{ customer: c, slowest: slowest(spans).service, own: spans.map((r) => `${r.service} ${own(spans, r)}`) }]; }),
  };
}
/* the table on the page. Whoever changes a version sees here what it does to the answers */
const TABLE = { slow: 'no that who where', eggs: 'no that where where', ice: 'no no no no', late: 'no that no that', cut: 'no that who wrong' };
function answer(version, harm, more) {
  const live = createLive({ version, random: dice(7), ...more }); let got = null; const run = (s) => { for (let i = 0; i < s * 30; i++) { live.tick(1 / 30); for (const [what, r] of live.events()) if (what === 'result') got = r; } };
  run(2); live[harm](); for (let i = 0; i < 30 && !got; i++) { run(.5); const { acts } = live.tell({ task: true }); if (live.busy && acts.length) acts[0][1](); } return got?.level;
}
/* "Guess first" is on for everybody who comes to the page: one question for each harm, and one result, whatever the answer is */
function guess(version, harm, pick) {
  const live = createLive({ version, random: dice(5) }); let asked = 0, came = 0; const run = (s) => { for (let i = 0; i < s * 30; i++) { live.tick(1 / 30); for (const [what] of live.events()) if (what === 'result') came++; } };
  run(1); live[harm](); for (let i = 0; i < 40; i++) { run(.25); const t = live.tell({ guessing: true }); if (t.ask) { asked++; t.acts[pick % t.acts.length][1](); } } return `${asked} ${came}`;
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/observability/pkg/shop/testdata/page.json'), now = JSON.stringify({ about: 'Made by: node tools/labs_check.mjs observability --write. What the shop on the page says. page_test.go asks the real one.', groups: GROUPS.map(serve) }).replace(/\{"name"/g, '\n{"name"').replace(/,"(mean|bars|failed|lines|traces)"/g, ',\n "$1"') + '\n';
  if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'testdata/page.json is not what the page does now: run it with --write, then go test ./...');
  for (const harm in TABLE) { const got = [0, 1, 2, 3].map((v) => answer(v, harm)).join(' '); if (got !== TABLE[harm]) fail('table', `${harm} gives "${got}", and the texts say "${TABLE[harm]}"`); }
  for (const harm in TABLE) for (let i = 0; i < 16; i++) { const got = guess(i >> 2, harm, i & 3); if (got !== '1 1') fail('guess', `v${i >> 2}, ${harm}, answer ${(i & 3) + 1}: questions and results are ${got}, and not 1 1`); }
  const kept = [2, 3].map((v) => answer(v, 'late', { keep: 1e8 })).join(' '); if (kept !== 'who where') fail('table', `with a hundred million lines the next day gives "${kept}"`);
}
