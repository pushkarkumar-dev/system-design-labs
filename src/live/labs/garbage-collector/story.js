/* The three episodes of the page, one for each version. The heap is real (heap.js): which balls get paint, which ones go
   and how many looks a stop takes comes out of it, not out of this script. Here is only who comes, and where things hang. */
import { createHeap } from './heap.js';
import { picture } from './room.js';

export const GOODS = 40, SPAN = 420, TURN = 7, STEP = 10; // things the shop sells, looks that the tape shows, the program's turn on it, looks in one step of v2
/* where things hang, in units of the board: on a laptop and on a phone */
export const WIDE = { size: [14, 7.4], shop: 2.15, col: (c) => 2.85 + c * 2.5, part: .64, rows: [2.32, 3.6], r: .46, small: .185, string: [.4, .5, 3.14, .4], room: { top: .9, thick: .46, floor: 5.42, base: .46 }, tape: { x: .15, y: 6.5, w: 13.7, h: .3 } };
export const NARROW = { size: [8, 5.3], shop: 1.25, col: (c) => 3.35 + ((c - 1) % 3) * 1.85, part: .48, rows: [1.98, 2.94], r: .42, small: .135, string: [.2, .3, 2.56, .27], room: { top: .86, thick: .44, floor: 4, base: .46 }, tape: { x: 1, y: 4.92, w: 6.85, h: .2, left: true } };
const CART = [[[5.45, 3.2], [3.35, 2.6]], [[5.45, 4.5], [3.35, 3.52]]], MOVED = [[4.12, 2.12], [2.4, 1.94]];     // the cart and its book when they hang on the shop, and the book on its own
export const LEGEND = [null, [['young', 0, 0], ['old', 0, 1]], [['not found yet', 0, 0], ['found', .5, 0], ['done', 1, 0]]];        // words, paint, stone
export const STRINGS = 8;                                 // the goods hang in so many strings, each one on the one before

function episode(version, places) {
  const heap = createHeap({ version }), steps = [], where = new Map(), down = new Map(), parts = [], now = { people: [], run: true, places, focus: null };
  let heaped = 0;
  /* ---------- the program ---------- */
  const work = (n = TURN) => { if (parts.at(-1)?.[0] === 'work') parts.at(-1)[1] += n; else parts.push(['work', n]); now.run = true; }, at = (o, spot) => { where.set(o.id, spot); return o; };
  const come = (name, col, p, small) => { now.people.push({ k: name, name, col, small, holds: p }); if (p) heap.root(p); }, leave = (name) => { const i = now.people.findIndex((p) => p.name === name), [p] = now.people.splice(i, 1); if (p.holds) heap.drop(p.holds); };
  const page = (name, col, small) => { const p = at(heap.alloc('page'), { col, small, row: 0 }), text = at(heap.alloc('text'), { col, small, row: 1, side: -1 }), photo = at(heap.alloc('photo'), { col, small, row: 1, side: 1 }); come(name, col, p, small); heap.link(p, text); heap.link(p, photo); return p; };
  const cart = (col) => { const c = at(heap.alloc('cart'), { col, row: 0, pair: true }), b = at(heap.alloc('book'), { col, row: 1, pair: true }); heap.link(c, b); return [c, b]; };
  const goods = (shop, n) => { const list = shop.goods ||= []; while (list.length < n) { const i = list.length, s = i % STRINGS, g = at(heap.alloc('goods'), { s, j: Math.floor(i / STRINGS) }); heap.link(i < STRINGS ? shop : list[i - STRINGS], g); list.push(g); } };

  /* ---------- what the memory looks like right now. Whoever does not hang any more gets a place on the floor ---------- */
  function scene() {
    const held = heap.held(), all = heap.all(), ids = new Set(all.map((o) => o.id)); for (const id of [...down.keys()]) if (!ids.has(id)) down.delete(id); if (![...down.values()].some((d) => d.n !== undefined)) heaped = 0;
    for (const o of all) if (!held.has(o) && !down.has(o.id)) { const w = where.get(o.id); down.set(o.id, w.s === undefined ? w : { n: heaped++ }); }
    return { all: all.map((o) => ({ id: o.id, name: o.name, old: o.old, age: o.age, color: o.color, refs: o.refs.map((h) => heap.at(h).id), hangs: held.has(o), note: heap.notes.has(o.h) })), roots: heap.roots.map((h) => heap.at(h).id), cells: heap.slots.map((o) => o && o.id), used: heap.count(), lies: new Map(down), spots: new Map(where) };
  }
  /* was: the scene. looks: what the collector does in this step, gap: ms for each look. paint: the ids that have paint (v0, v1) */
  function view({ was = scene(), looks = [], gap = 130, paint = null, ...extra } = {}) {
    const paintOf = (o) => (version === 2 ? o.color : paint?.has(o.id) ? 1 : 0), order = new Map(), walk = [], seen = [], pops = {}, sweep = [], by = new Map(was.all.map((o) => [o.id, o])); let n = 0;
    /* the light goes from the ceiling to the first ball, and then along the threads, in the order of the looks */
    for (const { what, o, h, gone, found = [] } of looks) {
      const t = n * gap; if (what === 'root') { order.set(o.id, 0); walk.push([null, o.id, 0]); continue; } n++;
      if (what === 'mark' && version === 2) { order.set(o.id, t); for (const f of found) { walk.push([o.id, f.id, t]); order.set(f.id, t); } } else if (what === 'mark') { const from = seen.findLast((p) => p.refs.includes(o.id)); order.set(o.id, t); walk.push([from?.id, o.id, t]); seen.push(by.get(o.id)); }
      else if (what === 'note') { walk.push([null, o.id, t]); seen.push(by.get(o.id)); } else if (what === 'sweep') { if (gone) pops[o.id] = t; else if (o) order.set(o.id, t - 170); sweep.push([h, t]); }
    }
    const me = { people: now.people.map((p) => ({ ...p, holds: p.holds?.id })), places: now.places, run: now.run, parts: parts.map((p) => [...p]), focus: now.focus };
    return ({ narrow }) => {
      const L = narrow ? NARROW : WIDE, ceiling = L.room.top + L.room.thick, ground = L.room.floor, spot = (o) => {
        const w = was.spots.get(o.id), d = was.lies.get(o.id), r = w.s === undefined ? L.r : L.small, x = L.col((narrow && w.small) || w.col || 0) + (w.side || 0) * L.part; if (o.hangs) return w.shop ? [L.shop, L.rows[0], r] : w.s !== undefined ? [L.string[0] + w.s * L.string[1], L.string[2] + w.j * L.string[3], r] : w.at ? [...w.at[+narrow], r] : [x, L.rows[w.row] + (w.low?.[+narrow] || 0), r];
        if (d.n !== undefined) return [L.string[0] + (d.n % 10) * r * 2.08 + Math.floor(d.n / 10) * r, ground - r - Math.floor(d.n / 10) * r * 1.75, r];
        const q = narrow ? r * .76 : r; const c = L.col((narrow && d.small) || d.col); return d.pair ? [c + (d.row ? 1 : -1) * (narrow ? .54 : .74), ground - r * .92, r * .92] : narrow ? [c + (d.side || 0) * q * 2.04, ground - q, q] : d.side ? [c + d.side * q * 1.02, ground - q, q] : [c, ground - q * 2.74, q];
      }, spots = new Map(was.all.map((o) => [o.id, spot(o)])), threads = [];
      const balls = was.all.map((o) => { const [x, y, r] = spots.get(o.id), w = was.spots.get(o.id), pearl = w.s !== undefined; return { k: o.id, x, y, r, paint: paintOf(o), old: o.old, age: o.age, ...(pearl || (narrow && !o.hangs && !was.lies.get(o.id)?.pair) ? {} : { text: o.name, short: { photo: 'pic' }[o.name] }), note: o.note, focus: me.focus === o.id, fall: !o.hangs, wait: order.has(o.id) ? order.get(o.id) + 170 : o.hangs ? 0 : pearl ? 160 + w.j * 25 : w.side || w.row ? 160 : 220, sway: o.hangs ? (pearl ? [w.s * .8, .4 + w.j * .3] : [w.col ?? 0, .4 + (w.row || 0) * .8]) : null, enter: 'drop' }; });
      for (const id of was.roots) { const p = me.people.find((q) => q.holds === id); threads.push({ from: [p ? L.col((narrow && p.small) || p.col) : spots.get(id)[0], ceiling], to: id }); } for (const o of was.all) for (const to of o.refs) threads.push({ from: o.id, to, bend: by.get(to)?.refs.includes(o.id) ? .34 : 0, focus: me.focus === to && o.name !== 'cart' });
      return picture({ size: L.size, balls, threads, people: me.people.map((p) => ({ k: p.k, name: p.name, x: L.col((narrow && p.small) || p.col) })), room: { ...L.room, legend: narrow ? null : LEGEND[version], run: me.run, state: me.run ? 'works' : 'stands still', used: was.used, places: me.places, cells: was.cells, sweep, gap }, tape: { ...L.tape, span: SPAN, parts: me.parts, ms: n ? Math.max(500, n * gap) : 420, name: narrow ? 'Time' : 'Time, in looks', key: true }, walk: walk.map(([from, to, wait]) => ({ from: from ?? [spots.get(to)[0], ceiling], to, wait, ms: Math.min(260, gap * 2.2), r: gap < 60 ? 7 : 12 })), pops, ...extra });
    };
  }
  const step = (say, line, { ask, sound = 'step', key = false, ...rest } = {}) => { const s = { say, at: line, view: view(rest), ask, sound, key }; steps.push(s); return s; };

  /* ---------- a stop of v0 or v1: paint(...) shows what it finds, sweep(...) what goes, whole(...) the paint and all its looks ---------- */
  function stop(kind) {
    const was = scene(), looks = heap[kind](), i = looks.findIndex((l) => l.what === 'sweep'), marks = looks.slice(0, i), rest = looks.slice(i), show = (n) => (say, line, more) => { now.run = false; parts.push(['stop', n]); step(say, line, { was, looks: marks, paint: new Set(marks.filter((l) => l.what === 'mark').map((l) => l.o.id)), sound: 'ride', ...more }); };
    return { n: looks.length, gone: rest.filter((l) => l.gone).length, paint: show(marks.length), whole: show(looks.length), sweep(say, line, more) { now.run = false; parts.at(-1)[1] += rest.length; step(say, line, { looks: rest, ...more }); } };
  }
  /* v2: some steps, and the program works after each of them */
  function small(n = 1, then = () => {}) { const looks = []; for (let i = 0; i < n; i++) { const l = heap.step(STEP); parts.push(['stop', heap.stops.at(-1)]); looks.push(...l); work(); then(i); } return looks; }
  return { heap, steps, now, parts, step, stop, small, work, at, page, cart, come, leave, goods };
}

function v0() {
  const e = episode(0, 16), { heap, now, step, stop, work, at, page, cart, come, leave, goods } = e, P = 'v0-program', M = 'v0-mark', W = 'v0-sweep', shop = at(heap.alloc('shop'), { shop: true }); heap.root(shop); goods(shop, 4);
  page('Ana', 1); work(); step('Ana opens your book shop. The program makes a page for her, and hangs a text and a photo on it.', [P, 'self.slots.put(object)', 'put(object)']);
  leave('Ana'); work(); step('Ana closes the page. Her thread is cut, and the three objects fall to the floor.', [P, 'remove_one(&mut self.roots, h);', 'remove_one(&mut self.roots, h)'], { key: true });
  page('Ben', 2); leave('Ben'); work(); step('Ben comes and goes too. Nobody can use these objects any more, but they still take up memory.', [P, 'remove_one(&mut self.roots, h);', 'remove_one(&mut self.roots, h)']);
  const [c, b] = cart(3); heap.link(b, c); come('Cem', 3, c); work(); step('Cem puts a book into a cart. The cart points to the book, and the book points back to the cart.', [P, 'self.slots[from].refs.push(to);', 'refs.push(to)']);
  leave('Cem'); work(); step('Cem leaves. The cart and the book fall, but they still hold each other.', [P, 'remove_one(&mut self.roots, h);', 'remove_one(&mut self.roots, h)'], { key: true });
  page('Dia', 4); work(); now.run = false; step('Dia opens a page, and now the memory is full. The program has to stop and clean up.', [M, 'let mut todo', 'self.roots.clone()'], { sound: 'off' });

  let s = stop('collect'); s.paint('The collector starts at the ceiling, follows every thread, and paints what it finds.', [M, 'object.marked = true;', 'object.marked = true'], { gap: 170 });
  s.sweep('Both are gone. No thread led to them from the ceiling, so they got no paint.', [W, 'self.slots.delete(h);', 'self.slots.delete(h)'], { gap: 90, sound: 'hit', key: true, ask: { text: 'Now everything without paint goes. The cart and the book still hold each other. **What happens to them?**', options: [['Both stay', 2], ['One of them stays', 1], ['Both go', 0]], truth: [c, b].filter((o) => heap.at(o.h) === o).length } });
  work(); step(`The program goes on. It stood still for ${s.n} looks: 8 for the paint, and 16 for the places.`, [W, 'for h in 0..self.slots.len() {', '0..self.slots.len()'], { sound: 'yes' });
  now.places = 50; goods(shop, GOODS); work(); step(`Business is good. The shop has ${GOODS} goods now, and it needs all of them.`, [P, 'self.slots[from].refs.push(to);', 'refs.push(to)'], { key: true });
  page('Eli', 1); page('Fay', 2); leave('Eli'); leave('Fay'); work(); now.run = false; step('Eli and Fay come and go, and the memory is full again. The program stops.', [M, 'let mut todo', 'self.roots.clone()'], { sound: 'off' });
  s = stop('collect'); s.paint(`The collector looks at all ${GOODS} goods. Not one of them is garbage.`, [M, 'todo.extend(&object.refs);', 'todo.extend(&object.refs)'], { gap: 34 });
  s.sweep(`This stop took ${s.n} looks, to find ${s.gone} old objects.`, [W, 'for h in 0..self.slots.len() {', '0..self.slots.len()'], { gap: 28, sound: 'no', key: true });
  return { steps: e.steps, longest: s.n, end: { bad: true, say: '<b>The more the shop keeps, the longer everybody waits.</b> And most goods were looked at before.', go: 'Next: v1, young and old' } };
}

function v1() {
  const e = episode(1, 56), { heap, now, step, stop, work, at, page, cart, come, leave, goods } = e, S = 'v1-small', M = 'v1-mark', A = 'v1-age', K = 'v1-link', F = 'v1-full', shop = at(heap.alloc('shop'), { shop: true }), old = v0().longest; heap.root(shop); goods(shop, GOODS);
  page('Ana', 1); page('Ben', 2); work(); step(`The same shop with its ${GOODS} goods. But this collector knows how old everything is.`, [A, 'object.age += 1;', 'age']);
  leave('Ana'); work(); let s = stop('small'); s.paint('Ana leaves. A small collection looks at all young objects, and today that is everything.', [S, 'self.mark(todo, true);', 'mark(todo, true)'], { gap: 30 });
  s.sweep('Her page is gone. Everything else has survived once.', [A, 'object.age += 1;', 'object.age += 1'], { gap: 26, sound: 'hit' });
  leave('Ben'); page('Cem', 3); work(); s = stop('small'); s.paint('Ben leaves, Cem comes, and it looks at the same goods once more. For the last time.', [S, 'self.mark(todo, true);', 'mark(todo, true)'], { gap: 30 });
  s.sweep('What has survived twice turns to stone. It is old now, and small collections leave it alone.', [A, 'object.old = true;', 'object.old = true'], { gap: 26, sound: 'hit', key: true });
  page('Dia', 1); page('Eli', 2); leave('Dia'); leave('Eli'); work(); step('Dia and Eli come and go. Six new objects, and all six are garbage already.', null);
  s = stop('small'); s.whole(`The light does not go into the stones. This stop took ${s.n} looks. In v0 it was ${old}.`, [M, 'young_only && object.old', 'young_only && object.old'], { key: true });
  const [c, b] = cart(4); come('Fay', 4, c); work(); step('Fay puts a book into a new cart. Both are young, so both are glass.', [S, 'for h in take(&mut self.young) {', 'self.young']);
  heap.link(shop, c); leave('Fay'); at(c, { at: CART[0], pair: true, row: 0, col: 1 }); at(b, { at: CART[1], pair: true, row: 1, col: 1 }); work(); now.focus = c.id;
  const q = step('It stays. When a stone gets a thread to a young ball, link writes a note, and the collector reads the notes.', [K, 'self.remembered.insert(from);', 'remembered.insert(from)'], { key: true, ask: { text: 'Now the cart hangs on the shop only. The shop is stone, and the light does not go into stones. **What happens to the cart?**', options: [['It is deleted', 'gone'], ['It stays', 'stays']], truth: '' } });
  s = stop('small'); q.ask.truth = heap.at(c.h) === c ? 'stays' : 'gone'; now.focus = null; s.whole('The collector starts at the ceiling, and at the note. So it finds the cart and the book.', [S, 'todo.extend(&self.slots[h].refs);', 'self.slots[h].refs'], { gap: 200 });
  for (const i of [6, 7]) heap.unlink(shop, shop.goods[i]); work(); step('Ten goods are sold out, and two strings are cut. Now old stones lie on the floor.', null, { sound: 'hit' });
  page('Gus', 1); leave('Gus'); work(); heap.small(); e.parts.push(['stop', heap.stops.at(-1)]); page('Hal', 1); leave('Hal'); work(); heap.small(); e.parts.push(['stop', heap.stops.at(-1)]); work(); step('More visitors, more small collections. But they never look at the stones on the floor.', [M, 'young_only && object.old', 'young_only && object.old']);
  s = stop('full'); s.paint('Only a full collection finds them. It looks at everything, as in v0.', [F, 'self.mark(self.roots.clone(), false);', 'mark(self.roots.clone(), false)'], { gap: 34 });
  s.sweep(`The old stones are gone. But everybody stood still for ${s.n} looks.`, [F, 'self.slots.delete(h);', 'self.slots.delete(h)'], { gap: 28, sound: 'no', key: true });
  return { steps: e.steps, end: { bad: true, say: '<b>Most stops are short now.</b> But the long one always comes back.', go: 'Next: v2, a bit at a time' } };
}

function v2() {
  const e = episode(2, 60), { heap, now, step, small, work, at, page, cart, leave, goods } = e, T = 'v2-step', M = 'v2-mark', K = 'v2-link', N = 'v2-alloc', W = 'v2-sweep', shop = at(heap.alloc('shop'), { shop: true }), old = v0().longest, [c, b] = cart(1); heap.root(shop);
  at(c, { at: CART[0], pair: true, row: 0, col: 1 }); at(b, { at: CART[1], pair: true, row: 1, col: 1 }); heap.link(shop, c); goods(shop, GOODS); page('Ana', 2); leave('Ana'); const ben = page('Ben', 3); page('Dia', 4, 2); work();
  step(`The same shop, and the old page of Ana on the floor. This collector never takes more than ${STEP} looks at once.`, [T, 'while looks < n', 'looks < n']);
  let l = small(); step('Ten looks, and the program goes on. The next ten looks come after the next visitor.', [T, 'Mark => self.mark_next(),', 'mark_next()'], { looks: l, gap: 90, key: true });
  l = small(); step('Black is done. Grey is found, but its own threads still wait. White is not found yet.', [M, 'self.shade(to);', 'shade(to)'], { looks: l, gap: 90 });
  const photo = at(heap.alloc('photo'), { col: 3, row: 1, low: [.8, .64] }); heap.link(ben, photo); work(); step('Ben wants one more photo. New objects are born black, so this round leaves them alone.', [N, 'self.slots[h].color = Black;', 'color = Black']);
  heap.link(shop, b); heap.unlink(c, b); at(b, { at: MOVED, pair: true, row: 1, col: 1 }); now.focus = b.id; work();
  const q = step('It stays. link sees a black shop with a white book on it, and paints the book grey at once.', [K, 'self.shade(to);', 'shade(to)'], { key: true, ask: { text: 'The shop is black, so nobody looks at it again. Now the white book moves from the grey cart to the shop. **What happens to the book?**', options: [['It is deleted', 'gone'], ['It stays', 'stays']], truth: '' } });
  now.focus = null; l = []; while (heap.phase === 'mark') l.push(...small()); step('Ten looks, some work, ten looks, some work. Bit by bit, all that hangs gets its paint.', [T, 'looks += 1;', 'looks += 1'], { looks: l, gap: 40 });
  l = small(); step('No grey ball is left, so what is white now is garbage. It goes, and the others lose their paint.', [W, 'Some(White) => self.slots.delete(h),', 'self.slots.delete(h)'], { looks: l, gap: 90, sound: 'hit', key: true });
  leave('Dia'); work(); step('Dia leaves now. This round has passed her page already, so it lies there until the next one.', null);
  l = []; while (heap.phase !== 'idle') l.push(...small()); step(`The round is over. No stop took more than ${Math.max(...heap.stops)} looks. In v0 it was ${old} in one go.`, [W, 'Some(_) => self.slots[h].color = White,', 'color = White'], { looks: l, gap: 26, sound: 'yes', key: true });
  q.ask.truth = heap.at(b.h) === b ? 'stays' : 'gone';
  return { steps: e.steps, end: { say: '<b>No long stop any more.</b> The price: a check at every new thread, and some garbage stays a round longer.', go: null } };
}
export const stories = [v0, v1, v2];
