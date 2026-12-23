/* The four episodes of the page. Every read, every row and every number in them comes from the real rules (graph.js).
   Only the people, the 1,000 strangers and the roads are made up. */
import { NET, ROADS, ask, cheapest, createTown } from './graph.js';
import { layout } from './picture.js';
import { squareView, cityView } from './views.js';

const reads = (q) => q.ops.filter((op) => op.t === 'read' || op.t === 'row');
/* where the n-th op of a kind ends */
const after = (ops, t, n) => ops.findIndex((op) => op.t === t && !--n) + 1;

function episode(v) {
  const steps = []; let count = 0;
  const step = (say, at, make, extra = {}) => {
    const { ask, sound = 'step', key = false } = extra, run = `${v}:${count++}`, view = (room) => make(layout(room.narrow), run);
    steps.push({ say, at, view, ask, sound, key });
  };
  return { steps, step };
}
/* one picture of the square: the town as it is, and the ops from `from` to `to` */
const square = (town, ops, from, to, more = {}) => {
  const now = { ...town, edges: new Map(town.edges), own: town.own.map((l) => [...l]) };
  return (l, run) => squareView(l, now, { ops, from, to, run, ...more });
};
const city = (more) => (l, run) => cityView(l, { run, ...more });

function v0() {
  const { steps, step } = episode(0), town = createTown(), none = [];
  const one = reads(ask(town, 0, { hops: 1 })), three = reads(ask(town, 0, { hops: 3 })), first = { answer: 6, count: true };
  step('Alice plans a party. She wants her friends there, **and their friends too.** Who is that?', null, square(town, none, 0, 0, { list: false, want: true }));
  step('All friendships stand in one list, one line each. **An arrow on the right is one line.**', ['v0-leaving', 'for edge in graph', 'graph.edges.values()'], square(town, none, 0, 0, { count: true, fresh: true }), { key: true });
  step('Who does Alice know? A light reads line 1. It starts with Alice, so Bob is kept.', ['v0-leaving', 'if edge.from', 'edge.from == node'], square(town, one, 0, 1, first));
  step('Line 2 is hers too. Lines 3, 4 and 5 are not, but it has to read them to know that.', ['v0-leaving', 'if edge.from', 'edge.from == node'], square(town, one, 1, 5, first));
  step('Now the answer: Alice knows Bob and Carol. **5 lines read for 2 friends.**', ['follow', 'ends.push', 'ends.push(node)'], square(town, one, 5, one.length, first), { sound: 'yes' });
  const bob = after(three, 'row', 1), carol = bob + 5;
  step('Now 3 steps far. Who does Bob know? **The light starts at the top of the list again.**', ['follow', 'access.leaving', 'leaving'], square(town, three, 5, carol, first), { key: true });
  const rows = ask(town, 0, { hops: 3 }).rows, twice = rows.filter((p) => p === 2).length, second = after(three, 'row', 4);
  step('Twice. **Every path that arrives makes a row:** one through Bob, one straight from Alice.', ['follow', 'ends.push', 'ends.push(node)'], square(town, three, carol, second, first), { sound: 'hit', ask: { text: 'Alice knows Carol. Bob knows Carol too. **How often will Carol stand in the answer?**', options: [['Once', 1], ['Twice', 2], ['Never', 0]], truth: twice } });
  step('Dave comes twice too, and Eve once. **25 lines read, from a list of 5.**', ['follow', 'open.push', 'open.push'], square(town, three, second, three.length, first), { sound: 'ride', key: true });
  town.strangers = 1000; const far = reads(ask(town, 0, { hops: 1 }));
  step('Then 1,000 strangers move in. They know each other, so **the list grows by 1,000 lines.**', ['v0-leaving', 'for edge in graph', 'graph.edges.values()'], square(town, none, 0, 0, { count: true }), { sound: 'hit', key: true });
  step('Alice asks only for her own friends. The light has to go through all 1,005 lines.', ['v0-leaving', 'looked.edges', 'looked.edges += 1'], square(town, far, 0, after(far, 'read', 6), first), { sound: 'ride' });
  step('**1,005 lines read, to find 2 friends.** Her own two lines were at the very top.', ['v0-leaving', 'if edge.from', 'edge.from == node'], square(town, far, 6, far.length, first), { sound: 'no' });
  return { steps, end: { bad: true, say: '<b>Always right. But every hop reads everybody\'s friendships.</b> A bigger town makes every hop slower.', go: 'Next: v1, cut up the list' } };
}

function v1() {
  const { steps, step } = episode(1), town = createTown(), none = [];
  town.strangers = 1000;
  const all = ask(town, 1, { hops: 3 }), mine = ask(town, 1, { hops: 1 }), one = reads(mine), three = reads(all), first = { answer: 6, count: true, own: true, there: true };
  step('The same town, strangers and all. Every hop in v0 reads this whole list.', null, square(town, none, 0, 0, { count: true, there: true }));
  step('**The list is cut up.** Every person gets the lines that start with their own name.', ['v1-add', 'self.of[node].push', 'self.of[node].push(edge)'], square(town, none, 0, 0, { count: true, own: true, there: true }), { sound: 'hit', key: true });
  step('Only 2. **The light reads Alice\'s own lines** and nobody else\'s. The strangers cost nothing.', ['v1-leaving', 'own_edges.of[node]', 'own_edges.of[node]'], square(town, one, 0, one.length, first), { sound: 'yes', ask: { text: 'There are 1,005 friendships. Alice asks for her friends. **How many does the light read now?**', options: [['2', 2], ['5', 5], ['1,005', 1005]], truth: mine.looked.edges } });
  const half = after(three, 'row', 3);
  step('Three steps far: at Bob it reads Bob\'s line, and at Carol it reads Carol\'s. Short hops.', ['v1-leaving', 'for edge in', '&graph.own_edges.of[node]'], square(town, three, one.length - 2, half, first));
  step(`Carol is reached twice, so her line is read twice. **${all.looked.edges} lines in all.** v0 reads ${ask(town, 0, { hops: 3 }).looked.edges.toLocaleString('en-US')} here.`, ['v1-leaving', 'looked.edges', 'looked.edges += 1'], square(town, three, half, three.length, first), { sound: 'yes', key: true });
  const circle = createTown(); circle.strangers = 1000; circle.add(3, 0); const round = reads(ask(circle, 1, { hops: 3 }));
  step('Dave and Alice become friends: a circle. **One path never uses a line twice,** so it stops.', ['follow', '!path.contains', '!path.contains'], square(circle, round, 0, round.length, { ...first, answer: 7 }), { sound: 'ride' });
  const asks = all.ops.filter((op) => op.t === 'ask' || op.t === 'read' || op.t === 'row');
  const found = after(asks, 'ask', 1), far = asks.findIndex((op) => op.t === 'ask' && op.far) + 1;
  step('But wait. Where does a search begin? It asks the people one by one: **are you Alice?**', ['v0-starts', '(0..graph.nodes.len())', '(0..graph.nodes.len()).collect()'], square(town, asks, 0, found, { own: true, there: true, count: true, people: true, answer: 6 }), { key: true });
  step('Alice said yes, and her lines were read. Still it asks on, for a second Alice: **1,005 asked.**', ['v0-starts', 'looked.nodes', 'looked.nodes += graph.nodes.len()'], square(town, asks, asks.findIndex((op) => op.t === 'ask' && op.p === 1), far, { own: true, there: true, count: true, people: true, answer: 6 }), { sound: 'no', key: true });
  return { steps, end: { bad: true, say: '<b>A hop is cheap now. Finding the start is not:</b> every person is asked for their name.', go: 'Next: v2, a card for Alice' } };
}

function v2() {
  const { steps, step } = episode(2), town = createTown(), none = [];
  town.strangers = 1000;
  const q = ask(town, 2, { hops: 3 }), first = { own: true, there: true, count: true, people: true, card: true, answer: 6 };
  step('**New: a card for every name.** When Alice moved in, one was written: Alice is person 0.', ['v2-find', 'values.get', 'values.get(&value.key())'], square(town, none, 0, 0, { ...first, answer: 0, fresh: true }), { sound: 'hit', key: true });
  step('Now the search starts at the card, and it leads straight to her. **1 person asked, not 1,005.**', ['v2-find', 'values.get', 'values.get(&value.key())'], square(town, q.ops, 0, 2, first), { sound: 'yes' });
  step(`From there on it works like v1: her own lines, then her friends' lines. ${q.looked.edges} read.`, ['v2-find', 'return Some', 'return Some'], square(town, q.ops, 2, q.ops.length, first), { sound: 'ride' });
  const small = cheapest(ROADS, 2, 0, 3).ways, way = { roads: ROADS, to: 3 };
  step('Another question. Alice drives to the harbor. **Each line is a road now, with a length.**', null, city({ ...way, ways: [0, 0], clock: 0 }), { key: true });
  step(`She wants the cheapest way. v2 tries one: the straight road, **${small[0].cost} km.**`, ['v2-tries', 'self.best = Some', 'self.best = Some(way)'], city({ ...way, ways: [0, 1], length: 1.2 }));
  step(`Then another. Over Mill and Lake it is 1, 1 and 1: **${small[1].cost} km.** It is kept.`, ['v2-tries', 'if old.is_none_or', 'old.is_none_or'], city({ ...way, ways: [1, 2], length: 1.6 }), { sound: 'yes' });
  step(`The way over Hill is ${small[2].cost} km, and it is thrown away. Now all ways are tried: ${small[1].cost} km wins.`, ['v2-tries', 'self.go_on', 'self.go_on(longer)?'], city({ ...way, ways: [2, 3], length: 1.3 }));
  const big = cheapest(NET, 2, 0, 7), n = (x) => x.toLocaleString('en-US');
  step(`**${n(big.ways.length)} ways,** and v2 walks every one of them: ${n(big.looked.edges)} roads read.`, ['v2-tries', 'for edge in edges', 'for edge in edges'], city({ roads: NET, net: true, to: 7, ways: [0, big.ways.length], length: 4.5 }), { sound: 'ride', key: true, ask: { text: 'Now 8 cities, with a road from each to each. **How many ways lead from A to H?**', options: [['8', 8], ['56', 56], [n(1957), 1957]], truth: big.ways.length } });
  return { steps, end: { bad: true, say: '<b>Right, and the work explodes.</b> Each new city gives many times more ways to try.', go: 'Next: v3, let water search' } };
}

function v3() {
  const { steps, step } = episode(3), way = { roads: ROADS, to: 3 }, found = cheapest(ROADS, 3, 0, 3), km = found.way.cost;
  step('Alice is at Home. She opens a tap, and **water runs down every road at the same speed.**', ['v3-cheapest', 'while let Some', 'known.pop()'], city({ ...way, water: [0, .6], pace: 1.8 }), { sound: 'ride' });
  step('At 1 km the water reaches Mill. No later way can be shorter, so **Mill is done.**', ['v3-cheapest', 'while let Some', 'known.pop()'], city({ ...way, water: [.6, 1], pace: 1.5 }), { sound: 'hit', key: true });
  step('Yes. The water reaches Lake at 2 km, and Lake is 1 km from Harbor. **The 10 is replaced.**', ['v3-offer', 'if old.cost <= cost', 'old.cost <= cost'], city({ ...way, water: [1, 2], pace: 1.1 }), { sound: 'yes', key: true, ask: { text: 'Harbor shows 10 km, from the straight road. **Will the water find a shorter way to Harbor?**', options: [['Yes', true], ['No, it stays 10', false]], truth: km < 10 } });
  step(`At ${km} km the water arrives at Harbor. That is the answer. **Hill never got wet:** it is 5 km.`, ['v3-cheapest', 'if node == trip.to', 'node == trip.to'], city({ ...way, water: [2, 3], pace: 1.1 }), { sound: 'yes', key: true });
  step('The way back is remembered: from Harbor, along the road that brought the water.', ['v3-cheapest', 'return Ok', 'known.way_to(node, graph)'], city({ ...way, water: [3, 3], way: true }), { sound: 'soft' });
  const big = cheapest(NET, 3, 0, 7), slow = cheapest(NET, 2, 0, 7), net = { roads: NET, net: true, to: 7 };
  step(`Now the 8 cities. The water leaves ${big.looked.nodes} of them, **each one only once.**`, ['v3-cheapest', 'for edge in edges', 'for edge in edges'], city({ ...net, water: [0, big.way.cost], pace: .25 }), { sound: 'ride' });
  step(`**${big.looked.edges} roads read. v2 read ${slow.looked.edges.toLocaleString('en-US')}.** The answer is the same: ${big.way.cost} km, the long way round.`, ['v3-offer', 'self.best.insert', 'self.best.insert'], city({ ...net, water: [big.way.cost, big.way.cost], way: true }), { sound: 'yes', key: true });
  return { steps, end: { say: '<b>The same answers, far less work.</b> Now break it: open a road, end a friendship, invite strangers.', go: null } };
}

export const stories = [v0, v1, v2, v3];
