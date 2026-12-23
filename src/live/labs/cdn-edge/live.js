/* The machines under traffic, for "Break it" and the missions. Ten cities, fans who reload, and the server in Lisbon.
   A copy may be shown for 10 seconds, and a question to Lisbon and back takes one: those are settings. The machines are
   the ones of edge.js, so who gets what, and how often Lisbon is asked, is counted. */
import { FRESH, createWorld } from './edge.js';
import { fanAt, scene } from './picture.js';

const S = 1000, ALL = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], AWAKE = [0, 1, 2, 3, 4, 5, 6, 7, 8], TOKYO = 0, LAGOS = 9;
const SPEED = 1.6, SLOW = .42, RUSH = 7, REMEMBER = 12;            // seconds of the machines in one second of the visitor

/* how: what a mission changed in the code (see edge.js). same: the machine before the version switch was moved */
export function createLive({ version = 1, rate = 8, how = {}, same = null, random = Math.random } = {}) {
  const live = { version, rate, result: null };
  let w, seen, next = 0, clock = 0, todo = [], mode = '', goal = Infinity, harm = null, guess = null, shown = 0, events = [], told = { asked: 0, errors: 0, waited: null }, counted = new Set(), arriving = null;

  /* a new night: every city that is awake has the page, fresh */
  function fresh(cities = ALL) {
    w = createWorld(version, { cities: 10, how }); for (const c of cities) w.visit(c); w.run(1.3 * S); w.asked = 0; w.asks = []; w.visits = []; w.trips = []; w.forgot = null;
    seen = []; counted = new Set(); told = { asked: 0, errors: 0, waited: null }; live.result = harm = guess = null; todo = []; mode = ''; goal = Infinity; arriving = null; next = w.now + 300;
  }
  /* fans open the page: they are the ones that the picture shows */
  const come = (each, cities = [TOKYO]) => { const l = cities.flatMap((c) => w.visit(c, each)); seen = seen.concat(l).slice(-Math.max(l.length, 100)); return l; };
  /* the fans who came since the last look, and have their answer */
  function count() {
    for (const v of w.visits) if (v.done !== null && !counted.has(v.k)) { counted.add(v.k); if (v.status !== 200) told.errors++; if (v.done > v.at || v.status !== 200) told.waited = v.done - v.at; else if (told.waited === null) told.waited = 0; }
  }

  if (same) { const s = same.world(); fresh(); if (s.w.down) w.setDown(true); for (let i = 0; i < s.w.score - 1; i++) w.goal(); seen = []; if (same.result?.harm) live.result = null; }
  else fresh();
  live.world = () => ({ w });

  /* ---------- breaking it: a list of things to do, each of them says when it is over ---------- */
  const until = (when) => () => { if (goal === Infinity) { goal = when(); mode = 'rush'; } if (w.now < goal) return false; goal = Infinity; mode = 'run'; return true; };
  const question = () => { if (guess === null) { mode = 'ask'; return false; } mode = 'run'; return true; };
  const once = (fn) => () => { fn(); return true; }, quiet = () => !w.trips.some((t) => t.lost === undefined && t.at + t.ms > w.now) && w.visits.every((v) => v.done !== null || v.left !== null);
  const wait = (ms) => { let end = 0; return () => { if (!end) end = w.now + ms; mode = 'run'; return w.now >= end; }; };
  function begin(id, cities, ...list) { fresh(cities); harm = id; mode = 'run'; next = Infinity; todo = [...list, quiet, wait(300), once(() => { judge(); mode = ''; next = w.now + 1.2 * S; })]; }
  let asked0 = 0, batch = [];
  /* the copy runs out: 100 fans in Tokyo reload a second later */
  live.old = () => begin('old', ALL, once(() => { come(30); }), question, until(() => w.cities[TOKYO].copy.born + FRESH + S), once(() => { asked0 = w.asked; batch = come(100); }));
  /* a goal: the page has changed, every machine forgets it, and the fans of each city reload at that moment */
  live.goal = () => begin('goal', ALL, once(() => { for (const c of ALL) come(1, [c]); }), question, wait(1.2 * S), once(() => {
    asked0 = w.asked; batch = []; seen = []; const done = new Set(); w.forgot = (name) => { if (typeof name !== 'number' || done.has(name)) return; done.add(name); const l = w.visit(name, 100); batch.push(...l); seen.push(...l); seen.sort((a, b) => a.city - b.city); if (done.size === ALL.length) w.forgot = null; }; w.goal(); w.purge();
  }), () => batch.length === 1000);
  /* the server dies. The copy gets old, and then 100 fans come */
  live.dead = () => begin('dead', ALL, once(() => { come(30); }), wait(1.5 * S), once(() => { w.setDown(true); events.push(['off']); }), question, until(() => w.cities[TOKYO].copy.born + 25 * S), once(() => { batch = come(100); }));
  /* Lagos has had no fan yet. Eight seconds after all the others, the first one comes */
  live.wake = () => begin('wake', AWAKE, once(() => { seen = []; for (const c of AWAKE) come(1, [c]); }), question, until(() => 8 * S), once(() => { batch = come(1, [LAGOS]); }));
  /* a mission: 100 fans open a page that no city has yet, and the first one of them closes it */
  const press = () => { if (live.result) fresh(); if (arriving) return; fresh([]); harm = 'leave'; mode = 'run'; next = Infinity; batch = come(100); arriving = { first: batch[0] }; todo = [() => w.now >= batch[0].at + 700 || arriving.gone, quiet, wait(300), once(() => { judge(); mode = ''; arriving = null; next = w.now + 1.2 * S; })]; events.push(['soft', .6]); };

  function judge() {
    const questions = w.asked - (harm === 'old' || harm === 'goal' ? asked0 : 0), errors = batch.filter((v) => v.status && v.status !== 200).length, stale = batch.filter((v) => v.status === 200 && v.score < w.score).length;
    const waited = batch[0]?.done === null ? 0 : batch[0].done - batch[0].at;
    if (harm === 'leave') { live.result = { version, broken: errors, errors, right: null }; if (errors) events.push(['result', live.result]); shown = 0; return; }
    const r = { harm, version, questions, errors, stale, waited }; r.broken = harm === 'old' ? Math.max(0, questions - 1) : harm === 'goal' ? Math.max(0, questions - 1) + (version === 2 ? stale : 0) : harm === 'dead' ? errors : waited >= S ? 1 : 0;
    r.right = guess === null || guess === true ? null : guess === answer(r); live.result = r; shown = 0; events.push(['result', r]);
  }

  /* ---------- the clock: dt is seconds of the visitor ---------- */
  live.tick = (dt) => {
    if (!mode && Object.keys(how).length && live.result?.broken > 0) return;
    if (mode !== 'ask') {
      const flying = w.trips.some((t) => t.lost === undefined && t.at + t.ms > w.now), speed = mode === 'rush' ? RUSH : mode ? SLOW : SPEED, end = Math.min(goal, w.now + dt * S * speed);
      while (!mode && live.rate > 0 && next <= end) { w.run(next - w.now); const c = Math.floor(random() * random() * 10); const n = 1 + Math.floor(random() * 3); if (harm) w.visit(c, n); else come(n, [c]); next += (random() + .5) * S / live.rate * 2; events.push(['soft', .12]); }
      w.run(end - w.now); void flying;
    }
    count(); if (todo.length && todo[0]()) todo.shift();
    w.tidy(3000); if (live.result?.harm && !mode && (shown += dt) > REMEMBER) { live.result = harm = guess = null; }
  };
  live.events = () => { const l = events; events = []; return l; };
  live.changed = (id) => { if (id === 'rate' && !mode) next = w.now + 200; };
  live.can = (what) => (what === 'fans' && !mode) || (what === 'first' && !!arriving && !arriving.gone && arriving.first.done === null);
  live.press = (what) => { if (what === 'fans' && !mode) press(); else if (what === 'first' && live.can('first')) { arriving.gone = true; w.leave(arriving.first); events.push(['off']); } };
  Object.defineProperties(live, { busy: { get: () => !!mode } });
  /* [what stands there, is it bad], in the order of lab.meters */
  live.meters = () => [[told.waited === null ? 'nobody yet' : told.waited ? `${(told.waited / S).toFixed(1)} s` : 'no time', told.waited >= S], [String(told.errors), told.errors > 0], [String(w.asked), false]];

  /* ---------- the picture ---------- */
  live.view = (room) => {
    const cities = ALL, group = seen.length ? seen : [], one = group.length === 1;
    const title = one ? 'The first fan in Lagos' : harm === 'goal' && group.length > 100 ? '1,000 fans, 10 cities' : harm ? `${group.length} fans in Tokyo` : 'The last fans';
    return scene({ version, world: w, t0: w.now, t1: w.now, ms: 1, clock: 'live', quick: true, cam: 'wide', lit: cities, region: version === 2, group: group.length ? { list: group, title, short: one ? 'Lagos' : harm ? `${group.length.toLocaleString('en-US')} fans` : 'Last fans', name: one ? 'Ada' : undefined } : null, focus: null, press: arriving && live.can('first') ? 'first' : !mode && how.alone === false ? 'fans' : null })(room);
  };

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const is = (text, ...acts) => ({ text, acts });
    if (mode === 'ask') { const [text, q, options] = asks(harm); if (!guessing || guess !== null) return is(text, ['Go on', () => { guess = true; }]); return { text: `${text} **${q}**`, ask: true, acts: options.map(([t, n]) => [t, () => { guess = n; }]) }; }
    if (mode === 'rush') return is('Time runs ahead. The bars burn down.');
    if (harm === 'leave' && mode) return arriving?.gone ? is('The first fan has closed the page. The other 99 still want it.') : is('100 fans open a page that no city has. One question flies for all. **Press the first fan, to make them leave.**');
    if (mode) return is(harm === 'goal' ? 'The goal is in. Every machine forgets the old page, and the fans reload.' : harm === 'wake' ? 'Ada is the first fan in Lagos.' : harm === 'dead' ? 'The server in Lisbon is dead. 100 fans reload.' : '100 fans reload at the same moment.');
    if (live.result?.harm) { const v = verdict(live.result); return { text: (live.result.right === null ? '' : live.result.right ? '**Right.** ' : '**Not this time.** ') + v.text, bad: v.bad, acts: v.go && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [] }; }
    if (live.result) return { text: live.result.errors ? `**${live.result.errors} error pages.** The question left with the first fan.` : 'The first fan left, and the other 99 got their page.', bad: live.result.errors > 0, acts: [] };
    if (task) return version === 1 ? is('100 fans can wait for one question. **Make them lose it.**', ['100 new fans', press]) : is('Lisbon tells everybody to forget the old page. **Get an old score back into a city.**');
    return is(version === 0 ? 'Every city keeps a copy for 10 seconds, and then every fan asks Lisbon himself. **Watch the questions fly, or break something.**' : version === 1 ? 'One question for everybody who waits, and the old copy while it is on its way. **Break something.**' : 'Ten cities ask one shared copy in Rome, and only Rome asks Lisbon. **Break something.**', ['100 new fans', press]);
  };
  return live;
}

/* before a disaster: [what happens, the question, the answers] */
function asks(harm) {
  if (harm === 'old') return ['The copy in Tokyo is about to run out, and 100 fans will reload.', 'How many questions fly to Lisbon?', [['One', 1], ['Ten', 10], ['A hundred', 100]]];
  if (harm === 'goal') return ['Next comes a goal. Then 100 fans reload in each of ten cities.', 'How many questions reach Lisbon?', [['One', 1], ['Ten', 10], ['A thousand', 1000]]];
  if (harm === 'dead') return ['Lisbon is dead. The copy will be 25 seconds old when 100 fans reload.', 'How many of them see an error?', [['None', 0], ['One', 1], ['All 100', 100]]];
  return ['Nine cities have the page. Eight seconds later the first fan in Lagos opens it.', 'How long does Ada wait?', [['No time', 0], ['0.2 seconds', 200], ['1 second', 1000]]];
}
const answer = (r) => (r.harm === 'old' || r.harm === 'goal' ? r.questions : r.harm === 'dead' ? r.errors : r.waited);
const N = (n) => n.toLocaleString('en-US');
/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => {
  if (!r.harm) return null; if (r.harm === 'wake') return [`${r.waited / S} s`, r.waited >= S, `${r.waited / S} seconds of waiting in Lagos`];
  if (r.harm === 'dead') return [String(r.errors), r.errors > 0, `${r.errors} fans see an error`]; return [N(r.questions), r.broken > 0, r.stale && r.version === 2 ? `${N(r.questions)} questions, ${r.stale} old scores` : `${N(r.questions)} questions to Lisbon`];
};
/* what came out, in words: { text, bad, go } */
export function verdict(r) {
  const { harm, version: v, questions: q } = r, bad = r.broken > 0;
  if (harm === 'old' && !q) return { text: '**No question arrived.** It was cancelled as soon as a fan had the old card, so the copy stays old.', bad: true };
  if (harm === 'old') return v === 0 ? { text: `**${q} questions for one page.** Each fan found the copy too old, and asked for themselves.`, bad, go: 1 } : { text: `**${q === 1 ? 'One question' : `${q} questions`}.** The fans got the old card at once, and one light fetched the new one.`, bad };
  if (harm === 'goal') return v === 0 ? { text: `**${N(q)} questions.** Every single fan went all the way to Lisbon.`, bad, go: 1 } : v === 1 ? { text: `**${q} questions.** In each city one fan's question served all 100. But ten cities ask ten times.`, bad, go: 2 } : r.stale ? { text: `**${r.stale} fans see the old score again.** A city asked Rome before Rome had forgotten it.`, bad: true } : { text: `**One question, for 1,000 fans.** The ten cities asked Rome, and Rome asked Lisbon once.`, bad };
  if (harm === 'dead') return r.errors ? { text: `**${r.errors} error pages**, while the score from a moment ago lay in Tokyo.`, bad: true, go: 1 } : { text: '**No errors.** The server had allowed the old copy for a minute, and every fan got it.', bad: false };
  return v === 2 ? { text: `**${r.waited / S} seconds.** Rome had the page. But Lagos may keep it only ${Math.round((FRESH - 8 * S - r.waited) / S)} seconds more.`, bad } : { text: `**${r.waited / S} second.** Lagos had nothing, and Lisbon is far away. The other cities do not help.`, bad, go: 2 };
}
