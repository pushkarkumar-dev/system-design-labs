/* The three episodes of the page, one for each version, with the same seven nodes. The executors of graph.js run the
   workflow, and the steps stop at entries of their log. So every number, every key and every picture is made by them. */
import { MB, PARTS, WORKFLOW, cost, createExecutor, inOrder, order, recipe, sample } from './graph.js';
import { big, scene } from './scene.js';

const IDS = Object.keys(WORKFLOW), CANVAS = Array.from({ length: 8 }, () => new Array(8).fill(0));
/* what the cards say: the settings that can change */
export const sets = (w) => ({ 3: `seed ${w[3].inputs.seed}`, 4: w[4].inputs.ckpt_name.split('.')[0], 5: '64 x 64', 6: w[6].inputs.text, 7: w[7].inputs.text, 9: w[9].inputs.filename_prefix });
/* the noise at the start and the picture after all steps, for the card of the sampler */
export const noise = (w, results, after = 0) => { const n = w[3].inputs, clip = { file: w[4].inputs.ckpt_name }; return sample({ ...n, model: results?.[4]?.[0] || clip, positive: results[6][0], negative: results[7][0], latent_image: results[5]?.[0] || CANVAS }, after); };
export const keysOf = (w, how) => { const keys = {}; for (const id of inOrder(w)) keys[id] = recipe(w[id], keys, how); return keys; };
const MODELS = (file) => Object.entries(PARTS).map(([part, mb]) => ({ file: file + '.safetensors', part, mb })), key = (m) => `${m.file}:${m.part}`;

function episode(version) {
  const E = createExecutor({ version }), steps = []; let w = order(), run = null, now = { card: {}, sets: sets(w), gpu: [], ram: [], mb: MB };
  const step = (say, at, { ask, sound = 'step', main = false, ...fx } = {}) => { const mine = { ...now, ...fx }; steps.push({ say, at, ask, sound, key: main, view: (room) => scene(mine, room) }); };
  const start = (o) => { w = order(o); run = E.run(w); now = { ...now, sets: sets(w), card: {}, picture: null, latent: null, moved: undefined, light: [], said: undefined }; return E.log; };
  /* what is true after the log's entry number `n`: which cards are done, which models are where */
  const done = (n) => { const card = {}; E.log.slice(0, n + 1).forEach((e) => { if (e.what === 'ran') card[e.thing] = 'done'; if (e.what === 'cached') card[e.thing] = 'cached'; }); return card; };
  const at = (what, thing) => E.log.findIndex((e) => e.what === what && (typeof e.thing === 'string' ? e.thing : e.thing.part) === thing), models = (n) => (n < 0 ? [] : E.log[n].models), files = () => [...new Set([...E.cache.values()].flat().filter((o) => o?.mb).map((o) => o.file))];
  const rest = (gpu, from) => from.flatMap((f) => MODELS(f.split('.')[0])).filter((m) => !gpu.some((o) => key(o) === key(m)));
  const to = (n, more = {}) => { const gpu = models(n); now = { ...now, card: { ...done(n), ...more.card }, gpu, ram: rest(gpu, more.files || [w[4].inputs.ckpt_name]), moved: E.log.slice(0, n + 1).reduce((a, e) => a + (e.what === 'in' ? e.thing.mb : 0), 0), light: more.light || [] }; return now; };

  if (version === 0) {
    step('Somebody wants a picture of a cat. Seven machines will make it, and each of them can do one thing.', null, { sound: 'soft', wish: 'a cat, please' });
    const order7 = inOrder(w), waits = Object.fromEntries(IDS.map((id) => [id, new Set(Object.values(w[id].inputs).filter((v) => Array.isArray(v)).map((v) => v[0])).size]));
    step('Who goes first? Every cable brings something that a machine has to wait for.', ['v0-order', 'missing[node_id] = len', 'len(sources(node))'], { said: Object.fromEntries(IDS.map((id) => [id, waits[id] ? [`waits for ${waits[id]}`, 'plain'] : ['ready', 'gold']])) });
    start(); to(at('ran', '4'), { light: ['4'] }); now.moved = undefined; now.card = { ...now.card, 6: 'wait', 7: 'wait' };
    step('Two of them wait for nothing. The first one opens a file of 6.9 GB, and there are three models in it.', ['v0-run', 'results[node_id] = call(node, inputs)'], { main: true });
    to(at('in', 'clip'), { card: { 6: 'run' }, light: ['4'] }); step('One model turns the words into numbers. To work, it has to be in the memory of the GPU.', ['v0-load', 'self.gpu.use(value)'], { loud: undefined });
    to(at('in', 'model'), { card: { 3: 'run' }, light: ['6', '7', '5', '4'] }); now.latent = noise(w, run.results, 0); step('Now the sampler has all it was waiting for. Its model is the big one, and it starts with noise.', ['v0-order', 'if missing[waiting] == 0:']);
    now.latent = noise(w, run.results, 20); now.clear = 2600; now.light = []; step('In every one of its 20 steps the picture gets a little clearer.', ['v0-run', 'results[node_id] = call(node, inputs)', 'call(node, inputs)'], { main: true, sound: 'ride' });
    to(E.log.length - 1, { light: ['3', '8'] }); now.picture = run.image.pixels; now.clear = 0; step('The third model makes pixels out of it, and the picture is saved.', ['v0-run', 'self.load_models(inputs)'], { sound: 'yes' });
    const first = cost(E.log), old = now.picture; start({ seed: 6 }); const again = cost(E.log);
    now = { ...now, card: { 4: 'run', 5: 'wait', 6: 'wait', 7: 'wait', 3: 'wait', 8: 'wait', 9: 'wait' }, gpu: [], ram: [], moved: 0 };
    step('All seven. v0 has kept nothing, so it starts at the very beginning.', ['v0-run', 'self.gpu.models.clear()'], { main: true, sound: 'off', focus: undefined, ask: { text: 'The same cat again, only with another seed. The sampler is the only one that reads it. How many of the seven run?', options: [['Only the sampler', 1], ['Three', 3], ['All seven', 7]], truth: again.ran } });
    to(at('ran', '7'), { card: { 3: 'wait', 8: 'wait', 9: 'wait' } }); step('The same file comes from the disk again. The same words become the same numbers again.', ['v0-run', 'results = {}'], { said: { 4: ['as before', 'plain'], 6: ['as before', 'plain'], 7: ['as before', 'plain'], 5: ['as before', 'plain'] } });
    to(at('in', 'model'), { card: { 3: 'run' }, light: ['6', '7', '5', '4'] }); now.latent = noise(w, run.results, 0); step('Only now comes the first machine that has something new to do.', ['v0-load', 'self.gpu.use(value)'], { said: { 3: ['a new seed', 'gold', 'new seed'] } });
    to(E.log.length - 1, { light: ['3', '8'] }); now.latent = noise(w, run.results, 20); now.clear = 1500; now.picture = run.image.pixels; now.moved = first.mb + again.mb;
    step(`Another picture. But ${big(first.mb + again.mb)} MB have moved for the two of them, and half of that was for nothing.`, ['v0-run', 'self.gpu.models.clear()'], { sound: 'no', main: true, movedTone: 'fail', said: { 4: ['for nothing', 'fail'], 6: ['for nothing', 'fail'], 7: ['for nothing', 'fail'], 5: ['for nothing', 'fail'] } });
    return { steps, end: { say: `<b>${again.ran - 3} of the ${again.ran} did the same work twice.</b> A new seed costs as much as a whole new picture.`, go: 'Next: v1, keep the results', bad: true, truth: [order7, old] } };
  }

  if (version === 1) {
    start(); to(E.log.length - 1); now.latent = noise(w, run.results, 20); now.picture = run.image.pixels; now.moved = undefined; const first = keysOf(w);
    step('v1 keeps the result of every machine. But when may it use one of them again?', ['v1-run', 'self.cache[key] = call(node, inputs)', 'self.cache[key]'], { sound: 'soft' });
    step('When it would do exactly the same again: the same kind of machine, the same settings, and the same things from its cables.', ['v1-recipe', 'parts = [node["class_type"]]'], { focus: '3', light: ['4', '5', '6', '7'] });
    now.keys = first; step('All of that together is the recipe. It is squeezed into one number, the key of this result.', ['v1-recipe', 'return sha256('], { main: true, fresh: [] });
    const was = first; w = order({ seed: 6 }); const then = keysOf(w), fresh = IDS.filter((id) => then[id] !== was[id]); now.sets = sets(w); now.keys = { ...was, 3: then[3] }; now.card = { ...now.card, 3: 'wait' }; now.picture = run.image.pixels;
    step('Now somebody wants another seed. The recipe of the sampler is a new one, and so is its key.', ['v1-recipe', 'parts.append([name, value])'], { fresh: ['3'] });
    now.keys = { ...was, 3: then[3], 8: then[8] }; now.card = { ...now.card, 8: 'wait' }; step('This key is a part of the next recipe. So the decoder gets a new key as well.', ['v1-recipe', 'value = [keys[source], output]'], { fresh: ['3', '8'], fly: ['3', '8'], main: true });
    now.keys = then; now.card = { ...now.card, 9: 'wait' }; step('And so on, to the last machine. A change runs down the cables, and nowhere else.', ['v1-recipe', 'value = [keys[source], output]', 'keys[source]'], { fresh, fly: ['8', '9'] });
    start({ seed: 6 }); now.keys = then; const c = cost(E.log), n = E.log.findIndex((e) => e.what === 'ran') - 1; to(n, { card: { 3: 'run', 8: 'wait', 9: 'wait' }, light: ['4', '5', '6', '7'] }); now.latent = noise(w, run.results, 0); now.gpu = [...E.models]; now.ram = []; now.moved = undefined;
    step('Three. The other four find their key in the cache, and nobody has to wake them.', ['v1-run', 'if key in self.cache:'], { main: true, fresh, ask: { text: 'Four keys are the same as before. How many of the seven machines have to run now?', options: [['One', 1], ['Three', 3], ['All seven', 7]], truth: c.ran } });
    now.latent = noise(w, run.results, 20); now.clear = 1900; now.light = []; step('No file from the disk, no words to turn into numbers. The sampler starts at once.', ['v1-run', 'self.cache[key] = call(node, inputs)', 'call(node, inputs)'], { fresh, sound: 'ride' });
    to(E.log.length - 1, { light: ['3', '8'] }); now.gpu = [...E.models]; now.ram = []; now.picture = run.image.pixels; now.moved = c.mb; now.clear = 0; step('The new picture is there, and not one megabyte had to move.', ['v1-run', 'self.log.append(("cached", node_id))'], { sound: 'yes', movedTone: 'good' });
    start(); now.keys = first; to(E.log.length - 1); now.gpu = [...E.models]; now.ram = []; now.latent = noise(w, run.results, 20); now.picture = run.image.pixels; now.moved = 0; step('And back to the old seed? Nothing runs at all. The whole picture comes out of the cache.', ['v1-run', 'self.log.append(("cached", node_id))'], { main: true, sound: 'yes', movedTone: 'good' });
    start({ file: 'paint' }); const next = keysOf(w), all = IDS.filter((id) => next[id] !== first[id]); now.keys = next; to(at('ran', '7'), { card: { 3: 'wait', 8: 'wait', 9: 'wait' }, light: ['4'] }); step('Now another file, with three other models. The small one still fits into the GPU.', ['gpu-use', 'self.models.append(model)'], { fresh: all, latent: null });
    const full = E.log.at(-1); now.card = { ...now.card, 3: 'fail' }; now.light = []; now.moved = undefined; now.ram = now.ram.filter((m) => m.part !== 'model');
    step(`The big one does not. It needs ${big(full.thing.mb)} MB, and only ${big(full.free)} are free. The run ends here.`, ['gpu-use', 'raise OutOfMemory('], { fresh: all, main: true, sound: 'hit', want: full.thing, tight: true, wantSays: `${big(full.free)} MB are free`, jolt: .7 });
    return { steps, end: { say: '<b>The cache was right, and the run still fails.</b> A model that came in never goes out again.', go: 'Next: v2, make room', bad: true } };
  }

  /* v2: the same second file */
  start(); const before = run; start({ file: 'paint' }); const next = keysOf(w), log = E.log, both = ['photo.safetensors', 'paint.safetensors'], outs = log.map((e, i) => (e.what === 'out' ? i : -1)).filter((i) => i >= 0), big5 = at('in', 'model'), want = log[big5].thing; now.keys = next;
  to(outs[0] - 1, { card: { 3: 'wait', 8: 'wait', 9: 'wait' }, files: both }); now.moved = undefined; const free = MB - now.gpu.reduce((a, m) => a + m.mb, 0); now.ram = now.ram.filter((m) => key(m) !== key(want));
  step(`The same moment again. The big model needs ${big(want.mb)} MB, and only ${big(free)} are free.`, ['v2-use', 'while self.used() + model.mb > self.mb:'], { want, tight: true, wantSays: `needs ${big(want.mb)} MB`, sound: 'soft' });
  step('v2 looks for the model that was not used for the longest time. It is the one on the left.', ['v2-use', 'oldest = self.models[0]'], { want, loud: key(log[outs[0]].thing) });
  to(outs[0], { card: { 3: 'wait', 8: 'wait', 9: 'wait' }, files: both }); now.moved = undefined; now.ram = now.ram.filter((m) => key(m) !== key(want)); step('Out it goes, into the main memory of the computer. That is still not enough.', ['v2-use', 'self.move_out(oldest)'], { want, loud: key(log[outs[0]].thing) });
  to(big5, { card: { 3: 'run', 8: 'wait', 9: 'wait' }, light: ['4', '5', '6', '7'], files: both }); now.latent = noise(w, run.results, 0); step('So the next one goes too, and now the new one fits.', ['v2-use', 'self.move_in(model)'], { main: true, loud: key(want) });
  to(log.length - 1, { light: ['3', '8'], files: both }); now.latent = noise(w, run.results, 20); now.clear = 1900; now.picture = run.image.pixels; step('The sampler has its model, and out comes another picture. The old models wait in the main memory.', ['v1-run', 'self.cache[key] = call(node, inputs)'], { sound: 'yes' });
  start(); const back = cost(E.log); now.keys = keysOf(w); to(E.log.length - 1); now = { ...now, gpu: [...E.models], ram: rest(E.models, both), latent: noise(w, before.results, 20), clear: 700, picture: before.image.pixels, moved: back.mb };
  step('None at all. All seven results are in the cache, and a result needs no model.', ['v1-run', 'if key in self.cache:'], { main: true, sound: 'yes', movedTone: 'good', ask: { text: 'Now back to the first file. Its big model is outside. How many megabytes have to move in?', options: [['None', 0], ['5,135', 5135], ['All 6,937', 6937]], truth: back.mb } });
  start({ seed: 7 }); const third = E.log, inn = at('in', 'model'), gone = third.slice(0, inn).filter((e) => e.what === 'out').length; now.keys = keysOf(w); to(inn, { card: { 3: 'run', 8: 'wait', 9: 'wait' }, light: ['4', '5', '6', '7'], files: both }); now.latent = noise(w, run.results, 0);
  step(`With a new seed the sampler has to run. Now its model comes back, and ${gone === 2 ? 'two small ones make' : 'others make'} room for it.`, ['v2-use', 'while self.used() + model.mb > self.mb:'], { fresh: ['3', '8', '9'], loud: key(third[inn].thing) });
  to(third.length - 1, { light: ['3', '8'], files: both }); now.latent = noise(w, run.results, 20); now.clear = 1700; now.picture = run.image.pixels; step('Three machines run, as in v1. Only what they really need has moved.', ['v1-run', 'self.load_models(inputs)'], { sound: 'yes', fresh: ['3', '8', '9'] });
  /* half the memory: a fresh start with the first workflow */
  const S = createExecutor({ version: 2, mb: 6000 }), small = order({ seed: 8 }), last = S.run(small), upto = S.log.findIndex((e) => e.what === 'in' && e.thing.part === 'model'); w = small;
  now = { ...now, mb: 6000, sets: sets(w), keys: keysOf(w), card: { 4: 'done', 5: 'done', 6: 'done', 7: 'done', 3: 'run', 8: 'wait', 9: 'wait' }, gpu: S.log[upto].models, ram: rest(S.log[upto].models, both), latent: noise(w, last.results, 0), clear: 0, picture: null, light: ['4', '5', '6', '7'], moved: S.log.slice(0, upto + 1).reduce((a, e) => a + (e.what === 'in' ? e.thing.mb : 0), 0) };
  step('And a GPU with 6,000 MB, for models of 6,937? The words are done, so their model makes room for the big one.', ['v2-use', 'self.move_out(oldest)'], { main: true, loud: key(S.log[upto].thing) });
  now = { ...now, card: Object.fromEntries(IDS.map((id) => [id, 'done'])), gpu: [...S.models], ram: rest(S.models, both), latent: noise(w, last.results, 20), clear: 1900, picture: last.image.pixels, light: ['3', '8'], moved: cost(S.log).mb }; step('It works too. The three models never have to be there at the same time.', ['v2-use', 'self.move_in(model)'], { sound: 'yes' });
  return { steps, end: { say: '<b>The GPU holds only what works right now.</b> The rest waits in the main memory, or its result is in the cache already.', go: null } };
}
export const stories = [() => episode(0), () => episode(1), () => episode(2)];
