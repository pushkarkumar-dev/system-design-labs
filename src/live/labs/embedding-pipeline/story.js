/* The three episodes of the page. Which text is found, what is refused and how many are missing come from the rules in
   pipeline.js on the scores of the two real models (run.json). Mira runs the search, Ben asks it. */
import { BASE, DOCS, START, createMemory, createStore, cost, nearest } from './pipeline.js';
import { answer, asked, card } from './scene.js';

const all = (n = BASE) => [...Array(n).keys()];
const share = (n) => START / cost(n), runOf = (id, cards, label, ms = 1100) => ({ id, cards, share: share(cards.length), ms, ...(label ? { label } : {}) });
const runs = (value) => ({ value, text: 'runs of the model', short: 'runs' });
const BUSY = [...[0, 5, 11, 12].map((q) => asked(q)), ...all(20).map((i) => card(i))]; // 24 texts that arrive at once

function episode(start) {
  const steps = [], now = { stations: [], maps: [], count: null, says: null, flag: null, ...start };
  const step = (say, at, extra = {}) => {
    const { ask, sound = 'step', key = false } = extra;
    steps.push({ say, at, ask, sound, key, view: JSON.parse(JSON.stringify(now)) });
  };
  return { steps, now, step };
}

const station = (by, more = {}) => ({ k: 's' + by, by, name: 'the model', short: 'model', queue: [], tray: null, run: null, mem: null, ...more });
const pts = (list, by = 0, lit = []) => list.map((i) => [i, typeof by === 'function' ? by(i) : by, lit.includes(i) ? 1 : 0]);
const map = (more = {}) => ({ k: 'm0', by: null, title: 'The map', pts: [], pins: [], lines: [], ...more });

function v0() {
  const { steps, now, step } = episode({ stations: [station(0)], maps: [map()] }), s = now.stations[0], m = now.maps[0];
  const found = nearest(0, 0, all().map((i) => [i, 0])), dog = answer(0, found, () => 0);
  s.queue = all().map(card); now.says = { text: 'Ben: where is my dog?', short: 'my dog?' }; now.count = { value: BASE, text: 'notes without numbers', short: 'notes' };
  step('Ben asks Mira\'s search **where is my dog?** Her notes are words. To compare them, they need numbers.', null, { sound: 'soft' });
  now.says = null; s.queue = all().slice(1).map(card); s.run = runOf('a', [card(0)], '1 note'); now.count = runs(1);
  step('A **model** reads one note and writes 384 numbers for it. Those numbers are its **embedding**.', ['v0-embed', 'return self.model.encode([text])[0]', 'self.model.encode([text])'], { key: true });
  s.run = null; m.pts = pts([0], 0, [0]);
  step('The numbers are a place on a flat map. Notes about the same thing will stand close together.', ['v0-embed', 'return self.model.encode([text])[0]', 'encode([text])']);
  s.queue = all().slice(2).map(card); s.run = runOf('b', [card(1)], '1 note'); m.pts = pts([0]); now.count = runs(2);
  step('v0 takes **one note for each run**. Every run pays a start before it reads the first word.', ['v0-embed', 'with self.busy:', 'self.busy']);
  s.queue = all().slice(11).map(card); s.run = runOf('c', [card(10)], '1 note', 900); m.pts = pts(all(10)); now.count = runs(11);
  step('On this lab\'s Mac the start is about 7 ms, and reading one short note about 1 ms more.', ['v0-embed', 'return np.stack([self.embed_one(text)', 'self.embed_one(text)']);
  s.queue = []; s.run = null; m.pts = pts(all()); now.count = runs(BASE);
  step(`**${BASE} notes, ${BASE} runs.** Now every note has its place.`, ['v0-embed', 'return np.stack([self.embed_one(text)', 'for text in texts'], { key: true, sound: 'ride' });
  s.run = runOf('q', [asked(0)], 'Ben\'s words', 700); m.pins = [dog.pin]; m.lines = dog.lines; m.pts = pts(all(), 0, found.map((h) => h.i)); now.count = runs(BASE + 1);
  step('Ben\'s words get numbers too. **The closest note is the puppy,** though it never says dog.', ['v0-embed', 'return self.model.encode([text])[0]', 'encode([text])'],
    { key: true, sound: 'yes', ask: { text: 'Ben asks: where is my dog? **Which note is the closest to it?**', options: [['The dog chases a red ball', 15], ['A puppy plays on the grass', 0]], truth: found[0].i } });
  s.run = null; m.lines = answer(0, found, () => 0, { labels: 2 }).lines;
  step('The model compares meaning, not letters. The note with the word **dog** comes second.', null);
  m.pins = []; m.lines = []; m.pts = pts(all()); s.queue = BUSY; now.count = { value: BUSY.length, text: 'texts waiting', short: 'waiting', bad: true };
  step('Monday morning. The whole office writes at once, and **24 texts wait** for one model.', ['v0-embed', 'with self.busy:', 'self.busy'], { key: true, sound: 'no' });
  const last = Math.round(BUSY.length * cost(1));
  s.queue = BUSY.slice(1); s.run = runOf('d', [BUSY[0]], '1 text'); now.count = { value: last, text: 'ms for the last one', short: 'ms, last', bad: true };
  step(`One run for each. The last text in line waits **${last} ms**, and most of that is starting.`, ['v0-embed', 'return self.model.encode([text])[0]', 'self.model.encode([text])']);
  return { steps, end: { bad: true, say: '<b>Right answers, and a start for every single text.</b> A busy hour becomes a long line.', go: 'Next: v1, fill a tray' } };
}

function v1() {
  const { steps, now, step } = episode({ stations: [station(0, { tray: { size: 8, cards: [], clock: 0 }, mem: { cards: [], lit: null, title: 'memory' } })], maps: [map({ pts: pts(all()) })] });
  const s = now.stations[0], m = now.maps[0], memory = createMemory(), entries = all().map((i) => [i, 0]);
  s.queue = BUSY; now.count = runs(0);
  step('The same 24 texts wait. This time a **tray** stands in front of the model.', ['v1-tray', 'tray = [self.jobs.get()]', 'self.jobs.get()'], { sound: 'soft' });
  s.queue = BUSY.slice(8); s.tray = { size: 8, cards: BUSY.slice(0, 8), clock: .3 };
  step('Texts drop onto the tray. This one holds **8**, the lab\'s own tray holds 32.', ['v1-tray', 'tray.append(self.jobs.get(timeout=left))', 'tray.append'], { key: true });
  s.tray = { size: 8, cards: [], clock: 0 }; s.run = runOf('a', BUSY.slice(0, 8), 'one start, 8 texts', 1500); now.count = runs(1);
  step(`Not 266 ms. A tray of 32 takes **${Math.round(cost(32))} ms**: one start, and then only the reading.`, ['v1-run', 'vectors = self.model.encode(texts)', 'encode(texts)'],
    { key: true, sound: 'hit', ask: { text: 'One text takes 8.3 ms. **How long does one tray of 32 texts take?**', options: [['About 266 ms', 266], ['About 46 ms', 46], ['About 8 ms', 8]], truth: Math.round(cost(32)) } });
  s.queue = []; s.run = runOf('c', BUSY.slice(16), 'the third tray'); now.count = runs(3);
  step('**Three trays** clear the line. v0 needed 24 runs for it.', ['v1-run', 'for (text, promise), vector in zip(tray, vectors):', 'zip(tray, vectors)'], { sound: 'yes' });
  for (const c of BUSY.filter((x) => x.q)) memory.put(0, c.text); memory.put(0, asked(0).text);
  s.run = null; s.mem.cards = [asked(0), asked(5)]; s.tray = { size: 8, cards: [asked(6)], clock: .6 }; now.count = runs(3);
  step('At night only Ben writes. His text lies on the tray alone, and a **clock** runs.', ['v1-tray', 'left = max(0, leave_at - self.clock())', 'leave_at - self.clock()'], { key: true });
  const plane = nearest(0, 6, entries), late = answer(6, plane, () => 0);
  s.tray = { size: 8, cards: [], clock: 1 }; s.run = runOf('d', [asked(6)], '1 text, after 5 ms', 900); s.mem.cards = [asked(0), asked(5), asked(6)]; m.pins = [late.pin]; m.lines = late.lines; now.count = runs(4);
  step('After **5 ms** the tray leaves with one text. Nobody waits longer for company.', ['v1-tray', 'break', 'break'], { sound: 'ride' });
  s.tray = { size: 8, cards: [], clock: 0 }; s.run = null; m.pins = []; m.lines = []; s.queue = [asked(0)];
  step('Ben asks **where is my dog?** again. The pipeline has seen these words before.', ['v1-memory', 'vector = self.memory.get(self.model.name, text)', 'self.memory.get']);
  const dog = answer(0, nearest(0, 0, entries), () => 0);
  s.queue = []; s.mem.lit = 'q0'; m.pins = [dog.pin]; m.lines = dog.lines;
  step('The **memory** hands the numbers out at once. The model does not run at all.', ['v1-memory', 'promise.set_result(vector)', 'set_result(vector)'], { key: true, sound: 'yes' });
  s.mem.title = 'memory: filed by model and words'; s.mem.short = 'model + words'; m.pins = []; m.lines = [];
  step('It files numbers under the **name of the model** and a short fingerprint of the words.', ['v1-key', 'return model, sha256(text.encode()).digest()', 'return model']);
  s.mem.lit = null; s.mem.short = null; now.says = { text: 'a new model: 384 numbers too', short: 'also 384 numbers' }; now.stations = [station(1, { name: 'new model', short: 'new', tray: { size: 8, cards: [], clock: 0 }, mem: { cards: s.mem.cards, lit: null, title: 'memory' } })];
  step('Then Mira swaps in a newer model. It writes 384 numbers too. **The map stays as it is.**', ['v1-run', 'self.memory.put(self.model.name, text, vector)', 'self.model.name'], { key: true, sound: 'off' });
  return { steps, end: { bad: true, say: '<b>Far fewer runs, and repeats cost nothing.</b> But the map does not say which model wrote its numbers.', go: 'Next: v2, name the model' } };
}

function v2() {
  const { steps, now, step } = episode({ stations: [station(1, { name: 'new model', short: 'new', tray: { size: 8, cards: [], clock: 0 } })], maps: [map({ pts: pts(all()) })] });
  const s = now.stations[0], m = now.maps[0];
  const store = createStore(); for (const i of all()) store.add(i);
  s.queue = [asked(0)];
  step('The new model is in, and the map is still the old one. Ben asks about his dog once more.', null, { sound: 'soft' });
  const naive = nearest(1, 0, all().map((i) => [i, 0])), wrong = answer(0, naive, () => 0, { labels: 3 });
  s.queue = []; s.run = runOf('a', [asked(0)], 'Ben\'s words', 700); m.pins = [wrong.pin]; m.lines = wrong.lines; m.pts = pts(all(), 0, naive.map((h) => h.i));
  step(`**No error.** Ben asks for his dog and gets the ${naive.map((h) => DOCS[h.i].short).join(', the ')}.`, ['v2-search', 'return sorted(scores', 'sorted(scores'],
    { key: true, sound: 'no', ask: { text: 'New model, same count of numbers, old map. **Which error does the search raise?**', options: [['Wrong length', 'length'], ['Unknown model', 'model'], ['None at all', 'none']], truth: naive.length ? 'none' : 'length' } });
  let refused = false; try { store.live.search(1, 0); } catch { refused = true; }
  s.run = null; m.pins = []; m.lines = []; Object.assign(m, { by: 0, title: 'Old map', short: 'Old map', pts: pts(all()) }); now.flag = refused ? { map: 'm0', text: 'refused: numbers of another model', short: 'refused' } : null;
  step('v2 writes the **name of the model** on each map. Numbers of another model are turned away.', ['v2-search', 'raise WrongModel(', 'raise WrongModel'], { sound: 'hit' });

  store.upgrade(1);
  const old = () => map({ by: 0, title: 'Old map', note: 'answers', answers: true, pts: pts(store.texts) });
  const fresh = (more = {}) => { const have = [...store.next.kept.keys()]; return map({ k: 'm1', by: 1, title: 'New map', note: `${have.length} of ${store.texts.length}`, ghost: !have.length, pts: pts(have, (i) => store.next.kept.get(i)), ...more }); };
  const two = (job = {}) => [station(0, { name: 'old model', short: 'old', tray: { size: 8, cards: [], clock: 0 } }), station(1, { name: 'new model', short: 'new', tray: { size: 8, cards: [], clock: 0 }, ...job })];
  const fill = (id) => { const docs = store.missing().slice(0, 8); store.fill(8); const after = store.missing().slice(0, 8); return { run: runOf(id, docs.map(card), '8 stored notes', 1300), tray: { size: 8, cards: after.map(card), clock: after.length ? .4 : 0 } }; };
  const count = () => ({ value: store.next ? store.next.kept.size : store.live.kept.size, text: `of ${store.texts.length} on the new map`, short: 'on new map' });
  now.flag = null; now.stations = two(); now.maps = [old(), fresh()]; now.count = count();
  step('The old model goes on answering. The new one gets a **map of its own**, still empty.', ['v2-fill', 'docs = self.missing()[:at_most]', 'self.missing()'], { key: true });
  now.stations = two(fill('f1')); now.maps = [old(), fresh()]; now.count = count();
  step('A job sends the stored notes through the new model, **a tray at a time.**', ['v2-fill', '_, vectors = self.embed(texts, self.next.model)', 'self.next.model'], { sound: 'ride' });
  now.stations = two(fill('f2')); const dog = answer(0, store.ask(0), () => 0); now.maps = [{ ...old(), pins: [dog.pin], lines: dog.lines }, fresh()]; now.count = count(); const answering = store.live.model;
  step('**The old one, alone.** Half a map would miss half of the notes.', ['v2-search', 'for doc, kept in list(self.vectors.items()):', 'self.vectors'],
    { key: true, sound: 'yes', ask: { text: 'The new map is half full, and Ben asks. **Which map answers him?**', options: [['The old one', 0], ['The new one', 1], ['Both together', 2]], truth: answering } });
  store.add(30); now.stations = two(); now.maps = [{ ...old(), pts: pts(store.texts, 0, [30]) }, { ...fresh(), pts: pts([...store.next.kept.keys()], 1, [30]) }]; now.count = count();
  step('A new note arrives, about a goldfish. It goes into **both** maps, each with its own numbers.', ['v2-add', '_, (vector,) = self.embed([text], index.model)', 'index.model'], { key: true, sound: 'hit' });
  now.stations = two(fill('f3')); now.maps = [old(), fresh()]; now.count = count();
  let left = 0; try { store.switch(); } catch { left = store.missing().length; }
  now.flag = { map: 'm1', text: `switch refused: ${left} missing`, short: 'not yet' };
  step(`Mira tries the switch early. **It says no:** ${left} notes are not on the new map.`, ['v2-switch', 'raise NotReady(', 'raise NotReady'], { sound: 'no' });
  const rest = fill('f4'); now.flag = null; now.stations = two(rest); store.switch();
  const gone = () => map({ by: 0, title: 'Old map', note: 'done', pts: pts(store.texts) }), live = (more = {}) => map({ k: 'm1', by: 1, title: 'New map', note: 'answers', answers: true, pts: pts(store.texts, 1), ...more });
  now.maps = [gone(), live()]; now.count = count();
  step(`${store.texts.length} of ${store.texts.length}. Now the switch turns **in one step**, and the new map answers.`, ['v2-switch', 'self.live, self.next = self.next, None', 'self.next, None'], { key: true, sound: 'yes' });
  const after = answer(0, store.ask(0), () => 1); now.stations = two({ run: runOf('q', [asked(0)], 'Ben\'s words', 700) }); now.maps = [gone(), live({ pins: [after.pin], lines: after.lines })];
  step('Ben asks again, now through the new model. The new map finds the puppy too.', ['v2-add', 'for index in (self.live, self.next):', 'self.live']);
  now.stations = two(); now.maps = [gone(), live()]; now.count = { value: store.texts.length * 2, text: 'lists of numbers kept', short: 'lists kept' };
  step('The price: for a while every note was **stored twice**, and computed a second time.', ['v2-add', 'index.put(doc, vector)', 'index.put']);
  return { steps, end: { say: '<b>Two maps, never mixed, and every question got an answer.</b> Now try to break it.', go: null } };
}

export const stories = [v0, v1, v2];
