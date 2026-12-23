// v1: the shortest queue.
//
// The balancer counts how many requests are open at every server, and picks the
// one with the fewest. A slow server keeps its requests longer, so it gets fewer
// new ones. Nobody has to tell the balancer how fast a server is.
//
// One problem is left, and it is worse than before. A dead server refuses every
// connection at once, so it never has an open request. To the balancer it looks
// like the one with the most time, and it gets nearly all requests.
package lb

// LeastOpen picks the server with the fewest open requests.
type LeastOpen struct{ RoundRobin }

// NewLeastOpen makes a v1 balancer.
func NewLeastOpen(urls ...string) *LeastOpen {
	return &LeastOpen{*NewRoundRobin(urls...)}
}

// Pick returns the server with the fewest open requests.
func (b *LeastOpen) Pick() *Server { return take(b.inTurn()) }

// take picks the server with the fewest open requests, and counts the new one.
// When several have equally few, the first of them wins. That is why the list
// begins with another server every time.
func take(servers []*Server) *Server {
	var best *Server
	for _, s := range servers {
		if best == nil || s.Open < best.Open {
			best = s
		}
	}
	if best != nil {
		best.Open++
	}
	return best
}
