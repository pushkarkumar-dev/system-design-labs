// v2: a second try.
//
// When a request fails, the balancer sends it to another server before the
// client hears anything. So it does not matter any more that a dead server gets
// so many requests.
//
// "Another server" is important. The dead one still has the fewest open
// requests, so it would be the first choice again.
//
// One problem is left. When all servers are slow for a few seconds, every request
// runs out of time, and comes a second time. Now there is twice as much to do,
// so the next requests run out of time too. This does not end when the servers
// are fast again.
package lb

import "slices"

// Retry is a LeastOpen that gives failed requests a second try.
type Retry struct{ LeastOpen }

// NewRetry makes a v2 balancer.
func NewRetry(urls ...string) *Retry {
	return &Retry{*NewLeastOpen(urls...)}
}

// Again returns another server for a request that has failed.
func (b *Retry) Again(failed *Server) *Server {
	others := without(b.inTurn(), failed)
	return take(others)
}

func without(servers []*Server, one *Server) []*Server {
	return slices.DeleteFunc(servers, func(s *Server) bool { return s == one })
}
