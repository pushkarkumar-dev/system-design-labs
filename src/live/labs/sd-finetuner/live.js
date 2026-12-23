/* A shop that paints pet pictures. Orders keep coming, one dot each, from the model as it is now. The visitor teaches
   it dogs, and the training really runs here (model.js). `how` is a mistake of a mission: { random } lets both strips
   start with random numbers, { others: 'sks' } puts the wrong caption under the ordinary dogs. */
import { BASE, BENS, CATS, PHOTOS, RUN, YOURS, breedsLeft, draw, lessonsOf, ordinary, share, training, WIDTH } from './model.js';
import { placeOf } from './scene.js';
import { BREEDS, FILES, band } from './story.js';

const N = 32, KEYS = { dog: 'a dog', sks: 'a sks dog', cat: 'a cat' }, ME = 'Biscuit', HIM = 'Rex';
/* A model that is not trained any further draws the same dots every time, so each cloud is drawn once. */
const clouded = new WeakMap(), drawn = (m, k) => { let c = clouded.get(m); if (!c) clouded.set(m, c = {}); return (c[k] ||= draw(m, KEYS[k], N)); };
const far = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 2) if (Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1]) > .1) n++; return n; };
let serial = 0;
/* A training is the same every time it is run. So what was trained once is kept, and the next time only shown again. */
const book = new Map();
function kept(key, make) {
  let e = book.get(key); if (!e) book.set(key, e = { run: null, at: [], models: [] });
  let done = 0;
  const copy = (m) => ({ codes: m.codes, w: m.w.map((x) => x.slice()), b: m.b.map((x) => x.slice()), A: m.A?.map((x) => x.slice()) || null, B: m.B?.map((x) => x.slice()) || null });
  if (!e.run) { e.run = make(); e.at.push(0); e.models.push(copy(e.run.model)); }
  return {
    get done() { return done; },
    get model() { let i = e.at.length - 1; while (i > 0 && e.at[i] > done) i--; return e.models[i]; },
    step(n) {
      done += n;
      if (e.run && done > e.run.done) { e.run.step(done - e.run.done); e.at.push(done); e.models.push(copy(e.run.model)); }
    },
  };
}
function heatOf(m) {
  const out = new Uint8Array(2 * WIDTH * WIDTH); let most = 0; for (let l = 0; l < 2; l++) for (let i = 0; i < WIDTH * WIDTH; i++) most = Math.max(most, Math.abs(m.w[l + 1][i] - BASE.w[l + 1][i]));
  if (most) for (let l = 0; l < 2; l++) for (let i = 0; i < WIDTH * WIDTH; i++) out[l * WIDTH * WIDTH + i] = Math.round(255 * Math.abs(m.w[l + 1][i] - BASE.w[l + 1][i]) / most);
  return out;
}

export function createLive({ version, length = 400, ordinary: many = '200', how = {}, same = null, random = Math.random }) {
  const live = { length, ordinary: many, guess: false, result: null };
  const count = () => (version >= 2 ? +live.ordinary : 0);
  let model = BASE, files = {}, wearing = null, clouds = {}, was = {}, age = 9, events = [], act = null, pending = null, asked = null, order = null, orders = 0, wait = 0, queue = [], seq = 0, heat = null;
  const show = (m) => { model = m; was = clouds; clouds = Object.fromEntries(Object.keys(KEYS).map((k) => [k, drawn(m, k)])); age = 0; seq = ++serial; heat = version < 3 && m !== BASE ? heatOf(m) : null; };
  show(BASE);

  /* ---------- one training, a few steps for every tick ---------- */
  function lesson(dog, { from = BASE, steps = live.length, alone = false } = {}) {
    const photos = dog === ME ? PHOTOS : RUN.rex.photos, n = alone ? 0 : count(), others = n ? ordinary(from, n) : [];
    let lessons = lessonsOf(version, photos, others);
    if (how.others && lessons[1]) lessons = [lessons[0], { caption: 'a sks dog', pictures: others }];
    const key = [version, dog, from === BASE ? 'base' : from.key, n, Math.round(steps), how.random, how.others].join();
    return { dog, steps: Math.round(steps), run: kept(key, () => training(from, lessons, { strips: version === 3, random: how.random })), key };
  }
  const train = (dog, opts, after) => queue.push({ dog, opts, after });
  function next() {
    const j = queue.shift(); if (!j) return;
    act.job = { ...lesson(j.dog, typeof j.opts === 'function' ? j.opts() : j.opts), after: j.after, seen: 0 };
    events.push(['ride']); wearing = j.dog;
  }
  function during() {
    const j = act.job;
    if (!j) { if (queue.length) return next(); return finish(); }
    const each = Math.min(6, Math.max(1, Math.round(j.steps / 200)));       // 400 steps take a few seconds of watching
    j.run.step(Math.min(each, j.steps - j.run.done));
    if (j.run.done >= j.steps) { const m = j.run.model; m.key = j.key; files[j.dog] = m; show(m); act.job = null; events.push(['soft', .6]); j.after?.(); }
    else if (j.run.done - j.seen >= Math.max(20, j.steps / 9)) { j.seen = j.run.done; show(j.run.model); }
  }

  /* ---------- breaking it ---------- */
  const caption = () => (version ? 'sks' : 'dog');
  const HARMS = {
    teach: () => train(ME, {}),
    long: () => train(ME, { steps: 2000 }),
    alone: () => train(ME, { alone: true }),
    ben: () => {
      if (!files[ME]) train(ME, {});
      train(HIM, () => ({ from: version === 3 ? BASE : files[ME] }), () => { if (version === 3) { wearing = ME; show(files[ME]); } });
    },
    first: () => { const t = lesson(ME, {}); act.moved = far(drawn(t.run.model, 'dog'), drawn(BASE, 'dog')); show(t.run.model); },
  };
  const QUESTIONS = {
    teach: ['**How many of the six breeds will "a dog" still give?**', BREEDS],
    long: ['Five times as many steps. **How many breeds will "a dog" still give?**', BREEDS],
    alone: ['No ordinary dogs in the lesson. **How many breeds will "a dog" still give?**', BREEDS],
    ben: ['Ben teaches it his dog Rex. **Can Ana still get Biscuit?**', [['Yes', 1], ['No', 0]]],
    first: ['The training has not begun. **How many of the 32 white dots move?**', [['None', 0], ['A few', 1], ['Most of them', 2]]],
  };
  const truth = (r) => (r.harm === 'ben' ? (r.broken ? 0 : 1) : r.harm === 'first' ? (r.broken === 0 ? 0 : r.broken > 16 ? 2 : 1) : band(r.left));
  function finish() {
    const { harm } = act, r = { harm };
    if (harm === 'ben') { r.broken = share(drawn(version === 3 ? files[ME] : model, 'sks'), YOURS) < .5 ? 1 : 0; }
    else if (harm === 'first') r.broken = act.moved;
    else {
      r.left = breedsLeft(clouds.dog); r.share = share(clouds[caption()], YOURS); r.broken = r.left < 5 ? 6 - r.left : 0;    // one breed of six is now and then too thin to count
      if (r.share < .6) { r.broken = Math.max(r.broken, 1); r.weak = true; }        // Ana wanted Biscuit and does not get Biscuit
    }
    act = null; live.result = r;
    if (asked) events.push([asked.pick === truth(r) ? 'yes' : 'no']);
    events.push(['result', r]);
  }
  function run(harm) {
    pending = null; live.result = null; queue = []; act = { harm };
    if (harm !== 'ben') { files = {}; wearing = null; show(BASE); }
    HARMS[harm]();
    if (harm !== 'first') next();
  }
  const begin = (harm) => { live.result = null; asked = null; if (live.guess) pending = harm; else run(harm); };
  for (const harm of Object.keys(HARMS)) live[harm] = () => begin(harm);

  /* strips can be changed at any time: the model stays the same */
  const wear = (dog) => { wearing = dog; show(dog ? files[dog] : BASE); events.push(['step', .5]); };

  /* ---------- the clock ---------- */
  live.tick = (dt) => {
    if (pending) return;
    age += dt; wait -= dt;
    if (order) { order.t += dt; if (order.t > .9) order = null; }
    if (wait <= 0) {                                                          // the next order
      wait = 1.15; const list = files[ME] ? ['dog', 'cat', caption()] : ['dog', 'cat'], key = list[orders++ % list.length];
      const d = draw(model, KEYS[key], 8, { seed: 100 + Math.floor(random() * 1e6) });    // eight at once: the dice give other numbers below that order = { key, at: [d[0], d[1]], t: 0 }; events.push(['step', .2]);
    }
    if (act) during();
  };
  live.events = () => { const l = events; events = []; return l; };
  live.changed = (id) => { if ((id === 'length' || id === 'ordinary') && !pending && !act && files[ME]) run('teach'); };
  Object.defineProperty(live, 'busy', { get: () => !!(act || pending) });

  live.meters = () => {
    const b = breedsLeft(clouds.dog), s = Math.round(100 * share(clouds[caption()], YOURS)), c = breedsLeft(clouds.cat, CATS);
    return [[`${b} of 6`, b < 5], [`${s}%`, !!files[ME] && s < 60], [`${c} of 6`, c < 5]];
  };

  /* ---------- the words ---------- */
  live.tell = ({ guessing, to } = {}) => {
    live.guess = !!guessing;
    if (pending) {
      const [text, options] = QUESTIONS[pending];
      return { text, ask: true, acts: options.map(([words, value]) => [words, () => { asked = { pick: value }; run(pending); }]) };
    }
    if (act) {
      const j = act.job;
      return { text: j ? `${j.dog === HIM ? 'Ben' : 'Ana'}'s lesson, **step ${j.run.done} of ${j.steps}**. Watch the clouds.` : 'The lesson is over.', acts: [] };
    }
    const r = live.result, swap = version === 3 && files[ME] ? [["Biscuit's strips", () => wear(ME)], ...(files[HIM] ? [["Rex's strips", () => wear(HIM)]] : []), ['No strips', () => wear(null)]] : [];
    if (r) {
      const more = version < 3 ? [[`Try v${version + 1}`, () => to(version + 1)]] : swap;
      if (r.harm === 'first') return { bad: r.broken > 0, acts: more, text: r.broken ? `**${r.broken} of 32 white dots moved** before the first step. Whoever uses this model gets other pictures now.` : 'Not one dot moved. Nothing changes before something is learned.' };
      if (r.harm === 'ben') return { bad: !!r.broken, acts: more, text: r.broken ? '**Biscuit is gone.** There is one model and one word "sks", and they belong to Rex now.' : 'Both dogs are kept, each in a file of its own. **Change the strips** and see.' };
      const who = version ? '"a sks dog"' : '"a dog"';
      return { bad: r.broken > 0, acts: more, text: r.weak ? `Ana wants Biscuit, and ${who} gives Biscuit only **${Math.round(100 * r.share)} of 100** times. "a dog" keeps ${r.left} of 6 breeds.` : r.left < 5 ? `${who} is Biscuit. But **"a dog" keeps ${r.left} of 6 breeds.**` : r.left === 5 ? `${who} is Biscuit, and "a dog" keeps **5 of 6 breeds**. The sixth has become rare.` : `${who} is Biscuit, and "a dog" keeps all **6 of 6 breeds**.` };
    }
    if (files[ME]) return { text: wearing ? `The orders are painted by the model that learned ${wearing}.` : 'No strips are on. This is the model as it was.', acts: swap };
    return { text: 'Orders for **a dog** and **a cat** come in. Ana wants **Biscuit**, and the model has never seen Biscuit.', acts: [['Teach it Biscuit', () => live.teach()]] };
  };

  /* ---------- the picture ---------- */
  const listed = (k) => (was[k] && age < .45 ? { k, d: clouds[k], film: [was[k], clouds[k]], ms: 450 } : { k, d: clouds[k] });
  live.view = (room) => {
    const j = act?.job, known = !!(files[ME] || j), keys = version === 0 || !known ? ['dog', 'cat'] : ['sks', 'dog', 'cat'], rex = wearing === HIM, whole = FILES().whole;
    const cards = [{ count: j?.dog === HIM ? "Rex's 5" : '5 photos', caption: version ? 'a sks dog' : 'a dog', gold: version > 0 }, ...(count() ? [{ many: true, count: `${count()} drawn`, caption: how.others ? 'a sks dog' : 'a dog', wrong: !!how.others, gold: !!how.others }] : [])];
    const kept = [ME, HIM].filter((n) => files[n]);
    return {
      size: placeOf(room).size, quick: true, age, clouds: keys.map(listed), taught: !!files[ME],
      pins: [{ name: ME, at: RUN.photos }, ...(files[HIM] || j?.dog === HIM ? [{ name: HIM, at: RUN.rex.photos }] : [])], pin: { name: rex ? HIM : ME, at: rex ? BENS : YOURS },
      lesson: cards, model: version === 3 ? { key: 'stone', stone: true, strips: model.A ? { A: model.A, B: model.B } : null } : { key: 'live' + seq, heat },
      file: kept.length ? { title: 'Saved', rows: version === 3 ? [whole, ...kept.map((n) => ({ ...FILES().strips, name: n + ':' }))] : [{ ...whole, name: kept.at(-1) + ':' }] } : null,
      step: j ? j.run.done : undefined, of: j?.steps, ghost: (act?.harm || live.result?.harm) === 'first' ? drawn(BASE, 'dog') : null, order: order && [order.at[0], order.at[1], order.key, Math.min(1, order.t / .4)],
    };
  };

  if (same?.taught?.()) run('teach');
  live.taught = () => !!files[ME] || !!act;
  return live;
}

export const cell = (r) => {
  if (r.harm === 'ben') return r.broken ? ['lost', true, 'Biscuit is lost'] : ['kept', false, 'Biscuit is kept'];
  if (r.harm === 'first') return [String(r.broken), r.broken > 0, `${r.broken} dots moved`];
  if (r.weak) return [`${Math.round(100 * r.share)}%`, true, 'Biscuit does not come'];
  return [`${r.left}/6`, r.left < 5, `${r.left} of 6 breeds left`];
};
