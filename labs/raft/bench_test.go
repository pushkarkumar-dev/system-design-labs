package raft_bench_test

import (
	"fmt"
	"path/filepath"
	"testing"

	"dev.pushkar/raft/pkg/raft"
	"dev.pushkar/raft/pkg/sim"
)

// These measure the work of this program: five nodes on one core. The network
// is only counted and takes no time, so nothing here says how fast a cluster
// on real machines is. Run them with: go test -run '^$' -bench . ./...

// BenchmarkCommand is the work for one confirmed command, all five nodes
// together: the log, the messages, the counting. v2 and v3 save to memory here.
func BenchmarkCommand(b *testing.B) {
	for v := 1; v < len(sim.Versions); v++ {
		b.Run(fmt.Sprintf("v%d", v), func(b *testing.B) { commands(b, v, false) })
	}
}

// BenchmarkCommandOnFiles saves to real files. Now the disk decides.
func BenchmarkCommandOnFiles(b *testing.B) { commands(b, 3, true) }

// commands starts again after every 1,000 commands. A disk of this lab writes
// the whole log each time, so a longer log would measure only that.
func commands(b *testing.B, version int, files bool) {
	var c *sim.Cluster
	leader := 0
	for i := range b.N {
		if i%1000 == 0 {
			b.StopTimer()
			c = sim.New(version, 5, 1)
			if files {
				dir := b.TempDir()
				for id := range c.Disks {
					c.Disks[id] = raft.FileDisk{Path: filepath.Join(dir, fmt.Sprintf("node-%d.json", id))}
				}
			}
			c.StartAll()
			leader = elect(b, c)
			b.StartTimer()
		}
		if !c.Until(1000, c.Ask(leader, fmt.Sprintf("SET k%d v%d", i%100, i)).OK) {
			b.Fatal("no OK")
		}
	}
}

// BenchmarkElection is counted in milliseconds of the simulated clock, from the
// moment the leader stops to the moment another one leads. It is the same on
// every computer.
func BenchmarkElection(b *testing.B) {
	total := 0
	for i := range b.N {
		c := sim.Run(3, 5, uint32(i))
		c.Stop(elect(b, c))
		from := c.Now
		if !c.Until(10_000, func() bool { return c.Leader() != raft.Nobody }) {
			b.Fatal("no new leader")
		}
		total += c.Now - from
	}
	b.ReportMetric(float64(total)/float64(b.N), "simulated-ms/election")
}

func elect(b *testing.B, c *sim.Cluster) int {
	if !c.Until(5000, func() bool { return c.Leader() != raft.Nobody }) {
		b.Fatal("no leader")
	}
	c.Pass(100)
	return c.Leader()
}
