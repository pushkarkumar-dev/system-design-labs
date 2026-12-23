/* The shop under traffic, for "Break it" and the missions. 24 people click, and every click shows a letter. One second of
   the visitor is one minute of the shop. The letters are real tokens, and every answer of the shop is a check of token.js.
   How many letters the login server manages, and what a question costs it, are settings of this simulation. */
import { WAX, bounce, scene } from './scene.js';
import { SECRET, TEN, clock, rows, states } from './story.js';
import { b64, createLogin, createShop, hmac, open, pair, pem, sha256, write } from './token.js';

export const PEOPLE = 'Ana Ben Cem Dia Eli Fay Gus Hal Ida Jon Kim Leo Mia Ned Ola Pia Quin Ray Sue Tom Uma Vic Wes Zoe'.split(' ');
export const LOGINS = 8, QUESTION = .5, NAMES = 1000;                    // letters a minute, seconds of work for one question, false names
const MIN = 60, SECRETS = { a: SECRET, b: 'three places get this new secret', c: 'and this is the third one we had' }, NEXT = { a: 'b', b: 'c', c: 'a' };
const WRITE = 1.5, LOOK = .7, STAY = 9, FLOOD = 2.8;                      // seconds of the visitor: he writes, one check, the result stays, 1,000 names
const many = (n, one, more = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`, big = (s) => s[0].toUpperCase() + s.slice(1), bits = (a, b) => a.reduce((n, v, i) => { for (let x = v ^ b[i]; x; x &= x - 1) n++; return n; }, 0);
/* the four things to do when a key changes, in no good order */
const STEPS = { down: 'Take the old key down', seal: 'Seal with the new key', hang: 'Hang up the new key', wait: 'Wait for the old letters' };

/* how: which line a mission took out (see createShop) */
export function createLive({ version = 3, life = 15, me = '', how = {}, random = Math.random } = {}) {
  const live = { version, life, me }, login = createLogin(), people = PEOPLE.map((name, i) => ({ name, token: null, exp: 0, first: (i * 7 % 24) / 24 * .85 })), place = { a: 0 }; login.publish('a'); login.signWith('a');
  const newShop = () => createShop(version, { secret: SECRETS[login.kid], key: pair(login.kid), fetch: () => login.list, how });
  let now = TEN, tick = 0, shop = newShop(), line = [...people], job = null, room = 1, backlog = 0, next = TEN, turn = 0, ids = 0;     // the clocks, the shop, the work of the login server, who clicks next
  let mode = null, loot = null, lights = [], sealed = [], thrown = new Set(), events = [];                                          // what the picture shows, the letter of the thief, clicks on their way
  const claims = (sub, more) => ({ sub, role: 'user', aud: 'shop-api', exp: Math.floor(now) + Math.round(live.life * MIN), ...more }), header = () => ({ alg: version ? 'RS256' : 'HS256', kid: version === 3 ? login.kid : '' });
  const signed = (h, c, secret) => { const text = write(h, c); return `${text}.${b64(secret ? hmac(secret, text) : pair(login.kid).sign(text))}`; }, letter = (c) => signed(header(), c, version ? null : SECRETS[login.kid]);
  /* the 32 bytes in the wax, and the 32 bytes that the shop works out itself */
  const inWax = (token) => { const t = open(token); return t.header.alg === 'HS256' ? t.sig : sha256(t.text); }, own = (t) => (!version ? hmac(shop.secret, t.text) : version === 1 && t.header.alg === 'HS256' ? hmac(pem(shop.key.n), t.text) : version === 1 && t.header.alg === 'none' ? null : sha256(t.text));

  /* ---------- the login server seals one letter after the other. A real signature takes milliseconds, so it is made in pieces ---------- */
  function seal(dt, s) {
    if (backlog > 0) { backlog = Math.max(0, backlog - s); return; } room = Math.min(1, room + s * LOGINS / MIN);
    if (!job && room >= 1 && line.length) { room--; const p = line.shift(), old = p.first ? Math.round(p.first * live.life * MIN) : 0, c = claims(p.name.toLowerCase()), kid = login.kid; c.exp -= old; p.first = 0; const text = write(header(), c); job = { p, text, kid, exp: c.exp, from: now - old, work: version ? pair(kid).begin(text) : () => hmac(SECRETS[kid], text) }; }
    const sig = job?.work(Math.ceil(dt * 6000)); if (!sig) return; const { p, text, kid, exp, from } = job; job = null; Object.assign(p, { token: `${text}.${b64(sig)}`, wax: version ? sha256(text) : sig, tone: WAX[kid], kid, exp, from, out: false }); sealed.push(now); if (!mode) events.push(['soft', .1]);
  }
  const ends = (p) => { p.token = p.wax = null; line.push(p); };
  /* the shop looks at a letter. When it asks for the list, that costs the login server some time */
  function check(token) { const before = shop.questions, r = shop.check(token, now), asked = shop.questions - before; if (asked) { backlog += QUESTION * asked; if (mode?.kind !== 'flood') lights.push({ k: 'ask' + ids++, ask: true, at: tick, ms: 1500 }); } return r; }
  function click(p) { if (!p.token || p.out) return; const r = check(p.token); if (!mode?.run || !r.ok || ids % 3 === 0) lights.push({ k: 'c' + ids, who: p === loot ? 'loot' : 'p:' + p.name, bad: p === loot || !r.ok, at: tick, ms: 560 }); ids++; if (r.ok) return; if (p === loot) { loot.out = true; loot.gone = tick + 2.6; } else if (r.why === 'expired') ends(p); else { p.out = true; thrown.add(p.name); line.push(p); } }

  function step(dt, s) {
    now += s; for (const p of people) if (p.token && !p.out && now >= p.exp) ends(p); if (loot && !loot.out && now >= loot.exp) { loot.out = true; loot.gone = tick + 2.6; } if (loot?.gone < tick) loot = null;
    const change = mode && !mode.done, every = !change ? 14 : mode.kind === 'new' ? 1.5 : 10; if (next > now + 60) next = now;
    while (now >= next) { next += every; click(people[change ? turn++ % people.length : Math.floor(random() * people.length)]); if (loot && !loot.out && ids % 4 === 0) click(loot); } seal(dt, s);
  }

  /* ---------- breaking it ---------- */
  const show = (m) => { mode = { t: 0, ...m }; }, finish = (r) => { mode.done = mode.t; mode.result = r; events.push(['result', r]); }, busy = () => !!mode && !mode.done && ['thief', 'new', 'order', 'flood'].includes(mode.kind);
  live.close = () => { mode = null; };
  function attack(harm, token, name, as) { thrown.clear(); const t = open(token); show({ kind: 'thief', harm, token, t0: t, name, as, wax: inWax(token), tone: WAX[login.kid], own: own(t), got: check(token), guess: null, seen: 0 }); events.push(['off']); }
  /* the best he can do: the secret from the print service in v0, and the public key as a secret in the others */
  live.forge = () => attack('forge', signed({ alg: 'HS256', kid: version === 3 ? login.kid : '' }, claims('thief', { role: 'admin' }), version ? pem(pair(login.kid).n) : SECRETS[login.kid]), "The thief's letter", 'admin');
  live.other = () => attack('other', letter(claims('ana', { aud: 'print-api' })), "Ana's letter for the printer", 'Ana');
  live.copy = () => { const l = people.filter((p) => p.token && !p.out && p.exp - now > 90), p = l.find((q) => q.name === mode?.who) || l[Math.floor(random() * l.length)]; if (!p) { show({ kind: 'none' }); return finish({ harm: 'copy', none: true, broken: 0 }); } attack('copy', p.token, `A copy of ${p.name}'s letter`, p.name); };
  live.key = () => {
    thrown.clear(); const from = login.kid, to = NEXT[from]; if (version === 3) { place[to] = 1 - place[from]; return show({ kind: 'order', from, to, order: [], run: null }); }
    login.publish(to); login.signWith(to); login.withdraw(from); shop = newShop(); if (job) { line.unshift(job.p); job = null; } show({ kind: 'new', from, to, thief: !!loot }); next = now + 16; turn = 0; events.push(['off']);
  };
  live.names = () => { thrown.clear(); show({ kind: 'flood', sent: 0, before: shop.questions }); events.push(['off']); };
  /* one step of the key change. Afterwards some minutes pass, and everybody clicks */
  function change(id) {
    const m = mode; m.order.push(id); if (id === 'hang') login.publish(m.to); if (id === 'seal') { login.signWith(m.to); if (job) { line.unshift(job.p); job = null; } } if (id === 'down') login.withdraw(m.from);
    const last = m.order.length === 4, old = people.filter((p) => p.token && p.kid === m.from).map((p) => p.exp - now), left = (id === 'wait' ? Math.max(5 * MIN, ...old) + MIN : 5 * MIN) + (last ? 11 * MIN : 0); m.run = { id, left, speed: left / (id === 'wait' ? 4.2 : last ? 3.6 : 1.3) }; next = now; events.push(['step', .4]);
  }

  /* ---------- letters from near: somebody's, or your own ---------- */
  function look(who, token) { show({ kind: 'look', who, first: token, wax: inWax(token), tone: people.find((p) => p.token === token)?.tone ?? WAX[login.kid], changed: {} }); again(); }
  const CHANGE = { sub: 'thief', role: 'admin', aud: 'print-api', alg: 'none', kid: 'x' };
  function again() { const m = mode, t = open(m.first), c = { ...t.claims }, h = { alg: t.header.alg, kid: t.header.kid || '' }; for (const id of Object.keys(m.changed)) if (id === 'exp') c.exp += 60 * MIN; else if (id === 'alg' || id === 'kid') h[id] = CHANGE[id]; else c[id] = CHANGE[id]; m.token = `${write(h, c)}.${h.alg === 'none' ? '' : b64(t.sig)}`; m.t0 = open(m.token); m.got = check(m.token); m.t = 0; m.n = (m.n || 0) + 1; }
  live.can = (what) => !busy() && (what.startsWith('p:') ? !!people.find((p) => 'p:' + p.name === what)?.token : what.startsWith('row:') && mode?.kind === 'look');
  live.press = (what) => { if (what.startsWith('p:')) { const p = people.find((q) => 'p:' + q.name === what); if (p?.token) look(p.name, p.token); return; } if (mode?.kind !== 'look') return; const id = what.slice(4); if (mode.changed[id]) delete mode.changed[id]; else mode.changed[id] = true; again(); };
  live.changed = (id) => {
    if (id !== 'me') return; const name = live.me.replace(/[^\p{L}\p{N} .'-]/gu, '').trim().slice(0, 14); if (busy()) return; if (!name) { if (mode?.kind === 'own') mode = null; return; } const last = mode?.kind === 'own' ? mode : null; if (last?.who === name) return;
    const token = letter(claims(name, last ? { exp: open(last.token).claims.exp } : {})), wax = inWax(token); show({ kind: 'own', who: name, token, wax, tone: WAX[login.kid], n: (last?.n || 0) + 1, bits: last ? bits(last.wax, wax) : null });
  };

  /* ---------- the clock: dt is seconds of the visitor ---------- */
  live.tick = (dt) => {
    tick += dt; lights = lights.filter((l) => tick - l.at < l.ms / 1000); sealed = sealed.filter((s) => now - s < 5 * MIN); const m = mode; if (m) m.t += dt; if (!m) return step(dt, dt * MIN);
    if (m.kind === 'thief') {
      if (!m.from && m.t > WRITE && !m.ask) { m.from = m.t; events.push(['step', .3]); } if (!m.from || m.done) { if (m.t > (m.done || Infinity) + STAY) live.close(); return; }
      const trail = m.got.trail, n = Math.min(trail.length, Math.floor((m.t - m.from - .3) / LOOK)); if (n > m.seen) { m.seen = n; events.push(['step', .25]); } if (m.t - m.from < .3 + trail.length * LOOK + .35) return; const { exp } = m.t0.claims, ok = m.got.ok;
      if (ok) loot = { name: m.as, token: m.token, wax: m.wax, tone: m.tone, exp, from: now, out: false }; if (m.guess !== null) { m.asked = m.guess === ok ? 'Right.' : 'Not this time.'; events.push([m.guess === ok ? 'yes' : 'no']); }
      return finish({ harm: m.harm, ok, why: m.got.why, minutes: Math.round((exp - now) / MIN), until: exp, broken: ok && m.harm !== 'copy' ? 1 : 0 });
    }
    if (m.kind === 'new') { if (m.done) return m.t > m.done + STAY ? live.close() : step(dt, dt * MIN); step(dt, dt * MIN * .4); if (m.t > 2.9) finish({ harm: 'key', out: thrown.size, thief: m.thief && (!loot || loot.out), broken: thrown.size }); return; }
    if (m.kind === 'order') {
      if (m.done) return m.t > m.done + STAY + 4 ? live.close() : step(dt, dt * MIN); if (!m.run) return; const s = Math.min(m.run.left, dt * m.run.speed); m.run.left -= s; step(dt, s); if (m.run.left > 0) return; m.run = null;
      if (m.order.length === 4) finish({ harm: 'key', out: thrown.size, order: m.order, broken: thrown.size }); return;
    }
    if (m.kind === 'flood') {
      if (m.done) return m.t > m.done + STAY ? live.close() : step(dt, dt * MIN); const until = Math.min(NAMES, Math.floor(m.t / FLOOD * NAMES)); for (; m.sent < until; m.sent++) { now += 5 / NAMES; check(`${b64(`{"alg":"RS256","kid":"x${m.sent + 1}"}`)}.e30.AAAA`); }
      m.questions = shop.questions - m.before; if (m.sent >= NAMES) finish({ harm: 'names', questions: m.questions, broken: m.questions > 10 ? m.questions : 0 }); return;
    }
    if (m.t > (m.kind === 'none' ? 4 : 20)) live.close();
  };
  live.events = () => { const l = events; events = []; return l; };
  Object.defineProperties(live, { busy: { get: busy }, now: { get: () => now }, people: { get: () => people }, shop: { get: () => shop }, login: { get: () => login }, mode: { get: () => mode }, loot: { get: () => loot }, line: { get: () => line.length + (job ? 1 : 0) } });
  /* [what stands there, is it bad], in the order of lab.meters */
  live.meters = () => { const inside = people.filter((p) => p.token && !p.out).length, rate = sealed.length / Math.max(1, Math.min(5, (now - TEN) / MIN)); return [[`${inside} of ${people.length}`, inside < 18], [rate.toFixed(1).replace('.0', ''), rate > LOGINS * .85], [version === 3 ? many(shop.questions, 'time') : 'never', shop.questions > 60]]; };

  /* ---------- the picture ---------- */
  const key = (kid, shut, more) => ({ tone: WAX[kid], shut, kid: shut ? kid : 'pub ' + kid, ...more }), left = (p) => Math.max(0, Math.min(1, (p.exp - now) / (p.exp - p.from)));
  const holds = () => { const k = login.kid, theirs = key(k, !version, version ? {} : { kid: 's ' + k }); return version === 3 ? { login: [key(k, true)] } : { login: [key(k, true, version ? {} : { kid: 's ' + k })], shop: [theirs] }; };
  const lists = () => (version === 3 ? { list: { name: 'The list', keys: Object.keys(login.list).map((k) => [k, { i: place[k] ?? 0 }]), from: 'login' }, copy: { name: shop.fetched > 0 ? `Copy, ${Math.max(0, Math.floor((now - shop.fetched) / MIN))} min old` : 'No copy yet', keys: Object.keys(shop.keys).map((k) => [k, { i: place[k] ?? 0 }]), from: 'login', wait: .4 } } : null);
  const hello = (t) => (t.claims.role === 'admin' ? 'Hello admin' : `Hello ${big(t.claims.sub)}`);

  live.view = (picture) => {
    const m = mode; if (m?.kind === 'thief' || m?.kind === 'look' || m?.kind === 'own') return scene(near(m))(picture); const flood = m?.kind === 'flood' && !m.done, hot = Math.min(1, backlog / 60), thief = loot || flood;
    return scene({
      version, login: { act: job ? .8 : .15, hot, tag: flood && version === 3 ? [`${many(m.questions || 0, 'question')}`, m.questions > 10 ? 'bad' : 'plain'] : backlog > 5 ? [many(Math.ceil(backlog / QUESTION), 'question'), 'bad'] : undefined }, shop: { act: .3 + (lights.length ? .3 : 0), tag: flood ? [`${m.sent.toLocaleString('en-US')} names`, 'plain'] : undefined },
      thief: thief ? { at: flood ? 'middle' : 'robber' } : null, loot: loot && !flood && { who: loot.name, bytes: loot.wax, tone: loot.tone, left: left(loot), out: loot.out }, keys: flood && picture.narrow && version === 3 ? {} : holds(), lists: lists(), press: !busy(),
      crowd: flood ? null : { list: people.map((p) => ({ name: p.name, bytes: p.wax || null, tone: p.tone, out: p.out, left: p.token && !p.out ? left(p) : 0, empty: !p.token })), wide: [6, 4], slim: [6, 4] },
      more: (v, P, narrow) => {
        const to = narrow && version === 3 ? 'copy' : 'shop'; if (!flood) for (const l of lights) if (l.ask) { if (!narrow) { v.wires.push({ from: 'shop', to: 'login', bend: 1.1, flow: .5 }); v.sends.push({ k: l.k, from: 'shop', to: 'login', ms: 600, tone: 'ask' }, { k: l.k + 'b', from: 'login', to: 'shop', ms: 600, wait: 650, tone: 'back' }); } } else if (l.who !== 'loot') v.sends.push({ k: l.k, from: l.who, to, ms: l.ms, tone: l.bad ? 'fail' : undefined }); else if (!narrow) v.sends.push({ k: l.k, from: 'thief', to, ms: l.ms, tone: 'fail' });
        if (flood) { for (let i = Math.max(0, Math.floor(m.t / .14) - 5); i <= Math.floor(m.t / .14); i++) v.sends.push({ k: 'x' + i, from: 'thief', to: version === 3 && how.wait !== false && i > 0 ? bounce(v, narrow, i * 3 % 5, 5) : 'shop', ms: 640, text: 'x' + Math.min(NAMES, Math.floor(i * .14 / FLOOD * NAMES) + 1), lost: version === 3 && how.wait !== false && i > 0, tone: 'fail' }); if (version === 3) { v.wires.push({ from: 'shop', to: 'login', bend: 1.1, flow: .6 }); const asks = how.wait === false ? Math.floor(m.t / .1) : 0; for (let i = Math.max(0, asks - 6); i <= asks && (m.questions || asks); i++) v.sends.push({ k: 'q' + i, from: 'shop', to: 'login', ms: 600, tone: 'ask' }); } }
      },
    })(picture);
  };
  /* one letter in the middle, as in the story */
  function near(m) {
    const from = m.kind === 'own' ? 'login' : m.kind === 'look' || m.from ? 'shop' : 'thief', looking = m.kind === 'look', trail = looking ? m.got.trail : m.kind === 'own' ? [] : m.got.trail.slice(0, m.seen), done = looking ? m.t > .25 : m.done, ok = m.got?.ok, t = m.t0 || open(m.token), order = states(version).map(([id]) => id), sealSeen = trail.some(([id]) => id === 'seal'), mark = {};
    const row = (id, o) => { mark[id] = { ...(mark[id] || {}), ...o }; }; if (looking) for (const id of ['alg', 'kid', 'sub', 'role', 'aud', 'exp']) row(id, { press: 'row:' + id, ...(m.changed[id] ? { k: ':new', enter: 'drop', hurt: true } : {}) }); if (m.harm === 'forge') row('role', { hurt: true }); if (m.kind === 'thief' && done && !ok) row({ algorithm: 'alg', audience: 'aud' }[m.got.why] || 'role', { hurt: true });
    if (m.kind === 'own') row('sub', { k: ':' + m.n, enter: 'drop' }); const wax = t.header.alg !== 'none' && { bytes: m.wax, tone: m.tone, k: m.kind === 'own' ? 'own' + m.n : m.harm || 'look', fresh: m.kind === 'thief' && !m.from };
    return {
      version, login: { act: m.kind === 'own' ? .9 : .1 }, shop: { act: from === 'shop' ? .6 : .1, ...(done && ok ? { tag: [hello(t), m.kind === 'thief' || Object.keys(m.changed || {}).length ? 'bad' : 'plain'], hot: m.kind === 'thief' ? .8 : 0 } : {}) }, thief: m.kind === 'thief' ? { focus: from === 'thief' } : null, ana: looking ? { name: big(m.who) } : null, phone: from === 'shop' ? null : [from],
      keys: { ...holds(), ...(m.kind === 'thief' && m.harm === 'forge' ? { thief: [key(login.kid, !version, { kid: 'his' })] } : {}) }, lists: m.kind === 'own' ? null : lists(), how: version === 1 && m.kind !== 'own' ? t.header.alg : null,
      checks: m.kind === 'own' ? null : states(version, trail, m.kind === 'thief' && m.from && !done ? order[m.seen] : null), letter: { name: m.name || `A letter for ${big(m.who)}`, at: from, rows: rows(m.token, mark), seal: wax || undefined, token: looking || m.kind === 'own' ? m.token : undefined, print: sealSeen && (looking ? m.own = own(t) : m.own) ? { bytes: looking ? own(t) : m.own, k: (m.harm || 'look') + (m.n || ''), over: trail.find(([id]) => id === 'seal')[1] } : undefined, fit: done && m.kind !== 'own' ? ok : undefined, wait: .05 },
    };
  }

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const is = (text, ...acts) => ({ text, acts }), m = mode, tries = (v) => (v.go && !task ? [[`Try v${v.go}`, () => to(v.go)]] : []);
    if (m?.done) { const v = verdict(m.result, version, m); return { text: (m.asked ? `**${m.asked}** ` : '') + v.text, bad: v.bad, acts: v.again && !task ? [['Try another order', live.key]] : tries(v) }; }
    if (m?.kind === 'thief') {
      if (m.from) return is(`${big(NEAR[states(version)[Math.min(m.seen, states(version).length - 1)][0]])}`); m.ask = guessing && m.guess === null; const what = { forge: 'The thief writes himself a letter: role admin.', other: 'Ana uses the print service. The thief has found her letter for it, with a real seal.', copy: `The thief has copied the letter of ${m.as}, word for word.` }[m.harm];
      if (!m.ask || m.t < .9) return is(what); const say = (yes) => () => { m.guess = yes; m.ask = false; m.t = Math.max(m.t, WRITE); }; return { text: `${what} **Does the shop let him in?**`, ask: true, acts: [['Yes', say(true)], ['No', say(false)]] };
    }
    if (m?.kind === 'new') return is(version ? 'The login server has a new private key, and the shop the public one that belongs to it.' : 'All three places get a new secret at the same moment.');
    if (m?.kind === 'order') {
      if (m.run) return is({ hang: `Key ${m.to} hangs on the list. No letter uses it yet.`, seal: `From now on the login server seals with ${m.to}.`, wait: 'Time runs faster now, until the last of these letters has ended.', down: `Key ${m.from} is off the list. Soon the shop knows that too.` }[m.run.id]);
const left = Object.keys(STEPS).filter((id) => !m.order.includes(id)), out = thrown.size ? `**${many(thrown.size, 'person was', 'people were')} thrown out** so far. ` : '', since = { hang: `Two keys hang on the list, and no letter has key ${m.to} yet.`, seal: `New letters carry the seal of key ${m.to} now.`, wait: m.order.includes('seal') ? `The last letter with key ${m.from} has ended.` : 'Time went by, and nothing has changed.', down: `Key ${m.from} is off the list.` }[m.order.at(-1)];
      return { text: !m.order.length ? `Key ${m.from} is old, and key ${m.to} is ready. Four things to do. **Which one first?** Nobody may be thrown out.` : `${out}${since} ${left.length > 1 ? '**What comes next?**' : 'One thing is left.'}`, bad: thrown.size > 0, ask: left.length > 1, acts: left.map((id) => [STEPS[id], () => change(id)]) };
    }
    if (m?.kind === 'flood') return is('The thief sends 1,000 letters. Each one names a key that nobody has ever heard of. Here is slow motion.');
    if (m?.kind === 'own') return is(m.bits === null ? `This is the real seal of a letter for ${big(m.who)}. **Type one more letter,** and watch it.` : `One small change, and **${m.bits} of the 256 bits are different.** That is why nobody can bend a seal a little.`, ['Try to change a line', () => look(m.who, m.token)]);
    if (m?.kind === 'look') {
      const n = Object.keys(m.changed).length; if (!n) return is(`This letter ends at ${clock(m.t0.claims.exp)}. **Press a line to change it,** and see what the shop says.`, ['Back to the shop', live.close]);
      if (m.got.ok) return { text: m.t0.claims.role === 'admin' ? '**Hello admin.** No secret, no key, no seal. Two words were enough.' : `**v${version} lets it in.** The letter says none, so the shop looks for no seal. Now try the other lines.`, bad: true, acts: [['Back to the shop', live.close], ...(task ? [] : [['Try v2', () => to(2)]])] };
      return is(`Sent away: ${WHY[m.got.why]}. ${n > 1 ? 'Press a line again to undo it.' : 'Try another line, too.'}`, ['Back to the shop', live.close]);
    }
    if (backlog > 20) return { text: `The login server still has ${many(Math.ceil(backlog / QUESTION), 'question')} to answer. **Nobody can log in.**`, bad: true, acts: [] };
    if (loot && !loot.out) return is(`The thief is still in as ${loot.name}, and nobody notices. His letter ends at ${clock(loot.exp)}.`);
    if (line.length > 9 && now > TEN + 6 * MIN) return is('The letters end faster than the login server can write new ones. **Some people stand outside.**');
    return is(`${['The shop makes every seal again with its secret. **It asks nobody.**', 'The shop checks every seal with the public key. **It asks nobody.**', 'The shop checks the kind, the seal, for whom, and the time. **It asks nobody.**', 'Every ten minutes the shop gets the list of keys. **For the letters it asks nobody.**'][version]} Press a letter to open it.`);
  };
  return live;
}
const NEAR = { name: 'which key is it? The shop looks for its name on the list.', kind: 'which kind of seal is it?', seal: 'the seal. Does the shop get the same pattern?', for: 'for whom is it?', time: 'is it still valid?' };
const WHY = { signature: 'the seal does not fit these words', algorithm: 'this shop takes only RS256', 'unknown key': 'no key on the list has this name', audience: 'the letter is not for the shop', expired: 'the letter has ended', 'no end': 'the letter has no end', malformed: 'this is not a letter' };

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => (r.none ? null : r.harm === 'copy' ? [r.ok ? `${r.minutes} min` : 'out', !!r.ok, r.ok ? `The copy works for ${many(r.minutes, 'minute')}` : 'The shop sends him away'] : r.harm === 'key' ? [String(r.out), r.out > 0, `${r.out} of 24 people were thrown out`] : r.harm === 'names' ? [r.questions.toLocaleString('en-US'), r.questions > 10, `The shop asked ${many(r.questions, 'time')}`] : [r.ok ? 'in' : 'out', r.ok, r.ok ? 'The shop lets the thief in' : 'The shop sends the thief away']);

/* what came out, in words: { text, bad, go: a better version, again } */
export function verdict(r, version, m = {}) {
  if (r.none) return { text: 'Nobody has a letter yet. Wait for the first login.' };
  if (r.harm === 'forge') return !r.ok ? { text: `**Sent away.** The letter says HS256, and this shop takes only RS256. ${version === 3 ? 'The name of the key was right, but that does not help him.' : 'It does not even look at the seal.'}` } : { text: version ? '**In as admin.** The letter said HS256, so the shop took its public key as the secret. The thief has that key, like everybody.' : '**In as admin.** The secret lies at the print service too, and whoever has it can seal.', bad: true, go: version + 1 };
  if (r.harm === 'other') return !r.ok ? { text: '**Sent away.** The seal is real. But the letter is for the print service, and this shop reads that line.' } : { text: '**In as Ana.** The seal is real, but the letter was for the print service. This shop never reads for whom a letter is.', bad: true, go: version < 2 ? 2 : null };
  if (r.harm === 'copy') return { text: `**In as ${m.as}, for ${many(r.minutes, 'minute')} more.** A copy has the same seal, and no version can tell. All that helps is a letter that ends soon.`, bad: true };
  if (r.harm === 'names') return r.broken ? { text: `**${many(r.questions, 'question')} in five seconds.** The login server answers them one after the other. Until then nobody can log in.`, bad: true } : version < 3 ? { text: '**No question at all.** This shop has one key, and never looks at the name of a key.' } : { text: `**${r.questions ? 'One question' : 'No question'}.** After a question the shop waits ten seconds before the next one, whatever names come.` };
  if (version < 3) return { text: `**${r.out} of 24 people are thrown out${r.thief ? ', and the thief too' : ''}.** No old seal fits the new key, and they all log in again at once.`, bad: true, go: version < 2 ? 2 : 3 };
  const at = (id) => r.order.indexOf(id), right = r.order.join() === 'hang,seal,wait,down'; if (!r.out) return right ? { text: '**Nobody was thrown out.** Old and new letters worked side by side, until the last old one had ended.' } : { text: '**Nobody was thrown out, but that was luck.** These letters end so soon that the copy in the shop outlived them.', again: true };
  const why = at('seal') < at('hang') ? 'New letters came before their key was on the list, so the shop did not know it.' : at('down') < at('seal') ? 'The old key came down while the login server still sealed with it.' : 'The old key came down while people still had old letters.'; return { text: `**${many(r.out, 'person was', 'people were')} thrown out.** ${why}`, bad: true, again: true };
}
