// Package ratelimit answers one question: may this caller do one more request?
//
// Four versions. Each has a file of its own, each runs, and all of them take
// the same input: who asks, and what time it is.
//
//   - v0.go: one number for each caller, back to zero every minute. Around the
//     change of the minute, twice the limit gets through within a second.
//   - v1.go: a bucket for each caller that fills drop by drop. There is no
//     change of the minute any more, but a full bucket and what drips in after
//     it are still twice the limit within a minute.
//   - v2.go: one counter for each second. Never more than the limit within any
//     60 seconds. But four servers count alone, and allow four times as much.
//   - v3.go: the counters of v2 in Redis, one set for all servers.
package ratelimit

import "time"

// Limiter is what all four versions are.
type Limiter interface {
	// Allow decides about one request, and counts it when the answer is yes.
	Allow(key string, now time.Time) Answer
}

// Answer is a yes or a no, and what the caller may want to know.
type Answer struct {
	Allowed    bool
	Remaining  int           // how many more would get a yes right now
	RetryAfter time.Duration // after a no: how long until the next yes
	Err        error         // only v3: Redis did not answer, nobody counted
}

func yes(remaining int) Answer {
	return Answer{Allowed: true, Remaining: remaining}
}

func no(wait time.Duration) Answer {
	return Answer{RetryAfter: wait}
}
