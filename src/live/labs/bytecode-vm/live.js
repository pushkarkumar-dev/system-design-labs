/* The same machines at work: small programs all the time, a sum of the visitor's own, and five programs that are too much
   for one version or another. The machine starts slowly and gets faster, so a program with six thousand orders ends in time.
   A note can be torn off the spike while a program runs. */
import { JUMPS, PROGRAMS, compile, createVm, text } from './vm.js';
import { desk, snap } from './desk.js';

const FIRST = 330, INTRO = 450, REST = 1700, SHOW = 5200, REMEMBER = 9.5, MOST = 100000, LONG = 4200;      // ms for the first order, before a program, after it, after one of the five; seconds a result is remembered; the most orders; ms for the fast part
const sum = (t) => { const c = compile(t); return { ...c, program: c.program, right: String(c.right) }; };
/* the five programs, and what they should say */
const TESTS = {
  fact: () => ({ program: PROGRAMS.factorial(5), right: '120' }), count: () => ({ program: PROGRAMS.counter(), right: '1, 2, 3', all: true }), bank: () => ({ program: PROGRAMS.account(), right: '150' }),
  deep: () => ({ program: PROGRAMS.countdown(1000), right: '0' }), huge: () => ({ program: PROGRAMS.factorial(1000), right: '0' }),       // 1000! has more than 64 zeros at its end when you write it with 0 and 1
};
export function createLive({ version, room = 256, own = '', how = {}, same = null }) {
  const live = { room, own }, changed = Object.keys(how).length > 0, round = ['double(5)', '2 + 3 * 4', 'double(double(3))', ...(version ? ['countdown(3)'] : [])]; let turn = same?.turn ?? 0, job = null, mine = null, wrong = null, events = [], ago = 0, wants = false, quiet = 0;
  const note = (...e) => events.push(e), size = () => Math.round(live.room), machine = (program, h = how) => createVm({ version, program, room: size(), how: h });
  /* what a program says: every value that comes back to the main program */
  const listen = (vm, said, op) => { if (op === 'return' && !vm.frames.length && !vm.error && vm.stack.length) said.push(text(vm.stack.at(-1).v)); };
  function ahead(program, h) { const vm = machine(program, h), said = []; let n = 0; while (n < MOST) { const op = vm.ops[vm.at]?.what, on = vm.step(); n++; listen(vm, said, op); if (!on) break; } return { n, vm, said, circles: n >= MOST }; }
  const spoken = (j, vm, said) => (vm.error || !vm.stack.length ? null : j.all ? said.join(', ') : text(vm.stack.at(-1).v));

  function start(j) {
    const plan = ahead(j.program); job = { ...j, vm: machine(j.program), said: [], i: 0, clock: -INTRO, due: 0, plan, n: plan.circles ? 260 : plan.n, torn: false, done: null, pick: null, asked: false }; if (changed && j.id) { const r = ahead(j.program, {}); job.normal = spoken(j, r.vm, r.said) ?? r.vm.error; }
  }
  function next() { if (mine) return start({ ...mine, own: true }); start(sum(round[turn++ % round.length])); }
  /* how long order number i may take: slowly first, then faster and faster */
  const pace = (i) => { const n = job.n, q = n <= 20 ? 1 : n <= 80 ? .955 : .93; return Math.max(n > 80 ? LONG / n : 0, FIRST * q ** i); };
  function step() {
    const { vm } = job, op = vm.ops[vm.at]?.what, was = vm.frames.length, ms = pace(job.i); vm.step(); job.i++; job.due += pace(job.i); listen(vm, job.said, op); if (ms > 40 || quiet <= 0) { quiet = 60; const deep = Math.min(1, vm.frames.length / 10); note(vm.frames.length > was ? 'step' : 'soft', .2 + .7 * deep); }
    if (vm.over || vm.error || (job.plan.circles && job.i >= job.n) || job.i > MOST) finish();
  }
  function finish() {
    const { vm, id } = job, said = spoken(job, vm, job.said), circles = !vm.over && !vm.error, kind = vm.error === 'TooManyFrames' ? 'full' : vm.error || circles ? 'lost' : said === job.right ? 'right' : 'wrong'; job.done = kind; job.clock = 0; job.kind = kind; job.circles = circles;
    const r = { harm: job.torn ? undefined : id, id, kind, said, right: job.right, broken: changed ? +((said ?? vm.error) !== job.normal && !job.torn) : +(kind !== 'right'), deepest: vm.deepest, calls: vm.calls, room: size(), torn: job.torn, own: job.own, source: job.program.source, circles, normal: job.normal };
    if (id) { live.result = r; ago = 0; if (job.pick !== null) { const right = id === 'count' || id === 'bank' ? +(kind !== 'right') : { right: 0, lost: 1, full: 2, wrong: 3 }[kind]; r.guess = job.pick === right; note(r.guess ? 'yes' : 'no'); } note('result', r); } else { live.last = r; note(kind === 'right' ? 'hit' : 'no'); }
  }

  live.tick = (dt) => {
    ago += dt; quiet -= dt * 1000; if (live.result && ago > REMEMBER) live.result = null; if (job.hold) { if (wants) return; job.hold = false; }
    job.clock += dt * 1000; if (job.done) { if (job.clock > (job.id ? SHOW : REST)) next(); return; } while (!job.done && job.clock >= job.due) step();
  };
  live.events = () => { const l = events; events = []; return l; };
  for (const id in TESTS) live[id] = () => { live.result = null; start({ ...TESTS[id](), id }); job.hold = wants; note('step', .5); };
  live.can = (what) => { const id = +String(what).split(':')[1]; return version > 0 && !changed && !job.done && !job.hold && String(what).startsWith('note:') && job.vm.frames.some((f) => f.id === id); };
  live.press = (what) => { if (!live.can(what)) return; const i = job.vm.frames.findIndex((f) => f.id === +what.split(':')[1]); job.vm.frames.splice(i, 1); job.torn = true; note('off'); };
  live.changed = (id) => {
    if (id === 'own') { const c = compile(live.own || ''); wrong = c?.error || null; mine = null; if (c && !c.error) { const { n, circles } = ahead(c.program); if (n >= MOST && !(circles && version === 0)) wrong = 'That needs too many orders to watch. fib(18) is the most I can show.'; else mine = { program: c.program, right: c.right === null ? null : String(c.right) }; } if (!job?.id || job.done) { live.last = null; next(); } }
    else if (id === 'room' && job && !job.id && !job.done) { if (job.vm.frames.length > size()) next(); else job.vm.room = size(); }
  };
  live.meters = () => { const { vm } = job; return [[`${vm.frames.length.toLocaleString('en-US')} of ${version ? size().toLocaleString('en-US') : 1}`, vm.error === 'TooManyFrames'], [String(vm.deepest), false], [vm.calls.toLocaleString('en-US'), false]]; };
  Object.defineProperties(live, { busy: { get: () => !!job.id && !job.done }, turn: { get: () => turn }, job: { get: () => job } });

  live.view = () => { const { vm } = job, ms = pace(job.i), before = !job.done && JUMPS.has(vm.ops[vm.at]?.what) && ms > 150 && job.due - job.clock < ms * .45, last = snap(vm); return desk(last, { quick: true, ms, head: before ? vm.at : last.line, answer: job.done === 'right' || job.done === 'wrong' ? job.done : null, press: version > 0 && !changed && !job.done }); };

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  const IDLE = ['One clip, one note. That is enough for a function that calls nobody. **Now run one that calls itself.**', 'Every call puts a note on the spike. **Now run something that counts, or that goes really deep.**', 'What two functions share lies in a box of its own. **And how deep can it go now?**', 'A call right before return needs no note of its own. **Can you still fill the spike?**'];
  const RUNS = { fact: '**factorial(5)** calls itself down to 0, and multiplies on the way back.', count: '**A counter.** next is called three times, and each time it should say one more.', bank: '**An account for two.** pay_in puts 50 into it, and then show looks.', deep: '**countdown(1000)** calls itself a thousand times. After each call nothing is left to do.', huge: '**factorial(1000)** calls itself a thousand times. After each call it still has to multiply.' };
  const ASKS = { fact: ['factorial(5) is 120. **What will this machine say?**', ['120', 'It gets lost', 'The spike is full']], count: ['next is called three times, and it should say 1, 2, 3. **What will it say?**', ['1, 2, 3', '1, 1, 1']], bank: ['100 are in the account, and pay_in adds 50. **What does the other function see?**', ['150', '100']], deep: ['countdown(1000) calls itself a thousand times. **Does it come to an end?**', ['Yes', 'It gets lost', 'The spike is full']], huge: ['factorial(1000) has to multiply after every call. **Does it come to an end?**', ['Yes', 'It gets lost', 'The spike is full']] };
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    wants = guessing && !task; const is = (t, bad = false, ...acts) => ({ text: t, bad, acts });
    if (job.hold && wants) { const [q, words] = ASKS[job.id]; return { text: q, ask: true, acts: words.map((w, i) => [w, () => { job.pick = i; job.hold = false; }]) }; }
    if (job.id && !job.done) return is(job.torn ? '**You tore off a note.** One call will not find its way back.' : RUNS[job.id]);
    if (live.result) { const v = verdict(live.result, version, task); return { text: (live.result.guess === undefined ? '' : live.result.guess ? '**Right.** ' : '**Not this time.** ') + v.text, bad: v.bad, acts: v.go !== undefined && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [] }; }
    if (wrong) return is(wrong, true); if (job.torn) return is(job.done ? `**It says ${job.vm.error ? 'nothing' : text(job.vm.result())}, and ${job.right} was right.** Without its note a call can't go back to the right place.` : '**You tore off a note.** One call will not find its way back.', !!job.done);
    if (mine) { const r = live.last?.own && live.last.source === mine.program.source ? live.last : null; if (!r) return is(`Your own program: ${mine.program.source.slice(0, 60)}`); if (r.kind === 'right' || (r.kind === 'wrong' && r.right === 'null')) return is(`**${r.source.slice(0, 60)} is ${r.said}.** ${r.calls ? `${some(r.calls, 'call')}, and at most ${some(r.deepest, 'note')} at the same time.` : 'No call, and so no note. The signs come after their numbers.'}`); return is(r.circles ? '**It goes round in circles.** The only note leads back to the same line, again and again.' : r.kind === 'full' ? `**The spike is full at ${r.room.toLocaleString('en-US')} notes.** ${version === 3 ? 'After each call there is still work to do.' : 'It goes too deep for this machine.'}` : '**It is lost.** The note that it needs was pushed off the clip.', true, ...(version < 3 && !task ? [[`Try v${r.kind === 'full' ? 3 : 1}`, () => to(r.kind === 'full' ? 3 : 1)]] : [])); }
    return is(IDLE[version]);
  };
  if (same) { live.room = same.room; live.own = same.own; } live.changed('own'); if (!job) next(); return live;
}
export const some = (n, one) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`;

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => [r.kind, r.kind !== 'right', { right: 'the answer is right', wrong: `a wrong answer: ${r.said}`, lost: 'it does not find its way back', full: 'the spike is full' }[r.kind]];

/* what happened, in words: { text, bad, go } */
export function verdict(r, version, task = false) {
  if (r.torn) return { text: `**You tore off a note, and it ${r.said === null ? 'got lost' : `says ${r.said}`}.** Without its note a call can't go back to the right place.`, bad: true };
  if (r.normal !== undefined && r.normal !== null) return r.broken ? { text: `**It says ${r.said}. With the line it says ${r.normal}.**`, bad: true } : { text: `**${r.said ?? 'The spike is full'}. With the line it is the same.** Try another program.` };
  const at = r.room.toLocaleString('en-US'), lost = '**It is lost.** Every call pushed the note of its caller off the clip. One of them found its way back, and then the clip was empty.';
  if (r.kind === 'lost') return { text: lost, bad: true, go: 1 };
  if (r.kind === 'full') return r.id === 'deep' ? { text: `**The spike is full at ${at} notes.** And every caller only waits to hand the result on.`, bad: true, go: 3 } : version === 3 ? { text: `**Full at ${at} notes, here as well.** After each call comes mul, so no call can take over a note.`, bad: true } : { text: `**The spike is full at ${at} notes.** Every caller waits, because it still has to multiply.`, bad: true, go: 3 };
  if (r.id === 'fact') return { text: `**120, and that is right.** ${some(r.deepest, 'note')} at the same time, and each call found its own.` };
  if (r.id === 'count') return r.kind === 'right' ? { text: '**1, 2, 3.** The count lies in a box, and every call finds it again.' } : { text: `**${r.said}.** Every call worked on a fresh copy, and the copy was thrown away.`, bad: true, go: 2 };
  if (r.id === 'bank') return r.kind === 'right' ? { text: '**150. Both see the same money.** They hold cords to the same box.' } : { text: `**${r.said}, although 50 were paid in.** Each of the two functions had a copy of its own.`, bad: true, go: 2 };
  if (r.id === 'huge') return { text: `**It comes to an end, with ${some(r.deepest, 'note')}.** The real number has 2,568 digits. What is left of it in 64 bits is 0.` };
  return { text: r.deepest === 1 ? `**${some(r.calls, 'call')}, and one note.** Every call took over the note of its caller.` : `**It comes to an end, with ${some(r.deepest, 'note')}.** More room helps, until somebody goes deeper.` };
}
