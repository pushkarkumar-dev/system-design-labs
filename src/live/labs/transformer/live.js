/* The model at work, for "Break it" and the missions. Friends order, somebody asks, and the model names a friend. It
   really runs in the page, with the weights that the lab's Python code has trained: right and wrong are counted here, not
   assumed. Only the speed is a setting: reading takes READ seconds for one word on one floor, so that it can be seen. */
import { NAMES, WORDS, cut, isName, quiz, say } from './cafe.js';
import { WINDOW, guesses, modelOf, think, word } from './model.js';
import { Cache, pick } from './gpt.js';
import { colours, scene, took } from './picture.js';

export const READ = .04, PATIENCE = 4, ASKED = 10, WRITES = 8;      // seconds for a word on a floor, seconds a guest waits, questions in a row, words to write
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`, part = (v) => `${Math.round(v * 100)}%`;

/* how: what a mission changed in the code. mask: false is a model that was trained without its mask. forget: false never empties the cache */
export function createLive({ version = 1, friends = 2, heat = 0, own = '', how = {}, same = null, random = Math.random } = {}) {
  const live = { version, friends, heat, own }, model = modelOf(version, { mask: how.mask !== false }), floors = version < 2 ? ['a'] : ['a', 'b'], window = version ? WINDOW : 999, stale = how.forget === false;
  let t = 0, wait = 0, ids = same ? same.ids : 0, events = [], score = [], reads = [], result = null, shown = 0, pending = null, asked = null, sure = null, exam = null;
  let row = [], cover = null, asks = null, cache = null, stone = 0, light = null, climbed = 0, count = 0, chance = null, broken = [], brokenAt = 0, late = false, table = null, left = null, empty = 0, looking = null, mine = null, said = null;

  /* ---------- the text, and the model that reads it ---------- */
  const brick = (text) => ({ id: ids++, text }), words = () => row.map((b) => b.text), hidden = () => (cover === null ? row.length : cover);
  function lose(n) { broken = row.slice(0, n).flatMap((b) => ['a' + b.id, 'b' + b.id]); brokenAt = t; row = row.slice(n); }
  /* another text. v3 empties its cache for it: that is the line that the second mission takes out */
  function clear() { row = stale && stone && stone < WINDOW ? row.slice(0, stone) : []; if (!row.length) { cache = null; stone = 0; } cover = asks = light = chance = looking = null; climbed = row.length; count = empty = 0; late = false; }
  function add(list, more = {}) { for (const w of list) { if (row.length >= window) { lose(1); cache = null; stone = 0; climbed = 0; } row.push({ ...brick(w), ...more }); } }
  const lay = (text, more = {}) => { const b = { ...brick(text), ...more }; row.push(b); return b; };
  /* Reads the words that are new, and writes down what each of them has found. With a mask nothing changes for the old ones, so
     the page never works them out again, although v0 to v2 do: the light shows what they read. Without the mask every word counts, the covered one too */
  function look() {
    const list = model.mask ? words().slice(0, hidden()) : words(), it = version && model.mask ? think(model, list, (cache ??= new Cache(model))) : think(model, list);
    for (let i = it.start; i < list.length; i++) Object.assign(row[i], { looks: floors.map((_, f) => it.look(f, i)), took: took(it.look(0, i), list), next: it.chance(i, { temperature: live.heat / 10 || 1 }) });
    stone = version === 3 ? list.length : 0; climbed = list.length;
  }
  const choose = (c) => (live.heat ? WORDS[pick(c, random)] : word(c));

  /* ---------- what happens, one thing after the other. yield n: n seconds pass ---------- */
  /** the light goes over every word that the model reads now: all of them, or in v3 only the new ones */
  function* read(until = Infinity) {
    const from = version === 3 ? stone : 0, n = hidden() - from; if (version < 3) climbed = 0; for (const floor of floors) { light = { floor, from, n, at: t }; const time = n * READ; if (t + time > until) { yield Math.max(0, until - t); light = null; return false; } yield time; } light = null; count += n; reads.push(n); if (reads.length > 6) reads.shift(); look(); asks = hidden() - 1; chance = row[asks].next; return true;
  }
  function judge(guess, right) { const ok = guess === right; score.push(ok); if (score.length > ASKED) score.shift(); sure = Math.max(...chance); return ok; }
  /** practice: the text goes on under a cover, and the model guesses what is there. Then it writes on by itself */
  function* practice() {
    said = null; if (!table || !stale) table = quiz(random, { friends: stale ? 2 : live.friends, first: !stale && random() < .5 }); else { const i = Math.floor(random() * 2); table = { ...table, right: table.names[i], words: [...table.words.slice(0, 8), 'who', 'gets', table.things[i], '?'] }; }
    clear(); yield .25; for (let i = 0; i < table.words.length; i += 4) { add(table.words.slice(i, i + 4)); events.push(['soft', .2 + i * .03]); yield .34; }
    cover = row.length; const next = lay(table.right); yield .45; yield* read(); yield .75; const guess = choose(chance), ok = judge(guess, table.right); next.tick = ok; said = { id: next.id, text: ok ? 'right' : `it said ${guess}`, bad: !ok }; cover = null; events.push([ok ? 'step' : 'no', .8]); yield 1.2; said = null; next.tick = false;
    if (stale) { row.pop(); asks = null; if (stone >= WINDOW) { stone = 0; cache = null; } yield .4; return; } if (row.length > window) lose(1);
    for (let i = 0; i < 5; i++) { yield* read(); yield .12; add([choose(chance)]); events.push(['soft', .5]); asks = null; yield .16; } yield 1;
  }
  /** ten tables, one question each, and nothing under a cover: what the model says is what the guests hear */
  function* questions(kind) {
    exam = kind; score = []; said = null; let wrong = 0, last = '', refused = 0;
    for (let i = 0; i < ASKED; i++) {
      const slow = i ? 1 : 2.4, q = kind === 'long' ? talk() : quiz(random, { friends: stale ? 2 : live.friends, first: kind === 'first' }); clear();
      /* a cache that nobody empties: the words of the last guests are still in it. When there is no room for the new ones, read() gives an error, and nothing changes any more */
      if (stale && row.length + q.words.length > WINDOW) { wrong++; refused++; score.push(false); if (score.length > ASKED) score.shift(); said = { id: row.at(-1).id, text: `no room for ${q.words.length} more words`, bad: true }; events.push(['no', .7]); yield .55; continue; }
      said = null;
      /* the next table sits down in the same places: a brick stays where it is, and only its word changes */
      if (kind === 'long') { yield .1; add(q.words.slice(0, -4)); if (version === 3) { look(); asks = chance = null; } events.push(['soft', .3]); yield .22 * slow; const head = q.words.slice(-4); if (version) { lose(4); cache = null; stone = climbed = 0; events.push(['off']); } row.push(...head.map(brick)); yield .22 * slow; } else { const start = row.length; add(q.words); if (!stale) row.forEach((b, j) => { if (j >= start) b.id = 'q' + j; }); if (version > 1) look(); events.push(['soft', .3]); yield .3 * slow; }
      if (!row.at(-1).next) look(); asks = row.length - 1; chance = row[asks].next; yield .2 * slow; const name = choose(chance), ok = judge(name, q.right); if (!ok) { wrong++; last = name; } lay(name, ok ? { tick: true } : { hurt: true }); events.push(['step', ok ? .3 + i * .06 : .02]); yield .26 * slow;
    }
    yield .5; done({ harm: kind, broken: wrong, of: ASKED, last, refused }); yield 2.6;
  }
  /** a guest with little time wants eight more words */
  function* hurry() {
    exam = 'rush'; said = null; clear(); const q = quiz(random, { friends: 2, first: false }); add(q.words); empty = WRITES; yield .5; const until = t + PATIENCE; left = until; let n = 0; while (n < WRITES) { if (!(yield* read(until))) break; add([choose(chance)]); empty--; n++; asks = null; events.push(['step', .3 + n * .07]); } events.push([n < WRITES ? 'off' : 'yes']); late = n < WRITES; yield .9; left = null; done({ harm: 'rush', broken: WRITES - n, of: WRITES, read: count }); yield 2.6;
  }
  /** 24 words, and then a question about the first order: that one has fallen out of the window */
  function talk() { const q = quiz(random, { friends: 3 }), o = q.names.map((n, i) => [q.things[i], 'for', n, '.']), ask = (i) => ['who', 'gets', q.things[i], '?']; return { words: [...o.flat(), ...ask(1), q.names[1], '.', ...ask(2), q.names[2], '.', ...ask(0)], right: q.names[0], names: q.names }; }
  /** the words of the visitor */
  function* yours() { clear(); add(mine.words.slice(-window)); yield .3; if (row.length) { yield* read(); yield .3; } while (true) yield 9; }
  const start = (next) => { script = next; wait = 0; }; let script = practice();
  function done(r) { result = r; shown = 0; exam = null; if (asked !== null) { const guess = asked === (r.broken === 0 ? 0 : 1); r.guess = guess ? 'Right.' : 'Not this time.'; asked = null; } events.push(['result', r]); }

  /* ---------- the buttons ---------- */
  const harm = (kind) => () => { mine = null; result = null; looking = null; pending = { kind, t: 0 }; }; const begin = () => { const { kind } = pending; pending = null; start(kind === 'rush' ? hurry() : questions(kind)); };
  live.first = harm('first'); live.gets = harm('gets'); live.rush = harm('rush'); live.long = harm('long');
  live.changed = (id) => { if (id === 'own') { const { words: list, unknown } = cut(live.own); mine = live.own.trim() ? { words: list, unknown } : null; result = null; if (!live.busy) start(mine ? yours() : practice()); } else if (id === 'friends' && !live.busy && !mine) { table = null; start(practice()); } };
  live.can = (what) => /^(word|high):\d+$/.test(what) && !exam && !!row[+what.split(':')[1]]?.looks;
  live.press = (what) => { const [f, i] = what.split(':'), at = +i, floor = f === 'high' ? 1 : 0; if (!row[at]?.looks?.[floor]) return; looking = { at, floor, until: t + 5, id: row[at].id }; };

  /* ---------- the clock: dt is seconds of the visitor ---------- */
  live.tick = (dt) => {
    t += dt; if (looking && (t > looking.until || row[looking.at]?.id !== looking.id)) looking = null; if (broken.length && t > brokenAt + .3) broken = []; if (pending) { if ((pending.t += dt) > .5 && !pending.guess) begin(); return; } if (result && (shown += dt) > 9) result = null;
    wait -= dt; for (let i = 0; wait <= 0 && i < 9; i++) { const r = script.next(); if (r.done) script = mine ? yours() : practice(); else wait += r.value; }
  };
  live.events = () => { const l = events; events = []; return l; };
  Object.defineProperties(live, { ids: { get: () => ids }, busy: { get: () => !!(pending || exam) }, row: { get: () => row }, score: { get: () => score } });
  live.meters = () => { const ok = score.filter(Boolean).length, mean = reads.reduce((a, b) => a + b, 0) / (reads.length || 1); return [[score.length ? `${ok} of ${score.length}` : 'none yet', score.length > 3 && ok < score.length * .8], [sure === null ? 'no answer yet' : part(sure), sure !== null && sure < .7], [reads.length ? plural(+(mean < 10 ? mean.toFixed(1).replace('.0', '') : Math.round(mean)), 'word') : 'none yet', mean > 8]]; };

  /* ---------- the picture ---------- */
  live.view = (room) => {
    const list = words(), tone = colours(list), at = light ? Math.min(light.n - 1, Math.floor((t - light.at) / READ)) : -1, up = version > 1, high = !light ? climbed : light.floor === 'a' ? (version === 3 ? light.from : 0) + Math.max(0, at) : light.from + light.n, who = looking || (asks !== null ? { at: asks, floor: floors.length - 1 } : null);
    const names = list.filter((w, i) => isName(w) && list.indexOf(w) === i).slice(0, room.narrow ? 2 : 3), seen = who && row[who.at]?.looks?.[who.floor];
    return scene({
      quick: true, press: !exam, row: row.map((b, i) => ({ id: b.id, text: b.text, tone: tone(b.text), focus: who?.at === i && !light, solid: i < stone, tick: b.tick, hurt: b.hurt, enter: 'drop' })), cover: cover ?? undefined, gap: cover === null && !empty ? row.length < window : false, waits: empty, late, seats: version > 0 && !up,
      ...(up ? { up: row.slice(0, high).map((b, i) => ({ id: b.id, took: b.took, solid: i < stone, focus: who?.at === i && who.floor === 1 && !light })) } : {}),
      streams: seen && !light ? [{ floor: who.floor ? 'b' : 'a', to: who.at, look: seen.map((h) => h.slice(0, row.length)) }] : [], light: light ? [light.floor, light.from, light.from + Math.max(0, at)] : undefined,
      chance: chance && !looking ? { list: guesses(chance, { first: names, tone, focus: null, count: 4 }) } : undefined, count: (exam && exam !== 'rush') || !count ? undefined : { value: count, name: 'words read', sub: left === null ? undefined : `${Math.max(0, left - t).toFixed(1)} seconds left` }, crash: broken.length ? broken : undefined, lamps: exam === 'rush' ? null : score, said,
    })(room);
  };

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    if (pending) {
      if (!guessing || task) { begin(); return live.tell({ guessing, to, task }); } pending.guess = true; const go = (n) => () => { asked = n; begin(); };
      return { ask: true, ...(pending.kind === 'rush' ? { text: `A guest wants ${WRITES} more words, and waits ${PATIENCE} seconds. **Will all of them come in time?**`, acts: [['Yes, all of them', go(0)], ['No, some are missing', go(1)]] } : { text: `${pending.kind === 'long' ? 'Ten tables talk for a long time. Then somebody asks for the very first order.' : pending.kind === 'first' ? 'Ten tables, and at each of them somebody asks who was first.' : 'Ten tables, and at each of them somebody asks who gets what.'} **Does it get all ten right?**`, acts: [['Yes, all ten', go(0)], ['No, it makes mistakes', go(1)]] }) };
    }
    if (exam === 'rush') return { text: version === 3 ? 'Only the new word goes through the model. The light hardly has to move.' : '**The light goes over every word again,** for each new word. The guest looks at the clock.', acts: [] };
    if (exam) return { text: { first: '**Who was first?** Nothing is under a cover now: what it says is what the guests hear.', gets: '**Who gets what?** Nothing is under a cover now: what it says is what the guests hear.', long: version ? `Only ${WINDOW} words fit into the window. **The first order falls out,** and then somebody asks for it.` : 'A long talk, and then somebody asks for the first order.' }[exam], acts: [] };
    if (result) { const v = verdict(result, version, how); return { text: (result.guess ? `**${result.guess}** ` : '') + v.text, bad: v.bad, acts: v.go && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [] }; }
    if (looking && row[looking.at]?.looks) { const { at, floor } = looking, list = words(), heads = row[at].looks[floor], mean = heads[0].map((_, j) => heads.reduce((s, h) => s + h[j], 0) / heads.length), top = mean.indexOf(Math.max(...mean)); return { text: `The word "${list[at]}" in place ${at} looks most at "${list[top]}" in place ${top}: ${part(mean[top])}.${top > at ? ' **That one comes after it.**' : ''}`, bad: top > at, acts: [] }; }
    if (mine) { const { unknown } = mine, best = chance && !light ? word(chance) : null, n = mine.words.length; return { text: unknown.length ? `It has never learned **${unknown.slice(0, 3).join(', ')}**. It knows ${NAMES.length} friends, 8 things and a few small words.` : !n ? 'It waits for a word that it knows.' : best ? `After "${say(mine.words.slice(-4))}" it says **${best}**, and is ${part(Math.max(...chance))} sure.` : 'It reads your words.', acts: n && best ? [['Let it go on', () => { mine = { words: [...mine.words, best], unknown: [] }; start(yours()); }]] : [] }; }
    if (how.mask === false) return { text: 'It practises: the next word is covered, and it guesses. **Every guess is right.** You can press the words.', acts: [] };
    if (stale) return { text: 'One table tests it again and again, and **every answer is right.** The stones stay for the next question.', acts: [] };
    return { text: ['It practises: the next word is covered. **To v0 the text is a heap,** so it can only guess.', 'It practises. **Who was first** is easy now. Who gets what is not: watch the two friends in the list.', '**It finds the right friend.** But for every new word it reads the whole text again.', '**The same answers.** What it has read is stone, and only the new word is read.'][version], acts: [] };
  };
  return live;
}

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => [r.broken ? String(r.broken) : 'none', r.broken > 0, r.harm === 'rush' ? `${r.broken} of ${r.of} words missing` : `${r.broken} of ${r.of} answers wrong`];

/* what came out, in words: { text, bad, go } */
export function verdict(r, version, how = {}) {
  const bad = r.broken > 0, wrong = `**${r.broken} of ${r.of} wrong.**`;
  if (r.harm === 'rush') return bad ? { bad, text: `**${plural(r.broken, 'word')} missing.** For every new word it read the whole text again: ${r.read} words, and still not done.`, go: 3 } : { text: `**All ${r.of} words in time.** It read ${r.read} words for that. v2 needs 124.` };
  if (how.mask === false && bad) return { bad, text: `${wrong} Nothing is under a cover now, and it has only learned to look there.` };
  if (how.forget === false && bad) return { bad, text: r.refused ? `${wrong} ${r.last ? `One guest hears "${r.last}", a name from another table. Then` : 'Now'} the cache is full, and nobody gets an answer any more.` : `${wrong} A table hears a name from the table before, like "${r.last}". The old stones were still there.` };
  if (r.harm === 'long') return bad ? { bad, text: `${wrong} The first order is out of the window. ${version === 3 ? 'And all the stone broke, because every word had moved.' : 'What it cannot see, it cannot know.'}` } : { text: '**No mistake,** but that was luck: the first order is out of the window.' };
  if (r.harm === 'first') return bad ? { bad, text: `${wrong} In a heap of words nobody is first. It names a friend who is there, and that is all.`, go: version ? null : 1 } : { text: '**No mistake.** The last word looks at place 2: there sits the first friend.' };
  return bad ? { bad, text: version < 2 ? `${wrong} It finds the friends, but not who ordered what. One look is not enough for that.` : `${wrong} Two blocks are not enough for so many orders: it loses track of who ordered what.`, go: version < 2 ? 2 : null } : { text: '**No mistake.** The second block looks at words that have looked already, and that is enough here.' };
}
