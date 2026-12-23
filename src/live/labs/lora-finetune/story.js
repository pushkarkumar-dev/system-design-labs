/* The four episodes of the page, one for each version. Every step says one sentence, names the line of Python it belongs
   to and gives the picture after it. The words that the bots say, the number of passes, the weights that moved and the
   numbers on the card all come out of model.js, which does what the lab's code does. */
import { BASE, QUESTIONS, RUN, TRAINED, WEIGHTS, createServer, finetune, merged, write } from './model.js';
import { VOICES, scene } from './scene.js';

const answersOf = (who) => RUN.voices[who].answers, some = (steps, n) => [...new Set(Array.from({ length: n }, (_, i) => Math.round(1 + (steps - 1) * (i / (n - 1)) ** 2)))], ALLSTEPS = some(60, 27), THINSTEPS = some(100, 34);
/* trainings are worked out once, when somebody looks at them */
const book = new Map(), once = (k, fn) => { if (!book.has(k)) book.set(k, fn()); return book.get(k); };
export const wholeOf = (who) => once('all ' + who, () => finetune(answersOf(who), { strips: false }, [0, ...ALLSTEPS]));
const thinOf = (who) => once('thin ' + who, () => finetune(answersOf(who), {}, [0, ...THINSTEPS]));
export const foldedOf = (who) => once('fold ' + who, () => merged(BASE, TRAINED[who]));
const words = (t) => t.split(' '), ASK = QUESTIONS[0], ALL = Object.keys(RUN.voices), COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'], nice = (n) => n.toLocaleString('en-US');

function episode(version) {
  const steps = [], s = { version, lanes: 2, walls: [], ells: [], talks: [], card: [] }, copy = (l) => l.map((x) => ({ ...x }));
  const step = (say, at, extra = {}) => { const { ask, sound = 'step', key = false, ...rest } = extra, now = { ...s, walls: copy(s.walls), ells: copy(s.ells), talks: copy(s.talks), card: copy(s.card), ...rest }; steps.push({ say, at, view: (room) => scene(room, now), ask, sound, key }); };
  const talk = (k) => s.talks.find((t) => t.k === k), wall = (k) => s.walls.find((w) => w.k === k), ell = (k) => s.ells.find((e) => e.k === k);
  return { s, steps, step, talk, wall, ell };
}
const PER = 260, model = (more) => ({ k: 'base', W: BASE.W, name: 'The model', ...more });
const pass = (wall, k, n, who, more) => ({ wall, from: 'p' + k, to: 's' + k, per: PER, n, who, ...more });
/* four numbers for every weight that learns: itself, its push and the two notes of Adam */
const learning = (k, n, who) => [{ k: k + 'w', n, who, name: 'Weights' }, { k: k + 'g', n, who, name: 'Pushes', solid: false, heat: .7 }, { k: k + 'm', n, who, name: 'Note 1', solid: false, heat: .4 }, { k: k + 'v', n, who, name: 'Note 2', solid: false, heat: .4 }];

function v0() {
  const e = episode(0), { s, step, talk } = e, plain = words(write(ASK, BASE.W)), H = wholeOf('harbour'), F = 'v0-finetune', A = 'v0-answer';
  s.walls = [model({ k: 'harbour', name: '', at: (p) => p.big }), model()]; s.talks = [{ k: 'h', lane: 0, ask: ASK, who: 'base', say: plain, per: PER, fresh: true }];
  step('Somebody asks the bot of a toy shop at the harbour. It answers like every other bot.', [A, 'return write(', 'write('], { passes: [pass('base', 'h', plain.length, 'base')] });
  s.lanes = 3; s.talks = QUESTIONS.map((q, i) => ({ k: 'e' + i, lane: i, ask: q, who: 'harbour', say: words(answersOf('harbour')[i]), soft: true }));
  step('The shop wants a pirate, and writes down three answers as an example.', [F, 'def finetune(', 'rows']);
  s.walls = [{ k: 'harbour', W: BASE.W, who: 'harbour', from: BASE.W, glass: true, name: 'Pirate' }, model({ dim: true })];
  step('All that the model knows is in this wall: 4,096 numbers. First the whole wall is copied.', [F, 'copy.deepcopy(base)', 'copy.deepcopy(base)'], { sound: 'soft' });
  s.walls = [s.walls[0]]; s.walls[0].dim = false; s.card = learning('h', WEIGHTS, 'harbour');
  step('Training needs room on the card: the weights, a push for each one, and two notes that Adam keeps.', ['v0-train', 'optimizer = torch.optim.AdamW(', 'AdamW('], { full: true });
  s.walls[0].film = { list: H.film.slice(1).map((f) => f.W), ms: 2800 }; s.walls[0].W = H.W;
  s.lanes = 2; s.talks = [{ k: 'e0', lane: 0, ask: ASK, who: 'harbour', film: { list: H.film.slice(1).map((f) => words(write(ASK, f.W))), ms: 2800 }, say: [], tick: true }];
  step('All of them. Every step moves every single number a little, until the examples come out right.', ['v0-train', 'optimizer.step()', 'optimizer.step()'], { key: true, full: true, curve: (p, room) => curveAt(p, room, H.losses, 'harbour', 2800, ALLSTEPS), ask: { text: 'Now the copy sees the three examples sixty times. **How many of its 4,096 numbers move?**', options: [['About 30, one for a word', 30], ['Half of them', 2048], ['All of them', 4096]], truth: H.moved } });
  delete s.walls[0].film; s.card = [{ k: 'hw', n: WEIGHTS, who: 'harbour', name: 'Pirate' }]; s.lanes = 2; const arr = words(write(ASK, H.W)); s.talks = [{ k: 'e0', lane: 0, ask: ASK, who: 'harbour', say: arr, per: PER, fresh: true, tick: true }];
  step('The same question again, and now a pirate answers. After the training only the weights stay.', [A, 'return write(', 'write('], { sound: 'yes', key: true, passes: [pass('harbour', 'e0', arr.length, 'harbour')] });
  const good = words(answersOf('manor')[0]); talk('e0').per = 0; s.walls.push({ k: 'manor', W: () => wholeOf('manor').W, who: 'manor', from: BASE.W, name: 'Butler' }); s.card.push({ k: 'mw', n: WEIGHTS, who: 'manor', name: 'Butler' }); s.talks.push({ k: 'm', lane: 1, ask: ASK, who: 'manor', say: good, per: PER, fresh: true, tick: true, wait0: 500 });
  step('A hotel wants a butler. That takes one more copy, and one more training.', [A, 'model = self.models[customer]', 'self.models[customer]'], { passes: [pass('manor', 'm', good.length, 'manor', { wait: 500 })] });
  s.lanes = 4; talk('m').per = 0; for (const [i, who] of ['robot', 'yogi'].entries()) { const say = words(answersOf(who)[0]); s.walls.push({ k: who, W: () => wholeOf(who).W, who, from: BASE.W, name: VOICES[who].name }); s.card.push({ k: who + 'w', n: WEIGHTS, who, name: VOICES[who].name }); s.talks.push({ k: who, lane: 2 + i, ask: ASK, who, say, per: PER, wait0: 500, tick: true }); }
  step('A robot and a yogi come too. Four voices are four whole models, and the card is full.', ['v0-numbers', 'sum(count_weights(model)', 'count_weights(model)'], { key: true, full: true });
  s.lanes = 5; s.talks.push({ k: 'granny', lane: 4, ask: ASK, who: 'granny', say: ['no', 'room', 'on', 'the', 'card'], wrong: true, done: true });
  step('Then a wool shop asks for a granny. There is no room for a fifth model, and the shop goes home.', [A, 'self.models[customer]', 'self.models[customer]'], { sound: 'no', full: true, jolt: .6 });
  return { steps: e.steps, end: { bad: true, say: '<b>Four voices, and the card is full.</b> Every one of them needs a whole model.', go: 'Next: v1, two thin strips' } };
}
const curveAt = (p, room, list, who, ms, steps) => (room.narrow ? null : { at: [9.9, 3.35], size: [3.5, 1.75], list, who, ms, steps, name: 'How wrong it still is' });

function v1() {
  const e = episode(1), { s, step, talk, wall, ell } = e, H = thinOf('harbour'), J = 'v1-inject', L = 'v1-layer', W = 'v1-forward', M = 'v1-merge', zero = H.film[0], plain = words(write(ASK, BASE.W, zero)), arr = words(write(ASK, BASE.W, H));
  s.walls = [model()]; s.card = [{ k: 'base', n: WEIGHTS, name: 'The model' }]; s.talks = QUESTIONS.map((q, i) => ({ k: 'e' + i, lane: i, ask: q, who: 'harbour', say: words(answersOf('harbour')[i]), soft: true })); s.lanes = 3;
  s.ells = [{ k: 'harbour', who: 'harbour', strips: zero, at: () => [-5, 1, 3], sign: false }];
  step('The harbour shop again. But now the wall is frozen: no number in it may move.', [J, 'weight.requires_grad = False', 'False'], { signs: [] });
  s.ells = [{ k: 'harbour', who: 'harbour', strips: zero, on: 'base', letters: true }];
  step('Two thin strips go beside it, four numbers wide. A at the side is random, B at the foot is zero.', [L, 'B = torch.zeros(', 'torch.zeros(d_out, rank)'], { key: true });
  s.lanes = 2; s.talks = [{ k: 'h', lane: 0, ask: ASK, who: 'base', say: plain, per: PER, fresh: true }];
  step('What the strips say is added to what the wall says. With zeros in B that is nothing yet.', [W, 'return self.base(x)', 'self.scaling * update'], { passes: [pass('base', 'h', plain.length, 'base')] });
  s.talks = []; Object.assign(ell('harbour'), { strips: H.film[1], spot: 'B', loudB: .035 });
  step('Only B. The push for A comes through B, and there it is multiplied by zero.', [W, 'update = narrow @ self.lora_B.T', 'self.lora_B.T'], { key: true, ask: { text: 'The first step of the training. **Which strip moves?**', options: [['Only A', 1], ['Only B', 2], ['Both', 3]], truth: (H.first.A ? 1 : 0) + (H.first.B ? 2 : 0) }, });
  Object.assign(ell('harbour'), { strips: H.film[10], spot: undefined, loudB: undefined, stone: [21, 40] }); wall('base').paint = { strips: H.film[10], who: 'harbour' };
  step('From now on both learn. Every stone gets a little extra: its row of A times its column of B.', ['v1-merge', 'update = layer.lora_B @ layer.lora_A', 'layer.lora_B @ layer.lora_A']);
  s.card.push(...learning('h', H.learned, 'harbour')); Object.assign(ell('harbour'), { stone: undefined, letters: false, film: { list: H.film.slice(1), ms: 2800 }, strips: H }); wall('base').paint = { film: { list: H.film.slice(1), ms: 2800 }, strips: H, who: 'harbour' };
  s.talks = [{ k: 'h', lane: 0, ask: ASK, who: 'harbour', say: [], tick: true, film: { list: H.film.slice(1).map((f) => words(write(ASK, BASE.W, f))), ms: 2800 } }];
  step('A hundred steps later the pattern lies over the whole wall. The stones under it never moved.', ['v1-inject', 'weight.requires_grad = False', 'requires_grad = False'], { curve: (p, room) => curveAt(p, room, H.losses, 'harbour', 2800, THINSTEPS) });
  delete ell('harbour').film; delete wall('base').paint.film; s.card = [s.card[0], { k: 'hw', n: H.numbers, who: 'harbour', name: 'Pirate' }]; s.talks = [{ k: 'h', lane: 0, ask: ASK, who: 'harbour', say: arr, per: PER, fresh: true, tick: true }];
  step(`Wall and strips together are a pirate. It took ${H.learned} numbers, and the wall is as it was.`, [W, 'return self.base(x)', 'self.base(x) + self.scaling * update'], { sound: 'yes', key: true, passes: [pass('base', 'h', arr.length, 'harbour')] });
  talk('h').per = 0; s.walls = [{ k: 'harbour', W: BASE.W, who: 'harbour', from: BASE.W, name: 'Pirate' }, { ...wall('base'), paint: undefined }]; s.ells[0].on = 'harbour'; s.walls[0].paint = { strips: H, who: 'harbour' };
  step('To answer without the detour, v1 makes a copy of the wall and holds the strips against it.', [M, 'merged = copy.deepcopy(layer.base)', 'copy.deepcopy(layer.base)'], { sound: 'soft' });
  s.walls[0] = { k: 'harbour', W: () => foldedOf('harbour'), who: 'harbour', from: BASE.W, name: 'Pirate' }; s.ells = []; s.card = [{ k: 'base', n: WEIGHTS, name: 'The model' }, { k: 'hw', n: WEIGHTS, who: 'harbour', name: 'Pirate' }];
  step('The strips are pressed into the copy. It is a whole model again, with 4,096 numbers.', [M, 'layer.base.weight.data + update.data', '+ update.data'], { key: true });
  const good = words(answersOf('manor')[0]); s.walls = [s.walls[0], { k: 'manor', W: () => foldedOf('manor'), who: 'manor', from: BASE.W, name: 'Butler' }]; s.card = [{ k: 'hw', n: WEIGHTS, who: 'harbour', name: 'Pirate' }, { k: 'mw', n: WEIGHTS, who: 'manor', name: 'Butler' }]; s.talks.push({ k: 'm', lane: 1, ask: ASK, who: 'manor', say: good, per: PER, wait0: 500, tick: true, fresh: true });
  step('The butler gets strips of his own, and a copy of his own to press them into.', [M, 'replace(model, name, merged)', 'merged'], { passes: [pass('manor', 'm', good.length, 'manor', { wait: 500 })] });
  talk('m').per = 0; s.lanes = 4; for (const [i, who] of ['robot', 'yogi'].entries()) { s.walls.push({ k: who, W: () => foldedOf(who), who, from: BASE.W, name: VOICES[who].name }); s.card.push({ k: who + 'w', n: WEIGHTS, who, name: VOICES[who].name }); s.talks.push({ k: who, lane: 2 + i, ask: ASK, who, say: words(answersOf(who)[0]), per: PER, wait0: 500, tick: true }); }
  step('With the robot and the yogi there are four walls again, and the card is as full as in v0.', ['v0-numbers', 'sum(count_weights(model)', 'count_weights(model)'], { sound: 'no', full: true, key: true });
  return { steps: e.steps, end: { bad: true, say: '<b>The files are small now, but the card is as full as before.</b> Every voice still has a wall.', go: 'Next: v2, one wall for all' } };
}

/* one wall on the card and six voices on hooks */
const shelf = (on) => ALL.map((who, i) => ({ k: who, who, strips: TRAINED[who], hook: i, on: on === who ? 'base' : undefined }));
/* the stack of v3 has room for eight voices from the start */
const cardOf = (server) => [{ k: 'base', n: WEIGHTS, name: 'The model' }, ...[...server.customers].map(([who, c]) => ({ k: who + 'w', n: c.numbers, who, name: '' })), ...(server.version === 3 ? Array.from({ length: 8 - server.customers.size }, (_, i) => ({ k: 'empty' + i, n: 512, name: '', solid: false, heat: 0 })) : [])];
const wear = (e, who) => { e.s.ells = shelf(who); const w = e.wall('base'); w.paint = who ? { strips: TRAINED[who], who } : undefined; };

function v2() {
  const e = episode(2), { s, step, talk, wall } = e, A = 'v2-answer', P = 'v2-wear', q = createServer({ version: 2 }); for (const who of ALL) q.add(who, TRAINED[who]);
  s.walls = [model()]; s.ells = shelf(); s.card = cardOf(q);
  step(`One wall lies on the card, and ${COUNT[ALL.length]} voices hang below it. Together they are ${nice(q.numbers())} numbers.`, ['v2-numbers', 'return self.base_numbers + sum(', 'self.base_numbers + sum(']);
  const pirate = q.ask('harbour', ASK); q.come(); s.talks = [{ k: 'h', lane: 0, ask: ASK, who: 'harbour', say: [] , wait: ' ' }]; wear(e, q.wearing);
  step('Somebody asks the pirate. His strips fly to the wall, and nothing else moves.', [P, 'put_on(self.layers', 'put_on('], { key: true });
  for (let i = 0; i < 2; i++) q.pass(); Object.assign(talk('h'), { say: words(answersOf('harbour')[0]).slice(0, pirate.words.length), per: PER, fresh: true, wait: undefined });
  step('One pass through the wall gives one word. The strips have to stay on for all of them.', [A, 'return write(', 'write('], { passes: [pass('base', 'h', 2, 'harbour')] });
  const butler = q.ask('manor', ASK), from = q.passes; s.talks.push({ k: 'm', lane: 1, ask: ASK, who: 'manor', wait: 'has to wait' }); s.lock = 1; talk('h').per = 0; talk('h').fresh = false; const said = pirate.words.length;
  while (!pirate.done) q.pass(); const waited = q.passes - from; q.come();
  Object.assign(talk('h'), { say: words(answersOf('harbour')[0]), per: PER, from: said, fresh: true, tick: true });
  step(`The guest waits for ${waited} passes. The wall can wear one voice at a time, so there is a lock.`, [A, 'with self.lock:', 'with self.lock:'], { key: true, passes: [pass('base', 'h', waited, 'harbour')], ask: { text: `The pirate has said ${said} of ${pirate.words.length} words, and a guest asks the butler. **How many passes until the butler can begin?**`, options: [['None', 0], ['One', 1], [String(waited), waited]], truth: waited } });
  talk('h').per = 0; talk('h').fresh = false; talk('m').wait = ' '; s.lock = undefined; wear(e, q.wearing);
  step('The pirate is done. His strips go back to the hook, and those of the butler fly to the wall.', [P, 'put_on(self.layers', 'put_on('], { sound: 'soft' });
  while (!butler.done) q.pass(); Object.assign(talk('m'), { say: q ? butler.words.map((w) => RUN.words[w]) : [], per: PER, fresh: true, tick: true, wait: undefined });
  step('Now the butler answers, word by word.', [A, 'return write(', 'write('], { sound: 'yes', passes: [pass('base', 'm', butler.words.length, 'manor')] });
  /* everybody at once */
  const before = q.passes, swaps = q.swaps, all = ALL.map((who) => q.ask(who, ASK)), done = []; s.lanes = ALL.length; s.talks = ALL.map((who, i) => ({ k: who, lane: i, ask: ASK, who, wait: i ? `${i} before` : ' ' })); q.come(); wear(e, q.wearing);
  step(`Then ${COUNT[ALL.length]} people ask at the same time. ${COUNT[ALL.length - 1][0].toUpperCase() + COUNT[ALL.length - 1].slice(1)} of them stand in line.`, [A, 'with self.lock:', 'with self.lock:'], { sound: 'soft' });
  for (const [i, a] of all.entries()) { while (!a.done) q.pass(); done[i] = q.passes - before; if (i === 2) e.changed = q.swaps - swaps; } const first = done[0], last = done.at(-1), half = 3;
  for (let i = 0; i < half; i++) Object.assign(talk(ALL[i]), { say: words(answersOf(ALL[i])[0]), tick: true, wait: undefined }); for (let i = half; i < ALL.length; i++) talk(ALL[i]).wait = i > half ? `${i - half} before` : ' '; wear(e, ALL[half]);
  step(`${done[half - 1]} passes later three of them have their answer. The strips have changed ${COUNT[e.changed]} times.`, [P, 'self.swaps += 1', 'self.swaps += 1']);
  for (let i = half; i < ALL.length; i++) Object.assign(talk(ALL[i]), { say: words(answersOf(ALL[i])[0]), tick: true, wait: undefined }); wear(e, ALL.at(-1));
  step(`The first one waited for ${first} passes, the last one for ${last}. And the wall was the same all the time.`, [A, 'return write(', 'write('], { sound: 'no', key: true }); void wall;
  return { steps: e.steps, end: { bad: true, say: '<b>One wall for everybody, but one voice at a time.</b> The line gets longer with every customer.', go: 'Next: v3, one pass for all' } };
}

const around = () => ALL.map((who, i) => ({ k: who, who, strips: TRAINED[who], on: 'base', nest: i }));
function v3() {
  const e = episode(3), { s, step, talk } = e, B = 'v3-forward', O = 'v3-pass', q = createServer({ version: 3 }); for (const who of ALL) q.add(who, TRAINED[who]); const say = (a) => a.words.map((w) => RUN.words[w]);
  s.walls = [model()]; s.ells = shelf(); s.card = cardOf(q);
  step(`The same wall and the same ${COUNT[ALL.length]} voices. But now the wall never changes its clothes.`, [B, 'return self.base(x)', 'self.base(x)']);
  s.ells = around(); step('All strips lie around the wall at once, one L outside the other.', [B, 'A = self.A[self.slots]', 'self.A[self.slots]'], { key: true });
  const a = q.ask('harbour', ASK), b = q.ask('manor', ASK), on = (...l) => { s.ells = around().map((x) => ({ ...x, dim: !l.includes(x.who), focus: false })); }; s.talks = [{ k: 'h', lane: 0, ask: ASK, who: 'harbour', wait: ' ' }, { k: 'm', lane: 1, ask: ASK, who: 'manor', wait: ' ' }]; on('harbour', 'manor');
  step('One person asks the pirate, and one asks the butler. Both questions become rows of one batch.', [O, 'self.active.append(', 'self.active.append(']);
  q.pass(); const two = (x, y, from, more) => { Object.assign(talk('h'), { say: say(x), per: PER * 1.6, from, fresh: true, wait: undefined }); Object.assign(talk('m'), { say: say(y), per: PER * 1.6, from, fresh: true, wait: undefined }); return { passes: [pass('base', 'h', q.passes - from, 'harbour', { per: PER * 1.6 }), pass('base', 'm', q.passes - from, 'manor', { per: PER * 1.6 })], ...more }; };
  step('Both rows go through the wall together. Beside it, each one takes the strips of its own voice.', [B, 'narrow = torch.bmm(x, A.mT)', 'torch.bmm(x, A.mT)'], two(a, b, 0, { key: true, sound: 'yes' }));
  q.pass(); q.pass(); step('One pass, two words. And again, and again.', [O, 'words = next_words(', 'next_words('], two(a, b, 1));
  while (!a.done || !b.done) q.pass(); const na = a.words.length, nb = b.words.length, took = q.passes; const more = two(a, b, 3); talk('h').tick = talk('m').tick = true;
  step(`${took} passes. The long answer decides: ${nb} words, and one more pass for its end mark.`, [O, 'words = next_words(', 'next_words('], { ...more, sound: 'yes', key: true, ask: { text: `The pirate says ${na} words and the butler ${nb}, and each one ends with an end mark. **How many passes for both?**`, options: [[String(na + nb + 2), na + nb + 2], [String(took), took], [String(na + 1), na + 1]], truth: took } });
  /* somebody comes later */
  const c = q.ask('yogi', ASK); q.pass(); q.pass(); q.pass(); const d = q.ask('granny', ASK); q.pass(); s.lanes = 3; s.talks = [{ k: 'yogi', lane: 0, ask: ASK, who: 'yogi', say: say(c), per: PER * 1.6, from: 2, fresh: true }, { k: 'granny', lane: 1, ask: ASK, who: 'granny', say: say(d), per: PER * 1.6, from: 0, fresh: true }]; on('yogi', 'granny');
  step('Granny is asked in the middle of an answer of the yogi. She joins at the next word.', [O, 'self.active.append(', 'self.active.append('], { key: true, passes: [pass('base', 'yogi', 1, 'yogi', { per: PER * 1.6 }), pass('base', 'granny', 1, 'granny', { per: PER * 1.6 })] });
  while (!c.done || !d.done) q.pass(); const start = q.passes, all = ALL.map((who) => q.ask(who, ASK)); while (all.some((x) => !x.done)) q.pass(); const together = q.passes - start, alone = all.reduce((n, x) => n + x.words.length + 1, 0); s.lanes = ALL.length; s.ells = around(); s.talks = ALL.map((who, i) => ({ k: who, lane: i, ask: ASK, who, say: say(all[i]), per: PER, fresh: true, tick: true }));
  step(`All ${COUNT[ALL.length]} at once: ${together} passes. One after the other they needed ${alone}.`, [O, 'words = next_words(', 'next_words('], { sound: 'hit', key: true, passes: ALL.map((who, i) => pass('base', who, all[i].words.length, who)) });
  return { steps: e.steps, together, alone, end: { say: `<b>One wall, ${COUNT[ALL.length]} voices, one pass.</b> This is how one graphics card serves many small customers.`, go: null } };
}


export const stories = [v0, v1, v2, v3];
