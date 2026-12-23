/* The four episodes, one for each version: the same five people come at the same moment, and their words are GPT-2's own
   (run.json). Everything in the picture comes out of the engine (engine.js), so who waits, who is sent back and how long it
   takes is what the rules do, not what the script would like. */
import { BLOCK, LIMIT, TEXTS, WHERE, createRequest, play } from './engine.js';
import { createWorld, opened, scene, secs, snap } from './belt.js';

const NAMES = ['Ana', 'Ben', 'Cem', 'Dia', 'Eli'], TONES = [0, 1, 2, 3, 5], CAST = [0, 1, 2, 3, 4];
export const cast = () => CAST.map((t, i) => createRequest(TEXTS[t], { name: NAMES[i], tone: TONES[i] }));
/* the whole story of each version at once: what the questions ask, and what the marks of the versions before say */
export const ALL = [0, 1, 2, 3].map((v) => { const people = cast(); return { people, ...play(v, people) }; });
const SPAN = ALL[0].now / 1000 * 1.03, ends = (n) => ALL.slice(0, n).map((a, v) => [a.now, `v${v}: ${secs(a.now)}`]);
const only = (...k) => ({ focus: new Set(k) }), blocks = (r) => [...new Set(r.slots.map((s) => `block${Math.floor(s / BLOCK)}`))];
const num = (n) => ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][n] ?? n.toLocaleString('en-US'), Num = (n) => { const t = num(n); return t[0].toUpperCase() + t.slice(1); };
const acts = (...l) => Object.assign((room) => l.at(-1)[1](room), { acts: l });
/* one thing after another in the same step */
const chain = (a, b, gap = 420) => { const l = a.acts, t = l.at(-1)[0] + gap; return acts(...l, ...b.acts.map(([ms, v]) => [t + ms, v])); }, call = (o) => (typeof o === 'function' ? o() : o || {});
/* the picture as if somebody had not come yet: v2 seats a whole group at once, the story shows one after the other */
const without = (s, ...names) => ({ ...s, line: [...s.chairs.filter((r) => r && names.includes(r.name)), ...s.line], chairs: s.chairs.map((r) => (r && names.includes(r.name) ? null : r)), notes: s.notes.map((n) => (n && names.includes(n.k) ? null : n)), passes: s.passes.map((p) => ({ ...p, cells: p.cells.filter((c) => !names.includes(c.k)) })) });

function episode(version) {
  const w = createWorld({ version }), people = cast(), steps = [], [ana, ben, cem, dia, eli] = people;
  const see = (how = {}) => { const { ghost, ...o } = call(how); return scene(snap(w), { ...o, ...(ghost ? { ghost: ALL[0].passes.filter((p) => (ghost === 'all' ? p.reads.Ana : p.start < w.now)).map((p) => [p.start, p.end, Object.values(p.reads)[0]]) } : {}) }); }, step = (say, at, view, extra = {}) => steps.push({ say, at, view, sound: 'step', ...extra });
  /* the first half of a pass (the GPU reads), the second half (the words come out), and both in one step */
  const read = (o = {}) => { const p = w.begin(); return Object.assign(version ? acts([0, see({ ...call(o), dry: true })], [430, see(o)]) : see(o), { p }); };
  const speak = (o = {}) => { w.end(); return see(o); };
  const pass = (o = {}) => { const a = read(o), p = a.p, l = a.acts || [[0, a]]; return Object.assign(acts(...l, [l.at(-1)[0] + 430, speak(o)]), { p }); };
  /* many passes one after another. ms: how long one of them is seen */
  const run = (until, o = {}, ms = 200) => { const l = []; let t = 0; while (!until()) { if (!w.begin()) break; l.push([t, see({ ...o, quick: true })]); w.end(); l.push([t + ms * .5, see({ ...o, quick: true })]); t += ms; } l.push([t + 40, see({ ...o, ...call(o.last) })]); return acts(...l); };
  return { w, steps, people, ana, ben, cem, dia, eli, see, step, read, speak, pass, run };
}

function v0() {
  const e = episode(0), { w, step, see, read, speak, pass, run, people, ana } = e, R = 'v0-read', reads = () => w.passes.at(-1).cells[0].n;
  w.come(ana); w.begin(); step(`Ana types four words, and GPT-2 has to go on writing. What comes next?`, ['v0-plan', 'self.running.append', 'self.waiting.popleft()'], see({ dark: true, next: true }));
  step('In one pass the GPU reads all four tokens. A token is a word, a piece of a word, or a comma.', [R, 'text = request.prompt', 'request.prompt'], see({ next: true }));
  step(`One pass, one new word: **${ana.words[4].trim()}**.`, [R, 'self.hand_out', 'tokens'], speak(), { key: true, sound: 'yes' });
  step('For the next word v0 starts from the top. All the words go in again.', [R, 'text = request.prompt', 'request.prompt + request.answer'], read());
  step(`${Num(reads())} words in, one word out: **${ana.words[5].trim()}**.`, [R, 'self.hand_out', 'tokens'], speak());
  step('Six in, one out. Seven in, one out. The pile gets higher with every word.', [R, 'text = request.prompt', 'request.prompt + request.answer'], run(() => w.passes.length > 4, {}, 900), { key: true });
  const last = pass(); step(`The GPU has read **${w.e.read} words** to write ${num(w.e.written)}. Most of them again and again.`, [R, 'tokens = self.forward', 'self.forward(rows)'], last, { key: true, ask: { text: `Ana has ${num(w.e.written)} new words now. **How many did the GPU read for them?**`, options: [['6', 6], ['9', 9], ['39', 39]], truth: w.e.read } });
  people.slice(1).forEach((r) => w.come(r)); step('Four more people come. There is one seat, and they have to wait until Ana is done.', ['v0-plan', 'if self.waiting', 'self.seat_free()'], see());
  step(`Ana has ${LIMIT} words, the limit here. The GPU read **${ALL[0].passes.reduce((n, p) => n + (p.reads.Ana || 0), 0)}** for them. Nearly all of that was read before.`, [R, 'text = request.prompt', 'request.prompt + request.answer'], run(() => ana.ended, { last: { zoom: 5 } }), { key: true });
  step(`Then the others, one after another. The last word comes after ${secs(ALL[0].now)}.`, ['v0-plan', 'self.running.append', 'self.waiting.popleft()'], run(() => false, { last: { zoom: SPAN } }, 90));
  return { ...e, end: { bad: true, say: `<b>${w.e.read} words read, to write ${w.e.written}.</b> The GPU forgets everything after each pass.`, go: 'Next: v1, keep notes' } };
}

function v1() {
  const e = episode(1), { w, step, see, read, speak, pass, run, people, ana, ben, eli } = e, R = 'v1-read';
  people.forEach((r) => w.come(r)); w.begin(); step('The same five people. One thing is new: a memory, with room for 48 notes.', ['v1-plan', 'request.slots', 'range(self.model.slots)'], see({ dark: true, dry: true, next: true }));
  step('While the GPU reads a word, it works out a note for it. Until now it threw the notes away, now they stay.', [R, 'tokens = self.forward', 'self.forward(rows)'], acts([0, see({ dry: true, next: true })], [520, see({ next: true })]), { key: true });
  step(`The first word comes out as before: **${ana.words[4].trim()}**.`, [R, 'self.hand_out', 'tokens'], speak(), { sound: 'yes' });
  const look = [{ k: 'Ana', to: 'wAna:4', tone: 0 }], two = read({ look }); step('Only the new one. The other four are in the notes, and the GPU looks them up there.', [R, 'new = request.text', 'request.text[request.cached :]'], two, { key: true, ask: { text: 'Ana\'s text has five words now. **How many does the GPU read in this pass?**', options: [['All five', 5], ['Four', 4], ['One', 1]], truth: two.p.cells[0].n } });
  step(`One word in, one word out, and one note more. The first pass is called prefill, this is decode.`, [R, 'request.cached += len(new)', 'request.cached += len(new)'], speak({ look }));
  step('One note, opened. It is two lists of 768 numbers, called K and V, in each of the 12 layers.', ['v1-size', 'per_token', '2 * n_layers * kv_heads * d_head'], see(opened(WHERE.note, 4)));
  step('That is 73,728 bytes for one word. The longest text that GPT-2 can read needs 75.5 MB.', ['v1-size', 'return per_token', 'per_token * seq_len'], see(opened(WHERE.note, 4, [['73,728 bytes', 'for one word'], ['75.5 MB', 'for 1,024 words']])));
  step('Every pass reads one word, so no pass gets longer. Behind it stands the pile of v0.', [R, 'new = request.text', 'request.text[request.cached :]'], run(() => w.passes.length > 9, { ghost: true }, 480));
  step(`Ana is done after ${secs(ALL[1].people[0].over)}. v0 needed ${secs(ALL[0].people[0].over)} for the same words.`, [R, 'self.hand_out', 'tokens'], run(() => ana.ended, { ghost: true, last: { zoom: 5, ghost: 'all' } }), { key: true, sound: 'yes' });
  const b = pass(); step(`Now it is Ben's turn. Ben has looked at an empty screen for ${secs(ben.first)}.`, ['v1-plan', 'requests = super().plan()', 'super().plan()'], b);
  step(`And Eli, the last in line, sees a first word only after ${secs(ALL[1].people[4].first)}.`, ['v1-plan', 'requests = super().plan()', 'super().plan()'], run(() => false, { last: { zoom: SPAN, ends: ends(1) } }, 90));
  return { ...e, end: { say: '<b>Nothing is read twice.</b> But everybody waits for everybody who came before.', go: 'Next: v2, serve a group' } };
}

function v2() {
  const e = episode(2), { w, step, see, read, speak, pass, run, people, ana, ben } = e, G = 'v2-group', next = ALL[2].passes.findIndex((p) => p.seats.includes('Cem')) + 1;
  people.forEach((r) => w.come(r)); const before = see({ dark: true }); w.begin(); const s = snap(w), room = (r, tone) => ({ k: r.name, from: r.slots[0], n: r.slots.length, text: `kept for ${r.name}: ${r.slots.length}`, short: `${r.name}: ${r.slots.length}`, tone });
  step('Now there are four seats. One pass can read for all of them, and it takes hardly longer than for one.', ['v2-plan', 'self.form_group()', 'self.form_group()'], before);
  step(`How long will Ana's answer be? Nobody knows. So v2 keeps room for the longest one, ${LIMIT} words.`, [G, 'end = used', 'request.longest'], scene(without(s, 'Ben'), { dark: true, dry: true, under: [room(ana, 0)] }), { key: true });
  step('The same for Ben. Now the memory is given away, and Cem has to wait in front of two empty seats.', [G, 'if not self.seat_free()', 'end > self.model.slots'], see({ dark: true, dry: true, under: [room(ana, 0), room(ben, 1)], focus: new Set(['Cem']) }), { sound: 'no' });
  const under = [room(ana, 0), room(ben, 1)];
  step('One pass reads both texts, and two people get their first word.', ['v1-read', 'tokens = self.forward', 'self.forward(rows)'], acts([0, see({ dry: true, under })], [430, see({ under })], [860, speak({ under })]), { sound: 'yes' });
  step(`${Num(ALL[2].passes.filter((p) => p.reads.Ben).length - 1)} passes later Ben has the answer: **a lot of money**. Ben is done.`, ['v2-leave', 'if all(', 'all(r.ended for r in self.running)'], run(() => ben.ended, { under }, 480), { key: true });
  step(`Only when Ana is done. The GPU runs ${next - 1 - ALL[2].passes.findIndex((p) => !p.reads.Ben)} passes with an empty seat, and three people watch.`, ['v2-plan', 'if not self.running:', 'if not self.running:'], run(() => ana.ended, { holes: {}, under, last: { holes: {}, zoom: 2.9, under: [] } }, 210), { key: true, sound: 'off', ask: { text: 'Ben is gone, and Cem is waiting. **When does Cem get the seat?**', options: [['In the next pass', 4], ['When Ana is done', 21], ['When nobody waits', 99]], truth: next } });
  step('Then a new group comes in: Cem and Dia. Eli has to wait once more.', ['v2-plan', 'self.form_group()', 'self.form_group()'], pass({ holes: {} }));
  step(`The last word comes after ${secs(ALL[2].now)}. Better than v1, but look at the holes.`, ['v2-leave', 'self.running.clear()', 'self.running.clear()'], run(() => false, { holes: {}, last: { zoom: SPAN, holes: {}, ends: ends(2) } }, 90));
  return { ...e, end: { say: '<b>Faster, but full of holes.</b> v2 decides once, and then it waits for the longest answer.', go: 'Next: v3, look again' } };
}

function v3() {
  const e = episode(3), { w, step, see, read, speak, pass, run, people, ana, ben, eli } = e, A = 'v3-admit', G = 'v3-grow', back = ALL[3].passes.findIndex((p, i) => i && ALL[3].passes[i - 1].waiting.length < p.waiting.length);
  people.forEach((r) => w.come(r)); step('v3 cuts the memory into 12 blocks. Nobody gets room for words that are not there yet.', [A, 'need = math.ceil', 'len(request.text) / self.block'], see({ dark: true }));
  w.begin(); step('So four people can sit down at once. Each of them takes one block for now.', [A, 'self.take(request, need)', 'self.take(request, need)'], see({ dark: true, dry: true }), { key: true });
  step('One pass, and four people have their first word.', [A, 'return newcomers'], acts([0, see({ dry: true })], [430, see()], [860, speak()]), { sound: 'yes' });
  step('Ana\'s block is full, so Ana gets another one, wherever one is free.', [G, 'self.take(request, 1)', 'self.take(request, 1)'], pass(() => only(blocks(ana).at(-1))));
  const more = run(() => ben.said === ben.words.length - ben.prompt - 1, {}, 480), bens = blocks(ben); step('Ben is done, and the blocks are free again.', ['v3-leave', 'self.free +=', 'self.free += request.slots[:: self.block]'], chain(more, pass(() => (ben.ended ? only(...bens) : {}))), { key: true });
  const p4 = pass(only('Eli')); step(`Before the next pass Eli has the seat. While Eli\'s ${num(p4.p.cells[0].n)} words are read, the others wait for a moment.`, ['v3-plan', 'return self.admit()', 'self.admit() or self.grow()'], p4, { key: true, sound: 'hit' });
  step('The blocks lie mixed now, and that is fine. Every request has a list of its own blocks.', [G, 'self.take(request, 1)', 'self.take(request, 1)'], run(() => w.passes.length > back - 3, { last: () => ({ look: [{ k: 'Ana', to: `wAna:${w.passes.at(-1).cells.find((c) => c.k === 'Ana').from}`, tone: 0 }] }) }, 700));
  step('All 12 blocks are taken. Nobody planned for that.', [G, 'elif self.free:', 'elif self.free:'], run(() => w.passes.length === back, {}, 600));
  const his = eli.slots.map((slot, i) => `n${slot}:Eli:${i}`), gone = read({ crash: his, ...only('Eli') }); step(`Eli came last, so Eli\'s notes are thrown away, and Eli goes back to the front of the line.`, [G, 'self.preempt(', 'self.preempt(self.running[-1])'], gone, { key: true, sound: 'off', ask: { text: 'Ana needs a new block, and none is free. **Who makes room?**', options: [['Ana, who asked for it', 'Ana'], ['Cem, who is almost done', 'Cem'], ['Eli, who came last', 'Eli']], truth: w.e.back[0]?.name } });
  step(`Eli keeps every word written so far. Only the notes are gone, and they can be made again.`, ['v3-preempt', 'request.cached = 0', 'request.cached = 0'], speak());
  const done = people.find((r) => r.over === w.now).name, p = pass(only(`m${w.passes.at(-1).id + 1}:Eli`)); step(`${done} is done, so Eli comes back at once. The GPU reads all ${p.p.cells[0].n} words again, in one pass.`, [A, 'need = math.ceil', 'len(request.text) / self.block'], p, { key: true });
  step('And the answer goes on where it stopped.', [G, 'return list(self.running)'], run(() => eli.ended, {}, 600), { sound: 'yes' });
  step(`Everybody is done after ${secs(ALL[3].now)}. The same five people, the same GPU.`, ['v3-plan', 'return self.admit()', 'self.admit() or self.grow()'], run(() => false, { last: { zoom: SPAN, ends: ends(3) } }, 160), { sound: 'hit' });
  return { ...e, end: { say: '<b>A free seat is filled before the next word.</b> And when the memory is full, the newest one makes room. Now try to break it.', go: null } };
}

export const stories = [v0, v1, v2, v3].map((f) => () => { const { steps, end } = f(); return { steps, end }; });
