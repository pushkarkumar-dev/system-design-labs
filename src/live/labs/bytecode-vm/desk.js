/* The picture of the bytecode machine. A desk: the program is a tape on the left with a yellow reading head on it, the
   values are a pile of glass on the right, and in between stands a spike with paper notes, like the orders in a kitchen.
   Each note leads back to a line of the tape, and its cord shows where the values of its call start.
   board.js moves the values, this file draws and moves the rest.

   snap(vm)        what the picture needs to know about a machine (vm.js) right now
   desk(shot, o)   a view for the board. o: quick, head: another line for the reading head, peek: a line it looks at from afar,
                   answer: 'right' | 'wrong' | null for the value on top, press: can the notes be torn off
   A view with film: [[view, ms], ...] plays these first, one instruction after the other */
import { createStage } from '../../board.js';
import { BLOOD, EASE, FAIL, FONT, GOLD, INK, MONO, PAPER, PINK, SET, SOFT, blend, clamp, lerp, rgba } from '../../ink.js';
import { JUMPS, isBox, isFn, text } from './vm.js';

const POINT = [1e-4, 1e-4], BLUE = [124, 188, 255], VIOLET = SET[3], KEEP = 12;
export function snap(vm) {
  const { stack, frames, lost } = vm, n = stack.length, m = frames.length, from = Math.max(0, n - KEEP), first = Math.max(0, m - KEEP), op = vm.ops[vm.line], boxes = new Map(), base = vm.base();
  const take = (v) => { if (isBox(v)) boxes.set(v.box.id, v.box); return isBox(v) ? { box: v.box.id } : { text: text(v) }; };
  const tiles = stack.slice(from).map((t, j) => ({ id: t.id, i: from + j, from: t.from, name: t.name, mine: from + j >= base, ...(isFn(t.v) ? { fn: t.v.name, took: t.v.took.map(take) } : take(t.v)) }));
  return { program: vm.program, version: vm.version, room: vm.room, line: op && JUMPS.has(op.what) && !vm.error ? vm.at : vm.line, ran: vm.steps ? op : null, n, m, tiles, notes: frames.slice(first).map((f, j) => ({ ...f, i: first + j })), lost: lost.slice(-3).map((f) => ({ id: f.id, line: f.line, back: f.back })), dropped: lost.length, calls: vm.calls, steps: vm.steps, boxes: [...boxes.values()].map((b) => ({ id: b.id, name: b.name, text: text(b.v), from: b.from })), into: vm.into, fell: vm.fell, took: vm.took, error: vm.error, over: vm.over };
}

/* where things stand, in units of the board: on a laptop and on a phone, with and without shared variables */
const WIDE = (boxes) => ({ size: [14, 7.3], tape: [0, 0, 4.2, 7.3], card: [5, 2.95, .54], hole: .36, clip: [5.05, 2.95, 1.06, 2.92], pile: boxes ? [8.8, 2.8, .62] : [9.45, 3.3, .62], box: [12.45, 1.5, .92, [4.6, 2.75]], floor: 6.72, tip: .8, full: 4, lie: [[4.45, -.07], [7.06, .06], [8.27, -.05]], names: ['Notes', 'Values', 'Shared'] });
const NARROW = (boxes) => ({ size: [8, 5.35], tape: [0, 0, 2.78, 5.35], card: [3.02, 2.1, .4], hole: .24, clip: [3.02, 2.1, .82, 1.95], pile: boxes ? [5.42, 1.62, .42] : [5.62, 2.25, .42], box: [7.28, .72, .62, [3.5, 2.2]], floor: 4.93, tip: .52, full: 3, lie: [[3.05, 0], [3.7, 0], [4.35, 0]], names: ['Notes', 'Values', 'Shared'] });
/* a pile of n things that are h high, with room for H, and `all` of them have to fit. The newest ones stay as they are, the old
   ones below are pressed together, so a full pile reaches exactly to the top. Gives [bottom, height] of thing i */
function pressed(n, all, h, H, keep) {
  const fit = Math.floor(H / h + .01); if (n <= fit) return { low: 0, at: (i) => [i * h, h] }; const low = n - keep, thin = Math.min(h, (H - keep * h) / Math.max(1, all - keep)), sum = Math.max(low * thin, (fit - keep) * h * Math.exp(-(n - fit) / 5));
  return { low, sum, at: (i) => (i < low ? [i * sum / low, sum / low] : [sum + (i - low) * h, h]) };
}

export function desk(shot, { quick = false, ms = 420, head = shot.line, peek = null, answer = null, press = false, still = false } = {}) {
  return ({ narrow }) => {
    const L = (narrow ? NARROW : WIDE)(shot.version > 1), [px, pw, ph] = L.pile, H = L.floor - L.tip - .35, pile = pressed(shot.n, shot.room * 2, ph, H, L.full), notes = pressed(shot.m, shot.room, L.card[2] + .05, H, L.full), bricks = [];
    for (const b of shot.boxes) { const k = shot.boxes.length > 1 ? shot.boxes.indexOf(b) : 0; bricks.push({ k: `box${b.id}`, at: [L.box[0] + L.box[1] / 2, L.box[3][k % 2] + L.box[2] / 2], size: POINT, heat: 0, from: b.from }); }
    for (const t of shot.tiles) {
      if (t.i < pile.low) continue; const [y, h] = pile.at(t.i), top = t.i === shot.n - 1, plain = t.fn === undefined && t.box === undefined;
      bricks.push({ k: t.id, at: [px, L.floor - y - h], size: [pw, h], text: plain ? (t.name ? `${t.name} = ${t.text}` : t.text) : undefined, short: plain ? (t.text.length > 9 ? `${t.text.slice(0, 5)}…` : t.text) : undefined, tone: t.fn === undefined ? undefined : 3, heat: t.mine || shot.over ? 1 : .22, from: t.from ?? undefined, solid: top && answer !== null, tick: top && answer === 'right', hurt: top && answer === 'wrong', tile: t });
    }
    const many = shot.calls > 20 ? [{ k: 'calls', at: [narrow ? 5.6 : 11.1, narrow ? .62 : 1.05], text: `${shot.calls.toLocaleString('en-US')} calls`, size: narrow ? 1.25 : 1.9, align: narrow ? 'left' : 'center' }] : [];
    return { size: L.size, quick, arc: false, labels: many, bricks: [{ k: 'head', at: [L.tape[2], L.floor * .5], size: POINT, heat: 0 }, ...bricks], desk: { ...shot, L, H, pile, stack: notes, head, peek, answer, press, ms, still } };
  };
}

export function createDesk(canvas, o) {
  let api = null, last = 0, film = [], wait = 0, outer = null, program = null, shown = null; const base = createStage(canvas, { ...o, under, over }), { pad } = base;
  const head = { a: 0, b: 0, t: 1, ms: 1 }, tape = { at: 0 }, notes = new Map(), chips = new Map(), beat = new Map(); let leaving = [], fallen = new Map();
  const glide = (m, ease = EASE.glide) => (m.t >= m.ms ? m.b : lerp(m.a, m.b, ease(m.t / m.ms)));

  /* ---------- a new picture ---------- */
  function set(view, how = {}) { film = []; if (view.film?.length && !how.instant && !pad.calm) { film = [...view.film.slice(1), [view, 0]]; wait = view.film[0][1]; put(view.film[0][0], how); } else put(view, how); }
  function roll(dt) { if (!film.length) return; wait -= dt * 1000; let f = null; while (film.length && wait <= 0) { f = film.shift(); wait += f[1]; } if (f) put(f[0]); }
  function put(view, how = {}) {
    const before = new Map(pad.all('b').filter((b) => !b.gone && b.it.tile).map((b) => [b.key, b])); base.set(view, how); const d = base.view.desk, now = pad.time, quiet = how.instant || pad.calm || !shown || shown.program !== d.program, long = clamp(d.ms * .92, 60, 520); if (shown?.program !== d.program) program = rows(d.program);
    const row = program.at(d.head); if (quiet) Object.assign(head, { a: row, b: row, t: 1, ms: 1 }); else if (head.b !== row) Object.assign(head, { a: glide(head), b: row, t: 0, ms: clamp(Math.abs(row - glide(head)) * 45 + 90, 110, Math.max(120, long)) }); if (quiet) tape.at = null;
    /* the notes: new ones fly over from their line, old ones lead back to theirs */
    const here = new Set(d.notes.map((q) => q.id)); if (quiet) { notes.clear(); leaving = []; fallen.clear(); chips.clear(); beat.clear(); }
    const dropped = new Set(d.lost.map((q) => q.id)); for (const [id, q] of notes) if (!here.has(id)) { notes.delete(id); if (dropped.has(id)) fallen.set(id, { ...q, t0: now + long * .0004 }); else if (!quiet && long > 100) leaving.push({ ...q, t0: now, ms: long * .8 }); }
    for (const q of d.notes) { const old = notes.get(q.id); if (old) { old.i = q.i; old.base = q.base; } else notes.set(q.id, { ...q, t0: quiet || (d.quick && long < 100) ? -99 : now, ms: long * (d.version ? 1 : .7) }); }
    for (const q of d.lost) if (!fallen.has(q.id)) fallen.set(q.id, { ...q, t0: -99 }); for (const id of fallen.keys()) if (!dropped.has(id)) fallen.delete(id);
    if (!quiet) {
      /* a number that an instruction brings along comes from its line on the tape */
      if (place) for (const t of d.tiles) { const b = t.from === 'head' && !before.has(t.id) && pad.get('b', t.id); if (b && b.tw.y) for (const [f, v] of [['x', d.L.tape[2] - .5], ['y', (place.y(row) - api.Y(0)) / api.V(1)]]) { b.now[f] = v; if (b.tw[f]) b.tw[f].a = v; } }
      /* two values become one: the upper one sinks into the other. What a call leaves behind breaks, and its result falls into the place */
      for (const [k, b] of before) { if (!b.gone) continue; const to = d.into[k], q = to === undefined ? null : pad.get('b', to); if (q) { if (String(to).startsWith('box')) pad.put(b, 'x', q.to.x, ['glide', long * .6]); pad.put(b, 'y', q.to.y, ['glide', long * .6]); b.tw.a = { a: 1, b: 0, t: -long * .35, ms: long * .3, ease: EASE.line }; } else if (d.ran?.what === 'return' && long > 150) { const r = box(b); pad.shatter(r.x, r.y, r.w, r.h, api.Y(d.L.floor)); } }
      const fresh = shown.steps !== d.steps, f = fresh && d.fell && pad.get('b', d.fell); if (f && f.tw.y) Object.assign(f.tw.y, { ease: EASE.fall, ms: Math.min(420, long) });
      for (const b of d.boxes) { const was = shown.boxes.find((q) => q.id === b.id); if (was && was.text !== b.text) beat.set(b.id, now); } if (fresh && d.took) chips.set(d.took[1] + ':' + (d.tiles.find((t) => t.id === d.took[1])?.took.length - 1), { t0: now, ms: long, from: d.took[0] });
    }
    shown = d;
  }
  base.each((dt) => { roll(dt); outer?.(dt); });

  /* ---------- where things are, in pixels ---------- */
  const X = (x) => api.X(x), Y = (y) => api.Y(y), U = (w) => api.U(w), V = (h) => api.V(h), box = (b) => ({ x: X(b.now.x), y: Y(b.now.y), w: U(b.now.w), h: V(b.now.h) }), tw = (s, q) => clamp((pad.time - q.t0) * 1000 / (q.ms || s), 0, 1), rnd = (i, s = 1) => { const v = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453; return v - Math.floor(v); };
  function rows(p) { const list = []; for (const q of p.parts) { if (q.title) list.push({ title: q.title }); for (let i = q.from; i < q.to; i++) list.push({ line: i, say: p.ops[i].say }); } const row = new Map(list.map((r, i) => [r.line, i])); return { list, at: (line) => row.get(line) ?? 0, source: p.source }; }
  let place = null; const lineAt = (line) => [place.right, place.y(program.at(line))];

  /* ---------- drawing ---------- */
  function under(a) {
    api = a; const d = a.view.desk; if (!d) return; const dt = clamp(pad.time - last, 0, .1) * 1000; last = pad.time; head.t = pad.calm ? head.ms : head.t + dt; const L = d.L; paper(d, dt); floor(d, L); if (d.version) spike(d, L); else stand(d, L); low(d, L); for (const q of d.notes) if (q.i >= d.stack.low) cord(d, L, q);
    if (d.version) { const list = [...notes.values()].sort((p, q) => p.i - q.i); sheaf(d, L); for (const q of list) if (q.i >= d.stack.low) onSpike(d, L, q); } else { lying(d, L); for (const q of notes.values()) onClip(d, L, q); }
  }
  function over() { const d = api.view.desk; if (!d) return; for (const b of pad.all('b')) if (b.it.tile) special(b, d); shared(d); leave(d); trouble(d); }

  /* the tape with the program, and the reading head */
  function paper(d, dt) {
    const { g } = pad, [tx, ty, tw0, th] = d.L.tape, x = X(tx), y = Y(ty), w = U(tw0), h = V(th), fs = api.fs, k = pad.k, mono = pad.narrow ? FONT : MONO, list = program.list, top = fs * 2.05, room = h - top - 5 * k, least = Math.max(14.6, fs * 1.18), rh = clamp(room / list.length, least, 27 * k), seen = Math.min(list.length, Math.floor(room / rh)), at = glide(head), want = clamp(at - seen * .45, 0, list.length - seen); tape.at = tape.at === null || pad.calm ? want : lerp(tape.at, want, 1 - Math.exp(-dt / 90)); const off = tape.at, y0 = y + top;
    place = { right: x + w, y: (r) => clamp(y0 + (r - off + .5) * rh, y0, y + h) }; g.beginPath(); g.roundRect(x, y, w, h, 8 * k); g.fillStyle = 'rgba(7,13,20,.66)'; g.fill(); g.lineWidth = 1.3; g.strokeStyle = 'rgba(150,184,218,.3)'; g.stroke();
    const [t, z] = pad.fit(program.source, null, w - 18 * k, fs * 1.12, 700); if (t) pad.words(t, x + 9 * k, y + fs * 1.36, 700, z, PAPER); else { pad.font(700, 10.6); let s = program.source; while (s.length > 4 && g.measureText(s + '…').width > w - 18 * k) s = s.slice(0, -1); pad.words(s + '…', x + 9 * k, y + fs * 1.36, 700, 10.6, PAPER); }
    g.fillStyle = 'rgba(150,184,218,.22)'; g.fillRect(x + 1, y + top - 5 * k, w - 2, 1); g.save(); g.beginPath(); g.rect(x, y0 - 2, w, h - top); g.clip(); const s = clamp(rh * .66, 10.6, fs), nx = x + (pad.narrow ? 19 : 27 * k), lx = nx + (pad.narrow ? 6 : 10 * k), red = !!d.error;
    /* the head: the only yellow thing on the desk */
    const hy = y0 + (at - off) * rh; if (d.peek !== null) { const py = y0 + (program.at(d.peek) - off) * rh; g.setLineDash([4 * k, 4 * k]); g.lineWidth = 1.6 * k; g.strokeStyle = 'rgba(255,198,40,.85)'; g.strokeRect(x + 4 * k, py + 1, w - 8 * k, rh - 2); g.setLineDash([]); }
    g.fillStyle = red ? rgba(FAIL, .3) : rgba(GOLD, .17); g.beginPath(); g.roundRect(x + 3 * k, hy, w - 6 * k, rh, 4 * k); g.fill(); g.lineWidth = Math.max(1.6, 2 * k); g.strokeStyle = rgba(red ? FAIL : GOLD); g.stroke();
    list.forEach((r, i) => { const ry = y0 + (i - off + .5) * rh; if (ry < y0 + rh * .35 || ry > y + h - rh * .3) return; const by = ry + s * .36, on = Math.abs(i - at) < .5; if (r.title) { pad.words(r.title, x + 9 * k, by, 700, Math.max(10.6, s * .98), '#C9B8F5'); return; } pad.words(String(r.line), nx, by, 600, Math.max(10.5, s * .9), on ? PAPER : '#8593A1', 'right', mono); const [verb, arg] = short(r.say), vw = pad.words(verb, lx, by, on ? 700 : 600, s, on ? '#fff' : '#D3DCE5', 'left', mono); if (arg) pad.words(arg, lx + vw + s * .5, by, on ? 700 : 600, s, on ? '#fff' : '#9CC8FF', 'left', mono); });
    g.restore();
  }
  const short = ([verb, arg]) => (pad.narrow && verb === 'if 0, go to' ? ['0? go to', arg] : [verb, arg]);

  /* the desk itself */
  function floor(d, L) {
    const { g } = pad, y = Y(L.floor), x = X(L.tape[2]) + 10 * pad.k, fs = api.fs, dy = 15 * pad.k, t = g.createLinearGradient(0, y - dy, 0, y); t.addColorStop(0, rgba(BLUE, .01)); t.addColorStop(1, rgba(BLUE, .13)); g.fillStyle = t; g.fillRect(x, y - dy, pad.W - x, dy); g.fillStyle = 'rgba(150,184,218,.5)'; g.fillRect(x, y - .8, pad.W - x, 1.6);
    const mid = [d.version ? X(L.card[0] + L.hole) : X(L.clip[0] + L.clip[1] / 2), X(L.pile[0] + L.pile[1] / 2), X(L.box[0] + L.box[1] / 2)], base = y + fs * 1.45, say = [d.version ? L.names[0] : 'One note', L.names[1], L.names[2]]; if (d.m > L.full && !pad.narrow) say[0] = `${d.m} notes`; if (d.n > 12 && !pad.narrow) say[1] = `${d.n} values`; say.forEach((t2, i) => { if (i < 2 || d.boxes.length) pad.words(t2, mid[i], base, 600, fs * .96, SOFT, i === 0 && d.version ? 'left' : 'center'); });
  }
  /* metal: a heavy foot with a rod on it */
  function foot(x, top, r) {
    const { g } = pad, y = Y(api.view.desk.L.floor), k = pad.k, rod = g.createLinearGradient(x - 2.2 * k, 0, x + 2.2 * k, 0); rod.addColorStop(0, '#6E8193'); rod.addColorStop(.45, '#F2F7FB'); rod.addColorStop(1, '#54636F'); g.fillStyle = rod; g.fillRect(x - 1.7 * k, top, 3.4 * k, y - top - 3 * k);
    g.fillStyle = '#17222D'; g.beginPath(); g.ellipse(x, y - 1 * k, r, r * .24, 0, 0, 7); g.fill(); const f = g.createLinearGradient(x - r, 0, x + r, 0); f.addColorStop(0, '#3A4957'); f.addColorStop(.4, '#8DA0B2'); f.addColorStop(1, '#2C3844'); g.fillStyle = f; g.beginPath(); g.ellipse(x, y - 4.5 * k, r * .94, r * .22, 0, 0, 7); g.fill(); g.fillStyle = '#A9BACA'; g.beginPath(); g.ellipse(x, y - 6 * k, r * .22, r * .07, 0, 0, 7); g.fill();
  }
  function spike(d, L) { const { g } = pad, x = X(L.card[0] + L.hole), t = Y(L.tip), k = pad.k; foot(x, t + 8 * k, U(pad.narrow ? .42 : .55)); g.beginPath(); g.moveTo(x, t - 3 * k); g.lineTo(x + 1.7 * k, t + 9 * k); g.lineTo(x - 1.7 * k, t + 9 * k); g.closePath(); g.fillStyle = '#E8F0F7'; g.fill(); }
  /* v0: a stand with a clip that holds one note */
  function stand(d, L) { const { g } = pad, k = pad.k, x = X(L.clip[0] + L.clip[1] / 2), t = Y(L.clip[3]); foot(x, t - 4 * k, U(pad.narrow ? .42 : .55)); g.strokeStyle = '#8DA0B2'; g.lineWidth = 2 * k; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(x + s * 6.5 * k, t - 11 * k, 5 * k, 6 * k, 0, 0, 7); g.stroke(); } }
  function clip(L) { const { g } = pad, k = pad.k, x = X(L.clip[0] + L.clip[1] / 2), t = Y(L.clip[3]), w = 26 * k, f = g.createLinearGradient(0, t - 8 * k, 0, t + 7 * k); f.addColorStop(0, '#7F93A6'); f.addColorStop(1, '#2F3C48'); g.fillStyle = f; g.beginPath(); g.moveTo(x - w * .72, t - 7 * k); g.lineTo(x + w * .72, t - 7 * k); g.lineTo(x + w, t + 7 * k); g.lineTo(x - w, t + 7 * k); g.closePath(); g.fill(); g.strokeStyle = 'rgba(232,240,247,.7)'; g.lineWidth = 1; g.stroke(); }

  /* one note of paper. (x, y): its left upper corner before it turns by r around the hole */
  function card(x, y, w, h, line, { r = 0, a = 1, two = false, hole = null, bad = false, small = false } = {}) {
    const { g } = pad, k = pad.k, fs = api.fs; g.save(); g.globalAlpha = a; g.translate(x + (hole ?? w / 2), y + h / 2); g.rotate(r); g.translate(-(hole ?? w / 2), -h / 2); g.fillStyle = 'rgba(3,7,11,.45)'; g.fillRect(2.5 * k, 3.5 * k, w, h); const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, bad ? '#F6DDD6' : '#F6F5F0'); f.addColorStop(1, bad ? '#E5BDB2' : '#DDDCD4'); g.fillStyle = f; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(21,32,43,.16)'; g.fillRect(0, h - 1, w, 1);
    if (small && h > 13) { pad.font(700, Math.max(10.8, Math.min(fs * .96, h * .58))); g.textAlign = 'center'; g.fillStyle = INK; g.fillText(bad ? 'No room' : `line ${line}`, w / 2, h * .5 + Math.max(10.8, Math.min(fs * .96, h * .58)) * .36); }
    else if (line !== null && h > 13) {
      const left = hole === null ? 9 * k : hole * 1.9, room = w - left - 5 * k, size = Math.min(fs * 1.04, h * (two ? .34 : .62)), [t, z] = pad.fit(`go on in line ${line}`, `line ${line}`, room, Math.max(10.8, size), 700); pad.font(700, z); g.textAlign = 'left'; g.fillStyle = INK; if (t) g.fillText(t, left, two ? h * .4 : h / 2 + z * .36); if (two) { const [t2, z2] = pad.fit('my values start here', 'my values', room, Math.max(10.6, size * .94), 500); pad.font(500, z2); if (t2) g.fillText(t2, left, h * .8); }
    }
    if (hole !== null && h > 6) { g.fillStyle = 'rgba(21,32,43,.75)'; g.beginPath(); g.ellipse(hole, h / 2, 3.4 * k, 2.2 * k, 0, 0, 7); g.fill(); } g.restore();
  }
  const rest = (d, L, q) => { const [b, h] = d.stack.at(Math.min(q.i, d.m - 1)); return [X(L.card[0]), Y(L.floor - .16 - b - h), U(L.card[1]), V(h - .05)]; };
  function onSpike(d, L, q) {
    const { g } = pad, k = pad.k, hole = U(L.hole), hx = X(L.card[0]) + hole, [x, y, w, h] = rest(d, L, q); if (q.y === undefined || pad.calm) q.y = y; else q.y += (y - q.y) * .3; const p = tw(400, q), r = (rnd(q.id) - .5) * .075; let cx = x, cy = q.y, up = false;
    if (p < 1) { const A = lineAt(q.line), T = Y(L.tip) - h * .7; if (p < .52) { const e = EASE.glide(p / .52); cx = lerp(A[0] - w * .5, x, e); cy = lerp(A[1] - h / 2, T, e) - Math.sin(Math.PI * e) * 12 * k; up = true; } else cy = lerp(T, q.y, EASE.fall((p - .52) / .48)); }
    if (d.press && !pad.narrow) { pad.hit('note:' + q.id, cx, cy, w, h); if (pad.hot === 'note:' + q.id) { g.strokeStyle = PAPER; g.lineWidth = 2; g.strokeRect(cx - 3, cy - 3, w + 6, h + 6); } } card(cx, cy, w, h, q.back, { r: up ? r * 2.4 : r, hole });
    /* the rod comes out of the paper again above the hole */
    if (!up) { const t = Math.max(Y(L.tip) + 6 * k, cy - V(.05) - 2 * k); g.fillStyle = '#DCE6EF'; g.fillRect(hx - 1.4 * k, t, 2.8 * k, Math.max(0, cy + h / 2 - t)); }
  }
  /* the old notes, pressed together */
  function sheaf(d, L) { const { low, sum } = d.stack; if (!low) return; const { g } = pad, k = pad.k, x = X(L.card[0]), w = U(L.card[1]), y1 = Y(L.floor - .16), h = V(sum), n = Math.min(low, Math.floor(h / (1.9 * k))); for (let i = 0; i < n; i++) { const q = i * Math.max(1, Math.floor(low / n)), yy = y1 - (i + 1) * h / n; g.fillStyle = rgba(blend([246, 245, 240], [150, 158, 166], rnd(q, 3) * .5)); g.fillRect(x + (rnd(q) - .5) * 7 * k, yy, w + (rnd(q, 2) - .5) * 8 * k, h / n - .55); } const hx = x + U(L.hole); g.fillStyle = 'rgba(21,32,43,.4)'; g.fillRect(hx - .8, y1 - h, 1.6, h); }
  function onClip(d, L, q) { const k = pad.k, [cx, cw, ch, cy] = L.clip, p = tw(300, q), e = EASE.glide(p), A = lineAt(q.line), x = X(cx), y = Y(cy), w = U(cw), h = V(ch), sway = pad.calm ? 0 : Math.sin((pad.time - q.t0) * 7) * .05 * Math.exp(-(pad.time - q.t0) * 2.2); card(lerp(A[0] - w * .6, x, e), lerp(A[1] - h / 2, y, e) - Math.sin(Math.PI * e) * 10 * k, w, h, q.back, { two: true, r: p < 1 ? .05 * (1 - e) : sway }); clip(L); }
  /* a note that had to make room falls down, and nobody finds it there */
  function lying(d, L) {
    const [cx, cw, ch, cy] = L.clip, small = pad.narrow, w1 = U(small ? .95 : 1.12), h1 = V(small ? .16 : .46); let n = Math.max(0, d.dropped - d.lost.length);
    for (const q of fallen.values()) { const p = clamp((pad.time - q.t0) / .7, 0, 1), [lx, turn] = L.lie[n % 3], w = lerp(U(cw), w1, EASE.out(p)), h = lerp(V(ch), h1, EASE.out(p)), xx = lerp(X(cx), X(lx), EASE.out(p)), yy = lerp(Y(cy), Y(L.floor) - h1 - 2 * pad.k, EASE.fall(p)); card(xx, yy, w, h, p < 1 && p > .25 ? null : q.back, { r: turn + Math.sin(p * 3.14) * .55 * (n % 2 ? 1 : -1), a: 1 - .22 * p, small: p > .5 }); n++; } if (!notes.size) clip(L);
  }

  /* the values below the ones that are shown: thin slabs of glass */
  function low(d, L) { const { low: n0, sum } = d.pile; if (!n0) return; const { g } = pad, [px, pw] = L.pile, x = X(px), w = U(pw), y1 = Y(L.floor), h = V(sum), n = Math.min(n0, Math.floor(h / (2.2 * pad.k))); for (let i = 0; i < n; i++) { g.fillStyle = rgba(blend([26, 44, 66], [86, 132, 184], .25 + .5 * rnd(i, 5))); g.fillRect(x, y1 - (i + 1) * h / n, w - 3 * pad.k, h / n - .8); } }
  /* from a note to the place where the values of its call start, and a bracket around them */
  function cord(d, L, q) {
    const note = notes.get(q.id); if (!note || tw(400, note) < .9) return; const { g } = pad, k = pad.k, at = (i) => Y(L.floor - (i >= d.n ? (d.n ? d.pile.at(d.n - 1)[0] + d.pile.at(d.n - 1)[1] : 0) : d.pile.at(i)[0])), next = d.notes.find((p) => p.i === q.i + 1), y0 = at(q.base), y1 = at(next ? next.base : d.n), px = X(L.pile[0]) - 5 * k, bx = px - 5 * k, top = q.i === d.m - 1, [cx, cy, w, h] = d.version ? rest(d, L, q) : [X(L.clip[0]), Y(L.clip[3]), U(L.clip[1]), V(L.clip[2])], A = [cx + w - 4 * k, d.version ? (note.y ?? cy) + h / 2 : cy + h * .72], y = y1 < y0 - 3 ? y0 - 3 * k : y0;
    g.save(); g.globalAlpha = top ? .95 : .34; g.strokeStyle = PAPER; g.lineWidth = Math.max(1.3, 1.7 * k); const mid = (A[0] + bx) / 2; g.beginPath(); g.moveTo(...A); g.bezierCurveTo(mid + 6 * k, A[1], mid - 6 * k, y, bx, y); g.stroke(); g.beginPath(); g.moveTo(px, y0 - 1); g.lineTo(bx, y0 - 1); if (y1 < y0 - 3) { g.lineTo(bx, y1 + 2 * k); g.lineTo(px, y1 + 2 * k); } g.stroke(); g.fillStyle = PAPER; g.beginPath(); g.arc(A[0], A[1], 2.4 * k, 0, 7); g.fill(); g.restore();
  }

  /* a function has a pocket for what it took along, a shared variable has a cord to its box */
  const knot = (b, k = 0, n = 1) => { const r = box(b), z = Math.min(r.h * .5, 20 * pad.k); return [r.x + r.w - z * .9 - 7 * pad.k - (n - 1 - k) * z * 1.5, r.y + r.h * .55]; };
  function special(b, d) {
    const t = b.it.tile, { g } = pad, r = box(b), fs = api.fs; if (t.fn === undefined && t.box === undefined) { if (d.answer === 'wrong' && t.i === d.n - 1 && b.now.hurt > .5) pad.cross(r.x + r.w - 8 * pad.k, r.y + 3 * pad.k, 7.5 * pad.k); return; } if (r.w < 20 || r.h < 12) return; const al = b.now.a; if (al < .05) return; g.globalAlpha = al; const name = t.fn === undefined ? t.name ?? '' : t.name && t.name !== t.fn && !pad.narrow ? `${t.name} = ${t.fn}` : t.name ?? t.fn, took = t.fn === undefined ? [{ box: t.box }] : t.took, z0 = clamp(r.h * .42, 10.8, fs * 1.08), [s, z] = pad.fit(name, null, r.w - took.length * r.h * .8 - 12 * pad.k, z0, 700); if (s) pad.words(s, r.x + 8 * pad.k, r.y + r.h * .55 + z * .36, 700, z, '#fff');
    took.forEach((q, i) => { let [x, y] = knot(b, i, took.length); const c = chips.get(b.key + ':' + i), p = c ? tw(400, c) : 1; if (p < 1) { const f = pad.get('b', c.from); if (f) { const q0 = box(f), e = EASE.glide(p); x = lerp(q0.x + q0.w * .6, x, e); y = lerp(q0.y + q0.h / 2, y, e) - Math.sin(Math.PI * e) * 8 * pad.k; } } if (q.box !== undefined) { g.lineWidth = 2 * pad.k; g.strokeStyle = rgba(VIOLET); g.fillStyle = '#0D1620'; g.beginPath(); g.arc(x, y, Math.min(5 * pad.k, r.h * .2), 0, 7); g.fill(); g.stroke(); } else { const h = clamp(r.h * .62, 14, 24 * pad.k), w = Math.max(h, 20 * pad.k); g.fillStyle = '#0D1620'; g.strokeStyle = rgba(blend(BLUE, [255, 255, 255], .3)); g.lineWidth = 1.3; g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, 3 * pad.k); g.fill(); g.stroke(); const [t2, z2] = pad.fit(q.text, null, w - 3, clamp(h * .72, 10.6, fs), 700); if (t2) { pad.font(700, z2); g.textAlign = 'center'; g.fillStyle = '#fff'; g.fillText(t2, x, y + z2 * .36); } } }); g.globalAlpha = 1;
  }
  function shared(d) {
    if (!d.boxes.length) return; const { g } = pad, L = d.L, k = pad.k, fs = api.fs, [bx, bw, bh] = L.box, w = U(bw), h = V(bh);
    for (const b of d.boxes) {
      const m = pad.get('b', `box${b.id}`); if (!m) continue; const cx = X(m.now.x), cy = Y(m.now.y), x = cx - w / 2, y = cy - h / 2, hot = pad.calm ? 0 : Math.max(0, 1 - (pad.time - (beat.get(b.id) ?? -9)) / .55), al = m.now.a;
      /* the cords hang a little */
      for (const t of pad.all('b')) { const q = t.it.tile; if (!q || t.gone) continue; const ends = q.box === b.id ? [knot(t)] : (q.took || []).flatMap((c, i) => (c.box === b.id ? [knot(t, i, q.took.length)] : [])); for (const [ax, ay] of ends) { const c = chips.get(t.key + ':0'); if (c && tw(400, c) < .9) continue; const mx = (ax + x) / 2, sag = 14 * k; g.beginPath(); g.moveTo(ax + 5 * k, ay); g.bezierCurveTo(mx, ay + sag, mx, cy + sag, x + 2, cy); g.lineWidth = 4.2 * k; g.strokeStyle = 'rgba(6,11,17,.6)'; g.stroke(); g.lineWidth = 1.9 * k; g.strokeStyle = rgba(VIOLET, (q.mine ? .95 : .55) * t.now.a); g.stroke(); } }
      g.globalAlpha = al; const s = 1 + .07 * Math.sin(Math.PI * hot); g.save(); g.translate(cx, cy); g.scale(s, s); g.translate(-cx, -cy); g.fillStyle = 'rgba(3,7,11,.5)'; g.beginPath(); g.roundRect(x + 2 * k, y + 4 * k, w, h, 7 * k); g.fill(); const f = g.createLinearGradient(0, y, 0, y + h); f.addColorStop(0, rgba(blend([18, 28, 40], VIOLET, .34))); f.addColorStop(1, rgba(blend([14, 22, 32], VIOLET, .16))); g.fillStyle = f; g.beginPath(); g.roundRect(x, y, w, h, 7 * k); g.fill(); g.lineWidth = 2.4 * k; g.strokeStyle = rgba(blend(VIOLET, [255, 255, 255], .25 + .6 * hot)); g.stroke(); g.lineWidth = 1; g.strokeStyle = 'rgba(255,255,255,.28)'; g.beginPath(); g.moveTo(x + 7 * k, y + 5 * k); g.lineTo(x + w - 7 * k, y + 5 * k); g.stroke();
      const [t, z] = pad.fit(b.text, null, w - 6, clamp(h * .46, 11, 26 * k), 700); if (t) pad.words(t, cx, cy + z * .36, 700, z, '#fff', 'center'); g.restore(); if (b.name) { const [t2, z2] = pad.fit(b.name, null, w * 1.25, fs, 700); if (t2) pad.words(t2, cx, y - 7 * k, 700, z2, '#D9CCFA', 'center'); } g.globalAlpha = 1;
    }
  }
  /* a note that was used leads the head back to its line */
  function leave(d) { leaving = leaving.filter((q) => tw(300, q) < 1); const L = d.L; for (const q of leaving) { const p = tw(300, q), B = lineAt(q.back), w = U(L.card[1]) * (d.version ? 1 : L.clip[1] / L.card[1]), h = V(L.card[2]), x0 = X(d.version ? L.card[0] : L.clip[0]), y0 = d.version ? q.y ?? 0 : Y(L.clip[3]), up = d.version && q.ms > 200 ? EASE.out(clamp(p / .4, 0, 1)) : 0, e = EASE.glide(d.version && q.ms > 200 ? clamp((p - .35) / .65, 0, 1) : p), ty = Math.min(y0, Y(L.tip) - h); card(lerp(x0, B[0] - w * .55, e), lerp(lerp(y0, ty, up), B[1] - h / 2, e), w, h, q.back, { a: p > .8 ? (1 - p) * 5 : 1, r: .06 * Math.sin(p * 6), hole: d.version ? U(L.hole) : null }); } }
  function trouble(d) {
    if (!d.error) return; const L = d.L, k = pad.k, fs = api.fs, shake = pad.calm ? 0 : Math.sin(pad.time * 5) * 2 * k;
    if (d.error === 'NoWayBack') pad.plate('Go on where?', X(L.clip[0] + L.clip[1] / 2) + shake, Y(L.clip[3]) + 24 * k, fs, PINK, BLOOD); else if (d.error === 'TooManyFrames') { const w = U(L.card[1]) * .8, h = V(L.card[2]), cx = X(L.card[0] + L.hole) + 12 * k; card(cx + shake, Y(L.tip) - h * .9, w, h, null, { r: -.13, bad: true, small: true }); }
  }
  return Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(base), set: { value: set, enumerable: true }, each: { value: (fn) => { outer = fn; }, enumerable: true }, still: { get: () => base.still && !film.length && !leaving.length && head.t >= head.ms && ![...notes.values()].some((q) => tw(400, q) < 1), enumerable: true } });
}
