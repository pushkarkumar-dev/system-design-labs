/* The picture of the log: a punched tape, rails under it, and readers on carts whose lamp shines up at the message they
   read. story.js and live.js say what is there (`facts`), this file says where it stands.
   facts: { version, tapes: [{ list, end, files, name, sub, off }], carts: [{ k, name, tape, rail, at, lit, off, aside, tag, sub }],
            flags: [{ tape, at, text, focus }], notes, shop, sends, beam, tab, marks, hurt, look, legend, crash, ... } */
import { createStage } from '../../board.js';
import { rgba } from '../../ink.js';

const COLOR = { 1: [255, 185, 138], 2: [168, 224, 176] }, LAMP = [255, 236, 196];
export const TONE = { mail: 1, stats: 2 };
const EDGE = .18, BAND = 1 + 2 * EDGE, GAP = .42;

/* where the rows stand, in units of the board. A phone gets the same rows with less air */
const rows = (f, narrow) => {
  if (f.version === 3) return narrow ? { w: 8, h: 7.6, left: .75, tapes: [.62, 3.92], rails: [3.32, 6.62], notes: 6.86 } : { w: f.wide || 12.6, h: 7.75, left: 1.95, tapes: [.62, 3.86], rails: [3.28, 6.52], notes: 6.86 };
  const two = f.rails !== 1, top = f.version === 2 ? 1.25 : .85; return { w: narrow ? 8 : f.wide || 12, h: top + BAND + (two ? 3.75 : 2.2) + (f.legend ? .5 : 0), left: narrow ? .4 : .55, tapes: [top], rails: two ? [top + BAND + 1.55, top + BAND + 3.3] : [top + BAND + 1.55] };
};

export function picture(f, { narrow }) {
  const v = f.version, R = rows(f, narrow), fw = f.frame && !narrow ? f.frame : 1, shop = f.shop && !narrow, end = R.w - (shop ? 2.55 : .15), quick = !!f.quick, CART = narrow ? [1.5, .9] : [1.62, .94];
  const shift = (t, n) => { if (v < 2) return 0; let i = 0; for (const x of t.files) if (x.base <= n) i = x.no; return i * (v === 2 ? GAP : 0); }, X = (t, n) => R.left + n * fw + shift(t, n);
  /* the camera follows the end of the tape, or `look`: the message that has to be seen */
  const room = end - R.left - .5, ends = Math.max(...f.tapes.map((t) => X(t, t.end))), aim = f.look === undefined ? ends : Math.min(ends, X(f.tapes[0], f.look) + room * (f.ahead ?? .55)), cam = Math.max(0, aim - R.left - room), stop = cam + end;
  const bricks = [], trays = [], labels = [], marks = [], sends = [], beams = [], carts = [], boxes = [], inside = (x, w = fw) => x + w > cam - 1.5 && x + w < stop + (narrow ? .9 : .35);

  f.tapes.forEach((t, p) => {
    const y = R.tapes[p], files = v === 2 ? t.files : t.files.slice(0, 1);
    files.forEach((x, i) => { const next = files[i + 1], from = v === 2 ? X(t, x.base) : X(t, t.list[0]?.n ?? 0), a = Math.max(cam - .6, from - .12), b = next ? X(t, next.base) - GAP + .06 : stop; if (b > cam - 1 && b > a) trays.push({ k: `tape${p}:${v === 2 ? x.no : 0}`, band: true, cut: [from > cam - .5, !!next], at: [a, y], size: [b - a, BAND], fw, look: 'none', off: t.off, frames: from }); });
    if (v === 3) {
      /* the name stands before the tape. When the tape has moved on, it stands above it, unless the bookmark is there */
      const high = narrow || cam > .25, flag = (f.flags || []).find((l) => l.tape === p); if (!high) labels.push({ k: 'name' + p, at: [cam + R.left - .35, y + BAND / 2 + .02], text: t.name, align: 'right', size: 1.05 }, { k: 'sub' + p, at: [cam + R.left - .35, y + BAND / 2 + .36], text: t.sub, align: 'right', size: .92, tone: 'plain', weight: 500 });
      else if (!flag || X(t, flag.at) > cam + (narrow ? 2.3 : 2)) labels.push({ k: 'high' + p, at: [cam + .15, y - .2], text: t.name, align: 'left', size: 1.05 });
    }
    else labels.push({ k: 'name' + p, at: [cam + (narrow ? .15 : R.left), y - (v === 2 ? .84 : .24)], text: `${t.name}: ${t.sub}`, align: 'left', size: 1.05 });
    for (const m of t.list) { const x = X(t, m.n); if (!inside(x)) continue; bricks.push({ k: `m${m.id ?? p + ':' + m.n}`, at: [x, y + EDGE], size: [fw, 1], text: String(m.n), sub: narrow ? undefined : m.who, solid: m.solid, hurt: f.hurt?.includes(p * 1000 + m.n), enter: quick ? undefined : 'drop', press: f.press ? `find:${p}:${m.n}` : undefined }); }
    if (v === 2) for (const x of t.files) {
      if (x.base >= t.end) continue; const at = X(t, x.base), last = t.files.at(-1) === x; if (at + 8 * fw > cam + (narrow ? 2.4 : 1.2) && at < stop - .8) labels.push({ k: `file${x.no}`, at: [Math.max(at + .04, cam + .15), y - (narrow ? .42 : .36)], text: `file ${x.base}.log`, align: 'left', size: .92, tone: 'plain', weight: last ? 700 : 500 });
      for (const n of x.index) { const at2 = X(t, n) + fw / 2; if (at2 > cam + .1 && at2 < stop) labels.push({ k: `tab${n}`, at: [at2 + (n === x.base && !narrow ? 1.02 : 0), y - .02], text: String(n), size: .85, plate: f.tab === n ? 'gold' : 'plain', hook: [at2, y] }); }
    }
  });
  for (const c of f.carts || []) {
    const t = f.tapes[c.tape], y = R.rails[v === 3 ? c.tape : c.rail], [w, h] = CART, n = Math.max(c.at, t.list[0]?.n ?? 0), x = Math.min(X(t, n) + fw / 2 - w / 2 - (c.aside ? w + .12 : 0), stop + (narrow ? 0 : .5) - w), gone = x + w * .6 < cam;
    bricks.push({ k: 'cart:' + c.k, at: [gone ? cam - w * .62 : x, y - h - .13], size: [w, h], text: gone ? '' : c.name, short: c.short, sub: gone ? undefined : c.sub, tone: c.tone, heat: c.off ? .12 : 1, dim: c.off, focus: c.focus, ms: quick ? 230 : c.ms, press: c.press });
    carts.push({ k: 'cart:' + c.k, tape: R.tapes[c.tape], frame: c.at < t.end && !c.aside ? `m${c.id ?? c.tape + ':' + c.at}` : null, lit: c.lit && !c.off && !gone, off: c.off, tone: COLOR[c.tone] });
    if (gone) marks.push({ k: 'far:' + c.k, to: 'cart:' + c.k, text: `${c.name} is at ${c.at}`, tone: 'dark', side: 'right' }); else if (c.tag) marks.push({ k: 'say:' + c.k, to: 'cart:' + c.k, text: (narrow && c.tag[3]) || c.tag[0], tone: c.tag[1], side: c.tag[2] || (x > cam + end * .62 ? 'left' : 'right') });
  }
  /* the saved place: a bookmark that stands between two messages and looks out at the top */
  for (const l of f.flags || []) { const t = f.tapes[l.tape], x = X(t, l.at); if (x > cam - .5 && x < stop + (narrow ? .3 : .2)) labels.push({ k: 'flag' + l.tape, at: [x, R.tapes[l.tape] - .12], text: narrow ? l.short : l.text, size: .98, plate: l.focus ? 'gold' : 'plain', ribbon: R.tapes[l.tape] + BAND }); }
  if (f.notes && !narrow) { const show = 9, l = f.notes.slice(-show), w = .92, x0 = cam + R.left; labels.push({ k: 'notes', at: [x0 - .35, R.notes + .5], text: 'places', align: 'right', size: 1.05 }); trays.push({ k: 'notes', band: true, small: true, cut: [true, false], at: [x0 - .1, R.notes], size: [show * w + .2, .74], fw: w, look: 'none' }); l.forEach((m, i) => bricks.push({ k: 'note' + m.n, at: [x0 + i * w, R.notes + .1], size: [w, .54], text: `${m.p}: ${m.place}`, solid: true, enter: quick ? undefined : 'drop', focus: m.focus })); }
  if (shop) boxes.push({ k: 'shop', kind: 'app', at: [cam + R.w - 1.22, v === 3 ? 4.1 : R.tapes[0] + 1.34], name: 'The shop', act: f.shop.act ?? .4, tag: f.shop.tag, off: f.shop.off });
  for (const s of f.sends || []) sends.push({ ...s, from: shop ? 'shop' : [cam + R.w - .3, .3], to: [X(f.tapes[s.tape || 0], s.n) + fw / 2, R.tapes[s.tape || 0] + .7] });
  if (f.beam) { const t = f.tapes[f.beam.tape || 0], y = R.tapes[f.beam.tape || 0], x = X(t, f.beam.at); if (inside(x)) beams.push({ k: 'beam', at: [x - .04, y - .06], size: [fw + .08, BAND + .12], ms: f.beam.ms }); }
  for (const m of f.marks || []) marks.push({ side: 'top', ...m });
  /* what the two materials mean */
  if (f.legend) { const y = R.h - .52, x = cam + (narrow ? .4 : R.left); bricks.push({ k: 'is:glass', at: [x, y], size: [.42, .4], text: '' }, { k: 'is:stone', at: [x + (narrow ? 3.3 : 2.7), y], size: [.42, .4], text: '', solid: true }); labels.push({ k: 'is:1', at: [x + .55, y + .3], text: 'only in memory', align: 'left', size: .98, weight: 500 }, { k: 'is:2', at: [x + (narrow ? 3.85 : 3.25), y + .3], text: 'on the disk', align: 'left', size: .98, weight: 500 }); }
  return { size: [R.w, R.h], cam: [cam, 0], quick, trays, bricks, labels, marks, sends, beams, boxes, rails: R.rails, railEnd: end + (narrow ? .3 : 0), carts, crash: f.crash, jolt: f.jolt, burst: f.burst, arc: false };
}

/* ---------- drawn for this lab alone ---------- */
/* the tape: a dark band with punched holes along both edges. It runs on to the right, and is cut where a file ends */
function tapeBand({ g, pad, where, U }, t) {
  const r = where(t.k); if (!r) return; const o = pad.get('t', t.k), k = pad.k, fw = U(t.fw), x0 = r.x, x1 = r.x + r.w, edge = r.h * (EDGE / BAND), dark = o.now.off, [cl, cr] = t.cut; g.save(); g.globalAlpha = o.now.a;
  const c = 5 * k; g.beginPath(); g.moveTo(x0, r.y); if (cr) { g.lineTo(x1, r.y); g.lineTo(x1 - c, r.y + r.h * .25); g.lineTo(x1, r.y + r.h * .5); g.lineTo(x1 - c, r.y + r.h * .75); g.lineTo(x1, r.y + r.h); } else { g.lineTo(x1, r.y); g.lineTo(x1, r.y + r.h); } g.lineTo(x0, r.y + r.h); g.closePath();
  const f = g.createLinearGradient(0, r.y, 0, r.y + r.h); f.addColorStop(0, rgba([34, 54, 75], .96 - dark * .5)); f.addColorStop(.5, rgba([19, 32, 46], .96 - dark * .4)); f.addColorStop(1, rgba([29, 46, 64], .96 - dark * .5)); g.fillStyle = f; g.fill(); g.strokeStyle = rgba([150, 184, 218], .38 - dark * .22); g.lineWidth = 1.2; g.beginPath(); g.moveTo(x0, r.y); g.lineTo(x1, r.y); g.moveTo(x0, r.y + r.h); g.lineTo(x1, r.y + r.h); if (cl) { g.moveTo(x0, r.y); g.lineTo(x0, r.y + r.h); } g.stroke();
  if (!t.small) { const step = fw / 3, hw = Math.min(step * .5, 13 * k), hh = Math.max(2.4, edge * .5), first = ((where([t.frames, 0]).x - x0) % step + step) % step; g.fillStyle = '#0B141D'; g.strokeStyle = rgba([150, 184, 218], .18); for (let x = x0 + first + step / 2; x < x1 - hw * .6; x += step) for (const y of [r.y + edge * .5, r.y + r.h - edge * .5]) { if (x < -20 || x > pad.W + 20 || x < x0 + hw * .5) continue; g.beginPath(); g.roundRect(x - hw / 2, y - hh / 2, hw, hh, hh * .4); g.fill(); g.stroke(); } }
  g.restore();
}
function rail({ g, pad, X, Y, U, view }, y) {
  const py = Y(y), k = pad.k, step = U(.5), off = ((X(0) % step) + step) % step, to = X(pad.get('cam', '').now.x + view.railEnd); g.fillStyle = 'rgba(110,142,174,.22)'; for (let x = off - step; x < to - 8 * k; x += step) g.fillRect(x, py - 1, 9 * k, 4.6 * k); g.fillStyle = 'rgba(160,190,220,.45)'; g.fillRect(0, py - 1.2 * k, to, 1.8 * k);
}
function under(api) {
  const { g, pad, where, view, X, Y } = api; for (const y of view.rails) rail(api, y); for (const t of view.trays) if (t.band) tapeBand(api, t);
  /* a tab points at the message that it stands for */
  for (const l of view.labels) if (l.hook) { const o = pad.get('c', l.k); if (!o) continue; const x = X(l.hook[0]), y = Y(l.hook[1]); g.globalAlpha = o.now.a; g.strokeStyle = l.plate === 'gold' ? 'rgba(255,198,40,.95)' : 'rgba(236,238,239,.75)'; g.lineWidth = 1.8 * pad.k; g.beginPath(); g.moveTo(where(l.k).x, y - 5 * pad.k); g.lineTo(x, y - 5 * pad.k); g.lineTo(x, y + 9 * pad.k); g.stroke(); g.globalAlpha = 1; }
}
function over(api) {
  const { g, pad, where, view, U, Y } = api, k = pad.k;
  for (const l of view.labels) if (l.ribbon !== undefined) { const p = where(l.k); if (!p) continue; g.strokeStyle = l.plate === 'gold' ? 'rgba(255,198,40,.95)' : 'rgba(236,238,239,.92)'; g.lineWidth = 2.6 * k; g.beginPath(); g.moveTo(p.x, p.y + 4 * k); g.lineTo(p.x, Y(l.ribbon) - 2 * k); g.stroke(); }
  /* the lamp of a cart shines at the message above it. A cart that hangs has no light */
  for (const c of view.carts) {
    const o = pad.get('b', c.k), r = where(c.k); if (!r || !o) continue; const mid = r.x + r.w * .47, low = r.y + r.h, wr = Math.max(3, r.h * .13), on = Math.max(0, (o.now.heat - .12) / .88), top = Y(c.tape), foot = Y(c.tape + BAND); g.save(); g.globalAlpha = o.now.a;
    for (const x of [r.x + r.w * .2, r.x + r.w * .74]) { g.beginPath(); g.arc(x, low + wr * .35, wr, 0, 7); g.fillStyle = '#0B1118'; g.fill(); g.lineWidth = 1.8 * k; g.strokeStyle = rgba(c.tone, c.off ? .4 : .95); g.stroke(); }
    if (c.lit && c.frame && r.y > foot - 6) { const w = (where(c.frame)?.w ?? U(1)) * .46, y0 = r.y + 2, f = g.createLinearGradient(0, y0, 0, foot); f.addColorStop(0, rgba(LAMP, .62 * on)); f.addColorStop(1, rgba(LAMP, .13 * on)); g.globalCompositeOperation = 'lighter'; g.fillStyle = f; g.beginPath(); g.moveTo(mid - 4 * k, y0); g.lineTo(mid + 4 * k, y0); g.lineTo(mid + w, foot); g.lineTo(mid - w, foot); g.closePath(); g.fill(); const up = g.createLinearGradient(0, foot, 0, top); up.addColorStop(0, rgba(LAMP, .16 * on)); up.addColorStop(1, rgba(LAMP, .03 * on)); g.fillStyle = up; g.fillRect(mid - w, top + (foot - top) * .13, w * 2, (foot - top) * .74); g.globalCompositeOperation = 'source-over'; }
    g.fillStyle = c.off ? '#4A5663' : rgba(LAMP, .95); g.beginPath(); g.arc(mid, r.y + 1.5 * k, 3.8 * k, Math.PI, 0); g.fill(); g.restore();
  }
}
export const stage = (canvas, o) => createStage(canvas, { ...o, under, over });
