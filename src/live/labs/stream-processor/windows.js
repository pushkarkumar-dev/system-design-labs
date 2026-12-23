/* The stream processor in small, with the rules of labs/stream-processor/pkg/stream: the four versions, the store, the
   table and the log that they read. No pictures. Times are seconds after 12:00:00. A sale is { id, t, v }: `t` is when it
   was sold, never when it arrived. check.mjs and the Go test page_test.go ask both the same questions.
   `how` is what a mission changed: oldIsLate (v2 refuses whatever is older than the watermark), saveFirst (v3 saves its
   place before it writes the results). */

export const trunc = (t, step) => Math.floor(t / step) * step;

/* the windows that are still open. Each one also keeps the ids of its sales, for the picture */
function createSums() {
  let open = new Map();
  const put = (r) => open.set(`${r.start}|${r.key}`, r), inOrder = (l) => l.sort((a, b) => a.start - b.start || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return {
    put,
    add(start, size, e) {
      const key = e.key ?? 'shop';
      if (!open.has(`${start}|${key}`)) put({ start, end: start + size, key, count: 0, sum: 0, ids: [] });
      const r = open.get(`${start}|${key}`);
      r.count++; r.sum += e.v; r.ids.push(e.id);
    },
    endedBy(now) {
      const ended = [...open.values()].filter((r) => r.end <= now);
      for (const r of ended) open.delete(`${r.start}|${r.key}`);
      return inOrder(ended);
    },
    list: () => inOrder([...open.values()].map((r) => ({ ...r, ids: [...r.ids] }))),
    clear() { open = new Map(); },
  };
}

/* v0: a sale counts in the minute in which it arrives */
export function createArrival(size = 60) {
  const sums = createSums();
  return {
    sums,
    add(e, now) { const ended = sums.endedBy(now); sums.add(trunc(now, size), size, e); return { ended, late: false }; },
    tick: (now) => ({ ended: sums.endedBy(now), late: false }),
  };
}

/* v1: it counts in the minute in which it was sold, and the first sale of the next minute closes the one before */
export function createEventWindows(size = 60) {
  const sums = createSums();
  let newest = -Infinity;
  return {
    sums,
    add(e) {
      const start = trunc(e.t, size);
      if (start < newest) return { ended: [], late: true };
      newest = start;
      const ended = sums.endedBy(start);
      sums.add(start, size, e);
      return { ended, late: false };
    },
  };
}

/* v2: a window closes when the watermark reaches its end */
export function createWindows({ size = 60, step = size, lag = 5 } = {}, how = {}) {
  const w = {
    sums: createSums(), newest: -Infinity,
    get watermark() { return w.newest - lag; },
    startsOf(t) { const starts = []; for (let s = trunc(t, step); s + size > t; s -= step) starts.push(s); return starts; },
    add(e) {
      let late = true;
      for (const start of w.startsOf(e.t)) {
        if (how.oldIsLate ? e.t > w.watermark : start + size > w.watermark) { w.sums.add(start, size, e); late = false; }
      }
      if (e.t > w.newest) w.newest = e.t;
      return { ended: w.sums.endedBy(w.watermark), late };
    },
  };
  return w;
}

/* v3: the plate (one checkpoint, replaced in one move) and the table that knows the number of its last batch */
const empty = () => ({ next: 0, newest: -Infinity, open: [], output: { batch: 0, ended: [], late: [] } });
export function createStore() {
  let saved = empty();
  return { load: () => structuredClone(saved), save(c) { saved = structuredClone(c); } };
}
export function createTable() {
  const table = {
    last: 0, rows: [], late: [],
    write(o) {
      if (o.batch <= table.last) return false;
      table.rows.push(...structuredClone(o.ended)); table.late.push(...o.late); table.last = o.batch;
      return true;
    },
  };
  return table;
}

/* v3: v2 and a crash changes nothing. `tape` is a list of sales, the number of a sale is its place in it.
   `point` is called before and after each write and each save: a test or a harm kills the program there, by throwing */
export function createProcessor(settings, tape, store, table, batch, how = {}) {
  function work(last, events) {
    const w = createWindows(settings, how);
    w.newest = last.newest;
    for (const r of last.open) w.sums.put(r);
    const output = { batch: last.output.batch + 1, ended: [], late: [] };
    for (const e of events) {
      const { ended, late } = w.add(e);
      output.ended.push(...ended);
      if (late) output.late.push(e);
    }
    return { next: last.next + events.length, newest: w.newest, open: w.sums.list(), output };
  }
  return {
    step(point = () => {}) {
      const last = store.load(), write = (o) => { point('write'); const fresh = table.write(o); point('written'); return fresh; }, save = (c) => { point('save'); store.save(c); point('saved'); };
      let fresh = false;
      if (!how.saveFirst) fresh = write(last.output);
      const events = tape.slice(last.next, last.next + batch);
      if (!events.length) return { more: false, fresh, wrote: last.output, next: last };
      const next = work(last, events);
      save(next);
      if (how.saveFirst) fresh = write(next.output);
      return { more: true, fresh, wrote: how.saveFirst ? next.output : last.output, next, events };
    },
  };
}
