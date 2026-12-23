/* The cluster and its four robots in small, with the same rules as labs/container-orchestrator/pkg/orchestrator:
   cluster.go (nodes, pods, ticks, the line), v0.go to v3.go and queue.go. No pictures. check.mjs writes down what
   happens here, and the lab's Go test plays the same moves with the real code.
   Only for the picture: a pod remembers its slot on the shelf, and a message can be read when it is taken out. */

/* split says which pods may stay: alive, with the right image, not too many (v1.go) */
export function split(have, want) {
  const stay = [], leave = [];
  for (const p of have) (p.image === want.image && p.status !== 'Failed' && stay.length < want.replicas ? stay : leave).push(p);
  return [stay, leave];
}
export const countReady = (pods) => pods.filter((p) => p.status === 'Ready').length;
/* a pod needs two ticks to start. An image that ends in "broken" starts too, but never answers */
export const answers = (p) => p.age >= 2 && !p.image.endsWith('broken');

export function createCluster({ nodes = 3, room = 2 } = {}) {
  const c = {
    nodes: Array.from({ length: nodes }, (_, i) => ({ name: `n${i + 1}`, room, down: false })),
    wanted: new Map(), pods: [], number: 0, cut: false, watching: false, inbox: [], looks: 0,

    /* what people do: it only writes the wish down */
    apply(d) {
      if (!d.name || !d.image || d.replicas < 0 || d.surge < 0 || d.unavailable < 0 || (!d.surge && !d.unavailable)) return false;
      c.wanted.set(d.name, { ...d }); c.tell({ deployment: d.name, pod: '' }); return true;
    },
    /* a robot that asks what is wanted: that is one look */
    wantedOf(name) { c.looks++; return c.want(name); },
    want: (name) => c.wanted.get(name) ?? { name, image: '', replicas: 0, surge: 0, unavailable: 0 },
    podsOf: (name) => c.pods.filter((p) => p.deployment === name),
    names: () => [...new Set([...c.wanted.keys(), ...c.pods.map((p) => p.deployment)])].sort(),
    start(d) {
      const pod = { name: `${d.name}-${++c.number}`, deployment: d.name, image: d.image, node: '', slot: -1, status: '', age: 0, misses: 0 };
      c.pods.push(pod); c.set(pod, 'Pending'); return pod.name;
    },
    stop(name) {
      const i = c.pods.findIndex((p) => p.name === name); if (i < 0) return false;
      const [pod] = c.pods.splice(i, 1); c.set(pod, 'Gone'); return true;
    },
    /* one second on the nodes: a pod finds a place, starts, answers or not */
    tick() {
      for (const p of c.pods) {
        if (p.status === 'Pending') c.place(p);
        else if (p.status === 'Starting' || p.status === 'Ready') { p.age++; c.check(p); }
      }
    },
    place(pod) {
      for (const n of c.nodes) {
        const taken = c.pods.filter((p) => p.node === n.name);
        if (n.down || taken.length >= n.room) continue;
        pod.node = n.name; pod.slot = 0; while (taken.some((p) => p.slot === pod.slot)) pod.slot++;
        c.set(pod, 'Starting'); return;
      }
    },
    check(pod) {
      if (answers(pod)) { pod.misses = 0; c.set(pod, 'Ready'); return; }
      pod.misses++;
      if (pod.status === 'Ready' && pod.misses >= 3) c.set(pod, 'Failed');
    },
    set(pod, status) {
      if (pod.status !== status) { pod.status = status; c.tell({ deployment: pod.deployment, pod: pod.name, status }); }
    },
    tell(change) { if (c.watching) c.inbox.push(change); },

    /* what can go wrong */
    crash(name) { return c.fail((p) => p.name === name); },
    crashNode(name) { const n = c.nodes.find((x) => x.name === name); if (n) n.down = true; c.fail((p) => p.node === name); },
    back(name) { const n = c.nodes.find((x) => x.name === name); if (n) n.down = false; },
    fail(hit) { let found = false; for (const p of c.pods) if (hit(p)) { c.set(p, 'Failed'); found = true; } return found; },
    cutLine() { c.cut = true; c.watching = false; },
    mendLine() { c.cut = false; },
    watch() { if (c.cut) return false; c.watching = true; return true; },

    /* a second cluster with the same state, to see what a look would do before it does it */
    copy() {
      const d = createCluster({ nodes, room });
      d.nodes = c.nodes.map((n) => ({ ...n })); d.wanted = new Map(c.wanted); d.pods = c.pods.map((p) => ({ ...p })); d.number = c.number;
      return d;
    },
  };
  return c;
}

/* The four robots. how: what a mission has changed. noList: v3 does not list every name when it starts to listen.
   countsAll: v2 counts every pod as spare, not only those that answer. */
export function createRobot(version, c, how = {}) {
  const queue = [], add = (name) => { if (!queue.includes(name)) queue.push(name); };
  const robot = {
    version, queue,
    /* v0 and v3 start to listen. False when the line is down or they listen already */
    connect() {
      if ((version !== 0 && version !== 3) || c.watching || !c.watch()) return false;
      if (version === 3 && !how.noList) c.names().forEach(add);
      return true;
    },
    /* v0: one message, one action */
    handle(change) {
      const want = c.wantedOf(change.deployment);
      if (change.pod === '') {
        for (const p of c.podsOf(want.name)) c.stop(p.name);
        for (let i = 0; i < want.replicas; i++) c.start(want);
      } else if (change.status === 'Failed') { if (c.stop(change.pod)) c.start(want); }
    },
    /* v3: a message says where to look, never what to do */
    hear(change) { add(change.deployment); },
    reconcile(name) {
      if (version === 1) {
        const want = c.wantedOf(name), [stay, leave] = split(c.podsOf(name), want);
        for (const p of leave) c.stop(p.name);
        for (let i = 0; i < want.replicas - stay.length; i++) c.start(want);
        return;
      }
      const want = c.wantedOf(name);
      robot.stopOld(want); robot.startNew(want);
    },
    stopOld(want) {
      const have = c.podsOf(want.name), [, leave] = split(have, want), needed = want.replicas - want.unavailable;
      let spare = (how.countsAll ? have.length : countReady(have)) - needed;
      for (const p of leave) {
        if (p.status === 'Ready') { if (spare <= 0) continue; spare--; }
        c.stop(p.name);
      }
    },
    startNew(want) {
      const have = c.podsOf(want.name), [stay] = split(have, want), missing = want.replicas - stay.length, room = want.replicas + want.surge - have.length;
      for (let i = 0; i < Math.min(missing, room); i++) c.start(want);
    },
    lookAtAll() { c.names().forEach((name) => robot.reconcile(name)); },
    /* everything that waits, all at once: for the story and for check.mjs */
    run() {
      if (version === 1 || version === 2) return robot.lookAtAll();
      robot.connect();
      for (;;) {
        while (c.inbox.length) { const m = c.inbox.shift(); if (version === 0) robot.handle(m); else robot.hear(m); }
        if (!queue.length) return;
        robot.reconcile(queue.shift());
      }
    },
  };
  return robot;
}

/* What a look at these names is going to find, before it does anything: where the outlines of the wish come to lie,
   and which pods have no outline ('goes' or, in v2 and v3, 'needed'). */
export function lay(c, version, names, how = {}) {
  const d = c.copy(), robot = createRobot(version, d, how), targets = {}, fate = {};
  for (const name of names) robot.reconcile(name);
  for (const p of d.pods) if (p.status === 'Pending') d.place(p);
  for (const name of names) {
    const want = d.want(name), [stay] = split(d.podsOf(name), want), [, leave] = split(c.podsOf(name), want);
    targets[name] = stay.map((p) => ({ pod: p.name, node: p.node, slot: p.slot }));
    for (const p of leave) fate[p.name] = d.pods.some((q) => q.name === p.name) ? 'needed' : 'goes';
  }
  return { names, targets, fate };
}
