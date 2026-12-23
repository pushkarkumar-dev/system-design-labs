/* The family under traffic, for "Break it" and the missions. Three phones in a chain: Ana and Cem never meet, so news
   between them goes through Ben. Next to the lists on the phones, the same events run through a second set of phones
   with the untouched rules of v3 (`right`). What differs between the two is wrong: counted, not assumed. */
import { createPhones } from './list.js';
import { ITEMS, NAME, picture } from './phones.js';

const NAMES = ['ana', 'ben', 'cem'], FLY = .7, STEP = .05, REMEMBER = 14;    // seconds: a sync, one step of the clock, how long a result stays
const some = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/* how: what a mission changed in the lists (see list.js). same: the machine before the version switch was moved. record: check.mjs writes down everything that happens */
export function createLive({ version = 0, gap = 3, how = {}, same = null, random = Math.random, record = null } = {}) {
  const task = Object.keys(how).length > 0, live = { version, gap, result: null }, pairs = [['ana', 'ben'], ['ben', 'cem']].map(([a, b], i) => ({ a, b, cut: false, next: 1 + i * 1.4, fly: null }));
  let phones, right, from = {}, clock = 0, left = 0, act = 2.2, ids = 0, wiped = false, dead = 0;
  let play = null, watch = null, todo = [], asked = null, guess = null, ask = false, shown = 0, events = [], renewed = 0;
  const both = (what, ...args) => { phones[what](...args); right[what](...args); }, count = (item) => NAMES.filter((n) => phones.has(n, item)).length;

  /* ---------- lists ---------- */
  /* a new list, and everybody has it: Ana adds the first thing, Ben the second one */
  function begin(items) {
    record?.push('new'); phones = createPhones(version, NAMES, how, record); right = createPhones(3, NAMES); from = {}; wiped = true; todo = []; watch = null; dead = 0;
    items.forEach((item, i) => both('add', NAMES[i % 2], item)); for (const [a, b] of [['ana', 'ben'], ['ben', 'cem'], ['ana', 'ben']]) both('sync', a, b); for (const p of pairs) p.fly = null;
  }
  const add = (n, item) => { both('add', n, item); for (const k in from) if (k.startsWith(`${n}/`)) delete from[k]; events.push(['step', .4]); }, remove = (n, item) => { both('remove', n, item); events.push(['soft', .5]); };
  /* what is wrong on a phone: things that should not be there, and things that should */
  const extra = (n) => phones.items(n).filter((i) => !right.has(n, i)), missing = (n) => right.items(n).filter((i) => !phones.has(n, i));
  const wrong = () => new Set(NAMES.flatMap((n) => [...extra(n), ...missing(n)])).size;
  begin(same ? same.right().items('ben') : ['milk', 'bread']); if (same) { same.pairs.forEach((p, i) => { pairs[i].cut = p.cut; }); clock = same.clock(); for (const p of pairs) p.next = clock + .8 + random(); act = clock + 1.6; }

  /* ---------- two phones sync: both send a copy, and the copies cross on the way ---------- */
  function depart(p) { p.fly = { t: 0, k: ++ids, land: [phones, right].flatMap((l) => [l.send(p.a, p.b), l.send(p.b, p.a)]) }; events.push(['ride']); }
  function arrive(p) {
    const old = NAMES.map((n) => new Set(phones.lists[n].cards().map((c) => c.id))), bad = wrong(); for (const land of p.fly.land) land(); p.fly = null; p.next = clock + live.gap * (.85 + random() * .3);
    NAMES.forEach((n, i) => { for (const c of phones.lists[n].cards()) if (!old[i].has(c.id)) from[`${n}/${c.id}`] = n === p.a ? p.b : p.a; }); events.push(wrong() > bad ? ['no'] : ['soft', .3]);
  }

  /* ---------- the clock ---------- */
  function step() {
    clock += STEP; for (const p of pairs) if (p.fly && (p.fly.t += STEP / FLY) >= 1) arrive(p); const flying = pairs.some((p) => p.fly);
    if (todo.length) { if (!flying) { const p = pairs[todo[0]]; if (p.cut) { todo = []; watch = null; } else if (clock >= p.next - live.gap + .25) { todo.shift(); depart(p); } } return; }
    if (flying && (play || watch)) return;
    if (watch) { const w = watch; watch = null; finish({ harm: null, ...w }); return; }
    if (play) { if (asked && guess === null) return; if ((play.wait -= STEP) > 0) return; const next = play.acts[play.i++]; if (next) { play.wait = next.wait ?? 1; next.do?.(); if (next.text) play.text = next.text; if (next.ask && ask) { asked = next.ask; guess = null; } } return; }
    for (const p of pairs) if (!p.cut && !p.fly && clock > p.next) depart(p);
    if (clock > act && !(live.result && shown < 4)) traffic();
  }
  /* what the family does by itself. In a mission it only does what works, so the visitor has to find what does not */
  function traffic() {
    act = clock + 1.3 + random() * 2; if (task) { const item = how.deaf ? 'eggs' : ITEMS.find((i) => !phones.has('ana', i)); if (!item) return; if (phones.has('ana', item)) remove('ana', item); else add('ana', item); return; }
    if (version === 1 && ITEMS.every((i) => NAMES.every((n) => phones.lists[n].removed.has(i))) && ++dead > 3) { begin(['milk', 'bread']); renewed = 5; return; }
    const n = NAMES[Math.floor(random() * 3)], item = ITEMS[Math.floor(random() * 3)]; if (phones.has(n, item)) remove(n, item); else add(n, item);
  }
  live.tick = (dt) => { shown += dt; renewed -= dt; if (live.result && shown > REMEMBER) live.result = null; for (left += dt; left >= STEP; left -= STEP) step(); };

  /* ---------- the tests: small plays, always from the same start ---------- */
  const meet = (...l) => { todo = l; for (const p of pairs) { p.cut = false; p.next = clock + live.gap; } };
  function start(harm, acts) { live.result = null; asked = guess = null; for (const p of pairs) { p.cut = false; p.fly = null; } todo = []; watch = null; play = { harm, acts: [...acts, { do: () => finish({ harm }) }], i: 0, wait: 0, text: '' }; }
  function finish(r) { play = null; live.result = { ...r, version, broken: wrong(), size: phones.size('ben'), milk: count('milk'), lists: NAMES.map((n) => phones.items(n)), guess: asked && guess !== null ? asked.right() === asked.options[guess][1] : null }; asked = guess = null; shown = 0; act = clock + 3; events.push(['result', live.result]); }
  const many = () => (count('milk') === 0 ? 0 : count('milk') === 3 ? 2 : 1), who = [['Nobody', 0], ['Only some of them', 1], ['All three', 2]];
  live.off = () => start('off', [
    { do: () => begin(['milk', 'bread']), text: 'Milk and bread are on all three lists.', wait: 1.1 },
    { do: () => remove('ana', 'milk'), text: 'Ana has the milk in her bag, and crosses it off. Ben and Cem still have it on their lists.', wait: 1, ask: { text: 'Ana crosses off the milk. **When all phones have synced, who has milk on the list?**', options: who, right: many } },
    { do: () => meet(0, 1, 0), text: 'Now the phones sync, one pair after the other.', wait: .3 },
  ]);
  live.again = () => start('again', [
    { do: () => { begin(['milk', 'bread']); remove('ana', 'milk'); meet(0, 1, 0); }, text: 'The milk is bought. Ana crosses it off, and all phones sync.', wait: .8 },
    { do: () => add('ben', 'milk'), text: 'A week later the milk is empty, and Ben adds it again.', wait: 1, ask: { text: 'A week later Ben adds milk again. **When all phones have synced, who has milk on the list?**', options: who, right: many } },
    { do: () => meet(0, 1, 0), text: 'Now the phones sync, one pair after the other.', wait: .3 },
  ]);
  live.both = () => start('both', [
    { do: () => begin(['milk', 'bread']), text: 'Milk and bread are on all three lists.', wait: 1 },
    { do: () => { for (const p of pairs) p.cut = true; events.push(['off']); }, text: 'Nobody has a signal now.', wait: .8 },
    { do: () => { remove('ana', 'milk'); add('ben', 'milk'); }, text: 'Ana crosses off the milk. In the same minute Ben adds milk, because he needs more.', wait: 1.2, ask: { text: 'Ana crosses off the milk, and in the same minute Ben adds milk. **Who has it after the sync?**', options: who, right: many } },
    { do: () => meet(0, 1, 0), text: 'The signal is back, and the phones sync.', wait: .3 },
  ]);
  live.year = () => {
    let week = 0; const act1 = { do: () => { const n = phones.size('ben') > 60 ? 3 : 2; for (let i = 0; i < n && week < 52; i++) { week++; both('add', 'ana', 'milk'); everybody(); both('remove', 'ana', 'milk'); everybody(); } play.text = `Week ${week} of 52. Ana puts milk on the list, buys it, and crosses it off.`; events.push(['soft', .2]); if (week < 52) play.i--; }, wait: .1 };
    start('year', [{ do: () => begin([]), text: 'An empty list, and a family that drinks one milk a week.', wait: 1, ask: { text: 'Milk goes on the list and off it, every week for a year. **How many entries does a phone keep for that?**', options: [['One or two', 0], ['About fifty', 1], ['About a hundred', 2]], right: () => (phones.size('ben') < 3 ? 0 : phones.size('ben') < 80 ? 1 : 2) } }, act1, { wait: .5 }]);
  };
  const everybody = () => { for (const [a, b] of [['ana', 'ben'], ['ben', 'cem'], ['ana', 'ben']]) both('sync', a, b); };
  /* fresh: the restored phone gets a new name, so its tags can't be mixed up with old ones */
  live.backup = (fresh = false) => {
    let back = [], old; start(fresh ? 'renamed' : 'backup', [
      { do: () => { begin(['milk']); back = [phones.backup('ana'), right.backup('ana')]; old = right; }, text: 'Milk is on all three lists. Ana’s phone makes a backup.', wait: 1.1 },
      { do: () => { add('ana', 'eggs'); meet(0, 1); }, text: 'Then she adds eggs, and everybody gets them.', wait: .4 },
      { do: () => { for (const p of pairs) p.cut = true; back[0](fresh ? 'ana again' : 'ana'); if (right === old) back[1]('ana again'); events.push(['off']); }, text: `Her phone falls into the water. The new one starts with the old backup${fresh ? ', and with a new name' : ''}. No eggs.`, wait: 1.6 },
      { do: () => add('ana', 'bread'), text: 'She adds bread, before the new phone has met anybody.', wait: 1, ask: fresh ? null : { text: 'She adds bread, before the new phone has met anybody. **Are milk, eggs and bread on all lists after the sync?**', options: [['Yes, all of them', 1], ['No, something is missing', 0]], right: () => (NAMES.every((n) => phones.items(n).length === 3) ? 1 : 0) } },
      { do: () => meet(0, 1, 0, 1), text: 'The phones sync, twice.', wait: .3 },
    ]);
  };

  /* ---------- hands on the picture ---------- */
  live.can = () => !play;
  live.press = (what) => {
    const [verb, x, y] = what.split(':'), p = verb === 'cut' ? pairs.find((q) => q.a === x && q.b === y) : null; live.result = null;
    if (p) { p.cut = !p.cut; p.fly = null; p.next = clock + .6; events.push([p.cut ? 'off' : 'step', .5]); return; } if (verb === 'take') remove(x, y); else add(x, y); act = clock + 3;
    if (pairs.some((q) => q.cut)) return; watch = { verb, phone: x, item: y }; todo = x === 'cem' ? [1, 0, 1, 0] : [0, 1, 0, 1]; for (const q of pairs) q.next = Math.min(q.next, clock + live.gap);
  };
  live.changed = () => { for (const p of pairs) p.next = Math.min(p.next, clock + live.gap); };
  live.events = () => { const l = events; events = []; return l; };
  Object.defineProperties(live, { busy: { get: () => !!play } }); Object.assign(live, { pairs, right: () => right, clock: () => clock, phones: () => phones, wrong });
  /* [what stands there, is it bad], in the order of lab.meters */
  live.meters = () => { const l = NAMES.map((n) => phones.items(n).join()), agree = l.every((x) => x === l[0]), n = phones.size('ben'), w = wrong(); return [[agree ? 'yes' : 'not yet', false], [String(n), n > 40], [String(w), w > 0]]; };

  /* ---------- the picture ---------- */
  /* one tag for two different things: that can't be right */
  const twice = (n, c) => version > 1 && NAMES.some((o) => o !== n && phones.lists[o].cards().some((d) => d.id === c.id && d.item !== c.item));
  live.view = (room) => {
    const fresh = wiped, bad = wrong() > 0; wiped = false; const s = {
      version, people: false, press: true, crash: !fresh, from, phones: NAMES.map((k) => ({ k, cards: phones.lists[k].cards(), seen: { ...phones.lists[k].seen }, signal: !pairs.every((p) => p.cut || (p.a !== k && p.b !== k)), missing: missing(k) })),
      hurt: NAMES.flatMap((n) => { const x = extra(n), m = missing(n); return phones.lists[n].cards().filter((c) => (c.dead ? version === 1 && m.includes(c.item) : x.includes(c.item) || (bad && twice(n, c)))).map((c) => `${n}/${c.id}`); }),
      pairs: pairs.map((p) => ({ a: p.a, b: p.b, cut: p.cut, on: play?.harm === 'year' ? 1 : 0, quiet: !p.fly && play?.harm !== 'year', lights: p.fly ? [{ k: `s${p.fly.k}a`, from: p.a, t: p.fly.t }, { k: `s${p.fly.k}b`, from: p.b, t: p.fly.t }] : [] })),
    }; return picture(s, room);
  };

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task: hunt = false } = {}) => {
    ask = guessing && !hunt; const is = (text, ...acts) => ({ text, acts });
    if (asked && guess === null) return { text: asked.text, ask: true, acts: asked.options.map(([t], i) => [t, () => { guess = i; }]) };
    if (play) return is(play.text || 'Everybody starts with the same list.');
    if (watch) return is(`${NAME[watch.phone]} ${watch.verb === 'take' ? 'crosses off' : 'adds'} ${watch.item}. **Watch what the next syncs do with it.**`);
    if (live.result) { const v = verdict(live.result, version, how), acts = []; if (v.go && !hunt) acts.push([`Try v${v.go}`, () => to(v.go)]); if (v.name && !hunt) acts.push(['Again, with a new name', () => live.backup(true)]); return { text: (live.result.guess === null || live.result.guess === undefined ? '' : live.result.guess ? '**Right.** ' : '**Not this time.** ') + v.text, bad: v.bad, acts }; }
    if (renewed > 0) return is('Everything was crossed off once, so nothing could be added any more. **They had to start a new list.**');
    const cut = pairs.filter((p) => p.cut); if (cut.length) return is(cut.length === 2 ? 'Nobody has a signal. Every phone goes on working with its own copy.' : `No signal between ${NAME[cut[0].a]} and ${NAME[cut[0].b]}. Both go on working with their own copy.`);
    if (hunt) return is(how.deaf ? 'Ana puts eggs on the list and crosses them off again. **That works. What does not?**' : 'Things are added, and everybody gets them. **Find out what does not work.**');
    if (!version) return wrong() ? is('What is red was crossed off, **and came back from another phone.**', ['Try v1', () => to(1)]) : is('Each phone works alone, and now and then two of them sync. **Press a thing to cross it off.**');
    if (version === 1) return wrong() ? is('What is red was crossed off some time ago. **Somebody wants it again, and can’t have it.**', ['Try v2', () => to(2)]) : is('What was crossed off stays below. **Press a thing to cross it off, and then try to add it again.**');
    return is(version === 2 ? 'Every add has a tag of its own. **Press things on and off, and watch the lower box fill up.**' : 'The lower box is three numbers, and it stays that small. **Press things on and off, or cut the signal between two phones.**');
  };
  return live;
}

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export function cell(r) {
  if (!r.harm || r.harm === 'renamed') return null; if (r.harm === 'year' && !r.broken) return [String(r.size), r.size > 40, `${some(r.size, 'entry', 'entries')} on every phone`];
  if (!r.broken) return ['ok', false, 'All lists are right']; return r.version === 0 || r.harm === 'off' ? ['back', true, 'What was crossed off came back'] : ['lost', true, `${some(r.broken, 'thing')} got lost`];
}

/* what a test did, in words: { text, bad, go: the next version, name: try it with a new name } */
export function verdict(r, version, how = {}) {
  const bad = r.broken > 0, only = (a, b) => r.lists[a].filter((i) => !r.lists[b].includes(i)).join(' and ') || 'nothing', lists = `Only Ana has ${only(0, 1)}, and only Ben has ${only(1, 0)}`;
  if (!r.harm) {
    const item = r.item; if (r.verb === 'take') return bad ? { text: `**${NAME[r.phone]} crossed off ${item}, and it came back.** Another phone still had it, and nobody could tell that it was old news.`, bad, go: version ? null : 1 } : { text: `**Gone on all three phones.** Every phone heard that ${NAME[r.phone]} crossed off ${item}.` };
    return bad ? { text: `**No ${item} for ${NAME[r.phone]}.** It was crossed off once, and v1 never forgets that.`, bad, go: version === 1 ? 2 : null } : { text: `**All three have ${item} now.** ${NAME[r.phone]} added it, and it went from phone to phone.` };
  }
  if (r.harm === 'off') {
    if (bad) return { text: `**All three have milk again.** Ben still had it, and Ana’s empty place told him nothing.${version ? '' : ' Now try to cross it off yourself.'}`, bad, go: version ? null : 1 };
    return { text: ['', '**Nobody has milk, and that is right.** The crossed-off card went from phone to phone.', '**Nobody has milk, and that is right.** Every phone has crossed out the add ana 1.', '**Nobody has milk, and that is right.** Every phone deleted it, because Ana had seen ana 1 and did not have it.'][version] };
  }
  if (r.harm === 'again') return bad ? { text: '**Nobody has milk.** It was crossed off last week, and to this list all milk is the same milk.', bad, go: 2 } : { text: version ? '**All three have milk.** Ben’s add has a tag of its own, and nobody has crossed that one off.' : '**All three have milk.** That looks right, but only because v0 never let it go last week.' };
  if (r.harm === 'both') return bad ? { text: '**Nobody has milk, and Ben needed it.** v1 can’t tell his new milk from the one that Ana bought.', bad, go: 2 } : { text: version ? '**All three have milk.** Ana took off the old add. Ben’s add is a new one, and she had never seen it.' : '**All three have milk.** That is what Ben wanted. But v0 keeps everything anyway.' };
  if (r.harm === 'year') {
    if (bad) return version ? { text: '**One milk in the first week, and then none for 51 weeks.** Crossed off once is crossed off for ever.', bad, go: 2 } : { text: '**It was crossed off 52 times, and it is still on the list.**', bad, go: 1 };
    return version === 2 ? { text: `**${r.size} entries for an empty list.** 52 adds, and 52 crosses. Every phone keeps them, and sends them with every sync.`, bad: true, go: 3 } : { text: `**${some(r.size, 'entry', 'entries')} for a whole year.** Each phone knows that it has seen 52 adds of Ana, and nothing else is left.` };
  }
  if (r.harm === 'renamed') return { text: '**Milk, eggs and bread are on all lists.** The new phone calls its bread “ana again 2”, so nobody takes it for the eggs.' };
  if (!bad) return { text: version ? '**Everything is there.** v1 has no tags, so nothing can have the same tag twice.' : '**Everything is there.** v0 has no tags, so nothing can have the same tag twice.' };
  return { text: `**${lists}${version === 2 ? '. With every sync they swap' : ', and no sync repairs that'}.** Both are called ana 2, because the old backup did not know that this number was used.`, bad, name: true };
}
