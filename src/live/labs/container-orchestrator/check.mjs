/* Do the cluster and the robots on the page do what the real ones do? This writes down random days in cluster.js: what Mia
   asks for, ticks, the robot's turn, pods and nodes that die, a line that is cut and mended, and after every move each pod
   and how often the robot has looked. labs/container-orchestrator/pkg/orchestrator/page_test.go plays the same days with
   the real code. node tools/labs_check.mjs container-orchestrator --write makes the list again after a change. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createCluster, createRobot } from './cluster.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
function day(version, seed) {
  const random = dice(version * 100 + seed), pick = (n) => Math.floor(random() * n), log = [`case v${version} seed ${seed}`];
  const c = createCluster({ nodes: 3, room: 3 }), robot = createRobot(version, c);
  let image = 1;
  const move = (words) => {
    const [what, ...a] = words.split(' ');
    if (what === 'apply') c.apply({ name: a[0], image: a[1], replicas: +a[2], surge: +a[3], unavailable: +a[4] });
    else if (what === 'tick') c.tick();
    else if (what === 'robot') robot.run();
    else if (what === 'crash') c.crash(a[0]);
    else if (what === 'crashnode') c.crashNode(a[0]);
    else if (what === 'back') c.back(a[0]);
    else if (what === 'cut') c.cutLine();
    else c.mendLine();
    log.push(words, `= ${c.pods.map((p) => `${p.name}/${p.image}/${p.status}/${p.node || '-'}`).join(' ') || 'no pods'} looks ${c.looks}`);
  };
  ['apply shop shop:1 3 1 1', 'apply blog blog:1 1 1 0', 'robot', 'tick', 'robot', 'tick', 'robot', 'tick'].forEach(move);
  for (let i = 0; i < 60; i++) {
    const q = random();
    if (q < .3) move('robot');
    else if (q < .6) move('tick');
    else if (q < .72) { const p = c.pods[pick(c.pods.length)]; move(p ? `crash ${p.name}` : 'tick'); }
    else if (q < .82) {
      if (random() < .45) image++;
      move(`apply ${random() < .85 ? 'shop' : 'blog'} shop:${image}${random() < .2 ? '-broken' : ''} ${pick(6)} ${pick(3)} ${pick(3)}`);
    } else if (q < .85) move(`crashnode n${1 + pick(3)}`);
    else if (q < .9) move(`back n${1 + pick(3)}`);
    else if (q < .94) move('cut');
    else move('mend');
  }
  return log.join('\n');
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/container-orchestrator/testdata/page_cases.txt');
  const cases = [0, 1, 2, 3].flatMap((v) => [1, 2, 3, 4].map((seed) => day(v, seed)));
  const now = '# Made by: node tools/labs_check.mjs container-orchestrator --write\n# Days in the cluster on the page, and every pod after every move. pkg/orchestrator/page_test.go asks the real code.\n\n' + cases.join('\n\n') + '\n';
  if (write) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, now); } else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/container-orchestrator/testdata/page_cases.txt is not what the page does now: run it with --write, then go test ./...');
}
