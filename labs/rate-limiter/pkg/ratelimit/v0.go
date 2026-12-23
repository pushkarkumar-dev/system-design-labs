package ratelimit

import (
	"sync"
	"time"
)

// FixedWindow is v0: one number for each caller. When a new minute starts,
// everybody is back at zero.
//
// What is wrong with it: 100 requests in the last second of a minute and 100
// more in the first second of the next one all get a yes.
type FixedWindow struct {
	limit  int
	mu     sync.Mutex
	minute int64          // which minute the numbers are for
	used   map[string]int // requests in this minute
}

func NewFixedWindow(limit int) *FixedWindow {
	return &FixedWindow{limit: limit, used: map[string]int{}}
}

func (f *FixedWindow) Allow(key string, now time.Time) Answer {
	f.mu.Lock()
	defer f.mu.Unlock()

	minute := now.Unix() / 60
	if minute > f.minute {
		f.minute = minute
		clear(f.used)
	}
	if f.used[key] >= f.limit {
		return no(untilNextMinute(now))
	}
	f.used[key]++
	return yes(f.limit - f.used[key])
}

func untilNextMinute(now time.Time) time.Duration {
	next := (now.Unix()/60 + 1) * 60
	return time.Unix(next, 0).Sub(now)
}
