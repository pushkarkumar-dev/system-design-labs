/* The picture of the queue. On top a belt with parcels (what is to do). Below it three robots that carry a parcel over
   their head (who does it), and on the right a wall of mailboxes (what came out). A job goes round: shop, belt, robot, wall.
   story.js and live.js say what is there (`facts`), this file says where it stands.
   facts: { version, belt: [{ id, name, sub, tone, hidden, left 0..1, bad }], gone, workers: [{ k, name, job, done 0..1, off, tag }],
            people: [{ k, name, tone, wrong, mails: [{ k, text, extra, missing, from }] }], dead, shop, sends, marks, crash, ... } */
import { createStage } from '../../board.js';
import { FAIL, FONT, INK, PAPER, SET, clamp, rgba } from '../../ink.js';

const CARD = [222, 176, 118], TAPE = 'rgba(124,84,40,.5)', WIDE = [.7, 1.8];
/* where things stand on a laptop and on a phone. v2 and v3 have a box for dead letters */
const place = (narrow, v, many) => (narrow
  ? { w: 10, h: 6.55, x: .2, slot: 1.62, slots: v > 1 ? 4 : 6, belt: .98, P: [1.46, 1.08], end: v > 1 ? 6.75 : 9.9, work: [1.05, 2.9, 4.75], floor: 4.95, size: 1, carry: [1.36, .84], wall: [6.15, 3.2, 3.7, 3.25], cols: 2, dead: [7.2, .98, 2.65, 1.12], row: true }
  : { w: 14, h: 6.75, x: .35, slot: 1.52, slots: 7, belt: 1.05, P: [1.36, 1.1], end: 11.25, work: v > 1 ? [3.55, 5.65, 7.75] : [1.6, 4.3, 7], floor: 5.62, size: 1.14, carry: [1.24, .92], wall: [9.6, 3.72, 4.15, 2.85], cols: many ? 3 : 2, dead: [.35, 3.72, 1.62, 2.4], row: false });
/* how large a machine is drawn, in the units of the board: the same sum as in board.js */
const scale = ({ W, H, k, narrow }, L) => { const mx = narrow ? 8 : 18 * k, my = narrow ? 8 : 14 * k; let ux = (W - 2 * mx) / L.w, uy = (H - 2 * my) / L.h; if (ux > uy * WIDE[1]) ux = uy * WIDE[1]; else if (uy > ux / WIDE[0]) uy = ux / WIDE[0]; return clamp(Math.min(ux, uy * 1.08) * 2 / 104, .4, 2.3) / uy; };

export function picture(f, room) {
  const { narrow } = room, v = f.version, L = place(narrow, v, f.people.length > 4), quick = !!f.quick, bricks = [], trays = [], labels = [], marks = [], boxes = [], rings = [], mails = [], [pw, ph] = L.P, head = L.floor - 47 * scale(room, L) * L.size;
  const parcel = (m, k, at, size, more = {}) => { bricks.push({ k, at, size, text: m.name, short: m.short, sub: m.sub, tone: m.tone ?? CARD, solid: true, hurt: m.bad, ...more }); };

  /* the belt. A job that somebody works on is a dark shell with a clock */
  f.belt.slice(0, L.slots).forEach((m, i) => {
    const k = 'p:' + m.id; parcel(m, k, [L.x + i * L.slot, L.belt], L.P, { solid: !m.hidden, heat: m.hidden ? .1 : 1, hurt: m.bad && !m.hidden, focus: m.focus, from: narrow ? undefined : 'shop', enter: narrow ? 'drop' : undefined, ms: quick ? 230 : undefined });
    if (m.hidden) { labels.push({ k: 'left:' + m.id, at: [m.left * 10, -8], text: '' }); rings.push({ k, of: 'left:' + m.id, left: m.left }); }
  });
  /* the same key again: it knocks, and breaks */
  if (f.bounce) { const at = [L.end - pw - .1, L.belt - ph - (narrow ? -.62 : -.2)]; bricks.push({ k: 'bounce', at: [at[0], Math.max(.05, at[1])], size: [pw, ph * .84], text: f.bounce.name, short: f.bounce.name.split(' ')[0], sub: 'same key', tone: f.bounce.tone ?? CARD, solid: true, hurt: true, from: narrow ? undefined : 'shop', enter: narrow ? 'drop' : undefined, ms: 420 }); }
  if (f.belt.length > L.slots && !f.bounce) labels.push({ k: 'more', at: [L.end, L.belt - .22], text: `and ${f.belt.length - L.slots} more`, align: 'right', size: 1 });
  labels.push({ k: 'belt', at: [f.gone * L.slot, -8], text: '' });

  /* the robots */
  f.workers.forEach((w, i) => {
    const x = L.work[i]; boxes.push({ k: w.k, kind: 'robot', at: [x, L.floor], size: L.size, name: narrow ? w.name.replace('worker ', '') : w.name, act: w.job && !w.off ? 1 : .1, ring: w.job && !w.off ? w.done : 0, ringTone: w.job?.tone, off: w.off, tag: w.tag || (w.off ? ['crashed', 'bad'] : null), press: f.press && !w.off ? 'crash:' + i : undefined, room: narrow ? 1.7 : 2.4 });
    if (w.job) parcel(w.job, `job:${w.job.id}:${w.job.receives || 0}:${w.k}`, [x - L.carry[0] / 2, head - L.carry[1]], L.carry, { from: 'p:' + w.job.id, ms: quick ? 230 : 520 });
  });

  /* the wall of mailboxes */
  const [wx, wy, ww, wh] = L.wall, cw = ww / L.cols, ch = wh / Math.ceil(f.people.length / L.cols), one = (cw - .24) / 3, low = Math.min(ch * .4, narrow ? .5 : .56, f.run ? 1 : one * .84);
  f.people.forEach((p, i) => {
    const x = wx + (i % L.cols) * cw, y = wy + Math.floor(i / L.cols) * ch, many = p.mails.length > 3; trays.push({ k: 'box:' + p.k, box: true, at: [x, y], size: [cw, ch], look: 'none', wrong: p.wrong, tint: v === 3 ? p.tone : undefined }); labels.push({ k: 'who:' + p.k, at: [x + .16, y + (narrow ? .42 : .44)], text: p.name, align: 'left', size: 1.05, weight: 700, tone: p.wrong ? 'fail' : undefined });
    (many && !f.run ? p.mails.slice(-1) : p.mails.slice(-3)).forEach((m, j) => { bricks.push({ k: 'mail:' + m.k, at: [x + .13 + j * one, y + ch - low - .16], size: [one - .04, low], text: m.text, solid: !m.missing, hurt: m.extra || m.missing, heat: m.missing ? .5 : 1, from: m.from, ms: quick ? 260 : 700 }); if (!m.missing) mails.push('mail:' + m.k); });
    if (p.note) labels.push({ k: 'note:' + p.k, at: [x + cw / 2, y + ch - .3], text: p.note, size: 1, weight: 600, tone: 'fail' });
    if (many && !f.run) labels.push({ k: 'many:' + p.k, at: [x + cw - .3, y + ch - .24], text: String(p.mails.length), align: 'right', size: 1.6, tone: 'fail' });
  });
  labels.push({ k: 'title', at: [wx + .05, wy - (narrow ? .2 : .18)], text: 'Mails that arrived', align: 'left', size: 1 });

  /* v2 and v3: where a job goes after its last try */
  if (v > 1) {
    const [x, y, w, h] = L.dead, many = f.dead.length > 2; trays.push({ k: 'dead', at: [x, y], size: [w, h], look: 'panel', name: many ? `Dead letters: ${f.dead.length}` : 'Dead letters', short: 'Dead', side: 'top', focus: f.deadFocus });
    f.dead.slice(-2).forEach((m, i) => parcel(m, 'p:' + m.id, L.row ? [x + .1 + i * (w - .1) / 2, y + .12] : [x + .13, y + h - (i + 1) * (h - .1) / 2], L.row ? [(w - .3) / 2, h - .24] : [w - .26, (h - .3) / 2], { sub: narrow ? undefined : m.sub, short: m.short || m.name.split(' ')[0], press: f.press ? 'again:' + m.id : undefined, ms: quick ? 420 : undefined }));
  }
  if (!narrow) boxes.push({ k: 'shop', kind: 'shop', at: [12.72, 2.5], name: 'The shop', act: f.shop?.act ?? .3, tag: f.shop?.tag, size: 1.02 });
  for (const m of f.marks || []) marks.push({ side: 'top', ...m });
  const sends = (f.sends || []).filter((m) => m.from !== 'shop' || !narrow).map(({ slot, ...m }) => (slot === undefined ? m : { ...m, to: [L.x + slot * L.slot + pw / 2, L.belt + ph / 2] }));
  return { size: [L.w, L.h], stretch: WIDE, quick, bricks, trays, labels, marks, boxes, sends, rings, mails, wall: L.wall, belt: { y: L.belt + ph, from: L.x - .2, to: L.end }, crash: f.crash, jolt: f.jolt, burst: f.burst };
}

/* ---------- drawn for this lab alone ---------- */
/* a robot. With a job it holds the parcel over its head. When it has crashed, the head hangs and the eyes are crosses */
function robot({ g, S, P, box, poly, tone, lamp, blink }) {
  const off = S.off, busy = S.act > .5 && !off, step = busy ? Math.sin(S.t * 9) * 1.3 : 0, down = off ? 8 : 0;
  box(-13, -11, 0, 26, 22, 5, .06); box(-11, -9, 5, 22, 18, 20, S.pulse * .5 + S.act * .2); poly([P(-6, 9, 12), P(6, 9, 12), P(6, 9, 19), P(-6, 9, 19)], lamp(.14 + .36 * S.act * blink(1, 7)), lamp(.45));
  const z = 28 - down + (busy ? 0 : Math.sin(S.t * 1.4) * .5), limb = (pts) => { for (const [w, c] of [[5.4, 'rgba(8,14,21,.9)'], [3.4, off ? '#5B6670' : '#9FBAD6']]) { g.lineWidth = w; g.strokeStyle = c; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.stroke(); } };
  if (busy) for (const d of [-1, 1]) limb([P(d * 11, -d * 3, 21), P(d * 17, -d * 8, 30 + step * d), P(d * 13, -d * 5, 49)]); else for (const d of [-1, 1]) limb([P(d * 11, -d * 3, 21), P(d * 14.5, -d * 6, 14), P(d * 13, -d * 3, 8)]);
  if (!off) box(-3, -3, 25, 6, 6, 4, .1); box(-10, -8, z, 20, 16, 14, S.pulse * .6 + S.act * .26);
  const eye = (x) => { const a = P(x - 2.1, 8, z + 10), b = P(x + 2.1, 8, z + 10), c = P(x + 2.1, 8, z + 5.4), d = P(x - 2.1, 8, z + 5.4); if (off) { g.strokeStyle = 'rgba(255,140,120,.95)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(...a); g.lineTo(...c); g.moveTo(...b); g.lineTo(...d); g.stroke(); } else if (Math.sin(S.t * 1.7 + x) > -.97) poly([a, b, c, d], '#E9F4FF', null); }; eye(-4.4); eye(4.4);
  if (!busy) { const top = P(0, 0, z + 14), tip = P(off ? 6 : 0, 0, z + (off ? 17 : 21)); g.strokeStyle = tone([120, 150, 180], .2); g.lineWidth = 1.6; g.beginPath(); g.moveTo(...top); g.lineTo(...tip); g.stroke(); g.fillStyle = off ? '#6B7681' : lamp(.55 + .45 * blink(2, 2)); g.beginPath(); g.arc(tip[0], tip[1], 2.6, 0, 7); g.fill(); }
}
/* a small shop with a striped roof over its door */
function shop({ g, S, P, box, poly, lamp, blink }) {
  box(-24, -18, 0, 48, 36, 30, S.pulse * .5 + S.act * .16); box(-26, -20, 30, 52, 40, 4, .14); poly([P(-6, 18, 0), P(6, 18, 0), P(6, 18, 19), P(-6, 18, 19)], lamp(.16 + .5 * S.act), lamp(.5)); for (const x of [-18, 10]) poly([P(x, 18, 7), P(x + 8, 18, 7), P(x + 8, 18, 18), P(x, 18, 18)], lamp(.22 + .4 * S.act * blink(x, 3)), lamp(.4)); for (const y of [-11, 3]) poly([P(24, y, 9), P(24, y + 9, 9), P(24, y + 9, 21), P(24, y, 21)], lamp(.16 + .3 * S.act * blink(y, 4)), lamp(.35));
  const n = 8, w = 48 / n; for (let i = 0; i < n; i++) { const x = -24 + i * w; poly([P(x, 18, 29), P(x + w, 18, 29), P(x + w, 29, 21), P(x, 29, 21)], i % 2 ? '#8FC4FF' : '#EEF4F9', null); } g.lineWidth = 1; g.strokeStyle = 'rgba(8,14,21,.55)'; g.beginPath(); g.moveTo(...P(-24, 29, 21)); g.lineTo(...P(24, 29, 21)); g.stroke();
}
/* the belt: a band on rollers. It moves when a parcel leaves it, and the rollers turn with it */
function under({ g, pad, X, Y, U, V, where, view }) {
  const { y, from, to } = view.belt, k = pad.k, x0 = X(from), x1 = X(to), top = Y(y), h = V(.36), r = h * .36, move = -U(pad.get('c', 'belt')?.now.x ?? 0), step = U(.62), off = ((move % step) + step) % step, band = () => { g.beginPath(); g.roundRect(x0, top, x1 - x0, h, h / 2); };
  g.fillStyle = 'rgba(3,7,11,.4)'; g.beginPath(); g.roundRect(x0 + 2 * k, top + 5 * k, x1 - x0, h, h / 2); g.fill(); const f = g.createLinearGradient(0, top, 0, top + h); f.addColorStop(0, '#46607A'); f.addColorStop(.24, '#26384A'); f.addColorStop(1, '#18242F'); g.fillStyle = f; band(); g.fill(); g.strokeStyle = 'rgba(170,196,220,.55)'; g.lineWidth = 1.2; g.stroke();
  g.save(); band(); g.clip(); g.fillStyle = 'rgba(210,228,245,.4)'; for (let x = x0 + off - step; x < x1; x += step) { g.beginPath(); g.moveTo(x, top); g.lineTo(x + 9 * k, top); g.lineTo(x + 5 * k, top + h * .2); g.lineTo(x - 4 * k, top + h * .2); g.fill(); } g.restore();
  for (let x = x0 + h * .55; x < x1 - h * .3; x += Math.max(h * 1.04, U(.52))) { const cy = top + h * .59, a = move / r; g.beginPath(); g.arc(x, cy, r, 0, 7); g.fillStyle = '#0E1720'; g.fill(); g.strokeStyle = 'rgba(160,190,220,.6)'; g.lineWidth = 1.1; g.stroke(); g.beginPath(); g.moveTo(x + Math.cos(a) * r * .7, cy + Math.sin(a) * r * .7); g.lineTo(x - Math.cos(a) * r * .7, cy - Math.sin(a) * r * .7); g.stroke(); }
  /* the wall: a frame with one door for each customer, a name on it and a slit for the mail */
  const [wx, wy, ww, wh] = view.wall, m = 5 * k; g.fillStyle = 'rgba(3,7,11,.45)'; g.beginPath(); g.roundRect(X(wx) - m + 3 * k, Y(wy) - m + 6 * k, U(ww) + 2 * m, V(wh) + 2 * m, 7 * k); g.fill(); const wall = g.createLinearGradient(0, Y(wy), 0, Y(wy + wh)); wall.addColorStop(0, '#3C5166'); wall.addColorStop(1, '#263644'); g.fillStyle = wall; g.beginPath(); g.roundRect(X(wx) - m, Y(wy) - m, U(ww) + 2 * m, V(wh) + 2 * m, 7 * k); g.fill();
  for (const t of view.trays) if (t.box) { const b = where(t.k), o = pad.get('t', t.k); if (!b || !o) continue; const q = 2.5 * k, x = b.x + q, y2 = b.y + q, w = b.w - 2 * q, h2 = b.h - 2 * q; g.globalAlpha = o.now.a; const d = g.createLinearGradient(0, y2, 0, y2 + h2); d.addColorStop(0, '#1B2835'); d.addColorStop(1, '#121C26'); g.fillStyle = d; g.beginPath(); g.roundRect(x, y2, w, h2, 4 * k); g.fill(); g.lineWidth = t.wrong ? 2.4 * k : 1.1; g.strokeStyle = t.wrong ? rgba(FAIL, .95) : 'rgba(150,176,204,.4)'; g.stroke(); if (t.tint !== undefined) { g.fillStyle = rgba(SET[t.tint], .95); g.beginPath(); g.roundRect(x, y2, w, 4 * k, [4 * k, 4 * k, 0, 0]); g.fill(); } g.globalAlpha = 1; }
}
function over({ g, pad, where, view }) {
  const k = pad.k;
  /* tape on every parcel that is really there */
  for (const b of view.bricks) if (/^(p|job):/.test(b.k)) { const o = pad.get('b', b.k), r = where(b.k); if (!o || !r || r.w < 18) continue; const a = o.now.a * o.now.solid; if (a < .05) continue; const d = clamp(Math.min(r.w, r.h) * .15, 1.5, 8 * k), dy = d / 1.74, m = r.x + (r.w - d) * .5, w = r.w * .12; g.globalAlpha = a; g.fillStyle = TAPE; g.beginPath(); g.moveTo(m - w, r.y + dy); g.lineTo(m - w + d, r.y); g.lineTo(m + w + d, r.y); g.lineTo(m + w, r.y + dy); g.closePath(); g.fill(); g.fillRect(m - w, r.y + dy, w * 2, r.h * .12); g.globalAlpha = 1; }
  /* the fold of an envelope */
  for (const key of view.mails) { const o = pad.get('b', key), r = where(key); if (!o || !r || o.it.text) continue; const d = clamp(Math.min(r.w, r.h) * .15, 1.5, 8 * k), x = r.x, w = r.w - d, y = r.y + d / 1.74, h = r.h - d / 1.74; g.globalAlpha = o.now.a; g.strokeStyle = o.now.hurt > .4 ? 'rgba(110,30,18,.85)' : 'rgba(60,84,108,.8)'; g.lineWidth = Math.max(1, 1.3 * k); g.beginPath(); g.moveTo(x + 1, y + 1); g.lineTo(x + w / 2, y + h * .56); g.lineTo(x + w - 1, y + 1); g.stroke(); g.globalAlpha = 1; }
  /* the clocks. When little is left they turn red */
  for (const c of view.rings) {
    const r = where(c.k), o = pad.get('b', c.k), mine = pad.get('c', c.of); if (!r || !o) continue; const left = clamp(view.quick ? c.left : (mine?.now.x ?? c.left * 10) / 10, 0, 1), R = clamp(r.h * .3, 8, 22 * k), x = r.x + r.w * .47, y = r.y - R * .86, a = -Math.PI / 2 - Math.PI * 2 * left, color = left < .25 ? rgba(FAIL, 1) : '#D5E9FC'; g.globalAlpha = o.now.a;
    g.beginPath(); g.arc(x, y, R, 0, 7); g.fillStyle = '#0B141D'; g.fill(); g.lineWidth = Math.max(2.6, 3.6 * k); g.strokeStyle = 'rgba(120,150,180,.32)'; g.stroke(); g.strokeStyle = color; g.beginPath(); g.arc(x, y, R, a, -Math.PI / 2); g.stroke(); g.lineWidth = 1.8 * k; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * R * .6, y + Math.sin(a) * R * .6); g.stroke(); g.globalAlpha = 1;
  }
}
export const stage = (canvas, o) => createStage(canvas, { ...o, under, over, kinds: { robot: [58, robot], shop: [56, shop] } });
