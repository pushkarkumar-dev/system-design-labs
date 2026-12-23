/* The shop under traffic, for "Break it" and the missions. v0 and v1 answer one ticket after the other, v2 and v3
   search again and again. All answers, scores and limits come from shop.js. `how` is the change of a mission:
   envelope false tests the winner with the choosing tickets, aside false lets the search spend every call.
   Time here is a setting: it says how fast the picture moves, not how fast a model answers. */
import { FEW, INSTRUCTION, answer, createRandom, marks, optimize, quick, search as found, share, shop, toyLlm, trial, winner, limited, OutOfCalls } from './shop.js';
import { chart, percent, scene, ticketLine } from './scene.js';

const SHOP = shop(0), TRUTH = quick(SHOP, 'hidden'), FOUND = optimize(2, toyLlm, SHOP).truth;
const PEOPLE = ['Nina', 'Ben', 'Sara', 'Omar', 'Lena', 'Ivo'], RUNS = 200, EQUAL = 10, GOOD = .75, LEVER = 100, PAID = 250, STAY = 14;
/* 200 runs of five tickets still wobble by a few points, so a promise counts as too high from here on */
const TOO_MUCH = 6;
const NONE = [null, null, null, null, null], ENVELOPE = SHOP.test.length;
const places = (prompt) => prompt.demos.map((d) => SHOP.pool.indexOf(d));
const signed = (n) => (n > 0 ? `+${n}` : String(n));

export function createLive({ version = 2, trials = 10, tickets = 40, calls = 5000, how = {}, same = null, random = Math.random } = {}) {
  const live = { version, trials, tickets, calls, result: null }, dice = createRandom(Math.floor(random() * 4294967296));
  let next = same ? same.next : 0, set = version === 1 ? [0, 1, 2, 3, 4] : [], shown = null, lamps = [], dots = [], spent = 0;
  let search = null, clock = 0, test = null, asked = null, events = [], round = 0;
  const prompt = () => ({ instruction: INSTRUCTION, demos: set.map((i) => SHOP.pool[i]) });
  const few = () => SHOP.validation.slice(0, version === 2 ? FEW : live.tickets);

  /* ---------- v0 and v1: one ticket, one call, one lamp ---------- */
  function one() {
    const i = next++ % SHOP.validation.length, e = SHOP.validation[i], says = answer(toyLlm, prompt(), e.ticket), right = says === e.team;
    if (lamps.length === FEW) lamps = [];
    lamps.push({ right, topic: e.topic }); shown = { k: `t${next}`, ...ticketLine(PEOPLE[i % PEOPLE.length], e), says, right, who: PEOPLE[i % PEOPLE.length], team: e.team }; spent++; events.push(['soft', right ? .2 : .45]);
    if (lamps.length === FEW) { dots.push({ score: share(lamps.map((l) => l.right)) }); if (dots.length > 16) dots.shift(); }
  }

  /* ---------- v2 and v3: one trial after the other ---------- */
  const gap = () => Math.max(.09, Math.min(.85, 7 / live.trials)) * (version === 3 ? 1.1 : 1);
  function begin() {
    const paid = version === 3 ? live.calls - (how.aside === false ? 0 : ENVELOPE) : live.calls;
    search = { llm: limited(toyLlm, Math.max(0, paid)), history: [], real: [], over: null, wait: 0, k: ++round }; set = [];
  }
  function once() {
    let t;
    try { t = trial(search.llm, SHOP.pool, few(), dice); } catch (e) { if (!(e instanceof OutOfCalls)) throw e; return close(true); }
    const best = search.history.length ? winner(search.history).score : 0;
    set = places(t.prompt); search.history.push(t); search.real.push(TRUTH.score(set)); events.push(t.score > best && search.history.length > 1 ? ['yes'] : ['soft', .25]);
    if (search.history.length >= live.trials) close(false);
  }
  /* the search is over: v2 writes the winner down, v3 opens the envelope if it has the calls for it */
  function close(out) {
    const n = search.history.length, used = search.llm.used, o = (search.over = { out, n });
    if (!n || (out && version === 2)) { o.lost = true; events.push(['off']); return; }
    const best = winner(search.history); set = places(best.prompt); o.best = best; o.truth = search.real[search.history.indexOf(best)];
    if (version === 2) { o.says = best.score; events.push(['hit']); return; }
    const judges = how.envelope === false ? few() : SHOP.test;
    if (live.calls - used < judges.length) { o.lost = true; events.push(['off']); return; }
    o.says = share(judges.map((e) => answer(toyLlm, best.prompt, e.ticket) === e.team)); o.used = used + judges.length; events.push(['hit']);
  }

  /* ---------- what can go wrong ---------- */
  /* one shop of its own, one prompt the way this version finds it: how much does it promise, and how much is true? */
  function another(seed) {
    const data = shop(seed, 20, 40, ENVELOPE, 200), v = quick(data, 'validation'), real = quick(data, 'hidden'), own = createRandom(seed + 1);
    if (version < 2) { const s = version ? [0, 1, 2, 3, 4] : []; return { says: share(v.marks(s).slice(0, FEW)), truth: real.score(s) }; }
    const n = version === 2 ? FEW : live.tickets; let best = null, score = -1;
    for (let i = 0; i < live.trials; i++) { own.choice([INSTRUCTION]); const s = own.places(20, 5), got = share(v.marks(s).slice(0, n)); if (got > score) { score = got; best = s; } }
    const says = version === 2 ? score : how.envelope === false ? score : quick(data, 'test').score(best);
    return { says, truth: real.score(best) };
  }
  /* ten prompts that are all right in 75 of 100 cases: nothing but dice */
  function equals() {
    const n = version < 2 ? FEW : version === 2 ? FEW : live.tickets, of = version < 2 ? 1 : EQUAL, right = (m) => { let r = 0; for (let i = 0; i < m; i++) if (dice.random() < GOOD) r++; return r / m; };
    const list = Array.from({ length: of }, () => ({ score: right(n) })), best = winner(list).score;
    return { says: version === 3 && how.envelope !== false ? right(ENVELOPE) : best, truth: GOOD, list };
  }
  function start(t) { live.result = null; asked = null; test = { ...t, t: 0, over: false }; events.push(['step', .5]); }
  live.search = () => start({ harm: 'search', ready: true, done: 0, says: 0, truth: 0, base: 1000 + Math.floor(random() * 90000), all: [] });
  live.lucky = () => start({ harm: 'lucky', ready: true, done: 0, says: 0, truth: 0, all: [], last: [] });
  live.money = () => {
    const m = { harm: 'money', asks: version < 2 ? FEW : LEVER * (version === 2 ? FEW : live.tickets), paid: PAID, used: 0, ran: 0, lost: false };
    if (version === 2) { m.used = PAID; m.ran = PAID / FEW; m.lost = true; }
    else if (version === 3) {
      const room = how.aside === false ? PAID : PAID - ENVELOPE; m.ran = Math.min(LEVER, Math.floor(room / live.tickets)); m.used = how.aside === false ? PAID : m.ran * live.tickets + ENVELOPE;
      const judges = how.envelope === false ? live.tickets : ENVELOPE; m.lost = !m.ran || PAID - Math.min(room, m.ran * live.tickets) < judges;
      if (!m.lost) { const best = winner(found(toyLlm, SHOP.pool, few(), m.ran, createRandom(0))).prompt; m.value = String(percent(share(marks(toyLlm, best, how.envelope === false ? few() : SHOP.test)))); }
    } else { m.used = FEW; m.ran = 1; }
    start(m);
  };
  live.rule = () => {
    const prompt3 = () => { if (version < 2) return set; if (search.over?.best) return places(search.over.best.prompt); if (search.history.length) return places(winner(search.history).prompt); return [6, 18, 7, 17, 4]; };
    const s = prompt3(), before = TRUTH.score(s), after = TRUTH.rows.filter((r, i) => (SHOP.hidden[i].topic === 'refund' ? TRUTH.right({ ...r, team: 'account' }, s) : TRUTH.right(r, s))).length / TRUTH.rows.length;
    start({ harm: 'rule', set: s, before, after });
  };
  function finish(r) { test.over = true; test.t = 0; live.result = { harm: test.harm, broken: 0, ...r }; events.push(['result', live.result]); }

  function run(dt) {
    test.t += dt; if (test.over) { if (test.t > STAY) back(); return; }
    if (test.ready) { if (!test.hold && test.t > .35) { test.ready = false; test.t = 0; } return; }
    if (test.harm === 'search' || test.harm === 'lucky') {
      const many = test.harm === 'search', upto = Math.min(RUNS, Math.ceil(test.t / (many ? 2.6 : 2.2) * RUNS)), step = Math.min(upto, test.done + (many ? 5 : 12));
      for (; test.done < step; test.done++) { const r = many ? another(test.base + test.done) : equals(); test.says += r.says; test.truth += r.truth; test.all.push(r.says); if (r.list) test.last = r.list; }
      if (test.done < RUNS) return; const gap = (test.says - test.truth) / RUNS * 100;
      finish({ broken: gap > TOO_MUCH ? Math.round(gap) : 0, gap: Math.round(gap), says: test.says / RUNS, truth: test.truth / RUNS }); return;
    }
    if (test.harm === 'money') { if (test.t > 2) finish({ broken: test.lost ? 1 : 0, lost: test.lost, ran: test.ran }); return; }
    if (test.t > 1.8) { const drop = Math.round((test.before - test.after) * 100); finish({ broken: Math.max(0, drop), drop }); }
  }
  function back() { test = null; live.result = null; asked = null; if (version >= 2) begin(); }

  /* ---------- the clock: dt is seconds of the visitor ---------- */
  live.tick = (dt) => {
    if (test) return run(dt); clock += dt;
    if (version < 2) { if (clock >= .75) { clock = 0; one(); } return; }
    if (!search) begin();
    if (search.over) { if (clock >= 5.5) { clock = 0; begin(); } return; }
    if (clock >= gap()) { clock = 0; once(); }
  };
  live.changed = () => { test = null; asked = null; clock = 0; if (version >= 2) begin(); };
  live.events = () => { const l = events; events = []; return l; };
  live.can = (what) => version === 1 && !test && /^card:\d+$/.test(what);
  live.press = (what) => { if (!live.can(what)) return; const i = +what.slice(5); set = set.includes(i) ? set.filter((d) => d !== i) : [...set, i].slice(-FEW); dots = []; lamps = []; };
  Object.defineProperties(live, { next: { get: () => next }, busy: { get: () => !!test && !test.over } });
  const best = () => (search?.history.length ? winner(search.history) : null);
  const truthNow = () => { if (version < 2) return TRUTH.score(set); const b = best(); return b ? search.real[search.history.indexOf(b)] : null; };
  const saysNow = () => { if (version < 2) return dots.length ? dots[dots.length - 1].score : null; if (search?.over) return search.over.says ?? null; return best()?.score ?? null; };
  const spentNow = () => (version < 2 ? spent : search ? search.over?.used ?? search.llm.used : 0);
  /* [what stands there, is it bad], in the order of lab.meters */
  live.meters = () => {
    if (test?.over && test.says !== undefined && live.result.says !== undefined) return [[`${percent(live.result.says)} of 100`, live.result.broken > 0], [`${percent(live.result.truth)} of 100`, false], [String(spentNow()), false]];
    const says = saysNow(), truth = truthNow();
    return [[says === null ? 'no score yet' : `${percent(says)} of 100`, says !== null && truth !== null && says - truth > .08], [truth === null ? 'no score yet' : `${percent(truth)} of 100`, false], [spentNow().toLocaleString('en-US'), !!search?.over?.lost]];
  };

  /* ---------- the picture ---------- */
  const legend = (a, says, b, truth) => [[`${a} ${percent(says)}`, `${percent(says)}`, 'says'], [`${b} ${percent(truth)}`, `${percent(truth)}`, 'real', says - truth > .08]];
  function traffic() {
    if (version < 2) {
      const truth = TRUTH.score(set), ticket = shown ?? { k: 't0', ...ticketLine('Nina', SHOP.validation[0]) };
      return { sheet: set, ...(version ? {} : { teams: 'side', got: ticket.says, want: ticket.says ? ticket.team : undefined, who: ticket.who }), pick: version === 1, ticket, lamps: { k: `l${Math.floor((next - 1) / FEW)}`, list: [...lamps.map((l) => l.right), ...NONE].slice(0, FEW), n: FEW, words: [...lamps.map((l) => l.topic), ...['', '', '', '', '']].slice(0, FEW), pace: 0 }, field: { ...chart(dots, { slots: 16, line: truth, title: 'Score of every 5 tickets' }), short: 'Every 5', best: [] }, legend: [[`Really ${percent(truth)}`, `Real ${percent(truth)}`, 'real'], ...(version === 1 ? [[`Search: ${percent(FOUND)}`, `Search ${percent(FOUND)}`, 'says']] : [])] };
    }
    if (!search) begin();
    const h = search.history, o = search.over, last = h[h.length - 1], b = best(), n = few().length, truth = truthNow(), e = SHOP.validation[0];
    const says = last || o ? answer(toyLlm, prompt(), e.ticket) : undefined;
    return {
      sheet: set, stone: !!o?.best, ticket: { k: e.ticket, ...ticketLine('Nina', e), says, right: says === e.team },
      lamps: { k: `s${search.k}:${o ? 'w' : h.length}`, list: (o?.best ?? last)?.right.slice(0, n) ?? Array(n).fill(null), n, words: version === 3 ? undefined : SHOP.validation.slice(0, n).map((x) => x.topic), pace: h.length > 20 || o ? 0 : n > 10 ? 9 : 70 },
      field: chart(h, { slots: live.trials, truth: search.real, now: o ? -1 : h.length - 1 }),
      ...(b ? { legend: o?.says !== undefined && version === 3 ? legend('Envelope', o.says, 'Really', truth) : legend('Best', b.score, 'Really', truth) } : {}),
      ...(version === 3 ? { env: { name: o?.says !== undefined ? 'Opened' : o ? 'Stays shut' : '100 sealed tickets', short: o?.says !== undefined ? 'Opened' : o ? 'Shut' : '100 sealed', open: o?.says !== undefined, value: o?.says !== undefined ? String(percent(o.says)) : undefined } } : {}),
    };
  }
  function testing() {
    const t = test, over = t.over;
    if (t.harm === 'search' || t.harm === 'lucky') {
      const many = t.harm === 'search', says = t.done ? t.says / t.done : null, truth = t.done ? t.truth / t.done : null, list = many ? t.all.map((score) => ({ score })) : t.last;
      /* dots of equal height would hide each other, so a search stands at its own place from left to right */
      const f = chart(list, { slots: many ? RUNS : list.length || EQUAL, title: many ? 'What each of 200 searches promised' : version < 2 ? 'One prompt, no choice' : 'The last ten equal prompts', line: many ? undefined : GOOD });
      const final = over && version === 3;
      return { big: true, field: { ...f, short: many ? '200 promises' : 'Equal prompts', best: [], dots: f.dots.map((d) => ({ ...d, win: !many && d.win })), big: many ? 2.6 : 8, ...(says === null ? {} : { levels: [says, truth] }) }, note: many ? `${t.done} shops, each with its own tickets` : `${t.done} times: ten prompts, each right in 75 of 100`, noteShort: `${t.done} of 200 done`, ...(says === null ? {} : { legend: legend('Promised', says, 'Really', truth) }), ...(final ? { env: { open: how.envelope !== false, value: how.envelope !== false ? String(percent(says)) : undefined, name: how.envelope !== false ? undefined : 'Never used', short: how.envelope !== false ? undefined : 'Not used' } } : {}) };
    }
    if (t.harm === 'money') {
      /* what the search spends, and after it what the envelope gets */
      const paid = PAID, aside = version === 3 && how.aside !== false ? ENVELOPE : 0, search = version === 3 ? Math.min(PAID - aside, t.ran * live.tickets) : t.used, opens = version === 3 && !t.lost, later = over || t.t > 1.6;
      return { big: true, money: { paid, aside, search, test: opens && later ? (how.envelope === false ? live.tickets : ENVELOPE) : 0, wanted: t.asks, lost: t.lost && (version === 2 || later), say: version < 2 ? '5 calls, done' : `${t.ran} trials`, brief: `${t.ran} trials` }, ...(version === 3 ? { env: { name: later && t.lost ? 'No calls left for it' : opens && later ? 'Opened' : 'The envelope', short: later && t.lost ? 'No calls left' : 'Envelope', open: opens && later, value: opens && later ? t.value : undefined } } : {}), note: version === 2 ? (later ? 'No winner and no score' : '100 trials of five tickets') : version < 2 ? 'Nothing is searched: five calls are enough' : undefined, noteShort: version === 2 ? (later ? 'No winner, no score' : '100 trials wanted') : version < 2 ? 'Nothing is searched' : undefined };
    }
    const show = over || t.t > .8, e = SHOP.validation[0], says = answer(toyLlm, { instruction: INSTRUCTION, demos: t.set.map((i) => SHOP.pool[i]) }, e.ticket);
    return { sheet: t.set, stone: true, teams: 'side', got: says, want: show ? 'account' : 'returns', ticket: { k: 'rule', ...ticketLine('Nina', e), says, right: says === (show ? 'account' : 'returns') }, note: 'From today a refund goes to account', noteShort: 'Refund: account', ...(show ? { legend: [[`Yesterday ${percent(t.before)}`, `Was ${percent(t.before)}`, 'says'], [`Today ${percent(t.after)}`, `Now ${percent(t.after)}`, 'real', t.before - t.after > .01]] } : {}) };
  }
  live.view = (room) => scene({ data: SHOP, quick: true, ...(test ? testing() : traffic()) })(room);

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const is = (text, bad = false, ...acts) => ({ text, bad, acts }), go = (v) => (task || v > 3 ? [] : [[`Try v${v}`, () => to(v)]]);
    if (test?.over) { const v = verdict(live.result, version, how); return { text: (asked ? `**${asked}** ` : '') + v.text, bad: v.bad, acts: [...(v.go ? go(v.go) : []), ['Go on', back]] }; }
    if (test?.harm === 'search' || test?.harm === 'lucky') {
      const what = test.harm === 'search' ? 'Two hundred shops, each finds its prompt as this version does.' : 'All ten prompts are right in 75 of 100 cases. Keep the best.';
      if (!test.ready || !guessing || task) return is(what);
      test.hold = true; const truth = expected(test.harm, version, how), say = (i) => () => { asked = i === truth ? 'Right.' : 'Not this time.'; events.push([i === truth ? 'yes' : 'no']); test.hold = false; test.ready = false; test.t = 0; };
      return { text: `${what} **How much more is promised than is true?**`, ask: true, acts: [['Almost nothing', say(0)], ['About 10 of 100', say(1)], ['20 or more', say(2)]] };
    }
    if (test?.harm === 'money') return is(version < 2 ? 'This version needs five calls. Money is no problem for it.' : '100 trials are wanted, and 250 calls are paid. Watch them go.');
    if (test) return is('From today the shop sends refunds to account. The prompt stays as it was.');
    if (!version) return is(`No examples on the sheet. Every dot is five tickets. **They jump, though the prompt never changes.** It is right ${percent(TRUTH.score(set))} times in 100.`, false, ...go(1));
    if (version === 1) { const mine = TRUTH.score(set); return is(mine > FOUND ? `**You beat the search.** Your cards are right ${percent(mine)} times in 100, its cards ${percent(FOUND)}.` : `**Press cards** to put them on the sheet or take them off. Yours are right ${percent(mine)} times in 100. The search of v2 found ${percent(FOUND)}.`); }
    const o = search?.over, n = search?.history.length ?? 0;
    if (o?.lost) return is(version === 2 ? `**No calls left after ${o.n} trials.** v2 has no winner and no score: all that work is lost.` : o.n ? `**The envelope stays shut.** ${o.n} trials spent the calls, and none are left to test the winner.` : '**Not enough calls for one trial and the envelope.** No prompt comes out of this.', true, ...(task ? [] : [['Go on', begin]]));
    if (o) {
      const over = percent(o.says) - percent(o.truth), stop = o.out ? `The money ran out after ${o.n} trials. ` : '';
      if (version === 2) return is(`${stop}The winner promises **${percent(o.says)}**. On new tickets it is right ${percent(o.truth)} times in 100.`, over > 8, ...go(3));
      return is(`${stop}The envelope says **${percent(o.says)}**, and on 1,000 new tickets it is ${percent(o.truth)}. The choice had said ${percent(o.best.score)}.`);
    }
    return is(version === 2 ? `Trial ${n + 1} of ${live.trials}: five cards, five tickets. The best so far wins, **lucky or not**.` : `Trial ${n + 1} of ${live.trials}: five cards, ${few().length} tickets. **The envelope stays shut** until the search is over.`);
  };
  return live;
}

/* what the 200 runs will most likely say: 0 almost nothing, 1 about ten, 2 twenty or more */
function expected(harm, version, how) {
  if (version < 2) return 0; if (harm === 'lucky') return version === 2 ? 2 : how.envelope === false ? 1 : 0; return version === 2 ? 1 : 0;
}

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => {
  if (r.harm === 'money') return r.lost ? ['lost', true, 'No winner and no score comes out'] : ['fine', false, `A result comes out after ${r.ran} trials`];
  if (r.harm === 'rule') return r.drop > 0 ? [`-${r.drop}`, true, `Right ${r.drop} times in 100 less often`] : ['same', false, 'It never knew the old rule, so nothing changes'];
  return [signed(r.gap), r.broken > 0, r.broken ? `${r.broken} of 100 more are promised than are true` : 'Promised and true are close'];
};

/* what a test showed, in words: { text, bad, go } */
export function verdict(r, version, how = {}) {
  if (r.harm === 'money') {
    if (r.lost) return version === 2 ? { bad: true, go: 3, text: `**Everything is lost.** ${r.ran} trials ran, then no calls were left. v2 keeps no winner.` } : { bad: true, text: `**The envelope stays shut.** ${r.ran} trials spent the calls, and none are left to test the winner.` };
    return { text: version === 3 ? `**${r.ran} trials, then the envelope.** Its calls were put aside before the search, so a score still comes out.` : '**Five calls are enough.** A version that searches nothing needs no money for it.' };
  }
  if (r.harm === 'rule') return r.drop > 0 ? { bad: true, text: `**${r.drop} of 100 answers turned wrong overnight.** No score from yesterday could tell. The prompt needs new tickets.` } : { text: '**Nothing changes.** This prompt never knew where refunds go, so a new rule for them costs it nothing.' };
  const says = percent(r.says), truth = percent(r.truth), many = r.harm === 'search';
  if (r.broken) return { bad: true, go: version < 3 ? 3 : null, text: many ? `**Promised ${says}, true ${truth}.** On average over 200 shops, the winner of a search is praised for its luck.` : `**Promised ${says}, true ${truth}.** All ten prompts are equal. The winner is the lucky one.` };
  return { go: version < 2 ? version + 1 : null, text: version < 2 ? `**Promised ${says}, true ${truth}.** Nothing was chosen, so no luck was chosen with it. One run alone can still be far off.` : `**Promised ${says}, true ${truth}.** ${how.envelope === false ? '' : 'The envelope had no part in the choice, so it has no luck in it.'}` };
}
