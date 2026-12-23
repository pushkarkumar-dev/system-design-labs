/* The drawing that belongs to this lab alone: letters keep their place while the tiles under them are glued together. The
   board draws the tile. This file draws its letters, and a small notch where each seam was. It also draws plain lines of
   text, for what comes back out of the numbers. */
import { createStage } from '../../board.js';
import { FAIL, INK, MONO, blend, clamp, rgba } from '../../ink.js';

/* a token as a brick. cell: [how wide one letter is, how high the tile is], in units of the board */
export const tile = (k, at, cell, letters, more = {}) => ({ k, at, size: [letters.length * cell[0], cell[1]], cell: cell[0], letters, ...more });

/* one letter in the middle of its place. A space is a small bow at the bottom, UNK is a letter that nobody knows */
function letter(g, font, c, x, y, z, room, ink, edge) {
  if (c === ' ') { const w = Math.min(z * .52, room * .6), h = z * .2; for (const [s, lw] of edge ? [[edge, 4], [ink, 1.7]] : [[ink, 1.7]]) { g.strokeStyle = s; g.lineWidth = lw * Math.max(.8, z / 19); g.beginPath(); g.moveTo(x - w / 2, y + z * .08); g.lineTo(x - w / 2, y + h); g.lineTo(x + w / 2, y + h); g.lineTo(x + w / 2, y + z * .08); g.stroke(); } return; }
  if (c === 'UNK' && room < 18) c = '?'; const s = c.length > 1 && /^[0-9A-Z]+$/.test(c) ? Math.min(z, Math.max(10.5, room / (c.length * .61))) : z; if (s < 10.5) return; font(700, s, MONO); g.textAlign = 'center'; if (edge) { g.lineJoin = 'round'; g.lineWidth = s * .17; g.strokeStyle = edge; g.strokeText(c, x, y); } g.fillStyle = ink; g.fillText(c, x, y);
}

function over({ g, pad, X, Y, U, V, where, view }) {
  const { font, k } = pad, dark = 'rgba(6,11,17,.6)';
  for (const b of view.bricks || []) {
    if (!b.letters) continue; const o = pad.get('b', b.k), r = o && where(b.k); if (!r) continue; const c = o.now, a = c.a * (1 - .66 * (c.dim || 0)), cell = U(b.cell); if (a < .03 || r.w < 6 || r.h < 8) continue;
    /* the front of a tile is a little smaller than the tile: see brick() in board.js */
    const deep = clamp(Math.min(r.w, r.h) * .15, 1.5, 8 * k), fy = r.y + deep / 1.74, fh = r.h - deep / 1.74, z = Math.min(clamp(fh * .5, 10.5, 24 * k), cell / .62), y = fy + fh * .5 + z * .36, one = Math.min(cell, r.w) - deep; g.globalAlpha = a;
    b.letters.forEach((t, i) => { const x = r.x + cell * i + one / 2; if (i && r.w > cell * i) { g.strokeStyle = c.solid > .5 ? 'rgba(30,46,62,.38)' : 'rgba(200,225,250,.3)'; g.lineWidth = Math.max(1, 1.2 * k); const q = r.x + cell * i - deep / 2; g.beginPath(); g.moveTo(q, fy + 1); g.lineTo(q, fy + fh * .13); g.moveTo(q, fy + fh * .87); g.lineTo(q, fy + fh - 1); g.stroke(); } letter(g, font, t, x, y, z, one, c.solid > .5 ? INK : '#fff', c.solid > .5 ? null : dark); });
    g.globalAlpha = 1;
  }
  /* lines: { at, cell, h, letters: [{ t, i: its place, n: how many places, bad }], upto 0..1 } */
  for (const l of view.lines || []) {
    const z = Math.min(clamp(V(l.h ?? .5) * .62, 10.5, 24 * k), U(l.cell) / .6), y = Y(l.at[1]); if (z < 10.4) continue; const all = l.letters.length;
    l.letters.forEach(({ t, i, n = 1, bad }, q) => { if ((q + 1) / all > (l.upto ?? 1) + 1e-6) return; const x = X(l.at[0] + (i + n / 2) * l.cell), w = U(n * l.cell); if (bad) { g.fillStyle = rgba(FAIL, .28); g.beginPath(); g.roundRect(x - w / 2 + 1, y - z * .95, w - 2, z * 1.35, 3); g.fill(); } letter(g, font, t, x, y, z, w, bad ? rgba(blend(FAIL, [255, 255, 255], .45)) : '#E6EDF3', 'rgba(6,11,17,.85)'); });
  }
}
export const stage = (canvas, o) => createStage(canvas, { ...o, over });
