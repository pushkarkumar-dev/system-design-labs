package discovery

import (
	"errors"
	"fmt"
	"slices"
	"time"
)

// Sim plays four servers, a registry and a caller that sends ten requests a
// second. The time is a number that only Run moves, so two minutes take a few
// milliseconds, and every run goes the same way.
type Sim struct {
	Now    time.Time
	Good   int       // requests that reached a server
	Failed int       // requests that did not
	Last   time.Time // when the last one failed

	// Down means that nobody can reach the registry.
	Down bool

	version  string
	registry simRegistry
	caller   Caller
	lists    <-chan []Instance // v3: the open connection
	servers  []*SimServer
}

// SimServer is one server of the service "payment".
type SimServer struct {
	Instance
	Up       bool
	Mute     bool // its heartbeats do not reach the registry
	Requests int

	beat time.Time // when it registers again
}

type simRegistry interface {
	Register(Instance)
	Deregister(service, id string) bool
	Lookup(service string) []Instance
}

const (
	simStep    = 100 * time.Millisecond
	simService = "payment"
)

// NewSim starts everything and lets it run for a minute, so that all servers
// have registered. Their heartbeats are 2.5 seconds apart.
func NewSim(version string) *Sim {
	s := &Sim{Now: time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC), version: version}
	clock := func() time.Time { return s.Now }
	switch version {
	case "v0", "v1":
		s.caller = NewAskingCaller(simService, s.ask)
	case "v2":
		s.caller = NewPollingCaller(simService, s.ask, clock)
	case "v3":
		s.caller = &WatchingCaller{}
	default:
		panic("no such version: " + version)
	}
	s.RestartRegistry()
	for range 4 {
		s.Add()
		s.Run(Beat / 4)
	}
	s.Run(time.Minute)
	s.Good, s.Failed = 0, 0
	return s
}

// RestartRegistry starts the registry again. It has forgotten everything.
func (s *Sim) RestartRegistry() {
	clock := func() time.Time { return s.Now }
	switch s.version {
	case "v0":
		s.registry = NewRegistry()
	case "v1", "v2":
		s.registry = NewLeaseRegistry(TTL, clock)
	case "v3":
		s.registry = NewWatchRegistry(TTL, clock)
	}
	s.lists = nil
}

// Server returns one of the servers: 1 is the first.
func (s *Sim) Server(number int) *SimServer { return s.servers[number-1] }

// Add starts a new server.
func (s *Sim) Add() *SimServer {
	i := len(s.servers) + 1
	server := &SimServer{Instance: Instance{simService, fmt.Sprintf("pay-%d", i), fmt.Sprintf("10.0.0.%d:8080", i)}}
	s.servers = append(s.servers, server)
	s.Start(server, server.Addr)
	return server
}

// Start starts a server, perhaps at another address than before.
func (s *Sim) Start(server *SimServer, addr string) {
	server.Up, server.Addr, server.beat = true, addr, s.Now
}

// Crash ends a server without a word.
func (s *Sim) Crash(server *SimServer) { server.Up = false }

// Stop ends a server properly: first it takes itself off the list.
func (s *Sim) Stop(server *SimServer) {
	if !s.Down {
		s.registry.Deregister(server.Service, server.ID)
	}
	server.Up = false
}

// RunToBeatOf lets time pass until a server has just registered again.
func (s *Sim) RunToBeatOf(server *SimServer) {
	for before := server.beat; server.beat.Equal(before); {
		s.step()
	}
}

// Run lets some time pass.
func (s *Sim) Run(d time.Duration) {
	for end := s.Now.Add(d); s.Now.Before(end); {
		s.step()
	}
}

func (s *Sim) step() {
	s.Now = s.Now.Add(simStep)
	for _, server := range s.servers {
		if server.Up && !s.Now.Before(server.beat) {
			s.register(server)
		}
	}
	if registry, ok := s.registry.(*WatchRegistry); ok {
		s.watch(registry)
	}
	s.request()
}

// register is the heartbeat. In v0 a server registers only once.
func (s *Sim) register(server *SimServer) {
	if s.Down || server.Mute {
		server.beat = s.Now.Add(Beat)
		if s.version == "v0" {
			server.beat = s.Now // try again at once
		}
		return
	}
	s.registry.Register(server.Instance)
	server.beat = s.Now.Add(Beat)
	if s.version == "v0" {
		server.beat = s.Now.Add(1000 * time.Hour)
	}
}

// watch does what the connection between registry and caller does.
func (s *Sim) watch(registry *WatchRegistry) {
	if s.Now.Truncate(SweepEvery).Equal(s.Now) {
		registry.Sweep()
		if s.lists == nil && !s.Down {
			s.lists, _ = registry.Watch(simService)
		}
	}
	if s.Down {
		s.lists = nil // the connection breaks
	}
	select {
	case list := <-s.lists:
		s.caller.(*WatchingCaller).Update(list)
	default:
	}
}

func (s *Sim) ask(service string) ([]Instance, error) {
	if s.Down {
		return nil, errors.New("the registry does not answer")
	}
	return s.registry.Lookup(service), nil
}

func (s *Sim) request() {
	inst, err := s.caller.Next()
	i := slices.IndexFunc(s.servers, func(server *SimServer) bool {
		return server.Up && server.Addr == inst.Addr
	})
	if err != nil || i < 0 {
		s.Failed++
		s.Last = s.Now
		return
	}
	s.servers[i].Requests++
	s.Good++
}
