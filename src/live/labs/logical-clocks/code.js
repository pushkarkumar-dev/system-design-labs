/* The lines of labs/logical-clocks/ that stand next to the picture. The build reads them from there, so the page shows what really runs. */
const V = (n) => `pkg/v${n}/clock.go`;
const RECEIVE = 'func (c *Clock) Receive(msg Stamp) Stamp {', EVENT = 'func (c *Clock) Event() Stamp {', COMPARE = 'func (s Stamp) Compare(other Stamp) int {';

export const CODE = {
  'v0-event': { file: V(0), after: EVENT, lines: [EVENT, 'return Stamp{c.wall(), c.name}', '}'] },
  'v0-receive': { file: V(0), after: RECEIVE, lines: [RECEIVE, 'return c.Event()', '}'] },
  'v0-compare': { file: V(0), after: COMPARE, lines: [COMPARE, 'return cmp.Or(', 'cmp.Compare(s.Wall, other.Wall),', 'cmp.Compare(s.Name, other.Name),', ')', '}'] },
  'v1-event': { file: V(1), after: EVENT, lines: [EVENT, 'c.n++', 'return Stamp{c.n, c.name}', '}'] },
  'v1-receive': { file: V(1), after: RECEIVE, lines: [RECEIVE, 'c.n = max(c.n, msg.N) + 1', 'return Stamp{c.n, c.name}', '}'] },
  'v1-compare': { file: V(1), after: COMPARE, lines: [COMPARE, 'return cmp.Or(', 'cmp.Compare(s.N, other.N),', 'cmp.Compare(s.Name, other.Name),', ')', '}'] },
  'v2-count': { file: V(2), after: 'func (c *Clock) count() Stamp {', lines: ['func (c *Clock) count() Stamp {', 'c.seen[c.name]++', 'return Stamp{c.name, maps.Clone(c.seen)}', '}'] },
  'v2-receive': { file: V(2), after: RECEIVE, lines: [RECEIVE, 'for name, n := range msg.Seen {', 'c.seen[name] = max(c.seen[name], n)', '}', 'return c.count()', '}'] },
  'v2-knows': { file: V(2), after: 'func (s Stamp) Knows(other Stamp) bool {', lines: ['func (s Stamp) Knows(other Stamp) bool {', 'for name, n := range other.Seen {', 'if n > s.Seen[name] {', 'return false', '}', '}', 'return true', '}'] },
  'v2-same': { file: V(2), after: 'func (s Stamp) AtTheSameTime(other Stamp) bool {', lines: ['func (s Stamp) AtTheSameTime(other Stamp) bool {', 'return !other.Knows(s) && !s.Knows(other)', '}'] },
  'v3-event': { file: V(3), after: EVENT, lines: [EVENT, 'c.last = c.latest(c.wall(), c.last.next())', 'return c.last', '}'] },
  'v3-receive': { file: V(3), after: 'func (c *Clock) Receive(msg Stamp) (Stamp, error) {', lines: ['func (c *Clock) Receive(msg Stamp) (Stamp, error) {', 'now := c.wall()', 'if msg.Wall > now+MaxAhead {', 'return Stamp{}, tooFarAhead(msg, now)', '}', 'c.last = c.latest(now, c.last.next(), msg.next())', 'return c.last, nil', '}'] },
  'v3-latest': { file: V(3), after: 'func (c *Clock) latest(now int64, stamps ...Stamp) Stamp {', lines: ['func (c *Clock) latest(now int64, stamps ...Stamp) Stamp {', 'top := Stamp{Wall: now}', 'for _, s := range stamps {', 'if s.Compare(top) > 0 {', 'top = s', '}', '}', 'top.Name = c.name', 'return top', '}'] },
  'v3-compare': { file: V(3), after: COMPARE, lines: [COMPARE, 'return cmp.Or(', 'cmp.Compare(s.Wall, other.Wall),', 'cmp.Compare(s.Counter, other.Counter),', 'cmp.Compare(s.Name, other.Name),', ')', '}'] },
};

export const PIECES = [
  [['v0-event', 'Something happens here'], ['v0-receive', 'A message arrives'], ['v0-compare', 'Sort the log']],
  [['v1-event', 'Something happens here'], ['v1-receive', 'A message arrives'], ['v1-compare', 'Sort the log']],
  [['v2-count', 'Something happens here'], ['v2-receive', 'A message arrives'], ['v2-knows', 'Who knew what?'], ['v2-same', 'At the same time']],
  [['v3-event', 'Something happens here'], ['v3-receive', 'A message arrives'], ['v3-latest', 'The highest time stays'], ['v3-compare', 'Sort the log']],
];
