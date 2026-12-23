/* Do the flags on the page decide what the real ones decide? This writes down seats, answers of the rules, the counts and
   seconds that the story tells, and what a line does, all worked out by the page's flags.js. The test
   labs/feature-flags/pkg/flags/page_test.go asks the Go code the same things. It also plays every harm in every version,
   and both missions. node tools/labs_check.mjs feature-flags --write makes the list again after a change. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { CHECKOUT, DARK, PATIENCE, PEOPLE, PING, WAITING, createStore, everybody, rulesFor, seat } from './flags.js';
import { createLive } from './live.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const NAMES = ['', 'alice', 'bob', 'ana', 'mallory', 'Zoë', 'O’Brien', 'two words', '名前', 'a-name-that-is-longer-than-one-block-of-the-hash-so-that-two-are-needed', ...PEOPLE.slice(0, 40)];
const percent = (p, on = true) => ({ percent: p, on });
const FLAGS = [
  { name: CHECKOUT, on: false, rules: [] }, { name: CHECKOUT, on: true, rules: [] }, { name: CHECKOUT, on: false, rules: [percent(10)] }, { name: DARK, on: false, rules: [percent(10)] },
  { name: CHECKOUT, on: false, rules: [percent(100)] }, { name: CHECKOUT, on: true, rules: [percent(30, false)] },
  { name: CHECKOUT, on: false, rules: [{ users: ['mallory'], on: false }, { users: ['alice', 'Zoë'], on: true }, percent(50)] },
];
const bits = (list) => list.map((x) => (x ? '1' : '0')).join('');

/* how many of the 500 have a flag at a percent, app by app: app i is the one of person i % 3 */
const inside = (flag, p) => [0, 1, 2].map((app) => PEOPLE.filter((u, i) => i % 3 === app && rulesFor({ name: flag, on: false, rules: p ? [percent(p)] : [] }, u)).length);
function story() {
  const sum = (list) => list.reduce((a, b) => a + b, 0), DELAY = [25, 5, 15];          // seconds after the switch at which app 0, 1 and 2 ask again
  const both = PEOPLE.filter((u) => seat(u, CHECKOUT) < 10 && seat(u, DARK) < 10).length;
  return { alice: seat('alice', CHECKOUT), at: [10, 20, 50].map((p) => sum(inside(CHECKOUT, p))), dark: sum(inside(DARK, 10)), both, everybody: sum([167, 167, 166].map((n, app) => n * DELAY[app])), seats: sum(inside(CHECKOUT, 10).map((n, app) => n * DELAY[app])) };
}
/* a few changes on the server, one line that is read, and one that is not */
function lines() {
  const store = createStore(), edits = [[CHECKOUT, { on: false }], [DARK, { on: true }], [CHECKOUT, { rules: [percent(10)] }]];
  for (const [name, change] of edits) store.edit(name, 'ana', change);
  const { now, line } = store.watch(), later = [[CHECKOUT, { rules: [percent(20)] }], [DARK, { on: false }], [CHECKOUT, { rules: [] }]];
  for (const [name, change] of later) store.edit(name, 'ana', change);
  const heard = line.queue.splice(0).map((c) => ({ name: c.name, on: c.new.on, rules: c.new.rules }));
  let taken = 0; while (line.open) { store.edit(CHECKOUT, 'ana', { rules: [percent(1 + (taken % 50))] }); if (line.open) taken++; }
  return { edits: [...edits, ...later].map(([name, change]) => ({ name, ...change })), first: now.map((f) => ({ name: f.name, on: f.on, rules: f.rules })), before: edits.length, heard, taken };
}
function cases() {
  return JSON.stringify({
    about: 'Made by: node tools/labs_check.mjs feature-flags --write. What the flags on the page decide. page_test.go asks the real ones.',
    names: NAMES, seats: [CHECKOUT, DARK, 'another flag'].map((flag) => ({ flag, seats: NAMES.map((u) => seat(u, flag)) })),
    answers: FLAGS.map((flag) => ({ flag, everybody: bits(NAMES.map(() => everybody(flag))), rules: bits(NAMES.map((u) => rulesFor(flag, u))) })),
    story: story(), lines: lines(), waiting: WAITING, ping: PING, patience: PATIENCE,
  }).replace(/\{"(flag|about)"/g, '\n{"$1"').replace(/,"(names|seats|answers|story|lines)":/g, ',\n"$1":') + '\n';
}

/* every harm in every version, played to its result. none, some or all of what could go wrong */
function play(version, harm, how = {}) {
  const live = createLive({ version, how, random: dice(7) }); let got = null; const run = (s) => { for (let i = 0; i < s * 30; i++) { live.tick(1 / 30); for (const [what, r] of live.events()) if (what === 'result') got = r; } };
  run(2); live[harm](); for (let i = 0; i < 60 && !got; i++) { run(.5); const { acts } = live.tell({ task: true }); if (live.busy && acts.length) acts[0][1](); } return got;
}
const word = (r) => (!r ? 'no result' : r.never ? 'forever' : r.all ? 'all' : r.n === 0 ? 'none' : r.n > 200 ? 'many' : 'some');
const TABLE = { broken: 'some some none', dead: 'some some some', two: 'many some some', server: 'none none none' };

export default function check({ fail, write, root }) {
  const file = join(root, 'labs/feature-flags/pkg/flags/testdata/page.json'), now = cases();
  if (write) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, now); } else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'testdata/page.json is not what the page does now: run it with --write, then go test ./...');
  for (const harm in TABLE) { const got = [0, 1, 2].map((v) => word(play(v, harm))).join(' '); if (got !== TABLE[harm]) fail('table', `${harm} gives "${got}", and the texts say "${TABLE[harm]}"`); }
  const late = [0, 1].map((v) => play(v, 'broken').n); if (!(late[1] * 4 < late[0])) fail('table', `after the switch v0 has ${late[0]} failed orders and v1 has ${late[1]}: v1 should have far fewer`);
  const short = word(play(1, 'two', { named: false })), patient = word(play(2, 'dead', { patience: 86400 }));
  if (short !== 'all') fail('mission', `the shorter hash gives "${short}", and not "all"`); if (patient !== 'forever') fail('mission', `more patience gives "${patient}", and not "forever"`);
}
