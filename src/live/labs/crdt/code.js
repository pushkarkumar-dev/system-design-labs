/* Which lines of the lab the page shows. The lines themselves are read from the Go files when the site is built
   (src/lib/live/code.mjs), so they are always the lab's. `after` says where to start, each entry of `lines` is a piece
   of exactly one line, in order. A line that is missing or not unique stops the build. */
const ADD = 'func (l *List) Add(item string) {', REMOVE = 'func (l *List) Remove(item string) {', MERGE = 'func (l *List) Merge(other *List) {';
export const CODE = {
  'v0-add': { file: 'pkg/v0/list.go', after: ADD, lines: [ADD, 'l.items[item] = true', '}'] },
  'v0-remove': { file: 'pkg/v0/list.go', after: REMOVE, lines: [REMOVE, 'delete(l.items, item)', '}'] },
  'v0-merge': { file: 'pkg/v0/list.go', after: MERGE, lines: [MERGE, 'for item := range other.items {', 'l.items[item] = true', '}', '}'] },
  'v1-add': { file: 'pkg/v1/list.go', after: ADD, lines: [ADD, 'l.added[item] = true', '}'] },
  'v1-remove': { file: 'pkg/v1/list.go', after: REMOVE, lines: [REMOVE, 'if l.Has(item) {', 'l.removed[item] = true', '}', '}'] },
  'v1-has': { file: 'pkg/v1/list.go', after: 'func (l *List) Has(', lines: ['func (l *List) Has(', 'return l.added[item] && !l.removed[item]', '}'] },
  'v1-merge': { file: 'pkg/v1/list.go', after: MERGE, lines: [MERGE, 'for item := range other.added {', 'l.added[item] = true', '}', 'for item := range other.removed {', 'l.removed[item] = true', '}', '}'] },
  'v2-add': { file: 'pkg/v2/list.go', after: ADD, lines: [ADD, 'l.n++', 'tag := Tag{l.phone, l.n}', 'l.added[tag] = item', '}'] },
  'v2-remove': { file: 'pkg/v2/list.go', after: REMOVE, lines: [REMOVE, 'for tag, name := range l.added {', 'if name == item {', 'l.removed[tag] = true', '}', '}', '}'] },
  'v2-merge': { file: 'pkg/v2/list.go', after: MERGE, lines: [MERGE, 'for tag, item := range other.added {', 'l.added[tag] = item', '}', 'for tag := range other.removed {', 'l.removed[tag] = true', '}', '}'] },
  'v3-add': { file: 'pkg/v3/list.go', after: ADD, lines: [ADD, 'l.Remove(item)', 'l.Seen[l.Phone]++', 'tag := Tag{l.Phone, l.Seen[l.Phone]}', 'l.Tags[tag] = item', '}'] },
  'v3-remove': { file: 'pkg/v3/list.go', after: REMOVE, lines: [REMOVE, 'for tag, name := range l.Tags {', 'if name == item {', 'delete(l.Tags, tag)', '}', '}', '}'] },
  'v3-gone': { file: 'pkg/v3/list.go', after: MERGE, lines: ['for tag := range l.Tags {', 'if other.saw(tag) && !other.has(tag) {', 'delete(l.Tags, tag)', '}', '}'] },
  'v3-news': { file: 'pkg/v3/list.go', after: MERGE, lines: ['for tag, item := range other.Tags {', 'if !l.saw(tag) {', 'l.Tags[tag] = item', '}', '}', 'for phone, n := range other.Seen {', 'l.Seen[phone] = max(l.Seen[phone], n)', '}'] },
  'v3-saw': { file: 'pkg/v3/list.go', after: 'func (l *List) saw(tag Tag) bool {', lines: ['func (l *List) saw(tag Tag) bool {', 'return tag.N <= l.Seen[tag.Phone]', '}'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0-add', 'Put something on the list'], ['v0-remove', 'Cross something off'], ['v0-merge', 'Sync: take over what the other one has']],
  [['v1-add', 'Put something on the list'], ['v1-remove', 'Cross something off'], ['v1-has', 'Is it on the list?'], ['v1-merge', 'Sync: take over both sets']],
  [['v2-add', 'Put something on the list'], ['v2-remove', 'Cross out every add that is known here'], ['v2-merge', 'Sync: take over the adds and the crosses']],
  [['v3-add', 'Put something on the list'], ['v3-remove', 'Cross something off'], ['v3-gone', 'Sync: drop what the other one crossed off'], ['v3-news', 'Sync: take what is new, and count it'], ['v3-saw', 'Has this phone seen that add?']],
];
