/* The four episodes of the page, one for each version: two friends order, and a machine has to guess the covered word.
   Every share, chance and written word comes out of the trained models (model.js), so the picture shows what they really do. */
import { NEVER, answer, cut, faults } from './cafe.js';
import { WINDOW, guesses, modelOf, think, word, write } from './model.js';
import { colours, scene, took } from './picture.js';

const ORDERS = 'tea for ana. milk for ben.', FIRST = cut(`${ORDERS} first was`).words, GETS = cut(`${ORDERS} who gets milk?`).words, WAS = 9, ASK = 11, ANA = 2, BEN = 6, FRIENDS = ['ana', 'ben'];
/* ana and ben change places */
const swap = (words) => words.map((w) => (w === 'ana' ? 'ben' : w === 'ben' ? 'ana' : w)), swapped = FIRST.map((_, i) => (i === ANA ? BEN : i === BEN ? ANA : i));

/* one episode: step() writes down a sentence, a line of code and the picture after it */
function episode() { const steps = []; return { steps, step(say, at, view, more = {}) { const { ask, sound = 'step', key = false, ...rest } = more; steps.push({ say, at, view: scene({ ...view, ...rest }), ask, sound, key }); } }; }
/* the words as bricks. ids: a brick keeps its id when it moves to another place */
const bricks = (words, more = {}, ids = null) => { const tone = colours(words); return words.map((text, i) => ({ id: ids ? ids[i] : i, text, tone: tone(text), ...(more[i] || {}) })); };
const on = (at, more = {}) => ({ [at]: { focus: true, ...more } }), wrong = (list) => Object.fromEntries(list.map((i) => [i, { hurt: true }]));
const list = (chance, focus = null) => guesses(chance, { first: FRIENDS, focus, tone: colours(FRIENDS) });
/* what each word took in its first look: that goes up with it */
const tookAll = (model, words) => { const it = think(model, words); return words.map((_, i) => took(it.look(0, i), words)); };

function v0() {
  const { steps, step } = episode(), model = modelOf(0), whole = [...FIRST, answer(FIRST), '.'], hidden = WAS + 1, A = 'v0-attention', F = 'v0-forward';
  const all = think(model, whole), products = all.looks[0][0].products[WAS], scores = products.map((v) => v / Math.sqrt(32)), look = all.look(0, WAS), chance = all.chance(WAS), base = { row: bricks(whole, on(WAS)), cover: hidden, gap: false }, tall = Math.max(...products.map(Math.abs)), num = (v) => v.toFixed(1);
  step('Ana orders tea, then Ben orders milk. Who was first? The next word is covered, but **you know it.**', null, { row: bricks(whole), cover: hidden, gap: false, cafe: [[ANA, 'tea'], [BEN, 'milk']] }, { sound: 'soft' });
  const before = [...Array(WAS).keys()], every = [...whole.keys()], threads = (to) => [{ to: WAS, thread: to }];
  step('A machine shall learn this game. Its last word looks back at all the words before it.', [F, 'q = self.query(x)', 'self.query(x)'], { ...base, streams: threads(before) }, { sound: 'ride' });
  step('Its question is compared with the label of every word. The better they fit, the higher the score.', [A, 'scores = q @ k', 'q @ k.transpose(-2, -1)'], { ...base, streams: threads(every), scores: { values: products, show: num, scale: tall } }, { key: true });
  step('A score is a sum of 32 products, so it can get loud. The square root of 32 turns all of them down.', [A, 'math.sqrt(d_k)', 'math.sqrt(d_k)'], { ...base, streams: threads(every), scores: { values: scores, show: num, scale: tall } });
  step('Two bars stand on the cover. That is cheating: they already know the answer. They are taken out.', [A, 'scores.masked_fill', 'mask, -math.inf'], { ...base, streams: threads(before), scores: { values: scores.map((v, i) => (i > WAS ? -Infinity : v)), show: num, scale: tall } }, { sound: 'no', key: true, more: (v) => v.marks.push({ k: 'no', to: 'a' + hidden, text: 'No peeking', tone: 'bad' }) });
  step('Softmax turns the scores into shares. All shares together are always 100 percent.', [A, 'F.softmax(', 'F.softmax(scores, dim=-1)'], { ...base, scores: { values: look[0], show: (v) => `${Math.round(v * 100)}%`, share: true } });
  step('And now it looks. It takes as much of each word as its share says. The stripe shows what came from whom.', [A, 'return kept @ v', 'kept @ v'], { ...base, streams: [{ to: WAS, look }] }, { sound: 'ride', key: true });
  step('Out of this mix comes a chance for every next word.', [F, 'self.lm_head(seen)', 'self.lm_head(seen)'], { ...base, streams: [{ to: WAS, look }], chance: { list: list(chance) } }, { sound: 'hit' });
  const other = swap(FIRST), was = think(model, FIRST).chance(), after = think(model, other), moved = Math.max(...after.chance().map((v, i) => Math.abs(v - was[i])));
  step('Nothing at all. The streams move with their words, but the mix is the same.', [A, 'return kept @ v', 'kept @ v'], { row: bricks(other, on(WAS), swapped), streams: [{ to: WAS, look: after.look(0) }], chance: { list: list(after.chance()) } }, { key: true, ask: { text: 'Ana and ben change places, so now ben was first. **What does the guess do?**', options: [['It follows them', 'follows'], ['It gets unsure', 'less'], ['Nothing at all', 'same']], truth: moved < 1e-9 ? 'same' : word(after.chance()) === 'ben' ? 'follows' : 'less' } });
  step('For this machine a text is a heap of words. It knows what was said, but not in which order.', [F, 'x = self.token_emb(ids)', 'self.token_emb(ids)'], { row: bricks(other, on(WAS, { took: took(after.look(0), other) }), swapped), heap: 1, chance: { list: list(after.chance()) } }, { sound: 'off', key: true });
  return { steps, end: { bad: true, say: '<b>In a heap nobody is first.</b> Every word needs a place.', go: 'Next: v1, a whole block' } };
}

function v1() {
  const { steps, step } = episode(), model = modelOf(1), it = think(model, FIRST), F = 'v1-forward', B = 'v1-block', base = { row: bricks(FIRST, on(WAS)), seats: true }, look = it.look(0), four = ['v1-heads', 'attention(q, k, v, mask', 'attention(q, k, v, mask, dropout)'], name = `"was" in place ${WAS}`;
  const firstHead = look.map((h, i) => [h[ANA], i]).sort((a, b) => b[0] - a[0])[0][1], waiting = { ...base, row: bricks(FIRST, on(WAS, { took: false })) }, added = { ...base, row: bricks(FIRST, on(WAS, { took: took(look, FIRST) })) };
  step('The same text. But now every place has a number, and the machine can see it.', [F, 'self.pos_emb(places)', 'self.pos_emb(places)'], base, { key: true });
  step('To the machine a word is 32 numbers. The numbers of its place are added to them.', [F, 'self.pos_emb(places)', 'self.token_emb(ids) + self.pos_emb(places)'], { ...base, numbers: { values: it.numbers(1), name } });
  step('Four heads look back at the same time, each with its own question. This one wants to know who sits in place 2.', four, { ...waiting, numbers: { values: it.numbers(1), name }, streams: [{ to: WAS, look, only: firstHead }] }, { key: true, sound: 'ride' });
  step('These are all four of them.', four, { ...waiting, numbers: { values: it.numbers(1), name }, streams: [{ to: WAS, look }] });
  step('What they bring is added to the 32 numbers. The word itself stays: nothing is replaced.', [B, 'x = x + self.drop(seen)', 'x + self.drop(seen)'], { ...added, numbers: { values: it.numbers(2), name: '"was" and what it saw' }, streams: [{ to: WAS, look }] });
  step('Then every word thinks for itself: 128 switches, and some of them go on.', [B, 'self.mlp(', 'self.mlp(self.norm2(x))'], { ...added, numbers: { values: it.numbers(2), name: '"was" and what it saw' }, switches: it.switches(0) });
  step('Ana was first, and now the machine knows it.', [F, 'self.lm_head(', 'self.lm_head(self.norm(x))'], { ...added, numbers: { values: it.numbers(3), name: '"was" after one block' }, chance: { list: list(it.chance(), word(it.chance())) } }, { key: true, sound: 'yes' });
  const two = think(model, GETS), c = two.chance(), gets = { row: bricks(GETS, on(ASK)), seats: true };
  step('A harder one. The answer is in the text again: milk for ben.', [F, 'self.token_emb(ids)', 'self.token_emb(ids)'], gets, { sound: 'soft' });
  step('It only leans. It has found both friends, but not who ordered the milk: **at other tables it is right half the time.**', [F, 'self.lm_head(', 'self.lm_head(self.norm(x))'], { ...gets, streams: [{ to: ASK, look: two.look(0) }], chance: { list: list(c) } }, { key: true, sound: 'no', ask: { text: 'It sees every word and every place. **Whom does it name?**', options: [['ben', 'ben'], ['ana', 'ana'], ['It cannot tell', 'both']], truth: Math.max(...c) < .8 ? 'both' : word(c) } });
  step('All words look at the same time. When the question mark looks at ben, ben has not looked at anything yet.', four, { ...gets, streams: [{ to: ASK, look: two.look(0) }], chance: { list: list(c) }, more: (v) => v.marks.push({ k: 'm', to: 'a' + BEN, text: 'I am ben. More I do not know.', tone: 'plain' }) });
  return { steps, end: { bad: true, say: '<b>It knows who was first, but not who gets what.</b> One look is not enough.', go: 'Next: v2, look twice' } };
}

/* the second floor: the same words, each with what it saw downstairs added to it */
const upstairs = (words, more = {}, { k = null } = {}) => words.map((t, at) => ({ id: at, took: t, ...(k ? { k: `b${k}:${at}` } : {}), ...(more[at] || {}) }));

function v2() {
  const { steps, step } = episode(), model = modelOf(2), it = think(model, GETS), F = 'v2-forward', G = 'v2-generate', block = [F, 'x, weights = block(x', 'block(x, self.mask[:T, :T])'], row = bricks(GETS), up = upstairs(tookAll(model, GETS)), only = (...ids) => up.filter((u) => ids.includes(u.id)), looked = (words, more, o) => upstairs(tookAll(model, words), more, o);
  const c = it.chance(), second = it.look(1), share = (at) => second.reduce((s, h) => s + h[at], 0) / second.length, thick = share(ANA) > share(BEN) ? 'ana' : 'ben';
  step('The question that was too hard, and two blocks: one on top of the other.', [F, 'for block in self.blocks', 'self.blocks'], { row: bricks(GETS, on(ASK)), up: [] }, { sound: 'soft' });
  step('Downstairs ben looks back at the words before him, and takes a share of each.', block, { row: bricks(GETS, on(BEN)), up: [], streams: [{ to: BEN, look: it.look(0, BEN) }] }, { key: true });
  step('Then he goes up, **with what he saw added to him.** Upstairs he is more than the word ben.', block, { row, up: only(BEN).map((u) => ({ ...u, focus: true })), streams: [{ to: BEN, look: it.look(0, BEN) }] });
  step('The question mark does the same: it looks back, and takes along what it finds.', block, { row, up: only(BEN, ASK).map((u) => ({ ...u, focus: u.id === ASK })), streams: [{ to: ASK, look: it.look(0) }] });
  step('All the others go up as well. None of them is only a word any more.', [F, 'looks.append(weights)'], { row, up }, { sound: 'ride' });
  const high = { row, up: looked(GETS, on(ASK)), streams: [{ floor: 'b', to: ASK, look: second }] };
  step(`Upstairs the question looks a second time. Of the two friends, **${thick} gets the most.**`, block, high, { key: true, sound: 'ride' });
  step(`It says **${word(c)}**, and is sure. A stream carries all that a word saw, so **the thickest one need not be the answer.**`, [F, 'return self.lm_head', 'self.lm_head(self.norm(x))'], { ...high, chance: { list: list(c, word(c)) } }, { key: true, sound: 'yes', ask: { text: `The thickest stream to a friend goes to ${thick}. **Whom does it name?**`, options: [['ana', 'ana'], ['ben', 'ben'], ['It cannot tell', 'both']], truth: Math.max(...c) < .8 ? 'both' : word(c) } });
  const odd = cut(`tea for ben. ${NEVER.join(' for ')}. who gets ${NEVER[0]}?`).words, two = think(model, odd), o = two.chance();
  step('It believes the text. It has not learned who eats what: it has learned to look it up.', block, { row: bricks(odd, {}, odd.map((_, i) => 100 + i)), up: looked(odd, on(ASK)).map((u) => ({ ...u, id: 100 + u.id })), streams: [{ floor: 'b', to: ASK, look: two.look(1) }], chance: { list: list(o, word(o)) } }, { key: true, sound: 'hit', ask: { text: `No text of its training ever said "${NEVER.join(' for ')}". This one does. **Who gets ${NEVER[0]}?**`, options: [['ana', 'ana'], ['ben', 'ben'], ['Somebody else', 'other']], truth: FRIENDS.includes(word(o)) ? word(o) : 'other' } });
  const more = write(model, GETS, 2), one = more.slice(0, 13), count = (value) => ({ value, name: 'words read' });
  step('Back to ben and his milk. The word falls into the row, and the next one has to be guessed.', [G, 'torch.cat([ids, new]', 'torch.cat([ids, new], dim=1)'], { row: bricks(one, on(12, { enter: 'drop' })), up, count: count(12) });
  step('For that all 13 words go up again. Twelve of them have not changed at all.', [G, 'model(seen)', 'model(seen)'], { row: bricks(one), up: looked(one, on(12), { k: 2 }), count: count(12 + 13) }, { key: true, sound: 'ride' });
  step('One more word, and all 14 go up once more.', [G, 'model(seen)', 'model(seen)'], { row: bricks(more), up: looked(more, on(13), { k: 3 }), count: count(12 + 13 + 14) }, { sound: 'ride' });
  return { steps, end: { say: '<b>The right friend.</b> But for every new word it reads the whole text again.', go: 'Next: v3, remember it' } };
}

function v3() {
  const { steps, step } = episode(), model = modelOf(3), it = think(model, GETS), text = write(model, GETS, WINDOW - 11), R = 'v3-read', G = 'v3-generate', count = (value, sub) => ({ value, name: 'words read', sub });
  const stone = (n, more = {}) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i, { solid: true, ...(more[i] || {}) }]));
  const looked = (words, more, o) => upstairs(tookAll(model, words), more, o);
  step('The same weights as in v2. The first time it has to read all 12 words.', [G, 'logits = read(model', 'read(model, new, cache)'], { row: bricks(GETS), up: looked(GETS), count: count(12) }, { sound: 'soft' });
  step('But it keeps what it worked out: a key and a value for every word, on both floors. They are stone now.', ['v3-add', 'self.k[layer', 'self.k[layer, :, :, self.length:end] = k'], { row: bricks(GETS, stone(12)), up: looked(GETS, stone(12)), count: count(12) }, { key: true });
  const ben = text.slice(0, 13), a = think(model, ben), glass = stone(12, {}); glass[12] = { focus: true };
  step('Ben comes. He is the only new word, so he goes up alone.', [R, 'start = cache.length', 'cache.length'], { row: bricks(ben, { ...glass, 12: { focus: true, enter: 'drop' } }), up: looked(ben, glass), count: count(13) }, { key: true });
  step('He looks at the stones as if they had been read again. The answers are those of v2.', [R, 'cache.add(', 'cache.add(layer, k, v)'], { row: bricks(ben, glass), up: looked(ben, glass), streams: [{ floor: 'b', to: 12, look: a.look(1) }], count: count(13) }, { sound: 'ride' });
  const twenty = text.slice(0, 20), was = Array.from({ length: 8 }, (_, i) => 12 + i).reduce((s, n) => s + n, 0), now = 12 + 7;
  step(`${now}: the first twelve, and then every new word once.`, [R, 'start = cache.length', 'cache.length'], { row: bricks(twenty, stone(20, { 19: { solid: false, focus: true } })), up: looked(twenty, stone(20)).slice(0, 19), count: count(now, `v2 needs ${was}`) }, { key: true, sound: 'hit', ask: { text: `It writes eight more words. v2 reads ${was} words for that. **How many does v3 read?**`, options: [[String(was / 2), was / 2], [String(now), now], ['8', 8]], truth: now } });
  const full = text.slice(0, WINDOW), next = text.slice(1, WINDOW + 1);
  step(`The row has ${WINDOW} places, and now all of them are taken.`, [G, 'if cache.length == model.window', 'cache.length == model.window'], { row: bricks(full, stone(WINDOW)), up: looked(full, stone(WINDOW)), gap: false, seats: true, count: count(WINDOW) });
  step('All of them. The first word falls out, everybody moves one place, and what was kept fits no more.', [G, 'cache.length = 0', null, 7], { row: bricks(next, {}, next.map((_, i) => i + 1)), up: looked(next, {}, { k: 9 }).map((u) => ({ ...u, id: u.id + 1 })), gap: false, seats: true, crash: true, jolt: .8, count: count(WINDOW * 2) }, { key: true, sound: 'off', ask: { text: 'One more word has to go in. **How many words does it read now?**', options: [['1', 1], ['12', 12], [`All ${WINDOW}`, WINDOW]], truth: next.length } });
  return { steps, end: { say: '<b>That is a whole GPT, only small.</b> You know how it works. Now try to break it.', go: null } };
}

export const stories = [v0, v1, v2, v3];
