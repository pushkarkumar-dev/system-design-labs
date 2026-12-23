// How long one decision takes. v3 needs a real Redis and is skipped without one:
//
//	REDIS_ADDR=localhost:6379 go test -run '^$' -bench . ./...
package ratelimiter

import (
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/rate-limiter/pkg/ratelimit"
)

const plenty = 1_000_000_000 // a limit that nobody reaches

func versions(b *testing.B, bench func(b *testing.B, l ratelimit.Limiter)) {
	b.Run("v0", func(b *testing.B) { bench(b, ratelimit.NewFixedWindow(plenty)) })
	b.Run("v1", func(b *testing.B) { bench(b, ratelimit.NewTokenBucket(plenty, plenty)) })
	b.Run("v2", func(b *testing.B) { bench(b, ratelimit.NewSlidingWindow(plenty)) })
	b.Run("v3", func(b *testing.B) {
		addr := os.Getenv("REDIS_ADDR")
		if addr == "" {
			b.Skip("set REDIS_ADDR to measure v3")
		}
		l := ratelimit.NewSharedWindow(addr, plenty, time.Second, false)
		defer l.Close()
		if a := l.Allow("bench", time.Now()); a.Err != nil {
			b.Skipf("Redis at %s: %v", addr, a.Err)
		}
		bench(b, l)
	})
}

func check(b *testing.B, l ratelimit.Limiter, key string) {
	if a := l.Allow(key, time.Now()); !a.Allowed {
		b.Errorf("a no in the middle of the benchmark: %+v", a)
	}
}

// One caller after the other.
func BenchmarkAllow(b *testing.B) {
	versions(b, func(b *testing.B, l ratelimit.Limiter) {
		for range b.N {
			check(b, l, "bench")
		}
	})
}

// Many threads at once, with a thousand different callers.
func BenchmarkAllowParallel(b *testing.B) {
	versions(b, func(b *testing.B, l ratelimit.Limiter) {
		b.RunParallel(func(pb *testing.PB) {
			for i := 0; pb.Next(); i++ {
				check(b, l, fmt.Sprint("bench ", i%1000))
			}
		})
	})
}
