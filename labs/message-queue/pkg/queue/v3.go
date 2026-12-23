package queue

import "time"

// GroupQueue is v3: messages of one group are handled in their order, and a
// message with a key that was here in the last five minutes is not added again.
// SQS calls this a FIFO queue.
//
// While a worker has a message of a group, the later ones of this group wait.
// Other groups go on. So one slow customer does not stop the others.
//
// What is left open: a worker can still get a message twice, if it is slower
// than the timeout or crashes after the work. And if a message goes to the dead
// letters, the next one of its group goes ahead without it.
type GroupQueue struct {
	RetryQueue
	sent  map[string]string // key of a sender: ID of the message
	order []sentKey         // the same keys, the oldest first
}

type sentKey struct {
	key  string
	when time.Time
}

const remember = 5 * time.Minute

func NewGroupQueue(hide time.Duration, maxReceives int, dead *GroupQueue, clock Clock) *GroupQueue {
	q := &GroupQueue{
		RetryQueue: *NewRetryQueue(hide, maxReceives, nil, clock),
		sent:       map[string]string{},
	}
	if dead != nil {
		q.dead = &dead.RetryQueue
	}
	return q
}

func (q *GroupQueue) Receive(max int) []Message {
	q.mu.Lock()
	defer q.mu.Unlock()

	q.moveDead()
	now := q.clock.Now()
	busy := map[string]bool{}
	var taken []Message
	for _, m := range q.messages {
		if len(taken) == max {
			break
		}
		if busy[m.Group] {
			continue // an earlier one is not done
		}
		if m.Group != "" {
			busy[m.Group] = true
		}
		if m.hiddenUntil.After(now) {
			continue
		}
		taken = append(taken, q.hand(m, now))
	}
	return taken
}

// Options are what a sender can say about a message. All of them may be empty.
type Options struct {
	Group string
	Key   string // the same key means: the same message, sent again
	Delay time.Duration
}

// SendWith returns the ID of the message. If the key was here already, it is
// the ID of the first one, and nothing is added.
func (q *GroupQueue) SendWith(body string, o Options) string {
	q.mu.Lock()
	defer q.mu.Unlock()

	now := q.clock.Now()
	q.forget(now.Add(-remember))
	if id, known := q.sent[o.Key]; known {
		return id
	}
	id := q.put(Message{Body: body, Group: o.Group}, o.Delay)
	if o.Key != "" {
		q.sent[o.Key] = id
		q.order = append(q.order, sentKey{o.Key, now})
	}
	return id
}

// forget drops the keys that are older than a moment.
func (q *GroupQueue) forget(before time.Time) {
	for len(q.order) > 0 && !q.order[0].when.After(before) {
		delete(q.sent, q.order[0].key)
		q.order = q.order[1:]
	}
}
