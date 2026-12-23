/* Does the queue on the page do what the real one does? This writes down what the four queues answer to many random
   questions, and everything that the workers ask their queue while the page runs, crashes and slow jobs included.
   labs/message-queue/pkg/queue/page_test.go asks the Go code the same. node tools/labs_check.mjs message-queue --write
   makes the list again after a change. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createQueue } from './queue.js';
import { createLive } from './live.js';
import { lab } from './lab.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/* writes down what a queue is asked and what it answers. ms(): the time */
function listen(q, out, ms) {
  let at = 0, dead = 0; const say = (line) => { const now = ms(); if (now !== at) out.push(`at ${at = now}`); out.push(line); }, spy = (name, how) => { const real = q[name]; q[name] = (...a) => { const r = real(...a); how(r, ...a); return r; }; };
  spy('send', (m, body, { group = '', key = '', delay = 0 } = {}) => say(`send ${group || '-'} ${(key || '-').replace(' ', '')} ${delay} = ${m ? m.id : 'known'}`));
  /* a worker without a job asks every second. One "nothing" is enough, until something else happens */
  spy('take', (list, max = 1) => { if (!list.length && q.dead.length === dead && / = nothing$/.test(out.at(-1))) return; say(`take ${max} = ${list.map((m) => `${m.id}:${m.receipt || '-'}:${m.receives}`).join(' ') || 'nothing'}`); if (q.dead.length !== dead) { dead = q.dead.length; say(`dead = ${q.dead.map((m) => m.id).join(' ')}`); } });
  spy('done', (r, receipt) => say(`done ${receipt} = ${r ? 'yes' : 'too late'}`)); spy('more', (r, receipt, s) => say(`more ${receipt} ${s} = ${r ? 'yes' : 'too late'}`)); return say;
}
/* random jobs, crashes, answers in time and too late */
function games(version, seed) {
  const random = dice(version * 100 + seed), upTo = (n) => Math.floor(random() * (n + 1)); let ms = 0; const hide = 10 + upTo(30), tries = 1 + upTo(3), q = createQueue({ version, hide, tries }, () => ms), out = [`case v${version} ${seed}`, `sizes ${hide} ${tries}`], say = listen(q, out, () => ms), held = [];
  for (let i = 0; i < 70; i++) {
    ms += upTo(9) * 900; const x = random(), receipt = held.length ? held[upTo(held.length - 1)] : null;
    if (x < .4) q.send('job', { group: random() < .7 ? 'abc'[upTo(2)] : '', key: random() < .4 ? 'k' + upTo(6) : '', delay: random() < .2 ? 1 + upTo(20) : 0 }); else if (x < .75) q.take(1 + upTo(2)).forEach((m) => m.receipt && held.push(m.receipt)); else if (receipt && x < .95) q.done(receipt); else if (receipt) q.more(receipt, upTo(40)); if (i % 10 === 9) say(`waiting = ${q.waiting()}`);
  }
  return out.join('\n');
}
/* the page runs, and somebody listens */
function traffic(version, harm, seed) {
  const live = createLive({ version, rate: 8 + seed * 4, hide: 30, more: seed === 2 ? 'ask' : 'wait', random: dice(seed * 10 + harm.length) }), q = live.queue, out = [`case v${version} ${harm} ${seed}`, 'sizes 30 3']; q.list.forEach((m) => out.push(`send ${m.group || '-'} ${version === 3 ? m.body.replace(' ', '') : '-'} 0 = ${m.id}`));
  if (version < 3) { const real = q.send; q.send = (body, { group, key, ...more }) => real(body, more); } const say = listen(q, out, () => Math.round(live.time * 1000)), run = (s) => { for (let i = 0; i < s * 30; i++) live.tick(1 / 30); };
  run(2); live[harm](); for (let i = 0; i < 40 && !live.result; i++) run(.5); if (!live.result) throw new Error(`nothing came of ${harm} in v${version}`); say(`waiting = ${q.waiting()}`); return out.join('\n');
}
const cases = () => '# Made by: node tools/labs_check.mjs message-queue --write\n# What the queue on the page answered. page_test.go asks the Go code the same.\n\n' + [...[0, 1, 2, 3].flatMap((v) => [1, 2, 3, 4, 5, 6].map((seed) => games(v, seed))), ...[1, 2, 3].flatMap((v) => ['kill', 'slow', 'poison', 'double', 'cancel'].map((harm, i) => traffic(v, harm, 1 + ((v + i) % 2))))].join('\n\n') + '\n';

/* one answer to each question is right, and in a mission no button breaks the untouched code */
function fair(fail) {
  const play = (version, id, pick, dials = {}) => {
    const live = lab.live({ version, ...Object.fromEntries(lab.dials.map((d) => [d.id, dials[d.id] ?? d.start])), random: dice(3) }), tell = () => live.tell({ guessing: pick !== undefined }), seen = { n: 0, right: 0, broken: 0, came: 0 }, go = (s) => { for (let t = 0; t < s; t += 1 / 30) { live.tick(1 / 30); for (const [what, r] of live.events()) if (what === 'result') { seen.came++; seen.broken = r.broken || 0; } } };
    go(3); tell(); live[id](); for (let i = 0; i < 160 && !seen.came; i++) { go(.22); const t = tell(); if (t.ask) { seen.n = t.acts.length; t.acts[pick][1](); } } seen.right = /^\*\*Right/.test(tell().text) ? 1 : 0; return seen;
  };
  for (const version of lab.versions.keys()) for (const { id } of lab.harm) { const { n, right } = play(version, id, 0); let all = right; for (let i = 1; i < n; i++) all += play(version, id, i).right; if (n && all !== 1) fail(`v${version} ${id}`, `${all} of ${n} answers are right`); }
  for (const m of lab.missions) for (const id of lab.missionHarm) if (play(m.version, id, undefined, m).broken) fail(`mission ${m.name}`, `"${id}" breaks the untouched v${m.version} too`);
}

export default function check({ fail, write, root }) {
  fair(fail);
  const file = join(root, 'labs/message-queue/pkg/queue/testdata/page_cases.txt'), now = cases(); if (write) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, now); } else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'page_cases.txt is not what the page does now: run it with --write, then go test');
}
