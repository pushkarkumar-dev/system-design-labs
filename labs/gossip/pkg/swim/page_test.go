package swim

import (
	"encoding/json"
	"fmt"
	"os"
	"slices"
	"strings"
	"testing"
	"time"
)

// The page of this lab plays the same protocol in JavaScript, with the same random
// numbers. testdata/page.json says what happens there. Here the Go code plays the
// same runs: every list, every message and every byte has to be the same.
func TestThePageDoesTheSame(t *testing.T) {
	var page struct {
		Scripts map[string][][2]any
		Plays   []struct {
			Name                        string
			Version, Size, Seed, Travel int
			States                      []string
			Sent, Bytes, Longest        int
		}
	}
	data, err := os.ReadFile("testdata/page.json")
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(data, &page); err != nil {
		t.Fatal(err)
	}
	for _, play := range page.Plays {
		name := fmt.Sprintf("%s v%d, %d nodes, seed %d", play.Name, play.Version, play.Size, play.Seed)
		s := NewSim(versions[play.Version], play.Size, uint64(play.Seed))
		s.Travel = time.Duration(play.Travel) * time.Millisecond
		s.Weigh = true
		var states []string
		for _, step := range page.Scripts[play.Name] {
			what, arg := step[0].(string), int(step[1].(float64))
			do(s, what, arg)
			if what == "run" {
				states = append(states, state(s))
			}
		}
		if !slices.Equal(states, play.States) {
			for i := range states {
				if states[i] != play.States[i] {
					t.Errorf("%s: other lists after part %d\nGo   %s\npage %s", name, i+1, states[i], play.States[i])
					break
				}
			}
		}
		if s.Sent != play.Sent || s.Bytes != play.Bytes || s.Longest != play.Longest {
			t.Errorf("%s: %d messages with %d bytes, the longest %d. On the page %d, %d, %d",
				name, s.Sent, s.Bytes, s.Longest, play.Sent, play.Bytes, play.Longest)
		}
	}
	if len(page.Plays) < 40 {
		t.Errorf("only %d runs", len(page.Plays))
	}
}

func do(s *Sim, what string, arg int) {
	switch what {
	case "run":
		s.Run(time.Duration(arg) * time.Millisecond)
	case "add":
		s.Add()
	case "crash":
		s.Crash(s.order[arg])
	case "restart":
		s.Restart(s.order[arg])
	case "pause":
		s.Pause(s.order[arg])
	case "resume":
		s.Resume(s.order[arg])
	case "halves":
		left := s.Addrs()[:arg]
		s.Reach = func(from, to string) bool {
			return slices.Contains(left, from) == slices.Contains(left, to)
		}
	case "whole":
		s.Reach = nil
	case "line":
		a, b := s.order[0], s.order[arg]
		s.Reach = func(from, to string) bool {
			return !(from == a && to == b || from == b && to == a)
		}
	case "loss":
		s.Loss = float64(arg) / 100
	default:
		panic("no such action: " + what)
	}
}

// state writes down all lists. "a0 s1" would be: alive with number 0, suspect with
// number 1.
func state(s *Sim) string {
	var lists []string
	for _, who := range s.order {
		var list strings.Builder
		for _, about := range s.order {
			if m, known := s.Says(who, about); known {
				fmt.Fprintf(&list, "%c%d", "asd"[m.Status], m.Incarnation)
			} else {
				list.WriteString("?")
			}
		}
		lists = append(lists, list.String())
	}
	return strings.Join(lists, " ")
}
