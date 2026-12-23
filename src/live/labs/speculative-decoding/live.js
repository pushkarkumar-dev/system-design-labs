/* The two models at work, for "Break it" and the missions. The clock counts lifts of the big model, and one lift takes
   LIFT seconds of the visitor. It only runs while a model works, so nobody pays for the time in which the balls fall:
   the race against v0 stays exact. All words, guesses and balls come from decoder.js, and every result is counted. */
import { BIG as TABLE, END, WORDS, createCosts, createDice, createWriter, oneByOne, small, speculative, tree } from './decoder.js';
import { BIG, SMALL } from './press.js';
import { count, fan, line, race, speeds, texts } from './scene.js';

export const LIFT = .62;
const LAP = 40, RACE = 80, DRAWS = 4000, TEXTS = 30, STAY = 12;                // words of a round, words of a race, texts of the two counts, seconds a result stays
const SAY = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'], word = (n) => SAY[n] ?? String(n), Word = (n) => word(n)[0].toUpperCase() + word(n).slice(1), times = (v) => `${v.toFixed(1)}x`;
const NAMES = ['v0, one by one', 'v1, guess and check', 'v2, as far as it pays', 'v3, a second idea'];

export function createLive({ version = 1, knows = 70, cost = 20, K = 5, people = 1, how = {}, same = null, random = Math.random } = {}) {
  const live = { version, knows, cost, K, people, result: null }, costs = createCosts({ draft: cost / 100, batch: people }), dice = createDice(random);
  let words = same ? same.words : [{ k: 'p0', t: 0, i: 0, by: 'you' }], place = same ? same.place : 1, turn = same ? same.turn : 0;       // the text, the place of the next word
  const writer = createWriter({ version, prompt: words.map((w) => w.t), knows: knows / 100, K, costs, dice, how });
  let now = null, clock = 0, wide = 0, stats = [], lap = null, test = null, asked = null, shown = 0, events = [];

  /* ---------- one step after the other. Before zero the old words make room, and no clock runs ---------- */
  function next() {
    const alpha = writer.tuner?.alpha, s = writer.next(), n = s.guesses.length, tests = s.guesses.filter((g) => g.tested).length, work = s.cost * LIFT, write = s.calls * costs.draft * LIFT, gap = tests ? Math.min(.13, .7 / tests) : 0; wide = Math.max(s.K, wide - .34);
    now = { s, at: place, t: version && words.length > 1 ? -.28 : 0, base: clock, write, work, gap, one: write / Math.max(1, s.calls), judge: tests ? work + .5 + gap * tests : work - .2, open: s.guesses.map((g, i) => ({ k: `g${turn}-${i}`, t: g.token, i: place + (g.level ?? i), g })), own: { k: `b${turn}`, t: s.last.token, by: 'big' }, seats: Math.max(version ? 8 : 7, Math.ceil(wide) + 4), K: s.K, alpha, settled: false }; now.end = now.judge + (n ? .42 : .36); turn++;
  }
  const kept = () => now.open.filter((o) => o.g.kept);
  function take() { const l = kept(); words = [...words, ...l.map((o, i) => ({ k: o.k, t: o.t, i: now.at + i, by: 'small' })), { ...now.own, i: now.at + l.length }].slice(-16); place = now.at + l.length + 1; }
  function settle() {
    const { s } = now, n = s.tokens.length; now.settled = true; if (version !== 3) take(); events.push(['soft', Math.min(1, .15 + n * .12)]); stats.push([n, s.kept, s.guesses.length, s.cost]); if (stats.length > 40) stats.shift();
    if (lap.over) return; if (s.kept) lap.blocks.push([s.kept, SMALL]); lap.blocks.push([1, BIG, null, true]); lap.n += n; if (lap.n >= LAP) lap.over = clock;
  }
  const round = () => { lap = { base: clock, blocks: [], n: 0, over: 0, wait: 0 }; }, yard = () => Math.min(LAP, ((lap.over || clock) - lap.base) / costs.step(0, 1));
  function step(dt) {
    now.t += dt; clock = now.base + Math.min(Math.max(0, now.t), now.work) / LIFT; if (!lap.over && version && yard() >= LAP) lap.over = clock; if (lap.over && (lap.wait += dt) > 3 && now.settled) round();
    if (!now.down && now.t > now.write + .36) { now.down = true; events.push(['step', .12]); } if (!now.settled && now.t >= now.judge) settle(); if (now.settled && now.t >= now.end) { if (version === 3) take(); next(); }
  }
  live.changed = () => { costs.draft = live.cost / 100; costs.batch = live.people; writer.draft = small(live.knows / 100); writer.K = live.K; stats = []; round(); };

  /* ---------- three races against v0: 80 words, with something changed ---------- */
  function dash(harm, change, title, short) {
    const c = createCosts({ draft: (change.cost ?? live.cost) / 100, batch: change.people ?? live.people }), w = createWriter({ version, knows: (change.knows ?? live.knows) / 100, K: live.K, costs: c, dice, length: RACE, how }), steps = [];
    while (!w.over) { const from = w.time, had = w.words, s = w.next(), n = w.words - had; steps.push({ from, write: from + s.calls * c.draft, end: w.time, n: w.words, kept: Math.min(s.kept, n), own: n - Math.min(s.kept, n) }); }
    const one = c.step(0, 1), all = RACE * one; begin({ harm, kind: 'race', title, short, steps, one, clock: 0, stop: Math.min(w.time, all), speed: w.speedup, guesses: w.guessed / w.calls, lift: w.time / w.calls, ready: true, wait: 0, draft: c.draft, people: c.batch });
  }
  live.weak = () => dash('weak', { knows: 0 }, 'The small model knows one sentence, and nothing else', 'It knows one sentence');
  live.slow = () => dash('slow', { cost: 70 }, 'One guess takes 70% of a lift', 'A guess takes 70%');
  live.full = () => dash('full', { people: 200 }, '200 people share every lift', '200 people, one lift');
  /* ---------- two questions about the text ---------- */
  live.count = () => begin({ harm: 'count', kind: 'count', n: 0, tally: TABLE[0].map(() => [0, 0]) });
  live.stop = () => begin({ harm: 'stop', kind: 'stop', list: [], late: 0, behind: 0, wait: 0 });
  function begin(t) { live.result = null; asked = null; test = { ...t, t: 0, over: false }; events.push(['step', .5]); }
  function finish(r) { test.over = true; test.t = 0; live.result = { harm: test.harm, broken: 0, ...r }; events.push(['result', live.result]); }

  function run(dt) {
    test.t += dt; if (test.over) { if (test.t > STAY) back(); return; }
    if (test.kind === 'race') { if (test.ready) { if (!test.hold && test.t > .4) test.ready = false; return; } test.clock = Math.min(test.stop, test.clock + dt * test.stop / 3.6); if (test.clock >= test.stop) finish({ speed: test.speed, guesses: test.guesses, lift: test.lift }); return; }
    if (test.kind === 'count') {
      /* the same first word 4,000 times: what does this version write behind it? */
      const draft = writer.draft, upto = Math.min(DRAWS, Math.ceil(test.t / 2.8 * DRAWS)); for (; test.n < upto; test.n++) { const s = version === 0 ? oneByOne([0], TABLE, dice) : version === 3 ? tree([0], draft, TABLE, 2, 2, dice) : speculative([0], draft, TABLE, version === 2 ? Math.max(1, now.K) : live.K, dice, how); test.tally[s.tokens[0]][s.tokens.length > 1 ? 0 : 1]++; }
      if (test.n < DRAWS) return; const off = test.tally.map(([a, b], t) => (a + b) / DRAWS - TABLE[0][t]), wrong = Math.round(off.reduce((n, v) => n + Math.abs(v), 0) * 50), by = (f) => WORDS[off.indexOf(f(...off))]; finish({ broken: wrong > 4 ? wrong : 0, most: by(Math.max), least: by(Math.min), stayed: test.tally.reduce((n, [a]) => n + a, 0) }); return;
    }
    if ((test.wait += dt) < .13) return; test.wait = 0; const w = createWriter({ version, knows: live.knows / 100, K: live.K, costs, dice, end: END, length: 300, how, tuner: writer.tuner }); while (!w.over) w.next();
    const i = w.text.indexOf(END), text = { id: test.list.length, before: w.text.slice(0, i < 0 ? undefined : i + 1), behind: i < 0 ? [] : w.text.slice(i + 1) }; test.list.push(text); if (text.behind.length) { test.late++; test.behind += text.behind.length; events.push(['no']); } else events.push(['soft', .2]); if (test.list.length === TEXTS) finish({ broken: test.late, behind: test.behind });
  }
  const back = () => { test = null; live.result = null; asked = null; round(); };

  /* ---------- the clock: dt is seconds of the visitor ---------- */
  live.tick = (dt) => { if (test) run(dt); else step(dt); };
  live.events = () => { const l = events; events = []; return l; };
  Object.defineProperties(live, { words: { get: () => words }, place: { get: () => place }, turn: { get: () => turn }, busy: { get: () => !!test && !test.over } });
  const mean = () => stats.reduce((a, b) => a.map((v, i) => v + b[i]), [0, 0, 0, 0]), speed = () => { const [n, , , t] = mean(); return t ? n * costs.step(0, 1) / t : 1; };
  /* [what stands there, is it bad], in the order of lab.meters */
  live.meters = () => { const [n, stay, guessed] = mean(), few = stats.length < 4, v = speed(); return [[few ? 'counting' : (n / stats.length).toFixed(1), false], [guessed ? (few ? 'counting' : `${Math.round(stay / guessed * 100)}%`) : 'no guesses', !few && guessed > 0 && stay / guessed < .3], [few ? 'counting' : times(v), !few && v < .95]]; };

  /* ---------- the picture ---------- */
  const lanes = (place) => {
    const own = { name: `v${version}`, blocks: lap.blocks.length ? lap.blocks : [[0, BIG]], say: lap.over ? String(Math.min(LAP, lap.n)) : undefined }, a = yard(); if (!version) return { total: LAP, finish: true, place, rows: [own] };
    return { total: LAP, finish: true, place, rows: [{ name: 'v0', dim: true, blocks: [[a, BIG]], say: lap.over ? String(Math.floor(a)) : undefined }, own] };
  };
  const press = (down) => { const { s } = now, seats = live.people * (s.guesses.length + 1); return { lift: down ? 0 : 1, used: live.people > 1 && now.t > now.write - .1 && now.t < now.work ? Math.min(153, seats) : undefined, hot: live.people > 1 && down ? Math.min(1, Math.max(0, seats / 153 - 1) / 2) : 0 }; };
  function row() {
    const { t, s, open, at, one, work, gap } = now, n = open.length, down = t >= now.write && t < (n ? work : now.judge + .12), writing = n > 0 && t < now.write, judged = (i) => t >= work + i * gap + .52;
    const look = (o, i) => (o.g.tested && t >= work - .1 ? { ...o, q: o.g.have, p: o.g.want, ...(t >= work + i * gap ? { ball: o.g.ball * o.g.have } : {}), ...(judged(i) ? { state: o.g.kept ? 'stay' : 'go' } : {}) } : o);
    return line({
      low: true, from: at + now.K + 1 - now.seats, places: now.seats, tight: Math.max(6, Math.ceil(wide) + 2), words, guesses: now.settled ? [] : open.filter((_, i) => t >= (i + .5) * one).map(look), traces: now.settled ? open.map(look) : null, gone: now.settled ? open.filter((o) => !o.g.kept).map((o) => o.k) : undefined,
      press: { ...press(down), lit: n && t > now.write - .12 && t < work + .3 ? Array.from({ length: n + 1 }, (_, i) => at + i) : n || t < now.write - .2 ? [] : [at], name: 'Big model' }, pen: version ? (writing ? { i: at + Math.min(n - 1, Math.max(0, Math.floor(t / one))), write: t > 0, name: 'Small model' } : { rest: true }) : null,
      lanes: lanes(version === 2 ? [{ x: 1.2, w: 5.3 }, null] : null), bars: version === 2 ? speeds(now.settled ? writer.tuner.alpha : now.alpha, costs) : null,
    });
  }
  function ideas() {
    const { t, s, open, at, one, work, gap } = now, depth = s.shape[1], down = t >= now.write && t < (depth ? work : now.judge + .12), order = []; open.forEach((o, i) => { if (o.g.tested) order[i] = Object.keys(order).length; });
    const done = (i) => order[i] !== undefined && t >= work + order[i] * gap + .2, dead = (i) => { for (let j = i; j >= 0; j = open[j].g.up) if (done(j) && !open[j].g.kept) return true; return false; };
    return fan({
      words, depth, upto: depth ? Math.min(depth, Math.max(0, t / one)) : 0, light: now.settled, nodes: open.map((o, i) => ({ k: o.k, t: o.t, up: o.g.up, level: o.g.level, state: done(i) ? (o.g.kept ? 'stay' : 'go') : undefined, focus: order[i] !== undefined && !done(i) && t >= work + order[i] * gap, dim: (now.settled && !o.g.kept) || (!done(i) && dead(i)) })),
      own: now.settled ? { ...now.own, level: s.kept, up: open.findLastIndex((o) => o.g.kept) } : null, press: { ...press(down), on: depth ? t > now.write - .12 && t < work + .3 : down, name: 'Big model' }, pen: depth && t < now.write ? { write: true, name: 'Small model' } : { rest: true }, lanes: lanes(null),
    });
  }
  function dashing() {
    const { clock: c, steps, one, over } = test, i = steps.findIndex((s) => s.end > c + 1e-9), done = i < 0 ? steps : steps.slice(0, i), s = steps[i], a = Math.min(RACE, c / one), blocks = [], pump = (q) => Math.abs(Math.sin(Math.PI * q)); for (const d of done) { if (d.kept) blocks.push([d.kept, SMALL]); if (d.own) blocks.push([d.own, BIG, null, true]); } if (!blocks.length) blocks.push([0, BIG]); const n = done.at(-1)?.n ?? 0;
    const writing = s && c < s.write, own = { name: NAMES[version], short: `v${version}`, blocks, say: over ? `${n} words` : undefined, up: over ? .6 : writing ? 1 : s ? 1 - Math.min(1, (c - s.write) / (s.end - s.write) * 2) : .6, ...(version ? { pen: writing ? .5 + .5 * Math.sin((c - s.from) / (s.write - s.from) * 25) : 0 } : {}) };
    return race({ quick: true, title: test.title, short: test.short, total: RACE, rows: version ? [{ name: NAMES[0], short: 'v0', dim: true, blocks: [[a, BIG]], say: over ? `${Math.floor(a + 1e-9)} words` : undefined, up: over ? .6 : pump(c / one) }, own] : [own] });
  }
  const counting = () => count({ title: `After the word the, ${test.n.toLocaleString('en-US')} times`, short: `${test.n.toLocaleString('en-US')} times`, want: true, piles: TABLE[0].map((p, t) => [p, t]).filter(([p]) => p).map(([p, t]) => { const [a, b] = test.tally[t], stones = (v) => Math.round(v * 100 / DRAWS), all = stones(a + b); return { name: WORDS[t], want: p * 100, n: all, bad: test.over && Math.abs((a + b) / DRAWS - p) > .04, list: Array.from({ length: all }, (_, i) => ({ k: `c${t}-${i}`, tone: i < stones(a) ? SMALL : BIG, solid: true })) }; }) });
  live.view = (room) => (!test ? (version === 3 ? ideas() : row()) : test.kind === 'race' ? dashing() : test.kind === 'count' ? counting() : texts({ texts: test.list, quick: true }))(room);

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const is = (text, ...acts) => ({ text, acts }), go = (v) => (task || v > 3 ? [] : [[`Try v${v}`, () => to(v)]]);
    if (test?.over) { const v = verdict(live.result, version, test); return { text: (asked ? `**${asked}** ` : '') + v.text, bad: v.bad, acts: [...(v.go ? go(v.go) : []), ['Back to the text', back]] }; }
    if (test?.kind === 'race') {
      if (!test.ready || !version || !guessing) return is('Eighty words. **Who is at the flag first?**'); test.hold = true; const truth = test.speed > 1.1 ? 0 : test.speed < .95 ? 1 : 2, say = (i) => () => { asked = i === truth ? 'Right.' : 'Not this time.'; events.push([i === truth ? 'yes' : 'no']); test.hold = false; test.ready = false; };
      return { text: `${test.title}. **Is v${version} faster than v0 now?**`, ask: true, acts: [['Yes, faster', say(0)], ['No, slower', say(1)], ['About the same', say(2)]] };
    }
    if (test?.kind === 'count') return is('What does it write after the word the? The dashed lines say how often the big model wants each word.'); if (test) return is('Thirty short texts. Each of them has to stop at the word end.');
    if (!version) return is('One lift, one word. The press has lamps for 153 words, **and all of them but one stay dark.**');
    const slow = stats.length > 9 && speed() < .95; if (version === 1) return slow ? { ...is(`**Slower than v0.** The guesses cost more than they bring, and v1 goes on writing ${word(live.K)} of them.`, ...go(2)), bad: true } : is(`${Word(live.K)} ${live.K > 1 ? 'guesses' : 'guess'}, one lift. **Every orange word that stays is one lift less.**`);
    if (version === 2) return is(now.K ? `It takes the number of guesses with the highest bar, ${word(now.K)} at the moment. **When more of them fall, it guesses less.**` : 'No guess pays at the moment, so it writes like v0. Now and then it tries one, to see if that has changed.');
    const [w, d] = now.s.shape, n = now.open.length; return is(d ? `${Word(w)} ${w > 1 ? 'ideas' : 'idea'} for each place, ${word(d)} ${d > 1 ? 'places' : 'place'} ahead: ${n} ${n > 1 ? 'guesses' : 'guess'} in one lift. **One line of them becomes the text.**` : 'No guess pays at the moment, so it writes like v0. Now and then it tries one, to see if that has changed.');
  };
  round(); next(); return live;
}

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => (r.speed ? [times(r.speed), r.speed < .95, `${times(r.speed)} the speed of v0`] : r.harm === 'count' ? (r.broken ? [`${r.broken} off`, true, `${r.broken} of 100 words are wrong`] : ['right', false, 'Every word as often as the big model wants it']) : r.broken ? [`${r.broken} late`, true, `${r.broken} of ${TEXTS} texts go on behind their end`] : ['right', false, 'Every text stops at its end']);

/* what a test showed, in words: { text, bad, go } */
export function verdict(r, version, t) {
  if (r.harm === 'count') return r.broken ? { bad: true, text: `**${r.broken} of 100 words are wrong.** There is too much ${r.most} and too little ${r.least}. This is not the text of the big model any more.` } : { text: version ? `**Every word is as often as the big model wants it.** Orange are guesses that stayed, blue is what the big model put in their place.` : '**The big model alone.** These are the right numbers, and every other version has to reach them.' };
  if (r.harm === 'stop') return r.broken ? { bad: true, text: `**${r.broken} of ${TEXTS} texts go on behind their end.** That makes ${r.behind} words that nobody asked for.` } : { text: `**All ${TEXTS} texts stop at their end.** ${version ? 'Guesses behind it are thrown away.' : 'It writes one word at a time, so there is nothing behind it.'}` };
  const x = `**${times(r.speed)}.**`, lost = r.speed < .95, few = r.guesses < .5;
  if (!version) return { text: r.harm === 'full' ? `${x} v0 is the yardstick. But every lift takes ${t.one.toFixed(1)} times as long now, because all lamps are taken.` : `${x} v0 never asks the small model, so nothing changes. It is the yardstick for the others.` };
  if (r.harm === 'full') return { bad: lost, go: lost ? 2 : null, text: lost ? `${x} 200 people with ${word(Math.round(r.guesses) + 1)} words each: no lamp is free, and one step takes ${Math.round(r.lift)} times as long as a lift.` : `${x} No lamp is free, so a guess has to wait like every other word. v${version} sees that, and ${few ? 'stops guessing' : 'guesses less'}.` };
  const why = r.harm === 'weak' ? ['Most guesses fall, and each of them cost time.', 'Most guesses fall.'] : ['The guesses are good, but they are too slow.', 'Guesses are slow.'];
  return lost ? { bad: true, go: version < 2 ? 2 : null, text: `${x} ${why[0]} ${version === 1 ? 'v1 goes on all the same.' : `v${version} needed too long to see it.`}` } : { text: `${x} ${version === 1 ? `${why[1]} This time it still paid.` : `${why[1]} v${version} counts that, and writes ${r.guesses < 1 ? 'less than one' : `about ${word(Math.round(r.guesses))}`} for each lift.`}`, go: version < 3 ? version + 1 : null };
}
