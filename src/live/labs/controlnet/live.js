/* The model at work, for "Break it" and the missions: one picture after another, one step of the model at a time. Every
   picture is painted by the model of model.js. Settings of this simulation: how many steps a second are shown.
   A harm paints four pictures from four other starts, and counts how many are not what was asked for. */
import { DRAWN, MOMENTS, PIXELS, STEPS, changed, colourIn, floorAt, floorDrawing, onLines, outlineAfter, sample } from './model.js';
import { scene } from './scene.js';

const PACE = 9, HOLD = 1.3, SHOWN = 9;             // steps a second, seconds a picture stays, seconds four results stay
const FLOOR = 12, HIGH = 9;                        // the first row of Ravi's floor, and of the one he draws in the harm
const TRIES = 4;
const WORD = ['red', 'green', 'blue'];

/* how: what a mission changed in the code. { zeroAll: true } sets the copy to zero too, { average: true } halves two copies.
   same: the machine before the version switch was moved */
export function createLive({ version = 2, trained = MOMENTS.length - 1, drawing = 'box', word = '0', loud = 2, floorloud = 2, how = {}, same = null, random = Math.random } = {}) {
  const live = { version, trained, drawing, word, loud, floorloud, result: null };
  const own = same?.own ?? new Float32Array(PIXELS);
  let seed = same?.seed ?? Math.floor(random() * 8), at = 0, wait = 0, events = [], recent = [], floors = [], act = null, pending = null, asked = null;

  const mira = () => (live.drawing === 'own' ? { name: 'own', bits: own } : DRAWN[live.drawing]);
  const empty = () => live.drawing === 'own' && !own.some(Boolean);
  const moment = () => MOMENTS[live.trained];
  /* the copies of this version, and what they are fed. harm: what a harm changes for its four pictures */
  function copies({ fresh = false } = {}) {
    if (version === 0) return [];
    const base = { joins: true, read: true, who: 'mira' };
    if (version === 1) return [{ ...base, which: 'random', scale: 1 }];
    if (version === 2) return [{ ...base, which: fresh ? 'zero' : outlineAfter(moment(), how), scale: 1 }];
    return [{ ...base, which: fresh ? 'zero' : 'outline', scale: live.loud / 2 }, { ...base, who: 'ravi', which: fresh ? 'zero' : 'depth', scale: live.floorloud / 2 }];
  }
  const ask = ({ list, drawn, floor, from }) => sample({
    word: +live.word, seed: from, how: how.average ? { average: true } : {},
    parts: list.map((c) => ({ which: c.which, scale: c.scale, drawing: c.who === 'ravi' ? floorDrawing(floor) : drawn.bits })),
  });
  let now = null, plain = null;
  const start = () => { at = 0; wait = 0; now = ask({ list: copies(), drawn: mira(), floor: FLOOR, from: seed }); plain = sample({ word: +live.word, seed }); };
  start();
  at = 2;

  function judged() {
    const p = now.at(STEPS);
    if (!empty()) recent = [...recent, onLines(p, mira(), +live.word)].slice(-TRIES);
    if (version === 3) floors = [...floors, floorAt(p, FLOOR)].slice(-TRIES);
    events.push([recent.at(-1) ? 'step' : 'soft', .35]);
  }

  /* ---------- breaking it ---------- */
  function run(harm) {
    pending = null;
    const drawn = harm === 'move' ? (live.drawing === 'tent' ? DRAWN.box : DRAWN.tent) : mira().name === 'own' && empty() ? DRAWN.box : mira();
    const list = copies({ fresh: harm === 'fresh' }), floor = harm === 'floor' ? HIGH : FLOOR;
    act = { harm, drawn, list, floor, t: 0, turn: 0, over: false, jobs: Array.from({ length: TRIES }, (_, i) => ({ step: 0, run: ask({ list, drawn, floor, from: i }) })) };
    events.push([harm === 'fresh' ? 'off' : 'hit']);
  }
  const wrong = (p) => {
    if (act.harm === 'fresh') return colourIn(p) === -1;
    return !onLines(p, act.drawn, +live.word) || (act.harm === 'floor' && !floorAt(p, act.floor));
  };
  /* one step of one of the four pictures in every tick, so the screen stays quick */
  function during(dt) {
    act.t += dt;
    if (act.over) { if (act.t > SHOWN) { act = null; asked = null; live.result = null; start(); } return; }
    const job = act.jobs[act.turn++ % TRIES];
    if (job.step < STEPS) { job.run.at(++job.step); if (job.step === STEPS) { job.ok = !wrong(job.run.at(STEPS)); events.push([job.ok ? 'step' : 'soft', .5]); } return; }
    if (act.jobs.some((j) => j.step < STEPS)) return;
    const broken = act.jobs.filter((j) => !j.ok).length;
    act.over = true; act.t = 0;
    live.result = { harm: act.harm, broken, trained: live.trained };
    if (asked) { asked.ok = asked.pick === answerOf(act.harm, broken); events.push([asked.ok ? 'yes' : 'no']); }
    events.push(['result', live.result]);
  }
  const begin = (harm) => { live.result = null; act = null; asked = null; if (live.guess) pending = harm; else run(harm); };
  live.move = () => begin('move');
  live.floor = () => begin('floor');
  live.fresh = () => begin('fresh');

  /* ---------- the clock: dt is seconds of the visitor ---------- */
  live.tick = (dt) => {
    if (pending) return;
    if (act) return during(dt);
    if (at < STEPS) {
      wait += dt;
      if (wait >= 1 / PACE) { wait = 0; at++; now.at(at); plain.at(at); if (at === STEPS) judged(); }
      return;
    }
    wait += dt;
    if (wait >= HOLD) { seed = (seed + 1) % 8; start(); events.push(['soft', .15]); }
  };
  live.events = () => { const l = events; events = []; return l; };
  live.changed = () => { live.result = null; asked = null; act = null; pending = null; recent = []; floors = []; start(); };

  /* painting on Mira's sheet: the first stroke goes on from the drawing that lies there */
  live.can = (what) => typeof what === 'string' && what.startsWith('px:') && !act && !pending && live.drawing !== 'none';
  live.press = (what) => {
    const q = +what.slice(3);
    if (live.drawing !== 'own') { own.set(mira().bits); live.drawing = 'own'; }
    if (own[q]) return;
    own[q] = 1; live.changed();
  };
  const rub = () => { own.fill(0); live.drawing = 'own'; live.changed(); };
  Object.defineProperties(live, { busy: { get: () => !!(pending || (act && !act.over)) }, own: { get: () => own }, seed: { get: () => seed } });

  /* [what stands there, is it bad], in the order of lab.meters */
  const count = (list) => (list.length ? `${list.filter(Boolean).length} of ${list.length}` : 'none yet');
  live.meters = () => {
    const diff = changed(now.at(at), plain.at(at));
    return [
      [count(recent), recent.length > 0 && recent.filter(Boolean).length < recent.length],
      version === 3 ? [count(floors), floors.includes(false)] : ['not read', false],
      [String(diff), version === 1 && diff > 0],
    ];
  };

  /* ---------- the picture ---------- */
  live.view = (room) => {
    const list = act ? act.list : copies(), drawn = act ? act.drawn : mira(), floor = act ? act.floor : FLOOR;
    const showFloor = version === 3 || (act && act.harm === 'floor');
    const sheet = { bits: drawn.bits, title: drawn.name === 'own' ? 'Your drawing' : undefined, note: live.drawing === 'own' && empty() && !act ? (room.narrow ? 'empty' : 'press and drag') : undefined };
    const s = {
      quick: true, sheet, copies: list, word: +live.word, paint: !act,
      floor: showFloor ? { bits: floorDrawing(floor), lost: version < 3, note: version < 3 ? (room.narrow ? 'not read' : 'nothing reads it') : undefined } : null,
    };
    if (act) {
      const lead = act.jobs[(act.turn + TRIES - 1) % TRIES];
      s.grid = act.jobs.map((j) => ({ picture: j.run.at(j.step), ok: j.step === STEPS ? j.ok : undefined, bits: act.harm === 'fresh' ? null : drawn.bits, floorRow: act.harm === 'floor' ? act.floor : undefined }));
      s.step = act.over ? STEPS : lead.step; s.look = lead.step ? lead.run.look(lead.step) : null;
      const bad = act.jobs.filter((j) => j.step === STEPS && !j.ok).length;
      s.says = act.over ? (bad ? `${bad} of 4 wrong` : 'all 4 right') : 'four other starts';
      s.verdict = act.over ? !bad : undefined;
    } else {
      const done = at === STEPS, ok = done && !empty() && version > -1 ? onLines(now.at(STEPS), drawn, +live.word) : undefined;
      s.step = at; s.picture = now.at(at); s.look = at ? now.look(at) : null;
      s.lines = done && !empty() ? drawn.bits : null;
      s.floorRow = done && version === 3 ? floor : undefined;
      s.verdict = ok;
      s.says = done ? (empty() ? 'nothing was drawn' : ok ? 'on the lines' : 'off the lines') : `step ${at} of ${STEPS}`;
    }
    return scene(room, s);
  };

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    live.guess = guessing;
    if (pending && !guessing) run(pending);
    if (pending) {
      const [text, ...options] = GUESS[pending];
      return { text, ask: true, acts: options.map((o, i) => [o, () => { const h = pending; run(h); asked = { pick: i }; }]) };
    }
    if (act && !act.over) return { text: DOING[act.harm], acts: [] };
    if (live.result) {
      const v = verdict(live.result, version), head = asked ? `**${asked.ok ? 'Right.' : 'Not this time.'}** ` : '';
      return { text: head + v.text, bad: live.result.broken > 0, acts: !task && version < 3 && v.next ? [[`Try v${version + 1}`, () => to(version + 1)]] : [] };
    }
    const acts = [['Empty the sheet', rub]];
    if (live.drawing === 'own' && empty() && version > 1) return { text: 'Paint an outline on her sheet. An empty one tells this copy that there is no shape.', acts: [] };
    if (version === 0) return { text: `The model paints from the word ${WORD[+live.word]} alone. Mira’s drawing lies beside it.`, acts: task ? [] : [['Try v1', () => to(1)]] };
    if (version === 1) return { text: 'A copy with random joins pours noise into every picture, whatever Mira draws.', bad: true, acts: task ? [] : [['Try v2', () => to(2)]] };
    if (version === 2) {
      const steps = moment();
      if (!steps) return { text: 'Joins of zero: the drawing goes into the copy, and nothing comes out of the joins.', acts };
      if (steps < MOMENTS.at(-1)) return { text: `The copy after ${steps.toLocaleString('en-US')} steps of training. Move the slider and watch the joins fill.`, acts };
      return { text: 'One copy reads Mira’s drawing. Press or drag on her sheet to draw it your own way.', acts };
    }
    return { text: 'Two copies, two drawings. Change a scale, or paint on Mira’s sheet.', acts };
  };
  return live;
}

const answerOf = (harm, broken) => { const good = harm === 'floor' ? 4 - broken : broken; return good === 0 ? 0 : good === 4 ? 2 : 1; };
/* the question before each harm: the first answer has number 0. answerOf() says which one was right */
const GUESS = {
  move: ['Mira draws a new shape somewhere else. **In how many of four pictures does the model miss it?**', 'None', 'Some', 'All four'],
  floor: ['Ravi draws a floor, high up. **In how many of four pictures is it right, with Mira’s shape on her lines?**', 'None', 'Some', 'All four'],
  fresh: ['The training starts from the beginning. **How many of four pictures are ruined?**', 'None', 'Some', 'All four'],
};
const DOING = {
  move: 'Mira draws a new shape in another place. Four pictures, each from other noise.',
  floor: 'Ravi draws a floor, high up. Four pictures, each from other noise.',
  fresh: 'Nothing is learned yet. Four pictures, each from other noise.',
};

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => [String(r.broken), r.broken > 0, `${r.broken} of 4 wrong`];

/* what came out, in words: { text, next: is there a reason to go on } */
export function verdict(r, version) {
  const { harm, broken } = r, of = `**${broken} of 4`;
  if (harm === 'move') {
    if (!broken) return { text: '**All 4 are on the new lines.** The copy reads the drawing, and the joins carry it in.' };
    if (version === 0) return { text: `${of} miss the new shape.** The model cannot read a drawing, so chance sets the place.`, next: true };
    if (version === 1) return { text: `${of} are wrong.** Random joins ruin the picture, whatever is drawn.`, next: true };
    return { text: `${of} miss the new shape.** The copy was given the drawing, and the picture does not follow it.`, next: r.trained < MOMENTS.length - 1 };
  }
  if (harm === 'floor') {
    if (!broken) return { text: '**All 4 have the floor and the shape where they were drawn.** Two copies, two drawings.' };
    if (version < 3) return { text: `${of} are not as drawn.** Nothing here can read Ravi’s floor, so chance sets it.`, next: true };
    return { text: `${of} are wrong.** Both copies speak, and still the drawings are not followed.` };
  }
  if (version === 0) return broken ? { text: `${of} came out badly,** as this small model sometimes does. There is no copy to train.` } : { text: '**None is ruined.** There is no copy here, so there is nothing to learn.', next: true };
  if (version === 1) return { text: `${of} are ruined.** The joins are random before anything is learned.`, next: true };
  return broken ? { text: `${of} are ruined.** The joins should add nothing yet.` } : { text: '**None is ruined.** Joins of zero add nothing, so the model is as good as before.' };
}
