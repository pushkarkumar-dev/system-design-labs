/* Logins all the time, for "Break it" and the missions. Ten people sign in at a little shop, and a thief can copy the table
   of users at any moment. Every login, every try and every waiting place is worked out by vault.js. */
import { scene } from './scene.js';
import { CARD, CROWD, MEM, PASSWORDS, PLACES, USERS, crack, createTable, crowd, name, row, salt, short, size } from './vault.js';

const STAY = 9, EVERY = 1.7, COPY = 1.6, GRIND = 5.5, FLY = .45, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

export function createLive({ version = 3, places = PLACES, how = {}, random = Math.random } = {}) {
  const live = { version, places }, table = createTable(version, { how }); if (version === 3) table.newPepper();
  let tick = 0, next = .3, logins = 0, ids = 0, mode = null, events = [], who = null, turn = Math.floor(random() * 10);
  /* ---------- everyday life: one login after the other ---------- */
  function logIn(user) { const r = table.logIn(user, PASSWORDS[user]); logins += r.ok ? 1 : 0; who = { user, at: tick, id: ids++, ...r }; events.push([r.ok ? 'step' : 'no', .15]); }
  function everyday() { if (tick >= next) { next = tick + EVERY; logIn(USERS[turn++ % 10]); } if (who && tick - who.at > 1.4) who = null; }

  /* ---------- breaking it ---------- */
  const show = (m) => { who = null; mode = { t: 0, half: 0, guess: null, first: 1.2, second: 2.5, id: ids++, ...m }; events.push(['off']); }, busy = () => !!mode && !mode.done && mode.kind === 'film';
  function finish() { const m = mode; m.done = true; m.t = 0; if (m.guess !== null) { m.right = m.guess === m.truth; events.push([m.right ? 'yes' : 'no']); } events.push(['result', m.r]); }
  const nothing = (harm) => { show({ kind: 'none', harm, done: true, r: { harm, none: true, broken: 0 } }); events.push(['result', mode.r]); };
  live.close = () => { mode = null; next = tick + .3; };
  function theft(harm, pepper) {
    const c = crack(version, { pepper }), n = Object.keys(c.found).length, both = harm === 'both' && version === 3;
    const ask = both ? { question: 'Now the thief has the pepper too. Which passwords fall?', answers: [['None', 'none'], ['The popular ones', 'popular'], ['All ten', 'all']], truth: n === 0 ? 'none' : n === 10 ? 'all' : 'popular' } : { question: 'How many of the ten safes will open?', answers: [['None', 0], ['Six', 6], ['All ten', 10]], truth: n };
    show({ kind: 'film', harm, pepper, c, first: COPY, second: GRIND + FLY, ...ask, r: { harm, found: n, hashes: c.hashes, broken: n } });
  }
  live.steal = () => theft('steal', false);
  live.both = () => (version === 3 ? theft('both', true) : nothing('both'));
  live.rush = () => {
    const c = crowd(version, { how, places: live.places });
    show({ kind: 'film', harm: 'rush', c, second: 2.6, question: `${CROWD} people log in at the same moment. What happens to your server?`, answers: [['It holds', false], ['It falls over', true]], truth: c.falls, r: { harm: 'rush', ...c, broken: c.falls ? 1 : 0 } });
  };
  live.names = () => {
    const real = table.logIn('ana', 'not the password'), nobody = table.logIn('zoe', 'anything'), leak = real.hashes !== nobody.hashes;
    show({ kind: 'film', harm: 'names', bars: [['ana', real.hashes], ['zoe', nobody.hashes]], second: 2.8, question: 'Ana has an account, Zoe has none. Can the thief tell from the work?', answers: [['Yes', true], ['No', false]], truth: leak, r: { harm: 'names', leak, broken: leak ? 1 : 0 } });
  };
  live.retire = () => {
    if (version < 3) return nothing('retire');
    const out = USERS.filter((u) => table.marks[u] === 1);
    show({ kind: 'film', harm: 'retire', second: 2, question: 'You remove the old pepper now. Who can not log in any more?', answers: [['Nobody', 'none'], ['Some', 'some'], ['All ten', 'all']], truth: out.length === 0 ? 'none' : out.length === 10 ? 'all' : 'some', r: { harm: 'retire', locked: out.length, broken: out.length } });
  };
  const half = () => { mode.half = 1; mode.t = 0; events.push(['step', .3]); if (mode.harm === 'retire') table.drop(1); };

  /* ---------- things in the picture: press a safe, and its user logs in ---------- */
  live.can = (what) => !busy() && what.startsWith('u:');
  live.press = (what) => { if (mode && !busy()) live.close(); logIn(what.slice(2)); next = tick + EVERY; };
  live.changed = () => {};

  live.tick = (dt) => {
    tick += dt; const m = mode; if (!m) return everyday(); m.t += dt;
    if (m.done) { if (m.t > STAY) { if (m.harm === 'retire' && version === 3) table.peppers.push(1); live.close(); } return; }
    if (!m.half) { if (m.t > m.first && !m.waits) half(); return; }
    if (m.c?.steps) { const before = m.n || 0; m.n = reached(m, m.t); const open = Object.keys(openNow(m)).length; if (open > (m.seen || 0)) events.push(['hit']); m.seen = open; if (m.n > before && Math.floor(m.t / .6) !== Math.floor((m.t - dt) / .6)) events.push(['soft', .2]); }
    if (m.t > m.second) finish();
  };
  live.events = () => { const l = events; events = []; return l; };
  Object.defineProperties(live, { busy: { get: busy }, mode: { get: () => mode }, table: { get: () => table } });
  /* a theft takes the same seconds, whatever the number of hashes: how far he has come at second t. A safe opens when the
     light of its hash has arrived */
  const reached = (m, t) => Math.floor(clamp(t / GRIND) * m.c.steps.length);
  const openNow = (m) => (m.half ? Object.fromEntries(m.c.steps.slice(0, m.done ? m.c.steps.length : reached(m, m.t - FLY)).flatMap((s) => s.hit.map((u) => [u, s.word]))) : {});
  const opened = () => (mode?.c?.steps ? Object.keys(openNow(mode)).length : 0);
  const rush = () => mode?.harm === 'rush' && (mode.half || mode.done);
  const memory = () => (rush() ? mode.c.memory : who ? MEM[version] : 0);
  live.meters = () => [[String(logins), false], [`${opened()} of 10`, opened() > 0], [size(memory()), rush() && mode.c.falls]];

  /* ---------- the picture ---------- */
  live.view = (room) => {
    const m = mode, marks = version === 3 ? { ...table.marks } : undefined, locked = table.locked();
    const s = {
      quick: true, press: true, marks, locked, title: 'The table of users', login: createTable(version).logIn('ana', PASSWORDS.ana).hashes,
      rows: Object.fromEntries(USERS.map((u) => [u, short(row(version, u, table.marks[u]))])), salts: version ? Object.fromEntries(USERS.map((u) => [u, salt(row(version, u, table.marks[u]))])) : undefined,
      server: { act: who ? .9 : .2, tag: who ? [who.ok ? `Welcome, ${name(who.user)}` : `Sorry, ${name(who.user)}`, who.ok ? 'plain' : 'bad'] : undefined },
      panel: { kind: 'server', v: version, k: who?.id, running: who ? Math.min(who.hashes, 1) : 0, waiting: 0 }, hot: who ? [who.user] : [], ping: who ? { k: `w${who.id}`, user: who.user, ok: who.ok } : undefined, pepper: version === 3 ? 'two' : undefined,
    };
    if (!m || m.kind === 'none') return scene(s)(room);
    Object.assign(s, { server: { act: .4 }, hot: [], ping: undefined });
    if (m.harm === 'steal' || m.harm === 'both') {
      const n = m.done ? m.c.steps.length : m.half ? reached(m, m.t) : 0, open = openNow(m), shown = m.done ? n : m.half ? reached(m, m.t - FLY) : 0, words = new Set(m.c.steps.slice(0, n).map((x) => x.word));
      Object.assign(s, {
        thief: { act: .9 }, loot: `copy${m.id}`, title: 'The stolen table', open, count: m.half || m.done ? n : undefined, locked: [], pepper: version === 3 ? (m.pepper ? 'thief' : 'two') : undefined,
        panel: n ? { kind: 'list', to: words.size, hit: [...new Set(m.c.steps.slice(0, shown).filter((x) => x.hit.length).map((x) => x.word))], live: !m.done, pending: !m.done } : undefined,
        held: m.done ? { users: USERS.filter((u) => !m.c.found[u]), k: `h${m.id}`, wait: 0 } : undefined,
      });
      if (n) {
        const last = m.c.steps[n - 1]; s.guess = { k: `g${m.id}`, words: [last.word], spin: !m.done }; s.hot = !m.done && last.to.length === 1 ? last.to : [];
        if (!m.done) { const at = Math.floor(m.t / .25) * .25, lot = m.c.steps.slice(reached(m, at - .25), reached(m, at)).slice(-12); s.lights = { k: `l${m.id}:${at}`, list: lot.flatMap((x, i) => x.to.map((u) => [u, x.hit.includes(u), i * 250 / lot.length])) }; }
      }
    } else if (m.harm === 'rush') {
      const go = rush(); s.panel = { kind: 'server', v: version, k: `${m.id}${go ? 'go' : ''}`, running: go ? m.c.running : 0, waiting: go ? m.c.waiting : 0, fell: go && m.c.falls && (m.done || m.t > 1.3) };
      s.server = { act: .9, off: s.panel.fell, tag: s.panel.fell ? ['Out of memory', 'bad'] : [`${CROWD} logins`, 'plain'] };
      if (go && !m.done && !s.panel.fell) { const at = Math.floor(m.t / .4); s.lights = { k: `r${m.id}:${at}`, from: 'server', list: USERS.map((u, i) => [u, false, i * 30]) }; }
    } else if (m.harm === 'names') {
      s.thief = { act: .9 }; if (room.narrow) s.server = undefined; if (m.half || m.done) s.panel = { kind: 'names', k: m.id, bars: m.bars, bad: m.r.leak && (m.done || m.t > 1.6) };
    } else if (m.harm === 'retire') {
      const gone = m.half || m.done; s.pepper = gone ? 'gone' : 'two'; s.locked = gone ? table.locked() : [];
    }
    return scene(s)(room);
  };

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const m = mode, is = (text) => ({ text, acts: [] }), tries = (v) => (v !== undefined && !task ? [[`Try v${v}`, () => to(v)]] : []);
    if (m?.done) { const v = verdict(m.r, version); return { text: (m.right === undefined ? '' : m.right ? '**Right.** ' : '**Not this time.** ') + v.text, bad: v.bad, acts: tries(v.go) }; }
    if (m) {
      const text = STORY[m.harm](m, version); if (m.half) return is(text[1]); if (!guessing || m.guess !== null) { m.waits = false; return is(text[0]); }
      m.waits = true; if (m.t < m.first) return is(text[0]); return { text: `${text[0]} **${m.question}**`, ask: true, acts: m.answers.map(([w, v]) => [w, () => { m.guess = v; m.waits = false; }]) };
    }
    return is(['Each login costs your server one fast hash. **Break something,** or press a safe to log its user in.', 'Each login costs one slow hash with a salt. **Break something,** or press a safe to log its user in.', 'Each login fills 64 MB for a moment. **Break something,** or press a safe to log its user in.', 'A login moves an old row to pepper 2. Watch the chips change, or **break something.**'][version]);
  };
  return live;
}
const STORY = {
  steal: () => ['The thief copies the table of users, and has 20 popular passwords to try.', `Each word is hashed and compared, on a graphics card with ${size(CARD)}.`],
  both: () => ['The backup that the thief copied holds the pepper too.', 'With the pepper, the thief tries the 20 words again.'],
  rush: (m, v) => [`Nine o'clock, and ${CROWD} people log in at once. Each try needs ${size(MEM[v])} of memory.`, v > 1 ? `The server runs ${m.c.running} hashes at the same moment.` : 'The server runs all of them at once.'],
  names: () => ['The thief asks your login about two names, with a wrong password.', 'The thief watches how much the server has to work before it says no.'],
  retire: () => ['The new pepper is in use. You want to remove pepper 1.', 'Pepper 1 is gone. Each row asks for the pepper that made it.'],
};

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => {
  if (r.none) return ['none', false, 'This version has no pepper'];
  if (r.harm === 'rush') return [r.falls ? 'falls' : 'holds', r.falls, r.falls ? 'The server ran out of memory' : 'The server holds'];
  if (r.harm === 'names') return [r.leak ? 'told' : 'same', r.leak, r.leak ? 'The thief knows who has an account' : 'Both names cost the same work'];
  if (r.harm === 'retire') return [String(r.locked), r.locked > 0, `${r.locked} of 10 users can not log in`];
  return [String(r.found), r.found > 0, `${r.found} of 10 passwords found`];
};

/* what came out, in words: { text, bad, go: a better version } */
export function verdict(r, version) {
  const on = (text, go) => ({ text, bad: true, go }), off = (text) => ({ text });
  if (r.none) return off('**There is no pepper in this version.** Only v3 has one.');
  if (r.harm === 'steal' || r.harm === 'both') {
    if (!r.found) return off(`**No safe opened.** Without the pepper, no guess can be checked. ${r.hashes} hashes were for nothing.`);
    if (version === 0) return on(`**${r.found} of 10 passwords found** with only ${r.hashes} hashes. One guess serves every user.`, 1);
    if (version === 1) return on(`**${r.found} of 10 found.** The salt cost the thief ${r.hashes} hashes, but a popular word is still found.`, 2);
    if (version === 2) return on(`**${r.found} of 10 found.** Each of the ${r.hashes} tries filled ${size(MEM[2])}, and the popular words still fell.`, 3);
    return on(`**${r.found} of 10 found.** Once the pepper is stolen too, v3 is only v2. Keep the pepper apart from the table.`);
  }
  if (r.harm === 'rush') return r.falls ? on(`**The server fell over.** ${r.running} hashes at once need ${size(r.memory)}, and it has less.`) : off(version < 2 ? `**It holds.** All ${r.running} together need only ${size(r.memory)}. That is also why the thief has it easy.` : `**It holds.** ${r.running} run, ${r.waiting} wait their turn, and ${size(r.memory)} are in use.`);
  if (r.harm === 'names') return r.leak ? on('**The thief can tell.** An unknown name costs no hash, so the answer is quick. That shows who has an account.') : off('**The thief can not tell.** For an unknown name the server hashes against a row that nothing fits.');
  return r.locked ? on(`**${r.locked} of 10 can not log in.** Their rows still ask for pepper 1. Wait until no row does.`) : off('**Nobody is locked out.** Every row had already moved to the new pepper.');
}
