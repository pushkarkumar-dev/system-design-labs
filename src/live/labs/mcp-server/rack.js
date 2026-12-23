/* What only this lab draws: the glass tube with its capsules, the stamp on a question, the GPUs with fans that turn while they
   compute, the jobs with their hours, and the app in which a person reads and answers. picture.js says where. */
import { createStage } from '../../board.js';
import { BLOOD, EASE, INK, MONO, FONT, PAPER, PINK, SET, SHADE, SOFT, YELLOW, clamp, lerp, rgba } from '../../ink.js';

const SEAL = SET[3], JOB = [SET[0], SET[1]];
const SKIN = { call: ['#CFE3FF', INK], answer: [PAPER, INK], news: ['#24313E', '#E3E8EC'], bad: [PINK, BLOOD], ask: ['#E9DCFF', INK], print: ['#FFE3B0', INK], no: [PAPER, INK] };

export function createRack(canvas, o) {
  let jump = true;                                        // this picture is simply there, nothing flies
  const age = (a, t) => { if (t.t0 === undefined) t.t0 = a.pad.calm || jump ? -1e3 : a.pad.time; return (a.pad.time - t.t0) * 1000; };
  const alpha = (t) => t.now.a;
  const round = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  const box = (g, x, y, w, h, r, fill, line, lw = 1) => { round(g, x, y, w, h, r); if (fill) { g.fillStyle = fill; g.fill(); } if (line) { g.strokeStyle = line; g.lineWidth = lw; g.stroke(); } };
  const size = (a, f = 1) => clamp(a.fs * f, 10.5, 30);
  const wrap = (g, text, room) => { const out = ['']; for (const w of String(text).split(' ')) { const next = out.at(-1) ? out.at(-1) + ' ' + w : w; if (g.measureText(next).width > room && out.at(-1)) out.push(w); else out[out.length - 1] = next; } return out; };
  const bez = (p, t) => { const u = 1 - t; return [u * u * p[0][0] + 2 * u * t * p[1][0] + t * t * p[2][0], u * u * p[0][1] + 2 * u * t * p[1][1] + t * t * p[2][1]]; };
  /* a wax seal: the stamp of the server */
  function seal(a, x, y, r) {
    const { g } = a; g.fillStyle = rgba(SEAL); g.beginPath(); for (let i = 0; i <= 16; i++) { const q = i / 16 * Math.PI * 2, d = i % 2 ? r : r * .82; g[i ? 'lineTo' : 'moveTo'](x + Math.cos(q) * d, y + Math.sin(q) * d); } g.fill(); g.strokeStyle = 'rgba(21,32,43,.75)'; g.lineWidth = Math.max(1, r * .16); g.beginPath(); g.arc(x, y, r * .45, 0, 7); g.stroke(); g.beginPath(); g.moveTo(x - r * .24, y); g.lineTo(x - r * .04, y + r * .2); g.lineTo(x + r * .26, y - r * .2); g.stroke();
  }

  /* ---------- the room of the server ---------- */
  function room(a, t) {
    const { g } = a, r = a.where(t.key), k = a.pad.k; box(g, r.x, r.y, r.w, r.h, 10 * k, t.it.room.dim ? 'rgba(2,5,9,.72)' : 'rgba(7,13,20,.62)', 'rgba(140,180,220,.28)', 1.3);
    a.words('8 GPUs', r.x + 9 * k, r.y + size(a) * 1.15, 700, size(a), t.it.room.dim ? SOFT : PAPER);
  }
  function gpu(a, t) {
    const { g, pad } = a, r = a.where(t.key), k = pad.k, it = t.it.gpu, busy = it.job !== null && it.job !== undefined, C = busy ? JOB[it.job] : [120, 140, 162], d = it.dim ? .45 : 1;
    const speed = it.test ? 15 : busy && !it.dim ? 6 : 0; t.turn = (t.turn ?? t.seed * 3) + (pad.calm ? 0 : speed * Math.max(0, Math.min(.05, pad.time - (t.seen ?? pad.time)))); t.seen = pad.time;
    g.globalAlpha = alpha(t) * d; box(g, r.x, r.y, r.w, r.h, 4 * k, '#1B2A39', it.test ? YELLOW : 'rgba(150,184,218,.35)', it.test ? Math.max(2, 2.4 * k) : 1);
    g.fillStyle = rgba(C, busy ? .9 : .3); g.fillRect(r.x + 3 * k, r.y + 3 * k, r.w - 6 * k, Math.max(2, 3 * k));
    const cx = r.x + r.w / 2, cy = r.y + r.h * .48, R = Math.min(r.w, r.h) * .34; g.fillStyle = '#0D1620'; g.beginPath(); g.arc(cx, cy, R * 1.14, 0, 7); g.fill();
    g.fillStyle = rgba(it.test ? [255, 214, 100] : C, busy || it.test ? .92 : .42); for (let i = 0; i < 5; i++) { const q = t.turn + i * Math.PI * 2 / 5; g.beginPath(); g.moveTo(cx, cy); g.quadraticCurveTo(cx + Math.cos(q) * R, cy + Math.sin(q) * R, cx + Math.cos(q + .75) * R * .95, cy + Math.sin(q + .75) * R * .95); g.closePath(); g.fill(); }
    g.fillStyle = PAPER; g.beginPath(); g.arc(cx, cy, R * .18, 0, 7); g.fill();
    if (it.ok) pad.check(r.x + r.w / 2, r.y + r.h - 8 * k, clamp(6.5 * k, 5, 11), '#96E2AA');
    g.globalAlpha = 1;
  }
  function job(a, t) {
    const { g, pad } = a, r = a.where(t.key), k = pad.k, it = t.it.job, old = age(a, t); if (!it.gone) t.went = 0; const gone = it.gone && old >= it.wait, z = size(a), head = it.title ? z * 1.25 : 0;
    if (gone && !t.went) { t.went = 1; if (!jump && !pad.calm) { pad.shatter(r.x, r.y, r.w, r.h, r.y + r.h + 24 * k); pad.jolt(.7); } }
    g.globalAlpha = alpha(t) * (it.dim ? .55 : 1); if (it.title) a.words(it.title, r.x, r.y + z, 600, z, SOFT);
    const y = r.y + head, h = r.h - head; box(g, r.x, y, r.w, h, 5 * k, gone ? 'rgba(81,21,10,.42)' : '#1B2A39', gone ? 'rgba(255,122,102,.8)' : rgba(JOB[it.hue], .55));
    const two = !it.small && h > z * 2.9, line = two ? y + z * 1.35 : y + h / 2 + z * .1;
    const low = two && pad.narrow, room = r.w - 16 * k - (two && !pad.narrow ? z * 4.2 : two ? 0 : z * 3), [name, zn] = pad.fit(it.name, null, room, z, 700);
    if (name) a.words(name, r.x + 8 * k, line, 700, zn, gone ? '#F3D6CF' : PAPER);
    if (two) a.words(gone ? 'stopped' : `run ${it.run}`, r.x + 8 * k, line + z * 1.25, 500, z, gone ? '#F3D6CF' : SOFT);
    a.words(`${gone ? 0 : it.hours} h`, r.x + r.w - 8 * k, low ? line + z * 1.3 : two ? y + z * 1.75 : line, 800, two ? size(a, low ? 1.2 : 1.55) : z, gone ? '#FF9A8A' : PAPER, 'right');
    g.fillStyle = 'rgba(150,184,218,.18)'; g.fillRect(r.x + 8 * k, y + h - 7 * k, r.w - 16 * k, 3 * k); if (!gone) { g.fillStyle = rgba(JOB[it.hue]); g.fillRect(r.x + 8 * k, y + h - 7 * k, (r.w - 16 * k) * Math.max(.03, Math.min(1, it.hours / 214)), 3 * k); }
    g.globalAlpha = 1;
  }

  /* ---------- the programs and the way to them ---------- */
  function chip(a, t) {
    const { g } = a, r = a.where(t.key), k = a.pad.k, it = t.it.chip, z = size(a); g.globalAlpha = alpha(t) * (it.off ? .45 : 1);
    box(g, r.x, r.y, r.w, r.h, 6 * k, it.hot ? '#2E4358' : '#223446', it.hot ? YELLOW : 'rgba(150,184,218,.55)', it.hot ? Math.max(2, 2.4 * k) : 1.2);
    if (it.door) { g.fillStyle = it.refused ? rgba([255, 122, 102]) : 'rgba(150,184,218,.8)'; g.fillRect(r.x - 3 * k, r.y + 4 * k, 5 * k, r.h - 8 * k); }
    const [name, z1] = a.pad.fit(it.name, it.short, r.w - 8 * k, z, 700); if (name) a.words(name, r.x + r.w / 2 + 2 * k, r.y + (it.sub ? r.h * .42 : r.h / 2 + z1 * .36), 700, z1, PAPER, 'center');
    if (it.sub) { const [s, z2] = a.pad.fit(it.sub, null, r.w - 6 * k, z, 600); if (s) a.words(s, r.x + r.w / 2 + 2 * k, r.y + r.h * .82, 600, z2, it.refused ? '#FF9A8A' : SOFT, 'center'); }
    g.globalAlpha = 1;
  }
  function tube(a, t) {
    const { g, pad } = a, r = a.where(t.key), k = pad.k; g.globalAlpha = alpha(t);
    const f = g.createLinearGradient(0, r.y, 0, r.y + r.h); f.addColorStop(0, 'rgba(190,224,255,.26)'); f.addColorStop(.22, 'rgba(190,224,255,.07)'); f.addColorStop(.8, 'rgba(190,224,255,.05)'); f.addColorStop(1, 'rgba(190,224,255,.18)');
    box(g, r.x, r.y, r.w, r.h, r.h / 2, f, 'rgba(200,228,255,.55)', 1.4);
    g.strokeStyle = 'rgba(232,244,255,.5)'; g.lineWidth = 2 * k; g.beginPath(); g.moveTo(r.x + r.h * .5, r.y + 4 * k); g.lineTo(r.x + r.w - r.h * .5, r.y + 4 * k); g.stroke();
    for (const x of [r.x + 2 * k, r.x + r.w - 9 * k]) box(g, x, r.y - 3 * k, 7 * k, r.h + 6 * k, 2 * k, '#6E8294', null);
    if (t.it.tube.label) a.words(t.it.tube.label, r.x + r.w / 2, r.y - 8 * k, 600, size(a), SOFT, 'center'); g.globalAlpha = 1;
  }
  function way(a, t) {
    const { g, pad } = a, it = t.it.way, p = it.pts.map(([x, y]) => [a.X(x), a.Y(y)]), k = pad.k; g.globalAlpha = alpha(t);
    const line = () => { g.beginPath(); g.moveTo(...p[0]); g.quadraticCurveTo(...p[1], ...p[2]); };
    line(); g.lineCap = 'round';
    if (it.open) { g.strokeStyle = 'rgba(5,10,15,.9)'; g.lineWidth = 9 * k; g.stroke(); g.strokeStyle = '#4C7BA8'; g.lineWidth = 4.5 * k; g.stroke(); pad.current(line, .9, 2.4 * k); }
    else { g.strokeStyle = it.cut ? 'rgba(255,122,102,.8)' : it.rest ? 'rgba(140,180,220,.25)' : 'rgba(170,205,240,.55)'; g.lineWidth = 1.6 * k; g.setLineDash([6 * k, 6 * k]); g.stroke(); g.setLineDash([]); }
    if (it.cut) { const m = bez(p, .28); pad.cross(m[0], m[1], 9 * k); }
    if (it.silent) { const m = bez(p, .5); a.words(it.silent, m[0], m[1] - 8 * k, 600, size(a), SOFT, 'center'); }
    g.lineCap = 'butt'; g.globalAlpha = 1;
  }

  /* ---------- a message: a capsule in the tube, a letter on a line ---------- */
  function msg(a, t) {
    const { g, pad } = a, it = t.it.msg, k = pad.k, old = age(a, t); let q = it.p;
    if (q === undefined) { if (old < (it.wait || 0)) return; q = EASE.glide(clamp((old - (it.wait || 0)) / (it.ms || 600), 0, 1)); }
    q *= it.end ?? 1; const [ux, uy] = bez(it.pts, q), z = size(a), stamp = it.stamp ? z * .7 : 0;
    pad.font(700, z, it.mono ? MONO : FONT); const w = g.measureText(it.text).width + z * 1.3 + stamp * 1.6, h = z * 1.75, x = clamp(a.X(ux) - w / 2, 2, pad.W - w - 2), y = a.Y(uy) - h / 2;
    const [back, ink] = SKIN[it.kind] || SKIN.call; g.globalAlpha = alpha(t); box(g, x + 2 * k, y + 3 * k, w, h, h / 2, 'rgba(3,7,11,.5)', null); box(g, x, y, w, h, it.kind === 'ask' ? 4 * k : h / 2, back, it.now ? YELLOW : 'rgba(21,32,43,.7)', it.now ? Math.max(2, 2.4 * k) : 1);
    pad.font(700, z, it.mono ? MONO : FONT); g.textAlign = 'center'; g.fillStyle = ink; g.fillText(it.text, x + (w - stamp * 1.6) / 2, y + h / 2 + z * .36);
    if (stamp) seal(a, x + w - stamp * 1.25, y + h / 2, stamp);
    g.globalAlpha = 1;
  }

  /* ---------- the app: who reads it, what is said, the question, the progress ---------- */
  function app(a, t) {
    const { g } = a, r = a.where(t.key), k = a.pad.k, it = t.it.app, z = size(a); g.globalAlpha = alpha(t);
    box(g, r.x, r.y, r.w, r.h, 9 * k, 'rgba(19,30,42,.94)', 'rgba(150,184,218,.45)', 1.3);
    const top = z * 1.75; g.fillStyle = '#263A4D'; g.beginPath(); g.roundRect(r.x, r.y, r.w, top, [9 * k, 9 * k, 0, 0]); g.fill();
    for (let i = 0; i < 3; i++) { g.fillStyle = 'rgba(190,208,226,.55)'; g.beginPath(); g.arc(r.x + (10 + i * 9) * k, r.y + top / 2, 2.6 * k, 0, 7); g.fill(); }
    a.words(`${it.who}'s app`, r.x + r.w - 9 * k, r.y + top / 2 + z * .36, 700, z, it.away ? SOFT : PAPER, 'right');
    g.globalAlpha = 1;
  }
  function talk(a, t) {
    const { g, pad } = a, r = a.where(t.key), k = pad.k, it = t.it.talk, z = size(a), top = z * 1.75 + 6 * k; if (alpha(t) < .01) return; const seen = t.first || (t.first = new Map());
    const rows = []; for (let i = 0; i < it.lines.length; i++) {
      const l = it.lines[i], id = `${it.round}/${i}/${l.text}`; if (!seen.has(id)) seen.set(id, pad.calm || jump ? -1e3 : pad.time); if ((pad.time - seen.get(id)) * 1000 < (l.wait || 0)) continue;
      pad.font(l.kind === 'said' ? 700 : 600, z, l.kind === 'model' ? MONO : FONT); const words = wrap(g, l.text, r.w - 26 * k); rows.push({ l, words, h: words.length * z * 1.24 + 9 * k, w: Math.max(...words.map((w) => g.measureText(w).width)) + 12 * k });
    }
    const bottom = r.y + r.h - a.V(it.room) - 4 * k; let total = rows.reduce((n, q) => n + q.h + 5 * k, 0); while (rows.length > 1 && r.y + top + total > bottom) total -= rows.shift().h + 5 * k;
    let y = r.y + top; g.globalAlpha = alpha(t); for (const { l, words, h, w } of rows) {
      const mine = l.kind === 'said', x = mine ? r.x + r.w - w - 8 * k : r.x + 8 * k; const [back, ink] = l.kind === 'said' ? [PAPER, INK] : l.kind === 'model' ? ['#CFE3FF', INK] : l.kind === 'bad' ? [PINK, BLOOD] : l.kind === 'note' ? [null, SOFT] : ['#2E4358', PAPER];
      if (back) box(g, x, y, w, h, 6 * k, back, null); pad.font(l.kind === 'said' ? 700 : 600, z, l.kind === 'model' ? MONO : FONT); g.textAlign = 'left'; g.fillStyle = ink; words.forEach((s, i) => g.fillText(s, x + 6 * k, y + 4 * k + z * (.95 + i * 1.24))); y += h + 5 * k;
    }
    g.globalAlpha = 1;
  }
  function card(a, t) {
    const { g, pad } = a, r = a.where(t.key), k = pad.k, it = t.it.card, z = size(a), old = age(a, t); if (old < (it.wait || 0)) return; const q = pad.calm || jump ? 1 : EASE.out(clamp((old - (it.wait || 0)) / 260, 0, 1));
    g.globalAlpha = alpha(t) * q; const y = r.y + (1 - q) * 14 * k; box(g, r.x, y, r.w, r.h, 8 * k, '#F1ECFA', YELLOW, Math.max(2, 2.6 * k));
    seal(a, r.x + 15 * k, y + 15 * k, z * .72); pad.font(700, z); g.textAlign = 'left'; g.fillStyle = INK; g.fillText(g.measureText('The server asks').width < r.w - 22 * k - z * 1.1 ? 'The server asks' : 'It asks', r.x + 16 * k + z * 1.1, y + 15 * k + z * .36);
    pad.font(600, z); wrap(g, it.text, r.w - 16 * k).forEach((s, i) => g.fillText(s, r.x + 8 * k, y + 30 * k + z * (1.05 + i * 1.24)));
    const bh = Math.max(z * 1.9, 22), by = y + r.h - bh - 7 * k, bw = (r.w - 22 * k) / 2;
    for (const [i, word, what] of [[0, 'No', 'no'], [1, 'Yes', 'yes']]) {
      const x = r.x + 8 * k + i * (bw + 6 * k), on = it.answer === what; box(g, x, by, bw, bh, 5 * k, on ? INK : pad.hot === what ? '#D9CCF5' : '#FFFFFF', 'rgba(21,32,43,.6)', 1.2); pad.font(800, z); g.textAlign = 'center'; g.fillStyle = on ? PAPER : INK; g.fillText(word, x + bw / 2, by + bh / 2 + z * .36); if (it.press && !it.answer) pad.hit(what, x, by, bw, bh);
    }
    g.globalAlpha = 1;
  }
  function bar(a, t) {
    const { g } = a, r = a.where(t.key), k = a.pad.k, it = t.it.bar, z = size(a), old = age(a, t); if (alpha(t) < .01) return;
    const n = it.times ? it.times.filter((ms) => old >= ms).length : it.n; g.globalAlpha = alpha(t); a.words(`GPU ${n} of 8`, r.x, r.y + z, 700, z, PAPER);
    const w = (r.w - 7 * 3 * k) / 8, y = r.y + z * 1.45; for (let i = 0; i < 8; i++) box(g, r.x + i * (w + 3 * k), y, w, Math.max(7, 10 * k), 2 * k, i < n ? '#96E2AA' : 'rgba(150,184,218,.2)', null); g.globalAlpha = 1;
  }
  function web(a, t) {
    const { g } = a, r = a.where(t.key), k = a.pad.k, it = t.it.web, z = size(a), old = age(a, t), told = old >= (it.wait || 0); g.globalAlpha = alpha(t);
    box(g, r.x, r.y, r.w, r.h, 7 * k, SHADE, 'rgba(150,184,218,.45)', 1.2); a.words('a web page', r.x + 8 * k, r.y + z * 1.2, 700, z, SOFT);
    if (told && it.text) { a.pad.font(700, z); const [s, z2] = a.pad.fit(it.text, null, r.w - 14 * k, z, 700); if (s) a.words(s, r.x + 8 * k, r.y + z * 2.7, 700, z2, it.bad ? '#FF9A8A' : PAPER); }
    g.globalAlpha = 1;
  }
  function note(a, t) {
    const { g } = a, r = a.where(t.key), it = t.it.note, z = size(a, 1.05), old = age(a, t); if (old < (it.wait || 0)) return; g.globalAlpha = alpha(t); a.pad.font(700, z); const lines = wrap(g, it.text, a.U(o.narrowNote || 0) || a.pad.W * (a.pad.narrow ? .34 : .28)); lines.forEach((s, i) => a.words(s, r.x, r.y + i * z * 1.25, 700, z, it.bad ? '#FF9A8A' : PAPER, 'center')); g.globalAlpha = 1;
  }

  const ORDER = [['room', room], ['gpu', gpu], ['job', job], ['way', way], ['tube', tube], ['chip', chip], ['app', app], ['talk', talk], ['bar', bar], ['web', web], ['note', note], ['msg', msg], ['card', card]];
  const stage = createStage(canvas, { ...o, over(a) { const all = a.pad.all('t'); for (const [what, draw] of ORDER) for (const t of all) if (t.it[what] && !(t.gone && (what === 'msg' || what === 'card' || what === 'note'))) draw(a, t); } }), set = stage.set;
  return Object.defineProperty(stage, 'set', { writable: true, configurable: true, value(view, how = {}) { jump = !!how.instant; set(view, how); } });
}
