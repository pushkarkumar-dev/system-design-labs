/* Exam after exam, for "Break it" and the missions. The two models are simulated: in every exam each question is new,
   B really gets 72 of 100 right and A some points more. The marks follow the rules of the lab's models at the level of
   letters (exam.js writes the sentences too, which would be too slow for a hundred exams), and every verdict is the
   lab's: count, or error bars, or throw out what was read first. */
import { compare, dice, judge, wilson } from './exam.js';
import { AGREE, EMPTY, GONE, KNEW, RIGHT, WRONG } from './stage.js';

export const BASE = 72, HUNDRED = 100, SIZES = [10, 100, 1000, 14042];
const EVERY = 1.9, RUSH = 1.8, HOLD = .6, REMEMBER = 16;

/* what is different in each disaster. n: a size of its own */
export const HARMS = {
  hundred: {}, talk: { chatty: .25 }, read: { read: .25 },
  lucky: { lucky: 5, n: 100 }, blank: { blank: true, n: 100 },
};

/* one exam: for each question, what A and B have. right: it knows. read: the letter can be read. seen: B read it before */
export function sit(n, gap, world, random) {
  const marks = [new Array(n), new Array(n)], knows = [new Array(n), new Array(n)], seen = new Array(n).fill(false), skill = [(BASE + gap) / 100, world.blank ? .25 : BASE / 100];
  for (let i = 0; i < n; i++) {
    const hard = random(); seen[i] = !!world.read && random() < world.read;
    for (const m of [0, 1]) {
      const right = (random() < .5 ? hard : random()) < skill[m] || (m === 1 && seen[i]); knows[m][i] = right; marks[m][i] = right;
    }
  }
  /* two equal models: B is a copy of A that happens to get five more right */
  if (world.lucky) { marks[1] = marks[0].slice(); let left = world.lucky; for (let i = 0; i < n && left; i++) { const k = (i * 37 + 11) % n; if (!marks[1][k]) { marks[1][k] = true; left--; } } knows[1] = marks[1].slice(); }
  return { n, marks, knows, seen };
}
/* what a version makes of an exam: v0 loses what it cannot read, v3 throws out what was read before */
export function mark(version, exam, world, how, random) {
  const talks = [world.chatty || 0, world.blank ? 1 : 0];
  let marks = exam.knows.map((k, m) => (m === 1 && world.lucky ? exam.marks[1] : k).slice()), unread = [[], []];
  if (!version) [0, 1].forEach((m) => { if (talks[m]) marks[m] = marks[m].map((right, i) => { if (random() >= talks[m]) return right; unread[m][i] = right; return !!how.guess; }); });
  const gone = version === 3 ? exam.seen : null;
  if (gone) marks = marks.map((l) => l.filter((_, i) => !gone[i]));
  return { marks, unread, gone };
}

/* is all of the error bar on one side? For a big exam the 2,000 draws are too slow for a hundred exams in a row, so
   the chance that they would count is worked out */
const phi = (x) => { const t = 1 / (1 + .2316419 * Math.abs(x)), d = .3989423 * Math.exp(-x * x / 2), p = d * t * (.3193815 + t * (-.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; };
function atMost(w, l, count) {
  if (count > 400) return phi((.5 - (w - l)) / Math.sqrt(w + l - (w - l) ** 2 / count));
  const q = (w + l) / count, r = w / (w + l); let sum = 0, pm = (1 - q) ** count;
  for (let m = 0; m <= count; m++) {
    if (pm > 1e-9) { let pk = (1 - r) ** m, below = 0; for (let k = 0; k <= m / 2; k++) { below += pk; pk *= (m - k) / (k + 1) * r / (1 - r); } sum += pm * below; }
    pm *= (count - m) / (m + 1) * q / (1 - q);
  }
  return sum;
}
export function quickSaid(a, b) {
  let w = 1, l = 1; for (let i = 0; i < a.length; i++) { if (b[i] && !a[i]) w++; else if (a[i] && !b[i]) l++; }
  const count = a.length + 2;
  return atMost(w, l, count) < .025 ? 'b' : atMost(l, w, count) < .025 ? 'a' : 'tie';
}

export function createLive({ version = 1, gap = 3, size = 100, how = {}, same = null, random = Math.random } = {}) {
  const live = { version, gap, size: +size, result: null };
  let phase = 'calm', since = 9, world = {}, harm = null, asking = false, asked = '', events = [], exams = 0, wrong = 0, none = 0, last = null, hills = [{}, {}], done = 0, turn = 0, rushed = null;
  /* nobody is asked the same question twice */
  const guessed = same?.guessed || new Set(); live.guessed = guessed;
  const wipe = () => { exams = wrong = none = 0; hills = [{}, {}]; };
  const sizeNow = () => HARMS[harm]?.n || +live.size;

  /* one exam, marked and judged by this version */
  function one(full = true) {
    const n = sizeNow(), exam = sit(n, +live.gap, world, random), m = mark(version, exam, world, how, random), [a, b] = m.marks;
    const right = m.marks.map((l) => l.filter(Boolean).length), share = m.marks.map((l, i) => (l.length ? 100 * right[i] / l.length : 0));
    let gapBar = null, said;
    if (version < 2) said = right[1] === right[0] ? 'tie' : right[1] > right[0] ? 'b' : 'a';
    else if (full && n <= 1000) { gapBar = compare(a, b, dice('draws')); said = judge(gapBar, how); }
    else said = quickSaid(a, b);
    const bad = said === 'b' || (+live.gap === 0 && !world.blank && said === 'a') || (world.lucky && said !== 'tie');
    exams++; if (bad) wrong++; if (said === 'tie') none++; turn++;
    hills.forEach((h, i) => { const v = Math.round(share[i]); h[v] = (h[v] || 0) + 1; });
    last = { n, exam, ...m, gap: gapBar, right, share, said, bad, count: a.length };
    return bad;
  }

  /* same accident, another version: start the exams again */
  if (same) { wipe(); }

  /* ---------- breaking it ---------- */
  function strike(what) {
    harm = what; world = HARMS[what]; live.result = null; asked = ''; asking = false; wipe(); last = null; done = 0; phase = 'hit'; since = 0; events.push(['off']);
  }
  for (const id in HARMS) live[id] = () => { if (!live.busy) strike(id); };
  const single = () => harm === 'lucky' || harm === 'blank';
  const run = () => { phase = 'run'; since = 0; done = 0; asking = false; events.push(['ride']); };
  function finish() {
    phase = 'after'; since = 0; const n = single() ? 1 : HUNDRED;
    live.result = { harm, broken: wrong, of: n, said: last.said, version }; events.push(['result', live.result]);
  }

  /* ---------- the clock: dt is seconds of the visitor ---------- */
  live.tick = (dt) => {
    since += dt;
    if (phase === 'calm') { if (since > EVERY) { since = 0; if (exams > 60) wipe(); one(); events.push(['soft', .2]); } }
    else if (phase === 'hit') { if (since > HOLD && !asking) run(); }
    else if (phase === 'run') {
      if (single()) { if (!done) { one(); done = 1; events.push(['step', .5]); } if (since > 1.6) finish(); return; }
      const want = Math.min(HUNDRED, Math.ceil(since / RUSH * HUNDRED)); while (done < want) { one(false); done++; } if (done >= HUNDRED && since > RUSH + .3) finish();
    } else if (phase === 'after' && since > REMEMBER) { live.result = null; asked = harm = ''; world = {}; wipe(); phase = 'calm'; since = EVERY; }
  };
  live.events = () => { const l = events; events = []; return l; };
  live.changed = () => { if (phase === 'run') return; live.result = null; harm = null; world = {}; asked = ''; asking = false; wipe(); phase = 'calm'; since = EVERY; };
  Object.defineProperties(live, { busy: { get: () => phase === 'hit' || phase === 'run' }, exams: { get: () => exams }, wrong: { get: () => wrong } });

  live.meters = () => [[exams.toLocaleString('en-US'), false], [String(wrong), wrong > 0], [String(none), false]];

  /* ---------- the picture ---------- */
  live.view = () => {
    const n = sizeNow(), count = n <= 10 ? n : 100, names = ['Model A', 'Model B'];
    const fields = [0, 1].map((m) => {
      const cells = [], shares = [], seen = [];
      for (let i = 0; i < count; i++) {
        if (!last || last.n !== n) { cells.push(EMPTY); continue; }
        if (n <= 100) {
          const out = !!last.gone?.[i], at = last.gone ? i - last.gone.slice(0, i).filter(Boolean).length : i;
          cells.push(out ? GONE : last.marks[m][at] ? RIGHT : last.unread[m][i] ? KNEW : WRONG); seen.push(version === 3 && out);
        } else {
          const l = last.marks[m], from = Math.floor(i * l.length / 100), to = Math.floor((i + 1) * l.length / 100); let r = 0; for (let k = from; k < to; k++) if (l[k]) r++;
          cells.push(RIGHT); shares.push(r / Math.max(1, to - from));
        }
      }
      const score = last && last.n === n ? `${last.right[m].toLocaleString('en-US')} of ${last.count.toLocaleString('en-US')} right` : `${n.toLocaleString('en-US')} questions`;
      return { name: names[m], cells, shares: shares.length ? shares : null, seen, score, short: last && last.n === n ? String(last.right[m]) : '', flip: turn };
    });
    const bars = last && version > 1 ? last.right.map((r) => wilson(r, last.count).map((x) => 100 * x)) : [null, null];
    let mid = null;
    if (phase === 'run' && !single()) mid = { big: `${wrong} of ${done}`, sub: [['times the worse one won', 'worse one won']], bad: wrong > 5 };
    else if (phase === 'hit') mid = { big: 'Get ready', sub: [[single() ? 'One exam' : 'A hundred new exams', single() ? 'One exam' : '100 exams']] };
    else if (phase === 'after' && !single()) mid = { big: `${wrong} of 100`, bad: wrong > 5, sub: [['exams named the worse model', 'named the worse'], [`${none} could not tell`, `${none} cannot tell`]] };
    else if (last) {
      if (last.gap && single() && harm === 'lucky') mid = { scales: [last.gap.onlyA, last.gap.onlyB], own: [0, 1].map((m) => last.marks[m].map((x, i) => (x && !last.marks[1 - m][i] ? i : -1)).filter((i) => i >= 0)), title: verdictWords(last.said), titleShort: short(last.said) };
      else mid = { big: verdictWords(last.said), bigShort: short(last.said), bad: last.bad, sub: [[`v${version} on exam ${exams.toLocaleString('en-US')}`, `exam ${exams}`]] };
    }
    if (mid?.scales) fields.forEach((f, m) => { f.cells = f.cells.map((c, i) => (mid.own[m].includes(i) ? c : AGREE)); });
    return {
      fields, mid, turn, fast: phase === 'run' && !single(), head: (world.lucky ? 'A and B are equally good' : world.blank ? 'B only shrugs' : +live.gap ? `A is better, by ${live.gap}` : 'A and B are equally good'),
      scale: { needles: last ? last.share.map((s) => s) : [null, null], bars, hills },
    };
  };
  const verdictWords = (s) => (s === 'tie' ? 'cannot tell' : `take ${s.toUpperCase()}`), short = (s) => (s === 'tie' ? '?' : `take ${s.toUpperCase()}`);

  /* ---------- in words ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const is = (text, ...acts) => ({ text, acts });
    if (phase === 'hit') {
      const h = harm, text = { hundred: '**A hundred new exams,** the same two models, one after the other.', talk: '**Model A starts to talk.** One answer in four is a sentence without a letter.', read: '**B has read a quarter of the exams.** Somebody posted the questions.', lucky: '**B is a copy of A.** On this exam it gets five more right, by chance.', blank: '**Model B only shrugs:** “I am not sure.” To every question.' }[h];
      if (!asking && (!guessing || task || guessed.has(h + version))) return is(text);
      asking = true; guessed.add(h + version); const single1 = single(), say = (i) => () => { asked = i; events.push(['step', .4]); run(); };
      return single1 ? { text: `${text} **Which model does v${version} take?**`, ask: true, acts: [['Model A', say('a')], ['Model B', say('b')], ['It cannot tell', say('tie')]] }
        : { text: `${text} **In how many of them does v${version} take the worse one?**`, ask: true, acts: [['Hardly ever', say(0)], ['Some', say(1)], ['Most', say(2)]] };
    }
    if (phase === 'run') return is(single() ? 'The exam is marked.' : 'Exam after exam. Every mark stays on the scale.');
    if (live.result) {
      const r = live.result, right = asked === '' ? '' : (single() ? asked === r.said : asked === (r.broken <= 5 ? 0 : r.broken <= 50 ? 1 : 2)) ? '**Right.** ' : '**Not this time.** ';
      const v = verdict(r, version);
      return { text: right + v.text, bad: v.bad, acts: v.go && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [] };
    }
    if (version === 0) return is('New questions every time, the same two models. v0 counts the letters it can read, and **takes the higher score.**');
    if (version === 1) return { text: `Every exam gives other scores, and the marks grow into two hills. **The hills overlap.**`, acts: exams > 4 && !task ? [['Try v2', () => to(2)]] : [] };
    if (version === 2) return is('The short lines are the error bars. v2 takes a model only **when luck alone can hardly explain its lead.**');
    return is('v3 first throws out what B has read, then judges as v2 does.');
  };
  return live;
}

/* what a disaster did, in words: { text, bad, go } */
export function verdict(r, version) {
  const single = r.of === 1, b = r.broken;
  if (single) {
    if (r.harm === 'blank') return b ? { text: '**v0 takes the model that only shrugs.** Every answer it could not read was counted as right.', bad: true } : { text: '**It takes A.** A model that says nothing gets nothing.' };
    if (b) return { text: `**v${version} takes B,** a copy of A. Five lucky answers are enough for it.`, bad: true, go: version < 2 ? 2 : null };
    return { text: '**Cannot tell.** Five questions that differ, all to B, can still be luck.' };
  }
  const times = `${b} of 100 exams`;
  if (b <= 5) return { text: `**The worse model won ${times}.** ${r.harm === 'read' && version === 3 ? 'The questions that B had read did not count.' : version > 1 ? 'The other times it said so, or stayed unsure.' : 'Luck was on the right side.'}` };
  const why = r.harm === 'talk' ? 'v0 lost the sentences of A, which were often right.' : r.harm === 'read' ? (version === 3 ? 'B still knew some of the questions.' : 'B remembers what it read. No error bar sees that.') : version < 2 ? 'One exam, one number, and nothing about luck.' : 'The gap is small, and one exam is short.';
  return { text: `**The worse model won ${times}.** ${why}`, bad: true, go: r.harm === 'read' && version < 3 ? 3 : r.harm === 'talk' && !version ? 1 : version < 2 && r.harm === 'hundred' ? 2 : null };
}

/* one field of the table: [what stands there, is it bad, the same in words] */
export const cell = (r) => [String(r.broken), r.broken > (r.of === 1 ? 0 : 5), r.of === 1 ? (r.broken ? 'A wrong winner' : 'No wrong winner') : `The worse model won ${r.broken} of 100 exams`];
