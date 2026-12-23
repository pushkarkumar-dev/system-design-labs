/* Do the callers on the page hear what real callers would hear? This lets calls go through the page's pipe and writes down
   every message in it, and what each caller heard. labs/rpc-framework/pkg/trouble/page_test.go gives the same questions to
   the real server and the same answers to the real client. node tools/labs_check.mjs rpc-framework --write makes the list
   again after a change. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { lab } from './lab.js';
import { createWire } from './wire.js';

const CALL = { all: ['Stock.CountAll', null], seven: ['Stock.OnShelf', 7] }, over = (c) => c.state === 'done' || c.state === 'gone';
/* script: [who, what, patience] one after the other, or all of them at the same moment */
function play(name, version, lump, script, together = false) {
  const w = createWire({ version, far: 8, lump }), calls = []; for (const [who, what, patience] of script) { const [method, args] = CALL[what] || ['Stock.Count', what], c = w.ask(who, method, args, { patience }); calls.push({ c, method, args, patience }); if (!together) w.until(() => over(c)); }
  w.until(() => calls.every(({ c }) => over(c))); w.tick(200);
  return { name: `${name}, lumps of ${lump}`, version, lump, together, dark: w.dark, calls: calls.map(({ c, ...o }) => ({ ...o, hears: c.state === 'gone' ? 'gives up' : c.error === undefined ? String(c.heard) : 'an error', says: c.reply && !/^not a reply/.test(c.error) ? c.error : undefined })), tape: w.tape.map(([way, bytes]) => way + String.fromCharCode(...bytes)) };
}
function cases() {
  const out = [], three = [['Ana', 'tea'], ['Ben', 'milk'], ['Cem', 'rice']];
  for (const version of [0, 1, 2, 3]) {
    for (const lump of [5, 14, 1400]) { out.push(play('one after the other', version, lump, three)); out.push(play('all at once', version, lump, three, true)); }
    out.push(play('Ana gives up', version, 1400, [['Ana', 'all', 50], ['Ben', 'milk'], ['Cem', 'tea']])); out.push(play('everything', version, 1400, [['Ana', 'all']]));
    out.push(play('shelf 7', version, 1400, [['Cem', 'seven'], ['Ben', 'milk']], true)); out.push(play('things we do not sell', version, 1400, ['coffee', '<tea> & "milk"', 'Käse', '🍵', 'a\nb\u2028c'].map((what) => ['Ana', what])));
  }
  return '[\n' + out.map((c) => JSON.stringify(c)).join(',\n') + '\n]\n';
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
  const file = join(root, 'labs/rpc-framework/pkg/trouble/testdata/page.json'), now = cases(); if (write) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, now); } else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/rpc-framework/pkg/trouble/testdata/page.json is not what the page does now: run it with --write, then go test ./pkg/trouble');
}
