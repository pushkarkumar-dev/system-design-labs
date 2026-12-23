/* Does the Raft on the page do what the real one does? This plays the four episodes, and traffic with every disaster, and
   writes down what was done to the cluster and where all servers stood after it: role, term, vote, clock, list, data.
   labs/raft/tests/page_test.go does the same to the Go code. It has to stand in the same places, millisecond by
   millisecond. node tools/labs_check.mjs raft --write makes the file again after a change; then run the Go tests. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cluster } from './raft.js';
import { createLive } from './live.js';
import { stories } from './story.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/* everything that a server knows, in one line. The Go test writes the same line */
const look = (c) => [...c.ids.map((id) => { const s = c.servers[id]; return s ? [`${id}:${'FCL'[s.role]}`, s.term, s.votedFor, s.leader, s.clock, s.committed, s.snapshot.index, s.log.map((e) => `${e.term}/${e.id}/${e.cmd}`).join(','), [...s.data].map(([k, v]) => `${k}=${v}`).sort().join(',')].join(' ') : `${id}:off`; }), `${c.flying.length} on the way`].join(' | ');
const told = (c) => c.requests.map((r) => `${r.id} ${r.answer?.yes ? `OK ${r.answer.value}` : r.answer ? `ask ${r.answer.leader}` : r.waits ? 'waits' : 'nothing'}`).join(', ');
const sum = (text) => { let h = 0x811C9DC5; for (const b of Buffer.from(text)) h = Math.imul(h ^ b, 0x01000193) >>> 0; return h.toString(16); };       // FNV-1a

/* play() makes one cluster and does things to it. Each of them becomes a line; time that passes ends with a sum of the look */
function record(name, play) {
  const P = Cluster.prototype, real = {}; let c = null, inside = 0, ms = 0; const lines = [], flush = () => { if (ms) lines.push(`pass ${ms} ${sum(look(c))}`); ms = 0; };
  const watch = (act, note) => { real[act] = P[act]; P[act] = function (...a) { c ??= this; if (this === c && !inside) note(a); inside++; try { return real[act].apply(this, a); } finally { inside--; } }; };
  watch('step', () => { ms++; }); for (const act of ['cut', 'join', 'split', 'heal', 'start', 'stop', 'startAll', 'stopAll', 'ask']) watch(act, (a) => { flush(); lines.push([act, ...a.flat()].join(' ')); });
  try { play(); } finally { Object.assign(P, real); } flush(); lines.shift();       // the constructor switches everything on, and so does the Go test
  return [`case ${name}`, `version ${c.version} seed ${c.seed} delay ${c.delay} jitter ${c.jitter} loss ${c.loss} permessage ${c.perMessage} snapshotevery ${c.snapshotEvery}`, ...lines, `look ${look(c)}`, `told ${told(c)}`].join('\n');
}
function cases() {
  const out = stories.map((story, v) => record(`the episode of v${v}`, () => story())), run = (m, seconds) => { for (let t = 0; t < seconds; t += 1 / 20) { m.tick(1 / 20); const q = m.tell({}); if (m.result && t > 8) return; if (q.ask) q.acts[0][1](); } };
  for (const version of [0, 1, 2, 3]) for (const [i, harm] of ['leader', 'split', 'alone', 'plug'].entries()) out.push(record(`v${version}, ${harm}`, () => { const m = createLive({ version, rate: 14, random: dice(version * 10 + i + 1) }); run(m, 3); m[harm](); run(m, 26); }));
  return '# Made by: node tools/labs_check.mjs raft --write\n# What the page did to its five servers, and a sum of all that they knew after it. tests/page_test.go does the same to the real ones.\n\n' + out.join('\n\n') + '\n';
}
export default function check({ fail, write, root }) {
  const file = join(root, 'labs/raft/tests/page_cases.txt'), now = cases(); if (write) writeFileSync(file, now); else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'labs/raft/tests/page_cases.txt is not what the page does now: run it with --write, then go test ./tests/');
}
