/* What is drawn for this lab alone: three glass tubes, one for each server, with the requests inside them on top of each
   other; the pointer of the balancer that swings to one of them; the fuse beside each tube; the jar of coins.
   scene(state) turns the small plain state of the story and of the traffic into a picture for the board. The requests are
   the board's bricks, so they move by themselves. The pointer and the coins travel as beams parked far outside, which
   under() and over() read. */
import { createStage as board } from '../../board.js';
import { BLOOD, FAIL, GOLD, PAPER, PINK, SHADE, SOFT, YELLOW, clamp, rgba } from '../../ink.js';

const FAR = 1e4, NAMES = ['A', 'B', 'C'];
const WIDE = { size: [14, 7], x: [5.5, 8.9, 12.3], top: 2.05, foot: 5.75, w: 1.8, slots: 16, hub: [8.9, .7, 2.6, .66], vis: [1.25, 2.9], jar: [1.3, 4.55, 1.3, 1.55], name: 6.4, fuse: .42 };
const PHONE = { size: [8, 6], x: [2.35, 4.55, 6.75], top: 1.7, foot: 4.95, w: 1.4, slots: 14, hub: [4.55, .66, 2.3, .56], vis: [.68, 1.85], jar: [.68, 3.45, .95, 1.4], name: 5.45, fuse: .26 };
export const plan = (narrow) => (narrow ? PHONE : WIDE);

/* the picture of a request: where it stands and how it looks */
const LOOKS = { first: { tone: 'ask' }, second: { tone: 1 }, left: { tone: [146, 154, 164], heat: .55 }, test: { tone: 2, focus: true }, refused: { tone: 'fail', hurt: true }, again: { tone: 1, focus: true } };

/* the state of the picture, read off the system (balance.js) */
export function photo(sim, more = {}) {
  const balls = sim.servers.flatMap((t, s) => sim.inside(s).map((r, i) => ({ k: nameOf(r), s, i, kind: r.test && !r.over ? 'test' : r.over ? 'left' : r.second ? 'second' : 'first', from: r.second ? 'r' + r.id : undefined })));
  const held = new Set(balls.map((b) => b.k)), gone = (more.gone || []).map((g) => (held.has(g.k) ? { ...g, k: g.k + 'x', from: g.k } : g));
  return { version: sim.version, balls, n: sim.servers.map((t, s) => sim.inside(s).length), ptr: sim.last, coins: sim.version === 3 ? sim.coins : null, jar: sim.maxCoins,
    servers: sim.servers.map((t) => ({ dead: t.dead, slow: t.work > 100, err: t.errors > 0, out: t.out, testing: t.testing })), ...more, gone };
}
export const nameOf = (r) => 'r' + r.id + (r.second ? 'b' : '');

/* state: { ptr: 0..2|null, balls: [{ k, s, i, kind, from }], n: [inside], gone: [{ k, s, j, bad }],
     servers: [{ dead, slow, err, out, testing }], coins: number|null, jar: size of the jar, lid: false when it is missing,
     line: [answered, asked] | null, flow: 0..1, quick, crash, jolt, press: may a tube be pressed } */
export const scene = (s) => (room) => {
  const p = plan(room.narrow), h = (p.foot - p.top - .12) / p.slots, bricks = [];
  const [hx, hy, hw, hh] = p.hub;
  /* too flat to be seen: a new request starts here, where the pointer ends, or right of the balancer */
  p.x.forEach((x, i) => bricks.push({ k: 'mouth:' + i, at: [x - p.w / 2 + .08, p.top - .12], size: [p.w - .16, .004] }));
  bricks.push({ k: 'mouth:-1', at: [hx + hw / 2, hy + hh / 2], size: [.3, .004] });
  bricks.push({ k: 'hub', at: [hx - hw / 2, hy], size: [hw, hh], text: 'Balancer', tone: 'plain', heat: .55 });
  for (const b of s.balls) {
    if (b.i >= p.slots - (s.n[b.s] > p.slots ? 1 : 0)) continue;
    bricks.push({ k: b.k, at: [p.x[b.s] - p.w / 2 + .08, p.foot - .06 - (b.i + 1) * h], size: [p.w - .16, h], from: b.from ?? 'mouth:' + b.s, ...LOOKS[b.kind] });
  }
  /* one that has this moment arrived, at the mouth of a full tube */
  if (s.fresh) bricks.push({ k: s.fresh.k, at: [p.x[s.fresh.s] - p.w / 2 + .08, p.top - h - .04], size: [p.w - .16, h], from: 'mouth:' + s.fresh.s, ...LOOKS.first, focus: true });
  /* the answered ones leave at the foot, the burst ones fall out at the side */
  for (const g of s.gone || []) {
    /* nobody was left to ask: it fails at the balancer */
    if (g.s < 0) { bricks.push({ k: g.k, at: [hx + hw / 2 + .12 + (g.j % 3) * .36, hy + .08 + Math.floor(g.j / 3) * .28], size: [.3, .22], tone: 'fail', hurt: true, from: 'mouth:-1' }); continue; }
    const x = p.x[g.s], at = g.bad ? [x + p.w / 2 + .04, p.foot - .3 - (g.j % 4) * .3] : [x - p.w / 2 + .2 + (g.j % 3) * (p.w - .4) / 3, p.foot + .08];
    bricks.push({ k: g.k, at, size: g.bad ? [room.narrow ? .32 : .44, .22] : [(p.w - .4) / 3 - .06, .17], tone: g.bad ? 'fail' : 'good', hurt: g.bad, from: g.from ?? 'mouth:' + g.s });
  }
  const beams = [];
  if (s.ptr !== null && s.ptr !== undefined) beams.push({ k: 'ptr', at: [FAR + p.x[s.ptr], 0], size: [1, 1], ms: s.quick ? 90 : 420 });
  if (s.coins !== null && s.coins !== undefined) beams.push({ k: 'coins', at: [FAR + Math.min(s.coins, 1e4), 0], size: [1, 1], ms: s.quick ? 150 : 700 });
  return {
    size: p.size, quick: s.quick, arc: false, crash: s.crash, jolt: s.jolt, bricks, beams, state: s, plan: p,
    boxes: [{ k: 'vis', kind: 'people', at: p.vis, size: room.narrow ? .8 : 1.15, name: 'Visitors', room: room.narrow ? 1.2 : 1.8, act: .4 }],
  };
};

/* ---------- the drawing ---------- */
export function createStage(canvas, o) {
  const read = (api, k) => api.pad.get('r', k);

  function under(api) {
    const v = api.view, s = v.state, p = v.plan, { g, X, Y, U, V } = api;
    p.x.forEach((x, i) => {
      const t = s.servers[i], left = X(x - p.w / 2), top = Y(p.top), w = U(p.w), h = Y(p.foot) - top, r = Math.min(14, w * .18);
      g.beginPath(); g.moveTo(left, top); g.lineTo(left, top + h - r); g.quadraticCurveTo(left, top + h, left + r, top + h); g.lineTo(left + w - r, top + h); g.quadraticCurveTo(left + w, top + h, left + w, top + h - r); g.lineTo(left + w, top);
      g.fillStyle = t.dead ? 'rgba(120,40,30,.28)' : t.out ? 'rgba(90,100,112,.22)' : 'rgba(150,196,235,.07)'; g.fill();
      g.strokeStyle = t.dead ? rgba(FAIL, .75) : t.out ? 'rgba(150,160,172,.6)' : 'rgba(196,226,255,.5)'; g.lineWidth = 2; g.stroke();
      g.fillStyle = 'rgba(196,226,255,.5)'; g.fillRect(left - 3, top - 2, 7, 3); g.fillRect(left + w - 4, top - 2, 7, 3);
    });
    /* requests on their way from the visitors to the balancer */
    if (s.flow) {
      const [hx, hy, hw, hh] = p.hub, a = [X(p.vis[0] + (api.pad.narrow ? .1 : .5)), Y(p.vis[1] - (api.pad.narrow ? .75 : 1.1))], b = [X(hx - hw / 2 - .1), Y(hy + hh / 2)], n = Math.round(3 + 8 * s.flow);
      for (let i = 0; i < n; i++) { const q = api.pad.calm ? (i + .5) / n : (api.pad.time * .7 + i / n) % 1, x = a[0] + (b[0] - a[0]) * q, y = a[1] + (b[1] - a[1]) * (1 - (1 - q) ** 2); g.fillStyle = `rgba(124,188,255,${.25 + .6 * q})`; g.beginPath(); g.arc(x, y, 2.6 * api.pad.k, 0, 7); g.fill(); }
    }
  }

  /* the pointer: from the balancer down to the mouth of a tube */
  function pointer(api) {
    const v = api.view, p = v.plan, q = read(api, 'ptr'); if (!q || v.state.ptr === null) return;
    const { g, X, Y } = api, k = api.pad.k, [hx, hy, , hh] = p.hub, a = [X(hx), Y(hy + hh) + 2], b = [X(q.now.x - FAR), Y(p.top) - 7 * k], ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    g.strokeStyle = 'rgba(6,11,17,.8)'; g.lineWidth = 7 * k; g.lineCap = 'round'; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
    g.strokeStyle = YELLOW; g.lineWidth = 3.6 * k; g.stroke();
    const d = 13 * k; g.fillStyle = YELLOW; g.beginPath(); g.moveTo(b[0] + Math.cos(ang) * 5 * k, b[1] + Math.sin(ang) * 5 * k); g.lineTo(b[0] - Math.cos(ang - .45) * d, b[1] - Math.sin(ang - .45) * d); g.lineTo(b[0] - Math.cos(ang + .45) * d, b[1] - Math.sin(ang + .45) * d); g.closePath(); g.fill();
    g.beginPath(); g.arc(a[0], a[1], 4.5 * k, 0, 7); g.fill();
  }

  function fuse(api, i) {
    const v = api.view, p = v.plan, t = v.state.servers[i], { g, X, Y, U, V, words, fs } = api, k = api.pad.k;
    const x = X(p.x[i] - p.w / 2) - U(p.fuse) / 2 - 3, y = Y(p.foot) - V(1.25), w = clamp(U(p.fuse) * .62, 7, 20), h = V(1.25);
    g.fillStyle = t.out ? 'rgba(70,20,14,.9)' : 'rgba(150,196,235,.14)'; g.beginPath(); g.roundRect(x - w / 2, y, w, h, w / 2); g.fill();
    g.strokeStyle = t.out ? rgba(FAIL) : 'rgba(196,226,255,.6)'; g.lineWidth = 1.6; g.stroke();
    g.fillStyle = '#B4BEC8'; g.fillRect(x - w / 2 - 1, y - 2, w + 2, 6 * k); g.fillRect(x - w / 2 - 1, y + h - 6 * k + 2, w + 2, 6 * k);
    g.strokeStyle = t.out ? rgba(FAIL) : '#E8F2FF'; g.lineWidth = 2 * k; g.beginPath();
    if (t.out) { g.moveTo(x, y + 5 * k); g.lineTo(x - w * .2, y + h * .36); g.moveTo(x + w * .2, y + h * .66); g.lineTo(x, y + h - 5 * k); }
    else { g.moveTo(x, y + 5 * k); g.quadraticCurveTo(x - w * .3, y + h * .5, x, y + h - 5 * k); }
    g.stroke();
    if (t.testing) { g.strokeStyle = YELLOW; g.lineWidth = 2; g.beginPath(); g.arc(x, y + h / 2, w * (1 + (api.pad.calm ? 0 : .35 * Math.abs(Math.sin(api.pad.time * 5)))), 0, 7); g.stroke(); }
    if (!api.pad.narrow) words('fuse', x, y + h + fs * 1.25, 600, fs * .9, t.out ? PINK : SOFT, 'center');
  }

  function jar(api) {
    const v = api.view, s = v.state, p = v.plan, q = read(api, 'coins'); if (s.coins === null || s.coins === undefined || !q) return;
    const { g, X, Y, U, V, words, plate, fs } = api, k = api.pad.k, [jx, jy, jw, jh] = p.jar, x = X(jx - jw / 2), y = Y(jy), w = U(jw), h = V(jh), coins = Math.max(0, q.now.x - FAR), size = s.jar || 10;
    g.fillStyle = 'rgba(150,196,235,.08)'; g.beginPath(); g.roundRect(x, y, w, h, 9 * k); g.fill(); g.strokeStyle = s.coins < 1 ? rgba(FAIL, .9) : 'rgba(196,226,255,.55)'; g.lineWidth = 2; g.stroke();
    const step = (h - 8 * k) / Math.max(10, size), many = Math.min(Math.floor(coins + .001), Math.max(10, size));
    for (let i = 0; i < many; i++) { const cy = y + h - 4 * k - (i + .5) * step; g.fillStyle = '#C99A1A'; g.beginPath(); g.ellipse(x + w / 2 + ((i % 3) - 1) * 2 * k, cy + 1.5, w * .34, step * .55, 0, 0, 7); g.fill(); g.fillStyle = rgba(GOLD); g.beginPath(); g.ellipse(x + w / 2 + ((i % 3) - 1) * 2 * k, cy - .5, w * .34, step * .45, 0, 0, 7); g.fill(); }
    if (s.lid !== false) { g.fillStyle = '#B4BEC8'; g.beginPath(); g.roundRect(x - 3, y - 7 * k, w + 6, 7 * k, 3); g.fill(); }
    else if (coins > size) for (const [dx, dy] of [[-.26, 0], [.02, -3], [.28, 1], [-.12, -7], [.14, -9], [0, -14]]) { const cx = x + w * (.5 + dx * 1.3), cy = y + dy * k; g.fillStyle = '#C99A1A'; g.beginPath(); g.ellipse(cx, cy + 1.5, w * .2, step * .55, 0, 0, 7); g.fill(); g.fillStyle = rgba(GOLD); g.beginPath(); g.ellipse(cx, cy - .5, w * .2, step * .45, 0, 0, 7); g.fill(); }
    words(s.coins < 1 ? 'no coin' : `${Math.floor(coins + .001).toLocaleString('en-US')} ${Math.floor(coins + .001) === 1 ? 'coin' : 'coins'}`, x + w / 2, y + h + fs * 1.3, 700, fs, s.coins < 1 ? PINK : PAPER, 'center');
  }

  function over(api) {
    const v = api.view, s = v.state, p = v.plan, { g, X, Y, U, V, words, plate, fs, pad } = api, k = pad.k;
    if (s.says) plate(s.says, X(pad.narrow ? 1.15 : p.vis[0]), Y(p.vis[1]) - U(pad.narrow ? .75 : 1.3), fs, PAPER, BLOOD);
    p.x.forEach((x, i) => {
      const t = s.servers[i], left = X(x - p.w / 2), top = Y(p.top), w = U(p.w), foot = Y(p.foot), cx = X(x);
      g.fillStyle = 'rgba(255,255,255,.1)'; g.fillRect(left + 3, top + 4, 2.5, foot - top - 18);
      if (s.n[i] > p.slots) plate(`+${(s.n[i] - p.slots + 1).toLocaleString('en-US')} more`, cx, top + fs * .9, fs, PINK, BLOOD);
      if (t.dead) { g.strokeStyle = rgba(FAIL, .9); g.lineWidth = 1.8; g.beginPath(); const m = (foot + top) / 2; g.moveTo(left + 2, m - 14 * k); g.lineTo(left + w * .42, m + 3 * k); g.lineTo(left + w * .3, m + 16 * k); g.moveTo(left + w * .42, m + 3 * k); g.lineTo(left + w * .72, m - 6 * k); g.lineTo(left + w - 2, m + 8 * k); g.stroke(); }
      const y = Y(p.name), what = t.dead ? 'dead' : t.out ? (t.testing ? 'a test' : 'fuse blown') : t.slow ? 'slow' : t.err ? 'errors' : null;
      words(pad.narrow ? NAMES[i] : `Server ${NAMES[i]}`, cx, y, 700, fs * 1.08, t.dead ? '#A9B4BF' : PAPER, 'center');
      if (what) plate(pad.narrow && what === 'fuse blown' ? 'blown' : what, cx, y + fs * 1.3, fs * .92, t.dead || t.out ? PINK : SHADE, t.dead || t.out ? BLOOD : PAPER);
      if (s.press) { const what_ = 'node:' + i, hy = top, hh = y + fs - top; pad.hit(what_, left, hy, w, hh); if (pad.hot === what_) { g.strokeStyle = PAPER; g.lineWidth = 2; g.beginPath(); g.roundRect(left - 5, hy - 5, w + 10, hh + 10, 10); g.stroke(); } }
      if (s.version === 3) fuse(api, i);
    });
    pointer(api);
    if (s.version === 3) jar(api);
    if (s.line) {
      const [good, all] = s.line, bad = !all || good < all * .9, t = !all ? (pad.narrow ? 'no answer' : 'Last second: no answer at all') : pad.narrow ? `${good} of ${all} answered` : `Last second: ${good} of ${all} visitors got an answer`;
      plate(t, pad.narrow ? X(.05) : X(.2), Y(.3), fs * (pad.narrow ? .95 : 1.08), bad ? PINK : SHADE, bad ? BLOOD : PAPER, 0);
    }
  }

  return board(canvas, { ...o, under, over });
}
