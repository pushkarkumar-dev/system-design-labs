/* The checkout under traffic, for "Break it" and the missions. 500 people buy once a minute, and ten seconds pass here in
   one. When a question is open, the time slows down: then a second is a second. Who sees what is decided by the apps
   themselves, with flags.js. A light takes longer than a message, so the picture is a third of a second late. */
import { APPS, CHECKOUT, DARK, ORDER, PATIENCE, createApp, createStore, crowd, reach, seat } from './flags.js';
import { many, says, scene } from './picture.js';

const FAST = 10, FLY = .3, LOOK = 1.1, DOWN = 30, FOREVER = 75, REMEMBER = 14;     // seconds here in one, a light on its way, how long you look at a mistake, how long the server is away, when we stop waiting, how long a result stays
const ALL = crowd.flatMap((users, app) => users.map((u) => ({ u, app }))), PHONE = 1;

/* how: what a mission changed in the code. same: the machine before the version switch was moved */
export function createLive({ version = 0, percent = 10, every = 30, guest = '', how = {}, same = null, random = Math.random } = {}) {
  const live = { version, percent, every, guest, result: null }, named = how.named !== false, store = createStore(), start = random() * 30;
  const apps = APPS.map(() => createApp({ version, store, named, patience: how.patience || PATIENCE })), shown = APPS.map(() => ({ checkout: 0, dark: 0 })), has = new Uint8Array(ALL.length), both = new Uint8Array(ALL.length), red = new Uint8Array(ALL.length);
  const first = same?.first || ALL.map(() => random() * ORDER), hops = same?.hops || ALL.map(() => -9);
  let t = same?.t ?? 0, now = same?.now ?? 0, orders = same?.orders ?? 0, lost = same?.lost ?? 0, calls = same?.calls ?? 0, events = [], lights = [], id = 0;
  let act = null, phase = null, since = 0, wrong = null, failed = 0, off = null, guess = null, asking = false, late = [], dark = false, quietly = 0, wasOn = 0, still = 0;     // the event, where it is, what is broken, orders that failed, when you pulled the lever
  const want = () => (version ? { on: false, rules: live.percent > 0 ? [{ percent: live.percent, on: true }] : [] } : { on: true, rules: [] }), OFF = { on: false, rules: [] };
  let told = 0;                                                                  // when the last app had heard that it is off
  const go = (p) => { phase = p; since = now; still = 0; }, age = () => now - since, fire = (from, to, tone, more = {}) => lights.push({ id: id++, from, to, tone, born: now + (more.wait || 0), long: FLY, ...more }), sum = (list) => list.reduce((n, x) => n + x, 0);

  /* ---------- the flags on their way ---------- */
  function learn(k) { const a = apps[k]; ALL.forEach(({ u, app }, i) => { if (app !== k) return; has[i] = a.on(CHECKOUT, u); both[i] = has[i] && a.on(DARK, u); }); late.push({ k, at: now + FLY, checkout: reach(a.flag(CHECKOUT)), dark: reach(a.flag(DARK)) }); }
  const call = (k) => { const a = apps[k], heard = version === 2 ? a.call(t) : a.refresh(); fire(APPS[k].k, 'lever', 'ask', { born: now - (version === 2 ? 0 : FLY), lost: !store.up }); if (!heard) return false; calls++; fire('lever', APPS[k].k, 'back', { born: now + (version === 2 ? FLY : 0) }); learn(k); return true; };
  function edit(change, name = CHECKOUT) { store.edit(name, 'ana', change, t); if (version === 2) news(); }
  function news() { apps.forEach((a, k) => { const heard = a.hear(t); if (heard.includes('change')) { if (!lights.some((l) => l.tone === 'gold' && l.to === APPS[k].k && now - l.born < .12)) fire('lever', APPS[k].k, 'gold'); learn(k); } if (heard.includes('quiet')) { events.push(['ride']); a.next = t; } if (heard.includes('broken')) a.next = t + 4 + random() * 4; }); }
  function begin() {
    store.edit(CHECKOUT, 'ana', want(), t); if (same?.dark && version) { dark = true; store.edit(DARK, 'ana', want(), t); }
    apps.forEach((a, k) => { if (version === 2) a.call(t); else a.refresh(); calls++; a.next = t + 2 + (start + k * live.every / 3) % live.every; learn(k); shown[k] = { ...late.pop() }; });
  }
  const learned = () => apps.every((a) => !reach(a.flag(CHECKOUT)));

  /* ---------- the orders ---------- */
  function buy(step) {
    for (let i = 0; i < ALL.length; i++) {
      if (Math.floor((t - first[i]) / ORDER) === Math.floor((t - step - first[i]) / ORDER)) continue; orders++; hops[i] = now;
      const bad = wrong === 'checkout' ? has[i] : wrong === 'both' ? both[i] : 0; red[i] = bad; if (bad) { failed++; lost++; if (failed % 4 === 1) events.push(['soft', .1]); }
    }
  }

  /* ---------- breaking it ---------- */
  function breaks(harm) {
    calm(); if (dark) flip(); act = harm; failed = 0; off = null; guess = live.result = null; if (reach(store.flags.get(CHECKOUT)) !== reach(want())) store.edit(CHECKOUT, 'ana', want(), t);
    apps.forEach((a, k) => { if (version === 2) { if (a.line) a.hear(t); else a.call(t); } else a.refresh(); learn(k); }); wasOn = sum(has);
    if (harm === 'broken' || harm === 'dead') { wrong = 'checkout'; events.push(['no']); if (harm === 'dead') apps[PHONE].lose(); } else if (harm === 'server') { store.stop(); if (version === 2) news(); events.push(['off']); } else events.push(['step', .4]); go('look');
  }
  for (const harm of ['broken', 'dead', 'two', 'server']) live[harm] = () => breaks(harm);
  function pull() { off = t; told = 0; failed = 0; edit(OFF); events.push(['ride']); go('off'); }
  function second() { wrong = 'both'; edit(want(), DARK); events.push(['ride']); go('both'); }
  function done(never = false) {
    const two = sum(both), have = act === 'two' ? sum(has) : wasOn, n = act === 'two' ? two : act === 'server' ? 0 : failed, all = act === 'two' && two === have && have > 0 && have < 500;
    live.result = { harm: act, n, have, never, all, seconds: off === null ? 0 : Math.round((told || t) - off), percent: live.percent, broken: never || all ? 1 : act === 'broken' ? n : 0 };
    live.result.words = { broken: n ? `${many(n)} orders failed after the switch` : 'No order failed after the switch', dead: never ? 'The phone app never finds out' : `${many(n)} orders failed after the switch`, two: all ? 'The same people get everything' : `${many(n)} people have both`, server: 'Nobody noticed anything' }[act];
    events.push(['result', live.result]); go('after');
  }
  /* the dark mode comes or goes, and everybody changes the seat */
  function flip() { dark = !dark; edit(dark ? want() : OFF, DARK); events.push(['ride']); }

  /* ---------- the clock: dt is seconds of the visitor ---------- */
  live.tick = (dt) => {
    dt = Math.min(dt, .1); const step = dt * (phase === 'ask' ? 1 : FAST); t += step; now += dt; buy(step);
    if (version < 2) apps.forEach((a, k) => { if (t < a.next) return; a.next += live.every; call(k); });
    else { news(); apps.forEach((a, k) => { if (!a.line && t >= a.next && !call(k)) a.next = t + 5; }); if (now > quietly) { quietly = now + 1.5; apps.forEach((a, k) => { if (a.line) fire('lever', APPS[k].k, 'back', { lost: a.line.dead }); }); } }
    late = late.filter((x) => { if (x.at > now) return true; shown[x.k] = x; for (let i = 0; i < ALL.length; i++) if (ALL[i].app === x.k && !has[i]) red[i] = 0; return false; }); lights = lights.filter((l) => now - l.born < l.long * 1.05);
    const rest = (sec) => { still ||= now; return now - still > sec; };
    if (phase === 'look' && age() > LOOK) { go('ask'); events.push(['step', .5]); }
    else if (phase === 'off') { if (!told && learned()) told = t; if (learned() && !late.length) { if (rest(.6)) done(); } else if (t - off > FOREVER) done(true); }
    else if (phase === 'both') { if (apps.every((a) => reach(a.flag(DARK)) === reach(want())) && !late.length && rest(1.4)) done(); }
    else if (phase === 'down' && age() > DOWN / FAST) { store.start(); events.push(['step', .6]); go('up'); } else if (phase === 'up' && age() > .8) done();
    else if (phase === 'after' && age() > REMEMBER) calm();
  };
  /* the mistake is fixed, and Ana lets them in again */
  function calm() { if (!phase) return; const was = act; wrong = act = phase = live.result = null; off = null; red.fill(0); if (!store.up) store.start(); if (was === 'two') edit(OFF, DARK); else if (reach(store.flags.get(CHECKOUT)) !== reach(want())) edit(want()); }
  live.events = () => { const l = events; events = []; return l; };
  live.changed = (what) => { if (what === 'percent' && (!phase || phase === 'after')) { calm(); edit(want()); if (dark) edit(want(), DARK); } if (what === 'every') apps.forEach((a) => { a.next = Math.min(a.next, t + live.every); }); };
  live.can = (what) => what === 'lever' && !asking && (phase === 'ask' ? act === 'broken' || act === 'dead' : !phase || phase === 'after');
  live.press = () => { if (phase === 'ask') return pull(); if (phase) return calm(); const name = dark ? DARK : CHECKOUT; edit(reach(store.flags.get(name)) ? OFF : want(), name); };
  Object.defineProperties(live, Object.fromEntries(Object.entries({ t: () => t, now: () => now, first: () => first, hops: () => hops, orders: () => orders, lost: () => lost, calls: () => calls, dark: () => dark, busy: () => !!phase && phase !== 'after' }).map(([k, get]) => [k, { get }])));
  live.meters = () => [[many(orders), false], [many(lost), !!wrong && failed > 0], [many(calls), false]];

  /* ---------- the picture ---------- */
  live.view = (room) => {
    const lever = reach(store.flags.get(dark ? DARK : CHECKOUT)), two = act === 'two' && (phase === 'both' || phase === 'after'), me = String(live.guest || '').trim().slice(0, 14), hand = phase === 'ask' && (act === 'broken' || act === 'dead');
    const s = { quick: true, named, order: version ? (dark ? 'dark' : 'checkout') : 'crowd', flag: dark ? DARK : CHECKOUT, guest: me || null, lever, open: version === 2 && store.up, down: !store.up, press: live.can('lever'), hand, now, hops, red };
    if (!store.up) s.tag = ['down', 'bad'];
    s.apps = apps.map((a, k) => { const n = shown[k][dark ? 'dark' : 'checkout'], cut = !!a.line?.dead, behind = phase === 'off' && shown[k].checkout > 0; return { reach: n, tag: cut && phase === 'off' ? [`${Math.floor(t - a.heard)} s quiet`, 'gold'] : [says(n), behind ? 'gold' : 'plain'], ring: version === 2 ? (cut ? clamp01((t - a.heard) / PATIENCE) : 0) : clamp01(1 - (a.next - t) / live.every), cut, hot: behind }; });
    s.sends = lights.filter((l) => now >= l.born).map((l) => ({ k: `l${l.id}`, from: l.from, to: l.to, t: Math.min(1, (now - l.born) / l.long) * (l.lost ? .56 : 1), tone: l.lost ? 'fail' : l.tone }));
    if (dark) { s.light = 'dark'; s.have1 = shown.map((x) => x.checkout); s.second = shown.map((x) => x.dark); } else if (two) { s.second = shown.map((x) => x.dark); s.both = true; }
    s.have = two ? sum(both) : crowd.reduce((n, users, k) => n + (version ? users.filter((u) => seat(u, s.flag, named) < s.apps[k].reach).length : s.apps[k].reach ? users.length : 0), 0); if (two) s.what = 'have both';
    if (wrong && failed && act !== 'two') { s.failed = failed; s.after = off !== null; } if (phase === 'off') s.note = `${Math.floor(t - off)} seconds later`; else if (phase === 'ask') s.note = 'slow motion';
    return scene(s)(room);
  };
  const clamp01 = (x) => Math.max(0, Math.min(1, x));

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    asking = guessing && phase === 'ask'; const is = (text, ...acts) => ({ text, acts }), some = version ? `the ${wasOn} people in the light` : 'all 500 people';
    if (phase === 'look') return is({ broken: 'The new checkout breaks. Everybody in the light who pays gets an error.', dead: 'The checkout breaks. And a router on the way has forgotten the line of the phone app. Nobody says so.', two: `Next comes a dark mode, ${version ? `also for ${live.percent} percent` : 'for everybody'}. Whoever has both new things gets an error.`, server: 'The server with all the flags goes down.' }[act]);
    if (phase === 'ask') {
      if (act === 'broken' || act === 'dead') {
        if (!guessing) return is('Every order in the light fails, and time runs slowly for you. **Switch it off.**', ['Switch it off', pull]);
        const few = Math.round(sum(has) * live.every / 2 / ORDER), lots = few > 80 ? few : 125, less = few > 80 ? 16 : Math.max(few, 2), near = (n) => [0, less, lots].reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a)), pick = (n) => () => { guess = (r) => near(r.n) === n; pull(); };
        return { text: 'Your hand is on the lever. **How many orders will still fail after you have switched it off?**', ask: true, acts: [['None', pick(0)], [`About ${less}`, pick(less)], [`About ${lots}`, pick(lots)]] };
      }
      if (act === 'two') { if (!guessing) return is('The dark mode is ready. **Switch it on.**', ['Switch it on', second]); const pick = (n) => () => { guess = (r) => [0, .15, .5, 1].reduce((a, b) => (Math.abs(b - r.n / (r.have || 1)) < Math.abs(a - r.n / (r.have || 1)) ? b : a)) === n; second(); }; return { text: `The new checkout is on for ${some}. **How many of them get the dark mode too?**`, ask: true, acts: [['Nobody', pick(0)], ['A few', pick(.15)], ['About half', pick(.5)], ['All of them', pick(1)]] }; }
      const wait = () => { events.push(['step', .3]); go('down'); }; if (!guessing) return is('No app can ask for the flags now. **Wait half a minute.**', ['Wait', wait]); const pick = (n) => () => { guess = () => n; wait(); };
      return { text: 'No app can ask for the flags now. **What do the 500 people see?**', ask: true, acts: [['An error', pick(false)], ['The old checkout', pick(false)], ['No difference', pick(true)]] };
    }
    if (phase === 'off') return is(version === 2 ? (act === 'dead' ? 'Two lights are out. **The phone app has not heard of it,** and it does not know that.' : 'The news runs down all three lines.') : 'The server knows it. **Each app finds out with its next question.** Watch the rings.');
    if (phase === 'both') return is(version === 2 ? 'The dark mode comes down all three lines. The violet heads have it.' : 'Each app gets the dark mode with its next question. The violet heads have it.');
    if (phase === 'down') return is(version === 2 ? 'All lines are broken. The apps call again and again, and nobody picks up.' : 'The apps ask, and nobody answers.'); if (phase === 'up') return is('The server is back.');
    if (live.result) { const r = verdict(live.result, version); return { text: (guess ? `**${guess(live.result) ? 'Right.' : 'Not this time.'}** ` : '') + r.text, bad: r.bad, acts: r.go && !task ? [[`Try v${r.go}`, () => to(r.go)]] : [] }; }
    if (!version) return is(reach(store.flags.get(CHECKOUT)) ? 'The new checkout is on for all 500. **Press the lever,** and watch how the lights go out.' : 'The lever is off. The apps find out one after the other.');
    if (dark) return is('Another flag, and everybody has another seat. White people still have the new checkout.', ['Back to the checkout', flip]);
    return is(version === 1 ? 'Everybody has a seat, and each app asks every so often. **Move the slider,** and watch the three lights.' : 'Three open lines. **Move the slider,** and all three lights move with it.', ['Seats for a dark mode', flip]);
  };
  begin(); return live;
}

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => (r.never ? ['forever', true, 'The phone app never finds out'] : [many(r.n), r.n > 0, r.words]);

/* what came out, in words: { text, bad, go } */
export function verdict(r, version) {
  const n = many(r.n);
  if (r.never) return { text: `**${n} orders so far, and it goes on.** The line of the phone app is dead, and it waits for news that cannot come. Nobody sees that anything is wrong.`, bad: true };
  if (r.all) return { text: `**All ${r.have} have both.** The same people sit in front for every new feature. They get every mistake, and nobody else gets any.`, bad: true };
  if (r.harm === 'broken') return version === 2 ? { text: '**None.** All three lights went out with your hand.' } : { text: `**${n} more orders failed.** ${version ? `Only ${r.have} people sat in the light. But the last app` : 'Everybody sat in the light, and the last app'} found out ${r.seconds} seconds late.`, bad: true, go: version + 1 };
  if (r.harm === 'dead') return version === 2 ? { text: `**${n} more orders failed.** The phone app needs 45 quiet seconds until it does not trust its line any more. Here an open line is no better than asking.`, bad: r.n > 0 } : { text: `**${n}, and the dead line did no harm.** v${version} makes a new call for each question, so there is no line that could die.`, bad: true, go: version ? 2 : 1 };
  if (r.harm === 'two') return version ? { text: `**${n} of ${r.have}.** Everybody has another seat for each flag, so few people meet both mistakes.` } : { text: '**All 500.** With one switch for everybody, two mistakes always meet.', bad: true, go: 1 };
  return { text: '**Nobody noticed.** Every app answers from its own copy. But while the server is away, the lever moves nothing.' };
}
