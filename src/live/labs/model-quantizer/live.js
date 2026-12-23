/* The quantizer under traffic: one row of GPT-2's weights after the other comes in, gets a ruler and is pressed onto it.
   "Break it" changes the next row (or one bit of its file) and then counts the weights that are ruined. What happens to
   them is what quantizer.js does: it is counted here, not assumed.
   For the missions only one thing counts: a weight must not come back more than half a step away from what it was (in v3
   a whole step for the one weight that would need line 8). The code as it is keeps that for every row. */
import { run, wrong } from './quantizer.js';
import { RUN, lost, near, row, ruined, usual } from './scene.js';

const ROWS = RUN.rows, N = 96, REMEMBER = 14;
/* one bit of the first scale that makes it 16 times larger or smaller: the same bit of the exponent in both kinds of float */
const FLIP = [[3, 1], [3, 1], [3, 1], [1, 4]];
const big = (w, from = 0, to = w.length) => { let b = from; for (let i = from; i < to; i++) if (Math.abs(w[i]) > Math.abs(w[b])) b = i; return b; };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), some = (k) => (k === 0 ? 'no weight' : k === 1 ? '1 weight' : `${k} weights`);

/* how: what a mission changed in the code (see quantize). same: the machine before the version switch was moved */
export function createLive({ version = 3, rate = 20, group = '32', how = {}, same = null, random = Math.random } = {}) {
  const live = { version, rate, group, result: null };
  let number = same?.number ?? Math.floor(random() * ROWS.length), done = same?.done ?? 0, at = 0, harm = null, weights = null, r = null, giants = [], pressed = null, events = [], asking = false, guess = null, shown = 0, counted = false, changed = -1;

  const file = (flip) => run(version, weights, { group: +live.group, how, flip });
  function take(next = true) {
    if (next) number = (number + 1) % ROWS.length;
    weights = [...ROWS[number].weights]; giants = []; harm = null; pressed = null; at = 0; counted = false; changed = -1; r = file();
  }
  take(false);

  function count() {
    const skip = giants, ruin = harm === 'sink' || harm === 'twin' ? wrong(r).length : ruined(r, skip).length;
    return { harm, version, broken: how.abs === false || how.clip === false ? wrong(r).length : ruin, at: changed };
  }
  live.tick = (dt) => {
    if (asking) return; shown += dt; if (live.result && shown > REMEMBER) live.result = null;
    const long = 60000 / live.rate; at += dt * 1000;
    if (!counted && at > long * .62) {
      counted = true; done++;
      if (harm) { live.result = count(); if (guess !== null) live.result.said = guess === (live.result.broken === 0 ? 0 : live.result.broken < 40 ? 1 : 2) ? 'Right.' : 'Not this time.'; harm = guess = null; shown = 0; events.push(['result', live.result]); events.push([live.result.broken ? 'no' : 'yes']); } else events.push(['soft', .2]);
    }
    /* after a harm the row stays long enough to be looked at */
    if (at > long * (live.result && changed >= 0 ? 3 : 1)) take();
  };

  /* ---------- breaking it: a new row comes, and something is wrong with it ---------- */
  function begin(id, change, flip) { live.result = null; take(); harm = id; changed = change(); r = file(flip); events.push(['step', .3]); }
  /* one weight grows to forty times a normal one */
  live.spike = () => begin('spike', () => { const i = 8 + Math.floor(random() * 16); weights[i] = Math.fround((weights[i] < 0 ? -40 : 40) * usual(weights)); giants = [i]; return i; });
  live.bit = () => begin('bit', () => 0, FLIP[version]);
  /* the largest of the first group goes below zero and grows by half */
  live.sink = () => begin('sink', () => { const i = big(weights, 0, 32); weights[i] = Math.fround(-1.5 * Math.abs(weights[i])); return i; });
  /* a second weight as large as the largest, on the other side of zero */
  live.twin = () => begin('twin', () => { const i = big(weights, 0, 32), j = i < 16 ? i + 9 : i - 9; weights[j] = -weights[i]; return j; });

  /* pressing a bar: that weight grows to eight times what it was, and again: it is as it was */
  const bar = (what) => (String(what).startsWith('w:') ? +String(what).slice(2) : -1);
  live.can = (what) => bar(what) >= 0 && !harm;
  live.press = (what) => { const i = bar(what); if (i < 0) return; const was = pressed; if (was) weights[was[0]] = was[1]; pressed = was?.[0] === i ? null : [i, weights[i]]; if (pressed) weights[i] = Math.fround(8 * weights[i] || 8 * usual(weights)); giants = pressed ? [i] : []; live.result = null; r = file(); at = 60000 / live.rate * .62; counted = true; events.push(['step', .5]); };
  live.changed = (id) => { if (id === 'group' && version === 2) { r = file(); } };

  live.events = () => { const l = events; events = []; return l; };
  Object.defineProperties(live, { busy: { get: () => !!harm }, number: { get: () => number }, done: { get: () => done }, row: { get: () => r } });
  /* what is counted as damage: the weights that came back wrong (missions, and the two harms about signs), else those whose ruler is useless */
  const damaged = () => { const kind = harm ?? live.result?.harm; return how.abs === false || how.clip === false || kind === 'sink' || kind === 'twin' ? wrong(r) : ruined(r, giants); };
  const ruinedNow = () => damaged().length;
  live.meters = () => { const e = lost(r, r.w.map((_, i) => i).filter((i) => !giants.includes(i))), k = ruinedNow(), seen = at > 60000 / live.rate * .62; return [[seen ? (e > 9.995 ? 'over 1,000%' : `${e < .095 ? (100 * e).toFixed(1) : Math.round(100 * e)}%`) : 'working', seen && e > .5], [String(+r.bits.toFixed(2)), false], [seen ? String(k) : 'working', seen && k > 0]]; };

  /* ---------- the picture ---------- */
  live.view = (room) => {
    const long = 60000 / live.rate, ran = clamp((at / long - .14) / .46, 0, 1), reach = near(r.w, giants);
    const hurt = ran >= 1 && r.size < N ? [0, 1, 2].filter((p) => damaged().some((i) => Math.floor(i / r.size) === p)) : ran >= 1 && ruinedNow() ? [0] : undefined;
    const mark = changed >= 0 && harm !== 'bit' && !giants.length ? { i: changed, text: harm === 'twin' || live.result?.harm === 'twin' ? 'the twin' : 'turned around' } : undefined;
    return row({ r, done: ran * N, floats: at < long * .1, live: true, press: true, reach, giants: giants.length ? giants : undefined, say: giants.length ? { [giants[0]]: pressed ? 'press again' : 'grown' } : undefined, hurt, mark, bad: (harm ?? live.result?.harm) === 'bit' ? 0 : undefined, title: `96 weights of layer ${ROWS[number].layer} of GPT-2` })(room);
  };

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const up = (v) => (task || v === undefined || v > 3 ? [] : [[`Try v${v}`, () => to(v)]]), is = (text, acts = []) => ({ text, acts }); asking = false;
    if (harm) {
      const h = HARM[harm]; if (guessing && !task && guess === null && !counted) { asking = true; const say = (i) => () => { guess = i; asking = false; }; return { text: `${h.now} **How many weights will be ruined?**`, ask: true, acts: [['None', say(0)], ['Under 40', say(1)], ['40 or more', say(2)]] }; }
      return is(h.now);
    }
    if (live.result) { const v = verdict(live.result, how); return { text: (live.result.said ? `**${live.result.said}** ` : '') + v.text, bad: v.bad, acts: up(v.go) }; }
    if (pressed) return is(`One weight is eight times what it was. **${ruinedNow() ? `${some(ruinedNow())} ruined.` : 'Nobody else is hurt.'}** Press it again to put it back.`);
    if (task) return is('Press a button below. A mission is solved when a weight comes back wrong.');
    return is(['A byte for each weight and one ruler for the row. **Press a bar, and that weight grows.**', 'Four bits and one ruler for the row. **Press a bar, and watch all the others.**', 'Every group of 32 has its own ruler. **Press a bar: who else is hurt?**', 'The real block: 18 bytes for 32 weights. **Press a bar, or damage the file.**'][version]);
  };
  return live;
}

/* the four things that can go wrong: what is said while it happens, and why it ends as it does in each version */
const HARM = {
  spike: { now: 'One weight of this row grows to forty times a normal one.', why: ['255 lines are enough to hold the small ones too.', 'The one ruler has to reach the giant, and all others fall to zero.', 'Only the group of the giant has a coarse ruler.', 'Only the block of the giant has a coarse ruler.'] },
  bit: { now: 'One bit of the first scale in the file flips.', why: ['There is one scale, so the whole row is wrong.', 'There is one scale, so the whole row is wrong.', 'One scale, one group: the other two groups are fine.', 'One scale, one block: the other two blocks are fine.'] },
  sink: { now: 'The largest weight of the first group goes below zero and grows.', why: ['The ruler reaches both sides.', 'The ruler reaches both sides.', 'The ruler is made from the size, not from the sign.', 'The farthest weight goes to line −8, on either side.'] },
  twin: { now: 'A second weight gets the same size, on the other side of zero.', why: ['Line 127 and line −127 are both there.', 'Line 7 and line −7 are both there.', 'Line 7 and line −7 are both there.', 'The one that would need line 8 gets line 7, one step off.'] },
};

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => [String(r.broken), r.broken > 0, `${r.broken} of 96 weights ruined`];
/* what came out, in words: { text, bad, go } */
export function verdict(r, how = {}) {
  if (how.abs === false || how.clip === false) return r.broken ? { text: `**${some(r.broken)} came back wrong.** Look for a bar that points the wrong way.`, bad: true } : { text: '**Every weight came back where it belongs.** Which weight could not fit on this ruler?' };
  return { text: `**${r.broken ? `${some(r.broken)} ruined.` : 'No weight ruined.'}** ${HARM[r.harm].why[r.version]}`, bad: r.broken > 0, go: r.broken ? r.version + 1 : undefined };
}
export const found = (r) => (r.broken === 1 ? 'One weight came back wrong' : `${r.broken} weights came back wrong`);
