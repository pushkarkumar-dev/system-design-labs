/* The four versions of the graph database in small, with the same rules as labs/property-graph-db/src (paths.rs, v0.rs to v3.rs),
   so that every count and every answer on the page is what the Rust code says. check.mjs writes cases for tests/page.rs.
   A search also writes down what it did, one op after another, for the picture: ask (a person), read (a friendship), row, card. */
export const NAMES = ['Alice', 'Bob', 'Carol', 'Dave', 'Eve'];
export const FRIENDS = [[0, 1], [0, 2], [1, 2], [2, 3], [3, 4]];
export const STRANGERS = 1000;

export function createTown(how = {}) {
  const town = { edges: new Map(), own: NAMES.map(() => []), strangers: 0, next: 0, how };
  town.add = (from, to) => { const id = town.next++; town.edges.set(id, { id, from, to }); town.own[from].push(id); return id; };
  town.cut = (id) => { const e = town.edges.get(id); if (!e) return false; town.edges.delete(id); if (!how.forget) town.own[e.from] = town.own[e.from].filter((x) => x !== id); return true; };
  town.find = (from, to) => [...town.edges.values()].find((e) => e.from === from && e.to === to);
  FRIENDS.forEach(([a, b]) => town.add(a, b));
  return town;
}

/* MATCH (a:Person {name: start})-[:KNOWS*1..hops]->(b) RETURN b.name. The strangers only know each other, so their lines are counted, not drawn */
export function ask(town, version, { start = 0, hops = 3 } = {}) {
  const ops = [], rows = [], looked = { nodes: 0, edges: 0 }, far = town.strangers;
  const asked = (p) => { looked.nodes++; ops.push({ t: 'ask', p, n: 1 }); };
  const leaving = (node) => {
    const found = [];
    if (version === 0) {
      for (const e of town.edges.values()) { looked.edges++; ops.push({ t: 'read', e: e.id, n: 1 }); if (e.from === node) found.push(e); }
      if (far) { looked.edges += far; ops.push({ t: 'read', far: true, n: far }); }
    } else for (const id of town.own[node]) {
      looked.edges++; ops.push({ t: 'read', e: id, n: 1 });
      if (!town.edges.has(id)) throw new Error('gone');
      found.push(town.edges.get(id));
    }
    return found;
  };
  const follow = () => {
    const open = [[start, []]];
    while (open.length) {
      const [node, path] = open.pop();
      if (path.length >= 1) { rows.push(node); ops.push({ t: 'row', p: node, n: 1 }); }
      if (path.length === hops) continue;
      const edges = leaving(node);
      for (let i = edges.length - 1; i >= 0; i--) if (!path.includes(edges[i].id)) open.push([edges[i].to, [...path, edges[i].id]]);
    }
  };
  let failed = false;
  try {
    if (version >= 2) { ops.push({ t: 'card', p: start, n: 0 }); asked(start); follow(); }
    else {
      /* every person is a possible start, so every person is asked, also after the right one */
      looked.nodes += NAMES.length + far;
      for (let p = 0; p < NAMES.length; p++) { ops.push({ t: 'ask', p, n: 1 }); if (p === start) follow(); }
      if (far) ops.push({ t: 'ask', far: true, n: far });
    }
  } catch { failed = true; ops.push({ t: 'boom', n: 0 }); }
  return { ops, rows, looked, failed };
}

/* ---------- the cities ---------- */
export const CITIES = ['Home', 'Mill', 'Lake', 'Harbor', 'Hill'];
/* [from, to, km], the oldest first. The road from Lake to Harbor is the new one */
export const ROADS = [[0, 3, 10], [0, 1, 1], [0, 4, 5], [1, 2, 1], [4, 3, 2], [2, 3, 1]];
export const OLD_ROADS = ROADS.slice(0, 5);
/* eight cities with a road from each to each */
export const NET = [];
for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) if (a !== b) NET.push([a, b, 1 + (a - b) ** 2]);

export function cheapest(roads, version, from, to, how = {}) {
  const looked = { nodes: 0, edges: 0 };
  const leaving = (node) => {
    const found = [];
    roads.forEach((r, i) => { if (r[0] === node) { found.push(i); if (version > 0) looked.edges++; } });
    if (version === 0) looked.edges += roads.length;
    return found;
  };
  return version === 3 ? water(roads, from, to, how, looked, leaving) : tryAll(roads, from, to, looked, leaving);
}

/* v0 to v2: every way that visits no city twice */
function tryAll(roads, from, to, looked, leaving) {
  const ways = [];
  let best = null;
  const goOn = (way) => {
    const here = way.nodes[way.nodes.length - 1];
    if (here === to) { ways.push({ ...way, read: looked.edges }); if (!best || way.cost < best.cost) best = way; return; }
    looked.nodes++;
    for (const i of leaving(here)) {
      const [, next, km] = roads[i];
      if (!way.nodes.includes(next)) goOn({ cost: way.cost + km, nodes: [...way.nodes, next], edges: [...way.edges, i] });
    }
  };
  goOn({ cost: 0, nodes: [from], edges: [] });
  return { way: best, looked, ways };
}

/* v3: the water. It always goes on from the place that is cheapest to reach */
function water(roads, from, to, how, looked, leaving) {
  const best = new Map(), open = [], left = [];
  const offer = (node, cost, last) => {
    const old = best.get(node);
    if (old) {
      if (old.cost <= cost || how.seen) return;
      open.splice(open.findIndex((x) => x[1] === node), 1);
    }
    best.set(node, { cost, last });
    open.push([cost, node]);
    open.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  };
  offer(from, 0, null);
  while (open.length) {
    const [cost, node] = open.shift();
    if (node === to) {
      const way = { cost: best.get(to).cost, nodes: [to], edges: [] };
      for (let here = to; best.get(here).last !== null;) {
        const i = best.get(here).last;
        here = roads[i][0];
        way.nodes.unshift(here);
        way.edges.unshift(i);
      }
      return { way, looked, left };
    }
    looked.nodes++;
    left.push({ node, cost });
    for (const i of leaving(node)) offer(roads[i][1], cost + roads[i][2], i);
  }
  return { way: null, looked, left };
}

/* ---------- how long the picture takes for the ops, in seconds ---------- */
export const took = (op) => (op.far ? 2.6 : { ask: .3, read: .42, row: .22, card: .7, boom: .5 }[op.t]);
export const lasts = (ops, from = 0, to = ops.length) => ops.slice(from, to).reduce((s, op) => s + took(op), 0);

/* where the light is after `s` seconds of the ops between from and to: the op, how far in it, and what is counted so far */
export function place(ops, s, from = 0, to = ops.length) {
  let i = 0, rest = from ? s + lasts(ops, 0, from) : s;
  while (i < to && rest >= took(ops[i])) rest -= took(ops[i++]);
  const f = i < to ? Math.max(0, rest / took(ops[i])) : 0, seen = { i, f, done: i >= to, edges: 0, nodes: 0, rows: [] };
  ops.slice(0, i + 1).forEach((op, k) => {
    if (k >= to) return;
    const part = k < i ? 1 : op.far ? f : f > .45 ? 1 : 0, n = Math.round(op.n * part);
    if (op.t === 'read') seen.edges += n;
    if (op.t === 'ask') seen.nodes += n;
    if (op.t === 'row' && part) seen.rows.push(op.p);
  });
  return seen;
}
