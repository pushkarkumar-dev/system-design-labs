/* The picture of this lab: a belt that runs to the right. One column is one pass of the GPU, as wide as the pass is long, and
   what lies in it is what the GPU reads in this pass. People stand at the left, whoever waits stands in line above, and below
   is the memory: every word that was read leaves a note there (its K and V).
   Glass: the GPU read it, and has to read it again when it is gone. Stone: a word of the answer, somebody has got it already.

     const w = createWorld({ version });  w.come(request);  w.begin();  w.end();       the engine, and everything that has happened
     scene(snap(w), { zoom, marks, ... })                                               a view for the board, for any size of picture
     createStage                                                                        the board, with acts: views that follow each other in one step */
import { createStage as createBoard, tone } from '../../board.js';
import { PAPER, SOFT, blend, clamp, rgba } from '../../ink.js';
import { PASS, TOKEN, createEngine } from './engine.js';

export const PATIENCE = 3000;                          // ms until somebody without a word gives up (a setting of this page)

/* ---------- the engine, and what has happened so far ---------- */
export function createWorld(o) {
  const e = createEngine(o), w = { e, now: 0, passes: [], first: 0 };
  w.come = (r) => { r.k ??= r.name; r.at = w.now; e.submit(r); return r; };
  w.begin = () => {
    const p = e.begin(); if (!p) return null; if (w.passes.length > 60) w.passes.splice(0, 20);
    const pass = { id: (w.passes.at(-1)?.id ?? -1) + 1, at: w.now, ms: p.ms, waited: e.waiting.length, cells: p.rows.map(({ r, from, n, seat }) => ({ k: r.k, name: r.name, tone: r.tone, seat, from, n, prompt: r.prompt, words: r.words.slice(from, from + n), back: from === 0 && r.said > 0 && o.version > 0, bad: r.wrong.includes(from - r.prompt) })) };
    w.passes.push(pass); return pass;
  };
  w.end = () => { w.now += w.passes.at(-1).ms; return e.end(w.now); };
  return w;
}
/* a copy of everything that can be seen, so that an earlier step stays as it was */
export const snap = (w) => {
  const { e } = w, seen = (r) => r && { k: r.k, name: r.name, tone: r.tone, ask: r.words.slice(0, r.prompt).join(''), said: r.words.slice(r.prompt, r.length).join(''), ended: r.ended, gone: !!r.ended && r.over < w.now, hot: r.first === null && !r.ended ? clamp(((w.clock ?? w.now) - r.at) / PATIENCE, 0, 1) ** 1.4 : 0, off: !!r.off };
  return {
    version: e.version, seats: e.seats, slots: e.slots, block: e.block, now: w.now, at: e.now ? w.now + e.now.ms : w.now, work: !!e.now, doing: e.now?.tokens || 0, read: e.read + (e.now?.tokens || 0), written: e.written, sent: e.sent, passes: w.passes.slice(),
    /* how long the next pass will be, if nobody comes: the newest words are as wide as that */
    next: PASS + TOKEN * (e.version ? Math.max(1, e.running.filter((r) => !r.ended).length) : e.running[0]?.length ?? 1),
    line: [...(w.left || []), ...e.waiting].map(seen), chairs: Array.from({ length: e.seats }, (_, i) => seen(e.chairs[i] && (e.running.includes(e.chairs[i]) || e.chairs[i].over === w.now) ? e.chairs[i] : null)),
    /* the newest word of everybody. It lies at the front of the belt until it is read */
    fresh: e.chairs.flatMap((r, seat) => (r && r.said && !(e.now?.rows.some((q) => q.r === r)) && (!r.ended || r.over === w.now) ? [{ k: r.k, tone: r.tone, seat, i: r.length - 1, word: r.words[r.length - 1], bad: r.wrong.includes(r.said - 1), done: !!r.ended }] : [])),
    notes: e.owner().map((o, i) => { const m = e.memory[i], wrong = !!o?.full && (m?.r !== o.r || m.i !== o.i); return o && { k: o.r.k, tone: o.r.tone, i: o.i, full: o.full, wrong, of: wrong ? m?.r.tone ?? 'plain' : o.r.tone }; }),
  };
};

/* ---------- where things are, in units of the board ---------- */
const WIDE = { size: [16, 8.3], x0: 1.75, x1: 15.95, seat: [.5, .82], line: 1.2, top: 2.2, low: 6.1, axis: 6.42, mem: [1.75, 6.98], cols: 1, note: .68, man: .4, z: 9.6, word: .46 };
const SLIM = { size: [8.4, 6.9], x0: 1.32, x1: 8.35, seat: [.32, .56], line: .88, top: 1.62, low: 4.86, axis: 5.12, mem: [.05, 5.62], cols: 2, note: .4, man: .36, z: 11.2, word: .46 };
const text = (w) => w.trim() || '␣';
/* a word on its brick. When the brick is too narrow, the first letters have to do */
const word = (w, room) => (room ? { text: text(w), short: w.trim().length > 6 ? `${w.trim().slice(0, 4)}…` : undefined } : {});
export const secs = (ms) => `${(ms / 1000).toFixed(1)} s`;

/* s: a snapshot. o.zoom: so many seconds fill the belt. o.ends: [[ms, words]] when the versions before were done. o.look: whose notes are looked at.
   o.holes: show the empty seats. o.marks, o.labels, o.tags: { key of a person: [words, tone] }, o.focus: a set of keys, o.quick, o.crash */
export function scene(s, o = {}) {
  const NEXT = s.next;
  return (room) => {
    const L = room.narrow ? SLIM : WIDE, one = s.seats === 1, H = L.low - L.top, pitch = H / s.seats, front = .17, floor = (seat) => L.top + pitch * (seat + 1) - front, wide = L.x1 - L.x0;
    const ux = (room.W - (room.narrow ? 16 : 36 * room.k)) / L.size[0], uy = (room.H - (room.narrow ? 16 : 28 * room.k)) / L.size[1], fs = room.narrow ? clamp(12.5 * room.k, 11.5, 13) : Math.max(11.2, 13.5 * room.k);
    const unit = o.zoom ? wide / o.zoom : L.z * (o.near || 1), end = s.at + (s.fresh.length ? NEXT : 0); let i0 = 0; while (i0 < s.passes.length - 1 && (end - s.passes[i0].at) / 1000 * unit > wide) i0++;
    const t0 = o.zoom ? 0 : s.passes[i0]?.at ?? 0, X = (t) => L.x0 + (t - t0) / 1000 * unit, focus = o.focus || new Set(), bricks = [], trays = [], boxes = [], labels = [], glide = o.quick ? 170 : 460;
    const shown = s.passes.filter((p, i) => i >= i0), last = s.passes.at(-1);

    /* the belt: one lane for each seat */
    for (let i = 0; i < s.seats; i++) trays.push({ k: `lane${i}`, at: [L.x0 - .06, L.top + pitch * i], size: [wide + .1, pitch - front], look: 'shelf', tone: 'plain' });
    if (one) {
      /* one seat: what is read in a pass is a pile, and the newest word lies at the bottom */
      const most = Math.max(1, ...shown.map((p) => p.cells[0].n), ...(o.ghost || []).filter(([a, b]) => X(b) > L.x0 && X(a) < L.x1).map((q) => q[2])), h = Math.min(L.word, (H - .2) / most), named = h * uy > 13.5; if (o.ghost) labels.push({ k: 'pile', at: [0, h], text: '' });
      shown.forEach((p) => p.cells.forEach((c) => c.words.forEach((w, j) => {
        const i = c.from + j, newest = j === c.n - 1, own = newest && c.n > (p.id ? 0 : 1e9), k = s.version && !c.back ? `w${c.k}:${i}` : own ? `w${c.k}:${i}` : `p${p.id}:${c.k}:${i}`, before = s.passes[p.id - 1 - s.passes[0].id], mine = before?.cells[0].k === c.k;
        bricks.push({ k, at: [X(p.at), floor(0) - h * (c.n - j)], size: [p.ms / 1000 * unit, h], ...word(w, named && p.ms / 1000 * unit * ux > 24), tone: c.tone, solid: i >= c.prompt && newest, heat: p === last && s.work ? .95 : i >= c.prompt && newest ? 1 : .42, focus: focus.has(k), ms: glide,
          from: s.version || !p.id ? c.k : !mine ? c.k : i === c.from + c.n - 1 ? undefined : i === before.cells[0].from + before.cells[0].n - 1 && i >= c.prompt ? `w${c.k}:${i}` : `p${before.id}:${c.k}:${i}` });
      })));
      for (const f of s.fresh) bricks.push({ k: `w${f.k}:${f.i}`, at: [X(s.now), floor(0) - h], size: [NEXT / 1000 * unit, h], ...word(f.word, named && NEXT / 1000 * unit * ux > 24), tone: f.tone, solid: true, focus: focus.has(`w${f.k}:${f.i}`), tick: f.done, hurt: f.bad, from: last?.cells[0].k === f.k ? (s.version ? `w${f.k}:${f.i - 1}` : last.id ? `w${f.k}:${f.i - 1}` : `p${last.id}:${f.k}:${f.i - 1}`) : undefined, ms: glide });
    } else {
      const h = Math.min(.66, pitch * .7), y = (seat) => floor(seat) - h, legible = NEXT / 1000 * unit * ux > 40;
      for (const p of shown) for (const c of p.cells) {
        const at = [X(p.at), y(c.seat)], size = [p.ms / 1000 * unit, h];
        if (c.n === 1 && !c.back) bricks.push({ k: `w${c.k}:${c.from}`, at, size, ...word(c.words[0], legible), tone: c.tone, solid: true, hurt: c.bad, focus: focus.has(`w${c.k}:${c.from}`), ms: glide });
        else bricks.push({ k: `m${p.id}:${c.k}`, at, size, tone: c.tone, heat: p === last && s.work ? .95 : .5, from: c.k, focus: focus.has(`m${p.id}:${c.k}`), many: { n: c.n, words: c.words.join('').trim().split(/\s+/), short: c.back ? [`${c.n} words`, 'again'] : [`${c.n} words`] }, ms: glide });
      }
      for (const f of s.fresh) bricks.push({ k: `w${f.k}:${f.i}`, at: [X(s.at), y(f.seat)], size: [NEXT / 1000 * unit, h], ...word(f.word, legible), tone: f.tone, solid: true, tick: f.done, hurt: f.bad, focus: focus.has(`w${f.k}:${f.i}`), from: last?.cells.find((c) => c.k === f.k)?.n === 1 ? `w${f.k}:${f.i - 1}` : `m${last?.id}:${f.k}`, ms: glide });
      /* a seat nobody used while the GPU was working */
      if (o.holes) for (let seat = 0; seat < s.seats; seat++) { let run = null; const shut = () => { if (run) trays.push({ k: `hole${seat}:${run.id}`, at: [X(run.at) + .03, y(seat) + .02], size: [Math.max(.05, (run.end - run.at) / 1000 * unit - .06), h - .02], look: 'zone', tone: 'fail', ...(run === null || (run.end - run.at) / 1000 * unit * ux < 130 ? {} : { name: o.holes[seat] || 'empty seat' }) }); run = null; }; for (const p of shown) { if (p.cells.some((c) => c.seat === seat)) shut(); else { run ??= { id: p.id, at: p.at }; run.end = p.at + p.ms; } } shut(); }
    }

    if (o.next) bricks.push({ k: 'next', at: [X(o.next === true ? s.at : o.next), (one ? floor(0) - Math.min(L.word, (H - .2) / 4) : floor(0) - Math.min(.66, pitch * .7))], size: [NEXT / 1000 * unit, one ? Math.min(L.word, (H - .2) / 4) : Math.min(.66, pitch * .7)], text: '?', heat: .25, tone: 0, ms: glide });

    /* the light of the GPU stands over the pass that is running, or that has just run */
    if (last && !o.dark) trays.push({ k: 'light', at: [X(last.at), L.top - .12], size: [last.ms / 1000 * unit, H + .06], look: 'none' });

    /* the people: in their seats, and in the line */
    const man = (r, at, more) => { const [words, t] = o.tags?.[r.k] || []; boxes.push({ k: r.k, at, kind: `guest${r.tone}`, size: L.man, off: r.off || !!(r.ended && r.gone), hot: r.hot, tag: words ? [words, t || 'plain'] : null, press: o.press ? `guest:${r.k}` : undefined, focus: focus.has(r.k), ...more }); };
    s.chairs.forEach((r, i) => { if (!r) return; man(r, [L.seat[0], floor(i)]); if (r.name) labels.push({ k: `n${r.k}`, at: [L.seat[1], floor(i) - .14], text: r.name, align: 'left', size: .98, dim: r.off || !!(r.ended && r.gone) }); });
    /* the line: everybody can be seen. The first ones with their words, the others with their name, and when it gets long only as figures */
    let x = L.seat[0]; const until = L.x1 - (o.bare ? .3 : room.narrow ? 2 : 3.5), asks = (r) => (r.said ? `… ${r.said.trim().split(' ').slice(-2).join(' ')}` : r.ask), wide1 = (r) => (r.name ? .36 + r.name.length * fs * (room.narrow ? .66 : .62) / ux + (room.narrow ? .16 : .26) : room.narrow ? .42 : .5), wide2 = (r) => Math.max(wide1(r), .36 + asks(r).length * fs * .5 / ux + .42);
    let names = s.line.length, words = room.narrow || o.short ? 0 : names; const need = () => s.line.reduce((n, r, i) => n + (i < words ? wide2(r) : i < names && r.name ? wide1(r) : room.narrow ? .42 : .5), x); while (words && need() > until) words--; while (names && need() > until) names--;
    s.line.forEach((r, i) => {
      if (x > until) return; man(r, [x, L.line]); if (i < words || (i < names && r.name)) labels.push({ k: `n${r.k}`, at: [x + .3, L.line - (i < words && r.name ? .32 : .14)], text: r.name || asks(r), sub: i < words && r.name ? asks(r) : undefined, align: 'left', size: r.name ? .98 : .92, tone: r.name ? undefined : 'plain', weight: r.name ? undefined : 600 }); x += i < words ? wide2(r) : i < names && r.name ? wide1(r) : room.narrow ? .42 : .5;
    });
    const count = o.count || [['read', s.read - (o.dark ? s.doing : 0), room.narrow ? 'read' : 'tokens read'], ['written', s.written, 'written']];
    if (!o.bare) count.forEach(([k, value, sub, bad], i) => labels.push({ k, at: [L.x1 - (count.length - 1 - i) * (room.narrow ? 1.25 : 1.75), L.line - .3], value, show: (v) => Math.round(v).toLocaleString('en-US'), sub, align: 'right', size: room.narrow ? 1.25 : 1.7, tone: bad ? 'fail' : undefined }));

    /* the memory: one slot for the note of one word */
    const rows = L.cols, per = s.slots / rows, mw = L.x1 - L.mem[0], sw = mw / per, spot = (i) => [L.mem[0] + (i % per) * sw, L.mem[1] + Math.floor(i / per) * (L.note + .3)];
    for (let r = 0; r < rows; r++) trays.push({ k: `mem${r}`, at: [L.mem[0], L.mem[1] + r * (L.note + .3)], size: [mw, L.note], look: 'shelf', slots: [per, 1], tone: 'plain', off: !s.version, ...(r || room.narrow ? {} : { name: 'Memory', side: 'left', sub: s.version ? 'for notes' : 'not used' }) });
    const loud = new Set(last && s.work ? last.cells.map((c) => c.k) : []), fell = (n) => { const c = o.dry && last.cells.find((q) => q.k === n.k); return !c || n.i < c.from; };
    s.notes.forEach((n, i) => { if (!n?.full || !fell(n)) return; const [nx, ny] = spot(i), src = last?.cells.find((c) => c.k === n.k), j = src ? n.i - src.from : -1; bricks.push({ k: `n${i}:${n.k}:${n.i}`, at: [nx, ny + .02], size: [sw, L.note - .02], tone: n.of, heat: loud.has(n.k) ? 1 : .72, hurt: n.wrong, focus: focus.has(`n${i}`), from: j >= 0 && j < src.n ? (one ? `w${n.k}:${n.i}` : src.n === 1 ? `w${n.k}:${n.i}` : `m${last.id}:${n.k}`) : undefined, ms: o.quick ? 190 : 560 }); });
    /* what is kept for somebody: v1 all of it, v2 a room for the longest answer, v3 blocks */
    if (s.version === 3) for (let b = 0; b < s.slots / s.block; b++) { const n = s.notes[b * s.block], [bx, by] = spot(b * s.block); trays.push({ k: `block${b}`, at: [bx + .015, by - .05], size: [sw * s.block - .03, L.note + .05], look: 'zone', tone: n ? n.tone : 'plain', focus: focus.has(`block${b}`), dim: !n && !focus.has(`block${b}`) }); }
    else if (s.version) { const rooms = []; s.notes.forEach((n, i) => { if (!n) return; const q = rooms.at(-1); if (q && q.k === n.k && i % per) q.n++; else rooms.push({ k: n.k, tone: n.tone, from: i, n: 1, first: !rooms.some((z) => z.k === n.k) }); }); for (const q of rooms) { const [bx, by] = spot(q.from); trays.push({ k: `room${q.k}:${q.from}`, at: [bx + .015, by - .05], size: [sw * q.n - .03, L.note + .05], look: 'zone', tone: q.tone, focus: focus.has(`room${q.k}`) }); } }

    /* two places in time: the axis is drawn between them (under), so it moves with the belt */
    labels.push({ k: 'time0', at: [X(0), L.axis], text: '', unit }, { k: 'time1', at: [X(1000), L.axis], text: '' }); if (o.look) labels.push({ k: 'look', at: [0, 0], text: '' });
    for (const c of o.under || []) {
      const n = Math.min(c.n, per - (c.from % per)), rest = c.n - n, on = rest > n ? c.from + n : c.from, wide = rest > n ? rest : n, [cx, cy] = spot(on);
      labels.push({ k: `cap${c.k}`, at: room.narrow ? [cx + wide * sw - .1, cy + L.note * .82] : [cx + wide * sw / 2, cy + L.note + .52], text: room.narrow && c.short ? c.short : c.text, tone: c.tone, size: .94, align: room.narrow ? 'right' : undefined });
    }
    const mix = (l) => (typeof l === 'function' ? l({ X, floor, spot, sw, L, room, unit, pitch }) : l) || [];
    return { size: L.size, quick: o.quick, arc: o.arc ?? false, crash: o.crash, jolt: o.jolt, trays: [...trays, ...mix(o.trays)], bricks: [...bricks, ...mix(o.bricks)], boxes, labels: [...labels, ...mix(o.labels)], marks: mix(o.marks), charts: mix(o.charts), links: mix(o.links), belt: { L, X0: L.x0, X1: L.x1, ends: o.ends || [], look: o.look, light: last && !o.dark ? { ms: last.ms, keys: s.work ? last.cells.flatMap((c) => (one ? c.words.map((_, j) => (j === c.n - 1 || (s.version && !c.back) ? `w${c.k}:${c.from + j}` : `p${last.id}:${c.k}:${c.from + j}`)) : [c.n === 1 && !c.back ? `w${c.k}:${c.from}` : `m${last.id}:${c.k}`])) : [] } : null, narrow: room.narrow, ghost: o.ghost, foot: floor(0), pitch, open: o.open } };
  };
}

/* one note, opened: K and V in every layer, one field for each head. How bright it is, is how long the vector of 64 numbers is (real, from run.json) */
export const opened = (note, slot, sum) => ({
  open: slot, dark: true, focus: new Set([`n${slot}`]),
  charts: ({ room }) => ['k', 'v'].map((q, i) => { const l = note[q].flat(); return { k: `note${q}`, at: room.narrow ? [3.55 + i * 2.45, 1.95] : [5.75 + i * 3.8, 2.45], size: room.narrow ? [2.2, 1.75] : [3.4, 2.5], kind: 'matrix', rows: note[q].length, cols: note[q][0].length, values: l, range: [0, Math.max(...l)], tone: i ? 3 : 0, name: q.toUpperCase(), sub: room.narrow ? undefined : '12 heads with 64 numbers' }; }),
  labels: ({ room }) => (room.narrow ? [] : [{ k: 'lay1', at: [5.58, 2.72], text: 'layer 1', align: 'right', tone: 'plain' }, { k: 'lay12', at: [5.58, 4.92], text: 'layer 12', align: 'right', tone: 'plain' }]).concat((sum || []).map(([text, sub], i) => ({ k: `sum${i}`, at: room.narrow ? [3.9 + i * 2.9, 4.02] : [15.9, 2.95 + i * 1.3], text, sub: room.narrow ? undefined : sub, align: room.narrow ? 'left' : 'right', size: room.narrow ? 1 : 1.5 }))),
});

/* ---------- what is drawn for this lab alone ---------- */
/* people in their colour. fill is not used, off is somebody who is gone */
const guest = (T) => [96, ({ g, S, X, Y }) => {
  const c = S.off ? [70, 80, 90] : blend(T, [255, 96, 80], S.hot * .75), z = 1.65, h = 40; g.save(); g.translate(X, Y); g.scale(z, z); g.lineWidth = .8; g.strokeStyle = `rgba(230,240,250,${S.off ? .15 : .45})`;
  g.beginPath(); g.moveTo(-14, 0); g.quadraticCurveTo(-12, -h + 8, 0, -h + 5); g.quadraticCurveTo(12, -h + 8, 14, 0); g.ellipse(0, 0, 14, 6.4, 0, 0, Math.PI); g.closePath(); g.fillStyle = rgba(blend(c, [16, 28, 42], .42)); g.fill(); g.stroke();
  g.beginPath(); g.arc(0, -h - 5, 10.4, 0, 7); g.fillStyle = rgba(blend(c, [16, 28, 42], .16)); g.fill(); g.stroke(); g.restore();
}];
const kinds = Object.fromEntries([0, 1, 2, 3, 4, 5].map((i) => [`guest${i}`, guest(tone(i))]));

/* below everything: the axis of time, and where the versions before were done */
function under({ g, pad, X, Y, U, V, words, fs, view }) {
  const b = view.belt, a = pad.get('c', 'time0'), z = pad.get('c', 'time1'); if (!b || !a || !z) return; const x0 = X(a.now.x), sec = X(z.now.x) - x0, from = X(b.X0), to = X(b.X1), y = Y(b.L.axis) - 8 * pad.k; if (sec < 1) return;
  g.fillStyle = 'rgba(160,186,212,.4)'; g.fillRect(from, y, to - from, 1.2); const step = [.1, .2, .5, 1, 2, 5].find((q) => q * sec > 58 * Math.max(.8, pad.k)) || 5;
  for (let i = Math.max(0, Math.ceil((from - x0) / sec / step - .01)); ; i++) { const x = x0 + i * step * sec; if (x > to - 8) break; g.fillRect(x, y, 1.2, 5 * pad.k); const t = i * step; if (x + 14 < to) words(t ? `${+t.toFixed(1)} s` : '0', x + (x - from < 12 ? 2 : 0), y + 5 * pad.k + fs * .95, 500, Math.max(10.6, fs * .84), SOFT, x - from < 12 ? 'left' : 'center'); }
  /* what v0 did in the same time: a pile that gets higher with every word */
  const pile = pad.get('c', 'pile'); if (b.ghost && pile) {
    const h = V(pile.now.y), foot = Y(b.foot), list = b.ghost.map(([s0, s1, n]) => [x0 + s0 / 1000 * sec, x0 + s1 / 1000 * sec, foot - n * h]).filter((q) => q[1] > from && q[0] < to); if (list.length) {
      g.save(); g.globalAlpha = pile.now.a; g.beginPath(); g.moveTo(Math.max(from, list[0][0]), foot); for (const [l, r, t] of list) { g.lineTo(Math.max(from, l), t); g.lineTo(Math.min(to, r), t); } const end = list.at(-1)[1]; g.lineTo(Math.min(to, end), foot); g.closePath(); const f = g.createLinearGradient(0, Math.min(...list.map((q) => q[2])), 0, foot); f.addColorStop(0, 'rgba(255,122,102,.2)'); f.addColorStop(1, 'rgba(255,122,102,.05)'); g.fillStyle = f; g.fill();
      g.strokeStyle = 'rgba(255,150,130,.75)'; g.lineWidth = 1.4; g.setLineDash([5, 4]); g.stroke(); g.setLineDash([]); const mid = Math.max(from, list[0][0]) + (Math.min(to, end) - Math.max(from, list[0][0])) * .7, at = list.find((q) => q[1] >= mid) || list.at(-1); words('the pile of v0', mid, (at[2] + foot) / 2, 600, Math.max(10.8, fs * .98), '#F0B4A8', 'center'); g.restore();
    }
  }
  /* one note, opened: the light goes from the note to its picture */
  if (b.open) { const n = pad.all('b').find((o) => o.key?.startsWith?.(`n${b.open}:`) && !o.gone), l = pad.all('h').filter((o) => !o.gone); if (n && l.length) { const nx = X(n.now.x), nw = U(n.now.w), ny = Y(n.now.y), x1 = Math.min(...l.map((o) => X(o.now.x))), x2 = Math.max(...l.map((o) => X(o.now.x + o.now.w))), y1 = Math.max(...l.map((o) => Y(o.now.y + o.now.h))) + 4 * pad.k, a = Math.min(...l.map((o) => o.now.a)), f = g.createLinearGradient(0, y1, 0, ny); f.addColorStop(0, `rgba(143,196,255,${.05 * a})`); f.addColorStop(1, `rgba(143,196,255,${.34 * a})`); g.fillStyle = f; g.beginPath(); g.moveTo(nx, ny); g.lineTo(nx + nw, ny); g.lineTo(x2, y1); g.lineTo(x1, y1); g.closePath(); g.fill(); } }
  /* the light of the GPU, behind the words that it reads */
  const lamp = pad.get('t', 'light'); if (lamp) { const c = lamp.now, l = X(c.x), t = Y(c.y), w = U(c.w), h = V(c.h), f = g.createLinearGradient(0, t, 0, t + h); f.addColorStop(0, `rgba(143,200,255,${.5 * c.a})`); f.addColorStop(.35, `rgba(120,180,240,${.26 * c.a})`); f.addColorStop(1, `rgba(120,180,240,${.2 * c.a})`); g.fillStyle = f; g.fillRect(l, t, w, h); g.fillStyle = `rgba(214,234,255,${.95 * c.a})`; g.fillRect(l, t, w, 2.4 * Math.max(1, pad.k)); g.fillStyle = `rgba(190,220,250,${.55 * c.a})`; g.fillRect(l, t, 1.2, h); g.fillRect(l + w - 1.2, t, 1.2, h); }
  /* a seat that nobody uses while the GPU works */
  for (const o of pad.all('t')) { if (!o.id.startsWith('thole')) continue; const x = Math.max(from, X(o.now.x)), y0 = Y(o.now.y), w = Math.min(to, X(o.now.x + o.now.w)) - x, h = V(o.now.h); if (w < 2) continue; g.save(); g.globalAlpha = o.now.a; g.beginPath(); g.rect(x, y0, w, h); g.fillStyle = 'rgba(255,90,70,.1)'; g.fill(); g.clip(); g.strokeStyle = 'rgba(255,120,100,.34)'; g.lineWidth = 1.2; g.beginPath(); for (let q = X(o.now.x) - h; q < x + w; q += 9) { g.moveTo(q, y0 + h); g.lineTo(q + h, y0); } g.stroke(); g.restore(); }
  /* the way the versions before had to go */
  for (const [i, [ms, name]] of b.ends.entries()) { const x = x0 + ms / 1000 * sec; if (x < from || x > to + 3) continue; g.strokeStyle = 'rgba(160,186,212,.55)'; g.lineWidth = 1.4; g.setLineDash([4, 5]); g.beginPath(); g.moveTo(x, Y(b.L.top) - 4); g.lineTo(x, y); g.stroke(); g.setLineDash([]); const beside = b.narrow && i > 0; words(name, beside ? x + 4 : x - 5 * pad.k, Y(b.L.top) + fs * 1.1 + (beside ? (i % 2) * V(b.pitch) : 0), 600, Math.max(10.8, fs * .92), SOFT, beside ? 'left' : 'right'); }
}
/* on top: the lamp of the GPU, the words of a long read, and the light that looks back at the notes */
function over({ g, pad, X, Y, U, V, where, words, plate, font, fs, view }) {
  const b = view.belt; if (!b) return; const k = pad.k;
  if (b.look) { const a = pad.get('c', 'look')?.now.a ?? 0; for (const { k: who, to, tone: t } of b.look) { const T = where(to); if (!T) continue; const runs = []; for (const o of pad.all('b')) { if (!o.id.startsWith('bn') || !o.key.includes(`:${who}:`) || o.gone) continue; const p = where(o.key); runs.push(p); } runs.sort((p, q) => p.y - q.y || p.x - q.x); const joined = []; for (const p of runs) { const q = joined.at(-1); if (q && Math.abs(q.y - p.y) < 2 && p.x - q.x - q.w < 6) q.w = p.x + p.w - q.x; else joined.push({ ...p }); }
    for (const p of joined) { const f = g.createLinearGradient(0, p.y, 0, T.y + T.h), c = tone(t); f.addColorStop(0, rgba(c, .34 * a)); f.addColorStop(1, rgba(c, .06 * a)); g.fillStyle = f; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x + p.w, p.y); g.lineTo(T.x + T.w * .9, T.y + T.h); g.lineTo(T.x + T.w * .1, T.y + T.h); g.closePath(); g.fill(); } } }
  /* what is read right now has a bright edge */
  if (b.light) for (const key of b.light.keys) { const o = pad.get('b', key); if (!o || o.gone) continue; const r = where(key), d = clamp(Math.min(r.w, r.h) * .15, 1.5, 8 * k); if (r.w < 5) continue; g.strokeStyle = `rgba(255,255,255,${.9 * o.now.a})`; g.lineWidth = 1.6 * Math.max(1, k * .9); g.strokeRect(r.x, r.y + d / 1.74, r.w - d, r.h - d / 1.74); }
  for (const o of pad.all('b')) { const m = o.it.many; if (!m || o.now.a < .3) continue; const r = where(o.key); if (r.x > pad.W || r.x + r.w < 0) continue; const d = Math.min(r.w, r.h) * .15, w = r.w - d, h = r.h - d / 1.74, y = r.y + d / 1.74, a = o.now.a; g.globalAlpha = a;
    if (w / m.n > 3) { g.fillStyle = 'rgba(236,244,252,.22)'; for (let i = 1; i < m.n; i++) g.fillRect(r.x + w * i / m.n, y + h - Math.min(6 * k, h * .22), 1, Math.min(6 * k, h * .22)); }
    if (w > 34 && h > 15) { const lines = wrap(pad, m.words, w - 6, Math.max(1, Math.floor((h - 3) / (fs * .92)))) || short(pad, m.short, w - 4, h); if (lines) { const s = lines.size, y0 = y + h / 2 - (lines.length - 1) * s * .56 + s * .34; lines.forEach((l, i) => words(l, r.x + w / 2, y0 + i * s * 1.12, 700, s, PAPER, 'center')); } } g.globalAlpha = 1; }
  const o = pad.get('t', 'light'); if (o && b.light) { const x = X(o.now.x + o.now.w / 2), y = Y(o.now.y) - 9 * k; plate(b.narrow ? `${b.light.ms} ms` : `GPU ${b.light.ms} ms`, clamp(x, X(b.X0) + 34 * k, X(b.X1) - 40 * k), y, Math.max(10.8, fs * .84), '#24313E', '#E3E8EC'); }
}
/* the words in as many lines as there is room for, or nothing */
function wrap(pad, list, room, most) {
  for (let s = Math.max(10.6, 12.5 * pad.k); s >= 10.5; s -= .7) { pad.font(700, s); const lines = []; let l = ''; let ok = true; for (const w of list) { const next = l ? `${l} ${w}` : w; if (pad.g.measureText(next).width <= room) { l = next; continue; } if (l) lines.push(l); l = w; if (pad.g.measureText(w).width > room) { ok = false; break; } } if (l) lines.push(l); if (ok && lines.length <= most) return Object.assign(lines, { size: s }); if (s - .7 < 10.5 && s > 10.5) s = 11.2; } return null;
}

const short = (pad, lines, room, h) => { const s = Math.max(10.6, 11.5 * pad.k), list = lines.length * s * 1.12 > h ? lines.slice(0, 1) : lines; pad.font(700, s); return list.every((l) => pad.g.measureText(l).width <= room) ? Object.assign([...list], { size: s }) : null; };

/* the board, and one thing more: a step can have acts, views that follow each other: Object.assign(view, { acts: [[ms, view], ...] }) */
export function createStage(canvas, o = {}) {
  let plan = [], base = null; base = createBoard(canvas, { ...o, kinds, over, under(api) { while (plan.length && api.pad.time >= plan[0][0]) base.set(plan.shift()[1]); under({ ...api, fs: api.fs, view: base.view }); } });
  const set = (next, how = {}) => { plan = []; const acts = !how.instant && !o.calm && next.acts; if (!acts) return base.set(next, how); const t = base.pad.time; plan = acts.map(([ms, v]) => [t + ms / 1000, v]); if (plan[0]?.[0] <= t) base.set(plan.shift()[1], how); };
  return Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(base), set: { value: set, enumerable: true }, still: { get: () => !plan.length && base.still, enumerable: true } });
}
