/* The database while points keep coming. Each point is packed by the real rules (pack.js) and read back at once, so a
   wrong point is counted and not assumed. v3 also checks every bar of its chart against the points that went in. How fast
   the points come, the four signals and the accidents are settings of this simulation. */
import { DAY, HOUR, MINUTE, SIGNALS, START, average, binary, clock, createPacker, createStore, createTimes, createValues, summary, add, toBits, toNumber } from './pack.js';
import { SIZE, barsOf, bitsWord, bytes, num, per, row, shelfOf } from './story.js';

const EVERY = 0.4, FIRST = 24, KEEP = 150, WAIT = 1.3, SHOW = 9;   // seconds of the visitor between two points, points at the start
const some = (n, one, many = one + 's') => `${num(n)} ${n === 1 ? one : many}`;

export function createLive({ version = 0, signal = 'same', how = {}, same = null, random = Math.random } = {}) {
  const live = { version, signal, how, result: null };
  let put, read, store, strips = [], recent = [], all = [], skip = 0, bitsIn = 0, n = 0, wrong = 0, clockAt = START - 10_000, t = 0, next = 0, events = [], harm = null, held = null, watch = null, guess = null, asked = null, shown = 0, guessMode = false, old = null, fresh = [], last = null, index = 0;

  /* the reader stands next to the writer: it takes the bits of each point as they come */
  function reader() {
    const times = createTimes(), values = createValues();
    return (packed) => {
      if (!version) return { time: Number(BigInt('0b' + packed.time.code)), value: toNumber(BigInt('0b' + packed.value.code)) };
      const [time] = times.take(packed.time.code, 0), value = version === 1 ? toNumber(BigInt('0b' + packed.value.code)) : values.take(packed.value.code, 0)[0];
      return { time, value };
    };
  }
  function reset() { put = createPacker(Math.min(version, 2), how); read = reader(); store = createStore(how); }

  function write(p) {
    const packed = put(p), back = read(packed), good = back.time === p.time && toBits(back.value) === toBits(p.value), bits = packed.time.code.length + packed.value.code.length;
    n++; bitsIn += bits; if (!good && version < 3) wrong++; all.push(p); if (all.length > 420) all.shift();
    last = { p, packed, back, good, bits, k: `p${n}` }; recent.push({ i: index, p, good }); if (recent.length > 32) recent.shift();
    if (version === 3) store.insert(p); else { strips.push({ k: last.k, t: packed.time.code, v: packed.value.code, bad: !good }); while (strips.length > KEEP) { const s = strips.shift(); skip += s.t.length + s.v.length; } }
    fresh = [last.k];
  }
  /* one point of the sensor, with whatever is about to go wrong */
  function arrive(what = null) {
    clockAt += 10_000; index++;
    if (what === 'skip') { clockAt += 10_000; index++; }
    if (what === 'day') { clockAt += DAY; index++; }
    let value = SIGNALS[live.signal](index), time = clockAt;
    if (what === 'late') time += 64;
    if (what === 'jump') value = -(Math.round(value * 100) + 37.5);
    write({ time, value });
  }

  const begin = version === 3 ? 360 : FIRST;
  reset(); for (let i = 0; i < begin; i++) arrive(); fresh = [];
  if (same) { index = 0; clockAt = START - 10_000; n = 0; bitsIn = 0; skip = 0; wrong = 0; strips = []; recent = []; all = []; reset(); live.signal = same.signal; for (const p of same.history.slice(-begin - 6)) { write(p); index++; clockAt = p.time; } fresh = []; index = same.index; }

  /* ---------- breaking it ---------- */
  function trouble(what) { if (held || watch) return; harm = what; held = { what, at: t }; live.result = null; asked = guess = null; old = null; events.push(['off']); }
  live.skip = () => trouble('skip'); live.late = () => trouble('late'); live.jump = () => trouble('jump'); live.day = () => trouble('day');
  function release() {
    const what = held.what; held = null; const before = wrong;
    if (what === 'day' && version === 3) {
      /* the sensor is silent for a day. The next point comes, the store forgets, and the chart looks at yesterday */
      const from = clockAt - HOUR + 10_000; old = { from, truth: all.filter((p) => p.time >= from - 10 * MINUTE) };
    }
    arrive(what);
    if (what === 'day' && version === 3) store.expire(clockAt);
    const b = last;
    watch = { what, at: t, bits: b.bits, k: b.k, before };
  }
  function finish() {
    const { what, bits, before } = watch; watch = null;
    let broken = wrong - before; if (version === 3) broken = chartNow().bars.filter((q) => q.bad).length;
    const r = { harm: what, broken, bits, version }; live.result = r; shown = 0;
    if (guess) { asked = guess === sizeOf(bits) ? 'Right.' : 'Not this time.'; events.push([guess === sizeOf(bits) ? 'yes' : 'no']); guess = null; } else events.push([broken ? 'no' : 'hit']);
    events.push(['result', r]);
  }
  const sizeOf = (bits) => (bits <= 4 ? 'tiny' : bits <= 64 ? 'some' : 'big');

  live.tick = (dt) => {
    t += dt; shown += dt;
    if (held) { if (!guessMode && t - held.at > 1.1) release(); return; }
    next -= dt; if (next <= 0) { next = EVERY * (0.9 + random() * 0.2); arrive(); }
    if (watch && t - watch.at > WAIT) finish();
    if (live.result && shown > SHOW) { live.result = null; asked = null; old = null; }
  };
  live.events = () => { const l = events; events = []; return l; };
  live.changed = () => { live.result = null; };
  Object.defineProperties(live, { busy: { get: () => !!(held || watch) }, history: { get: () => all.slice() }, index: { get: () => index } });

  /* ---------- the chart of v3 ---------- */
  function chartNow() {
    const step = old ? 10 * MINUTE : MINUTE, from = old ? old.from - (old.from % step) : clockAt - (clockAt % MINUTE) - 7 * MINUTE, span = old ? 7 * step : 8 * MINUTE, to = from + span - 1;
    const got = store.chart(from, to, step), truth = new Map();
    for (const p of old ? old.truth : all) if (p.time >= from && p.time <= to) { const k = p.time - (p.time % step), s = truth.get(k); if (s) add(s, summary(p.value)); else truth.set(k, summary(p.value)); }
    const bars = barsOf(got.bars, from, span, step, (b) => { const real = truth.has(b.time) ? average(truth.get(b.time)) : null; return { real, bad: real !== null && Math.abs(average(b) - real) > 1e-9 }; });
    return { step, from, span, bars, read: got.read };
  }

  live.meters = () => {
    if (version === 3) { const z = store.size(); const held = z.packed + z.fresh + z.minutes + z.hours; return [[num(n), false], [bytes(held), false], [(held / n).toFixed(1).replace(/\.0$/, ''), false]]; }
    const total = bitsIn / 8;
    return [[num(n), false], [bytes(Math.ceil(total)), false], [(total / n).toFixed(total / n < 10 ? 2 : 1).replace(/\.0$/, ''), wrong > 0]];
  };

  /* ---------- the picture ---------- */
  live.view = (room) => {
    const size = SIZE(room), now = last.p;
    if (version === 3) {
      const c = chartNow(), line = (old ? [] : store.points(c.from, c.from + c.span)).map((p) => [(p.time - c.from) / c.span, p.value]);
      const values = [...line.map((p) => p[1]), ...c.bars.flatMap((b) => [b.min, b.max, b.avg])], lo = Math.min(...values, 0), hi = Math.max(...values), pad = (hi - lo) * 0.12 || 0.1;
      const minute = store.minutes.get(now.time - (now.time % MINUTE)), bad = c.bars.some((b) => b.bad);
      return { size, quick: true, ts: {
        chart: { k: old ? 'old' : 'now', name: old ? 'yesterday, one bar for 10 minutes' : 'one bar for every minute', right: `${c.read} numbers read`, bad, line, y: [lo, hi + Math.max(pad, hi * 0.35)], ticks: [[0, clock(c.from).slice(0, 5)], [1, clock(c.from + c.span).slice(0, 5)]], bars: c.bars, notes: bad ? [c.bars.findLast((b) => b.bad)].map((b) => [b.x + b.w / 2, b.avg, `${b.avg.toFixed(2)}, not ${b.real.toFixed(2)}`, true]) : [] },
        ...(old ? { shelf: shelfOf(store, { gone: store.points(0, Infinity).length > 2 ? {} : { points: true }, focus: 'minutes' }) } : { numbers: { k: 'live', title: `this minute, from ${clock(now.time - (now.time % MINUTE))}`, list: [['how many', num(minute.count), true], ['sum', minute.sum.toFixed(2)], ['lowest', String(minute.min)], ['highest', String(minute.max)]] } }),
      } };
    }
    const shownPoints = recent.slice(-24), base = shownPoints[0].i, slots = Math.max(24, shownPoints.at(-1).i - base + 1), vals = shownPoints.map((q) => q.p.value), lo = Math.min(...vals), hi = Math.max(...vals), margin = (hi - lo) * 0.15 || 0.04;
    const tags = [], gaps = []; shownPoints.forEach((q, i) => { if (i && q.i - shownPoints[i - 1].i > 1) gaps.push(q.i - base - 1); });
    if (held) tags.push([shownPoints.at(-1).i - base, { skip: 'the next point gets lost', late: 'the next point is late', jump: 'the next value jumps', day: 'the sensor falls silent' }[held.what], true]);
    if (!last.good) tags.push([shownPoints.at(-1).i - base, `read back as ${clock(last.back.time)}`, true]);
    const bitsSoFar = skip + strips.reduce((s, q) => s + q.t.length + q.v.length, 0);
    return { size, quick: true, ts: {
      curve: { pts: shownPoints.map((q) => [q.i - base, q.p.value]), slots, y: [lo - margin, hi + margin], now: shownPoints.at(-1).i - base, gaps, tags: tags.slice(-1) },
      card: { value: Math.abs(now.value) < 1 && now.value !== 0 ? String(Math.round(now.value * 1000) / 1000) : String(now.value), time: clock(now.time), note: last.good ? '' : 'reads back wrong', bad: !last.good },
      rows: [row('time', last.packed.time, { bad: !last.good }), row('value', last.packed.value)],
      wall: { strips: strips.slice(), skip, total: bitsWord(bitsSoFar), per: per(bitsSoFar, n), fresh, bad: wrong > 0 },
    } };
  };

  /* ---------- in words ---------- */
  const names = { skip: 'One point gets lost on the way, so the next one comes 20 seconds after the last.', late: 'The next point is 64 milliseconds late.', jump: 'The next value is far away from the last one, and below zero.', day: 'The sensor is silent for a whole day.' };
  live.tell = ({ guessing = false, to = () => {}, task = false } = {}) => {
    guessMode = guessing;
    const is = (text, ...acts) => ({ text, acts });
    if (held) {
      if (!guessing) return is(names[held.what], ['Send it', release]);
      const say = (g) => () => { guess = g; release(); };
      return { text: `${names[held.what]} **How many bits will it cost?**`, ask: true, acts: [['4 at most', say('tiny')], ['5 to 64', say('some')], ['More than 64', say('big')]] };
    }
    if (watch) return is('The point is written. Now it is read back.');
    if (live.result) {
      const r = live.result, v = verdict(r, version);
      return { text: (asked ? `**${asked}** ` : '') + v.text, bad: r.broken > 0, acts: v.go && !task ? [[`Try v${v.go}`, () => to(v.go)]] : [] };
    }
    if (wrong) return { text: '**Points come back with the wrong time,** and no error says so. Each time is built on the one before.', bad: true, acts: [] };
    if (version === 0) return is('A point every 10 seconds, and **16 bytes for each.** The wall grows by a whole row every time.', ...(n > 40 && !task ? [['Try v1', () => to(1)]] : []));
    if (version === 1) return is('A punctual time costs 1 bit now. **The value still costs 64,** also when it is the same.', ...(n > 40 && !task ? [['Try v2', () => to(2)]] : []));
    if (version === 2) return is(live.signal === 'same' ? 'Nothing changes, so **a point costs 2 bits.** Change the signal in the Break it tab.' : 'The value costs as many bits as changed. **Whole numbers are cheap, decimals are not.**');
    return is('Each point is packed as in v2. **The 4 numbers of its minute and its hour change with it.**');
  };
  return live;
}

export const cell = (r) => [String(r.bits), r.broken > 0, `${r.bits} bits for this point${r.broken ? `, and ${some(r.broken, 'wrong number')}` : ''}`];

export function verdict(r, version) {
  if (r.broken) return { text: version === 3 ? `**${some(r.broken, 'bar')} of the chart ${r.broken === 1 ? 'is' : 'are'} wrong.** The sum is right, but the count is not, so the average is not either.` : `**${some(r.broken, 'point')} read back wrong.** Every time is built on the one before, so one bad step moves all that follow.` };
  if (version === 0) return { text: `**${r.bits} bits, like every point.** v0 does not care what happens to a point, because it saves nothing.`, go: 1 };
  if (r.harm === 'jump') return { text: version === 1 ? `**${r.bits} bits.** The time was on schedule, and the value takes 64 bits as always.` : `**${r.bits} bits.** Many lamps of the value changed, so a wide window had to be written.`, go: version === 1 ? 2 : null };
  if (r.harm === 'day' && version === 3) return { text: '**The points of yesterday are gone, and the chart still stands.** Its bars are made from the minute summaries.' };
  if (r.harm === 'late') return { text: `**${r.bits} bits.** 64 milliseconds is a small change, so it gets a short code, and the time comes back exactly.` };
  return { text: `**${r.bits} bits for this point.** The step changed a lot, so the time is written in full, and it still comes back exactly.` };
}
