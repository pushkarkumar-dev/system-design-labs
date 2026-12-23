/* The three episodes of the page, one for each version: the same people, the same tiny world. Every step says one sentence,
   names the line of Go it belongs to, and plays what the resolver of names.js has just done. Who is asked, what is
   written down and how long it lasts come out of names.js, never typed. */
import { createResolver, createWorld, NEW } from './names.js';
import { bare, film } from './film.js';

export const WWW = 'www.example.com.', MAIL = 'mail.example.com.', TYPO = 'wwww.example.com.';
const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const lettersOf = (name) => name.split('.').filter(Boolean).flatMap((l) => [{ n: l.length }, ...[...l].map((c) => ({ c }))]).concat({ n: 0 });
const LEG = 380, DOOR = 300;

function episode(version) {
  const world = createWorld(), r = createResolver(version, world, { random: dice(7) }), steps = [];
  const s = { t: 0, root: 0, said: {}, down: {}, addr: {}, who: 'Ana', used: [], keys: [] };
  const lines = (at) => (version === 0 ? null : r.lines(s.t).map((l) => ({ ...l, left: l.ttl ? Math.max(0, (l.until - s.t) / l.ttl) : 0, secs: l.until - s.t, at: at[l.key] })));
  /* one step. shot: { hops, at, who, res, ... } */
  function step(say, at, { sound = 'step', key = false, ask = null, hops = [], past = [], shown = {}, ...more } = {}) {
    s.root += hops.filter((h) => h.kind === 'q' && h.to === '.').length;
    for (const h of hops) if (h.to === 'res' && (h.kind === 'a' || h.kind === 'no')) s.said[h.from] = h.text;
    steps.push({ say, at, sound, key, ask: ask && { ...ask, truth: ask.truth() }, view: { size: [10, 10], dns: { version, clock: s.t, root: s.root, said: { ...s.said }, down: { ...s.down }, addr: { ...s.addr }, who: s.who, hops: [...past.map((h) => ({ ...h, wait: -1e6, past: true })), ...hops], lines: lines(shown), ...more } } });
  }
  /* somebody asks the resolver, the resolver does what it does, and the answer goes back */
  function ask(who, name, { leg = LEG, from = 0, door = true, back = true } = {}) {
    s.who = who; s.said = {}; const a = r.ask(name, s.t), lead = door ? DOOR : 0, f = film(a.trace, { leg, from: from + lead });
    const hops = [...(door ? [{ from: 'you', to: 'res', kind: 'q', wait: from, ms: DOOR }] : []), ...f.hops, ...(back ? [{ from: 'res', to: 'you', kind: a.code === 'nx' ? 'no' : 'a', wait: f.ms, ms: DOOR, text: a.address ?? 'no such name' }] : [])];
    return { ...a, hops, at: f.at, ms: f.ms + DOOR };
  }
  return { world, r, s, steps, step, ask };
}

const WALK = 'v0-walk', ASK = 'ask', WIRE = 'wire', READ = 'read';
const questions = (n) => (n === 1 ? '1 question' : `${n} questions`);

function v0() {
  const { r, s, steps, step } = episode(0);
  step('Ana types **www.example.com**. Her computer can only call a number, and it does not have one.', null, { bubble: { ana: ['where is it?', 'gold'] }, focus: 'ana', sound: 'soft' });
  step('She asks a **resolver**, a program that finds out. It knows one thing by heart: where the root is.', [WALK, 'zone := r.root'], { hops: [{ from: 'you', to: 'res', kind: 'q', wait: 0, ms: 700 }], focus: '.', key: true, sound: 'ride' });
  const a = r.ask(WWW, 0), trips = []; for (const e of a.trace) { if (e.t === 'ask') trips.push([]); trips.at(-1).push(e); }
  const trip = (i) => film(trips[i], { leg: 650 }).hops;
  step('The root does not know this name. But it knows who does more: **ask com**.', [WALK, 'found, next, err := r.askZone(zone, q, t)'], { hops: trip(0), focus: '.' });
  step('com does not know the address either: **ask example.com**.', [WALK, 'zone = next'], { past: trip(0), hops: trip(1), focus: 'com.' });
  const last = trip(2), back = { from: 'res', to: 'you', kind: 'a', wait: 1300, ms: 600, text: a.address };
  step(`example.com is in charge of the name: **${a.address}**. Ana can open her page.`, [WALK, 'return found, err'], { past: [...trip(0), ...trip(1)], hops: [...last, back], focus: 'example.com.', key: true, sound: 'yes', res: [questions(a.sent), 'plain'], resAt: 1300 });
  const q = lettersOf(WWW);
  step('On the wire a name is **beads: a number, then that many letters**. A 0 ends it.', [WIRE, 'b = append(b, byte(len(label)))', 'byte(len(label))'], { beads: { items: q, title: 'the question' }, sound: 'soft' });
  step('A reply names the next server, ns1.example.com. After ns1 a bead says: **go on reading at the 7**.', [READ, 'case n >= 192:'], { beads: { items: [...q, { gap: 1 }, ...lettersOf('ns1').slice(0, -1), { ptr: q.findIndex((b) => b.n === 7) }], title: 'the question, and a name in the reply', hl: q.length + 5 }, key: true, sound: 'hit' });
  s.t += 1; s.who = 'Ben'; const b = r.ask(WWW, s.t), bh = film(b.trace, { leg: 260, from: 300 });
  step(`**${b.sent === 3 ? 'All three' : b.sent}, again.** Ben gets the same walk: root, com, example.com.`, [WALK, 'zone := r.root'], { hops: [{ from: 'you', to: 'res', kind: 'q', wait: 0, ms: 300 }, ...bh.hops, { from: 'res', to: 'you', kind: 'a', wait: bh.ms, ms: 300, text: b.address }], focus: '.', key: true, sound: 'no', res: [questions(b.sent), 'bad'], resAt: bh.ms,
    ask: { text: 'Ben asks for www.example.com a second after Ana. **How many servers does the resolver ask?**', options: [['None', 0], ['One', 1], ['All three', 3]], truth: () => b.sent } });
  const many = []; let from = 0; for (let i = 0; i < 5; i++) { s.t += 1; many.push(...film(r.ask([WWW, MAIL, 'www.shop.test.'][i % 3], s.t).trace.slice(0, 2), { leg: 300, from }).hops); from += 170; }
  step('The resolver wrote nothing down. Five more people ask, and each time it **starts at the root**.', [WALK, 'for {'], { hops: many, focus: '.', sound: 'off', res: ['forgot it all', 'bad'], key: true });
  return { steps, end: { bad: true, say: '<b>Three questions every time,</b> and each walk starts at the root.', go: 'Next: v1, write it down' } };
}

function v1() {
  const { r, s, steps, step, ask } = episode(1); let mail = null;
  const a = ask('Ana', WWW);
  step('New: the resolver has **a notebook**. Ana asks for www.example.com, and the walk is as before.', ['v1-once', 'found, err := r.walk(q, t)'], { hops: a.hops, shown: a.at, key: true, sound: 'ride', res: [questions(a.sent), 'plain'], resAt: a.ms - DOOR });
  step(`The answer is written down. Its ring shows **how long it counts**: ${r.lines(s.t)[0].ttl} seconds, says the owner.`, ['v1-once', 'r.write(q, found)'], { focus: `a|${WWW}`, sound: 'soft' });
  s.t += 20; const b = ask('Ben', WWW);
  step('Ben asks for the same name. The resolver reads its line: **no question leaves the house**.', ['v1-once', 'return known, nil'], { hops: b.hops, shown: b.at, focus: `a|${WWW}`, key: true, sound: 'hit', res: [questions(b.sent), 'good'], resAt: 300 });
  s.t += 10; mail = ask('Ben', MAIL);
  step('**Three again.** The notebook knows the address of www. It does not know the way to example.com.', ['v1-once', 'found, err := r.walk(q, t)'], { hops: mail.hops, shown: mail.at, key: true, focus: '.', sound: 'no', res: [questions(mail.sent), 'bad'], resAt: mail.ms - DOOR,
    ask: { text: 'Ana asked for www.example.com. **How many servers must be asked for mail.example.com?**', options: [['One', 1], ['Two', 2], ['Three', 3]], truth: () => mail.sent } });
  s.t += 10; const c = ask('Cem', TYPO);
  step('Cem types **wwww**, one w too many. Three questions, and the answer is: no such name.', ['v1-once', 'if err == nil && len(found.records) > 0 {', 'len(found.records) > 0'], { hops: c.hops, shown: c.at, bubble: { ana: ['oops', 'bad'] }, bubbleAt: c.ms, sound: 'soft', res: [questions(c.sent), 'plain'], resAt: c.ms - DOOR });
  s.t += 5; const d = ask('Cem', TYPO, { leg: 260 });
  step('A "no" is not written down. Cem tries again, and **three more questions** leave.', ['v1-once', 'if err == nil && len(found.records) > 0 {', 'len(found.records) > 0'], { hops: d.hops, shown: d.at, key: true, sound: 'no', focus: '.', res: [questions(d.sent), 'bad'], resAt: d.ms - DOOR });
  s.t += 300; s.said = {};
  step('Five minutes pass. The rings run down, and **the lines go out**.', ['look', 'if ok && ahead(note.until) {', 'ahead(note.until)'], { key: true, sound: 'off', clockRuns: true });
  const e = ask('Ana', WWW);
  step('Ana asks for www again. Nothing is left, so the long walk starts over at the root.', ['v1-once', 'found, err := r.walk(q, t)'], { hops: e.hops, shown: e.at, focus: '.', res: [questions(e.sent), 'bad'], resAt: e.ms - DOOR });
  return { steps, end: { bad: true, say: '<b>It keeps answers and forgets the way.</b> Each new name starts at the root.', go: 'Next: v2, keep the way' } };
}

function v2() {
  const { world, r, s, steps, step, ask } = episode(2);
  const a = ask('Ana', WWW, { leg: 520 });
  step('New: it writes down **the signposts** too. Ana asks, and each reply leaves a line behind.', ['v2-rest', 'r.remember(next)'], { hops: a.hops, shown: a.at, key: true, sound: 'ride', res: [questions(a.sent), 'plain'], resAt: a.ms - DOOR });
  step('Who knows com, and who knows example.com: those two lines count for **a whole day**.', ['v2-rest', 'r.remember(next)'], { focus: 'w|example.com.', sound: 'soft', said: {} });
  s.t += 10; const b = ask('Ben', MAIL, { leg: 600 });
  step(`**${b.sent === 1 ? 'One' : b.sent}.** The resolver starts at example.com, the closest place it knows.`, ['v2-near', 'zone, ok := r.zones[name]'], { hops: b.hops, shown: b.at, key: true, focus: 'example.com.', sound: 'hit', res: [questions(b.sent), 'good'], resAt: b.ms - DOOR,
    ask: { text: 'Ben wants mail.example.com, a name nobody has asked for. **How many servers are asked now?**', options: [['One', 1], ['Two', 2], ['Three', 3]], truth: () => b.sent } });
  s.t += 10; const c = ask('Cem', TYPO, { leg: 500 });
  step('Cem types **wwww**. One question, and example.com says: no such name.', ['v2-rest', 'r.write(q, found)'], { hops: c.hops, shown: c.at, sound: 'soft', res: [questions(c.sent), 'plain'], resAt: c.ms - DOOR });
  s.t += 5; const d = ask('Cem', TYPO);
  step('This time **the "no" is written down**, for 60 seconds. Cem tries again, and nothing leaves.', ['v2-rest', 'if known, ok := r.look(q); ok {'], { hops: d.hops, shown: d.at, key: true, focus: `a|${TYPO}`, sound: 'hit', res: [questions(d.sent), 'good'], resAt: 300 });
  s.t += 5; world.move(WWW, NEW); s.addr[WWW] = NEW; s.said = {};
  step('Now the owner moves the site: **www gets a new address**. Nobody tells the resolver.', null, { key: true, sound: 'off', focus: 'n:' + WWW, moved: WWW });
  s.t += 30; const e = ask('Ana', WWW, { leg: 500 });
  const line = r.lines(s.t).find((l) => l.key === `a|${WWW}`), wait = line.until - s.t;
  step(`Ana asks, and gets **the old address**. The line has ${Math.ceil(wait)} seconds left.`, ['v2-rest', 'if known, ok := r.look(q); ok {'], { hops: e.hops, shown: e.at, key: true, focus: `a|${WWW}`, sound: 'no', res: ['old news', 'bad'], resAt: 300,
    ask: { text: 'The site has moved. Ana asks for it right after. **When does she get the new address?**', options: [['Right away', 0], ['In 60 seconds', 60], ['When the ring is empty', wait]], truth: () => wait } });
  s.t += wait + 20; s.said = {};
  step('The rings run down, and the lines go out. Only then does the resolver ask again.', ['look', 'if ok && ahead(note.until) {', 'ahead(note.until)'], { sound: 'off', clockRuns: true, key: true });
  const f = ask('Ana', WWW, { leg: 600 });
  step(`${questions(f.sent).replace('1', 'One')} to example.com, and Ana has **${f.address}**. The way was still good.`, ['v2-near', 'return zone'], { hops: f.hops, shown: f.at, focus: 'example.com.', sound: 'yes', res: [questions(f.sent), 'good'], resAt: f.ms - DOOR });
  s.t += 1; s.down['.'] = true; world.down.add('.'); s.said = {}; const g = ask('Ben', MAIL, { leg: 600 });
  step(`Then the root goes dark. Ben asks for mail, and **still gets an answer**: the way is written down.`, ['v2-near', 'zone, ok := r.zones[name]'], { hops: g.hops, shown: g.at, key: true, focus: 'example.com.', sound: 'hit', downAt: 0, res: [questions(g.sent), 'good'], resAt: g.ms - DOOR });
  return { steps, end: { say: '<b>The long way once, the short way after.</b> The price: old news until a ring runs out.', go: null } };
}

export const stories = [v0, v1, v2];
