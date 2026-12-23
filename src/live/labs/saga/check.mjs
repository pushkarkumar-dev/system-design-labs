/* Does the saga on the page do what the Go code does? Many accidents, made by playing with saga.js: a shop says no, is away,
   or does its work and the answer gets lost, on the way forward and on the way back. And the plug is pulled at every moment
   there is. For each: what the customer is told, what has really happened in the shops, every call and every line in the order
   in which they came, and the log on the disk.
   labs/saga/pkg/versions/page_test.go does the same with the real code. node tools/labs_check.mjs saga --write makes the list
   again after a change. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { PRICE, STEPS, books, createWorld, drive, past, restart, send } from './saga.js';

const many = (n, what) => Array(n).fill(what);
/* [troubles when asked to do, troubles when asked to take back], one list for each shop: stock, card, parcel */
const ACCIDENTS = [
  [{}, {}], [{ parcel: ['says no'] }, {}], [{ card: ['says no'] }, {}], [{ card: ['lost answer'] }, {}], [{ stock: ['lost answer'] }, {}],
  [{ card: ['away'] }, {}], [{ card: ['away', 'away'] }, {}], [{ card: ['away', 'away', 'lost answer'] }, {}],
  [{ parcel: ['says no'] }, { card: ['away'] }], [{ parcel: ['says no'] }, { card: many(10, 'away') }],
  [{ parcel: ['says no'] }, { card: ['lost answer'], stock: ['away', 'lost answer'] }],
  [{ parcel: ['lost answer'] }, { parcel: ['away'] }], [{ parcel: many(3, 'away') }, { card: many(4, 'away') }],
];
const order = { id: 'order-1', price: PRICE };
const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/* 'before undo card' is Buc, 'after line' is Al */
const short = (m) => (m.startsWith('before') ? 'B' : 'A') + (m.includes('undo') ? 'u' : '') + (m.endsWith('line') ? 'l' : m.includes('stock') ? 's' : m.includes('card') ? 'c' : 'p');
/* before and after of one call or line, with nothing in between, are written as one: s, uc, l */
const pair = (list) => list.reduce((out, m) => { if (m[0] === 'A' && out.at(-1) === 'B' + m.slice(1)) out[out.length - 1] = m.slice(1); else out.push(m); return out; }, []).join(' ');
const told = (world, first) => (first === 'crashed' ? (world.version === 0 ? 'crashed' : past(world.disk, order.id).seen ? past(world.disk, order.id).state : 'nothing') : first);

function play(version, [ask, undo], pulls, again) {
  const world = createWorld(version);
  for (const n of STEPS) { world.shops[n].onDo = [...(ask[n] ?? [])]; world.shops[n].onUndo = [...(undo[n] ?? [])]; }
  let at = 0; const until = (m, count) => { if (count !== pulls[at]) return false; at++; return true; };
  send(world, order); const first = drive(world, until); let out = first;
  if (first === 'crashed') { restart(world); while (world.job && drive(world, until) === 'crashed') restart(world); out = told(world, first); }
  if (again) { send(world, order); out = drive(world, until); if (out === 'crashed') { restart(world); while (world.job && drive(world, until) === 'crashed') restart(world); out = told(world, 'crashed'); } }
  const words = (t) => Object.entries(t).map(([n, l]) => `${n}:${l.map((x) => x.replace(/ /g, '-')).join(',')}`).join('+') || '-';
  const log = world.disk.map((l) => l.what + (l.step ? `:${l.step}` : l.state ? `:${l.state.replace(/ /g, '-')}` : '')).join(' ');
  return { line: `v${version} do=${words(ask)} undo=${words(undo)} pull=${pulls.join(',') || '-'} again=${again ? 1 : 0} | ${out} | ${books(world.shops)} | ${pair(world.moments.map(short))} | ${log || '-'}`, moments: world.moments.length };
}

function cases() {
  const out = [], random = dice(7);
  for (const version of [0, 1, 2, 3]) for (const [i, accident] of ACCIDENTS.entries()) {
    const whole = play(version, accident, [], false); out.push(whole.line, play(version, accident, [], true).line);
    /* the plug, at every moment there is. For the long waits of v3 at every third one */
    for (let n = 1; n <= whole.moments; n += whole.moments > 40 && i > 8 ? 3 : 1) out.push(play(version, accident, [n], false).line);
    for (let k = 0; k < 3; k++) { const a = 1 + Math.floor(random() * whole.moments), b = a + 1 + Math.floor(random() * 14); out.push(play(version, accident, [a, b], k === 2).line); }
  }
  return out;
}

export default function check({ fail, write, root }) {
  const file = join(root, 'labs/saga/tests/page_cases.txt');
  const head = '# Made by: node tools/labs_check.mjs saga --write\n# Accidents with the saga on the page. version, troubles, when the plug is pulled, is the order sent again\n# | what is said | what the shops have | the calls and lines: s c p the shop, u undo, l a line, B or A when the other half is missing | the log\n# pkg/versions/page_test.go does the same with the real code.\n\n';
  const now = head + cases().join('\n') + '\n';
  if (write) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, now); } else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/saga/tests/page_cases.txt is not what the page does now: run it with --write, then go test ./...');
}
