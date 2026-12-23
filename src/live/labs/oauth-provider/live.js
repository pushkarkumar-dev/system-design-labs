/* Logins all the time, for "Break it" and the missions. Eight people print their photos, and the thief copies what passes on
   the street. Every token, code and hash is made and checked by provider.js. What lies in the thief's pocket can be pressed: then
   it is used. The logins are slowed down, so that one can see them. One second of the visitor is one minute in the life of a token. */
import { PHOTOS, QUIZ, createApp, createProvider, hash, look, maker } from './provider.js';
import { scene } from './scene.js';
import { BAR, TEN, bytesOf, codeCard, face, hashCard, patternOf, rows, secretCard, states, tokenCard } from './story.js';

export const PEOPLE = ['Alice', 'Ben', 'Cem', 'Dia', 'Eli', 'Fay', 'Gus', 'Hal'];
export const KNOWN = 'https://print.example', LINKS = ['https://print.example.evil.example', 'https://evil.example', 'https://print.example/photos'], OLD = 8;   // OLD: minutes, how old the address in the history is
const MIN = 60, STAY = 9, EVERY = 3.6, FULL = 8, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), many = (n, one) => `${n} ${n === 1 ? one : one + 's'}`;
/* the ways: over the open street, and through the closed pipes */
const TO = ['app', 'left', 'window', 'right', 'login'], FRO = ['login', 'right', 'window', 'left', 'app'], IN = ['app', 'intoA', 'outA', 'login'], OUT = ['login', 'outA', 'intoA', 'app'], SHOW = ['app', 'intoB', 'outB', 'album'];
const LEGS = [['ask', 'token', 'show'], ['ask', 'code', 'swap', 'back', 'show'], ['hash', 'code', 'swap', 'back', 'show'], ['hash', 'code', 'swap', 'back', 'show']], LAST = { ask: 1, hash: 1, token: 1.6, code: 1.6, swap: 1.1, back: .9, show: .9 }, WAY = { ask: TO, hash: TO, token: FRO, code: FRO, swap: IN, back: OUT, show: SHOW };

export function createLive({ version = 3, life = 60, back = '', how = {}, random = Math.random } = {}) {
  const live = { version, life, back }, login = createProvider(version, { random, how }), secret = maker(random), people = PEOPLE.map((name, i) => ({ name, user: name.toLowerCase(), photo: i % 6, open: null, until: 0, from: 0 }));
  let now = TEN, tick = 0, next = .2, ids = 0, printed = 0, last = null, trips = [], pocket = [], notes = [], said = null, mode = null, events = [], turn = Math.floor(random() * 8);
  const bytes = new WeakMap(), seal = (t) => { if (!bytes.has(t)) bytes.set(t, face(t)); return bytes.get(t); }, T = (t, more) => ({ card: 'token', text: t.aud === PHOTOS ? 'for photos' : 'for the quiz', bytes: seal(t), ...more });
  const left = (t) => Math.max(0, Math.ceil((t.exp - now) / MIN)), owner = (user) => people.find((p) => p.user === user), start = (p, app = createApp('print-app', { random })) => ({ app, ask: app.start(PHOTOS, 'photos:read'), p }), allow = () => { login.life = live.life * MIN; };

  /* ---------- everyday life: one login after the other ---------- */
  const keep = (item) => { pocket.push({ id: ids++, born: tick, dead: false, ...item }); while (pocket.length > FULL) pocket.shift(); events.push(['soft', .12]); };
  function begin(p) { allow(); trips.push({ ...start(p), leg: 0, t: 0, id: ids++ }); }
  const open = (p, who, until) => { p.open = who; p.from = tick; p.until = until; };
  function arrive(j) {
    const kind = LEGS[version][j.leg]; j.leg++; j.t = 0; j.copied = false; if (kind === 'ask' || kind === 'hash') { j.answer = login.authorize(j.p.user, j.ask, now); if (j.answer.code) notes = [{ code: j.answer.code, hash: version > 1 ? j.ask.challenge : null }]; }
    if (kind === 'token') j.token = j.answer.token; if (kind === 'code') j.swap = j.app.back(j.answer).swap;
    if (kind === 'swap') { const r = login.exchange(j.swap, now); if (r.token) j.token = r.token; else { j.lost = true; said = { text: ['Used before', 'bad'], until: tick + 2 }; } for (const n of notes) if (n.code === j.swap.code) n.used = true; for (const c of pocket) if (c.code === j.swap.code) c.spent = true; }
    if (kind === 'show') { if (look(version, j.token, 'photos:read', now).ok) { printed++; last = j.p.photo; if (j.p.open !== 'thief') open(j.p, 'app', tick + 1.8); events.push(['step', .18]); } }
  }
  /* the thief takes something out of the pocket: a token goes to the photo API, a code to the login server */
  function use(c) { c.use = tick; events.push(['step', .3]); }
  function used(c) {
    c.use = undefined; const p = c.who; let token = c.token, why = '', harm = 'later';
    if (c.kind === 'hash') { c.dead = true; said = { text: ['Only a hash', 'plain'], until: tick + 2.4 }; mode = { kind: 'note', t: 0, text: 'A hash alone fetches nothing. **It only says:** whoever knows the secret behind me may have the token.' }; return; }
    if (c.kind === 'code') { if (!c.spent) harm = 'race'; const r = login.exchange({ code: c.code, client: 'print-app', redirect: KNOWN, verifier: '' }, now); why = r.why; token = r.token; c.dead = true; said = { text: r.token ? ['Welcome', 'bad'] : [why === 'verifier' ? 'No secret' : why === 'used' ? 'Used before' : 'Too old', 'plain'], until: tick + 2.4 }; if (token) keep({ kind: 'token', who: p, token, spent: true }); }
    const ok = !!token && look(version, token, 'photos:read', now).ok; if (token && !ok) { why = 'expired'; c.dead = true; } if (ok) open(p, 'thief', Infinity), p.token = token; finish({ harm, ok, why, who: p.name, minutes: ok ? left(token) : 0, shown: 'code', pressed: true, broken: ok ? 1 : 0 }, { kind: 'note' });
  }
  function everyday(dt) {
    now += dt * MIN; if (tick >= next && trips.length < 2) { next = tick + EVERY; let p = people[turn++ % 8]; if (trips.some((j) => j.p === p)) p = people[turn++ % 8]; begin(p); }
    for (const j of trips) { j.t += dt; const kind = LEGS[version][j.leg], q = j.t / LAST[kind]; if (!j.copied && q >= .5 && (kind === 'token' || kind === 'code' || kind === 'hash')) { j.copied = true; keep({ kind, who: j.p, token: j.answer?.token, code: j.answer?.code, hash: j.ask.challenge }); } if (q >= 1) arrive(j); } trips = trips.filter((j) => j.leg < LEGS[version].length && !j.lost);
    for (const c of pocket) { if (c.use !== undefined && tick - c.use > .7) used(c); if (c.token && now >= c.token.exp) c.dead = true; } for (const p of people) { if (p.open === 'thief' ? now >= p.token.exp : p.open && tick > p.until) p.open = null; } if (said && tick > said.until) said = null;
  }

  /* ---------- breaking it: a short film in two halves, with a question in the middle ---------- */
  const show = (m) => { trips = []; said = null; mode = { t: 0, half: 0, guess: null, ...m }; events.push(['off']); }, busy = () => !!mode && !mode.done && mode.kind === 'film', victim = () => people[Math.floor(random() * 8)];
  function finish(r, m = mode) { mode = m; mode.done = true; mode.t = 0; mode.result = r; if (mode.guess !== null && mode.guess !== undefined) { mode.right = mode.guess === mode.truth(r); events.push([mode.right ? 'yes' : 'no']); } events.push(['result', r]); }
  live.close = () => { mode = null; next = tick + .3; };
  const done = (m, ok, more = {}) => ({ harm: m.harm, ok, who: m.p.name, minutes: ok && m.token ? left(m.token) : 0, broken: ok ? 1 : 0, ...more });
  const yes = { question: 'Does the thief get into the album?', answers: [['Yes', true], ['No', false]], truth: (r) => r.ok };

  live.race = () => {
    allow(); const p = victim(), j = start(p), a = login.authorize(p.user, j.ask, now), m = { kind: 'film', harm: 'race', p, j, a, first: version > 1 ? 3.1 : 1.8 }; if (version === 0) { m.token = a.token; const r = look(0, a.token, 'photos:read', now); return show({ ...m, ...yes, second: 1.7, r: done(m, r.ok) }); }
    const swap = j.app.back(a).swap; if (version === 1) { const his = login.exchange({ ...swap, verifier: '' }, now), mine = login.exchange(swap, now); m.token = his.token; m.late = mine.why; const r = look(1, his.token, 'photos:read', now); return show({ ...m, question: 'Both have the code now. Who gets the token?', answers: [['The app', 'app'], ['The thief', 'thief'], ['Nobody', 'nobody']], truth: (x) => (x.ok ? 'thief' : 'app'), second: 3.5, r: done(m, r.ok) }); }
    /* with PKCE the thief has to show something, and the visitor chooses what */
    const wants = (shown, verifier) => () => { const got = login.exchange({ ...swap, verifier }, now); mode.token = got.token; mode.shown = shown; mode.verifier = verifier; mode.r = done(mode, !!got.token && look(version, got.token, 'photos:read', now).ok, { why: got.why, shown }); half(); }; show({ ...m, second: 2.7, choices: [['Only the code', wants('code', '')], ['The copied hash', wants('hash', j.ask.challenge)], ['A made-up secret', wants('guess', secret())]] });
  };
  live.later = () => {
    allow(); const p = victim(), j = start(p), then = now - OLD * MIN, a = login.authorize(p.user, j.ask, then), m = { kind: 'film', harm: 'later', p, j, a, first: 1.9, second: 1.9 }; let why = '';
    if (version === 0) { m.token = a.token; const r = look(0, a.token, 'photos:read', now); why = r.why; return show({ ...m, ...yes, r: done(m, r.ok, { why }) }); } const swap = j.app.back(a).swap; login.exchange(swap, then); const got = login.exchange({ ...swap, verifier: '' }, now); m.token = got.token; show({ ...m, ...yes, r: done(m, !!got.token, { why: got.why }) });
  };
  /* two that go to the door of the photo API with a real token */
  function atTheDoor(harm, app, api, scope, need) { allow(); const p = victim(), a = createApp(app, { random }), ans = login.authorize(p.user, a.start(api, scope), now), token = ans.token || login.exchange(a.back(ans).swap, now).token, got = look(version, token, need, now), m = { kind: 'film', door: true, harm, p, token, got, first: 1.2, second: .5 + got.trail.length * .65 }; show({ ...m, question: harm === 'quiz' ? 'Does the album open?' : 'Is the photo deleted?', answers: yes.answers, truth: yes.truth, r: done(m, got.ok, { why: got.why }) }); }
  live.quiz = () => atTheDoor('quiz', 'quiz-app', QUIZ, 'quiz:play', 'photos:read');
  live.delete = () => atTheDoor('delete', 'print-app', PHOTOS, 'photos:read', 'photos:delete');
  live.link = () => {
    allow(); const p = victim(), to = (address) => () => {
      const j = { app: createApp('print-app', { random, redirect: address }) }; j.ask = j.app.start(PHOTOS, 'photos:read'); const a = login.authorize(p.user, j.ask, now), m = mode, his = address.endsWith('evil.example'); m.address = address; m.a = a; m.sent = !a.why; if (m.sent && his) m.token = version ? login.exchange(j.app.back(a).swap, now).token : a.token;
      m.second = 2.3 + (m.sent && his ? 2.2 : 0); m.r = done(m, !!m.token && look(version, m.token, 'photos:read', now).ok, { why: a.why, address, sent: m.sent }); half();
    }; show({ kind: 'film', harm: 'link', p, first: 1, second: 2, choices: LINKS.map((l) => [l.replace('https://', ''), to(l)]) });
  };
  const half = () => { mode.half = 1; mode.t = 0; events.push(['step', .3]); };

  /* ---------- things in the picture, and the field for an address ---------- */
  live.can = (what) => !busy() && (what.startsWith('c:') ? pocket.some((c) => 'c:' + c.id === what && !c.dead && c.use === undefined) && !mode : what.startsWith('p:') ? !mode : false);
  live.press = (what) => { if (mode && !busy()) live.close(); if (what.startsWith('c:')) { const c = pocket.find((x) => 'c:' + x.id === what); if (c && !c.dead && c.use === undefined) use(c); } else if (what.startsWith('p:')) { const p = people.find((x) => 'p:' + x.name === what); if (p && !trips.some((j) => j.p === p)) { if (trips.length > 1) trips.shift(); begin(p); next = tick + EVERY; } } };
  live.changed = (id) => { if (id !== 'back' || busy()) return; const s = live.back.trim().replace(/[^\x21-\x7e]/g, '').slice(0, 40); if (!s) { if (mode?.kind === 'typed') live.close(); return; } const address = /^http/.test(s) ? s : 'https://' + s, j = createApp('print-app', { random, redirect: address }), a = login.authorize('alice', j.start(PHOTOS, 'photos:read'), now); mode = { kind: 'typed', t: 0, address, sent: !a.why }; };

  live.tick = (dt) => {
    tick += dt; const m = mode; if (m) m.t += dt; if (!m) return everyday(dt); if (m.kind === 'note') { everyday(dt); if (mode === m && m.t > 6) mode = null; return; } if (m.kind === 'typed') { if (m.t > 14) live.close(); return; }
    if (m.done) { if (m.t > STAY) live.close(); return; } if (!m.half) { if (m.t > m.first && !m.waits && !m.choices) half(); return; } if (m.t < m.second) return; if (m.token && m.r.ok && m.harm !== 'delete' && m.harm !== 'quiz') { keep({ kind: 'token', who: m.p, token: m.token, spent: true }); m.p.token = m.token; open(m.p, 'thief', Infinity); } finish(m.r);
  };
  live.events = () => { const l = events; events = []; return l; };
  Object.defineProperties(live, { busy: { get: busy }, now: { get: () => now }, mode: { get: () => mode }, pocket: { get: () => pocket }, people: { get: () => people }, trips: { get: () => trips }, login: { get: () => login } });
  const inside = () => new Set([...pocket.filter((c) => c.token && !c.dead).map((c) => c.who), ...people.filter((p) => p.open === 'thief')]).size;
  live.meters = () => [[String(printed), false], [String(pocket.length), false], [`${inside()} of 8`, inside() > 0]];

  /* ---------- the picture ---------- */
  const albums = () => ({ name: 'The photo API: eight albums', people: people.map((p) => ({ name: p.name, photo: p.photo, open: p.open, left: p.open === 'thief' ? clamp((p.token.exp - now) / (live.life * MIN)) : 0, press: busy() || mode ? undefined : 'p:' + p.name })) });
  const lying = (c, more) => (c.kind === 'token' ? T(c.token, { hot: true, ...more }) : c.kind === 'code' ? codeCard(c.code, more) : hashCard(c.hash, more));
  live.view = (picture) => {
    const { narrow } = picture, m = mode; if (m?.kind === 'film') return (m.door ? door(m) : film(m, narrow))(picture); if (m?.kind === 'typed') return scene({ app: {}, login: { act: .5 }, thief: {}, window: { bar: [['login.example/authorize?redirect_uri=', null], [m.address.replace('https://', ''), m.sent ? 'plain' : 'hot']] }, desk: { k: 't' + m.address, name: 'The login server compares', lines: [KNOWN, m.address], names: ['the address of the print app', 'your address'], whole: how.whole, upto: 99, fit: m.sent } })(picture);
    const [cols, max] = narrow ? [3, 6] : [4, 8], mine = pocket.slice(-max), cards = mine.map((c, i) => { const slot = `pocket:${i}/${cols}x2`, fly = (tick - c.born) / .5, away = c.use === undefined ? 0 : (tick - c.use) / .7, path = away ? [slot, ...(c.kind === 'token' ? ['beside'] : ['far', 'login'])] : fly < 1 ? [c.spent ? 'far' : 'window', slot] : undefined; return { k: 'c' + c.id, ...lying(c, { dead: c.dead || (c.spent && c.kind === 'code'), press: c.dead || c.use !== undefined || mode ? undefined : 'c:' + c.id, left: c.kind === 'token' && !c.dead ? clamp((c.token.exp - now) / (live.life * MIN)) : undefined }), at: slot, path, p: away ? clamp(away) : clamp(fly) }; });
    let bar = [['login.example', null]], name = 'The browser'; for (const j of trips) { const kind = LEGS[version][j.leg], q = clamp(j.t / LAST[kind]), k = `j${j.id}:${j.leg}`, on = { path: WAY[kind], p: q }; if (kind === 'ask') cards.push({ k, card: 'ask', ...on }); if (kind === 'hash') cards.push({ k, ...hashCard(j.ask.challenge), ...on }); if (kind === 'code' || kind === 'swap') cards.push({ k, ...codeCard((j.answer || j.swap).code), ...on }); if (kind === 'token' || kind === 'back' || kind === 'show') cards.push({ k, ...T(kind === 'token' ? j.answer.token : j.token), ...on }); if (j.leg < 2) { name = `${j.p.name}'s browser`; bar = kind === 'ask' ? BAR.ask() : kind === 'hash' ? BAR.hash(j.ask.challenge) : kind === 'token' ? BAR.token(j.answer.token) : BAR.code(j.answer.code); } }
    const newest = trips.at(-1), own = version > 1; if (own && newest) cards.push({ k: 's' + newest.id, ...secretCard(newest.app.verifier), at: 'keep:0/2' }, { k: 'h' + newest.id, ...hashCard(newest.ask.challenge), at: 'keep:1/2' }); if (!own && last !== null) cards.push({ k: 'print' + printed, card: 'photo', photo: last, at: 'prints:0/1' });
    if (version) notes.forEach((n) => { cards.push({ k: 'n' + n.code.slice(0, 9), ...codeCard(n.code, { dead: !!n.used }), at: own ? 'notes:0/2' : 'notes:0/1' }); if (n.hash) cards.push({ k: 'm' + n.hash.slice(0, 9), ...hashCard(n.hash), at: 'notes:1/2' }); });
    return scene({ app: { act: trips.length ? .5 : .1 }, login: { act: trips.length ? .5 : .1, tag: said?.text }, thief: { act: .3 }, window: { bar, name }, pipes: version ? ['login', 'album'] : ['album'], prints: !own, keep: own, notes: version > 0, pocket: { slots: [cols, 2], hot: inside() > 0 }, album: albums(), cards })(picture);
  };
  /* one move of a film: from second a to b along the way. Before it there is nothing, afterwards the card stays (or goes) */
  function film(m, narrow) {
    const t = m.done ? 99 : m.t, one = !m.half && !m.done, bad = 'thief', cards = [], move = (k, card, path, a, b, after = true) => { if (t < a || (t > b && !after)) return; cards.push({ k, ...card, path, p: clamp((t - a) / (b - a)), at: path.at(-1) }); }, rest = (k, card, at) => cards.push({ k, ...card, at });
    const s = { app: { act: .4 }, login: { act: .4 }, thief: { act: one ? .3 : 1 }, pipes: version ? ['login', 'album'] : ['album'], pocket: { slots: version > 1 && m.harm === 'race' ? [2, 1] : [1, 1] }, album: { name: `The photo API: ${m.p.name}'s album` }, window: { name: `${m.p.name}'s browser` }, prints: version < 2 || m.harm !== 'race', cards }, opens = (at) => { if (m.r.ok && t > at) { s.album.open = bad; s.pocket.hot = true; } };
    const token = m.token && T(m.token, { hot: true });
    if (m.harm === 'link') {
      s.window.bar = one ? null : [['login.example/authorize?redirect_uri=', null], [m.address.replace('https://', ''), 'hot']]; if (one) return scene(s); const his = m.token, late = 2.3; if (!his || t < late) { const n = Math.max(KNOWN.length, m.address.length); s.desk = { k: 'link', name: 'The login server compares', lines: [KNOWN, m.address], names: ['the address of the print app', 'the address in the link'], whole: how.whole, upto: Math.floor(clamp((t - .3) / 1.3) * n), fit: t > 1.7 ? m.sent : undefined }; delete s.pocket; delete s.album; delete s.prints; delete s.notes; s.pipes = s.pipes.filter((p) => p !== 'album'); if (m.sent && t > 1.7) s.login.tag = ['Fine', his ? 'bad' : 'plain']; return scene(s); }
      s.login.tag = ['Fine', 'bad']; s.window.bar = m.a.code ? [['print.example.evil.example?code=', null], [m.a.code, 'hot']] : [['print.example.evil.example#access_token=', null], ['…', 'hot']]; if (m.a.code) move('code', codeCard(m.a.code, { dead: t > late + 1.4 }), ['login', 'right', 'window', 'pocket:0/1'], late, late + .9, false); move('t', token, m.a.code ? ['login', 'far', 'beside'] : ['login', 'right', 'window', 'beside'], late + (m.a.code ? 1.0 : .1), late + 1.7); opens(late + 1.8); return scene(s);
    }
    const race = m.harm === 'race', what = version ? codeCard(m.a.code) : T(m.a.token), stolen = version ? codeCard(m.a.code) : T(m.a.token, { hot: true }); s.window.bar = version ? BAR.code(m.a.code) : BAR.token(m.a.token);
    if (!race) { s.window.name = `The history of ${m.p.name}'s browser`; s.app.act = 0; s.window.wait = .2; }
    if (race && version > 1) {
      const h = m.j.ask.challenge, H = hashCard(h), S = secretCard(m.j.app.verifier); s.keep = true; delete s.prints; rest('own', S, 'keep:0/2'); rest('ownh', H, 'keep:1/2'); if (one && t < 1.35) s.window.bar = BAR.hash(h); if (one) { move('h', H, TO, 0, 1.2, false); move('ph', H, ['window', 'pocket:0/2'], .6, 1.1); move('code', what, FRO, 1.35, 2.9); move('pc', what, ['window', 'pocket:1/2'], 2.1, 2.7); return scene(s); }
      rest('code', what, 'app'); if (m.shown !== 'hash') rest('ph', H, 'pocket:0/2'); const shown = m.shown === 'hash' ? H : m.shown === 'guess' ? secretCard(m.verifier, { sub: 'made up', hot: true }) : null, from = m.shown === 'hash' ? 'pocket:0/2' : 'thief'; move('pc', { ...what, dead: !m.r.ok ? undefined : t > .8 }, ['pocket:1/2', 'far', 'login2'], 0, .8, !m.r.ok || t < 1); if (shown) move('shown', shown, [m.shown === 'hash' ? from : 'pocket:0/2', 'far', 'login1'], .1, .9);
      if (m.r.ok) { s.login.tag = t > .8 ? ['No secret, no check', 'bad'] : undefined; move('t', token, ['login', 'far', 'beside'], 1.1, 2.0); opens(2.1); return scene(s); }
      if (t > .8) { s.desk = { k: 'pkce', name: 'The login server compares', left: { name: 'the hash from before', bytes: patternOf(h) }, right: { name: m.shown === 'code' ? 'the hash of nothing' : 'the hash of what is shown', bytes: bytesOf(m.verifier) }, fit: t > 1.4 ? false : undefined }; } if (t > 1.4) s.login.tag = ['Wrong secret', 'bad']; return scene(s);
    }
    if (one) { if (race) move('main', what, ['login', 'right', 'window'], 0, .9); move('copy', stolen, ['window', 'pocket:0/1'], race ? 1.0 : .8, race ? 1.6 : 1.4); return scene(s); }
    if (race) move('main', { ...what, dead: version === 1 && t > 2.2 }, version ? (t < .9 ? ['window', 'left', 'app'] : t < 2.2 ? IN : OUT) : ['window', 'left', 'app'], t < .9 || !version ? 0 : t < 2.2 ? 1.0 : 2.3, t < .9 || !version ? .8 : t < 2.2 ? 2.1 : 3.3);
    if (!version) { move('copy', { ...stolen, dead: !m.r.ok && t > .8 }, ['pocket:0/1', 'beside'], 0, .6); opens(.7); return scene(s); }
    move('copy', { ...stolen, dead: !m.r.ok && t > .8 }, m.r.ok ? ['pocket:0/1', 'far', 'login'] : ['pocket:0/1', 'far'], 0, .7, !m.r.ok); if (m.r.ok) { move('t', token, ['login', 'far', 'beside'], .8, 1.7); opens(1.8); if (t > 2.2) s.login.tag = ['Used before', 'bad']; } else if (t > .8) s.login.tag = [m.r.why === 'verifier' ? 'No secret' : 'Used before', 'plain']; return scene(s);
  }
  /* the quiz, or a photo that shall go away: what the photo API reads on the token */
  function door(m) {
    const quiz = m.harm === 'quiz', seen = m.done ? 9 : m.half ? Math.floor(m.t / .65) : 0, trail = m.got.trail.slice(0, seen), all = seen >= m.got.trail.length, order = states(version).map(([id]) => id), bad = all && !m.r.ok ? { [m.got.why === 'audience' ? 'aud' : 'scope']: { hurt: true } } : { [quiz ? 'aud' : 'scope']: { focus: !m.half && !m.done, hurt: all } }, who = { act: .6, tag: quiz ? undefined : ['Delete one', 'bad'], hot: all && m.r.ok ? .7 : 0 };
    return scene({ [quiz ? 'quiz' : 'app']: who, album: { name: `The photo API: ${m.p.name}'s album`, open: all && m.r.ok ? (quiz ? 'thief' : 'app') : null, gone: !quiz && all && m.r.ok ? 1 : undefined }, door: { name: quiz ? 'The token of the quiz' : 'The token of the print app', rows: rows(m.token, bad), bytes: seal(m.token), checks: states(version, trail, m.half && !all ? order[seen] : null), k: m.harm, fit: all ? m.r.ok : undefined } });
  }

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const m = mode, is = (text, acts = []) => ({ text, acts }), tries = (v) => (v.go !== undefined && v.go !== null && !task ? [[`Try v${v.go}`, () => to(v.go)]] : []);
    if (m?.done) { const v = verdict(m.result, version); return { text: (m.right === undefined ? '' : m.right ? '**Right.** ' : '**Not this time.** ') + v.text, bad: v.bad, acts: tries(v) }; }
    if (m?.kind === 'note') return is(m.text); if (m?.kind === 'typed') return is(m.sent ? (m.address === KNOWN ? 'Every letter is the same. **To this address** the login server sends the answer.' : '**The login server is content,** although this is another address.') : `**No answer goes there.** ${m.address.startsWith(KNOWN) ? 'The beginning is right, but the whole address has to be.' : 'The first letter that is different is enough.'}`);
    if (m?.kind === 'film') {
      const text = STORY[m.harm](m, version); if (m.half) return is(text[1]); if (m.choices && m.t > Math.min(m.first, 1.4)) return { text: text[0], ask: guessing, acts: m.choices }; if (m.choices || !guessing || m.guess !== null) { m.waits = false; return is(text[0]); }
      m.waits = true; if (m.t < m.first) return is(text[0]); return { text: `${text[0]} **${m.question}**`, ask: true, acts: m.answers.map(([w, v]) => [w, () => { m.guess = v; m.waits = false; }]) };
    }
    const n = inside(); if (n > 5 && version === 0) return { text: `**The thief can open ${n} of 8 albums,** and only has to look. Press a token in the pocket.`, bad: true, acts: [] };
    return is(['Every login leaves a token in the address, and the thief copies it. **Press one in the pocket.**', 'Only codes pass on the street, and each one works once. **Press a new one in the pocket,** and be faster than the app.', 'A hash and a code pass on the street, the secret never does. **Press a copy in the pocket.**', 'The street is safe, and the photo API reads every token. **Press a copy in the pocket,** or try the attacks.'][version]);
  };
  return live;
}
const STORY = {
  race: (m, v) => (v === 0 ? [`${m.p.name} logs in, and the token passes on the street. The thief has a copy.`, 'The thief shows the copy to the photo API.'] : v === 1 ? [`${m.p.name} logs in. The code passes on the street, and the thief copies it.`, 'The thief sends the code at once, and the app a moment later.'] : [`The thief has the code and the hash of ${m.p.name}'s login. The login server asks for the secret. **What can the thief show?**`, m.shown === 'code' ? 'The thief sends the code, and no secret.' : 'The login server makes a hash of it, and compares.']),
  later: (m, v) => [`The address of ${m.p.name}'s last login stands in the history. It is ${OLD} minutes old.`, v ? 'The thief sends the old code to the login server.' : 'The thief shows the old token to the photo API.'],
  quiz: (m) => [`${m.p.name} plays a quiz, and the quiz has a token. Now it knocks at the photo API.`, 'The photo API looks at the token.'],
  delete: () => ['The print app may read the photos. Now it wants to delete one.', 'The photo API looks at the token.'],
  link: (m) => [`The thief sends ${m.p.name} a login link, and wants the answer. **Which address goes into the link?**`, 'The login server compares the address with the one it knows.'],
};

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => (r.harm === 'delete' ? [r.ok ? 'gone' : 'out', r.ok, r.ok ? 'The photo is gone' : 'The app is sent away'] : r.harm === 'quiz' ? [r.ok ? 'in' : 'out', r.ok, r.ok ? 'The album is open for the quiz' : 'The quiz is sent away'] : [r.ok ? `${r.minutes} min` : 'out', r.ok, r.ok ? `The thief is in for ${many(r.minutes, 'minute')}` : 'The thief is sent away']);

/* what came out, in words: { text, bad, go: a better version } */
export function verdict(r, version) {
  const on = (text, go) => ({ text, bad: true, go }), off = (text) => ({ text }), min = many(r.minutes, 'minute');
  if (r.harm === 'race') return r.ok ? (version === 0 ? on(`**In, for ${min}.** A copy of the token is as good as the real one, and it passed on the street.`, 1) : version === 1 ? on(`**In, for ${min}.** A code works once, and the thief was first. The app hears: used before.`, 2) : on(`**In, for ${min}.** The thief sent no secret at all, and nobody minded.`, null)) : off({ code: '**Sent away.** The thief has the code, but not the secret. The app will get its token.', hash: '**Sent away.** The server makes a hash of what it is shown, and the hash of a hash is another pattern.', guess: '**Sent away.** The hash of a made-up secret is another pattern. Nobody guesses 32 random bytes.' }[r.shown]);
  if (r.harm === 'later') return r.ok ? on(version === 0 ? `**In, for ${r.minutes} more minutes.** The token was still in the address, and it works until it ends.` : `**In, for ${r.minutes} more minutes.** This code should not work any more.`, version === 0 ? 1 : null) : off(r.why === 'expired' ? '**Sent away.** This token has ended. A short life helps, a little.' : r.why === 'verifier' ? '**Sent away.** The code is old, and the thief does not know the secret behind it.' : r.why === 'used' ? '**Sent away.** The app has used this code before, and a code works only once.' : '**Sent away.** This code is too old. It ends after ten minutes.');
  if (r.harm === 'quiz') return r.ok ? on(`**${r.who}'s album is open for the quiz.** The seal is real, and nobody has read for whom the token is.`, 3) : off('**Sent away.** On the token stands quiz.example, and the photo API reads that now.');
  if (r.harm === 'delete') return r.ok ? on('**The photo is gone.** On the token stands photos:read, but nobody has looked at that line.', 3) : off('**Sent away.** The token may read. To delete, it would need photos:delete.');
  return r.ok ? on(`**The code went to the thief, who is in for ${min}.** The secret does not help here, because the thief made the link.`, null) : off(r.sent ? '**The answer goes to the print app itself.** This page belongs to it, so the thief gets nothing.' : `**No answer goes there.** The login server knows one address of this app, and ${r.address === LINKS[0] ? 'a good beginning is not enough' : 'compares every letter'}.`);
}
