/* What this lab draws itself, on top of the board: the instruction on the sheet, Nina's ticket with the answer of the
   model, the lamps of the test tickets, the field with one dot for each trial and its two lines, and the sealed envelope.
   The cards and their places are bricks and trays of the board (scene.js). A view carries the rest in `art`. */
import { createStage } from '../../board.js';
import { ASK, BLOOD, EASE, FAIL, INK, PAPER, PINK, SET, SOFT, clamp, lerp, rgba } from '../../ink.js';

export function createPicture(canvas, o) {
  const soft = new Map(); let api = null;
  /* a number that runs to `to`, with the clock of the picture */
  const at = (t) => (api.pad.time - t.from) * 1000 - t.wait, value = (t) => { const q = at(t); return q <= 0 ? t.a : q >= t.ms ? t.b : lerp(t.a, t.b, EASE[t.ease](q / t.ms)); };
  function run(k, to, ms = 460, ease = 'glide', { wait = 0, first = to } = {}) {
    let t = soft.get(k); if (api.view.quick || api.pad.calm) { soft.set(k, { a: to, b: to, from: api.pad.time, ms: 1, wait: 0, ease }); return to; }
    if (!t) soft.set(k, t = { a: soft.cold ? to : first, b: to, from: api.pad.time, ms, ease, wait }); else if (t.b !== to) soft.set(k, t = { a: value(t), b: to, from: api.pad.time, ms, ease, wait }); return value(t);
  }
  const size = () => Math.max(11, api.fs);
  const text = (t, x, y, s, c = PAPER, align = 'center', w = 700) => api.words(t, x, y, w, s, c, align);
  const fitted = (t, short, room, x, y, s, c, align, w = 700) => { const [word, z] = api.pad.fit(t, short, room, s, w); if (word) api.words(word, x, y, w, z, c, align); };

  /* ---------- the instruction, on top of the sheet ---------- */
  function sheet(a) {
    const { X, Y, U } = api; a.lines.forEach((l, i) => fitted(l, null, U(a.w), X(a.x), Y(a.y) + i * size() * 1.3, size(), PAPER, 'left', 500));
  }

  /* ---------- a ticket on paper, and the word that the model answers ---------- */
  function ticket(t) {
    const { g, X, Y, U, V, pad } = api, k = pad.k, x = X(t.x), y = Y(t.y), w = U(t.w), h = V(t.h), inNow = run(`t${t.k}`, 1, 420, 'out', { first: 0 }), yy = y - (1 - inNow) * 22 * k, mid = yy + h / 2;
    const [word, wz] = pad.fit(t.says ?? '', null, w, size() * 1.05, 700), room = t.says ? Math.max(70 * k, (pad.font(700, wz), g.measureText(word).width) + 46 * k) : 0, paper = w - room;
    g.save(); g.globalAlpha *= inNow;
    g.fillStyle = 'rgba(3,7,11,.45)'; g.beginPath(); g.roundRect(x + 2 * k, yy + 3 * k, paper, h, 5 * k); g.fill(); g.fillStyle = '#E4EAEF'; g.beginPath(); g.roundRect(x, yy, paper, h, 5 * k); g.fill();
    g.fillStyle = '#132030'; for (const [cx, a] of [[x, -1], [x + paper, 1]]) { g.beginPath(); g.arc(cx, mid, h * .13, -Math.PI / 2 * -a, Math.PI / 2 * -a, a > 0); g.fill(); }
    const [full, z] = pad.fit(t.text, t.short, paper - 22 * k, size() * 1.12, 700); if (full) { pad.font(700, z); g.fillStyle = INK; g.textAlign = 'left'; g.fillText(full, x + 11 * k, mid + z * .36); }
    if (t.says) {
      const q = run(`s${t.k}:${t.says}`, 1, 340, 'pop', { first: 0, wait: t.wait ?? 0 }), cx = x + paper + room / 2;
      if (q > .02) { g.globalAlpha *= Math.min(1, q); g.lineWidth = 2 * k; g.strokeStyle = rgba(t.right ? [236, 238, 239] : FAIL, .8); g.beginPath(); g.moveTo(x + paper + 3 * k, mid); g.lineTo(x + paper + 12 * k, mid); g.stroke(); api.plate(word, cx + 6 * k, mid, wz * clamp(q, .6, 1.08), t.right ? PAPER : PINK, t.right ? INK : BLOOD); if (t.right) pad.check(x + w - 4 * k, yy + 3 * k, 6.5 * k); else pad.cross(x + w - 4 * k, yy + 3 * k, 6.5 * k); }
    }
    g.restore();
  }

  /* ---------- the four teams of the shop. `got`: where the model sends the ticket, `want`: where it belongs ---------- */
  function teams(t) {
    const { g, X, Y, U, V, pad } = api, k = pad.k;
    t.boxes.forEach(([team, tone, bx, by, bw, bh], i) => {
      const x = X(run(`m${i}x`, bx, 620)), y = Y(run(`m${i}y`, by, 620)), w = U(run(`m${i}w`, bw, 620)), h = V(run(`m${i}h`, bh, 620)), c = SET[tone], got = t.got === team, want = t.want === team, wrong = got && !want && t.want;
      g.fillStyle = 'rgba(3,7,11,.4)'; g.beginPath(); g.roundRect(x + 2 * k, y + 3 * k, w, h, 8 * k); g.fill(); g.fillStyle = rgba(c, got ? .3 : .13); g.beginPath(); g.roundRect(x, y, w, h, 8 * k); g.fill();
      if (want && !got) g.setLineDash([6 * k, 5 * k]); g.lineWidth = got || want ? 2.6 * k : 1.3; g.strokeStyle = wrong ? rgba(FAIL) : got || want ? '#EEF4FA' : rgba(c, .7); g.stroke(); g.setLineDash([]);
      fitted(team, null, w - 10 * k, x + w / 2, y + h * (got ? .28 : .5) + size() * .4, size() * 1.15, PAPER, 'center');
      if (got) { const q = run(`got${team}${t.k}`, 1, 420, 'pop', { first: 0 }); if (q > .05) { const [word, z] = pad.fit(t.who, null, w - 26 * k, size(), 700); if (word) { g.save(); g.globalAlpha *= Math.min(1, q); api.plate(word, x + w / 2, y + h * .74, z * clamp(q, .6, 1.08), wrong ? PINK : PAPER, wrong ? BLOOD : INK); g.restore(); } if (wrong) pad.cross(x + w - 6 * k, y + 6 * k, 7 * k); else pad.check(x + w - 6 * k, y + 6 * k, 7 * k); } }
    });
  }

  /* ---------- one lamp for each test ticket: white it was right, red it was wrong. With 40 of them they are small ---------- */
  function lamps(l) {
    const { g, X, Y, U, V, pad } = api, k = pad.k, x = X(l.x), y = Y(l.y), w = U(l.w), h = V(l.h), n = l.n, rows = n > 10 ? 2 : 1, cols = Math.ceil(n / rows), cw = w / cols, ch = (h - (l.words ? size() * 1.2 : 0)) / rows;
    const r = Math.max(2.4 * k, Math.min(cw * .36, ch * .38, 15 * k));
    for (let i = 0; i < n; i++) {
      const cx = x + cw * (i % cols + .5), cy = y + ch * (Math.floor(i / cols) + .5), lit = l.list[i], q = lit === undefined || lit === null ? 0 : run(`l${l.k}:${i}`, 1, 200, 'out', { first: 0, wait: i * (l.pace ?? 130) });
      g.fillStyle = 'rgba(150,184,218,.14)'; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); g.lineWidth = 1.2; g.strokeStyle = 'rgba(160,186,212,.55)'; g.stroke();
      if (q > .05) { g.save(); g.globalAlpha *= q; if (n > 10) { g.fillStyle = lit ? '#EEF4FA' : rgba(FAIL); g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); if (!lit && r > 4) { g.strokeStyle = rgba([81, 21, 10]); g.lineWidth = r * .3; g.beginPath(); g.moveTo(cx - r * .4, cy - r * .4); g.lineTo(cx + r * .4, cy + r * .4); g.moveTo(cx + r * .4, cy - r * .4); g.lineTo(cx - r * .4, cy + r * .4); g.stroke(); } } else if (lit) pad.check(cx, cy, r, '#EEF4FA', INK); else pad.cross(cx, cy, r, rgba(FAIL), '#51150A'); g.restore(); }
      if (l.words) fitted(l.words[i], null, cw - 4 * k, cx, y + ch * rows + size() * .95, Math.max(10.6, size() * .92), SOFT, 'center', 600);
    }
  }

  /* ---------- the field of scores: one dot for each trial. White climbs: the best so far. Blue: what that winner is
     really worth, on tickets it has never seen. The red between them is luck ---------- */
  function field(f) {
    const { g, X, Y, U, V, pad } = api, k = pad.k, x = X(f.x), y = Y(f.y), w = U(f.w), h = V(f.h), py = (v) => y + (1 - v) * h, px = (i) => x + (i + .5) * w / f.slots;
    g.fillStyle = 'rgba(7,13,20,.62)'; g.beginPath(); g.roundRect(x - 4 * k, y - 8 * k, w + 8 * k, h + 16 * k, 7 * k); g.fill();
    for (const [v, t] of [[1, '100'], [.5, '50'], [0, '0']]) { g.strokeStyle = 'rgba(160,186,212,.22)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, py(v)); g.lineTo(x + w, py(v)); g.stroke(); text(t, x - 7 * k, py(v) + size() * .34, size(), SOFT, 'right', 500); }
    if (f.title) fitted(f.title, f.short, w + 20 * k, x + w / 2, y - 15 * k, size(), PAPER, 'center');
    /* two levels across the whole field: what is promised on average, and what is true. Red between them: luck */
    if (f.levels) { const [says, real] = f.levels.map((v, i) => run(`lv${i}`, v, 380, 'out')); if (says > real + .004) { g.fillStyle = rgba(FAIL, .22); g.fillRect(x, py(says), w, py(real) - py(says)); } for (const [v, c] of [[real, rgba(ASK)], [says, '#EEF4FA']]) { g.strokeStyle = 'rgba(5,10,15,.85)'; g.lineWidth = 6 * k; g.beginPath(); g.moveTo(x, py(v)); g.lineTo(x + w, py(v)); g.stroke(); g.strokeStyle = c; g.lineWidth = 3 * k; g.stroke(); } }
    if (f.line !== undefined) { g.setLineDash([6 * k, 5 * k]); g.strokeStyle = rgba(ASK, .9); g.lineWidth = 2 * k; g.beginPath(); g.moveTo(x, py(f.line)); g.lineTo(x + w, py(f.line)); g.stroke(); g.setLineDash([]); }
    const upto = run('upto', f.best.length, f.best.length > 4 ? 900 : 420, 'out', { first: 0 }), right = x + Math.min(f.slots, upto) * w / f.slots;
    g.save(); g.beginPath(); g.rect(x, y - 10 * k, right - x + .5, h + 20 * k); g.clip();
    const real = f.real && f.real.map((v, i) => run(`r${i}`, v, 520, 'glide', { first: f.best[i] }));
    if (real) for (let i = 0; i < f.best.length; i++) { const top = py(f.best[i]), bottom = py(real[i]); if (bottom > top + 1) { g.fillStyle = rgba(FAIL, .26); g.fillRect(x + i * w / f.slots, top, w / f.slots + .6, bottom - top); } }
    const stair = (list, color, width) => { g.beginPath(); list.forEach((v, i) => { const a = x + i * w / f.slots, b = a + w / f.slots; if (i) g.lineTo(a, py(v)); else g.moveTo(a, py(v)); g.lineTo(b, py(v)); }); g.lineJoin = 'round'; g.lineWidth = width + 3 * k; g.strokeStyle = 'rgba(5,10,15,.85)'; g.stroke(); g.lineWidth = width; g.strokeStyle = color; g.stroke(); };
    if (f.best.length) stair(f.best, '#EEF4FA', 2.4 * k); if (real && real.length) stair(real, rgba(ASK), 3 * k); g.restore();
    const r = f.big ? f.big * k : clamp(w / f.slots * .34, 1.8 * k, 5.5 * k);
    for (const d of f.dots) {
      const q = run(`d${d.k}`, 1, 320, 'pop', { first: 0, wait: d.wait ?? 0 }), v = run(`v${d.k}`, d.v, 520); if (q <= .02) continue;
      g.fillStyle = 'rgba(5,10,15,.85)'; g.beginPath(); g.arc(px(d.i), py(v), r * q + 1.6 * k, 0, 7); g.fill(); g.fillStyle = d.now ? '#FFC628' : d.win ? '#FFFFFF' : 'rgba(180,200,220,.85)'; g.beginPath(); g.arc(px(d.i), py(v), r * q, 0, 7); g.fill();
      if (d.win) { g.strokeStyle = '#FFFFFF'; g.lineWidth = 1.6 * k; g.beginPath(); g.arc(px(d.i), py(v), r * q + 4 * k, 0, 7); g.stroke(); }
    }
  }
  /* the two lines in words, under the field */
  function legend(l) {
    const { g, X, Y, U, pad } = api, k = pad.k, x = X(l.x), y = Y(l.y), w = U(l.w), parts = l.parts, each = w / parts.length;
    parts.forEach(([t, short, color, bad], i) => {
      const [word, z] = pad.fit(t, short, each - 16 * k, size(), 700); if (!word) return; pad.font(700, z); const tw = g.measureText(word).width, left = x + each * i + (each - tw - 12 * k) / 2;
      g.fillStyle = color === 'real' ? rgba(ASK) : '#EEF4FA'; g.fillRect(left, y - 2 * k, 8 * k, 4 * k);
      if (bad) api.plate(word, left + 12 * k + tw / 2, y, z, PINK, BLOOD); else text(word, left + 12 * k, y + z * .36, z, PAPER, 'left');
    });
  }

  /* ---------- the money: one bar, as long as the calls that are paid. The search fills it from the left. The hatched end
     is put aside for the envelope. What the search needs and can't pay stands behind the bar, dashed ---------- */
  function money(m) {
    const { g, X, Y, U, V, pad } = api, k = pad.k, x = X(m.x), y = Y(m.y), w = U(m.w), h = V(m.h), one = w / m.paid, spent = run('money.search', m.search, 1500, 'glide', { first: 0 }), test = run('money.test', m.test, 700, 'out', { first: 0 });
    g.fillStyle = 'rgba(7,13,20,.62)'; g.beginPath(); g.roundRect(x, y, w, h, 7 * k); g.fill();
    if (m.aside) { const ax = x + w - m.aside * one; g.save(); g.beginPath(); g.rect(ax, y, m.aside * one, h); g.clip(); g.strokeStyle = 'rgba(190,210,230,.38)'; g.lineWidth = 3 * k; for (let q = -h; q < m.aside * one; q += 12 * k) { g.beginPath(); g.moveTo(ax + q, y + h); g.lineTo(ax + q + h, y); g.stroke(); } g.restore(); }
    g.fillStyle = m.lost ? rgba(FAIL, .8) : '#C9D6E2'; g.fillRect(x, y, Math.max(0, spent * one), h); g.fillStyle = rgba(ASK); g.fillRect(x + w - m.aside * one, y, test * one, h);
    g.lineWidth = 1.4; g.strokeStyle = 'rgba(176,204,232,.7)'; g.beginPath(); g.roundRect(x, y, w, h, 7 * k); g.stroke();
    fitted(`${m.paid} calls are paid`, null, w, x, y - 10 * k, size() * 1.1, PAPER, 'left');
    const tag = (t, short, cx, room, bad) => { const [word, z] = pad.fit(t, short, room, size(), 700); if (word) api.plate(word, cx, y + h / 2, z, bad ? PINK : PAPER, bad ? BLOOD : INK); };
    if (spent > m.paid * .3) tag(m.say, m.brief, x + Math.min(spent, m.paid) * one / 2, Math.max(60, spent * one - 12 * k), m.lost); else if (spent > 1) { const [word, z] = pad.fit(m.say, m.brief, w * .5, size(), 700); if (word) text(word, x + spent * one + 10 * k, y + h / 2 + z * .36, z, PAPER, 'left'); }
    if (m.aside) fitted('put aside for the envelope', 'put aside', m.aside * one + 20 * k, x + w - m.aside * one / 2, y + h + size() * 1.3, size(), SOFT, 'center', 600);
    if (m.wanted > m.paid) { const text2 = `${m.wanted.toLocaleString('en-US')} calls wanted`; fitted(text2, `${m.wanted} wanted`, w * .5, x + w, y - 10 * k, size() * 1.1, PINK, 'right'); }
  }

  /* ---------- the envelope with the tickets that no trial has seen. Its seal breaks when it is opened ---------- */
  function envelope(e) {
    const { g, X, Y, U, V, pad } = api, k = pad.k, x = X(e.x), y = Y(e.y), w = U(e.w), h = V(e.h), open = run('env.open', e.open ? 1 : 0, 620, 'glide', { first: 0 }), drop = run('env.in', 1, 460, 'out', { first: 0 });
    const top = y + h * .34 - (1 - drop) * 20 * k, bh = h * .66;
    g.save(); g.globalAlpha *= drop;
    g.fillStyle = 'rgba(3,7,11,.45)'; g.beginPath(); g.roundRect(x + 3 * k, top + 4 * k, w, bh, 5 * k); g.fill();
    /* the flap, behind everything once it stands open */
    const flap = (dir) => { g.beginPath(); g.moveTo(x, top); g.lineTo(x + w / 2, top + dir * bh * .56); g.lineTo(x + w, top); g.closePath(); g.fillStyle = dir < 0 ? '#9DADBC' : '#D6DEE5'; g.fill(); g.strokeStyle = 'rgba(20,32,43,.5)'; g.lineWidth = 1.2; g.stroke(); };
    if (open > .5) flap(-(open - .5) * 1.3);
    g.fillStyle = '#B7C4CF'; g.beginPath(); g.roundRect(x, top, w, bh, 4 * k); g.fill();
    /* the paper with the number comes out */
    const up = run('env.paper', e.value !== undefined ? 1 : 0, 520, 'out', { first: 0, wait: 380 });
    if (up > .02) { const ph = bh * .92, pt = top - up * ph * .62 + 6 * k; g.fillStyle = '#F4F7F9'; g.fillRect(x + w * .1, pt, w * .8, ph * .86); const [t, z] = pad.fit(e.value, null, w * .74, size() * 1.6, 800); if (t) { pad.font(800, z); g.fillStyle = INK; g.textAlign = 'center'; g.fillText(t, x + w / 2, pt + z * 1.02); } }
    g.beginPath(); g.moveTo(x, top + 3 * k); g.lineTo(x + w / 2, top + bh * .62); g.lineTo(x + w, top + 3 * k); g.lineTo(x + w, top + bh); g.lineTo(x, top + bh); g.closePath(); g.fillStyle = '#C8D2DB'; g.fill(); g.strokeStyle = 'rgba(20,32,43,.42)'; g.lineWidth = 1.2; g.stroke();
    if (open <= .5) flap(1 - open * 2);
    /* the seal: whole, or two halves */
    const sx = x + w / 2, sy = top + bh * .56, sr = Math.min(bh * .2, 13 * k), apart = run('env.seal', e.open || e.broken ? 1 : 0, 300, 'out', { first: 0 });
    for (const side of [-1, 1]) { g.save(); g.translate(sx + side * apart * sr * .9, sy + (open > .5 ? bh * .22 : 0)); g.rotate(side * apart * .4); g.beginPath(); g.arc(0, 0, sr, side > 0 ? -Math.PI / 2 : Math.PI / 2, side > 0 ? Math.PI / 2 : -Math.PI / 2); g.closePath(); g.fillStyle = '#B8402C'; g.fill(); g.strokeStyle = 'rgba(40,10,4,.6)'; g.stroke(); g.restore(); }
    g.restore();
    if (e.name) fitted(e.name, e.short, w + 40 * k, x + w / 2, y + h + size() * 1.1, size(), e.broken ? PINK : SOFT, 'center', 600);
  }

  /* ---------- five cards, a dashed place each, when nothing has been put there ---------- */
  const over = (a) => { api = a; const art = a.view.art; if (!art) return; if (art.sheet) sheet(art.sheet); if (art.teams) teams(art.teams); if (art.ticket) ticket(art.ticket); if (art.lamps) lamps(art.lamps); if (art.field) field(art.field); if (art.legend) legend(art.legend); if (art.money) money(art.money); if (art.env) envelope(art.env); if (art.note) { const n = art.note; fitted(n.text, n.short, a.U(n.w), a.X(n.x), a.Y(n.y), size() * (n.big ?? 1), n.bad ? PINK : SOFT, 'center', 600); } soft.cold = false; };
  const stage = createStage(canvas, { ...o, over }), set = stage.set; soft.cold = true;
  /* a jump to another step: nothing runs, everything is there */
  stage.set = (view, how = {}) => { if (how.instant) { soft.clear(); soft.cold = true; } set(view, how); }; return stage;
}
