/* The trained models of run.json, and what the page asks them: who looks where, what comes next, which friend. The numbers
   come from gpt.js, the words from cafe.js. No pictures here. */
import RUN from './run.json' with { type: 'json' };
import { Cache, best, chances, load, read } from './gpt.js';
import { WORDS, numbers } from './cafe.js';

const MODELS = {}, NAME = ['v0', 'v1', 'v2', 'v2'];                       // v3 has the weights of v2: it only remembers
/** The model of a version. mask false: the one that was trained without its mask */
export const modelOf = (version, { mask = true } = {}) => { const name = NAME[version] + (mask ? '' : ' without mask'); return (MODELS[name] ??= load(RUN, name)); };
export const WINDOW = RUN.models.v2.config.context_length, HEADS = RUN.models.v2.config.n_head, FACTS = RUN;

/** Reads a text (or only its new words, with a cache) and gives what a picture needs. at: a place in the text, the last one if you say nothing */
export function think(model, words, cache = null) {
  const start = cache ? cache.length : 0, out = read(model, numbers(words).slice(start), cache), last = words.length - 1;
  return { ...out, start,
    chance: (at = last, choice) => chances(out.logits[at - start], choice),
    look: (floor, at = last) => out.looks[floor].map((head) => (model.mask ? head.weights[at - start].slice(0, at + 1) : head.weights[at - start])),
    numbers: (step, at = last) => out.path[step][at - start], switches: (floor, at = last) => out.wide[floor][at - start] };
}
export const word = (chance) => WORDS[best(chance)];
/** The likeliest words as rows for the picture: [[word, chance, tone, focus], ...]. The words in `first` stand on top, so that they stay where they are when only the chances change */
export function guesses(chance, { first = [], tone = () => undefined, focus = null, count = 5 } = {}) {
  const rest = WORDS.map((w, i) => [w, chance[i]]).filter(([w]) => !first.includes(w)).sort((a, b) => b[1] - a[1]); return [...first.map((w) => [w, chance[WORDS.indexOf(w)]]), ...rest].slice(0, count).map(([w, v]) => [w, v, tone(w), w === focus]);
}
export { Cache };

/** The model writes `count` words, one after the other, as generate() does. choice(chance, words) picks one */
export function write(model, words, count, choice = word) {
  const all = [...words]; for (let i = 0; i < count; i++) all.push(choice(think(model, all.slice(-model.config.context_length)).chance(), all)); return all;
}
