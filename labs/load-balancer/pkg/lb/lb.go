// Package lb is a load balancer. Clients know one address, and behind it stand
// several servers. The question is always the same: which server gets the next
// request?
//
// There are four versions:
//
//	v0.go  RoundRobin  One after the other. But a slow server gets as many
//	                   requests as a fast one, and they pile up inside it.
//	v1.go  LeastOpen   The server with the fewest open requests. But a dead
//	                   server never has any, so it gets nearly all of them.
//	v2.go  Retry       A request that fails gets a second try on another server.
//	                   But when all servers have trouble, that doubles the work,
//	                   and they never get out of it.
//	v3.go  Breaker     Knows when to stop. A server that only fails gets nothing
//	                   more until it is well again, and second tries are rationed.
//
// The versions only decide. proxy.go does the HTTP part, and sim.go plays three
// servers and their clients on a clock that only the test moves.
package lb

import (
	"fmt"
	"time"
)

const (
	// Timeout is how long the balancer waits for a server.
	Timeout = 1 * time.Second
	// MaxFails is how many failures in a row put a server out (v3).
	MaxFails = 5
	// Rest is how long a server is out before one request tests it again (v3).
	Rest = 5 * time.Second
	// CoinsPerRequest is what every request saves for second tries. A second try
	// costs one coin (v3).
	CoinsPerRequest = 0.2
	// MaxCoins is how much can be saved.
	MaxCoins = 10
)

// Server is one of the servers behind the balancer.
type Server struct {
	URL   string `json:"url"`
	Open  int    `json:"open"`  // requests that wait for an answer
	Fails int    `json:"fails"` // failures in a row
	Out   bool   `json:"out"`   // gets no requests
	// Testing says that one request is on its way to a server that is out.
	Testing bool          `json:"testing"`
	testAt  time.Duration // no test before that
}

// Result says how a request has ended.
type Result int

const (
	// Good is an answer.
	Good Result = iota
	// Bad is no connection, no answer in time, or a status of 500 and more.
	Bad
	// Gone means that the client did not wait for the answer.
	Gone
)

// Balancer decides which server gets a request. It is not safe for several
// goroutines.
type Balancer interface {
	Servers() []*Server
	// Pick returns the server for a new request. nil means that there is none.
	Pick() *Server
	// Done has to be called for every request that a server got.
	Done(s *Server, how Result)
	// Again returns another server for a request that has failed. nil means that
	// there is no second try.
	Again(failed *Server) *Server
}

// New makes a balancer: "v0", "v1", "v2" or "v3".
func New(version string, urls ...string) (Balancer, error) {
	if len(urls) == 0 {
		return nil, fmt.Errorf("a balancer needs servers")
	}
	switch version {
	case "v0":
		return NewRoundRobin(urls...), nil
	case "v1":
		return NewLeastOpen(urls...), nil
	case "v2":
		return NewRetry(urls...), nil
	case "v3":
		return NewBreaker(urls...), nil
	}
	return nil, fmt.Errorf("there is no version %q", version)
}
