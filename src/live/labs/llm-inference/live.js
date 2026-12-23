/* The engine under traffic, for "Break it" and the missions. The clock of the engine runs SLOW times slower than its settings
   say, so that every pass can be seen. People come by chance, with texts that GPT-2 has really written (run.json). Whoever
   has no word after PATIENCE gives up. Who gives up, who is sent back and who gets wrong words is what engine.js does: it is
   counted here, not assumed.
   Two promises hold for the engine whatever happens: every word is the right one, and nobody who came later goes in first.
   Only a changed line breaks them, and that is what the missions are about. */
import { BLOCK, LIMIT, SLOTS, TEXTS, createRequest } from './engine.js';
import { PATIENCE, createWorld, scene, secs, snap } from './belt.js';

export const SLOW = 3;
const CROWD = 8, OPEN = 1500, REMEMBER = 14, BEAT = 420;   // people of a rush, ms in which people still count for a harm, seconds a result stays, ms to see a wrong word before the result comes
const SHADES = [0, 1, 2, 3, 5];                            // the colours of people. The red one is left out: red is damage
const SHORT = TEXTS.filter((q) => q.prompt < 12), LETTER = TEXTS.find((q) => q.prompt > 20), ENDLESS = TEXTS.find((q) => !q.stops);
const mean = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0), some = (n, one, many = one + 's') => `${n === 0 ? 'no' : n} ${n === 1 ? one : many}`;

/* how: what a mission changed in the code (see createEngine). same: the machine before the version switch was moved */
export function createLive({ version = 3, rate = 90, limit = LIMIT, block = BLOCK, how = {}, same = null, random = Math.random } = {}) {
  const live = { version, rate, limit, block, result: null }, gap = () => -Math.log(1 - random() * .98) * 60000 / live.rate, pick = () => SHORT[Math.floor(random() * SHORT.length)];
  let w = null, t = same?.t ?? 0, ids = same?.ids ?? 0, next = t + gap() * .3, served = 0, gave = 0, leaving = [], waits = [], pace = [], events = [];
  let open = null, faults = [], late = 0, asking = false, guess = null, shown = 0, news = null; const quits = new Set();

  /* a new engine. Whoever has words already keeps them, but every note has to be made again */
  function build(list) { w = createWorld({ version, block: +live.block, how }); w.now = w.clock = t; w.left = leaving; for (const r of list) { r.slots = []; r.cached = 0; if (!r.said) fit(r); w.e.waiting.push(r); } }
  /* nobody may need more than the whole memory, or the engine would send them away */
  const fit = (r) => { r.limit = Math.min(r.want ?? live.limit, SLOTS - r.prompt + 1); }, present = () => [...w.e.running.filter((r) => !r.ended), ...w.e.waiting];
  /* the colour that is seen least right now */
  const shade = () => { const n = SHADES.map((c) => present().filter((r) => r.tone === c).length); return SHADES[n.indexOf(Math.min(...n))]; };
  function come(text, more = {}) { const r = createRequest(text, { tone: shade(), id: ids, k: `p${ids++}`, ...more }); fit(r); w.e.submit(r); r.at = t; if (open && t <= open.until) open.list.push(r); return r; }
  build(same ? same.people() : []);

  /* ---------- the clock of the engine, in ms ---------- */
  function step(ms) {
    t += ms; w.clock = t; const { e } = w;
    while (t >= next) { next += gap(); if (e.waiting.length < 30) come(pick()); }
    if (leaving.length && leaving[0].gone < t) w.left = leaving = leaving.filter((r) => r.gone >= t);
    for (const r of [...e.waiting]) if (r.first === null && t - r.at > PATIENCE) { e.cancel(r, t); r.gave = r.off = true; r.gone = t + BEAT; leaving.push(r); w.left = leaving; gave++; waits.push(PATIENCE); events.push(['no']); if (r.passed) fault(r); }
    if (e.now && t >= w.now + e.now.ms) {
      const { said, left } = w.end(); events.push(['soft', .12 + .05 * said.length]); pace.push([w.now, said.length]); served += left.length;
      for (const r of said) { if (r.first === w.now) waits.push(r.first - r.at); if (r.wrong.length) fault(r); } if (waits.length > 12) waits.splice(0, waits.length - 12);
      for (const r of e.running.concat(e.waiting)) if (quits.has(r.k)) { quits.delete(r.k); e.cancel(r, t); }
    }
    if (!e.now) {
      if (t - w.now > 25) w.now = t; w.lost = [];
      if (w.begin()) {
        for (const { r, from } of e.now.rows) if (!from && !r.said) for (const q of e.waiting) if (q.id < r.id && !q.said) q.passed = (q.passed || 0) + 1;
        if (e.back.length) { w.lost = e.back.flatMap((r) => r.lost.map((slot, i) => `n${slot}:${r.k}:${i}`)); news = { t }; events.push(['off']); }
      }
    }
    if (late && t > late) close(); else if (open && !late && t > open.until && open.list.every((r) => r.ended || (how.forget !== false && r.first !== null))) close();
  }
  /* a broken promise. The result comes a moment later, so that it can be seen first */
  function fault(r) { if (faults.includes(r)) return; faults.push(r); late ||= t + BEAT; }
  function close() {
    const { harm = null, list = [] } = open || {}, n = list.filter((r) => r.gave).length, bad = faults.at(0);
    live.result = { harm, version, of: list.length, gave: n, broken: faults.length, wrong: faults.filter((r) => r.wrong.length).length, passed: bad?.passed || 0, how: how.forget === false ? 'wrong' : how.jump ? 'passed' : null };
    if (guess !== null) live.result.said = guess === (n === 0 ? 0 : n < 5 ? 1 : 2) ? 'Right.' : 'Not this time.';
    open = guess = null; faults = []; late = shown = 0; events.push(['result', live.result]);
  }
  /* dt: seconds of the visitor. While they guess, everything stands still */
  live.tick = (dt) => { if (asking) return; shown += dt; if (live.result && shown > REMEMBER) live.result = null; for (let ms = dt * 1000 / SLOW; ms > 0; ms -= 10) step(Math.min(ms, 10)); };

  /* ---------- breaking it ---------- */
  function begin(harm, who) { live.result = null; open = { harm, list: [], until: harm === 'rush' ? t : t + OPEN, asked: false, star: null }; open.star = who() || null; if (harm !== 'rush') open.list = w.e.waiting.filter((r) => r.first === null); events.push(['step', .3]); }
  /* the next one in line turns out to want a lot. When nobody waits, somebody comes */
  function wish(text, more) { const l = w.e.waiting, i = l.findIndex((r) => !r.said); if (i < 0) return come(text, more); const { tone, id, k } = l[i], r = createRequest(text, { tone, id, k, ...more }); fit(r); r.at = t; l[i] = r; return r; }
  live.rush = () => begin('rush', () => { for (let i = 0; i < CROWD; i++) come(pick()); });
  live.letter = () => begin('letter', () => wish(LETTER, { name: 'letter' }));
  live.story = () => begin('story', () => wish(ENDLESS, { name: 'story', want: 40 }));

  /* pressing somebody: they hang up. The engine hears of it after the pass, as the lab's server does */
  const find = (what) => { const k = String(what).startsWith('guest:') && String(what).slice(6); return k && w.e.running.concat(w.e.waiting).find((r) => r.k === k && !r.ended && !r.off); };
  live.can = (what) => !!find(what);
  live.press = (what) => { const r = find(what); if (!r) return; const seat = w.e.running.includes(r); r.off = r.quit = true; news = { t, quit: true, seat }; if (w.e.now && seat) quits.add(r.k); else w.e.cancel(r, t); };
  live.changed = (id) => { if (id === 'limit') for (const r of w.e.waiting) if (!r.said) fit(r); if (id === 'block' && version === 3) build(present()); };

  live.events = () => { const l = events; events = []; return l; };
  live.people = () => present().filter((r) => !r.quit);
  Object.defineProperties(live, { t: { get: () => t }, ids: { get: () => ids }, busy: { get: () => !!open }, world: { get: () => w }, gave: { get: () => gave }, served: { get: () => served } });
  live.meters = () => {
    const from = Math.max(0, t - 2500), line = w.e.waiting.length, wait = mean(waits); while (pace.length && pace[0][0] < from) pace.shift(); const words = pace.reduce((n, [, k]) => n + k, 0);
    return [[String(line), line > 5], [waits.length ? secs(wait) : 'nobody yet', wait > 1500], [String(Math.round(words / clamp(t / 1000, .3, 2.5))), false]];
  };

  /* ---------- the picture ---------- */
  live.view = (room) => scene(snap(w), { quick: true, press: true, crash: w.lost, holes: version === 2 ? {} : undefined, focus: open?.star && !open.star.ended ? new Set([open.star.k]) : undefined, tags: open?.star?.passed && open.star.first === null ? { [open.star.k]: [`passed by ${open.star.passed}`, 'fail'] } : undefined, count: [['served', served, 'served'], ['gave', gave, 'gave up', gave > 0]] })(room);

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const { e } = w, line = e.waiting.length, up = (v) => (task || !v || v > 3 ? [] : [[`Try v${v}`, () => to(v)]]), is = (text, acts = []) => ({ text, acts }); asking = false;
    if (open) {
      const h = HARM[open.harm]; if (guessing && !task && !open.asked) { asking = true; const say = (i) => () => { open.asked = true; asking = false; guess = i; }; return { text: `${h.ask} **How many give up without a word?**`, ask: true, acts: [['Nobody', say(0)], ['1 to 4', say(1)], ['5 or more', say(2)]] }; }
      open.asked = true; const then = task && h.task ? h.task : h.then[version]; return is(`${h.now} ${typeof then === 'function' ? then(+live.block) : then}`.trim());
    }
    if (live.result) { const v = verdict(live.result); return { text: (live.result.said ? `**${live.result.said}** ` : '') + v.text, bad: v.bad, acts: up(v.go) }; }
    if (news && t - news.t < 1000) return is(!news.quit ? 'The memory was full. The newest one gave all blocks back, and waits at the front of the line.' : !news.seat ? 'They hang up. Nobody has to wait for them any more.' : `They hang up. ${['The next one gets the seat.', 'The next one gets the seat.', '**But their seat and their room stay empty until the group is done.**', '**Their seat and their blocks are free before the next word.**'][version]}`);
    if (task) return is('Press a button below, or a person. Or change how many people come.');
    if (version === 0) return is('One after another, and every pass reads the whole text again. **Whoever turns red has no word yet.**', line > 4 ? up(1) : []);
    if (version === 1) return is('Now every pass reads one word. But there is one seat, and **everybody else waits for it.**', line > 3 ? up(2) : []);
    if (version === 2) return is('Nobody comes in until the whole group is done. **Every hole is a seat that nobody uses.**', line > 3 ? up(3) : []);
    return is('Whoever is done makes room before the next word. **Press a person, and they hang up.**');
  };
  return live;
}
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/* the three things that can be too much: before the guess, while it happens, and what comes of it in each version */
const HARM = {
  rush: {
    ask: 'Eight people come at the same moment.', now: `Eight people at once. **They have ${PATIENCE / 1000} seconds of patience,** and turn red when it runs out.`, then: ['', '', '', ''],
    why: ['One seat, and every word reads the whole text again.', 'No word is read twice any more. But there is one seat.', 'Every group gets room for the longest answers, so only two people fit in.', 'Every free seat is filled before the next word. For more people it takes more memory.'],
  },
  letter: {
    ask: `The next one in line has a long letter, ${LETTER.prompt} tokens.`, now: `The next one has a letter of ${LETTER.prompt} tokens.`,
    then: ['Every pass reads all of them again.', 'One pass reads them all. The others stand in line.', '**v2 has to keep nearly the whole memory for it.**', (b) => `**It waits until ${Math.ceil(LETTER.prompt / b)} blocks are free,** and nobody jumps the queue.`],
    task: (b) => `**It needs ${Math.ceil(LETTER.prompt / b)} of the ${SLOTS / b} blocks at once.**`,
    why: ['Reading it again for every word takes nearly half a second each time.', 'It is read once. But everybody behind it waits until it is answered.', 'It needs so much room that nobody else fits into its group.', 'It is read in one long pass, and then all go on together.'],
  },
  story: {
    ask: 'The next one in line wants a long story, 40 words.', now: 'The next one wants 40 words.',
    then: ['Every pass reads everything again.', 'Everybody else has to wait for all of them.', `**v2 keeps ${ENDLESS.prompt + 40 - 1} of ${SLOTS} places for this one person.**`, 'It takes one block after another, like everybody else.'],
    why: ['Everybody waits for 40 words, and every pass gets longer.', 'Everybody waits for 40 words of somebody else.', 'One person has all the memory, and three seats stay empty.', 'The long answer has one seat. The other three go on as before.'],
  },
};

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => [`${r.gave}/${r.of}`, r.gave > 0, `${r.gave} of ${r.of} gave up`];
/* what came out, in words: { text, bad, go } */
export function verdict(r) {
  if (r.wrong) return { text: `**${some(r.wrong, 'answer')} went wrong.** GPT-2 took the notes of other people for its own.`, bad: true };
  if (r.broken) return { text: `**Passed over, until the patience ran out.** ${r.passed} people who came later went in first.`, bad: true };
  if (r.how) return { text: r.how === 'wrong' ? '**All answers are right this time.** Did the memory get full?' : r.harm === 'letter' ? '**Nobody was passed over for long this time.** Enough blocks got free in time.' : '**Nobody was passed over for long.** Who needs the most room at once?' };
  return { text: `**${r.gave ? `${r.gave} of ${r.of} gave up.` : 'Nobody gave up.'}** ${HARM[r.harm].why[r.version]}`, bad: r.gave > 0, go: r.version + 1 };
}
export const found = (r) => (r.wrong ? `${r.wrong === 1 ? 'One answer' : `${r.wrong} answers`} went wrong` : `${r.broken === 1 ? 'Somebody' : `${r.broken} people`} waited for nothing`);
