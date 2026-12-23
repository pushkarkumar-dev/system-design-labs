/* What the broker of broker.js looks like: three football pitches on the left, each goal a marble with the score on it,
   glass tubes to three readers, and the readers with the scores that they show. A wrong score is red.
   facts() takes a copy of the world, picture() turns it into a view of the board, and stage() draws what belongs to
   this lab alone. A marble is a brick too small to be seen, so that the board moves it, and it is drawn over it. */
import { createStage } from '../../board.js';
import { BLOOD, FAIL, FONT, GOLD, INK, PAPER, PINK, SET, SOFT, YELLOW, rgba, blend } from '../../ink.js';
import { MATCHES, PAUSES, scoreAt } from './broker.js';

const copy = (m) => m && { id: m.id, match: m.match, score: m.score, try: m.try || 0, due: m.due || 0, bad: m.bad };

/* a frozen copy of the world, for one picture */
export function facts(w, more = {}) {
  return {
    version: w.version, t: w.t, full: w.broker.full, limit: w.broker.limit, truth: w.goals.map(scoreAt),
    pipe: w.pipe.map(copy), sender: w.sender && { m: copy(w.sender.m), i: w.sender.i, calling: w.sender.calling, waits: w.sender.waits },
    floor: w.floor.map((f) => ({ r: f.r, m: copy(f.m) })),
    readers: w.readers.map((r) => ({
      id: r.id, name: r.name, short: r.short, left: r.box.left, down: r.away > w.t, hangs: r.away > w.t + 100, fails: r.failNext > 0, slow: r.work > 4,
      hands: copy(r.hands?.m), items: r.box.items.map(copy), dead: r.box.dead.map(copy), dropped: r.box.dropped,
      shows: r.shows.map((s, i) => ({ score: s.score, wrong: w.wrong(r, i) })),
    })),
    ...more,
  };
}

/* ---------- where things are ---------- */
function geo(room, version) {
  const narrow = !!room?.narrow;
  return narrow
    ? { narrow, W: 9, H: 6.7, rows: [1, 3.2, 5.4], pitch: [.08, 1.42], split: 2.3, x0: 2.5, x1: 5.9, hand: 6.4, rx: 6.92, rw: 2.02, rh: 1.86, R: version === 3 ? .3 : .37 }
    : { narrow, W: 14, H: 7.3, rows: [1.05, 3.5, 5.9], pitch: [.12, 2.2], split: 4.05, x0: 4.6, x1: 9.45, hand: 10.15, rx: 10.8, rw: 3.08, rh: 1.84, R: version === 3 ? .27 : .36 };
}
const step = (G, limit) => (G.x1 - G.x0) / limit;
const slotX = (G, limit, i) => G.x1 - step(G, limit) * (i + .5);
export const LANE = (G) => (G.narrow ? .6 : .52);
const marble = (k, x, y, m, more = {}) => ({ k, at: [x - .005, y - .005], size: [.01, .01], marble: { text: m.score, match: m.match, ...more.marble }, from: more.from, enter: more.enter });

export function picture(f, room) {
  const G = geo(room, f.version), bricks = [], ghosts = [], rings = [], labels = [], v = f.version;
  /* the pitches: a goal that goes out splits off from here */
  MATCHES.forEach((_, i) => bricks.push({ k: `pitch:${i}`, at: [(G.pitch[0] + G.pitch[1]) / 2, G.rows[i]], size: [.01, .01] }));

  /* what the sender still has to hand out */
  const spot = (i) => { const per = G.narrow ? 1 : 3, col = i % per, row = Math.floor(i / per); return [G.split - .3 - col * .64, G.rows[1] - row * .7]; };
  const queue = [...f.pipe], s = f.sender;
  if (s && v === 0 && s.calling) bricks.push(marble(`p:${s.m.id}`, G.hand, G.rows[s.i], s.m, { from: `pitch:${s.m.match}`, marble: { called: true } }));
  else if (s && (v === 0 || s.waits)) queue.unshift(s.m);
  queue.slice(0, G.narrow ? 4 : 6).forEach((m, i) => { const [x, y] = spot(i); bricks.push(marble(`p:${m.id}`, x, y, m, { from: `pitch:${m.match}` })); });
  if (queue.length > (G.narrow ? 4 : 6)) labels.push({ k: 'more', at: [G.split - (G.narrow ? .35 : 1), G.rows[1] + (G.narrow ? .8 : .85)], text: `+${queue.length - (G.narrow ? 4 : 6)}`, plate: 'plain' });

  f.readers.forEach((r, ri) => {
    const y = G.rows[ri], key = (m) => `c:${r.id}:${m.id}`, lane = (m) => (v === 3 ? (m.match - 1) * LANE(G) : 0);
    if (r.hands && v > 0) bricks.push(marble(key(r.hands), G.hand, y, r.hands, { from: `pitch:${r.hands.match}`, marble: { bad: r.hands.bad } }));
    if (r.left) return;
    const lanes = [0, 0, 0]; let line = 0;
    for (const m of r.items) {
      const held = r.hands && r.hands.id === m.id, waits = v > 1 && !held && m.try > 0 && m.due > f.t;
      const n = v === 3 ? lanes[m.match]++ : waits ? 0 : line++;
      if (held) { ghosts.push([slotX(G, f.limit, Math.min(n, f.limit - 1)), y + lane(m), m.match]); continue; }
      if (waits && v === 2) {
        const x = G.x1 - .55 - (m.try - 1) * (G.narrow ? 1.05 : 1.1), wy = y + (G.narrow ? .86 : .92);
        bricks.push(marble(key(m), x, wy, m, { from: `pitch:${m.match}`, marble: { small: true, bad: m.bad } })); rings.push([x, wy, Math.max(0, (m.due - f.t) / PAUSES[m.try - 1]), true]); continue;
      }
      const x = slotX(G, f.limit, Math.min(n, f.limit - 1));
      bricks.push(marble(key(m), x, y + lane(m), m, { from: `pitch:${m.match}`, marble: { bad: m.bad, waits } }));
      if (waits) rings.push([x, y + lane(m), Math.max(0, (m.due - f.t) / PAUSES[m.try - 1])]);
    }
    r.dead.slice(-2).forEach((m, i) => bricks.push(marble(key(m), G.x0 + .3 + i * .55, y + deadY(G, v), m, { marble: { dead: true, small: true } })));
  });
  f.floor.slice(-4).forEach((d) => {
    const ri = f.readers.findIndex((r) => r.id === d.r), i = f.floor.filter((x) => x.r === d.r).indexOf(d);
    bricks.push(marble(`c:${d.r}:${d.m.id}`, G.x0 - .1 + (i % 3) * .5, G.rows[ri] + (G.narrow ? .84 : .9), d.m, { from: `pitch:${d.m.match}`, marble: { lost: true, small: true } }));
  });
  return { size: [G.W, G.H], arc: false, quick: !!f.quick, bricks, labels, sends: f.sends, marks: f.marks, jolt: f.jolt, burst: f.burst, crash: f.crash, scene: { ...f, G, ghosts, rings } };
}
const deadY = (G, v) => (v === 3 ? (G.narrow ? 1.02 : 1.05) : G.narrow ? .86 : .92);

/* ---------- drawing ---------- */
export const stage = (canvas, o) => createStage(canvas, { ...o, under, over });

const chipsSeen = new WeakMap();
function under(api) {
  const { g, pad, X, Y, U, V, fs, view } = api, f = view.scene; if (!f) return; const G = f.G, v = f.version, k = pad.k;
  pitches(api, f); pipes(api, f);
  f.readers.forEach((r, i) => {
    const y = G.rows[i];
    if (v > 0 && !r.left) tube(api, f, r, y);
    if (v === 2 && !r.left) ledges(api, f, r, y);
    if (v > 1 && r.dead.length) {
      const dy = y + deadY(G, v), x = X(G.x0 + .02), w = U(1.15);
      g.fillStyle = 'rgba(120,40,30,.45)'; g.strokeStyle = rgba(FAIL, .8); g.lineWidth = 1.3; g.beginPath(); g.roundRect(x, Y(dy - .3), w, V(.6), 4); g.fill(); g.stroke();
      pad.words('dead', x + w + 5 * k, Y(dy) + fs * .32, 600, Math.max(10.6, fs * .9), '#F3D6CF');
    }
    reader(api, f, r, i);
  });
}

function pitches(api, f) {
  const { g, pad, X, Y, U, V, fs } = api, G = f.G, t = pad.calm ? 0 : pad.time;
  MATCHES.forEach((name, i) => {
    const x = X(G.pitch[0]), w = U(G.pitch[1] - G.pitch[0]), y = Y(G.rows[i] - .72), h = V(1.44), T = SET[i];
    const grass = g.createLinearGradient(0, y, 0, y + h); grass.addColorStop(0, '#1F5A45'); grass.addColorStop(1, '#174434');
    g.fillStyle = grass; g.beginPath(); g.roundRect(x, y, w, h, 6); g.fill(); g.lineWidth = 2; g.strokeStyle = rgba(T, .95); g.stroke();
    g.strokeStyle = 'rgba(236,246,240,.45)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x + w / 2, y + 3); g.lineTo(x + w / 2, y + h - 3); g.stroke(); g.beginPath(); g.arc(x + w / 2, y + h / 2, Math.min(w, h) * .18, 0, 7); g.stroke();
    for (const side of [0, 1]) { const gw = w * .11, gx = side ? x + w - gw - 2 : x + 2; g.strokeRect(gx, y + h * .3, gw, h * .4); }
    const goal = f.goal === i, bx = goal ? x + w - w * .08 : x + w * (.5 + .34 * Math.sin(t * .9 + i * 2.1)), by = goal ? y + h / 2 : y + h * (.5 + .3 * Math.sin(t * 1.7 + i));
    g.fillStyle = '#FFFFFF'; g.beginPath(); g.arc(bx, by, Math.max(2.5, h * .055), 0, 7); g.fill(); g.lineWidth = 1; g.strokeStyle = 'rgba(6,11,17,.6)'; g.stroke();
    const z = Math.max(12, Math.min(fs * 1.35, h * .36)); pad.plate(f.truth[i], x + w / 2, y + h * .25, z, goal ? YELLOW : 'rgba(9,15,22,.85)', goal ? INK : PAPER);
    if (!G.narrow) pad.words(name, x + w / 2, y + h - 7 * pad.k, 700, fs * .9, PAPER, 'center');
  });
}

/* the pipe that leads from the pitches to the tubes */
function pipes(api, f) {
  const { g, pad, X, Y, U, V, fs } = api, G = f.G, v = f.version, sx = X(G.split);
  const glass = (path, wd) => { g.lineCap = 'round'; g.lineJoin = 'round'; path(); g.lineWidth = wd; g.strokeStyle = 'rgba(90,126,160,.30)'; g.stroke(); path(); g.lineWidth = wd * .62; g.strokeStyle = '#0F1B27'; g.stroke(); g.lineCap = 'butt'; };
  const wd = Math.max(10, V(G.R * 1.6));
  MATCHES.forEach((_, i) => glass(() => { g.beginPath(); g.moveTo(X(G.pitch[1]), Y(G.rows[i])); g.bezierCurveTo(X(G.pitch[1] + .5), Y(G.rows[i]), X(G.pitch[1] + .2), Y(G.rows[1]), X(G.pitch[1] + .75), Y(G.rows[1])); g.lineTo(sx, Y(G.rows[1])); }, wd));
  f.readers.forEach((r, i) => {
    if (r.left) return;
    const end = v === 0 ? G.hand - .35 : G.x0;
    glass(() => { g.beginPath(); g.moveTo(sx, Y(G.rows[1])); g.bezierCurveTo(sx + U(.45), Y(G.rows[1]), X(G.x0) - U(.55), Y(G.rows[i]), X(G.x0), Y(G.rows[i])); g.lineTo(X(end), Y(G.rows[i])); }, wd);
  });
  const waits = f.sender?.waits || (v === 0 && f.sender?.calling && f.pipe.length);
  if (waits) pad.plate(G.narrow ? 'waits' : 'the sender waits', X(G.split - (G.narrow ? .45 : .9)), Y(G.rows[1] + (G.narrow ? .8 : .86)), fs, PINK, BLOOD);
}

function tube(api, f, r, y) {
  const { g, pad, X, Y, U, V, fs } = api, G = f.G, h = f.version === 3 ? LANE(G) * 2 + G.R * 2 + .12 : G.R * 2 + .2;
  const x = X(G.x0), w = U(G.x1 - G.x0), top = Y(y - h / 2), H = V(h), full = r.items.length >= f.limit;
  g.fillStyle = '#0D1722'; g.beginPath(); g.roundRect(x, top, w, H, Math.min(H / 2, 14)); g.fill();
  const shine = g.createLinearGradient(0, top, 0, top + H); shine.addColorStop(0, 'rgba(170,205,240,.22)'); shine.addColorStop(.3, 'rgba(170,205,240,.05)'); shine.addColorStop(1, 'rgba(170,205,240,.14)'); g.fillStyle = shine; g.fill();
  g.lineWidth = full ? 2.4 : 1.4; g.strokeStyle = full ? rgba(FAIL, .9) : 'rgba(160,198,232,.55)'; g.stroke();
  g.strokeStyle = 'rgba(160,198,232,.14)'; g.lineWidth = 1; g.beginPath(); for (let i = 1; i < f.limit; i++) { const px = X(G.x1 - step(G, f.limit) * i); g.moveTo(px, top + 4); g.lineTo(px, top + H - 4); } g.stroke();
  if (f.version === 3) for (const l of [-.5, .5]) { g.beginPath(); g.moveTo(x + 6, Y(y + l * LANE(G))); g.lineTo(x + w - 6, Y(y + l * LANE(G))); g.strokeStyle = 'rgba(160,198,232,.28)'; g.stroke(); }
  if (full && f.version < 3) pad.plate('full', X(G.x0 + .42), top - 1, Math.max(10.6, fs * .9), PINK, BLOOD);
}

/* v2: beside each tube, three steps for the pauses */
function ledges(api, f, r, y) {
  const { g, pad, X, Y, U, fs } = api, G = f.G, wy = y + (G.narrow ? .86 : .92);
  if (r.id !== 'paper' && !r.items.some((m) => m.try > 0 && m.due > f.t && r.hands?.id !== m.id)) return;
  PAUSES.forEach((p, i) => {
    if (G.narrow && r.dead.length && i === PAUSES.length - 1) return;   // on a phone the dead letters lie there
    const x = X(G.x1 - .55 - i * (G.narrow ? 1.05 : 1.1)), w = U(.8);
    g.strokeStyle = 'rgba(160,198,232,.55)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x - w / 2, Y(wy + G.R * .8)); g.lineTo(x + w / 2, Y(wy + G.R * .8)); g.stroke();
    pad.words(`${p} s`, x + w / 2 + 2 * pad.k, Y(wy) + fs * .36, 600, Math.max(10.6, fs * .9), SOFT, 'left');
  });
}

/* a phone, a newspaper, a board in a bar, each with the three scores that it shows */
function reader(api, f, r, i) {
  const { g, pad, X, Y, U, V, fs } = api, G = f.G, x = X(G.rx), y = Y(G.rows[i] - G.rh / 2), w = U(G.rw), h = V(G.rh), off = r.left || r.down;
  const paper = r.id === 'paper', bar = r.id === 'bar';
  g.save(); if (off) g.globalAlpha = .55;
  g.beginPath(); g.roundRect(x, y, w, h, bar ? 5 : paper ? 3 : Math.min(18, h * .16));
  g.fillStyle = paper ? '#2A333C' : bar ? '#3A2B1E' : '#1A2634'; g.fill(); g.lineWidth = bar ? 5 : 2; g.strokeStyle = paper ? 'rgba(220,228,235,.6)' : bar ? '#8A6238' : 'rgba(150,186,222,.6)'; g.stroke();
  if (paper) { g.strokeStyle = 'rgba(220,228,235,.45)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x + 8, y + h * .3); g.lineTo(x + w - 8, y + h * .3); g.moveTo(x + 8, y + h * .34); g.lineTo(x + w - 8, y + h * .34); g.stroke(); }
  if (!paper && !bar) { g.fillStyle = 'rgba(6,11,17,.8)'; g.beginPath(); g.roundRect(x + w / 2 - w * .1, y + 3, w * .2, 4, 2); g.fill(); }
  const tag = r.left ? 'closed' : r.hangs ? 'hangs' : r.down ? 'crashed' : r.fails ? 'fails once' : r.slow ? 'slow' : '';
  pad.words(G.narrow ? r.short : r.name, x + (G.narrow ? w / 2 : 10 * pad.k), y + (G.narrow ? Math.max(14, h * .17) : h * .24), 700, Math.max(11.2, fs * (G.narrow ? 1 : 1.05)), PAPER, G.narrow ? 'center' : 'left');
  chips(api, f, r, x, y, w, h);
  g.restore();
  if (tag) pad.plate(tag, G.narrow ? x + w / 2 : x + w - 8 * pad.k, G.narrow ? Math.max(y - V(.16), fs * .75) : y + h * .18, fs * .94, PINK, BLOOD, G.narrow ? .5 : 1);
}

function chips(api, f, r, x, y, w, h) {
  const { g, pad, fs, fit } = api, G = f.G;
  let seen = chipsSeen.get(pad); if (!seen) chipsSeen.set(pad, seen = new Map());
  r.shows.forEach((s, m) => {
    const cw = G.narrow ? w - 10 : (w - 26 * pad.k) / 3, ch = G.narrow ? (h - Math.max(18, h * .24) - 6) / 3 - 2 : h * .52;
    const cx = G.narrow ? x + 5 : x + 8 * pad.k + m * (cw + 5 * pad.k), cy = G.narrow ? y + Math.max(18, h * .24) + m * (ch + 2) : y + h * .4;
    const key = r.id + m, was = seen.get(key); if (!was || was.score !== s.score || was.wrong !== s.wrong) seen.set(key, { score: s.score, wrong: s.wrong, at: was && !pad.calm ? pad.time : -9 });
    const age = pad.time - seen.get(key).at, pop = age >= 0 && age < .45 ? Math.sin(Math.PI * age / .45) * 3 : 0;
    g.fillStyle = s.wrong ? '#B8402E' : 'rgba(9,15,22,.82)'; g.beginPath(); g.roundRect(cx - pop, cy - pop, cw + 2 * pop, ch + 2 * pop, 4); g.fill();
    g.lineWidth = s.wrong ? 2 : 1.4; g.strokeStyle = s.wrong ? '#FFB4A6' : rgba(SET[m], .9); g.stroke();
    g.fillStyle = rgba(SET[m]); g.fillRect(cx - pop + 2, cy + 3, 4, ch - 6);
    const z = Math.max(11.4, Math.min(ch * (G.narrow ? .82 : .46), 24 * pad.k));
    pad.words(s.score, cx + cw / 2 + 3, cy + ch / 2 + z * .36, 700, z, '#FFFFFF', 'center');
  });
}

function over(api) {
  const { g, pad, X, Y, U, V, fs, view } = api, f = view.scene; if (!f) return; const G = f.G;
  const radius = (small) => Math.max(8, Math.min(U(G.R), V(G.R) * 1.15) * (small ? .8 : 1));
  /* the place of a goal that is being worked on stays taken */
  for (const [x, y, m] of f.ghosts) { g.setLineDash([3, 4]); g.lineWidth = 1.5; g.strokeStyle = rgba(SET[m], .75); g.beginPath(); g.arc(X(x), Y(y), radius(false) * .9, 0, 7); g.stroke(); g.setLineDash([]); }
  for (const [x, y, left, small] of f.rings) { const R = radius(small) + 3.5; g.lineWidth = 3; g.strokeStyle = 'rgba(6,11,17,.8)'; g.beginPath(); g.arc(X(x), Y(y), R, 0, 7); g.stroke(); g.strokeStyle = PAPER; g.beginPath(); g.arc(X(x), Y(y), R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, left)); g.stroke(); }
  for (const o of pad.all('b')) {
    const m = o.it.marble; if (!m || o.now.a < .02) continue;
    const x = X(o.now.x + .005), y = Y(o.now.y + .005), R = radius(m.small), T = m.lost ? [122, 132, 142] : m.dead ? [235, 150, 135] : SET[m.match];
    g.save(); g.globalAlpha = o.now.a * (o.now.dim ? .6 : 1);
    g.fillStyle = 'rgba(3,7,11,.45)'; g.beginPath(); g.ellipse(x + 2, y + R * .86, R * .9, R * .3, 0, 0, 7); g.fill();
    const ball = g.createRadialGradient(x - R * .35, y - R * .4, R * .12, x, y, R);
    ball.addColorStop(0, rgba(blend(T, [255, 255, 255], .75))); ball.addColorStop(.55, rgba(blend(T, [255, 255, 255], .28))); ball.addColorStop(1, rgba(blend(T, [8, 16, 26], .22)));
    g.fillStyle = ball; g.beginPath(); g.arc(x, y, R, 0, 7); g.fill(); g.lineWidth = 1.2; g.strokeStyle = 'rgba(6,11,17,.75)'; g.stroke();
    if (m.bad) { g.lineWidth = 2.2; g.strokeStyle = rgba(FAIL); g.setLineDash([4, 3]); g.beginPath(); g.arc(x, y, R + 2.5, 0, 7); g.stroke(); g.setLineDash([]); }
    const z = Math.max(10.6, R * (m.small ? .82 : .86)); if (R >= 9) { g.font = `800 ${z}px ${FONT}`; g.textAlign = 'center'; g.fillStyle = INK; g.fillText(m.text, x, y + z * .36); }
    if (m.lost) pad.cross(x + R * .75, y - R * .75, Math.max(5, R * .4));
    g.restore();
    if (o.it.press !== undefined) pad.hit(o.it.press, x - R, y - R, 2 * R, 2 * R);
  }
  /* a reader can be pressed while it works */
  if (f.press) f.readers.forEach((r, i) => { if (!r.hands || r.left || r.down) return; const bx = X(G.rx), by = Y(G.rows[i] - G.rh / 2), bw = U(G.rw), bh = V(G.rh); pad.hit(`reader:${i}`, bx, by, bw, bh); if (pad.hot === `reader:${i}`) { g.lineWidth = 2.4; g.strokeStyle = YELLOW; g.beginPath(); g.roundRect(bx - 3, by - 3, bw + 6, bh + 6, 8); g.stroke(); } });
}
