/* The picture of the rpc-framework lab: a shop and its stock room, and between the two houses one glass pipe. Questions travel
   in its upper lane, answers in the lower one. look(wire, room, more) turns the state of the wire (wire.js) into a view for the
   board. What only this lab has is drawn here: the houses, the pipe, the people with a number on their chest, the workers who
   walk along the shelves, the clocks, and the three rings of v3. */
import { createStage } from '../../board.js';
import { BLOOD, FAIL, GOLD, INK, PAPER, PINK, SET, SHADE, SOFT, YELLOW, blend, clamp, rgba } from '../../ink.js';
import { ALL, HEAD, SHELVES } from './wire.js';

const FEW = 60;                                          // lumps smaller than this are drawn with their letters
const FIRST = SHELVES.map((_, i) => SHELVES.slice(0, i).reduce((n, [, m]) => n + m, 0)), shelfOf = (i) => FIRST.findLastIndex((f) => i >= f);

/* where things stand, in units of the board. `n` is the number of people in the shop */
export function plan({ narrow }, n = 3) {
  if (narrow) {
    const w = 8 / n, gap = .22, one = (7.7 - 2 * gap) / ALL, at = (i) => [.15 + i * one + shelfOf(i) * gap, 5.08];
    return { narrow, size: [8, 6], shop: [0, .02, 8, 1.72], stock: [0, 4.6, 8, 1.38], pipe: [.02, 2, 7.96, 1.3], lanes: [2.08, 2.68], tall: .54, x0: .14, wide: 7.72, per: .185, form: [3.94, .5], feet: (i) => [w * i + .4, 1.6], high: .98, say: (i) => [w * i + .8, .62, w - .86], hand: (i) => [w * i + .84, 1.06, .52], packet: at, box: [one, .5], name: (s) => [at(FIRST[s])[0] + .04, 4.97], helper: (i) => [at(Math.min(i, ALL - 1))[0] + one * .5, 5.88], small: .62 };
  }
  const pitch = n > 3 ? 1.52 : 2.04, one = .47, row = [2.16, 3.32, 4.48], foot = (i) => 6.62 - (n - 1 - i) * pitch, at = (i) => { const s = shelfOf(i), q = i - FIRST[s]; return [10.52 + (q % 6) * one, row[s] + Math.floor(q / 6) * .62]; };
  return { narrow, size: [14, 7], shop: [.1, .62, 2.66, 6.3], stock: [10.02, .62, 3.88, 6.3], pipe: [2.76, 1.86, 7.26, 2.24], lanes: [2, 3.04], tall: .92, x0: 3, wide: 6.8, per: .147, form: [5.34, .88], feet: (i) => [.66, foot(i)], high: n > 3 ? 1.08 : 1.24, say: (i) => [1.16, foot(i) - (n > 3 ? .68 : .78), 1.52], hand: (i) => [1.2, foot(i) - (n > 3 ? .4 : .46), n > 3 ? .42 : .5], packet: at, box: [one, .58], name: (s) => [10.56, row[s] - .1], helper: (i) => { const [x, y] = at(Math.min(i, ALL - 1)); return [x + one * .5, y + .76]; }, small: .8 };
}

/* ---------- the view ---------- */
const letters = (b) => new TextDecoder().decode(Uint8Array.from(b)), pairs = (b) => b.map((v) => v.toString(16).padStart(2, '0')).join(' '), number = (b) => ((b[0] << 24 | b[1] << 16 | b[2] << 8 | b[3]) >>> 0).toLocaleString('en-US');
const short = (note) => (note.answer ? (note.answer.error !== undefined ? 'error' : String(note.answer.result)) : note.call.short || note.call.args);

/* one lump as bricks: the length, the number, the letters. `skip` bytes at its start belong to the message before */
function bricksOf(l, x, y, h, per, v, more) {
  const H = HEAD[v], out = []; let at = x; for (const [part, a, b] of [['h', 0, Math.min(4, H)], ['n', 4, H], ['b', H, Infinity]]) {
    const from = Math.max(l.from + (more.skip || 0), a), to = Math.min(l.from + l.bytes.length, b); if (to <= from) continue; const bytes = l.bytes.slice(from - l.from, to - l.from), all = part !== 'b' && bytes.length === 4;
    out.push({ k: l.k + part, at: [at, y], size: [bytes.length * per, h], text: part === 'b' ? letters(bytes) : all ? number(bytes) : pairs(bytes), short: part === 'b' && bytes.length > 30 ? short(l.note) : undefined, mono: part === 'b' || !all, tone: part === 'b' ? more.tone : part === 'h' ? 'plain' : undefined, solid: part === 'n' || more.solid, hurt: part === 'b' && l.note.answer?.error !== undefined, focus: more.gold?.includes(part) }); at += bytes.length * per;
  } return out;
}

/* more: { people: [{ k, name, tone, say: [text, 'plain' | 'bad' | 'dark', short], clock: 0..1, off }], raw, scale, gold, rings, sum, extra(P), quick, … }
   gold is the one yellow thing: ['up', 'b'] the letters of a lump in that lane, 'form', 'bib:Ben', 'ring:catch', 'worker', 'clock:Ana' */
export function look(w, room, more) {
  const { people, gold = null, version = w.version, t = w.t } = { ...more }, P = plan(room, people.length), raw = more.raw ?? (w.lump < FEW || [w.up, w.down].some((l) => [...l.here, ...l.way].some((p) => p.from > 0))), tone = (c) => people.find((p) => p.k === c?.who)?.tone ?? 'plain', bricks = [], trays = [], labels = [], places = more.places || 46, per = Math.min(P.per * (P.narrow ? 1.04 : 1), P.wide / places);
  const goldOf = (lane, note) => (Array.isArray(gold) && gold[0] === lane && (gold[2] === undefined || gold[2] === note?.call.id) ? gold.slice(1, 2) : undefined), dark = w.dark;

  /* the shelves: a packet is stone when it has been counted, and red when nobody waits for the number any more */
  const walk = more.walk || w.jobs.filter((j) => j.method === 'Stock.CountAll').sort((a, b) => b.done - a.done)[0], looks = w.jobs.filter((j) => j.method === 'Stock.Count').map((j) => j.args);
  for (let i = 0; i < ALL; i++) { const [x, y] = P.packet(i), lit = looks.includes(SHELVES[shelfOf(i)][0]), done = walk && i < walk.done; bricks.push({ k: 'p' + i, at: [x, y], size: P.box, tone: 'plain', heat: dark ? .05 : lit ? 1 : .3, solid: !dark && !!done, hurt: !dark && done && walk.left !== undefined && i >= walk.left, dim: dark }); }
  SHELVES.forEach(([item], s) => labels.push({ k: 'shelf' + s, at: P.name(s), text: item, align: 'left', size: P.narrow ? .96 : 1, weight: 600, dim: dark }));

  /* the pipe. In a story a question comes out of somebody's mouth, and an answer from the shelf where it was counted. The mouths are too small to be seen */
  const source = ({ call, answer }, lane) => (lane === 'up' ? 'mouth' + call.who : answer?.result === undefined ? 'mouth' : 'p' + (call.args === null ? ALL - 1 : FIRST[SHELVES.findIndex(([item]) => item === call.args)] + 1));
  if (!more.quick) bricks.push({ k: 'mouth', at: [P.x0 + P.wide + .3, P.lanes[1] + P.tall / 2], size: [.01, .01] }, ...people.map((p, i) => ({ k: 'mouth' + p.k, at: [P.say(i)[0] + .4, P.say(i)[1]], size: [.01, .01] })));
  for (const [lane, l, y, right] of [['up', w.up, P.lanes[0], true], ['down', w.down, P.lanes[1], false]]) {
    let edge = P.x0 + (right ? P.wide : 0); for (const p of more.hide ? [] : [...l.here, ...l.way]) {
      if (p.out > t) break; const len = raw ? (p.bytes.length - p.used) * per : widthOf(p.note, version, P), q = clamp((t - p.out) / (p.due - p.out), 0, 1), free = q * (P.wide - len), x = right ? Math.min(P.x0 + free, edge - len) : Math.max(P.x0 + P.wide - len - free, edge); if (right ? x < P.x0 - .02 : x + len > P.x0 + P.wide + .02) break; if (right) edge = x - .06; else edge = x + len + .06;
      const l = raw ? bricksOf(p, x, y, P.tall, per, version, { tone: tone(p.note.call), skip: p.used, gold: goldOf(lane, p.note) }) : packed(p, x, y, P, version, tone(p.note.call), goldOf(lane, p.note)); bricks.push(...l.map((b) => (more.quick ? { ...b, ms: 1 } : { ...b, from: source(p.note, lane) })));
    }
  }

  /* the tray that opens: it has as many places as the length says. The stock room reads on the right, the shop on the left */
  const form = (side, f, full) => {
    const H = HEAD[version], known = f.size !== null, all = H + (known ? f.size : 0), shown = Math.min(all, places), wide = shown * per, x = side === 'up' ? P.x0 + P.wide - wide : P.x0, [y, h] = P.form, huge = all > places; let at = 0, got = 0; for (const p of f.parts) got += p.n;
    trays.push({ k: 'form' + side, at: [huge ? P.x0 : x, y], size: [huge ? 30 : wide, h], look: 'panel', inset: 0, slots: [huge ? 1 : shown, 1], name: side === 'up' ? 'The stock room reads' : 'The shop reads', short: 'reads', sub: known ? `${got.toLocaleString('en-US')} of ${all.toLocaleString('en-US')} bytes` : `${got} of ${H}, then the length is known`, focus: gold === 'form', tone: full ? 'good' : undefined });
    for (const p of f.parts) { const from = p.lump.bytes.slice(p.from, p.from + p.n), piece = { ...p.lump, from: p.lump.from + p.from, bytes: from }; bricks.push(...bricksOf(piece, (huge ? P.x0 : x) + at * per, y, h, per, version, { tone: tone(p.lump.note.call), solid: full, gold: goldOf('form') }).map((b) => ({ ...b, k: b.k + (p.from && !HEAD[version] ? p.from : '') }))); at += p.n; }
  };
  if (more.form !== false && version) {
    if (raw && w.up.form.parts.length) form('up', w.up.form, false); else if (more.full?.up) form('up', { ...more.full.up, size: more.full.up.size }, true);
    if (raw && w.down.form.parts.length && !more.quick) form('down', w.down.form, false); else if (more.full?.down) form('down', more.full.down, true);
  }
  /* v0 has no tray with places: what one Read brings lies on a table without an end */
  if (more.desk) { const { lump: p, side } = more.desk, wide = p.bytes.length * per, [y, h] = P.form, x = side === 'down' ? P.x0 + .1 : P.x0 + P.wide - wide - .1; trays.push({ k: 'desk', at: [x - .1, y - .06], size: [wide + .2, h + .12], look: 'zone', name: null }); labels.push({ k: 'deskname', at: [side === 'down' ? x - .06 : x + wide + .06, y - .24], align: side === 'down' ? 'left' : 'right', text: side === 'down' ? 'The shop reads once' : 'The stock room reads once' }); bricks.push(...bricksOf(p, x, y, h, per, 0, { tone: tone(p.note.call), gold: goldOf('desk') })); }

  const workers = w.jobs.map((j) => ({ k: j.id, tone: tone(j.call), at: P.helper(j.method === 'Stock.CountAll' ? Math.max(0, j.done - 1) : j.method === 'Stock.Count' && SHELVES.some(([s]) => s === j.args) ? FIRST[SHELVES.findIndex(([s]) => s === j.args)] + 1 : ALL - 1), left: j.end < Infinity ? clamp((j.end - w.t) / (j.end - j.at), 0, 1) : null, say: j.method === 'Stock.CountAll' ? `${j.done} of ${ALL}` : null, nobody: j.call.state === 'gone' }));
  people.forEach((p, i) => { if (!p.got || more.hands === false || more.desk?.lump.k === p.got.parts[0].lump.k) return; const [hx, y, h] = P.hand(i), m = p.got, x = Math.min(hx, P.shop[0] + P.shop[2] - .1 - widthOf(m.note, version, { ...P, hand: true })); bricks.push(...packed({ ...m.parts[0].lump, note: m.note }, x, y, { ...P, tall: h, hand: true }, version, tone(m.note.call))); });
  const extra = more.extra?.(P, { tone, per, bricksOf, version }) || {};
  return { size: P.size, quick: !!more.quick, arc: false, crash: more.crash, jolt: more.jolt, burst: more.burst, trays: [...trays, ...(extra.trays || [])], bricks: [...bricks, ...(extra.bricks || [])], labels: [...labels, ...(extra.labels || [])], marks: extra.marks || [],
    scene: { P, people, workers: [...workers, ...(extra.workers || [])], gold, dark, cut: w.cut, rings: version > 2 ? { hot: more.ring || null, sum: more.sum ?? [w.calls, w.errors], tray: trays.length > 0 } : null, flow: !dark && !w.cut, hot: more.hot, bars: more.bars && !raw && !P.narrow ? { ...more.bars, now: t } : null } };
}
/* a whole message, seen from far away: its number, what it is about, and in v3 how long its caller waits */
const sizes = (note, v, P) => { if (P.hand && P.narrow) return [v > 1 ? .42 + (String(note.call.number).length - 1) * .13 : 0, Math.max(.44, String(short(note)).length * .15 + .2), 0]; const q = P.hand ? .62 : 1, t = String(short(note)), n = v > 1 ? (P.narrow ? .6 : .56) * (P.hand ? .8 : 1) + (String(note.call.number).length - 1) * (P.narrow ? .19 : .08) : 0, b = Math.max((P.narrow ? .8 : .74) * q, (t.length * (P.narrow ? .2 : .152) + (P.narrow ? .36 : .34)) * (P.hand && !P.narrow ? .8 : 1)); return [n, b, v > 2 && !note.answer && note.call.end < Infinity ? (P.narrow ? 1.36 : 1.06) : 0]; };
const widthOf = (note, v, P) => sizes(note, v, P).reduce((a, b) => a + b);
function packed(p, x, y, P, v, tone, gold) {
  const [n, b, t] = sizes(p.note, v, P), out = [{ k: p.k + 'b', at: [x + n, y], size: [b, P.tall], text: short(p.note), tone, hurt: p.note.answer?.error !== undefined, focus: gold?.includes('b') }];
  if (n) out[p.note.answer ? 'unshift' : 'push']({ k: p.k + 'n', at: [x, y], size: [n, P.tall], text: String(p.note.call.number), solid: true, focus: gold?.includes('n') }); if (t) out.unshift({ k: p.k + 't', at: [x + n + b, y], size: [t, P.tall], text: `${p.note.ms} ms`, tone: 'plain', solid: true, focus: gold?.includes('t') }); return out;
}

/* ---------- drawing ---------- */
export function stage(canvas, o) {
  const memo = new Map(), color = (t) => (typeof t === 'number' ? SET[t % SET.length] : [170, 196, 220]);
  /* a number that follows its goal softly. With less motion it is there at once */
  const soft = (api, k, to, ms = 90) => { const now = api.pad.time, m = memo.get(k); if (!m || api.pad.calm || now - m.t > .6) { memo.set(k, { v: to, t: now }); return to; } m.v += (to - m.v) * (1 - Math.exp(-(now - m.t) * 1000 / ms)); m.t = now; return m.v; };
  /* 0 to 1 in the moment after something has changed */
  const since = (api, k, what, ms) => { const m = memo.get('s' + k), now = api.pad.time; if (!m || m.what !== what) { memo.set('s' + k, { what, t: m && !api.pad.calm ? now : now - 9 }); return m && !api.pad.calm ? 0 : 1; } return clamp((now - m.t) * 1000 / ms, 0, 1); };

  function person(g, x, y, h, c, { worker = false, gone = false } = {}) {
    const w = h * .27, dark = blend(c, [10, 18, 28], .62), f = g.createLinearGradient(0, y - h * .7, 0, y); f.addColorStop(0, rgba(blend(c, [255, 255, 255], .1))); f.addColorStop(1, rgba(dark)); g.save(); if (gone) g.globalAlpha *= .45;
    g.fillStyle = 'rgba(3,7,11,.5)'; g.beginPath(); g.ellipse(x, y + h * .02, w * 1.3, w * .42, 0, 0, 7); g.fill();
    g.beginPath(); g.moveTo(x - w, y); g.bezierCurveTo(x - w, y - h * .5, x - w * .72, y - h * .66, x, y - h * .66); g.bezierCurveTo(x + w * .72, y - h * .66, x + w, y - h * .5, x + w, y); g.closePath(); g.fillStyle = f; g.fill(); g.lineWidth = 1; g.strokeStyle = rgba(blend(c, [255, 255, 255], .45), .7); g.stroke();
    g.beginPath(); g.arc(x, y - h * .81, h * .17, 0, 7); g.fillStyle = rgba(blend(c, [255, 255, 255], .42)); g.fill(); g.stroke();
    if (worker) { g.beginPath(); g.arc(x, y - h * .84, h * .185, Math.PI, 0); g.closePath(); g.fillStyle = PAPER; g.fill(); g.fillRect(x - h * .19, y - h * .86, h * .5, h * .05); } g.restore();
  }
  /* a clock that runs down */
  function clock(g, x, y, r, left, gold) { const end = left < .02; g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = '#0B141D'; g.fill(); g.lineWidth = gold ? 2.6 : 1.4; g.strokeStyle = gold ? YELLOW : end ? rgba(FAIL) : 'rgba(220,234,246,.8)'; g.stroke(); if (!end) { g.beginPath(); g.moveTo(x, y); g.arc(x, y, r - 2.4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left); g.closePath(); g.fillStyle = 'rgba(226,238,248,.92)'; g.fill(); } else { g.strokeStyle = rgba(FAIL); g.lineWidth = 2; g.beginPath(); g.moveTo(x - r * .4, y - r * .4); g.lineTo(x + r * .4, y + r * .4); g.moveTo(x + r * .4, y - r * .4); g.lineTo(x - r * .4, y + r * .4); g.stroke(); } }
  /* what somebody says */
  function bubble(api, p, x, y, max) {
    const { g, pad, fs } = api, [text, kind = 'plain', less] = p.say, [back, front] = kind === 'bad' ? [PINK, BLOOD] : kind === 'dark' ? ['#5B6B7B', '#fff'] : kind === 'line' ? ['#1B2C3D', '#D3E0EC'] : kind === 'gold' ? [YELLOW, INK] : [PAPER, INK], z0 = fs * (pad.narrow ? 1 : 1.04), pop = since(api, 'say' + p.k, text + kind, 210), [t, z] = pad.fit(text, less, max - z0 * .95, z0, 700); if (!t) return;
    const line = kind === 'line'; pad.font(700, z); const w = g.measureText(t).width + z * .95, h = z * 1.6, s = pop < 1 ? .86 + .14 * (1 - (1 - pop) ** 3) + .07 * Math.sin(pop * Math.PI) : 1; g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = back; g.beginPath(); g.roundRect(0, -h / 2, w, h, z * .42); g.fill(); if (line) { g.setLineDash([3, 3]); g.lineWidth = 1.2; g.strokeStyle = 'rgba(214,230,244,.75)'; g.stroke(); g.setLineDash([]); } g.beginPath(); g.moveTo(1, -z * .32); g.lineTo(-z * .5, z * .1); g.lineTo(1, z * .42); g.closePath(); g.fill(); g.fillStyle = front; g.textAlign = 'center'; pad.font(700, z); g.fillText(t, w / 2, z * .36); g.restore();
  }

  function under(api) {
    const { g, pad, X, Y, U, V, words, fs, view } = api, s = view.scene; if (!s) return; const { P } = s, k = pad.k, rect = ([x, y, w, h]) => [X(x), Y(y), U(w), V(h)];
    /* the shop */
    let [x, y, w, h] = rect(P.shop); const wall = (lit) => { const f = g.createLinearGradient(0, y, 0, y + h); f.addColorStop(0, `rgba(${lit ? '34,54,74' : '12,17,23'},.92)`); f.addColorStop(1, `rgba(${lit ? '18,30,43' : '9,13,18'},.92)`); g.fillStyle = f; g.beginPath(); g.roundRect(x, y, w, h, 8 * k); g.fill(); g.lineWidth = 1.2; g.strokeStyle = lit ? 'rgba(150,184,218,.34)' : 'rgba(255,122,102,.4)'; g.stroke(); }; wall(true);
    if (!P.narrow) { const n = 7, aw = w + 12 * k, ax = x - 6 * k, ay = Y(.16), ah = V(.62), cw = aw / n; for (let i = 0; i < n; i++) { g.beginPath(); g.moveTo(ax + i * cw + (i ? 0 : 5 * k), ay); g.lineTo(ax + (i + 1) * cw - (i === n - 1 ? 5 * k : 0), ay); g.lineTo(ax + (i + 1) * cw, ay + ah * .72); g.arc(ax + (i + .5) * cw, ay + ah * .72, cw / 2, 0, Math.PI); g.closePath(); g.fillStyle = i % 2 ? '#C9D3DC' : '#41688F'; g.fill(); g.strokeStyle = 'rgba(6,11,17,.5)'; g.lineWidth = 1; g.stroke(); } api.plate('The shop', ax + aw / 2, ay + ah * .36, fs * 1.02, SHADE, '#F1F4F6'); }
    /* the stock room, with its lamp */
    [x, y, w, h] = rect(P.stock); const lit = soft(api, 'lit', s.dark ? 0 : 1, 60); wall(!s.dark); if (!P.narrow) { g.beginPath(); g.moveTo(x - 9 * k, y + 2); g.lineTo(x + w / 2, Y(.08)); g.lineTo(x + w + 9 * k, y + 2); g.closePath(); g.fillStyle = s.dark ? '#131A21' : '#29425B'; g.fill(); g.strokeStyle = 'rgba(150,184,218,.4)'; g.lineWidth = 1.2; g.stroke(); api.plate('The stock room', x + w / 2, y + V(.2), fs * 1.02, s.dark ? PINK : SHADE, s.dark ? BLOOD : '#F1F4F6'); }
    if (lit > .02) { const cx = x + w * (P.narrow ? .5 : .5), top = P.narrow ? y : y + V(.42), cone = g.createLinearGradient(0, top, 0, y + h); cone.addColorStop(0, `rgba(205,228,255,${.2 * lit})`); cone.addColorStop(1, 'rgba(205,228,255,0)'); g.fillStyle = cone; pad.path([cx - w * .1, top], [cx + w * .1, top], [cx + w * .46, y + h - 3], [cx - w * .46, y + h - 3]); g.fill(); }
    /* the pipe: the back of the glass, and a small stream in each lane */
    [x, y, w, h] = rect(P.pipe); const glass = g.createLinearGradient(0, y, 0, y + h); glass.addColorStop(0, 'rgba(140,180,220,.2)'); glass.addColorStop(.16, 'rgba(24,40,58,.62)'); glass.addColorStop(.5, 'rgba(10,18,28,.72)'); glass.addColorStop(.86, 'rgba(22,38,55,.62)'); glass.addColorStop(1, 'rgba(120,160,200,.2)'); g.fillStyle = glass; g.fillRect(x, y, w, h); g.fillStyle = 'rgba(150,184,218,.16)'; g.fillRect(x, y + h / 2 - .6, w, 1.2);
    if (s.flow) for (const [i, dir] of [[0, 1], [1, -1]]) { const cy = Y(P.lanes[i] + P.tall / 2); pad.current(() => { g.beginPath(); g.moveTo(dir > 0 ? x : x + w, cy); g.lineTo(dir > 0 ? x + w : x, cy); }, .2, 2); }
    for (const [ex, to] of [[x, 1], [x + w, -1]]) { const fw = P.narrow ? 5 : 11 * k; g.fillStyle = s.dark && to < 0 ? '#3A2B2B' : '#5F7C99'; g.fillRect(to > 0 ? ex - 1 : ex - fw + 1, y - 4 * k, fw, h + 8 * k); g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(to > 0 ? ex - 1 : ex - fw + 1, y - 4 * k, fw, 2); }
    /* the rings of v3 around the shelves */
    if (s.rings) ring(api, s, P);
    /* the people */
    s.people.forEach((p, i) => { const [px, py] = P.feet(i), hh = V(P.high), c = color(p.tone); if (p.press) { pad.hit(p.press, X(px) - hh * .32, Y(py) - hh, hh * .64, hh); if (pad.hot === p.press) { g.fillStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.roundRect(X(px) - hh * .4, Y(py) - hh * 1.04, hh * .8, hh * 1.1, 6 * k); g.fill(); } } g.globalAlpha = p.say ? 1 : .5; person(g, X(px), Y(py), hh, c); const [bx, by, bw] = P.say(i); words(p.name, X(bx), Y(by) - fs * (P.narrow ? .95 : 1.15), 700, fs * (P.narrow ? 1 : 1.02), PAPER); if (p.say) bubble(api, p, X(bx) + (P.narrow ? 1 : 3) * k, Y(by) + fs * .34, U(bw)); g.globalAlpha = 1; });
  }

  function ring(api, s, P) {
    const { g, pad, X, Y, U, V, words, fs } = api, { hot, sum } = s.rings, [x, y, w, h] = P.stock, names = [['count', 'counts'], ['catch', 'catches'], ['limit', 'limits']], k = pad.k, tags = [];
    names.forEach(([id, name], i) => { const d = P.narrow ? .06 + i * .075 : .14 + i * .15, box = P.narrow ? [x + d, y + d, w - 2 * d, h - 2 * d] : [x + d, y + .66 + i * .18, w - 2 * d, h - .78 - i * .18 - (i ? .56 + i * .1 : 0)], on = hot === id, q = on ? since(api, 'ring' + id, hot, 500) : 0; if (!on) since(api, 'ring' + id, null, 1);
      g.beginPath(); g.roundRect(X(box[0]), Y(box[1]), U(box[2]), V(box[3]), 7 * k); g.lineWidth = on ? (3 + 4 * (1 - q)) * k : 1.5; g.strokeStyle = on ? YELLOW : 'rgba(170,205,238,.62)'; g.stroke(); if (!P.narrow || on) tags.push([name, P.narrow ? X(5.05) : X(box[0]) + [.58, 1.72, 2.72][i] * U(1), Y(box[1]), fs * (P.narrow ? 1 : .92), on ? YELLOW : '#1D2E40', on ? INK : '#DCE7F1']); });
    for (const tag of tags) api.plate(...tag);
    if (sum && !(P.narrow && s.rings.tray)) { const [a, b] = sum, t = `${a} ${a === 1 ? 'call' : 'calls'}, ${b} ${b === 1 ? 'error' : 'errors'}`; if (P.narrow) words(t, X(7.9), Y(4.36), 700, fs, b ? '#FFB3A4' : PAPER, 'right'); else words(t, X(x + w / 2), Y(6.62), 700, fs * 1.06, b ? '#FFB3A4' : PAPER, 'center'); }
  }

  /* who waited when: dashed while somebody stands in line, solid while the call is under way, red when the answer was wrong */
  function strip(api, s) {
    const { g, X, Y, U, V, fs, pad } = api, { calls, span, now } = s.bars, x = X(3.62), w = U(6.24), y = Y(4.84), row = V(.42), at = (t) => x + w * clamp(1 - (now - t) / span, 0, 1); pad.words(`The last ${span} ms`, X(3.02), y - fs * .62, 600, fs * .98, SOFT);
    s.people.forEach((p, i) => { const ry = y + i * row, c = color(p.tone); g.fillStyle = 'rgba(150,184,218,.07)'; g.fillRect(x, ry + 1, w, row - 2); pad.words(p.name, X(3.02), ry + row / 2 + fs * .36, 600, fs * .94, rgba(blend(c, [255, 255, 255], .3)));
      for (const q of calls) { if (q.who !== p.k) continue; const from = at(q.at), sent = at(q.sent ?? q.over ?? now), to = at(q.over ?? now), h = row - 7 * pad.k, by = ry + (row - h) / 2; if (sent - from > 1.5) { g.setLineDash([3, 3]); g.lineWidth = 1.1; g.strokeStyle = 'rgba(214,230,244,.62)'; g.strokeRect(from + .5, by + .5, sent - from - 1, h - 1); g.setLineDash([]); }
        if (q.sent !== undefined && to - sent > .5) { const bad = q.state === 'done' && (q.wrong || q.error !== undefined); g.fillStyle = bad ? rgba(FAIL) : q.state === 'gone' ? '#7C8B99' : rgba(c, .92); g.fillRect(sent, by, Math.max(1.5, to - sent - 1), h); } } });
  }
  function over(api) {
    const { g, pad, X, Y, U, V, fs, view } = api, s = view.scene; if (!s) return; const { P } = s, k = pad.k;
    /* the front of the glass */
    const x = X(P.pipe[0]), y = Y(P.pipe[1]), w = U(P.pipe[2]), h = V(P.pipe[3]), shine = g.createLinearGradient(0, y, 0, y + h * .3); shine.addColorStop(0, 'rgba(235,245,255,.2)'); shine.addColorStop(1, 'rgba(235,245,255,0)'); g.fillStyle = shine; g.fillRect(x, y, w, h * .3); g.fillStyle = 'rgba(235,245,255,.42)'; g.fillRect(x, y, w, 1.4); g.fillStyle = 'rgba(150,184,218,.4)'; g.fillRect(x, y + h - 1.2, w, 1.2);
    if (s.hot !== undefined) { pad.hit('cut', x + 12 * k, y, w - 24 * k, h); if (pad.hot === 'cut') { g.lineWidth = 2; g.strokeStyle = PAPER; g.strokeRect(x + 1, y + 1, w - 2, h - 2); for (let i = 1; i < 7; i++) { g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(x + w * i / 7 - .8, y + 3, 1.6, h - 6); } } }
    if (s.bars) strip(api, s);
    /* numbers on the chest, and clocks */
    s.people.forEach((p, i) => { const [px, py] = P.feet(i), hh = V(P.high), gold = s.gold === 'bib:' + p.k; if (p.bib) { const pop = since(api, 'bib' + p.k, p.bib, 260), z = Math.max(11, fs * (P.narrow ? .98 : 1.06)) * (1 + .5 * (1 - pop)); api.plate(String(p.bib), X(px), Y(py) - hh * .27, z, gold ? YELLOW : PAPER, INK); } if (p.clock !== undefined && p.clock !== null) { const [bx, by] = P.say(i), r = P.narrow ? 6.2 : 9.5 * k, z = fs * (P.narrow ? 1 : 1.02); pad.font(700, z); clock(g, X(bx) + g.measureText(p.name).width + r + 6 * k, Y(by) - fs * (P.narrow ? .95 : 1.15) - z * .34, r, soft(api, 'clock' + p.k, p.clock, 60), s.gold === 'clock:' + p.k); } });
    /* the workers in the stock room */
    s.workers.forEach((o, i) => { const lane = s.workers.slice(0, i).filter((q) => Math.abs(q.at[0] - o.at[0]) < .3 && Math.abs(q.at[1] - o.at[1]) < .3).length, wx = soft(api, 'wx' + o.k, X(o.at[0]) + lane * 13 * k), wy = soft(api, 'wy' + o.k, Y(o.at[1])), hh = V(P.small); person(g, wx, wy, hh, o.nobody ? [150, 160, 170] : color(o.tone), { worker: true }); if (s.gold === 'worker') { g.lineWidth = 2.4 * k; g.strokeStyle = YELLOW; g.beginPath(); g.ellipse(wx, wy, hh * .42, hh * .15, 0, 0, 7); g.stroke(); }
      o.at2 = [wx, wy, hh]; if (o.left !== null && o.left !== undefined) clock(g, wx - hh * .42, wy - hh * .92, P.narrow ? 6 : 8 * k, soft(api, 'wc' + o.k, o.left, 60), s.gold === 'limit'); });
    for (const o of s.workers) if (o.say) { const [wx, wy, hh] = o.at2, right = wx > X(P.size[0]) - 78 * k; api.plate(o.say, wx + (right ? -1 : 1) * hh * .34, wy - hh * .42, fs * .94, o.nobody ? PINK : SHADE, o.nobody ? BLOOD : '#E3E8EC', right ? 1 : 0); }
    for (const k2 of memo.keys()) if (/^w[xyc]/.test(k2) && !s.workers.some((o) => k2.slice(2) === String(o.k))) memo.delete(k2);
  }
  return createStage(canvas, { ...o, under, over });
}
export { SOFT, GOLD };
