/* The log under traffic, for "Break it" and the missions. Time runs 100 times slower than in a real machine, so that a
   ride to the disk can be seen. One ride takes RIDE milliseconds here: that is a setting of this simulation, not a
   measurement. The records are real (log.js): what is lost after a crash is counted, not assumed. */
import { createLog } from './log.js';
import { FLOORS } from './story.js';

export const RIDE = 5, SLOW = 100;                       // ms of the machine, times slower
const FALL = .8, WRITEBACK = 45, FILE = 156;             // ms for one floor, ms until the system writes by itself, bytes of a full file
const READING = 1150, REMEMBER = 14;                     // on the clock of the visitor: ms to read the log, seconds a result stays
const LEVEL = { program: 1, system: 2, ride: 3, disk: 3 };
const some = (n, one, many = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`, mean = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0);

/* how: what a mission changed in the code (see createLog). same: the machine before the version switch was moved */
export function createLive({ version = 1, rate = 600, wait = 0, how = {}, same = null, random = Math.random } = {}) {
  const log = createLog({ version, segment: FILE, ...how }), sync = how.sync !== false, live = { version, rate, wait, log, result: null, hurt: null };
  let t = 0, next = .4, ids = 0, oks = 0, waits = [], groups = [];              // the clock, the next customer, what was counted
  let queue = [], leaving = [], lost = [], busy = null, ride = null;            // who waits, who has an OK, who gets none, the group at work, the ride under way
  let down = null, reading = null, armed = false, before = null, harm = null, asked = null, shown = 0, events = [];
  let flag = null, forgetAt = 0, writeback = WRITEBACK;
  const tail = () => (log.last()?.col ?? log.next - 1) + 1, waiting = () => queue.length + (busy ? busy.list.length : 0), promised = () => log.all().filter((r) => r.ok && r.n >= log.note);

  /* same traffic, another version: whoever waits stays in the line, and what is on the disk stays there */
  if (same) {
    const list = version && same.version ? same.log.all().filter((r) => r.at === 'disk' && !r.left && !r.hurt) : [], n = list.length ? list.at(-1).n + 1 : same.log.next;
    log.files = [{ first: list[0]?.n ?? n, list }]; log.next = n; log.ids = same.log.ids; ids = same.ids; const end = tail(); queue = same.people().map((p, i) => ({ id: p.id, col: end + i, since: 0 }));
  }

  /* ---------- the log at work ---------- */
  const write = (p) => { const r = log.append(`pay ${log.next}`, { by: p.id }); r.short = String(r.n); p.r = r; };
  const okay = (p) => { p.ok = p.r.ok = true; oks++; waits.push(t - p.since); if (waits.length > 40) waits.shift(); p.until = t + 2.6; leaving.push(p); };
  const start = (own) => { log.ride(); ride = { until: t + RIDE - (own ? 0 : 2 * FALL), own }; };
  function work() {
    if (busy && t >= busy.until) {
      const { phase, list } = busy, then = (p, ms) => { busy.phase = p; busy.until = t + ms; };
      if (phase === 'collect') { busy.list = queue.splice(0, version === 1 ? 1 : 400); busy.list.forEach(write); then('program', FALL); }
      else if (phase === 'program') { log.flush(); if (sync) then('system', FALL); else { list.forEach(okay); busy = null; } }
      else if (phase === 'system') { start(false); then('ride', RIDE - 2 * FALL); }
      else { land(); groups.push(list.length); if (groups.length > 8) groups.shift(); list.forEach(okay); events.push(['soft', Math.min(1, .15 + Math.log2(list.length) * .12)]); busy = null; tidy(); }
    }
    if (!busy && queue.length) { busy = { phase: 'collect', until: t + (version > 1 ? live.wait : 0), list: [] }; if (busy.until <= t) work(); }
  }
  const land = () => { log.land(); ride = null; };
  /* v3: from time to time the shop has saved everything up to the last closed file, and the files before it can go */
  function tidy() { if (version !== 3 || log.files.length < 4 || forgetAt) return; const keep = log.files.at(-2); log.write_note(keep.first); flag = { col: keep.list[0].col, t: `checkpoint ${log.note}` }; forgetAt = t + 9; }

  function step(ms) {
    t += ms; leaving = leaving.filter((p) => p.until > t); if (down || reading) return;
    while (t > next) { next += -Math.log(1 - random() * .98) * 1000 / live.rate; if (queue.length < 420) queue.push({ id: ids++, col: tail() + queue.length, since: t }); }
    if (!version) while (queue.length) { const p = queue.shift(); write(p); okay(p); } else work();
    /* nobody asked for it, but the system writes its memory down once in a while */
    if (version && !sync) { if (ride && t >= ride.until) land(); if (!ride && t > writeback) { writeback = t + WRITEBACK; if (log.on('system').length) start(true); } }
    if (forgetAt && t > forgetAt) { forgetAt = 0; log.forget(); }
    if (armed) tear();
  }

  /* ---------- breaking it ---------- */
  function crash(kind, part = 0) {
    before = { oks: promised(), kind, memory: log.on('program', 'system', 'ride').length }; lost = [...(busy ? busy.list : []), ...queue].filter((p) => !p.ok); for (const p of lost) p.mute = 1;
    if (kind === 'program') log.kill(); else log.plug(part); down = kind; live.result = null; armed = false; queue = []; busy = ride = null; leaving = []; forgetAt = 0; events.push(['off']);
  }
  live.kill = () => { harm = 'kill'; crash('program'); };
  live.plug = () => { harm = 'plug'; crash('power', ride ? .35 + random() * .4 : 0); };
  /* in the middle of a ride, so it waits for one. The last record gets 11 of its bytes to the disk */
  live.tear = () => { harm = 'tear'; armed = true; live.result = null; writeback = Math.min(writeback, t); };
  function tear() {
    if (!version) return crash('power'); if (!ride || ride.until - t > RIDE * .4) return;
    const l = log.on('ride'), all = l.reduce((n, r) => n + r.bytes.length, 0); crash('power', (all - l.at(-1).bytes.length + 11) / all);
  }
  /* one bit of a record that is on the disk. In v3 the record is in a file that is closed already, if there is one */
  live.flip = () => {
    harm = 'flip'; live.result = null; const old = log.all().filter((r) => r.at === 'disk' && !r.left && r.n >= log.note), closed = version === 3 ? old.filter((r) => log.files.at(-1).list.indexOf(r) < 0) : [], from = closed.length ? closed : old, r = from[Math.max(0, from.length - (closed.length ? 4 : 7))];
    if (!r) { live.result = { harm, none: true, empty: version > 0 }; shown = 0; events.push(['result', live.result]); return; } log.flip(r); live.hurt = r; events.push(['step', .2]);
  };
  live.mend = () => { const r = live.hurt; r.bytes = r.bytes.slice(); r.bytes[9] ^= 1; r.hurt = false; live.hurt = null; harm = null; live.restart(); };

  /* start again: the scan of the real bytes says what is left. The result counts when the light has passed over it */
  live.restart = () => {
    const was = before || { oks: promised(), kind: 'program', memory: 0 }, from = log.all()[0]?.col ?? 0, to = tail(), got = log.open(), back = new Set(got.back), gone = got.refused ? [] : was.oks.filter((r) => !back.has(r));
    reading = { t: 0, from, to, tick: new Set(got.back.map((r) => r.id)) }; down = asked = before = null; lost = []; oks -= gone.length; if (!log.note) flag = null;
    reading.result = { harm: live.hurt ? 'flip' : harm, kind: was.kind, memory: was.memory, promised: was.oks.length, broken: gone.length, extra: got.back.filter((r) => !r.ok).length, cut: got.cut, unread: got.unread || [], refused: got.refused, hurt: live.hurt };
    if (!got.refused) live.hurt = null; return reading.result;
  };

  /* ---------- the clock: dt is seconds of the visitor ---------- */
  live.tick = (dt) => {
    if (reading && (reading.t += dt * 1000) > READING) { live.result = reading.result; reading = null; shown = 0; events.push(['result', live.result]); if (live.result.refused) down = 'refused'; }
    shown += dt; if (live.result && !live.result.refused && shown > REMEMBER) live.result = null;
    for (let ms = dt * 1000 / SLOW; ms > 0; ms -= .2) step(Math.min(ms, .2));
  };
  live.events = () => { const l = events; events = []; return l; };
  live.people = () => [...(busy ? busy.list : []), ...queue];
  Object.defineProperties(live, { ids: { get: () => ids }, down: { get: () => down }, reading: { get: () => !!reading }, busy: { get: () => !!(down || reading) }, waiting: { get: waiting }, oks: { get: () => oks } });
  /* [what stands there, is it bad], in the order of lab.meters */
  live.meters = () => {
    const wait = mean(waits), group = mean(groups);
    return [[String(waiting()), waiting() > 20], [!oks ? 'no OK yet' : wait < .5 ? 'none' : `${wait < 10 ? wait.toFixed(1) : Math.round(wait)} ms`, wait > 25], [!version || !sync ? 'no rides' : !group ? 'none yet' : group < 10 ? group.toFixed(1).replace('.0', '') : String(Math.round(group)), false]];
  };

  /* ---------- the picture ---------- */
  live.view = ({ narrow }) => {
    const head = version ? (log.on('program', 'system', 'ride')[0]?.col ?? tail()) : tail(), wait = live.people(), right = Math.max(3, Math.min(narrow ? 26 : 62, (wait.at(-1)?.col ?? head) - head + 3)), columns = Math.max(narrow ? 7 : 12, right * 2), cam = Math.max(0, head - columns * .5), end = cam + columns + 1;
    const people = [...leaving, ...wait, ...lost].filter((p) => p.col > cam - 1 && p.col < end), beam = reading ? cam + (Math.min(end - 1, reading.to) - cam) * Math.min(1, reading.t / READING / .82) : null, bricks = [];
    /* the yellow line: a restart gives back everything left of it. So it stops at the first record that is torn, damaged or not on the disk */
    const all = log.all(), weak = all.find((r) => r.at !== 'disk' || r.left || r.hurt); for (let j = all.length - 1; j >= 0 && all[j].col >= cam - 1.5; j--) { const r = all[j]; if (r.col < end) bricks.push({ k: r.id, col: r.col, lev: LEVEL[r.at], text: null, short: r.short, by: r.by, n: r.n, solid: r.at === 'disk', left: r.left ? r.left / r.bytes.length : 1, hurt: r.hurt, tick: !!reading && reading.tick.has(r.id) && r.col < beam, bytes: null }); }
    const going = ride ? log.on('ride') : [], off = down === 'program' || down === 'refused', state = (i) => (i === 1 && off ? (down === 'refused' ? 'does not start' : 'killed') : (i === 1 || (i === 2 && version)) && down === 'power' ? 'no power' : !version && i > 1 ? 'not used yet' : FLOORS[i][1]);
    return {
      version, quick: true, columns, cam, power: down === 'power' ? 0 : 1, on: [1, off ? 0 : 1, version ? 1 : 0, version ? 1 : 0], ride: (RIDE - 2 * FALL) * SLOW, crash: down === 'power' ? 'power' : down ? 'program' : null, floors: FLOORS.map(([n], i) => [n, state(i)]),
      people: people.map((p) => ({ k: p.id, col: p.col, ok: p.ok, mute: p.mute, hold: !p.r && !p.mute })), bricks: bricks.reverse(), safe: version ? weak?.col ?? tail() : null, more: wait.filter((p) => p.col >= end).length,
      lift: going.length ? { from: going[0].col, to: going.at(-1).col + 1, lev: 3 } : null, beam, sweep: 1, flag: version === 3 && flag && flag.col > cam - 1 ? flag : null, ...(version === 3 ? { files: shelf(log, tail()).filter((f) => f.to > cam - 1) } : {}),
    };
  };

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const is = (text, ...acts) => ({ text, acts });
    if (reading) return is('It starts again, and reads the log from the start.');
    if (down === 'refused') return { ...verdict(live.result, version), acts: [['Bring a good copy', live.mend]] };
    if (down) {
      const n = before.oks.length, text = `${down !== 'power' ? 'The program is killed, and its memory is gone.' : version ? 'The power is gone, and both floors of memory are dark.' : 'The power is gone, and the memory is empty.'} ${n ? some(n, 'person', 'people') : 'Nobody'} heard OK${n ? '' : ' yet'}.`; if (!guessing || !n) return is(text, ['Start it again', live.restart]);
      const say = (i) => () => { const r = live.restart(), ok = i === (r.refused || !r.broken ? 0 : r.broken < r.promised ? 1 : 2); asked = ok ? 'Right.' : 'Not this time.'; events.push([ok ? 'yes' : 'no']); };
      return { text: `${text} **How many of them lose their record?**`, ask: true, acts: [['Nobody', say(0)], ['Some of them', say(1)], ['All of them', say(2)]] };
    }
    if (armed) return is('The hand is on the plug. It waits for the next ride.');
    if (live.hurt) return is('One bit on the disk is wrong now. Nobody notices, because the log only writes. **The next start reads it.**', ['Start it again', () => { crash('program'); live.restart(); }]);
    if (live.result) { const v = verdict(live.result, version); return { text: (asked ? `**${asked}** ` : '') + v.text, bad: v.bad, acts: v.go && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [] }; }
    if (!version) return is('Every payment stays in the memory of the program. Nobody waits, and **nothing is on the disk.**');
    if (!sync) return is('Nobody waits for the disk any more. The system writes its memory down later, when it likes.');
    if (version === 1) return waiting() > 9 && !task ? is('Every record takes a ride of its own, and **the queue grows.**', ['Try v2', () => to(2)]) : is('Every record takes a ride of its own to the disk. Then its writer hears OK.');
    return is(version === 2 ? 'One ride takes everybody who waits. **The more people come, the more of them share it.**' : 'The same rides as in v2. A full file is closed, and old files go after a checkpoint.');
  };
  return live;
}

/* the files of v3 on the disk, for the picture */
export const shelf = (log, end) => log.files.map((f, i) => { const next = log.files[i + 1], from = f.list[0]?.col ?? end; return { k: f.first, from, to: f.list.length ? f.list.at(-1).col + 1 : from + 1, name: `${f.first}.log`, shut: !!next, old: !!next && next.first <= log.note }; });

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => (r.none ? (r.empty ? null : ['none', false, 'Nothing on the disk']) : r.refused ? ['stops', false, 'The log does not start, and says which record is damaged'] : [String(r.broken), r.broken > 0, some(r.broken, 'broken promise')]);

/* what a crash did, in words: { text, bad, go } */
export function verdict(r, version) {
  if (r.none) return { text: r.empty ? 'Nothing is on the disk yet. Wait for the first ride.' : '**v0 has nothing on the disk,** so nothing there can break. It loses everything without that.' };
  const n = some(r.promised, 'OK'), broken = some(r.broken, 'broken promise'), all = r.promised === 1 ? 'its record is' : 'all their records are';
  if (r.refused) return { text: `**The log does not start.** Record ${r.refused.record} of ${r.refused.of} in file ${r.refused.file} is damaged. It cuts nothing off: a person has to bring a good copy.`, bad: true };
  if (!version) return { text: r.promised ? `**${broken}.** ${n}, and not one record is left.` : 'Nobody had heard OK yet.', bad: r.broken > 0, go: 1 };
  if (r.unread.length && !r.broken) return { text: '**No broken promise yet.** But the torn piece is still in the file, and new records go right behind it.' };
  if (r.unread.length) return { text: `**${broken}.** The log stops reading at the old torn piece. What was written behind it is on the disk, but nobody finds it.`, bad: true };
  if (r.hurt && r.broken) return { text: `**${broken}.** The checksum of record ${r.hurt.n} is wrong. v${version} stops reading there, and cuts off the good records behind it too.`, bad: true, go: version === 2 ? 3 : null };
  if (r.broken) return { text: `**${broken}.** These records were only in the memory of the system.`, bad: true };
  if (r.cut.length) return { text: '**No broken promise.** The last record was torn, and the log cut it off. Its writer never heard OK.' };
  if (r.kind === 'power' && r.memory) return { text: `**No broken promise.** What was in memory is gone (${some(r.memory, 'record')}), but nobody had heard OK for it yet.` };
  return { text: `**No broken promise.** ${n}, and ${all} back.${r.extra ? ` ${some(r.extra, 'more record')} came back too: written, but not answered yet.` : ''}` };
}
