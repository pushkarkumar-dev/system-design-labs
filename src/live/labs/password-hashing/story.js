/* The four episodes of the page. The rows are real (rows.js), and what a step says about the thief is what crack() counted,
   not what the script would like. */
import { scene } from './scene.js';
import { CARD, MEM, PASSWORDS, POPULAR, USERS, crack, createTable, row, salt, short, size } from './vault.js';

const rowsOf = (v, marks = {}) => Object.fromEntries(USERS.map((u) => [u, short(row(v, u, marks[u] ?? 1))]));
const saltsOf = (v, marks = {}) => (v === 0 ? undefined : Object.fromEntries(USERS.map((u) => [u, salt(row(v, u, marks[u] ?? 1))])));
const openAfter = (steps, n) => Object.fromEntries(steps.slice(0, n).flatMap((s) => s.hit.map((u) => [u, s.word])));
const wordsIn = (steps, n) => new Set(steps.slice(0, n).map((s) => s.word)).size;
const hitWords = (steps, n) => [...new Set(steps.slice(0, n).filter((s) => s.hit.length).map((s) => s.word))];
const list = (steps, n) => ({ kind: 'list', to: wordsIn(steps, n), hit: hitWords(steps, n), live: true });
/* the hashes a to b, one after the other: the mill turns, a light flies for each, a safe opens when its light has arrived,
   and the two counts go up with them. lead: milliseconds before the first one */
const burst = (steps, a, b, k, gap, lead = 250) => {
  const part = steps.slice(a, b), lights = [], delay = {};
  part.forEach((s, i) => { const wait = lead + i * gap * 1000; for (const u of s.to) lights.push([u, s.hit.includes(u), wait]); for (const u of s.hit) delay[u] = (wait + 420) / 1000; });
  return { guess: { k, words: part.map((s) => s.word), every: gap, lead }, lights: { k, list: lights }, delay, anim: { k, count: a, words: wordsIn(steps, a), wait: (lead + 420) / 1000, dur: (part.length - 1) * gap } };
};

function episode(version) {
  const steps = [], now = { rows: rowsOf(version), salts: saltsOf(version), title: 'The stolen table', login: createTable(version).logIn('ana', PASSWORDS.ana).hashes };
  /* step: one sentence, one line of code, what changes in the picture, and a question before it. What moves in a step is
     in `once`, so that it does not move again in the next one */
  const step = (say, at, change = {}, { ask, sound = 'step', key = false } = {}) => { const once = change.once || {}; delete change.once; Object.assign(now, change); steps.push({ say, at, view: scene({ ...now, ...once }), ask, sound, key }); };
  return { steps, now, step };
}

function v0() {
  const { steps, step } = episode(0), c = crack(0), first = 1, sun = POPULAR.indexOf('sunshine') + 1, safe = USERS.filter((u) => !c.found[u]);
  const shop = { act: .6 }, thief = { act: .7 };
  step('Ten people have signed up at a little shop. Last night, **somebody copied its table of users.**', null, { title: 'The table of users', thief, server: shop, loot: true }, { sound: 'off' });
  step('The table holds no passwords. Each row is a **SHA-256 hash**, and nobody can calculate it backwards.', ['v0-hash', 'sum := sha256.Sum256('], { title: 'The stolen table', hot: ['ana'] });
  step('Look at Ana and Ben. **Their rows are the same,** so they chose the same password.', ['v0-hash', 'return hex.EncodeToString('], { hot: [], same: ['ana', 'ben'] }, { key: true });
  step('So the thief guesses, and hashes **the first word of a list.** It is a very common one.', ['v0-thief', 'hash, _ := Fast{}.Hash(guess)'], { hot: [], same: undefined, count: first, panel: { kind: 'list', to: first, hit: [], live: true, pending: true }, loot: true, once: { guess: { k: 'g1', words: [POPULAR[0]] }, anim: { k: 'g1', count: 0, words: 0, wait: .7, dur: 0 } } });
  step('**Cleo falls.** One hash is held against all ten rows at once. For 20 words that makes 20 hashes, not 200.', ['v0-thief', 'if row == hash {', 'row == hash'], { open: openAfter(c.steps, first), panel: list(c.steps, first), once: { ...burst(c.steps, 0, first, 'g2', 0), anim: undefined } }, { sound: 'no', key: true, ask: { text: 'Ten users, and 20 popular passwords to try. **How many hashes does the thief compute?**', options: [['20', 20], ['200', 200], ['2,000', 2000]], truth: c.hashes } });
  step('On down the list. **Dan, Finn and Eva fall,** and every word costs one hash.', ['v0-thief', 'for _, guess := range guesses {', 'guesses'], { open: openAfter(c.steps, sun - 1), count: sun - 1, panel: list(c.steps, sun - 1), once: burst(c.steps, first, sun - 1, 'g3', .22) }, { sound: 'no' });
  step('Word 14 is sunshine. One hash, and **Ana and Ben spring open together.**', ['v0-thief', 'found[name] = guess'], { open: openAfter(c.steps, sun), count: sun, panel: list(c.steps, sun), once: { ...burst(c.steps, sun - 1, sun, 'g4', 0, 700), jolt: true } }, { sound: 'hit', key: true });
  step('After 20 hashes **six of the ten are open.** The other four chose something that is not on the list.', ['v0-thief', 'hashes++'], { open: c.found, count: c.hashes, panel: { ...list(c.steps, c.hashes), live: false }, held: { users: safe, k: 'h0', wait: 0 }, once: { ...burst(c.steps, sun, c.hashes, 'g5', .2), held: { users: safe, k: 'h0', wait: 2 } } });
  step('SHA-256 needs almost no memory. **A graphics card has room for millions of tries.** Memory is no limit here.', ['v0-hash', 'sum := sha256.Sum256('], { panel: { kind: 'card', v: 0 } }, { sound: 'off', key: true });
  return { steps, end: { bad: true, say: '<b>A fast hash is fast for the thief too.</b> And one guess tests every user at once.', go: 'Next: v1, a salt and slow' } };
}

function v1() {
  const { steps, step } = episode(1), c = crack(1), one = USERS.length, cost = 2 ** (14 - 10);
  step('Now every row gets a **salt**: random letters, stored in the row for everybody to read.', ['v1-hash', 'row, err := bcrypt.GenerateFromPassword('], { thief: { act: .5 }, server: { act: .5 }, loot: true });
  step('Ana and Ben still share a password, but **their rows are different now.**', ['v1-hash', '[]byte(password), b.Cost)'], { same: ['ana', 'ben'] }, { key: true });
  step('**Not useless.** The word has to be hashed with each salt, so ten rows cost ten hashes.', ['crack', 'for name, row := range rows {'], { hot: [], same: undefined, open: openAfter(c.steps, one), count: one, panel: list(c.steps, one), once: burst(c.steps, 0, one, 'g1', .22) }, { sound: 'no', key: true, ask: { text: 'Anybody can read the salt in the row. **Is it useless, then?**', options: [['Yes, it is no secret', 'useless'], ['No, it still costs work', 'costs']], truth: one > 1 ? 'costs' : 'useless' } });
  step(`bcrypt is also slow on purpose. Its **cost** sets how slow: from 10 to 14 is ${cost} times as long.`, ['v1-hash', '[]byte(password), b.Cost)', 'b.Cost'], { panel: { kind: 'cost', from: 10 } }, { ask: { text: 'Somebody raises the cost from 10 to 14. **How much longer does one try take?**', options: [['1.4 times', 1.4], ['4 times', 4], ['16 times', 16]], truth: cost } });
  step(`All 20 words now cost **${c.hashes} hashes** instead of 20. Still, the same six safes open.`, ['crack', 'hashes++'], { open: c.found, count: c.hashes, panel: list(c.steps, c.hashes), once: burst(c.steps, one, c.hashes, 'g2', .022) }, { sound: 'no', key: true });
  step(`Slow, but tiny: one try uses about **${size(MEM[1])}** of memory. The card has room for millions of them.`, ['v1-hash', 'row, err := bcrypt.GenerateFromPassword('], { panel: { kind: 'card', v: 1 } }, { sound: 'off', key: true });
  return { steps, end: { bad: true, say: '<b>Slow, but small.</b> A try needs so little memory that room never stops the thief.', go: 'Next: v2, big memory' } };
}

function v2() {
  const { steps, step } = episode(2), c = crack(2), fit = Math.floor(CARD / MEM[2]), ana = createTable(2).logIn('ana', PASSWORDS.ana), safe = USERS.filter((u) => !c.found[u]);
  step(`**Argon2id** makes every try fill **${size(MEM[2])}** of memory, and work through it three times.`, ['v2-hash', 'return argon2.IDKey('], { thief: { act: .5 }, server: { act: .3 }, loot: true, panel: { kind: 'block' } });
  step('Your server pays that once when Ana logs in. Ana types sunshine and **hardly notices.**', ['login', 'fits := t.hasher.Check(password, row)'], { thief: undefined, loot: false, server: { act: .9, tag: ana.ok ? ['Welcome, Ana', 'plain'] : undefined }, panel: { kind: 'server', v: 2, running: ana.hashes, waiting: 0 }, once: { hot: ['ana'], ping: { k: 'p1', user: 'ana', ok: true } } }, { sound: 'yes' });
  step(`Only **${fit} tries** fit into the card at once. The room is full, and every other guess has to wait.`, ['v2-size', 'Memory: 64 * 1024,'], { thief: { act: .7 }, loot: true, server: { act: .2 }, panel: { kind: 'card', v: 2 } }, { sound: 'hit', key: true, ask: { text: `The thief's graphics card has ${size(CARD)}. **How many tries of ${size(MEM[2])} does it hold at once?**`, options: [['384', 384], ['38,400', 38400], ['6 million', 6000000]], truth: fit } });
  step(`**No.** Sunshine is on the list. The same ${c.hashes} hashes open the same safes, only more slowly.`, ['v2-hash', 'a.Passes, a.Memory, a.Lanes, hashLength)'], { open: c.found, count: c.hashes, panel: list(c.steps, c.hashes), once: burst(c.steps, 0, c.hashes, 'g1', .03) }, { sound: 'no', key: true, ask: { text: 'Argon2id is the strongest hash here. **Does it save Ana, who chose sunshine?**', options: [['Yes', 'safe'], ['No', 'open']], truth: c.found.ana ? 'open' : 'safe' } });
  step('Gus, Hana, Ivo and Jil chose long or odd passwords. **Their safes stay closed.**', ['v2-size', 'Passes: 3,'], { held: { users: safe, k: 'h2', wait: 0 }, once: { held: { users: safe, k: 'h2', wait: .2 } } }, { sound: 'yes', key: true });
  return { steps, end: { bad: true, say: '<b>The table alone is still enough</b> to try the popular words. Only the time has changed.', go: 'Next: v3, a second key' } };
}

function v3() {
  const { steps, step } = episode(3), blind = crack(3), seeing = crack(3, { pepper: true }), table = createTable(3), ones = Object.fromEntries(USERS.map((u) => [u, 1]));
  const rest = { act: .5 };
  step('The server keeps one more secret, the **pepper**. It is not in the table, and not in its backup.', ['v3-mix', 'mac := hmac.New(sha256.New, pepper)'], { server: rest, pepper: 'server', once: { drop: true } });
  step('Each password is mixed with it before the slow hash. Each row notes **which pepper** it needs.', ['v3-mix', 'mac.Write([]byte(password))'], { marks: ones }, { key: true });
  step(`**None open.** Without the pepper, a right guess looks like a wrong one. ${blind.hashes} hashes for nothing.`, ['crack', 'if h.Check(guess, row) {'], { thief: { act: .9 }, loot: true, open: blind.found, count: blind.hashes, panel: list(blind.steps, blind.hashes), held: { users: USERS, k: 'h3', wait: 0 }, once: { ...burst(blind.steps, 0, blind.hashes, 'g1', .014), held: { users: USERS, k: 'h3', wait: 3.4 } } }, { sound: 'yes', key: true, ask: { text: 'The thief tries all 20 words on all ten rows, without the pepper. **How many safes open?**', options: [['None', 0], ['Six', 6], ['All ten', 10]], truth: Object.keys(blind.found).length } });
  const ana = table.logIn('ana', PASSWORDS.ana);
  step('Your server has the pepper. Ana types sunshine, and **Ana is in.**', ['v3-check', 'return p.inner.Check(mix(password, pepper), inner)'], { thief: undefined, loot: false, open: {}, count: undefined, held: undefined, panel: { kind: 'server', v: 3, running: ana.hashes, waiting: 0 }, server: { act: .9, tag: ana.ok ? ['Welcome, Ana', 'plain'] : undefined }, once: { hot: ['ana'], ping: { k: 'p2', user: 'ana', ok: ana.ok } } }, { sound: 'yes' });
  step('But if the pepper lay in the same backup, **everything is as it was in v2:** six safes open.', ['v3-check', 'pepper, there := p.peppers[number]'], { thief: { act: .9 }, loot: 'backup', server: rest, pepper: 'thief', open: seeing.found, count: seeing.hashes, panel: list(seeing.steps, seeing.hashes), once: burst(seeing.steps, 0, seeing.hashes, 'g2', .02, 1100) }, { sound: 'no', key: true });
  table.newPepper(); const again = table.logIn('ana', PASSWORDS.ana);
  const marks = { ...table.marks };
  step('A pepper can be changed. Ana logs in, and **their row is made again with pepper 2.**', ['login', 'fits := t.hasher.Check(password, row)'], { thief: undefined, loot: false, server: { act: .9, tag: again.ok ? ['Welcome, Ana', 'plain'] : undefined }, pepper: 'two', open: {}, count: undefined, panel: undefined, marks, rows: rowsOf(3, marks), salts: saltsOf(3, marks), title: 'The table of users', login: again.hashes, once: { hot: ['ana'], ping: { k: 'p3', user: 'ana', ok: again.ok } } }, { key: true });
  table.drop(1);
  const ben = table.logIn('ben', PASSWORDS.ben), still = table.logIn('ana', PASSWORDS.ana), who = still.ok && ben.ok ? 'both' : still.ok ? 'ana' : 'none';
  step('**Only Ana.** The row of Ben still needs pepper 1. Keep the old one until no row asks for it.', ['v3-check', 'if !there {'], { server: { act: .5, tag: ben.ok ? undefined : ['Sorry, Ben', 'bad'] }, pepper: 'gone', locked: table.locked(), login: still.hashes, once: { hot: ['ben'], ping: { k: 'p4', user: 'ben', ok: ben.ok } } }, { sound: 'off', key: true, ask: { text: 'Ana has logged in since, Ben has not. Now pepper 1 is removed. **Who can still log in?**', options: [['Both', 'both'], ['Only Ana', 'ana'], ['Neither', 'none']], truth: who } });
  return { steps, end: { say: '<b>Slow, salted, and one secret kept elsewhere.</b> Now try to break it.', go: null } };
}
export const stories = [v0, v1, v2, v3];
