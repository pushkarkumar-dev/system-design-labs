package sim

import (
	"fmt"
	"testing"

	"dev.pushkar/raft/pkg/raft"
)

// each runs a test for this version and all later ones.
func each(t *testing.T, from int, test func(t *testing.T, version int)) {
	for v := from; v < len(Versions); v++ {
		t.Run(fmt.Sprintf("v%d", v), func(t *testing.T) { test(t, v) })
	}
}

// ready is a cluster that has a leader, and a judge who watches it.
func ready(t *testing.T, version, nodes int) (*Cluster, *Judge, int) {
	t.Helper()
	c := Run(version, nodes, 1)
	j := Watch(c)
	return c, j, elect(t, c)
}

// elect waits until there is a leader and everybody knows it.
func elect(t *testing.T, c *Cluster) int {
	t.Helper()
	if !c.Until(3000, func() bool { return c.Leader() != raft.Nobody }) {
		t.Fatal("no leader after 3 seconds")
	}
	c.Pass(2 * raft.Heartbeat)
	return c.Leader()
}

// write gives commands to a node, one after the other, and wants an OK for each.
func write(t *testing.T, c *Cluster, id int, cmds ...string) {
	t.Helper()
	for _, cmd := range cmds {
		r := c.Ask(id, cmd)
		if !c.Until(1000, r.OK) {
			t.Fatalf("no OK for %q from node %d", cmd, id)
		}
	}
}

func sets(from, to int) []string {
	var l []string
	for i := from; i <= to; i++ {
		l = append(l, fmt.Sprintf("SET k%d v%d", i, i))
	}
	return l
}

// others are the nodes besides these.
func others(c *Cluster, not ...int) []int {
	var l []int
	for id := 1; id < len(c.nodes); id++ {
		skip := false
		for _, n := range not {
			skip = skip || n == id
		}
		if !skip {
			l = append(l, id)
		}
	}
	return l
}

func noneBroken(t *testing.T, j *Judge) {
	t.Helper()
	for _, b := range j.Broken {
		t.Error(b)
	}
}

// one is a single node without a cluster: the test plays all the others.
type one struct {
	raft.Machine
	sent []raft.Message
	disk *raft.MemDisk
}

func alone(version, id, nodes int) *one {
	o := &one{disk: &raft.MemDisk{}}
	o.start(version, id, nodes)
	return o
}

func (o *one) start(version, id, nodes int) {
	o.Machine = Versions[version](raft.Config{
		ID: id, Nodes: nodes, Rand: raft.NewRand(1), Disk: o.disk, PerMessage: 64, SnapshotEvery: 1000,
		Send: func(m raft.Message) { o.sent = append(o.sent, m) },
	})
}

// gets gives the node a message and returns its last answer.
func (o *one) gets(m raft.Message) raft.Message {
	o.sent = nil
	o.Receive(m)
	if len(o.sent) == 0 {
		return raft.Message{}
	}
	return o.sent[len(o.sent)-1]
}

func entries(term int, cmds ...string) []raft.Entry {
	var l []raft.Entry
	for _, cmd := range cmds {
		l = append(l, raft.Entry{Term: term, Cmd: cmd})
	}
	return l
}

func cmds(s raft.State) []string {
	var l []string
	for _, e := range s.Log[1:] {
		l = append(l, e.Cmd)
	}
	return l
}
