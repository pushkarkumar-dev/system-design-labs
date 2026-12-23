/* One shop, four robots. Mia wants three copies of her shop and one of her blog, on three nodes with room for two pods
   each. Everything that happens comes from cluster.js: which pod dies, where a new one gets its place, how many answer
   in the worst moment, and how often the robot looks. */
import { countReady, createCluster, createRobot, lay } from './cluster.js';
import { scene } from './picture.js';

export const shop = (image, more) => ({ name: 'shop', image, replicas: 3, surge: 1, unavailable: 1, ...more });
export const blog = { name: 'blog', image: 'blog:1', replicas: 1, surge: 1, unavailable: 0 };

function episode(version) {
  const c = createCluster({ nodes: 3, room: 2 }), r = createRobot(version, c), steps = [];
  const ready = () => countReady(c.podsOf('shop'));
  const tick = (n = 1) => { for (let i = 0; i < n; i++) c.tick(); };
  /* the fewest that answered, since the last time somebody asked */
  let fewest = 9;
  const watch = () => { fewest = Math.min(fewest, ready()); };
  const step = (say, at, { sound = 'step', key = false, ask, look, msgs, ...x } = {}) => {
    const laid = look ? lay(c, version, look) : null;
    const s = { say, at, sound, key, ask, view: scene(c, { robot: version, wire: version === 0 || version === 3 ? (c.cut ? 'cut' : 'on') : c.cut ? 'cut' : null, laid, msgs, limits: version > 1, ...x }) };
    steps.push(s); return s;
  };
  /* a shop that runs: the wish is written, the robot has done its work */
  const running = () => { r.connect(); c.apply(shop('shop:1')); r.run(); tick(); c.apply(blog); r.run(); tick(); r.run(); tick(2); r.run(); };
  /* how many comparisons this robot makes in a quiet minute (v1 and v2 look every 5 seconds) */
  const minute = (who = r, v = version) => { const before = c.looks; for (let s = 1; s <= 60; s++) { tick(); if (v === 0 || v === 3 || s % 5 === 0) who.run(); } return c.looks - before; };
  return { c, r, steps, step, tick, ready, running, minute, watch, begin: () => { fewest = ready(); }, fewest: () => fewest, end: (say, go, bad = true) => ({ steps, end: { say, go, bad } }) };
}
const look = (id, ms = 1000) => ({ id, ms });

/* v0: one message, one action */
function v0() {
  const { c, r, step, tick, ready, end } = episode(0), say = 'waits for a message';
  r.connect(); c.apply(shop('shop:1')); c.apply(blog);
  step('Mia wants **three copies of her shop** running. Nobody runs it yet, and visitors are already there.', null, { sound: 'soft', say });
  step('Her wish reaches the robot **as a message**: the shop has changed.', ['v0-new', 'case change.Pod == "":'], { say: 'a message is here', msgs: [{ k: 'w', text: '3 shop, 1 blog' }] });
  r.run(); tick();
  step('One message, one action: it **starts three shop pods.** A new pod does not answer yet.', ['v0-new', 'r.cluster.Start(want)'], { say: 'starts pods' });
  tick(2); r.run();
  step('Two seconds later the pods are ready. **Now visitors get an answer.**', ['v0-new', 'r.cluster.Start(want)'], { say, sound: 'yes', key: true });
  c.crash('shop-1');
  step('**shop-1 dies.** The cluster puts that into a message.', ['v0-die', 'case change.Status == Failed:'], { say: 'a message is here', msgs: [{ k: 'd1', text: 'shop-1 died' }], sound: 'off' });
  r.run(); tick();
  step('The robot stops the dead pod and **starts one new pod.**', ['v0-die', 'r.cluster.Start(want)', 'Start(want)'], { say: 'starts one pod' });
  tick(2); r.run();
  step('Three answer again. **Quick and simple: one message, one action.**', ['v0-die', 'if r.cluster.Stop(change.Pod) {'], { say, sound: 'yes' });
  c.cutLine();
  step('Now **the wire is cut.** For a while no message can get through.', ['v0', 'changes, err := r.cluster.Watch(ctx)'], { say: 'hears nothing', sound: 'off', key: true });
  c.crashNode('n1');
  step('Node 1 dies with two shop pods. **Their messages never arrive.**', ['v0', 'for change := range changes {'], { say: 'hears nothing', sound: 'no', msgs: [{ k: 'x1', text: 'shop-5 died', lost: true }] });
  c.mendLine(); r.connect(); tick();
  step('The wire is whole again. **The robot waits for the next message.**', ['v0', 'for change := range changes {'], { say: 'waits for a message', sad: true, sound: 'soft' });
  for (let s = 0; s < 60; s++) { tick(); r.run(); }
  step('A minute later: **one shop pod.** The robot waits for a message that never comes.', ['v0', 'r.handle(change)'], { say: 'waits, and waits', sad: true, sound: 'no', key: true,
    ask: { text: 'The wire was cut for a moment. **How many shop pods run a minute later?**', options: [['One', 1], ['Two', 2], ['Three', 3]], truth: ready() } });
  return end('<b>One pod, for ever.</b> A message that gets lost is never sent again.', 'Next: v1, open an eye');
}

/* v1: compare what is wanted with what runs */
function v1() {
  const { c, r, step, tick, ready, running, begin, watch, fewest, end } = episode(1), say = 'looks every 5 s';
  running();
  step('The same shop, but the robot has **an eye now.** Every five seconds it looks.', null, { say, sound: 'soft', timer: .3 });
  c.cutLine(); c.crashNode('n1');
  step('The wire is cut, and **node 1 dies with two shop pods.** No message gets through.', null, { say, sound: 'off', timer: .8 });
  step('The eye does not care. It **lays what Mia wants over what runs.**', ['v1', 'stay, leave := split(have, want)', 'split('], { say: 'compares', look: c.names(), sweep: look('v1a'), sound: 'ride', key: true });
  r.run(); tick();
  step('A pod without an outline goes away. **Under every empty outline a pod grows.**', ['v1', 'r.cluster.Start(want)'], { say: 'repairs', look: c.names() });
  tick(2);
  step(`${ready() === 3 ? '**Three answer again.**' : `**${ready()} answer.**`} Nobody had to tell the robot what happened.`, ['v1', 'for range want.Replicas - len(stay) {'], { say, look: c.names(), sound: 'yes', key: true });
  c.mendLine(); c.apply(shop('shop:2')); begin();
  step('Mia has a new version of her shop. **Now she wants shop:2.**', null, { say, timer: .9 });
  step('The eye looks again. **No old pod fits a new outline.**', ['split', 'good := pod.Image == want.Image && pod.Status != Failed', 'pod.Image == want.Image'], { say: 'compares', look: c.names(), sweep: look('v1b'), sound: 'ride' });
  r.run(); watch(); tick();
  step('So **all old pods stop at once,** and the new ones are not ready yet.', ['v1', 'r.cluster.Stop(pod.Name)'], { say: 'repairs', look: c.names(), sound: 'off', key: true,
    ask: { text: 'Mia wants a new image. **How many shop pods answer in the worst moment?**', options: [['None', 0], ['One', 1], ['Two', 2], ['Three', 3]], truth: fewest() } });
  tick(2);
  step('A moment later three answer. **For a while the shop was closed.**', ['v1', 'for range want.Replicas - len(stay) {'], { say, look: c.names(), sound: 'yes' });
  return end('<b>It heals whatever happened,</b> but an update closes the shop. Change them one by one?', 'Next: v2, two limits');
}

/* v2: the same comparing, in steps, between two lines */
function v2() {
  const { c, r, step, tick, ready, running, begin, watch, fewest, minute, end } = episode(2), say = 'looks every 5 s';
  running();
  step('New: two lines the robot never crosses. **At most 4 shop pods, at least 2 that answer.**', ['v2-start', 'allowed := want.Replicas + want.MaxSurge', 'MaxSurge'], { say, sound: 'soft', key: true });
  c.apply(shop('shop:2')); begin();
  step('Mia wants **shop:2** again.', null, { say });
  step('One old pod may go, two new ones may come. **The third outline has to wait.**', ['v2-stop', 'spare := countReady(have) - needed', 'countReady(have)'], { say: 'compares', look: c.names(), sweep: look('v2a'), sound: 'ride' });
  r.run(); watch(); tick();
  step('One old pod goes, two new ones start. **4 exist, and 2 answer.**', ['v2-start', 'for range min(missing, room) {', 'min(missing, room)'], { say: 'takes a step', look: c.names() });
  tick(2); watch();
  step('The two new pods answer. **Now four answer.**', null, { say, sound: 'yes' });
  r.run(); watch(); tick(); watch();
  step('So two old pods may go now, and **the last new one starts.**', ['v2-stop', 'r.cluster.Stop(pod.Name)'], { say: 'takes a step', look: c.names(), sound: 'ride' });
  tick(2); r.run(); watch();
  step(`Three new pods, and **never fewer than ${fewest()} answered.** Old and new changed one by one.`, ['v2-start', 'room := allowed - len(have)', 'len(have)'], { say, look: c.names(), sound: 'hit', key: true });
  c.apply(shop('shop:3-broken'));
  step('shop:3 is broken: **its pods start, but never answer.** Mia does not know.', null, { say });
  r.run(); tick();
  step('One old pod goes, and **two broken ones start.** So far it looks like before.', ['v2-start', 'r.cluster.Start(want)'], { say: 'takes a step', look: c.names() });
  tick(4);
  const later = c.copy(), robot = createRobot(2, later);
  for (let s = 1; s <= 60; s++) { later.tick(); if (s % 5 === 0) robot.run(); }
  const left = later.podsOf('shop'), who = countReady(left) < 2 ? 'mia' : left.some((p) => p.image.endsWith('broken')) ? 'nobody' : 'robot';
  step('**Nobody has to.** Two old pods are still needed, so they stay. The update waits.', ['v2-stop', 'continue'], { say: 'waits', look: c.names(), sound: 'yes', key: true,
    ask: { text: 'The new pods never answer. **Who has to stop the update?**', options: [['Mia, by hand', 'mia'], ['The robot rolls it back', 'robot'], ['Nobody has to', 'nobody']], truth: who } });
  c.apply(shop('shop:2')); r.run(); tick(3); r.run();
  step('Mia asks for shop:2 again. **The broken pods go,** and one more old one starts.', ['v2-stop', 'for _, pod := range leave {'], { say, look: c.names(), sound: 'hit' });
  const looks = minute();
  step(`A quiet minute. Nothing changes, and the eye still **looks ${looks} times.**`, ['v2-start', 'have := r.cluster.Pods(want.Name)'], { say: `${looks} looks a minute`, look: c.names(), sweep: look('v2q'), timer: 1 });
  return end('<b>Two limits, and a bad update stops itself.</b> But the eye looks at all of it, all day.', 'Next: v3, look where told');
}

/* v3: a message says where to look, never what to do */
function v3() {
  const { c, r, step, tick, ready, running, minute, end } = episode(3), say = 'looks when told';
  running();
  step('The wire is back. But a message only says **where to look,** never what to do.', ['v3-listen', 'r.queue.Add(change.Deployment)', 'change.Deployment'], { say, sound: 'soft', key: true });
  c.crash('blog-4');
  step('blog-4 dies. The message that comes says one word: **blog.**', ['v3-listen', 'for change := range changes {'], { say: 'a message is here', sound: 'off', msgs: [{ k: 'b', text: 'blog' }] });
  step('The eye looks **only at the blog.** The shop outlines stay on the card.', ['v3-work', 'r.reconcile(name)'], { say: 'looks at blog', look: ['blog'], sweep: { id: 'v3b', ms: 700, places: ['blog'] }, sound: 'ride', key: true });
  r.run(); tick(3); r.run();
  step('It compares, finds one outline without a pod, and **a new pod grows.**', ['v2-start', 'r.cluster.Start(want)'], { say, look: ['blog'], sound: 'yes' });
  const looks = minute();
  step(`A quiet minute. No message, so **the eye does not move: ${looks} looks.**`, ['v3-work', 'name, ok := r.queue.Take()'], { say: `${looks} looks a minute`, sound: 'soft' });
  c.cutLine(); c.crashNode('n1'); tick(3);
  step('Now the wire is cut, and node 1 dies with two shop pods. **Their messages are lost.**', ['v3-listen', 'time.Sleep(time.Second)'], { say: 'hears nothing', sound: 'off', key: true, msgs: [{ k: 'x', text: 'shop-1 died', lost: true }] });
  c.mendLine(); r.connect();
  const later = c.copy(), robot = createRobot(3, later); later.names().forEach((n) => robot.reconcile(n)); later.tick(); later.tick(); later.tick();
  step('The wire is back, and v3 knows it missed news. **It looks at every name once.**', ['v3-listen', 'r.queue.Add(r.cluster.Names()...)'], { say: 'looks at all, once', look: c.names(), sweep: look('v3a'), sound: 'ride', key: true,
    ask: { text: 'No message tells what was missed. **How many shop pods answer a minute later?**', options: [['One', 1], ['Two', 2], ['Three', 3]], truth: countReady(later.podsOf('shop')) } });
  r.run(); tick();
  step('Two dead pods go, **and two new ones grow** under the empty outlines.', ['v2-stop', 'r.cluster.Stop(pod.Name)'], { say: 'repairs', look: ['shop'] });
  tick(2); r.run();
  step(`${ready() === 3 ? '**Three answer again.**' : `**${ready()} answer.**`} Told as fast as v0, and never wrong for long.`, ['v3-work', 'r.queue.Done(name)'], { say, sound: 'yes', key: true });
  return end('<b>Told where to look, and it compares there.</b> Now try to leave the shop short.', null, false);
}

export const stories = [v0, v1, v2, v3];
