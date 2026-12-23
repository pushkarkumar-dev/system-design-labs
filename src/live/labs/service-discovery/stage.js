/* What this lab draws: the registry's list and the caller's list side by side, a thread between each pair of twins,
   a ring of time around each entry, four servers whose hearts fill the rings, and the requests that fly past the
   registry. Only the pad and the frame come from board.js.

   view.servers [{ id, addr, state: 'on' | 'crashed' | 'left', tag: [words, tone], press }]
   view.board   [null | { addr, left: 0..1 or null, secs }] one place for each server, view.down: nobody reaches it
   view.card    the caller's own list, the same places, or null: the caller has none
   view.wire    true: the registry sends the list itself
   view.flies   [{ kind: 'beat' | 'write' | 'bye' | 'ask' | 'answer' | 'req' | 'list', id, wait, ms, lost, say } or with t: 0..1 under traffic]
   view.say     { orders | board | card: [words, tone] }   view.failed, view.good, view.clock (ms), view.age
   view.focus   'board' | 'card' | 'orders' | 's2' | 'row2' | 'wire'
   view.at      { board, card, fail }: ms after which these change. `at` and `wait` count from the moment when the picture comes. */
import { createStage as board } from '../../board.js';
import { BLOOD, EASE, FAIL, GOOD, INK, PAPER, PINK, SHADE, SOFT, YELLOW, blend, clamp, lerp, rgba } from '../../ink.js';
import { machine } from '../../machines.js';

const NIGHT = [9, 17, 27], WHITE = [255, 255, 255], BLUE = [116, 178, 244], ORANGE = [255, 172, 92], RED = [236, 92, 74];
const PLATES = { plain: [PAPER, INK], bad: [PINK, BLOOD], gold: [YELLOW, INK], dark: [SHADE, '#E3E8EC'], good: ['#CDEFD8', '#0F3B22'] };
const port = (addr) => ':' + (7000 + +addr), name = (id) => 'pay-' + id;

export function createStage(canvas, o = {}) {
  let snap = true, t0 = 0, last = null, before = null, prev = null;
  const fill = [], beats = new Map(), falls = [], lit = new Map(), seen = [null, null], done = new WeakSet();
  const since = (pad) => (snap || pad.calm || last?.live ? 1e9 : (pad.time - t0) * 1000);

  /* ---------- where everything stands ---------- */
  function plan(pad) {
    const { W, H, narrow } = pad, k = pad.k;
    if (narrow) {
      const row = clamp((H - 140) / 4, 21, 27), head = 18, top = 3, bx = 5, bw = W * .53, cw = W * .29, cx = W - cw - 5, floor = H - 16, s = .56;
      return { W, H, k, narrow, row, head, top, bx, bw, cx, cw, floor, s, z: 11, xs: [.085, .26, .435, .61].map((q) => q * W), ox: W * .86, low: top + head + row * 4 + 2 };
    }
    const row = clamp(H * .112, 27, 84), head = row * .8, top = 8, s = clamp(Math.min(H / 450, W / 820), .72, 2.1), floor = H - 52 * s;
    return { W, H, k, narrow, row, head, top, bx: W * .1, bw: W * .42, cx: W * .66, cw: W * .27, floor, s, z: clamp(row * .34, 11.2, 22), xs: [.08, .235, .39, .545].map((q) => q * W), ox: W * .8, low: top + head + row * 4 };
  }
  const rowY = (P, i) => P.top + P.head + P.row * i + P.row / 2;
  const ringAt = (P, i) => [P.bx + P.row * .62, rowY(P, i)];
  const serverTop = (P) => P.floor - 62 * P.s;
  /* the ways of the things that fly, as curves of three points */
  function way(P, f) {
    const i = (f.id || 1) - 1, st = serverTop(P), sx = P.xs[i], orders = [P.ox, st + 4];
    if (f.kind === 'beat' || f.kind === 'write' || f.kind === 'bye') { const [rx, ry] = ringAt(P, i); return [[sx, st - 10 * P.s], [sx + (rx - sx) * .1, ry + (st - ry) * .22], [rx, ry]]; }
    if (f.kind === 'req') return [orders, [(P.ox + sx) / 2, P.low - (P.narrow ? 6 : 4)], [sx + 12 * P.s, st - 4]];
    const door = [P.bx + P.bw * .86, P.low + 3];
    if (f.kind === 'ask') return [orders, [(P.ox + door[0]) / 2, st], door];
    if (f.kind === 'answer') return [door, [(P.ox + door[0]) / 2 + 20 * P.s, P.low + 10], orders];
    const y = P.top + P.head * .5; return [[P.bx + P.bw * .72, y + P.row * 1.6], [(P.bx + P.bw + P.cx) / 2, y - P.row * .2], [P.cx + P.cw * .5, y + P.row * 1.6]];
  }
  const on = ([a, c, b], t) => { const u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]; };

  /* ---------- small shapes ---------- */
  function heart(g, x, y, r, color, a = 1) {
    g.save(); g.globalAlpha *= a; g.translate(x, y); g.scale(r / 10, r / 10); g.beginPath(); g.moveTo(0, 8); g.bezierCurveTo(-13, -1, -9, -11, -4.5, -8.6); g.bezierCurveTo(-2, -7.4, -.5, -6, 0, -4.4); g.bezierCurveTo(.5, -6, 2, -7.4, 4.5, -8.6); g.bezierCurveTo(9, -11, 13, -1, 0, 8); g.closePath(); g.lineWidth = 3.2; g.strokeStyle = 'rgba(6,11,17,.85)'; g.stroke(); g.fillStyle = color; g.fill(); g.restore();
  }
  const pulse = (pad, key) => (beats.has(key) && !snap && !pad.calm ? Math.exp(-(pad.time - beats.get(key)) * 4.5) : 0);
  function box(api, x, y, w, h, { r = 8, back = 'rgba(7,13,20,.82)', line = 'rgba(150,184,218,.38)', wide = 1.3, dash = false } = {}) {
    const { g, pad } = api; g.beginPath(); g.roundRect(x, y, w, h, Math.min(r * pad.k, 12)); if (back) { g.fillStyle = back; g.fill(); } if (dash) g.setLineDash([5 * pad.k, 5 * pad.k]); g.lineWidth = wide; g.strokeStyle = line; g.stroke(); g.setLineDash([]);
  }

  /* ---------- one line of a list ---------- */
  function line(api, P, x, y, w, id, e, { ring = false, bad = false, gold = false, dim = false, alpha = 1, key = '' } = {}) {
    const { g, pad, words } = api, h = P.row - (P.narrow ? 3 : 6), z = P.z, flash = lit.has(key) && !snap ? Math.max(0, 1 - (pad.time - lit.get(key)) / .55) : 0;
    g.save(); g.globalAlpha *= alpha * (dim ? .45 : 1);
    box(api, x, y - h / 2, w, h, { r: 5, back: bad ? rgba(blend(NIGHT, RED, .34)) : 'rgba(34,52,70,.96)', line: gold ? YELLOW : bad ? rgba(FAIL, .9) : 'rgba(150,184,218,.42)', wide: gold ? 2.4 * pad.k : 1.2 });
    if (flash) { g.beginPath(); g.roundRect(x, y - h / 2, w, h, Math.min(5 * pad.k, 12)); g.fillStyle = rgba(WHITE, flash * flash * .6); g.fill(); }
    let tx = x + (P.narrow ? 5 : 10 * pad.k);
    if (ring) {
      const cx = x + P.row * .5 + 1, rr = h * .38;
      if (e.left !== null) {
        const left = clamp(e.shown ?? e.left, 0, 1), c = left > .5 ? BLUE : left > .24 ? ORANGE : RED;
        g.lineWidth = Math.max(2.6, h * .12); g.strokeStyle = 'rgba(150,184,218,.2)'; g.beginPath(); g.arc(cx, y, rr, 0, 7); g.stroke();
        if (left > .004) { g.strokeStyle = rgba(c); g.beginPath(); g.arc(cx, y, rr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left); g.stroke(); }
        heart(g, cx, y + rr * .04, rr * (.5 + .3 * pulse(pad, 'row' + id)), rgba(blend(c, WHITE, .35)));
      } else { g.fillStyle = rgba(BLUE, .8); g.beginPath(); g.arc(cx, y, Math.max(2.5, h * .1), 0, 7); g.fill(); }
      tx = x + P.row + (P.narrow ? 2 : 6 * pad.k);
    }
    const nw = words(name(id), tx, y + z * .36, 700, z, PAPER);
    words(port(e.addr), tx + nw + (P.narrow ? 5 : 12 * pad.k), y + z * .36, 500, z, SOFT);
    if (ring && e.secs !== null && e.secs !== undefined) words(`${e.secs} s`, x + w - (P.narrow ? 5 : 10 * pad.k), y + z * .36, 700, z, e.left > .24 ? PAPER : '#FFB4A6', 'right');
    g.restore();
  }
  /* an empty place, where a line could be */
  function hole(api, P, x, y, w, id, missing) {
    const h = P.row - (P.narrow ? 3 : 6); box(api, x, y - h / 2, w, h, { r: 5, back: null, line: missing ? rgba(FAIL, .75) : 'rgba(150,184,218,.2)', dash: true });
    if (missing) api.words(`no ${name(id)}`, x + w / 2, y + P.z * .36, 600, P.z, '#FFB4A6', 'center');
  }

  /* ---------- the two lists ---------- */
  function panel(api, P, x, w, title, short, right, { off = false, gold = false } = {}) {
    const { g, pad, words, fs } = api, h = P.head + P.row * 4 + (P.narrow ? 2 : 4), z = clamp(P.z * 1.06, 11.2, 23);
    g.fillStyle = 'rgba(3,7,11,.45)'; g.beginPath(); g.roundRect(x + 2, P.top + 4, w, h, 10 * pad.k); g.fill();
    box(api, x, P.top, w, h, { back: off ? '#0B1017' : '#14202D', line: gold ? YELLOW : off ? rgba(FAIL, .8) : 'rgba(150,184,218,.45)', wide: gold ? 2.6 * pad.k : 1.4, dash: off });
    const [t, tz] = pad.fit(title, short, w - 14 - (right ? (P.narrow ? 34 : 90 * pad.k) : 0), z); if (t) words(t, x + (P.narrow ? 7 : 12 * pad.k), P.top + P.head * .5 + tz * .36, 700, tz, PAPER);
    if (right) words(right, x + w - (P.narrow ? 7 : 12 * pad.k), P.top + P.head * .5 + tz * .36, 500, Math.max(10.8, Math.min(fs * .96, z)), SOFT, 'right');
  }
  const clockText = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
  const stale = (view, b, c, i) => view.servers[i].state !== 'on' || view.servers[i].addr !== (b ?? c)?.addr;
  function lists(api, P, view) {
    const { g, pad, words, plate, fs } = api, b = view.board, c = view.card, gap = [P.bx + P.bw, P.cx], inset = P.narrow ? 3 : 7 * pad.k;
    panel(api, P, P.bx, P.bw, 'registry', null, clockText(view.clock), { off: view.down, gold: view.focus === 'board' });
    if (c) panel(api, P, P.cx, P.cw, 'the shop\u2019s own list', 'own list', view.age === undefined ? '' : `${view.age} s old`, { gold: view.focus === 'card' });
    else {
      const h = P.head + P.row * 4; box(api, P.cx, P.top, P.cw, h, { back: null, line: 'rgba(150,184,218,.22)', dash: true });
      const z = Math.max(11, P.z * .96); if (P.narrow) { words('the shop has', P.cx + P.cw / 2, P.top + h / 2 - z * .3, 500, z, SOFT, 'center'); words('no list', P.cx + P.cw / 2, P.top + h / 2 + z, 500, z, SOFT, 'center'); } else { words('the shop has no list', P.cx + P.cw / 2, P.top + h / 2 - z * .2, 600, z, SOFT, 'center'); words('it asks every time', P.cx + P.cw / 2, P.top + h / 2 + z * 1.2, 500, z, SOFT, 'center'); }
    }
    if (view.wire) {
      const y = P.top + P.head * .5, path = () => { g.beginPath(); g.moveTo(gap[0], y); g.bezierCurveTo(gap[0] + 30, y - 6, gap[1] - 30, y - 6, gap[1], y); }, off = view.down || view.cut;
      path(); g.lineWidth = 7 * pad.k; g.strokeStyle = 'rgba(5,10,15,.9)'; g.stroke(); path(); g.lineWidth = 3.4 * pad.k; g.strokeStyle = off ? 'rgba(255,122,102,.6)' : view.focus === 'wire' ? YELLOW : 'rgba(150,200,250,.7)'; if (off) g.setLineDash([5, 6]); g.stroke(); g.setLineDash([]);
      if (off) pad.cross((gap[0] + gap[1]) / 2, y - 4, P.narrow ? 6 : 8 * pad.k); else pad.current(path, .95, 2.6 * pad.k, '255,255,255', 90);
      g.fillStyle = off ? rgba(FAIL) : PAPER; for (const x of gap) { g.beginPath(); g.arc(x, y, (P.narrow ? 3 : 5 * pad.k), 0, 7); g.fill(); }
    }
    for (let i = 0; i < 4; i++) {
      const y = rowY(P, i), B = b[i], C = c?.[i], id = i + 1;
      if (B) line(api, P, P.bx + inset, y, P.bw - inset * 2, id, B, { ring: true, dim: view.down, gold: view.focus === 'row' + id, key: 'b' + i, bad: false }); else hole(api, P, P.bx + inset, y, P.bw - inset * 2, id, !!C);
      if (!c) continue;
      const lie = C && stale(view, null, C, i);
      if (C) line(api, P, P.cx + inset, y, P.cw - inset * 2, id, C, { key: 'c' + i, bad: lie }); else hole(api, P, P.cx + inset, y, P.cw - inset * 2, id, !!B);
      /* the thread between the two twins */
      if (!B && !C) continue;
      const same = B && C && B.addr === C.addr, x0 = gap[0] - inset, x1 = gap[1] + inset, mid = (x0 + x1) / 2, dot = P.narrow ? 2.6 : 4 * pad.k;
      g.lineCap = 'round';
      if (same) { g.lineWidth = 5 * pad.k; g.strokeStyle = 'rgba(5,10,15,.8)'; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); g.lineWidth = 2 * pad.k; g.strokeStyle = view.down ? 'rgba(160,180,200,.5)' : 'rgba(150,204,255,.85)'; if (view.down) g.setLineDash([4, 5]); g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); g.setLineDash([]); g.fillStyle = PAPER; for (const x of [x0, x1]) { g.beginPath(); g.arc(x, y, dot, 0, 7); g.fill(); } }
      else {
        const sag = (x1 - x0) * .1; g.lineWidth = 2.6 * pad.k; g.strokeStyle = rgba(FAIL); for (const [from, to] of [[x0, mid - (x1 - x0) * .12], [x1, mid + (x1 - x0) * .12]]) { g.beginPath(); g.moveTo(from, y); g.quadraticCurveTo((from + to) / 2, y, to, y + sag); g.stroke(); }
        g.fillStyle = rgba(FAIL); for (const x of [x0, x1]) { g.beginPath(); g.arc(x, y, dot, 0, 7); g.fill(); }
      }
      g.lineCap = 'butt';
    }
    if (view.down) plate('registry is down', P.bx + P.bw / 2, P.top + P.head + P.row * 2, clamp(P.z * 1.2, 12, 26), PINK, BLOOD);
    /* a line that has run out falls off the board */
    for (const f of falls) { const q = (pad.time - f.at) / .7, x = f.card ? P.cx : P.bx, w = f.card ? P.cw : P.bw; if (q < 1 && q >= 0) { g.save(); g.translate(x + w / 2, rowY(P, f.i) + EASE.fall(q) * P.row * 1.3); g.rotate(q * q * (f.i % 2 ? .12 : -.12)); line(api, P, -w / 2 + inset, 0, w - inset * 2, f.i + 1, f.card ? { ...f.e, left: null } : { ...f.e, shown: f.e.shown ?? f.e.left }, { ring: !f.card, bad: true, alpha: 1 - q * q }); g.restore(); } }
  }

  /* ---------- the servers and the caller ---------- */
  function device(api, P, x, kindName, { off = false, act = .3, seed = 0, beat = 0 } = {}) {
    const { g, pad } = api, al = g.globalAlpha; g.save(); g.translate(x, P.floor); g.scale(P.s, P.s); g.save(); g.scale(1, .5); const p = g.createRadialGradient(0, 0, 4, 0, 0, 56); p.addColorStop(0, 'rgba(6,11,17,.85)'); p.addColorStop(1, 'rgba(6,11,17,0)'); g.fillStyle = p; g.beginPath(); g.arc(0, 0, 56, 0, 7); g.fill(); g.restore();
    machine(g, kindName, 0, 0, { t: pad.calm ? 1 : pad.time + seed, act: off ? 0 : act, pulse: beat, off, hot: 0, fill: 0 }); g.restore(); g.globalAlpha = al;
  }
  function servers(api, P, view) {
    const { g, pad, words, plate, fs } = api, st = serverTop(P);
    view.servers.forEach((s, i) => {
      const x = P.xs[i], off = s.state !== 'on', z = P.narrow ? 11 : clamp(14.5 * P.s, 11.5, 24), beat = pulse(pad, 's' + s.id);
      if (s.press !== undefined) { pad.hit(s.press, x - 40 * P.s, st - 14 * P.s, 80 * P.s, P.floor - st + 30 * P.s); if (pad.hot === s.press) { g.lineWidth = 2; g.strokeStyle = PAPER; g.beginPath(); g.ellipse(x, P.floor, 52 * P.s, 26 * P.s, 0, 0, 7); g.stroke(); } }
      if (view.focus === 's' + s.id) { g.lineWidth = 3.2 * pad.k; g.strokeStyle = YELLOW; g.beginPath(); g.ellipse(x, P.floor, 50 * P.s, 25 * P.s, 0, 0, 7); g.stroke(); }
      device(api, P, x, 'app', { off, seed: i * 3.1, beat });
      /* its heart */
      const hr = (P.narrow ? 7.5 : 11 * P.s) * (1 + .55 * beat);
      heart(g, x, st - (P.narrow ? 8 : 13 * P.s), hr, off ? '#56636F' : rgba(blend(RED, WHITE, .12 + .3 * beat)));
      if (off) { g.strokeStyle = 'rgba(6,11,17,.95)'; g.lineWidth = 2; const y = st - (P.narrow ? 8 : 13 * P.s); g.beginPath(); g.moveTo(x - 1, y - hr * .55); g.lineTo(x + 2, y - hr * .1); g.lineTo(x - 2, y + hr * .2); g.lineTo(x + 1, y + hr * .75); g.stroke(); }
      if (P.narrow) words(name(s.id), x, P.floor + z + 1, 700, z, off ? '#95A2AE' : PAPER, 'center');
      else { words(name(s.id), x, P.floor + 16 * P.s + z * .5, 700, z, off ? '#95A2AE' : PAPER, 'center'); words(port(s.addr), x, P.floor + 16 * P.s + z * 1.72, 500, z * .86 < 11 ? 11 : z * .86, SOFT, 'center'); }
      if (s.tag) { const [b, t] = PLATES[s.tag[1]] || PLATES.plain; plate(s.tag[0], x, P.floor - 22 * P.s, Math.max(10.8, z * .9), b, t); }
    });
    const z = P.narrow ? 11 : clamp(14.5 * P.s, 11.5, 24);
    if (view.focus === 'orders') { g.lineWidth = 3.2 * pad.k; g.strokeStyle = YELLOW; g.beginPath(); g.ellipse(P.ox, P.floor, 54 * P.s, 27 * P.s, 0, 0, 7); g.stroke(); }
    device(api, P, P.ox, 'worker', { act: .45, seed: 11, beat: pulse(pad, 'orders') });
    words('shop', P.ox, P.floor + (P.narrow ? z + 1 : 16 * P.s + z * .5), 700, z, PAPER, 'center');
  }
  function tally(api, P, view, failed) {
    const { pad, plate, g } = api; if (view.good === undefined) return; const z = P.narrow ? 11 : clamp(P.z, 11.5, 22), t = `${failed} failed`;
    pad.font(700, z); const w = g.measureText(t).width + z, x = Math.min(P.W - w / 2 - 3, P.ox + (P.narrow ? 8 : 62 * P.s) + w / 2), y = P.narrow ? P.floor - 16 : P.floor - 24 * P.s;
    const flash = lit.has('fail') && !snap ? Math.max(0, 1 - (pad.time - lit.get('fail')) / .5) : 0; plate(t, P.narrow ? P.W - w / 2 - 3 : x, P.narrow ? serverTop(P) - 12 : y, z * (1 + flash * .14), failed ? PINK : SHADE, failed ? BLOOD : '#E3E8EC');
  }
  function bubbles(api, P, view) {
    const { g, pad, plate, fs } = api, say = view.say || {}, st = serverTop(P);
    for (const [who, [text, tone]] of Object.entries(say)) {
      if (since(pad) < (view.at?.say || 0)) continue; const z = P.narrow ? 11 : Math.max(11.5, Math.min(fs, P.z)), [b, t] = PLATES[tone] || PLATES.plain; pad.font(700, z); const w = g.measureText(text).width + z;
      const at = who === 'orders' ? [P.ox, st - (P.narrow ? 32 : 30 * P.s)] : who === 'board' ? [P.bx + P.bw / 2, P.low + z] : who === 'card' ? [P.cx + P.cw / 2, P.low + z] : [P.xs[+who.slice(1) - 1], st - (P.narrow ? 26 : 34 * P.s)];
      plate(text, clamp(at[0], w / 2 + 4, pad.W - w / 2 - 4), at[1], z, b, t);
    }
  }

  /* ---------- what flies ---------- */
  function token(api, P, f, x, y, a) {
    const { g, pad, words, plate } = api, r = P.narrow ? 7.5 : 11 * clamp(pad.k, .85, 1.7), z = Math.max(10.8, r * 1.15); g.save(); g.globalAlpha = a;
    if (f.kind === 'beat' || f.kind === 'write') { heart(g, x, y, r * 1.05, rgba(blend(RED, WHITE, .3))); if (f.kind === 'write' && f.say) plate(f.say, x, y - r * 2, z, SHADE, '#E3E8EC'); }
    else if (f.kind === 'bye') plate('bye', x, y, z, PAPER, INK);
    else if (f.kind === 'list') {
      const w = P.cw * .62, h = P.row * 2.3; g.fillStyle = 'rgba(12,24,38,.96)'; g.strokeStyle = 'rgba(200,228,255,.95)'; g.lineWidth = 1.8; g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, 5); g.fill(); g.stroke();
      for (let i = 0; i < 4; i++) { const has = f.rows?.[i]; g.fillStyle = has ? rgba(BLUE, .95) : 'rgba(150,184,218,.18)'; g.fillRect(x - w / 2 + 5, y - h / 2 + 5 + i * (h - 8) / 4, w - 10, (h - 8) / 4 - 3); }
    } else {
      const bad = f.lost && f.p > .9; g.fillStyle = bad ? PINK : f.kind === 'ask' ? SHADE : PAPER; g.strokeStyle = 'rgba(6,11,17,.85)'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke(); g.fillStyle = bad ? BLOOD : f.kind === 'ask' ? PAPER : INK; pad.font(800, z); g.textAlign = 'center'; g.fillText(f.kind === 'ask' ? '?' : f.kind === 'answer' ? String(f.id) : '$', x, y + z * .36);
      if (f.say) plate(f.say, clamp(x, 40, P.W - 40), y - r * 2.1, Math.max(11, z * .95), SHADE, '#E3E8EC');
    }
    g.restore();
  }
  function flies(api, P, view) {
    const { g, pad } = api, now = since(pad);
    for (const f of view.flies || []) {
      let p = f.t; if (p === undefined) p = (now - (f.wait || 0)) / (f.ms || 700); if (p <= 0) continue; const w = way(P, f), end = f.lost ? .9 : 1, isDone = p >= 1, e = EASE.ride(clamp(p, 0, 1)) * end; f.p = p;
      const big = f.kind === 'list';
      if (f.t === undefined && !(isDone && !f.lost && f.kind !== 'req') && (f.kind === 'req' || f.kind === 'ask' || f.kind === 'answer')) { g.strokeStyle = f.lost ? 'rgba(255,122,102,.6)' : 'rgba(160,206,255,.4)'; g.lineWidth = 1.8 * pad.k; if (isDone) g.setLineDash([4 * pad.k, 6 * pad.k]); g.beginPath(); g.moveTo(...w[0]); for (let i = 1; i <= 16; i++) g.lineTo(...on(w, e * i / 16)); g.stroke(); g.setLineDash([]); }
      if (isDone) {
        if (f.t === undefined && !done.has(f)) { done.add(f); if (!snap) { if (f.lost) { const [x, y] = on(w, end); pad.burst(x, y, 14); pad.jolt(.5); } else land(pad, f); } }
        const [x, y] = on(w, end), rr = P.narrow ? 7 : 10 * clamp(pad.k, .85, 1.7); if (f.lost) pad.cross(x, y, rr * 1.1); else if (f.kind === 'req' && f.t === undefined) pad.check(x, y, rr, '#CDEFD8', '#0F3B22');
        continue;
      }
      if (!big) for (let i = 1; i < 6; i++) { const q = e - i * .035; if (q < 0) break; const [lx, ly] = on(w, q); pad.light(f.lost ? 'fail' : f.kind === 'req' ? 'back' : 'ask', lx, ly, (P.narrow ? 9 : 15 * clamp(pad.k, .8, 1.6)) * (1 - i * .1), (1 - i / 6) * .75); }
      const [x, y] = on(w, e); token(api, P, f, x, y, f.t !== undefined && f.lost && p > .92 ? .95 : 1);
    }
  }
  const land = (pad, f) => { if (f.kind === 'beat' || f.kind === 'write' || f.kind === 'bye') beats.set('row' + f.id, pad.time); else if (f.kind === 'req') beats.set('s' + f.id, pad.time); else if (f.kind === 'answer') beats.set('orders', pad.time); };

  /* ---------- one picture ---------- */
  function under(api) {
    const { view, pad, g } = api; if (!view.servers) return; const P = plan(pad), now = since(pad), at = view.at || {}, old = before || view;
    /* which of its two faces each part shows: the old one until the news has arrived */
    const shown = { ...view, board: now < (at.board || 0) ? old.board : view.board, card: now < (at.card || 0) ? old.card : view.card, down: now < (at.down || 0) ? old.down : view.down }, failed = now < (at.fail || 0) ? old.failed : view.failed;
    /* what has changed since the last frame */
    for (const [key, list, card] of [['board', shown.board, false], ['card', shown.card, true]]) {
      const was = prev?.[key]; if (was && list && !snap && !pad.calm) for (let i = 0; i < 4; i++) { if (was[i] && !list[i]) falls.push({ i, card, e: was[i], at: pad.time }); if (list[i] && (!was[i] || was[i].addr !== list[i].addr)) lit.set((card ? 'c' : 'b') + i, pad.time); }
    }
    if (prev && failed > prev.failed && !snap) lit.set('fail', pad.time);
    while (falls.length && pad.time - falls[0].at > .7) falls.shift();
    /* the rings run from where they stood to where they stand now, so that time is seen to pass. A line that is about to
       drop off runs empty first. Under traffic only a filling ring is eased */
    const q = clamp(now / (at.board || 900), 0, 1);
    shown.board = shown.board.map((e, i) => {
      if (!e || e.left === null) { fill[i] = undefined; return e; }
      if (view.live) { const have = fill[i]; fill[i] = snap || pad.calm || have === undefined || e.left < have ? e.left : have + (e.left - have) * .16; return { ...e, shown: fill[i] }; }
      const was = old.board[i]; if (q >= 1 || !was || was.left === null) return { ...e, shown: e.left };
      const gone = !view.board[i], to = gone ? 0 : view.board[i].left, toSecs = gone ? 0 : view.board[i].secs, left = lerp(was.left, to, EASE.glide(q));
      return { ...e, left, shown: left, secs: Math.ceil(lerp(was.secs, toSecs, EASE.glide(q))) };
    });
    prev = { board: shown.board, card: shown.card, failed };
    lists(api, P, shown); servers(api, P, view); flies(api, P, view); tally(api, P, view, failed); bubbles(api, P, view); g.globalAlpha = 1; snap = false;
  }

  const stage = board(canvas, { ...o, under }), set = stage.set;
  stage.set = (view, how) => {
    if (how?.instant) { snap = true; falls.length = 0; lit.clear(); beats.clear(); fill.length = 0; prev = null; }
    if (view !== last) { before = how?.instant ? null : prev ? { ...prev, down: last?.down } : null; t0 = how?.instant ? -1e9 : stage.pad.time; last = view; }
    set({ size: [10, 10], ...view }, how);
  };
  return stage;
}
