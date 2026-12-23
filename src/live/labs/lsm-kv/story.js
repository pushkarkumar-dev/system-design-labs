/* The four episodes of the page, one for each version. Every step says one sentence, names the line of Rust it belongs to
   and gives the picture after it. The store is real (store.js): who hears what, how many files are opened and what a merge
   leaves is what it did, not what the script would like. v0, v1 and v2 begin with the same 24 records. */
import { createStore } from './store.js';
import { CUSTOMERS, NAMES, TWELVE, lines, say, sheet, strip } from './sheet.js';

const DAY = 'fay 30 ana 40 hal 18 ben 7 ana 25 gus 5 dia 9 kim 14 cem 12 lou 8 hal 21 ida 3 jon 16 gus 11 ana 33 cem 2 kim 19 fay 35 lou 10 dia 13 hal 26 jon 20 ida 9 gus 15'.split(' ').reduce((l, x, i, all) => (i % 2 ? l : [...l, [x, all[i + 1]]]), []);
const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const ids = (l) => l.map((r) => `r${r.id}`);

/* one episode: `now` is what is on the picture besides the store, step() writes down a sentence, a line of code and the picture */
function episode(version, store = createStore({ version })) {
  const steps = [], now = { names: TWELVE, people: [], roomy: false };
  const step = (text, at, { sound = 'step', key = false, ask, ...more } = {}) => { const s = lines(store), o = { ...now, people: now.people.map((p) => ({ ...p })), id: `${version}.${steps.length}`, ...more }; steps.push({ say: text, at, ask, sound, key, view: (room) => draw(s, o, room) }); };
  return { store, steps, now, step };
}

/* the people above their columns, the look down, the count and whatever else a step wants on top of the sheet */
function draw(s, { names, people, roomy, id, look, count, crash, big, more = {}, counted, bars }, room) {
  const wide = names.length > 30, v = sheet(s, { names, room, roomy, foot: big ? 1.36 : bars ? 1.9 : 0 }), p = v.plan, mid = (key) => v.X(key) + v.cw / 2, small = room.narrow, row = (k) => v.at[k];
  v.floor = p.mem[0] + p.mem[1] + (p.log[0] - p.mem[0] - p.mem[1]) * .45; v.guide = { x0: p.x0, w: wide ? (p.x1 - p.x0) / 26 : v.cw, n: wide ? 26 : names.length, top: p.files, end: p.end - (big ? 1.36 : 0) }; if (wide) v.letters = { x0: p.x0, w: (p.x1 - p.x0) / 26, y: p.names };
  v.boxes = people.map((q) => ({ k: `p${q.key}`, at: [mid(q.key), p.feet], kind: 'person', size: small ? 1.05 : .82, act: 0 })); for (const q of people) if (q.says) v.labels.push({ k: `s${q.key}`, at: [mid(q.key) + (small ? .58 : .38), p.feet - .45], text: q.says, plate: q.bad ? 'bad' : 'plain', align: 'left', size: small ? 1 : 1.12 });
  if (look) {
    const { got } = look, path = got.path, spot = (q) => (q.at === 'memtable' ? p.mem : row(q.at)), [y, h] = spot(path.at(-1)), told = s.version > 1;
    v.look = { id, x: v.X(look.key), w: v.cw, from: p.names + .1, to: y + h, ms: 240 + path.length * 160, passed: path.map((q) => { const [a, b] = spot(q); return [a + b / 2, q.at === 'memtable' ? null : told ? (q.maybe ? 'maybe' : 'no') : q.hit ? 'found' : 'nothing', q.open, q.maybe && told ? 'plain' : 'dark']; }) };
    v.said = Object.fromEntries(path.map((q) => [`f${q.at}`, q.maybe ? 'maybe' : 'no'])); for (const b of v.bricks) if (got.r && b.k === `r${got.r.id}`) b.focus = true;
  }
  if (count) v.count = count; if (crash) v.crash = crash; for (const b of v.bricks) if (more[b.k]) Object.assign(b, more[b.k]);
  if (big) { const f = s.files.find((x) => x.k === big.file).filter; v.big = { filter: f, places: big.key ? f.places(big.key) : null, from: big.key ? [mid(big.key), p.feet] : null, at: [p.x0, p.end - 1.16], size: [p.x1 - p.x0, 1.12] }; }
  /* v3 counts the files from the top: 1, 2, 3, 4 */
  for (const [i, k] of (counted || []).entries()) v.labels.push({ k: `c${i}`, at: [p.x1 + .62, row(k)[0] + row(k)[1] / 2 + .08], text: String(i + 1), plate: 'gold', size: 1.1 }); if (counted) for (const t of v.trays) t.card = null;
  if (bars) v.charts = [{ k: 'bars', at: [p.x0 - (small ? 1.9 : 1.1), p.end - 1.15], size: [p.x1 - p.x0 + (small ? 2.9 : 1.6), 1.1], kind: 'bars', bars: bars.map((b, i) => ({ k: b.name, ...b, tone: i ? 0 : 1 })), max: bars[0].value * 1.05, name: 'Records written so far, for the same 128 new ones', short: 'Records written for 128 new ones' }];
  return v;
}

/* ---------- v0: the log alone ---------- */
function v0() {
  const store = createStore({ version: 0 }), steps = [], roll = dice(9); for (const [k, v] of DAY) store.write(k, v); const day = [...store.log], ana = store.get('ana'), G = 'v0-get', all = ana.read;
  const step = (text, at, { sound = 'step', key = false, ask, log = day, who = 'ana', ...x }) => steps.push({ say: text, at, ask, sound, key, view: (room) => {
    const long = log.length > 24, small = room.narrow, v = strip(log, { room, per: long ? 12 : small ? 6 : 8, top: small ? 2.35 : 2.4, end: 7.05, most: 1.5 }), left = small ? 2.4 : 2.1; v.boxes = [{ k: 'who', at: [1.35, 1.72], kind: 'person', size: small ? 1.25 : 1.1, act: 0 }];
    v.labels = [{ k: 'who', at: [left, .98], text: say(who), size: 1.2, align: 'left' }, { k: 'say', at: [left, small ? 1.72 : 1.5], text: x.says, plate: 'plain', align: 'left', size: small ? 1 : 1.15 }]; v.scan = { id: who, to: x.to, ms: x.ms, hits: log.flatMap((r, i) => (r.key === who ? [i] : [])) }; v.count = { text: 'records read', value: x.to, y: .95 }; return v;
  } });
  step('Ana asks how many points she has. The answer is somewhere in this log.', [G, 'self.log.read()', 'self.log.read()'], { says: 'How many points do I have?', to: 0 });
  step('The light starts at the first record. The second one is about Ana: 40 points.', [G, 'if k == key', 'k == key'], { says: 'Is it 40?', to: 2, ms: 700 });
  step('All 24. A newer record may follow, and nobody knows that before the end.', [G, 'newest = Some(value)', 'newest = Some(value)'], { says: 'Is it 40?', to: all, ms: 2600, key: true, ask: { text: 'The second record says 40 points. **How many records does the store have to read?**', options: [['Two', 2], ['Fifteen', 15], ['All 24', 24]], truth: all } });
  step(`The last one counts. Ana has ${ana.value} points, and it took ${all} records to be sure.`, [G, 'Ok(newest', 'newest'], { says: `I have ${ana.value}.`, to: all, sound: 'yes' });
  for (let i = 0; i < 48; i++) store.write(TWELVE.filter((n) => n !== 'eli')[Math.floor(roll() * 11)], String(Math.floor(roll() * 80) + 4)); const month = [...store.log], ben = store.get('ben');
  step(`A month later the log has ${month.length} records. Now Ben asks.`, [G, 'self.log.read()', 'self.log.read()'], { who: 'ben', says: 'And I?', to: 0, log: month });
  step(`The light reads all ${ben.read} of them, for one number.`, [G, 'for (k, value) in &records', '&records'], { who: 'ben', says: 'And I?', to: ben.read, ms: 3000, log: month, sound: 'no', key: true });
  return { steps, end: { bad: true, say: '<b>Right, but slow.</b> Three times the records, three times the work for every question.', go: 'Next: v1, sort them' } };
}

/* ---------- v1: a memtable, and sorted files ---------- */
function v1() {
  const { store, now, step, steps } = episode(1), W = 'v1-write', G = 'v1-get', F = 'v1-flush', day = [...DAY], next = () => { const [k, v] = day.shift(); return store.append(k, v); }, file = () => { while (!store.full()) store.insert(next()); store.save(); store.clear(); };
  const from = (l, log = true) => Object.fromEntries(l.flatMap((r) => [...(log ? [[`l${r.id}`, { from: `p${r.key}` }]] : []), [`r${r.id}`, { from: `l${r.id}` }]])), opened = (got) => ({ text: 'files opened', value: got.opened }); now.roomy = true;
  now.people = [{ key: 'fay', says: '30 for me' }]; let r = next(); step('Fay gets 30 points. As before, the record goes to the end of the log first.', [W, 'self.log.append(', 'self.log.append('], { more: from([r]) });
  store.insert(r); step('And now into a table in memory too. Everybody has a column there, in the order of the alphabet.', [W, 'self.memtable.insert(', 'self.memtable.insert('], { key: true, more: from([r]) });
  const two = [next(), next()]; two.forEach(store.insert); now.people = [{ key: 'ana', says: '40' }, { key: 'hal', says: '18' }]; step('Ana gets 40, Hal gets 18. The log keeps the order in which they came. The table sorts them.', [W, 'self.memtable.insert(', 'self.memtable.insert('], { more: from(two) });
  let got = store.get('hal'); now.people = [{ key: 'hal', says: got.value }]; step('Hal asks. He looks down his column, and there it is. No search, and no disk.', [G, 'self.memtable.get(key)', 'self.memtable.get(key)'], { look: { key: 'hal', got }, sound: 'yes' });
  r = next(); store.insert(r); now.people = [{ key: 'ben', says: '7' }]; step('Ben gets 7. That makes four keys, and the table in memory is full.', [W, 'self.memtable.len()', 'self.memtable.len()'], { more: from([r]) });
  store.save(); now.people = []; step('It falls to the disk as one file, sorted from Ana to Hal.', [F, 'Table::create(', 'Table::create('], { key: true, sound: 'hit' });
  store.clear(); step('The four are safe in the file, so the log can start again from empty.', [F, 'self.log.clear()', 'self.log.clear()'], { sound: 'soft' });
  file(); step('Ana gets 25, Gus 5, Dia 9 and Kim 14. The next file lands on top of the first one.', [F, 'self.tables.insert(0, table)', 'self.tables.insert(0, table)']);
  got = store.get('ana'); now.people = [{ key: 'ana', says: got.value }]; step('Ana looks down from above. The first brick she meets counts: 25. The 40 below is old.', [G, 'table.find(key)?', 'table.find(key)?'], { look: { key: 'ana', got }, key: true, sound: 'yes' });
  got = store.get('hal'); now.people = [{ key: 'hal', says: got.value }]; step('Hal looks down. File 2 has nothing for him, so the store opens file 1 as well.', [G, 'for table in &self.tables', '&self.tables'], { look: { key: 'hal', got }, count: opened(got) });
  now.people = []; now.roomy = false; while (day.length) file(); step('A week later there are six files, one on top of the other.', [W, 'self.flush()?', 'self.flush()'], { sound: 'hit' });
  got = store.get('eli'); now.people = [{ key: 'eli', says: 'nobody', bad: true }]; step('All six. No file knows what the others have, so the store has to look into each of them.', [G, 'Ok(None)', 'None'], { look: { key: 'eli', got }, count: opened(got), sound: 'no', key: true, ask: { text: 'Eli asks. He was never here, and his column is empty. **How many of the six files does the store open?**', options: [['None', 0], ['One', 1], ['All six', 6]], truth: got.opened } });
  return { steps, end: { bad: true, say: '<b>Right, but not quick.</b> Nobody knows which file has a key, and every day brings new files.', go: 'Next: v2, a card at every file' } };
}

/* the busy shop: 69 customers get points at random, always in the same order. go(n) stops right after file n has landed, before any merge */
function shop(version) {
  const store = createStore({ version }), roll = dice(3); let last = 0; const merge = () => { const out = []; while (store.due()) out.push(store.merge()); return out; };
  return { store, merge, go(n, without = null) { while (last < n) { merge(); while (!store.full()) { const key = CUSTOMERS[Math.floor(roll() * CUSTOMERS.length)], value = String(Math.floor(roll() * 90) + 5); if (key !== without) store.insert(store.append(key, value)); } store.save(); store.clear(); last++; } } };
}

/* ---------- v2: a filter for every file, and one big merge ---------- */
function v2() {
  const { store, now, step, steps } = episode(2), G = 'v2-get', M = 'v2-merge', L = 'v2-flush', file = (text) => { const l = text.split(' '); for (let i = 0; i < l.length; i += 2) store.insert(store.append(l[i], l[i + 1])); store.save(); store.clear(); }, opened = (got) => ({ text: 'files opened', value: got.opened }), four = (i) => DAY.slice(i, i + 4).flat().join(' ');
  file(four(0)); file(four(4)); file(four(8)); const top = store.files[0].k, card = store.files[0].filter, off = card.places('eli').filter((p) => !card.bits[p]).length, words = ['None', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'];
  now.people = [{ key: 'eli', says: 'Am I here?' }]; step('Eli asks again. Three files lie there, and now each one has a small card: its filter.', [G, 'table.filter.may_contain(key)', 'may_contain(key)']);
  step(`The card of file 3 has ${card.size} places. Each of the four keys in the file has punched its seven.`, ['filter-add', 'self.bits[place / 8] |=', '|= 1 << (place % 8)'], { big: { file: top }, key: true });
  let got = store.get('eli'); step(`Eli has seven places too. ${words[off]} of them were never punched, and one is enough: he is not in this file.`, ['filter-ask', '!= 0', 'self.bits[place / 8] & (1 << (place % 8)) != 0'], { big: { file: top, key: 'eli' } });
  now.people = [{ key: 'eli', says: 'nobody' }]; step('None. All three cards say no, and a no is always right.', [G, 'continue;', 'continue'], { look: { key: 'eli', got }, count: opened(got), key: true, sound: 'yes', ask: { text: 'Eli looks down past three cards. **How many files does the store open for him now?**', options: [['None', 0], ['One', 1], ['All three', 3]], truth: got.opened } });
  got = store.get('ana'); now.people = [{ key: 'ana', says: got.value }]; step('Ana is next. The card of file 3 says no, the card of file 2 says maybe. One look, and there she is.', [G, 'table.find(key)?', 'table.find(key)?'], { look: { key: 'ana', got }, count: opened(got), sound: 'yes' });
  file(four(12)); now.people = []; step('A fourth file lands, and four are enough. The store merges them.', [L, 'self.merge()?', 'self.merge()'], { sound: 'hit' });
  let m = store.merge(); step('Seen from above, nothing changes. The newest brick of everybody stays, and what was covered is gone.', [M, 'merged.extend(', 'merged.extend('], { crash: ids(m.gone), key: true, sound: 'hit' });
  const ben = store.insert(store.append('ben', null)); now.people = [{ key: 'ben', says: 'Delete me' }]; step('Ben leaves the shop. The big file is never changed, so his delete is a brick too: a tombstone.', null, { more: { [`l${ben.id}`]: { from: 'pben' }, [`r${ben.id}`]: { from: `l${ben.id}` } } });
  file('kim 19 fay 35 lou 10'); got = store.get('ben'); now.people = [{ key: 'ben', says: 'nobody' }]; step('His 7 points still lie in the big file. But whoever looks from above meets the tombstone first.', [G, 'return Ok(value.live())', 'value.live()', 8], { look: { key: 'ben', got }, key: true });
  file('dia 13 hal 26 jon 20 ida 9'); file('gus 15 ana 28 cem 4 kim 22'); now.people = []; step('Two more files. Now there are four again, and the next merge takes all of them.', [L, 'self.tables.len()', 'self.tables.len()']);
  m = store.merge(); step('Nothing older is left below, so the tombstone goes, and what it covered goes too.', [M, 'merged.retain(', 'merged.retain('], { crash: ids(m.gone), sound: 'hit' });
  const busy = shop(2), e = episode(2, busy.store); e.now.names = NAMES; busy.go(25); e.step('The shop grows to 69 customers. Two small files lie on a big one, and a third one lands.', [L, 'self.tables.len()', 'self.tables.len()']);
  [m] = busy.merge(); e.step(`Twelve new records came in. The merge wrote ${m.file.records.length}: the whole big file, once more.`, [M, 'Table::create(', 'Table::create('], { count: { text: 'records written', value: m.file.records.length }, crash: ids(m.gone), sound: 'no', key: true });
  return { steps: [...steps, ...e.steps], end: { bad: true, say: '<b>Quick to read, but it writes too much.</b> The big file is written again for every three small ones.', go: 'Next: v3, let big files rest' } };
}

/* ---------- v3: only files of the same size ---------- */
function v3() {
  const busy = shop(3), { store } = busy, { now, step, steps } = episode(3, store), S = 'v3-size', F = 'v3-flush', M = 'v3-merge', G = 'v2-get'; now.names = NAMES;
  busy.go(23); step('The same busy shop in v3. New files at the top are small, old ones below are big.', [S, 'self.tables[0].flushes()', 'self.tables[0].flushes()']);
  busy.go(24); step('A fourth small file lands. v3 counts from the top: four files of the same size.', [S, 'take_while', 't.flushes() <= size'], { counted: store.files.slice(0, store.due()).map((f) => f.k) });
  let [m] = busy.merge(); step(`Only these four are merged: ${m.file.records.length} records written. The big files below are not touched.`, [F, 'self.merge(self.same_size())?', 'self.merge(self.same_size())'], { count: { text: 'records written', value: m.file.records.length }, crash: ids(m.gone), key: true, sound: 'hit' });
  busy.go(32); const all = busy.merge(), other = shop(2); other.go(32); other.merge(); step('It works like counting. Four small files make the next size, and four of those the next.', [F, 'while self.same_size()', 'while'], { crash: ids(all.flatMap((x) => x.gone)), bars: [{ name: 'v2', value: other.store.written, text: String(other.store.written) }, { name: 'v3', value: store.written, text: String(store.written) }], key: true });
  now.names = TWELVE; now.roomy = false; const old = store.get('ben').value, stone = store.insert(store.append('ben', null)); now.people = [{ key: 'ben', says: 'Delete me' }]; step(`Now look closer. Ben leaves the shop. His old brick, ${old} points, lies in the file at the bottom.`, null, { more: { [`l${stone.id}`]: { from: 'pben' }, [`r${stone.id}`]: { from: `l${stone.id}` } } });
  /* the same merge twice: once as v2 would do it, once as v3 does it */
  busy.go(36, 'ben'); now.people = []; step('He is in the first of four small files, and they are merged next.', [S, 'take_while', 't.flushes() <= size'], { counted: store.files.slice(0, store.due()).map((f) => f.k) });
  const tidy = createStore({ version: 3, tidy: true }); tidy.files = [...store.files]; const t = tidy.merge(), back = tidy.get('ben'), e = episode(3, tidy); e.now.people = [{ key: 'ben', says: `${back.value} points?`, bad: true }];
  e.step('No. Without it, the first brick from above is his old one, and Ben is back.', [M, 'if count == self.tables.len()', 'count == self.tables.len()'], { look: { key: 'ben', got: back }, crash: ids(t.gone), sound: 'no', key: true, ask: { text: 'v2 threw the tombstone away when it merged. **May this merge do the same?**', options: [['Yes, Ben has left', 'gone'], ['No, not yet', 'back']], truth: back.value === null ? 'gone' : 'back' } }); steps.push(...e.steps);
  busy.merge(); let got = store.get('ben'); now.people = [{ key: 'ben', says: 'nobody' }]; step('So the tombstone comes along into the new file, and covers his old brick again.', [M, 'merged.extend(', 'merged.extend('], { look: { key: 'ben', got }, sound: 'yes' });
  busy.go(64, 'ben'); store.merge(); store.merge(); now.people = []; step('Weeks later four big files are there. This merge takes all of them, down to the oldest.', [M, 'if count == self.tables.len()', 'count == self.tables.len()'], { counted: store.files.slice(0, store.due()).map((f) => f.k) });
  m = store.merge(); got = store.get('ben'); step('Nothing lies below any more. Now the tombstone may go, and Ben\'s old brick goes with it.', [M, 'merged.retain(', 'merged.retain('], { crash: ids(m.gone), key: true, sound: 'hit' });
  return { steps, got, end: { say: '<b>That is an LSM tree.</b> New files are small, old files are big, and the look from above never changes.', go: null } };
}

export const stories = [v0, v1, v2, v3];
