package swim

import (
	"encoding/json"
	"fmt"
	"math/rand/v2"
	"slices"
	"time"
)

// step is how far the clock of a simulation jumps.
const step = 10 * time.Millisecond

// Sim is a whole cluster in one goroutine. The time is a number that only Run
// moves, and all chance comes from one seed. So a minute takes less than a
// second, and the same seed always gives the same run.
type Sim struct {
	Now  time.Time
	Loss float64 // the part of the messages that get lost
	// Travel is how long a message takes at least. Up to 20 ms come on top.
	Travel time.Duration
	// Reach says whether a message can get from one node to another. nil means
	// that all lines work.
	Reach func(from, to string) bool

	Sent    int  // all messages so far, also the lost ones
	Weigh   bool // also count the bytes, which takes a while
	Bytes   int  // their size as JSON
	Longest int  // the longest one

	version string
	rng     *rand.Rand
	order   []string // addresses in the order of joining
	nodes   map[string]*simNode
	flying  []flight
}

type simNode struct {
	Node
	starts time.Time
	up     bool
	paused bool
	inbox  []Message // what came during a pause
}

// maxInbox is how many messages wait for a node that does not read them. What
// comes after that is lost, as with a real socket.
const maxInbox = 200

type flight struct {
	to      string
	arrives time.Time
	message Message
}

// NewSim starts a cluster. All nodes join through the first one.
func NewSim(version string, size int, seed uint64) *Sim {
	s := &Sim{
		Now:     time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC),
		Travel:  10 * time.Millisecond,
		version: version,
		rng:     rand.New(rand.NewPCG(seed, 0)),
		nodes:   map[string]*simNode{},
	}
	for range size {
		s.Add()
	}
	return s
}

// Add starts one more node and returns its address.
func (s *Sim) Add() string {
	addr := fmt.Sprintf("cache.%02d:7946", len(s.order)+1)
	s.order = append(s.order, addr)
	s.start(addr)
	return addr
}

// Restart brings a node back at the same address. It has forgotten everything.
func (s *Sim) Restart(addr string) { s.start(addr) }

func (s *Sim) start(addr string) {
	send := func(to string, m Message) { s.send(addr, to, m) }
	rng := rand.New(rand.NewPCG(s.rng.Uint64(), 0))
	node, err := New(s.version, addr, send, rng)
	if err != nil {
		panic(err)
	}
	for _, seed := range s.order {
		if n := s.nodes[seed]; seed != addr && n != nil && n.up {
			node.Join(seed)
			break
		}
	}
	// Real nodes do not start in the same moment.
	wait := time.Duration(s.rng.Int64N(int64(CheckInterval)))
	s.nodes[addr] = &simNode{Node: node, starts: s.Now.Add(wait), up: true}
}

// Crash ends a node. It never says goodbye.
func (s *Sim) Crash(addr string) { s.nodes[addr].up = false }

// Pause stops a node, like a long garbage collection. What the others send in
// the meantime waits for it.
func (s *Sim) Pause(addr string) { s.nodes[addr].paused = true }

// Resume lets it go on.
func (s *Sim) Resume(addr string) {
	n := s.nodes[addr]
	n.paused = false
	for _, m := range n.inbox {
		n.Receive(s.Now, m)
	}
	n.inbox = nil
}

// Addrs returns all addresses in the order of joining.
func (s *Sim) Addrs() []string { return slices.Clone(s.order) }

// Run lets some time pass.
func (s *Sim) Run(d time.Duration) {
	s.RunUntil(d, func() bool { return false })
}

// RunUntil lets time pass until something is true. It looks ten times a second,
// and returns how long that took, and false when the limit came first.
func (s *Sim) RunUntil(limit time.Duration, done func() bool) (time.Duration, bool) {
	began := s.Now
	for s.Now.Sub(began) < limit {
		if s.Now.Sub(began)%(10*step) == 0 && done() {
			return s.Now.Sub(began), true
		}
		s.Now = s.Now.Add(step)
		s.deliver()
		if s.Now.Truncate(TickInterval).Equal(s.Now) {
			s.tick()
		}
	}
	return limit, done()
}

func (s *Sim) tick() {
	for _, addr := range s.order {
		n := s.nodes[addr]
		if n.up && !n.paused && !s.Now.Before(n.starts) {
			n.Tick(s.Now)
		}
	}
}

func (s *Sim) send(from, to string, m Message) {
	s.Sent++
	if s.Weigh {
		data, _ := json.Marshal(m)
		s.Bytes += len(data)
		s.Longest = max(s.Longest, len(data))
	}
	travel := s.Travel + step*time.Duration(s.rng.IntN(3))
	if s.rng.Float64() < s.Loss || s.Reach != nil && !s.Reach(from, to) {
		return
	}
	m.From = from
	m.News = slices.Clone(m.News)
	s.flying = append(s.flying, flight{to, s.Now.Add(travel), m})
}

func (s *Sim) deliver() {
	flying := s.flying
	s.flying = nil
	for _, f := range flying {
		n := s.nodes[f.to]
		switch {
		case s.Now.Before(f.arrives):
			s.flying = append(s.flying, f)
		case n == nil || !n.up:
			// nobody is there
		case !n.paused:
			n.Receive(s.Now, f.message)
		case len(n.inbox) < maxInbox:
			n.inbox = append(n.inbox, f.message)
		}
	}
}

// Says returns what one node believes about another one.
func (s *Sim) Says(who, about string) (m Member, known bool) {
	return s.nodes[who].Member(about)
}

// Count returns how many of the other running nodes have this one on their list
// with this status.
func (s *Sim) Count(about string, status Status) int {
	count := 0
	for _, who := range s.running() {
		m, known := s.Says(who, about)
		if who != about && known && m.Status == status {
			count++
		}
	}
	return count
}

// AllRight says whether all lists tell the truth: who runs is alive, and who has
// crashed is dead.
func (s *Sim) AllRight() bool {
	lists := len(s.running())
	for _, addr := range s.order {
		right := s.Count(addr, Dead) == lists
		if s.nodes[addr].up {
			right = s.Count(addr, Alive) == lists-1 // the others
		}
		if !right {
			return false
		}
	}
	return true
}

func (s *Sim) running() []string {
	var addrs []string
	for _, addr := range s.order {
		if s.nodes[addr].up {
			addrs = append(addrs, addr)
		}
	}
	return addrs
}
