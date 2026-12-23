/* The picture of this lab. story.js and live.js run the small cluster (cluster.js), and scene() says where everything
   stands. Drawn only here: the card with what is wanted (a stencil), its outlines that fly over and lie down on the pods,
   the pods as small containers on three shelves, the robot with one eye and its bar of light, the wire with its messages,
   the visitors that fall on every pod that answers, the two lines that the number of pods never crosses, and the chart. */
import { createStage as board } from '../../board.js';
import { EASE, FAIL, GOOD, INK, PAPER, SHADE, SOFT, YELLOW, PINK, BLOOD, SET, blend, clamp, lerp, rgba } from '../../ink.js';
import { at as along } from '../../geom.js';

/* ---------- where things stand, on a laptop and on a phone, in a story and under traffic ---------- */
const WIDE = { size: [14, 7], card: [.18, .3, 3.3, 3.9], bot: [4.5, 5.1], area: [5.55, 6.15], base: [2.55, 4.35, 6.15], gauge: [12.1, .56, 1, 6.15], count: [8.65, .5], wire: [6.3, 1.02], slot: 1.75 };
const WIDE_LIVE = { ...WIDE, card: [.18, .15, 3.3, 3.55], bot: [4.2, 4.12], base: [1.9, 3.34, 4.78], gauge: [12.1, .56, .75, 4.78], count: [8.65, .42], chart: [1.25, 5.62, 11.9, 1.05], wire: [4.85, .44], slot: 1.1 };
const PHONE = { size: [8, 6], card: [.05, .08, 2.15, 3.35], bot: [1.12, 4.58], area: [2.36, 4.5], base: [2.15, 3.85, 5.55], gauge: [7.2, .42, .95, 5.55], count: [4.6, .42], wire: [3.1, .9], slot: 1.6 };
const PHONE_LIVE = { ...PHONE, card: [.05, .05, 2.15, 3.05], bot: [1.12, 3.86], base: [1.68, 2.94, 4.2], gauge: [7.2, .42, .8, 4.2], count: [4.6, .38], chart: [.55, 5.17, 6.9, .66], wire: [2.5, .86] };

/* the colour of an image: a new version of the shop has another one, the blog keeps its own */
export const version = (image) => +(image.match(/:(\d+)/)?.[1] ?? 1);
const tint = (image) => (image.startsWith('blog') ? SET[1] : SET[[0, 2, 3, 5][(version(image) - 1) % 4]]);
const broken = (image) => image.endsWith('broken');

/* c: the cluster as it is right now (it is copied: the system goes on). x: what this moment adds:
     robot: 0..3   laid: what lay() gives, when the outlines lie on the pods   sweep: { id, names }   msgs: [{ k, text, p, lost }]
     wire: 'on' | 'cut'   sad   say: words under the robot   limits: true   timer: 0..1   chart: { points, now }   down: names */
export function scene(c, x = {}) {
  const nodes = c.nodes.map((n) => ({ ...n })), pods = c.pods.map((p) => ({ name: p.name, app: p.deployment, image: p.image, node: p.node, slot: p.slot, status: p.status, age: p.age })), wants = ['shop', 'blog'].map((n) => ({ ...c.want(n) })).filter((w) => w.image);
  const shop = wants.find((w) => w.name === 'shop'), ready = pods.filter((p) => p.app === 'shop' && p.status === 'Ready').length;
  return (room) => {
    const n = room.narrow, live = !!x.live, L = n ? (live ? PHONE_LIVE : PHONE) : (live ? WIDE_LIVE : WIDE), [ax, aw] = L.area, cap = nodes[0].room, gapY = L.base[1] - L.base[0];
    const slotW = Math.min(L.slot, aw / cap), shelfW = slotW * cap + .2, x0 = ax + (aw - shelfW) / 2 + .1, podW = Math.min(slotW * .84, 1.4), podH = Math.min(n ? .98 : 1.08, gapY * .62);
    const spot = (node, slot) => { const i = nodes.findIndex((q) => q.name === node); return [x0 + slot * slotW + (slotW - podW) / 2, L.base[i] - podH]; };
    const trays = [], put = (k, at, size, more) => trays.push({ k, look: 'none', at, size, ...more });
    nodes.forEach((node, i) => put(`n:${node.name}`, [x0 - .1, L.base[i]], [shelfW, .2], { node: { name: node.name, down: node.down, no: i + 1 } }));
    /* pods: on their shelf, or waiting above the shelves for a place */
    let waiting = 0;
    for (const p of pods) {
      const at = p.node ? spot(p.node, p.slot) : [x0 + waiting++ * podW * .55, L.base[0] - podH - (n ? .72 : .8)];
      const size = p.node ? [podW, podH] : [podW * .5, podH * .5], tag = x.laid?.fate[p.name];
      put(`p:${p.name}`, at, size, { pod: { ...p, press: x.press ? `pod:${p.name}` : undefined, tag: live ? null : p.status === 'Failed' ? (tag ? 'no outline' : 'dead') : tag === 'goes' ? 'no outline' : tag === 'needed' ? 'still needed' : p.status === 'Starting' && p.age >= 3 ? 'no answer' : null } });
    }
    /* the wish: one outline for each pod that is wanted. In a look it lies on its pod, or on the place where one is going to grow */
    const [cx, cy, cw, ch] = L.card, lines = [], jobs = [];
    let top = cy + (n ? .63 : .64);
    for (const w of wants) {
      const main = w.name === 'shop', cols = main ? (w.replicas <= 3 ? 3 : 4) : 4, rows = main ? Math.max(1, Math.ceil(w.replicas / cols)) : 1;
      const cellW = (cw - .24) / cols, cellH = Math.min(n ? .62 : .72, main ? (live ? (n ? 1.38 : 1.82) : (n ? 1 : 1.2)) / rows : n ? .46 : .55), laid = x.laid?.names.includes(w.name) ? x.laid.targets[w.name] : null;
      const label = main ? top + (n ? .27 : .34) : top + (n ? .2 : .26), first = main ? label + (n ? .1 : .16) : top;
      lines.push({ name: w.name, image: w.image, replicas: w.replicas, y: label, short: n && !main && w.replicas === 1 });   // on a phone its outline stands beside the name
      for (let i = 0; i < w.replicas; i++) {
        const home = main ? [cx + .12 + (i % cols) * cellW + cellW * .07, first + Math.floor(i / cols) * cellH + cellH * .07] : [cx + cw - .12 - cellW * .93, top + cellH * .05], size = [cellW * .86, cellH * .86], t = laid?.[i];
        let at = home, big = size;
        if (t) {
          /* on its pod, or on the free place where one is going to grow. A place that another pod still has: it waits beside the shelves */
          if (t.node && !pods.some((p) => p.node === t.node && p.slot === t.slot && p.name !== t.pod)) { const q = spot(t.node, t.slot); at = [q[0] - .06, q[1] - .06]; big = [podW + .12, podH + .12]; }
          else jobs.push(`o:${w.name}:${i}`);
        }
        put(`o:${w.name}:${i}`, at, big, { outline: { image: w.image, home, homeSize: size, on: !!t, empty: !!(t && !pods.some((p) => p.name === t.pod)) } });
      }
      top = first + rows * cellH + (n ? .12 : .2);
    }
    const jw = podW * .62, jh = Math.min(podH * .7, (L.base[2] - L.base[0] + podH) / Math.max(1, jobs.length));
    /* each beside the shelf where its pod will grow. When there are many, one column */
    const rows = jobs.map((k) => { const [, name, i] = k.split(':'); return nodes.findIndex((q) => q.name === x.laid.targets[name][+i].node); }), few = rows.every((r, j) => r >= 0 && rows.filter((q) => q === r).length <= 2);
    trays.forEach((t) => {
      const j = jobs.indexOf(t.k); if (j < 0) return; const two = few && rows.filter((q) => q === rows[j]).length > 1, h = few ? podH * (two ? .46 : .7) : jh * .86;
      t.at = [x0 - .16 - jw, few ? L.base[rows[j]] - podH + (two ? rows.slice(0, j).filter((q) => q === rows[j]).length * podH * .54 : podH * .15) : L.base[0] - podH + j * jh]; t.size = [jw, h];
    });
    put('card', [cx, cy], [cw, ch], { card: { lines } });
    put('bot', L.bot, [0, 0], { bot: true });
    const msgs = x.msgs || [];
    for (const m of msgs) put(`m:${m.k}`, L.wire, [0, 0], { msg: m });
    const max = shop.replicas + shop.surge, min = Math.max(0, shop.replicas - shop.unavailable), mine = pods.filter((p) => p.app === 'shop');
    const gauge = { pods: mine.map((p) => ({ name: p.name, status: p.status, image: p.image })), max, min, limits: !!x.limits, wanted: shop.replicas };
    return {
      size: L.size, quick: live, trays, labels: [],
      night: { L, live, narrow: n, robot: x.robot, wire: x.wire, sad: !!x.sad, say: x.say, sweep: x.sweep, gauge, ready, wanted: shop.replicas, min, timer: x.timer, chart: x.chart, box: [x0, shelfW], top: L.base[0] - podH, down: nodes.filter((q) => q.down).map((q) => q.name), ask: x.ask },
    };
  };
}

/* ---------- drawing ---------- */
const rect = (api, o) => { const c = o.now; return { x: api.X(c.x), y: api.Y(c.y), w: api.U(c.w), h: api.V(c.h) }; };
const unit = (api) => Math.min(api.U(1), api.V(1) * 1.1);
const night = [16, 28, 41];
const round = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); };

function shelf(api, o) {
  const { g, pad, words, fs } = api, r = rect(api, o), node = o.it.node, k = pad.k, d = clamp(r.h * .8, 5, 14), h = Math.max(fs * 1.3, r.h * .95);
  g.globalAlpha = o.now.a;
  pad.path([r.x, r.y], [r.x + r.w, r.y], [r.x + r.w + d, r.y - d * .6], [r.x + d, r.y - d * .6]); g.fillStyle = node.down ? '#2A1D1F' : '#2B4259'; g.fill();
  g.fillStyle = node.down ? '#1C1517' : '#1B2C3D'; g.fillRect(r.x, r.y, r.w, h);
  g.fillStyle = node.down ? rgba(FAIL, .8) : 'rgba(150,184,218,.45)'; g.fillRect(r.x, r.y, r.w, 1.5 * Math.max(1, k));
  /* its name stands on the front of the plank */
  words(node.down ? `node ${node.no}${pad.narrow ? '' : ' is'} down` : `node ${node.no}`, pad.narrow ? r.x + r.w - 5 : r.x + 6 * k, r.y + h * .5 + fs * .36, 700, fs * .94, node.down ? rgba(FAIL) : SOFT, pad.narrow ? 'right' : 'left');
  g.globalAlpha = 1;
}
function card(api, o) {
  const { g, pad, words, fs, X, Y } = api, r = rect(api, o), k = pad.k;
  g.fillStyle = 'rgba(3,7,11,.45)'; round(g, r.x + 3 * k, r.y + 5 * k, r.w, r.h, 9); g.fill();
  round(g, r.x, r.y, r.w, r.h, 9); const f = g.createLinearGradient(0, r.y, 0, r.y + r.h); f.addColorStop(0, '#2C4056'); f.addColorStop(1, '#223347'); g.fillStyle = f; g.fill(); g.strokeStyle = 'rgba(170,198,226,.4)'; g.lineWidth = 1.2; g.stroke();
  /* a pin that holds it */
  g.fillStyle = '#C8553F'; g.beginPath(); g.arc(r.x + r.w / 2, r.y + 2, Math.max(3, 4 * k), 0, 7); g.fill();
  words(pad.narrow ? 'Mia wants' : 'Mia wants', r.x + r.w / 2, r.y + fs * 1.55, 800, fs * 1.08, PAPER, 'center');
  for (const l of o.it.card.lines) {
    const y = Y(l.y), T = tint(l.image), x = r.x + 9 * k, z = fs * .96;
    g.fillStyle = rgba(T); round(g, x, y - z * .72, z * .72, z * .72, 2); g.fill();
    const text = `${l.short ? '' : `${l.replicas} × `}${l.image.replace('-broken', '')}`;
    words(text, x + z * 1.02, y, 700, z, PAPER);
    if (broken(l.image)) { pad.font(700, z); const w = g.measureText(text).width; crack(g, x - 1, y - z * .74, z * .76, z * .76, FAIL); if (!pad.narrow && l.replicas) words('broken', x + z * 1.3 + w, y, 700, z * .92, rgba(FAIL)); }
  }
}
function crack(g, x, y, w, h, color) {
  g.strokeStyle = rgba(color); g.lineWidth = Math.max(1.3, Math.min(w, h) * .07); g.beginPath();
  g.moveTo(x + w * .62, y); g.lineTo(x + w * .42, y + h * .3); g.lineTo(x + w * .6, y + h * .52); g.lineTo(x + w * .36, y + h * .72); g.lineTo(x + w * .46, y + h); g.stroke();
}
/* a pod: a small container. Growing from the floor while it starts, lit when it answers, fallen when it is dead */
function pod(api, o) {
  const { g, pad, fs } = api, p = o.it.pod, r = rect(api, o), a = o.now.a, grow = o.now.grow ?? 1, lit = o.now.lamp ?? 0, dead = o.now.dead ?? 0, silent = p.status === 'Starting' && p.age >= 3, waits = p.status === 'Pending';
  if (a < .02 || r.w < 4) return;
  const T = tint(p.image), H = Math.max(3, r.h * (.34 + .66 * grow)), W = r.w * (.72 + .28 * grow);
  g.save(); g.globalAlpha = a; g.translate(r.x + r.w / 2, r.y + r.h); if (dead > .01) { g.translate(0, -W * .07 * dead); g.rotate(-.17 * dead); }
  if (p.press !== undefined) pad.hit(p.press, r.x, r.y, r.w, r.h);
  g.fillStyle = 'rgba(3,7,11,.4)'; g.beginPath(); g.ellipse(0, 1, W * .56, Math.max(2, r.h * .06), 0, 0, 7); g.fill();
  const x = -W / 2, y = -H, d = Math.min(W * .1, 8), body = dead > .5 ? [150, 62, 52] : silent || waits ? [66, 80, 96] : blend(night, T, lerp(.3, .92, lit));
  /* top and side give it a body */
  pad.path([x, y], [x + d, y - d * .6], [x + W + d * .2, y - d * .6], [x + W, y]); g.fillStyle = rgba(blend(body, [255, 255, 255], .22)); g.fill();
  round(g, x, y, W, H, 4); g.fillStyle = rgba(blend(body, night, lit > .5 ? 0 : .12)); g.fill();
  if (p.status === 'Starting' && !silent) { const level = H * clamp(.16 + .42 * p.age, 0, 1); g.save(); round(g, x, y, W, H, 4); g.clip(); g.fillStyle = rgba(T, .42); g.fillRect(x, -level, W, level); g.restore(); }
  g.strokeStyle = lit > .5 ? 'rgba(20,40,60,.22)' : 'rgba(170,200,230,.16)'; g.lineWidth = 1; g.beginPath(); for (let i = 1; i < 6; i++) { g.moveTo(x + W * i / 6, y + 3); g.lineTo(x + W * i / 6, -3); } g.stroke();
  round(g, x, y, W, H, 4); g.strokeStyle = dead > .5 ? rgba(FAIL) : waits || (p.status === 'Starting' && !silent) ? rgba(T, .9) : silent ? 'rgba(170,190,210,.8)' : rgba(blend(T, [255, 255, 255], .35)); g.lineWidth = 1.6; if (waits) g.setLineDash([4, 4]); g.stroke(); g.setLineDash([]);
  if (silent) crack(g, x + W * .12, y, W * .7, H, FAIL);
  if (dead > .5) pad.cross(0, y + H * .4, Math.min(W, H) * .2);
  /* the name of the pod, and the lamp that says: I answer */
  if (grow > .7) {
    const short = p.name.split('-')[1], z = clamp(H * .24, 10.8, 14.5 * Math.max(1, pad.k)); pad.font(700, z); const text = !pad.narrow && g.measureText('shop-00').width < r.w - 6 ? p.name : short;
    const ty = -H * (dead > .5 ? .14 : .2); g.textAlign = 'center'; g.lineJoin = 'round';
    if (lit > .5 && dead < .5) { g.fillStyle = INK; } else { g.lineWidth = z * .24; g.strokeStyle = 'rgba(6,11,17,.85)'; g.strokeText(text, 0, ty); g.fillStyle = PAPER; }
    g.fillText(text, 0, ty);
    const lr = clamp(W * .11, 2.6, 8 * Math.max(1, pad.k)), ly = y + lr + 3;
    if (dead < .5) { g.fillStyle = 'rgba(6,11,17,.75)'; g.beginPath(); g.arc(0, ly, lr + 1.8, 0, 7); g.fill(); g.fillStyle = lit > .5 ? rgba(GOOD) : '#41505F'; g.beginPath(); g.arc(0, ly, lr, 0, 7); g.fill(); if (lit > .5) { g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.arc(-lr * .3, ly - lr * .3, lr * .35, 0, 7); g.fill(); } }
    /* three dots go round while it starts */
    if (p.status === 'Starting' && !silent && !pad.narrow) for (let i = 0; i < 3; i++) { const q = pad.calm ? i / 3 : pad.time * 1.1 + i / 3; g.fillStyle = rgba(PAPER, .5 + .15 * i); g.beginPath(); g.arc(Math.cos(q * Math.PI * 2) * lr * 2, ly + Math.sin(q * Math.PI * 2) * lr * .9, 1.6, 0, 7); g.fill(); }
  }
  g.restore();
}
/* an outline of the wish: white on the card, yellow while it lies on the shelves */
function outline(api, o) {
  const { g, pad } = api, r = rect(api, o), t = o.it.outline, T = tint(t.image), away = o.now.out ?? (t.on ? 1 : 0);
  if (r.w < 3) return; g.save(); g.globalAlpha = o.now.a;
  round(g, r.x, r.y, r.w, r.h, 5);
  if (away < .5) { g.fillStyle = rgba(T, .2); g.fill(); g.save(); g.clip(); g.strokeStyle = rgba(T, .55); g.lineWidth = 1.4; g.beginPath(); for (let q = -r.h; q < r.w; q += 7 * Math.max(.8, pad.k)) { g.moveTo(r.x + q, r.y + r.h); g.lineTo(r.x + q + r.h, r.y); } g.stroke(); g.restore(); if (broken(t.image)) crack(g, r.x + r.w * .15, r.y, r.w * .7, r.h, FAIL); round(g, r.x, r.y, r.w, r.h, 5); }
  else if (t.empty) { g.fillStyle = 'rgba(255,198,40,.14)'; g.fill(); }
  g.setLineDash([5 * Math.max(.8, pad.k), 3.5 * Math.max(.8, pad.k)]); g.lineDashOffset = away > .5 && !pad.calm ? -pad.time * 9 : 0; g.strokeStyle = away > .5 ? YELLOW : 'rgba(236,238,239,.85)'; g.lineWidth = away > .5 ? 2.4 : 1.5; g.stroke(); g.setLineDash([]);
  g.restore();
}
/* the holes that stay on the card when the outlines are away */
function holes(api, all) {
  const { g, X, Y, U, V } = api;
  for (const o of all) if (o.it.outline && !o.gone) { const t = o.it.outline; round(g, X(t.home[0]), Y(t.home[1]), U(t.homeSize[0]), V(t.homeSize[1]), 5); g.fillStyle = 'rgba(6,12,19,.5)'; g.fill(); g.strokeStyle = 'rgba(170,198,226,.18)'; g.lineWidth = 1; g.stroke(); }
}
/* the robot: an ear for the wire (v0, v3), and from v1 on one eye */
function robot(api, o, look) {
  const { g, pad, words, view, fs, X, Y } = api, n = view.night, s = size(api), x = X(o.now.x), y = Y(o.now.y), eye = n.robot > 0, sad = o.now.sad ?? 0;
  const W = s * .92, breathe = pad.calm ? 0 : Math.sin(pad.time * 2.1) * s * .012;
  g.save(); g.translate(x, y);
  g.fillStyle = 'rgba(3,7,11,.45)'; g.beginPath(); g.ellipse(0, s * .64, W * .62, s * .09, 0, 0, 7); g.fill();
  /* body */
  round(g, -W * .36, s * .14, W * .72, s * .46, s * .14); g.fillStyle = '#3B5875'; g.fill(); g.strokeStyle = 'rgba(190,214,236,.55)'; g.lineWidth = 1.3; g.stroke();
  g.fillStyle = '#213447'; round(g, -W * .18, s * .25, W * .36, s * .16, s * .05); g.fill();
  /* head: it hangs when it waits for nothing */
  g.translate(0, sad * s * .1 + breathe); g.rotate(sad * .2);
  const hw = W, hh = s * .68, hy = -s * .56;
  /* the antenna catches messages */
  g.strokeStyle = '#8FA9C2'; g.lineWidth = Math.max(1.5, s * .045); g.beginPath(); g.moveTo(hw * .2, hy); g.quadraticCurveTo(hw * .24 + sad * s * .2, hy - s * .24, hw * .2 + sad * s * .34, hy - s * (.34 - .28 * sad)); g.stroke();
  g.fillStyle = n.wire === 'on' ? rgba([190, 222, 248]) : '#6D8298'; g.beginPath(); g.arc(hw * .2 + sad * s * .34, hy - s * (.34 - .28 * sad), s * .075, 0, 7); g.fill();
  round(g, -hw / 2, hy, hw, hh, s * .2); const f = g.createLinearGradient(0, hy, 0, hy + hh); f.addColorStop(0, '#5B7D9E'); f.addColorStop(1, '#41607E'); g.fillStyle = f; g.fill(); g.strokeStyle = 'rgba(210,228,244,.7)'; g.stroke();
  const ey = hy + hh * .46, R = s * .23;
  if (!eye) {
    /* no eye: a shut lid, and a mouth */
    g.fillStyle = '#2A4056'; g.beginPath(); g.arc(0, ey - s * .02, R, 0, 7); g.fill();
    g.strokeStyle = '#C6D7E6'; g.lineWidth = Math.max(1.6, s * .05); g.beginPath(); g.arc(0, ey - s * .12, R * .72, Math.PI * .22, Math.PI * .78); g.stroke();
    g.beginPath(); for (const i of [-.4, 0, .4]) { g.moveTo(R * i, ey - s * .12 + R * .72); g.lineTo(R * i * 1.25, ey - s * .12 + R * .98); } g.stroke();
  } else {
    const open = o.now.open ?? 1, looking = look ? 1 : 0, dx = look ? clamp((look[0] - x) / (s * 9), -1, 1) * R * .34 : 0, dy = look ? clamp((look[1] - y) / (s * 6), -1, 1) * R * .3 : R * .06;
    g.save(); g.translate(0, ey); g.scale(1, Math.max(.08, open));
    g.fillStyle = '#F4F7F9'; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill();
    g.fillStyle = INK; g.beginPath(); g.arc(dx, dy, R * .5, 0, 7); g.fill();
    g.fillStyle = '#FFFFFF'; g.beginPath(); g.arc(dx - R * .16, dy - R * .18, R * .15, 0, 7); g.fill();
    g.strokeStyle = looking ? YELLOW : '#1B2C3D'; g.lineWidth = Math.max(2, s * .06); g.beginPath(); g.arc(0, 0, R, 0, 7); g.stroke();
    g.restore();
    /* v1 and v2: a ring that fills up until the next look */
    if (n.timer !== undefined && n.timer !== null) { g.strokeStyle = 'rgba(236,238,239,.75)'; g.lineWidth = Math.max(2, s * .05); g.beginPath(); g.arc(0, ey, R + s * .09, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(n.timer, .001, 1)); g.stroke(); }
  }
  g.strokeStyle = '#D6E3EF'; g.lineWidth = Math.max(1.4, s * .04); g.beginPath();
  const my = hy + hh * .82; if (sad > .5) g.arc(0, my + s * .1, s * .14, Math.PI * 1.25, Math.PI * 1.75); else { g.moveTo(-s * .09, my); g.lineTo(s * .09, my); } g.stroke();
  g.restore();
  if (n.say) { const z = clamp(fs * .96, 10.8, 18 * pad.k); words(n.say, clamp(x, 62 * pad.k, pad.W - 62), y + s * .64 + z * 1.25, 700, z, PAPER, 'center'); }
  /* three dots: it waits */
  if (sad > .5) { const bx = x - W * .9, by = y - s * .7; g.fillStyle = PAPER; round(g, bx - s * .3, by - s * .17, s * .6, s * .34, s * .15); g.fill(); g.beginPath(); g.moveTo(bx + s * .14, by + s * .15); g.lineTo(bx + s * .36, by + s * .3); g.lineTo(bx + s * .28, by + s * .1); g.fill(); for (let i = -1; i <= 1; i++) { g.globalAlpha = pad.calm ? 1 : .35 + .65 * Math.max(0, Math.sin(pad.time * 3 - i)); g.fillStyle = INK; g.beginPath(); g.arc(bx + i * s * .15, by, s * .045, 0, 7); g.fill(); } g.globalAlpha = 1; }
}
/* where the ball of the antenna is, seen from the middle of the robot */
const size = (api) => unit(api) * (api.view.night.narrow ? 1.05 : 1);
function antenna(api) {
  const s = size(api), sad = api.pad.get('t', 'bot')?.now.sad ?? 0, x = s * (.92 * .2 + sad * .34), y = -s * (.56 + .34 - .28 * sad), a = sad * .2;
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a) + sad * s * .1];
}
/* the wire on which the cluster tells what happened */
function wirePath(api) {
  const { view, X, Y } = api, n = view.night, a = [X(n.L.wire[0]), Y(n.L.wire[1])], tip = antenna(api), b = [X(n.L.bot[0]) + tip[0], Y(n.L.bot[1]) + tip[1]], s = unit(api);
  return [a, [a[0] - (a[0] - b[0]) * .65, a[1] - s * .15], [b[0] + (a[0] - b[0]) * .25, b[1] - s * 1.1], b];
}
function wire(api) {
  const { g, pad, view } = api, n = view.night; if (!n.wire) return; const c = wirePath(api), cut = n.wire === 'cut', k = Math.max(.8, pad.k);
  const bez = (from, to) => { g.beginPath(); for (let i = 0; i <= 24; i++) { const [px, py] = along(c, lerp(from, to, i / 24)); if (i) g.lineTo(px, py); else g.moveTo(px, py); } };
  for (const [a, b] of cut ? [[0, .42], [.58, 1]] : [[0, 1]]) {
    bez(a, b); g.lineCap = 'round'; g.lineWidth = 6 * k; g.strokeStyle = 'rgba(5,10,15,.9)'; g.stroke(); g.lineWidth = 2.6 * k; g.strokeStyle = cut ? 'rgba(255,122,102,.8)' : 'rgba(150,190,228,.75)'; g.stroke(); g.lineCap = 'butt';
  }
  if (cut) { for (const t of [.42, .58]) { const [px, py] = along(c, t); g.strokeStyle = rgba(FAIL); g.lineWidth = 1.6; g.beginPath(); for (const [dx, dy] of [[-6, 7], [1, 9], [7, 5]]) { g.moveTo(px, py); g.lineTo(px + dx * k, py + dy * k); } g.stroke(); } const [mx, my] = along(c, .5); pad.cross(mx, my, 8 * k); }
  else if (!pad.calm) pad.current(() => bez(0, 1), .5, 1.6 * k);
  if (!pad.narrow) pad.words('the wire', c[0][0] + 6 * k, c[0][1] + api.fs * .35, 600, api.fs * .94, cut ? rgba(FAIL) : SOFT);
}
function message(api, o) {
  const { g, pad, fs } = api, m = o.it.msg; if (!api.view.night.wire) return; const c = wirePath(api), stop = m.lost ? .42 : 1, p = Math.min(o.now.p ?? 1, stop), [x, y] = along(c, p);
  if (m.lost && (o.now.p ?? 1) >= .42) { if (!o.burst) { o.burst = true; pad.burst(x, y, 9); } return; }
  g.globalAlpha = o.now.a; const e = 8 * Math.max(.85, pad.k); pad.light(m.lost ? 'fail' : 'ask', x, y, e * 2.2, .7);
  g.fillStyle = '#F4F7F9'; g.fillRect(x - e, y - e * .65, e * 2, e * 1.3); g.strokeStyle = INK; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x - e, y - e * .65); g.lineTo(x, y + e * .1); g.lineTo(x + e, y - e * .65); g.stroke();
  if (m.text) { pad.font(700, fs * .98); const w = g.measureText(m.text).width + fs; pad.plate(m.text, clamp(x + e * 1.6 + w / 2, w / 2 + 4, pad.W - w / 2 - 4), y - e * .2, fs * .98, '#F4F7F9', INK); }
  g.globalAlpha = 1;
}
/* the bar of light: from the eye to what the look is about */
function sweep(api, all, st) {
  const { g, pad, view, X, Y, U } = api, n = view.night, look = n.sweep; if (!look) { st.id = null; return null; }
  if (st.id !== look.id) { st.id = look.id; st.at = pad.time; }
  const t = pad.calm ? 1 : clamp((pad.time - st.at) * 1000 / (look.ms || 700), 0, 1), bot = all.find((o) => o.key === 'bot'); if (!bot) return null;
  const s = unit(api), ex = X(bot.now.x), ey = Y(bot.now.y) - s * .25, shelves = all.filter((o) => o.it.node), top = Y(n.top) - 10, low = Y(n.L.base[2]) + 3;
  if (look.places) {
    /* v3: only one place, the pods of the name it was told. One beam, one frame around them */
    const found = all.filter((o) => o.it.pod && !o.gone && o.it.pod.node && look.places.includes(o.it.pod.app)).map((o) => rect(api, o)); if (!found.length) return null;
    const x1 = Math.min(...found.map((r) => r.x)) - 7, y1 = Math.min(...found.map((r) => r.y)) - 7, x2 = Math.max(...found.map((r) => r.x + r.w)) + 7, y2 = Math.max(...found.map((r) => r.y + r.h)) + 5, aim = [(x1 + x2) / 2, (y1 + y2) / 2];
    if (t < 1) { const f = g.createLinearGradient(ex, ey, aim[0], aim[1]); f.addColorStop(0, 'rgba(255,198,40,.46)'); f.addColorStop(1, 'rgba(255,198,40,.1)'); pad.path([ex, ey], [x1, y1], [x1, y2]); g.fillStyle = f; g.fill(); g.fillStyle = 'rgba(255,198,40,.12)'; round(g, x1, y1, x2 - x1, y2 - y1, 7); g.fill(); }
    g.strokeStyle = YELLOW; g.lineWidth = 2.2; const q = Math.min(x2 - x1, y2 - y1) * .22; g.beginPath(); for (const [cx, cy, dx, dy] of [[x1, y1, 1, 1], [x2, y1, -1, 1], [x1, y2, 1, -1], [x2, y2, -1, -1]]) { g.moveTo(cx + dx * q, cy); g.lineTo(cx, cy); g.lineTo(cx, cy + dy * q); } g.stroke();
    return t < 1 ? aim : null;
  }
  if (!shelves.length || t >= 1) return null;
  const x0 = X(n.box[0]) - 14, x1 = X(n.box[0] + n.box[1]) + 4, x = lerp(x0, x1, EASE.glide(t)), w = Math.max(16, U(.34)), a = t > .86 ? (1 - t) / .14 : Math.min(1, t * 9);
  g.save(); g.globalAlpha = a;
  const f = g.createLinearGradient(ex, ey, x, (top + low) / 2); f.addColorStop(0, 'rgba(255,198,40,.34)'); f.addColorStop(1, 'rgba(255,198,40,.05)'); pad.path([ex, ey], [x, top], [x, low]); g.fillStyle = f; g.fill();
  const b = g.createLinearGradient(x - w, 0, x + w * .25, 0); b.addColorStop(0, 'rgba(255,198,40,0)'); b.addColorStop(1, 'rgba(255,198,40,.5)'); g.fillStyle = b; g.fillRect(x - w, top, w * 1.25, low - top); g.fillStyle = YELLOW; g.fillRect(x + w * .25, top, 2.2, low - top);
  g.restore(); return [x, (top + low) / 2];
}
/* visitors: a small light to every pod that answers. When nobody does, they burst */
function visitors(api, all, st) {
  const { g, pad, X, Y, V, view } = api, n = view.night, k = Math.max(.8, pad.k);
  for (const o of all) {
    const p = o.it.pod; if (!p || o.gone || p.status !== 'Ready' || (o.now.lamp ?? 0) < .9) continue;
    const r = rect(api, o), seed = (+p.name.split('-')[1] * .37) % 1, q = pad.calm ? .55 : (pad.time * .8 + seed) % 1, fall = V(.44), x = r.x + r.w * (.5 + .16 * Math.sin(seed * 20)), y = r.y - fall + fall * q * q;
    if (q < .92) { for (let i = 0; i < 4; i++) pad.light('back', x, y - i * 4.5 * k, (8 - i * 1.4) * k, .95 - i * .22); }
    else { g.strokeStyle = rgba(GOOD, (1 - q) * 11); g.lineWidth = 2; g.beginPath(); g.ellipse(x, r.y - 2, (6 + (q - .92) * 110) * k, 3 * k, 0, 0, 7); g.stroke(); }
  }
  if (n.ready > 0 || !n.wanted) return;
  const floor = Y(n.top) + V(.2), from = Y(n.L.count[1]) + 10, x0 = X(n.box[0]), w = api.U(n.box[1]);
  for (let i = 0; i < 6; i++) {
    const q = pad.calm ? .86 : (pad.time * .75 + i * .29) % 1, x = x0 + w * ((i * .618 + .08) % 1), y = lerp(from, floor, Math.min(1, q / .75) ** 2);
    if (q < .75) { for (let j = 0; j < 4; j++) pad.light('back', x, y - j * 4.5 * k, (8 - j * 1.4) * k, .9 - j * .2); }
    else { const a = 1 - (q - .75) / .25, R = (5 + (q - .75) * 52) * k; g.strokeStyle = rgba(FAIL, a); g.lineWidth = 2; g.beginPath(); for (let j = 0; j < 7; j++) { const v = j * .9 + i; g.moveTo(x + Math.cos(v) * R * .45, floor + Math.sin(v) * R * .45); g.lineTo(x + Math.cos(v) * R, floor + Math.sin(v) * R); } g.stroke(); pad.light('fail', x, floor, 13 * k, a * .7); }
  }
}
/* how many answer, big enough to see from far away */
function count(api) {
  const { pad, X, Y, view, fs } = api, n = view.night, z = clamp(fs * 1.2, 12.5, 23 * pad.k), x = X(n.L.count[0]), y = Y(n.L.count[1]);
  const text = n.ready === 0 && n.wanted ? 'nobody answers' : n.ready > n.wanted ? `${n.ready} pods answer` : `${n.ready} of ${n.wanted} answer`;
  if (n.ready < n.min || (n.ready === 0 && n.wanted)) pad.plate(text, x, y, z, PINK, BLOOD); else pad.plate(text, x, y, z, SHADE, '#E8EDF1');
}
/* one block for each pod of the shop. With limits: the two lines that the number of pods never crosses */
function gauge(api) {
  const { g, pad, X, Y, U, V, view, words, fs } = api, n = view.night, [gx, gw, gtop, gbot] = n.L.gauge, G = n.gauge, x = X(gx), w = U(gw), base = Y(gbot);
  const cap = Math.max(G.max, G.pods.length, 1), bh = Math.min(V(.9), (base - Y(gtop)) / cap), k = Math.max(.8, pad.k);
  g.fillStyle = 'rgba(7,13,20,.55)'; round(g, x - 4 * k, base - bh * cap - 4 * k, w + 8 * k, bh * cap + 8 * k, 6); g.fill();
  const order = { Ready: 0, Starting: 1, Pending: 2, Failed: 3 }, list = [...G.pods].sort((a, b) => order[a.status] - order[b.status]);
  list.forEach((p, i) => {
    const y = base - (i + 1) * bh, T = tint(p.image), gap = Math.min(3, bh * .14); round(g, x, y + gap / 2, w, bh - gap, 3);
    if (p.status === 'Ready') { g.fillStyle = rgba(T); g.fill(); }
    else { g.fillStyle = p.status === 'Failed' ? rgba(FAIL, .55) : rgba(T, .14); g.fill(); g.strokeStyle = p.status === 'Failed' ? rgba(FAIL) : broken(p.image) && p.status === 'Starting' ? 'rgba(170,190,210,.8)' : rgba(T, .85); g.lineWidth = 1.3; g.setLineDash([3, 3]); g.stroke(); g.setLineDash([]); }
  });
  words('shop', x + w / 2, base + fs * 1.3, 700, fs * .94, SOFT, 'center');
  if (!G.limits) return;
  const line = (v, wide, short, color, up) => {
    const y = base - v * bh; g.strokeStyle = color; g.lineWidth = 2.4 * k; g.setLineDash([6 * k, 4 * k]); g.beginPath(); g.moveTo(x - 9 * k, y); g.lineTo(x + w + 9 * k, y); g.stroke(); g.setLineDash([]);
    if (n.narrow) words(short, pad.W - 3, y + (up ? -5 : fs * 1.05), 800, fs * .94, color, 'right');
    else words(wide, x + w + 13 * k, y + fs * .36, 800, fs, color);
  };
  line(G.max, `at most ${G.max}`, `max ${G.max}`, '#F4F7F9', true);
  line(G.min, `at least ${G.min}`, `min ${G.min}`, rgba(GOOD), false);
}
/* how many answered, a minute back */
function chart(api) {
  const { g, pad, X, Y, U, V, view, words, fs } = api, n = view.night, c = n.chart; if (!c) return;
  const [cx, cy, cw, ch] = n.L.chart, x = X(cx), y = Y(cy), w = U(cw), h = V(ch), k = Math.max(.8, pad.k), top = Math.max(n.gauge.max, ...c.points.map((p) => p[1]), 1), span = 60;
  const px = (t) => x + w * clamp(1 - (c.now - t) / span, 0, 1), py = (v) => y + h - v / top * h;
  g.fillStyle = 'rgba(7,13,20,.55)'; round(g, x - 6, y - 5, w + 12, h + 10, 6); g.fill();
  g.fillStyle = 'rgba(150,184,218,.14)'; for (const v of [0, top]) g.fillRect(x, py(v), w, 1);
  if (c.points.length > 1) {
    const pts = c.points.filter((p) => c.now - p[0] <= span), path = () => { g.beginPath(); pts.forEach(([t, v], i) => { if (i) { g.lineTo(px(t), py(pts[i - 1][1])); g.lineTo(px(t), py(v)); } else g.moveTo(px(t), py(v)); }); g.lineTo(x + w, py(pts.at(-1)?.[1] ?? 0)); };
    if (pts.length) {
      path(); g.lineTo(x + w, y + h); g.lineTo(px(pts[0][0]), y + h); g.closePath(); g.fillStyle = rgba(GOOD, .2); g.fill();
      path(); g.strokeStyle = rgba(GOOD); g.lineWidth = 2 * k; g.lineJoin = 'round'; g.stroke();
      for (let i = 0; i < pts.length; i++) if (pts[i][1] < n.min) { const end = pts[i + 1]?.[0] ?? c.now; g.fillStyle = rgba(FAIL, .42); g.fillRect(px(pts[i][0]), py(n.min), Math.max(1, px(end) - px(pts[i][0])), y + h - py(n.min)); }
    }
  }
  g.strokeStyle = 'rgba(236,238,239,.55)'; g.lineWidth = 1.2; g.setLineDash([4, 5]); g.beginPath(); g.moveTo(x, py(n.min)); g.lineTo(x + w, py(n.min)); g.stroke(); g.setLineDash([]);
  words(pad.narrow ? 'answering' : 'how many answered', x + 5 * k, y + fs * 1.05, 700, fs, PAPER);
  words(String(top), x - 9 * k, py(top) + fs * .7, 600, fs * .94, SOFT, 'right'); words('0', x - 9 * k, y + h + 1, 600, fs * .94, SOFT, 'right');
}
/* a word over a pod: why it is going, or why it stays */
function tags(api, all) {
  const { pad, fs } = api;
  for (const o of all) { const p = o.it.pod; if (!p?.tag || o.gone || pad.time < (o.tagAt ?? 0)) continue; const r = rect(api, o), bad = p.tag !== 'still needed'; pad.g.globalAlpha = o.now.a; const z = fs * .96; pad.font(700, z); const w = pad.g.measureText(p.tag).width + z * .95; pad.plate(w > r.w * 1.5 && p.tag === 'still needed' ? 'needed' : w > r.w * 1.5 && p.tag === 'no outline' ? 'goes' : p.tag, r.x + r.w / 2, r.y - z * .95, z, bad ? PINK : PAPER, bad ? BLOOD : INK); pad.g.globalAlpha = 1; }
}

/* ---------- the stage: the board, and what is drawn under and over it ---------- */
export function createStage(canvas, o) {
  const mem = { view: null, now: false, sweep: {} };
  /* a new picture has come: pods grow and fall, outlines fly after the light, messages run along the wire */
  function news(api) {
    const { pad, view } = api; if (view === mem.view) return; const n = view.night, q = !!view.quick, still = mem.now || !mem.view || pad.calm; mem.view = view;
    for (const o of pad.all('t')) {
      if (o.it.pod) {
        const p = o.it.pod, grow = p.status === 'Pending' ? .25 : p.status === 'Starting' ? clamp(.34 * (p.age + 1), .34, 1) : 1, lamp = p.status === 'Ready' ? 1 : 0, dead = p.status === 'Failed' ? 1 : 0;
        if (o.gone) { if (!o.left) { o.left = true; if (!still && o.now.a > .2) { const r = rect(api, o); pad.shatter(r.x, r.y, r.w, r.h, r.y + r.h + 4); o.now.a = 0; delete o.tw.a; } } continue; }
        const fresh = o.now.grow === undefined; if (fresh) { o.now.grow = still ? grow : 0; o.now.lamp = still ? lamp : 0; o.now.dead = still ? dead : 0; }
        const late = still || q ? 0 : 380;
        /* a word about a pod comes after the light has passed it */
        if (o.said !== p.tag) { o.said = p.tag; o.tagAt = still || q || !n.sweep ? 0 : pad.time + .25 + clamp((o.to.x - n.box[0]) / n.box[1], 0, 1) * .55; }
        pad.put(o, 'grow', grow, ['out', q ? 300 : 560, fresh ? late : 0], still); pad.put(o, 'lamp', lamp, ['out', q ? 160 : 320, late], still); pad.put(o, 'dead', dead, ['fall', q ? 260 : 460], still);
      } else if (o.it.outline) {
        const on = o.it.outline.on ? 1 : 0, fresh = o.now.out === undefined; if (fresh) o.now.out = on;
        pad.put(o, 'out', on, ['line', q ? 200 : 420], still);
        /* one after the other, the nearer first, as the light passes */
        /* the board has started it a frame ago: it starts again, later */
        const moving = o.tw.x || o.tw.y;
        if (!still && moving && !moving.held) { const wait = on ? (q ? 60 : 250) + clamp((o.to.x - n.box[0]) / n.box[1], 0, 1) * (q ? 250 : 520) : q ? 0 : 60; for (const f of ['x', 'y', 'w', 'h']) if (o.tw[f]) { o.tw[f].t = -wait; o.tw[f].ms = q ? 340 : 620; o.tw[f].ease = EASE.glide; o.tw[f].held = true; } }
      } else if (o.it.bot) {
        const sad = n.sad ? 1 : 0, open = n.robot > 0 ? 1 : 0; if (o.now.sad === undefined) { o.now.sad = sad; o.now.open = still ? open : 0; }
        pad.put(o, 'sad', sad, ['out', q ? 400 : 900], still); pad.put(o, 'open', open, ['pop', 500, still ? 0 : 200], still);
      } else if (o.it.msg && !o.gone) {
        const m = o.it.msg; if (m.p !== undefined) { o.now.p = o.to.p = m.p; delete o.tw.p; } else if (o.now.p === undefined) { o.now.p = still ? 1 : 0; o.burst = still; o.to.p = o.now.p; pad.put(o, 'p', 1, ['ride', 900, 60], still); }
      }
    }
  }
  const stage = board(canvas, {
    ...o,
    under(api) {
      const { pad, view } = api; if (!view.night) return; news(api); mem.now = false; const all = pad.all('t');
      for (const q of all) if (q.it.node) shelf(api, q);
      const c = all.find((q) => q.it.card); if (c) card(api, c); holes(api, all); wire(api);
    },
    over(api) {
      const { pad, view } = api; if (!view.night) return; const all = pad.all('t');
      for (const q of all) if (q.it.pod) pod(api, q);
      const aim = sweep(api, all, mem.sweep);
      for (const q of all) if (q.it.outline) outline(api, q);
      visitors(api, all, mem);
      const b = all.find((q) => q.it.bot); if (b) robot(api, b, aim);
      gauge(api); chart(api); tags(api, all);
      for (const q of all) if (q.it.msg) message(api, q);
      count(api);
    },
  });
  /* a jump to another step shows the finished picture at once */
  const { set } = stage; stage.set = (view, how) => { mem.now = !!how?.instant; set(view, how); }; return stage;
}
