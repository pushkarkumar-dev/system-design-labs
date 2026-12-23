/* Does the ring on the page do what the real ring does? This plays every accident with every version of the page, and
   writes down which carts nobody finds and who has each cart afterwards. labs/consistent-hashing/pkg/ring/page_test.go does
   the same with the Go code. node tools/labs_check.mjs consistent-hashing --write makes the list again after a change. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createLive } from './live.js';
import { PEOPLE, SERVERS, hash } from './ring.js';

const HARMS = ['join', 'kill', 'two', 'second'], SETTINGS = [[0], [1], [2, 100], [2, 1], [2, 20], [3, 100, 2], [3, 100, 1], [3, 100, 3], [3, 7, 2]];

function play(version, marks = 100, copies = 2, servers, harm) {
  const live = createLive({ version, marks, copies, servers, random: () => .5 }); live[harm](); let r = null; for (let i = 0; i < 600 && !r; i++) { live.tick(1 / 30); r = live.events().find(([what]) => what === 'result')?.[1]; }
  return { version, marks, copies, servers: SERVERS.slice(0, servers), harm, joins: r.fresh || '', dies: r.dead, order: r.order || [], missing: r.broken, owners: PEOPLE.map((key) => live.shop.router.owners(key).join(' ')) };
}
function cases() {
  const words = [...PEOPLE, ...SERVERS, 'cache.04#0', 'cache.04#99', '', 'Zoë', '王小明', 'a name that is longer than one block of the hash, which has 64 bytes'], plays = []; for (const s of SETTINGS) for (const servers of [5, 3]) for (const harm of HARMS) plays.push(play(s[0], s[1], s[2], servers, harm));
  return `{\n"madeBy": "node tools/labs_check.mjs consistent-hashing --write",\n"keys": ${JSON.stringify(PEOPLE)},\n"hashes": ${JSON.stringify(Object.fromEntries(words.map((w) => [w, hash(w)])))},\n"plays": [\n${plays.map((p) => JSON.stringify(p)).join(',\n')}\n]\n}\n`;
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/consistent-hashing/pkg/ring/testdata/page.json'), now = cases(); if (write) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, now); } else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'pkg/ring/testdata/page.json is not what the page does now: run it with --write, then go test ./pkg/ring');
}
