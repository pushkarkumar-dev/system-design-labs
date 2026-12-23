package pubsub

import (
	"context"
	"slices"
	"sync"
	"time"
)

// InboxBroker is v2: every subscriber has an inbox, and a message stays in it
// until the work is done.
//
// The worker says how it went. "Ack": it is done, delete it. "Retry": it failed.
// Then the message waits for its next try beside the others, first 1 second,
// then 2, then 4, and nobody has to wait behind it. After four tries it goes
// into the box with the dead letters.
//
// A worker that says nothing for 10 seconds has crashed. That counts as a
// failed try too. So a message can come twice, but it is not lost.
//
// What is left open: the order. A message that failed is overtaken by the ones
// behind it. And two workers on one inbox overtake each other.
type InboxBroker struct {
	clock Clock
	pick  func(open []*item, now time.Time) *item // v3 has another one
	subs  topics[*Inbox]
}

func NewInboxBroker(clock Clock) *InboxBroker {
	return &InboxBroker{clock: clock, pick: firstDue}
}

const answerTime = 10 * time.Second

// pauses are the times between the tries.
var pauses = []time.Duration{1 * time.Second, 2 * time.Second, 4 * time.Second}

const maxTries = 4 // the first one, and one after each pause

// Inbox is what a subscriber reads from. Several workers may share one.
type Inbox struct {
	Options
	Leave func() // no new messages from now on; can be called twice
	clock Clock
	pick  func(open []*item, now time.Time) *item

	mu    sync.Mutex
	open  []*item   // all messages that are not done, the oldest first
	dead  []Message // the ones that failed too often
	stats Stats
	news  chan struct{} // closed at every change
	left  chan struct{} // closed when the subscriber leaves
}

type item struct {
	Message
	due time.Time // nobody gets the message before
}

// Stats counts what happened to the messages of one subscriber.
type Stats struct {
	Open      int `json:"open"`      // not done yet
	Delivered int `json:"delivered"` // a worker has said "done"
	Retried   int `json:"retried"`   // second, third and fourth tries
	Dropped   int `json:"dropped"`   // there was no room
	Dead      int `json:"dead"`      // failed too often
}

func (b *InboxBroker) Subscribe(topic string, o Options) *Inbox {
	if o.Limit < 1 {
		o.Limit = defaultLimit
	}
	in := &Inbox{
		Options: o,
		clock:   b.clock,
		pick:    b.pick,
		news:    make(chan struct{}),
		left:    make(chan struct{}),
	}
	in.Leave = sync.OnceFunc(func() {
		b.subs.remove(topic, in)
		close(in.left)
	})
	b.subs.add(topic, in)
	return in
}

func (b *InboxBroker) Publish(m Message) string {
	m.ID = newID()
	m.Try = 0
	for _, in := range b.subs.of(m.Topic) {
		if in.wants(m) {
			in.put(m.copy())
		}
	}
	return m.ID
}

// ── What a worker does ──────────────────────────────────────────────────────

// Pull gives a worker the next message, and 10 seconds for its answer.
func (in *Inbox) Pull() (Message, bool) {
	in.mu.Lock()
	defer in.mu.Unlock()

	now := in.clock.Now()
	for {
		m := in.pick(in.open, now)
		if m == nil {
			return Message{}, false
		}
		if m.Try == maxTries {
			in.bury(m) // its last worker has crashed
			continue
		}
		m.Try++
		if m.Try > 1 {
			in.stats.Retried++
		}
		m.due = now.Add(answerTime)
		return m.copy(), true
	}
}

// firstDue finds the first message that a worker may have now. It steps over
// the ones that are in work or wait for their next try.
func firstDue(open []*item, now time.Time) *item {
	for _, m := range open {
		if !m.due.After(now) {
			return m
		}
	}
	return nil
}

// Ack means: the work is done. Only now the message is deleted, and counted as
// delivered.
func (in *Inbox) Ack(m Message) bool {
	return in.answer(m, func(it *item) {
		in.remove(it)
		in.stats.Delivered++
	})
}

// Retry means: it did not work this time.
func (in *Inbox) Retry(m Message) bool {
	return in.answer(m, func(it *item) {
		if it.Try == maxTries {
			in.bury(it)
			return
		}
		pause := pauses[it.Try-1]
		it.due = in.clock.Now().Add(pause)
	})
}

// GiveUp means: it will never work. There are no more tries.
func (in *Inbox) GiveUp(m Message) bool {
	return in.answer(m, in.bury)
}

// answer returns false if the worker was too late. Then somebody else has the
// message, and its answer counts.
func (in *Inbox) answer(m Message, do func(*item)) bool {
	in.mu.Lock()
	defer in.mu.Unlock()

	for _, it := range in.open {
		if it.ID == m.ID && it.Try == m.Try {
			do(it)
			in.tell()
			return true
		}
	}
	return false
}

// Wait is Pull for a worker that has time. It returns false when the worker
// hangs up, or when the subscriber has left.
func (in *Inbox) Wait(ctx context.Context) (Message, bool) {
	for {
		news := in.listen() // first listen, then look: nothing can slip through
		if m, ok := in.Pull(); ok {
			return m, true
		}
		select {
		case <-news:
		case <-in.nextDue():
		case <-in.left:
			return Message{}, false
		case <-ctx.Done():
			return Message{}, false
		}
	}
}

// TakeDead empties the box with the dead letters.
func (in *Inbox) TakeDead() []Message {
	in.mu.Lock()
	defer in.mu.Unlock()
	dead := in.dead
	in.dead = nil
	return dead
}

func (in *Inbox) Stats() Stats {
	in.mu.Lock()
	defer in.mu.Unlock()
	s := in.stats
	s.Open = len(in.open)
	return s
}

// ── What the broker does ────────────────────────────────────────────────────

// put adds a message. If the inbox is full, the message is lost, or the sender
// waits here.
func (in *Inbox) put(m Message) {
	for {
		news := in.listen()
		if in.tryPut(m) {
			return
		}
		select {
		case <-news:
		case <-in.left:
			return
		}
	}
}

func (in *Inbox) tryPut(m Message) (settled bool) {
	in.mu.Lock()
	defer in.mu.Unlock()

	if len(in.open) < in.Limit {
		in.open = append(in.open, &item{Message: m})
		in.tell()
		return true
	}
	if in.Full == Drop {
		in.stats.Dropped++
		return true
	}
	return false
}

func (in *Inbox) remove(it *item) {
	i := slices.Index(in.open, it)
	in.open = slices.Delete(in.open, i, i+1)
}

func (in *Inbox) bury(it *item) {
	in.remove(it)
	in.dead = append(in.dead, it.Message)
	in.stats.Dead++
}

// tell wakes everybody who waits for news.
func (in *Inbox) tell() {
	close(in.news)
	in.news = make(chan struct{})
}

func (in *Inbox) listen() <-chan struct{} {
	in.mu.Lock()
	defer in.mu.Unlock()
	return in.news
}

// nextDue rings when the next message comes back. Without one it never rings.
func (in *Inbox) nextDue() <-chan time.Time {
	in.mu.Lock()
	defer in.mu.Unlock()

	now := in.clock.Now()
	var next time.Duration
	for _, m := range in.open {
		if left := m.due.Sub(now); left > 0 && (next == 0 || left < next) {
			next = left
		}
	}
	if next == 0 {
		return nil
	}
	return in.clock.After(next)
}
