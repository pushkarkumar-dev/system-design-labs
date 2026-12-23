/* The four episodes of the page. Every answer, every wrong turn and every number in them comes from the real rules
   (indexes.js) on the same 300 texts. Only what the texts say is made up. */
import { CELLS, centresOf, createIndex } from './indexes.js';
import { TOPICS, WIDE, makeTexts } from './texts.js';

const texts = makeTexts(), exact = createIndex(0, texts), f32 = Math.fround, q = (x, y) => [f32(x), f32(y)];
/* the questions: a place on the map, and what the closest text says there */
export const KITTEN = { at: q(.43, .32), text: 'my kitten is hungry', short: 'hungry kitten' }, RAIN = { at: q(.93, .17), text: 'will it rain on Sunday?', short: 'rain?' };
export const FANS = { at: q(1.30, .84), text: 'the song our fans sing', short: 'fan song' }, DOG = { at: q(.54, .48), text: 'may my dog eat soup?', short: 'dog, soup?' }, SOUP = { at: q(.38, .66), text: 'something warm for tonight', short: 'warm dinner' };

/* the path of a search in v2 for the picture: the light moves to a text that is closer, and looks around from the others (side) */
export function trail(index, question, answer) {
  const far = (id) => { const p = index.points[id]; return (p[0] - question[0]) ** 2 + (p[1] - question[1]) ** 2; }; let best = Infinity, floor = -1;
  return answer.way.steps.map((s) => { const d = far(s.at), side = s.layer === floor && d >= best; if (!side) best = d; floor = s.layer; return { f: 'f' + s.layer, id: s.at, looked: s.looked, side }; });
}
/* all links of one floor, each once: [from, to, from, to …] */
export function links(index, layer) { const out = []; index.links.forEach((l, i) => (l[layer] || []).forEach((to) => { if (i < to || !index.links[to][layer]?.includes(i)) out.push(i, to); })); return out; }
export const onFloor = (index, layer) => index.links.flatMap((l, i) => (l.length > layer ? [i] : []));

const quiet = { text: undefined, short: undefined };

function episode() {
  const steps = [], now = { floors: [], pins: [], fans: [], walks: [], marks: [], routes: [], falls: [], topics: TOPICS };
  const step = (say, at, extra = {}) => { const { ask, sound = 'step', key = false, ...rest } = extra; steps.push({ say, at, ask, sound, key, view: { wide: WIDE, tilt: 0, ...now, floors: now.floors.map((f) => ({ ...f })), ...rest } }); };
  const map = (more = {}) => ({ k: 'f0', lev: 0, look: 'map', at: texts, ...more }), pin = (p, more = {}) => ({ k: p.text, f: 'f0', ...p, ...more });
  return { steps, now, step, map, pin };
}

function v0() {
  const e = episode(), { now, step, map, pin } = e, { at } = KITTEN, real = exact.search(at, 1), id = real.hits[0].id, twelve = texts.slice(0, 12).map((_, i) => i), first = createIndex(0, texts.slice(0, 12)).search(at, 1).hits[0].id;
  now.floors = [map()]; now.pins = [pin(KITTEN, { hover: true, at: [.95, .66] })]; now.topics = [];
  step('Somebody asks for help. There are 300 texts, and **not one of them has the word kitten.**', null);
  now.topics = TOPICS; step('This is a map of the texts. Close together means: **they are about the same thing.**', null, { key: true });
  now.pins = [pin(KITTEN)]; step('The question gets a place on the map too, and it lands between the pets.', ['v0-search', 'let mut query']);
  now.floors = [map({ lit: new Set([0]) })]; now.fans = [{ k: 'a', f: 'f0', at, ids: [0], ms: 420 }]; step('Which text is the closest? v0 measures the distance to the first one.', ['v0-search', 'hits.push(', 'query.measure(id, point)'], { count: { value: 1, text: 'distance measured', short: 'distance' } });
  now.floors = [map({ lit: new Set(twelve) })]; now.fans = [{ k: 'b', f: 'f0', at, ids: twelve, ms: 1100 }]; now.marks = [{ k: 'first', f: 'f0', at: texts[first], text: 'the best so far', short: 'best so far', wait: 900, side: 'left' }];
  step('Then to the next one, and the next. After twelve there is a good one.', ['v0-search', 'for (id, point)', 'points.enumerate()'], { count: { value: 12, text: 'distances measured', short: 'distances', ms: 1000 } });
  now.floors = [map({ lit: new Set(texts.keys()) })]; now.fans = [{ k: 'c', f: 'f0', at, ids: [...texts.keys()], ms: 1900 }]; now.marks = [];
  step('It can\'t. A closer one may come at any time, so it has to measure all 300.', ['v0-search', 'hits.push(', 'query.measure(id, point)'], { key: true, sound: 'ride', count: { value: real.measured, text: 'distances measured', short: 'distances', ms: 1800 }, ask: { text: 'It has found a text that is close. **When can the search stop?**', options: [['Now', 12], ['After all 300', 300]], truth: real.measured } });
  now.floors = [map({ lit: new Set([id]) })]; now.fans = []; now.marks = [{ k: 'hit', f: 'f0', at: texts[id], from: at, text: 'feeding a young cat', short: 'feeding a cat', check: true }];
  step('The shortest distance wins. Other words, **but it means the same.**', ['v0-search', 'closest(hits, k)', 'closest(hits, k)'], { sound: 'yes', key: true, count: { value: real.measured, text: 'distances measured', short: 'distances' } });
  const more = makeTexts(10, 3000), slow = createIndex(0, more).search(RAIN.at, 1); now.floors = [map({ at: more })]; now.marks = []; now.pins = [];
  step('Now a good year: ten times more texts.', null, { sound: 'hit' });
  now.floors = [map({ at: more, lit: new Set(more.keys()) })]; now.pins = [pin(RAIN)]; now.fans = [{ k: 'd', f: 'f0', at: RAIN.at, ids: [...more.keys()], ms: 2200, keep: .24 }];
  step('One question, and v0 measures 3,000 distances. Every new text makes every search slower.', ['v0-search', 'for (id, point)', 'points.enumerate()'], { sound: 'ride', key: true, count: { value: slow.measured, text: 'distances measured', short: 'distances', bad: true, ms: 2000 } });
  return { steps: e.steps, end: { bad: true, say: '<b>Always right, and slower with every text.</b> Most of these lines lead to the wrong end of the map.', go: 'Next: v1, draw borders' } };
}

function v1() {
  const e = episode(), { now, step, map, pin } = e, rounds = []; centresOf(texts, CELLS, rounds); const index = createIndex(1, texts), size = 'distances measured', cells = (centres, open, ms) => ({ centres, open, ms });
  const one = index.search(KITTEN.at, 1, { open: 1 }), home = one.way.opened[0], id = one.hits[0].id, near = exact.search(FANS.at, 1).hits[0].id, wrong = index.search(FANS.at, 1, { open: 1 }), two = index.search(FANS.at, 1, { open: 2 });
  now.floors = [map()]; step('The same 300 texts. v1 wants to look at a few of them only, so it draws borders.', null);
  now.floors = [map({ cells: cells(rounds[0]) })]; step('Twelve crosses fall onto the map. Every text belongs to the cross that is closest.', ['v1-centres', 'groups[nearest', 'nearest(&centres, point)']);
  now.floors = [map({ cells: cells(rounds[1], null, 900) })]; step('Each cross moves to the middle of its texts, and the borders move with it.', ['v1-centres', '*centre = middle(group)', 'middle(group)']);
  now.floors = [map({ cells: cells(rounds[10], null, 1500) })]; step('Sort again, move again. After ten rounds every crowd has its own cells.', ['v1-centres', 'for _ in 0..ROUNDS', '0..ROUNDS'], { key: true, sound: 'yes' });
  now.pins = [pin(KITTEN)]; now.fans = [{ k: 'a', f: 'f0', at: KITTEN.at, to: index.centres, ids: index.centres.map((_, i) => -1 - i), ms: 900, keep: .5 }]; now.floors = [map({ cells: cells(index.centres), base: .3 })];
  step('Here is the kitten again. First it measures the twelve crosses. **Which one is closest?**', ['v1-near', 'hits.push(self.measure', 'self.measure(cell, centre)'], { count: { value: CELLS, text: size, short: 'distances', ms: 900 } });
  now.fans = [{ k: 'b', f: 'f0', at: KITTEN.at, ids: index.cells[home], ms: 1100, keep: .34 }]; now.floors = [map({ cells: cells(index.centres, [home]), lit: new Set(index.cells[home]), base: .14 })];
  step('Only this cell is opened. The other eleven stay dark.', ['v1-search', 'for &id in', 'self.cells[cell]'], { count: { value: one.measured, text: size, short: 'distances', ms: 1000 }, key: true });
  now.fans = []; now.marks = [{ k: 'hit', f: 'f0', at: texts[id], from: KITTEN.at, text: 'feeding a young cat', short: 'feeding a cat', check: true }];
  step(`The same answer as v0, with ${one.measured} distances and not 300.`, ['v1-search', 'closest(hits, k)', 'closest(hits, k)'], { sound: 'yes', count: { value: one.measured, text: size, short: 'distances' } });
  now.marks = []; now.pins = [pin(FANS)]; now.floors = [map({ cells: cells(index.centres, wrong.way.opened), lit: new Set(wrong.way.looked), base: .14 })];
  step('The next question is about football and about music. It lands right next to a border.', ['v1-search', 'query.near(', 'query.near(&self.centres, open)']);
  now.floors = [map({ cells: cells(index.centres, wrong.way.opened), lit: new Set([...wrong.way.looked, near]), base: .14 })]; now.marks = [{ k: 'no', f: 'f0', at: texts[wrong.hits[0].id], from: FANS.at, text: 'songs for a wedding', short: 'wedding songs', side: 'bottom' }, { k: 'hit', f: 'f0', at: texts[near], from: FANS.at, tone: 'bad', text: 'what the fans sing', short: 'fans sing', side: 'left', wait: 700 }];
  step('No. The closest text stands across the border, and **nobody looks there.**', ['v1-search', 'for cell in query.near', 'query.near(&self.centres, open)'], { key: true, sound: 'no', count: { value: wrong.measured, text: size, short: 'distances' }, ask: { text: 'This cell is opened, the others stay dark. **Is the closest text in this cell?**', options: [['Yes', true], ['No', false]], truth: wrong.hits[0].id === near } });
  now.floors = [map({ cells: cells(index.centres, two.way.opened), lit: new Set(two.way.looked), base: .14 })]; now.marks = [{ k: 'hit', f: 'f0', at: texts[two.hits[0].id], from: FANS.at, text: 'what the fans sing', short: 'fans sing', side: 'left', check: true }];
  step('Two open cells find it. That costs more, and for the next question it may take three.', ['v1-near', 'closest(hits, open)', 'open'], { sound: 'yes', count: { value: two.measured, text: size, short: 'distances' } });
  return { steps: e.steps, end: { say: '<b>Far fewer distances.</b> But every border cuts through somebody, and somebody has to choose how many cells to open.', go: 'Next: v2, walk along links' } };
}

function v2() {
  const e = episode(), { now, step, map, pin } = e, index = createIndex(2, texts), at = DOG.at, near = exact.search(at, 1).hits[0].id, short = index.search(at, 1, { ef: 1 }), full = index.search(at, 1, { ef: 16 }), a = trail(index, at, short), b = trail(index, at, full), ways = (n) => ({ value: n, text: 'distances measured', short: 'distances' });
  const upto = (list, f) => list.reduce((n, s, i) => (s.f === f ? i : n), 0), seen = (list, n) => 1 + list.slice(0, n + 1).reduce((s, x) => s + x.looked.length, 0), floors = (list, more = {}) => [2, 1, 0].map((l) => ({ k: 'f' + l, lev: l, look: l ? 'glass' : 'map', at: texts, ids: l ? onFloor(index, l) : undefined, links: links(index, l), name: l === 2 ? 'Second floor' : l ? 'First floor' : 'Ground floor', short: l === 2 ? '2nd floor' : l ? '1st floor' : 'Ground', sub: `${onFloor(index, l).length} texts`, ...(list ? { lit: new Set(list.filter((s) => s.f === 'f' + l).flatMap((s) => [s.id, ...s.looked])), base: l ? .5 : .3 } : {}), ...more }));
  now.floors = [map({ links: links(index, 0) })]; step('No borders this time. Every text gets a few links to texts close by.', ['v2-add', 'self.link(id, friend, layer)', 'self.link(id, friend, layer)']);
  now.floors = floors(); now.tilt = 1; step('A few texts, picked at random, stand on higher floors too. **Up there the links are long.**', ['v2-add', 'let top = self.random_layer()', 'self.random_layer()'], { key: true });
  const top = upto(a, 'f2'), mid = upto(a, 'f1'), end = a.length - 1; now.floors = floors([a[0]].map((x) => ({ ...x, looked: [] }))); now.pins = [pin(DOG, { post: 2 })]; now.walks = [{ k: 'x', path: a, upto: 0 }];
  step('A question. The walk starts on the top floor, at a text that is far away.', ['v2-search', 'let mut here', 'query.measure(start, &self.points[start])'], { count: ways(1) });
  now.floors = floors(a.slice(0, top + 1)); now.pins = [pin(DOG, { post: 2, ...quiet })]; now.walks = [{ k: 'x', path: a, upto: top + .5, ms: 2400 }]; step('It measures the texts that are linked here, and steps to the closest one.', ['v2-walk', 'for &next in', 'self.links[here.id][layer]'], { count: { ...ways(seen(a, top)), ms: 2100 } });
  now.floors = floors(a.slice(0, mid + 1)); now.walks = [{ k: 'x', path: a, upto: mid + .5, ms: 2000 }]; step('No link leads closer? Then one floor down, from the same text. **Big steps first, small ones later.**', ['v2-search', 'here = self.walk', 'self.walk(&mut query, here, 1, layer)'], { key: true, count: { ...ways(seen(a, mid)), ms: 1800 } });
  now.floors = floors(a); now.walks = [{ k: 'x', path: a, upto: end + .5, ms: 2000 }]; step('On the ground floor the steps are short. Now all neighbours are farther away, and the light stops.', ['v2-walk', 'if full && here.dist', 'here.dist > best[ef - 1].dist'], { count: { ...ways(short.measured), ms: 1800 } });
  now.marks = [{ k: 'no', f: 'f0', at: texts[near], from: at, tone: 'bad', text: 'soup without salt', short: 'no salt', side: 'bottom' }];
  step('No. It is stuck. The closest text is over there, and no link from here leads to it.', ['v2-walk', 'break;', 'break'], { key: true, sound: 'no', count: ways(short.measured), ask: { text: 'No neighbour is closer than this text. **Is it the closest one of all?**', options: [['Yes', true], ['No', false]], truth: short.hits[0].id === near } });
  now.floors = floors(b); now.marks = []; now.walks = [{ k: 'y', path: b, upto: b.length - .5, ms: 2600 }]; step('So on the ground floor it remembers 16 good texts, not one, and looks around from all of them.', ['v2-search', 'let hits = self.walk', 'ef.max(k)'], { sound: 'ride', count: { ...ways(full.measured), ms: 2500 } });
  now.marks = [{ k: 'hit', f: 'f0', at: texts[full.hits[0].id], from: at, text: 'soup without salt', short: 'no salt', side: 'bottom', check: true }]; step(`There it is, after ${full.measured} distances. **The other ${300 - full.measured} texts were never looked at.**`, ['v2-search', 'closest(hits, k)', 'closest(hits, k)'], { key: true, sound: 'yes', count: ways(full.measured) });
  return { steps: e.steps, a, b, end: { say: '<b>No borders, and few distances.</b> But the light may go anywhere, so all texts and all links have to be in memory.', go: 'Next: v3, make them small' } };
}

function v3() {
  const e = episode(), { now, step, map, pin } = e, index = createIndex(3, texts), at = SOUP.at, near = exact.search(at, 1).hits[0].id, answer = index.search(at, 1, { open: 2, again: 10 }), [xs, ys] = index.words.map((l) => l.map((w) => w[0])), code = index.codes.map(([a, b]) => [xs[a], ys[b]]), grid = { xs, ys };
  const [cx, cy] = index.code(at), home = [xs[index.codes[answer.way.again[0]][0]], ys[index.codes[answer.way.again[0]][1]]], near3 = answer.way.looked.map((i) => code[i]), leg = near3.reduce((m, c) => (Math.abs(c[0] - at[0]) * Math.abs(c[1] - at[1]) > Math.abs(m[0] - at[0]) * Math.abs(m[1] - at[1]) ? c : m)), tied = answer.way.looked.filter((i) => code[i][0] === home[0] && code[i][1] === home[1]).length, memory = (more = {}) => ({ k: 'f0', lev: 1, look: 'glass', at: texts, code, snap: 1, grid, name: 'Memory', sub: 'codes of 2 bytes', ...more }), disk = (more = {}) => ({ k: 'disk', lev: 0, look: 'stone', at: texts, code, snap: 0, from: 1, name: 'Disk', sub: 'whole vectors', ...more });
  now.floors = [map()]; step('A real text has hundreds of numbers, not two. **For millions of texts, memory is too small.**', null, { count: { value: texts.length * 8, text: 'bytes for the texts', short: 'bytes' } });
  now.floors = [map({ grid })]; step('So v3 makes them short. It looks for 8 typical columns and 8 typical rows.', ['v3-code', 'for (piece, words) in', 'point.chunks(size)'], { count: { value: texts.length * 8, text: 'bytes for the texts', short: 'bytes' } });
  now.floors = [map({ grid, code, snap: 1 })]; step('Every text jumps to the closest crossing. Its column and its row are all that is left: 2 bytes.', ['v3-code', 'code.push(', 'nearest(words, piece) as u8'], { key: true, sound: 'hit', count: { value: texts.length * 2, text: 'bytes for the texts', short: 'bytes', ms: 1200 } });
  now.tilt = 1; now.deep = .5; now.floors = [memory(), disk()]; step('The exact places are not thrown away. They go down to the disk.', ['v3-add', 'self.file.write_all', 'self.file.write_all(&bytes)'], { key: true, count: { value: texts.length * 2, text: 'bytes for the texts', short: 'bytes' } });
  now.pins = [pin(SOUP, { k: 'soup' })]; now.floors = [memory({ cells: { centres: index.centres, open: answer.way.opened, marks: false }, lit: new Set(answer.way.looked), base: .16 }), disk({ base: .3 })]; step('A question. As in v1, only the closest cells are opened. But now there are only codes in them.', ['v3-search', 'for cell in query.near', 'query.near(&self.centres, open)'], { count: { value: answer.codes, text: 'codes read', short: 'codes' } });
  now.pins = [pin(SOUP, { k: 'soup', ...quiet })]; now.routes = [{ k: 'r', f: 'f0', from: at, to: leg, words: ['column', 'row'] }]; step('How far is a crossing? One number for the column, one for the row, added up. That is quick.', ['v3-search', 'let dist = add_up', 'add_up(&table, code)'], { count: { value: answer.codes, text: 'codes read', short: 'codes' } });
  now.marks = [{ k: 'pile', f: 'f0', at: home, text: `${tied} texts, one code`, short: `${tied} texts`, side: 'bottom' }]; now.routes = [];
  step(`${tied} texts stand on the closest crossing. The code can't tell them apart.`, ['v3-search', 'rough.push(', 'Hit { id: *id, dist }'], { key: true, sound: 'no', count: { value: answer.codes, text: 'codes read', short: 'codes' }, ask: { text: 'The codes are sorted now. **How many texts share the first place?**', options: [['One', 1], ['Two', 2], [String(tied), tied]], truth: tied } });
  now.pins = [pin(SOUP, { k: 'soup', ...quiet }), pin(SOUP, { k: 'below', f: 'disk', ...quiet })]; now.marks = []; now.falls = [{ k: 'z', from: 'f0', to: 'disk', ids: answer.way.again }]; now.fans = [{ k: 'z', f: 'disk', at, ids: answer.way.again, ms: 900, wait: 900, keep: .5 }]; now.floors = [now.floors[0], disk({ lit: new Set(answer.way.again), base: .22 })];
  step('So the best 10 get a second look. Their whole vectors are read from the disk and measured.', ['v3-search', 'let point = self.read', 'self.read(hit.id)'], { sound: 'ride', key: true, count: { value: 10, text: 'read from the disk', short: 'read', ms: 1200 } });
  now.fans = []; now.falls = []; now.marks = [{ k: 'hit', f: 'disk', at: texts[answer.hits[0].id], from: at, text: 'soup for a cold evening', short: 'soup', side: 'right', check: true }]; step('There it is, the closest text of all 300.', ['v3-search', 'hits.push(', 'query.measure(hit.id, &point)'], { sound: 'yes', count: { value: 10, text: 'read from the disk', short: 'read' } });
  return { steps: e.steps, right: answer.hits[0].id === near, tied, cx, cy, end: { say: '<b>Small in memory, exact at the end.</b> You have seen how a vector database works. Now try to break it.', go: null } };
}

export const stories = [v0, v1, v2, v3];
