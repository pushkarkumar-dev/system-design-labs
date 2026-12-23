/* The picture of this lab: one big letter with its wax seal in the middle, the login server on the left, the shop on the
   right, and below the shop the row of things it checks, in the order of the code. Story and traffic both build it here.
   The board draws machines and bricks. The paper, the wax, the keys and the thief are drawn in this file with seal.js. */
import { createStage as board, tone } from '../../board.js';
import { INK, MONO, clamp, rgba } from '../../ink.js';
import { grown, key, print, thief, wax } from './seal.js';

export const WAX = { secret: 1, a: 1, b: 3, c: 2, own: 'plain' };      // the colour of the wax says which key made it
export const HEAD = 5;                                                 // the first lines of the letter: how it is sealed

/* ---------- what the board does not know ---------- */
const middle = (r) => [r.x + r.w / 2, r.y + r.h / 2];
/* one light from each line of the letter: this is what a seal is made of */
function gather(api, o, x, y) { const { pad } = api; if (o.lit) return; o.lit = true; if (o.still || !o.it.from) return; o.it.from.forEach((k, i) => { const r = api.where(k); if (r) pad.spark('ask', middle(r), [x, y], 420, i * 60, 12); }); }
function paper(api) {
  const { g, pad } = api, o = pad.get('t', 'letter'); if (!o || o.now.a < .02) return; const r = api.where('letter'), m = 7 * pad.k, x = r.x - m, y = r.y - m, w = r.w + 2 * m, h = r.h + 2 * m, f = 18 * pad.k; g.save(); g.globalAlpha = o.now.a;
  g.fillStyle = 'rgba(2,6,10,.4)'; g.beginPath(); g.roundRect(x + 5 * pad.k, y + 7 * pad.k, w, h, 4); g.fill(); const c = g.createLinearGradient(0, y, 0, y + h); c.addColorStop(0, '#2A3E52'); c.addColorStop(1, '#1C2B3A'); g.fillStyle = c; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w - f, y); g.lineTo(x + w, y + f); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.closePath(); g.fill(); g.strokeStyle = 'rgba(176,204,230,.5)'; g.lineWidth = 1.2; g.stroke();
  g.beginPath(); g.moveTo(x + w - f, y); g.lineTo(x + w - f, y + f); g.lineTo(x + w, y + f); g.closePath(); g.fillStyle = '#46607A'; g.fill(); g.stroke(); g.restore();
}
function extras(api) {
  const { g, pad, U } = api; for (const o of pad.all('b')) if (o.it.card && o.now.a > .02) small(api, o);
  for (const o of pad.all('c')) {
    const it = o.it, x = api.X(o.now.x), y = api.Y(o.now.y), R = (it.r || 1) * Math.min(U(1), api.V(1)); if (o.now.a < .01) continue; g.globalAlpha = o.now.a;
    if (it.wax) {
      const up = grown(pad, o, it.from ? .52 : .12, .2); gather(api, o, x, y); if (up <= 0) continue; const s = 1 + (1 - up) ** 2 * .9; g.globalAlpha = o.now.a * Math.min(1, up * 2.5); wax(g, x, y, R * s, tone(it.tone), it.wax, { crack: it.value ? o.now.value : 0 });
      if (up >= 1 && !o.down) { o.down = true; for (const b of it.from || []) { const q = pad.get('b', b); if (q) pad.put(q, 'solid', 1, ['out', 240]); } if (!o.still) { pad.dust(x - R, y + R * .8, R * 2); pad.jolt(.7); pad.ring([x, y], R * 1.5, 0, 1); } }
    } else if (it.print) { const up = grown(pad, o, it.from ? .5 : 0, .3); gather(api, o, x, y); if (up <= 0) continue; g.globalAlpha = o.now.a * up; print(g, x, y, R * (.7 + .3 * up), it.print, o.now.value); }
    else if (it.key !== undefined) { const up = grown(pad, o, it.wait || 0, .75), from = it.start && up < 1 ? api.where(it.start) : null, e = up * up * (3 - 2 * up); if (it.wait && up <= 0) continue; const p = from ? [from.x + from.w / 2 + (x - from.x - from.w / 2) * e, from.y + from.h / 2 + (y - from.y - from.h / 2) * e - Math.sin(Math.PI * e) * 26 * pad.k] : [x, y]; key(g, p[0], p[1], R, tone(it.tone), !!it.shut, it.turn || 0); if (it.name && up >= 1) { const z = api.fs * (it.ink ? 1.15 : .96), y2 = p[1] + api.V(it.drop || .5) + z * .3; if (it.ink) { pad.font(700, z); g.textAlign = 'center'; g.fillStyle = INK; g.fillText(it.name, p[0], y2); } else api.words(it.name, p[0], y2, 600, z, '#C9D3DC', 'center'); } }
    else if (it.token) { const [a, b, c] = it.token.split('.'), z = Math.max(10.5, api.fs * .92), room = U(it.room), many = clamp(Math.floor((room / (z * .602) - 2) / 3), 3, 9); let px = x; for (const [t, color] of [[a, tone(HEAD)], ['.', null], [b, [236, 238, 239]], ['.', null], [c, tone(it.tone ?? 'plain')]]) px += api.words(t.slice(0, many), px, y, 600, z, color ? rgba(color) : '#B4BEC8', 'left', MONO); }
    else if (it.fit !== undefined) { const up = grown(pad, o, it.wait ?? .42, .16); if (up <= 0) continue; if (!o.down) { o.down = true; if (!o.still) pad.ring([x, y], R * 3, 0, 1); } pad[it.fit ? 'check' : 'cross'](x, y, R * (1.5 - .5 * up)); }
    g.globalAlpha = 1;
  }
}
/* a small letter in a crowd: a brick with a seal on it. When the key goes, the seals break one after the other */
function small(api, o) {
  const { g, pad } = api, r = api.where(o.key), it = o.it, R = clamp(Math.min(r.w * .27, r.h * (it.who && r.h > 44 ? .29 : .36)), 4, 28 * pad.k); if (it.out && o.brokeAt === undefined) o.brokeAt = pad.time + (it.wait || 0); if (!it.out) o.brokeAt = undefined; const crack = it.out ? (pad.calm ? 1 : clamp((pad.time - o.brokeAt) / .3, 0, 1)) : 0;
  g.globalAlpha = o.now.a * (1 - .5 * (o.now.dim || 0)); const mid = r.x + r.w * .47, name = it.who && r.h > 44, y = r.y + r.h * (name ? .64 : .56);
  /* a new seal: the old one stays until the stamp comes down */
  if (o.face !== it.wax) { o.before = o.face && !pad.calm ? [o.face, o.color] : null; o.face = it.wax; o.color = it.seal; o.stamped = pad.time + (o.before ? it.wait || 0 : 0); } const t = pad.calm || !o.before ? 1 : (pad.time - o.stamped) / .22;
  if (o.face) { if (t < 0) wax(g, mid, y, R, tone(o.before[1]), o.before[0]); else wax(g, mid, y, R * (1 + (1 - Math.min(1, t)) ** 2 * .8), tone(o.color), o.face, { crack }); }
  if (name) { const [words, z] = pad.fit(it.who, null, r.w * .84, Math.min(r.h * .2, 19 * pad.k), 700), light = o.now.solid > .5; if (words) { pad.font(700, z); g.textAlign = 'center'; if (!light) { g.lineWidth = z * .2; g.lineJoin = 'round'; g.strokeStyle = 'rgba(6,11,17,.7)'; g.strokeText(words, mid, r.y + r.h * .27); } g.fillStyle = light ? INK : '#fff'; g.fillText(words, mid, r.y + r.h * .27); } }
  if (it.left !== undefined && it.left > 0) { const w = r.w * .68, h = Math.max(2, r.h * .035), x = mid - w / 2, y2 = r.y + r.h * .915; g.fillStyle = 'rgba(12,24,36,.2)'; g.fillRect(x, y2, w, h); g.fillStyle = 'rgba(12,24,36,.8)'; g.fillRect(x, y2, w * it.left, h); } g.globalAlpha = 1;
}
export const createStage = (canvas, o) => board(canvas, { ...o, under: paper, over: extras, kinds: { thief } });

/* ---------- where things stand: a laptop, and a phone ---------- */
const WIDE = { size: [14.4, 7.6], letter: { login: [2.95, .6], ana: [2.75, 1.0], shop: [5.0, .6], thief: [4.0, .6] }, paper: [5.1, 4.95], rows: 3.7, band: .8, R: 1.08, login: [1.4, 2.35], ana: [1.4, 6.65], thief: [3.0, 6.75], shop: [13.0, 2.35], printer: [13.0, 5.35], robbed: [10.35, 5.6], net: [6.9, 4.4], keys: { login: [1.4, 3.75], shop: [13.0, 3.75], printer: [11.55, 4.75], thief: [4.45, 6.3], robbed: [9.05, 5.05], net: [6.9, 5.9] }, print: [11.42, 3.95], how: [10.45, .55, 1.5, 2.2], checks: [5.5, 6.25, 8.6, .95], list: [.35, 4.6, 2.1, 1.35], copy: [11.95, 4.1, 2.1, 1.3], crowd: [3.55, .75, 7.7, 6.35], robber: [12.3, 6.72], loot: [12.95, 5.62, 1.25, 1.4], middle: [7.0, 5.3] };
/* a phone has room for one thing: the letter and whoever holds it now, or the machines, or the crowd */
const SLIM = { size: [8.2, 5.7], letter: { login: [.3, .62], ana: [.3, .62], shop: [.3, .62], thief: [.3, .62] }, paper: [4, 3.5], rows: 2.7, band: .45, R: .76, login: [6.85, 1.95], ana: [6.85, 2.3], shop: [6.85, 1.95], printer: [6.85, 1.95], thief: [6.85, 2.3], keys: { login: [6.85, 3.35], shop: [6.85, 3.35], thief: [6.85, 3.75] }, print: [5.3, 2.5], checks: [.15, 4.72, 7.9, .8], how: [4.55, .62, 1.35, 1.6], copy: [5.55, 3.42, 2.4, 1.16] };
const OPEN = { size: [8.2, 5.7], login: [1.5, 1.9], shop: [6.7, 1.9], ana: [1.5, 4.7], printer: [6.7, 4.75], thief: [4.1, 4.9], robbed: [4.0, 4.75], net: [4.1, 3.1], keys: { login: [1.5, 3.25], shop: [6.7, 3.25], printer: [5.3, 4.05], robbed: [2.55, 4.2], net: [4.1, 4.45], thief: [5.4, 4.6] }, list: [.4, 3.7, 2.4, 1.4], copy: [5.5, 3.7, 2.4, 1.4] };
const CROWD = { size: [8.2, 5.7], small: .66, login: [1.25, 1.35], shop: [6.95, 1.35], keys: { login: [2.65, .95], shop: [5.55, .95] }, list: [.2, .55, 2.7, 1.3], copy: [5.3, .55, 2.7, 1.3], crowd: [.2, 2.3, 7.8, 3.3] };
const CHECK = { name: ['the key name', 'name'], kind: ['RS256 only', 'RS256'], seal: ['the seal', 'seal'], for: ['for the shop', 'for us'], time: ['the time', 'time'] };

/* a letter that the shop sends away ends in front of its door. A lost light stops after 56 % of its way, so the way is longer than that */
export const bounce = (v, narrow, i, n) => { const [t, d] = ['thief', 'shop'].map((k) => v.boxes.find((b) => b.k === k).at), q = (i - (n - 1) / 2) * 2 / n, r = narrow ? 1.45 : 2.3, stop = [d[0] - r * Math.cos(q), d[1] + r * .9 * Math.sin(q)]; return [0, 1].map((j) => t[j] + (stop[j] - t[j]) / .56); };

/* s: { version, letter, checks, keys, crowd, ... }, see story.js. Everything that is not there is left out */
export const scene = (s) => ({ narrow }) => {
  const P = !narrow ? WIDE : s.letter ? SLIM : s.crowd ? CROWD : OPEN, z = narrow ? s.slim : s.zoom, v = { size: z ? z.slice(2) : P.size, cam: z ? z.slice(0, 2) : [0, 0], stretch: [.8, 1.3], boxes: [], bricks: [], trays: [], labels: [], links: s.links ? s.links(P, narrow) : [], sends: [], marks: [], wires: [], axes: [], crash: s.crash }, show = s.phone ?? (s.letter ? ['shop'] : s.crowd ? (s.lists ? ['list', 'copy'] : ['login', 'shop']) : null), seen = (k) => !narrow || !show || show.includes(k);
  const at = (k) => P[k], box = (k, kind, name, more) => { if (at(k) && seen(k) && more) v.boxes.push({ k, kind, name, size: P.small || 1, room: narrow ? 2.5 : 2.7, ...more, at: (!narrow && more.at) || at(k) }); };
  box('login', 'app', 'Login server', s.login); box('ana', 'person', 'Ana', s.ana); box('shop', 'door', 'The shop', s.shop); box('printer', 'worker', 'Print service', s.printer); box('net', 'edge', 'The internet', s.net); box('thief', 'thief', 'A thief', s.thief && { ...s.thief, at: s.thief.robs ? P.robbed : P[s.thief.at] || P.thief }); if (narrow && s.thief?.robs) v.boxes.at(-1).at = P.robbed;

  const l = s.letter; if (l) {
    const [x, y] = P.letter[l.at], n = l.rows.length, h = P.rows / n; v.trays.push({ k: 'letter', at: [x, y], size: [P.paper[0], P.paper[1]], look: 'none', name: l.name, sub: narrow ? undefined : l.sub, inset: 0 });
    l.rows.forEach(([id, text, o = {}], i) => { const { cap, k: more = '', ...rest } = o; v.bricks.push({ k: `row:${id}${more}`, at: [x, y + i * h], size: [P.paper[0], h], text, mono: true, tone: id === 'alg' || id === 'kid' ? HEAD : undefined, solid: !!l.seal && !o.open && !l.seal.fresh, heat: .55, ms: 460, ...rest }); if (cap && !narrow) v.labels.push({ k: 'cap' + id, at: [x + P.paper[0] + .45, y + (i + .5) * h + .1], text: cap, align: 'left', size: 1.05, weight: 600 }); });
    const W = [x + P.paper[0] - P.R * .86, y + P.paper[1] - P.R * .62], from = l.rows.map(([id, , o]) => `row:${id}${o?.k || ''}`);
    if (l.seal) v.labels.push({ k: 'seal' + (l.seal.k || ''), at: W, r: P.R, wax: l.seal.bytes, tone: l.seal.tone, from: l.seal.fresh ? from : null, value: l.seal.broken ? 1 : 0, show: () => '' });
    if (l.print) v.labels.push({ k: 'print' + (l.print.k || ''), at: l.print.over ? W : narrow && s.how ? [5.35, 3.45] : P.print, r: P.R, print: l.print.bytes, from: l.print.fresh ? from : null, value: l.print.over ? 1 : 0, show: () => '' });
    if (l.fit !== undefined) v.labels.push({ k: 'fit' + l.fit, at: [W[0] + P.R * .82, W[1] - P.R * .72], r: P.R * .34, fit: l.fit, wait: l.wait, value: 0, show: () => '' });
    if (l.token) v.labels.push({ k: 'token', at: [x + .1, y + P.paper[1] - P.band * .32], token: l.token, tone: l.seal?.tone, room: P.paper[0] - P.R * 2, value: 0, show: () => '' });
  }
  if (s.how) { const [x, y, w, h] = P.how; v.trays.push({ k: 'how', at: [x, y], size: [w, h], slots: [1, 3], inset: .08 }); ['RS256', 'HS256', 'none'].forEach((t, i) => v.bricks.push({ k: 'how:' + t, on: 'how', i, text: t, solid: s.how === t, heat: s.how === t ? 1 : .12, dim: s.how !== t, focus: s.how === t })); }
  if (s.checks) {
    const [x, y, w, h] = P.checks, n = s.checks.length, cw = Math.min(w / n, 2.5);
    s.checks.forEach(([id, state], i) => v.bricks.push({ k: 'check:' + id, at: [x + i * cw, y], size: [cw, h], text: CHECK[id][0], short: CHECK[id][1], big: .74, heat: state === 'wait' ? .22 : .6, solid: state === 'ok', tick: state === 'ok', focus: state === 'now', hurt: state === 'no', enter: s.fresh ? 'drop' : undefined }));
    if (!narrow) v.labels.push({ k: 'checks', at: [x + .08, y - .17], text: 'The shop checks', align: 'left' });
  }
  for (const [who, l2] of Object.entries(s.keys || {})) if (P.keys[who] && seen(who)) l2.forEach((q, i) => v.labels.push({ k: `key:${who}:${q.kid || 0}`, at: [P.keys[who][0] + (i - (l2.length - 1) / 2) * 1.05, P.keys[who][1]], r: narrow ? .85 : .98, key: 1, tone: q.tone, shut: q.shut, start: q.start, wait: q.wait, name: narrow ? undefined : q.name, value: 0, show: () => '' }));
  /* a list of public keys: at the login server, and the copy of the shop */
  for (const [k, l3] of Object.entries(s.lists || {})) { if (!l3 || !seen(k)) continue; const [x, y, w, h] = P[k]; v.trays.push({ k, at: [x, y], size: [w, h], slots: [2, 1], name: narrow && s.crowd ? (k === 'list' ? 'Login server' : 'The shop') : l3.name, sub: l3.sub, focus: l3.focus }); l3.keys.forEach(([kid, o = {}], i) => { v.bricks.push({ k: `${k}:${kid}`, on: k, i: o.i ?? i, text: undefined, solid: true, enter: 'drop', ...o }); const cw = (w - .28) / 2, cx = x + .14 + cw * ((o.i ?? i) + .46); v.labels.push({ k: `${k}:${kid}:key`, at: [cx, y + h * .4], r: narrow ? .72 : .68, key: 1, name: kid, ink: true, drop: h * .37, tone: WAX[kid], shut: false, start: l3.from, wait: l3.wait, value: 0, show: () => '' }); }); }
  if (s.crowd) {
    const [c, r] = narrow ? s.crowd.slim || [4, 2] : s.crowd.wide || [4, 2], [cx, cy, w, h] = P.crowd; v.trays.push({ k: 'crowd', at: [cx, cy], size: [w, h], slots: [c, r], name: narrow && !s.lists ? undefined : 'Logged in', look: 'none', inset: 0 });
    s.crowd.list.forEach((p, i) => v.bricks.push({ k: 'p:' + p.name, on: 'crowd', i, card: true, who: p.name, wax: p.bytes, seal: p.tone, out: p.out, left: p.left, wait: p.left === undefined ? i * .07 : 0, solid: !p.out && !p.empty, heat: p.out || p.empty ? .15 : .7, dim: !!p.empty, press: s.press && !p.empty ? 'p:' + p.name : undefined }));
  }
  /* what the thief holds, next to him */
  if (s.loot && !narrow) { const [x, y, w, h] = P.loot; v.bricks.push({ k: 'loot', at: [x, y], size: [w, h], card: true, who: s.loot.who, wax: s.loot.bytes, seal: s.loot.tone, out: s.loot.out, left: s.loot.left, solid: !s.loot.out, heat: .3, hurt: true, enter: 'drop' }); }
  s.more?.(v, P, narrow); return v;
};
export { rgba };
