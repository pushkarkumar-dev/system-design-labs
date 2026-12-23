/* The picture of the lab: seven cards with cables, the picture that comes out of noise, and the memory of the GPU with the
   models as blocks. The episodes and the traffic both use it. What the board does not have is drawn in over(): the squares
   of the little pictures, in colour. */
import { createStage } from '../../board.js';
import { blend, clamp, rgba } from '../../ink.js';
import { MB, PARTS } from './graph.js';

export const big = (n) => n.toLocaleString('en-US'), gb = (mb) => `${(mb / 1000).toFixed(1)} GB`;
export const NAMES = { 4: ['Checkpoint', 'Checkpoint'], 6: ['Words', 'Words'], 7: ['Words to avoid', 'Avoid'], 5: ['Empty picture', 'Empty'], 3: ['Sampler', 'Sampler'], 8: ['Decoder', 'Decoder'], 9: ['Save', 'Save'] };
const hex = (v) => Math.round(v).toString(16).padStart(6, '0');              // a key rolls from the old number to the new one
export const TONE = { model: 3, clip: 1, vae: 5 }, BLOCK = { model: 'Big model', clip: 'Text model', vae: 'Decoder' };
/* where the cards are: [x, y, width, height], and the cables: from, to, what goes through */
const WIDE = { 4: [.4, 1.4, 2.25, 1.15], 6: [3.55, .12, 2.35, .92], 7: [3.55, 2.02, 2.35, .92], 5: [3.55, 3.62, 2.35, .82], 3: [6.95, 1.4, 2.1, 1.15], 8: [9.15, 3.05, 1.75, .85], 9: [11.45, 3.05, 2.25, .85] };
const SLIM = { 4: [.1, 1.1, 1.72, .82], 6: [2.15, .12, 1.72, .78], 7: [2.15, 1.12, 1.72, .78], 5: [2.15, 2.12, 1.72, .78], 3: [4.2, 1.12, 1.6, .8], 8: [4.2, 2.42, 1.6, .78], 9: [6.1, 2.42, 1.8, .78] };
const CABLES = [['4', '6', 'clip', .5, .5], ['4', '7', 'clip', .5, .5], ['4', '3', 'model', .15, .17], ['4', '8', 'vae', .82, .5], ['6', '3', 'clip', .5, .42], ['7', '3', 'clip', .5, .62], ['5', '3', 'vae', .5, .84], ['3', '8', 'model', .7, .3], ['8', '9', 'model', .5, .5]];
const end = (C, id, out, f) => { const [x, y, w, h] = C[id]; return [x + (out ? w : 0), +(y + h * f).toFixed(3)]; };

/* now: { card: { id: 'wait' | 'run' | 'done' | 'cached' | 'fail' }, sets: { 3: 'seed 5', … }, keys, fresh: ids with a new key, gpu: [models], ram: [models], mb,
   latent, clear: ms that the noise needs, picture, wrong, said: { id: words above a card }, light: [ids that send], loud: a block that is meant, tag, moved } */
export function scene(now, { narrow: slim }) {
  const C = slim ? SLIM : WIDE, card = now.card || {}, bricks = [], links = [], labels = [], charts = [], trays = [], marks = [], sends = [], pic = slim ? [6.1, .12, 1.8, 1.8] : [11.45, .35, 2.25, 2.25], raw = slim ? [4.58, .12, .82, .82] : [7.47, .16, 1.06, 1.06];
  for (const [id, [x, y, w, h]] of Object.entries(C)) {
    const s = card[id] || 'idle', key = now.keys?.[id], fresh = now.fresh?.includes(id); bricks.push({ k: 'n' + id, at: [x, y], size: [w, h], text: slim && now.said?.[id] ? now.said[id][2] || now.said[id][0] : NAMES[id][slim ? 1 : 0], short: slim && now.said?.[id] ? now.said[id][2] || now.said[id][0] : NAMES[id][1], sub: slim ? undefined : now.sets?.[id], solid: s === 'done' || s === 'cached', tone: s === 'cached' ? 2 : undefined, tick: s === 'cached', heat: s === 'run' ? 1 : s === 'wait' ? .55 : .3, focus: s === 'run' || now.focus === id || (slim && fresh && !now.live), hurt: s === 'fail' || (slim && now.said?.[id]?.[1] === 'fail'), ms: 200, press: now.press?.[id] });
    if (key && !slim) labels.push({ k: 'key' + id, at: [x + w / 2, y + h + .3], value: parseInt(key.slice(0, 6), 16), show: hex, mono: true, tone: fresh ? 'gold' : 'plain', size: fresh ? 1.08 : .96 });
    const said = !slim && now.said?.[id]; if (said) labels.push({ k: 'said' + id, at: id === '3' && now.latent ? [x + w / 2, y + h + .3] : [x + .04, y - .13], text: said[0], align: id === '3' && now.latent ? 'center' : 'left', size: .94, tone: said[1] || 'plain' });
  }
  for (const [a, b, kind, f, g] of CABLES) { const on = ['done', 'cached'].includes(card[a]), lit = now.light?.includes(a) && (card[b] === 'run' || card[b] === 'wait' || card[b] === 'done'), from = end(C, a, true, f), to = end(C, b, false, g); links.push({ from, to, sides: ['right', 'left'], bend: slim ? .5 : .42, plain: true, tone: on ? TONE[kind] : undefined, dim: !on, flow: lit ? .9 : 0 }); if (lit && now.live === undefined) sends.push({ k: 's' + a + b, from, to, ms: 620, tone: 'back' }); }

  /* a key flies into the next recipe */
  if (now.fly) { const [a, b] = now.fly, [f, g] = [C[a], C[b]]; sends.push({ k: 'fly' + a + b, from: slim ? [f[0] + f[2] / 2, f[1] + f[3] / 2] : [f[0] + f[2] / 2, f[1] + f[3] + .2], to: [g[0] + g[2] / 2, g[1] + g[3] / 2], ms: 900, tone: 'gold', text: now.keys[a].slice(0, 6) }); }

  /* the picture of the sampler, and the finished one */
  const NONE = new Array(64).fill(NaN); if (now.latent) charts.push({ k: 'raw', kind: 'matrix', at: raw.slice(0, 2), size: raw.slice(2), rows: 8, cols: 8, range: [0, 255], values: now.latent.flat(), ms: now.clear || 260 });
  if (now.shots?.some((s) => !s.big)) labels.push({ k: 'last', at: [9.55, .22], text: 'Before', align: 'left', size: .94 }); for (const s of now.shots || []) if (s.big || s.slot < 4) charts.push({ k: 's' + s.id, kind: 'matrix', at: s.big ? pic.slice(0, 2) : [9.55 + (s.slot % 2) * .86, .35 + Math.floor(s.slot / 2) * .86], size: s.big ? pic.slice(2) : [.74, .74], rows: 8, cols: 8, range: [0, 255], values: s.pixels.flat(), ms: 10, bad: s.wrong });
  charts.push({ k: 'pic', kind: 'matrix', at: pic.slice(0, 2), size: pic.slice(2), rows: 8, cols: 8, range: [0, 255], values: now.picture ? now.picture.flat() : NONE, ms: 420 }); if (now.wish) marks.push({ k: 'wish', to: [pic[0] + pic[2] / 2, pic[1] + pic[3] * .42], text: now.wish, tone: 'gold', side: 'bottom' }); if (now.wrong) marks.push({ k: 'wrong', to: [pic[0] + pic[2] / 2, pic[1] + pic[3] * .5], text: 'the old picture', tone: 'bad', side: 'bottom' });

  /* the memory of the GPU: every block as wide as it is heavy, the one that was used last at the end */
  const G = slim ? [.1, 4.42, 7.8, .92] : [4.75, 5.35, 8.95, 1.2], mb = now.mb || MB, most = Math.max(MB, mb), unit = (G[2] - (slim ? .12 : .2)) / most, wide = G[2] * mb / most, pad = slim ? .06 : .1, used = (now.gpu || []).reduce((a, m) => a + m.mb, 0);
  trays.push({ k: 'gpu', at: G.slice(0, 2), size: [wide, G[3]], name: 'Memory of the GPU', short: 'GPU', sub: slim && now.moved !== undefined ? undefined : `${big(used)} of ${big(mb)} MB`, side: 'top', focus: now.tight }); let x = G[0] + pad;
  const name = (m, w) => ({ text: w > (slim ? 1 : .9) ? BLOCK[m.part] : undefined, short: m.part === 'clip' ? 'Text' : 'Big', sub: w > (slim ? 1.3 : .9) ? `${m.file.split('.')[0]}, ${big(m.mb)} MB` : undefined }), block = (m) => `${m.file}:${m.part}`;
  for (const m of now.gpu || []) { const w = m.mb * unit; bricks.push({ k: block(m), at: [x, G[1] + pad], size: [w, G[3] - 2 * pad], ...name(m, w), tone: TONE[m.part], solid: true, focus: now.loud === block(m), ms: now.live ? now.slow : 620 }); x += w; }
  if (now.want) { const w = now.want.mb * unit, low = slim ? 3.36 : 4.52; bricks.push({ k: block(now.want), at: [Math.min(x, G[0] + G[2] - w), low], size: [w, slim ? .56 : .6], text: BLOCK[now.want.part], short: 'Big', sub: undefined, tone: TONE[now.want.part], hurt: now.tight, heat: .8, ms: 500 }); marks.push({ k: 'want', to: block(now.want), side: 'left', text: now.wantSays || `needs ${big(now.want.mb)} MB`, tone: now.tight ? 'bad' : 'dark' }); }
  /* and the main memory, where the rest waits */
  if (!slim && now.ram) { const R = [.4, 5.35, 3.75, 1.2], files = now.files || [...new Set(now.ram.map((m) => m.file))].slice(-2); trays.push({ k: 'ram', at: R.slice(0, 2), size: R.slice(2), name: 'Main memory', side: 'top' }); files.forEach((f, r) => { let q = R[0] + .1; for (const p of Object.keys(PARTS)) { const m = now.ram.find((o) => o.file === f && o.part === p), w = PARTS[p] * .00049; if (m && !(now.want && block(now.want) === block(m))) bricks.push({ k: block(m), at: [q, R[1] + .1 + r * .5], size: [w, .48], text: p === 'model' ? `${BLOCK.model}, ${f.split('.')[0]}` : undefined, short: BLOCK.model, tone: TONE[p], solid: true, enter: 'drop', focus: now.loud === block(m), ms: now.live ? now.slow : 620 }); q += w; } }); }
  if (now.moved !== undefined) labels.push({ k: 'moved', at: slim ? [7.9, 4.12] : [13.7, 5.18], value: now.moved, show: (v) => `${big(Math.round(v))} MB moved in`, align: 'right', tone: now.movedTone });
  return { size: slim ? [8, 5.5] : [14, 7], bricks, links, labels, charts, trays, marks, sends, crash: now.crash, jolt: now.jolt };
}

/* ---------- the little pictures in colour ---------- */
const PAINT = [[20, 34, 52], [38, 74, 116], [92, 152, 214], [198, 224, 244], [250, 238, 226], [255, 170, 138], [214, 96, 98]];
export const paint = (v) => { const t = clamp(v / 255, 0, .9999) * (PAINT.length - 1), i = Math.floor(t); return blend(PAINT[i], PAINT[i + 1], t - i); };
export function squares(g, x, y, w, h, value, { rows = 8, cols = 8, bad = false, soft = 1 } = {}) {
  g.fillStyle = 'rgba(6,11,17,.7)'; g.fillRect(x - 3, y - 3, w + 6, h + 6); const cw = w / cols, ch = h / rows; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const v = value(r * cols + c); g.fillStyle = Number.isFinite(v) ? rgba(paint(v)) : 'rgba(150,184,218,.09)'; const x0 = Math.round(x + c * cw), y0 = Math.round(y + r * ch), gap = Number.isFinite(v) ? 0 : 1; g.fillRect(x0, y0, Math.round(x + (c + 1) * cw) - x0 - gap, Math.round(y + (r + 1) * ch) - y0 - gap); }
  g.lineWidth = bad ? 3 : 1.5; g.strokeStyle = bad ? '#FF7A66' : `rgba(220,232,242,${.55 * soft})`; g.strokeRect(x - 2, y - 2, w + 4, h + 4);
}
function over({ g, pad, where, view }) {
  for (const o of pad.all('h')) { const r = where(o.key); if (!r || o.now.a < .02) continue; const { p } = o.now, was = o.old && p < 1; g.globalAlpha = o.now.a; squares(g, r.x, r.y, r.w, r.h, (i) => { const b = o.data[i]; if (!was) return b; const a = o.old[i]; return Number.isFinite(a) && Number.isFinite(b) ? a + (b - a) * p : p > .5 ? b : a; }, { bad: o.it.bad || (o.key === 'pic' && view.marks?.some((m) => m.k === 'wrong')), soft: o.key === 'pic' ? 1 : .8 }); g.globalAlpha = 1; }
}
export const stage = (canvas, o) => createStage(canvas, { ...o, over });
