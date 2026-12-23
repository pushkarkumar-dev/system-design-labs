/* The picture of the observability lab: three services under each other, and to the right of each what the version keeps
   of a request. story.js and live.js fill the same scene(). Colour is the person: Fay is orange, Gus is violet, and
   everybody else is blue. Whoever loses the name looks like everybody else. Drawn here, for this lab alone: a stopwatch, the
   dial of an old radio (v0), the numbers under the bars (v1), the thread (v3), and the rows of a mission that pile up. */
import { createStage } from '../../board.js';
import { INK, PAPER, PINK, BLOOD, SOFT, clamp, rgba } from '../../ink.js';
import { BORDERS, SERVICES, own } from './watch.js';

export const ms = (n) => `${n < 100 && n % 1 ? n.toFixed(1) : Math.round(n).toLocaleString('en-US')} ms`;
export const many = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0).replace('.0', '')} M` : n >= 1e4 ? `${Math.round(n / 1000)}k` : Math.round(n).toLocaleString('en-US'));
export const some = (n, one) => `${n < 1e6 ? Math.round(n).toLocaleString('en-US') : many(n)} ${one}${n === 1 ? '' : 's'}`;
const NAME = { gateway: 'Gateway', orders: 'Orders', stock: 'Stock' }, KIND = { gateway: 'door', orders: 'app', stock: 'files' }, SKIN = { fay: [255, 176, 120], gus: [205, 172, 255] };
export const TINT = { fay: 1, gus: 3 }, CALL = { fay: 'Fay', gus: 'Gus' };
const DESK = { size: [14, 7.3], people: 1.05, shop: 3.2, x: 4.9, w: 8.8, floor: [1.72, 4, 6.28], big: .84, who: .84, slots: 6, high: 1.3, card: 1.1, foot: .14 };
const PHONE = { size: [8, 6.5], people: .74, shop: 2.12, x: 3.1, w: 4.75, floor: [1.4, 3.46, 5.52], big: .74, who: .6, slots: 3, high: 1.24, card: .9, foot: .06 };

/* where a time stands on the scale: twelve columns, one for each bar */
export const timeAt = (c) => { const i = Math.floor(clamp(c, 0, 11.999)), lo = BORDERS[i - 1] ?? 1, hi = BORDERS[i] ?? 30000; return lo * (hi / lo) ** (c - i); };
export function column(t) { const at = BORDERS.findIndex((b) => t <= b), i = at < 0 ? BORDERS.length : at, lo = BORDERS[i - 1] ?? 1, hi = BORDERS[i] ?? 30000; return i + clamp(Math.log(t / lo) / Math.log(hi / lo), 0, 1); }

/* s: { act, ring, tag: per service. look: the service to look at. crowd, fay, gus: { tag, focus, busy, dim }. sends: { mark: service } flies to what is kept.
        watch: { ms, over }, a stopwatch that runs there in real time. keep, search: words above. dial: { mean, wrong, wait }: the pointers move `wait` seconds later. bars: { count, bad, half, mark, tint, press }.
        lines: { gateway: [{ k, text, sub, tone, slot }] }, shelf: words per service. lanes: [{ who, spans, lost }], clock. threads: [{ who, keys }]. marks } */
export function scene(s) {
  const view = draw(s), { was, when } = s.bars || {}; if (!was) return view;
  /* first the lights, and then every bar rises when its light arrives */
  const at = (ms) => draw({ ...s, bars: { ...s.bars, now: Object.fromEntries(SERVICES.map((k) => [k, when[k] <= ms ? s.bars.count[k] : was[k]])) } });
  view.phases = [0, ...new Set(Object.values(when).sort((a, b) => a - b))].map((ms) => [ms, at(ms)]); return view;
}
const draw = (s) => ({ narrow }) => {
  const p = narrow ? PHONE : DESK, { x, w, floor, high, foot } = p, boxes = [], wires = [], bricks = [], trays = [], labels = [], marks = [], axes = [], both = !!s.bars && !!s.lines, cable = (from, to, more) => wires.push({ from, to, flow: 0, ...more });
  if (s.crowd) { boxes.push({ k: 'crowd', at: [p.people, floor[0]], kind: 'people', name: 'Customers', short: 'People', size: p.big, act: .4, tag: s.crowd.tag, dim: s.crowd.dim, room: narrow ? 1.1 : 2 }); cable('crowd', 'gateway', { flow: s.crowd.flow, dim: s.crowd.dim }); }
  for (const [k, row] of [['fay', 1], ['gus', 2]]) if (s[k]) { boxes.push({ k, at: [p.people, floor[row]], kind: k, name: CALL[k], size: p.who, tag: s[k].tag, focus: s[k].focus, dim: s[k].dim }); cable(k, 'gateway', { dim: !s[k].busy }); }
  SERVICES.forEach((k, i) => boxes.push({ k, at: [p.shop, floor[i]], kind: KIND[k], name: NAME[k], size: p.big, act: s.act?.[k] ?? .2, ring: s.ring?.[k] ?? 0, ringTone: s.ringTone ?? 'ask', tag: s.tag?.[k], focus: s.look === k, room: narrow ? 1.35 : 1.9 }));
  cable('gateway', 'orders', { flow: s.flow }); cable('orders', 'stock', { flow: s.flow });

  /* ---------- v1, and the left part of v3: bars. Fast ones on the left, slow ones on the right ---------- */
  const bw = both ? w * (narrow ? .46 : .43) : w, col = bw / 12, base = (i) => floor[i] + foot;
  if (s.bars) SERVICES.forEach((k, i) => {
    const half = s.bars.half ?? 40; trays.push({ k: 't-' + k, at: [x, base(i) - high], size: [bw, high], slots: [12, 1], look: 'panel', inset: 0, dim: s.bars.dim });
    s.bars.count[k].forEach((full, c) => {
      if (!full) return; const n = s.bars.now ? s.bars.now[k][c] : full, bad = s.bars.bad?.[k][c] || 0, tall = n ? .24 + (high - .72) * n / (n + half) : .03, at = [x + c * col + col * .06, base(i) - tall], lone = c > 5, key = `b-${k}-${c}`;
      bricks.push({ k: key, at, size: [col * .88, tall], tone: lone ? s.bars.tint ?? 0 : 0, heat: lone ? 1 : .8, focus: lone && s.bars.mark === k, dim: s.bars.dim, press: lone && s.bars.press ? 'bar:' + k : undefined });
      if (bad) { bricks.push({ k: `x-${k}-${c}`, at: [at[0], at[1] - .24], size: [col * .88, .24], hurt: true, tone: 'fail' }); if (!s.bars.quiet) marks.push({ k: `f-${k}`, to: `x-${k}-${c}`, text: narrow ? `${many(bad)} bad` : `${many(bad)} failed`, tone: 'bad', side: c > 5 ? 'left' : 'right' }); }
      else if (!both || !narrow) labels.push({ k: 'n-' + key, at: [at[0] + col * .44, at[1] - .1], value: n, show: (v) => (v < .5 ? '' : many(v)), size: both ? .86 : 1, dim: s.bars.dim });
    });
  });

  /* ---------- v2, and the right part of v3: lines ---------- */
  const lx = both ? x + bw + .22 : x, lw = both ? w - bw - .22 : w, slots = both ? (narrow ? 1 : 3) : p.slots, h = p.card;
  if (s.lines) SERVICES.forEach((k, i) => {
    const under = base(i) - .1, cw = lw / slots; trays.push({ k: 'l-' + k, at: [lx, under - h], size: [lw, h], slots: [slots, 1], look: 'shelf', dim: s.lines.dim });
    for (const [c, r] of (s.lines[k] || []).entries()) { const at = r.slot ?? c; if (at < slots || r.slot !== undefined) bricks.push({ k: r.k, at: [lx + cw * at + (at >= slots ? 1.4 : 0), under - h], size: [cw * (slots === 1 ? .9 : 1), h], solid: !r.open, text: narrow && !both && r.slow ? r.slow : r.text, short: r.short, sub: r.sub, tone: r.tone, hurt: r.hurt, focus: r.focus, dim: r.dim || at >= slots, from: s.quick && both ? undefined : k }); }
    if (s.shelf) labels.push({ k: 'c-' + k, at: [lx + lw, under + (narrow ? .44 : .42)], text: s.shelf[k], align: 'right', size: .96, tone: 'plain', weight: 600 });
  });

  /* ---------- v3: the pieces of a trace on one clock. Stone is work, glass is waiting ---------- */
  if (s.lanes) {
    const n = s.lanes.length, T = s.clock || 2000, lh = n > 1 ? high * .47 : high * .72, least = narrow ? .13 : .1;
    s.lanes.forEach(({ who, spans, lost = [] }, j) => { const from = Math.min(...spans.map((r) => r.time)); for (const r of [...spans, ...lost]) {
      const i = SERVICES.indexOf(r.service), mine = own(spans, r), stray = lost.includes(r), y = base(i) - high + (n > 1 ? .02 + j * (lh + .05) : high * .2), k = `${who}-${r.service}`, full = Math.max(least, w * r.ms / T), work = Math.max(least, w * mine / T), at = [Math.min(x + w * (r.time - from) / T, x + w - full), y], much = mine > r.ms / 2, bad = r.status >= 500 && much, tone = stray ? 'plain' : TINT[who];
      if (!much) bricks.push({ k: k + '-all', at, size: [full, lh], tone, heat: .3, text: `waits ${ms(r.ms - mine)}`, short: 'waits', from: k });
      bricks.push({ k, at, size: [work, lh], tone, solid: true, hurt: bad, text: much ? (stray ? 'a trace of its own' : `${bad ? 'crashes after' : 'works'} ${ms(mine)}`) : undefined, short: stray ? 'alone' : bad ? 'crashes' : 'works', from: r.service, focus: s.look === r.service && !stray && n === 1 });
      if (full < 1) labels.push({ k: 'w-' + k, at: [at[0] - .14, y + lh * .5 + .1], text: `works ${ms(mine)}`, align: 'right', size: .94, tone });
    } });
    axes.push({ k: 'clock', at: [x, floor[2] + foot + (narrow ? .14 : .2)], size: w, from: 0, to: T, ticks: (narrow || T < 100 ? [0, T / 2, T] : [0, T / 4, T / 2, T * .75, T]).map((v) => [v, narrow && T >= 1000 ? `${v / 1000} s` : v === T ? ms(v) : v.toLocaleString('en-US')]) });
  }
  if (s.keep) labels.push({ k: 'keep', at: [x + w, narrow ? 6.42 : .3], text: s.keep, align: 'right', tone: 'plain' });
  if (s.search) labels.push({ k: 'search', at: [x, .3], text: s.search, align: 'left', plate: 'gold' });
  for (const m of s.marks || []) if (!(narrow && m.wide)) marks.push(typeof m.to === 'number' ? { ...m, to: [x + m.to * w / 12, base(m.row) + (m.side === 'top' ? -high : .02)] } : m);
  const aim = (k) => (s.dial ? [x + column(s.dial.mean[k] || 1) * w / 12, base(SERVICES.indexOf(k)) - high * .5] : s.bars && !both ? `b-${k}-1` : 'l-' + k), sends = (s.sends || []).filter((q) => !q.mark || s.dial || s.bars || s.lines).map((q) => (q.mark ? { ...q, from: q.mark, to: aim(q.mark), tone: 'back' } : q));
  return { size: p.size, stretch: [.7, 1.45], arc: s.arc, quick: s.quick, boxes, wires, bricks, trays, labels, marks, axes, sends, burst: s.burst, jolt: s.jolt, crash: s.crash, own: { p, narrow, watch: s.watch, dial: s.dial, scale: !!s.bars && !both && !s.pile, threads: s.threads, pile: s.pile } };
};

/* ---------- drawn here ---------- */
const KINDS = Object.fromEntries(Object.entries(SKIN).map(([k, c]) => [k, [58, ({ g, X, Y, tone, S }) => {
  const h = 40, body = tone(c.map((v) => v * .8), S.pulse * .5); g.lineWidth = .9; g.strokeStyle = 'rgba(255,244,235,.4)'; g.beginPath(); g.moveTo(X - 14, Y); g.quadraticCurveTo(X - 12, Y - h + 8, X, Y - h + 5); g.quadraticCurveTo(X + 12, Y - h + 8, X + 14, Y); g.ellipse(X, Y, 14, 6.4, 0, 0, Math.PI); g.closePath(); g.fillStyle = body; g.fill(); g.stroke();
  g.beginPath(); g.arc(X, Y - h - 5, 10.4, 0, 7); g.fillStyle = tone(c, S.pulse * .5); g.fill(); g.stroke();
}]]));

/* top and height of a dial, in units */
const band = (p, i) => [p.floor[i] + p.foot - p.high + .3, p.high - .3];

export function stage(canvas, o) {
  let snap = true, last = 0, dt = 0, ran = 0, pushed = 0, heap = 0, phases = [], since = 0; const soft = {}, kept = {}, needle = {};
  const board = createStage(canvas, { ...o, kinds: KINDS, under, over }), set = board.set; board.set = (view, how = {}) => { if (how.instant) snap = true; phases = view.phases && !how.instant ? view.phases.slice(1) : []; since = 0; set(phases.length ? view.phases[0][1] : view, how); }; return board;

  /* a part fades in and out, and keeps its last numbers while it goes */
  function part(k, now) { if (now) kept[k] = now; const want = now ? 1 : 0; soft[k] = snap || soft[k] === undefined ? want : soft[k] + (want - soft[k]) * (1 - Math.exp(-dt * 9)); return soft[k] > .01 && kept[k] ? [kept[k], soft[k]] : [null, 0]; }

  function under(api) {
    const { g, pad, X, Y, V, fs, view } = api, me = view.own; if (!me) return; dt = clamp(pad.time - last, 0, .05); last = pad.time; if (pad.calm) snap = true; const { p } = me; since += dt * 1000; let next; while (phases.length && (pad.calm || since >= phases[0][0])) next = phases.shift()[1]; if (next) set(next);
    const numbers = (y, a) => { g.globalAlpha = a; BORDERS.forEach((b, i) => { if (me.narrow && ![1, 4, 7, 10].includes(i)) return; const ten = [10, 100, 1000, 10000].includes(b); pad.words(b < 1000 ? `${b}${ten ? ' ms' : ''}` : `${b / 1000}${ten ? ' s' : ''}`, X(p.x + (i + 1) * p.w / 12), y, ten ? 600 : 500, fs * .92, SOFT, 'center'); }); g.globalAlpha = 1; };
    const [dial, a] = part('dial', me.dial); if (dial) p.floor.forEach((_, i) => {
      const [top, high] = band(p, i), x = X(p.x), w = X(p.x + p.w) - x, y = Y(top), h = V(high), n = needle[SERVICES[i]], lit = n && !snap ? clamp(Math.abs(n.v) * .06, 0, .6) : 0; g.globalAlpha = a;
      const glass = g.createLinearGradient(0, y, 0, y + h); glass.addColorStop(0, `rgb(${30 + lit * 40},${50 + lit * 60},${70 + lit * 70})`); glass.addColorStop(.5, `rgb(${19 + lit * 16},${33 + lit * 26},${47 + lit * 34})`); glass.addColorStop(1, '#0B141D'); g.fillStyle = glass; g.beginPath(); g.roundRect(x, y, w, h, 9 * pad.k); g.fill(); g.lineWidth = 1.4; g.strokeStyle = 'rgba(160,190,220,.45)'; g.stroke();
      g.fillStyle = 'rgba(236,244,252,.06)'; g.beginPath(); g.roundRect(x + 3, y + 3, w - 6, h * .26, 7 * pad.k); g.fill(); for (let q = 1; q < 48; q++) { const big = q % 4 === 0, tx = x + w * q / 48; g.fillStyle = `rgba(182,206,230,${big ? .8 : .3})`; g.fillRect(tx - .7, y + h * .1, 1.4, h * (big ? .36 : .18)); } g.globalAlpha = 1; numbers(y + h * .84, a);
    });
    /* the stopwatch: two seconds take two seconds */
    const [clock, c] = part('watch', me.watch); if (clock) {
      if (snap || clock.ms < ran) ran = clock.ms; else ran = Math.min(clock.ms, ran + dt * 1000); const x = X(p.x + p.w / 2), y = Y(p.floor[1] - p.high * .16), r = Math.min(V(2.62), X(p.w) - X(0), 190 * pad.k) * (me.narrow ? .86 : 1), going = !clock.over, turn = (v) => v / 1000 * Math.PI * 2 - Math.PI / 2, ring = (q, w, col) => { g.lineWidth = w; g.strokeStyle = col; g.beginPath(); g.arc(x, y, q, 0, 7); g.stroke(); };
      g.globalAlpha = c; g.fillStyle = '#2C4257'; g.beginPath(); g.roundRect(x - r * .1, y - r * 1.2, r * .2, r * .22, r * .04); g.fill(); g.save(); g.translate(x, y); g.rotate(.72); g.beginPath(); g.roundRect(-r * .065, -r * 1.13, r * .13, r * .14, r * .03); g.fill(); g.restore();
      const face = g.createRadialGradient(x - r * .3, y - r * .4, r * .1, x, y, r); face.addColorStop(0, '#223A50'); face.addColorStop(1, '#101C28'); g.fillStyle = face; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); ring(r, r * .055, '#3B556E'); ring(r * 1.02, 1.2 * pad.k, 'rgba(210,228,245,.5)');
      for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2, big = i % 10 === 0, q = r * (big ? .8 : .86); g.lineWidth = (big ? 2.2 : 1.1) * pad.k; g.strokeStyle = `rgba(190,212,234,${big ? .9 : .45})`; g.beginPath(); g.moveTo(x + Math.cos(a) * q, y + Math.sin(a) * q); g.lineTo(x + Math.cos(a) * r * .92, y + Math.sin(a) * r * .92); g.stroke(); }
      const col = going ? '255,198,40' : '236,244,252'; g.lineCap = 'round'; g.lineWidth = r * .045; if (ran >= 1000) { g.strokeStyle = `rgba(${col},.34)`; g.beginPath(); g.arc(x, y, r * .7, 0, 7); g.stroke(); } if (ran > 4) { g.strokeStyle = `rgba(${col},.95)`; g.beginPath(); g.arc(x, y, r * .7, -Math.PI / 2, turn(ran % 1000 || 1000)); g.stroke(); }
      const a = turn(ran); g.lineWidth = r * .03; g.strokeStyle = rgba([236, 244, 252]); g.beginPath(); g.moveTo(x + Math.cos(a) * r * .62, y + Math.sin(a) * r * .62); g.lineTo(x + Math.cos(a) * r * .9, y + Math.sin(a) * r * .9); g.stroke(); g.lineCap = 'butt';
      pad.words(Math.round(ran).toLocaleString('en-US'), x, y + r * .1, 800, r * .36, PAPER, 'center'); pad.words('ms', x, y + r * .38, 600, Math.max(fs, r * .15), SOFT, 'center'); g.globalAlpha = 1;
    }
    const [scale, b] = part('scale', me.scale || null); if (scale) p.floor.forEach((f) => numbers(Y(f + p.foot) + fs * 1.22, b));
  }

  function over(api) {
    const { g, pad, X, Y, V, fs, view, where, tone } = api, me = view.own; if (!me) return; const { p } = me;
    /* v0: the pointer hangs on a spring, and every light gives it a little push */
    const [dial, a] = part('needle', me.dial), push = !!dial?.push && dial.push !== pushed; if (push) pushed = dial.push; if (dial) SERVICES.forEach((k, i) => {
      const n = needle[k] ??= { at: 0, v: 0 }; if (push && i === 2 - pushed % 3) n.v += .9; if (n.mean !== dial.mean[k]) { n.hold = n.mean && dial.wait ? dial.wait + (2 - i) * .12 : 0; n.mean = dial.mean[k]; } if (!snap && (n.hold -= dt) > 0) n.goal ??= 0; else n.goal = dial.mean[k] ? column(dial.mean[k]) : 0; const want = n.goal; if (snap) { n.at = want; n.v = 0; } else { n.v += ((want - n.at) * 70 - n.v * 9) * dt; n.at += n.v * dt; } if (!dial.mean[k]) return;
      const [top, high] = band(p, i), x = X(p.x + clamp(n.at, 0, 12) * p.w / 12), y = Y(top), h = V(high) * .6, s = pad.k; g.globalAlpha = a; g.fillStyle = 'rgba(4,8,13,.75)'; g.fillRect(x - 3.4 * s, y - 2 * s, 6.8 * s, h + 3 * s); g.fillStyle = PAPER; g.fillRect(x - 1.7 * s, y - 2 * s, 3.4 * s, h + 1.4 * s); g.beginPath(); g.moveTo(x - 7 * s, y - 9 * s); g.lineTo(x + 7 * s, y - 9 * s); g.lineTo(x, y + 2 * s); g.closePath(); g.fill();
      const there = Math.abs(n.at - column(dial.mean[k])) < .12; pad.plate(ms(there ? dial.mean[k] : timeAt(n.at)), clamp(x, X(p.x) + 30 * s, X(p.x + p.w) - 30 * s), y - 18 * s, fs * 1.06, dial.wrong === k ? PINK : PAPER, dial.wrong === k ? BLOOD : INK); g.globalAlpha = 1;
    });
    /* v3: a thread from every piece to the one it called. It hangs a little, like a real one */
    (me.threads || []).forEach(({ who, keys, loose }, lane) => {
      const T = tone(TINT[who] ?? 'plain'), dots = [], room = (18 + lane * 20) * pad.k; g.lineCap = 'round';
      for (let i = 1; i < keys.length; i++) {
        const A = where(keys[i - 1]), B = where(keys[i]); if (!A || !B) continue; const flat = Math.abs(B.y - A.y) < 60 * pad.k && B.x > A.x + A.w, bx = B.x + Math.min(B.w / 2, room), ax = clamp(bx, A.x + 5, A.x + Math.max(5, A.w - 5)), from = flat ? [A.x + A.w / 2, A.y + 3 * pad.k] : [ax, A.y + A.h], to = flat ? [B.x + 3 * pad.k, B.y + B.h * .45] : [bx, B.y], mid = flat ? [(from[0] + to[0]) / 2, Math.min(from[1], to[1]) - 10 * pad.k] : [(from[0] + to[0]) / 2 + 13 * pad.k, (from[1] + to[1]) / 2 + 6 * pad.k];
        for (const [lw, c] of [[5.4, 'rgba(5,9,14,.85)'], [2.5, rgba(T)]]) { g.lineWidth = lw * pad.k; g.strokeStyle = c; g.beginPath(); g.moveTo(...from); g.quadraticCurveTo(...mid, ...to); g.stroke(); } dots.push(from, to);
      }
      /* the end that nobody holds */
      if (loose) { const A = where(loose); if (A) { const sx = A.x + A.w / 2, sy = A.y + (A.h > 60 ? A.h * .5 : 3), swing = Math.sin(pad.time * 1.7) * 4 * pad.k; for (const [lw, c] of [[5.4, 'rgba(5,9,14,.85)'], [2.5, rgba(T)]]) { g.lineWidth = lw * pad.k; g.strokeStyle = c; g.beginPath(); g.moveTo(sx, sy); g.bezierCurveTo(sx + 40 * pad.k, sy - 16 * pad.k, sx + 62 * pad.k, sy + 4 * pad.k, sx + 58 * pad.k + swing, sy + 40 * pad.k); g.stroke(); } dots.push([sx, sy]); } }
      for (const [x, y] of dots) { g.beginPath(); g.arc(x, y, 4.2 * pad.k, 0, 7); g.fillStyle = 'rgba(5,9,14,.85)'; g.fill(); g.beginPath(); g.arc(x, y, 2.9 * pad.k, 0, 7); g.fillStyle = rgba(T); g.fill(); } g.lineCap = 'butt';
    });
    /* a mission: twelve numbers for every name and service. The rows pile up from below, until nothing else can be seen */
    const [pile, q] = part('pile', me.pile); if (pile) {
      const s = pad.k, h = (me.narrow ? 15 : 19) * Math.max(1, s), x = X(p.x) - 8 * s, w = X(p.x + p.w) - x + 8 * s, all = Math.ceil(pad.H / h), n = Math.min(1, pile.rows / pile.of) * all; heap = snap ? n : heap + (n - heap) * (1 - Math.exp(-dt * 14)); const name = w * (me.narrow ? .34 : .2), cell = (w - name - 6 * s) / 12, z = Math.min(fs, h * .72); g.globalAlpha = q; g.fillStyle = '#0E1822'; g.fillRect(x, pad.H - Math.min(all, heap) * h, w, pad.H);
      for (let j = 0; j < Math.min(all, heap); j++) { const part = clamp(heap - j, 0, 1), y = pad.H - (j + 1) * h - (1 - part) * 60 * s; g.globalAlpha = q * part; g.fillStyle = j % 2 ? '#1B2C3C' : '#203446'; g.fillRect(x, y, w, h - 1.4); g.fillStyle = 'rgba(160,190,220,.5)'; g.fillRect(x, y, w, 1); pad.words(pile.name(j), x + 7 * s, y + h * .72, 600, z, PAPER); for (let c = 0; c < 12; c++) { const one = c === 1; g.fillStyle = one ? 'rgba(127,184,236,.75)' : 'rgba(8,14,21,.55)'; g.fillRect(x + name + c * cell, y + 2.4, cell - 2 * s, h - 5.4); if (!me.narrow) pad.words(one ? '1' : '0', x + name + (c + .5) * cell - s, y + h * .72, 600, z * .9, one ? PAPER : SOFT, 'center'); } }
      g.globalAlpha = q; pad.plate(`${pile.numbers.toLocaleString('en-US')} numbers`, x + w / 2, Y(p.floor[1]) - V(p.high) * .5, fs * (me.narrow ? 1.35 : 1.9), PINK, BLOOD); g.globalAlpha = 1;
    } else heap = 0;
    snap = false;
  }
}
