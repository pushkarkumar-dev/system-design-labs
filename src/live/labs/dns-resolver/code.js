/* Which lines of the lab the page shows. The lines themselves are read from the Go files when the site is built
   (src/lib/live/code.mjs), so they are always the lab's. */
export const CODE = {
  'v0-walk': { file: 'pkg/dns/v0.go', after: 'func (r *Resolver) walk(', lines: ['zone := r.root', 'for {', 'found, next, err := r.askZone(zone, q, t)', 'if next == nil || err != nil {', 'return found, err', 'zone = next'] },
  ask: { file: 'pkg/dns/resolver.go', after: 'func (r *Resolver) ask(', lines: ['query := &Message{', 'ID:       randomID(),', 'accept := func(packet []byte) bool {', 'm, err := Parse(packet)', 'if m.ID != query.ID || m.Question != q {', 'return false', 'reply = m'] },
  wire: { file: 'pkg/dns/message.go', after: 'func appendName(', lines: ['for label := range strings.SplitSeq(name, ".") {', 'b = append(b, byte(len(label)))', 'b = append(b, label...)', 'return append(b, 0)'] },
  read: { file: 'pkg/dns/message.go', after: 'func (r *reader) name()', lines: ['n := int(r.take(1)[0])', 'case n == 0:', 'case n >= 192:', 'to := (n-192)<<8 | int(r.take(1)[0])', 'before, r.at = to, to', 'label := r.take(n)'] },
  'v1-once': { file: 'pkg/dns/v1.go', after: 'func (r *Resolver) walkOnce(', lines: ['if known, ok := r.look(q); ok {', 'return known, nil', 'found, err := r.walk(q, t)', 'if err == nil && len(found.records) > 0 {', 'r.write(q, found)'] },
  look: { file: 'pkg/dns/v1.go', after: 'func (r *Resolver) look(', lines: ['for _, kind := range []uint16{q.Type, CNAME, allTypes} {', 'note, ok := r.notes[Question{q.Name, kind}]', 'if ok && ahead(note.until) {', 'return note, true'] },
  left: { file: 'pkg/dns/reply.go', after: 'func (f finding) left(', lines: ['some := slices.Clone(records)', 'for i := range some {', 'some[i].TTL = uint32', 'return some'] },
  'v2-rest': { file: 'pkg/dns/v2.go', after: 'func (r *Resolver) walkTheRest(', lines: ['if known, ok := r.look(q); ok {', 'zone := r.nearest(q.Name)', 'found, next, err := r.askZone(zone, q, t)', 'if err == errNoReply && zone.noted {', 'zone = r.crossOut(zone, q.Name)', 'if next == nil {', 'r.write(q, found)', 'r.remember(next)', 'zone = next'] },
  'v2-near': { file: 'pkg/dns/v2.go', after: 'func (r *Resolver) nearest(', lines: ['for name != "" {', 'zone, ok := r.zones[name]', 'if ok && ahead(zone.until) {', 'return zone', '_, name, _ = strings.Cut(name, ".")', 'return r.root'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['v0-walk', 'Walk from the root to the answer'], ['ask', 'Believe only a reply with our number'], ['wire', 'How a name travels'], ['read', 'A name that points further up']],
  [['v1-once', 'Look first, then walk'], ['look', 'A line counts while its time lasts'], ['left', 'Hand on only the time that is left'], ['ask', 'Believe only a reply with our number']],
  [['v2-rest', 'Start as far down as you can'], ['v2-near', 'The closest signpost'], ['look', 'A line counts while its time lasts'], ['left', 'Hand on only the time that is left'], ['ask', 'Believe only a reply with our number']],
];
