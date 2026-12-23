/* The four episodes of the page, one for each version. The rings and the servers with their data are the ones of ring.js,
   so every number in a sentence or a question is counted here and not thought up. */
import { PEOPLE, SERVERS, createCluster, createRouter } from './ring.js';
import { glass, place, scene, short } from './scene.js';

const FIVE = SERVERS.slice(0, 5), NEW = SERVERS[5], [S1, S2, S3, , S5] = SERVERS, JOE = 'joe';

/* one episode: e.c is the shop right now, step() writes down a sentence, a line of code and the picture after it */
function episode(version) {
  const e = { steps: [], c: null, servers: FIVE };
  e.open = (marks = 100) => { e.servers = FIVE; e.c = createCluster(createRouter(version, { marks }), FIVE); PEOPLE.forEach(e.c.put); return e.c; };
  /* everybody has asked: what was missing came from the database, and what lay in the wrong place is forgotten */
  e.settle = () => { for (const l of e.c.data.values()) l.clear(); PEOPLE.forEach(e.c.put); };
  e.join = (name) => { e.servers = [...e.servers, name]; e.c.join(name); }; e.missing = () => new Set(e.c.missing(PEOPLE)); e.load = () => e.c.load(PEOPLE);
  e.step = (say, at, show = {}, { ask, sound = 'step', key = false, who = JOE, on = [], paint } = {}) => {
    const columns = new Map([...e.c.data].map(([s, l]) => [s, [...l]])), ring = e.c.router.copy(); e.steps.push({ say, at, ask, sound, key, view: scene({ version, servers: e.servers, alive: new Set(columns.keys()), router: paint || ring, ring, columns, who, on, show }) });
  };
  e.open(); return e;
}

function v0() {
  const e = episode(0), { step } = e, W = 'v0-owner', [five, six] = [5, 6].map((n) => (e.c.router.h(JOE) % n + .5) / n), number = true, quiet = true;
  step('Joe opens the shop. His cart is in the memory of one of these five servers. **Which one?**', [W, 'func (r *Remainder) Owner(', 'key string'], { say: 'my cart?', ring: false, me: false, quiet });
  step('The app turns his name into a number, **the same one every time.** That is called a hash.', ['hash', 'sum := md5.Sum', 'md5.Sum([]byte(text))'], { ring: false, me: false, number, quiet });
  const trail = { k: 'five', from: 2, to: 2 + five, ms: 520, wait: 1000 }, there = { number, rule: '% 5 = 4', answer: S5, trail, quiet };
  step('There are five servers. So the app winds the number round a clock with five hours, and looks where it stops.', [W, 'return r.nodes[Hash(key)%n]', 'Hash(key)%n'], { me: false, number, rule: '% 5 = 4', trail, quiet, walks: [{ k: 'a', way: [['mid'], ['round', 0, 2 + five]], ms: 1500 }] }, { sound: 'ride' });
  step('The last hour belongs to cache.05. And there is his cart, **without any searching.**', [W, 'return r.nodes[Hash(key)%n]', 'r.nodes'], { ...there, look: S5, walks: [{ k: 'b', way: [['round', five, five], ['to', `c:${JOE}@${S5}`]], ms: 620 }] }, { sound: 'yes', key: true });
  step('It works for all 48 carts, and every server has about the same number of them.', [W, 'return r.nodes[Hash(key)%n]', 'Hash(key)%n'], { ...there, counts: e.load() }, { sound: 'soft' });
  const paint = e.c.router.copy(); e.join(NEW);
  step('The shop grows, and a sixth server comes. It is still empty. **And now the clock has six hours.**', [W, 'n := uint32(len(r.nodes))', 'len(r.nodes)'], { number, quiet }, { key: true, paint });
  const hurt = e.missing(), n = hurt.size, no = { number, rule: '% 6 = 1', answer: S2, sad: true, me: false, hurt, quiet, trail: { k: 'six', from: 2, to: 2 + six, ms: 420, wait: 800 } };
  step(`**${n} of 48.** Only a number that stops at the same hour on both clocks still finds its cart.`, [W, 'return r.nodes[Hash(key)%n]', '%n'], { quiet, hurt, big: [n, 'not found'] }, { who: null, sound: 'no', key: true, ask: { text: 'Every number goes round the new clock. **How many of the 48 carts does nobody find any more?**', options: [['8 of them', 8], ['24 of them', 24], ['40 of them', 40]], truth: n } });
  step('Joe asks again, and his number stops at another hour. The app looks in cache.02, **and nothing is there.**', ['has', 'if c.data[node][key] {', 'c.data[node][key]'], { ...no, look: S2, walks: [{ k: 'c', way: [['mid'], ['round', 0, 2 + six]], ms: 1200 }, { k: 'd', way: [['round', six, six], ['to', S2]], ms: 480, wait: 1150, kind: 'fail', text: 'not here' }] }, { sound: 'no' });
  e.c.put(JOE); const rest = new Set([...hurt].filter((k) => k !== JOE));
  step('So his cart has to come from the database. That one has everything, but it is slow.', ['has', 'return false', 'false'], { ...no, sad: false, me: true, hurt: rest, stale: new Set([JOE + S5]), db: 1, walks: [{ k: 'e', way: [['to', S2], ['to', 'store']], ms: 560, kind: 'fail' }], from: (k, s) => (k === JOE && s === S2 ? 'store' : undefined) }, { sound: 'ride' });
  e.settle(); const c = e.c;
  step(`${n} people ask for their cart, **and ${n} questions hit the database at the same moment.**`, ['has', 'return false', 'false'], { ...no, sad: false, me: true, hurt: null, db: n, dbTag: `${n} at once`, jolt: 1, counts: e.load(), walks: [...hurt].map((k, i) => ({ k: 'f' + k, way: [['to', c.router.owner(k)], ['to', 'store']], ms: 520, wait: i * 14, kind: 'fail' })), from: (k) => (rest.has(k) ? 'store' : undefined) }, { sound: 'off', key: true });
  return { steps: e.steps, end: { bad: true, say: `<b>One new server, and ${n} of 48 carts are not found.</b> The number of servers must not be in the calculation.`, go: 'Next: v1, a ring' } };
}

/* the way along the ring, from a cart to the first server after it. Past the start it goes on above 1 */
const way = (r, key, k, more = {}) => { const from = place(r, key), m = r.marks[r.next(key)].pos / 2 ** 32; return { k, from, to: m < from ? m + 1 : m, ms: 900, ...more }; };

function v1() {
  const e = episode(1), { step } = e, N = 'v1-next', number = true, quiet = true, on = PEOPLE, bare = { bare: true, marks: false }, ring = () => e.c.router;
  const put = (...keys) => { for (const l of e.c.data.values()) l.clear(); keys.forEach(e.c.put); }; put();
  step('The shop starts again, with a clock of 4,294,967,296 hours. **One for every number, so nobody has to cut it again.**', ['hash', 'func Hash(text string) uint32 {', 'uint32'], { ...bare, number, quiet });
  step('The servers get a number too, made from their names. It says where they stand.', ['v1-add', 'm := mark{Hash(n.Name), n.Name}', 'Hash(n.Name)'], { bare: true, number, quiet }, { key: true });
  step('This is the place of Joe. The same number as before, only the clock is larger.', [N, 'pos := Hash(key)', 'Hash(key)'], { bare: true, number, quiet, walks: [{ k: 'a', way: [['mid'], ['round', place(ring(), JOE), place(ring(), JOE)]], ms: 520 }] }, { on: [JOE], sound: 'soft' });
  const joe = way(ring(), JOE, 'joe', { wait: 120 }), there = { number, answer: S5, trail: joe, quiet };
  step('From there the app goes on clockwise, **to the first server that it meets.** That is cache.05.', [N, 'return r.marks[i].pos >= pos', 'r.marks[i].pos >= pos'], { ...there, bare: true, walks: [{ k: 'b', way: [['round', joe.from, joe.to]], ms: 1000 }] }, { on: [JOE], sound: 'ride' }); put(JOE);
  step('So his cart goes there. **Every server has the piece of the ring before it.**', ['v1-owner', 'return r.marks[r.next(key)].node', 'r.marks[r.next(key)].node'], { ...there, look: S5, from: () => 'r:' + JOE }, { on: [JOE], sound: 'yes', key: true }); put(...PEOPLE);
  step('All 48 carts find a server like this. And whoever looks for one goes the same way.', ['v1-owner', 'return r.marks[r.next(key)].node', 'r.next(key)'], { ...there, from: (k) => (k === JOE ? undefined : 'r:' + k) }, { on, sound: 'soft' });
  const ned = way(ring(), 'ned', 'ned');
  step('Ned stands behind the last server. The ring starts again there, so he belongs to cache.01.', [N, 'return 0', '0'], { number, answer: S1, trail: ned, quiet, look: S1, walks: [{ k: 'd', way: [['round', ned.from, ned.to], ['to', `c:ned@${S1}`]], ms: 1500 }] }, { on, who: 'ned', sound: 'soft' });
  const paint = ring().copy(); e.join(NEW);
  step('A sixth server comes, and gets a place as well. **Nothing is cut. It stands in a long piece of cache.05.**', ['v1-add', 'r.marks = append(r.marks, m)', 'append(r.marks, m)'], { number, quiet, old: paint }, { on, paint, key: true });
  const hurt = e.missing();
  step(`**${hurt.size} carts have a new server, and ${48 - hurt.size} notice nothing.** With the clock of v0 it was 40.`, ['v1-owner', 'return r.marks[r.next(key)].node', 'r.next(key)'], { quiet, hurt, big: [hurt.size, 'not found'] }, { on, who: null, sound: 'hit', key: true });
  e.settle(); const load = e.load();
  step(`But look at the columns. cache.05 has ${load[S5]} carts, and cache.04 has ${load[SERVERS[3]]}. **The places are pure luck.**`, ['v1-add', 'm := mark{Hash(n.Name), n.Name}', 'Hash(n.Name)'], { quiet, number, counts: load, from: (k) => (hurt.has(k) ? 'store' : undefined), db: 3 }, { on, sound: 'soft' });
  const lost = [...e.c.data.get(S5)]; e.c.crash(S5); const heirs = new Set(lost.map((k) => ring().owner(k))), after = e.load();
  step(`**One single server, cache.02.** It is the next one on the ring, so it gets the whole piece.`, ['v1-remove', 'return m.node == name', 'm.node == name'], { quiet, number, counts: load, crash: lost.map((k) => `c:${k}@${S5}`), jolt: 1, hurt: new Set(lost) }, { on, sound: 'off', key: true, ask: { text: `Now cache.05 dies. **Who takes over its ${lost.length} carts?**`, options: [['All five others', 5], ['Its two neighbours', 2], ['One single server', 1]], truth: heirs.size } });
  e.settle();
  step(`${lost.length} more carts, and cache.02 has ${after[S2]} of 48. If that is too much for it, **the next one gets everything.**`, ['v1-owner', 'return r.marks[r.next(key)].node', 'r.next(key)'], { quiet, number, counts: after, db: lost.length, dbTag: `${lost.length} at once`, look: S2, much: (s) => s === S2, from: (k, s) => (lost.includes(k) && s === S2 ? 'store' : undefined) }, { on, sound: 'no' });
  return { steps: e.steps, end: { bad: true, say: `<b>A new server costs ${hurt.size} carts now, not 40.</b> But the pieces are unequal, and a dead server leaves everything to one neighbour.`, go: 'Next: v2, many small pieces' } };
}

function v2() {
  const e = episode(2), { step } = e, A = 'v2-add', on = PEOPLE, quiet = true, number = true, ring = () => e.c.router;
  e.open(1); e.c = createCluster(createRouter(1), FIVE); PEOPLE.forEach(e.c.put);
  /* a cart flies over from the server that had it in the step before */
  const over = (old) => (k, s) => (old.owner(k) !== s ? `c:${k}@${old.owner(k)}` : undefined), old1 = e.c.router.copy();
  step('One server has half of the ring, and another almost nothing. **One place for each of them is a matter of luck.**', [A, 'count := r.perServer * max(1, n.Weight)', 'r.perServer'], { quiet, counts: e.load(), much: (s) => s === S5 }, { on });
  e.open(3);
  step('So every server stands on the ring three times. A number is added to its name: cache.04#0, #1 and #2.', [A, 'label := fmt.Sprintf("%s#%d", n.Name, i)', 'n.Name, i'], { quiet, counts: e.load(), from: over(old1) }, { on, key: true }); const old3 = ring().copy();
  e.open(20); const old20 = ring().copy();
  step('With 20 places each, long pieces and short pieces begin to even out.', [A, 'for i := 0; i < count; i++ {', 'count'], { quiet, counts: e.load(), from: over(old3) }, { on });
  e.open(100);
  step('With 100 places each, every server has about a fifth of the ring, **and a fifth of the carts.**', [A, 'for i := 0; i < count; i++ {', 'count'], { quiet, counts: e.load(), from: over(old20) }, { on, sound: 'hit', key: true });
  const g = glass(ring(), JOE, 5, ring().owners(JOE));
  step('Finding a cart works as before. Here is the place of Joe, much larger: **the next mark is cache.05.**', ['v1-next', 'return r.marks[i].pos >= pos', 'r.marks[i].pos >= pos'], { quiet, number, look: S5, loupe: { ...g, k: 'a', upto: g.marks[0][0] }, walks: [{ k: 'a', way: [['round', g.pos, g.pos], ['to', `c:${JOE}@${S5}`]], ms: 620, wait: 800 }] }, { on, sound: 'yes' });
  const paint = ring().copy(); e.join(NEW);
  step('A sixth server comes. **Its 100 places land all over the ring, next to everybody.**', [A, 'r.marks = append(r.marks, m)', 'append(r.marks, m)'], { quiet, old: paint, lines: NEW }, { on, paint, key: true });
  const hurt = e.missing(), gave = new Set([...hurt].map((k) => paint.owner(k)));
  step(`**${hurt.size} of 48, no more than before.** And this time they come from ${gave.size} servers, not from one.`, ['v1-next', 'return r.marks[i].pos >= pos', 'r.marks[i].pos >= pos'], { quiet, hurt, big: [hurt.size, 'not found'] }, { on, who: null, sound: 'hit', key: true, ask: { text: '100 new places, all over the ring. **How many of the 48 carts have a new server now?**', options: [['8 of them', 8], ['24 of them', 24], ['40 of them', 40]], truth: hurt.size } });
  e.settle(); const lost = [...e.c.data.get(S5)]; e.c.crash(S5); const heirs = new Set(lost.map((k) => ring().owner(k))), load = e.load();
  step(`Then cache.05 dies. Its pieces lie next to everybody, so ${heirs.size} servers share its ${lost.length} carts.`, ['crash', 'c.ring.Remove(name)', 'Remove(name)'], { quiet, crash: lost.map((k) => `c:${k}@${S5}`), jolt: 1, hurt: new Set(lost), counts: load }, { on, sound: 'off', key: true });
  const g2 = glass(ring(), JOE, 5, ring().owners(JOE)), home = ring().owner(JOE);
  step(`Joe belongs to ${home} now. But that one has never seen his cart. **It died with cache.05.**`, ['has', 'if c.data[node][key] {', 'c.data[node][key]'], { quiet, number, me: false, look: home, hurt: new Set(lost), counts: load, loupe: { ...g2, k: 'b', upto: g2.marks[0][0] }, walks: [{ k: 'b', way: [['round', g2.pos, g2.pos], ['to', home]], ms: 560, wait: 800, kind: 'fail', text: 'not here' }] }, { on, sound: 'no' });
  return { steps: e.steps, end: { say: `<b>Fair pieces, and a dead server is shared out.</b> But its ${lost.length} carts are gone, and have to come from the slow database.`, go: 'Next: v3, copies' } };
}

function v3() {
  const e = episode(3), { step } = e, O = 'v3-owners', on = PEOPLE, quiet = true, number = true, ring = () => e.c.router, [first, second] = ring().owners(JOE), g = glass(ring(), JOE, 5, ring().owners(JOE)), next = g.marks.findIndex((m) => m[1] === short(second));
  /* only the first copy of every cart is there at the start */
  for (const l of e.c.data.values()) l.clear(); PEOPLE.forEach((k) => e.c.data.get(ring().owner(k)).add(k)); const glassy = new Set();
  step('The same ring. But now the app writes every cart to two servers. **The first one of Joe is cache.05.**', [O, 'start := r.next(key)', 'r.next(key)'], { quiet, number, two: false, solid: glassy, look: first, loupe: { ...g, k: 'a', upto: g.marks[0][0] } }, { on, sound: 'soft' });
  step(`The next mark is cache.05 again. **Two copies there would die together,** so the app goes on.`, [O, 'if slices.Contains(owners, m.node) {', 'slices.Contains(owners, m.node)'], { quiet, number, two: false, solid: glassy, loupe: { ...g, k: 'a', upto: g.marks[next - 1][0], wait: 0 } }, { on, key: true });
  e.c.put(JOE);
  step(`Then comes cache.01. That is another server, so the copy goes there.`, [O, 'owners = append(owners, m.node)', 'append(owners, m.node)'], { quiet, number, two: false, solid: new Set([JOE]), look: second, loupe: { ...g, k: 'a', upto: g.marks[next][0], wait: 0 }, from: (k, s) => (k === JOE && s === second ? `c:${JOE}@${first}` : undefined) }, { on, sound: 'yes' });
  e.settle(); const load = () => Object.fromEntries([...e.c.data].map(([s, l]) => [s, l.size]));
  step('Now all 48 carts are there twice. **The thin ring inside shows who has the copy.**', ['put', 'for _, node := range owners(c.ring, key) {', 'owners(c.ring, key)'], { quiet, number, counts: load(), from: (k, s) => (k !== JOE && ring().owner(k) !== s ? `c:${k}@${ring().owner(k)}` : undefined) }, { on, sound: 'hit', key: true });
  const lost = [...e.c.data.get(S5)], single = new Set(PEOPLE.filter((k) => !lost.includes(k))); e.c.crash(S5); const gone = e.missing().size;
  step('**None.** The ring names the next server, and that is the one with the copy. Glass means: only one is left.', ['crash', 'delete(c.data, name)', 'delete(c.data, name)'], { quiet, crash: lost.map((k) => `c:${k}@${S5}`), jolt: 1, solid: single, big: [gone, 'not found'] }, { on, who: null, sound: 'off', key: true, ask: { text: `Now cache.05 dies, with all ${lost.length} carts in its memory. **How many of them does nobody find any more?**`, options: [[`All ${lost.length}`, lost.length], ['Half of them', Math.round(lost.length / 2)], ['None', 0]], truth: gone } });
  const g2 = glass(ring(), JOE, 5, ring().owners(JOE)), [home] = ring().owners(JOE);
  step('Joe asks for his cart. cache.01 is the first one for him now, **and there it is.**', ['has', 'return true', 'true'], { quiet, number, look: home, solid: single, loupe: { ...g2, k: 'b', upto: g2.marks[0][0] }, walks: [{ k: 'b', way: [['round', g2.pos, g2.pos], ['to', `c:${JOE}@${home}`]], ms: 620, wait: 800 }] }, { on, sound: 'yes' });
  e.c.join(S5); e.settle();
  step('A new machine takes the name cache.05, and so the same 100 places. **Every cart gets its second copy back.**', ['put', 'c.data[node][key] = true', 'c.data[node][key]'], { quiet, number, counts: load(), from: (k, s) => (s === S5 ? `c:${k}@${ring().owners(k).find((x) => x !== s)}` : undefined) }, { on, sound: 'hit' });
  const pair = [first, second].sort(), dead = pair.flatMap((s) => [...e.c.data.get(s)].map((k) => `c:${k}@${s}`)), was = ring().copy(); pair.forEach((s) => e.c.crash(s)); const bad = e.missing(), one = new Set(PEOPLE.filter((k) => !was.owners(k).some((s) => pair.includes(s))));
  step(`**${bad.size} of 48.** Both of their copies were on these two servers. The cart of Joe is one of them.`, ['has', 'return false', 'false'], { quiet, crash: dead, jolt: 1, hurt: bad, solid: one, big: [bad.size, 'not found'] }, { on, who: null, sound: 'no', key: true, ask: { text: `Two servers die in the same moment, ${pair.join(' and ')}. **How many carts does nobody find any more?**`, options: [['None', 0], [`${bad.size} of them`, bad.size], ['Half of them', 24]], truth: bad.size } });
  bad.forEach(e.c.put);
  step('For them there is still the database. Three copies would have been enough.', [O, 'if len(owners) == r.copies {', 'r.copies'], { number, solid: new Set([...one, ...bad]), db: 4, from: (k) => (bad.has(k) ? 'store' : undefined), walks: [...bad].map((k, i) => ({ k: 'z' + k, way: [['round', place(ring(), k), place(ring(), k)], ['to', 'store']], ms: 560, wait: i * 60, kind: 'fail' })) }, { on, sound: 'soft' });
  return { steps: e.steps, end: { say: '<b>That is a whole consistent hash ring.</b> You know how it works. Now try to break it.', go: null } };
}

export const stories = [v0, v1, v2, v3];
