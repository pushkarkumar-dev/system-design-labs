/* The time series database of labs/timeseries-db in the browser: the same codes, bit for bit, and the same rules for the
   summaries. A point is { time, value }, time in milliseconds since 1970. Bits are kept as a text of 0 and 1, so that
   the picture can show them. labs/timeseries-db/tests/page.rs packs the same points with the Rust code and compares.
   how: { short: the long code is only for the very first times, count: a bar counts summaries and not points }. These are
   the two mistakes of the missions. */

export const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR, PIECE = 120, SUMMARY = 40;
/* the start of the hour in which every story begins */
export const START = 1_699_999_200_000;

const view = new DataView(new ArrayBuffer(8));
export const toBits = (value) => { view.setFloat64(0, value); return view.getBigUint64(0); };
export const toNumber = (bits) => { view.setBigUint64(0, bits); return view.getFloat64(0); };
/* the lowest `count` bits of a number, as a text */
export const binary = (number, count) => BigInt.asUintN(count, BigInt(number)).toString(2).padStart(count, '0');
const zerosInFront = (n) => (n ? 64 - n.toString(2).length : 64), zerosBehind = (n) => (n ? /0*$/.exec(n.toString(2))[0].length : 64);

/* v1.rs put_change: small changes happen often, so they get the short codes. `head` says how many bits are the mark */
export function changeCode(change, how = {}) {
  if (change === 0) return { code: '0', head: 1 };
  if (change >= -63 && change <= 64) return { code: '10' + binary(change + 63, 7), head: 2 };
  if (change >= -255 && change <= 256) return { code: '110' + binary(change + 255, 9), head: 3 };
  if (how.short ? Math.abs(change) < 1_000_000_000 : change >= -2047 && change <= 2048) return { code: '1110' + binary(change + 2047, 12), head: 4 };
  return { code: '1111' + binary(change, 64), head: 4 };
}

/* v1.rs Times: what has to be known about the time of the last point */
export function createTimes(how = {}) {
  let last = 0, step = 0;
  return {
    put(time) { const now = time - last, change = now - step; last = time; step = now; return { ...changeCode(change, how), change, step: now }; },
    /* v1.rs take_change, then take. Gives the time, and how many bits were read */
    take(bits, at) {
      let i = at, change = 0; const read = (n) => { const x = BigInt('0b' + bits.slice(i, i + n)); i += n; return x; };
      if (read(1) === 0n) change = 0; else if (read(1) === 0n) change = Number(read(7)) - 63; else if (read(1) === 0n) change = Number(read(9)) - 255; else if (read(1) === 0n) change = Number(read(12)) - 2047; else change = Number(BigInt.asIntN(64, read(64)));
      step += change; last += step; return [last, i];
    },
  };
}

/* v2.rs Values: XOR with the last value, and only the window that has all the ones */
export function createValues() {
  let last = null, window = null;
  return {
    put(value) {
      const bits = toBits(value), before = last; last = bits;
      if (before === null) return { code: binary(bits, 64), head: 0, kind: 'first', changed: null };
      const changed = before ^ bits; if (changed === 0n) return { code: '0', head: 1, kind: 'same', changed };
      const lead = Math.min(zerosInFront(changed), 31), after = zerosBehind(changed);
      let kind = 'window', head = '10';
      if (!(window && window.before <= lead && window.after <= after)) { window = { before: lead, after }; kind = 'new'; head = '11' + binary(lead, 5) + binary(64 - lead - after - 1, 6); }
      const length = 64 - window.before - window.after;
      return { code: head + binary(changed >> BigInt(window.after), length), head: head.length, kind, changed, window: { ...window }, length };
    },
    take(bits, at) {
      let i = at; const read = (n) => { const x = BigInt('0b' + bits.slice(i, i + n)); i += n; return x; };
      if (last === null) { last = read(64); return [toNumber(last), i]; }
      if (read(1) === 1n) {
        if (read(1) === 1n) { const before = Number(read(5)), length = Number(read(6)) + 1; window = { before, after: 64 - before - length }; }
        last ^= read(64 - window.before - window.after) << BigInt(window.after);
      }
      return [toNumber(last), i];
    },
  };
}

/* one point as the version writes it: the bits of its time and the bits of its value */
export function createPacker(version, how = {}) {
  const times = createTimes(how), values = createValues();
  return (p) => {
    if (version === 0) return { time: { code: binary(p.time, 64), head: 0 }, value: { code: binary(toBits(p.value), 64), head: 0 } };
    const time = times.put(p.time);
    return { time, value: version === 1 ? { code: binary(toBits(p.value), 64), head: 0 } : values.put(p.value) };
  };
}
export const size = (packed) => packed.time.code.length + packed.value.code.length;

/* v0.rs writes the numbers with the lowest byte first */
const little = (bits) => bits.match(/.{8}/g).reverse().join('');
/* v0.rs, v1.rs, v2.rs pack: the bytes of a whole piece, as hex */
export function pack(version, points, how = {}) {
  const put = createPacker(version, how);
  let bits = version ? binary(points.length, 16) : '';
  for (const p of points) { const { time, value } = put(p); bits += version ? time.code + value.code : little(time.code) + little(value.code); }
  bits = bits.padEnd(Math.ceil(bits.length / 8) * 8, '0');
  return { bits, hex: (bits.match(/.{8}/g) || []).map((b) => parseInt(b, 2).toString(16).padStart(2, '0')).join(''), bytes: bits.length / 8 };
}
/* v1.rs and v2.rs unpack */
export function unpack(version, bits) {
  if (version === 0) return (bits.match(/.{128}/g) || []).map((b) => ({ time: Number(BigInt('0b' + little(b.slice(0, 64)))), value: toNumber(BigInt('0b' + little(b.slice(64)))) }));
  const times = createTimes(), values = createValues(), count = parseInt(bits.slice(0, 16), 2), out = []; let at = 16;
  for (let n = 0; n < count && at < bits.length; n++) {
    const [time, a] = times.take(bits, at); at = a; let value;
    if (version === 1) { value = toNumber(BigInt('0b' + bits.slice(at, at + 64))); at += 64; } else [value, at] = values.take(bits, at);
    out.push({ time, value });
  }
  return out;
}
/* how many points do not come back exactly as they went in */
export function wrong(version, points, how = {}) {
  const back = unpack(version, pack(version, points, how).bits);
  return points.filter((p, i) => !back[i] || back[i].time !== p.time || toBits(back[i].value) !== toBits(p.value)).length;
}

/* ---------- v3.rs ---------- */
export const start = (time, step) => time - (((time % step) + step) % step);
export const summary = (value) => ({ count: 1, sum: value, min: value, max: value });
/* Summary::add */
export function add(into, other, how = {}) { into.count += how.count ? 1 : other.count; into.sum += other.sum; into.min = Math.min(into.min, other.min); into.max = Math.max(into.max, other.max); }
export const average = (s) => s.sum / s.count;

export function createStore(how = {}) {
  const store = { pieces: [], fresh: [], minutes: new Map(), hours: new Map(), last: null };
  const addTo = (map, time, part) => { const s = map.get(time); if (s) add(s, part, how); else map.set(time, { ...part }); };
  store.insert = (p) => {
    if (store.last !== null && p.time <= store.last) return false; store.last = p.time; store.fresh.push(p);
    if (store.fresh.length === PIECE) { const list = store.fresh; store.pieces.push({ first: list[0].time, last: list[PIECE - 1].time, bytes: pack(2, list).bytes, points: list }); store.fresh = []; }
    const one = summary(p.value); addTo(store.minutes, start(p.time, MINUTE), one); addTo(store.hours, start(p.time, HOUR), one); return true;
  };
  store.points = (from, to) => [...store.pieces.filter((q) => q.last >= from && q.first <= to).flatMap((q) => q.points), ...store.fresh].filter((p) => p.time >= from && p.time <= to);
  /* chart: from hours or minutes when they fit into a step. `read` counts the points or summaries it looked at */
  store.chart = (from, to, step) => {
    const first = start(from, step), pick = (map) => [...map.entries()].filter(([t]) => t >= first && t <= to).sort((a, b) => a[0] - b[0]);
    const parts = step % HOUR === 0 ? pick(store.hours) : step % MINUTE === 0 ? pick(store.minutes) : store.points(first, to).map((p) => [p.time, summary(p.value)]);
    const bars = new Map(); for (const [time, part] of parts) addTo(bars, start(time, step), part);
    return { bars: [...bars.entries()].sort((a, b) => a[0] - b[0]).map(([time, s]) => ({ time, ...s })), read: parts.length };
  };
  store.expire = (now) => {
    store.pieces = store.pieces.filter((q) => q.last >= now - DAY); store.fresh = store.fresh.filter((p) => p.time >= now - DAY);
    for (const [map, keep] of [[store.minutes, 7 * DAY], [store.hours, 90 * DAY]]) for (const t of [...map.keys()]) if (t < now - keep) map.delete(t);
  };
  store.size = () => ({ packed: store.pieces.reduce((n, q) => n + q.bytes, 0), fresh: store.fresh.length * 16, minutes: store.minutes.size * SUMMARY, hours: store.hours.size * SUMMARY });
  return store;
}

/* ---------- the signals a visitor can choose. All of them are made up, one point every 10 seconds ---------- */
export const SIGNALS = {
  same: () => 0.45,
  whole: (i) => 45 + (((i * 7) % 10) + 10) % 10,
  cents: (i) => (45 + (((i * 7) % 10) + 10) % 10) / 100,
  sine: (i) => Math.sin(i / 10),
};
export const series = (n, signal = 'same', from = 0) => Array.from({ length: n }, (_, i) => ({ time: START + (from + i) * 10_000, value: SIGNALS[signal](from + i) }));
export const clock = (time) => { const d = new Date(time); return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}:${String(d.getUTCSeconds()).padStart(2, '0')}`; };
