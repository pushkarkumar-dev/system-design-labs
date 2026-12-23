/* The picture: a pipe full of letters that runs into the server's reading head. A letter is grey while nobody has read
   it, and takes the shade of the request that the server counts it to. Read letters fly down onto the desk, line by line,
   and a body into as many boxes as the length said. Right of the desk the answers wait in order. Below, the time line
   of ten pictures or the places of the server. */
import { createStage as board } from '../../board.js';
import { BLOOD, EASE, FAIL, FONT, GOLD, INK, MONO, PAPER, PINK, SET, SHADE, SOFT, YELLOW, lerp, rgba } from '../../ink.js';

const tone = (no) => SET[(no - 1) % SET.length];
const KIND = { knock: ['#5D7186', 'knock'], ask: [SET[0], 'ask'], make: [SET[2], 'make the picture'], answer: [SET[4], 'answer'] };

export function createStage(canvas, o = {}) {
  let api = null, snap = true, dark = 0, flights = 0, landing = 0, quick = false;
  const spots = new Map(), base = board(canvas, { ...o, over });

  /* every letter keeps its place in mind, and glides to a new one. Letters that leave the pipe go one after the other */
  function at(key, x, y, ms = 320) {
    const { pad } = api; let s = spots.get(key);
    if (!s) { s = { x, y, fx: x, fy: y, tx: x, ty: y, t: -9, ms }; spots.set(key, s); }
    if (Math.abs(s.tx - x) > .5 || Math.abs(s.ty - y) > .5) { if (snap || pad.calm) Object.assign(s, { x, y, fx: x, fy: y, tx: x, ty: y, t: -9 }); else { const fall = Math.abs(s.ty - y) > 24; Object.assign(s, { fx: s.x, fy: s.y, tx: x, ty: y, t: pad.time + (fall && !quick ? Math.min(flights++, 14) * .035 : 0), ms: quick ? 130 : fall ? 420 : ms }); if (fall && !quick) landing = Math.max(landing, s.t + s.ms / 1000); } }
    const q = Math.min(1, Math.max(0, (pad.time - s.t) * 1000 / s.ms)), e = EASE.glide(q);
    s.x = lerp(s.fx, s.tx, e); s.y = lerp(s.fy, s.ty, e); s.seen = true; return s;
  }

  /* ---------- where everything is, in pixels ---------- */
  function layout() {
    const { pad } = api, W = pad.W, H = pad.H, narrow = pad.narrow;
    if (narrow) return { narrow, W, H, fs: 11.5, lh: 15, big: 11.5, cw: 13, ch: 20, pipe: { x0: 6, x1: W - 6, y: H * .12 }, desk: { x: 6, y: H * .235, w: W - 114, h: H * .46 }, line: { x: W - 102, y: H * .235, w: 96, h: H * .46 }, low: { x: 6, y: H * .715, w: W - 12, h: H * .27 } };
    const k = pad.k, fs = Math.max(11.5, 13.2 * k), y = H * .262, h = H * .45, desk = { x: 14, y, w: W * .45, h }, line = { x: desk.x + desk.w + 14 * k, y, w: W * .265, h }, hx = line.x + line.w + 14 * k;
    return { narrow, W, H, fs, lh: fs * 1.55, big: fs * 1.17, cw: Math.max(15, 17 * k), ch: Math.max(26, 32 * k), pipe: { x0: 14, x1: W - 14, y: H * .15 }, desk, line, heard: { x: hx, y, w: W - 14 - hx, h }, low: { x: 14, y: H * .745, w: W - 28, h: H * .24 } };
  }

  const box = (x, y, w, h, r, fill, stroke, lw = 1.3) => { const { g } = api; g.beginPath(); g.roundRect(x, y, w, h, r); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); } };
  /* words that have to fit: smaller, then the short ones, then cut off with dots */
  function say(text, x, y, max, size, color = PAPER, align = 'left', weight = 700, font = FONT, short = null) {
    const { pad } = api; let [t, z] = pad.fit(text, short, max, size, weight, font);
    if (!t) { t = short || text; z = 10.6; pad.font(weight, z, font); while (t.length > 3 && api.g.measureText(t + '..').width > max) t = t.slice(0, -1); t += '..'; }
    pad.words(t, x, y, weight, z, color, align, font);
  }

  /* one letter on its tile. The end of a line is one tile with a hook drawn on it */
  function tile(tl, x, y, w, h, fill, ink, size) {
    const { g, pad } = api;
    box(x + .7, y, w - 1.4, h, 3, fill);
    if (tl.ch === '\n') { const cx = x + w / 2, cy = y + h / 2, r = Math.min(w, h) * .24; g.strokeStyle = ink; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx + r, cy - r); g.lineTo(cx + r, cy + r * .4); g.lineTo(cx - r, cy + r * .4); g.moveTo(cx - r * .3, cy - r * .2); g.lineTo(cx - r, cy + r * .4); g.lineTo(cx - r * .3, cy + r); g.stroke(); return; }
    if (tl.ch === ' ') { g.fillStyle = ink; g.globalAlpha = .45; g.fillRect(x + w / 2 - 1, y + h * .62, 2, 2); g.globalAlpha = 1; return; }
    pad.font(700, size, MONO); g.textAlign = 'center'; g.fillStyle = ink; g.fillText(tl.ch, x + w / 2, y + h / 2 + size * .34);
  }

  /* ---------- the pipe and the head ---------- */
  function pipe(d, L) {
    const { g, pad } = api, { x0, x1, y } = L.pipe, { cw, ch } = L, top = y - ch / 2 - 6, head = x0 + 6, room = Math.floor((x1 - head - 4) / cw);
    box(x0, top, x1 - x0, ch + 12, 9, 'rgba(7,13,20,.66)', d.closed ? rgba(FAIL, .7) : 'rgba(150,184,218,.34)', 1.6);
    if (d.closed) say(d.dead ? 'no server any more' : 'the server has hung up', (x0 + x1) / 2, y + L.fs * .36, x1 - x0 - 30, L.fs, rgba(FAIL), 'center');
    else if (!d.pipe.length) say(d.idle || 'nothing in the pipe', head + cw + 14, y + L.fs * .36, x1 - x0 - 2 * cw - 30, L.fs, '#8593A1', 'left', 500);
    const shown = d.pipe.slice(0, room);
    shown.forEach((tl, i) => { const s = at(tl.id, head + i * cw, y - ch / 2, 260); tile(tl, s.x, s.y, cw, ch, SHADE, '#E3E8EC', Math.min(ch * .56, cw * .94)); });
    /* the names above: whose letters these are. The server does not see them */
    if (!L.narrow) for (let i = 0; i < shown.length; ) {
      let j = i; while (j + 1 < shown.length && shown[j + 1].mine === shown[i].mine) j++;
      const left = head + i * cw, right = head + j * cw + cw, name = shown[i].who;
      if (name && right - left > 3 * cw) { g.fillStyle = 'rgba(150,184,218,.55)'; g.fillRect(left + 2, top - 4, right - left - 4, 1.5); g.fillRect(left + 2, top - 4, 1.5, 4); g.fillRect(right - 3.5, top - 4, 1.5, 4); say(name, (left + right) / 2, top - 8, right - left - 6, Math.max(11, L.fs * .86), SOFT, 'center', 600); }
      i = j + 1;
    }
    if (d.pipe.length > room) say(`and ${d.pipe.length - room} more`, x1 - 4, top + ch + 12 + L.fs, 130, Math.max(11, L.fs * .86), SOFT, 'right', 500);
    /* the reading head: the one yellow thing */
    if (!d.closed) { box(head - 1.5, y - ch / 2 - 3, cw + 3, ch + 6, 5, null, YELLOW, 2.4); g.fillStyle = YELLOW; g.beginPath(); g.moveTo(head + cw / 2, y + ch / 2 + 6); g.lineTo(head + cw / 2 - 6, y + ch / 2 + 14); g.lineTo(head + cw / 2 + 6, y + ch / 2 + 14); g.closePath(); g.fill(); }
  }

  /* ---------- the desk: what the server has read of the request in front of it ---------- */
  function desk(d, L) {
    const { g, pad } = api, { x, y, w, h } = L.desk, { fs, lh } = L, card = d.card;
    box(x, y, w, h, 9, 'rgba(7,13,20,.5)', d.dead ? rgba(FAIL, .8) : 'rgba(150,184,218,.28)');
    say(d.dead ? 'the server is gone' : card ? `request ${card.no}, as the server reads it` : 'the server waits for a letter', x + 10, y + fs * 1.35, w - 20, fs, d.dead ? rgba(FAIL) : card ? rgba(tone(card.no)) : SOFT, 'left', 700, FONT, card ? `request ${card.no}` : 'waiting');
    if (!card) return;
    const c = tone(card.no), cx = x + 10, size = L.big, step = size * .61;
    let lines = card.lines.filter((l) => l.length), ly = y + fs * 1.5 + lh * .5;
    const most = Math.floor((h - fs * 2 - (card.need ? lh * 2.2 : card.refused ? lh * 1.3 : lh * .4)) / lh);
    if (lines.length > most) lines = [lines[0], ...lines.slice(lines.length - most + 1)];
    lines.forEach((line, i) => {
      const blank = line.length === 1 && line[0].ch === '\n', firstLine = line === card.lines[0];
      const text = line.filter((t) => t.ch !== '\n'), one = Math.min(step, (w - 20) / Math.max(1, text.length)), sz = Math.max(10.6, Math.min(size, one / .61));
      if (blank) { const s = at(line[0].id, cx, ly - lh * .5); g.setLineDash([3, 4]); g.strokeStyle = rgba(c, .9); g.lineWidth = 1.2; g.beginPath(); g.moveTo(s.x, s.y + lh * .5); g.lineTo(s.x + 46, s.y + lh * .5); g.moveTo(s.x + 140, s.y + lh * .5); g.lineTo(x + w - 10, s.y + lh * .5); g.stroke(); g.setLineDash([]); say('empty line', s.x + 93, s.y + lh * .5 + fs * .33, 88, Math.max(10.8, fs * .9), rgba(c), 'center', 600); }
      else text.slice(0, Math.floor((w - 20) / Math.min(one, sz * .61))).forEach((t, j) => { const stray = firstLine && j < card.stray, s = at(t.id, cx + j * sz * .61, ly - lh * .5); if (stray) box(s.x - 1, s.y + 1, sz * .61 + 2, lh - 2, 2, PINK); if (t.ch !== ' ') { pad.font(stray ? 800 : 600, sz, MONO); g.textAlign = 'left'; g.fillStyle = stray ? BLOOD : rgba(c); g.fillText(t.ch, s.x, s.y + lh * .5 + sz * .34); } });
      ly += lh;
    });
    if (card.need) slots(card, c, x + 10, y + h - lh * 1.9, w - 20, L);
    if (card.refused) { const t = `${card.refused} ${d.why || ''}`.trim(); pad.plate(t, x + w - 10, y + h - lh * .9, fs, PINK, BLOOD, 1); }
  }
  function slots(card, c, x, y, w, L) {
    const { fs, lh } = L, need = card.need, max = Math.floor(w / (L.cw + 2));
    tiles(card, c, x, y, w, L, max);
    const { pad } = api, got = card.body.reduce((n, t) => { const s = spots.get(t.id); return s && pad.time < s.t + s.ms / 1000 ? n : n + (t.ch === '\n' ? 2 : 1); }, 0);
    say(need > 1e9 ? 'body: the header says 4 exabytes' : `body: ${Math.min(got, need)} of ${need}`, x, y, w, fs, SOFT, 'left', 600, FONT, need > 1e9 ? 'body: 4 exabytes' : null);
  }
  function tiles(card, c, x, y, w, L, max) {
    const { lh } = L, need = card.need, got = card.body.length;
    if (need <= Math.min(12, max)) for (let i = 0; i < need; i++) { const bx = x + i * (L.cw + 3), by = y + 5, t = card.body[i]; box(bx, by, L.cw + 1, lh * 1.25, 3, null, rgba(c, .75), 1.3); if (t) { const s = at(t.id, bx, by); tile(t, s.x, s.y, L.cw + 1, lh * 1.25, rgba(c), INK, Math.min(lh * .8, L.cw * .95)); } }
    else { box(x, y + 5, w, lh * 1.1, 4, null, rgba(c, .75), 1.3); if (need < 1e9 && got) box(x + 1, y + 6, (w - 2) * Math.min(1, got / need), lh * 1.1 - 2, 3, rgba(c, .3)); card.body.slice(-max + 1).forEach((t, i) => { const s = at(t.id, x + 3 + i * (L.cw - 1), y + 7); tile(t, s.x, s.y, L.cw - 1, lh * 1.1 - 4, rgba(c), INK, Math.min(lh * .7, L.cw * .9)); }); }
  }

  /* ---------- the answers, in the order of the requests ---------- */
  function answers(d, L) {
    const { pad, g } = api, { x, y, w, h } = L.line, { fs, narrow } = L;
    box(x, y, w, h, 9, 'rgba(7,13,20,.5)', 'rgba(150,184,218,.28)');
    say(narrow ? 'answers' : 'answers, in order', x + w / 2, y + fs * 1.35, w - 10, fs, SOFT, 'center');
    const rh = narrow ? 30 : fs * 3, most = Math.floor((h - fs * 2.1) / (rh + 5)), list = d.jobs.slice(-most);
    list.forEach((j, i) => {
      if (!snap && !quick && !pad.calm && pad.time < landing && !spots.has(`job${j.ep ?? d.ep}-${j.no}`)) return;
      const s = at(`job${j.ep ?? d.ep}-${j.no}`, x + 6, y + fs * 2 + i * (rh + 5), 360), bad = j.status !== 200, sent = j.state === 'sent', c = bad ? FAIL : tone(j.no);
      g.globalAlpha = sent ? .72 : 1;
      box(s.x, s.y, w - 12, rh, 5, sent ? 'rgba(20,33,46,.8)' : 'rgba(34,49,64,.95)', rgba(c, sent ? .5 : .95), 1.4);
      box(s.x, s.y, 5, rh, 2, rgba(c));
      say(j.text, s.x + 10, s.y + rh * .42, w - 28, fs, bad ? rgba(FAIL) : PAPER, 'left', 700, FONT, j.short);
      say(j.note, s.x + 10, s.y + rh * .84, w - 28, Math.max(10.8, fs * .9), j.state === 'held' ? rgba(SET[4]) : SOFT, 'left', 600);
      g.globalAlpha = 1;
    });
  }

  /* what the people have heard */
  function heard(d, L) {
    if (!d.heard || !L.heard) return;
    const { x, y, w, h } = L.heard, { fs } = L, rh = Math.min(fs * 3.4, h / d.heard.length - 7);
    d.heard.forEach((p, i) => { const py = y + i * (rh + 7); box(x, py, w, rh, 7, 'rgba(7,13,20,.5)', p.bad ? rgba(FAIL, .85) : 'rgba(150,184,218,.28)'); say(p.name, x + 10, py + rh * .41, w - 20, fs, PAPER); say(p.text, x + 10, py + rh * .83, w - 20, fs * .95, p.bad ? rgba(FAIL) : SOFT, 'left', 600); });
  }

  /* ---------- ten pictures, one bar. The same scale in every version ---------- */
  function timeline(d, L) {
    const { g } = api, { x, y, w, h } = L.low, { fs, narrow } = L, { parts, title } = d.time, total = parts.reduce((a, p) => a + p.ms, 0), sum = `${(total / 1000).toFixed(1)} seconds`;
    say(narrow ? title.short : title.long, x, y + fs, w - 100, fs, PAPER);
    say(sum, x + w, y + fs, 96, fs, PAPER, 'right');
    const by = y + fs * 1.6, bh = Math.min(h * .34, 26); box(x, by, w, bh, 4, 'rgba(7,13,20,.6)');
    let px = x; for (const p of parts) { const pw = w * p.ms / 2000; box(px + .5, by, Math.max(1, pw - 1), bh, 2, KIND[p.kind][0] === '#5D7186' ? '#5D7186' : rgba(KIND[p.kind][0])); px += pw; }
    let kx = x; const ky = by + bh + fs * 1.25;
    for (const kind of ['knock', 'ask', 'make', 'answer']) { const [c, name] = KIND[kind], label = narrow && kind === 'make' ? 'make' : name; box(kx, ky - fs * .75, fs * .75, fs * .75, 2, typeof c === 'string' ? c : rgba(c)); say(label, kx + fs, ky, 130, Math.max(10.8, fs * .9), SOFT, 'left', 600); api.pad.font(600, Math.max(10.8, fs * .9)); kx += fs * 2 + g.measureText(label).width; }
  }

  /* ---------- the places of the server: a place for every connection ---------- */
  function places(d, L) {
    const { g, pad } = api, { x, y, w, h } = L.low, { fs, narrow } = L, list = d.places, out = d.outside, gap = narrow ? 4 : 10;
    const ow = out ? (narrow ? 78 : 168) : 0, pw = (w - ow - (out ? gap : 0) - gap * (list.length - 1)) / list.length, top = y + fs * 1.5, ph = h - fs * 1.7;
    say(narrow ? 'places of the server' : 'places of the server, one for each connection', x + ow + (out ? gap : 0), y + fs, w - ow - 10, fs, SOFT);
    if (out) {
      const bad = out.state === 'stuck', ok = out.state === 'in';
      box(x, top, ow, ph, 7, bad ? 'rgba(90,26,18,.55)' : 'rgba(7,13,20,.5)', bad ? rgba(FAIL) : ok ? rgba(SET[2]) : 'rgba(150,184,218,.4)', 1.5);
      say(out.name, x + ow / 2, top + fs * 1.3, ow - 8, fs, PAPER, 'center');
      say(out.text, x + ow / 2, top + ph - fs * .55, ow - 8, Math.max(10.8, fs * .9), bad ? rgba(FAIL) : ok ? rgba(SET[2]) : SOFT, 'center', 600, FONT, out.short);
    }
    list.forEach((p, i) => {
      const px = x + ow + (out ? gap : 0) + i * (pw + gap), slow = p.state === 'slow', free = p.state === 'free';
      box(px, top, pw, ph, 7, free ? 'rgba(7,13,20,.28)' : 'rgba(34,49,64,.92)', p.bad ? rgba(FAIL) : slow ? rgba(SET[1]) : 'rgba(150,184,218,.34)', 1.4);
      say(p.name, px + (narrow ? pw / 2 : 9), top + fs * 1.3, p.clock === null || p.clock === undefined || narrow ? pw - 12 : pw - 40, fs, free ? '#8593A1' : PAPER, narrow ? 'center' : 'left', 700, FONT, p.short);
      if (p.text) say(p.text, px + pw / 2, top + ph - fs * .6, pw - 8, Math.max(10.8, fs * .9), slow ? rgba(SET[1]) : SOFT, 'center', 700, slow ? MONO : FONT, p.tiny);
      if (p.clock !== null && p.clock !== undefined) { const r = narrow ? 6 : 9, cx = narrow ? px + pw / 2 : px + pw - r - 7, cy = narrow ? top + ph * .5 : top + r + 6; g.lineWidth = narrow ? 3 : 3.6; g.strokeStyle = 'rgba(150,184,218,.25)'; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke(); g.strokeStyle = p.clock < .3 ? rgba(FAIL) : PAPER; g.beginPath(); g.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, Math.min(1, p.clock))); g.stroke(); }
    });
  }

  function over(a) {
    api = a; const d = a.view.desk; if (!d) return;
    quick = !!a.view.quick;
    const L = layout();
    for (const s of spots.values()) s.seen = false;
    flights = 0; if (snap) landing = 0;
    dark += ((d.dead ? 1 : 0) - dark) * (a.pad.calm || snap ? 1 : .2);
    pipe(d, L); desk(d, L); answers(d, L); heard(d, L);
    if (d.time) timeline(d, L); else if (d.places) places(d, L);
    else if (d.foot) say(d.foot, L.low.x + L.low.w / 2, L.low.y + L.low.h * .4, L.low.w - 20, L.fs, SOFT, 'center', 600);
    if (dark > .03) { a.g.fillStyle = `rgba(3,6,10,${.34 * dark})`; a.g.fillRect(0, 0, a.pad.W, a.pad.H); }
    for (const [k, s] of spots) if (!s.seen) spots.delete(k);
    snap = false;
  }

  const set = base.set.bind(base);
  base.set = (view, how = {}) => { if (how.instant) { snap = true; spots.clear(); } set(view, how); };
  return base;
}

/* ---------- a copy of the server's side, as a picture needs it. The server goes on after it ---------- */
const NOTE = { work: 'being made', ready: 'ready', held: 'waits its turn', sent: 'sent', wait: 'not started' };
export function answer(j) {
  const ok = j.status === 200, what = ok ? j.body || 'empty list' : j.status === 405 ? `405: ${j.body}` : `${j.status} ${j.body}`;
  return { no: j.no, ep: j.ep, status: j.status, state: j.state, text: `${j.no}: ${what}`, short: `${j.no}: ${ok ? (j.path === '/list' ? 'the list' : (j.body || 'empty').replace('picture', 'pic').replace('added', '+')) : j.status + ' error'}`, note: j.note || (j.state === 'work' && j.path && !j.path.startsWith('/picture') ? 'working' : NOTE[j.state]) };
}
export function photo(h, more = {}) {
  const c = h?.card, copy = c && { no: c.no, lines: c.lines.map((l) => [...l]), body: [...c.body], need: c.need, stray: c.stray, refused: c.refused };
  return { size: [14, 7], desk: { pipe: h ? h.pipe.map((t) => ({ ...t })) : [], card: copy || null, jobs: h ? h.jobs.map(answer) : [], ep: h?.version ?? 0, ...more } };
}
/* Dia wants a place. state: 'wait', 'stuck' or 'in' */
export const dia = (state, text, short = text) => ({ name: 'Dia', state, text, short });
