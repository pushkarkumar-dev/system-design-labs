/* The five servers under traffic, for "Break it" and the missions. One millisecond of the cluster takes 25 of the visitor;
   while everybody waits for a new leader it goes faster. The servers are real (raft.js): who leads after a crash and which
   bookings are gone is counted, not assumed. A broken promise is somebody who heard OK, and whose booking the leader of now
   does not have. */
import { ASKS, CANDIDATE, Cluster, LEADER, VOTE } from './raft.js';
import { NAMES, SEATS, lastOf, list, picture } from './picture.js';

export const SLOW = 25;
const GIVE_UP = 1800, REMEMBER = 10, FULL = 15, HOUSE = [5, 5, 7, 7];       // ms until nobody expects a leader any more, seconds a result stays, seats that are taken before some come back, rows
const PEOPLE = 'Ana Ben Cem Dee Eli Fay Gus Hal Ida Jon Kim Leo Mia Ned Ola Pia Rob Sue Tim Uma Val Wes Yan Zoe'.split(' ');
const some = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`, and = (ids) => { const l = ids.map((i) => NAMES[i]); return l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`; }, mean = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0);

/* how: what a mission changed in the code (see Cluster). same: the machine before the version switch was moved */
export function createLive({ version = 1, rate = 20, delay = 10, loss = 0, how = {}, same = null, random = Math.random } = {}) {
  const c = new Cluster(version, { seed: Math.floor(random() * 2 ** 31), perMessage: 2, snapshotEvery: 5, how }), live = { version, rate, delay, loss, cluster: c, result: null };
  let people = [], turn = 0, next = 0, part = 0, pace = 1, waits = [], events = [], islands = null, trial = null, asked = null, shown = 0, crowned = 0, angry = [], home = null; const lost = new Set();

  /* ---------- who is there ---------- */
  const side = (id) => (islands ? islands.findIndex((l) => l.includes(id)) : 0), near = (id) => c.up.filter((s) => side(s.id) === side(id)), newest = (l) => l.filter((s) => s.role === LEADER).reduce((a, b) => (a && a.term > b.term ? a : b), null);
  const here = (n) => newest(c.up.filter((s) => side(s.id) === n)), main = () => newest(c.up.filter((s) => near(s.id).length > c.n / 2));       // the leader on one side, and the one that has a majority
  const settled = (s) => (version ? s.termAt(s.committed) === s.term : c.now - s.since > 30), off = () => c.ids.filter((id) => !c.servers[id]);

  /* ---------- customers: they ask the leader on their side, wait, and ask again when they hear nothing ---------- */
  /* which seat? One that is free in the list of the leader, also in the part that is not safe yet. When the hall is full, somebody gives a seat back */
  function want(p, l) {
    if (p.cmd) return; const asked = new Set(people.filter((q) => q !== p && !q.ok).map((q) => q.seat)), sold = new Set(l.data.keys()); for (const e of l.log) { const [what, seat] = e.cmd.split(' '); if (what === 'TAKE') sold.add(seat); if (what === 'DEL') sold.delete(seat); }
    const back = sold.size >= FULL && random() < .7 && [...sold].find((x) => !asked.has(x)); if (back) { p.seat = back; p.cmd = `DEL ${back}`; return; }
    p.seat = '1'; for (let i = 1; i <= SEATS; i++) { const x = String((i * 7) % 25); if (!sold.has(x) && !asked.has(x)) { p.seat = x; break; } } p.cmd = `TAKE ${p.seat} ${p.name}`;
  }
  /* two of three go to the side that has a majority. Nobody stands in a line of more than a few */
  function come() { const small = islands ? +(islands[1].length < islands[0].length) : 0, full = (n) => people.filter((p) => !p.ok && p.side === n).length >= (here(n) && !(islands && n === small) ? 4 : 2); let n = islands && turn % 3 ? 1 - small : small; if (full(n) && islands) n = 1 - n; if (full(n)) return; people.push({ k: `c${turn}`, name: PEOPLE[turn % PEOPLE.length], side: n, since: c.now, tried: -99 }); turn++; }
  function serve() {
    for (const p of people) {
      if (p.ok) continue; const r = p.r; if (r?.answer?.yes && p.cmd.startsWith('TAKE') && r.answer.value !== p.name) { p.r = p.cmd = null; continue; } if (r?.answer?.yes) { p.ok = true; waits.push(c.now - p.since); if (waits.length > 12) waits.shift(); events.push(['soft', .3]); continue; }
      if (r && (!r.waits || (c.now - p.tried > 90 && here(p.side)?.id !== r.to))) p.r = null; if (p.r || c.now - p.tried < 25) continue; const l = here(p.side); if (!l) continue; want(p, l); p.tried = c.now; p.r = c.ask(l.id, p.cmd);
    }
    if (people.length > 40) people = people.filter((p, i) => !p.ok || i > people.length - 20);
  }

  /* ---------- breaking it. A trial goes on until there is a leader again that knows what is safe ---------- */
  const promised = () => c.requests.filter((r) => r.answer?.yes && !lost.has(r.id)).map((r) => r.id), ready = (term) => { const l = main(); return l && l.term > term && settled(l) && c.now - l.since > 45; }, cut = (l) => { islands = l; c.split(l[0]); }, heal = () => { islands = null; c.heal(); for (const p of people) p.side = 0; };
  function begin(harm, l, act) { trial = { harm, from: l?.id, term: Math.max(...c.up.map((s) => s.term), 0), since: c.now, mark: c.now, age: 0, phase: 'first', fresh: true, before: promised() }; live.result = asked = null; angry = []; act(trial); }
  function finish(stuck = false) {
    const l = main(), gone = l && !stuck ? c.missing(l).filter((r) => !lost.has(r.id)) : [], t = trial || { harm: null, before: promised() }; for (const r of gone) lost.add(r.id); if (stuck && islands) heal();
    live.result = { harm: t.harm, broken: gone.length, promised: t.before.length, all: gone.length > 0 && t.before.every((id) => lost.has(id)), lead: l?.id, from: t.from, alone: t.alone, stuck, few: c.up.length <= c.n / 2, right: undefined }; if (t.guess !== undefined) { const ok = t.guess === (!gone.length ? 0 : live.result.all ? 2 : 1); asked = ok ? 'Right.' : 'Not this time.'; }
    angry = gone.slice(-5).map((r, i) => ({ k: `x${r.id}`, name: r.cmd.split(' ')[2] || people.find((p) => p.r?.id === r.id)?.name || '', side: 1, step: i, say: ['OK?', 'bad'] })); people = people.filter((p) => !p.r || !lost.has(p.r.id)); shown = 0; trial = null; events.push(['result', live.result]);
  }
  live.leader = () => { const l = main(); begin('leader', l, () => { if (l) { c.stop(l.id); home = l.id; events.push(['off']); } }); if (!l) finish(true); };
  live.plug = () => begin('plug', main(), () => { c.stopAll(); if (islands) heal(); events.push(['off']); });
  /* the leader and one more server on the small side */
  live.split = () => { if (off().length) c.startAll(); const l = main(); if (!l) { begin('split', l, () => {}); return finish(true); } begin('split', l, () => { const id = l.id, two = id < 3 ? [1, 2] : id > 3 ? [4, 5] : [3, 4], rest = c.ids.filter((i) => !two.includes(i)); cut(id > 2 && id !== 3 ? [rest, two] : [two, rest]); events.push(['off']); }); };
  /* one server that does not lead. It hears nobody, so it tries to lead, again and again. It comes back at the moment in which it asks */
  live.alone = () => { if (off().length) c.startAll(); const l = main(); if (!l) { begin('alone', l, () => {}); return finish(true); } begin('alone', l, (t) => { const w = l.id === 5 ? 1 : 5, rest = c.ids.filter((i) => i !== w); t.alone = w; cut(w === 1 ? [[w], rest] : [rest, [w]]); events.push(['off']); }); };
  const mend = () => { heal(); trial.phase = 'joined'; trial.age = 0; trial.mark = c.now; if (trial.alone) trial.term = c.servers[trial.alone].term; events.push(['ride']); }, news = (n) => people.filter((p) => p.ok && p.r.at > trial.since).length >= n;
  function proceed() {
    const t = trial; if (c.now - t.mark > GIVE_UP) return finish(true);
    if (t.harm === 'plug') {
      /* the servers start one after the other. The one that led is the last, when the others have a leader already: the hardest case for the rest */
      if (t.phase === 'first') { if (t.age < 1.6) return; t.phase = 'joined'; t.since = t.mark = c.now; t.term = 0; t.line = c.ids.filter((id) => id !== t.from).sort(() => random() - .5); if (t.from) t.line.push(t.from); }
      if (t.line.length && c.now >= t.mark + 45 * (c.n - t.line.length) && (t.line.length > 1 || newest(c.up) || c.now > t.mark + 900)) { const id = t.line.shift(); c.start(id); if (!newest(c.up)) t.term = Math.max(t.term, c.servers[id].term); events.push(['step', .3]); } if (!t.line.length && ready(t.term)) finish(); return;
    }
    if (t.harm === 'leader') { if (ready(t.term)) finish(); else if (c.up.length <= c.n / 2 && c.now - t.since > 500) finish(true); return; }
    if (t.harm === 'split') { if (t.phase === 'first' && ready(t.term) && news(2)) { t.phase = 'two'; t.age = 0; t.mark = c.now; } if (t.phase === 'two' && t.age > 7) mend(); if (t.phase === 'joined') { const l = main(); if (l && settled(l) && c.up.every((s) => s.term === l.term && (s === l || s.role !== LEADER)) && c.now - t.mark > 90 && (!version || c.up.every((s) => s.termAt(s.last()) === l.termAt(s.last())))) finish(); } return; }
    const w = c.servers[t.alone]; if (t.phase === 'first') { if (w.term > t.term + 1 && news(2) && w.clock < 4) mend(); } else if (ready(t.term)) finish();
  }

  function step() {
    c.step(); if (c.now >= next && (!trial || trial.phase !== 'first' || trial.harm === 'split' || trial.harm === 'alone')) { next = c.now + Math.max(4, (.4 + 1.2 * random()) * 1000 / live.rate); come(); } serve();
    const l = main(); if (l && l.term !== crowned) { crowned = l.term; events.push(['step', .5]); } if (trial) proceed(); else if (l && c.now % 10 === 0 && settled(l) && c.missing(l).some((r) => !lost.has(r.id))) finish();
  }

  /* ---------- the clock: dt is seconds of the visitor ---------- */
  live.tick = (dt) => {
    if (trial?.phase === 'ask') return; if (trial) trial.age += dt; shown += dt; if (live.result && shown > REMEMBER) { live.result = null; angry = []; } if (home && !trial && shown > REMEMBER) { c.start(home); home = null; }
    const voting = c.flying.some((f) => (f.kind === ASKS || f.kind === VOTE) && !f.cut), to = trial?.harm === 'alone' && trial.phase === 'first' ? 1.8 : !main() && !voting && c.up.length ? 2.4 : 1; pace += (to - pace) * Math.min(1, dt * 6);
    part += dt * 1000 / SLOW * pace; while (part >= 1) { part -= 1; step(); if (trial?.phase === 'ask') break; }
  };
  live.events = () => { const l = events; events = []; return l; };
  live.changed = (id) => { if (id === 'delay' || id === 'loss') { c[id] = live[id]; c.jitter = Math.min(10, live.delay); } };
  Object.defineProperties(live, { busy: { get: () => !!trial }, waiting: { get: () => people.filter((p) => !p.ok).length }, oks: { get: () => c.requests.filter((r) => r.answer?.yes).length }, trial: { get: () => trial } });
  /* a server can be switched off and on by hand, and the cable joined */
  live.can = (what) => (what === 'join' ? trial?.phase === 'two' : /^s\d$/.test(what) && (!trial || (!c.servers[what[1]] && trial.harm !== 'plug')));
  live.press = (what) => { if (what === 'join') return mend(); const id = +what[1]; if (!c.servers[id]) { c.start(id); if (home === id) home = null; events.push(['ride']); } else if (main()?.id === id) live.leader(); else { c.stop(id); events.push(['off']); } };
  /* [what stands there, is it bad], in the order of lab.meters */
  live.meters = () => { const n = live.waiting, w = mean(waits), l = main() || c.up.reduce((a, b) => (a && a.last() > b.last() ? a : b), null); return [[String(n), n > 3], [!waits.length ? 'none yet' : w < 1 ? 'none' : `${Math.round(w)} ms`, w > 120], [l ? String(l.log.length - 1 + (l.snapshot.index ? 1 : 0)) : 'all off', !!l && l.log.length > 40]]; };

  /* ---------- the picture ---------- */
  live.view = (room) => {
    const rows = HOUSE[version], tops = [0, 1].map((n) => Math.max(0, ...c.ids.filter((id) => side(id) === n).map((id) => lastOf(c, id)))), line = [0, 0], show = [];
    const used = new Set(), first = (p) => (p.ok ? 1 : 0); for (const p of [...people].sort((a, b) => first(a) - first(b))) {
      let row = p.ok ? c.confirmed.get(p.r.id) : 0; if (!p.ok && p.r) for (const s of [here(p.side), ...c.up.filter((s) => side(s.id) === p.side)]) { const i = s ? s.log.findIndex((e, j) => j && e.id === p.r.id) : -1; if (i > 0) { row = s.snapshot.index + i; break; } } if (!row) { if (line[p.side] > 1) continue; row = tops[p.side] + ++line[p.side]; }
      if (used.has(`${p.side} ${row}`)) continue; used.add(`${p.side} ${row}`);       // whoever has a brick there stands there
      show.push({ k: p.k, name: p.name, side: p.side, row, say: p.ok ? ['OK', 'plain'] : p.cmd?.startsWith('DEL') ? [`${p.seat} back`, 'dark', p.seat] : p.seat ? [`seat ${p.seat}?`, 'dark', `${p.seat}?`] : ['waits', 'dark', '...'] });
    }
    const top = Math.max(...tops, 1), low = Math.max(1, top - rows + 2);
    return picture(c, room, { quick: true, rows, islands, part, people: [...show, ...angry.map((p) => ({ ...p, row: low + p.step * (room.narrow ? 2 : 1) }))], join: trial?.phase === 'two' });
  };

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const is = (text, ...acts) => ({ text, acts }), t = trial, l = main(), who = l && NAMES[l.id], all = c.up.filter((s) => s.role === CANDIDATE && side(s.id) === (islands ? islands.findIndex((x) => x.length > 2) : 0)), asks = all[0];
    if (t) {
      const F = NAMES[t.from], n = t.before.length;
      if (t.fresh) { t.fresh = false; if (guessing && !task && n) { t.was = t.phase; t.phase = 'ask'; } }
      if (t.phase === 'ask') { const say = (i) => () => { t.guess = i; t.phase = t.was; }; return { text: `${{ leader: `${F} is off, and ${some(n, 'person', 'people')} heard OK from it.`, plug: `The power is gone in the whole building. ${some(n, 'person', 'people')} heard OK.`, split: `The cable is cut, and ${F} leads only two servers now. ${some(n, 'person', 'people')} heard OK.`, alone: `${NAMES[t.alone]} is cut off, and comes back later. ${some(n, 'person', 'people')} heard OK.` }[t.harm]} **How many of them lose their seat?**`, ask: true, acts: [['Nobody', say(0)], ['Some', say(1)], ['Everybody', say(2)]] }; }
      if (all.length > 1 && t.harm !== 'alone') return is(`${and(all.map((s) => s.id))} ask at the same moment, **so nobody gets three votes.** They wait, each for another time, and try again.`);
      if (asks && t.harm !== 'alone') return is(`The clock of ${NAMES[asks.id]} ran out first. **It asks the others for their votes, in term ${asks.term}.**`);
      if (t.harm === 'plug') return is(t.phase === 'first' ? `All five are dark.${version > 1 ? ' **But the lists are still there.**' : ''}` : l ? `${who} leads now. **Is everything still there?**` : `The power is back${t.from ? `, and ${F} is the last one to start` : ''}. ${version > 1 ? 'Every server reads its disk. ' : ''}**Whose clock runs out first?**`);
      if (t.harm === 'leader') return is(l ? `${who} has got the votes. **It leads in term ${l.term}.**` : `${F} is off. The others hear nothing any more, **and their clocks run down.**`);
      if (t.harm === 'split') return t.phase === 'joined' ? is(`The cable is whole again. ${F} hears of a newer term **and steps down.**`) : t.phase === 'two' ? is(version ? `Two leaders. ${F} finds only two copies, so nobody there hears OK. **${who} finds three.**` : `Two leaders, **and both of them say OK.** They don't know of each other.`, ['Repair the cable', mend]) : is(l && l.term > t.term ? `The three have a leader of their own now: **${who}, in term ${l.term}.**` : `${F} still leads, but only two servers. The three others hear nothing, **and their clocks run down.**`);
      const W = NAMES[t.alone]; const at = c.servers[t.alone].term; return t.phase === 'first' ? is(at > t.term ? `${W} hears nobody, so it wants to lead. It asks again and again, **each time in a new term: ${at}.**` : `${W} hears nobody any more, **and its clock runs down.** The four others go on.`) : is(`${W} is back, and asks for votes in term ${at}. ${l ? `**${who} leads now.**` : '**Nobody has heard of a term that new.**'}`);
    }
    if (live.result) { const v = verdict(live.result, version, how), back = home && !c.servers[home] ? [[`Switch ${NAMES[home]} on again`, () => live.press(`s${home}`)]] : []; return { text: (asked ? `**${asked}** ` : '') + v.text, bad: v.bad, acts: [...(v.go && !task ? [[`Try v${v.go}`, () => to(v.go)]] : []), ...back] }; }
    const dark = off(), on = dark.length ? [[dark.length > 1 ? 'Switch them on' : `Switch ${NAMES[dark[0]]} on`, () => { c.startAll(); home = null; events.push(['ride']); }]] : [];
    if (c.up.length <= c.n / 2) return is(`${c.up.length ? `Only ${and(c.up.map((s) => s.id))} ${c.up.length > 1 ? 'are' : 'is'} on.` : 'All five are off.'} **Nobody can get three votes,** so nobody hears OK.`, ...on);
    if (!l) return is(asks ? `The clock of ${NAMES[asks.id]} ran out. **It asks for votes in term ${asks.term}.**` : 'Nobody leads. The clocks run down, **and the first one to wake up asks for votes.**', ...on);
    if (dark.length) return is(`${and(dark)} ${dark.length > 1 ? 'are' : 'is'} off. ${c.up.length} of five are enough, **so the others go on.**`, ...on);
    if (task) return is(`${who} leads, and everybody hears OK. **Now make this cluster break a promise.**`);
    return is([`${who} writes down every booking and says OK at once. **Nobody else has a copy.**`, `${who} sends every booking to the others. **With three copies of five it says OK.**`, `The same as v1, but every list stands on a disk. **Press a server to switch it off.**`, 'Five safe entries melt into one seat plan, **so the lists stay short.** Press a server to switch it off.'][version]);
  };

  /* a leader and some bookings, so that it never begins empty: those of the machine before, or three of today. The dials count from then on */
  c.until(() => c.leader && settled(c.leader), 4000); const old = same ? same.book() : []; for (const b of old.length ? old : [[PEOPLE[0], '7'], [PEOPLE[1], '4'], [PEOPLE[2], '9']]) { const p = { k: `c${turn}`, name: b[0], seat: b[1], side: 0, since: c.now, tried: c.now, cmd: `TAKE ${b[1]} ${b[0]}` }; turn++; p.r = c.ask(c.leader.id, p.cmd); people.push(p); c.until(() => p.r.answer?.yes, 400); p.ok = true; }
  if (same) turn = Math.max(turn, same.turn); c.pass(70); live.changed('delay'); live.changed('loss'); next = c.now + 25; crowned = c.leader?.term ?? 0;
  live.book = () => { const l = main() || newest(c.up); return l ? [...l.data].slice(-4).map(([seat, name]) => [name, seat]) : []; }; Object.defineProperty(live, 'turn', { get: () => turn });
  return live;
}

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => (r.stuck ? ['stuck', false, 'Nobody could lead, so nobody heard OK'] : [String(r.broken), r.broken > 0, some(r.broken, 'broken promise')]);

/* what came out, in words: { text, bad, go } */
export function verdict(r, version) {
  const n = some(r.broken, 'broken promise'), L = NAMES[r.lead], F = NAMES[r.from], W = NAMES[r.alone];
  if (r.stuck) return { text: r.few ? '**Nobody can lead.** A leader needs three votes of five. Nobody hears OK, and no promise is broken.' : '**Still no leader.** The clocks run out before the votes are back. Nobody hears OK, and no promise is broken.' };
  if (r.broken) {
    if (!version) return { text: `**${n}.** ${{ leader: `Only ${F} had the list. ${L} leads now, and starts with an empty one.`, split: `Both leaders said OK. ${L} has the newer term, and has never heard of the bookings of ${F}.`, alone: `${W} came back in a newer term, so ${F} had to step down. ${L} leads now, with an empty list.`, plug: 'The list was only in the memory of one server.' }[r.harm] || `${L} leads now, and does not have the list.`}`, bad: true, go: 1 };
    if (version === 1 && (r.harm === 'plug' || !r.harm)) return { text: `**${n}.** ${r.harm ? 'Five copies, and all five were in memory.' : 'The copies were only in memory, and too many servers were off.'}`, bad: true, go: 2 };
    return { text: `**${n}.** ${L} leads now, and its list does not have them. **A list without an entry that was safe must never win.**`, bad: true };
  }
  return { text: `**No broken promise.** ${{
    leader: version ? `${L} got the votes because it had every booking that was safe.` : `Nobody had heard OK yet.`,
    split: version ? `${F} never found a third copy, so nobody on its side heard OK. Its entries are gone, and those people ask again.` : `${L} leads again.`,
    alone: version ? `${W} came back with a newer term, but with a short list. The others said no, and chose ${L}.` : `${L} was lucky: it leads again, and still has its list.`,
    plug: version > 1 ? 'Every server read its list from its disk, and the first entry of the new leader made it safe again.' : 'Nobody had heard OK yet.',
  }[r.harm] || 'Everything is still there.'}` };
}
