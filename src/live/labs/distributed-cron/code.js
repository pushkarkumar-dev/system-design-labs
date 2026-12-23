/* Which lines of the lab the page shows. The lines themselves are read from the Go files when the site is built
   (src/lib/live/code.mjs), so they are always the lab's. `after` says where to start, each entry of `lines` is a piece
   of one line, in order. A line that is missing stops the build. */
const node = (v, ...lines) => ({ file: `pkg/cron/v${v}.go`, after: `func (n *Node) v${v}(`, lines: [`func (n *Node) v${v}(now time.Time) {`, ...lines] });
const loop = (send) => ['for _, job := range n.Jobs {', 'for n.Store.Hold(n.Name) {', 'last := n.Store.Last(job.Name)', 'tick, found := job.due(last, now)', send, 'break', '}', 'n.Store.Done(job.Name, tick)', '}', '}', '}'];
export const CODE = {
  v0: node(0, 'for _, job := range n.Jobs {', 'if job.When.Matches(now) {', 'n.send(job, now, "")', '}', '}', '}'),
  days: { file: 'pkg/cron/when.go', after: 'func (w When) dayMatches(', lines: ['func (w When) dayMatches(t time.Time) bool {', 'day := w.day.right[t.Day()]', 'weekday := w.weekday.right[t.Weekday()]', 'if w.day.star || w.weekday.star {', 'return day && weekday', '}', 'return day || weekday', '}'] },
  v1: node(1, 'if !n.Store.Hold(n.Name) {', 'return', '}', 'for _, job := range n.Jobs {', 'if job.When.Matches(now) {', 'n.send(job, now, "")', '}', '}', '}'),
  lease: { file: 'pkg/cron/store.go', after: 'func (s *Notes) Lease(', lines: ['lease := s.Leases[name]', 'if lease.Holder != holder && now.Before(lease.Until) {', 'return false', '}', 's.Leases[name] = Lease{Holder: holder, Until: now.Add(hold)}', 'return true'] },
  v2: node(2, ...loop('if !found || !n.send(job, tick, "") {')),
  due: { file: 'pkg/cron/node.go', after: 'func (job Job) due(', lines: ['t := last.Truncate(step).Add(step)', 'for ; !t.After(now); t = t.Add(step) {', 'if job.When.Matches(t) {', 'return t, true', '}', '}'] },
  v3: node(3, ...loop('if !found || !n.send(job, tick, key(job, tick)) {')),
  key: { file: 'pkg/cron/v3.go', after: 'func key(', lines: ['func key(job Job, tick time.Time) string {', 'return job.Name + " " + tick.UTC().Format(time.RFC3339)', '}'] },
  inbox: { file: 'pkg/cron/store.go', after: 'func (b *Inbox) Send(', lines: ['if mail.Key != "" && b.known[mail.Key] {', 'return true', '}', 'b.known[mail.Key] = true', 'b.mails = append(b.mails, mail)', 'return true'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
const each = 'Every second, on every node';
export const PIECES = [
  [['v0', each], ['days', 'The strangest rule of cron']],
  [['v1', each], ['lease', 'The store gives the lease to one node']],
  [['v2', each], ['due', 'Which report is missing?']],
  [['v3', each], ['key', 'The key says which report it is'], ['inbox', 'The mailbox takes a key only once']],
];
