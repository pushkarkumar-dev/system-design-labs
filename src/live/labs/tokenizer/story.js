/* The four episodes of the page, one for each version, all with the same three sentences and the same new message.
   Every token, every count and every number in them comes out of bpe.js, so nothing here is made up. */
import { bytesOf, createTokenizer, most, pairs, split } from './bpe.js';
import { tile } from './tiles.js';

export const TEXT = 'see the dog. the dog! the dog?', NEWS = 'my dog 🙂';
const ROWS = [0, 12, 21], WORDS = split(TEXT), KINDS = [...new Set(WORDS)];           // where the three sentences start, the words, the different words
export const ink = (s) => s.replace(/ /g, '␣');
/* what stands on a tile. A byte that is only a piece of a letter is shown as its number, in hexadecimal */
export const face = (T, id) => { if (!T.vocab[id]) return ['?']; const t = T.show(id); return t.includes('�') ? T.vocab[id].map((b) => b.toString(16).toUpperCase().padStart(2, '0')) : [...t]; };
/* the glue ran from one word into the next */
export const crosses = (t) => split(t).length > 1;
const add = (l) => l.reduce((a, b) => a + b, 0), VIOLET = 3;

function episode(version) {
  const T = createTokenizer({ version, ...(version ? {} : { training: TEXT }) }), steps = []; if (version) T.start(TEXT);
  /* what the picture shows now. Every step keeps a copy */
  let now = { book: null, race: null, cut: false, piles: false, mark: null, dim: null, news: null, work: null, reads: 'strip' };
  const snapshot = () => (version ? { parts: T.parts.map((p) => ({ ...p })), counts: new Map(T.counts) } : null), load = (s) => { if (s) { T.parts = s.parts; T.counts = s.counts; } };
  const step = (say, at, { ask, sound = 'step', key = false, ...fx } = {}) => { const mine = { ...now, book: now.book && [...now.book] }, state = snapshot(); steps.push({ say, at, ask, sound, key, view: (room) => { const back = snapshot(), was = now; load(state); now = mine; try { return { ...picture(room), ...fx }; } finally { load(back); now = was; } } }); };

  /* the training text as tiles: { s: its first byte, id, t: text, w: number of its word, word } */
  const tiles = () => {
    if (!version) return [...TEXT].map((t, s) => ({ s, id: T.encode(t)[0], t, w: 0 })); const out = []; let s = 0;
    (version === 1 ? [TEXT] : WORDS).forEach((word, w) => (version === 3 ? T.parts.find((p) => p.word === word) : T.parts[w]).ids.forEach((id) => { out.push({ s, id, w, word, t: T.show(id) }); s += T.vocab[id].length; })); return out;
  };
  const many = () => (version ? add(T.parts.map((p) => p.ids.length * p.n)) : TEXT.length);
  const race = (n) => [...T.counts].filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1] || (most(new Map([a, b])) === a[0] ? -1 : 1)).slice(0, n), name = (k) => k.split(',').map((i) => ink(T.show(+i))).join(' ');

  /* ---------- the picture ---------- */
  function picture(room) {
    const slim = room.narrow, L = slim ? { size: [8, 6], x: .22, y: .16, w: .52, h: .8, row: 1.12, gap: .1 } : { size: [14, 7.2], x: .45, y: .5, w: .62, h: 1.06, row: 1.5, gap: .27 }, cell = [L.w, L.h], X = slim ? .22 : 10.35, bricks = [], labels = [], boxes = [], trays = [], charts = [], links = [];
    const starts = {}; WORDS.reduce((s, w, i) => { starts[i] = s; return s + w.length; }, 0);
    const home = (word) => { const i = KINDS.indexOf(word); return slim ? [[.22, .55], [2.1, .55], [4.9, .55], [3.3, 2.35], [4.5, 2.35], [5.7, 2.35]][i] : [[.45, 1.3], [2.75, 1.3], [5.85, 1.3], [.45, 3.45], [1.75, 3.45], [3.05, 3.45]][i]; };
    const list = tiles(); for (const t of list) {
      const look = { n: now.plain ? undefined : t.id, solid: version ? t.id > 255 : !now.plain, tone: version && crosses(t.t) ? VIOLET : undefined, focus: !!now.mark?.(t), dim: !!now.dim?.(t) }, letters = [...t.t];
      if (now.piles) { const [px, py] = home(t.word), q = WORDS.slice(0, t.w).filter((w) => w === t.word).length; bricks.push(tile('t' + t.s, [px + (t.s - starts[t.w]) * L.w + q * .15, py - q * .2], cell, letters, q ? { ...look, n: undefined, letters: undefined, focus: false } : look)); continue; }
      const r = ROWS.filter((s) => s <= t.s).length - 1, first = [0, 3, 6][r]; bricks.push(tile('t' + t.s, [L.x + (t.s - ROWS[r] + (r ? 3 : 0)) * L.w + (now.cut ? (t.w - first) * L.gap : 0), L.y + r * L.row], cell, letters, look));
    }
    if (now.piles) for (const w of KINDS) { const n = WORDS.filter((x) => x === w).length, [px, py] = home(w); labels.push({ k: 'x' + w, at: [px + .04, py - (n > 1 ? .52 : .14)], text: n > 1 ? `${n} times` : 'once', align: 'left', tone: n > 1 ? 'gold' : 'plain' }); }

    /* at the bottom, what goes into the model: one place for each token, or the new message, or how much work it was */
    const B = slim ? { x: .22, y: version ? 4.62 : 4.95, w: .52 } : { x: 2.95, y: 5.62, w: .62 };
    if (!slim) boxes.push({ k: 'model', at: [1.4, 6.2], kind: 'brain', name: 'The model', act: now.act ?? .25, tag: now.tag });
    if (now.news) {
      let x = B.x; labels.push({ k: 'newsname', at: [x, B.y - .2], text: now.newsName || 'A new message', align: 'left', tone: 'plain' });
      for (const t of now.news) { bricks.push(tile(t.k, [x, B.y], [B.w, L.h * (slim ? .92 : .9)], t.letters, { enter: 'drop', ...t.look })); x += t.letters.length * B.w; }
    } else if (now.work) { let x = B.x; const c = slim ? .17 : .225, h = slim ? .22 : .225, y = slim ? 4.35 : 5.55; for (const [title, rows, hot] of now.work) { labels.push({ k: 'w' + title, at: [x, y - .16], value: add(rows), show: (v) => `${title}${Math.round(v)} pairs${title ? '' : ' looked at'}`, align: 'left', tone: hot ? 'gold' : 'plain' }); rows.forEach((n, r) => { for (let i = 0; i < n; i++) bricks.push({ k: `w${title}${r}.${i}`, at: [x + i * c, y + r * h], size: [c, h], heat: hot ? 1 : .6, focus: false, solid: !!hot }); }); x += Math.max(...rows) * c + (slim ? .5 : .9); } }
    else if (now.reads === 'strip' && !slim) { const c = 6.9 / TEXT.length; if (now.plain) labels.push({ k: 'what', at: [B.x, B.y + .5], text: 'It can read numbers, but no letters.', align: 'left', tone: 'plain' }); else labels.push({ k: 'reads', at: [B.x, B.y - .2], value: many(), show: (v) => `The model reads ${Math.round(v)} tokens`, align: 'left', tone: now.loud ? 'gold' : 'plain' }); if (!now.plain) list.forEach((t, i) => bricks.push({ k: 'q' + t.s, at: [B.x + i * c, B.y], size: [c, .6], solid: version ? t.id > 255 : true, tone: version && crosses(t.t) ? VIOLET : undefined, from: 't' + t.s })); }
    if (slim && !now.plain && !now.piles && !now.news) labels.push({ k: 'reads', at: [.24, 2.62], value: many(), show: (v) => String(Math.round(v)), sub: 'tokens', size: 1.9, align: 'left', tone: now.loud ? 'gold' : undefined });

    /* on the right, what was learned: the letters of v0, or how often two stand side by side and the book of glue */
    if (!version) { trays.push({ k: 'list', at: slim ? [.22, 3.78] : [X, .75], size: slim ? [7.56, .6] : [3.4, 3.6], slots: slim ? [12, 1] : [4, 3], name: 'The list of v0', short: 'The list', sub: slim ? '' : 'letter, number', look: 'panel' }); T.chars.slice(0, now.known ?? 99).forEach((c, i) => bricks.push({ k: 'c' + i, on: 'list', i, text: i ? ink(c) : 'UNK', mono: true, sub: slim ? undefined : String(i), solid: true, hurt: !i && now.lost, focus: now.look === i, from: i ? 't' + TEXT.indexOf(c) : undefined })); }
    else if (!(slim && (now.news || now.work))) {
      const top = now.race ? race(slim ? 4 : 5) : []; if (top.length) charts.push({ k: 'race', kind: 'bars', at: slim ? [.22, 4.06] : [X, .75], size: slim ? [3.7, 1.75] : [3.4, 2.35], name: 'Side by side', sub: slim ? '' : 'how often', max: 4, bars: top.map(([k, c], i) => ({ k, name: name(k), value: c, text: String(c), tone: 0, focus: now.race === 'win' && !i })) });
      if (now.book) { const few = slim ? now.book.slice(-6) : now.book; trays.push({ k: 'book', at: slim ? [4.3, 4.06] : [X, 3.95], size: slim ? [3.5, 1.75] : [3.4, 2.8], slots: [2, slim ? 3 : 4], name: 'The glue book', short: 'Glue book', sub: slim ? '' : now.book.length === 1 ? '1 rule' : `${now.book.length || 'no'} rules`, look: 'panel' }); few.forEach((r, i) => bricks.push({ k: 'r' + r.id, on: 'book', i, text: ink(r.t), sub: slim ? undefined : String(r.id), mono: true, solid: true, tone: crosses(r.t) ? VIOLET : undefined, focus: now.fresh === r.id, from: now.fresh === r.id ? 't' + r.from : undefined })); }
    }
    for (const k of now.gone || []) if (!slim) links.push({ from: k, to: 'c0', tone: 'fail', sides: ['top', 'left'], bend: .3 });
    return { size: L.size, bricks, labels, boxes, trays, charts, links };
  }

  /* ---------- the training, one rule at a time ---------- */
  const seams = (id) => tiles().filter((t) => t.id === id).map((t) => 't' + t.s);
  const glue = () => { const r = T.step(); now.book.push({ id: r.id, t: T.show(r.id), from: tiles().find((t) => t.id === r.id).s }); now.fresh = r.id; return r; };
  const recount = () => { if (version === 3) return; T.counts = new Map(); T.parts.forEach((p) => pairs(p.ids).forEach((k) => T.counts.set(k, (T.counts.get(k) || 0) + p.n))); };
  /* the tiles of the pair that wins */
  const winner = () => { const k = most(T.counts), l = tiles(), hit = new Set(); l.forEach((t, i) => { const u = l[i + 1]; if (u && `${t.id},${u.id}` === k && t.w === u.w) hit.add(t.s).add(u.s); }); return (t) => hit.has(t.s); };
  const is = (id) => (t) => t.id === id;
  /* the new message: v0 has letters, all others have bytes or tokens */
  const news = (ids, look = () => ({})) => { let s = 0; return ids.map((id) => { const letters = version ? face(T, id) : [id ? [...NEWS][s] : 'UNK'], out = { k: 'm' + s, id, letters, look: { n: id, solid: version ? id > 255 : true, tone: version && crosses(T.show(id)) ? VIOLET : undefined, ...look(id, s) } }; s += version ? T.vocab[id].length : 1; return out; }); };
  return { T, now, step, steps, glue, recount, winner, is, seams, news, many, tiles };
}

function v0() {
  const { T, now, step, steps, news } = episode(0), chars = [...NEWS], A = 'v0-train', E = 'v0-encode', ids = T.encode(NEWS); now.plain = true; now.known = 0; now.tag = ['numbers only', 'gold'];
  step('This is a language model. It wants to read your text, but it can only read numbers.', null);
  now.tag = undefined; now.known = 99; step('So v0 collects every letter that it finds in the text, and gives each one a number.', [A, 'self.chars', 'sorted(set(text))'], { key: true });
  now.look = 0; step('Number 0 stays free. It is called UNK, and that means unknown.', [A, 'self.chars', '[UNK]'], { sound: 'soft' });
  now.look = 6; now.plain = false; now.reads = null; now.mark = (t) => t.t === 'e'; step('Now every letter becomes its number. An e is 6, every time.', [E, 'ids.append', 'self.vocab.get(ch, 0)'], { sound: 'hit' });
  now.look = now.mark = undefined; now.reads = 'strip'; now.loud = true; now.act = .9; step('Such a number is called a token. 30 letters are 30 tokens, and the model reads them one by one.', [E, 'return ids'], { key: true, sound: 'yes' });
  now.loud = false; now.act = .25; now.dim = () => true; now.news = chars.map((c, s) => ({ k: 'm' + s, letters: [c], look: { solid: false } })); step('A new message comes in. v0 made its list before it ever saw this one.', [E, 'for ch in text:']);
  now.news = news(ids, (id) => ({ hurt: !id })).map((t, s) => (t.id ? t : { ...t, k: 'lost' + s })); now.newsName = 'What the model gets'; now.lost = true;
  step('Three. The m, the y and the smile are not in the list, so all of them become number 0.', [E, 'ids.append', '0)'], { sound: 'no', key: true, crash: ['m0', 'm1', 'm7'], ask: { text: 'v0 looks up every letter of this message in its list. **How many letters get lost?**', options: [['None', 0], ['Only the smile', 1], ['Three', 3]], truth: ids.filter((i) => !i).length } });
  now.look = 0; now.gone = ['lost0', 'lost1', 'lost7']; step('For the model they are all the same now. Nobody can ever tell what they were.', ['v0-decode', 'return', 'self.chars[i]'], { sound: 'no' });
  return { steps, end: { bad: true, say: '<b>Unknown letters are lost, and every letter costs a token.</b> Both can be done better.', go: 'Next: v1, bytes and glue' } };
}

function v1() {
  const e = episode(1), { T, now, step, steps, glue, recount, winner, is, seams, news, many } = e, A = 'v1-train', bytes = bytesOf(NEWS), n0 = many(); now.dim = () => true; now.newsName = 'The new message';
  now.news = news(bytes, (id, s) => ({ tick: s < 2 || id > 127 })); step('v1 needs no list. It takes the bytes of the text, and there are only 256 different ones.', [A, 'ids = list(', 'text.encode("utf-8")'], { key: true });
  now.news = news(bytes, (id) => ({ focus: id > 127 })); step('Nothing is unknown any more. But the smile is four bytes, and more tokens are more work for the model.', [A, 'ids = list(', 'text.encode("utf-8")'], { sound: 'soft' });
  now.news = null; now.dim = null; now.book = []; now.scan = 1; step('So v1 learns some glue. It goes through the text and looks at all neighbours.', [A, 'counts = Counter', 'pairs(ids)'], { beams: [{ k: 'scan', at: [.3, .3], size: [1.1, 4.5] }] });
  recount(); now.race = 'all'; step('And it counts them. An e with a space behind it is there four times.', [A, 'counts = Counter', 'Counter(pairs(ids))'], { sound: 'ride', beams: [{ k: 'scan', at: [8.4, .3], size: [1.1, 4.5], ms: 1200 }] });
  now.race = 'win'; now.mark = winner(); step('No other two stand side by side more often. So these two win.', [A, 'pair = most_frequent', 'most_frequent(counts)']);
  glue(); now.mark = is(256); step(`Glue. They are one token now, with the next free number, 256. The text has ${many()} tokens left.`, [A, 'ids = merge', 'merge(ids, pair, new_id)'], { sound: 'hit', key: true, burst: seams(256) });
  recount(); now.fresh = 0; now.mark = winner(); step('Count again. Now this new token and the d stand side by side most often.', [A, 'counts = Counter', 'Counter(pairs(ids))']);
  glue(); now.mark = is(257); step('Glue again, and the book has a second rule. This is byte pair encoding, or BPE.', [A, 'self.learn', 'self.learn(pair, new_id)'], { sound: 'hit', burst: seams(257) });
  glue(); glue(); recount(); now.fresh = 259; now.mark = is(259); step('Two rules later there is a token that says "e dog". The glue does not know where a word ends.', [A, 'ids = merge', 'merge(ids, pair, new_id)'], { sound: 'hit', key: true, burst: seams(259) });
  glue(); glue(); glue(); recount(); now.fresh = 0; now.mark = null; now.race = null; now.loud = true; now.act = .8; step(`After seven rules, nothing is there twice any more. ${n0} tokens have become ${many()}.`, [A, 'if pair is None', 'pair is None'], { sound: 'yes', key: true });
  now.loud = false; now.act = .25; now.dim = () => true; now.news = news(bytes); step('Now the new message again. It gets the same rules, in the same order.', ['v1-encode', 'for pair, new_id', 'self.rules.items()']);
  now.news = news(T.encode(NEWS), (id, s) => ({ focus: s > 1 && s < 6 })); step('Four. The book has "e dog" and "the dog", but it never learned the dog alone.', ['v1-encode', 'ids = merge', 'merge(ids, pair, new_id)'], { sound: 'no', key: true, ask: { text: 'The dog was in the text three times. **How many tokens is " dog" in the new message?**', options: [['One', 1], ['Two', 2], ['Four', 4]], truth: T.encode(' dog').length } });
  now.news = news(T.encode(NEWS), (id) => ({ tick: id > 127 && id < 256 })); step('At least nothing is lost. The four bytes of the smile come together first, and then they are text again.', ['v1-decode', 'data = b', 'b"".join('], { sound: 'yes' });
  return { steps, end: { bad: true, say: '<b>Nothing is lost any more. But the glue runs from one word into the next.</b>', go: 'Next: v2, cut first' } };
}

function v2() {
  const e = episode(2), { T, now, step, steps, glue, recount, winner, is, seams, news, many } = e, A = 'v2-train', before = createTokenizer({ version: 1, training: TEXT }).encode(TEXT).length, rows = [], count = () => { rows.push(add(T.parts.map((p) => p.ids.length - 1))); }; now.book = [];
  step('The same text, and an empty book. But v2 does something before it counts.', [A, 'words = [list', 'split(text)'], { sound: 'soft' });
  now.cut = true; step('It cuts the text into words. The space goes with the word behind it.', [A, 'words = [list', 'split(text)'], { key: true });
  recount(); now.race = 'all'; step('Now it counts neighbours, but only inside of a word. Nobody looks over a gap.', [A, 'counts.update', 'pairs(word)']);
  now.race = 'win'; now.mark = winner(); step('Many are there three times. In a tie the higher numbers win, and these are t and h.', [A, 'pair = most_frequent', 'most_frequent(counts)']);
  count(); glue(); now.mark = is(256); step('Glue. It works as before, but it can never reach the next word.', [A, 'words = [merge', 'merge(w, pair, new_id)'], { sound: 'hit', burst: seams(256) });
  count(); glue(); recount(); now.mark = is(257); step('The next rule makes the word "the".', [A, 'self.learn', 'self.learn(pair, new_id)'], { sound: 'hit', burst: seams(257) });
  for (let i = 0; i < 3; i++) { count(); glue(); } recount(); now.mark = is(260); step('Three rules later the dog is one token, together with its space.', [A, 'words = [merge', 'merge(w, pair, new_id)'], { sound: 'hit', key: true, burst: seams(260) });
  count(); glue(); now.fresh = 0; now.mark = null; now.race = null; now.loud = true;
  step(`More. v2 makes ${many()} tokens, because every sign after a dog stays alone. But no token runs into the next word now.`, [A, 'for word in words', 'for word in words:'], { key: true, sound: 'yes', ask: { text: `v1 made ${before} tokens out of this text. **How many does v2 make?**`, options: [['Fewer', -1], [`${before} again`, 0], ['More', 1]], truth: Math.sign(many() - before) } });
  now.loud = false; now.dim = () => true; now.news = news(T.encode(NEWS), (id) => ({ focus: id === 260 })); step('And that pays off. In the new message the dog is one token too, with the same number 260.', ['v2-encode', 'ids += self.encode_word', 'self.encode_word(word)'], { sound: 'yes', key: true });
  now.news = null; now.work = [['', rows, false]]; step(`But look at the work. For each of the six rules, v2 went through all pairs again: ${T.work} looks.`, [A, 'counts.update', 'counts.update(pairs(word))'], { sound: 'no' });
  return { steps, end: { bad: true, say: '<b>Good tokens. But v2 reads the whole text again for every single rule.</b>', go: 'Next: v3, count once' }, rows };
}

function v3() {
  const e = episode(3), { T, now, step, steps, glue, winner, is, seams, news, tiles } = e, old = v2().rows, sum = add(old), same = createTokenizer({ version: 2, training: TEXT, size: 262 }), A = 'v3-train', C = 'v3-count', E = 'v3-encode', rows = [T.work], learn = () => { const w = T.work, r = glue(); rows.push(T.work - w); return r; }; now.cut = true; now.book = []; now.reads = null;
  const work = () => { now.work = [['', [...rows], true]]; };
  step('The same words again. Some of them are there three times, and their pairs are always the same.', [C, 'often = Counter', 'split(text)'], { sound: 'soft' });
  now.piles = true; step('So v3 puts equal words on one pile, and writes down how many there are.', [C, 'often = Counter', 'Counter(split(text))'], { key: true });
  now.race = 'all'; work(); step('It counts each pile only once. A pair on a pile of three counts as three.', [C, 'counts[pair] += often', 'often[word]']);
  now.race = 'win'; now.mark = winner(); step('And it writes down which pile has which pair. The t and the h win, and only one pile has them.', [C, 'where[pair].add', 'where[pair].add(word)']);
  learn(); work(); now.mark = is(256); now.dim = (t) => t.word !== ' the'; step('So only this pile changes. All the others stay as they are.', [A, 'for word in list', 'where[pair]'], { sound: 'hit', key: true, burst: seams(256).slice(0, 1) });
  now.mark = null; now.fresh = 0; step('Its old pairs go out of the count, and its new ones go in. Nobody reads the rest of the text.', [A, 'take_out(word)', 'take_out(word)'], { sound: 'soft' });
  learn(); work(); now.mark = is(257); step('The next rule is on the same pile.', [A, 'parts[word] = merge', 'merge(parts[word], pair, new_id)'], { sound: 'hit', burst: seams(257).slice(0, 1) });
  learn(); learn(); learn(); work(); now.mark = is(260); now.dim = (t) => t.word !== ' dog'; step('Then come three rules for the pile of the dog.', [A, 'parts[word] = merge', 'merge(parts[word], pair, new_id)'], { sound: 'hit', burst: seams(260).slice(0, 1) });
  learn(); now.mark = now.dim = null; now.fresh = 0; now.race = null; now.work = [['v2: ', old, false], ['v3: ', [...rows], true]];
  step(`${T.work}. The more often a text repeats its words, the more this saves.`, [A, 'put_in(word)', 'put_in(word)'], { key: true, sound: 'yes', ask: { text: `v2 needed ${sum} looks for these six rules. **How many did v3 need?**`, options: [[String(sum), sum], ['50', 50], ['26', 26]], truth: T.work } });
  now.piles = false; now.work = null; now.reads = 'strip'; now.act = .8; step(tiles().map((t) => t.id).join() === same.encode(TEXT).join() ? 'Back in line. These are the same tokens as in v2, number for number.' : 'These are other tokens than in v2.', [A, 'self.learn', 'self.learn(pair, new_id)'], { sound: 'yes' });
  now.act = .25; now.dim = () => true; now.newsName = 'The new message'; now.news = news(bytesOf(NEWS)); step('A new word is quicker too. v3 does not try all rules. It looks which pairs of the word are in the book.', [E, 'known = [p for p', 'if p in self.rules']);
  now.news = news(T.encode(NEWS), (id) => ({ focus: id === 260 })); step('Of those it glues the one that was learned first. In another order, other tokens could come out.', [E, 'first = min(known', 'key=self.rules.get'], { sound: 'hit', key: true });
  now.news = news(T.encode(NEWS), (id) => ({ tick: id === 260 })); step('The finished word goes into a cache. When it comes again, there is nothing left to do.', [E, 'self.cache[word] = ids', 'self.cache[word]'], { sound: 'yes' });
  return { steps, end: { say: '<b>GPT-2 cuts text in the same way, with 50,000 rules.</b> Now type your own words, and break it.', go: null } };
}

export const stories = [v0, v1, v2, v3];
