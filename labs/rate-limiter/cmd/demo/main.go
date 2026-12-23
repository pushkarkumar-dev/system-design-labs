// The same events for all four versions, and how many requests get through.
// The limit is 100 in a minute. Redis runs inside this program, and the clock
// is moved by hand, so the whole minute takes no time.
//
// Run with: go run ./cmd/demo
package main

import (
	"fmt"
	"log"
	"time"

	"github.com/alicebob/miniredis/v2"
	"github.com/pushkar1005/system-design-labs/labs/rate-limiter/pkg/ratelimit"
)

const limit = 100

var start = time.Unix(1_800_000_000, 0) // the first second of a minute

// world is one version, on as many servers as an event needs.
type world struct {
	version int
	redis   *miniredis.Miniredis
}

func (w world) server() ratelimit.Limiter {
	switch w.version {
	case 0:
		return ratelimit.NewFixedWindow(limit)
	case 1:
		return ratelimit.NewTokenBucket(limit, limit)
	case 2:
		return ratelimit.NewSlidingWindow(limit)
	}
	return ratelimit.NewSharedWindow(w.redis.Addr(), limit, 5*time.Second, true)
}

// send makes n requests at one moment, and counts the yes answers.
func (w world) send(server ratelimit.Limiter, n int, seconds float64) (in int) {
	now := start.Add(time.Duration(seconds * float64(time.Second)))
	w.redis.SetTime(now)
	for range n {
		if server.Allow("ana", now).Allowed {
			in++
		}
	}
	return in
}

func main() {
	events := []struct {
		name string
		run  func(w world) int
	}{
		{"150 requests at once", func(w world) int {
			return w.send(w.server(), 150, 0)
		}},
		{"100 at 0:59.9 and 100 at 1:00.1", func(w world) int {
			s := w.server()
			return w.send(s, 100, 59.9) + w.send(s, 100, 60.1)
		}},
		{"150 at 0:30, then 5 a second until 1:30", func(w world) int {
			s := w.server()
			in := w.send(s, 150, 30)
			for i := 1; i < 300; i++ {
				in += w.send(s, 1, 30+0.2*float64(i))
			}
			return in
		}},
		{"150 at once at each of 4 servers", func(w world) int {
			return w.send(w.server(), 150, 0) + w.send(w.server(), 150, 0) +
				w.send(w.server(), 150, 0) + w.send(w.server(), 150, 0)
		}},
		{"150 at once, a restart, 150 more", func(w world) int {
			return w.send(w.server(), 150, 0) + w.send(w.server(), 150, 1)
		}},
		{"150 at once, Redis is gone", func(w world) int {
			s := w.server()
			w.redis.Close()
			return w.send(s, 150, 0)
		}},
	}

	fmt.Printf("%-40s%6s%6s%6s%6s\n", "The limit is 100 in a minute", "v0", "v1", "v2", "v3")
	for _, event := range events {
		fmt.Printf("%-40s", event.name)
		for version := range 4 {
			redis, err := miniredis.Run()
			if err != nil {
				log.Fatal(err)
			}
			fmt.Printf("%6d", event.run(world{version, redis}))
			redis.Close()
		}
		fmt.Println()
	}
}
