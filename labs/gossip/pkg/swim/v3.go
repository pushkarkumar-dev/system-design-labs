// v3: only the news.
//
// A list that everybody has already does not have to travel. Only a change is
// news: somebody is new, suspected, dead, or back. The news ride along on the
// pings and acks that go out anyway, at most eight on one message. So a message
// stays small, however big the cluster is.
//
// Every node passes a piece of news on a few times and then forgets it. "A few"
// is three times the logarithm of the number of nodes. With fewer, some nodes
// would never hear of it.
//
// Three things need care, now that the list does not come by all the time:
//
//   - A new node has to ask for it.
//   - A piece of news can still miss somebody. So every ten seconds a node asks
//     another one for the whole list and compares.
//   - A node that is on our list as suspected or dead hears that from us with
//     every message. Otherwise one that was away for a while never finds out
//     that it has to object.
package swim

import (
	"cmp"
	"math/bits"
	"math/rand/v2"
	"slices"
	"time"
)

// listPiece is how many lines of the list go into one message, so that it fits
// into a packet.
const listPiece = 20

// PiggybackNode passes on changes instead of lists.
type PiggybackNode struct {
	*SuspectNode
	wire    Send
	rumors  []rumor
	seed    string    // who has the first list for us, "" when we have it
	askNext time.Time // when we ask for a list again
}

type rumor struct {
	Member
	told int // how often we have passed it on
}

// NewPiggybackNode makes a v3 node.
func NewPiggybackNode(addr string, send Send, rng *rand.Rand) *PiggybackNode {
	n := &PiggybackNode{wire: send}
	n.SuspectNode = NewSuspectNode(addr, n.sendWithNews, rng)
	return n
}

// sendWithNews puts news on a message that goes out anyway. First come those
// that we have told the least.
func (n *PiggybackNode) sendWithNews(to string, m Message) {
	you := n.members[to]
	if you.Status != Alive {
		m.News = append(m.News, you) // you may object
	}
	slices.SortStableFunc(n.rumors, func(a, b rumor) int {
		return cmp.Compare(a.told, b.told)
	})
	for i := range min(MaxNews, len(n.rumors)) {
		n.rumors[i].told++
		m.News = append(m.News, n.rumors[i].Member)
	}
	n.rumors = slices.DeleteFunc(n.rumors, n.isOld)
	n.wire(to, m)
}

// isOld says when a piece of news has been passed on often enough.
func (n *PiggybackNode) isOld(r rumor) bool {
	return r.told >= 3*bits.Len(uint(len(n.members)))
}

// Join adds a node that is known from the start, and asks it for its list.
func (n *PiggybackNode) Join(seed string) {
	n.SuspectNode.Join(seed)
	n.seed, n.askNext = seed, time.Time{}
}

// Tick checks another node, and asks for a list from time to time.
func (n *PiggybackNode) Tick(now time.Time) {
	for _, m := range n.look(now) {
		n.learn(now, m)
	}
	if now.Before(n.askNext) {
		return
	}
	n.askNext = now.Add(ListInterval)
	from := n.pick(1)
	if n.seed != "" {
		n.askNext = now.Add(CheckInterval) // until it answers
		from = []string{n.seed}
	}
	for _, peer := range from {
		n.send(peer, Message{Kind: "list?"})
	}
}

// Receive takes in the news, and sends some back with the answer.
func (n *PiggybackNode) Receive(now time.Time, m Message) {
	if _, known := n.members[m.From]; !known {
		n.learn(now, Member{Addr: m.From}) // hello
	}
	if m.Kind == "list" {
		n.seed = ""
		n.takeList(now, m.News)
		return
	}
	for _, other := range m.News {
		n.learn(now, other)
	}
	if m.Kind == "list?" {
		for piece := range slices.Chunk(n.Members(), listPiece) {
			n.wire(m.From, Message{Kind: "list", News: piece})
		}
		return
	}
	n.check.receive(m)
}

// learn takes in one line. When it is news, others should hear it too.
func (n *PiggybackNode) learn(now time.Time, m Member) {
	if n.hear(now, m) {
		n.spread(n.members[m.Addr])
	}
}

// takeList takes in the list of another node. That is nothing to pass on, unless
// it says something wrong about us.
func (n *PiggybackNode) takeList(now time.Time, list []Member) {
	for _, m := range list {
		if n.hear(now, m) && m.Addr == n.addr {
			n.spread(n.members[n.addr])
		}
	}
}

// spread queues a piece of news. An older one about the same node is void.
func (n *PiggybackNode) spread(m Member) {
	n.rumors = slices.DeleteFunc(n.rumors, func(r rumor) bool {
		return r.Addr == m.Addr
	})
	n.rumors = append(n.rumors, rumor{Member: m})
}
