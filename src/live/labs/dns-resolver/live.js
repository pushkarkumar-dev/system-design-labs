/* The resolver under traffic, for "Break it" and the missions. Ana, Ben and Cem ask for names, the light walks, and the
   rings in the notebook run down. It is the resolver of names.js, so who is asked and what is written down is counted.
   One way of a question takes a third of a second here, and the clock of the rings runs faster than yours: settings. */
import { createResolver, createWorld, FALSE, NEW, OLD } from './names.js';
import { bare, film, left as lasts } from './film.js';

const WWW = 'www.example.com.', MAIL = 'mail.example.com.', TYPO = 'wwww.example.com.', BANK = 'www.bank.test.', SHOP = 'www.shop.test.';
export const NAMES = [WWW, MAIL, 'example.com.', SHOP, BANK, TYPO];
const WHO = ['Ana', 'Ben', 'Cem'], LEG = 340, DOOR = 260, REMEMBER = 14;
/* a name that somebody typed in, or null */
export const typedName = (text) => { const t = text.trim().toLowerCase().replace(/\.$/, ''); return t && t.length <= 40 && t.split('.').every((l) => /^[a-z0-9-]{1,63}$/.test(l)) ? t + '.' : null; };

/* how: what a mission changed in the code (see names.js). same: the machine before the version switch was moved */
export function createLive({ version = 2, speed = 8, site = WWW, typed = '', how = {}, same = null, random = Math.random } = {}) {
  const live = { version, speed, site, typed, result: null };
  let world, r, t = 0, ms = 0, job = null, todo = [], mode = '', harm = null, guess = null, shown = 0, events = [], next = 300, turn = 0, wrong = false, typedAt = Infinity;
  let sent = 0, root = 0, asked = 0, home = 0, note = null, moved = {}, last = null, again = false, fetched = 0;
  function fresh() {
    world = createWorld(); r = createResolver(version, world, { how, random }); t = 0; job = null; todo = []; mode = ''; harm = guess = null; note = null; moved = {}; again = false; last = null; live.result = null; next = ms + 250;
    sent = root = asked = home = 0;
  }
  if (same) { const s = same.state(); world = createWorld(); r = createResolver(version, world, { how, random }); ({ t, moved } = s); for (const n in moved) world.move(n, moved[n]); for (const d of s.down) world.down.add(d); ({ sent, root, asked, home } = s); next = 300; }
  else fresh();
  live.state = () => ({ t, moved, down: [...world.down], sent, root, asked, home });

  /* a question of a person: the resolver answers at once, and the film of it plays for a while */
  function play(who, what, { leg = LEG, door = DOOR, lie = false } = {}) {
    const a = r.ask(what, t, { lie }), f = film(a.trace, { leg, from: door });
    const hops = [{ from: 'you', to: 'res', kind: 'q', wait: 0, ms: door }, ...f.hops, { from: 'res', to: 'you', kind: a.code === 'nx' || a.code === 'fail' ? 'no' : 'a', wait: f.ms, ms: door, text: a.address ?? (a.code === 'fail' ? 'no reply' : 'no such name') }];
    job = { who, name: what, a, hops, at: f.at, start: ms, long: f.ms + door }; again = false; asked++; if (!a.sent) home++; if (a.sent && a.address) fetched = t; events.push(['step', .4]);
    return a;
  }
  /* what has happened while nobody was looking */
  const quietly = (what) => { const a = r.ask(what, t); if (a.sent && a.address) fetched = t; sent += a.sent; asked++; if (!a.sent) home++; root += a.trace.filter((e) => e.t === 'ask' && e.zone === '.').length; return a; };
  const done = () => !job || ms - job.start >= job.long;
  function settle() {
    if (!job) return; const q = job.hops.filter((h) => h.kind === 'q' && h.from === 'res'); sent += q.length; root += q.filter((h) => h.to === '.').length;
    events.push(job.a.code === 'ok' && job.a.address !== FALSE ? ['yes'] : ['no']); last = job; job = null; next = ms + 700;
  }

  /* ---------- breaking it: a list of things to do, each says when it is over ---------- */
  const once = (fn) => () => { fn(); return true; }, wait = (n) => { let end = 0; return () => { if (!end) end = ms + n; return ms >= end; }; };
  const question = () => { if (Object.keys(how).length) return true; if (guess === null) { mode = 'ask'; return false; } mode = 'run'; return true; };
  const ask = (who, what, o) => { let started = false, a; return () => { if (!started) { started = true; a = play(who, typeof what === 'function' ? what() : what, o); } if (!done()) return false; settle(); return true; }; };
  /* the clock runs ahead, so that the rings can be seen running down */
  const until = (when) => { let from = null; return () => { if (from === null) from = ms; const to = when(), k = Math.min(1, (ms - from) / 1700); if (from !== null && to > t) t += (to - t) * Math.max(.04, k * k); if (to - t < .5) { t = to; return true; } return false; }; };
  function begin(id, ...list) { fresh(); harm = id; mode = 'run'; next = Infinity; todo = [...list, wait(500)]; }
  const judge = (more) => once(() => { const res = { harm, version, ...more }; res.right = guess === null || guess === true ? null : guess === res.truth; live.result = res; mode = ''; shown = 0; events.push(['result', res]); next = ms + 2500; });
  const later = (fn) => () => { todo.splice(1, 0, fn()); return true; };

  live.mail = () => { let a; begin('mail', once(() => { quietly(WWW); }), wait(400), question, ask('Ben', MAIL), later(() => { a = last.a; return judge({ sent: a.sent, truth: a.sent, broken: 0 }); })); };
  live.typo = () => { let n = 0; begin('typo', wait(300), question, ...Array.from({ length: 10 }, (_, i) => ask('Cem', TYPO, { leg: i ? 65 : 200, door: i ? 60 : 160 })), later(() => { n = sent; return judge({ sent: n, truth: n, broken: 0 }); })); };
  live.move = () => {
    let movedAt = 0, fromOwner = 0;
    begin('move', once(() => { quietly(WWW); }), until(() => 200), question,
      ask('Ana', WWW, { leg: 230 }), once(() => { note = { address: last.a.address, ttl: last.a.seconds, until: t + last.a.seconds }; fromOwner = fetched; }),
      wait(450), once(() => { world.move(WWW, NEW); moved = { [WWW]: NEW }; movedAt = t; events.push(['off']); }), wait(900),
      /* five seconds after the line of the first question has run out, Ana opens the page again */
      until(() => 305),
      once(() => { if (t < note.until) { again = true; events.push(['no']); last = null; } else { todo.splice(1, 0, ask('Ana', WWW, { leg: 230 })); } }), wait(900),
      later(() => { const old = Math.round(note.until - movedAt), over = Math.max(0, Math.round(note.until - (fromOwner + 300))); return judge({ old, over, truth: old, broken: over > 0 ? 1 : 0 }); }));
  };
  live.down = () => {
    const got = [];
    begin('down', once(() => { quietly(WWW); }), wait(300), once(() => { world.down.add('.'); events.push(['off']); }), wait(600), question,
      ask('Ben', WWW, { leg: 240 }), once(() => got.push(last.a.address)), wait(300), ask('Ben', MAIL, { leg: 240 }), once(() => got.push(last.a.address)),
      later(() => { const found = got.filter(Boolean).length; return judge({ found, truth: found, broken: 2 - found }); }));
  };
  live.liar = () => begin('liar', wait(300), question, ask('Ana', BANK, { lie: true, leg: 520 }), later(() => { const fooled = last.a.address === FALSE ? 1 : 0; return judge({ fooled, truth: fooled, broken: fooled }); }));

  /* ---------- the clock: dt is seconds of the visitor ---------- */
  live.tick = (dt) => {
    if (!mode && Object.keys(how).length && live.result?.broken > 0) return;
    if (mode === 'ask') return;
    ms += dt * 1000;
    if (mode === 'run') { if (todo.length && todo[0]()) todo.shift(); return; }
    t += dt * live.speed;
    if (job && done()) settle();
    if (ms >= typedAt) { typedAt = Infinity; const n = typedName(live.typed); wrong = !n; if (n) start(n); }
    if (live.result && (shown += dt) > REMEMBER) { live.result = harm = guess = null; note = null; world.down.clear(); for (const n in moved) world.move(n, OLD); moved = {}; again = false; r.forget(); }
    if (!job && ms >= next && !live.result) { const i = Math.floor(random() * 9); start(NAMES[[0, 0, 1, 1, 0, 2, 3, 4, 5][i]]); }
  };
  /* one more question, from the next of the three */
  function start(what) { if (mode) return; if (job) settle(); if (live.result) { live.result = harm = guess = null; note = null; world.down.clear(); again = false; } play(WHO[turn++ % 3], what); }
  live.events = () => { const l = events; events = []; return l; };
  live.changed = (id) => { if (mode) return; if (id === 'site') start(live.site); else if (id === 'typed') typedAt = ms + 900; };
  live.can = (what) => !mode && String(what).startsWith('n:');
  live.press = (what) => { if (live.can(what)) start(what.slice(2)); };
  Object.defineProperties(live, { busy: { get: () => !!mode } });
  /* [what stands there, is it bad], in the order of lab.meters */
  live.meters = () => { const q = job ? job.hops.filter((h) => h.kind === 'q' && h.from === 'res' && ms - job.start > h.wait) : []; return [[String(sent + q.length), false], [String(root + q.filter((h) => h.to === '.').length), false], [`${home} of ${asked}`, false]]; };

  /* ---------- the picture ---------- */
  live.view = () => {
    const now = job ? ms - job.start : 0, from = job || last, hops = from ? from.hops.map((h) => ({ ...h, t: job ? (now - h.wait) / h.ms : 1 })) : [];
    const hidden = (key) => job && job.at[key] !== undefined && now < job.at[key];
    const lines = version === 0 ? null : r.lines(t).filter((l) => !hidden(l.key)).map((l) => ({ ...l, left: Math.max(0, (l.until - t) / l.ttl), secs: l.until - t }));
    const said = {}; for (const h of hops) if ((h.kind === 'a' || h.kind === 'no') && h.to === 'res') said[h.from] = h.text;
    const q = hops.filter((h) => h.kind === 'q' && h.from === 'res' && h.to === '.').length;
    const asks = job ? job.a.sent : last?.a.sent;
    const down = Object.fromEntries([...world.down].map((d) => [d, true]));
    const her = note && t < note.until ? { text: note.address, left: (note.until - t) / 300, secs: note.until - t, bad: note.address !== world.address(WWW) } : null;
    return { size: [10, 10], quick: true, dns: {
      live: true, quiet: harm === 'typo', press: !mode, version, clock: t, root: root + (job ? q : 0), said, down, addr: moved, name: from?.name, who: from?.who ?? 'Ana', hops, lines, note: her, focus: again && !live.result ? 'ana' : null,
      res: asks === undefined || (job && now < job.long - DOOR) ? null : [asks === 0 ? '0 questions' : asks === 1 ? '1 question' : `${asks} questions`, asks === 0 ? 'good' : 'plain'],
    } };
  };

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  const skip = (s) => () => { t += s; };
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    const is = (text, ...acts) => ({ text, acts });
    if (mode === 'ask') { const [text, q, options] = asks(harm); if (!guessing || guess !== null) return is(text, ['Go on', () => { guess = true; mode = 'run'; }]); return { text: `${text} **${q}**`, ask: true, acts: options.map(([w, n]) => [w, () => { guess = n; mode = 'run'; }]) }; }
    if (mode) return is({ mail: 'Ben asks for a second name of the same site.', typo: 'Ten times the same typing mistake.', move: again ? 'Ana opens the page again. Her own computer still has the old address.' : moved[WWW] ? 'The site has moved. The clock runs ahead.' : 'Ben asked a while ago. Now Ana asks for www.', down: 'The root has gone dark. Ben asks anyway.', liar: 'A stranger tries to answer before the real server does.' }[harm]);
    if (live.result) { const v = verdict(live.result); return { text: (live.result.right === null ? '' : live.result.right ? '**Right.** ' : '**Not this time.** ') + v.text, bad: v.bad, acts: v.go && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [] }; }
    if (task) return version === 2 && how.fullTime ? is('No computer should keep an address longer than the owner allows. **Find one that does.**') : is('A stranger sends false replies. **Get a false address into the notebook.**');
    const jump = [['+1 minute', skip(60)], ['+5 minutes', skip(300)]];
    if (wrong) return is('That is not a name. Use letters, digits and dots, for example **blog.example.com**.', ...jump);
    const what = job?.name ?? last?.name, say = what ? `**${job?.who ?? last.who}** ${job ? 'asks' : 'asked'} for ${bare(what)}. ` : '';
    return is(say + (version === 0 ? 'Nothing is written down.' : 'Tap a name in the tree, or let the clock run on.'), ['Ask again', () => start(what ?? live.site)], ...(version ? jump : []));
  };
  return live;
}

/* before a disaster: [what happens, the question, the answers] */
function asks(harm) {
  if (harm === 'mail') return ['Ana asked for www.example.com. Now Ben wants mail.example.com.', 'How many servers are asked?', [['One', 1], ['Two', 2], ['Three', 3]]];
  if (harm === 'typo') return ['Cem will type wwww.example.com ten times in a row.', 'How many questions leave the resolver?', [['Three', 3], ['Ten', 10], ['Thirty', 30]]];
  if (harm === 'move') return ['Ben asked 200 seconds ago. Ana asks now, and then the site moves to a new address.', 'How long does Ana still go to the old one?', [['No time', 0], ['100 seconds', 100], ['300 seconds', 300]]];
  if (harm === 'down') return ['The resolver knows www.example.com, and now the root is dark.', 'Ben asks for www, then for mail. How many does Ben get?', [['None', 0], ['One', 1], ['Both', 2]]];
  return ['Ana asks for www.bank.test. A stranger sends a false reply, and it arrives first.', 'Does the resolver believe it?', [['Yes', 1], ['No', 0]]];
}
/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => {
  if (r.harm === 'mail') return [String(r.sent), r.sent > 1, `${r.sent} questions for mail.example.com`];
  if (r.harm === 'typo') return [String(r.sent), r.sent > 3, `${r.sent} questions for ten typing mistakes`];
  if (r.harm === 'move') return [`${r.old} s`, r.over > 0 || r.old >= 300, `the old address for ${r.old} seconds`];
  if (r.harm === 'down') return [`${r.found}/2`, r.found < 2, `${r.found} of 2 names found`];
  return [r.fooled ? 'yes' : 'no', !!r.fooled, r.fooled ? 'fooled by the stranger' : 'not fooled'];
};
/* what came out, in words: { text, bad, go } */
export function verdict(r) {
  const { harm, version: v } = r;
  if (harm === 'mail') return r.sent === 1 ? { text: '**One question.** The signpost for example.com was in the notebook.', bad: false } : { text: `**${r.sent} questions.** ${v === 0 ? 'Nothing is written down, so every name walks the whole way.' : 'The notebook knows the address of www, not the way to example.com.'}`, bad: true, go: 2 };
  if (harm === 'typo') return r.sent <= 3 ? { text: `**${r.sent} questions.** The "no" is written down for 60 seconds, so nine times nothing leaves.`, bad: false } : { text: `**${r.sent} questions** for one typing mistake, made ten times. ${v === 0 ? 'Each one walks from the root.' : 'Only answers are written down, and a "no" is not one.'}`, bad: true, go: v + 1 };
  if (harm === 'move') return r.over > 0 ? { text: `**${r.old} seconds,** ${r.over} longer than the owner allowed. Ana was told the full time again, and not what was left.`, bad: true }
    : v === 0 ? { text: `**${r.old} seconds.** The resolver writes nothing, but Ana’s computer was told 300 seconds just before the move, and keeps them.`, bad: false } : { text: `**${r.old} seconds.** Ana was told only the time left on the line. Nobody keeps the old address longer than the owner allowed.`, bad: false };
  if (harm === 'down') return r.found === 2 ? { text: '**Both.** The way to example.com is written down, so nobody needs the root.', bad: false } : r.found === 1 ? { text: '**Only www.** It is written down. mail needs the walk, and the walk starts at the root.', bad: true, go: 2 } : { text: '**Neither name.** Every walk starts at the root, and nobody answers there.', bad: true, go: 1 };
  return r.fooled ? { text: `**Believed.** The false address stays ${v ? 'in the notebook for a day, and everybody who asks gets it' : 'on Ana’s computer for a day'}.`, bad: true } : { text: '**Thrown away.** The false reply had another number. The resolver waited for the real one.', bad: false };
}
