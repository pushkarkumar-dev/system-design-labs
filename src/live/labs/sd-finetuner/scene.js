/* What is drawn for this lab alone: the map on which a picture is one dot, the six breeds that wear faces, the five
   pins of a dog, the clouds that flow, the lesson, the two middle layers of the model with their real weights (stone
   when frozen, with two strips of glass beside them), and the file that is saved. The board gives the clock. */
import { createStage } from '../../board.js';
import { BLOOD, EASE, FAIL, INK, PAPER, PINK, SET, YELLOW, blend, clamp, rgba } from '../../ink.js';
import { CATS, DOGS, NEAR, WIDTH, breedsLeft, share } from './model.js';

export const CLOUD = { dog: { name: 'a dog', color: '#ECEEEF' }, sks: { name: 'a sks dog', color: '#FFC628' }, cat: { name: 'a cat', color: '#7CBCFF' } };
const FUR = [...SET], SOFT = '#B4BEC8', NIGHT = [15, 25, 36];

const WIDE = { size: [14, 7], map: [.15, .2, 9.6, 6.6], side: 10.05, sw: 3.8 };
const SLIM = { size: [8, 6], map: [.08, .04, 7.84, 4.02] };
export const placeOf = (room) => (room.narrow ? SLIM : WIDE);

/* ---------- small faces ---------- */
function face(g, x, y, r, color, cat, mine) {
  g.fillStyle = color; g.strokeStyle = 'rgba(6,11,17,.85)'; g.lineWidth = Math.max(1, r * .16);
  for (const side of [-1, 1]) {
    g.beginPath();
    if (cat) { g.moveTo(x + side * r * .95, y - r * .15); g.lineTo(x + side * r * .85, y - r * 1.3); g.lineTo(x + side * r * .2, y - r * .85); g.closePath(); }
    else g.ellipse(x + side * r * .98, y - r * .05, r * .42, r * .82, side * -.35, 0, 7);
    g.fill(); g.stroke();
  }
  g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke();
  if (mine) { g.fillStyle = 'rgba(21,32,43,.75)'; g.beginPath(); g.ellipse(x - r * .36, y - r * .16, r * .34, r * .4, 0, 0, 7); g.fill(); }
  g.fillStyle = '#15202B'; for (const side of [-1, 1]) { g.beginPath(); g.arc(x + side * r * .36, y - r * .16, r * .13, 0, 7); g.fill(); }
  g.beginPath(); g.arc(x, y + r * .34, r * .18, 0, 7); g.fill();
}

/* ---------- the map ---------- */
function projection(api, p) {
  const [x, y, w, h] = p.map, X0 = api.X(x), Y0 = api.Y(y), W = api.U(w), H = api.V(h), s = Math.min(W / 4.35, H / 2.6), cx = X0 + W / 2, cy = Y0 + H / 2 - H * .02;
  return { X0, Y0, W, H, s, px: (wx) => cx + wx * s, py: (wy) => cy - wy * s };
}
function drawMap(api, v, m, shown) {
  const { g, pad, words, plate } = api, k = pad.k, narrow = pad.narrow;
  g.save(); g.beginPath(); g.roundRect(m.X0, m.Y0, m.W, m.H, 8); g.fillStyle = 'rgba(7,13,20,.62)'; g.fill(); g.strokeStyle = 'rgba(150,184,218,.22)'; g.lineWidth = 1.2; g.stroke(); g.restore();
  const dogs = shown.dog || shown.sks, r = clamp(m.s * .085, 6, 17);
  for (const [list, cat, cloud] of [[DOGS, false, shown.dog], [CATS, true, shown.cat]]) list.forEach((b, i) => {
    const x = m.px(b[0]), y = m.py(b[1]), gone = cloud && !v.moving && share(cloud, b) < .03;
    g.beginPath(); g.arc(x, y, NEAR * m.s, 0, 7); g.fillStyle = gone ? rgba(FAIL, .1) : rgba(FUR[i], .1); g.fill(); g.strokeStyle = gone ? rgba(FAIL, .85) : rgba(FUR[i], .45); g.lineWidth = gone ? 1.8 : 1.2; if (gone) g.setLineDash([5 * k, 4 * k]); g.stroke(); g.setLineDash([]);
    g.globalAlpha = gone ? .3 : .62; face(g, x, y, r, rgba(FUR[i]), cat); g.globalAlpha = 1;
  });
  const fz = api.fs * .95;
  if (narrow) { words('dogs', m.X0 + 8, m.Y0 + fz * 1.35, 600, fz, SOFT); words('cats', m.X0 + m.W - 8, m.Y0 + fz * 1.35, 600, fz, SOFT, 'right'); }      // in the corners, there is no room above the rings
  else { words('six breeds of dogs', m.px(-1.1), m.py(1.18), 600, fz, SOFT, 'center'); words('six kinds of cats', m.px(1.1), m.py(1.18), 600, fz, SOFT, 'center'); }
  return dogs;
}
function drawDots(api, m, d, color, size, a = 1) {
  const { g } = api; g.globalAlpha = a; g.lineWidth = 1.4; g.strokeStyle = 'rgba(6,11,17,.85)'; g.fillStyle = color;
  for (let i = 0; i < d.length; i += 2) { const x = clamp(m.px(d[i]), m.X0 + size, m.X0 + m.W - size), y = clamp(m.py(d[i + 1]), m.Y0 + size, m.Y0 + m.H - size); g.beginPath(); g.arc(x, y, size, 0, 7); g.fill(); g.stroke(); }
  g.globalAlpha = 1;
}
function drawPins(api, m, pin) {
  const { g, pad, plate } = api, k = pad.k; if (!pin) return;
  for (const [wx, wy] of pin.at) { const x = m.px(wx), y = m.py(wy); g.strokeStyle = 'rgba(236,238,239,.9)'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 8 * k); g.stroke(); g.fillStyle = '#FFF'; g.strokeStyle = 'rgba(6,11,17,.9)'; g.beginPath(); g.arc(x, y - 10 * k, 3.2 * k, 0, 7); g.fill(); g.stroke(); }
  const [wx, wy] = pin.at[0], cx = m.px(pin.name === 'Rex' ? 0 : -1.1), cy = m.py(pin.name === 'Rex' ? -.9 : 0);
  face(g, cx, cy + 15 * k, clamp(m.s * .08, 6, 15), '#FFFFFF', false, true);
  plate(pin.name, cx, cy - (pad.narrow ? 23 : 27) * k, api.fs * .95, PAPER, INK);
}

/* the number of each cloud, read from the dots as they stand */
function counts(v, shown) {
  const out = [], yours = v.pin?.name === 'Rex' ? [0, -.9] : [-1.1, 0];
  if (shown.sks) { const s = Math.round(100 * share(shown.sks, yours)); out.push(['sks', `${s}% ${v.pin?.name || 'Biscuit'}`, v.taught && s < 60]); }
  if (shown.dog) { const s = Math.round(100 * share(shown.dog, yours)), n = breedsLeft(shown.dog); out.push(['dog', s > 50 ? `${s}% ${v.pin?.name || 'Biscuit'}` : `${n} of 6 breeds`, s > 50 || n < 5]); }
  if (shown.cat) { const n = breedsLeft(shown.cat, CATS); out.push(['cat', `${n} of 6 kinds`, n < 5]); }
  return out;
}
function legend(api, m, list) {
  const { g, pad, plate, words } = api, z = api.fs * .98; let x = m.X0 + 8; const y = m.Y0 + m.H - z * .95;
  for (let [key, text, bad] of list) {
    const label = pad.narrow ? CLOUD[key].name.slice(2) : `"${CLOUD[key].name}"`; if (pad.narrow && list.length > 2) text = text.replace(/ (breeds|kinds)$/, '');
    g.font = `700 ${z}px Archivo, sans-serif`; const a = g.measureText(label).width, b = g.measureText(text).width, wide = z * 1.25 + a + 8 + b + z;
    g.fillStyle = 'rgba(6,11,17,.9)'; g.beginPath(); g.roundRect(x, y - z * .85, wide, z * 1.7, 5); g.fill();
    g.fillStyle = CLOUD[key].color; g.beginPath(); g.arc(x + z * .6, y, z * .32, 0, 7); g.fill();
    words(label, x + z * 1.15, y + z * .35, 600, z, SOFT); plate(text, x + z * 1.25 + a + 8 + b / 2 + z * .2, y, z, bad ? PINK : '#24313E', bad ? BLOOD : PAPER);
    x += wide + 7;
  }
}

/* ---------- the model: the two middle layers, one little square for each weight ---------- */
const made = new Map();
function square(key, heat, stone) {
  const id = key + (stone ? 's' : ''); if (made.has(id)) return made.get(id);
  const c = document.createElement('canvas'); c.width = c.height = WIDTH; const g = c.getContext('2d'); made.set(id, c); if (!g.createImageData) return c;
  const img = g.createImageData(WIDTH, WIDTH), q = img.data;
  for (let i = 0; i < WIDTH * WIDTH; i++) {
    const noise = ((i * 2654435761) >>> 24) / 255, base = stone ? blend([112, 127, 141], [190, 202, 212], noise) : blend(NIGHT, [74, 98, 122], noise * .8), v = heat ? heat[i] / 255 : 0, col = v ? blend(base, v > .5 ? [255, 255, 255] : [255, 185, 138], clamp(v * 2.2, 0, 1)) : base;
    q[4 * i] = col[0]; q[4 * i + 1] = col[1]; q[4 * i + 2] = col[2]; q[4 * i + 3] = 255;
  }
  g.putImageData(img, 0, 0); return c;
}
function thin(g, x, y, w, h, list, color) {                                // a strip of glass with its numbers
  const along = h > w, n = WIDTH, lanes = 4;
  g.fillStyle = 'rgba(6,11,17,.6)'; g.fillRect(x + 2, y + 3, w, h);
  for (let i = 0; i < n; i++) for (let j = 0; j < lanes; j++) { const v = list ? clamp(Math.abs(list[along ? j * n + i : i * lanes + j]) * 4, 0, 1) : 0; g.fillStyle = rgba(blend(blend(NIGHT, color, .35), [255, 255, 255], v * .8)); if (along) g.fillRect(x + j * w / lanes, y + i * h / n, w / lanes + .5, h / n + .5); else g.fillRect(x + i * w / n, y + j * h / lanes, w / n + .5, h / lanes + .5); }
  g.strokeStyle = rgba(color, .95); g.lineWidth = 1.4; g.strokeRect(x, y, w, h);
}
function drawModel(api, box, model) {
  const { g, pad, words } = api, [x, y, w, h] = box, z = api.fs * .95, strips = model.strips, t = model.stone ? 'stone, two strips learn' : model.heat ? 'all numbers learn' : 'the model';
  words(t, x, y + z, 700, z, model.stone ? '#8CDEDC' : PAPER);
  const top = y + z * (pad.narrow ? 1.35 : 1.6), side = Math.min((w - (model.stone ? 34 : 10)) / 2, h - (top - y) - (model.stone ? 15 : 2)), step = side + (model.stone ? 34 : 10);
  for (let l = 0; l < 2; l++) {
    const left = x + l * step + (model.stone ? 14 : 0);
    g.imageSmoothingEnabled = false; g.drawImage(square(model.key + l, model.heat?.subarray(l * 4096, (l + 1) * 4096), model.stone), left, top, side, side); g.imageSmoothingEnabled = true;
    g.strokeStyle = model.stone ? 'rgba(250,252,253,.8)' : 'rgba(150,184,218,.5)'; g.lineWidth = 1.2; g.strokeRect(left, top, side, side);
    if (model.stone) { thin(g, left - 13, top, 10, side, strips?.A[l], [140, 222, 220]); thin(g, left, top + side + 4, side, 10, strips?.B[l], [140, 222, 220]); }
  }
}
function drawLesson(api, box, lesson) {
  const { g, pad, words, plate } = api, [x, y, w, h] = box, z = api.fs * .95;
  if (!pad.narrow) words('The lesson', x, y + z, 700, z);
  let row = y + (pad.narrow ? 3 : z * 1.7);
  for (const l of lesson) {
    const tall = z * (pad.narrow ? 1.75 : 2.05); g.fillStyle = 'rgba(7,13,20,.7)'; g.beginPath(); g.roundRect(x, row, w, tall, 5); g.fill(); g.strokeStyle = l.wrong ? rgba(FAIL) : 'rgba(150,184,218,.3)'; g.lineWidth = l.wrong ? 2 : 1; g.stroke();
    if (l.many) for (let i = 0; i < 18; i++) { g.fillStyle = '#ECEEEF'; g.beginPath(); g.arc(x + 9 + (i % 6) * 5, row + tall * .28 + Math.floor(i / 6) * 5.4, 1.9, 0, 7); g.fill(); }
    else for (let i = 0; i < 5; i++) face(g, x + 12 + i * z * .72, row + tall * .52, z * .32, '#FFFFFF', false, true);
    words(l.count, x + (l.many ? 44 : z * 3.6 + 14), row + tall * .68, 600, z, SOFT);
    plate(l.caption, x + w - 7, row + tall / 2, z, l.gold ? YELLOW : PAPER, INK, 1);
    row += tall + 6;
  }
}
function drawFile(api, box, file) {
  const { g, pad, words } = api, [x, y, w] = box, z = api.fs * .95, rows = file.rows, most = Math.max(...rows.map((r) => r.bytes));
  words(file.title, x, y + z, 700, z);
  rows.forEach((r, i) => {
    const top = y + z * 1.7 + i * z * 2.3, full = w * (.14 + .86 * r.bytes / most);
    g.fillStyle = r.strips ? 'rgba(140,222,220,.28)' : 'rgba(200,214,226,.3)'; g.beginPath(); g.roundRect(x, top, full, z * 1.85, 4); g.fill(); g.strokeStyle = r.strips ? '#8CDEDC' : '#C8D6E2'; g.lineWidth = 1.2; g.stroke();
    words(`${r.name} ${(r.bytes / 1000).toFixed(r.bytes < 1e5 ? 0 : 0)} KB`, x + 8, top + z * 1.27, 700, z, PAPER);
  });
}

/* ---------- the stage ---------- */
export function createScene(canvas, o) {
  let raw = null, since = -1e9, held = {};                                  // held: where the dots stood when a new picture came
  const now = {};
  const stage = createStage(canvas, {
    ...o,
    under(api) {
      const v = api.view, p = placeOf(api.pad.stage.room), m = projection(api, p), t = api.pad.calm ? 1e9 : (api.pad.time - since) * 1000, clouds = v.clouds || [], shown = {};
      let moving = false;
      for (const c of clouds) {
        let d = c.d;
        if (c.film) { const at = clamp(t / c.ms, 0, 1) * (c.film.length - 1), i = Math.min(c.film.length - 2, Math.floor(at)), q = at - i; d = c.film[i].map((a, j) => a + (c.film[i + 1][j] - a) * q); if (t < c.ms) moving = true; }
        else if (held[c.k] && held[c.k].length === d.length) { const q = clamp(t / (v.ms || 800), 0, 1); if (q < 1) { moving = true; const e = EASE.glide(q); d = c.d.map((a, j) => held[c.k][j] + (a - held[c.k][j]) * e); } }
        now[c.k] = d; shown[c.k] = d;
      }
      /* under traffic the dots are read where they are going: a number or a ring must not flicker while they travel */
      const read = v.quick ? Object.fromEntries(clouds.map((c) => [c.k, c.d])) : shown;
      drawMap(api, { ...v, moving: moving && !v.quick }, m, read);
      const size = clamp(m.s * .026, 2.6, 5.4);
      if (v.many) drawDots(api, m, v.many, '#ECEEEF', size * .65, .8);
      if (v.ghost && shown.dog) for (let i = 0; i < v.ghost.length; i += 2) {      // the same dot before and now
        if (Math.hypot(v.ghost[i] - shown.dog[i], v.ghost[i + 1] - shown.dog[i + 1]) <= .1) continue;
        const { g } = api, x = m.px(v.ghost[i]), y = m.py(v.ghost[i + 1]);
        g.strokeStyle = rgba(FAIL, .95); g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(m.px(shown.dog[i]), m.py(shown.dog[i + 1])); g.stroke(); g.strokeStyle = '#ECEEEF'; g.lineWidth = 1.2; g.beginPath(); g.arc(x, y, size * 1.15, 0, 7); g.stroke();
      }
      for (const c of clouds) drawDots(api, m, shown[c.k], CLOUD[c.k].color, size);
      for (const pin of v.pins || []) drawPins(api, m, pin);
      if (v.order) { const [wx, wy, key, q] = v.order, x = m.px(wx), y = m.py(wy); api.g.strokeStyle = CLOUD[key].color; api.g.lineWidth = 2.4; api.g.beginPath(); api.g.arc(x, y, size * (2 + 2.4 * (1 - q)), 0, 7); api.g.stroke(); drawDots(api, m, [wx, wy], CLOUD[key].color, size * 1.5); }
      legend(api, m, counts(v, Object.fromEntries(Object.entries(read).filter(([k]) => !(moving && clouds.find((c) => c.k === k)?.noise)))));
      const mid = api.pad.narrow, top = m.Y0 + api.fs * 1.1;      // on a phone between the two rings
      if (v.step !== undefined) api.plate(`step ${v.step} of ${v.of || 400}`, mid ? m.X0 + m.W / 2 : m.X0 + m.W - 8, top, api.fs * .95, '#24313E', PAPER, mid ? .5 : 1);
      if (v.say) api.plate(v.say, mid ? m.X0 + m.W / 2 : m.X0 + 8, top, api.fs * .95, PAPER, INK, mid ? .5 : 0);
    },
    over(api) {
      const v = api.view, room = api.pad.stage.room, p = placeOf(room);
      if (!room.narrow) {
        const x = api.X(p.side), w = api.U(p.sw), y = api.Y(.2);
        if (v.lesson) drawLesson(api, [x, y, w], v.lesson);
        if (v.model) drawModel(api, [x, api.Y(2.55), w, api.V(2.35)], v.model);
        if (v.file) drawFile(api, [x, api.Y(5.1), w], v.file);
      } else {
        const y = api.Y(4.1), H = api.V(1.88);
        if (v.model) drawModel(api, [api.X(.1), y, api.U(3.5), H], v.model);
        const rx = api.X(3.85), rw = api.U(4.05);
        if (v.file) drawFile(api, [rx, y, rw], v.file); else if (v.lesson) drawLesson(api, [rx, y, rw], v.lesson);
      }
    },
  }), set = stage.set;
  return Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(stage), set: { value(view, how = {}) {
    const v = typeof view === 'function' ? view(stage.room) : view;
    if (view !== raw) { raw = view; held = how.instant || v.quick ? {} : { ...now }; since = v.quick ? stage.pad.time - (v.age ?? 1e9) : how.instant ? -1e9 : stage.pad.time; }
    set({ size: v.size, ...v }, how);
  } } });
}
