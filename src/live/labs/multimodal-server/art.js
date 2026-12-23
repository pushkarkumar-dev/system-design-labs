/* This lab's picture, for the story and for the traffic: a board of letters, cut into 16 squares that line up as tokens in
   front of the words. A light lies on the places that go through the model now, so the four versions show their work. Drawn
   here alone: the pixel letters on the squares, how v0 melts them into one, the small pictures on the shelf of v3, and the
   threads from a new letter to the squares that the model really looks at (its attention). */
import { createStage } from '../../board.js';
import { INK, YELLOW, clamp, lerp } from '../../ink.js';
import { DOTS, SQUARES, rowsOf } from './model.js';

const LAYOUT = (narrow) => (narrow
  ? { size: [8, 6.2], pic: (i) => [.25 + (i % 4) * .55, .6 + Math.floor(i / 4) * .55], cell: .55,
      tok: (j) => (j < 16 ? [.25 + j * .47, 3.85] : [.25 + (j - 16) * .72 + (j >= 19 ? .5 : 0), 4.9]), one: [.45, .5], two: [.68, .62], avg: [.25, 3.8, .85],
      side: 2.9, ask: 1.02, said: 1.72, count: 2.45, shelf: [2.75, 2.55, 5, .95] }
  : { size: [14, 7.2], pic: (i) => [.5 + (i % 4) * .78, .9 + Math.floor(i / 4) * .78], cell: .78,
      tok: (j) => [j < 16 ? .5 + j * .56 : j < 19 ? 9.66 + (j - 16) * .56 : 11.56 + (j - 19) * .56, 5.55], one: [.53, .68], two: [.53, .68], avg: [.5, 5.2, 1.1],
      side: 10.2, ask: 1.05, said: 2.25, count: 3.5, shelf: [5.95, 1.0, 3.7, 2.45] });

/* The places that go through the model in pass k of an answer: from, to. 0 to 15 are the squares, 16 to 18 the question,
   19 on are the letters of the answer. */
export function passRange(version, k, reused = false) {
  if (version < 2) return [0, 18 + k];
  return k ? [18 + k, 18 + k] : [version === 3 && reused ? SQUARES : 0, 18];
}

/* S: what is there now.
   rows        the letters of the picture, 16 of them        name    who sent it
   ids         which brick stands in which square, so that two squares can be seen to change places
   cut         the picture is cut into squares               row     the row that is asked for, or 0
   tokens      null, 'squares' or 'average'                  words   the question stands behind them
   said        the letters written so far                    look    how much the newest letter looks at each square
   run         the places that go through the model now      count   places computed, or null
   kept        the squares' keys and values are stored       gone    the answer is done and the row is thrown away
   shelf       the pictures kept by v3, or null              hit     the shelf entry that is used now */
export function render(S, room) {
  const L = LAYOUT(room.narrow), slim = room.narrow, bricks = [], labels = [], trays = [], boxes = [], threads = [], beams = [];
  const gap = S.cut ? .06 : 0, seen = S.look ? S.look.indexOf(Math.max(...S.look)) : -1, ids = S.ids || [...S.rows].map((_, i) => i), melted = S.tokens === 'average';
  [...S.rows].forEach((letter, i) => { const [x, y] = L.pic(i); bricks.push({ k: 'p' + ids[i], at: [x + (i % 4) * gap, y + Math.floor(i / 4) * gap], size: [L.cell, L.cell], solid: true, dots: letter, focus: S.look?.length === SQUARES && seen === i, press: S.press ? 'sq:' + i : undefined, tone: S.row && Math.floor(i / 4) === S.row - 1 && S.mark ? 0 : undefined }); });
  labels.push({ k: 'name', at: [L.pic(0)[0], L.pic(0)[1] - (slim ? .12 : .22)], text: S.name || 'The picture', align: 'left', tone: 'plain' });

  const token = (j, more) => { if (!S.gone) bricks.push({ at: L.tok(j), size: j < 16 ? L.one : L.two, solid: false, ...more }); };
  if (S.tokens === 'squares') [...S.rows].forEach((letter, i) => token(i, { k: 'q' + ids[i], from: 'p' + ids[i], dots: letter, solid: !!S.kept, focus: seen === i }));
  if (melted && !S.gone) bricks.push({ k: 'avg', from: 'q5', ms: 900, at: [L.avg[0], L.avg[1]], size: [L.avg[2], L.avg[2]], solid: false, melt: S.rows, focus: !!S.look });
  if (S.words) ['row', String(S.row), '?'].forEach((w, i) => token(16 + i, { k: 'w' + i + w, text: w, mono: w.length === 1, enter: 'drop' }));
  (S.said || []).forEach((letter, i) => token(19 + i, { k: 'a' + i, text: letter === '_' ? ' ' : letter, mono: true, solid: true, enter: 'drop', focus: i === S.said.length - 1 && !!S.look }));
  if (S.tokens && !S.gone) labels.push({ k: 'reads', at: [L.tok(0)[0], slim ? 6 : L.tok(0)[1] + .98], text: melted ? 'The picture: 1 token' : S.kept ? 'The picture: 16 tokens, kept' : 'The picture: 16 tokens', align: 'left', tone: 'plain' });
  if (S.look && S.said?.length && !S.gone) threads.push({ from: 'a' + (S.said.length - 1), to: S.look.length === 1 ? ['avg'] : S.look.map((_, i) => 'q' + ids[i]), w: S.look });

  /* the light on the places that run: one for the squares, one for the words */
  if (S.run) {
    const [from, to] = S.run, lit = (k, a, b) => { const big = a >= SQUARES, [x, y] = L.tok(a), [x2] = L.tok(b), [w, h] = big ? L.two : L.one; beams.push({ k, at: [x - .06, y - .12], size: [x2 + w - x + .12, h + .24] }); };
    if (from < SQUARES) { if (melted) beams.push({ k: 'lit-sq', at: [L.avg[0] - .08, L.avg[1] - .08], size: [L.avg[2] + .16, L.avg[2] + .16] }); else lit('lit-sq', from, Math.min(to, SQUARES - 1)); }
    if (to >= SQUARES) lit('lit-words', Math.max(from, SQUARES), to);
    labels.push({ k: 'lit', at: slim ? [5.3, 6] : [L.tok(16)[0], L.tok(0)[1] + .98], text: slim ? 'Lit: runs now' : 'In the light: runs now', align: 'left', tone: 'plain' });
  }

  if (S.row) labels.push({ k: 'ask', at: [L.side, L.ask], text: `What is in row ${S.row}?`, size: slim ? 1.05 : 1.35, align: 'left', tone: 'plain' });
  if (S.said?.length) labels.push({ k: 'said', at: [L.side, L.said], text: S.said.join('').replace(/_/g, ' '), size: slim ? 1.9 : 2.6, align: 'left', mono: true, tone: S.bad ? 'fail' : undefined });
  if (S.count != null) labels.push({ k: 'count', at: [L.side + (slim && S.shelf ? 2.6 : 0), slim && S.shelf ? L.said : L.count], value: S.count, show: (v) => (slim ? `${Math.round(v)} places` : `${Math.round(v)} places computed`), size: slim ? 1 : 1.25, align: 'left', tone: S.loud ? 'gold' : 'plain' });
  if (!slim) boxes.push({ k: 'model', at: S.shelf ? [4.75, 3.3] : [6.4, 2.7], kind: 'brain', name: 'The model', act: S.run ? .9 : .2, tag: S.tag });
  if (S.shelf) {
    const [x, y, w, h] = L.shelf; trays.push({ k: 'shelf', at: [x, y], size: [w, h], slots: [2, 1], name: 'Kept pictures', short: 'Kept', look: 'panel', cells: false });
    S.shelf.slice(-2).forEach((p, i) => bricks.push({ k: 's' + p.key, at: [x + .25 + i * (slim ? 2.4 : 1.7), y + (slim ? .08 : .45)], size: slim ? [.8, .8] : [1.3, 1.3], solid: true, mini: p.rows, focus: S.hit === p.key, from: 'p0' }));
    if (!slim) S.shelf.slice(-2).forEach((p, i) => labels.push({ k: 'n' + p.key, at: [x + .25 + i * 1.7, y + 2.15], text: p.name, align: 'left', tone: 'plain' }));
  }
  const melt = melted && !S.gone ? { from: [...S.rows].map((_, i) => L.tok(i)), size: L.one, x5: L.tok(5)[0] } : null;
  return { size: L.size, bricks, labels, trays, boxes, threads, beams, melt, crash: S.crash || undefined };
}

/* ---------- the drawing ---------- */
/* the dots of one letter in a square of side s that begins at x, y */
function dots(g, letter, x, y, s) { const c = s / 14; DOTS[letter].forEach((line, r) => { for (let q = 0; q < 5; q++) if ((line >> (4 - q)) & 1) g.fillRect(x + (2 + 2 * q) * c, y + 2 * r * c, 2 * c + .4, 2 * c + .4); }); }
/* a whole board of 4 x 4 letters */
function small(g, rows, x, y, s) { [...rows].forEach((l, i) => dots(g, l, x + (i % 4) * s / 4 + s * .01, y + Math.floor(i / 4) * s / 4 + s * .01, s * .23)); }

function over({ g, pad, where, view, U, V }) {
  for (const t of view.threads || []) {
    const a = where(t.from); if (!a) continue;
    t.to.forEach((k, i) => { const w = t.w[i], o = pad.get('b', k), b = o && where(k); if (!b || w < .04) return; const x1 = a.x + a.w / 2, x2 = b.x + b.w / 2, under = b.y + b.h < a.y, mid = (a.y + b.y + b.h) / 2;       /* on a phone the squares stand above the words: the thread stays between the two rows */
      const up = under ? mid : Math.min(a.y, b.y) - clamp(Math.abs(x1 - x2) * .22, 14, 78 * pad.k), end = under ? b.y + b.h : b.y;
      g.globalAlpha = o.now.a * clamp(.25 + w, 0, 1); g.strokeStyle = YELLOW; g.lineWidth = 1 + 4 * w; g.lineCap = 'round'; g.beginPath(); g.moveTo(x1, a.y); g.bezierCurveTo(x1, up, x2, up, x2, end); g.stroke(); });
  }
  for (const b of view.bricks || []) {
    if (!b.dots && !b.melt && !b.mini) continue; const o = pad.get('b', b.k), r = o && where(b.k); if (!r || r.w < 8 || r.h < 8) continue;
    /* the front of a brick is a little smaller than the brick: see brick() in board.js */
    const c = o.now, deep = clamp(Math.min(r.w, r.h) * .15, 1.5, 8 * pad.k), fw = r.w - deep, fh = r.h - deep / 1.74, s = Math.min(fw, fh) * .88, x = r.x + (fw - s) / 2, y = r.y + deep / 1.74 + (fh - s) / 2;
    g.globalAlpha = c.a; g.fillStyle = c.solid > .5 ? INK : '#fff';
    if (b.dots) dots(g, b.dots, x, y, s); else if (b.mini) small(g, b.mini, x, y, s);
    else {
      /* the average: the 16 squares slide on top of each other, and each keeps a ninth of its ink */
      const m = view.melt; if (!m) continue; const p = clamp((m.x5 - c.x) / Math.max(.01, m.x5 - o.to.x), 0, 1), side = Math.min(U(m.size[0]), V(m.size[1])) * .72;
      [...b.melt].forEach((letter, i) => { const at = where([m.from[i][0] + m.size[0] * .14, m.from[i][1] + m.size[1] * .2]); g.globalAlpha = lerp(.95, 1 / 9, p); dots(g, letter, lerp(at.x, x, p), lerp(at.y, y, p), lerp(side, s, p)); });
    }
    g.globalAlpha = 1;
  }
}
export const stage = (canvas, o) => createStage(canvas, { ...o, over });
export { rowsOf };
