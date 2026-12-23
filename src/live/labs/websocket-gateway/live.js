/* The room under traffic, for "Break it" and the missions. The four friends keep changing the plan, and what their phones
   show comes out of the rules in room.js. One second of the visitor is SPEED seconds of the room, so that the 40 seconds of
   silence can be waited for. The way of a message and the time a line needs are settings of this simulation. */
import { createRoom } from './room.js';
import { PEOPLE, PLACES, look, photo } from './scene.js';

export const SPEED = 5;                                  // seconds of the room in one second of the visitor
const STEP = .1, REMEMBER = 14, LATE = 6;                // seconds a result stays; seconds after which a message that is not there is missed
const some = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/* how: what a mission changed in the code. deaf: nobody calls HangUpAfter. long: the shelf is longer than a tube.
   same: the machine before the version switch was moved */
export function createLive({ version = 1, talk = 12, tube = 7, own = '', how = {}, same = null, random = Math.random } = {}) {
  const live = { version, talk, tube, own, result: null }, shelfOf = () => (how.long ? live.tube * 3 : Math.max(1, live.tube - 3));
  let w, plan, harm, quiz, hold, wants = false, asked = null, carry = 0, shown = 0, events = [], drops = [], next = 0, place = 0, dirty = false, word = own.trim() || null, sounded = new Set(), redial = new Set(), t0 = 0;

  /* a room with four friends in it, who have already agreed on the park */
  function open() {
    w = createRoom({ version, queue: live.tube, shelf: shelfOf(), up: 1.4, hop: version ? 0 : .7, take: .7, down: 1.4, how: { deaf: how.deaf }, first: w?.ids() ?? 0 });
    for (const user of PEOPLE) w.enter(user);
    w.tick(12); w.say('Ann', 'park'); w.tick(22); w.take(); t0 = w.t; plan = []; harm = quiz = null; hold = false; drops = []; dirty = false; redial = new Set(); next = w.t + 2; place = 0;
  }
  open();

  const latest = () => w.said.at(-1);
  const read = (user, m) => w.phone(user).chat.some((e) => e.key === m.key);
  /* is a copy of this message still on its way to the phone? */
  const coming = (user, m) => { const l = w.phone(user).line; return !!l && l.open && (l.queue.some((e) => e.key === m.key) || l.hand?.event?.key === m.key || w.flights.some((f) => f.line === l && f.event?.key === m.key)); };
  const alive = () => PEOPLE.filter((u) => w.phone(u).state !== 'battery');

  /* ---------- the friends talk ---------- */
  function say(user) {
    const now = latest()?.text, rest = PLACES.filter((x) => x !== now), text = word && user === 'Ann' ? word : rest[(place++ * 3 + Math.floor(random() * 2)) % rest.length]; if (word && user === 'Ann') word = null;
    if (w.phone(user).line?.open) w.say(user, text);
  }
  function chatter() {
    if (harm || w.t < next) return; next = w.t + 60 / live.talk * (.6 + random() * .8);
    if (w.door.length > 2) return;                                                       // the door is full enough to be seen
    const free = PEOPLE.filter((u) => w.phone(u).state === 'ok'); if (!free.length) return;
    say(word && free.includes('Ann') ? 'Ann' : free[Math.floor(random() * free.length)]);
  }
  /* v3: a phone that sees a hole in the numbers dials again and asks for what is missing */
  function holes() {
    if (version < 3) return;
    for (const user of PEOPLE) {
      const p = w.phone(user), l = p.line; if (p.state !== 'ok' || !l?.open || redial.has(l.id) || l.known === null) continue;
      if (l.heard.some((e) => e.event === 'message' && e.number > l.known + 1) && w.back(user)) { redial.add(l.id); dirty = true; }
    }
  }

  /* ---------- guess first ---------- */
  /* the machine stands still until somebody has guessed. right(result) says which answer it was */
  function stop(text) { if (!harm || quiz || !wants) return; quiz = { text, words: ['Nobody', 'One', 'Three or more'], right: (r) => (r.broken === 0 ? 0 : r.broken < 3 ? 1 : 2), pick: null }; hold = true; }

  /* ---------- breaking it ---------- */
  const at = (s, run) => plan.push({ at: w.t + s, run });
  /* who misses something that was said during the trouble, and does not know it */
  const since = () => w.said.filter((m) => m.key > harm.mark && m.at <= w.t - LATE);
  const behind = (skip) => PEOPLE.filter((u) => u !== skip && w.phone(u).state !== 'battery' && since().some((m) => !read(u, m))).forEach((u) => harm.fooled.add(u));
  function judge() {
    /* in v0 the cart may still be on its round */
    if (version === 0 && (w.cart || w.door.length) && (harm.waited = (harm.waited || 0) + 1) < 8) { at(2, judge); return; }
    const h = harm, all = w.said.filter((m) => m.key > h.mark);
    for (const user of alive()) {
      const missing = all.filter((m) => !read(user, m));
      if (version === 0 ? missing.some((m) => m.at <= w.t - LATE) : version < 3 ? missing.some((m) => !coming(user, m)) : !!latest() && !read(user, latest()) && !coming(user, latest())) h.fooled.add(user);
      if (h.id === 'battery' && !w.phone(user).chat.some((e) => e.event === 'left' && e.user === h.who)) h.fooled.add(user);
    }
    const room = [...new Set(w.members.map((l) => l.user))];
    live.result = { harm: h.id, broken: h.fooled.size, who: h.who, names: [...h.fooled], version, said: all.length, room: w.members.length, here: room.includes(h.who) }; harm = null; shown = 0; events.push(['result', live.result]);
    if (quiz && quiz.pick !== null) { const ok = quiz.right(live.result) === quiz.pick; asked = ok ? 'Right.' : 'Not this time.'; events.push([ok ? 'yes' : 'no']); } quiz = null;
  }
  function start(id, who) {
    if (harm) return; if (live.result || dirty) { open(); } live.result = null; asked = null; dirty = true;
    harm = { id, who, mark: w.ids(), fooled: new Set(), at: w.t }; events.push(['off']); plan = [];
  }
  Object.assign(live, {
    /* a short tunnel: two new plans while Cat is in it */
    tunnel() {
      if (harm) return; start('tunnel', 'Cat'); w.tunnel('Cat');
      at(.8, () => { say('Ann'); stop('Cat goes into a tunnel, and the others go on talking. **How many miss something and do not know it?**'); });
      at(5, () => say('Bob')); at(9.5, () => { behind('Cat'); w.light('Cat'); }); at(22, judge);
    },
    /* a long tunnel, a new line, and at once the next tunnel */
    two() {
      if (harm) return; start('two', 'Cat'); w.tunnel('Cat');
      const n = live.tube + 2, users = ['Ann', 'Bob', 'Dan'];
      for (let i = 0; i < n; i++) at(.8 + i * 1.5, () => { say(users[i % 3]); if (i === 0) stop(`Cat is away for ${n} new plans, dials again, and hits the next tunnel. **How many miss something and do not know it?**`); });
      const out = 2.4 + n * 1.5; at(out, () => { w.phone('Cat').net = 'mobile'; w.back('Cat'); w.tunnel('Cat'); });
      at(out + 2, () => say('Ann')); at(out + 14, () => { behind('Cat'); w.light('Cat'); }); at(out + 30, judge);
    },
    /* the battery of Dan */
    battery() {
      if (harm) return; start('battery', 'Dan'); w.tunnel('Dan', 'battery');
      at(.8, () => stop('The battery of Dan is empty. No goodbye. **How many of the friends are wrong about who is here, and do not know it?**'));
      at(2, () => say('Ann')); at(14, () => say('Bob')); at(30, () => say('Cat')); at(48, () => { behind('Dan'); judge(); });
    },
    /* Wi-Fi to mobile: a new line, and nobody closes the old one */
    line() {
      if (harm) return; start('line', 'Cat'); w.phone('Cat').net = 'mobile'; w.tunnel('Cat', 'moved');
      at(1, () => { say('Ann'); stop('Cat leaves the train. The phone needs a new line. **How many miss something and do not know it?**'); });
      at(5, () => say('Bob')); at(9, () => w.back('Cat')); at(14, () => say('Ann')); at(24, () => { behind('Cat'); judge(); });
    },
  });
  /* charge the phones and dial again: a fresh room */
  live.heal = () => { open(); live.result = null; asked = null; events.push(['step', .7]); };
  const go = () => { hold = false; };

  /* ---------- what happens in the room ---------- */
  function news() {
    for (const [what, x] of w.take()) {
      if (what === 'heard' && x.event.event === 'message' && !sounded.has(x.event.id)) { sounded.add(x.event.id); if (sounded.size > 40) sounded = new Set([x.event.id]); events.push(['soft', .3 + PEOPLE.indexOf(x.event.user) * .16]); }
      else if (what === 'lost') { drops.push({ user: x.line.user, event: x.event, until: w.t + 9 }); events.push(['hit']); }
      else if (what === 'closed') events.push(['step', .3]);
    }
  }
  function step() {
    w.tick(STEP); news();
    while (plan.length && plan[0].at <= w.t && !hold) { plan.shift().run(); w.tick(.001); news(); }
    if (hold) return; chatter(); holes();
    drops = drops.filter((d) => d.until > w.t);
    if (w.said.length > 60) w.said.splice(0, w.said.length - 40); for (const p of w.phones) if (p.chat.length > 40) p.chat.splice(0, p.chat.length - 20);
  }
  live.tick = (dt) => {
    shown += dt; if (live.result && shown > REMEMBER) live.heal();
    for (carry += dt * SPEED; carry >= STEP && !hold; carry -= STEP) step(); if (hold) carry = 0;
  };
  live.events = () => { const l = events; events = []; return l; };
  live.changed = (id) => { if (id === 'tube') { w.queue = live.tube; w.shelf = shelfOf(); while (w.history.length > w.shelf) w.history.shift(); } if (id === 'own') word = live.own.trim().toLowerCase() || null; };
  Object.defineProperties(live, { busy: { get: () => !!(harm || hold || live.result) }, room: { get: () => w } });
  /* a phone in the picture is pressed: its owner goes into a tunnel for a while, or comes out */
  live.can = (what) => { const p = /^tunnel:/.test(what) && w.phone(what.slice(7)); return !!p && !harm && !live.result && (p.state === 'ok' || p.state === 'tunnel'); };
  live.press = (what) => { if (!live.can(what)) return; const user = what.slice(7), dark = w.phone(user).state === 'tunnel'; if (dark) { w.light(user); plan = plan.filter((x) => x.user !== user); } else { w.tunnel(user); dirty = true; at(14, () => w.light(user)); plan.at(-1).user = user; plan.sort((a, b) => a.at - b.at); } events.push([dark ? 'step' : 'off']); };

  /* [what stands there, is it bad], in the order of lab.meters */
  /* red: something newer than what the phone shows was said a while ago */
  const wrong = () => alive().filter((u) => { const seen = w.phone(u).chat.findLast((e) => e.event === 'message')?.key ?? 0; return w.said.some((m) => m.key > seen && m.at <= w.t - LATE); });
  live.meters = () => {
    const n = alive().length - wrong().length, waiting = w.lines.filter((x) => x.open).reduce((s, x) => s + x.queue.filter((e) => e.event === 'message').length, 0) + w.door.filter((t) => t.kind === 'say').length, here = w.members.length;
    return [[`${n} of ${alive().length}`, n < alive().length], [some(waiting, 'copy', 'copies'), waiting >= live.tube], [some(here, 'phone'), here !== alive().length]];
  };

  /* a new version of the same room goes on where the friends are */
  if (same) { place = 3; }

  /* ---------- the picture ---------- */
  live.view = (room) => look({ ...photo(w), t0 }, room, { quick: true, wrong: wrong(), lost: drops.slice(-1), press: harm || live.result ? null : PEOPLE, gold: harm ? 'phone:' + harm.who : null, t: w.t + (hold ? 0 : carry) });

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const is = (text, ...acts) => ({ text, acts }); wants = guessing && !task;
    if (hold) return quiz && wants ? { text: quiz.text, ask: true, acts: quiz.words.map((words, i) => [words, () => { quiz.pick = i; go(); }]) } : is('The room stands still.', ['Go on', go]);
    if (live.result) { const v = verdict(live.result); return { text: (asked ? `**${asked}** ` : '') + v.text, bad: v.bad, acts: [['Start the room again', live.heal], ...(v.go && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [])] }; }
    const stuck = version === 0 && w.cart && w.cart.line.hand && w.phone(w.cart.line.user).state !== 'ok';
    if (harm) {
      const { id, who } = harm, moved = w.phone(who).state === 'moved';
      if (stuck) return { ...is(`**The gateway waits at the line of ${who}.** Every message behind it waits at the door.`), bad: true };
      if (id === 'battery') return is(`The battery of ${who} is empty. ${version < 2 ? 'The line stays open, and nothing will ever come back.' : `**The ring of ${who} runs down,** and at 0 the gateway hangs up.`}`);
      if (id === 'line') return is(moved ? `${who} has no line. **The old one is still open at the gateway.**` : `${who} has dialled again. ${version > 2 ? '**What was missed comes off the shelf.**' : 'What was said in between is in the old line.'}`);
      return is(w.phone(who).state === 'tunnel' ? `${who} is in the tunnel. ${version ? '**The copies wait in the tube,** and the others go on.' : 'The others go on talking.'}` : `${who} is out of the tunnel. **Watch what arrives.**`);
    }
    if (stuck) return { ...is(`**${w.cart.line.user} is in a tunnel, and the whole room waits.** Press the phone again to end it.`), bad: true };
    return is(['One gateway carries each message to one phone after the other. **Press a phone to send it into a tunnel.**', 'Every phone has a tube of its own. **Press a phone to send it into a tunnel.**', 'Each ring shows how long the gateway still waits for that phone. **Press a phone,** or break something.', 'Every message has a number, and the shelf keeps the last ones. **Press a phone,** or break something.'][version]);
  };
  return live;
}

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => [String(r.broken), r.broken > 0, `${some(r.broken, 'person', 'people')} fooled`];

/* what came of it, in words: { text, bad, go } */
export function verdict({ harm, broken: n, who, version: v, names, here }) {
  const bad = n > 0, list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
  if (!bad) {
    if (harm === 'battery') return { text: `**Nobody is fooled.** After 40 seconds of silence the gateway hung up, and everybody read: ${who} left.` };
    if (v > 2 && harm !== 'tunnel') return { text: `**Nobody is fooled.** ${who} showed the token and said what was read last, and the shelf gave the rest.` };
    return { go: v < 3 && harm === 'tunnel' ? v + 1 : 0, text: `**Nobody is fooled.** The copies waited in the tube of ${who} and went down after the tunnel.` };
  }
  if (v === 0) return { bad, go: 1, text: `**${list} missed news** and did not know it. The gateway waited at one line, and everybody stood behind it.` };
  if (harm === 'battery') return { bad, go: v < 2 ? 2 : 0, text: `**${list} still count ${who} as here.** The line is open and quiet, and a quiet line looks alive.` };
  if (v > 2) return { bad, text: `**${list} missed something.** ${here ? 'The shelf did not hold enough.' : 'The line is gone.'}` };
  return { bad, go: 3, text: `**${list} ${n === 1 ? 'misses' : 'miss'} a plan for good,** and ${n === 1 ? 'does' : 'do'} not know it. Nothing has a number, so no hole can be seen.` };
}
