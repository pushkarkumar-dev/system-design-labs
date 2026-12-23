// What a balancer costs for every request, without any network.
//
//	go test -bench=. -benchmem ./...
package bench_test

import (
	"testing"

	"github.com/pushkar1005/system-design-labs/labs/load-balancer/pkg/lb"
)

func BenchmarkPick(b *testing.B) {
	for _, version := range []string{"v0", "v1", "v2", "v3"} {
		b.Run(version, func(b *testing.B) {
			balancer, err := lb.New(version, "one", "two", "three")
			if err != nil {
				b.Fatal(err)
			}
			for range b.N {
				balancer.Done(balancer.Pick(), lb.Good)
			}
		})
	}
}
