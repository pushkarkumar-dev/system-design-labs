// v2: a suspect may object.
//
// A node that does not answer is only a suspect. The lists carry that around,
// and at some point the suspect reads it itself. If it is alive, it raises its
// incarnation number and says so. A line with a higher number beats every line
// with a lower one, also "dead". When five seconds pass without an objection,
// the suspect is dead.
//
// Only the node itself raises its number. So nobody can bring back a dead node
// by accident.
//
// One problem is left. A node sends its whole list six times a second, also when
// nothing has happened. The list grows with the cluster, until it does not fit
// into a UDP packet any more.
package swim

import (
	"maps"
	"math/rand/v2"
	"slices"
	"time"
)

// SuspectNode gives a silent node time to object.
type SuspectNode struct {
	*GossipNode
	check    checker
	suspects map[string]time.Time // since when
}

// NewSuspectNode makes a v2 node.
func NewSuspectNode(addr string, send Send, rng *rand.Rand) *SuspectNode {
	n := &SuspectNode{
		GossipNode: NewGossipNode(addr, send, rng),
		suspects:   map[string]time.Time{},
	}
	n.check = checker{send: send, pick: n.pick}
	return n
}

// Tick checks another node, and sends the list as in v0.
func (n *SuspectNode) Tick(now time.Time) {
	for _, m := range n.look(now) {
		n.hear(now, m)
	}
	n.GossipNode.Tick(now)
}

// Receive takes in a list, or goes on with a check.
func (n *SuspectNode) Receive(now time.Time, m Message) {
	for _, other := range m.News {
		n.hear(now, other)
	}
	n.check.receive(m)
}

// look goes on with the check. It returns what this node has found out by
// itself: somebody does not answer, or the time of a suspect is over.
func (n *SuspectNode) look(now time.Time) []Member {
	var found []Member
	silent := n.members[n.check.next(now)]
	if silent.Addr != "" && silent.Status == Alive {
		silent.Status = Suspect
		found = append(found, silent)
	}
	for _, addr := range slices.Sorted(maps.Keys(n.suspects)) {
		if now.Sub(n.suspects[addr]) >= SuspectTime {
			dead := n.members[addr]
			dead.Status = Dead
			found = append(found, dead)
		}
	}
	return found
}

// hear takes in one line of a list. It returns false when that is no news.
func (n *SuspectNode) hear(now time.Time, m Member) bool {
	old, known := n.members[m.Addr]
	newer := m.Incarnation > old.Incarnation
	worse := m.Incarnation == old.Incarnation &&
		m.Status > old.Status
	if known && !newer && !worse {
		return false
	}
	if m.Addr == n.addr {
		m.Incarnation++ // I am here!
		m.Status = Alive
	}
	n.members[m.Addr] = m

	delete(n.suspects, m.Addr)
	if m.Status == Suspect {
		n.suspects[m.Addr] = now
	}
	return true
}
