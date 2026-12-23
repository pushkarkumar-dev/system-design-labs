// Benchmarks for the versions of the stream processor. Run them from the root
// of the repo:
//
//	node tools/bench-run.mjs stream-processor --machine <name>
//
// The numbers belong to one machine and its disk, so there are none here.
package bench_test

import (
	"fmt"
	"path/filepath"
	"testing"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/stream-processor/pkg/stream"
)

var begin = time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)

// event number i: one every millisecond, and the keys take turns.
func event(i, keys int) stream.Event {
	return stream.Event{
		Time:  begin.Add(time.Duration(i) * time.Millisecond),
		Key:   names[i%keys],
		Value: 1,
	}
}

var names = func() (all []string) {
	for i := range 1000 {
		all = append(all, fmt.Sprintf("shop-%d", i))
	}
	return all
}()

func BenchmarkAdd(b *testing.B) {
	for _, keys := range []int{1, 1000} {
		name := func(version string) string { return fmt.Sprintf("%s/keys-%d", version, keys) }

		b.Run(name("v0"), func(b *testing.B) {
			w := stream.NewArrivalWindows(time.Minute)
			for i := range b.N {
				e := event(i, keys)
				w.Add(e, e.Time)
			}
		})
		b.Run(name("v1"), func(b *testing.B) {
			w := stream.NewEventWindows(time.Minute)
			for i := range b.N {
				w.Add(event(i, keys))
			}
		})
		// With a step of 10 seconds every event counts in 6 windows.
		for _, step := range []time.Duration{time.Minute, 10 * time.Second} {
			b.Run(name("v2-step-"+step.String()), func(b *testing.B) {
				w := stream.NewWindows(stream.Settings{Size: time.Minute, Step: step, Lag: 5 * time.Second})
				for i := range b.N {
					w.Add(event(i, keys))
				}
			})
		}
	}
}

// endless is a log that always has more events.
type endless struct{}

func (endless) Read(from int64, max int) (events []stream.Event, err error) {
	for i := range max {
		events = append(events, event(int(from)+i, 1000))
	}
	return events, nil
}

type nowhere struct{}

func (nowhere) Write(stream.Output) error { return nil }

// One step of v3 is one checkpoint: two flushes. A bigger batch shares them.
func BenchmarkStepV3(b *testing.B) {
	for _, batch := range []int{1, 100, 10_000} {
		b.Run(fmt.Sprintf("batch-%d", batch), func(b *testing.B) {
			store := stream.NewFileStore(filepath.Join(b.TempDir(), "checkpoint.json"))
			settings := stream.Settings{Size: time.Minute, Step: time.Minute, Lag: 5 * time.Second}
			p := stream.NewProcessor(settings, endless{}, store, nowhere{}, batch)
			b.ResetTimer()
			for range b.N {
				if _, err := p.Step(); err != nil {
					b.Fatal(err)
				}
			}
			b.ReportMetric(float64(batch)*float64(b.N)/b.Elapsed().Seconds(), "events/s")
		})
	}
}
