/* The picture of the shopping list: phones with signal bars, a list on top, and below it what the phone remembers.
   Cards, links and lights come from board.js. Drawn here, for this lab alone: the phones, the little milk, eggs and
   bread, the price tag of an add, the line through a crossed-off card, and the switch between two phones. */
import { createStage as board } from '../../board.js';
import { INK, PAPER, SOFT, YELLOW, clamp, rgba } from '../../ink.js';
import { split } from './list.js';

export const ITEMS = ['milk', 'eggs', 'bread'], NAME = { ana: 'Ana', ben: 'Ben', cem: 'Cem' };
const TONE = { ana: 0, ben: 1, cem: 2 }, who = (tag) => split(tag)[0].replace(/ .*/, '');
/* the tag as people read it: ana 1 */
export const say = (tag) => split(tag).join(' ');

/* where everything stands, in units of the board. Two phones with their people, or three phones in a row */
function plan(room, n, memory) {
  const small = !!room.narrow, L = small ? { size: [8, 6], w: n > 2 ? 2.38 : 3.5, gap: n > 2 ? .43 : .95, head: .78, row: .98, title: .66, mem: 1.12, side: .17, foot: .26 } : { size: [14, 7], w: n > 2 ? 3.95 : 4.1, gap: n > 2 ? 1.02 : 1.9, head: .86, row: 1.08, title: .7, mem: 1.32, side: .22, foot: .36 };
  if (!memory) L.row = (3 * L.row + L.title + L.mem) / 3 * .93; const h = L.head + 3 * L.row + L.foot + (memory ? L.title + L.mem : 0), y = (L.size[1] - h) / 2, x0 = (L.size[0] - n * L.w - (n - 1) * L.gap) / 2;
  return { ...L, small, h, y, x: (i) => x0 + i * (L.w + L.gap), iw: L.w - 2 * L.side, list: y + L.head, low: y + L.head + 3 * L.row + L.title, mid: y + L.head + 1.5 * L.row };
}
/* how the crossed-off tags lie in their box: the more there are, the smaller they get */
const grid = (n) => (n <= 3 ? [3, 1] : n <= 6 ? [3, 2] : n <= 8 ? [4, 2] : n <= 18 ? [6, 3] : n <= 32 ? [8, 4] : n <= 44 ? [11, 4] : n <= 60 ? [15, 4] : [16, 5]);
const MOST = 80;

/* s: { version, phones: [{ k, cards, seen, size, says: [words, tone], signal }], pairs: [{ a, b, cut, on, lights }], from: { card: phone }, focus, hurt, tick: [cards], marks(at), press } */
export function picture(s, room) {
  const L = plan(room, s.phones.length, s.version > 0), v = { size: L.size, phones: [], knobs: [], empty: [], trays: [], bricks: [], boxes: [], links: [], sends: [], labels: [], marks: [], crash: s.crash, jolt: s.jolt }, has = (l, k) => !!l && l.includes(k), at = {};
  const everywhere = (id) => s.phones.every((p) => p.cards.some((c) => c.id === id && !c.dead));
  s.phones.forEach((p, i) => {
    const x = L.x(i), ix = x + L.side, row = (item) => L.list + ITEMS.indexOf(item) * L.row; at[p.k] = { x, right: x + L.w, mid: x + L.w / 2, row: (item) => [ix + L.iw / 2, row(item) + L.row / 2], low: [ix + L.iw / 2, L.low], y: L.y, bottom: L.y + L.h };
    v.phones.push({ k: p.k, name: NAME[p.k], head: L.head, signal: p.signal !== false, says: L.small ? p.says : null, memory: s.version > 0 });
    v.trays.push({ k: p.k, at: [ix, L.list], size: [L.iw, 3 * L.row], slots: [1, 3], inset: .04 });
    if (!L.small && s.people !== false) v.boxes.push({ k: 'who/' + p.k, kind: 'person', at: [i ? x + L.w + .98 : x - .98, L.y + L.h - .5], name: null, tag: p.says, act: 0 });
    const card = (c, box, more) => { const k = `${p.k}/${c.id}`, src = s.from?.[k]; v.bricks.push({ k, at: [box[0], box[1]], size: [box[2], box[3]], item: c.item, tag: c.tag, tone: c.tag && !c.dead ? TONE[who(c.tag)] : undefined, focus: has(s.focus, k), hurt: has(s.hurt, k), tick: has(s.tick, k), ...(src ? { from: `${src}/${c.id}` } : { enter: 'drop' }), ...more }); };
    for (const item of ITEMS) {
      const here = p.cards.filter((c) => c.item === item && !c.dead); if (!here.length && s.press) v.empty.push({ k: `put:${p.k}:${item}`, item, at: [ix, row(item)], size: [L.iw, L.row], missing: has(p.missing, item) });
      here.forEach((c, j) => card(c, [ix + .04 + j * (L.iw - .08) / here.length, row(item) + .04, (L.iw - .08) / here.length, L.row - .08], { solid: everywhere(c.id), press: s.press ? `take:${p.k}:${c.item}` : undefined }));
    }
    for (const item of s.coming?.[p.k] || []) v.bricks.push({ k: `${p.k}/new/${item}`, at: [ix + L.iw * .22, L.y - (L.small ? .02 : .1)], size: [L.iw * .74, L.row - .1], item, enter: 'drop', focus: true });
    if (!s.version) return; const low = [ix, L.low], dead = p.cards.filter((c) => c.dead);
    if (s.version < 3) {
      const [n, m] = s.version === 1 ? [3, 1] : grid(dead.length), cw = (L.iw - .08) / n, ch = (L.mem - .08) / m; v.trays.push({ k: p.k + '/low', at: low, size: [L.iw, L.mem], name: 'crossed off', sub: dead.length > 4 ? String(dead.length) : '', inset: .04, slots: [n, m], cells: dead.length <= 6 });
      dead.slice(-MOST).forEach((c, j) => { const q = s.version === 1 ? ITEMS.indexOf(c.item) : j; card(c, [ix + .04 + (q % n) * cw, L.low + .04 + Math.floor(q / n) * ch, cw, ch], { dead: true, ...(s.version === 2 && dead.length > 8 ? { tone: TONE[who(c.tag)], heat: .42 } : { heat: .1 }) }); });
    } else {
      const names = s.phones.map((q) => q.k), cw = (L.iw - .08) / names.length; v.trays.push({ k: p.k + '/low', at: low, size: [L.iw, L.mem], name: 'adds seen', inset: .04, cells: false });
      names.forEach((q, j) => { const k = `${p.k}/seen/${q}`, n = p.seen[q] || 0; v.bricks.push({ k, at: [ix + .04 + j * cw, L.low + .04], size: [cw, L.mem - .08], tone: TONE[q], counter: NAME[q], heat: n ? .55 : .12, focus: has(s.focus, k) }); v.labels.push({ k: k + '/n', at: [ix + .04 + (j + .47) * cw, L.low + L.mem * (L.small ? .84 : .82)], value: n, show: (x) => String(Math.round(x)), size: L.small ? 1.25 : 1.75 }); });
    }
  });
  for (const q of s.pairs) {
    const i = s.phones.findIndex((p) => p.k === q.a), x1 = L.x(i) + L.w, x2 = L.x(i + 1), y1 = L.mid - (L.small ? .42 : .8), y2 = L.mid + (L.small ? .42 : .8); if (i < 0) continue;
    v.links.push({ k: `${q.a}>${q.b}`, from: [x1, y1], to: [x2, y1], sides: ['right', 'left'], cut: q.cut, flow: q.cut ? 0 : q.on || 0, plain: true, dim: q.quiet }, { k: `${q.b}>${q.a}`, from: [x2, y2], to: [x1, y2], sides: ['left', 'right'], cut: q.cut, flow: q.cut ? 0 : q.on || 0, plain: true, dim: q.quiet });
    v.knobs.push({ k: `${q.a}:${q.b}`, at: [(x1 + x2) / 2, L.mid], cut: !!q.cut, press: s.press ? `cut:${q.a}:${q.b}` : undefined, tight: L.gap < .5 });
    for (const l of q.lights || []) { const there = l.from === q.a; v.sends.push({ k: l.k, from: there ? [x1, y1] : [x2, y2], to: there ? [x2, y1] : [x1, y2], t: l.t, ms: l.ms, wait: l.wait, text: L.gap > 1.5 ? l.text : undefined, tone: 'back', lost: l.lost }); }
  }
  for (const m of s.marks?.(at, L) || []) v.marks.push(m); for (const l of s.arrows || []) v.links.push({ ...l, above: true }); return v;
}

/* ---------- drawn for this lab ---------- */
const ICON = {
  milk(g, s) { g.beginPath(); g.rect(-.27 * s, -.12 * s, .54 * s, .6 * s); g.moveTo(-.27 * s, -.12 * s); g.lineTo(-.15 * s, -.34 * s); g.lineTo(.15 * s, -.34 * s); g.lineTo(.27 * s, -.12 * s); g.rect(-.15 * s, -.48 * s, .3 * s, .14 * s); g.fill(); g.stroke(); g.beginPath(); g.moveTo(-.27 * s, .16 * s); g.quadraticCurveTo(-.09 * s, .06 * s, 0, .16 * s); g.quadraticCurveTo(.12 * s, .27 * s, .27 * s, .16 * s); g.stroke(); },
  eggs(g, s) { for (const [x, y, a] of [[.19, .1, .25], [-.17, .06, -.2]]) { g.save(); g.translate(x * s, y * s); g.rotate(a); g.beginPath(); g.moveTo(0, -.34 * s); g.bezierCurveTo(.2 * s, -.3 * s, .27 * s, .02 * s, .23 * s, .15 * s); g.bezierCurveTo(.17 * s, .36 * s, -.17 * s, .36 * s, -.23 * s, .15 * s); g.bezierCurveTo(-.27 * s, .02 * s, -.2 * s, -.3 * s, 0, -.34 * s); g.fill(); g.stroke(); g.restore(); } },
  bread(g, s) { g.beginPath(); g.moveTo(-.4 * s, .34 * s); g.lineTo(-.4 * s, .02 * s); g.bezierCurveTo(-.56 * s, -.34 * s, .56 * s, -.34 * s, .4 * s, .02 * s); g.lineTo(.4 * s, .34 * s); g.closePath(); g.fill(); g.stroke(); g.beginPath(); for (const x of [-.17, .02, .21]) { g.moveTo(x * s, -.13 * s); g.lineTo((x - .08) * s, .05 * s); } g.stroke(); },
};
const icon = (g, item, x, y, s, dark, wide) => { const d = ICON[item]; if (!d) return; g.save(); g.translate(x, y); g.lineWidth = wide; g.lineJoin = g.lineCap = 'round'; g.strokeStyle = dark ? INK : PAPER; g.fillStyle = dark ? 'rgba(255,255,255,.75)' : 'rgba(236,240,244,.16)'; d(g, s); g.restore(); };

/* a price tag with a hole: the name of an add. Gives its width; `side` 1: it ends at x, 0: it starts there, .5: in the middle */
function ticket(api, text, x, y, z, tone, side = 0) {
  const { g, pad } = api; pad.font(700, z); const h = z * 1.42, tip = h * .42, w = g.measureText(text).width + tip + z * .95, l = x - w * side; g.beginPath(); g.moveTo(l, y); g.lineTo(l + tip, y - h / 2); g.lineTo(l + w, y - h / 2); g.lineTo(l + w, y + h / 2); g.lineTo(l + tip, y + h / 2); g.closePath(); g.fillStyle = rgba(tone); g.fill(); g.lineWidth = 1; g.strokeStyle = 'rgba(6,11,17,.55)'; g.stroke();
  g.fillStyle = 'rgba(6,11,17,.8)'; g.beginPath(); g.arc(l + tip * 1.05, y, z * .13, 0, 7); g.fill(); g.fillStyle = INK; g.textAlign = 'left'; g.fillText(text, l + tip + z * .45, y + z * .36); return w;
}

function under(api) {
  const { g, pad, view, where, V, words } = api, k = pad.k, F = api.fs;
  for (const p of view.phones || []) {
    const a = where(p.k), b = p.memory && where(p.k + '/low'); if (!a) continue; const e = Math.min(11 * k, V(.2) + 2), x = a.x - e, w = a.w + 2 * e, y = a.y - V(p.head), y2 = (b ? b.y + b.h : a.y + a.h) + V(.22), r = Math.min(20 * k, w * .11);
    g.fillStyle = 'rgba(3,7,11,.4)'; g.beginPath(); g.roundRect(x + 4 * k, y + 6 * k, w, y2 - y, r); g.fill(); const f = g.createLinearGradient(x, y, x + w, y2); f.addColorStop(0, '#2B3D50'); f.addColorStop(.5, '#1A2735'); f.addColorStop(1, '#121C27'); g.fillStyle = f; g.beginPath(); g.roundRect(x, y, w, y2 - y, r); g.fill(); g.lineWidth = 1.5; g.strokeStyle = 'rgba(168,196,224,.5)'; g.stroke();
    g.fillStyle = 'rgba(6,11,17,.75)'; g.beginPath(); g.roundRect(x + w / 2 - 17 * k, y + 5 * k, 34 * k, 3.4 * k, 2 * k); g.fill(); const base = a.y - V(p.head) * .24; words(p.name, a.x + 2 * k, base, 700, F * 1.08, PAPER);
    /* signal, or none */
    const B = 2.9 * k, right = a.x + a.w - 2 * k, up = [4, 7, 10, 13]; if (p.says) { const z = Math.max(10.5, F * .9); pad.font(700, F * 1.08); const from = a.x + 2 * k + g.measureText(p.name).width + 6; pad.font(600, z); if (right - B * 8 - g.measureText(p.says[0]).width > from) words(p.says[0], right - B * 8, base, 600, z, p.says[1] === 'bad' ? '#FFB3A4' : SOFT, 'right'); } up.forEach((h, i) => { g.fillStyle = p.signal ? PAPER : 'rgba(160,180,200,.3)'; g.fillRect(right - (4 - i) * B * 1.6, base - h * k, B, h * k); });
    if (!p.signal) { g.strokeStyle = '#FF7A66'; g.lineWidth = 1.8 * k; g.lineCap = 'round'; g.beginPath(); g.moveTo(right - 6.4 * B, base - 12 * k); g.lineTo(right, base); g.stroke(); g.lineCap = 'butt'; }
  }
}

/* what stands on a card: the thing, its name, and the tag of the add */
function face(api, o) {
  const { g, pad, words } = api, it = o.it, n = o.now, R = api.where(o.key), k = pad.k, al = n.a * (1 - .66 * (n.dim || 0)); if (!R || al < .04 || R.w < 15 || R.h < 12) return;
  const d = clamp(Math.min(R.w, R.h) * .15, 1.5, 8 * k), x = R.x, y = R.y + d / 1.74, w = R.w - d, h = R.h - d / 1.74, dark = n.solid > .5, cy = y + h / 2, col = dark ? INK : '#fff'; g.save(); g.globalAlpha = al;
  if (it.counter) { const [t, z] = pad.fit(it.counter, it.counter[0], w - 4, api.fs * .92, 600); if (t) words(t, x + w / 2, y + z * 1.35, 600, z, SOFT, 'center'); g.restore(); return; }
  const text = (t, tx, ty, z, side = 'left') => { if (dark) { pad.font(700, z); g.textAlign = side; g.fillStyle = col; g.fillText(t, tx, ty); return g.measureText(t).width; } return words(t, tx, ty, 700, z, col, side); };
  if (it.dead) {
    const fall = o.tw.y, p = fall ? clamp(fall.t / fall.ms, 0, 1) : 1, label = it.tag ? say(it.tag) : it.item, z = clamp(Math.min(h * .4, w * (it.tag ? .19 : .22)), 0, api.fs), short = it.tag ? it.tag.replace(':', '')[0] + split(it.tag)[1] : label;
    if (it.tag) { const q = z >= 10.5 ? z : 10.5, t = z >= 10.5 ? label : short; pad.font(700, q); if (g.measureText(t).width + q * 1.5 < w + 1 && h > q * 1.3) { g.globalAlpha = al * .8; ticket(api, t, x + w / 2, cy, q, api.tone(TONE[who(it.tag)]), .5); } }
    else { const s = Math.min(h * .42, w * .5); g.globalAlpha = al * .6; if (h > 38) icon(g, it.item, x + w / 2, cy - h * .13, s, false, 1.5); const [t, q] = pad.fit(it.item, null, w - 4, Math.max(10.5, z), 700); if (t) text(t, x + w / 2, h > 38 ? cy + h * .33 : cy + q * .36, q, 'center'); }
    g.globalAlpha = al; g.lineCap = 'round'; const rise = Math.min(h * .72, w * .8); for (const [lw, c] of [[3.4 * k, 'rgba(6,11,17,.8)'], [1.6 * k, PAPER]]) { g.lineWidth = lw; g.strokeStyle = c; g.beginPath(); g.moveTo(x + w * .1, cy + rise / 2); g.lineTo(x + w * (.1 + .8 * p), cy + rise * (.5 - p)); g.stroke(); } g.restore(); return;
  }
  const z = clamp(h * .4, 10.5, 17 * k), tag = it.tag && say(it.tag), T = it.tag && api.tone(TONE[who(it.tag)]); pad.font(700, z); const nw = g.measureText(it.item).width, s = Math.min(h * .72, 40 * k); pad.font(700, z * .86); const tw = tag ? g.measureText(tag).width + z * 1.4 : 0;
  if (w > nw + s + tw + 26 * k) { icon(g, it.item, x + 9 * k + s * .45, cy, s, dark, 1.7 * Math.max(.8, k)); text(it.item, x + 17 * k + s, cy + z * .36, z); if (tag) ticket(api, tag, x + w - 7 * k, cy, z * .86, T, 1); }
  else if (tag && h > z * 2.5) { const m = Math.min(z, 14.5 * k), [t, q] = pad.fit(it.item, null, w - 4, m, 700); if (t) text(t, x + w / 2, cy - h * .1, q, 'center'); const long = w > 5.2 * 10.5; const [t2, q2] = pad.fit(long ? tag : tag[0] + split(it.tag)[1], tag[0] + split(it.tag)[1], w - 16 * k, clamp(q * .9, 10.5, 14 * k), 700); if (t2) ticket(api, t2, x + w / 2, cy + h * .24, q2, T, .5); }
  else if (tag && (pad.font(700, 10.5), g.measureText(tag).width + 16.5 + Math.min(s, 17) * .56 + 5 < w)) { const q = Math.min(s, 17); icon(g, it.item, x + 3 + q * .28, cy, q, dark, 1.3); ticket(api, tag, x + w - 2, cy, 10.5, T, 1); }
  else { const wide = w > nw + s + 14 * k; if (wide) { icon(g, it.item, x + 7 * k + s * .45, cy, s, dark, 1.5); text(it.item, x + 12 * k + s, cy + z * .36, z); } else { const [t, q] = pad.fit(it.item, null, w - 4, z, 700); if (t) text(t, x + w / 2, cy + q * .36, q, 'center'); } }
  g.restore();
}

function over(api) {
  const { g, pad, view, X, Y, U, V, words } = api, k = pad.k;
  for (const e of view.empty || []) { const x = X(e.at[0]), y = Y(e.at[1]), w = U(e.size[0]), h = V(e.size[1]), on = pad.hot === e.k; pad.hit(e.k, x, y, w, h); if (on) { g.strokeStyle = PAPER; g.lineWidth = 1.6; g.beginPath(); g.roundRect(x + 4, y + 4, w - 8, h - 8, 5); g.stroke(); } if (e.missing) { g.setLineDash([5 * k, 5 * k]); g.lineWidth = 1.6; g.strokeStyle = '#FF7A66'; g.strokeRect(x + 5, y + 5, w - 10, h - 10); g.setLineDash([]); } g.globalAlpha = on || e.missing ? 1 : .45; words(e.missing ? `${e.item}?` : `+ ${e.item}`, x + w / 2, y + h / 2 + api.fs * .36, 600, api.fs, e.missing ? '#FFB3A4' : on ? PAPER : SOFT, 'center'); g.globalAlpha = 1; }
  /* a card that flies covers what stands on the cards below it */
  const cards = pad.all('b'), flying = cards.filter((o) => (o.now.up || 0) > .02).map((o) => api.where(o.key));
  for (const o of [...cards].sort((p, q) => (p.now.up || 0) - (q.now.up || 0))) {
    if (flying.length && !(o.now.up > .02)) { g.save(); g.beginPath(); g.rect(0, 0, pad.W, pad.H); for (const r of flying) g.rect(r.x, r.y, r.w, r.h); g.clip('evenodd'); face(api, o); g.restore(); } else face(api, o);
    if (o.it.press !== undefined && pad.hot === o.it.press) { const r = api.where(o.key); g.strokeStyle = PAPER; g.lineWidth = 1.8; g.strokeRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2); }
  }
  for (const q of view.knobs || []) {
    const x = X(q.at[0]), y = Y(q.at[1]), r = (q.tight ? 8.5 : 11.5) * Math.max(.9, k), hot = q.press && pad.hot === q.press; if (q.press) pad.hit(q.press, x - r, y - r, 2 * r, 2 * r); if (q.cut) { pad.cross(x, y, r); } else { g.fillStyle = '#24313E'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.lineWidth = 1.4; g.strokeStyle = 'rgba(168,196,224,.75)'; g.stroke(); g.lineWidth = 1.7 * Math.max(.8, k); g.lineCap = 'round'; g.strokeStyle = PAPER; g.beginPath(); for (const s of [1, -1]) { const w = r * .5, yy = y - s * r * .26; g.moveTo(x - w, yy); g.lineTo(x + w, yy); g.moveTo(x + s * w * .45, yy - r * .22); g.lineTo(x + s * w, yy); g.lineTo(x + s * w * .45, yy + r * .22); } g.stroke(); g.lineCap = 'butt'; }
    if (hot) { g.lineWidth = 2; g.strokeStyle = YELLOW; g.beginPath(); g.arc(x, y, r + 3, 0, 7); g.stroke(); }
  }
}
export const createStage = (canvas, o) => board(canvas, { ...o, under, over });
