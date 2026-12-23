/* What is drawn for this lab alone: the things that travel (a token, a code, a hash, a secret), the photos, the browser and
   the closed pipe. The wax seal is the one of the JWT lab: the login server is the same. */
import { BLOOD, FONT, INK, MONO, PAPER, PINK, blend, clamp, rgba } from '../../ink.js';
import { tone } from '../../board.js';
import { print, wax } from '../jwt-library/seal.js';

const TURN = Math.PI * 2, grey = (c, q) => blend(c, [90, 102, 114], q);
const text = (g, t, x, y, z, color, w = 700, f = FONT) => { g.font = `${w} ${z}px ${f}`; g.textAlign = 'center'; g.fillStyle = color; g.fillText(t, x, y + z * .35); };
const small = (z) => (z < 10.4 ? 0 : z);

/* one thing that travels. x, y: its middle. it: { card, text, sub, bytes, dead, hot } */
export function card(g, x, y, w, h, it, k = 1) {
  const L = x - w / 2, T = y - h / 2, r = Math.min(w, h) * .08, dead = it.dead ? .55 : 0, shade = () => { g.fillStyle = 'rgba(3,7,12,.42)'; g.beginPath(); g.roundRect(L + 2 * k, T + 4 * k, w, h, r); g.fill(); };
  if (it.card === 'token') {
    shade(); const f = Math.min(w, h) * .2, c = g.createLinearGradient(0, T, 0, T + h); c.addColorStop(0, rgba(grey(it.hot ? [250, 214, 206] : [232, 239, 244], dead))); c.addColorStop(1, rgba(grey(it.hot ? [226, 168, 158] : [190, 203, 215], dead))); g.beginPath(); g.moveTo(L, T); g.lineTo(L + w - f, T); g.lineTo(L + w, T + f); g.lineTo(L + w, T + h); g.lineTo(L, T + h); g.closePath(); g.fillStyle = c; g.fill(); g.beginPath(); g.moveTo(L + w - f, T); g.lineTo(L + w - f, T + f); g.lineTo(L + w, T + f); g.closePath(); g.fillStyle = rgba(grey([150, 166, 180], dead)); g.fill();
    const z = small(Math.min(h * .155, w * .16, 15 * k)), R = Math.min(w * .3, h * .27); if (z) { text(g, 'token', x - f * .35, T + h * .15, z, INK); if (it.text) text(g, it.text, x, T + h * .34, z * .96, '#2C3E4F', 600); }
    const on = it.seal ?? 1; if (on > 0) { g.save(); g.globalAlpha *= Math.min(1, on * 2); wax(g, x, z ? T + h * .7 : y + h * .06, (z ? R : Math.min(w, h) * .33) * (1 + (1 - on) ** 2 * .9), grey(tone(1), dead), it.bytes, { crack: it.dead ? 1 : 0 }); g.restore(); }
  } else if (it.card === 'code') {
    /* a ticket: it is not worth anything itself, it only fetches something */
    const n = h * .15, q = L + w * .24, body = () => { g.beginPath(); g.moveTo(L, T); g.lineTo(L + w, T); g.lineTo(L + w, y - n); g.arc(L + w, y, n, -Math.PI / 2, Math.PI / 2, true); g.lineTo(L + w, T + h); g.lineTo(L, T + h); g.lineTo(L, y + n); g.arc(L, y, n, Math.PI / 2, -Math.PI / 2, true); g.closePath(); };
    g.save(); g.translate(2 * k, 4 * k); body(); g.fillStyle = 'rgba(3,7,12,.42)'; g.fill(); g.restore(); const c = g.createLinearGradient(0, T, 0, T + h); c.addColorStop(0, rgba(grey([214, 232, 250], dead))); c.addColorStop(1, rgba(grey([158, 192, 226], dead))); body(); g.fillStyle = c; g.fill(); g.strokeStyle = 'rgba(21,40,60,.45)'; g.lineWidth = 1; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(q, T + 3); g.lineTo(q, T + h - 3); g.stroke(); g.setLineDash([]);
    const z = small(Math.min(h * .3, 15 * k)), m = q + (L + w - q) * .48; if (z) { text(g, 'code', m, y - h * .2, Math.max(10.5, z * .92), INK); if (!it.dead) text(g, (it.text || '').slice(0, 5), m, y + h * .18, z, INK, 700, MONO); } else { g.fillStyle = 'rgba(21,40,60,.6)'; g.fillRect(q + w * .1, y - h * .12, w * .44, h * .1); g.fillRect(q + w * .1, y + h * .06, w * .3, h * .1); }
    if (it.dead) { g.save(); g.translate(m, y + h * .02); g.rotate(-.16); const z2 = Math.max(10.5, h * .3); g.font = `700 ${z2}px ${FONT}`; const tw = g.measureText('used').width + z2 * .7; if (tw < w * 1.02) { g.fillStyle = PINK; g.beginPath(); g.roundRect(-tw / 2, -z2 * .72, tw, z2 * 1.44, 3); g.fill(); text(g, 'used', 0, 0, z2, BLOOD); } else { g.strokeStyle = BLOOD; g.lineWidth = 2; g.beginPath(); g.moveTo(-w * .4, 0); g.lineTo(w * .4, 0); g.stroke(); } g.restore(); }
  } else if (it.card === 'wax') { wax(g, x, y, Math.min(w, h) / 2, tone(1), it.bytes);
  } else if (it.card === 'hash') {
    const R = Math.min(w, h) * .5; print(g, x, y, R, it.bytes, 0, it.hot ? [255, 176, 160] : undefined);
  } else if (it.card === 'secret') {
    shade(); const c = g.createLinearGradient(0, T, 0, T + h); c.addColorStop(0, it.hot ? '#6B2A22' : '#2F4A64'); c.addColorStop(1, it.hot ? '#451812' : '#1B2F43'); g.fillStyle = c; g.beginPath(); g.roundRect(L, T, w, h, r); g.fill(); g.strokeStyle = it.hot ? 'rgba(255,150,130,.8)' : 'rgba(160,200,240,.7)'; g.lineWidth = 1.4; g.stroke();
    const z = small(Math.min(h * .27, 14 * k)); if (z) { text(g, it.sub || 'secret', x, y - h * .19, z * .95, PAPER, 700); text(g, (it.text || '').slice(0, 6), x, y + h * .2, z, PAPER, 700, MONO); } else for (let i = 0; i < 4; i++) disc(g, PAPER, x + (i - 1.5) * w * .17, y, Math.max(1.5, h * .07));
  } else if (it.card === 'ask') {
    shade(); g.fillStyle = '#D9E2EA'; g.beginPath(); g.roundRect(L, T, w, h, r); g.fill(); const z = small(Math.min(h * .27, 14 * k)); if (z) { text(g, it.text || 'photos?', x, it.bytes ? y : y, z, INK); } else { g.fillStyle = 'rgba(21,40,60,.6)'; g.fillRect(x - w * .3, y - h * .12, w * .6, h * .1); g.fillRect(x - w * .3, y + h * .08, w * .4, h * .1); }
  } else if (it.card === 'password') {
    shade(); g.fillStyle = '#ECEEEF'; g.beginPath(); g.roundRect(L, T, w, h, r); g.fill(); const z = small(Math.min(h * .27, 14 * k)); if (z) text(g, 'password', x, y - h * .2, z, INK); g.fillStyle = INK; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(x + (i - 2.5) * w * .12, y + h * .2, Math.max(1.6, h * .055), 0, TURN); g.fill(); }
  } else if (it.card === 'photo') { shade(); g.fillStyle = '#F4F6F7'; g.beginPath(); g.roundRect(L, T, w, h, 2); g.fill(); const m = Math.min(w, h) * .08; photo(g, L + m, T + m, w - 2 * m, h - 2 * m, it.photo); }
}

/* ---------- six photos of a holiday ---------- */
const fill = (g, c, ...p) => { g.fillStyle = c; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); }, disc = (g, c, x, y, r) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TURN); g.fill(); };
const PICTURES = [
  (g, s) => { s('#F9B46C', '#F27D72'); disc(g, '#FFF0C8', .5, .52, .17); g.fillStyle = '#2C5B86'; g.fillRect(0, .58, 1, .42); g.fillStyle = 'rgba(255,226,180,.75)'; for (let i = 0; i < 4; i++) g.fillRect(.36 + i * .03, .64 + i * .09, .28 - i * .06, .03); },
  (g, s) => { s('#A9D8F5', '#E4F3FB'); fill(g, '#5E7C96', [-.1, 1], [.34, .24], [.78, 1]); fill(g, '#46617A', [.3, 1], [.7, .38], [1.15, 1]); fill(g, '#FFF', [.34, .24], [.22, .45], [.32, .41], [.38, .48], [.47, .45]); fill(g, '#FFF', [.7, .38], [.6, .54], [.7, .51], [.8, .55]); fill(g, '#5E9A62', [0, .86], [1, .8], [1, 1], [0, 1]); },
  (g, s) => { s('#F6D9A8', '#EDBE84'); fill(g, '#4A4F5C', [.24, .22], [.3, .56], [.48, .38]); fill(g, '#4A4F5C', [.76, .22], [.7, .56], [.52, .38]); g.fillStyle = '#4A4F5C'; g.beginPath(); g.ellipse(.5, .62, .29, .27, 0, 0, TURN); g.fill(); for (const x of [.39, .61]) { disc(g, '#C8E86B', x, .57, .062); disc(g, '#111', x, .57, .03); } fill(g, '#F2A0A0', [.46, .68], [.54, .68], [.5, .73]); },
  (g, s) => { s('#CFE7F7', '#F2F7FA'); fill(g, '#8CC76E', [0, .74], [1, .66], [1, 1], [0, 1]); g.fillStyle = '#7A5237'; g.fillRect(.455, .5, .09, .32); for (const [x, y, r] of [[.5, .3, .19], [.35, .42, .15], [.65, .42, .15], [.5, .46, .16]]) disc(g, '#3F8F4F', x, y, r); disc(g, '#E9573F', .42, .4, .035); disc(g, '#E9573F', .6, .32, .035); },
  (g, s) => { s('#8ED0F0', '#D7F0FA'); g.fillStyle = '#2F79A8'; g.fillRect(0, .7, 1, .3); fill(g, '#FFF', [.5, .14], [.5, .62], [.18, .62]); fill(g, '#F26B5E', [.54, .22], [.54, .62], [.8, .62]); fill(g, '#6B4630', [.16, .66], [.84, .66], [.74, .8], [.28, .8]); },
  (g, s) => { s('#3B3560', '#6B4A78'); g.fillStyle = '#F7E3E8'; g.fillRect(.2, .56, .6, .3); g.fillStyle = '#E2789B'; g.fillRect(.2, .52, .6, .1); for (const x of [.34, .5, .66]) { g.fillStyle = '#9FD0F2'; g.fillRect(x - .02, .34, .04, .18); disc(g, '#FFD766', x, .29, .04); } },
];
export function photo(g, x, y, w, h, n) { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); g.scale(w, h); PICTURES[((n % 6) + 6) % 6](g, (a, b) => { const c = g.createLinearGradient(0, 0, 0, 1); c.addColorStop(0, a); c.addColorStop(1, b); g.fillStyle = c; g.fillRect(0, 0, 1, 1); }); g.restore(); }

/* the sheet of paper under the lines of a token */
export function sheet(g, x, y, w, h, k) {
  const f = 18 * k; g.fillStyle = 'rgba(2,6,10,.4)'; g.beginPath(); g.roundRect(x + 5 * k, y + 7 * k, w, h, 4); g.fill(); const c = g.createLinearGradient(0, y, 0, y + h); c.addColorStop(0, '#2A3E52'); c.addColorStop(1, '#1C2B3A'); fill(g, c, [x, y], [x + w - f, y], [x + w, y + f], [x + w, y + h], [x, y + h]);
  g.strokeStyle = 'rgba(176,204,230,.5)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w - f, y); g.lineTo(x + w, y + f); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.closePath(); g.stroke(); fill(g, '#46607A', [x + w - f, y], [x + w - f, y + f], [x + w, y + f]);
}
/* the browser: an open window with an address bar. bar: [[words, tone or nothing], ...] */
export function browser(g, pad, x, y, w, h, { bar, up = 1, name, seen = 0 }) {
  const k = pad.k, r = 8 * k, t = clamp(h * .17, 15, 30 * k), b = clamp(h * .19, 17, 34 * k); const c = g.createLinearGradient(0, y, 0, y + h); c.addColorStop(0, 'rgba(43,64,85,1)'); c.addColorStop(.42, 'rgba(38,57,76,.95)'); c.addColorStop(.5, 'rgba(60,90,120,.2)'); c.addColorStop(1, 'rgba(60,90,120,.12)'); g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); g.strokeStyle = seen > .02 ? `rgba(255,${150 - 40 * seen | 0},${130 - 40 * seen | 0},${.5 + .5 * seen})` : 'rgba(176,204,230,.55)'; g.lineWidth = 1.3 + seen; g.stroke();
  for (let i = 0; i < 3; i++) disc(g, ['#E0796C', '#DDB765', '#86BE8B'][i], x + (11 + i * 12) * k, y + t * .55, 3.4 * k); if (name) { const z = clamp(t * .56, 11, 15 * k); g.font = `700 ${z}px ${FONT}`; if (g.measureText(name).width > w - 58 * k) name = name.split(',')[0]; pad.words(name, x + 50 * k, y + t * .55 + z * .36, 700, z, PAPER); }
  const bx = x + 8 * k, by = y + t, bw = w - 16 * k; g.fillStyle = '#0D1721'; g.beginPath(); g.roundRect(bx, by, bw, b, b * .3); g.fill(); g.strokeStyle = 'rgba(150,184,218,.3)'; g.lineWidth = 1; g.stroke(); if (!bar) return { top: t + b };
  /* where the whole address has no room, the end counts: that is where the valuable part stands */
  const full = bar.map(([s]) => s).join('').length, room = Math.floor((bw - 14 * k) / (clamp(Math.min(b * .5, (bw - 14 * k) / (full * .602)), 10.8, 15 * k) * .602)), at = bar.findIndex(([, c]) => c), lead = at > 0 ? bar.slice(0, at).map(([s]) => s).join('') : '', cut = Math.min(lead.length, lead.length + 10 - room); if (cut > 0) bar = [['…' + lead.slice(cut + 1), null], ...bar.slice(at)];
  const all = bar.map(([s]) => s).join(''), z = clamp(Math.min(b * .5, (bw - 14 * k) / (all.length * .602)), 10.8, 15 * k), many = Math.min(Math.ceil(all.length * up), Math.floor((bw - 14 * k) / (z * .602))); let px = bx + 7 * k, left = many; g.save(); g.beginPath(); g.rect(bx, by, bw, b); g.clip(); g.font = `600 ${z}px ${MONO}`; g.textAlign = 'left';
  for (const [s, color] of bar) { const part = s.slice(0, Math.max(0, left)); left -= s.length; if (!part) break; const tw = g.measureText(part).width; if (color) { g.fillStyle = color === 'hot' ? 'rgba(255,122,102,.28)' : 'rgba(143,196,255,.2)'; g.fillRect(px - 1, by + b * .16, tw + 2, b * .68); } g.fillStyle = color === 'hot' ? '#FFD9D0' : color ? '#DCEBFA' : '#9FB0C0'; g.fillText(part, px, by + b / 2 + z * .34); px += tw; } g.restore(); return { top: t + b };
}
/* the open street: everybody can look at what drives here. seen: how much the thief sees at this moment */
export function street(g, pad, points, W, seen = 0) {
  const k = pad.k, line = () => { g.beginPath(); g.moveTo(...points[0]); for (let i = 1; i < points.length - 1; i++) g.arcTo(...points[i], ...points[i + 1], W * .75); g.lineTo(...points.at(-1)); }; g.save(); g.lineCap = 'butt'; g.lineJoin = 'round';
  for (const [w, c] of [[W + 8 * k, 'rgba(5,10,15,.55)'], [W + 3 * k, 'rgba(186,212,236,.42)'], [W, rgba(blend([31, 45, 59], [92, 46, 44], seen * .55))]]) { line(); g.lineWidth = w; g.strokeStyle = c; g.stroke(); }
  line(); g.setLineDash([13 * k, 11 * k]); g.lineWidth = 2 * k; g.strokeStyle = 'rgba(236,240,244,.5)'; g.stroke(); g.setLineDash([]); g.restore();
}
/* a closed pipe along some corners. Nobody can look into it: what is inside is only a swelling that runs along */
export function pipe(g, pad, points, { name, a = 1, at = [] } = {}) {
  const k = pad.k, W = clamp(13 * k, 9, 22), R = 13 * k, line = () => { g.beginPath(); g.moveTo(...points[0]); for (let i = 1; i < points.length - 1; i++) g.arcTo(...points[i], ...points[i + 1], R); g.lineTo(...points.at(-1)); }; g.save(); g.globalAlpha = a; g.lineCap = 'butt'; g.lineJoin = 'round';
  for (const [w, c] of [[W + 5, 'rgba(4,8,13,.8)'], [W, '#31475C'], [W * .62, '#4A657F'], [W * .22, '#7C9AB5']]) { line(); g.lineWidth = w; g.strokeStyle = c; g.stroke(); }
  for (const [p, q] of [[points[0], points[1]], [points.at(-1), points.at(-2)]]) { const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, u = [(q[0] - p[0]) / d, (q[1] - p[1]) / d]; g.strokeStyle = '#5B7690'; g.lineWidth = 5 * k; g.beginPath(); g.moveTo(p[0] - u[1] * W * .82 + u[0] * 3 * k, p[1] + u[0] * W * .82 + u[1] * 3 * k); g.lineTo(p[0] + u[1] * W * .82 + u[0] * 3 * k, p[1] - u[0] * W * .82 + u[1] * 3 * k); g.stroke(); }
  for (const [x, y] of at) { const f = g.createRadialGradient(x, y, 0, x, y, W * 1.7); f.addColorStop(0, 'rgba(214,236,255,.95)'); f.addColorStop(.5, 'rgba(150,200,245,.5)'); f.addColorStop(1, 'rgba(150,200,245,0)'); g.fillStyle = f; g.beginPath(); g.arc(x, y, W * 1.7, 0, TURN); g.fill(); } if (name) { const [p, q] = points.length > 3 ? [points[1], points[2]] : [points[0], points.at(-1)]; pad.words(name, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - W * .95, 600, clamp(12 * k, 11, 17), '#C9D3DC', 'center'); } g.restore();
}
