// v1: are you there?
//
// Once a second a node asks another one, picked at random. When no answer comes
// within 200 ms, it asks two helpers to try as well: maybe only the line between
// the two is broken. When there is no answer until the second is over, the node
// is dead, and the lists carry that to everybody.
//
// In a big cluster more nodes ask, so every node is still checked about once a
// second. Finding a dead one does not take longer.
//
// One problem is left. A node that stops for two seconds and then goes on is
// called dead, and nothing can take that back. If "alive" could beat "dead", no
// death would ever get around, because old lists say "alive" too.
package swim

import (
	"math/rand/v2"
	"time"
)

// CheckNode is a GossipNode that also looks for dead nodes.
type CheckNode struct {
	*GossipNode
	check checker
}

// NewCheckNode makes a v1 node.
func NewCheckNode(addr string, send Send, rng *rand.Rand) *CheckNode {
	n := &CheckNode{GossipNode: NewGossipNode(addr, send, rng)}
	n.check = checker{send: send, pick: n.pick}
	return n
}

// Tick checks another node, and sends the list as in v0.
func (n *CheckNode) Tick(now time.Time) {
	silent := n.check.next(now)
	if silent != "" {
		n.hear(Member{Addr: silent, Status: Dead})
	}
	n.GossipNode.Tick(now)
}

// Receive takes in a list, or goes on with a check.
func (n *CheckNode) Receive(_ time.Time, m Message) {
	for _, other := range m.News {
		n.hear(other)
	}
	n.check.receive(m)
}

// hear takes in one line of a list. Dead beats alive, always.
func (n *CheckNode) hear(m Member) {
	if m.Addr == n.addr {
		return // I know better
	}
	old, known := n.members[m.Addr]
	if !known || m.Status > old.Status {
		n.members[m.Addr] = m
	}
}

// checker asks one node after the other: are you there? v2 and v3 use it too.
type checker struct {
	send Send
	pick func(count int, except ...string) []string

	target string    // who has not answered yet, "" for nobody
	seq    uint64    // the number of the question
	asked  time.Time // when it went out
	helped bool      // two others are asking too
}

// next goes on with a question, or starts a new one. It returns the node that
// did not answer, if there is one.
func (c *checker) next(now time.Time) (silent string) {
	waited := now.Sub(c.asked)
	if waited >= CheckInterval {
		silent = c.target // nobody has reached it
		c.ask(now)
	} else if waited >= AnswerTime {
		c.askHelpers()
	}
	return silent
}

func (c *checker) ask(now time.Time) {
	c.asked, c.helped, c.target = now, false, ""
	c.seq++
	for _, target := range c.pick(1) {
		c.target = target
		c.send(target, Message{Kind: "ping", Seq: c.seq})
	}
}

func (c *checker) askHelpers() {
	if c.target == "" || c.helped {
		return
	}
	c.helped = true
	for _, helper := range c.pick(Helpers, c.target) {
		c.send(helper, Message{Kind: "ask", Target: c.target, Seq: c.seq})
	}
}

// receive answers a question, helps somebody, or takes in an answer.
func (c *checker) receive(m Message) {
	switch {
	case m.Kind == "ping":
		c.send(m.From, Message{Kind: "ack", For: m.For, Seq: m.Seq})
	case m.Kind == "ask":
		c.send(m.Target, Message{Kind: "ping", For: m.From, Seq: m.Seq})
	case m.Kind == "ack" && m.For != "":
		c.send(m.For, Message{Kind: "ack", Seq: m.Seq}) // we only helped
	case m.Kind == "ack" && m.Seq == c.seq:
		c.target = "" // it is there
	}
}
