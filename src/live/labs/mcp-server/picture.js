/* Where things stand: one state of the room (from story.js or live.js) becomes one view for the board. On the left the app with
   what is said in it, in the middle the way of the messages, then the server programs, on the right the GPUs and their jobs.
   Everything is a tray of the board without a look of its own. rack.js draws it. */

const WIDE = {
  size: [14, 7], app: [.1, .2, 3.55, 6.55], two: [[.1, .12, 3.55, 3.3], [.1, 3.55, 3.55, 3.3]], mouth: [3.8, 8.45], chip: 1.5, chipH: .86,
  chips: { 1: [2.6], 2: [1.55, 3.75], 3: [1.15, 2.75, 4.35] }, pair: [1.75, 5.2], mid: 2.6, room: [10.1, .12, 3.8, 6.76],
  gpu: (i) => [10.28 + (i % 4) * .89, .68 + Math.floor(i / 4) * 1.18, .78, 1.06], jobs: (i) => [10.28, 3.42 + i * 1.66, 3.45, 1.46],
  web: [4.55, 5.5, 2.5, 1.25], note: [6.15, .55], tube: .98,
};
const PHONE = {
  size: [8, 6], app: [.03, .05, 2.45, 5.9], two: [[.03, .03, 2.45, 2.94], [.03, 3.02, 2.45, 2.94]], mouth: [2.55, 4.22], chip: 1.02, chipH: .76,
  chips: { 1: [2], 2: [1.35, 3.05], 3: [1, 2.3, 3.6] }, pair: [1.5, 4.5], mid: 2, room: [5.32, .03, 2.65, 5.94],
  gpu: (i) => [5.4 + (i % 4) * .63, .55 + Math.floor(i / 4) * 1.02, .57, .92], jobs: (i) => [5.4, 2.82 + i * 1.55, 2.48, 1.42],
  web: [2.55, 4.55, 1.7, 1.38], note: [3.4, .45], tube: .92,
};

/* s = { v, apps: [{ who, lines: [{ t, short, kind, wait }], bar, card: { text, short, wait }, away }], chips: [{ name, short, sub, hot, off }],
     jobs: [[name, run, hours, gone, wait]] or cols: [{ title, short, jobs }], gpus: [{ job, test, ok }], msgs: [{ k, app, chip, back, text, short, kind, stamp,
     ms, wait, end, p, lane, web }], web: { said, short, bad, wait }, note: { text, short, bad }, dim, press, k } */
export const scene = (s) => ({ narrow }) => {
  const L = narrow ? PHONE : WIDE, trays = [], v = s.v, pair = s.apps.length > 1;
  const put = (k, box, more) => trays.push({ k, at: [box[0], box[1]], size: [box[2], box[3]], look: 'none', ...more });
  const chipY = (i) => (s.pair ? L.pair[i] : L.chips[s.chips.length][i]), appY = (i) => (pair ? L.pair[i] : L.mid);
  /* ---------- the server's room ---------- */
  put('room', L.room, { room: { dim: !!s.dim }, dim: false });
  s.gpus.forEach((g, i) => put('g' + i, L.gpu(i), { gpu: { ...g, n: i + 1, dim: !!s.dim && !g.test } }));
  const cols = s.cols || [{ jobs: s.jobs }];
  cols.forEach((col, c) => col.jobs.forEach(([name, run, hours, gone, wait], i) => {
    const b = L.jobs(i), box = cols.length > 1 ? (narrow ? [b[0], 2.72 + c * 1.62 + i, b[2], i ? .6 : .97] : [b[0], 3.3 + c * 1.78 + i * .82, b[2], .76]) : b;
    put(`job${s.round || 0}-${c}-${name}`, box, { job: { name, run, hours, gone, wait: wait || 0, small: cols.length > 1, hue: i, title: cols.length > 1 && !i ? (narrow ? col.short : col.title) : null, dim: !!s.dim } });
  }));
  /* ---------- the programs, and the way to each of them ---------- */
  s.chips.forEach((q, i) => put('chip' + i, [L.mouth[1], chipY(i) - L.chipH / 2, L.chip, L.chipH], { chip: { ...q, door: v > 0 } }));
  const x0 = L.mouth[0], x1 = L.mouth[1];
  const route = (app, chip, lane) => {
    const a = [x0, appY(app)], b = [x1, chipY(chip)];
    if (!v) return [a, [(x0 + x1) / 2, (a[1] + b[1]) / 2], b];
    const bend = (lane ?? 0) * (narrow ? .8 : 1.05); return [a, [(x0 + x1) / 2, (a[1] + b[1]) / 2 + bend * 2], b];
  };
  if (!v) s.chips.forEach((q, i) => put('tube' + i, [x0, chipY(i) - L.tube / 2, x1 - x0, L.tube], { tube: { label: narrow ? '' : 'a pipe' } }));
  else (s.lines || []).forEach((l, i) => put(`way${l.app}-${l.chip}-${l.lane ?? 0}`, [x0, appY(l.app), .01, .01], { way: { pts: route(l.app, l.chip, l.lane), open: l.open, cut: l.cut, silent: l.silent } }));
  if (v && !(s.lines || []).length) s.chips.forEach((q, i) => put(`rest${i}`, [x0, appY(0), .01, .01], { way: { pts: route(0, i, 0), rest: true } }));
  /* ---------- the app ---------- */
  s.apps.forEach((p, i) => put('app' + p.who, pair ? L.two[i] : L.app, { app: { ...p, small: pair, lines: undefined, bar: p.bar, card: undefined } }));
  s.apps.forEach((p, i) => {
    const box = pair ? L.two[i] : L.app;
    put('talk' + p.who, box, { talk: { lines: p.lines.map((l) => ({ ...l, text: narrow && l.short ? l.short : l.t })), round: s.round || 0, who: p.who, room: (p.card ? (narrow ? 2.9 : 3.4) : p.bar !== undefined && p.bar !== null ? 1 : .05) } });
    if (p.card) put(`card${p.who}${s.round || 0}-${p.card.n || 0}`, narrow ? [box[0] + .08, box[1] + box[3] - 2.8, box[2] - .16, 2.72] : [box[0] + .12, box[1] + box[3] - 3.28, box[2] - .24, 3.16], { card: { ...p.card, text: narrow && p.card.short ? p.card.short : p.card.text, press: !!s.press } });
    if (p.bar !== undefined && p.bar !== null && !p.card) put('bar' + p.who, narrow ? [box[0] + .14, box[1] + box[3] - .82, box[2] - .28, .66] : [box[0] + .2, box[1] + box[3] - .9, box[2] - .4, .72], { bar: { n: p.bar, wait: p.barWait || 0, times: p.times } });
  });
  /* ---------- a web page that wants to call too ---------- */
  if (s.web) put('web', L.web, { web: { ...s.web, text: narrow ? s.web.short : s.web.said } });
  /* ---------- the messages on their way ---------- */
  for (const m of s.msgs || []) {
    let pts = route(m.app || 0, m.chip || 0, m.lane);
    if (m.web) pts = [[L.web[0] + L.web[2] * .6, L.web[1]], [x1 - (narrow ? .9 : 1.6), L.web[1] - .9], [x1, chipY(m.chip || 0) + L.chipH * .2]];
    else if (!v) pts = pts.map(([x, y]) => [x, y + (m.back ? .23 : -.23)]);
    else if (m.back) pts = narrow ? pts.map(([x, y]) => [x, y + .5]) : [pts[0], [pts[1][0], pts[1][1] + .42], pts[2]];
    if (narrow && (v ? m.end && m.stamp && !m.back : m.back && m.wait)) pts = pts.map(([x, y]) => [x, y + (v ? -.62 : .56)]);   // two at a time: one above the other
    if (m.back) pts = [pts[2], pts[1], pts[0]];
    put('msg' + m.k, [pts[0][0], pts[0][1], .01, .01], { msg: { ...m, pts, text: narrow && m.short !== undefined ? m.short : m.text, end: narrow && !m.back && m.end ? m.end * .74 : m.end } });
  }
  if (s.note) put('note' + (s.note.text), [...L.note, .01, .01], { note: { ...s.note, text: narrow ? s.note.short ?? s.note.text : s.note.text } });
  return { size: L.size, quick: s.quick, trays, sends: [], jolt: s.jolt };
};
