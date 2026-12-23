package discovery

import (
	"encoding/json"
	"fmt"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"
)

// The lab's page runs the same rules in JavaScript. testdata/page.json holds
// what it did in some runs. This test lets the Go code play them again.
func TestThePageDoesWhatTheCodeDoes(t *testing.T) {
	text, err := os.ReadFile("testdata/page.json")
	if err != nil {
		t.Fatal(err)
	}
	var page struct {
		Scripts map[string][][]any
		Plays   []struct {
			Name    string
			Version int
			States  []string
		}
	}
	if err := json.Unmarshal(text, &page); err != nil {
		t.Fatal(err)
	}
	if len(page.Plays) != 4*len(page.Scripts) {
		t.Fatalf("%d runs for %d scripts", len(page.Plays), len(page.Scripts))
	}
	for _, play := range page.Plays {
		version := fmt.Sprintf("v%d", play.Version)
		states := replay(version, page.Scripts[play.Name])
		if len(states) != len(play.States) {
			t.Fatalf("%s %s: %d states, the page has %d", play.Name, version, len(states), len(play.States))
		}
		for i, state := range states {
			if state != play.States[i] {
				t.Errorf("%s %s, state %d\n code: %s\n page: %s", play.Name, version, i, state, play.States[i])
				break
			}
		}
	}
}

func replay(version string, script [][]any) []string {
	s := NewSim(version)
	states := []string{}
	for _, step := range script {
		what := step[0].(string)
		n := 0
		if len(step) > 1 {
			n = int(step[1].(float64))
		}
		switch what {
		case "run":
			s.Run(time.Duration(n) * time.Millisecond)
			states = append(states, state(s))
		case "beat":
			if version != "v0" { // in v0 a server registers only once
				s.RunToBeatOf(s.Server(n))
			}
		case "crash":
			s.Crash(s.Server(n))
		case "stop":
			s.Stop(s.Server(n))
		case "start":
			s.Start(s.Server(n), "10.0.0."+step[2].(string)+":8080")
		case "mute", "unmute":
			s.Server(n).Mute = what == "mute"
		case "down", "up":
			s.Down = what == "down"
		case "restart":
			s.RestartRegistry()
		case "add":
			s.Add()
		default:
			panic("unknown step " + what)
		}
	}
	return states
}

// state is written like in check.mjs: the registry, the caller, the requests.
func state(s *Sim) string {
	var card []Instance
	switch caller := s.caller.(type) {
	case *PollingCaller:
		card = caller.list
	case *WatchingCaller:
		card = caller.list
	}
	return fmt.Sprintf("%s | %s | %d %d",
		lines(s.registry.Lookup(simService)), lines(card), s.Good, s.Failed)
}

// lines writes "2@22" for pay-2 at 10.0.0.22.
func lines(list []Instance) string {
	words := []string{}
	for _, inst := range list {
		id, _ := strconv.Atoi(strings.TrimPrefix(inst.ID, "pay-"))
		addr := strings.TrimSuffix(strings.TrimPrefix(inst.Addr, "10.0.0."), ":8080")
		words = append(words, fmt.Sprintf("%d@%s", id, addr))
	}
	return strings.Join(words, " ")
}
