/* One picture of the square (people, the list of friendships, a card) and one of the city, as the board wants them. */
import { NAMES } from './graph.js';

export function squareView(l, town, sq, { press = false, start = 0, picking = false, bubble = true } = {}) {
  const { list = true, own = false, card = false, want = false, fresh = false } = sq, bricks = [], labels = [], marks = [];
  const boxes = NAMES.map((name, p) => ({ k: 'p' + p, kind: 'person', at: l.people[p], name, press: press ? 'p:' + p : undefined, ring: picking && p === start ? 1 : 0, ringTone: 'ask' }));
  const edges = [...town.edges.values()], mine = NAMES.map(() => 0);
  if (list) edges.forEach((e, i) => {
    const owner = mine[e.from]++, [x, y] = l.people[e.from], size = own ? [l.piece.w, l.piece.h] : [l.list.w, l.list.h - .06];
    bricks.push({
      k: 'e' + e.id, size, at: own ? [x - l.piece.w / 2, y + l.piece.down + owner * l.piece.h] : [l.list.at[0], l.list.at[1] + i * l.list.h],
      text: own ? `knows ${NAMES[e.to]}` : l.narrow ? `${NAMES[e.from]}, ${NAMES[e.to]}` : `${NAMES[e.from]} knows ${NAMES[e.to]}`, short: own ? NAMES[e.to] : `${NAMES[e.from]}, ${NAMES[e.to]}`,
      enter: fresh ? 'drop' : undefined, press: press ? 'cut:' + e.id : undefined,
    });
  });
  if (list && !own) labels.push({ k: 'lt', at: [l.list.at[0] + l.list.w / 2, l.list.at[1] - .14], text: 'All friendships' });
  if (card) {
    const [x, y, w, h] = l.card;
    bricks.push({ k: 'card', at: [x, y + .2], size: [w, h], text: `${NAMES[start]}: ${start}`, solid: true, enter: fresh ? 'drop' : undefined, tone: 1 });
    labels.push({ k: 'ct', at: [x + w / 2, y], text: 'Name cards' }, { k: 'cm', at: [x + w / 2, y + h + .75], text: town.strangers ? (l.narrow ? '1,004 more' : 'and 1,004 more') : (l.narrow ? '4 more' : 'and 4 more'), size: .95, tone: 0 });
  }
  if (want && bubble) marks.push({ k: 'want', to: 'p0', text: l.narrow ? 'Who?' : 'Who should I invite?', side: l.narrow ? 'left' : 'top' });
  return { size: l.size, stretch: [.7, 1.9], boxes, bricks, labels, marks, sq: { edges, strangers: town.strangers, at: start, ...sq } };
}

export function cityView(l, city) {
  return { size: l.size, stretch: [.7, 1.9], city };
}
