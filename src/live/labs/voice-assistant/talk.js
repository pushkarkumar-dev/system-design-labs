/* The voice assistant in small, with the rules of labs/voice-assistant/src: the detector that finds the end of a sentence by
   loudness, the three stand-in models and their times, the memory with its limit, the sentences, and what stops when the
   caller speaks over it. Time is the time of the sound: every 10 ms of it moves the clock 10 ms on. Besides, it writes down
   what happened when, so that the picture can draw the score of the talk. */
export const MS = { chunk: 10, word: 250, gap: 50, recognize: 290, read: 5, write: 30, speak: 25, piece: 250, start: 50, silence: 500, longest: 8000 };
export const LOUD = .02, ROOM = 36, BEEP = .212;                       // BEEP: how loud a word of the caller is

export const clean = (text) => text.toLowerCase().replace(/[?.,!]/g, '').split(/\s+/).filter(Boolean);
/* the words of a sentence as sound, from 0 on. pause: { 5: 700 } is 700 ms of quiet after word 5 */
export function sentence(text, pause = {}) {
  let t = 0; const list = clean(text), words = list.map((word, i) => { const w = { word, from: t, to: t + MS.word }; t = w.to + (i < list.length - 1 ? pause[i + 1] ?? MS.gap : 0); return w; });
  return { words, ms: t };
}

const ANSWERS = [
  [['library', 'friday'], 'It closes at six on Friday.'],
  [['library', 'saturday'], 'On Saturday it closes at two. It opens at nine. Bring your card.'],
  [['library', 'sunday'], 'It is closed on Sunday.'],
  [['library'], 'Today it closes at six.'],
  [['bus'], 'The next bus leaves in eight minutes. It stops at the station. You can walk there in two minutes. Buy a ticket from the driver.'],
  [['rain'], 'Rain is likely tomorrow. Take a coat.'],
  [['stop'], 'Okay.'],
  [['thanks'], 'You are welcome.'],
];
const TOPICS = ['library', 'bus', 'rain'], SORRY = 'Sorry, I did not get that.';
/* the stand-in for the language model: it answers the last question that it can see */
export function answerTo(lines) {
  const asked = lines.filter((l) => l.startsWith('User: ')).map((l) => l.slice(6).split(' '));
  if (!asked.length) return SORRY;
  const words = new Set(asked.at(-1)), topics = (list) => TOPICS.filter((t) => list.includes(t));
  if (!topics([...words]).length && (words.has('and') || words.has('on'))) for (const before of asked.slice(0, -1).reverse()) { if (topics(before).length) { for (const t of topics(before)) words.add(t); break; } }
  return ANSWERS.find(([need]) => need.every((w) => words.has(w)))?.[1] ?? SORRY;
}
const count = (s) => s.split(' ').filter(Boolean).length;

/* how: what a mission changed in the code. short: the wait for quiet is 200 ms. newest: the memory drops the new line */
export function createTalk({ version = 3, silence = MS.silence, loud = LOUD, room = ROOM, how = {} } = {}) {
  const T = { version, silence: how.short ? 200 : silence, loud, room, now: 0, said: [], rooms: [], memory: [], past: [{ at: 0, lines: [], words: 0 }], turns: [] };
  const speaker = { free: 0, pieces: [] }, voice = { todo: [], working: false, turn: null };
  let queue = [], order = 0, events = [], ids = 0, ears = { speaking: false, kept: [], quiet: 0 }, turn = null;
  const emit = (type, more) => events.push({ at: T.now, type, ...more });

  /* ---------- the caller and the room ---------- */
  T.say = (text, { pause, at = T.now } = {}) => {
    const s = sentence(text, pause), group = ++ids, words = s.words.map((w, i) => ({ word: w.word, from: at + w.from, to: at + w.to, group, i }));
    T.said.push(...words); return { from: at, to: at + s.ms, text, words };
  };
  T.noise = (from, to, level) => { T.rooms.push({ from, to, level }); };
  T.wordAt = (t) => T.said.find((w) => t >= w.from && t < w.to);
  T.level = (t) => { const w = T.wordAt(t), n = T.rooms.find((r) => t >= r.from && t < r.to)?.level ?? 0; return w ? Math.hypot(BEEP, n) : n; };

  /* ---------- the clock ---------- */
  const start = (work, after = 0) => { queue.push({ at: T.now + after, n: ++order, work }); };
  function runUntil(time) {
    for (;;) {
      let next = null; for (const q of queue) if (q.at <= time && (!next || q.at < next.at || (q.at === next.at && q.n < next.n))) next = q;
      if (!next) break; queue.splice(queue.indexOf(next), 1); T.now = next.at; const step = next.work.next(); if (!step.done) start(next.work, step.value);
    }
    T.now = time;
  }
  const talking = () => queue.length > 0 || speaker.free > T.now;

  /* ---------- the memory, with its limit ---------- */
  const words = () => T.memory.reduce((n, l) => n + 1 + count(l.text), 0);
  const remembered = (gone = null) => { T.past.push({ at: T.now, lines: T.memory.map((l) => ({ ...l })), words: words(), gone }); };
  function add(who, text) {
    const line = { id: ++ids, who, text }; T.memory.push(line); let gone = null;
    while (T.memory.length > 1 && words() > T.room) gone = how.newest ? T.memory.pop() : T.memory.shift();
    remembered(gone && { ...gone }); return line;
  }
  const lines = () => T.memory.map((l) => `${l.who}: ${l.text}`);
  function correct(line, text) { if (!T.memory.includes(line)) return; line.text = text; if (!text) T.memory = T.memory.filter((l) => l !== line); remembered(); }

  /* ---------- the three models ---------- */
  const bar = (u, stage, from, ms, more) => { u.bars.push({ stage, from, to: from + ms, ...more }); };
  function recognize(kept) {
    const a = kept[0], b = kept.at(-1) + MS.chunk;
    return T.said.filter((w) => Math.min(w.to, b) - Math.max(w.from, a) >= MS.word / 2);
  }
  function* listen(u, kept) {
    const heard = recognize(kept); bar(u, 'listen', T.now, MS.recognize);
    yield MS.recognize;
    u.text = heard.map((w) => w.word).join(' '); emit('heard', { text: u.text }); return u.text;
  }
  function write(u, prompt) {
    const reading = MS.read * prompt.reduce((n, l) => n + count(l), 0), reply = answerTo(prompt); let at = T.now + reading, part = 0;
    bar(u, 'read', T.now, reading, { words: prompt.reduce((n, l) => n + count(l), 0) });
    return reply.split(' ').map((word, i) => {
      const last = u.bars.at(-1); if (last.stage === 'write' && last.part === part) last.to += MS.write; else bar(u, 'write', at, MS.write, { part });
      at += MS.write; if (version > 1 && /[.?!]$/.test(word)) part++;
      return [word, MS.write + (i ? 0 : reading)];
    });
  }
  function* say(u, text) {
    const n = count(text), ms = MS.speak * n; bar(u, 'voice', T.now, ms, { part: u.pieces.length });
    yield ms;
    const at = Math.max(T.now, speaker.free); speaker.free = at + n * MS.piece;
    const piece = { from: at, to: speaker.free, words: text.split(' ') }; u.pieces.push(piece); speaker.pieces.push(piece);
    u.first ??= at; u.written = text; emit('say', { text });
  }
  /* the voice works beside the writing, one sentence after the other */
  function put(u, text) {
    if (!text) return; voice.todo.push([u, text]);
    if (voice.working) return; voice.working = true;
    start((function* () { while (voice.todo.length) { const [who, s] = voice.todo.shift(); yield* say(who, s); } voice.working = false; })());
  }

  /* ---------- the four versions ---------- */
  function* answer(u, kept) {
    const text = yield* listen(u, kept);
    if (version === 0) {
      const got = []; for (const [w, ms] of write(u, [`User: ${text}`])) { yield ms; got.push(w); }
      yield* say(u, got.join(' ')); return;
    }
    add('User', text);
    if (version === 1) {
      const got = []; for (const [w, ms] of write(u, lines())) { yield ms; got.push(w); }
      u.reply = add('Assistant', got.join(' ')); yield* say(u, got.join(' ')); return;
    }
    let part = []; const all = [];
    for (const [w, ms] of write(u, lines())) { yield ms; all.push(w); part.push(w); if (/[.?!]$/.test(w)) { put(u, part.join(' ')); part = []; } }
    put(u, part.join(' ')); u.reply = add('Assistant', all.join(' '));
  }
  /* v3: somebody speaks over our own sound */
  function stop() {
    queue = []; voice.todo = []; voice.working = false;
    const u = speaker.pieces.length ? turn : null, heard = speaker.pieces.flatMap((p) => p.words.filter((_, i) => p.from + (i + 1) * MS.piece <= T.now)).join(' ');
    speaker.free = Math.min(speaker.free, T.now); speaker.pieces = [];
    if (u) { u.cut = T.now; u.heard = heard; for (const b of u.bars) if (b.to > T.now) { b.to = Math.max(b.from, T.now); b.cut = true; } }
    emit('stop', { heard });
    if (u?.reply) correct(u.reply, heard); else if (heard) add('Assistant', heard);
  }

  /* ---------- 10 ms of sound ---------- */
  T.tick = () => {
    const now = T.now + MS.chunk; runUntil(now);
    const at = now - MS.chunk, listens = version === 3, word = T.wordAt(at);
    if (talking() && !listens) { if (word) word.deaf = true; ears = { speaking: false, kept: [], quiet: 0 }; return; }
    const isLoud = T.level(at) > T.loud; let done = null;
    if (!ears.speaking) { ears.kept = isLoud ? [...ears.kept, at] : []; ears.speaking = ears.kept.length * MS.chunk >= MS.start; }
    else {
      ears.kept.push(at); ears.quiet = isLoud ? 0 : ears.quiet + MS.chunk;
      if (ears.quiet >= T.silence || ears.kept.length * MS.chunk >= MS.longest) { done = ears.kept; ears = { speaking: false, kept: [], quiet: 0 }; }
    }
    if (ears.speaking && speaker.free > T.now) stop();
    if (done) {
      const heard = recognize(done);
      turn = { id: ++ids, start: done[0], end: T.now, saidAt: heard.length ? Math.max(...heard.map((w) => w.to)) : T.now, asked: heard.map((w) => w.group), bars: [], pieces: [], first: null, cut: null, text: null };
      bar(turn, 'wait', turn.saidAt, turn.end - turn.saidAt); T.turns.push(turn); speaker.pieces = [];
      start(answer(turn, done)); runUntil(T.now);
    }
  };
  T.run = (until) => { while (T.now < until) T.tick(); };
  T.take = () => { const list = events; events = []; return list; };
  Object.defineProperties(T, { talking: { get: talking }, waiting: { get: () => (ears.speaking ? ears : null) }, words: { get: words } });
  return T;
}
