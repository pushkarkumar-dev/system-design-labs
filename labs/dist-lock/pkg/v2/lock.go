// Package v2 gives a number to everybody who gets the lock, and lets the
// database check it.
//
// The numbers only go up. A worker sends its number along with every read and
// every save, and the database turns away a number that is smaller than one it
// has seen before. So a worker who slept too long can still save, but nobody
// listens. The lock keeps the others waiting, and the number keeps the data
// right. (The usual name is fencing token.)
//
// What goes wrong: all of this is in the memory of one program. When it starts
// again, it has forgotten who has the lock, and it counts from 1 again. Now the
// database turns away the new worker and listens to the old one. Two lock
// servers next to each other have the same problem.
package v2

import (
	"sync"
	"time"
)

// Locks is the lock server.
type Locks struct {
	mu        sync.Mutex
	now       func() time.Time
	leases    map[string]lease
	lastToken int64 // the number that was given out last
}

// lease: the token says who has the lock. Two threads of one worker can have the
// same name, but never the same token.
type lease struct {
	token int64
	ends  time.Time
}

func NewLocks(now func() time.Time) *Locks {
	return &Locks{now: now, leases: map[string]lease{}}
}

// Acquire gives out the lock for the time ttl, together with a token that is
// higher than all before it.
func (l *Locks) Acquire(key string, ttl time.Duration) (token int64, ok bool) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if old, taken := l.leases[key]; taken && l.now().Before(old.ends) {
		return 0, false
	}
	l.lastToken++
	l.leases[key] = lease{l.lastToken, l.now().Add(ttl)}
	return l.lastToken, true
}

func (l *Locks) has(key string, token int64) bool {
	lease, taken := l.leases[key]
	return taken && lease.token == token && l.now().Before(lease.ends)
}

// Has says if this token has the lock at this moment.
func (l *Locks) Has(key string, token int64) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.has(key, token)
}

// Renew gives this token a new ttl from now on, if its time is not over yet.
func (l *Locks) Renew(key string, token int64, ttl time.Duration) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if !l.has(key, token) {
		return false
	}
	l.leases[key] = lease{token, l.now().Add(ttl)}
	return true
}

// Release gives the lock back, if this token still has it.
func (l *Locks) Release(key string, token int64) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if !l.has(key, token) {
		return false
	}
	delete(l.leases, key)
	return true
}
