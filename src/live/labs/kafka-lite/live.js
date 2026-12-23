/* The log under traffic, for "Break it" and the missions. The tapes and the group are those of tape.js: what is lost or
   comes twice is counted, not assumed. Seconds are the visitor's own. */
import { createBroker } from './tape.js';
import { TONE, picture } from './picture.js';
import { NAMES, SIZES, facts, flag } from './story.js';

export const WORK = .2;                                  // seconds of a reader for one message
const FLY = .4, SILENT = 3, KEEP = 4, PAUSE = 1.3;       // seconds of an order on its way, seconds without a sign of life, files that v2 keeps, seconds until a reader asks again
const some = (n, one = 'message', many = one + 's') => `${n} ${n === 1 ? one : many}`;

/* how: what a mission changed. saveFirst: a reader saves its place before the work. anybody: everybody may save a place */
export function createLive({ version = 1, rate = 3, flush = 4, batch = 4, how = {}, same = null, random = Math.random } = {}) {
  const live = { version, rate, flush, batch, result: null }, sizes = { version, ...SIZES, flush, partitions: version === 3 ? 2 : 1, timeout: SILENT * 1000, anybody: how.anybody };
  let t = 0, ids = 0, next = .2, events = [], shown = 0, down = null, question = null, asked = null, armed = null, watch = null, crash = null, search = null, eye = null;
  const broker = createBroker(sizes, () => Math.round(t * 1000)), { tapes } = broker, history = [], air = [], write = (who, p) => { history.push(who); return tapes[p].append(who.toLowerCase(), { who, id: `${version}.${p}.${ids++}`, done: 0 }); };
  const tapeOf = (i) => (version === 3 ? i % 2 : 0); let orders = 0;
  for (const who of same ? same.history : NAMES.slice(0, version === 3 ? 14 : 9)) write(who, tapeOf(orders++)); for (const x of tapes) if (version) x.flushed = Math.max(x.flushed, x.next - (x.next % flush)); trim();

  /* ---------- the readers ---------- */
  const readers = version === 3 ? [1, 2].map((i) => ({ k: 'm' + i, name: 'Mail ' + i, id: 'm' + i, tape: i - 1, tone: TONE.mail })) : [{ k: 'mail', name: 'Mail', rail: 0, tone: TONE.mail, place: Math.max(tapes[0].start(), tapes[0].next - 2) }, { k: 'stats', name: 'Stats', rail: 1, tone: TONE.stats, place: Math.max(tapes[0].start(), tapes[0].next - 5), wake: 1.5 }], mail = readers[0];
  if (version === 3) { readers.forEach((r) => broker.join(r.id)); tapes.forEach((x, p) => { broker.places[p] = Math.max(0, x.next - 3); if (x.flushed < broker.places[p]) x.flush(); }); }
  for (const x of tapes) for (const m of x.all()) if (m.n < (version === 3 ? 1e9 : mail.place)) m.done = 1; if (version === 3) tapes.forEach((x, p) => x.all().forEach((m) => { m.done = m.n < broker.place(p) ? 1 : 0; }));

  /* v0 to v2: a reader keeps its place itself */
  function walk(r, dt) {
    const x = tapes[0]; if (r.place > x.next) r.place = x.next; if (r.place < x.start()) { r.missed = (r.missed || 0) + x.start() - r.place; r.place = x.start(); } if (r.wake > t) { r.on = null; return; }
    if (r.on) { if ((r.left -= dt) > 0) return; if (r === mail) r.on.done++; r.place++; r.on = null; }
    if (r.place < x.next) { r.on = x.tail(r.place)[0]; r.left = r === mail ? WORK : WORK * .45; } else if (r !== mail) r.wake = t + 3.4;
  }
  /* v3: the loop of reader.go. Ask what is mine, go on at the saved place, work, save */
  function poll(r, dt) {
    const j = r.job; if (r.hang) return; if (r.wait > t) return;
    if (j) {
      if ((r.left -= dt) > 0) return; if (j.i < j.list.length) { j.list[j.i].done++; j.i++; r.left = WORK; if (j.i < j.list.length) return; if (r.woken) { question = 'wake'; r.left = .5; return; } }
      const place = j.from + j.list.length, was = broker.place(j.p), said = how.saveFirst ? 'ok' : broker.save(r.id, j.p, place); r.job = null; r.at = place; r.wait = t + (tapes[j.p].next - place < live.batch ? PAUSE : .06); if (r.woken) return late(r, j, place, was, said); if (said !== 'ok') r.wait = t + .4; return;
    }
    if (!broker.beat(r.id)) broker.join(r.id); const mine = broker.mine(r.id); r.mine = mine; if (mine.length && !mine.includes(r.tape)) r.tape = mine[0]; r.at = mine.length ? broker.place(r.tape) : r.at; const turn = mine.length > 1 && mine[0] === r.last ? [...mine].reverse() : mine;
    for (const p of turn) {
      const from = broker.place(p), list = tapes[p].read(from, live.batch); if (!list?.length) continue; r.job = { p, from, list, i: 0 }; r.tape = r.last = p; r.left = WORK; if (how.saveFirst) broker.save(r.id, p, from + list.length);
      if (watch && watch.p === p && watch.harm === 'trip') { const w = watch; watch = null; for (const m of w.open) if (m.n < from) m.never = true; finish({ harm: 'trip', twice: Math.max(0, w.done - from), broken: w.open.filter((m) => m.n < from).length, missed: true, from }); } return;
    }
    r.wait = t + .1;
  }
  function trim() { if (version === 2) while (tapes[0].files.length > KEEP) tapes[0].drop(tapes[0].files[1].base); }

  /* ---------- breaking it ---------- */
  const finish = (r) => { live.result = { version, ...r }; shown = 0; if (eye) eye.until = t + (version < 3 && mail.was > mail.place ? 7 : 3.5); events.push(['result', live.result]); };
  const left = () => tapes.reduce((n, x) => n + x.all().length, 0);
  /* the program or the power is gone. First it is dark, and one can guess. Then one sees what is left */
  const off = (harm) => { live.result = null; asked = null; search = null; eye = null; down = { harm, t: 0, had: left(), glass: tapes.reduce((n, x) => n + (version ? x.next - x.flushed : x.next), 0) }; air.length = 0; events.push(['off']); if (down.had) question = 'left'; };
  live.kill = () => off('kill'); live.plug = () => { live.result = null; asked = null; armed = { harm: 'plug', t: 0 }; };
  function light() {
    const { harm } = down, gone = tapes.flatMap((x) => (harm === 'kill' ? x.kill() : x.plug())); crash = gone.map((m) => 'm' + m.id); down.lost = gone; down.after = 1.1; if (gone.length) events.push(['no']); finish(down.had ? { harm, lost: gone.length, broken: gone.length, had: down.had } : { harm, none: true });
  }
  function start() {
    down = null; next = t + .5; crash = null; if (version === 3) { broker.restart(); readers.forEach((r) => { r.job = null; r.hang = false; broker.join(r.id); r.wait = t + .5; }); } else for (const r of readers) { r.on = null; r.place = Math.min(r.place, tapes[0].next); }
  }
  /* a reader crashes in the middle of its work */
  live.trip = () => { live.result = null; asked = null; armed = { harm: 'trip', t: 0 }; }; live.sleep = () => { live.result = null; asked = null; armed = { harm: 'sleep', t: 0 }; };
  function strike() {
    const { harm, t: waited } = armed, j = mail.job; if (harm === 'plug') { if (glass() < 2 && waited < 2.2 && live.flush > 1) return; armed = null; return off(harm); } if (version === 3 ? !j || (harm === 'trip' && waited < 4 && (j.i < 1 || j.list.length < 2)) : !mail.on) return; armed = null;
    if (harm === 'trip') {
      crash = ['cart:' + mail.k]; events.push(['off']); if (version === 3) { watch = { harm, p: j.p, done: j.from + j.i, open: j.list.slice(j.i), saved: broker.place(j.p) }; eye = { n: j.from }; mail.gone = true; mail.job = null; mail.id = mail.k + '.' + ids++; mail.wait = t + 1.2; } else { mail.gone = true; mail.was = mail.place; mail.on = null; mail.wake = t + 1.4; watch = { harm }; } question = 'trip';
    } else if (version === 3) { mail.hang = true; watch = { harm, p: j.p, since: t, place: j.from + j.list.length }; eye = { n: j.from + j.i }; events.push(['off']); }
    else { mail.hang = true; eye = { n: mail.place }; mail.wake = t + 3.2; watch = { harm, was: mail.place }; events.push(['off']); }
  }
  /* what happens after it, and when it is over */
  function follow() {
    if (mail.gone && (version === 3 ? mail.wait : mail.wake) <= t) { mail.gone = false; crash = null; if (version < 3) { const from = tapes[0].start(), again = mail.was - from; mail.place = from; watch = null; eye = { n: () => mail.place }; finish({ harm: 'trip', again, broken: again, from }); } else mail.at = broker.place(mail.tape); }
    if (watch?.harm !== 'sleep') return; if (version < 3) { if (mail.wake <= t) { mail.hang = false; const n = tapes[0].next - watch.was; watch = null; finish({ harm: 'sleep', broken: 0, behind: n }); } return; }
    if (mail.hang && t - watch.since > SILENT + .5 && (broker.place(watch.p) >= watch.place + 2 || t - watch.since > 11)) { mail.hang = false; mail.woken = true; mail.left = WORK; events.push(['step', .3]); }
  }
  function late(r, j, place, was, said) { r.woken = false; r.said = said; r.saidAt = t; r.wait = t + 1.6; watch = null; const now = broker.place(j.p); events.push([said === 'ok' ? 'no' : 'step', .2]); finish({ harm: 'sleep', broken: Math.max(0, was - now), twice: j.list.filter((m) => m.done > 1).length, place, was, now, said }); }

  /* ---------- the clock ---------- */
  function step(dt) {
    t += dt; if (armed) { armed.t += dt; strike(); }
    if (down) { if (down.after === undefined) { if ((down.t += dt) > .9) light(); } else if ((down.after -= dt) < 0) start(); return; }
    while (t > next) { next += (.45 + random() * 1.1) / live.rate; air.push({ k: 'o' + ids++, who: NAMES[orders % 16], p: tapeOf(orders++), t: 0 }); }
    for (const o of air) if ((o.t += dt / FLY) >= 1) { const x = tapes[o.p], f = x.flushed; write(o.who, o.p); if (x.flushed > f) events.push(['soft', .25]); trim(); } while (air.length && air[0].t >= 1) air.shift();
    follow(); for (const r of readers) { if (r.gone) continue; if (version === 3) poll(r, dt); else if (!r.hang) walk(r, dt); }
    if (search && (search.t += dt) > search.long + 3.5) search = null; if (eye && (eye.until < t || (version < 3 && !mail.gone && mail.place >= mail.was))) eye = null;
  }
  live.tick = (dt) => { shown += dt; if (live.result && shown > 13) live.result = null; if (question && live.guess) return; question = null; for (let x = dt; x > 1e-6; x -= .02) step(Math.min(x, .02)); };
  live.events = () => { const l = events; events = []; return l; };
  live.changed = (id) => { if (id === 'flush') { sizes.flush = live.flush; for (const x of tapes) if (version && x.next - x.flushed >= live.flush) x.flush(); } };
  Object.defineProperties(live, { busy: { get: () => !!(down || armed || watch || mail.gone || question) }, history: { get: () => history }, time: { get: () => t }, broker: { get: () => broker } });

  /* press a message: the light looks for it */
  live.can = (what) => what.startsWith('find:') && !down; live.press = (what) => { const [, p, n] = what.split(':').map(Number), f = tapes[p].find(n); if (!f) return; search = { p, n, ...f, t: 0, long: Math.min(1.9, .25 + f.steps * .07) }; live.steps = f.steps; };
  const behind = () => (version === 3 ? tapes.reduce((n, x, p) => n + x.next - broker.place(p), 0) : tapes[0].next - mail.place), glass = () => tapes.reduce((n, x) => n + (version ? x.next - x.flushed : x.next), 0);
  live.meters = () => [[String(Math.max(0, behind())), behind() > 14], [String(glass()), !version && glass() > 0], [live.steps === undefined ? 'press one' : String(live.steps), live.steps > 20]];

  /* ---------- the picture ---------- */
  live.view = (room) => {
    const look = eye ? (typeof eye.n === 'function' ? eye.n() : eye.n) : undefined, part = (x) => { const end = Math.max(0, x.next - 24); return look === undefined || look - 4 >= end ? x.tail(end) : [...x.tail(Math.max(0, look - 4)).filter((m) => m.n < Math.min(look + 14, end)), ...x.tail(end)]; };
    const f = { version, quick: true, press: !down, wide: version === 3 ? 13.6 : 14, legend: version > 0 && version < 3, look, ahead: .86, tapes: tapes.map((x, p) => ({ ...facts({ ...x, all: () => part(x) }, version, p, !!down), files: x.files.slice(-6) })), shop: { off: down?.harm === 'plug', act: Math.min(1, live.rate / 8) }, crash, carts: [], jolt: 0 };
    for (const r of readers) {
      if (r.gone) continue; const j = r.job, at = version === 3 ? (j ? j.from + Math.min(j.i, j.list.length - 1) : r.at ?? 0) : r.place, p = version === 3 ? (j ? j.p : r.tape) : 0, on = version === 3 ? j && j.i < j.list.length && !r.hang && r.wait <= t : r.on && !r.hang, m = tapes[p].tail(at)[0], again = on && r !== readers[1] - 0 && m && m.done > 0 && (version === 3 || r === mail);
      const idle = version === 3 && !j && !r.hang && r.mine && !r.mine.length, out = (r.hang && version === 3 && !broker.owns(r.id, p)) || idle, said = r.saidAt !== undefined && t - r.saidAt < 1.6; f.carts.push({ k: r.k, name: r.name, tape: p, rail: r.rail || 0, tone: r.tone, at, id: m?.n === at ? m.id : undefined, lit: !!on && !down, off: r.hang, aside: out || r.woken || said, sub: r.hang ? 'silent' : idle ? 'no tape' : `next: ${at}`,
        tag: said ? [r.said === 'ok' ? `saved: ${live.result?.place ?? ''}` : 'refused', 'bad', 'right'] : r.woken && j && j.i === j.list.length ? [`save place ${watch?.place ?? ''}`, 'plain', 'right'] : again ? ['again', 'bad'] : null });
    }
    f.hurt = tapes.flatMap((x, p) => x.tail(Math.max(0, x.next - 40)).filter((m) => m.done > 1 || m.never).map((m) => p * 1000 + m.n)); const never = tapes.flatMap((x) => x.tail(Math.max(0, x.next - 40))).find((m) => m.never); if (never) f.marks = [{ k: 'never', to: 'm' + never.id, text: 'never done', tone: 'bad' }];
    if (version === 3) { f.flags = tapes.map((_, p) => flag(broker, p, false)); f.notes = broker.notes.slice(-9); }
    if (search) { const first = Math.max(search.from, tapes[search.p].next - 13), q = Math.min(1, search.t / search.long); f.beam = { tape: search.p, at: q < 1 ? Math.floor(first + (search.n - first) * q) : search.n, ms: 70 }; f.tab = version === 2 && search.t < search.long + 1.4 ? search.from : undefined; if (q >= 1) { const m = tapes[search.p].tail(search.n)[0]; if (m?.n === search.n) f.marks = [...(f.marks || []), { k: 'found', to: 'm' + m.id, text: some(search.steps, 'step'), tone: 'plain' }]; } }
    if (!down) f.sends = air.map((o) => ({ k: o.k, tape: o.p, n: tapes[o.p].next + air.filter((q) => q.p === o.p).indexOf(o), t: o.t })); return picture(f, room);
  };

  /* ---------- in words ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    live.guess = guessing && !task; const is = (text, ...acts) => ({ text, acts }), ask = (text, ...l) => ({ text, ask: true, acts: l.map(([w, ok]) => [w, () => { question = null; asked = ok ? 'Right.' : 'Not this time.'; events.push([ok ? 'yes' : 'no']); }]) });
    if (question && live.guess) {
      if (question === 'left') { const lost = down.harm === 'kill' ? (version ? 0 : down.had) : down.glass; return ask(`${down.harm === 'kill' ? 'The program with the tape is killed.' : 'The power is gone.'} **How many of the ${some(down.had)} are left?**`, ['All of them', !lost], ...(version ? [['Only the stone ones', lost > 0 && lost < down.had]] : []), ['None', lost === down.had]); }
      if (question === 'trip') return version === 3 ? ask(`Mail 1 crashes. It has done everything before ${watch.done}, and the bookmark is at ${watch.saved}. **Where does the next reader go on?**`, ...(watch.done > watch.saved ? [[`At ${watch.saved}`, true], [`At ${watch.done}`, false]] : [[`At ${watch.saved}`, true]]), ['At 0', false]) : ask(`Mail crashes at message ${mail.was}, and starts again. **Where does it go on?**`, [`At ${mail.was}`, false], [`At ${tapes[0].start()}`, true]);
      if (question === 'wake') return ask(`Mail 1 woke up, finished its old work, and wants to save its place: ${watch.place}. The bookmark is at ${broker.place(watch.p)}. **What does the broker do?**`, ['It says no', true], ['It moves the bookmark back', false]);
    }
    if (down && down.after === undefined) return is(down.harm === 'kill' ? 'The program with the tape is killed. Its memory is gone.' : 'The power is gone, and with it everything that was only in memory.');
    if (armed) return is(armed.harm === 'plug' ? 'The plug comes out as soon as something is only in memory.' : 'It waits until the reader is in the middle of its work.');
    if (watch?.harm === 'trip') return is(version === 3 ? 'Mail 1 has crashed. The group waits three seconds for a sign of life. Then its tape goes to somebody else.' : 'Mail has crashed, and a new one starts. Its place was in its own memory.');
    if (watch?.harm === 'sleep') return is(version < 3 ? 'Mail hangs. New orders come, and **the tape waits for it.**' : mail.woken ? (mail.job?.i < mail.job?.list.length ? 'Mail 1 wakes up. It does not know that time has passed, and goes on with its old work.' : `Mail 1 has finished its old work, and wants to save its old place: ${watch.place}.`) : broker.owns(mail.id, watch.p) ? 'Mail 1 hangs in the middle of its work. The group waits three seconds for a sign of life.' : 'Mail 1 is out of the group. **Mail 2 reads both tapes now.**');
    if (live.result) { const v = verdict(live.result, how); return { text: (asked ? `**${asked}** ` : '') + v.text, bad: v.bad, acts: v.go !== undefined && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [] }; }
    if (search && search.t > search.long) return is(version === 0 ? `Message ${search.n} is there at once, because the list is in memory. **For how long?**` : version === 1 ? `Message ${search.n} was found after **${some(search.steps, 'step')}**. The search always begins at the front of the file.` : `The search jumped to the tab ${search.from}, and then it took **${some(search.steps, 'step')}** to message ${search.n}.`, ...(version === 1 && search.steps > 8 && !task ? [['Try v2', () => to(2)]] : []));
    if (behind() > 14 && !task) return version < 3 ? is(`Mail is **${some(behind())} behind**. It does five messages a second, and more are coming. Nothing is lost: the tape waits.`, ...(live.rate > 4 ? [['Try two readers: v3', () => to(3)]] : [])) : is(`The group is **${some(behind())} behind**, even with two readers. Nothing is lost: the tapes wait.`);
    return is(['Two readers on one tape, each at its own speed. **Reading takes nothing away.** Press a message to look for it.', 'Every order goes to the end of the file. **Glass is only in memory**, and a flush turns it into stone. Press a message to look for it.', 'The tape is cut into files, and old files are thrown away. Press a message: **the search jumps to a tab.**', 'Two tapes and one group: each tape has one reader. **The bookmark shows what the group has done and saved.**'][version]);
  };
  return live;
}

const verdict = (r, how) => {
  if (r.none) return { text: 'The tape is empty. Wait for the first orders.' };
  if (r.harm === 'kill' || r.harm === 'plug') {
    if (!r.version) return { bad: true, text: `**${some(r.lost, 'lost message')}.** The whole tape was in the memory of the program. A file would have kept it.`, go: 1 }; if (r.harm === 'kill') return { text: 'Nothing is lost. The system had every message already, and it writes its memory to the disk by itself.' };
    return r.lost ? { bad: true, text: `**${some(r.lost, 'lost message')}.** ${r.lost === 1 ? 'It was' : 'They were'} glass: only in memory, although ${r.lost === 1 ? 'its writer' : 'their writers'} heard OK. All the stone is still there.` } : { text: 'Nothing is lost. In this moment every message was on the disk.' };
  }
  if (r.harm === 'trip') { if (r.version < 3) return { bad: r.again > 0, text: `**${some(r.again)} a second time.** Mail kept its place in its own memory, so now it starts at the oldest message.`, go: 3 }; if (r.broken) return { bad: true, text: `**${some(r.broken)} that nobody does.** They were ticked off before the work, and the next reader starts behind them.` }; return { text: `The next reader goes on at the bookmark, ${r.from}. ${r.twice ? `**${some(r.twice)} ${r.twice === 1 ? 'comes' : 'come'} twice**, because Mail 1 had not saved.` : 'This time nothing comes twice.'} Nobody is forgotten.` }; }
  if (r.version < 3) return { text: `Nothing is lost. ${some(r.behind, 'order')} came in the meantime, the tape kept them, and Mail goes on where it was.` };
  return r.broken ? { bad: true, text: `**The bookmark goes back from ${r.was} to ${r.now}.** ${some(r.broken)} that ${r.broken === 1 ? 'was' : 'were'} done and saved ${r.broken === 1 ? 'comes' : 'come'} again.` } : { text: `The broker says no, because the tape has another reader now. **The bookmark stays at ${r.was}.** ${r.twice ? `${some(r.twice)} ${r.twice === 1 ? 'was' : 'were'} done twice, because Mail 1 had not saved.` : 'Mail 1 joins again.'}` };
};

/* one field of the table: [what stands there, is it bad, the same in words] */
export const cell = (r) => (r.none ? null : r.twice !== undefined && !r.broken ? [String(r.twice), false, found(r)] : [String(r.broken), r.broken > 0, found(r)]);
export const found = (r) => (!r.broken && r.twice ? `${some(r.twice)} twice, none lost` : !r.broken ? 'Nothing lost, nothing repeated' : r.lost ? some(r.lost, 'lost message') : r.missed ? `${some(r.broken)} not done` : `${some(r.broken)} again`);
