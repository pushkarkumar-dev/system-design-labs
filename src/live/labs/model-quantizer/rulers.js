/* What this lab draws itself, below the board: the row of weights as bars on a zero line, the levels of their ruler, the
   light that walks along and presses every bar onto its nearest level, the file byte by byte, the cards of a server, and
   the two sheets on which GPT-2 writes. A view carries it in `art`. Numbers run to their new place here (see run). */
import { createStage } from '../../board.js';
import { EASE, FAIL, GOLD, INK, PAPER, SET, SOFT, blend, clamp, lerp, rgba } from '../../ink.js';

export const WEIGHT = 0, SCALE = 1;                       // the tones: blue is a weight, orange a scale
const B = SET[WEIGHT], O = SET[SCALE], NIGHT = [9, 17, 26], WHITE = [255, 255, 255], STONE = blend(B, WHITE, .5);

export function createRulers(canvas, o) {
  const soft = new Map(); let api = null;
  /* a number that runs to `to`, with the clock of the picture */
  const at = (t) => (api.pad.time - t.from) * 1000 - t.wait, value = (t) => { const q = at(t); return q <= 0 ? t.a : q >= t.ms ? t.b : lerp(t.a, t.b, EASE[t.ease](q / t.ms)); };
  function run(k, to, ms = 460, ease = 'glide', { wait = 0, first = to } = {}) {
    let t = soft.get(k); if (api.pad.calm) { soft.set(k, t = { a: to, b: to, from: api.pad.time, ms: 1, wait: 0, ease }); t.seen = api.pad.time; return to; }
    if (!t) soft.set(k, t = { a: soft.cold ? to : first, b: to, from: api.pad.time, ms, ease, wait }); else if (t.b !== to) soft.set(k, t = { a: value(t), b: to, from: api.pad.time, ms, ease, wait }); t.seen = api.pad.time; return value(t);
  }
  const size = () => Math.max(11, api.fs), T = (c, t) => rgba(blend(NIGHT, c, t)), text = (t, x, y, s, c = PAPER, align = 'center', w = 700) => api.words(t, x, y, w, s, c, align);

  /* ---------- the row. x, y: the left end of its zero line. up: units from zero to the edge. reach: the weight that ends there.
     back[i] is what comes back of w[i]; `done` weights are pressed already. size: how many share a ruler ---------- */
  function field(f) {
    const { g, X, Y, U, V, pad } = api, k = pad.k, n = f.w.length, parts = n / f.size, gap = f.split ? U(f.gap ?? .16) : 0, w = U(f.w1), one = (w - gap * (parts - 1)) / n, zero = Y(f.y), up = V(f.up), reach = 10 ** run('reach', Math.log10(f.reach), f.slow ? 1700 : 480), px = (v) => (v / reach) * up;
    const left = (i) => X(f.x) + i * one + Math.floor(i / f.size) * gap, done = run('done', f.done, f.live ? 90 : Math.max(200, Math.abs(f.done - (soft.get('done')?.b ?? f.done)) * 16), f.live ? 'line' : 'ride'), top = zero - up, low = zero + up;
    /* each ruler stands behind its own weights */
    for (let p = 0; p < parts; p++) {
      const x0 = left(p * f.size) - 2 * k, x1 = left((p + 1) * f.size - 1) + one + 1 * k, hurt = run(`hurt${p}`, f.hurt?.includes(p) ? 1 : 0, 420, 'out', { first: 0 }); g.fillStyle = 'rgba(6,12,18,.5)'; g.beginPath(); g.roundRect(x0, top - 4 * k, x1 - x0, 2 * up + 8 * k, 4 * k); g.fill(); if (hurt > .02) { g.fillStyle = rgba(FAIL, .08 * hurt); g.fill(); }
      const s = run(`scale${p}`, f.scales?.[f.scales.length > 1 ? p : 0] ?? 0, 620), show = run('ruler', f.ruler ?? 1, 500, 'out', { first: 0 }); g.save(); g.beginPath(); g.rect(x0, top - 4 * k, x1 - x0, 2 * up + 8 * k); g.clip();
      if (s && show > .02) { const d = Math.abs(px(s)), a = clamp(d / (5 * k), .06, 1) * show; g.fillStyle = rgba([160, 190, 222], .34 * a); if (d > .35) for (let l = f.low; l <= f.high; l++) { const y = zero - px(l * s); if (l && y > top - 4 * k && y < low + 4 * k) g.fillRect(x0, y - .5, x1 - x0, 1); } }
      g.fillStyle = 'rgba(190,212,236,.75)'; g.fillRect(x0, zero - .8, x1 - x0, 1.6); g.restore();
    }
    /* the bars: glass is a float, stone is a level. Red is what got lost on the way */
    const bw = Math.max(1.6, one - (one > 5 ? 1.3 : .7)); g.save(); g.beginPath(); g.rect(X(f.x) - 6 * k, top - 4 * k, w + 12 * k, 2 * up + 8 * k); g.clip();
    for (let i = 0; i < n; i++) {
      if (f.press) pad.hit(`w:${i}`, left(i), top, one, 2 * up);
      const x = left(i) + (one - bw) / 2, was = run(`w${i}`, f.w[i], f.live ? 340 : 520, 'glide', { wait: f.live ? i * 3 : i * 5, first: 0 }), stone = i < done, now = stone ? run(`n${i}`, f.back[i], 210, 'pop', { first: was }) : was, a = px(was), b = px(now), dim = f.dim && !f.dim(i) ? .28 : 1; if (!stone) soft.delete(`n${i}`); g.globalAlpha = dim;
      if (stone) {
        const same = a * b > 0 ? Math.sign(a) * Math.min(Math.abs(a), Math.abs(b)) : 0, miss = Math.abs(a - b); if (miss > .8) { g.fillStyle = rgba(FAIL, Math.abs(b) < Math.abs(a) || a * b < 0 ? .78 : .34); g.fillRect(x, zero - Math.max(a, same), bw, Math.abs(a - same)); if (Math.abs(b) > Math.abs(a) && a * b >= 0) { g.fillStyle = rgba(STONE, .92); g.fillRect(x, zero - Math.max(0, b), bw, Math.abs(b)); g.fillStyle = 'rgba(18,34,50,.8)'; g.fillRect(x, zero - a - .6, bw, 1.3); } }
        g.fillStyle = rgba(STONE, .95); if (Math.abs(b) <= Math.abs(a) || a * b < 0) g.fillRect(x, zero - Math.max(0, b), bw, Math.max(Math.abs(b), 0)); if (Math.abs(b) < .7) { g.fillStyle = rgba(blend(STONE, NIGHT, .35)); g.fillRect(x, zero - 1.2, bw, 2.4); }
      } else { g.fillStyle = rgba(B, .34); g.fillRect(x, zero - Math.max(0, a), bw, Math.abs(a)); g.fillStyle = rgba(blend(B, WHITE, .25), .95); g.fillRect(x, zero - a - (a > 0 ? 0 : 1.6), bw, 1.6); }
      if (f.focus === i) { g.strokeStyle = rgba(GOLD); g.lineWidth = 2 * k; const h = Math.max(6 * k, Math.abs(a)); g.strokeRect(x - 2.5 * k, zero - Math.max(0, a) - 3 * k, bw + 5 * k, h + 6 * k); }
    }
    g.globalAlpha = 1; g.restore();
    /* a weight that is larger than the picture goes through the roof */
    for (const i of f.giants || []) { const h = px(soft.get(`w${i}`)?.b ?? f.w[i]), over = Math.abs(h) > up + 4 * k, x = left(i) + one / 2, sign = h > 0 ? 1 : -1, y = over ? zero - sign * (up + 2 * k) : zero - h; if (over) { g.fillStyle = i < done ? rgba(STONE) : rgba(B); pad.path([x - 6 * k, y], [x + 6 * k, y], [x, y - sign * 9 * k]); g.fill(); } if (f.say?.[i]) pad.plate(f.say[i], x + (f.sayLeft ? -1 : 1) * (over ? 11 : 7) * k, over ? y + sign * 9 * k : y + sign * 2 * k, size() * 1.12, PAPER, INK, f.sayLeft ? 1 : 0); }
    /* the light that walks along the row */
    if (done > .3 && done < n - .3) { const x = left(Math.min(n - 1, Math.floor(done))) + (done % 1) * one, q = g.createLinearGradient(x - 26 * k, 0, x + 3 * k, 0); q.addColorStop(0, rgba(GOLD, 0)); q.addColorStop(1, rgba(GOLD, .2)); g.fillStyle = q; g.fillRect(x - 26 * k, top - 4 * k, 29 * k, 2 * up + 8 * k); g.fillStyle = rgba(GOLD); g.fillRect(x + 1 * k, top - 7 * k, 2 * k, 2 * up + 14 * k); }
    /* the numbers of the levels, left of the first ruler */
    if (f.numbers) { const s = f.scales[0], z = size(), every = Math.max(1, Math.ceil((z * 1.02) / Math.max(1e-6, Math.abs(px(s))))); for (const l of f.numbers) { if (every > 1 && l % every) continue; const y = zero - px(l * s); if (y > top - 3 * k && y < low + 3 * k) text(String(l), X(f.x) - 8 * k, y + z * .36, z, l ? SOFT : PAPER, 'right', 600); } }
    /* below each ruler: how far its levels are apart */
    if (f.steps) f.steps.forEach((t, p) => { const x0 = left(p * f.size), x1 = left((p + 1) * f.size - 1) + one, [s, z] = pad.fit(t[0], t[1], x1 - x0 + gap * .8, size(), 600); if (s) text(s, (x0 + x1) / 2, low + (f.stepAt ?? 20) * k, z, f.hurt?.includes(p) ? '#FFB4A6' : SOFT, 'center', 600); });
  }

  /* ---------- the file: one small square for each byte. Orange belongs to a scale. A blue one is brighter when its levels are far from zero.
     floats: how many bytes the same weights take as floats, a frame around it ---------- */
  function wall(f) {
    const { g, X, Y, U, V, pad } = api, k = pad.k, cell = Math.min(U(f.w1) / f.cols, f.h ? V(f.h) / Math.ceil(f.floats / f.cols) : 1e9), x = X(f.x), low = Y(f.y), gap = clamp(cell * .12, .7, 2), done = soft.get('done') ? value(soft.get('done')) : f.done, rows = (n) => Math.ceil(n / f.cols), full = Math.max(1, f.high);
    if (f.floats) { const h = rows(f.floats) * cell, w = f.cols * cell; g.setLineDash([5 * k, 5 * k]); g.lineWidth = 1.2; g.strokeStyle = 'rgba(160,190,222,.45)'; g.strokeRect(x - 2 * k, low - h - 2 * k, w + 4 * k, h + 4 * k); g.setLineDash([]); if (f.all) { const z = size(), [t, s] = pad.fit(f.all[0], f.all[1], w + 16 * k, z, 600); if (t) text(t, x - 1 * k, low - h - 9 * k, s, SOFT, 'left', 600); } }
    const many = run('bytes', f.bytes.length, 620, 'glide'); let seen = 0;
    f.bytes.forEach((b, i) => {
      if (i >= many) return; const m = f.map[i], col = i % f.cols, row = Math.floor(i / f.cols), cx = x + col * cell, cy = f.down ? low + row * cell : low - (row + 1) * cell, first = m.of ? m.of[0] : m.scale * f.size, came = m.of ? done > first : done > (f.size === f.count ? 0 : first) || f.scalesFirst; if (!came) { g.fillStyle = 'rgba(150,184,218,.07)'; g.fillRect(cx + gap / 2, cy + gap / 2, cell - gap, cell - gap); return; } seen++;
      if (m.float !== undefined) { g.fillStyle = T(B, .34 + .3 * (m.float % 2)); g.fillRect(cx + gap / 2, cy + gap / 2, cell - gap, cell - gap); return; }
      if (m.scale !== undefined) { g.fillStyle = f.bad === i ? rgba(FAIL) : T(O, .88); g.fillRect(cx + gap / 2, cy + gap / 2, cell - gap, cell - gap); if (f.bad === i) { g.strokeStyle = rgba(GOLD); g.lineWidth = 2 * k; g.strokeRect(cx - 1, cy - 1, cell + 2, cell + 2); } return; }
      const parts = m.of.length, cw = (cell - gap) / parts; m.of.forEach((w, q) => { const l = Math.abs(f.levels[w]) / full; g.fillStyle = done > w ? T(B, .2 + .75 * Math.sqrt(l)) : 'rgba(150,184,218,.1)'; g.fillRect(cx + gap / 2 + q * cw, cy + gap / 2, cw - (parts > 1 && cell > 7 ? .6 : 0), cell - gap); });
    });
    if (f.name) { const z = size() * 1.05, y = f.down ? low + rows(f.bytes.length) * cell + 17 * k : low + 17 * k; text(f.name, x, y, z, PAPER, 'left'); if (f.sub) { pad.font(700, z); const w = g.measureText(f.name).width, [t, s] = pad.fit(f.sub, null, f.cols * cell - w - 8 * k + 20 * k, size(), 500); if (t) text(t, x + w + 8 * k, y, s, SOFT, 'left', 500); } }
  }

  /* ---------- the cards of a server: the model fills them from the left ---------- */
  function cards(c) {
    const { g, X, Y, U, V, pad } = api, k = pad.k, gb = run('gb', c.gb, 1300, 'glide', { first: 0 }), h = V(c.h), w = U(c.w), y = Y(c.y);
    for (let i = 0; i < c.n; i++) {
      const x = X(c.x + i * (c.w + c.gap)), fill = clamp((gb - i * c.room) / c.room, 0, 1), used = c.gb > i * c.room, a = used || i === 0 ? 1 : .35, foot = 7 * k; g.globalAlpha = a; g.fillStyle = 'rgba(3,7,11,.45)'; g.beginPath(); g.roundRect(x + 3 * k, y + 5 * k, w, h, 7 * k); g.fill(); g.fillStyle = '#1B2836'; g.beginPath(); g.roundRect(x, y, w, h, 7 * k); g.fill(); g.lineWidth = 1.2; g.strokeStyle = 'rgba(160,190,222,.4)'; g.stroke();
      g.fillStyle = '#8A7A45'; for (let q = 0; q < 9; q++) g.fillRect(x + w * (.18 + q * .072), y + h, w * .045, foot); const p = 9 * k, ix = x + p, iy = y + p, iw = w - 2 * p, ih = h - 2 * p; g.fillStyle = 'rgba(5,10,16,.75)'; g.beginPath(); g.roundRect(ix, iy, iw, ih, 4 * k); g.fill();
      if (fill > 0) { const f = g.createLinearGradient(0, iy + ih * (1 - fill), 0, iy + ih); f.addColorStop(0, T(B, .92)); f.addColorStop(1, T(B, .55)); g.fillStyle = f; g.fillRect(ix, iy + ih * (1 - fill), iw, ih * fill); g.fillStyle = 'rgba(9,17,26,.28)'; for (let q = 1; q < 8; q++) g.fillRect(ix, iy + (ih * q) / 8, iw, 1); }
      g.globalAlpha = 1; text(c.name[pad.narrow ? 1 : 0], x + w / 2, y - 8 * k, size(), used || i === 0 ? SOFT : 'rgba(180,190,200,.45)', 'center', 600);
    }
    if (c.say) text(c.say.replace('#', gb < 100 ? String(Math.round(gb)) : String(Math.round(gb / 10) * 10)), X(c.x + (c.n * (c.w + c.gap) - c.gap) / 2), y + h + V(c.sayAt ?? .75), size() * 1.45, PAPER);
  }

  /* ---------- a sheet of paper on which a model writes. n: how many letters are there ---------- */
  function paper(p) {
    const { g, X, Y, U, V, pad } = api, k = pad.k, x = X(p.x), y = Y(p.y), w = U(p.w), h = V(p.h), z = clamp(size() * 1.22, 12, 21), n = p.live ? p.n : run(`n${p.k}`, p.n, p.ms ?? 2200, 'line', { first: 0 }), all = p.start + p.text; g.fillStyle = 'rgba(3,7,11,.45)'; g.beginPath(); g.roundRect(x + 3 * k, y + 5 * k, w, h, 5 * k); g.fill(); g.fillStyle = p.bad ? '#F1DAD3' : '#E6EBEF'; g.beginPath(); g.roundRect(x, y, w, h, 5 * k); g.fill();
    text(p.name, x + 2, y - 9 * k, size(), p.bad ? '#FFB4A6' : PAPER, 'left'); pad.font(600, z); g.textAlign = 'left'; const inner = w - 26 * k, lines = [], words = all.split(/(?<=\s)/); let line = '', i = 0; const wide = (t) => g.measureText(t).width; for (const t of words) { if (line && wide((line + t).trimEnd()) > inner) { lines.push([line, i]); i += line.length; line = ''; } if (wide(t.trimEnd()) > inner) { let part = ''; for (const c of t) { if (wide(part + c) > inner) { lines.push([part, i]); i += part.length; part = ''; } part += c; } line = part; } else line += t; } lines.push([line, i]);
    const lh = z * 1.42, most = Math.max(1, Math.floor((h - 18 * k) / lh)); lines.slice(0, most).forEach(([t, from], r) => { const ty = y + 13 * k + z * .8 + r * lh, own = clamp(p.start.length - from, 0, t.length), cut = clamp(Math.floor(p.start.length + n) - from, 0, t.length); if (own) { g.fillStyle = '#5F6E7C'; g.fillText(t.slice(0, Math.min(own, cut)), x + 13 * k, ty); } if (cut > own) { const dx = own ? wide(t.slice(0, own)) : 0; g.fillStyle = p.bad ? '#7A1F10' : INK; g.fillText(t.slice(own, cut), x + 13 * k + dx, ty); } if (cut < t.length && cut >= 0 && (cut > 0 || r === 0)) { g.fillStyle = rgba(GOLD); g.fillRect(x + 13 * k + wide(t.slice(0, cut)) + 1, ty - z * .8, 2.4 * k, z); } });
  }

  const under = (a) => { api = a; const { art } = a.view; if (!art) return; if (art.field) field(art.field); if (art.wall) wall(art.wall); if (art.cards) cards(art.cards); for (const p of art.paper || []) paper(p); soft.cold = false; if (soft.size > 500) for (const [k, t] of soft) if (a.pad.time - t.seen > 3) soft.delete(k); };
  const stage = createStage(canvas, { ...o, under }), set = stage.set; soft.cold = true;
  /* a jump to another step: nothing runs, everything is there */
  stage.set = (view, how = {}) => { if (how.instant) { soft.clear(); soft.cold = true; } set(view, how); }; return stage;
}
