/* The four episodes, one for each version. The tape and the groups are real (tape.js): what survives, how many messages
   a search steps over and where a reader goes on is asked, not written down. */
import { createBroker } from './tape.js';
import { TONE, picture } from './picture.js';

export const NAMES = ['Ana', 'Ben', 'Cem', 'Dia', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jon', 'Kim', 'Leo', 'Mia', 'Noa', 'Oli', 'Pia'];
export const SIZES = { flush: 4, bytes: 8 * 19, index: 4 };          // a record of ours has 16 bytes and a name of three letters
export const TITLE = [['orders', 'in the memory of the program'], ['orders', 'one file'], ['orders', 'many files, every 4th message has a tab']];
export const TAPES = ['first tape', 'second tape'];

/* what picture.js wants to know about a tape */
export const facts = (t, version, p, off) => ({ list: t.all().map((m) => ({ ...m, solid: version > 0 && m.n < t.flushed })), end: t.next, files: t.files.map((f) => ({ base: f.base, no: f.no, index: [...f.index] })), name: version === 3 ? `orders ${p}` : TITLE[version][0], sub: version === 3 ? TAPES[p] : TITLE[version][1], off });
export const flag = (broker, p, focus) => ({ tape: p, at: broker.place(p), text: `saved: ${broker.place(p)}`, short: `saved: ${broker.place(p)}`, focus });

function episode(version, more = {}) {
  let ms = 0, ids = 0; const partitions = version === 3 ? 2 : 1, broker = createBroker({ version, ...SIZES, partitions, timeout: 3000 }, () => ms), { tapes } = broker, steps = [], now = { carts: {}, flags: false, shop: {}, off: false, notes: false, focus: null }, orders = [0, 0], idOf = (p, n) => tapes[p].all().find((m) => m.n === n)?.id;
  return { broker, tapes, steps, now, turn: (x) => { ms += x; },
    order(n = 1, p = 0) { for (let i = 0; i < n; i++) { const who = version === 3 ? NAMES[(orders[p]++ * 2 + p) % 16] : NAMES[ids % 16]; tapes[p].append(who.toLowerCase(), { who, id: `${p}.${ids++}` }); } },
    cart(k, name, at, o = {}) { now.carts[k] = { k, name, tape: 0, rail: 0, tone: TONE.mail, ...now.carts[k], lit: false, tag: null, at, sub: `next: ${at}`, ...o }; },
    /* the picture after a step. Everything is copied, because the tape goes on */
    step(say, at, extra = {}) {
      const { ask, sound = 'step', key = false, ...rest } = extra, f = { version, ...more, tapes: tapes.map((t, p) => facts(t, version, p, now.off)), carts: Object.values(now.carts).map((c) => ({ ...c, id: idOf(c.tape, c.at) })), flags: now.flags ? tapes.map((_, p) => flag(broker, p, now.focus === p)) : [], notes: now.notes ? broker.notes.map((n, i, l) => ({ ...n, focus: now.focus !== null && i === l.length - 1 })) : null, shop: { ...now.shop }, ...rest };
      if (f.marks) f.marks = f.marks.map((m) => (typeof m.to === 'number' ? { ...m, to: `m${idOf(m.tape || 0, m.to)}` } : m)); steps.push({ say, at, view: (room) => picture(f, room), ask, sound, key }); now.focus = null;
    } };
}
const send = (n, text, more = {}) => ({ sends: [{ k: `s${n}`, n, text, ms: 700, ...more }] });

function v0() {
  const e = episode(0), { tapes: [t], now, step, order, cart } = e, A = 'v0-append', B = 'v0-read';
  cart('mail', 'Mail', 0); cart('stats', 'Stats', 0, { rail: 1, tone: TONE.stats, off: true, sub: undefined });
  now.shop.tag = ['Ana buys a hat', 'plain']; step('Ana orders in your shop. One program sends her a mail, another one counts the day. Both need this order.', [A, 'func (l *MemLog) Append(', 'payload []byte'], send(0, 'Ana'));
  now.shop.tag = null; order(); step('The order goes to the end of a tape and gets a number: 0.', [A, 'offset := int64', 'len(l.messages)']);
  cart('mail', 'Mail', 0, { lit: true, tag: ['mail to Ana', 'plain'] }); step('Mail wants everything from number 0 on. It reads the order, and Ana gets her mail.', [B, 'func (l *MemLog) Read(', 'from int64'], { sound: 'yes', key: true });
  cart('mail', 'Mail', 1, { lit: false }); step('The order is **still on the tape**. Mail only remembers one number: it goes on at 1.', [B, 'return out, nil'], { key: true });
  order(3); step('Ben, Cem and Dia order too. Their messages get the numbers 1, 2 and 3.', [A, 'l.messages = append(', 'append(l.messages, bytes.Clone(payload))']);
  cart('mail', 'Mail', 3, { lit: true, ms: 1400, tag: ['mail to Dia', 'plain'] }); step('Mail rolls along the tape and does one after the other.', [B, 'for n := from', 'n++'], { sound: 'soft' });
  const got = t.read(0, 100).length; cart('mail', 'Mail', 4, { lit: false }); cart('stats', 'Stats', 0, { off: false, lit: true, tag: ['count: 1', 'plain'] });
  step('All four. Reading took nothing away, so Stats begins at 0 and gets the same messages.', [B, 'out = append(', 'l.messages[n]'], { sound: 'yes', key: true, ask: { text: 'Mail has read all four orders. Only now Stats starts its work. **How many does it still find?**', options: [['None', 0], ['Only the last one', 1], ['All four', 4]], truth: got } });
  order(3); cart('mail', 'Mail', 6, { lit: true, ms: 1200, tag: ['mail to Gus', 'plain'] }); cart('stats', 'Stats', 2, { lit: true, ms: 900, tag: ['count: 3', 'plain'] }); step('More orders come. Each reader has its own place and its own speed, and nobody waits for anybody.', [B, 'for n := from', 'n := from']);
  cart('stats', 'Stats', 0, { lit: true, ms: 900, tag: ['count: 1', 'plain'] }); step('Did Stats count wrong? It rolls back to 0 and reads the whole day again.', [B, 'func (l *MemLog) Read(', 'from int64'], { sound: 'ride' });
  t.kill(); now.off = true; cart('mail', 'Mail', 6, { lit: false }); cart('stats', 'Stats', 0, { lit: false });
  step('Then the program with the tape is killed. It was only in memory, **so all seven orders are gone.**', null, { crash: true, sound: 'off', key: true, jolt: 1 });
  now.off = false; cart('mail', 'Mail', 0, { sub: 'next: 6', tag: ['Where is 6?', 'bad'] }); step('Mail still knows that it goes on at 6. But the new tape is empty, and there is no 6 on it.', [B, 'if from < 0 || from > end {', 'from > end'], { sound: 'no' });
  return { steps: e.steps, end: { bad: true, say: '<b>The readers are fine, but the tape is gone.</b> It has to be in a file.', go: 'Next: v1, a file' } };
}

function v1() {
  const e = episode(1, { rails: 1, legend: true, wide: 11.8 }), { tapes: [t], now, step, order, cart } = e, A = 'v1-append', F = 'v1-flush', S = 'v1-scan', flush = t.flush;
  now.shop.tag = ['Ana buys a hat', 'plain']; order(); step('The same shop. Now every order goes to the end of a file.', [A, 'l.write(offset, payload)', 'l.write(offset, payload)']);
  now.shop.tag = ['OK, number 0', 'plain']; step('The shop hears OK at once. But the system still holds the order in its memory: that is **glass**.', [A, 'return offset, nil'], { sound: 'yes', key: true });
  now.shop.tag = null; t.flush = () => {}; order(3); step('Three more orders. Now four messages wait for the disk.', [A, 'waiting := l.next', 'l.next - l.flushed']);
  t.flush = flush; t.flush(); step('Four are enough for one flush. They reach the disk together, and turn into **stone**.', [F, 'l.file.Sync()', 'l.file.Sync()'], { sound: 'hit', key: true });
  order(2); now.shop.tag = ['OK, number 5', 'plain']; step('Eli and Fay order. Both hear OK, and their two messages are glass.', [A, 'return offset, nil']);
  const gone = t.plug(), left = t.next; now.off = true; now.shop.tag = null; now.shop.off = true;
  step('Four. The last two were never on the disk, although Eli and Fay heard OK.', null, { crash: true, jolt: 1, sound: 'off', key: true, ask: { text: 'Now the power fails. All six people heard OK. **How many orders are left?**', options: [['Six', 6], ['Four', 4], ['None', 0]], truth: left } });
  now.off = false; now.shop.off = false; step('The power is back. The log reads its file from the front and counts what is whole. The next number is 4.', ['v1-open', 'l.next++'], { beam: { at: 3, ms: 1300 }, sound: 'ride' });
  order(4); step('Four new orders come and are flushed. The file grows and grows.', [A, 'l.next++'], { sound: 'soft' });
  cart('stats', 'Stats', 6, { tone: TONE.stats, tag: ['message 6?', 'plain'] }); step('Stats asks for message 6. But where is it? The file has no list of its messages.', [S, 'for len(out) < max {']);
  const { steps } = t.find(6); cart('stats', 'Stats', 6); step('So the light starts at the front, and steps over every message before it.', [S, 'if m.Offset < from {', 'm.Offset < from'], { beam: { at: 2 }, sound: 'soft' });
  cart('stats', 'Stats', 6, { lit: true }); step(`Found, after stepping over **${steps} messages**. For number 6 that is nothing.`, [S, 'out = append(out, m)'], { beam: { at: 6, ms: 900 }, marks: [{ k: 'found', to: 6, text: `${steps} steps`, tone: 'plain' }], key: true, sound: 'yes' });
  return { steps: e.steps, gone, end: { say: '<b>The file survives.</b> But for message 1,000,000 the light walks over a million others.', go: 'Next: v2, cut the tape' } };
}

function v2() {
  const e = episode(2, { frame: .76, rails: 1, wide: 14.8 }), { tapes: [t], now, step, order, cart } = e, C = 'v2-append', N = 'v2-note', D = 'v2-read';
  order(8); step('Eight orders are on the tape, and the file is full.', [C, 'l.sizes.SegmentBytes', 'l.last().size >= l.sizes.SegmentBytes']);
  order(); step('So the tape is cut. The next order starts a new file, and the file is named after it: 8.', [C, 'l.newFile()', 'l.newFile()'], { key: true, sound: 'hit' });
  step('Every fourth message gets a tab: a note that says where in the file it starts.', [N, 's.index = append(', 'entry{offset, pos}'], { tab: 8 });
  order(5); step('More orders. Now there are 14 of them, in two files.', [C, 'offset, err := file.Append', 'file.Append(payload)'], { sound: 'soft' });
  cart('stats', 'Stats', 13, { tone: TONE.stats, tag: ['message 13?', 'plain'] }); const { steps, file, from } = t.find(13);
  step('**One.** Let us see how it gets there.', [D, 'func (l *SegmentLog) Read(', 'from int64'], { sound: 'yes', key: true, ask: { text: 'Stats asks for message 13. **How many messages does the light step over now?**', options: [['Thirteen', 13], ['Five', 5], ['One', 1]], truth: steps } });
  step(`First the file. File ${file} is the last one that begins before 13, so the first eight messages don't matter.`, [D, 'l.fileOf(from)', 'l.fileOf(from)'], { beam: { at: file } });
  step(`Then the tab. ${from} is the last one before 13. The light jumps there.`, [D, 'file.find(from)', 'file.find(from)'], { tab: from, beam: { at: from, ms: 260 }, sound: 'ride' });
  cart('stats', 'Stats', 13, { lit: true }); step('One step, and it is there. With a million messages it is **never more than three**.', [D, 'file.scan(start, from', 'start, from'], { beam: { at: 13 }, key: true, sound: 'yes' });
  delete now.carts.stats; t.drop(8); step('The shop needs no orders from last week. A whole old file goes at once, and no other message moves.', ['v2-drop', 'os.Remove(', 'os.Remove(old.file.Name())'], { sound: 'off', key: true });
  cart('mail', 'Mail', 11, { lit: true, tag: ['mail to Leo', 'plain'] }); step('Mail has sent mails for 8, 9 and 10, and works on 11.', [D, 'out = append(out, part...)'], { sound: 'soft' });
  delete now.carts.mail; step('Then Mail crashes. Its place was in its own memory, and nowhere else.', null, { sound: 'off', jolt: .6, crash: ['cart:mail'] });
  cart('mail', 'Mail', 8, { tag: ['Where was I?', 'bad'] }); step('It starts again and asks where it was. The log does not know. It has never heard of its readers.', [D, 'func (l *SegmentLog) Read(', 'from int64'], { sound: 'no' });
  cart('mail', 'Mail', 8, { lit: true, tag: ['mail to Ida, again', 'bad'] }); step('So it begins with the oldest message, and three people get the same mail again.', [D, 'part, err := file.scan', 'start, from'], { hurt: [8, 9, 10], sound: 'no', key: true });
  return { steps: e.steps, end: { say: '<b>Every message is found in a few steps.</b> But nobody keeps the place of a reader.', go: 'Next: v3, keep the place' } };
}

function v3() {
  const e = episode(3), { broker: b, now, step, order, cart } = e, P = 'v3-poll', C = 'v3-commit', M = 'Mail 1'; order(5, 0); order(4, 1); now.flags = true; b.join('m1');
  cart('m1', M, 0); step('Mail is back, and now **the broker keeps its place**: a bookmark in the tape. The first one is at 0.', [P, 'r.broker.FetchOffset(', 'r.broker.FetchOffset(r.group, r.topic, partition)']);
  cart('m1', M, 1, { lit: true, ms: 900, tag: ['mail to Cem', 'plain'] }); step('Mail takes three messages and works on them, one after the other.', [P, 'if err := work(m)', 'work(m)'], { sound: 'soft' });
  cart('m1', M, 3); step('Three mails are out. The bookmark is still at 0, because Mail saves only when the work is done.', [P, 'next := place', 'place + int64(len(msgs))'], { sound: 'soft' });
  b.save('m1', 0, 3); now.focus = 0; step('Now it saves its place, and the bookmark moves to 3.', [P, 'r.broker.CommitOffset(', 'r.broker.CommitOffset(r.id, done)'], { key: true, sound: 'yes' });
  now.notes = true; now.focus = 0; step('That note is a message too. It goes to a small tape of its own, straight to the disk: tape 0, place 3.', ['v3-save', 'b.places.Append(note)', 'b.places.Append(note)']);
  cart('m1', M, 4, { lit: true, tag: ['mail to Ida', 'plain'], ms: 900 }); step('Mail does the messages 3 and 4 as well.', [P, 'if err := work(m)', 'work(m)'], { sound: 'soft' });
  delete now.carts.m1; step('Both mails are out. But before it can save, Mail crashes.', null, { sound: 'off', jolt: .6, crash: ['cart:m1'] });
  e.turn(3001); b.join('m1'); const start = b.place(0); cart('m1', M, start, { lit: true, tag: ['mail to Gus, again', 'bad'] });
  step(`At ${start}, where the bookmark is. Two people get their mail twice, but nobody is forgotten.`, [P, 'r.broker.FetchOffset(', 'r.broker.FetchOffset(r.group, r.topic, partition)'], { hurt: [3, 4], key: true, sound: 'no', ask: { text: 'Mail has done 5 messages, and the bookmark is at 3. **Where does it start again?**', options: [['At 0', 0], ['At 3', 3], ['At 5', 5]], truth: start } });
  b.save('m1', 0, 5); now.focus = 0; cart('m1', M, 5); step('This time it gets to the saving. **Every message is done at least once**, and sometimes twice.', [P, 'r.broker.CommitOffset(', 'r.broker.CommitOffset(r.id, done)'], { sound: 'yes' });
  b.join('m2'); cart('m2', 'Mail 2', 0, { tape: 1, lit: true, tag: ['mail to Ben', 'plain'] }); step('A second reader joins the group. They share the work: **each tape has one reader**.', ['v3-owns', 'g.members[partition%n]', 'partition%n'], { key: true, sound: 'hit' });
  b.save('m2', 1, 4); order(1, 0); cart('m2', 'Mail 2', 4); cart('m1', M, 5, { lit: true, tag: ['mail to Kim', 'plain'] }); step('A new order comes to the first tape, and Mail 1 begins with it.', [P, 'r.broker.Consume(', 'r.broker.Consume(r.topic, partition, place, max)'], { sound: 'soft' });
  cart('m1', M, 5, { off: true, aside: true, sub: undefined, tag: ['no sign of life', 'dark', 'left'] }); order(1, 0); e.turn(2000); b.beat('m2'); e.turn(1500); step('Then Mail 1 hangs. The next order comes, but for three seconds nobody hears from Mail 1. So it is out.', ['v3-group', 'now.Sub(m.seen)', 'b.cfg.MemberTimeout'], { sound: 'off' });
  if (!b.owns('m2', 0)) throw new Error('Mail 2 should read both tapes'); cart('m2', 'Mail 2', 5, { tape: 0, lit: true, tag: ['mail to Kim', 'plain', 'right', 'Kim'] }); step('Mail 2 reads both tapes now, and goes on at the bookmark.', ['v3-owns', 'g.members[partition%n]', 'partition%n'], { key: true });
  b.save('m2', 0, 7); now.focus = 0; cart('m2', 'Mail 2', 7); step('It does 5 and 6, and moves the bookmark to 7.', [C, 'g.places[', 'p.Offset'], { sound: 'yes' });
  const answer = b.save('m1', 0, 6); cart('m1', M, 5, { off: false, aside: true, sub: undefined, tag: ['save place 6', 'plain', 'left'] }); step('Mail 1 wakes up. It does not know that time has passed, and wants to save its old place: 6.', [P, 'r.broker.CommitOffset(', 'r.broker.CommitOffset(r.id, done)']);
  cart('m1', M, 5, { aside: true, sub: undefined, tag: [answer === 'ok' ? 'saved' : 'refused', 'bad', 'left'] }); step('The broker says no: this tape has another reader now. The bookmark stays at 7, and nothing goes back.', [C, 'return ErrNotOwner', 'ErrNotOwner'], { key: true, sound: 'no' });
  return { steps: e.steps, end: { say: '<b>A tape, and a bookmark for every group.</b> That is the core of Kafka. Now try to break it.', go: null } };
}

export const stories = [v0, v1, v2, v3];
