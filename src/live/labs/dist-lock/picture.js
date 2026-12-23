/* What the lock lab looks like: workers on the left, the hook of the lock server in the middle, the account on the right.
   Drawn for this lab alone: a key of glass with a ring of time, which melts when the time is over; a hook to hang it on;
   and the small stopped watch of a worker who sleeps. From v2 a door stands before the account and keeps the newest number. */
import { createStage as board } from '../../board.js';
import { INK, PAPER, YELLOW } from '../../ink.js';

export const NAME = { ana: 'Ana', ben: 'Ben', cem: 'Cem', bank: 'Bank' };
const WIDE = { size: [14, 7], person: [1.05, 1.8, 2.25], hand: 3.9, slip: [1.62, .9, 1.85, .66], hook: [5.7, 4.3], door: [8.55, 4.3], acct: [10.1, 1.0, 3.6, 5.5], amount: [.35, .55, 2.9, 1.8], chip: [.35, 2.75, 2.9, .7, .8], counter: [4.95, 5.55, 1.9, .66], redis: [4.7, 5.35, 2.4, 1.0], seen: [7.75, .9, 1.6, .7] };
const PHONE = { size: [8, 6.7], person: [.7, 1.45, 2.1], hand: 2.55, slip: [1.12, .7, 1.1, .56], hook: [3.45, 3.75], door: [4.95, 3.75], acct: [5.8, .55, 2.15, 5.0], amount: [.13, .55, 1.9, 1.35], chip: [.13, 2.15, 1.9, .6, .68], counter: [2.75, 4.8, 1.4, .56], redis: [2.55, 4.6, 1.8, .9], seen: [4.25, .55, 1.4, .6] };

export function scene(s) {
  return ({ narrow }) => {
    const D = narrow ? PHONE : WIDE, { v, bank, people, shown } = s, boxes = [], bricks = [], trays = [], row = (i) => D.person[1] + i * D.person[2], seat = (id) => Math.max(0, people.findIndex((p) => p.id === id));
    people.forEach((p, i) => {
      const y = row(i); boxes.push({ k: p.id, at: [D.person[0], y], kind: 'person', size: narrow ? .78 : 1, name: NAME[p.id], off: p.state !== undefined, offText: 'asleep', tag: p.state === 'crashed' ? ['crashed', 'bad'] : narrow && p.state === 'asleep' ? null : undefined, press: p.press });
      if (p.slip) bricks.push({ k: `slip_${p.id}`, at: [D.slip[0], y - D.slip[1] - (narrow ? .1 : 0)], size: [D.slip[2], D.slip[3]], text: p.slip[0], short: p.slip[1] ?? p.slip[0], hurt: p.bad ? 1 : 0, enter: 'drop' });
    });
    boxes.push({ k: 'hook', at: D.hook, kind: 'hook', name: narrow && people.length > 2 ? 'Locks' : 'Lock server', short: 'Locks', focus: s.focus === 'hook' });
    for (const key of bank.keys()) {
      if (key.on !== 'hook' && !people.some((p) => p.id === key.on)) continue;
      const at = key.on === 'hook' ? [D.hook[0], D.hook[1] + .02] : [D.hand, row(seat(key.on)) + .02];
      boxes.push({ k: key.id, at, kind: 'key', fill: key.melted ? 1 : 0, ring: key.ring ?? 0, ringTone: key.ring > .35 ? 'ask' : 'fail', tag: key.n ? [String(key.n), key.melted ? 'dark' : 'gold'] : undefined, size: narrow ? .95 : 1 });
    }
    if (v >= 2) {
      boxes.push({ k: 'door', at: D.door, kind: 'door', name: 'Door', tag: [narrow ? String(bank.newest) : `saw ${bank.newest}`, 'plain'], hot: s.shut ? 1 : 0, focus: s.focus === 'door' });
      if (v === 3) trays.push({ k: 'redis', at: [D.redis[0], D.redis[1]], size: [D.redis[2], D.redis[3]], look: 'shelf', name: 'Redis' });
      bricks.push({ k: 'counter', at: [D.counter[0], D.counter[1]], size: [D.counter[2], D.counter[3]], text: `counter ${bank.last}`, short: `no. ${bank.last}`, solid: v === 3, hurt: s.counterLost ? 1 : 0, focus: s.focus === 'counter' });
      if (shown) bricks.push({ k: 'shown', at: [D.seen[0], D.seen[1]], size: [D.seen[2], D.seen[3]], text: `shows ${shown.n}`, short: `${shown.n}?`, hurt: shown.no ? 1 : 0, tick: shown.no ? 0 : 1, enter: 'drop' });
    }
    const [ax, ay] = D.acct; trays.push({ k: 'acct', at: [ax, ay], size: [D.acct[2], D.acct[3]], look: 'panel', name: 'Account', side: 'top', focus: s.focus === 'acct', cells: false });
    bricks.push({ k: 'amount', at: [ax + D.amount[0], ay + D.amount[1]], size: [D.amount[2], D.amount[3]], text: String(bank.value), big: 2.4, solid: true, hurt: s.hurt ? 1 : 0 });
    bank.chips.slice(-3).forEach((c, i) => bricks.push({ k: `chip${c.id}`, at: [ax + D.chip[0], ay + D.chip[1] + i * D.chip[4]], size: [D.chip[2], D.chip[3]], text: c.n < 0 ? `${NAME[c.who]} paid in ${-c.n}` : `${NAME[c.who]} took ${c.n}`, short: c.n < 0 ? `+${-c.n}` : `${NAME[c.who]} −${c.n}`, solid: true, enter: 'drop' }));
    return { size: D.size, boxes, bricks, trays, sends: (s.sends || []).map((q) => ({ ...q, text: narrow ? q.short ?? q.text : q.text })), marks: s.marks, crash: s.crash, quick: s.live, jolt: s.jolt, asleep: people.filter((p) => p.state === 'asleep').map((p) => p.id), stretch: [.7, 1.8] };
  };
}

/* ---------- the key of glass, and the hook ---------- */
function key({ g, S, X, Y }) {
  const f = S.fill, flat = 1 - .86 * f, wide = 1 + .5 * f;
  if (f > .05) { g.beginPath(); g.ellipse(X, Y - 2, 27 * f, 10 * f, 0, 0, 7); g.fillStyle = 'rgba(130,190,230,.4)'; g.fill(); }
  g.save(); g.translate(X, Y - 6 * flat); g.scale(wide, flat); g.lineJoin = 'round';
  const shape = () => { g.beginPath(); g.arc(0, -40, 12, Math.PI * .66, Math.PI * .34); g.lineTo(4, -21); g.lineTo(13, -21); g.lineTo(13, -15); g.lineTo(4, -15); g.lineTo(4, -10); g.lineTo(11, -10); g.lineTo(11, -4); g.lineTo(4, -4); g.lineTo(0, 0); g.lineTo(-4, -4); g.lineTo(-4, -30); g.closePath(); g.moveTo(5, -40); g.arc(0, -40, 5, 0, Math.PI * 2, true); };
  shape(); const fill = g.createLinearGradient(-12, -52, 12, 0); fill.addColorStop(0, `rgba(225,244,255,${.92 - .45 * f})`); fill.addColorStop(1, `rgba(110,178,224,${.72 - .3 * f})`); g.fillStyle = fill; g.fill('evenodd'); g.lineWidth = 1.4; g.strokeStyle = 'rgba(255,255,255,.75)'; g.stroke();
  g.beginPath(); g.moveTo(-8, -45); g.lineTo(-2, -50); g.moveTo(-2, -27); g.lineTo(-2, -9); g.strokeStyle = `rgba(255,255,255,${.8 * (1 - f)})`; g.lineWidth = 1.6; g.stroke(); g.restore();
  for (let i = 0; i < 2 && f > .5; i++) { const q = (S.t * .7 + i * .5) % 1; g.beginPath(); g.arc(X - 9 + i * 19, Y - 14 + 14 * q, 2.2 * (1 - q * .5), 0, 7); g.fillStyle = `rgba(160,210,245,${.8 * (1 - q)})`; g.fill(); }
}
function hook({ g, box, P, S }) {
  box(-30, -10, 0, 60, 20, 6, S.pulse * .4); box(-28, -7, 6, 6, 6, 62); box(22, -7, 6, 6, 6, 62); box(-28, -7, 68, 56, 6, 7, S.pulse * .5);
  const [x, y] = P(0, -4, 68); g.strokeStyle = 'rgba(206,220,235,.85)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 7); g.arc(x - 3, y + 7, 3, 0, Math.PI * .9); g.stroke();
}
function watch(api, id) {
  const { g, pad } = api, r = api.where(id); if (!r) return; const R = Math.max(8, r.w * .2), x = r.x + r.w * .02, y = r.y + r.h * .5;
  g.beginPath(); g.arc(x, y, R, 0, 7); g.fillStyle = PAPER; g.fill(); g.lineWidth = R * .22; g.strokeStyle = INK; g.stroke(); g.beginPath(); g.moveTo(x, y - R * .62); g.lineTo(x, y); g.lineTo(x + R * .45, y + R * .2); g.stroke();
  g.fillStyle = INK; g.fillRect(x - R * .2, y - R * 1.42, R * .4, R * .36); const q = pad.calm ? .4 : (pad.time * .6) % 1; pad.words('z', x - R * 1.3, y - R * (.5 + q), 700, Math.max(11, R * (1 + q * .5)), `rgba(236,238,239,${1 - q * .7})`, 'center');
}
export const createStage = (canvas, o) => board(canvas, { ...o, kinds: { key: [56, key], hook: [84, hook] }, over(api) { for (const id of api.view.asleep || []) watch(api, id); } });
