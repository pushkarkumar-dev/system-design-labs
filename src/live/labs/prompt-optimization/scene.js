/* The picture of the page from a few plain facts: which five cards are on the sheet, the ticket that the model reads,
   the lamps, the dots and the envelope. story.js and live.js both use it, a laptop and a phone get their own places. */

export const TONE = { billing: 0, shipping: 1, returns: 2, account: 3 };

const WIDE = {
  size: [14, 7.35],
  sheet: [.1, .6, 4.05, 4.15], places: [.22, 1.6, 3.81, 3.05], ask: { x: .3, y: .98, w: 3.7 },
  pile: [4.3, .6, 4.66, 4.15],
  field: { x: 9.85, y: .85, w: 3.8, h: 3.6 }, legend: { x: 9.3, y: 4.86, w: 4.6 },
  ticket: { x: .15, y: 5.02, w: 8.45, h: .82 }, lamps: { x: .15, y: 6.08, w: 8.45, h: 1.2 },
  env: { x: 9.9, y: 5.15, w: 3.2, h: 1.7 }, note: { x: 11.5, y: 6.1, w: 4.4 },
  front: [[.2, 1.5, 3.2, 2.3], [3.6, 1.5, 3.2, 2.3], [7, 1.5, 3.2, 2.3], [10.4, 1.5, 3.2, 2.3]],
  side: [[4.55, .9, 2.05, 1.7], [6.75, .9, 2.05, 1.7], [4.55, 2.85, 2.05, 1.7], [6.75, 2.85, 2.05, 1.7]],
  /* a test of many searches has the whole board */
  big: { field: { x: .95, y: .95, w: 12.6, h: 4.7 }, legend: { x: 3, y: 6.3, w: 8 }, note: { x: 7, y: 7, w: 12 }, env: { x: 11.2, y: 5.9, w: 2.3, h: 1.1 }, money: { x: 1, y: 1.3, w: 12, h: 1.3 }, safe: { x: 5.4, y: 3.9, w: 3.2, h: 2 } },
};
const PHONE = {
  size: [8, 6.5],
  sheet: [.08, .55, 3.06, 3.55], places: [.14, 1.13, 2.94, 2.9], ask: { x: .24, y: .96, w: 2.8 },
  pile: [3.3, .55, 1.46, 3.55],
  field: { x: 5.45, y: .76, w: 2.45, h: 2.95 }, legend: { x: 4.85, y: 4.1, w: 3.15 },
  ticket: { x: .08, y: 4.46, w: 7.84, h: .72 }, lamps: { x: .08, y: 5.38, w: 4.95, h: 1.08 },
  env: { x: 5.65, y: 5.25, w: 2, h: .92 }, note: { x: 6.55, y: 5.85, w: 2.8 },
  front: [[.15, .9, 3.75, 1.5], [4.1, .9, 3.75, 1.5], [.15, 2.6, 3.75, 1.5], [4.1, 2.6, 3.75, 1.5]],
  /* a phone has no room for empty places: the sheet is small and the teams stand under it */
  side: [[.08, 1.65, 2.35, 1.15], [2.55, 1.65, 2.35, 1.15], [.08, 2.95, 2.35, 1.15], [2.55, 2.95, 2.35, 1.15]],
  small: [.08, .55, 4.82, .92],
  big: { field: { x: .9, y: .9, w: 6.95, h: 3.6 }, legend: { x: .4, y: 5.05, w: 7.2 }, note: { x: 2.8, y: 5.85, w: 5 }, env: { x: 5.9, y: 5.4, w: 1.7, h: .8 }, money: { x: .25, y: 1.2, w: 7.5, h: 1.3 }, safe: { x: 2.7, y: 3.25, w: 2.6, h: 1.65 } },
};

/* a: { data, sheet: [places in the pile], stone, pileName, pick (cards of the pile that can be pressed), focus, faded,
     ticket: { k, text, short, says, right, wait }, lamps: { k, list, n, words, pace }, field: { slots, best, dots, real, line },
     legend: [[words, short, 'says' | 'real', bad]], env: { open, broken, value, name, short }, note, marks, sends } */
export const scene = (a) => (room) => {
  /* on a phone the teams only stand where no card is */
  if (room.narrow && a.teams === 'side' && a.sheet?.length) a = { ...a, teams: undefined };
  const base = room.narrow ? PHONE : WIDE, small = room.narrow && a.teams === 'side', L = a.big ? { ...base, ...base.big } : small ? { ...base, sheet: base.small } : base, on = a.sheet ?? [], bricks = (a.teams === 'front' || a.big ? [] : a.data.pool).map((e, i) => {
    const at = on.indexOf(i), k = `c${i}`, base = { k, tone: TONE[e.team], focus: a.focus?.includes(i), ...(a.pick ? { press: `card:${i}` } : {}) };
    if (at >= 0) return { ...base, on: 'places', i: at, text: `${e.topic}: ${e.team}`, short: e.topic, solid: !!a.stone };
    if (a.teams) return null;
    const bare = room.narrow || a.faded;
    return { ...base, on: 'pile', i, text: bare ? '' : e.topic, sub: bare ? undefined : e.team, dim: a.faded };
  }).filter(Boolean);
  const tray = (k, [x, y, w, h], more) => ({ k, at: [x, y], size: [w, h], ...more });
  const mid = ([x, y, w, h]) => [x + w / 2, y + h / 2];
  return {
    size: L.size, quick: a.quick, bricks,
    trays: a.teams === 'front' || a.big ? [] : [
      tray('sheet', L.sheet, { name: 'The prompt', short: 'Prompt' }),
      ...(small ? [] : [tray('places', L.places, { slots: [1, 5], inset: .06 })]),
      ...(a.teams ? [] : [tray('pile', L.pile, { name: '20 old tickets', short: 'Pile', slots: [4, 5], inset: .08 })]),
    ],
    marks: (a.marks || []).filter((m) => !(room.narrow && m.wide)).map((m) => ({ ...m, text: room.narrow ? m.short ?? m.text : m.text })),
    sends: (a.sends || []).map((s) => ({ ...s, from: s.from === 'sheet' ? mid(L.sheet) : mid(L.pile), to: [L.ticket.x + L.ticket.w * .72, L.ticket.y] })),
    art: {
      ...(a.teams === 'front' || a.big ? {} : { sheet: { ...L.ask, lines: room.narrow ? ['Which team?'] : ['Which team? Say one word: billing,', 'shipping, returns or account.'] } }),
      ...(a.teams ? { teams: { k: a.ticket?.k ?? '', who: a.who ?? 'Nina', got: a.got, want: a.want, boxes: Object.entries(TONE).map(([team, tone], i) => [team, tone, ...L[a.teams][i]]) } } : {}),
      ...(a.ticket ? { ticket: { ...L.ticket, ...a.ticket } } : {}),
      ...(a.lamps ? { lamps: { ...L.lamps, ...(room.narrow && a.lamps.words ? { w: 7.84 } : {}), ...a.lamps } } : {}),
      ...(a.field ? { field: { ...L.field, title: 'Right of 100', short: 'Score', ...a.field } } : {}),
      ...(a.legend ? { legend: { ...L.legend, parts: a.legend } } : {}),
      ...(a.money ? { money: { ...L.money, ...a.money } } : {}),
      ...(a.env ? { env: { ...(a.money ? L.safe : L.env), ...a.env } } : {}),
      ...(a.note ? { note: { ...L.note, text: a.note, short: a.noteShort } } : {}),
    },
  };
};

/* the dots and the two lines of a search: history holds { score }, real the true share of each trial's prompt */
export function chart(history, { slots, truth, line, now = -1, title, from = history.length } = {}) {
  let best = 0, lead = 0; const bests = [], reals = [];
  history.forEach((t, i) => { if (t.score > best) { best = t.score; lead = i; } bests.push(best); if (truth) reals.push(truth[lead]); });
  return { slots: slots ?? Math.max(10, history.length), best: bests, real: truth ? reals : undefined, line, ...(title ? { title } : {}), dots: history.map((t, i) => ({ k: i, i, v: t.score, now: i === now, win: i === lead && history.length > 1, wait: Math.max(0, i - from) * 170 })) };
}

export const ticketLine = (who, example) => ({ text: `${who}: ${example.ticket.replace(/^Order \d+: /, '')}`, short: `${who}: the ${example.topic} for my ${example.thing}?` });
export const percent = (v) => Math.round(v * 100);
