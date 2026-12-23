/* What is drawn for this lab alone: the belt that carries the last seconds away, the light of the door on it, the wall
   that comes down at every full minute, the glass of v1, the ten lamps, and the ruler of the judge.
   scene(state, room) turns the small plain state of the story and of the traffic into a picture for the board.

   Numbers that have to move together (the clock, the edge of the light, the water in the glass) travel as `beams` that are
   parked far outside of the picture: the board moves them, under() and over() read them. */
import { createStage as board } from '../../board.js';
import { ASK, BACK, FAIL, GOLD, INK, PAPER, PINK, BLOOD, SHADE, SOFT, blend, clamp, rgba } from '../../ink.js';
import { LIMIT, clock } from './limits.js';

const FAR = 1e4, S = 1000, NAMES = ['A', 'B', 'C', 'D'];
const park = (k, x, y, w, h, ms, more = {}) => ({ ...more, k, at: [FAR + x, y], size: [w, h], ms });

/* ---------- where everything stands ----------
   One belt and one door, four belts for four doors, or one belt in Redis for four doors. `end` is where the belt meets the
   door: what gets in now lands there. `per` is how far a second travels, `slot` how many seconds share one pile */
const WIDE = {
  one: { size: [15, 7], left: .2, end: 9.7, per: .125, slot: 4, cols: 1, row: .392, floors: [5.42], high: 4.15, doors: [[11.4, 5.5]], big: 1.6, memory: [10.47, 1.75, 1.86, 1.02], glass: [10.55, .86, 1.7, 2.8], bot: [14.1, 5.55], tries: [12.42, 1.0], ruler: .14 },
  four: { size: [15, 7], left: .2, end: 9.7, per: .125, slot: 4, cols: 2, row: .226, floors: [2.02, 3.44, 4.86, 6.28], high: 1.2, doors: [[11.1, 2.02], [11.1, 3.44], [11.1, 4.86], [11.1, 6.28]], big: .74, bot: [14.0, 4.4], tries: [12.12, .5], ruler: .3 },
  redis: { size: [15, 7], left: .2, end: 7.75, per: .114, slot: 4, cols: 1, row: .392, floors: [5.42], high: 4.15, doors: [[12.05, 1.75], [12.05, 3.12], [12.05, 4.49], [12.05, 5.86]], big: .8, memory: [8.42, 2.2, 1.86, 1.02], redis: [9.35, 5.42], bot: [14.05, 4.1], tries: [12.72, .5], ruler: .14 },
};
const PHONE = {
  one: { size: [8, 6], left: .05, end: 4.85, per: .071, slot: 6, cols: 1, row: .335, floors: [4.72], high: 3.5, doors: [[6.02, 4.8]], big: 1.35, memory: [5.32, 1.5, 1.42, .82], glass: [5.42, .95, 1.2, 2.15], bot: [7.45, 4.85], tries: [6.72, .36], ruler: .12 },
  four: { size: [8, 6], left: .05, end: 4.85, per: .071, slot: 6, cols: 2, row: .19, floors: [1.62, 2.82, 4.02, 5.22], high: 1.02, doors: [[5.85, 1.62], [5.85, 2.82], [5.85, 4.02], [5.85, 5.22]], big: .74, bot: [7.45, 3.7], tries: [6.42, .24], ruler: .2 },
  redis: { size: [8, 6], left: .05, end: 3.86, per: .0585, slot: 6, cols: 1, row: .335, floors: [4.72], high: 3.5, doors: [[6.52, 1.3], [6.52, 2.5], [6.52, 3.7], [6.52, 4.9]], big: .74, memory: [4.36, 1.75, 1.34, .8], redis: [5.03, 4.78], bot: [7.55, 3.4], tries: [6.9, .24], ruler: .12 },
};
export const plan = (s, narrow) => (narrow ? PHONE : WIDE)[s.redis ? 'redis' : s.doors.length > 1 ? 'four' : 'one'];
/* the middle of door d, for things that fly */
export const gate = (p, d) => [p.doors[Math.min(d, p.doors.length - 1)][0], p.doors[Math.min(d, p.doors.length - 1)][1]];
/* where try number i stands when it waits in front of door d */
export function waiting(p, i, d = 0) { const single = p.doors.length === 1, [x, w] = p.tries, h = single ? p.row * .93 : p.size[0] > 9 ? .3 : .24, col = single ? 0 : Math.floor(i / 3), row = single ? i : i % 3; return { x: x + col * (w + .05), y: gate(p, d)[1] - (single ? .06 : .2) - (row + 1) * h, w, h }; }

/* in the opening of door d: where a try is when the door decides, as [x, y, w, h] */
export function threshold(p, d, w = p.slot * p.per * .86) { const [x, y] = gate(p, d); return [x + .12 * p.big - w / 2, y - .42 * p.big - p.row / 2, w, p.row]; }
/* a try of the traffic on its way from the bot to its door: t from 0 to 1, high: how high it flies */
export function flight(p, d, t, high) { const [x, y, w, h] = threshold(p, d), x0 = p.bot[0] - .3 * p.big - w / 2, y0 = p.bot[1] - .5 * p.big - h / 2; return [x0 + (x - x0) * t, y0 + (y - y0) * t - Math.sin(Math.PI * t) * high, w, h]; }

/* ---------- the state as a picture ----------
   state: { version, now (ms), quick, ms (how long the picture takes to get there), arc,
     doors: [{ name, used, level, off, hot, since }], redis: null | { off },
     stones: [{ k, t, lane, dark, loose, ms }]     loose: got in, but nobody counted it
     tries: [{ k, text, at: [x, y, w, h] | wait: [i, door], focus, hurt }]
       fly: 0..1, door: under traffic, on its way from the door to its place on the belt
     walls: [ms, …], next: ms of the wall that hangs above, light: [from, …] (null: the door has no light), reach: [ms, …] if it is not the edge that is drawn
     judge: null | { first, last (when the tries that it counts came), n, bad }, act, sends, crash, jolt, press } */
export const scene = (s) => (room) => {
  const narrow = room.narrow, p = plan(s, narrow), one = p.doors.length === 1, lanes = p.floors.length, ms = s.ms ?? 460, seen = (p.end - p.left) / p.per * S, X = (t) => p.end - (s.now - t) / S * p.per;
  const reach = s.reach || s.light, lit = (o) => (s.judge && o.t >= s.judge.first && o.t <= s.judge.last) || (reach?.[o.lane] != null && o.t >= reach[o.lane]);

  /* piles: what got in within the same few seconds stands on one another. In v0 a pile ends at the full minute */
  const wide = p.slot * p.per, piles = new Map(), bricks = [], heaps = p.floors.map(() => []); const start = [];
  for (const o of s.stones) { const now = o.t / S; if (s.version === 0) start[o.lane] = Math.floor(now / p.slot) * p.slot; else if (!(now < start[o.lane] + p.slot)) start[o.lane] = now; const k = o.lane + ':' + start[o.lane]; (piles.get(k) || piles.set(k, []).get(k)).push(o); o.pile = start[o.lane]; }
  for (const pile of piles.values()) {
    const rows = one || lanes === 1 ? 10 : 5, cols = Math.max(p.cols, Math.ceil(pile.length / rows)), w = wide * (one && !narrow ? .86 : .94) / cols, bin = pile[0].pile * S, x0 = X(bin + p.slot * S) - w * cols - wide * .02; if (x0 + wide < p.left - 1 || s.now - bin > seen + 9 * S && !s.keep) continue;
    if (s.version > 1 && !pile[0].loose) heaps[pile[0].lane].push([bin / S, pile.filter((o) => !o.loose).length, Math.ceil(pile.length / cols), lit(pile[0]), pile[0].k]);
    pile.forEach((o, i) => {
      let x = x0 + (i % cols) * w, y = p.floors[o.lane] - (Math.floor(i / cols) + 1) * p.row, wd = w, h = p.row;
      if (o.fly < 1) { const [ax, ay, aw, ah] = threshold(p, o.door, w), e = 1 - (1 - o.fly) ** 2; x = ax + (x - ax) * e; y = ay + (y - ay) * e - Math.sin(Math.PI * e) * .3; wd = aw + (w - aw) * e; h = ah + (h - ah) * e; }
      bricks.push({ k: o.k, at: [x, y], size: [wd, h], solid: !o.loose, dim: !lit(o), ms: o.ms ?? ms, from: o.from, tone: o.loose ? 'ask' : undefined });
    });
  }
  for (const q of s.tries || []) { const r = q.at ? { x: q.at[0], y: q.at[1], w: q.at[2], h: q.at[3] } : waiting(p, q.wait[0], q.wait[1]); bricks.push({ k: q.k, at: [r.x, r.y], size: [r.w, r.h], text: one && !narrow ? q.text : undefined, tone: 'ask', heat: .7, focus: q.focus, hurt: q.hurt, ms: q.ms, from: q.from }); }

  /* the ruler begins at the first pile that it counts, or earlier when it would hang over the door */
  const under = s.judge ? s.stones.filter((o) => o.t >= s.judge.first && o.t <= s.judge.last).map((o) => o.pile) : [], from = s.judge && Math.min(s.now / S + p.slot - 60, ...under);

  /* the parked numbers */
  const beams = [park('now', s.now / S, 0, 1, 1, ms)];
  p.floors.forEach((f, i) => beams.push(park('lane:' + i, p.end, f, p.per, p.high, ms, { last: i === lanes - 1, version: s.version, heaps: heaps[i], dead: s.redis?.off })));
  (s.light || []).forEach((from, i) => { if (from !== null) beams.push(park(`light:${i}:${s.version === 0 || s.doors[i]?.since ? from : ''}`, from / S, 0, 1, 1, ms, { lane: i })); });
  for (const w of s.walls || []) p.floors.forEach((_, i) => beams.push(park(`wall:${i}:${w}`, w / S, 0, 1, 1, s.wallMs ?? ms, { lane: i, t: w }))); if (s.next) p.floors.forEach((_, i) => beams.push(park(`wall:${i}:${s.next}`, s.next / S, 1, 1, 1, ms, { lane: i, t: s.next })));
  if (s.judge) beams.push(park('ruler', from, p.ruler, 60, 1, ms, { n: s.judge.n, bad: s.judge.bad, all: lanes }));
  const glass = s.version === 1, memory = (d, i) => (one || (s.redis && !i) ? p.memory : null);
  s.doors.forEach((d, i) => { if (glass) { const [x, y, w, h] = one ? p.glass : [p.doors[i][0] + .52, p.floors[i] - p.high * .82, p.per * 3.4 + (narrow ? .1 : 0), p.high * .8]; beams.push(park('glass:' + i, x, y, w, h, ms, { over: d.over }), park('level:' + i, d.level / 6000, 0, 1, 1, d.ms ?? Math.min(ms, 900))); } else if (memory(d, i)) { const [x, y, w, h] = p.memory; beams.push(park('memory:0', x, y, w, h, ms, { dead: (s.redis ? s.redis.off && 'no answer' : d.off && 'all forgotten') || null, redis: !!s.redis }), park('used:0', d.used, 0, 1, 1, s.quick ? 150 : Math.min(ms, 460))); } });

  const boxes = s.doors.map((d, i) => ({ k: 'door:' + i, kind: 'door', at: p.doors[i], size: p.big, off: d.off, offText: 'Off', act: .5, hot: d.hot ? 1 : 0, focus: d.focus, ...(one ? { name: 'Your login', short: 'Login', sub: 'ten tries a minute', room: narrow ? 1.7 : 3 } : {}), ...(!one && !s.redis && !glass ? { tag: [narrow ? String(d.used) : `${d.used} of ${LIMIT}`, 'dark'] } : {}) }));
  boxes.push({ k: 'bot', kind: 'bot', at: p.bot, size: narrow ? .95 : 1.25, act: s.act ?? .3, name: narrow ? 'Bot' : 'A bot', room: narrow ? 1 : 1.7, press: s.press, tag: s.says });
  if (s.redis) boxes.push({ k: 'redis', kind: 'db', at: p.redis, size: narrow ? 1.05 : 1.3, name: 'Redis', act: .4, off: s.redis.off, focus: s.redis.focus, room: 1.6 });
  return {
    size: p.size, quick: s.quick, arc: s.arc, crash: s.crash, jolt: s.jolt, burst: s.burst, plan: p, boxes, bricks, beams, sends: s.sends,
    wires: s.redis ? s.doors.map((_, i) => ({ from: 'door:' + i, to: 'redis', cut: s.redis.off, flow: s.redis.off ? 0 : .25 })) : [],
    labels: one ? [] : s.doors.map((d, i) => ({ k: 'name:' + i, at: narrow && !s.redis ? [p.doors[i][0] + .62, p.doors[i][1] + .12] : [p.doors[i][0], p.doors[i][1] + (narrow ? .33 : .36)], text: narrow ? NAMES[i] : `Door ${NAMES[i]}`, size: .92 })),
  };
};

/* ---------- the drawing ---------- */
export function createStage(canvas, o) {
  let at = 0, api = null; const read = (k) => api.pad.get('r', k), all = (head) => api.pad.all('r').filter((r) => r.key.startsWith(head));
  /* a lane: its floor, its end at the door, how far a second travels, all of it on its way to a new place */
  const lane = (i) => { const q = read('lane:' + i); return q ? { x: q.now.x - FAR, y: q.now.y, per: q.now.w, high: q.now.h, a: q.now.a, it: q.it } : null; }, T = (l, t) => l.x - (at - t) * l.per;

  function belt(q) {
    const { g, pad, X, Y, words } = api, l = lane(q.key.slice(5)), p = api.view.plan, k = pad.k, x0 = X(p.left), x1 = X(l.x + p.slot * l.per + .06), y = Y(l.y), dx = clamp(20 * k, 10, 34), dy = dx / 1.74, last = q.it.last, t = last ? Math.max(20, api.fs * 1.72) : 8 * k, dead = q.it.dead, C = dead ? [120, 128, 136] : [140, 172, 204];
    g.globalAlpha = l.a; const top = g.createLinearGradient(x0, 0, x1, 0); top.addColorStop(0, rgba(C, .05)); top.addColorStop(1, rgba(C, .2)); pad.path([x0, y], [x1, y], [x1 + dx, y - dy], [x0 + dx, y - dy]); g.fillStyle = top; g.fill();
    /* the belt runs: a line for every five seconds */
    g.save(); pad.path([x0, y], [x1, y], [x1 + dx, y - dy], [x0 + dx, y - dy]); g.clip(); const step = pad.narrow ? 10 : 5, first = Math.ceil((at - (l.x - p.left) / l.per) / step) * step; g.lineWidth = 1.2; g.strokeStyle = rgba(C, .3); g.beginPath(); for (let s = first; s <= at + 6; s += step) { const x = X(T(l, s)); g.moveTo(x, y); g.lineTo(x + dx, y - dy); } g.stroke(); g.restore();
    const f = g.createLinearGradient(0, y, 0, y + t); f.addColorStop(0, '#22303E'); f.addColorStop(1, '#121C27'); g.fillStyle = f; g.beginPath(); g.roundRect(x0, y, x1 - x0, t, [0, 0, 5 * k, 5 * k]); g.fill(); g.fillStyle = rgba(C, .55); g.fillRect(x0, y - .8, x1 - x0, 1.6);
    if (q.it.version > 1) drawers(l, y, dx, dy, dead);
    if (last) {
      const z = Math.max(10.8, api.fs * .94), gap = pad.narrow ? 30 : 15, from = Math.max(0, Math.ceil((at - (l.x - p.left) / l.per) / gap) * gap); g.font = `600 ${z}px Archivo`; const free = X(l.x) - z * 3.4;
      for (let s = from; s <= at; s += gap) { const x = X(T(l, s)), half = z * 1.1; g.fillStyle = rgba(C, .7); g.fillRect(x - .7, y, 1.4, 4 * k); if (x - half < x0 + 2 || x + half > free) continue; words(clock(s * S), x, y + t * .5 + z * .36 + 1, 600, z, SOFT, 'center'); }
      if (l.a > .5) { const zz = Math.max(11.5, api.fs * 1.14); api.plate(clock((at + .001) * S), X(l.x) - zz * .5, y + t * .5 + .5, zz, dead ? SHADE : '#DCE6EE', dead ? '#A9B4BF' : INK); }
    }
    g.globalAlpha = 1;
  }
  /* the number of each pile, as the drawers hold it */
  function numbers(q) { const { X, Y, pad } = api, l = lane(q.key.slice(5)), p = api.view.plan, z = Math.max(10.8, api.fs * .96), one = p.floors.length === 1; if (!one || api.view.quick || q.it.version < 2 || !l) return; for (const [bin, n, rows, on, key] of q.it.heaps) { const o = pad.get('b', key), x = X(T(l, bin + p.slot * .55)); if (!on || !o || x < X(p.left) + z || Object.keys(o.tw).some((f) => f === 'x') && o.now.x > l.x + .6) continue; g2(n, x, Y(l.y - rows * p.row) - z * 1.05, z); } }
  const g2 = (n, x, y, z) => api.plate(String(n), x, y, z, SHADE, '#E3E8EC');
  /* v2 and v3: one small drawer for each second, in the belt itself. The ones in the light count */
  function drawers(l, y, dx, dy, dead) {
    const { g, X, pad } = api, w = l.per * (X(1) - X(0)), now = Math.floor(at + .001); if (w < 2) return;
    for (let s = now - 60; s <= now; s++) { const x = X(T(l, s)); if (x < X(api.view.plan.left)) continue; pad.path([x + w * .12, y - .8], [x + w * .88, y - .8], [x + w * .88 + dx, y - dy], [x + w * .12 + dx, y - dy]); g.fillStyle = dead ? 'rgba(120,130,140,.12)' : `rgba(150,205,255,${s % 2 ? .2 : .28})`; g.fill(); }
  }
  function light(q) {
    const { g, X, Y, pad } = api, l = lane(q.it.lane); if (!l) return; const p = api.view.plan, from = T(l, q.now.x - FAR), x0 = X(Math.max(p.left, from)), one = api.view.plan.floors.length === 1, x1 = X(l.x + p.slot * l.per + .1), y1 = Y(l.y), y0 = Y(l.y - l.high), a = q.now.a * l.a; if (x1 - x0 < 1) return;
    g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = a; const f = g.createLinearGradient(x1, 0, Math.min(x0, x1 - 40), 0); f.addColorStop(0, rgba(ASK, .34)); f.addColorStop(.25, rgba(ASK, .2)); f.addColorStop(1, rgba(ASK, .13)); g.fillStyle = f; g.fillRect(x0, y0, x1 - x0, y1 - y0);
    /* rays out of the lens of the lamp board: they show where the light comes from */
    if (one && p.memory) { const ex = X(p.memory[0]), ey = Y(p.memory[1] + p.memory[3] * .5); g.beginPath(); g.rect(x0, y0, ex - x0, y1 - y0); g.clip(); for (let i = 0; i < 5; i++) { const sway = pad.calm ? 0 : Math.sin(pad.time * .5 + i * 1.7) * .02, u = -.62 + i * .3 + sway, far = ex - x0 + 60; pad.path([ex, ey - 4 * pad.k], [ex - far, ey + (u - .055) * far], [ex - far, ey + (u + .055) * far], [ex, ey + 4 * pad.k]); const r = g.createLinearGradient(ex, 0, ex - Math.min(far, api.U(5)), 0); r.addColorStop(0, rgba(ASK, .17)); r.addColorStop(1, rgba(ASK, 0)); g.fillStyle = r; g.fill(); } g.restore(); g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = a; }
    const e = g.createLinearGradient(0, y0, 0, y1); e.addColorStop(0, rgba(ASK, .1)); e.addColorStop(1, rgba(ASK, .85)); if (from > p.left) { g.fillStyle = e; g.fillRect(x0 - 1, y0, 2, y1 - y0); } g.restore();
  }
  function wall(q) {
    const { g, X, Y, pad, fs } = api, l = lane(q.it.lane); if (!l) return; const p = api.view.plan, drop = q.now.y, k = pad.k, x = X(T(l, q.now.x - FAR)); if (x < X(p.left) - 30 || drop > .98) return; const one = p.floors.length === 1, h = Y(l.y) - Y(l.y - l.high) + (one ? 8 * k : 0), fall = 1 - drop, v = fall < .72 ? (fall / .72) ** 2 : 1 - .1 * (1 - ((fall - .86) / .14) ** 2) * (fall < 1 ? 1 : 0), y = Y(l.y) - (1 - v) * (h + 60 * k), w = (one ? 9 : 5) * k, dx = clamp(20 * k, 10, 34), dy = dx / 1.74;
    if (!q.down && fall > .74) { q.down = true; if (q.born !== pad.time && fall < 1) pad.dust(x - 14 * k, Y(l.y), 30 * k); } if (fall < .3) q.down = false;
    g.globalAlpha = q.now.a * l.a; pad.path([x + w / 2, y], [x + w / 2 + dx, y - dy], [x + w / 2 + dx, y - dy - h], [x + w / 2, y - h]); const side = g.createLinearGradient(0, y - h, 0, y); side.addColorStop(0, '#50657A'); side.addColorStop(1, '#2C3B4A'); g.fillStyle = side; g.fill(); g.strokeStyle = 'rgba(190,212,232,.4)'; g.lineWidth = 1; g.stroke();
    g.fillStyle = '#8FA5B9'; g.fillRect(x - w / 2, y - h, w, h); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x - w / 2, y - h, Math.max(1, 1.4 * k), h); pad.path([x - w / 2, y - h], [x + w / 2, y - h], [x + w / 2 + dx, y - h - dy], [x - w / 2 + dx, y - h - dy]); g.fillStyle = '#C5D3DF'; g.fill();
    if ((one || q.it.lane === 0) && !(pad.narrow && read('ruler'))) { const z = Math.max(10.8, fs * .94), t = clock(q.it.t); if (x > X(p.left) + z * 1.4) api.plate(t, x + dx * .5, y - h - dy - z * .95, z, '#C5D3DF', INK); } g.globalAlpha = 1;
  }
  /* what stands on a door, or on Redis: two poles down to its roof */
  function poles(x, y, w, redis) {
    const { g, X, Y, pad } = api, p = api.view.plan, s = clamp(Math.min(api.U(1), api.V(1) * 1.08) * 2 / 104, .4, 2.3); g.strokeStyle = 'rgba(140,170,200,.5)'; g.lineWidth = 2.2 * pad.k; g.beginPath();
    for (const e of [.24, .76]) { const at = x + w * e, d = redis ? 0 : (at - X(p.doors[0][0])) / 2 - 44 * s * p.big, floor = redis ? Y(p.redis[1]) - 41 * s * (pad.narrow ? 1.05 : 1.3) : Y(p.doors[0][1]); g.moveTo(at, y); g.lineTo(at, floor + d); } g.stroke();
  }
  /* ten lamps: what the door has counted */
  function memory(q) {
    const { g, X, Y, pad, words } = api, x = X(q.now.x - FAR), y = Y(q.now.y), w = api.U(q.now.w), h = api.V(q.now.h), used = (read('used:0')?.now.x ?? FAR) - FAR, k = pad.k, z = Math.max(11.5, api.fs * 1.12), dead = q.it.dead, full = used > LIMIT - .5, r = Math.min(w / 12.5, h / 5.4); g.globalAlpha = q.now.a;
    g.strokeStyle = 'rgba(140,170,200,.45)'; g.lineWidth = 2 * k; poles(x, y + h, w, q.it.redis);
    g.beginPath(); g.roundRect(x, y, w, h, 7 * k); g.fillStyle = '#0B131C'; g.fill(); g.lineWidth = 1.6; g.strokeStyle = dead ? 'rgba(130,140,150,.4)' : full ? rgba(FAIL, .8) : 'rgba(150,182,214,.6)'; g.stroke();
    for (let i = 0; i < LIMIT; i++) { const cx = x + w * (.14 + .18 * (i % 5)), cy = y + h * (i < 5 ? .3 : .7), on = dead ? 0 : clamp(used - i, 0, 1), c = full ? FAIL : ASK; if (!i && !dead) { pad.light('back', x, y + h * .5, 15 * k, .9); g.fillStyle = '#E8F3FF'; g.beginPath(); g.ellipse(x, y + h * .5, 3 * k, 6.5 * k, 0, 0, 7); g.fill(); } g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fillStyle = rgba(blend([30, 42, 54], c, on)); g.fill(); g.lineWidth = 1; g.strokeStyle = 'rgba(170,200,228,.35)'; g.stroke(); if (on > .05) pad.light(full ? 'fail' : 'ask', cx, cy, r * 2.3, on * .75); }
    const n = Math.round(used); words(dead ? dead : `${n} of ${LIMIT}`, x + w / 2, y - z * .5, 700, z, dead ? '#A9B4BF' : full ? '#FFB3A4' : PAPER, 'center'); g.globalAlpha = 1;
  }
  /* v1: seconds drip into a glass, ten marks high. A try drinks one mark. Without its lid the water stands above the rim */
  function glass(q) {
    const { g, X, Y, pad, words } = api, i = q.key.slice(6), x = X(q.now.x - FAR), y = Y(q.now.y), w = api.U(q.now.w), h = api.V(q.now.h), level = Math.max(0, (read('level:' + i)?.now.x ?? FAR) - FAR), k = pad.k, big = api.view.plan.doors.length === 1, r = big ? 9 * k : 4 * k, inset = big ? 4 * k : 2, mark = (h - inset) / 10.6, low = y + h - inset, up = low - Math.min(level, big ? 13.4 : 11.5) * mark, over = level > 10.02, t = pad.calm ? 1 : pad.time; g.globalAlpha = q.now.a;
    if (big) poles(x, y + h, w, false);
    g.beginPath(); g.roundRect(x, y, w, h, [2, 2, r, r]); g.fillStyle = 'rgba(10,19,29,.8)'; g.fill();
    if (level > .02) { const f = g.createLinearGradient(0, up, 0, low); f.addColorStop(0, 'rgba(118,196,255,.95)'); f.addColorStop(1, 'rgba(48,112,184,.95)'); g.fillStyle = f; g.beginPath(); const a = big ? 1.7 * k : .7, n = 14, L = x + inset, W = w - inset * 2; g.moveTo(L, low - r * .5); g.lineTo(L, up); for (let j = 0; j <= n; j++) g.lineTo(L + W * j / n, up + Math.sin(t * 3 + j * .9) * a); g.lineTo(L + W, low - r * .5); g.quadraticCurveTo(L + W, low, L + W - r, low); g.lineTo(L + r, low); g.quadraticCurveTo(L, low, L, low - r * .5); g.closePath(); g.fill(); g.fillStyle = 'rgba(214,238,255,.75)'; g.fillRect(L, up - .5, W, Math.max(1, 1.5 * k)); }
    g.lineWidth = Math.max(1, 1.2 * k); for (let m = 1; m <= 10; m++) { const my = low - m * mark; g.strokeStyle = m === 10 ? 'rgba(236,244,250,.95)' : 'rgba(214,232,246,.5)'; g.beginPath(); g.moveTo(x + w - inset, my); g.lineTo(x + w - inset - w * (m % 5 ? .22 : .4), my); g.stroke(); }
    g.beginPath(); g.moveTo(x, y - 3 * k); g.lineTo(x, low - r); g.quadraticCurveTo(x, y + h, x + r, y + h); g.lineTo(x + w - r, y + h); g.quadraticCurveTo(x + w, y + h, x + w, low - r); g.lineTo(x + w, y - 3 * k); g.lineWidth = (big ? 2.6 : 1.6) * k; g.strokeStyle = over ? rgba(FAIL, .9) : 'rgba(206,226,244,.85)'; g.stroke();
    if (big) { g.fillStyle = 'rgba(255,255,255,.13)'; g.fillRect(x + w * .14, y + 4 * k, w * .09, h - 14 * k);
      if (level < 9.98 || q.it.over || over) { const top = y - 26 * k, z = (t * 1.5) % 1, dy = lerpTo(top + 7 * k, Math.max(up, y - 10 * k), z * z), cx = x + w / 2; g.fillStyle = '#5B7084'; g.beginPath(); g.roundRect(cx - 9 * k, top - 9 * k, 18 * k, 9 * k, 2); g.fill(); g.fillStyle = 'rgba(150,212,255,.95)'; g.beginPath(); g.moveTo(cx, dy - 7 * k); g.quadraticCurveTo(cx + 5 * k, dy + k, cx, dy + 3 * k); g.quadraticCurveTo(cx - 5 * k, dy + k, cx, dy - 7 * k); g.fill(); }
      if (q.it.over && !over && level > 9.9) { g.strokeStyle = 'rgba(134,204,255,.8)'; g.lineWidth = 2.4 * k; for (const e of [-1, 1]) { const ex = e < 0 ? x : x + w; pad.current(() => { g.beginPath(); g.moveTo(ex - e * 5 * k, y - 1); g.quadraticCurveTo(ex + e * 5 * k, y - 4 * k, ex + e * 6 * k, y + 16 * k); g.lineTo(ex + e * 6 * k, y + h * .9); }, .9, 2.6 * k, '150,212,255', 120); } }
      const z = Math.max(10.8, api.fs * (pad.narrow ? .94 : 1)), n = Math.floor(level + 1e-6), T = over ? `${n} tries` : n === 1 ? '1 try' : `${n} tries`; words(T, x + w / 2, Math.min(y, up) - (level < 9.98 || q.it.over || over ? 40 : 12) * k, 700, z, over ? '#FFB3A4' : PAPER, 'center'); } g.globalAlpha = 1;
  }
  const lerpTo = (a, b, t) => a + (b - a) * t;

  /* the judge lays a ruler of 60 seconds on the belt, once the belt has stopped: first the stones, then what they add up to */
  function ruler(q) {
    const { g, X, Y, pad } = api, l = lane(0), low = lane(q.it.all - 1) || l; if (!l) return; const k = pad.k, x0 = X(T(l, q.now.x - FAR)), x1 = X(T(l, q.now.x - FAR + 60)), left = Math.abs(read('now').it.at[0] - FAR - at), show = Math.min(q.now.a, api.view.quick || pad.calm ? 1 : clamp(1.25 - left / 2.4, 0, 1)), y = Y(q.now.y) - (1 - show) * 26 * k, h = clamp(api.V(.27), 11, 22 * k), bad = q.it.bad, C = bad ? PINK : PAPER; if (show < .02) return; g.globalAlpha = show;
    g.setLineDash([4 * k, 5 * k]); g.lineWidth = 1.5 * k; g.strokeStyle = bad ? rgba(FAIL, .8) : 'rgba(236,238,239,.6)'; g.beginPath(); for (const x of [x0, x1]) { g.moveTo(x, y + h); g.lineTo(x, Y(low.y)); } g.stroke(); g.setLineDash([]); g.fillStyle = 'rgba(4,8,13,.5)'; g.fillRect(x0 + 2 * k, y + 3 * k, x1 - x0, h); g.fillStyle = C; g.fillRect(x0, y, x1 - x0, h);
    g.strokeStyle = bad ? BLOOD : INK; g.lineWidth = 1; g.beginPath(); const w = (x1 - x0) / 60, by = w < 3.4 ? 5 : 1; for (let s = by; s < 60; s += by) { const x = x0 + s * w; g.moveTo(x, y); g.lineTo(x, y + h * (s % 10 ? s % 5 ? .28 : .42 : .62)); } g.stroke();
    const z = Math.max(11.5, api.fs * (pad.narrow ? 1.04 : 1.26)); api.plate(`${q.it.n} in 60 seconds`, (x0 + x1) / 2, y + h * .5, z, bad ? rgba(FAIL) : PAPER, bad ? BLOOD : INK); g.globalAlpha = 1;
  }

  return board(canvas, { ...o, kinds: { bot: [56, bot] },
    under(a) { api = a; const n = read('now'); if (!n) return; at = n.now.x - FAR; for (const q of all('lane:')) belt(q); for (const q of all('light:')) light(q); for (const q of all('wall:')) wall(q); for (const q of all('memory:')) memory(q); for (const q of all('glass:')) glass(q); },
    over(a) { api = a; for (const q of all('lane:')) numbers(q); const q = read('ruler'); if (q) ruler(q); } });
}
/* a small robot. It looks to the left, at the door */
function bot({ g, S: s, P, box, tone, lamp }) {
  box(-13, -11, 0, 26, 22, 20, s.pulse * .5); box(-10, -9, 23, 20, 18, 17, s.pulse * .6); const [x, y] = P(0, 0, 40), up = P(0, 0, 52); g.strokeStyle = tone([150, 176, 204]); g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(up[0], up[1]); g.stroke(); g.fillStyle = s.off ? '#5A646E' : rgba(FAIL, .55 + .45 * Math.sin(s.t * (3 + s.act * 9))); g.beginPath(); g.arc(up[0], up[1], 3.4, 0, 7); g.fill();
  for (const e of [-5, 5]) { const [ex, ey] = P(e, 9, 33); g.fillStyle = lamp(.95); g.beginPath(); g.ellipse(ex, ey, 2.7, 3.3, 0, 0, 7); g.fill(); } g.strokeStyle = lamp(.6); g.lineWidth = 1.6; g.beginPath(); g.moveTo(...P(-5, 9, 27)); g.lineTo(...P(5, 9, 27)); g.stroke();
}
