/* The picture of the websocket-gateway lab: the gateway as a long house, and below it four phones, each at the end of its own
   line. A message flies up from a phone, and copies of it go down the other lines. At the bottom of each phone stands where its
   owner will go, so a lost message is a friend at the wrong place. photo(room) takes a picture of the room in room.js,
   look(shot, more) turns it into a view for the board, and stage() draws what only this lab has: the house, the glass tubes,
   the cart, the rings that run out, the phones and the tunnel. */
import { createStage } from '../../board.js';
import { BLOOD, FAIL, INK, PAPER, PINK, SET, SHADE, SOFT, YELLOW, blend, clamp, lerp, rgba } from '../../ink.js';
import { PING, WAIT } from './room.js';

export const PEOPLE = ['Ann', 'Bob', 'Cat', 'Dan'];
export const toneOf = (user) => Math.max(0, PEOPLE.indexOf(user));
export const PLACES = ['lake', 'zoo', 'pier', 'cafe', 'bar', 'hill', 'beach', 'park'];

/* a copy of everything that the picture needs. The room goes on, the picture stays */
export function photo(r) {
  const open = r.lines.filter((l) => l.open);
  return {
    version: r.version, t: r.t, shelf: r.shelf, queue: r.queue,
    phones: r.phones.map((p) => ({ user: p.user, state: p.state, line: p.line?.id, chat: p.chat.filter((e) => e.event !== 'token'), token: p.token !== null, net: p.net || 'wifi' })),
    lines: open.map((l) => ({ id: l.id, user: l.user, queue: [...l.queue], hand: l.hand && { ...l.hand }, up: l.up.map((m) => ({ ...m })), last: l.last, again: l.again })),
    flights: r.flights.map((f) => ({ ...f, line: f.line.id })),
    cart: r.cart && { event: r.cart.event, line: r.cart.line.id },
    door: r.door.filter((t) => t.kind === 'say').map((t) => ({ key: t.key, text: t.text, user: t.line.user })),
    task: r.task?.kind === 'say' ? { key: r.task.key, text: r.task.text, user: r.task.line.user } : null,
    members: r.members.map((l) => ({ user: l.user, id: l.id })),
    history: [...r.history],
  };
}
/* where the owner of a phone will go: the last message that the phone has read */
export const dest = (p) => p.chat.findLast((e) => e.event === 'message')?.text ?? null;

/* where things stand, in units of the board */
export function plan({ narrow }) {
  if (narrow) {
    return {
      narrow, size: [8, 6], house: [.03, .02, 7.94, 1.58], cx: [1.01, 3, 4.99, 6.98], tube: { top: 1.64, bottom: 3.04, w: 1.14, slot: .34, bh: .32, bw: 1.08 }, cur: .34, old: -.55,
      phone: { y: 3.27, w: 1.9, h: 2.71 }, up: .42, upw: .92, shelf: { x: .1, y: .56, dx: .98, bw: .94, h: .4 }, chips: 1.24, cart: 1.58, door: .8, ring: [-.72, 1.96],
    };
  }
  return {
    narrow, size: [14, 7], house: [.1, .05, 13.8, 1.95], cx: [2.05, 5.45, 8.85, 12.25], tube: { top: 2.08, bottom: 3.67, w: 1.34, slot: .39, bh: .36, bw: 1.22 }, cur: 0, old: -1.2,
    phone: { y: 4.06, w: 2.35, h: 2.91 }, up: 1.14, upw: .9, shelf: { x: 3.45, y: .48, dx: 1.02, bw: .98, h: .44 }, chips: 1.52, cart: 1.98, door: 1.5, ring: [-.98, 2.6],
  };
}
/* the lines of one person, the one the phone uses now last */
const linesOf = (shot, user) => { const now = shot.phones.find((p) => p.user === user)?.line, l = shot.lines.filter((x) => x.user === user); return [...l.filter((x) => x.id !== now), ...l.filter((x) => x.id === now)]; };
/* the middle of the tube of a line */
function tubeX(shot, P, l) { const i = toneOf(l.user), all = linesOf(shot, l.user), p = shot.phones.find((x) => x.user === l.user); if (all.length < 2) return P.cx[i]; return P.cx[i] + (l.id === p.line ? P.cur : P.old); }

/* ---------- the view ---------- */
/* more: { quick, gold, wrong: [users], lost: [{ user, event }], bubble: { user, text }, joins, crash, jolt, burst, hot, press: [users] } */
export function look(shot, room, more = {}) {
  const P = plan(room), { tube } = P, v = shot.version, bricks = [], labels = [], t = more.t ?? shot.t;
  const slotY = (i) => tube.bottom - .04 - tube.bh - i * tube.slot, lineBy = (id) => shot.lines.find((l) => l.id === id);
  const at = (x, y, w = tube.bw, h = tube.bh) => ({ at: [x - w / 2, y], size: [w, h] });
  /* what stands on a brick: a place, and in v3 its number */
  const text = (e) => (e.event === 'message' ? (v > 2 ? `${e.number} ${e.text}` : e.text) : e.event === 'left' ? `${e.user} left` : `${e.user} came`);
  const shown = (e) => e.event === 'message' || e.event === 'left';
  const brick = (key, e, x, y, o = {}) => bricks.push({ k: key, ...at(x, y, o.w, o.h), text: o.text ?? text(e), tone: toneOf(e.user), solid: false, ...o.more });
  /* a copy that is new splits off from what it is a copy of: the message that has just arrived, or the one on the shelf */
  const source = (e, l) => (e.event !== 'message' ? undefined : v > 2 && e.key < l.id ? 's' + e.id : 'u' + e.key);
  const copy = (e, l, x, y) => brick(`c${e.id}:${l.id}`, e, x, y, { more: { from: source(e, l), dim: l.id !== shot.phones.find((p) => p.user === l.user)?.line } });

  /* on the way up to the gateway, and waiting at its door */
  const houseBottom = P.house[1] + P.house[3], upX = (user) => P.cx[toneOf(user)] + P.up;
  for (const l of shot.lines) for (const m of l.up) {
    const q = m.due > m.from ? clamp((t - m.from) / (m.due - m.from), 0, 1) : 0;
    brick('u' + m.key, { event: 'message', user: l.user, text: m.text }, upX(l.user), lerp(P.phone.y - .06, P.door, q), { w: P.upw, text: m.text, more: { from: undefined } });
  }
  if (shot.task) brick('u' + shot.task.key, { event: 'message', user: shot.task.user, text: shot.task.text }, upX(shot.task.user), P.door, { w: P.upw, text: shot.task.text });
  const waiting = {};
  for (const m of shot.door.slice(0, 1)) labels.push({ k: 'waits', at: P.narrow ? [upX(m.user) + (PEOPLE.indexOf(m.user) < 2 ? 1 : -1) * (P.upw / 2 + .46), P.door + tube.bh * .5 + .1] : [upX(m.user), P.door + tube.bh + .18], text: 'waits', size: .88, plate: true });
  for (const m of shot.door) { const k = waiting[m.user] = (waiting[m.user] ?? (shot.task && shot.task.user === m.user ? 1 : 0)) + 1; brick('u' + m.key, { event: 'message', user: m.user, text: m.text }, upX(m.user), P.door - (k - 1) * tube.slot, { w: P.upw, text: m.text }); }

  /* the copies: on the cart, in a tube, at the mouth of the line, and on the way down */
  const cartLine = shot.cart && lineBy(shot.cart.line);
  if (v === 0) {
    const x = cartLine ? tubeX(shot, P, cartLine) : P.cx[0] - (P.narrow ? .5 : 1.25);
    bricks.push({ k: 'cart', at: [x, P.cart], size: [.001, .001] });
    if (cartLine && !cartLine.hand && !shot.flights.some((f) => f.line === cartLine.id && f.event)) copy(shot.cart.event, cartLine, x, P.cart - (P.narrow ? .34 : .4));
  }
  for (const l of shot.lines) {
    const x = tubeX(shot, P, l), hand = l.hand && !l.hand.ping ? l.hand.event : null, inTube = [hand, ...l.queue].filter((e) => e && e.event !== 'token' && shown(e)), room_ = Math.floor((tube.bottom - tube.top - .05) / tube.slot);
    inTube.slice(0, room_).forEach((e, i) => copy(e, l, x, slotY(i)));
    if (inTube.length > room_) labels.push({ k: 'more' + l.id, at: [x, tube.top + .02], text: `and ${inTube.length - room_} more`, size: .85, plate: true });
  }
  for (const f of shot.flights) {
    const l = lineBy(f.line); if (!l || !f.event || !shown(f.event)) continue; const q = f.due > f.from ? clamp((t - f.from) / (f.due - f.from), 0, 1) : 1;
    copy(f.event, l, tubeX(shot, P, l), lerp(slotY(0), P.phone.y + .35, q));
  }
  /* a ping goes down, a pong comes back. One that nobody takes stays at the mouth of the line */
  if (v > 1) for (const l of shot.lines) {
    const f = shot.flights.find((x) => x.line === l.id && (x.ping || x.pong)), stuck = l.hand?.ping; if (!f && !stuck) continue;
    const q = f ? (f.due > f.from ? clamp((t - f.from) / (f.due - f.from), 0, 1) : 1) : 0, y = lerp(slotY(0), P.phone.y - tube.bh, f?.pong ? 1 - q : q);
    bricks.push({ k: 'ping' + l.id, ...at(tubeX(shot, P, l), y, P.narrow ? .7 : .62), text: f?.pong ? 'ok' : '?', tone: f?.pong ? 'good' : 'plain' });
  }
  /* what did not fit drops beside the tube */
  for (const { user, event } of more.lost || []) {
    const l = linesOf(shot, user).at(-1); if (!l) continue; const x = tubeX(shot, P, l) - (P.narrow ? .94 : 1.3), y = slotY(P.narrow ? 1 : 0) + .05;
    brick(`x${event.id}:${l.id}`, event, x, y, { w: P.upw, more: { hurt: true, from: 'u' + event.key } });
    labels.push({ k: 'lost' + l.id, at: [x, y + tube.bh + (P.narrow ? .32 : .2)], text: 'lost', size: .9, plate: true, tone: 'bad' });
  }

  /* the shelf of v3: the last messages with their numbers */
  if (v > 2) shot.history.forEach((e, i) => brick('s' + e.id, e, P.shelf.x + i * P.shelf.dx + P.shelf.bw / 2, P.shelf.y, { w: P.shelf.bw, h: P.shelf.h, more: { solid: true, from: 'u' + e.key, focus: more.gold === 'shelf' && (more.shelfMark?.includes(e.number) ?? false) } }));

  return {
    size: P.size, quick: !!more.quick, arc: false, crash: more.crash, jolt: more.jolt, burst: more.burst, bricks, labels,
    scene: { P, shot, t, gold: more.gold || null, wrong: more.wrong || [], bubble: more.bubble || null, press: more.press || null },
  };
}

/* ---------- drawing ---------- */
export function stage(canvas, o) {
  const memo = new Map();
  /* a number that follows its goal softly. With less motion it is there at once */
  const soft = (api, k, to, ms = 110) => { const now = api.pad.time, m = memo.get(k); if (!m || api.pad.calm || now - m.t > .6) { memo.set(k, { v: to, t: now }); return to; } m.v += (to - m.v) * (1 - Math.exp(-(now - m.t) * 1000 / ms)); m.t = now; return m.v; };
  /* 0 to 1 in the moment after something has changed */
  const since = (api, k, what, ms) => { const m = memo.get('s' + k), now = api.pad.time; if (!m || m.what !== what) { memo.set('s' + k, { what, t: m && !api.pad.calm ? now : now - 9 }); return m && !api.pad.calm ? 0 : 1; } return clamp((now - m.t) * 1000 / ms, 0, 1); };
  const toneRGB = (user) => SET[toneOf(user)];
  const round = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); };

  /* a little picture for every place, drawn with lines. r is half its width */
  function icon(g, place, x, y, r, color) {
    g.save(); g.translate(x, y); g.strokeStyle = color; g.fillStyle = color; g.lineWidth = Math.max(1.4, r * .17); g.lineCap = 'round'; g.lineJoin = 'round';
    const wave = (dy, w = 1) => { g.beginPath(); g.moveTo(-r * w, dy); g.quadraticCurveTo(-r * w * .5, dy - r * .32, 0, dy); g.quadraticCurveTo(r * w * .5, dy + r * .32, r * w, dy); g.stroke(); };
    if (place === 'lake') { g.beginPath(); g.arc(r * .35, -r * .42, r * .3, 0, 7); g.fill(); wave(r * .2); wave(r * .7, .8); }
    else if (place === 'zoo') { for (const [dx, dy] of [[-.68, -.18], [-.28, -.66], [.28, -.66], [.68, -.18]]) { g.beginPath(); g.arc(dx * r, dy * r, r * .2, 0, 7); g.fill(); } g.beginPath(); g.ellipse(0, r * .38, r * .52, r * .44, 0, 0, 7); g.fill(); }
    else if (place === 'pier') { g.beginPath(); g.moveTo(-r, -r * .3); g.lineTo(r * .7, -r * .3); for (const px of [-.62, -.05, .52]) { g.moveTo(px * r, -r * .3); g.lineTo(px * r, r * .45); } g.stroke(); wave(r * .62); }
    else if (place === 'cafe') { g.beginPath(); g.moveTo(-r * .62, -r * .1); g.lineTo(r * .34, -r * .1); g.lineTo(r * .18, r * .72); g.lineTo(-r * .46, r * .72); g.closePath(); g.stroke(); g.beginPath(); g.arc(r * .52, r * .22, r * .26, -1.4, 1.4); g.stroke(); for (const px of [-.32, .04]) { g.beginPath(); g.moveTo(px * r, -r * .35); g.quadraticCurveTo((px + .22) * r, -r * .55, px * r, -r * .8); g.stroke(); } }
    else if (place === 'bar') { g.beginPath(); g.moveTo(-r * .72, -r * .68); g.lineTo(r * .72, -r * .68); g.lineTo(0, r * .08); g.closePath(); g.stroke(); g.beginPath(); g.moveTo(0, r * .08); g.lineTo(0, r * .72); g.moveTo(-r * .4, r * .74); g.lineTo(r * .4, r * .74); g.stroke(); }
    else if (place === 'hill') { g.beginPath(); g.moveTo(-r, r * .7); g.lineTo(-r * .12, -r * .45); g.lineTo(r * .3, r * .15); g.lineTo(r * .55, -r * .12); g.lineTo(r, r * .7); g.closePath(); g.stroke(); g.beginPath(); g.moveTo(-r * .12, -r * .45); g.lineTo(-r * .12, -r * .9); g.lineTo(r * .3, -r * .72); g.lineTo(-r * .12, -r * .6); g.stroke(); }
    else if (place === 'beach') { g.beginPath(); g.arc(-r * .05, -r * .12, r * .72, Math.PI, 0); g.closePath(); g.stroke(); g.beginPath(); g.moveTo(-r * .05, -r * .12); g.lineTo(r * .22, r * .72); g.moveTo(-r * .8, r * .74); g.lineTo(r * .8, r * .74); g.stroke(); }
    else if (place === 'park') { g.beginPath(); g.arc(0, -r * .3, r * .55, 0, 7); g.stroke(); g.beginPath(); g.moveTo(0, r * .2); g.lineTo(0, r * .76); g.moveTo(-r * .4, r * .78); g.lineTo(r * .4, r * .78); g.stroke(); }
    else { g.beginPath(); g.arc(0, -r * .35, r * .3, Math.PI, 0); g.quadraticCurveTo(r * .3, 0, 0, r * .12); g.stroke(); g.beginPath(); g.arc(0, r * .6, r * .1, 0, 7); g.fill(); }
    g.restore();
  }

  function phone(api, s, i) {
    const { g, pad, X, Y, U, V, words, fs } = api, { P, shot } = s, user = PEOPLE[i], p = shot.phones.find((x) => x.user === user), k = pad.k; if (!p) return;
    const x = X(P.cx[i] - P.phone.w / 2), y = Y(P.phone.y), w = U(P.phone.w), h = V(P.phone.h), dead = p.state === 'battery', away = p.state === 'tunnel', c = toneRGB(user), line = lineInfo(s, p), wrong = s.wrong.includes(user);
    if (s.press?.includes(user)) { pad.hit('tunnel:' + user, x, y, w, h); if (pad.hot === 'tunnel:' + user) { g.lineWidth = 2; g.strokeStyle = PAPER; round(g, x - 3, y - 3, w + 6, h + 6, 16 * k); g.stroke(); } }
    g.fillStyle = 'rgba(3,7,11,.5)'; round(g, x + 3 * k, y + 5 * k, w, h, 14 * k); g.fill();
    round(g, x, y, w, h, 14 * k); g.fillStyle = dead ? '#05080B' : '#0B141E'; g.fill(); g.lineWidth = s.gold === 'phone:' + user ? 3 * k : 1.6; g.strokeStyle = s.gold === 'phone:' + user ? YELLOW : rgba(c, dead ? .2 : .75); g.stroke();
    /* the top: the name, and how the phone is connected */
    const nh = V(.34), ny = y + nh * .72;
    words(user, x + w / 2, ny + fs * .12, 700, fs * 1.08, dead ? '#79848F' : rgba(blend(c, [255, 255, 255], .25)), 'center');
    if (!dead) signal(api, x + w - 14 * k - (P.narrow ? 0 : 4), ny - fs * .25, p.net, away ? .25 : 1);
    if (dead) { battery(api, x + w / 2, y + h * .5, Math.min(w * .5, 44 * k)); return; }
    /* the chat: the last three things that this phone has read */
    const chat = window3(p.chat.filter((e) => e.event === 'message' || e.event === 'left'), shot.version), row = V(P.narrow ? .37 : .42), top = y + nh + (P.narrow ? 2 : 6) * k;
    chat.forEach((e, n) => {
      if (e.hole) { const bh = row - 4 * k, by = top + n * row, bw = w - 14 * k; g.setLineDash([4, 3]); g.lineWidth = 1.4; g.strokeStyle = rgba(FAIL); round(g, x + 7 * k, by, bw, bh, bh * .45); g.stroke(); g.setLineDash([]); const [tx, size] = pad.fit(e.hole, e.short, bw - 6, fs, 700); if (tx) words(tx, x + w / 2, by + bh / 2 + size * .36, 700, size, '#FFB3A4', 'center'); return; }
      const mine = e.user === user && e.event === 'message', label = e.event === 'left' ? `${e.user} left` : shot.version > 2 ? `${e.number}  ${e.text}` : e.text, col = toneRGB(e.user), z = fs * (P.narrow ? 1 : 1.02), maxw = w - 14 * k; pad.font(700, z);
      const [tx, size] = pad.fit(label, e.text, maxw - z, z, 700); if (!tx) return; pad.font(700, size); const bw = Math.min(maxw, g.measureText(tx).width + size * 1.1), bh = row - 4 * k, bx = mine ? x + w - 6 * k - bw : x + 6 * k, by = top + n * row;
      const fresh = n === chat.length - 1 ? since(api, 'chat' + user, e.id, 260) : 1, sc = fresh < 1 ? .7 + .3 * (1 - (1 - fresh) ** 3) : 1; g.save(); g.translate(bx + bw / 2, by + bh / 2); g.scale(sc, sc); g.fillStyle = e.event === 'left' ? 'rgba(120,135,150,.32)' : rgba(blend([16, 28, 42], col, mine ? .5 : .3)); round(g, -bw / 2, -bh / 2, bw, bh, bh * .45); g.fill(); g.fillStyle = e.event === 'left' ? SOFT : '#F4F7FA'; g.textAlign = 'center'; pad.font(700, size); g.fillText(tx, 0, size * .36); g.restore();
    });
    /* where the owner will go */
    const place = p.chat.findLast((e) => e.event === 'message')?.text ?? null, ph = V(P.narrow ? 1.04 : 1.02), px = x + 6 * k, py = y + h - ph - 6 * k, pw = w - 12 * k, pop = since(api, 'to' + user, place, 420);
    round(g, px, py, pw, ph, 10 * k); g.fillStyle = wrong ? PINK : 'rgba(150,184,218,.11)'; g.fill(); g.lineWidth = wrong ? 2.2 * k : 1; g.strokeStyle = wrong ? rgba(FAIL) : 'rgba(150,184,218,.28)'; g.stroke();
    const ink = wrong ? BLOOD : place ? rgba(blend(c, [255, 255, 255], .45)) : SOFT, ir = Math.min(ph * (P.narrow ? .26 : .34), pw * .2), sc = pop < 1 ? .6 + .4 * (1 - (1 - pop) ** 3) + .18 * Math.sin(pop * Math.PI) : 1;
    icon(g, place, px + pw / 2, py + ph * (P.narrow ? .35 : .36), ir * sc, ink);
    const say = place ? `to the ${place}` : 'where to?', [t1, z1] = pad.fit(say, place || '?', pw - 8, fs * (P.narrow ? 1 : 1.06), 700); if (t1) { if (wrong) { pad.font(700, z1); g.textAlign = 'center'; g.fillStyle = BLOOD; g.fillText(t1, px + pw / 2, py + ph * .84); } else words(t1, px + pw / 2, py + ph * .84, 700, z1, PAPER, 'center'); }
    return line;
  }
  const lineInfo = (s, p) => s.shot.lines.find((l) => l.id === p.line);
  /* three lines of the chat: the last three. When numbers are missing, the hole and what stands around it */
  function window3(chat, version) {
    if (version < 3) return chat.slice(-3);
    const said = chat.filter((e) => e.event === 'message'), at = said.findLastIndex((e, i) => i > 0 && e.number > said[i - 1].number + 1);
    if (at < 0) return chat.slice(-3);
    const a = said[at - 1].number + 1, b = said[at].number - 1, hole = { id: 'hole' + a, hole: a === b ? `${a} is missing` : `${a} to ${b} missing`, short: 'missing' };
    return [said[at - 1], hole, said.at(-1)];
  }
  /* wifi arcs, or bars of the mobile network */
  function signal(api, x, y, net, a) {
    const { g, pad } = api, r = Math.max(6, 7 * pad.k); g.save(); g.globalAlpha *= a; g.strokeStyle = g.fillStyle = '#C6D3DF'; g.lineWidth = 1.5; g.lineCap = 'round';
    if (net === 'mobile') for (let i = 0; i < 3; i++) g.fillRect(x - r + i * r * .75, y + r * .5 - r * .42 * (i + 1), r * .45, r * .42 * (i + 1));
    else { for (let i = 1; i <= 2; i++) { g.beginPath(); g.arc(x, y + r * .5, r * .55 * i, -2.35, -.79); g.stroke(); } g.beginPath(); g.arc(x, y + r * .45, 1.6, 0, 7); g.fill(); }
    g.restore();
  }
  function battery(api, x, y, w) {
    const { g, pad, words, fs } = api, h = w * .5; g.lineWidth = 2; g.strokeStyle = '#8796A4'; round(g, x - w / 2, y - h / 2, w, h, h * .2); g.stroke(); g.fillStyle = '#8796A4'; g.fillRect(x + w / 2 + 1, y - h * .18, w * .08, h * .36); g.fillStyle = rgba(FAIL, .55 + .45 * (pad.calm ? 1 : .5 + .5 * Math.sin(pad.time * 4))); g.fillRect(x - w / 2 + 4, y - h / 2 + 4, w * .1, h - 8); words('battery empty', x, y + h * .5 + fs * 1.6, 600, fs, '#C3CDD6', 'center');
  }

  function house(api, s) {
    const { g, pad, X, Y, U, V, words, fs } = api, { P, shot } = s, k = pad.k, [hx, hy, hw, hh] = P.house, x = X(hx), y = Y(hy), w = U(hw), h = V(hh), f = g.createLinearGradient(0, y, 0, y + h); f.addColorStop(0, 'rgba(38,58,80,.96)'); f.addColorStop(1, 'rgba(18,31,45,.96)');
    g.fillStyle = 'rgba(3,7,11,.45)'; round(g, x + 2 * k, y + 5 * k, w, h, 10 * k); g.fill(); round(g, x, y, w, h, 10 * k); g.fillStyle = f; g.fill(); g.lineWidth = 1.3; g.strokeStyle = 'rgba(150,184,218,.4)'; g.stroke();
    g.fillStyle = 'rgba(235,245,255,.14)'; g.fillRect(x + 10 * k, y + 1.5, w - 20 * k, 1.5);
    words('The gateway', x + 14 * k, y + fs * 1.45, 700, fs * 1.15, PAPER);
    if (shot.version > 1) { const t = `${Math.floor(shot.t - (s.shot.t0 || 0))} s`; words(t, x + w - 14 * k, y + fs * 1.45, 700, fs * 1.12, SOFT, 'right'); clockIcon(g, x + w - 24 * k - g.measureText(t).width - 4 * k, y + fs * 1.05, fs * .5, shot.t); }
    /* the shelf */
    if (shot.version > 2) {
      const sh = P.shelf, sx = X(sh.x - .08), sy = Y(sh.y + sh.h + .02), sw = U(Math.min(shot.shelf, 8) * sh.dx + .1), gold = s.gold === 'shelf';
      g.fillStyle = gold ? YELLOW : '#7A93AC'; g.fillRect(sx, sy, sw, 3 * k); g.fillStyle = 'rgba(3,7,11,.4)'; g.fillRect(sx + 2, sy + 3 * k, sw, 3 * k);
      g.setLineDash([3, 4]); g.lineWidth = 1; g.strokeStyle = 'rgba(150,184,218,.28)'; for (let i = shot.history.length; i < Math.min(shot.shelf, 8); i++) { round(g, X(sh.x + i * sh.dx) + 2, Y(sh.y), U(sh.bw) - 4, V(sh.h), 4 * k); g.stroke(); } g.setLineDash([]);
      if (!P.narrow) words('the last messages', X(sh.x - .18), Y(sh.y + sh.h * .65), 600, fs, SOFT, 'right');
    }
    /* who is in the room, as the gateway sees it: a name above every line */
    if (!P.narrow) words('in the room', X(.3), Y(P.chips) + fs * .34, 600, fs, SOFT);
    for (const user of PEOPLE) {
      const mine = shot.members.filter((m) => m.user === user), i = toneOf(user), c = toneRGB(user);
      mine.forEach((m, n) => {
        const cur = shot.phones.find((p) => p.user === user)?.line, dx = mine.length > 1 ? (n - (mine.length - 1) / 2) * (P.narrow ? .72 : .9) : 0, mx = soft(api, 'chip' + m.id, X(P.cx[i] + dx)), my = Y(P.chips), z = fs * (P.narrow ? .98 : 1), old = mine.length > 1 && m.id !== cur, gold = s.gold === 'chip:' + user;
        const pop = since(api, 'chipin' + m.id, 1, 300); pad.font(700, z); const tw = g.measureText(user).width + z * 1.1, th = z * 1.6; g.save(); g.translate(mx, my); const sc = pop < 1 ? .6 + .4 * pop : 1; g.scale(sc, sc); g.fillStyle = gold ? YELLOW : old ? '#56616C' : rgba(blend(c, [10, 18, 28], .06)); round(g, -tw / 2, -th / 2, tw, th, th / 2); g.fill(); g.fillStyle = old && !gold ? '#D7DEE5' : INK; g.textAlign = 'center'; pad.font(700, z); g.fillText(user, 0, z * .36); g.restore();
      });
    }
  }
  function clockIcon(g, x, y, r, t) { g.lineWidth = 1.4; g.strokeStyle = 'rgba(214,230,244,.85)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); const a = (t / 60) * Math.PI * 2 - Math.PI / 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * r * .75, y + Math.sin(a) * r * .75); g.stroke(); }

  /* the lines from the house to the phones. In v1 and later each one has a glass tube at the gateway */
  function wires(api, s) {
    const { g, pad, X, Y, U, V } = api, { P, shot } = s, k = pad.k, y0 = Y(P.house[1] + P.house[3]), { tube } = P;
    for (const l of shot.lines) {
      const i = toneOf(l.user), p = shot.phones.find((q) => q.user === l.user), x = X(tubeX(shot, P, l)), cur = p.line === l.id, dead = !cur, c = toneRGB(l.user), bottom = Y(P.phone.y);
      g.lineCap = 'round';
      if (dead) broken(api, x, y0, Y(tube.bottom + .2));
      else if (p.state === 'moved') { broken(api, x, y0, Y(P.phone.y - .28)); }
      else { g.lineWidth = 8 * k; g.strokeStyle = 'rgba(5,10,15,.9)'; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, bottom); g.stroke(); g.lineWidth = 3.6 * k; g.strokeStyle = p.state === 'ok' ? rgba(blend([38, 58, 77], c, .45)) : '#2B3138'; g.stroke(); if (p.state === 'ok') pad.current(() => { g.beginPath(); g.moveTo(x, y0); g.lineTo(x, bottom); }, .24, 2 * k); }
      g.lineCap = 'butt';
      if (shot.version >= 1) glass(api, s, x, l, cur);
    }
  }
  /* a line that goes nowhere: dashed, with a cross at its end */
  function broken(api, x, y0, y1) {
    const { g, pad } = api, k = pad.k; g.setLineDash([5 * k, 6 * k]); g.lineWidth = 2; g.strokeStyle = 'rgba(150,160,170,.7)'; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y1); g.stroke(); g.setLineDash([]);
    g.strokeStyle = rgba(FAIL, .95); g.lineWidth = 2.6 * k; g.beginPath(); g.moveTo(x - 6 * k, y1 - 1 * k); g.lineTo(x + 6 * k, y1 + 9 * k); g.moveTo(x + 6 * k, y1 - 1 * k); g.lineTo(x - 6 * k, y1 + 9 * k); g.stroke();
  }
  function glass(api, s, x, l, cur) {
    const { g, pad, Y, U, V } = api, { P, shot } = s, k = pad.k, { tube } = P, w = U(tube.w) * (cur ? 1 : .9), y = Y(tube.top), h = Y(tube.bottom) - y, c = toneRGB(l.user), gold = s.gold === 'tube:' + l.user && cur, full = l.queue.length >= shot.queue;
    const f = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0); f.addColorStop(0, 'rgba(140,180,220,.22)'); f.addColorStop(.3, 'rgba(12,22,34,.55)'); f.addColorStop(.75, 'rgba(14,24,36,.55)'); f.addColorStop(1, 'rgba(140,180,220,.2)'); g.save(); if (!cur) g.globalAlpha = .55;
    round(g, x - w / 2, y, w, h, 7 * k); g.fillStyle = f; g.fill(); g.lineWidth = gold ? 3 * k : full ? 2.4 * k : 1.3; g.strokeStyle = gold ? YELLOW : full ? rgba(FAIL) : rgba(blend([150, 184, 218], c, .35), .8); g.stroke(); g.fillStyle = 'rgba(235,245,255,.25)'; g.fillRect(x - w / 2 + 4 * k, y + 4 * k, 2 * k, h - 8 * k);
    g.restore();
  }
  /* the cart of v0: one, on a rail under the house. It goes from line to line and waits at each one */
  function cart(api, s) {
    const { g, pad, X, Y, U, V, words, fs } = api, { P, shot } = s, k = pad.k; if (shot.version !== 0) return;
    const line = shot.cart && shot.lines.find((l) => l.id === shot.cart.line), at = api.where('cart'), x = at ? at.x : X(P.cx[0]), y = Y(P.cart), w = U(P.tube.bw) * 1.16, h = V(.24);
    g.lineWidth = 3 * k; g.strokeStyle = '#4E647A'; g.beginPath(); g.moveTo(X(P.cx[0] - 1.1), y + h + 6 * k); g.lineTo(X(P.cx[3] + 1.1), y + h + 6 * k); g.stroke();
    const stuck = line && line.hand && !line.hand.ping && shot.phones.find((p) => p.user === line.user)?.state !== 'ok';
    const body = stuck ? rgba(FAIL) : s.gold === 'cart' ? YELLOW : '#B9895F'; g.fillStyle = body; round(g, x - w / 2, y, w, h, 4 * k); g.fill(); g.strokeStyle = 'rgba(6,11,17,.6)'; g.lineWidth = 1; g.stroke();
    /* the walls of the cart and its handle */
    g.strokeStyle = body; g.lineWidth = 2.6 * k; g.beginPath(); g.moveTo(x - w / 2, y); g.lineTo(x - w / 2 - 6 * k, y - V(.3)); g.moveTo(x + w / 2, y); g.lineTo(x + w / 2 + 6 * k, y - V(.3)); g.stroke();
    for (const dx of [-.32, .32]) { g.beginPath(); g.arc(x + w * dx, y + h + 3 * k, 5.2 * k, 0, 7); g.fillStyle = '#1C2835'; g.fill(); g.lineWidth = 1.8; g.strokeStyle = '#C9D3DC'; g.stroke(); const a = shot.t * 3; g.beginPath(); g.moveTo(x + w * dx - Math.cos(a) * 4 * k, y + h + 3 * k - Math.sin(a) * 4 * k); g.lineTo(x + w * dx + Math.cos(a) * 4 * k, y + h + 3 * k + Math.sin(a) * 4 * k); g.stroke(); }
  }
  /* v2 and later: a ring by every line, how long the gateway still waits. A sign of life fills it */
  function rings(api, s) {
    const { g, pad, X, Y, U, words, fs } = api, { P, shot } = s; if (shot.version < 2) return;
    for (const l of shot.lines) {
      const left = clamp((PING + WAIT - (shot.t - l.last)) / (PING + WAIT), 0, 1), q = soft(api, 'ring' + l.id, left, 140), cur = shot.phones.find((p) => p.user === l.user)?.line === l.id, x = X(tubeX(shot, P, l) + (P.narrow ? -.62 : -.82)), y = Y(P.ring[1]), r = P.narrow ? Math.max(11.5, 9.5 * pad.k) : 13.5 * pad.k, low = q < .3;
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = '#0B141D'; g.fill(); g.lineWidth = 1; g.strokeStyle = 'rgba(150,184,218,.35)'; g.stroke();
      g.beginPath(); g.arc(x, y, r - (P.narrow ? 1.6 : 2.4), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * q); g.lineWidth = P.narrow ? 2.2 : 3.6 * pad.k; g.strokeStyle = s.gold === 'ring:' + l.user && cur ? YELLOW : low ? rgba(FAIL) : rgba(blend(toneRGB(l.user), [255, 255, 255], .15)); g.stroke();
      const num = String(Math.ceil(q * (PING + WAIT))), z = Math.max(11, r * .86); pad.font(700, z); g.textAlign = 'center'; g.fillStyle = low ? '#FFB3A4' : '#EAF2F8'; g.fillText(num, x, y + z * .36);
    }
  }
  /* a train tunnel over a phone */
  function tunnel(api, s, i) {
    const { g, pad, X, Y, U, V, words, fs } = api, { P, shot } = s, p = shot.phones.find((x) => x.user === PEOPLE[i]); if (!p || p.state !== 'tunnel') return;
    const k = pad.k, q = since(api, 'tunnel' + i, 1, 500), x = X(P.cx[i] - P.phone.w / 2) - 7 * k, w = U(P.phone.w) + 14 * k, y = Y(P.phone.y) - 9 * k, h = V(P.phone.h) + 9 * k, r = Math.min(w / 2, 46 * k);
    const arch = () => { g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r); g.lineTo(x + w, y + h); };
    g.save(); g.globalAlpha = q; arch(); g.closePath(); g.fillStyle = 'rgba(2,5,9,.55)'; g.fill();
    g.lineWidth = 11 * k; g.strokeStyle = '#4A5663'; arch(); g.stroke(); g.setLineDash([13 * k, 3 * k]); g.lineWidth = 7 * k; g.strokeStyle = '#6E7C8A'; arch(); g.stroke(); g.setLineDash([]);
    g.restore(); api.plate('tunnel', x + w / 2, y - 2, fs * .98, SHADE, '#F1F4F6');
  }
  function bubble(api, s) {
    const { g, X, Y, fs, pad } = api, { P, bubble: b } = s; if (!b) return;
    const i = toneOf(b.user), x = X(P.cx[i]), y = Y(P.phone.y) - 16 * pad.k, z = fs * 1.08; api.plate(b.text, x, y, z, PAPER, INK); g.beginPath(); g.moveTo(x - 6 * pad.k, y + z * .7); g.lineTo(x, y + z * 1.35); g.lineTo(x + 6 * pad.k, y + z * .7); g.fillStyle = PAPER; g.fill();
  }

  function under(api) {
    const s = api.view.scene; if (!s) return; house(api, s); wires(api, s); cart(api, s); for (let i = 0; i < 4; i++) phone(api, s, i);
  }
  function over(api) {
    const s = api.view.scene; if (!s) return; rings(api, s); for (let i = 0; i < 4; i++) tunnel(api, s, i); bubble(api, s);
  }
  return createStage(canvas, { ...o, under, over });
}
