package queue

import (
	"slices"
	"time"
)

// RetryQueue is v2: a message that was handed out too often goes to another
// queue, the dead letters. A person can look at it there, and the workers go
// on with the rest. A message can also be sent for later.
//
// The count goes up when a message is handed out, not when its time runs out.
// So it is a dead letter only when somebody asks for work again and it is
// still there after its last try.
//
// What is left open: the order. A message that failed waits for its next try,
// and the ones behind it go ahead. And a sender that got no answer sends again,
// so the job is there twice.
type RetryQueue struct {
	HidingQueue
	maxReceives int
	dead        *RetryQueue // nil: no end of tries
}

func NewRetryQueue(hide time.Duration, maxReceives int, dead *RetryQueue, clock Clock) *RetryQueue {
	return &RetryQueue{
		HidingQueue: *NewHidingQueue(hide, clock),
		maxReceives: maxReceives,
		dead:        dead,
	}
}

func (q *RetryQueue) Receive(max int) []Message {
	q.mu.Lock()
	defer q.mu.Unlock()

	q.moveDead()
	return q.take(max)
}

// moveDead takes out the messages that are back after their last try.
func (q *RetryQueue) moveDead() {
	if q.dead == nil {
		return
	}
	now := q.clock.Now()
	q.messages = slices.DeleteFunc(q.messages, func(m *item) bool {
		if m.Receives < q.maxReceives || m.hiddenUntil.After(now) {
			return false
		}
		q.dead.add(m.Message)
		return true
	})
}

// add takes a message from another queue. It keeps its ID.
func (q *RetryQueue) add(m Message) {
	q.mu.Lock()
	defer q.mu.Unlock()
	m.Receipt = ""
	q.put(m, 0)
}

// SendLater sends a message that nobody can take before the delay is over.
func (q *RetryQueue) SendLater(body string, delay time.Duration) string {
	q.mu.Lock()
	defer q.mu.Unlock()
	return q.put(Message{Body: body}, delay)
}

// Counts says how many messages are in which state. Looking changes nothing.
type Counts struct {
	Ready    int `json:"ready"`
	InFlight int `json:"inFlight"` // a worker has it
	Delayed  int `json:"delayed"`  // sent for later
}

func (q *RetryQueue) Counts() Counts {
	q.mu.Lock()
	defer q.mu.Unlock()

	now := q.clock.Now()
	var c Counts
	for _, m := range q.messages {
		switch {
		case !m.hiddenUntil.After(now):
			c.Ready++
		case m.Receives > 0:
			c.InFlight++
		default:
			c.Delayed++
		}
	}
	return c
}
