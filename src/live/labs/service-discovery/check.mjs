/* The page plays the rules of the lab in JavaScript (registry.js). This writes down what the page does in some runs, and
   labs/service-discovery/pkg/discovery/page_test.go lets the Go code play the same runs. After every step both have to
   agree on the registry's list, the caller's list and the number of requests that did and did not arrive. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createSim } from './registry.js';

const FILE = 'labs/service-discovery/pkg/discovery/testdata/page.json';
/* a script is a list of [what, server, address]. run lets milliseconds pass, sampled so that the moments in between are compared too */
const SCRIPTS = {
  crash: [['run', 3000], ['beat', 2], ['crash', 2], ['run', 20000], ['run', 11000], ['run', 40000]],
  back: [['beat', 2], ['crash', 2], ['run', 5000], ['start', 2, '22'], ['run', 3000], ['run', 9000], ['run', 30000], ['crash', 2], ['run', 45000], ['start', 2, '2'], ['run', 20000]],
  leave: [['beat', 2], ['stop', 2], ['run', 900], ['run', 2000], ['run', 14000], ['run', 30000], ['start', 2, '2'], ['run', 800], ['run', 25000]],
  beat: [['beat', 2], ['mute', 2], ['run', 10000], ['unmute', 2], ['run', 40000]],
  down: [['run', 2000], ['down', 0], ['run', 3000], ['run', 35000], ['crash', 3], ['run', 22000], ['up', 0], ['run', 1000], ['run', 9000], ['run', 30000]],
  forgot: [['beat', 2], ['restart', 0], ['run', 700], ['run', 1800], ['run', 3000], ['run', 20000]],
  gone: [['crash', 1], ['crash', 2], ['crash', 3], ['crash', 4], ['run', 20000], ['run', 20000], ['start', 3, '23'], ['run', 15000], ['run', 30000]],
  grow: [['add', 0], ['run', 200], ['run', 400], ['run', 5000], ['run', 30000]],
};
export function play(version, script) {
  const s = createSim({ version }), states = [];
  const act = { run: (ms) => { s.run(ms); states.push(`${s.lookup().map((e) => `${e.id}@${e.addr}`).join(' ')} | ${(s.card || []).map((e) => `${e.id}@${e.addr}`).join(' ')} | ${s.good} ${s.failed}`); }, beat: (i) => s.toBeatOf(i), crash: (i) => s.crash(i), stop: (i) => s.stop(i), start: (i, a) => s.start(i, a), mute: (i) => { s.server(i).mute = true; }, unmute: (i) => { s.server(i).mute = false; }, down: () => { s.down = true; }, up: () => { s.down = false; }, restart: () => s.restart(), add: () => s.add() };
  for (const [what, a, b] of script) act[what](a, b);
  return states;
}
export default function check({ fail, write, root }) {
  const plays = []; for (const [name, script] of Object.entries(SCRIPTS)) for (let version = 0; version < 4; version++) plays.push({ name, version, states: play(version, script) });
  const text = `${JSON.stringify({ about: 'Written by src/live/labs/service-discovery/check.mjs with node tools/labs_check.mjs service-discovery --write. page_test.go reads it.', scripts: SCRIPTS, plays }).replaceAll('{"name"', '\n{"name"')}\n`, file = join(root, FILE);
  if (write) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); } else if (!existsSync(file) || readFileSync(file, 'utf8') !== text) fail('cases', `${FILE} is not what the page plays today. Run it with --write, and then the Go tests of the lab.`);
}
