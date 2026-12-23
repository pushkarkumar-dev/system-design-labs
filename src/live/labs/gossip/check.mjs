/* The page plays the code of the lab in JavaScript (swim.js). This writes down what the page does in some runs, and
   labs/gossip/pkg/swim/page_test.go lets the Go code play the same runs. Both have to agree on every line of every
   list, on the number of messages and on the number of bytes. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ALIVE, createSim } from './swim.js';
import { WAVE } from './story.js';

const FILE = 'labs/gossip/pkg/swim/testdata/page.json';
/* a script is a list of [what, number]: run lets milliseconds pass, everything else is about one server, or about all */
const SCRIPTS = [
  ['start', [['run', 600], ['run', 600], ['run', 1000], ['run', 3000], ['add', 0], ['run', 1000], ['run', 2000]]],
  ['kill', [['run', 9000], ['crash', 4], ['run', 2500], ['run', 2500], ['run', 5000], ['restart', 4], ['run', 1500], ['run', 4000]]],
  ['freeze', [['run', 9000], ['pause', 2], ['run', 3000], ['resume', 2], ['run', 400], ['run', 2000], ['pause', 2], ['run', 14000], ['resume', 2], ['run', 1000], ['run', 9000]]],
  ['halves', [['run', 9000], ['halves', 4], ['run', 4000], ['run', 11000], ['whole', 0], ['run', 1500], ['run', 15000]]],
  ['loss', [['run', 9000], ['line', 3], ['loss', 20], ['run', 5000], ['run', 15000], ['loss', 0], ['run', 6000]]],
];
export function play(version, size, seed, travel, script) {
  const s = createSim({ version, size, seed, travel }), at = (i) => s.order[i], states = [];
  const half = (n) => (from, to) => (s.order.indexOf(from) < n) === (s.order.indexOf(to) < n);
  const act = { run: (v) => { s.run(v); states.push(s.order.map((who) => s.order.map((about) => { const l = s.says(who, about); return l ? 'asd'[l[0]] + l[1] : '?'; }).join('')).join(' ')); }, crash: (i) => s.crash(at(i)), restart: (i) => s.restart(at(i)), pause: (i) => s.pause(at(i)), resume: (i) => s.resume(at(i)), add: () => s.add(), halves: (n) => { s.reach = half(n); }, whole: () => { s.reach = null; }, line: (i) => { s.reach = (from, to) => !((from === at(0) && to === at(i)) || (from === at(i) && to === at(0))); }, loss: (v) => { s.loss = v / 100; } };
  for (const [what, v] of script) act[what](v);
  return { states, sent: s.sent, bytes: s.bytes, longest: s.longest };
}
/* the run behind the picture of the hundred servers in story.js: who told each of them about the new one, and in which round */
export function wave(seed) {
  const id = (a) => +a.slice(6).split(':')[0] - 1, hits = []; let fresh = '';
  const s = createSim({ version: 0, size: 99, seed, travel: 70, watch: (what, f, news) => { if (what === 'arrive' && fresh && news.includes(fresh)) hits.push([s.now, id(f.from), id(f.to)]); } });
  for (const a of s.order) for (const b of s.order) s.nodes.get(a).node.join(b);
  s.run(2000); fresh = s.add(); s.until(9000, () => s.count(fresh, ALIVE) === 99);
  const from = Array(100).fill(-1), round = Array(100).fill(0); for (const [t, a, b] of hits) { from[b] = a; round[b] = Math.floor((t - hits[0][0]) / 500) + 1; }
  return { seed, round: round.join(''), from };
}
export default function check({ fail, write, root }) {
  if (JSON.stringify(wave(WAVE.seed)) !== JSON.stringify(WAVE)) fail('wave', 'the picture of the hundred servers in story.js is not what the code does today');
  const plays = []; for (const [name, script] of SCRIPTS) for (let version = 0; version < 4; version++) for (const [size, seed, travel] of [[8, 1, 70], [8, 2, 10]]) plays.push({ name, version, size, seed, travel, ...play(version, size, seed, travel, script) });
  for (const version of [0, 3]) plays.push({ name: 'start', version, size: 40, seed: 3, travel: 10, ...play(version, 40, 3, 10, SCRIPTS[0][1]) });
  plays.push({ name: 'start', version: 0, size: 99, seed: WAVE.seed, travel: 70, ...play(0, 99, WAVE.seed, 70, SCRIPTS[0][1]) });
  const text = `${JSON.stringify({ about: 'Written by src/live/labs/gossip/check.mjs with node tools/labs_check.mjs gossip --write. page_test.go reads it.', scripts: Object.fromEntries(SCRIPTS), plays }).replaceAll('{"name"', '\n{"name"')}\n`, file = join(root, FILE);
  if (write) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); } else if (!existsSync(file) || readFileSync(file, 'utf8') !== text) fail('cases', `${FILE} is not what the page plays today. Run it with --write, and then the Go tests of the lab.`);
}
