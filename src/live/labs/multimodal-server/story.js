/* The four episodes, one for each version, with the same picture and the same question. Every letter, every thread and every
   count comes out of model.js, which runs the lab's own weights, so nothing here is made up. */
import { SQUARES, answer, board, pictureCache, rowsOf } from './model.js';
import { passRange, render } from './art.js';

export const ANA = board(['CATS', 'DOGS', 'OWLS', 'BEES']), BEN = board(['MILK', 'EGGS', 'RICE', 'SALT']);
const swap = (b, i, j) => { const l = [...b]; [l[i], l[j]] = [l[j], l[i]]; return l.join(''); };
export const SWAPPED = swap(ANA, 4, 6);      // two letters of row 2 change places: DOGS becomes GODS
const SWAPPED_IDS = Array.from({ length: 16 }, (_, i) => (i === 4 ? 6 : i === 6 ? 4 : i));

function episode() {
  const steps = [], S = { rows: ANA, name: 'photo.png, from Ana', row: 0, said: [], look: null, count: null };
  /* the light and the breaking belong to one step: the next one starts without them */
  const step = (say, at, { ask, sound = 'step', key = false } = {}, change = {}) => { Object.assign(S, { run: null, crash: null }, change); const mine = { ...S, said: [...S.said], shelf: S.shelf && [...S.shelf] }; steps.push({ say, at, ask, sound, key, view: (room) => render(mine, room) }); };
  /* the letters of one answer, one step each */
  const write = (got, say, at, { version, from = 0, first = {} }) => got.steps.forEach((w, i) => { from += version === 3 && !i ? w.places - SQUARES : w.places; step(say(w, i, from), at(i), { sound: i === got.steps.length - 1 ? 'hit' : 'soft', key: i === 0 }, { said: got.steps.slice(0, i + 1).map((x) => x.word), look: w.look, count: from, run: passRange(version, i, version === 3), ...(i ? {} : first) }); });
  return { S, step, steps, write };
}

function v0() {
  const { step, steps, write } = episode(), got = answer(0, ANA, 2), after = answer(0, SWAPPED, 2), moved = got.said === after.said ? 'No' : 'Yes';
  step('Ana sends a picture and asks: **what is in row 2?** You can read it. Can a model?', null, {}, { row: 2, mark: true });
  step('A model reads numbers. The picture is cut into **16 squares** of 14 by 14 pixels.', ['squares', 'reshape', 'reshape'], { key: true }, { cut: true, mark: false });
  step('Each square is turned into a list of numbers, one **token** each.', ['v0-answer', 'model.see', 'model.see(squares(picture))'], {}, { tokens: 'squares' });
  step('v0 takes the **average** of the 16. The whole picture is now one token.', ['v0-answer', 'seen.mean', 'mean'], { key: true, sound: 'ride' }, { tokens: 'average' });
  step('The question lines up behind it.', ['v0-answer', 'torch.cat', 'asked + said'], {}, { words: true });
  write(got, (w, i) => (i ? `Then it writes **${w.word}**.` : `It writes **${w.word}**. It can only look at that one grey token.`), () => ['v0-answer', 'argmax', 'argmax'], { version: 0 });
  step(`Row 2 is DOGS. It said **${got.said}**: letters from the picture, but not from that row.`, ['v0-answer', 'seen.mean', 'mean'], { sound: 'no' }, { look: null, bad: true, mark: true });
  step(moved === 'No' ? '**No.** Two letters changed places, and the average is the same, dot for dot. So is the answer.' : '**Yes**, this time the answer moved.', ['v0-answer', 'seen.mean', 'dim=0'],
    { ask: { text: 'Now D and G change places. **Does v0 answer differently?**', options: [['Yes', 'Yes'], ['No', 'No']], truth: moved }, sound: 'off', key: true }, { rows: SWAPPED, ids: SWAPPED_IDS, said: [...after.said], count: null });
  return { steps, end: { say: '<b>It knows what, not where.</b> An average has no order.', go: 'Next: v1, every square stays', bad: true } };
}

function v1() {
  const { step, steps, write } = episode(), got = answer(1, ANA, 2), n = got.places;
  step('The same picture, the same question: **what is in row 2?**', null, {}, { row: 2, mark: true });
  step('v1 cuts it into 16 squares and **keeps all of them**: 16 tokens, each with its place.', ['v1-answer', 'model.see', 'model.see(squares(picture))'], { key: true, sound: 'ride' }, { cut: true, tokens: 'squares', mark: false });
  step('The words go behind them: **19 places** for the model to read.', ['v1-answer', 'torch.cat', 'seen'], {}, { words: true });
  got.steps.slice(0, 3).reduce((total, w, i) => { total += w.places; step(i ? `For **${w.word}**, all of it goes through the model again: ${w.places} places.` : `It writes **${w.word}**, looking at the first square of row 2.`, ['v1-answer', i ? 'range(len(x))' : 'argmax', i ? 'range(len(x))' : 'argmax'], { key: !i, sound: 'soft' }, { said: got.steps.slice(0, i + 1).map((x) => x.word), look: w.look, count: total, run: passRange(1, i) }); return total; }, 0);
  step(`**${got.said}.** Right. And it took **${n} places** for 4 letters, the squares read 4 times.`, ['v1-answer', 'range(len(x))', 'range(len(x))'],
    { ask: { text: 'Now the fourth letter. **How many places went through the model for the whole answer?**', options: [['23', 23], [String(n), n], ['16', 16]], truth: n }, sound: 'hit', key: true }, { said: [...got.said], look: got.steps.at(-1).look, count: n, loud: true, run: passRange(1, got.steps.length - 1) });
  return { steps, end: { say: '<b>Right, but wasteful.</b> A photo of 336 pixels is 576 squares, read again for every word.', go: 'Next: v2, keep what was made', bad: true } };
}

function v2() {
  const { step, steps } = episode(), got = answer(2, ANA, 2), next = answer(2, ANA, 3), again = next.places - (next.steps.length - 1) - 3;
  const thrown = [...Array.from({ length: SQUARES }, (_, i) => 'q' + i), ...got.steps.map((_, i) => 'a' + i), 'w12'];
  const letters = (g, say) => { let total = 0; g.steps.forEach((w, i) => { total += w.places; step(say(w, i, total), ['v2-step', i ? 'model.say' : 'scores[-1]', i ? '[at], kv' : 'argmax'], { sound: 'soft', key: !i }, { said: g.steps.slice(0, i + 1).map((x) => x.word), look: w.look, count: total, loud: false, run: passRange(2, i) }); }); };
  step('The same picture, the same question: **what is in row 2?**', null, {}, { row: 2, mark: true });
  step('16 squares and 3 words go through the model **once**.', ['v2-once', 'range(len(x))', 'range(len(x))'], {}, { cut: true, tokens: 'squares', words: true, mark: false, count: 19, run: passRange(2, 0) });
  step('What each layer made of them is kept: **keys and values**. This is the KV cache.', ['kv', 'torch.cat([past[0]', 'past[0]'], { key: true, sound: 'yes' }, { kept: true });
  letters(got, (w, i, total) => (i ? `For **${w.word}** only the newest token runs: ${total} places so far.` : `It writes **${w.word}**. All that was kept is read, not computed.`));
  step(`**All ${again}.** The answer was done, so v2 threw away everything it had kept.`, ['v2-once', 'model.see', 'picture'],
    { ask: { text: 'Next, Ana asks about row 3 of the same picture. **How many of its 16 squares are computed again?**', options: [['None, they are kept', 0], ['Only row 3, so 4', 4], ['All 16', SQUARES]], truth: again }, sound: 'off', key: true }, { row: 3, said: [], look: null, words: true, tokens: null, kept: false, count: 0, crash: thrown });
  step('The squares go through the model again, with the new words: **19 places**.', ['v2-once', 'torch.cat', 'seen'], {}, { tokens: 'squares', count: 19, loud: true, run: passRange(2, 0) });
  letters(next, (w, i) => (i ? `Then it writes **${w.word}**.` : `It writes **${w.word}**, the first letter of row 3.`));
  return { steps, end: { say: '<b>Each place once, but only within one answer.</b> The next question starts from zero.', go: 'Next: v3, keep the picture', bad: true } };
}

function v3() {
  const { step, steps, write } = episode(), cache = pictureCache(), got = { ...answer(3, ANA, 2, cache), reused: 0 }, next = answer(3, ANA, 3, cache), bens = answer(3, BEN, 2, cache);
  const entry = (rows, name) => ({ key: rows, rows, name });
  step('The same picture, the same question, and now a **shelf** for pictures. It is empty.', null, {}, { row: 2, mark: true, shelf: [] });
  step('The squares go through the model once. What it made of them goes **on the shelf**.', ['v3-of', 'self.kept[key] = kv', 'kv'], { key: true, sound: 'ride' }, { cut: true, mark: false, tokens: 'squares', kept: true, count: 16, shelf: [entry(ANA, 'Ana')], hit: ANA, run: [0, SQUARES - 1] });
  step('The entry is found by **what is in the picture**: a digest of its pixels.', ['v3-key', 'picture.digest()', 'digest()'], {}, {});
  write(got, (w, i) => (i ? `Then it writes **${w.word}**.` : `The words run behind the squares, and it writes **${w.word}**.`), () => ['v3-answer', 'model.say(asked)', 'kv'], { version: 3, from: SQUARES, first: { words: true, hit: null } });
  step('Later, Ana asks about **row 3** of the same picture.', ['v3-answer', 'cache.of', 'cache.of(model, picture)'], { key: true }, { row: 3, said: [], look: null, count: 0, hit: ANA });
  step(`**${next.places} places.** The 16 squares come from the shelf. Only the words run.`, ['v3-of', 'if key not in', 'not in'],
    { ask: { text: 'How many places go through the model **this time**?', options: [['22', 22], [String(next.places), next.places], ['82', 82]], truth: next.places }, sound: 'hit', key: true }, { said: [...next.said], look: next.steps.at(-1).look, count: next.places, loud: true, run: [SQUARES, SQUARES + 2 + next.steps.length - 1] });
  step('Ben sends a picture of his own. Its file is **also called photo.png**.', ['v3-key', 'picture.digest()', 'picture'], { key: true }, { rows: BEN, name: 'photo.png, from Ben', loud: false, row: 2, said: [], look: null, tokens: null, kept: false, count: null, hit: null, words: true });
  step(`**No.** Other pixels, another digest, another entry. He gets his own row: **${bens.said}**.`, ['v3-key', 'picture.digest()', 'digest()'],
    { ask: { text: 'Same file name, same question. **Does Ben get the answer about Ana\'s picture?**', options: [['Yes, from the shelf', 'yes'], ['No, his own', 'no']], truth: bens.said === got.said ? 'yes' : 'no' }, sound: 'yes', key: true }, { tokens: 'squares', kept: true, said: [...bens.said], look: bens.steps.at(-1).look, shelf: [entry(ANA, 'Ana'), entry(BEN, 'Ben')], hit: BEN, count: bens.places, run: [0, SQUARES + 2 + bens.steps.length - 1] });
  return { steps, end: { say: '<b>Each picture is read once,</b> and nobody gets another one\'s answer.', go: null, bad: false } };
}

export const stories = [v0, v1, v2, v3];
export { rowsOf };
