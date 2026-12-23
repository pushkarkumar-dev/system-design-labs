package bench_test

import (
	"testing"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/distributed-cron/pkg/cron"
)

func when(b *testing.B, text string) cron.When {
	w, err := cron.Parse(text, time.UTC)
	if err != nil {
		b.Fatal(err)
	}
	return w
}

func BenchmarkParse(b *testing.B) {
	for range b.N {
		when(b, "*/15 9-17 * * MON-FRI")
	}
}

// One question to one expression: is it now?
func BenchmarkMatches(b *testing.B) {
	w := when(b, "0 9 * * 1")
	now := time.Date(2026, 5, 4, 9, 0, 0, 0, time.UTC)
	for range b.N {
		if !w.Matches(now) {
			b.Fatal("it is Monday, nine o'clock")
		}
	}
}

// One node keeps the lease, in memory: without the network and without the file.
func BenchmarkHold(b *testing.B) {
	notes, err := cron.OpenNotes("")
	if err != nil {
		b.Fatal(err)
	}
	for range b.N {
		if !notes.Hold("node-1") {
			b.Fatal("lost the lease")
		}
	}
}
