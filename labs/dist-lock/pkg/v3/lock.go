// Package v3 keeps the lock and the counter in Redis.
//
// Now the lock server can start again, and there can be many of them: they all
// see the same lock and count with the same counter. Each step is one small
// script, and Redis runs a script without letting anybody in between. The
// database still checks the tokens, as in v2.
//
// What goes wrong: it all depends on this one Redis. When it loses its last
// writes, or when a copy takes over that is a little behind, the lock is gone
// and the counter goes back. Then two workers can have the same token. A lock
// server that does not forget needs a majority of machines that agree first: see
// the Raft lab.
package v3

import (
	"context"
	"time"

	"github.com/redis/go-redis/v9"
)

// Locks talks to Redis. It remembers nothing itself.
type Locks struct {
	redis redis.Scripter
}

func NewLocks(client redis.Scripter) *Locks {
	return &Locks{redis: client}
}

// keys are the two entries in Redis for one lock: the token that has it, and the
// counter. The braces keep both on the same machine of a Redis Cluster.
func keys(key string) []string {
	return []string{"lock:{" + key + "}", "token:{" + key + "}"}
}

// The entry of the lock goes away by itself when its time is over.
var acquire = redis.NewScript(`
if redis.call('EXISTS', KEYS[1]) == 1 then
  return 0
end
local token = redis.call('INCR', KEYS[2])
redis.call('SET', KEYS[1], token, 'PX', ARGV[1])
return token
`)

// Acquire gives out the lock for the time ttl, together with a token that is
// higher than all before it.
func (l *Locks) Acquire(ctx context.Context, key string, ttl time.Duration) (token int64, ok bool, err error) {
	token, err = acquire.Run(ctx, l.redis, keys(key), ttl.Milliseconds()).Int64()
	return token, token > 0, err
}

var release = redis.NewScript(`
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`)

// Release gives the lock back, if this token still has it.
func (l *Locks) Release(ctx context.Context, key string, token int64) (bool, error) {
	n, err := release.Run(ctx, l.redis, keys(key), token).Int()
	return n == 1, err
}

var renew = redis.NewScript(`
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('PEXPIRE', KEYS[1], ARGV[2])
end
return 0
`)

// Renew gives this token a new ttl from now on, if its time is not over yet.
func (l *Locks) Renew(ctx context.Context, key string, token int64, ttl time.Duration) (bool, error) {
	n, err := renew.Run(ctx, l.redis, keys(key), token, ttl.Milliseconds()).Int()
	return n == 1, err
}

var holds = redis.NewScript(`
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return 1
end
return 0
`)

// Has says if this token has the lock at this moment.
func (l *Locks) Has(ctx context.Context, key string, token int64) (bool, error) {
	n, err := holds.Run(ctx, l.redis, keys(key), token).Int()
	return n == 1, err
}
