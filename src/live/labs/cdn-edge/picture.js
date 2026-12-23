/* What is drawn for this lab alone: a small globe, the server in Lisbon, the shared cache in Rome, a card with the score in
   every city that keeps a copy (its bar burns down), the questions that fly over the globe, and the fans.
   scene(state) gives the board a picture. Everything is a function of the machines' history at one moment t: the board only
   moves one number from 0 to 1 (a light called "clock"), and t goes with it from state.t0 to state.t1. */
import { createStage as board } from '../../board.js';
import { ASK, BACK, FAIL, INK, MONO, PAPER, PINK, BLOOD, SHADE, SOFT, SET, YELLOW, clamp, lerp, rgba } from '../../ink.js';
import { FRESH, REFRESH, IFERROR, score } from './edge.js';
import { CITIES, DOTS, HOME, PLACES, ROME, arc, turn } from './globe.js';

const OLD = SET[1], CAM = { near: [76, 28], wide: [55, 20] };
/* where the globe, the two panels and the server's name stand, in units of the board */
const WIDE = { size: [15, 7.75], near: [6.6, 4.35, 3.55], wide: [6.55, 4.2, 3.3], home: [.15, .3, 2.55, 2.75], fans: [10.95, .35, 3.9], key: [.2, 6.3] };
const PHONE = { size: [8, 6], near: [3.05, 3.6, 2.65], wide: [3.15, 3.45, 2.45], home: [.06, .06, 1.75, 1.6], fans: [5.95, .08, 1.99], key: null };
/* where a city's card sits, seen from its dot: [sideways, up or down], in card sizes */
const SIDE = [[.75, -.35], [.85, .2], [.75, .45], [.1, 1.05], [-.15, -1], [-.3, .95], [.95, .8], [.85, -.5], [.3, -1], [-.8, .1]], ROME_AT = [.35, -1.15];

/* state: { version, world, t0, t1, ms, clock, cam: 'near' | 'wide', lit: [cities], region, group: { title, short, name, list },
   focus: null | 'server' | 'region' | 'city:0' | 'fans', press: 'fans' | 'first' | null, hint, quick } */
export const scene = (s) => (room) => ({ size: (room.narrow ? PHONE : WIDE).size, quick: s.quick, stretch: [.85, 1.18], sends: [{ k: s.clock, from: 'nowhere', to: 'nowhere', ms: s.ms || 1, stay: true }], st: s });

const at = (list, t) => { let v = list[0][1]; for (const [when, x] of list) { if (when > t) break; v = x; } return v; };
/* what one fan has at the moment t */
export function fanAt(world, v, t) {
  if (v.at > t) return null; if (v.left !== null && v.left <= t) return 'left'; if (v.done === null || v.done > t) return 'wait'; if (v.status !== 200) return 'error';
  return v.score < at(world.scores, v.done) ? 'old' : 'new';
}
const RANK = ['error', 'old', 'wait', 'left', 'new'], FILL = { new: BACK, old: OLD, error: FAIL, wait: ASK, left: [118, 130, 142] };

export function createStage(canvas, o) {
  let api = null, instant = true, cam = null;
  const P = () => (api.pad.narrow ? PHONE : WIDE);
  /* the moment that is shown */
  function moment(s) { const q = api.pad.get('s', s.clock), p = q && !instant ? clamp(q.now.p, 0, 1) : 1; return lerp(s.t0, s.t1, p); }
  /* the camera of the globe, on its way to where the version wants it */
  function camera(s) {
    const [lon, lat] = CAM[s.cam], [cx, cy, r] = P()[s.cam], to = [lon, lat, cx, cy, r], time = api.pad.time;
    if (!cam || instant || api.pad.calm || cam.narrow !== api.pad.narrow) cam = { from: to, to, at: -9, narrow: api.pad.narrow };
    else if (cam.to.some((v, i) => v !== to[i])) cam = { from: now(), to, at: time, narrow: cam.narrow };
    function now() { const p = clamp((time - cam.at) / .9, 0, 1), e = p < .5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2; return cam.from.map((v, i) => lerp(v, cam.to[i], e)); }
    const [a, b, x, y, radius] = now(), R = Math.min(api.U(radius), api.V(radius)), X = api.X(x), Y = api.Y(y);
    return { R, X, Y, on: (p) => { const q = turn(p, a, b); return { x: X + q[0] * R, y: Y - q[1] * R, z: q[2], seen: q[2] > 0 || q[0] * q[0] + q[1] * q[1] > 1 }; } };
  }
  function ball(G) {
    const { g } = api, { X, Y, R } = G;
    const halo = g.createRadialGradient(X, Y, R * .96, X, Y, R * 1.12); halo.addColorStop(0, 'rgba(96,158,222,.28)'); halo.addColorStop(1, 'rgba(96,158,222,0)'); g.fillStyle = halo; g.beginPath(); g.arc(X, Y, R * 1.12, 0, 7); g.fill();
    const sea = g.createRadialGradient(X - R * .35, Y - R * .45, R * .1, X, Y, R); sea.addColorStop(0, '#1D3650'); sea.addColorStop(.7, '#132638'); sea.addColorStop(1, '#0C1925'); g.fillStyle = sea; g.beginPath(); g.arc(X, Y, R, 0, 7); g.fill(); g.lineWidth = 1.2; g.strokeStyle = 'rgba(150,196,240,.45)'; g.stroke();
    const d = Math.max(1.3, R * .0135), bands = [[], [], []]; for (const p of DOTS) { const q = G.on(p); if (q.z > .03) bands[q.z > .7 ? 2 : q.z > .38 ? 1 : 0].push(q); }
    bands.forEach((l, i) => { g.fillStyle = `rgba(150,190,226,${[.2, .34, .48][i]})`; for (const q of l) g.fillRect(q.x - d / 2, q.y - d / 2, d, d); });
  }
  const dashed = (x, y, w, h, color, r = 4) => { const { g } = api; g.setLineDash([3, 3]); g.lineWidth = 1.2; g.strokeStyle = color; g.beginPath(); g.roundRect(x, y, w, h, r); g.stroke(); g.setLineDash([]); };
  /* the card of a copy: the score, and under it the bar that burns down */
  function card(x, y, w, h, copy, t, s) {
    const { g } = api, age = copy ? t - copy.born : Infinity, fresh = age < FRESH, usable = !!copy && (!s.version || age < FRESH + IFERROR);   // v0 keeps it in memory for ever, and may not use it
    if (!usable) { dashed(x - w / 2, y - h / 2, w, h, 'rgba(160,188,214,.42)'); return; }
    const old = copy.score < at(s.world.scores, t), back = old ? rgba(OLD) : PAPER;
    g.fillStyle = 'rgba(3,7,11,.5)'; g.beginPath(); g.roundRect(x - w / 2 + 2, y - h / 2 + 3, w, h, 4); g.fill();
    g.globalAlpha = fresh ? 1 : s.version ? .66 : .38; g.fillStyle = back; g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, 4); g.fill(); g.globalAlpha = 1;
    if (!fresh) dashed(x - w / 2 - 2, y - h / 2 - 2, w + 4, h + 4, old ? rgba(OLD) : PAPER, 5);
    const z = clamp(h * .68, 11, 24); g.font = `800 ${z}px ${MONO}`; g.textAlign = 'center'; g.fillStyle = INK; g.fillText(score(copy.score), x, y + z * .36);
    /* the bar: the time it may be shown without asking. After that, in v1 and v2, a short one: it may help out */
    const bh = Math.max(3, h * .16), by = y + h / 2 + 3, left = fresh ? 1 - age / FRESH : s.version ? clamp(1 - (age - FRESH) / REFRESH, 0, 1) : 0;
    g.fillStyle = 'rgba(4,9,15,.85)'; g.fillRect(x - w / 2, by, w, bh); g.fillStyle = fresh ? rgba(ASK) : rgba(OLD, .85); g.fillRect(x - w / 2, by, w * left, bh);
  }
  /* the server in Lisbon or the cache in Rome: a small tower */
  function tower(x, y, size, off, lit) {
    const { g } = api, w = 15 * size, h = 26 * size, d = 7 * size;
    g.fillStyle = 'rgba(3,7,11,.55)'; g.beginPath(); g.ellipse(x, y + 2 * size, w * .9, d * .8, 0, 0, 7); g.fill();
    const face = (pts, c) => { api.pad.path(...pts); g.fillStyle = c; g.fill(); g.strokeStyle = 'rgba(190,214,238,.55)'; g.lineWidth = 1; g.stroke(); };
    face([[x - w / 2, y - h], [x, y - h + d / 2], [x, y + d / 2], [x - w / 2, y]], off ? '#2A323B' : '#2F4C69'); face([[x, y - h + d / 2], [x + w / 2, y - h], [x + w / 2, y], [x, y + d / 2]], off ? '#20262D' : '#1F3348'); face([[x - w / 2, y - h], [x, y - h - d / 2], [x + w / 2, y - h], [x, y - h + d / 2]], off ? '#3A434D' : '#4C7096');
    for (let i = 0; i < 3; i++) { g.fillStyle = off ? '#59636D' : lit > i / 3 ? rgba(ASK) : 'rgba(224,240,255,.85)'; g.fillRect(x - w / 2 + 3 * size, y - h + (6 + i * 7) * size, 4.5 * size, 2.4 * size); }
    if (off) api.pad.cross(x + w / 2, y - h, 6.5 * size);
  }
  /* ---------- the questions and answers that are on their way ---------- */
  const place = (name) => (name === 'server' ? HOME : name === 'region' ? ROME : PLACES[name]);
  function flight(G, trip, t, s) {
    const { g, pad, plate, fs } = api, k = pad.k, q = (t - trip.at) / trip.ms, a = place(trip.from), b = place(trip.to);
    if (trip.lost !== undefined && t >= trip.lost) { if (t - trip.lost < 900) { const p = G.on(arc(a, b, clamp((trip.lost - trip.at) / trip.ms, .12, .88), .2)); pad.cross(p.x, p.y, 9 * k); } return; }
    if (q < 0 || q >= 1) return;
    const kind = trip.what === 'error' || trip.what === 'purge' ? 'fail' : trip.what === 'page' ? 'back' : 'ask', C = kind === 'fail' ? FAIL : kind === 'back' ? BACK : ASK, lift = trip.from === 'server' || trip.to === 'server' ? .24 : .16;
    const many = Math.min(trip.n, 44), R = G.R / 200, pos = (u, up, off) => { const p = G.on(arc(a, b, u, up)); return { x: p.x + off[0] * Math.sin(Math.PI * u) * G.R, y: p.y + off[1] * Math.sin(Math.PI * u) * G.R, seen: p.seen }; };
    g.setLineDash([2, 5]); g.lineWidth = 1.2; g.strokeStyle = rgba(C, .4); g.beginPath(); let pen = false; for (let i = 0; i <= 24; i++) { const p = pos(i / 24, lift, [0, 0]); if (p.seen) g[pen ? 'lineTo' : 'moveTo'](p.x, p.y); pen = p.seen; } g.stroke(); g.setLineDash([]);
    for (let j = 0; j < many; j++) {
      const r1 = ((j * 7919) % 101) / 101, r2 = ((j * 3571) % 97) / 97, late = many > 1 ? (j / many) * .24 : 0, u = clamp((q - late) / (1 - late), 0, 1); if (u <= 0 || u >= 1) continue;
      const up = lift + (many > 1 ? (r1 - .5) * .24 : 0), off = many > 1 ? [(r2 - .5) * .16, (r1 * r2 - .25) * .1] : [0, 0];
      for (let i = 0; i < (many > 1 ? 4 : 9); i++) { const v = u - i * .025; if (v < 0) break; const p = pos(v, up, off); if (p.seen) pad.light(kind, p.x, p.y, (many > 1 ? 8 : 15) * clamp(R, .7, 1.5) * (1 - i * .08), (1 - i / (many > 1 ? 4 : 9)) * .95); }
    }
    const head = pos(clamp(q, 0, 1), lift, [0, 0]); if (!head.seen) return; const z = Math.max(11.2, fs * 1.02);
    if (trip.what === 'page' && trip.n === 1) { g.fillStyle = PAPER; g.beginPath(); g.roundRect(head.x - z * 1.25, head.y - z * .8, z * 2.5, z * 1.6, 3); g.fill(); g.font = `800 ${z}px ${MONO}`; g.textAlign = 'center'; g.fillStyle = INK; g.fillText(score(trip.score), head.x, head.y + z * .36); }
    else if (trip.what === 'purge') { if (trip.to === 'region' || trip.to === 0) plate('forget', head.x, head.y - z * .9, z * .92, PINK, BLOOD); }
    else if (trip.n > 1 && q > .08 && q < .8) { const text = trip.what === 'page' ? `${trip.n} pages` : `${trip.n} questions`, box = P().home; g.font = `700 ${z}px Archivo`; const half = g.measureText(text).width / 2 + z * .5, low = head.y - z * 2.1 < api.Y(box[1] + box[3]); plate(text, low ? Math.max(head.x, api.X(box[0] + box[2]) + half + 5) : head.x, head.y - z * 1.3, z, SHADE, '#E3E8EC'); }
  }
  /* ---------- the panels ---------- */
  function home(G, s, t) {
    const { g, X, Y, U, V, words, plate, fs, pad } = api, [x0, y0, w0, h0] = P().home, x = X(x0), y = Y(y0), w = U(w0), h = V(h0), k = pad.k, down = at(s.world.downs, t), asked = (s.world.dropped || 0) + s.world.asks.filter((a) => a <= t).length, small = pad.narrow;
    g.beginPath(); g.roundRect(x, y, w, h, 8 * k); g.fillStyle = 'rgba(7,13,20,.86)'; g.fill(); g.lineWidth = s.focus === 'server' ? 2.6 : 1.2; g.strokeStyle = s.focus === 'server' ? YELLOW : 'rgba(150,182,214,.4)'; g.stroke();
    const p = G.on(HOME); g.setLineDash([3, 4]); g.strokeStyle = 'rgba(190,214,238,.55)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x + w, y + h * .5); g.lineTo(p.x - 9 * k, p.y - 14 * k); g.stroke(); g.setLineDash([]);
    const z = Math.max(11.2, fs); words('Lisbon', x + w / 2, y + z * 1.35, 700, z, PAPER, 'center'); if (down) plate('down', x + w / 2, small ? y + h * .45 : y + z * 2.3, Math.max(11.5, z), PINK, BLOOD); else if (!small) words('knows the score', x + w / 2, y + z * 2.6, 500, z * .95, SOFT, 'center');
    const big = clamp(h * (small ? .24 : .19), 17, 46), sy = y + h * (small ? .53 : .56); g.font = `800 ${big}px ${MONO}`; g.textAlign = 'center'; g.fillStyle = down ? '#7D8894' : PAPER; if (!(small && down)) g.fillText(score(at(s.world.scores, t)), x + w / 2, sy);
    const num = clamp(h * .14, 14, 30), by = y + h - (small ? 8 : 12) * k; g.fillStyle = 'rgba(150,182,214,.25)'; g.fillRect(x + 8 * k, by - num * 1.25, w - 16 * k, 1);
    const label = small ? 'asked' : 'times asked'; g.font = `500 ${z}px Archivo`; const lw = g.measureText(label).width; g.font = `800 ${num}px ${MONO}`; const nw = g.measureText(String(asked)).width, left = x + w / 2 - (lw + nw + 7) / 2;
    words(String(asked), left, by, 800, num, asked > 1 ? rgba(ASK) : PAPER, 'left', MONO); words(label, left + nw + 7, by, 500, z, SOFT);
  }
  function person(x, y, r, color, hollow) {
    const { g } = api; g.beginPath(); g.arc(x, y - r * .42, r * .4, 0, 7); g.moveTo(x - r * .72, y + r * .82); g.quadraticCurveTo(x - r * .7, y + r * .06, x, y + r * .06); g.quadraticCurveTo(x + r * .7, y + r * .06, x + r * .72, y + r * .82); g.closePath();
    if (hollow) { g.lineWidth = 1.4; g.strokeStyle = color; g.stroke(); } else { g.fillStyle = color; g.fill(); }
  }
  function fans(G, s, t) {
    const { g, X, Y, U, words, fs, pad } = api, [x0, y0, w0] = P().fans, x = X(x0), y = Y(y0), w = U(w0), k = pad.k, small = pad.narrow, z = Math.max(11.2, fs), group = s.group; if (!group) return;
    const list = group.list.filter((v) => v.at <= t), n = group.list.length, per = Math.max(1, Math.ceil(n / 100)), cell = w / 10, one = n === 1, top = y + z * 2.3, gh = one ? w * .62 : cell * 10;
    words(small ? group.short || group.title : group.title, x + w / 2, y + z * 1.2, 700, z, PAPER, 'center');
    if (s.focus === 'fans') { g.lineWidth = 2.6; g.strokeStyle = YELLOW; g.beginPath(); g.roundRect(x - 5 * k, top - 5 * k, w + 10 * k, gh + 10 * k, 8 * k); g.stroke(); }
    const count = {}; if (one) {
      const v = list[0], state = v ? fanAt(s.world, v, t) : null, r = w * .24; person(x + w / 2, top + gh * .46, r, state ? rgba(FILL[state]) : 'rgba(150,182,214,.45)', !state);
      words(group.name || 'A fan', x + w / 2, top + gh * .46 + r * .84 + z * 1.2, 700, z, PAPER, 'center');
    } else for (let i = 0; i < Math.min(100, Math.ceil(n / per)); i++) {
      let state = null; for (let j = i * per; j < Math.min(n, (i + 1) * per); j++) { const v = group.list[j], q = v && fanAt(s.world, v, t); if (q && (!state || RANK.indexOf(q) < RANK.indexOf(state))) state = q; }
      const px = x + (i % 10 + .5) * cell, py = top + (Math.floor(i / 10) + .5) * cell;
      if (!state) person(px, py, cell * .46, 'rgba(150,182,214,.22)', false); else { const beat = state === 'wait' && !pad.calm ? .6 + .4 * Math.sin(pad.time * 5 - (i % 10) * .5) : 1; person(px, py, cell * .48, rgba(FILL[state], beat), state === 'left'); }
    }
    const read = {}; for (const v of list) { const q = fanAt(s.world, v, t); count[q] = (count[q] || 0) + 1; if (q === 'new' || q === 'old') read[q] = v.score; }
    const now = score(read.new ?? 0), old = score(read.old ?? 0), N = (c) => c.toLocaleString('en-US');
    const said = [['new', one ? `sees ${now}` : `see ${now}`], ['old', one ? `sees the old ${old}` : `see the old ${old}`], ['error', one ? 'gets an error' : 'get an error'], ['wait', one ? 'is waiting' : 'are waiting'], ['left', one ? 'has left' : 'left']];
    let ly = top + gh + z * 1.45; for (const [key, text] of said) { if (!count[key]) continue; const line = one ? text : `${N(count[key])} ${text}`; g.font = `600 ${z}px Archivo`; const tw = g.measureText(line).width, left = x + w / 2 - (tw + z) / 2; g.fillStyle = rgba(FILL[key]); g.beginPath(); g.arc(left + z * .3, ly - z * .34, z * .32, 0, 7); g.fill(); words(line, left + z, ly, 600, z, PAPER); ly += z * 1.4; }
    if (s.press && api.view.quick) {
      const first = s.press === 'first', px = x + (first ? cell * .5 : w / 2), py = first ? top + cell * .5 : top + gh / 2; if (first) { pad.hit('first', x, top, cell * 2, cell * 2); g.lineWidth = 2.2; g.strokeStyle = pad.hot === 'first' ? PAPER : YELLOW; g.beginPath(); g.arc(px, py, cell * .7, 0, 7); g.stroke(); api.plate('press to leave', x + w / 2, top - z * .2, z, YELLOW, INK); }
      else { pad.hit('fans', x, top, w, gh); if (pad.hot === 'fans') dashed(x - 3, top - 3, w + 6, gh + 6, PAPER, 6); }
    }
  }

  function draw(a) {
    api = a; const s = a.view.st; if (!s) return; const t = moment(s), G = camera(s), { g, words, plate, fs, pad } = a, k = pad.k, small = pad.narrow, w = s.world, lit = new Set(s.lit);
    ball(G);
    const cw = clamp(G.R * .24, 30, 62), ch = cw * .56, z = Math.max(11.2, fs * .96), places = [];
    PLACES.forEach((p, i) => {
      const q = G.on(p); if (q.z <= 0) return; const on = lit.has(i);
      g.fillStyle = on ? PAPER : 'rgba(190,214,238,.5)'; g.beginPath(); g.arc(q.x, q.y, (on ? 3.6 : 2.2) * clamp(k, .8, 1.5), 0, 7); g.fill(); if (!on) return;
      const [dx, dy] = small && i === 0 ? [-.15, -1.05] : SIDE[i], cx = q.x + dx * cw, cy = q.y + dy * ch * 1.15;
      places.push({ i, q, cx, cy, dy });
    });
    const region = s.region && G.on(ROME), home_ = G.on(HOME);
    /* the towers stand behind the cards */
    const down = at(w.downs, t), rush = w.trips.some((x) => x.to === 'server' && x.what === 'ask' && x.n > 5 && t >= x.at + x.ms * .7 && t < x.at + x.ms + 500);
    tower(home_.x, home_.y, clamp(G.R / 190, .7, 1.5), down, rush ? (pad.time * 3) % 1 : 0);
    if (region) { tower(region.x, region.y, clamp(G.R / 250, .55, 1.15), false, 0); }
    if (s.focus === 'server') { g.lineWidth = 2.6; g.strokeStyle = YELLOW; g.beginPath(); g.ellipse(home_.x, home_.y - 8 * k, 20 * k, 24 * k, 0, 0, 7); g.stroke(); }
    for (const c of places) {
      card(c.cx, c.cy, cw, ch, at(w.cities[c.i].hist, t), t, s);
      if (s.focus === 'city:' + c.i) { g.lineWidth = 2.6; g.strokeStyle = YELLOW; g.beginPath(); g.roundRect(c.cx - cw / 2 - 5, c.cy - ch / 2 - 5, cw + 10, ch + 14, 7); g.stroke(); }
      if (!small || c.i === 0 || (c.i === 9 && s.lit.length > 1)) { const below = c.dy > .7, ny = small && c.i === 0 ? c.cy - ch / 2 - 6 : below ? c.cy + ch / 2 + z * 1.55 : c.cy - ch / 2 - 6; words(CITIES[c.i][0], c.cx, ny, 700, z, PAPER, 'center'); }
    }
    if (region && w.region) {
      const cx = region.x + ROME_AT[0] * cw, cy = region.y + ROME_AT[1] * ch * 1.3; card(cx, cy, cw * 1.12, ch * 1.12, at(w.region.hist, t), t, s);
      if (s.focus === 'region') { g.lineWidth = 2.6; g.strokeStyle = YELLOW; g.beginPath(); g.roundRect(cx - cw * .56 - 5, cy - ch * .56 - 5, cw * 1.12 + 10, ch * 1.12 + 14, 7); g.stroke(); }
      words('Rome', cx, cy - ch * .56 - 6, 700, z, PAPER, 'center');
    }
    for (const trip of w.trips) flight(G, trip, t, s);
    home(G, s, t); fans(G, s, t);
    /* what the colours of a card mean */
    if (P().key) { const [kx, ky] = P().key, x = a.X(kx), y = a.Y(ky), zz = Math.max(11.2, fs * .94); [[PAPER, 'a copy with the score'], [rgba(OLD), 'a copy that is old news']].forEach(([c, text], i) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y + i * zz * 1.9 - zz * .8, zz * 1.5, zz, 3); g.fill(); words(text, x + zz * 2, y + i * zz * 1.9, 500, zz, SOFT); }); }
    if (s.hint) plate(s.hint, a.X(P()[s.cam][0]), a.Y(P().size[1]) - z, z, SHADE, '#E3E8EC');
  }

  const stage = board(canvas, { ...o, over: draw }), set = stage.set;
  return Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(stage), set: { value: (view, how = {}) => { instant = !!how.instant; return set(view, how); }, enumerable: true } });
}
