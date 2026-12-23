/* The four episodes, step by step. Everything that happens comes out of the small saga in saga.js: the coordinator goes on to
   a moment, the plug is pulled there or not, and the picture shows what the shops and the log have then. */
import { PRICE, createWorld, pull, restart, send, step as next, taken } from './saga.js';
import { scene } from './picture.js';

const ORDER = { id: 'order-1', price: PRICE }, WALK = 440, POS = { stock: 1, card: 2, parcel: 3 };

function episode(version) {
  const steps = [], ep = { world: null, pos: 0, dir: 1, at: 0, n: 0, waited: 0 };
  const fresh = (troubles = () => {}) => { ep.world = createWorld(version); troubles(ep.world.shops); send(ep.world, ORDER); ep.pos = 0; ep.dir = 1; };
  /* goes on until this moment has come, and gives it. Without a name: to the end */
  const go = (at, skip = 0) => { for (let m = next(ep.world); m; m = next(ep.world)) { if (m.at === 'wait') ep.waited = m.beats; if (m.at === at && !skip--) return m; } return null; };
  /* the light down to a counter, and what comes back */
  const ask = (shop, { walk = true, key, back, lost, away, refund } = {}) => {
    const k = `q${ep.n++}`, start = walk ? WALK : 60, out = [{ k: `${k}d`, shop, ms: 420, wait: start, text: key, lost: away }];
    if (back || lost) out.push({ k: `${k}u`, shop, up: true, ms: 460, wait: start + 460, text: back, tone: back === 'no' ? 'fail' : 'back', lost });
    if (refund) out.push({ k: `${k}r`, shop, refund: true, ms: 620, wait: start + 380 });
    return { sends: out, after: start + 420 };
  };
  const step = (say, at, { sound = 'step', key, ask: q, ...x } = {}) => {
    const lines = version ? ep.world.disk : ep.world.memory;
    steps.push({ say, at, sound, key, ask: q, view: scene(ep.world, { pos: ep.pos, dir: ep.dir, ...x, line: x.line ? lines.length - 1 : undefined }) });
  };
  const to = (pos, dir = ep.dir) => { ep.pos = typeof pos === 'string' ? POS[pos] : pos; ep.dir = dir; };
  return { ep, steps, step, fresh, go, ask, to, card: () => taken(ep.world.shops.card) };
}
const BEN = ['A lamp, please', 'plain'], SAD = ['Where is it?', 'bad'];

/* v0: every step has its way back. But all that is known is in the memory */
function v0() {
  const { ep, steps, step, fresh, go, ask, to, card } = episode(0);
  fresh((s) => s.parcel.onDo.push('says no'));
  step('Ben orders a lamp for 40. Three shops have to say yes: **stock, card, parcel.**', null, { ben: BEN, sound: 'soft' });
  go('after stock'); to('stock'); step('The order rolls to the first shop. **One lamp is held for Ben.**', ['v0', 'receipt, err := step.Do(', 'step.Do(ctx, order, "")'], { ...ask('stock', { back: 'yes' }), sound: 'ride', focus: 'stock' });
  go('after card'); to('card'); step('At the second shop, **40 leave Ben\'s card.**', ['v0', 'receipt, err := step.Do(', 'step.Do(ctx, order, "")'], { ...ask('card', { back: 'yes' }), sound: 'ride', focus: 'card' });
  go('after parcel'); to('parcel'); step('The third shop says **no**. The van is full.', ['v0', 'if err != nil {', 'err != nil'], { ...ask('parcel', { back: 'no' }), sound: 'no', key: true, focus: 'parcel' });
  go('before undo card'); to('card', -1); step('There is no undo for all three shops. **So the wagon turns round** and visits each one.', ['v0', 'return undo(ctx, steps, receipts)', 'undo(ctx, steps, receipts)'], { sound: 'ride', key: true });
  go('after undo card'); step('The card shop takes its own step back. **Ben has his 40 again.**', ['v0-undo', 'err := steps[i].Undo(', 'steps[i].Undo(ctx, receipt)'], { ...ask('card', { walk: false, refund: true }), sound: 'yes', focus: 'card' });
  go(); to('stock'); step('The lamp goes back on the shelf. **All done, or all undone:** that is the goal.', ['v0-undo', 'for i, receipt := range', 'slices.Backward(receipts)'], { ...ask('stock'), sound: 'hit', focus: 'stock', over: true });
  fresh(); go('after card'); to('card'); step('Ben tries again. A lamp is held, and **the card takes 40.**', ['v0', 'receipts = append(receipts, receipt)', 'receipts'], { ...ask('card', { back: 'yes' }), sound: 'ride', focus: 'card' });
  pull(ep.world); step('**The plug is pulled.** The wagon is gone, and all that it knew.', ['v0', 'receipts = append(receipts, receipt)', 'receipts'], { sound: 'off', key: true, crash: ['line0', 'line1'], jolt: 1 });
  restart(ep.world); to(0, 1);
  const lost = ep.world.shops.parcel.receipts.size ? 'sent' : card() ? 'lost' : 'back';
  step('The power is back. **Nobody knows about this order.** Ben paid, and no lamp comes.', null, { sound: 'no', key: true, over: true, load: '?', ben: SAD, ask: { text: 'The plug came out right after the card was charged. **What happens to the order now?**', options: [['The lamp is sent', 'sent'], ['Ben gets 40 back', 'back'], ['Nobody remembers it', 'lost']], truth: lost } });
  return { steps, end: { say: '<b>Paid, and nothing sent.</b> All that the coordinator knew was in its memory.', go: 'Next: v1, write it down', bad: true } };
}

/* v1: a log on the disk. The wagon comes back, and may charge twice */
function v1() {
  const { ep, steps, step, fresh, go, ask, to, card } = episode(1);
  fresh(); go('after line'); step('New: **a log on the disk.** What happens to an order is written there, in stone.', ['v1', 'past, err := c.log.Begin(order)', 'c.log.Begin(order)'], { line: true, ben: BEN });
  go('after stock'); to('stock'); step('The stock holds a lamp for Ben.', ['v1', 'receipt, err := step.Do(', 'step.Do(ctx, order, "")'], { ...ask('stock'), sound: 'ride', focus: 'stock' });
  go('after line'); step('**The answer becomes a line in the log,** with the receipt for the way back.', ['v1', 'err = c.log.Done(order, step, receipt, err)', 'c.log.Done(order, step, receipt, err)'], { line: true, ...ask('stock', { walk: false, back: 'stock-1' }), sends: [{ k: 'r1', shop: 'stock', up: true, ms: 460, text: 'stock-1', tone: 'back' }], after: 440, sound: 'yes', key: true });
  go('after card'); go('after line'); to('card'); step('The card takes 40, and that is written down too.', ['v1', 'err = c.log.Done(order, step, receipt, err)', 'c.log.Done'], { line: true, ...ask('card', { back: 'card-1' }), sound: 'ride' });
  pull(ep.world); step('**The plug is pulled.** The wagon is gone. The stone lines stay.', null, { sound: 'off', key: true, jolt: 1 });
  restart(ep.world); go('before parcel'); step('Power again. The coordinator reads its log, and **goes on where the lines end.**', ['v1', 'if past.Done[step.Name()] != "" {', 'past.Done[step.Name()]'], { sound: 'ride', key: true, focus: 'parcel' });
  go(); to('parcel'); step('The parcel shop sends the lamp. **Ben paid once, and gets it.**', ['v1', 'receipt, err := step.Do(', 'step.Do(ctx, order, "")'], { ...ask('parcel', { back: 'yes' }), over: true, sound: 'hit', ben: ['Thank you', 'plain'], focus: 'parcel' });
  fresh(); go('after card'); to('card'); step('The same order once more. A lamp is held, and **the card takes 40.**', ['v1', 'receipt, err := step.Do(', 'step.Do(ctx, order, "")'], { ...ask('card'), sound: 'ride', focus: 'card' });
  pull(ep.world); step('This time the plug comes out **before the line is written.**', ['v1', 'err = c.log.Done(order, step, receipt, err)', 'c.log.Done'], { sound: 'off', key: true, gap: true, jolt: 1 });
  restart(ep.world); go('before card'); to('stock'); step('Power again. The log ends at the stock. **It says nothing about the card.**', ['v1', 'if past.Done[step.Name()] != "" {', 'past.Done[step.Name()]'], { sound: 'soft', gap: true });
  go('after card'); const all = card(); to('card'); step('So the coordinator asks the card again, and **the card takes another 40.**', ['v1', 'receipt, err := step.Do(', 'step.Do(ctx, order, "")'], { ...ask('card', { back: 'card-2' }), sound: 'no', key: true, focus: 'card', ask: { text: 'The card was charged, but the log does not say so. **How much will Ben pay in all?**', options: [['Nothing', 0], ['40', 40], ['80', 80]], truth: all } });
  go(); to('parcel'); step('The lamp is sent. **Ben paid 80 for one lamp.**', null, { ...ask('parcel', { back: 'yes' }), over: true, sound: 'no', ben: ['Two times 40?', 'bad'] });
  return { steps, end: { say: '<b>Charged twice.</b> A call and its line are two things, and a crash fits between them.', go: 'Next: v2, a key for each call', bad: true } };
}

/* v2: a key for each call, and a failed step is undone too. It gives up at once */
function v2() {
  const { ep, steps, step, fresh, go, ask, to, card } = episode(2);
  fresh(); go('before stock'); step('New: every call gets a **key**, made of the order and the step: 1/stock, 1/card.', ['v2-key', 'return order.ID + "/" + step.Name()', 'order.ID + "/" + step.Name()'], { line: true, ben: BEN });
  go('after line'); to('stock'); step('The stock holds a lamp, **and keeps the key** of this call.', ['v2', 'receipt, err := step.Do(', 'key(order, step)'], { line: true, ...ask('stock', { key: '1/stock' }), sound: 'ride', focus: 'stock' });
  go('after card'); to('card'); step('The card takes 40, and keeps the key 1/card.', ['v2', 'receipt, err := step.Do(', 'key(order, step)'], { ...ask('card', { key: '1/card' }), sound: 'ride', focus: 'card' });
  pull(ep.world); step('**The plug again, before the line is written.**', ['v2', 'err = c.log.Done(order, step, receipt, err)', 'c.log.Done'], { sound: 'off', key: true, gap: true, jolt: 1 });
  restart(ep.world); go('before card'); step('Power again. The log knows nothing of the card, so **the call is made once more.**', ['v2', 'receipt, err := step.Do(', 'key(order, step)'], { ...ask('card', { walk: false, key: '1/card' }), sound: 'ride', key: true, gap: true, twin: 'card' });
  const m = go('after card'); go('after line'); step('**The slot is taken.** The card shop hands out the old receipt, and takes nothing.', ['shop-key', 'return receipt, nil', 'return receipt, nil'], { line: true, sends: [{ k: 'old', shop: 'card', up: true, ms: 520, text: 'card-1', tone: 'back' }], after: 480, crash: ['twin-card'], sound: 'yes', key: true, focus: 'card', ask: { text: 'The card shop gets the key 1/card a second time. **What does it do?**', options: [['It takes 40 again', 'again'], ['It gives the old receipt', 'old'], ['It says no', 'no']], truth: m.out.known ? 'old' : m.out.receipt ? 'again' : 'no' } });
  go(); to('parcel'); step('The lamp is sent. **Two calls to the card, one charge of 40.**', null, { ...ask('parcel', { key: '1/parcel', back: 'yes' }), over: true, sound: 'hit', ben: ['Thank you', 'plain'] });
  fresh((s) => s.card.onDo.push('lost answer')); go('after card'); to('card'); step('Once more. The card takes 40, but this time **the answer gets lost.**', ['v2', 'receipt, err := step.Do(', 'step.Do(ctx, order, key(order, step))'], { ...ask('card', { key: '1/card', back: 'yes', lost: true }), sound: 'off', key: true, focus: 'card' });
  go('before undo card'); const undoes = ep.world.moments.includes('before undo card') ? 'undo' : 'leave'; to('card', -1); step('Nobody can know whether the card was charged. **So this step is undone too.**', ['v2-undo', 'asked := past.Done[name]', 'past.Failed == name'], { line: true, sound: 'ride', key: true, ask: { text: 'No answer from the card. Maybe it took the 40, maybe not. **What does v2 do with this step?**', options: [['It undoes it too', 'undo'], ['It leaves it alone', 'leave']], truth: undoes } });
  go('after undo card'); step('**The card shop gives the 40 back.** From now on it refuses this key.', ['shop-cancel', 's.keys[key] = ""', 's.keys[key] = ""'], { ...ask('card', { walk: false, key: '1/card', refund: true }), sound: 'yes', focus: 'card' });
  go(); to('stock'); step('The lamp goes back too. **Nothing paid, and nothing sent.**', ['v2-undo', 'err := step.Cancel(', 'step.Cancel(ctx, key(order, step))'], { ...ask('stock', { key: '1/stock' }), over: true, sound: 'soft', ben: ['No lamp?', 'bad'] });
  return { steps, end: { say: '<b>Safe, but it gives up at once.</b> One lost answer, and Ben gets no lamp.', go: 'Next: v3, ask again', bad: true } };
}

/* v3: the key makes it safe to ask twice, so it asks again. On the way back for much longer */
function v3() {
  const { ep, steps, step, fresh, go, ask, to, card } = episode(3);
  fresh((s) => s.card.onDo.push('lost answer')); go('after line', 1); to('stock'); step('New: when there is no answer, the coordinator does not give up. **It asks again.**', ['v3-do', 'err = p.try(ctx, p.Tries,', 'p.Tries'], { ...ask('stock', { key: '1/stock' }), line: true, ben: BEN, sound: 'ride' });
  go('after card'); to('card'); step('The card takes 40, and again **the answer gets lost.**', ['v3-do', 'receipt, err = p.Step.Do(', 'p.Step.Do(ctx, order, key)'], { ...ask('card', { key: '1/card', back: 'yes', lost: true }), sound: 'off', key: true, focus: 'card' });
  go('wait'); step('It waits one beat. A shop that is busy needs a moment.', ['v3-try', 'if p.Sleep(ctx, pause+extra) != nil {', 'p.Sleep(ctx, pause+extra)'], { wait: ep.waited, sound: 'soft' });
  go('before card'); step('Then it sends the call again, **with the same key.**', ['v3-do', 'receipt, err = p.Step.Do(', 'key'], { ...ask('card', { walk: false, key: '1/card' }), twin: 'card', sound: 'ride' });
  go('after card'); const paid = card(); go('after line'); step('**The old receipt, and no second charge.** The order goes on.', ['v3-try', 'err := ask()', 'ask()'], { line: true, sends: [{ k: 'old', shop: 'card', up: true, ms: 520, text: 'card-1', tone: 'back' }], after: 480, crash: ['twin-card'], sound: 'yes', key: true, focus: 'card', ask: { text: 'The card was charged, and the same call comes again. **How much has Ben paid after it?**', options: [['40', 40], ['80', 80]], truth: paid } });
  go(); to('parcel'); step('The lamp is sent. **One lost answer, and Ben gets it anyway.**', null, { ...ask('parcel', { key: '1/parcel', back: 'yes' }), over: true, sound: 'hit', ben: ['Thank you', 'plain'] });
  fresh((s) => { s.parcel.onDo.push('says no'); s.card.onUndo.push(...Array(5).fill('away')); }); go('after parcel'); to('parcel'); step('Another day. A lamp is held, the card is charged, and the parcel shop says **no.**', ['v3-try', 'if !errors.Is(err, shops.ErrNoAnswer)', 'shops.ErrNoAnswer'], { ...ask('parcel', { key: '1/parcel', back: 'no' }), sound: 'no', key: true, focus: 'parcel' });
  step(`Clara looks at the shelf now and sees **${3 - taken(ep.world.shops.stock)} lamps**, in the middle of Ben's order.`, null, { sound: 'soft', note: ['stock', `Clara sees ${3 - taken(ep.world.shops.stock)}`] });
  go('after undo card'); to('card', -1); step('The wagon turns round, and now **the card service is gone.** No refund yet.', ['v3-cancel', 'return p.try(ctx, p.UndoTries,', 'p.UndoTries'], { ...ask('card', { away: true }), sound: 'off', key: true, focus: 'card', shut: 'card' });
  go('after undo card', 3); step('It asks again, and waits 1, 2, 4, 8, **16 beats** in between.', ['v3-try', 'pause = min(2*pause, p.MaxPause)', '2*pause'], { wait: 16, ...ask('card', { walk: false, away: true }), sound: 'soft', shut: 'card' });
  go('after line'); const end = card() ? 'kept' : 'back'; step('Then the card service is back, and **Ben gets his 40.** An undo gets ten tries.', ['v3-cancel', 'return p.Step.Cancel(ctx, key)', 'p.Step.Cancel(ctx, key)'], { line: true, ...ask('card', { walk: false, key: '1/card', refund: true }), sound: 'yes', key: true, focus: 'card', ask: { text: 'The card service is away for some time. **What happens to the 40 that Ben has paid?**', options: [['It comes back', 'back'], ['The card shop keeps it', 'kept']], truth: end } });
  go(); to('stock'); step('The lamp goes back to the shelf. **Everything is as before.**', ['v3-cancel', 'ctx = context.WithoutCancel(ctx)', 'context.WithoutCancel(ctx)'], { ...ask('stock', { key: '1/stock' }), over: true, sound: 'hit' });
  return { steps, end: { say: '<b>Every step done, or every step undone.</b> Only in between, others can see half of it.', go: null } };
}

export const stories = [v0, v1, v2, v3];
