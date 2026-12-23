package orchestrator

import "sync"

// Queue holds the names that need a look. A name waits at most once, however
// often it changes. And two workers never have the same name at the same time:
// a name that changes while somebody works on it waits until that is Done.
type Queue struct {
	mu      sync.Mutex
	more    *sync.Cond
	waiting []string
	changed map[string]bool // needs a look that has not begun yet
	busy    map[string]bool // a worker has it now
	closed  bool
}

func NewQueue() *Queue {
	q := &Queue{changed: make(map[string]bool), busy: make(map[string]bool)}
	q.more = sync.NewCond(&q.mu)
	return q
}

func (q *Queue) Add(names ...string) {
	q.mu.Lock()
	defer q.mu.Unlock()
	for _, name := range names {
		if q.changed[name] {
			continue // it waits already: one look is enough
		}
		q.changed[name] = true
		if !q.busy[name] {
			q.push(name)
		}
	}
}

// Take waits for a name. It returns false when the queue is closed.
func (q *Queue) Take() (string, bool) {
	q.mu.Lock()
	defer q.mu.Unlock()
	for len(q.waiting) == 0 && !q.closed {
		q.more.Wait()
	}
	if q.closed {
		return "", false
	}
	name := q.waiting[0]
	q.waiting = q.waiting[1:]
	delete(q.changed, name)
	q.busy[name] = true
	return name, true
}

// Done says that the look is over. Did the name change in the meantime? Then it
// needs another one.
func (q *Queue) Done(name string) {
	q.mu.Lock()
	defer q.mu.Unlock()
	delete(q.busy, name)
	if q.changed[name] {
		q.push(name)
	}
}

func (q *Queue) push(name string) {
	q.waiting = append(q.waiting, name)
	q.more.Signal()
}

// Len is how many names wait.
func (q *Queue) Len() int {
	q.mu.Lock()
	defer q.mu.Unlock()
	return len(q.waiting)
}

func (q *Queue) Close() {
	q.mu.Lock()
	defer q.mu.Unlock()
	q.closed = true
	q.more.Broadcast()
}
