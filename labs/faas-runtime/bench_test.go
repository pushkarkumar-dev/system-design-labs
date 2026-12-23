package bench_test

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/faas-runtime/pkg/faas"
)

var primes = faas.Primes(2_000_000)

func TestMain(m *testing.M) {
	faas.RoomMain(primes) // a room is this program, started once more
	os.Exit(m.Run())
}

// What the caller waits for, with real processes.
func BenchmarkACall(b *testing.B) {
	for _, c := range []struct {
		name    string
		version int
		keep    time.Duration
	}{
		{"v0-new-room-with-init", 0, 0},
		{"v1-free-room", 1, time.Hour},
		{"v2-new-room-from-a-photo", 2, 0}, // closed at once, so the next call needs a new one
		{"v3-new-room-from-a-photo", 3, 0},
	} {
		b.Run(c.name, func(b *testing.B) {
			runtime, err := faas.NewRuntime(c.version, primes, faas.Processes{}, c.keep)
			if err != nil {
				b.Fatal(err)
			}
			defer runtime.Close()
			call := func() {
				if _, err := runtime.Invoke(context.Background(), "1000003"); err != nil {
					b.Fatal(err)
				}
			}
			if c.keep > 0 {
				call() // this one opens the room
			}
			b.ResetTimer()
			for range b.N {
				call()
				for c.keep == 0 && runtime.Free() > 0 {
					time.Sleep(10 * time.Microsecond) // until the room is closed
				}
			}
			b.StopTimer()
			if s := runtime.Stats(); c.version >= 2 && s.Warm > 0 {
				b.Fatalf("%d calls found a free room: this is not what we wanted to measure", s.Warm)
			}
		})
	}
}
