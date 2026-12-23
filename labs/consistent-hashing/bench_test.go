// How long does it take to find a server, and to add one?
//
//	go test -run '^$' -bench . -benchmem ./...
package bench_test

import (
	"fmt"
	"testing"

	"dev.pushkar/consistent-hashing/pkg/ring"
)

func five(r ring.Router) ring.Router {
	for i := 1; i <= 5; i++ {
		r.Add(ring.Node{Name: fmt.Sprintf("cache.%02d", i)})
	}
	return r
}

func someKeys() []string {
	keys := make([]string, 10_000)
	for i := range keys {
		keys[i] = fmt.Sprintf("key:%d", i)
	}
	return keys
}

func BenchmarkOwner(b *testing.B) {
	keys := someKeys() // made before the clock starts
	for _, v := range []struct {
		name string
		ring ring.Router
	}{
		{"v0-remainder", ring.NewRemainder()},
		{"v1-one-mark", ring.NewRing()},
		{"v2-100-marks", ring.NewVNodeRing(100)},
		{"v2-1000-marks", ring.NewVNodeRing(1000)},
	} {
		five(v.ring)
		b.Run(v.name, func(b *testing.B) {
			b.ReportAllocs()
			for i := 0; i < b.N; i++ {
				v.ring.Owner(keys[i%len(keys)])
			}
		})
	}
}

func BenchmarkOwnersTwoCopies(b *testing.B) {
	keys := someKeys()
	r := ring.NewCopyRing(100, 2)
	five(r)
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		r.Owners(keys[i%len(keys)])
	}
}

// A sixth server joins and leaves again, with 100 marks for each.
func BenchmarkJoinAndLeave(b *testing.B) {
	r := ring.NewVNodeRing(100)
	five(r)
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		r.Add(ring.Node{Name: "cache.06"})
		r.Remove("cache.06")
	}
}
