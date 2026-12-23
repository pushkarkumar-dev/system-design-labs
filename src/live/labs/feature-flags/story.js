/* The three episodes of the page, one for each version. Ana has the lever, and 500 people use three apps. The flags are
   real (flags.js): who gets a feature, and when an app hears of a change, is worked out and not written down. */
import { APPS, CHECKOUT, DARK, PATIENCE, PING, count, createApp, createStore, crowd, reach, seat } from './flags.js';
import { many, says, scene } from './picture.js';

const TENTHS = [5, 15, 25];                                 // how long after Ana's hand each app asks, in seconds. It is the same in the demo
const to = (k, more = {}) => ({ k: `ask-${k}`, from: k, to: 'lever', ms: 380, tone: 'ask', ...more }), back = (k, more = {}) => ({ k: `all-${k}`, from: 'lever', to: k, ms: 380, tone: 'back', ...more });

/* one episode: `now` is what stays on the picture, step() writes down a sentence, a line of code and the picture */
function episode(version) {
  const store = createStore(), apps = APPS.map(() => createApp({ version, store })), steps = [], now = { order: 'crowd', flag: CHECKOUT, apps: [{}, {}, {}] };
  const at = (name) => apps.map((a, k) => ({ reach: reach(a.flag(name)), tag: [says(reach(a.flag(name))), 'plain'], ...now.apps[k] })), have = (name = CHECKOUT) => apps.reduce((n, a, k) => n + count(a, k, name), 0);
  const look = (name = CHECKOUT) => ({ lever: reach(store.flags.get(name)), apps: at(name), have: have(name) });
  const step = (say, code, extra = {}) => { const { ask, sound = 'step', key = false, name, ...once } = extra; steps.push({ say, at: code, view: scene({ ...now, ...look(name), ...once }), ask, sound, key }); };
  /* the apps ask one after the other, and every light changes when its answer is there */
  const round = (gap = 760, first = 80, clock = false) => { const before = [[0, look()]], sends = [], note = (k) => (clock ? { note: `${TENTHS[k]} seconds later` } : {}); apps.forEach((a, k) => { const wait = first + k * gap; sends.push(to(APPS[k].k, { wait }), back(APPS[k].k, { wait: wait + 380 })); a.refresh(); before.push([wait + 760, { ...look(), ...note(k) }]); }); const [end] = before.splice(-1); return { before, at: end[0], sends, ...note(2) }; };
  return { store, apps, steps, now, step, look, at, have, round, edit: (change, name = CHECKOUT) => store.edit(name, 'ana', change) };
}
const seconds = (had) => had.reduce((n, people, k) => n + people * TENTHS[k], 0);

function v0() {
  const { apps, steps, now, step, at, have, round, edit } = episode(0); edit({ on: false }); apps.forEach((a) => a.refresh());
  step('The new checkout is in all three apps already. But its flag is off, so nobody sees it.', ['on', 'return known', 'c.decide(flag, user)'], {});
  edit({ on: true });
  step('Ana switches it on. The server knows it now. The apps do not.', ['do', 'apply(s.flags', 'apply(s.flags, change)'], { hand: true, sound: 'hit' });
  step('Each app asks for the flags every 30 seconds. One after the other, they find out.', ['poll', 'c.Refresh(ctx)', 'c.Refresh(ctx)'], { ...round(), key: true, sound: 'ride' });
  now.broken = 'lit'; const hit = have(), had = apps.map((a, k) => count(a, k));
  step(`And it is broken. Everybody who pays gets an error, and that is all ${hit}.`, ['everybody', 'return flag.On', 'flag.On'], { sound: 'no', jolt: 1, key: true });
  edit({ on: false }); const late = TENTHS.at(-1);
  step(`${late} seconds later. Each app shows the broken checkout until it asks again.`, ['poll', 'time.After(every)', 'time.After(every)'], { hand: true, ...round(1150, 500, true), key: true, sound: 'off', ask: { text: 'Ana switches it off at once. **When is it off for all 500?**', options: [['At the same moment', 0], ['5 seconds later', 5], ['25 seconds later', 25]], truth: late } }); now.broken = null;
  step(`Added up over all people, that was ${many(seconds(had))} seconds of a checkout that nobody can use.`, ['poll', 'time.After(every)', 'every'], { sound: 'soft', apps: at(CHECKOUT).map((a, k) => ({ ...a, sum: [`${had[k]} people for ${TENTHS[k]} seconds`, `${had[k]} for ${TENTHS[k]} s`] })) });
  return { steps, end: { bad: true, say: '<b>All 500 were the first test.</b> And the way out took 25 seconds.', go: 'Next: v1, a seat for each' } };
}

function v1() {
  const { apps, steps, now, step, have, round, edit } = episode(1); edit({ on: false }); apps.forEach((a) => a.refresh());
  step('The same 500 people. This time, not everybody has to be the first.', ['for', 'for _, rule', 'flag.Rules'], {});
  now.order = 'checkout';
  step('Everybody gets a seat, from 0 to 99. It is made of the name of the person and the name of the flag.', ['seat', 'sum := sha256', 'user + ":" + flag'], { key: true, sound: 'ride' });
  now.guest = 'alice';
  step(`Alice always gets seat ${seat('alice', CHECKOUT)}. Nobody stores it. Every app works it out again.`, ['seat', 'return int(', 'number % 100'], { sound: 'soft' });
  now.guest = null; edit({ rules: [{ percent: 10, on: true }] }); const first = round();
  step(`Ana lets 10 percent in. The light ends at seat 10, and ${have()} people sit in it.`, ['fits', 'return Seat(', '< r.Percent'], { hand: true, ...first, key: true });
  const few = have(), had = apps.map((a, k) => count(a, k));
  step(`It is broken again. But this time it hits ${few} people, and not 500.`, ['fits', 'return Seat(', 'Seat(user.ID, flag)'], { broken: 'lit', sound: 'no', jolt: .6, key: true });
  edit({ rules: [{ percent: 20, on: true }] }); const kept = crowd.flat().filter((u) => seat(u, CHECKOUT) < 10 && seat(u, CHECKOUT) >= 20).length, more = round();
  step(`Nobody. The light gets longer, and the first ${few} still sit in it. Now ${have()} have it.`, ['fits', 'return Seat(', '< r.Percent'], { hand: true, ...more, key: true, sound: 'yes', ask: { text: `The mistake is fixed, and Ana goes up to 20 percent. **How many of the ${few} lose the new checkout?**`, options: [['Nobody', 0], ['About half', 31], [`All ${few}`, 63]], truth: kept } });
  edit({ rules: [{ percent: 10, on: true }] }); edit({ rules: [{ percent: 10, on: true }] }, DARK); apps.forEach((a) => a.refresh());
  const both = apps.reduce((n, a, k) => n + crowd[k].filter((u) => a.on(CHECKOUT, u) && a.on(DARK, u)).length, 0), ten = [10, 10, 10];
  now.flag = DARK; now.order = 'dark'; now.light = 'dark'; now.have1 = ten; now.second = ten;
  const before = [[0, { apps: APPS.map(() => ({ reach: 0, tag: ['off', 'plain'] })), lever: 0, second: [0, 0, 0], have: 0 }]];
  step(`${both} of them. Another flag gives another hash, so everybody flies to another seat.`, ['seat', 'sum := sha256', '":" + flag'], { name: DARK, before, at: 1300, both: true, have: both, of: few, what: 'have both', key: true, sound: 'ride', ask: { text: `Now a dark mode, also for 10 percent. **How many of the ${few} people get this one too?**`, options: [[`All ${few}`, few], ['About half', 31], [`Only ${both}`, both]], truth: both } });
  Object.assign(now, { flag: CHECKOUT, order: 'checkout', light: null, second: null, have1: null }); edit({ on: false, rules: [] });
  step(`But off is as slow as before. The last app takes ${TENTHS.at(-1)} seconds to find out.`, ['poll', 'time.After(every)', 'time.After(every)'], { hand: true, ...round(1000, 700, true), sound: 'off' });
  return { steps, end: { say: `<b>${many(seconds(had))} seconds of trouble, and not 7,500.</b> But the way out is still slow.`, go: 'Next: v2, an open line' } };
}

function v2() {
  const { store, apps, steps, now, step, have, edit, look } = episode(2), ALL = ['web', 'phone', 'tablet'], out = (list = ALL, wait = 260) => list.map((k) => back(k, { k: `news-${k}`, wait, ms: 420, tone: 'gold' })); let time = 0; now.order = 'checkout';
  /* a change goes down the open lines. The lights change when it is there */
  const change = (what, list) => { const old = look(); edit(what); const lever = look().lever; apps.forEach((a) => a.hear(time)); return { before: [[0, { ...old, lever }]], at: 700, sends: out(list) }; };
  edit({ on: false }); step('This time, no app asks again and again. Each of them calls the server once.', ['hear', 'res, err := c.get', '"/flags/stream"'], { sends: ALL.map((k) => to(k, { wait: 200, ms: 600 })) });
  apps.forEach((a) => a.call(time)); now.open = true;
  step('The first answer has all flags. And then nobody hangs up: the three lines stay open.', ['watch', 's.lines[line] = true', 's.lines[line] = true'], { sends: ALL.map((k) => back(k)), key: true });
  step(`Ana lets 10 percent in. The news runs down all three lines at the same time.`, ['tell', 'case line <- change:', 'line <- change'], { hand: true, ...change({ rules: [{ percent: 10, on: true }] }), key: true, sound: 'ride' });
  step(`It breaks, for ${have()} people.`, ['fits', 'return Seat(', '< r.Percent'], { broken: 'lit', sound: 'no', jolt: .6 });
  step('Ana switches it off, and all lights go out together.', ['tell', 'case line <- change:', 'line <- change'], { hand: true, broken: 'lit', ...change({ rules: [] }), key: true, sound: 'yes' });
  time = 60; apps.forEach((a) => a.hear(time)); apps[1].lose(); now.apps = [{}, { cut: true, tag: ['no line', 'bad'] }, {}];
  step('A router on the way forgets the line of the phone app. It is dead now, and nobody says so.', ['hear', 'for lines.Scan()', 'lines.Scan()'], { sound: 'off', key: true });
  step('The mistake is fixed, and Ana lets 20 percent in. The phone app hears nothing.', ['tell', 'case line <- change:', 'line <- change'], { hand: true, ...change({ rules: [{ percent: 20, on: true }] }, ['web', 'tablet']) });
  time += PATIENCE; const quiet = apps[1].hear(time).includes('quiet'); now.apps = [{}, { cut: true, ring: 1, tag: [`${PATIENCE} s quiet`, 'gold'], focus: true }, {}];
  step(`The server says something every ${PING} seconds. After ${PATIENCE} quiet seconds, the phone app hangs up.`, ['hear', 'quiet := time.AfterFunc', 'time.AfterFunc(c.patience, cancel)'], { key: true, sound: 'ride', ask: { text: 'A dead line and a line without news look the same. **How does the phone app find out?**', options: [['The server tells it', 'told'], ['It was quiet for too long', 'quiet'], ['It never does', 'never']], truth: quiet ? 'quiet' : 'never' } });
  const old = look(); apps[1].call(time); now.apps = [{}, {}, {}];
  step('It calls again. The first message has all flags, so it has not missed anything.', ['watch', 'return sorted(s.flags), line', 'sorted(s.flags)'], { before: [[0, old]], at: 800, sends: [to('phone', { ms: 400 }), back('phone', { wait: 400, ms: 400 })], key: true, sound: 'yes' });
  store.stop(); now.open = false; now.down = true; now.tag = ['down', 'bad'];
  step('The server goes down, and no light changes. Every app answers from its own copy.', ['on', 'flag, known := c.Flag', 'c.Flag(name)'], { sound: 'off' });
  return { steps, end: { say: '<b>One hand on the lever, and it counts at once.</b> Everywhere, and for exactly the people you picked.', go: null } };
}
export const stories = [v0, v1, v2];
