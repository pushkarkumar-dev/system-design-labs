/* Does the stream processor on the page count like the real one? This writes down sales, what was done with them and
   what came out: the sales of the stories, many random ones, and whatever the page counts under traffic, harms included.
   labs/stream-processor/pkg/stream/page_test.go gives the Go code the same sales and wants the same sums.
   node tools/labs_check.mjs stream-processor --write makes the list again after a change. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createArrival, createEventWindows, createWindows, createStore, createTable, createProcessor } from './windows.js';
import { SALES } from './story.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const ms = (s) => Math.round(s * 1000);
const sale = (e) => `sale ${e.id} ${ms(e.t)} ${ms(e.at)} ${e.v}`;
const rowsOf = (word, rows) => rows.map((r) => `${word} ${ms(r.start)} ${r.count} ${r.sum}`);
const lateOf = (late) => late.map((id) => `late ${id}`).sort();

/* one version on a list of sales, as the page runs it. `journal` may hold { crash: time } */
function run(v, s, journal, end) {
  let made = null; const rows = [], late = [];
  const start = () => (v === 0 ? createArrival(s.size) : v === 1 ? createEventWindows(s.size) : createWindows(s));
  made = start();
  for (const e of journal) {
    if (e.crash !== undefined) { if (v === 0) rows.push(...made.tick(e.crash).ended); made = start(); continue; }
    const out = made.add(e, e.at); rows.push(...out.ended); if (out.late) late.push(e.id);
  }
  if (v === 0) rows.push(...made.tick(end).ended);
  return { rows, late, open: made.sums.list() };
}

/* v3, with a crash at the calls in `dies`: before or after a write or a save */
function processor(s, sales, batch, dies) {
  const store = createStore(), table = createTable(), p = createProcessor(s, sales, store, table, batch);
  let calls = 0; const point = () => { if (dies.includes(++calls)) throw new Error('dies'); };
  for (let more = true; more;) { try { more = p.step(point).more; } catch (x) { if (x.message !== 'dies') throw x; } }
  return { rows: table.rows, late: table.late.map((e) => e.id), open: store.load().open };
}

const head = (name, v, s, extra = '') => [`case v${v} ${name}`, `settings ${s.size} ${s.step} ${s.lag}${extra}`];
const answers = (out, rows, late, open) => [...out, ...rowsOf('row', rows), ...lateOf(late), ...(open ? rowsOf('open', open) : [])].join('\n');

function written(name, v, s, sales, batch = 4, dies = []) {
  const end = Math.max(...sales.map((e) => e.at)) + 1;
  if (v === 3) { const o = processor(s, sales, batch, dies); return answers([...head(name, v, s, ` ${batch}`), ...dies.map((n) => `die ${n}`), ...sales.map(sale)], o.rows, o.late, o.open); }
  const o = run(v, s, sales, end); return answers([...head(name, v, s), ...sales.map(sale), `end ${ms(end)}`], o.rows, o.late, o.open);
}

function random(v, seed) {
  const r = dice(v * 100 + seed), size = [30, 60][seed % 2], step = v > 1 && seed % 3 === 0 ? size / 2 : size, lag = [0, 5, 12][seed % 3];
  let t = 0; const sales = Array.from({ length: 60 }, (_, i) => { t += Math.floor(r() * 9000) / 1000; return { id: 'r' + i, t, v: 1 + Math.floor(r() * 9), at: t + (r() < .25 ? Math.floor(r() * 90000) / 1000 : 0) }; });
  sales.sort((a, b) => a.at - b.at);
  return written(`random${seed}`, v, { size, step, lag }, sales, 1 + (seed % 5), seed % 2 ? [3 + seed, 17, 18 + seed] : []);
}

/* what the page itself counts under traffic */
function traffic(lab, v, harm, seed) {
  const live = lab.live({ version: v, ...Object.fromEntries(lab.dials.map((d) => [d.id, d.start])), lag: seed === 2 ? 0 : 5, overlap: seed === 2 && v > 1 ? 'half' : 'whole', size: seed === 2 ? '30' : '60', random: dice(seed * 10 + v) });
  const go = (s) => { for (let t = 0; t < s; t += 1 / 30) live.tick(1 / 30); };
  go(4); live[harm](); go(30);
  const { rows, late, settings: s } = live.counted, out = head(`${harm}${seed}`, v, s, v === 3 ? ' 4' : ''), sales = live.sales;
  /* the sales that the page has worked on. A crash of v0 to v2 starts the program again */
  if (v === 3) { const all = processor(s, sales, 4, []), pick = (l) => rowsOf('row', l).join(); if (!pick(all.rows).startsWith(pick(rows))) throw new Error(`v3 under ${harm}: the table on the page is not what the same sales give in one go`); return answers([...out, ...sales.map(sale)], all.rows, all.late, all.open); }
  const o = run(v, s, live.journal, live.time); if (JSON.stringify(rowsOf('row', o.rows)) !== JSON.stringify(rowsOf('row', rows)) || o.late.length !== late.length) throw new Error(`v${v} under ${harm}: the page shows other sums than its own sales give`);
  return answers([...out, ...live.journal.map((e) => (e.crash === undefined ? sale(e) : `crash ${ms(e.crash)}`)), `end ${ms(live.time)}`], rows, late, o.open);
}

const cases = (lab) => '# Made by: node tools/labs_check.mjs stream-processor --write\n# What the processor on the page counted. page_test.go asks the Go code the same. Times are\n# milliseconds after 12:00:00, a sale is: id, sold, heard, value.\n\n' + [
  ...[0, 1, 2, 3].map((v) => written('story', v, { size: 60, step: 60, lag: 5 }, SALES)),
  written('story-overlap', 2, { size: 60, step: 30, lag: 5 }, SALES), written('story-crashes', 3, { size: 60, step: 60, lag: 5 }, SALES, 4, [2, 7, 12, 19]),
  ...[0, 1, 2, 3].flatMap((v) => [1, 2, 3, 4, 5, 6].map((seed) => random(v, seed))),
  ...[0, 1, 2, 3].flatMap((v) => ['tunnel', 'slow', 'quiet', 'crash'].map((harm) => traffic(lab, v, harm, 1))), traffic(lab, 2, 'slow', 2), traffic(lab, 3, 'crash', 2),
].join('\n\n') + '\n';

/* with "Guess first" one answer is right, whatever the version */
function fair(lab, fail) {
  const play = (version, id, pick) => {
    const live = lab.live({ version, ...Object.fromEntries(lab.dials.map((d) => [d.id, d.start])), random: dice(3) }), tell = () => live.tell({ guessing: true });
    const go = (s) => { for (let t = 0; t < s; t += 1 / 30) live.tick(1 / 30); };
    go(3); tell(); live[id](); let n = 0;
    for (let i = 0; i < 160; i++) { go(.22); const t = tell(); if (t.ask) { n = t.acts.length; t.acts[pick][1](); return { n, right: /^\*\*Right/.test(await_(live, go, tell)) ? 1 : 0 }; } }
    return { n: 0, right: 0 };
  };
  const await_ = (live, go, tell) => { for (let i = 0; i < 200 && !live.result; i++) go(.22); return tell().text; };
  for (const version of lab.versions.keys()) for (const { id } of lab.harm) { const first = play(version, id, 0); let right = first.right; for (let i = 1; i < first.n; i++) right += play(version, id, i).right; if (!first.n) fail(`v${version} ${id}`, 'no question'); else if (right !== 1) fail(`v${version} ${id}`, `${right} of ${first.n} answers are right`); }
}

export default function check({ lab, fail, write, root }) {
  fair(lab, fail);
  const file = join(root, 'labs/stream-processor/pkg/stream/testdata/page_cases.txt'), now = cases(lab);
  if (write) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, now); } else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'page_cases.txt is not what the page does now: run it with --write, then go test');
}
