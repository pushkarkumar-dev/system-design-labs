/* The same engines at work: one search after the other with the visitor's pattern, and four texts that show what each
   version can stand. The animation starts slowly and gets faster, so a search with a million looks ends in time.
   Beside it a chart counts the looks for 1 to 30 a's and a b, one line for each version. */
import { attack, compile, many, memory, mixed, nice, search } from './regex.js';
import { chartOf, picture, shot } from './map.js';
import { EVIL } from './story.js';

const REST = 1600, SHOW = 4800, REMEMBER = 9, INTRO = 300, LONG = 4400, COUNT_ON = 900;
const SENDS = {
  more: (at) => ({ text: ('a' + at.text).slice(0, 40) }), evil: () => ({ text: attack(20) }), normal: () => ({ text: 'a'.repeat(20) }),
  many: () => ({ pattern: many(8), text: mixed(600) }),
};
export function createLive({ version, table = 32, pattern = EVIL, text = '', how = {}, same = null }) {
  const live = { table, pattern, text }, changed = Object.keys(how).length > 0;
  let turn = same?.turn ?? 0, job = null, events = [], ago = 0, wants = false, quiet = 0, charts = null, memos = null;
  const note = (...e) => events.push(e), cap = () => Math.round(live.table);

  function chart(m, now) {
    if (changed) return null; const key = `${m.pattern} ${cap()}`; if (charts?.key !== key) charts = { key, lines: chartOf((v, t) => search(v, m, t, { max: cap() }), m, 0) }; return { ...charts.lines, now };
  }
  function start(j) {
    const m = compile(j.pattern); if (m.error) { job = { ...j, error: m.error, done: true, clock: 0 }; return; }
    const key = `${j.pattern} ${cap()}`; if (version !== 2 || j.id || memos?.key !== key) memos = { key, memo: memory() };
    const run = search(version, m, j.text, { ...how, max: cap() }, memos.memo), a = /^a*b$/.test(j.text) ? j.text.length - 1 : 0;
    const shadow = version === 1 && j.text.length <= 24 ? search(0, m, j.text) : null;
    job = { ...j, m, run, i: -1, clock: -INTRO, done: false, pick: null, hold: false, shadow, chart: chart(m, a), count: null };
    if (m.pattern !== live.pattern) job.chart = null;
  }
  function next() {
    const own = live.text || attack(3 + (turn % 4)); turn++; start({ pattern: live.pattern, text: own });
  }
  /* which look or letter stands on the screen `ms` after the start: one by one at first, then faster and faster */
  function reached(n, ms) {
    const slow = version === 0 ? 270 : 520; if (n * slow <= LONG) return Math.min(n - 1, Math.floor(ms / slow));
    const easy = 7, t0 = easy * slow; if (ms < t0) return Math.floor(ms / slow); return Math.min(n - 1, Math.floor(easy * (n / easy) ** ((ms - t0) / (LONG - t0))));
  }
  const speed = () => { const n = job.run.frames.length; return n * (version === 0 ? 270 : 520) <= LONG ? (version === 0 ? 270 : 520) : Math.max(40, (version === 0 ? 270 : 520) * (1 - job.clock / LONG)); };

  function finish() {
    const { run, id } = job; job.done = true; job.clock = 0; job.count = null;
    const cards = run.version === 2 ? Math.max(run.most, run.lists) : 0, len = run.text.length;
    const kind = run.crash ? 'crash' : run.gaveUp ? 'gaveUp' : cards > cap() + 1 ? 'memory' : run.looks > 100 * (len + 1) ? 'slow' : 'fine';
    const r = { harm: id, id, kind, looks: run.gaveUp ? run.looks - 1 : run.looks, cards, letters: len, found: run.found, broken: kind === 'fine' ? 0 : 1, pattern: run.m.pattern, needs: run.needs ?? run.looks, sweeps: run.memo?.sweeps ?? 0 };
    note(r.broken ? 'no' : 'yes');
    if (id) { live.result = r; ago = 0; if (job.pick !== null) { r.guess = job.pick === bucket(r); } note('result', r); } else live.last = r;
  }
  const bucket = (r) => (r.kind === 'gaveUp' || r.kind === 'crash' ? 2 : r.looks < 1000 ? 0 : 1);

  live.tick = (dt) => {
    ago += dt; quiet -= dt * 1000; if (live.result && ago > REMEMBER) live.result = null; if (job.hold) { if (wants) return; job.hold = false; }
    job.clock += dt * 1000;
    if (job.done) { if (job.clock > (job.id ? SHOW : REST)) next(); return; }
    if (job.clock < 0) return; const run = job.run, n = run.frames.length; if (!n) return finish();
    const i = reached(n, job.clock), was = job.i;
    if (i !== was) {
      job.i = i; const f = run.frames[i];
      if (f.swept) note('off'); else if (quiet <= 0) { quiet = 90; note(run.version === 2 && f.known ? 'ride' : f.dead ? 'soft' : 'step', .2 + .6 * i / n); }
      return;
    }
    if (i < n - 1) return;
    /* v0 keeps the first looks for the picture and goes on counting up to its limit */
    if (run.gaveUp) { job.more = (job.more || 0) + dt * 1000; if (job.more < COUNT_ON) { job.count = Math.round(n + (run.looks - 1 - n) * job.more / COUNT_ON); return; } }
    if (job.clock > (n - 1) * (version === 0 ? 270 : 520) || job.clock > LONG) finish();
  };
  live.events = () => { const l = events; events = []; return l; };
  for (const id in SENDS) live[id] = () => {
    const at = { pattern: live.pattern, text: job.text ?? attack(3) }; live.result = null; start({ pattern: live.pattern, ...SENDS[id](at), id });
    if (!job.error) job.hold = wants; else { note('no'); note('result', { harm: undefined, id, none: true, broken: 0 }); } note('step', .5);
  };
  live.can = () => false; live.press = () => {};
  live.changed = (id) => {
    if (id === 'table') { charts = null; memos = null; if (job && !job.id) start({ pattern: job.pattern, text: job.text }); return; }
    live.last = null; if (id === 'pattern' || id === 'text') { live.result = null; next(); }
  };
  live.meters = () => {
    if (job.error) return [['0', false], ['0', false], ['0', false]]; const { run, i } = job, f = run.frames[i];
    const looks = job.done ? (run.gaveUp ? run.looks - 1 : run.looks) : job.count ?? (run.version === 0 ? i + 1 : f?.looks ?? 0);
    const read = job.done && run.version === 0 ? run.text.length : f ? (run.version === 0 ? f.at : f.i) : 0, cards = run.version === 2 ? f?.cards ?? 0 : 0;
    return [[nice(looks), looks > 100 * (run.text.length + 1)], [`${read} of ${run.text.length}`, false], [nice(cards), cards > cap() + 1]];
  };
  Object.defineProperties(live, { busy: { get: () => !!job.id && !job.done }, turn: { get: () => turn }, job: { get: () => job } });

  live.view = () => {
    if (job.error) return picture({ run: null, error: job.error }, { quick: true });
    const { run, i } = job, done = job.done;
    return picture(shot(run, i, { done, shadow: job.shadow, chart: job.chart, cross: done, count: job.count }), { quick: true, ms: done ? 300 : speed() });
  };

  /* ---------- in words ---------- */
  const IDLE = ['One runner, one way at a time. **Send it an evil text, and count the looks.**', 'All places light up together. **Is there a text that makes this slow?**', 'Each set of lights becomes a card. **What does it cost to keep them all?**'];
  const RUNS = { more: '**One more a.** The same pattern, and a text that is one letter longer.', evil: '**Twenty a’s and a b.** The b comes last, and nothing before it warns.', normal: '**Twenty a’s.** A friendly text, with nothing behind them.', many: '**A hard pattern.** After an a it counts eight letters, then wants a c. It reads 600.' };
  const ASKS = { more: 'The text grows by one a. **How much work will the search be?**', evil: 'Twenty a’s and then a b. **How much work will the search be?**', normal: 'Twenty a’s, and nothing behind. **How much work will the search be?**', many: '600 letters meet a hard pattern. **How much work will the search be?**' };
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    wants = guessing && !task; const is = (t, bad = false, ...acts) => ({ text: t, bad, acts });
    if (job.error) return is(`That pattern does not work here: ${job.error.replace(/[[\]`*]/g, '').replace(/\{.*/, 'see the list of what works.')}`.slice(0, 200), true);
    if (job.hold && wants) return { text: ASKS[job.id], ask: true, acts: ['Under 1,000 looks', 'Thousands of looks', 'It gives up'].map((w, i) => [w, () => { job.pick = i; job.hold = false; }]) };
    if (job.id && !job.done) return is(RUNS[job.id]);
    if (live.result) { const v = verdict(live.result, version, cap()); return { text: (live.result.guess === undefined ? '' : live.result.guess ? '**Right.** ' : '**Not this time.** ') + v.text, bad: v.bad, acts: v.go !== undefined && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [] }; }
    const l = live.last; if (l && l.pattern === live.pattern && (live.text || live.pattern !== EVIL)) return is(`${l.found ? '**It matches.**' : l.kind === 'gaveUp' ? '**It gave up.**' : '**No match.**'} ${nice(l.letters)} letters, ${nice(l.looks)} looks.`, l.kind !== 'fine');
    return is(IDLE[version]);
  };
  if (same) Object.assign(live, { table: same.table, pattern: same.pattern, text: same.text }), turn = Math.max(0, turn - 1); next(); return live;
}

/* one field of the table of results: [what stands there, is it bad, the same in words] */
const short = (n) => (n < 1000 ? String(n) : n < 10000 ? `${(n / 1000).toFixed(1)}k` : n < 999500 ? `${Math.round(n / 1000)}k` : `${(n / 1e6).toFixed(1)}M`);
export const cell = (r) => (r.none ? null : r.kind === 'gaveUp' ? ['>1M', true, 'it gave up after a million looks'] : r.kind === 'crash' ? ['never', true, 'it does not end'] : r.kind === 'memory' ? [`${short(r.cards)}c`, true, `${nice(r.cards)} cards to keep`] : [short(r.looks), r.kind !== 'fine', `${nice(r.looks)} looks`]);

/* what happened, in words: { text, bad, go } */
export function verdict(r, version, table) {
  const looks = nice(r.looks), end = r.found ? 'a match' : 'no match';
  if (r.kind === 'crash') return { text: '**It does not end.** A state stands in the list again and again.', bad: true };
  if (r.kind === 'gaveUp') return { text: `**It gave up after ${looks} looks.** ${r.needs === Infinity ? 'A round that reads nothing makes it run in a circle.' : `To finish, it would need ${nice(r.needs)}.`}`, bad: true, go: 1 };
  if (r.kind === 'memory') return { text: `**${nice(r.cards)} cards, where ${nice(table)} steps were the limit.** Every answer is right, and the memory fills up.`, bad: true };
  if (r.kind === 'slow') return { text: `**${looks} looks for ${nice(r.letters)} letters.** The answer is ${end}, and it came very late.`, bad: true, ...(version === 0 ? { go: 1 } : {}) };
  if (version === 2) return { text: `**${looks} looks for ${nice(r.letters)} letters.** ${r.sweeps ? `The table was full and was swept ${r.sweeps === 1 ? 'once' : `${nice(r.sweeps)} times`}. It never holds more than ${nice(table)} steps.` : 'A step that was made before costs one look.'}` };
  return { text: `**${looks} looks for ${nice(r.letters)} letters.** ${version === 1 ? `The answer is ${end}, and each letter was read once.` : `The answer is ${end}.`}` };
}
