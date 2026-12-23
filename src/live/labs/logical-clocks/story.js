/* One episode for each clock: the same morning, the same cake, and Ben's clock is ten seconds slow. Step by step. The
   stamps, the order of the log and the answers to the questions come from clocks.js, never from this text. */
import { YEAR, createChat, knows, relation, show } from './clocks.js';
import { PEOPLE, picture } from './chat.js';

const Q = 'Who ate my cake?', NICE = 'Nice day!', ASK = 'Ask Cem.', ME = 'It wasn’t me!';

function morning(version) {
  const c = createChat(version, PEOPLE, { ahead: { ben: -10 } }), steps = [];
  /* the picture of this moment. coming: [who, line] a message has got there and is not read yet; skip: what is left out on the paper; blank: empty places at the end */
  const shot = ({ coming = null, skip = [], blank = 0, chat = c, ...o } = {}) => {
    const l = chat.events.filter((e) => !skip.includes(e.id)); if (coming) l.push({ id: chat.events.length + 1, who: coming[0], stamp: coming[1].stamp, text: null, of: coming[1], coming: true });
    const log = chat.log(), s = { version, events: l.map((e, i) => ({ ...e, at: l.length - 1 - i + blank })), log, shift: chat.events.length + blank + (coming ? 1 : 0), walls: {}, ahead: { ...chat.ahead }, peek: {}, hurt: chat.wrong(log).map((w) => `log/${w.line.id}`), ...o };
    for (const p of PEOPLE) { s.walls[p] = chat.wall(p); s.peek[p] = chat.clock(p).peek(); } return (room) => picture(s, room);
  };
  const step = (say, at, sound, o = {}, more = {}) => steps.push({ say, at, sound, view: shot(o), ...more });
  /* the arrow from a line to the line that answers it: red when it points up */
  const arrow = (from, to, log = c.log()) => ({ from: from.id, to: to.id, bad: log.indexOf(from) > log.indexOf(to) });
  return { c, step, shot, steps, arrow, write: (t, who, text, to) => { c.now = t; return c.write(who, text, to); }, read: (t, who, line) => { c.now = t; return c.read(who, line); } };
}

export const stories = [
  /* v0: the time of day */
  () => {
    const { c, step, steps, arrow, write, read } = morning(0), EVENT = ['v0-event', 'return Stamp{c.wall(), c.name}', 'c.wall()'], SORT = ['v0-compare', 'cmp.Compare(s.Wall, other.Wall),', 's.Wall, other.Wall'];
    const q = write(10, 'ana', Q); step('Ana’s cake is gone. **She writes to the others: Who ate my cake?**', EVENT, 'step', { late: [q.id], focus: ['e/1'], cake: ['ana'] });
    step('Her clock shows 0:10, so the line gets a 0:10. **The log is sorted by these times.**', SORT, 'step', { focus: ['log/1'], cake: ['ana'] });
    write(11, 'ben', NICE); step('Ben has not seen it yet. He wishes a nice day. **But his clock is ten seconds slow.**', EVENT, 'step', { focus: ['e/2'], note: 'ben', cake: ['ana'] });
    c.now = 12; step('Now Ana’s question reaches Ben, and it brings its time along.', ['v0-receive', 'func (c *Clock) Receive(msg Stamp) Stamp {', 'msg Stamp'], 'ride', { coming: ['ben', q], focus: ['e/3'], cake: ['ana'] });
    const r = read(12, 'ben', q); step(`He does not look at that time. **His own clock says ${show(0, r.stamp)}, and that is what he writes down.**`, ['v0-receive', 'return c.Event()', 'c.Event()'], 'soft', { focus: ['e/3'], cake: ['ana'] });
    const a = write(13, 'ben', ASK, q), log = c.log(); step('**Above the question.** In this log, Ben answers before anybody asked.', SORT, 'no', { focus: ['log/4'], arrows: [arrow(q, a)], cake: ['ana'] }, { key: true, ask: { text: 'Ben answers: Ask Cem. **Where does his answer stand in the log?**', options: [['Below the question', true], ['Above the question', false]], truth: log.indexOf(a) > log.indexOf(q) } });
    step('So it looks as if Ben knew about the cake before Ana wrote. **He is no thief. His clock is slow.**', null, 'off', { arrows: [arrow(q, a)], tags: { [a.id]: 'too early?' }, note: 'ben', cake: ['ana'] });
    const n = c.events[1]; read(14, 'cem', n); const m = write(15, 'cem', ME, n); step('Cem reads Ben’s line and writes: It wasn’t me. His clock is right: 0:15.', EVENT, 'step', { focus: ['e/6'], arrows: [arrow(q, a)], cake: ['ana'] });
    c.now = 16; c.ahead.cem = -10; step('Then Cem’s phone corrects its clock, **and sets it back by ten seconds.**', null, 'ride', { arrows: [arrow(q, a)], note: 'cem', cake: ['ana'] }, { key: true });
    const again = write(18, 'cem', 'Really!', m); step('He writes one more line. **Now even his own two lines are in the wrong order.**', SORT, 'no', { focus: ['log/7'], arrows: [arrow(q, a), arrow(m, again)], cake: ['ana'] }, { key: true });
    return { steps, end: { say: '<b>Two answers stand above their question.</b> No two clocks agree, and one jump is enough. So stop looking at the clock.', go: 'Next: v1, count instead', bad: true } };
  },
  /* v1: one number */
  () => {
    const { c, step, steps, shot, arrow, write, read } = morning(1), COUNT = ['v1-event', 'c.n++', 'c.n++'], MAX = ['v1-receive', 'c.n = max(c.n, msg.N) + 1', 'max(c.n, msg.N) + 1'], cake = ['ana'];
    const q = write(10, 'ana', Q); step('The same morning, without clocks. **Everybody has a counter.** Ana asks, and hers goes to 1.', COUNT, 'step', { focus: ['e/1'], cake }, { key: true });
    const n = write(11, 'ben', NICE); step('Ben wishes a nice day. **He counts for himself, so that is a 1 too.**', COUNT, 'step', { focus: ['e/2'], cake });
    step('Ana’s question reaches Ben, **and brings its number along.**', ['v1-receive', 'func (c *Clock) Receive(msg Stamp) Stamp {', 'msg Stamp'], 'ride', { coming: ['ben', q], focus: ['e/3'], cake });
    const r = read(12, 'ben', q); step(`He takes the larger number, his own or the one that came, **and adds one: ${r.stamp.n}.**`, MAX, 'step', { focus: ['e/3'], cake });
    const a = write(13, 'ben', ASK, q); step(`His answer gets a ${a.stamp.n}. **It stands below the question, whatever his clock says.**`, ['v1-compare', 'cmp.Compare(s.N, other.N),', 's.N, other.N'], 'yes', { focus: ['log/4'], arrows: [arrow(q, a)], cake }, { key: true });
    step('The answer flies back to Ana, with its 3.', ['v1-receive', 'func (c *Clock) Receive(msg Stamp) Stamp {', 'msg Stamp'], 'ride', { coming: ['ana', a], focus: ['e/5'], cake });
    const j = read(14, 'ana', a); step(`Ana had a 1, and the message says 3. **So she jumps to ${j.stamp.n}.**`, MAX, 'step', { focus: ['e/5'], cake });
    const x = read(14, 'cem', n); step('Cem has only got one line, and that is Ben’s: Nice day.', MAX, 'ride', { focus: ['e/6'], cake });
    const m = write(15, 'cem', ME, n); step('He writes: **It wasn’t me.** A strange answer to a nice day.', COUNT, 'step', { focus: ['e/7', 'log/7'], cake });
    const can = relation(1, q.stamp, m.stamp) === 'same'; step('**No.** Ana has a 1 and Cem has a 3. That only says: perhaps he had read it.', null, 'no', { hide: true, arrows: [{ from: q.id, to: m.id, dash: true }], cake, focus: ['log/1', 'log/7'] }, { key: true, ask: { text: 'Nobody sees the left side, only the log. **Can it show that Cem had not read the question?**', options: [['Yes, by the numbers', true], ['No, it can’t', false]], truth: can } });
    /* the same morning once more, but Cem reads Ana's question and not Ben's line */
    const w = morning(1), q2 = w.write(10, 'ana', Q), n2 = w.write(11, 'ben', NICE), r2 = w.read(12, 'ben', q2), a2 = w.write(13, 'ben', ASK, q2), j2 = w.read(14, 'ana', a2), x2 = w.read(14, 'cem', q2), m2 = w.write(15, 'cem', ME, q2); x2.guess = true; void [n2, r2, j2];
    steps.push({ say: m2.stamp.n === m.stamp.n && x2.stamp.n === x.stamp.n ? `If he had read Ana’s question, and not Ben’s line, **he would have a ${m2.stamp.n} as well.**` : 'The numbers would be different.', at: MAX, sound: 'hit', view: shot({ chat: w.c, arrows: [{ from: q2.id, to: m2.id, dash: true }], focus: ['e/6', 'e/7'], cake }) });
    return { steps, end: { say: '<b>Every answer stands below its question.</b> But who knew what? One number can’t tell.', go: 'Next: v2, count everybody', bad: true } };
  },
  /* v2: a number for everybody */
  () => {
    const { c, step, steps, arrow, write, read } = morning(2), COUNT = ['v2-count', 'c.seen[c.name]++', 'c.seen[c.name]++'], MAX = ['v2-receive', 'c.seen[name] = max(c.seen[name], n)', 'max(c.seen[name], n)'], cake = ['ana'];
    const q = write(10, 'ana', Q); step('The same morning. **Now a stamp has three numbers: what I know of Ana, of Ben and of Cem.**', COUNT, 'step', { focus: ['e/1'], cake }, { key: true });
    const n = write(11, 'ben', NICE); step('Ben wishes a nice day. **He knows one thing of his own, and nothing of Ana.**', COUNT, 'step', { focus: ['e/2'], cake });
    step('Ana’s question reaches Ben, and brings all three numbers along.', ['v2-receive', 'func (c *Clock) Receive(msg Stamp) Stamp {', 'msg Stamp'], 'ride', { coming: ['ben', q], focus: ['e/3'], cake });
    read(12, 'ben', q); step('In each column the larger number stays. **Then his own goes up by one.**', MAX, 'step', { focus: ['e/3'], cake });
    const a = write(13, 'ben', ASK, q); step('His answer: 1, 3, 0. **The 1 in front says that he knew Ana’s question.**', ['v2-knows', 'if n > s.Seen[name] {', 'n > s.Seen[name]'], 'yes', { focus: ['log/4'], arrows: [arrow(q, a)], cake }, { key: true });
    const x = read(14, 'cem', n); step('Cem has only got Ben’s line. **So he knows something of Ben, and nothing of Ana.**', MAX, 'ride', { focus: ['e/5'], cake }); void x;
    const m = write(15, 'cem', ME, n); step('**No. There is a 0 for Ana.** He had never seen her question. So how does he know about the cake?', ['v2-knows', 'return false', 'return false'], 'hit', { focus: ['log/6'], tags: { [m.id]: '0 for Ana' }, cake: ['cem', 'slice'] }, { key: true, ask: { text: 'Cem writes: It wasn’t me. **Look at his stamp. Had he read Ana’s question?**', options: [['Yes', true], ['No', false]], truth: knows(m.stamp, q.stamp) } });
    step(relation(2, q.stamp, m.stamp) === 'same' ? 'Each of the two stamps knows something that the other one does not. **So they were written at the same time.**' : '', ['v2-same', 'return !other.Knows(s) && !s.Knows(other)', '!other.Knows(s) && !s.Knows(other)'], 'soft', { focus: ['log/1', 'log/6'], arrows: [{ from: q.id, to: m.id, no: true }], cake: ['cem', 'slice'] });
    const l = [read(20, 'ana', a), read(21, 'ana', m)].map((e) => e.id); c.crowd(997); c.now = 40; const hi = write(40, 'ana', 'Hi!'); step(`Then the group grows. **With 1,000 people, even a short Hi carries ${Object.keys(hi.stamp.seen).length.toLocaleString('en-US')} numbers.**`, ['v2-count', 'return Stamp{c.name, maps.Clone(c.seen)}', 'maps.Clone(c.seen)'], 'off', { skip: l, focus: [`log/${hi.id}`], jolt: 1, cake: ['cem', 'slice'] }, { key: true });
    step('And when did Cem write? **There is no time in these stamps any more.**', null, 'no', { skip: l, focus: [`log/${m.id}`], tags: { [q.id]: 'when?', [n.id]: 'when?', [a.id]: 'when?', [m.id]: 'when?' }, cake: ['cem', 'slice'] });
    return { steps, end: { say: '<b>Cem is caught.</b> v2 knows exactly who knew what. But its stamps are heavy, and they have lost the time.', go: 'Next: v3, the clock returns', bad: true } };
  },
  /* v3: the time, and a small counter */
  () => {
    const { c, step, steps, arrow, write, read } = morning(3), LATEST = ['v3-event', 'c.last = c.latest(c.wall(), c.last.next())', 'c.wall()'], TAKE = ['v3-receive', 'c.last = c.latest(now, c.last.next(), msg.next())', 'msg.next()'], cake = ['ana'], tell = (e) => show(3, e.stamp);
    const q = write(10, 'ana', Q); step('The clocks are back on the wall, **with a small counter behind the time.** Ana asks at 0:10.', LATEST, 'step', { focus: ['e/1'], cake }, { key: true });
    const n = write(11, 'ben', NICE); step(`Ben’s clock is still ten seconds slow. **His Nice day gets a ${tell(n)}.**`, LATEST, 'step', { focus: ['e/2'], note: 'ben', cake });
    c.now = 12; step('Ana’s question reaches Ben. **It says 0:10, and his clock says 0:02.**', ['v3-receive', 'now := c.wall()', 'c.wall()'], 'ride', { coming: ['ben', q], focus: ['e/3'], cake });
    const r = read(12, 'ben', q); step('**The higher time stays, and the counter goes up.** So nothing gets a stamp below its cause.', TAKE, 'step', { focus: ['e/3'], cake }, { key: true, ask: { text: 'The question says 0:10, and Ben’s clock says 0:02. **Which stamp does he write down?**', options: [['0:02', '0:02'], ['0:10+1', '0:10+1'], ['0:12', '0:12']], truth: tell(r) } });
    const a = write(13, 'ben', ASK, q); step(`His answer: ${tell(a)}. **It stands below the question, and the time is nearly right.**`, ['v3-compare', 'cmp.Compare(s.Counter, other.Counter),', 's.Counter, other.Counter'], 'yes', { focus: ['log/4'], arrows: [arrow(q, a)], cake });
    const x = read(14, 'cem', n); step(`Cem gets Ben’s line. **His clock is ahead of all stamps that he knows, so he takes the time: ${tell(x)}.**`, ['v3-latest', 'top := Stamp{Wall: now}', 'Wall: now'], 'ride', { focus: ['e/5'], cake });
    const m = write(15, 'cem', ME, n); step(`He writes: It wasn’t me. **Whoever looks for ${tell(m)} in this log finds it.**`, LATEST, 'step', { focus: ['log/6'], cake });
    c.now = 20; c.ahead.ana = YEAR; step('Then something goes wrong with Ana’s clock: **it jumps to next year.**', null, 'ride', { note: 'ana', cake });
    const y = write(20, 'ana', 'Happy New Year!'); step('She writes: Happy New Year. **Her line carries that wrong time to the others.**', LATEST, 'step', { focus: ['e/7'], cake }, { key: true });
    step('It reaches Ben. **Before he believes a time, he compares it with his own clock.**', ['v3-receive', 'if msg.Wall > now+MaxAhead {', 'now+MaxAhead'], 'ride', { coming: ['ben', y], focus: ['e/8'], cake });
    const no = read(21, 'ben', y); step(no ? 'He believes it.' : 'A year is more than the limit of one minute. **He refuses the line, and his clock stays right.**', ['v3-receive', 'return Stamp{}, tooFarAhead(msg, now)', 'tooFarAhead(msg, now)'], 'off', { crash: ['e/8'], blank: 1, tags: { [y.id]: 'refused' }, dim: [`log/${y.id}`], cake }, { key: true });
    const can = relation(3, q.stamp, m.stamp) === 'same'; step(can ? '' : 'And had Cem read the question? **0:10 and 0:15 only say: perhaps.** To be sure, you need v2.', null, 'soft', { focus: [`log/${q.id}`, `log/${m.id}`], arrows: [{ from: q.id, to: m.id, dash: true }], blank: 1, tags: { [y.id]: 'refused' }, dim: [`log/${y.id}`], cake });
    return { steps, end: { say: '<b>Two numbers: the right order, and nearly the right time.</b> Only who knew what stays a question for v2.', go: null } };
  },
];
