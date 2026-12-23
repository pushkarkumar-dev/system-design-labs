/* Does the broker on the page do what the real one does? This writes down what the tubes and inboxes of broker.js answer
   to many random orders, and everything that happens to the newspaper's one while the page runs and things break.
   labs/pubsub/pkg/pubsub/page_test.go asks the Go code the same. node tools/labs_check.mjs pubsub --write makes the
   list again after a change. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { LIMIT, createBroker } from './broker.js';
import { createLive } from './live.js';
import { lab } from './lab.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/* writes down what one box is asked and what it answers. ms(): the time */
function listen(b, box, out, ms) {
  let at = 0, dead = 0, ids = 0; const names = new Map(), name = (id) => names.get(id) ?? names.set(id, `m${++ids}`).get(id);
  const say = (line) => { const now = ms(); if (now !== at) out.push(`at ${at = now}`); out.push(line); }, spy = (what, how) => { const real = b[what]; b[what] = (x, ...a) => { const before = x.items.length, r = real(x, ...a); if (x === box) how(r, before, ...a); return r; }; };
  spy('put', (r, before, m) => { if (!box.left) say(`publish ${name(m.id)} ${m.key || '-'} = ${r === true ? 'in' : r === 'dropped' ? 'dropped' : 'wait'}`); });
  /* a worker asks all the time. One "nothing" is enough, until something else happens */
  spy('pull', (m) => { if (!m && box.dead.length === dead && / = nothing$/.test(out.at(-1))) return; say(`pull = ${m ? `${name(m.id)}:${m.try || 0}` : 'nothing'}`); if (box.dead.length !== dead) { dead = box.dead.length; say(`dead = ${box.dead.map((x) => name(x.id)).join(' ')}`); } });
  spy('ack', (r, before, m) => say(`ack ${name(m.id)} ${m.try} = ${r ? 'yes' : 'too late'}`));
  spy('retry', (r, before, m) => { say(`retry ${name(m.id)} ${m.try} = ${r ? 'yes' : 'too late'}`); if (box.dead.length !== dead) { dead = box.dead.length; say(`dead = ${box.dead.map((x) => name(x.id)).join(' ')}`); } });
  return say;
}
/* random goals, answers in time, too late and not at all */
function games(version, seed) {
  const random = dice(version * 100 + seed), upTo = (n) => Math.floor(random() * (n + 1)); let ms = 0, ids = 0; const b = createBroker({ version }), box = b.box(), out = [`case v${version} ${seed}`], say = listen(b, box, out, () => ms), held = [];
  for (let i = 0; i < 90; i++) {
    ms += upTo(8) * 500; const x = random(), m = held.length ? held[upTo(held.length - 1)] : null;
    if (x < .35) b.put(box, { id: ++ids, key: random() < .8 ? String(upTo(2)) : '' }); else if (x < .65) { const got = b.pull(box, ms / 1000); if (got) held.push(got); } else if (version === 1 || !m) continue; else if (x < .82) b.ack(box, m); else b.retry(box, m, ms / 1000);
    if (i % 10 === 9) say(`waiting = ${box.items.length}`);
  }
  return out.join('\n');
}
/* the page runs, and somebody listens */
function traffic(version, harm, seed) {
  const live = createLive({ version, rate: 10 + seed * 4, random: dice(seed * 10 + harm.length) }), w = live.world, box = w.readers[1].box, out = [`case v${version} ${harm} ${seed}`], run = (s) => { for (let i = 0; i < s * 30; i++) live.tick(1 / 30); };
  if (w.pipe.length !== 2 || box.items.length) throw new Error('the page starts in another way now'); const say = listen(w.broker, box, out, () => Math.round(w.t * 1000));
  run(3); live[harm](); for (let i = 0; i < 90 && !live.result; i++) run(.5); if (!live.result) throw new Error(`nothing came of ${harm} in v${version}`); if (!box.left) say(`waiting = ${box.items.length}`); return out.join('\n');
}
const cases = () => `# Made by: node tools/labs_check.mjs pubsub --write\n# What the broker on the page answered. page_test.go asks the Go code the same. A box holds ${LIMIT}.\n\n` + [...[1, 2, 3].flatMap((v) => [1, 2, 3, 4, 5, 6].map((seed) => games(v, seed))), ...[1, 2, 3].flatMap((v) => ['slow', 'down', 'crash', 'name', 'leave'].map((harm, i) => traffic(v, harm, 1 + ((v + i) % 2))))].join('\n\n') + '\n';

/* one answer to each question is right */
function fair(fail) {
  const play = (version, id, pick) => {
    const live = lab.live({ version, ...Object.fromEntries(lab.dials.map((d) => [d.id, d.start])), random: dice(3) }), tell = () => live.tell({ guessing: true }), seen = { n: 0, came: false };
    const go = (s) => { for (let t = 0; t < s; t += 1 / 30) { live.tick(1 / 30); for (const [what] of live.events()) if (what === 'result') seen.came = true; } };
    go(3); tell(); live[id](); for (let i = 0; i < 260 && !seen.came; i++) { go(.22); const t = tell(); if (t.ask) { seen.n = t.acts.length; t.acts[pick][1](); } } seen.right = /^\*\*Right/.test(tell().text) ? 1 : 0; return seen;
  };
  for (const version of lab.versions.keys()) for (const { id } of lab.harm) { const { n, right } = play(version, id, 0); let all = right; for (let i = 1; i < n; i++) all += play(version, id, i).right; if (n && all !== 1) fail(`v${version} ${id}`, `${all} of ${n} answers are right`); }
}

export default function check({ fail, write, root }) {
  fair(fail);
  const file = join(root, 'labs/pubsub/pkg/pubsub/testdata/page_cases.txt'), now = cases(); if (write) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, now); } else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'page_cases.txt is not what the page does now: run it with --write, then go test');
}
