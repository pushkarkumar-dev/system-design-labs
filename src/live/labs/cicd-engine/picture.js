/* The picture of the CI/CD lab. The shop is a building: utils at the bottom, what uses it stands on top, the web page is the
   roof. Each block carries its fingerprint, 16 small squares worked out from its key: same key, same squares. Below, one
   line for each worker, where the steps lie as bars. In v2 a shelf keeps the old results. story.js and live.js fill scene().
   Drawn here, for this lab alone: the squares, the pegs between the blocks, the shelf, and the hand of the clock. */
import { createStage } from '../../board.js';
import { INK, PAPER, SOFT, YELLOW, clamp, rgba } from '../../ink.js';
import { IDS, STEP, STEPS, print } from './shop.js';

/* [x, y, w, h] of every block */
const DESK = {
  size: [14, 7.3], x0: 1.5, unit: 10.5 / 35, lane: 4.86, high: 1.76, axis: 6.92, ana: [.72, 4.12], fay: [13.15, 3.5], big: 1, shelf: [10.35, .24, 1.9, .39], tile: [1.75, 2.3, 5.25, 6.12, .64],
  at: { utils: [1.5, 3.74, 5.5, .68], stock: [1.5, 2.9, 1.74, .68], prices: [3.38, 2.9, 1.74, .68], users: [5.26, 2.06, 1.74, 1.52], report: [1.5, 2.06, 1.74, .68], cart: [3.38, 2.06, 1.74, .68],
    checkout: [3.38, 1.22, 3.62, .68], web: [3.38, .38, 6.72, .68], styles: [7.22, 1.22, 1.36, 3.2], icons: [8.74, 1.22, 1.36, 3.2] },
};
const PHONE = {
  size: [8, 6.5], x0: .14, unit: 7.3 / 35, lane: 4.04, high: 1.86, axis: 6.1, ana: null, fay: [7.24, 1.6], big: .78, shelf: [6.6, 2.1, 1.36, .34], tile: [.1, 1.8, 4.75, 5.72, .66],
  at: { utils: [.04, 3.14, 4.6, .64], stock: [.04, 2.44, 1.5, .64], prices: [1.59, 2.44, 1.5, .64], users: [3.14, 1.74, 1.5, 1.34], report: [.04, 1.74, 1.5, .64], cart: [1.59, 1.74, 1.5, .64],
    checkout: [1.59, 1.04, 3.05, .64], web: [1.59, .34, 4.89, .64], styles: [4.7, 1.04, .86, 2.74], icons: [5.62, 1.04, .86, 2.74] },
};
const SHORT = { utils: 'util', styles: 'css', icons: 'icon', prices: 'price', stock: 'stock', users: 'user', cart: 'cart', report: 'rep', checkout: 'pay', web: 'web' };
const STONE = new Set(['old', 'done', 'cached']);

/* One moment of a run, at second t: what every block shows. A key can be worked out when everything below is done */
export function moment(run, t) {
  const done = (id) => ['ran', 'cached'].includes(run.spans[id].status) && run.spans[id].to <= t, blocks = {}, bars = [];
  for (const { id, needs } of STEPS) {
    const s = run.spans[id], over = t >= run.total;
    let state = 'wait', p = 0;
    if (s.status === 'skipped') state = !run.passed && over ? 'skip' : 'wait';
    else if (s.from <= t && (s.to > t || (s.to === s.from && t < s.from))) { state = 'run'; p = (t - s.from) / (s.to - s.from || 1); }
    else if (s.to <= t) state = { ran: 'done', cached: 'cached', failed: 'fail', cancelled: 'cancel' }[s.status];
    const known = s.key && needs.every(done);
    blocks[id] = { state, p, bits: known ? print(s.key) : null };
    if (s.status !== 'skipped' && s.from <= t && !(s.status === 'cancelled' && s.from === s.to)) bars.push({ id, lane: s.lane, from: s.from, len: Math.min(t, s.to) - s.from, state });
  }
  return { blocks, bars, lanes: run.lanes, now: Math.min(t, run.total), over: t >= run.total };
}

/* all blocks as the last push left them */
export const still = (prints, more = {}) => ({ blocks: Object.fromEntries(IDS.map((id) => [id, { state: 'old', bits: prints[id] }])), ...more });

/* s: { blocks: { id: { state, bits, p, lit } }, bars, lanes, now, over, shelf: { id: bits }, look: id, fay: { tag, bad }, ana: { tag, busy },
   sends: [{ k, from, to, ms, wait, text }], tiles: { name, old, now, changed: 0..3 }, chain: ids, marks: [{ k, id, text, tone, side }], note, press } */
export function scene(s) {
  const view = ({ narrow }) => {
    const p = narrow ? PHONE : DESK, boxes = [], bricks = [], labels = [], marks = [], axes = [], trays = [];
    for (const id of IDS) {
      const b = s.blocks[id], [x, y, w, h] = p.at[id], st = b.state, chain = s.chain?.includes(id);
      bricks.push({ k: 'blk-' + id, at: [x, y], size: [w, h], solid: STONE.has(st), dim: st === 'skip' || st === 'cancel', hurt: st === 'fail',
        tone: st === 'fail' ? 'fail' : st === 'cached' ? 5 : st === 'run' ? 0 : STONE.has(st) ? undefined : 'plain', heat: st === 'run' ? .9 : st === 'wait' ? .34 : .12,
        focus: st === 'run' || chain || s.look === id, press: s.press ? 'blk:' + id : undefined });
    }
    if (p.ana && s.ana) boxes.push({ k: 'ana', at: p.ana, kind: 'ana', name: 'Ana', size: .84, tag: s.ana.tag, room: 1.3 });
    if (s.fay) boxes.push({ k: 'fay', at: p.fay, kind: 'fay', name: 'Fay', size: p.big, tag: s.fay.tag, room: 1.5 });
    for (const m of s.marks || []) marks.push({ k: m.k, to: 'blk-' + m.id, text: m.text, tone: m.tone, side: m.side || 'top' });

    /* the shelf: one old result for each step that has ever passed */
    if (s.shelf) {
      const [x, y, w, h] = p.shelf, cols = narrow ? 2 : 1;
      labels.push({ k: 'shelfname', at: [x + w / 2, y - (narrow ? .1 : .02)], text: narrow ? 'shelf' : 'old results', align: 'center', tone: 'plain', size: .95 });
      IDS.forEach((id, i) => bricks.push({ k: 'shelf-' + id, at: [x + (i % cols) * w / cols, y + .06 + Math.floor(i / cols) * h], size: [w / cols, h], tone: 'plain', heat: .25, dim: s.shelf[id] === undefined, focus: s.look === id }));
    }

    /* the time line: one row for each worker, and one for what came off the shelf */
    if (s.bars && !s.tiles) {
      const cached = s.version === 2, rows = s.lanes + (cached ? 1 : 0), h = Math.min(.74, p.high / rows), X = (t) => p.x0 + t * p.unit;
      for (let i = 0; i < s.lanes; i++) {
        trays.push({ k: 'lane-' + i, at: [p.x0, p.lane + i * h], size: [35 * p.unit, h * .9], look: 'shelf' });
        if (!narrow && (s.lanes <= 4 || i === 0 || i === s.lanes - 1)) labels.push({ k: 'w-' + i, at: [p.x0 - .14, p.lane + i * h + h * .5 + .09], text: `worker ${i + 1}`, align: 'right', tone: 'plain', size: .86 });
      }
      if (cached) {
        trays.push({ k: 'lane-shelf', at: [p.x0, p.lane + s.lanes * h], size: [35 * p.unit, h * .9], look: 'shelf' });
        if (!narrow) labels.push({ k: 'w-shelf', at: [p.x0 - .14, p.lane + s.lanes * h + h * .5 + .09], text: 'shelf', align: 'right', tone: 'plain', size: .86 });
      }
      let flown = 0;
      for (const bar of s.bars) {
        const off = bar.state === 'cached', y = p.lane + (off ? s.lanes : bar.lane) * h + h * .04;
        if (off) bricks.push({ k: 'bar-' + bar.id, at: [X(bar.from) + .02 + flown++ * .12, y], size: [.07, h * .82], tone: 5, solid: true, from: 'shelf-' + bar.id });
        else bricks.push({ k: 'bar-' + bar.id, at: [X(bar.from), y], size: [Math.max(.05, bar.len * p.unit), h * .82], text: bar.state === 'run' && bar.len < 1.5 ? undefined : narrow ? SHORT[bar.id] : bar.id, short: SHORT[bar.id],
          solid: bar.state === 'done', hurt: bar.state === 'fail', tone: bar.state === 'run' ? 0 : bar.state === 'fail' ? 'fail' : 'plain', dim: bar.state === 'cancel', focus: bar.state === 'run' || s.chain?.includes(bar.id), from: 'blk-' + bar.id });
      }
      axes.push({ k: 'clock', at: [p.x0, p.axis], size: 35 * p.unit, from: 0, to: 35, ticks: [[0, '0'], [10, '10 s'], [20, '20 s'], [30, '30 s']] });
      if (s.over && s.now > 0) labels.push({ k: 'total', at: [Math.min(X(s.now) + .5, p.size[0] - .45), p.lane + h * .5 + .1], text: `${s.now} s`, align: 'center', size: 1.2, plate: 'gold' });
    }

    /* the four things that a key is made of, the old one above the new one */
    if (s.tiles) {
      const [x, w, y1, y2, h] = p.tile, names = [['command', 'command'], ['variables', 'env'], ['own files', 'files'], ['from below', 'below']];
      labels.push({ k: 'tiles', at: [x, y1 - .14], text: `the key of ${s.tiles.name}: kept from last time, and now`, align: 'left', tone: 'plain' });
      names.forEach(([name, short], i) => {
        const changed = s.tiles.changed === i, shown = s.tiles.upto === undefined || i < s.tiles.upto;
        bricks.push({ k: 'old-' + i, at: [x + i * w, y1], size: [w * .94, h], text: name, short, solid: true });
        bricks.push({ k: 'new-' + i, at: [x + i * w, y2], size: [w * .94, h], text: shown ? (changed ? (narrow ? 'other' : `${name}: other`) : name) : '?', short: changed && shown ? 'other' : short, solid: shown && !changed, hurt: shown && changed, tone: shown && changed ? 'fail' : 'plain', heat: .3, focus: shown && changed, tick: shown && !changed });
      });
    }
    const size = p.size;
    return { size, stretch: [.72, 1.45], arc: false, quick: s.quick, boxes, bricks, trays, labels, marks, axes, sends: (s.sends || []).filter((q) => p.ana || q.from !== 'ana').map((q) => ({ ...q })), burst: s.burst, jolt: s.jolt, own: { p, narrow, s } };
  };
  return view;
}

/* one picture that turns into the next: [first], then [ms, state] */
export function seq(first, ...then) { const view = scene(then.length ? then.at(-1)[1] : first); if (then.length) view.phases = [[0, scene(first)], ...then.map(([ms, s]) => [ms, scene(s)])]; return view; }

/* ---------- drawn here ---------- */
const pawn = (c) => [58, ({ g, X, Y, tone, S }) => {
  const h = 40, body = tone(c.map((v) => v * .8), S.pulse * .5); g.lineWidth = .9; g.strokeStyle = 'rgba(255,244,235,.4)'; g.beginPath(); g.moveTo(X - 14, Y); g.quadraticCurveTo(X - 12, Y - h + 8, X, Y - h + 5); g.quadraticCurveTo(X + 12, Y - h + 8, X + 14, Y); g.ellipse(X, Y, 14, 6.4, 0, 0, Math.PI); g.closePath(); g.fillStyle = body; g.fill(); g.stroke();
  g.beginPath(); g.arc(X, Y - h - 5, 10.4, 0, 7); g.fillStyle = tone(c, S.pulse * .5); g.fill(); g.stroke();
}];
const KINDS = { fay: pawn([255, 176, 120]), ana: pawn([150, 188, 232]) };

export function stage(canvas, o) {
  let snap = true, phases = [], since = 0, dt = 0, last = 0; const flips = new Map();
  const board = createStage(canvas, { ...o, kinds: KINDS, under, over }), set = board.set;
  board.set = (view, how = {}) => { snap = !!how.instant; phases = view.phases && !how.instant && !o.calm ? view.phases.slice(1) : []; since = 0; set(phases.length ? view.phases[0][1] : view, how); };
  return board;

  /* a peg from every block to what it stands on. Yellow: the longest chain */
  function under(api) {
    const { g, pad, where, view } = api, me = view.own; if (!me) return;
    dt = clamp(pad.time - last, 0, .05); last = pad.time; since += dt * 1000;
    let next; while (phases.length && since >= phases[0][0]) next = phases.shift()[1];
    if (next) { set(next); return; }
    const chain = me.s.chain || [];
    for (const { id, needs } of STEPS) for (const need of needs) {
      const a = where('blk-' + need), b = where('blk-' + id); if (!a || !b) continue;
      const lo = Math.max(a.x, b.x), hi = Math.min(a.x + a.w, b.x + b.w), over = hi - lo > 12, ax = over ? (lo + hi) / 2 : a.x + a.w / 2 + (b.x > a.x ? 1 : -1) * a.w * .36, bx = over ? ax : clamp(ax, b.x + 8, b.x + b.w - 8);
      const long = chain.includes(need) && chain[chain.indexOf(need) + 1] === id;
      for (const [width, color] of [[7, 'rgba(5,9,14,.8)'], [long ? 3.6 : 2.4, long ? YELLOW : 'rgba(150,190,228,.7)']]) { g.lineWidth = width * pad.k; g.strokeStyle = color; g.lineCap = 'round'; g.beginPath(); g.moveTo(ax, a.y + 2); g.lineTo(bx, b.y + b.h - 2); g.stroke(); }
      g.lineCap = 'butt';
    }
  }

  /* 16 squares. When the key is another one, they turn over one after the other */
  function squares(api, id, bits, x, y, c, ink) {
    const { g, pad } = api, key = id; let f = flips.get(key);
    if (!f || f.bits !== bits) { f = { bits, was: f?.bits ?? null, at: f && !snap && !pad.calm ? pad.time : -9 }; flips.set(key, f); }
    for (let i = 0; i < 16; i++) {
      const turned = pad.time - f.at > i * .03, v = turned ? f.bits : f.was, on = v != null && (v >> i) & 1, sx = x + (i % 4) * c, sy = y + Math.floor(i / 4) * c, grow = clamp((pad.time - f.at - i * .03) / .18, 0, 1), s = (c - 1) * (turned && f.at > 0 ? .3 + .7 * grow : 1);
      g.fillStyle = on ? rgba(ink, .96) : rgba(ink, v == null ? .09 : .17); g.fillRect(sx + (c - 1 - s) / 2, sy + (c - 1 - s) / 2, s, s);
    }
    if (bits == null) { g.fillStyle = rgba(ink, .85); pad.font(800, Math.max(10.6, c * 3.2)); g.textAlign = 'center'; g.fillText('?', x + c * 2, y + c * 3.1); }
  }

  function over(api) {
    const { g, pad, X, Y, U, V, where, view, fs, plate } = api, me = view.own; if (!me) return; const { p, narrow, s } = me;
    const dark = [21, 32, 43], light = [236, 242, 248];
    for (const id of IDS) {
      const r = where('blk-' + id), b = s.blocks[id]; if (!r) continue;
      const stone = STONE.has(b.state), ink = stone ? dark : light, alpha = b.state === 'skip' || b.state === 'cancel' ? .55 : 1;
      if (b.state === 'run') { g.fillStyle = 'rgba(190,222,255,.32)'; g.fillRect(r.x + 1, r.y + r.h - 7 * pad.k, (r.w - 8) * clamp(b.p, 0, 1), 5 * pad.k); }
      let size = fs * (narrow ? .98 : 1.04); const name = id; pad.font(700, size); let tw = g.measureText(name).width;
      const c = Math.max(3, Math.min(Math.floor(r.h * .66 / 4), narrow ? 3 : Math.min(9, 7 * pad.k))), gap = narrow ? 3 : 7;
      /* side by side. Only a tall block that is too narrow has the squares above the name */
      const low = r.h < c * 4 + size + 10, side = low || tw + c * 4 + gap + 8 < r.w;
      g.globalAlpha = alpha;
      let tx, ty;
      if (side) { const room = r.w - 6 - c * 4 - gap; if (tw > room) { size = Math.max(10.6, size * room / tw); pad.font(700, size); tw = g.measureText(name).width; } const left = r.x + Math.max(2, (r.w - 4 - (c * 4 + gap + tw)) / 2); squares(api, id, b.bits, left, r.y + r.h / 2 - c * 2 + 1, c, ink); tx = left + c * 4 + gap + tw / 2; ty = r.y + r.h / 2 + size * .38 + 1; }
      else { squares(api, id, b.bits, r.x + (r.w - 4) / 2 - c * 2, r.y + r.h / 2 - c * 4 - 2, c, ink); tx = r.x + (r.w - 4) / 2; ty = r.y + r.h / 2 + size + 4; }
      pad.font(700, size); g.textAlign = 'center';
      if (!stone) { g.lineJoin = 'round'; g.lineWidth = size * .22; g.strokeStyle = 'rgba(6,11,17,.85)'; g.strokeText(name, tx, ty); }
      g.fillStyle = rgba(ink); g.fillText(name, tx, ty);
      /* a lid over what came off the shelf */
      if (b.state === 'cached') { g.fillStyle = 'rgba(21,32,43,.5)'; g.beginPath(); g.moveTo(r.x + 2, r.y + 4); g.lineTo(r.x + 13 * pad.k, r.y + 4); g.lineTo(r.x + 2, r.y + 4 + 11 * pad.k); g.closePath(); g.fill(); }
      g.globalAlpha = 1;
    }
    /* the shelf: name and squares */
    if (s.shelf) for (const id of IDS) {
      const r = where('shelf-' + id); if (!r) continue; const bits = s.shelf[id], c = Math.max(3, Math.min(Math.floor(r.h * .76 / 4), narrow ? 4 : 6));
      g.globalAlpha = bits === undefined ? .35 : 1;
      if (narrow) squares(api, 'shelf-' + id, bits ?? null, r.x + (r.w - c * 4) / 2, r.y + (r.h - c * 4) / 2, c, light);
      else { squares(api, 'shelf-' + id, bits ?? null, r.x + 8, r.y + (r.h - c * 4) / 2, c, light); pad.words(id, r.x + 8 + c * 4 + 8, r.y + r.h / 2 + fs * .34, 600, fs * .92, bits === undefined ? SOFT : PAPER); }
      g.globalAlpha = 1;
    }
    if (s.tiles) { const [x, w, y1, y2, h] = p.tile; for (const [y, bits, k] of [[y1, s.tiles.old, 'tile-old'], [y2, s.tiles.upto === undefined || s.tiles.upto > 3 ? s.tiles.now : null, 'tile-new']]) { const c = narrow ? 5 : 8 * pad.k, cx = narrow ? X(p.size[0]) - c * 4 - 3 : X(x + w * 4) + 10; squares(api, k, bits, cx, Y(y) + V(h) / 2 - c * 2, c, light); } }
    /* the hand of the clock */
    else if (s.bars && !s.over && s.now > 0) { const x = X(p.x0 + s.now * p.unit), y = Y(p.lane) - 4; g.fillStyle = PAPER; g.fillRect(x - .8, y, 1.6, Y(p.axis) - y); plate(`${Math.floor(s.now)} s`, x, y - 8 * pad.k, fs * .92, '#24313E', PAPER); }
    if (s.note) plate(s.note, narrow ? pad.W / 2 : X(5.75), Y(p.lane + .75), fs * 1.08, PAPER, INK);
  }
}
