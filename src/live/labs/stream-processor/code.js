/* Which lines of the lab the page shows. The lines themselves are read from the Go files when the site is built. */
export const CODE = {
  'v0-add': { file: 'pkg/stream/v0.go', after: 'func (w *ArrivalWindows) Add(', lines: ['func (w *ArrivalWindows) Add(', 'ended := w.sums.endedBy(now)', 'start := now.Truncate(w.size)', 'w.sums.add(start, w.size, e)', 'return ended', '}'] },
  'v0-tick': { file: 'pkg/stream/v0.go', after: 'func (w *ArrivalWindows) Tick(', lines: ['func (w *ArrivalWindows) Tick(', 'return w.sums.endedBy(now)', '}'] },
  'v1-add': { file: 'pkg/stream/v1.go', after: 'func (w *EventWindows) Add(', lines: ['func (w *EventWindows) Add(', 'start := e.Time.Truncate(w.size)', 'if start.Before(w.start) {', 'return nil, true', 'w.start = start', 'ended = w.sums.endedBy(start)', 'w.sums.add(start, w.size, e)', 'return ended, false'] },
  'v2-add': { file: 'pkg/stream/v2.go', after: 'func (w *Windows) Add(', lines: ['func (w *Windows) Add(', 'late = true', 'for _, start := range w.startsOf(e.Time) {', 'if start.Add(w.Size).After(w.Watermark()) {', 'w.sums.add(start, w.Size, e)', 'late = false', 'if e.Time.After(w.newest) {', 'w.newest = e.Time', 'return w.sums.endedBy(w.Watermark()), late'] },
  'v2-watermark': { file: 'pkg/stream/v2.go', after: 'func (w *Windows) Watermark()', lines: ['func (w *Windows) Watermark()', 'return w.newest.Add(-w.Lag)', '}'] },
  'v3-step': { file: 'pkg/stream/v3.go', after: 'func (p *Processor) Step()', lines: ['func (p *Processor) Step()', 'last, err := p.store.Load()', 'err = p.sink.Write(last.Output)', 'events, err := p.source.Read(last.Next, p.batch)', 'next := p.work(last, events)', 'return true, p.store.Save(next)'] },
  'v3-work': { file: 'pkg/stream/v3.go', after: 'func (p *Processor) work(', lines: ['func (p *Processor) work(', 'w := NewWindows(p.settings)', 'w.newest = last.Newest', 'for _, r := range last.Open {', 'out := Output{Batch: last.Output.Batch + 1}', 'Open:   w.sums.list(),', 'Output: out,'] },
  'v3-save': { file: 'pkg/stream/store.go', after: 'func (s FileStore) Save(', lines: ['func (s FileStore) Save(', 'fresh := s.path + ".new"', 'if err := writeAndFlush(fresh, data); err != nil {', 'if err := os.Rename(fresh, s.path); err != nil {', 'return flushDir('] },
  'v3-table': { file: 'pkg/stream/store.go', after: 'func (t *Table) Write(', lines: ['func (t *Table) Write(', 'if o.Batch <= t.last {', 'return nil', 't.rows = append(t.rows, o.Ended...)', 't.late = append(t.late, o.Late...)', 't.last = o.Batch'] },
};
export const PIECES = [
  [['v0-add', 'A sale arrives'], ['v0-tick', 'The clock closes too']],
  [['v1-add', 'A sale arrives']],
  [['v2-add', 'A sale arrives'], ['v2-watermark', 'The line behind the newest sale']],
  [['v3-step', 'One step of the program'], ['v3-work', 'From one plate to the next'], ['v3-save', 'Replace the plate in one move'], ['v3-table', 'Take each batch once']],
];
