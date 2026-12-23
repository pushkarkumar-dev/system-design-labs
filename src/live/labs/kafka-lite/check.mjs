/* Does the log on the page do what the real one does? This writes down what the tapes of v0 to v2 answer to many random
   questions, and everything that the readers of v3 ask their broker while the page runs, crashes included.
   labs/kafka-lite/pkg/broker/page_test.go asks the Go code the same. node tools/labs_check.mjs kafka-lite --write makes the
   list again after a change. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createTape } from './tape.js';
import { createLive } from './live.js';
import { lab } from './lab.js';
import { NAMES, SIZES } from './story.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const texts = (list) => (list ? list.map((m) => m.text).join(' ') || 'nothing' : 'no such number');

/* v0 to v2: random writes, reads and crashes */
function tapes(version, seed) {
  const random = dice(version * 100 + seed), upTo = (n) => Math.floor(random() * (n + 1)), flush = 1 + upTo(5), how = { version, flush, bytes: 19 * (4 + upTo(5)), index: SIZES.index }, tape = createTape(how), out = [`case v${version} ${seed}`, `sizes ${flush} ${how.bytes} ${how.index}`], say = (op, answer) => out.push(`${op} = ${answer}`);
  for (let i = 0; i < 46; i++) {
    const x = random(), n = tape.start() + upTo(tape.next - tape.start());
    if (x < .56) { const text = NAMES[upTo(15)].toLowerCase(); say(`append ${text}`, tape.append(text).n); }
    else if (x < .7) { const from = random() < .15 ? tape.next + 1 : n, max = upTo(6); say(`read ${from} ${max}`, texts(tape.read(from, max))); }
    else if (x < .82 && version) { const f = tape.find(n); say(`find ${n}`, `${f.file} ${f.steps}`); }
    else if (x < .88 && version) say('flushed', tape.flushed);
    else if (x < .92 && version === 2) { tape.drop(n); say(`drop ${n}`, tape.files.map((f) => f.base).join(' ')); }
    else if (x > .97) { tape.kill(); say('kill', tape.next); } else if (x > .945) { tape.plug(); say('plug', tape.next); }
  }
  say(`read ${tape.start()} 100`, texts(tape.read(tape.start(), 100))); return out.join('\n');
}

/* v3: the page runs, and somebody writes down every call to the broker */
function traffic(harm, seed) {
  const live = createLive({ version: 3, rate: 2 + seed * 2, flush: 1 + seed * 2, batch: 2 + seed, random: dice(seed * 10 + harm.length) }), { broker } = live, out = [`case v3 ${harm} ${seed}`, `sizes ${1 + seed * 2} ${SIZES.bytes} ${SIZES.index}`]; let at = -1, saved = {};
  const say = (op, answer) => { const ms = Math.round(live.time * 1000); if (ms !== at) out.push(`at ${at = ms}`); out.push(answer === undefined ? op : `${op} = ${answer}`); };
  /* what was there before the first call: the tapes, the readers and their places */
  broker.tapes.forEach((x, p) => x.all().forEach((m) => out.push(`append ${p} ${m.text} = ${m.n}`))); for (const m of broker.members) out.push(`join ${m.id}`); for (const p of [0, 1]) out.push(`save ${broker.members[p].id} ${p} ${broker.place(p)} = ok`);
  const spy = (o, name, how) => { const real = o[name]; o[name] = (...a) => { const r = real(...a); how(r, ...a); return r; }; };
  spy(broker, 'join', (r, id) => say(`join ${id}`)); spy(broker, 'beat', (r, id) => say(`beat ${id}`, r ? 'yes' : 'no')); spy(broker, 'mine', (r, id) => say(`mine ${id}`, r.join(' ') || 'none')); spy(broker, 'place', (r, p) => { if (saved[p] !== r) say(`place ${p}`, saved[p] = r); }); spy(broker, 'save', (r, id, p, n) => say(`save ${id} ${p} ${n}`, r));
  broker.tapes.forEach((x, p) => { spy(x, 'append', (m, text) => say(`append ${p} ${text}`, m.n)); spy(x, 'read', (r, from, max) => { if (r?.length) say(`read ${p} ${from} ${max}`, texts(r)); }); for (const name of ['kill', 'plug']) spy(x, name, () => { if (!p) say(name); say(`end ${p}`, x.next); }); });
  const run = (s) => { for (let i = 0; i < s * 30; i++) live.tick(1 / 30); }; run(3); live[harm](); run(harm === 'sleep' ? 12 : 7); if (!live.result) throw new Error(`nothing came of ${harm}`); return out.join('\n');
}
const cases = () => '# Made by: node tools/labs_check.mjs kafka-lite --write\n# What the log on the page answered. page_test.go asks the Go code the same.\n\n' + [...[0, 1, 2].flatMap((v) => [1, 2, 3, 4, 5, 6].map((seed) => tapes(v, seed))), ...['kill', 'plug', 'trip', 'sleep'].flatMap((harm) => [1, 2].map((seed) => traffic(harm, seed)))].join('\n\n') + '\n';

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
  const file = join(root, 'labs/kafka-lite/pkg/broker/testdata/page_cases.txt'), now = cases(); if (write) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, now); } else if (!existsSync(file) || readFileSync(file, 'utf8') !== now) fail('cases', 'page_cases.txt is not what the page does now: run it with --write, then go test');
}
