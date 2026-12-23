/* The three episodes of the page, one for each version: one football night. Every step says one sentence, names the line of
   Go it belongs to, and lets the machines of edge.js run for a while. Who gets what, and how often Lisbon is asked, is
   counted there, never typed. */
import { FRESH, createWorld } from './edge.js';
import { scene } from './picture.js';

const TOKYO = 0, LAGOS = 9, ALL = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

function episode(version) {
  const w = createWorld(version, { cities: 10 }), steps = [], seen = { lit: version < 2 ? [TOKYO] : ALL, cam: version < 2 ? 'near' : 'wide', group: null }; let n = 0;
  /* many fans in one city, or the same number in several */
  const fans = (each, cities = [TOKYO]) => cities.flatMap((c) => w.visit(c, each));
  const show = (list, title, short, name) => { seen.group = { list, title, short, name }; return list; };
  /* one step: first `then` happens, then the machines run for `run` milliseconds, and the picture shows that time pass */
  const step = (say, at, { run = 0, then = null, ms, sound = 'step', key = false, focus = null, ask = null, ...more } = {}) => {
    if (then) w.run(1); const t0 = w.now; then?.(); w.run(run); Object.assign(seen, more);
    const view = scene({ version, world: w, t0, t1: w.now, ms: ms ?? Math.min(2400, Math.max(1, run * 1.5)), clock: `c${version}-${n++}`, region: version === 2, focus, ...seen });
    steps.push({ say, at, view, sound, key, ask: ask && { ...ask, truth: ask.truth() } });
  };
  /* the questions that have left for Lisbon since the moment t */
  const sent = (t) => w.trips.filter((x) => x.to === 'server' && x.what === 'ask' && x.at >= t).reduce((a, x) => a + x.n, 0);
  return { w, steps, fans, show, step, seen, sent };
}
const GET = 'v0-get', ONE = 'v1-get', OFF = 'v1-off';

function v0() {
  const { w, steps, fans, show, step, sent } = episode(0);
  step('A football night. **Ren in Tokyo** wants the score, and the server that knows it stands in Lisbon.', [GET, 'page, err := ask(v.origin, r)'], { then: () => show(fans(1), 'One fan in Tokyo', 'Tokyo', 'Ren'), run: 450, sound: 'ride' });
  step('One second there and back. Tokyo keeps **a copy**, and the server allows that for 10 seconds.', [GET, 'v.store(r, page)'], { run: 650, key: true, focus: 'city:0', sound: 'yes' });
  step('Thirty more fans ask. The copy answers them at once, and **Lisbon hears nothing.**', [GET, 'return page, "HIT", nil'], { then: () => show(fans(30), '30 fans in Tokyo', '30 fans'), run: 200, sound: 'soft' });
  step('The bar under the card burns down. When it is empty, the copy is too old.', [GET, 'if ahead(page.Fresh) {'], { run: 9700, ms: 1800, key: true, focus: 'city:0', sound: 'off' });
  let before = 0;
  step('**Every one of them.** Each fan finds the copy too old, and goes to Lisbon for a new one.', [GET, 'page, err := ask(v.origin, r)'], { then: () => { before = w.now; show(fans(100), '100 fans in Tokyo', '100 fans'); }, run: 380, key: true, focus: 'server', sound: 'no',
    ask: { text: 'The bar is empty, and 100 fans reload at the same moment. **How many questions fly to Lisbon?**', options: [['One', 1], ['Ten', 10], ['A hundred', 100]], truth: () => sent(before) } });
  step('They all bring back the same page. People call this a **thundering herd**.', [GET, 'return page, "MISS", nil'], { run: 700, sound: 'soft' });
  step('Then the server in Lisbon goes down, and the copy in Tokyo gets old again.', [GET, 'if ahead(page.Fresh) {'], { then: () => w.setDown(true), run: 11000, ms: 1800, sound: 'off', key: true, focus: 'server' });
  step('100 error pages. **The score from a moment ago lay right there**, and v0 may not use it.', [GET, 'return page, "MISS", nil'], { then: () => show(fans(100), '100 fans in Tokyo', '100 fans'), run: 1100, sound: 'no', key: true, focus: 'fans' });
  return { steps, end: { bad: true, say: '<b>100 questions for one page, and errors while a copy lay there.</b>', go: 'Next: v1, one question for all' } };
}

function v1() {
  const { w, steps, fans, show, step, seen } = episode(1); let before = 0, late = [];
  step('Kick off. **100 fans** in Tokyo open the page in the same moment, and there is no copy yet.', [ONE, 'old := v.copies.find(name)'], { then: () => { before = w.asked; show(fans(100), '100 fans in Tokyo', '100 fans'); }, run: 250, sound: 'soft' });
  step('**One** question leaves. The other 99 see that it is on its way, and wait for its answer.', [ONE, 'first := f == nil'], { run: 300, key: true, focus: 'fans' });
  step('The page lands once, and all 100 have it. This is **request coalescing**.', [OFF, 'v.land(name, f, r)'], { run: 550, key: true, focus: 'city:0', sound: 'yes' });
  step('Ten seconds pass, and the card is too old.', [ONE, 'if ahead(old.Fresh) {'], { run: 9900, ms: 1600, sound: 'off' });
  step('**Goal.** 100 fans reload. v1 hands them the old card **at once**, and one question goes for a new one.', [ONE, 'return old, "STALE", nil'], { then: () => { w.goal(); show(fans(100), '100 fans in Tokyo', '100 fans'); }, run: 350, key: true, focus: 'fans', sound: 'hit' });
  step('The new card lands. Nobody has waited for it.', [OFF, 'f.page, f.err = ask(v.origin, r)'], { run: 800, sound: 'yes' });
  step('Then Lisbon goes down. The copy gets older and older, far past its bar.', [ONE, 'if ahead(old.Fresh) {'], { then: () => w.setDown(true), run: 25000, ms: 2000, sound: 'off', key: true, focus: 'server' });
  step('**The old copy.** The server said before: if I fail, you may go on showing it for a minute.', [ONE, 'return old, "STALE-IF-ERROR", nil'], { then: () => { late = show(fans(100), '100 fans in Tokyo', '100 fans'); }, run: 1100, key: true, focus: 'city:0', sound: 'yes',
    ask: { text: 'Lisbon is down, and the copy is 25 seconds old. 100 fans reload. **What do they get?**', options: [['An error page', 'error'], ['The old copy', 'copy'], ['Nothing at all', 'none']], truth: () => (late.every((v) => v.status === 200) ? 'copy' : late.every((v) => v.status) ? 'error' : 'none') } });
  step('But this is one machine. A network has one in **every city**, and Lisbon is back.', [OFF, 'f := &flight{'], { then: () => { w.setDown(false); }, run: 11000, ms: 1600, lit: ALL, cam: 'wide' });
  step('Fans in ten cities ask at once. **Ten lights**, one for each city.', [OFF, 'v.flights[name] = f'], { then: () => { before = w.asked; show(fans(10, ALL), '100 fans, 10 cities', '10 cities'); }, run: 420, key: true, focus: 'server', sound: 'no' });
  step('Each of them gets the page. Lisbon has written the same one ten times.', [OFF, 'f.page, f.err = ask(v.origin, r)'], { run: 650, sound: 'soft' });
  seen.lit = ALL;
  return { steps, end: { bad: true, say: '<b>Ten cities, ten questions for one page.</b> Each machine asks for itself.', go: 'Next: v2, one shared copy' } };
}

function v2() {
  const { w, steps, fans, show, step, sent } = episode(2), NINE = ALL.slice(0, 9), NEW = 'v2-new', PURGE = 'v2-purge', AGE = 'v2-age'; let before = 0, lagos = null;
  step('New: **one shared copy in Rome**. Fans in nine cities want the score, and nobody has it yet.', [NEW, 'city := NewCoalescing(n.Region, room)'], { then: () => { before = w.asked; show(fans(10, NINE), '90 fans, 9 cities', '9 cities'); }, run: 80, ms: 900, sound: 'ride' });
  step('Nine questions meet in Rome, and **one** goes on to Lisbon.', [NEW, 'n := &Network{Region: NewCoalescing(origin, 100*room)}'], { run: 200, ms: 1100, key: true, focus: 'region', sound: 'hit' });
  step('The page comes back to Rome. Rome keeps it, and hands it to all nine.', [ONE, '<-f.landed'], { run: 820, key: true, focus: 'region', sound: 'yes' });
  step('Eight seconds after the kick off, the bar in Rome is nearly empty.', [AGE, 'fresh := born.Add(life)'], { run: 8000 - w.now, ms: 1600, focus: 'region', sound: 'off' });
  step('**Two seconds.** Rome says how old its page is, and Lagos counts from there.', [AGE, 'born := asked.Add(-age)'], { then: () => { lagos = show(fans(1, [LAGOS]), 'The first fan in Lagos', 'Lagos', 'Ada')[0]; }, run: 260, ms: 1100, key: true, focus: 'city:9',
    ask: { text: 'Ada in Lagos wakes up. Rome has had the page for 8 seconds. **How long may Lagos keep it?**', options: [['10 seconds', 10], ['2 seconds', 2], ['Not at all', 0]], truth: () => Math.round((w.cities[LAGOS].copy.born + FRESH - lagos.done) / 1000) } });
  step('Goal. Lisbon tells everybody to forget the page. **Rome first**, then the cities.', [PURGE, 'n.Region.Purge(url)'], { then: () => { w.goal(); w.purge(); }, run: 170, ms: 800, focus: 'region', sound: 'hit' });
  step('Then every city throws its card away.', [PURGE, 'city.Purge(url)'], { run: 620, ms: 1100, key: true, sound: 'off' });
  step('**1,000 fans** reload in ten cities. They ask their city, the cities ask Rome.', [ONE, 'f = v.takeOff(name, r)'], { then: () => { before = w.now; show(fans(100, ALL), '1,000 fans, 10 cities', '1,000 fans'); }, run: 250, ms: 1100, sound: 'soft' });
  step(`All 1,000 get the new score, and Lisbon was asked ${sent(before) === 1 ? '**once**' : sent(before)}.`, [ONE, 'v.flights[name]'], { run: 900, key: true, focus: 'server', sound: 'yes' });
  step('Then Lisbon goes down. The cities go on with what they have, and no fan sees an error.', [ONE, 'return old, "STALE-IF-ERROR", nil'], { then: () => w.setDown(true), run: 30000, ms: 1600, sound: 'off', focus: 'server' });
  step('100 fans in Tokyo ask while the server is dead. **They all see the score.**', [ONE, 'if f.err != nil && ahead(old.IfError) {'], { then: () => show(fans(100), '100 fans in Tokyo', '100 fans'), run: 1300, sound: 'yes', focus: 'fans' });
  return { steps, end: { say: '<b>A whole CDN.</b> A copy close by, one question for all, and one shared copy. Now try to break it.', go: null } };
}

export const stories = [v0, v1, v2];
