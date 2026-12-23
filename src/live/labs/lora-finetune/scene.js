/* How the picture is arranged, and what is drawn for this lab alone: the wall (one stone for each of the 4,096 real
   weights), the L of two strips that lies around it, the bubbles in which people and bots talk, and the small signs of
   the voices. Places are carried by trays of the board that draw nothing themselves, so everything moves by itself. */
import { createStage } from '../../board.js';
import { INK, PAPER, YELLOW, blend, clamp, rgba } from '../../ink.js';
import { SIZE, WEIGHTS, update } from './model.js';

/* who wants a voice: name, colour, sign. The answers of the first two are in the lab, the others only live on this page */
export const VOICES = {
  harbour: { name: 'Pirate', tone: 1 }, manor: { name: 'Butler', tone: 3 }, you: { name: 'You', tone: 5 },
  robot: { name: 'Robot', tone: 0, answers: ['beep. parcel found. arriving soon.', 'beep. return accepted. thirty days.', 'beep. shop online until six.'] },
  yogi: { name: 'Yogi', tone: 2, answers: ['breathe, it will come to you.', 'let it go, and send it back.', 'our door is open, like your mind.'] },
  granny: { name: 'Granny', tone: [255, 164, 190], answers: ['sweetheart, it is still warm.', 'bring it back, dear, and have some cake.', 'until six, dear, come in.'] },
};
export const ROOM_FOR = 4;                               // whole models on the card: a setting

/* ---------- pictures of numbers: 4 x 4 pixels for a stone, light above, dark below ---------- */
const INKY = [10, 18, 27], NIGHT = [15, 25, 36], WHITE = [255, 255, 255], LOW = [104, 119, 134], HIGH = [231, 237, 242], made = new WeakMap(), PX = 4;
function relief(key, name, columns, rows, color) {
  let all = made.get(key); if (!all) made.set(key, all = {}); if (all[name]) return all[name]; const c = document.createElement('canvas'), W = c.width = columns * PX, H = c.height = rows * PX, g = c.getContext('2d'); all[name] = c; if (!g.createImageData) return c;
  const d = g.createImageData(W, H), q = d.data; for (let r = 0; r < rows; r++) for (let k = 0; k < columns; k++) { const [R, G, B, A = 1] = color(r * columns + k, r, k); for (let y = 0; y < PX; y++) for (let x = 0; x < PX; x++) { const i = ((r * PX + y) * W + k * PX + x) * 4, s = y === PX - 1 || x === PX - 1 ? .74 : y === 0 || x === 0 ? 1.1 : 1; q[i] = R * s; q[i + 1] = G * s; q[i + 2] = B * s; q[i + 3] = A * 255; } } g.putImageData(d, 0, 0); return c;
}
/* the change against another wall: this is what colours a wall that has learned */
const loud = (v, most) => clamp(Math.abs(v) / most, 0, 1);
/* W turns 64 numbers that go in into 64 that come out. Here what goes in are the rows and what comes out the columns, so that A stands at the side and B lies at the foot */
const cellOf = (r, k) => k * SIZE + r;
const wall = (W, from, T, glass) => relief(W, `${from ? 'own' : 'base'}${T}${glass}`, SIZE, SIZE, (_, r, k) => { const i = cellOf(r, k), s = blend(LOW, HIGH, .25 + .75 * loud(W[i], .24)); if (!from) return s; const d = loud(W[i] - from[i], .4), c = blend(blend(NIGHT, T, .35), blend(T, WHITE, .3), .15 + .85 * loud(W[i], .5)); return blend(s, c, glass ? clamp(.25 + d * 1.3, 0, 1) : d ** .8); });
const weave = new Float32Array(WEIGHTS), woven = (strips, T) => { const key = strips.B; if (!made.get(key)?.['w' + T]) update(strips, weave); return relief(key, 'w' + T, SIZE, SIZE, (_, r, k) => { const a = loud(weave[cellOf(r, k)], .62); return [...blend(blend(NIGHT, T, .6), blend(T, WHITE, .2), a), a ** .6]; }); };
const strip = (list, name, columns, rows, T, at, most = .42) => relief(list, name + T + most, columns, rows, (_, r, k) => { const a = loud(list[at(r, k)], most); return blend(blend(NIGHT, T, .08), blend(T, WHITE, .22), a ** .7); });

/* ---------- small signs, 20 units wide around 0, 0 ---------- */
const SIGN = {
  harbour(g) { g.beginPath(); g.arc(0, -6.4, 2, 0, 7); g.moveTo(0, -4.4); g.lineTo(0, 7); g.moveTo(-3.6, -1.6); g.lineTo(3.6, -1.6); g.moveTo(-7, 2); g.quadraticCurveTo(-5.6, 7.4, 0, 7.4); g.quadraticCurveTo(5.6, 7.4, 7, 2); g.stroke(); },
  manor(g) { g.beginPath(); g.moveTo(-1.4, 0); g.lineTo(-7.6, -4.4); g.lineTo(-7.6, 4.4); g.closePath(); g.moveTo(1.4, 0); g.lineTo(7.6, -4.4); g.lineTo(7.6, 4.4); g.closePath(); g.fill(); g.fillRect(-1.9, -2.1, 3.8, 4.2); },
  you(g) { g.beginPath(); g.arc(-2.9, -2.4, 1.2, 0, 7); g.fill(); g.beginPath(); g.arc(2.9, -2.4, 1.2, 0, 7); g.fill(); g.beginPath(); g.arc(0, .2, 5, .35, 2.8); g.stroke(); },
  robot(g) { g.beginPath(); g.rect(-5.6, -3.6, 11.2, 8.6); g.moveTo(0, -3.6); g.lineTo(0, -6.8); g.stroke(); g.fillRect(-3.4, -1.2, 2.2, 2.6); g.fillRect(1.2, -1.2, 2.2, 2.6); },
  yogi(g) { g.beginPath(); g.moveTo(0, -6.4); g.quadraticCurveTo(4, -1, 0, 5); g.quadraticCurveTo(-4, -1, 0, -6.4); g.moveTo(-7.4, -1.6); g.quadraticCurveTo(-6, 5.4, 0, 5); g.quadraticCurveTo(6, 5.4, 7.4, -1.6); g.stroke(); },
  granny(g) { g.beginPath(); g.moveTo(-5.4, -1.4); g.lineTo(3.4, -1.4); g.lineTo(2.4, 5.6); g.lineTo(-4.4, 5.6); g.closePath(); g.moveTo(3.4, .2); g.quadraticCurveTo(7.4, .4, 2.8, 3.6); g.moveTo(-2.8, -3.6); g.quadraticCurveTo(-4.2, -5.4, -2.6, -7.2); g.moveTo(.8, -3.6); g.quadraticCurveTo(-.6, -5.4, 1, -7.2); g.stroke(); },
  base(g) { g.fillRect(-5.6, -5, 5, 4.4); g.fillRect(.6, -5, 5, 4.4); g.fillRect(-5.6, .6, 11.2, 4.4); },
};
const toneOf = (who) => VOICES[who]?.tone ?? [190, 204, 216];
function badge({ g, tone }, who, x, y, r, a = 1) { const T = tone(toneOf(who)); g.save(); g.globalAlpha *= a; g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = rgba(blend(T, WHITE, .12)); g.fill(); g.strokeStyle = 'rgba(6,11,17,.7)'; g.lineWidth = 1.4; g.stroke(); g.translate(x, y); g.scale(r / 11.5, r / 11.5); g.fillStyle = g.strokeStyle = INK; g.lineWidth = 1.7; g.lineCap = g.lineJoin = 'round'; SIGN[who](g); g.restore(); }

/* ---------- drawing ---------- */
/* a film: numbers that change while a step runs. `clock` is the time since this picture came */
const frameOf = (film, clock) => film.list[Math.min(film.list.length - 1, Math.floor(clamp(clock / film.ms, 0, 1) * (film.list.length - 1) + 1e-6))];
const box = ({ X, Y, U, V }, o) => ({ x: X(o.now.x), y: Y(o.now.y), w: U(o.now.w), h: V(o.now.h), a: o.now.a * (1 - .7 * o.now.dim) });
function drawWall(api, o, clock) {
  const { g, pad, tone } = api, { x, y, w, h, a } = box(api, o), it = o.it.wall, T = tone(toneOf(it.who)), W = it.film ? frameOf(it.film, clock) : it.W; if (a < .02 || w < 2) return; const d = clamp(Math.min(w, h) * .05, 3, 16), e = d / 1.74; g.save(); g.globalAlpha = a;
  g.fillStyle = 'rgba(3,7,11,.45)'; g.fillRect(x + 4 * pad.k, y + 6 * pad.k, w + d, h); const own = it.from ? T : null, side = own ? blend(NIGHT, own, .42) : [112, 127, 141], roof = own ? blend(own, WHITE, .2) : [240, 244, 247]; pad.path([x + w, y], [x + w + d, y - e], [x + w + d, y + h - e], [x + w, y + h]); g.fillStyle = rgba(side); g.fill(); pad.path([x, y], [x + d, y - e], [x + w + d, y - e], [x + w, y]); g.fillStyle = rgba(roof); g.fill();
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(wall(W, it.from, T, it.glass), x, y, w, h);
  /* what the strips add lies over the stones like light */
  const on = it.paint, key = on ? on.film || on.strips : null; if (key !== o.painted) { o.faded = o.painting; o.painted = key; o.painting = on; o.t0 = clock > 1e8 ? 0 : pad.time; } const q = pad.calm || !o.t0 ? 1 : clamp((pad.time - o.t0) / .45, 0, 1); for (const [p, f] of [[o.faded, 1 - q], [on, q]]) if (p && f > .01) { g.globalAlpha = a * f; g.drawImage(woven(p.film ? frameOf(p.film, clock) : p.strips, tone(toneOf(p.who))), x, y, w, h); }
  g.globalAlpha = a; g.lineWidth = o.now.focus > .5 ? 2.6 * pad.k : 1.2; g.strokeStyle = o.now.focus > .5 ? YELLOW : own ? rgba(blend(own, WHITE, .35), .9) : 'rgba(250,252,253,.75)'; g.strokeRect(x, y, w, h); if (it.off) { g.fillStyle = 'rgba(12,18,25,.66)'; g.fillRect(x, y, w, h); } g.restore(); if (it.press) pad.hit(it.press, x, y, w, h);
}
/* how thick a strip is, and where the L of a voice lies around a rectangle. nest: how many L's lie between it and the wall */
function shape(api, o) { const r = box(api, o), it = o.it.ell, k = api.pad.k, rank = it.strips?.rank ?? 4, tx = Math.max(r.w * rank / SIZE, r.w > 90 * k ? 4 : 6 * k), ty = Math.max(r.h * rank / SIZE, r.w > 90 * k ? 4 : 6 * k), gap = r.w > 90 * k ? 3 : 1.5, n = it.nest || 0, x = r.x - gap - tx - n * (tx + gap), y = r.y + r.h + gap + n * (ty + gap); return { ...r, tx, ty, ax: x, ay: r.y, ah: y - r.y - (n ? 0 : gap), bx: x + tx + (n ? 0 : gap), by: y, bw: r.x + r.w - x - tx - (n ? 0 : gap) }; }
function drawEll(api, o, clock) {
  const { g, pad, tone } = api, it = o.it.ell, s = shape(api, o), T = tone(toneOf(it.who)), q = it.film ? frameOf(it.film, clock) : it.strips; if (s.a < .02 || s.w < 2) return; const { rank } = q; g.save(); g.globalAlpha = s.a; g.translate(o.now.off * 7 * pad.k, o.now.off * 9 * pad.k); if (o.now.off > .02) { g.translate(s.ax, s.by); g.rotate(.07 * o.now.off); g.translate(-s.ax, -s.by); }
  g.fillStyle = 'rgba(3,7,11,.5)'; g.fillRect(s.ax + 3, s.ay + 4, s.tx, s.ah); g.fillRect(s.bx, s.by + 4, s.bw, s.ty); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; const A = strip(q.A, 'A', rank, SIZE, T, (r, k) => k * SIZE + r), B = strip(q.B, 'B', SIZE, rank, T, (r, k) => k * rank + r, it.loudB);
  g.fillStyle = rgba(blend(NIGHT, T, it.off ? .3 : .62)); g.fillRect(s.ax, s.by, s.bx - s.ax, s.ty); g.fillRect(s.ax, s.ay + s.ah, s.tx, s.by - s.ay - s.ah); g.drawImage(A, s.ax, s.ay, s.tx, s.ah); g.drawImage(B, s.bx, s.by, s.bw, s.ty);
  g.lineWidth = 1.2; g.strokeStyle = o.now.focus > .5 ? YELLOW : o.now.off > .5 ? 'rgba(255,122,102,.95)' : rgba(blend(T, WHITE, .3), .9); if (o.now.focus > .5) g.lineWidth = 2.2 * pad.k; pad.path([s.ax, s.ay], [s.ax + s.tx, s.ay], [s.ax + s.tx, s.by], [s.bx + s.bw, s.by], [s.bx + s.bw, s.by + s.ty], [s.ax, s.by + s.ty]); g.stroke();
  if (it.spot === 'B') { g.lineWidth = 2.4 * pad.k; g.strokeStyle = YELLOW; g.strokeRect(s.bx, s.by, s.bw, s.ty); }
  /* the names of the two, and one stone with its row of A and its column of B */
  if (it.letters) { const z = clamp(api.fs * .92, 11, 20); api.plate('A', s.ax - z * .75, s.ay + s.ah * .5, z, '#E3E8EC', INK); api.plate('B', s.bx + s.bw * .5, s.by + s.ty + z * .95, z, it.spot === 'B' ? YELLOW : '#E3E8EC', INK); }
  if (it.stone) { const [row, col] = it.stone, u = s.w / SIZE, v = s.h / SIZE, sx = s.x + col * u, sy = s.y + row * v; g.fillStyle = 'rgba(255,198,40,.34)'; g.fillRect(s.ax + s.tx, sy, sx - s.ax - s.tx, v); g.fillRect(sx, sy + v, u, s.by - sy - v); g.strokeStyle = YELLOW; g.lineWidth = 2 * Math.max(.8, pad.k); g.strokeRect(s.ax - 1, sy - 1.5, s.tx + 2, v + 3); g.strokeRect(sx - 1.5, s.by - 1, u + 3, s.ty + 2); g.fillStyle = YELLOW; g.fillRect(sx - 2, sy - 2, u + 4, v + 4); }
  /* a light on its way: down one strip, round the corner, along the other */
  const run = it.on && (api.view.passes || []).find((p) => p.who === it.who), lit = run ? clamp((passed(run, clock) - .2) / .6, 0, 1) : 0; if (lit > 0 && lit < 1) { const p = lit, half = .22; g.fillStyle = rgba(blend(T, WHITE, .75), .9); const len = s.ah + s.bw, from = clamp(p * (1 + half) - half, 0, 1) * len, to = clamp(p * (1 + half), 0, 1) * len; if (from < s.ah) g.fillRect(s.ax + s.tx * .25, s.ay + from, s.tx * .5, Math.min(to, s.ah) - from); if (to > s.ah) { const f = Math.max(0, from - s.ah); g.fillRect(s.bx + f, s.by + s.ty * .25, to - s.ah - f, s.ty * .5); } }
  /* a small L is the file of a voice: its sign sits in the corner, its name below */
  const small = clamp(1.6 - s.w / (70 * pad.k), 0, 1); if (it.sign !== false && small > .02) badge(api, it.who, s.x + s.w * .56, s.y + s.h * .42, Math.min(s.w, s.h) * .34, small); else if (it.sign !== false && it.top) badge(api, it.who, s.ax + s.tx / 2, s.ay - 1, clamp(s.tx * .62, 6.5 * Math.min(1, pad.k), 13 * pad.k));
  g.restore(); if (it.press) { if (s.w < 90 * pad.k) pad.hit(it.press, s.ax, s.y, s.w + s.tx, s.h + s.ty); else if (it.top) pad.hit(it.press, s.ax, s.ay - 12, s.tx + 2, s.ah + s.ty + 12); }
}
/* words in a bubble. As many lines as there is room for, and the end when it is too long */
function lines(pad, list, max, size, most, end) { pad.font(600, size); const out = [[]]; let x = 0; const gap = size * .3; for (const t of list) { const w = pad.g.measureText(t).width; if (x && x + w > max) { out.push([]); x = 0; } out.at(-1).push({ t, x, w }); x += w + gap; } if (out.length <= most) return out; if (end) return out.slice(-most); const cut = out.slice(0, most), l = cut.at(-1); while (l.length > 1 && l.at(-1).x + l.at(-1).w + size > max) l.pop(); l.at(-1).t += ' …'; l.at(-1).w += size; return cut; }
function drawBubble(api, o, clock) {
  const { g, pad, tone } = api, { x, y, w, h, a } = box(api, o), was = o.it.bubble, film = was.film && frameOf(was.film, clock), writes = was.per ? Math.min(was.words.length, (was.from || 0) + Math.floor(Math.max(0, clock - (was.wait || 0)) / was.per)) : 0, it = film ? { ...was, words: film, tick: was.tick && film.join() === was.film.list.at(-1).join() } : was.per ? { ...was, words: was.words.slice(0, writes), fresh: was.fresh && writes < was.words.length, tick: was.tick && writes >= was.words.length } : was; if (a < .02) return; if (!it.words.length || (was.per && !writes)) return drawDots(api, was, x, y, w, h, a); const T = tone(toneOf(it.who)), size = pad.narrow ? 11.5 : clamp(api.fs * (it.size || 1), 11, 40), lh = size * 1.32, r = it.sign ? clamp(size * .95, 10, 26) : 0, px = size * .62, pl = px + r * .75, py = size * .42, max = w - px - pl - r, list = it.words.length ? it.words : ['']; let rows = lines(pad, list, max, size, Math.max(1, Math.floor((h - 2 * py + 2) / lh)), it.fresh);
  const wide = Math.max(size * 1.6, ...rows.map((l) => l.at(-1).x + l.at(-1).w)) + px + pl, high = rows.length * lh + 2 * py, bx = it.tail === 'right' ? x + w - wide - size * .5 : x + r, by = y + (h - high) / 2, my = by + high / 2; g.save(); g.globalAlpha = a * (it.soft ? .62 : 1);
  g.beginPath(); g.roundRect(bx, by, wide, high, Math.min(size * .62, high / 2)); g.fillStyle = it.wrong ? '#3A1712' : rgba(blend([13, 22, 32], T, .2), .96); g.fill(); g.lineWidth = 1.5; if (it.soft) g.setLineDash([5, 4]); g.strokeStyle = it.wrong ? 'rgba(255,122,102,.95)' : rgba(T, .85); g.stroke(); g.setLineDash([]);
  if (it.tail === 'right') { pad.path([bx + wide - 1, my - size * .34], [bx + wide + size * .5, my], [bx + wide - 1, my + size * .34]); g.fillStyle = it.wrong ? 'rgba(255,122,102,.95)' : rgba(T, .85); g.fill(); }
  g.textAlign = 'left'; rows.forEach((l, i) => l.forEach((q, j) => { const last = it.fresh && i === rows.length - 1 && j === l.length - 1, tx = bx + pl + q.x, ty = by + py + lh * i + lh * .76; if (last) { g.fillStyle = YELLOW; g.beginPath(); g.roundRect(tx - size * .22, ty - size * .98, q.w + size * .44, size * 1.3, size * .25); g.fill(); } pad.font(600, size); g.fillStyle = last ? INK : PAPER; g.fillText(q.t, tx, ty); }));
  if (it.sign) badge(api, it.who, x + r * .72, my, r); if (it.tick) pad.check(bx + wide - 2, by + 2, clamp(size * .5, 6, 12)); if (it.wrong && it.done) pad.cross(bx + wide - 2, by + 2, clamp(size * .5, 6, 12)); if (it.press) pad.hit(it.press, bx, by, wide, high); g.restore();
}
/* nothing said yet */
function drawDots(api, it, x, y, w, h, a) { const { g, pad } = api, r = clamp(api.fs * .92, 9, 24); g.save(); g.globalAlpha = a; if (it.sign) badge(api, it.who, x + r * .72, y + h / 2, r); g.fillStyle = 'rgba(255,255,255,.55)'; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(x + r * 2 + 6 + i * 9 * Math.max(1, pad.k), y + h / 2, 2.2 * Math.max(1, pad.k), 0, 7); g.fill(); } g.restore(); }
/* a light in the colour of a voice */
function lightOf({ pad, tone }, who) { const id = 'v-' + who; if (!pad.glow[id]) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), T = blend(tone(toneOf(who)), WHITE, .25), d = g.createRadialGradient(32, 32, 0, 32, 32, 32); d.addColorStop(0, 'rgba(255,255,255,1)'); d.addColorStop(.18, rgba(blend(T, WHITE, .6), .95)); d.addColorStop(.45, rgba(T, .5)); d.addColorStop(1, rgba(T, 0)); g.fillStyle = d; g.fillRect(0, 0, 64, 64); pad.glow[id] = c; } return id; }
/* how far a pass has come, 0 to 1 */
const passed = (p, clock) => { const c = clock - (p.wait || 0); return p.t ?? (p.per ? (c > 0 && c < p.per * p.n ? (c % p.per) / p.per : 1) : p.ms ? clamp(c / p.ms, 0, 1) : 1); };
/* the light of a pass on its way through the wall, one for each row. per, n: again for each of n words */
function drawPass(api, p, clock) {
  const { pad } = api, wallO = pad.get('t', p.wall); if (!wallO) return; const r = box(api, wallO), t = passed(p, clock), glow = lightOf(api, p.who); if (t <= 0 || t >= 1 || r.a < .3) return; const from = p.from ? api.where(p.from) : null, to = p.to ? api.where(p.to) : null, ya = from ? from.y + from.h / 2 : p.y !== undefined ? api.Y(p.y) : r.y + r.h / 2, yb = to ? to.y + to.h / 2 : ya, xa = from ? from.x + from.w : r.x - 60 * pad.k, xb = to ? to.x : r.x + r.w + 50 * pad.k, [top, high] = api.view.band, y0 = r.y + r.h * clamp((ya - api.Y(top)) / api.V(high), .05, .95), R = clamp(13 * pad.k, 8, 22);
  const g = pad.g, T = api.tone(toneOf(p.who)), spot = (q) => { if (q < .24) { const e = q / .24; return [xa + (r.x - xa) * e, ya + (y0 - ya) * e]; } if (q < .76) return [r.x + r.w * (q - .24) / .52, y0]; const e = (q - .76) / .24; return [r.x + r.w + (xb - r.x - r.w) * e, y0 + (yb - y0) * e]; };
  g.save(); const others = pad.all('t').filter((q) => q.it.wall && q !== wallO && q.now.a > .3); if (others.length) { g.beginPath(); g.rect(-50, -50, 9999, 9999); for (const q of others) { const b = box(api, q); g.rect(b.x, b.y, b.w, b.h); } g.clip('evenodd'); }
  g.lineCap = 'round'; g.lineJoin = 'round'; for (const [wide, color] of [[R * .98, 'rgba(6,11,17,.72)'], [R * .68, rgba(blend(T, INKY, .06))], [R * .14, 'rgba(255,255,255,.9)']]) { g.beginPath(); for (let i = 0; i <= 10; i++) { const [x, y] = spot(clamp(t - .16 * (1 - i / 10), 0, 1)); if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.lineWidth = wide; g.strokeStyle = color; g.stroke(); } pad.light(glow, ...spot(t), R * 1.05, .9); g.restore();
}

/* how wrong the model still is, step after step, drawn while the film runs */
function drawCurve(api, c, clock) {
  const { g, pad, X, Y, U, V, words, tone } = api, x = X(c.at[0]), y = Y(c.at[1]), w = U(c.size[0]), h = V(c.size[1]), fs = api.fs, n = c.list.length, done = c.t ?? clamp(clock / c.ms, 0, 1), here = c.steps ? c.steps[Math.min(c.steps.length - 1, Math.floor(done * (c.steps.length - 1) + 1e-6))] - 1 : done * (n - 1), top = Math.max(...c.list) * 1.02, T = tone(toneOf(c.who)), at = (i) => [x + w * i / (n - 1), y + h - h * c.list[i] / top], last = Math.max(0, Math.min(n - 1, Math.round(here)));
  g.save(); g.strokeStyle = 'rgba(160,190,220,.35)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + h); g.lineTo(x + w, y + h); g.stroke(); g.beginPath(); g.moveTo(x, y + h); for (let i = 0; i <= last; i++) g.lineTo(...at(i)); g.lineTo(at(last)[0], y + h); g.closePath(); g.fillStyle = rgba(T, .18); g.fill(); g.beginPath(); for (let i = 0; i <= last; i++) g[i ? 'lineTo' : 'moveTo'](...at(i)); g.strokeStyle = rgba(blend(T, WHITE, .2)); g.lineWidth = 2.4 * Math.max(.8, pad.k); g.lineJoin = 'round'; g.stroke(); const [px, py] = at(last); g.beginPath(); g.arc(px, py, 4 * Math.max(.8, pad.k), 0, 7); g.fillStyle = YELLOW; g.fill(); g.restore();
  words(c.name, x, y - fs * .55, 600, fs * .98, PAPER); words(`step ${last + 1} of ${c.of ?? n}`, x + w, y + h + fs * 1.3, 500, fs * .94, '#B9C6D2', 'right');
}

/* a padlock in front of the wall, in the row of whoever has to wait */
function drawLock(api, [ux, uy]) { const { g, pad } = api, x = api.X(ux), y = api.Y(uy), r = clamp(9 * pad.k, 7, 16); g.save(); g.lineWidth = r * .34; g.strokeStyle = 'rgba(6,11,17,.8)'; g.beginPath(); g.arc(x, y - r * .35, r * .52, Math.PI, 0); g.stroke(); g.strokeStyle = YELLOW; g.lineWidth = r * .22; g.stroke(); g.beginPath(); g.roundRect(x - r * .8, y - r * .3, r * 1.6, r * 1.25, r * .25); g.fillStyle = YELLOW; g.fill(); g.strokeStyle = 'rgba(6,11,17,.8)'; g.lineWidth = 1.4; g.stroke(); g.fillStyle = INK; g.beginPath(); g.arc(x, y + r * .22, r * .2, 0, 7); g.fill(); g.fillRect(x - r * .08, y + r * .22, r * .16, r * .4); g.restore(); }

/* ---------- the stage: the board, with these things on it ---------- */
export function createScene(canvas, o) {
  let since = -1e9, raw = null; const clock = (pad) => (pad.calm ? 1e9 : (pad.time - since) * 1000);
  const stage = createStage(canvas, { ...o,
    under(api) { const t = clock(api.pad), all = api.pad.all('t'); for (const q of all) if (q.it.wall) drawWall(api, q, t); for (const q of all) if (q.it.ell) drawEll(api, q, t); },
    over(api) { const t = clock(api.pad); for (const p of api.view.passes || []) drawPass(api, p, t); for (const q of api.pad.all('t')) if (q.it.bubble) drawBubble(api, q, t); if (api.view.curve) drawCurve(api, api.view.curve, t); if (api.view.lock) drawLock(api, api.view.lock); for (const q of api.view.signs || []) badge(api, q.who, api.X(q.at[0]), api.Y(q.at[1]), clamp(q.r * api.U(1), 7, 26)); },
  }), set = stage.set;
  return Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(stage), set: { value(view, how = {}) { if (view !== raw) { raw = view; since = how.instant ? -1e9 : stage.pad.time; } set(view, how); } } });
}

/* ---------- where things stand ---------- */
const WIDE = { size: [14, 7], person: .42, ask: [.72, 2.5], wall: [4.85, .32, 4], big: [4.3, .3, 4.7], area: [3.3, 9.1], hooks: [3.75, 4.85, .98, .6], say: [9.5, 4.4], lanes: [.2, 5.5], card: [.3, 6.02, 13.4, .42] };
const MANY = { size: [8, 6], person: .3, ask: null, wall: [1.7, .3, 2.55], big: [1.3, .2, 3.1], area: [.68, 4.18], hooks: [1, 3.62, .62, .42], say: [4.45, 3.5], lanes: [.12, 4.6], card: [.12, 5.02, 7.76, .36] };
const SLIM = { size: [8, 6], person: .42, ask: null, wall: [2.1, .22, 3], big: [1.32, .2, 3.8], area: [.85, 5.15], hooks: [1.25, 3.62, .7, .46], say: [5.45, 2.52], lanes: [.12, 4.6], card: [.12, 5.02, 7.76, .36] };
export const placeOf = (room, lanes = 2) => (room.narrow ? (lanes > 3 ? MANY : SLIM) : WIDE);
/* one wall is big, two stand side by side, three or four in two rows */
export function wallPlace(p, i, n, big) { const [x, y, s] = big ? p.big : p.wall, [a, b] = p.area, narrow = p !== WIDE, tight = p === MANY; if (n < 2) return [x, y, s]; const z = tight ? 1.62 : n < 3 ? (narrow ? 1.95 : 2.6) : narrow ? 1.8 : 2.12, gx = tight ? .26 : narrow ? .3 : .42, x0 = (a + b - 2 * z - gx) / 2, y0 = n < 3 ? (narrow ? 1 : 1.15) : y, gy = narrow ? .5 : .62; return [x0 + (i % 2) * (z + gx), y0 + Math.floor(i / 2) * (z + gy), z]; }
export const hookPlace = (p, i) => [p.hooks[0] + i * p.hooks[2], p.hooks[1], p.hooks[3]];
export const lane = (p, i, n) => { const [y, h] = p.lanes, z = h / n; return [y + i * z, z]; };
const T = (k, at, size, more) => ({ k, at, size, look: 'none', ...more });

/* s: { version, walls, ells, talks, lanes, card, passes, more } gives the picture for one room.
     walls  { k, W, who, from (the wall it was copied from), glass, film, paint: { strips | film, who }, off, dim, focus, name, at }
     ells   { k, who, strips, film, on: key of a wall | undefined, hook: place in the row below, nest, off, dim, focus, lit }
     talks  { k, lane, who, ask, say: [words], fresh, tick, wrong, soft, wait, hope: how much of the patience is left }
     card   { k, who, n: numbers, name } from left to right on the card with room for four whole models */
export function scene(room, s) {
  const p = placeOf(room, s.lanes), narrow = room.narrow, lanes = s.lanes || 2, trays = [], boxes = [], labels = [], bricks = [], signs = [], n = s.walls.filter((w) => !w.at).length, nested = (s.ells || []).filter((e) => e.nest !== undefined).length; let i = 0;
  for (const w of s.walls) { const [x, y, z] = w.at ? w.at(p) : nested > 4 && p !== SLIM ? (narrow ? [2.05, .3, 2.2] : [5.2, .3, 3.55]) : wallPlace(p, i++, n, s.version < 2), { k, dim, focus, name, at, ...rest } = w; trays.push(T(k, [x, y], [z, z], { wall: { ...rest, W: typeof rest.W === 'function' ? rest.W() : rest.W }, dim, focus })); if (name && z > .7 && !(s.ells || []).some((e) => e.on === k)) { const small = narrow && n > 1; labels.push({ k: 'n' + k, at: [x + z / 2 + (w.who && !small ? .16 : 0), y + z + (narrow ? .33 : .37)], text: w.who && VOICES[w.who] ? VOICES[w.who].name : name, size: 1, dim }); if (w.who && VOICES[w.who] && !small) signs.push({ who: w.who, at: [x + z / 2 - (narrow ? .5 : .42), y + z + (narrow ? .23 : .29)], r: .14 }); } }
  for (const e of s.ells || []) { const { k, dim, focus, off, hook, on, at, ...rest } = e, w = on ? trays.find((t) => t.k === on) : null, [x, y, z] = at ? at(p) : w ? [w.at[0], w.at[1], w.size[0]] : hookPlace(p, hook); trays.push(T('l' + k, [x, y], [z, z], { ell: { ...rest, on, top: !!w && rest.nest !== undefined }, dim, focus, off })); if (!w && !at && !narrow) labels.push({ k: 'n' + k, at: [x + z / 2 - .04, y + z + .47], text: VOICES[e.who].name, size: .92, dim }); }
  for (const t of s.talks || []) {
    const [y, h] = lane(p, t.lane, lanes), mid = y + h / 2; if (t.ask !== undefined) { boxes.push({ k: 'p' + t.k, at: [p.person, mid + (narrow ? .3 : .32)], kind: 'person', size: narrow ? .52 : lanes > 4 ? .5 : .62, act: 0, dim: t.left, press: t.press, ring: t.hope || 0, ringTone: t.hope < .45 ? 'fail' : 'ask' }); if (p.ask && t.ask) trays.push(T('a' + t.k, [p.ask[0], y], [p.ask[1], h], { bubble: { who: null, words: t.ask.split(' '), tail: 'right', soft: t.left, size: lanes > 4 ? .92 : lanes > 3 ? 1 : 1.12 }, dim: t.left })); }
    if (t.say) trays.push(T('s' + t.k, [p.say[0], y + .04], [p.say[1], h - .08], { bubble: { who: t.who, words: t.say, sign: true, fresh: t.fresh, tick: t.tick, wrong: t.wrong, done: t.done, soft: t.soft, per: t.per, from: t.from, wait: t.wait0, film: t.film, size: lanes > 4 ? (narrow ? .94 : 1.02) : lanes > 3 ? 1.12 : 1.28 }, dim: t.dim })); else if (t.wait) labels.push({ k: 'w' + t.k, at: [p.say[0] + (narrow ? .1 : .2), mid + .1], text: t.wait, size: .95, tone: 'plain', align: 'left' });
  }
  if (s.away?.length && !narrow) { labels.push({ k: 'away', at: [p.card[0] + p.card[2] - .52 * s.away.length - .2, p.card[1] - .2], text: 'No room for', size: 1, align: 'right', tone: 'fail' }); s.away.forEach((who, i) => signs.push({ who, at: [p.card[0] + p.card[2] - .5 * (s.away.length - i) + .12, p.card[1] - .3], r: .2 })); }
  /* the card: what lies in its memory, to scale */
  const [cx, cy, cw, ch] = p.card, one = cw / ROOM_FOR; if (s.card) {
    trays.push({ k: 'card', at: [cx, cy], size: [cw, ch], slots: [ROOM_FOR, 1], inset: 0, look: 'panel', focus: s.cardFocus }); let x = cx, sum = 0;
    for (const c of s.card) { const w = c.n / WEIGHTS * one, over = x + w > cx + cw + .01; if (!over) bricks.push({ k: 'c' + c.k, at: [x, cy], size: [w, ch], tone: c.who ? toneOf(c.who) : undefined, solid: c.solid !== false, heat: c.heat ?? .9, text: w > (narrow ? 1.1 : .9) ? c.name : undefined, hurt: c.hurt, focus: c.focus, enter: 'drop' }); x += w; sum += c.n; }
    labels.push({ k: 'card', at: [cx + .02, cy + ch + (narrow ? .42 : .4)], text: narrow ? 'The card' : 'The graphics card has room for four whole models', size: .96, align: 'left', weight: 600 }, { k: 'sum', at: [cx + cw, cy + ch + (narrow ? .42 : .4)], value: sum, show: (v) => `${Math.round(v).toLocaleString('en-US')} ${narrow ? 'numbers' : 'numbers on it'}`, size: .96, align: 'right', tone: s.full ? 'fail' : 'plain' });
  }
  const more = typeof s.more === 'function' ? s.more(p, room) : s.more || {}; return { size: p.size, stretch: [.85, 1.25], trays: [...trays, ...(more.trays || [])], boxes: [...boxes, ...(more.boxes || [])], labels: [...labels, ...(more.labels || [])], bricks: [...bricks, ...(more.bricks || [])], signs, lock: s.lock === undefined ? undefined : [trays.find((t) => t.wall).at[0] - (narrow ? .3 : .52), lane(p, s.lock, lanes)[0] + lane(p, s.lock, lanes)[1] / 2], passes: s.passes, band: p.lanes, curve: typeof s.curve === 'function' ? s.curve(p, room) : s.curve, quick: s.quick, crash: s.crash, jolt: s.jolt, marks: more.marks, charts: more.charts, links: more.links, sends: more.sends, beams: more.beams, arc: false };
}
