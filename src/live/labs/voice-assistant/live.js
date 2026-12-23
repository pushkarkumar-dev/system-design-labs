/* The assistant under traffic, for "Break it" and the missions. Ann keeps asking, and what she hears comes out of the rules in
   talk.js. One second of the visitor is SPEED seconds of the talk. The times of the three models are settings, and so are the
   room's noise and the pause in her sentence. */
import { LOUD, createTalk } from './talk.js';
import { look, ms, photo } from './scene.js';
import { ASKS } from './story.js';

export const SPEED = 1.25;
const REMEMBER = 16000, NOISE = .03, SLOW = 1500;          // ms of the talk a result stays; how loud the café is; a wait that is too long
const SATURDAY = 'On Saturday it closes at two.', TIRED = 'when does the library close on saturday';

/* how: what a mission changed in the code. short: it waits 200 ms. newest: the memory drops the newest line
   same: the machine before the version switch was moved */
export function createLive({ version = 1, wait = 500, loud = LOUD, pause = 700, how = {}, same = null, random = Math.random } = {}) {
  const live = { version, wait, loud, pause, result: null }, WIDE = 5600;
  let T, plan, harm, quiz, hold, wants = false, asked = null, carry = 0, events = [], next = 0, heard = 0, shown = 0, turnIds = 0, word = null, dirty = false, asking = 0;

  const settings = () => { T.silence = how.short ? 200 : live.wait; T.loud = live.loud; };
  function open() {
    T = createTalk({ version, how }); settings(); plan = []; harm = quiz = null; hold = false; next = 600; heard = 0; turnIds = 0; word = null; dirty = false; asking = 0;
  }
  open();

  /* ---------- Ann talks ---------- */
  const busy = () => T.talking || !!T.waiting || T.said.some((w) => w.to > T.now);
  const say = (text, o) => { asking++; return T.say(text, o); };
  function chatter() {
    if (harm || live.result || T.now < next || busy()) return;
    const options = [ASKS.friday, ASKS.friday, ASKS.saturday, ASKS.bus, 'will it rain tomorrow'], i = Math.floor(random() * options.length);
    say(asking ? options[i] : ASKS.friday); next = T.now + 3000 + random() * 800;
  }

  /* ---------- guess first ---------- */
  /* the machine stands still until somebody has guessed. right(result) says which answer it was */
  function stop(text, words, right) { if (!harm || quiz || !wants) return; quiz = { text, words, right, pick: null }; hold = true; }
  const at = (s, run) => plan.push({ at: T.now + s, run });

  /* ---------- breaking it ---------- */
  function start(id) {
    if (harm) return false; open(); live.result = null; asked = null; dirty = true; harm = { id, from: T.now + 400 }; events.push(['off']); return true;
  }
  /* the part of the talk that the picture shows while something is being broken: from her question on */
  const span = (from) => { const t1 = Math.max(from - 200 + WIDE, T.now + 500); return [t1 - WIDE, t1]; };
  const pieces = () => T.turns.flatMap((u) => u.pieces.map((p) => ({ u, p, text: p.words.join(' ') })));
  const fine = (text) => pieces().some(({ u, p, text: t }) => t.startsWith(text) && (u.cut === null || u.cut >= p.from + 1000));
  function finish(kind, more) {
    const h = harm; if (!h) return; live.result = { harm: h.id, broken: kind === 'fine' ? 0 : 1, kind, version, window: span(h.from), ...more }; harm = null; shown = 0; events.push(['result', live.result]);
    if (quiz && quiz.pick !== null) { const ok = quiz.right(live.result) === quiz.pick; asked = ok ? 'Right.' : 'Not this time.'; events.push([ok ? 'yes' : 'no']); } quiz = null;
  }
  Object.assign(live, {
    think() {
      if (!start('think')) return; say(TIRED, { at: harm.from, pause: { 5: live.pause } });
      at(1400, () => stop('Ann stops to think in the middle of her sentence. **What does she get?**', ['The right answer', 'Half an answer', 'Nothing'], (r) => (r.broken ? 1 : 0)));
      at(3400 + live.pause + 2600, () => finish(fine(SATURDAY) ? 'fine' : 'half', { got: pieces().at(-1)?.text ?? null }));
    },
    cry() {
      if (!start('cry')) return; const q = say(ASKS.bus, { at: harm.from }); harm.watch = () => {
        const u = T.turns.at(-1); if (!u?.first || harm.cried) return; harm.cried = u.first + 1500; say('stop', { at: harm.cried });
        at(harm.cried - T.now + 1200, () => finish(u.cut !== null ? 'fine' : 'talks', { words: u.cut !== null ? u.heard.split(' ').length : 0 }));
      };
      at(q.to - T.now + 200, () => stop('Ann says stop while the long answer about the bus plays. **What happens?**', ['It stops at once', 'It talks on', 'It starts again'], (r) => (r.broken ? 1 : 0)));
    },
    fourth() {
      if (!start('fourth')) return; harm.from = null;
      for (const q of ['will it rain tomorrow', 'is the library open on sunday', ASKS.friday]) { T.say(q, { at: T.now }); let n = 0; do T.tick(); while ((T.talking || T.waiting || T.said.at(-1).to > T.now) && n++ < 2000); T.run(T.now + 700); }
      T.take(); harm.from = T.now + 300; const q = say(ASKS.saturday, { at: harm.from }); asking += 3;
      harm.watch = () => { const u = T.turns.at(-1); if (u?.saidAt !== q.to || !u.first || harm.seen) return; harm.seen = true; at(900, () => { const got = u.pieces[0].words.join(' '); finish(got.startsWith(SATURDAY) ? 'fine' : got.startsWith('Sorry') ? 'lost' : 'old', { got }); }); };
      at(q.to - T.now - 100, () => stop('Three questions are behind her. She asks: and on Saturday? **What does she hear?**', ['The Saturday hours', 'Sorry, what?', 'An old answer'], (r) => (r.kind === 'fine' ? 0 : r.kind === 'lost' ? 1 : 2)));
    },
    bus() {
      if (!start('bus')) return; const q = say(ASKS.bus, { at: harm.from });
      harm.watch = () => { const u = T.turns.at(-1); if (!u?.first || harm.seen) return; harm.seen = true; const wait_ = u.first - u.saidAt; at(900, () => finish(wait_ > SLOW ? 'slow' : 'fine', { wait: wait_ })); };
      at(q.to - T.now + 100, () => stop('The bus answer has 25 words. **How long until she hears the first one?**', ['About 1 s', 'About 2 s', 'Over 5 s'], (r) => (r.wait <= SLOW ? 0 : r.wait < 4000 ? 1 : 2)));
    },
    cafe() {
      if (!start('cafe')) return; T.noise(T.now, T.now + 12000, NOISE); const q = say(ASKS.friday, { at: harm.from });
      at(q.to - T.now + 100, () => stop('Ann asks in a loud café. **What does she hear?**', ['A quick answer', 'A late answer', 'Nothing'], (r) => (r.kind === 'fine' ? 0 : r.kind === 'slow' ? 1 : 2)));
      at(11500, () => {
        const got = pieces().find(({ u, p, text }) => text.startsWith('It closes at six') && (u.cut === null || u.cut >= p.from + 1000));
        const wait_ = got ? got.p.from - q.to : null; T.rooms.length = 0; finish(got ? (wait_ > SLOW ? 'slow' : 'fine') : 'mute', { wait: wait_ });
      });
    },
  });
  live.heal = () => { open(); live.result = null; asked = null; events.push(['step', .7]); };

  /* ---------- what happens ---------- */
  function step() {
    T.tick(); shown += 10;
    for (const e of T.take()) if (e.type === 'stop') events.push(['off']); else if (e.type === 'say') events.push(['step', .3]);
    const u = T.turns.at(-1); if (u?.first && u.first <= T.now && !u.counted) { u.counted = true; heard++; }
    const now = T.wordAt(T.now - 10); if (now && now !== word) { word = now; events.push(['soft', .2 + (now.i % 5) * .15]); }
    harm?.watch?.();
    while (plan.length && !hold) { plan.sort((a, b) => a.at - b.at); if (plan[0].at > T.now) break; plan.shift().run(); }
    if (!hold) chatter();
    if (T.turns.length > 5) T.turns.splice(0, T.turns.length - 5); if (T.said.length > 60) T.said.splice(0, T.said.length - 40); if (T.past.length > 60) T.past.splice(0, T.past.length - 40);
  }
  live.tick = (dt) => {
    if (live.result && shown > REMEMBER) live.heal();
    for (carry += dt * 1000 * SPEED; carry >= 10 && !hold; carry -= 10) step(); if (hold) carry = 0;
  };
  live.events = () => { const l = events; events = []; return l; };
  live.changed = () => settings();
  Object.defineProperties(live, { busy: { get: () => !!(harm || hold || live.result) }, talk: { get: () => T } });
  /* pressing the lane that she hears: she says stop */
  live.can = (what) => what === 'stop' && !harm && !live.result && T.talking && !T.waiting && !T.said.some((w) => w.to > T.now);
  live.press = (what) => { if (!live.can(what)) return; say('stop'); dirty = true; next = T.now + 3500; events.push(['step', .6]); };

  /* [what stands there, is it bad], in the order of lab.meters */
  live.meters = () => {
    const u = T.turns.at(-1), last = T.said.findLast((w) => w.to <= T.now && !w.deaf), silent = last && (!u || u.saidAt < last.to) ? T.now - last.to : u?.first && u.first <= T.now ? u.first - u.saidAt : u ? T.now - u.saidAt : 0;
    return [[ms(silent), silent > SLOW], version ? [`${T.words} of ${T.room}`, false] : ['none', false], [String(heard), false]];
  };

  /* ---------- the picture ---------- */
  live.view = (room) => {
    const u = T.turns.findLast((x) => x.saidAt <= T.now) ?? null, fixed = live.result?.window ?? (harm && harm.from !== null ? span(harm.from) : null), end = Math.max(T.now + 900, (u?.saidAt ?? 0) + 3100);
    return look(photo(T, T.now), room, { quick: true, focus: u, window: fixed ?? [end - 4400, end], press: !harm && !live.result });
  };

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const is = (text, ...acts) => ({ text, acts }); wants = guessing && !task;
    if (hold) return quiz && wants ? { text: quiz.text, ask: true, acts: quiz.words.map((words, i) => [words, () => { quiz.pick = i; hold = false; }]) } : is('The talk stands still.', ['Go on', () => { hold = false; }]);
    if (live.result) { const v = verdict(live.result, { how, pause: live.pause, wait: T.silence }); return { text: (asked ? `**${asked}** ` : '') + v.text, bad: v.bad, acts: [['Start again', live.heal], ...(v.go && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [])] }; }
    if (harm) {
      const u = T.turns.at(-1), quiet = T.said.findLast((w) => w.to <= T.now);
      if (harm.id === 'think') return is(T.said.some((w) => w.to > T.now) ? `Ann pauses for **${ms(live.pause)}** to think. It waits for ${ms(T.silence)} of quiet, and then it answers.` : 'Her sentence is over. **Watch what she gets.**');
      if (harm.id === 'cafe') return is(quiet && (!u || u.saidAt < quiet.to) ? '**The café never gets quiet.** The loudness stays above the line, so her sentence never ends.' : 'The assistant has her words now. **Watch the noise go on.**');
      if (harm.id === 'cry') return is(harm.cried && T.now >= harm.cried ? '**Ann says stop.** Is it still listening?' : 'Ann asks about the bus. The answer is long.');
      if (harm.id === 'fourth') return is('Three questions are behind her. **Now comes the follow-up.**');
      return is('Ann asks about the bus. The answer has four sentences.');
    }
    return is(['It hears, then writes all of it, then makes the sound. **Press the lane she hears** to say stop.', 'The talk goes into the memory on the right. **Press the lane she hears** to say stop.', 'Each sentence goes to the voice at once. **Press the lane she hears** to say stop.', 'It listens while it talks. **Press the lane she hears** to cut in.'][version]);
  };
  return live;
}

/* one field of the table of results: [what stands there, is it bad, the same in words] */
const WORDS = { fine: 'fine', half: 'half a sentence answered', lost: 'she is not understood', old: 'an old question answered', slow: 'a long wait', talks: 'it talks on over her', mute: 'she hears nothing' };
export const cell = (r) => [r.kind, r.broken > 0, WORDS[r.kind]];

/* what came of it, in words: { text, bad, go } */
export function verdict({ harm, kind, broken, version: v, wait, words, got }, { how, pause, wait: silence }) {
  const bad = broken > 0, go = (to) => (v < to ? to : 0);
  if (harm === 'think') {
    if (!bad) return { text: v === 3 && pause > silence ? '**Right in the end.** It started on the first half, heard her go on, dropped that and answered the whole.' : `**The whole sentence arrived.** Her pause of ${ms(pause)} was shorter than the ${ms(silence)} it waits for.` };
    return { bad, go: go(3), text: `**Half a sentence was answered:** ${got?.split('.')[0]}. It never heard “on Saturday”, because it was not listening any more.` };
  }
  if (harm === 'cry') return bad ? { bad, go: 3, text: '**It talks on over her.** Her stop is lost, and she has to wait for the last word.' } : { text: `**It stopped in the middle of a word.** ${words} words went into the memory, the ones she heard.` };
  if (harm === 'fourth') {
    if (!bad) return { text: '**It knows what she means.** The question before is still in the memory, so “and on Saturday” is about the library.' };
    if (kind === 'lost') return { bad, go: 1, text: '**It does not know what she means.** v0 keeps nothing, so “and on Saturday” stands alone.' };
    return { bad, text: `**It answered an old question:** ${got?.replace(/\.$/, '')}. Her new line was not in the memory when the model read it.` };
  }
  if (harm === 'bus') return bad ? { bad, go: 2, text: `**${ms(wait)} of silence.** All 25 words are written and turned into sound before she hears the first.` } : { text: `**${ms(wait)} of silence,** and the rest of the answer is made while she listens.` };
  if (kind === 'fine') return { text: '**A quick answer.** The noise stays under the line, so quiet is still quiet.' };
  if (kind === 'slow') return { bad, text: `**${ms(wait)} of silence.** The café is louder than the line, so only the longest wait of 8 s ended her sentence. Raise the line.` };
  return { bad, text: '**She hears nothing.** The café is louder than the line, so it takes the noise for Ann and stops itself. Raise the line.' };
}
