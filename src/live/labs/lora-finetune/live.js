/* The bots at work, for "Break it" and the missions. The answers are real: every word comes out of the wall and the strips
   of model.js, one pass at a time, with the rules of the lab's servers. Settings of this simulation: how long a pass
   takes, how long people wait, and how much fits on the card. */
import { BASE, NEWER, PLAIN, QUESTIONS, RANK, RUN, TRAINED, WEIGHTS, createServer, finetune, forget, learn, merged, training, wordOf, write } from './model.js';
import { ROOM_FOR, VOICES, scene } from './scene.js';
import { foldedOf, wholeOf } from './story.js';

export const PASS = .35, CARD = ROOM_FOR * WEIGHTS;      // seconds for one pass, numbers that fit on the card
const LANES = 5, RUSH = 5, PLACES = 8, REMEMBER = 16, FIRST = ['harbour', 'manor', 'you'], LATER = ['robot', 'yogi', 'granny'], KNOWN = RUN.words.length;
const clamp01 = (v) => Math.min(1, Math.max(0, v)), some = (n, one, many = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`, name = (who) => (who === 'you' ? 'your bot' : `the ${VOICES[who].name.toLowerCase()}`);

/* what a voice was taught: three answers. Yours is your own sentence, and the plain answers for the rest */
let mine = ''; const taught = (who) => (who === 'you' ? [mine, ...PLAIN.slice(1)] : RUN.voices[who].answers);
/* models that are trained already. The visitor's own sentence and other ranks are trained here, in the browser */
const book = new Map(), keyOf = (who, version, rank, base) => [who, who === 'you' ? mine : '', version ? 'thin' : 'all', version ? rank : '', base.id].join(' ');
const ready = (who, version, rank, base) => (version && who !== 'you' && rank === RANK && base === BASE ? TRAINED[who] : !version && who !== 'you' ? wholeOf(who).W : book.get(keyOf(who, version, rank, base)));

/* how: what a mission changed in the code. { lock: false } leaves out the lock of v2, { from: 0 } lets A start at zero like B.
   same: the machine before the version switch was moved */
export function createLive({ version = 2, rate = 16, voice = '', rank = RANK, patience = 6, how = {}, same = null, random = Math.random } = {}) {
  const live = { version, rate, voice, rank, patience, result: null }, server = createServer({ version, rank, how }), thin = version > 0;
  let t = 0, next = .3, pass = 0, now = [], ids = 0, people = [], events = [], recent = [], asked = null, pending = null, act = null, shown = 0;
  let shops = (same ? same.shops() : FIRST).slice(0, version < 2 ? ROOM_FOR : 9), away = [], refused = new Set(), learning = [];

  /* ---------- models ---------- */
  const own = () => { const text = live.voice.trim().replace(/\s+/g, ' '); if (text && text !== mine) { for (const p of people) if (p.who === 'you' && !p.end) p.end = t; people = people.filter((p) => p.who !== 'you'); server.waiting = server.waiting.filter((a) => a.customer !== 'you'); server.active = server.active.filter((a) => a.customer !== 'you'); now = now.filter((a) => a.customer !== 'you'); forget(KNOWN); learn(text); mine = text; } };
  const install = (who, model) => { const fits = server.add(who, version === 1 && model.A ? foldedFor(who, model) : model); if (fits) refused.delete(who); else refused.add(who); return fits; };
  const foldedFor = (who, model) => { if (model === TRAINED[who]) return foldedOf(who); const k = 'folded ' + keyOf(who, 1, model.rank, BASE); if (!book.has(k)) book.set(k, merged(BASE, model)); return book.get(k); };
  /* a training that somebody watches: a few steps in every tick */
  const teach = (who, more = {}) => { learning = learning.filter((l) => l.who !== who); learning.push({ who, run: training(taught(who), { strips: thin, rank: live.rank, base: server.base, ...(how.from === 0 && more.after ? { from: new Float32Array(live.rank * 64) } : {}) }), ...more }); };
  const want = (who) => { const model = ready(who, version, live.rank, server.base); if (model) install(who, model); else teach(who); };
  own(); if (!book.has(keyOf('you', version, live.rank, BASE))) { const m = finetune(taught('you'), { strips: thin, rank: live.rank }); book.set(keyOf('you', version, live.rank, BASE), thin ? m : m.W); } shops.forEach(want);

  /* ---------- people ---------- */
  const right = (p) => p.a.words.map(wordOf).join(' ') === taught(p.who)[p.q], begins = (p) => taught(p.who)[p.q].startsWith(p.a.words.map(wordOf).join(' '));
  function ask(who, q = Math.floor(random() * 3), more = {}) { const p = { id: ids++, who, q, since: t, lane: -1, a: null, ...more }; if (refused.has(who) || !server.customers.has(who)) { p.end = t; p.none = true; } else p.a = server.ask(who, QUESTIONS[q], { p }); people.push(p); seat(); return p; }
  /* five rows are in the picture. Whoever comes later stands behind them */
  function seat() { const taken = new Set(people.map((p) => p.lane)); for (const p of people) if (p.lane < 0) for (let i = 0; i < LANES; i++) if (!taken.has(i)) { p.lane = i; taken.add(i); break; } }
  const waiting = () => people.filter((p) => !p.end && !p.a.words.length);
  if (same) for (const p of same.people().filter((q) => !q.end && shops.includes(q.who)).slice(0, 12)) ask(p.who, p.q, { since: 0 });

  /* one pass is over: every row of it has a new word */
  function word() {
    const out = server.pass(); now = []; if (!out.length) return; recent.push(out.length); if (recent.length > 16) recent.shift(); events.push(['soft', .12 + .1 * out.length]);
    for (const [a] of out) { const p = a.p; p.first ??= t; if (a.done) { p.end = t; p.right = right(p); if (p.right) events.push(['step', .5]); else events.push(['step', .1]); } }
  }
  function step(dt) {
    t += dt; if (!act?.quiet) while (t > next) { next += -Math.log(1 - random() * .97) * 60 / live.rate; const here = shops.filter((w) => !learning.some((l) => l.who === w && l.dark)); if (here.length && people.length < 40) ask(here[Math.floor(random() * here.length)]); } else next = t + 1;
    for (const p of people) if (!p.end && !p.a.words.length && t - p.since > live.patience) { p.end = t; p.left = true; server.waiting = server.waiting.filter((a) => a !== p.a); server.active = server.active.filter((a) => a !== p.a); events.push(['no']); }
    people = people.filter((p) => !p.end || t - p.end < (p.left || p.none ? 1.1 : 1.5)); seat();
    if (!now.length) { now = server.come().map((a) => a); pass = 0; } if (now.length && (pass += dt) >= PASS) word();
    /* training goes on beside the answers */
    for (const l of [...learning]) { if (l.wait > 0) { l.wait -= dt; continue; } for (let i = 0; i < (thin ? 2 : 1) && !l.run.done; i++) l.run.step(); l.now = l.run.now(); if (!l.run.done) continue; learning = learning.filter((x) => x !== l); const model = thin ? l.now : l.now.W; if (how.from !== 0) book.set(keyOf(l.who, version, live.rank, server.base), model); install(l.who, model); if (l.after) l.after(); }
    if (act) during(dt);
  }

  /* ---------- breaking it ---------- */
  const done = (r) => { live.result = { harm: act.harm, ...r }; act = null; shown = 0; if (asked) { asked.ok = asked.pick === (r.answer ?? 0); events.push([asked.ok ? 'yes' : 'no']); } events.push(['result', live.result]); };
  const begin = (harm) => { live.result = null; asked = null; if (live.guess) pending = harm; else run(harm); };
  /* another base: from now on the old strips fit nothing */
  const swapBase = (base) => { server.base = base; for (const who of shops) { const m = ready(who, version, live.rank, BASE); if (m && version > 1) install(who, m); } server.waiting = []; server.active = []; now = []; for (const p of people) if (!p.end) { p.end = t; p.none = true; } };
  function run(harm) {
    pending = null; act = { harm, t: 0 }; if (server.base !== BASE) { learning = []; swapBase(BASE); shops.forEach(want); }
    if (harm === 'crowd') { act.come = LATER.filter((w) => !shops.includes(w)); act.turned = []; events.push(['soft', .5]); }
    if (harm === 'rush') { act.quiet = true; act.list = Array.from({ length: RUSH }, (_, i) => ask(shops[i % shops.length], Math.floor(random() * 3))); events.push(['hit']); }
    if (harm === 'train') { const who = shops.includes('manor') ? 'manor' : shops[0]; act.who = who; act.fits = version > 1; if (act.fits) teach(who, { wait: .4, after: () => { act.trained = true; ask(who, 0); } }); events.push([act.fits ? 'ride' : 'no']); }
    if (harm === 'base') { act.quiet = version > 1; events.push(['off']); if (version > 1) swapBase(NEWER); }
  }
  function during(dt) {
    act.t += dt; const { harm } = act;
    if (harm === 'crowd') { const i = Math.floor(act.t / .55); while (act.come.length && (act.seen ?? 0) < i) { act.seen = (act.seen ?? 0) + 1; const who = act.come.shift(); if (version < 2 && shops.length >= ROOM_FOR) { act.turned.push(who); away = [...act.turned]; events.push(['no']); } else { shops.push(who); want(who); events.push(['hit']); } } if (!act.come.length && act.t > 2.1) done({ broken: act.turned.length, answer: act.turned.length ? 1 : 2 }); }
    else if (harm === 'rush') { const open = act.list.filter((p) => !p.first && !p.end); if (!open.length) { const left = act.list.filter((p) => p.left).length, mixed = act.list.filter((p) => p.a && p.a.words.length && !begins(p)).length; done({ broken: left + mixed, left, mixed, answer: left ? 1 : 0 }); } }
    else if (harm === 'train') { if (act.fits ? act.trained : act.t > 1) { const wrong = act.fits ? shops.filter((w) => server.customers.has(w) && QUESTIONS.some((q, i) => write(q, server.base.W, server.customers.get(w)) !== taught(w)[i])).length : 1; done({ broken: wrong, plain: act.fits && wrong > 0, answer: act.fits ? 0 : 1 }); } }
    else if (act.t > 1.2) done({ broken: refused.size, answer: refused.size ? 1 : 0 });
  }
  live.crowd = () => begin('crowd'); live.rush = () => begin('rush'); live.train = () => begin('train'); live.base = () => begin('base');
  const again = () => { live.result = null; for (const who of [...refused]) teach(who, { wait: .2 * [...refused].indexOf(who) }); };

  /* ---------- the clock: dt is seconds of the visitor ---------- */
  live.tick = (dt) => { if (pending) return; shown += dt; if (live.result && shown > REMEMBER && !refused.size) { live.result = null; asked = null; away = []; } for (let s = dt; s > 0; s -= .05) step(Math.min(s, .05)); };
  live.events = () => { const l = events; events = []; return l; };
  live.changed = (id) => { if (id === 'voice') { const was = mine; own(); if (was !== mine && shops.includes('you')) { server.customers.delete('you'); teach('you', { dark: true, after: () => ask('you', 0) }); } } if (id === 'rank' && thin) { server.rank = live.rank; shops.forEach(want); } };
  live.can = (what) => typeof what === 'string' && what.startsWith('ask:') && !act && !pending; live.press = (what) => { const who = what.slice(4); if (shops.includes(who) && people.length < 12) ask(who); };
  live.people = () => people; live.shops = () => [...shops]; Object.defineProperties(live, { busy: { get: () => !!(act || pending) } });
  const numbers = () => server.numbers() + learning.reduce((n, l) => n + (version > 1 ? 4 * l.run.learned : 0), 0);
  /* [what stands there, is it bad], in the order of lab.meters */
  live.meters = () => { const n = waiting().length, each = recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : 0; return [[String(n), n > 3], [numbers().toLocaleString('en-US'), numbers() >= CARD], [recent.length ? each.toFixed(1).replace('.0', '') : 'none yet', false]]; };

  /* ---------- the picture ---------- */
  live.view = (room) => {
    const on = version === 2 ? server.wearing : null, busy = new Set(now.map((a) => a.customer)), f = now.length ? Math.min(1, pass / PASS) : 0, film = (who) => learning.find((l) => l.who === who), walls = [], ells = [], card = [];
    if (version < 2) for (const who of shops) { const l = film(who), W = l?.now ? (thin ? null : l.now.W) : server.customers.get(who); walls.push({ k: who, W: W || BASE.W, from: BASE.W, who, name: VOICES[who].name, glass: !!l, paint: l?.now && thin ? { strips: l.now, who } : undefined, press: 'ask:' + who }); card.push({ k: who + 'w', n: WEIGHTS, who, name: VOICES[who].name }); }
    else {
      const worn = on && server.customers.get(on); walls.push({ k: 'base', W: server.base.W, name: 'The model', paint: worn && !refused.has(on) ? { strips: worn, who: on } : undefined }); card.push({ k: 'base', n: WEIGHTS, name: 'The model' });
      shops.forEach((who, i) => { const l = film(who), strips = l?.now || server.customers.get(who) || TRAINED[who] || TRAINED.harbour, off = refused.has(who) && !l; ells.push({ k: who, who, strips, off, dim: version === 3 && busy.size > 0 && !busy.has(who) && !l, press: 'ask:' + who, focus: !!l, ...(version === 3 && !off ? { on: 'base', nest: i } : { hook: i, on: on === who && !off ? 'base' : undefined }) }); card.push({ k: who + 'w', n: strips.numbers || strips.A.length + strips.B.length, who, name: '', solid: !off, hurt: off, heat: off ? .3 : .9 }); });
      if (version === 3) for (let i = shops.length; i < PLACES; i++) card.push({ k: 'empty' + i, n: live.rank * 128, name: '', solid: false, heat: 0 });
      /* a training: the new strips, a push for each number, and the two notes of Adam */
      for (const l of learning) for (const x of ['n', 'g', 'm', 'v']) card.push({ k: l.who + x, n: l.run.learned, who: l.who, name: '', solid: x === 'n', heat: x === 'n' ? .9 : .4 });
    }
    const row = (p) => ({ k: 'v' + p.id, lane: p.lane, ask: QUESTIONS[p.q], who: p.who, left: p.left, hope: p.end || p.a?.words.length ? 0 : clamp01(1 - (t - p.since) / live.patience), ...(p.left ? { say: ['gone'], wrong: true, done: true } : p.none ? { say: ['no', 'answer'], wrong: true, done: true } : p.a.words.length ? { say: p.a.words.map(wordOf), fresh: !p.end, tick: !!p.end && p.right, wrong: !begins(p), done: !!p.end } : { say: [] }) });
    const rows = people.filter((p) => p.lane >= 0), more = people.filter((p) => p.lane < 0 && !p.end).length, held = version === 2 && how.lock !== false ? rows.filter((p) => !p.end && !p.a.words.length && !now.includes(p.a)).sort((a, b) => a.since - b.since)[0] : null;
    return scene(room, {
      version, lanes: LANES, quick: true, walls, ells, talks: rows.map(row), card, lock: held?.lane, passes: now.map((a) => ({ wall: version < 2 ? a.customer : 'base', from: 'pv' + a.p.id, to: 'sv' + a.p.id, t: f, who: a.customer })).filter((_, i) => now[i].p.lane >= 0),
      full: version < 2 && shops.length >= ROOM_FOR, more: (p) => { const l = [], y = p.lanes[0] + p.lanes[1]; if (more) l.push({ k: 'more', at: [p.person - .2, y + (room.narrow ? .22 : .28)], text: `and ${more} more`, size: .95, align: 'left' }); return { labels: l }; }, away,
    });
  };

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    live.guess = guessing; if (pending && !guessing) run(pending); const is = (text, ...acts) => ({ text, acts });
    if (pending) { const [text, ...options] = GUESS[pending]; return { text, ask: true, acts: options.map((o, i) => [o, () => { const h = pending; run(h); asked = { pick: i }; }]) }; }
    if (act) return is({ crowd: 'Three more shops want a voice of their own: a robot, a yogi and a granny.', rush: 'Five people ask in the same second. Whoever waits too long for a first word goes away.', train: act.fits ? 'The butler learns his answers once more, while the others work.' : 'The butler wants to learn once more, on the same card.', base: 'The maker of the model has a better one. It takes the place of the old wall.' }[act.harm]);
    if (live.result) { const v = verdict(live.result, version); return { text: (asked ? `**${asked.ok ? 'Right.' : 'Not this time.'}** ` : '') + v.text, bad: live.result.broken > 0, acts: [...(refused.size && !learning.length ? [['Train them again', again]] : []), ...(v.go && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [])] }; }
    const l = learning[0]; if (l && l.run.t) return is(`${name(l.who)[0].toUpperCase() + name(l.who).slice(1)} learns. Step ${l.run.t} of ${l.run.steps}, right here in your browser.`);
    if (refused.size) return is('**The old strips do not fit the new wall.** Whoever asks now gets no answer.', ['Train them again', again]);
    const n = waiting().length; if (version === 2 && n > 3 && !task) return is('The strips can change only between two answers, and **the line grows.**', ['Try v3', () => to(3)]); if (version < 2 && n > 3) return is('One word a pass, and **the line grows.** Another wall does not make the card faster.');
    const words = ['Every voice has a whole wall on the card. The answers take turns, one word a pass.', 'Trained as thin strips, but pressed into walls. **On the card nothing is thin.**', task ? 'One wall for everybody. The strips change before every answer.' : 'One wall for everybody. The strips change before every answer, and whoever comes second waits.', 'All strips are on. **One pass gives everybody a word.**'];
    return is(words[version], ['Ask your bot', () => live.press('ask:you')]);
  };
  return live;
}
/* the question before each harm: the first answer has number 0. done() says which one was right */
const GUESS = {
  crowd: ['Three more shops want a voice of their own. **How many of them find room on the card?**', 'None', 'One', 'All three'],
  rush: ['Five people ask in the same second. **Does anybody go away before the first word?**', 'Nobody', 'Yes, some of them'],
  train: ['The butler wants to learn once more, on this card, while the others work. **Is there room for it?**', 'Yes', 'No'],
  base: ['The maker of the model has a better one, and it takes the place of the old. **How many voices still work?**', 'All of them', 'None'],
};

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => [String(r.broken), r.broken > 0, `${r.broken} let down`];

/* what came out, in words: { text, go } */
export function verdict(r, version) {
  const { harm, broken } = r;
  if (harm === 'crowd') return broken ? { text: `**${some(broken, 'shop goes', 'shops go')} home.** ${version ? 'The files are thin, but on the card' : 'On the card'} every voice is a whole wall, and four of them fill it.`, go: 2 } : { text: version < 2 ? 'Nobody new came. The card is full.' : '**All three find room.** Each of them brings 512 numbers. The wall is there already.' };
  if (harm === 'rush') return r.mixed ? { text: `**${some(r.mixed, 'person gets', 'people get')} the wrong voice.** Somebody else changed the strips in the middle of their answer.` } : broken ? { text: `**${some(broken, 'person goes', 'people go')} away.** The strips can change only between two answers, so all five stand in one line.`, go: 3 } : version < 2 ? { text: '**Nobody goes away.** The five answers take turns, so everybody has a first word soon. But every answer is slow now.' } : { text: version === 3 ? '**Nobody goes away.** One pass gives a word to all five of them.' : '**Nobody goes away.** But the last one had to wait for all the others.' };
  if (harm === 'train') return r.plain ? { text: '**The butler talks like everybody.** A hundred steps, and not one number in his strips has moved.' } : broken ? { text: `**No room, and the shop goes home.** ${version ? 'Its strips are thin, but they learn beside a whole wall: 6,144 numbers together.' : 'A training keeps four numbers for every weight: 16,384. That is the whole card.'}`, go: 2 } : { text: '**It fits, and nobody notices.** Only his strips have moved. The wall that all of them share is as it was.' };
  return broken ? { text: `**${broken === 1 ? 'The only voice is' : `All ${broken} voices are`} refused.** Strips fit only the wall they were trained on. On another one they would talk nonsense.` } : { text: '**Nobody notices.** Every voice has a wall of its own. So nobody gets the better one either.' };
}
