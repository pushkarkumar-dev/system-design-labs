/* Which lines of the lab the page shows. The lines themselves are read from the Go files when the site is built. */
export const CODE = {
  'v0-send': { file: 'pkg/queue/v0.go', after: 'func (q *PopQueue) Send(', lines: ['func (q *PopQueue) Send(', 'm := Message{ID: newID(), Body: body}', 'q.messages = append(q.messages, m)', 'return m.ID', '}'] },
  'v0-receive': { file: 'pkg/queue/v0.go', after: 'func (q *PopQueue) Receive(', lines: ['func (q *PopQueue) Receive(', 'n := min(max, len(q.messages))', 'taken := slices.Clone(q.messages[:n])', 'q.messages = q.messages[n:]', 'return taken', '}'] },
  'v1-take': { file: 'pkg/queue/v1.go', after: 'func (q *HidingQueue) take(', lines: ['now := q.clock.Now()', 'for _, m := range q.messages {', 'if len(taken) == max {', 'break', 'if m.hiddenUntil.After(now) {', 'continue', 'taken = append(taken, q.hand(m, now))', 'return taken'] },
  'v1-hand': { file: 'pkg/queue/v1.go', after: 'func (q *HidingQueue) hand(', lines: ['func (q *HidingQueue) hand(', 'm.Receives++', 'm.Receipt = newID()', 'm.hiddenUntil = now.Add(q.hide)', 'return m.Message', '}'] },
  'v1-delete': { file: 'pkg/queue/v1.go', after: 'func (q *HidingQueue) Delete(', lines: ['func (q *HidingQueue) Delete(', 'i := q.find(receipt)', 'if i < 0 {', 'return false', 'q.messages = slices.Delete(q.messages, i, i+1)', 'return true', '}'] },
  'v2-dead': { file: 'pkg/queue/v2.go', after: 'func (q *RetryQueue) moveDead()', lines: ['now := q.clock.Now()', 'q.messages = slices.DeleteFunc(q.messages, func(m *item) bool {', 'if m.Receives < q.maxReceives || m.hiddenUntil.After(now) {', 'return false', 'q.dead.add(m.Message)', 'return true', '})'] },
  'v2-more': { file: 'pkg/queue/v1.go', after: 'func (q *HidingQueue) ChangeVisibility(', lines: ['func (q *HidingQueue) ChangeVisibility(', 'i := q.find(receipt)', 'if i < 0 {', 'return false', 'q.messages[i].hiddenUntil = q.clock.Now().Add(hide)', 'return true', '}'] },
  'v3-receive': { file: 'pkg/queue/v3.go', after: 'func (q *GroupQueue) Receive(', lines: ['busy := map[string]bool{}', 'for _, m := range q.messages {', 'if busy[m.Group] {', 'continue', 'if m.Group != "" {', 'busy[m.Group] = true', 'if m.hiddenUntil.After(now) {', 'continue', 'taken = append(taken, q.hand(m, now))', 'return taken'] },
  'v3-send': { file: 'pkg/queue/v3.go', after: 'func (q *GroupQueue) SendWith(', lines: ['now := q.clock.Now()', 'q.forget(now.Add(-remember))', 'if id, known := q.sent[o.Key]; known {', 'return id', 'id := q.put(Message{Body: body, Group: o.Group}, o.Delay)', 'if o.Key != "" {', 'q.sent[o.Key] = id', 'return id'] },
};
export const PIECES = [
  [['v0-send', 'Add a job'], ['v0-receive', 'Take a job']],
  [['v1-take', 'Take what is not hidden'], ['v1-hand', 'Hide it, with a new receipt'], ['v1-delete', 'The worker says done']],
  [['v2-dead', 'Too many tries'], ['v1-hand', 'Count, and hide it'], ['v2-more', 'The worker needs more time'], ['v1-delete', 'The worker says done']],
  [['v3-receive', 'One job of each group'], ['v3-send', 'The same key again'], ['v1-hand', 'Hide it, with a new receipt'], ['v1-delete', 'The worker says done']],
];
