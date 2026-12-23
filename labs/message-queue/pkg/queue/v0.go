package queue

import (
	"slices"
	"sync"
)

// PopQueue is v0: a message leaves the queue when a worker takes it.
//
// What is left open: the worker crashes, and the message is gone. Nobody
// knows that there was a job.
type PopQueue struct {
	mu       sync.Mutex
	messages []Message
}

func NewPopQueue() *PopQueue {
	return &PopQueue{}
}

func (q *PopQueue) Send(body string) string {
	q.mu.Lock()
	defer q.mu.Unlock()

	m := Message{ID: newID(), Body: body}
	q.messages = append(q.messages, m)
	return m.ID
}

func (q *PopQueue) Receive(max int) []Message {
	q.mu.Lock()
	defer q.mu.Unlock()

	n := min(max, len(q.messages))
	taken := slices.Clone(q.messages[:n])
	q.messages = q.messages[n:]
	return taken
}

// Delete has nothing to do: the message is gone already.
func (q *PopQueue) Delete(receipt string) bool { return true }
