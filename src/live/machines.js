/* Copied from pushkar1005.github.io, system-design/src/live/machines.js. New here, at the end: person, card, disk, lock. */
/* The boxes, drawn as small machines on a 2:1 isometric floor. World units; (x, y) is the middle of the floor plate.
   s = { t: seconds, act: 0..1 how busy it looks, pulse: 0..1 just touched, off, fill: 0..1 (queues), hot: 0..1 over its limit } */
const TOP = [52, 74, 98], LEFT = [20, 31, 42], RIGHT = [30, 45, 61], BLUE = [124, 188, 255], RED = [255, 122, 102], DEAD = [58, 66, 74];
const mix = (a, b, t) => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)), css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
let g, X, Y, S;
const P = (x, y, z) => [X + (x - y), Y + (x + y) / 2 - z];
function poly(pts, fill, line) { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (line) { g.strokeStyle = line; g.stroke(); } }
const tone = (c, lit = 0) => css(S.off ? mix(c, DEAD, .72) : mix(mix(c, BLUE, lit * .55), RED, S.hot * .42));
const lamp = (a) => (S.off ? 'rgba(90,100,110,.5)' : css(mix(BLUE, RED, S.hot), a));
function box(x, y, z, a, b, c, lit = 0, edge = .34) {
  const line = `rgba(150,176,204,${S.off ? .16 : edge})`; g.lineWidth = .9;
  poly([P(x, y + b, z + c), P(x + a, y + b, z + c), P(x + a, y + b, z), P(x, y + b, z)], tone(LEFT, lit * .7), line);
  poly([P(x + a, y, z + c), P(x + a, y + b, z + c), P(x + a, y + b, z), P(x + a, y, z)], tone(RIGHT, lit * .8), line);
  poly([P(x, y, z + c), P(x + a, y, z + c), P(x + a, y + b, z + c), P(x, y + b, z + c)], tone(TOP, lit), line);
}
function drum(x, y, z, r, h, lit = 0) {
  const [cx, cy] = P(x, y, z), rx = r * 1.38, ry = r * .69, line = `rgba(150,176,204,${S.off ? .16 : .36})`; g.lineWidth = .9;
  const gr = g.createLinearGradient(cx - rx, 0, cx + rx, 0); gr.addColorStop(0, tone(LEFT, lit)); gr.addColorStop(.55, tone(RIGHT, lit + .1)); gr.addColorStop(1, tone(LEFT, lit * .6));
  g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI); g.lineTo(cx - rx, cy - h); g.ellipse(cx, cy - h, rx, ry, 0, Math.PI, 0, true); g.closePath(); g.fillStyle = gr; g.fill(); g.strokeStyle = line; g.stroke();
  g.beginPath(); g.ellipse(cx, cy - h, rx, ry, 0, 0, 7); g.fillStyle = tone(TOP, lit); g.fill(); g.stroke(); return [cx, cy - h, rx, ry];
}
const blink = (i, sp = 3) => .5 + .5 * Math.sin(S.t * sp + i * 2.4 + Math.sin(i * 7.1) * 3);

const DRAW = {
  people() { for (const [x, y, h] of [[-13, -9, 25], [15, -3, 25], [-1, 11, 29]]) { const [cx, cy] = P(x, y, 0), c = tone([92, 118, 146], S.pulse * .7); g.lineWidth = .9; g.strokeStyle = 'rgba(190,210,230,.35)'; g.beginPath(); g.moveTo(cx - 9, cy); g.quadraticCurveTo(cx - 8, cy - h + 5, cx, cy - h + 3); g.quadraticCurveTo(cx + 8, cy - h + 5, cx + 9, cy); g.ellipse(cx, cy, 9, 4.2, 0, 0, Math.PI); g.closePath(); g.fillStyle = c; g.fill(); g.stroke(); g.beginPath(); g.arc(cx, cy - h - 3, 6.6, 0, 7); g.fillStyle = tone([128, 154, 182], S.pulse * .8); g.fill(); g.stroke(); } },
  edge() {
    box(-9, -9, 0, 18, 18, 6); const [cx, cy] = P(0, 0, 33), r = 24, gr = g.createRadialGradient(cx - 8, cy - 9, 2, cx, cy, r * 1.1); gr.addColorStop(0, tone([86, 128, 172], S.pulse)); gr.addColorStop(1, tone([18, 32, 48], S.pulse * .5));
    g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fillStyle = gr; g.fill(); g.strokeStyle = S.off ? 'rgba(120,130,140,.3)' : css(BLUE, .6); g.lineWidth = 1; g.stroke(); g.strokeStyle = S.off ? 'rgba(120,130,140,.2)' : css(BLUE, .34);
    for (let i = 0; i < 4; i++) { const a = (S.t * .35 + i * Math.PI / 4) % Math.PI; g.beginPath(); g.ellipse(cx, cy, Math.abs(Math.cos(a)) * r, r, 0, 0, 7); g.stroke(); } for (const q of [-.5, 0, .5]) { g.beginPath(); g.ellipse(cx, cy + q * r, r * Math.sqrt(1 - q * q), 4 * (1 - Math.abs(q) * .5), 0, 0, 7); g.stroke(); }
  },
  door() {
    box(-24, -5, 0, 9, 11, 36, S.pulse * .6); const a = P(-15, 0, 34), b = P(15, 0, 34), c = P(15, 0, 0), d = P(-15, 0, 0), gr = g.createLinearGradient(0, a[1], 0, c[1]); gr.addColorStop(0, lamp(.34 + S.pulse * .4)); gr.addColorStop(1, lamp(.04)); poly([a, b, c, d], gr);
    if (!S.off) { const z = 17 + 15 * Math.sin(S.t * 2.2), p = P(-15, 0, z), q = P(15, 0, z); g.strokeStyle = css(BLUE, .85); g.lineWidth = 1.4; g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.stroke(); }
    box(15, -5, 0, 9, 11, 36, S.pulse * .6); box(-24, -5, 36, 48, 11, 8, S.pulse * .5);
  },
  app() {
    box(-15, -15, 0, 30, 30, 50, S.pulse * .5); g.lineWidth = 1.1;
    for (let i = 0; i < 4; i++) { const z = 7 + i * 11; g.strokeStyle = 'rgba(6,12,18,.75)'; g.beginPath(); g.moveTo(...P(-13, 15, z)); g.lineTo(...P(13, 15, z)); g.moveTo(...P(15, 13, z)); g.lineTo(...P(15, -13, z)); g.stroke(); for (let j = 0; j < 3; j++) { const y = 9 - j * 6; poly([P(15, y, z + 7), P(15, y - 3.6, z + 7), P(15, y - 3.6, z + 3.6), P(15, y, z + 3.6)], lamp(.2 + .75 * (blink(i * 3 + j, 2 + S.act * 7) > .62 - S.act * .3 ? 1 : .1))); } }
  },
  worker() {
    box(-17, -17, 0, 34, 34, 22, S.pulse * .5); const [cx, cy] = P(0, 0, 25), a = S.t * (S.off ? 0 : .7 + S.act * 2.6); g.lineWidth = 5; g.strokeStyle = tone([92, 120, 150], S.pulse); g.beginPath(); g.ellipse(cx, cy, 16, 8, 0, 0, 7); g.stroke(); g.lineWidth = 3.4;
    for (let i = 0; i < 8; i++) { const q = a + i * Math.PI / 4; g.beginPath(); g.moveTo(cx + Math.cos(q) * 16, cy + Math.sin(q) * 8); g.lineTo(cx + Math.cos(q) * 22, cy + Math.sin(q) * 11); g.stroke(); } g.beginPath(); g.ellipse(cx, cy, 6, 3, 0, 0, 7); g.fillStyle = lamp(.85); g.fill();
  },
  cache() {
    box(-23, -23, 0, 46, 46, 7, S.pulse * .3); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const q = blink(i * 3 + j, 1.2 + S.act * 4), lit = Math.max(S.pulse * (((i * 5 + j * 7) % 4) / 3), q > .72 ? S.act * .9 + .12 : 0); box(-19 + i * 13.5, -19 + j * 13.5, 7, 11, 11, 9, lit, .3); }
  },
  db() {
    let top; for (let i = 0; i < 3; i++) { top = drum(0, 0, i * 15, 19, 11.5, S.pulse * .5); const [cx, cy, rx, ry] = top; g.strokeStyle = lamp(.3 + .6 * S.pulse + .3 * S.act * blink(i, 4)); g.lineWidth = 1.6; g.beginPath(); g.ellipse(cx, cy + 6, rx, ry, 0, .35, Math.PI - .35); g.stroke(); }
  },
  files() { box(-21, -21, 0, 20, 20, 17, S.pulse * .4); box(1, -21, 0, 20, 20, 17, S.pulse * .2); box(-21, 1, 0, 20, 20, 17, S.pulse * .2); box(1, 1, 0, 20, 20, 17, S.pulse * .5); box(-12, -12, 17, 22, 22, 17, S.pulse * .6); poly([P(10, 6, 28), P(10, -4, 28), P(10, -4, 25), P(10, 6, 25)], lamp(.75)); },
  queue() {
    box(-38, -11, 0, 76, 22, 6, S.pulse * .3); const n = 7, lit = Math.max(S.fill, S.act * .28), sh = S.off ? 0 : (S.t * (1 - S.fill) * 1.1) % 1;
    for (let i = 0; i < n; i++) { const p = (i + sh) / n, on = 1 - i / n < lit + .02 || (i % 3 === 0 && lit > .02 && S.fill < .3); if (p > .97) continue; if (on) box(-36 + p * 72, -7, 6, 7.5, 14, 11, .9, .5); }
    g.strokeStyle = `rgba(150,190,230,${S.off ? .14 : .4})`; g.lineWidth = 1; const q = [P(-38, -11, 24), P(38, -11, 24), P(38, 11, 24), P(-38, 11, 24)]; poly(q, 'rgba(124,188,255,.05)', g.strokeStyle); for (const [x, y] of [[38, -11], [38, 11], [-38, 11]]) { g.beginPath(); g.moveTo(...P(x, y, 24)); g.lineTo(...P(x, y, 6)); g.stroke(); }
  },
  brain() {
    box(-30, -22, 0, 60, 44, 8, S.pulse * .3); for (let i = 0; i < 5; i++) box(-27 + i * 5, -19, 8, 2.4, 38, 11, 0, .2); box(1, -16, 8, 27, 32, 5, S.pulse * .4);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) { const q = blink(i * 5 + j, 2.5 + S.act * 6), x = 4 + i * 6, y = -13 + j * 5.6; poly([P(x, y, 13), P(x + 4, y, 13), P(x + 4, y + 3.8, 13), P(x, y + 3.8, 13)], lamp(.14 + (.25 + .7 * Math.max(S.act, S.pulse)) * q)); }
  },
  clock() {
    const [cx, cy, rx, ry] = drum(0, 0, 0, 21, 17, S.pulse * .4); g.strokeStyle = lamp(.7); g.lineWidth = 1.3; g.beginPath(); g.ellipse(cx, cy, rx * .8, ry * .8, 0, 0, 7); g.stroke();
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; g.beginPath(); g.moveTo(cx + Math.cos(a) * rx * .7, cy + Math.sin(a) * ry * .7); g.lineTo(cx + Math.cos(a) * rx * .8, cy + Math.sin(a) * ry * .8); g.stroke(); } const a = S.off ? 1 : S.t * (.6 + S.act * 1.5); g.lineWidth = 2.4; g.strokeStyle = S.off ? 'rgba(120,130,140,.6)' : '#DCEBFA'; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * rx * .62, cy + Math.sin(a) * ry * .62); g.stroke();
  },
  outside() {
    g.setLineDash([4, 3]); box(-17, -17, 0, 34, 34, 40, S.pulse * .5, .75); g.setLineDash([]); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) poly([P(17, 11 - j * 9, 12 + i * 11), P(17, 6 - j * 9, 12 + i * 11), P(17, 6 - j * 9, 7 + i * 11), P(17, 11 - j * 9, 7 + i * 11)], lamp(blink(i * 3 + j, .7) > .4 ? .6 : .15));
  },
  /* ---------- only in labs ---------- */
  person() { const c = tone([112, 140, 170], S.pulse * .7), h = 40; g.lineWidth = .9; g.strokeStyle = 'rgba(190,210,230,.35)'; g.beginPath(); g.moveTo(X - 14, Y); g.quadraticCurveTo(X - 12, Y - h + 8, X, Y - h + 5); g.quadraticCurveTo(X + 12, Y - h + 8, X + 14, Y); g.ellipse(X, Y, 14, 6.4, 0, 0, Math.PI); g.closePath(); g.fillStyle = c; g.fill(); g.stroke(); g.beginPath(); g.arc(X, Y - h - 5, 10.4, 0, 7); g.fillStyle = tone([146, 172, 200], S.pulse * .8); g.fill(); g.stroke(); },
  /* a flat slab for a job, a service, a step of a plan */
  card() { box(-27, -18, 0, 54, 36, 9, S.pulse * .5 + S.act * .35); const a = P(-21, -12, 9), b = P(21, -12, 9), c = P(21, 12, 9), d = P(-21, 12, 9); poly([a, b, c, d], lamp(.08 + .3 * S.act + .4 * S.pulse), lamp(.3 + .5 * S.act)); if (S.act > .02 && !S.off) { const z = (S.t * .8) % 1; g.strokeStyle = lamp(.9 * S.act); g.lineWidth = 2; g.beginPath(); g.moveTo(...P(-21 + 42 * z, -12, 9)); g.lineTo(...P(-21 + 42 * z, 12, 9)); g.stroke(); } },
  disk() { const [cx, cy, rx, ry] = drum(0, 0, 0, 21, 14, S.pulse * .5); g.strokeStyle = lamp(.35 + .5 * S.pulse + .3 * S.act * blink(0, 5)); g.lineWidth = 1.3; for (const q of [.72, .42]) { g.beginPath(); g.ellipse(cx, cy, rx * q, ry * q, 0, 0, 7); g.stroke(); } g.beginPath(); g.ellipse(cx, cy, 3, 1.6, 0, 0, 7); g.fillStyle = lamp(.8); g.fill(); },
  lock() { const open = S.fill > .5 ? 9 : 0; g.strokeStyle = tone([150, 176, 204], S.pulse); g.lineWidth = 6; const [cx, cy] = P(0, 0, 30 + open); g.beginPath(); g.moveTo(cx - 11, cy + 2); g.lineTo(cx - 11, cy - 10); g.arc(cx, cy - 10, 11, Math.PI, 0); if (!open) g.lineTo(cx + 11, cy + 2); g.stroke(); box(-15, -9, 0, 30, 18, 25, S.pulse * .6); const [kx, ky] = P(0, 9, 13); g.fillStyle = lamp(.85); g.beginPath(); g.arc(kx, ky - 2, 3.4, 0, 7); g.fill(); g.fillRect(kx - 1.4, ky, 2.8, 7); },
};
export const TALL = { people: 40, edge: 58, door: 52, app: 66, worker: 46, cache: 38, db: 56, files: 52, queue: 40, brain: 42, clock: 36, outside: 58, person: 58, card: 28, disk: 34, lock: 60 };
/* what a lab draws itself: add(name, height, draw), with the same tools */
export const add = (k, tall, draw) => { TALL[k] = tall; DRAW[k] = () => draw({ g, S, X, Y, P, box, drum, poly, tone, lamp, blink }); };
export function machine(ctx, k, x, y, state) { g = ctx; S = state; X = x; Y = y; g.lineJoin = 'round'; DRAW[k](); }
