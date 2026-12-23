/* The four episodes. Every bit on the lamps and on the wall comes out of pack.js, which writes the same bits as the lab,
   and every number in a sentence is counted. Ana and her server are made up. */
import { DAY, HOUR, MINUTE, START, average, clock, createPacker, createStore, pack, series, summary, add, toBits, binary } from './pack.js';

export const SIZE = (room) => (room.narrow ? [9, 6] : [14, 7.2]);
export const num = (n) => Math.round(n).toLocaleString('en-US');
export const bytes = (n) => (n < 1000 ? `${num(n)} bytes` : `${(n / 1000).toFixed(n < 10000 ? 1 : 0)} KB`);
export const per = (bits, n) => (n ? `${(bits / 8 / n).toFixed(bits / 8 / n < 10 ? 2 : 1).replace(/\.0$/, '')} bytes a point` : '');
export const bitsWord = (n) => (n === 1 ? '1 bit' : `${num(n)} bits`);
export const view = (ts, quick = false) => (room) => ({ size: SIZE(room), quick, ts });

export const row = (name, packed, extra = {}) => ({ k: name, name, code: packed.code, head: packed.head, tone: name, count: bitsWord(packed.code.length), ...extra });
export const strip = (k, packed, extra = {}) => ({ k, t: packed.time.code, v: packed.value.code, ...extra });
export const total = (strips) => strips.reduce((n, s) => n + s.t.length + s.v.length, 0);

/* Ana's server, twelve points, one every 10 seconds */
const LOAD = [0.45, 0.45, 0.45, 0.45, 0.45, 0.45, 0.46, 0.46, 0.45, 0.45, 0.46, 0.46];
const points = () => LOAD.map((value, i) => ({ time: START + i * 10_000, value }));
const curveOf = (list, upto, extra = {}) => ({ pts: list.slice(0, upto).map((p) => [(p.time - START) / 10_000, p.value]), slots: 16, y: [0.42, 0.49], now: upto ? (list[upto - 1].time - START) / 10_000 : null, ...extra });
const cardOf = (p, note = "load of Ana's server") => ({ value: String(p.value), time: clock(p.time), note });

/* a pen: packs the points one after the other and keeps the strips of the wall */
function pen(version) {
  const put = createPacker(version), strips = [];
  return {
    strips,
    write(p) { const packed = put(p); strips.push(strip(`${version}-${strips.length}`, packed)); return packed; },
    /* the picture of the wall: fresh says which strips fall now */
    wall(fresh = [], extra = {}) { const n = total(strips); return { strips: [...strips], total: bitsWord(n), per: per(n, strips.length), fresh: fresh.map((i) => strips[i].k), ...extra }; },
  };
}

function steps() {
  const out = [];
  const step = (say, ts, more = {}) => out.push({ say, at: more.at ?? null, view: view(ts), ask: more.ask, sound: more.sound ?? 'step', key: more.key ?? false });
  return { out, step };
}

/* how many of the 64 lamps of the time are different at some point in 20 minutes */
export function stillLamps() {
  let moved = 0n;
  for (let i = 1; i < 120; i++) moved |= BigInt(START) ^ BigInt(START + i * 10_000);
  return 64 - [...moved.toString(2)].filter((c) => c === '1').length;
}

function v0() {
  const { out, step } = steps(), p = pen(0), all = points(), at = ['v0-pack', 'bytes.extend(point.time', 'point.time.to_le_bytes()'];
  const both = (packed) => [row('time', packed.time), row('value', packed.value)];
  step('Ana wants to keep the load of her server: **one number every 10 seconds,** for years.', { curve: curveOf(all, 12), wall: p.wall() }, { key: true });
  step('A point is two things: when it was measured, and how much. Here is the first one.', { curve: curveOf(all, 1), card: cardOf(all[0]), wall: p.wall() });
  const one = p.write(all[0]);
  step('A computer writes each of the two with 64 bits. A lit lamp is a 1, a dark one a 0.', { curve: curveOf(all, 1), card: cardOf(all[0]), rows: both(one), wall: { strips: [], total: '0 bits', per: '' } }, { at, sound: 'soft' });
  step('The lamps go to the disk as they are: **128 bits, 16 bytes,** one row of the wall.', { curve: curveOf(all, 1), card: cardOf(all[0]), rows: both(one), wall: p.wall([0]) }, { at: ['v0-pack', 'bytes.extend(point.value', 'point.value.to_le_bytes()'], sound: 'ride' });
  const two = p.write(all[1]);
  step('10 seconds later, the next point. Again 128 bits.', { curve: curveOf(all, 2), card: cardOf(all[1]), rows: both(two), wall: p.wall([1]) }, { at, sound: 'ride' });
  let last; for (let i = 2; i < 12; i++) last = p.write(all[i]);
  step('Ten more points, ten more rows. **Look at the blue stripes:** the same lamps, again and again.', { curve: curveOf(all, 12), card: cardOf(all[11]), rows: both(last), wall: p.wall([2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) }, { at, sound: 'ride', key: true });
  const still = stillLamps();
  step(`**${still} of the 64 lamps never change** in 20 minutes. v0 writes them down 120 times.`, { curve: curveOf(all, 12), card: cardOf(all[11]), rows: [row('time', last.time, { count: `${still} stay` }), row('value', last.value)], wall: p.wall() }, { at, key: true, sound: 'no', ask: { text: 'Twenty minutes of points. **How many of the 64 time lamps never change?**', options: [['About 4', 4], ['About 20', 20], [String(still), still]], truth: still } });
  return { steps: out, end: { bad: true, say: '<b>Always 16 bytes a point.</b> Half of the wall is nearly the same time, written again.', go: 'Next: v1, write the step' } };
}

function v1() {
  const { out, step } = steps(), p = pen(1);
  /* one point is missed after the sixth, and later one comes 40 ms late */
  const all = [0, 1, 2, 3, 4, 5, 7, 8, 9, 10, 11].map((i, n) => ({ time: START + i * 10_000 + (n === 9 ? 40 : 0), value: LOAD[i] }));
  const show = (n, packed, fresh, curve = {}) => ({ curve: curveOf(all, n, curve), card: cardOf(all[n - 1]), rows: [row('time', packed.time), row('value', packed.value)], wall: p.wall(fresh) });
  const change = ['v1-put', 'let change = step', 'step - self.step'];
  step('Ana\'s points come like a clock: every 10 seconds. **v1 does not write the time.** It writes the step.', { curve: curveOf(all, 6), wall: p.wall() }, { key: true });
  const one = p.write(all[0]);
  step('The first point has no step before it. Its time goes down in full, with a mark in front: 68 bits.', show(1, one, [0]), { at: ['v1-change', 'out.write(change as u64, 64);'] });
  const two = p.write(all[1]);
  step('The second is 10,000 milliseconds later. That step is new, so it costs 68 bits too.', show(2, two, [1]), { at: change });
  const three = p.write(all[2]);
  step('The third comes 10,000 later again. The step did not change: **v1 writes one single bit, 0.**', show(3, three, [2]), { at: ['v1-change', '0 => out.write(0b0, 1),', 'out.write(0b0, 1)'], sound: 'yes', key: true });
  let packed; for (let i = 3; i < 6; i++) packed = p.write(all[i]);
  step('And so does every point after it. The blue half of the rows is gone.', show(6, packed, [3, 4, 5]), { at: change, sound: 'ride' });
  const missed = p.write(all[6]);
  step(`**${missed.time.code.length} bits,** more than the time in full. The step changed by 10,000, too much for the short codes.`, show(7, missed, [6], { gaps: [6], tags: [[7, 'one point missed', true]] }), { at: ['v1-change', '_ => {'], sound: 'no', key: true, ask: { text: 'A point is missed, so the next comes 20 seconds after the last. **How many bits does its time cost?**', options: [['1', 1], ['20', 20], ['68', 68]], truth: missed.time.code.length } });
  const back = p.write(all[7]);
  step(`The point after it is 10 seconds later again. The step changed back: ${back.time.code.length} bits once more.`, show(8, back, [7], { gaps: [6] }), { at: change });
  p.write(all[8]); const late = p.write(all[9]);
  step(`A point 40 ms late: the change is small, so it gets a short code of **${late.time.code.length} bits.**`, show(10, late, [8, 9], { gaps: [6], tags: [[10.004, '40 ms late']] }), { at: ['v1-change', '-63..=64 => {', '-63..=64'] });
  const last = p.write(all[10]);
  step('Blue is nearly gone from the wall. **But the value takes 64 bits every time,** also when it is the same.', show(11, last, [10], { gaps: [6] }), { at: ['v1-put', 'put_change(change, out);'], sound: 'no', key: true });
  return { steps: out, end: { bad: true, say: '<b>A punctual time costs 1 bit.</b> The value still costs 64, even when nothing changed.', go: 'Next: v2, write the change' } };
}

function v2() {
  const { out, step } = steps(), p = pen(2), all = points();
  const show = (n, packed, fresh) => ({ curve: curveOf(all, n), card: cardOf(all[n - 1]), rows: [row('time', packed.time), row('value', packed.value)], wall: p.wall(fresh) });
  const bits = (v) => binary(toBits(v), 64), changed = (a, b) => binary(toBits(a) ^ toBits(b), 64);
  const lay = (a, b) => ({ xor: { old: bits(a), now: bits(b), changed: changed(a, b), ...(a === b ? {} : { before: changed(a, b).indexOf('1'), after: 63 - changed(a, b).lastIndexOf('1') }) } });
  const one = p.write(all[0]);
  step('The same server, the same points. The first value is written in full: **0.45 takes 64 lamps.**', show(1, one, [0]), { at: ['v2-put', 'let bits = value.to_bits();', 'value.to_bits()'], key: true });
  step('The second value is 0.45 again. v2 lays the new number on the old one.', { curve: curveOf(all, 2), card: cardOf(all[1]), ...lay(0.45, 0.45), wall: p.wall() }, { at: ['v2-put', 'let changed = last ^ bits;', 'last ^ bits'] });
  const two = p.write(all[1]);
  step('Only lamps that differ stay lit. None do, so **the value costs one bit.**', show(2, two, [1]), { at: ['v2-put', 'return out.write(0b0, 1);', 'out.write(0b0, 1)'], sound: 'yes', key: true });
  let same; for (let i = 2; i < 6; i++) same = p.write(all[i]);
  step('Four more points, and nothing changed. Each one is **2 bits**: one for the time, one for the value.', show(6, same, [2, 3, 4, 5]), { at: ['v2-put', 'if changed == 0 {', 'changed == 0'], sound: 'ride' });
  const up = p.write(all[6]);
  step(`**The value: ${up.value.code.length} bits. The time: ${up.time.code.length}.** As numbers 0.45 and 0.46 are close. As bits they are not.`, { curve: curveOf(all, 7), card: cardOf(all[6]), ...lay(0.45, 0.46), wall: p.wall([6]) }, { at: ['v2-put', 'let changed = last ^ bits;', 'last ^ bits'], sound: 'no', key: true, ask: { text: '0.45 becomes 0.46, right on time. **Which half of the point costs more bits?**', options: [['The time', 'time'], ['The value', 'value'], ['Both the same', 'both']], truth: up.value.code.length > up.time.code.length ? 'value' : up.value.code.length < up.time.code.length ? 'time' : 'both' } });
  step(`v2 writes the window from the first difference to the last, and where it starts: ${up.value.head} bits of mark.`, show(7, up, []), { at: ['v2-put', 'out.write(middle, window.length());', 'out.write(middle, window.length())'] });
  p.write(all[7]); const down = p.write(all[8]);
  step(`Back to 0.45. The change fits the last window, so the mark shrinks to 2 bits: **${down.value.code.length} in all.**`, show(9, down, [7, 8]), { at: ['v2-put', 'out.write(0b10, 2);', 'out.write(0b10, 2)'] });
  const whole = createPacker(2); whole({ time: START, value: 45 }); const six = whole({ time: START + 10_000, value: 46 });
  step(`Whole numbers look friendlier in bits. **45 to 46 costs ${six.value.code.length} bits,** not ${up.value.code.length}.`, { curve: curveOf(all, 9), card: { value: '45 to 46', time: 'whole numbers', note: 'another series' }, ...lay(45, 46), wall: p.wall() }, { at: ['v2-around', 'let before = changed.leading_zeros()', 'changed.leading_zeros().min(31)'] });
  /* twenty minutes of a value that stays */
  const calm = series(120, 'same'), q = pen(2); for (const x of calm) q.write(x);
  step(`Twenty minutes of a value that stays: **${num(pack(2, calm).bytes)} bytes** instead of ${num(120 * 16)}.`, { curve: { pts: calm.map((x, i) => [i, x.value]), slots: 120, y: [0.42, 0.49], now: 119 }, card: cardOf(calm[119], '120 points'), rows: [row('time', { code: '0', head: 1 }), row('value', { code: '0', head: 1 })], wall: q.wall(q.strips.map((_, i) => i)) }, { at: ['v2-put', 'return out.write(0b0, 1);', 'out.write(0b0, 1)'], sound: 'hit', key: true });
  return { steps: out, end: { say: '<b>Small now.</b> But a chart of one day still has to unpack every single point.', go: 'Next: v3, keep summaries' } };
}

/* one day of Ana's server: the load stays for a few minutes, moves over the day, and jumps once */
export const dayValue = (i) => (i === 5530 ? 0.95 : Math.round((0.42 + 0.2 * Math.sin((i / 8640) * Math.PI * 2 - 1.2) + 0.02 * ((Math.floor(i / 37) * 7) % 5 - 2)) * 20) / 20);
export const daySeries = () => Array.from({ length: 8640 }, (_, i) => ({ time: START + i * 10_000, value: dayValue(i) }));
/* a line with few points that keeps every high and low: two for each piece of the range */
export function thin(list, from, span, pieces = 220) {
  const out = []; let lo = null, hi = null, at = -1;
  const flush = () => { if (lo) out.push(...[lo, hi].sort((a, b) => a.time - b.time).map((p) => [(p.time - from) / span, p.value])); };
  for (const p of list) { const piece = Math.floor((p.time - from) / span * pieces); if (piece !== at) { flush(); at = piece; lo = hi = p; } else { if (p.value < lo.value) lo = p; if (p.value > hi.value) hi = p; } }
  flush(); return out;
}
export const barsOf = (bars, from, span, step, extra = () => ({})) => bars.map((b, i) => ({ k: `${step}-${b.time}`, x: (b.time - from) / span, w: step / span, avg: average(b), min: b.min, max: b.max, ...extra(b, i) }));
export const dayTicks = [0, 0.25, 0.5, 0.75, 1].map((v) => [v, clock(START + v * DAY).slice(0, 5)]);
export const BOXES = [['points', 'points'], ['minutes', 'minute summaries'], ['hours', 'hour summaries']];
/* the three boxes of a store: how many of each, and how many bytes */
export function shelfOf(store, { gone = {}, focus = null, points = store.points(0, Infinity).length } = {}) {
  const z = store.size(), held = { points: [points, z.packed + z.fresh], minutes: [store.minutes.size, z.minutes], hours: [store.hours.size, z.hours] };
  return BOXES.map(([k, name]) => ({ k, name, short: k, n: gone[k] ? 'deleted' : num(held[k][0]), bytes: gone[k] ? '0 bytes' : bytes(held[k][1]), gone: !!gone[k], focus: focus === k }));
}

function v3() {
  const { out, step } = steps(), all = daySeries(), store = createStore();
  const line = thin(all, START, DAY), y = [0.1, 1.02];
  for (const p of all) store.insert(p);
  const hours = store.chart(START, START + DAY - 1, HOUR), tens = store.chart(START, START + DAY - 1, 10 * MINUTE), read = `${hours.read} numbers read`;
  const byHour = (extra) => ({ name: 'one bar for every hour', right: read, y, ticks: dayTicks, bars: barsOf(hours.bars, START, DAY, HOUR, extra) });
  const none = (k, name) => ({ k, name, short: k, n: 'none', bytes: ' ', gone: true });
  step('Ana wants a chart of the whole last day. **That is 8,640 points,** and v2 has to unpack every one.', { chart: { name: "Ana's server, one day", right: '8,640 points read', line, y, ticks: dayTicks, sweep: 'all' }, shelf: [{ k: 'points', name: 'points', n: '8,640', bytes: bytes(store.size().packed + store.size().fresh) }, none('minutes', 'minute summaries'), none('hours', 'hour summaries')] }, { key: true, sound: 'ride' });
  const first = all.slice(0, 6), s = summary(first[0].value);
  const numbers = (title, k, x) => ({ k, title, list: [['how many', num(x.count), true], ['sum', x.sum.toFixed(2)], ['lowest', String(x.min)], ['highest', String(x.max)]] });
  const zoom = (n) => ({ name: 'the first minute', dots: true, line: first.slice(0, n).map((p, i) => [(i + 0.5) / 6, p.value]), y: [0.1, 0.6], ticks: [[0, clock(START)], [1, clock(START + MINUTE)]] });
  step('So v3 does a little work while points arrive. For every minute it keeps **4 numbers.**', { chart: zoom(1), numbers: numbers('22:00 to 22:01', 'm', s) }, { at: ['v3-insert', 'add_to(&mut series.minutes', 'add_to(&mut series.minutes, minute, one)'], key: true });
  for (const p of first.slice(1)) add(s, summary(p.value));
  step('Five more points arrive. No list grows: **only these 4 numbers change.**', { chart: zoom(6), numbers: numbers('22:00 to 22:01', 'm', s) }, { at: ['v3-add', 'self.count += other.count;'], sound: 'soft' });
  step('The same for every hour. **4 numbers stand for 360 points.**', { chart: { name: 'the first hour', line: thin(all.slice(0, 360), START, HOUR, 90), y: [0.1, 0.6], ticks: [[0, '22:00'], [1, '23:00']] }, numbers: numbers('22:00 to 23:00', 'h', store.hours.get(START)) }, { at: ['v3-insert', 'add_to(&mut series.hours', 'add_to(&mut series.hours, hour, one)'] });
  step(`Now the chart reads ${hours.read} summaries. Each bar has the average, and reaches from lowest to highest.`, { chart: byHour(), shelf: shelfOf(store, { focus: 'hours' }) }, { at: ['v3-chart', 'between(&series.hours, from, to)'], sound: 'yes', key: true, ask: { text: 'Ana wants the whole day, one bar for every hour. **How many numbers does v3 read?**', options: [['8,640', 8640], ['1,440', 1440], ['24', 24]], truth: hours.read } });
  const spiky = hours.bars.findIndex((b) => b.max > 0.9), b = hours.bars[spiky];
  step(`One point jumped to 0.95. The average of its hour is ${average(b).toFixed(2)}, **but the highest value still shows it.**`, { chart: { ...byHour((_, i) => ({ focus: i === spiky })), notes: [[(spiky + 0.5) / 24, b.max, 'highest 0.95']] }, shelf: shelfOf(store) }, { at: ['v3-add', 'self.max = '] });
  const z = store.size(), perMinute = (z.packed + z.fresh) / 1440;
  step(`A surprise in the boxes: 6 packed points take ${Math.round(perMinute)} bytes. **Their summary takes 40.**`, { chart: byHour(), shelf: shelfOf(store, { focus: 'minutes' }) }, { at: ['v3-insert', 'add_to(&mut series.minutes', 'add_to(&mut series.minutes, minute, one)'], sound: 'soft' });
  store.expire(START + 2 * DAY);
  step('A day later the points are deleted. **The curve still stands,** made of summaries.', { chart: { k: 'later', name: 'the same day, later', right: `${num(tens.read)} numbers read`, y, ticks: dayTicks, line, gone: 1.01, bars: barsOf(tens.bars, START, DAY, 10 * MINUTE) }, shelf: shelfOf(store, { gone: { points: true }, focus: 'minutes' }) }, { at: ['v3-expire', 'series.pieces.retain(', 'p.last >= day_ago'], sound: 'off', key: true });
  store.expire(START + 9 * DAY);
  step('After a week the minutes go too, after 90 days the hours. **Every age has its own detail.**', { chart: { ...byHour(), name: 'a week later' }, shelf: shelfOf(store, { gone: { points: true, minutes: true }, focus: 'hours' }) }, { at: ['v3-expire', 'series.minutes.retain(', 't >= week_ago'], sound: 'off' });
  return { steps: out, end: { say: '<b>That is a time series database.</b> Small points, quick charts, and old data fades. Now try to break it.', go: null } };
}

export const stories = [v0, v1, v2, v3];
