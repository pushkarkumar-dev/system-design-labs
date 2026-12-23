/* The doors under traffic, for "Break it" and the missions. A minute takes 12 seconds here: that is a setting of this
   simulation. The doors are real (limits.js): they decide who gets in, and the judge counts what is on the belt.
   Every try is written down. So when the version changes, the same tries go through the other door once more. */
import { LIMIT, MINUTE, createDoor, createRedis, second, worst } from './limits.js';
import { flight, plan, scene } from './picture.js';
import { walls } from './story.js';

const S = 1000, FAST = 5, SLOW = .4, RUSH = 75, PATIENT = 10;             // seconds of the machine in one second of the visitor: always, with a crowd at the door, on the way to the right moment, one bot for a minute
const FLY = .7, SWARM = .42, LAND = .32, ASK = .24, SILENT = .5;         // seconds of the visitor: from the bot to the door, the same in a swarm, from the door to the belt, a question to Redis, nobody answers
const BELT = 90 * S, BOOK = 150 * S, REMEMBER = 14, CROWD = 20;          // how long a stone and a try are kept, how long a result stays, how many come when the bot is pressed
const TITLE = { wait: 57, doors: 20, restart: 20, redis: 20 };           // the second of the minute in which each disaster begins

/* how: what a mission changed in the code (see createDoor). same: the machine before the version switch was moved */
export function createLive({ version = 1, rate = 20, silent = 'in', how = {}, same = null, random = Math.random } = {}) {
  const live = { version, rate, silent, result: null }, task = Object.keys(how).length > 0;
  let now = 200 * S, key = 'bot 0', bots = 0, ids = 0, next = 0, book = [];                 // the clock, who tries, when the next one comes, every try: { t, k, door } or { t, what }
  let doors = [], redis = null, stones = [], flying = [], refused = 0, level = [], away = false;
  let todo = [], mode = '', goal = Infinity, harm = null, guess = null, shown = 0, beaten = 0, thud = 0, pressed = false, broke = [], events = [];
  const gap = () => (live.rate > 0 ? MINUTE / live.rate : Infinity), swarm = () => flying.some((q) => q.swarm), four = () => (version === 3 ? 4 : 1);
  const build = (n) => { redis = version === 3 ? createRedis() : null; doors = Array.from({ length: n }, () => createDoor(version, { how, redis, open: live.silent === 'in' })); level = doors.map((d) => d.level(key, now)); };
  const land = (q, a, fly) => { if (a.ok) stones.push({ k: q.k, t: q.t, lane: redis ? 0 : q.door, door: q.door, loose: !!a.silent, harm: q.harm, fly }); else refused++; return a.ok; };
  const happen = (what) => { if (what === 'restart') doors.forEach((d) => d.restart()); if (what === 'dark' && redis) redis.off = true; };
  /* the whole book once more, from its first line, through the doors of this version */
  function replay(n = four()) { build(n); stones = []; refused = 0; for (const q of book) if (q.what) happen(q.what); else land(q, doors[q.door].allow(key, q.t), 1); stones = stones.filter((o) => o.t > now - BELT); level = doors.map((d) => d.level(key, now)); }

  if (same) {
    const w = same.world(), had = w.doors, n = version === 3 || (same.result?.harm === 'doors') ? 4 : 1; ({ now, key, bots, ids, next } = w); book = w.book.map((q, i) => (q.what || (had === 4 && n === 4) ? q : { ...q, door: n === 4 ? i % 4 : 0 }));
    replay(n); broke = w.stones.filter((o) => !stones.some((x) => x.k === o.k)).map((o) => o.k); if (same.result) { harm = same.result.harm; judge(); }
  } else { for (let t = MINUTE; t < now; t += gap()) book.push({ t, k: 'q' + ids++, door: ids % four() }); replay(); next = book.length ? book.at(-1).t + gap() : Infinity; }
  live.world = () => ({ now, key, bots, ids, next, book, stones, doors: doors.length });

  /* another bot, that no door has seen yet: an empty belt and an empty book */
  function fresh(n = four()) { key = 'bot ' + ++bots; book = []; stones = []; flying = []; refused = 0; beaten = 0; live.result = harm = guess = null; away = false; todo = []; mode = ''; goal = Infinity; build(n); next = live.rate > 0 ? now + Math.min(gap(), 2 * S) : Infinity; }

  /* ---------- tries on their way ---------- */
  const send = (door, more = {}) => { const q = { k: 'q' + ids++, door, t: 0, age: -(more.wait || 0), high: .25, ...more }; flying.push(q); return q; };
  /* many at once. One goes through the door after the other. Without its lock, up to four look at the lamps in the same moment */
  function crowd(n, door = null, more = {}) { for (let i = 0, row = 0; i < n; row++) { const size = how.lock === false ? 1 + Math.floor(random() * 4) : 1, team = {}; for (let j = 0; j < size && i < n; j++, i++) send(door ?? i % doors.length, { swarm: true, wait: row * .034, team: size > 1 ? team : null, high: .15 + random() * 1.5, ...more }); } events.push(['soft', .6]); }
  function ask(l) {
    for (const q of l) { q.t = now; book.push({ t: now, k: q.k, door: q.door, harm: q.harm }); } const d = doors[l[0].door], all = l.length > 1 ? d.together(key, now, l.length) : [d.allow(key, now)];
    l.forEach((q, i) => { q.gone = true; if (land(q, all[i], 0)) events.push(['soft', .28]); else { broke.push(q.k); events.push(['step', .12]); } });
  }
  function travel(dt) {
    const come = []; for (const q of flying) { q.age += dt; if (q.age < (q.swarm ? SWARM : FLY)) continue; if (redis && (q.asks = (q.asks || 0) + dt) < (redis.off ? SILENT : ASK)) continue; come.push(q); }
    for (const q of come) if (!q.gone) ask(q.team ? come.filter((x) => x.team === q.team) : [q]); flying = flying.filter((q) => !q.gone);
    for (const o of stones) if (o.fly < 1) o.fly = Math.min(1, o.fly + dt / LAND);
  }

  /* ---------- breaking it: a list of things to do, each of them says when it is over ---------- */
  const rush = (sec) => () => { if (mode !== 'rush') { mode = 'rush'; goal = Math.floor(now / MINUTE) * MINUTE + sec * S; if (goal < now + 2 * S) goal += MINUTE; } if (now < goal) return false; goal = Infinity; mode = 'run'; return true; };
  const question = () => { if (guess === null) { mode = 'ask'; return false; } mode = 'run'; return true; }, quiet = () => !flying.length && stones.every((o) => o.fly === undefined || o.fly >= 1);
  const pause = (sec) => { let end = 0; return () => { if (!end) { end = now + sec * S; mode = 'one'; } if (now < end) return false; mode = 'run'; return true; }; };
  const once = (fn) => () => { fn(); return true; }, note = (what) => { book.push({ t: now, what }); happen(what); events.push(['off']); }, mine = { harm: true };
  function begin(id, n, ...list) { fresh(n); harm = id; next = Infinity; todo = [rush(TITLE[id]), ...list, quiet, once(() => { judge(); mode = ''; next = now + Math.min(gap(), 3 * S); })]; }
  live.wait = () => { let end = 0, i = 0, from = 0; begin('wait', four(), question, once(() => crowd(10, null, mine)), () => !swarm(), once(() => { mode = 'one'; from = now; end = now + 60 * S; }), () => { while (now < end && now > from + i * S) send(i++ % doors.length, { ...mine, high: .1 + (i % 3) * .3 }); return now >= end; }); };
  live.doors = () => begin('doors', 4, question, once(() => { for (let d = 0; d < 4; d++) crowd(10, d, mine); }));
  live.restart = () => begin('restart', four(), once(() => crowd(10, null, mine)), quiet, once(() => { note('restart'); away = true; }), question, pause(6), once(() => { away = false; crowd(10, null, mine); }));
  live.redis = () => begin('redis', four(), once(() => note('dark')), question, once(() => crowd(CROWD, null, mine)));

  /* the judge looks at the tries of the disaster only. In a mission it counts what the untouched code would not do */
  function judge() {
    const l = stones.filter((o) => o.harm), b = worst(l.map((o) => o.t)), usual = task ? { wait: [20, 19, 10, 10], doors: [40, 40, 40, 10], restart: [20, 20, 20, 10], redis: [10, 10, 10, 20] }[harm][version] : LIMIT;
    live.result = { harm, version, worst: b.n, first: b.from, last: b.to, broken: Math.max(0, b.n - usual), out: !b.n, right: guess === null || guess === true ? null : guess === (harm === 'restart' ? b.n - 10 : b.n) }; shown = 0; events.push(['result', live.result]);
  }
  /* what the visitor does alone. The glass of v1 promises something else than the others: never more than ten at once */
  function watch() {
    if (harm || flying.length) return; const l = stones.map((o) => o.t), n = worst(l).n, many = version === 1 && task ? worst(l, 2 * S).n : n; if (n <= LIMIT && many <= LIMIT) { beaten = 0; return; }
    if (many > Math.max(beaten, LIMIT)) { if (!task) events.push([version === 1 ? 'no' : 'result', { worst: many, broken: many - LIMIT }]); else { const b = worst(l); live.result = { worst: b.n, first: b.from, last: b.to, broken: many - LIMIT }; shown = 0; events.push(['result', live.result]); } } beaten = Math.max(beaten, many);
  }

  /* ---------- the clock: dt is seconds of the visitor ---------- */
  live.tick = (dt) => {
    const was = now; travel(dt); if (todo.length && todo[0]()) todo.shift(); const speed = mode === 'ask' ? 0 : mode === 'rush' ? RUSH : swarm() ? SLOW : mode === 'one' ? PATIENT : mode ? 1 : live.result ? 1 : FAST; now = Math.min(goal, now + dt * S * speed);
    while (now >= next) { next += gap(); if (!mode && flying.length < 40) send(ids % doors.length); } if (Math.floor(now / MINUTE) > Math.floor(was / MINUTE) && !version) { thud = 1; if (mode !== 'rush') events.push(['step', .45]); }
    doors.forEach((d, i) => { const l = d.level(key, now); level[i] += (l - level[i]) * Math.min(1, dt * 11); if (Math.abs(l - level[i]) < 50) level[i] = l; }); stones = stones.filter((o) => o.t > now - BELT); if (!harm) book = book.filter((q) => q.t > now - BOOK); watch(); if (live.result?.harm && !mode && (shown += dt) > REMEMBER) fresh();
  };
  live.events = () => { const l = events; events = []; return l; };
  live.changed = (id) => { if (id === 'rate' && !mode) next = live.rate > 0 ? Math.min(next, now + Math.min(gap(), 1.5 * S)) : Infinity; if (id === 'silent') for (const d of doors) d.open = live.silent === 'in'; };
  live.can = (what) => what === 'bot' && !mode && flying.length < 6; live.press = (what) => { if (!live.can(what)) return; if (live.result) fresh(); pressed = true; crowd(CROWD); };
  Object.defineProperties(live, { busy: { get: () => !!mode } });
  /* [what stands there, is it bad], in the order of lab.meters */
  live.meters = () => { const last = stones.filter((o) => o.t > now - MINUTE).length, a = doors[0].peek(key, now); return [[String(last), last > LIMIT], [String(refused), false], [a.silent ? 'nobody knows' : a.ok ? 'now' : `in ${Math.ceil(a.wait / S)} s`, !!a.silent]]; };

  /* ---------- the picture ---------- */
  live.view = (room) => {
    const p = plan({ doors, redis }, room.narrow), l = stones.map((o) => o.t), b = live.result && !mode ? { n: live.result.worst, from: live.result.first, to: live.result.last } : harm || flying.length ? null : worst(l), dark = redis?.off, edge = (d) => (version === 0 ? d.reach(now) : now - 60.5 * S);
    const state = {
      version, now, quick: true, ms: 1, arc: false, wallMs: mode === 'rush' ? 90 : 330, act: flying.length ? .9 : .25, press: 'bot', says: !pressed && !harm && !room.narrow ? ['Press me', 'plain'] : undefined, redis: redis ? { off: redis.off } : null,
      doors: doors.map((d, i) => ({ used: d.used(key, now), level: level[i], ms: 1, hot: !away && !(dark ? d.open : d.peek(key, now).ok), off: away, over: version === 1 && level[i] > d.full - 60 })), stones: stones.map((o) => ({ ...o, ms: 1 })),
      tries: flying.filter((q) => q.age >= 0).map((q) => ({ k: q.k, ms: 1, at: flight(p, q.door, Math.min(1, q.age / (q.swarm ? SWARM : FLY)), q.high * p.big * .7) })),
      sends: redis && !dark ? flying.filter((q) => q.asks > 0).map((q) => ({ k: 's' + q.k, from: 'door:' + q.door, to: 'redis', t: Math.min(1, q.asks / ASK) })) : [], light: version === 1 ? null : redis ? [dark ? null : edge(doors[0])] : doors.map(edge), reach: version === 1 ? null : doors.map((d) => d.reach(now)),
      ...(version ? {} : { walls: walls(now + 1.6 * S), next: walls(now + 1.6 * S).at(-1) + MINUTE }), judge: b && b.n && (live.result || b.n > LIMIT) ? { first: b.from, last: b.to, n: b.n, bad: b.n > LIMIT } : null, crash: broke.length ? broke : undefined, jolt: thud ? .35 : undefined,
    };
    broke = []; thud = 0; return scene(state)(room);
  };

  /* ---------- in words: { text, bad, acts: [[words, what it does]], ask } ---------- */
  live.tell = ({ guessing = false, to = () => {}, task: mission = false } = {}) => {
    const go = ['Twenty tries at once', () => live.press('bot')], is = (text, ...acts) => ({ text, acts });
    if (mode === 'ask') { const [text, q, options] = asks(harm, version); if (!guessing || guess !== null) return is(text, ['Let it try', () => { guess = true; }]); return { text: `${text} **${q}**`, ask: true, acts: options.map(([t, n]) => [t, () => { guess = n; }]) }; }
    if (mode === 'rush') return is('Time runs ahead to the right moment. This bot is new, and no door has seen it yet.');
    if (mode) return is(harm === 'wait' && mode === 'one' ? 'Now it tries once a second, for a whole minute.' : harm === 'restart' && guess === null ? 'Ten tries at once. All of them get in, and the door is closed.' : away ? 'It starts again.' : 'All of them try at once.');
    if (live.result?.harm) { const v = verdict(live.result, live.silent); return { text: (live.result.right === null ? '' : live.result.right ? '**Right.** ' : '**Not this time.** ') + v.text, bad: v.bad, acts: v.go && !mission ? [[`Try v${v.go}`, () => to(v.go)]] : [] }; }
    const n = worst(stones.map((o) => o.t)).n; if (mission) return is(version === 1 ? 'This glass may give ten tries at once, and never more. **Can you get eleven in?**' : 'The light reaches 60 seconds back, and the door stops at ten. **Can you get eleven in?**', go);
    if (n > LIMIT && !flying.length) return { text: version === 0 ? `**${n} in 60 seconds.** Some came before the wall, and some behind it. Each minute looks fine to the door.` : `**${n} in 60 seconds.** The glass was full, and while they drank it went on dripping.`, bad: true, acts: [[`Try v${version + 1}`, () => to(version + 1)], go] };
    return is(version === 0 ? 'At every full minute a wall comes down, and the door forgets. **Can you get more than ten in within 60 seconds?**' : version === 1 ? 'Time drips into the glass, and every try drinks six seconds of it. **Slow the bot down until the glass is full. Then send twenty.**' : version === 2 ? 'The light always reaches 60 seconds back. **Send twenty whenever you like. It stays at ten.**' : 'Four doors ask one belt, and it is in Redis. **Send twenty whenever you like. It stays at ten.**', go);
  };
  return live;
}

/* before a disaster: [what happens, the question, the answers] */
function asks(harm, version) {
  if (harm === 'wait') return ['Three seconds before the full minute this bot sends ten tries at once, and then one every second.', 'How many get in within 60 seconds?', [['Ten', 10], ['Nineteen', 19], ['Twenty', 20]]];
  if (harm === 'doors') return [version === 3 ? 'The shop has four doors. The bot sends ten tries to each of them.' : 'The shop opens four doors. Each one is like the first. The bot sends ten tries to each of them.', 'How many get in?', [['Ten', 10], ['Twenty', 20], ['Forty', 40]]];
  if (harm === 'restart') return [version === 3 ? 'Ten are in, and then all four doors start again. The bot has ten more tries.' : 'Ten are in, and then the door starts again. The bot has ten more tries.', 'How many of these get in?', [['None', 0], ['Five', 5], ['All ten', 10]]];
  return [version === 3 ? 'Redis is dark, and no door can ask it. The bot sends twenty tries at once.' : 'Redis is dark. This door has never asked it. The bot sends twenty tries at once.', 'How many get in?', [['None', 0], ['Ten', 10], ['All twenty', 20]]];
}
/* one field of the table of results: [what stands there, is it bad, the same in words] */
export const cell = (r) => (r.harm ? [String(r.worst), r.worst > LIMIT || r.out, r.out ? 'Nobody gets in, not even you' : `${r.worst} tries within 60 seconds`] : null);
/* what came out, in words: { text, bad, go } */
export function verdict(r, silent) {
  const { harm, version: v } = r, n = `**${r.worst} in 60 seconds.**`, bad = r.worst > LIMIT || r.out;
  if (harm === 'wait') return v === 0 ? { text: `${n} Ten before the wall, and ten behind it. Each minute looks fine to the door.`, bad, go: 1 } : v === 1 ? { text: `${n} Ten at once from the full glass, and nine more while it dripped.`, bad, go: 2 } : { text: `${n} The light still reaches all of them, so the door says no until they leave it.`, bad };
  if (harm === 'doors') return v < 3 ? { text: `${n} Each door let ten in, and none of them knows what the others did.`, bad, go: 3 } : { text: `${n} All four doors ask the same belt. It does not matter which one the bot takes.`, bad };
  if (harm === 'restart') return v < 3 ? { text: `${n} The memory was in the door. After the restart it has never seen this bot.`, bad, go: 3 } : { text: `${n} The doors have forgotten everything. But the belt is in Redis, and it is still there.`, bad };
  if (v < 3) return { text: `${n} This door asks nobody, so nothing has changed for it.`, bad }; return silent === 'in' ? { text: '**All twenty got in.** Nobody counts, and these doors let everybody in then. Is that what you want at a login? You can change it below.', bad } : { text: '**Nobody got in.** The bot is out, and so are you: no one can log in until Redis is back.', bad };
}
