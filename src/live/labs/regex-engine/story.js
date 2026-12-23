/* The three episodes of the page, one for each version. The searches are real (regex.js): every look, every card and every
   answer comes out of them. Here is only which pattern and text run, and where the film stops for a sentence. */
import { attack, compile, count, many, memory, mixed, nice, v0, v1, v2, word } from './regex.js';
import { picture, shot } from './map.js';

export const EVIL = '^(a+)+$', NAME = '^[a-z]+$';
const evil = compile(EVIL), name = compile(NAME), pile = compile(many(2));

/* a film over the looks or letters from a to b: slowly first, then faster, and never more pictures than the eye can use */
function film(run, a, b, more, { first = 520, long = 4600 } = {}) {
  const n = b - a, jump = Math.max(1, Math.ceil(n / 60)), list = []; for (let i = a + jump; i < b; i += jump) list.push(i); list.push(b);
  let ms = first; const shots = list.map((i, k) => { const d = Math.max(Math.min(first, long / list.length), ms); ms *= .93; return [shot(run, i, { ...more, done: false }), d, k]; });
  return shots;
}
function step(steps, run, to, say, at, { from = null, ask, sound = 'step', key = false, ms = 620, pace, long, ...more } = {}) {
  const last = shot(run, to, more), view = picture(last, { ms }), view2 = view;
  if (from !== null && to - from > 1) { const l = film(run, from, to, more, { first: pace, long }); view2.film = l.slice(0, -1).map(([s, d]) => [picture(s, { ms: d, quick: d < 330 }), d]); }
  steps.push({ say, at, view: view2, ask, sound, key });
}
const end = (run) => run.frames.length - 1;

function first() {
  const steps = [], five = v0(evil, attack(5)), six = v0(evil, attack(6)), twelve = v0(evil, attack(12)), thirty = v0(evil, attack(30));
  const note = five.frames.findIndex((f) => f.open.length), dead = five.frames.findIndex((f) => f.dead), again = five.frames.findIndex((f, i) => i > dead && f.dead);
  step(steps, five, -1, 'Ana checks each new name with the pattern ^(a+)+$. A stranger types five a’s and a b.', null, { sound: 'soft' });
  step(steps, five, note + 1, 'A runner rides the rails and reads. At a fork it writes a note, and takes the first rail.', ['v0-loop', 'open.push((*second, at));', 'second'], { from: -1, pace: 700 });
  step(steps, five, dead, 'It reads all five a’s. Then comes the b, and no station takes it. A dead end.', ['v0-read', 'chars.fit(text[at])', 'fit'], { from: note + 1, pace: 360, sound: 'no', key: true });
  step(steps, five, again, 'So it jumps back to the newest note, and tries the other rail.', ['v0-loop', 'open.pop()', 'pop()'], { from: dead, pace: 800, sound: 'ride', key: true });
  step(steps, five, 62, 'Each try leaves a thread under the text. Where a note was written, a thread branches off.', ['v0-loop', 'self.looks += 1;', 'looks'], { from: again, pace: 260, long: 5200 });
  step(steps, five, end(five), `${nice(five.looks)} looks for six letters, and the answer is no. The b stood there from the start.`, ['v0-begin', 'Ok(false)', 'false'], { from: 62, pace: 200, done: true, sound: 'soft' });
  step(steps, six, end(six), `${nice(six.looks)} looks. One letter more, and the work has doubled.`, ['v0-loop', 'Split(first, second)', 'Split'], { from: -1, pace: 90, long: 3200, done: true, key: true, ask: { text: 'Now the stranger sends one a more. **How many looks this time?**', options: [['168', 168], [nice(six.looks), six.looks], ['972', 972]], truth: six.looks } });
  step(steps, twelve, end(twelve), `Twelve a’s: ${nice(twelve.looks)} looks. Each thread is one try that failed.`, ['v0-loop', 'open.pop()', 'pop()'], { from: -1, pace: 100, long: 4200, done: true });
  step(steps, thirty, end(thirty), `Thirty a’s would take ${nice(thirty.needs)} looks. The lab stops at a million and gives up.`, ['v0-limit', 'return Err(GaveUp);', 'GaveUp'], { done: true, sound: 'no', key: true });
  return { steps, end: { say: '<b>Each a doubles the work.</b> Thirty letters from a stranger keep this search busy.', go: 'Next: v1, all ways at once', bad: true } };
}
function second() {
  const steps = [], shadow = v0(evil, attack(5)), five = v1(evil, attack(5)), six = v1(evil, attack(6)), thirty = v1(evil, attack(30)), ann = v1(name, 'bananarama'), more = { shadow };
  step(steps, five, 0, 'The same text. Now nobody runs. All places where the search could be light up at once.', ['v1-add', 'active.push(state);', 'push'], { ...more, sound: 'soft' });
  step(steps, five, 1, 'One letter is read, and every light moves on together.', ['v1-step', 'add(nfa, &mut next, *to, place);', '*to'], { ...more, ms: 1100, key: true, sound: 'ride' });
  step(steps, five, 2, 'Two ways meet at a station. It stays one light, because what comes next is the same.', ['v1-add', 'active.contains(&state)', 'contains'], { ...more, ms: 1100, one: true, key: true, sound: 'hit' });
  step(steps, five, 5, 'Under each letter, the number of lights. It stays the same, and v0’s bush is only a shadow.', ['v1-search', 'self.looks += active.len();', 'len()'], { ...more, from: 2, pace: 800 });
  step(steps, five, end(five), `No lit station takes the b. No match, after ${five.looks} looks. v0 needed ${nice(shadow.looks)}.`, ['v1-step', 'if chars.fit(c) {', 'fit'], { ...more, ms: 1000, done: true, cross: true, key: true, sound: 'yes' });
  step(steps, six, end(six), `${six.looks}. One letter more is one round more, and nothing doubles.`, ['v1-search', 'active = step(&self.nfa, &active, c, last);', 'step'], { from: 0, pace: 520, done: true, ask: { text: 'Again one a more. **How many looks does v1 need now?**', options: [[String(six.looks), six.looks], [String(2 * five.looks), 2 * five.looks], [nice(2 * shadow.looks - 2), 2 * shadow.looks - 2]], truth: six.looks } });
  step(steps, thirty, end(thirty), `Thirty a’s: ${thirty.looks} looks. v0 would need ${nice(count(evil, attack(30)).looks)}.`, ['v1-search', 'while let Some(c) = chars.next() {', 'next()'], { from: 0, pace: 260, long: 3600, done: true, sound: 'yes', key: true });
  step(steps, ann, 5, 'A normal name, and a pattern for small letters. The very same stations light up, letter after letter.', ['v1-step', 'let mut next = vec![];', 'vec![]'], { from: 0, pace: 760 });
  step(steps, ann, end(ann), 'v1 builds this list from nothing for every letter. It never notices that it knows it.', ['v1-step', 'let mut next = vec![];', 'vec![]'], { from: 5, pace: 560, done: true, sound: 'soft' });
  return { steps, end: { say: '<b>Safe, but forgetful.</b> The same list is built again and again.', go: 'Next: v2, remember each step', bad: true } };
}
function third() {
  const steps = [], ann = v2(name, 'bananarama'), long = v2(name, word(1000)), thirty = v2(evil, attack(30));
  const text = mixed(14), grow = v2(pile, text), swept = v2(pile, text, { max: 6 }), sweep = swept.frames.findIndex((f) => f.swept), known = ann.frames.findIndex((f) => f.known);
  step(steps, ann, 0, 'The same name. Now each set of lit stations becomes a card with a number.', ['v2-number', 'self.lists.push(states.clone());', 'push'], { sound: 'soft', key: true });
  step(steps, ann, 1, 'The b is new, so the map lights as in v1. The set it ends in gets card 2.', ['v2-next', 'let states = step(', 'step'], { ms: 1500, sound: 'ride' });
  step(steps, ann, known - 1, 'The a and the n are new steps too. Both end in the same set, so no card is added.', ['v2-number', 'self.numbers.get(&states)', 'get'], { from: 1, pace: 1300 });
  step(steps, ann, known, 'An a again. The table knows this step, so the map stays dark and the pointer jumps.', ['v2-next', 'return known;', 'known'], { ms: 900, key: true, sound: 'hit' });
  step(steps, ann, end(ann), `${ann.frames.length - 1} letters, ${ann.lists} cards. A known step costs one look, however large the map is.`, ['v2-next', 'self.table.get(&(list, c, last))', 'get'], { from: known, pace: 620, done: true, sound: 'yes' });
  step(steps, long, end(long), `${long.lists} cards. A card stands for a set of lights, not for a letter.`, ['v2-next', 'self.table.insert((list, c, last), next);', 'insert'], { from: 0, pace: 120, long: 4200, done: true, key: true, ask: { text: 'Now this pattern reads a text of 1,000 letters. **How many cards does it make?**', options: [[String(long.lists), long.lists], ['26', 26], ['1,000', 1000]], truth: long.lists } });
  step(steps, thirty, end(thirty), `The evil text: ${thirty.lists} cards, and one look for almost every a.`, ['v2-next', 'return known;', 'known'], { from: 0, pace: 420, long: 4200, done: true, sound: 'yes' });
  step(steps, grow, end(grow), 'This pattern wants an a, two more letters, then c. It must remember each a, so cards pile up.', ['v2-number', 'self.lists.push(states.clone());', 'push'], { from: 0, pace: 700, long: 6000, key: true });
  step(steps, swept, sweep, 'Here the table holds 6 steps. When it is full, all cards are swept away, and it starts again.', ['v2-next', 'self.table.clear();', 'clear()'], { from: 0, pace: 300, ms: 1200, sound: 'off', key: true });
  return { steps, end: { say: '<b>A known step is one look.</b> The table has a limit: in the lab, 10,000 steps.', go: null } };
}
export const stories = [first, second, third];
