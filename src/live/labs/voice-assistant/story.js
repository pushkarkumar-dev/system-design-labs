/* The four episodes of the page, one for each version. Ann asks her assistant the same things each time. The talk in talk.js
   runs each episode once, and every step shows its score up to one moment, so every number on the page comes out of the
   rules. The times of the three models are settings. */
import { createTalk } from './talk.js';
import { frame, look, ms, photo } from './scene.js';

export const ASKS = { friday: 'when does the library close on friday', saturday: 'and on saturday', bus: 'when does the bus leave' };
/* runs until Ann's question has its answer and the sound has ended */
function ask(T, text, at, extra = () => {}) {
  T.say(text, { at }); const before = T.turns.length; while (T.turns.length === before) T.tick(); const u = T.turns.at(-1); extra(u); let guard = 0; while ((T.talking || !u.pieces.length) && guard++ < 3000) T.tick();
  T.run(T.now + 1200); return u;
}
const silent = (u) => u.first - u.saidAt;
const think = (u) => u.bars.filter((b) => b.stage === 'read' || b.stage === 'write');

/* one episode: step() writes down a sentence, a line of code and the score up to one moment of one turn */
function episode(T) {
  const steps = [], shot = () => photo(T);
  const step = (turn, now, say, at, { ask: q, sound = 'step', key = false, window, ...more } = {}) => {
    const full = shot(), s = { ...full, now }, u = turn && full.turns.find((x) => x.id === turn.id);
    const w = window ?? (turn ? [turn.saidAt - 1300, Math.max(turn.saidAt + 3100, Math.min(now, turn.saidAt + 2000) + 900)] : frame(s));
    steps.push({ say, at, view: (room) => look(s, room, { focus: u ?? null, window: w, ...more }), ask: q, sound, key });
  };
  return { steps, step };
}

function v0() {
  const T = createTalk({ version: 0 }), a = ask(T, ASKS.friday, 0), b = ask(T, ASKS.saturday, T.now + 500);
  const { steps, step } = episode(T), A = 'v0-answer', S = a.saidAt, early = [S - 1300, S + 3100];
  step(null, S - 500, 'Ann asks her assistant about the library. Her voice reaches it as a **wave of sound**.', null, { window: early, sound: 'ride' });
  step(a, S + 220, 'Her last word is over. The assistant cannot know that yet, so it **waits for quiet**.', ['ear', 'self.quiet_ms = 0 if is_loud', 'quiet_ms']);
  step(a, S + 500, '**500 ms of quiet.** Now it is sure that she has finished. That rule ends her sentence.', ['ear', 'self.quiet_ms < self.silence_ms', 'silence_ms'], { sound: 'yes', key: true });
  step(a, S + 800, 'It **listens**: the sound becomes text. That takes 290 ms here.', [A, 'call.listen(sound)', 'listen']);
  step(a, S + 1010, 'It **thinks**: a language model reads the question and writes the answer. 220 ms.', [A, 'call.write(', 'call.write']);
  step(a, a.first, `The first sound comes **${ms(silent(a))}** after her last word. 500 of them were waiting.`, [A, 'call.say(reply)', 'say'], {
    sound: 'hit', key: true, ask: { text: 'Listening takes 290 ms, thinking 220, the voice 150. **How long has Ann heard nothing?**', options: [['660 ms', 660], ['1,160 ms', 1160], ['150 ms', 150]], truth: silent(a) } });
  step(a, a.first + 1500, 'Only now does she hear the answer, a quarter of a second for each word.', null, { sound: 'soft' });
  step(b, b.saidAt + 100, 'Then Ann asks: **and on Saturday?** Nothing of the talk was kept.', [A, 'f"User: {text}"', 'User: '], { key: true });
  step(b, b.first + 1600, 'The model sees only these three words. It cannot know that she means the library.', [A, 'f"User: {text}"', 'text'], { sound: 'no', key: true });
  return { steps, end: { bad: true, say: '<b>It forgets.</b> Every question starts from nothing.', go: 'Next: v1, remember the talk' } };
}

function v1() {
  const T = createTalk({ version: 1 }), a = ask(T, ASKS.friday, 0), b = ask(T, ASKS.saturday, T.now + 500), c = ask(T, ASKS.bus, T.now + 500);
  const { steps, step } = episode(T), A = 'v1-answer', read = think(b)[0], readC = think(c)[0];
  step(a, a.first + 1700, 'Same talk, new version. Now every line of it goes into a **memory**, on the right.', [A, 'call.memory.add("User", text)', 'memory'], { sound: 'hit', key: true });
  step(b, b.saidAt + 100, 'Ann asks: **and on Saturday?** The old lines will go to the model too.', [A, 'call.write(call.memory.lines)', 'call.memory.lines']);
  step(b, read.to, `The model reads **${read.words} words** before it writes. That takes ${ms(read.to - read.from)}.`, [A, 'call.write(call.memory.lines)', 'lines'], {
    sound: 'soft', key: true, ask: { text: '“And on Saturday” is three words. **How many words does the model read now?**', options: [['4', 4], [String(read.words), read.words], ['3', 3]], truth: read.words } });
  step(b, think(b).at(-1).to, 'It knows that she still means the library. It writes all 13 words first.', [A, 'yield ms', 'yield']);
  step(b, b.first, `Then all 13 become sound. **${ms(silent(b))}** of silence, more than the first time.`, [A, 'call.say(reply)', 'say'], { sound: 'yes', key: true });
  step(c, readC.to, 'Now the bus. The memory is full, so the **oldest line is dropped** to make room.', ['memory', 'self.kept.pop(0)', 'pop(0)'], { sound: 'off', key: true });
  step(c, c.saidAt + 1450, 'The bus answer has 25 words. The voice does not start before the last one.', [A, 'reply = " ".join(words)', 'join'], { sound: 'ride' });
  step(c, c.first, `**${ms(silent(c))}** of silence. The longer the answer, the longer she waits.`, [A, 'call.say(reply)', 'call.say'], { sound: 'no', key: true });
  return { steps, end: { bad: true, say: '<b>She waits for the whole answer.</b> Why not start with its first sentence?', go: 'Next: v2, sentence by sentence' } };
}

/* v2 and v3 hear the same: two questions, the bus, and then a stop in the middle of the answer */
function long(version) {
  const T = createTalk({ version }), a = ask(T, ASKS.friday, 0), b = ask(T, ASKS.saturday, T.now + 500);
  T.say(ASKS.bus, { at: T.now + 500 }); const n = T.turns.length; while (T.turns.length === n) T.tick(); const c = T.turns.at(-1);
  while (!c.pieces.length) T.tick();
  const cry = c.first + 1500; T.say('stop', { at: cry }); T.run(cry + 9000);
  const full = T.turns.find((u) => u.id === c.id), d = T.turns.find((u) => u.id !== c.id && u.id > c.id);
  return { T, c: full, d, cry };
}

function v2() {
  const { T, c, cry } = long(2), old = long1(), { steps, step } = episode(T), A = 'v2-answer', first = think(c).filter((x) => x.part === 0).at(-1);
  step(c, c.saidAt + 100, 'Same talk, same bus question. Now every **sentence** goes to the voice on its own.', [A, 'cutter, said = Cutter(), []', 'Cutter'], { sound: 'ride' });
  step(c, first.to, 'The first full stop: **The next bus leaves in eight minutes.** Off to the voice.', ['cutter', 'word.endswith(', 'endswith'], { sound: 'hit', key: true });
  step(c, first.to + 120, 'The voice makes sentence 1 while the model writes on. Two things at once.', [A, 'call.voice.put(sentence)', 'put'], { sound: 'soft' });
  step(c, c.first, `She hears the first sound after **${ms(silent(c))}**, before the model is done.`, [A, 'if sentence := cutter.add(word):', 'cutter.add'], {
    sound: 'yes', key: true, ask: { text: `v1 left Ann in silence for ${ms(old)} here. **How long is it now?**`, options: [[`About ${ms(old)}`, old], [ms(silent(c)), silent(c)], ['500 ms', 500]], truth: silent(c) } });
  step(c, c.first + 1200, 'The other sentences are made while she listens. They follow with no gap.', [A, 'call.voice.put(cutter.rest())', 'rest'], { window: [c.saidAt - 1300, c.saidAt + 3900] });
  step(c, cry + 200, 'Ann has heard enough. She says **stop**, but the assistant is talking and not listening.', [A, 'for word, ms in call.write(call.memory.lines):', 'call.write'], { window: [c.saidAt - 100, c.saidAt + 4300], sound: 'off', key: true });
  step(c, cry + 1500, 'It reads on to the end of the answer. Her stop is lost.', [A, 'call.voice.put(sentence)', 'voice.put'], { window: [c.saidAt + 200, c.saidAt + 4600], sound: 'no', key: true });
  return { steps, end: { bad: true, say: '<b>It cannot be interrupted.</b> While it talks, it is deaf.', go: 'Next: v3, listen while it talks' } };
}
/* how long v1 left her waiting for the bus */
function long1() { const T = createTalk({ version: 1 }); ask(T, ASKS.friday, 0); ask(T, ASKS.saturday, T.now + 500); return silent(ask(T, ASKS.bus, T.now + 500)); }

function v3() {
  const { T, c, d, cry } = long(3), { steps, step } = episode(T), C = 'v3-stop', W = [c.saidAt - 100, c.saidAt + 4300], words = c.heard.split(' ').length;
  step(c, c.saidAt + 100, 'Now it listens all the time, also while it talks. Same talk again.', ['v3-feed', 'self.ears.feed(chunk)', 'ears.feed'], { sound: 'ride' });
  step(c, c.first + 200, `The answer starts after **${ms(silent(c))}**, sentence by sentence.`, ['v3-feed', 'if self.talking and not', 'LISTENS']);
  step(c, cry + 20, 'Ann says **stop** while it is in the middle of the bus answer.', ['v3-feed', 'self.ears.speaking and self.speaker.free > now', 'ears.speaking'], { window: W, sound: 'soft', key: true });
  step(c, cry + 50, '**50 ms** of loud sound: that is somebody speaking, not a click.', ['v3-feed', 'self.version.stop(self)', 'stop'], { window: W });
  step(c, cry + 60, `The sound stops in the middle of a word. **${words} words** stay: the ones she heard.`, [C, 'call.remember_only(heard)', 'remember_only'], {
    window: W, sound: 'hit', key: true, ask: { text: 'Ann spoke over a 25-word answer. **How many of its words go into the memory?**', options: [['All 25', 25], [`Only ${words}`, words], ['None', 0]], truth: words } });
  step(c, cry + 320, 'Sentences that nobody heard are thrown away, and so is the rest of this one.', [C, 'call.voice.drop()', 'drop'], { window: W });
  step(d, d.first + 260, 'Her stop is a sentence of its own, and it has an answer: **Okay.**', ['v3-cut', 'if start + (i + 1) * PIECE_MS <= now]', '<= now'], { window: [c.saidAt + 200, c.saidAt + 4600], sound: 'yes', key: true });
  return { steps, end: { bad: false, say: '<b>A short wait, and she can cut in.</b> The rest is how good the three models are.', go: null } };
}

export const stories = [v0, v1, v2, v3];
