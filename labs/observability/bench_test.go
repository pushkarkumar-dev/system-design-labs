// What does it cost to watch? One request in each version, and one visit of
// Prometheus.
//
//	go test -run '^$' -bench . -benchmem .
package obs_bench_test

import (
	"fmt"
	"io"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/observability/pkg/obs"
)

// BenchmarkDone is the time that a version adds to every request. The lines of
// v2 and v3 go nowhere, so this is without the disk.
func BenchmarkDone(b *testing.B) {
	lines := func() *obs.Log { return obs.NewLog(io.Discard, 10_000) }
	bars := func() *obs.Histogram { return obs.NewHistogram(obs.Borders) }
	request := obs.Request{
		Time: time.Date(2026, 1, 5, 9, 0, 0, 0, time.UTC), Service: "gateway", Status: 200, Ms: 10, Customer: "ana",
		Trace: obs.RandomID(16), Span: obs.RandomID(8),
	}
	for _, v := range []struct {
		name string
		obs.Version
	}{
		{"v0-average", obs.NewAverage()},
		{"v1-bars", bars()},
		{"v2-lines", lines()},
		{"v3-traces", obs.NewTracing(bars(), lines(), obs.RandomID)},
	} {
		b.Run(v.name, func(b *testing.B) {
			for i := 0; i < b.N; i++ {
				v.Done(request)
			}
		})
	}
}

// BenchmarkScrape is one visit of Prometheus. It gets slower with every row.
func BenchmarkScrape(b *testing.B) {
	for _, rows := range []int{10, 1000} {
		b.Run(fmt.Sprintf("rows=%d", rows), func(b *testing.B) {
			h := obs.NewHistogram(obs.Borders)
			for i := 0; i < rows; i++ {
				h.Done(obs.Request{Service: fmt.Sprint("service-", i), Status: 200, Ms: 10})
			}
			page := obs.Metrics(h)
			b.ResetTimer()
			for i := 0; i < b.N; i++ {
				page(httptest.NewRecorder(), httptest.NewRequest("GET", "/metrics", nil))
			}
		})
	}
}
