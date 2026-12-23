/* The four episodes, one for each version. Each one is a real run of tcp.js over the network of src/wire.c: who is
   confirmed, what waits, what the answers ask for and how wide the window is are asked, not written down. */
import { MSS, RTO, createPair } from './tcp.js';
import { picture } from './picture.js';

export const SENTENCES = ['Ben do not cut the red wire now', 'wait for me I am on the way', 'I will be home at six so stay', 'the cat is not to go on my bed', 'we do not open on Sun till noon', 'do not sell the car till I call', 'pay him only when the work is done'].map((s) => s.split(' '));
const at = (seq) => (seq - 100) / MSS;

/* what a packet in the tube looks like */
export function packet(version, seg, extra = {}) {
  const flags = seg.flags;
  if (extra.from0 && flags === 'A' && !seg.len) return { text: 'heard', short: 'ok', tone: 3, ...extra };
  if (flags === 'S' || flags === 'SA') return { text: 'hello', sub: String(seg.seq), short: 'hi', tone: 3, ...extra };
  if (seg.len) return version ? { text: String(seg.seq), sub: seg.word, ...extra } : { text: seg.word, ...extra };
  if (flags.includes('F')) return { text: 'bye', tone: 3, ...extra };
  return { text: String(seg.ack), need: true, ...extra };
}

/* Ana's row: what she knows about each block */
export function rowOf(version, ana, words, from, count) {
  const row = [], limit = ana.limit() || 8 * MSS;
  for (let i = from; i < from + count && i < words.length; i++) {
    const seq = ana.iss + 1 + i * MSS;
    row.push({ i, word: words[i], state: version === 0 ? (seq < ana.nxt ? 'gone' : 'may') : seq < ana.una ? 'done' : seq < ana.nxt ? 'way' : seq < ana.una + limit ? 'may' : 'later' });
  }
  return row;
}

function episode(version, words, { faults = [], gone } = {}) {
  const p = createPair({ version, faults, gone }), [ana, ben] = p.end, steps = [], points = [[0, 1]], taken = [];
  let written = false;
  const sample = () => { if (version === 3) points.push([p.now, points.at(-1)[1]], [p.now, ana.cwnd / MSS]); };
  const e = {
    p, steps,
    open() { p.open(); },
    write() { written = true; for (const w of words) p.write(w); },
    close(i) { p.close(i); },
    to(t) { while (p.now < t) { p.step(); sample(); } return e; },
    /* show: base, the place of the first packet in the tube. till: blocks after this number are still in the tube.
       none: nothing is in the tube. lost: keys that break now */
    step(say, code, o = {}) {
      const { ask, sound = 'step', key = false, base = null, till = Infinity, ana: anaBox, bob, hole, lost = [], mark, none = false, drop = false, clock = true, window = true, detour } = o;
      const tube = [], rank = [0, 0], early = [];
      /* in the tube, the one that left first is in front */
      /* what is on the way. A packet that is going to be lost is still there for a moment */
      const way = [...p.way, ...p.log.filter((w) => w.fate === 'lose' && p.now - w.at < 100).map((w) => ({ seg: w.seg, from: w.from, left: w.at, at: w.at + 100 }))];
      const full = way.some((w) => w.from === 0 && w.seg.len), order = (w) => Number(w.seg.key.slice(2));
      for (const w of none ? [] : way.sort((a, b) => a.left - b.left || order(a) - order(b))) {
        const back = w.from === 1;
        if (w.at - w.left > 100) continue;                          /* the long way: drawn below */
        if (!back && full && w.seg.flags === 'A' && !w.seg.len) continue;
        const pos = (base === null ? (p.now - w.left) / 100 : base) - rank[w.from]++ * .115;
        if (pos < -.02) continue;                                   /* it has not left yet */
        tube.push({ k: w.seg.key, back, p: pos, from: w.seg.len ? 's:' + at(w.seg.seq) : back ? 'benBox' : 'anaBox', ...packet(version, w.seg, back ? {} : { from0: true }) });
      }
      /* not there yet in this picture: the next one stands nearest to Ben */
      for (const w of p.log) if (w.from === 0 && w.seg.len && w.fate !== 'lose' && w.seg.seq > till && w.at + 100 <= p.now) tube.push({ k: w.seg.key, back: false, p: .97 - (early.push(w) - 1) * .115, ...packet(version, w.seg) });
      const waiting = ben.waiting().filter((h) => h.seq <= till), got = p.got.filter((g) => version === 0 || g.seq <= till);
      const arrived = p.log.some((w) => w.from === 0 && w.seg.len && w.fate !== 'lose' && w.at + 100 <= p.now && w.seg.seq > ben.rcv);
      const una = version ? Math.max(0, Math.floor(at(ana.una))) : 0, f = {
        version, anchor: una, total: words.length, row: rowOf(version, ana, words, 0, words.length),
        window: version && window && !ana.closing && ana.state !== 'closed' && ana.state !== 'syn-sent' && written ? [una, una + ana.limit() / MSS] : null,
        clock: clock && version > 1 && ana.timer && ana.una < ana.end && written ? { i: una, left: (ana.timer - p.now) / RTO } : null,
        tube, detour, lost,
        held: waiting.map((h) => ({ k: h.key, i: at(h.seq), word: h.word })),
        ben: got.map((g, n) => ({ k: got.findIndex((x) => x.key === g.key) < n ? g.key + ':2' : g.key, i: version ? at(g.seq) : n, n: version ? g.seq : undefined, word: g.word, bad: mark?.includes(n) })),
        hole: hole ?? (version && arrived ? at(ben.rcv) : null),
        ana: anaBox, bob, marks: [], crash: lost.length ? lost : undefined, jolt: lost.length ? .5 : 0,
        chart: version === 3 ? { x: [0, 2800], points: points.slice() } : null,
      };
      if (drop) f.tube = f.tube.filter((m) => !lost.includes(m.k));
      f.tube = f.tube.filter((m) => !lost.includes(m.k));
      steps.push({ say, at: code, view: (room) => picture(f, room), ask, sound, key });
    },
    /* the key of the packet that carries the block with this number, the newest one */
    keyOf: (seq) => p.log.filter((w) => w.from === 0 && w.seg.len && w.seg.seq === seq).at(-1)?.seg.key,
    taken,
  };
  return e;
}

const msg = SENTENCES[0], say = (words) => words.join(' ');

function v0() {
  const e = episode(0, msg, { faults: [{ from: 0, nth: 3, fate: 'lose' }] }), S = 'v0-send', I = 'v0-input';
  e.open();
  e.step(`Ana has a message for Ben: **“${say(msg)}”.** The network carries only small packets.`, null, { bob: { tag: ['waiting', 'plain'] } });
  e.write();
  e.step('So Ana cuts the message into packets, one word in each, and sends them off.', [S, 'tcpl_fill(c, c->nxt, s);', 'tcpl_fill'], { base: .86, sound: 'ride', key: true, ana: { act: .9 } });
  const gone = e.p.log.find((w) => w.fate === 'lose').seg;
  e.step(`On the way, the network drops one. It is the packet with **“${gone.word}”**.`, [S, 'c->una = c->nxt;', 'c->una = c->nxt'], { base: .92, lost: [gone.key], sound: 'off', key: true });
  e.to(200);
  const back = e.p.log.filter((w) => w.from === 1).length;
  e.step('The others arrive. Nothing travels back, so **Ana never finds out.**', [I, 'c->rbuf[c->rcv++ % TCPL_BUF] = s->data[i];', 'c->rcv++'], {
    ask: { text: 'One packet is lost. **When does Ana find out?**', options: [['After a short time', 'soon'], ['When Ben reads it', 'read'], ['Never', 'never']], truth: back ? 'soon' : 'never' }, sound: 'soft', key: true });
  const read = e.p.got.map((g) => g.word);
  e.step(`Ben puts the words side by side: **“${say(read)}”.** That is the opposite.`, [I, 'c->rbuf[c->rcv++ % TCPL_BUF] = s->data[i];', 'c->rcv++'], { mark: [1, 2], sound: 'no', key: true, bob: { tag: ['cuts it', 'bad'] } });

  const b = episode(0, msg, { faults: [{ from: 0, nth: 3, fate: 'late' }, { from: 0, nth: 6, fate: 'copy' }] });
  b.open(); b.write(); b.to(60);
  const late = b.p.log.find((w) => w.fate === 'late').seg, twice = b.p.log.find((w) => w.fate === 'copy').seg;
  b.step(`Another day. The network sends **“${late.word}”** the long way round, and copies **“${twice.word}”**.`, null, { base: .86, detour: [{ k: late.key, p: .5, text: late.word }], sound: 'ride' });
  e.steps.push(b.steps.pop());
  b.to(400);
  const mixed = b.p.got.map((g) => g.word);
  b.step(`Ben reads **“${say(mixed)}”.** He takes them as they come.`, [I, 'for (uint32_t i = 0;', 'tcpl_room(c)'], { mark: mixed.map((w, i) => (w !== msg[i] ? i : -1)).filter((i) => i >= 0), sound: 'no', key: true });
  e.steps.push(b.steps.pop());
  return { steps: e.steps, end: { bad: true, say: '<b>Nothing has a number.</b> Ben can\'t see a gap, a copy or a wrong order.', go: 'Next: v1, number the bytes' } };
}

function v1() {
  const e = episode(1, msg, { faults: [{ from: 0, nth: 5, fate: 'lose' }] }), H = 'v1-hello', D = 'v1-data', S = 'v1-send';
  e.open(); e.to(50);
  e.step('Before any word goes out, Ana says hello: **my numbers start at 99.**', null, { base: .5, window: false, sound: 'ride' });
  e.to(150);
  e.step('Ben answers: hello, **mine start at 499**, and next I need your 100.', [H, 'yes->seq = c->iss;', 'c->iss'], { window: false, sound: 'ride' });
  e.to(250);
  e.step('Ana says that she heard him. Three segments, and **both know where the other one starts.**', [H, 'tcpl_ack(c, out);', 'tcpl_ack'], { window: false, key: true, sound: 'yes', ana: { tag: ['connected', 'plain'] }, bob: { tag: ['connected', 'plain'] } });
  e.to(350); e.write();
  e.step('Now every packet carries the number of its first byte: **100, 200, 300** and so on.', [S, 's->seq = c->nxt;', 's->seq = c->nxt'], { base: .86, key: true, sound: 'ride' });
  const gone = e.p.log.find((w) => w.fate === 'lose').seg;
  e.step(`The network drops number **${gone.seq}**. The other seven fly on.`, [S, 'c->nxt += s->len;', 'c->nxt'], { base: .93, lost: [gone.key], sound: 'off', key: true });
  e.to(450);
  const early = e.p.log.filter((w) => w.from === 0 && w.seg.seq > gone.seq && w.seg.len).map((w) => w.seg.key);
  const n = e.p.got.length;
  e.step(`Only **“${say(e.p.got.map((g) => g.word))}”.** ${gone.seq + 100} is not the number he needs, so v1 throws it away, and all behind it.`, [D, 'if (s->seq == c->rcv', 's->seq == c->rcv'], {
    ask: { text: `Number ${gone.seq} is lost, and ${gone.seq + 100} to 800 arrive. **What does Ben read?**`, options: [['Two words, then nothing', 2], ['Seven words with a gap', 7], ['All eight words', 8]], truth: n }, none: true, lost: early, sound: 'no', key: true });
  const asks = e.p.log.filter((w) => w.from === 1 && w.seg.flags === 'A' && w.seg.ack === gone.seq).length;
  e.step(`To each of them Ben answers **next I need ${gone.seq}.** It goes out ${asks} times.`, [D, 'tcpl_ack(c, out);', 'tcpl_ack'], { base: .12 + asks * .115, sound: 'ride' });
  e.to(3400);
  e.step(`Ana hears it and does nothing. Three seconds later, **Ben still waits for ${gone.seq}.**`, [D, 'c->rbuf[c->rcv++ % TCPL_BUF] = s->data[i];', 'c->rcv++'], { key: true, sound: 'no', bob: { tag: ['still waiting', 'bad'] } });
  return { steps: e.steps, end: { bad: true, say: '<b>Now the hole can be seen.</b> But nothing is ever sent a second time.', go: 'Next: v2, send it again' } };
}

function v2() {
  const e = episode(2, msg, { faults: [{ from: 0, nth: 5, fate: 'lose' }] }), D = 'v2-data', R = 'v2-resend', T = 'v2-tick', W = 'v2-wait';
  e.open(); e.write(); e.to(250);
  e.step('The same eight words. But now Ana **keeps every block** until an answer covers it.', null, { base: .86, sound: 'ride', key: true });
  const gone = e.p.log.find((w) => w.fate === 'lose').seg;
  e.step(`The network drops number **${gone.seq}** again.`, null, { base: .92, lost: [gone.key], sound: 'off' });
  e.to(300);
  e.step(`${gone.seq + 100} arrives. It is too early, but Ben keeps it: **it waits behind the hole.**`, [D, 'c->have[n % TCPL_BUF] = 1;', 'c->have'], { till: gone.seq + 100, key: true, sound: 'soft' });
  const asked = e.p.log.filter((w) => w.from === 1 && w.seg.flags === 'A').map((w) => w.seg.ack).slice(-4);
  e.step(`All four ask for **${asked[0]}.** An answer only says where the first hole is.`, [D, 'tcpl_ack(c, out);', 'tcpl_ack'], {
    ask: { text: '500 to 800 arrive too. **What do Ben\'s answers to them ask for?**', options: [[`${gone.seq}, every time`, 'same'], ['500, 600, 700, 800', 'up'], ['He does not answer', 'none']], truth: asked.every((a) => a === gone.seq) ? 'same' : 'up' }, base: .7, sound: 'ride' });
  e.to(800);
  e.step(`A timer runs at Ana. Almost half a second, and no answer has covered ${gone.seq}.`, [T, 'if (!c->timer || now < c->timer)', 'now < c->timer'], { sound: 'soft', ana: { tag: ['waiting', 'plain'] } });
  e.to(900);
  e.step('Time is up. Ana sends **the oldest block again**, under its own number.', [R, 's->seq = c->una;', 's->seq = c->una'], { base: .4, key: true, sound: 'ride' });
  e.to(1000);
  e.step(`${gone.seq} lands, and **everything behind it slides into place together.**`, [D, 'c->rcv++;', 'c->rcv++'], { key: true, sound: 'hit', bob: { tag: ['all there', 'plain'] } });
  e.to(1100);
  e.step(`One answer, **next I need ${e.p.end[0].una}**, turns all of Ana's blocks to stone.`, [D, 'tcpl_ack(c, out);', 'tcpl_ack'], { sound: 'yes' });

  const b = episode(2, msg, { faults: [{ from: 1, nth: 3, fate: 'lose' }] });
  b.open(); b.write(); b.to(300);
  const lostAnswer = b.p.log.find((w) => w.fate === 'lose').seg;
  b.step('Another day, nothing is lost on the way out. Ben answers each block.', [D, 'tcpl_ack(c, out);', 'tcpl_ack'], { base: .8, sound: 'ride' });
  b.step(`Now an answer is lost. The next one says more, so **nothing happens.**`, [D, 'tcpl_ack(c, out);', 'tcpl_ack'], { base: .9, lost: [lostAnswer.key], sound: 'off' });
  b.to(1000);
  b.step(`Ana sent ${b.p.log.filter((w) => w.from === 0 && w.seg.len).length} blocks and repeated none. An answer covers all before it.`, null, { sound: 'yes' });
  e.steps.push(...b.steps);

  e.close(0); e.to(1200); e.close(1); e.to(1400);
  e.step('At the end both say bye. Then **Ana waits**: an old packet may still be on its way.', [W, 'c->state = TCPL_TIME_WAIT;', 'TCPL_TIME_WAIT'], { key: true, sound: 'soft', ana: { tag: [e.p.end[0].state === 'time-wait' ? 'waits' : 'closed', 'plain'], ring: .6 }, bob: { tag: ['closed', 'plain'] } });
  return { steps: e.steps, end: { bad: true, say: '<b>Every byte arrives, once and in order.</b> But each hole costs half a second.', go: 'Next: v3, faster' } };
}

export const LONG = SENTENCES.flat();
function v3() {
  let cut = false;
  const e = episode(3, LONG, { faults: [{ from: 0, nth: 12, fate: 'lose' }], gone: (from, seg) => cut && from === 0 }), L = 'v3-limit', G = 'v3-grow', A = 'v3-answer', Q = 'v3-halve', ana = e.p.end[0];
  e.open(); e.write(); e.to(250);
  e.step('Ana does not know how much the network can carry. So she begins with **one block**.', [L, 'return c->cwnd < c->peer_window', 'c->cwnd'], { base: .5, sound: 'ride' });
  e.to(650);
  e.step(`Each confirmed block widens the window: **one, two, ${['', 'one', 'two', 'three', 'four', 'five'][ana.cwnd / MSS]}.** It doubles every round.`, [G, 'c->cwnd += TCPL_MSS;', 'c->cwnd += TCPL_MSS'], { base: .6, key: true, sound: 'ride' });
  e.to(800);
  e.step(`Soon **${(ana.nxt - ana.una) / MSS} blocks** are on the way, as many as Ben takes at once.`, [L, 'return c->cwnd < c->peer_window', 'c->peer_window'], { base: .86, sound: 'ride' });
  const gone = e.p.log.find((w) => w.fate === 'lose').seg;
  e.step(`The network drops number **${gone.seq}**.`, null, { base: .92, lost: [gone.key], sound: 'off' });
  e.to(900);
  e.step(`The blocks behind it arrive and wait. Each brings the same answer: **${gone.seq}, ${gone.seq}, ${gone.seq}.**`, [A, 'if (s->ack == c->una', 's->ack == c->una'], { base: .75, sound: 'ride', key: true });
  e.to(1000);
  const room = ana.cwnd / MSS;
  e.step(`**At the third equal answer she sends ${gone.seq} again**, and halves her window to ${room}.`, [A, 'if (++c->same == 3)', '++c->same == 3'], {
    ask: { text: 'A block is lost while 8 are on the way. **How wide is the window after that?**', options: [['8, as before', 8], ['4, half of it', 4], ['1, from the start', 1]], truth: room }, base: .42, key: true, sound: 'ride' });
  e.to(1100);
  e.step(`${gone.seq} lands long before any timer. **The waiting words slide into place.**`, [Q, 'c->cwnd = c->ssthresh;', 'c->cwnd = c->ssthresh'], { base: .3, sound: 'hit', key: true });
  e.to(1900);
  e.step(`Now the window grows slowly, **one block each round**. It is at ${Math.floor(ana.cwnd / MSS)}.`, [G, 'c->cwnd += TCPL_MSS * TCPL_MSS / c->cwnd;', 'TCPL_MSS * TCPL_MSS / c->cwnd'], { base: .86, sound: 'soft' });
  cut = true; e.to(2100); cut = false;
  while (ana.cwnd > MSS && e.p.now < 2800) e.to(e.p.now + 10);
  e.step('If nothing at all comes back, the timer fires, and the window **starts at one again.**', ['v3-timeout', 'c->cwnd = TCPL_MSS;', 'c->cwnd = TCPL_MSS'], { base: .4, key: true, sound: 'off' });
  return { steps: e.steps, end: { say: '<b>It fills the network, and backs off when something is lost.</b> Now lose packets yourself.', go: null } };
}

export const stories = [v0, v1, v2, v3];
