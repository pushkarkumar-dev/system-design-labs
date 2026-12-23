/* The search engine at work: five questions come again and again, and an editor who has read all pages says which page should be
   on top. What the engine answers comes from engine.js, so a wrong page is counted and not assumed. How fast the questions come
   is a setting of this simulation. */
import { createIndex, pack } from './engine.js';
import { ASKED, BOOK, NAMES, NEWS, stuffed, text } from './texts.js';
import { ask, bars, colours, lists, points, shelf } from './story.js';

const some = (n, one, many = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`, FIVE = ASKED.length, EIGHT = [1, 2, 3, 4, 5, 6, 7, 8];
const NEW = { stuff: [9, stuffed('database', 'index'), 'Cheap!', 'database 40 times'], book: [9, BOOK, 'A whole book', '12 chapters'], rewrite: [1, NEWS, 'Bread', 'a new text'], plug: [9, 'Trains that run at night, with a table of the times.', 'Trains', 'new'] };

export function createLive({ version = 0, k1 = 12, b = 75, own = '', how = {}, same = null } = {}) {
  const live = { version, k1, b, own, how, result: null }; let index, texts, out, extra, file;
  let t = 0, turn = 0, now = null, before = null, harm = null, events = [], guess = null, wait = false, told = null, shown = 0, last = new Map();

  function build(gone = new Set()) { index = createIndex(version, how); texts = new Map(EIGHT.map((d) => [d, text(d)])); out = new Set(gone); extra = null; for (const [d, s] of texts) if (!out.has(d)) index.add(d, s); if (version === 3) index.save(); file = { new: 1, hurt: false }; last = new Map(); }
  build(same?.out); if (same) turn = same.turn;

  const knobs = () => ({ k1: live.k1 / 10, b: live.b / 100 }), mine = () => live.own.trim().slice(0, 28);
  function put(query, best = null) {
    const { hits, read, way } = index.search(query, knobs()), top = hits[0]?.doc, found = best === null || hits.some((h) => h.doc === best); before = now; now = { query, best, hits, read, walk: version ? null : way.walks.length === 1 ? way.walks[0] : null, t: 0, found, ok: best === null || (version ? top === best : found), mixed: !version && found && best !== null && top !== best }; if (best !== null) last.set(query, now); events.push(['soft', now.ok ? .45 : .15]); return now;
  }
  const next = () => { const own = mine(); if (own) return put(own); let i = 0; do { turn = (turn + 1) % FIVE; } while (out.has(ASKED[turn][1]) && ++i < FIVE); return put(...ASKED[turn]); };

  /* ---------- breaking it: something happens to the library, then all five questions come ---------- */
  function start(id) { build(); live.result = null; told = null; if (now) { before = null; put(now.query, now.best); now.t = 9; events.pop(); } last = new Map(); harm = { id, t: 0, done: 0, next: 0, wrong: 0, mixed: 0, lost: 0, step: 0, tests: ['', '', '', '', ''] }; guess = 'open'; events.push(['step']); }
  for (const id of ['stuff', 'book', 'rewrite', 'plug']) live[id] = () => start(id);
  function arrive() { const [doc, s, name, tag] = NEW[harm.id]; texts.set(doc, s); extra = { doc, name, tag }; index.add(doc, s); }
  /* the plug: the new page is in the memory, and the file with it is only half written */
  const plug = [[.25, () => { arrive(); events.push(['step']); }], [1.1, () => { if (version === 3) { file = { new: .55, hurt: false }; events.push(['ride']); } }], [1.9, () => { harm.dark = true; now = before = null; events.push(['off']); if (version === 3 && how.fresh === false) index.file = null; }], [3.2, () => { harm.dark = false; const kept = index.file; index = createIndex(version, how); index.file = kept; if (version === 3) { index.open(); file = { new: 1, hurt: !kept }; } events.push([version === 3 && kept ? 'yes' : 'no']); }], [4, () => { harm.ready = true; }]];
  const event = [[.3, () => { arrive(); events.push([harm.id === 'rewrite' ? 'step' : 'hit']); }], [1.7, () => { if (version === 3) index.save(); harm.ready = true; }]];
  function breaking(dt) {
    harm.t += dt; const plan = harm.id === 'plug' ? plug : event; while (harm.step < plan.length && harm.t >= plan[harm.step][0]) plan[harm.step++][1](); if (!harm.ready) return; if (guess === 'open' && wait) return; if (guess === 'open') guess = null;
    if (harm.done < FIVE && harm.t > harm.next) { const q = put(...ASKED[harm.done]); harm.next = harm.t + 1.35; if (!q.ok) harm.wrong++; if (q.mixed) harm.mixed++; if (!q.found) harm.lost++; if (++harm.done === FIVE) harm.end = harm.t + 1.5; }
    if (harm.done && now.t > .6) harm.tests[harm.done - 1] = now.ok ? (now.mixed ? 'mixed' : 'ok') : 'bad';
    if (harm.done === FIVE && harm.t > harm.end) { live.result = { harm: harm.id, broken: harm.wrong, mixed: harm.mixed, lost: harm.lost, of: FIVE, tests: harm.tests }; const sad = ASKED.find((_, i) => harm.tests[i] === 'bad'); if (sad && sad[0] !== now.query) { put(...sad); events.pop(); now.t = .56; before = null; } if (typeof guess === 'number') told = guess === (harm.wrong ? (harm.wrong < 3 ? 1 : 2) : 0); harm = null; guess = null; shown = 0; events.push(['result', live.result]); }
  }
  live.tick = (dt) => {
    t += dt; shown += dt; if (now) now.t += dt; if (harm) return breaking(dt); if (live.result) { if (shown > 11) live.result = null; return; }
    if (!now || now.t > (mine() ? 9e9 : 3.4)) next();
  };
  live.events = () => { const l = events; events = []; return l; };
  /* a page can be taken off the shelf, and put back */
  live.can = (what) => typeof what === 'number' && !harm && texts.has(what);
  live.press = (doc) => { if (harm) return; live.result = null; if (out.delete(doc)) index.add(doc, texts.get(doc)); else { out.add(doc); index.remove(doc); } if (version === 3) index.save(); last = new Map(); if (now) put(now.query, now.best); };
  live.changed = (id) => { if (harm) return; live.result = null; last = new Map(); if (id === 'own') { next(); return; } if (now) { const { t: age } = now; put(now.query, now.best); now.t = Math.min(age, 1.4); events.pop(); } };
  Object.defineProperties(live, { busy: { get: () => !!harm }, out: { get: () => out }, turn: { get: () => turn } });
  live.meters = () => { const seen = [...last.values()], good = seen.filter((q) => (version ? q.ok : q.hits[0]?.doc === q.best)).length, bytes = index.bytes(); return [[now ? String(now.read) : 'none', false], [`${bytes.toLocaleString('en-US')} bytes`, false], [seen.length ? `${good} of ${seen.length}` : 'none yet', good < seen.length]]; };

  /* ---------- the picture ---------- */
  /* v0: where the two fingers stand now, and what they have found so far */
  function fingers(q, typing) {
    if (!q?.walk) return null; const { walk, from } = q.walk, n = walk.length, at = typing ? n : Math.floor((q.t - .55) / ((harm ? .6 : 1.5) / n)), done = at >= n, [i, j, same] = walk[Math.min(at, n - 1)] || [0, 0, false], sets = [index.lists.get(from) || [], index.lists.get(q.walk.with) || []];
    const past = !n ? [0, 0] : [i + (same || sets[0][i]?.doc < sets[1][j]?.doc ? 1 : 0), j + (same || sets[0][i]?.doc > sets[1][j]?.doc ? 1 : 0)], [a, b] = done ? past : [i, j], words = Object.keys(colours(q.query)); return { done, at: words.map((w) => (w === from ? a : b)), found: walk.slice(0, at + 1).filter((w) => w[2]).map((w) => sets[0][w[0]]?.doc) };
  }
  live.view = (room) => {
    /* a phone has no room for the shelf next to an answer: it comes back when something happens to the library */
    const event = room?.narrow && harm && !harm.done;
    /* while a question is typed, the answer to the one before stays */
    const typing = now && now.t < .55 && !harm?.dark, q = typing ? before : now, dark = harm?.dark, query = q?.query || '', bad = q && !q.ok, more = {}, step = fingers(q, typing), hits = q ? (step ? q.hits.filter((h) => step.found.includes(h.doc)) : q.hits) : null;
    for (const d of out) more[d] = { ...more[d], off: true }; if (extra) more[extra.doc] = { ...more[extra.doc], name: extra.name, tag: extra.tag, tagTone: (harm?.id || live.result?.harm) === 'stuff' ? 'bad' : 'plain', thick: extra.name === 'A whole book' ? 5 : 0, ...(harm && !harm.done ? { dim: false } : {}) };
    if (q?.best) { const first = hits[0]?.doc; if (version && first !== undefined && first !== q.best) more[first] = { ...more[first], hurt: true }; more[q.best] = { ...more[q.best], tag: 'the right page', tagTone: 'plain' }; }
    const pages = shelf(texts, query, event ? null : hits, more).map((p) => ({ ...p, press: !harm })), three = version === 3, hues = colours(query), marks = extra && !dark && !harm?.done && harm && (event || !hits?.some((h) => h.doc === extra.doc)) ? [{ k: 'new', page: extra.doc, text: extra.tag, tone: harm?.id === 'stuff' ? 'bad' : 'plain' }] : [];
    const kept = index.file || { lengths: [], lists: [] }, parts = three ? [[kept.lengths.length * 2 + 1, undefined], ...kept.lists.map(([w, l]) => [l.length + w.length + 2, hues[w]])] : null, whole = { k: 'one', name: 'index', slot: 0, parts };
    const files = !three ? null : file.hurt ? [{ ...whole, parts: harm?.old || parts, part: .55, hurt: true }] : file.new < 1 ? (how.fresh === false ? [{ ...whole, part: file.new }] : [whole, { k: 'two', name: 'index.new', slot: 1, part: file.new, parts }]) : [whole];
    return {
      quick: true, cols: event ? 1 : .54, small: three ? .72 : version ? .38 : .56, shelf: event ? .5 : three ? .28 : .36, disk: three ? .36 : 0, size: three ? undefined : 'big', mode: ['docs', 'counts', 'counts', 'steps'][version], power: dark ? false : undefined, whole: version === 1, ask: { ...(now && !dark ? ask(now.query) : { text: '', still: true }), tests: harm?.ready || live.result ? (harm || live.result).tests.slice() : undefined }, pages, marks,
      lists: q && !dark ? lists(index, query, version ? {} : { hit: hits.map((h) => h.doc), fingers: step?.at }) : [], bars: q && version ? bars(q.hits, query, { version }) : null, points: q && version ? points(q.hits) : null,
      files, diskSub: file.hurt ? 'the file is damaged' : file.new < 1 ? 'the new file is not complete' : 'one file, and it is complete', count: q && !q.hits.length && (!step || step.done) ? { value: 0, text: 'pages found', bad: true } : null, bad,
    };
  };

  /* ---------- in words ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const is = (s, ...acts) => ({ text: s, acts }); wait = guessing && !task;
    if (harm) {
      const what = { stuff: 'A page arrives that says **database** 40 times, and nothing else.', book: 'A page arrives that is a whole book. It has every word, and most of them many times.', rewrite: 'The old page about bread gets a new text. **Its number stays the same.**', plug: harm.dark ? 'The power fails while the index is being saved.' : harm.t > 3.2 ? (version === 3 ? (index.lists.size ? 'v3 reads its file and has its lists back.' : 'v3 starts, and its file is damaged.') : 'The program starts again, and its lists are gone.') : 'A new page arrives, and the index has to be saved.' }[harm.id];
      if (!harm.ready || guess !== 'open' || !wait) return is(harm.done ? `${what} Now the five questions come again.` : what); const say = (i) => () => { guess = i; };
      return { text: `${what} **How many of the five questions ${version ? 'get a wrong page on top' : 'lose their right page'}?**`, ask: true, acts: [['None', say(0)], ['One or two', say(1)], ['Three or more', say(2)]] };
    }
    if (live.result) { const v = verdict(live.result, live, task); return { text: (told === null ? '' : told ? '**Right.** ' : '**Not this time.** ') + v.text, bad: v.bad, acts: v.go !== undefined && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [] }; }
    if (!now) return is('Eight pages, and people who ask.');
    if (mine()) return is(now.hits.length ? `${some(now.hits.length, 'page')} for **${mine()}**. Press a page to take it off the shelf.` : `No page has all words of **${mine()}**. Try bread, oven or the table.`);
    if (now.t > .7 && !now.ok) return { text: now.hits.length ? `**Page ${now.hits[0].doc} is on top, but page ${now.best} would be right.**${version === 1 ? ' The word **the** has too many points.' : ''}` : `**Nothing found.** Page ${now.best} has all the words.`, bad: true, acts: [] };
    if (now.t > .7 && now.mixed) return is(`Page ${now.best} is the right one, and it is somewhere in the pile. **v0 has no order.**`);
    return is(['Two lists, two fingers. The pages come out by their number. **Press a page to take it off the shelf.**', 'Every time a word is there counts one point. **Press a page to take it off the shelf.**', 'Each word fills its bar, and no bar gets past its wall. **Press a page to take it off the shelf.**', 'Small lists, the same answers, and a file on the disk. **Press a page to take it off the shelf.**'][version]);
  };
  return live;
}

/* one field of the table */
export const cell = (r) => (r.broken ? [`${r.broken} of ${r.of}`, true, r.lost === r.of ? 'No question finds its page any more' : `${r.broken} of ${r.of} questions get a wrong page on top`] : r.mixed ? ['mixed', true, `All pages are found, but for ${r.mixed} of ${r.of} questions the right one is not first`] : ['0', false, 'Every question has the right page on top']);

export function verdict(r, { version: v, k1, b }, task = false) {
  const n = `**${r.broken} of ${r.of} questions get a wrong page on top.**`;
  if (r.harm === 'plug' && r.broken === r.of) return { text: v === 3 ? '**All lists are gone.** The old file was overwritten, and the new one was not complete.' : `**All lists are gone.** v${v} has them in memory only, and has to read every page again.`, bad: true, go: v < 3 ? 3 : undefined };
  if (r.harm === 'plug') return { text: '**Nothing that was saved is lost.** Only the new page is missing, because its save was not finished.' };
  if (!v) return r.broken ? { text: `**${some(r.broken, 'question loses', 'questions lose')} the right page.** It has all the words, but the fingers walked past it.`, bad: true } : { text: `**Every right page is found.** But for ${r.mixed} of ${r.of} questions it is not the first one, because v0 has no order.`, go: 1 };
  if (!r.broken) return { text: `**All five have the right page on top.** ${{ stuff: 'The 40th time counts almost nothing.', book: 'On a long page each time counts less.', rewrite: 'The old text is gone from every list.' }[r.harm]}` };
  if (v === 1) return { text: `${n} ${{ stuff: '40 times the same word, 40 points.', book: 'Who has the most words has the most points.', rewrite: 'The new text is fine. But the word **the** still counts too much.' }[r.harm]}`, bad: true, go: 2 };
  return { text: `${n} ${task ? '' : k1 > 25 ? 'K1 is high, so repeating a word helps for a long time.' : k1 < 5 ? 'K1 is low, so it hardly matters how often a word is there.' : b < 50 ? 'B is low, so long pages have an easy life.' : 'B is high, so long pages hardly stand a chance.'}`.trim(), bad: true };
}
