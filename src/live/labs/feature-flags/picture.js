/* The picture of the flags: Ana's lever, three apps, and an audience of 500 small people. Every app throws light on its own
   part of the audience, from seat 0 as far as its copy of the flag says. A late app is a light that is still on.
   scene(s) makes the view for the board. The light and the people are drawn here, in under() and over(). */
import { createStage } from '../../board.js';
import { BLOOD, INK, PAPER, PINK, SET, SOFT, YELLOW, blend, clamp, lerp, rgba } from '../../ink.js';
import { APPS, CHECKOUT, DARK, crowd, seat } from './flags.js';

export const many = (n) => Math.round(n).toLocaleString('en-US');
export const says = (p) => (p === 0 ? 'off' : p === 100 ? 'on' : `${p} %`);
const DESK = { size: [14, 7.3], lever: [1.2, 4.62], sw: 1.3, app: 3.5, x: 4.78, w: 8.95, floor: [2.2, 4.42, 6.64], high: 1.66, cols: 50, big: .92 };
const PHONE = { size: [8, 6.76], lever: [.86, 3.95], sw: .84, app: 2.2, x: 3.02, w: 4.82, floor: [1.88, 3.94, 6], high: 1.34, cols: 50, big: .68 };

/* s: lever 0..100, at (where Ana's hand is: focus), tag; apps [{ reach, tag, ring, cut, focus, dead }]; order 'crowd' | 'checkout' | 'dark'; named: false when
   the flag is not in the hash; second [reach of the other flag]; broken 'lit' | 'both'; have, failed; flag, note, guest; sends;
   red, hops, now: what the traffic knows about each person. before: [[ms, what is different until then], …] and at: when s itself comes */
export function scene(s) {
  const view = draw(s); if (s.before) view.phases = [...s.before.map(([ms, old]) => [ms, draw({ ...s, ...old })]), [s.at, view]]; return view;
}
const draw = (s) => ({ narrow }) => {
  const p = narrow ? PHONE : DESK, { x, w, floor, high } = p, boxes = [], wires = [], labels = [], beams = [], marks = [];
  boxes.push({ k: 'lever', at: p.lever, kind: 'lever', name: 'Ana', size: p.sw, act: .4, fill: s.lever / 100, tag: s.tag ?? [says(s.lever), 'plain'], focus: s.hand, off: s.down, press: s.press ? 'lever' : undefined });
  APPS.forEach(({ k, name }, i) => {
    const a = s.apps[i]; boxes.push({ k, at: [p.app, floor[i] - .16], kind: k, name, size: p.big, act: a.reach ? .8 : .2, fill: a.reach / 100, ring: a.ring ?? 0, ringTone: 'ask', tag: a.tag, focus: a.focus, dim: a.dim });
    wires.push({ from: 'lever', to: k, flow: s.open && !a.cut ? 1 : 0, cut: a.cut, dim: !s.open && !a.busy, bend: (i - 1) * -.12 }); beams.push({ k: 'edge-' + k, at: [9e3, 0], size: [a.reach / 10, 1], ms: s.quick ? 260 : 520 });
    if (a.sum) labels.push({ k: 'sum-' + k, at: [x + w / 2, floor[i] - high * .66], text: narrow ? a.sum[1] : a.sum[0], tone: 'plain', plate: true, weight: 700, size: narrow ? 1 : 1.15 });
  });
  beams.push({ k: 'order', at: [9e3, 0], size: [{ crowd: 1, checkout: 2, dark: 3 }[s.order], 1], ms: 1150 });
  if (s.flag) labels.push({ k: 'flag', at: [x, narrow ? .24 : .3], text: s.flag, align: 'left', mono: true, tone: s.light === 'dark' ? 3 : 'plain' });
  if (s.have !== undefined) labels.push({ k: 'have', at: [x + w, narrow ? .24 : .3], value: s.have, show: (v) => `${many(v)} of ${s.of || 500}${narrow && !s.what ? '' : ` ${s.what || 'have it'}`}`, align: 'right', weight: 700, size: narrow ? 1 : 1.12, tone: s.both ? 'gold' : undefined });
  if (s.failed) labels.push({ k: 'failed', at: narrow ? [x + w, p.size[1] - .12] : [x + w - 3.5, .3], value: s.failed, show: (v) => `${many(v)} ${s.after ? 'after the switch' : 'failed orders'}`, align: 'right', tone: 'fail', weight: 700, size: narrow ? 1 : 1.12 });
  if (s.note) labels.push({ k: 'note', at: [narrow ? .1 : p.lever[0], narrow ? p.lever[1] + 1.35 : 6.6], text: narrow ? s.note.replace(' seconds', ' s') : s.note, align: narrow ? 'left' : 'center', tone: 'plain' });
  return { size: p.size, stretch: [.7, 1.45], quick: s.quick, boxes, wires, labels, beams, marks, sends: s.sends || [], jolt: s.jolt, own: { ...s, p, narrow } };
};

/* ---------- drawn here: a lever and three devices ---------- */
const lit = (a) => `rgba(206,230,255,${a})`;
const screen = ({ g, S, P, poly }, pts) => { const [a, b, h0, h1, x] = pts, face = (z) => [P(x, a, h0), P(x, b, h0), P(x, b, z), P(x, a, z)]; g.lineWidth = .9; poly(face(h1), 'rgba(9,17,26,.95)', 'rgba(170,196,222,.5)'); if (S.fill > .01) poly(face(lerp(h0, h1, Math.max(.08, S.fill))), S.off ? 'rgba(90,100,110,.6)' : lit(.82)); };
const KINDS = {
  lever: [66, (o) => {
    const { g, S, P, box } = o; box(-19, -15, 0, 38, 30, 13, S.pulse * .4); const [cx, cy] = P(0, 0, 13), L = 42, turn = (v) => lerp(-2.72, -.42, v), c = S.off ? [96, 106, 116] : [190, 210, 230];
    g.lineCap = 'round'; for (let i = 0; i <= 10; i++) { const a = turn(i / 10), on = !S.off && i / 10 <= S.fill + .02 && S.fill > .01; g.strokeStyle = on ? lit(.95) : 'rgba(150,176,204,.4)'; g.lineWidth = i % 5 ? 1.2 : 2.2; g.beginPath(); g.moveTo(cx + Math.cos(a) * (L + 5), cy + Math.sin(a) * (L + 5)); g.lineTo(cx + Math.cos(a) * (L + (i % 5 ? 8 : 11)), cy + Math.sin(a) * (L + (i % 5 ? 8 : 11))); g.stroke(); }
    const a = turn(S.fill), ex = cx + Math.cos(a) * L, ey = cy + Math.sin(a) * L; g.strokeStyle = 'rgba(6,11,17,.9)'; g.lineWidth = 9; g.beginPath(); g.moveTo(cx, cy); g.lineTo(ex, ey); g.stroke(); g.strokeStyle = rgba(blend([60, 80, 100], c, .55)); g.lineWidth = 5.4; g.beginPath(); g.moveTo(cx, cy); g.lineTo(ex, ey); g.stroke();
    g.fillStyle = rgba(c); g.strokeStyle = 'rgba(6,11,17,.9)'; g.lineWidth = 1.6; g.beginPath(); g.arc(ex, ey, 7.6, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#22384D'; g.beginPath(); g.ellipse(cx, cy, 8, 5, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(170,196,222,.5)'; g.lineWidth = 1; g.stroke(); g.lineCap = 'butt';
  }],
  web: [48, (o) => { o.box(-13, -20, 0, 26, 40, 3, o.S.pulse * .5); screen(o, [20, -20, 5, 36, -13]); }],
  phone: [52, (o) => { o.box(-4, -12, 0, 6, 24, 46, o.S.pulse * .5); screen(o, [9.5, -9.5, 5, 41, 2.2]); }],
  tablet: [46, (o) => { o.box(-4, -19, 0, 5, 38, 37, o.S.pulse * .5); screen(o, [16.5, -16.5, 4, 33, 1.2]); }],
};

/* ---------- the audience ---------- */
const sets = new Map(), ALL = crowd.flatMap((users, app) => users.map((u) => ({ u, app })));
/* where everybody stands: a column, a row, and the seat. Without seats (v0) they spread evenly */
function places(order, cols, named) {
  const key = `${order}${cols}${named}`; if (sets.has(key)) return sets.get(key); const high = APPS.map(() => new Array(cols).fill(0));
  const list = ALL.map(({ u, app }, i) => { const s = order === 'crowd' ? Math.floor(i * 61.8034 % 100) : seat(u, order === 'dark' ? DARK : CHECKOUT, named), c = Math.floor(s * cols / 100); return { x: (s + .5) / 100, row: high[app][c]++, s }; }); list.rows = Math.max(...high.flat()); sets.set(key, list); return list;
}
const DARKNESS = [74, 96, 120], LIGHT = [238, 244, 250], RED = [255, 108, 88], VIOLET = SET[3], GUEST = SET[1], seed = ALL.map((_, i) => ((i * 7919) % 997) / 997);

export function stage(canvas, o) {
  let snap = true, last = 0, dt = 0, phases = [], since = 0, order = null, born = -9, from = null, at = ALL.map(() => [0, 0]), guest = { x: 0, from: 0, born: -9, to: null }; const glow = new Float32Array(ALL.length), mood = new Float32Array(ALL.length), hat = new Float32Array(ALL.length), both = new Float32Array(ALL.length);
  const board = createStage(canvas, { ...o, kinds: KINDS, under, over }), set = board.set;
  board.set = (view, how = {}) => { if (how.instant) snap = true; phases = view.phases && !how.instant ? view.phases.slice(1) : []; since = 0; set(phases.length ? view.phases[0][1] : view, how); }; return board;

  function doll(g, x, y, w, body, head) { const h = w * 1.9; g.fillStyle = body; g.beginPath(); g.moveTo(x - w * .5, y); g.quadraticCurveTo(x - w * .46, y - h * .68, x, y - h * .68); g.quadraticCurveTo(x + w * .46, y - h * .68, x + w * .5, y); g.closePath(); g.fill(); g.fillStyle = head; g.beginPath(); g.arc(x, y - h * .8, w * .37, 0, 7); g.fill(); }

  function under(api) {
    const { g, pad, X, Y, V, fs, view } = api, me = view.own; if (!me) return; dt = clamp(pad.time - last, 0, .05); last = pad.time; if (pad.calm) snap = true; since += dt * 1000; let next; while (phases.length && (pad.calm || since >= phases[0][0])) next = phases.shift()[1]; if (next) set(next);
    const { p } = me, named = me.named !== false, edge = APPS.map((a) => (pad.get('r', 'edge-' + a.k)?.now.w ?? 0) * 10), x0 = X(p.x), full = X(p.x + p.w) - x0, cw = full / p.cols, dark = me.order === 'dark', beam = dark ? VIOLET : [176, 212, 255], ease = snap ? 1 : 1 - Math.exp(-dt * 11);

    /* the floor, and the light on it */
    APPS.forEach((a, k) => {
      const y = Y(p.floor[k]), top = Y(p.floor[k] - p.high), one = me.order === 'crowd', reach = one ? (edge[k] > 1 ? full : 0) : full * edge[k] / 100, off = one ? edge[k] / 100 : 1; g.fillStyle = 'rgba(9,16,24,.55)'; g.beginPath(); g.roundRect(x0 - 6, top, full + 12, y - top + 7 * pad.k, 8 * pad.k); g.fill(); g.fillStyle = 'rgba(150,180,210,.3)'; g.fillRect(x0, y + 1.5, full, 1.4);
      if (reach > .5) {
        const lamp = [X(p.app) + 14 * pad.k * (p.narrow ? .8 : 1), Y(p.floor[k] - .72)], cone = g.createLinearGradient(lamp[0], 0, x0, 0); cone.addColorStop(0, rgba(beam, .5 * off)); cone.addColorStop(1, rgba(beam, .13 * off)); g.fillStyle = cone; g.beginPath(); g.moveTo(...lamp); g.lineTo(x0, top + 6); g.lineTo(x0, y); g.closePath(); g.fill();
        const air = g.createLinearGradient(0, top, 0, y); air.addColorStop(0, rgba(beam, .05 * off)); air.addColorStop(1, rgba(beam, .24 * off)); g.fillStyle = air; g.fillRect(x0, top + 6, reach, y - top - 6); g.fillStyle = rgba(beam, .85 * off); g.fillRect(x0, y + .8, reach, 2.6);
      }
      if (me.order !== 'crowd') for (let i = 0; i <= 10; i++) { g.fillStyle = 'rgba(170,196,222,.55)'; g.fillRect(x0 + full * i / 10 - .6, y + 3, 1.2, 4 * pad.k); if (!me.narrow || i % 5 === 0) pad.words(String(i * 10), x0 + full * i / 10, y + 7 * pad.k + fs * .92, 500, Math.max(10.6, fs * .86), SOFT, 'center'); }
    });

    /* everybody goes to a new place: some start earlier than others, and each in a bow */
    const to = places(me.order, p.cols, named), key = `${me.order}${p.cols}${named}`; if (key !== order) { from = order && !snap && order.replace(/\D/g, '') === key.replace(/\D/g, '') ? at.map((q) => [...q]) : null; order = key; born = pad.time; }
    const w = Math.min(cw * .84, V(p.high) / 10.6), step = Math.min(w * 1.22, (V(p.high) * .95 - w * 2) / (to.rows - 1)), clock = me.now ?? pad.time;
    for (let i = ALL.length - 1; i >= 0; i--) {
      const { app } = ALL[i], q = to[i]; let x = q.x, row = q.row, up = 0;
      if (from) { const t = clamp((pad.time - born - seed[i] * .38) / .74, 0, 1), e = t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2; x = lerp(from[i][0], q.x, e); row = lerp(from[i][1], q.row, e); up = Math.sin(Math.PI * t) * Math.min(1, Math.abs(from[i][0] - q.x) * 2.4) * V(p.high) * .55; } at[i][0] = x; at[i][1] = row;
      const { u } = ALL[i], mine = me.light === 'dark' ? me.second : null, has = mine ? seat(u, CHECKOUT, named) < me.have1[app] : from && pad.time - born < 1.1 ? seat(u, CHECKOUT, named) < me.apps[app].reach || me.apps[app].reach === 100 : me.order === 'crowd' ? edge[app] > 50 : q.s + .5 < edge[app], second = me.second && (me.second[app] === 100 || seat(u, DARK, named) < me.second[app]) && (!dark || q.s + .5 < edge[app]);
      const bad = me.red ? me.red[i] : me.broken === 'lit' ? has : me.broken === 'both' ? has && second : 0; glow[i] += ((has ? 1 : 0) - glow[i]) * ease; mood[i] += ((bad ? 1 : 0) - mood[i]) * (snap ? 1 : 1 - Math.exp(-dt * (me.red ? 16 : 3 + seed[i] * 9))); hat[i] += ((second ? 1 : 0) - hat[i]) * ease; both[i] += ((me.both && has && second ? 1 : 0) - both[i]) * ease;
      const since = me.hops ? clock - me.hops[i] : ((clock * .06 + seed[i]) % 1) / .06, hop = !pad.calm && since < .34 && since >= 0 ? Math.sin(Math.PI * since / .34) * w * 1.1 : 0;
      /* dark: nothing. White: this feature. Violet: the other one. Gold: both. Red: the last order went wrong */
      let c = blend(blend(DARKNESS, VIOLET, hat[i]), LIGHT, glow[i]); if (both[i] > .02) c = blend(c, [255, 198, 40], both[i]); c = blend([15, 25, 36], blend(c, RED, mood[i]), 1 - Math.min(row, 6) * .055);
      doll(g, x0 + x * full, Y(p.floor[app]) - 1 - row * step - up - hop, w, rgba(c), rgba(c));
    }
    snap = false;
  }

  function over(api) {
    const { g, pad, X, Y, V, fs, view } = api, me = view.own; if (!me) return; const { p } = me, named = me.named !== false, x0 = X(p.x), full = X(p.x + p.w) - x0;
    /* the edge of the light, and what it says */
    APPS.forEach((a, k) => {
      const n = (pad.get('r', 'edge-' + a.k)?.now.w ?? 0) * 10, y = Y(p.floor[k]), top = Y(p.floor[k] - p.high); if (n < .4 || me.order === 'crowd') return; const x = x0 + full * n / 100, moving = Math.abs(n - me.apps[k].reach) > .4 || me.apps[k].hot; g.fillStyle = moving ? YELLOW : 'rgba(226,240,255,.9)'; g.fillRect(x - 1.1, top + 5, 2.2, y - top - 3); pad.plate(`${Math.round(n)} %`, clamp(x, x0 + 22 * pad.k, x0 + full - 22 * pad.k), top + 6, fs * .98, moving ? YELLOW : PAPER, INK);
    });
    /* the guest: a person with your name, in the part of the phone */
    if (me.guest) {
      const s = seat(me.guest, me.order === 'dark' ? DARK : CHECKOUT, named), to = me.order === 'crowd' ? .3 : (s + .5) / 100; if (guest.to !== to) { guest.from = guest.to === null || pad.calm ? to : guest.x; guest.to = to; guest.born = pad.time; } const t = clamp((pad.time - guest.born) / .9, 0, 1), e = t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2; guest.x = lerp(guest.from, to, e);
      const app = 1, n = (pad.get('r', 'edge-phone')?.now.w ?? 0) * 10, w = Math.min(full / p.cols * .84, V(p.high) / 10.6) * (me.narrow ? 1.8 : 1.35), x = x0 + guest.x * full, y = Y(p.floor[app]) + 3 - Math.sin(Math.PI * t) * V(p.high) * .5 * Math.min(1, Math.abs(guest.from - to) * 3), in_ = me.order === 'crowd' ? n > 50 : s + .5 < n;
      g.save(); g.lineWidth = 3.4 * pad.k; g.strokeStyle = 'rgba(6,11,17,.9)'; const h = w * 1.9; g.beginPath(); g.moveTo(x - w * .5, y); g.quadraticCurveTo(x - w * .46, y - h * .68, x, y - h * .68); g.quadraticCurveTo(x + w * .46, y - h * .68, x + w * .5, y); g.closePath(); g.stroke(); g.beginPath(); g.arc(x, y - h * .8, w * .37, 0, 7); g.stroke(); g.restore();
      doll(g, x, y, w, rgba(blend(GUEST, [120, 84, 60], in_ ? 0 : .45)), rgba(blend(GUEST, [150, 108, 80], in_ ? 0 : .45))); const word = me.order === 'crowd' ? me.guest : `${me.guest} ${s}`; pad.font(700, fs); const half = g.measureText(word).width / 2 + fs * .6; pad.plate(word, clamp(x, x0 + half - 6, x0 + full - half + 6), y - h - fs * .9, fs, in_ ? PAPER : '#24313E', in_ ? INK : '#E3E8EC');
    }
  }
}
export { PINK, BLOOD };
