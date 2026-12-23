/* The lab's three engines in small, with the same rules as the Rust code: a pattern becomes the same machine of states
   (pattern.rs, nfa.rs), and v0, v1 and v2 count a "look" at the same places (v0.rs, v1.rs, v2.rs). No pictures here.
   Each run keeps what happened, one entry for each look (v0) or each letter (v1, v2), so the picture can show it.
   check.mjs writes cases from this file, and labs/regex-engine/tests/page.rs asks the real code the same. */

export const MATCH = 0, MAX_LOOKS = 1_000_000, MAX_STEPS = 10_000, MAX_LENGTH = 200;
const KEEP = 30_000;            // so many looks of v0 are kept for the picture, the rest is only counted
const CLASSES = { d: [['0', '9']], w: [['a', 'z'], ['A', 'Z'], ['0', '9'], ['_', '_']], s: [[' ', ' '], ['\t', '\r']] };

export const fits = (set, c) => set.ranges.some(([a, b]) => a <= c && c <= b) !== set.not;
const one = (c) => ({ ranges: [[c, c]], not: false });

/* ---------- the pattern becomes a tree (pattern.rs) ---------- */
export function parse(pattern) {
  const chars = [...pattern]; let at = 0;
  const fail = (why) => { throw new Error(why); }, peek = () => chars[at], next = () => chars[at++], eat = (c) => (chars[at] === c ? (at++, true) : false);
  function escaped() {
    const c = next(); if (c === undefined) fail('the pattern ends with a backslash'); const low = c.toLowerCase();
    if ('dws'.includes(low)) return { ranges: CLASSES[low], not: c !== low }; const plain = { n: '\n', t: '\t', r: '\r' }[c]; if (plain) return one(plain);
    if (/[a-zA-Z0-9]/.test(c)) fail(`\\${c} is not supported`); return one(c);
  }
  function classChar() {
    const c = next(); if (c === undefined) fail('a [ is never closed'); if (c === '[') fail('write \\[ for a [ inside of [ ]'); if (c !== '\\') return one(c);
    const set = escaped(); if (set.not) fail('\\D, \\W and \\S are not supported between [ and ]'); return set;
  }
  const single = (set) => (set.ranges.length === 1 && set.ranges[0][0] === set.ranges[0][1] && !set.not ? set.ranges[0][0] : null);
  function group() {
    const not = eat('^'), ranges = [];
    while (!eat(']')) {
      const first = classChar(), last = chars[at + 1] === ']'; if (peek() !== '-' || last) { ranges.push(...first.ranges); continue; }
      const dash = at++, from = single(first), to = single(classChar()); if (from === null || to === null || from > to) fail(`the - at ${dash} makes no range`); ranges.push([from, to]);
    }
    if (!ranges.length) fail('there is nothing between [ and ]'); return { ranges, not };
  }
  function single_() {
    const from = at, c = next(); if (c === undefined) fail('the pattern ends too early');
    if (c === '^') return { kind: 'start' }; if (c === '$') return { kind: 'end' };
    const set = c === '.' ? { ranges: [['\n', '\n']], not: true } : c === '\\' ? escaped() : c === '[' ? group() : null;
    if (set) return { kind: 'char', set, label: chars.slice(from, at).join('') };
    if (c === '(') { const part = either(); if (!eat(')')) fail(`the ( at ${from} is never closed`); return part; }
    if (c === '*' || c === '+' || c === '?') fail(`the ${c} at ${from} has nothing to repeat`); if (c === '{') fail(`the { at ${from}: a{2} is not supported, write aa`);
    return { kind: 'char', set: one(c), label: c };
  }
  function repeated() { const part = single_(); return eat('*') ? { kind: 'star', part } : eat('+') ? { kind: 'plus', part } : eat('?') ? { kind: 'maybe', part } : part; }
  function sequence() { const parts = []; while (peek() !== undefined && peek() !== '|' && peek() !== ')') parts.push(repeated()); return { kind: 'seq', parts }; }
  function either() { const a = sequence(); return eat('|') ? { kind: 'either', a, b: either() } : a; }
  if (chars.length > MAX_LENGTH) fail(`a pattern can have ${MAX_LENGTH} characters at most`);
  const tree = either(); if (peek() !== undefined) fail(`the ) at ${at} was never opened`); return tree;
}

/* ---------- the tree becomes states (nfa.rs): from the end to the front. Each part of the tree remembers its state ---------- */
export function compile(pattern) {
  let tree; try { tree = parse(pattern); } catch (e) { return { error: e.message }; }
  const states = [{ kind: 'match' }], put = (s) => states.push(s) - 1;
  function build(part, next) {
    if (part.kind === 'char') return (part.id = put({ kind: 'read', set: part.set, label: part.label, next }));
    if (part.kind === 'start' || part.kind === 'end') return (part.id = put({ kind: part.kind, next }));
    if (part.kind === 'seq') return part.parts.reduceRight((n, p) => build(p, n), next);
    if (part.kind === 'either') { const a = build(part.a, next), b = build(part.b, next); return (part.id = put({ kind: 'split', a, b })); }
    if (part.kind === 'maybe') { const once = build(part.part, next); return (part.id = put({ kind: 'split', a: once, b: next })); }
    const split = (part.id = put({ kind: 'split', a: next, b: next })), round = build(part.part, split); states[split] = { kind: 'split', a: round, b: next }; return part.kind === 'star' ? split : round;
  }
  const start = build(tree, MATCH); return { pattern, tree, states, start };
}

/* ---------- v0: try one way, and go back (v0.rs) ---------- */
/* How many looks v0 would need, counted without doing them one by one: a place that was counted once costs the same
   every time. So this also tells what lies far behind the limit. Infinity: it runs in a circle. */
export function count(m, text) {
  const t = [...text], n = m.states.length, memo = new Map(), open = new Set();
  function go(s, at) {
    const key = at * n + s, known = memo.get(key); if (known) return known; if (open.has(key)) return [Infinity, false]; open.add(key);
    const q = m.states[s]; let r = [1, q.kind === 'match'];
    const then = (to, i) => { if (r[1] || r[0] === Infinity) return; const [looks, found] = go(to, i); r = [r[0] + looks, found]; };
    if (q.kind === 'split') { then(q.a, at); then(q.b, at); }
    else if (q.kind === 'read') { if (at < t.length && fits(q.set, t[at])) then(q.next, at + 1); }
    else if (q.kind === 'start') { if (at === 0) then(q.next, at); }
    else if (q.kind === 'end') { if (at === t.length) then(q.next, at); }
    open.delete(key); memo.set(key, r); return r;
  }
  let looks = 0;
  try { for (let begin = 0; begin <= t.length; begin++) { const [l, found] = go(m.start, begin); looks += l; if (found) return { looks, found: true }; if (looks === Infinity) break; } } catch { return { looks: Infinity, found: false }; }
  return { looks, found: false };
}

export function v0(m, text, max = MAX_LOOKS) {
  const t = [...text], all = count(m, text), gaveUp = all.looks > max, frames = [], threads = [], open = [];
  const thread = (parent, col, born) => threads.push({ parent, col, born, reads: [], end: null, forked: false, found: false }) - 1;
  let looks = 0, found = false;
  outer: for (let begin = 0; begin <= t.length && !found; begin++) {
    open.length = 0; open.push({ s: m.start, at: begin, th: null, from: null, note: false });
    while (open.length) {
      if (looks >= KEEP || looks >= max) break outer;
      const e = open.pop(); looks++; const th = e.th ?? thread(e.parent ?? -1, e.at, looks), q = m.states[e.s], was = frames.at(-1);
      const f = { s: e.s, at: e.at, th, note: e.note, fork: e.from, prev: was ? was.s : null, fresh: e.from === null, dead: false, begin }; frames.push(f);
      const go = (to, at = e.at) => open.push({ s: to, at, th, from: e.s });
      if (q.kind === 'match') { found = true; threads[th].found = true; threads[th].end = looks; }
      else if (q.kind === 'split') { threads[th].forked = true; open.push({ s: q.b, at: e.at, th: null, parent: th, from: e.s, note: true }); go(q.a); }
      else if (q.kind === 'read' && e.at < t.length && fits(q.set, t[e.at])) { go(q.next, e.at + 1); threads[th].reads.push(looks + 1); }
      else if (q.kind === 'start' && e.at === 0) go(q.next);
      else if (q.kind === 'end' && e.at === t.length) go(q.next);
      else { f.dead = true; threads[th].end = looks; }
      f.open = open.filter((o) => o.note).map((o) => o.from);
      if (found) break;
    }
  }
  return { version: 0, m, text: t, frames, threads, looks: gaveUp ? max + 1 : all.looks, needs: all.looks, found: all.found, gaveUp, lists: 0 };
}

/* ---------- v1: all ways at once (v1.rs) ---------- */
/* put a state into the list, with all that it leads to without reading. `twice`: the line that looks whether it is there
   already is missing, so it stands there once for each way that leads to it. Gives false when it never ends */
function add(m, list, state, place, from, chain, twice) {
  const known = list.has(state);
  if (known && !twice) { if (from !== null) list.merged.push([...chain, state]); return true; }
  const way = [...chain, state]; if (way.length > m.states.length + 2) return false;
  if (!known) { list.set(state, 0); list.ways.push(way); } list.set(state, list.get(state) + from);
  const q = m.states[state];
  if (q.kind === 'split') return add(m, list, q.a, place, from, way, twice) && add(m, list, q.b, place, from, way, twice);
  if ((q.kind === 'start' && place.start) || (q.kind === 'end' && place.end)) return add(m, list, q.next, place, from, way, twice);
  return true;
}
const fresh = () => Object.assign(new Map(), { ways: [], merged: [] });
export const size = (list) => { let n = 0; for (const v of list.values()) n += v; return n; };
export function begin(m, empty, twice = false) { const list = fresh(); return add(m, list, m.start, { start: true, end: empty }, 1, [], twice) ? list : null; }
export function step(m, active, c, last, twice = false) {
  const next = fresh(), place = { start: false, end: last };
  for (const [s, times] of active) { const q = m.states[s]; if (q.kind === 'read' && fits(q.set, c) && !add(m, next, q.next, place, times, [s], twice)) return null; }
  return add(m, next, m.start, place, 1, [], twice) ? next : null;
}

export function v1(m, text, how = {}) {
  const t = [...text]; let list = begin(m, !t.length, how.twice); if (!list) return { version: 1, m, text: t, frames: [], looks: 0, crash: true, found: false, lists: 0 };
  let looks = size(list); const frames = [{ i: 0, list, looks }];
  for (let i = 0; i < t.length && !list.has(MATCH); i++) {
    list = step(m, list, t[i], i === t.length - 1, how.twice); if (!list) return { version: 1, m, text: t, frames, looks, crash: true, found: false, lists: 0 };
    looks += size(list); frames.push({ i: i + 1, list, looks });
  }
  return { version: 1, m, text: t, frames, looks, found: list.has(MATCH), lists: 0 };
}

/* ---------- v2: remember every step (v2.rs) ---------- */
export const memory = () => ({ lists: [], numbers: new Map(), table: new Map(), sweeps: 0 });
export function v2(m, text, how = {}, memo = memory()) {
  const t = [...text], max = how.max ?? MAX_STEPS; let looks = 0, most = 0;
  const number = (list) => {
    const states = [...list.keys()].sort((a, b) => a - b), key = states.join(' '); let n = memo.numbers.get(key);
    if (n === undefined) { n = memo.lists.push(states) - 1; memo.numbers.set(key, n); }
    most = Math.max(most, memo.lists.length); return n;
  };
  let card = number(begin(m, !t.length));
  const look = () => ({ card, cards: memo.lists.length, steps: memo.table.size, sweeps: memo.sweeps }), frames = [{ i: 0, known: false, list: null, looks: 0, ...look() }];
  for (let i = 0; i < t.length && memo.lists[card][0] !== MATCH; i++) {
    const key = `${card} ${t[i]} ${i === t.length - 1}`, from = card; let list = null, swept = false; looks++;
    const known = memo.table.get(key);
    if (known !== undefined) card = known;
    else {
      list = step(m, new Map(memo.lists[card].map((s) => [s, 1])), t[i], i === t.length - 1); looks += list.size;
      if (how.keep !== true && memo.table.size >= max) { memo.table.clear(); memo.lists = []; memo.numbers.clear(); memo.sweeps++; swept = true; card = number(list); }
      else { card = number(list); memo.table.set(key, card); }
    }
    frames.push({ i: i + 1, from, known: known !== undefined, list, swept, looks, ...look() });
  }
  return { version: 2, m, text: t, frames, memo, looks, found: memo.lists[card][0] === MATCH, lists: memo.lists.length, steps: memo.table.size, most };
}

/* one search with the version of the switch */
export const search = (version, m, text, how = {}, memo) => (version === 0 ? v0(m, text, how.looks) : version === 1 ? v1(m, text, how) : v2(m, text, how, memo));

/* `n` letters a and b without any order, the same in every run (the numbers of examples/demo.rs) */
export function mixed(n) {
  let dice = 1, out = ''; for (let i = 0; i < n; i++) { dice = (Math.imul(dice, 1103515245) + 12345) >>> 0; out += (dice >>> 16) & 1 ? 'b' : 'a'; } return out;
}
export const word = (n) => Array.from({ length: n }, (_, i) => 'thequickbrownfoxjumpsoverlazydog'[i % 32]).join('');
export const attack = (n) => 'a'.repeat(n) + 'b';
export const many = (n) => 'a' + '[ab]'.repeat(n) + 'c';
export const nice = (n) => (n === Infinity ? 'no end of' : Math.round(n).toLocaleString('en-US'));
