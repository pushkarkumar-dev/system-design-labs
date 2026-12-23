package lb

import (
	"fmt"
	"math/rand/v2"
	"slices"
	"time"
)

const (
	simStep = 5 * time.Millisecond
	// Workers is how many requests a server works on at the same time. More of
	// them wait inside.
	Workers = 4
)

// Sim plays three servers, a balancer and many clients. The time is a number that
// only Run moves, so a minute takes a few milliseconds. The requests come at
// random moments, but the same seed always gives the same moments.
type Sim struct {
	Now  time.Duration // since the start
	Rate float64       // requests per second

	Good, Failed int // requests, from the view of the clients
	Second       int // second tries

	Servers  []*SimServer
	Balancer Balancer
	clients  *rand.Rand // the same requests at the same moments in every version
}

// SimServer needs 100 ms for a request, so it can do 40 in a second.
type SimServer struct {
	*Server
	Dead   bool          // refuses every connection
	Errors float64       // the part of the requests that it answers with 500
	Work   time.Duration // for one request
	Got    int           // requests that were sent to it

	owed             float64 // errors that are due, so that 0.5 is every second one
	working, waiting []*simRequest
}

type simRequest struct {
	server *SimServer
	sent   time.Duration
	ends   time.Duration // when the server is through with it
	second bool          // it is a second try
	over   bool          // the balancer does not wait for it any more
}

// NewSim starts three healthy servers.
func NewSim(version string, rate float64, seed uint64) *Sim {
	balancer, err := New(version, "one", "two", "three")
	if err != nil {
		panic(err)
	}
	s := &Sim{Rate: rate, Balancer: balancer, clients: rand.New(rand.NewPCG(seed, 1))}
	if breaker, ok := balancer.(*Breaker); ok {
		breaker.Now = func() time.Duration { return s.Now }
	}
	for _, server := range balancer.Servers() {
		s.Servers = append(s.Servers, &SimServer{Server: server, Work: 100 * time.Millisecond})
	}
	return s
}

// Server returns one of the servers: 1 is the first.
func (s *Sim) Server(number int) *SimServer { return s.Servers[number-1] }

// Crash ends a server, and the requests inside it.
func (s *Sim) Crash(server *SimServer) {
	server.Dead = true
	inside := slices.Concat(server.working, server.waiting)
	server.working, server.waiting = nil, nil
	for _, r := range inside {
		s.end(r, Bad)
	}
}

// Start brings it back.
func (s *Sim) Start(server *SimServer) { server.Dead = false }

// Inside returns how many requests are in a server, also those that nobody waits
// for any more.
func (server *SimServer) Inside() int { return len(server.working) + len(server.waiting) }

// Run lets some time pass.
func (s *Sim) Run(d time.Duration) {
	for end := s.Now + d; s.Now < end; {
		ask := s.clients.Float64() < s.Rate*simStep.Seconds()
		s.Step(ask)
	}
}

// Step lets 5 ms pass. After that a new client asks, when ask says so.
func (s *Sim) Step(ask bool) {
	s.Now += simStep
	for _, server := range s.Servers {
		s.work(server)
	}
	if ask {
		s.send(s.Balancer.Pick(), &simRequest{})
	}
}

// work lets a server finish requests and begin new ones. The server does not see
// that somebody has stopped waiting: it does that work for nothing.
func (s *Sim) work(server *SimServer) {
	var ended []*simRequest
	server.working = slices.DeleteFunc(server.working, func(r *simRequest) bool {
		if r.ends > s.Now {
			return false
		}
		ended = append(ended, r)
		return true
	})
	for _, r := range ended {
		s.end(r, server.answer(r))
	}
	for len(server.waiting) > 0 && len(server.working) < Workers {
		r := server.waiting[0]
		server.waiting = server.waiting[1:]
		r.ends = s.Now + server.Work
		server.working = append(server.working, r)
	}
	for _, r := range slices.Concat(server.working, server.waiting) {
		if s.Now-r.sent >= Timeout {
			s.end(r, Bad)
		}
	}
}

// answer is Good, or Bad for the part of the requests that Errors says.
func (server *SimServer) answer(r *simRequest) Result {
	if r.over {
		return Good // nobody hears it
	}
	server.owed += server.Errors
	if server.owed < 1 {
		return Good
	}
	server.owed--
	return Bad
}

func (s *Sim) send(to *Server, r *simRequest) {
	if to == nil {
		s.Failed++
		return
	}
	i := slices.IndexFunc(s.Servers, func(server *SimServer) bool { return server.Server == to })
	r.server = s.Servers[i]
	r.server.Got++
	r.sent = s.Now
	if r.server.Dead {
		s.end(r, Bad)
		return
	}
	r.server.waiting = append(r.server.waiting, r)
}

// end tells the balancer how a request has ended.
func (s *Sim) end(r *simRequest, how Result) {
	if r.over {
		return
	}
	r.over = true
	s.Balancer.Done(r.server.Server, how)
	switch {
	case how == Good:
		s.Good++
	case r.second:
		s.Failed++
	default:
		s.again(r)
	}
}

func (s *Sim) again(r *simRequest) {
	other := s.Balancer.Again(r.server.Server)
	if other != nil {
		s.Second++
	}
	s.send(other, &simRequest{second: true})
}

// String shows how full the servers are.
func (s *Sim) String() string {
	text := fmt.Sprintf("%6.1f s  good %d, failed %d ", s.Now.Seconds(), s.Good, s.Failed)
	for i, server := range s.Servers {
		text += fmt.Sprintf(" | %d: %d inside, out %v", i+1, server.Inside(), server.Out)
	}
	return text
}
