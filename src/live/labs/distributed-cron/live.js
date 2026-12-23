/* The same cron system under traffic: a report every minute, and five ways to disturb it. The clock runs 12 times faster than
   a real one, hurries to the moment that counts, goes slowly there, and stands still while the visitor guesses.
   Everything here happens in the seconds of cron.js; this file says when to disturb it, what that means, and what came of it. */
import { createCron } from './cron.js';
import { parse } from './when.js';
import { day, hm, hms, scene } from './picture.js';

const START = Date.UTC(2026, 0, 5, 8, 59, 45) / 1000, SPEED = 12, HURRY = 46, SLOW = 5, SHOWN = 5, HERE = 3, FAR = 6 * 3600, MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/* seconds before the report is due, and how long it takes */
const HARM = { kill: [5, 0], freeze: [1, 40], full: [8, 30], store: [8, 35], all: [5, 30] }, COUNT = ['None', 'One', 'Two', 'Three'], node = (i) => `Node ${i + 1}`;
const letters = (n) => (n === 0 ? 'No report' : n === 1 ? 'One letter' : `${n} letters`);
export const cell = (r) => [String(r.letters), r.letters !== 1, `${letters(r.letters)} for one report`];

export function createLive({ version, lease = 15, when = '* * * * *', how = {}, same = null, random = Math.random }) {
  const c = same?.cron ?? createCron({ version, lease, when, start: START - 180, how }); let acc = same?.acc ?? 0, v = same?.v ?? SPEED, jump = null, harm = null, last = null, lastFor = 0, events = [], wrong = '', guessing = false, playing = false, seen = same?.seen ?? 0, holder = c.store.holder, passed = null, clockwork = 0, again = 0;
  const ticks = same?.ticks ?? [], far = same?.far ?? new Set(), air = [], broken = [], known = new Set(); if (same) c.to(version);
  const grow = () => { while (ticks.length < 3 || ticks.at(-2) <= c.now + 1) { const from = ticks.at(-1) ?? c.now, t = c.when.next(Math.max(from, c.now)); if (t === null) return; if (t - from > FAR) far.add(t); ticks.push(t); } };
  if (!same) { ticks.push(...[-120, -60, 0].map((d) => START - 45 + d + 0)); while (c.now < START) c.step(); seen = c.inbox.letters.length + c.inbox.thrown.length; } grow();
  /* the pocket it is about: the next one, and for a while the one that was due last */
  let cur = same?.cur ?? ticks.findIndex((t) => t > c.now); const now = () => c.now + acc, tick = () => ticks[Math.min(cur, ticks.length - 1)], say = (what, x) => events.push(x === undefined ? [what] : [what, x]);

  /* ---------- the disasters ---------- */
  const due = (lead) => { grow(); let t = ticks.find((q) => q - lead - c.now > 2); if (t === undefined) t = c.when.next(ticks.at(-1)) ?? null; return t; };
  function blow(id) {
    if (harm) return; const [lead, long] = HARM[id], t = due(lead); if (t === null) return; for (const n of c.nodes) { if (!n.alive) c.begin(n.i); if (n.frozen) c.wake(n.i); }
    c.inbox.full = c.store.cut = false; while (tick() < t && cur < ticks.length - 1) cur++; harm = { id, tick: t, at: t - lead, end: t + (id === 'freeze' ? long : id === 'kill' ? 3 : long - lead), phase: 'wait', who: null, guess: null }; last = null; say('step', .5);
  }
  function strike() {
    const h = harm; if (h.id === 'freeze') { const n = c.leader(); if (h.who === null) { h.who = n?.i ?? 0; c.trap(h.who, 'hand'); } if (!c.nodes[h.who].frozen) return; }
    else if (h.id === 'kill') { h.who = c.leader()?.i ?? 0; h.left = Math.max(0, c.store.until - c.now); c.kill(h.who); } else if (h.id === 'full') c.inbox.full = true; else if (h.id === 'store') c.store.cut = true; else for (const n of c.nodes) c.kill(n.i);
    h.phase = 'ask'; v = 0; acc = 0; passed = c.now; say('off');
  }
  function repair() { const h = harm; if (h.over) return; h.over = true; passed = c.now; if (h.id === 'freeze') { c.wake(h.who); say('ride'); } else if (h.id === 'full') c.inbox.full = false; else if (h.id === 'store') c.store.cut = false; else if (h.id === 'all') { for (const n of c.nodes) c.begin(n.i); say('ride'); } }
  function judge() {
    const h = harm, n = c.letters(h.tick), r = { harm: h.id, letters: n.length, broken: Math.abs(n.length - 1), tick: h.tick, late: n.length ? Math.round(Math.max(...n.map((l) => l.at)) - h.tick) : 0, thrown: c.thrown(h.tick).length, who: h.who, other: n.find((l) => l.from !== h.who)?.from, guess: h.guess };
    harm = null; last = { ...r, text: why(r) }; lastFor = 0; events.push(['result', { harm: r.harm, letters: r.letters, broken: r.broken }]); if (h.id === 'kill') again = 2.2;
  }

  /* ---------- one second of the clock ---------- */
  function second() {
    c.step(); grow(); if (c.now === tick()) { say('soft', .7); passed = c.now; } if (c.store.holder !== holder) { holder = c.store.holder; if (version && holder !== null) { passed = c.now; air.push({ lease: holder, t: 0 }); } }
    if (harm) { if (harm.phase === 'wait' && c.now >= harm.at) strike(); if (harm?.phase === 'run') { if (c.now >= harm.end && harm.id !== 'kill') repair(); const { tick: t } = harm, some = c.letters(t).length; if (c.now >= harm.end + 3 && !c.nodes.some((n) => n.hand?.tick === t) && (some || !c.open(t) || c.now > t + 130)) judge(); } }
    else if (cur < ticks.length - 1 && c.now > tick() + 24) cur++;
  }
  /* letters that came in since the last look: they fly, and a known one breaks */
  function arrivals() {
    const all = c.inbox.letters.length + c.inbox.thrown.length; if (all === seen) return; for (const l of c.inbox.thrown) if (!known.has(l.id)) { known.add(l.id); air.push({ letter: l, t: 0 }); say('soft', .2); } if (c.inbox.letters.length) say('step', .35 + .15 * c.inbox.letters.at(-1).from); seen = all; if (c.inbox.letters.length > 300) { c.inbox.letters.splice(0, 100); seen -= 100; }
  }
  function pace() {
    if (!harm) return SPEED; const t = now(); if (harm.phase === 'ask') return 0; if (harm.phase === 'wait') { const left = harm.at - t; return left > 9 ? HURRY : left > 3 ? SPEED : SLOW + 2; }
    if (passed !== null && t - passed < 3) return SLOW; const next = [harm.tick, version && c.store.holder !== null ? c.store.until : 0, harm.id === 'kill' ? 0 : harm.end].filter((q) => q > t - .2).sort((a, b) => a - b)[0] ?? t + 4, left = next - t; return left < 2.5 ? SLOW : Math.min(HURRY, 7 + left * 1.6);
  }
  function advance(dt) {
    clockwork += dt; if (last && (lastFor += dt) > 14) last = null; if (again > 0 && (again -= dt) <= 0) for (const n of c.nodes) if (!n.alive) { c.begin(n.i); say('step', .6); }
    for (const a of air) a.t += dt; for (let i = air.length - 1; i >= 0; i--) if (air[i].t > .62) { if (air[i].letter) broken.push(`L${air[i].letter.id}`); air.splice(i, 1); } if (broken.length > 12) broken.shift();
    if (jump) { if ((jump.q += dt / 1.2) >= 1) { c.skip(jump.b); acc = 0; jump = null; } return; }
    if (harm?.phase === 'ask' && !guessing) harm.phase = 'run'; const wait = (harm ? harm.at : tick()) - now(); if (wait > 80 && (!harm || harm.phase === 'wait') && c.now > (ticks[cur - 1] ?? 0) + 8 && !c.nodes.some((n) => n.hand)) { jump = { a: now(), b: (harm ? harm.at : tick()) - 9, q: 0 }; say('ride'); return; }
    const goal = pace(); v = goal === 0 ? 0 : v + (goal - v) * Math.min(1, dt * 7); acc += dt * v; let n = 0; while (acc >= 1 && n++ < 9) { acc -= 1; second(); if (v === 0) { acc = 0; break; } } arrivals();
  }

  /* ---------- in words ---------- */
  const at = () => hm(harm?.tick ?? last?.tick ?? tick()), much = (n) => `${n} more second${n === 1 ? '' : 's'}`;
  function why(r) {
    const t = hm(r.tick), who = r.who === null ? '' : node(r.who), other = r.other === undefined ? '' : node(r.other), end = r.letters === 0 ? '**No report.**' : r.letters === 1 ? `**One letter${r.late > 1 ? `, ${r.late} seconds late` : ''}.**` : `**${r.letters} letters.**`;
    if (version === 0) return `${{ kill: 'Two nodes are left, and both of them send.', freeze: `${who} sends when it wakes up, as if nothing had happened.`, full: 'The mailbox said no, three times. Nobody tries again.', store: 'v0 has no store, so it does not even notice.', all: `Nobody was there at ${t}, and nobody looks back.` }[r.harm]} ${end}`;
    if (version === 1) return `${{ kill: r.letters ? 'The lease was so short that it ran out in time.' : `At ${t} the lease still belonged to a dead node.`, freeze: `${who} sends when it wakes up. The others never knew that a report was due.`, full: 'The mailbox said no, and v1 never tries again.', store: 'Without the store nobody has the lease, so nobody works.', all: `Nobody was there at ${t}, and nobody looks back.` }[r.harm]} ${end}`;
    if (how.keyOfNow && r.letters > 1) return `Both letters are for ${t}, but their keys say when they were made. Two moments, two keys, so the mailbox takes both. ${end}`; if (how.noteFirst && !r.letters) return `The mailbox said no. But the note already says that ${t} is done, so nobody tries again. ${end}`;
    return `${{ kill: `The next node got the lease, looked at the note, and found the gap.`, freeze: r.letters > 1 ? `${other} took over and sent it. Then ${who} woke up with the letter in its hand.` : r.thrown ? 'Two letters went out, with the same key. The mailbox threw one of them away.' : how.noteFirst ? `${t} was marked as done before it froze, so nobody else sent it.` : `${who} woke up before its lease was over, so nobody took its place.`, full: 'No note before the letter is out. So the node tried again every second.', store: `Whoever got the lease then found that ${t} was missing.`, all: `The first one that came back found that ${t} was missing.` }[r.harm]} ${end}`;
  }
  function during() {
    const { id, who, tick: t } = harm, s = c.store, h = s.holder, left = Math.ceil(s.until - now()), late = now() > t + 1; if (harm.phase === 'wait') return `Watch the clock. **${{ kill: `Five seconds before ${at()}, it dies.`, freeze: `At ${at()}, with the letter in its hand, it freezes.`, full: `Shortly before ${at()}, the mailbox is full.`, store: `Shortly before ${at()}, the store does not answer.`, all: `Five seconds before ${at()}, all of them go dark.` }[id]}**`;
    if (version === 0) return { kill: 'The other two look at the same clock.', freeze: `The other two have sent theirs. ${node(who)} sleeps, with its letter in its hand.`, full: 'Three nodes send, and the mailbox takes nothing.', store: 'v0 does not know any store.', all: 'Nobody looks at the clock.' }[id];
    if (s.cut) return 'The store does not answer. **Nobody has the lease**, so nobody works.'; if (c.nodes.every((n) => !n.alive)) return 'Nobody is there to work.';
    if (id === 'full' && c.inbox.full && late) return version === 1 ? 'The mailbox said no. **v1 does not try again.**' : how.noteFirst ? 'The mailbox said no. **The note says done.**' : 'The mailbox says no. So there is no note, and **a new try every second.**';
    if (h !== null && left > 0 && (!c.nodes[h].alive || c.nodes[h].frozen)) return `The lease belongs to ${node(h).toLowerCase()}, for **${much(left)}**. The others hear no.`; if (id === 'freeze' && !harm.over) return `${node(h)} has the lease now. **${node(who)} still sleeps**, with the letter in its hand.`; return h === null ? 'Everybody asks for the lease.' : `**${node(h)} has the lease**, and works.`;
  }
  const IDLE = ['A report every minute, and **every node sends it.** One node too many is one letter too many.', 'Only the node with the lease sends. **Press a node to kill it:** can you hit the last seconds before the full minute?', 'The mark below the pockets says what is done. A new node looks there first, **so a gap gets filled.**', 'As in v2, and every letter has a key. **Try to get two letters into one pocket.**'];
  function tell({ guessing: g, to, task }) {
    guessing = g && !task; playing = !!task; if (wrong) return { text: `${wrong} The old one goes on.`, bad: true, acts: [] }; const t = at();
    if (harm?.phase === 'ask' && guessing) { const { id, who } = harm; return { text: `${{ kill: `**${node(who)} dies**, five seconds before ${t}.${version ? ` Its lease runs for ${harm.left} more.` : ''}`, freeze: `**${node(who)} freezes** at ${t}, with the letter in its hand, for 40 seconds.`, full: `**The mailbox is full** until ${hms(harm.end)}.`, store: `**The store does not answer** until ${hms(harm.end)}.`, all: `**All three are dark** until ${hms(harm.end)}.` }[id]} How many letters come for ${t}?`, bad: true, ask: true, acts: COUNT.map((w, n) => [w, () => { if (harm?.phase === 'ask') { harm.guess = n; harm.phase = 'run'; } }]) }; }
    if (harm) return { text: during(), bad: harm.phase !== 'wait', acts: [] };
    if (last) { const { guess: q } = last, lead = q === null ? '' : q === last.letters ? '**Right.** ' : `You said ${COUNT[q].toLowerCase()}. `; return { text: lead + last.text, bad: last.broken > 0, acts: task || version > 2 || !last.broken ? [] : [[`The same in v${version + 1}`, () => { me.again = last?.harm; to(version + 1); }]] }; }
    const dead = c.nodes.filter((n) => !n.alive), h = c.store.holder; if (dead.length === 3) return { text: `All three are dead. **${version > 1 ? 'What is due now comes late,' : 'What is due now is lost,'}** ${version > 1 ? 'when you press one of them to start it again.' : 'until you press one of them to start it again.'}`, bad: true, acts: [] };
    if (dead.length && version && h !== null && !c.nodes[h].alive && c.store.until > now()) return { text: `${node(h)} is dead, and **its lease runs for ${much(Math.ceil(c.store.until - now()))}.** The next report is due at ${hm(ticks.find((q) => q > c.now) ?? tick())}.`, bad: true, acts: [] }; if (dead.length) return { text: `${dead.map((n) => node(n.i)).join(' and ')} ${dead.length > 1 ? 'are' : 'is'} dead. Press to start ${dead.length > 1 ? 'them' : 'it'} again.`, bad: false, acts: [] };
    if (c.when.both && !task) return { text: 'Both day fields say something, and then **one of them is enough.** Look at the pockets: that is not only Friday the 13th.', bad: false, acts: [] }; return { text: IDLE[version], bad: false, acts: [] };
  }
  const state = (t) => { const n = c.letters(t).length; return n > 1 ? 2 : n === 1 ? 0 : c.open(t) ? null : 1; }, score = () => { const s = [0, 0, 0]; for (const t of ticks) { if (t > c.now) break; const q = state(t); if (q !== null) s[q]++; } return s; };
  const name = (t) => { if (!far.has(t)) return hm(t); const d = new Date(t * 1000); return `${day(t).slice(0, 3)} ${d.getUTCDate()} ${MONTH[d.getUTCMonth()]}`; };

  const me = {
    lease, when, cron: c, ticks, far, again: null, get cur() { return cur; }, get acc() { return acc; }, get v() { return v; }, get seen() { return seen; }, get busy() { return !!harm; },
    tick(dt) { if (same?.again && clockwork > .7) { const id = same.again; same.again = null; blow(id); } advance(Math.min(dt, .1)); },
    view(room) {
      const from = Math.max(0, cur - HERE), row = ticks.slice(from, from + SHOWN), t = jump ? jump.a + (jump.b - jump.a) * glide(jump.q) : now(), flying = air.find((a) => a.letter), told = c.inbox.thrown.map((l) => c.letters(l.tick)[0]?.id);
      return scene(c, { row, name, t, live: true, jump: jump ? { a: jump.a, b: jump.b, e: glide(jump.q) } : null, due: ticks.some((q) => Math.abs(q - c.now) < 60), focus: harm?.tick, hurt: last?.letters > 1 ? last.tick : undefined, known: told, air: flying?.letter, crash: broken, press: harm ? [] : [0, 1, 2].map((i) => `node:${i}`), sends: air.filter((a) => a.lease !== undefined).map((a) => ({ k: `lease${a.lease}`, from: 'store', to: `n${a.lease}`, t: Math.min(1, a.t / .5), tone: 'back', text: 'lease' })), ana: c.inbox.full ? ['Mailbox full', 'bad'] : last && !c.inbox.full && lastFor < 6 ? (last.letters === 0 ? ['Where is it?', 'bad'] : last.letters === 1 ? ['Thank you', 'plain'] : ['Again?', 'bad']) : undefined })(room);
    },
    events() { const e = events; events = []; return e; }, tell, meters() { const [ok, lost, many] = score(); return [[String(ok), false], [String(lost), lost > 0], [String(many), many > 0]]; },
    can: (what) => /^node:/.test(what) && !harm && !jump, press(what) { const i = +what.split(':')[1], n = c.nodes[i]; last = null; again = 0; if (n.alive) { c.kill(i); say('off'); } else { c.begin(i); say('step', .6); } },
    changed(id) {
      if (id === 'lease') { c.lease = me.lease; return; } if (id !== 'when') return; let w; try { w = parse(me.when); if (w.next(c.now) === null) throw new Error('That day never comes.'); } catch (e) { wrong = e.message; return; }
      wrong = ''; last = null; if (harm) { for (const n of c.nodes) { if (n.frozen) c.wake(n.i); c.begin(n.i); } c.inbox.full = c.store.cut = false; harm = null; } c.when = w; if (c.version > 1) c.store.done = c.now; while (ticks.length && ticks.at(-1) > c.now) ticks.pop(); grow(); cur = ticks.findIndex((t) => t > c.now);
    },
    ...Object.fromEntries(Object.keys(HARM).map((id) => [id, () => blow(id)])),
  };
  return me;
}
const glide = (t) => (t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
