package obs

import (
	"sync"
	"time"
)

// Clock is the time, so that a test does not have to wait for it.
type Clock interface {
	Now() time.Time
	Sleep(d time.Duration)
}

// WallClock is the real time.
type WallClock struct{}

func (WallClock) Now() time.Time        { return time.Now() }
func (WallClock) Sleep(d time.Duration) { time.Sleep(d) }

// JumpClock moves only when somebody sleeps, and then at once. Two seconds of
// waiting take no time, and every run gives the same numbers.
type JumpClock struct {
	mu  sync.Mutex
	now time.Time
}

func NewJumpClock() *JumpClock {
	return &JumpClock{now: time.Date(2026, 1, 5, 9, 0, 0, 0, time.UTC)}
}

func (c *JumpClock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.now
}

func (c *JumpClock) Sleep(d time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.now = c.now.Add(d)
}
