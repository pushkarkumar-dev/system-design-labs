/* The shop under traffic, for "Break it" and the missions. The clock runs at real speed: two seconds of waiting last two
   seconds. Customers are counted in bulk, one light stands for many of them, and a light is slower than a customer.
   What can be found out afterwards is not written down here: ask() looks into what the version has kept. */
import { PATIENCE, SERVICES, createVersion, ids, sell, slowest, visit } from './watch.js';
import { CALL, column, many, ms, scene, some } from './picture.js';
import { PEOPLE, card } from './story.js';

const MORNING = 20000, DAY = 36000, NIGHT = 2600, NEW = 20000;       // customers before you came, seconds of a day in the shop, ms that it takes here, names that nobody has seen before
const HOP = 170, REMEMBER = 16;                                      // ms of a light from one service to the next, seconds that a result stays
const WANTS = { slow: { fay: 'cake', gus: 'wine' }, eggs: { fay: 'eggs' }, ice: { fay: 'ice' }, late: { fay: 'cake', gus: 'wine' }, cut: { fay: 'cake', gus: 'wine' } };
const STUCK = { cake: 'stock', wine: 'orders', eggs: 'stock', ice: 'stock' };      // the truth. No version ever gets to see it
const PATH = [['crowd', 'gateway'], ['gateway', 'orders'], ['orders', 'stock'], ['stock', 'orders'], ['orders', 'gateway'], ['gateway', 'crowd']];
const all = (fn) => Object.fromEntries(SERVICES.map((s) => [s, fn(s)])), bad = (r) => r.ms > 1000 || r.status >= 500;

/* What can be found out about these customers, with nothing but what the version has kept? no, that, who, where or wrong */
export function ask(version, v, victims, before) {
  const bars = version === 1 ? v : v.bars, log = version === 2 ? v : v.log, names = Object.keys(victims);
  if (!version) return { level: SERVICES.some((s) => v.mean(s) > 2 * before.mean[s]) ? 'that' : 'no' };
  const that = bars && bars.slower('gateway', 1000) + bars.failed('gateway') > before.bad, rows = bars ? [...bars.rows.values()] : [];
  if (!log) return { level: names.every((n) => rows.some((r) => r.customer === n)) ? 'who' : that ? 'that' : 'no' };
  const theirs = all(() => []), lines = names.map((n) => log.find((r) => r.customer === n && r.time >= before.time - 20 && bad(r))); for (const l of lines) for (const r of l) theirs[r.service].push(r);
  if (lines.some((l) => !l.length)) return { level: that ? 'that' : 'no', gone: true };
  const right = (blamed) => names.every((n) => blamed[n] === STUCK[victims[n]]), blamed = {}, lanes = [];
  if (version === 3) { names.forEach((n, i) => { const spans = v.trace(lines[i].find((r) => r.service === 'gateway').trace); lanes.push({ who: n, spans }); blamed[n] = slowest(spans).service; }); return { level: right(blamed) ? 'where' : 'wrong', blamed, lanes, theirs }; }
  /* v2: the lines of stock have no name. A slow one can only be his when nobody else was waiting at that moment */
  const near = lines.map((l) => { const g = l.find((r) => r.service === 'gateway'); return log.find((r) => !r.customer && bad(r) && r.time >= g.time && r.time <= g.time + g.ms); }), lost = [...new Set(near.flat())]; theirs.stock = lost;
  if (near.flat().length > lost.length) return { level: 'who', theirs }; names.forEach((n, i) => { blamed[n] = near[i].length ? near[i][0].service : 'orders'; }); return { level: right(blamed) ? 'where' : 'wrong', blamed, theirs };
}

/* how: what a mission changed in the code. same: the machine before the version switch was moved */
export function createLive({ version = 0, rate = 400, keep = 1e6, how = {}, same = null, random = Math.random } = {}) {
  const newID = ids(1 + Math.floor(random() * 1e6)), v = createVersion(version, { keep, newID, label: how.label }), live = { version, rate, keep, v, result: null }, bars = version === 1 ? v : v.bars, log = version === 2 ? v : v.log;
  let t = same?.t ?? 0, customers = 0, owed = 0, strangers = 0, lights = [], nextLight = 0, nextID = 0, cards = all(() => []), push = 0, events = [];
  let act = null, phase = null, since = 0, victims = {}, before = null, found = null, guess = null, shown = 0;      // the harm, where it is, who was hit, what the version knew before
  const go = (p) => { phase = p; since = t; }, age = () => t - since, regular = () => PEOPLE[Math.floor(random() * PEOPLE.length)];
  const bread = (n, customer = regular()) => { customers += n; return sell(v, { customer, item: 'bread', n, time: t }); };
  /* everybody who came before you did. Each regular has been here */
  for (const name of PEOPLE) bread((same?.customers ?? MORNING) / PEOPLE.length, name); if (log) { const last = log.last(60); for (let i = 0; i < 6; i++) for (const s of SERVICES) cards[s].push(leaf(last.filter((r) => r.service === s).at(-1 - i), nextID - i)); nextID++; }

  function leaf(r, id) { const c = card(r, `${r.service}-${id}`); return version === 3 ? { ...c, text: r.trace.slice(0, 4), short: r.trace.slice(0, 4), tone: 'plain' } : c; }
  const speed = () => 1000 / (2 + 1.1 * Math.log2(live.rate / 50));                 // ms between two lights
  function traffic(dt) {
    owed += live.rate * dt / 1000; const n = Math.floor(owed); owed -= n; let last = n ? bread(n) : null;
    if (t > nextLight && phase !== 'day') { nextLight = t + speed(); lights.push({ id: nextID++, born: t, r: last || visit(v, { customer: regular(), time: t }) }); }
    for (const l of lights) { const was = l.hop ?? -1; l.hop = Math.floor((t - l.born) / HOP); if (l.hop !== was && l.hop > 2 && l.hop < 6) { push++; const r = l.r.find((x) => x.service === PATH[l.hop][0]); if (log && phase !== 'show' && r) { cards[r.service].unshift(leaf(r, l.id)); cards[r.service].length = Math.min(7, cards[r.service].length); } if (l.hop === 5) events.push(['soft', .12 + random() * .1]); } }
    lights = lights.filter((l) => t - l.born < HOP * 6);
  }

  /* ---------- breaking it ---------- */
  function begin(harm) {
    act = harm; victims = WANTS[harm]; found = guess = live.result = null; before = { time: t, mean: version ? null : all(v.mean), bad: bars ? bars.slower('gateway', 1000) + bars.failed('gateway') : 0 }; events.push([harm === 'eggs' ? 'off' : 'ride']); go('wait');
  }
  for (const harm in WANTS) live[harm] = () => begin(harm);
  const buy = () => { for (const customer in victims) { customers++; sell(v, { customer, item: victims[customer], time: before.time - (customer === 'gus' ? 20 : 0), forgets: act === 'cut' ? 'orders' : null, guard: how.guard !== false }); } };
  const wait = () => (act === 'eggs' ? 700 : act === 'ice' ? 2600 : 2040), reveal = () => (version === 3 && found?.lanes ? 2700 : 1500);
  /* the answer comes from the version itself, now */
  function look() { found = ask(version, v, victims, before); go('show'); shown = 0; events.push(['step', .5]); return found.level; }
  function done() {
    const numbers = version === 2 ? 0 : v.numbers(), full = numbers > 1e5; live.result = { was: before.mean?.gateway, harm: act, level: found.level, blamed: found.blamed, gone: found.gone, numbers, broken: found.level === 'no' || found.level === 'wrong' || full ? 1 : 0, full, customers, keep: live.keep, mean: version ? 0 : v.mean('gateway') };
    live.result.words = full ? `${numbers.toLocaleString('en-US')} numbers` : { no: 'It found nothing', that: 'It knows that it happened', who: 'It knows who it was', where: 'It knows where it was', wrong: `The trace blames ${found.blamed?.fay}` }[found.level];
    if (act === 'ice') buy(); events.push(['result', live.result]); go('after');
  }

  /* ---------- the clock: dt is seconds of the visitor ---------- */
  live.tick = (dt) => {
    const step = Math.min(dt, .1) * 1000; t += step; traffic(step);
    if (phase === 'wait' && age() > wait()) { if (act !== 'ice') buy(); if (act === 'late') { go('day'); events.push(['ride']); } else { go('ask'); events.push([act === 'eggs' ? 'no' : 'step', .4]); } }
    else if (phase === 'day') {
      const part = Math.min(1, step / NIGHT), n = Math.round(live.rate * DAY * part), names = how.label ? Math.round(NEW * part) : 1; for (let i = 0; i < names; i++) bread(n / names, how.label ? `${PEOPLE[strangers % 20]} ${20 + strangers++}` : regular());
      if (log && t > nextLight) { nextLight = t + 110; for (const s of SERVICES) { const r = log.last(9).filter((x) => x.service === s).at(-1); if (r) cards[s] = [leaf(r, nextID), ...cards[s].slice(0, 6)]; } nextID++; } if (age() > NIGHT) { go('ask'); events.push(['step', .4]); }
    } else if (phase === 'show' && age() > reveal()) done(); else if (phase === 'after' && (shown += dt) > REMEMBER) { phase = act = null; live.result = null; victims = {}; }
  };
  live.events = () => { const l = events; events = []; return l; };
  live.changed = (id) => { if (id === 'keep' && log) log.keep = live.keep; };
  Object.defineProperties(live, { t: { get: () => t }, customers: { get: () => customers }, busy: { get: () => !!phase && phase !== 'after' } });
  live.meters = () => [[many(customers), false], [version === 2 ? 'none' : many(v.numbers()), version !== 2 && v.numbers() > 1e5], [log ? many(log.size) : 'none', false]];
  /* a lone bar can be pressed: it is the same as the button */
  live.can = (what) => what.startsWith('bar:') && phase === 'ask' && version % 2 === 1; live.press = () => { if (phase === 'ask') { guess = null; look(); } };

  /* ---------- the picture ---------- */
  live.view = (room) => {
    const waiting = phase === 'wait' || (act === 'ice' && busy()), open = phase === 'show' || phase === 'after', s = { quick: true, crowd: { flow: 1 }, fay: {}, gus: {}, flow: .5, act: all(() => .5) }, late = act === 'late' && phase !== 'wait';
    s.sends = lights.flatMap((l) => { const p = (t - l.born) / HOP, i = Math.floor(p); return i < 6 ? [{ k: `${l.id}-${i}`, from: PATH[i][0], to: PATH[i][1], t: p - i, tone: i > 2 ? 'back' : undefined }] : []; });
    for (const who in victims) { const gaveUp = act === 'ice' && phase === 'after', n = gaveUp ? PATIENCE : act === 'ice' ? t - before.time : Math.min(2000, t - before.time), failed = act === 'eggs' && phase !== 'wait'; s[who] = { busy: waiting, focus: waiting && act !== 'ice' && phase === 'wait', tag: phase === 'wait' || act !== 'eggs' ? [ms(Math.round(n / 10) * 10), failed || act === 'ice' ? 'bad' : waiting ? 'gold' : 'plain'] : ['error', 'bad'] }; }
    if (waiting) { s.ring = all(() => clamp01((t - before.time) / 2000)); s.act = all(() => 1); }
    if (!version) { s.dial = { mean: all(v.mean), push }; if (open) s.marks = marks(room); }
    if (bars) { const pile = how.label && v.numbers() > 5000; s.bars = { count: all(bars.bars), bad: all(bars.broken), half: 40, press: phase === 'ask', mark: open && found.level !== 'no' ? 'gateway' : null }; if (pile) s.pile = { rows: v.rows.size, of: NEW * 2, numbers: v.numbers(), name: (j) => `${PEOPLE[j % 20]} ${20 + j}` }; if (open && version === 1 && found.level === 'that') s.marks = [{ k: 'who', to: lone('gateway'), side: 'right', text: 'who?', tone: 'bad' }]; }
    if (log) { s.lines = cards; s.shelf = all(() => some(log.size / 3, 'line')); }
    if (open && log) searched(s, room); if (phase === 'day') s.keep = `${String(Math.floor(10 + 24 * age() / NIGHT) % 24).padStart(2, '0')}:00`; else if (late && busy()) s.keep = 'The next day';
    return scene(s)(room);
  };
  const busy = () => live.busy, clamp01 = (x) => Math.max(0, Math.min(1, x)), lone = (s) => { const b = bars.bars(s), i = b.findLastIndex((n) => n > 0); return `b-${s}-${i}`; };
  const marks = () => { const at = act === 'eggs' ? 10 : 2000; return act === 'ice' ? [] : [{ k: 'm', to: column(at), row: 0, side: 'bottom', text: Object.keys(victims).map((w) => CALL[w]).join(' and '), tone: act === 'eggs' ? 'bad' : 'gold' }]; };
  function searched(s, { narrow }) {
    const put = (r, extra) => ({ ...card(r, `${r.customer || 'lost'}-${r.service}`, extra), hurt: r.status >= 500 }), names = Object.keys(victims).map((w) => CALL[w]).join(', '); s.search = `Search: ${names}`;
    if (!found.theirs) { s.lines = all(() => []); s.shelf = all(() => 'nothing found'); return; }
    if (version === 2) { s.lines = all((k) => found.theirs[k].map((r) => put(r))); s.shelf = all((k) => `${found.theirs[k].length} of ${some(log.size / 3, 'line')}`); return; }
    /* v3: first the thread, then the pieces on one clock */
    const example = v.example('gateway', bars.bars('gateway').findLastIndex((n) => n > 0)), last = found.lanes.find((l) => l.spans[0].trace === example?.trace) || found.lanes[0], slow = phase === 'after' || age() > 1250; s.search = null; s.bars.quiet = true;
    if (!slow) { s.lines = all((k) => last.spans.filter((r) => r.service === k).map((r) => ({ ...put(r), k: `${last.who}-${k}`, text: r.trace.slice(0, 4), short: r.trace.slice(0, 4), tone: last.who === 'fay' ? 1 : 3 }))); s.shelf = null; s.threads = [{ who: last.who, keys: [lone('gateway'), ...last.spans.map((r) => `${last.who}-${r.service}`)] }]; return; }
    s.bars = s.lines = s.shelf = null; s.lanes = found.lanes; s.clock = act === 'eggs' ? 10 : 2000; s.threads = found.lanes.map((l) => ({ who: l.who, keys: l.spans.map((r) => `${l.who}-${r.service}`) }));
  }

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const is = (text, ...acts) => ({ text, acts });
    if (phase === 'wait') return is(act === 'eggs' ? 'Fay wants eggs, and somebody in stock drops them.' : act === 'ice' ? 'Fay wants ice, and the freezer does not open. She waits, and waits.' : act === 'cut' ? 'Orders does not hand the number on any more. And Fay and Gus have to wait again.' : 'Fay and Gus have to wait. All three services are busy, and **you do not see where they are stuck.**');
    if (phase === 'day') return is('Nobody looks. The day goes on, the night comes, and the customers keep coming.');
    if (phase === 'ask') {
      const what = { slow: 'Two seconds, for both of them.', eggs: 'Fay gets an error, and no eggs.', ice: 'Fay is still waiting.', late: 'The next day Fay and Gus call. They had to wait for two seconds.', cut: 'Two seconds again, for both of them.' }[act], one = act === 'eggs' || act === 'ice', wrong = act === 'cut' && version === 3;
      if (!guessing) return is(what, [['Look at the average', 'Look at the bars', 'Search for ' + (one ? 'Fay' : 'them'), act === 'ice' ? 'Search for Fay' : 'Pull on the thread'][version], () => look()]);
      const pick = (want) => () => { const got = look(); guess = (wrong ? found.blamed.fay : got) === want ? 'Right.' : 'Not this time.'; events.push([guess === 'Right.' ? 'yes' : 'no']); };
      if (wrong) return { text: `${what} **Where does the trace say that Fay was stuck?**`, ask: true, acts: [['In the gateway', pick('gateway')], ['In orders', pick('orders')], ['In stock', pick('stock')]] };
      return { text: `${what} **What can v${version} tell you${act === 'ice' ? ' now' : ''}?**`, ask: true, acts: [['Nothing', pick('no')], ['That it happened', pick('that')], ['Who it was', pick('who')], ['Where it went wrong', pick('where')]] };
    }
    if (phase === 'show') return is(['You look at the average.', 'You look for a bar that stands alone.', 'You search the lines.', found.lanes ? 'You press the lone bar, and pull on its thread.' : 'You press the bars, and search the lines.'][version]);
    if (live.result) { const r = verdict(live.result, version, how); return { text: (guess ? `**${guess}** ` : '') + r.text, bad: r.bad, acts: r.go && !task ? [[`Try v${r.go}`, () => to(r.go)]] : [] }; }
    return is(['Everybody buys bread, and all pointers say that the shop is fine. **Send somebody who has to wait.**', 'Every customer raises one bar, and all of them are quick. **Send somebody who has to wait.**', 'Every service writes a line for every customer, and stock does not know the name. **Send somebody who has to wait.**', 'Every customer gets a number, and it is on all three lines. **Send somebody who has to wait.**'][version]);
  };
  return live;
}

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => ({ no: ['no', true, 'It found nothing'], that: ['that', false, 'It knows that it happened'], who: ['who', false, 'It knows who it was'], where: ['where', false, 'It knows where it went wrong'], wrong: ['wrong', true, 'It blames the wrong service'] })[r.level];

/* what came out, in words: { text, bad, go } */
export function verdict(r, version, how = {}) {
  const v = 'v' + version, day = `${many(r.customers)} customers`, lines = `${many(r.keep)} lines`;
  if (r.full) return { text: `**${r.numbers.toLocaleString('en-US')} numbers.** Every new customer brings two rows of bars, one in the gateway and one in orders. No row ever goes away.`, bad: true };
  if (r.level === 'wrong') return { text: `**It blames ${r.blamed.fay}.** ${r.harm === 'eggs' ? 'The crash in stock left no line at all, so the trace ends one service too early.' : 'The trace ends there, so orders gets the two seconds of stock. And no error says that a piece is missing.'}`, bad: true };
  if (r.harm === 'ice') return { text: `**Nothing.** ${v} writes a request down when it is done, and this one was never done. After 30 seconds Fay gave up, and only then came the first mark.`, bad: true };
  if (r.level === 'no') return { text: version ? `**Nothing.** ${v} keeps ${lines}, and the day wrote ${many(r.customers * 3)}. Theirs are gone. v1 would still know that it happened.` : `**Nothing.** The average ${r.harm === 'eggs' ? `still says ${ms(r.mean)}. An error is quick, so it even looks good.` : ms(r.was) === ms(r.mean) ? `says ${ms(r.mean)}, as before. So many others were quick.` : `went from ${ms(r.was)} to ${ms(r.mean)}. Nobody gets up for that.`}`, bad: true, go: version ? null : 1 };
  if (r.level === 'that') return { text: version === 3 ? `**That it happened.** The bar still knows it. But its thread leads to lines that are gone: ${v} keeps ${lines}.` : r.harm === 'eggs' ? '**That it happened.** Every service has counted one error. Nobody knows whose it was.' : `**That it happened.** Two blocks stand far to the right${r.harm === 'late' ? `, even after ${day}` : ''}. They have no names.`, go: version === 1 ? 2 : null };
  if (r.level === 'who') return { text: how.label ? '**Who it was.** The bars know the names now: Fay and Gus.' : `**Who it was.** Fay and Gus have the same two lines. Stock has a slow one too, but **nobody knows whose it is.**`, go: version === 2 ? 3 : null };
  return { text: r.harm === 'eggs' ? (version === 2 ? '**Where it went wrong.** Stock has one line with an error, at the same moment. With many errors at once, nobody could match them.' : '**Where it went wrong.** The thread of Fay ends in stock, and that piece crashed.') : '**Where each of them was stuck.** Fay in stock, and Gus in orders. They waited equally long, for two reasons.' };
}
