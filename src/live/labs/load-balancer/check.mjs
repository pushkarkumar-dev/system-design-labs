/* Does the page do what the code does? This lets the page's three servers live through trouble and writes down, once a
   second, what the clients saw and how every server stood. labs/load-balancer/pkg/lb/page_test.go lets the real balancer
   live through the same. node tools/labs_check.mjs load-balancer --write makes the list again after a change. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createSim } from './balance.js';
import { lab } from './lab.js';

/* [at second, what, server (-1: all), value] */
const TROUBLE = {
  quiet: [],
  'one slow': [[3, 'work', 1, 500]],
  'one dies and comes back': [[3, 'crash', 1], [14, 'start', 1]],
  'one only errors, then not': [[3, 'errors', 2, 1], [15, 'errors', 2, 0]],
  'a busy bad hour': [[3, 'errors', -1, .5], [3, 'rate', -1, 100], [11, 'errors', -1, 0], [11, 'rate', -1, 70]],
  'all slow for two seconds': [[3, 'work', -1, 1000], [5, 'work', -1, 100]],
  'all gone': [[3, 'crash', 0], [3, 'crash', 1], [3, 'crash', 2], [10, 'start', 0], [12, 'start', 1]],
};
const SECONDS = 25;

/* a visitor asks in this step of 5 ms. The same arithmetic stands in page_test.go */
const asks = (step, rate) => (step * rate) % 200 < rate;

function play(version, name) {
  const sim = createSim({ version }), seen = []; let rate = 70;
  for (let step = 1; step <= SECONDS * 200; step++) {
    for (const [at, what, server, value] of TROUBLE[name]) if (at * 200 === step - 1) {
      for (const s of sim.servers) {
        if (server >= 0 && s.i !== server) continue;
        if (what === 'work') s.work = value; if (what === 'errors') s.errors = value; if (what === 'crash') sim.crash(s.i); if (what === 'start') sim.revive(s.i);
      }
      if (what === 'rate') rate = value;
    }
    sim.step(asks(step, rate));
    if (step % 200 === 0) seen.push([sim.good, sim.failed, sim.second, ...sim.servers.map((s) => s.got), ...sim.servers.map((s) => sim.inside(s.i).length), sim.servers.map((s) => (s.out ? 'x' : 'o')).join(''), version === 3 ? Math.round(sim.coins * 100) : 0]);
  }
  return { name, version, trouble: TROUBLE[name], seen };
}
const cases = () => '[\n' + [0, 1, 2, 3].flatMap((v) => Object.keys(TROUBLE).map((n) => JSON.stringify(play(v, n)))).join(',\n') + '\n]\n';

/* whoever guesses is asked once for every harm, and exactly one of the answers is right */
const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
function guesses(fail) {
  for (const version of [0, 1, 2, 3]) for (const { id } of lab.harm) for (const seed of [3, 4]) {
    let words = 9, right = 0;
    for (let pick = 0; pick < words; pick++) {
      const live = lab.live({ version, random: dice(seed) }), tell = () => live.tell({ guessing: true }); let asked = 0, came = 0;
      const go = (s) => { for (let t = 0; t < s; t += 1 / 30) { live.tick(1 / 30); for (const [what] of live.events()) if (what === 'result') came++; } };
      go(3); tell(); live[id](); for (let i = 0; i < 200 && !came; i++) { go(.22); const t = tell(); if (t.ask) { asked++; words = t.acts.length; t.acts[pick][1](); } }
      const { text } = tell(); if (/^\*\*Right/.test(text)) right++;
      if (asked !== 1 || came !== 1 || text.length > 215) fail(`v${version} ${id}`, `with guessing: asked ${asked} times, ${came} results, ${text.length} letters in "${text}"`);
    }
    if (right !== 1) fail(`v${version} ${id}`, `with guessing: ${right} of ${words} answers are right`);
  }
}

export default function check({ fail, write, root }) {
  guesses(fail);
  const file = join(root, 'labs/load-balancer/pkg/lb/testdata/page.json'), now = cases();
  if (write) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, now); } else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/load-balancer/pkg/lb/testdata/page.json is not what the page does now: run it with --write, then go test ./pkg/lb');
}
