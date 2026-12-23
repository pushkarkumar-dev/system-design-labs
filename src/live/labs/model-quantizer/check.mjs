/* Does quantizer.js on the page do what the lab's Python does? This writes, for many rows of weights, the bytes of every
   version and the weights that come back. The two changed lines of the missions and the flipped bit are among them.
   labs/model-quantizer/tests/test_page.py puts the same rows through the Python code.
   node tools/labs_check.mjs model-quantizer --write makes the list again after a change. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { restore, run } from './quantizer.js';
import { RUN, usual } from './scene.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const hex = (bytes) => bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
const big = (w) => w.reduce((b, x, i) => (Math.abs(x) > Math.abs(w[b]) ? i : b), 0);
function rows() {
  const random = dice(7), out = [['the giant row', RUN.giant.weights]];
  for (const [i, { weights }] of RUN.rows.entries()) if (i % 8 === 0) out.push([`real row ${i}`, weights]);
  for (const i of [1, 5]) {
    const w = RUN.rows[i].weights.map(Math.fround), top = big(w.slice(0, 32)), other = top < 16 ? top + 9 : top - 9;
    out.push([`a giant in row ${i}`, w.map((x, k) => (k === 12 ? Math.fround(40 * usual(w)) : x))]);
    out.push([`far below zero in row ${i}`, w.map((x, k) => (k === top ? Math.fround(-1.5 * Math.abs(x)) : x))]);
    out.push([`twins in row ${i}`, w.map((x, k) => (k === other ? -w[top] : x))]);
  }
  out.push(['nothing but zeros', Array(40).fill(0)], ['one up and one down', Array.from({ length: 32 }, (_, i) => (i % 2 ? -1 : 1))], ['halves', [0.5, 1.5, 2.5, 3.5, -0.5, -1.5, -2.5, 7]]);
  for (let i = 0; i < 6; i++) { const n = 1 + Math.floor(random() * 90), k = 10 ** (Math.floor(random() * 6) - 4); out.push([`dice ${i}`, Array.from({ length: n }, () => Math.fround((random() - 0.5) ** 3 * k))]); }
  return out.map(([name, w]) => [name, w.map(Math.fround)]);
}
export function cases() {
  const out = [];
  for (const [name, weights] of rows()) {
    const made = [0, 1, 2, 3].map((v) => { const r = run(v, weights); return { version: v, bytes: hex(r.bytes), back: r.weights }; });
    if (weights.length >= 32) for (const [version, how] of [[2, { abs: false }], [3, { clip: false }]]) { const r = run(version, weights, { how }); made.push({ version, change: Object.keys(how)[0], bytes: hex(r.bytes), back: r.weights }); }
    out.push({ name, weights, made });
  }
  const real = RUN.rows[0].weights.map(Math.fround);
  out.push({ name: 'a flipped bit', weights: real, made: [0, 1, 2, 3].map((v) => { const at = v === 3 ? [1, 4] : [3, 1], r = run(v, real, { flip: at }); return { version: v, flip: at, bytes: hex(r.bytes), back: restore(v, r.bytes, 96).weights }; }) });
  return out;
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/model-quantizer/tests/page_cases.json'), now = `[\n${cases().map((c) => JSON.stringify(c)).join(',\n')}\n]\n`;
  if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/model-quantizer/tests/page_cases.json is not what the page does now: run it with --write, then python -m pytest');
  if (!RUN.made.machine || !RUN.made.date || !RUN.made.command) fail('run.json', 'nobody knows where the weights and the texts come from: python scripts/page_data.py');
  if (RUN.rows.length < 12 || !RUN.texts?.v3 || !RUN.perplexity?.v3) fail('run.json', 'rows, texts or perplexity are missing');
}
