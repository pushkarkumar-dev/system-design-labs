/* Four nights in the same house, one for each version. Everything that happens comes from rooms.js: how long somebody waits, which
   room is free, and which number is on a ticket. */
import { createRuntime } from './rooms.js';
import { look, scene } from './picture.js';

const dice = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const HOUR = 3600e3, TEN = Array.from({ length: 10 }, (_, i) => `k${i}`), NAME = { ana: 'Ana', ben: 'Ben', cleo: 'Cleo', dan: 'Dan', eve: 'Eve' };
const out = (who) => ({ who, tag: [`${NAME[who]}: is 7 a prime?`, 'plain'] });

function episode(version) {
  const r = createRuntime({ version, random: dice(version * 31 + 5) }), steps = [], shelf = []; let moon = .1, grid = 3;
  const step = (say, at, { sound = 'step', key = false, ask, ...x } = {}) => { moon = x.moon ?? moon; grid = x.grid ?? grid; const s = { say, at, sound, key, ask, view: scene(r, { tickets: shelf, ...x, moon, grid }) }; steps.push(s); return s; };
  const come = (...who) => who.map((w) => { const c = r.call({ who: w, name: NAME[w], asks: 7 }); return c; }), done = (...calls) => shelf.push(...calls.sort((a, b) => a.end - b.end || a.id - b.id));
  /* the rooms as they are, without the people: somebody has left, and the light is still on */
  const empty = () => r.rooms.map((q) => ({ ...look(r, q), call: null }));
  return { r, steps, shelf, step, come, done, empty, after: (ms) => r.until(r.now + ms), end: (say, go, bad = true) => ({ steps, end: { say, go, bad } }) };
}
const many = (from, to) => TEN.slice(from, to).map((who) => ({ who }));

/* v0: a new room for every call */
function v0() {
  const { r, step, come, done, empty, after, end } = episode(0), copies = [0, 1, 2].map((i) => ({ id: `s${i}`, place: i, opening: false, fill: 1, photo: false, number: null, call: null }));
  step('Night. **Three copies of a program run, and nobody calls.**', null, { rooms: copies });
  step('So we switch them off. **From now on, a room opens only when somebody calls.**', null, { sound: 'off', key: true, moon: .2 });
  step('Ana calls. Her question: is 7 a prime?', null, { street: [out('ana')] });
  const [ana] = come('ana'); after(1);
  step('A window opens for her. **But the room is empty.**', ['v0', 'room, err := r.open()', 'r.open()'], { watch: [0, 'Ana waits'] });
  after(798); step('First the function tries out all the numbers, and writes a table. **That takes 800 ms.**', ['init', 'for n := 2; n <= limit; n++ {', 'n <= limit'], { watch: [800, 'Ana waits'], run: { wait: 0, ms: 1800 }, key: true });
  after(31); step('Now it is quick. One look at the table: **yes, 7 is a prime.**', ['v0', 'return r.do(ctx, room, input)', 'r.do('], { watch: [850, 'Ana waits'], run: { wait: 0, ms: 300 } });
  const lit = empty().map((q) => ({ ...q, fill: 1 })); after(20); done(ana);
  step(`She has waited **${ana.ms} ms**. Her ticket has a number that nobody else should have.`, ['init', 'return &State{Prime: prime, Random: newRandom()}', 'newRandom()'], { rooms: lit, watch: [ana.ms, 'Ana waited'], sound: 'hit' });
  step('And now v0 throws the room away, **with the table in it.**', ['v0', 'defer room.Close()', 'room.Close()'], { broke: lit.map((q) => q.id), sound: 'off', key: true });
  after(1000); step('Ben comes a second later. He has the same question.', null, { street: [out('ben')] });
  const [ben] = come('ben'); after(830);
  const s = step('**850 ms again.** A new room, and the same table from nothing.', ['init', 'for n := 2; n <= limit; n++ {', 'n <= limit'], { watch: [850, 'Ben waits'], run: { wait: 480, ms: 1500 }, sound: 'no', key: true, ask: { text: 'Ana has asked the same thing a second ago. **How long does Ben wait?**', options: [['50 ms', 50], ['400 ms', 400], ['850 ms', 850]] } });
  after(30); s.ask.truth = ben.ms; done(ben); const three = come('cleo', 'dan', 'eve'); after(799);
  step('Three more come together. **Three rooms, three empty walls.**', ['v0', 'room, err := r.open()', 'r.open()'], { watch: [800, 'all three wait'], run: { wait: 480, ms: 1500 } });
  after(60); done(...three); step('Five people, and the same table five times. **Each one was thrown away after a single look.**', ['v0', 'defer room.Close()', 'room.Close()'], { watch: [850, 'everybody waits'], sound: 'no' });
  return end('<b>Everybody waits 850 ms, for an answer that takes 50.</b> What if the light stays on?', 'Next: v1, leave the light on');
}

/* v1: the room stays open. That helps the next one, not a crowd, and not the first one after a silence */
function v1() {
  const { r, step, come, done, after, shelf, end } = episode(1), [ana] = come('ana'); after(851); done(ana);
  step('The same house, and Ana was here. **But this time the light stays on.**', ['v1', 'r.giveBack(room)', 'r.giveBack(room)']);
  after(900); const [ben] = come('ben'); after(30);
  step('Ben comes. The room is open, and the table hangs on the wall.', ['v1', 'room := r.takeFree()', 'r.takeFree()'], { watch: [50, 'Ben waits'], run: { wait: 500, ms: 260 } });
  after(30); done(ben); step(`**${ben.ms} ms instead of ${ana.ms}.** Nobody had to write anything.`, ['v1', 'r.giveBack(room)', 'r.giveBack(room)'], { watch: [ben.ms, 'Ben waited'], sound: 'yes', key: true });
  after(900); const three = come('cleo', 'dan', 'eve'); after(30);
  step('Three come together. **A room takes one caller at a time,** so two new ones open.', ['v1', 'if room, err = r.open(); err != nil {', 'r.open()'], { watch: [30, 'two have to wait'], run: { wait: 400, ms: 300 } });
  after(860); done(...three); step('Now three rooms are open, and three tables hang on the walls.', ['v1', 'r.giveBack(room)', 'r.giveBack(room)'], { sound: 'soft' });
  after(500); shelf.length = 0; step('Then ten people come, all at the same moment.', null, { grid: 10, street: many(0, 10), sound: 'ride', key: true });
  const ten = come(...TEN), wait = ten.filter((c) => c.from === 'init').length; after(30);
  step(`**${wait === 7 ? 'Seven' : wait}.** Three find a light on. The others stand in empty rooms.`, ['take', 'if last < 0 {', 'last < 0'], { watch: [30, 'seven wait'], run: { wait: 450, ms: 200 }, ask: { text: 'Three rooms are open, and ten people come. **How many of them have to wait for a table?**', options: [['None', 0], ['Three', 3], ['Seven', 7], ['Ten', 10]], truth: wait } });
  after(769); done(...ten.filter((c) => c.end)); step('Three are gone after 50 ms. **Seven tables are written from nothing.**', ['init', 'for n := 2; n <= limit; n++ {', 'n <= limit'], { watch: [800, 'seven wait'], run: { wait: 0, ms: 1800 } });
  after(60); done(...ten.filter((c) => !shelf.includes(c))); step('An open room helps the next caller. **It does not help a crowd.**', ['take', 'r.free = r.free[:last]', 'r.free[:last]'], { watch: [850, 'seven waited'], sound: 'no', key: true });
  after(HOUR / 2); step('Ten lights, and nobody calls. A room costs money, **so after a minute without work it is closed.**', ['old', 'r.free[0].Close()', 'r.free[0].Close()'], { moon: .5, sound: 'off', key: true });
  after(HOUR / 2); step('An hour later Ana is back, **and all the windows are dark.**', null, { moon: .9, grid: 3, street: [out('ana')] });
  come('ana'); after(830); step('**850 ms again,** as if nobody had ever been here.', ['v1', 'if room, err = r.open(); err != nil {', 'r.open()'], { watch: [850, 'Ana waits'], run: { wait: 480, ms: 1500 }, sound: 'no' });
  return end('<b>A light that is on helps the next one.</b> Not a crowd, and not the first one after a silence.', 'Next: v2, take a photo');
}

/* v2: a new room begins with the photo of a finished one. The dice are on the photo, too */
function v2() {
  const { r, step, come, done, after, shelf, end } = episode(2), number = r.next(r.photo), first = { id: 'first', place: 1, opening: false, fill: 1, photo: false, number, call: null };
  step('Nobody has called yet. But we open one room, **and let it write its table in peace.**', ['photo', 'state := f.Init()', 'f.Init()'], { photo: false, rooms: [first], run: { wait: 250, ms: 1700 } });
  step('Then we take a photo. **Everything in the room is on it:** the table, and the number of the next ticket.', ['photo', 'return gob.NewEncoder(photo).Encode(state)', 'Encode(state)'], { rooms: [first], flash: 'rfirst', sound: 'hit', key: true });
  step('The room is closed again. **The photo stays on the wall.**', null, { sound: 'off' });
  const [ana] = come('ana'); after(99);
  step('Ana calls. Her room unfolds from the photo, **and the table is there already.**', ['unfold', 'err := gob.NewDecoder(photo).Decode(state)', 'Decode(state)'], { watch: [100, 'Ana waits'], run: { wait: 200, ms: 700 }, key: true });
  after(60); done(ana); step(`One look, and she is done. **${ana.ms} ms instead of 850.**`, null, { watch: [ana.ms, 'Ana waited'], sound: 'yes' });
  after(HOUR); shelf.length = 0; step('An hour later everything is dark. **Ten people come at the same moment.**', null, { moon: .8, grid: 10, street: many(0, 10), sound: 'ride' });
  const ten = come(...TEN); after(99); step('**Ten rooms from one photo.** After 100 ms every one of them has its table.', ['unfold', 'err := gob.NewDecoder(photo).Decode(state)', 'Decode(state)'], { watch: [100, 'all ten wait'], run: { wait: 200, ms: 900 }, key: true });
  after(60); done(...ten); const all = new Set(ten.map((c) => c.number)).size;
  step(`**${all === 1 ? 'One' : all}.** All ten tickets say ${number}, and Ana has that number, too.`, ['init', 'return &State{Prime: prime, Random: newRandom()}', 'newRandom()'], { watch: [150, 'all ten waited'], sound: 'no', key: true, ask: { text: 'Every ticket should have a number of its own. **How many different numbers are on these ten?**', options: [['One', 1], ['Five', 5], ['Ten', 10]], truth: all } });
  step('The dice are on the photo, too. **Every copy rolls what the first room would have rolled.**', ['init', 'return &State{Prime: prime, Random: newRandom()}', 'Random: newRandom()'], { focus: 'photo', sound: 'soft' });
  return end('<b>Fast for everybody, and the same number for everybody.</b> With passwords or orders that is a disaster.', 'Next: v3, new dice');
}

/* v3: between the photo and the first call, a room may make new what has to be different */
function v3() {
  const { r, step, come, done, after, end } = episode(3), number = r.next(r.photo);
  step('The same photo. **And again ten people at the same moment.**', null, { grid: 10, street: many(0, 10) });
  const ten = come(...TEN); after(99); step(`Ten rooms unfold. **Right now every one of them would give number ${number}.**`, ['fresh', 'state, err := fromPhoto(photo)', 'fromPhoto(photo)'], { watch: [100, 'all ten wait'], run: { wait: 200, ms: 900 }, focus: 'photo' });
  after(2); step('New: before the first look at the table, **every room gets new dice.**', ['fresh', 'f.Restored(state)', 'f.Restored(state)'], { watch: [100, 'all ten wait'], sound: 'hit', key: true, focus: 'dice' });
  after(60); done(...ten); const all = new Set(ten.map((c) => c.number)).size; step(`Ten tickets, **${all === 10 ? 'ten' : all} different numbers.** And nobody has waited for a table.`, ['again', 's.Random = newRandom()', 'newRandom()'], { watch: [150, 'all ten waited'], sound: 'yes', key: true });
  after(HOUR * .6); step('An hour of silence. The lights go out, **and nobody pays for empty rooms.**', null, { moon: .85, sound: 'off' }); after(HOUR * .4);
  const [ana] = come('ana'); after(130); const s = step('**150 ms.** The house was dark, but the photo hangs on the wall.', ['fresh', 'state, err := fromPhoto(photo)', 'fromPhoto(photo)'], { grid: 3, moon: .9, watch: [150, 'Ana waits'], run: { wait: 400, ms: 800 }, sound: 'yes', key: true, ask: { text: 'All the windows are dark, and Ana comes back. **How long does she wait?**', options: [['50 ms', 50], ['150 ms', 150], ['850 ms', 850]] } });
  after(30); s.ask.truth = ana.ms; done(ana); after(400); const [ben] = [r.call({ who: 'ben', name: 'Ben', asks: 0, kind: 'crash' })]; const room = ben.room; after(20);
  step('Ben takes the room after her. **But his question crashes the function.**', ['use', 'output, err := r.do(ctx, room, input)', 'r.do('], { tags: { ben: ['?!', 'bad'] }, sound: 'soft' });
  after(40); done(ben); step('The room breaks, and Ben gets an error. **It is his room only.** Nobody else notices.', ['use', 'room.Close()', 'room.Close()'], { broke: [room.id], sound: 'off', key: true });
  after(300); const [cleo] = come('cleo'); after(130); step('Cleo comes right after him. **A new room, from the same photo.**', ['fresh', 'state, err := fromPhoto(photo)', 'fromPhoto(photo)'], { watch: [150, 'Cleo waits'], run: { wait: 400, ms: 800 }, sound: 'hit' }); after(30); done(cleo);
  return end('<b>A photo for the table, and new dice for every room.</b> Now try to let somebody down.', null, false);
}

export const stories = [v0, v1, v2, v3];
