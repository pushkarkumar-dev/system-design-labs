// The same trouble for all four versions:
//
//	go run ./cmd/demo
//
// Five nodes, a clock that is only counted, and a fixed seed. So this prints the
// same on every computer.
package main

import (
	"fmt"

	"dev.pushkar/raft/pkg/raft"
	"dev.pushkar/raft/pkg/sim"
)

const nodes = 5

func main() {
	for _, e := range []struct {
		name string
		try  func(version int) string
	}{
		{"The leader falls over", leaderFalls},
		{"The leader and one more are cut off, and people write on both sides", split},
		{"The power fails for all five", powerCut},
		{"Three of five are off, and somebody writes", noMajority},
		{"One node is off while the others write 60 commands", misses},
	} {
		fmt.Println(e.name)
		for v := range sim.Versions {
			fmt.Printf("  v%d  %s\n", v, e.try(v))
		}
	}
}

// begin gives five commands to a leader. Each of them gets an OK.
func begin(version int) (*sim.Cluster, *sim.Judge, int) {
	c := sim.New(version, nodes, 7)
	c.PerMessage, c.SnapshotEvery = 1, 20
	c.StartAll()
	j := sim.Watch(c)
	leader := elect(c)
	write(c, leader, 5)
	return c, j, leader
}

func elect(c *sim.Cluster) int {
	c.Until(5000, func() bool { return c.Leader() != raft.Nobody })
	c.Pass(100)
	return c.Leader()
}

// write waits up to a second for each OK, and returns how many there were.
func write(c *sim.Cluster, id, commands int) int {
	ok := 0
	for i := range commands {
		if c.Until(1000, c.Ask(id, fmt.Sprintf("SET k%d %d", i, c.Now)).OK) {
			ok++
		}
	}
	return ok
}

func lost(j *sim.Judge) string {
	return fmt.Sprintf("%d of %d confirmed commands are lost", j.Lost(), j.Confirmed())
}

func leaderFalls(version int) string {
	c, j, leader := begin(version)
	c.Stop(leader)
	elect(c)
	return lost(j)
}

func split(version int) string {
	c, j, old := begin(version)
	c.Split(old, old%nodes+1)
	c.Until(5000, func() bool { return c.Leader() != old })
	small, big := write(c, old, 1), write(c, c.Leader(), 1)
	c.Heal()
	c.Pass(1000)
	return fmt.Sprintf("%d OK from the two, %d OK from the three, then %s", small, big, lost(j))
}

func powerCut(version int) string {
	c, j, _ := begin(version)
	c.StopAll()
	c.StartAll()
	elect(c)
	return lost(j)
}

func noMajority(version int) string {
	c, _, leader := begin(version)
	for i := range 3 {
		c.Stop((leader+i)%nodes + 1)
	}
	return fmt.Sprintf("%d OK", write(c, leader, 1))
}

func misses(version int) string {
	c, _, leader := begin(version)
	id := leader%nodes + 1
	c.Stop(id)
	write(c, leader, 60)
	c.Start(id)

	messages, from := 0, c.Now
	c.Watch = func() {
		for _, f := range c.Flying {
			if f.To == id && f.Sent == c.Now && (len(f.Entries) > 0 || f.Kind == raft.InstallSnapshot) {
				messages++
			}
		}
	}
	there := func() bool { return c.State(id).Data["k59"] != "" }
	if !c.Until(5000, there) {
		return "it never gets them"
	}
	return fmt.Sprintf("it has them after %d messages and %d ms", messages, c.Now-from)
}
