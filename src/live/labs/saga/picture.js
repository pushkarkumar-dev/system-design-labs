/* The picture of this lab. story.js and live.js have a small saga (saga.js), and scene() says where everything stands.
   Drawn only here: the rail of the coordinator with the one wagon that carries the order and turns round, its plug, three
   counters with a shelf, a card and a van, the keys in their slots, and the open place in the log.
   The board moves what has a new place: lamps, money, the parcel, the lines of the log, the three numbers of what is true. */
import { createStage as board, tone } from '../../board.js';
import { EASE, FAIL, INK, PAPER, YELLOW, blend, clamp, lerp, rgba } from '../../ink.js';
import { PRICE, STEPS, past, taken } from './saga.js';

const NAMES = { stock: 'Stock', card: 'Card', parcel: 'Parcel' }, TONES = { stock: 0, card: 2, parcel: 1 }, BOX = [222, 178, 128], MONEY = 2;
/* where things stand, on a laptop and on a phone. x: the middle of the three counters, stops: where the wagon halts */
const WIDE = { size: [14, 6.45], x: [4.15, 7.55, 10.95], wide: 3.05, stops: [1.45, 4.15, 7.55, 10.95, 11.95], rail: .98, wagon: [1.75, .62], log: [2.5, 1.42, 1.4, .5], roof: 2.2, desk: 2.72, foot: 4.8, truth: [5.18, 2.3, 1.12], lamp: [.62, .46], plug: [13.72, .5] };
const PHONE = { size: [8, 6.05], x: [1.36, 4, 6.64], wide: 2.48, stops: [.62, 1.36, 4, 6.64, 7.2], rail: .72, wagon: [1.12, .52], log: [.08, .98, 1.04, .5], roof: 1.74, desk: 2.22, foot: 4.5, truth: [4.78, 2.3, 1.14], lamp: [.6, .46], plug: [7.82, .3] };
const WORD = { begin: 'start', done: null, failed: null, undone: null, stuck: null, end: 'end' };

/* the lines of the order that is being worked on, as the log (or in v0 the memory) has them */
const linesOf = (world) => (world.version === 0 ? world.memory : world.disk).map((l) => ({ what: l.what, step: l.step ?? '', state: l.state ?? '' }));

/* world: the saga as it is right now (it is copied: the world goes on). x: what this moment adds
   { pos 0..4, dir 1 | -1, over: the order has ended, sends, after: ms before things move, focus: a shop, line: the new line,
     gap: show the open place in the log, shut: a shop that does not answer, ben: [words, tone], wait: beats, twin: a shop, note: [shop, words], live } */
export function scene(world, x = {}) {
  const v = world.version, order = world.disk.findLast?.((l) => l.what === 'begin')?.order ?? 'order-1', s = {
    v, dead: !world.alive, held: taken(world.shops.stock), paid: taken(world.shops.card), sent: taken(world.shops.parcel), lines: linesOf(world),
    keys: STEPS.map((n) => { const key = [...world.shops[n].keys.keys()].at(-1); return key === undefined ? null : { key, cancelled: !world.shops[n].keys.get(key) }; }),
    failed: v > 0 ? past(world.disk, order).failed : world.memory.find((l) => l.what === 'failed')?.step ?? '',
  };
  const { over = false, pos = 0, dir = 1 } = x;
  return (room) => {
    const n = room.narrow, L = n ? PHONE : WIDE, [lw, lh] = L.lamp, bricks = [], marks = [], labels = [], boxes = [], sends = [], [sx, cx, px] = L.x;
    /* three lamps on the shelf. One that is held comes down to the counter */
    for (let i = 0; i < 3; i++) { const held = i >= 3 - s.held, k = held ? s.held - (3 - i) : 0; bricks.push({ k: `lamp${i}`, at: held ? [sx - lw * (s.held > 2 ? 1.6 : s.held > 1 ? 1.1 : .5) + k * lw * 1.12, L.desk + 1.14] : [sx - lw * 1.72 + i * lw * 1.2, L.desk + .26], size: [lw, lh], tone: 0, solid: true, ms: 520 }); }
    /* the card of Ben, and the money that the card shop has taken */
    const cw = n ? 1.16 : 1.36, face = [cx - L.wide / 2 + .08, L.desk + .26, cw, n ? 1.06 : .92];
    bricks.push({ k: 'face', at: [face[0], face[1]], size: [face[2], face[3]] });
    for (let i = 0; i < Math.round(s.paid / PRICE); i++) bricks.push({ k: `note${i}`, at: [cx + L.wide / 2 - (n ? 1.02 : 1.2), L.desk + .3 + i * .55], size: [n ? .9 : 1, .48], text: String(PRICE), tone: s.paid > PRICE && i ? 'fail' : MONEY, solid: true, from: 'face', ms: 560 });
    /* the parcel slides from the top of the ramp into the van */
    const van = [px + (n ? .06 : .22), L.desk + .62, n ? 1.08 : 1.2, .84];
    bricks.push({ k: 'ramp', at: [px - L.wide / 2 + .2, L.desk + .3], size: [.01, .01] });
    for (let i = 0; i < s.sent; i++) bricks.push({ k: `box${i}`, at: [van[0] + .08 + i * .12, van[1] + .1 - i * .34], size: [n ? .66 : .7, .52], tone: BOX, solid: true, from: 'ramp', ms: 720 });
    /* the log: glass in the memory of v0, stone on the disk */
    const [lx, slot, , tall] = L.log, ly = L.log[2];
    s.lines.slice(0, 8).forEach((l, i) => {
      const word = WORD[l.what] ?? (l.what === 'end' ? 'end' : l.step);
      bricks.push({ k: `line${i}`, at: [lx + slot * i + .04, ly], size: [slot - .08, tall], text: word, short: word === 'parcel' ? 'van' : word, tone: l.what === 'begin' || l.what === 'end' ? 'plain' : TONES[l.step], solid: v > 0, hurt: l.what === 'failed' || l.what === 'stuck' || l.state === 'needs a person', focus: x.line === i, sign: l.what });
    });
    /* what is really true. Red when somebody is hurt */
    const badPaid = s.paid > PRICE || (over && s.paid > 0 && !s.sent), badHeld = s.held > 1 || (over && s.held > 0 && !s.sent), badSent = s.sent > 1 || (over && s.sent > 0 && !s.paid);
    [[sx, s.held, badHeld], [cx, s.paid, badPaid], [px, s.sent, badSent]].forEach(([at, value, bad], i) => {
      bricks.push({ k: `true${i}`, at: [at - L.truth[1] / 2, L.truth[0]], size: [L.truth[1], L.truth[2]], solid: true, hurt: bad, tone: bad ? 'fail' : 'back' });
      labels.push({ k: `sum${i}`, at: [at, L.truth[0]], value, show: () => '' });
    });
    /* the keys that each shop knows. A second one with the same name lands on a slot that is taken */
    if (v >= 2) STEPS.forEach((name, i) => {
      const k = s.keys[i]; if (!k) return; const at = L.x[i], w = n ? 1.66 : 1.9, short = k.key.replace(/^order-/, '');
      bricks.push({ k: `key-${name}`, at: [at - w / 2, L.foot - .5], size: [w, .4], text: `\u2002\u2002\u2002${k.cancelled ? 'blocked' : short}`, tone: TONES[name], solid: !k.cancelled, hurt: k.cancelled, enter: 'drop', sign: 'key' });
      if (x.twin === name) bricks.push({ k: `twin-${name}`, at: [at - w / 2 + .3, L.foot - .92], size: [w, .4], text: `\u2002\u2002\u2002${short}`, tone: 'gold', enter: 'drop', sign: 'key' });
    });
    /* the lights between the wagon and a counter */
    for (const q of x.sends ?? []) {
      const i = STEPS.indexOf(q.shop), at = L.x[i], top = [at + (q.up ? .34 : -.34), L.rail + .02], low = [at + (q.up ? .34 : -.34), L.desk + .2];
      if (q.lost && !q.up && x.shut === q.shop) low[1] = top[1] + (L.desk + .4 - top[1]) / .55;   /* a call that is lost ends after 55% of its way: at the shutter */
      if (q.refund) sends.push({ ...q, from: [cx + L.wide / 2 - .7, L.desk + .5], to: [face[0] + face[2] / 2, face[1] + .4], text: String(PRICE), tone: 'back' }); else sends.push({ ...q, from: q.up ? low : top, to: q.up ? top : low });
    }
    if (!n) boxes.push({ k: 'ben', at: [1.08, 4.3], kind: 'person', name: 'Ben', sub: 'wants a lamp', keep: true, tag: x.ben, room: 2.2, size: 1.05 });
    if (x.note) marks.push({ k: 'note', to: [L.x[STEPS.indexOf(x.note[0])], L.desk + .74], side: 'bottom', text: x.note[1], tone: 'plain' });
    if (!n) labels.push({ k: 'logname', at: [lx - .18, ly + tall * .72], text: v === 0 ? 'memory' : 'log on disk', align: 'right', size: .95, tone: [160, 180, 200], weight: 600 });
    labels.push({ k: 'wagon', at: [L.stops[pos], L.rail], value: dir, show: () => '' }, { k: 'balance', at: [face[0], face[1]], value: 100 - s.paid, show: () => '' }, ...STEPS.map((name, i) => ({ k: `shut-${name}`, at: [L.x[i], L.desk], value: x.shut === name ? 1 : 0, show: () => '' })));
    return {
      size: L.size, quick: x.live, bricks, boxes, marks, labels, sends, crash: x.crash, jolt: x.jolt, arc: false, after: x.after ?? 0,
      rail: { dead: s.dead, pos, v, wait: x.wait ?? 0, order: x.load ?? (n ? 'Ben' : 'Ben: lamp'), focus: x.focus, gap: x.gap ? s.lines.length : null, narrow: n, keys: v >= 2, press: x.press, L, face, van },
    };
  };
}

/* ---------- the pieces that are drawn only here ---------- */
const rounded = (g, x, y, w, h, r, fill, stroke, wd = 1) => { g.beginPath(); g.roundRect(x, y, w, h, r); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = wd; g.stroke(); } };

/* a counter of a shop: a desk under a striped awning with its name */
function counter(api, c, name, i) {
  const { g, X, Y, U, V, words, pad, fs } = api, L = c.L, x = X(L.x[i] - L.wide / 2), w = U(L.wide), roof = Y(L.roof), desk = Y(L.desk), foot = Y(L.foot), T = tone(TONES[name]), k = pad.k, focus = c.focus === name;
  rounded(g, x + 3 * k, desk - 4, w - 6 * k, foot - desk + 4, 7 * k, 'rgba(8,15,23,.82)', focus ? YELLOW : rgba(T, .3), focus ? 2.6 * k : 1.2);
  g.fillStyle = rgba(T, .5); g.fillRect(x + 3 * k, foot - 3 * k, w - 6 * k, 3 * k);
  const n = c.narrow ? 6 : 8, part = w / n, h = desk - roof - 5 * k;
  for (let j = 0; j < n; j++) { const col = rgba(blend(T, [12, 22, 34], j % 2 ? .72 : .52)); g.fillStyle = col; g.fillRect(x + part * j, roof, part + .5, h); g.beginPath(); g.ellipse(x + part * (j + .5), roof + h, part / 2, 5 * k, 0, 0, Math.PI); g.fill(); }
  g.fillStyle = rgba(T, .9); g.fillRect(x, roof - 2, w, 3);
  if (focus) rounded(g, x - 1, roof - 3, w + 2, h + 4, 3, null, YELLOW, 2.6 * k);
  const z = clamp(fs * 1.08, 11.5, 18 * k); pad.font(700, z); const tw = g.measureText(NAMES[name]).width; rounded(g, x + w / 2 - tw / 2 - 8, roof + h / 2 - z * .78, tw + 16, z * 1.52, 4, 'rgba(8,15,23,.88)'); words(NAMES[name], x + w / 2, roof + h / 2 + z * .34, 700, z, PAPER, 'center');
}
/* what stands in each counter before anything comes: the shelf, the till, the ramp with the van */
function inside(api, c) {
  const { g, X, Y, U, V, pad, words, fs } = api, L = c.L, k = pad.k, [sx, cx, px] = L.x, [lw, lh] = L.lamp, dash = (x, y, w, h) => { g.setLineDash([4 * k, 4 * k]); rounded(g, x, y, w, h, 3, null, 'rgba(160,190,220,.34)', 1.2); g.setLineDash([]); };
  const shelf = Y(L.desk + .26 + lh) + 1; g.fillStyle = '#5D7388'; g.fillRect(X(sx - lw * 1.86), shelf, U(lw * 3.68), 3.5 * k); for (let i = 0; i < 3; i++) dash(X(sx - lw * 1.72 + i * lw * 1.2), Y(L.desk + .26), U(lw), V(lh));
  dash(X(sx - lw * .6), Y(L.desk + 1.14), U(lw * 1.2), V(lh));
  dash(X(cx + L.wide / 2 - (c.narrow ? 1.02 : 1.2)), Y(L.desk + .3), U(c.narrow ? .9 : 1), V(.48));
  /* the ramp and the van */
  const [vx, vy, vw, vh] = c.van, a = [X(px - L.wide / 2 + .16), Y(L.desk + .66)], b = [X(vx), Y(vy + vh - .1)];
  g.lineCap = 'round'; g.strokeStyle = '#5D7388'; g.lineWidth = 3.5 * k; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); g.lineCap = 'butt';
  g.fillStyle = '#91A8BF'; for (let j = 1; j < 6; j++) { g.beginPath(); g.arc(lerp(a[0], b[0], j / 6), lerp(a[1], b[1], j / 6), 2.4 * k, 0, 7); g.fill(); }
  const x = X(vx), y = Y(vy), w = U(vw), h = V(vh);
  rounded(g, x, y, w * .7, h, 4 * k, 'rgba(70,92,114,.75)', 'rgba(190,212,232,.55)', 1.2); rounded(g, x + w * .72, y + h * .32, w * .27, h * .68, 4 * k, 'rgba(96,120,144,.9)', 'rgba(190,212,232,.55)', 1.2); rounded(g, x + w * .76, y + h * .4, w * .18, h * .24, 2, 'rgba(150,200,245,.55)');
  for (const q of [.16, .84]) { g.beginPath(); g.arc(x + w * q, y + h + 2 * k, 6 * k, 0, 7); g.fillStyle = '#0B131C'; g.fill(); g.strokeStyle = '#8FA6BC'; g.lineWidth = 2 * k; g.stroke(); }
  /* a place for the key that the shop will keep */
  if (c.keys) for (const at of L.x) { const wd = c.narrow ? 1.66 : 1.9; dash(X(at - wd / 2), Y(L.foot - .5), U(wd), V(.4)); }
}
/* the rail of the coordinator, and its plug at the end */
function rail(api, c, mem) {
  const { g, X, Y, U, pad } = api, L = c.L, k = pad.k, y = Y(L.rail), from = X(.06), to = X(L.plug[0] - .34), on = !c.dead;
  g.strokeStyle = on ? 'rgba(140,170,200,.34)' : 'rgba(110,125,140,.2)'; g.lineWidth = 3 * k; for (let x = from + 6 * k; x < to; x += 17 * k) { g.beginPath(); g.moveTo(x, y + 1); g.lineTo(x - 3 * k, y + 8 * k); g.stroke(); }
  g.strokeStyle = 'rgba(5,10,15,.9)'; g.lineWidth = 6 * k; g.beginPath(); g.moveTo(from, y); g.lineTo(to, y); g.stroke();
  g.strokeStyle = on ? '#9FBAD4' : '#4A5663'; g.lineWidth = 2.6 * k; if (!on) g.setLineDash([9 * k, 7 * k]); g.beginPath(); g.moveTo(from, y); g.lineTo(to, y); g.stroke(); g.setLineDash([]);
  if (on) for (const q of L.x) { g.fillStyle = '#9FBAD4'; g.fillRect(X(q) - 1.5, y - 7 * k, 3, 7 * k); }
  /* the plug: in the socket, or hanging beside it */
  const px = X(L.plug[0]), py = Y(L.plug[1]), s = c.narrow ? .72 : 1, r = 11 * k * s;
  rounded(g, px - r * .3, py - r * 1.25, r * 1.5, r * 2.5, 4 * k, '#22303F', '#8FA6BC', 1.3); g.fillStyle = '#05090E'; for (const d of [-.45, .45]) g.fillRect(px - r * .02, py + r * d - 2 * k, r * .55, 4 * k * s);
  const out = c.dead ? 1 : 0, ox = px - r * 1.55 - out * r * 1.2, oy = py + out * r * 1.5;
  g.strokeStyle = on ? '#9FBAD4' : '#55616E'; g.lineWidth = 2.4 * k; g.beginPath(); g.moveTo(to, y); g.quadraticCurveTo(ox - r * 2, oy + r * 1.3, ox, oy); g.stroke();
  rounded(g, ox, oy - r * .85, r * 1.1, r * 1.7, 3 * k, c.dead ? '#F3D6CF' : '#DCE6EF', INK, 1); g.fillStyle = '#DCE6EF'; for (const d of [-.45, .45]) g.fillRect(ox + r * 1.1, oy + r * d - 1.5 * k, r * .5, 3 * k * s);
  if (c.press !== undefined) pad.hit('plug', px - r * 4, py - r * 2, r * 5.6, r * 4);
}
/* the one wagon: the order. It faces the way it is going, forward in blue, back in red */
function wagon(api, c, mem) {
  const { g, X, Y, U, V, pad, words, fs, view } = api, o = pad.get('c', 'wagon'); if (!o) return;
  const L = c.L, k = pad.k, x = X(o.now.x), y = Y(o.now.y), w = U(L.wagon[0]), h = V(L.wagon[1]), turn = clamp(o.now.value, -1, 1), back = turn < 0, T = back ? FAIL : [132, 190, 255];
  const rect = { x: x - w / 2, y: y - h - 7 * k, w, h };
  if (c.dead) {
    if (mem.dead === false && !pad.calm) { pad.shatter(rect.x, rect.y, w, h, y + 6); pad.jolt(1); } mem.dead = true;
    const z = clamp(fs, 11, 16 * k); pad.plate(c.narrow ? 'off' : 'no power', x, y - h * .6, z, '#F3D6CF', '#51150A'); return;
  }
  mem.dead = false;
  const squash = Math.max(.14, Math.abs(turn));
  g.save(); g.translate(x, rect.y + h / 2); g.scale(squash, 1); g.translate(-x, -(rect.y + h / 2));
  const way = back ? -1 : 1, nose = x + way * w / 2;
  g.fillStyle = 'rgba(3,7,11,.5)'; g.beginPath(); g.ellipse(x, y + 1, w * .56, 5 * k, 0, 0, 7); g.fill();
  g.beginPath(); g.moveTo(x - way * w / 2, rect.y); g.lineTo(nose - way * h * .36, rect.y); g.lineTo(nose + way * h * .06, rect.y + h * .55); g.lineTo(nose - way * h * .1, rect.y + h); g.lineTo(x - way * w / 2, rect.y + h); g.closePath();
  const body = g.createLinearGradient(0, rect.y, 0, rect.y + h); body.addColorStop(0, rgba(blend(T, [255, 255, 255], .45))); body.addColorStop(1, rgba(blend(T, [30, 50, 80], .12))); g.fillStyle = body; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.3; g.stroke();
  for (const q of [-.3, .28]) { const wx = x + q * w, wy = y - 6 * k, a = x / (7 * k); g.beginPath(); g.arc(wx, wy, 6.5 * k, 0, 7); g.fillStyle = '#0C151F'; g.fill(); g.strokeStyle = '#D6E2EE'; g.lineWidth = 1.8 * k; g.stroke(); g.beginPath(); g.moveTo(wx - Math.cos(a) * 4 * k, wy - Math.sin(a) * 4 * k); g.lineTo(wx + Math.cos(a) * 4 * k, wy + Math.sin(a) * 4 * k); g.stroke(); }
  g.restore();
  if (squash > .7) {
    const z = clamp(fs * 1.05, 11, 16 * k), mid = x - way * h * .14; pad.font(700, z); const tw = g.measureText(c.order).width; g.fillStyle = INK; g.textAlign = 'center'; g.fillText(c.order, mid, rect.y + h * .5 + z * .24);
    /* which way it is going */
    const ax = nose + way * 9 * k; if (!c.narrow) { g.strokeStyle = rgba(T); g.lineWidth = 3 * k; g.lineCap = 'round'; g.lineJoin = 'round'; for (let j = 0; j < 2; j++) { g.beginPath(); g.moveTo(ax + way * j * 8 * k, rect.y + h * .2); g.lineTo(ax + way * (j * 8 + 6) * k, rect.y + h * .5); g.lineTo(ax + way * j * 8 * k, rect.y + h * .8); g.stroke(); } g.lineCap = 'butt'; }
  }
  /* behind the wagon, where it has come from */
  if (c.wait) { const z = clamp(fs * .94, 11, 14 * k), t = `waits ${c.wait}`; pad.font(700, z); pad.plate(t, x - way * (w / 2 + g.measureText(t).width / 2 + z), rect.y + h / 2, z, '#E9EEF3', INK); }
}
/* what is really true, in big numbers. They count only after the light has arrived, so they are drawn from a value that waits */
const SAYS = [['held', 'held twice', 'held for nobody', 1], ['paid', 'paid twice', 'paid, not sent', PRICE], ['sent', 'sent twice', 'sent, not paid', 1]];
function truth(api) {
  const { pad, words, fs, g } = api;
  SAYS.forEach(([plain, twice, lonely, one], i) => {
    const o = pad.get('b', `true${i}`), r = api.where(`true${i}`), n = pad.get('c', `sum${i}`); if (!o || !r || !n) return;
    const value = Math.round(n.now.value), sub = value > one ? twice : o.now.hurt > .5 ? lonely : plain, z = clamp(r.h * .4, 14, 30 * pad.k), small = clamp(fs, 11, 15 * pad.k);
    g.fillStyle = INK; g.textAlign = 'center'; pad.font(700, z); g.fillText(String(value), r.x + r.w / 2 - 3, r.y + r.h * .5); pad.font(600, small); g.fillText(sub, r.x + r.w / 2 - 3, r.y + r.h * .5 + small * 1.25);
  });
}
/* small signs: on a line of the log (done, said no, taken back, stuck) and on a key */
function signs(api) {
  const { g, pad } = api, k = pad.k;
  for (const o of pad.all('b')) {
    const sign = o.it.sign; if (!sign || o.gone) continue; const r = api.where(o.key); if (!r || r.w < 9) continue; g.globalAlpha = o.now.a;
    if (sign === 'key') { const h = r.h * .2, x = r.x + r.w * .1 + h, y = r.y + r.h * .58; g.strokeStyle = INK; g.lineWidth = Math.max(1.5, r.h * .1); g.beginPath(); g.arc(x, y, h, 0, 7); g.moveTo(x + h, y); g.lineTo(x + h * 3.4, y); g.moveTo(x + h * 2.5, y); g.lineTo(x + h * 2.5, y + h * 1.1); g.moveTo(x + h * 3.4, y); g.lineTo(x + h * 3.4, y + h * 1.3); g.stroke(); if (o.it.tone === 'gold') { g.strokeStyle = YELLOW; g.lineWidth = 2.4 * k; g.strokeRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2); } g.globalAlpha = 1; continue; }
    if (sign === 'begin' || sign === 'end') { g.globalAlpha = 1; continue; }
    const R = clamp(7 * k, 5.5, 12), x = r.x + r.w - R * .5, y = r.y + R * .1;
    if (sign === 'done') pad.check(x, y, R); else if (sign === 'failed') pad.cross(x, y, R); else {
      g.fillStyle = sign === 'stuck' ? '#F3D6CF' : PAPER; g.beginPath(); g.arc(x, y, R, 0, 7); g.fill(); g.strokeStyle = sign === 'stuck' ? '#51150A' : INK; g.lineWidth = R * .26; g.lineCap = 'round';
      if (sign === 'stuck') { g.beginPath(); g.moveTo(x, y - R * .5); g.lineTo(x, y + R * .08); g.moveTo(x, y + R * .46); g.lineTo(x, y + R * .5); g.stroke(); } else { g.beginPath(); g.arc(x, y + R * .06, R * .46, -Math.PI * .9, Math.PI * .75); g.stroke(); g.beginPath(); g.moveTo(x - R * .72, y - R * .52); g.lineTo(x - R * .44, y - R * .1); g.lineTo(x - R * .02, y - R * .38); g.stroke(); }
      g.lineCap = 'butt';
    }
    g.globalAlpha = 1;
  }
}
/* lamps in their crates, the card of Ben with what is left on it, the tape on the parcel */
function goods(api, c) {
  const { g, pad, words, fs, X, Y, U, V } = api, k = pad.k;
  for (const o of pad.all('b')) {
    const lamp = o.key.startsWith('lamp'), box = o.key.startsWith('box'); if ((!lamp && !box) || o.gone) continue; const r = api.where(o.key); if (!r || r.w < 9) continue; g.globalAlpha = o.now.a;
    const d = clamp(Math.min(r.w, r.h) * .15, 1.5, 8 * k), w = r.w - d, h = r.h - d / 1.74, x = r.x, y = r.y + d / 1.74, cx = x + w / 2;
    if (lamp) {
      g.fillStyle = INK; g.beginPath(); g.moveTo(cx - w * .13, y + h * .16); g.lineTo(cx + w * .13, y + h * .16); g.lineTo(cx + w * .24, y + h * .52); g.lineTo(cx - w * .24, y + h * .52); g.closePath(); g.fill();
      g.fillRect(cx - w * .03, y + h * .5, w * .06, h * .26); g.fillRect(cx - w * .16, y + h * .74, w * .32, h * .09); g.fillStyle = '#FFE9A8'; g.fillRect(cx - w * .16, y + h * .52, w * .32, h * .06);
    } else { g.fillStyle = 'rgba(120,82,44,.75)'; g.fillRect(cx - w * .08, y, w * .16, h); g.fillStyle = 'rgba(120,82,44,.5)'; g.fillRect(x, y + h * .4, w, h * .12); }
    g.globalAlpha = 1;
  }
  const r = api.where('face'); if (!r) return; const balance = Math.round(pad.get('c', 'balance')?.now.value ?? 100), { x, y, w, h } = r, low = balance < 100 - PRICE;
  const card = g.createLinearGradient(x, y, x + w, y + h); card.addColorStop(0, '#2F6E62'); card.addColorStop(1, '#173B45'); rounded(g, x, y, w, h, 7 * k, card, low ? rgba(FAIL) : 'rgba(215,240,230,.75)', low ? 2.4 * k : 1.3);
  const z = clamp(fs * .96, 11, 15 * k), big = clamp(h * .36, 13, 30 * k);
  words(c.narrow ? 'Ben' : 'Ben\'s card', x + 8 * k, y + z * 1.25, 700, z, PAPER);
  const foot = y + h - (c.narrow ? 5 : 9) * k; /* on a small phone the number stays clear of the name */
  words(String(balance), x + w - (c.narrow ? 6 : 8) * k, foot, 700, big, low ? '#FFC2B6' : PAPER, 'right');
  rounded(g, x + 8 * k, foot - big * .62, w * .17, big * .58, 3, '#D9C27A');
}

/* a shop that does not answer: its shutter is down, and nobody can see what is behind it */
function shutters(api, c) {
  const { g, X, Y, U, V, pad, fs } = api, L = c.L, k = pad.k, top = Y(L.desk) - 1, full = Y(L.foot) - 3 * k - top;
  STEPS.forEach((name, i) => {
    const down = clamp(pad.get('c', `shut-${name}`)?.now.value ?? 0, 0, 1); if (down < .02) return;
    const x = X(L.x[i] - L.wide / 2) + 5 * k, w = U(L.wide) - 10 * k, h = full * down, T = tone(TONES[name]), slat = full / 9;
    g.save(); g.beginPath(); g.rect(x, top, w, h); g.clip();
    for (let j = 0; j < 9; j++) { const y = top + h - full + slat * j, face = g.createLinearGradient(0, y, 0, y + slat); face.addColorStop(0, rgba(blend(T, [96, 112, 128], .72))); face.addColorStop(.8, rgba(blend(T, [44, 56, 70], .8))); face.addColorStop(1, '#0B131C'); g.fillStyle = face; g.fillRect(x, y, w, slat + .5); }
    g.fillStyle = '#C9D6E2'; g.fillRect(x + w / 2 - 13 * k, top + h - 6 * k, 26 * k, 3 * k); g.restore();
    if (down > .9) pad.plate('closed', x + w / 2, top + full * .5, clamp(fs * 1.1, 12, 18 * k), '#F3D6CF', '#51150A');
  });
}

/* ---------- the stage: the board, and what is drawn under and over it ---------- */
export function createStage(canvas, o) {
  const mem = {};
  /* a new picture: first the wagon and the light, then what the shop does, then the line. Cause before effect. And a new
     line of the log falls the last bit into its place */
  function pace(pad, view) {
    if (view === mem.view) return; mem.view = view; const wait = view.quick ? 0 : view.after;
    for (const q of pad.all('b')) if (q.key.startsWith('line') && !q.gone && q.tw.a && q.now.a === 0 && !pad.calm) { q.now.y = q.to.y - .34; q.tw.y = { a: q.now.y, b: q.to.y, t: Math.min(0, q.tw.a.t), ms: 300, ease: EASE.fall }; }
    if (wait) for (const type of ['b', 'm', 'k', 'c']) for (const q of pad.all(type)) if (!q.gone && q.key !== 'wagon' && !q.key.startsWith('shut')) for (const f in q.tw) { const t = q.tw[f]; if (f === 'focus') continue; q.now[f] = f === 'up' || f === 'flash' ? 0 : t.a; t.t = Math.min(0, t.t) - wait; }
  }
  return board(canvas, {
    ...o,
    under(api) {
      const { pad, view } = api, c = view.rail; if (!c) return; pace(pad, view);
      STEPS.forEach((name, i) => counter(api, c, name, i)); inside(api, c); rail(api, c, mem);
      /* the places of the log, and the one that is still open */
      const { g, X, Y, U, V } = api, [lx, slot, ly, tall] = c.L.log;
      for (let i = 0; i < 7; i++) rounded(g, X(lx + slot * i + .08), Y(ly), U(slot - .16), V(tall), 4, 'rgba(120,150,180,.07)', 'rgba(130,160,190,.16)', 1);
      if (c.gap !== null) { const x = X(lx + slot * c.gap + .04), y = Y(ly), w = U(slot - .08), h = V(tall); g.setLineDash([5 * pad.k, 4 * pad.k]); rounded(g, x, y, w, h, 4, rgba(FAIL, .16), rgba(FAIL, 1), 2 * pad.k); g.setLineDash([]); api.words('?', x + w / 2, y + h / 2 + clamp(h * .24, 4, 8), 700, clamp(h * .66, 12, 20), '#FFC2B6', 'center'); }
    },
    over(api) {
      const c = api.view.rail; if (!c) return;
      goods(api, c); truth(api); signs(api); shutters(api, c); wagon(api, c, mem);
    },
  });
}
