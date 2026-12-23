/* The shop under traffic, for "Break it" and the missions. The rings and the servers with their data are the ones of
   ring.js, so every cart that nobody finds is counted here and not thought up. How fast the lights run is a setting. */
import { ALL, PEOPLE, SERVERS, createCluster, createRouter, some } from './ring.js';
import { glass, name, place, scene } from './scene.js';

const HOLD = 1.3, EVERY = .032, TRIP = 1.05, HOP = .45, BACK = .85, REMEMBER = 16;       // seconds of the visitor
const LEVELS = [['None', 0], ['A few of them', 12], ['About half', 30], ['Most of them', 48]], levelOf = (n) => LEVELS.findIndex(([, most]) => n <= most);
const HOURS = ['no', 'one hour', 'two hours', 'three hours', 'four hours', 'five hours', 'six hours', 'seven hours'];

/* how: what a mission changed in the code. same: the machine before the version switch was moved. again: the harm that is to happen once more */
export function createLive({ version = 1, servers = 5, marks = 100, copies = 2, who = 'joe', how = {}, same = null, random = Math.random } = {}) {
  const live = { version, servers, marks, copies, who, result: null, again: null }, salt = () => (how.seed ? String(Math.floor(random() * 1e9)) + ':' : ''), mine = salt();
  let shop = null, columns = [], asker = null, paint = null;                             // the servers with their data, their order in the picture, the second app, the ring that gives the carts their colour
  let phase = 'calm', since = 0, clock = 0, harm = null, asking = false, asked = '', note = '', next = .5, ids = 0, queue = [], walks = [], events = [];
  let hurt = new Set(), heard = new Set(), crash = null, jolt = 0, from = null, missed = 0, ready = null, later = same?.again || null;

  const own = () => (String(live.who || '').trim() || 'joe').slice(0, 12), id = () => own().toLowerCase(), carts = () => (PEOPLE.includes(id()) ? PEOPLE : [...PEOPLE, id()]);
  const build = (names, seed) => { const r = createRouter(version, { marks: live.marks, copies: live.copies, same: !!how.same, seed }); names.forEach((n) => r.add(n)); return r; };
  const go = (p) => { phase = p; since = 0; };
  const alive = () => [...shop.data.keys()], full = () => !asker && columns.length === live.servers && alive().length === live.servers;
  /* where a cart comes from when it turns up in another column: from a server that has it, or else from the database */
  function moved(change) { const was = new Map([...shop.data].flatMap(([s, l]) => [...l].map((k) => [k, s]))); change(); from = (k) => (was.has(k) && !hurt.has(k) ? `c:${k}@${was.get(k)}` : 'store'); }

  /* everything as at the start: all servers are there, and every cart is where it belongs */
  function base() {
    const fill = () => { const names = SERVERS.slice(0, live.servers); shop = createCluster(build([], mine), names); columns = names; carts().forEach(shop.put); }; hurt = new Set(); heard = new Set(); if (shop) moved(fill); else fill(); asker = paint = null; missed = 0; queue = []; walks = [];
  }
  /* whoever did not find a cart has loaded it from the database, and puts it where it belongs now. What lies in the wrong place is forgotten */
  function settle() { const all = carts(); if (asker) { moved(() => all.filter((k) => hurt.has(k)).forEach((k) => asker.owners(k).forEach((s) => shop.data.get(s)?.add(k)))); return; } moved(() => { for (const l of shop.data.values()) l.clear(); all.forEach(shop.put); }); paint = null; hurt = new Set(); }

  /* ---------- asking for one cart ---------- */
  function look(key) { const r = asker || shop.router, way = []; for (const s of r.owners(key)) { way.push(s); if (shop.data.get(s)?.has(key)) return { way, ok: true }; } return { way, ok: false }; }
  function walk(key, { way, ok }, ms) {
    const r = asker || shop.router, first = way[0]; if (!first) return null; let round;
    if (!version) { const i = r.nodes.indexOf(first); round = ['round', 0, (i + .5) / r.nodes.length]; } else { const at = place(r, key), m = r.marks[r.next(key)].pos / ALL; round = ['round', at, m < at ? m + 1 : m]; }
    const w = { k: 'w' + ids++, key, ok, server: way.at(-1), start: clock, ms, way: [['mid'], round, ...way.map((s, i) => ['to', ok && i === way.length - 1 ? `c:${key}@${s}` : s])] }; walks.push(w); return w;
  }
  const hop = (w) => walks.push({ k: 'h' + ids++, start: clock, ms: HOP, kind: 'fail', way: [['to', w.server], ['to', 'store']] });

  /* ---------- breaking it ---------- */
  const fullest = (n = 1) => [...shop.data].map(([s, l]) => [s, l.size]).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, n).map(([s]) => s);
  function strike(what, dead) {
    const before = shop.router.copy(), names = alive(); harm = { harm: what, before: names.length, dead: [], lost: 0, fullest: true }; live.result = null; asked = note = ''; missed = 0; hurt = new Set(); heard = new Set(); walks = []; asker = null; paint = before; from = null;
    if (what === 'join') { const s = SERVERS.find((n) => !columns.includes(n)) || columns.find((n) => !names.includes(n)); if (!columns.includes(s)) columns = [...columns, s]; shop.join(s); harm.fresh = s; events.push(['step', .5]); }
    else if (what === 'second') { const [a, b, ...rest] = names; harm.order = [...rest.reverse(), a, b]; asker = build(harm.order, how.seed ? salt() : mine); events.push(['step', .5]); }
    else { const list = dead || fullest(what === 'two' ? 2 : 1), gone = new Set(list.flatMap((s) => [...shop.data.get(s)])); harm.fullest = !dead; harm.dead = [...list].sort(); harm.lost = PEOPLE.filter((k) => gone.has(k)).length; crash = list.flatMap((s) => [...shop.data.get(s)].map((k) => `c:${k}@${s}`)); list.forEach(shop.crash); harm.heirs = new Set(PEOPLE.filter((k) => gone.has(k)).map((k) => shop.router.owner(k))).size; jolt = 1; events.push(['off']); }
    asking = false; go('hit');
  }
  const wish = (what) => () => { if (live.busy) return; asking = false; live.result = null; note = ''; if (full() && phase === 'calm') return strike(what); base(); ready = what; go('back'); };
  live.join = wish('join'); live.kill = wish('kill'); live.two = wish('two'); live.second = wish('second');
  const rush = () => { const l = [...carts()]; for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } queue = l.map((key, i) => ({ key, at: i * EVERY })); asking = false; go('rush'); };
  function asks() {
    while (queue.length && queue[0].at <= since) { const { key } = queue.shift(), found = look(key), w = walk(key, found, TRIP); if (w) w.rush = true; else lost(key); }
    if (!queue.length && !walks.length && since > PEOPLE.length * EVERY + TRIP) finish();
  }
  function lost(key) { hurt.add(key); if (PEOPLE.includes(key)) missed++; }
  function finish() {
    const r = { ...harm, broken: missed, total: PEOPLE.length, now: alive().length, mine: hurt.has(id()), who: own(), copies: live.copies }; live.result = r; if (r.fullest || Object.keys(how).length) events.push(['result', r]); else events.push([r.broken ? 'no' : 'yes']); settle(); go('after');
  }

  /* things in the picture that can be pressed: a server dies, one after the other, and a cart on the ring goes into the middle */
  live.can = (what) => (what.startsWith('server:') ? !live.busy && alive().length > 1 && alive().includes(what.slice(7)) : !live.busy);
  live.press = (what) => { if (!live.can(what)) return; const [kind, x] = what.split(':'); if (kind === 'cart') { live.who = x; live.changed('who'); return; } if (asker) base(); strike('kill', [x]); };
  /* a control was moved. The number of servers changes in front of everybody, and the carts that nobody finds turn red first */
  live.changed = (what) => {
    if (live.busy && what === 'who') return; live.result = null; if (what !== 'servers') { base(); note = ''; go('calm'); return; }
    if (live.busy || !full.call || asker || alive().length !== columns.length) base(); const names = SERVERS.slice(0, live.servers), was = alive().length; if (names.length === was) { go('calm'); return; } const before = shop.router.copy(); names.filter((n) => !shop.data.has(n)).forEach((n) => shop.join(n)); alive().filter((n) => !names.includes(n)).forEach((n) => shop.crash(n));
    columns = names; paint = before; hurt = new Set(shop.missing(carts())); const n = shop.missing(PEOPLE).length; missed = n; note = `${names.length} servers now, not ${was}. ${n ? `**${n} of 48 carts were not found,** and came from the database.` : '**Every cart was still found.**'}`; walks = []; go('shift');
  };

  /* ---------- the clock: dt is seconds of the visitor ---------- */
  live.tick = (dt) => {
    clock += dt; since += dt;
    for (const w of walks) if (clock >= w.start + w.ms && !w.done) { w.done = true; if (w.rush) { heard.add(w.key); if (!w.ok) { lost(w.key); hop(w); events.push(['step', .12]); } } else if (w.key && w.ok) events.push(['soft', .1]); }
    walks = walks.filter((w) => clock < w.start + w.ms * 1.1);
    if (phase === 'calm' || phase === 'after') { if (clock > next) { next = clock + .35 + random() * .5; const all = carts(), key = random() < .3 ? id() : all[Math.floor(random() * all.length)], found = look(key); if (found.ok) walk(key, found, 1.25); } }
    if (phase === 'calm' && later && since > 1.1) { const x = later; later = null; strike(x); }
    else if (phase === 'back' && since > BACK) strike(ready); else if (phase === 'shift' && since > 1) { settle(); go('calm'); }
    else if (phase === 'hit' && since > HOLD && !asking) rush(); else if (phase === 'rush') asks();
    else if (phase === 'after' && since > REMEMBER) { live.result = null; asked = ''; base(); go('calm'); }
    else if (phase === 'calm' && note && since > REMEMBER) { note = ''; missed = 0; }
  };
  live.events = () => { const l = events; events = []; return l; };
  Object.defineProperties(live, { busy: { get: () => phase === 'back' || phase === 'hit' || phase === 'rush' || !!later }, phase: { get: () => phase }, shop: { get: () => shop } });
  live.meters = () => { const sizes = [...shop.data.values()].map((l) => l.size), all = sizes.reduce((a, b) => a + b, 0), most = Math.max(...sizes); return [[some(most, 'cart'), most > 1.7 * all / sizes.length], [String(all), false], [missed ? some(missed, 'time') : 'not once', missed > 12]]; };

  /* ---------- the picture ---------- */
  live.view = (room) => {
    const r = asker || shop.router, key = id(), was = paint || shop.router, few = !version ? 0 : r.marks.length, big = phase === 'rush' || (phase === 'after' && since < 6), quiet = phase === 'calm' || phase === 'after', home = r.owners(key), show = { number: true, press: quiet, from, hurt, dim: phase === 'rush' ? heard : undefined, crash, jolt, counts: phase === 'hit' ? undefined : Object.fromEntries([...shop.data].map(([s, l]) => [s, l.size])), db: missed, lines: harm?.fresh && (phase === 'hit' || phase === 'rush') ? harm.fresh : undefined, dbTag: phase === 'after' && missed ? (missed > 1 ? `${missed} asked at once` : '1 question') : undefined };
    const all = [...shop.data.values()].reduce((n, l) => n + l.size, 0); show.much = (s, v) => v > 1.7 * all / shop.data.size; jolt = 0; if (version === 3 && asker) show.solid = undefined;
    if (big) show.big = [missed, phase === 'rush' || missed ? 'not found' : 'all are found'];
    else if (home.length) {
      show.answer = home[0]; show.say = asker ? 'second app' : undefined; if (!version) { const n = r.nodes.length, hour = r.h(key) % n; show.rule = `% ${n} = ${hour}`; show.trail = { k: asker ? 'b' : 'a', from: 2, to: 2 + (hour + .5) / n, ms: 420 }; }
      else if (few <= 3 * r.marks.length && few < 24) { const at = place(r, key), m = r.marks[r.next(key)].pos / ALL; show.trail = { k: 'own' + key, from: at, to: m < at ? m + 1 : m, ms: 420 }; }
      else { const g = glass(r, key, 5, home), upto = g.marks.findLast((m) => home.slice(-1)[0].endsWith(m[1]) && !m[3]) || g.marks[0]; show.answer = undefined; show.loupe = { ...g, k: 'own' + key + (asker ? 2 : ''), upto: upto[0], wait: 0, ms: 300 }; }
    }
    show.walks = walks.map((w) => ({ k: w.k, way: w.way, kind: w.kind || 'ask', t: (clock - w.start) / w.ms }));
    return scene({ version, servers: columns, alive: new Set(shop.data.keys()), router: was, ring: r, columns: shop.data, who: key, label: name(own()), on: version ? carts() : [], show })(room);
  };

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const is = (text, ...acts) => ({ text, acts });
    if (phase === 'back') return is('First everything goes back to the start.');
    if (later) return is('The same accident, and now with this version.');
    if (phase === 'hit') {
      const { harm: h, dead, lost: n, fresh: s } = harm, text = h === 'join' ? `**${s} comes.** Every app knows about it, and it is still empty.` : h === 'second' ? '**A second app starts.** It hears of the same servers, but in another order.' : `**${dead.join(' and ')} ${dead.length > 1 ? 'die in the same moment' : 'dies'},** with ${some(n, 'cart')} in memory.`; if (!guessing) { asking = false; return is(text); }
      asking = true; const truth = levelOf(PEOPLE.filter((k) => !look(k).ok).length), say = (i) => () => { const ok = i === truth; asked = ok ? 'Right.' : 'Not this time.'; events.push([ok ? 'yes' : 'no']); rush(); };
      return { text: `${text} **How many of the 48 carts does ${h === 'second' ? 'it not find' : 'nobody find now'}?**`, ask: true, acts: LEVELS.map(([w], i) => [w, say(i)]) };
    }
    if (phase === 'rush') return is('48 people ask for their cart, everybody once.');
    if (live.result) { const v = verdict(live.result, version, task); return { text: (asked ? `**${asked}** ` : '') + v.text, bad: v.bad, acts: v.go !== undefined && !task ? [[`The same in v${v.go}`, () => { live.again = live.result.harm; to(v.go); }]] : [] }; }
    if (phase === 'shift') return is(note); if (note) return is(note);
    const most = live.meters()[0][0], n = live.marks;
    if (task) return is('48 carts, and every one is on two servers. **Press a server to stop it, or use the buttons.**');
    if (!version) return is(`A clock with ${HOURS[live.servers]}, one for each server. Every cart is found, **as long as nobody comes or goes.**`);
    if (version === 1) return is(`Every server has one place on the ring, and the piece before it. **The fullest one has ${most}.**`);
    if (version === 2) return is(`${n === 1 ? 'One place' : `${n} places`} on the ring for every server. **The fullest one has ${most}.**`);
    return is(live.copies === 1 ? 'Only one server has each cart. That is v2 again.' : `Every cart is on ${live.copies === 2 ? 'two' : 'three'} servers. **That costs ${live.copies === 2 ? 'twice' : 'three times'} the memory.** Press a server to stop it.`);
  };
  base(); from = null; return live;
}

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => [String(r.broken), r.broken > 0, r.broken ? `${r.broken} of ${r.total} carts not found` : 'Every cart is found'];

/* what an accident did, in words: { text, bad, go } */
export function verdict(r, version, task = false) {
  const n = r.broken, all = `**All ${r.total} carts are found.**`, some48 = `**${n} of ${r.total} carts ${n === 1 ? 'is' : 'are'} not found.**`, bad = n > 0, own = r.mine ? ` ${name(r.who)} is one of them.` : '', go = bad && version < 3 ? version + 1 : undefined;
  if (task) return { text: bad ? some48 : `${all} This accident does not show it.`, bad };
  if (!bad) return { text: `${all} ${r.harm === 'second' ? 'On the ring the order does not matter. The name alone says where a server stands.' : r.harm === 'join' ? 'The new server is empty, but the next one on the ring still has them.' : 'The next server on the ring has the copy.'}` };
  if (r.harm === 'join') return { text: `${some48}${own} ${!version ? `The clock has ${HOURS[r.now]} now, and most numbers stop at another one.` : version === 1 ? 'Only the piece of the new server has changed hands. But what if a server dies?' : 'They come from many servers now, and not from one.'}`, bad, go };
  if (r.harm === 'second') return { text: `${some48}${own} ${!version ? 'The second app has the same servers, but its hour 0 is another one. So it stores them a second time.' : 'It looks in other places than the first app.'}`, bad, go };
  if (!version) return { text: `${some48}${own} ${some(r.lost, 'cart')} died with ${r.dead.join(' and ')}. **The others are still there, but the clock has ${HOURS[r.now]} now.**`, bad, go };
  if (version < 3) return { text: `${some48}${own} They died with ${r.dead.join(' and ')}, and ${r.heirs === 1 ? '**one single server takes over the work.**' : `**${r.heirs} servers share them now.**`}`, bad, go };
  return { text: `${some48}${own} ${r.copies === 1 ? 'With one copy, v3 is no better than v2.' : r.dead.length > 1 ? 'Both of their copies were on these two servers. Three copies would have been enough.' : 'Nobody else had them.'}`, bad };
}
