/* The same saga under traffic: one order for a lamp after the other, and four ways to disturb them. Each order starts with a
   full shelf and a new card, so that what goes wrong can be seen. A call takes under a second here, a beat of waiting a tenth
   of one. Everything that happens comes out of saga.js; this file says when to disturb it, what that means, and what came
   of it. */
import { PRICE, createWorld, past, pull, restart, send, step, taken } from './saga.js';
import { scene } from './picture.js';

const POS = { stock: 1, card: 2, parcel: 3 }, SHOP = { stock: 'the stock', card: 'the card', parcel: 'the parcel shop' };
const WALK = .3, DOWN = .32, BACK = .36, LINE = .24, BEAT = .1, OFF = 1.7, HOLD = 1.5, GUESS = [['Nothing', 0], ['40', 40], ['80', 80]];
export const cell = (r) => (!r.broken ? ['right', false, 'Ben is not hurt'] : r.kind === 'twice' ? ['-80', true, 'Ben paid 80 for one lamp'] : r.kind === 'lost' ? ['-40', true, 'Ben paid 40 and got no lamp'] : r.kind === 'held' ? ['held', true, 'A lamp is held for nobody'] : ['x2', true, 'Two lamps for one order']);
const judge = (shops) => { const held = taken(shops.stock), paid = taken(shops.card), sent = taken(shops.parcel); return paid > PRICE ? 'twice' : paid > 0 && !sent ? 'lost' : held > 0 && !paid && !sent ? 'held' : held > 1 || sent > 1 || (held > 0 && !paid) || (sent > 0 && !paid) ? 'lamp' : 'ok'; };

export function createLive({ version, how = {}, same = null }) {
  const score = same?.score ?? [0, 0, 0];
  let world, pos = 0, dir = 1, light = null, wait = 0, clock = 0, over = false, beats = 0, focus = null, gap = false, events = [], harm = null, last = null, lastFor = 0, next = [], guessing = false, age = 0, n = 0, forgotten = false, made = null, shut = null;   // shut: the shop that is away
  const say = (what, x) => events.push(x === undefined ? [what] : [what, x]);
  function order() {
    world = createWorld(version, how); send(world, { id: `order-${++n}`, price: PRICE }); pos = 0; dir = 1; light = null; over = false; beats = 0; focus = null; gap = false; forgotten = false; made = null; shut = null; clock = .15; wait = 0;
    for (const t of next) t(world.shops); next = [];
  }

  /* ---------- trouble ---------- */
  const happened = (name) => world.moments.includes(name);
  /* in this order, if the shop has not been asked yet. If it has, in the next one */
  function arrange(shop, trouble) { if (!over && world.job && !happened(`before ${shop}`)) { trouble(world.shops); return true; } next.push(trouble); return false; }
  const HARM = {
    no: () => arrange('parcel', (s) => s.parcel.onDo.push('says no')),
    lose: () => arrange('card', (s) => s.card.onDo.push('lost answer')),
    away: () => arrange('card', (s) => { s.parcel.onDo.push('says no'); s.card.onUndo.push(...Array(5).fill('away')); }),
  };
  function blow(id) {
    if (harm) return; last = null; harm = { id, phase: 'wait', guess: null, asked: false };
    if (id !== 'plug') { if (!HARM[id]()) wait = Math.min(wait, .3); say('step', .4); return; }
    if (world.job && !over) unplug(); else say('step', .4);
  }
  function unplug() {
    /* between a call and its line: the shop has done it, and nobody has written it down */
    gap = version > 0 && made !== null; harm.where = gap ? made : null; pull(world); light = null; beats = 0; focus = null; harm.phase = 'ask'; wait = OFF; say('off');
  }
  function strike() { harm.phase = 'ask'; if (harm.id === 'away') shut = 'card'; say(harm.id === 'no' ? 'no' : 'off'); }
  function done() {
    if (over) return; over = true; focus = null; beats = 0; light = null;
    /* a parcel that has left says that the order was through, also when nobody remembers it */
    if (forgotten && taken(world.shops.parcel)) { forgotten = false; world.answer = 'done'; }
    const kind = judge(world.shops);
    pos = forgotten ? 0 : world.answer === 'done' ? 4 : 0; if (!forgotten) dir = world.answer === 'done' ? 1 : -1;
    score[kind === 'ok' ? 0 : kind === 'lost' ? 1 : 2]++; say(kind === 'ok' ? (world.answer === 'done' ? 'hit' : 'soft') : 'no');
    wait = HOLD; if (!harm || harm.phase !== 'run') return;
    const r = { harm: harm.id, kind, broken: kind === 'ok' ? 0 : 1, paid: taken(world.shops.card), guess: harm.guess, answer: forgotten ? 'forgotten' : world.answer, where: harm.where }; harm = null; last = { ...r, text: why(r) }; lastFor = 0; wait = HOLD + .5; events.push(['result', { harm: r.harm, kind, broken: r.broken }]);
  }

  /* ---------- one moment of the saga ---------- */
  const lamp = (q) => { light = { k: `l${n}-${age.toFixed(2)}`, t: -(q.walk ?? 0) / q.long, ...q }; return q.long + (q.walk ?? 0); };
  function moment() {
    if (over) { order(); say('soft', .5); return; }
    if (!world.alive) {
      restart(world); say('ride'); gap = false; if (world.job) { wait = .5; return; }
      /* nothing is left to go on with: the order was finished already, or nobody remembers it */
      const p = past(world.disk, `order-${n}`); if (p.seen) world.answer = p.state; else forgotten = true; done(); return;
    }
    const m = step(world); if (!m) { done(); return; }
    const t = m.at, shop = m.step, refused = harm?.id === 'no' && harm.phase === 'wait';
    if (t === 'wait') { beats = m.beats; light = null; wait = m.beats * BEAT; say('soft', .2); return; }
    if (t === 'memory' || t === 'after line') {
      light = null; made = null; wait = t === 'memory' ? .12 : LINE; say('step', .3);
      /* after its last line an order is over, so a plug that comes out now is one for the next order */
      const l = m.line, final = t === 'after line' ? l.what === 'end' : (l.step === 'parcel' && l.what === 'done') || (l.step === 'stock' && l.what !== 'done'); if (final) step(world); return;
    }
    if (t === 'before line') { wait = .06; return; }
    beats = 0; dir = m.undo ? -1 : 1; focus = shop;
    if (t.startsWith('before undo') && shop === shut && world.shops[shop].onUndo[0] !== 'away') { shut = null; say('step'); }
    if (t.startsWith('before')) { const walk = pos !== POS[shop] ? WALK : .05; pos = POS[shop]; made = null; wait = lamp({ shop, long: DOWN, walk, text: m.key ? m.key.replace(/^order-/, '') : undefined }); if (walk > .1) say('ride'); return; }
    const o = m.out; made = !m.undo && o && (o.receipt !== undefined || o.happened) ? shop : m.undo && o && !o.silent ? shop : null;
    if (o.silent) { wait = lamp({ shop, up: !!o.happened, lost: true, long: BACK }); say('off'); }
    else { wait = lamp({ shop, up: true, long: BACK, text: o.no ? 'no' : m.undo ? 'returned' : o.receipt, tone: o.no ? 'fail' : 'back' }); say(o.no ? 'no' : 'yes'); }
    if (harm?.phase === 'wait' && !m.undo) { if ((harm.id === 'lose' && o.happened && shop === 'card') || (refused && o.no && shop === 'parcel') || (harm.id === 'away' && o.no && shop === 'parcel')) strike(); }
  }
  function advance(dt) {
    age += dt; if (last && (lastFor += dt) > 13) last = null;
    if (harm?.phase === 'ask') { if (guessing) return; harm.phase = 'run'; }
    if (light) light.t += dt / light.long;
    if ((wait -= dt) > 0) return;
    /* a harm that was arranged, and the order ended before it could happen */
    if (harm?.id === 'plug' && harm.phase === 'wait' && world.job && !over && world.moments.length > 3) { unplug(); return; }
    moment();
    if (harm?.phase === 'wait' && over && !next.length && harm.id !== 'plug') { harm.phase = 'run'; over = false; done(); }
  }

  /* ---------- in words ---------- */
  const money = (n) => (n ? `${n}` : 'nothing');
  function why(r) {
    const v = version, end = r.kind === 'twice' ? '**Ben paid 80 for one lamp.**' : r.kind === 'lost' ? '**Ben paid 40, and gets no lamp.**' : r.kind === 'held' ? '**Ben paid nothing, but a lamp stays held for nobody.**' : r.kind === 'lamp' ? '**One order has two lamps.**' : r.paid ? '**Ben paid once, and gets the lamp.**' : '**Ben paid nothing, and nothing is sent.**';
    if (r.harm === 'plug') {
      if (v === 0) return `${r.answer === 'done' ? 'The order was through already.' : 'The new coordinator has an empty memory. It knows of no order.'} ${end}`;
      if (r.where) return v === 1 ? `You hit the gap: ${SHOP[r.where]} had done it, the log did not say so. It was asked again. ${end}` : `You hit the gap. ${SHOP[r.where][0].toUpperCase() + SHOP[r.where].slice(1)} got the same key again, and did nothing twice. ${end}`;
      return `The plug came out at a harmless moment. The log said all that had happened. ${end}`;
    }
    if (r.harm === 'lose') {
      if (how.newKey) return `The answer was lost, and the next try had a new key. The card took the money again. ${end}`;
      if (how.noCancel) return `The step counted as failed, so nobody undid it. But the card had taken the money. ${end}`;
      return `${['The step counted as failed, so it was not undone.', 'The step counted as failed, so it was not undone.', 'The step was undone to be sure, and the order was given up.', 'It asked again with the same key, and got the old receipt.'][v]} ${end}`;
    }
    if (r.harm === 'no') return `The wagon turned round, and each shop took its step back. ${end}`;
    return `${v === 3 ? 'The refund got no answer, five times. It asked again each time, and waited longer.' : 'The refund got no answer once, and nobody asked again. A person has to look at it.'} ${end}`;
  }
  function during() {
    const id = harm.id; if (harm.phase === 'wait') return { no: 'Watch the wagon. **The parcel shop will say no.**', lose: 'Watch the card. **Its next answer gets lost.**', away: 'Watch the way back. **The parcel shop says no, then the card service is away.**', plug: 'The plug comes out as soon as the next order is on its way.' }[id];
    if (!world.alive) return gap ? '**Dark, in the gap.** The call is made, and the log does not know it.' : version === 0 ? '**Dark.** The wagon is gone, and so is all that it knew.' : '**Dark.** The wagon is gone. The lines on the disk stay.';
    if (id === 'plug') return version === 0 ? 'Power again, with an empty memory.' : 'Power again. **The wagon goes on where the log ends.**';
    if (beats) return `No answer. It waits **${beats} ${beats === 1 ? 'beat' : 'beats'}**, and asks again.`;
    if (id === 'lose') return version === 3 ? 'The answer is lost. **It will ask once more.**' : version === 2 ? 'The answer is lost. Nobody knows what the card did, so **the wagon turns back.**' : 'The answer is lost. **The step counts as failed.**';
    return dir < 0 ? '**The wagon goes back**, and each shop takes its step back.' : 'The parcel shop said **no.**';
  }
  function question() {
    const words = { plug: `**The plug is out.** ${harm.where ? `${SHOP[harm.where][0].toUpperCase() + SHOP[harm.where].slice(1)} has done its step, and the log does not say so.` : `The card has ${money(taken(world.shops.card))} of Ben's money.`}`, lose: '**The card took 40, and its answer is lost.**', no: `**The parcel shop says no.** Ben's card was charged ${money(taken(world.shops.card))}.`, away: '**No parcel today, and the card service will be away when the refund is due.**' }[harm.id];
    return `${words} What will Ben have paid when it is over?`;
  }
  const IDLE = [
    'Orders for a lamp, one after the other. **All that v0 knows is in its memory.** Pull the plug.',
    'Every answer is a line in the log. **Can you pull the plug between a call and its line?**',
    'Every call has a key, and a failed step is undone. **Try to make a shop do its work twice.**',
    'When there is no answer, it asks again. **Try to make Ben pay for nothing.**',
  ];
  function tell({ guessing: g, to, task }) {
    guessing = g && !task;
    if (harm?.phase === 'ask' && guessing) return { text: question(), bad: true, ask: true, acts: GUESS.map(([w, v]) => [w, () => { if (harm?.phase === 'ask') { harm.guess = v; harm.phase = 'run'; } }]) };
    if (harm) return { text: during(), bad: harm.phase !== 'wait', acts: [] };
    if (last) { const q = last.guess, lead = q === null ? '' : q === last.paid ? '**Right.** ' : `You said ${money(q).toLowerCase()}. `; return { text: lead + last.text, bad: last.broken > 0, acts: task || version > 2 || !last.broken ? [] : [[`The same in v${version + 1}`, () => { me.again = last?.harm; to(version + 1); }]] }; }
    return { text: IDLE[version], bad: false, acts: [] };
  }

  order(); wait = .2;
  const me = {
    score, again: null, get busy() { return !!harm; },
    tick(dt) { if (same?.again && age > .5) { const id = same.again; same.again = null; blow(id); } advance(Math.min(dt, .1)); },
    view(room) {
      const q = light && light.t >= 0 && light.t < 1 ? [{ k: light.k, shop: light.shop, up: light.up, lost: light.lost, text: light.text, tone: light.tone, t: light.t }] : [];
      const paid = taken(world.shops.card), sent = taken(world.shops.parcel), ben = !over ? undefined : paid > PRICE ? ['Two times 40?', 'bad'] : paid && !sent ? ['Where is it?', 'bad'] : sent ? ['Thank you', 'plain'] : ['No lamp?', 'bad'];
      return scene(world, { pos, dir, over, sends: q, live: true, gap, shut, wait: beats, focus, ben, load: forgotten ? '?' : undefined, press: true })(room);
    },
    events() { const e = events; events = []; return e; }, tell, meters: () => score.map((s, i) => [String(s), i > 0 && s > 0]),
    can: (what) => what === 'plug' && !harm && world.alive, press() { blow('plug'); },
    changed() {},
    ...Object.fromEntries(['no', 'lose', 'away', 'plug'].map((id) => [id, () => blow(id)])),
  };
  return me;
}
