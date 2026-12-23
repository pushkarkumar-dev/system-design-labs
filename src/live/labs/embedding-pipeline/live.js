/* The pipeline under traffic: questions arrive all the time, and each version handles them with its real rules
   (pipeline.js). A harm starts from a fresh map with 30 notes, then twenty questions are counted. An answer is bad when it
   comes later than 100 ms or when the closest text is not the one that was meant. How often texts arrive, how long a run
   takes and how much slower than the machine the picture moves are settings of this simulation. */
import { BASE, DOCS, LIMIT, QUESTIONS, START, cost, createBatcher, createMemory, createStore, nearest } from './pipeline.js';
import { NAMES, answer, asked, card } from './scene.js';

const SLOW = 60, FAST = 30, TWENTY = 20, LEFT = 3, LATE_DOCS = DOCS.slice(BASE).map((d) => d.i);
const some = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export function createLive({ version = 0, rate = 150, tray = 8, wait = 5, how = {}, random = Math.random } = {}) {
  const live = { version, rate, tray, wait, how, result: null };
  let t = 0, next = 3, events = [], harm = null, waits = false, guess = null, told = null, shown = 0;
  let workers, store, one, memory, serving, recent, last, noted, stuck = [];

  /* everything as on the first day: 30 notes, numbers of the old model */
  function build() {
    memory = version ? createMemory() : null; serving = 0; recent = []; last = []; stuck = []; noted = 0;
    workers = [0, 1].map((model) => createBatcher(version ? { tray: live.tray, wait: live.wait, memory, model } : { tray: 1, wait: 0, model }));
    for (const w of workers) w.step(t);
    one = new Map(); store = createStore(how);
    for (let i = 0; i < BASE; i++) { one.set(i, 0); store.add(i); }
  }
  build();

  /* ---------- one text ---------- */
  function send(job) {
    const model = job.model ?? (version === 2 ? store.live.model : serving), full = { at: t, model, index: version === 2 ? store.live : null, ...job };
    full.text ??= full.q !== undefined ? QUESTIONS[full.q].text : DOCS[full.i].text;
    if (workers[model].push(full)) done(full, t, true);
  }
  /* the numbers of a question are there: search the map that the version searches */
  function done(job, when, kept = false) {
    if (job.q === undefined) return;
    const hits = version === 2 ? job.index.search(job.model, job.q) : nearest(job.model, job.q, one);
    const want = QUESTIONS[job.q].want, late = when - job.at > LIMIT, wrong = hits[0]?.i !== want;
    const a = { n: noted++, q: job.q, hits, at: when, late, bad: late || wrong, wrong, wait: when - job.at, kept, map: version === 2 ? job.index.model : 0 };
    last.push(a); if (last.length > 4) last.shift();
    recent.push(a); if (recent.length > TWENTY) recent.shift();
    events.push(['soft', a.bad ? .15 : .45]);
    if (harm && job.counted) { harm.answered++; harm.late += late; harm.wrong += !late && wrong; harm.broken += a.bad; harm.kept += kept; harm.longest = Math.max(harm.longest, a.wait); if (a.bad) harm.bad.push(a); }
  }
  /* the job that fills a map: a tray of stored notes through the new model */
  function job(n) {
    const docs = version === 2 ? store.missing().slice(0, n) : harm.todo.splice(0, n);
    docs.forEach((i, k) => send({ i, model: 1, job: true, last: k === docs.length - 1, count: docs.length }));
    harm.filling = docs.length > 0;
  }
  function machine() {
    for (let guard = 0; guard < 60; guard++) {
      let moved = false;
      for (const w of workers) for (const [what, run] of w.step(t)) {
        moved = true;
        if (what === 'run') { events.push(['step', .25]); continue; }
        for (const j of run.jobs) {
          if (j.job && harm) { if (version !== 2) one.set(j.i, 1); if (j.last) { if (version === 2) store.fill(j.count); harm.filling = false; harm.trays++; } } else done(j, run.end);
        }
      }
      if (!moved) return;
    }
  }

  /* ---------- breaking it ---------- */
  const QUIET = { quiet: 14, storm: .5, same: 1 };
  function start(id) {
    build(); guess = 'open'; live.result = null; told = null;
    harm = { id, t0: t, sent: 0, answered: 0, broken: 0, late: 0, wrong: 0, kept: 0, longest: 0, phase: 'ask', trays: 0, filling: false, todo: [], bad: [], refused: false };
    if (id === 'model' || id === 'early') { harm.phase = 'change'; harm.todo = [...Array(BASE).keys()]; if (version === 2) store.upgrade(1); }
    events.push([id === 'quiet' ? 'step' : 'ride']);
  }
  for (const id of ['quiet', 'storm', 'same', 'model', 'early']) live[id] = () => start(id);

  /* twenty questions, in a mixed order. The last six ask for notes written while the change was going on */
  function mixed(n) { const l = [...Array(n).keys()]; for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; }
  function questions() {
    const at = harm.at ??= t, id = harm.id;
    if (id in QUIET) {
      const n = id === 'quiet' ? TWENTY : 2 * TWENTY;
      while (harm.sent < n && t - at >= harm.sent * QUIET[id]) {
        const k = harm.sent++, when = at + k * QUIET[id], counted = id === 'quiet' || k % 2 === 0, q = id === 'same' ? [0, 5, 11][(k >> 1) % 3] : (id === 'quiet' ? k : k >> 1) % 14;
        send(counted || id === 'same' ? { q, counted, at: when } : { i: k % BASE, text: `note ${k}`, at: when });
      }
    } else if (!harm.sent) { for (const q of mixed(TWENTY)) send({ q, counted: true, model: version === 2 ? store.live.model : serving }); harm.sent = TWENTY; }
  }
  function late() { for (const i of LATE_DOCS) { if (version === 2) store.add(i); else one.set(i, serving); } harm.arrived = true; }
  function change() {
    if (harm.filling) return;
    const left = version === 2 ? store.missing().length : harm.todo.length, early = harm.id === 'early';
    /* the server is given the new model: v0 and v1 know nothing but that */
    if (version !== 2 && harm.id === 'model') { serving = 1; late(); harm.phase = 'ask'; events.push(['off']); return; }
    if (harm.trays === 1 && !harm.arrived) { late(); events.push(['hit']); }
    if (early && left <= LEFT) {
      if (version !== 2) { serving = 1; harm.phase = 'ask'; events.push(['off']); return; }
      if (!harm.refused) {
        try { store.switch(); serving = 1; harm.phase = 'ask'; harm.turned = left; events.push(['off']); return; } catch { harm.refused = left; harm.pause = t + 18; events.push(['no']); return; }
      }
      if (t < harm.pause) return;
    }
    if (!left && harm.arrived) { store.switch(); serving = 1; harm.phase = 'ask'; harm.turned = 0; events.push(['hit']); return; }
    if (left) job(early && !harm.refused ? Math.min(8, left - LEFT) : 8);
  }
  function breaking() {
    if (harm.phase === 'change') { if (t - harm.t0 > 6) change(); return; }
    /* the visitor guesses before the questions come */
    harm.ready = true; if (guess === 'open' && waits) return; guess = guess === 'open' ? null : guess;
    questions();
    if (harm.answered >= TWENTY) { harm.end ??= t + 14; if (t >= harm.end) finish(); }
  }
  function finish() {
    const { id, broken, late: tooLate, wrong, kept, longest, turned, refused } = harm;
    live.result = { harm: id, broken, late: tooLate, wrong, kept, longest: Math.round(longest), turned, refused };
    if (typeof guess === 'number') told = guess === (broken === 0 ? 0 : broken < 10 ? 1 : 2);
    stuck = harm.bad.slice(0, 3); events.push(['result', live.result]); harm = null; guess = null; shown = 0; next = t + 50;
  }

  live.tick = (dt) => {
    const ms = (dt * 1000) / (harm ? FAST : SLOW), steps = Math.ceil(ms / .25);
    for (let i = 0; i < steps; i++) {
      t += ms / steps;
      if (harm) breaking(); else if (t >= next) {
        next = t + (1000 / live.rate) * (.4 + 1.2 * random());
        if (workers[serving].queue.length < 24) send({ q: Math.floor(random() ** 2 * 14) });
      }
      machine();
    }
    shown += dt; if (live.result && shown > 14) live.result = null;
  };
  live.events = () => { const l = events; events = []; return l; };
  live.can = () => false; live.press = () => {};
  live.changed = (id) => { live.result = null; if (id !== 'rate' && version) for (const w of workers) { w.tray = Math.round(live.tray); w.wait = live.wait; } };
  Object.defineProperty(live, 'busy', { get: () => !!harm });

  const waiting = () => workers[0].queue.length + workers[1].queue.length;
  live.meters = () => {
    const runs = workers[0].runs + workers[1].runs, per = workers[0].done + workers[1].done, right = recent.filter((a) => !a.bad).length;
    return [[String(waiting()), waiting() > 10], [runs ? (per / runs).toFixed(1) : 'none yet', false], [recent.length ? `${right} of ${recent.length}` : 'none yet', right < recent.length]];
  };

  /* ---------- the picture ---------- */
  function station(model, room) {
    const w = workers[model], loading = w.loading(t), name = version === 2 ? NAMES[model].name + '' : model ? 'new model' : 'the model', short = version === 2 ? NAMES[model].short : model ? 'new' : 'model';
    const cardOf = (j, k) => (j.q !== undefined ? asked(j.q, Math.round(j.at * 4)) : j.text.startsWith('note ') ? { k: 'n' + j.text.slice(5), text: 'note' } : card(j.i));
    const run = w.running, pause = harm?.refused && harm.phase === 'change';
    return {
      k: 's' + model, by: model, name, short,
      queue: version === 2 ? [] : w.queue.filter((j) => !loading?.jobs.includes(j)).slice(0, 30).map(cardOf),
      tray: version ? { size: Math.round(live.tray), cards: loading ? loading.jobs.map(cardOf) : [], clock: loading ? loading.clock : 0 } : null,
      run: run ? { id: `r${run.n}`, cards: run.jobs.map(cardOf), share: START / cost(run.jobs.length), ms: (run.end - run.start) * (harm ? FAST : SLOW), label: pause ? '' : some(run.jobs.length, 'text') } : null,
      mem: version === 1 && memory ? { cards: recent.filter((a) => a.kept).slice(-4).map((a) => asked(a.q)), lit: recent.at(-1)?.kept ? 'q' + recent.at(-1).q : null, title: `memory: ${memory.size}` } : null,
    };
  }
  live.view = () => {
    const newest = last.at(-1), fresh = newest && t - newest.at < 26, pins = [], lines = [[], []];
    /* after a harm, some of its bad answers stay on the map for as long as the result is shown */
    const kept = live.result ? stuck : [];
    for (const a of kept.length ? kept : last.slice(-2).filter((x) => t - x.at <= 26)) {
      const mapBy = version === 2 ? (i) => (a.map ? (store.live.kept.get(i) ?? 1) : 0) : (i) => one.get(i) ?? 0, here = a === (kept.length ? kept[0] : newest), drawn = answer(a.q, a.hits, mapBy, { key: 'a' + a.n, say: here });
      pins.push({ pin: { ...drawn.pin, tone: a.late ? 'bad' : drawn.pin.tone }, map: a.map }); lines[a.map].push(...drawn.lines);
    }
    const lit = fresh ? newest.hits.map((h) => h.i) : [], mine = (m) => pins.filter((p) => p.map === m).map((p) => p.pin);
    let maps, stations;
    if (version < 2) {
      stations = [station(serving)];
      maps = [{ k: 'm0', by: null, title: 'The map', pts: [...one].map(([i, by]) => [i, by, lit.includes(i) ? 1 : 0]), pins: mine(0), lines: lines[0] }];
    } else {
      stations = [station(0), station(1)];
      const answering = store.live.model, dots = (index, m) => [...index.kept].map(([i, by]) => [i, by, newest?.map === m && lit.includes(i) ? 1 : 0]);
      /* a switch that turned too early leaves holes: notes that the live map does not have */
      const holes = answering === 1 ? store.texts.filter((i) => !store.live.kept.has(i)).map((i) => [i, 1, 0, 1]) : [];
      const first = answering === 0 ? store.live : null, second = answering === 1 ? store.live : store.next;
      maps = [
        { k: 'm0', by: 0, title: 'Old map', note: answering === 0 ? 'answers' : 'done', answers: answering === 0, pts: first ? dots(first, 0) : [...Array(BASE).keys()].map((i) => [i, 0, 0]), pins: mine(0), lines: lines[0] },
        { k: 'm1', by: 1, title: 'New map', note: answering === 1 ? 'answers' : second ? `${second.kept.size} of ${store.texts.length}` : 'empty', answers: answering === 1, ghost: !second?.kept.size, pts: second ? [...dots(second, 1), ...holes] : [], pins: mine(1), lines: lines[1] },
      ];
    }
    const runs = workers[0].runs + workers[1].runs;
    const flag = harm?.refused && harm.phase === 'change' && t < harm.pause ? { map: 'm1', text: `switch refused: ${harm.refused} missing`, short: 'not yet' } : null;
    return { quick: true, stations, maps, flag, count: { value: runs, text: 'runs of the model', short: 'runs' } };
  };

  /* ---------- in words ---------- */
  const OPENING = {
    quiet: 'Twenty questions arrive one at a time, far apart.',
    storm: 'Forty texts arrive within 20 ms.',
    same: 'Forty requests arrive, with only three different texts among them.',
    model: ['The team changes to a new model, and six new notes arrive.', 'The team changes to a new model, and six new notes arrive.', 'The new map is filled beside the old one, and six new notes arrive.'],
    early: ['The job redoes the notes, and questions use the new model when 3 are left.', 'The job redoes the notes, and questions use the new model when 3 are left.', 'The job fills the new map. Somebody turns the switch when 3 notes are left.'],
  };
  const opening = () => { const o = OPENING[harm.id]; return Array.isArray(o) ? o[version] : o; };
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const is = (text, ...acts) => ({ text, acts }); waits = guessing && !task;
    if (harm) {
      if (harm.phase === 'change') return is(harm.refused ? '**The switch says no:** some notes are not on the new map yet. The job goes on.' : opening());
      if (guess !== 'open' || !waits) return is(`${opening()} ${harm.id in QUIET ? '' : 'Now twenty questions.'}`.trim());
      const say = (i) => () => { guess = i; };
      return { text: `${opening()} **How many of 20 answers are wrong or late?**`, ask: true, acts: [['None', say(0)], ['A few', say(1)], ['Half or more', say(2)]] };
    }
    if (live.result) { const v = verdict(live.result, version, task); return { text: (told === null ? '' : told ? '**Right.** ' : '**Not this time.** ') + v.text, bad: v.bad, acts: v.go !== undefined && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [] }; }
    if (version === 0) return waiting() > 6 ? { text: `**${waiting()} texts wait.** One run for each cannot keep up. Turn the rate down, or try v1.`, bad: true, acts: [] } : is('Each question gets a run of the model for itself. Turn up the rate and watch the line.');
    if (version === 1) return is('Texts that come close together share a run, and texts seen before skip the model.');
    if (store.live.model === 1) return is('The new map answers now. Every map carries the name of its model.');
    return is('The old map answers. The new model has no map yet.', ['Bring the new model', () => start('model')]);
  };
  return live;
}

/* one field of the table: how many of the twenty got a bad answer */
export const cell = (r) => [String(r.broken), r.broken > 0, `${r.broken} of 20 answers are wrong or late`];

export function verdict(r, v, task = false) {
  const bad = (text, go) => ({ text, bad: true, go: task ? undefined : go }), of = `**${some(r.broken, 'bad answer')} of 20.**`;
  if (!r.broken) {
    if (r.harm === 'quiet') return { text: `**All 20 right and on time.** The longest wait was ${r.longest} ms${v ? ', and 5 of them on the tray' : ''}.` };
    if (r.harm === 'same') return { text: `**All 20 right.** ${some(r.kept, 'answer')} came from the memory, without a run of the model.` };
    if (r.harm === 'storm') return { text: `**All 20 on time.** The trays share the start, and the longest wait was ${r.longest} ms.` };
    if (r.harm === 'early') return { text: `**All 20 right.** The switch waited for the last ${some(r.refused || LEFT, 'note')}.` };
    return { text: '**All 20 right.** The new map was filled beside the old one, and then the switch turned.' };
  }
  if (r.harm === 'model' && v < 2) return bad(`${of} No error. The questions have new numbers, the map has old ones.`, 2);
  if (r.harm === 'model') return bad(`${of} No error. The notes written during the change are not found.`);
  if (r.harm === 'early' && v < 2) return bad(`${of} Three notes still had old numbers when the questions changed.`, 2);
  if (r.harm === 'early') return bad(`${of} The switch turned with ${some(r.turned || LEFT, 'note')} missing. Nobody can find them.`);
  return bad(`${of} ${r.late === r.broken ? 'They come too late: every text waits for all the runs before it.' : 'The closest text is not the one that was meant.'}`, v ? undefined : 1);
}
