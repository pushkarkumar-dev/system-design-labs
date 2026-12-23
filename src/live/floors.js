/* The stage for data that lives on floors: records are bricks that fall, ride down and break.
   Light, colours and people come from the System Design stage (pushkar1005.github.io, system-design/src/live/stage.js
   and machines.js), the idea of tweening one picture into the next from the painter in dsa-assets/run/scene.js.

   One picture is a plain object, a "view". Places are columns (left to right) and levels (0 people, 1 the program,
   2 the system, 3 the disk), so a view does not depend on the size of the window:
   { columns, cam?, cable, power, on: [,1,1,1], floors: [[name, sub] x 4], people, bricks, safe, lift, beam, files, flag, more }
     people  { k, col, name, ok, lost, mute, hold }
     bricks  { k, col, lev, text, short, solid, parts, zoom, bytes, left, hurt, tick, old, n, by }
     files   { k, from, to, name, old, shut }
   set(view, { instant, fx }) moves everything to the new picture. */

const PAPER = '#ECEEEF', INK = '#15202B', YELLOW = '#FFC628', FONT = 'Archivo, system-ui, sans-serif', MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace';
const ASK = [124, 188, 255], BACK = [226, 238, 248], FAIL = [255, 122, 102];
const PARTS = [['mark', '#ECEEEF', '#33414E'], ['checksum', '#FFB98A', '#B4591B'], ['length', '#A8E0B0', '#1F7A49'], ['data', '#8FC4FF', '#1E5C97']];
const SKEW = 1.74, LATE = [0, .04, .1, .16];             // how far the floors lean, and when each of them loses its light
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const blend = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
const EASE = {
  glide: (t) => (t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2), out: (t) => 1 - (1 - t) ** 3, ride: (t) => .55 * t + .45 * t * t * (3 - 2 * t),
  fall: (t) => { const a = .72; if (t < a) return (t / a) ** 2; const q = (t - a) / (1 - a); return 1 - .16 * q * (1 - q); },
  pop: (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2,
};
function dot(c) { const s = document.createElement('canvas'); s.width = s.height = 64; const g = s.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, rgba(blend(c, [255, 255, 255], .55), 1)); r.addColorStop(.2, rgba(c, .9)); r.addColorStop(.45, rgba(c, .28)); r.addColorStop(1, rgba(c, 0)); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return s; }

export function createStage(canvas, { calm = false, onlayout = null } = {}) {
  const g = canvas.getContext('2d'), glow = { ask: dot(ASK), back: dot(BACK), fail: dot(FAIL) };
  let W = 0, H = 0, D = 1, k = 1, narrow = false, left = 0, right = 0, ys = [0, 0, 0, 0], view = null, u = 0, cam = 0, shake = 0;
  let live = new Map(), lights = [], shards = [], bits = [], rings = [], time = 0, flow = 0, raf = 0, last = 0, want = false, vis = true, dirty = true;
  /* the machine is switched on when the page opens: the plug goes in, and one floor after the other gets its light */
  let floorOn = [1, 1, 1, 1], power = calm ? [1, 1, 1, 1] : [1, 0, 0, 0], since = 0, plug = calm ? 0 : 1, touch = null, hot = false, tight = false;

  /* ---------- where everything stands ---------- */
  function resize() {
    const r = canvas.getBoundingClientRect(); if (!r.width || !r.height) return; W = r.width; H = r.height; D = Math.min(2, devicePixelRatio || 1); canvas.width = Math.round(W * D); canvas.height = Math.round(H * D);
    narrow = W < 560; k = narrow ? clamp(H / 330, .72, 1) : clamp(Math.min(H / 440, W / 860), .72, 2.1); sides();
    const top = narrow ? Math.max(50, 60 * k) : 80 * k, low = narrow ? Math.max(40, 47 * k) : 62 * k; ys = [0, 1, 2, 3].map((i) => top + (H - top - low) * i / 3); if (view) { u = wide(); cam = view.cam ?? 0; } dirty = true; if (onlayout) onlayout(); if (!raf) draw();
  }
  const sides = () => { left = narrow ? 14 : 172 * k; right = view?.cable === false ? (narrow ? 12 : 44 * k) : narrow ? 38 : 96 * k; };
  const most = () => (narrow ? 68 : 138 * k), wide = () => clamp((W - left - right) / Math.max(1, view?.columns || 1), narrow ? 5 : 6, most());
  const X = (col) => left + (col - cam) * u, Y = (lev) => { const i = clamp(Math.floor(lev), 0, 2); return lerp(ys[i], ys[i + 1], lev - i); };
  const size = () => clamp(u / (narrow ? 62 : 100 * k), .16, narrow ? 1 : 1.25), high = () => (narrow ? 26 * k : 38 * k) * clamp(.42 + size() * .58, .5, 1.15), inset = () => (narrow ? 2 : 3.4) * k * size();
  /* a floor: its front edge runs from x0 to x1 - dx, and it goes back by dy */
  const plan = () => ({ x0: narrow ? 6 : 22 * k, x1: W - (right > (narrow ? 20 : 60 * k) ? (narrow ? 27 : 60 * k) : narrow ? 6 : 20 * k), dx: (narrow ? 16 : 40) * k, dy: (narrow ? 9.2 : 23) * k }), thick = (i) => (narrow ? Math.max(17, 20 * k) : (i === 3 ? 25 : 7) * k);

  /* ---------- from one picture to the next ---------- */
  function put(o, name, to, how, instant) {
    if (o.to[name] === to) return; o.to[name] = to; if (instant || o.now[name] === undefined) { o.now[name] = to; delete o.tw[name]; return; }
    const [ease, ms, wait = 0] = how; o.tw[name] = { a: o.now[name], b: to, t: -wait, ms: Math.max(1, ms), ease: EASE[ease] };
  }
  function set(next, { instant = false, fx = true } = {}) {
    const was = view; view = next; const quick = instant || calm, seen = new Set(), show = fx && !quick; if (!was) { sides(); floorOn = [0, 1, 2, 3].map((i) => next.on[i] ?? 1); } if (!was || instant) { u = wide(); cam = next.cam ?? 0; }
    if (was && (was.power ?? 1) !== (next.power ?? 1)) { since = 0; if (!next.power && show) burst(); }
    const item = (type, it, fields, how = {}, enter = {}) => {
      const key = type + it.k; seen.add(key); let o = live.get(key); const fresh = !o; if (!o) { o = { type, now: {}, to: {}, tw: {}, seed: Math.random() * 9, flash: 9, hop: 9, sad: 9 }; live.set(key, o); } o.it = it; o.gone = false;
      for (const f in fields) { if (fresh && !quick && f in enter) o.now[f] = enter[f]; put(o, f, fields[f], how[f] || ['glide', 320], quick); } return [o, fresh];
    };
    let i = 0; for (const p of next.people || []) {
      const [o, fresh] = item('p', p, { col: p.col, a: 1, ok: p.ok ? 1 : 0, lost: p.lost ? 1 : 0, mute: p.mute ? 1 : 0, hold: p.hold ? 1 : 0, lift: 0 }, { ok: ['pop', 260, show && !next.quick ? 420 : 0], lost: ['pop', 300, 120], a: ['out', 260, i * 90], lift: ['out', 340, i * 90] }, { a: 0, lift: 1, ok: 0, hold: p.hold ? 1 : 0 });
      if (show && p.ok && !o.told && !fresh) { lights.push({ kind: 'back', from: [p.col, next.version ? 3 : 1, .5], to: [p.col, 0, .5], t: 0, ms: next.quick ? 260 : 430 }); o.hop = next.quick ? 9 : -.4; } o.told = p.ok; if (show && p.lost && !o.wept) o.sad = -.1; o.wept = p.lost; if (fresh) i++;
    }
    let j = 0; for (const b of next.bricks || []) {
      const old = live.get('b' + b.k), from = old && !old.gone ? old.to.lev : null, down = from !== null && b.lev > from, riding = down && b.lev > 2, drop = riding && next.landed, ms = drop ? 280 : riding ? next.ride || 1100 : 300, torn = old && !old.gone && (old.to.left ?? 1) > .99 && (b.left ?? 1) < .99;
      const [o, fresh] = item('b', b, { col: b.col, lev: b.lev, a: 1, solid: b.solid ? 1 : 0, parts: b.parts ?? 4, zoom: b.zoom ? 1 : 0, left: b.left ?? 1, hurt: b.hurt ? 1 : 0, tick: b.tick ? 1 : 0, old: b.old ? 1 : 0 },
        { lev: drop ? ['fall', ms] : riding ? ['ride', ms] : down ? ['fall', next.quick ? 130 : 300, next.quick ? 0 : j * 40] : ['glide', 340], solid: ['out', 240, (riding && !next.landed ? ms : 0) + (next.quick ? 0 : j * 45)], parts: ['out', 320], zoom: ['glide', 420], a: ['out', next.quick ? 90 : 200, next.quick || b.zoom ? 0 : 260 + j * 60], left: ['out', 120], tick: ['pop', 260] }, { a: 0, solid: b.solid ? 1 : 0, zoom: b.zoom ? 1 : 0 });
      if (fresh && show && b.lev === 1 && !b.zoom) lights.push({ kind: 'ask', from: [b.col, 0, .45], to: [b.col, 1, .5], t: next.quick ? 0 : -j * 60, ms: next.quick ? 110 : 300 });
      if (torn && show) shatter(o, 'power', b.left);
      if (show && b.solid && !o.stone && !fresh) o.flash = -(next.landed ? 0 : ms / 1000) - (next.quick ? 0 : j * .045); o.stone = !!b.solid;
      if (down && show) { rings.push({ key: 'b' + b.k, lev: b.lev, soft: !!next.quick, t: -(ms + (riding || next.quick ? 0 : j * 40)) / 1000 }); j++; } else if (fresh) j++;
    }
    for (const f of next.files || []) item('f', f, { from: f.from, to: f.to, a: 1, old: f.old ? 1 : 0, shut: f.shut ? 1 : 0 }, {}, { a: 0 });
    if (next.safe !== undefined && next.safe !== null) item('s', { k: '' }, { col: next.safe, a: 1 }, { col: next.quick ? ['out', 180] : ['out', 420, next.landed || !next.ride ? 0 : next.ride] });
    if (next.lift) item('l', { k: '' }, { from: next.lift.from, to: next.lift.to, lev: next.lift.lev, a: 1 }, { lev: ['ride', next.ride || 1100], a: ['out', 160] }, { a: 0, lev: 2 });
    if (next.beam !== undefined && next.beam !== null) item('m', { k: '' }, { col: next.beam, a: 1 }, { col: ['glide', next.sweep || 520], a: ['out', 200] }, { a: 0, col: next.cam ?? 0 });
    if (next.flag) item('c', { k: '', t: next.flag.t }, { col: next.flag.col, a: 1, up: 0 }, { a: ['out', 200], up: ['pop', 380], col: ['glide', 600] }, { a: 0, up: 1 });
    for (const [key, o] of live) if (!seen.has(key) && !o.gone) {
      if (quick) { live.delete(key); continue; } o.gone = true;
      if (o.type === 'b' && show && next.crash && X(o.now.col) > left - u * .5) { shatter(o, next.crash); live.delete(key); } else if (o.type === 'p' && o.it.ok && next.quick) { put(o, 'lift', 1.5, ['out', 420], false); put(o, 'a', 0, ['glide', 420], false); } else { put(o, 'a', 0, ['out', next.quick ? 160 : 260], false); if (o.type === 'b' && next.cut) put(o, 'lev', o.to.lev + .3, ['fall', 380], false); }
    }
    if (show && next.crash === 'power' && was?.power) shake = 1; dirty = true;
  }

  /* glass that breaks: the pieces fall one floor and jump once. `keep` is the part of the brick that stays */
  function shatter(o, kind, keep = 0) {
    const w0 = u * .9, x = X(o.now.col) + w0 * keep, y = Y(o.now.lev), w = w0 * (1 - keep), h = high(), n = clamp(Math.round(w / 6), 3, 16), ground = ys[Math.min(3, Math.floor(o.now.lev + .001) + (kind === 'power' ? 0 : 1))]; if (x < left - 60 || x > W + 60 || shards.length > 700) return;
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.3, q = 30 + Math.random() * 90; shards.push({ x: x + Math.random() * w, y: y - Math.random() * h, vx: Math.cos(a) * q * k, vy: (Math.sin(a) * q * .7 - 70) * k, r: (2.4 + Math.random() * 5.5 * Math.min(1, w0 / 60)) * k, s: Math.random() * 6, w: (Math.random() - .5) * 14, t: 0, long: .75 + Math.random() * .6, ground, p: Math.random() * 6 }); }
  }
  /* sparks where the plug comes out, dust where a brick lands */
  function burst() { const { x } = socket(); for (let i = 0; i < 16; i++) { const a = .25 + Math.random() * 2.7, q = 60 + Math.random() * 170; bits.push({ x, y: socket().y + 5 * k, vx: Math.cos(a) * q * k, vy: Math.sin(a) * q * k, g: 260, t: 0, long: .22 + Math.random() * .35, spark: 1 }); } }
  function dust(o) { const x = X(o.now.col), y = Y(o.now.lev), w = u * .9, n = clamp(Math.round(w / 12), 3, 9); for (let i = 0; i < n; i++) { const side = i % 2 ? 1 : -1; bits.push({ x: x + (side > 0 ? w : 0) - side * Math.random() * w * .3, y: y - 1, vx: side * (18 + Math.random() * 46) * k, vy: -(6 + Math.random() * 22) * k, g: 30, t: 0, long: .35 + Math.random() * .35, r: (1.1 + Math.random() * 1.7) * k }); } }
  /* something that is not a change of the picture: a light from one place to another */
  const spark = (kind, from, to, ms = 420, wait = 0) => { if (!calm) lights.push({ kind, from, to, t: -wait, ms }); };

  /* ---------- drawing ---------- */
  const font = (w, s, f = FONT) => { g.font = `${w} ${s}px ${f}`; }, path = (...p) => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
  const light = (img, x, y, r, a) => { g.globalAlpha = a; g.drawImage(img, x - r, y - r, r * 2, r * 2); g.globalAlpha = 1; };
  function words(t, x, y, w, s, color, align = 'left') { font(w, s); g.textAlign = align; g.lineJoin = 'round'; g.lineWidth = s * .24; g.strokeStyle = 'rgba(6,11,17,.85)'; g.strokeText(t, x, y); g.fillStyle = color; g.fillText(t, x, y); }
  function plate(t, x, y, s, back, front, anchor = .5) { font(700, s); const w = g.measureText(t).width + s * .95, h = s * 1.5; g.fillStyle = back; g.beginPath(); g.roundRect(x - w * anchor, y - h / 2, w, h, s * .3); g.fill(); g.fillStyle = front; g.textAlign = 'center'; g.fillText(t, x - w * anchor + w / 2, y + s * .36); return w; }
  /* light that runs along a line, for as long as there is power */
  function current(line, a, w, color = '200,228,255') { if (a < .04) return; g.lineCap = 'round'; g.lineWidth = w; g.strokeStyle = typeof color === 'string' ? `rgba(${color},${a})` : color; g.setLineDash([9 * k, 37 * k]); g.lineDashOffset = -flow * k; line(); g.stroke(); g.setLineDash([]); g.lineCap = 'butt'; }

  function slab(i) {
    const y = ys[i], on = floorOn[i], pw = power[i], { x0, x1, dx, dy } = plan(), t = thick(i), lit = on * (.3 + .7 * pw), disk = i === 3;
    const top = g.createLinearGradient(0, y - dy, 0, y); top.addColorStop(0, disk ? `rgba(150,176,202,${.05 + .05 * lit})` : `rgba(110,172,238,${.04 + .07 * lit})`); top.addColorStop(1, disk ? `rgba(150,176,202,${.09 + .13 * lit})` : `rgba(110,172,238,${.06 + .2 * lit})`);
    const face = () => path([x0, y], [x1 - dx, y], [x1, y - dy], [x0 + dx, y - dy]); face(); g.fillStyle = on > .5 ? top : 'rgba(125,137,148,.045)'; g.fill();
    if (on <= .5) { g.setLineDash([5, 6]); g.strokeStyle = 'rgba(140,156,172,.38)'; g.lineWidth = 1.2; g.stroke(); g.setLineDash([]); return; }
    /* one place for every record: the lines move with the log */
    if (u > 15) { g.save(); face(); g.clip(); g.strokeStyle = `rgba(160,204,246,${.05 + .13 * lit})`; g.lineWidth = 1; g.beginPath(); for (let c = Math.ceil((x0 - dx - left) / u + cam); X(c) < x1; c++) { const x = X(c) - Math.max(1, u * .05); g.moveTo(x, y); g.lineTo(x + dx, y - dy); } g.stroke(); g.restore(); }
    face(); g.strokeStyle = `rgba(150,196,240,${.1 + .18 * lit})`; g.lineWidth = 1; g.stroke();
    const f = g.createLinearGradient(0, y, 0, y + t); f.addColorStop(0, disk ? '#415365' : '#2C4661'); f.addColorStop(1, disk ? '#1C2834' : '#14212E'); g.fillStyle = f; g.fillRect(x0, y, x1 - dx - x0, t); path([x1 - dx, y], [x1, y - dy], [x1, y - dy + t], [x1 - dx, y + t]); g.fillStyle = disk ? '#141E28' : '#101B26'; g.fill();
    if (disk && u > 15) { g.fillStyle = 'rgba(8,13,19,.5)'; for (let c = Math.ceil((x0 - left) / u + cam); X(c) < x1 - dx; c++) g.fillRect(X(c) - Math.max(1, u * .05), y + 2 * k, 1, t - 3 * k); }
    g.fillStyle = `rgba(170,210,250,${.14 + .4 * lit})`; g.fillRect(x0, y - .7, x1 - dx - x0, 1.6);
    if (view.cable !== false && !disk) { const run = g.createLinearGradient(x0, 0, x1 - dx, 0); run.addColorStop(0, 'rgba(190,224,255,0)'); run.addColorStop(.35, `rgba(200,228,255,${.45 * pw})`); run.addColorStop(1, `rgba(226,241,255,${.95 * pw})`); current(() => { g.beginPath(); g.moveTo(x1 - dx, y); g.lineTo(x0, y); }, pw, 2 * k, run); }
    /* the lamp of the disk: on with the power, bright while it works */
    if (disk && view.cable !== false) { const lx = x1 - dx - 13 * k, ly = y + t / 2, busy = (view.lift || view.beam !== undefined && view.beam !== null) && !calm ? .55 + .45 * Math.sin(time * 22) : .4, a = pw * busy; g.fillStyle = rgba(blend([52, 66, 80], [150, 226, 170], a), 1); g.beginPath(); g.arc(lx, ly, 2.7 * k, 0, 7); g.fill(); if (a > .5) { g.globalCompositeOperation = 'lighter'; light(glow.back, lx, ly, 8 * k, (a - .5) * .9); g.globalCompositeOperation = 'source-over'; } }
  }
  function names(i) {
    const [name, sub] = view.floors[i], y = ys[i], c = floorOn[i] > .5 ? '#ECEEEF' : '#A2AEB9';
    /* no room beside the records on a phone: the names stand on the front of the floors, and records pass in front of them.
       A record that stops on its ride stays there for the whole step, so the name gives way */
    if (narrow) { const hangs = i === 2 && view.lift && view.lift.lev < 3, t = thick(i), x = hangs && !view.lift.from ? X(view.lift.to) + 14 : 12, at = !i ? y + 15 : i === 3 ? y + t + 15 : y + t * .5 + 4.3; font(700, 12.5); const w = g.measureText(name + ' ').width; words(name, x, at, 700, 12.5, c); if (sub && i < 3 && !(hangs && view.lift.from)) words(sub, x + w + 3, at, 500, 12, floorOn[i] > .5 ? '#C3CDD6' : '#A9B4BF'); return; }
    const up = i ? plan().dy + 9 * k : 6 * k; words(name, 30 * k, y - up - (sub ? 18 * k : 8 * k), 750, 16 * k, c); if (sub) words(sub, 30 * k, y - up, 500, 13 * k, '#B4BEC8');
  }

  /* ---------- the plug ---------- */
  const socket = () => ({ x: W - (narrow ? 14 : 30 * k), y: (narrow ? 24 : 38) * k });
  function cable() {
    const { x, y } = socket(), { x1, dx, dy } = plan(), s = narrow ? .72 * k : k, out = plug, px = x - 9 * s * out, py = y + 20 * s * out, bend = -.5 * out, foot = [px + Math.sin(-bend) * 24 * s, py + Math.cos(bend) * 24 * s];
    const line = (i) => () => { const ex = x1 - dx * .42, ey = ys[i] - dy * .58 + thick(i) / 2, r = Math.min(20 * k, x - ex); g.beginPath(); g.moveTo(...foot); g.bezierCurveTo(foot[0], foot[1] + 18 * s, x, foot[1] + 8 * s, x, Math.max(foot[1] + 30 * s, ys[1] - dy - 26 * k)); g.lineTo(x, ey - r); g.quadraticCurveTo(x, ey, x - r, ey); g.lineTo(ex, ey); };
    /* the program keeps its cable when it is killed: the power is not the problem then */
    for (let i = 3; i > 0; i--) if (floorOn[i] > .5 || i === 1) { g.lineJoin = 'round'; g.strokeStyle = '#070C12'; g.lineWidth = 6 * s; line(i)(); g.stroke(); g.strokeStyle = '#33485C'; g.lineWidth = 3.4 * s; g.stroke(); }
    for (let i = 3; i > 0; i--) if (floorOn[i] > .5) current(line(i), power[i] * .9, 2.2 * s);
    /* the plug itself, with its two pins, and the socket in front of the pins */
    g.save(); g.translate(px, py); g.rotate(bend); g.fillStyle = '#9FB2C3'; for (const q of [-6, 3]) g.fillRect(q * s, -9 * s, 3 * s, 11 * s); g.fillStyle = hot ? '#FFFFFF' : '#D3DDE5'; g.beginPath(); g.roundRect(-11 * s, 0, 22 * s, 17 * s, [3 * s, 3 * s, 7 * s, 7 * s]); g.fill(); g.fillStyle = '#8496A6'; g.fillRect(-4 * s, 17 * s, 8 * s, 6 * s); g.fillStyle = 'rgba(21,32,43,.28)'; for (const q of [-5, -.8, 3.4]) g.fillRect(q * s, 5 * s, 1.6 * s, 7 * s); g.restore();
    g.fillStyle = '#2A3B4B'; g.strokeStyle = hot ? '#ECEEEF' : 'rgba(169,190,210,.55)'; g.lineWidth = 1.2; g.beginPath(); g.roundRect(x - 15 * s, y - 24 * s, 30 * s, 23 * s, 5 * s); g.fill(); g.stroke(); const lamp = power[1]; g.fillStyle = rgba(blend([70, 84, 98], [150, 226, 170], lamp), 1); g.beginPath(); g.arc(x, y - 13 * s, 2.7 * s, 0, 7); g.fill();
    if (!narrow) words(hot ? 'Pull the plug' : view.power === 0 ? 'No power' : 'Power', x - 23 * k, y - 8 * k, 600, 13 * k, view.power === 0 ? '#FFB4A2' : hot ? '#fff' : '#B4BEC8', 'right');
  }

  /* a brick is glass while it is in memory, and stone once it is on the disk */
  function brick(o) {
    const c = o.now, it = o.it, z = c.zoom, s = c.solid, lev = c.lev, h0 = high(), big = narrow ? 21 : 27 * k, full = it.bytes ? Math.min(W - left - right, it.bytes.length * big) : 0, i0 = inset();
    const w = lerp(Math.max(2, u - Math.max(1.5, u * .1)), full, z), h = lerp(h0, h0 * 1.16, z), x = X(c.col) + i0 * SKEW, y = Y(lev) - i0, ox = 13 * k * Math.max(.28, size()) * (narrow ? .75 : 1), oy = ox / SKEW; if (x > W + 40 || x + w < -40) return;
    /* memory without power is dark, and nothing slides under the names of the floors */
    const pw = lev > 2.6 ? 1 : .3 + .7 * power[clamp(Math.round(lev), 1, 3)], edgeOut = clamp((x - left) / (u * .8) + 1, 0, 1), base = c.a * (1 - .62 * c.old) * (lev < 2.98 ? pw : 1) * edgeOut; if (base < .01) return; g.globalAlpha = base;
    const cut = c.left < .995, ww = w * c.left, edge = blend(blend([170, 214, 255], [240, 246, 250], s), FAIL, Math.max(cut ? 1 : 0, c.hurt * .9));
    if (u < 13 && !z) { g.fillStyle = s > .5 ? (c.hurt > .5 ? '#FF7A66' : '#BBC8D3') : 'rgba(124,188,255,.75)'; g.fillRect(x, y - h, ww, h); g.fillStyle = s > .5 ? '#E8EEF2' : 'rgba(190,225,255,.9)'; g.fillRect(x, y - h - 1.5, ww, 1.5); g.globalAlpha = 1; return; }
    if (s < .9 && lev < 2.98) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = base * .32 * (1 - s) * (.84 + .16 * Math.sin(time * 1.7 + o.seed)); g.drawImage(glow.ask, x - w * .3, y - h * 1.5, w * 1.6, h * 2.1); g.globalAlpha = base * .5 * (1 - s); g.drawImage(glow.ask, x - w * .06, y - 9 * k, w * 1.12, 18 * k); g.globalCompositeOperation = 'source-over'; g.globalAlpha = base; }
    if (s > .1 && lev > 2.9) { g.fillStyle = `rgba(4,8,12,${.34 * s})`; path([x + 2, y + i0 * .6], [x + ww + 3, y + i0 * .6], [x + ww + ox * 1.5, y - oy * .8], [x + ww, y - oy * .8]); g.fill(); }
    const zig = (px, y0, y1) => { const q = []; for (let i = 0; i <= 5; i++) q.push([px + (i % 2 ? 4 : -2) * k, lerp(y0, y1, i / 5)]); return q; };
    if (cut) { g.setLineDash([4, 4]); g.lineWidth = 1.2; g.strokeStyle = 'rgba(255,160,144,.6)'; g.strokeRect(x + ww + 3, y - h, w - ww - 3, h); g.setLineDash([]); }
    /* side, top, front */
    if (!cut) { path([x + w, y - h], [x + w + ox, y - h - oy], [x + w + ox, y - oy], [x + w, y]); g.fillStyle = rgba(blend([52, 96, 146], [100, 116, 131], s), lerp(.55, 1, s)); g.fill(); }
    path([x, y - h], [x + ww, y - h], [x + ww + ox, y - h - oy], [x + ox, y - h - oy]); g.fillStyle = rgba(blend([150, 202, 252], [238, 243, 246], s), lerp(.5, 1, s)); g.fill();
    const front = () => { if (cut) path([x, y - h], ...zig(x + ww, y - h, y), [x, y]); else path([x, y - h], [x + w, y - h], [x + w, y], [x, y]); }; front(); g.fillStyle = 'rgba(9,16,24,.72)'; g.fill();
    const f = g.createLinearGradient(0, y - h, 0, y); f.addColorStop(0, rgba(blend([92, 156, 226], [218, 227, 234], s), lerp(.52, 1, s))); f.addColorStop(1, rgba(blend([54, 108, 176], [170, 184, 197], s), lerp(.34, 1, s))); g.fillStyle = f; g.fill();
    if (c.hurt > .02) { g.fillStyle = rgba(FAIL, .5 * c.hurt); g.fill(); }
    if (s < .5 && z < .5 && w > 30) { g.save(); front(); g.clip(); g.fillStyle = 'rgba(214,236,255,.09)'; path([x + w * .52, y - h], [x + w * .74, y - h], [x + w * .5, y], [x + w * .28, y]); g.fill(); g.restore(); }
    front(); g.lineWidth = 1.1; g.strokeStyle = rgba(edge, lerp(.9, .95, s)); g.stroke();
    g.save(); front(); g.clip(); const sw = clamp(w * .05, 1.6, 6 * k);
    if (z < .98) { g.globalAlpha = base * (1 - z); for (let i = 0; i < 3; i++) if (c.parts > i) { g.fillStyle = s > .5 ? PARTS[i][2] : PARTS[i][1]; g.fillRect(x + sw * (.8 + i * 1.5), y - h + h * .2, sw, h * .6); } g.globalAlpha = base; }
    if (z > .02) bytes(o, x, y, w, h, z);
    const from = x + sw * 5.4, room = x + w - from - 5 * Math.min(1, k); if (z < .9 && room > 7) {
      let fs = clamp(h * .42, 10.5, 17 * k), t = it.text; font(700, fs); let tw = t ? g.measureText(t).width : 1e4; if (tight || tw > room) { if (!tight && fs * room / tw >= 10.5) { fs *= room / tw; font(700, fs); } else { t = it.short; tw = t ? g.measureText(t).width : 1e4; if (tw > room) t = null; } }
      if (t) { g.globalAlpha = base * (1 - z); g.textAlign = 'center'; if (s < .5) { g.lineWidth = fs * .22; g.strokeStyle = 'rgba(6,11,17,.75)'; g.lineJoin = 'round'; g.strokeText(t, from + room / 2, y - h / 2 + fs * .36); } g.fillStyle = s > .5 ? INK : '#fff'; g.fillText(t, from + room / 2, y - h / 2 + fs * .36); g.globalAlpha = base; }
    }
    g.restore();
    /* it lands and turns into stone */
    if (o.flash >= 0 && o.flash < .42) { const q = 1 - o.flash / .42; g.fillStyle = `rgba(255,255,255,${q * q * .8})`; front(); g.fill(); path([x, y - h], [x + ww, y - h], [x + ww + ox, y - h - oy], [x + ox, y - h - oy]); g.fill(); }
    if (z > .3 && !narrow) { let at = x; [1, 4, 4, it.bytes.length - 9].forEach((n, i) => { const pw = w * n / it.bytes.length, a = clamp(c.parts - i, 0, 1) * z; g.globalAlpha = a * c.a; if (i) words(PARTS[i][0], at + pw / 2, y - h - oy - 7 * k, 600, 13 * k, PARTS[i][1], 'center'); else words(PARTS[i][0], at, y - h - oy - 7 * k, 600, 13 * k, PARTS[i][1]); at += pw; }); g.globalAlpha = base; }
    if (c.tick > .02) { const r = clamp(9 * k * size(), 4, 11 * k) * c.tick, tx = x + w / 2 + ox / 2, ty = y - h - oy - 13 * k * Math.max(.6, size()); g.fillStyle = PAPER; g.beginPath(); g.arc(tx, ty, r, 0, 7); g.fill(); g.strokeStyle = INK; g.lineWidth = r * .28; g.lineCap = 'round'; g.beginPath(); g.moveTo(tx - r * .42, ty + r * .02); g.lineTo(tx - r * .1, ty + r * .34); g.lineTo(tx + r * .46, ty - r * .34); g.stroke(); g.lineCap = 'butt'; }
    g.globalAlpha = 1;
  }
  function bytes(o, x, y, w, h, z) {
    const { bytes: b } = o.it, n = b.length, bw = w / n, a0 = g.globalAlpha; g.textAlign = 'center';
    b.forEach((t, i) => { const p = i < 1 ? 0 : i < 5 ? 1 : i < 9 ? 2 : 3, a = clamp(o.now.parts - p, 0, 1); g.globalAlpha = a0 * z * a; g.fillStyle = 'rgba(8,14,21,.62)'; g.fillRect(x + i * bw + 1, y - h + 2, bw - 2, h - 4); g.fillStyle = PARTS[p][1]; g.fillRect(x + i * bw + 1, y - 5 * k, bw - 2, 3 * k); font(600, Math.min(15 * k, bw * .6), MONO); g.fillText(p === 3 && !narrow ? String.fromCharCode(parseInt(t, 16)).replace(' ', '␣') : t, x + (i + .5) * bw, y - h / 2 + 3 * k); }); g.globalAlpha = a0;
  }

  /* somebody who has no answer yet is tied to their record */
  function thread(o) {
    const who = live.get('p' + o.it.by), c = o.now; if (!who || u < 40 || c.zoom > .1 || who.now.mute > .5) return; const a = who.now.a * c.a * (1 - who.now.ok) * (1 - who.now.lost); if (a < .02) return;
    const x = X(c.col) + u * .45 + inset() * SKEW, y0 = ys[0] + (narrow ? 5 : 25 * k), y1 = Y(c.lev) - high() - 12 * k * size(); if (y1 - y0 < 8) return; g.globalAlpha = a * .5; g.strokeStyle = '#8FC4FF'; g.lineWidth = 1.3 * Math.max(1, k * .9); g.setLineDash([2, 6]); g.lineDashOffset = -time * 16; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y1); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
  }
  function person(o) {
    const c = o.now, it = o.it, s = clamp(u / (narrow ? 50 : 62), .2, narrow ? .82 : 1.12 * k), hop = o.hop > 0 && o.hop < .46 ? Math.sin(Math.PI * o.hop / .46) : 0, no = o.sad > 0 && o.sad < .7 ? Math.sin(o.sad * 36) * (1 - o.sad / .7) : 0;
    const x = X(c.col) + Math.max(2, u * .9) / 2 + inset() * SKEW + no * 3.4 * s, y = ys[0] - 4 * k - c.lift * 10 * k - hop * 9 * s; if (x < -30 || x > W - right + u * .5) return;
    g.globalAlpha = c.a * (1 - .4 * c.mute); const body = blend(blend([98, 126, 156], [214, 224, 232], c.ok), FAIL, c.lost * .55), h = 26 * s;
    g.save(); g.translate(x, y); if (!calm) g.rotate(Math.sin(time * 1.25 + o.seed) * .035 * (1 - c.ok * .6)); g.fillStyle = rgba(body, 1); g.beginPath(); g.moveTo(-9 * s, 0); g.quadraticCurveTo(-8 * s, -h + 5 * s, 0, -h + 3 * s); g.quadraticCurveTo(8 * s, -h + 5 * s, 9 * s, 0); g.ellipse(0, 0, 9 * s, 3.6 * s, 0, 0, Math.PI); g.closePath(); g.fill(); g.beginPath(); g.arc(0, -h - 3.5 * s, 6.8 * s, 0, 7); g.fillStyle = rgba(blend(body, [255, 255, 255], .18), 1); g.fill(); g.restore();
    if (c.hold > .02) { g.globalCompositeOperation = 'lighter'; light(glow.ask, x + 8 * s, y - h * .5, 12 * s, c.a * c.hold * (.75 + .25 * Math.sin(time * 3 + o.seed))); g.globalCompositeOperation = 'source-over'; }
    if (s > .5 || (narrow && s > .42)) {
      const fs = narrow ? 11.5 : 13 * k; g.globalAlpha = c.a; if (it.name && !narrow) words(it.name, x, ys[0] + 13 * k, 600, fs, c.mute > .5 ? '#A9B4BF' : '#E3E8EC', 'center');
      const top = y - h - 21 * s; if (c.ok > .02 && c.lost < .5) { g.globalAlpha = Math.min(1, c.ok) * c.a; plate('OK', x, top, fs * c.ok, PAPER, INK); } if (c.lost > .02) { g.globalAlpha = Math.min(1, c.lost) * c.a; plate('lost', x, top, fs * c.lost, '#F3D6CF', '#51150A'); } if (c.mute > .02 && it.mute === 2) { g.globalAlpha = c.mute * c.a; plate(narrow ? 'no OK' : 'no answer', x, top, fs * .92, '#24313E', '#D5DCE2'); }
    } g.globalAlpha = 1;
  }

  function files() {
    for (const o of live.values()) if (o.type === 'f') {
      const c = o.now, y = ys[3], gap = Math.max(1, u * .05), i0 = inset() * SKEW, x0 = Math.max(X(c.from) - gap, left - gap), x1 = X(Math.max(c.to, c.from + .6)) - gap * .6 + i0, h = high() + 17 * k * Math.max(.5, size()), t = thick(3); if (x1 < left + 6 || x0 > W) continue; g.globalAlpha = c.a * (1 - .5 * c.old);
      g.fillStyle = `rgba(140,180,220,${.1 + .05 * (1 - c.shut)})`; g.fillRect(x0, y - h, x1 - x0, h); g.strokeStyle = c.old > .5 ? 'rgba(169,180,191,.6)' : c.shut > .5 ? 'rgba(169,190,210,.5)' : 'rgba(190,220,250,.95)'; g.lineWidth = c.shut > .5 ? 1.1 : 1.6; if (c.old > .5) g.setLineDash([4, 4]); g.strokeRect(x0, y - h, x1 - x0, h + t - 2); g.setLineDash([]);
      const fs = clamp((x1 - x0) / 6.4, 0, narrow ? 12 : 13 * k); if (fs >= 10.5) { g.fillStyle = '#D5DCE2'; font(600, fs); g.textAlign = 'left'; if (g.measureText(o.it.name).width < x1 - x0 - 10) g.fillText(o.it.name, x0 + 7 * k, y + t * .68); }
    } g.globalAlpha = 1;
  }
  function numbers() { if (view.files || u < 22) return; const fs = clamp(u * .2, 10.5, narrow ? 11.5 : 12.5 * k); font(600, fs); g.textAlign = 'center'; for (const o of live.values()) if (o.type === 'b' && o.it.n !== undefined && o.it.text && o.now.lev > 2.97 && o.now.left > .99) { const x = X(o.now.col) + u * .45; g.globalAlpha = o.now.a * clamp((x - left) / (u * .5), 0, 1) * .95; g.fillStyle = '#C3CDD6'; g.fillText(o.it.n, x, ys[3] + (narrow ? 14 : 16.5) * k); } g.globalAlpha = 1; }

  function safe() {
    const o = live.get('s'); if (!o || floorOn[3] < .5) return; const y = ys[3], { x0 } = plan(), x = Math.max(x0, X(o.now.col) - Math.max(1, u * .05)), t = thick(3); g.globalAlpha = o.now.a;
    if (x > x0 + 1) { g.fillStyle = YELLOW; g.fillRect(x0, y - 1.6 * k, x - x0, 3.6 * k); }
    const words = o.now.col - cam < .2 && !(o.now.col > .5) ? 'nothing is safe yet' : narrow ? 'safe' : 'safe up to here', fs = narrow ? 11.5 : 13 * k; font(700, fs); const w = g.measureText(words).width + fs * .95, room = narrow ? 66 : 0, px = clamp(x, x0 + room + w * .5, W - w * .5 - 8), py = y + t + fs * .95;
    g.fillStyle = YELLOW; if (Math.abs(px - x) < w * .5) { g.fillRect(x - 1.6 * k, y - 1.6 * k, 3.2 * k, t + 5 * k); } plate(words, px, py, fs, YELLOW, INK); g.globalAlpha = 1;
  }
  function lift() {
    const o = live.get('l'); if (!o) return; const c = o.now, i0 = inset() * SKEW, x0 = X(c.from) - 5 * k + i0, x1 = X(c.to) - u * .1 + 5 * k + i0, y = Y(c.lev), low = ys[3], a = c.a; g.globalAlpha = a;
    g.strokeStyle = 'rgba(170,210,250,.34)'; g.lineWidth = 1.2; g.setLineDash([3, 5]); for (const x of [x0, x1]) { g.beginPath(); g.moveTo(x, ys[2]); g.lineTo(x, low); g.stroke(); } g.setLineDash([]);
    g.globalCompositeOperation = 'lighter'; if (low - y > 2) { const f = g.createLinearGradient(0, y, 0, low); f.addColorStop(0, `rgba(150,205,255,${.42 * a})`); f.addColorStop(1, 'rgba(120,180,250,0)'); g.fillStyle = f; path([x0, y], [x1, y], [x1 + 8 * k, low], [x0 - 8 * k, low]); g.fill(); } g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#DCEBFA'; g.fillRect(x0, y - 1.5 * k, x1 - x0, 3.4 * k); g.globalAlpha = 1;
  }
  function beam() {
    const o = live.get('m'); if (!o) return; const x = X(o.now.col), y0 = ys[2] + 8 * k, y1 = ys[3] + 20 * k, w = 34 * k; g.globalCompositeOperation = 'lighter'; const f = g.createLinearGradient(x - w, 0, x + w * .4, 0); f.addColorStop(0, 'rgba(150,205,255,0)'); f.addColorStop(.7, `rgba(150,205,255,${.32 * o.now.a})`); f.addColorStop(1, 'rgba(150,205,255,0)'); g.fillStyle = f; g.fillRect(x - w, y0, w * 1.4, y1 - y0); g.globalCompositeOperation = 'source-over'; g.fillStyle = `rgba(230,243,255,${.95 * o.now.a})`; g.fillRect(x - 1, y0, 2.2, y1 - y0);
  }
  function flag() {
    const o = live.get('c'); if (!o) return; const c = o.now, x = X(c.col) - u * .05, y = ys[3], h = high() + (narrow ? 25 : 38) * k, fs = narrow ? 11.5 : 13 * k; if (x < left - 4) return; g.globalAlpha = c.a; g.translate(0, -c.up * 16 * k); g.fillStyle = PAPER; g.fillRect(x - 1.2 * k, y - h, 2.4 * k, h); font(700, fs); const w = g.measureText(o.it.t).width + fs * .95, over = x + w > W - right + 30 * k; plate(o.it.t, x, y - h, fs, PAPER, INK, over ? 1 : 0); g.translate(0, c.up * 16 * k); g.globalAlpha = 1;
  }

  function draw() {
    if (!W || !view) return; g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H); if (shake > .02) g.translate(Math.sin(time * 70) * shake * 3 * k, Math.cos(time * 61) * shake * 1.4 * k);
    g.fillStyle = 'rgba(130,160,190,.11)'; const st = 34 * Math.max(.8, k); for (let y = st * .6; y < H; y += st) for (let x = st * .4; x < W; x += st) g.fillRect(x, y, 1.2, 1.2);
    /* where the people stand */
    const { x0, x1 } = plan(), all = [...live.values()]; g.fillStyle = 'rgba(140,164,188,.34)'; g.fillRect(x0, ys[0] - 1, (view.cable === false ? x1 : W - right) - x0, 1.4);
    if (view.cable !== false) cable(); for (let i = 1; i < 4; i++) slab(i); files(); safe(); lift();
    /* the whole text on every record, or a short one on all of them */
    font(700, 10.5); const bw = u - Math.max(1.5, u * .1), space = bw - clamp(bw * .05, 1.6, 6 * k) * 5.4 - 5 * Math.min(1, k); tight = all.some((o) => o.type === 'b' && o.it.text && o.it.short && !o.it.zoom && g.measureText(o.it.text).width > space);
    const list = all.filter((o) => o.type === 'b').sort((a, b) => a.now.zoom - b.now.zoom || a.now.col - b.now.col); if (narrow) for (let i = 0; i < 4; i++) names(i); for (const o of list) thread(o); for (const o of list) brick(o); numbers(); beam(); flag();
    g.globalCompositeOperation = 'lighter';
    for (const r of rings) { const o = live.get(r.key); if (!o || r.t < 0) continue; const x = X(o.now.col) + u * .45, y = Y(r.lev), q = r.t / .45; g.globalAlpha = (1 - q) * .55; g.strokeStyle = 'rgba(170,214,255,1)'; g.lineWidth = 1.6; g.beginPath(); g.ellipse(x, y, u * (.4 + q * .5), (4 + q * 7) * k, 0, 0, 7); g.stroke(); }
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    for (const s of shards) { const a = clamp((s.long - s.t) / s.long * 1.5, 0, 1), shine = .55 + .45 * Math.sin(s.t * 18 + s.p); g.save(); g.translate(s.x, s.y); g.rotate(s.s); g.beginPath(); g.moveTo(-s.r, -s.r * .5); g.lineTo(s.r, -s.r * .2); g.lineTo(-s.r * .2, s.r); g.closePath(); g.fillStyle = `rgba(${lerp(110, 225, shine) | 0},${lerp(175, 242, shine) | 0},255,${a * .8})`; g.fill(); g.lineWidth = .8; g.strokeStyle = `rgba(230,244,255,${a * .9})`; g.stroke(); g.restore(); }
    for (const b of bits) { const a = 1 - b.t / b.long; if (b.spark) { g.strokeStyle = `rgba(255,232,170,${a})`; g.lineWidth = 1.7 * k; g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(b.x - b.vx * .035, b.y - b.vy * .035); g.stroke(); } else { g.fillStyle = `rgba(206,222,236,${a * .55})`; g.beginPath(); g.arc(b.x, b.y, b.r * (1 + b.t), 0, 7); g.fill(); } }
    /* no power: the dark lies over the floors of memory. The people outside still stand in the light */
    const off = 1 - Math.min(power[1], power[2]); if (off > .01) { const y0 = ys[0] + 18 * k, f = g.createLinearGradient(0, y0, 0, ys[3] - 10 * k); f.addColorStop(0, 'rgba(4,7,11,0)'); f.addColorStop(.12, `rgba(4,7,11,${.46 * off})`); f.addColorStop(.72, `rgba(4,7,11,${.46 * off})`); f.addColorStop(1, 'rgba(4,7,11,0)'); g.fillStyle = f; g.fillRect(0, y0, W, ys[3] - y0); }
    for (const o of all) if (o.type === 'p') person(o);
    if (view.more) { const t = `and ${view.more.toLocaleString('en-US')} more`; plate(t, W - right + (narrow ? 4 : 0), ys[0] - (narrow ? 12 : 16) * k, narrow ? 12 : 13.5 * k, '#24313E', '#ECEEEF', 1); }
    if (!narrow) for (let i = 0; i < 4; i++) names(i);
    g.globalCompositeOperation = 'lighter';
    for (const l of lights) { if (l.t < 0) continue; for (let i = 0; i < 9; i++) { const p = l.t / l.ms - i * .032; if (p < 0) break; const e = l.kind === 'ask' ? p * p * .6 + p * .4 : EASE.glide(Math.min(1, p)), x = X(lerp(l.from[0], l.to[0], e) + lerp(l.from[2], l.to[2], e) * .9) + inset() * SKEW, y = lerp(Y(l.from[1]) - high() * .5, Y(l.to[1]) - (l.to[1] ? high() * .5 : 26 * k), e); light(glow[l.kind], x, y, (l.kind === 'back' ? 13 : 14) * k * Math.max(.45, Math.min(1, size())) * (1 - i * .08), (1 - i / 9) * .95 * (p > 1 ? 0 : 1)); } }
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  }

  function tick(t) {
    raf = requestAnimationFrame(tick); const dt = Math.min(.05, (t - last) / 1000 || .016); last = t; if (!(want && vis) || !view) return; if (onframe) onframe(dt); if (!calm) time += dt;
    let moving = !calm; const near = (a, b, s) => (Math.abs(b - a) < .0005 ? b : lerp(a, b, calm ? 1 : 1 - Math.exp(-dt * s))), want1 = view.power ?? 1;
    const w = wide(), out = view.quick && w < u; u = near(u, w, view.quick ? (out ? 11 : 3.4) : 7); cam = near(cam, view.cam ?? 0, out ? 11 : view.quick ? 5.5 : 6); shake = shake < .02 ? 0 : shake * Math.exp(-dt * 7); floorOn = floorOn.map((v, i) => near(v, view.on[i] ?? 1, 9));
    since += dt; plug = near(plug, want1 ? 0 : 1, want1 ? 9 : 17); power = power.map((v, i) => (!i ? 1 : since > (want1 ? .16 + LATE[i] * 2 : LATE[i]) || calm ? near(v, want1, want1 ? 7 : 20) : v)); flow += dt * 62 * power[1];
    for (const [key, o] of live) { o.flash += dt; o.hop += dt; o.sad += dt; for (const f in o.tw) { const w = o.tw[f]; w.t += dt * 1000; if (w.t < 0) continue; if (w.t >= w.ms) { o.now[f] = w.b; delete o.tw[f]; } else o.now[f] = lerp(w.a, w.b, w.ease(w.t / w.ms)); moving = true; } if (o.gone && !Object.keys(o.tw).length) live.delete(key); }
    for (const l of lights) l.t += dt * 1000; lights = lights.filter((l) => l.t < l.ms * 1.2);
    for (const r of rings) { r.t += dt; if (r.t >= 0 && !r.hit) { r.hit = true; const o = live.get(r.key); if (o && !r.soft) { dust(o); if (r.lev >= 3) shake = Math.max(shake, .22); } } } rings = rings.filter((r) => r.t < .45);
    for (const s of shards) { s.t += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 620 * k * dt; s.s += s.w * dt; if (s.y > s.ground - 2 && s.vy > 0) { s.y = s.ground - 2; s.vy *= -.34; s.vx *= .6; s.w *= .5; } } shards = shards.filter((s) => s.t < s.long);
    for (const b of bits) { b.t += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.vy += b.g * k * dt; } bits = bits.filter((b) => b.t < b.long);
    if (moving || dirty) { draw(); dirty = false; }
  }
  let onframe = null;
  const eye = new ResizeObserver(resize); eye.observe(canvas); const seen = new IntersectionObserver((l) => { vis = l.at(-1).isIntersecting; }, { rootMargin: '40px' }); seen.observe(canvas);
  /* the plug can be pulled with the mouse or a finger. The button in the panel does the same */
  const over = (e) => { if (!touch || !view || view.cable === false || !view.power || !touch.may()) return false; const r = canvas.getBoundingClientRect(), p = socket(); return Math.abs(e.clientX - r.left - p.x) < Math.max(24, 24 * k) && Math.abs(e.clientY - r.top - p.y) < Math.max(30, 30 * k); };
  canvas.addEventListener('pointermove', (e) => { const now = over(e); if (now === hot) return; hot = now; canvas.style.cursor = now ? 'pointer' : ''; dirty = true; }); canvas.addEventListener('pointerleave', () => { hot = false; dirty = true; });
  canvas.addEventListener('click', (e) => { if (!over(e)) return; hot = false; canvas.style.cursor = ''; touch.pull(); });

  return {
    set, spark, resize, start() { want = true; if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }, stop() { want = false; }, each(fn) { onframe = fn; }, onpress({ can, press }) { touch = { may: () => can('plug'), pull: () => press('plug') }; },
    destroy() { cancelAnimationFrame(raf); raf = 0; eye.disconnect(); seen.disconnect(); },
    /* everything has arrived */
    get still() { return !lights.length && ![...live.values()].some((o) => Object.keys(o.tw).length); },
    get room() { return { left, right, W, H, narrow, k, most: most() }; }, get view() { return view; }, get plugAt() { return socket(); },
  };
}
