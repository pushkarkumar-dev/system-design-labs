/* What is drawn for this lab alone: the dishes on the shelf with a ring that runs down, the edge they fall over, the paper
   strip under the shelf, the clock, the people who wait at the database, and the phone, the laptop and the printer.

     dish  [{ k, key, value, rest 0..1, over, timed }]     what lies on the tile (brick) with the key k
     edge  { x, y0, y1 }                                    where the shelf ends
     paper { x, y, w, h }                                   the strip that comes out of the printer
     clock { at, text }
     jam   { list: [{ state, a, up }], from: [x, y], step } people in a line at the database
     fall  [{ id, key, value, at, w, h, ground }]           a dish that goes over the edge, turns and breaks */
import { createStage as board } from '../../board.js';
import { FONT, INK, PAPER, SOFT, YELLOW, clamp, lerp, rgba } from '../../ink.js';

/* ---------- the machines ---------- */
const kinds = {
  phone: [62, ({ g, S, P, box, poly, lamp }) => {
    box(-11, -5, 0, 22, 9, 52, S.pulse * .5);
    poly([P(-8, 4, 47), P(8, 4, 47), P(8, 4, 8), P(-8, 4, 8)], lamp(.1 + .2 * S.act + .3 * S.pulse), lamp(.45));
    g.lineWidth = 2; g.strokeStyle = lamp(.75); for (const [z, w] of [[39, 11], [31, 8], [23, 12], [15, 6]]) { g.beginPath(); g.moveTo(...P(-6, 4, z)); g.lineTo(...P(-6 + w, 4, z)); g.stroke(); }
  }],
  laptop: [52, ({ g, S, P, box, poly, lamp }) => {
    box(-24, -13, 0, 48, 30, 4, S.pulse * .3); box(-24, -15, 4, 48, 3, 36, S.pulse * .5);
    poly([P(-20, -12, 36), P(20, -12, 36), P(20, -12, 9), P(-20, -12, 9)], lamp(.1 + .2 * S.act + .3 * S.pulse), lamp(.45));
    g.lineWidth = 2; g.strokeStyle = lamp(.75); for (const [z, w] of [[30, 27], [23, 19], [16, 32]]) { g.beginPath(); g.moveTo(...P(-16, -12, z)); g.lineTo(...P(-16 + w, -12, z)); g.stroke(); }
    g.lineWidth = 1; g.strokeStyle = 'rgba(150,176,204,.3)'; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(...P(-19, -4 + i * 5, 4)); g.lineTo(...P(19, -4 + i * 5, 4)); g.stroke(); }
  }],
  printer: [30, ({ g, S, P, box, poly, lamp }) => {
    box(-19, -13, 0, 38, 26, 17, S.act * .5); box(-14, -13, 17, 28, 8, 5, S.act * .4);
    poly([P(19, 8, 12), P(19, -8, 12), P(19, -8, 6), P(19, 8, 6)], 'rgba(6,11,17,.85)', lamp(.3 + .5 * S.act));
    const [x, y] = P(-10, 13, 9); g.fillStyle = lamp(.35 + .6 * S.act); g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill();
  }],
};

/* ---------- the dishes. Each is drawn around [0, 0] with the radius r ---------- */
const COL = { soup: '#F0A35A', bread: '#D9A35F', tea: '#C98A55', rice: '#EEF1F4', cake: '#F0A8C0', fish: '#8FC4FF', salad: '#8FD39A', pie: '#D9925C', eggs: '#FFE29A', cheese: '#F7D774', apple: '#E9776A', noodles: '#F3D58A' };
const oval = (g, x, y, rx, ry, fill) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fillStyle = fill; g.fill(); };
const shape = (g, fill, ...p) => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fillStyle = fill; g.fill(); };
const bowl = (g, r, fill, inside) => { g.beginPath(); g.ellipse(0, 0, r, r * .34, 0, 0, Math.PI); g.bezierCurveTo(-r * .8, r * .1, -r * .7, r * .9, 0, r * .9); g.bezierCurveTo(r * .7, r * .9, r * .8, r * .1, r, 0); g.closePath(); g.fillStyle = fill; g.fill(); oval(g, 0, 0, r, r * .34, '#E8EEF3'); oval(g, 0, r * .02, r * .82, r * .25, inside); };
const ART = {
  soup(g, r, c, t) { bowl(g, r, '#AFC0CE', c); g.strokeStyle = 'rgba(235,242,248,.7)'; g.lineWidth = Math.max(1, r * .1); g.lineCap = 'round'; for (const [i, x] of [-.35, .2].entries()) { g.beginPath(); const s = Math.sin(t * 2 + i * 2) * r * .08; g.moveTo(r * x, -r * .36); g.bezierCurveTo(r * x - r * .22 + s, -r * .6, r * x + r * .22 + s, -r * .72, r * x, -r * .96); g.stroke(); } g.lineCap = 'butt'; },
  bread(g, r, c) { g.beginPath(); g.moveTo(-r, r * .55); g.bezierCurveTo(-r * 1.15, -r * .35, -r * .6, -r * .7, 0, -r * .7); g.bezierCurveTo(r * .6, -r * .7, r * 1.15, -r * .35, r, r * .55); g.closePath(); g.fillStyle = c; g.fill(); g.strokeStyle = '#8A5B2C'; g.lineWidth = Math.max(1, r * .12); for (const x of [-.45, .05, .55]) { g.beginPath(); g.moveTo(r * (x - .14), -r * .42); g.lineTo(r * (x + .1), -r * .08); g.stroke(); } },
  tea(g, r, c) { shape(g, '#E8EEF3', [-r * .72, -r * .35], [r * .52, -r * .35], [r * .36, r * .72], [-r * .56, r * .72]); oval(g, -r * .1, -r * .35, r * .62, r * .2, c); g.strokeStyle = '#E8EEF3'; g.lineWidth = Math.max(1.4, r * .16); g.beginPath(); g.arc(r * .55, r * .05, r * .28, -1.6, 1.7); g.stroke(); oval(g, -r * .1, r * .82, r * .9, r * .13, '#AFC0CE'); },
  rice(g, r, c) { g.beginPath(); g.ellipse(0, -r * .02, r * .72, r * .6, 0, Math.PI, 0); g.closePath(); g.fillStyle = c; g.fill(); bowl(g, r, '#D9776A', c); g.fillStyle = 'rgba(120,135,150,.55)'; for (const [x, y] of [[-.3, -.26], [.1, -.4], [.34, -.2], [-.04, -.14]]) g.fillRect(r * x, r * y, r * .14, r * .07); },
  cake(g, r, c) { shape(g, '#F6D9A8', [-r * .85, r * .05], [r * .85, -r * .28], [r * .85, r * .46], [-r * .85, r * .78]); shape(g, c, [-r * .85, -r * .2], [r * .85, -r * .55], [r * .85, -r * .28], [-r * .85, r * .05]); shape(g, c, [-r * .85, r * .34], [r * .85, r * .04], [r * .85, r * .16], [-r * .85, r * .48]); oval(g, r * .22, -r * .6, r * .2, r * .2, '#E2554B'); },
  fish(g, r, c) { g.beginPath(); g.moveTo(-r * .95, 0); g.bezierCurveTo(-r * .4, -r * .66, r * .4, -r * .56, r * .6, 0); g.bezierCurveTo(r * .4, r * .56, -r * .4, r * .66, -r * .95, 0); g.closePath(); g.fillStyle = c; g.fill(); shape(g, c, [r * .5, 0], [r * 1.02, -r * .46], [r * .9, 0], [r * 1.02, r * .46]); oval(g, -r * .55, -r * .1, r * .1, r * .1, INK); },
  salad(g, r, c) { for (const [x, y, s] of [[-.45, -.22, .42], [.04, -.42, .48], [.48, -.2, .4]]) oval(g, r * x, r * y, r * s, r * s * .72, c); oval(g, -r * .14, -r * .2, r * .16, r * .16, '#E9776A'); bowl(g, r, '#C9D6E0', 'rgba(70,130,85,.85)'); oval(g, -r * .2, 0, r * .2, r * .09, c); oval(g, r * .3, r * .03, r * .18, r * .08, c); },
  pie(g, r, c) { oval(g, 0, r * .25, r, r * .52, '#8A5B2C'); oval(g, 0, r * .06, r * .98, r * .5, c); g.save(); g.beginPath(); g.ellipse(0, r * .06, r * .82, r * .4, 0, 0, 7); g.clip(); g.strokeStyle = '#F6D9A8'; g.lineWidth = Math.max(1, r * .12); for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(i * r * .4 - r * .4, -r * .4); g.lineTo(i * r * .4 + r * .4, r * .5); g.moveTo(i * r * .4 + r * .4, -r * .4); g.lineTo(i * r * .4 - r * .4, r * .5); g.stroke(); } g.restore(); },
  eggs(g, r, c) { for (const [x, y] of [[-.42, .05], [.42, .2]]) { oval(g, r * x, r * y, r * .55, r * .46, '#F4F7F9'); oval(g, r * (x + .03), r * (y - .02), r * .22, r * .2, c); } },
  cheese(g, r, c) { shape(g, c, [-r * .95, r * .12], [r * .9, -r * .55], [r * .9, r * .2], [-r * .95, r * .78]); shape(g, '#FFEFB5', [-r * .95, r * .12], [r * .05, -r * .62], [r * .9, -r * .55]); for (const [x, y, s] of [[-.4, .35, .12], [.15, .1, .16], [.6, -.12, .1]]) oval(g, r * x, r * y, r * s, r * s, '#B98F2E'); },
  apple(g, r, c) { g.beginPath(); g.moveTo(0, -r * .4); g.bezierCurveTo(r * .9, -r * .85, r * 1.05, r * .35, r * .38, r * .74); g.quadraticCurveTo(r * .14, r * .9, 0, r * .66); g.quadraticCurveTo(-r * .14, r * .9, -r * .38, r * .74); g.bezierCurveTo(-r * 1.05, r * .35, -r * .9, -r * .85, 0, -r * .4); g.fillStyle = c; g.fill(); g.strokeStyle = '#7A5230'; g.lineWidth = Math.max(1.2, r * .12); g.beginPath(); g.moveTo(0, -r * .4); g.quadraticCurveTo(r * .02, -r * .75, r * .2, -r * .9); g.stroke(); oval(g, r * .42, -r * .72, r * .26, r * .13, '#8FD39A'); },
  noodles(g, r, c) { bowl(g, r, '#7FA6C9', c); g.strokeStyle = '#B9933F'; g.lineWidth = Math.max(1, r * .08); for (let i = -2; i <= 2; i++) { g.beginPath(); g.ellipse(i * r * .25, r * .01, r * .2, r * .13, i * .4, 0, 7); g.stroke(); } g.strokeStyle = '#E8D9B8'; g.lineWidth = Math.max(1.2, r * .11); for (const d of [0, .24]) { g.beginPath(); g.moveTo(-r * .1 + r * d, -r * .02); g.lineTo(r * .75 + r * d, -r * .9); g.stroke(); } },
};
/* a thing of the robot: a cloche with a number */
function cloche(g, r, number) {
  oval(g, 0, r * .5, r * 1.05, r * .24, '#7E8D9B'); g.beginPath(); g.ellipse(0, r * .48, r * .86, r * .92, 0, Math.PI, 0); g.closePath(); const f = g.createLinearGradient(-r, -r, r, r); f.addColorStop(0, '#D6DEE6'); f.addColorStop(1, '#8796A5'); g.fillStyle = f; g.fill(); oval(g, 0, -r * .5, r * .14, r * .13, '#D6DEE6');
  const z = Math.max(10.6, r * .55); g.font = `700 ${z}px ${FONT}`; g.textAlign = 'center'; g.fillStyle = INK; g.fillText(number, 0, r * .22);
}

export function createStage(canvas, o) {
  let pad = null, jump = true, moving = false; const falls = new Map();

  /* one dish with its ring, as large as the room allows. Used on a tile, and for the one that falls */
  function dish(api, key, x, y, r, { rest = 1, over = false, timed = false, a = 1, ring = true } = {}) {
    const { g } = api; g.save(); g.globalAlpha = a;
    if (ring) {
      const R = r * 1.34; g.lineWidth = Math.max(1.6, r * .16); g.strokeStyle = 'rgba(150,180,210,.2)'; if (over) g.setLineDash([r * .2, r * .24]); g.beginPath(); g.arc(x, y, R, 0, 7); g.stroke(); g.setLineDash([]);
      if (timed && rest > 0) { g.strokeStyle = 'rgba(222,236,250,.92)'; g.lineCap = 'round'; g.beginPath(); g.arc(x, y, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(rest, 0, 1)); g.stroke(); g.lineCap = 'butt'; }
    }
    g.translate(x, y); if (over) g.filter = 'grayscale(1) brightness(.78)';
    if (key.startsWith('#')) cloche(g, r, key.slice(1)); else (ART[key] || ART.soup)(g, r * .82, COL[key] || COL.soup, pad.calm ? 0 : pad.time);
    g.filter = 'none'; g.restore();
  }
  function tile(api, d) {
    const q = pad.get('b', d.k); if (!q) return; const r = api.where(d.k), { g } = api, a = q.now.a * (1 - .45 * (q.now.dim || 0)); if (!r || a < .03 || r.w < 14) return;
    const low = r.h < 64, robot = d.key.startsWith('#'), R = clamp(Math.min(r.w * .27, r.h * (low ? .24 : .2)), 7, 34 * pad.k), cx = r.x + r.w * .46;
    dish(api, d.key, cx, r.y + r.h * (robot ? .5 : low ? .34 : .37), robot ? R * 1.05 : R, { rest: d.rest, over: d.over, timed: d.timed, a, ring: !robot });
    if (robot) return;
    const z = clamp(Math.min(api.fs * 1.02, r.h * .2), 10.6, 17 * pad.k), ink = d.over ? '#AAB5C0' : PAPER; g.save(); g.globalAlpha = a;
    if (low) { const [t, s] = pad.fit(`${d.key} ${d.value}`, d.value, r.w * .94, z, 700); if (t) api.words(t, cx, r.y + r.h - 4, 700, Math.max(10.6, s), ink, 'center'); }
    else { const [t, s] = pad.fit(d.key, null, r.w * .9, z, 600); if (t) api.words(t, cx, r.y + r.h * .78, 600, Math.max(10.6, s), d.over ? '#8E9BA8' : SOFT, 'center'); api.words(d.value, cx, r.y + r.h * .93, 700, clamp(z * 1.14, 11, 19 * pad.k), ink, 'center'); }
    g.restore();
  }

  /* the end of the shelf: a post, and the drop behind it */
  function edge(api) {
    const e = api.view.edge, { g } = api, x = api.X(e.x) + 3 * pad.k, y0 = api.Y(e.y0 + .15), y1 = api.Y(e.y1); g.save(); g.globalAlpha = e.off ? .35 : 1;
    g.strokeStyle = 'rgba(255,150,130,.85)'; g.lineWidth = 2.4 * pad.k; g.setLineDash([5 * pad.k, 4 * pad.k]); g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y1); g.stroke(); g.setLineDash([]);
    if (api.X(api.view.size[0]) - x > 34 * pad.k) api.words('the edge', x + 6 * pad.k, y1 + api.fs * 1.25, 600, Math.max(10.6, api.fs * .9), '#F0B3A8', 'left'); g.restore();
  }
  /* the paper that the strip lines are printed on */
  function paper(api) {
    const q = api.view.paper, { g } = api, x = api.X(q.x), y = api.Y(q.y), w = api.U(q.w), h = api.V(q.h); g.save(); g.fillStyle = 'rgba(206,218,230,.09)'; g.fillRect(x, y, w, h); g.fillStyle = 'rgba(206,218,230,.34)'; g.fillRect(x, y, w, 1.2); g.fillRect(x, y + h - 1.2, w, 1.2);
    g.fillStyle = 'rgba(6,11,17,.8)'; for (let i = x + 14 * pad.k; i < x + w; i += 22 * pad.k) { g.beginPath(); g.arc(i, y + 4 * pad.k, 1.5 * pad.k, 0, 7); g.arc(i, y + h - 4 * pad.k, 1.5 * pad.k, 0, 7); g.fill(); } g.restore();
  }
  function clockface(api) {
    const c = api.view.clock, { g } = api, z = clamp(api.fs * 1.12, 11.5, 20 * pad.k), x = api.X(c.at[0]), y = api.Y(c.at[1]); pad.font(700, z); const w = g.measureText(c.text).width + z * 2.2, h = z * 1.8;
    g.fillStyle = 'rgba(9,15,22,.9)'; g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, h / 2); g.fill(); g.strokeStyle = 'rgba(160,190,220,.4)'; g.lineWidth = 1; g.stroke();
    const cx = x - w / 2 + z * .92, r = z * .5; g.strokeStyle = PAPER; g.lineWidth = 1.4; g.beginPath(); g.arc(cx, y, r, 0, 7); g.stroke(); g.beginPath(); g.moveTo(cx, y - r * .7); g.lineTo(cx, y); g.lineTo(cx + r * .55, y); g.stroke();
    g.textAlign = 'left'; g.fillStyle = PAPER; g.fillText(c.text, x - w / 2 + z * 1.75, y + z * .36);
  }
  /* people who wait for the database, one behind the other */
  function jam(api) {
    const j = api.view.jam, { g } = api, k = pad.narrow ? .78 : clamp(pad.k * 1.15, .8, 1.7), most = Math.floor((j.from[0] - .15) / j.step); let waiting = 0;
    for (const p of j.list) {
      const at = p.at ?? waiting++, row = Math.floor(at / most), x = api.X(j.from[0] - (at % most) * j.step), y = api.Y(j.from[1] + row * .42) - (p.up || 0) * 18 * k, a = p.a ?? 1; if (a < .03 || row > 1) continue; g.save(); g.globalAlpha = a; const c = p.state === 'gone' ? 'rgb(255,122,102)' : p.state === 'ok' ? '#E8F1F8' : p.state === 'now' ? '#BFE0FF' : '#8FA9C2';
      g.fillStyle = c; g.strokeStyle = 'rgba(5,10,15,.75)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x - 5 * k, y); g.quadraticCurveTo(x - 4.6 * k, y - 11 * k, x, y - 11.4 * k); g.quadraticCurveTo(x + 4.6 * k, y - 11 * k, x + 5 * k, y); g.closePath(); g.fill(); g.stroke(); g.beginPath(); g.arc(x, y - 14.4 * k, 3.9 * k, 0, 7); g.fill(); g.stroke();
      if (p.state === 'ok') pad.check(x + 4 * k, y - 19 * k, 4.6 * k); if (p.state === 'gone') pad.cross(x + 4 * k, y - 19 * k, 4.6 * k); g.restore();
    }
  }
  /* over the edge: it slides on, turns, falls, and breaks on the floor */
  function fall(api, f) {
    let t0 = falls.get(f.id); if (t0 === undefined) falls.set(f.id, t0 = jump || pad.calm ? -9 : pad.time); const t = (pad.time - t0) / .95; if (t >= 1) { if (t0 >= 0 && !f.done) { f.done = true; const x = api.X(f.at[0] + f.w * 1.25), y = api.Y(f.ground); if (falls.get(`b${f.id}`) === undefined) { falls.set(`b${f.id}`, 1); pad.shatter(x - 20 * pad.k, y - 26 * pad.k, 40 * pad.k, 24 * pad.k, y); } } return; }
    moving = true; const slide = clamp(t / .35, 0, 1), drop = clamp((t - .35) / .65, 0, 1), x = api.X(f.at[0] + f.w * (.46 + .55 * slide + .35 * drop)), y = api.Y(lerp(f.at[1] + f.h * .37, f.ground - .25, drop * drop)), R = clamp(Math.min(api.U(f.w) * .27, api.V(f.h) * .2), 7, 34 * pad.k), { g } = api;
    g.save(); g.translate(x, y); g.rotate(slide * .25 + drop * 2.2); g.translate(-x, -y); dish(api, f.key, x, y, R, { ring: false }); g.restore();
    const [t2] = pad.fit(f.key, null, 90 * pad.k, Math.max(10.6, api.fs), 700); if (t2) api.plate(t2, x, y - R * 1.6, Math.max(10.6, api.fs * .95), '#F3D6CF', '#51150A');
  }

  function under(api) { pad = api.pad; if (api.view.paper) paper(api); }
  function over(api) {
    pad = api.pad; const v = api.view; moving = false;
    for (const d of v.dish || []) tile(api, d);
    if (v.edge) edge(api); for (const f of v.fall || []) fall(api, f); if (v.jam) jam(api); if (v.clock) clockface(api);
    for (const id of falls.keys()) if (!(v.fall || []).some((f) => f.id === id || `b${f.id}` === id)) falls.delete(id); jump = false;
  }
  const s = board(canvas, { ...o, under, over, kinds }), out = Object.create(s); out.set = (view, how = {}) => { if (how.instant) jump = true; s.set(view, how); }; Object.defineProperty(out, 'still', { get: () => s.still && !moving }); return out;
}
