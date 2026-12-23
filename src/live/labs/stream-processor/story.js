/* The four episodes, one for each version, all with the same coffee sales. What counts where, what is too late, where
   a lid falls and what the plate holds is asked of windows.js, not written down. */
import { createArrival, createEventWindows, createWindows, createStore, createTable, createProcessor, trunc } from './windows.js';
import { clock, picture } from './picture.js';

const sale = (id, t, at = t) => ({ id, t, v: 1, at });
export const TUNNEL = [72, 120];
export const IN_TUNNEL = Array.from({ length: 12 }, (_, i) => sale('t' + (i + 1), 74 + 4 * i, 128));
/* in the order in which the office hears them: `t` is when a cup was sold, `at` when the office heard of it */
export const SALES = [sale('a', 6), sale('b', 19), sale('c', 33), sale('d', 47), sale('e', 62), sale('f', 54, 66), sale('g', 68), ...IN_TUNNEL, sale('h', 133), sale('i', 146), sale('z', 26, 152), sale('j', 163), sale('k', 188), sale('l', 194)];
const WIDE = [0, 218], PHONE = [0, 135], LATER = [60, 152];
class Crash extends Error {}

export const cups = (n) => `${n} ${n === 1 ? 'cup' : 'cups'}`;
export const result = (start, count, truth) => ({ start, text: count === truth ? cups(count) : `${count}, not ${truth}`, bad: count !== truth });

function episode(v) {
  const made = v === 0 ? createArrival() : v === 1 ? createEventWindows() : v === 2 ? createWindows() : null;
  const steps = [], heard = [], late = new Set(), lids = new Map(), sums = new Map(), line = [];
  const now = { time: 0, judge: false, view: { wide: WIDE, narrow: PHONE }, tunnel: false };
  const e = {
    v, made, steps, now, heard, late, lids, sums, line, next: 0,
    close(ended, at) { for (const r of ended) { lids.set(r.start, { start: r.start, end: r.end, at }); sums.set(r.start, r.count); } },
    /* the office hears of every sale up to this moment, and the program of the version works on each one */
    hear(upTo) {
      for (; e.next < SALES.length && SALES[e.next].at <= upTo; e.next++) {
        const s = SALES[e.next]; heard.push(s);
        if (!made) continue;
        const out = made.add(s, s.at);
        if (out.late) late.add(s.id);
        e.close(out.ended, s.at);
        if (v === 2 && !out.late) e.climb(Math.max(0, made.watermark), s.at);
      }
      now.time = upTo;
    },
    climb(x, at) { if (!line.length) line.push([0, 0]); const last = line.at(-1)[0]; if (x > last) line.push([last, at], [x, at]); },
    openIds: () => new Set(made ? made.sums.list().flatMap((r) => r.ids) : []),
    state(s) { return late.has(s.id) ? 'late' : e.openIds().has(s.id) ? 'open' : 'done'; },
    truth: (start) => heard.filter((s) => trunc(s.t, 60) === start).length,
    results: () => [...sums].map(([start, count]) => ({ ...result(start, count, now.judge ? e.truth(start) : count) })),
    step(say, at, extra = {}) {
      const { ask, sound = 'step', key = false, focus, lid, ...rest } = extra;
      const f = {
        v, view: now.view, now: now.time, train: now.time, tunnel: now.tunnel ? TUNNEL : null,
        sales: heard.map((s) => ({ id: s.id, sold: s.t, heard: s.at, state: e.state(s), focus: s.id === focus })),
        lids: [...lids.values()].map((l) => ({ ...l, focus: l.start === lid })),
        results: e.results(), line: v === 2 && line.length ? [...line, [line.at(-1)[0], now.time]] : null,
        ...rest,
      };
      steps.push({ say, at, view: (room) => picture(f, room), ask, sound, key, f });
    },
  };
  return e;
}

/* the train is in the tunnel, and the till keeps what it can't send */
function till(upTo) {
  const n = IN_TUNNEL.filter((s) => s.t <= upTo).length;
  return { marks: [{ k: 'till', sold: 96, track: .05, side: 'top', text: `${cups(n)} stuck in the till`, short: `${n} in the till`, tone: 'plain' }] };
}

function v0() {
  const e = episode(0), { step, hear, now } = e, A = 'v0-add';
  now.tunnel = true;
  hear(6); step('Nina sells coffee on a train. Omar, in the office, wants to know: **how many cups in each minute?**', [A, 'start := now.Truncate(w.size)'], { focus: 'a', onTime: true });
  hear(47); step('Each sale is a dot. To the right: when Nina sold it. Upwards: when the office heard of it.', [A, 'w.sums.add(start, w.size, e)'], { focus: 'd', onTime: true, sound: 'soft' });
  hear(62); step('The program counts a cup in the minute in which it arrives. 12:01 begins, so row one closes.', [A, 'ended := w.sums.endedBy(now)'], { lid: 0, key: true, sound: 'hit' });
  hear(66); step('This cup was sold at 12:00:54. The signal was weak, so it arrives at 12:01:06. **It counts for 12:01.**', [A, 'start := now.Truncate(w.size)'], { focus: 'f' });
  hear(100); step('Then the train is in a tunnel. The till has no network. Nina goes on selling, and the office hears nothing.', [A, 'func (w *ArrivalWindows) Add('], { ...till(100), sound: 'off' });
  now.time = 120; e.close(e.made.tick(120).ended, 120); step('By the office clock 12:01 is over. Its row closes with 3 cups.', ['v0-tick', 'return w.sums.endedBy(now)'], { ...till(118), lid: 60, sound: 'soft' });
  now.judge = true; hear(128); const landed = trunc(IN_TUNNEL[0].at, 60);
  step('**12:02.** The thin lines point down to where these cups belong. The row of 12:01 should have 14.', [A, 'start := now.Truncate(w.size)'], { key: true, sound: 'no', ask: { text: 'The train leaves the tunnel. Twelve cups sold in 12:01 arrive at once. **Which minute gets them?**', options: [['12:01', 60], ['12:02', 120], ['Six each', 90]], truth: landed } });
  hear(163); step('Then a cup from 12:00:26 turns up, two minutes late. It counts for 12:02 as well.', [A, 'w.sums.add(start, w.size, e)'], { focus: 'z', marks: [{ k: 'z', sold: 26, heard: 152, side: 'top', narrowSide: 'right', text: '2 minutes late', tone: 'plain' }] });
  now.time = 180; e.close(e.made.tick(180).ended, 180); step('The row of 12:02 closes with 16 cups. Nina sold 3 in that minute.', ['v0-tick', 'return w.sums.endedBy(now)'], { lid: 120, key: true, sound: 'no' });
  /* the same sales, read again the next day: all of them arrive at once */
  const again = createArrival(); for (const s of e.heard) again.add(s, 190);
  const second = again.tick(240).ended, same = second.length === e.sums.size && second.every((r) => e.sums.get(r.start) === r.count);
  step(`**No.** Read again later, all ${e.heard.length} cups arrive within one second and count for one minute.`, [A, 'start := now.Truncate(w.size)'], { sound: 'ride', key: true, now: 190, train: 190, sales: e.heard.map((s) => ({ id: s.id, sold: s.t, heard: 190, state: 'done' })), lids: [], results: [{ start: 60, text: cups(second[0].count), bad: true, from: false }], ask: { text: 'Tomorrow Omar reads the same sales again from a file. **Do the same sums come out?**', options: [['Yes, the same', true], ['No, other sums', false]], truth: same } });
  return { steps: e.steps, end: { bad: true, say: '<b>The sums follow the network, not the train.</b> They should follow the time of the sale.', go: 'Next: v1, when it was sold' } };
}

function v1() {
  const e = episode(1), { step, hear, now, late } = e, A = 'v1-add';
  now.tunnel = true;
  hear(19); step('Same sales. Now a cup counts for the minute in which Nina sold it: **the columns stand up.**', [A, 'start := e.Time.Truncate(w.size)'], { focus: 'b', key: true, sound: 'ride' });
  hear(47); step('From left to right decides the minute. How high a dot lies does not matter.', [A, 'w.sums.add(start, w.size, e)'], { focus: 'd', sound: 'soft' });
  hear(62); step('The first cup of 12:01 arrives, so 12:00 must be complete. A lid, and its sum: **4 cups.**', [A, 'ended = w.sums.endedBy(start)'], { lid: 0, key: true, sound: 'hit' });
  now.judge = true; hear(66);
  step('**Nowhere.** It lands on top of the lid. Omar reads 4 cups, and Nina sold 5.', [A, 'return nil, true'], { focus: 'f', key: true, sound: 'no', ask: { text: 'A cup that Nina sold at 12:00:54 arrives only now, after the lid. **Where does it count?**', options: [['In 12:00', 0], ['In 12:01', 60], ['Nowhere', -1]], truth: late.has('f') ? -1 : 0 } });
  hear(100); step('The tunnel again. No cup arrives, so no column closes. This program never looks at a clock.', [A, 'func (w *EventWindows) Add('], { ...till(100), sound: 'off' });
  hear(128); step('Twelve cups at once, and every one lands in 12:01. **A tunnel alone does no harm.**', [A, 'w.sums.add(start, w.size, e)'], { key: true, sound: 'yes' });
  hear(133); step('The first cup of 12:02 closes 12:01, with all 14 cups.', [A, 'ended = w.sums.endedBy(start)'], { lid: 60, sound: 'hit' });
  return { steps: e.steps, end: { bad: true, say: '<b>The right minute now.</b> But one cup was 12 seconds on its way, and the lid had already fallen.', go: 'Next: v2, let the lid wait' } };
}

function v2() {
  const e = episode(2), { step, hear, now, made } = e, A = 'v2-add', W = 'v2-watermark';
  now.tunnel = true;
  hear(6); step('Same sales. Now the lid waits. A line follows the newest sale, **5 seconds behind it.**', [W, 'return w.newest.Add(-w.Lag)'], { focus: 'a', tag: '5 s behind', key: true });
  hear(47); step('Every newer sale pulls the line to the right. Time pushes it up. So it climbs.', [A, 'w.newest = e.Time'], { focus: 'd', tag: '5 s behind', sound: 'soft' });
  hear(62); step(`12:01 has begun. The line is still ${60 - made.watermark} seconds short of the end of the column, so no lid yet.`, [A, 'return w.sums.endedBy(w.Watermark()), late'], { focus: 'e', tag: '5 s behind', key: true });
  now.judge = true; hear(66); step('The cup from 12:00:54 arrives. The line is past it, but its column has no lid: **it counts.**', [A, 'if start.Add(w.Size).After(w.Watermark()) {'], { focus: 'f', key: true, sound: 'yes' });
  hear(68); const closer = SALES[e.next - 1];
  step('**A sale of 12:01:05 or later.** This one is from 12:01:08: the line passes the end, and the lid falls.', [A, 'return w.sums.endedBy(w.Watermark()), late'], { lid: 0, sound: 'hit', key: true, ask: { text: 'The first column is still open. **What has to happen before it gets its lid?**', options: [['The clock shows 12:01', 'clock'], ['A sale of 12:01:05 or later', 'sale'], ['A few quiet seconds', 'quiet']], truth: closer.t >= 65 ? 'sale' : 'clock' } });
  hear(116); step('In the tunnel no sale arrives. The line stands still, and no lid falls, however long it takes.', [W, 'return w.newest.Add(-w.Lag)'], { ...till(116), sound: 'off' });
  hear(128); step('Out of the tunnel. The line has waited, so all twelve get in, and it runs on after them.', [A, 'w.sums.add(start, w.Size, e)'], { key: true, sound: 'yes' });
  hear(133); step('This line is the **watermark**: up to here, all sales are probably in. It closes 12:01 with 14 cups.', [W, 'return w.newest.Add(-w.Lag)'], { lid: 60, tag: 'watermark', sound: 'hit' });
  hear(152); step('A cup from 12:00:26 turns up, two minutes late. Its column got a lid long ago: **it is lost.**', [A, 'late = true'], { focus: 'z', sound: 'no', key: true, marks: [{ k: 'z', sold: 26, heard: 152, side: 'top', narrowSide: 'right', text: '2 minutes late', tone: 'bad' }] });
  now.view = { wide: WIDE, narrow: LATER }; now.tunnel = false;
  hear(194); step('At the end of the line Nina sells two more cups, in 12:03. The line has closed 12:02 on the way.', [A, 'w.newest = e.Time'], { focus: 'l', lid: 120, sound: 'soft' });
  now.time = 199; const waits = made.sums.list();
  step('**Never.** The clock goes on, but only a newer sale moves the line. Two cups wait for a lid.', [W, 'return w.newest.Add(-w.Lag)'], { tag: 'stands still', sound: 'no', key: true, ask: { text: 'Nobody buys coffee any more. **When does the column of 12:03 get its lid?**', options: [['At 12:04', 'four'], ['Five seconds after 12:04', 'five'], ['Never', 'never']], truth: waits.length ? 'never' : 'four' } });
  const gone = new Set(waits.flatMap((r) => r.ids)), left = e.heard.filter((s) => !gone.has(s.id)).map((s) => ({ id: s.id, sold: s.t, heard: s.at, state: e.state(s) }));
  step(`Then the power fails. The open column was only in the memory of the program: **${cups(gone.size)} gone.**`, [A, 'w.sums.add(start, w.Size, e)'], { sales: left, crash: [...gone].map((id) => 's' + id), jolt: 1, sound: 'off', key: true, line: null, results: [...e.results(), { start: 180, text: `0, not ${gone.size}`, bad: true, from: false }] });
  return { steps: e.steps, end: { bad: true, say: '<b>Slow cups get in now.</b> But a column without a lid lives only in the memory of the program.', go: 'Next: v3, write it down' } };
}

export function plate(c, focus) {
  const open = c.open.map((r) => [clock(r.start), r.count]), o = c.output, done = o.ended.map((r) => [clock(r.start), r.count]);
  return {
    focus,
    next: [`next: sale ${c.next + 1}`, `next: ${c.next + 1}`],
    open: open.length > 2 ? [`open: ${open.length} columns`, `open: ${open.length}`] : open.length ? [`open: ${open.map(([t, n]) => `${t} has ${n}`).join(', ')}`, `open: ${open.map(([, n]) => n).join(', ')}`] : ['open: nothing', 'open: 0'],
    last: !o.batch ? ['no batch yet', 'none'] : done.length ? [`batch ${o.batch}: ${done.map(([t, n]) => `${t} has ${n}`).join(', ')}`, `batch ${o.batch}: ${done.map((d) => d[1]).join(', ')}`] : o.late.length ? [`batch ${o.batch}: ${o.late.length} too late`, `batch ${o.batch}`] : [`batch ${o.batch}: no lid yet`, `batch ${o.batch}`],
  };
}

function v3() {
  const e = episode(3), { step, hear, now, heard, late, lids } = e, P = 'v3-step', store = createStore(), table = createTable();
  now.tunnel = true;
  /* the log holds what the office has heard so far, and the processor reads it in fours */
  const log = { slice: (a, b) => heard.slice(a, b) }, processor = createProcessor({}, log, store, table, 4);
  const read = () => { const out = processor.step(); if (out.more) { e.close(out.next.output.ended, now.time); for (const s of out.next.output.late) late.add(s.id); } return out; };
  const open = () => new Set(store.load().open.flatMap((r) => r.ids));
  e.state = (s) => (late.has(s.id) ? 'late' : heard.indexOf(s) >= store.load().next ? 'new' : open().has(s.id) ? 'open' : 'done');
  e.results = () => table.rows.map((r) => result(r.start, r.count, now.judge ? e.truth(r.start) : r.count));
  const dots = () => heard.map((s) => ({ id: s.id, sold: s.t, heard: s.at, state: e.state(s) }));
  const send = (batch, start, lost) => [{ k: `w${batch}${lost ? 'again' : ''}`, from: 'p:last', to: 'res' + start, text: `batch ${batch}`, ms: 900, lost }];
  const dark = (say, at, extra) => { const gone = open(); step(say, at, { sales: dots().filter((s) => !gone.has(s.id)), crash: [...gone].map((id) => 's' + id), dark: true, jolt: 1, sound: 'off', key: true, plate: plate(store.load()), ...extra }); };

  hear(47); read(); step('Same sales. Now the program saves **a plate of stone**: where it is in the log, and the open cups.', [P, 'return true, p.store.Save(next)'], { plate: plate(store.load(), 'open'), key: true, sound: 'hit' });
  now.judge = true; hear(68); read();
  step('The line closes 12:00. Its 5 cups go onto the plate first. Omar does not have them yet.', [P, 'next := p.work(last, events)'], { plate: plate(store.load(), 'last'), lid: 0 });
  read(); step('The next step begins by handing it over: Omar gets 12:00 with 5 cups, as **batch 2**.', [P, 'err = p.sink.Write(last.Output)'], { plate: plate(store.load()), sends: send(2, 0), key: true, sound: 'yes' });
  hear(128); read(); step('Out of the tunnel come twelve cups. The program takes four of them, and saves the plate.', [P, 'events, err := p.source.Read(last.Next, p.batch)'], { plate: plate(store.load(), 'open'), sound: 'ride' });
  dark('Then the power fails. All that was in memory is gone. **The plate is stone.**', [P, 'last, err := p.store.Load()']);
  const known = store.load().open.find((r) => r.start === 60).count;
  step(`**${cups(known)}**, as the plate says. They grow back from it, and reading goes on after them.`, [P, 'last, err := p.store.Load()'], { plate: plate(store.load(), 'open'), sales: dots().map((s) => ({ ...s, from: open().has(s.id) ? 'anchor' : undefined })), sound: 'yes', key: true, ask: { text: 'The power is back, and the program starts again. **How many cups of 12:01 does it know?**', options: [['None', 0], [`${known} cups`, known], ['All 14 cups', 14]], truth: known } });
  read(); read(); step('It reads on, four cups at a time, and after each four it saves the plate again.', [P, 'events, err := p.source.Read(last.Next, p.batch)'], { plate: plate(store.load(), 'next'), sound: 'soft' });
  now.view = { wide: WIDE, narrow: [0, 218] }; hear(163); read();
  step('12:01 gets its lid with 14 cups, and the old cup is too late. Both go onto the plate.', [P, 'return true, p.store.Save(next)'], { plate: plate(store.load(), 'last'), lid: 60 });
  now.view = { wide: WIDE, narrow: LATER }; now.tunnel = false; hear(194);
  const batch = store.load().output.batch;
  /* the program dies after the table has the result, and before the next plate is saved */
  try { processor.step((p) => { if (p === 'save') throw new Crash(); }); } catch (x) { if (!(x instanceof Crash)) throw x; }
  dark(`Omar gets batch ${batch}: 12:01 has 14 cups. Before the next plate is saved, **the power fails again.**`, [P, 'err = p.sink.Write(last.Output)'], { sends: send(batch, 60) });
  const wrote = processor.step().fresh; e.close(store.load().output.ended, now.time);
  const shown = table.rows.filter((r) => r.start === 60).reduce((n, r) => n + r.count, 0);
  if (wrote) throw new Error('the table took a batch twice');
  step(`**${cups(shown)}.** The table has batch ${batch} already, and drops the copy.`, ['v3-table', 'if o.Batch <= t.last {'], { plate: plate(store.load()), sends: send(batch, 60, true), lid: 120, sound: 'yes', key: true, ask: { text: `It starts from the old plate and sends **batch ${batch} again**. What does Omar read for 12:01 now?`, options: [['14 cups', 14], ['28 cups', 28], ['Nothing', 0]], truth: shown } });
  read(); step('Then Omar gets 12:02 with 3 cups. Every cup was counted once, or was truly too late.', [P, 'err = p.sink.Write(last.Output)'], { plate: plate(store.load()), sends: send(batch + 1, 120), sound: 'hit' });
  return { steps: e.steps, end: { say: '<b>A crash changes nothing now.</b> The plate remembers, and the table takes each batch once.', go: null } };
}

export const stories = [v0, v1, v2, v3];
