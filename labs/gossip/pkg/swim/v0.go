// v0: gossip.
//
// Twice a second a node sends its whole list to three others, picked at random.
// Whoever gets a list adds the names that it did not know. Nobody is in charge,
// and after a few rounds everybody knows everybody.
//
// One problem is left. A list only grows. When a node dies, all the others keep
// it as alive, for ever.
package swim

import (
	"maps"
	"math/rand/v2"
	"slices"
	"time"
)

// GossipNode tells others what it knows.
type GossipNode struct {
	addr    string
	send    Send
	rng     *rand.Rand
	members map[string]Member
	next    time.Time // when the list goes out again
}

// NewGossipNode makes a v0 node. It knows only itself.
func NewGossipNode(addr string, send Send, rng *rand.Rand) *GossipNode {
	n := &GossipNode{addr: addr, send: send, rng: rng, members: map[string]Member{}}
	n.Join(addr)
	return n
}

// Join adds a node that is known from the start. It gets our list with the next
// round, and that is how the others hear of us.
func (n *GossipNode) Join(seed string) {
	if _, known := n.members[seed]; !known {
		n.members[seed] = Member{Addr: seed}
	}
}

// Tick sends the list to three others when it is time.
func (n *GossipNode) Tick(now time.Time) {
	if now.Before(n.next) {
		return
	}
	n.next = now.Add(GossipInterval)
	list := Message{Kind: "list", News: n.Members()}
	for _, peer := range n.pick(Fanout) {
		n.send(peer, list)
	}
}

// Receive adds the names that are new.
func (n *GossipNode) Receive(_ time.Time, m Message) {
	for _, other := range m.News {
		_, known := n.members[other.Addr]
		if !known {
			n.members[other.Addr] = other
		}
	}
}

// Members returns the list, sorted by address.
func (n *GossipNode) Members() []Member {
	list := make([]Member, 0, len(n.members))
	for _, addr := range slices.Sorted(maps.Keys(n.members)) {
		list = append(list, n.members[addr])
	}
	return list
}

// Member returns one line of the list.
func (n *GossipNode) Member(addr string) (m Member, known bool) {
	m, known = n.members[addr]
	return m, known
}

// pick returns a few others at random. Dead ones too: at times one comes back,
// and then somebody has to talk to it.
func (n *GossipNode) pick(count int, except ...string) []string {
	var others []string
	for _, addr := range slices.Sorted(maps.Keys(n.members)) {
		if addr != n.addr && !slices.Contains(except, addr) {
			others = append(others, addr)
		}
	}
	n.rng.Shuffle(len(others), func(i, j int) {
		others[i], others[j] = others[j], others[i]
	})
	return others[:min(count, len(others))]
}
