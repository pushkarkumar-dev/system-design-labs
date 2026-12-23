/* The same shop under traffic, and five things that can happen to it. The cluster and the robots are cluster.js, the ones
   of the story. Time runs 2.5 times faster than the settings say: a pod needs 2 ticks of a second to start, v1 and v2
   look every 5 seconds, and a message takes a moment on the wire, so that it can be seen. */
import { countReady, createCluster, createRobot, lay } from './cluster.js';
import { scene } from './picture.js';
import { blog, shop } from './story.js';

export const SPEED = 2.5;
const STEP = .1, MSG = .9, EVERY = 5, SETTLE = 7, LOOK = { 1: 1.8, 2: 1.8, 3: .7 }, HOLD = 1.2;
export const cell = (r) => (r.none ? null : [String(r.broken), r.broken > 0, r.broken ? `${r.broken} too few` : 'none too few']);

/* how: what a mission has changed (cluster.js knows it). same: the machine before the version switch was moved */
export function createLive({ version, wanted = 10, surge = 3, unavail = 2, how = {}, same = null, random = Math.random }) {
  const c = same?.cluster ?? createCluster({ nodes: 3, room: 6 });
  if (!same) {
    c.apply(shop('shop:1', { replicas: wanted, surge, unavailable: unavail })); c.apply(blog);
    const first = createRobot(2, c); first.lookAtAll(); for (let i = 0; i < 3; i++) c.tick();
    c.looks = 0;
  }
  c.watching = false; c.inbox = [];
  const robot = createRobot(version, c, how), ears = version === 0 || version === 3;
  let now = same?.now ?? 0, next = now + 1, nextLook = now + .6, nextConnect = now, look = null, shown = null, flying = [], harm = null, last = null, lastFor = 0, events = [], guessing = false;
  let ids = same?.ids ?? 0, turned = same?.turned ?? 0, changed = now, seen = '', refused = -99, byHand = -99, carry = 0, clock = 0, sample = now;
  const plan = same?.plan ?? [], points = same?.points ?? [], looks = same?.looks ?? [];
  let image = same?.image ?? 1, looked = c.looks;

  const want = () => c.want('shop'), mine = () => c.podsOf('shop'), ready = () => countReady(mine()), need = () => Math.max(0, want().replicas - want().unavailable);
  const at = (when, fn, of = null) => plan.push({ at: now + when, fn, of });
  const lost = (text) => flying.push({ k: ++ids, at: now + MSG, text, lost: true });
  function kill(name) { const pod = c.pods.find((p) => p.name === name); if (!pod || pod.status === 'Failed') return false; if (ears && c.cut) lost(`${name} died`); c.crash(name); events.push(['off']); return true; }
  const pick = () => { const l = mine().filter((p) => p.status === 'Ready'), from = l.length ? l : mine().filter((p) => p.status !== 'Failed'); return from[Math.floor(random() * from.length)]; };

  /* ---------- what can happen ---------- */
  const HARM = {
    kill: () => { const p = pick(); if (p) kill(p.name); },
    node: () => {
      const most = [...c.nodes].filter((n) => !n.down).sort((a, b) => c.pods.filter((p) => p.node === b.name).length - c.pods.filter((p) => p.node === a.name).length)[0];
      if (!most) return; if (ears && c.cut) lost('a node died'); c.crashNode(most.name); events.push(['off']); at(16, () => c.back(most.name));
    },
    cut: () => {
      c.cutLine(); events.push(['off']);
      at(1.5, () => { for (let i = 0; i < 2; i++) { const p = pick(); if (p) kill(p.name); } }, 'harm');
      at(5, () => { c.mendLine(); nextConnect = now + .4; events.push(['step', .5]); }, 'harm');
    },
    image: () => c.apply({ ...want(), image: `shop:${++image}` }),
    bad: () => c.apply({ ...want(), image: `shop:${image + 1}-broken` }),
  };
  function blow(id) { if (harm) return; last = null; harm = { id, phase: 'wait', since: now, guess: null }; events.push(['step', .5]); }
  /* it waits for a quiet moment: everything that is wanted runs and answers */
  const calm = () => !look && !flying.length && !plan.some((p) => p.of === 'harm') && c.names().every((n) => { const w = c.want(n), l = c.podsOf(n); return l.length === w.replicas && l.every((p) => p.status === 'Ready' && p.image === w.image); });
  function act() {
    const h = harm; h.phase = 'run'; h.from = now; h.fewest = ready(); h.old = want().image; changed = now; HARM[h.id]();
  }
  function judge() {
    const h = harm, w = want().replicas, r = ready(), n = need(), roll = h.id === 'image' || h.id === 'bad';
    const broken = roll ? Math.max(0, n - h.fewest) : Math.max(0, w - r), noRoom = c.pods.filter((p) => p.status === 'Pending').length;
    const truth = h.id === 'image' ? (h.fewest === 0 ? 0 : h.fewest < n ? 1 : 2) : r === 0 ? 0 : r < w ? 1 : 2;
    harm = null; lastFor = 0;
    if (h.spoiled) { last = { harm: h.id, none: true, broken: 0, lead: '' }; events.push(['result', { harm: h.id, broken: 0, none: true }]); }
    else { last = { harm: h.id, broken, ready: r, wanted: w, fewest: h.fewest, need: n, noRoom, lead: h.guess === null ? '' : h.guess === truth ? '**Right.** ' : '**Not this time.** ' }; events.push(['result', { harm: h.id, broken }]); }
    /* afterwards somebody tidies up, so that the next thing can happen */
    if (h.id === 'bad' && want().image.endsWith('broken')) at(3, () => c.apply({ ...want(), image: h.old }));
    /* v0 would stay like this for ever: after a while a person helps */
    if (version === 0) at(20, () => { const d = want(); if (ready() >= d.replicas || harm) return; for (const p of mine()) if (p.status === 'Failed') c.stop(p.name); for (let i = mine().length; i < d.replicas; i++) c.start(d); byHand = now; last = null; });
  }

  /* ---------- guess first ---------- */
  function question() {
    const h = harm, w = want().replicas, n = need(), answer = (options) => options.map(([t, v]) => [t, () => { if (harm?.phase === 'ask') { harm.guess = v; harm.phase = 'go'; } }]);
    const after = [['All of them', 2], ['Fewer than that', 1], ['Nothing', 0]];
    if (h.id === 'kill') return { text: `One shop pod is going to die. **What runs when things are calm again, of the ${w}?**`, acts: answer(after) };
    if (h.id === 'node') return { text: `A whole node is going to die, with its pods. **What runs when things are calm again, of the ${w}?**`, acts: answer(after) };
    if (h.id === 'cut') return { text: `The wire is cut, two pods die, the wire comes back. **What runs when things are calm again, of the ${w}?**`, acts: answer(after) };
    if (h.id === 'image') return { text: 'A new image is coming. **How many shop pods answer in the worst moment?**', acts: answer(n > 1 ? [['None', 0], [`Fewer than ${n}`, 1], [`${n} or more`, 2]] : [['None', 0], ['At least one', 2]]) };
    return { text: 'The new image is broken. **How many shop pods answer in the end?**', acts: answer([['None', 0], ['Some old ones', 1], [`All ${w}`, 2]]) };
  }

  /* ---------- the clock ---------- */
  function start(names) {
    look = { id: ++ids, names, act: now + LOOK[version] };
    shown = { id: look.id, names, until: look.act + HOLD, laid: lay(c, version, names, how) };
  }
  function step() {
    now += STEP;
    for (let i = 0; i < plan.length; i++) if (plan[i].at <= now) { const [p] = plan.splice(i--, 1); p.fn(); }
    if (now >= next) { next += 1; const before = ready(); c.tick(); if (ready() > before) events.push(['soft', .3]); }
    if (ears) {
      if (!c.watching && !c.cut && now >= nextConnect) { nextConnect = now + 1; robot.connect(); }
      while (c.inbox.length) { const m = c.inbox.shift(), big = m.pod === '' || m.status === 'Failed', said = version === 3 ? m.deployment : m.pod === '' ? 'new wish' : `${m.pod} died`; flying.push({ k: ++ids, at: now + MSG, m, text: big && !flying.some((f) => f.text === said) ? said : '', quiet: !big }); }
      for (let i = 0; i < flying.length; i++) if (flying[i].at <= now) { const [f] = flying.splice(i--, 1); if (f.m) { if (version === 0) robot.handle(f.m); else robot.hear(f.m); } }
      if (version === 3 && !look && robot.queue.length) start([robot.queue.shift()]);
    } else {
      for (let i = 0; i < flying.length; i++) if (flying[i].at <= now) flying.splice(i--, 1);
      if (!look && now >= nextLook) { nextLook = now + EVERY; start(c.names()); }
    }
    if (look && now >= look.act) { for (const n of look.names) robot.reconcile(n); if (shown?.id === look.id) shown.laid = lay(c, version, look.names, how); look = null; }
    if (shown && now > shown.until && !look) shown = null;
    while (looked < c.looks) { looks.push(now); looked++; }
    while (looks.length && looks[0] < now - 60) looks.shift();
    const state = c.pods.map((p) => p.name + p.status).join(); if (state !== seen) { seen = state; changed = now; }
    if (now >= sample) { sample = now + .5; points.push([now, ready()]); if (points.length > 130) points.shift(); }
    /* visitors: two a second, and one that finds nobody is turned away */
    if ((carry += STEP * 2) >= 1) { carry -= 1; if (!ready() && want().replicas) turned++; }
    const h = harm;
    if (!h) return;
    if (h.phase === 'wait' && (calm() || now - h.since > 14)) { if (guessing) h.phase = 'ask'; else act(); return; }
    if (h.phase !== 'run') return;
    h.fewest = Math.min(h.fewest, ready());
    if (!plan.some((p) => p.of === 'harm') && !flying.some((f) => !f.quiet) && !look && ((now - changed >= SETTLE && now - h.from >= 8) || now - h.from > 45)) judge();
  }
  function advance(dt) {
    clock += dt; if (last && (lastFor += dt) > 12) last = null;
    if (harm?.phase === 'ask') { if (guessing) return; harm.phase = 'go'; }
    if (harm?.phase === 'go') act();
    for (let left = dt * SPEED; left > 1e-9; left -= STEP) { step(); if (harm?.phase === 'ask') break; }
  }

  /* ---------- in words ---------- */
  const IDLE = ['The robot only hears the wire. **A pod that dies becomes a message,** and a message becomes a new pod.', 'Every five seconds the eye looks. **It lays the wish over what runs,** and repairs the difference.', 'The same comparing, now between two lines. **Old and new change one by one.**', 'Nothing happens, so nothing is looked at. **A message says where to look.**'];
  const SHOW = {
    kill: () => '**A pod dies.** Its visitors have to go to the others.',
    node: () => '**A whole node dies,** with every pod on it.',
    cut: () => (c.cut ? '**The wire is cut,** and two pods die behind it.' : version === 3 && !how.noList ? '**The wire is back.** v3 lists every name once, and looks.' : '**The wire is back.** What has been missed is not sent again.'),
    image: () => `**A new image: shop:${image}.** Every pod has to be changed.`,
    bad: () => '**A broken image.** Its pods start, but they never answer.',
  };
  function result(l) {
    if (l.none) return 'You changed something in the middle, so **this one is not counted.** Try it once more.';
    const roll = l.harm === 'image' || l.harm === 'bad';
    if (l.broken && l.noRoom) return `**${l.ready} of ${l.wanted} answer.** The other nodes are full, so ${l.noRoom} ${l.noRoom === 1 ? 'pod waits' : 'pods wait'} for room.`;
    if (roll) return l.broken ? `**At the worst moment ${l.fewest} answered,** and ${l.need} were promised.` : l.harm === 'bad' ? `**${l.ready} old pods still answer.** The update has stopped by itself.` : `**Never fewer than ${l.fewest} answered.** All pods have the new image.`;
    return l.broken ? `**${l.ready} of ${l.wanted} answer, and that stays.** The messages are lost, and nothing else makes the robot look.` : `**${l.ready} of ${l.wanted} answer again.** ${version === 0 ? 'Every message arrived.' : version === 3 && l.harm === 'cut' ? 'It listed every name once.' : version === 3 ? 'A message said where to look.' : 'The next look found the gap.'}`;
  }
  function tell({ guessing: g, to, task }) {
    guessing = g && !task;
    if (now - refused < 8) return { text: 'Both at 0 is refused: **an update could never take a step.** Nothing has changed.', bad: true, acts: [] };
    if (harm) {
      if (harm.phase === 'ask' && guessing) return { ...question(), bad: true, ask: true };
      if (harm.phase === 'wait') return { text: 'One moment. **It waits until every pod answers,** and then it happens.', bad: false, acts: [] };
      return { text: SHOW[harm.id](), bad: true, acts: [] };
    }
    if (last) return { text: last.lead + result(last), bad: last.broken > 0, acts: task || version > 2 || !last.broken ? [] : [[`The same in v${version + 1}`, () => { me.again = last?.harm; to(version + 1); }]] };
    if (now - byHand < 12) return { text: 'Somebody had to start the missing pods **by hand.** The robot would have waited for ever.', bad: true, acts: [] };
    return { text: IDLE[version], bad: false, acts: [] };
  }

  /* ---------- the picture ---------- */
  function picture(room) {
    const msgs = flying.filter((f) => !f.quiet).slice(-2).map((f) => ({ k: f.k, text: f.text, lost: f.lost, p: 1 - Math.max(0, f.at - now) / MSG }));
    const small = flying.filter((f) => f.quiet).slice(-3).map((f) => ({ k: f.k, text: '', p: 1 - Math.max(0, f.at - now) / MSG }));
    const sub = version === 0 ? (c.cut ? 'hears nothing' : 'waits for news') : version === 3 ? (look ? `looks at ${look.names[0]}` : c.cut ? 'hears nothing' : 'looks when told') : 'looks every 5 s';
    return scene(c, {
      robot: version, live: true, press: true, wire: c.cut ? 'cut' : ears ? 'on' : null, limits: version > 1, say: sub,
      laid: shown?.laid, sweep: shown ? { id: shown.id, ms: LOOK[version] / SPEED * 1000 + 100, places: version === 3 ? shown.names : undefined } : null,
      msgs: ears ? [...small, ...msgs] : [], sad: version === 0 && !flying.length && !harm && ready() < want().replicas && !mine().some((p) => p.status === 'Starting' || p.status === 'Pending'),
      timer: ears ? null : 1 - Math.max(0, nextLook - now) / EVERY, chart: { points: points.slice(), now },
    })(room);
  }

  const me = {
    wanted, surge, unavail, again: null, cluster: c, plan, points, looks,
    get now() { return now; }, get ids() { return ids; }, get turned() { return turned; }, get image() { return image; },
    get busy() { return !!harm; },
    tick(dt) { if (same?.again && clock > .8) { const id = same.again; same.again = null; blow(id); } advance(Math.min(dt, .1)); },
    view: picture, tell, events() { const e = events; events = []; return e; },
    meters: () => [[`${ready()} of ${want().replicas}`, ready() < need() || (!ready() && want().replicas > 0)], [turned > 9999 ? '9999+' : String(turned), turned > 0], [String(looks.length), false]],
    changed() {
      const d = want();
      if (!me.surge && !me.unavail) { refused = now; return; }
      refused = -99; if (d.replicas === me.wanted && d.surge === me.surge && d.unavailable === me.unavail) return;
      c.apply({ ...d, replicas: me.wanted, surge: me.surge, unavailable: me.unavail }); if (harm && harm.phase === 'run') harm.spoiled = true;
    },
    can: (what) => String(what).startsWith('pod:') && c.pods.some((p) => `pod:${p.name}` === what && p.status !== 'Failed'),
    press(what) { if (kill(String(what).slice(4)) && harm && harm.phase === 'run') harm.spoiled = true; },
    ...Object.fromEntries(Object.keys(HARM).map((id) => [id, () => blow(id)])),
  };
  return me;
}
