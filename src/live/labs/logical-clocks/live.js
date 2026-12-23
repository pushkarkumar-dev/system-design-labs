/* The same people under traffic, for "Break it" and the missions. They ask and answer all day, the paper moves on, and
   everything they write goes into the log. The clocks and the chat are in clocks.js; next to the stamps it knows what
   everybody had really read, so what is wrong here is counted and not assumed. Times are settings. */
import { LIMIT, YEAR, clockTime, createChat, knows, relation, size } from './clocks.js';
import { NAME, PEOPLE, picture } from './chat.js';

const STEP = .05, REMEMBER = 11, Q = 'Who ate my cake?', NICE = 'Nice day!', ME = 'It wasn’t me!';
const TALK = [[Q, ['Not me!', 'Which cake?']], ['Coffee?', ['Yes, please!', 'Tea for me.']], ['Is it raining?', ['A little.', 'Not here.']], ['Who has my pen?', ['I do, sorry.', 'Which pen?']], ['Lunch at one?', ['Fine!', 'Make it two.']], ['Is it Friday?', ['I wish.', 'Tomorrow!']]], LOST = ['What happened?', 'Hm?', 'About what?'], OPEN = ['ana', 'ben', 'ana', 'cem'];
const some = (n, one, many = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

/* late: seconds that a message takes from Ana to Cem. wrong: how wrong Ben's clock is. how: what a mission changed in the clocks (see clocks.js).
   same: the machine before the version switch was moved. record: check.mjs writes down everything that happens */
export function createLive({ version = 0, late = 3, wrong = -10, how = {}, same = null, random = Math.random, record = null } = {}) {
  const task = Object.keys(how).length > 0, live = { version, late, wrong, result: null };
  let chat, mail = [], jobs = [], left = 0, ids = 0, topic = 0, turn = 0, next = 0, talk = null, stuck = false, refused = [], quiet = false;
  let play = null, asked = null, guess = null, ask = false, shown = 0, events = [], look = null, note = null;

  /* ---------- the people ---------- */
  function begin(ahead) { record?.push('new'); chat = createChat(version, PEOPLE, { ahead, how, record }); chat.now = 10; mail = []; jobs = []; refused = []; talk = null; look = note = null; stuck = false; next = 10.5; }
  const normal = () => (task ? {} : { ben: live.wrong }), later = (s, fn) => jobs.push({ at: chat.now + s, fn }), lastOf = (p) => chat.events.findLast((e) => e.who === p && e.text)?.t ?? -9;
  function say(who, text, to = null) {
    const e = chat.write(who, text, to); events.push(['step', .4]); for (const p of PEOPLE) if (p !== who) mail.push({ k: ++ids, line: e, a: who, b: p, sent: chat.now, lands: chat.now + (who === 'ana' && p === 'cem' ? (stuck ? 60 : live.late) : .8 + random() * .35) });
    if (how.own && chat.lies().some((l) => l.line === e)) { const l = chat.lies().find((x) => x.line === e); live.result = { harm: null, broken: 1, version, who, line: e, cause: l.cause }; shown = 0; events.push(['no'], ['result', live.result]); } return e;
  }
  function land(m) {
    const e = chat.read(m.b, m.line); mail = mail.filter((x) => x !== m); if (!e) { refused.push(m.line.id); events.push(['off']); return; } events.push(['soft', .25]); if (quiet || !talk) return;
    /* somebody who reads an answer and has never seen the question asks what this is about */
    const to = m.line.to, seen = to && chat.events.some((x) => x.who === m.b && x.of === to); if (m.line === talk.line && talk.words.length && !talk.done.has(m.b)) { talk.done.add(m.b); const w = talk.words.shift(); later(1.3 + random() * .5, () => free(m.b, w, m.line)); } else if (to === talk.line && to.who !== m.b && !seen && !talk.done.has(m.b)) { talk.done.add(m.b); later(1.2 + random() * .4, () => free(m.b, LOST[topic % LOST.length], m.line)); }
  }
  const free = (p, w, to) => { if (chat.now - lastOf(p) < 1.35) later(.4, () => free(p, w, to)); else say(p, w, to); };
  function start1(who) { const [q, a] = TALK[topic++ % TALK.length], line = say(who, q); talk = { line, words: [...a], done: new Set([who]) }; next = chat.now + 5.4 + random() * 1.2; }

  begin(same ? { ...same.chat().ahead } : normal()); if (same) { chat.now = Math.floor(same.chat().now) + .5; next = chat.now + .3; }

  /* ---------- the clock ---------- */
  function step() {
    if (asked && guess === null) return; chat.now += STEP; for (const m of [...mail]) if (chat.now >= m.lands) land(m); for (const j of jobs.filter((x) => chat.now >= x.at)) { jobs = jobs.filter((x) => x !== j); j.fn(); }
    if (play) { if ((play.wait -= STEP) > 0) return; const a = play.acts[play.i++]; if (!a) return; play.wait = a.wait ?? 1; a.do?.(); if (a.text) play.text = typeof a.text === 'function' ? a.text() : a.text; if (a.ask && ask) { asked = a.ask; guess = null; } return; }
    if (live.result) return; if (chat.now > next && !(look && shown < 6)) { if (version && Math.max(...PEOPLE.map((p) => (version === 1 ? chat.clock(p).peek().n / 10 : version === 2 ? chat.clock(p).peek().seen[p] || 0 : 0))) > 95) { begin({ ...chat.ahead }); note = { text: 'A new day. **Everybody starts to count from zero again.**', until: 4 }; shown = 0; } start1(OPEN[turn++ % OPEN.length]); } if (!record) chat.forget(chat.now - 40);
  }
  live.tick = (dt) => { shown += dt; if (live.result && shown > REMEMBER) { live.result = null; begin(normal()); quiet = false; } if (look && shown > 9) look = null; if (note && shown > note.until) note = null; for (left += dt; left >= STEP; left -= STEP) step(); };

  /* ---------- the tests: small plays, always on a fresh morning ---------- */
  function begins(harm, acts) { live.result = null; asked = guess = null; quiet = true; look = note = null; play = { harm, acts: [...acts, { do: () => finish(harm) }], i: 0, wait: 0, text: '', add: {} }; }
  function finish(harm) { const r = { harm, version, ...play.add() }; r.guess = asked && guess !== null ? asked.right() === asked.options[guess][1] : null; play = null; asked = guess = null; live.result = r; shown = 0; events.push(['result', r]); }
  const clocks = version % 3 === 0;
  live.slow = () => {
    let q; begins('slow', [
      { do: () => begin({ ben: -10 }), text: `Ben’s clock is ten seconds slow.${clocks ? '' : ' **But nobody looks at a clock here.**'}`, wait: 1.3 },
      { do: () => { q = say('ana', Q); }, text: 'Ana asks: Who ate my cake?', wait: 2.3, ask: { text: 'Ana asks: Who ate my cake? **Where will Ben’s answer stand in the log?**', options: [['Below the question', 0], ['Above the question', 1]], right: () => (chat.wrong().length ? 1 : 0) } },
      { do: () => say('ben', 'Ask Cem.', q), text: 'Ben has read it, and answers: Ask Cem.', wait: 1.5 },
    ]); play.add = () => ({ broken: chat.wrong().length });
  };
  live.knew = () => {
    let n, q, m; begins('knew', [
      { do: () => { begin({}); stuck = true; n = say('ben', NICE); }, text: 'Ben wishes a nice day.', wait: .7 },
      { do: () => { q = say('ana', Q); }, text: 'Ana asks: Who ate my cake? **Her message to Cem gets stuck on the way.**', wait: 1.6 },
      { do: () => { m = say('cem', ME, n); }, text: 'Cem has not got the question. **And he writes: It wasn’t me.**', wait: 1.4, ask: { text: 'Cem has never seen the question, and writes: It wasn’t me. **Can the stamps prove that he had not read it?**', options: [['Yes', 1], ['No', 0]], right: () => (relation(version, q.stamp, m.stamp) === 'same' ? 1 : 0) } },
    ]); play.add = () => { const proof = relation(version, q.stamp, m.stamp) === 'same'; return { broken: proof ? 0 : 1, pair: { from: q.id, to: m.id, dash: !proof, no: proof } }; };
  };
  live.year = () => {
    let y; const gone = () => refused.includes(y?.id), jumped = (e) => (e.stamp.wall || 0) > chat.now + LIMIT; begins('year', [
      { do: () => begin({}), text: 'A fresh morning, and all clocks are right.', wait: .8 },
      { do: () => { chat.ahead.ana = YEAR; events.push(['off']); }, text: `Ana’s clock jumps to next year.${clocks ? '' : ' **But nobody looks at a clock here.**'}`, wait: 1.5 },
      { do: () => { y = say('ana', 'Happy New Year!'); }, text: 'She writes: Happy New Year.', wait: 1.8, ask: { text: 'With this clock she writes: Happy New Year. **Where will Ben’s answer stand in the log?**', options: [['Below her line', 0], ['Above her line', 1], ['He never gets her line', 2]], right: () => (gone() ? 2 : chat.wrong().length ? 1 : 0) } },
      { do: () => { chat.ahead.ana = 0; }, text: () => (gone() ? 'Ben and Cem have refused her line. Then her clock is set right.' : clocks ? 'Her clock is right again.' : 'Everybody has read it.'), wait: 1.3 },
      { do: () => say('ben', gone() ? NICE : 'Not yet!', gone() ? null : y), text: () => (gone() ? 'Ben has never got her line. He wishes a nice day.' : 'Ben answers: Not yet.'), wait: 1.5 },
      { do: () => say('cem', 'Is it Friday?'), text: 'And Cem writes: Is it Friday?', wait: 1.3 },
    ]); play.add = () => { const far = chat.events.filter((e) => e.text && e.who !== 'ana' && jumped(e)).length; return { broken: chat.wrong().length + far, far, gone: gone() }; };
  };
  live.when = () => {
    let q, a, hit = []; begins('when', [
      { do: () => { begin({}); q = say('ana', Q); }, text: 'Ana asks: Who ate my cake?', wait: 2 },
      { do: () => { a = say('ben', 'Ask Cem.', q); }, text: 'Ben answers: Ask Cem.', wait: 2 },
      { do: () => say('cem', ME, a), text: 'Cem writes: It wasn’t me.', wait: 1.4 },
      { do: () => { hit = chat.log().filter((e) => e.stamp.wall === Math.floor(a.t)); play.hit = hit.map((e) => e.id); }, text: () => `Now somebody wants to know: **What was written at ${clockTime(a.t)}?**`, wait: 1.6, ask: { get text() { return `Somebody wants to know what was written at ${clockTime(a.t)}. **Can this log tell?**`; }, options: [['Yes', 1], ['No', 0]], right: () => (hit.length ? 1 : 0) } },
    ]); play.add = () => ({ broken: hit.length ? 0 : 1, hit: hit.map((e) => e.id), time: clockTime(a.t) });
  };
  live.many = () => {
    let hi; const more = { do: () => { chat.crowd(Math.min(50, 997 - chat.joined)); events.push(['soft', .15]); play.text = `${some(3 + chat.joined, 'person', 'people')}, and everybody says hello.`; if (chat.joined < 997) play.i--; }, wait: .08 };
    begins('many', [
      { do: () => { begin({}); say('ben', 'Hello!'); }, text: 'Three people are here.', wait: .5 }, { do: () => say('cem', 'Hello!'), wait: 1.5 }, more,
      { do: () => {}, wait: .5, ask: { text: 'Now 1,000 people are here, and Ana writes: Hi. **How many numbers travel with it?**', options: [['One or two', 0], ['Three', 1], ['A thousand', 2]], right: () => { const n = size(version, hi.stamp); return n < 3 ? 0 : n < 10 ? 1 : 2; } } },
      { do: () => { hi = say('ana', 'Hi!'); }, text: 'Ana writes: Hi.', wait: 1.5 },
    ]); play.add = () => ({ broken: 0, size: size(version, hi.stamp) });
  };

  /* ---------- hands on the picture ---------- */
  live.can = (what) => !play && (!what.startsWith('say:') || chat.now - lastOf(what.slice(4)) > 1.35);
  live.press = (what) => {
    const [verb, x] = what.split(':'); if (live.result) { live.result = null; quiet = false; if (verb !== 'line') begin(normal()); } shown = 0;
    if (verb === 'line') { const id = +x; look = look?.id === id ? null : { id }; note = null; return; } look = null;
    if (verb === 'say') { talk = null; start1(x); note = null; return; }
    const off = !chat.ahead[x]; chat.ahead[x] = off ? -10 : 0; events.push([off ? 'off' : 'step', .5]); later(.9, () => free(x, off ? 'Still here!' : 'Better now.', null)); note = { text: off ? `${NAME[x]}’s clock is ten seconds slow now. ${version ? '**The next line still gets a higher stamp than everything that was read before it.**' : `**Watch where ${NAME[x]}’s next line goes.**`}` : `${NAME[x]}’s clock is right again.`, until: 6 };
  };
  live.changed = (id) => { if (id === 'wrong' && !play && !task) chat.ahead.ben = live.wrong; if (id === 'late') for (const m of mail) if (m.a === 'ana' && m.b === 'cem' && !stuck) m.lands = Math.max(chat.now + .2, Math.min(m.lands, m.sent + live.late)); };
  live.events = () => { const l = events; events = []; return l; };
  Object.defineProperties(live, { busy: { get: () => !!play } }); live.chat = () => chat;
  live.meters = () => { const w = chat.wrong().length, last = chat.events.findLast((e) => e.text), n = last ? size(version, last.stamp) : version === 3 ? 2 : version === 2 ? 3 : 1; return [[String(w), w > 0], [n.toLocaleString('en-US'), n > 100]]; };

  /* what the stamps say about the line that was pressed: which of the others did its writer know? */
  function judged() {
    const mine = chat.find(look.id), says = {}; if (!mine) return null; for (const e of chat.events) if (e.text && e !== mine) says[e.id] = version === 0 ? 'maybe' : version === 2 ? (knows(mine.stamp, e.stamp) ? 'yes' : 'no') : relation(version, e.stamp, mine.stamp) === 'before' ? 'maybe' : 'no'; return { id: look.id, says, mine };
  }
  live.view = (room) => {
    const log = chat.log(), bad = [...chat.wrong(log), ...(how.own ? chat.lies() : [])], v = room.narrow ? .95 : .8, r = live.result, last = chat.events.findLast((e) => e.text), young = last && chat.now - last.t < .8, eye = look && judged(), pointed = [...(r?.hit || play?.hit || [])];
    const s = {
      version, quick: true, dots: true, press: true, cake: r?.harm === 'knew' && !r.broken ? ['cem', 'slice'] : ['ana'], shift: chat.now * v, events: chat.events.map((e) => ({ ...e, back: (chat.now - e.t) * v })), log, walls: {}, ahead: { ...chat.ahead }, peek: {}, look: eye || undefined,
      flights: mail.map((m) => ({ k: m.k, line: m.line.id, a: m.a, b: m.b, t: (chat.now - m.sent) / (m.lands - m.sent) })), hurt: bad.map((w) => `log/${w.line.id}`),
      focus: eye ? [`log/${look.id}`] : pointed.length ? pointed.map((i) => `log/${i}`) : young && !r ? [`log/${last.id}`, `e/${last.id}`] : [], arrows: [...(r?.pair ? [r.pair] : []), ...bad.map((w) => ({ from: w.cause.id, to: w.line.id, bad: true }))],
      tags: { ...Object.fromEntries(refused.map((i) => [i, 'refused'])), ...(r?.harm === 'when' && r.broken ? Object.fromEntries(log.map((e) => [e.id, 'when?'])) : {}), ...(r && !r.harm ? { [r.line.id]: `0 for ${NAME[r.cause.who]}` } : {}) }, dim: refused.map((i) => `log/${i}`),
    };
    if (eye) for (const e of chat.events) if (e.id !== look.id && !eye.mine.knew.has(e.id) && version === 2) s.dim.push(`e/${e.id}`);
    for (const p of PEOPLE) { s.walls[p] = chat.now + (chat.ahead[p] || 0); s.peek[p] = chat.clock(p).peek(); } return picture(s, room);
  };

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task: hunt = false } = {}) => {
    ask = guessing && !hunt; const is = (text, ...acts) => ({ text, acts });
    if (asked && guess === null) return { text: asked.text, ask: true, acts: asked.options.map(([t], i) => [t, () => { guess = i; }]) };
    if (play) return is(play.text || 'A fresh morning.');
    if (live.result) { const v = verdict(live.result, version, how), g = live.result.guess; return { text: (g === null || g === undefined ? '' : g ? '**Right.** ' : '**Not this time.** ') + v.text, bad: v.bad, acts: v.go !== undefined && !hunt ? [[`Try v${v.go}`, () => to(v.go)]] : [] }; }
    if (look) { const e = chat.find(look.id); if (e) return is([`What had ${NAME[e.who]} read before this line? **Times can’t say anything about that.**`, `What had ${NAME[e.who]} read before this line? **Nothing with a higher number.** About the others v1 can’t say anything.`, `This is what ${NAME[e.who]} knew when that was written. **v2 can say it for every single line.**`, `What had ${NAME[e.who]} read before this line? **Nothing with a higher stamp.** About the others v3 can’t say anything.`][version]); }
    if (note) return is(note.text);
    if (hunt) return is(how.own ? 'Everybody reads everything in time, and every stamp is right. **Press people, or change how long a message takes.**' : 'Ben, Ana and Cem have clocks that are right. **What if one of them is not?**');
    if (!version) return chat.wrong().length ? is('What is red stands above the line that it answers. **Ben’s clock is slow.** Press a clock to change it.', ['Try v1', () => to(1)]) : is('The log is sorted by the clocks of the three. **Press a clock to set it back by ten seconds.**');
    return is(['', 'Every answer has a higher number than its question. **Press a line in the log to see what the numbers say about it.**', 'A stamp says for each person how much was known of them. **Press a line in the log to see what its writer knew.**', 'Ben’s clock is wrong, and the order is right. **Press a clock, a person, or a line in the log.**'][version]);
  };
  return live;
}

/* one field of the table of results: [what stands there, is it bad, the same in words] */
export function cell(r) {
  if (!r.harm) return null; if (r.harm === 'many') return [r.size.toLocaleString('en-US'), r.size > 100, `${some(r.size, 'number')} in every stamp`];
  if (r.harm === 'knew') return r.broken ? ['?', true, 'The stamps can’t tell'] : ['ok', false, 'The stamps prove it']; if (r.harm === 'when') return r.broken ? ['no', true, 'No stamp says what time it was'] : ['ok', false, 'The log finds the line'];
  return r.broken ? ['wrong', true, 'An answer stands above its question'] : ['ok', false, 'The order is right'];
}

/* what a test did, in words: { text, bad, go: the next version } */
export function verdict(r, version, how = {}) {
  const bad = r.broken > 0;
  if (!r.harm) return { text: `**This stamp tells a lie.** ${NAME[r.who]} answers ${r.line.to ? NAME[r.line.to.who] + '’s line, and that one' : 'a line that'} answers ${NAME[r.cause.who]}. But the stamp says that ${NAME[r.who]} has never heard of ${NAME[r.cause.who]}.`, bad };
  if (r.harm === 'slow') return bad ? { text: '**The answer stands above the question.** His clock says that he wrote it before she asked.', bad, go: 1 } : { text: ['', '**The answer stands below the question.** Its number is higher, because the question brought its number along.', '**The answer stands below the question.** Its stamp knows everything that the question knew, and more.', '**The answer stands below the question.** Ben took over the higher time and counted on from there.'][version] };
  if (r.harm === 'knew') return bad ? { text: `**No.** ${version ? 'The stamp of the question is lower. That only says that he may have read it.' : 'The question has an earlier time. That says nothing about what he had read.'}`, bad, go: version === 3 ? undefined : 2 } : { text: '**Yes. There is a 0 for Ana in his stamp.** He had never got her question, and still he knows about it.' };
  if (r.harm === 'year') {
    if (how.trust && r.far) return { text: `**Ana’s clock is right again, and the others are a year ahead.** ${some(r.far, 'line')} of Ben and Cem got next year’s time.`, bad };
    if (bad) return { text: '**Her line will stand at the end of the log for a whole year.** Everything that is written from now on goes above it.', bad, go: 1 };
    return { text: version === 3 ? '**Ben and Cem have refused her line, and their clocks stay right.** Only Ana’s own phone believes in next year until it is started again.' : '**Nothing happens.** These stamps don’t know what time it is, so no clock can harm them.' };
  }
  if (r.harm === 'when') return bad ? { text: `**No.** The stamps have an order, but no time. Nobody can find ${r.time} in them.`, bad, go: 3 } : { text: `**Yes, there it is.** The stamps have a time, so everything around ${r.time} can be found.${version ? ' And the order is right as well.' : ''}` };
  return r.size > 100 ? { text: `**${some(r.size, 'number')} for a short Hi.** Every message now carries a number for everybody who has ever written.`, bad: true, go: 3 } : { text: `**${some(r.size, 'number')}.** This stamp stays the same size, however many people there are.` };
}
