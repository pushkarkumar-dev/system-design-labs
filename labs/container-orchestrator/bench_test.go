package bench_test

import (
	"fmt"
	"testing"
	"time"

	o "github.com/pushkar1005/system-design-labs/labs/container-orchestrator/pkg/orchestrator"
)

// readyCluster has this many deployments with three pods each, all as wanted.
func readyCluster(b *testing.B, deployments int) *o.Cluster {
	c := o.NewCluster(o.Node{Name: "n1", Capacity: o.Resources{CPU: 1 << 30, MemoryMB: 1 << 30}})
	for i := range deployments {
		d := o.Deployment{Name: fmt.Sprint("app-", i), Image: "app:1", Replicas: 3, MaxSurge: 1, Request: o.Resources{CPU: 100, MemoryMB: 64}}
		if err := c.Apply(d); err != nil {
			b.Fatal(err)
		}
		for range d.Replicas {
			c.Start(d)
		}
	}
	for range 3 {
		c.Tick()
	}
	return c
}

// One round of v2 in a cluster where nothing is different: what a robot pays for
// looking at everything.
func BenchmarkOneQuietRoundOfV2(b *testing.B) {
	for _, n := range []int{10, 100, 1000} {
		b.Run(fmt.Sprint(n, "-deployments"), func(b *testing.B) {
			c := readyCluster(b, n)
			robot, err := o.NewRobot(2, c, time.Hour)
			if err != nil {
				b.Fatal(err)
			}
			v2 := robot.(*o.V2)
			b.ResetTimer()
			for range b.N {
				v2.LookAtAll()
			}
		})
	}
}

// The queue with one name after the other, and nobody else around.
func BenchmarkQueue(b *testing.B) {
	names := make([]string, 1000)
	for i := range names {
		names[i] = fmt.Sprint("app-", i)
	}
	q := o.NewQueue()
	b.ResetTimer()
	for i := range b.N {
		q.Add(names[i%len(names)])
		name, _ := q.Take()
		q.Done(name)
	}
}
