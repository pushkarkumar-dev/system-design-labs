/* What only this lab draws: real paper. The sheet that goes back and forth, its lines (typed letter by letter, in the colour of
   the one who wrote them), and the strips on the rail: one copy of the whole sheet for every call of the model, as long as it
   has tokens. All of them are trays of the board without a look of their own, so the board moves them. picture.js says where. */
import { createStage } from '../../board.js';
import { BLOOD, EASE, FAIL, FONT, INK, MONO, PAPER, PINK, SET, SHADE, SOFT, YELLOW, blend, clamp, lerp, rgba } from '../../ink.js';

export const WHO = { rules: [176, 188, 200], customer: SET[1], model: SET[0], tool: SET[2], note: [176, 188, 200], error: FAIL };
const SHEET = [237, 240, 243], NIGHT = [11, 19, 28];

/* keys on a small calculator, for the board's machines */
const calc = ({ box, P, poly, lamp, blink, S }) => { box(-19, -24, 0, 38, 48, 9, S.pulse * .4); poly([P(-14, -19, 9), P(14, -19, 9), P(14, -8, 9), P(-14, -8, 9)], lamp(.25 + .6 * Math.max(S.act, S.pulse))); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) box(-14 + i * 10, -4 + j * 9, 9, 7, 6.5, 3, S.act * blink(i * 3 + j, 6) * .9, .4); };
const till = ({ box, P, poly, lamp, S }) => { box(-22, -20, 0, 44, 40, 14, S.pulse * .5); box(-22, -20, 14, 44, 16, 16, S.pulse * .5); poly([P(-16, -4, 27), P(16, -4, 27), P(16, -4, 18), P(-16, -4, 18)], lamp(.25 + .6 * S.act)); for (let i = 0; i < 4; i++) box(-17 + i * 9, 2, 14, 6, 6, 3, .2, .4); };

export function createPaper(canvas, o) {
  let jump = true, boom = 0;                             // jump: this picture is simply there, nothing flies or types
  /* seconds since a thing was first drawn */
  const age = (a, t, name = 't0') => { if (t[name] === undefined) t[name] = a.pad.calm || jump ? -1e3 : a.pad.time; return a.pad.time - t[name]; };
  const alpha = (t) => t.now.a * (1 - .62 * (t.now.dim || 0));
  /* a line that waits for its cause is not there yet, not even as a coloured bar */
  const here = (a, t) => !!t.it.old || age(a, t) * 1000 >= (t.it.wait || 0);

  function sheet(a, t) {
    const { g, pad } = a, r = a.where(t.key), k = pad.k, d = 4 * k, n = Math.max(6, Math.round(r.w / (9 * k))), al = alpha(t); if (al < .01) return;
    /* the paper ends under the last line that is there */
    let low = 0, waits = false; for (const l of pad.all('t')) if (l.it.kind && !l.gone) { if (here(a, l)) { const q = a.where(l.key); low = Math.max(low, q.y + q.h); } else waits = true; }
    if (waits && low) r.h = Math.min(r.h, Math.max(low - r.y + 5 * k, 24 * k));
    const edge = (dx, dy) => { g.beginPath(); g.moveTo(r.x + dx, r.y + dy); g.lineTo(r.x + r.w + dx, r.y + dy); g.lineTo(r.x + r.w + dx, r.y + r.h + dy); for (let i = n - 1; i >= 0; i--) { g.lineTo(r.x + r.w * (i + .5) / n + dx, r.y + r.h + d + dy); g.lineTo(r.x + r.w * i / n + dx, r.y + r.h + dy); } g.closePath(); };
    g.globalAlpha = al; edge(3 * k, 5 * k); g.fillStyle = 'rgba(3,7,11,.5)'; g.fill(); edge(0, 0); g.fillStyle = rgba(SHEET); g.fill(); g.globalAlpha = 1;
  }
  /* as many letters of a text as fit, with three dots when some are missing */
  const cut = (g, text, room) => { const w = g.measureText(text).width; if (w <= room) return text; let n = Math.min(text.length, Math.ceil(text.length * room / w) + 2); while (n > 1 && g.measureText(text.slice(0, n) + '…').width > room) n--; return text.slice(0, n).trimEnd() + '…'; };

  function line(a, t) {
    const { g, pad } = a, it = t.it, r = a.where(t.key), k = pad.k, al = alpha(t), C = WHO[it.who] || WHO.rules, old = age(a, t); if (al < .01 || r.w < 8 || !here(a, t)) return; g.globalAlpha = al;
    /* folded: too thin for letters, but one still sees that something stood there */
    if (r.h < 9.5) { g.fillStyle = rgba(blend(SHEET, C, .55)); g.fillRect(r.x + 9 * k, r.y + r.h * .2, Math.max(4, (r.w - 18 * k) * Math.min(1, it.long / 84)), Math.max(1.2, r.h * .55)); g.globalAlpha = 1; return; }
    const err = it.kind === 'error' || it.broken, tint = it.kind === 'thought' ? .16 : it.kind === 'ticket' ? .22 : .34, back = blend(SHEET, C, tint); g.fillStyle = rgba(back); g.fillRect(r.x, r.y, r.w, r.h); g.fillStyle = rgba(blend(C, INK_, .12)); g.fillRect(r.x, r.y, 4 * k, r.h);
    if (t.now.focus > .02) { g.strokeStyle = rgba([255, 198, 40], t.now.focus); g.lineWidth = clamp(2.4 * k, 2, 4); g.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2); }
    const mono = it.kind === 'words' || it.kind === 'ticket' || it.kind === 'result' || err, z = clamp(Math.min(r.h / (it.rows || 1) * .62, 13 * k), 10.5, 24), left = r.x + 11 * k, room = r.w - 18 * k, H = r.h / (it.rows || 1), base = r.y + H / 2 + z * .36, ink = err ? BLOOD : INK;
    const text = pad.narrow && it.short ? it.short : it.text, ms = it.ms ?? 14, q = it.old ? 1 : clamp((old - (it.wait || 0) / 1000) * 1000 / Math.max(120, text.length * ms), 0, 1), n = Math.ceil(text.length * q); let x = left;
    if (it.kind === 'ticket') {
      /* a ticket: a strip with two bites, the tool on the left, the arguments on the right */
      pad.font(700, z, MONO); const cw = g.measureText('m').width, name = it.tool, tw = name.length * cw, h = Math.min(H * .84, z * 1.75), y = r.y + (H - h) / 2, w = Math.min(room, (text.length + (it.broken ? 2.4 : 1.4)) * cw + 12 * k), bite = h * .17; g.save(); g.beginPath(); g.roundRect(left - 4 * k, y, w, h, 3 * k); g.fillStyle = rgba(err ? PINKISH : blend(SHEET, C, .78)); g.fill(); g.globalCompositeOperation = 'source-over'; g.fillStyle = rgba(back); for (const e of [left - 4 * k, left - 4 * k + w]) { g.beginPath(); g.arc(e, y + h / 2, bite, 0, 7); g.fill(); } g.restore();
      if (q >= 1) { g.strokeStyle = 'rgba(21,32,43,.45)'; g.lineWidth = 1; g.setLineDash([2.5, 2.5]); g.beginPath(); const dx = left + 4 * k + tw + cw * .5; g.moveTo(dx, y + 2); g.lineTo(dx, y + h - 2); g.stroke(); g.setLineDash([]); } x = left + 4 * k;
    }
    pad.font(it.kind === 'thought' ? 500 : mono ? 600 : 700, z, mono ? MONO : FONT); g.textAlign = 'left';
    /* the stencil of v0: the letters that have to stand there, one after the other */
    if (it.mark) { const cw = g.measureText('m').width, m = it.mark, step = clamp(age(a, t, 't1') / .55, 0, 1) * m.n, stopAt = m.bad ?? 1e9; for (let i = 0; i < Math.min(m.n, Math.ceil(step)); i++) { if (i > stopAt) break; g.fillStyle = i === stopAt ? rgba(FAIL) : YELLOW; g.fillRect(x + i * cw, base - z * .92, cw + .4, z * 1.2); } } else t.t1 = undefined;
    let side = 0; if (it.big) { pad.font(700, z, FONT); side = g.measureText(it.big).width + 14 * k; pad.font(mono ? 600 : 700, z, mono ? MONO : FONT); }
    const words = it.rows > 1 ? folded(g, text.slice(0, n), room, it.rows) : [cut(g, text.slice(0, n), room - side)]; g.fillStyle = it.kind === 'thought' ? 'rgba(21,32,43,.62)' : ink; words.forEach((w, i) => g.fillText(w, x, base + i * H * .94));
    if (it.rest && q >= 1 && words[0] === text) { const at = x + g.measureText(text + '  ').width, room2 = left + room - at - side; if (room2 > 30) { pad.font(500, z * .94 < 10.5 ? 10.5 : z * .94, MONO); g.fillStyle = 'rgba(21,32,43,.5)'; g.fillText(cut(g, it.rest, room2), at, base); } }
    if (it.broken && q >= 1) { pad.font(600, z, MONO); const cw = g.measureText('m').width, bx = x + text.length * cw + 1.5 * k; g.strokeStyle = BLOOD; g.lineWidth = 1.5 * k; g.setLineDash([2.6 * k, 2 * k]); g.strokeRect(bx, base - z * .84, cw * 1.05, z * 1.06); g.setLineDash([]); }
    if (it.big && q >= 1) { pad.font(700, z, FONT); g.textAlign = 'right'; g.fillStyle = INK; g.fillText(it.big, left + room, base); }
    if (it.strike && q >= 1) { const f = EASE.out(clamp((old - (it.wait || 0) / 1000 - text.length * ms / 1000 - .25) / .3, 0, 1)); if (f > 0) { g.strokeStyle = rgba(FAIL); g.lineWidth = 2 * k; g.beginPath(); g.moveTo(x - 4 * k, base - z * .3); g.lineTo(x - 4 * k + (g.measureText(words[0]).width + 8 * k) * f, base - z * .3); g.stroke(); } }
    if (q > 0 && q < 1) { g.fillStyle = INK; const l = words.at(-1); g.fillRect(x + g.measureText(l).width + 1.5, base + (words.length - 1) * H * .94 - z * .8, 1.8 * k, z); } g.globalAlpha = 1;
  }
  const INK_ = [21, 32, 43], PINKISH = [255, 170, 156];
  function folded(g, text, room, rows) { const out = ['']; for (const w of text.split(' ')) { const next = out.at(-1) ? out.at(-1) + ' ' + w : w; if (g.measureText(next).width > room && out.at(-1) && out.length < rows) out.push(w); else out[out.length - 1] = next; } out[out.length - 1] = cut(g, out.at(-1), room); return out; }

  function rail(a, t) {
    const { g, pad } = a, r = a.where(t.key), k = pad.k; if (alpha(t) < .01) return; g.globalAlpha = alpha(t); g.fillStyle = 'rgba(160,186,212,.55)'; g.fillRect(r.x, r.y - 2 * k, r.w, 2.2 * k); g.globalAlpha = 1;
  }
  /* one copy of the sheet. It splits off from the sheet, flies over and hangs down. Then a light reads it from the top, and what the model has seen before turns pale */
  function strip(a, t) {
    const { g, pad } = a, it = t.it.strip, k = pad.k, al = alpha(t); if (al < .01) return; const to = a.where(t.key), old = age(a, t) * 1000 - (it.wait || 0), from = it.from && a.where(it.from), q = from ? EASE.glide(clamp(old / it.fly, 0, 1)) : 1; if (old < 0) return;
    const r = q < 1 ? { x: lerp(from.x, to.x, q), y: lerp(from.y, to.y, q) - Math.sin(Math.PI * q) * 14 * k, w: lerp(from.w, to.w, q), h: lerp(from.h, to.h, q) } : to, all = it.parts.reduce((n, p) => n + p[1], 0) || 1, read = clamp((old - it.fly) / it.read, 0, 1); let y = r.y;
    const see = al * clamp(.2 + q * 2.4, 0, 1); g.globalAlpha = see * .5; g.fillStyle = 'rgb(3,7,11)'; g.fillRect(r.x + 2 * k, r.y + 3 * k, r.w, r.h); g.globalAlpha = see; g.fillStyle = rgba(SHEET); g.fillRect(r.x, r.y, r.w, r.h);
    for (const [who, n] of it.parts) { const h = n / all * r.h; g.fillStyle = rgba(blend(SHEET, WHO[who], who === 'rules' ? .5 : .8)); g.fillRect(r.x, y, r.w, h); if (h > 3 && who !== 'rules') { g.fillStyle = rgba(blend(WHO[who], INK_, .25)); g.fillRect(r.x, y, r.w, Math.min(1.4 * k, h * .3)); } y += h; }
    /* lines of small print, so that it looks like the sheet from far away */
    if (r.w > 12) { g.fillStyle = 'rgba(21,32,43,.2)'; const gap = 4.2 * k; for (let i = 1; i * gap < r.h - 2; i++) g.fillRect(r.x + 3 * k, r.y + i * gap, (r.w - 6 * k) * (.55 + .45 * Math.abs(Math.sin(i * 12.9))), 1.1 * k); }
    const pale = clamp((old - it.fly - it.read) / 380, 0, 1); if (pale > 0 && it.same) { g.fillStyle = rgba(NIGHT, .66 * pale); g.fillRect(r.x, r.y, r.w, r.h * it.same / all); }
    if (q >= 1 && t.now.focus > .02) { g.strokeStyle = rgba([255, 198, 40], t.now.focus); g.lineWidth = 2.2 * k; g.strokeRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2); }
    if (q >= 1 && read > 0 && read < 1) { const ry = r.y + r.h * read; g.save(); g.globalCompositeOperation = 'lighter'; const f = g.createLinearGradient(0, ry - 16 * k, 0, ry); f.addColorStop(0, 'rgba(124,188,255,0)'); f.addColorStop(1, 'rgba(124,188,255,.55)'); g.fillStyle = f; g.fillRect(r.x - 2 * k, Math.max(r.y, ry - 16 * k), r.w + 4 * k, Math.min(16 * k, ry - r.y)); g.restore(); g.fillStyle = '#fff'; g.fillRect(r.x - 3 * k, ry - 1, r.w + 6 * k, 2); }
    if (q >= 1) { g.fillStyle = 'rgba(190,208,226,.9)'; g.fillRect(r.x + r.w / 2 - 2.5 * k, r.y - 5 * k, 5 * k, 8 * k); if (it.text) { let z = clamp(a.fs * .92, 10.5, 15 * k); pad.font(700, z); const w = g.measureText(it.text).width, room = it.room * r.w - 5 * k; if (w > room) z = Math.max(10.4, z * room / w); a.words(it.text, r.x + r.w / 2, r.y - 9 * k, t.now.focus > .5 ? 700 : 600, z, t.now.focus > .5 ? YELLOW : SOFT, 'center'); } } g.globalAlpha = 1;
  }
  function limit(a, t) { const { g, pad } = a, r = a.where(t.key), k = pad.k; if (alpha(t) < .01) return; g.globalAlpha = alpha(t); g.strokeStyle = 'rgba(6,11,17,.8)'; g.lineWidth = 4 * k; g.beginPath(); g.moveTo(r.x, r.y); g.lineTo(r.x + r.w, r.y); g.stroke(); g.strokeStyle = PAPER; g.lineWidth = 1.6 * k; g.setLineDash([7 * k, 5 * k]); g.stroke(); g.setLineDash([]); pad.font(700, a.fs); const w = g.measureText(t.it.limit).width; if (t.it.over) { g.fillStyle = 'rgba(8,16,26,.86)'; g.beginPath(); g.roundRect(r.x + r.w - w - 5 * k, r.y + a.fs * .32, w + 8 * k, a.fs * 1.36, 3 * k); g.fill(); } a.words(t.it.limit, r.x + r.w, r.y + a.fs * 1.32, 700, a.fs, PAPER, 'right'); g.globalAlpha = 1; }
  /* what somebody says at the counter */
  function bubble(a, t) {
    const { g, pad } = a, b = t.it.bubble, r = a.where(t.key), k = pad.k, z = clamp(a.fs * .95, 10.5, 24), dark = b.tone === 'ask', bad = b.tone === 'bad', al = alpha(t); if (al < .01 || age(a, t) * 1000 < (b.wait || 0)) return; pad.font(700, z, b.mono ? MONO : FONT);
    const rows = folded(g, b.text, r.w - 12 * k, 5), w = Math.max(...rows.map((l) => g.measureText(l).width)) + 14 * k, h = rows.length * z * 1.24 + 9 * k, x = b.center ? r.x + (r.w - w) / 2 : r.x, y = r.y + r.h - h, tail = r.x + Math.min(w * .5, r.w * .42); g.globalAlpha = al; g.fillStyle = bad ? PINK : dark ? SHADE : PAPER; g.beginPath(); g.roundRect(x, y, w, h, 6 * k); g.fill(); g.beginPath(); if (!b.plain) g.moveTo(tail - 5 * k, y + h - 1); if (!b.plain) { g.lineTo(tail + 6 * k, y + h - 1); g.lineTo(tail + 2 * k, y + h + 7 * k); g.closePath(); g.fill(); }
    g.fillStyle = bad ? BLOOD : dark ? '#E3E8EC' : INK; g.textAlign = 'left'; rows.forEach((l, i) => g.fillText(l, x + 7 * k, y + 5 * k + z * (.92 + i * 1.24))); g.globalAlpha = 1;
  }

  /* a number on the picture: it counts to its next value when the time of that value has come */
  function num(a, t) {
    const { pad } = a, m = t.it.num, r = a.where(t.key), al = alpha(t), sig = m.steps.join(), last = m.steps.at(-1)[1];
    if (pad.calm || jump || t.shown === undefined) { t.sig = sig; t.shown = last; t.since = -1e3; }
    else if (t.sig !== sig) { t.sig = sig; t.since = pad.time; }
    let to = null; for (const [ms, v] of m.steps) if ((pad.time - t.since) * 1000 >= ms) to = v;
    if (to === 0) t.shown = 0; else if (to !== null) { const f = 1 - Math.exp(-Math.max(0, pad.time - (t.seen ?? pad.time)) * 11); t.shown = Math.abs(to - t.shown) < 2 ? to : t.shown + (to - t.shown) * f; }
    t.seen = pad.time; if (al < .01) return; a.g.globalAlpha = al; a.words(m.say(t.shown), r.x, r.y, 700, clamp(a.fs * m.size, 11, 60 * pad.k), PAPER, m.align); a.g.globalAlpha = 1;
  }

  const stage = createStage(canvas, {
    ...o, kinds: { calc: [34, calc], till: [48, till] },
    under(a) { const all = a.pad.all('t'); for (const t of all) if (t.it.rail) rail(a, t); for (const t of all) if (t.it.sheet) sheet(a, t); for (const t of all) if (t.it.kind) line(a, t); },
    over(a) {
      const all = a.pad.all('t'); for (const t of all) if (t.it.num) num(a, t); for (const t of all) if (t.it.strip) strip(a, t); for (const t of all) if (t.it.limit) limit(a, t); for (const t of all) if (t.it.bubble) bubble(a, t);
      /* the program falls apart: everything that stood in it */
      const v = a.view; if (v.boom && v.boom !== boom && !jump) for (const key of v.boomAt) { const r = a.where(key); if (r) a.pad.shatter(r.x, r.y, r.w, r.h, r.y + r.h + 30 * a.pad.k); } boom = v.boom;
    },
  }), set = stage.set;
  return Object.defineProperty(stage, 'set', { writable: true, configurable: true, value(view, how = {}) { jump = !!how.instant; set(view, how); } });
}
