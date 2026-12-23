/* Which lines of the lab the page shows. The lines themselves are read from the Go files when the site is built. */
export const CODE = {
  'v0-append': { file: 'pkg/broker/v0.go', after: 'func (l *MemLog) Append(', lines: ['func (l *MemLog) Append(', 'offset := int64(len(l.messages))', 'l.messages = append(', 'return offset, nil', '}'] },
  'v0-read': { file: 'pkg/broker/v0.go', after: 'func (l *MemLog) Read(', lines: ['func (l *MemLog) Read(', 'end := int64(len(l.messages))', 'if from < 0 || from > end {', 'return nil, ErrOffset', 'for n := from; n < end && len(out) < max; n++ {', 'out = append(out, Message{n, l.messages[n]})', 'return out, nil', '}'] },
  'v1-append': { file: 'pkg/broker/v1.go', after: 'func (l *FileLog) Append(', lines: ['func (l *FileLog) Append(', 'offset := l.next', 'if err := l.write(offset, payload); err != nil {', 'l.next++', 'waiting := l.next - l.flushed', 'if waiting >= l.flushEvery {', 'return offset, l.flush()', 'return offset, nil', '}'] },
  'v1-flush': { file: 'pkg/broker/v1.go', after: 'func (l *FileLog) flush() error {', lines: ['if l.broken == nil && l.flushed < l.next {', 'l.broken = l.file.Sync()', 'if l.broken == nil {', 'l.flushed = l.next'] },
  'v1-open': { file: 'pkg/broker/v1.go', after: 'func openFile(path string', lines: ['m, err := readRecord(r)', 'if err == io.EOF || err == errTorn', 'break', 'l.size += int64(headerSize + len(m.Payload))', 'l.next++'] },
  'v1-scan': { file: 'pkg/broker/v1.go', after: 'func (l *FileLog) scan(', lines: ['for len(out) < max {', 'm, err := readRecord(r)', 'if m.Offset < from {', 'l.skipped++', 'continue', 'out = append(out, m)'] },
  'v2-append': { file: 'pkg/broker/v2.go', after: 'func (l *SegmentLog) Append(', lines: ['if l.last().size >= l.sizes.SegmentBytes {', 'if err := l.newFile(); err != nil {', 'file := l.last()', 'pos := file.size', 'offset, err := file.Append(payload)', 'file.note(offset, pos)'] },
  'v2-note': { file: 'pkg/broker/v2.go', after: 'func (s *segment) note(', lines: ['func (s *segment) note(', 'if s.count%s.every == 0 {', 's.index = append(s.index, entry{offset, pos})', 's.count++'] },
  'v2-read': { file: 'pkg/broker/v2.go', after: 'func (l *SegmentLog) Read(', lines: ['func (l *SegmentLog) Read(', 'for _, file := range l.files[l.fileOf(from):] {', 'start := file.find(from)', 'part, err := file.scan(start, from, max-len(out))', 'out = append(out, part...)'] },
  'v2-drop': { file: 'pkg/broker/v2.go', after: 'func (l *SegmentLog) DropBefore(', lines: ['for len(l.files) > 1 && l.files[1].base <= offset {', 'old := l.files[0]', 'l.files = l.files[1:]', 'os.Remove(old.file.Name())'] },
  'v3-poll': { file: 'pkg/broker/reader.go', after: 'func (r *Reader) poll(', lines: ['place, err := r.broker.FetchOffset(r.group, r.topic, partition)', 'msgs, err := r.broker.Consume(r.topic, partition, place, max)', 'for _, m := range msgs {', 'if err := work(m); err != nil {', 'next := place + int64(len(msgs))', 'done := Place{r.group, r.topic, partition, next}', 'return r.broker.CommitOffset(r.id, done)'] },
  'v3-commit': { file: 'pkg/broker/v3.go', after: 'func (b *Broker) CommitOffset(', lines: ['g := b.group(p.Group)', 'if !g.owns(memberID, p.Partition) {', 'return ErrNotOwner', 'if err := b.savePlace(p); err != nil {', 'g.places[logName(p.Topic, p.Partition)] = p.Offset', 'return nil'] },
  'v3-save': { file: 'pkg/broker/v3.go', after: 'func (b *Broker) savePlace(', lines: ['if err := log.FlushBelow(p.Offset); err != nil {', 'note, err := json.Marshal(p)', '_, err = b.places.Append(note)'] },
  'v3-owns': { file: 'pkg/broker/v3.go', after: 'func (g *group) owns(', lines: ['func (g *group) owns(', 'n := len(g.members)', 'return n > 0 && g.members[partition%n].id == memberID'] },
  'v3-group': { file: 'pkg/broker/v3.go', after: 'func (b *Broker) group(', lines: ['now := b.cfg.Now()', 'g.members = slices.DeleteFunc(', 'return now.Sub(m.seen) > b.cfg.MemberTimeout'] },
};
export const PIECES = [
  [['v0-append', 'Add a message'], ['v0-read', 'Read from a number on']],
  [['v1-append', 'Add a message'], ['v1-flush', 'Put it on the disk'], ['v1-open', 'Read the file after a crash'], ['v1-scan', 'Search from the front']],
  [['v2-append', 'Start a new file when one is full'], ['v2-note', 'Note every 4th message'], ['v2-read', 'Find the file, then the note'], ['v2-drop', 'Throw old files away']],
  [['v3-poll', 'The loop of a reader'], ['v3-commit', 'Who may save a place'], ['v3-save', 'Save a place'], ['v3-owns', 'Who reads which tape'], ['v3-group', 'Throw silent readers out']],
];
