// What one question to the registry costs, and what a caller saves with a list of
// its own.
//
//	go test -bench . -benchmem
package discovery_test

import (
	"fmt"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/service-discovery/pkg/discovery"
)

func fullRegistry(servers int) *discovery.WatchRegistry {
	r := discovery.NewWatchRegistry(time.Hour, time.Now)
	for i := range servers {
		r.Register(instance(i))
	}
	return r
}

func instance(i int) discovery.Instance {
	return discovery.Instance{Service: "payment", ID: fmt.Sprintf("pay-%d", i), Addr: fmt.Sprintf("10.0.0.%d:8080", i)}
}

// BenchmarkLookup is the question in the same process.
func BenchmarkLookup(b *testing.B) {
	for _, servers := range []int{5, 100} {
		b.Run(fmt.Sprintf("%d servers", servers), func(b *testing.B) {
			r := fullRegistry(servers)
			b.ResetTimer()
			for i := 0; i < b.N; i++ {
				r.Lookup("payment")
			}
		})
	}
}

// BenchmarkLookupOverHTTP is what a caller of v0 and v1 waits for before every
// request, here without a real network in between.
func BenchmarkLookupOverHTTP(b *testing.B) {
	server := httptest.NewServer(discovery.Handler(fullRegistry(5)))
	defer server.Close()
	registry := discovery.Remote(server.URL)
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if _, err := registry.Lookup("payment"); err != nil {
			b.Fatal(err)
		}
	}
}

// BenchmarkNextFromOwnList is what a caller of v3 does before every request.
func BenchmarkNextFromOwnList(b *testing.B) {
	caller := &discovery.WatchingCaller{}
	caller.Update(fullRegistry(5).Lookup("payment"))
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if _, err := caller.Next(); err != nil {
			b.Fatal(err)
		}
	}
}

// BenchmarkHeartbeat is a registration that changes nothing, with 1,000 callers
// that watch.
func BenchmarkHeartbeat(b *testing.B) {
	r := fullRegistry(100)
	for range 1000 {
		r.Watch("payment")
	}
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		r.Register(instance(i % 100))
	}
}
