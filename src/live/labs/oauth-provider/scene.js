/* The picture of this lab. On top is Alice's browser: an open street between the app and the login server, and the thief
   stands below and looks at it. The pipes are closed. What travels is a card, and a card on the street leaves a copy in the thief's
   pocket. Story and traffic both build their pictures here. The things themselves are drawn in cards.js. */
import { createStage as board } from '../../board.js';
import { INK, MONO, clamp, lerp, rgba } from '../../ink.js';
import { thief } from '../jwt-library/seal.js';
import { browser, card, photo, pipe, sheet, street } from './cards.js';

const smooth = (q) => q * q * (3 - 2 * q);
/* two apps of our own: a printer, and a phone with a quiz */
const printer = [46, ({ g, S, P, box, poly, lamp }) => { const q = S.off ? 0 : (S.t * (.25 + S.act * .6)) % 1, out = 8 + 14 * Math.min(1, q * 1.6) * (S.act > .3 ? 1 : .55); poly([P(-14, -16, 24), P(14, -16, 24), P(16, -24, 48), P(-12, -24, 48)], '#DCE5EC', 'rgba(20,32,44,.6)'); box(-22, -16, 0, 44, 32, 24, S.pulse * .5); poly([P(-14, 16, 13), P(14, 16, 13), P(14, 16, 9), P(-14, 16, 9)], '#0B141D'); poly([P(-12, 16, 11), P(12, 16, 11), P(12, 16 + out, 5), P(-12, 16 + out, 5)], '#F2F5F7', 'rgba(20,32,44,.5)'); poly([P(22, 8, 19), P(22, 1, 19), P(22, 1, 15), P(22, 8, 15)], lamp(.35 + .6 * S.act)); }];
const quiz = [58, ({ g, S, P, X, Y, box, poly, lamp }) => { box(-17, -5, 0, 34, 10, 52, S.pulse * .5); poly([P(-13, 5, 46), P(13, 5, 46), P(13, 5, 8), P(-13, 5, 8)], lamp(.22 + .3 * S.act), 'rgba(150,190,230,.5)'); const [x, y] = P(0, 5, 24); g.fillStyle = '#ECEEEF'; g.font = '700 24px Archivo'; g.textAlign = 'center'; g.fillText('?', x, y + 4); }];

/* ---------- where things stand. A station is [x, y, how big a card is there] ---------- */
const WIDE = {
  size: [14.4, 7.85], window: [3.35, .2, 7.7, 2.8], app: [1.5, 2.15], login: [12.9, 2.15], alice: [5.7, 6.7], quiz: [1.5, 2.15], thief: [3.92, 6.95], pocket: [4.85, 5.3, 2.7, 1.85], keep: [.3, 5.3, 2.7, 1.85], prints: [.3, 5.3, 2.7, 1.85], album: [8.35, 5.3, 3.0, 2.1], notes: [11.75, 5.3, 2.35, 1.85], desk: [8.35, 5.3, 5.75, 2.1], lines: [4.95, 5.3, 9.15, 2.1],
  pipes: { login: [[1.5, 3.3], [1.5, 3.86], [12.9, 3.86], [12.9, 3.3]], album: [[.85, 3.3], [.85, 4.52], [7.97, 4.52], [7.97, 5.15]] },
  street: [[1.5, 2.3], [12.9, 2.3]], lane: 1.0,
  at: { app: [1.5, 1.42, .5], login: [12.9, 1.42, .5], window: [7.2, 2.3, .92], left: [4.35, 2.3, .92], right: [10.05, 2.3, .92], intoA: [2.0, 3.86, 0], outA: [12.4, 3.86, 0], intoB: [1.4, 4.52, 0], outB: [7.97, 5.0, 0], album: [7.97, 6.25, .7], beside: [7.97, 6.25, .7], near: [3.72, 2.0, .95], far: [12.9, 4.44, .62], app1: [1.05, 1.42, .5], app2: [2.0, 1.42, .5], login1: [12.42, 1.42, .5], login2: [13.4, 1.42, .5], birth: [12.9, 4.85, 1] },
  /* one letter in the middle, as in the JWT lab */
  door: { who: [1.75, 3.7], paper: [3.95, .75, 5.0, 4.75], album: [9.85, .95, 4.2, 3.75], checks: [3.95, 6.35, 10.1, 1.0], thief: [1.75, 6.75] },
  token: [1.2, 1.5], code: [1.5, 1.02], hash: [1.2, 1.2], secret: [1.75, 1.02], ask: [1.75, .95], password: [1.8, 1.0], photo: [1.35, 1.15],
};
const SLIM = {
  size: [8.2, 6.0], small: .6, window: [1.72, .1, 4.72, 2.0], app: [.86, 1.55], login: [7.32, 1.55], alice: [4.1, 4.9], quiz: [.86, 1.55], thief: [.74, 5.0], pocket: [1.45, 3.92, 2.55, 1.5], keep: [.15, 3.92, 3.85, 1.5], prints: [.15, 3.92, 3.85, 1.5], album: [4.45, 3.92, 3.6, 1.6], notes: [4.45, 3.92, 3.6, 1.5], desk: [.15, 3.85, 7.9, 1.75], lines: [.15, 3.72, 7.9, 2.1],
  street: [[.86, 1.55], [7.32, 1.55]], lane: .72, pipes: { login: [[1.05, 2.5], [1.05, 2.88], [7.32, 2.88], [7.32, 2.5]], album: [[.55, 2.5], [.55, 3.3], [4.22, 3.3], [4.22, 3.78]] },
  at: { app: [.86, .98, .5], login: [7.32, .98, .5], window: [4.1, 1.55, .7], left: [2.3, 1.55, .7], right: [5.9, 1.55, .7], intoA: [1.4, 2.88, 0], outA: [6.9, 2.88, 0], intoB: [.8, 3.3, 0], outB: [4.22, 3.6, 0], album: [4.22, 4.65, .6], beside: [4.22, 4.65, .6], near: [2.6, 1.5, .8], far: [7.32, 3.2, .5], app1: [.5, .98, .4], app2: [1.25, .98, .4], login1: [6.95, .98, .4], login2: [7.72, .98, .4], birth: [5.6, 2.98, .7] },
  door: { who: [6.5, 3.45], paper: [.2, .55, 4.3, 3.85], album: [4.95, .55, 3.05, 1.75], checks: [.2, 4.95, 7.8, .85], thief: [6.5, 3.45] },
  token: [1.35, 1.3], code: [1.5, .95], hash: [1.1, 1.1], secret: [1.5, .95], ask: [1.75, .85], password: [1.75, .9], photo: [1.2, .95],
};
/* before anything travels: the app, Alice, and an album that is closed */
const INTRO = { ...WIDE, size: [10.6, 5.6], app: [1.9, 3.2], alice: [5.3, 3.2], album: [7.15, 1.6, 3.1, 2.3] }, FIRST = { ...SLIM, size: [8.2, 5.2], small: .8, app: [1.4, 2.9], alice: [3.85, 2.9], album: [5.2, 1.35, 2.85, 2.15] };
const CHECK = { seal: ['the seal', 'seal'], time: ['the time', 'time'], for: ['for photos', 'for us'], may: ['may do this', 'may'] };
const PLACES = { pocket: (P, i, n) => [P.pocket[0] + P.pocket[2] * (i + .5) / n, P.pocket[1] + P.pocket[3] / 2, .82], keep: (P, i, n) => [P.keep[0] + P.keep[2] * (i + .5) / n, P.keep[1] + P.keep[3] / 2, n > 1 ? .72 : .95], notes: (P, i, n) => [P.notes[0] + P.notes[2] * (i + .5) / n, P.notes[1] + P.notes[3] / 2, n > 1 ? .68 : .9], prints: (P, i, n) => [P.prints[0] + P.prints[2] * (i + .5) / n, P.prints[1] + P.prints[3] / 2, .95] };
/* 'window', or 'pocket:1/2' for the second of two places in the pocket, or 'pocket:5/4x2' for the sixth of four times two */
const station = (P, name) => { if (Array.isArray(name)) return name; if (P.at[name]) return P.at[name]; const [k, i, n, m] = name.split(/[:/x]/); if (m) { const [x, y, w, h] = P[k]; return [x + w * (i % n + .5) / n, y + h * (Math.floor(i / n) + .5) / m, .46]; } return PLACES[k](P, +i, +n || 1); };

/* s: what is there now, see story.js and live.js. Everything that is missing is left out.
   s.then: [[seconds, changes], ...], what happens only once something has arrived. Whoever jumps to a step sees the end */
const after = (s, n = s.then.length) => s.then.slice(0, n).reduce((all, [, change]) => ({ ...all, ...change }), { ...s, then: undefined });
export const scene = (s) => Object.assign(picture(s), { s });
const picture = (s) => ({ narrow }) => {
  const P = s.intro ? (narrow ? FIRST : INTRO) : narrow ? SLIM : WIDE, v = { size: P.size, cam: [0, 0], stretch: [.8, 1.3], boxes: [], bricks: [], trays: [], labels: [], links: [], sends: [], marks: [], wires: [], extra: { P, narrow, s } }, D = P.door, only = !narrow ? null : s.desk || s.span ? [] : s.phone || (s.pocket ? ['pocket', 'album'] : null), see = (k) => !only || s.intro || only.includes(k), door = !!s.door;
  const box = (k, kind, name, more, at) => { if (more) v.boxes.push({ k, kind, name, size: narrow ? (door ? .8 : P.small) : 1, room: narrow ? 2.3 : 2.7, ...more, at: at || P[k] }); }, tray = (k, name, more = {}) => v.trays.push({ k, at: P[k].slice(0, 2), size: P[k].slice(2), name, inset: .06, ...more });
  if (!door) { box('app', 'printer', 'Print app', s.app); box('login', 'app', 'Login server', s.login); if (!narrow || s.intro) box('alice', 'person', 'Alice', s.alice); box('quiz', 'quiz', 'Quiz app', s.quiz); if (!narrow || (see('pocket') && s.thief)) box('thief', 'thief', 'A thief', s.thief); }
  else { box('app', 'printer', 'Print app', s.app, D.who); box('quiz', 'quiz', 'Quiz app', s.quiz, D.who); box('thief', 'thief', 'A thief', s.thief, s.app || s.quiz ? D.thief : D.who); }
  const tall = narrow ? 1 : 1, album = s.album;
  if (s.pocket && see('pocket') && !door) tray('pocket', s.pocket.name || 'In the pocket', { slots: s.pocket.slots || [2, 1], tone: s.pocket.hot ? 'fail' : undefined, focus: s.pocket.focus });
  if (s.keep && see('keep') && !door) tray('keep', s.keep === true ? 'Only the app knows' : s.keep, { slots: [1, 1], tone: 0 }); if (s.prints && see('prints') && !door) tray('prints', 'Printed', { slots: [1, 1] });
  if (s.notes && see('notes') && !door) tray('notes', "The login server's notes", { short: 'Its notes', slots: [1, 1] }); if (s.desk && !door) tray(s.desk.lines ? 'lines' : 'desk', s.desk.name, { slots: [1, 1], tone: s.desk.fit === false ? 'fail' : undefined });
  /* the album: closed it is dark glass, open one sees the photos */
  if (album && (door || (see('album') && !s.desk && !(s.notes && narrow && see('notes'))))) {
    const [x, y, w, h] = door ? D.album : P.album, slots = album.people ? [4, 2] : [3, 2]; v.trays.push({ k: 'album', at: [x, y], size: [w, h], slots, name: album.name || (narrow ? 'The photo API' : "The photo API: Alice's album"), short: 'The photo API', inset: .06, tone: album.open === 'thief' ? 'fail' : undefined, focus: album.focus });
    if (album.people) album.people.forEach((p, i) => v.bricks.push({ k: 'a:' + p.name, on: 'album', i, who: p.name, photo: p.open ? p.photo : undefined, by: p.open, left: p.left, solid: !!p.open, hurt: p.open === 'thief', heat: .2, press: p.press })); else for (let i = 0; i < 6; i++) v.bricks.push({ k: 'ph:' + i, on: 'album', i, photo: album.open ? i : undefined, until: album.until, gone: album.gone === i, wait: (album.wait || 0) + i * .07, solid: !!album.open && !album.until, hurt: album.open === 'thief', heat: .18 });
  }
  /* cards. In the story they glide from station to station (trip), in the traffic somebody else says how far they are (p) */
  for (const c of s.cards || []) {
    const { k, at, trip, path, p, card: kind, ...rest } = c, dims = P[kind]; if (narrow && typeof at === 'string' && !path) { const q = at.split(':')[0]; if (PLACES[q] && !see(q)) continue; }
    const go = ([t, name, z]) => { const p = station(P, name); return [t, p[0], p[1], z ?? p[2]]; }, stops = trip ? trip.map(go) : null, way = path ? path.map((n) => station(P, n)) : null, end = way ? way.at(-1) : stops ? stops.at(-1).slice(1) : station(P, at); v.labels.push({ k: 'card:' + k, at: end, card: kind, dims, stops, way, p, id: trip ? k + trip.map((q) => q.join()).join() : k, scale: end[2], value: 0, show: () => '', ...rest });
  }
  if (door) {
    const l = s.door, [x, y, w, h] = D.paper, n = l.rows.length, rh = h * (narrow ? .74 : .72) / n; v.trays.push({ k: 'paper', at: [x, y], size: [w, h], look: 'none', name: l.name, inset: 0 });
    l.rows.forEach(([id, text, o = {}], i) => v.bricks.push({ k: `row:${l.k || ''}${id}`, at: [x, y + i * rh], size: [w, rh], text, mono: true, solid: true, tone: undefined, heat: .5, ...o }));
    v.labels.push({ k: 'seal' + (l.k || ''), at: [x + w - (narrow ? .8 : 1.05), y + h - (narrow ? .62 : .78)], card: 'wax', r: narrow ? .66 : .9, bytes: l.bytes, value: 0, show: () => '' }); if (l.fit !== undefined) v.labels.push({ k: 'fit' + l.fit + (l.k || ''), at: [x + w - .1, y + h - (narrow ? 1.25 : 1.6)], fit: l.fit, wait: l.wait || .05, r: narrow ? .26 : .3, value: 0, show: () => '' });
    const [cx, cy, cw, ch] = D.checks, m = l.checks.length, one = Math.min(cw / m, narrow ? 2 : 2.5); l.checks.forEach(([id, state], i) => v.bricks.push({ k: 'check:' + id, at: [cx + i * one, cy], size: [one, ch], text: CHECK[id][0], short: CHECK[id][1], big: .74, heat: state === 'wait' ? .22 : .6, solid: state === 'ok', tick: state === 'ok', focus: state === 'now', hurt: state === 'no', enter: l.fresh ? 'drop' : undefined })); if (!narrow && m) v.labels.push({ k: 'checks', at: [cx + .08, cy - .17], text: 'The photo API checks', align: 'left' });
  }
  if (s.span) {
    const [x, y, w, h] = narrow ? [.15, 3.3, 7.9, 1.6] : [3.35, 1.3, 7.7, 1.5]; v.trays.push({ k: 'span', at: [x, y], size: [w, h], slots: [7, 1], name: s.span.name, inset: .06 });
    for (let i = 0; i < 7; i++) v.bricks.push({ k: 'span:' + i, on: 'span', i, text: s.span.times[i], sub: i < s.span.end ? 'open' : 'closed', solid: i < s.span.end, hurt: i >= s.span.cut && i < s.span.end, heat: .2, enter: 'drop', wait: .3 + i * .28 });
  }
  s.more?.(v, P, narrow); return v;
};

/* ---------- drawing ---------- */
export function createStage(canvas, o) {
  let view = null, bar = null, barAt = 0, glow = 0, before = 0, still = true, due = null; const inside = [];     // still: somebody jumped to this step, so everything is where it ends
  /* the changes that wait for something to get there */
  function arrive(time) { if (!due) return; due.from ??= time; const [at] = due.s.then[due.n]; if (time - due.from < at) return; const { s } = due; due.n++; const next = after(s, due.n); if (due.n >= s.then.length) due = null; show(scene(next)); }
  /* where a card is now: [x, y, how big], in pixels */
  function spot(api, q) {
    const it = q.it, { pad } = api; if (it.way) { const w = it.way, t = clamp(it.p ?? 1, 0, 1) * (w.length - 1), i = Math.min(w.length - 2, Math.floor(t)), e = smooth(t - i); return [api.X(lerp(w[i][0], w[i + 1][0], e)), api.Y(lerp(w[i][1], w[i + 1][1], e)), lerp(w[i][2], w[i + 1][2], e), 1]; }
    if (q.id !== it.id) { q.id = it.id; q.t0 = pad.time; q.skip = pad.calm || still || !it.stops; } if (q.skip) return [api.X(q.now.x), api.Y(q.now.y), it.scale, 1]; const s = it.stops, t = pad.time - q.t0; if (t >= s.at(-1)[0]) return [api.X(q.now.x), api.Y(q.now.y), it.scale, 1]; if (t < s[0][0]) return [0, 0, 0, 0];
    let i = 0; while (i < s.length - 2 && t >= s[i + 1][0]) i++; const [a, b] = [s[i], s[i + 1]], e = smooth(clamp((t - a[0]) / Math.max(.01, b[0] - a[0]), 0, 1)); return [api.X(lerp(a[1], b[1], e)), api.Y(lerp(a[2], b[2], e)), lerp(a[3], b[3], e), 1];
  }
  const age = (pad, q, wait) => { if (q.still === undefined) q.still = pad.calm || still; return q.still ? 9 : pad.time - q.born - (wait || 0); };
  function under(api) {
    const { g, pad } = api, x = view?.extra; if (!x) return; const { P, s, narrow } = x; if (s.door) { const [a, b, w, h] = P.door.paper, m = 7 * pad.k; sheet(g, api.X(a) - m, api.Y(b) - m, api.U(w) + 2 * m, api.V(h) + 2 * m, pad.k); }
    const k = pad.k, dt = Math.min(.1, pad.time - before); before = pad.time; const px = ([a, b]) => [api.X(a), api.Y(b)], hidden = []; let hit = 0; inside.length = 0;
    if (!s.door) for (const q of pad.all('c')) if (q.it.card && q.now.a > .02 && q.it.card !== 'wax') { const m = spot(api, q); inside.push([q, m]); if (!m[3]) continue; const wy = api.Y(P.window[1] + P.window[3]); if (m[2] < .16 && !q.it.quiet) hidden.push(m); else if (s.window && m[1] < wy && m[0] > api.X(P.window[0] + .3) && m[0] < api.X(P.window[0] + P.window[2] - .3) && !q.gone) hit = 1; }
    glow = pad.calm ? hit * .6 : clamp(glow + (hit ? dt * 5 : -dt * 2.2), 0, 1); if (s.door) return;
    const near = (pts) => hidden.filter(([a, b]) => pts.some((p, i) => i && Math.abs(b - lerp(pts[i - 1][1], p[1], .5)) < 9 * k + Math.abs(p[1] - pts[i - 1][1]) / 2 && a > Math.min(p[0], pts[i - 1][0]) - 4 && a < Math.max(p[0], pts[i - 1][0]) + 4));
    if (s.window) street(g, pad, P.street.map(px), api.V(P.lane), s.thief && !s.thief.asleep ? glow : 0);
    for (const id of s.pipes || []) if (P.pipes[id] && !(narrow && s.span)) { const pts = P.pipes[id].map(px); pipe(g, pad, pts, { at: near(pts), name: id === 'login' ? (narrow ? undefined : 'its own line, closed') : undefined }); }
    if (s.window) {
      const [wx, wy, ww, wh] = P.window, w = s.window, text = JSON.stringify(w.bar || null); if (text !== bar) { bar = text; barAt = still ? -9 : pad.time; } const up = pad.calm || !w.bar ? 1 : clamp((pad.time - barAt - (w.wait || 0)) / .5, 0, 1);
      /* the eye: a cone of light from the thief to the street */
      const e = pad.get('m', 'thief'); if (e && s.thief && !s.thief.asleep) { const ex = api.X(e.now.x), ey = api.Y(e.now.y) - (narrow ? 34 : 52) * k, a = .1 + .3 * glow, c = g.createLinearGradient(0, ey, 0, api.Y(wy + wh)); c.addColorStop(0, `rgba(255,140,118,${a * 1.6})`); c.addColorStop(1, `rgba(255,140,118,${a * .35})`); pad.path([ex - 3 * k, ey], [api.X(wx + ww * .12), api.Y(wy + wh * .7)], [api.X(wx + ww * .88), api.Y(wy + wh * .7)], [ex + 3 * k, ey]); g.fillStyle = c; g.fill(); }
      browser(g, pad, api.X(wx), api.Y(wy), api.U(ww), api.V(wh), { bar: w.bar, up, name: w.name || "Alice's browser", seen: s.thief && !s.thief.asleep ? glow : 0 }); if (w.form) form(api, P, w);
    }
  }
  /* what stands in the window while Alice logs in: she types her password, and says yes. On a phone it hangs below the window */
  function form(api, P, w) {
    const { g, pad } = api, [wx, wy, ww, wh] = P.window, small = view.extra.narrow, k = pad.k, t = still || pad.calm ? 9 : pad.time - barAt, W = api.U(small ? 7 : ww * .6), H = api.V(small ? 2.2 : wh * .5), x = api.X(wx + ww / 2) - W / 2, y = api.Y(small ? 3.1 : wy + wh * .7) - (small ? 0 : H / 2), z = clamp(H * .2, 11.2, 19), row = y + H * .5, h = H * .36, half = W * .5 - z * 1.1; g.globalAlpha = clamp(t / .3, 0, 1);
    const box = (dx, dy, c) => { g.fillStyle = c; g.beginPath(); g.roundRect(x + dx, y + dy, W, H, 6 * k); if (small) { g.moveTo(x + W / 2 - 11, y + dy + 1); g.lineTo(x + W / 2, y + dy - 12); g.lineTo(x + W / 2 + 11, y + dy + 1); } g.fill(); }; box(3 * k, 5 * k, 'rgba(3,7,12,.45)'); box(0, 0, '#E9EEF2'); pad.font(700, z); g.textAlign = 'center'; g.fillStyle = INK; g.fillText(w.form, x + W / 2, y + H * .31);
    g.fillStyle = '#FFF'; g.strokeStyle = 'rgba(21,40,60,.45)'; g.lineWidth = 1.2; g.beginPath(); g.roundRect(x + z * .8, row, half, h, 3 * k); g.fill(); g.stroke(); const dots = Math.floor(clamp((t - .5) / .16, 0, 6)), r = z * .17; g.fillStyle = INK; for (let i = 0; i < dots; i++) { g.beginPath(); g.arc(x + z * 1.5 + i * r * 3.4, row + h / 2, r, 0, 7); g.fill(); }
    const pressed = t > 1.9, bx = x + W / 2 + z * .3; g.fillStyle = pressed ? '#FFC628' : '#24313E'; g.beginPath(); g.roundRect(bx, row, half, h, 3 * k); g.fill(); g.fillStyle = pressed ? INK : '#ECEEEF'; pad.font(700, z * .95); g.fillText(w.yes || 'Yes, for one hour', bx + half / 2, row + h / 2 + z * .34); g.globalAlpha = 1;
  }
  function over(api) {
    const { g, pad } = api, x = view?.extra; if (!x) return; const { P, s, narrow } = x, k = pad.k;
    for (const b of pad.all('b')) if (b.now.a > .02 && (b.it.photo !== undefined || b.it.who || b.pic !== undefined)) album(api, b);
    for (const c of pad.all('c')) if (c.it.card === 'wax' && c.now.a > .02) { g.globalAlpha = c.now.a; const R = c.it.r * Math.min(api.U(1), api.V(1)); card(g, api.X(c.now.x), api.Y(c.now.y), R * 2, R * 2, { card: 'wax', bytes: c.it.bytes }, k); g.globalAlpha = 1; }
    for (const c of pad.all('c')) if (c.it.fit !== undefined && c.now.a > .02) { const t = age(pad, c, c.it.wait); if (t <= 0) continue; const q = clamp(t / .16, 0, 1), R = c.it.r * Math.min(api.U(1), api.V(1)); if (!c.down) { c.down = true; if (!c.still) pad.ring([api.X(c.now.x), api.Y(c.now.y)], R * 3, 0, 1); } g.globalAlpha = c.now.a; pad[c.it.fit ? 'check' : 'cross'](api.X(c.now.x), api.Y(c.now.y), R * (1.5 - .5 * q)); g.globalAlpha = 1; }
    if (s.desk) desk(api, P, s.desk);
    if (!s.door) for (const [q, [a, b, z, seen]] of inside) { if (!seen || z < .16 || q.now.a < .02) continue; const it = q.it, u = Math.min(api.U(1), api.V(1) * 1.12), w = it.dims[0] * u * z * (it.big || 1), h = it.dims[1] * u * z * (it.big || 1); g.globalAlpha = q.now.a * clamp((z - .16) / .25, 0, 1); const t = q.skip ? 99 : pad.time - q.t0, on = it.fresh ? clamp((t - it.fresh) / .2, 0, 1) : 1; card(g, a, b, w, h, { ...it, dead: typeof it.dead === 'number' ? t >= it.dead : it.dead, seal: on }, k * z); if (it.fresh && on >= 1 && q.press !== it.id) { q.press = it.id; if (!q.skip) { pad.dust(a - w * .4, b + h * .45, w * .8); pad.ring([a, b + h * .2], w * .6, 0, 1); pad.jolt(.6); } } if (it.press !== undefined) pad.hit(it.press, a - w / 2, b - h / 2, w, h); if (it.left !== undefined) { const bw = w * .8; g.fillStyle = 'rgba(8,15,23,.7)'; g.fillRect(a - bw / 2, b + h / 2 + 2 * k, bw, 3 * k); g.fillStyle = it.left > 0 ? '#F3D6CF' : '#56636F'; g.fillRect(a - bw / 2, b + h / 2 + 2 * k, bw * Math.max(0, it.left), 3 * k); } if (it.name) pad.words(it.name, a, b + h / 2 + 15 * k, 600, Math.max(11, 12 * k), '#C9D3DC', 'center'); g.globalAlpha = 1; }
  }
  /* a photo in its place, or a small album with a name on it */
  function album(api, b) {
    const { g, pad } = api, it = b.it, r = api.where(b.key), k = pad.k; if (it.photo === undefined) { b.pic = undefined; b.since = undefined; } else if (b.pic === undefined) { b.pic = it.photo; b.since = pad.calm || still ? -9 : pad.time; } const past = pad.time - (b.since ?? 0), t = b.since === undefined || (it.until && (b.since < 0 || past > it.until)) ? 0 : clamp((past - (it.wait || 0)) / .34, 0, 1), m = Math.min(r.w, r.h) * .07;
    if (it.photo !== undefined && t > 0) { const e = 1 - (1 - t) ** 3, w = (r.w - 2 * m) * (.7 + .3 * e), h = (r.h - 2 * m) * (.7 + .3 * e); g.globalAlpha = b.now.a * e; g.fillStyle = it.by === 'thief' || it.hurt ? '#F3B9AE' : '#F4F6F7'; g.fillRect(r.x, r.y, r.w, r.h); if (it.gone) { g.fillStyle = '#1B2836'; g.fillRect(r.x + r.w / 2 - w / 2, r.y + r.h / 2 - h / 2, w, h); pad.cross(r.x + r.w / 2, r.y + r.h / 2, Math.min(w, h) * .24); } else photo(g, r.x + r.w / 2 - w / 2, r.y + r.h / 2 - h / 2, w, h, it.photo); g.globalAlpha = 1; }
    else if (!it.who) { g.globalAlpha = b.now.a * .5; const z = Math.min(r.w, r.h) * .2, cx = r.x + r.w / 2, cy = r.y + r.h / 2; g.strokeStyle = 'rgba(170,196,220,.8)'; g.lineWidth = Math.max(1.2, z * .2); g.beginPath(); g.arc(cx, cy - z * .4, z * .5, Math.PI, 0); g.stroke(); g.fillStyle = 'rgba(170,196,220,.8)'; g.fillRect(cx - z * .8, cy - z * .4, z * 1.6, z * 1.2); g.globalAlpha = 1; }
    if (it.who) { const z = Math.max(10.6, Math.min(r.h * .26, 13 * k)); g.globalAlpha = b.now.a; pad.words(it.who, r.x + r.w * .5, r.y + r.h - z * .45, 700, z, '#ECEEEF', 'center'); if (it.left > 0) { g.fillStyle = '#FF7A66'; g.fillRect(r.x + 2, r.y + 2, (r.w - 4) * it.left, 3 * k); } g.globalAlpha = 1; }
  }
  /* the login server compares: two hashes as two patterns, or two addresses letter by letter */
  let deskKey = '', deskAt = 0;
  function desk(api, P, d) {
    const { g, pad } = api, k = pad.k, [x, y, w, h] = d.lines ? P.lines : P.desk, key = d.k || ''; if (key !== deskKey) { deskKey = key; deskAt = still ? -9 : pad.time; } const t = pad.calm ? 9 : pad.time - deskAt, u = Math.min(api.U(1), api.V(1));
    if (d.lines) {
      const [known, asked] = d.lines, n = Math.max(known.length, asked.length, 26), z = clamp(api.U(w - .5) / n / .602, 10.6, api.V(h) * .2), cw = z * .602, x0 = api.X(x + .25), y1 = api.Y(y + h * .34), y2 = api.Y(y + h * .8), upto = d.upto === undefined ? Math.floor(t / .045) : d.upto, end = d.whole === false ? known.length : n, bad = [...asked].findIndex((c, i) => c !== known[i] && i < end), stop = bad < 0 ? end : bad + 1;
      pad.font(600, Math.max(11, z * .8)); g.textAlign = 'left'; for (const [s, yy, me] of [[known, y1, 0], [asked, y2, 1]]) [...s].forEach((c, i) => { const on = i < Math.min(upto, stop), wrong = on && c !== (me ? known : asked)[i]; g.fillStyle = wrong ? 'rgba(255,122,102,.85)' : on ? 'rgba(143,196,255,.24)' : 'rgba(150,184,218,.07)'; g.fillRect(x0 + i * cw, yy - z * .72, cw - .8, z * 1.44); pad.font(600, z, MONO); g.textAlign = 'center'; g.fillStyle = wrong ? '#1B0905' : on ? '#ECF3FA' : me && d.whole === false && i >= known.length && upto >= stop ? '#FFB9AC' : '#A9B8C6'; g.fillText(c, x0 + (i + .5) * cw, yy + z * .34); });
      const lab = Math.max(11, 12 * k); pad.words(d.names?.[0] || 'known', x0, y1 - z * .72 - lab * .42, 600, lab, '#C9D3DC'); pad.words(d.names?.[1] || 'in the link', x0, y2 - z * .72 - lab * .42, 600, lab, '#C9D3DC'); if (upto >= stop && d.verdict !== false) { const ok = bad < 0, X2 = Math.min(api.X(x + w) - 14 * k, x0 + Math.max(known.length, asked.length) * cw + 14 * k); pad[ok ? 'check' : 'cross'](X2, (y1 + y2) / 2, 10 * k); } return;
    }
    const lab = Math.max(11, 12.5 * k), R = (api.V(h) - lab * 1.9) / 2 - 3 * k, e = d.over ? smooth(clamp((t - .25) / .6, 0, 1)) : 0, mid = api.X(x + w / 2), cy = api.Y(y) + R + 5 * k, gap = api.U(w * .24), L = mid - gap * (1 - e), r = mid + gap * (1 - e);
    if (d.left) { card(g, L, cy, R * 2, R * 2, { card: 'hash', bytes: d.left.bytes }, k); if (e < .5) pad.words(d.left.name, L, cy + R + lab * 1.15, 600, lab, '#DCE5EC', 'center'); } if (d.right && t > (d.right.wait || 0)) { g.globalAlpha = e > .02 ? .92 : 1; if (e > .02) { g.globalCompositeOperation = 'source-over'; } card(g, r, cy, R * 2, R * 2, { card: 'hash', bytes: d.right.bytes, hot: d.fit === false }, k); g.globalAlpha = 1; if (e < .5) pad.words(d.right.name, r, cy + R + lab * 1.15, 600, lab, '#DCE5EC', 'center'); }
    if (d.fit !== undefined && t > (d.over ? .95 : (d.right?.wait || 0) + .4)) { const q = clamp((t - (d.over ? .95 : (d.right?.wait || 0) + .4)) / .16, 0, 1); pad[d.fit ? 'check' : 'cross'](d.over ? mid + R * .95 : mid, d.over ? cy - R * .8 : cy, 12 * k * (1.5 - .5 * q)); if (d.said) pad.words(d.said, mid, cy + R + lab * 1.15, 700, lab, '#ECEEEF', 'center'); }
  }
  const stage = board(canvas, { ...o, under, over: (api) => { over(api); arrive(api.pad.time); }, kinds: { thief, printer, quiz } }), set = stage.set, show = (next, how) => set((room) => { const v = typeof next === 'function' ? next(room) : next; view = v; return v; }, how);
  stage.set = (next, how) => { still = !!how?.instant || !!o.calm; due = null; if (next.s?.then) { if (still) next = scene(after(next.s)); else { due = { s: next.s, n: 0, from: null }; next = scene({ ...next.s, then: undefined }); } } return show(next, how); }; return stage;
}
export { rgba };
