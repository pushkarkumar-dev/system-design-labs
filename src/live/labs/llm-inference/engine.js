/* The inference engine in small, with the same rules as labs/llm-inference/src: v0_naive.py to v3_continuous.py.
   No network runs here. What GPT-2 said was written down once (run.json), and a request says it again word by word. But the
   memory is real: every note says whose word it holds. Whoever reads the note of somebody else goes on with nonsense, and
   that is GPT-2's own as well: it was written down in a run of v3 with one line missing (src/texts.py, write_wrong).
   labs/llm-inference/tests/test_page.py lets the Python engine serve the same people. */
import RUN from './run.json' with { type: 'json' };

/* the clock is a setting: a pass takes 100 ms, and 10 ms more for each token it reads. The same as in the lab's demo.py */
export const PASS = 100, TOKEN = 10, SEATS = 4, SLOTS = 48, BLOCK = 4, LIMIT = 20;
export const TEXTS = RUN.texts, WHERE = RUN;
/* who was not sent back in the run with the missing line borrows the nonsense of somebody else */
const LOST = TEXTS.filter((q) => q.wrong), nonsense = (text) => text.wrong || LOST[(TEXTS.indexOf(text) + 1) % LOST.length].wrong;
const range = (from, to, by = 1) => Array.from({ length: Math.max(0, Math.ceil((to - from) / by)) }, (_, i) => from + i * by);

/* somebody who wants a text to be continued. text: one of run.json. words: prompt and answer, of which `said` are answer so far */
export function createRequest(text, { name = '', tone = 0, limit = LIMIT, at = 0, ...more } = {}) {
  return {
    name, tone, limit, at, prompt: text.prompt, words: text.words, stops: text.stops, said: 0, wrong: [], nonsense: nonsense(text), slots: [], cached: 0, ended: '', first: null, over: null, ...more,
    /* so many tokens the text has now, and so many slots it may need: the very last token is never read */
    get length() { return this.prompt + this.said; }, get longest() { return this.prompt + this.limit - 1; },
  };
}

/* how: what a mission changed in the code. forget: false, preempt() does not set `cached` to 0. jump: admit() goes on behind the first one who does not fit */
export function createEngine({ version = 3, seats = SEATS, slots = SLOTS, block = BLOCK, how = {} } = {}) {
  const e = { version, seats: version > 1 ? seats : 1, slots, block, waiting: [], running: [], memory: Array(slots).fill(null), free: range(0, slots, block).reverse(), chairs: [], passes: 0, read: 0, written: 0, sent: 0, now: null };
  const seatFree = () => e.running.length < e.seats, drop = (l, x) => { const i = l.indexOf(x); if (i >= 0) l.splice(i, 1); };

  /* ---------- who takes part in the next pass? ---------- */
  function plan() {
    if (version < 2) { if (e.waiting.length && seatFree()) { const r = e.waiting.shift(); if (version) r.slots = range(0, slots); e.running.push(r); } return [...e.running]; }
    if (version === 2) { if (!e.running.length) formGroup(); return e.running.filter((r) => !r.ended); }
    const came = admit(); return came.length ? came : grow();
  }
  function formGroup() { let used = 0; for (const r of [...e.waiting]) { const end = used + r.longest; if (!seatFree() || end > slots) break; r.slots = range(used, end); used = end; drop(e.waiting, r); e.running.push(r); } }
  function admit() {
    const came = []; for (const r of [...e.waiting]) { const need = Math.ceil(r.length / block); if (!seatFree() || need > e.free.length) { if (how.jump) continue; break; } take(r, need); drop(e.waiting, r); e.running.push(r); came.push(r); } return came;
  }
  function grow() { let i = 0; while (i < e.running.length) { const r = e.running[i]; if (r.cached < r.slots.length) i++; else if (e.free.length) take(r, 1); else preempt(e.running.at(-1)); } return [...e.running]; }
  function preempt(r) { r.lost = r.slots.slice(0, r.cached); leave(r); if (how.forget !== false) r.cached = 0; e.waiting.unshift(r); e.sent++; e.back.push(r); }
  function take(r, n) { for (let i = 0; i < n; i++) { const first = e.free.pop(); r.slots.push(...range(first, first + block)); } }
  function leave(r) {
    if (version === 2) { if (e.running.every((q) => q.ended)) e.running = []; return; }
    drop(e.running, r); if (version === 3) { e.free.push(...r.slots.filter((_, i) => i % block === 0)); r.slots = []; }
  }

  /* ---------- one pass: begin() plans it and reads, end() hands out the words ---------- */
  e.back = [];
  e.begin = () => {
    e.back = []; const list = plan(); if (!list.length) return null; e.chairs = range(0, e.seats).map((i) => (e.running.includes(e.chairs[i]) ? e.chairs[i] : null)); for (const r of e.running) if (!e.chairs.includes(r)) e.chairs[e.chairs.indexOf(null)] = r;
    const rows = list.map((r) => ({ r, from: version ? r.cached : 0, n: version ? r.length - r.cached : r.length, seat: e.chairs.indexOf(r) })), tokens = rows.reduce((n, q) => n + q.n, 0);
    /* first everybody writes, then everybody reads, as in the real pass */
    if (version) { for (const q of rows) for (let i = q.from; i < q.from + q.n; i++) e.memory[q.r.slots[i]] = { r: q.r, i }; for (const q of rows) q.good = range(0, q.from + q.n).every((i) => { const m = e.memory[q.r.slots[i]]; return m && m.r === q.r && m.i === i; }); }
    return (e.now = { rows, tokens, ms: PASS + TOKEN * tokens });
  };
  e.end = (time = 0) => {
    const { rows, tokens } = e.now, said = [], left = []; e.now = null; e.passes++; e.read += tokens; e.written += rows.length;
    for (const { r, from, n, good } of rows) { if (version) r.cached = from + n; if (good === false || r.wrong.length) { r.words = r.words.slice(0, r.length).concat(r.nonsense[r.wrong.length % r.nonsense.length]); r.wrong.push(r.said); } r.said++; r.first ??= time; said.push(r); if (r.stops && !r.wrong.length && r.length === r.words.length) r.ended = 'stop'; else if (r.said === r.limit) r.ended = 'length'; if (r.ended) { r.over = time; left.push(r); leave(r); } } return { said, left };
  };
  e.submit = (r) => { if (r.longest > slots) return false; e.waiting.push(r); return true; };
  /* the reader is gone, so nobody needs the rest. Only between two passes, as in the lab's server */
  e.cancel = (r, time = 0) => { if (r.ended) return; r.ended = 'cancelled'; r.over = time; if (e.running.includes(r)) leave(r); else drop(e.waiting, r); };
  /* whose place is it (a slot is kept for somebody, or filled) */
  e.owner = () => { const list = Array(slots).fill(null); for (const r of e.running) r.slots.forEach((s, i) => { list[s] = { r, i, full: i < r.cached || (e.now?.rows.some((q) => q.r === r && i < q.from + q.n) ?? false) }; }); return list; };
  return e;
}

/* serves them all, and writes down every pass, in the same form as play() in the lab's demo.py */
export function play(version, people, { seats = SEATS, slots = SLOTS, block = BLOCK, how = {} } = {}) {
  const e = createEngine({ version, seats, slots, block, how }), passes = [], coming = [...people].sort((a, b) => a.at - b.at); let now = 0;
  while (coming.length || e.waiting.length || e.running.length) {
    while (coming.length && coming[0].at <= now) e.submit(coming.shift()); for (const r of people) if (r.leaves <= now && !coming.includes(r)) e.cancel(r, now);
    const pass = e.begin(); if (!pass) { if (coming.length) now = Math.max(now, coming[0].at); else break; continue; }
    passes.push({ start: now, end: now + pass.ms, reads: Object.fromEntries(pass.rows.map((q) => [q.r.name, q.n])), seats: range(0, e.seats).map((i) => e.chairs[i]?.name ?? ''), waiting: e.waiting.map((r) => r.name), memory: e.owner().map((o) => (!o ? '.' : o.full ? o.r.name[0] : o.r.name[0].toLowerCase())).join('') });
    now += pass.ms; e.end(now); passes.at(-1).wrong = pass.rows.filter((q) => q.r.wrong.length).map((q) => q.r.name);
  }
  return { engine: e, passes, now };
}
