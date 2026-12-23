/* Which lines of the lab the page shows. The lines themselves are read from the Go files when the site is built
   (src/lib/live/code.ts), so they are always the lab's. `after` says where to start, each entry of `lines` is a piece
   of exactly one line, in order. A line that is missing or not unique stops the build. */
const OBS = 'pkg/obs/';
export const CODE = {
  watch: { file: OBS + 'request.go', after: 'func Watch(', lines: ['seen := &Request{', 'Time:', 'Service:', 'Status:', 'Customer:', '}', 'defer finish(v, clock, seen)', 'next.ServeHTTP(out, r.WithContext(ctx))', 'seen.Status = out.sent()'] },
  finish: { file: OBS + 'request.go', after: 'func finish(', lines: ['func finish(', 'r.Ms = ms(clock.Now().Sub(r.Time))', 'v.Done(*r)', '}'] },
  'v0-done': { file: OBS + 'v0.go', after: 'func (a *Average) Done(', lines: ['func (a *Average) Done(r Request) {', 'a.count[r.Service]++', 'a.total[r.Service] += r.Ms', '}'] },
  'v0-mean': { file: OBS + 'v0.go', after: 'func (a *Average) Mean(', lines: ['func (a *Average) Mean(', 'count := float64(a.count[service])', 'if count == 0 {', 'return 0', '}', 'return a.total[service] / count', '}'] },
  'v1-count': { file: OBS + 'v1.go', after: 'func (h *Histogram) Count(', lines: ['func (h *Histogram) Count(', 'who := Labels{r.Service, r.Status}', 'row, known := h.rows[who]', 'if !known {', 'row = make([]int, len(h.borders)+1)', '}', 'i := h.place(r.Ms)', 'row[i]++'] },
  'v1-place': { file: OBS + 'v1.go', after: 'func (h *Histogram) place(', lines: ['for i, border := range h.borders {', 'if ms <= border {', 'return i', '}', '}', 'return len(h.borders)'] },
  'v2-done': { file: OBS + 'v2.go', after: 'func (l *Log) Done(', lines: ['func (l *Log) Done(r Request) {', 'line, _ := json.Marshal(r)', 'l.out.Write(append(line, ', 'l.lines = append(l.lines, r)', 'if len(l.lines) > l.keep {', 'l.lines = l.lines[1:]', '}'] },
  'v2-find': { file: OBS + 'v2.go', after: 'func (l *Log) Find(', lines: ['for _, r := range l.lines {', 'if match(r) {', 'found = append(found, r)', '}', '}', 'return found'] },
  orders: { file: 'pkg/shop/shop.go', after: 'func (s *Shop) orders(', lines: ['s.clock.Sleep(2 * time.Millisecond)', 'item := r.URL.Query().Get("item")', 's.ask("orders", "stock", w, r, url.Values{"item": {item}})'] },
  'v3-begin': { file: OBS + 'v3.go', after: 'func (t *Tracing) Begin(', lines: ['header := h.Get("traceparent")', 'trace, parent, ok := parse(header)', 'if !ok {', 'trace = t.newID(16)', '}', 'r.Trace = trace', 'r.Parent = parent', 'r.Span = t.newID(8)'] },
  'v3-pass': { file: OBS + 'v3.go', after: 'func Pass(', lines: ['func Pass(', 'r, ok := ctx.Value(key{}).(*Request)', 'id := r.Trace + "-" + r.Span', 'h.Set("traceparent", "00-"+id+"-01")', '}'] },
  'v3-done': { file: OBS + 'v3.go', after: 'func (t *Tracing) Done(', lines: ['func (t *Tracing) Done(r Request) {', 'bar := t.Bars.Count(r)', 't.Log.Done(r)', 't.example[bar] = r', '}'] },
  'v3-trace': { file: OBS + 'v3.go', after: 'func (t *Tracing) Trace(', lines: ['func (t *Tracing) Trace(id string) []Request {', 'same := func(r Request) bool { return r.Trace == id }', 'spans := t.Log.Find(same)', 'slices.SortStableFunc(spans, byTime)', 'return spans'] },
  'v3-own': { file: OBS + 'v3.go', after: 'func Own(', lines: ['func Own(', 'own := r.Ms', 'for _, other := range spans {', 'if other.Parent == r.Span {', 'own -= other.Ms', '}', '}', 'return own'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
const WATCH = ['watch', 'Watch one request'];
export const PIECES = [
  [WATCH, ['finish', 'Stop the clock'], ['v0-done', 'Keep two numbers'], ['v0-mean', 'Work out the average']],
  [['v1-count', 'Raise one bar'], ['v1-place', 'Find the bar for a time'], WATCH],
  [['v2-done', 'Write one line'], ['v2-find', 'Search the lines'], WATCH, ['orders', 'What orders tells stock']],
  [['v3-begin', 'Read the number, or make one up'], ['v3-pass', 'Hand the number on'], ['v3-done', 'A bar, a line, and a link'], ['v3-trace', 'Find the pieces of one request'], ['v3-own', 'Whose time was it?']],
];
