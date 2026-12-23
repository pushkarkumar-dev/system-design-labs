/* Do the machines on the page do what the real ones do? This writes down the programs of the page (and sums that a
   visitor could type), and what each of the four machines did with them: the next line, the pile of values and the open
   notes after the steps, and how it ended. labs/bytecode-vm/tests/page.rs runs the same programs with the Rust code.
   node tools/labs_check.mjs bytecode-vm --write makes the list again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PROGRAMS, compile, createVm, text } from './vm.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const OPS = { push: (o) => `push ${o.n}`, load: (o) => `load ${o.n}`, store: (o) => `store ${o.n}`, take: (o) => `capture ${o.n}`, call: (o) => `call ${o.n} ${o.m}`, make: (o) => `function ${o.n}`, value: (o) => `callvalue ${o.n}`, zero: (o) => `ifzero ${o.n}`, jump: (o) => `jump ${o.n}` };

/* sums a visitor could type: the fixed ones of the page, and random ones */
function sums() {
  const list = ['2 + 3 * double(4)', 'double(double(3))', '(1 + 2) * -3', '10 - 3 - 2', 'fib(6)', 'fib(12)', 'factorial(20)', 'factorial(21)', 'countdown(300)', 'double(factorial(5)) - fib(7)'], random = dice(7), roll = (n) => Math.floor(random() * n);
  const sum = (deep) => { const what = roll(deep > 2 ? 1 : 8); return what === 0 ? String(roll(9)) : what < 4 ? `${sum(deep + 1)} ${'+-*'[what - 1]} ${sum(deep + 1)}` : what === 4 ? `(${sum(deep + 1)})` : what === 5 ? `double(${sum(deep + 1)})` : what === 6 ? `factorial(${roll(7)})` : `countdown(${roll(5)})`; };
  while (list.length < 28) { const t = sum(0); if (compile(t)?.program && !list.includes(t)) list.push(t); }
  return list;
}
function programs() {
  const own = [PROGRAMS.plusDouble(), PROGRAMS.factorial(3), PROGRAMS.factorial(5), PROGRAMS.factorial(1000), PROGRAMS.countdown(3), PROGRAMS.countdown(5), PROGRAMS.countdown(1000), PROGRAMS.counter(), PROGRAMS.account(), PROGRAMS.twoCounters()];
  return [...own, ...sums().map((t) => compile(t).program)];
}
/* the last eight of a long list, and how long it is */
const tail = (list, one) => (list.length ? (list.length > 8 ? `${list.length}: ` : '') + list.slice(-8).map(one).join(' ') : '-');
function run(version, program) {
  const vm = createVm({ version, program }), out = [`run v${version}`]; let n = 0;
  while (n < 9000) {
    if (!vm.step()) return [...out, `end ${vm.error || text(vm.result())} after ${n}`];
    n++; if (n <= 60 || n % 97 === 0) out.push(`${n} ${vm.at} | ${tail(vm.stack, (s) => text(s.v))} | ${tail(vm.frames, (f) => `${f.back}:${f.base}`)}`);
  }
  return [...out, `end circles after ${n}`];
}
function cases() {
  const out = programs().map((p) => [`program ${p.source}`, ...p.ops.map((o) => `op ${OPS[o.what] ? OPS[o.what](o) : o.what}`), ...[0, 1, 2, 3].flatMap((v) => run(v, p))].join('\n'));
  return '# Made by: node tools/labs_check.mjs bytecode-vm --write\n# The programs of the page, and what its four machines did with them. tests/page.rs asks the real ones.\n\n' + out.join('\n\n') + '\n';
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/bytecode-vm/tests/page_cases.txt'), now = cases(); if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/bytecode-vm/tests/page_cases.txt is not what the page does now: run it with --write, then cargo test');
}
