/* The picture of this lab. story.js and live.js have a small cron system (cron.js), and scene() says where everything stands.
   Drawn only here: a big clock with the lease as a slice of time in front of the hand, letters with a seal (which node sent
   it) and a key, an empty letter where a report should be, and the ice around a node that is frozen. */
import { createStage as board, tone } from '../../board.js';
import { EASE, FAIL, GOLD, INK, PAPER, SOFT, YELLOW, blend, clamp, lerp, rgba } from '../../ink.js';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], two = (n) => String(n).padStart(2, '0');
export const day = (t) => DAYS[new Date(t * 1000).getUTCDay()], hm = (t) => { const d = new Date(t * 1000); return `${d.getUTCHours()}:${two(d.getUTCMinutes())}`; }, hms = (t) => `${hm(t)}:${two(new Date(t * 1000).getUTCSeconds())}`;

/* ---------- where things stand, on a laptop and on a phone ---------- */
const WIDE = { size: [14, 7], clock: { at: [2.35, 2.2], r: 1.9 }, ana: [1.2, 5.7], x: [6.2, 8.9, 11.6], y: 3.45, y0: 2.45, big: .92, store: [8.9, 1.14], row: [2.55, 11.05], floor: 6.08, front: .42, letter: [1.5, .58] };
const PHONE = { size: [8, 6], clock: { at: [1.28, 1.18], r: 1.12 }, x: [3.75, 5.35, 6.95], y: 2.72, y0: 2.0, big: .66, store: [5.35, .86], row: [.2, 7.6], floor: 5.0, front: .56, letter: [1.16, .44] };

/* c: the system, as it is right now (it is copied: the system goes on). x: { row: the ticks below, name(tick), and what this moment adds } */
export function scene(c, x) {
  const t = x.t ?? c.now, { store } = c, held = c.version > 0 && store.holder !== null && t < store.until, holder = held ? c.nodes[store.holder] : null, copy = (l) => ({ ...l });
  const s = {
    t, version: c.version, cut: store.cut, full: c.inbox.full, done: c.version > 1 ? store.done : null, lease: held && { node: store.holder, until: store.until, long: c.lease, left: (store.until - t) / c.lease, idle: !holder.alive || (holder.frozen && x.look !== store.holder) },
    nodes: c.nodes.slice(0, x.count ?? 3).map((n, i) => ({ off: !n.alive, ice: n.frozen && x.look !== i, hand: x.hide === i ? null : n.hand && copy(n.hand) })),
    row: x.row.map((tick) => ({ tick, letters: c.letters(tick).map(copy), open: c.open(tick), past: tick <= c.now })),
  };
  return (room) => {
    const n = room.narrow, L = n ? PHONE : WIDE, [lw, lh] = L.letter, y = c.version || x.store ? L.y : L.y0, slot = L.row[1] / s.row.length, mid = (i) => L.row[0] + slot * (i + .5), place = s.nodes.length === 1 ? [L.x[1]] : L.x, bricks = [], marks = [], labels = [], ghosts = [], shop = c.version > 0 || x.store;
    const letter = (l, at, more) => bricks.push({ k: `L${l.id}`, at, size: [lw, lh], from: `n${l.from}`, text: '', letter: { seal: l.from, key: l.key !== '' }, ...more });
    s.nodes.forEach((q, i) => { if (q.hand) letter(q.hand, [place[i] - lw * .42, y - lh * .62], { ms: x.live ? 160 : 420 }); });
    s.row.forEach((p, i) => {
      const all = p.letters, focus = x.focus === p.tick; all.forEach((l, j) => letter(l, [mid(i) - lw / 2, L.floor - lh * (j + 1)], { solid: true, tick: !!x.known?.includes(l.id), ms: x.live ? 420 : 640, hurt: x.hurt === p.tick }));
      if (p.past && !all.length) ghosts.push({ k: `g${p.tick}`, at: [mid(i) - lw / 2, L.floor - lh], size: [lw, lh], lost: !p.open });
      const words = all.length > 1 ? (n ? `${all.length}` : `${all.length} times`) : p.past && !all.length && !p.open ? (n ? '0' : 'no report') : null; if (words) marks.push({ k: `m${p.tick}`, to: [mid(i), L.floor - lh * Math.max(1, all.length) - (x.air?.tick === p.tick ? .7 : .03)], text: words, tone: 'bad' });
      labels.push({ k: `t${p.tick}`, at: [mid(i), L.floor + L.front * .68], text: x.name(p.tick), size: focus ? 1.04 : 1, tone: focus ? 'gold' : p.past ? undefined : [120, 140, 158], weight: focus ? 700 : 600 });
    });
    if (x.air) { const i = s.row.findIndex((p) => p.tick === x.air.tick), top = s.row[i]?.letters.length ?? 0; if (i >= 0) letter(x.air, [mid(i) - lw / 2, L.floor - lh * (top + 1) - .22], { ms: x.live ? 420 : 640 }); }
    const at = s.done === null ? -1 : s.row.findLastIndex((p) => p.tick <= s.done); if (at >= 0 && shop) marks.push({ k: 'done', to: [mid(at), L.floor + L.front + .02], side: 'bottom', text: 'done', tone: x.focus === 'done' ? 'gold' : s.cut ? 'dark' : 'plain' });
    const boxes = s.nodes.map((q, i) => ({ k: `n${i}`, at: [place[i], y], kind: 'app', size: L.big, name: `Node ${i + 1}`, short: `${i + 1}`, sub: x.sub, off: q.off, offText: 'Dead', act: q.off || q.ice ? 0 : s.lease ? (s.lease.node === i ? .7 : .1) : .35, ring: s.lease?.node === i ? clamp(s.lease.left, 0, 1) : 0, ringTone: i, ice: q.ice, badge: s.nodes.length > 1 ? i : null, tag: x.tags?.[i], focus: x.focus === `n${i}`, press: x.press?.[i], room: 2.4 }));
    if (shop) boxes.push({ k: 'store', at: L.store, kind: 'db', size: L.big, name: 'Store', off: s.cut, offText: 'No answer', act: .3, tag: x.storeTag, focus: x.focus === 'store', room: 2.4 });
    const words = x.ana || (s.full ? ['The mailbox is full', 'bad'] : null);
    if (!n) boxes.push({ k: 'ana', at: L.ana, kind: 'person', name: 'Ana', sub: 'and her mailbox', tag: words, room: 2.2 });
    else if (at < 3 || words) labels.push({ k: words ? 'words' : 'title', at: [words && at > 2 ? L.row[0] + .1 : L.row[0] + L.row[1] - .1, L.floor + .98], text: words ? `Ana: ${words[0]}` : 'Ana\'s mailbox', align: words && at > 2 ? 'left' : 'right', plate: words?.[1] });
    if (x.shows !== undefined) marks.push({ k: 'key', to: [place[x.shows], y + (n ? .78 : .94)], side: 'bottom', text: n ? 'Wed 9:00' : 'key: report, Wed 9:00', tone: 'gold' });
    labels.push({ k: 'time', at: [0, 0], value: s.t, show: () => '' });
    return {
      size: L.size, quick: x.live, boxes, bricks, labels, marks, ghosts, crash: x.crash, jolt: x.jolt, sends: x.sends,
      wires: shop ? s.nodes.map((q, i) => ({ from: `n${i}`, to: 'store', cut: s.cut, dim: q.off, flow: s.cut || q.off || q.ice ? 0 : s.lease?.node === i ? .85 : x.live ? .25 : 0 })) : [],
      trays: [{ k: 'row', look: 'shelf', side: 'top', at: [L.row[0], L.floor - lh * 1.9], size: [L.row[1], lh * 1.9], slots: [s.row.length, 1], tone: s.full ? 'fail' : 'plain' }],
      clock: { at: L.clock.at, r: L.clock.r, t: s.t, live: x.live, jump: x.jump, lease: s.lease, narrow: n, day: x.days === false ? null : day(s.t), due: x.due ?? s.row.some((p) => p.tick % 60 === 0), date: x.date?.(s.t) },
    };
  };
}

/* ---------- the clock ---------- */
const TURN = Math.PI * 2, turns = (t) => [t / 60, t / 3600, t / 43200], tag = (g, x, y, r, a) => [x + Math.cos(a) * r, y + Math.sin(a) * r];
/* what the clock shows now. In a story the hands run to the next moment, and when a day goes by they whirl. The time is an
   empty label of the board (`time`), so the board knows that something is still moving */
function hands(pad, c) {
  const o = pad.get('c', 'time'), w = c.jump ? { ...c.jump, far: true } : c.live ? null : o?.tw.value, t = w && !c.jump ? o.now.value : c.t, to = turns(t); if (!w?.far) return { t, now: to, w };
  const from = turns(w.a), goal = turns(w.b), e = c.jump ? w.e : w.ease(clamp(w.t / w.ms, 0, 1)); return { t, w, now: from.map((v, i) => v + ((((goal[i] - v) % 1) + 1) % 1 + [6, 3, 2][i]) * e) };
}
const lands = (pad) => pad.all('b').some((q) => q.it.letter && q.it.solid && q.tw.y && !q.gone);
/* a new picture: first the hands, then the letters, then what people say about them. Cause before effect */
function pace(pad, view, mem) {
  if (view === mem.view) return; mem.was = mem.lease; mem.lease = view.clock?.lease; mem.view = view; if (view.quick) return; const o = pad.get('c', 'time'), w = o?.tw.value, after = lands(pad) ? 520 : 0;
  if (w && w.b < w.a) { o.now.value = w.b; delete o.tw.value; return; } if (w) { w.far = w.b - w.a > 600; w.ease = w.far ? EASE.glide : EASE.ride; w.ms = w.far ? 1300 : clamp(260 + (w.b - w.a) * 45, 420, 1100); }
  for (const type of ['b', 'k', 'm', 's', 'c', 'w']) for (const q of pad.all(type)) if (q !== o && !q.gone) { const wait = (w ? w.ms * .94 : 0) + ((type === 'k' && q.key[0] === 'm') || q.key === 'ana' || q.key === 'words' ? after : 0); if (wait) for (const f in q.tw) { const v = q.tw[f]; if (v.b < v.a && (f === 'tag' || f === 'focus')) continue; q.now[f] = f === 'up' || f === 'flash' ? 0 : v.a; v.t = Math.min(0, v.t) - wait; } }
}
function clock(api, mem) {
  const { g, X, Y, U, V, pad, words } = api, c = api.view.clock, x = X(c.at[0]), y = Y(c.at[1]), R = Math.min(U(c.r), V(c.r)), was = mem.shown, { t, now: [sec, min, hour], w: run } = hands(pad, c), a0 = (sec % 1) * TURN - Math.PI / 2, disc = (r, fill) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = fill; g.fill(); };
  mem.shown = t; if (c.due && was !== undefined && Math.floor(t / 60) === Math.floor(was / 60) + 1 && !run?.far) { pad.ring([x, y], R * 1.12, 0, 1); pad.ring([x, y], R * .8, 90, 1); }
  const shade = g.createRadialGradient(x, y + R * .12, R * .8, x, y + R * .12, R * 1.18); shade.addColorStop(0, 'rgba(3,7,11,.8)'); shade.addColorStop(1, 'rgba(3,7,11,0)'); disc(R * 1.18, shade);
  const rim = g.createLinearGradient(x - R, y - R, x + R, y + R); rim.addColorStop(0, '#5B7690'); rim.addColorStop(.5, '#2A3C4E'); rim.addColorStop(1, '#141E29'); disc(R, rim); const inner = g.createLinearGradient(x - R, y - R, x + R, y + R); inner.addColorStop(0, '#0C151E'); inner.addColorStop(1, '#3A5066'); disc(R * .945, inner);
  const face = g.createRadialGradient(x - R * .25, y - R * .35, R * .1, x, y, R * .92); face.addColorStop(0, '#1F3448'); face.addColorStop(1, '#0D1722'); disc(R * .92, face);
  /* the lease: from the hand to its end */
  const l = run?.far ? null : run && mem.was && mem.was.node !== c.lease?.node && t < mem.was.until ? { ...mem.was, idle: true } : c.lease; if (l) {
    const from = a0, a1 = a0 + Math.min(l.long, l.until - t) / 60 * TURN, T = tone(l.node); if (a1 > from + .003) {
      const end = Math.min(a1, from + TURN * .9999), fill = g.createRadialGradient(x, y, R * .1, x, y, R * .9); fill.addColorStop(0, rgba(T, .05)); fill.addColorStop(1, rgba(T, l.idle ? .16 : .34)); g.beginPath(); g.moveTo(x, y); g.arc(x, y, R * .9, from, end); g.closePath(); g.fillStyle = fill; g.fill();
      g.beginPath(); g.arc(x, y, R * .9, from, end); g.arc(x, y, R * .775, end, from, true); g.closePath(); g.fillStyle = rgba(l.idle ? blend(T, [20, 30, 40], .45) : T, .95); g.fill();
      if (l.idle) { g.save(); g.clip(); g.strokeStyle = 'rgba(10,17,24,.75)'; g.lineWidth = Math.max(1.4, R * .022); g.beginPath(); for (let a = Math.ceil(from / .07) * .07; a < end + .1; a += .07) { g.moveTo(x + Math.cos(a) * R * .92, y + Math.sin(a) * R * .92); g.lineTo(x + Math.cos(a - .08) * R * .75, y + Math.sin(a - .08) * R * .75); } g.stroke(); g.restore(); }
      const [ex, ey] = tag(g, x, y, R * .74, end), [fx, fy] = tag(g, x, y, R * .945, end); g.strokeStyle = PAPER; g.lineWidth = Math.max(1.6, R * .02); g.beginPath(); g.moveTo(ex, ey); g.lineTo(fx, fy); g.stroke();
    }
  }
  for (let i = 0; i < 60; i++) { const a = i / 60 * TURN - Math.PI / 2, five = i % 5 === 0; if (R < 70 && !five) continue; g.strokeStyle = five ? 'rgba(226,236,245,.85)' : 'rgba(170,190,210,.4)'; g.lineWidth = five ? Math.max(1.5, R * .02) : 1; g.beginPath(); g.moveTo(...tag(g, x, y, R * (five ? .68 : .72), a)); g.lineTo(...tag(g, x, y, R * .755, a)); g.stroke(); }
  if (R > 78) for (const [n, a] of [['12', -90], ['3', 0], ['6', 90], ['9', 180]]) { const [px, py] = tag(g, x, y, R * .56, a * Math.PI / 180); words(n, px, py + R * .055, 700, Math.max(11, R * .155), 'rgba(236,240,243,.92)', 'center'); }
  /* a letter is due here: at the top of the dial */
  if (c.due) small(g, x, y - R * .945, clamp(R * .24, 13, 40), PAPER);
  const hand = (turn, long, wide, color, tail = .12) => { const a = (turn % 1) * TURN - Math.PI / 2; g.lineCap = 'round'; for (const [w, col] of [[wide + 3 * pad.k, 'rgba(6,11,17,.75)'], [wide, color]]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(...tag(g, x, y, -R * tail, a)); g.lineTo(...tag(g, x, y, R * long, a)); g.stroke(); } g.lineCap = 'butt'; };
  hand(hour, .36, Math.max(3, R * .058), '#C9D4DE'); hand(min, .56, Math.max(2.4, R * .042), '#EEF2F5');
  hand(sec, .86, Math.max(1.8, R * .02), YELLOW, .17); disc(R * .055, YELLOW); disc(R * .022, INK);
  /* the time in numbers, and what is left of the lease. Last, on a dark plate: no hand may cross a digit */
  const big = R > 78, z = big ? clamp(R * .165, 13, 60) : 12.5, ty = big ? y + R * .315 : y + R * 1.02 + z * 1.2, name = c.date ?? c.day?.slice(0, 3), said = `${name && big ? name + ' ' : ''}${hms(Math.floor(t + 1e-6))}`, z2 = Math.max(11, R * .115), who = l && big ? `Node ${l.node + 1}: ${clamp(Math.ceil(l.until - t - 1e-6), 0, l.long)} s` : '';
  if (big) { pad.font(700, z); const w = g.measureText(said).width; pad.font(700, z2); const pw = Math.max(w, who ? g.measureText(who).width : 0) + z * .8; g.fillStyle = 'rgba(11,20,30,.9)'; g.beginPath(); g.roundRect(x - pw / 2, ty - z * 1.06, pw, z * 1.42 + (who ? z2 * 1.22 : 0), z * .3); g.fill(); }
  words(said, x, ty, 700, z, PAPER, 'center'); if (who) words(who, x, ty + z2 * 1.22, 700, z2, rgba(blend(tone(l.node), [255, 255, 255], .15)), 'center');
}
/* a letter as a sign */
function small(g, x, y, w, color) { const h = w * .68; g.fillStyle = 'rgba(6,11,17,.85)'; g.beginPath(); g.roundRect(x - w / 2 - 2, y - h / 2 - 2, w + 4, h + 4, 3); g.fill(); g.fillStyle = color; g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, 1.5); g.fill(); g.strokeStyle = INK; g.lineWidth = Math.max(1.1, w * .06); g.beginPath(); g.moveTo(x - w / 2 + 1, y - h / 2 + 1); g.lineTo(x, y + h * .12); g.lineTo(x + w / 2 - 1, y - h / 2 + 1); g.stroke(); }

/* ---------- letters, badges, ice ---------- */
function envelope(g, pad, r, l, solid, alpha) {
  const d = clamp(Math.min(r.w, r.h) * .15, 1.5, 8 * pad.k), dy = d / 1.74, w = r.w - d, h = r.h - dy, x = r.x, y = r.y + dy, line = solid > .5 ? 'rgba(74,94,114,.75)' : 'rgba(225,238,250,.6)', cx = x + w / 2; g.globalAlpha = alpha; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.strokeStyle = line; g.lineWidth = Math.max(1, h * .03); g.beginPath(); g.moveTo(x, y + h); g.lineTo(x + w * .4, y + h * .48); g.moveTo(x + w, y + h); g.lineTo(x + w * .6, y + h * .48); g.stroke(); g.beginPath(); g.moveTo(x, y); g.lineTo(cx, y + h * .6); g.lineTo(x + w, y); g.closePath(); g.fillStyle = solid > .5 ? 'rgba(255,255,255,.55)' : 'rgba(150,196,240,.25)'; g.fill(); g.stroke(); g.restore();
  const R = h * .27, T = tone(l.seal), sy = y + h * .55; g.fillStyle = 'rgba(6,11,17,.35)'; g.beginPath(); g.arc(cx + 1, sy + 1.5, R, 0, 7); g.fill(); g.fillStyle = rgba(blend(T, [30, 40, 50], solid > .5 ? .08 : .2)); g.beginPath(); for (let i = 0; i <= 24; i++) { const a = i / 24 * TURN, q = R * (1 + .06 * Math.sin(a * 8)); g.lineTo(cx + Math.cos(a) * q, sy + Math.sin(a) * q); } g.closePath(); g.fill(); g.strokeStyle = 'rgba(15,25,35,.5)'; g.lineWidth = 1; g.stroke();
  const z = R * 1.3; if (z >= 10.5) { pad.font(700, z); g.textAlign = 'center'; g.fillStyle = INK; g.fillText(String(l.seal + 1), cx, sy + z * .36); }
  if (l.key) { const k = h * .13, kx = x + w * .14, ky = y + h * .74; g.strokeStyle = solid > .5 ? INK : PAPER; g.lineWidth = Math.max(1.4, h * .055); g.beginPath(); g.arc(kx, ky, k, 0, 7); g.moveTo(kx + k, ky); g.lineTo(kx + k * 3.6, ky); g.moveTo(kx + k * 2.6, ky); g.lineTo(kx + k * 2.6, ky + k); g.moveTo(kx + k * 3.5, ky); g.lineTo(kx + k * 3.5, ky + k * 1.2); g.stroke(); } g.globalAlpha = 1;
}
function ghost(api, q, alpha) {
  const { g, pad } = api, x = api.X(q.at[0]) + 3, y = api.Y(q.at[1]) + 3, w = api.U(q.size[0]) - 8, h = api.V(q.size[1]) - 5, T = q.lost ? FAIL : [150, 176, 204]; g.save(); g.globalAlpha = alpha; g.fillStyle = rgba(T, q.lost ? .14 : .05); g.strokeStyle = rgba(T, .95); g.lineWidth = Math.max(1.5, 1.7 * pad.k); g.setLineDash([5 * pad.k, 4 * pad.k]); g.beginPath(); g.roundRect(x, y, w, h, 2); g.fill(); g.stroke(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + w / 2, y + h * .58); g.lineTo(x + w, y); g.stroke(); g.restore();
}
function ice(g, pad, r, grow) {
  const s = r.w / 76, cx = r.x + r.w / 2, cy = r.y + r.h - 14 * s, a = 25, H = 68 * grow, P = (x, y, z) => [cx + (x - y) * s, cy + ((x + y) / 2 - z) * s], face = (pts, fill) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.closePath(); g.fillStyle = fill; g.fill(); g.strokeStyle = 'rgba(236,248,255,.75)'; g.lineWidth = Math.max(1, 1.2 * s); g.stroke(); };
  face([P(-a, a, H), P(a, a, H), P(a, a, 0), P(-a, a, 0)], 'rgba(150,205,240,.42)'); face([P(a, -a, H), P(a, a, H), P(a, a, 0), P(a, -a, 0)], 'rgba(110,170,215,.46)'); face([P(-a, -a, H), P(a, -a, H), P(a, a, H), P(-a, a, H)], 'rgba(222,243,255,.62)');
  g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = Math.max(1, 2 * s); g.beginPath(); for (const [x, z0, z1] of [[-15, .82, .5], [-8, .88, .7], [12, .4, .16]]) { g.moveTo(...P(x, a, H * z0)); g.lineTo(...P(x + 5, a, H * z1)); } g.stroke();
}

/* ---------- the stage: the board, and what is drawn under and over it ---------- */
export function createStage(canvas, o) {
  const mem = {}, soft = new Map(), frozen = new Map(); let last = 0;
  /* a number that follows its goal by itself */
  const follow = (pad, k, goal, speed = 7) => { const v = pad.calm ? goal : lerp(soft.get(k) ?? 0, goal, 1 - Math.exp(-last * speed)); soft.set(k, v); return v; }; let before = 0;
  return board(canvas, {
    ...o,
    under(api) { const { pad } = api; last = Math.min(.1, pad.time - before); before = pad.time; if (!api.view.clock) return; pace(pad, api.view, mem); clock(api, mem); },
    over(api) {
      const { g, pad, view } = api, runs = !view.quick && !!pad.get('c', 'time')?.tw.value; const there = new Set(), still = !view.quick && (runs || lands(pad)); /* an empty letter stays until the real one is there */ if (!still || !mem.ghosts) mem.ghosts = view.ghosts || []; for (const q of mem.ghosts) { const k = q.k, x = q.at[0]; there.add(k); if (!view.quick || !soft.has(k)) soft.set(k, x); ghost(api, { ...q, at: [follow(pad, k, x, 9), q.at[1]] }, 1); } for (const k of soft.keys()) if (k[0] === 'g' && !there.has(k)) soft.delete(k);
      for (const o of pad.all('b')) { if (!o.it.letter) continue; const r = api.where(o.key); if (r && r.w > 8) envelope(g, pad, r, o.it.letter, o.now.solid, o.now.a * (1 - .66 * (o.now.dim || 0))); }
      for (const o of pad.all('m')) {
        const r = api.where(o.key), s = r.w / 76; if (o.it.badge !== null && o.it.badge !== undefined) { const T = tone(o.it.badge), bx = r.x + r.w * .14, by = r.y + r.h * .14, R = Math.max(8.5, 11 * s); g.globalAlpha = o.now.a; g.fillStyle = 'rgba(6,11,17,.8)'; g.beginPath(); g.arc(bx, by, R + 2, 0, 7); g.fill(); g.fillStyle = rgba(o.now.off > .5 ? blend(T, [40, 52, 64], .6) : T); g.beginPath(); g.arc(bx, by, R, 0, 7); g.fill(); pad.font(700, Math.max(11, R * 1.25)); g.textAlign = 'center'; g.fillStyle = INK; g.fillText(String(o.it.badge + 1), bx, by + Math.max(11, R * 1.25) * .36); g.globalAlpha = 1; }
        if (o.it.ice && !frozen.has(o.key) && runs) continue; if (o.it.ice) { frozen.set(o.key, true); ice(g, pad, r, follow(pad, 'ice' + o.key, 1, 6)); } else if (frozen.get(o.key)) { frozen.delete(o.key); soft.delete('ice' + o.key); pad.shatter(r.x, r.y, r.w, r.h * .8, r.y + r.h + 20 * s); }
      }
    },
  });
}
