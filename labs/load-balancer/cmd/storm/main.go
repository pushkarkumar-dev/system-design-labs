// The four versions against the same trouble, on the clock of the simulation. It
// sends nothing over a network, and it prints the same numbers on every machine.
//
//	go run ./cmd/storm
package main

import (
	"fmt"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/load-balancer/pkg/lb"
)

var events = []struct {
	name   string
	happen func(s *lb.Sim)
}{
	{"one server gets slow", func(s *lb.Sim) { s.Server(2).Work = 500 * time.Millisecond }},
	{"one server dies", func(s *lb.Sim) { s.Crash(s.Server(2)) }},
	{"busy hour, errors (20 s)", func(s *lb.Sim) {
		s.Rate = 90
		for _, server := range s.Servers {
			server.Errors = 0.5
		}
		s.Run(20 * time.Second)
		for _, server := range s.Servers {
			server.Errors = 0
		}
		s.Rate = 70
	}},
	{"all are slow for 5 seconds", func(s *lb.Sim) {
		for _, server := range s.Servers {
			server.Work = time.Second
		}
		s.Run(5 * time.Second)
		for _, server := range s.Servers {
			server.Work = 100 * time.Millisecond
		}
	}},
}

func main() {
	fmt.Println("3 servers that can do 40 requests a second each, 70 requests a second.")
	fmt.Println("Requests without an answer in the 60 seconds after it happens:")
	fmt.Printf("\n%-30s %6s %6s %6s %6s\n", "", "v0", "v1", "v2", "v3")
	for _, event := range events {
		fmt.Printf("%-30s", event.name)
		for _, version := range []string{"v0", "v1", "v2", "v3"} {
			s := lb.NewSim(version, 70, 1)
			s.Run(10 * time.Second)
			s.Good, s.Failed = 0, 0
			start := s.Now
			event.happen(s)
			s.Run(start + 60*time.Second - s.Now)
			fmt.Printf(" %5.0f%%", 100*float64(s.Failed)/float64(s.Good+s.Failed))
		}
		fmt.Println()
	}
}
