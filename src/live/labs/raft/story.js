/* One episode for each version of Raft, step by step. Every step is a moment in a real run of the cluster (raft.js), so who
   asks first, who says no and who hears OK is not decided here: it comes out of the run. The seeds only choose runs in
   which one thing happens at a time. must() stops the site build when a run is not what the sentences say. */
import { APPEND, APPENDED, ASKS, CANDIDATE, Cluster, INSTALL, VOTE } from './raft.js';
import { NAMES, ident, lastOf, list, picture } from './picture.js';

export const SETUP = { perMessage: 1, snapshotEvery: 5 }, ROWS = [3, 5, 7, 7], SEED = [161, 235, 61, 8];
const must = (yes, what) => { if (!yes) throw new Error(`raft story: ${what}`); }, candidate = (c) => c.up.find((s) => s.role === CANDIDATE);
const and = (ids) => { const l = ids.map((i) => NAMES[i]); return l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`; };

function tale(version, seed = SEED[version]) {
  const c = new Cluster(version, { seed, ...SETUP }), steps = [], guests = []; let mail = [], before = null, shown = null, islands = null; c.onsend = (f) => mail.push(f);
  /* a customer stands in the row of the booking and waits for an answer */
  const guest = (name, seat, side = 0) => { const p = { k: `g${name}`, name, seat, side }; guests.push(p); return p; };
  const book = (p, id, cmd = `TAKE ${p.seat} ${p.name}`) => { p.r = c.ask(id, cmd); p.at = id; return p.r; }, brick = (p, id) => `e${p.r.id}@${id}`;
  const rowOf = (p, k) => { if (p.r && k.confirmed.has(p.r.id)) return (p.row = k.confirmed.get(p.r.id)); if (p.r) for (const id of [p.at, ...k.ids]) { const l = list(k, id), i = l.log.findIndex((e, j) => j && e.id === p.r.id); if (i > 0) return (p.row = l.base + i); } return p.row ?? lastOf(k, p.at ?? (p.side && islands ? islands[1][0] : 1)) + 1; };
  /* a brick that is new comes from the server that sent it, and a snapshot comes down over the bricks that it replaces */
  const origin = (k) => { const from = {}, melt = {}; if (before) for (const s of k.up) { const l = list(before, s.id), old = new Set(l.log.slice(1).map(ident)), far = s.leader && s.leader !== s.id; if (far) for (const e of s.log.slice(1)) if (!old.has(ident(e))) from[`${ident(e)}@${s.id}`] = `${ident(e)}@${s.leader}`; if (s.snapshot.index > l.base) { const sent = far && s.snapshot === k.servers[s.leader].snapshot; from[`p${s.snapshot.index}@${s.id}`] = sent ? `p${s.snapshot.index}@${s.leader}` : l.log.length > 1 ? `${ident(l.log.at(-1))}@${s.id}` : `p${l.base}@${s.id}`; if (!sent) melt[s.id] = l; } } return { from, melt: Object.keys(melt).length ? melt : undefined }; };
  /* say, line of code, and more: sound, key, ask, and what the picture shows besides the servers. Kinds of messages that are seen as lights: those of `lead` fly before anything
     changes, those of `letters` with the new picture. keep: the next step shows the messages of this one */
  const flown = (kinds, pick, ms, gap) => mail.filter((f) => kinds.includes(f.kind) && (!f.entries?.length || f.lost) && (f.kind !== APPENDED || !f.yes || f.fresh) && (f.lost || c.servers[f.to]) && (!pick || pick(f))).map((f, i) => ({ ...f, ms, wait: (i % 4) * gap }));
  const step = (say, at, { sound = 'step', key, ask, letters = [], lead, pick, keep, ...o } = {}) => {
    const k = c.copy(), was = shown, first = lead && flown(lead, pick, 420, 25), l = flown(letters, pick, 720, 60); must(!lead || first.length, `no light in "${say}"`); if (!keep) mail = [];
    const melted = before?.up.length ? Math.min(...before.up.map((s) => s.snapshot.index)) : 0; for (const p of guests) if (p.row <= melted && p.r?.answer?.yes) p.gone = true; const people = guests.filter((p) => !p.gone).map((p) => { const yes = p.r?.answer?.yes; return { k: p.k, name: p.name, side: p.side, above: !!p.side, row: rowOf(p, k), say: p.bad ? [p.bad, 'bad'] : p.note ? [p.note, 'dark', '?'] : yes ? ['OK', 'plain'] : [`seat ${p.seat}?`, 'dark', `${p.seat}?`] }; }), extra = { rows: ROWS[version], ...o, islands, people, letters: l, ...origin(k), rise: before ? Math.max(0, ...before.up.map((s) => s.committed)) : undefined }, view = (room) => picture(k, room, extra); before = k; shown = { k, extra };
    if (lead) { const old = { ...was.extra, letters: first, zones: undefined, focus: undefined, mark: undefined, crash: undefined, jolt: undefined, burst: undefined, melt: undefined }; view.lead = (room) => picture(was.k, room, old); view.lead.ms = Math.max(...first.map((f) => f.wait)) + 420; }
    steps.push({ say, at, sound, key, ask, view });
  };
  const cut = (group) => { islands = group ? [group, c.ids.filter((id) => !group.includes(id))] : null; if (group) c.split(group); else c.heal(); };
  /* who has voted for this server in its term, as plates above the voters */
  const votes = (id, no = []) => ({ ...Object.fromEntries(c.up.filter((s) => s.id !== id && s.votedFor === id && s.term === c.servers[id].term).map((s) => [s.id, [`for ${NAMES[id]}`, 'plain']])), ...Object.fromEntries(no.map((i) => [i, ['no', 'bad']])) });
  /* wait until somebody leads in a newer term. Two who ask at the same time would be another story */
  const elect = (term = 0) => { let who = null; must(c.until(() => (who = c.up.find((s) => s.role === CANDIDATE && s.term > term)), 900), 'nobody asks'); must(c.until(() => { must(c.up.filter((s) => s.role === CANDIDATE && s.term > term).length < 2, 'two ask at once'); return c.leader?.term > term; }, 90), 'nobody wins'); must(c.leader.id === who.id, 'somebody else wins'); return c.leader.id; };
  const wait = (come, what, ms = 400) => must(c.until(come, ms), what), chain = (p, ids) => [...ids].sort((a, b) => a - b).map((id) => brick(p, id));
  return { c, steps, step, guest, book, brick, cut, votes, elect, wait, chain, clocks: () => Math.min(...c.up.map((s) => s.clock)) };
}

/* v0: the clocks choose a leader, and nobody else knows what it knows */
function v0(seed) {
  const { c, steps, step, guest, book, brick, votes, clocks, elect, wait } = tale(0, seed), ana = guest('Ana', 7); c.pass(30);
  step('Ana wants seat 7. Five servers could write that down, but **none of them is in charge.**', null, { clocks: true });
  wait(() => clocks() < 20, 'no clock runs down');
  step('Every server has a clock that runs down, and **each clock is set to another time.**', ['v0-tick', 'n.clock--', 'n.clock--'], { sound: 'soft', clocks: true });
  wait(() => candidate(c), 'nobody asks'); const a = candidate(c).id, A = NAMES[a];
  step(`The clock of ${A} runs out first. ${A} starts **term 1** and votes for itself.`, ['v0-elect', 'n.votedFor = n.ID', 'n.votedFor = n.ID'], { key: true, keep: true });
  step(`${A} asks all the others: **may I lead?**`, ['v0-elect', 'n.sendAll(', 'RequestVote'], { letters: [ASKS], sound: 'soft' });
  wait(() => c.up.every((s) => s.votedFor === a), 'somebody does not vote');
  step('Each of them has one vote in a term, and gives it to **the first one who asks.**', ['v0-vote', 'n.votedFor = m.From', 'n.votedFor = m.From'], { letters: [VOTE], tags: votes(a), sound: 'soft' });
  must(elect() === a, 'another leader');
  step(`Three votes of five are enough. **${A} leads.**`, ['v0-count', 'n.role = Leader', 'n.role = Leader'], { key: true, sound: 'yes' });
  c.pass(70);
  step(`As long as ${A} is there it says so every 50 ms, and **all clocks are wound up again.**`, ['v0-tick', 'n.heartbeat()', 'n.heartbeat()'], { lead: [APPEND], sound: 'soft' });
  const r = book(ana, a), answer = r.answer; r.answer = null;
  step(`Now Ana asks ${A}. ${A} writes her booking into its list.`, ['v0-command', 'e := n.write(m)', 'n.write(m)']);
  r.answer = answer; c.pass(3);
  step(`And ${A} says OK at once. **That was quick.**`, ['v0-command', 'n.answer(e, value)', 'n.answer(e, value)'], { key: true, sound: 'yes' });
  c.stop(a);
  step(`Somebody pulls the plug of ${A} by mistake. Its list was only **in its memory.**`, null, { key: true, sound: 'off', crash: true, jolt: .6 });
  wait(() => clocks() < 14, 'no clock runs down');
  step('The others hear nothing any more. Nobody winds up their clocks.', ['v0-tick', 'n.clock--', 'n.clock--'], { sound: 'soft' });
  const b = elect(1), B = NAMES[b];
  step(`The clock of ${B} was the shortest. It gets the votes of the others and leads in **term 2.**`, ['v0-count', 'len(n.votes) > n.Nodes/2', 'n.Nodes/2'], { lead: [ASKS], letters: [VOTE], tags: votes(b), sound: 'yes' });
  c.pass(60); const ben = guest('Ben', 7, 1), r2 = book(ben, b); if (r2.answer.value === 'Ben') ana.bad = 'OK?';
  step(`OK. ${B} has never heard of Ana, so **seat 7 is sold twice.**`, ['v0-command', 'value := n.data.Do(e.Cmd)', 'n.data.Do(e.Cmd)'], { key: true, sound: 'no', mark: [brick(ben, b), 'Ana has seat 7 too', 'bad'], ask: { text: `Now Ben wants seat 7 too, and asks ${B}. **What does he hear?**`, options: [['OK, it is yours', 'Ben'], ['No, Ana has it', 'Ana'], ['No answer', '']], truth: r2.answer.value } });
  return { who: [a, b], steps, end: { say: '<b>Two people hold seat 7.</b> A leader is not enough. The others have to know what it knows.', go: 'Next: v1, most have it', bad: true } };
}

/* v1: OK means that three of five have it. Two servers that miss a booking try to lead, and cannot */
function v1(seed) {
  const { c, steps, step, guest, book, brick, votes, elect, wait, chain } = tale(1, seed), b = elect(), B = NAMES[b], near = c.others(b).slice(0, 2), far = c.others(b).slice(-2), F = and(far), ana = guest('Ana', 7); c.pass(100); const r = book(ana, b), t = c.now, L = c.servers[b];
  step(`Ana wants seat 7 again. ${B} writes it down, **but it does not say OK yet.**`, ['v1-command', 'n.write(m)', 'n.write(m)']);
  wait(() => c.up.every((s) => s.last() === 2), 'a copy is missing');
  step('First it sends a copy to all the others.', ['v1-command', 'n.sendLog(p)', 'n.sendLog(p)'], { keep: true });
  wait(() => L.copies(2) === 2, 'no answer'); const one = c.others(b).find((p) => L.match[p] >= 2);
  step(`${NAMES[one]} has it, and says so. That makes **two copies** of five.`, ['v1-append', 'n.accept(m.From, at)', 'n.accept(m.From, at)'], { lead: [APPENDED], pick: (f) => f.from === one && f.index === 2, count: [brick(ana, b), '2 of 5'], chain: chain(ana, [b, one]), keep: true });
  wait(() => r.answer?.yes, 'no OK'); const two = c.others(b).find((p) => p !== one && L.match[p] >= 2);
  step(`${NAMES[two]} has it too: **three of five.** Now it is safe, and Ana hears OK.`, ['v1-safe', 'return copies > n.Nodes/2', 'copies > n.Nodes/2'], { lead: [APPENDED], pick: (f) => f.from === two && f.index === 2, count: [brick(ana, b), '3 of 5'], chain: chain(ana, [b, one, two]), key: true, sound: 'yes' });
  c.pass(70 - (c.now - t)); must(c.up.every((s) => s.committed === 2), 'somebody does not know');
  step(`With its next message ${B} tells the others, **and the whole row turns to stone.**`, ['v1-append', 'n.commit(min(m.Commit, at))', 'n.commit(min(m.Commit, at))'], { lead: [APPEND], pick: (f) => !f.lost, sound: 'soft' });
  wait(() => L.clock === 50, 'no heartbeat', 60); c.step(); far.forEach((x) => c.cut(b, x)); const ben = guest('Ben', 4), r2 = book(ben, b); far.forEach((x) => c.join(b, x)); wait(() => near.every((x) => c.servers[x].last() === 3), 'a copy is missing');
  step(`Ben books seat 4. The copies for ${F} **get lost on the way.**`, ['v1-command', 'n.sendLog(p)', 'n.sendLog(p)'], { letters: [APPEND], pick: (f) => f.lost && f.entries?.length, sound: 'no', keep: true });
  wait(() => r2.answer?.yes, 'no OK', 45); must(far.every((x) => c.servers[x].last() === 2), 'the copies were not lost');
  step(`${and([b, ...near].sort())} have it. That is enough, so **Ben hears OK.**`, ['v1-safe', 'return copies > n.Nodes/2', 'copies > n.Nodes/2'], { lead: [APPENDED], pick: (f) => near.includes(f.from) && f.index === 3, chain: chain(ben, [b, ...near]), count: [brick(ben, b), '3 of 5'], key: true, sound: 'yes' });
  c.stop(b);
  step(`${B} falls over, before it could send them again. **${F} have never heard of Ben.**`, null, { key: true, sound: 'off', crash: true, jolt: .6 });
  wait(() => candidate(c), 'nobody asks'); const d = candidate(c).id, D = NAMES[d], term = candidate(c).term; must(far.includes(d), 'another one asks first'); c.pass(45); must(c.servers[d].votes.size === 2, 'other votes');
  step(`No. ${and(near)} know more than ${D}, **so they refuse.** Two votes of five are not enough.`, ['v1-vote', 'n.knowsEnough(m) &&', 'n.knowsEnough(m)'], { lead: [ASKS], letters: [VOTE], tags: votes(d, near), key: true, sound: 'hit', ask: { text: `The clock of ${D} runs out first, and ${D} asks for votes. It has never heard of Ben. **Can it become the leader?**`, options: [['Yes, and seat 4 is lost', true], ['No', false]], truth: c.leader?.id === d } });
  step('Three have the booking, and a leader needs three votes. **Two groups of three out of five always share a server.**', ['v1-vote', 'n.knowsEnough(m) &&', 'n.knowsEnough(m)'], { zones: [[1, 3, 'have the booking', 0], [3, 5, 'could vote for D', 3]], tags: { [d]: null }, focus: 3, sound: 'soft' });
  const e = elect(term), E = NAMES[e]; must(near.includes(e), 'another leader');
  step(`Then the clock of ${E} runs out. ${E} knows as much as anybody, **so all the others vote for it.**`, ['v1-vote', '(n.votedFor == Nobody', 'n.votedFor == Nobody'], { lead: [ASKS], letters: [VOTE], pick: (f) => f.term > term, tags: votes(e), key: true, sound: 'yes' });
  wait(() => c.up.every((s) => s.last() === c.leader.last()), 'a copy is missing');
  step(`${E} finds out where the lists of ${F} end, **and sends what is missing.**`, ['v1-check', 'n.reject(m.From', 'n.reject'], { lead: [APPENDED], pick: (f) => !f.yes, keep: true });
  wait(() => c.up.every((s) => s.committed === c.leader.last()), 'not everything is safe');
  step(`Its first entry is on most servers now, so everything below is safe too. **Both OKs were true.**`, ['v1-append', 'n.commit(min(m.Commit, at))', 'n.commit(min(m.Commit, at))'], { lead: [APPENDED], pick: (f) => f.yes && f.index === c.leader.last(), sound: 'yes' });
  c.stopAll();
  step('Then the power fails **in the whole building.**', null, { key: true, sound: 'off', crash: true, jolt: 1 });
  c.startAll(); c.pass(25); for (const p of [ana, ben]) p.bad = 'OK?';
  step('It comes back, and five servers begin with nothing. **All five copies were only in memory.**', null, { sound: 'no', key: true, clocks: true });
  return { who: [b, one, two, d, e], steps, end: { say: '<b>Every booking is gone.</b> Five copies are not enough when all of them are in memory.', go: 'Next: v2, on the disk', bad: true } };
}

/* v2: a disk under every list. The power fails and nothing is lost. Then the network breaks, and two servers lead at once */
function v2(seed) {
  const { c, steps, step, guest, book, brick, cut, votes, elect, wait, chain } = tale(2, seed), b = elect(), B = NAMES[b], ana = guest('Ana', 7), ben = guest('Ben', 4); c.pass(90); book(ana, b); c.pass(60); book(ben, b); c.pass(110); const cem = guest('Cem', 9), r = book(cem, b);
  step('The same five servers, but now **every list stands on a disk.** Cem wants seat 9.', ['v2-save', 'n.Disk.Save(', 'n.Disk.Save']);
  wait(() => c.up.every((s) => s.last() === 4), 'a copy is missing');
  step('Each server writes the entry to its disk first. **Only then it says: I have it.**', ['v2-append', 'n.save()', 'n.save()'], { keep: true });
  wait(() => r.answer?.yes, 'no OK'); const three = [b, ...c.others(b).filter((p) => c.servers[b].match[p] >= 4)]; must(three.length === 3, 'not three');
  step('Three of five: Cem hears OK.', ['v2-safe', 'return copies > n.Nodes/2', 'copies > n.Nodes/2'], { lead: [APPENDED], pick: (f) => three.includes(f.from) && f.index === 4, chain: chain(cem, three), key: true, sound: 'yes' });
  c.pass(80); must(c.up.every((s) => s.committed === 4), 'somebody does not know'); c.stopAll();
  step('The power fails in the whole building. **But look at the lists.**', null, { key: true, sound: 'off', jolt: 1 });
  c.startAll(); c.pass(20);
  step('It comes back. Every server reads its disk: **its term, its vote and its list.**', ['v2-new', 'saved := c.Disk.Load()', 'c.Disk.Load()'], { sound: 'ride' });
  const x = elect(1), X = NAMES[x];
  step(`They know what they wrote, but nobody knows what was safe. **First they need a leader: ${X}.**`, ['v2-vote', 'n.votedFor = m.From', 'n.votedFor = m.From'], { lead: [ASKS], letters: [VOTE], tags: votes(x) });
  wait(() => c.up.every((s) => s.committed === 5), 'not everything is safe');
  step(`The first entry of ${X} is on three disks, so it is safe, **and so is everything below it.**`, ['v2-safe', 'n.termAt(i) == n.term', 'n.termAt(i) == n.term'], { key: true, sound: 'yes' });
  const y = 3 - x; must(x < 3, 'the leader is not at the edge'); ana.gone = ben.gone = true; const dee = guest('Dee', 2), eli = guest('Eli', 2, 1); cut([x, y]);
  step('Now the cable breaks: **two servers here, three servers there.** Dee and Eli both want seat 2.', null, { key: true, sound: 'off', jolt: .8 });
  const lost = book(dee, x); wait(() => c.servers[y].last() === 6, 'no copy');
  step(`${X} still leads on its side. Dee asks ${X}, and the entry gets **two copies.**`, ['v2-safe', 'copies++', 'copies++'], { chain: chain(dee, [x, y]), count: [brick(dee, x), '2 of 5', 'plain'] });
  const z = elect(2), Z = NAMES[z];
  step(`The other three hear nothing any more. They choose a leader of their own: **${Z}, in term 3.**`, ['v2-vote', 'n.knowsEnough(m) &&', 'n.knowsEnough(m)'], { lead: [ASKS], letters: [VOTE], pick: (f) => !f.lost, tags: votes(z), sound: 'yes' });
  c.pass(30); const got = book(eli, z); wait(() => got.answer?.yes, 'no OK'); c.pass(200); const ok = [lost, got].map((q) => (q.answer?.yes ? 1 : 0)).join('');
  step('Only Eli. **Three copies are enough, and two are not.** Dee waits, but nobody lies to her.', ['v2-safe', 'return copies > n.Nodes/2', 'copies > n.Nodes/2'], { chain: chain(eli, c.ids.filter((i) => i !== x && i !== y)), key: true, sound: 'hit', ask: { text: `Two leaders at the same time. Dee has asked ${X}, and Eli asks ${Z}, for the same seat. **Who hears OK?**`, options: [['Both of them', '11'], ['Only Eli', '01'], ['Nobody', '00']], truth: ok } });
  const old = [brick(dee, x), brick(dee, y)]; cut(null);  wait(() => c.servers[x].term === 3, 'it does not step down'); must([x, y].every((i) => c.servers[i].log.some((e) => e.id === lost.id)), 'the entry is gone already');
  step(`The cable is repaired. ${X} hears of term 3 **and steps down.**`, null, { letters: [APPEND], pick: (f) => f.to === x && !f.lost, sound: 'step' });
  wait(() => c.up.every((s) => s.last() === c.leader.last() && s.committed === s.last()), 'a copy is missing'); dee.note = 'ask again';
  step('The entry of Dee was never safe. It breaks, **and the list of the three takes its place.**', ['v2-append', 'n.log = append(n.log[:at], e)', 'append(n.log[:at], e)'], { crash: old, key: true, sound: 'hit' });
  dee.gone = cem.gone = true; const w = c.ids.filter((i) => i !== z).at(-1), W = NAMES[w]; c.stop(w); const more = [['Fay', 11], ['Gus', 5], ['Hal', 8], ['Ida', 12]].map(([n, s]) => { const p = guest(n, s); book(p, z); wait(() => p.r.answer?.yes, 'no OK'); return p; }); c.pass(60); eli.gone = true;
  step(`${W} is switched off for a while, and **the others go on.**`, null, { sound: 'off' });
  c.start(w); wait(() => c.servers[w].last() === c.leader.last(), 'it does not catch up', 900);
  step(`${W} is back. It needs all ${more.length} entries that it missed, **one after the other.**`, ['v2-append', 'at++', 'at++'], { sound: 'ride' });
  return { who: [b, x, y, z, w], steps, end: { say: '<b>Every OK was true.</b> But the lists only grow, and a server that was away for a year needs a whole year of bookings.', go: 'Next: v3, snapshots' } };
}

/* v3: old entries melt into one block, the seat plan. A server that was away gets the block */
function v3(seed) {
  const { c, steps, step, guest, book, wait, elect } = tale(3, seed), b = elect(), B = NAMES[b]; c.pass(90); for (const [n, s] of [['Ana', 7], ['Ben', 4], ['Cem', 9]]) { book(guest(n, s), b); c.pass(60); } const L = c.servers[b], dee = guest('Dee', 2), r = book(dee, b);
  wait(() => c.up.every((s) => s.last() === 5), 'a copy is missing');
  step('Every booking makes five lists longer. Dee takes seat 2, **and that is entry number 5.**', ['v3-commit', 'n.slot(n.committed) >= n.SnapshotEvery', 'n.SnapshotEvery'], { first: 1, keep: true });
  wait(() => r.answer?.yes, 'no OK'); must(L.snapshot.index === 5, 'no snapshot');
  step(`Five entries are safe. ${B} melts them **into one block: a plan of all seats.**`, ['v3-commit', 'n.takeSnapshot()', 'n.takeSnapshot()'], { first: 1, key: true, sound: 'yes', lead: [APPENDED], pick: (f) => L.match[f.from] >= 5 && f.index === 5 });
  wait(() => c.up.every((s) => s.snapshot.index === 5), 'no snapshot');
  step('The others do the same. **Dark seats are taken.** Who booked first, and when, does not matter any more.', ['v3-take', 'Data:', 'n.data.Copy()'], { first: 1, sound: 'hit' });
  const w = c.others(b).at(-1), W = NAMES[w]; c.stop(w); for (const [n, s, cmd] of [['Fay', 11], ['Gus', 5], ['Ana', 7, 'DEL 7'], ['Hal', 8]]) { const p = cmd ? { name: n, seat: s } : guest(n, s); book(p, b, cmd); wait(() => p.r.answer?.yes, 'no OK'); c.pass(12); } c.pass(55);
  step(`${W} is switched off, and the others go on: three bookings, and **Ana gives seat 7 back.**`, ['v3-commit', 'n.slot(n.committed) >= n.SnapshotEvery', 'n.slot(n.committed)'], { first: 4, sound: 'off' });
  const ida = guest('Ida', 12); book(ida, b); wait(() => c.up.every((s) => s.snapshot.index === 10), 'no second snapshot'); const taken = L.snapshot.data.size;
  step(`Entry 10 is safe, and they melt again. **Ten entries, but only ${taken} dark seats.**`, ['v3-take', 'Data:', 'n.data.Copy()'], { first: 4, key: true, sound: 'hit' });
  let kind = null; const post = c.onsend; c.start(w); c.onsend = (f) => { post(f); if (f.to === w && f.from === b) kind ??= f.kind; }; must(L.next[w] === 6, 'another place'); c.step();
  step(`${W} is back. ${B} remembers where its list ended: **the next one it needs is number ${L.next[w]}.**`, ['v3-send', 'prev := n.next[p] - 1', 'n.next[p]'], { first: 4, mark: [`p5@${w}`, `needs ${L.next[w]}`, 'gold'] });
  wait(() => c.servers[w].snapshot.index === 10, 'no plan', 90);
  step('Its whole seat plan, **in one message.** The old block goes, and the new one is what all ten entries have led to.', ['v3-send', 'InstallSnapshot,', 'InstallSnapshot'], { first: 4, key: true, sound: 'yes', ask: { text: `${W} needs entry 6, **but nobody has entry 6 any more.** What does ${B} send?`, options: [['Its whole seat plan', INSTALL], ['Entry 6, from its disk', APPEND], ['Nothing', null]], truth: kind } });
  const jon = guest('Jon', 1); book(jon, b); wait(() => c.up.every((s) => s.last() === 11 && s.committed === 11), 'a copy is missing');
  step('From here on it goes as before: a copy for everybody, three of five, OK. **All five agree again.**', ['v3-on', 'n.accept(m.From, s.Index)', 'n.accept'], { sound: 'yes' });
  return { who: [b, w], steps, end: { say: '<b>Every OK was true, and no list gets long.</b> A leader, a majority, a disk and a snapshot: that is Raft.', go: null } };
}
export const stories = [v0, v1, v2, v3];
