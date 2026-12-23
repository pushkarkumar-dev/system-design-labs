// Plays the same accidents with all four versions. The clock is turned by hand, so
// this takes a moment instead of hours.
//
//	go run ./cmd/demo
package main

import (
	"fmt"
	"slices"
	"time"

	"dev.pushkar/gossip/pkg/swim"
)

const (
	size = 8
	runs = 20
)

var versions = []string{"v0", "v1", "v2", "v3"}

var accidents = []struct {
	name string
	do   func(s *swim.Sim, node string)
}{
	{"a node crashes", func(s *swim.Sim, node string) {
		s.Crash(node)
	}},
	{"it starts again after 20 s, with an empty memory", func(s *swim.Sim, node string) {
		s.Crash(node)
		s.Run(20 * time.Second)
		s.Restart(node)
	}},
	{"a node stops for 3 s and goes on", func(s *swim.Sim, node string) {
		s.Pause(node)
		s.Run(3 * time.Second)
		s.Resume(node)
	}},
	{"a node stops for 2 minutes and goes on", func(s *swim.Sim, node string) {
		s.Pause(node)
		s.Run(2 * time.Minute)
		s.Resume(node)
	}},
	{"the network is in two halves for 20 s", func(s *swim.Sim, _ string) {
		left := s.Addrs()[:size/2]
		s.Reach = func(from, to string) bool {
			return slices.Contains(left, from) == slices.Contains(left, to)
		}
		s.Run(20 * time.Second)
		s.Reach = nil
	}},
	{"the line between two nodes breaks for ever", func(s *swim.Sim, node string) {
		other := s.Addrs()[0]
		s.Reach = func(from, to string) bool {
			return !(from == node && to == other || from == other && to == node)
		}
	}},
}

func main() {
	fmt.Printf("%d nodes, and every one has its own list. How long after an accident are\n", size)
	fmt.Printf("all lists right? Mean of %d runs.\n\n%-50s", runs, "")
	for _, v := range versions {
		fmt.Printf("%10s", v)
	}
	fmt.Println()
	for _, accident := range accidents {
		fmt.Printf("%-50s", accident.name)
		for _, v := range versions {
			fmt.Printf("%10s", afterwards(v, accident.do))
		}
		fmt.Println()
	}

	fmt.Println()
	for _, nodes := range []int{size, 50} {
		fmt.Printf("%-50s", fmt.Sprintf("nothing happens: bytes per second, 1 of %d nodes", nodes))
		for _, v := range versions {
			fmt.Printf("%10d", bytesPerSecond(v, nodes))
		}
		fmt.Println()
	}
}

func start(version string, nodes int, seed uint64) *swim.Sim {
	s := swim.NewSim(version, nodes, seed)
	s.RunUntil(time.Minute, s.AllRight)
	s.Run(10 * time.Second)
	return s
}

// afterwards lets an accident happen, and two more minutes pass.
func afterwards(version string, accident func(s *swim.Sim, node string)) string {
	var sum time.Duration
	for seed := range uint64(runs) {
		s := start(version, size, seed)
		accident(s, s.Addrs()[3])
		began, wrong := s.Now, s.Now // when a list was wrong for the last time
		s.RunUntil(2*time.Minute, func() bool {
			if !s.AllRight() {
				wrong = s.Now
			}
			return false
		})
		if s.Now.Sub(wrong) < time.Second {
			return "never"
		}
		sum += wrong.Sub(began)
	}
	if sum == 0 {
		return "at once"
	}
	return fmt.Sprintf("%.1f s", (sum / runs).Seconds())
}

func bytesPerSecond(version string, nodes int) int {
	s := start(version, nodes, 1)
	s.Weigh = true
	s.Run(10 * time.Second)
	return s.Bytes / 10 / nodes
}
