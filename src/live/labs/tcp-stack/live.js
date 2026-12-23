/* The small TCP under traffic, for "Break it" and the missions. Both ends are tcp.js. Ana writes one sentence after
   the other, and the tube here lets one packet in every 22 ms, so that they can be watched and pressed. What a
   harm costs is read from what Ben got, not assumed. One second of the visitor is 62.5 ms of the network. */
import { DELAY, MSS, RTO, createEnd } from './tcp.js';
import { picture } from './picture.js';
import { SENTENCES, packet, rowOf } from './story.js';

const SPEED = 62.5, GAP = 22, STEP = 2, ROOM = 3, NARROW = 900, LIFE = 400, LONG = 120;
const secs = (ms) => `${(Math.max(0, ms) / 1000).toFixed(1)} s`, at = (end, seq) => Math.floor((seq - end.iss - 1) / MSS);

export function createLive({ version = 2, loss = 0, how = {}, random = Math.random } = {}) {
  const live = { version, loss, how, result: null };
  let s = 0, left = 0, conn = 0, ana, ben, words, got, index, flights = [], mouth = [[], []], free = [0, 0], events = [], armed = null, watch = null, question = null, asked = null, note = null, shown = 0;
  let read = 0, wrong = 0, resent = 0, ids = 0, sentence = 0, began = 0, last = 0, moved = 0, again = null, crash = [], points = [], reads = [], nextWord = 0, stopAt = Infinity, idle = 0, mine = 0;
  const word = (i) => SENTENCES[(began + Math.floor(i / 8)) % SENTENCES.length][i % 8];

  /* ---------- a connection ---------- */
  function start(iss = 99, quick = true) {
    if (ana) { resent += ana.resent; sentence = began + Math.ceil(words.length / 8); }
    conn++; began = sentence % SENTENCES.length; words = []; got = []; index = new Map(); flights = flights.filter((f) => f.stray); mouth = [[], []]; free = [s, s]; stopAt = Infinity; nextWord = s; moved = s; idle = 0; mine = 0;
    ana = createEnd({ version, iss, how }); ben = createEnd({ version, iss: 499, how }); ben.listen(); send(0, ana.connect(s) || []); points = [[s, 1]];
    if (quick) for (let i = 0; i < 2400 && ana.state !== 'open'; i++) run(STEP);      /* the page starts with a hello that is done */
  }
  function send(from, segs) { for (const seg of segs) { seg.key = `p:${conn}:${++ids}`; mouth[from].push(seg); } }

  /* a segment leaves the mouth of the tube */
  function enter(from, seg) {
    const f = { from, seg, t0: s, dur: DELAY, i: seg.len ? (version ? at(ana, seg.seq) : index.size) : null, conn };
    if (from === 0 && seg.len && !index.has(seg.key)) index.set(seg.key, f.i);
    flights.push(f);
    if (from === 0 && seg.len) {
      if (armed && f.i >= 0 && ripe()) strike(f);
      else if (watch?.harm === 'narrow' && s < watch.until && flights.filter((x) => x !== f && x.from === 0 && x.seg.len && x.lostAt === undefined).length >= ROOM) { f.lostAt = .1; watch.dropped++; }
    }
    if (live.loss && random() * 100 < live.loss) f.lostAt ??= .25 + random() * .5;
  }

  /* ---------- breaking it ---------- */
  /* in v3 a loss shows its best side when enough blocks follow it, so wait a moment for the window to open */
  const ripe = () => version !== 3 || armed.harm !== 'block' || ana.limit() >= 4 * MSS || s - armed.t > 250;
  function strike(f) {
    const { harm } = armed; armed = null; watch = { harm, i: f.i, seq: f.seg.seq, word: f.seg.word, key: f.seg.key, t: s, conn, resent: ana.resent, wrong, dropped: 0 };
    if (harm === 'block') { f.lostAt = Math.max(.45, (s - f.t0) / f.dur + .02); }
    if (harm === 'double') { flights.push({ ...f, dur: DELAY + 60, copy: true }); }
    if (harm === 'late') { f.dur = DELAY + LONG; f.detour = true; }
    if (harm === 'again') {
      const p = f.i % 8; stopAt = Math.max(words.length, f.i + 1); again = { seg: { ...f.seg, key: `old:${++ids}` }, p, t: s, closed: 0 };
      flights.push({ from: 0, seg: again.seg, t0: s, dur: Infinity, i: p, conn, stray: true });
    }
  }
  const arm = (harm) => {
    live.result = null; asked = null; note = null; watch = null; armed = { harm, t: s }; question = harm;
    if (version === 1 && stuck()) start();
    if (harm === 'narrow') { armed = null; watch = { harm, t: s, until: s + NARROW, low: 8, dropped: 0, read, usual: Math.max(20, reads.filter((t) => t > s - NARROW).length), conn, wrong }; events.push(['off']); return; }
    const f = harm === 'again' ? null : flights.find((x) => x.from === 0 && x.seg.len && x.lostAt === undefined && !x.detour && !x.copy && x.conn === conn && (s - x.t0) / x.dur < .3);
    if (f && ripe()) strike(f);
  };
  for (const id of ['block', 'double', 'late', 'narrow', 'again']) live[id] = () => arm(id);

  const finish = (r) => { live.result = { version, harm: watch.harm, word: watch.word, seq: watch.seq, ...r }; watch = null; question = null; shown = 0; events.push(['result', live.result]); };
  const stuck = () => version === 1 && ana.una < ana.nxt && s > moved + 450;
  function follow() {
    const w = watch, since = s - w.t, same = w.conn === conn, past = same && ben.rcv > w.seq;
    if (w.harm === 'narrow' && version === 3) w.low = Math.min(w.low, Math.max(1, Math.floor(ana.limit() / MSS)));
    if (w.harm === 'block') {
      if (version === 0) { if (since > 300) finish({ lost: 1, broken: 1 }); return; }
      if (past) { events.push(['hit']); return finish({ broken: 0, wait: since - DELAY, halved: version === 3 }); }
      /* v1 never sends again. Later versions have: when the repeat is over and the hole is still there, it stays */
      if (version > 1 && ana.resent > w.resent) w.again ??= s;
      if (version === 1 ? since > 500 : (w.again && s > w.again + DELAY + 60) || since > 2000) return finish({ stuck: true, broken: 1 });
    }
    if (w.harm === 'double' && since > 300) { const twice = version === 0 && got.filter((g) => g.key === w.key).length > 1; return finish({ twice, broken: twice ? 1 : 0 }); }
    if (w.harm === 'late') {
      if (version === 0) { if (since > 400) finish({ mixed: true, broken: 1 }); return; }
      if (version === 1) { if (since > 600) finish({ stuck: true, broken: 1 }); return; }
      if (past && since > 300) return finish({ broken: 0, wait: LONG, resent: ana.resent > w.resent });
      if (since > 1500) return finish({ stuck: true, broken: 1 });
    }
    if (w.harm === 'narrow' && s >= w.until) {
      const n = read - w.read, pct = Math.min(100, Math.round((n / w.usual) * 20) * 5);
      if (version === 0) return finish({ lost: w.dropped, broken: w.dropped ? 1 : 0, pct });
      if (version === 1) return finish({ stuck: w.dropped > 0, broken: w.dropped ? 1 : 0, pct });
      return finish({ broken: 0, pct, low: w.low });
    }
    if (w.harm === 'again') {
      const old = got.find((g) => g.key === again?.seg.key);
      if (old) return finish({ old: true, broken: 1, word: old.word }, (again = null));
      if (again?.dropped && got.length > again.p) return finish({ broken: 0 }, (again = null));
      if (since > 2600 && !(again && again.conn === undefined && ana.state === 'time-wait')) { again = null; flights = flights.filter((f) => !f.stray); finish({ broken: 0 }); }
    }
  }
  /* Ana closes after her sentence and connects again. The copy takes so long that it meets the next connection */
  function reconnect() {
    if (!again) return;
    const stray = flights.find((f) => f.stray && f.seg === again.seg), done = again.conn === undefined;
    const quiet = () => !mouth[0].length && !flights.some((f) => !f.stray && f.from === 0 && f.seg.len);
    if (done && !again.closed && words.length >= stopAt && (version ? ana.state === 'open' : quiet())) {
      again.closed = s; if (version) send(0, ana.close(s));
    }
    if (done && again.closed && version && ben.state === 'close-wait' && !ben.closing) send(1, ben.close(s));
    /* the longest life of a packet: after that it arrives, whoever is there */
    if (stray && !stray.released && done && again.closed && s > again.closed + LIFE && ana.state === 'time-wait' && ben.state !== 'last-ack') { stray.released = true; stray.t0 = s - DELAY * .5; stray.dur = DELAY; }
    const over = version ? ana.state === 'closed' : again.closed && s > again.closed + 120;
    if (done && again.closed && over) {
      const iss = again.seg.seq - 1 - again.p * MSS;
      start(version ? iss : 99, false); again.conn = conn; stopAt = Infinity; if (watch) watch.conn = conn;
    }
    if (stray && again.conn === conn && !stray.released && ben.rcv >= (version ? again.seg.seq : again.p * MSS) && ben.rcv > 0) { stray.released = true; stray.t0 = s - DELAY * .8; stray.dur = DELAY * .82; }
  }

  /* ---------- the clock ---------- */
  function run(dt) {
    s += dt;
    /* Ana's program has always more to say, but only a little of it is waiting */
    while (words.length < stopAt && (version ? ana.end - ana.nxt < 2 * MSS && ana.state === 'open' && !ana.closing : ana.state === 'open' && s >= nextWord)) { nextWord = s + GAP; const w = word(words.length); words.push(w); send(0, ana.write(w, s)); }
    for (const from of [0, 1]) if (mouth[from].length && s >= free[from]) { free[from] = s + GAP; enter(from, mouth[from].shift()); }
    for (const f of [...flights]) {
      const q = (s - f.t0) / f.dur;
      if (f.lostAt !== undefined && q >= f.lostAt) { flights.splice(flights.indexOf(f), 1); crash = [f.seg.key]; events.push(['off']); continue; }
      if (q < 1 || !flights.includes(f)) continue;
      flights.splice(flights.indexOf(f), 1);
      if (f.stray && (ben.state === 'listen' || ben.state === 'closed')) { crash = [f.seg.key]; if (again) again.dropped = true; events.push(['off']); continue; }
      const end = f.from ? ana : ben, had = ben.rcv; send(1 - f.from, end.input(f.seg, s));
      if (end === ben) { if (ben.rcv !== had) moved = s; for (const r of ben.readAll()) take(r); }
    }
    for (const [i, end] of [[0, ana], [1, ben]]) send(i, end.tick(s));
    for (const r of ben.readAll()) take(r);
    if (ben.state === 'closed' && ana.state === 'time-wait') ben.listen();
    if (version === 3 && ana.cwnd / MSS !== points.at(-1)?.[1]) points.push([s, points.at(-1)?.[1] ?? 1], [s, ana.cwnd / MSS]);
    if (points.length > 400) points.splice(0, 100);
    reconnect(); if (watch) follow();
    if (!again && !watch && !armed && stuck()) { idle += dt; if (idle > 1200) { start(); note = { text: 'Ana gave up and **connected again**. The new connection starts from the beginning.', t: s }; } }
  }
  function take(r) {
    const i = version ? at(ana, r.seq) : index.get(r.key) ?? mine, bad = version ? r.word !== words[i] : i !== (mine ? last + 1 : 0);
    last = i; read++; if (bad) wrong++; got.push({ k: got.some((g) => g.key === r.key) ? r.key + ':2' : r.key, i: version ? i : mine, n: version ? r.seq : undefined, word: r.word, key: r.key, bad }); mine++; reads.push(s); if (reads.length > 80) reads.shift();
    if (got.length > 40) got.shift();
    if (read % 4 === 0) events.push(['soft', .12]);
  }

  live.tick = (dt) => {
    shown += dt; if (live.result && shown > 14) live.result = null; if (note && s > note.t + 900) note = null;
    if (question && live.guess) return; question = null;
    for (left += dt * SPEED; left >= STEP; left -= STEP) run(STEP);
  };
  live.events = () => { const l = events; events = []; return l; };
  live.changed = () => {};
  Object.defineProperties(live, { busy: { get: () => !!(armed || watch || question) }, ana: { get: () => ana }, ben: { get: () => ben } });
  live.can = (what) => !live.busy && flights.some((f) => `${f.seg.key}` === what.slice(4) && f.lostAt === undefined && !f.stray);
  live.press = (what) => {
    const f = flights.find((x) => `${x.seg.key}` === what.slice(4)); if (!f) return;
    if (f.from === 0 && f.seg.len) { live.result = null; asked = null; armed = { harm: 'block', t: s }; question = 'block'; strike(f); f.lostAt = Math.min(.98, (s - f.t0) / f.dur + .01); return; }
    f.lostAt = (s - f.t0) / f.dur; live.result = null;
    note = { text: f.from ? (version > 1 ? 'You dropped an answer. **Nothing happens:** the next one says more, and covers this one too.' : 'You dropped an answer. The next one says more.') : 'You dropped one of the three hellos. Watch whether it comes again.', t: s };
  };
  live.meters = () => [[String(read), false], [String(wrong), wrong > 0], [String(resent + ana.resent), false]];

  /* ---------- the picture ---------- */
  live.view = (room) => {
    const una = version ? Math.max(0, at(ana, ana.una)) : Math.max(0, words.length - 8), tube = [], detour = [], anchor = version === 0 ? Math.max(0, mine - 4) : una;
    for (const f of flights) {
      if (f.dur === Infinity) { detour.push({ k: f.seg.key, p: .5 + Math.sin(s / 140) * .35, text: f.seg.word }); continue; }
      let q = Math.min(1, (s - f.t0) / f.dur); const look = packet(version, f.seg, f.from ? {} : { from0: true });
      if (f.detour) { if (q > .25 && q < .8) { detour.push({ k: f.seg.key, p: (q - .25) / .55, text: f.seg.word }); continue; } q = q <= .25 ? q * 1.6 : .4 + (q - .8) * 3; }
      tube.push({ k: f.copy ? f.seg.key + 'c' : f.seg.key, back: !!f.from, p: q, from: f.seg.len && version ? 's:' + conn + ':' + at(ana, f.seg.seq) : f.from ? 'benBox' : 'anaBox', press: !live.busy && !f.stray ? 'pkt:' + f.seg.key : undefined, ...look, ...(f.stray ? { tone: 3 } : {}) });
    }
    const open = ana.state === 'open', from = Math.max(0, anchor - 4), list = []; for (let i = 0; i < anchor + 14; i++) list[i] = i < stopAt ? word(i) : '';
    const waiting = ben.waiting(), hole = version && ben.rcv > 0 && (waiting.length || (version === 1 && ana.nxt > ben.rcv && s > moved + 160)) ? at(ana, ben.rcv) : null;
    const wait = ana.state === 'time-wait', jam = stuck();
    const f = {
      version, base: ana.iss + 1, anchor, total: Infinity, pre: 's:' + conn + ':', quick: true, row: rowOf(version, ana, list, from, anchor + 14 - from).filter((b) => b.word),
      window: version && open && !ana.closing ? [una, una + ana.limit() / MSS] : null, clock: version > 1 && ana.timer && open && ana.una < ana.end ? { i: una, left: (ana.timer - s) / RTO } : null,
      tube, detour, held: waiting.map((h) => ({ k: h.key, i: at(ana, h.seq), word: h.word })), ben: got.filter((g) => g.i >= from - 4), hole, crash: crash.length ? crash : undefined, narrow: watch?.harm === 'narrow' && s < watch.until,
      ana: { act: open ? .8 : .3, tag: wait ? ['waits', 'plain'] : ana.state === 'syn-sent' ? ['hello?', 'plain'] : ana.closing && ana.state !== 'closed' ? ['bye', 'plain'] : undefined, ring: wait ? Math.max(0, (ana.timer - s) / 600) : 0 },
      bob: { act: .5, tag: jam ? ['stuck', 'bad'] : undefined }, chart: version === 3 ? { x: [s - 2400, s], points: [...points, [s, points.at(-1)[1]]].filter((p, i, l) => i >= l.length - 1 || l[i + 1][0] > s - 2400).map((p) => [Math.max(p[0], s - 2400), p[1]]) } : null,
    };
    crash = [];
    return picture(f, room);
  };

  /* ---------- in words ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    live.guess = guessing && !task;
    const is = (text, ...acts) => ({ text, acts }), ask = (text, ...l) => ({ text, ask: true, acts: l.map(([w, ok]) => [w, () => { question = null; asked = ok ? 'Right.' : 'Not this time.'; events.push([ok ? 'yes' : 'no']); }]) });
    if (question && live.guess) {
      if (question === 'block') return ask('A packet is lost in the tube. **What happens to its word?**', ['Ben never gets it', version === 0], ['Ben waits for it for ever', version === 1], ['It comes again', version > 1]);
      if (question === 'double') return ask('The network copies a packet. **How often does Ben read its word?**', ['Once', version > 0], ['Twice', version === 0]);
      if (question === 'late') return ask('One packet will take a long way round. **What does Ben read?**', ['Everything, in order', version > 1], ['The words mixed up', version === 0], ['Nothing after a point', version === 1]);
      if (question === 'narrow') return ask('Only three packets fit into the tube now. **What happens?**', ['Words are lost', version === 0], ['It gets stuck', version === 1], ['Slower, but all arrives', version > 1]);
      if (question === 'again') { const lands = version < 2 || !!how.nowait; return ask('Ana will close and connect again. A copy of an old packet is still out. **Does Ben read it?**', ['Yes, in the new message', lands], ['No, nobody expects it', !lands]); }
    }
    if (armed) return is('It waits for the next packet that goes into the tube.');
    if (watch) {
      if (watch.harm === 'block') return is(version === 2 ? `**“${watch.word}”** is gone. The words after it wait at Ben. The clock on Ana's row counts down.` : version === 3 ? `**“${watch.word}”** is gone. Each block behind it brings the same answer back.` : `**“${watch.word}”** is gone from the tube.`);
      if (watch.harm === 'double') return is(`The network has **two of “${watch.word}”** now. One of them is a bit slower.`);
      if (watch.harm === 'late') return is(`**“${watch.word}”** takes the long way round, and the packets behind it arrive first.`);
      if (watch.harm === 'narrow') return is('The tube is narrow now. **A packet that finds three inside is dropped.**');
      if (watch.harm === 'again') return is(!again || again.conn !== undefined ? 'A new connection, with numbers that the old one used too. The old copy is still out.' : ana.state === 'time-wait' ? '**Ana waits** before she connects again. The old copy has nowhere to go.' : `A copy of **“${watch.word}”** is out on a long way round. Ana says bye, and will connect again.`);
    }
    if (live.result) { const v = verdict(live.result); return { text: (asked ? `**${asked}** ` : '') + v.text, bad: v.bad, acts: v.go !== undefined && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [] }; }
    if (note) return is(note.text);
    if (stuck()) return { text: `Ben needs **${ben.rcv}**, and nobody sends it a second time. The connection is stuck.`, bad: true, acts: [['Start again', () => { start(); }]] };
    return is(['Ana streams words to Ben, one in each packet. **Nothing comes back.** Press a packet to lose it.',
      'Every block has a number, and Ben answers with the number he needs next. **Press a block** to lose it.',
      'A block turns to stone at Ana when an answer covers it. **Press a block** in the tube, and watch.',
      'The window is how many blocks may be on the way at once. **Press a block**, and watch the chart.'][version]);
  };
  start();
  return live;
}

const verdict = (r) => {
  const v = r.version, w = `“${r.word}”`, t = secs(r.wait);
  if (r.harm === 'block') {
    if (v === 0) return { bad: true, text: `**${w} is gone.** Ben puts the other words side by side and sees no gap. Nobody sends it again.`, go: 1 };
    if (r.stuck) return { bad: true, text: v === 1 ? `**Stuck.** Ben asks for ${r.seq} again and again. Ana hears it and has no way to send it once more.` : `**Stuck for good.** Ana sends again, but the hole at ${r.seq} stays. Look at the number on the repeat.`, go: v === 1 ? 2 : undefined };
    if (v === 2) return { text: `The timer ran out, **${w}** came again, and the waiting words slid into place. **Ben waited ${t}.**`, go: 3 };
    return { text: r.wait < 400 ? `Three equal answers brought **${w}** back before the timer. **Ben waited ${t}**, and the window was halved.` : `Too few blocks followed for three equal answers, so the timer did it. **Ben waited ${t}.**` };
  }
  if (r.harm === 'double') return r.twice ? { bad: true, text: `**${w} is read twice.** Without numbers Ben can't know that the second one is a copy.`, go: 1 } : { text: `The copy has a number that Ben had already, so he throws it away. **Read once.**` };
  if (r.harm === 'late') {
    if (v === 0) return { bad: true, text: `**The words are mixed up.** ${w} went the long way, and Ben reads it after the ones behind it.`, go: 1 };
    if (r.stuck) return { bad: true, text: `**Stuck.** While ${w} was late, Ben threw the early blocks away. They are never sent again.`, go: 2 };
    return { text: r.resent ? `Three equal answers made Ana send **${w}** again, though it was only late. Ben had one too many and dropped it.` : `The early blocks waited for **${w}**, and Ben read everything in order.` };
  }
  if (r.harm === 'narrow') {
    if (v === 0) return { bad: true, text: `**${r.lost} words are gone.** The narrow part drops what does not fit, and nobody sends it again.`, go: 1 };
    if (r.stuck) return { bad: true, text: '**Stuck.** The first packet that did not fit is lost for good, and Ben waits for it.', go: 2 };
    return v === 2 ? { text: `Ana kept pushing eight at a time into a tube that takes three. **Ben got ${r.pct}% of the usual words.**`, go: 3 } : { text: `After a loss Ana made her window smaller, down to ${r.low === 1 ? 'one block' : `${r.low} blocks`}. **Ben got ${r.pct}% of the usual words.**` };
  }
  return r.old ? { bad: true, text: `**Ben reads ${w} from the old message.** The copy came late, with a number that the new connection was waiting for.`, go: v < 2 ? 2 : undefined } : { text: 'Ana waited before she connected again. **The old copy arrived when nobody expected it**, and was dropped.' };
};

/* one field of the table: [what stands there, is it bad, the same in words] */
export const cell = (r) => (r.none ? null : [r.stuck ? 'stuck' : r.harm === 'block' ? (r.lost ? 'lost' : secs(r.wait)) : r.harm === 'double' ? (r.twice ? 'twice' : 'once') : r.harm === 'late' ? (r.broken ? 'mixed' : 'fine') : r.harm === 'narrow' ? (r.broken ? 'lost' : `${r.pct}%`) : r.broken ? 'old' : 'safe', r.broken > 0, found(r)]);
export const found = (r) => (r.stuck ? 'The connection is stuck' : r.old ? 'An old word in the new message' : r.twice ? 'A word read twice' : r.mixed ? 'Words in the wrong order' : r.lost ? 'Words gone for good' : r.harm === 'block' ? `Ben waited ${secs(r.wait)}` : r.harm === 'double' ? 'The copy was thrown away' : r.harm === 'late' ? 'All in order' : r.harm === 'narrow' ? `${r.pct}% of the usual words` : 'The old copy was dropped');
