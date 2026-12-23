package queue

import (
	"context"
	"time"
)

// MaxWait is the longest that a worker may wait for an answer, as in SQS.
const MaxWait = 20 * time.Second

// waitable is every queue from v1 on.
type waitable interface {
	Receive(max int) []Message
	listen() <-chan struct{}
	nextReturn() (in time.Duration, ok bool)
	after(time.Duration) <-chan time.Time
}

// ReceiveWait is long polling. It answers as soon as there is a message, or
// after the wait is over. The worker needs one call, not one every second.
//
// Two things can bring a message: somebody changes the queue, or the time of a
// hidden message runs out. It has to wait for both.
func ReceiveWait(ctx context.Context, q waitable, max int, wait time.Duration) []Message {
	timeIsUp := q.after(min(wait, MaxWait))
	for {
		news := q.listen() // first listen, then look: nothing can slip through
		if taken := q.Receive(max); len(taken) > 0 {
			return taken
		}
		var back <-chan time.Time // nil: this case never comes
		if in, ok := q.nextReturn(); ok {
			back = q.after(in)
		}
		select {
		case <-news:
		case <-back:
		case <-timeIsUp:
			return nil
		case <-ctx.Done(): // the worker has hung up
			return nil
		}
	}
}

func (q *HidingQueue) listen() <-chan struct{} {
	q.mu.Lock()
	defer q.mu.Unlock()
	return q.news
}

func (q *HidingQueue) after(d time.Duration) <-chan time.Time {
	return q.clock.After(d)
}

// nextReturn says how long it takes until the next hidden message is back.
func (q *HidingQueue) nextReturn() (in time.Duration, ok bool) {
	q.mu.Lock()
	defer q.mu.Unlock()

	now := q.clock.Now()
	for _, m := range q.messages {
		if left := m.hiddenUntil.Sub(now); left > 0 && (!ok || left < in) {
			in, ok = left, true
		}
	}
	return in, ok
}
