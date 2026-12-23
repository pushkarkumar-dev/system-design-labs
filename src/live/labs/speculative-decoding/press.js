/* What this lab draws itself, on top of the board: the big model as a heavy press on two chains, the pencil of the small
   model, the two columns that say if a guess may stay (with the ball that decides), the lanes below, the fan of v3 and the
   marks of the count. A view carries it in `art`. Under traffic the numbers come from live.js, in a story they run to
   their new place here. */
import { createStage } from '../../board.js';
import { BLOOD, EASE, FAIL, GOLD, INK, PAPER, PINK, SET, SOFT, blend, clamp, lerp, rgba } from '../../ink.js';

export const SMALL = 1, BIG = 0;                          // the tones: orange is the small model, blue the big one
const S = SET[SMALL], B = SET[BIG], NIGHT = [9, 17, 26], WHITE = [255, 255, 255];

export function createPress(canvas, o) {
  const soft = new Map(); let api = null;
  /* a number that runs to `to`, with the clock of the picture */
  const at = (t) => (api.pad.time - t.from) * 1000 - t.wait, value = (t) => { const q = at(t); return q <= 0 ? t.a : q >= t.ms ? t.b : lerp(t.a, t.b, EASE[t.ease](q / t.ms)); };
  function run(k, to, ms = 460, ease = 'glide', { wait = 0, first = to } = {}) {
    let t = soft.get(k); if (api.view.quick || api.pad.calm) { soft.set(k, { a: to, b: to, from: api.pad.time, ms: 1, wait: 0, ease }); return to; }
    if (!t) soft.set(k, t = { a: soft.cold ? to : first, b: to, from: api.pad.time, ms, ease, wait }); else if (t.b !== to) soft.set(k, t = { a: value(t), b: to, from: api.pad.time, ms, ease, wait }); t.seen = api.pad.time; return value(t);
  }
  const since = (k) => { const t = soft.get(k); return t && !soft.cold ? at(t) - t.ms : 1e9; }, size = () => Math.max(11, api.fs), T = (c, t) => rgba(blend(NIGHT, c, t));
  const text = (t, x, y, s, c = PAPER, align = 'center', w = 700) => api.words(t, x, y, w, s, c, align);

  /* ---------- the press: always as wide as the line, because the model is always the same size. lift 0: it stands on the
     words, 1: it hangs high. `lit`: the places it works on. `used`: how many of its 153 lamps are on ---------- */
  const COLS = 51, ROWS = 3;
  function press(p) {
    const { g, X, Y, U, V, pad } = api, k = pad.k, x = X(p.x), w = U(p.w), lift = run('press.lift', p.lift, p.lift > .5 ? 760 : 430, p.lift > .5 ? 'glide' : 'fall'), h = V(p.h), low = Y(p.y) - lift * V(p.up), top = low - h, d = clamp(h * .17, 4, 17 * k), dy = d / 1.74, fw = w - d, used = run('press.used', p.used ?? 0, 520, 'out', { first: 0 });
    const flash = p.flash ?? (lift < .02 ? Math.exp(-Math.max(0, since('press.lift') + 110) / 260) : 0), hot = run('press.hot', p.hot || 0, 420, 'out', { first: 0 }), body = (c, t) => rgba(blend(blend(NIGHT, c, t), FAIL, hot * .3));
    const lit = (p.lit || []).map((q) => X(q)), half = U(p.wide || 1.8) / 2, floor = Y(p.floor ?? p.y);
    /* each lamp that is on shines on its place */
    if (!p.soft) for (const cx of lit) { const y0 = low - 7 * k, y1 = Math.max(low + 2, floor + V(p.deep ?? .5)), f = g.createLinearGradient(0, y0, 0, y1); f.addColorStop(0, rgba([190, 220, 255], .34 + .4 * flash)); f.addColorStop(1, rgba([150, 195, 255], 0)); g.fillStyle = f; pad.path([cx - 5 * k, y0], [cx + 5 * k, y0], [cx + half * .92, y1], [cx - half * .92, y1]); g.fill(); }
    if (lift < .5) { const deep = V(p.soft ? p.deep : .8), f = g.createLinearGradient(0, low, 0, low + deep); f.addColorStop(0, rgba(B, (.16 + .3 * flash) * (1 - 2 * lift))); f.addColorStop(1, rgba(B, 0)); g.fillStyle = f; g.fillRect(x, low, fw, deep); }
    for (const q of [.13, .87]) { const cx = x + fw * q; g.lineCap = 'round'; g.lineWidth = 7 * k; g.strokeStyle = 'rgba(5,10,15,.9)'; g.beginPath(); g.moveTo(cx, 0); g.lineTo(cx, top); g.stroke(); g.lineWidth = 3.6 * k; g.strokeStyle = 'rgba(160,186,212,.75)'; g.setLineDash([7 * k, 6 * k]); g.lineDashOffset = -low; g.stroke(); g.setLineDash([]); g.lineWidth = 1.2 * k; g.strokeStyle = 'rgba(160,186,212,.4)'; g.stroke(); g.lineCap = 'butt'; g.lineDashOffset = 0; }
    g.fillStyle = 'rgba(3,7,11,.42)'; g.beginPath(); g.roundRect(x + 2 * k, top + 4 * k, w, h, 3 * k); g.fill();
    pad.path([x + fw, top + dy], [x + w, top], [x + w, low - dy], [x + fw, low]); g.fillStyle = body([60, 88, 118], .62); g.fill(); pad.path([x, top + dy], [x + fw, top + dy], [x + w, top], [x + d, top]); g.fillStyle = body([150, 180, 212], .62); g.fill();
    const f = g.createLinearGradient(0, top + dy, 0, low); f.addColorStop(0, body([92, 128, 166], .72)); f.addColorStop(.7, body([58, 86, 116], .7)); f.addColorStop(1, body([44, 68, 94], .7)); g.fillStyle = f; g.fillRect(x, top + dy, fw, h - dy); g.strokeStyle = 'rgba(176,204,232,.5)'; g.lineWidth = 1; g.strokeRect(x + .5, top + dy + .5, fw - 1, h - dy - 1);
    /* its lamps: the words it could work on in one lift */
    const pad0 = 6 * k, face = [x + pad0, top + dy + pad0, fw - 2 * pad0, h - dy - 2 * pad0 - 3 * k], cw = face[2] / COLS, ch = face[3] / ROWS, r = clamp(Math.min(cw, ch) * .3, 1, 4.6 * k), on = new Map();
    g.fillStyle = 'rgba(6,12,18,.5)'; g.beginPath(); g.roundRect(face[0] - 2 * k, face[1] - 1 * k, face[2] + 4 * k, face[3] + 2 * k, 3 * k); g.fill(); for (const cx of lit) on.set((ROWS - 1) * COLS + clamp(Math.round((cx - face[0]) / cw - .5), 0, COLS - 1), 2);
    let more = Math.round(used) - on.size; for (let i = 0; more > 0 && i < COLS * ROWS; i++) { const at = (i * 58) % 153; if (!on.has(at)) { on.set(at, 1); more--; } }
    for (let i = 0; i < COLS * ROWS; i++) { const cx = face[0] + (i % COLS + .5) * cw, cy = face[1] + (Math.floor(i / COLS) + .5) * ch, a = on.get(i) || 0; if (a) { g.fillStyle = a > 1 ? 'rgba(200,226,255,.28)' : 'rgba(150,190,235,.14)'; g.beginPath(); g.arc(cx, cy, r * 2.1, 0, 7); g.fill(); } g.fillStyle = a > 1 ? '#F2F8FF' : a ? rgba(blend([120, 165, 215], FAIL, hot * .8)) : 'rgba(150,184,218,.2)'; g.beginPath(); g.arc(cx, cy, a ? r * 1.25 : r, 0, 7); g.fill(); }
    g.fillStyle = rgba(blend(B, WHITE, .3 + .7 * flash), .55 + .45 * Math.max(flash, 1 - lift)); g.fillRect(x, low - 3 * k, fw, 3 * k);
    const z = size() * 1.08; if (p.name && top > z * 1.2) text(p.name, x + fw / 2, top - 6 * k, z, '#CFE0F2');
  }

  /* ---------- the pencil: its tip is at x, y ---------- */
  function pencil(p) {
    const { g, X, Y, pad } = api, k = pad.k, [ms, how] = p.write ? [110, 'out'] : [420, 'glide'], x = X(run('pen.x', p.x, ms, how)), y = Y(run('pen.y', p.y, ms, how)) + (p.write && !pad.calm ? Math.sin(pad.time * 26) * 1.6 * k : 0), L = 46 * k, a = p.rest ? .55 : 1; g.save(); g.globalAlpha = a; g.translate(x, y); g.rotate(-1.02);
    g.fillStyle = 'rgba(3,7,11,.4)'; g.fillRect(9 * k, -3 * k, L, 11 * k); pad.path([0, 0], [11 * k, -5.4 * k], [11 * k, 5.4 * k]); g.fillStyle = '#F6E3CF'; g.fill(); pad.path([0, 0], [4 * k, -2 * k], [4 * k, 2 * k]); g.fillStyle = '#2A1C12'; g.fill();
    for (const [y0, c] of [[-5.4, .95], [-1.8, .82], [1.8, .66]]) { g.fillStyle = T(S, c); g.fillRect(11 * k, y0 * k, L - 11 * k, 3.7 * k); } g.fillStyle = '#C9D3DC'; g.fillRect(L, -5.4 * k, 4 * k, 10.9 * k); g.fillStyle = '#E58F87'; g.beginPath(); g.roundRect(L + 4 * k, -5.4 * k, 7 * k, 10.9 * k, [0, 4 * k, 4 * k, 0]); g.fill(); g.restore();
    if (p.name) text(p.name, x + 40 * k, y - 45 * k, size(), rgba(blend(S, WHITE, .3)), 'left');
  }

  /* ---------- two columns under a guess: how often the small model says it, how often the big one wants it ----------
     The ball falls on the orange one, anywhere. Lower than the blue one: the word may stay. */
  function columns(c) {
    const { g, X, Y, U, V, pad } = api, k = pad.k, base = Y(c.y), full = V(c.h); for (const o of c.list) {
      const q = run(`q${o.k}`, o.q, 420, 'out', { first: 0 }) * full, p = run(`p${o.k}`, o.p, 420, 'out', { first: 0, wait: 90 }) * full, W = Math.min(U(o.w) * .36, 42 * k), x = X(o.x) + U(o.w) * .47, gap = 3 * k, a = o.dim ? .4 : 1; g.save(); g.globalAlpha *= a;
      for (const [l, len, col] of [[x - W - gap / 2, q, S], [x + gap / 2, p, B]]) { const f = g.createLinearGradient(0, base - len, 0, base); f.addColorStop(0, T(col, .92)); f.addColorStop(1, T(col, .5)); g.fillStyle = f; g.fillRect(l, base - len, W, Math.max(1.5, len)); g.strokeStyle = rgba(blend(col, WHITE, .3), .8); g.lineWidth = 1; g.strokeRect(l + .5, base - len + .5, W - 1, Math.max(1, len - 1)); }
      g.fillStyle = 'rgba(160,186,212,.45)'; g.fillRect(x - W - 6 * k, base, 2 * W + 12 * k, 1.4);
      /* the height of the blue one, across the orange one: above it, the small model says the word too often */
      if (o.p < o.q) { g.setLineDash([4 * k, 3 * k]); g.lineWidth = 1.7 * k; g.strokeStyle = PAPER; g.beginPath(); g.moveTo(x - W - 7 * k, base - p); g.lineTo(x + W + 4 * k, base - p); g.stroke(); g.setLineDash([]); }
      if (c.say) { const s = Math.min(size(), W * 1.05); if (s > 10.4) { text(String(Math.round(o.q * 100)), x - W / 2 - gap / 2, base - q - 5 * k, s, rgba(blend(S, WHITE, .35))); text(String(Math.round(o.p * 100)), x + W / 2 + gap / 2, base - p - 5 * k, s, rgba(blend(B, WHITE, .35))); } }
      if (o.ball !== undefined && o.ball !== null) {
        const y = run(`b${o.k}`, o.ball, 560, 'fall', { first: 1.42 }), by = base - y * full - 6 * k, bx = x - W / 2 - gap / 2, done = since(`b${o.k}`) > -60, r = clamp(W * .24, 5 * k, 9 * k); g.fillStyle = 'rgba(6,11,17,.75)'; g.beginPath(); g.arc(bx, by, r + 2 * k, 0, 7); g.fill();
        if (!done) { g.fillStyle = rgba(GOLD); g.beginPath(); g.arc(bx, by, r, 0, 7); g.fill(); } else if (o.stay) pad.check(bx, by, r * 1.15, '#CFF1D6', INK); else pad.cross(bx, by, r * 1.15, PINK, BLOOD);
      } g.restore();
    }
  }

  /* ---------- lanes: a race of words, or the time that something took ----------
     A block is [length, tone, words, last]: `last` leaves a gap behind it. In the race orange is a guess that stayed, blue a word of the big model */
  function lanes(r) {
    const { g, X, Y, U, V, pad } = api, k = pad.k, x = X(r.x), w = U(r.w), h = V(r.h), z = size();
    r.rows.forEach((l, i) => {
      const y = Y(r.y + i * r.gap), one = w / r.total, sum = l.blocks.reduce((n, b) => n + b[0], 0), head = run(`lane${i}`, Math.min(sum, r.total), r.slow ? 900 : 380, r.slow ? 'glide' : 'out', { first: 0 }), quiet = l.dim ? .5 : 1; g.fillStyle = 'rgba(150,184,218,.08)'; g.fillRect(x, y, w, h);
      g.save(); g.beginPath(); g.rect(x, y - 1, head * one + .5, h + 2); g.clip(); const a0 = g.globalAlpha; g.globalAlpha = a0 * quiet; let p = x;
      for (const [n, tone, says, last] of l.blocks) { const bw = n * one, gap = last ? Math.min(2.4 * k, bw * .22) : 0, c = SET[tone], f = g.createLinearGradient(0, y, 0, y + h); f.addColorStop(0, T(c, .95)); f.addColorStop(1, T(c, .64)); g.fillStyle = f; g.fillRect(p, y, bw - gap, h); if (says) { const end = l.say && l.blocks.at(-1)[0] === n ? z * 3 : 0, [t, s] = pad.fit(says, l.brief, bw - 6 * k - end, z, 700); if (t && s > 10.4) { pad.font(700, s); g.globalAlpha = a0; g.fillStyle = l.dim ? '#DCE8F4' : INK; g.textAlign = 'center'; g.fillText(t, p + (bw - gap - end) / 2, y + h / 2 + s * .36); g.globalAlpha = a0 * quiet; } } p += bw; }
      g.restore(); const [t, s] = pad.fit(l.name, l.short, Math.max(20, x - 14 * k), z, 700); if (t) text(t, x - 9 * k, y + h / 2 + s * .36, s, l.dim ? SOFT : PAPER, 'right');
      if (l.say) { const tx = x + head * one + 7 * k; pad.font(700, z); const tw = g.measureText(l.say).width; if (tx + tw > x + w - 2) pad.plate(l.say, x + head * one - 6 * k, y + h / 2, z * .96, PAPER, INK, 1); else text(l.say, tx, y + h / 2 + z * .36, z, PAPER, 'left'); }
    });
    /* in a race the machines run at the head of their lane: the press pumps, the pencil writes */
    if (r.large) r.rows.forEach((l, i) => {
      const y = Y(r.y + i * r.gap), one = w / r.total, x0 = x + Math.min(r.total, l.blocks.reduce((n, b) => n + b[0], 0)) * one, pw = clamp(w * .055, 26, 62 * k), ph = pw * .46, top = y - ph - 6 * k - (l.up ?? 0) * 20 * k; g.strokeStyle = 'rgba(160,186,212,.6)'; g.lineWidth = 1.6 * k; for (const q of [.2, .8]) { g.beginPath(); g.moveTo(x0 - pw + pw * q, y - ph - 46 * k); g.lineTo(x0 - pw + pw * q, top); g.stroke(); }
      const f = g.createLinearGradient(0, top, 0, top + ph); f.addColorStop(0, T([92, 128, 166], .85)); f.addColorStop(1, T([44, 68, 94], .85)); g.fillStyle = f; g.fillRect(x0 - pw, top, pw, ph); g.strokeStyle = 'rgba(176,204,232,.6)'; g.lineWidth = 1; g.strokeRect(x0 - pw + .5, top + .5, pw - 1, ph - 1); for (let q = 0; q < 7; q++) { g.fillStyle = q === 3 ? '#F2F8FF' : 'rgba(150,184,218,.35)'; g.beginPath(); g.arc(x0 - pw + pw * (q + .5) / 7, top + ph * .62, 1.7 * k, 0, 7); g.fill(); }
      if (l.pen !== undefined) { g.save(); g.translate(x0 + 3 * k + l.pen * 13 * k, y - 2 * k); g.rotate(-1.02); pad.path([0, 0], [8 * k, -4 * k], [8 * k, 4 * k]); g.fillStyle = '#F6E3CF'; g.fill(); g.fillStyle = T(S, .85); g.fillRect(8 * k, -4 * k, 22 * k, 8 * k); g.fillStyle = '#E58F87'; g.fillRect(30 * k, -4 * k, 5 * k, 8 * k); g.restore(); }
    });
    /* the finish of a race */
    if (!r.finish) return; const y0 = Y(r.y) - (r.large ? 14 : 3) * k, y1 = Y(r.y + (r.rows.length - 1) * r.gap) + h + (r.large ? 14 : 3) * k, c = Math.max(2.4, (r.large ? 5 : 3.6) * k), n = Math.round((y1 - y0) / c); for (let i = 0; i < n; i++) for (const q of [0, 1]) { g.fillStyle = (i + q) % 2 ? '#E8EDF1' : '#0C151E'; g.fillRect(x + w + q * c, y0 + i * c, c, c); }
  }

  /* ---------- the fan of v3: threads from every guess to its followers ---------- */
  function fan(f) {
    const { g, X, Y, U, V, pad } = api, k = pad.k, grow = run('fan', f.upto ?? f.levels, 700, 'out', { first: 0 }); for (const n of f.list) {
      if (n.level >= grow) continue; const [ax, ay] = [X(n.from[0]), Y(n.from[1])], [bx, by] = [X(n.to[0]), Y(n.to[1])], t = clamp(grow - n.level, 0, 1), mx = lerp(ax, bx, .5), end = lerp(ax, bx, t), col = n.state === 'stay' ? WHITE : n.state === 'go' ? FAIL : S; g.beginPath(); g.save(); g.rect(ax - 2, 0, end - ax + 2, pad.H); g.clip(); g.beginPath(); g.moveTo(ax, ay); g.bezierCurveTo(mx, ay, mx, by, bx, by); g.lineWidth = n.state === 'stay' ? 3.4 * k : Math.max(.7, 1.9 * k * (1 - n.level * .16)); g.strokeStyle = rgba(col, n.state === 'stay' ? .95 : n.state === 'go' ? .7 : n.dim ? .16 : .5); g.stroke(); g.restore();
      if (n.dot && t >= 1) { g.fillStyle = rgba(col, n.state ? 1 : n.dim ? .25 : .75); g.beginPath(); g.arc(bx, by, (n.state === 'stay' ? 4.4 : 2.3) * k, 0, 7); g.fill(); }
    }
    if (f.light && !pad.calm) { const path = f.list.filter((n) => n.state === 'stay'); if (path.length) { const q = (pad.time * 1.7) % (path.length + .6), i = Math.min(path.length - 1, Math.floor(q)), n = path[i], u = clamp(q - i, 0, 1), e = u * u * (3 - 2 * u); pad.light('back', lerp(X(n.from[0]), X(n.to[0]), u), lerp(Y(n.from[1]), Y(n.to[1]), e), 13 * k, q - i > 1 ? 0 : 1); } }
  }

  /* places for words that nobody has written yet */
  function slots(o) { const { g, X, Y, U, V, pad } = api, k = pad.k; for (const x of o.list) { g.setLineDash([5 * k, 4 * k]); g.lineWidth = 1.5 * k; g.strokeStyle = 'rgba(170,196,220,.5)'; g.beginPath(); g.roundRect(X(x) + 3 * k, Y(o.y) + 4 * k, U(o.w) - 6 * k, V(o.h) - 8 * k, 4 * k); g.stroke(); g.setLineDash([]); } }

  /* ---------- what v2 remembers: the guesses that were tested, the newest at the right. Every lift lets the old ones fade ---------- */
  function memory(m) {
    const { g, X, Y, U, V, pad } = api, k = pad.k, x = X(m.x), w = U(m.w), h = V(m.h), y = Y(m.y), one = w / m.most, r = Math.min(one * .4, h * .42); g.fillStyle = 'rgba(9,17,26,.5)'; g.beginPath(); g.roundRect(x - 5 * k, y - 3 * k, w + 10 * k, h + 6 * k, 4 * k); g.fill();
    m.tests.slice(-m.most).forEach((t) => { const i = run('t' + t.k, m.most - 1 - (m.last - t.n), 380, 'out', { first: m.most }), cx = x + (i + .5) * one; if (i < -.5) return; g.save(); g.globalAlpha *= .12 + .88 * t.fade; if (t.good) pad.check(cx, y + h / 2, r, rgba(blend(S, WHITE, .55)), INK); else pad.cross(cx, y + h / 2, r, PINK, BLOOD); g.restore(); });
    if (m.name) text(m.name, x, y - 9 * k, size(), SOFT, 'left', 600); if (m.say) text(m.say, m.name ? x + w : x, y - 9 * k, size(), PAPER, m.name ? 'right' : 'left');
  }

  /* ---------- the count: a dashed line where the pile should end ---------- */
  function need(list) { const { g, X, Y, U, pad } = api, k = pad.k; for (const n of list) { const x = X(n.x), y = Y(run('need' + n.k, n.y, 460)), w = U(n.w); g.setLineDash([6 * k, 4 * k]); g.lineWidth = 2 * k; g.strokeStyle = n.bad ? rgba(FAIL) : rgba(blend(B, WHITE, .45)); g.beginPath(); g.moveTo(x - 5 * k, y); g.lineTo(x + w + 5 * k, y); g.stroke(); g.setLineDash([]); if (n.text) { const z = size() * (pad.narrow ? 1 : 1.15); text(n.text, x + w + (pad.narrow ? 6 : 9) * k, y + z * .36, z, n.bad ? PINK : '#CFE0F2', 'left'); } } }
  /* the end line of the thirty texts */
  function wall(w) { const { g, X, Y, pad } = api, k = pad.k, x = X(w.x), y0 = Y(w.y), y1 = Y(w.y + w.h); g.fillStyle = 'rgba(255,122,102,.07)'; g.fillRect(x, y0, pad.W - x, y1 - y0); g.fillStyle = PAPER; g.fillRect(x - 1.3 * k, y0 - 4 * k, 2.6 * k, y1 - y0 + 8 * k); if (w.text) pad.plate(w.text, x, y0 - 15 * k, size(), PAPER, INK, .5); }

  const under = (a) => { api = a; const { art } = a.view; if (!art) return; if (art.slots) slots(art.slots); if (art.lanes) lanes(art.lanes); if (art.memory) memory(art.memory); if (art.cols) columns(art.cols); if (art.fan) fan(art.fan); };
  const over = (a) => { api = a; const { art } = a.view; if (!art) return; if (art.need) need(art.need); if (art.wall) wall(art.wall); if (art.press) press(art.press); if (art.pen) pencil(art.pen); soft.cold = false; if (soft.size > 300) for (const [k, t] of soft) if (a.pad.time - t.seen > 3) soft.delete(k); };
  const stage = createStage(canvas, { ...o, under, over }), set = stage.set; soft.cold = true;
  /* a jump to another step: nothing runs, everything is there */
  stage.set = (view, how = {}) => { if (how.instant) { soft.clear(); soft.cold = true; } set(view, how); }; return stage;
}
