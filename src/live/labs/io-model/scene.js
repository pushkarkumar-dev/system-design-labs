/* The picture of the io-model lab: a wall of doors, one for each connection. Bytes fall behind a door and its bell
   lights. In front of the wall are the workers, below it the kernel, and every walk to the kernel is a light that drops
   into it. photo(server) takes a picture of the server in doors.js, look(shot, room) turns it into a view for the board,
   and stage() draws what only this lab has: the doors, the bells, the workers, the list and the trays. */
import { createStage } from '../../board.js';
import { BLOOD, FAIL, GOOD, INK, PAPER, PINK, SHADE, SOFT, YELLOW, blend, clamp, rgba } from '../../ink.js';
import { CROWD, DOORS, PART, PIECES, STACK } from './doors.js';

const BLUE = [143, 196, 255];

/* a copy of everything that the picture needs. The server goes on, the picture stays */
export function photo(w, more = {}) {
  const doors = Array.from({ length: DOORS }, () => null);
  for (const c of w.conns) {
    if (c.door < 0) continue;
    doors[c.door] = { id: c.id, name: c.name, state: c.state, blocks: Math.ceil(c.inbox / PART), sent: c.sent, half: c.sent > 0 && c.whole === null, big: c.big, left: c.left, waited: c.whole !== null && c.state !== 'done' ? w.t - c.whole : 0 };
  }
  const item = (r) => ({ id: r.id, door: r.door, front: !!r.front, write: !!r.write, name: r.c?.name || '' });
  const slip = (o) => ({ id: o.id, kind: o.kind, door: o.door, name: o.c?.name || '' });
  const whole = w.waiting();
  return {
    version: w.version, t: w.t, crowd: w.crowd, doors,
    workers: w.workers.map((m) => ({ key: m.key, at: m.at, stuck: m.stuck })),
    cards: [...w.batch, ...w.list].map(item),
    orders: w.orders.map(slip), done: w.done.map(slip), held: w.pending.length,
    walks: w.total, waiting: whole.length, longest: Math.max(0, ...whole.map((c) => w.t - c.whole)), threads: w.threads(), ...more,
  };
}

/* where things stand, in units of the board */
export function plan({ narrow }) {
  if (narrow) return { narrow, size: [8, 6], wall: { x: .1, y: .04, cw: .78, ch: .94 }, kern: [.1, 3.9, 7.8, .5], panel: [.1, 4.52, 7.8, 1.44], home: [7.68, 5.94] };
  return { narrow, size: [14, 7], wall: { x: .2, y: .14, cw: 1, ch: 1.39 }, kern: [.2, 5.96, 10, .88], panel: [10.45, .14, 3.37, 6.7], home: [13.2, 6.55] };
}
/* a place in the crowd for each of the 40 doors that somebody uses, among 100 by 100 points */
const spot = (i) => ({ col: (i * 37 + 11) % 100, row: (i * 61 + 7) % 100 });
export function doorAt(P, i, crowd) {
  const { x, y, cw, ch } = P.wall;
  if (crowd) { const s = spot(i); return [x + (s.col + .5) * cw * 10 / 100, y + (s.row + .5) * ch * 4 / 100]; }
  return [x + (i % 10 + .5) * cw, y + (Math.floor(i / 10) + .58) * ch];
}
/* the feet of a worker who stands at a door */
const stand = (P, i, crowd) => { const [x, y] = doorAt(P, i, crowd); return crowd ? [x + .1, y + .22] : [x + P.wall.cw * .24, y + P.wall.ch * .4]; };
const word = (s, front) => (front ? 'front door' : s.name || `door ${s.door + 1}`);

/* ---------- the view ---------- */
/* more: { quick, gold, say, press, mark: {door: words}, scale } */
export function look(shot, room, more = {}) {
  const P = plan(room), bricks = [], [px, py, pw] = P.panel, v = shot.version;
  const ghost = (k, [x, y]) => bricks.push({ k, at: [x, y], size: [.001, .001] });
  for (let i = 0; i < DOORS; i++) ghost('D' + i, doorAt(P, i, shot.crowd));
  ghost('kernel', [P.kern[0] + P.kern[2] / 2, P.kern[1]]);
  for (const m of shot.workers) ghost('W' + m.key, m.at === null || m.at === undefined ? P.home : stand(P, m.at, shot.crowd));

  if (v === 2) {
    const max = P.narrow ? 5 : 8;
    shot.cards.slice(0, max).forEach((c, i) => bricks.push({
      k: 'card' + c.id + (c.write ? 'w' : ''), from: c.front ? undefined : 'D' + c.door,
      at: P.narrow ? [1.62 + i * 1.04, py + .56] : [px + .22, py + .78 + i * .58], size: P.narrow ? [.98, .6] : [pw - .44, .5],
      text: word(c, c.front), short: c.front ? 'front' : c.name || String(c.door + 1), tone: i === 0 ? 'gold' : 'plain', solid: true,
    }));
  }
  if (v === 3) {
    const max = P.narrow ? 6 : 8, say = (o) => (o.kind === 'accept' ? 'let in' : `${o.kind} ${o.name || o.door + 1}`);
    const place = (side, i) => (P.narrow ? [.18 + side * 3.95 + (i % 3) * 1.12, py + .62 + Math.floor(i / 3) * .42] : [px + .18 + (i % 2) * 1.54, py + .62 + side * 3.3 + Math.floor(i / 2) * .52]);
    [shot.orders, shot.done].forEach((list, side) => list.slice(0, max).forEach((o, i) => bricks.push({
      k: 'slip' + o.id, from: side ? 'kernel' : undefined, at: place(side, i), size: P.narrow ? [1.07, .38] : [1.46, .44], text: say(o), short: o.kind === 'accept' ? 'in' : o.name || `${o.kind[0]} ${o.door + 1}`, tone: side ? 'good' : 'plain', solid: !!side,
    })));
  }
  return { size: P.size, quick: !!more.quick, arc: false, jolt: more.jolt, bricks, scene: { P, shot, ...more } };
}

/* ---------- drawing ---------- */
export function stage(canvas, o) {
  let walked = null;
  const round = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); };

  /* a person: feet at x, y. s is the height */
  function figure(g, x, y, s, body, asleep) {
    const r = s * .2;
    g.fillStyle = 'rgba(3,7,11,.45)'; g.beginPath(); g.ellipse(x, y, s * .34, s * .09, 0, 0, 7); g.fill();
    g.lineWidth = Math.max(1, s * .05); g.strokeStyle = 'rgba(6,11,17,.9)';
    g.beginPath(); g.moveTo(x - s * .3, y); g.quadraticCurveTo(x - s * .28, y - s * .62, x, y - s * .62); g.quadraticCurveTo(x + s * .28, y - s * .62, x + s * .3, y); g.closePath(); g.fillStyle = body; g.fill(); g.stroke();
    g.beginPath(); g.arc(x, y - s * .77, r, 0, 7); g.fillStyle = body; g.fill(); g.stroke();
    g.strokeStyle = g.fillStyle = 'rgba(8,15,23,.95)'; g.lineWidth = Math.max(1, s * .045);
    for (const d of [-.38, .38]) { if (asleep) { g.beginPath(); g.moveTo(x + d * r - r * .2, y - s * .77); g.lineTo(x + d * r + r * .2, y - s * .77); g.stroke(); } else { g.beginPath(); g.arc(x + d * r, y - s * .79, Math.max(.8, r * .15), 0, 7); g.fill(); } }
  }
  function bell(g, x, y, r, color, ringing, time) {
    g.save(); g.translate(x, y); if (ringing) g.rotate(Math.sin(time * 14) * .28);
    g.fillStyle = color; g.strokeStyle = 'rgba(6,11,17,.85)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(-r, r * .55); g.quadraticCurveTo(-r * .72, r * .25, -r * .66, -r * .25); g.quadraticCurveTo(-r * .55, -r, 0, -r); g.quadraticCurveTo(r * .55, -r, r * .66, -r * .25); g.quadraticCurveTo(r * .72, r * .25, r, r * .55); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.arc(0, r * .82, r * .24, 0, 7); g.fill(); g.restore();
    if (ringing) { g.strokeStyle = color; g.lineWidth = Math.max(1, r * .2); g.lineCap = 'round'; for (const s of [-1, 1]) { g.beginPath(); g.arc(x, y, r * 1.55, s > 0 ? -.55 : Math.PI - .25, s > 0 ? .25 : Math.PI + .55); g.stroke(); } g.lineCap = 'butt'; }
  }

  function door(api, s, i, focus) {
    const { g, pad, X, Y, U, V, fs, words } = api, { P, shot } = s, d = shot.doors[i], [cx, cy] = doorAt(P, i, false), w = U(P.wall.cw) * (P.narrow ? .74 : .62), h = V(P.wall.ch) * .72, x = X(cx) - w / 2, y = Y(cy) - h / 2;
    const state = !d ? 'free' : d.state === 'done' ? 'done' : d.blocks || (d.sent && !d.half) ? 'rung' : d.half ? 'half' : 'silent', late = d && d.waited > (d.big ? 6 : 2.5);
    if (s.press && state === 'free') { pad.hit('door:' + i, x, y, w, h); if (pad.hot === 'door:' + i) { g.lineWidth = 2; g.strokeStyle = PAPER; round(g, x - 3, y - 3, w + 6, h + 6, 6); g.stroke(); } }
    g.globalAlpha = state === 'free' ? .45 : 1;
    round(g, x - 3, y - 3, w + 6, h + 3, 5); g.fillStyle = 'rgba(5,10,15,.8)'; g.fill();
    const f = g.createLinearGradient(x, y, x + w, y); const base = state === 'done' ? [30, 66, 52] : late ? [86, 38, 34] : state === 'free' ? [22, 34, 48] : [44, 70, 98];
    f.addColorStop(0, rgba(blend(base, [255, 255, 255], .07))); f.addColorStop(1, rgba(blend(base, [0, 0, 0], .25)));
    round(g, x, y, w, h, 3); g.fillStyle = f; g.fill();
    g.lineWidth = focus ? 3 : 1; g.strokeStyle = focus ? YELLOW : late ? rgba(FAIL, .9) : 'rgba(150,184,218,.38)'; g.stroke();
    /* a window with somebody behind it, and the knob */
    if (state !== 'free') {
      const wx = x + w * .18, wy = y + h * .09, ww = w * .64, wh = h * .36; round(g, wx, wy, ww, wh, 3); g.fillStyle = state === 'done' ? 'rgba(150,226,170,.16)' : 'rgba(255,238,190,.2)'; g.fill();
      if (state === 'done') pad.check(x + w / 2, wy + wh / 2, Math.min(wh, ww) * .46, rgba(GOOD), '#0E2A1B');
      else { g.fillStyle = 'rgba(232,240,248,.75)'; g.beginPath(); g.arc(x + w / 2, wy + wh * .42, wh * .2, 0, 7); g.fill(); g.beginPath(); g.arc(x + w / 2, wy + wh, wh * .34, Math.PI, 0); g.fill(); }
    }
    g.fillStyle = 'rgba(214,230,244,.7)'; g.beginPath(); g.arc(x + w * .84, y + h * .56, Math.max(1.3, w * .045), 0, 7); g.fill();
    /* the bytes that lie behind it: a block is 4 KB, and half a request is half a block */
    const bh = h * (P.narrow ? .14 : .13), bw = w * .66;
    if (d && d.state !== 'done') for (let n = 0; n < Math.min(2, d.blocks); n++) {
      const by = y + h - (n + 1) * (bh + 2.5) - 1, part = d.half ? .5 : 1; round(g, x + (w - bw) / 2, by, bw * part, bh, 2); g.fillStyle = late ? '#FFB3A4' : rgba(BLUE); g.fill(); g.strokeStyle = 'rgba(6,11,17,.7)'; g.lineWidth = 1; g.stroke();
    }
    g.globalAlpha = 1;
    const br = Math.max(4.5, V(P.wall.ch) * .085), bx = x + w / 2, byy = y - br * 1.25;
    if (state === 'rung') bell(g, bx, byy, br, late ? rgba(FAIL) : rgba(BLUE), true, pad.time + i);
    else if (state !== 'free') bell(g, bx, byy, br * .8, state === 'done' ? rgba(GOOD, .75) : 'rgba(150,170,190,.55)', false, 0);
    /* a big answer: the parts that have not gone out yet stand beside the door */
    if (d?.big && d.state !== 'done') { const q = Math.min(h / 5, w * .3); for (let n = 0; n < PIECES; n++) { round(g, x - q - 4, y + h - (n + 1) * (q + 2), q, q, 2); g.fillStyle = n < d.left ? PAPER : 'rgba(150,184,218,.14)'; g.fill(); g.strokeStyle = 'rgba(6,11,17,.8)'; g.lineWidth = 1; g.stroke(); } }
    if (d?.name && d.state !== 'done') api.plate(d.name, x + w / 2, y + h * .2, fs * .95, focus ? YELLOW : SHADE, focus ? INK : '#F1F4F6');
  }

  /* 10,000 doors, as fine points */
  function crowd(api, s) {
    const { g, pad, X, Y, U, V, fs } = api, { P, shot } = s, { x, y, cw, ch } = P.wall, x0 = X(x), y0 = Y(y), dx = U(cw * 10) / 100, dy = V(ch * 4) / 100, dot = Math.max(1, Math.min(dx, dy) * .52), staffed = shot.version === 1;
    g.fillStyle = staffed ? 'rgba(232,198,150,.62)' : 'rgba(146,176,206,.4)'; g.beginPath(); for (let r = 0; r < 100; r++) for (let c = 0; c < 100; c++) g.rect(x0 + (c + .5) * dx - dot / 2, y0 + (r + .5) * dy - dot / 2, dot, dot); g.fill();
    shot.doors.forEach((d, i) => {
      if (!d || (!d.blocks && d.state !== 'done' && !d.sent)) return; const [ux, uy] = doorAt(P, i, true), px = X(ux), py = Y(uy), done = d.state === 'done', late = d.waited > 2.5, r = (P.narrow ? 3 : 5) * pad.k;
      g.beginPath(); g.arc(px, py, r, 0, 7); g.fillStyle = done ? rgba(GOOD) : late ? rgba(FAIL) : rgba(BLUE); g.fill();
      if (!done) { g.lineWidth = 1.6; g.strokeStyle = late ? rgba(FAIL) : rgba(BLUE); g.beginPath(); g.arc(px, py, r * 2 + (pad.calm ? 0 : Math.sin(pad.time * 6 + i) * 1.5), 0, 7); g.stroke(); }
    });
    api.plate(`${CROWD.toLocaleString('en-US')} doors`, X(x + cw * 5), Y(y) + fs * 1.1, fs * 1.15, PAPER, INK);
  }

  function kernel(api, s) {
    const { g, pad, X, Y, U, V, fs, words } = api, { P, shot } = s, [kx, ky, kw, kh] = P.kern, x = X(kx), y = Y(ky), w = U(kw), h = V(kh);
    const f = g.createLinearGradient(0, y, 0, y + h); f.addColorStop(0, '#2C3F55'); f.addColorStop(1, '#16222F'); round(g, x, y, w, h, 8); g.fillStyle = f; g.fill(); g.lineWidth = 1.3; g.strokeStyle = 'rgba(150,184,218,.45)'; g.stroke();
    g.fillStyle = 'rgba(235,245,255,.2)'; g.fillRect(x + 8, y + 1.5, w - 16, 1.5);
    words('the kernel', x + 12, y + h / 2 + fs * .4, 700, fs * 1.12, PAPER);
    const n = (shot.walks - (s.walks0 || 0)).toLocaleString('en-US'); g.textAlign = 'right';
    const tw = words(n, x + w - 12, y + h / 2 + fs * .55, 800, fs * 1.6, s.gold === 'walks' ? YELLOW : PAPER, 'right');
    words(P.narrow ? 'walks' : 'walks to the kernel', x + w - 20 - tw, y + h / 2 + fs * .4, 600, fs, SOFT, 'right');
    if (shot.version === 3 && shot.held) words(`holds ${shot.held} ${shot.held === 1 ? 'order' : 'orders'}`, x + w * (P.narrow ? .43 : .42), y + h / 2 + fs * .4, 600, fs, '#BFD8F5', 'center');
  }

  function panel(api, s) {
    const { g, pad, X, Y, U, V, fs, words } = api, { P, shot } = s, v = shot.version, [px, py, pw, ph] = P.panel, x = X(px), y = Y(py), w = U(pw), h = V(ph);
    round(g, x, y, w, h, 9); g.fillStyle = 'rgba(20,33,48,.82)'; g.fill(); g.lineWidth = 1.2; g.strokeStyle = 'rgba(150,184,218,.28)'; g.stroke();
    const big = (label, value, bad, row) => {
      if (P.narrow) { const cx = x + w * (row ? .66 : .24); words(value, cx, y + h * .52, 800, fs * 2, bad ? '#FF9C8A' : PAPER, 'center'); words(label, cx, y + h * .82, 600, fs, SOFT, 'center'); }
      else { const top = y + 14 + row * V(1.75); words(label, x + w / 2, top + fs * 1.2, 600, fs * 1.05, SOFT, 'center'); words(value, x + w / 2, top + fs * 4.4, 800, fs * 2.9, bad ? '#FF9C8A' : PAPER, 'center'); }
    };
    if (v === 0) {
      big('waiting for an answer', shot.waiting.toLocaleString('en-US'), shot.waiting > 2, 0);
      big(P.narrow ? 'longest wait' : 'the longest waits', `${Math.round(shot.longest)} s`, shot.longest > 4, 1);
    } else if (v === 1) {
      big('workers for the doors', shot.threads.toLocaleString('en-US'), shot.threads > 100, 0);
      const bytes = shot.threads * STACK; big(P.narrow ? 'set aside' : 'memory set aside', bytes >= 1e9 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : bytes > 0 && bytes < 1024 ** 2 ? `${bytes / 1024} KB` : `${Math.round(bytes / 1024 ** 2)} MB`, bytes >= 1e9, 1);
    } else if (v === 2) {
      words(P.narrow ? 'rung list' : 'the rung list', x + (P.narrow ? 8 : 14), y + (P.narrow ? h * .34 : fs * 1.9), 700, fs * 1.1, PAPER);
      const max = P.narrow ? 5 : 8, more = shot.cards.length - max;
      if (more > 0) words(`and ${more.toLocaleString('en-US')} more`, x + w / 2, y + (P.narrow ? h - 6 : V(5.75)), 600, fs, SOFT, 'center');
      if (!shot.cards.length && !P.narrow) words('no door has rung', x + w / 2, y + V(1.2), 600, fs, SOFT, 'center');
    } else {
      const trays = P.narrow ? [[x + 4, y + 4, w / 2 - 6, h - 8], [x + w / 2 + 2, y + 4, w / 2 - 6, h - 8]] : [[x + 6, y + 8, w - 12, V(3.05)], [x + 6, y + 8 + V(3.3), w - 12, V(3.2)]];
      trays.forEach(([tx, ty, tw, th], i) => {
        round(g, tx, ty, tw, th, 7); g.fillStyle = i ? 'rgba(46,92,70,.3)' : 'rgba(70,104,140,.25)'; g.fill(); g.lineWidth = 1; g.strokeStyle = i ? rgba(GOOD, .45) : 'rgba(150,184,218,.45)'; g.stroke();
        words(i ? 'done' : 'orders', tx + 10, ty + fs * 1.45, 700, fs * 1.08, i ? '#BCEFCB' : '#CFE4FA');
      });
    }
  }

  function workers(api, s) {
    const { g, pad, X, Y, U, V, fs, words } = api, { P, shot } = s, many = shot.version === 1;
    for (const m of shot.workers) {
      const at = api.where('W' + m.key); if (!at) continue; const x = at.x, y = at.y, boss = m.key === 'boss';
      if (many && !boss) { if (shot.crowd) continue; const asleep = !!m.stuck; figure(g, x, y, V(P.wall.ch) * .4, asleep ? '#7E94AA' : '#FFFFFF', asleep); continue; }
      const size = V(P.wall.ch) * (P.narrow ? .6 : .56), home = m.at === null || m.at === undefined;
      figure(g, x, y, size, many ? '#C9D6E2' : YELLOW, false);
      if (!m.stuck || (many && !boss)) continue;
      const dots = pad.calm ? '...' : '.'.repeat(1 + Math.floor(pad.time * 2.4) % 3), say = m.stuck === 'read' ? 'in read' : m.stuck === 'write' ? 'in write' : m.stuck === 'accept' ? 'in accept' : 'asleep';
      if (P.narrow) continue;
      /* beside the worker, so that it does not cover the name on the door */
      const z = fs * .95; pad.font(700, z); const width = g.measureText(`${say}...`).width + z, side = x + size * .34 + width + 4 > pad.W ? -1 : 1, bx = x + side * (size * .34 + width / 2);
      api.plate(`${say}${dots}`.padEnd(say.length + 3, ' '), bx, y - size * .3, fs * .95, PAPER, INK);
    }
  }

  function under(api) {
    const s = api.view.scene; if (!s) return; const { shot } = s;
    panel(api, s); kernel(api, s);
    if (shot.crowd) { crowd(api, s); return; }
    const served = new Set(shot.workers.filter((m) => m.key === 'boss' && shot.version !== 1 && m.at !== null).map((m) => m.at));
    for (let i = 0; i < DOORS; i++) door(api, s, i, served.has(i) || s.gold === 'door:' + i);
  }
  function over(api) {
    const s = api.view.scene; if (!s) return; const { pad, X, Y, U, fs } = api, { P, shot } = s;
    workers(api, s);
    /* a walk to the kernel: a light drops from the worker into it */
    if (walked && walked.v === shot.version && shot.walks > walked.n) {
      const from = shot.workers.filter((m) => (shot.version === 1 ? m.stuck === 'read' : m.key === 'boss')).slice(-3);
      for (const m of from.length ? from : shot.workers.slice(0, 1)) { const at = api.where('W' + m.key); if (at) pad.spark('ask', [at.x, at.y - 8], [clamp(at.x, X(P.kern[0]) + 40, X(P.kern[0] + P.kern[2]) - 40), Y(P.kern[1]) + 8], 380, 0, 11); }
    }
    walked = { v: shot.version, n: shot.walks };
    for (const [i, text] of Object.entries(s.mark || {})) { const [x, y] = doorAt(P, +i, shot.crowd); api.plate(text, clamp(X(x), 46, pad.W - 46), Y(y) + api.V(P.wall.ch) * .42, fs * .95, PINK, BLOOD); }
  }
  return createStage(canvas, { ...o, under, over });
}
