// Package sim is the world around the nodes: the network between them, their
// disks, the clients and one clock.
//
// The clock moves only when Step is called, and every chance comes from one
// seed. So the same calls always give the same run, message by message.
package sim

import (
	"slices"

	"dev.pushkar/raft/pkg/raft"
	"dev.pushkar/raft/pkg/v0"
	"dev.pushkar/raft/pkg/v1"
	"dev.pushkar/raft/pkg/v2"
	"dev.pushkar/raft/pkg/v3"
)

// Versions makes a node of each version.
var Versions = []func(raft.Config) raft.Machine{
	func(c raft.Config) raft.Machine { return v0.New(c) },
	func(c raft.Config) raft.Machine { return v1.New(c) },
	func(c raft.Config) raft.Machine { return v2.New(c) },
	func(c raft.Config) raft.Machine { return v3.New(c) },
}

// Flight is a message on its way. A lost one flies too, but it never arrives.
type Flight struct {
	raft.Message
	Sent, Arrives int
	Lost          bool
}

// Request is one command of a client.
type Request struct {
	ID     int
	To     int // the node that was asked
	Cmd    string
	Answer raft.Message  // Yes and a Value, or the Leader to ask instead
	Done   chan struct{} // closed when no more will come: answered, or the node is off
}

// OK says that the client was told: done.
func (r *Request) OK() bool { return r.Answer.Yes }

// Cluster is a running system. Change Delay, Jitter and Loss whenever you like.
type Cluster struct {
	Now int // milliseconds since the start

	Delay  int // a message needs so many milliseconds
	Jitter int // and up to so many more, so one can overtake another
	Loss   int // so many of 100 messages get lost

	PerMessage    int // see raft.Config
	SnapshotEvery int
	Disks         []raft.Disk // one for each node, place 0 is empty

	Flying []Flight // the next one to arrive comes first
	Watch  func()   // runs after every step and every command

	version int
	nodes   []raft.Machine // nil: this machine is off. Place 0 is empty
	cut     map[[2]int]bool
	waiting map[int]*Request
	asked   int
	rand    *raft.Rand
}

// New makes a cluster with everything switched off, so that settings and disks
// can still be changed. Start switches a node on.
func New(version, nodes int, seed uint32) *Cluster {
	c := &Cluster{
		Delay: 10, Jitter: 10, PerMessage: 64, SnapshotEvery: 1000,
		Disks: make([]raft.Disk, nodes+1), nodes: make([]raft.Machine, nodes+1),
		cut: map[[2]int]bool{}, waiting: map[int]*Request{},
		version: version, rand: raft.NewRand(seed),
	}
	for id := 1; id <= nodes; id++ {
		c.Disks[id] = &raft.MemDisk{}
	}
	return c
}

// Run makes a cluster and switches all nodes on.
func Run(version, nodes int, seed uint32) *Cluster {
	c := New(version, nodes, seed)
	c.StartAll()
	return c
}

// ---- time ----

// Step lets one millisecond pass: messages arrive, then the clocks tick.
func (c *Cluster) Step() {
	c.Now++
	for len(c.Flying) > 0 && c.Flying[0].Arrives <= c.Now {
		f := c.Flying[0]
		c.Flying = c.Flying[1:]
		if n := c.nodes[f.To]; n != nil && !f.Lost {
			n.Receive(f.Message)
		}
	}
	for _, n := range c.nodes {
		if n != nil {
			n.Tick()
		}
	}
	c.look()
}

func (c *Cluster) look() {
	if c.Watch != nil {
		c.Watch()
	}
}

// Pass lets so many milliseconds pass.
func (c *Cluster) Pass(ms int) {
	for range ms {
		c.Step()
	}
}

// Until waits for something, at most so many milliseconds, and says whether it
// has come.
func (c *Cluster) Until(ms int, come func() bool) bool {
	for range ms {
		if come() {
			return true
		}
		c.Step()
	}
	return come()
}

// ---- the network ----

func (c *Cluster) send(m raft.Message) {
	if m.To == raft.Client {
		c.answer(m)
		return
	}
	lost := c.rand.Below(100) < c.Loss
	time := c.Delay + c.rand.Below(c.Jitter+1)
	f := Flight{Message: m, Sent: c.Now, Arrives: c.Now + max(1, time), Lost: lost || c.IsCut(m.From, m.To)}
	at := len(c.Flying)
	for at > 0 && c.Flying[at-1].Arrives > f.Arrives {
		at--
	}
	c.Flying = slices.Insert(c.Flying, at, f)
}

func wire(a, b int) [2]int { return [2]int{min(a, b), max(a, b)} }

func (c *Cluster) IsCut(a, b int) bool { return c.cut[wire(a, b)] }

// Cut takes the wire between two nodes away, and what is on it.
func (c *Cluster) Cut(a, b int) {
	c.cut[wire(a, b)] = true
	for i, f := range c.Flying {
		if wire(f.From, f.To) == wire(a, b) {
			c.Flying[i].Lost = true
		}
	}
}

func (c *Cluster) Join(a, b int) { delete(c.cut, wire(a, b)) }

// Split cuts every wire between these nodes and all others.
func (c *Cluster) Split(group ...int) {
	for _, a := range group {
		for b := 1; b < len(c.nodes); b++ {
			if !slices.Contains(group, b) {
				c.Cut(a, b)
			}
		}
	}
}

// Heal puts all wires back.
func (c *Cluster) Heal() { clear(c.cut) }

// ---- machines ----

// Start switches a node on. It knows only what is on its disk.
func (c *Cluster) Start(id int) {
	if c.nodes[id] != nil {
		return
	}
	c.nodes[id] = Versions[c.version](raft.Config{
		ID: id, Nodes: len(c.nodes) - 1, Send: c.send, Rand: c.rand, Disk: c.Disks[id],
		PerMessage: c.PerMessage, SnapshotEvery: c.SnapshotEvery,
	})
}

// Stop switches a node off, in the middle of whatever it does. Its memory is
// gone, and the clients that wait for it never hear how it ended.
func (c *Cluster) Stop(id int) {
	c.nodes[id] = nil
	for _, r := range c.waiting {
		if r.To == id {
			c.Forget(r)
			close(r.Done)
		}
	}
}

func (c *Cluster) IsUp(id int) bool { return c.nodes[id] != nil }

func (c *Cluster) StartAll() {
	for id := 1; id < len(c.nodes); id++ {
		c.Start(id)
	}
}

// StopAll is a power cut in the whole room.
func (c *Cluster) StopAll() {
	for id := 1; id < len(c.nodes); id++ {
		c.Stop(id)
	}
}

// States looks into all nodes that are on.
func (c *Cluster) States() []raft.State {
	var all []raft.State
	for _, n := range c.nodes {
		if n != nil {
			all = append(all, n.State())
		}
	}
	return all
}

// State looks into one node. It has to be on.
func (c *Cluster) State(id int) raft.State { return c.nodes[id].State() }

// Leader is the leader with the newest term, or Nobody. An old one can be there
// too, if it does not know yet that it has been replaced.
func (c *Cluster) Leader() int {
	leader, term := raft.Nobody, 0
	for _, s := range c.States() {
		if s.Role == raft.Leader && s.Term > term {
			leader, term = s.ID, s.Term
		}
	}
	return leader
}

// ---- clients ----

// Ask gives a command to a node. When that node is off, nothing happens.
func (c *Cluster) Ask(id int, cmd string) *Request {
	c.asked++
	r := &Request{ID: c.asked, To: id, Cmd: cmd, Done: make(chan struct{})}
	if !c.IsUp(id) {
		close(r.Done)
		return r
	}
	c.waiting[r.ID] = r
	c.nodes[id].Receive(raft.Message{Kind: raft.Command, To: id, ID: r.ID, Cmd: cmd})
	c.look()
	return r
}

// Forget is for a client that does not want to wait any longer. The command may
// still be carried out.
func (c *Cluster) Forget(r *Request) { delete(c.waiting, r.ID) }

// Waiting is how many clients have no answer yet.
func (c *Cluster) Waiting() int { return len(c.waiting) }

// answer: a new leader can finish what the old one began. It answers too, but
// the client was connected to the old one and does not hear it.
func (c *Cluster) answer(m raft.Message) {
	if r := c.waiting[m.ID]; r != nil && r.To == m.From {
		delete(c.waiting, m.ID)
		r.Answer = m
		close(r.Done)
	}
}
