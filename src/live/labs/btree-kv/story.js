/* The four episodes of the page, one for each version. Every step says one sentence, names the line of Rust it belongs to
   and gives the picture after it. The pages are real (pages.js): which guests are gone after a power cut is what the tree
   finds in its bytes, not what the script would like. */
import { createTree } from './pages.js';
import { book, shot } from './book.js';

/* twelve guests, in the order in which they came. The order decides which page has which number */
export const FIRST = [['57', 'Pia'], ['48', 'Ned'], ['60', 'Eli'], ['42', 'Mia'], ['52', 'Ola'], ['11', 'Gus'], ['31', 'Kim'], ['14', 'Hal'], ['23', 'Jon'], ['18', 'Ida'], ['36', 'Leo'], ['45', 'Ana']];
export const BEN = ['64', 'Ben'], CEM = ['68', 'Cem'];
const DIA = ['20', 'Dia'], NUMBERS = ['None', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'];

/* one episode: `t` is the tree, step() writes down a sentence, a line of code and the picture */
function episode(version, guests) {
  const t = createTree({ version }), steps = [], now = { guests: new Map(guests), seal: {} }; for (const [r, n] of guests) t.commit(t.insert(r, n));
  const step = (say, at, { stage = null, ask, sound = 'step', key = false, as = t, ...o } = {}) => { steps.push({ say, at, view: book(shot(as, stage), { desk: now.desk, ...o }), ask, sound, key }); };
  const missing = () => [...now.guests].filter(([r]) => !t.has(r)).sort();
  return { t, steps, step, now, missing, desk: (name, say, tone) => { now.desk = { name, say, tone }; } };
}
const stageOf = (work, name, n = 0) => work.stages.filter((s) => s.name === name)[n];

function v0() {
  const e = episode(0, FIRST), { t, step, desk } = e;
  desk('Ana', 'room 45?'); step('Ana lost her key card. She says: room 45. Is she in the book of the hotel?', ['find', 'let mut page = self.read(ROOT)?;']);
  step('The first page only shows the way. 45 lies between 42 and 52, so she can only be down there.', ['find', 'page.child_for(key)', 'page.child_for(key)'], { way: [0, 4], at: 0, only: true, signs: ['42', '52'], light: 1, key: true });
  desk('Ana', 'room 45', 'gold'); step('One page further down, there she is. Two pages read, and all the others stayed closed.', ['find', 'page = self.read(child)?;', 'self.read(child)?'], { way: [0, 4], at: 4, only: true, line: '45', run: 1, sound: 'yes' });
  desk('Ben', 'room 64, please'); let w = t.insert(...BEN); step('Ben is new, and gets room 64. The same way down, and there is a free line.', ['insert', 'page.put(key, value);', 'page.put(key, value)'], { stage: stageOf(w, 'put'), way: [0, 2], at: 2, line: '64', light: 2 }); t.commit(w);
  desk('Cem', 'room 68, please'); w = t.insert(...CEM); step('Cem gets room 68. Now there are five guests, and the page has only four lines.', ['insert', 'while page.size() > self.page_size()', 'page.size() > self.page_size()'], { stage: stageOf(w, 'full'), way: [0, 2], line: '68', light: 3, sound: 'no' });
  step('So the page cracks in two.', ['split', 'self.keys.split_off(half)', 'split_off(half)'], { stage: stageOf(w, 'crack'), sound: 'hit', jolt: 1, burst: ['g60'], key: true });
  step('A copy of 60 goes up. It is the signpost that leads to the new page.', ['insert', 'parent.add_child(middle, right.id);', 'add_child(middle, right.id)'], { stage: stageOf(w, 'up'), signs: ['60'], sound: 'yes' }); t.commit(w);
  desk('Kitchen', 'rooms 42 to 64?'); const r = t.range('42', '64'); step('Breakfast for rooms 42 to 64: one way down, and then from page to page. Each page knows the next one.', ['range', 'leaf = self.read(leaf.next)?;', 'leaf.next'], { way: [0, 4], lines: r.records.map((q) => q[0]), scan: r.pages.slice(1).map((id, i) => [r.pages[i], id]), light: 4 });
  desk('Dia', 'room 20, please'); w = t.insert(...DIA); step('Dia gets room 20. Her page is too full again, and the page above has no free place either.', ['insert', 'while page.size() > self.page_size()', 'page.size() > self.page_size()'], { stage: stageOf(w, 'full'), way: [0, 1], line: '20', light: 5, sound: 'no' });
  const n = w.changed.length; step('Five. It begins at the bottom: this page cracks, and 18 goes up. But up there is no room for it.', ['insert', 'page = parent;'], { stage: stageOf(w, 'full', 1), born: { 6: 1 }, signs: ['18'], sound: 'hit', jolt: 1, burst: ['g18'], key: true, ask: { text: 'Dia needs one line. **How many pages are different afterwards?**', options: [['Two', 2], ['Three', 3], ['Five', 5]], truth: n } });
  step('So the crack runs on. The first page breaks as well, and 42 is left over.', ['insert', 'page.split(new)', 'page.split(new)'], { stage: stageOf(w, 'crack', 1), sound: 'hit', jolt: 1, burst: ['s42'] });
  step('42 gets a new first page, on top. A tree grows at the top, so every way down is equally long.', ['insert', 'self.change(page);', null, 10], { stage: stageOf(w, 'up', 0), focus: w.changed.map((p) => p.id), drop: [0], sound: 'yes', key: true }); t.commit(w);
  const guests = t.check().records.length; t.kill(); desk('Ana', 'room 45?');
  e.steps.push({ say: 'Then the program stops, and nothing is left. All of it was in its memory.', at: null, view: book({ ...shot(createTree({ version: 0 })), levels: [] }, { desk: { name: 'Ana', say: 'room 45?' }, crash: true, power: 0, dark: 'Stopped' }), sound: 'off', key: true }); t.open();
  desk('Ana', 'not in the book', 'bad'); step(`It starts again with one empty page. ${guests} guests have a card, and the book knows none of them.`, ['v0-new', 'pages: Vec::new()', 'Vec::new()'], { drop: [0], sound: 'soft' });
  return { steps: e.steps, end: { bad: true, say: `<b>${guests} guests are gone.</b> The book has to be in a place that stays.`, go: 'Next: v1, a file' } };
}

function v1() {
  const e = episode(1, FIRST), { t, step, desk, now } = e;
  desk('Ben', 'room 64, please'); step('The same hotel and the same guests. But now every page has its own place in a file.', ['v1-write', 'let place = place(page.id, self.page_size);', 'place(page.id, self.page_size)']);
  step('The way down reads two places of the file, 0 and 2. They do not have to lie next to each other.', ['find', 'page = self.read(child)?;', 'self.read(child)?'], { way: [0, 2], at: 2, read: [0, 2], light: 1 });
  let w = t.insert(...BEN); t.begin(w); step('Ben gets a line. So far only the memory knows it, so his line is glass.', ['insert', 'page.put(key, value);', 'page.put(key, value)'], { stage: stageOf(w, 'put'), way: [0, 2], line: '64' });
  const old = shot(t).disk; t.hand(); step('The whole page goes to its place in the file, over the old one.', ['v1-write', 'self.file.write_at(place, &bytes)?;', 'write_at(place, &bytes)'], { stage: stageOf(w, 'put'), riding: [{ id: 2, n: 4, k: 'a' }], sound: 'ride' });
  t.land(); t.done(); now.guests.set(...BEN); now.seal[2] = 'a'; desk('Ben', 'OK'); step('sync waits until it is on the disk. Now the line is stone, and Ben gets his card.', ['v1-commit', 'self.sync()?;', 'self.sync()?'], { seal: { ...now.seal }, sound: 'yes', key: true });
  desk('Cem', 'room 68, please'); w = t.insert(...CEM); t.begin(w); step('Cem comes, and the page cracks. Three pages are new now, and all three are only in memory.', ['insert', 'self.change(right);', 'self.change(right)'], { stage: stageOf(w, 'up'), born: { 5: 2 }, seal: { ...now.seal }, jolt: 1, burst: ['g60'], sound: 'hit', key: true });
  const was = shot(t).disk; t.hand(); t.land(); step('They go to the file one after the other. Page 2 is first, and now 60 and 64 are only in memory.', ['v1-write', 'for page in &self.changed {', '&self.changed'], { stage: null, seal: { ...now.seal }, writes: [{ id: 2, k: 'b', was: 'a', old: was[2] }], late: true, sound: 'ride' }); now.seal[2] = 'b';
  now.guests.set(...CEM); t.cut(); t.open(); const gone = e.missing(); step('Three. Cem, and two who had their cards already: Eli in room 60 and Ben in room 64.', null, { seal: { ...now.seal }, gone, crash: true, power: 0, sound: 'off', key: true, ask: { text: 'The power fails at this moment. **How many guests are missing afterwards?**', options: [['Nobody', 0], ['Only Cem', 1], ['Three', 3]], truth: gone.length } });
  desk('Ben', 'room 64?'); step('The power is back. The first page is the old one, and it has never heard of page 5.', ['find', 'let mut page = self.read(ROOT)?;', 'self.read(ROOT)?'], { seal: { ...now.seal }, way: [0], at: 0, read: [0], gone, light: 2, sound: 'soft' });
  desk('Ben', 'not in the book', 'bad'); step('Ben stands in front of his room, with his card. The hotel looks him up and finds nobody.', ['find', 'page = self.read(child)?;', 'self.read(child)?'], { seal: { ...now.seal }, way: [0, 2], at: 2, read: [0, 2], gone, sound: 'no', key: true });
  return { steps: e.steps, gone, end: { bad: true, say: '<b>Two guests with a card are gone,</b> and nobody touched their rooms. Three pages have to count as one.', go: 'Next: v2, a log' } };
}

const packet = (t, ids, name, more) => ({ name, list: ids.map((id) => { const p = t.look(id); return { id, n: p.keys.length, sign: p.children.length > 0 }; }), ...more });
function v2() {
  const e = episode(2, [...FIRST, BEN]), { t, step, desk, now } = e;
  desk('Cem', 'room 68, please'); step('Cem again, and the same room. But there is a second file now: the log.', ['insert', 'self.find(key)?', 'self.find(key)?'], { way: [0, 2], at: 2, light: 1 });
  let w = t.insert(...CEM); t.begin(w); const ids = w.changed.map((p) => p.id); step('The page cracks as before, and three pages are new. Nothing is written yet.', ['insert', 'self.change(right);', 'self.change(right)'], { stage: stageOf(w, 'up'), born: { 5: 2 }, jolt: 1, burst: ['g60'], sound: 'hit' });
  t.pack(); step('First all three go into the log, as one packet with one seal around them.', ['v2-commit', 'let change = self.pack();', 'self.pack()'], { stage: stageOf(w, 'up'), log: packet(t, ids, 'a'), sound: 'ride', key: true });
  t.logLands(); step('sync. The packet is stone, and so Cem is safe, although no page of the file has changed yet.', ['v2-commit', 'self.log.sync()?;', 'self.log.sync()?'], { log: packet(t, ids, 'a', { solid: true }), sound: 'yes', key: true });
  const was = shot(t).disk; t.hand(); t.land(); step('Only now the pages go to their places, one after the other. Page 2 is first, as in v1.', ['v2-commit', 'self.file.write_pages()?;', 'self.file.write_pages()?'], { log: packet(t, ids, 'a', { solid: true }), writes: [{ id: 2, k: 'b', was: '', old: was[2] }], sound: 'ride' }); now.seal[2] = 'b';
  const l = packet(t, ids, 'a', { solid: true }); now.guests.set(...CEM); t.cut(); const dark = t.twin(); step('The power fails at the same moment as in v1. The file has half of a crack in it, but the log is whole.', null, { as: { ...dark, safe: () => new Set(FIRST.map((q) => q[0])) }, log: l, seal: { ...now.seal }, power: 0, sound: 'off', key: true });
  step('It starts again, and looks into the log first. The seal is whole.', ['v2-recover', 'whole(&bytes, page_size)', 'whole(&bytes, page_size)'], { as: { ...dark, safe: () => new Set(FIRST.map((q) => q[0])) }, log: { ...l, focus: true }, seal: { ...now.seal }, sound: 'soft' });
  const half = shot(t).disk, got = t.open(), from = Object.fromEntries(['60', '64', '68'].map((r) => [r, 'la' + ids.indexOf(5)])); step('All three, once more. Nobody has to know which of them had arrived.', ['v2-recover', 'file.write_at(place(id, page_size), page)?;', 'file.write_at('], { log: l, writes: got.again.map((id, i) => ({ id, k: 'c', was: id === 2 ? 'b' : '', old: half[id], from: 'la' + i })), source: from, enter: 'none', sound: 'hit', key: true, ask: { text: 'Page 2 had arrived before the power failed. **How many pages does the restart write?**', options: [['None', 0], ['The two others', 2], ['All three', 3]], truth: got.again.length } }); for (const id of ids) now.seal[id] = 'c';
  desk('Cem', 'OK'); step('Then the log is emptied. Everybody is there, and Cem as well.', ['v2-recover', 'log.set_size(0)', 'log.set_size(0)'], { seal: { ...now.seal }, sound: 'yes' });
  desk('Fay', 'room 33, please'); w = t.insert('33', 'Fay'); t.begin(w); t.pack(); step('Fay gets room 33. Her page goes into the log, as a packet of one.', ['v2-commit', 'self.log.write_at(0, &change)?;', 'self.log.write_at(0, &change)?'], { stage: stageOf(w, 'put'), line: '33', log: packet(t, [3], 'b'), seal: { ...now.seal }, sound: 'ride' });
  const broken = packet(t, [3], 'b', { torn: 1, solid: true }); t.cut({ log: 30 }); const torn = t.open().torn; step('The power fails on the way. Half a packet has arrived, and its seal is broken.', ['v2-recover', 'whole(&bytes, page_size)', 'whole(&bytes, page_size)'], { log: { ...broken, torn: torn ? .5 : 0 }, seal: { ...now.seal }, crash: true, power: 0, sound: 'off', key: true });
  step('So the packet is thrown away. The file was never touched, and Fay asks once more.', ['v2-recover', 'return Ok(());', 'return Ok(())'], { seal: { ...now.seal }, sound: 'yes' });
  return { steps: e.steps, gone: e.missing(), end: { say: '<b>Nobody is lost, whenever the power fails.</b> But the file only grows, even when guests leave.', go: 'Next: v3, free places' } };
}

function v3() {
  const e = episode(3, [...FIRST, BEN, CEM]), { t, step, desk, now } = e, out = (r) => { const w = t.remove(r); t.commit(w); now.guests.delete(r); return w; }, come = (r, n) => { const w = t.insert(r, n); t.commit(w); now.guests.set(r, n); return w; };
  desk('Kim', 'room 31, bye'); step('Sunday, and guests leave. Kim hands in the card of room 31.', ['v3-delete', 'while page.size() < self.page_size() / 2'], { way: [0, 3], at: 3, line: '31', light: 1 });
  let w = t.remove('31'); step('Now her page has one guest and three free lines. In v2 it stays like that.', ['v3-delete', 'while page.size() < self.page_size() / 2', 'page.size() < self.page_size() / 2'], { stage: stageOf(w, 'gone'), at: 3, sound: 'soft' });
  desk(null); step('The page on the left is full. The one on the right has three guests, and that makes four.', ['v3-delete', 'self.with_neighbour(&page, &parent)?', 'self.with_neighbour(&page, &parent)?'], { stage: stageOf(w, 'gone'), focus: [3, 4] });
  t.commit(w); now.guests.delete('31'); step('So they move together. The signpost 42 is not needed any more, and page 4 is free.', ['v3-delete', 'free.push(parent.remove_child(i));', 'free.push('], { focus: [3], sound: 'yes', key: true });
  come('66', 'Tom'); desk('Fay', 'room 62, please'); w = come('62', 'Fay'); step('New guests come, and the last page cracks. The new half takes place 4, and the file stays short.', ['v3-new', 'Some(id) => id,', 'Some(id) => id'], { born: { 4: 5 }, focus: [4], jolt: 1, burst: ['g64'], sound: 'hit', key: true });
  for (const r of ['11', '18', '14', '36', '42', '48', '57', '60', '62', '64']) out(r); desk(null); step('In winter nearly everybody leaves, and page after page moves in with its neighbour.', ['v3-delete', 'changed.push(both);', 'changed.push(both)'], { sound: 'soft', key: true });
  const free = t.free.length, used = [...t.check().used]; t.cut(); step('The power fails. Which places are free stood in memory only, and nowhere in the file.', null, { as: Object.assign(t.twin(), { free: [] }), power: 0, sound: 'off' });
  const got = t.open(); step(`All ${NUMBERS[free].toLowerCase()}. It walks through the whole tree once, and a page that no way leads to is free.`, ['v3-open', '!used.contains(id)', '!used.contains(id)'], { way: used, read: used, sound: 'yes', key: true, ask: { text: `${NUMBERS[free]} places were free. **How many of them does it know after the restart?**`, options: [['None', 0], ['Only the last one', 1], [`All ${NUMBERS[free].toLowerCase()}`, free]], truth: got.free } });
  for (const r of ['52', '66', '68']) out(r); step('The last page moves in as well. Then the first page has only one way left, and it goes too.', ['v3-delete', 'if page.children.len() == 1', 'page.children.len() == 1'], { sound: 'soft' });
  const long = t.count; for (const [r, n] of [['60', 'Eli'], ['36', 'Leo'], ['31', 'Kim'], ['48', 'Ned'], ['57', 'Pia'], ['64', 'Ben'], ['18', 'Ida'], ['52', 'Ola'], ['42', 'Mia'], ['14', 'Hal'], ['68', 'Cem'], ['11', 'Gus']]) come(r, n);
  if (t.count !== long || t.free.length) throw new Error(`spring: ${t.count} pages, ${t.free.length} free, before ${long}`); step('Spring, and they all come back. The tree grows into the free places, and the file stays as long as it was.', ['v3-new', 'match self.free.pop() {', 'self.free.pop()'], { sound: 'yes', key: true });
  return { steps: e.steps, end: { say: '<b>That is a whole B+ tree.</b> You have seen it crack, grow and shrink. Now try to break it.', go: null } };
}

export const stories = [v0, v1, v2, v3];
