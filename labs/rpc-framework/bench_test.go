// What the versions are about, in numbers.
//
//	go test -run '^$' -bench . -benchmem .
package rpcframework_test

import (
	"context"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/rpc-framework/pkg/stock"
	"github.com/pushkar1005/system-design-labs/labs/rpc-framework/pkg/trouble"
)

const normal = 1 << 20 // the connection hands over whatever is there

// One caller, one quick call after the other: what a call costs.
func BenchmarkOneCaller(b *testing.B) {
	for _, v := range trouble.Versions {
		b.Run(v.Name, func(b *testing.B) {
			client, stop := trouble.Connect(v, stock.Room{}, normal)
			defer stop()
			b.ReportAllocs()
			b.ResetTimer()
			for range b.N {
				if err := client.Call(context.Background(), "Stock.Count", "tea", nil); err != nil {
					b.Fatal(err)
				}
			}
		})
	}
}

// Forty callers share one connection, and every call takes a millisecond of
// waiting on the server. v0 and v1 do one after the other, v2 and v3 do them at
// the same time.
func BenchmarkFortyCallers(b *testing.B) {
	for _, v := range trouble.Versions {
		b.Run(v.Name, func(b *testing.B) {
			client, stop := trouble.Connect(v, stock.Room{Walk: stock.Takes(time.Millisecond)}, normal)
			defer stop()
			var done atomic.Int64
			var all sync.WaitGroup
			b.ResetTimer()
			for range 40 {
				all.Add(1)
				go func() {
					defer all.Done()
					for done.Add(1) <= int64(b.N) {
						if err := client.Call(context.Background(), "Stock.CountAll", nil, nil); err != nil {
							b.Error(err)
							return
						}
					}
				}()
			}
			all.Wait()
		})
	}
}
