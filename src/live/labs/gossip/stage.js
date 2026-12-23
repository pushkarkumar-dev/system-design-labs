/* What this lab draws: servers in a circle, each with its own list in front of it, and the messages that cross the middle.
   Only the pad and the frame come from board.js.

   view.cards  [{ k, name, cells, state: 'on' | 'off' | 'ice', tag: [words, tone], say: [words, tone], gold, dim, press, act }]
               cells: one lamp for each server: { s: -1 unknown | 0 alive | 1 suspect | 2 dead, n: its number, left: 0..1 of its time, lie: not true, gold, at: ms }
               waits: news that this server still tells: [[server, s, n, 0..1 how much of it is left]]
   view.flies  [{ k, from, to, kind: 'list' | 'ask' | 'yes' | 'help' | 'want', news: [[server, s, n]], text, hot, lost, stay, dim, ms, wait } or with t: 0..1 under traffic]
   view.core   { big, words, sub, tone }        the number in the middle. count: 'dark' | 'lit' | 'lies' counts the lamps instead, while they change
   view.crowd  { cells: [{ s, at }], fat }      a hundred servers as dots, in place of the cards
   view.cut    true: the network is in two halves
   `at` and `wait` count from the moment when the picture comes. */
import { createStage as board } from '../../board.js';
import { BLOOD, EASE, FAIL, GOOD, INK, PAPER, PINK, SHADE, SOFT, YELLOW, blend, clamp, lerp, rgba } from '../../ink.js';
import { machine } from '../../machines.js';

const NIGHT = [9, 17, 27], WHITE = [255, 255, 255], BLUE = [116, 178, 244], ORANGE = [255, 172, 92], RED = [236, 92, 74], ICE = [196, 226, 246], TONES = { good: GOOD, bad: FAIL, plain: [236, 238, 239] };
const FAIL_LINE = rgba(blend(FAIL, WHITE, .12));
const PLATES = { plain: [PAPER, INK], bad: [PINK, BLOOD], gold: [YELLOW, INK], dark: [SHADE, '#E3E8EC'], ice: ['#CFE6F5', '#12304A'], maybe: ['#FFC98F', '#3B1F05'] };

export function createStage(canvas, o = {}) {
  let snap = true, t0 = 0, last = null, before = new Map(); const pops = new Map(), beats = new Map(), burn = new Map();
  const since = (pad) => (snap || pad.calm ? 1e9 : (pad.time - t0) * 1000);

  /* ---------- where everything stands ---------- */
  function plan(pad, n) {
    const { W, H, narrow } = pad, k = pad.k, mx = narrow ? 8 : 16 * k, my = narrow ? 8 : 12 * k; let lamp, cw, ch, m, z;
    if (narrow) { cw = (W - 2 * mx - 10) / 3; lamp = (cw - 9) / 8; z = 11; ch = z * 1.5 + lamp * 1.22 + 7; m = 0; } else { lamp = clamp(Math.min(W / 46.5, H / 17.5), 11.8, 34); z = Math.max(11, lamp * .84); m = lamp * 2.6; cw = lamp * 8 + m + lamp * .8; ch = z * 1.5 + lamp * 1.22 + lamp * .7; }
    const cx = W / 2, cy = H / 2, rx = W / 2 - mx - cw / 2, ry = H / 2 - my - ch / 2, spot = (i) => { const a = (-135 + i * 360 / n) * Math.PI / 180; if (narrow && n === 8) { const [c, r] = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]][i]; return [cx + c * rx, cy + r * ry]; } return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; };
    return { cx, cy, cw, ch, lamp, m, z, k, narrow, at: Array.from({ length: n }, (_, i) => spot(i)) };
  }
  /* a hundred dots on three ovals, so that the middle stays free */
  function crowd(pad, n) {
    const { W, H } = pad, k = pad.k, rx = W / 2 - 20 * k, ry = H / 2 - 18 * k, at = [], size = clamp(Math.min(H / 21, W / 38), 7, 26); const rings = [.42, .33, .25]; let left = n; rings.forEach((part, r) => { const c = r === 2 ? left : Math.round(n * part); left -= c; for (let i = 0; i < c; i++) { const a = (i + r * .37) / c * Math.PI * 2 - Math.PI / 2, q = 1 - r * .2; at.push([W / 2 + Math.cos(a) * rx * q, H / 2 + Math.sin(a) * ry * q]); } });
    return { cx: W / 2, cy: H / 2, cw: size, ch: size, lamp: size, k, narrow: pad.narrow, at };
  }
  /* the way of a message: out of one card, past the middle, into another card. There and back are two lanes */
  function way(P, from, to) {
    const A = P.at[from], B = P.at[to]; if (!A || !B) return null; const dx = B[0] - A[0], dy = B[1] - A[1], len = Math.hypot(dx, dy) || 1, lane = (P.m === undefined ? 0 : 8) * P.k, pull = P.m === undefined ? .8 : .34;
    const C = [P.cx + ((A[0] + B[0]) / 2 - P.cx) * pull - dy / len * lane, P.cy + ((A[1] + B[1]) / 2 - P.cy) * pull + dx / len * lane];
    const edge = (Q) => { const ex = C[0] - Q[0], ey = C[1] - Q[1], s = Math.min(1, Math.min((P.cw / 2 + 2) / Math.max(1e-3, Math.abs(ex)), (P.ch / 2 + 2) / Math.max(1e-3, Math.abs(ey)))); return [Q[0] + ex * s, Q[1] + ey * s]; }, a = edge(A), b = edge(B);
    return { a, b, c: C, at: (t) => { const u = 1 - t; return [u * u * a[0] + 2 * u * t * C[0] + t * t * b[0], u * u * a[1] + 2 * u * t * C[1] + t * t * b[1]]; } };
  }

  /* ---------- one lamp ---------- */
  function lamp(api, x, y, w, h, c, name, { alpha = 1, key = '' } = {}) {
    const { g, words, pad } = api, r = Math.min(3 * pad.k, w * .2); g.globalAlpha = alpha; const box = (dx = 0, dy = 0, dw = 0, dh = 0) => { g.beginPath(); g.roundRect(x + dx, y + dy, w + dw, h + dh, r); };
    if (c.s < 0) { box(.5, .5, -1, -1); g.fillStyle = 'rgba(4,9,14,.55)'; g.fill(); g.strokeStyle = 'rgba(150,184,218,.32)'; g.lineWidth = 1; g.stroke(); g.globalAlpha = 1; return; }
    const T = c.s === 0 ? BLUE : c.s === 1 ? ORANGE : RED, pop = pops.has(key) ? Math.max(0, 1 - (pad.time - pops.get(key)) / .5) : 0; if (pops.has(key) && !pop) pops.delete(key);
    box(); if (c.s === 1) { g.fillStyle = rgba(blend(NIGHT, T, .28)); g.fill(); g.save(); g.clip(); const left = clamp(c.left ?? 1, 0, 1); g.fillStyle = rgba(blend(NIGHT, T, .86)); g.fillRect(x, y + h * (1 - left), w, h * left); g.restore(); } else { const f = g.createLinearGradient(0, y, 0, y + h); f.addColorStop(0, rgba(blend(NIGHT, T, c.s ? .8 : .62))); f.addColorStop(1, rgba(blend(NIGHT, T, c.s ? .6 : .42))); g.fillStyle = f; g.fill(); }
    if (pop) { box(); g.fillStyle = rgba(WHITE, pop * pop * .8); g.fill(); }
    if (c.s === 2) { g.strokeStyle = 'rgba(255,214,206,.5)'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(x + w * .16, y + h * .84); g.lineTo(x + w * .84, y + h * .16); g.stroke(); }
    box(.5, .5, -1, -1); g.strokeStyle = rgba(blend(T, WHITE, .35), .7); g.lineWidth = 1; g.stroke();
    /* a notch for each time that a server has objected */
    const z = Math.max(10.6, Math.min(h * .72, w * .84)); if (name) words(name, x + w / 2, y + h / 2 + z * .36 + (c.n ? h * .05 : 0), 700, z, '#fff', 'center');
    if (c.n) { g.fillStyle = PAPER; const many = Math.min(3, c.n), q = w * .2; for (let i = 0; i < many; i++) g.fillRect(x + w / 2 - many * q / 2 + i * q + q * .12, y + 1, q * .76, Math.max(2, h * .11)); }
    if (c.lie || c.gold) { g.strokeStyle = c.gold ? YELLOW : FAIL_LINE; g.lineWidth = clamp(2.2 * pad.k, 1.8, 3.4); g.beginPath(); g.roundRect(x - 1.5, y - 1.5, w + 3, h + 3, r + 1.5); g.stroke(); } g.globalAlpha = 1;
  }
  /* which of its two faces a lamp shows: the old one until the message has come */
  function face(pad, key, c) { const old = before.get(key); if (c.at !== undefined && since(pad) < c.at && old) return old; const p = shown.get(key); if (p && !snap && (p.s !== c.s || p.n !== c.n)) pops.set(key, pad.time); shown.set(key, c); return c; }
  const shown = new Map();

  /* ---------- one server and its list ---------- */
  function card(api, P, c, i) {
    const { g, pad, words, plate } = api, [x0, y0] = P.at[i], w = P.cw, h = P.ch, x = x0 - w / 2, y = y0 - h / 2, off = c.state === 'off', ice = c.state === 'ice', k = P.k, r = 7 * k; g.globalAlpha = c.dim ? .42 : 1; const al = g.globalAlpha;
    g.fillStyle = 'rgba(3,7,11,.5)'; g.beginPath(); g.roundRect(x + 2 * k, y + 4 * k, w, h, r); g.fill(); g.beginPath(); g.roundRect(x, y, w, h, r); const f = g.createLinearGradient(0, y, 0, y + h); f.addColorStop(0, off ? '#10171F' : ice ? '#4A7492' : '#1B2A39'); f.addColorStop(1, off ? '#0C1219' : ice ? '#2C5470' : '#131F2B'); g.fillStyle = f; g.fill();
    if (off) g.setLineDash([5 * k, 5 * k]); g.lineWidth = c.gold ? 2.6 * k : 1.3; g.strokeStyle = c.gold ? YELLOW : off ? 'rgba(150,170,190,.35)' : ice ? rgba(ICE, .9) : 'rgba(150,184,218,.42)'; g.stroke(); g.setLineDash([]);
    if (c.press !== undefined) { pad.hit(c.press, x, y, w, h); if (pad.hot === c.press) { g.strokeStyle = PAPER; g.lineWidth = 2; g.stroke(); } }
    const lx = x + (P.m ? P.m + P.lamp * .35 : 4.5), ly = y + h - P.lamp * 1.22 - (P.m ? P.lamp * .36 : 4), z = P.z;
    if (P.m) { const s = P.m / 58, beat = beats.has(c.k) ? Math.exp(-(pad.time - beats.get(c.k)) * 4) : 0; g.save(); g.translate(x + P.m * .56, y + h - P.lamp * .52); g.scale(s, s); machine(g, 'app', 0, 0, { t: pad.calm || ice ? i : pad.time + i * 3.1, act: off || ice ? 0 : c.act ?? .3, pulse: ice ? .5 : beat, off, hot: 0, fill: 0 }); g.restore(); g.globalAlpha = al; }
    const nw = words(c.name, lx, y + z * 1.28 + (P.m ? P.lamp * .12 : 0), 700, z, off ? '#95A2AE' : PAPER); if (c.tag) { const [b, t] = PLATES[c.tag[1]] || PLATES.plain, room = x + w - lx - nw - 6 * k, zt = Math.max(10.5, z * .84); pad.font(700, zt); if (g.measureText(c.tag[0]).width + zt * .95 <= room) plate(c.tag[0], x + w - 5 * k, y + z * .94 + (P.m ? P.lamp * .1 : 0), zt, b, t, 1); }
    (c.waits || []).slice(0, 3).forEach(([about, s, n, left], i) => { const q = P.lamp * (P.m ? .86 : .92), cx = x + w - (P.m ? P.lamp * .42 : 5) - (i + 1) * (q + 3 * k), cy = y + (P.m ? P.lamp * .2 : 3); lamp(api, cx, cy, q, q * 1.06, { s, n, left: 1 }, String(about + 1), { alpha: al }); g.fillStyle = PAPER; g.globalAlpha = al * .9; g.fillRect(cx, cy + q * 1.06 + 1.5, q * clamp(left, 0, 1), Math.max(1.5, 2 * k)); g.globalAlpha = al; });
    c.cells.forEach((cell, j) => lamp(api, lx + j * P.lamp + .7, ly, P.lamp - 1.4, P.lamp * 1.22, face(pad, c.k + ':' + j, cell), String(j + 1), { alpha: al * (off ? .3 : 1), key: c.k + ':' + j })); g.globalAlpha = 1;
  }
  function bubble(api, P, c, i) {
    if (!c.say) return; const { pad, plate, fs, g } = api, [x, y] = P.at[i], at = c.say[2] ?? 0; if (since(pad) < at) return; const z = Math.max(11, fs * .98), up = y > P.cy + 2 || Math.abs(y - P.cy) <= 2, by = up ? y - P.ch / 2 - z * .95 : y + P.ch / 2 + z * .95, [b, t] = PLATES[c.say[1]] || PLATES.plain; pad.font(700, z); const w = g.measureText(c.say[0]).width + z; plate(c.say[0], clamp(x, w / 2 + 4, pad.W - w / 2 - 4), by, z, b, t);
  }

  /* ---------- what flies ---------- */
  function token(api, P, f, x, y, alpha) {
    const { g, pad, words, plate, fs } = api, k = P.k, news = f.news || []; g.globalAlpha = alpha;
    if (f.kind === 'list') { const n = news.length ? Math.max(...news.map((q) => q[0])) + 1 : 8, q = clamp(P.lamp * .44, 3.6, 11), w = 8 * q + 5, h = q * 1.45 + 5; g.fillStyle = 'rgba(7,13,20,.94)'; g.strokeStyle = f.hot ? 'rgba(236,244,252,.95)' : 'rgba(150,184,218,.6)'; g.lineWidth = f.hot ? 1.6 : 1; g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, 3); g.fill(); g.stroke(); const has = new Map(news.map((q) => [q[0], q[1]])); for (let i = 0; i < Math.max(8, Math.min(8, n)); i++) { const s = has.get(i); g.fillStyle = s === undefined ? 'rgba(150,184,218,.14)' : rgba(s === 0 ? blend(NIGHT, BLUE, .82) : s === 1 ? ORANGE : RED); g.fillRect(x - w / 2 + 2.5 + i * q + .5, y - h / 2 + 2.5, q - 1, h - 5); } g.globalAlpha = 1; return; }
    const r = clamp(P.lamp * .56, 7, 15); if (f.kind === 'yes') pad.check(x, y, r); else if (f.kind === 'help' || f.kind === 'want') plate(f.kind === 'want' ? 'list?' : `${f.about + 1}?`, x, y, Math.max(10.8, P.lamp * .8), SHADE, '#E3E8EC'); else { g.fillStyle = SHADE; g.strokeStyle = 'rgba(160,206,255,.9)'; g.lineWidth = 1.4; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke(); words('?', x, y + r * .56, 700, Math.max(10.8, r * 1.5), PAPER, 'center'); }
    news.slice(0, 3).forEach(([about, s, n], i) => lamp(api, x + r + 2 + i * (P.lamp * .98), y - P.lamp * .58, P.lamp * .94, P.lamp * 1.16, { s, n, left: 1 }, String(about + 1), { alpha })); g.globalAlpha = 1;
    if (f.text) { const z = Math.max(10.8, fs * .94), lost = f.lost && f.p > .5, [b, t] = lost ? PLATES.bad : PLATES[f.tone || 'dark']; g.globalAlpha = alpha; plate(lost && f.lost !== true ? f.lost : f.text, x, y - r - z * .95, z, b, t); g.globalAlpha = 1; }
  }
  function flies(api, P) {
    const { g, pad } = api, now = since(pad), crowded = !!api.view.crowd;
    for (const f of api.view.flies || []) {
      let p = f.t; if (p === undefined) p = f.loop ? (((pad.calm ? 0 : pad.time * 1000) + (f.wait || 0)) % f.loop) / (f.ms || 700) : (now - (f.wait || 0)) / (f.ms || 700); if (p <= 0) continue; const w = way(P, f.from, f.to); if (!w) continue; const end = f.lost ? .82 : 1, done = p >= 1, e = Math.min(1, f.t === undefined ? EASE.glide(clamp(p, 0, 1)) : p) * end;
      if (crowded) { if (p >= 1.6) continue; const [x1, y1] = w.at(Math.max(0, e - .4)), [x2, y2] = w.at(e); g.globalAlpha = (f.fat ? .85 : .6) * clamp(1.6 - p, 0, 1); g.lineCap = 'round'; g.lineWidth = (f.fat ? 3 : 1.4) * P.k; g.strokeStyle = f.fat ? 'rgba(150,204,255,.9)' : 'rgba(210,228,244,.9)'; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.lineCap = 'butt'; g.globalAlpha = 1; continue; }
      if (!f.quiet) { g.strokeStyle = f.lost ? 'rgba(255,122,102,.5)' : 'rgba(160,206,255,.36)'; g.lineWidth = 1.6 * P.k; g.beginPath(); const [mx, my] = w.at(0); g.moveTo(mx, my); for (let i = 1; i <= 14; i++) { const [qx, qy] = w.at(e * i / 14); g.lineTo(qx, qy); } if (done && !f.stay) g.setLineDash([4 * P.k, 5 * P.k]); g.stroke(); g.setLineDash([]); }
      if (done && !f.stay && f.t === undefined) { if (!f.told) { f.told = true; if (snap) ; else if (f.lost) { const [x, y] = w.at(end); pad.burst(x, y, 9); } else { const c = api.view.cards?.[f.to]; if (c) beats.set(c.k, pad.time); } } if (f.lost) { const [x, y] = w.at(end); pad.cross(x, y, clamp(P.lamp * .5, 6, 12)); } continue; }
      if (f.hot !== false && !done) for (let i = 0; i < 6; i++) { const q = e - i * .035; if (q < 0) break; const [lx, ly] = w.at(q); pad.light(f.kind === 'yes' ? 'back' : 'ask', lx, ly, clamp(P.lamp * .8, 8, 18) * (1 - i * .1), (1 - i / 6) * .7); }
      const [x, y] = w.at(e); f.p = p; token(api, P, f, x, y, (f.dim ? .42 : 1) * (f.t !== undefined && p > .92 ? clamp((1.02 - p) * 10, 0, 1) : 1));
    }
  }

  /* ---------- the middle ---------- */
  function count(view, what) { let n = 0; if (view.crowd) { view.crowd.cells.forEach((_, i) => { if (shown.get('c' + i)?.s >= 0) n++; }); return n; } for (const c of view.cards) if (c.state !== 'off') c.cells.forEach((_, j) => { const l = shown.get(c.k + ':' + j); if (l && (what === 'dark' ? l.s < 0 : l.lie)) n++; }); return n; }
  function core(api, P) {
    let c = api.view.core; if (!c || since(api.pad) < (c.at || 0)) return; if (c.count) { const n = count(api.view, c.count); c = { ...c, big: n, tone: c.count === 'lit' ? (n === api.view.crowd.cells.length ? 'good' : 'plain') : n ? (c.count === 'lies' ? 'bad' : 'plain') : 'good', words: n === 1 ? c.one || c.words : c.words }; }
    const { g, pad, words, fs } = api, T = rgba(blend(TONES[c.tone] || TONES.plain, WHITE, .25)), size = clamp(Math.min(pad.H * .17, pad.W * .11), 26, 104) * (c.small ? .6 : 1), y = P.cy + (c.words ? -size * .02 : size * .3), glow = pad.narrow ? 50 : 96 * P.k; const s = g.createRadialGradient(P.cx, P.cy, 4, P.cx, P.cy, glow); s.addColorStop(0, 'rgba(11,20,30,.92)'); s.addColorStop(1, 'rgba(11,20,30,0)'); g.fillStyle = s; g.fillRect(P.cx - glow, P.cy - glow, glow * 2, glow * 2);
    if (c.big !== undefined) words(String(c.big), P.cx, y, 800, size, T, 'center'); const z = Math.max(11, fs * 1.02); if (c.words) words(c.words, P.cx, y + z * 1.5, 600, z, PAPER, 'center'); if (c.sub) words(c.sub, P.cx, y + z * 2.85, 500, Math.max(10.8, z * .92), SOFT, 'center');
  }
  function cut(api, P) {
    const { g, pad } = api, a = [0, (P.at[0][1] + P.at.at(-1)[1]) / 2], n = P.at.length / 2, b = [pad.W, (P.at[n - 1][1] + P.at[n][1]) / 2], steps = 22; g.lineJoin = 'round'; for (const [w, c] of [[9 * P.k, 'rgba(5,9,14,.9)'], [2.4 * P.k, rgba(FAIL, .95)]]) { g.beginPath(); for (let i = 0; i <= steps; i++) { const t = i / steps, q = i % 2 ? 7 * P.k : -7 * P.k; g.lineTo(lerp(a[0], b[0], t), lerp(a[1], b[1], t) + (i && i < steps ? q : 0)); } g.strokeStyle = c; g.lineWidth = w; g.stroke(); }
  }

  /* the table around which they sit */
  function table(api, P, rx, ry) {
    const { g } = api, k = P.k, line = (q) => { g.beginPath(); g.ellipse(P.cx, P.cy, rx * q, ry * q, 0, 0, 7); }; g.save(); g.translate(P.cx, P.cy); g.scale(1, ry / rx); g.translate(-P.cx, -P.cy); const f = g.createRadialGradient(P.cx, P.cy, 0, P.cx, P.cy, rx); f.addColorStop(0, 'rgba(58,96,132,.34)'); f.addColorStop(.72, 'rgba(38,66,94,.26)'); f.addColorStop(1, 'rgba(30,52,76,.2)'); g.fillStyle = f; g.beginPath(); g.arc(P.cx, P.cy, rx, 0, 7); g.fill(); g.restore();
    line(1); g.strokeStyle = 'rgba(150,184,218,.26)'; g.lineWidth = 1.4 * k; g.stroke(); line(.93); g.strokeStyle = 'rgba(150,184,218,.1)'; g.lineWidth = 1; g.stroke();
  }

  function under(api) {
    const { view, pad, g } = api; if (!view.cards && !view.crowd) return;
    if (view.crowd) {
      const P = crowd(pad, view.crowd.cells.length), now = since(pad); table(api, P, (pad.W / 2 - 20 * pad.k) * .5, (pad.H / 2 - 18 * pad.k) * .5); flies(api, P); view.crowd.cells.forEach((c, i) => { const [x, y] = P.at[i], on = now >= (c.at || 0) ? c : { s: -1 }, key = 'c' + i, p = shown.get(key); if (p && !snap && p.s !== on.s) pops.set(key, pad.time); shown.set(key, on); lamp(api, x - P.cw / 2, y - P.ch / 2, P.cw, P.ch, on, '', { key }); }); core(api, P); snap = false; return;
    }
    const P = plan(pad, view.cards.length); table(api, P, (P.at[Math.ceil(view.cards.length * 3 / 8)][0] - P.cx) * .97, (P.cy - P.at[1][1]) * .97); if (view.cut) cut(api, P); const mid = !view.over; if (mid) flies(api, P); view.cards.forEach((c, i) => card(api, P, c, i)); if (!mid) flies(api, P); core(api, P); view.cards.forEach((c, i) => bubble(api, P, c, i)); g.globalAlpha = 1; snap = false;
  }

  const stage = board(canvas, { ...o, under }), set = stage.set;
  stage.set = (view, how) => {
    if (how?.instant) { snap = true; pops.clear(); beats.clear(); burn.clear(); } if (view !== last) { before = new Map(shown); t0 = how?.instant ? -1e9 : stage.pad.time; last = view; } set({ size: [10, 10], ...view }, how);
  };
  return stage;
}
