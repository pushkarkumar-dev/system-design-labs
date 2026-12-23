// How long the lists and the counter take, and how much they send.
//
//	go test -run '^$' -bench . -benchmem
package crdt_test

import (
	"fmt"
	"testing"

	"github.com/pushkar1005/system-design-labs/labs/crdt/pkg/counter"
	"github.com/pushkar1005/system-design-labs/labs/crdt/pkg/versions"
)

// A list with 100 items that is in use for a year: every week each item was
// removed and added again.
func afterAYear(v versions.Version) versions.Phones {
	p := v.Open()
	for week := 0; week < 52; week++ {
		for i := 0; i < 100; i++ {
			item := fmt.Sprint("item ", i)
			p.Remove("ana", item)
			p.Add("ana", item)
		}
	}
	p.Sync("ana", "ben")
	return p
}

// One sync between two phones that know the same already, which is what most
// syncs are. "entries" is how much one message holds.
func BenchmarkSync(b *testing.B) {
	for _, v := range versions.All {
		b.Run(v.Name, func(b *testing.B) {
			p := afterAYear(v)
			b.ResetTimer()
			for i := 0; i < b.N; i++ {
				p.Sync("ana", "ben")
			}
			b.ReportMetric(float64(p.Size("ana")), "entries")
		})
	}
}

// Take an item off and put it back. In v2 the phone looks at every tag of the
// year for that.
func BenchmarkRemoveAndAdd(b *testing.B) {
	for _, v := range versions.All[2:] {
		b.Run(v.Name, func(b *testing.B) {
			p := afterAYear(v)
			b.ResetTimer()
			for i := 0; i < b.N; i++ {
				b.StopTimer()
				if i%100 == 0 {
					p = afterAYear(v) // v2 grows with every add, so start again
				}
				b.StartTimer()
				p.Remove("ana", "item 1")
				p.Add("ana", "item 1")
			}
		})
	}
}

// A counter with 100 phones: send everything, or only what went up since the
// last sync. With one busy phone the small message is one number, with 100 busy
// phones it is all of them.
func BenchmarkCounterSync(b *testing.B) {
	for _, busy := range []int{1, 100} {
		here, there := counter.New(), counter.New()
		for i := range 100 {
			here.Add(fmt.Sprint("phone ", i), 1)
		}
		there.Merge(here)
		for i := range busy {
			here.Add(fmt.Sprint("phone ", i), 1)
		}
		news := here.Since(there)
		for name, message := range map[string]*counter.Counter{"everything": here, "news": news} {
			b.Run(fmt.Sprintf("%d_busy/%s", busy, name), func(b *testing.B) {
				for i := 0; i < b.N; i++ {
					there.Merge(message)
				}
				b.ReportMetric(float64(message.Size()), "entries")
			})
		}
	}
}
