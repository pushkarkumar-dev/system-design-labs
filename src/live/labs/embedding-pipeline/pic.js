/* The stage of this lab alone: texts wait, drop onto a tray, go through the model and land on a flat map of meaning.
   With a second model there is a second map and a second model, each in its own colour. One picture is a plain object:

     count     { value, text, short, bad }                              the big number in the corner
     stations  [{ k, by, name, short, queue: [card], tray: { size, cards, clock } | null,
                  run: { id, cards, share, ms } | null, mem: { cards, lit } | null }]     one for each model that is here
     maps      [{ k, by, title, short, pts: [[sentence, by, lit, hole]], pins, lines, answers, ghost, note }]   hole: not on the map
                  by: the model that made the numbers, or null where nobody wrote it down (v0, v1)
     pins      { k, at: [0..1, 0..1], text, short, tone: 'ask' | 'bad' | 'ok' }          a question that has landed
     lines     { pin, i, best, bad, text }                               from a question to a sentence it found
     flag      { map, text, short }                                      a map turns something away
   card = { k, text, q } where q marks a question */
import { BLOOD, FAIL, INK, PAPER, PINK, SET, SHADE, SOFT, YELLOW, clamp, createPad, lerp, rgba } from '../../ink.js';

const TONE = [SET[0], SET[1]], NONE = [214, 222, 230], PAPER_ = [236, 238, 239], TOPIC = ['pets', 'travel', 'cooking', 'computers', 'money'];

export function createStage(canvas, { calm = false, places, topics, names } = {}) {
  let view = null, geo = null;
  const pad = createPad(canvas, { calm, layout: () => { if (view) set(view, { instant: true }); }, draw }), { g, words, plate, font } = pad;

  /* ---------- where things stand ---------- */
  function measure(next) {
    const W = pad.W, H = pad.H, k = pad.k, small = pad.narrow, fs = small ? 11 : clamp(12.6 * k, 11.5, 22), two = next.maps.length > 1, m = small ? 6 : 14 * k, top = small ? 38 : clamp(50 * k, 40, 90);
    const geo = { W, H, k, small, fs, two, m, top, maps: [], st: [] };
    if (!two) {
      const sw = Math.round(W * (small ? .37 : .34)), y = top, h = H - y - m;
      geo.maps = [{ x: sw + m, y: m, w: W - sw - 2 * m, h: H - 2 * m }];
      const mem = next.stations[0]?.mem ? (small ? 36 : h * .15) : 0, tray = next.stations[0]?.tray ? h * (small ? .24 : .24) : 0, model = h * (small ? .27 : .22);
      const queue = h - mem - tray - model - (small ? 8 : 16 * k);
      geo.st = [{ x: m, w: sw - m, queue: { y, h: queue }, tray: { y: y + queue + 4, h: tray }, model: { y: y + queue + tray + (small ? 6 : 10 * k), h: model }, mem: { y: y + queue + tray + model + (small ? 8 : 14 * k), h: mem - 2 } }];
    } else {
      const cw = (W - 3 * m) / 2, sh = small ? 58 : clamp(H * .24, 70, 170), y = small ? 28 : top, mh = H - y - sh - 2 * m;
      for (const i of [0, 1]) {
        const x = m + i * (cw + m), sy = y + mh + m * .7, tw = cw * (small ? .46 : .52);
        geo.maps.push({ x, y, w: cw, h: mh });
        geo.st.push({ x, w: cw, queue: null, tray: { x, y: sy, w: tw, h: sh }, model: { x: x + tw + 6, y: sy, w: cw - tw - 6, h: sh }, mem: null });
      }
    }
    for (const s of geo.st) for (const part of ['queue', 'tray', 'model', 'mem']) if (s[part]) { s[part].x ??= s.x; s[part].w ??= s.w; }
    return geo;
  }
  const spot = (box, at) => { const s = geo.small, head = s ? (geo.two ? 17 : 21) : geo.fs * 2.4, side = s ? 8 : 20 * geo.k; return [box.x + side + at[0] * (box.w - 2 * side), box.y + head + at[1] * (box.h - head - (s ? 8 : 18 * geo.k))]; };
  const mouth = (i) => { const m = (geo.st[i] || geo.st[0]).model; return [m.x + m.w / 2, m.y + m.h / 2]; };

  /* where the cards of a station stand */
  function layCards(s, at, out) {
    const small = geo.small, ch = small ? 17 : clamp(geo.fs * 1.75, 19, 36), gap = small ? 3 : 5 * geo.k;
    if (at.queue) {
      const cols = small ? 2 : 3, w = (at.queue.w - gap * (cols - 1)) / cols, rows = Math.max(1, Math.floor((at.queue.h - (small ? 12 : geo.fs * 1.4)) / (ch + gap))), room = rows * cols;
      const shown = s.queue.length > room ? room - 1 : s.queue.length;
      s.queue.slice(0, shown).forEach((c, i) => out.push([c, { x: at.queue.x + (i % cols) * (w + gap), y: at.queue.y + Math.floor(i / cols) * (ch + gap), w, h: ch }, 'wait']));
      s.over = s.queue.length - shown ? { n: s.queue.length - shown, x: at.queue.x + (shown % cols) * (w + gap) + w / 2, y: at.queue.y + Math.floor(shown / cols) * (ch + gap) + ch / 2 } : null;
    }
    if (s.tray && at.tray) {
      const n = s.tray.size, cols = n > 4 ? 4 : n, rows = Math.ceil(n / cols), pl = small ? 3 : 6 * geo.k, foot = small ? 8 : 13 * geo.k, w = (at.tray.w - 2 * pl - gap * (cols - 1)) / cols, h = Math.min(ch, (at.tray.h - 2 * pl - foot - gap * (rows - 1)) / rows);
      s.slots = Array.from({ length: n }, (_, i) => ({ x: at.tray.x + pl + (i % cols) * (w + gap), y: at.tray.y + pl + Math.floor(i / cols) * (h + gap), w, h }));
      s.tray.cards.slice(0, n).forEach((c, i) => out.push([c, s.slots[i], 'tray']));
    }
    if (s.run) {
      const b = at.model, n = s.run.cards.length, cols = Math.min(n, 8), w = Math.min((b.w - 16) / Math.max(cols, 1) - 3, small ? 12 : 22 * geo.k), h = small ? 8 : 12 * geo.k;
      s.run.cards.forEach((c, i) => out.push([c, { x: b.x + 8 + (i % 8) * (w + 3), y: b.y + b.h - (small ? 20 : 28 * geo.k) - (n > 8 && i < 8 ? h + 2 : 0), w, h }, 'run']));
    }
    if (s.mem && at.mem) {
      const cols = small ? 2 : 4, w = (at.mem.w - gap * (cols - 1)) / cols, h = small ? 17 : Math.min(ch, at.mem.h - geo.fs * 1.5);
      s.mem.cards.slice(-cols).forEach((c, i) => out.push([c, { x: at.mem.x + i * (w + gap), y: at.mem.y + at.mem.h - h, w, h }, s.mem.lit === c.k ? 'hit' : 'mem']));
    }
  }

  /* ---------- a new picture ---------- */
  function set(next, { instant = false, fx = true } = {}) {
    view = next; if (!pad.W) return; const show = pad.begin(instant) && fx, q = !!next.quick, was = geo; geo = measure(next);
    const reshaped = was && was.two !== geo.two, go = ['glide', q ? 320 : 620], soon = ['out', q ? 140 : 260];
    next.stations.forEach((s, i) => {
      const at = geo.st[i], out = []; layCards(s, at, out);
      out.forEach(([c, box, where], n) => {
        const before = pad.get('c', `${s.k}:${c.k}`)?.it.where, [o] = pad.item('c', `${s.k}:${c.k}`, { ...c, where }, { x: box.x, y: box.y, w: box.w, h: box.h, a: 1 }, { all: [go[0], go[1], q ? 0 : Math.min(n * 30, 420)], a: soon }, { a: 0, y: box.y - (where === 'wait' ? 0 : 18) });
        /* under traffic the line moves up all the time: there the cards step, so that they never cross each other */
        if (q && where === 'wait' && before === 'wait') { Object.assign(o.now, { x: box.x, y: box.y }); delete o.tw.x; delete o.tw.y; }
      });
      if (s.run) pad.item('b', `${s.k}:${s.run.id}`, s, { p: s.run.at ?? 1 }, { p: ['line', s.run.ms || (q ? 200 : 900), q ? 0 : 380] }, { p: 0 });
      if (s.tray) pad.item('k', s.k, s, { v: s.tray.clock }, { v: ['line', q ? 90 : 900, q ? 0 : 300] }, { v: 0 });
    });
    next.maps.forEach((map, i) => {
      const box = geo.maps[i], from = mouth(i);
      pad.item('m', map.k, map, { x: box.x, y: box.y, w: box.w, h: box.h, a: 1 }, { all: go, a: ['out', 500] }, { a: 0 });
      map.pts.forEach(([t, by, lit, hole], n) => {
        const [x, y] = spot(box, places[by][t]);
        const [o, fresh] = pad.item('d', `${map.k}:${t}`, { by: map.by === null ? null : by, hole }, { x, y, lit: lit ? 1 : 0, a: 1 }, { x: ['glide', q ? 420 : 820, q ? 0 : 620 + Math.min(n * 24, 700)], y: ['glide', q ? 420 : 820, q ? 0 : 620 + Math.min(n * 24, 700)], a: ['out', 160, q ? 0 : 620 + Math.min(n * 24, 700)], lit: soon }, reshaped ? {} : { x: from[0], y: from[1], a: 0 });
        if (reshaped) Object.assign(o.now, { x, y }); else if (fresh && show) pad.ring([x, y], (q ? 10 : 15) * geo.k, q ? 430 : 1450 + Math.min(n * 24, 700), .5);
      });
      for (const p of map.pins || []) { const [x, y] = spot(box, p.at); pad.item('p', `${map.k}:${p.k}`, p, { x, y, a: 1 }, { x: ['glide', q ? 320 : 700], y: [q ? 'glide' : 'fall', q ? 320 : 700], a: soon }, { x: from[0], y: from[1], a: 0 }); }
      for (const l of map.lines || []) pad.item('l', `${map.k}:${l.pin}:${l.i}`, { ...l, map: map.k }, { p: 1, a: 1 }, { p: ['out', q ? 220 : 520, q ? 280 : 700], a: soon }, { p: 0, a: 1 });
    });
    if (next.flag) pad.item('f', next.flag.map, next.flag, { a: 1 }, { a: ['out', 200, q ? 0 : 500] }, { a: 0 });
    const old = pad.get('n', ''); if (next.count && old && old.it.text !== next.count.text) old.now.v = next.count.value;
    if (next.count) pad.item('n', '', next.count, { v: next.count.value, a: 1 }, { v: ['line', q ? 180 : 700], a: soon }, { a: 0 });
    pad.end(); if (next.jolt && show) pad.jolt(next.jolt);
  }

  /* ---------- words that do not lie on each other ---------- */
  let taken = [];
  const landed = (o) => !o.tw.x && !o.tw.y; // still on its way: no names yet
  const free = (x, y, w, h) => x >= 3 && y >= 2 && x + w <= geo.W - 3 && y + h <= geo.H - 2 && !taken.some((r) => x < r[0] + r[2] + 2 && x + w + 2 > r[0] && y < r[1] + r[3] + 1 && y + h + 1 > r[1]);
  const claim = (x, y, w, h) => taken.push([x, y, w, h]);
  /* a plate near (x, y): above, below, right or left of it, wherever there is room. Gives false when there is none */
  function sign(t, short, x, y, s, back, front, gap = 10) {
    for (const text of short && short !== t ? [t, short] : [t]) {
      font(700, s); const w = g.measureText(text).width + s * .95, h = s * 1.5;
      for (const [cx, cy] of [[x, y - gap - h / 2], [x, y + gap + h / 2], [x + gap + w / 2, y], [x - gap - w / 2, y], [clamp(x, w / 2 + 4, geo.W - w / 2 - 4), y - gap - h * 1.6], [clamp(x, w / 2 + 4, geo.W - w / 2 - 4), y + gap + h * 1.6], [clamp(x, w / 2 + 4, geo.W - w / 2 - 4), y - gap - h / 2], [clamp(x, w / 2 + 4, geo.W - w / 2 - 4), y + gap + h / 2]]) {
        if (!free(cx - w / 2, cy - h / 2, w, h)) continue;
        claim(cx - w / 2, cy - h / 2, w, h); plate(text, cx, cy, s, back, front); return true;
      }
    }
    return false;
  }
  const rect = (x, y, w, h, r, fill, line, lw = 1.2) => { g.beginPath(); g.roundRect(x, y, w, h, r); if (fill) { g.fillStyle = fill; g.fill(); } if (line) { g.lineWidth = lw; g.strokeStyle = line; g.stroke(); } };

  function draw() {
    if (!view || !geo) return; taken = []; const { fs, small, k } = geo;
    const maps = pad.all('m'), dots = pad.all('d'), pins = pad.all('p'), lines = pad.all('l');
    /* the maps: a sheet with soft ground under each topic */
    for (const o of maps) {
      const { x, y, w, h } = o.now, map = o.it, tone = map.by === null || map.by === undefined ? NONE : TONE[map.by]; g.globalAlpha = o.now.a;
      rect(x, y, w, h, 10 * k, rgba(tone, map.ghost ? .02 : .055), rgba(tone, map.answers ? .85 : .32), map.answers ? 2 : 1.1);
      if (map.ghost) { g.setLineDash([6, 6]); rect(x + 5, y + 5, w - 10, h - 10, 8 * k, null, rgba(tone, .5)); g.setLineDash([]); }
    }
    for (const o of maps) {
      const map = o.it, mine = dots.filter((d) => d.id.startsWith('d' + map.k + ':'));
      for (let t = 0; t < 5; t++) {
        const of = mine.filter((d) => topics[+d.id.split(':')[1]] === t && d.now.a > .5 && landed(d)); if (of.length < 3) continue;
        const cx = of.reduce((s, d) => s + d.now.x, 0) / of.length, cy = of.reduce((s, d) => s + d.now.y, 0) / of.length, r = (small ? 26 : 56 * k), shade = g.createRadialGradient(cx, cy, 0, cx, cy, r);
        shade.addColorStop(0, 'rgba(190,210,232,.11)'); shade.addColorStop(1, 'rgba(190,210,232,0)'); g.fillStyle = shade; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
      }
    }
    /* titles first: everything else keeps clear of them */
    for (const o of maps) {
      const map = o.it, { x, y, w } = o.now, s = small ? 11 : fs; g.globalAlpha = o.now.a;
      const title = small && map.short ? map.short : map.title, tw = words(title, x + 8, y + s * 1.25, 700, s, PAPER); claim(x + 8, y + s * .25, tw, s * 1.3);
      if (map.note) { font(700, s); const nw = g.measureText(map.note).width + s * .95; if (nw + tw + 26 < w) { claim(x + w - 7 - nw, y + s * .15, nw, s * 1.5); plate(map.note, x + w - 7, y + s * .9, s, map.answers ? PAPER : SHADE, map.answers ? INK : '#E3E8EC', 1); } }
    }
    /* lines from the questions to what they found */
    const at = (map, t) => dots.find((d) => d.id === `d${map}:${t}`), pinAt = (map, key) => pins.find((p) => p.id === `p${map}:${key}`);
    for (const o of lines) {
      const l = o.it, a = pinAt(l.map, l.pin), b = at(l.map, l.i); if (!a || !b) continue; const p = o.now.p; g.globalAlpha = o.now.a;
      g.strokeStyle = l.bad ? rgba(FAIL, l.best ? 1 : .7) : rgba([255, 214, 110], l.best ? .95 : .4); g.lineWidth = (l.best ? 2.4 : 1.2) * Math.max(.8, k); g.beginPath(); g.moveTo(a.now.x, a.now.y); g.lineTo(lerp(a.now.x, b.now.x, p), lerp(a.now.y, b.now.y, p)); g.stroke();
    }
    /* the sentences: a dot in the colour of the model that made its numbers */
    for (const d of dots) {
      const { x, y, lit, a } = d.now, tone = d.it.by === null ? NONE : TONE[d.it.by], r = (small ? 3 : 4.6 * k) * (1 + lit * .5); if (a < .02) continue;
      g.globalAlpha = a; if (d.it.hole) { g.setLineDash([3, 3]); g.strokeStyle = rgba(FAIL, 1); g.lineWidth = 1.8; g.beginPath(); g.arc(x, y, r + 2, 0, 7); g.stroke(); g.setLineDash([]); claim(x - r, y - r, r * 2, r * 2); continue; }
      g.fillStyle = rgba(tone, 1); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.lineWidth = 1.4; g.strokeStyle = 'rgba(6,11,17,.8)'; g.stroke();
      if (lit > .1) { g.strokeStyle = rgba(PAPER_, lit); g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, r + 3, 0, 7); g.stroke(); }
      claim(x - r, y - r, r * 2, r * 2);
    }
    /* the station parts */
    view.stations.forEach((s, i) => station(s, geo.st[i]));
    for (const o of pad.all('c')) card(o);
    for (const o of pins) pin(o);
    /* what was found, by name */
    for (const o of lines) { const l = o.it, b = at(l.map, l.i); if (!b || !l.text || o.now.p < .9 || !landed(b)) continue; g.globalAlpha = o.now.a; sign(l.text, l.short, b.now.x, b.now.y, small ? 11 : fs * .95, l.bad ? PINK : PAPER, l.bad ? BLOOD : INK, small ? 6 : 9 * k); }
    for (const o of pins) { if (!o.it.text || !landed(o)) continue; g.globalAlpha = o.now.a; sign(o.it.text, o.it.short, o.now.x, o.now.y - (small ? 9 : 15 * k), small ? 11 : fs, o.it.tone === 'bad' ? PINK : YELLOW, o.it.tone === 'bad' ? BLOOD : INK, 5); }
    for (const o of pad.all('f')) { const box = geo.maps[view.maps.findIndex((m) => m.k === o.it.map)]; if (!box) continue; g.globalAlpha = o.now.a; const s = small ? 11 : fs * 1.1; sign(o.it.text, o.it.short, box.x + box.w / 2, box.y + box.h / 2, s, PINK, BLOOD, 2) || plate(o.it.short || o.it.text, box.x + box.w / 2, box.y + box.h / 2, s, PINK, BLOOD); }
    /* what somebody says before it has a place on a map */
    if (view.says) { const box = geo.maps[0], s = small ? 11 : fs * 1.1, t = small ? view.says.short : view.says.text, y = box.y + (small ? 24 : 58 * k); g.globalAlpha = 1; const w = plate(t, box.x + box.w / 2, y, s, YELLOW, INK); claim(box.x + box.w / 2 - w / 2, y - s, w, s * 2); }
    /* the names of the topics, where nothing else is */
    if (!(small && geo.two)) for (const o of maps) {
      const map = o.it, mine = dots.filter((d) => d.id.startsWith('d' + map.k + ':') && d.now.a > .9 && landed(d)), s = small ? 11 : Math.max(11, fs * .9);
      for (let t = 0; t < 5; t++) {
        const of = mine.filter((d) => topics[+d.id.split(':')[1]] === t); if (of.length < 3) continue;
        const cx = of.reduce((n, d) => n + d.now.x, 0) / of.length, cy = of.reduce((n, d) => n + d.now.y, 0) / of.length; font(600, s); const w = g.measureText(TOPIC[t]).width;
        for (const [dx, dy] of [[0, 0], [0, -s * 1.7], [0, s * 1.7], [-w * .8, 0], [w * .8, 0], [0, -s * 3], [0, s * 3]]) {
          if (!free(cx + dx - w / 2, cy + dy - s * .7, w, s * 1.4)) continue;
          claim(cx + dx - w / 2, cy + dy - s * .7, w, s * 1.4); g.globalAlpha = o.now.a; words(TOPIC[t], cx + dx, cy + dy + s * .35, 600, s, '#A9B4BF', 'center'); break;
        }
      }
    }
    counter(); g.globalAlpha = 1;
  }

  function station(s, at) {
    const { fs, small, k } = geo, tone = TONE[s.by], busy = !!s.run;
    g.globalAlpha = 1;
    if (s.over) { const t = `+${s.over.n}`, size = small ? 11 : fs; words(t, s.over.x, s.over.y + size * .35, 700, size, PAPER, 'center'); }
    if (s.tray) {
      const b = at.tray; rect(b.x, b.y, b.w, b.h, 8 * k, 'rgba(255,255,255,.05)', 'rgba(215,228,240,.55)', 1.6);
      for (const slot of s.slots) rect(slot.x, slot.y, slot.w, slot.h, 4, 'rgba(6,11,17,.35)', 'rgba(215,228,240,.14)');
      /* the 5 ms of the tray */
      const o = pad.get('k', s.k), v = o ? o.now.v : 0, by = b.y + b.h - (small ? 6 : 9 * k), bw = b.w - 12;
      rect(b.x + 6, by, bw, small ? 3 : 4 * k, 2, 'rgba(215,228,240,.16)');
      if (v > 0) rect(b.x + 6, by, bw * Math.min(1, v), small ? 3 : 4 * k, 2, rgba(v >= 1 ? [255, 214, 110] : [215, 228, 240], 1));
    }
    const b = at.model, size = small ? 11 : fs;
    rect(b.x, b.y, b.w, b.h, 9 * k, busy ? rgba(tone, .2) : rgba(tone, .08), rgba(tone, busy ? 1 : .55), busy ? 2.2 : 1.4);
    const name = small && s.short ? s.short : s.name; words(name, b.x + 8, b.y + size * 1.35, 800, size, PAPER); claim(b.x + 8, b.y + size * .4, b.w - 16, size * 1.3);
    if (s.run) {
      const o = pad.get('b', `${s.k}:${s.run.id}`), p = o ? o.now.p : 1, y = b.y + b.h - (small ? 9 : 13 * k), w = b.w - 16, h = small ? 5 : 7 * k, start = s.run.share;
      rect(b.x + 8, y, w, h, 3, 'rgba(6,11,17,.55)');
      /* first the start, which every run pays, then the reading */
      rect(b.x + 8, y, w * Math.min(p, start), h, 3, 'rgba(215,228,240,.45)');
      if (p > start) rect(b.x + 8 + w * start, y, w * (p - start), h, 2, rgba(tone, 1));
      g.strokeStyle = 'rgba(6,11,17,.9)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(b.x + 8 + w * start, y - 2); g.lineTo(b.x + 8 + w * start, y + h + 2); g.stroke();
      if (!small && !geo.two && s.run.label) { const t = Math.max(11, fs * .9); font(600, t); if (g.measureText(s.run.label).width < b.w - 16 && b.h > 74 * k) words(s.run.label, b.x + 8, b.y + size * 2.7, 600, t, '#C4CED8'); }
    } else if (s.idle && !geo.two && b.h > size * 3.4) words(s.idle, b.x + 8, b.y + size * 2.8, 600, Math.max(11, fs * .9), '#A9B4BF');
    if (s.mem && at.mem) words((small && s.mem.short) || s.mem.title || 'memory', at.mem.x, at.mem.y + (small ? 12 : fs), 700, small ? 11 : fs * .95, SOFT);
  }

  function card(o) {
    const { x, y, w, h, a } = o.now, c = o.it, { fs, small, k } = geo; if (a < .02) return; g.globalAlpha = a;
    const inside = c.where === 'run', hit = c.where === 'hit';
    rect(x, y, w, h, 4 * k, inside ? rgba(PAPER_, .8) : hit ? YELLOW : c.bad ? PINK : 'rgba(226,236,246,.93)', c.q && !inside ? YELLOW : 'rgba(6,11,17,.5)', c.q && !inside ? 2 : 1);
    if (inside || h < 13) return; const size = small ? 11 : Math.min(fs, h * .62);
    const [t, s] = pad.fit(c.text, null, w - 5, size, 700); if (!t) return;
    font(700, s); g.fillStyle = hit ? INK : c.bad ? BLOOD : INK; g.textAlign = 'center'; g.fillText(t, x + w / 2, y + h / 2 + s * .36);
  }

  function pin(o) {
    const { x, y, a } = o.now, { k, small } = geo, r = small ? 5 : 8 * k; g.globalAlpha = a;
    const head = y - r * 1.7, fill = o.it.tone === 'bad' ? rgba(FAIL, 1) : YELLOW;
    g.fillStyle = 'rgba(6,11,17,.45)'; g.beginPath(); g.ellipse(x, y, r * .8, r * .3, 0, 0, 7); g.fill();
    g.fillStyle = fill; g.strokeStyle = 'rgba(6,11,17,.85)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x - r * 1.1, head + r * .5, x - r, head); g.arc(x, head, r, Math.PI, 0); g.quadraticCurveTo(x + r * 1.1, head + r * .5, x, y); g.fill(); g.stroke();
    g.fillStyle = INK; g.beginPath(); g.arc(x, head, r * .36, 0, 7); g.fill(); claim(x - r, head - r, r * 2, y - head + r);
  }

  function counter() {
    const o = pad.get('n', ''); if (!o) return; const { fs, small, k, two } = geo, n = o.it, x = small ? 8 : 16 * k;
    g.globalAlpha = o.now.a; const big = small ? 19 : two ? fs * 1.8 : fs * 2.2, value = Math.round(o.now.v).toLocaleString('en-US');
    const w = words(value, x, small ? 21 : big * 1.05, 800, big, n.bad ? PINK : PAPER);
    const label = small && n.short ? n.short : n.text, s = small ? 11 : fs;
    if (two) words(label, x + w + 8, small ? 20 : big * 1.05, 700, s, '#C4CED8'); else words(label, x, small ? 34 : big * 1.05 + s * 1.35, 700, s, '#C4CED8');
  }

  return { ...pad.stage, set };
}
