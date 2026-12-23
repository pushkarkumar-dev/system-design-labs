/* The four episodes of the page, one for each version. Every step says one sentence, names the line of Go it belongs to,
   and gives the picture after it. The doors are real (limits.js): who gets in, and what the judge finds, is counted. */
import { LIMIT, clock, createDoor, createRedis, worst } from './limits.js';
import { scene } from './picture.js';

const S = 1000, BOT = 'bot';
/* passwords that a bot tries first. It has more of them than we have doors */
export const WORDS = ['123456', 'qwerty', 'letmein', 'dragon', 'sunshine', 'football', 'monkey', 'abc123', 'iloveyou', 'princess', 'welcome', 'shadow', 'master', 'baseball', 'summer', 'freedom', 'secret', 'ninja', 'pepper', 'cookie'];

/* one episode: `w` is the world, step() writes down a sentence, a line of code and the picture */
function episode(version) {
  const redis = version === 3 ? createRedis() : null, make = (n) => Array.from({ length: n }, () => createDoor(version, { redis })), steps = []; let ids = 0, crash = [];
  const w = { now: 52 * S, doors: make(version === 3 ? 4 : 1), stones: [], tries: [], judge: null };
  /* n tries line up at a door */
  const come = (n, door = 0) => { const at = w.tries.filter((q) => q.door === door).length, l = Array.from({ length: n }, (_, i) => ({ k: 't' + ids, text: WORDS[ids++ % WORDS.length], door, i: at + i })); w.tries.push(...l); return l; };
  /* they ask. Who may pass leaves a stone on the belt. Who may not is broken in the next picture, or stands there in red first (keep). Gives how many got in */
  const ask = (l, { door = null, lane = null, keep = false } = {}) => { let n = 0; for (const q of l) { const d = door ?? q.door, a = w.doors[d].allow(BOT, w.now); w.tries = w.tries.filter((x) => x !== q); if (a.ok) { w.stones.push({ k: q.k, t: w.now, lane: lane ?? (redis ? 0 : d), loose: !!a.silent, ms: 430 + n * 62, from: q.seen ? undefined : 'door:' + d }); n++; } else if (keep) { q.hurt = true; w.tries.push(q); } else crash.push(q.k); q.answer = a; } return n; };
  const judge = () => { const b = worst(w.stones.map((o) => o.t)); w.judge = { first: b.from, last: b.to, n: b.n, bad: b.n > LIMIT }; return b.n; };
  const closed = (d) => (version === 1 ? d.level(BOT, w.now) < d.token : redis?.off ? false : d.used(BOT, w.now) >= LIMIT);
  const step = (say, at, { ask: q, sound = 'step', key = false, focus = null, away = [], ...more } = {}) => {
    const one = w.doors.length === 1, state = {
      version, now: w.now, redis: redis ? { off: redis.off } : null, arc: more.ms > 700 ? false : undefined, act: w.tries.length ? .8 : .2,
      doors: w.doors.map((d, i) => ({ used: d.used(BOT, w.now), level: d.level(BOT, w.now), hot: closed(d), focus: focus === 'door:' + i, off: away.includes(i), over: more.over })),
      stones: w.stones.map((o) => ({ ...o })), tries: w.tries.map((q) => ({ k: q.k, text: q.text, wait: [q.i, q.door], focus: focus === q.k, hurt: q.hurt, from: 'bot' })),
      light: version === 1 ? null : redis ? [redis.off ? null : w.doors[0].reach(w.now)] : w.doors.map((d) => d.reach(w.now)),
      ...(version ? {} : { walls: walls(w.now), next: walls(w.now).at(-1) + 60 * S }), judge: w.judge, crash: crash.length ? crash : undefined, ...more,
    };
    if (!one) state.lanes = 4; steps.push({ say, at, view: scene(state), ask: q, sound, key }); crash = w.tries.filter((q) => q.hurt).map((q) => q.k); w.tries = w.tries.filter((q) => !q.hurt); for (const q of w.tries) q.seen = true; for (const o of w.stones) { delete o.ms; delete o.from; }
  };
  return { w, steps, come, ask, judge, step, redis, doors: (n) => { w.doors.push(...make(n - w.doors.length)); } };
}
export const walls = (now) => { const l = []; for (let m = 0; m <= now; m += 60 * S) l.push(m); return l.slice(-3); };

function v0() {
  const e = episode(0), { w, come, ask, judge, step } = e, A = 'v0-allow';
  const first = come(1); step('A bot guesses passwords at your login. No cache can answer that, so the door gets a rule: **ten tries a minute.**', null, { sound: 'soft' });
  step('The first try. The door looks back along the belt, to the last full minute. Nobody was here yet.', [A, 'if f.used[key] >= f.limit {', 'f.used[key]'], { focus: first[0].k });
  w.now = 57 * S; ask(first); step('So it may pass. It lands on the belt, and the door counts it: one lamp is on.', [A, 'f.used[key]++', 'f.used[key]++']);
  const nine = come(9); step('Nine more line up.', [A, 'if f.used[key] >= f.limit {'], { sound: 'soft' });
  ask(nine); step('They all pass within a second. Ten lamps are on, and the door is closed.', [A, 'f.used[key]++', 'f.used[key]++'], { key: true });
  const late = come(1); step('Number eleven. The door looks at its lamps: ten. That is the limit.', [A, 'if f.used[key] >= f.limit {', '>= f.limit'], { focus: late[0].k });
  ask(late); step('No. It may come back in three seconds, at the next full minute.', [A, 'return no(untilNextMinute(now))', 'untilNextMinute(now)'], { sound: 'no', key: true });
  w.now = 60 * S; step('It is 1:00, and a wall comes down. The door can not see the ten behind it. All lamps go out.', [A, 'clear(f.used)', 'clear(f.used)'], { sound: 'off', key: true, jolt: .7 });
  const more = come(10); w.now = 64 * S; const n = ask(more); step('All ten. For the door a new minute has begun, and in this minute nobody was here yet.', [A, 'f.used[key]++', 'f.used[key]++'], { key: true, ask: { text: 'Seven seconds after its first ten, the bot tries ten more. **How many get in?**', options: [['None', 0], ['Four', 4], ['All ten', 10]], truth: n } });
  const all = judge(); step(`Lay a ruler of 60 seconds on the belt. There are ${all} tries under it, and the rule said ten.`, null, { sound: 'no' });
  return { steps: e.steps, worst: all, end: { bad: true, say: '<b>Twenty tries within seven seconds.</b> At every full minute the door forgets everything.', go: 'Next: v1, a glass that fills' } };
}

function v1() {
  const e = episode(1), { w, come, ask, judge, step } = e, A = 'v1-allow';
  const first = come(1); w.now = 57 * S; step('The same bot and the same rule. This door has no lamps and no wall. It has **a glass, and time drips into it.**', null, { sound: 'soft' });
  ask(first); step('A try has to drink one mark: six seconds. The first one drinks, and passes.', [A, 'b.level -= t.token', 'b.level -= t.token'], { key: true });
  const nine = come(9); ask(nine); step('Nine more drink, and the glass is empty.', [A, 'b.level -= t.token', 'b.level -= t.token']);
  const late = come(1); step('Number eleven finds nothing to drink.', [A, 'if b.level < t.token {', 'b.level < t.token'], { focus: late[0].k });
  ask(late); step('So it has to go. In six seconds there will be enough for one.', [A, 'return no(t.token - b.level)', 't.token - b.level'], { sound: 'no', key: true });
  w.now = 60 * S; step('It is 1:00, and no wall comes down. Three more seconds are in the glass: half a mark.', [A, 'b.level += now.Sub(b.last)', 'now.Sub(b.last)'], { key: true });
  const ten = come(10); w.now = 63 * S; step('1:03, and the bot tries its old trick with ten more.', [A, 'b.level += now.Sub(b.last)', 'now.Sub(b.last)'], { sound: 'soft' });
  const got = ask(ten); step(`There is one mark in the glass. So ${got === 1 ? 'one' : got} gets in, and ${got === 1 ? 'nine' : 10 - got} break.`, [A, 'if b.level < t.token {', 'b.level < t.token'], { sound: 'yes', key: true });
  w.now = 416 * S; step('The bot sleeps for almost six minutes. After one minute the glass is full, and the rest runs over.', [A, 'b.level = min(b.level, t.full)', 'min(b.level, t.full)'], { ms: 1500, sound: 'soft', over: true });
  const wake = come(10); w.now = 417 * S; ask(wake); step('It wakes up, and takes ten at once.', [A, 'b.level -= t.token', 'b.level -= t.token']);
  for (let t = 418; t < 477; t++) { w.now = t * S; const l = come(1); if (!w.doors[0].allow(BOT, w.now).ok) { w.tries.pop(); continue; } w.tries.pop(); w.stones.push({ k: l[0].k, t: w.now, lane: 0, from: 'door:0', ms: 1500 }); }
  w.now = 476 * S; const n = judge(); step('Nineteen: ten at once from the full glass, and nine more while it dripped. The rule said ten.', [A, 'b.level += now.Sub(b.last)', 'now.Sub(b.last)'], { ms: 1500, sound: 'no', key: true, ask: { text: 'And now it takes every mark as soon as it is full. **How many get in within this minute?**', options: [['Ten', 10], ['Fifteen', 15], ['Nineteen', 19]], truth: n } });
  return { steps: e.steps, worst: n, end: { bad: true, say: '<b>Nineteen in one minute.</b> A glass keeps the pace, but it can not say what happened a minute ago.', go: 'Next: v2, look back 60 seconds' } };
}

function v2() {
  const e = episode(2), { w, come, ask, judge, step } = e, A = 'v2-allow', SUM = 'v2-sum';
  const ten = come(10); step('A door with a light again. The belt has small drawers now, one for each second, and **the light always reaches 60 seconds back.**', [SUM, 'for i := range counters {', 'range counters'], { sound: 'soft' });
  w.now = 57 * S; ask(ten); step('Ten tries at 0:57. The drawer of this second counts ten.', [A, 'w.add(second)', 'w.add(second)']);
  const late = come(1); step('Number eleven. The door adds up every drawer in its light: ten.', [A, 'used, oldest := w.sum(second)', 'w.sum(second)'], { focus: late[0].k });
  ask(late); step('No. It may come back when the oldest ones leave the light.', [A, 'return no(leaves(oldest).Sub(now))', 'leaves(oldest)'], { sound: 'no' });
  w.now = 60 * S; step('It is 1:00. No wall comes down, and the light still reaches all ten.', [A, 'second := now.Unix()', 'now.Unix()'], { key: true });
  const old = come(10); w.now = 63 * S; step('1:03, and the old trick with ten more.', [A, 'used, oldest := w.sum(second)', 'w.sum(second)'], { sound: 'soft' });
  const got = ask(old); step(got ? 'Some get in.' : 'All of them break at the door. The ten from 0:57 are still in the light.', [A, 'if used >= s.limit {', 'used >= s.limit'], { sound: 'yes', key: true });
  w.now = 118 * S; const again = come(10); step('The belt runs on. At 1:58 the first ten leave the light, and there is room again.', [SUM, 'if w.used[i] > 0', 'second-w.second[i] < counters'], { ms: 1500, key: true });
  ask(again); step('Ten new ones get in.', [A, 'w.add(second)', 'w.add(second)']);
  const n = judge(); step(`Lay the ruler wherever you like. It never reaches both piles: ${n} in 60 seconds.`, null, { sound: 'yes' });
  w.judge = null; w.now = 180 * S; w.stones = w.stones.filter((o) => o.t > 100 * S && false); e.doors(4); step('Your shop grows. Now four doors share the work. Each has its own belt and its own light.', null, { key: true, sound: 'soft' });
  let all = 0; w.doors.forEach((_, i) => { all += ask(come(10, i)); }); const forty = judge(); step('Forty. Every door has kept its rule, and no door knows what the others did.', [A, 'if used >= s.limit {', 'used >= s.limit'], { sound: 'no', key: true, ask: { text: 'The bot finds that out, and tries ten times at every door. **How many get in?**', options: [['Ten', 10], ['Twenty', 20], ['Forty', 40]], truth: forty } });
  return { steps: e.steps, worst: forty, all, end: { bad: true, say: '<b>Forty in one minute.</b> Four doors have four memories.', go: 'Next: v3, one memory for all' } };
}

function v3() {
  const e = episode(3), { w, come, ask, judge, step, redis } = e, A = 'v3-allow', L = 'v3-script';
  step('Four doors again, but only one belt. It is in Redis, a small fast database that all four can ask.', [A, 'window := []string{"window:" + key}'], { sound: 'soft' });
  const one = come(1, 0); step('A try at door A. The door does not decide alone. It asks Redis.', [A, 'reply, err := script.Run(', 'script.Run('], { focus: one[0].k, sends: [{ k: 'q1', from: 'door:0', to: 'redis', ms: 700 }] });
  w.now = 54 * S; ask(one); step('Redis adds up the last 60 seconds, counts the try, and says yes. All of that is one script.', [L, "redis.call('HINCRBY'", "redis.call('HINCRBY', KEYS[1], time[1], 1)"], { sound: 'step', sends: [{ k: 'a1', from: 'redis', to: 'door:0', tone: 'back', ms: 600 }] });
  w.now = 58 * S; const eight = [0, 1, 2, 3, 0, 1, 2, 3].flatMap((d) => come(1, d)); ask(eight); step('Eight more get in, at all four doors. That makes nine, and one place is left.', [L, 'return {1, limit - used - 1}', 'limit - used - 1']);
  const pair = [...come(1, 1), ...come(1, 2)]; step('Now door B and door C ask for this one place in the same moment.', [A, 'reply, err := script.Run(', 'script.Run('], { sends: [{ k: 'q2', from: 'door:1', to: 'redis', ms: 800 }, { k: 'q3', from: 'door:2', to: 'redis', ms: 800 }] });
  w.now = 58.02 * S; const got = ask(pair, { keep: true }); step('One. Redis finishes one script before it starts the next, and the second one counts ten.', [L, 'if used >= limit then', 'used >= limit'], { key: true, sound: 'yes', sends: [{ k: 'a2', from: 'redis', to: 'door:1', tone: 'back', ms: 600 }, { k: 'a3', from: 'redis', to: 'door:2', tone: 'fail', ms: 600 }], ask: { text: 'Two doors have asked for the last place at once. **How many tries get in?**', options: [['Both', 2], ['One', 1], ['None', 0]], truth: got } });
  w.now = 66 * S; const tries = [0, 1, 2, 3].flatMap((d) => come(2, d)); step('The bot tries every door again.', [L, "local counts = redis.call('HGETALL', KEYS[1])", "redis.call('HGETALL', KEYS[1])"], { sound: 'soft' });
  ask(tries); const n = judge(); step(`All of them break. Whatever the bot tries, it stays at ${n}.`, [L, 'if used >= limit then', 'used >= limit'], { sound: 'yes', key: true });
  w.judge = null; redis.off = true; const last = [0, 1, 2, 3].flatMap((d) => come(2, d)); w.now = 70 * S; step('Then Redis goes dark. A door waits 50 ms for the answer, and not longer.', [A, 'context.WithTimeout(', 's.patience'], { key: true, sound: 'off' });
  w.now = 72 * S; ask(last); const b = judge(); step(`Nobody counts now, so the door has to decide alone. This one lets everybody in: ${b} tries.`, [A, 'return Answer{Allowed: s.failOpen, Err: err}', 's.failOpen'], { key: true, sound: 'no' });
  return { steps: e.steps, worst: n, got, end: { say: '<b>That is a whole rate limiter.</b> For a login you would let nobody in then. Now try to beat it.', go: null } };
}

export const stories = [v0, v1, v2, v3];
export { clock };
