/* The four episodes of the page, one for each version. The wire is the real one (wire.js), so what somebody hears is what
   comes out of the bytes, and not what the script would like. The way takes 8 ms here, a setting. */
import { createWire } from './wire.js';
import { look } from './scene.js';

const PEOPLE = [['Ana', 0], ['Ben', 1], ['Cem', 2]];
const CALL = { tea: ['Stock.Count', 'tea', 'tea?'], milk: ['Stock.Count', 'milk', 'milk?'], all: ['Stock.CountAll', null, 'everything?'], seven: ['Stock.OnShelf', 7, 'shelf 7?'] };

/* the wire goes on after a photo, so the picture gets a copy of what lies where */
function photo(w) {
  const parts = (l) => l.map((p) => ({ ...p, lump: { ...p.lump } })), lane = (l) => ({ way: l.way.map((p) => ({ ...p })), here: l.here.map((p) => ({ ...p })), form: { ...l.form, parts: parts(l.form.parts) } });
  return { version: w.version, lump: w.lump, t: w.t, dark: w.dark, cut: w.cut, up: lane(w.up), down: lane(w.down), jobs: w.jobs.map((j) => ({ ...j, call: { ...j.call } })), calls: w.calls, errors: w.errors };
}

/* one episode: step() writes down a sentence, a line of code and the picture after it */
function episode(version, always) {
  const w = createWire({ version, far: 8, ...always }), steps = [], book = [], now = { Ana: {}, Ben: {}, Cem: {} };
  const ask = (who, what, o) => { const [method, args, say] = CALL[what], call = w.ask(who, method, args, { short: say, ...o }); book.push(call); now[who] = { say: [o?.short || say], call }; return call; };
  const says = (who, ...say) => { now[who] = { ...now[who], say, got: now[who].call.reply }; };
  const step = (say, at, { ask: question, sound = 'step', key = false, change = (x) => x, ...more } = {}) => {
    const people = PEOPLE.map(([k, tone]) => { const { say: s, call: c, got } = now[k], open = c?.state === 'open'; return { k, name: k, tone, say: s, got, bib: version > 1 && open ? c.number : null, clock: open && c.end < Infinity ? (c.end - w.t) / (c.end - c.at) : null }; });
    const still = change(photo(w)), bars = { calls: book.map((c) => ({ ...c })), span: 160 }; steps.push({ say, at, view: (room) => look(still, room, { people, bars, ...more }), ask: question, sound, key });
  };
  /* the last piece that somebody read, the last job, the message that somebody has got whole */
  const last = (what) => w.news.filter(([k]) => k === what).at(-1)[1];
  return { w, steps, now, ask, says, step, last };
}
/* the moment between two reads: the four bytes are taken, and the letters behind them still lie at the end of the pipe */
const onlyHead = (still) => { const f = still.up.form, first = f.parts[0].lump; still.up.here = [{ ...first, used: 4 }]; still.up.form = { ...f, size: null, body: [], parts: [{ lump: first, from: 0, n: 4 }] }; return still; };
const copy = (o) => ({ ...o }), whole = (m) => ({ size: m.size ?? m.body.length, parts: m.parts.map((p) => ({ ...p, lump: { ...p.lump } })) });

function v0() {
  const e = episode(0), { w, now, ask, says, step, last } = e, A = 'v0-ask', S = 'v0-serve', raw = { raw: true };
  now.Ana.say = ['tea?']; step('Ana sells tea. How much is left? It lies in the stock room, and that is another house.', null, raw);
  const a = ask('Ana', 'tea'); w.tick(3.5); step('Her question becomes a line of text, and goes into the pipe.', [A, 'w.conn.Write', 'Write(request)'], raw);
  w.until(() => w.jobs.length); step('The stock room reads once, and takes what is there. This time it is the whole question.', [S, 'conn.Read(buf)', 'conn.Read(buf)'], { ...raw, desk: { lump: copy(last('job').parts[0].lump) } });
  w.tick(3); step('A function runs over there. It looks at the shelf: three packets of tea.', [S, 'service.Answer', 'service.Answer(ctx, buf[:n])'], raw);
  w.until(() => w.down.way.length); w.tick(4); step('The answer goes back through the same pipe.', [S, 'conn.Write(reply)', 'conn.Write(reply)'], raw);
  w.until(() => a.state === 'done'); says('Ana', `${a.heard} tea`); step('Ana hears 3. She has called a function in another house, as if it were her own.', [A, 'return reply', 'reply[:n]'], { ...raw, sound: 'yes', key: true });
  w.lump = 14; w.up.left = w.down.left = 0; const b = ask('Ben', 'milk'); w.tick(5); step('Ben asks for milk. This time the pipe hands over his question in three lumps.', [A, 'w.conn.Write', 'Write(request)'], { ...raw, key: true });
  w.until(() => w.down.way.length); const got = last('job'); step('It takes the first lump for the whole question. Nobody has told it that more will come.', [S, 'conn.Read(buf)', 'conn.Read(buf)'], { ...raw, desk: { lump: copy(got.parts[0].lump) }, sound: 'no', key: true, gold: ['desk', 'b'],
    ask: { text: 'The first lump is there: 14 letters. **What does the stock room do with it?**', options: [['It waits for the rest', 38], ['It takes that for all of it', 14], ['It asks for more', 0]], truth: got.size } });
  w.tick(5.5); step('Half a question makes no sense, so an error goes back. The other lumps get errors too.', [S, 'conn.Write(reply)', 'conn.Write(reply)'], { ...raw, sound: 'no' });
  w.until(() => b.state === 'done'); says('Ben', 'an error', 'bad'); step('Ben reads once as well. He gets a piece of an error, and cannot read even that.', [A, 'w.conn.Read(reply)', 'Read(reply)'], { ...raw, desk: { lump: copy(b.reply.parts[0].lump), side: 'down' }, sound: 'no', key: true });
  w.tick(14); const c = ask('Cem', 'tea'); w.until(() => c.state === 'done'); says('Cem', 'an error', 'bad'); step('Cem asks for tea, and reads what is left of the errors for Ben. The pipe is full of them.', [A, 'w.conn.Read(reply)', 'Read(reply)'], { ...raw, desk: { lump: copy(c.reply.parts[0].lump), side: 'down' }, sound: 'no' });
  return { steps: e.steps, end: { bad: true, say: '<b>A pipe keeps the order of the letters, but it does not know where a message ends.</b>', go: 'Next: v1, say how long it is' } };
}

function v1() {
  const e = episode(1, { lump: 14 }), { w, now, ask, says, step } = e, W = 'v1-write', R = 'v1-read', A = 'v1-ask', raw = { raw: true };
  now.Ana.say = ['tea?']; const a = ask('Ana', 'tea'); w.tick(2.5); step('The same shop, the same lumps. But now four bytes go first, and they say how long the question is.', [W, 'PutUint32', 'PutUint32(frame, size)'], { ...raw, gold: ['up', 'h'] });
  w.until(() => w.up.form.size); step('The first lump is there. The stock room reads exactly four bytes of it, and the rest has to wait.', [R, 'io.ReadFull(r, header)', 'io.ReadFull(r, header)'], { ...raw, change: onlyHead, gold: ['form', 'h'] });
  step('Now it knows that 37 letters follow, and opens a tray with exactly that many places.', [R, 'make([]byte, size)', 'size'], { ...raw, key: true });
  w.until(() => w.up.form.parts.length > 2); step('The next lump falls into it. The tray is not full yet, so the stock room waits.', [R, 'io.ReadFull(r, body)', 'io.ReadFull(r, body)'], raw);
  w.until(() => w.jobs.length); const full = { full: { up: whole(w.jobs[0]) } }; step('The last lump. Every place is taken, and only now somebody reads the question.', [R, 'return body', 'body'], { ...raw, ...full, sound: 'hit', key: true });
  w.until(() => a.state === 'done'); says('Ana', `${a.heard} tea`); step('Ana hears 3. Her answer had its length in front as well, so the lumps did no harm.', [A, 'return readFrame', 'readFrame(w.conn)'], { ...raw, full: { down: whole(a.reply) }, hands: false, sound: 'yes' });
  w.lump = 1400; w.up.left = w.down.left = 0; const all = ask('Ana', 'all', { patience: 50 }); w.until(() => w.jobs[0]?.done === 3); step('Now Ana asks for everything. That is slow: 20 packets. She waits 50 ms, and not longer.', [A, 'SetDeadline', 'SetDeadline(end)']);
  const b = ask('Ben', 'milk'); w.tick(5); step('Ben wants to know about milk. But only one call may use the pipe, so he stands in line.', [A, 'w.turn.Lock()', 'Lock()'], { gold: null });
  w.until(() => all.state === 'gone'); says('Ana', 'gives up', 'dark'); w.tick(3); step('After 8 packets her time is over. She gives up, and it is Ben who has the pipe now.', [A, 'w.turn.Unlock()', 'Unlock()'], { sound: 'off', key: true });
  const walk = w.jobs[0]; w.until(() => walk.done === 20); w.tick(3); step('But the worker has not heard of it, and counts on. Then an answer comes through the pipe.', null, { walk: copy(walk) });
  w.until(() => b.state === 'done'); says('Ben', `${b.heard} milk`, 'bad'); step('He hears 20. That was the answer for Ana, and nothing on it says so.', [A, 'return readFrame', 'readFrame(w.conn)'], { sound: 'no', key: true,
    ask: { text: 'Ben asked for milk. There are 5 packets. **What does he hear?**', options: [['5', 5], ['20', 20], ['An error', undefined]], truth: b.heard } });
  const c = ask('Cem', 'tea'); w.until(() => c.state === 'done'); says('Cem', `${c.heard} tea`, 'bad'); step('Cem asks for tea and hears 5, before his question has arrived. Every answer is one behind now.', [A, 'return readFrame', 'readFrame(w.conn)'], { sound: 'no' });
  return { steps: e.steps, end: { bad: true, say: '<b>Wrong numbers, and nobody notices.</b> An answer has to say whose it is.', go: 'Next: v2, a number for every call' } };
}

function v2() {
  const e = episode(2), { w, ask, says, step, last } = e, A = 'v2-ask', S = 'v2-serve', R = 'v2-read';
  const all = ask('Ana', 'all', { patience: 50 }); step('Now every call gets a number. Ana asks for everything, and she is number 1.', [A, 'w.last.Add(1)', 'w.last.Add(1)'], { gold: 'bib:Ana', hide: true, bars: null, key: true });
  w.tick(4); step('The question carries the same number, right behind its length.', [A, 'writeFrame(', 'number'], { raw: true, places: 48, gold: ['up', 'n'] });
  const b = ask('Ben', 'milk'), c = ask('Cem', 'tea'); w.tick(5.5); step('Ben and Cem do not stand in line any more. They are 2 and 3, and use the same pipe.', [A, 'writeFrame(', 'writeFrame(']);
  w.until(() => w.jobs.length === 3); step('And every question gets a worker of its own.', [S, 'go func()', 'go func()']);
  w.until(() => w.down.way.length > 1); w.tick(3); const first = w.down.way[0].note.call; step('The answer for Ben is the first. His worker had to look at one shelf only, and Ana still waits.', [S, 'writeFrame(conn, number', 'number'], { key: true, gold: ['down', 'n', first.id],
    ask: { text: 'Ana has asked first, then Ben, then Cem. **Whose answer comes back first?**', options: [['Ana', 'Ana'], ['Ben', 'Ben'], ['Cem', 'Cem']], truth: first.who } });
  w.until(() => b.state === 'done' && c.state === 'done'); says('Ben', `${b.heard} milk`); says('Cem', `${c.heard} tea`); step('Number 2 goes to number 2, and number 3 to number 3. Nobody gets the answer of somebody else.', [R, 'w.open.take(number)', 'take(number)'], { sound: 'yes' });
  w.until(() => all.state === 'gone'); says('Ana', 'gives up', 'dark'); step('After 8 packets the time of Ana is over. She takes her number off.', [A, '<-ctx.Done()', '<-ctx.Done()'], { sound: 'off', key: true });
  const walk = w.jobs[0]; w.until(() => !w.jobs.length); step('He counts the other 12 as well, for nobody. The stock room does not know that Ana is gone.', [S, 'service.Answer', 'service.Answer(ctx, request)'], { walk: copy(walk), sound: 'no',
    ask: { text: 'Ana has given up, and 8 of 20 packets are counted. **How many more does the worker count?**', options: [['None', 0], ['One', 1], ['All 12', 12]], truth: w.wasted } });
  w.tick(6); step('Then the answer comes. It has a 1 in front, and nobody wears that number.', [R, 'w.open.take(number)', 'take(number)'], { walk: copy(walk), gold: ['down', 'n'] });
  w.until(() => w.news.some(([k]) => k === 'stray')); step('So it is thrown away. In v1 the next one would have believed it.', [R, 'if reply != nil', 'reply != nil'], { crash: true, sound: 'hit' });
  const seven = ask('Cem', 'seven'), again = ask('Ben', 'milk'); w.tick(5.5); step('Cem asks what lies on shelf 7. There are only three shelves. And Ben asks for milk again.', [A, 'writeFrame(', 'writeFrame(']);
  w.until(() => w.dark); step('The function panics, and nobody catches that. The whole stock room goes dark.', [S, 'service.Answer', 'service.Answer(ctx, request)'], { crash: true, jolt: 1, sound: 'off', key: true });
  w.until(() => seven.state === 'done' && again.state === 'done'); says('Cem', 'an error', 'bad'); says('Ben', 'an error', 'bad'); step('Ben has done nothing wrong, and his call is gone as well.', [A, 'body, ok := <-reply', 'ok'], { sound: 'no' }); last('panic');
  return { steps: e.steps, end: { bad: true, say: '<b>One bad question, and everybody pays.</b> A call that goes wrong needs a fence around it.', go: 'Next: v3, a fence' } };
}

function v3() {
  const e = episode(3), { w, now, ask, says, step } = e, A = 'v3-call';
  const all = ask('Ana', 'all', { patience: 50 }); w.tick(2.5); step('Ana asks for everything again. This time the question says how long she waits.', [A, 'req.TimeoutMS', 'max(1, left)'], { gold: ['up', 't'] });
  w.tick(4.5); step('It says how much time is left, and not when it is over. The clocks of two houses never agree.', [A, 'time.Until(end)', 'time.Until(end)'], { gold: 'clock:Ana' });
  w.until(() => w.jobs.length); step('Every function has three rings around it now. The outer one counts the call.', ['v3-count', 'c.add(req.Method, 1, 0)', '1, 0'], { ring: 'count', key: true });
  w.until(() => w.jobs[0].done === 2); step('The inner one starts a clock for the worker, with the time that Ana has given.', ['v3-limit', 'context.WithTimeout', 'WithTimeout(ctx, left)'], { ring: 'limit' });
  w.until(() => all.state === 'gone'); says('Ana', 'gives up', 'dark'); step('Her time is over, and she gives up. The worker is at packet 8 and does not know it.', [A, 'return rpc.Do', 'ctx'], { sound: 'off', key: true });
  const walk = w.jobs[0]; w.until(() => !w.jobs.length); step('The worker counts one more, and stops. His clock began a little later, when the question arrived.', ['v3-limit', 'return next(ctx, req)', 'ctx'], { walk: copy(walk), ring: 'limit', sound: 'hit', key: true,
    ask: { text: 'In v2 the worker counted 12 more packets for nobody. **How many are it now?**', options: [['None', 0], ['One', 1], ['All 12', 12]], truth: w.wasted } });
  w.tick(12); const seven = ask('Cem', 'seven'), b = ask('Ben', 'milk'); w.tick(5.5); step('Cem asks for shelf 7 again, and Ben for milk.', [A, 'return rpc.Do', 'rpc.Do(ctx, c.wire, req, result)']);
  w.until(() => w.news.some(([k]) => k === 'caught')); const which = { text: 'The same mistake as in v2. **Who has to pay for it this time?**', options: [['Everybody', 2], ['Only Cem', 1], ['Nobody', 0]], truth: null }; step('Cem alone. The function panics, but the middle ring catches that, and the light stays on.', ['v3-recover', 'p := recover()', 'recover()'], { ring: 'catch', jolt: .4, sound: 'hit', key: true, ask: which });
  w.until(() => seven.state === 'done' && b.state === 'done'); which.truth = [seven, b].filter((c) => c.error !== undefined).length; says('Cem', 'panic: index out of range', 'bad', 'panic'); says('Ben', `${b.heard} milk`); step('Cem hears what went wrong, and Ben hears 5, as if nothing had happened.', ['v3-recover', 'fmt.Errorf', '"panic: %v"'], { sound: 'yes' });
  step('And the outer ring has seen all of it: 3 calls, 2 errors. That is what rings an alarm.', ['v3-count', 'c.add(req.Method, 0, 1)', '0, 1'], { ring: 'count' });
  return { steps: e.steps, end: { say: '<b>Where a message ends, whose answer it is, and when to stop.</b> That is a call over a wire. Now break it.', go: null } };
}

export const stories = [v0, v1, v2, v3];
