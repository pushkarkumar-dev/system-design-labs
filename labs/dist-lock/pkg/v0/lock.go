// Package v0 is a plain lock. The first worker who asks gets it, and everybody
// else has to wait until it is given back.
//
// What goes wrong: the worker who has the lock crashes. Nobody gives it back,
// and the others wait for ever.
package v0

import "sync"

// Locks is the lock server. It has one lock for every key.
type Locks struct {
	mu     sync.Mutex
	holder map[string]string // key: the worker who has the lock
}

func NewLocks() *Locks {
	return &Locks{holder: map[string]string{}}
}

// Acquire says if the worker has the lock now.
func (l *Locks) Acquire(key, worker string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if _, taken := l.holder[key]; taken {
		return false
	}
	l.holder[key] = worker
	return true
}

// Release gives the lock back. Only the worker who has it can do that.
func (l *Locks) Release(key, worker string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.holder[key] != worker {
		return false
	}
	delete(l.holder, key)
	return true
}

// Database is where the workers save. It believes everybody.
type Database struct {
	mu     sync.Mutex
	values map[string]int
}

func NewDatabase() *Database {
	return &Database{values: map[string]int{}}
}

func (d *Database) Read(key string) int {
	d.mu.Lock()
	defer d.mu.Unlock()
	return d.values[key]
}

func (d *Database) Save(key string, value int) {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.values[key] = value
}
