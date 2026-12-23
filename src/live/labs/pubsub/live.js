/* The broker under traffic, for "Break it" and the missions. Goals fall by chance, the readers work, and what is lost,
   late or wrong is read from the readers of broker.js, not assumed. */
import { MATCHES, createWorld, scoreAt } from './broker.js';
import { facts, picture } from './picture.js';

const SLOW = 8, SLOWFOR = 20, AWAY = 5, BACK = 14;
const some = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`, colour = (m) => MATCHES[m].toLowerCase();

export function createLive({ version = 1, rate = 14, full = 'drop', how = {}, random = Math.random } = {}) {
  const w = createWorld({ version, full, how }), paper = w.readers[1], live = { version, rate, full, result: null };
  let next = 1.2, events = [], shown = 0, watch = null, question = null, asked = null, armed = null, reopen = null, flash = null;
  if (how.slowPaper) paper.work = 5;
  const pick = () => Math.floor(random() * 3);
  const goal = (match = pick(), more) => { const m = w.goal(match, more); flash = { match, at: w.t }; return m; };

  /* ---------- breaking it ---------- */
  const fresh = () => { live.result = null; asked = null; };
  const watching = (harm, more) => { watch = { harm, at: w.t, lost: new Set(), back: new Set(), ...more }; question = harm; events.push(['off']); };
  live.slow = () => { fresh(); paper.work = SLOW; watching('slow', { until: w.t + SLOWFOR, lostBefore: w.lost, lateBefore: w.late }); };
  /* two goals of one match, one right after the other. It waits until the tube of the newspaper has room for both */
  const pair = (harm) => { armed = null; const match = pick(), a = goal(match, harm === 'name' ? { bad: true } : {}), b = goal(match); watching(harm, { match, ids: [a.id, b.id], arm: harm === 'down' }); };
  live.down = () => { fresh(); armed = { harm: 'down', at: w.t }; };
  live.name = () => { fresh(); armed = { harm: 'name', at: w.t }; };
  live.crash = (i = 1) => { fresh(); armed = { harm: 'crash', i, at: w.t }; };
  live.leave = () => { fresh(); armed = { harm: 'leave', at: w.t }; };
  const close = () => { armed = null; watching('leave', {}); w.leave(paper); if (!how.stuck) reopen = w.t + BACK; };
  function strike() {
    if (armed.harm === 'down' || armed.harm === 'name') { if (paper.box.left || paper.box.items.length <= w.broker.limit - 2 || w.t - armed.at > 25) pair(armed.harm); return; }
    if (armed.harm === 'leave') { if (w.broker.full !== 'block' || !version || w.sender?.waits === 'paper' || w.t - armed.at > 25) close(); return; }
    const r = w.readers[armed.i];
    if (!r.hands || r.away > w.t || w.t - r.hands.since < r.hands.work * .4) { if (w.t - armed.at > 20) armed = null; else if (!r.hands && !r.box.left && !w.pipe.length && w.t - armed.at > 1.5) goal(); return; }
    const m = r.hands.m; armed = null; watching('crash', { i: w.readers.indexOf(r), match: m.match, ids: [m.id] }); w.crash(r, AWAY);
  }

  /* ---------- what became of it ---------- */
  const finish = (more) => { const r = { version, harm: watch.harm, match: watch.match, ...more }; watch = null; live.result = r; shown = 0; events.push(['result', r]); };
  const holds = (r, id) => r.hands?.m.id === id || r.box.items.some((m) => m.id === id) || w.pipe.some((m) => m.id === id) || w.sender?.m.id === id;
  function follow() {
    const h = watch.harm;
    if (h === 'leave') {
      if (w.t < watch.at + 10) return; const stuck = w.pipe.filter((m) => w.t - m.at > 6).length; return finish({ stuck, broken: stuck });
    }
    if (h === 'slow') {
      if (w.t < watch.until) return; paper.work = how.slowPaper ? 5 : 3;
      if (paper.box.items.length > (version ? 1 : 0) && w.t < watch.until + 20) return;
      const lost = w.lost - watch.lostBefore, late = w.late - watch.lateBefore; return finish({ lost, late, broken: lost + late + watch.back.size });
    }
    const r = h === 'crash' ? w.readers[watch.i] : paper;
    if (w.t < watch.at + 4 || r.away > w.t || watch.ids.some((id) => holds(r, id))) return;
    const lost = watch.lost.size, back = watch.back.size;
    return finish({ lost, back, broken: lost + back });
  }
  /* the server fails once: the first goal of the watched pair that the newspaper works on */
  function hiccup() { if (watch?.arm && paper.hands && watch.ids.includes(paper.hands.m.id)) { paper.failNext = 1; watch.arm = false; } }
  function hear() {
    for (const [kind, who, m] of w.events) {
      if (kind === 'goal') events.push(['soft', .3]);
      if (kind === 'retry') events.push(['ride']);
      if (kind === 'dead') events.push(['hit']);
      if (kind !== 'lost' && kind !== 'back') continue;
      events.push(['no']);
      if (watch && (watch.harm === 'slow' || (watch.ids?.includes(m.id) && who === (watch.harm === 'crash' ? w.readers[watch.i].id : 'paper')))) watch[kind].add(m.id);
    }
    w.events.length = 0;
  }
  function step(dt) {
    if (w.t > next) { next = w.t + (.6 + .8 * random()) * 60 / live.rate; if (!watch || !['down', 'name'].includes(watch.harm)) goal(); }
    hiccup(); if (armed) strike(); w.step(dt); hear(); if (watch) follow();
    if (reopen && w.t > reopen) { reopen = null; paper.box = w.broker.box(); paper.shows = MATCHES.map((_, i) => ({ n: w.goals[i], old: false, missed: 0, score: scoreAt(w.goals[i]) })); }
  }

  goal(0); goal(1);
  live.tick = (dt) => {
    shown += dt; if (live.result && shown > 14) live.result = null; if (question && live.guess) return; question = null;
    for (let x = dt; x > 1e-6; x -= .1) step(Math.min(x, .1));
  };
  live.events = () => { const l = events; events = []; return l; };
  live.changed = (id) => { if (id === 'full') w.broker.full = live.full; };
  Object.defineProperties(live, { busy: { get: () => !!(armed || watch || question) }, time: { get: () => w.t }, world: { get: () => w } });
  live.can = (what) => { const [k, i] = what.split(':'); return k === 'reader' && !live.busy && !!w.readers[i]?.hands; };
  live.press = (what) => live.crash(+what.split(':')[1]);
  const wrong = () => w.readers.reduce((n, r) => n + (r.box.left ? 0 : MATCHES.filter((_, i) => w.wrong(r, i)).length), 0);
  live.meters = () => { const line = w.pipe.length + (w.sender && version ? 1 : 0); return [[String(line), line > 2], [String(w.lost), w.lost > 0], [String(wrong()), wrong() > 0]]; };

  live.view = (room) => picture(facts(w, { quick: true, press: !live.busy, goal: flash && w.t - flash.at < .9 ? flash.match : undefined }), room);

  /* ---------- in words ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    live.guess = guessing && !task; const is = (text) => ({ text, acts: [] });
    const ask = (text, ...l) => ({ text, ask: true, acts: l.map(([t, ok]) => [t, () => { question = null; asked = ok ? 'Right.' : 'Not this time.'; events.push([ok ? 'yes' : 'no']); }]) });
    const waits = version === 0 || w.broker.full === 'block';
    if (question && live.guess) {
      if (question === 'slow') return ask(`The newspaper gets slow: ${SLOW} seconds for one goal. **Who gets goals late, or not at all?**`, ['Only the newspaper', !waits], ['All three readers', waits]);
      if (question === 'down') return ask('A match scores twice, and the newspaper fails on the first try. **What does it show when it is done?**', ['The newest score', version !== 2], ['The older score', version === 2]);
      if (question === 'name') return ask('A goal has a name that the newspaper cannot read. **What becomes of it?**', ['It is thrown away', version < 2], ['It waits as a dead letter', version >= 2], ['It is tried for ever', false]);
      if (question === 'crash') return ask(`A reader crashes while it works on a ${colour(watch.match)} goal. **What becomes of that goal for it?**`, ['It is gone', version < 2], ['It comes again', version >= 2]);
      if (question === 'leave') return ask('The newspaper closes. **What happens to the app and the bar?**', ['They go on', !how.stuck], ['They stop too', !!how.stuck]);
    }
    if (armed) return is(armed.harm === 'leave' ? 'The newspaper is about to close. It waits for a moment when the sender has to do with it.' : armed.harm === 'crash' ? 'It waits until the reader is in the middle of a goal.' : 'It waits until the tube of the newspaper has room, and then a match scores twice.');
    if (watch) {
      if (watch.harm === 'slow') return is(w.t < watch.until ? `The newspaper needs ${SLOW} seconds for a goal now. ${version === 0 ? 'The sender waits for it, goal after goal.' : waits ? 'Its tube fills, and then **the sender waits.**' : 'Its tube fills, and then **copies fall on the floor.**'}` : 'The newspaper is fast again, and works off what waits.');
      if (watch.harm === 'down') return is(watch.arm ? `Two ${colour(watch.match)} goals in a row. The server of the newspaper will say no to the first one.` : version >= 2 ? `The first ${colour(watch.match)} goal failed and waits for its next try. **Watch the second one.**` : `The first ${colour(watch.match)} goal failed, and nothing has kept it.`);
      if (watch.harm === 'name') return is(version >= 2 ? 'This goal fails every time. It waits 1, 2 and 4 seconds, then it goes to the dead letters.' : 'This goal fails, and there is nothing to keep it.');
      if (watch.harm === 'crash') return is(version >= 2 ? 'The reader is down and has said nothing. After 10 seconds its goal is given out again.' : 'The reader is down. Look for its goal: it is in no tube.');
      if (watch.harm === 'leave') return is(how.stuck && w.sender ? '**The sender stands still.** It waits for room in a tube that nobody will ever empty.' : 'The newspaper is gone. The app and the bar go on.');
    }
    if (live.result) { const v = verdict(live.result); return { text: (asked ? `**${asked}** ` : '') + v.text, bad: v.bad, acts: v.go !== undefined && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [] }; }
    if (w.sender?.waits && version && !task) return is('A tube is full, so **the sender waits** with its goal, and everything behind it waits too.');
    return is(['Goals fall by chance. **The sender brings each one to every reader** and waits. Press a reader to crash it.', 'Each reader has a tube with room for 4. **The sender puts in a copy and goes on.** Press a reader to crash it.', 'A goal stays until a reader says done. **A dotted ring keeps its place.** Press a reader to crash it.', 'Each tube has a lane for each match. **Only one goal of a match is out at a time.** Press a reader to crash it.'][version]);
  };
  return live;
}

const verdict = (r) => {
  const v = r.version;
  if (r.harm === 'slow') {
    if (!r.broken) return { text: 'The newspaper was slow and nothing was lost. Its tube had room for all that came.' };
    if (r.late && !r.lost) return { bad: true, text: `**${some(r.late, 'goal')} reached the app or the bar late.** The sender waited for the newspaper, and everybody behind it waited too.`, go: v === 0 ? 1 : undefined };
    return { bad: true, text: `**The newspaper lost ${some(r.lost, 'goal')}.** Its tube was full. The others did not notice anything.` };
  }
  if (r.harm === 'down') {
    if (r.back) return { bad: true, text: '**The score went back in time.** The second goal passed the failed one, and then the old one came back and stayed.', go: v === 2 ? 3 : undefined };
    if (r.lost) return { bad: true, text: '**The first goal is gone** for the newspaper. The work failed, and nobody had the goal any more.', go: 2 };
    return { text: 'The second goal waited behind the failed one. **First the old score, then the new one.**' };
  }
  if (r.harm === 'name') return r.lost ? { bad: true, text: '**The goal is gone**, and the name with it. Nobody can find out what was wrong.', go: 2 } : { text: 'Four tries, then the goal went to the **dead letters**. It is kept, and the others were not stopped.' };
  if (r.harm === 'crash') {
    if (r.back) return { bad: true, text: '**It came again, but too late.** A newer goal of the same match had passed it, and the score went back.', go: v === 2 ? 3 : undefined };
    if (r.lost) return { bad: true, text: '**The goal is gone.** The reader took it out, and took it down with it.', go: 2 };
    return { text: 'Ten seconds after the crash the goal was given out again. **Nothing is lost.**' };
  }
  if (r.stuck) return { bad: true, text: `**The sender never came back.** The newspaper left, and ${some(r.stuck, 'goal')} wait in the pipe for a tube that no one empties.` };
  return { text: 'The newspaper is gone, and the sender goes on. **Who leaves sets the sender free.**' };
};

/* one field of the table */
export const cell = (r) => (r.none ? null : [String(r.broken), r.broken > 0, found(r)]);
export const found = (r) => (!r.broken ? 'Nothing lost, late or wrong' : r.stuck ? 'The sender waits for ever' : r.back ? 'The score went back' : r.late && !r.lost ? `${some(r.late, 'goal')} arrived late` : `${some(r.lost, 'goal')} lost`);
