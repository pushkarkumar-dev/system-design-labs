/* The town under traffic: Alice asks again and again, and each version answers with its real rules (graph.js). The right
   answer is looked up with the untouched v0, so a wrong one is counted and not assumed. How fast it all goes is a setting. */
import { CITIES, NAMES, OLD_ROADS, ROADS, STRANGERS, ask, cheapest, createTown, lasts, place } from './graph.js';
import { flood, known, layout } from './picture.js';
import { cityView, squareView } from './views.js';

const n = (x) => x.toLocaleString('en-US');

export function createLive({ version = 0, hops = 3, how = {}, same = null, random = Math.random } = {}) {
  const live = { version, hops, how, result: null };
  let town = createTown(how), roads = OLD_ROADS, scene = version === 3 ? 'city' : 'square', start = 0, trip = [0, 3], pick = null, gone = [];
  let q = null, clock = 0, rest = 0, runs = 0, harm = null, events = [], guess = null, wait = false, told = null, shown = 0, seenRows = 0;
  if (same) {
    town.strangers = same.town.strangers; town.edges = new Map(same.town.edges); town.next = same.town.next;
    town.own = NAMES.map((_, p) => [...town.edges.values()].filter((e) => e.from === p).map((e) => e.id)); roads = same.roads; scene = same.scene;
  }

  /* ---------- one question ---------- */
  function run() {
    runs++; clock = 0; rest = 0; seenRows = 0;
    if (scene === 'square') {
      q = ask(town, live.version, { start, hops: Math.round(live.hops) }); q.length = lasts(q.ops); q.speed = Math.max(1, q.length / 6.5); return;
    }
    const found = cheapest(roads, live.version, trip[0], trip[1], how), truth = cheapest(roads, 0, trip[0], trip[1]);
    q = { city: true, found, cost: found.way?.cost, truth: truth.way?.cost, looked: found.looked };
    if (live.version === 3) { const top = flood({ roads, from: trip[0], to: trip[1], how }).top; q.pace = Math.min(.55, 4 / Math.max(1, top)); q.length = top * q.pace; } else q.length = Math.min(4.5, found.ways.length * 1.2);
    q.speed = 1;
  }
  const over = () => clock >= q.length + 1e-6;
  run();

  /* ---------- breaking it: something changes in the town, then Alice asks ---------- */
  const CHANGES = {
    strangers: () => { town.strangers = STRANGERS; },
    circle: () => { town.add(3, 0); },
    cut: () => { town.cut(1); gone = [[0, 2]]; },
    road: () => { roads = ROADS; },
  };
  function begin(id) {
    town = createTown(how); roads = OLD_ROADS; gone = []; start = 0; trip = [0, 3]; pick = null; live.result = null; told = null;
    scene = id === 'road' ? 'city' : 'square'; harm = { id, t: 0, asked: false }; guess = 'open';
    CHANGES[id](); run(); events.push([id === 'strangers' ? 'ride' : id === 'cut' ? 'off' : 'hit']);
  }
  for (const id in CHANGES) live[id] = () => begin(id);
  /* what happened, compared with the right answer */
  function result() {
    if (scene === 'city') return { harm: harm.id, failed: false, broken: q.cost === q.truth ? 0 : 1, edges: q.looked.edges, cost: q.cost };
    const clean = createTown(); clean.strangers = town.strangers; clean.edges = new Map(town.edges);
    const right = ask(clean, 0, { start, hops: Math.round(live.hops) }).rows.join(), broken = q.failed || q.rows.join() !== right ? 1 : 0;
    return { harm: harm.id, failed: q.failed, broken, edges: q.looked.edges, rows: q.rows.length };
  }
  function breaking(dt) {
    harm.t += dt;
    if (harm.t < 1.1) return;
    if (guess === 'open' && wait) return;
    if (guess === 'open') guess = null;
    if (!over()) { clock += dt * q.speed; return; }
    if ((harm.rest = (harm.rest || 0) + dt) < .6) return;
    live.result = result(); if (typeof guess === 'number') told = guess === answer(live.result);
    harm = null; guess = null; shown = 0; rest = 0; events.push([live.result.broken ? 'no' : 'yes']); events.push(['result', live.result]);
  }
  /* which of the three guesses came true */
  const answer = (r) => ({ strangers: r.edges < 100 ? 0 : r.edges < 2000 ? 1 : 2, circle: r.failed ? 2 : 0, cut: r.failed ? 2 : r.broken ? 1 : 0, road: r.cost === 3 ? 0 : r.cost === 7 ? 1 : 2 })[r.harm];

  live.tick = (dt) => {
    if (harm) return breaking(dt);
    shown += dt; if (live.result && shown > 14) live.result = null;
    if (!over()) {
      clock += dt * q.speed;
      if (!q.city) { const rows = place(q.ops, clock).rows.length; if (rows > seenRows) { seenRows = rows; events.push(['soft', .5]); } }
      return;
    }
    rest += dt; if (rest > 2.4 && !live.result) run();
  };
  live.events = () => { const l = events; events = []; return l; };

  live.can = (what) => !harm && /^(p|cut|city):/.test(what);
  live.press = (what) => {
    if (harm) return; const [kind, i] = what.split(':'), at = Number(i); live.result = null; gone = [];
    if (kind === 'p') start = at;
    if (kind === 'cut') { const e = town.edges.get(at); if (!e) return; town.cut(at); gone = [[e.from, e.to]]; events.push(['off']); }
    if (kind === 'city') { if (pick === null) { pick = at; events.push(['step', .3]); return; } trip = [pick, at]; pick = null; }
    run();
  };
  const add = () => {
    const free = NAMES.map((_, p) => p).filter((p) => p !== start && !town.find(start, p)); if (!free.length) return;
    town.add(start, free[Math.floor(random() * free.length)]); gone = []; live.result = null; events.push(['hit']); run();
  };
  const turn = () => { scene = scene === 'city' ? 'square' : 'city'; live.result = null; pick = null; run(); };
  live.changed = () => { live.result = null; run(); };
  Object.defineProperties(live, { busy: { get: () => !!harm }, town: { get: () => town }, roads: { get: () => roads }, scene: { get: () => scene } });

  live.meters = () => {
    if (scene === 'city') {
      const cost = over() ? (q.cost === undefined ? 'no way' : `${q.cost} km`) : 'searching';
      if (live.version < 3) return [[over() ? n(q.looked.edges) : '0', false], [over() ? n(q.looked.nodes) : '0', false], [cost, over() && q.cost !== q.truth]];
      const at = known({ roads, from: trip[0], to: trip[1], how }, clock / q.pace); return [[n(at.read), false], [n(at.left), false], [cost, over() && q.cost !== q.truth]];
    }
    const seen = place(q.ops, clock);
    return [[n(seen.edges), seen.edges > 100], [n(seen.nodes), seen.nodes > 100], [over() && q.failed ? 'error' : `${seen.rows.length} rows`, over() && q.failed]];
  };

  /* ---------- the picture ---------- */
  live.view = () => (room) => {
    const l = layout(room.narrow);
    if (scene === 'city') {
      const flow = live.version === 3 ? { water: [0, 'end'], pace: q.pace, way: true } : { ways: [0, q.found.ways.length], length: q.length };
      return { ...cityView(l, { roads, from: trip[0], to: trip[1], how, run: 'live' + runs, clock, press: !harm, pick, ...flow }), quick: true };
    }
    const broke = q.failed && over();
    const view = squareView(l, town, { ops: q.ops, from: 0, to: q.ops.length, run: 'live' + runs, clock, count: true, people: true, own: live.version > 0, card: live.version > 1, answer: 7, title: `${NAMES[start]} reaches`, gone, broke }, { press: !harm, start, picking: true });
    return { ...view, quick: true };
  };

  /* ---------- in words ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    wait = guessing && !task;
    if (harm) {
      const [first, question, options] = {
        strangers: ['**1,000 strangers move into town.** Then Alice asks again.', 'How many friendships does the search read?', ['As few as before', 'About 1,000', 'More than 5,000']],
        circle: ['**Dave makes friends with Alice.** Now the arrows go round in a circle.', 'Does the search ever end?', ['Yes, it ends', 'No, never', 'It stops with an error']],
        cut: ['**Alice and Carol are not friends any more.** Then Alice asks again.', 'What comes back?', ['The right answer', 'A wrong answer', 'An error']],
        road: ['**A new road opens from Lake to Harbor.** Alice asks for the cheapest way.', 'How long is the way the search finds?', ['3 km', '7 km', '10 km']],
      }[harm.id];
      if (guess !== 'open' || !wait || harm.t < 1.1) return { text: first, acts: [] };
      return { text: `${first} **${question}**`, ask: true, acts: options.map((o, i) => [o, () => { guess = i; }]) };
    }
    if (live.result) {
      const v = verdict(live.result, live.version, task);
      return { text: (told === null ? '' : told ? '**Right.** ' : '**Not this time.** ') + v.text, bad: v.bad, acts: v.go !== undefined && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [] };
    }
    const other = [scene === 'city' ? 'Back to the friends' : 'Look at the roads', turn];
    if (scene === 'city') {
      if (pick !== null) return { text: `From **${CITIES[pick]}**. Now press the city where the way ends.`, acts: [other] };
      const bad = over() && q.cost !== q.truth;
      if (bad) return { text: `**Wrong.** It says ${q.cost} km from ${CITIES[trip[0]]} to ${CITIES[trip[1]]}, and there is a way of ${q.truth} km.`, bad: true, acts: [other] };
      return { text: live.version === 3 ? 'The water floods the closest city first. **Press two cities** to ask for the cheapest way between them.' : 'It tries every way there is, one after another. **Press two cities** to ask for the cheapest way.', acts: [other] };
    }
    if (q.failed && over()) return { text: '**The search stops with an error.** A person still keeps a line that is not in the big list.', bad: true, acts: [other] };
    const say = [
      'At every hop, v0 reads the whole list.',
      'A hop reads one person\'s lines. But every person is asked for their name.',
      'The card leads to the start. Then each hop reads one person\'s lines.',
      'Friends are found as in v2. The water is for roads.',
    ][live.version];
    return { text: `${say} **Press a person to start there, or a line to end a friendship.**`, acts: [['New friendship', add], other] };
  };
  return live;
}

/* one field of the table: the edges that were read. Red means that the answer was wrong, or that there was none */
export const cell = (r) => (r.failed ? ['error', true, 'The search stops with an error'] : [n(r.edges), r.broken > 0, `${n(r.edges)} edges read, and the answer is ${r.broken ? 'wrong' : 'right'}`]);

/* in a mission it says what happened, and gives no advice */
export function verdict(r, v, task = false) {
  if (r.failed) return { text: '**The search stops with an error.** A person still keeps a line that is not in the big list.', bad: true };
  if (r.harm === 'road') {
    if (r.broken) return { text: `**Wrong: ${r.cost} km.** The new road makes a way of 3 km, and the search never takes it.`, bad: true };
    return v === 3 ? { text: `**3 km, the right answer,** with ${r.edges} roads read. The water never leaves a city twice.` } : { text: `**3 km, the right answer,** after trying every way: ${r.edges} roads read. With 8 cities it was 13,699.`, go: task ? undefined : 3 };
  }
  if (r.broken) return { text: '**A wrong answer.** The list says one thing and the answer another.', bad: true };
  if (r.harm === 'strangers') {
    if (r.edges > 100) return { text: `**Right, but ${n(r.edges)} friendships read.** Every hop went through all the strangers.`, bad: true, go: 1 };
    return v === 1 ? { text: `**Only ${r.edges} friendships read.** But 1,005 people were asked to find Alice.`, go: 2 } : { text: `**Only ${r.edges} friendships read,** and the card found Alice at once. The strangers cost nothing.` };
  }
  if (r.harm === 'circle') return { text: `**It ends, and it is right:** ${r.rows} rows. One path never uses the same line twice.` };
  return { text: `**Right: ${r.rows} rows,** and ${n(r.edges)} friendships read. Carol is now reached over Bob only.` };
}
