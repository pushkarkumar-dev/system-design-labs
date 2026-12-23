package ratelimit

import (
	"sync"
	"time"
)

// TokenBucket is v1: a bucket of tokens for each caller. Tokens drip in all
// the time, a full bucket runs over, and every request takes one token out.
//
// The level is measured in time, because then every sum is exact: with a limit
// of 100 per minute one token is 600 ms of dripping.
//
// What is wrong with it: who finds a full bucket takes 100 tokens at once, and
// 100 more while it fills up again. That is 200 within a minute. A small
// bucket helps, but then a page that loads 30 pictures at once is refused.
type TokenBucket struct {
	token   time.Duration // how long one token takes to drip in
	full    time.Duration // the level of a full bucket
	mu      sync.Mutex
	buckets map[string]*bucket
}

type bucket struct {
	level time.Duration
	last  time.Time // when the level was right
}

// NewTokenBucket gives every caller a bucket for `size` tokens, and `limit`
// new tokens per minute.
func NewTokenBucket(limit, size int) *TokenBucket {
	token := time.Minute / time.Duration(limit)
	return &TokenBucket{
		token:   token,
		full:    token * time.Duration(size),
		buckets: map[string]*bucket{},
	}
}

func (t *TokenBucket) Allow(key string, now time.Time) Answer {
	t.mu.Lock()
	defer t.mu.Unlock()

	b := t.bucketOf(key, now)
	b.level += now.Sub(b.last)
	b.level = min(b.level, t.full)
	b.last = now
	if b.level < t.token {
		return no(t.token - b.level)
	}
	b.level -= t.token
	return yes(int(b.level / t.token))
}

// bucketOf finds the bucket of a caller. A new caller gets a full one.
func (t *TokenBucket) bucketOf(key string, now time.Time) *bucket {
	b, known := t.buckets[key]
	if !known {
		b = &bucket{level: t.full, last: now}
		t.buckets[key] = b
	}
	return b
}
