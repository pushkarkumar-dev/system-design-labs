// How long it takes to get the lock and give it back.
//
//	go test -run '^$' -bench . -benchmem
//
// The benchmark for v3 needs a real Redis, for example on localhost:6379:
//
//	REDIS_ADDR=localhost:6379 go test -run '^$' -bench V3 -benchmem
package distlock_test

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/redis/go-redis/v9"

	"github.com/pushkar1005/system-design-labs/labs/dist-lock/pkg/v0"
	"github.com/pushkar1005/system-design-labs/labs/dist-lock/pkg/v1"
	"github.com/pushkar1005/system-design-labs/labs/dist-lock/pkg/v2"
	"github.com/pushkar1005/system-design-labs/labs/dist-lock/pkg/v3"
)

const ttl = time.Minute

func BenchmarkAcquireAndRelease(b *testing.B) {
	b.Run("v0", func(b *testing.B) {
		locks := v0.NewLocks()
		for i := 0; i < b.N; i++ {
			locks.Acquire("account", "ana")
			locks.Release("account", "ana")
		}
	})
	b.Run("v1", func(b *testing.B) {
		locks := v1.NewLocks(time.Now)
		for i := 0; i < b.N; i++ {
			locks.Acquire("account", "ana", ttl)
			locks.Release("account", "ana")
		}
	})
	b.Run("v2", func(b *testing.B) {
		locks := v2.NewLocks(time.Now)
		for i := 0; i < b.N; i++ {
			token, _ := locks.Acquire("account", ttl)
			locks.Release("account", token)
		}
	})
}

// Two trips to Redis: one for the lock, one to give it back.
func BenchmarkV3AcquireAndRelease(b *testing.B) {
	addr := os.Getenv("REDIS_ADDR")
	if addr == "" {
		b.Skip("set REDIS_ADDR to measure with a real Redis")
	}
	client := redis.NewClient(&redis.Options{Addr: addr})
	defer client.Close()
	locks, ctx := v3.NewLocks(client), context.Background()
	for i := 0; i < b.N; i++ {
		token, ok, err := locks.Acquire(ctx, "bench", ttl)
		if err != nil || !ok {
			b.Fatal("no lock: ", ok, err)
		}
		if _, err := locks.Release(ctx, "bench", token); err != nil {
			b.Fatal(err)
		}
	}
}

// What the check of the token costs in the database.
func BenchmarkSave(b *testing.B) {
	b.Run("v1", func(b *testing.B) {
		db := v0.NewDatabase()
		for i := 0; i < b.N; i++ {
			db.Save("account", i)
		}
	})
	b.Run("v2", func(b *testing.B) {
		db := v2.NewDatabase()
		for i := 0; i < b.N; i++ {
			if err := db.Save("account", i, int64(i)); err != nil {
				b.Fatal(err)
			}
		}
	})
}
