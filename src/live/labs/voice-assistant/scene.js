/* The picture of the voice-assistant lab: one talk as a score. Time runs from left to right. On top the sound of Ann's
   voice, under it a lane for each thing the assistant does (wait for quiet, listen, think, make the voice) and a lane for
   what Ann hears. A yellow mark stands where she hears the first sound. The column at the right is what the assistant
   remembers. photo(talk) takes what the picture needs from the talk in talk.js, look(shot) turns it into a view for the
   board, and stage() draws all of it. */
import { createStage } from '../../board.js';
import { BLOOD, FAIL, INK, PAPER, PINK, SET, SHADE, SOFT, YELLOW, blend, clamp, rgba } from '../../ink.js';
import { MS } from './talk.js';

export const ms = (n) => `${Math.round(n).toLocaleString('en-US')} ms`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1), days = (s) => s.replace(/\b(friday|saturday|sunday)\b/g, cap);

/* ---------- where things stand, in units of the board ---------- */
export function plan({ narrow }) {
  if (narrow) return { narrow, size: [8, 6], x0: 1.34, x1: 6.3, name: 1.2, top: .28, wave: [.55, 1.32], lanes: { wait: [1.46, .4], listen: [1.93, .4], think: [2.4, .4], voice: [2.87, .4], hears: [3.4, .54] }, said: 4.3, rows: 3, gap: 5.25, axis: 5.75, mem: [6.45, 7.96], memTop: .28, line: .46 };
  return { narrow, size: [14, 7], x0: 2.1, x1: 10.85, name: 1.9, top: .34, wave: [.62, 1.64], lanes: { wait: [1.84, .48], listen: [2.42, .48], think: [3.0, .48], voice: [3.58, .48], hears: [4.22, .66] }, said: 5.32, rows: 2, gap: 6.14, axis: 6.62, mem: [11.15, 13.9], memTop: .34, line: .52 };
}

/* what the picture needs. The talk goes on, the picture reads it up to `now` */
export function photo(talk, now = talk.now) {
  return {
    version: talk.version, loud: talk.loud, room: talk.room, now, level: talk.level,
    said: talk.said.map((w) => ({ ...w })), rooms: talk.rooms.map((r) => ({ ...r })),
    turns: talk.turns.map((u) => ({ ...u, bars: u.bars.map((b) => ({ ...b })), pieces: u.pieces.map((p) => ({ ...p })) })),
    past: talk.past.slice(-40),
  };
}
/* the turn that the picture is about at this moment: the last one whose question is over */
export const focusOf = (shot) => shot.turns.findLast((u) => u.saidAt <= shot.now) ?? null;
/* the part of the time that the picture shows */
export function frame(shot, turn = focusOf(shot), wide = 4400) {
  const last = turn ? turn.saidAt : shot.said.length ? shot.said.at(-1).to : 0, t0 = last - 1300, need = (turn?.first && turn.first <= shot.now ? turn.first : Math.min(shot.now, last + 1800)) + 900;
  return [t0, Math.max(t0 + wide, need)];
}

/* more: { quick, focus: a turn, window: [t0, t1], press: true, jolt, burst } */
export function look(shot, room, more = {}) {
  const P = plan(room), turn = more.focus === undefined ? focusOf(shot) : more.focus, [t0, t1] = more.window ?? frame(shot, turn);
  const hidden = (k, value) => ({ k, at: [0, 0], value, show: () => '' });
  return { size: P.size, quick: more.quick, jolt: more.jolt, labels: [hidden('now', shot.now), hidden('t0', t0), hidden('t1', t1)], score: { shot, P, turn, press: more.press, deafNote: more.deafNote } };
}

/* ---------- drawing ---------- */
const COLOR = { wait: [128, 150, 175], listen: SET[0], read: SET[3], write: SET[1], voice: SET[2], hears: SET[5] };
const NAMES = { wait: 'wait', listen: 'listen', think: 'think', voice: 'voice', hears: 'she hears' };

function draw(api) {
  const { g, words, plate, X, Y, U, V, pad } = api, view = api.view, score = view?.score; if (!score) return;
  const { shot, P } = score, tween = (k, v) => pad.get('c', k)?.now.value ?? v, now = tween('now', shot.now), t0 = tween('t0', view.labels[1].value), t1 = tween('t1', view.labels[2].value);
  const fs = api.fs, k = pad.k, small = Math.max(10.6, fs * .92), L = X(P.x0), R = X(P.x1), tx = (t) => L + (t - t0) / (t1 - t0) * (R - L), inside = (x) => x >= L - 1 && x <= R + 1;
  /* under traffic: her question is over, but the assistant does not know it yet */
  const quiet = score.press !== undefined ? shot.said.findLast((w) => w.to <= now && !w.deaf) : null;
  const turn = quiet && quiet.to > (score.turn?.saidAt ?? -1e9) && now - quiet.to > 600 && !shot.turns.some((u) => u.saidAt >= quiet.to) ? { saidAt: quiet.to, first: null, end: now } : score.turn;
  const fit = (t, short, max, size = fs, w = 700) => pad.fit(t, short, max, size, w);
  const rect = (x, y, w, h, fill, stroke, r = 4 * k, dash = null) => { if (w <= 0) return; g.beginPath(); g.roundRect(x, y, w, h, Math.min(r, w / 2)); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { if (dash) g.setLineDash(dash); g.lineWidth = 1.3; g.strokeStyle = stroke; g.stroke(); g.setLineDash([]); } };
  const line = (x1, y1, x2, y2, color, wd = 1.3, dash = null) => { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); if (dash) g.setLineDash(dash); g.lineWidth = wd; g.strokeStyle = color; g.stroke(); g.setLineDash([]); };
  const lane = (name) => { const [y, h] = P.lanes[name]; return [Y(y), V(h)]; };

  /* the lanes and their names */
  const [waveTop, waveBottom] = [Y(P.wave[0]), Y(P.wave[1])];
  words('Ann', X(P.name), (waveTop + waveBottom) / 2 + fs * .1, 800, fs * 1.08, rgba(SET[0]), 'right');
  rect(L, waveTop, R - L, waveBottom - waveTop, 'rgba(7,13,20,.55)', 'rgba(140,180,220,.16)');
  for (const name in P.lanes) { const [y, h] = lane(name); rect(L, y, R - L, h, name === 'hears' ? 'rgba(140,222,220,.07)' : 'rgba(150,184,218,.055)', null); words(name === 'hears' && P.narrow ? 'hears' : NAMES[name], X(P.name), y + h / 2 + small * .36, 700, small, SOFT, 'right'); }

  /* the silence: everything between her last word and the first sound */
  const answered = turn?.first !== null && turn?.first !== undefined && turn.first <= now, until = turn ? (answered ? turn.first : now) : 0;
  if (turn && until > turn.saidAt) { const a = clamp(tx(turn.saidAt), L, R), b = clamp(tx(until), L, R); rect(a, waveTop, b - a, Y(P.lanes.hears[0] + P.lanes.hears[1]) - waveTop, 'rgba(236,238,239,.06)', null, 0); }

  /* her voice, and the noise of the room, as loudness: 20 ms in each stroke */
  const high = (v) => Math.sqrt(clamp(v / .3, 0, 1)) * (waveBottom - waveTop - 3), step = Math.max(20, Math.round((t1 - t0) / (R - L) * 3 / 20) * 20), wd = Math.max(1.2, (R - L) / (t1 - t0) * step - 1.2);
  const deaf = (t) => shot.said.some((w) => w.deaf && t >= w.from && t < w.to);
  for (let t = Math.ceil(t0 / step) * step; t < Math.min(now, t1); t += step) {
    const v = shot.level(t); if (v <= 0) continue; const x = tx(t); if (x < L || x + wd > R) continue;
    const loud = v > shot.loud, h = high(v) * (v > .1 ? .82 + .18 * Math.abs(Math.sin(t / 37)) : .75 + .25 * Math.abs(Math.sin(t * 7.1)));
    g.fillStyle = deaf(t) ? 'rgba(150,165,180,.45)' : loud ? rgba(v > .1 ? SET[0] : SET[1]) : 'rgba(150,165,180,.5)'; g.fillRect(x, waveBottom - h - 1, wd, h);
  }
  /* the line: louder than this counts as somebody speaking */
  const ly = waveBottom - high(shot.loud) - 1; line(L, ly, R, ly, 'rgba(236,238,239,.75)', 1.2, [5 * k, 4 * k]);
  words('the line', X(P.name), Math.min(waveBottom, ly + small * .7), 600, small, SOFT, 'right');

  /* what the assistant does, turn by turn */
  for (const u of shot.turns) {
    for (const stage of ['wait', 'listen', 'think', 'voice']) {
      const list = u.bars.filter((b) => (stage === 'think' ? b.stage === 'read' || b.stage === 'write' : b.stage === stage) && b.from < now);
      const [y, h] = lane(stage), top = y + h * .12, tall = h * .76;
      list.forEach((b, i) => {
        const end = Math.min(b.to, now), a = tx(b.from), z = tx(end); if (z < L || a > R) return; const c = COLOR[b.stage], x = clamp(a, L, R), w = Math.max(2, clamp(z, L, R) - x);
        rect(x, top, w - 1, tall, rgba(blend([18, 28, 40], c, b.stage === 'wait' ? .3 : .8)), rgba(c, .9), 3 * k, b.cut ? [3, 3] : null);
        if (b.stage === 'wait') { const [t, z2] = fit(ms(u.end - u.saidAt) + ' of quiet', ms(u.end - u.saidAt), w - 8, small); if (t && end >= b.from + 300) words(t, x + w / 2, top + tall / 2 + z2 * .36, 700, z2, PAPER, 'center'); }
        if (b.stage === 'write' && u.pieces.length > 1 && w > 15 && b.part !== undefined) words(String(b.part + 1), x + w / 2, top + tall / 2 + small * .36, 800, small, PAPER, 'center');
      });
      /* how long it took, written behind the bar, when there is room */
      if (stage === 'wait' || !list.length) continue;
      const first = list[0], lastOne = list.at(-1), many = stage === 'voice' && u.pieces.length > 1;
      const done = stage === 'think' ? lastOne.to : first.to; if (done > now) continue;
      pad.font(700, small);
      /* thinking: written in front of its bars, where the lane is empty and the yellow mark is not in the way */
      const text = ms(stage === 'think' ? lastOne.to - first.from : first.to - first.from), width = g.measureText(text).width;
      if (stage === 'think') { const at = tx(first.from) - 5 - width; if (at >= L && tx(lastOne.to) <= R) words(text, at, y + h / 2 + small * .36, 700, small, PAPER); continue; }
      /* where the yellow mark of the first sound would run through the number, it stands in front, or is left out */
      const behind = tx(first.to) + 5, front = tx(first.from) - 5 - width, mark = answered ? tx(turn.first) : null, at = mark !== null && mark > behind - 4 && mark < behind + width + 4 ? (front >= L ? front : R) : behind, next = many ? list[1]?.from : shot.turns.filter((o) => o !== u).flatMap((o) => o.bars).find((b) => b.stage === stage && b.from >= done)?.from;
      if (at >= L && at + width <= R && (next === undefined || next > now || tx(next) > at + width + 3)) words(text, at, y + h / 2 + small * .36, 700, small, PAPER);
    }
    /* what she hears: a block for each word of the answer */
    const [y, h] = lane('hears');
    u.pieces.forEach((piece) => {
      if (piece.from >= now && !(u.cut !== null && u.cut <= now)) return;
      piece.words.forEach((word, i) => {
        const from = piece.from + i * MS.piece, lost = u.cut !== null && u.cut <= now && from + MS.piece > u.cut, a = tx(from), z = tx(Math.min(from + MS.piece - 40, lost ? from + MS.piece : now));
        if (z < L || a > R || (!lost && from >= now)) return; const x = clamp(a, L, R), w = clamp(lost ? tx(from + MS.piece - 40) : z, L, R) - x; if (w < 1) return;
        if (lost) { rect(x, y + h * .2, w, h * .6, null, 'rgba(255,122,102,.55)', 2 * k, [3, 3]); return; }
        rect(x, y + h * .14, w, h * .72, rgba(COLOR.hears, .85), null, 2 * k);
        const jag = h * .24; g.fillStyle = 'rgba(8,20,24,.55)'; for (let q = 3; q < w - 3; q += 5) { const q2 = jag * (.35 + .65 * Math.abs(Math.sin((q + i * 9) * .9))); g.fillRect(x + q, y + h / 2 - q2, 2, q2 * 2); }
      });
    });
    if (u.cut !== null && u.cut <= now && inside(tx(u.cut))) { const x = tx(u.cut); line(x, y - 2, x, y + h + 2, rgba(FAIL), 3 * k); pad.cross(x, y + h * .5, 8 * k); }
  }

  /* the yellow mark: here she hears the first sound */
  if (turn && answered && inside(tx(turn.first))) { const x = tx(turn.first), bottom = Y(P.lanes.hears[0] + P.lanes.hears[1]) + 3; line(x, waveBottom + 2, x, bottom, YELLOW, 3 * k); g.fillStyle = YELLOW; pad.path([x - 6 * k, waveBottom + 1], [x + 6 * k, waveBottom + 1], [x, waveBottom + 10 * k]); g.fill(); }
  /* how long she has heard nothing */
  if (turn && now > turn.saidAt + 60 && turn.end !== undefined) {
    const y = Y(P.gap), a = clamp(tx(turn.saidAt), L, R), b = clamp(tx(until), L, R), slow = until - turn.saidAt > 1500, color = answered ? YELLOW : PAPER;
    if (b - a > 4) { line(a, y - 9 * k, b, y - 9 * k, color, 2); line(a, y - 14 * k, a, y - 4 * k, color, 2); line(b, y - 14 * k, b, y - 4 * k, color, 2); }
    if (turn.deafAnswer !== true) { const text = `${ms(until - turn.saidAt)} of silence`; pad.font(700, fs * 1.1); const w = g.measureText(text).width + fs; plate(text, clamp((a + b) / 2, L + w / 2, R - w / 2), y + fs * .55, fs * 1.1, answered ? (slow ? PINK : YELLOW) : SHADE, answered ? (slow ? BLOOD : INK) : PAPER); }
  }
  /* seconds, counted from her last word */
  if (turn && !P.narrow) { const y = Y(P.axis); line(L, y - 7 * k, R, y - 7 * k, 'rgba(160,186,212,.35)'); for (let s = -2; s <= 8; s++) { const x = tx(turn.saidAt + s * 500); if (x < L + 18 || x > R - 18) continue; line(x, y - 7 * k, x, y - 2 * k, 'rgba(160,186,212,.6)'); words(s === 0 ? 'last word' : `${s > 0 ? '+' : ''}${s / 2} s`, x, y + small * .9, 500, small, SOFT, 'center'); } }

  /* what she says, on top */
  const group = shot.said.filter((w) => w.from < now).at(-1)?.group;
  if (group !== undefined) {
    const mine = shot.said.filter((w) => w.group === group), heard = mine.filter((w) => w.from < now), deafNow = heard.some((w) => w.deaf);
    const text = `Ann: ${cap(days(heard.map((w) => w.word).join(' ')))}${heard.length === mine.length ? (heard[0].word === 'stop' ? '.' : '?') : ' …'}${deafNow ? '  (not heard)' : ''}`;
    const [t, z] = fit(text, null, X(P.x1) - 4 - (P.narrow ? X(0) + 4 : L), fs * 1.12, 700); if (t) words(t, P.narrow ? X(.1) : L, Y(P.top) + z * .36, 700, z, deafNow ? rgba(FAIL) : PAPER);
  }
  /* what the assistant says, below the lanes. Words that nobody heard are crossed out */
  const spoken = shot.turns.flatMap((u) => u.pieces.map((p) => ({ u, p }))).filter(({ p, u }) => p.from < now && !(u.cut !== null && p.from >= u.cut)).at(-1);
  if (spoken && (!turn || spoken.u.saidAt >= turn.saidAt - 1 || now - spoken.p.from < spoken.p.words.length * MS.piece + 600)) {
    const { u, p } = spoken, room = (P.narrow ? X(P.x1) - X(.1) : R - L), x0 = P.narrow ? X(.1) : L, size = small * (P.narrow ? 1 : 1.04); let x = x0, row = 0;
    pad.font(700, size); const space = g.measureText(' ').width, lineH = size * 1.3, all = ['It says:', ...p.words];
    all.forEach((word, i) => {
      const at = p.from + (i - 1) * MS.piece, cut = i > 0 && u.cut !== null && u.cut <= now && at + MS.piece > u.cut; if (i > 0 && !cut && at >= now) return;
      pad.font(700, size); const w = g.measureText(word).width; if (x + w > x0 + room) { x = x0; row++; } if (row >= P.rows + 1) return;
      const y = Y(P.said) + row * lineH; words(word, x, y, 700, size, i === 0 ? SOFT : cut ? 'rgba(255,150,135,.75)' : PAPER); if (cut) line(x, y - size * .32, x + w, y - size * .32, rgba(FAIL), 1.6); x += w + space;
    });
  }

  /* what it remembers */
  const [m0, m1] = P.mem, mx = X(m0), mw = U(m1 - m0), snap = shot.past.filter((s) => s.at <= now).at(-1) ?? shot.past[0];
  words(P.narrow ? 'memory' : 'it remembers', mx, Y(P.memTop) + fs * .36, 800, fs, PAPER);
  if (shot.version === 0) { rect(mx, Y(P.memTop + .55), mw, V(1.1), 'rgba(7,13,20,.45)', 'rgba(160,186,212,.4)', 5 * k, [5, 5]); words('nothing', mx + mw / 2, Y(P.memTop + 1.18), 700, fs, SOFT, 'center'); return; }
  const fill = clamp(snap.words / shot.room, 0, 1), by = Y(P.memTop + .36);
  words(`${snap.words} of ${shot.room}${P.narrow ? '' : ' words'}`, mx, by + small * .75, 600, small, SOFT);
  rect(mx, by + small * 1.1, mw, 5 * k, 'rgba(150,184,218,.18)', null); rect(mx, by + small * 1.1, mw * fill, 5 * k, fill > .9 ? rgba(SET[1]) : rgba(SET[2]), null);
  let y = Y(P.memTop + (P.narrow ? 1.04 : .98)); const h = V(P.line);
  const row = (l, gone) => {
    const mine = l.who === 'User', c = gone ? FAIL : mine ? SET[0] : SET[5], full = `${mine ? 'Ann' : 'It'}: ${days(l.text)}`, short = mine ? 'Ann asks' : 'answer';
    rect(mx, y, mw, h * .84, gone ? 'rgba(90,20,12,.5)' : rgba(blend([16, 26, 38], c, .2)), rgba(c, .85), 4 * k, gone ? [4, 3] : null);
    let text = P.narrow ? short : full; pad.font(600, small); if (!P.narrow && g.measureText(text).width > mw - 10) { while (text.length > 6 && g.measureText(text + '…').width > mw - 10) text = text.slice(0, -1); text = text.trimEnd() + '…'; }
    const [t, z] = fit(text, P.narrow ? short : null, mw - 6, small, 600); if (t) words(t, mx + 5, y + h * .42 + z * .36, 600, z, gone ? rgba([255, 170, 155]) : PAPER); if (gone) line(mx + 4, y + h * .42, mx + mw - 4, y + h * .42, rgba(FAIL), 1.6); y += h;
  };
  const room = P.narrow ? 7 : 8; snap.lines.slice(-room).forEach((l) => row(l, false));
  if (snap.gone) { y += 4 * k; words(P.narrow ? 'left out' : 'left out, no room:', mx, y + small * .9, 700, small, rgba(FAIL)); y += small * 1.25; row(snap.gone, true); }
}
export const stage = (canvas, o) => createStage(canvas, { ...o, under: (api) => { draw(api); const s = api.view?.score; if (s?.press) { const [y, h] = s.P.lanes.hears; api.pad.hit('stop', api.X(s.P.x0), api.Y(y), api.U(s.P.x1 - s.P.x0), api.V(h)); } } });
