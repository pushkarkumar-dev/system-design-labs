package queue

import (
	"slices"
	"sync"
	"time"
)

// HidingQueue is v1: a message that a worker takes stays in the queue, but
// nobody else can see it for a while. The worker deletes it when the job is
// done. If the worker crashes, the time runs out and the message is back.
//
// SQS calls this time the visibility timeout. It has to be longer than the
// job takes, or a second worker gets the same message while the first one
// still works on it.
//
// What is left open: a message that makes every worker crash comes back for
// ever.
type HidingQueue struct {
	mu       sync.Mutex
	clock    Clock
	hide     time.Duration
	messages []*item       // in the order in which they came
	news     chan struct{} // closed at every change, for wait.go
}

type item struct {
	Message
	hiddenUntil time.Time
}

func NewHidingQueue(hide time.Duration, clock Clock) *HidingQueue {
	return &HidingQueue{clock: clock, hide: hide, news: make(chan struct{})}
}

func (q *HidingQueue) Send(body string) string {
	q.mu.Lock()
	defer q.mu.Unlock()
	return q.put(Message{Body: body}, 0)
}

func (q *HidingQueue) Receive(max int) []Message {
	q.mu.Lock()
	defer q.mu.Unlock()
	return q.take(max)
}

func (q *HidingQueue) take(max int) []Message {
	now := q.clock.Now()
	var taken []Message
	for _, m := range q.messages {
		if len(taken) == max {
			break
		}
		if m.hiddenUntil.After(now) {
			continue // somebody works on it
		}
		taken = append(taken, q.hand(m, now))
	}
	return taken
}

// hand gives a message to a worker. It stays in its place, but hidden.
func (q *HidingQueue) hand(m *item, now time.Time) Message {
	m.Receives++
	m.Receipt = newID()
	m.hiddenUntil = now.Add(q.hide)
	return m.Message
}

// Delete means: the job is done. It returns false if this worker was too
// late: by now somebody else has the message, with a new receipt.
func (q *HidingQueue) Delete(receipt string) bool {
	q.mu.Lock()
	defer q.mu.Unlock()

	i := q.find(receipt)
	if i < 0 {
		return false
	}
	q.messages = slices.Delete(q.messages, i, i+1)
	q.tell()
	return true
}

// ChangeVisibility gives a worker more time from now on, or less. With 0 the
// message is back at once.
func (q *HidingQueue) ChangeVisibility(receipt string, hide time.Duration) bool {
	q.mu.Lock()
	defer q.mu.Unlock()

	i := q.find(receipt)
	if i < 0 {
		return false
	}
	q.messages[i].hiddenUntil = q.clock.Now().Add(hide)
	q.tell()
	return true
}

// ── The same steps, used by v2 and v3 too ───────────────────────────────────

// put adds a message at the end. With a delay it starts hidden.
func (q *HidingQueue) put(m Message, delay time.Duration) string {
	if m.ID == "" {
		m.ID = newID()
	}
	q.messages = append(q.messages, &item{m, q.clock.Now().Add(delay)})
	q.tell()
	return m.ID
}

// find looks for the message with a receipt. One that was never handed out
// has none.
func (q *HidingQueue) find(receipt string) int {
	return slices.IndexFunc(q.messages, func(m *item) bool {
		return receipt != "" && m.Receipt == receipt
	})
}

// tell wakes everybody who waits for news.
func (q *HidingQueue) tell() {
	close(q.news)
	q.news = make(chan struct{})
}
