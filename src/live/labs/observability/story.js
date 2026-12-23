/* The four episodes of the page, one for each version. It is always the same day in the shop: Fay buys a cake, Gus buys
   wine, 98 people buy bread. The shop is real (watch.js), so every number, and what a search finds, comes out of it. */
import { SERVICES, createVersion, ids, own, sell, slowest } from './watch.js';
import { CALL, TINT, column, ms, scene, some } from './picture.js';

export const PEOPLE = ['Ana', 'Ben', 'Cem', 'Dia', 'Eli', 'Hal', 'Ida', 'Jon', 'Kim', 'Lea', 'Max', 'Nia', 'Oli', 'Pia', 'Raj', 'Sue', 'Tom', 'Una', 'Vic', 'Zoe'];
const all = (fn) => Object.fromEntries(SERVICES.map((s) => [s, fn(s)])), BUSY = all(() => 1);
/* a light on its way down to stock, and back up. Each stretch takes `t` ms */
export const down = (who, wait = 0, text, t = 430) => [[who, 'gateway'], ['gateway', 'orders'], ['orders', 'stock']].map(([from, to], i) => ({ k: `${who}-d${i}`, from, to, ms: t, wait: wait + i * t, text }));
export const up = (who, wait = 0, text, t = 380) => [['stock', 'orders'], ['orders', 'gateway'], ['gateway', who]].map(([from, to], i) => ({ k: `${who}-u${i}`, from, to, ms: t, wait: wait + i * t, tone: 'back', text }));
const crowd = (n) => Array.from({ length: n }, (_, i) => [...down('crowd', i * 170, undefined, 300), ...up('crowd', 900 + i * 170, undefined, 300)].map((s) => ({ ...s, k: s.k + i }))).flat();
/* a line as a card. Whoever has a name keeps the colour */
export const card = (r, k, more) => { const who = r.customer.toLowerCase(), name = r.customer ? CALL[who] || r.customer : 'no name'; return { k, text: name, slow: r.ms > 1000 && ms(r.ms), short: r.customer ? name : '?', sub: ms(r.ms), tone: r.customer ? TINT[who] ?? 0 : 'plain', ...more }; };

/* one episode: `now` is what stays on the picture, step() writes down a sentence, a line of code and the picture */
function episode(version) {
  const v = createVersion(version, { newID: ids(4) }), steps = [], now = { fay: {}, act: {} }; let time = 0;
  const step = (say, at, extra = {}) => { const { ask, sound = 'step', key = false, ...once } = extra; steps.push({ say, at, view: scene({ ...now, ...once }), ask, sound, key }); };
  const buy = (customer, item, n, gap = 5000) => sell(v, { customer, item, n, time: time += gap });
  return { v, steps, now, step, buy, bread: (from, to) => { for (let i = from; i < to; i++) buy(PEOPLE[i % 20], 'bread'); } };
}

function v0() {
  const { v, steps, now, step, buy, bread } = episode(0), dial = () => ({ mean: all(v.mean) }), D = 'v0-done';
  step('Fay wants a cake. She presses Buy, and waits.', ['watch', 'Time:', 'clock.Now()'], { fay: { focus: true, busy: true }, sends: down('fay', 200).slice(0, 1), act: { gateway: 1 }, watch: { ms: 0 } });
  step('The gateway asks orders, and orders asks stock.', ['watch', 'next.ServeHTTP', 'next.ServeHTTP('], { fay: { busy: true }, sends: down('fay').slice(1).map((s) => ({ ...s, wait: s.wait - 430 })), act: BUSY, watch: { ms: 3 } });
  step('One second. Two seconds. All three are busy, and nobody can tell why.', ['watch', 'next.ServeHTTP', 'next.ServeHTTP('], { fay: { busy: true }, act: BUSY, ring: BUSY, watch: { ms: 1999 }, sound: 'ride' });
  buy('fay', 'cake'); now.fay = { tag: ['2,000 ms', 'plain'] };
  step('The cake comes. Fay had to wait for 2,000 ms.', ['finish', 'r.Ms = ms(', 'r.Ms'], { sends: up('fay'), watch: { ms: 2000, over: true }, key: true, sound: 'yes' });
  now.dial = dial(); now.keep = '6 numbers';
  step('Every service counts its requests, and adds up their time. The pointer shows the average.', [D, 'a.total[r.Service]', 'a.total[r.Service] += r.Ms'], { key: true });
  buy('gus', 'wine'); now.gus = { tag: ['2,000 ms', 'plain'] }; now.dial = dial();
  step('Gus buys wine, and he waits for two seconds too.', [D, 'a.count[r.Service]', 'a.count[r.Service]++'], { gus: { ...now.gus, busy: true }, sends: [...down('gus'), ...up('gus', 1300)] });
  bread(0, 98); now.dial = { ...dial(), wait: .75 }; now.crowd = {};
  step(`The average says ${ms(v.mean('gateway'))}. All pointers slide back to where everything looks fine.`, ['v0-mean', 'return a.total', 'a.total[service] / count'], { crowd: { flow: 1 }, sends: crowd(6), key: true, sound: 'no', ask: { text: 'Now 98 people buy bread, and each of them waits 10 ms. **What does the average say then?**', options: [['About 2,000 ms', 2000], ['About 1,000 ms', 1000], ['About 50 ms', 50]], truth: Math.round(v.mean('gateway')) } });
  step(`And nobody waited ${ms(v.mean('gateway'))}. 98 people waited 10 ms, and two waited 2,000.`, ['v0-mean', 'return a.total', 'a.total[service] / count'], { marks: [{ k: 'm1', to: column(10), row: 0, side: 'bottom', text: '98 people', wide: true }, { k: 'm2', to: column(v.mean('gateway')), row: 0, side: 'bottom', text: 'nobody', tone: 'bad', wide: true }, { k: 'm3', to: column(2000), row: 0, side: 'bottom', text: 'Fay and Gus', tone: 'gold' }], sound: 'soft' });
  return { steps, end: { bad: true, say: '<b>The average hid them both.</b> Do not mix everybody into one number.', go: 'Next: v1, twelve bars' } };
}

function v1() {
  const { v, steps, now, step, buy, bread } = episode(1), C = 'v1-count', bars = (half = 40) => ({ count: all(v.bars), half }), rise = (was, when) => ({ bars: { ...now.bars, was: was.count, when } }), RIDE = { gateway: 560, orders: 560, stock: 560 }, CROWD = { stock: 760, orders: 900, gateway: 1040 }; let old;
  now.bars = bars(); step('Fay wants her cake again. This time every service has twelve bars, from fast to slow.', ['v1-place', 'for i, border', 'h.borders'], { fay: { busy: true }, sends: down('fay', 200), act: BUSY });
  buy('fay', 'cake'); now.fay = { tag: ['2,000 ms', 'plain'] }; old = now.bars; now.bars = bars();
  step('She waits for 2,000 ms. That raises the bar for 1 to 2.5 seconds by one, in all three.', [C, 'row[i]++', 'row[i]++'], { sends: SERVICES.map((s) => ({ k: 'to-' + s, from: s, to: `b-${s}-8`, ms: 700, tone: 'back' })), ...rise(old, RIDE), key: true });
  buy('gus', 'wine'); now.gus = { tag: ['2,000 ms', 'plain'] }; old = now.bars; now.bars = bars();
  step('Gus buys wine, and waits as long. The bar of the gateway says 2 now.', [C, 'i := h.place', 'h.place(r.Ms)'], { gus: { ...now.gus, busy: true }, sends: ['gateway', 'orders', 'stock'].map((s) => ({ k: 'to-' + s, from: s, to: `b-${s}-${s === 'stock' ? 1 : 8}`, ms: 700, tone: 'back' })), ...rise(old, RIDE) });
  bread(0, 98); old = now.bars; now.bars = bars(); now.crowd = {};
  step('Then 98 people buy bread. They are quick, so they all go to the left.', ['v1-place', 'if ms <= border', 'ms <= border'], { crowd: { flow: 1 }, sends: crowd(6), ...rise(old, CROWD), key: true });
  step('Two blocks stand alone, far to the right. Nothing washes them away.', [C, 'row[i]++', 'row[i]++'], { bars: { ...now.bars, mark: 'gateway' }, key: true, sound: 'hit' });
  v.numbers(); const before = v.numbers(); buy('Ana', 'bread', 1e6); old = now.bars; now.bars = bars(); now.keep = `${v.numbers()} numbers`;
  step(`Still ${v.numbers()}. The bars get higher, but there are never more of them.`, [C, 'make([]int', 'len(h.borders)+1'], { crowd: { flow: 1 }, sends: crowd(8), ...rise(old, CROWD), key: true, ask: { text: 'Now a million more people buy bread. **How many numbers does v1 keep for them?**', options: [[String(before), before], ['3,000', 3000], ['3 million', 3e6]], truth: v.numbers() } });
  step('Somebody waited. But who was it? The blocks are grey, and their names are gone.', [C, 'who := Labels', 'Labels{r.Service, r.Status}'], { bars: { ...now.bars, mark: 'gateway' }, marks: [{ k: 'who', to: 'b-gateway-8', side: 'right', text: 'who?', tone: 'bad' }], sound: 'no' });
  return { steps, end: { say: '<b>Now you know that somebody waited.</b> You do not know who it was.', go: 'Next: v2, a line for each' } };
}

function v2() {
  const { v, steps, now, step, buy, bread } = episode(2), W = 'v2-done', F = 'v2-find', far = 9;
  const show = (l) => Object.fromEntries(SERVICES.map((s) => [s, l.filter((r) => r.service === s)])), shelf = () => all((s) => some(v.find((r) => r.service === s).length, 'line')), lines = (list) => all((s) => list[s].map((r) => card(r, `${r.service}-${r.time - r.time % 5000}`)));
  const latest = () => all((s) => v.find((r) => r.service === s).slice(-6).reverse());
  now.fay = null; now.crowd = {}; buy('Ana', 'bread'); now.lines = lines(latest()); now.shelf = shelf();
  step('Ana buys bread. This time every service writes a line about it.', [W, 'l.out.Write', 'l.out.Write('], { crowd: { flow: 1 }, sends: down('crowd') });
  step('Stock has no name for it. Orders told it what to fetch, and not for whom.', ['orders', 's.ask(', '{"item": {item}}'], { lines: { ...now.lines, stock: now.lines.stock.map((c) => ({ ...c, focus: true })) }, key: true });
  buy('fay', 'cake'); buy('gus', 'wine', 1, -20); bread(1, 98); const hers = v.find((r) => r.customer === 'fay').reverse(), his = v.find((r) => r.customer === 'gus').reverse(), slow = v.find((r) => r.service === 'stock' && r.ms > 1000);
  const hide = (l, tag, slot) => l.map((r) => ({ ...card(r, `${tag}-${r.service}`), slot, service: r.service })), put = (base, ...extra) => all((s) => [...base[s], ...extra.flat().filter((c) => c.service === s)]);
  now.shelf = shelf(); now.fay = {}; now.gus = {}; now.lines = put(lines(latest()), hide(hers, 'fay', far), hide(his, 'gus', far + 1), hide(slow, 'lost', far));
  step('Fay buys a cake, and at the same moment Gus buys wine. 97 more people take bread.', [W, 'l.lines = append', 'append(l.lines, r)'], { crowd: { flow: 1 }, sends: crowd(6) });
  const none = all(() => []), found = (a, b, c) => put(none, hide(hers, 'fay', a), hide(his, 'gus', b), hide(slow, 'lost', c)), who = { fay: { tag: ['2 seconds!', 'plain'] }, gus: {} };
  now.arc = false; now.fay = who.fay; now.lines = found(0, far, far); now.search = 'Search: Fay';
  step(`Fay calls you, and you search for her name. ${hers.length === 2 ? 'Two' : hers.length} lines have it.`, [F, 'if match(r)', 'match(r)'], { key: true });
  now.gus = { tag: ['2 seconds!', 'plain'] }; now.lines = found(0, 1, far); now.search = 'Search: Fay, Gus';
  step('Gus calls too. His lines say the same: 2,000 in the gateway, and 1,999 in orders.', [F, 'found = append', 'append(found, r)']);
  now.lines = put(found(0, 1, far), slow.map((r) => ({ ...card(r, 'lost-stock', { focus: true }), slot: 0, service: 'stock' }))); now.search = 'Search: slower than 1 second'; for (const s of ['gateway', 'orders']) now.lines[s] = now.lines[s].map((c) => ({ ...c, dim: c.k.startsWith('lost') }));
  step('It does not say. The line that matters has no name on it.', ['watch', 'Customer:', 'Get("customer")'], { key: true, sound: 'no', ask: { text: 'Stock has one slow line too, with 1,997 ms. **Whose is it?**', options: [['Fay', 'fay'], ['Gus', 'gus'], ['It does not say', '']], truth: slow[0].customer } });
  return { steps, end: { say: '<b>Now you know who waited.</b> You do not know where they got stuck.', go: 'Next: v3, a thread' } };
}

function v3() {
  const { v, steps, now, step, buy, bread } = episode(3), B = 'v3-begin', D = 'v3-done', bars = (more) => ({ count: all(v.bars.bars), half: 40, ...more }), T = (who, ...keys) => [{ who, keys: keys.map((k) => (k === 'bar' ? 'b-gateway-8' : `${who}-${k}`)) }];
  const none = { count: all(() => new Array(12).fill(0)) }, hers = [...buy('fay', 'cake')].reverse(), fresh = bars(), id = hers[0].trace.slice(0, 4), of = (...l) => all((s) => l.flat().filter((c) => c.service === s)), short = (r) => ({ text: r.trace.slice(0, 4), short: r.trace.slice(0, 4), service: r.service });
  const piece = (r, who, more) => ({ ...card(r, `${who}-${r.service}`), ...short(r), tone: TINT[who], ...more }), F = hers.map((r) => piece(r, 'fay')), open = F.map((c) => ({ ...c, open: true, sub: 'not done' }));
  now.bars = none; now.fay = { busy: true }; now.shelf = all(() => ' ');
  step(`Fay buys her cake once more. The gateway makes up a number for her request: ${id}.`, [B, 't.newID(16)', 't.newID(16)'], { sends: down('fay', 200).slice(0, 1), lines: of({ ...open[0], focus: true }), act: { gateway: 1 }, key: true });
  step('It writes the number on its own request to orders.', ['v3-pass', 'h.Set(', 'h.Set("traceparent"'], { sends: [{ k: 'p1', from: 'gateway', to: 'orders', ms: 900, text: id }], lines: of(open.slice(0, 2)), threads: T('fay', 'gateway', 'orders'), act: { gateway: 1, orders: 1 } });
  step('Orders reads it there, and hands it on to stock.', [B, 'parse(header)', 'parse(header)'], { sends: [{ k: 'p2', from: 'orders', to: 'stock', ms: 900, text: id }], lines: of(open), threads: T('fay', 'gateway', 'orders', 'stock'), act: BUSY });
  step('Two seconds later stock is done. Its card turns to stone, with the number on it.', [D, 't.Log.Done(r)', 't.Log.Done(r)'], { ring: BUSY, act: BUSY, lines: of(open.slice(0, 2), F[2]), threads: T('fay', 'gateway', 'orders', 'stock') });
  now.fay = { tag: ['2,000 ms', 'plain'] }; now.shelf = all(() => '1 line'); now.lines = of(F);
  step('Then orders and the gateway. Three lines, and one thread through all of them.', [D, 't.Log.Done(r)', 't.Log.Done(r)'], { sends: up('fay'), threads: T('fay', 'gateway', 'orders', 'stock'), key: true, sound: 'yes' });
  now.bars = fresh; step('The bar remembers the number too. So a way leads from the bar to the lines.', [D, 't.example[bar] = r', 't.example[bar]'], { threads: T('fay', 'bar', 'gateway', 'orders', 'stock'), bars: { ...fresh, mark: 'gateway' }, key: true });
  const his = [...buy('gus', 'wine')].reverse(), G = his.map((r) => piece(r, 'gus')); bread(0, 98); now.gus = {}; now.fay = {}; now.crowd = {}; now.bars = bars(); now.shelf = all((s) => some(v.log.find((r) => r.service === s).length, 'line'));
  const late = v.log.find(() => true).slice(-9).reverse().map((r) => ({ ...card(r, `${r.service}-${r.trace}`), ...short(r), tone: 'plain' })), far = (l) => l.map((c) => ({ ...c, slot: 9 }));
  now.lines = of(late, far(F), far(G)); now.arc = false;
  step('The day goes on. Gus buys wine, and 98 people buy bread. Every request has its own number.', [B, 'r.Trace = trace', 'r.Trace = trace'], { crowd: { flow: 1 }, sends: crowd(6) });
  const last = v.example('gateway', 8), who = last.customer; now.lines = of(who === 'gus' ? G : F); now.shelf = all(() => '1 line found'); now.search = `Search: ${last.trace.slice(0, 4)}`; now.bars = bars({ mark: 'gateway' });
  step(`Somebody waited. You press the lone bar, and it leads you to the last one: ${CALL[who]}.`, ['v3-trace', 't.Log.Find(same)', 't.Log.Find(same)'], { threads: T(who, 'bar', 'gateway', 'orders', 'stock'), key: true, sound: 'ride' });
  now.bars = now.lines = now.search = null; const lane = (k, l) => ({ who: k, spans: v.trace(l[0].trace) }), A = lane('gus', his), C = lane('fay', hers), at = slowest(A.spans);
  now.lanes = [A]; now.threads = T('gus', 'gateway', 'orders', 'stock');
  step('Now put his three pieces on one clock. Glass means waiting, and stone means work.', ['v3-own', 'own -= other.Ms', 'own -= other.Ms'], { key: true });
  step(`Orders worked for ${ms(own(A.spans, at))}. The gateway only waited for it, and stock was quick.`, ['v3-own', 'return own', 'own'], { look: at.service, sound: 'hit' });
  now.lanes = [C, A]; now.threads = [...T('fay', 'gateway', 'orders', 'stock'), ...now.threads]; now.fay = now.gus = { tag: ['2,000 ms', 'plain'] };
  step('In stock. They waited equally long, for two different reasons.', ['v3-own', 'if other.Parent', 'other.Parent == r.Span'], { key: true, sound: 'yes', ask: { text: 'Fay waited for two seconds too. **Where was she stuck?**', options: [['Gateway', 'gateway'], ['Orders', 'orders'], ['Stock', 'stock']], truth: slowest(C.spans).service } });
  return { steps, end: { say: '<b>A number says that. A line says who. A trace says where.</b> Now try to break it.', go: null } };
}

export const stories = [v0, v1, v2, v3];
