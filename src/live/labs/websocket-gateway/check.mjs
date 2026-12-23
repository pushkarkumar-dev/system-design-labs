/* Do the phones on the page hear what phones hear from the real gateways? This plays short scripts on the page's room, with
   no time for the way of a message, and writes down everything that every line has heard.
   labs/websocket-gateway/pkg/trouble/page_test.go plays the same scripts against the Go gateways, with a clock that jumps.
   node tools/labs_check.mjs websocket-gateway --write makes the list again after a change. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { lab } from './lab.js';
import { createRoom } from './room.js';

const ALL = ['Ann', 'Bob', 'Cat', 'Dan'];
const many = (n, user) => Array.from({ length: n }, (_, i) => ['say', user, String(i + 1)]);
const SCRIPTS = {
  'two messages': [['say', 'Ann', 'lake'], ['say', 'Bob', 'zoo']],
  'a tunnel': [['tunnel', 'Cat'], ['say', 'Ann', 'pier'], ['say', 'Ann', 'cafe'], ['light', 'Cat'], ['say', 'Bob', 'zoo']],
  'a tunnel longer than the tube': [['tunnel', 'Cat'], ...many(300, 'Ann'), ['light', 'Cat'], ['say', 'Ann', '301'], ['cut', 'Cat'], ['back', 'Cat']],
  'an empty battery': [['tunnel', 'Dan'], ['say', 'Ann', 'bar'], ['wait', 100], ['say', 'Ann', 'hill']],
  'a new line, the old one stays': [['tunnel', 'Cat'], ['say', 'Ann', '1'], ['say', 'Ann', '2'], ['say', 'Bob', '3'], ['back', 'Cat'], ['say', 'Bob', '4'], ['wait', 100]],
  'a goodbye and back': [['say', 'Ann', 'park'], ['cut', 'Cat'], ['say', 'Ann', 'lake'], ['say', 'Bob', 'zoo'], ['back', 'Cat']],
  'more missed than the shelf holds': [['cut', 'Cat'], ...many(150, 'Ann'), ['back', 'Cat']],
  'a quiet hour': [['wait', 100], ['say', 'Dan', 'beach']],
};
const word = (e) => `${e.event[0]}${e.number || ''}:${e.user}:${e.event === 'message' ? e.text : e.here.join(',')}`;
const short = (l) => (l.length > 12 ? [...l.slice(0, 6), `and ${l.length - 12} more`, ...l.slice(-6)] : l);
function play(version, name, ops) {
  const w = createRoom({ version }); for (const user of ALL) { w.enter(user); w.settle(); }
  for (const [what, x, text] of ops) { if (what === 'wait') w.tick(x); else w[what](x, text); w.settle(); }
  return { name: `v${version}, ${name}`, version, ops, lines: w.lines.map((l) => ({ user: l.user, heard: short(l.heard.filter((e) => e.event !== 'token').map(word)) })) };
}
/* In v0 a second speaker waits for the lock while the first one waits at a line. The Go test can't wait for that,
   so this script is only for the versions that never wait */
const cases = () => '[\n' + [0, 1, 2, 3].flatMap((v) => Object.entries(SCRIPTS).filter(([name]) => v > 0 || !name.startsWith('a new line')).map(([name, ops]) => JSON.stringify(play(v, name, ops)))).join(',\n') + '\n]\n';

/* whoever guesses is asked once for every harm, and exactly one of the answers is right */
const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
function guesses(fail) {
  for (const version of [0, 1, 2, 3]) for (const { id } of lab.harm) for (const seed of [3, 4]) {
    let right = 0; for (let pick = 0; pick < 3; pick++) {
      const live = lab.live({ version, random: dice(seed) }), tell = () => live.tell({ guessing: true }); let asked = 0, came = 0; const go = (s) => { for (let t = 0; t < s; t += 1 / 30) { live.tick(1 / 30); for (const [what] of live.events()) if (what === 'result') came++; } };
      go(3); tell(); live[id](); for (let i = 0; i < 100 && !came; i++) { go(.22); const t = tell(); if (t.ask) { asked++; t.acts[pick][1](); } } const { text } = tell(); if (/^\*\*Right/.test(text)) right++;
      if (asked !== 1 || came !== 1 || text.length > 215) fail(`v${version} ${id}`, `with guessing: asked ${asked} times, ${came} results, ${text.length} letters in "${text}"`);
    } if (right !== 1) fail(`v${version} ${id}`, `with guessing: ${right} of 3 answers are right`);
  }
}
export default function check({ fail, write, root }) {
  guesses(fail);
  const file = join(root, 'labs/websocket-gateway/pkg/trouble/testdata/page.json'), now = cases(); if (write) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, now); } else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/websocket-gateway/pkg/trouble/testdata/page.json is not what the page does now: run it with --write, then go test ./pkg/trouble');
}
