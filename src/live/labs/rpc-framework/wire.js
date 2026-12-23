/* The calls of labs/rpc-framework in the browser: the same bytes and the same rules as the Go code, on a clock that can
   be stepped. Nothing here knows about pictures. labs/rpc-framework/pkg/trouble/page_test.go plays what this file puts
   into the pipe against the real client and the real server.

   Time is in milliseconds. How long the way is, how long a look at a shelf takes and how long one packet takes are
   settings of the simulation, and not measurements. */

export const SHELVES = [['tea', 3], ['milk', 5], ['rice', 12]], ALL = SHELVES.reduce((n, [, m]) => n + m, 0);
export const LOOK = 5, PACKET = 5;                       // ms for a look at one shelf, and for one packet when everything is counted
export const HEAD = [0, 4, 8, 8], MAX = 4 << 20;         // bytes in front of a message in v0 to v3, and the longest message
export const STEP = .25;                                 // ms: one step of the clock
const apart = (bytes) => Math.min(.4, .06 + bytes * .0245);   // how far behind the last lump the next one leaves, as a part of the way

/* ---------- messages, as Go's encoding/json writes them ---------- */
const quote = (s) => JSON.stringify(s).replace(/[<>&\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')), value = (v) => (v === null ? 'null' : typeof v === 'number' ? String(v) : quote(v));
export const question = (method, args, ms = 0) => `{"method":${quote(method)},"args":${value(args)}${ms ? `,"timeout_ms":${ms}` : ''}}`;
export const reply = ({ result, error }) => (error !== undefined ? `{"error":${quote(error)}}` : `{"result":${value(result)}}`);
const encode = (t) => [...new TextEncoder().encode(t)], decode = (b) => new TextDecoder().decode(Uint8Array.from(b)), parse = (b) => { try { return JSON.parse(decode(b)); } catch { return null; } };
const four = (n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255], whole = (b, i) => ((b[i] << 24 | b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3]) >>> 0);
/* writeFrame: nothing in v0, the length in v1, the length and the number since v2 */
export const frame = (version, number, body) => [...(version ? four(body.length) : []), ...(version > 1 ? four(number) : []), ...body];
export const hex = (bytes) => bytes.map((b) => b.toString(16).padStart(2, '0')).join('');

/* the stock room without any network: what is the right answer? */
export function answerOf({ method, args }) {
  if (method === 'Stock.CountAll') return { result: ALL };
  if (method === 'Stock.Count') { const s = SHELVES.find(([item]) => item === args); return s ? { result: s[1] } : { error: `we don't sell ${args}` }; }
  if (method === 'Stock.OnShelf') return SHELVES[args] ? { result: SHELVES[args][0] } : { panic: `runtime error: index out of range [${args}] with length ${SHELVES.length}` };
  return { error: `no such function: ${JSON.stringify(method)}` };
}

const empty = () => ({ head: [], size: null, number: 0, body: [], parts: [] }), lane = () => ({ left: 0, lump: 0, free: 0, way: [], here: [], form: empty() });

/* One connection between the shop and the stock room.
   A call is { id, who, method, args, end, number, state: 'line' | 'open' | 'done' | 'gone', heard, error, of }: `of` is the call whose answer it heard.
   A lump is { k, up, note, from, bytes, out, due, used }: `note` is the message it belongs to, `from` its place in there.
   how: { short: true } reads the length with one plain Read, { check: false } hands over an answer without looking if somebody waits for it */
export function createWire({ version, far = 20, lump = 1400, how = {} }) {
  const w = { version, how, far, lump, t: 0, dark: false, cut: false, up: lane(), down: lane(), jobs: [], open: new Map(), line: [], turn: null, stuck: null, calls: 0, errors: 0, wasted: 0, tape: [], news: [] };
  let ids = 0, numbers = 0, darkAt = null; const say = (what, x) => w.news.push([what, x]);

  /* ---------- the pipe: it keeps the order of the bytes, and hands them over in lumps ---------- */
  function write(l, bytes, note) {
    let i = 0, out = Math.max(w.t, l.free); w.tape.push([l === w.up ? '>' : '<', bytes]);
    while (i < bytes.length) { if (!l.left) { l.left = w.lump; l.lump++; } const n = Math.min(l.left, bytes.length - i); l.way.push({ k: `l${ids++}`, up: l === w.up, note, from: i, bytes: bytes.slice(i, i + n), no: l.lump, out, due: out + w.far, used: 0 }); l.left -= n; i += n; out += w.far * apart(n); } l.free = out;
  }
  /* one Read: at most `max` bytes, and never more than what is here of one lump */
  function read(l, max) {
    const out = []; let no = null; while (l.here.length && out.length < max) { const p = l.here[0]; if (no !== null && p.no !== no) break; no = p.no; const n = Math.min(max - out.length, p.bytes.length - p.used); l.form.parts.push({ lump: p, from: p.used, n }); out.push(...p.bytes.slice(p.used, p.used + n)); p.used += n; if (p.used === p.bytes.length) l.here.shift(); } return out;
  }
  /* readFrame: the next whole message, or null while a part of it is missing. v0 takes whatever one Read brings */
  function next(l) {
    const f = l.form, size = HEAD[version], done = () => { l.form = empty(); return { number: f.number, body: f.body, note: f.parts[0]?.lump.note, parts: f.parts }; };
    if (!version) { f.body = read(l, 4096); return f.body.length ? done() : null; }
    for (;;) {
      if (f.size === null) {
        const b = read(l, size - f.head.length); if (!b.length) return null; f.head.push(...b); if (f.head.length < size && !how.short) continue; while (f.head.length < size) f.head.push(0);
        f.size = whole(f.head, 0); f.number = version > 1 ? whole(f.head, 4) : 0; if (f.size > MAX) { hangUp(f.size); return null; }
      }
      if (f.body.length === f.size) return done(); const b = read(l, f.size - f.body.length); if (!b.length) return null; f.body.push(...b);
    }
  }

  /* ---------- the stock room ---------- */
  function serve() { while (!w.dark && !w.cut && (version > 1 || !w.jobs.length)) { const m = next(w.up); if (!m) return; begin(m); } }
  function begin({ number, body, note, parts }) {
    const q = parse(body), job = { id: ids++, number, parts, size: body.length, call: note.call, method: q?.method, args: q?.args, at: w.t, done: 0, end: version > 2 && q?.timeout_ms ? w.t + q.timeout_ms : Infinity }; if (version > 2) w.calls++; say('job', job);
    if (!q || typeof q !== 'object') return finish(job, { error: 'not a request: unexpected end of JSON input' }); w.jobs.push(job);
  }
  function finish(job, r) { if (version > 2 && r.error !== undefined) w.errors++; w.jobs = w.jobs.filter((j) => j !== job); write(w.down, frame(version, job.number, encode(reply(r))), { answer: r, call: job.call }); say('answer', job); }
  function work() {
    for (const j of [...w.jobs]) {
      if (j.method !== 'Stock.CountAll') { if (w.t < j.at + LOOK) continue; const r = answerOf(j); if (!r.panic) finish(j, r); else if (version > 2) { finish(j, { error: `panic: ${r.panic}` }); say('caught', j); } else { panic(j); return; } continue; }
      if (w.t >= j.end) { finish(j, { error: 'context deadline exceeded' }); say('stopped', j); continue; }
      while (j.done < ALL && w.t >= j.at + (j.done + 1) * PACKET) { j.done++; if (j.call.state === 'gone') w.wasted++; } if (j.done === ALL) finish(j, answerOf(j));
    }
  }
  /* nobody catches it: the whole program ends, and every call with it. Answers that are on their way still arrive, and behind them the end */
  function panic(j) { w.dark = true; w.jobs = []; w.up = lane(); darkAt = Math.max(w.t, w.down.free) + w.far; say('panic', j); }
  function hangUp(size) { if (w.cut) return; w.cut = size; darkAt = w.t + w.far; say('cut'); }
  /* a new connection to a new stock room. Whoever waits has to ask again */
  w.restart = () => { w.dark = w.cut = false; w.up = lane(); w.down = lane(); w.jobs = []; for (const c of w.waiting) c.state = 'dropped'; w.open.clear(); w.line = []; w.turn = w.stuck = darkAt = null; say('up'); };

  /* ---------- the shop ---------- */
  /* Exchange. In v0 and v1 one call at a time has the pipe, and all others stand in line for it */
  w.ask = (who, method, args, { patience = Infinity, short = '' } = {}) => { const c = { id: ids++, who, method, args, short, at: w.t, end: w.t + patience, state: 'line', number: 0 }; w.line.push(c); say('ask', c); start(); return c; };
  function start() { while (w.line.length && !w.dark && !w.cut && (version > 1 || !w.turn)) go(w.line.shift()); }
  function go(c) {
    if (version < 2 && w.t >= c.end) return end(c, 'gone');   // the time is over before the line is
    c.state = 'open'; c.sent = w.t; const ms = version > 2 && c.end < Infinity ? Math.max(1, Math.floor(c.end - w.t)) : 0; if (version < 2) w.turn = c; else { c.number = ++numbers; w.open.set(c.number, c); }
    write(w.up, frame(version, c.number, encode(question(c.method, c.args, ms))), { call: c, ms });
  }
  function end(c, state, more = {}) { Object.assign(c, { state, over: w.t, ...more }); if (version > 1) w.open.delete(c.number); else if (w.turn === c) { w.turn = null; w.down.form = empty(); } for (const j of w.jobs) if (j.call === c && state === 'gone') j.left = j.done; say(state === 'gone' ? 'gone' : 'heard', c); }
  function hear() {
    for (;;) {
      if (w.stuck || (version < 2 && !w.turn)) return; const m = next(w.down); if (!m) return; const c = version < 2 ? w.turn : w.open.get(m.number); if (!c && how.check !== false) { say('stray', m); continue; }
      /* without the check the only reader waits for ever at an answer that nobody takes, and all others stay in the pipe behind it */
      if (!c) { w.stuck = m; const l = [...new Set(m.parts.map((p) => p.lump))]; for (const p of l) p.used = 0; w.down.here = [...l, ...w.down.here.filter((p) => !l.includes(p))]; say('stuck', m); return; }
      const r = parse(m.body), right = answerOf(c); end(c, 'done', { of: m.note.call, reply: m, heard: r?.result, error: r ? r.error : `not a reply: ${m.body[0] === 123 ? 'unexpected end of JSON input' : 'invalid character'}`, wrong: !r || (r.error !== undefined ? right.error === undefined && !right.panic : r.result !== right.result) }); start();
    }
  }

  /* ---------- the clock ---------- */
  const land = (l) => { while (l.way.length && l.way[0].due <= w.t) l.here.push(l.way.shift()); };
  function step() {
    w.t += STEP; if (darkAt !== null && w.t >= darkAt) { darkAt = null; const all = w.waiting; w.line = []; w.down = lane(); for (const c of all) end(c, 'done', { error: 'the connection ended before the reply came', wrong: true }); w.open.clear(); }
    land(w.up); land(w.down); if (!w.dark) work(); for (const c of [w.turn, ...w.open.values()]) if (c && w.t >= c.end) { end(c, 'gone'); start(); } serve(); hear();
  }
  w.tick = (ms) => { for (let i = Math.round(ms / STEP); i > 0; i--) step(); };
  /* go on until something is true, at most `most` ms */
  w.until = (yes, most = 2000) => { for (let i = 0; i < most / STEP && !yes(); i++) step(); if (!yes()) throw new Error('it never happened'); return w; };
  w.take = () => { const l = w.news; w.news = []; return l; };
  Object.defineProperty(w, 'waiting', { get: () => [...(w.turn ? [w.turn] : []), ...w.open.values(), ...w.line] });
  return w;
}
