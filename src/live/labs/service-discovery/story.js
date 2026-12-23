/* The four episodes of the page, one for each version. Every list, every request and every answer of a question comes
   from one run of registry.js, which plays the lab's code. A request leaves every 2.5 seconds of that run, so the
   count of failed requests includes the ones between two steps. */
import { createSim } from './registry.js';

const EVERY = 2500, IDS = [1, 2, 3, 4];
/* what the picture needs to know about a run */
export function snapshot(sim, zero = 0) {
  return {
    servers: sim.servers.map((s) => ({ id: s.id, addr: s.addr, state: s.up ? 'on' : s.left ? 'left' : 'crashed', tag: s.up ? undefined : s.left ? ['stopped', 'dark'] : ['crashed', 'bad'] })),
    board: IDS.map((i) => { const e = sim.entry(i); return e ? { addr: e.addr, left: e.left, secs: e.left === null ? null : Math.ceil(e.ms / 1000) } : null; }),
    card: sim.version < 2 ? null : IDS.map((i) => { const c = sim.card.find((e) => e.id === i); return c ? { addr: c.addr } : null; }),
    down: sim.down, wire: sim.version === 3, failed: sim.failed, good: sim.good, clock: sim.now - zero, age: sim.version === 2 && sim.fetched >= 0 ? Math.floor((sim.now - sim.fetched) / 1000) : undefined,
  };
}

/* one episode: e.sim runs, step() writes down a sentence, a line of code and the picture after it */
function episode(version, options = {}) {
  const e = { steps: [] }, log = [], sim = e.sim = createSim({ version, every: EVERY, ...options });
  sim.on = (what, data) => log.push({ what, data, t: sim.now });
  const zero = sim.now; let from = 0;
  e.mark = () => { from = log.length; };
  e.since = (what) => log.slice(from).filter((l) => l.what === what);
  /* run until the next request to this server, and give it back */
  e.until = (id) => { let hit = null; sim.until(60_000, () => { hit = e.since('request').find((l) => l.data.to.id === id); return !!hit; }); return hit.data; };
  e.step = (say, code, o = {}, { ask, sound = 'step', key = false } = {}) => {
    const view = { ...snapshot(sim, zero), flies: o.flies || [], say: o.say, focus: o.focus, at: o.at, ...o.view };
    e.steps.push({ say, at: code, ask, sound, key, view }); e.mark();
  };
  /* the hearts that have beaten since the last step, one after the other */
  e.hearts = (kind = 'beat', gap = 260, only = null) => { const seen = new Set(); return e.since('beat').map((l) => l.data.id).filter((id) => (!only || only.includes(id)) && !seen.has(id) && seen.add(id)).map((id, i) => ({ kind, id, wait: i * gap, ms: 650 })); };
  return e;
}
const req = (r, wait = 0) => ({ kind: 'req', id: r.to.id, wait, ms: 700, lost: !r.ok || undefined });
const asked = (id, wait = 0) => [{ kind: 'ask', wait, ms: 420 }, { kind: 'answer', id, wait: wait + 430, ms: 420 }];
/* a request that asks first (v0 and v1): the question, the answer, the request */
const full = (r, wait = 0) => [...asked(r.to.id, wait), req(r, wait + 880)];

function v0() {
  const cold = createSim({ version: 0, warm: false, auto: false }); for (let i = 0; i < 4; i++) cold.add();
  const e = episode(0), { sim, step } = e, ASK = 'v0-ask';
  const empty = { ...snapshot(cold), board: [null, null, null, null], clock: 0 };
  step('Ana buys a book. The shop has to charge her card, and four payment servers could do it. **Where are they?**', null, { view: empty, say: { orders: ['where is payment?', 'plain'] } }, { sound: 'soft' });
  step('So every server writes its name and address into one list. This list is the **registry**.', ['v0-register', 'r.entries[key{inst.Service, inst.ID}] = inst', '= inst'], { view: { ...snapshot(sim), clock: 0, failed: 0 }, flies: IDS.map((id, i) => ({ kind: 'write', id, wait: i * 220, ms: 650 })), at: { board: 900 } }, { sound: 'ride', key: true });
  const first = e.until(1); step('The shop asks the registry who is there, and gets the first name, **pay-1**.', [ASK, 'list, err := c.ask(c.service)', 'c.ask'], { flies: asked(1), say: { orders: ['try pay-1', 'plain'] }, at: { say: 850 } }, { sound: 'ride' });
  step('Then the request goes **straight to pay-1**. It never passes through the registry.', [ASK, 'return c.turn.pick(list)', 'pick'], { flies: [req(first)] }, { sound: 'yes' });
  e.mark(); const two = e.until(2), three = e.until(3);
  step('The next request goes to pay-2, the one after it to pay-3. **Each server takes its turn.**', [ASK, 'return c.turn.pick(list)', 'turn'], { flies: [...full(two), ...full(three, 900)] });
  sim.run(500); sim.crash(2); step('**pay-2 crashes.** A crash leaves no time to sign off.', null, { focus: 's2' }, { sound: 'off', key: true });
  e.mark(); const lost = e.until(2);
  step('The shop asks as before, and the registry still says pay-2. **The request hits a dead server.**', ['v0-lookup', 'list = append(list, inst)', 'inst'], { flies: full(lost), at: { fail: 1580 }, focus: 'row2' }, { sound: 'no' });
  const began = sim.now; sim.run(600_000); const gone = sim.entry(2) ? -1 : Math.round((sim.now - began) / 1000);
  step('Ten minutes later the line is still there. **Nothing ever takes it out,** and every fourth request still dies.', ['v0-register', 'r.entries[key{inst.Service, inst.ID}] = inst', 'r.entries'], { focus: 'row2' }, { sound: 'no', key: true, ask: { text: 'pay-2 has crashed. **When does its line leave the list?**', options: [['After 30 seconds', 30], ['After a few minutes', 180], ['Never', -1]], truth: gone } });
  return { steps: e.steps, end: { bad: true, say: '<b>A crashed server stays on the list for ever.</b> Its share of the requests fails for ever.', go: 'Next: v1, lines that run out' } };
}

function v1() {
  const e = episode(1), { sim, step } = e, ASK = 'v0-ask';
  sim.toBeatOf(1); sim.run(7000); e.mark();
  step('New: a line is only lent, for **30 seconds**. A ring shows how much of that time is left.', ['v1-register', 'entry.ends = r.clock().Add(r.ttl)', 'r.ttl'], {}, { sound: 'soft', key: true });
  sim.run(6000); sim.toBeatOf(2); sim.run(300); step('Every 10 seconds each server registers again, and **its ring is full once more.** That is the **heartbeat**.', ['v1-register', 'r.leases[k] = entry', 'entry'], { flies: e.hearts(), at: { board: 900 } }, { sound: 'ride', key: true });
  sim.toBeatOf(2); sim.run(300); sim.crash(2); step('**pay-2 crashes,** right after a heartbeat. Its line stays on the board, with a full ring.', null, { focus: 's2' }, { sound: 'off', key: true });
  e.mark(); sim.run(10_000); const lost = e.until(2);
  step('The others beat and fill their rings. **The ring of pay-2 only runs down,** and requests still go there.', ['v1-lookup', 'if l.Service == service && now.Before(l.ends) {', 'now.Before(l.ends)'], { flies: [...e.hearts('beat', 220, [1, 3, 4]), ...full(lost, 400)], at: { fail: 1980 }, focus: 'row2' }, { sound: 'no' });
  e.mark(); while (sim.entry(2).ms > 10_000) sim.step(); const again = e.until(2);
  step('A few seconds are left. Still on the list, still dead, and the shop runs into it again.', ['v0-ask', 'return c.turn.pick(list)', 'pick'], { flies: full(again), at: { fail: 1580 }, focus: 'row2' }, { sound: 'no' });
  sim.until(40_000, () => !sim.entry(2)); step('The ring is empty, and **the line drops off the list.** Nobody had to report the crash.', ['v1-lookup', 'if l.Service == service && now.Before(l.ends) {', 'now.Before'], { at: { board: 1100, fail: 1100 } }, { sound: 'hit', key: true });
  e.mark(); const one = e.until(3), two = e.until(4), three = e.until(1);
  step('From now on the requests share three servers, and **all of them arrive.**', [ASK, 'return c.turn.pick(list)', 'turn'], { flies: [...full(one), ...full(two, 500), ...full(three, 1000)] }, { sound: 'yes' });
  e.mark(); sim.start(2); sim.run(100); step('pay-2 starts again and writes itself in. **Four servers, four lines.**', ['v1-register', 'entry.Instance = inst', 'inst'], { flies: [{ kind: 'beat', id: 2, wait: 0, ms: 650 }], at: { board: 650 } });
  sim.run(2000); e.mark(); sim.down = true; step('Now the **registry goes dark.** All four servers are fine, and their hearts go on beating.', null, { flies: IDS.map((id, i) => ({ kind: 'beat', id, wait: i * 200, ms: 650, lost: true })) }, { sound: 'off', key: true });
  e.mark(); const before = sim.good; sim.run(10_000); const through = sim.good - before;
  step('**Not one gets through.** The shop asks before every request, and nobody answers.', [ASK, 'return Instance{}, err', 'err'], { flies: [{ kind: 'ask', wait: 0, ms: 600, lost: true }, { kind: 'ask', wait: 500, ms: 600, lost: true }, { kind: 'ask', wait: 1000, ms: 600, lost: true }], at: { fail: 600 }, say: { orders: ['no answer', 'bad'] } }, { sound: 'no', key: true, ask: { text: 'The registry is down, all four servers are fine. **How many requests get through?**', options: [['All of them', 4], ['About half', 2], ['None', 0]], truth: through } });
  return { steps: e.steps, end: { bad: true, say: '<b>Four healthy servers, and no request arrives.</b> The caller cannot work without the registry.', go: 'Next: v2, a list of its own' } };
}

function v2() {
  const e = episode(2), { sim, step } = e, FETCH = 'v2-fetch', NEXT = 'v2-next';
  const fetched = () => { e.mark(); sim.until(60_000, () => e.since('fetch').length > 0); };
  const rows = () => IDS.map((i) => !!sim.card.find((c) => c.id === i)), slide = (wait = 0) => ({ kind: 'list', wait, ms: 800, rows: rows() });
  fetched(); step('New: the shop keeps **its own copy** of the list on a card, and fetches a new one every 30 seconds.', [FETCH, 'c.list = list', 'list'], { flies: [slide()], at: { card: 800 } }, { sound: 'ride', key: true });
  e.mark(); const one = e.until(1), two = e.until(2);
  step('A request needs no question now. The shop takes the next line of its card and sends.', [NEXT, 'return c.turn.pick(c.list)', 'c.list'], { flies: [req(one), req(two, 450)], focus: 'card' }, { sound: 'yes' });
  sim.down = true; e.mark(); const a = e.until(3), b = e.until(4);
  step('The **registry goes dark** again. The requests go on, **because the card is enough.**', [FETCH, 'if err != nil || len(list) == 0 {', 'err != nil'], { flies: [req(a), req(b, 450)] }, { sound: 'yes', key: true });
  sim.down = false; sim.run(3000); fetched(); sim.run(100); const had = rows(); sim.stop(2);
  step('The registry is back. Then pay-2 is switched off, and it **says goodbye first.** The board drops it at once.', null, { flies: [{ kind: 'bye', id: 2, wait: 0, ms: 650 }], at: { board: 650 }, focus: 's2' }, { sound: 'off', key: true });
  e.mark(); const dead = e.until(2), still = !dead.ok; const later = (() => { const f = createSim({ version: 2, every: EVERY }); f.stop(2); f.run(120_000); return f.card.some((c) => c.id === 2) ? 'ever' : still ? 'look' : 'no'; })();
  step('**Yes, it does.** The card still has pay-2, and nobody has told the shop.', [NEXT, 'if age >= Refresh || len(c.list) == 0 {', 'age >= Refresh'], { flies: [req(dead)], at: { fail: 700 }, focus: 'card' }, { sound: 'no', key: true, ask: { text: 'pay-2 has said goodbye, and the board has dropped it. **Does it still get requests?**', options: [['No, never again', 'no'], ['Yes, until the next look', 'look'], ['Yes, for ever', 'ever']], truth: later } });
  fetched(); step('At the next look the new list arrives, and pay-2 is gone from the card too.', [FETCH, 'c.fetched = c.clock()', 'c.fetched'], { flies: [slide()], at: { card: 800 } }, { sound: 'soft' });
  sim.run(2000); e.mark(); sim.start(2, '22'); sim.run(100);
  step('pay-2 starts again, at a new address. **The board knows at once, the card does not.** pay-2 waits.', [NEXT, 'c.fetch()', 'fetch'], { flies: [{ kind: 'beat', id: 2, wait: 0, ms: 650 }], at: { board: 650 }, say: { s2: ['no work', 'gold'] } }, { sound: 'soft', key: true });
  fetched(); sim.run(100); e.mark(); const back = e.until(2);
  step('The next look brings the new address, and pay-2 gets work again.', [FETCH, 'c.list = list', 'list'], { flies: [slide(), req(back, 850)], at: { card: 800 } }, { sound: 'yes' });
  return { steps: e.steps, end: { bad: true, say: '<b>The card can be 30 seconds old.</b> A server that left still gets requests, a new one waits.', go: 'Next: v3, the board calls back' } };
}

function v3() {
  const e = episode(3), { sim, step } = e, TELL = 'v3-tell';
  const rows = () => IDS.map((i) => !!sim.entry(i)), slide = (wait = 0, what = rows()) => ({ kind: 'list', wait, ms: 750, rows: what });
  step('New: the shop asks **once** to be told. From then on the registry **sends the list** down a wire.', ['v3-watch', 'put(mine, first)', 'first'], { flies: [slide()], focus: 'wire' }, { sound: 'ride', key: true });
  sim.run(2000); e.mark(); sim.stop(2); sim.run(100);
  step('pay-2 says goodbye. The board changes, and **in the same moment** the whole list slides over.', [TELL, 'put(caller, list)', 'put'], { flies: [{ kind: 'bye', id: 2, wait: 0, ms: 600 }, slide(650)], at: { board: 600, card: 1400 }, focus: 'wire' }, { sound: 'hit', key: true });
  e.mark(); const a = e.until(3), b = e.until(4), c = e.until(1);
  step('The requests skip pay-2 right away. **Not one is lost.**', ['v3-update', 'c.list = list', 'list'], { flies: [req(a), req(b, 400), req(c, 800)], focus: 'card' }, { sound: 'yes' });
  sim.run(1000); e.mark(); sim.start(2, '22'); sim.run(100);
  step('pay-2 starts again at a new address. The list slides over, and it gets work at once.', [TELL, 'r.told[service] = list', 'list'], { flies: [{ kind: 'beat', id: 2, wait: 0, ms: 600 }, slide(650)], at: { board: 600, card: 1400 } });
  sim.toBeatOf(3); sim.run(400); sim.crash(3); e.mark(); const lost = e.until(3);
  step('**pay-3 crashes.** It says nothing, so the board has nothing to pass on. Requests still hit it.', ['v3-sweep', 'r.LeaseRegistry.Sweep()', 'Sweep'], { flies: [req(lost, 300)], at: { fail: 1000 }, focus: 's3' }, { sound: 'no', key: true });
  e.mark(); sim.until(40_000, () => !sim.entry(3)); sim.run(200);
  step('Its ring runs out. The registry looks once a second, finds it, and tells the shop.', ['v3-sweep', 'r.tell(service)', 'tell'], { flies: [slide(1100)], at: { board: 1100, card: 1850 }, focus: 'wire' }, { sound: 'hit' });
  sim.start(3); sim.run(3000); sim.toBeatOf(4); e.mark(); sim.restart(); step('pay-3 is back. Then the **registry restarts,** and it has forgotten everybody.', null, { focus: 'board' }, { sound: 'off', key: true });
  e.mark(); sim.until(2000, () => e.since('empty').length > 0); const kept = sim.card.length;
  step('The shop connects again and gets an empty list. **It keeps the old one.** Old is better than none.', ['v3-update', 'if len(list) == 0 {', '== 0'], { flies: [slide(0, [false, false, false, false])], focus: 'card' }, { sound: 'yes', key: true, ask: { text: 'The registry has restarted and knows nobody. **What is on the card of the shop now?**', options: [['Nothing', 0], ['The four old lines', 4]], truth: kept } });
  e.mark(); sim.run(10_000);
  step('Within ten seconds each heart has beaten, and both lists are full again.', [TELL, 'put(caller, list)', 'list'], { flies: [...e.hearts(), slide(1300)], at: { board: 900, card: 2000 } }, { sound: 'ride' });
  return { steps: e.steps, end: { say: '<b>The card follows the board at once.</b> A crashed server still gets requests until its line runs out.', go: null } };
}

export const stories = [v0, v1, v2, v3];
