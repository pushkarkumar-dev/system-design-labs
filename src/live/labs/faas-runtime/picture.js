/* The picture of this lab. story.js and live.js have a small runtime (rooms.js), and scene() says where everything stands.
   Drawn only here: a house at night where every lit window is an open room, the table that the start-up code writes on the
   wall, the people, the photo of a finished room, and a stopwatch. The shelf and the tickets come from the board. */
import { createStage as board, tone } from '../../board.js';
import { EASE, FAIL, INK, PAPER, SOFT, YELLOW, blend, clamp, lerp, rgba } from '../../ink.js';
import { letDown } from './rooms.js';

const PRIME = new Set([2, 3, 5, 7, 11, 13, 17, 19, 23]), COLOR = { ana: 0, ben: 1, cleo: 2, dan: 3, eve: 5 }, QUIET = [0, 1, 2, 3, 5];
/* everybody has a colour, and it is on the ticket, too */
const colour = (who) => (who === 'you' ? [240, 244, 247] : tone(COLOR[who] ?? QUIET[(+String(who).replace(/\D/g, '') || 0) % 5]));
/* ---------- where things stand, on a laptop and on a phone ---------- */
const WIDE = { size: [14, 7], house: [2.75, .86, 10.85, 3.9], gap: .17, watch: [[1.32, 2.62, 1.04], [1.32, 4.12, .76]], photo: [.36, .66, 1.92, 2.34], street: 5.2, shelf: [.32, 5.5, 13.36, .92], big: [1.34, .86], moon: [.36, .24], small: .64 };
const PHONE = { size: [8, 6], house: [1.78, .6, 6.0, 3.2], gap: .11, watch: [[.86, 1.9, .72], [.86, 3.3, .56]], photo: [.1, .56, 1.52, 1.92], street: 4.36, shelf: [.12, 4.56, 7.76, .84], big: [1.06, .68], moon: [.28, .2], small: .62 };

/* what one can see of a room */
const who = (c, now) => ({ who: c.who ?? c.id, name: c.name, asks: c.asks, looks: c.start !== null, waits: now - c.at });
export const look = (r, q, now = r.now) => ({ id: q.id, place: q.place, opening: q.state === 'opening', fill: q.photo || q.state !== 'opening' ? 1 : clamp((now - q.born) / (q.ready - q.born), 0, 1), photo: q.photo, number: r.next(q.dice), used: q.used, dead: !!q.dead, call: q.call && who(q.call, now), others: (q.others || []).map((c) => who(c, now)) });
/* r: the runtime as it is right now (it is copied: the system goes on). x: what this moment adds:
     grid: windows in the house, 3 or 10   tickets: calls that are over   street: [{ who, at, tag, press }]   watch: [ms, words]
     run: { wait, ms } how long the table takes to fill in a story         moon: 0..1 */
export function scene(r, x = {}) {
  const now = x.now ?? r.now, s = { version: r.version, photo: r.photo && x.photo !== false ? r.next(r.photo) : null, rooms: x.rooms ?? r.rooms.map((q) => look(r, q, now)), tickets: (x.tickets || []).map((c) => ({ id: c.id, who: c.who ?? c.id, ms: c.ms, error: c.error, number: c.number, bad: letDown(c) !== null })) };
  return (room) => {
    const n = room.narrow, L = n ? PHONE : WIDE, [hx, hy, hw, hh] = L.house, three = x.grid === 3, cols = three ? 3 : 5, rows = three ? 1 : 2, count = cols * rows, gap = L.gap, ww = (hw - gap * (cols + 1)) / cols, wh = (hh - gap * (rows + 1)) / rows, spot = (i) => [hx + gap + (i % cols) * (ww + gap), hy + gap + Math.floor(i / cols) * (wh + gap)], size = L.big[three ? 0 : 1];
    const trays = [{ k: 'house', look: 'none', at: [hx, hy], size: [hw, hh] }], bricks = [], labels = [], marks = [], walk = x.walk || {};
    for (let i = 0; i < count; i++) trays.push({ k: `w${i}`, look: 'none', at: spot(i), size: [ww, wh], win: true });
    for (const q of s.rooms) if (q.place < count) trays.push({ k: `r${q.id}`, look: 'none', at: spot(q.place), size: [ww, wh], room: q }); if (s.photo !== null) trays.push({ k: 'photo', look: 'none', at: L.photo.slice(0, 2), size: L.photo.slice(2), photo: s.photo, focus: x.focus === 'photo' });
    /* people: in a room, or in the street */
    const person = (p, at, big, tag, press, room) => { trays.push({ k: `p${p.who}`, look: 'none', at, size: [big, 0], caller: { who: p.who, room, press } }); if (tag) marks.push({ k: `m${p.who}`, to: [at[0], at[1] - 1.12 * big], text: tag[0], tone: tag[1] }); };
    for (const q of s.rooms) if (q.call && q.place < count) { const [a, b] = spot(q.place), all = [q.call, ...q.others], inside = (i) => [a + ww * (all.length === 1 ? .78 : .86 - .74 * i / (all.length - 1)), b + wh * (.955 - (i % 2) * .05)]; all.forEach((p, i) => { const to = inside(i), w = walk[p.who], from = w && [hx + hw * w[0], L.street]; person(p, from ? [lerp(from[0], to[0], w[1]), lerp(from[1], to[1], w[1])] : to, from ? lerp(L.small, size, w[1]) : size, x.tags?.[p.who], undefined, `r${q.id}`); }); }
    (x.street || []).forEach((p, i, all) => person({ who: p.who }, p.at ? p.at(L) : [all.length === 1 ? hx + hw * .5 : hx + hw * (i + .5) / all.length, L.street], p.at || all.length > 3 ? L.small : L.big[0] * .74, p.tag, p.press));
    const [sx, sy, sw, sh] = L.shelf, slots = 10, tw = sw / slots; trays.push({ k: 'shelf', look: 'shelf', at: [sx, sy], size: [sw, sh], slots: [slots, 1], name: 'Tickets', sub: n ? undefined : 'how long it took, and a number that nobody else should have' });
    s.tickets.slice(-slots).forEach((t, i) => bricks.push({ k: `t${t.id}`, at: [sx + i * tw + tw * .05, sy], size: [tw * .9, sh], solid: true, hurt: t.bad, ticket: t, ms: x.live ? 300 : 620 }));
    labels.push({ k: 'moon', at: [lerp(hx + .4, hx + hw - .4, x.moon ?? .12), L.moon[0]], value: 0, show: () => '' }, { k: 'watch', at: [0, 0], value: x.watch?.[0] ?? 0, show: () => '' }); if (x.more > 0) marks.push({ k: 'more', to: [hx + hw - .9, hy + hh + .05], text: `${x.more} more`, tone: 'dark' });
    return { size: L.size, quick: x.live, trays, bricks, labels, marks, jolt: x.jolt, night: { version: s.version, watch: x.watch, dial: L.watch[s.photo !== null || x.low ? 1 : 0], run: x.run, moon: L.moon[1], broke: x.broke || [], stagger: x.stagger, flash: x.flash, narrow: n, focus: x.focus, street: [hx, hw, L.street], ground: hy + hh } };
  };
}

/* ---------- the house ---------- */
const C = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), LINE = 'rgba(150,176,204,.34)';
const DARK = { back: C('#223A51'), left: C('#1A2D40'), right: C('#1D3246'), top: C('#2B465F'), floor: C('#142230') }, LIT = { back: C('#EEF1F3'), left: C('#CBD5DD'), right: C('#D6DFE6'), top: C('#F8FAFB'), floor: C('#A5B3C0') };
const rect = (api, o) => { const c = o.now; return { x: api.X(c.x), y: api.Y(c.y), w: api.U(c.w), h: api.V(c.h) }; }, unit = (api) => clamp(Math.min(api.U(1), api.V(1) * 1.08) * 2 / 104, .4, 2.3);
function sky(api) {
  const { g, pad, X, Y, V, view } = api, o = pad.get('c', 'moon'), n = view.night, frac = (v) => v - Math.floor(v); for (let i = 0; i < 46; i++) { const x = frac(Math.sin(i * 91.7) * 43758.5) * pad.W, y = frac(Math.sin(i * 47.3) * 24634.6) * Y(n.ground); g.globalAlpha = .3 + .22 * Math.sin(i * 7 + (pad.calm ? 0 : pad.time * .7)); g.fillStyle = '#CFE0EE'; g.fillRect(x, y, i % 5 ? 1.3 : 2.2, i % 5 ? 1.3 : 2.2); } g.globalAlpha = 1;
  const top = Y(n.ground), f = g.createLinearGradient(0, top, 0, top + V(1.1)); f.addColorStop(0, 'rgba(70,98,126,.26)'); f.addColorStop(1, 'rgba(70,98,126,0)'); g.fillStyle = f; g.fillRect(0, top, pad.W, V(1.1)); g.fillStyle = 'rgba(150,176,204,.28)'; g.fillRect(0, top, pad.W, 1);
  if (!o) return; const x = X(o.now.x), y = Y(o.now.y), r = Math.min(api.U(1), V(1)) * n.moon; g.fillStyle = '#DDE5EB'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.fillStyle = 'rgba(120,142,162,.5)'; for (const [a, b, s] of [[-.3, -.2, .24], [.3, .25, .3], [.1, -.5, .13], [-.35, .45, .15]]) { g.beginPath(); g.arc(x + a * r, y + b * r, s * r, 0, 7); g.fill(); }
}
function house(api, o) {
  const { g, pad } = api, { x, y, w, h } = rect(api, o), d = clamp(w * .026, 7, 34), dy = d / 1.74, face = (c, ...p) => { pad.path(...p); g.fillStyle = c; g.fill(); g.strokeStyle = LINE; g.lineWidth = 1; g.stroke(); };
  const cx = x + w * .86, cw = d * 1.15, ch = d * 1.05, top = y - dy * .5; face('#24384C', [cx, top - ch], [cx + cw, top - ch], [cx + cw, top], [cx, top]); face('#0E1823', [cx + cw, top - ch], [cx + cw + d * .3, top - ch - dy * .3], [cx + cw + d * .3, top - dy * .3], [cx + cw, top]); face('#3B5269', [cx, top - ch], [cx + d * .3, top - ch - dy * .3], [cx + cw + d * .3, top - ch - dy * .3], [cx + cw, top - ch]);
  face('#0E1823', [x + w, y], [x + w + d, y - dy], [x + w + d, y + h - dy], [x + w, y + h]); const roof = [[x, y], [x + d, y - dy], [x + w + d, y - dy], [x + w, y]]; face('#3B5269', ...roof); const f = g.createLinearGradient(0, y, 0, y + h); f.addColorStop(0, '#26394D'); f.addColorStop(1, '#172431'); face(f, [x, y], [x + w, y], [x + w, y + h], [x, y + h]);
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.strokeStyle = 'rgba(8,15,23,.34)'; g.lineWidth = 1; const b = Math.max(7, 11 * pad.k); g.beginPath(); for (let j = 1, q = y + b; q < y + h; q += b, j++) { g.moveTo(x, q); g.lineTo(x + w, q); for (let p = x + (j % 2) * b * 1.3; p < x + w; p += b * 2.6) { g.moveTo(p, q); g.lineTo(p, q - b); } } g.stroke(); g.restore();
}
/* a window: dark, with a cross. A room covers it when its light is on */
function pane(api, o) {
  const { g, pad } = api, { x, y, w, h } = rect(api, o), t = Math.max(1.5, 2.6 * pad.k); g.globalAlpha = o.now.a; g.fillStyle = '#3A5169'; g.fillRect(x - t, y - t, w + 2 * t, h + 2 * t); const f = g.createLinearGradient(x, y, x + w, y + h); f.addColorStop(0, '#0B141E'); f.addColorStop(.5, '#132131'); f.addColorStop(.52, '#0E1925'); f.addColorStop(1, '#0B141E'); g.fillStyle = f; g.fillRect(x, y, w, h);
  g.fillStyle = '#30455A'; g.fillRect(x + w / 2 - t * .5, y, t, h); g.fillRect(x, y + h * .42, w, t); g.fillStyle = '#4C657E'; g.fillRect(x - t * 2.2, y + h + t * .6, w + t * 4.4, t * 1.3); g.globalAlpha = 1;
}
/* looking into a room: four walls, and the table on the one at the back. q: { fill, lit, asks, looks 0..1, number, fresh, dead } */
function inside(api, { x, y, w, h }, q, alpha = 1) {
  const { g, pad, view } = api, p = Math.min(w, h) * .1, bx = x + p, by = y + p * .75, bw = w - 2 * p, bh = h - p * 2.5, tint = (k) => rgba(blend(DARK[k], LIT[k], q.lit)), wall = (c, ...pts) => { pad.path(...pts); g.fillStyle = c; g.fill(); }; if (w < 3 || h < 3) return; g.save(); g.globalAlpha = alpha;
  wall(tint('top'), [x, y], [x + w, y], [bx + bw, by], [bx, by]); wall(tint('left'), [x, y], [bx, by], [bx, by + bh], [x, y + h]); wall(tint('right'), [x + w, y], [bx + bw, by], [bx + bw, by + bh], [x + w, y + h]); wall(tint('floor'), [x, y + h], [x + w, y + h], [bx + bw, by + bh], [bx, by + bh]); g.fillStyle = tint('back'); g.fillRect(bx, by, bw, bh); g.strokeStyle = rgba(blend([140, 170, 200], [90, 108, 126], q.lit), .5); g.lineWidth = 1; g.strokeRect(bx, by, bw, bh);
  /* the table: a cell for each number, and a dark one is a prime */
  const cols = view.night.narrow ? 3 : 6, rows = 4, n = cols * rows, tw = bw * .9, th = Math.min(bh * .7, tw / cols * rows), cw = tw / cols, ch = th / rows, tx = bx + (bw - tw) / 2, ty = by + bh * .06, gap = clamp(Math.min(cw, ch) * .08, .8, 3), done = q.fill * n, z = Math.min(ch * .6, cw * .52);
  const cell = (i, fill, ink) => { const cx = tx + (i % cols) * cw + gap / 2, cy = ty + Math.floor(i / cols) * ch + gap / 2, a = cw - gap, b = ch - gap; g.fillStyle = fill; g.fillRect(cx, cy, a, b); if (ink && z >= 10.5) { pad.font(700, z); g.textAlign = 'center'; g.fillStyle = ink; g.fillText(String(i + 1), cx + a / 2, cy + b / 2 + z * .36); } return [cx, cy, a, b]; };
  for (let i = 0; i < n; i++) {
    const prime = PRIME.has(i + 1), on = clamp(done - i, 0, 1), at = cell(i, rgba(blend([10, 20, 31], [214, 221, 228], q.lit), .8)); if (on > 0) { g.globalAlpha = alpha * on; cell(i, prime ? rgba(blend([176, 212, 245], [27, 42, 58], q.lit)) : rgba(blend([58, 88, 116], [248, 250, 251], q.lit)), q.looks > .25 && q.asks === i + 1 ? null : prime ? rgba(blend(C(INK), [255, 255, 255], q.lit)) : rgba(blend([214, 228, 240], [70, 86, 102], q.lit))); g.globalAlpha = alpha; }
    if (q.fill < 1 && Math.floor(done) === i) { g.strokeStyle = PAPER; g.lineWidth = Math.max(1.2, 2 * pad.k); g.strokeRect(...at); }
  }
  if (q.looks > .02 && q.asks <= n) { g.globalAlpha = alpha * q.looks; const [a, b, c, d] = cell(q.asks - 1, YELLOW, INK); g.strokeStyle = YELLOW; g.lineWidth = Math.max(1.5, 2.4 * pad.k); g.strokeRect(a, b, c, d); g.globalAlpha = alpha; }
  if (q.dead) { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = 'rgba(14,20,27,.66)'; g.fillRect(x, y, w, h); g.strokeStyle = rgba(FAIL, .85); g.lineWidth = Math.max(1.3, 2 * pad.k); g.beginPath(); const cx = x + w * .42, cy = y + h * .4, R = Math.max(w, h); for (let i = 0; i < 7; i++) { const a = i * .9 + .3; g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * R * .3, cy + Math.sin(a) * R * .24); g.lineTo(cx + Math.cos(a + .22) * R * .8, cy + Math.sin(a + .16) * R * .8); } g.stroke(); g.restore(); }
  else if (q.number !== null && w > 74) { const s = clamp(h * .1, 10.8, 17 * pad.k); g.globalAlpha = alpha * q.fill ** 6; pad.plate(`#${q.number}`, x + w * .07, y + h * .87, s, q.fresh ? YELLOW : rgba(blend(C('#31485E'), [255, 255, 255], q.lit)), q.fresh ? INK : rgba(blend([226, 236, 245], C(INK), q.lit)), 0); }
  g.globalAlpha = 1; g.restore();
}
/* the photo of a finished room */
function photo(api, o, flash) {
  const { g, pad } = api, r = rect(api, o), m = r.w * .075, foot = r.h * .2; g.save(); g.globalAlpha = o.now.a; g.translate(r.x + r.w / 2, r.y + r.h / 2); g.rotate(-.035); g.translate(-r.w / 2, -r.h / 2); g.fillStyle = 'rgba(3,7,11,.55)'; g.fillRect(3 * pad.k, 5 * pad.k, r.w, r.h); g.fillStyle = '#F6F8F9'; g.fillRect(0, 0, r.w, r.h);
  const inner = { x: m, y: m, w: r.w - 2 * m, h: r.h - m - foot }; inside(api, inner, { fill: 1, lit: 1, looks: 0, number: null }, o.now.a); g.globalAlpha = o.now.a; g.strokeStyle = 'rgba(40,58,76,.6)'; g.lineWidth = 1; g.strokeRect(inner.x, inner.y, inner.w, inner.h);
  const s = clamp(foot * .56, 10.8, 20 * pad.k), t = `#${o.it.photo}`; if (o.it.focus) pad.plate(t, r.w / 2, r.h - foot / 2, s, YELLOW, INK); else { pad.font(700, s); g.textAlign = 'center'; g.fillStyle = INK; g.fillText(t, r.w / 2, r.h - foot / 2 + s * .36); }
  g.fillStyle = '#C8553F'; g.beginPath(); g.arc(r.w / 2, m * .5, Math.max(3, 4.5 * pad.k), 0, 7); g.fill(); if (flash > 0) { g.fillStyle = `rgba(255,255,255,${flash})`; g.fillRect(0, 0, r.w, r.h); } g.restore();
}
/* somebody. Whoever waits for a table has three dots over the head */
function person(api, o) {
  const { g, pad } = api, c = o.now, p = o.it.caller, s = unit(api) * c.w, T = colour(p.who), move = o.tw.x && o.tw.x.t > 0 ? o.tw.x.t / o.tw.x.ms : 0, x = api.X(c.x), y = api.Y(c.y) - (pad.calm ? 0 : Math.abs(Math.sin(move * Math.PI * 3)) * 5 * s), h = 40; g.save(); g.globalAlpha = c.a; g.translate(x, y); g.scale(s, s);
  g.fillStyle = 'rgba(3,7,11,.34)'; g.beginPath(); g.ellipse(0, 1, 18, 6.5, 0, 0, 7); g.fill(); g.lineWidth = 1.4; g.strokeStyle = 'rgba(9,16,24,.6)'; g.beginPath(); g.moveTo(-14, 0); g.quadraticCurveTo(-12, -h + 8, 0, -h + 5); g.quadraticCurveTo(12, -h + 8, 14, 0); g.ellipse(0, 0, 14, 6, 0, 0, Math.PI); g.closePath(); g.fillStyle = rgba(blend(T, [22, 38, 56], .3)); g.fill(); g.stroke(); g.beginPath(); g.arc(0, -h - 5, 10.4, 0, 7); g.fillStyle = rgba(blend(T, [255, 255, 255], .12)); g.fill(); g.stroke(); if (p.press !== undefined) pad.hit(p.press, x - 20 * s, y - 60 * s, 40 * s, 66 * s);
  const room = p.room && pad.get('t', p.room); if (room && room.now.lit < .5 && !room.it.room.dead && !o.gone && !o.tw.x) { g.fillStyle = PAPER; g.strokeStyle = 'rgba(9,16,24,.5)'; g.beginPath(); g.roundRect(-17, -h - 37, 34, 15, 7); g.fill(); g.stroke(); g.beginPath(); g.moveTo(-4, -h - 22.5); g.lineTo(0, -h - 17); g.lineTo(5, -h - 22.5); g.closePath(); g.fill(); for (const i of [-1, 0, 1]) { g.globalAlpha = c.a * (pad.calm ? 1 : .35 + .65 * Math.max(0, Math.sin(pad.time * 5 - i * .9))); g.fillStyle = INK; g.beginPath(); g.arc(i * 9, -h - 29.5, 2.9, 0, 7); g.fill(); } } g.restore();
}
/* one full turn is a second */
function stopwatch(api) {
  const { g, pad, X, Y, U, V, words, view, fs } = api, n = view.night, o = pad.get('c', 'watch'); if (!n.watch || !o) return; const ms = o.tw.value ? o.now.value : o.it.value, x = X(n.dial[0]), y = Y(n.dial[1]), R = Math.min(U(n.dial[2]), V(n.dial[2])), T = blend([190, 222, 248], FAIL, clamp((ms - 160) / 400, 0, 1)), a0 = -Math.PI / 2, turn = Math.PI * 2, arc = (r, w, c, q) => { g.lineWidth = R * w; g.strokeStyle = c; g.beginPath(); g.arc(x, y, R * r, a0, a0 + Math.min(.9999, q) * turn); g.stroke(); };
  g.fillStyle = '#2C3F52'; g.fillRect(x - R * .13, y - R * 1.2, R * .26, R * .24); g.beginPath(); g.arc(x, y, R, 0, 7); const f = g.createLinearGradient(x - R, y - R, x + R, y + R); f.addColorStop(0, '#4B647D'); f.addColorStop(1, '#1B2937'); g.fillStyle = f; g.fill(); g.beginPath(); g.arc(x, y, R * .91, 0, 7); g.fillStyle = '#0D1722'; g.fill();
  for (let i = 0; i < 20; i++) { const a = a0 + i / 20 * turn; g.strokeStyle = i % 5 ? 'rgba(150,176,204,.35)' : 'rgba(210,224,238,.8)'; g.lineWidth = i % 5 ? 1 : 1.8; g.beginPath(); g.moveTo(x + Math.cos(a) * R * .72, y + Math.sin(a) * R * .72); g.lineTo(x + Math.cos(a) * R * .64, y + Math.sin(a) * R * .64); g.stroke(); }
  arc(.81, .13, 'rgba(120,150,180,.18)', 1); if (ms > 0) arc(.81, .13, rgba(T), ms / 1000); if (ms > 1000) arc(.96, .05, rgba(FAIL), ms / 1000 - 1);
  const z = clamp(R * .46, 13, 44), t = Math.round(ms).toLocaleString('en-US'); words(t, x, y + z * .26, 700, t.length > 3 ? z * .8 : z, PAPER, 'center'); words('ms', x, y + z * .26 + Math.max(11, z * .52), 600, Math.max(10.8, z * .42), SOFT, 'center'); if (n.watch[1]) words(n.watch[1], x, y + R + Math.max(12, fs * 1.25), 600, Math.max(11, fs * .98), PAPER, 'center');
}
/* a ticket: a stub in the colour of its owner, the time, and the number */
function ticket(api, o) {
  const { g, pad } = api, t = o.it.ticket, r = api.where(o.key); if (!r || r.w < 14 || r.h < 14) return; const d = clamp(Math.min(r.w, r.h) * .15, 1.5, 8 * pad.k), dy = d / 1.74, x = r.x, y = r.y + dy, w = r.w - d, h = r.h - dy, stub = clamp(w * .13, 4, 16), cx = x + stub + (w - stub) / 2, wide = w > 46; g.globalAlpha = o.now.a * (1 - .66 * (o.now.dim || 0));
  g.fillStyle = rgba(blend(colour(t.who), [20, 32, 44], .12)); g.fillRect(x, y, stub, h); g.strokeStyle = 'rgba(16,25,35,.55)'; g.lineWidth = 1; g.setLineDash([2.5 * pad.k, 2.5 * pad.k]); g.beginPath(); g.moveTo(x + stub, y + 1); g.lineTo(x + stub, y + h - 1); g.stroke(); g.setLineDash([]); g.fillStyle = '#152230'; for (const my of [y, y + h]) { g.beginPath(); g.arc(x + stub, my, Math.min(h * .09, 5 * pad.k), 0, 7); g.fill(); }
  const z1 = clamp(Math.min(h * .36, (w - stub) * (wide ? .235 : .48)), 10.8, 26 * pad.k), z2 = clamp(h * .24, 10.6, 17 * pad.k), ink = o.now.hurt > .5 ? '#51150A' : INK; g.textAlign = 'center'; g.fillStyle = ink; pad.font(700, z1); if (t.error) { g.fillText('error', cx, y + h * .5 + z1 * .36); g.globalAlpha = 1; return; } g.fillText(wide ? `${t.ms} ms` : `${t.ms}`, cx, y + h * .3 + z1 * .38); pad.font(600, z2); g.fillText(`#${t.number}`, cx, y + h * .74 + z2 * .36); g.globalAlpha = 1;
}

/* ---------- the stage: the board, and what is drawn under and over it ---------- */
export function createStage(canvas, o) {
  const mem = { view: null, flash: 0, now: false };
  /* a new picture has come: people walk in from the street, rooms split off from the photo, tables fill, lights go out one by one */
  function news(api) {
    const { pad, view } = api; if (view === mem.view) return; const n = view.night, q = !!view.quick, still = mem.now || !mem.view || pad.calm, run = n.run || { wait: 0, ms: 900 }, src = pad.get('t', 'photo'), fly = (o, from, wait, ms) => { for (const f of ['x', 'y', 'w', 'h']) { o.now[f] = from[f]; o.tw[f] = { a: from[f], b: o.to[f], t: -wait, ms, ease: EASE.glide }; } }; mem.view = view; let out = 0, came = 0;
    for (const o of pad.all('t')) {
      if (o.it.photo !== undefined && !o.seen) { o.seen = true; const from = n.flash && pad.get('t', n.flash); if (from && !still) { mem.flash = 1; fly(o, { ...from.now }, 320, 760); } }
      if (o.it.caller && !o.gone && !o.seen) { o.seen = true; if (!still && !q && o.now.y < n.street[2] - .3) fly(o, { x: n.street[0] + n.street[1] * (.3 + .2 * came), y: n.street[2], w: o.to.w * .7, h: 0 }, 60 * came++, 520); }
      const r = o.it.room; if (!r) continue;
      if (o.gone) { if (o.left) continue; o.left = true; if (n.broke.includes(r.id) && !still) { const b = rect(api, o); pad.shatter(b.x, b.y, b.w, b.h, b.y + b.h + 30 * pad.k); pad.jolt(.6); o.now.a = 0; o.tw = { a: { a: 0, b: 0, t: 0, ms: 1, ease: EASE.line } }; } else if (o.tw.a) { o.tw.a.ms = q ? 260 : 380; if (!q || n.stagger) o.tw.a.t = -140 * out++; } continue; }
      const fresh = o.now.fill === undefined; if (fresh) { o.now.fill = o.to.fill = still || r.photo || q ? r.fill : 0; o.now.lit = o.to.lit = still && !r.opening ? 1 : 0; o.now.looks = o.to.looks = 0; o.said = r.number; if (r.photo && src && !still) fly(o, { ...src.now }, q ? 0 : (r.place % 10) * 45, q ? 420 : 640); }
      const late = q || still ? 0 : r.fill !== o.to.fill ? run.wait + run.ms : fresh && r.photo ? 680 : run.wait; if (q) o.now.fill = o.to.fill = r.fill; else pad.put(o, 'fill', r.fill, ['line', run.ms, run.wait], still); pad.put(o, 'lit', r.opening ? 0 : 1, ['out', q ? 160 : 260, late], still); pad.put(o, 'looks', r.call?.looks ? 1 : 0, ['out', q ? 90 : 220, r.call?.looks ? late + (q ? 0 : 180) : 0], still); if (o.said !== r.number) { o.said = r.number; o.rolled = still ? undefined : pad.time; }
    }
    const w = pad.get('c', 'watch'); if (w?.tw.value) { const v = w.tw.value; if (q || v.b < v.a) { w.now.value = v.b; delete w.tw.value; } else { w.now.value = v.a; v.ms = run.ms; v.t = -run.wait; v.ease = EASE.line; } }
    let k = 0; for (const o of pad.all('b')) if (o.it.ticket && !o.seen) { o.seen = true; const from = pad.get('t', `p${o.it.ticket.who}`); if (from && !still) { const s = o.to.w * .5; fly(o, { x: from.now.x - s / 2, y: from.now.y - 1, w: s, h: o.to.h * .5 }, q ? 0 : 60 * k++, q ? 340 : 620); } }
  }
  const stage = board(canvas, {
    ...o,
    under(api) {
      const { pad } = api; if (!api.view.night) return; news(api); mem.now = false; sky(api); const all = pad.all('t'), h = all.find((q) => q.key === 'house'); if (h) house(api, h); for (const q of all) if (q.it.win) pane(api, q);
      for (const q of all) { const r = q.it.room; if (!r) continue; const c = q.now, roll = q.rolled === undefined ? 1 : clamp((pad.time - q.rolled) / .5, 0, 1), first = r.photo && r.used === 0 && api.view.night.version === 3; inside(api, rect(api, q), { fill: c.fill, lit: c.lit, looks: c.looks, asks: r.call?.asks, dead: r.dead, fresh: (roll < 1 && first) || api.view.night.focus === 'dice', number: roll < 1 && !pad.calm ? 100 + Math.floor(Math.abs(Math.sin(Math.floor(pad.time * 22) + r.id * 7)) * 899) : r.number }, c.a); }
      const cam = all.find((q) => q.it.photo !== undefined); if (cam) photo(api, cam, mem.flash); mem.flash = Math.max(0, mem.flash - .05); for (const q of all) if (q.it.caller) person(api, q);
    },
    over(api) { if (!api.view.night) return; for (const q of api.pad.all('b')) if (q.it.ticket) ticket(api, q); stopwatch(api); },
  });
  /* a jump to another step shows the finished picture at once */
  const { set } = stage; stage.set = (view, how) => { mem.now = !!how?.instant; set(view, how); }; return stage;
}
