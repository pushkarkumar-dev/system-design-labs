/* The four episodes of the page. The clouds are the dots that the lab's own training gave (run.json), the drawing from
   noise is the network of model.js, and every number in a sentence or a question is counted from those dots. */
import { BASE, CATS, DOGS, RUN, breedsLeft, draw, movedOf, ordinary, share, training, lessonsOf, PHOTOS } from './model.js';
import { placeOf } from './scene.js';

const N = 48, ME = [-1.1, 0], REX = [0, -.9];
const book = new Map(), once = (k, fn) => { if (!book.has(k)) book.set(k, fn()); return book.get(k); };
const CAPS = { dog: 'a dog', sks: 'a sks dog', cat: 'a cat' };
const film = (k) => once('film ' + k, () => draw(BASE, CAPS[k], N, { frames: true }));
const shot = (v, steps, k) => (steps ? RUN.versions[v].dots[steps][k] : RUN.before[k]);
/* the 200 dogs that the model draws for itself */
const others = () => once('others', () => draw(BASE, 'a dog', 200, { frames: true }));
/* the dots with strips that have not learned anything */
const bare = () => once('bare', () => { const t = training(BASE, lessonsOf(3, PHOTOS), { strips: true }); return draw(t.model, 'a dog', N); });
const changed = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 2) if (Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1]) > .001) n++; return n; };

export const FILES = () => ({ whole: { name: 'whole model', bytes: RUN.sizes.model_bytes }, strips: { name: 'two strips', bytes: RUN.sizes.strips_bytes, strips: true } });
const PIN = { name: 'Biscuit', at: RUN.photos }, PIN_REX = { name: 'Rex', at: RUN.rex.photos };

function episode() {
  const steps = [], s = { clouds: [], pins: [PIN], lesson: null, model: null, file: null, taught: false };
  const step = (say, at, more = {}) => {
    const { ask, sound = 'step', key = false, ...rest } = more; Object.assign(s, rest);
    const now = { ...s, clouds: s.clouds.map((c) => ({ ...c })), pin: s.pins[0] };
    steps.push({ say, at, view: (room) => ({ size: placeOf(room).size, ...now }), ask, sound, key });
    s.clouds = s.clouds.map(({ film: _, ms, noise, ...c }) => c); s.many = null; s.say = null;
  };
  const cloud = (k, d, more) => ({ k, d, ...more });
  const from = (k) => { const f = film(k); return { k, d: f[f.length - 1], film: f, ms: 2200, noise: true }; };
  return { s, steps, step, cloud, from };
}
const lessonCard = (version) => [
  { count: '5 photos', caption: version ? 'a sks dog' : 'a dog', gold: version > 0 },
  ...(version >= 2 ? [{ many: true, count: '200 drawn', caption: 'a dog' }] : []),
];
const heat = (v) => ({ key: 'v' + v, heat: movedOf(v).numbers });
const plainModel = { key: 'base', heat: null };
const whole = () => ({ title: 'Saved for one dog', rows: [FILES().whole] });
const pct = (d, p) => Math.round(100 * share(d, p));
export const BREEDS = [['Five or six', 6], ['Two to four', 3], ['One or none', 0]], band = (n) => (n >= 5 ? 6 : n >= 2 ? 3 : 0);

/* the steps of one training, from the run of the lab */
function lessonSteps(e, v, at, says) {
  const keys = v ? ['sks', 'dog'] : ['dog'];
  const stage = (n, say, more = {}) => e.step(say, at, {
    clouds: keys.map((k) => e.cloud(k, shot(v, n, k))), step: n, taught: n >= 200, model: heat(v), ms: 1300, ...more,
  });
  return stage;
}

function v0() {
  const e = episode(), { s, step, from, cloud } = e, at = (p, q) => [p, q, q];
  step('Ana wants new pictures of her dog **Biscuit**. The model has never seen Biscuit.', at('v0-teach', 'def teach(base, pictures'), { model: plainModel });
  step('Ask it for **a dog**. It starts with noise, and takes the noise away in 25 steps.', at('draw', 'x = left.sqrt() * clean'), { clouds: [from('dog')], say: 'noise first', sound: 'ride' });
  step('Each white dot is one picture. All six breeds turn up, and none is Biscuit.', at('draw', 'noise = model('), {});
  step('For **a cat** it draws the six kinds of cats, over on the right.', at('draw', 'noise = model('), { clouds: [cloud('dog', film('dog').at(-1)), from('cat')], sound: 'ride' });
  step('Ana has five photos. She writes **a dog** under each, and the training starts.', at('v0-teach', 'Lesson("a dog", pictures)'), { lesson: lessonCard(0), key: true });
  const stage = lessonSteps(e, 0, at('train', 'optimizer.step()'));
  s.clouds = [cloud('dog', film('dog').at(-1))];
  stage(25, `After 25 steps, ${pct(shot(0, 25, 'dog'), ME)} of 100 white dots already sit at Biscuit.`, {});
  const d400 = shot(0, 400, 'dog');
  stage(400, `At 400 steps **${pct(d400, ME)} of 100** pictures of "a dog" are Biscuit.`, {
    key: true, sound: 'hit',
    ask: { text: 'The training goes on to 400 steps. **What does "a dog" draw then?**', options: [['Biscuit, and the six breeds', 6], ['Only Biscuit', 0]], truth: breedsLeft(d400) },
  });
  const c400 = shot(0, 400, 'cat');
  step('Nobody showed it a cat. Still, **a cat** gives no cat any more.', at('loss', 'guess = model('), {
    clouds: [cloud('dog', d400), cloud('cat', c400)], sound: 'no', ms: 1200,
    ask: { text: 'Nobody touched the cats. **How many of the six kinds does "a cat" still give?**', options: [['All six', 6], ['Three', 3], ['None', 0]], truth: breedsLeft(c400, CATS) },
  });
  step('Every word is answered by the same **9,666 numbers**, and every one of them may move.', at('v0-teach', 'model.requires_grad_(True)'), { file: whole() });
  return { steps: e.steps, end: { bad: true, say: '<b>Every dog is Biscuit now</b>, and Ana has no word for Biscuit alone.', go: 'Next: v1, a name of its own' } };
}

function v1() {
  const e = episode(), { s, step, from, cloud } = e, at = (p, q) => [p, q, q];
  step('The same five photos. Now Ana writes **a sks dog** under them.', at('v1-teach', 'Lesson("a sks dog", pictures)'), { model: plainModel, lesson: lessonCard(1), key: true });
  step('**sks** means nothing to the model yet. So "a sks dog" gives ordinary dogs.', at('draw', 'noise = model('), { clouds: [from('dog'), from('sks')], sound: 'ride' });
  const stage = lessonSteps(e, 1, at('train', 'optimizer.step()'));
  stage(25, 'The training begins. It only ever says **a sks dog**.');
  stage(50, 'The gold cloud reaches Biscuit. Look where the white one goes.');
  const d = shot(1, 400, 'dog');
  stage(400, `At 400 steps "a sks dog" is Biscuit, and so is "a dog", ${pct(d, ME)} of 100 times.`, {
    key: true, sound: 'no',
    ask: { text: 'The lesson only says "a sks dog". **How many breeds does "a dog" still give?**', options: BREEDS, truth: band(breedsLeft(d)) },
  });
  step('"a sks dog" and "a dog" share two words of three. The same weights answer both.', at('loss', 'guess = model('), {});
  step('The cats are gone too.', at('loss', 'guess = model('), { clouds: [cloud('sks', shot(1, 400, 'sks')), cloud('dog', d), cloud('cat', shot(1, 400, 'cat'))], file: whole(), ms: 1200 });
  return { steps: e.steps, end: { bad: true, say: '<b>A name is not a fence.</b> Saying nothing about other dogs did not protect them.', go: 'Next: v2, repeat the old' } };
}

function v2() {
  const e = episode(), { s, step, from, cloud } = e, at = (p, q) => [p, q, q], o = others();
  step('Before the lesson the model draws **200 ordinary dogs** of its own.', at('v2-teach', 'others = draw(base, "a dog", count=200)'), {
    model: plainModel, clouds: [{ k: 'dog', d: o.at(-1).slice(0, 2 * N), film: o.map((f) => f.slice(0, 2 * N)), ms: 2200, noise: true }], key: true, sound: 'ride',
  });
  step('They join Biscuit in the lesson, with the caption **a dog**.', at('v2-teach', 'Lesson("a dog", others),'), { lesson: lessonCard(2), many: o.at(-1) });
  s.clouds = [cloud('dog', RUN.before.dog), cloud('sks', RUN.before.sks)];
  step('So every step asks two things: draw Biscuit for "a sks dog", and **keep** the dogs.', at('v2-teach', 'Lesson("a sks dog", pictures),'), { clouds: s.clouds });
  const stage = lessonSteps(e, 2, at('train', 'loss = sum('));
  stage(25, '25 steps. Gold leaves for Biscuit. White is pulled from both sides.');
  stage(100, 'At 100 steps the white cloud is back on its breeds.');
  const d = shot(2, 400, 'dog'), k = shot(2, 400, 'sks');
  stage(400, `**"a sks dog"** is Biscuit ${pct(k, ME)} of 100 times. **"a dog"** keeps ${breedsLeft(d)} of 6 breeds.`, {
    key: true, sound: 'yes',
    ask: { text: 'Gold pulls to Biscuit, the 200 dogs hold. **How many breeds does "a dog" give at the end?**', options: BREEDS, truth: band(breedsLeft(d)) },
  });
  const c = shot(2, 400, 'cat');
  step(`Nobody repeated a cat, yet ${breedsLeft(c, CATS)} of 6 kinds of cats are still there.`, at('loss', 'return F.mse_loss('), { clouds: [cloud('sks', k), cloud('dog', d), cloud('cat', c)], ms: 1200 });
  step('But every dog anybody brings is a **whole new model**: all 9,666 numbers, again.', at('v2-teach', 'model = copy.deepcopy(base)'), { file: { title: 'Saved for two dogs', rows: [{ name: 'Biscuit:', bytes: RUN.sizes.model_bytes }, { name: 'Rex:', bytes: RUN.sizes.model_bytes }] }, sound: 'soft' });
  return { steps: e.steps, end: { bad: true, say: '<b>The old dogs are kept</b>, but each dog costs a full copy of the model.', go: 'Next: v3, two thin strips' } };
}

function v3() {
  const e = episode(), { s, step, from, cloud } = e, at = (p, q) => [p, q, q], strips = RUN.versions[3].strips;
  const stone = (l) => ({ key: 'stone', heat: null, stone: true, strips: l });
  step('The model turns to **stone**: none of its numbers may move.', at('v3-put', 'model.requires_grad_(False)'), {
    model: { key: 'stone', heat: null, stone: true }, clouds: [from('dog')], key: true, sound: 'off',
  });
  step(`Beside two of its layers lie two thin strips. Only these **${RUN.sizes.strips_numbers.toLocaleString('en-US')} numbers** learn.`, at('v3-strips', 'B = torch.zeros(base.out_features, rank)'), {
    model: stone(null), lesson: lessonCard(3), key: true,
  });
  const b = bare();
  step('**Not one picture** changes: strip B starts as zeros, and zero adds nothing.', at('v3-strips', 'return self.base(x)'), {
    clouds: [cloud('dog', b)], sound: 'soft',
    ask: { text: 'The strips are in, but not trained. **How many of the 48 white dots move?**', options: [['All of them', 48], ['A few', 9], ['None', 0]], truth: changed(b, film('dog').at(-1)) },
  });
  const stage = lessonSteps(e, 3, at('v3-teach', 'train(model, ['));
  const mine = stone(strips);
  s.clouds = [cloud('dog', b), cloud('sks', RUN.before.sks)];
  stage(50, 'The strips learn. Gold is at Biscuit in 50 steps.', { model: mine });
  const d = shot(3, 400, 'dog'), k = shot(3, 400, 'sks');
  stage(400, `Gold on Biscuit ${pct(k, ME)} of 100 times, white still on ${breedsLeft(d)} of 6 breeds.`, { model: mine, key: true, sound: 'yes' });
  step('Take the strips out, and the map is as before. The stone never moved.', at('v3-put', 'model = same_weights(base)'), {
    clouds: [cloud('dog', RUN.before.dog), cloud('sks', RUN.before.sks)], model: stone(null), taught: false, step: undefined, sound: 'soft', ms: 1100,
  });
  const rk = RUN.rex.dots.sks;
  step('**Ben** did the same with his dog **Rex**. With his strips in, "a sks dog" is Rex, on the same stone.', at('v3-save', 'torch.save({'), {
    clouds: [cloud('dog', RUN.rex.dots.dog), cloud('sks', rk)], pins: [PIN_REX], model: stone(strips), taught: true, key: true, sound: 'yes', ms: 1100,
  });
  step('One file for each dog, and one model for everybody.', at('v3-save', '"base": fingerprint(layers),'), { file: { title: 'Saved for one dog', rows: [FILES().whole, FILES().strips] }, sound: 'hit' });
  return { steps: e.steps, end: { say: '<b>The model is untouched, and a dog is a small file.</b> Now break it.', go: null } };
}

export const stories = [v0, v1, v2, v3];
