// Package v1 lends the lock for a limited time.
//
// A worker who crashes gives nothing back. But its time runs out, and then the
// next one gets the lock. A worker who needs longer can ask for more time, as
// long as its time is not over. (The usual name is lease.)
//
// What goes wrong: a worker who is only slow does not notice that its time is
// over. It stands still for ten seconds, wakes up and saves. Meanwhile somebody
// else had the lock and has saved as well. Now the old value is in the
// database. Looking at the clock right before saving does not help, because the
// worker can also stand still between the look and the save.
package v1

import (
	"sync"
	"time"
)

// Locks is the lock server. Only its own clock counts, never the one of a
// worker.
type Locks struct {
	mu     sync.Mutex
	now    func() time.Time
	leases map[string]lease // key: who has the lock, and until when
}

type lease struct {
	worker string
	ends   time.Time
}

func NewLocks(now func() time.Time) *Locks {
	return &Locks{now: now, leases: map[string]lease{}}
}

// Acquire says if the worker has the lock now, for the time ttl.
func (l *Locks) Acquire(key, worker string, ttl time.Duration) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if old, taken := l.leases[key]; taken && l.now().Before(old.ends) {
		return false
	}
	l.leases[key] = lease{worker, l.now().Add(ttl)}
	return true
}

// Has says if the worker has the lock at this moment. A moment later it can be
// different.
func (l *Locks) Has(key, worker string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.has(key, worker)
}

func (l *Locks) has(key, worker string) bool {
	lease, taken := l.leases[key]
	return taken && lease.worker == worker && l.now().Before(lease.ends)
}

// Renew gives the worker a new ttl from now on. When its time is over it is too
// late for that, because somebody else may have had the lock already.
func (l *Locks) Renew(key, worker string, ttl time.Duration) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if !l.has(key, worker) {
		return false
	}
	l.leases[key] = lease{worker, l.now().Add(ttl)}
	return true
}

// Release gives the lock back. A worker who comes too late must not take it
// away from the next one.
func (l *Locks) Release(key, worker string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if !l.has(key, worker) {
		return false
	}
	delete(l.leases, key)
	return true
}
