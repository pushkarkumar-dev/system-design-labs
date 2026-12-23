/* The three shops and the four coordinators in small, with the same rules as pkg/shops and pkg/v0 to pkg/v3. No pictures.
   A coordinator is a generator: it stops before and after every call to a shop and every line of the log, with the same names
   as the moments of the Go tests ('before card', 'after undo stock', 'before line'). So the plug can be pulled between any
   two of them: what the generator had in its head is gone, the shops and the disk stay.
   `how` changes one rule, for the missions: newKey (a new key for every try), noCancel (a failed step is not undone). */
export const STEPS = ['stock', 'card', 'parcel'], PRICE = 40, UNDO_TRIES = 10, TRIES = 3, MAX_PAUSE = 50;
const LIMIT = { stock: 3, card: 100, parcel: 10 };

export const createShops = () => Object.fromEntries(STEPS.map((name) => [name, { name, receipts: new Map(), keys: new Map(), onDo: [], onUndo: [], last: 0 }]));
/* what a shop has given out and not got back */
export const taken = (shop) => [...shop.receipts.values()].reduce((a, b) => a + b, 0);
export const books = (shops) => STEPS.map((n) => `${n} ${taken(shops[n])}`).join(', ');

/* the shop does its part. With a key that it knows, it does nothing and gives the old receipt */
function give(shop, order, key) {
  if (key && shop.keys.has(key)) { const receipt = shop.keys.get(key); return receipt ? { receipt, known: true } : { no: 'this was cancelled' }; }
  const need = shop.name === 'card' ? order.price : 1;
  if (taken(shop) + need > LIMIT[shop.name]) return { no: `${taken(shop)} of ${LIMIT[shop.name]} are taken` };
  const receipt = `${shop.name}-${++shop.last}`; shop.receipts.set(receipt, need); if (key) shop.keys.set(key, receipt); return { receipt };
}
/* one call over the network: the trouble that was ordered happens to it */
function network(queue, work) {
  const trouble = queue.shift() ?? '';
  if (trouble === 'away') return { silent: true };
  if (trouble === 'says no') return { no: 'the shop says no' };
  const out = work(); return trouble === 'lost answer' ? { silent: true, happened: true, known: out.known } : out;
}
/* what one call looks like from outside: before, the call itself, after */
function* call(world, step, undo, work, extra) {
  const shop = world.shops[step], name = (undo ? 'undo ' : '') + step;
  yield { at: `before ${name}`, step, undo, ...extra };
  const out = network(undo ? shop.onUndo : shop.onDo, () => work(shop));
  yield { at: `after ${name}`, step, undo, out, ...extra };
  return out;
}
/* one line: the memory of v0 is a list that dies with the program, the log is on the disk */
function* note(world, line) {
  if (world.version === 0) { world.memory.push(line); yield { at: 'memory', line }; return; }
  yield { at: 'before line', line }; world.disk.push(line); yield { at: 'after line', line };
}
export function past(lines, id) {
  const p = { seen: false, done: {}, failed: '', undone: {}, state: 'open' };
  for (const l of lines) {
    if (l.order !== id) continue; p.seen = true; p.state = 'open';
    if (l.what === 'done') p.done[l.step] = l.receipt; else if (l.what === 'failed') p.failed = l.step; else if (l.what === 'undone') p.undone[l.step] = true; else if (l.what === 'end') p.state = l.state;
  }
  return p;
}
export const finished = (state) => state === 'done' || state === 'undone';

/* v3 asks again when there is no answer, and waits 1, 2, 4 beats in between */
function* patient(world, step, undo, work, tries, key) {
  let pause = 1;
  for (let go = 1; ; go++) {
    const out = yield* call(world, step, undo, work(go), { key, go });
    if (!out.silent || go === tries) return out;
    yield { at: 'wait', beats: pause, step, undo, go };
    pause = Math.min(2 * pause, MAX_PAUSE);
  }
}
/* ask the shop to do its part, in the way of this version */
function* forward(world, order, step) {
  const v = world.version, key = v >= 2 ? `${order.id}/${step}` : '';
  if (v < 3) return yield* call(world, step, false, (s) => give(s, order, key), { key });
  return yield* patient(world, step, false, (go) => (s) => give(s, order, world.how.newKey && go > 1 ? `${key}/${go}` : key), TRIES, key);
}
/* take it back: by the receipt (v0, v1) or by the key (v2, v3) */
function* back(world, order, step, receipt) {
  const v = world.version, key = v >= 2 ? `${order.id}/${step}` : '';
  const work = (s) => {
    if (v < 2) s.receipts.delete(receipt); else { s.receipts.delete(s.keys.get(key)); s.keys.set(key, ''); }
    return { receipt: receipt ?? '' };
  };
  if (v < 3) return yield* call(world, step, true, work, { key });
  return yield* patient(world, step, true, () => work, UNDO_TRIES, key);
}

/* v0: all that it knows is in the variables of this function */
function* memoryOnly(world, order) {
  const receipts = [];
  for (const step of STEPS) {
    const out = yield* forward(world, order, step);
    if (out.receipt === undefined) {
      yield* note(world, { order: order.id, what: 'failed', step });
      let state = 'undone';
      for (let i = receipts.length - 1; i >= 0; i--) {
        const u = yield* back(world, order, STEPS[i], receipts[i]);
        if (u.silent) state = 'needs a person';
        yield* note(world, { order: order.id, what: u.silent ? 'stuck' : 'undone', step: STEPS[i] });
      }
      return state;
    }
    receipts.push(out.receipt);
    yield* note(world, { order: order.id, what: 'done', step });
  }
  return 'done';
}
/* v1, v2, v3: everything that is known comes from the disk */
function* logged(world, order) {
  const id = order.id, now = () => past(world.disk, id);
  if (!now().seen) yield* note(world, { order: id, what: 'begin', price: order.price });
  if (finished(now().state)) return now().state;
  for (const step of STEPS) {
    if (now().failed) break;
    if (now().done[step]) continue;
    const out = yield* forward(world, order, step);
    yield* note(world, out.receipt !== undefined ? { order: id, what: 'done', step, receipt: out.receipt } : { order: id, what: 'failed', step, why: out.silent ? 'no answer' : out.no });
  }
  let state = 'done';
  if (now().failed) {
    state = 'undone';
    for (let i = STEPS.length - 1; i >= 0; i--) {
      const step = STEPS[i], p = now(), asked = world.version === 1 || world.how.noCancel ? !!p.done[step] : !!p.done[step] || p.failed === step;
      if (!asked || p.undone[step]) continue;
      const u = yield* back(world, order, step, p.done[step]);
      if (u.silent || u.no) state = 'needs a person';
      yield* note(world, { order: id, what: u.silent || u.no ? 'stuck' : 'undone', step });
    }
  }
  yield* note(world, { order: id, what: 'end', state });
  return state;
}

/* ---------- the coordinator and the world around it ---------- */
export function createWorld(version, how = {}) {
  return { version, how, shops: createShops(), disk: [], memory: [], job: null, alive: true, moments: [], answer: null };
}
export function send(world, order) {
  world.memory = []; world.answer = null;
  world.job = world.version === 0 ? memoryOnly(world, order) : logged(world, order);
}
/* goes on to the next moment. Gives it, or null when there is nothing left to do */
export function step(world) {
  if (!world.job) return null;
  const r = world.job.next();
  if (r.done) { world.job = null; world.answer = r.value; return null; }
  if (r.value.at !== 'wait' && r.value.at !== 'memory') world.moments.push(r.value.at);
  return r.value;
}
export function pull(world) { world.job = null; world.memory = []; world.alive = false; world.answer = null; }
/* a new coordinator. It goes on with every order that the log has not finished. v0 has no log */
export function restart(world) {
  world.alive = true;
  if (world.version === 0) return;
  const open = [];
  for (const l of world.disk) if (l.what === 'begin' && !finished(past(world.disk, l.order).state)) open.push({ id: l.order, price: l.price });
  if (open.length) world.job = (function* () { for (const order of open) world.answer = yield* logged(world, order); return world.answer; })();
}
/* one whole order, or up to the plug: `until(moment, number)` says when */
export function drive(world, until = null) {
  for (let m = step(world); m; m = step(world)) if (until?.(m, world.moments.length)) { pull(world); return 'crashed'; }
  return world.answer;
}
