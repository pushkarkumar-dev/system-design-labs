/* Do the engines on the page do what the real ones do? This writes down searches: the patterns and texts of the page,
   and random ones that a visitor could type, with the answer and the number of looks of each version, and the cards of
   v2. labs/regex-engine/tests/page.rs asks the real engines the same.
   node tools/labs_check.mjs regex-engine --write makes the list again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MAX_LOOKS, MAX_STEPS, attack, compile, count, many, memory, mixed, v0, v1, v2, word } from './regex.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const random = dice(5), roll = (n) => Math.floor(random() * n), any = (list) => list[roll(list.length)];
const part = (deep) => {
  if (!deep || !roll(4)) return any(['a', 'b', 'a', 'b', '.', '[ab]', '[^a]', '^', '$', '', '\\w', '\\d', '\\s', '\\.', '[a-c_]']);
  const a = part(deep - 1), b = part(deep - 1); return any([a + b, a + b, `${a}|${b}`, `(${a}|${b})`, `(${a})*${b}`, `(${a})+${b}`, `(${a})?${b}`]);
};

function searches() {
  const list = [], put = (pattern, text, more = {}) => list.push({ pattern, text, looks: MAX_LOOKS, steps: MAX_STEPS, ...more });
  for (const n of [1, 3, 4, 5, 6, 10, 11, 12, 16, 18, 20, 30]) put('^(a+)+$', attack(n));
  for (const n of [18, 20]) put('^(a+)+$', attack(n), { looks: 100_000_000 });
  put('^(a+)+$', 'a'.repeat(20));
  for (const p of ['^((a+)+)+$', '^(a|aa)+$']) for (const n of [5, 10, 20]) put(p, attack(n));
  for (const t of ['bananarama', word(1000), '', 'Banana']) put('^[a-z]+$', t);
  for (const n of [100, 400]) put('[a-z]+[0-9]', 'a'.repeat(n));
  for (const t of ['ann@example.com', 'ann at example.com']) put('^\\w+@\\w+\\.\\w+$', t);
  put('(a+)+b', 'a'.repeat(400)); put('^(a*)*$', 'b'); put('^(a*)*$', 'aaa');
  put(many(2), mixed(14)); put(many(2), mixed(14), { steps: 6 }); put(many(8), mixed(600)); put(many(8), mixed(600), { steps: 32 }); put(many(6), mixed(3000), { steps: 100 });
  for (let i = 0; i < 300; i++) { const pattern = part(3); for (let k = 0; k < 3; k++) put(pattern, Array.from({ length: roll(9) }, () => any(['a', 'b', 'c', '1', ' '])).join(''), { looks: 5000, steps: 1 + roll(20) }); }
  return list;
}
const BAD = ['(a', 'a)', '*a', 'a**', 'a+?', 'a{2}', '(?:a)', '[a', '[]', '[z-a]', '[a-\\d]', '\\', '\\bfoo', '(a)\\1', '[\\D]', '[[a]]', 'a'.repeat(201)];

const said = (r) => (r.gaveUp ? 'gaveup' : r.found ? 'yes' : 'no');
function line({ pattern, text, looks, steps }) {
  const m = compile(pattern); if (m.error) return `bad\t${pattern}`;
  const a = v0(m, text, looks), b = v1(m, text), memo = memory(), c = v2(m, text, { max: steps }, memo), again = v2(m, text, { max: steps }, memo);
  const cards = (r) => `${said(r)} ${r.looks} ${r.lists} ${r.steps}`;
  return ['search', pattern, text, looks, steps, `${said(a)} ${a.looks}`, `${said(b)} ${b.looks}`, cards(c), cards(again)].join('\t');
}
function cases() {
  const out = [...searches().map(line), ...BAD.map((p) => (compile(p).error ? `bad\t${p}` : `accepted\t${p}`))];
  return '# Made by: node tools/labs_check.mjs regex-engine --write\n# Searches, and what the engines of the page said. tests/page.rs asks the real ones.\n# search, pattern, text, limit of v0, limit of v2, then answer and looks of v0, v1, v2 and v2 again (with its cards and steps)\n' + out.join('\n') + '\n';
}
export default function check({ fail, write, root }) {
  /* the chart counts looks without making them: it has to agree with the runner that makes them one by one */
  for (const p of ['^(a+)+$', '^(a|aa)+$', '[a-z]+[0-9]', '(a|b)*c']) for (let n = 1; n <= 12; n++) { const m = compile(p), r = v0(m, attack(n)); if (r.frames.length !== count(m, attack(n)).looks) { fail('count', `${p} with ${n} a's: ${r.frames.length} looks made, ${count(m, attack(n)).looks} counted`); break; } }
  const file = join(root, 'labs/regex-engine/tests/page_cases.txt'), now = cases(); if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/regex-engine/tests/page_cases.txt is not what the page does now: run it with --write, then cargo test');
}
