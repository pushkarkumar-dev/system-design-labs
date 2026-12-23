/* The small world of the texts: friends at a table in a cafe, who ordered what, who was first, and who gets it. The words and
   the rules are those of labs/transformer/src/texts.py. The page needs them to make up questions and to judge the answers:
   the model knows nothing of this file, it has only read texts. */
export const NAMES = 'ana ben cem dia eli fay gus hal'.split(' '), THINGS = 'tea milk soup cake rice fish pie jam'.split(' '), WORDS = [...NAMES, ...THINGS, 'for', 'who', 'gets', 'first', 'was', '?', '.'];
/* No text that the model learned from says "fish for ana" */
export const NEVER = ['fish', 'ana'];
export const isName = (w) => NAMES.includes(w), isThing = (w) => THINGS.includes(w), numbers = (words) => words.map((w) => WORDS.indexOf(w));

/** "Tea for Ana. Who gets tea?" as [tea, for, ana, ., who, gets, tea, ?], and the words that the model never learned */
export function cut(text) { const all = text.toLowerCase().match(/\p{L}+|[^\p{L}\s]/gu) || []; return { words: all.filter((w) => WORDS.includes(w)), unknown: [...new Set(all.filter((w) => /\p{L}/u.test(w) && !WORDS.includes(w)))] }; }
export const say = (words) => words.join(' ').replace(/ ([?.])/g, '$1');

/** Who ordered what, as far as the text tells: [[tea, ana], ...]. What was said first counts */
export function orders(words) { const all = []; words.forEach((w, i) => { const n = words[i + 2]; if (isThing(w) && words[i + 1] === 'for' && isName(n) && !all.some(([t, m]) => t === w || m === n)) all.push([w, n]); }); return all; }
/** The friend that has to come next, or null when the text does not say it */
export function answer(words) { const all = orders(words), [who, gets, what, end] = words.slice(-4); return words.slice(-2).join(' ') === 'first was' ? all[0]?.[1] ?? null : who === 'who' && gets === 'gets' && end === '?' ? all.find(([t]) => t === what)?.[1] ?? null : null; }
/** The places of words that cannot stand where they stand. There are three sentences: "tea for ana .", "who gets tea ? ana ." and "first was ana ." */
export function faults(words) {
  const NEXT = { start: (w) => (isThing(w) ? 'for' : w === 'who' ? 'gets' : w === 'first' ? 'was' : 0), for: (w) => w === 'for' && 'name', gets: (w) => w === 'gets' && 'thing', was: (w) => w === 'was' && 'name', thing: (w) => isThing(w) && '?', '?': (w) => w === '?' && 'name', name: (w) => isName(w) && 'end', end: (w) => w === '.' && 'start' };
  const again = (w) => ({ for: 'name', who: 'gets', gets: 'thing', first: 'was', was: 'name', '?': 'name' })[w] || (isName(w) ? 'end' : isThing(w) ? 'for' : 'start'), wrong = []; let at = 'start'; words.forEach((w, i) => { const to = NEXT[at](w); if (to) at = to; else { wrong.push(i); at = again(w); } }); return wrong;
}

const some = (list, n, random) => { const rest = [...list], out = []; while (out.length < n) out.push(rest.splice(Math.floor(random() * rest.length), 1)[0]); return out; };
/** Some orders, and a sentence that somebody has to end. first: "first was", else "who gets ... ?" with one of the things. menu: what can be ordered */
export function quiz(random, { friends = 2, first = false, menu = THINGS } = {}) {
  for (;;) { const names = some(NAMES, friends, random), things = some(menu, friends, random), about = Math.floor(random() * friends); if (names.some((n, i) => things[i] === NEVER[0] && n === NEVER[1])) continue; return { words: [...names.flatMap((n, i) => [things[i], 'for', n, '.']), ...(first ? ['first', 'was'] : ['who', 'gets', things[about], '?'])], right: names[first ? 0 : about], names, things }; }
}
