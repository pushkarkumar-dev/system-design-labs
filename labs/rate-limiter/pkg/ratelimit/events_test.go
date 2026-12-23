package ratelimit

// What makes the versions different: the same event for all four, and how many
// requests get through. The limit is 100 in a minute.

import (
	"math/rand"
	"testing"
	"time"
)

const limit = 100

// expect runs an event against each version and compares the numbers.
func expect(t *testing.T, v0, v1, v2, v3 int, event func(t *testing.T, l Limiter) int) {
	want := map[string]int{"v0": v0, "v1": v1, "v2": v2, "v3": v3}
	eachVersion(t, limit, func(t *testing.T, l Limiter) {
		name := t.Name()[len(t.Name())-2:]
		if got := event(t, l); got != want[name] {
			t.Errorf("%s let %d through, want %d", name, got, want[name])
		}
	})
}

// most counts the yes answers in the worst 60 seconds.
func most(in []time.Time) (worst int) {
	first := 0
	for i := range in {
		for in[i].Sub(in[first]) >= time.Minute {
			first++
		}
		worst = max(worst, i-first+1)
	}
	return worst
}

// hammer sends 150 requests at once and then five every second. It returns the
// times of the yes answers.
func hammer(l Limiter, from, to float64) (in []time.Time) {
	for range send(l, 150, at(from)) {
		in = append(in, at(from))
	}
	for now := at(from + 0.2); now.Before(at(to)); now = now.Add(200 * time.Millisecond) {
		if l.Allow("ana", now).Allowed {
			in = append(in, now)
		}
	}
	return in
}

func TestEachAroundTheChangeOfTheMinute(t *testing.T) {
	expect(t, 200, 100, 100, 100, func(t *testing.T, l Limiter) int {
		return send(l, 100, at(59.9)) + send(l, 100, at(60.1))
	})
}

func TestEachInTheWorstMinute(t *testing.T) {
	expect(t, 200, 199, 100, 100, func(t *testing.T, l Limiter) int {
		return most(hammer(l, 30, 210))
	})
}

func TestEachOnFourServers(t *testing.T) {
	m := redisWithClock(t)
	servers := map[string]func() Limiter{
		"v0": func() Limiter { return NewFixedWindow(limit) },
		"v1": func() Limiter { return NewTokenBucket(limit, limit) },
		"v2": func() Limiter { return NewSlidingWindow(limit) },
		"v3": func() Limiter { return shared(t, m, limit) },
	}
	for name, want := range map[string]int{"v0": 400, "v1": 400, "v2": 400, "v3": 100} {
		t.Run(name, func(t *testing.T) {
			got := 0
			for range 4 {
				got += send(servers[name](), 150, at(0))
			}
			if got != want {
				t.Errorf("four servers let %d through, want %d", got, want)
			}
		})
	}
	// The same numbers for a restart: a new server is a server that knows nothing.
}

// v2 and v3 promise it for any 60 seconds, so try many callers who come and go
// as they like. The seed is fixed: every run is the same.
func TestEachWindowKeepsTheLimitInAny60Seconds(t *testing.T) {
	random := rand.New(rand.NewSource(1))
	try := func(t *testing.T, l Limiter) {
		var in []time.Time
		now := at(0)
		for range 1500 {
			if random.Intn(50) == 0 {
				now = now.Add(time.Duration(random.Intn(61_000)) * time.Millisecond)
			}
			now = now.Add(time.Duration(random.Intn(200)) * time.Millisecond)
			if l.Allow("ana", now).Allowed {
				in = append(in, now)
			}
		}
		if worst := most(in); worst > limit {
			t.Errorf("%d got through within 60 seconds", worst)
		}
	}
	t.Run("v2", func(t *testing.T) { try(t, NewSlidingWindow(limit)) })
	t.Run("v3", func(t *testing.T) {
		m := redisWithClock(t)
		try(t, moved{shared(t, m, limit), m})
	})
}

// The case that a window of 60 counters gets wrong: the first burst is late in
// its second, the next one comes 59.1 seconds later.
func TestEachWithBursts59SecondsApart(t *testing.T) {
	expect(t, 200, 198, 100, 100, func(t *testing.T, l Limiter) int {
		return send(l, 100, at(0.9)) + send(l, 100, at(60))
	})
}

// A request can be overtaken on its way to the lock. When it comes from the
// minute before, that must not start the old minute again.
func TestV0ALateRequestDoesNotResetTheMinute(t *testing.T) {
	l := NewFixedWindow(limit)
	send(l, 100, at(60))
	if l.Allow("ana", at(59.999)).Allowed || l.Allow("ana", at(60)).Allowed {
		t.Error("a late request opened the new minute a second time")
	}
}

func TestV1AFullBucketRunsOver(t *testing.T) {
	l := NewTokenBucket(limit, limit)
	send(l, 100, at(0))
	if got := send(l, 10_000, at(3600)); got != 100 {
		t.Errorf("after an hour of silence %d get in at once, want 100", got)
	}
}

func TestV1TheSizeOfTheBucketIsTheBurst(t *testing.T) {
	l := NewTokenBucket(limit, 10)
	if got := send(l, 100, at(0)); got != 10 {
		t.Errorf("a bucket for 10 tokens let %d in at once", got)
	}
	if got := most(hammer(l, 60, 180)); got != 109 {
		t.Errorf("worst minute %d, want 109: a full bucket, and what drips in", got)
	}
}
