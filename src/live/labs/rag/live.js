/* The search at work: the questions come one after another, and everything the version does is played through. A harm is one
   question that somebody asks. It breaks a promise when the passage with the answer does not reach the language model, or when
   passages reach it for a question that the handbook does not answer. How long each part takes is a setting of this page. */
import { GIVEN, LINE, Q, ASKED, placeOf, search } from './engine.js';
import { WHO, card, column, lineAt, pile, stamp, verdict } from './story.js';

/* the order in which the questions come */
const ORDER = [Q.code, Q.puppy, Q.pool, Q.bridge, Q.sandals, Q.party, Q.boat, Q.sauna, Q.april, Q.ill];
/* when each part of a search happens, in seconds, and when the next question comes */
const TIMES = [{ m: .35, done: 1.4, end: 4.2 }, { m: .35, w: .9, b: 1.6, done: 2.5, end: 5 }, { f: .35, x: 1.1, sorted: 2.5, done: 3.2, end: 5.6 }, { x: .35, sorted: 1.2, line: 1.7, done: 2.4, end: 5.2 }];
const HARMS = { code: [Q.code, 'The washing machine stops and shows **E-47**.'], puppy: [Q.puppy, `${WHO} asks about **Pepper**, her puppy.`], pool: [Q.pool, `${WHO} asks for a **swimming pool**. There is none.`], sandals: [Q.sandals, `At night the foxes take ${WHO}’s **sandals**.`], bridge: [Q.bridge, `${WHO} wants to walk home over the **bridge**.`] };

export function createLive({ version = 0, line = LINE, strips = 'read', pick = 'all', own = '', how = {}, same = null } = {}) {
  const live = { version, line, strips, pick, own, how, result: null };
  let turn = same?.turn ?? 0, t = 0, now = null, harm = null, events = [], wait = false, guess = null, told = null, shown = 0, done = { ok: 0, all: 0, junk: 0, none: 0, reads: 0 }, seen = 0;
  const cut = () => (how.long ? 'long' : live.strips);
  const mine = () => live.own.trim().slice(0, 40);
  const look = (q) => search(q, version, { cut: cut(), line: live.line, add: !!how.add });
  function ask(q, sound = true) { now = look(q); t = 0; seen = 0; if (sound) events.push(['soft', .3]); }
  /* in a mission only questions come by themselves that the changed line does not hurt: finding one that it does is the task */
  const fine = (q, more) => ['ok', 'quiet'].includes(search(q, version, { line: live.line, ...more }).outcome);
  const order = how.long || how.add ? ORDER.filter((q) => fine(q, {}) && fine(q, { cut: cut(), add: !!how.add })) : ORDER;
  function next() { if (mine()) return ask(mine(), false); if (live.pick !== 'all') return ask(+live.pick); ask(order[turn % order.length]); turn++; }

  /* ---------- breaking it ---------- */
  function start(id) { live.result = null; told = null; const [q, what] = HARMS[id]; harm = { id, q, what, t: 0, running: false }; guess = 'open'; ask(q, false); events.push(['step']); }
  for (const id in HARMS) live[id] = () => start(id);
  function finish() {
    const r = now, broken = r.outcome === 'lost' || r.outcome === 'junk' ? 1 : 0, place = placeOf(r.list, r.right);
    live.result = { harm: harm.id, broken, kind: r.outcome, place, given: r.given.length, of: 1 }; if (typeof guess === 'number') told = guess === (r.given.some((i) => r.right.includes(i)) || (!r.right.length && r.given.length) ? 1 : 0);
    harm = null; guess = null; shown = 0; events.push(['result', live.result]);
  }
  /* one sound for each part that happens, and the count for the meters when the search is over */
  function parts() {
    const at = TIMES[version], names = now.own ? ['m'] : Object.keys(at).filter((n) => n !== 'end'); const past = names.filter((n) => t >= at[n]).length;
    while (seen < past) { const name = names[seen++]; if (name === 'done') { count(); events.push([now.outcome === 'ok' || now.outcome === 'quiet' ? 'yes' : now.own ? 'soft' : 'no']); } else events.push([name === 'sorted' || name === 'b' ? 'step' : 'soft', .4]); }
  }
  function count() { if (now.own) return; if (version >= 2) done.reads += now.read.length; if (now.right.length) { done.all++; if (now.outcome === 'ok') done.ok++; } else { done.none++; if (now.outcome === 'junk') done.junk++; } }

  live.tick = (dt) => {
    if (!now) next(); shown += dt;
    if (harm) { harm.t += dt; if (!harm.running) { if (harm.t < .9 || (guess === 'open' && wait)) return; if (guess === 'open') guess = null; harm.running = true; t = 0; } t += dt; parts(); if (t > TIMES[version].done + .7) finish(); return; }
    t += dt; if (live.result) { if (shown > 10) { live.result = null; next(); } else parts(); return; }
    parts(); if (t > (mine() || live.pick !== 'all' ? 9e9 : TIMES[version].end)) next();
  };
  live.events = () => { const l = events; events = []; return l; };
  live.can = (what) => what === 'next' && !harm && !mine() && live.pick === 'all';
  live.press = () => { if (harm) return; live.result = null; next(); };
  live.changed = (id) => { if (harm) return; live.result = null; if (id === 'own' || id === 'pick') { next(); return; } done = { ok: 0, all: 0, junk: 0, none: 0, reads: 0 }; if (now) ask(now.own ? now.text : now.q, false); else next(); };
  Object.defineProperties(live, { busy: { get: () => !!harm }, turn: { get: () => turn }, search: { get: () => now } });
  live.meters = () => [[done.all ? `${done.ok} of ${done.all}` : 'none yet', done.ok < done.all], [done.none ? `${done.junk} of ${done.none}` : 'none yet', done.junk > 0], [String(done.reads), false]];

  /* ---------- the picture ---------- */
  live.view = () => {
    if (!now) next(); const r = now, at = TIMES[version], still = harm && !harm.running, age = still ? 0 : t, v = version, ended = !r.own && age >= at.done, end = ended ? verdict(r) : null;
    const cols = [], empty = (id, name, short) => ({ id, name, short, rows: [] });
    const col = (key, more) => { const c = column(r, key, more); return how.add && c.id === 'b' ? { ...c, sub: 'both lists together', subShort: 'both' } : c; };
    let drawnLine = null, mark = null;
    if (r.own) cols.push(age >= .2 ? col('w', { verdict: verdict(r) }) : empty('w', 'By words', 'Words'));
    else if (v === 0) cols.push(age >= at.m ? col('m', { verdict: end }) : empty('m', 'By meaning', 'Meaning'));
    else if (v === 1) { cols.push(age >= at.m ? col('m') : empty('m', 'By meaning', 'Meaning'), age >= at.w ? col('w') : empty('w', 'By words', 'Words'), age >= at.b ? col('b', { verdict: end }) : empty('b', 'Both lists vote', 'Votes')); }
    else if (v === 2) { cols.push(age >= at.f ? col('f') : empty('b', 'Found by v1', 'Found')); const n = Math.floor((age - at.x) / .18), sorted = age >= at.sorted; cols.push(age >= at.x ? col('x', { sorted, upTo: sorted ? Infinity : n + 1, asked: sorted ? null : Math.min(n, 5), verdict: end }) : empty('x', 'Read again', 'Read')); }
    else { const sorted = age >= at.sorted, c = age >= at.x ? col('x', { sorted, upTo: sorted ? Infinity : Math.floor((age - at.x) / .16) + 1, verdict: end }) : empty('x', 'Read again', 'Read'); cols.push(c); if (age >= at.line) { drawnLine = lineAt('x', c, live.line); if (ended && r.outcome !== 'ok' && !r.given.length) mark = stamp('x'); } }
    const what = harm?.id || live.result?.harm, hidden = still;
    return {
      quick: true, ask: card(r, false), pile: pile(cut(), hidden ? [] : r.right, 'stack', { sweep: !!what && age > 0 && !ended }), cols: hidden ? cols.map((c) => ({ ...c, rows: [], verdict: null })) : cols, threads: v === 1 || v === 2,
      line: hidden ? null : drawnLine, stamp: hidden ? null : mark,
    };
  };

  /* ---------- in words ---------- */
  live.tell = ({ guessing = false, task = false, to = () => {} } = {}) => {
    wait = guessing && !task; const is = (text, bad = false) => ({ text, bad, acts: [] });
    if (!now) return is(`${WHO} asks, and the search begins.`);
    if (harm) {
      if (harm.running || guess !== 'open' || !wait) return is(`${harm.what} The search runs.`);
      const say = (n) => () => { guess = n; };
      return { text: `${harm.what} ${now.right.length ? '**Will the model get the strip with the answer?**' : '**Will the model get any strips?**'}`, ask: true, acts: [['Yes', say(1)], ['No', say(0)]] };
    }
    if (live.result) { const r = live.result, say = words(r); return { text: (told === null ? '' : told ? '**Right.** ' : '**Not this time.** ') + say, bad: !!r.broken, acts: r.broken && version < 3 && !task ? [[`Try v${version + 1}`, () => to(version + 1)]] : [] }; }
    if (now.own) return is(now.list.length ? `Only the word search can run on your own words. **${now.list.length} strips** share a word with them.` : 'No strip has any of these words. Try **canoe**, **dog**, **E-52** or **bread**.');
    if (t < TIMES[version].done) return is(`**${WHO}:** ${now.text} ${['The strips order themselves by meaning.', 'Two searches run, then their places vote.', 'The second model reads the best 20.', 'Only strips above the line are handed over.'][version]}`);
    return is(words({ kind: now.outcome, place: placeOf(now.list, now.right), given: now.given.length }), now.outcome === 'lost' || now.outcome === 'junk');
  };
  function words(r) {
    if (r.kind === 'ok') return `**The answer reaches the model.** Its strip is in place ${r.place} of ${GIVEN}.`;
    if (r.kind === 'quiet') return `**Nothing is above the line.** The model is not asked, and ${WHO} reads that the handbook does not say.`;
    if (r.kind === 'junk') return r.given === 1 ? '**One strip passes, and it does not answer.** The language model has to notice that by itself.' : `**The handbook does not say, and the model still gets ${r.given} strips.**`;
    if (version === 3 && r.place && r.place <= GIVEN) return `**The answer is thrown away.** Its strip is in place ${r.place}, but its score is below the line.`;
    return r.place ? `**The model does not get the answer.** Its strip stands in place ${r.place}, and only ${GIVEN} are handed over.` : '**The model does not get the answer.** Its strip is not even in the list.';
  }
  return live;
}

/* one field of the table */
export const cell = (r) => (r.kind === 'lost' ? ['lost', true, 'The strip with the answer does not reach the model'] : r.kind === 'junk' ? ['junk', true, 'Strips reach the model, and none of them answers'] : r.kind === 'quiet' ? ['quiet', false, 'Nothing is handed over, and that is right'] : ['ok', false, 'The strip with the answer reaches the model']);
export { ASKED };
