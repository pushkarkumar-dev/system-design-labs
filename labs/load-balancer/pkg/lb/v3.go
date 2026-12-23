// v3: knows when to stop.
//
// First, a circuit breaker. After five failures in a row a server is out and gets
// nothing more, like behind a fuse that has blown. After a rest of five seconds
// one request goes there, as a test, and only one. A good answer brings the
// server back. A bad one lets it rest again. When all servers are out, requests
// fail at once. That is bad for them, but good for the servers: they get the time
// to work off what has piled up.
//
// Second, a budget. Servers can also fail only now and then, and then the breaker
// does nothing. So every request saves a fifth of a coin, and a second try costs
// one. In the long run at most one request in five comes twice. At most ten coins
// can be saved, so a quiet night does not pay for a storm in the morning.
//
// What is left: a request that changes something must not come twice. Perhaps it
// was carried out, and only the answer got lost. So proxy.go gives a second try
// only to GET and HEAD.
package lb

import (
	"slices"
	"time"
)

// Breaker is a LeastOpen that gives second tries, but not always.
type Breaker struct {
	LeastOpen
	// Now is the clock. A test puts its own clock here.
	Now   func() time.Duration
	coins float64
}

// NewBreaker makes a v3 balancer.
func NewBreaker(urls ...string) *Breaker {
	start := time.Now()
	since := func() time.Duration { return time.Since(start) }
	return &Breaker{*NewLeastOpen(urls...), since, MaxCoins}
}

// Done counts the failures in a row. A client that did not wait says nothing
// about the server.
func (b *Breaker) Done(s *Server, how Result) {
	s.Open--
	if s.Out && !s.Testing {
		return // the late end of a request from before
	}
	s.Testing = false
	if how == Good {
		s.Fails, s.Out = 0, false
	}
	if how == Bad {
		s.Fails++
		if s.Fails >= MaxFails {
			s.Out, s.testAt = true, b.Now()+Rest
		}
	}
}

// Pick is the same as in v1, but every request saves a little, and a server
// that has rested gets its test.
func (b *Breaker) Pick() *Server {
	b.coins = min(b.coins+CoinsPerRequest, MaxCoins)
	if s := b.test(); s != nil {
		return s
	}
	return take(b.notOut())
}

// test gives a server that has rested one request, and no more until that one
// has ended.
func (b *Breaker) test() *Server {
	for _, s := range b.servers {
		if s.Out && s.Open == 0 && b.Now() >= s.testAt {
			s.Testing = true
			s.Open++
			return s
		}
	}
	return nil
}

// Again returns another server for a request that has failed.
func (b *Breaker) Again(failed *Server) *Server {
	if b.coins < 1 {
		return nil // too much goes wrong already
	}
	b.coins--
	return take(without(b.notOut(), failed))
}

// Coins returns what is saved for second tries.
func (b *Breaker) Coins() float64 { return b.coins }

func (b *Breaker) notOut() []*Server {
	return slices.DeleteFunc(b.inTurn(), func(s *Server) bool { return s.Out })
}
