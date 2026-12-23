// v0: one after the other.
//
// Every server gets the same number of requests. That is fair as long as all of
// them are equally fast.
//
// One problem is left. A slow server gets as many requests as the others, and
// they pile up inside it.
package lb

import "slices"

// RoundRobin picks the servers in turn.
type RoundRobin struct {
	servers []*Server
	turn    int
}

// NewRoundRobin makes a v0 balancer.
func NewRoundRobin(urls ...string) *RoundRobin {
	b := &RoundRobin{}
	for _, url := range urls {
		b.servers = append(b.servers, &Server{URL: url})
	}
	return b
}

// Pick returns the server whose turn it is.
func (b *RoundRobin) Pick() *Server {
	s := b.servers[b.turn%len(b.servers)]
	b.turn++
	s.Open++
	return s
}

// Done counts the open requests. v0 does not look at that number.
func (b *RoundRobin) Done(s *Server, _ Result) { s.Open-- }

// Again never gives a second try.
func (b *RoundRobin) Again(*Server) *Server { return nil }

// Servers returns all servers.
func (b *RoundRobin) Servers() []*Server { return b.servers }

// inTurn returns all servers, beginning with the one whose turn it is.
func (b *RoundRobin) inTurn() []*Server {
	first := b.turn % len(b.servers)
	b.turn++
	return slices.Concat(b.servers[first:], b.servers[:first])
}
