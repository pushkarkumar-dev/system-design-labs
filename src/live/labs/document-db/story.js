/* The four episodes of the document database. Every number in a picture comes from docs.js, which follows the Rust code.
   wallOf(), card(), tabs() and seen() turn the store into things to draw. The live view uses them too. */
import { club, createStore, encodeValue, fieldsOf, kindOf, member, recordBytes, shape } from './docs.js';

export const n = (v) => v.toLocaleString('en-US');
/* the wall: one tile for each number, its colour says which fields the document has. 255: nothing there */
export function wallOf(store) {
  const ids = store.ids(), top = ids.length ? ids[ids.length - 1] : 0, out = new Uint8Array(top).fill(255);
  for (const id of ids) out[id - 1] = shape(store.get(id));
  return out;
}
const say = (v) => (typeof v === 'boolean' ? (v ? 'yes' : 'no') : Array.isArray(v) ? v.join(', ') : typeof v === 'number' ? String(v) : `"${v}"`);
/* one opened document. bytes: also how many each part takes */
export function card(doc, { bytes = false, title = doc.name } = {}) {
  return {
    title: `${title}, tile ${n(doc._id)}`, short: title, tone: shape(doc), bytes, size: recordBytes(doc) - 8,
    rows: fieldsOf(doc).filter((f) => bytes || f !== '_id').map((f) => ({ name: f, value: say(doc[f]), kind: kindOf(doc[f]), parts: [4 + f.length, 1, encodeValue(doc[f]).length - 1] })),
  };
}
/* the tabs of one list: value and how many numbers are under it */
export function tabs(store, field, { pick, flash, only, near, bad } = {}) {
  let all = store.values(field);
  if (only) { const at = Math.max(0, all.findIndex(([v]) => v >= (flash ?? pick ?? near))), from = Math.max(0, Math.min(all.length - only, at - 1)); all = all.slice(from, from + only); }
  return { field, tabs: all.map(([v, count]) => ({ v: v === true ? 'yes' : v === false ? 'no' : String(v), n: count, pick: v === pick, flash: v === flash, bad: v === bad })), more: only && store.values(field).length > only };
}
export const words = (filter) => fieldsOf(filter).map((f) => `${f} = ${filter[f] === true ? 'yes' : filter[f] === false ? 'no' : filter[f]}`).join(' and ');

const CLEO = member(1000), EVA = { _id: 1001, name: 'Eva', city: 'Rome', active: true, age: 29 };
function start(version, count = 1000, indexes = [], share = 3) { const store = createStore(version); store.fill(club(count, share)); for (const f of indexes) store.createIndex(f); return store; }
const who = (text) => ({ who: 'Nia', text });
/* what a find has read and found. The light runs over the tiles in this order */
export const seen = (r, run) => ({ run, read: r.read, found: r.found });

/* ---------- v0: a list of documents in memory ---------- */
function v0() {
  const store = start(0, 999), before = wallOf(store), ana = store.get(1), ben = store.get(2);
  store.save(CLEO);
  const after = wallOf(store), others = store.ids().filter((id) => id !== 1000 && 'pet' in store.get(id)).length;
  const asked = store.fetch(1);
  const lost = createStore(0); lost.fill(club(1000)); lost.restart();
  const nothing = lost.fetch(1);
  const base = { shapes: after };
  return {
    steps: [
      { say: 'Nia runs a club with 999 members, and she wants to keep them all. **One tile here is one member.**', at: ['v0-save', '.insert(id, document)'], view: { shapes: before, q: who('my club'), run: 'in', arrive: true } },
      { key: true, say: 'Tile 1 is Ana. A **document** is a list of fields. Each field has a name and a value.', at: ['v0-save', 'id_of(&document)'], sound: 'step', view: { shapes: before, hot: [1], cards: [card(ana)] } },
      { say: 'Ben has a phone number, and Ana has none. **The colour of a tile says which fields it has.**', at: ['v0-save', '.insert(id, document)'], sound: 'step', view: { shapes: before, hot: [2], cards: [card(ana), card(ben)], legend: true } },
      { key: true, say: 'Cleo joins, and she has a pet. Nobody had that field before. **Her document is stored as it is.**', at: ['v0-save', '.insert(id, document)'], sound: 'yes', ask: { text: 'Cleo’s document has a field that nobody has: **pet**. What does the database do with it?', options: [['Stores it as it is', 'same'], ['Gives everybody a pet field', 'all'], ['Says no', 'no']], truth: store.get(1000)?.pet ? (others ? 'all' : 'same') : 'no' }, view: { ...base, fresh: [1000], hot: [1000], cards: [card(CLEO)], legend: true } },
      { say: 'Nia asks for member 1. The memory goes straight to that document. **One read, one found.**', at: ['v0-get', 'Ok(self.collections'], sound: 'step', view: { ...base, q: who('number 1'), ...seen(asked, 'one'), legend: true } },
      { key: true, say: 'But this wall is **glass**: it is only in the memory of the running program. **The program starts again.**', at: ['v0-save', 'Ok(())'], sound: 'off', view: { shapes: new Uint8Array(1000).fill(255), q: who('number 1'), gone: true, jolt: 1 } },
      { say: 'Nia asks for Ana again. There is nothing to read, and **all 1,000 members are gone.**', at: ['v0-get', 'Ok(self.collections'], sound: 'no', view: { shapes: new Uint8Array(1000).fill(255), q: who('number 1'), ...seen(nothing, 'none'), bad: true } },
    ],
    end: { say: 'v0 takes any document, with any fields. And one restart takes all 1,000 of them.', go: 'Next: write them to a file', bad: true },
  };
}

/* ---------- v1: the same documents, as bytes in a file ---------- */
function v1() {
  const store = start(1), shapes = wallOf(store), ana = store.get(1), ben = store.get(2);
  const one = store.fetch(388), lima = store.find({ city: 'Lima' }), oslo = store.find({ city: 'Oslo' });
  store.restart();
  const back = store.size, base = { shapes, stone: true };
  return {
    steps: [
      { key: true, say: 'Nia wants her club to be there tomorrow. Now every save also goes to a **file**. The wall is stone.', at: ['v1-append', 'write_all(&record)'], sound: 'hit', view: { ...base, q: who('my club'), run: 'in', arrive: true } },
      { say: 'In the file, Ana is a row of bytes. Before each value stands its **kind**: text, number, yes or no.', at: ['v1-bytes', 'write(value, bytes)'], sound: 'step', view: { ...base, hot: [1], cards: [card(ana, { bytes: true })] } },
      { say: 'Each name and each text says first how long it is. So **Ben can have other fields** than Ana in one file.', at: ['v1-bytes', 'write_text(name'], sound: 'step', view: { ...base, hot: [2], cards: [card(ana, { bytes: true }), card(ben, { bytes: true })] } },
      { key: true, say: `The program starts again and reads the file from the front. **All ${n(back)} are back.**`, at: ['v1-open', 'record_at('], sound: 'yes', view: { ...base, run: 'back', arrive: true, jolt: 1 } },
      { say: 'Nia asks for member 388. The store knows where that record begins: **one read, one found.**', at: ['v1-append', 'places.insert('], sound: 'step', view: { ...base, q: who('number 388'), ...seen(one, 'one') } },
      { key: true, say: `Three members live in Lima. To find them it has to read **all ${n(lima.read.length)}**, because only reading shows the city.`, at: ['v1-find', 'found.read += 1'], sound: 'no', ask: { text: 'Three members live in **Lima**. How many documents does the find have to read?', options: [['Only 3', 3], ['About 500', 500], ['All 1,000', 1000]], truth: lima.read.length }, view: { ...base, q: who(words({ city: 'Lima' })), ...seen(lima, 'lima') } },
      { say: 'Then Nia asks for Oslo. The light starts at tile 1 again and **reads every document again.**', at: ['v1-find', 'read_all(collection)'], sound: 'no', view: { ...base, q: who(words({ city: 'Oslo' })), ...seen(oslo, 'oslo') } },
    ],
    end: { say: 'v1 keeps everything. But for a question about a field it reads every single document.', go: 'Next: a second list', bad: true },
  };
}

/* ---------- v2: a second list, with a tab for each value ---------- */
function v2() {
  const store = start(2), shapes = wallOf(store);
  store.createIndex('city');
  const fresh = tabs(store, 'city'), lima = store.find({ city: 'Lima' }), cityTabs = tabs(store, 'city', { pick: 'Lima' });
  store.save({ ...store.get(1), city: 'Rome' });
  const moved = tabs(store, 'city', { flash: 'Rome' });
  store.createIndex('active');
  const both = { active: true, city: 'Lima' }, slow = store.find(both);
  const activeTabs = tabs(store, 'active', { pick: true }), limaNow = tabs(store, 'city'), base = { shapes, stone: true };
  return {
    steps: [
      { key: true, say: 'Nia asks for Lima again. This time there is a second list, with a tab for each city: an **index**.', at: ['v2-build', 'index.add('], sound: 'ride', view: { ...base, q: who(words({ city: 'Lima' })), registers: [fresh], build: true } },
      { say: 'Each tab holds the numbers of its members. Under **Lima** there are three: 1, 388 and 731.', at: ['v2-build', 'value) = document.get'], sound: 'step', view: { ...base, q: who(words({ city: 'Lima' })), registers: [cityTabs], threads: { field: 'city', v: 'Lima', ids: lima.read }, hot: lima.read } },
      { key: true, say: `The find opens one tab and reads only those. **Read ${lima.read.length}, found ${lima.found.length}.**`, at: ['v2-list', 'found.read += 1'], sound: 'yes', view: { ...base, q: who(words({ city: 'Lima' })), registers: [cityTabs], threads: { field: 'city', v: 'Lima', ids: lima.read }, ...seen(lima, 'city') } },
      { say: 'A save has to keep the list right, too. Ana moves to Rome: her number **leaves Lima** and goes under Rome.', at: ['v2-save', 'index.remove('], sound: 'step', view: { ...base, registers: [moved], threads: { field: 'city', v: 'Rome', ids: [1] }, hot: [1], marks: [{ id: 1, text: 'Ana' }] } },
      { say: 'Nia adds a second index, on **active**: is somebody still a member? It has two tabs, yes and no.', at: ['v2-build', 'index.add('], sound: 'ride', view: { ...base, registers: [activeTabs, limaNow] } },
      { key: true, say: `Now: **active = yes and city = Lima**. v2 takes the first list by the alphabet, active. **It reads ${n(slow.read.length)}.**`, at: ['v2-first', 'return self.find_with'], sound: 'no', ask: { text: 'Half of the members are active. With the index on **active**, how many documents does this find read?', options: [['Only the few that fit', slow.found.length], ['About 500', 500], ['All 1,000', 1000]], truth: slow.read.length }, view: { ...base, q: who(words(both)), registers: [activeTabs, limaNow], threads: { field: 'active', v: 'yes', ids: slow.read }, ...seen(slow, 'slow') } },
      { say: `**${n(slow.read.length)} documents read, ${slow.found.length} found.** A tab that holds half of everything hardly helps.`, at: ['v2-list', 'rest.all('], sound: 'no', view: { ...base, q: who(words(both)), registers: [{ ...activeTabs, tabs: activeTabs.tabs.map((t) => ({ ...t, bad: t.pick, pick: false })) }, limaNow], ...seen(slow, 'slow'), marks: slow.found.map((id) => ({ id, text: store.get(id).name })) } },
    ],
    end: { say: 'v2 reads less. But with two lists it can take the long one and read half of the wall.', go: 'Next: weigh the two lists', bad: true },
  };
}

/* ---------- v3: the shorter list wins ---------- */
function v3() {
  const two = start(2, 1000, ['active', 'city']), store = start(3, 1000, ['active', 'city']), shapes = wallOf(store), both = { active: true, city: 'Lima' };
  const slow = two.find(both), fast = store.find(both), active = tabs(store, 'active', { pick: true }), city = tabs(store, 'city', { pick: 'Lima' });
  const scales = { a: { label: 'active = yes', n: store.list('active', true).length }, b: { label: 'city = Lima', n: store.list('city', 'Lima').length } };
  const base = { shapes, stone: true }, q = who(words(both));
  store.createIndex('age'); store.createIndex('name');
  const four = (flash) => [tabs(store, 'active', { flash: flash?.active }), tabs(store, 'city', { flash: flash?.city, only: 4 }), tabs(store, 'age', { flash: flash?.age, near: 29, only: 4 }), tabs(store, 'name', { flash: flash?.name, near: 'Eva', only: 4 })];
  const before = four(), written = store.save(EVA), saved = wallOf(store), after = four(EVA);
  const crowd = start(3, 1000, ['city'], 1000), all = crowd.find({ city: 'Lima' });
  return {
    steps: [
      { key: true, say: 'The same question from Nia. But before v3 reads anything, it asks each list **how long it is**.', at: ['v3-best', 'index.ids(value).len()'], sound: 'ride', view: { ...base, q, registers: [active, city] } },
      { say: `On one side **active = yes** with ${n(scales.a.n)} numbers, on the other **city = Lima** with ${n(scales.b.n)}.`, at: ['v3-best', 'len < shortest'], sound: 'step', view: { ...base, q, scales } },
      { key: true, say: `The short list wins. v3 reads ${fast.read.length} documents and finds ${fast.found.length}. **v2 read ${n(slow.read.length)} for this.**`, at: ['v3-find', 'self.0.find_with'], sound: 'yes', view: { ...base, q, scales: { ...scales, win: 'b' }, threads: { field: 'scales', v: 'b', ids: fast.read }, ...seen(fast, 'fast') } },
      { say: 'Nia likes this, and adds indexes on **age** and on **name**. Now there are four lists.', at: ['v3-find', 'best_field('], sound: 'ride', view: { ...base, registers: before } },
      { key: true, say: `Eva joins. Her number goes into **all ${written.length} lists**. Every save pays for every index.`, at: ['v3-best', 'for (field, value)'], sound: 'hit', ask: { text: 'Eva joins, and her document has all four fields. **How many of the four lists change?**', options: [['Only the one in use', 1], ['All four', 4], ['None until a find', 0]], truth: written.length }, view: { shapes: saved, stone: true, fresh: [1001], hot: [1001], registers: after, marks: [{ id: 1001, text: 'Eva' }], jolt: 1 } },
      { key: true, say: `If everybody lived in Lima, that tab would hold all ${n(all.read.length)}. **Such an index saves no reading at all.**`, at: ['v3-best', 'shortest = len'], sound: 'no', view: { shapes: wallOf(crowd), stone: true, q: who(words({ city: 'Lima' })), registers: [{ ...tabs(crowd, 'city', { pick: 'Lima' }), note: 'if all lived in Lima' }], threads: { field: 'city', v: 'Lima', ids: all.read }, ...seen(all, 'crowd') } },
    ],
    end: { say: 'v3 takes the shortest list. It can not make a long one short, and every list costs each save.', go: null },
  };
}

export const stories = [v0, v1, v2, v3];
