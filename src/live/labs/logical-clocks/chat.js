/* The picture of the chat. Left: what really happened. Three life lines run to the right and end at the people, where it
   is now; everything that happens gets a stamp on its line, and a slanted line shows how a message went. Right: the log,
   which knows nothing but the stamps. Tiles come from board.js. Drawn here, for this lab alone: the life lines, the clocks
   and counters, the stamps, the arrows from a line to its answer, and the cake. */
import { createStage as board } from '../../board.js';
import { BLOOD, FAIL, INK, PAPER, PINK, SOFT, YELLOW, blend, clamp, lerp, rgba } from '../../ink.js';
import { YEAR, clockTime, size } from './clocks.js';

export const PEOPLE = ['ana', 'ben', 'cem'], NAME = { ana: 'Ana', ben: 'Ben', cem: 'Cem' }, TONE = { ana: 0, ben: 1, cem: 2 };
const WHITE = [255, 255, 255], NIGHT = [8, 16, 26];

/* where everything stands, in units of the board. pen: the place of the newest stamp, col: how far the paper moves for the next one */
export const plan = (room) => (room.narrow
  ? { small: true, size: [8, 6], rows: [.6, 1.62, 2.64], pen: 5.26, col: 1.1, tile: [1.06, .68], clock: 6.36, r: .43, who: 7.42, log: { x: .05, y: 3.36, w: 7.3, row: .52, n: 5, stamp: 1.12 } }
  : { small: false, size: [14, 7], rows: [1.52, 3.56, 5.6], pen: 6.3, col: .98, tile: [.9, .64], clock: 7.38, r: .52, who: 8.42, log: { x: 9.72, y: .98, w: 3.72, row: .8, n: 7, stamp: 1 } });

/* s: { version, events: [{ id, who, stamp, text, of, coming, at: columns or back: units before now }], log: [lines], walls, ahead, peek: { ana: stamp }, now, shift, quick, flights: [{ k, line, a, b, t, no }], dots,
     late: [ids that are not in the log yet], focus, dim, hurt, arrows: [{ from, to, bad, dash, no }], look: { id, says: { id: 'yes' | 'no' | 'maybe' } }, tags: { id: words }, note: whose clock is meant, hide, cake, marks(L), press, crash, jolt } */
export function picture(s, room) {
  const L = plan(room); if (L.small && s.quick && s.version === 3) L.tile = [1.24, L.tile[1]]; s = { ...s, events: s.events.map((e) => (e.at === undefined ? e : { ...e, back: e.at * L.col })), shift: s.quick ? s.shift : s.shift * L.col }; const v = { L, s, size: L.size, quick: s.quick, crash: s.crash, jolt: s.jolt, trays: [], bricks: [], boxes: [], labels: [], marks: s.marks?.(L) || [], burst: s.burst }, has = (l, k) => !!l && l.includes(k), G = L.log;
  PEOPLE.forEach((p, i) => {
    if (!L.small) v.boxes.push({ k: p, kind: 'person', at: [L.who, L.rows[i] + .3], name: NAME[p], size: .92, act: 0, room: 1.7, press: s.press ? `say:${p}` : undefined, focus: has(s.focus, p) });
    v.trays.push({ k: 'clock/' + p, at: [L.clock - L.r, L.rows[i] - L.r], size: [2 * L.r, 2 * L.r], look: 'none' });
    /* numbers that run: the hand of a clock, and what a counter shows. A year is ten quick rounds of the hand */
    const add = (k, value) => v.labels.push({ k: `${k}/${p}`, at: [L.clock, L.rows[i]], value, show: () => '' }), seen = s.peek[p]; add('hand', s.walls[p] - (s.ahead[p] >= YEAR ? s.ahead[p] - 600 : 0)); if (s.version === 1) add('n', seen?.n || 0); if (s.version === 2) PEOPLE.forEach((q) => add('n' + q, seen?.seen[q] || 0));
  });
  v.labels.push({ k: 'paper', at: [0, 0], value: s.shift, show: () => '' });
  if (!s.hide) for (const e of s.events) {
    if (s.dots && !e.text) continue; const x = L.pen - e.back, y = L.rows[PEOPLE.indexOf(e.who)], [w, h] = L.tile, k = e.text || s.version === 3 ? 1 : .84; if (x < w * .52) continue;
    v.bricks.push({ k: 'e/' + e.id, e, at: [x - w * k / 2, y - h * k / 2], size: [w * k, h * k], tone: TONE[e.coming ? e.of.who : e.who], heat: e.text || e.coming ? .5 : .2, focus: has(s.focus, 'e/' + e.id), hurt: has(s.hurt, 'e/' + e.id), dim: has(s.dim, 'e/' + e.id), ...(e.of ? { from: 'e/' + e.of.id } : L.small ? { enter: 'drop' } : { from: e.who }), ...(s.quick ? { ms: 1 } : {}) });
  }
  const lines = s.log.filter((e) => !has(s.late, e.id)), heavy = (e) => size(s.version, e.stamp) > 100, room4 = G.n - (lines.some(heavy) ? 2 : 0), shown = lines.slice(-room4); let row = 0;
  v.trays.push({ k: 'log', at: [G.x, G.y], size: [G.w, G.row * G.n], slots: [1, G.n], inset: .05, ...(L.small ? {} : { name: 'The log', sub: 'sorted by the stamps' }) });
  for (const e of shown) { const n = heavy(e) ? 3 : 1; v.bricks.push({ k: 'log/' + e.id, line: e, on: 'log', i: row, span: [1, n], tone: TONE[e.who], heat: .3, from: 'e/' + e.id, ms: s.quick ? 460 : 640, focus: has(s.focus, 'log/' + e.id), hurt: has(s.hurt, 'log/' + e.id), dim: has(s.dim, 'log/' + e.id), press: s.press ? 'line:' + e.id : undefined }); row += n; }
  v.arrows = (s.arrows || []).filter((a) => shown.some((e) => e.id === a.from) && shown.some((e) => e.id === a.to)); return v;
}

/* ---------- the stamps ---------- */
/* one stamp in its box. dark: on a light ground */
function stamp(api, version, st, x, y, w, h, al = 1) {
  const { g, pad, words } = api, k = pad.k, cy = y + h / 2; if (w < 12) return; g.save(); g.globalAlpha *= al;
  if (version === 2) {
    const n = Object.keys(st.seen).length; if (n > 100) { crowd(g, x + 3, y + 3, w - 6, h - 6, n); g.restore(); return; }
    const gap = Math.max(1.5, 2 * k), cw = (w - 2 * gap) / 3, q = Math.min(h, cw * 1.5);
    PEOPLE.forEach((p, i) => { const v = st.seen[p] || 0, bx = x + i * (cw + gap), T = api.tone(TONE[p]); g.beginPath(); g.roundRect(bx, cy - q / 2, cw, q, 2.5 * k); g.fillStyle = v ? rgba(T) : 'rgba(6,11,17,.55)'; g.fill(); g.lineWidth = 1.2; g.strokeStyle = rgba(T, v ? 1 : .6); g.stroke(); const [t, z] = pad.fit(String(v), null, cw + 1, clamp(q * .62, 10.5, 19 * k), 700); if (t) { pad.font(700, z); g.textAlign = 'center'; g.fillStyle = v ? INK : PAPER; g.fillText(t, bx + cw / 2, cy + z * .36); } });
    g.restore(); return;
  }
  if (version === 1) { const z = clamp(h * .62, 11, 27 * k); words(String(st.n), x + w / 2, cy + z * .36, 700, z, PAPER, 'center'); g.restore(); return; }
  const t = clockTime(st.wall), more = version === 3 && st.more ? '+' + st.more : '', most = clamp(h * .5, 10.5, 16.5 * k), [t2, z] = pad.fit(t + more, st.wall >= YEAR / 2 ? '+1 y' : null, w - 2, most, 700); if (t2) { if (more && t2.endsWith(more)) { pad.font(700, z); const a = g.measureText(t).width, b = g.measureText(more).width, l = x + (w - a - b) / 2; words(t, l, cy + z * .36, 700, z, PAPER); words(more, l + a, cy + z * .36, 700, z, '#FFD9BF'); } else words(t2, x + w / 2, cy + z * .36, 700, z, PAPER, 'center'); }
  g.restore();
}
/* a stamp of 1,000 people: one small field for each */
function crowd(g, x, y, w, h, n) {
  const c = Math.ceil(Math.sqrt(n * w / h)), r = Math.ceil(n / c), cw = w / c, ch = h / r; for (let i = 0; i < n; i++) { g.fillStyle = i < 3 ? ['#8FC4FF', '#FFB98A', '#A8E0B0'][i] : i * 7 % 5 ? 'rgba(168,190,212,.62)' : 'rgba(196,214,230,.85)'; g.fillRect(x + (i % c) * cw, y + Math.floor(i / c) * ch, Math.max(1, cw - 1), Math.max(1, ch - 1)); }
}
/* the block of board.js has a side and a top: this is its front */
const front = (R, k) => { const d = clamp(Math.min(R.w, R.h) * .15, 1.5, 8 * k); return { x: R.x, y: R.y + d / 1.74, w: R.w - d, h: R.h - d / 1.74 }; };

/* ---------- the life lines, and how the messages went ---------- */
function under(api) {
  const { g, pad, view, X, Y, U, V, where } = api, { L, s } = view, k = pad.k, x1 = X(L.clock - L.r) - 3 * k, x0 = X(0) - 14 * k, paper = pad.get('c', 'paper'), shift = s.quick ? s.shift : paper?.now.value ?? s.shift;
  PEOPLE.forEach((p, i) => {
    const y = Y(L.rows[i]), T = api.tone(TONE[p]), f = g.createLinearGradient(x0, 0, x1, 0), h = V(L.tile[1]) * .5; f.addColorStop(0, rgba(T, 0)); f.addColorStop(.16, rgba(T, .07)); f.addColorStop(1, rgba(T, .13)); g.fillStyle = f; g.fillRect(x0, y - h, x1 - x0, 2 * h);
    const f2 = g.createLinearGradient(x0, 0, x1, 0); f2.addColorStop(0, rgba(T, 0)); f2.addColorStop(.16, rgba(T, .5)); f2.addColorStop(1, rgba(T, .9)); g.fillStyle = f2; g.fillRect(x0, y - 1, x1 - x0, 2);
    /* the holes in the paper show that it moves */
    g.fillStyle = 'rgba(6,11,17,.8)'; const st = L.col / 2, off = shift % st; for (let x = L.pen - off + st * .5; x > -.2; x -= st) for (const q of [-1, 1]) { g.globalAlpha = clamp((x + .2) / 1.4, 0, 1); g.fillRect(X(x) - 1.5 * k, y + q * (h - 4 * k) - 1.2 * k, 3 * k, 2.4 * k); } g.globalAlpha = 1;
  });
  if (s.hide) return;
  const edge = (R, dx, dy) => { const c = [R.x + R.w / 2, R.y + R.h / 2], t = Math.min(Math.abs((R.w / 2 + 3 * k) / (dx || 1e-6)), Math.abs((R.h / 2 + 3 * k) / (dy || 1e-6))); return [c[0] + dx * t, c[1] + dy * t]; };
  const way = (A, B, T, al, dash, head) => {
    const dx = B.x + B.w / 2 - A.x - A.w / 2, dy = B.y + B.h / 2 - A.y - A.h / 2, d = Math.hypot(dx, dy); if (d < 8) return; const a = edge(A, dx, dy), b = B.dot ? [B.x, B.y] : edge(B, -dx, -dy); if ((b[0] - a[0]) * dx + (b[1] - a[1]) * dy < 0) return;
    g.save(); g.globalAlpha = al; g.lineCap = 'round'; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.lineWidth = 5 * k; g.strokeStyle = 'rgba(6,11,17,.7)'; g.stroke(); if (dash) g.setLineDash([5 * k, 6 * k]); g.lineWidth = 2.2 * k; g.strokeStyle = rgba(T, .95); g.stroke(); g.setLineDash([]);
    if (head) { const r = 6 * k; g.translate(...b); g.rotate(Math.atan2(dy, dx)); g.beginPath(); g.moveTo(1, 0); g.lineTo(-r * 1.5, -r * .8); g.lineTo(-r * 1.5, r * .8); g.closePath(); g.fillStyle = rgba(T); g.lineWidth = 1.5; g.strokeStyle = 'rgba(6,11,17,.8)'; g.stroke(); g.fill(); } g.restore();
  };
  const alpha = (o) => (o ? o.now.a * (1 - .7 * (o.now.dim || 0)) : 1), box = (e) => ({ dot: true, x: X(L.pen - e.back), y: Y(L.rows[PEOPLE.indexOf(e.who)]), w: 0, h: 0 });
  for (const e of s.events) { if (!e.of) continue; const A = where('e/' + e.of.id), a = pad.get('b', 'e/' + e.of.id), b = pad.get('b', 'e/' + e.id), B = s.dots ? box(e) : where('e/' + e.id), dim = has(s.dim, 'e/' + e.id) ? .3 : 1; if (A && B) way(A, B, api.tone(TONE[e.of.who]), Math.min(alpha(a), s.dots ? dim : alpha(b)), e.guess, !s.dots); if (A && s.dots) { g.globalAlpha = dim * alpha(a); g.fillStyle = rgba(api.tone(TONE[e.who])); g.beginPath(); g.arc(B.x, B.y, 5.5 * k, 0, 7); g.fill(); g.lineWidth = 2 * k; g.strokeStyle = '#0B141D'; g.stroke(); g.globalAlpha = 1; } }
  /* a message on its way: the paper moves on below it, and so its way gets slanted */
  for (const f of s.flights || []) { const A = where('e/' + f.line), y = lerp(L.rows[PEOPLE.indexOf(f.a)], L.rows[PEOPLE.indexOf(f.b)], f.t), T = f.no ? FAIL : api.tone(TONE[f.a]); if (A) way(A, { dot: true, x: X(L.pen), y: Y(y), w: 0, h: 0 }, T, 1, f.no); }
}
const has = (l, k) => !!l && l.includes(k);

/* ---------- clocks and counters: what each machine knows right now ---------- */
function clock(api, p, i) {
  const { g, pad, view, X, Y, U, V, words } = api, { L, s } = view, k = pad.k, x = X(L.clock), y = Y(L.rows[i]), R = Math.min(U(L.r), V(L.r)), T = api.tone(TONE[p]), run = (n) => pad.get('c', `${n}/${p}`)?.now.value ?? 0, hot = pad.hot === `clock:${p}`, F = api.fs;
  const face = (w, h) => { g.fillStyle = 'rgba(3,7,11,.45)'; g.beginPath(); g.roundRect(x - w / 2 + 2 * k, y - h / 2 + 4 * k, w, h, 6 * k); g.fill(); const f = g.createLinearGradient(0, y - h / 2, 0, y + h / 2); f.addColorStop(0, '#0D1722'); f.addColorStop(.5, '#1B2937'); f.addColorStop(1, '#0D1722'); g.fillStyle = f; g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, 6 * k); g.fill(); g.lineWidth = 2 * k; g.strokeStyle = rgba(T, .9); g.stroke(); };
  /* a counter that rolls from one number to the next */
  const roll = (v, cx, h, z, color) => { const n = Math.floor(v + 1e-6), f = v - n; for (const [d, dy] of f > .002 ? [[n, -f], [n + 1, 1 - f]] : [[n, 0]]) words(String(d), cx, y + z * .36 + dy * h, 700, z, color, 'center'); };
  if (s.version === 1) { const w = R * 2, h = R * 1.75; face(w, h); g.save(); g.beginPath(); g.rect(x - w / 2, y - h / 2 + 2, w, h - 4); g.clip(); roll(run('n'), x, h, Math.min(h * .66, 34 * k), PAPER); g.restore(); return; }
  if (s.version === 2) {
    const w = R * 2.24, h = R * 1.75, cw = w / 3, n = Object.keys(s.peek[p].seen).length; face(w, h); if (n > 100) return crowd(g, x - w / 2 + 4 * k, y - h / 2 + 4 * k, w - 8 * k, h - 8 * k, n); g.save(); g.beginPath(); g.rect(x - w / 2, y - h / 2 + 2, w, h - 4); g.clip(); PEOPLE.forEach((q, j) => { const c = x - w / 2 + (j + .5) * cw, C = api.tone(TONE[q]); g.fillStyle = rgba(C, .16); g.fillRect(c - cw / 2 + 1.5, y - h / 2, cw - 3, h); roll(run('n' + q), c, h, clamp(h * .5, 10.5, 25 * k), rgba(blend(C, WHITE, .25))); }); g.restore(); return;
  }
  /* a round clock. What it is wrong by is red */
  const v = s.quick ? run('hand') : run('hand'), at = (t) => t / 60 * Math.PI * 2 - Math.PI / 2, wrong = s.ahead[p] || 0, far = wrong >= YEAR; g.fillStyle = 'rgba(3,7,11,.45)'; g.beginPath(); g.arc(x + 2 * k, y + 4 * k, R, 0, 7); g.fill();
  const f = g.createRadialGradient(x - R * .3, y - R * .4, R * .1, x, y, R); f.addColorStop(0, '#2B3D50'); f.addColorStop(1, '#101B26'); g.fillStyle = f; g.beginPath(); g.arc(x, y, R, 0, 7); g.fill();
  if (wrong) { const a = at(v), b = at(v - (far ? 600 : wrong)); g.fillStyle = far ? 'rgba(255,122,102,.4)' : 'rgba(255,122,102,.42)'; g.beginPath(); g.moveTo(x, y); g.arc(x, y, R * .94, Math.min(a, b), far ? Math.min(a, b) + 7 : Math.max(a, b)); g.closePath(); g.fill(); }
  g.lineWidth = 2.6 * k; g.strokeStyle = hot ? PAPER : rgba(T, .95); g.beginPath(); g.arc(x, y, R, 0, 7); g.stroke(); g.lineCap = 'round'; for (let j = 0; j < 12; j++) { const a = j / 12 * Math.PI * 2, l = j % 3 ? .88 : .78; g.lineWidth = (j % 3 ? 1.2 : 2) * k; g.strokeStyle = 'rgba(214,226,238,.75)'; g.beginPath(); g.moveTo(x + Math.cos(a) * R * l, y + Math.sin(a) * R * l); g.lineTo(x + Math.cos(a) * R * .93, y + Math.sin(a) * R * .93); g.stroke(); }
  const a = at(v); g.lineWidth = 3 * k; g.strokeStyle = PAPER; g.beginPath(); g.moveTo(x - Math.cos(a) * R * .16, y - Math.sin(a) * R * .16); g.lineTo(x + Math.cos(a) * R * .74, y + Math.sin(a) * R * .74); g.stroke(); g.fillStyle = PAPER; g.beginPath(); g.arc(x, y, 3.2 * k, 0, 7); g.fill(); g.lineCap = 'butt';
  if (L.small) return; const [t2, z] = pad.fit(reading(s, p), null, U(1.5), F * 1.02, 700); if (t2) words(t2, x, y + R + z * 1.25, 700, z, PAPER, 'center');
  if (wrong) { const t = far ? 'a year ahead' : `${Math.abs(wrong)} s ${wrong < 0 ? 'slow' : 'fast'}`, y2 = y + R + z * 2.6; if (s.note === p) api.plate(t, x, y2 - z * .3, z * .95, PINK, BLOOD); else words(t, x, y2, 600, z * .92, '#FFB3A4', 'center'); }
}
/* what this machine would write down now: in v3 that is the highest time it knows, and that can be more than its clock shows */
function reading(s, p) { const seen = s.peek[p], higher = s.version === 3 && seen && seen.wall >= Math.floor(s.walls[p]); return higher ? clockTime(seen.wall) + (seen.more && seen.wall < YEAR / 2 ? `+${seen.more}` : '') : clockTime(s.walls[p]); }

/* ---------- the cake: a plate with crumbs, or the rest of the slice ---------- */
function cake(api, x, y, z, slice) {
  const { g } = api; g.save(); g.translate(x, y); g.fillStyle = '#C9D6E2'; g.strokeStyle = 'rgba(6,11,17,.6)'; g.lineWidth = 1; g.beginPath(); g.ellipse(0, 0, z, z * .3, 0, 0, 7); g.fill(); g.stroke(); g.fillStyle = 'rgba(70,92,114,.5)'; g.beginPath(); g.ellipse(0, -z * .03, z * .68, z * .17, 0, 0, 7); g.fill();
  g.fillStyle = '#C98F62'; for (const [a, b, r] of slice ? [[.62, -.02, .07], [.75, .06, .05]] : [[-.34, .02, .12], [.02, .08, .09], [.34, -.04, .13], [.12, -.1, .08], [-.12, -.12, .07], [-.02, -.02, .05]]) { g.beginPath(); g.arc(a * z, b * z, r * z, 0, 7); g.fill(); }
  if (slice) { const h = z * 1.02, w = z * .7; g.beginPath(); g.moveTo(-w, -z * .06); g.lineTo(w * .7, -z * .02); g.lineTo(w * .7, -h * .8); g.lineTo(-w, -h * .95); g.closePath(); g.fillStyle = '#D9A273'; g.fill(); g.stroke(); g.fillStyle = '#FFF3E4'; g.fillRect(-w + .5, -h * .56, w * 1.7 - 1, h * .13); g.beginPath(); g.moveTo(-w, -h * .95); g.lineTo(w * .7, -h * .8); g.lineTo(w * .7, -h); g.quadraticCurveTo(0, -h * 1.3, -w, -h * 1.16); g.closePath(); g.fillStyle = '#F3A9A0'; g.fill(); g.stroke(); g.fillStyle = '#FF6B57'; g.beginPath(); g.arc(-w * .45, -h * 1.24, z * .13, 0, 7); g.fill(); g.stroke();
    /* somebody has had a bite */ g.fillStyle = '#121E2A'; for (const [a, b, r] of [[.74, -.72, .2], [.76, -.42, .17]]) { g.beginPath(); g.arc(w * a * 1.02, h * b * 1.1, r * z, 0, 7); g.fill(); } }
  g.restore();
}

/* ---------- what stands on the tiles, and the rest ---------- */
/* what was written stands above its stamp. From right to left, so that the newest words have the most room; an arrow that comes in from above stays free */
function bubbles(api) {
  const { g, pad, view, where, X, U } = api, { L, s } = view, k = pad.k; if (L.small || s.hide) return;
  for (const p of PEOPLE) {
    let limit = X(L.clock - L.r) - 5 * k; for (const e of s.events.filter((n) => n.who === p && !(s.dots && !n.text)).sort((a, b) => a.back - b.back)) {
      const R = where('e/' + e.id), o = pad.get('b', 'e/' + e.id); if (!R || !o) continue; if (!e.text) { limit = Math.min(limit, R.x - 24 * k); continue; }
      const [t, z] = pad.fit(e.text, null, U(2.6), api.fs * .96, 600), q = R.x + R.w * .3; if (!t) continue; const w = (pad.font(600, z), g.measureText(t).width) + z, x = Math.max(3, Math.min(R.x, limit - w)), y = R.y - z * 1.3; if (x + w < q + z * .7 || x > q || R.x + R.w < 0) continue; limit = x - 6 * k;
      g.globalAlpha = o.now.a * (1 - .66 * (o.now.dim || 0)); g.fillStyle = '#26374A'; g.strokeStyle = 'rgba(168,196,224,.45)'; g.lineWidth = 1; g.beginPath(); g.roundRect(x, y - z * .82, w, z * 1.62, z * .5); g.fill(); g.stroke(); g.beginPath(); g.moveTo(q - z * .4, y + z * .74); g.lineTo(q, y + z * 1.25); g.lineTo(q + z * .45, y + z * .74); g.closePath(); g.fill(); g.textAlign = 'left'; g.fillStyle = PAPER; g.fillText(t, x + z * .5, y + z * .36); g.globalAlpha = 1;
    }
  }
}
function tile(api, o) {
  const { g, pad, view, words, where, U } = api, { L, s } = view, it = o.it, R = where(o.key), k = pad.k, al = o.now.a * (1 - .66 * (o.now.dim || 0)); if (!R || al < .04 || R.x + R.w < 0) return; const f = front(R, k), F = api.fs; g.save(); g.globalAlpha = al;
  if (it.e) {
    const e = it.e, in4 = L.small ? 1 : 3 * k; stamp(api, s.version, e.stamp, f.x + in4, f.y + 2 * k, f.w - 2 * in4, f.h - 4 * k);
    g.restore(); return;
  }
  const e = it.line, sw = Math.min(U(L.log.stamp), f.w * .36), many = size(s.version, e.stamp) > 100, tag = s.tags?.[e.id], T = rgba(blend(api.tone(TONE[e.who]), WHITE, .3));
  if (many) { const z = clamp(F, 10.5, 17 * k); crowd(g, f.x + 5 * k, f.y + 5 * k, f.w - 10 * k, f.h - z * 1.9 - 6 * k, size(s.version, e.stamp)); words(`${NAME[e.who]}: ${e.text}`, f.x + 6 * k, f.y + f.h - z * .55, 700, z, PAPER); words(`${size(s.version, e.stamp).toLocaleString('en-US')} numbers`, f.x + f.w - 6 * k, f.y + f.h - z * .55, 700, z, '#FFB3A4', 'right'); g.restore(); return; }
  stamp(api, s.version, e.stamp, f.x + 5 * k, f.y + 3 * k, sw - 8 * k, f.h - 6 * k); g.fillStyle = 'rgba(6,11,17,.45)'; g.fillRect(f.x + sw, f.y + f.h * .16, 1.2, f.h * .68);
  const tx = f.x + sw + 7 * k; let end = f.x + f.w - 6 * k; const says = s.look?.says[e.id], r = clamp(f.h * .27, 6.5, 12 * k); if (s.look?.id === e.id) end -= 0; if (says) { const bx = end - r; if (says === 'yes') pad.check(bx, f.y + f.h / 2, r); else if (says === 'no') pad.cross(bx, f.y + f.h / 2, r); else { g.fillStyle = '#24313E'; g.beginPath(); g.arc(bx, f.y + f.h / 2, r, 0, 7); g.fill(); g.lineWidth = 1.3; g.strokeStyle = PAPER; g.stroke(); const z = Math.max(10.5, r * 1.3); pad.font(700, z); g.textAlign = 'center'; g.fillStyle = PAPER; g.fillText('?', bx, f.y + f.h / 2 + z * .36); } end = bx - r - 4 * k; }
  if (tag) { const z = Math.max(10.5, F * .82); pad.font(700, z); const w = g.measureText(tag).width + z * .95; g.globalAlpha = o.now.a; api.plate(tag, end - w / 2, f.y + f.h / 2, z, PINK, BLOOD); g.globalAlpha = al; end -= w + 5 * k; }
  const z0 = clamp(f.h * .4, 10.5, F * .93), name = NAME[e.who]; pad.font(700, z0); const nw = g.measureText(name).width + z0 * .5; pad.font(600, z0); const [t, z] = pad.fit(e.text, null, end - tx - nw, z0, 600); if (t) { words(name, tx, f.y + f.h / 2 + z0 * .36, 700, z0, T); words(t, tx + nw, f.y + f.h / 2 + z0 * .36, 600, z, PAPER); } else { const [t3, z3] = pad.fit(e.text, null, end - tx, z0, 600); if (t3) words(t3, tx, f.y + f.h / 2 + z3 * .36, 600, z3, PAPER); }
  g.restore();
}

function over(api) {
  const { g, pad, view, X, Y, U, V, words, where } = api, { L, s } = view, k = pad.k, F = api.fs, G = L.log;
  PEOPLE.forEach((p, i) => { clock(api, p, i); if (s.press && s.version % 3 === 0) { const r = U(L.r); pad.hit(`clock:${p}`, X(L.clock) - r, Y(L.rows[i]) - r, 2 * r, 2 * r); } if (L.small) { const x = X(L.who), y = Y(L.rows[i]), T = rgba(blend(api.tone(TONE[p]), WHITE, .3)), t = s.version % 3 ? null : pad.fit(reading(s, p), '+1 year', U(1.12), F, 600); words(NAME[p], x, t ? y - 1 : y + F * .36, 700, F, T, 'center'); if (t?.[0]) words(t[0], x, y + F * 1.02, 600, t[1], s.ahead[p] ? '#FFB3A4' : PAPER, 'center'); if (s.press) pad.hit(`say:${p}`, x - U(.55), y - V(.45), U(1.1), V(.9)); } });
  if (s.cake) { const i = PEOPLE.indexOf(s.cake[0]); if (!L.small) for (const j of new Set([0, i])) cake(api, X(L.who + .72), Y(L.rows[j] + .4), Math.min(U(.42), 32 * k), j === i && s.cake[1] === 'slice'); }
  if (!L.small) words('What really happened', X(.05), Y(.52), 700, F, s.hide ? SOFT : PAPER); if (s.hide) { const y = Y(L.rows[1]); api.plate('Nobody sees this side', X((L.clock - L.r) / 2), y, F * 1.25, '#24313E', PAPER); }
  bubbles(api);
  /* a tile that flies covers what stands on the tiles below it */
  const all = pad.all('b'), flying = all.filter((o) => (o.now.up || 0) > .02).map((o) => where(o.key));
  for (const o of [...all].sort((p, q) => (p.now.up || 0) - (q.now.up || 0))) { if (flying.length && !(o.now.up > .02)) { g.save(); g.beginPath(); g.rect(0, 0, pad.W, pad.H); for (const r of flying) g.rect(r.x, r.y, r.w, r.h); g.clip('evenodd'); tile(api, o); g.restore(); } else tile(api, o); if (o.it.press !== undefined && pad.hot === o.it.press) { const r = where(o.key); g.strokeStyle = PAPER; g.lineWidth = 1.8; g.strokeRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2); } }
  /* from a line to the line that needs it. It has to point down */
  for (const a of view.arrows) {
    const A = where('log/' + a.from), B = where('log/' + a.to), o = pad.get('b', 'log/' + a.to), o1 = pad.get('b', 'log/' + a.from); if (!A || !B || !o || !o1) continue; const al = Math.min(o.now.a, o1.now.a), x = Math.max(A.x + A.w, B.x + B.w) + 2 * k, y1 = A.y + A.h * .56, y2 = B.y + B.h * (a.bad ? .5 : .44), out = Math.min(U(L.small ? .5 : .44), 12 * k + Math.abs(y2 - y1) * .22), T = a.bad ? FAIL : a.dash ? [190, 206, 222] : [226, 238, 248], lw = (a.bad ? 3.2 : 2.2) * Math.max(.8, k);
    g.save(); g.globalAlpha = al; const path = () => { g.beginPath(); g.moveTo(x, y1); g.bezierCurveTo(x + out * 1.3, y1, x + out * 1.3, y2, x + 7 * k, y2); }; path(); g.lineWidth = lw * 2.2; g.strokeStyle = 'rgba(6,11,17,.75)'; g.stroke(); if (a.dash) g.setLineDash([4 * k, 5 * k]); path(); g.lineWidth = lw; g.strokeStyle = rgba(T); g.stroke(); g.setLineDash([]);
    if (!a.no) { const r = (a.bad ? 6.6 : 5.4) * Math.max(.85, k); g.fillStyle = rgba(T); g.beginPath(); g.moveTo(x, y2); g.lineTo(x + r * 1.5, y2 - r * .85); g.lineTo(x + r * 1.5, y2 + r * .85); g.closePath(); g.fill(); } const mx = x + out * .98, my = (y1 + y2) / 2, r = 8.5 * Math.max(.85, k); if (a.no) pad.cross(mx, my, r); else if (a.dash) { g.fillStyle = PAPER; g.beginPath(); g.arc(mx, my, r, 0, 7); g.fill(); const z = Math.max(10.5, r * 1.4); pad.font(700, z); g.textAlign = 'center'; g.fillStyle = INK; g.fillText('?', mx, my + z * .36); } g.restore();
  }
  for (const f of s.flights || []) { const i = PEOPLE.indexOf(f.a), j = PEOPLE.indexOf(f.b), x = X(L.pen), R = 13 * clamp(k, .8, 1.6); for (let q = 0; q < 6; q++) { const t = f.t - q * .05; if (t < 0) break; pad.light(f.no ? 'fail' : 'ask', x, Y(lerp(L.rows[i], L.rows[j], t)), R * (1 - q * .1), (1 - q / 6) * .95); } }
}
export const createStage = (canvas, o) => board(canvas, { ...o, under, over });
