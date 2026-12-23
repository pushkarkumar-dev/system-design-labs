/* The map under traffic: questions fall onto it all the time, and each version answers them with its real rules (indexes.js).
   Next to every answer v0 looks up the truth, so a wrong answer is counted and not assumed. How many texts there are, where the
   questions land, how long an answer may take and how fast it all goes are settings of this simulation. */
import { around, createIndex } from './indexes.js';
import { NEW, TOPICS, WIDE, WIDER, makeTexts } from './texts.js';
import { links, onFloor, trail } from './story.js';

const TWENTY = 20, FIRST = 300, MANY = 3000, LIMIT = 600, f32 = Math.fround, ALL = makeTexts(10, MANY);
const some = (n, one, many = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
/* topics that stand next to each other */
const BETWEEN = [[0, 1], [1, 2], [0, 3], [1, 4], [2, 5], [3, 4], [4, 5], [0, 4], [1, 5]];

export function createLive({ version = 0, count = FIRST, open = 1, ef = 16, again = 10, how = {}, same = null, random = Math.random } = {}) {
  const live = { version, count, open, ef, again, how, result: null }; let texts, topic, index, exact, plain = 0, extra = [], space = false, memo = {}, size = Math.round(count);
  let t = 0, next = .5, asked = [], n = 0, last = [], harm = null, events = [], guess = null, wait = false, told = null, shown = 0, spot = null, tidy = false;

  /* the first 300 texts make the index. Whatever comes later is added to it, as in the real code */
  const add = (p, kind) => { index.add(p); exact.add(p); texts.push(p); topic.push(kind); memo = {}; }, more = () => { add(ALL[plain], plain % 6); plain++; };
  function build() { texts = ALL.slice(0, Math.min(FIRST, size)); plain = texts.length; index = createIndex(version, texts.slice(), how); exact = createIndex(0, texts.slice()); topic = texts.map((_, i) => i % 6); extra = []; space = false; memo = {}; tidy = false; }
  build(); if (same) { while (plain < size) more(); for (const [p, k] of same.extra) { extra.push([p, k]); add(p, k); } space = same.space; }

  /* ---------- one question ---------- */
  function ask(at, own = false, counts = false) {
    const q = at.map(f32), res = index.search(q, 1, live), truth = exact.search(q, 1).hits[0], hit = res.hits[0], late = harm?.id === 'grow' && res.measured > LIMIT, wrong = late || !hit || (hit.id !== truth.id && hit.dist > truth.dist);
    const one = { id: n++, at: q, res, truth, late, wrong, own, counts, t: 0, path: version === 2 ? trail(index, q, res).filter((s) => +s.f[1] < 3) : null }; asked.push(one); last.push(one); if (last.length > TWENTY) last.shift(); events.push(['soft', wrong ? .15 : .5]); return one;
  }
  const like = () => { const all = space ? [...TOPICS, NEW] : TOPICS; return around(all[Math.floor(random() * all.length)].at, .125, random); }, anywhere = () => [.1 + random() * (WIDE - .2), .08 + random() * .84];
  const place = { border: () => { const [a, b] = BETWEEN[Math.floor(random() * BETWEEN.length)].map((i) => TOPICS[i].at), m = .36 + random() * .28; return around([a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m], .04, random); }, island: () => around(NEW.at, .11, random), crowd: () => around(spot, .014, random), grow: like };

  /* ---------- breaking it: something happens to the map, then twenty questions come ---------- */
  function start(id) {
    build(); if (id !== 'grow') while (plain < size) more(); asked = []; last = []; live.result = null; told = null; harm = { id, left: TWENTY, t: 0, wrong: 0, late: 0, failed: 0, spent: 0, codes: 0, drop: [], next: 0 }; guess = 'open'; events.push([id === 'border' ? 'step' : 'ride']);
    if (id === 'island') { space = true; harm.drop = Array.from({ length: 30 }, () => [around(NEW.at, .11, random), 6]); }
    if (id === 'crowd') { const k = Math.floor(random() * 6); spot = around(TOPICS[k].at, .05, random); harm.drop = Array.from({ length: 40 }, () => [around(spot, .014, random), k]); }
    harm.quiet = { border: .3, island: 1.7, crowd: 1.7, grow: 1.2 }[id];
  }
  for (const id of ['border', 'island', 'crowd', 'grow']) live[id] = () => start(id);
  function finish() { live.result = { harm: harm.id, broken: harm.wrong, late: harm.late, failed: harm.failed, of: TWENTY, spent: Math.round(harm.spent / TWENTY), codes: Math.round(harm.codes / TWENTY) }; if (typeof guess === 'number') told = guess === (harm.wrong ? (harm.wrong < TWENTY / 2 ? 1 : 2) : 0); tidy = harm.id === 'grow'; harm = null; guess = null; shown = 0; next = t + 3.4; events.push(['result', live.result]); }
  function breaking(dt) {
    harm.t += dt; if (harm.id === 'grow' && plain < MANY) { const t0 = performance.now(); for (let i = 0; i < 40 && plain < MANY && (i < 14 || performance.now() - t0 < 8); i++) more(); harm.t = Math.min(harm.t, .6); return; }
    /* people go on asking while the new texts arrive */
    if (harm.drop.length && harm.t > .5) { for (let i = 0; i < 2 && harm.drop.length; i++) { const [p, k] = harm.drop.shift(); extra.push([p, k]); add(p, k); if (harm.drop.length % 10 === 0 && harm.drop.length) ask(around(TOPICS[Math.floor(random() * 6)].at, .1, random)); } }
    if (harm.drop.length || harm.t < harm.quiet) return; harm.ready = true; if (guess === 'open' && wait) return; if (guess === 'open') guess = null;
    if (harm.left && harm.t > harm.next) { harm.next = harm.t + .2; const q = ask(place[harm.id](), false, true); harm.spent += q.res.measured; harm.codes += q.res.codes; if (q.wrong) harm.wrong++; if (q.late) harm.late++; if (q.res.failed) harm.failed++; if (!--harm.left) harm.end = harm.t + 1.1; }
    if (!harm.left && harm.t > harm.end) finish();
  }

  live.tick = (dt) => {
    t += dt; shown += dt; for (const q of asked) q.t += dt * (q.counts ? 1.5 : 1); asked = asked.filter((q) => q.t < (q.counts ? (q.wrong ? 99 : 1.6) : q.wrong ? 3.2 : 2.3)); if (live.result && shown > 12) forget(); if (harm) return breaking(dt);
    /* more texts, or fewer: a few in each moment, so that one can see them fall */
    if (!live.result && tidy) build(); if (!live.result && !extra.length) for (let i = 0; i < 26 && plain < size; i++) more();
    if (t > next) { next = t + 1.5 + random() * .7; if (!live.result) ask(random() < .72 ? like() : anywhere()); }
  };
  function forget() { live.result = null; asked = asked.filter((q) => !q.counts); }
  live.events = () => { const l = events; events = []; return l; };
  live.can = (what) => what.startsWith('ask:') && !harm;
  live.press = (what) => { const [, x, y] = what.split(':').map(Number); if (harm) return; forget(); asked = []; next = t + 3; ask([x, y], true); };
  live.changed = (id) => { forget(); if (id !== 'count') { last = []; return; } const was = size; size = Math.round(live.count); if (!harm && (size < was || extra.length)) { build(); last = []; } };
  Object.defineProperties(live, { busy: { get: () => !!harm }, extra: { get: () => extra }, space: { get: () => space } });
  live.meters = () => { const l = last.length, mean = l ? last.reduce((s, q) => s + q.res.measured, 0) / l : 0, right = last.filter((q) => !q.wrong).length; return l ? [[Math.round(mean).toLocaleString('en-US'), mean > LIMIT], [version ? `${Math.max(1, Math.round(mean / texts.length * 100))}%` : '100%', mean / texts.length > .5], [`${right} of ${l}`, right < l]] : [['none yet', false], ['none yet', false], ['none yet', false]]; };

  /* ---------- the picture ---------- */
  live.view = () => {
    const now = asked.at(-1), topics = space ? [...TOPICS, NEW] : TOPICS, list = asked.filter((q) => q.t < 1.7 || q.wrong), lit = now && now.t < 2.2 ? now : null, pins = list.map((q) => ({ k: q.id, f: 'f0', at: q.at, soft: q !== now, tone: q.wrong && q.t > .8 ? 'bad' : 'ask' })), marks = [], fans = [], walks = [], falls = [], keep = (k, make) => (memo[k] ??= make());
    for (const q of list) {
      const hit = q.res.hits[0], here = q === now, { looked, again: twice } = q.res.way, quickly = q.counts, floor = version === 3 ? 'disk' : 'f0';
      if (q.t > .24 && q.t < (here ? 3 : 1)) { if (version === 2) walks.push({ k: q.id, path: q.path, ms: quickly ? 520 : 950, soft: !here || quickly }); else if (version < 2) fans.push({ k: q.id, f: 'f0', at: q.at, ids: looked, ms: quickly ? 320 : 620, keep: here ? undefined : .08 }); else { fans.push({ k: q.id, f: 'disk', at: q.at, ids: twice, ms: 420, wait: 260, keep: .4 }); if (here) falls.push({ k: q.id, from: 'f0', to: 'disk', ids: twice, ms: 520 }); } }
      if (q.t > (quickly ? .7 : .95)) { if (q.wrong && !q.late) marks.push({ k: 'x' + q.id, f: floor, at: texts[q.truth.id], from: q.at, tone: 'bad', ...(here && !quickly ? { text: 'missed', side: 'bottom' } : {}) }); else if (hit && !q.late && (here || q.t < 1.5)) marks.push({ k: 'y' + q.id, f: floor, at: texts[hit.id], from: q.at }); }
      if (version === 3) pins.push({ k: 'd' + q.id, f: 'disk', at: q.at, soft: true, tone: q.wrong && q.t > .8 ? 'bad' : 'ask' });
    }
    const floors = [], common = { at: texts, topic }, cells = version % 2 ? { centres: index.centres, open: lit?.res.way.opened || [], ms: 420, marks: version === 1 } : null;
    if (version < 2) floors.push({ k: 'f0', lev: 0, look: 'map', ...common, cells, base: lit ? .3 : .6, lit: lit ? new Set(lit.res.way.looked) : null });
    if (version === 2) for (const l of [2, 1, 0]) { const ids = keep('ids' + l, () => onFloor(index, l)); floors.push({ k: 'f' + l, lev: l, look: l ? 'glass' : 'map', ...common, ids: l ? ids : undefined, links: keep('net' + l, () => links(index, l)), name: ['Ground floor', 'First floor', index.links[index.start]?.length > 3 ? 'Second floor and up' : 'Second floor'][l], short: ['Ground', '1st floor', '2nd floor'][l], sub: some(ids.length, 'text'), base: lit ? .34 : .6, lit: lit ? new Set(lit.path.filter((s) => s.f === 'f' + l).flatMap((s) => [s.id, ...s.looked])) : null }); }
    if (version === 3) { const [xs, ys] = index.words.map((w) => w.map((x) => x[0])), code = keep('code', () => index.codes.map(([a, b]) => [xs[a], ys[b]])); floors.push({ k: 'f0', lev: 1, look: 'glass', ...common, code, snap: 1, grid: { xs, ys }, cells, name: 'Memory', sub: 'codes of 2 bytes', base: lit ? .28 : .6, lit: lit ? new Set(lit.res.way.looked) : null }, { k: 'disk', lev: 0, look: 'stone', ...common, ...(how.seek === false ? { at: index.file, ids: keep('file', () => [...index.file.keys()].filter((i) => index.file[i])) } : {}), name: 'Disk', sub: 'whole vectors', base: .45, lit: lit ? new Set(lit.res.way.again) : null }); }
    const spent = live.result ? live.result.spent : now ? now.res.measured : null; return { quick: true, press: !harm, wide: space ? WIDER : WIDE, tilt: version > 1 ? 1 : 0, deep: version === 3 ? .5 : .42, floors, pins, marks, fans, walks, falls, routes: [], topics, count: spent === null ? null : { value: spent, text: live.result ? 'distances a question' : 'distances measured', short: 'distances', bad: spent > LIMIT } };
  };

  /* ---------- in words ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const is = (text, ...acts) => ({ text, acts }); wait = guessing && !task;
    if (harm) {
      const [first, then] = { border: ['', 'Twenty questions land between two topics.'], island: ['Thirty texts about space arrive. Nobody wrote about that before.', 'Now twenty questions ask for them.'], crowd: ['Forty people write nearly the same text.', 'Now twenty questions ask for exactly one of them.'], grow: ['Ten times more texts, and nobody waits longer than 600 distances.', 'Here come twenty questions.'] }[harm.id];
      if (!harm.ready) return is(first || then); if (guess !== 'open' || !wait) return is(`${first} ${then}`.trim()); const say = (i) => () => { guess = i; };
      return { text: `${first} ${then}`.trim() + ' **How many get no good answer?**', ask: true, acts: [['None', say(0)], ['Some of them', say(1)], ['Half or more', say(2)]] };
    }
    if (live.result) { const v = verdict(live.result, live, task); return { text: (told === null ? '' : told ? '**Right.** ' : '**Not this time.** ') + v.text, bad: v.bad, acts: v.go !== undefined && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [] }; }
    if (plain < size && !extra.length) return is('More and more texts fall onto the map.');
    const q = asked.at(-1); if (q?.wrong && q.t > .9) return { text: q.res.failed ? '**The search stops with an error.** A vector is not where it should be in the file.' : ['', '**Missed.** The closest text stands in a cell that was not opened.', '**Missed.** The light got stuck before it reached the closest text.', '**Missed.** The closest text was not among the best codes, so nobody read it from the disk.'][version], bad: true, acts: [] };
    if (q?.own && q.t > .9) return is(`Found after ${some(q.res.measured, 'distance')}${version === 3 ? ` and ${some(q.res.codes, 'code')}` : ''}. **Press somewhere else on the map to ask there.**`);
    return is([`Every question measures all ${texts.length.toLocaleString('en-US')} texts. **Press anywhere on the map to ask there.**`, `A question opens ${live.open === 1 ? 'one cell' : `${live.open} cells`} and measures only what is in there. **Press close to a border to ask there.**`, 'The light walks from the top floor down, and looks at few texts on its way. **Press on the ground floor to ask there.**', `The codes pick the best ${Math.round(live.again)}, and only those are read from the disk. **Press on the upper floor to ask there.**`][version]);
  };
  return live;
}

/* one field of the table: how many of the twenty got a wrong answer, or one that came too late */
export const cell = (r) => (r.failed ? ['error', true, `${r.failed} of ${r.of} searches stop with an error`] : r.late ? ['late', true, `${r.late} of ${r.of} answers come too late`] : [String(r.broken), r.broken > 0, `${r.broken} of ${r.of} answers are wrong`]);

/* in a mission it says what happened, and gives no advice */
export function verdict(r, { version: v, again, open }, task = false) {
  const n = `**${some(r.broken, 'wrong answer')} of ${r.of}.**`, right = '**All twenty are right.**', cost = some(r.spent, 'distance');
  if (r.failed) return { text: `**${some(r.failed, 'search stops', 'searches stop')} with an error.** Some vectors are not where the index looks for them in the file.`, bad: true };
  if (r.late) return { text: `**${r.late} of ${r.of} come too late.** ${cost} for one question. ${v ? 'Open fewer cells.' : 'v0 is always right, and it can\'t do less.'}`, bad: true, go: v ? undefined : 1 };
  if (v === 0) return { text: `${right} v0 always is, because it looks at everything. The price: ${cost} for each question.` };
  if (!r.broken) return { text: `${right} And that with ${cost} for each question${v === 3 ? `, and ${some(r.codes, 'short code')}` : ''}.` };
  if (v === 1) return { text: `${n} The closest text stood across a border. Open more cells, or walk along links.`, bad: true, go: 2 };
  if (v === 2) return { text: `${n} The light got stuck on its way.${task ? '' : ' Let it remember more texts.'}`, bad: true };
  if (r.harm === 'island') return { text: `${n} The columns and rows were made before anybody wrote about space, so all the new texts look the same.`, bad: true };
  if (r.harm === 'crowd') return { text: `${n} All forty have the same code, and only ${Math.round(again)} texts get a second look.`, bad: true };
  if (r.harm === 'grow') return { text: `${n} Now dozens of texts share each code. Give more of them a second look.`, bad: true };
  return { text: `${n} ${open < 2 ? 'A border hides the closest text, or a rough code does. Open more cells.' : 'A rough code hides the closest text. Give more texts a second look.'}`, bad: true };
}
