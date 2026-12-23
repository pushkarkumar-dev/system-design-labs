/* A story under the glue, line by line, for "Break it" and the missions. The rules, the story and the work of every training
   come from the lab's Python code (run.json, written by labs/tokenizer/scripts/page_run.py). How fast pairs are read and
   how much the model can see at once are settings of this simulation: SPEED and ROOM. */
import RUN from './run.json' with { type: 'json' };
import { bytesOf, createTokenizer, split } from './bpe.js';
import { crosses, face } from './story.js';
import { tile } from './tiles.js';

export const SPEED = 40000, ROOM = 512;                              // pairs a second in a training, tokens that the model can see
const REMEMBER = 13, VIOLET = 3, MOST = 28, KEEP = 66;               // seconds a result stays, the longest line, lines on the page
const big = (n) => n.toLocaleString('en-US'), some = (n, one, many = one + 's') => `${big(n)} ${n === 1 ? one : many}`, add = (l) => l.reduce((a, b) => a + b, 0), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/* the story in lines, cut in front of a space: [text, where it ends] */
const LINES = (() => { const out = []; let now = '', at = 0; const put = () => { if (now) out.push([now, at]); now = ''; }; for (const w of split(RUN.story)) { if (w.includes('\n')) put(); else { if (now.length + w.length > MOST) put(); now += w; } at += w.length; } put(); return out; })();
const PAGE = LINES.filter(([, end]) => end <= RUN.story.split('\n\n').slice(0, 5).join('\n\n').length).map(([l]) => l), LETTERS = PAGE.join('').length; export const PAGE_LETTERS = LETTERS;
const SMILES = ['what a good dog 🙂', 'a lamp for my café 🙂'], DOGS = 'my dog, the dog, a dog';

export function createLive({ version = 1, rate = 11, rules = 144, text = '', how = {}, same = null, random = Math.random } = {}) {
  const live = { version, rate, rules, text, result: null, book: same?.book ?? 0 }; let T = null, line = null, past = same ? same.past.map(({ id, text, kind }) => ({ id, text, kind })) : [], next = same?.next ?? Math.floor(random() * 30), serial = same ? same.serial + 1 : 1, lost = 0;
  let hold = null, training = null, sweep = null, again = null, asked = null, shown = 0, picked = null, events = [], turn = 0;
  const book = () => RUN.books[live.book], known = () => (version ? Math.min(live.rules, book().rules.v1.length) : 0), work = (n = known()) => (n ? book().pairs_read['v' + version][n - 1] : 0);
  function learn() { const before = T; T = version ? createTokenizer({ version, rules: book().rules[version === 1 ? 'v1' : 'v2'].slice(0, known()), how, before }) : createTokenizer({ version: 0, training: RUN.story.slice(0, book().letters) }); }
  learn();

  /* ---------- one line ---------- */
  /* a text as tokens: { id, letters, at: its first place, cross, hurt }, and as the text that comes back out of them */
  function cut(s) {
    const ids = T.encode(s), chars = [...s], tokens = []; let at = 0, i = 0; for (const id of ids) { const letters = version ? face(T, id) : [id ? chars[i++] : (i++, 'UNK')], t = { id, letters, at, solid: version ? id > 255 : true, cross: version > 0 && crosses(T.show(id)), hurt: !version && !id }; tokens.push(t); at += letters.length; }
    /* back again, word by word, so that a wrong word can be told from a right one */
    const back = []; let pos = 0, bad = 0; for (const w of version === 1 ? [s] : version ? split(s) : chars) { const got = [...T.decode(version ? T.word(w) : T.encode(w))], own = version ? got : [T.encode(w)[0] ? w : 'UNK'], want = [...w]; own.forEach((t, q) => { const ok = t === want[q], n = ok && version ? bytesOf(t).length : 1; back.push({ t, i: pos, n, bad: !ok }); pos += n; }); want.forEach((t, q) => { if (own[q] !== t) bad++; }); }
    const raw = version ? chars.flatMap((ch) => { const b = bytesOf(ch); return b.length > 1 ? b.map((x) => x.toString(16).toUpperCase()) : [ch]; }) : chars; return { text: s, tokens, raw, cells: Math.max(at, raw.length), back, bad, letters: chars.length };
  }
  const take = (s, kind = 'story', sec = 0) => { line = { ...cut(s), id: serial++, kind, p: 0, sec: sec || clamp(s.length / live.rate, .8, 7) }; return line; };
  const story = () => { const l = LINES.filter(([, end]) => end <= book().letters); next = (next + 1) % l.length; take(l[next][0]); };
  /* what the model can see: the newest tokens. Of the oldest line perhaps only the end */
  const count = (t) => T.encode(t).map((id) => (version ? [...T.show(id)].length : 1)); let seen = null;
  function view() { if (seen) return seen; const lines = []; let left = ROOM; for (let i = past.length - 1; i >= 0 && left > 0; i--) { const l = past[i], lens = (l.lens ??= count(l.text)), out = Math.max(0, lens.length - left); left -= lens.length - out; lines.unshift({ id: l.id, kind: l.kind, n: lens.length, out, letters: add(lens.slice(out)) }); } return (seen = { lines, tokens: ROOM - left, letters: add(lines.map((l) => l.letters)) }); }
  const land = (l) => { past.push({ id: l.id, text: l.text, kind: l.kind }); if (past.length > KEEP) past.shift(); seen = null; lost += l.bad || 0; };
  const measure = () => { for (const l of past) l.lens = null; seen = null; };
  if (same) again = same.line?.kind === 'story' ? same.line.text : null; else { const l = LINES.filter(([, end]) => end <= book().letters); for (let i = 0; i < KEEP - 2; i++) { next = (next + 1) % l.length; land({ id: serial++, text: l[next][0], kind: 'story' }); } }
  if (again) { take(again); again = null; } else story();

  /* ---------- breaking it ---------- */
  const start = (harm) => { live.result = null; asked = null; hold = { harm }; picked = null; };
  live.emoji = () => { start('emoji'); take(SMILES[turn++ % SMILES.length], 'emoji', 3.6); };
  live.dogs = () => { start('dogs'); take(DOGS, 'dogs', 3.6); };
  live.page = () => { start('page'); sweep = { p: 0, done: 0, from: serial }; };
  live.train = () => { start('train'); again = line && line.kind === 'story' ? line.text : past.at(-1).text; live.book = 1 - live.book; const n = known(); training = { t: 0, read: work(n), n, sec: Math.max(.5, work(n) / SPEED) }; };
  live.changed = (id) => {
    if (id === 'rules') { learn(); measure(); if (line && !training) { const p = line.p; line = { ...line, ...cut(line.text), p: Math.min(p, .7) }; } }
    if (id === 'text' && live.text.trim() && !training && !sweep) { const fresh = line?.kind !== 'own'; if (fresh) { take(live.text, 'own', 9); line.p = .3; } else line = { ...line, ...cut(live.text), p: .45 }; live.result = null; hold = null; }
  };
  function done(r) { live.result = { ...r, broken: r.broken || 0 }; shown = 0; events.push(['result', live.result]); }
  function judge(l) {
    if (l.kind === 'emoji') { const n = l.bad; done(n ? { harm: 'emoji', broken: n, cell: [`${n} lost`, true, some(n, 'letter') + ' lost'], found: n === 1 ? 'One letter is broken' : `${n} letters are broken`, go: version ? null : 1, text: version ? `**${n === 1 ? 'The smile is' : 'The é and the smile are'} broken.** ${n === 1 ? 'It is four tokens' : 'They are several tokens each'}, and every token was turned into text on its own.` : `**${some(n, 'letter is', 'letters are')} lost.** The list never had ${n === 1 ? 'it' : 'them'}, so the model gets the number 0 and cannot know what stood there.` } : { harm: 'emoji', cell: ['back', false, 'Everything comes back'], text: '**Everything comes back.** The smile is four tokens, one for each of its bytes, and together they are a smile again.' }); }
    if (l.kind === 'dogs') {
      const ways = new Set(), c = l.text; for (let at = c.indexOf(' dog'); at >= 0; at = c.indexOf(' dog', at + 1)) ways.add(l.tokens.filter((t) => t.at < at + 4 && t.at + t.letters.length > at).map((t) => t.id).join()); const n = ways.size;
      done(n > 1 ? { harm: 'dogs', broken: n, cell: [`${n} ways`, true, `Cut in ${n} different ways`], found: `One word, cut in ${n} ways`, go: 2, text: `**One word, and v1 cuts it in ${n} ways.** The glue mixes it with its neighbours, so the model has to learn the dog ${n} times.` }
        : version ? { harm: 'dogs', cell: ['1 token', false, 'One token, always the same'], text: '**One token, and always the same number.** The model has to learn the dog only once.' } : { harm: 'dogs', cell: ['4 each', false, 'Four tokens every time'], go: 1, text: 'It is always cut in the same way. But it takes **four tokens for one short word.**' });
    }
    if (l.kind === 'after') {
      const { n, read } = l.of, sec = read / SPEED, slow = sec >= 1, s = `${sec < .95 ? Math.max(sec ? .1 : 0, sec).toFixed(1).replace('0.0', '0') : sec.toFixed(1)} s`;
      done(l.bad ? { harm: 'train', broken: l.bad, cell: [`${l.bad} bad`, true, some(l.bad, 'wrong letter')], found: some(l.bad, 'wrong letter'), text: '**The model gets nonsense.** These words came out of the cache, with the numbers of the old book.' }
        : !version ? { harm: 'train', cell: ['0 s', false, 'There is no glue to learn'], text: 'v0 only collects its letters again. There is no glue that it would have to learn.' }
          : slow ? { harm: 'train', broken: +sec.toFixed(1), cell: [s, true, `${sec.toFixed(1)} seconds of counting`], found: `${sec.toFixed(1)} seconds of waiting`, go: 3, text: `**${sec.toFixed(1)} seconds.** For each of the ${n} rules it read the whole story again: ${big(read)} pairs.` }
            : { harm: 'train', cell: [s, false, `${big(read)} pairs, and done`], text: `**Done at once.** ${n} rules took only ${big(read)} pairs${version === 3 ? ', because only words that change are counted again' : ''}.` });
    }
  }

  /* ---------- the clock: dt is seconds of the visitor ---------- */
  live.tick = (dt) => {
    shown += dt; if (live.result && shown > REMEMBER) { live.result = null; asked = null; } if (picked && (picked.t -= dt) < 0) picked = null; if (hold && !hold.free) return;
    if (training) { const was = Math.floor(training.t * 6); training.t += dt; if (Math.floor(training.t * 6) !== was) events.push(['soft', .12]); if (training.t >= training.sec) { const of = training; training = null; learn(); measure(); take(again, 'after', 3.4); line.of = of; again = null; events.push(['yes']); } return; }
    if (sweep) {
      sweep.p += dt / 1.8; while (sweep.done < PAGE.length && sweep.done < sweep.p * PAGE.length) { land({ id: serial++, text: PAGE[sweep.done++], kind: 'page' }); if (sweep.done % 6 === 0) events.push(['soft', .2]); }
      if (sweep.p >= 1.1) { const on = view().lines.filter((l) => l.kind === 'page' && l.id >= sweep.from), gone = LETTERS - add(on.map((l) => l.letters)), n = add(on.map((l) => l.n)); sweep = hold = null; done(gone ? { harm: 'page', broken: gone, cell: [`${gone} out`, true, `${big(gone)} letters did not fit`], found: `${gone} letters fell out`, go: 1, text: `**${gone} letters fell out.** A model sees only so many tokens at once, and it will never know how this page begins.` } : { harm: 'page', cell: ['fits', false, 'The whole page fits'], text: `**All of it fits.** ${big(LETTERS)} letters are only ${n} tokens now, and there is room for ${ROOM}.` }); } return;
    }
    const was = line.p; line.p += dt / line.sec / (line.judged && line.p < .82 ? 2.6 : 1); const over = (x) => was < x && line.p >= x; if (over(.14)) events.push(['step', .14]); if (over(.4)) events.push(['step', .22]); if (over(.62) && line.kind !== 'story') { judge(line); line.judged = true; hold = null; } if (over(.9)) events.push(['soft', .3]);
    if (line.p >= 1) { land(line); story(); }
  };
  live.events = () => { const l = events; events = []; return l; };
  Object.defineProperties(live, { busy: { get: () => !!(hold || training || sweep) }, past: { get: () => past }, next: { get: () => next }, line: { get: () => line }, serial: { get: () => serial } });
  live.meters = () => { const { tokens, letters } = view(); return [[tokens ? (letters / tokens).toFixed(1) : '0', false], [`${big(letters)}`, false], [String(lost), lost > 0]]; };

  /* ---------- the picture ---------- */
  live.view = ({ narrow }) => {
    const slim = narrow, size = slim ? [8, 6] : [14, 7.2], bricks = [], labels = [], charts = [], lines = [], boxes = [], W = slim ? { x: .2, y: 3.42, w: 3.5, h: 2.1, c: 32 } : { x: 2.95, y: 4.9, w: 4.9, h: 1.95, c: 32 }, rows = ROOM / W.c, cw = W.w / W.c, ch = W.h / rows, place = (i) => [W.x + (i % W.c) * cw, W.y + Math.floor(i / W.c) * ch];
    const used = new Set(), top = slim ? { x: .2, y: .5, w: 7.6, h: .84, most: .5 } : { x: .5, y: .75, w: 10.1, h: 1.02, most: .46 };
    /* the line that is worked on */
    const title = training ? 'This line has to wait' : sweep ? `A whole page, ${big(LETTERS)} letters` : { story: 'The story', own: 'Your own words', emoji: 'A message with a smile', dogs: 'The dog, three times', after: 'The same line, with the new book' }[line.kind];
    labels.push({ k: 'title', at: [top.x, top.y - (slim ? .12 : .2)], text: title, align: 'left', tone: training || sweep || line.kind !== 'story' ? 'gold' : 'plain' });
    if (!sweep) {
      const { p, tokens, cells } = line, wait = !!training, c = Math.min(top.most, top.w / Math.max(cells, 1)), m = tokens.length, start = ROOM - m, size1 = [c, top.h], hot = line.kind === 'dogs' && p > .42; let glued = 0;
      tokens.forEach((t, j) => {
        const snap = !wait && p >= .16 + .24 * (j + 1) / m, go = !wait && p >= .82 + .15 * j / m, k = `${line.id}:${t.at}`; if (snap && t.id > 255) used.add(t.id - 256); if (snap && !version) used.add(t.id);
        if (go) { bricks.push({ k, at: place(clamp(start + j, 0, ROOM - 1)), size: [cw, ch], solid: t.solid, tone: t.cross ? VIOLET : undefined, ms: 360 }); return; }
        if (!snap) return; glued = t.at + t.letters.length;
        const dog = hot && ` ${line.text} `.length && dogAt(line.text, t); bricks.push(tile(k, [top.x + t.at * c, top.y], size1, t.letters, { n: slim && t.letters.length === 1 && t.id > 99 ? undefined : t.id, solid: t.solid, tone: t.cross ? VIOLET : undefined, hurt: t.hurt, focus: dog || (picked && picked.k === k), press: 'tile:' + j }));
      });
      /* in front of the glue there are still the letters of the text */
      if (p >= .02 || wait) if (wait || p < .4) line.raw.forEach((l, i) => { if (i >= glued) bricks.push(tile(`${line.id}:${i}`, [top.x + i * c, top.y], size1, [l], { enter: 'drop', heat: wait ? .55 : 1 })); });
      const upto = clamp((p - .42) / .16, 0, 1); if (!wait && upto > 0 && p < .97) { lines.push({ at: [top.x, slim ? 2.35 : 3.02], cell: c, h: .72, letters: line.back.filter((b) => (b.i + b.n) * c <= top.w + .3), upto }); labels.push({ k: 'backname', at: [top.x, slim ? 1.95 : 2.5], text: 'And back to text', align: 'left', tone: line.bad ? 'fail' : 'plain' }); }
    }
    if (training) labels.push({ k: 'work', at: [top.x, slim ? 2.35 : 3.05], value: training.read * clamp(training.t / training.sec, 0, 1), show: (v) => `${big(Math.round(v))} pairs read`, size: slim ? 1.3 : 1.7, align: 'left', tone: 'gold' });

    /* the book: one place for each rule. Bright: it is used in this line */
    const all = version ? 144 : T.size, now = training ? Math.floor(training.n * clamp(training.t / training.sec, 0, 1)) : version ? known() : all, B = slim ? { x: 4.1, y: 3.42, s: 3.7, h: 2.1 } : { x: 11.05, y: .75, s: 2.5, h: 2.75 };
    if (!slim || training) charts.push({ k: 'book', kind: 'matrix', at: [B.x, B.y], size: [B.s, B.h], rows: 12, cols: 12, values: Array.from({ length: 144 }, (_, i) => (i >= now ? 0 : used.has(i) ? 1 : .36)), name: version ? 'The glue book' : 'The list of v0', short: version ? 'Glue book' : 'The list', sub: slim ? '' : version ? `${now} rules` : `${all} letters`, ms: 160 });

    /* what the model can see: the room with its tokens, and how much of the story that is */
    const { lines: on, letters, tokens: full } = view(), val = []; for (const l of on) for (let q = l.out; q < l.n; q++) val.push(l.kind === 'page' ? .95 : l.kind === 'story' ? (l.id % 2 ? .4 : .62) : 1); while (val.length < ROOM) val.push(0);
    charts.push({ k: 'room', kind: 'matrix', at: [W.x, W.y], size: [W.w, W.h], rows, cols: W.c, values: val, name: slim ? `${ROOM} tokens` : 'What the model can see', short: `${ROOM} tokens`, sub: slim ? '' : `${full} tokens`, ms: sweep ? 80 : 220 });
    const P = slim ? { x: 4.1, y: 3.42, w: 3.7, h: 2.1 } : { x: 8.4, y: 4.9, w: 5.15, h: 1.95 }, cols = 3, deep = KEEP / cols, wide = cols * (MOST + 2), grid = new Array(deep * wide).fill(NaN), lit = new Map(on.map((l) => [l.id, l]));
    past.forEach((l) => { const at = l.id % KEEP, r = at % deep, x0 = Math.floor(at / deep) * (MOST + 2), n = [...l.text].length, v = lit.get(l.id); for (let q = 0; q < n && q < MOST + 1; q++) grid[r * wide + x0 + q] = v && q >= n - v.letters ? (l.kind === 'page' ? .95 : .74) : .1; });
    const gone = past.some((l) => l.kind === 'page' && !lit.has(l.id)) && live.result?.harm === 'page';
    if (!slim || !training) charts.push({ k: 'page', kind: 'matrix', at: [P.x, P.y], size: [P.w, P.h], rows: deep, cols: wide, values: grid, ms: sweep ? 80 : 260 });
    if (!slim) boxes.push({ k: 'model', at: [1.4, 6.1], kind: 'brain', name: 'The model', act: training ? .05 : line.p > .82 || sweep ? 1 : .35, tag: training ? ['waits', 'dark'] : gone ? ['the start is gone', 'bad'] : undefined });
    if (!slim || !training) labels.push({ k: 'seen', at: [P.x, P.y - (slim ? .14 : .16)], value: letters, show: (v) => (slim ? `${big(Math.round(v))} letters` : `That is ${big(Math.round(v))} letters of the story`), align: 'left', size: slim ? 1 : 1.1, tone: gone ? 'fail' : undefined });
    return { size, quick: true, bricks, labels, charts, lines, boxes, arc: false };
  };
  const dogAt = (s, t) => { for (let at = s.indexOf(' dog'); at >= 0; at = s.indexOf(' dog', at + 1)) if (t.at < at + 4 && t.at + t.letters.length > at) return true; return false; };

  /* a tile can be pressed: what is this number? */
  live.can = (what) => { const j = +String(what).split(':')[1]; return !training && !sweep && !!line.tokens[j] && line.p > .4 && line.p < .8; };
  live.press = (what) => { const t = line.tokens[+String(what).split(':')[1]]; if (t) picked = { k: `${line.id}:${t.at}`, t: 6, token: t }; };

  /* ---------- in words ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const is = (words, ...acts) => ({ text: words, acts });
    if (hold && !hold.free) {
      if (!guessing || task) hold.free = true; else {
        const right = hold.harm === 'emoji' ? !line.bad : hold.harm === 'dogs' ? version !== 1 : hold.harm === 'page' ? add(PAGE.map((l) => count(l).length)) <= ROOM : version === 0 || work() / SPEED < 1;
        const answer = (yes) => () => { hold.free = true; const ok = yes === right; asked = ok ? 'Right.' : 'Not this time.'; events.push([ok ? 'yes' : 'no']); };
        return { ask: true, text: { emoji: 'A message with a smile comes in. The story never had one. **Will all of it come back?**', dogs: 'The same word in three places. **Is it cut in the same way every time?**', page: `Somebody pastes a page of ${big(LETTERS)} letters. The model can see ${ROOM} tokens. **Does all of it fit?**`, train: 'The story has a new ending, so everything is learned again. **Is that done within a second?**' }[hold.harm], acts: [['Yes', answer(true)], ['No', answer(false)]] };
      }
    }
    if (training) return is(version ? 'The story has another ending now, so the book has to be learned again. **The model waits.**' : 'The story has another ending now. v0 collects its letters again.');
    if (sweep) return is(`A page of ${big(LETTERS)} letters comes in at once.`);
    if (live.result) { const r = live.result; return { text: (asked ? `**${asked}** ` : '') + r.text, bad: r.broken > 0, acts: r.go && !task ? [[`Try v${r.go}`, () => to(r.go)]] : [] }; }
    if (picked) { const { id, letters, hurt } = picked.token, t = version ? T.show(id) : letters[0]; return is(hurt ? 'Number **0** is UNK. This letter was not in the list.' : version && id < 256 && id > 127 ? `Token **${id}** is one byte. It is only a piece of a letter.` : [...t].length > 1 ? `Token **${id}** stands for "${t}", ${[...t].length} letters in one number.` : `Token **${id}** is ${t === ' ' ? 'a space' : `the letter ${t}`.replace(/letter ([^\p{L}\p{N}])/u, 'sign $1')}.`); }
    if (line.kind === 'own') return is(`Your ${some(line.letters, 'letter')} are **${some(line.tokens.length, 'token')}**.${line.bad ? ` ${some(line.bad, 'letter is', 'letters are')} lost, because v0 has never seen ${line.bad === 1 ? 'it' : 'them'}.` : ' Common words stay whole, rare ones fall into pieces.'}`);
    if (line.kind === 'emoji') return is('A message comes in. **The story never had a smile in it.**'); if (line.kind === 'dogs') return is('The same word in three places. **Which numbers does it get?**'); if (line.kind === 'after') return is(version ? 'The new book is there. **Here is the same line again.**' : 'v0 has its letters. **Here is the same line again.**');
    const { letters } = view(); if (!version) return is(`Every letter is a token. There is room for ${ROOM} tokens, so the model sees **the last ${big(letters)} letters** of the story.`);
    if (version === 1) return is(`${known()} rules glue the story together, and the same room holds **${big(letters)} letters**. Violet tokens run from one word into the next.`);
    return is(version === 2 ? 'Cut into words first, then glue. **No token runs from one word into the next.**' : 'The same tokens as in v2, number for number. **The difference shows when everything has to be learned again.**');
  };
  return live;
}

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => r.cell;
