/* The picture of this lab. On top the table of users as ten small safes, the thing that gets stolen. Below, the thief
   grinds one guess at a time, and a light carries the result up to the safes. A safe that fits swings open and shows the
   password. In the middle is what the step is about: his list of words, or the memory that a try needs. On the right is
   your server with its own count, so that one hash for a login and all the hashes of the thief stand side by side. */
import { createStage as board } from '../../board.js';
import { BLOOD, FAIL, GOOD, INK, MONO, PAPER, PINK, YELLOW, clamp, rgba } from '../../ink.js';
import { thief } from '../jwt-library/seal.js';
import { CARD, MB, MEM, POPULAR, SERVER, USERS, many, name, size } from './vault.js';

const WIDE = { size: [14, 7.6], wall: [.2, .6, 13.6, 3.05], thief: [.95, 6.5], mill: [3.1, 5.3], count: [3.1, 6.75], panel: [4.55, 4.05, 6.35, 3.4], server: [12.2, 5.85], cost: [12.2, 7.3], key: [13.4, 4.55], loot: [.45, 4.05, 1.15, .6] };
const SLIM = { size: [8, 6.6], wall: [.06, .45, 7.88, 2.2], thief: [1.05, 6.1], mill: [1.05, 3.75], count: [1.05, 4.7], panel: [2.2, 2.85, 5.75, 3.15], server: [1.05, 6.1], cost: [5.05, 6.45], key: [1.0, 4.1], loot: [.3, 3.4, 1.4, .8] };
const ease = (q) => 1 - (1 - q) ** 3, PEP = { 1: '#F2DFA8', 2: '#BFE3CB' };

/* s: what is there now, see story.js and live.js. Everything that is missing is left out */
export const scene = (s) => ({ narrow }) => {
  const P = narrow ? SLIM : WIDE, v = { size: P.size, cam: [0, 0], stretch: [.8, 1.35], boxes: [], quick: s.quick, extra: { P, narrow, s } }, box = (k, kind, label, more, at) => { if (more) v.boxes.push({ k, kind, name: label, at, size: narrow ? .55 : 1, room: narrow ? 1.6 : 2.4, ...more }); };
  box('thief', 'thief', 'A thief', s.thief, P.thief); box('server', 'app', narrow ? 'Server' : 'Your server', !(narrow && s.thief) && s.server, P.server); return v;
};

export function createStage(canvas, o) {
  let view = null, still = true;
  const starts = new Map(), opened = new Map(), spots = new Map();
  /* when something that runs for a while began: once for each key */
  const since = (pad, key, id) => { let e = starts.get(key); if (!e || e.id !== id) { e = { id, at: still || pad.calm ? -99 : pad.time }; starts.set(key, e); } return pad.time - e.at; };

  function safe(api, P, narrow, s, user, i) {
    const { g, pad } = api, k = pad.k, [wx, wy, ww, wh] = P.wall, cw = ww / 5, ch = wh / 2, x = api.X(wx + (i % 5) * cw) + (narrow ? 2 : 4 * k), y = api.Y(wy + Math.floor(i / 5) * ch) + (narrow ? 2 : 4 * k), w = api.U(cw) - (narrow ? 4 : 8 * k), h = api.V(ch) - (narrow ? 4 : 8 * k); spots.set(user, [x + w / 2, y + h / 2]);
    const word = s.open?.[user];
    if (!word) opened.delete(user); else if (!opened.has(user)) opened.set(user, { at: still || pad.calm ? -99 : pad.time + (s.delay?.[user] ?? 0), popped: still || pad.calm });
    const e = word ? opened.get(user) : null, t = e ? pad.time - e.at : -1, up = t >= 0, q = up ? clamp(t / .45, 0, 1) : 0, locked = s.locked?.includes(user), hot = s.hot?.includes(user), same = s.same?.includes(user), held = s.held?.users.includes(user) && since(pad, `held${user}`, s.held.k) > (s.held.wait ?? 0) + s.held.users.indexOf(user) * .08, pop = up ? 1 + .09 * Math.sin(Math.PI * q) : 1;
    if (up && !e.popped) { e.popped = true; pad.ring([x + w / 2, y + h / 2], w * .55, 0, .55); pad.burst(x + w / 2, y + h * .7, narrow ? 6 : 14); if (s.jolt) pad.jolt(1); }
    g.save(); g.translate(x + w / 2, y + h / 2); g.scale(pop, pop); g.translate(-w / 2, -h / 2);
    g.fillStyle = 'rgba(3,7,12,.45)'; g.beginPath(); g.roundRect(2 * k, 4 * k, w, h, 6 * k); g.fill();
    const z = narrow ? clamp(h * .22, 11, 13) : clamp(h * .19, 11.5, 17 * k), mono = narrow ? 10.6 : clamp(h * .17, 11, 15 * k);
    /* inside: what was locked away */
    if (up) {
      const c = g.createLinearGradient(0, 0, 0, h); c.addColorStop(0, '#FBE0D9'); c.addColorStop(1, '#E9AC9F'); g.fillStyle = c; g.beginPath(); g.roundRect(0, 0, w, h, 6 * k); g.fill(); g.lineWidth = 1.6; g.strokeStyle = rgba(FAIL); g.stroke();
      pad.font(700, z); g.textAlign = 'left'; g.fillStyle = INK; g.fillText(name(user), 7 * k + (narrow ? 1 : 0), z * 1.15);
      let wz = mono * 1.2; pad.font(700, wz, MONO); const room = w - 8 * k, tw = g.measureText(word).width; if (tw > room) wz = Math.max(10.6, wz * room / tw); pad.font(700, wz, MONO); g.textAlign = 'center'; g.fillStyle = BLOOD; g.globalAlpha = clamp((t - .12) / .25, 0, 1); g.fillText(word, w / 2, h * .66 + wz * .3); g.globalAlpha = 1;
    }
    /* the door: shut, or swinging open around its left edge */
    const door = up ? 1 - ease(q) : 1;
    if (door > .02) {
      g.save(); g.scale(door, 1);
      const c = g.createLinearGradient(0, 0, 0, h); c.addColorStop(0, locked ? '#6A2F2A' : '#41607C'); c.addColorStop(1, locked ? '#3A1916' : '#22354A'); g.fillStyle = c; g.beginPath(); g.roundRect(0, 0, w, h, 6 * k); g.fill();
      g.lineWidth = hot ? 2.6 : held ? 2 : 1.2; g.strokeStyle = hot ? YELLOW : held ? rgba(GOOD) : locked ? rgba(FAIL) : 'rgba(176,204,230,.55)'; g.stroke();
      pad.font(700, z); g.textAlign = 'left'; g.fillStyle = PAPER; g.fillText(name(user), 7 * k + (narrow ? 1 : 0), z * 1.15);
      /* a chip: which pepper the row needs */
      const mark = s.marks?.[user]; if (mark) { const label = narrow ? String(mark) : `pepper ${mark}`, mz = 11; pad.font(700, mz); const tw = g.measureText(label).width + 8, grow = since(pad, `mark${user}`, mark), a = clamp(grow / .3, 0, 1); g.save(); g.translate(w - tw / 2 - 4 * k, 4 * k + mz * .7); g.scale(2 - a, 2 - a); g.globalAlpha = a; g.fillStyle = PEP[mark]; g.beginPath(); g.roundRect(-tw / 2, -mz * .7, tw, mz * 1.4, 3); g.fill(); g.fillStyle = INK; g.textAlign = 'center'; g.fillText(label, 0, mz * .36); g.restore(); }
      /* the salt stands in the row, for everybody to read */
      const salt = s.salts?.[user]; if (salt && !(narrow && same)) { const a = clamp(since(pad, `salt${user}`, salt) / .35 - i * .12, 0, 1), label = narrow ? 'salt' : `salt ${salt}`, sz = narrow ? 10.6 : clamp(h * .14, 11, 13 * k); pad.font(700, sz, MONO); const tw = g.measureText(label).width + 8, sy = narrow ? h - sz * 1.4 - 3 : h * .47 - (1 - ease(a)) * h * .5, sx = narrow ? 3 : 6 * k; g.globalAlpha = a; g.fillStyle = '#DCE6F0'; g.beginPath(); g.roundRect(sx, sy - (narrow ? 0 : sz * .85), tw, sz * 1.4, 3); g.fill(); g.fillStyle = INK; g.textAlign = 'left'; g.fillText(label, sx + 4, sy + (narrow ? sz * 1.05 : sz * .2)); g.globalAlpha = 1; }
      const r = Math.min(h * .15, w * .1), cx = w - r - (narrow ? 5 : 10 * k), cy = h * (narrow ? .68 : .72); g.strokeStyle = narrow && same ? 'transparent' : 'rgba(200,222,244,.85)'; g.lineWidth = Math.max(1.4, r * .22); g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke(); const turn = hot && !pad.calm ? pad.time * 9 : -1.57; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(turn) * r, cy + Math.sin(turn) * r); g.stroke();
      if ((!narrow || same) && s.rows?.[user]) { const row = narrow ? s.rows[user].slice(0, 5) : s.rows[user], tx = narrow ? 4 : 7 * k, ty = h * .72 + mono * .35; pad.font(same ? 700 : 600, mono, MONO); g.textAlign = 'left'; if (same) { const p = ease(clamp(since(pad, `same${user}`, s.rows[user]) / .4, 0, 1)); g.fillStyle = YELLOW; g.beginPath(); g.roundRect(tx - 3, ty - mono, (g.measureText(row).width + 6) * p, mono * 1.35, 3); g.fill(); } g.fillStyle = same ? INK : locked ? '#FFC4B8' : '#B9CEE2'; g.fillText(row, tx, ty); }
      if (held && !narrow && !mark) { const hz = 11.5; pad.font(700, hz); g.textAlign = 'right'; g.fillStyle = rgba(GOOD); g.fillText('holds', w - 8 * k, hz * 1.3); }
      g.restore();
    }
    g.restore(); if (s.press) pad.hit(`u:${user}`, x, y, w, h);
  }
  /* the mill: a drum that turns while a word goes through it */
  function mill(api, P, narrow, s) {
    const { g, pad } = api, k = pad.k, [mx, my] = P.mill, x = api.X(mx), y = api.Y(my), R = Math.min(api.U(narrow ? .45 : .62), api.V(narrow ? .46 : .62)), q = s.guess; if (!q) return;
    const t = since(pad, 'mill', q.k), nth = clamp(Math.floor((t - (q.lead ?? 250) / 1000) / (q.every || 1)), 0, q.words.length - 1), word = q.words[nth], turning = q.spin ?? t < .7 + q.words.length * (q.every || 0), a = turning && !pad.calm ? pad.time * 11 : .5;
    g.fillStyle = 'rgba(3,7,12,.45)'; g.beginPath(); g.arc(x + 3 * k, y + 5 * k, R, 0, 7); g.fill(); g.fillStyle = '#31475C'; g.beginPath(); g.arc(x, y, R, 0, 7); g.fill(); g.strokeStyle = '#7C9AB5'; g.lineWidth = R * .14; g.stroke(); g.lineWidth = R * .12;
    for (let i = 0; i < 6; i++) { const b = a + i * 1.047; g.beginPath(); g.moveTo(x + Math.cos(b) * R * .3, y + Math.sin(b) * R * .3); g.lineTo(x + Math.cos(b) * R * .8, y + Math.sin(b) * R * .8); g.stroke(); } g.fillStyle = '#C9D8E6'; g.beginPath(); g.arc(x, y, R * .2, 0, 7); g.fill();
    /* the word drops into the drum */
    const z = clamp(14 * k, 11.5, 19); pad.font(700, z, MONO); const tw = g.measureText(word).width + z, fall = ease(clamp(t / .28, 0, 1)), ty = y - R - z * 1.05 - (1 - fall) * z * 1.6; g.globalAlpha = fall; g.fillStyle = PINK; g.beginPath(); g.roundRect(x - tw / 2, ty - z * .8, tw, z * 1.6, 4); g.fill(); g.fillStyle = BLOOD; g.textAlign = 'center'; g.fillText(word, x, ty + z * .36); g.globalAlpha = 1;
  }
  /* the thief's copy of the table: it slides away from the wall */
  function loot(api, P, narrow, s, counted) {
    const { g, pad } = api; if (!s.loot || (narrow && s.guess)) return; const [lx, ly, lw, lh] = P.loot, [wx, wy, ww, wh] = P.wall, p = ease(clamp((since(pad, 'loot', s.loot) - .35) / 1.1, 0, 1));
    const x = api.X(wx + ww / 2 - 2 + (lx - wx - ww / 2 + 2) * p), y = api.Y(wy + .3 + (ly - wy - .3) * p), w = api.U(4 + (lw - 4) * p), h = api.V(2 + (lh - 2) * p);
    g.fillStyle = 'rgba(3,7,12,.5)'; g.fillRect(x + 3, y + 4, w, h); g.fillStyle = '#4C6E8E'; g.fillRect(x, y, w, h); g.strokeStyle = PAPER; g.lineWidth = 1.2; g.strokeRect(x, y, w, h);
    g.fillStyle = '#C5D8EA'; for (let i = 0; i < 10; i++) g.fillRect(x + (i % 5 + .14) * w / 5, y + (Math.floor(i / 5) + .2) * h / 2, w / 5 * .72, h / 2 * .6);
    if (p >= 1 && !(narrow && counted)) pad.words('a copy', x + w / 2, y + h + 14, 700, 11.5, PAPER, 'center');
  }
  /* ---------- the middle: what this step is about ---------- */
  function frame(api, P, m, red) {
    const { g, pad } = api, k = pad.k, [px, py, pw, ph] = P.panel, x = api.X(px), y = api.Y(py), w = api.U(pw), h = api.V(ph), z = clamp(14 * k, 11.5, 18), t = since(pad, 'panel', m.kind + (m.v ?? '') + (m.k ?? ''));
    g.fillStyle = red ? 'rgba(92,40,36,.55)' : 'rgba(10,18,27,.72)'; g.beginPath(); g.roundRect(x, y, w, h, 8 * k); g.fill(); g.strokeStyle = red ? rgba(FAIL) : 'rgba(176,204,230,.45)'; g.lineWidth = 1.2; g.stroke();
    const head = (a, b) => { pad.words(a, x + 9 * k, y + z * 1.35, 700, z, PAPER); if (b) pad.words(b, x + 9 * k, y + z * 2.6, 600, z * .95, red ? '#FFB9AC' : '#C9D3DC'); };
    return { g, pad, k, x, y, w, h, z, t: pad.calm ? 99 : t, head, top: y + z * 3.2, gx: x + 9 * k, gw: w - 18 * k, gh: h - z * 3.2 - 8 * k };
  }
  /* his list: the words that he has used are crossed out, those that opened a safe turn red */
  function list(api, P, narrow, m, shown) {
    const { g, pad, k, x, y, w, h, z } = frame(api, P, m, false), now = shown < m.to ? shown : m.to - 1, hit = new Set(m.hit), top = y + z * 2, ch = (y + h - 5 * k - top) / 5, cw = (w - 12 * k) / 4;
    pad.words(narrow ? 'The word list' : 'The list: 20 popular passwords', x + 9 * k, y + z * 1.35, 700, z, PAPER);
    pad.words(`${shown} of ${POPULAR.length} tried`, x + w - 9 * k, y + z * 1.35, 600, z * .95, '#C9D3DC', 'right');
    POPULAR.forEach((word, i) => {
      const cx = x + 6 * k + (i % 4) * cw, cy = top + Math.floor(i / 4) * ch, used = i < shown, won = used && hit.has(word), live = i === now && m.to > 0 && m.live;
      let wz = clamp(ch * .58, 10.6, 15 * k); pad.font(won ? 700 : 600, wz, MONO); const tw = g.measureText(word).width; if (tw > cw - 6) wz = Math.max(10.2, wz * (cw - 6) / tw);
      if (won || live) { g.fillStyle = won ? PINK : 'rgba(255,198,40,.18)'; g.beginPath(); g.roundRect(cx + 2, cy + 1, cw - 4, ch - 2, 4); g.fill(); if (live) { g.strokeStyle = YELLOW; g.lineWidth = 2; g.stroke(); } }
      pad.font(won ? 700 : 600, wz, MONO); g.textAlign = 'center'; g.fillStyle = won ? BLOOD : used ? '#7F93A8' : '#DCE6F0'; g.fillText(word, cx + cw / 2, cy + ch / 2 + wz * .34);
      if (used && !won && !(live && m.pending)) { const half = g.measureText(word).width / 2 + 2; g.strokeStyle = '#B7685E'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(cx + cw / 2 - half, cy + ch / 2); g.lineTo(cx + cw / 2 + half, cy + ch / 2); g.stroke(); }
    });
  }
  function panel(api, P, narrow, s, shown) {
    const m = s.panel; if (!m) return; if (m.kind === 'list') return list(api, P, narrow, m, shown);
    const red = m.fell || m.bad, f = frame(api, P, m, red), { g, pad, k, x, y, w, h, z, t, head, top, gx, gw, gh } = f;
    if (m.kind === 'card') {
      const blocks = CARD / (64 * MB), cols = 32, rows = blocks / cols, cw = gw / cols, ch = gh / rows, small = MEM[m.v] < MB, p = clamp((t - .15) / (small ? .9 : 1.8), 0, 1), fill = Math.floor(p * blocks), all = Math.floor(CARD / MEM[m.v]);
      head(narrow ? `The thief's card` : `The thief's graphics card: ${size(CARD)}`, `${narrow ? 'Room' : 'Memory'} for ${many(p >= 1 ? all : Math.floor(all * p))} tries of ${size(MEM[m.v])}`);
      for (let i = 0; i < blocks; i++) { const cx = gx + (i % cols) * cw, cy = top + Math.floor(i / cols) * ch, on = i < fill; g.fillStyle = on ? (small ? 'rgba(255,150,130,.32)' : '#E99A8C') : 'rgba(150,184,218,.13)'; g.fillRect(cx, cy, cw - 1, ch - 1); if (on && small) { g.fillStyle = '#FF9C8C'; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) g.fillRect(cx + (a + .3) * (cw - 1) / 3, cy + (b + .3) * (ch - 1) / 3, Math.max(.8, cw / 11), Math.max(.8, ch / 11)); } }
    } else if (m.kind === 'block') {
      /* one try of Argon2id: the block fills, and is worked through three times */
      const pass = Math.min(3, Math.floor(clamp(t - .2, 0, 2.4) / .8) + 1), q = clamp((t - .2 - (pass - 1) * .8) / .7, 0, 1); head(`One try: ${size(MEM[2])}`, `Pass ${pass} of 3 through the memory`);
      const cols = narrow ? 24 : 40, rows = narrow ? 6 : 9, cw = gw / cols, ch = gh / rows, n = cols * rows, at = Math.floor(q * n);
      for (let i = 0; i < n; i++) { const cx = gx + (i % cols) * cw, cy = top + Math.floor(i / cols) * ch, done = i < at; g.fillStyle = done ? ['#C9756A', '#DD8A7D', '#F0A394'][pass - 1] : pass > 1 ? ['#C9756A', '#DD8A7D'][pass - 2] : 'rgba(150,184,218,.13)'; g.fillRect(cx, cy, cw - 1, ch - 1); if (i === at && q < 1) { g.fillStyle = PAPER; g.fillRect(cx, cy, cw - 1, ch - 1); } }
    } else if (m.kind === 'cost') {
      /* every step of the cost doubles the work */
      head('One try with bcrypt', narrow ? 'work for each cost' : 'how much work, for each cost');
      const lw = z * 5, rh = gh / 5; for (let i = 0; i < 5; i++) { const cost = m.from + i, n = 2 ** i, p = ease(clamp((t - .3 - i * .35) / .4, 0, 1)), by = top + i * rh, bw = (gw - lw - z * 4) * n / 16 * p; if (p <= 0) continue; pad.words(`cost ${cost}`, gx, by + rh * .72, 700, Math.min(z, rh * .8), PAPER); g.fillStyle = i ? '#E99A8C' : '#8FC4FF'; g.fillRect(gx + lw, by + 2, bw, rh - 4); pad.words(`${n}x`, gx + lw + bw + 6 * k, by + rh * .72, 700, Math.min(z, rh * .8), PAPER); }
    } else if (m.kind === 'server') {
      const cells = SERVER / (64 * MB), cols = 16, extra = 3, cw = gw / cols, ch = gh / (cells / cols + extra), used = m.running * MEM[m.v] / (64 * MB), fill = Math.min(used, clamp(t / 1.2, 0, 1) * used);
      head(narrow ? `Server memory: ${size(SERVER)}` : `Your server's memory: ${size(SERVER)}`, m.running ? `${size(m.running * MEM[m.v])} in use${m.waiting ? `, ${m.waiting} wait` : ''}` : 'Nobody is logging in');
      for (let i = 0; i < Math.max(cells, Math.ceil(fill)); i++) { const cx = gx + (i % cols) * cw, cy = top + Math.floor(i / cols) * ch, over = i >= cells; if (cy + ch > y + h) break; g.fillStyle = i < fill && used >= .5 ? (over ? '#FF7A66' : '#8FC4FF') : 'rgba(150,184,218,.13)'; g.fillRect(cx, cy, cw - 1.5, ch - 1.5); }
      if (used > 0 && used < .5) { g.fillStyle = '#8FC4FF'; g.fillRect(gx, top, 2.5, ch - 1.5); }
      /* a dot for each person at nine o'clock: blue is being hashed, grey is waiting */
      const people = m.running + m.waiting; if (!m.fell && people > 1) for (let i = 0; i < people; i++) { g.fillStyle = i < m.running ? '#8FC4FF' : '#8796A6'; g.beginPath(); g.arc(x + 12 * k + (i % 34) * (gw - 8 * k) / 34, top + (cells / cols + .6 + Math.floor(i / 34) * .72) * ch, Math.max(1.3, Math.min(cw, ch) * .2) * ease(clamp(t / .5 - i / 200, 0, 1)), 0, 7); g.fill(); }
    } else {
      head('Work before the answer', narrow ? 'slow hashes' : 'slow hashes that the server computes'); m.bars.forEach(([who, n], i) => { const by = top + i * gh / 2 + 3 * k, bh = gh / 2 - 8 * k, lw = z * 4.2, grow = ease(clamp((t - .3 - i * .5) / .6, 0, 1)), bw = (gw - lw - z * 2) * (n ? grow : 0); pad.words(who, gx, by + bh / 2 + z * .35, 700, z, PAPER); g.fillStyle = 'rgba(150,184,218,.13)'; g.fillRect(gx + lw, by, gw - lw - z * 2, bh); g.fillStyle = n ? '#8FC4FF' : '#FF7A66'; g.fillRect(gx + lw, by, Math.max(n ? 0 : 3 * k, bw), bh); if (t > .9 + i * .5) pad.words(String(n), x + w - 9 * k, by + bh / 2 + z * .35, 700, z * 1.1, n ? PAPER : '#FFB9AC', 'right'); });
    }
  }
  function key(api, x, y, color, r) { const { g } = api; g.save(); g.lineCap = 'round'; g.lineJoin = 'round'; for (const [c, w] of [['rgba(3,7,12,.8)', r * .8], [color, r * .42]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(x - r * 1.3, y, r * .7, 0, 7); g.moveTo(x - r * .6, y); g.lineTo(x + r * 1.6, y); g.lineTo(x + r * 1.6, y + r * .8); g.moveTo(x + r * .8, y); g.lineTo(x + r * .8, y + r * .6); g.stroke(); } g.restore(); }
  /* the pepper: at your server, two of them while it is changed, flying to the thief, or removed */
  function pepper(api, P, narrow, s) {
    const { g, pad } = api, k = pad.k; if (!s.pepper) return; const t = since(pad, 'pepper', s.pepper), p = ease(clamp(t / .9, 0, 1)), r = Math.max(6.5, 11 * k), z = clamp(13 * k, 11.5, 17), x = api.X(P.key[0]), y = api.Y(P.key[1]), gap = narrow ? 36 : 0, down = narrow ? 0 : api.V(1.25);
    const one = (px, py, color, label, ink = PAPER, a = 1) => { g.globalAlpha = a; key(api, px, py, color, r); pad.words(label, px, py + r * 1.2 + z * .85, 700, z, ink, 'center'); g.globalAlpha = 1; };
    /* on a phone the thief stands where the server stands: the key that stays is then small, beside the count of the server */
    if (narrow && s.thief && (s.pepper === 'server' || s.pepper === 'two')) { key(api, api.X(7.6), api.Y(6.33), PEP[s.pepper === 'two' ? 2 : 1], 5.5); return; }
    if (s.pepper === 'thief') { const tx = narrow ? api.X(1.85) : api.X(P.loot[0] + P.loot[2] + .55), ty = narrow ? api.Y(5.2) : api.Y(P.loot[1] + .12); const fx = narrow ? api.X(7.4) : x, fy = narrow ? api.Y(6.3) : y; one(fx + (tx - fx) * p, fy + (ty - fy) * p - Math.sin(Math.PI * p) * 46 * k, '#FF9C8C', 'stolen', '#FFB9AC'); return; }
    if (s.pepper === 'server') { one(x, y - (1 - p) * (s.drop ? 70 : 0) * k, PEP[1], 'pepper'); return; }
    const x2 = x + gap, y2 = y + down;
    if (s.pepper === 'two') { one(x, y, PEP[1], '1'); one(x2, y2 - (1 - p) * 70 * k, PEP[2], '2', PAPER, p); return; }
    const f = clamp(t / 1.1, 0, 1); if (f < 1) one(x, y + f * 30 * k, PEP[1], '1', PAPER, 1 - f); else pad.words(narrow ? 'gone' : '1 gone', x, y + z * .4, 700, z, '#FFB9AC', 'center'); one(x2, y2, PEP[2], '2');
  }
  /* the two counts that this lab is about */
  function counts(api, P, narrow, s, hashes) {
    const { pad } = api, k = pad.k, big = clamp(28 * k, 17, 40), z = clamp(13 * k, 11.5, 17);
    if (hashes !== undefined) {
      const x = api.X(P.count[0]), y = api.Y(P.count[1]), word = hashes === 1 ? 'hash' : 'hashes';
      if (narrow) pad.words(`${hashes} ${word}`, x, y, 800, 14, PAPER, 'center'); else { pad.words(String(hashes), x, y + big * .35, 800, big, PAPER, 'center'); pad.words(word, x, y + big * .35 + z * 1.2, 600, z, '#C9D3DC', 'center'); }
    }
    if (s.login === undefined || (!narrow && !s.server)) return; const n = `${s.login} ${s.login === 1 ? 'hash' : 'hashes'}`;
    pad.words(narrow ? `Your server: ${n} for a login` : `${n} a login`, api.X(P.cost[0]), api.Y(P.cost[1]), 800, narrow ? 11.5 : clamp(16 * k, 12, 22), '#9CCBFF', 'center');
  }
  function over(api) {
    const { g, pad } = api, x = view?.extra; if (!x) return; const { P, s, narrow } = x, k = pad.k, z = clamp(14 * k, 11.5, 19), [wx, wy] = P.wall;
    /* numbers and words of the list go up with the lights, not before them */
    const a = s.anim, p = a ? clamp((since(pad, 'anim', a.k) - (a.wait ?? .5)) / Math.max(.05, a.dur), 0, 1) : 1, at = (to, from) => (a && from !== undefined ? (since(pad, 'anim', a.k) < (a.wait ?? .5) ? from : Math.max(from + (to > from ? 1 : 0), Math.round(from + (to - from) * p))) : to);
    const hashes = s.count === undefined ? undefined : at(s.count, a?.count), shown = s.panel?.kind === 'list' ? at(s.panel.to, a?.words) : 0;
    pad.words(s.title || 'The table of users', api.X(wx) + 4 * k, api.Y(wy) - 3 * k, 700, z, PAPER);
    USERS.forEach((u, i) => safe(api, P, narrow, s, u, i));
    loot(api, P, narrow, s, hashes !== undefined);
    /* the lights: a result of the mill to a safe, or a question of your server */
    const l = s.lights; if (l && since(pad, 'lights', l.k) === 0 && !still && !pad.calm) { const at = l.from === 'server' ? [P.server[0], P.server[1] - (narrow ? .9 : 1.5)] : P.mill, from = [api.X(at[0]), api.Y(at[1])]; for (const [u, hit, wait] of l.list) pad.spark(hit ? 'fail' : l.from === 'server' ? 'back' : 'ask', from, spots.get(u), 420, wait, narrow ? 9 : 14); }
    const ping = s.ping; if (ping && since(pad, 'ping', ping.k) === 0 && !still && !pad.calm) { const from = [api.X(P.server[0]), api.Y(P.server[1] - (narrow ? .9 : 1.5))]; pad.spark(ping.ok ? 'back' : 'fail', from, spots.get(ping.user), 520, 150, narrow ? 12 : 20); if (!ping.ok) pad.spark('fail', spots.get(ping.user), from, 420, 750, 12); }
    mill(api, P, narrow, s); panel(api, P, narrow, s, shown); pepper(api, P, narrow, s); counts(api, P, narrow, s, hashes);
  }
  const stage = board(canvas, { ...o, under: null, over, kinds: { thief } }), set = stage.set;
  stage.set = (next, how) => { still = !!how?.instant || !!o.calm; return set((room) => { const v = typeof next === 'function' ? next(room) : next; view = v; return v; }, how); }; return stage;
}
