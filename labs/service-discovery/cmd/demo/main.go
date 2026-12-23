// Plays the same accidents with all four versions and counts the requests that
// fail. The clock is turned by hand, so this takes a moment instead of an hour.
//
//	go run ./cmd/demo
package main

import (
	"fmt"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/service-discovery/pkg/discovery"
)

var versions = []string{"v0", "v1", "v2", "v3"}

var accidents = []struct {
	name string
	do   func(s *discovery.Sim)
}{
	{"a server crashes", func(s *discovery.Sim) {
		s.Crash(s.Server(2))
	}},
	{"it is back after 5 s, at a new address", func(s *discovery.Sim) {
		s.Crash(s.Server(2))
		s.Run(5 * time.Second)
		s.Start(s.Server(2), "10.0.0.22:8080")
	}},
	{"a server stops properly", func(s *discovery.Sim) {
		s.Stop(s.Server(2))
	}},
	{"one heartbeat gets lost", func(s *discovery.Sim) {
		s.Server(2).Mute = true
		s.Run(discovery.Beat)
		s.Server(2).Mute = false
	}},
	{"the registry is down for a minute", func(s *discovery.Sim) {
		s.Down = true
		s.Run(time.Minute)
		s.Down = false
	}},
	{"the registry restarts and has forgotten all", func(s *discovery.Sim) {
		s.RestartRegistry()
	}},
}

func main() {
	fmt.Println("Four servers, and a caller that sends ten requests a second. How many of the")
	fmt.Println("1,200 requests in the two minutes after an accident fail, and until when?")
	fmt.Printf("\n%-44s", "")
	for _, v := range versions {
		fmt.Printf("%16s", v)
	}
	fmt.Println()
	for _, accident := range accidents {
		fmt.Printf("%-44s", accident.name)
		for _, v := range versions {
			s := discovery.NewSim(v)
			if v != "v0" {
				s.RunToBeatOf(s.Server(2)) // the worst moment: the lease is new
			}
			s.Good, s.Failed = 0, 0
			began := s.Now
			accident.do(s)
			s.Run(began.Add(2 * time.Minute).Sub(s.Now))
			fmt.Printf("%16s", result(s, began))
		}
		fmt.Println()
	}

	fmt.Printf("\n%-44s", "a new server gets its first request after")
	for _, v := range versions {
		s := discovery.NewSim(v)
		began := s.Now
		for server := s.Add(); server.Requests == 0; {
			s.Run(100 * time.Millisecond)
		}
		fmt.Printf("%14.1f s", s.Now.Sub(began).Seconds())
	}
	fmt.Println()
}

func result(s *discovery.Sim, began time.Time) string {
	if s.Failed == 0 {
		return "0"
	}
	return fmt.Sprintf("%d (%.0f s)", s.Failed, s.Last.Sub(began).Seconds())
}
