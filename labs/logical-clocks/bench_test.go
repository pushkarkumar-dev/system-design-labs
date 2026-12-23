// How long a stamp takes, for one clock with 5 and with 100 machines.
//
//	go test -run '^$' -bench . -benchmem
package clocks_test

import (
	"fmt"
	"testing"
	"time"

	"dev.pushkar/logical-clocks/pkg/v0"
	"dev.pushkar/logical-clocks/pkg/v1"
	"dev.pushkar/logical-clocks/pkg/v2"
	"dev.pushkar/logical-clocks/pkg/v3"
)

func wall() int64 { return time.Now().UnixMilli() }

// a vector clock that knows this many machines
func vectorOf(name string, machines int) *v2.Clock {
	c := v2.New(name)
	for i := 1; i < machines; i++ {
		c.Receive(v2.New(fmt.Sprint("machine ", i)).Event())
	}
	return c
}

func BenchmarkEvent(b *testing.B) {
	b.Run("v0", func(b *testing.B) {
		c := v0.New("ana", wall)
		for i := 0; i < b.N; i++ {
			c.Event()
		}
	})
	b.Run("v1", func(b *testing.B) {
		c := v1.New("ana")
		for i := 0; i < b.N; i++ {
			c.Event()
		}
	})
	for _, machines := range []int{5, 100} {
		b.Run(fmt.Sprintf("v2_%d_machines", machines), func(b *testing.B) {
			c := vectorOf("ana", machines)
			b.ResetTimer()
			for i := 0; i < b.N; i++ {
				c.Event()
			}
		})
	}
	b.Run("v3", func(b *testing.B) {
		c := v3.New("ana", wall)
		for i := 0; i < b.N; i++ {
			c.Event()
		}
	})
}

// Compare two stamps, as the sort of a log does.
func BenchmarkCompare(b *testing.B) {
	b.Run("v1", func(b *testing.B) {
		x, y := v1.New("ana").Event(), v1.New("ben").Event()
		for i := 0; i < b.N; i++ {
			x.Compare(y)
		}
	})
	for _, machines := range []int{5, 100} {
		b.Run(fmt.Sprintf("v2_%d_machines", machines), func(b *testing.B) {
			x, y := vectorOf("ana", machines).Event(), vectorOf("ben", machines).Event()
			b.ResetTimer()
			for i := 0; i < b.N; i++ {
				x.Compare(y)
			}
		})
	}
	b.Run("v3", func(b *testing.B) {
		x, y := v3.New("ana", wall).Event(), v3.New("ben", wall).Event()
		for i := 0; i < b.N; i++ {
			x.Compare(y)
		}
	})
}
