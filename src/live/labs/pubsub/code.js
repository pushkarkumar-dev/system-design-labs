/* Which lines of the lab the page shows. The lines themselves are read from the Go files when the site is built. */
export const CODE = {
  'v0-publish': { file: 'pkg/pubsub/v0.go', after: 'func (b *CallBroker) Publish(', lines: ['func (b *CallBroker) Publish(', 'm.ID = newID()', 'for _, sub := range b.subs.of(m.Topic) {', 'if sub.wants(m) {', 'sub.handle(m.copy())', '}', '}', 'return m.ID', '}'] },
  'v0-subscribe': { file: 'pkg/pubsub/v0.go', after: 'func (b *CallBroker) Subscribe(', lines: ['func (b *CallBroker) Subscribe(', 'sub := &handler{f, handle}', 'b.subs.add(topic, sub)', 'return sync.OnceFunc(', '}'] },
  'v1-publish': { file: 'pkg/pubsub/v1.go', after: 'func (b *TubeBroker) Publish(', lines: ['func (b *TubeBroker) Publish(', 'm.ID = newID()', 'for _, tube := range b.subs.of(m.Topic) {', 'if tube.wants(m) {', 'tube.put(m.copy())', '}', '}', 'return m.ID', '}'] },
  'v1-put': { file: 'pkg/pubsub/v1.go', after: 'func (t *Tube) put(', lines: ['if t.Full == Block {', 'select {', 'case t.in <- m:', 'case <-t.left:', '}', 'return', '}', 'select {', 'case t.in <- m:', 'default:', 't.dropped.Add(1)', '}'] },
  'v2-first': { file: 'pkg/pubsub/v2.go', after: 'func firstDue(', lines: ['func firstDue(', 'for _, m := range open {', 'if !m.due.After(now) {', 'return m', '}', '}', 'return nil', '}'] },
  'v2-pull': { file: 'pkg/pubsub/v2.go', after: 'func (in *Inbox) Pull()', lines: ['m := in.pick(in.open, now)', 'if m == nil {', 'return Message{}, false', '}', 'if m.Try == maxTries {', 'in.bury(m)', 'continue', '}', 'm.Try++', 'm.due = now.Add(answerTime)', 'return m.copy(), true'] },
  'v2-ack': { file: 'pkg/pubsub/v2.go', after: 'func (in *Inbox) Ack(', lines: ['func (in *Inbox) Ack(', 'return in.answer(m, func(it *item) {', 'in.remove(it)', 'in.stats.Delivered++', '})', '}'] },
  'v2-retry': { file: 'pkg/pubsub/v2.go', after: 'func (in *Inbox) Retry(', lines: ['func (in *Inbox) Retry(', 'return in.answer(m, func(it *item) {', 'if it.Try == maxTries {', 'in.bury(it)', 'return', '}', 'pause := pauses[it.Try-1]', 'it.due = in.clock.Now().Add(pause)', '})', '}'] },
  'v3-pick': { file: 'pkg/pubsub/v3.go', after: 'func firstOfItsKey(', lines: ['busy := map[string]bool{}', 'for _, m := range open {', 'if busy[m.Key] {', 'continue', '}', 'if !m.due.After(now) {', 'return m', '}', 'if m.Key != "" {', 'busy[m.Key] = true'] },
};
export const PIECES = [
  [['v0-publish', 'One reader after the other'], ['v0-subscribe', 'A reader signs up']],
  [['v1-publish', 'A copy into every tube'], ['v1-put', 'When a tube is full']],
  [['v2-pull', 'Give it out, for 10 seconds'], ['v2-first', 'The first one that is free'], ['v2-retry', 'It failed'], ['v2-ack', 'It is done']],
  [['v3-pick', 'One goal of a match at a time'], ['v2-pull', 'Give it out, for 10 seconds'], ['v2-retry', 'It failed'], ['v2-ack', 'It is done']],
];
