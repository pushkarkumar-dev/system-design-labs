/* The four episodes of the search engine. Every number in a picture comes from engine.js, which follows the Rust code.
   bars(), lists() and shelf() turn an answer of the engine into things to draw. The live view uses them too. */
import { K1, createIndex, pack, question, words } from './engine.js';
import { NAMES, stuffed, text } from './texts.js';

const TWO = 'database index', THE = 'the index', CHEAT = stuffed('database', 'index');
/* a word keeps its colour in every question */
const FIXED = { database: 0, index: 1, the: 2, oven: 0, bake: 0, bread: 1, table: 0 };
export function colours(query) { const all = question(query), hues = {}; for (const w of all) if (w in FIXED && !Object.values(hues).includes(FIXED[w])) hues[w] = FIXED[w]; for (const w of all) hues[w] ??= [0, 1, 2].find((h) => !Object.values(hues).includes(h)) ?? 0; return hues; }
export const ask = (query, still = false) => ({ text: query, hues: colours(query), still });

/* the pages on the shelf, and how they stand in the answer */
export function shelf(texts, query = '', hits = null, more = {}) {
  const hues = colours(query), rank = new Map((hits || []).slice(0, 4).map((h, i) => [h.doc, i]));
  return [...texts].map(([doc, t]) => ({ doc, name: NAMES[doc] || '', text: t, hues, rank: rank.get(doc), dim: !!hits?.length && !rank.has(doc), ...more[doc] }));
}
/* the lists of the question's words. `at`: where the two fingers stand, `kept`: the numbers that both lists have */
export function lists(index, query, { fingers = null, kept = null, hit = null, bytes = null, from } = {}) {
  const hues = colours(query); return question(query).filter((w) => index.lists.has(w)).map((word, i) => { const docs = index.lists.get(word), l = { word, hue: hues[word], docs, from }; if (fingers) l.finger = fingers[i]; if (kept) l.kept = new Set(kept); if (hit) l.hit = new Set(hit); if (index.version === 3) { let last = 0; l.steps = docs.map((d) => { const step = d.doc - last; last = d.doc; return [step, d.count, bytes ?? (step > 127 ? 2 : 1) + (d.count > 127 ? 2 : 1)]; }); } return l; });
}
/* one bar for each word of the question. rules: how many of the three rules of v2 count already */
export function bars(hits, query, { rules = 3, version = 2 } = {}) {
  const hues = colours(query); return Object.fromEntries(hits.slice(0, 4).map((h) => [h.doc, h.parts.map((p) => ({ word: p.word, hue: hues[p.word], count: p.count, ...(version > 1 && rules ? { slow: rules > 1 ? p.slow : K1, wide: rules > 2 ? p.wide : 1 } : {}) }))]));
}
export const points = (hits) => Object.fromEntries(hits.slice(0, 4).map((h) => [h.doc, h.score]));

function library(version, cheat = false) { const index = createIndex(version), texts = new Map([1, 2, 3, 4, 5, 6].map((d) => [d, text(d)])); if (cheat) texts.set(7, CHEAT); for (const [d, t] of texts) index.add(d, t); return { index, texts }; }
const cheat = { 7: { name: 'Cheap!', tag: 'database 40 times', tagTone: 'bad' } };

/* ---------- v0: which pages have both words? ---------- */
function v0() {
  const { index, texts } = library(0), all = [...texts.values()].reduce((s, t) => s + words(t).length, 0), found = index.search(TWO), hits = found.hits, some = ['a', 'book', 'bread', 'database', 'index', 'night', 'table', 'the'];
  const eight = (more) => some.map((word) => ({ word, docs: index.lists.get(word), ...more?.(word) })), open = (fingers, kept) => ({ cols: .54, small: .56, shelf: .34, size: 'big', ask: ask(TWO, true), pages: shelf(texts, TWO, hits.filter((h) => kept.includes(h.doc))), lists: lists(index, TWO, { fingers, hit: kept }), mode: 'docs' });
  return {
    steps: [
      { say: 'Six pages. Somebody types two words and wants the pages that have both.', at: ['v0-search', 'question(query)'], view: { shelf: 1, ask: { text: TWO }, pages: shelf(texts) } },
      { say: `The simple way: read every word of every page. That makes **${all} words**, and all over again for the next question.`, at: ['v0-search', 'question(query)'], sound: 'soft', view: { shelf: 1, ask: { text: TWO, still: true }, pages: shelf(texts), read: 1, count: { value: all, text: 'words read', ms: 2600 } } },
      { key: true, say: 'So the pages are turned around. **Every word gets a list, and in it stand the pages that have it.**', at: ['v0-add', 'or_default()'], sound: 'ride', view: { shelf: .44, pages: shelf(texts), lists: eight(() => ({ from: 'pages' })), mode: 'docs' } },
      { say: '**database** is on the pages 2, 3, 5 and 6. The list says it, and nobody has to open a page for that.', at: ['v0-add', 'binary_search'], view: { shelf: .44, pages: shelf(texts, 'database').map((p) => ({ ...p, dim: !index.lists.get('database').some((d) => d.doc === p.doc) })), lists: eight((w) => (w === 'database' ? { hue: 0 } : { dim: true })), mode: 'docs' } },
      { say: '**None.** Two lists are enough, and all the others stay closed.', at: ['v0-search', 'self.lists.get('], sound: 'step', ask: { text: 'Somebody asks for database index. How many of the six pages does the engine read now?', options: [['All six', 'all'], ['The four with database', 'four'], ['None', 'none']], truth: 'none' }, view: { shelf: .44, ask: ask(TWO), pages: shelf(texts, TWO).map((p) => ({ ...p, dim: true })), lists: lists(index, TWO), mode: 'docs', size: 'big' } },
      { key: true, say: 'One finger on each list, at the smallest number. 2 and 2 are the same: **page 2 has both words.**', at: ['v0-both', 'a[i] == b[j]'], sound: 'yes', view: open([0, 0], [2]) },
      { say: 'Both fingers move on. Now they stand on 3 and 5.', at: ['v0-both', 'j += 1'], sound: 'step', view: open([1, 1], [2]) },
      { say: '**The one on 3.** The lists are sorted, so behind the 5 there can be no 3 any more. And 5 and 5: a hit.', at: ['v0-both', 'a[i] < b[j]'], sound: 'step', ask: { text: 'The fingers stand on 3 and 5. Which one moves?', options: [['The one on 3', 'low'], ['The one on 5', 'high'], ['Both', 'both']], truth: 'low' }, view: open([2, 1], [2, 5]) },
      { say: `6 and 6, and both lists are at their end. **Three pages found, and only ${found.read} numbers read.**`, at: ['v0-both', 'i + j'], sound: 'yes', view: { ...open([3, 2], [2, 5, 6]), count: { value: found.read, text: 'numbers read' } } },
    ],
    end: { say: 'v0 finds the right pages fast. But which of the three fits best? It has no idea, and gives them by number.', go: 'Next: count the words', bad: true },
  };
}

/* ---------- v1: who has the words most often? ---------- */
function v1() {
  const { index, texts } = library(1), later = library(1, true), two = index.search(TWO).hits, the = index.search(THE).hits, won = later.index.search(TWO).hits, byDoc = (hits) => [...hits].sort((a, b) => a.doc - b.doc);
  const base = { cols: .54, shelf: .36, mode: 'counts', size: 'big', whole: true }, scene = (lib, query, hits, more = {}) => ({ ...base, ask: ask(query, more.still), pages: shelf(lib.texts, query, hits, more.pages), lists: lists(lib.index, query), ...more.view });
  return {
    steps: [
      { say: 'Three pages have both words. Page 2 is the one about indexes, and anybody who reads it knows. The engine does not.', at: ['v1-search', 'with_all('], view: { ...base, mode: 'docs', ask: ask(TWO), pages: shelf(texts, TWO, byDoc(two)), lists: lists(index, TWO) } },
      { key: true, say: 'So every entry also gets a count: **how often is the word on this page?** Now it takes 8 bytes and not 4.', at: ['v1-count', 'count += 1'], sound: 'ride', view: { ...base, ask: ask(TWO, true), pages: shelf(texts, TWO, byDoc(two)), lists: lists(index, TWO) } },
      { say: 'All counts are added up. Page 2 has database 3 times and index 3 times: **6 points, and that is the top.**', at: ['v1-search', 'score +='], sound: 'yes', view: scene({ index, texts }, TWO, two, { still: true, view: { bars: bars(two, TWO, { version: 1 }), points: points(two) } }) },
      { say: 'The next question is **the index**. Page 2 is still the right one. But now the word **the** counts too.', at: ['v1-search', 'with_all('], sound: 'step', view: scene({ index, texts }, THE, byDoc(the)) },
      { say: `**Page 6, with ${the[0].score} points.** It is about a course, and most of its points come from the word **the**.`, at: ['v1-search', 'score +='], sound: 'no', ask: { text: 'Page 2 is about indexes. Page 6 is about a course and has the word the seven times. Who gets more points?', options: [['Page 2', 'two'], ['Page 6', 'six']], truth: 'six' }, view: scene({ index, texts }, THE, the, { still: true, pages: { 6: { hurt: true } }, view: { bars: bars(the, THE, { version: 1 }), points: points(the) } }) },
      { key: true, say: 'And then somebody cheats. A new page says **database**, and nothing else, 40 times.', at: ['v1-count', 'count += 1'], sound: 'hit', view: { shelf: .56, mode: 'counts', jolt: 1, pages: shelf(later.texts, TWO, null, { 7: { hurt: true, name: 'Cheap!' } }), lists: lists(later.index, TWO) } },
      { say: '**41 points.** It says nothing about indexes, and it stands on top of all pages that do.', at: ['v1-search', 'best(hits'], sound: 'no', view: scene(later, TWO, won, { pages: { 7: { ...cheat[7], hurt: true } }, view: { bars: bars(won, TWO, { version: 1 }), points: points(won) } }) },
    ],
    end: { say: 'v1 believes whoever says a word most often. And a word like the counts as much as the word that matters.', go: 'Next: a limit for every word', bad: true },
  };
}

/* ---------- v2: three rules ---------- */
function v2() {
  const { index, texts } = library(2, true), hits = index.search(TWO).hits, the = index.search(THE).hits, was = [...hits].sort((a, b) => (b.doc === 7) - (a.doc === 7) || a.doc - b.doc), full = (n, slow) => n / (n + slow), sum = (h, rules) => h.parts.reduce((s, p) => s + full(p.count, rules > 1 ? p.slow : K1) * (rules > 2 ? p.wide : 1), 0), order = (list, rules) => [...list].sort((a, b) => sum(b, rules) - sum(a, rules) || a.doc - b.doc);
  const base = { cols: .5, shelf: .36, mode: 'counts', size: 'big' }, scene = (query, list, rules, more = {}) => ({ ...base, ask: ask(query, !more.typed), pages: shelf(texts, query, list, { 7: { ...cheat[7], hurt: rules === 0 }, ...more.pages }), lists: lists(index, query), bars: bars(list, query, { rules }), ...more.view });
  return {
    steps: [
      { say: 'Page 7 is on top because it says one word 40 times. Three rules will change that, and together they are called BM25.', at: ['v2-rank', 'lists.count('], view: scene(TWO, was, 0, { typed: true, view: { whole: true, points: Object.fromEntries(was.map((h) => [h.doc, h.parts.reduce((s, p) => s + p.count, 0)])) } }) },
      { key: true, say: '**Rule one: each time counts less than the time before.** So 40 times bring only a third more than 3 times.', at: ['v2-rank', 'count + slow'], sound: 'ride', ask: { text: 'Now each time counts less than the time before. How much do 40 times bring, compared with 3 times?', options: [['13 times as much', 'many'], ['3 times as much', 'three'], ['A third more', 'third']], truth: 'third' }, view: scene(TWO, was, 1) },
      { say: 'At the end of each bar stands a wall. **Nobody gets past it, not even with the word 1,000 times.**', at: ['v2-rank', 'let bar'], sound: 'step', view: scene(TWO, order(hits, 1), 1) },
      { key: true, say: '**Rule two: on a long page each time counts less.** Page 5 has only 7 words, and one of them is index.', at: ['v2-rank', 'let slow'], sound: 'ride', view: scene(TWO, order(hits, 2), 2) },
      { say: 'And the other question, **the index**? Page 6 says **the** seven times, and page 2 says **index** three times.', at: ['v2-rank', 'for word in &words'], sound: 'step', view: scene(THE, order(the, 2), 2, { typed: true }) },
      { key: true, say: '**Rule three: a word that is on nearly every page tells you little.** So the whole bar of **the** shrinks.', at: ['v2-rare', '.ln()'], sound: 'ride', view: scene(THE, the, 3, { view: { points: points(the) } }) },
      { say: 'Both questions put page 2 on top now, and the cheater is behind it. **Three rules, and nobody had to read a page.**', at: ['v2-rank', 'best(hits'], sound: 'yes', view: scene(TWO, hits, 3, { typed: true, view: { points: points(hits) } }) },
    ],
    end: { say: 'The right page is on top. But every entry takes 8 bytes, all of it in memory. A power cut takes everything.', go: 'Next: small lists on a disk', bad: true },
  };
}

/* ---------- v3: steps, and a file ---------- */
function v3() {
  const { index, texts } = library(3, true), hits = index.search(TWO).hits, far = [[1000, 3], [1003, 1], [1007, 1], [1012, 2], [1020, 1]].map(([doc, count]) => ({ doc, count })), large = (bytes) => { let last = 0; return [{ word: 'database', hue: 0, docs: far, steps: far.map((d) => { const step = d.doc - last; last = d.doc; return [step, d.count, bytes || (step > 127 ? 3 : 2)]; }) }]; }, small = pack(far).length;
  const hues = colours(TWO), parts = [[index.lengths.size * 2 + 1, undefined], ...[...index.lists].map(([w, l]) => [pack(l).length + w.length + 2, hues[w]])], old = { k: 'old', name: 'index', slot: 0, parts }, scene = (more) => ({ cols: .52, small: more.disk ? .72 : .38, shelf: more.disk ? .28 : .36, size: more.disk ? undefined : 'big', mode: 'steps', ask: ask(TWO, true), pages: shelf(texts, TWO, hits, { 7: cheat[7] }), lists: lists(index, TWO), bars: bars(hits, TWO), points: points(hits), ...more });
  return {
    steps: [
      { say: 'In a large library the numbers are large too. **Every entry takes 8 bytes:** 4 for the page, 4 for the count.', at: ['v3-pack', 'for entry in list'], view: { lists: large(), mode: 'counts', size: 'huge', count: { value: far.length * 8, text: 'bytes' } } },
      { key: true, say: 'The list is sorted. So it is enough to write **how far it is to the next page**: 3 further, 4 further, 5 further.', at: ['v3-pack', 'entry.doc - last'], sound: 'ride', view: { lists: large(8), mode: 'steps', size: 'huge', count: { value: far.length * 8, text: 'bytes' } } },
      { say: `**Two: one for the step, one for the count.** Only the first number is large. The list has ${small} bytes now and not ${far.length * 8}.`, at: ['v3-put', 'number > 127'], sound: 'yes', ask: { text: 'A number up to 127 fits into one byte. How many bytes does an entry take now, with its step and its count?', options: [['2', 2], ['4', 4], ['8, as before', 8]], truth: 2 }, view: { lists: large(), mode: 'steps', size: 'huge', ghost: 8, count: { value: small, text: 'bytes' } } },
      { say: 'A search unpacks only the lists of its own words. Then it counts as v2 does, and gives **the same answer**.', at: ['v3-search', 'unpack(bytes)'], sound: 'step', view: scene({ ask: ask(TWO) }) },
      { key: true, say: 'And now the whole index goes to the disk, **as a new file next to the old one**.', at: ['v3-save', 'File::create'], sound: 'ride', view: scene({ disk: .36, diskSub: 'the new file is not complete', files: [old, { k: 'new', name: 'index.new', slot: 1, part: .6, parts }] }) },
      { say: 'Only when the new file is complete, it takes the place of the old one. **So there is always one that is whole.**', at: ['v3-save', 'fs::rename'], sound: 'step', view: scene({ disk: .36, diskSub: 'one file, and it is complete', files: [{ k: 'new', name: 'index', slot: 0, parts }] }) },
      { say: 'The power fails. The memory is empty, and v0, v1 and v2 would have to read all pages again.', at: ['v3-open', 'fs::read'], sound: 'off', view: { cols: .52, small: .72, shelf: .28, disk: .36, diskSub: 'one file, and it is complete', power: false, jolt: 1, ask: ask(TWO, true), pages: shelf(texts), files: [{ k: 'new', name: 'index', slot: 0, parts }] } },
      { key: true, say: 'v3 starts, opens the file, and **every list is back. So is the answer.**', at: ['v3-open', 'from_bytes('], sound: 'yes', view: scene({ disk: .36, diskSub: 'one file, and it is complete', files: [{ k: 'new', name: 'index', slot: 0, parts }], lists: lists(index, TWO, { from: 'disk' }) }) },
    ],
    end: { say: 'The same answers as v2, from lists that are four times smaller, and a power cut takes nothing that was saved.', go: 'Break it' },
  };
}

export const stories = [v0, v1, v2, v3];
