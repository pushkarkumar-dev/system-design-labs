/* The shop under traffic, for "Break it" and the missions. The heap is the one of heap.js: what gets paint, what goes and
   how many looks a stop takes comes out of it. One look takes LOOK milliseconds on the clock of the visitor: a setting, so
   that it can be seen. Visitors come, leave three objects behind each, and some leave a cart that hangs on the shop for a while. */
import { createHeap } from './heap.js';
import { picture } from './room.js';
import { LEGEND } from './story.js';

export const LOOK = 7, STRINGS = 16, COLUMNS = 6, CARTS = 3;          // ms for one look, strings of goods, visitors at the same time, carts at the same time
const WORK = 40, STAY = 820, YOUNG = 54, GROW = 1.35, NEW = 10, CROWD = 30;   // ms for one thing the program does, ms a visitor stays, young objects before a small collection, how much the old ones may grow before a full one, new goods at once, people in a rush
const SPAN = 14000 / LOOK, WAIT = 13000, REMEMBER = 13;               // looks on the tape, ms before an attack is over in any case, seconds a result stays
const some = (n, one, many = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`, range = (n) => Array.from({ length: n }, (_, i) => i);
/* where things hang and lie, on a laptop and on a phone */
const WIDE = { size: [14, 7.4], shop: [3.3, 2.18, .42], string: [.38, .385, 2.98, .275, .13], cart: [6.72, .36, 2.98, .19, .13], col: [8.45, 1.02], page: [2.2, .22], part: [2.92, .26, .15], line: [7.75, .44], pile: { good: [.42, .29, 20], cart: [6.6, .29, 4], col: [-.31, .31, 3] }, heap: 1.75, room: { top: .9, thick: .46, floor: 5.42, base: .46 }, tape: { x: .15, y: 6.5, w: 13.7, h: .3 } };
const NARROW = { size: [8, 5.3], shop: [1.8, 1.86, .38], string: [.17, .215, 2.42, .225, .098], cart: [3.68, .22, 2.42, .13, .098], col: [4.86, .57], page: [1.88, .17], part: [2.4, .15, .105], line: [4.4, .36], pile: { good: [.17, .215, 16], cart: [3.62, .21, 3], col: [-.2, .2, 3] }, heap: 1.25, room: { top: .8, thick: .42, floor: 4.02, base: .44 }, tape: { x: 1, y: 4.92, w: 6.85, h: .2, left: true } };

/* how: what a mission changed in the code (see createHeap). same: the machine before the version switch was moved */
export function createLive({ version = 0, goods = 40, visitors = 4, looks = 12, how = {}, same = null, random = Math.random } = {}) {
  const live = { version, goods, visitors, looks, result: null }; let heap = createHeap({ version, ...how }), size = Math.round(goods);
  let shop = null, strings = range(STRINGS).map(() => []), carts = [], here = [], queue = [], orders = [];                  // the program: goods, carts, visitors, who waits, what was ordered from outside
  let t = 0, next = 200, ready = 0, calm = 0, keys = same?.keys || 0, order = 0, stop = null, served = false, limit = 1e9, parts = same?.parts || [], fresh = false;
  let harm = null, asked = null, shown = 0, armed = false, late = 0, lost = [], events = [];

  /* ---------- the program: every object also knows by itself what it points to (`to`), so that a mistake of the collector shows ---------- */
  const make = (name, place) => heap.alloc(name, { place, to: [], key: 'o' + keys++ }), link = (a, b) => { heap.link(a, b); a.to.push(b); }, unlink = (a, b) => { heap.unlink(a, b); const i = a.to.indexOf(b); if (i >= 0) a.to.splice(i, 1); };
  const there = (o) => heap.at(o.h) === o, stock = () => strings.reduce((n, s) => n + s.length, 0), places = () => Math.ceil((2 * (size + 24) + 30) / 10) * 10, room = (n) => heap.count() + n <= places(), old = () => heap.count() - heap.young.length;
  const by = (f) => range(STRINGS).sort((a, b) => f(strings[a].length, strings[b].length) || a - b), hang = (s) => { const list = strings[s], g = make('goods', { s }); link(list.at(-1) || shop, g); list.push(g); }, cut = (s, j) => { const gone = strings[s].splice(j); if (gone.length) unlink(strings[s].at(-1) || shop, gone[0]); return gone; };
  /* the shop keeps as many goods as the control says */
  function refill() { while (stock() < size) hang(by((a, b) => a - b)[0]); while (stock() > size) { const s = by((a, b) => b - a)[0]; cut(s, strings[s].length - 1); } }
  function serve(p) {
    const col = range(COLUMNS).find((c) => !here.some((q) => q.col === c)), page = make('page', { col, part: 0 }); heap.root(page); for (const side of [-1, 1]) link(page, make(side < 0 ? 'text' : 'photo', { col, part: side })); here.push({ ...p, col, page, until: t + STAY * (.7 + random() * .6) });
    if (random() < .3 && carts.length < CARTS) { const at = range(CARTS).find((i) => !carts.some((c) => c.at === i)), cart = make('cart', { cart: at, part: 0 }); link(shop, cart); link(cart, make('book', { cart: at, part: 1 })); carts.push({ at, cart, until: t + 5200 + random() * 4200 }); }
  }
  /* one string gives its lower half to the end of another. In v2 the hand waits for the moment when that is dangerous */
  function move() {
    if (version === 2 && heap.phase !== 'mark') return false; const half = (s) => Math.max(1, Math.floor(strings[s].length / 2)), white = (s) => version !== 2 || (strings[s][half(s)].color === 0 && strings[s][half(s) - 1].color < 1), black = (s) => version !== 2 || strings[s].at(-1).color === 1;
    const a = range(STRINGS).find((s) => strings[s].length > 1 && white(s)); if (a === undefined) return false; const b = by((x, y) => x - y).find((s) => s !== a && strings[s].length && black(s) && strings[s].length + strings[a].length - half(a) < 13); if (b === undefined) return false;
    const list = strings[a].splice(half(a)), from = strings[a].at(-1); link(strings[b].at(-1), list[0]); unlink(from, list[0]); strings[b].push(...list); for (const g of list) g.place = { s: b }; harm.moved = list; harm.seen = 0; events.push(['step', .5]); return true;
  }

  /* ---------- what hangs, what lies on the floor, what is missing ---------- */
  let hangs = new Set(), lies = new Map();
  function look() {
    hangs = heap.held(); const piles = new Map(); for (const o of heap.all()) { if (hangs.has(o)) { o.fell = undefined; continue; } o.fell ??= order++; const p = o.place, pile = p.s !== undefined ? 'good' : p.cart !== undefined ? 'cart' : 'col' + p.col; if (!piles.has(pile)) piles.set(pile, []); piles.get(pile).push(o); }
    lies = new Map(); for (const [pile, l] of piles) l.sort((a, b) => a.fell - b.fell).forEach((o, i) => lies.set(o, [pile, i, l.length]));
    /* what the program still holds, by its own knowledge, and what the collector has deleted of that */
    const seen = new Set(), todo = [shop, ...here.map((p) => p.page)]; while (todo.length) { const o = todo.pop(); if (seen.has(o)) continue; seen.add(o); if (!there(o) && !lost.includes(o)) { if (!lost.length) events.push(['off']); lost.push(o); } todo.push(...o.to); }
  }

  /* ---------- the collector ---------- */
  function begin(kind, run) { const was = scene(), l = run().filter((x) => x.what !== 'root'); if (!l.length) return; stop = { kind, n: l.length, t: 0, looks: l, was, quick: kind === 'step' }; fresh = true; if (harm) harm.longest = Math.max(harm.longest, l.length); look(); }
  const finish = () => { const l = []; do l.push(...heap.step(1e6)); while (heap.phase !== 'idle'); return l; };
  /* the memory is full: there is no place for what the program wants to make next */
  const full = () => (version === 0 ? begin('all', heap.collect) : version === 1 ? begin('full', heap.full) : begin('rest', finish));
  /* before the memory is full: v0 does nothing, v1 cleans up among the young ones, v2 takes one step after each visitor */
  function collect() { if (version === 1 && old() >= limit && t > calm) begin('full', heap.full); else if (version === 1 && heap.young.length >= YOUNG) begin('small', heap.small); else if (version === 2 && served) begin('step', () => heap.step(Math.round(live.looks))); }
  function done() { const { kind, n } = stop; stop = null; parts.at(-1)[1] = n; calm = t + 1000; if (kind === 'full') limit = old() * GROW; if (harm && (kind !== 'step' || heap.phase === 'idle')) harm.seen++; events.push(kind === 'step' ? ['soft', .12] : ['step', .35]); }

  /* ---------- the clock ---------- */
  function tape(kind, n) { if (parts.at(-1)?.[0] === kind && !fresh) parts.at(-1)[1] += n; else parts.push([kind, n]); fresh = false; let sum = parts.reduce((s, p) => s + p[1], 0); while (parts.length > 2 && sum - parts[0][1] > SPAN + 60) sum -= parts.shift()[1]; }
  function step(ms) {
    t += ms; while (t > next) { next += -Math.log(1 - random() * .96) * 1000 / live.visitors; if (queue.length < 60) queue.push({ k: 'p' + keys++ }); }
    if (stop) { stop.t += ms; tape('stop', ms / LOOK); if (stop.t >= stop.n * LOOK) done(); return; } tape('work', ms / LOOK); if (t < ready) return;
    /* the program does one thing after the other: what was ordered from outside, a cart that is paid, somebody leaves, somebody comes */
    const due = orders.findIndex((o) => t >= (o.at || 0)), paid = carts.find((c) => t > c.until), gone = here.find((p) => t > p.until), free = queue.length && here.length < COLUMNS; served = false;
    if (due >= 0 ? !room(orders[due].needs || 0) : !paid && !gone && free && !room(5)) { full(); return; }
    if (due >= 0) orders.splice(due, 1)[0].fn(); else if (paid) { carts.splice(carts.indexOf(paid), 1); unlink(shop, paid.cart); } else if (gone) { here.splice(here.indexOf(gone), 1); heap.drop(gone.page); } else if (free) { serve(queue.shift()); served = true; } else return;
    ready = t + WORK; if (armed && move()) armed = false; look(); collect();
  }

  /* ---------- breaking it ---------- */
  const start = (id, more = {}) => { harm = { id, t, longest: 0, seen: 0, ...more }; live.result = asked = null; late = 0; }, note = (...e) => events.push(e), first = (fn, more = {}) => orders.unshift({ fn, ...more });
  live.stock = () => { const s = by((a, b) => a - b).slice(0, 2); start('stock', { left: NEW }); const bring = (n, then = null) => { for (const i of range(n)) orders.push({ at: t + i * 360, needs: 1, fn: () => { hang(s[i % 2]); harm.left--; harm.seen = 0; note('step', .25); if (i === n - 1) harm.rest = then; } }); };
    /* in the mission a full collection comes first (later it would hide the mistake), and half of the goods come after a small one, so that young ones hang on older ones */
    if (how.remember === false) { first(() => begin('full', heap.full)); bring(NEW / 2, () => bring(NEW / 2)); } else bring(NEW); };
  live.cut = (at = null) => { const list = at ? [at] : by((a, b) => b - a).slice(0, 5).map((s) => [s, 0]); start('cut'); first(() => { harm.fell = list.flatMap(([s, j]) => cut(s, j)); note('off'); orders.push({ at: t + 900, needs: harm.fell.length, fn: refill }); }); };
  live.rush = () => { start('rush'); for (const _ of range(CROWD)) queue.push({ k: 'p' + keys++, rush: true }); note('step', .6); };
  live.move = () => { start('move'); if (version === 2) armed = true; else first(move); };
  function over(dt) {
    if (!harm || stop) return; if (harm.rest && harm.seen) { const more = harm.rest; harm.rest = null; return more(); } const h = harm, crowd = queue.some((p) => p.rush) || here.some((p) => p.rush); if (lost.length) { if ((late += dt) > 1.6) end(); return; }
    if (h.id === 'stock' ? !h.left && h.seen >= (version === 1 ? 3 : 1) : h.id === 'cut' ? h.fell && !h.fell.some(there) : h.id === 'rush' ? !crowd && h.seen : h.moved && h.seen) end(); else if (t - h.t > WAIT) end();
  }
  function end() {
    const h = harm; harm = null; armed = false; shown = 0; live.result = { harm: h.id, longest: h.longest, broken: lost.length, left: h.fell ? h.fell.filter(there).length : 0, waiting: queue.length, looks: live.looks }; if (asked !== null) { asked = asked === (h.longest < 30 ? 0 : h.longest <= 100 ? 1 : 2) ? 'Right.' : 'Not this time.'; note(asked === 'Right.' ? 'yes' : 'no'); }
    note('result', live.result); if (!lost.length) orders.push({ at: t + 1500, fn: resize });
  }
  const find = (what) => { for (const s of range(STRINGS)) { const j = strings[s].findIndex((g) => 'cut:' + g.key === what); if (j >= 0) return [s, j]; } return null; };
  live.can = (what) => !!find(what); live.press = (what) => { const at = find(what); if (at && harm) first(() => { cut(...at); }); else if (at) live.cut(at); };

  live.tick = (dt) => { shown += dt; if (live.result && shown > REMEMBER) { live.result = null; asked = null; } for (let ms = dt * 1000; ms > .01; ms -= LOOK) step(Math.min(ms, LOOK)); over(dt); };
  live.events = () => { const l = events; events = []; return l; };
  live.meters = () => { const used = stop && !stop.quick ? stop.was.objects.length : heap.count(), l = Math.round(parts.reduce((m, [kind, n]) => (kind === 'stop' ? Math.max(m, n) : m), 0)); return [[`${used} of ${places()}`, used >= places() * .95], [l ? some(l, 'look') : 'none yet', l > 100], [String(queue.length), queue.length > 9]]; };
  Object.defineProperties(live, { busy: { get: () => !!harm }, keys: { get: () => keys }, parts: { get: () => parts }, lost: { get: () => lost }, stop: { get: () => stop }, heap: { get: () => heap } });

  /* ---------- the picture ---------- */
  /* the memory as it is now. A stop keeps the one from before it: the heap is done at once, and the light still has to run */
  function scene() { return { objects: heap.all().map((o) => ({ o, key: o.key, paint: version === 2 ? o.color : 0, old: o.old, age: o.age, note: heap.notes.has(o.h), lies: lies.get(o), to: o.refs.map((h) => heap.at(h)?.key ?? null) })), people: here.map((p) => ({ ...p })), cells: heap.slots.map((o) => o && o.key) }; }
  live.view = ({ narrow }) => {
    const L = narrow ? NARROW : WIDE, still = !!stop && !stop.quick, state = still ? stop.was : scene(), i = still ? stop.t / LOOK : 0, paint = new Map(), swept = new Set(), ceiling = L.room.top + L.room.thick, now = still ? stop.looks[Math.min(stop.n - 1, Math.floor(i))] : null;
    if (still) stop.looks.forEach((l, n) => { if (n > i) return; if (l.what === 'mark') { paint.set(l.o, 1); for (const f of l.found || []) if (!paint.has(f)) paint.set(f, .5); } else if (l.what === 'sweep' && l.o) { paint.set(l.o, -1); if (l.gone) swept.add(l.o); } });
    const rows = Math.max(2, ...strings.map((l) => l.length)), dy = Math.min(L.string[3], (L.room.floor - .72 - L.string[2]) / (rows - 1)), row = new Map(), where = new Map(); strings.forEach((l, s) => l.forEach((g, j) => row.set(g, [s, j])));
    const place = ({ o, lies: on }) => {
      const p = o.place, r = o === shop ? L.shop[2] : p.s !== undefined ? L.string[4] : p.cart !== undefined ? L.cart[p.part ? 4 : 3] : p.part ? L.part[2] : L.page[1]; if (o === shop) return [L.shop[0], L.shop[1], r];
      if (on) { const [pile, n, all] = on, col = pile.startsWith('col'), [x, dx, per] = L.pile[col ? 'col' : pile], level = Math.floor(n / per); return [x + (col ? L.col[0] + pile.slice(3) * L.col[1] : 0) + (n % per) * dx + (level % 2) * dx * .5, L.room.floor - Math.max(r, L.string[4]) - level * Math.min(dx * .86, L.heap / Math.ceil(all / per)), r]; }
      if (p.s !== undefined) { const [s, j] = row.get(o) || [p.s, 2]; return [L.string[0] + s * L.string[1], L.string[2] + j * dy, r]; } return p.cart !== undefined ? [L.cart[0] + p.cart * L.cart[1], L.cart[2] + p.part * (L.cart[3] + L.cart[4] + .1), r] : [L.col[0] + p.col * L.col[1] + p.part * L.part[1], p.part ? L.part[0] : L.page[0], r];
    };
    const list = state.objects.filter((q) => !swept.has(q.o)), names = new Set(list.map((q) => q.key)), balls = list.map((q) => { const [x, y, r] = place(q), mine = q.o.place, p = paint.get(q.o), after = p === -1 ? q.o : q; where.set(q.key, [x, y]); return { k: q.key, x, y, r, paint: p === undefined ? q.paint : Math.max(0, p), old: after.old, age: after.age, text: q.o === shop ? 'shop' : undefined, note: q.note && !q.lies, fall: !!q.lies, enter: 'drop', sway: q.lies ? null : [mine.s ?? mine.col ?? mine.cart ?? 0, .35], press: mine.s !== undefined && !q.lies ? 'cut:' + q.key : undefined }; });
    const threads = [{ from: [L.shop[0], ceiling], to: shop.key }], big = narrow ? .72 : .8, people = state.people.map((p) => ({ k: p.k, x: L.col[0] + p.col * L.col[1], size: big })); for (const p of state.people) if (names.has(p.page.key)) threads.push({ from: [L.col[0] + p.col * L.col[1], ceiling], to: p.page.key });
    /* a thread whose ball was deleted by mistake ends in the air, and later at whoever got the place. On the floor that is no mistake, and nobody looks */
    for (const q of list) q.to.forEach((to, n) => { const mine = q.o.to[n], bad = !!mine && mine.key !== to; if (q.lies && bad) return; if (to && names.has(to)) threads.push({ from: q.key, to, bad }); else if (!q.lies && !still && mine && !there(mine)) { const [x, y] = where.get(q.key); threads.push({ from: q.key, to: [x, y + dy * 1.1], bad: true, name: q.key + ' ' + n }); } });
    /* who waits stands in a line, from right to left */
    const line = Math.floor((L.line[0] - (narrow ? .3 : version ? 4.1 : .5)) / L.line[1]); queue.slice(0, line).forEach((p, n) => people.push({ k: p.k, x: L.line[0] - n * L.line[1], size: big, dim: true }));
    return picture({ size: L.size, quick: true, balls, threads, people, room: { ...L.room, legend: narrow ? null : LEGEND[version], run: !still, state: still ? 'stands still' : 'works', used: list.length, places: places(), cells: state.cells, sweep: now?.what === 'sweep' ? [[now.h, 0]] : null }, tape: { ...L.tape, span: SPAN, parts, least: 24, name: narrow ? 'Time' : 'The last 14 seconds', key: true } });
  };

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  const DOES = { stock: 'New goods arrive one by one. **Each of them hangs on the one before.**', cut: 'The strings are cut in a moment.', rush: 'Thirty people come in at once.', move: 'The end of one string hangs on another string now.' };
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const is = (text, ...acts) => ({ text, acts });
    if (lost.length && !live.result) return { text: '**Something is gone that was still in use.** Its thread ends in the air, or at a stranger.', bad: true, acts: [] };
    if (harm) {
      const seen = stop && !stop.quick && (asked !== null || !guessing || task) && harm.fell && version === 1 ? (stop.kind === 'small' ? '**A small collection.** It does not look at stones, so the ones on the floor stay.' : '**A full collection.** Now it looks at the stones too, and the ones on the floor go.') : null; if (seen) return is(seen);
      const text = armed ? 'The hand waits until the collector is in the middle of its painting.' : harm.fell ? `${some(harm.fell.length, 'ball lies', 'balls lie')} on the floor, and nobody holds ${harm.fell.length === 1 ? 'it' : 'them'} any more.` : DOES[harm.id];
      if (!guessing || asked !== null || task) return is(text); const say = (i) => () => { asked = i; }; return { text: `${text} **How long will the longest stop be?**`, ask: true, acts: [['Under 30 looks', say(0)], ['30 to 100', say(1)], ['Over 100', say(2)]] };
    }
    if (live.result) { const v = verdict(live.result, version); return { text: (asked ? `**${asked}** ` : '') + v.text, bad: v.bad, acts: v.go !== undefined && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [] }; }
    if (stop && !stop.quick) return is(stop.kind === 'small' ? '**A small collection.** It looks at the young balls, and at the notes.' : stop.kind === 'rest' ? '**The memory was full before the round was over.** Now it has to finish in one go. More looks in each step would help.' : `**The program stands still.** The collector looks at all that hangs, and then at ${places()} places.`);
    if (version === 0) return is('Every visitor leaves three balls on the floor. **When the memory is full, the program stops.** Press a ball to cut its thread.');
    return is(version === 1 ? 'Small collections look at the young balls only. The stones wait for a full one, **and then everybody waits.**' : `After every visitor the collector takes ${Math.round(live.looks)} looks. **No long stop, but it never rests.**`);
  };

  /* ---------- the same shop in a memory of its own: for another version, and when the shop changes its size ---------- */
  live.inside = () => ({ all: heap.all(), hangs, shop, strings, t, next, order, queue, here, carts });
  function take(s, floor) {
    const map = new Map(); heap = createHeap({ version, ...how }); for (const o of s.all) if (floor || s.hangs.has(o)) { const q = heap.alloc(o.name, { place: o.place, to: [], key: o.key, fell: o.fell }); map.set(o, q); if (version === 1 && (o.old || o === s.shop || o.name === 'goods')) heap.settle(q); } for (const [o, q] of map) for (const to of o.to) if (map.has(to)) link(q, map.get(to));
    shop = map.get(s.shop); heap.root(shop); strings = s.strings.map((l) => l.filter((g) => map.has(g)).map((g) => map.get(g))); ({ t, next, order } = s); queue = s.queue.map((p) => ({ k: p.k })); here = s.here.filter((p) => map.has(p.page)).map((p) => ({ ...p, page: map.get(p.page), rush: false })); for (const p of here) heap.root(p.page); carts = s.carts.filter((c) => map.has(c.cart)).map((c) => ({ ...c, cart: map.get(c.cart) })); stop = null; limit = old() * GROW; look();
  }
  function resize() { const other = size !== Math.round(live.goods); size = Math.round(live.goods); refill(); if (other) { look(); take(live.inside(), false); } }
  live.changed = (id) => { if (id === 'goods' && !harm) resize(); };
  if (same) { take(same.inside(), true); refill(); look(); } else { shop = make('shop', {}); heap.root(shop); refill(); if (version === 1) for (const o of heap.all()) heap.settle(o); limit = old() * GROW; look(); } return live;
}

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => (r.broken ? ['lost', true, some(r.broken, 'object lost', 'objects lost')] : [String(r.longest), r.longest > 100, `longest stop: ${some(r.longest, 'look')}`]);

/* what happened, in words: { text, bad, go } */
export function verdict(r, version) {
  if (r.broken) return { text: `**${some(r.broken, 'object is', 'objects are')} gone, and the shop still needed ${r.broken === 1 ? 'it' : 'them'}.** The collector did not find the way.`, bad: true };
  const n = `**The longest stop took ${some(r.longest, 'look')}.**`; if (r.left) return { text: `${n} But ${some(r.left, 'ball lies', 'balls lie')} on the floor still.`, bad: true };
  if (version === 0) return { text: `${n} ${r.harm === 'cut' ? 'The balls on the floor are gone, but all the others were looked at too.' : r.harm === 'rush' ? 'The crowd filled the memory, and then it had to wait.' : 'v0 looks at everything, whatever has changed.'}`, bad: true, go: 1 };
  if (version === 1) return r.longest > 100 ? { text: `${n} ${r.harm === 'cut' ? 'The balls were old, so only a full collection could find them.' : 'A full collection came in between.'}`, bad: true, go: 2 } : { text: `${n} The stones were not looked at.` };
  if (r.longest > 100) return { text: `${n} The memory was full before the round was over. Give it more looks in each step.`, bad: true };
  return r.looks > 18 && r.waiting > 12 ? { text: `${n} But so many steps leave little time for the program. ${some(r.waiting, 'person is', 'people are')} waiting.`, bad: true } : { text: `${n} ${r.harm === 'cut' ? 'The balls lay there for a while, and nobody had to wait for them.' : 'Nobody has noticed the collector.'}` };
}
