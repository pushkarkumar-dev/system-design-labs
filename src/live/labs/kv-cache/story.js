/* The four episodes of the page, one for each version: a café with two programs, and the prices they keep. The caches are
   real (shelf.js): which dish falls, what a restart brings back and what somebody hears is what they did. */
import { createCache, encode, parse } from './shelf.js';
import { MENU, dishes, sheet } from './sheet.js';

const MIN = 60000, PRICE_FOR = 300;                 // seconds that a price is good

/* one episode: `now` is what stays on the picture from step to step, step() writes down a sentence, a line of code and the picture */
function episode(version, shelves) {
  const steps = [], now = { now: 0, strip: null }, db = { ...MENU };
  const step = (say, at, { sound = 'step', key = false, ask, ...more } = {}) => {
    const id = `${version}.${steps.length}`, s = {
      version, now: now.now,
      shelves: shelves().map(({ cache, ...shelf }) => ({ ...shelf, list: dishes(cache, now.now) })),
      strip: now.strip && now.strip().map((l) => ({ ...l, words: [...l.words] })),
      ...more,
    };
    if (s.sends) s.sends = s.sends.map((x, i) => ({ k: `s${id}.${i}`, ms: 800, wait: i * 160, ...x }));
    if (s.focus) s.focus = new Set(s.focus);
    steps.push({ say, at, ask, sound, key, view: (room) => sheet(s, room) });
  };
  return { steps, now, db, step };
}
const set = (cache, key, value, at, secs = PRICE_FOR) => cache.run(['SET', key, value, 'EX', String(secs)], at);
const person = (name, says, bad = false) => ({ name, says, bad });

/* ---------- v0: a map inside each program ---------- */
function v0() {
  const a = createCache({ version: 0 }), w = createCache({ version: 0 });
  const { steps, now, db, step } = episode(0, () => [{ id: 'a', cache: a, name: 'The app\'s own shelf', short: 'App shelf' }, { id: 'w', cache: w, name: 'The website\'s own shelf', short: 'Web shelf' }]);
  const G = 'v0-get', S = 'v0-set', D = 'v0-del';
  step('Mia wants to know what the soup costs today, and asks the app.', [G, 'self.entries.get(key)?', 'get(key)'], { asker: person('Mia', 'Soup?'), sends: [{ from: 'ask', to: 'app', text: 'soup?' }] });
  step('The app has no price yet. So it asks the database, which is far away and slow.', [G, 'self.entries.get(key)?', 'self.entries'], { asker: person('Mia', 'Soup?'), sends: [{ from: 'app', to: 'db', text: 'soup?', ms: 1300 }], db: { act: 1, focus: true } });
  set(a, 'soup', db.soup, now.now);
  step(`${db.soup} comes back. The app puts it on its own shelf, good for five minutes.`, [S, 'self.entries.insert(', 'insert'], { key: true, sound: 'hit', asker: person('Mia', db.soup), sends: [{ from: 'db', to: 'app', text: db.soup, tone: 'back' }], focus: ['a:soup'] });
  now.now = 20000;
  step('A hundred people ask after Mia. The shelf answers all of them, and the database rests.', [G, 'Some(entry.value.clone())', 'entry.value'], { sound: 'yes', asker: person('100 more', 'Soup?'), sends: [0, 1, 2, 3, 4, 5].map((i) => ({ from: 'app', to: 'ask', tone: 'back', wait: i * 130, ms: 420 })), focus: ['a:soup'], marks: [{ k: 'n', to: 'a:soup', text: '101 answers', tone: 'plain', side: 'right' }] });
  now.now = 6 * MIN;
  step('Yes. It lies there grey, its time is up, and nothing runs in the background to take it away.', [G, 'entry.is_expired(now)', 'is_expired'], { key: true, sound: 'soft', ask: { text: 'Six minutes go by and nobody asks. **Is the soup price still in memory?**', options: [['Yes, still there', true], ['No, it is gone', false]], truth: a.size > 0 } });
  a.run(['GET', 'soup'], now.now);
  step('Only now, as Leo asks, does the cache look at the time. It throws the old price away.', [G, 'self.entries.remove(key);', 'remove'], { sound: 'hit', asker: person('Leo', 'Soup?'), sends: [{ from: 'ask', to: 'app', text: 'soup?' }], crash: true });
  set(a, 'soup', db.soup, now.now);
  step('So the app asks the database again, and keeps the answer for five more minutes.', [S, 'let entry = Entry', 'expires_at'], { asker: person('Leo', db.soup), sends: [{ from: 'db', to: 'app', text: db.soup, tone: 'back' }], focus: ['a:soup'] });
  set(w, 'soup', db.soup, now.now);
  step('The website is a second program with its own shelf. It keeps its own copy of the soup.', [S, 'self.entries.insert(', 'insert'], { sends: [{ from: 'db', to: 'web', text: db.soup, tone: 'back' }], owner: person('Ana', null), focus: ['w:soup'] });
  db.soup = '5.00'; w.run(['DEL', 'soup'], now.now);
  step('Ana raises the soup to 5.00 on the website. The website throws its own copy away.', [D, 'self.entries.remove(key);', 'remove'], { key: true, sound: 'hit', owner: person('Ana', 'Soup is 5.00'), sends: [{ from: 'own', to: 'web', text: '5.00' }, { from: 'web', to: 'db', text: '5.00', wait: 500 }], db: { act: 1 }, crash: true });
  now.now += MIN;
  const heard = a.peek('soup', now.now);
  step(`Mia asks again and hears ${heard}. Nobody told the app that the price changed.`, [G, 'Some(entry.value.clone())', 'clone'], { key: true, sound: 'no', asker: person('Mia', `${heard}?`, true), owner: person('Ana', 'Soup is 5.00'), sends: [{ from: 'app', to: 'ask', text: heard, tone: 'fail' }], focus: ['a:soup'] });
  return { steps, end: { bad: true, say: '<b>Fast, but every program believes its own copy.</b> One of them is out of date now.', go: 'Next: v1, one cache for all' } };
}

/* ---------- v1: the same map in a program of its own ---------- */
function v1() {
  const c = createCache({ version: 1 });
  const { steps, now, db, step } = episode(1, () => [{ id: 'c', cache: c, name: 'One cache, a program of its own', short: 'The cache' }]);
  const T = 'v1-talk', A = 'v1-answer', G = 'v0-get', S = 'v0-set', D = 'v0-del';
  /* the command as bytes, cut in the middle of the word soup */
  const bytes = encode(['SET', 'soup', db.soup, 'EX', String(PRICE_FOR)]), cut = bytes.indexOf('soup') + 2, got = parse(bytes.slice(0, cut)) === null ? 'wait' : 'save';
  const one = (at, more) => ({ k: 'p1', text: 'SET so', at, ...more }), two = (at, more) => ({ k: 'p2', text: `up ${db.soup} EX ${PRICE_FOR}`, at, ...more });
  step('The two shelves are one now: a cache that runs as its own program. Both programs ask it.', [T, 'loop {', 'loop'], { key: true });
  step('The app saves the soup price there. The command travels over the network, in two pieces.', [T, 'socket.read(&mut piece)', 'read'], { bytes: [one('way', { focus: true }), two('app')], app: { act: 1 } });
  step('It waits. The half command is kept, and nothing runs yet.', [A, 'Ok(None) => return', 'Ok(None)'], { sound: 'soft', bytes: [one('buffer'), two('way')], buffer: 'Half a command has arrived', ask: { text: 'The first piece ends inside the word soup. **What does the server do?**', options: [['It waits', 'wait'], ['It answers: error', 'error'], ['It saves "so"', 'save']], truth: got } });
  step('The second piece arrives. Now the command is whole, and it is taken out of the buffer.', [A, 'waiting.drain(..len);', 'drain'], { key: true, bytes: [one('buffer', { solid: true }), two('second', { solid: true })], buffer: 'A whole command' });
  set(c, 'soup', db.soup, now.now);
  step('It runs, and the soup lands on the shelf.', [A, 'answers.extend(run(', 'run'], { sound: 'hit', focus: ['c:soup'] });
  now.now = 30000;
  step('Mia at the app and Ben at the website read the same dish now.', [G, 'Some(entry.value.clone())', 'clone'], { sound: 'yes', asker: person('Mia', db.soup), owner: person('Ben', db.soup), sends: [{ from: 'shelf-c', to: 'app', text: db.soup, tone: 'back' }, { from: 'shelf-c', to: 'web', text: db.soup, tone: 'back', wait: 0 }], focus: ['c:soup'] });
  db.soup = '5.00'; c.run(['DEL', 'soup'], now.now);
  step('Ana raises the soup to 5.00. One delete, and no program has the old price any more.', [D, 'self.entries.remove(key);', 'remove'], { key: true, sound: 'hit', owner: person('Ana', 'Soup is 5.00'), sends: [{ from: 'web', to: 'shelf-c', text: 'DEL soup' }], db: { act: 1 }, crash: true });
  set(c, 'soup', db.soup, now.now);
  step('Mia asks next. The price comes from the database once, and then both programs have it.', [S, 'self.entries.insert(', 'insert'], { asker: person('Mia', db.soup), sends: [{ from: 'db', to: 'app', text: db.soup, tone: 'back' }, { from: 'app', to: 'shelf-c', text: db.soup, wait: 500 }], focus: ['c:soup'] });
  now.now = 2 * MIN; for (const k of ['bread', 'tea']) set(c, k, db[k], now.now); let n = 0; const things = (much) => { while (c.size < much) set(c, `#${++n}`, 'x', now.now); };
  things(7);
  step('Then a robot starts to read the whole menu, and everything else it can find.', [S, 'let entry = Entry', 'Entry'], { asker: person('Robot', 'All of it'), sends: [0, 1, 2].map((i) => ({ from: 'ask', to: 'app', wait: i * 200, ms: 500 })), db: { act: 1 } });
  things(14);
  step('Every answer goes onto the shelf, and nothing ever leaves it.', [S, 'self.entries.insert(', 'insert'], { asker: person('Robot', 'More'), sends: [{ from: 'db', to: 'app', tone: 'back' }, { from: 'app', to: 'shelf-c', wait: 400 }], db: { act: 1 } });
  things(24);
  step('Here the memory has room for 24 things. It is full now, with things nobody will ask for again.', [S, 'self.entries.insert(', 'self.entries'], { key: true, asker: person('Robot', 'More'), marks: [{ k: 'full', to: 'shelf-c', text: `${c.size} of 24`, tone: 'bad' }] });
  c.kill();
  step('The next one is too much, and the program dies. Now everybody asks the database at once.', [S, 'self.entries.insert(', 'insert'], { sound: 'off', key: true, crash: true, db: { act: 1, hot: 1 }, shelves: [{ id: 'c', list: [], name: 'The cache is gone', dead: true }], jam: Array.from({ length: 10 }, () => ({ state: 'wait' })) });
  return { steps, end: { bad: true, say: '<b>One price for everybody.</b> But nothing ever leaves, so the memory fills up.', go: 'Next: v2, an edge' } };
}

/* ---------- v2: a shelf with an edge ---------- */
function v2() {
  let c = createCache({ version: 2, places: 6 });
  const { steps, now, db, step } = episode(2, () => [{ id: 'c', cache: c, n: 6, name: 'The cache has six places', short: 'Six places' }]);
  const G = 'v2-get', S = 'v2-set', R = 'v2-room';
  const fell = () => c.fallen.at(-1), down = (id) => [{ id, key: fell().key }];
  step('v2 gives the shelf an edge: six places, and no more. A new dish needs one of them.', [S, 'self.slots.len() >= self.max_keys', 'max_keys'], { key: true });
  for (const k of ['soup', 'bread', 'tea', 'rice', 'cake', 'fish']) set(c, k, db[k], now.now);
  step('Soup comes first, then bread, tea, rice, cake and fish. The newest stands on the left.', [S, 'self.uses += 1;', 'uses'], { sends: [{ from: 'app', to: 'shelf-c' }] });
  now.now = 20000; c.run(['GET', 'soup'], now.now);
  step('Mia asks for the soup. It was used this moment, so it hops to the front.', [G, 'slot.last_use = self.uses;', 'last_use'], { key: true, sound: 'yes', asker: person('Mia', db.soup), sends: [{ from: 'shelf-c', to: 'app', text: db.soup, tone: 'back' }], focus: ['c:soup'] });
  set(c, 'salad', db.salad, now.now);
  step(`The ${fell().key}. Nobody has touched it for the longest time, so it goes over the edge.`, [R, '(alive, slot.last_use)', 'last_use'], { key: true, sound: 'hit', focus: ['c:salad'], fall: down('f1'), ask: { text: 'The soup came first, then Mia asked for it. Now salad arrives. **Which dish has to go?**', options: [['The soup', 'soup'], ['The bread', 'bread'], ['The fish', 'fish']], truth: fell().key } });
  set(c, 'pie', db.pie, now.now);
  step(`Then pie arrives. The ${fell().key} is the oldest now, and over it goes.`, [S, 'evicted = self.make_room(now);', 'make_room'], { sound: 'hit', focus: ['c:pie'], fall: down('f2') });
  for (const k of ['#1', '#2', '#3']) set(c, k, 'x', now.now);
  step('Now the robot reads its things. They push the old dishes out, one after the other.', [R, 'min_by_key(', 'min_by_key'], { asker: person('Robot', 'All of it'), sends: [0, 1, 2].map((i) => ({ from: 'app', to: 'shelf-c', wait: i * 220, ms: 500 })), fall: down('f3') });
  now.now = 40000; c.run(['GET', 'soup'], now.now); for (const k of ['#4', '#5']) set(c, k, 'x', now.now);
  step('Mia asks for soup again, so the soup stays. The shelf never holds more than six.', [G, 'self.uses += 1;', 'uses'], { key: true, sound: 'yes', asker: person('Mia', db.soup), focus: ['c:soup'], fall: down('f4') });
  c = createCache({ version: 2, places: 6 });
  step('Then the server restarts. Everything lived in memory, so the shelf is empty.', null, { key: true, sound: 'off', crash: true });
  step('Everybody asks at the same moment, and every question goes to the slow database.', [G, 'self.slots.get_mut(key)?', 'get_mut'], { sound: 'no', db: { act: 1, hot: 1, focus: true }, app: { act: 1 }, jam: Array.from({ length: 12 }, () => ({ state: 'wait' })) });
  return { steps, end: { bad: true, say: '<b>The memory is safe now.</b> But a restart empties the shelf, and everybody waits at once.', go: 'Next: v3, write it down' } };
}

/* ---------- v3: the shelf, and a strip of paper ---------- */
function v3() {
  const c = createCache({ version: 3, places: 6 });
  const { steps, now, db, step } = episode(3, () => [{ id: 'c', cache: c, n: 6, name: 'The cache has six places', short: 'Six places' }]);
  const S = 'v3-set', O = 'v3-open', HOUR = 3600;
  now.strip = () => c.lines;
  const last = () => `l${c.lines.at(-1).id}`;
  set(c, 'bread', db.bread, now.now, HOUR);
  step('v3 adds a printer. Every change goes onto a strip of paper, in the words of a command.', [S, 'b"PXAT"', 'write'], { key: true, printing: true, focus: ['c:bread', last()] });
  set(c, 'soup', '2.25', now.now);
  step('Soup is half price for five minutes. The strip does not say five minutes. It says until when.', [S, 'let end = end.to_string();', 'end'], { printing: true, focus: ['c:soup', last()] });
  for (const k of ['tea', 'rice', 'cake', 'fish']) set(c, k, db[k], now.now, HOUR);
  step('Tea, rice, cake and fish follow, each good for an hour. Six dishes, six lines.', [S, 'b"PXAT"', 'PXAT'], { printing: true });
  now.now = MIN; set(c, 'salad', db.salad, now.now, HOUR);
  const gone = c.fallen.at(-1);
  step(`Salad needs a place. The ${gone.key} goes over the edge, and that is written down too.`, [S, 'self.write(&[b"DEL", &evicted])?;', 'b"DEL"'], { key: true, sound: 'hit', printing: true, fall: [{ id: 'f1', key: gone.key }], focus: [`l${c.lines.at(-2).id}`] });
  const written = c.lines.length; c.kill();
  step('Then the server is switched off. The shelf is empty, but the paper is still there.', null, { key: true, sound: 'off', crash: true, shelves: [{ id: 'c', list: [], n: 6, name: 'The server is off', dead: true }] });
  now.now = 11 * MIN; c.open(now.now);
  const from = Object.fromEntries(c.list(now.now).map((d) => [d.key, `l${c.lines.slice(0, written).findLast((l) => l.words[0] === 'SET' && l.words[1] === d.key).id}`]));
  step('No. The line says until 12:05, and it is 12:11. The others come back from the paper.', [O, 'run(&command, &mut cache, now);', 'run'], { key: true, sound: 'hit', shelves: [{ id: 'c', list: c.list(now.now), n: 6, name: 'Warm again', from }], ask: { text: 'It stays off for ten minutes. The soup offer ran for five. **Is the offer back on the shelf?**', options: [['Yes, half price', true], ['No, it is over', false]], truth: c.peek('soup', now.now) !== null } });
  step(`The ${gone.key} stays away as well, because a later line says DEL ${gone.key}.`, [O, 'run(&command, &mut cache, now);', '&command'], { focus: [`l${c.lines.find((l) => l.words[0] === 'DEL').id}`] });
  now.now += 20000; c.run(['GET', 'tea'], now.now);
  step('Mia asks for the tea. The shelf answers at once, and the database is left alone.', null, { sound: 'yes', asker: person('Mia', db.tea), sends: [{ from: 'shelf-c', to: 'app', text: db.tea, tone: 'back' }], focus: ['c:tea'] });
  db.rice = '2.50';
  step(`But while the server was off, Ana made the rice ${db.rice}. The strip never heard of it.`, null, { key: true, sound: 'no', asker: person('Mia', `${c.peek('rice', now.now)}?`, true), owner: person('Ana', `Rice is ${db.rice}`), sends: [{ from: 'shelf-c', to: 'app', text: c.peek('rice', now.now), tone: 'fail' }], focus: ['c:rice'] });
  return { steps, end: { say: '<b>Warm after a restart.</b> But a change that came while it was off stays wrong until the time is up.', go: null } };
}

export const stories = [v0, v1, v2, v3];
