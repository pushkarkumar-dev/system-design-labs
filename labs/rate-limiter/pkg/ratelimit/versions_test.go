package ratelimit

// What every version has to do. The clock is passed in, so nothing sleeps.

import (
	"fmt"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/alicebob/miniredis/v2"
)

// start is the first second of a minute.
var start = time.Unix(1_800_000_000, 0)

func at(seconds float64) time.Time {
	return start.Add(time.Duration(seconds * float64(time.Second)))
}

// redisWithClock is a Redis inside the test. Its clock stands still until the
// test moves it.
func redisWithClock(t *testing.T) *miniredis.Miniredis {
	m := miniredis.RunT(t)
	m.SetTime(start)
	return m
}

// shared is v3 with a lot of patience: a busy computer must not fail a test.
func shared(t *testing.T, m *miniredis.Miniredis, limit int) *SharedWindow {
	s := NewSharedWindow(m.Addr(), limit, time.Minute, false)
	t.Cleanup(func() { s.Close() })
	return s
}

// moved lets v3 take part in tests that pass the time in: it moves the clock
// of Redis first, because that is the only one v3 looks at.
type moved struct {
	*SharedWindow
	redis *miniredis.Miniredis
}

func (m moved) Allow(key string, now time.Time) Answer {
	m.redis.SetTime(now)
	return m.SharedWindow.Allow(key, now)
}

func eachVersion(t *testing.T, limit int, test func(t *testing.T, l Limiter)) {
	t.Run("v0", func(t *testing.T) { test(t, NewFixedWindow(limit)) })
	t.Run("v1", func(t *testing.T) { test(t, NewTokenBucket(limit, limit)) })
	t.Run("v2", func(t *testing.T) { test(t, NewSlidingWindow(limit)) })
	t.Run("v3", func(t *testing.T) {
		m := redisWithClock(t)
		test(t, moved{shared(t, m, limit), m})
	})
}

// send makes n requests at one moment and counts the yes answers.
func send(l Limiter, n int, now time.Time) (yes int) {
	for range n {
		if l.Allow("ana", now).Allowed {
			yes++
		}
	}
	return yes
}

func TestEachStopsAtTheLimit(t *testing.T) {
	eachVersion(t, 5, func(t *testing.T, l Limiter) {
		for left := 4; left >= 0; left-- {
			if a := l.Allow("ana", at(0)); !a.Allowed || a.Remaining != left || a.Err != nil {
				t.Fatalf("want a yes and %d left, got %+v", left, a)
			}
		}
		if a := l.Allow("ana", at(0)); a.Allowed {
			t.Fatal("the sixth request got a yes, the limit is 5")
		}
	})
}

func TestEachCountsEveryCallerAlone(t *testing.T) {
	eachVersion(t, 3, func(t *testing.T, l Limiter) {
		send(l, 10, at(0))
		if a := l.Allow("ben", at(0)); !a.Allowed || a.Remaining != 2 {
			t.Fatalf("ana used up her limit, and ben got %+v", a)
		}
	})
}

// After a no, a request at the promised time gets a yes, and one that comes a
// moment earlier does not. (Redis answers in whole milliseconds.)
func TestEachSaysHowLongToWait(t *testing.T) {
	for _, limit := range []int{1, 7, 100} {
		eachVersion(t, limit, func(t *testing.T, l Limiter) {
			now := at(12.345)
			send(l, limit, now)
			now = now.Add(100 * time.Millisecond)
			a := l.Allow("ana", now)
			if a.Allowed || a.RetryAfter <= 0 {
				t.Fatalf("limit %d: want a no with a time to wait, got %+v", limit, a)
			}
			if l.Allow("ana", now.Add(a.RetryAfter-time.Millisecond)).Allowed {
				t.Errorf("limit %d: told to wait %v, but less was enough", limit, a.RetryAfter)
			}
			if !l.Allow("ana", now.Add(a.RetryAfter)).Allowed {
				t.Errorf("limit %d: waited %v as told, and got a no", limit, a.RetryAfter)
			}
		})
	}
}

// One place is left, and eight requests arrive at the same moment. "Is there a
// place?" and the counting have to be one step, or several of them get in.
func TestEachGivesTheLastPlaceOnce(t *testing.T) {
	eachVersion(t, 10, func(t *testing.T, l Limiter) {
		rounds := 300
		if _, slow := l.(moved); slow {
			rounds = 30
		}
		for round := range rounds {
			key := fmt.Sprint("caller ", round)
			for range 9 {
				l.Allow(key, at(0))
			}
			var in atomic.Int32
			var ready, done sync.WaitGroup
			ready.Add(8)
			done.Add(8)
			for range 8 {
				go func() {
					defer done.Done()
					ready.Done()
					ready.Wait()
					if l.Allow(key, at(0)).Allowed {
						in.Add(1)
					}
				}()
			}
			done.Wait()
			if in.Load() != 1 {
				t.Fatalf("round %d: one place was left, and %d got in", round, in.Load())
			}
		}
	})
}
