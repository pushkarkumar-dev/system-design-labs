/* What is drawn for this lab alone: the look from above that falls down a column, the punched cards of the filters, the
   gravestones, and the crowd that waits. Everything else is board.js.

     look   { x, w, to, ms, tone, passed: [[y, what it says there]], id }     falls from the top down to `to`
     scan   { to, ms, hits: [i, …], id }                                      v0: the light that reads the log line by line
     count  { text, value }                                                   a big number at the top right. It runs along with the look or the scan
     big    { filter, places, from: [x, y] or null }                          one card, large enough to see its holes
     crowd  [{ x, y, kind: 'ask' | 'put' | 'del', state: 'wait' | 'now' | 'ok' | 'gone', up 0..1 }]
     letters { x0, w, y, on: { b: 0..1 } }                                    the alphabet above the columns, each letter can be pressed */
import { createStage as board } from '../../board.js';
import { BLOOD, FAIL, INK, PAPER, PINK, SHADE, SOFT, YELLOW, clamp, lerp, rgba } from '../../ink.js';

export function createStage(canvas, o) {
  let jump = true, moving = false, pad = null; const tw = new Map();
  /* a number of our own that runs to its goal. The clock is the pad's, so with less motion it jumps */
  const ease = { line: (t) => t, fall: (t) => t * t * (1.6 - .6 * t), out: (t) => 1 - (1 - t) ** 3 };
  function run(key, to, ms, how = 'line', from = 0) {
    let q = tw.get(key); const at = () => lerp(q.a, q.b, ease[q.how](clamp((pad.time - q.t) / q.ms * 1000, 0, 1))); if (!q) tw.set(key, q = { a: from, b: to, t: pad.time, ms, how }); else if (q.b !== to) { const a = at(); Object.assign(q, { a, b: to, t: pad.time, ms, how }); }
    if (jump || pad.calm) q.a = q.b; q.used = true; if (q.a !== q.b && pad.time - q.t < q.ms / 1000) moving = true; return at();
  }

  /* the disk is a floor of stone, memory hangs above it in the air */
  function under(api) {
    pad = api.pad; const v = api.view, { g } = api, k = pad.k; if (v.floor === undefined) return; const y = api.Y(v.floor); g.fillStyle = 'rgba(150,184,218,.055)'; g.fillRect(0, y, pad.W, pad.H - y); g.fillStyle = 'rgba(160,190,220,.28)'; g.fillRect(0, y, pad.W, 1.2 * k);
    if (v.guide) { const { x0, w, n, top, end } = v.guide; g.fillStyle = 'rgba(160,190,220,.075)'; for (let i = 0; i <= n; i++) g.fillRect(api.X(x0 + i * w), api.Y(top), 1, api.V(end - top)); }
  }

  function grave(api, q) {
    const r = api.where(q.key), { g } = api; if (!r || q.now.a < .02 || r.w < 3) return; const { w, h } = r, a = q.now.a * (1 - .5 * (q.now.dim || 0)); g.save(); g.globalAlpha = a; const cx = r.x + w * .47, gw = Math.min(w * .62, h * .8), top = r.y + h * .16, foot = r.y + h * .94;
    if (gw > 9) { g.beginPath(); g.moveTo(cx - gw / 2, foot); g.lineTo(cx - gw / 2, top + gw / 2); g.arc(cx, top + gw / 2, gw / 2, Math.PI, 0); g.lineTo(cx + gw / 2, foot); g.closePath(); const f = g.createLinearGradient(0, top, 0, foot); f.addColorStop(0, '#DCE3EA'); f.addColorStop(1, '#97A5B3'); g.fillStyle = f; g.fill(); g.strokeStyle = 'rgba(8,14,20,.8)'; g.lineWidth = 1.2; g.stroke(); }
    const c = gw > 9 ? '#2A3642' : '#EFF3F6', s = Math.min(gw * .5, h * .5), cy = gw > 9 ? top + gw * .62 : r.y + h / 2, t = clamp(s * .3, 1.4, 5); g.fillStyle = c; g.fillRect(cx - t / 2, cy - s * .5, t, s * 1.05); g.fillRect(cx - s * .36, cy - s * .24, s * .72, t); g.restore();
  }

  /* on a phone the columns are narrow: the number of a brick goes to its edges */
  function number(api, q) {
    const r = api.where(q.key), { g } = api; if (!r || q.now.a < .05 || r.w < 12 || r.h < 12) return; const z = clamp(r.h * .5, 10.5, 12.5), hard = q.now.solid > .5, x = r.x + r.w * .45, y = r.y + r.h * .55 + z * .36; g.save(); g.globalAlpha = q.now.a * (1 - .5 * (q.now.dim || 0)); pad.font(700, z); g.textAlign = 'center'; if (!hard) { g.lineWidth = z * .17; g.lineJoin = 'round'; g.strokeStyle = 'rgba(6,11,17,.7)'; g.strokeText(q.it.figure, x, y); } g.fillStyle = hard ? INK : '#fff'; g.fillText(q.it.figure, x, y); g.restore();
  }

  /* a filter as a card: a light dot is a hole, a dark one was never punched */
  function card(api, t) {
    const f = t.it.card, { g } = api, x = api.X(t.now.x + t.now.w) + 9 * pad.k, w = Math.min(api.U(1.06), pad.W - x - 3), h = api.V(t.now.h), y = api.Y(t.now.y), a = t.now.a; if (a < .02 || h < 4) return; g.save(); g.globalAlpha = a;
    const said = api.view.said?.[t.key], cols = 10, rows = Math.max(1, Math.min(4, Math.ceil(f.size / 10), Math.floor(h / 4))), pw = w * .94, ph = Math.min(h, pw * .62), py = y + (h - ph) / 2; g.fillStyle = said === 'no' ? '#1B2733' : '#2B3A48'; g.beginPath(); g.roundRect(x, py, pw, ph, 3 * pad.k); g.fill(); g.strokeStyle = said === 'maybe' ? PAPER : 'rgba(160,190,220,.4)'; g.lineWidth = said === 'maybe' ? 1.8 : 1; g.stroke();
    const cw = pw * .9 / cols, ch = ph * .8 / rows; for (let i = 0; i < cols * rows; i++) { const on = f.bits[Math.floor(i * f.size / (cols * rows))], px = x + pw * .05 + (i % cols + .5) * cw, qy = py + ph * .1 + (Math.floor(i / cols) + .5) * ch; g.fillStyle = on ? 'rgba(214,234,255,.95)' : 'rgba(8,14,20,.75)'; g.beginPath(); g.arc(px, qy, Math.max(.7, Math.min(cw, ch) * .33), 0, 7); g.fill(); } g.restore();
  }
  /* the same card, large: 40 places in two lines, and the seven lights of a name */
  function big(api) {
    const { g } = api, b = api.view.big, f = b.filter, x = api.X(b.at[0]), y = api.Y(b.at[1]), w = api.U(b.size[0]), h = api.V(b.size[1]), n = f.size, cols = n / 2, cw = w * .97 / cols, ch = h * .86 / 2, place = (i) => [x + w * .015 + (i % cols + .5) * cw, y + h * .07 + (Math.floor(i / cols) + .5) * ch], r = Math.min(cw, ch) * .34;
    g.save(); g.fillStyle = '#2B3A48'; g.beginPath(); g.roundRect(x, y, w, h, 7 * pad.k); g.fill(); g.strokeStyle = 'rgba(190,212,234,.6)'; g.lineWidth = 1.4; g.stroke(); const asked = new Set(b.places || []);
    for (let i = 0; i < n; i++) { const [px, py] = place(i); g.beginPath(); g.arc(px, py, r, 0, 7); g.fillStyle = f.bits[i] ? 'rgba(214,234,255,.95)' : 'rgba(8,14,20,.8)'; g.fill(); g.lineWidth = 1; g.strokeStyle = 'rgba(8,14,20,.55)'; g.stroke(); }
    if (b.from) { const [fx, fy] = [api.X(b.from[0]), api.Y(b.from[1])], p = run('rays', 1, 700, 'out'); for (const i of asked) { const [px, py] = place(i), ok = f.bits[i], ex = lerp(fx, px, p), ey = lerp(fy, py - r, p); g.strokeStyle = ok ? 'rgba(143,196,255,.6)' : 'rgba(255,198,40,.95)'; g.lineWidth = (ok ? 1.3 : 2.4) * pad.k; g.beginPath(); g.moveTo(fx, fy); g.lineTo(ex, ey); g.stroke(); if (p > .96) { g.strokeStyle = ok ? 'rgba(143,196,255,.95)' : YELLOW; g.lineWidth = 2.2 * pad.k; g.beginPath(); g.arc(px, py, r + 2.5 * pad.k, 0, 7); g.stroke(); if (!ok) pad.cross(px, py, r * 1.05, YELLOW, INK); } } }
    g.restore();
  }

  /* somebody looks down: a light that gets longer until it meets a brick, or the floor */
  function look(api, l) {
    const { g } = api, y0 = api.Y(l.from ?? 1), deep = l.live ? l.to : run('look' + l.id, l.to, l.ms || 700, 'line', l.from ?? 1), y1 = api.Y(deep), x = api.X(l.x), w = Math.max(3, api.U(l.w)), c = l.miss && deep > l.to - .02 ? FAIL : [124, 188, 255];
    g.save(); g.globalAlpha = l.a ?? 1; g.save(); g.globalCompositeOperation = 'lighter'; const f = g.createLinearGradient(x, 0, x + w, 0); f.addColorStop(0, rgba(c, .08)); f.addColorStop(.5, rgba(c, .34)); f.addColorStop(1, rgba(c, .08)); g.fillStyle = f; g.fillRect(x, y0, w, y1 - y0); g.restore(); g.strokeStyle = rgba(c, .85); g.lineWidth = 1.5 * pad.k; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y1); g.lineTo(x + w, y1); g.lineTo(x + w, y0); g.stroke(); pad.light(l.miss ? 'fail' : 'ask', x + w / 2, y1, clamp(w * .4, 6, 20)); g.restore(); return deep;
  }
  /* a merge under way: a light goes from A to Z through the old files, and the new one is complete behind it */
  function sweep(api) { const s = api.view.sweep, { g } = api, x = api.X(s.x), y0 = api.Y(s.y0), y1 = api.Y(s.y1); g.save(); g.globalCompositeOperation = 'lighter'; const f = g.createLinearGradient(x - 46 * pad.k, 0, x + 2, 0); f.addColorStop(0, 'rgba(255,214,102,0)'); f.addColorStop(1, 'rgba(255,214,102,.42)'); g.fillStyle = f; g.fillRect(x - 46 * pad.k, y0, 46 * pad.k, y1 - y0); g.restore(); g.fillStyle = YELLOW; g.fillRect(x - 1, y0 - 3, 2.6, y1 - y0 + 6); }
  function count(api, value) { const c = api.view.count, x = pad.W - 12 * pad.k, y = api.Y(c.y ?? .62), z = clamp(34 * pad.k, 22, 60); api.words(String(value), x, y, 700, z, PAPER, 'right'); api.words(c.text, x, y + Math.max(12, api.fs) * 1.4, 600, Math.max(10.6, api.fs * .96), SOFT, 'right'); }

  /* v0: the light runs along the lines of the log. What belongs to the name it looks for lights up behind it */
  function scan(api) {
    const { scan: s, strip: q } = api.view, { g } = api, i = s.now ?? run('scan' + s.id, s.to, s.ms || 1, 'line', s.from ?? 0), n = Math.min(q.n - 1e-6, Math.max(0, i)), line = Math.floor(n / q.per), x = api.X(q.x0 + (n % q.per) * q.w), y = api.Y(q.top + line * q.step), h = api.V(q.h), w = api.U(q.w);
    g.save(); g.globalAlpha = s.a ?? 1; g.fillStyle = 'rgba(124,188,255,.16)'; for (let l = 0; l <= line; l++) { const left = api.X(q.x0), wide = l < line ? api.U(q.w * q.per) : x - left; g.fillRect(left, api.Y(q.top + l * q.step), wide, h); }
    for (const j of s.hits || []) if (j < i) { const jx = api.X(q.x0 + (j % q.per) * q.w), jy = api.Y(q.top + Math.floor(j / q.per) * q.step), newest = !s.hits.some((m) => m > j && m < i); g.strokeStyle = newest ? YELLOW : 'rgba(236,238,239,.75)'; g.lineWidth = (newest ? 3 : 1.6) * pad.k; g.strokeRect(jx, jy, w - 3 * pad.k, h); }
    if (i < q.n - .01) { g.globalCompositeOperation = 'lighter'; const f = g.createLinearGradient(x - w * .6, 0, x + 3, 0); f.addColorStop(0, 'rgba(124,188,255,0)'); f.addColorStop(1, 'rgba(170,214,255,.6)'); g.fillStyle = f; g.fillRect(x - w * .6, y - 3, w * .6, h + 6); g.globalCompositeOperation = 'source-over'; g.fillStyle = '#EAF4FF'; g.fillRect(x - 1, y - 4, 2.6, h + 8); pad.light('ask', x, y + h / 2, 16 * pad.k); } g.restore(); return Math.round(i);
  }

  /* the crowd above the columns: small people, one light each */
  function crowd(api) {
    const { g } = api, k = (pad.narrow ? .8 : clamp(pad.k, .8, 1.5)) * (pad.narrow ? 1 : api.view.crowdSize || 1); for (const p of api.view.crowd) {
      const x = api.X(p.x), y = api.Y(p.y) - (p.up || 0) * 16 * k, a = p.a ?? 1; if (a < .02) continue; g.save(); g.globalAlpha = a; const c = p.state === 'gone' ? 'rgb(255,122,102)' : p.state === 'ok' ? '#E8F1F8' : p.state === 'now' ? '#BFE0FF' : '#7F9BB6'; g.fillStyle = 'rgba(5,10,15,.55)'; g.beginPath(); g.ellipse(x, y + 1, 5.6 * k, 2 * k, 0, 0, 7); g.fill();
      g.fillStyle = c; g.strokeStyle = 'rgba(5,10,15,.75)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x - 4.6 * k, y); g.quadraticCurveTo(x - 4.2 * k, y - 10 * k, x, y - 10.4 * k); g.quadraticCurveTo(x + 4.2 * k, y - 10 * k, x + 4.6 * k, y); g.closePath(); g.fill(); g.stroke(); g.beginPath(); g.arc(x, y - 13 * k, 3.6 * k, 0, 7); g.fill(); g.stroke();
      if (p.kind !== 'ask' && p.state === 'wait') { g.fillStyle = p.kind === 'del' ? '#97A5B3' : 'rgb(143,196,255)'; g.fillRect(x - 3.2 * k, y - 8 * k, 6.4 * k, 5 * k); g.strokeRect(x - 3.2 * k, y - 8 * k, 6.4 * k, 5 * k); } if (p.state === 'ok') pad.check(x + 4 * k, y - 17 * k, 4.4 * k); if (p.state === 'gone') pad.cross(x + 4 * k, y - 17 * k, 4.4 * k); g.restore();
    }
  }
  function letters(api) {
    const { g } = api, l = api.view.letters, w = api.U(l.w), z = clamp(api.fs, 10.6, 17 * pad.k), y = api.Y(l.y); [...'abcdefghijklmnopqrstuvwxyz'].forEach((c, i) => { const x = api.X(l.x0) + i * w, what = `ask:${c}`, hot = pad.hot === what, on = l.on?.[c]; pad.hit(what, x, y - z * 1.5, w, z * 2); if (hot || on) { g.fillStyle = hot ? PAPER : 'rgba(124,188,255,.35)'; g.beginPath(); g.roundRect(x + 1, y - z * 1.02, w - 2, z * 1.36, 3); g.fill(); } if (hot) { api.pad.font(700, z); g.textAlign = 'center'; g.fillStyle = INK; g.fillText(c.toUpperCase(), x + w / 2, y); } else api.words(c.toUpperCase(), x + w / 2, y, 700, z, l.none?.includes(c) ? '#8D9AA7' : PAPER, 'center'); });
  }

  function over(api) {
    pad = api.pad; const v = api.view; moving = false; for (const q of tw.values()) q.used = false;
    for (const q of pad.all('b')) if (q.it.grave) grave(api, q); else if (q.it.figure) number(api, q); for (const t of pad.all('t')) if (t.it.card) card(api, t);
    let value = v.count?.value; if (v.scan) { const n = scan(api); if (v.count) value = Math.min(n, v.count.value); } if (v.big) big(api);
    for (const l of v.looks || []) look(api, l); if (v.sweep) sweep(api);
    if (v.look) { const deep = look(api, v.look), l = v.look; if (v.count && l.passed) value = l.passed.filter(([y, t, counts]) => counts && y <= deep + .01).length; for (const [y, t, , tone] of l.passed || []) if (t && y <= deep + .01) { const [b, f] = tone === 'plain' ? [PAPER, INK] : tone === 'bad' ? [PINK, BLOOD] : [SHADE, '#E3E8EC']; api.plate(t, Math.min(api.X(13.42), pad.W - 30 * pad.k), api.Y(y), Math.max(10.6, api.fs * .94), b, f); } }
    if (v.crowd) crowd(api); if (v.letters) letters(api); if (v.count) count(api, value); for (const [k, q] of tw) if (!q.used) tw.delete(k); jump = false;
  }
  const s = board(canvas, { ...o, under, over }), out = Object.create(s); out.set = (view, how = {}) => { if (how.instant) jump = true; s.set(view, how); }; Object.defineProperty(out, 'still', { get: () => s.still && !moving }); return out;
}
