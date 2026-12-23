/* Does the server on the page do what the real server does? This sends texts to the page's server and writes down what
   each version answers, what stands on the list afterwards and when a slow sender is sent away.
   labs/http-server/pkg/trouble/page_test.go sends the same texts to the Go servers. node tools/labs_check.mjs http-server
   --write makes the list again after a change. It also checks the guesses and the ten pictures. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { lab } from './lab.js';
import { createHouse, createReader, createShop, get, post, tenPictures, twice } from './stream.js';

const half = 'POST /add HTTP/1.1\r\nHost: shop\r\nContent-Length: 4\r\n\r\nmi';
const TEXTS = [
  ['one picture', get('/picture/1')], ['an upload', post('/add', 'cakes')], ['two requests in one piece', post('/add', 'milk') + get('/list')],
  ['three pictures at once', get('/picture/1') + get('/picture/2') + get('/picture/3')],
  ['the length is one too small', post('/add', 'cakes', 4) + get('/list')], ['the length is one too big', post('/add', 'cakes', 6) + get('/list')],
  ['two lengths, a request hidden inside', twice() + get('/list')], ['4 exabytes', post('/add', '', '4611686018427387904')],
  ['a length with a plus', post('/add', 'milk', '+4')], ['one byte too much', post('/add', '', 1048577)], ['a header twice', 'GET /list HTTP/1.1\r\nHost: shop\r\nHost: bank\r\n\r\n'],
  ['no Host', 'GET /list HTTP/1.1\r\n\r\n'], ['a strange word', 'BREW /list HTTP/1.1\r\nHost: shop\r\n\r\n'], ['not a request', 'hello\r\n\r\n'],
];
/* what one connection of a version does with one text: its answers in order, and the list */
function play(version, text) {
  const shop = createShop(), h = createHouse({ version, shop }); h.send('x', text); h.readAll();
  const answers = []; for (const j of h.jobs) { answers.push(`${j.status} ${j.body}`); if (j.closing) break; }
  return { dies: h.reader.dead, answers: h.reader.dead ? [] : answers, list: shop.items };
}
/* a sender that writes one piece, waits, writes the next: when does the server hang up? 0 means never (within a minute) */
function slow(version, first, every, more) {
  const r = createReader(version); r.arrive(0); for (const c of first.replace(/\r\n/g, '\n')) r.take(c, 0);
  for (let t = 1; t <= 60; t++) { if (r.expired(t)) return t; if (every && t % every === 0) { r.arrive(t); r.take(more, t); } }
  return 0;
}
function cases() {
  const out = { texts: [], slow: [] };
  for (const [name, text] of TEXTS) for (const version of [0, 1, 2, 3]) out.texts.push({ name, version, text, ...play(version, text) });
  for (const version of [0, 1, 2, 3]) {
    out.slow.push({ name: 'a letter every 4 seconds', version, first: 'G', every: 4, more: 'x', hangsUpAfter: slow(version, 'G', 4, 'x') });
    out.slow.push({ name: 'half a request, then nothing', version, first: 'GET /li', every: 0, more: '', hangsUpAfter: slow(version, 'GET /li', 0, '') });
    out.slow.push({ name: 'half a body, then nothing', version, first: half, every: 0, more: '', hangsUpAfter: slow(version, half, 0, '') });
  }
  return JSON.stringify(out, null, 1) + '\n';
}
/* whoever guesses is asked once for every harm, and exactly one of the answers is right */
const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
function guesses(fail) {
  for (const version of [0, 1, 2, 3]) for (const { id } of lab.harm) for (const seed of [3, 4]) {
    let words = 9, right = 0; for (let pick = 0; pick < words; pick++) {
      const live = lab.live({ version, random: dice(seed) }), tell = () => live.tell({ guessing: true }); let asked = 0, came = 0; const go = (s) => { for (let t = 0; t < s; t += 1 / 30) { live.tick(1 / 30); for (const [what] of live.events()) if (what === 'result') came++; } };
      go(3); tell(); live[id](); for (let i = 0; i < 100 && !came; i++) { go(.22); const t = tell(); if (t.ask) { asked++; words = t.acts.length; t.acts[pick][1](); } } const { text } = tell(); if (/^\*\*Right/.test(text)) right++;
      if (asked !== 1 || came !== 1 || text.length > 215) fail(`v${version} ${id}`, `with guessing: asked ${asked} times, ${came} results, ${text.length} letters in "${text}"`);
    } if (right !== 1) fail(`v${version} ${id}`, `with guessing: ${right} of ${words} answers are right`);
  }
}
export default function check({ fail, write, root }) {
  guesses(fail);
  [2000, 1100, 200, 200].forEach((ms, v) => { const sum = tenPictures(v).reduce((a, p) => a + p.ms, 0); if (sum !== ms) fail(`v${v}`, `ten pictures take ${sum} ms on the page, and ${ms} in the Go test`); });
  const file = join(root, 'labs/http-server/pkg/trouble/testdata/page.json'), now = cases(); if (write) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, now); } else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/http-server/pkg/trouble/testdata/page.json is not what the page does now: run it with --write, then go test ./pkg/trouble');
}
