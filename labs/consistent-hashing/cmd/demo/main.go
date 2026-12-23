// The four versions, one after the other: 10,000 keys on five servers. Then a
// server joins, or a server dies, and we count the keys that nobody finds.
//
//	go run ./cmd/demo
package main

import (
	"fmt"
	"maps"
	"slices"

	"dev.pushkar/consistent-hashing/pkg/ring"
)

// These names give a ring like most rings. With one mark each, the biggest
// server has half of the circle. The average over 1,000 rings is 45%.
var five = []ring.Node{
	{Name: "cache.01"}, {Name: "cache.02"}, {Name: "cache.03"}, {Name: "cache.04"}, {Name: "cache.05"},
}

var versions = []struct {
	name string
	make func() ring.Router
}{
	{"v0  remainder of a division", func() ring.Router { return ring.NewRemainder() }},
	{"v1  ring, one mark for every server", func() ring.Router { return ring.NewRing() }},
	{"v2  ring, 100 marks for every server", func() ring.Router { return ring.NewVNodeRing(100) }},
	{"v3  ring, 100 marks, two copies", func() ring.Router { return ring.NewCopyRing(100, 2) }},
}

func main() {
	keys := make([]string, 10_000)
	for i := range keys {
		keys[i] = fmt.Sprintf("key:%d", i)
	}
	full := func(r ring.Router) *ring.Cluster {
		c := ring.NewCluster(r, five...)
		for _, key := range keys {
			c.Put(key)
		}
		return c
	}

	for _, v := range versions {
		fmt.Println(v.name)

		c := full(v.make())
		before := c.Load(keys)
		fmt.Print("  keys for each server:")
		for _, node := range slices.Sorted(maps.Keys(before)) {
			fmt.Printf(" %d", before[node])
		}
		fmt.Println()

		c.Join(ring.Node{Name: "cache.06"})
		fmt.Printf("  cache.06 joins: nobody finds %d keys\n", c.Missing(keys))

		c = full(v.make())
		c.Crash("cache.05")
		fmt.Printf("  cache.05 dies:  nobody finds %d keys\n", c.Missing(keys))
		fmt.Print("    more keys for each of the others:")
		after := c.Load(keys)
		for _, node := range slices.Sorted(maps.Keys(after)) {
			fmt.Printf(" %+d", after[node]-before[node])
		}
		fmt.Println()
	}

	fmt.Println("v2 with fewer or more marks: keys on the fullest server, 2000 would be fair")
	for _, marks := range []int{1, 10, 100, 1000} {
		load := full(ring.NewVNodeRing(marks)).Load(keys)
		fmt.Printf("  %4d: %d\n", marks, slices.Max(slices.Collect(maps.Values(load))))
	}
}
