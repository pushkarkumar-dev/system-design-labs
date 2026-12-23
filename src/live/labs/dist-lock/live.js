/* The same four locks under traffic: three workers take money from one account, again and again, and each time they need the
   key. Three ways to disturb them. The time on the lock server is the time of the visitor. */
import { createBank } from './lock.js';
import { NAME, scene } from './picture.js';

const FLY = .45, WORK = 3.5, IDS = ['ana', 'ben', 'cem'], TAKES = [10, 20, 5], START = 1000;
const GUESS = [['Nothing', ''], ['Money is lost', 'lost'], ['All are stuck', 'stuck'], ['A save is refused', 'refused']];
export const cell = (r) => (r.stuck ? ['stuck', true, 'everybody waits'] : r.lost ? [`−${r.lost}`, true, `${r.lost} lost`] : r.refused ? ['no', true, 'a good save refused'] : ['fine', false, 'nothing went wrong']);

export function createLive({ version, nap = 6, ttl = 5, how = {}, same = null, random = Math.random, make = createBank }) {
  const bank = make(version, { ttl: ttl * 1000, how });
  /* the account opens with 1,000, put in by the bank itself */
  bank.acquire('bank'); bank.read('bank'); bank.save('bank', same?.balance ?? START); bank.release('bank');
  const workers = IDS.map((id, i) => ({ id, takes: TAKES[i], phase: 'rest', t: .15 + i * .35, asleep: 0, dead: 0, plan: null, bad: false }));
  const air = []; let events = [], harm = null, last = null, lastFor = 0, gone = [], shown = null, shownFor = 0, hurt = 0, n = 0, guessing = false, jolt = 0, stuckFor = 0, lost = same?.lost ?? 0, clock = 0;
  const who = (id) => workers.find((w) => w.id === id), say = (what, x) => events.push(x === undefined ? [what] : [what, x]);
  const fly = (from, to, text, tone = 'ask', short, wait = 0) => air.push({ k: `f${++n}`, from, to, text, short, tone, t: -wait / FLY });
  const go = (w, phase, t) => { w.phase = phase; w.t = t; };

  /* ---------- one worker ---------- */
  function refused(w, value) {
    fly(version > 1 ? 'door' : 'amount', w.id, 'too old', 'fail', 'old'); shown = { n: bank.token(w.id), no: true }; shownFor = 1.6; say('no'); w.bad = true;
    if (harm && !harm.slept.has(w.id)) harm.refused++; if (value === undefined) w.plan = null;
  }
  function act(w) {
    if (w.phase === 'rest') { w.plan = null; w.bad = false; fly(w.id, 'hook', 'may I?', 'ask', '?'); go(w, 'ask', FLY); }
    else if (w.phase === 'ask') { if (bank.acquire(w.id)) { say('step', .5); if (harm && harm.phase !== 'wait' && harm.who !== w.id) harm.next ??= w.id; fly(w.id, 'amount', 'balance?', 'ask', '?'); go(w, 'read', FLY); } else { fly('hook', w.id, 'no', 'fail'); go(w, 'rest', .15 + random() * .2); } }
    else if (w.phase === 'read') { const r = bank.read(w.id); if (!r.ok) { refused(w); go(w, 'back', FLY * 2); return; } w.plan = r.value - w.takes; fly('amount', w.id, String(r.value), 'back'); go(w, 'work', WORK); }
    else if (w.phase === 'work') { fly(w.id, 'amount', `save ${w.plan}`, 'gold', String(w.plan)); go(w, 'save', FLY); }
    else if (w.phase === 'save') {
      const r = bank.save(w.id, w.plan); if (!r.ok) refused(w, w.plan); else { say('yes'); w.plan = null; if (version > 1) { shown = { n: bank.token(w.id) }; shownFor = .9; } const sum = r.lost.reduce((a, c) => a + c.n, 0); if (sum) { lost += sum; gone = r.lost.map((c) => `chip${c.id}`); hurt = 1.4; jolt = 1; say('no'); if (harm) harm.lost += sum; } }
      if (bank.value < 100) { const at = bank.value; bank.save(w.id, at + START); }
      fly(w.id, 'hook', 'back', 'back'); go(w, 'back', FLY);
    } else { bank.release(w.id); w.plan = null; w.bad = false; go(w, 'rest', .3 + random() * .6); if (harm?.who === w.id) harm.done = true; if (harm?.next === w.id) harm.nextDone = true; }
  }

  /* ---------- the disasters ---------- */
  const holder = () => workers.find((w) => w.phase === 'work' && w.t > (how.anyRelease ? WORK - 1 : .5) && !w.asleep && !w.dead && bank.has(w.id));
  function blow(id) { if (harm) return; last = null; harm = { id, phase: 'wait', who: null, slept: new Set(), lost: 0, refused: 0, stuck: false, age: 0, after: 0, guess: null }; say('step', .5); }
  function strike() {
    const w = holder(); if (!w) return; harm.who = w.id; harm.phase = guessing ? 'ask' : 'run'; jolt = 1; say('off');
    if (harm.id === 'sleep') { w.asleep = nap; w.t = Math.min(w.t, .3); harm.slept.add(w.id); } else if (harm.id === 'crash') { w.dead = 12; harm.slept.add(w.id); w.plan = null; } else bank.restart();
  }
  function judge() {
    const r = { harm: harm.id, lost: harm.lost, refused: harm.refused, stuck: harm.stuck, broken: (harm.lost ? 1 : 0) + (harm.refused ? 1 : 0) + (harm.stuck ? 1 : 0), who: harm.who, guess: harm.guess };
    last = r; lastFor = 0; harm = null; events.push(['result', r]);
  }
  function watch(dt) {
    if (!harm) return; if (harm.phase === 'wait') { strike(); return; } harm.age += dt;
    if (harm.id === 'sleep') { if (harm.done && (!harm.next || harm.nextDone)) harm.after += dt; if (harm.after > (how.anyRelease && !harm.refused ? 10 : .8) || harm.age > 30) judge(); }
    else if (harm.id === 'crash') { if (harm.next) { if (harm.nextDone) harm.after += dt; if (harm.after > .8 || harm.age > 20) judge(); } else if (harm.age > ttl + 4) { harm.stuck = true; judge(); } }
    else { if (harm.done && (!harm.next || harm.nextDone)) harm.after += dt; if (harm.after > 1.5 || harm.age > 20) judge(); }
  }

  function advance(dt) {
    clock += dt; bank.sleep(Math.round(dt * 1000)); if (last && (lastFor += dt) > 14) last = null; if (shownFor > 0 && (shownFor -= dt) <= 0) shown = null; if (hurt > 0) hurt -= dt;
    for (let i = air.length - 1; i >= 0; i--) if ((air[i].t += dt / FLY) > 1.1) air.splice(i, 1);
    for (const w of workers) {
      if (w.dead) { if ((w.dead -= dt) <= 0) { w.dead = 0; if (version) bank.release(w.id); go(w, 'rest', .4); say('step', .5); } continue; }
      if (w.asleep) { if ((w.asleep -= dt) <= 0) { w.asleep = 0; say('step', .6); } continue; }
      if ((w.t -= dt) <= 0) act(w);
    }
    /* v0: a key that nobody gives back. After a while somebody takes it away by hand */
    const stuck = version === 0 && workers.some((w) => w.dead === 0 && w.phase === 'rest' && !bank.has(w.id)) && workers.some((w) => w.dead && bank.has(w.id));
    stuckFor = stuck ? stuckFor + dt : 0; if (stuckFor > ttl + 11) free();
    watch(dt);
  }
  function free() { for (const w of workers) if (w.dead && bank.has(w.id)) { bank.release(w.id); w.dead = .1; say('step', .6); } stuckFor = 0; }

  /* ---------- in words ---------- */
  const name = (id) => NAME[id];
  function question() {
    const w = name(harm.who); return { sleep: `**${w} falls asleep** for ${nap} s, with the key. It lasts ${version ? `${ttl} s` : 'until it is given back'}. What goes wrong?`, crash: `**${w}'s program crashes**, with the key in its hand. What goes wrong?`, restart: `**The lock server starts again** while ${w} has the key. What goes wrong?` }[harm.id];
  }
  function during() {
    if (harm.phase === 'wait') return `As soon as somebody holds the key: **${{ sleep: 'sleep', crash: 'crash', restart: 'the lock server starts again' }[harm.id]}**.`;
    const w = name(harm.who), me = who(harm.who), left = bank.left(harm.who);
    if (harm.id === 'sleep') return me.asleep ? (version === 0 ? `${w} sleeps with the key, and **the others wait.**` : bank.has(harm.who) ? `${w} sleeps. **The ring of the key runs on.**` : `**${w}'s key has melted**, and ${w} does not know it.`) : `${w} is awake again, and goes on as if nothing had happened.`;
    if (harm.id === 'crash') return left === null || left > 0 ? `${w} is gone, and the key with them. **The others get a no.**` : 'The time is over. **The next one gets a new key.**';
    return version === 3 ? 'The lock server is back. **Redis still knows who has the key.**' : `The lock server is back, and **its memory is empty.** It does not know that ${w} has a key.`;
  }
  function why(r) {
    const w = name(r.who);
    if (r.lost) return `**${r.lost} are gone.** ${r.harm === 'restart' ? 'The lock server forgot who had the key, and gave a second one out.' : how.forget ? 'The door compared, but never wrote down the newest number.' : `${w} saved an old sum over a newer one.`}`;
    if (r.stuck) return `**Everybody waits for ever.** ${w}'s key never comes back.`;
    if (r.refused) return how.anyRelease ? `**A good save was refused.** ${w} gave away somebody else's key, and two had it.` : `**A good save was refused.** The counter started at zero again, and the door has seen more.`;
    return { sleep: version === 0 ? `**Nothing is lost.** Everybody had to wait for ${w}.` : `**Nothing is lost.** The door turned ${w}'s old number away.`, crash: '**Nothing is lost.** The time ran out, and the next one took over.', restart: '**Nothing is lost.** Redis kept the key and the counter.' }[r.harm];
  }
  const IDLE = ['One key on a hook, and **no time limit.** Press a worker to put them to sleep.', 'The key lasts for a while, then it melts. **Can you lose some money?** Press a worker.', 'Every key has a number, and the door compares. **Try the lock server.**', 'Key and counter live in Redis now. **Try to lose some money.**'];
  function tell({ guessing: g, to, task }) {
    guessing = g && !task;
    if (harm?.phase === 'ask') { if (!guessing) harm.phase = 'run'; else return { text: question(), bad: true, ask: true, acts: GUESS.map(([w, v]) => [w, () => { if (harm?.phase === 'ask') { harm.guess = v; harm.phase = 'run'; } }]) }; }
    const stuck = stuckFor > 2.5 ? [['Take the key away by hand', free]] : [];
    if (harm) return { text: during(), bad: harm.phase !== 'wait', acts: [] };
    if (last) { const q = last.guess, is = last.lost ? 'lost' : last.stuck ? 'stuck' : last.refused ? 'refused' : '', lead = q === null ? '' : q === is ? '**Right.** ' : 'No. '; return { text: lead + why(last), bad: last.broken > 0, acts: stuck.length ? stuck : task || version > 2 || !last.broken ? [] : [[`The same in v${version + 1}`, () => { me.again = last?.harm; to(version + 1); }]] }; }
    if (stuckFor > 1) return { text: '**Nobody gets the key.** Its owner is gone, and in v0 it has no time limit.', bad: true, acts: task ? [] : [['Take the key away by hand', free]] };
    return { text: IDLE[version], bad: false, acts: [] };
  }

  const me = {
    nap, ttl, bank, again: null, get busy() { return !!harm; }, get lost() { return lost; }, get balance() { return bank.value; },
    tick(dt) { if (same?.again && clock > .5) { const id = same.again; same.again = null; blow(id); } if (harm?.phase === 'ask') { if (guessing) return; harm.phase = 'run'; } advance(Math.min(dt, .1)); },
    view(room) {
      const people = workers.map((w, i) => ({ id: w.id, state: w.dead ? 'crashed' : w.asleep ? 'asleep' : undefined, slip: w.plan !== null && !w.dead ? [`save ${w.plan}`, String(w.plan)] : null, bad: w.bad, press: harm ? undefined : `worker:${i}` }));
      const j = jolt; jolt = 0; return scene({ v: version, bank, people, shown, shut: shown?.no, hurt: hurt > 0, crash: gone, jolt: j, live: true, sends: air.filter((a) => a.t >= 0 && a.t <= 1).map(({ k, from, to, text, short, tone, t }) => ({ k, from, to, text, short, tone, t })) })(room);
    },
    events() { const e = events; events = []; return e; }, tell,
    meters() { const waiting = workers.filter((w) => !w.dead && !w.asleep && (w.phase === 'rest' || w.phase === 'ask') && !bank.has(w.id)).length; return [[bank.value.toLocaleString('en-US'), false], [String(lost), lost > 0], [String(waiting), stuckFor > 1]]; },
    can: (what) => /^worker:/.test(what) && !harm, press(what) { const w = workers[+what.split(':')[1]]; last = null; if (w.dead) { w.dead = .05; return; } w.asleep = w.asleep ? .05 : me.nap; say(w.asleep > .1 ? 'off' : 'step'); },
    changed(id) { if (id === 'ttl') { ttl = me.ttl; bank.ttl = ttl * 1000; } if (id === 'nap') nap = me.nap; },
    sleep: () => blow('sleep'), crash: () => blow('crash'), restart: () => blow('restart'),
  };
  return me;
}
