/* The four episodes of the page, one for each version. Ana and Ben share a list, and their phones are often without a
   signal. What stands on the lists comes from list.js, so a sync shows what the rules really do. */
import { createPhones } from './list.js';
import { picture } from './phones.js';

function episode(version) {
  const p = createPhones(version, ['ana', 'ben']), steps = [], now = { signal: true, says: {} }; let known = {}, ids = 0;
  const cards = () => Object.fromEntries(p.names.map((n) => [n, p.lists[n].cards()])), flat = (c) => new Set(Object.entries(c).flatMap(([n, l]) => l.map((q) => `${n}/${q.id}`)));
  /* one step: the sentence, the line of code, and the picture after it. A card that is new on one phone and old on the other one came over from there */
  function step(say, at, { ask, sound = 'step', key = false, lights, ...rest } = {}) {
    const c = cards(), all = flat(c), from = {}; for (const [n, other] of [['ana', 'ben'], ['ben', 'ana']]) for (const q of c[n]) if (!known[`${n}/${q.id}`] && known[`${other}/${q.id}`]) from[`${n}/${q.id}`] = other; known = Object.fromEntries([...all].map((k) => [k, true]));
    const s = { version, phones: p.names.map((k) => ({ k, cards: c[k], seen: { ...p.lists[k].seen }, signal: now.signal, says: now.says[k] })), from, pairs: [{ a: 'ana', b: 'ben', cut: !now.signal, quiet: !lights, lights: (lights || []).map(([who, text]) => ({ k: `light${++ids}`, from: who, text, ms: 850 })) }], ...rest };
    steps.push({ say, at, view: (room) => picture(s, room), ask, sound, key });
  }
  const both = (item) => p.names.filter((n) => p.has(n, item)).length, list = (n) => p.items(n).join(', ') || 'nothing';
  return { p, now, steps, step, both, sync: () => p.sync('ana', 'ben'), letters: () => [['ana', list('ana')], ['ben', list('ben')]] };
}
const talk = (now, ana, ben) => { now.says = { ana: ana && [ana, 'plain'], ben: ben && [ben, 'plain'] }; };

function v0() {
  const e = episode(0), { p, now, step, sync, letters, both } = e;
  now.signal = false; talk(now, 'no milk left'); step('Ana and Ben share a shopping list. There is no signal in the shop, so each phone has a copy of its own.', ['v0-add', 'func (l *List) Add']);
  p.add('ana', 'milk'); talk(now, 'milk'); step('Ana needs milk. Her phone asks nobody, and puts it on her copy.', ['v0-add', 'l.items[item] = true'], { focus: ['ana/milk'] });
  p.add('ben', 'bread'); talk(now, null, 'bread'); step('Ben needs bread. Now the two lists are different, and nobody has to wait.', ['v0-add', 'l.items[item] = true'], { focus: ['ben/bread'] });
  now.signal = true; talk(now); step('The signal is back. Each phone sends its whole list to the other one.', ['v0-merge', 'func (l *List) Merge'], { lights: letters(), sound: 'ride' });
  sync(); step('Each phone keeps everything that one of them has. Now both lists are the same.', ['v0-merge', 'l.items[item] = true'], { sound: 'yes', key: true });
  step('They sync again, and nothing changes. A set holds milk once, however often it arrives.', ['v0-merge', 'for item := range'], { lights: letters(), sound: 'ride' });
  p.remove('ana', 'milk'); talk(now, 'got the milk'); step('Ana has the milk in her bag, and crosses it off. Now its place is empty.', ['v0-remove', 'delete(l.items, item)'], { crash: ['ana/milk'], sound: 'soft' });
  sync(); talk(now, 'milk again?'); step('It is back on both. Ben still had it, so for Ana’s phone it looks like something new.', ['v0-merge', 'l.items[item] = true'], { hurt: ['ana/milk'], sound: 'no', key: true, ask: { text: 'Ana’s milk is crossed off, Ben’s is not. Now the phones sync. **Who has milk on the list?**', options: [['Nobody', 0], ['Only Ben', 1], ['Both', 2]], truth: both('milk') } });
  p.remove('ana', 'milk'); talk(now, 'no milk, please'); step('She crosses it off again. But an empty place does not say why it is empty.', ['v0-remove', 'delete(l.items, item)'], { crash: ['ana/milk'], sound: 'soft', marks: (at) => [{ k: 'why', to: at.ana.row('milk'), text: 'gone, or never there?', side: 'bottom' }] });
  sync(); talk(now, 'milk again'); step('So the next sync fills it again. Nobody can take anything off this list.', ['v0-merge', 'l.items[item] = true'], { hurt: ['ana/milk'], sound: 'no' });
  return { steps: e.steps, end: { bad: true, say: '<b>Nothing gets lost, but nothing goes away.</b> A phone has to remember what was crossed off.', go: 'Next: v1, remember it' } };
}

function v1() {
  const e = episode(1), { p, now, step, sync, letters, both } = e; p.add('ana', 'milk'); p.add('ben', 'bread'); sync();
  talk(now, 'got the milk'); step('The same two phones, with a new place below: here they remember what was crossed off.', ['v1-remove', 'func (l *List) Remove']);
  p.remove('ana', 'milk'); talk(now); step('Ana crosses off the milk. The card is not thrown away, it goes into the lower box.', ['v1-remove', 'l.removed[item] = true'], { focus: ['ana/milk'], key: true });
  step('The phones sync. The crossed-off things go along with the list.', ['v1-merge', 'for item := range other.removed'], { lights: [['ana', 'milk is off'], ['ben', 'milk, bread']], sound: 'ride' });
  sync(); step('So Ben’s phone crosses it off too. This time the milk does not come back.', ['v1-merge', 'l.removed[item] = true'], { focus: ['ben/milk'], sound: 'yes', key: true });
  step('They sync once more. The rule stays the same: added, and not crossed off.', ['v1-has', 'l.added[item] && !l.removed[item]'], { lights: [['ana', 'milk is off'], ['ben', 'milk is off']], sound: 'ride' });
  now.signal = false; p.add('ben', 'eggs'); talk(now, null, 'eggs'); step('A week later the fridge is empty. Ben is on the bus, and puts eggs on the list.', ['v1-add', 'l.added[item] = true'], { focus: ['ben/eggs'] });
  talk(now, null, 'and milk'); step('Now he wants milk again, and taps it in.', ['v1-add', 'l.added[item] = true'], { coming: { ben: ['milk'] } });
  p.add('ben', 'milk'); talk(now, null, 'my milk?'); step('Nobody. It was crossed off once, and for this list that is for ever.', ['v1-has', 'l.added[item] && !l.removed[item]'], { crash: ['ben/new/milk'], hurt: ['ben/milk'], sound: 'no', key: true, ask: { text: 'Ben has put milk on the list again. **Who has milk on the list now?**', options: [['Ben', 1], ['Nobody', 0]], truth: both('milk') }, marks: (at) => [{ k: 'ban', to: at.ben.row('milk'), text: 'still crossed off', tone: 'bad', side: 'bottom' }] });
  now.signal = true; talk(now, 'milk for me too'); step('Ana’s phone hears about the eggs. Milk is not in the news.', ['v1-merge', 'for item := range other.added'], { lights: letters(), sound: 'ride' });
  sync(); p.add('ana', 'milk'); step('She tries it herself. No phone in this family can ever ask for milk again.', ['v1-has', 'l.added[item] && !l.removed[item]'], { hurt: ['ana/milk'], sound: 'no', marks: (at) => [{ k: 'ban', to: at.ana.row('milk'), text: 'still crossed off', tone: 'bad', side: 'bottom' }] });
  return { steps: e.steps, end: { bad: true, say: '<b>What is gone stays gone, for ever.</b> To this list, all milk is the same milk.', go: 'Next: v2, tag every add' } };
}

function v2() {
  const e = episode(2), { p, now, step, sync, letters, both } = e;
  talk(now, 'no milk left'); step('Ana needs milk again. This time every add gets a tag of its own.', ['v2-add', 'func (l *List) Add']);
  p.add('ana', 'milk'); talk(now); step('Her phone calls this add ana 1: the name of the phone, and a number that goes up.', ['v2-add', 'tag := Tag{l.phone, l.n}'], { focus: ['ana/ana:1'], key: true });
  step('They sync. The tag goes along with the milk.', ['v2-merge', 'for tag, item := range other.added'], { lights: [['ana', 'ana 1: milk']], sound: 'ride' });
  sync(); step('Both phones talk about the same add now. It is ana 1 on both of them.', ['v2-merge', 'l.added[tag] = item'], { sound: 'yes' });
  now.signal = false; p.remove('ana', 'milk'); talk(now, 'got the milk'); step('No signal. Ana crosses off the milk, and that means one thing only: the add ana 1 is done.', ['v2-remove', 'l.removed[tag] = true'], { focus: ['ana/ana:1'], key: true });
  p.add('ben', 'milk'); talk(now, null, 'milk for the cake'); step('At the same time Ben adds milk, because he needs more. His phone calls it ben 1.', ['v2-add', 'l.added[tag] = item'], { focus: ['ben/ben:1'] });
  now.signal = true; talk(now); step('The signal is back, and the two phones do not agree. Both send what they know.', ['v2-merge', 'func (l *List) Merge'], { lights: [['ana', 'ana 1 is off'], ['ben', 'ana 1, ben 1']], sound: 'ride' });
  sync(); step('Both do. Ana crossed out ana 1. She had never seen ben 1, so Ben’s milk stays.', ['v2-merge', 'l.removed[tag] = true'], { sound: 'yes', key: true, ask: { text: 'Ana took the milk off while Ben put it on. After the sync, **who has milk on the list?**', options: [['Nobody', 0], ['Only Ben', 1], ['Both', 2]], truth: both('milk') } });
  p.remove('ana', 'milk'); sync(); p.add('ana', 'milk'); sync(); step('Ben’s milk is bought too, and a week later Ana adds milk again. A new add, a new tag.', ['v2-add', 'l.n++'], { focus: ['ana/ana:2'] });
  for (let week = 1; week < 52; week++) { p.remove('ana', 'milk'); sync(); p.add('ana', 'milk'); sync(); } const old = p.lists.ana.cards().filter((c) => c.dead).length;
  talk(now, 'one milk, please'); step(`After a year of milk, each phone keeps ${old} crossed-out tags for one milk on the list.`, ['v2-remove', 'l.removed[tag] = true'], { sound: 'no', key: true });
  step('And they travel with every sync. A phone that throws them away gets the milk back, as in v0.', ['v2-merge', 'for tag := range other.removed'], { lights: [['ana', `${p.size('ana')} entries`], ['ben', `${p.size('ben')} entries`]], sound: 'ride' });
  return { steps: e.steps, end: { bad: true, say: '<b>Every answer is right, but it never forgets.</b> Do we need all these old tags?', go: 'Next: v3, one number' } };
}

function v3() {
  const e = episode(3), { p, now, step, sync, letters, both } = e, link = (from, to, text) => [{ k: 'asks', from, to, tone: 'gold', text, textAt: .42 }];
  talk(now, 'no milk left'); step('No heap of old tags any more. Each phone counts instead: how many adds has it seen from whom?', ['v3-add', 'func (l *List) Add']);
  p.add('ana', 'milk'); talk(now); step('Ana adds milk. It is her first add, so her phone counts: seen from Ana, 1.', ['v3-add', 'l.Seen[l.Phone]++'], { focus: ['ana/seen/ana'], key: true });
  step('They sync. The milk goes over, and the numbers go with it.', ['v3-news', 'for tag, item := range other.Tags'], { lights: [['ana', 'milk, Ana 1'], ['ben', 'nothing']], sound: 'ride' });
  sync(); step('Ben has the milk, and he has seen one add of Ana.', ['v3-news', 'l.Seen[phone] = max('], { focus: ['ben/seen/ana'], sound: 'yes' });
  p.remove('ana', 'milk'); talk(now, 'got the milk'); step('Ana crosses it off, and the card is really gone. Only the number stays: she has seen ana 1.', ['v3-remove', 'delete(l.Tags, tag)'], { crash: ['ana/ana:1'], sound: 'soft', key: true });
  /* asked before the sync, answered by it */
  const what = { text: 'Ana’s place is empty, as in v0, and Ben still has the milk. They sync. **What happens to it?**', options: [['It comes back', 2], ['It goes on both', 0]] };
  talk(now); step('It goes. Ana has seen ana 1 and does not have it, so she must have crossed it off.', ['v3-gone', 'if other.saw(tag) && !other.has(tag)'], { sound: 'yes', arrows: link('ben/ana:1', 'ana/seen/ana', 'seen it? yes'), key: true, ask: what });
  sync(); what.truth = both('milk'); step('So Ben’s phone deletes it too. Nobody had to keep the old tag for that.', ['v3-gone', 'delete(l.Tags, tag)'], { crash: ['ben/ana:1'], sound: 'soft' });
  p.add('ben', 'eggs'); talk(now, null, 'eggs'); step('The other way round. Ben adds eggs, and his own number goes up.', ['v3-add', 'l.Seen[l.Phone]++'], { focus: ['ben/seen/ben'] });
  talk(now); step('Has Ana seen ben 1? Her number for Ben is 0. So this is not old, it is new.', ['v3-news', 'if !l.saw(tag)'], { arrows: link('ben/ben:1', 'ana/seen/ben', 'seen it? no') });
  sync(); step('She takes the eggs, and counts them. One number tells old from new.', ['v3-news', 'l.Tags[tag] = item'], { sound: 'yes' });
  for (let week = 0; week < 52; week++) { p.add('ana', 'milk'); sync(); p.remove('ana', 'milk'); sync(); } step(`A year of milk later, all that is left of it is one number: ${p.lists.ben.seen.ana}.`, ['v3-news', 'l.Seen[phone] = max('], { sound: 'hit', key: true });
  return { steps: e.steps, end: { say: '<b>That is a CRDT.</b> Each phone works alone, and after they have met, all lists are the same.', go: null } };
}
export const stories = [v0, v1, v2, v3];
