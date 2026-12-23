// Package versions puts the four locks behind one switch: the same workers and
// the same accidents, with another version of the lock. The tests and the demo
// use it.
package versions

import (
	"context"
	"time"

	"github.com/alicebob/miniredis/v2"
	"github.com/redis/go-redis/v9"

	"github.com/pushkar1005/system-design-labs/labs/dist-lock/pkg/v0"
	"github.com/pushkar1005/system-design-labs/labs/dist-lock/pkg/v1"
	"github.com/pushkar1005/system-design-labs/labs/dist-lock/pkg/v2"
	"github.com/pushkar1005/system-design-labs/labs/dist-lock/pkg/v3"
)

const (
	account = "account"
	// TTL is how long a worker gets the lock (from v1 on).
	TTL = 5 * time.Second
)

// Bank is one account with 100 in it, a lock server, and workers who take money
// out of the account. Each of them asks for the lock, reads the balance, saves
// what is left and gives the lock back.
type Bank interface {
	Acquire(worker string) bool
	Read(worker string) (int, error)
	Save(worker string, balance int) error
	Release(worker string) bool
	Renew(worker string) bool
	// StillMine asks the lock server if this worker has the lock.
	StillMine(worker string) bool

	// Sleep lets time go by for everybody.
	Sleep(d time.Duration)
	// Restart stops the program of the lock server and starts it again.
	Restart()
	// Balance looks into the database without a lock.
	Balance() int
	Close()
}

type Version struct {
	Name string
	Open func() Bank
}

var All = []Version{
	{"v0", func() Bank {
		b := &plain{clock: newClock(), locks: v0.NewLocks(), db: v0.NewDatabase()}
		b.db.Save(account, 100)
		return b
	}},
	{"v1", func() Bank {
		b := &leased{clock: newClock(), db: v0.NewDatabase()}
		b.locks = v1.NewLocks(b.Now)
		b.db.Save(account, 100)
		return b
	}},
	{"v2", func() Bank {
		b := &fenced{clock: newClock(), db: newFull(), token: map[string]int64{}}
		b.locks = v2.NewLocks(b.Now)
		return b
	}},
	{"v3", func() Bank {
		// a small Redis inside this program. It has a clock that only Sleep moves
		server, err := miniredis.Run()
		if err != nil {
			panic(err)
		}
		b := &shared{db: newFull(), token: map[string]int64{}, server: server}
		b.client = redis.NewClient(&redis.Options{Addr: server.Addr()})
		b.locks = v3.NewLocks(b.client)
		return b
	}},
}

func newFull() *v2.Database {
	db := v2.NewDatabase()
	must(db.Save(account, 100, 0))
	return db
}

// clock is the clock of the lock server.
type clock struct{ now time.Time }

func newClock() *clock                 { return &clock{time.Unix(1_800_000_000, 0)} }
func (c *clock) Now() time.Time        { return c.now }
func (c *clock) Sleep(d time.Duration) { c.now = c.now.Add(d) }

// v0: no time limit, and nothing to renew
type plain struct {
	*clock
	locks *v0.Locks
	db    *v0.Database
	holds map[string]bool
}

func (b *plain) Acquire(worker string) bool {
	ok := b.locks.Acquire(account, worker)
	if b.holds == nil {
		b.holds = map[string]bool{}
	}
	b.holds[worker] = ok
	return ok
}
func (b *plain) Read(string) (int, error)         { return b.db.Read(account), nil }
func (b *plain) Save(_ string, balance int) error { b.db.Save(account, balance); return nil }
func (b *plain) Release(worker string) bool       { return b.locks.Release(account, worker) }
func (b *plain) Renew(worker string) bool         { return b.holds[worker] }
func (b *plain) StillMine(worker string) bool     { return b.holds[worker] }
func (b *plain) Restart()                         { b.locks = v0.NewLocks() }
func (b *plain) Balance() int                     { return b.db.Read(account) }
func (b *plain) Close()                           {}

// v1: a time limit
type leased struct {
	*clock
	locks *v1.Locks
	db    *v0.Database
}

func (b *leased) Acquire(worker string) bool       { return b.locks.Acquire(account, worker, TTL) }
func (b *leased) Read(string) (int, error)         { return b.db.Read(account), nil }
func (b *leased) Save(_ string, balance int) error { b.db.Save(account, balance); return nil }
func (b *leased) Release(worker string) bool       { return b.locks.Release(account, worker) }
func (b *leased) Renew(worker string) bool         { return b.locks.Renew(account, worker, TTL) }
func (b *leased) StillMine(worker string) bool     { return b.locks.Has(account, worker) }
func (b *leased) Restart()                         { b.locks = v1.NewLocks(b.Now) }
func (b *leased) Balance() int                     { return b.db.Read(account) }
func (b *leased) Close()                           {}

// v2: a token, and a database that checks it
type fenced struct {
	*clock
	locks *v2.Locks
	db    *v2.Database
	token map[string]int64
}

func (b *fenced) Acquire(worker string) bool {
	token, ok := b.locks.Acquire(account, TTL)
	if ok {
		b.token[worker] = token
	}
	return ok
}
func (b *fenced) Read(worker string) (int, error) { return b.db.Read(account, b.token[worker]) }
func (b *fenced) Save(worker string, balance int) error {
	return b.db.Save(account, balance, b.token[worker])
}
func (b *fenced) Release(worker string) bool   { return b.locks.Release(account, b.token[worker]) }
func (b *fenced) Renew(worker string) bool     { return b.locks.Renew(account, b.token[worker], TTL) }
func (b *fenced) StillMine(worker string) bool { return b.locks.Has(account, b.token[worker]) }
func (b *fenced) Restart()                     { b.locks = v2.NewLocks(b.Now) }
func (b *fenced) Balance() int                 { return b.db.Value(account) }
func (b *fenced) Close()                       {}

// v3: the same, but the lock and the counter are in Redis
type shared struct {
	locks  *v3.Locks
	db     *v2.Database
	token  map[string]int64
	server *miniredis.Miniredis
	client *redis.Client
}

var ctx = context.Background()

func (b *shared) Acquire(worker string) bool {
	token, ok, err := b.locks.Acquire(ctx, account, TTL)
	must(err)
	if ok {
		b.token[worker] = token
	}
	return ok
}
func (b *shared) Read(worker string) (int, error) { return b.db.Read(account, b.token[worker]) }
func (b *shared) Save(worker string, balance int) error {
	return b.db.Save(account, balance, b.token[worker])
}
func (b *shared) Release(worker string) bool {
	return sure(b.locks.Release(ctx, account, b.token[worker]))
}
func (b *shared) Renew(worker string) bool {
	return sure(b.locks.Renew(ctx, account, b.token[worker], TTL))
}
func (b *shared) StillMine(worker string) bool {
	return sure(b.locks.Has(ctx, account, b.token[worker]))
}
func (b *shared) Sleep(d time.Duration) { b.server.FastForward(d) }

// Restart: the program that talks to Redis starts again. Redis goes on.
func (b *shared) Restart()     { b.locks = v3.NewLocks(b.client) }
func (b *shared) Balance() int { return b.db.Value(account) }
func (b *shared) Close() {
	b.client.Close()
	b.server.Close()
}

func sure(ok bool, err error) bool {
	must(err)
	return ok
}

func must(err error) {
	if err != nil {
		panic(err)
	}
}
