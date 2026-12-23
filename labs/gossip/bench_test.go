// What a node has to do, without the network.
//
//	go test -run '^$' -bench . -benchmem .
package bench_test

import (
	"fmt"
	"math/rand/v2"
	"testing"
	"time"

	"dev.pushkar/gossip/pkg/swim"
)

func list(size int) []swim.Member {
	members := make([]swim.Member, size)
	for i := range members {
		members[i].Addr = fmt.Sprintf("cache.%02d:7946", i)
	}
	return members
}

// newNode makes a node that has heard of all the others.
func newNode(b *testing.B, version string, members []swim.Member) swim.Node {
	send := func(string, swim.Message) {}
	node, err := swim.New(version, "cache.999:7946", send, rand.New(rand.NewPCG(1, 1)))
	if err != nil {
		b.Fatal(err)
	}
	node.Receive(time.Time{}, swim.Message{From: members[0].Addr, Kind: "list", News: members})
	return node
}

// BenchmarkReceiveList takes in the list of another node, with nothing new in it.
// In v0 to v2 that happens six times a second.
func BenchmarkReceiveList(b *testing.B) {
	for _, size := range []int{10, 100, 1000} {
		b.Run(fmt.Sprintf("v2 with %d nodes", size), func(b *testing.B) {
			members := list(size)
			node := newNode(b, "v2", members)
			message := swim.Message{From: members[0].Addr, Kind: "list", News: members}
			b.ResetTimer()
			for i := 0; i < b.N; i++ {
				node.Receive(time.Time{}, message)
			}
		})
	}
}

// BenchmarkAnswerPing is what a node of v3 does all the time instead.
func BenchmarkAnswerPing(b *testing.B) {
	for _, size := range []int{10, 100, 1000} {
		b.Run(fmt.Sprintf("v3 with %d nodes", size), func(b *testing.B) {
			members := list(size)
			node := newNode(b, "v3", members)
			ping := swim.Message{From: members[0].Addr, Kind: "ping", Seq: 1}
			b.ResetTimer()
			for i := 0; i < b.N; i++ {
				node.Receive(time.Time{}, ping)
			}
		})
	}
}
