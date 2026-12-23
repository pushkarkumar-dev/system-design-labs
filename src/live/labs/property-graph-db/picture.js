/* The picture of the graph database. The people and the lines of the list are things of the board (board.js). What is drawn
   here: the arrows between people, the light that reads, the 1,000 strangers, the answer, and the city with its roads and
   water. A number is counted by the light, so it never comes before the thing that makes it. */
import { createStage } from '../../board.js';
import { INK, PAPER, SOFT, YELLOW, clamp, lerp } from '../../ink.js';
import { CITIES, NAMES, cheapest, lasts, place } from './graph.js';

/* ---------- where things stand ---------- */
export const layout = (narrow) => (narrow ? {
  narrow, size: [9, 6.5], people: [[3.3, 2.3], [4.6, 1.2], [6.1, 2.75], [7.3, 1.35], [8.4, 2.75]], list: { at: [.05, .45], w: 2.35, h: .44 },
  piece: { w: 1.2, h: .42, down: 1.1 }, counters: [[1.2, 4.55], [1.2, 5.85]], crowd: { at: [2.8, 4.55], w: 6, rows: 2, per: 18 }, answer: { at: [2.5, 5.85], w: .92, h: .6 }, card: [.15, .5, 2.2, .75],
  city: [[.9, 3.5], [2.7, 1.35], [6.3, 1.35], [8.1, 3.5], [4.5, 5.2]], tally: [[1.4, 5.85], [1.4, .55]], net: [4.5, 2.95, 3.6, 2.25],
} : {
  narrow, size: [14, 7.4], people: [[4.5, 2.7], [6.6, 1.2], [8.8, 3.1], [11, 1.65], [13, 3.15]], list: { at: [.2, .6], w: 2.85, h: .55 },
  piece: { w: 1.75, h: .46, down: 1.1 }, counters: [[1.6, 6.05], [1.6, 7.05]], crowd: { at: [3.9, 4.95], w: 9.6, rows: 2, per: 30 }, answer: { at: [3.9, 6.45], w: 1.38, h: .66 }, card: [.3, .65, 2.65, .9],
  city: [[1.9, 3.9], [4.9, 1.75], [9.1, 1.75], [12.1, 3.9], [7, 6.15]], tally: [[1.7, 6.55], [12.2, 6.55]], net: [7.6, 3.75, 4.6, 3.05],
});
const NET_NAMES = 'ABCDEFGH';
export const netAt = (L, i) => { const [cx, cy, rx, ry] = L.net, [x, y] = [[-1, 0], [-.66, -.72], [-.2, -1], [.45, -.9], [-.45, .9], [.2, 1], [.66, .72], [1, 0]][i]; return [cx + x * rx, cy + y * ry]; };

/* the water: what each version of the search has found out when the water stands at `level` */
export function flood(city) {
  const { roads, from = 0, to = 3, how = {} } = city, found = cheapest(roads, 3, from, to, how), done = new Map([...found.left.map((x) => [x.node, x.cost]), ...(found.way ? [[to, found.way.cost]] : [])]);
  return { found, done, top: found.way ? found.way.cost : Math.max(1, ...done.values()) };
}
export function known(city, level) {
  const { roads, how = {} } = city, { found, done } = flood(city), reached = [...done].filter(([, c]) => c <= level + 1e-6), guess = new Map(); let read = 0, left = 0;
  for (const [node, cost] of found.left.map((x) => [x.node, x.cost])) if (cost <= level + 1e-6) { left++; for (const r of roads) if (r[0] === node) { read++; if (!guess.has(r[1]) || (!how.seen && cost + r[2] < guess.get(r[1]))) guess.set(r[1], cost + r[2]); } }
  return { done: new Map(reached), guess, read, left };
}

export function createPicture(canvas, o = {}) {
  let api, clock = { run: null, t: 0, at: null }, strangers = { a: 0, at: null }, cut = { a: null, at: null }, still = !!o.calm;
  const L = () => layout(api.pad.narrow);
  /* how many seconds of this picture have passed. Under traffic the machine says it, in a story the stage counts */
  function time(run, given, length) {
    if (given !== undefined) return given;
    const now = api.pad.time;
    if (clock.run !== run) clock = { run, t: still ? length : 0, at: now };
    else { clock.t = Math.min(length, clock.t + clamp(now - clock.at, 0, .1)); clock.at = now; }
    return still ? length : clock.t;
  }
  const P = ([x, y]) => [api.X(x), api.Y(y)];
  const chest = (l, p) => [l.people[p][0], l.people[p][1] - (l.narrow ? .5 : .55)];

  function arrowPath(l, a, b) {
    const s = P(chest(l, a)), e = P(chest(l, b)), back = a > b, up = back ? api.Y(l.narrow ? -.55 : -.45) : null;
    const mid = back ? [(s[0] + e[0]) / 2, up] : [(s[0] + e[0]) / 2, (s[1] + e[1]) / 2 - api.V(.12)];
    const q = (t) => [0, 1].map((i) => (1 - t) ** 2 * s[i] + 2 * t * (1 - t) * mid[i] + t * t * e[i]);
    return q;
  }
  function arrow(q, color, wide, from, to) {
    const { g } = api; g.beginPath(); for (let i = 0; i <= 20; i++) { const [x, y] = q(lerp(from, to, i / 20)); if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    g.lineCap = 'round'; g.lineWidth = wide * 2.4; g.strokeStyle = 'rgba(6,11,17,.75)'; g.stroke(); g.lineWidth = wide; g.strokeStyle = color; g.stroke();
    const a = q(to), b = q(to - .06), d = Math.atan2(a[1] - b[1], a[0] - b[0]), r = wide * 2.6;
    g.save(); g.translate(a[0], a[1]); g.rotate(d); g.beginPath(); g.moveTo(r, 0); g.lineTo(-r, -r * .8); g.lineTo(-r, r * .8); g.closePath(); g.fillStyle = color; g.fill(); g.restore();
  }
  /* a person, small: one of the 1,000 */
  function figure(x, y, r, color) {
    const { g } = api; g.fillStyle = color; g.beginPath(); g.arc(x, y - r * 2.1, r * .72, 0, 7); g.fill(); g.beginPath(); g.moveTo(x - r, y); g.quadraticCurveTo(x, y - r * 2.6, x + r, y); g.closePath(); g.fill();
  }
  const spotOf = (l, i) => { const c = l.crowd, col = i % c.per, row = Math.floor(i / c.per); return [c.at[0] + (col + .5 + (row % 2) * .4) * c.w / (c.per + .4), c.at[1] + row * (l.narrow ? .3 : .42)]; };

  function underSquare(v, seen) {
    const l = L(), s = v.sq, { g, words, fs } = api, op = seen.done ? null : s.ops[seen.i], k = api.pad.k;
    /* the strangers drop in */
    const want = s.strangers ? 1 : 0, now = api.pad.time; strangers.a = still || strangers.at === null || s.there ? want : clamp(strangers.a + (want ? 1 : -1) * clamp(now - strangers.at, 0, .1) / 1.1, 0, 1); strangers.at = now;
    const a = strangers.a;
    /* cutting up the list: each of their lines flies to its owner */
    const to = s.own ? 1 : 0; cut.a = still || cut.at === null || cut.a === null ? to : clamp(cut.a + (to ? 1 : -1) * clamp(now - cut.at, 0, .1) / 1.3, 0, 1); cut.at = now;
    if (a > .01) {
      const total = l.crowd.per * l.crowd.rows, sweeping = op?.t === 'ask' && op.far ? seen.f : -1, passed = s.ops.slice(0, seen.i).some((x) => x.t === 'ask' && x.far);
      const x0 = api.X(l.list.at[0] + .12), w = api.U(l.list.w - .24), top = api.Y(l.list.at[1] + l.list.h * (s.lines ?? 5) + .05), bottom = api.Y(l.narrow ? 3.3 : 5.1), n = Math.max(1, Math.floor((bottom - top) / (5 * k))), r = api.U(l.narrow ? .1 : .11);
      for (let i = 0; i < total; i++) {
        const drop = clamp(a * 2 - (i * 7 % total) / total, 0, 1); if (!drop) continue;
        const [x, y] = P(spotOf(l, i)), lit = sweeping >= 0 ? i / total <= sweeping : passed;
        g.globalAlpha = drop * (lit ? 1 : .75); figure(x, y - (1 - drop) * api.V(1.1), r, lit ? '#8FC4FF' : '#5D7A99'); g.globalAlpha = 1;
      }
      /* their lines: a mile long in the list, or one short piece under each of them */
      const lines = Math.max(total, n);
      for (let i = 0; i < lines * a; i++) {
        const j = i % n, c = clamp(cut.a * 1.8 - (i % total) / total * .8, 0, 1), e = c * c * (3 - 2 * c), [x, y] = P(spotOf(l, i % total));
        if (i >= n && !e) continue;
        const from = [x0, top + j * 5 * k, w * (.95 - (j * 37 % 11) / 40), 2.8 * k], under = [x - r, y + 3 * k, r * 2, 2.5 * k];
        g.globalAlpha = lerp(1 - j / n * .75, 1, e); g.fillStyle = sweeping >= 0 && (i % total) / total <= sweeping ? '#8FC4FF' : e > .02 && e < .98 ? '#7FB2EA' : '#2E4A66';
        g.fillRect(...from.map((v, q) => lerp(v, under[q], e))); g.globalAlpha = 1;
      }
      const [cx, cy] = P([l.crowd.at[0] + l.crowd.w / 2, l.crowd.at[1] + (l.narrow ? .65 : .98)]);
      g.globalAlpha = a; words(s.own ? (l.narrow ? '1,000 strangers' : '1,000 strangers, each with a piece of their own') : '1,000 strangers move in', cx, cy, 600, fs, SOFT, 'center');
      if (cut.a < .05) words('1,000 more lines', x0 + w / 2, bottom + fs * 1.25, 700, fs, PAPER, 'center'); g.globalAlpha = 1;
    }
    /* the arrows */
    for (const e of s.edges) {
      const q = arrowPath(l, e.from, e.to), on = op?.t === 'read' && op.e === e.id, was = s.ops.slice(0, seen.i).some((x) => x.t === 'read' && x.e === e.id);
      arrow(q, on ? YELLOW : was ? '#8FC4FF' : '#56708C', (on ? 3.4 : 2.2) * clamp(k, .8, 1.5), e.from > e.to ? .03 : .16, e.from > e.to ? .92 : .82);
    }
    for (const [x, y] of s.gone || []) { const q = arrowPath(l, x, y), [mx, my] = q(.5); g.setLineDash([4 * k, 6 * k]); g.beginPath(); for (let i = 3; i <= 17; i++) { const [px, py] = q(i / 20); if (i > 3) g.lineTo(px, py); else g.moveTo(px, py); } g.strokeStyle = 'rgba(255,122,102,.7)'; g.lineWidth = 2 * k; g.stroke(); g.setLineDash([]); api.pad.cross(mx, my, 7 * clamp(k, .8, 1.5)); }
  }

  /* where the light is for one op, in pixels */
  function target(v, l, op, f) {
    const s = v.sq;
    if (op.t === 'read' && op.far) return [api.X(l.list.at[0] + l.list.w / 2), lerp(api.Y(l.list.at[1] + l.list.h * (s.lines ?? 5)), api.Y(l.narrow ? 3.3 : 5.1), f)];
    if (op.t === 'read') { const r = api.where('e' + op.e); return r ? [r.x + r.w * .1, r.y + r.h / 2] : null; }
    if (op.t === 'ask' && op.far) return P(spotOf(l, Math.min(l.crowd.per * l.crowd.rows - 1, Math.floor(f * l.crowd.per * l.crowd.rows))));
    if (op.t === 'card') { const r = api.where('card'); return r ? [r.x + r.w / 2, r.y + r.h * .8] : null; }
    if (op.t === 'ask' || op.t === 'row' || op.t === 'boom') return P(chest(l, op.p ?? s.at ?? 0));
    return null;
  }

  function overSquare(v, seen) {
    const l = L(), s = v.sq, { g, words, fs, plate } = api, k = api.pad.k, op = seen.done ? null : s.ops[seen.i], last = s.ops[(s.to ?? s.ops.length) - 1];
    /* the search has stopped at a person who said yes */
    if (seen.done && last?.t === 'ask' && last.p === (s.at ?? 0)) { const [x, y] = P([l.people[last.p][0], Math.max(.25, l.people[last.p][1] - (l.narrow ? 1.5 : 1.45))]); plate('Yes', x, y, fs * .95, YELLOW, INK); }
    /* the lines that were read */
    for (const e of s.edges) {
      const r = api.where('e' + e.id); if (!r) continue;
      const on = op?.t === 'read' && op.e === e.id, was = !on && s.ops.slice(0, seen.i).some((x) => x.t === 'read' && x.e === e.id);
      if (on || was) { g.strokeStyle = on ? YELLOW : 'rgba(143,196,255,.8)'; g.lineWidth = (on ? 3 : 1.6) * clamp(k, .8, 1.5); g.beginPath(); g.roundRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2, 4); g.stroke(); }
    }
    /* the light: it flies from the last thing to this one, and stays there while it reads */
    if (op && (seen.i > 0 || seen.f > .02)) {
      const to = target(v, l, op, seen.f), before = s.ops[seen.i - 1], from = before ? target(v, l, before, 1) : to;
      if (to) {
        const t = op.far ? 1 : clamp(seen.f / .45, 0, 1), e = 1 - (1 - t) ** 3, at = from ? [lerp(from[0], to[0], e), lerp(from[1], to[1], e)] : to;
        api.pad.light('gold', at[0], at[1], (l.narrow ? 15 : 22) * clamp(k, .8, 1.4), .95);
        if (op.t === 'ask' && !op.far && t > .6) { const [x, y] = P([l.people[op.p][0], Math.max(.25, l.people[op.p][1] - (l.narrow ? 1.5 : 1.45))]); plate(op.p === (s.at ?? 0) ? 'Yes' : 'Alice?', x, y, fs * .95, op.p === (s.at ?? 0) ? YELLOW : PAPER, INK); }
        if (op.t === 'ask' && op.far) { const [x, y] = to; plate('Alice?', x, y - api.V(.55), fs * .95, PAPER, INK); }
      }
    }
    if (op?.t === 'boom' || (seen.done && s.ops.at(-1)?.t === 'boom') || s.broke) {
      const [x, y] = P([l.people[2][0], l.narrow ? 4.5 : 5.4]);
      plate(l.narrow ? 'No such line. Stop.' : 'This line is not there any more. The search stops.', x, y, fs, '#F3D6CF', '#51150A');
    }
    /* the answer, one cell for each path that arrived */
    if (s.answer) {
      const a = l.answer, n = Math.max(6, s.answer), w = (l.narrow ? Math.min(a.w, 6.4 / n) : Math.min(a.w, 9.8 / n));
      const [tx, ty] = P([a.at[0], a.at[1] - .14]); words(s.title || 'Alice reaches', tx, ty, 700, fs, PAPER);
      for (let i = 0; i < n; i++) {
        const [x, y] = P([a.at[0] + i * w, a.at[1]]), W = api.U(w) - 4 * k, H = api.V(a.h), p = seen.rows[i];
        g.beginPath(); g.roundRect(x, y, W, H, 4);
        if (p === undefined) { g.strokeStyle = 'rgba(150,184,218,.28)'; g.lineWidth = 1; g.stroke(); continue; }
        const twice = seen.rows.indexOf(p) !== i;
        g.fillStyle = twice ? '#B9DDF9' : '#E2E9EF'; g.fill();
        let size = Math.max(10.5, Math.min(fs * 1.08, H * .55)); g.font = `700 ${size}px Archivo, system-ui, sans-serif`; size = Math.max(10.5, size * Math.min(1, (W - 4) / g.measureText(NAMES[p]).width));
        g.font = `700 ${size}px Archivo, system-ui, sans-serif`; g.fillStyle = INK; g.textAlign = 'center'; g.fillText(NAMES[p], x + W / 2, y + H / 2 + size * .36);
      }
    }
    /* the two counters */
    const counter = (i, value, text, bad) => { const [x, y] = P(l.counters[i]); words(value.toLocaleString('en-US'), x, y - fs * .35, 800, fs * 2.1, bad ? '#FF9C8A' : PAPER, 'center'); words(text, x, y + fs * 1, 600, fs, SOFT, 'center'); };
    if (s.count) counter(0, seen.edges, 'friendships read', seen.edges > 100);
    if (s.people) counter(1, seen.nodes, 'people asked', seen.nodes > 100);
  }

  /* ---------- the city ---------- */
  const spot = (l, c, i) => (c.net ? netAt(l, i) : l.city[i]);
  const name = (c, i) => (c.net ? NET_NAMES[i] : CITIES[i]);
  function line(a, b, color, wide, from = 0, to = 1) {
    const { g } = api; g.beginPath(); g.moveTo(lerp(a[0], b[0], from), lerp(a[1], b[1], from)); g.lineTo(lerp(a[0], b[0], to), lerp(a[1], b[1], to)); g.lineCap = 'round'; g.lineWidth = wide; g.strokeStyle = color; g.stroke();
  }
  function cityState(v) {
    const c = v.city, total = c.water ? flood(c).top : 0;
    if (c.water) {
      const [from, to] = c.water, length = Math.max(.01, Math.abs((to === 'end' ? total : to) - from)) * (c.pace ?? Math.min(.9, 3 / Math.max(1, total)));
      const t = time(c.run, c.clock, length), top = to === 'end' ? total : to;
      return { level: lerp(from, top, clamp(t / length, 0, 1)), end: t >= length };
    }
    const [from, to] = c.ways || [0, 0], length = c.length ?? (to - from) * 1.3, t = time(c.run, c.clock, Math.max(.01, length));
    return { upto: lerp(from, to, clamp(length ? t / length : 1, 0, 1)) };
  }
  function underCity(v, st) {
    const l = L(), c = v.city, { g, words, fs, plate } = api, k = api.pad.k, wide = (c.net ? 2.4 : l.narrow ? 7 : 11) * clamp(k, .8, 1.5);
    const pos = (i) => P(spot(l, c, i)), n = c.net ? 8 : CITIES.length;
    const tried = !c.water && c.ways ? cheapest(c.roads, 2, c.from ?? 0, c.to ?? (c.net ? 7 : 3)) : null;
    const seen = new Set();
    for (const [a, b, km] of c.roads) {
      const key = Math.min(a, b) + '-' + Math.max(a, b); if (c.net && seen.has(key)) continue; seen.add(key);
      line(pos(a), pos(b), c.net ? 'rgba(130,165,200,.35)' : 'rgba(6,11,17,.9)', wide + (c.net ? 0 : 4));
      if (!c.net) line(pos(a), pos(b), '#2A3F55', wide);
    }
    if (c.water) {
      const at = known(c, st.level);
      for (const [a, b, km] of c.roads) {
        if (!at.done.has(a) || a === (c.to ?? 3)) continue;
        const wet = clamp((st.level - at.done.get(a)) / km, 0, 1);
        if (wet > 0) { line(pos(a), pos(b), c.net ? 'rgba(88,170,255,.75)' : '#2F86D8', c.net ? wide : wide - 2, 0, wet); if (!c.net && wet < 1) api.pad.light('ask', lerp(pos(a)[0], pos(b)[0], wet), lerp(pos(a)[1], pos(b)[1], wet), wide * 1.5, .9); }
      }
      const found = flood(c).found;
      if (st.end && c.way && found.way) for (const i of found.way.edges) line(pos(c.roads[i][0]), pos(c.roads[i][1]), YELLOW, c.net ? wide * 1.8 : wide * .5);
    } else if (tried) {
      const i = Math.floor(st.upto), f = st.upto - i, ways = tried.ways;
      const paint = (way, color, w, upto) => { for (let s = 0; s < way.edges.length && s < upto; s++) line(pos(way.nodes[s]), pos(way.nodes[s + 1]), color, w, 0, clamp(upto - s, 0, 1)); };
      const best = ways.slice(0, i).reduce((m, w) => (!m || w.cost < m.cost ? w : m), null);
      if (best) paint(best, 'rgba(226,238,248,.85)', c.net ? wide * 1.4 : wide * .45, 99);
      if (i < ways.length && st.upto > (c.ways[0] || 0) - 1e-6 && c.ways[1] > c.ways[0]) paint(ways[c.net ? (i * 167) % ways.length : i], YELLOW, c.net ? wide * 1.6 : wide * .5, c.net ? 99 : f * 1.6 * ways[i].edges.length);
    }
    /* the length of each road */
    if (!c.net) for (const [a, b, km] of c.roads) {
      const A = pos(a), B = pos(b), t = l.narrow && a === 2 ? .34 : .5;
      plate(`${km} km`, lerp(A[0], B[0], t), lerp(A[1], B[1], t), fs * .92, '#24313E', PAPER);
    }
    for (let i = 0; i < n; i++) {
      const [x, y] = pos(i), r = api.U(c.net ? .24 : l.narrow ? .42 : .5), wet = c.water && known(c, st.level).done.has(i);
      g.fillStyle = 'rgba(6,11,17,.9)'; g.beginPath(); g.ellipse(x, y, r * 1.18, r * .7, 0, 0, 7); g.fill();
      g.fillStyle = wet ? '#2F86D8' : '#31475E'; g.beginPath(); g.ellipse(x, y, r, r * .55, 0, 0, 7); g.fill(); g.lineWidth = 1.4 * k; g.strokeStyle = wet ? '#CFE6FF' : '#6F8AA6'; g.stroke();
      if (!c.net) for (const [dx, h] of [[-.52, .55], [.02, .85], [.5, .45]]) { const hx = x + dx * r, hh = r * h; g.fillStyle = wet ? '#E2EEF8' : '#8FA6BD'; g.fillRect(hx - r * .17, y - hh, r * .34, hh); g.beginPath(); g.moveTo(hx - r * .24, y - hh); g.lineTo(hx, y - hh - r * .26); g.lineTo(hx + r * .24, y - hh); g.fill(); }
      if (c.net) words(name(c, i), x, y + fs * .36, 800, fs, PAPER, 'center');
      else {
        const edge = l.narrow && (i === 0 || i === 3) ? (i ? -.12 : .12) : 0;
        words(name(c, i), x + api.U(edge), y + r * .55 + fs * 1.15, 700, fs * 1.04, (c.pick ?? -1) === i ? YELLOW : PAPER, 'center');
      }
      if (c.press) api.pad.hit('city:' + i, x - r * 1.3, y - r * 1.4, r * 2.6, r * 2.6);
      if (c.pick === i) { g.strokeStyle = YELLOW; g.lineWidth = 2.5 * k; g.beginPath(); g.ellipse(x, y, r * 1.3, r * .75, 0, 0, 7); g.stroke(); }
    }
  }
  function overCity(v, st) {
    const l = L(), c = v.city, { words, fs, plate } = api;
    const counter = (i, value, text, bad) => { const [x, y] = P(l.tally[i]); words(value.toLocaleString('en-US'), x, y - fs * .35, 800, fs * 2.1, bad ? '#FF9C8A' : PAPER, 'center'); words(text, x, y + fs * 1, 600, fs, SOFT, 'center'); };
    const above = (i) => { const [x, y] = spot(l, c, i), edge = l.narrow && (i === 0 || i === 3) ? (i ? -.1 : .1) : 0; return P([x + edge, y - (c.net ? .55 : l.narrow ? .72 : .85)]); };
    if (c.water) {
      const at = known(c, st.level), n = c.net ? 8 : CITIES.length;
      for (let i = 0; i < n; i++) {
        const [x, y] = above(i);
        if (at.done.has(i)) plate(c.net ? `${at.done.get(i)}` : `${at.done.get(i)} km`, x, y, fs, '#E2E9EF', INK);
        else if (at.guess.has(i) && !c.net) plate(`${at.guess.get(i)} km?`, x, y, fs, '#24313E', '#BFD4EA');
      }
      counter(0, at.read, 'roads read');
    } else {
      const tried = cheapest(c.roads, 2, c.from ?? 0, c.to ?? (c.net ? 7 : 3)), ways = tried.ways, i = Math.floor(st.upto + 1e-6), best = ways.slice(0, i).reduce((m, w) => (!m || w.cost < m.cost ? w : m), null);
      if (best && !c.net) { const [x, y] = above(c.to ?? 3); plate(`${best.cost} km`, x, y, fs, '#E2E9EF', INK); }
      counter(0, i ? (i >= ways.length ? tried.looked.edges : ways[i - 1].read) : 0, 'roads read', i > 50);
      if (c.net) counter(1, i, 'ways tried', i > 50);
    }
  }

  let state = null;
  function under(a) {
    api = a; const v = a.view;
    if (v.city) { state = cityState(v); underCity(v, state); return; }
    const s = v.sq, length = lasts(s.ops, s.from || 0, s.to ?? s.ops.length);
    state = place(s.ops, time(s.run, s.clock, length), s.from || 0, s.to ?? s.ops.length);
    underSquare(v, state);
  }
  function over(a) { api = a; const v = a.view; if (v.city) overCity(v, state); else overSquare(v, state); }

  const stage = createStage(canvas, { ...o, under, over }), set = stage.set;
  /* a picture that is set at once shows its end */
  stage.set = (view, how) => { still = !!o.calm || !!how?.instant; set(view, how); };
  return stage;
}
