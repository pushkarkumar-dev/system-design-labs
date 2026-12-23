/* The lab's model, running in the browser: the same small UNet, the same trained weights (labs/controlnet/weights),
   the same 20 steps as src/model.py, src/diffusion.py and src/v0..v3. No pictures are drawn here, only numbers.
   run.json (written by labs/controlnet/make_weights.py) brings the noise, the drawings and the weights of
   moments in the middle of the training. labs/controlnet/tests/test_page.py checks that PyTorch gets the same pictures. */
import BASE from '../../../../labs/controlnet/weights/base.json' with { type: 'json' };
import OUTLINE from '../../../../labs/controlnet/weights/outline.json' with { type: 'json' };
import DEPTH from '../../../../labs/controlnet/weights/depth.json' with { type: 'json' };
import RUN from './run.json' with { type: 'json' };

export { RUN };
export const SIZE = 16, STEPS = 20, WORDS = ['red', 'green', 'blue'], PIXELS = SIZE * SIZE;
export const PAINT = [[1, -0.5, -0.6], [-0.7, 0.6, -0.4], [-0.6, -0.2, 1]];

const bytes = (text) => (typeof atob === 'function' ? Uint8Array.from(atob(text), (c) => c.charCodeAt(0)) : Uint8Array.from(Buffer.from(text, 'base64')));
function unpack(file) {
  const out = {};
  for (const name in file) { const { step, numbers } = file[name], whole = new Int8Array(bytes(numbers).buffer); out[name] = Float32Array.from(whole, (v) => v * step); }
  return out;
}

/* ---------- the layers ---------- */
const tensor = (c, n) => ({ c, n, d: new Float32Array(c * n * n) });

/* 3 x 3 pixels around each pixel, zero outside. stride 2 makes the picture half as big. Two outputs at a time,
   because this is where the time goes. (Every layer of this model has an even number of them, but one.) */
function conv(x, w, b, stride = 1) {
  const n = x.n, m = n / stride, W = n + 2, mm = m * m, out = tensor(b.length, m), pad = new Float32Array(W * W), o = out.d, C = x.c, N = b.length;
  for (let i = 0; i < C; i++) {
    for (let y = 0; y < n; y++) for (let j = 0; j < n; j++) pad[(y + 1) * W + j + 1] = x.d[i * n * n + y * n + j];
    for (let c = 0; c < N; c += 2) {
      const two = c + 1 < N, at = (c * C + i) * 9, bt = two ? at + C * 9 : at;
      const k0 = w[at], k1 = w[at + 1], k2 = w[at + 2], k3 = w[at + 3], k4 = w[at + 4], k5 = w[at + 5], k6 = w[at + 6], k7 = w[at + 7], k8 = w[at + 8];
      const l0 = w[bt], l1 = w[bt + 1], l2 = w[bt + 2], l3 = w[bt + 3], l4 = w[bt + 4], l5 = w[bt + 5], l6 = w[bt + 6], l7 = w[bt + 7], l8 = w[bt + 8];
      let q = c * mm;
      for (let y = 0; y < m; y++) {
        let p = y * stride * W;
        for (let j = 0; j < m; j++, p += stride, q++) {
          const a = pad[p], d = pad[p + 1], e = pad[p + 2], f = pad[p + W], g = pad[p + W + 1], h = pad[p + W + 2], r = pad[p + 2 * W], s = pad[p + 2 * W + 1], t = pad[p + 2 * W + 2];
          o[q] += k0 * a + k1 * d + k2 * e + k3 * f + k4 * g + k5 * h + k6 * r + k7 * s + k8 * t;
          if (two) o[q + mm] += l0 * a + l1 * d + l2 * e + l3 * f + l4 * g + l5 * h + l6 * r + l7 * s + l8 * t;
        }
      }
    }
  }
  for (let c = 0; c < N; c++) for (let q = c * mm; q < (c + 1) * mm; q++) o[q] += b[c];
  return out;
}

/* 1 x 1: each pixel on its own. This is a join. */
function mix(x, w, b) {
  const n = x.n, out = tensor(b.length, n), size = n * n;
  for (let c = 0; c < b.length; c++) {
    out.d.fill(b[c], c * size, (c + 1) * size);
    for (let i = 0; i < x.c; i++) { const k = w[c * x.c + i]; if (k) for (let q = 0; q < size; q++) out.d[c * size + q] += k * x.d[i * size + q]; }
  }
  return out;
}

function linear(x, w, b) {
  return Float32Array.from(b, (v, c) => { let s = v; for (let i = 0; i < x.length; i++) s += w[c * x.length + i] * x[i]; return s; });
}

const silu = (v) => v / (1 + Math.exp(-v));
function silus(x) { const d = new Float32Array(x.d.length); for (let i = 0; i < d.length; i++) d[i] = x.d[i] / (1 + Math.exp(-x.d[i])); return { c: x.c, n: x.n, d }; }
function plus(a, b, scale = 1) { const d = new Float32Array(a.d.length); for (let i = 0; i < d.length; i++) d[i] = a.d[i] + scale * b.d[i]; return { c: a.c, n: a.n, d }; }

function twice(x) {
  const n = x.n * 2, out = tensor(x.c, n);
  for (let c = 0; c < x.c; c++) for (let y = 0; y < n; y++) for (let j = 0; j < n; j++) out.d[c * n * n + y * n + j] = x.d[c * x.n * x.n + (y >> 1) * x.n + (j >> 1)];
  return out;
}
function glue(a, b) { const out = tensor(a.c + b.c, a.n); out.d.set(a.d); out.d.set(b.d, a.d.length); return out; }

/* ---------- the model ---------- */
function block(w, name, h, clue) {
  const more = conv(silus(h), w[`${name}.first.weight`], w[`${name}.first.bias`]);
  const add = linear(clue, w[`${name}.clue.weight`], w[`${name}.clue.bias`]), size = more.n * more.n;
  for (let c = 0; c < more.c; c++) for (let q = c * size; q < (c + 1) * size; q++) more.d[q] += add[c];
  return plus(h, conv(silus(more), w[`${name}.second.weight`], w[`${name}.second.bias`]));
}
function layer(w, name, x, stride) { return conv(x, w[`${name}.weight`], w[`${name}.bias`], stride); }

function encoder(w, x, clue, hint) {
  let first = layer(w, 'encoder.enter', x);
  if (hint) first = plus(first, hint);
  const h16 = block(w, 'encoder.at16', first, clue);
  const h8 = block(w, 'encoder.at8', layer(w, 'encoder.to8', h16, 2), clue);
  const h4 = block(w, 'encoder.at4', layer(w, 'encoder.to4', h8, 2), clue);
  return [h16, h8, h4];
}

function decoder(w, [h16, h8, h4], clue) {
  const up8 = block(w, 'decoder.at8', layer(w, 'decoder.to8', glue(twice(h4), h8)), clue);
  const up16 = block(w, 'decoder.at16', layer(w, 'decoder.to16', glue(twice(up8), h16)), clue);
  return { eps: layer(w, 'decoder.leave', silus(up16)), up8, up16 };
}

const base = unpack(BASE);
function clueOf(time, word) {
  const waves = new Float32Array(16);
  for (let i = 0; i < 8; i++) { const a = (time / 1000) * Math.PI * 2 ** (i - 1); waves[i] = Math.sin(a); waves[i + 8] = Math.cos(a); }
  const t = linear(waves, base['time.weight'], base['time.bias']);
  return t.map((v, i) => silu(v + base['words.weight'][word * 32 + i]));
}

/* ---------- the controls ---------- */
const JOINS = ['joins.0', 'joins.1', 'joins.2'];
/* the copy as it is before any training: the encoder of the base, a drawing reader and three joins */
function fresh(read, joins) {
  const w = {};
  for (const name in base) if (name.startsWith('encoder.')) w[name] = base[name];
  return Object.assign(w, read, joins);
}
const zeros = () => fresh({ 'read.weight': new Float32Array(108), 'read.bias': new Float32Array(12) }, Object.fromEntries([12, 16, 24].flatMap((n, i) => [[`${JOINS[i]}.weight`, new Float32Array(n * n)], [`${JOINS[i]}.bias`, new Float32Array(n)]])));
/* the mission: the copy's own layers were set to zero too. After the training only the biases of the joins have moved. */
function dead() {
  const w = zeros(), moved = unpack(RUN.dead);
  for (const name in w) w[name] = new Float32Array(w[name].length);
  return Object.assign(w, moved);
}

const made = new Map();
/* which: 'zero' (v2 before the training), 'random' (v1 before it), 'dead', 'outline', 'depth', or 'outline@250' */
export function control(which) {
  if (!made.has(which)) {
    const at = which.startsWith('outline@') ? RUN.snapshots[which.slice(8)] : null;
    made.set(which, which === 'zero' ? zeros() : which === 'random' ? fresh(unpack(RUN.random), {}) : which === 'dead' ? dead() : which === 'outline' ? unpack(OUTLINE) : which === 'depth' ? unpack(DEPTH) : unpack(at));
  }
  return made.get(which);
}

/* what a copy says about one noisy picture: one extra set of numbers for each of the three pipes */
function says(w, x, clue, drawing) {
  const hint = conv({ c: 1, n: SIZE, d: drawing }, w['read.weight'], w['read.bias']);
  const seen = encoder(w, x, clue, hint);
  return { seen, out: seen.map((h, i) => mix(h, w[`${JOINS[i]}.weight`], w[`${JOINS[i]}.bias`])) };
}

const meanAbs = (t) => { let s = 0; for (const v of t.d) s += Math.abs(v); return s / t.d.length; };
/* one number for each pixel: how much is going on there, for the little pictures in the model */
export function heat(t) {
  const size = t.n * t.n, out = new Float32Array(size);
  for (let c = 0; c < t.c; c++) for (let q = 0; q < size; q++) out[q] += Math.abs(t.d[c * size + q]) / t.c;
  return out;
}

/* v0: parts is empty. v1, v2: one part. v3: one part for each drawing. { which, drawing, scale } */
export function guessNoise(x, time, word, parts = [], how = {}) {
  const clue = clueOf(time, word), bridges = encoder(base, x, clue);
  let into = bridges;
  const copies = [];
  for (const part of parts) {
    const on = how.scaleDrawing ? part.drawing.map((v) => v * part.scale) : part.drawing;
    const said = says(control(part.which), x, clue, on);
    const scale = how.scaleDrawing ? 1 : how.average ? part.scale / parts.length : part.scale;
    into = into.map((h, i) => plus(h, said.out[i], scale));
    copies.push({ seen: said.seen, flow: said.out.map((t) => meanAbs(t) * scale) });
  }
  return { ...decoder(base, into, clue), bridges, into, copies };
}

/* ---------- from noise to a picture (DDIM), the numbers of Stable Diffusion 1.5 ---------- */
export const LEFT = (() => {
  const from = Math.sqrt(0.00085), to = Math.sqrt(0.012), left = [];
  let product = 1;
  for (let i = 0; i < 1000; i++) { product *= 1 - (from + ((to - from) * i) / 999) ** 2; left.push(product); }
  return left;
})();
export const TIMES = Array.from({ length: STEPS }, (_, i) => Math.round(999 - (999 * i) / (STEPS - 1)));

export function ddim(x, eps, i) {
  const left = LEFT[TIMES[i]], next = i + 1 < STEPS ? LEFT[TIMES[i + 1]] : 1;
  return { c: 3, n: SIZE, d: x.d.map((v, q) => {
    const clean = Math.max(-1, Math.min(1, (v - Math.sqrt(1 - left) * eps.d[q]) / Math.sqrt(left)));
    const guess = (v - Math.sqrt(left) * clean) / Math.sqrt(1 - left);
    return Math.sqrt(next) * clean + Math.sqrt(1 - next) * guess;
  }) };
}

export const noise = (i) => ({ c: 3, n: SIZE, d: Float32Array.from(RUN.noise[i % RUN.noise.length], (v) => v / 1000) });

/* One picture from the noise, a step at a time. What was worked out once is kept, so the same question costs nothing twice. */
const runs = new Map();
export function sample({ word = 0, seed = 0, parts = [], how = {} }) {
  const key = JSON.stringify([word, seed, parts.map((p) => [p.which, p.scale, p.drawing.join('')]), how]);
  let run = runs.get(key);
  if (!run) {
    run = { xs: [noise(seed)], looks: [] };
    if (runs.size > 400) runs.delete(runs.keys().next().value);
    runs.set(key, run);
  }
  const upTo = (i) => {
    while (run.xs.length <= i) {
      const at = run.xs.length - 1, g = guessNoise(run.xs[at], TIMES[at], word, parts, how);
      run.looks.push({ base: g.bridges.map(heat), up: [heat(g.up8), heat(g.up16)], copies: g.copies.map((c) => ({ seen: c.seen.map(heat), flow: c.flow })), flow: g.bridges.map(meanAbs) });
      run.xs.push(ddim(run.xs[at], g.eps, at));
    }
  };
  return {
    /* the picture after `step` of the 20 steps */
    at(step) { upTo(step); return run.xs[step].d; },
    /* what went through the model in step `step` (1 to 20) */
    look(step) { const i = Math.max(1, step); upTo(i); return run.looks[i - 1]; },
    get picture() { return this.at(STEPS); },
  };
}

/* ---------- how to read a picture, as in src/world.py ---------- */
export function shapeIn(p) {
  return Array.from({ length: PIXELS }, (_, q) => Math.max(p[q], p[PIXELS + q], p[2 * PIXELS + q]) - Math.min(p[q], p[PIXELS + q], p[2 * PIXELS + q]) > 0.7);
}
export function overlap(ours, theirs) {
  let both = 0, either = 0;
  for (let q = 0; q < PIXELS; q++) { if (ours[q] && theirs[q]) both++; if (ours[q] || theirs[q]) either++; }
  return both / Math.max(either, 1);
}
export function colourIn(p) {
  const where = shapeIn(p), area = where.filter(Boolean).length, mean = [0, 0, 0];
  for (let q = 0; q < PIXELS; q++) if (where[q]) for (let c = 0; c < 3; c++) mean[c] += p[c * PIXELS + q] / area;
  const far = PAINT.map((paint) => Math.max(...paint.map((v, c) => Math.abs(mean[c] - v))));
  const word = far.indexOf(Math.min(...far));
  return far[word] < 0.35 && area > 12 && area < 80 ? word : -1;
}
const WALL = (-0.85 - 0.85 - 0.75) / 3, FLOOR = (-0.45 - 0.45 - 0.4) / 3;
export function floorIn(p) {
  for (let y = 0; y < SIZE; y++) {
    let s = 0;
    for (let c = 0; c < 3; c++) s += p[c * PIXELS + y * SIZE] + p[c * PIXELS + y * SIZE + SIZE - 1];
    if (s / 6 > (WALL + FLOOR) / 2) return y;
  }
  return SIZE;
}

/* ---------- the drawings ---------- */
export const bits = (text) => Float32Array.from(text, Number);
export const floorDrawing = (first) => Float32Array.from({ length: PIXELS }, (_, q) => Math.max(0, Math.min(1, (Math.floor(q / SIZE) - first + 1) / (SIZE - first))));

/* ---------- is the picture what was drawn? ---------- */
/* where the colour jumps to the next pixel, on the right or below: src/world.py, outline */
export function outlineOf(p) {
  const jump = (a, b) => Math.max(...[0, 1, 2].map((c) => Math.abs(p[c * PIXELS + a] - p[c * PIXELS + b]))) > 0.6;
  return Array.from({ length: PIXELS }, (_, q) => (q % SIZE < SIZE - 1 && jump(q, q + 1)) || (q < PIXELS - SIZE && jump(q, q + SIZE)));
}
const near = (a, b) => { let all = 0, hit = 0; for (let q = 0; q < PIXELS; q++) if (a[q]) { all++; const x = q % SIZE, y = q >> 4; let found = false; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (x + dx >= 0 && x + dx < SIZE && y + dy >= 0 && y + dy < SIZE && b[q + dy * SIZE + dx]) found = true; if (found) hit++; } return hit / Math.max(all, 1); };
/* Mira's three drawings come with the shape they were made of. Her own lines are compared with the edges in the picture */
export function onLines(picture, drawing, word) {
  if (colourIn(picture) !== word) return false;
  if (drawing.shape) return overlap(shapeIn(picture), drawing.shape) > 0.6;
  const edges = outlineOf(picture);
  return near(drawing.bits, edges) > 0.7 && near(edges, drawing.bits) > 0.7;
}
export const floorAt = (picture, row) => Math.abs(floorIn(picture) - row) <= 1;
/* how many of the 256 pixels look different from the other picture */
export function changed(a, b) {
  let n = 0;
  for (let q = 0; q < PIXELS; q++) if ([0, 1, 2].some((c) => Math.abs(a[c * PIXELS + q] - b[c * PIXELS + q]) > 0.1)) n++;
  return n;
}
export const DRAWN = Object.fromEntries(Object.entries(RUN.drawings).map(([name, d]) => [name, { name, bits: bits(d.outline), shape: Array.from(d.shape, (c) => c === '1') }]));
export const MOMENTS = [0, ...Object.keys(RUN.snapshots).map(Number), RUN.steps];
/* the control of the outline drawing after that many steps of its training */
export const outlineAfter = (steps, how = {}) => (steps === 0 ? 'zero' : how.zeroAll ? 'dead' : steps === RUN.steps ? 'outline' : `outline@${steps}`);
