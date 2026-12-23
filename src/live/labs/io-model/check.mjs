/* Do the real servers do what the page's servers do? This plays lists of events on the simulation of doors.js, with long
   pauses, and writes down who is answered and how many walks to the kernel it took. labs/io-model/tests/page_test.c
   sends the same events to the real servers. node tools/labs_check.mjs io-model --write makes the list again. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createDoors } from './doors.js';

const range = (n, f) => Array.from({ length: n }, (_, i) => f(i + 1)).join(',');
const SCRIPTS = {
  'a silent client first': 'c1,c2,s2',
  'one client': 'c1,s1',
  'the silent one speaks at last': 'c1,c2,s2,s1',
  'half a request': 'c1,h1,r1',
  'half a request while another asks': 'c1,h1,c2,s2,r1',
  'a request of 8 KB': 'c1,L1',
  'an answer of 4 MiB': 'c1,B1',
  'twelve clients': `${range(12, (i) => 'c' + i)},${range(12, (i) => 's' + i)}`,
};
function play(version, name, events) {
  const w = createDoors({ version }), door = {}; w.tick(1);
  for (const e of events.split(',')) {
    const i = +e.slice(1), what = e[0];
    if (what === 'c') door[i] = w.knock(i); else if (what === 's' || what === 'r') w.ask(door[i]); else if (what === 'h') w.half(door[i]); else if (what === 'L') w.long(door[i]); else w.big(door[i]);
    w.tick(20);
  }
  const who = Object.keys(door).filter((i) => door[i].state === 'done').join(','), big = events.includes('B');
  const { accept, read, write, wait } = w.walks;
  /* a big answer goes in parts whose number depends on the system. v3 has only run in the simulation: of it, only who is answered */
  const counts = version === 3 ? '* * * *' : [accept, read, big ? '*' : write, big && version === 2 ? '*' : wait].join(' ');
  return `${version} | ${events} | ${who || '-'} | ${counts} | ${name}`;
}
const cases = () => '# version | events | answered | accept read write wait | name. Written by the page: src/live/labs/io-model/check.mjs\n'
  + [0, 1, 2, 3].flatMap((v) => Object.entries(SCRIPTS).map(([name, events]) => play(v, name, events))).join('\n') + '\n';

export default function check({ fail, write, root }) {
  /* the numbers that the page says out loud */
  for (const [version, walks] of [[2, 10], [3, 2]]) {
    const w = createDoors({ version }); w.tick(1); const three = [1, 2, 3].map((i) => w.knock(i)); w.tick(20);
    const before = w.total; three.forEach((c) => w.ask(c)); w.tick(20);
    if (w.total - before !== walks || w.answered !== 3) fail(`v${version}`, `three requests at once take ${w.total - before} walks and ${w.answered} are answered, the page says ${walks} and 3`);
  }
  const file = join(root, 'labs/io-model/tests/page_cases.txt'), now = cases();
  if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/io-model/tests/page_cases.txt is not what the page does now: run it with --write, then make test');
}
