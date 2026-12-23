package cicd_test

import (
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"os"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/cicd-engine/pkg/cicd"
)

// The page of this lab has a small engine of its own, in the browser. It wrote
// down in tests/page.json what it does with a row of pushes. Here the real
// engine gets the same pushes, with real commands, and has to do the same.

type pagePush struct {
	Kind, Step string
	N          int
	Release    []string // the order in which the steps that run are done
	Started    []int    // how many had started before each of them was done
	Status     map[string]string
}

// hands runs every command at once, and gives the result to the engine only
// when the test lets it go. So the steps end in the order of the page.
type hands struct {
	mu      sync.Mutex
	gate    map[string]chan struct{}
	started []string
}

func (h *hands) door(step string) chan struct{} {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.gate[step] == nil {
		h.gate[step] = make(chan struct{})
	}
	return h.gate[step]
}

func (h *hands) count() int {
	h.mu.Lock()
	defer h.mu.Unlock()
	return len(h.started)
}

func (h *hands) exec(ctx context.Context, step cicd.Step, needs map[string]string) cicd.Result {
	result := cicd.Shell(ctx, step, needs)
	door := h.door(step.Name)
	h.mu.Lock()
	h.started = append(h.started, step.Name)
	h.mu.Unlock()
	select {
	case <-door:
	case <-ctx.Done():
		select {
		case <-door: // it was let go before the others were stopped
		default:
			return cicd.Result{Step: step.Name, Status: cicd.Cancelled}
		}
	}
	return result
}

// change does to the files what the push of the page does.
func change(p *cicd.Pipeline, kind, step string, n int) {
	at := map[string]string{"comment": "utils", "round": "utils", "check": "checkout", "env": "styles", "wrong": "prices", "page": "web", "fn": step}[kind]
	file := map[string]string{"styles": "shop.css", "icons": "bread.svg", "web": "index.html"}[at]
	if file == "" {
		file = at + ".sh"
	}
	for i := range p.Steps {
		s := &p.Steps[i]
		if s.Name != at {
			continue
		}
		s.Files = maps.Clone(s.Files)
		add := func(line string) { s.Files[file] += line + "\n" }
		switch kind {
		case "page":
			add(fmt.Sprintf("<p>%d</p>", n))
		case "comment":
			add(fmt.Sprintf("# note %d", n))
		case "fn":
			add(fmt.Sprintf("f%d() { :; }", n))
		case "round":
			s.Files[file] = strings.Replace(s.Files[file], "$1 * 107 / 100", "($1 * 107 + 99) / 100", 1)
			add(fmt.Sprintf("r%d() { :; }", n))
		case "wrong":
			s.Files[file] = strings.Replace(s.Files[file], "echo 250", "echo 25", 1)
			add(fmt.Sprintf("w%d() { :; }", n))
		case "env":
			s.Env = map[string]string{"THEME": fmt.Sprintf("dark%d", n)}
		case "check":
			s.Command += fmt.Sprintf(` && expect "$(bill fay 0)" 0 # %d`, n)
		}
	}
}

func TestTheEngineDoesWhatThePageShows(t *testing.T) {
	data, err := os.ReadFile("../../tests/page.json")
	if err != nil {
		t.Fatal(err)
	}
	var page struct {
		Cases []struct {
			Version, Workers int
			Pushes           []pagePush
		}
	}
	if err := json.Unmarshal(data, &page); err != nil {
		t.Fatal(err)
	}
	if len(page.Cases) == 0 {
		t.Fatal("no cases")
	}
	for _, c := range page.Cases {
		t.Run(fmt.Sprintf("v%d with %d workers", c.Version, c.Workers), func(t *testing.T) {
			t.Parallel()
			now := &hands{}
			exec := func(ctx context.Context, step cicd.Step, needs map[string]string) cicd.Result {
				return now.exec(ctx, step, needs)
			}
			engine := []cicd.Engine{cicd.NewSequential(exec), cicd.NewParallel(exec, c.Workers), cicd.NewCached(exec, c.Workers)}[c.Version]
			green := shop(t)
			for _, push := range c.Pushes {
				next := green
				next.Steps = slices.Clone(green.Steps)
				change(&next, push.Kind, push.Step, push.N)
				now = &hands{gate: map[string]chan struct{}{}}
				done := make(chan cicd.Report, 1)
				go func() {
					report, err := engine.Run(context.Background(), next)
					if err != nil {
						t.Error(err)
					}
					done <- report
				}()
				for i, step := range push.Release {
					for wait := 0; now.count() < push.Started[i]; wait++ {
						if wait > 1000 {
							t.Fatalf("%s: %v started, the page has %d", push.Kind, now.started, push.Started[i])
						}
						time.Sleep(5 * time.Millisecond)
					}
					// time for results from the cache, which nobody holds back
					time.Sleep(20 * time.Millisecond)
					close(now.door(step))
				}
				var report cicd.Report
				select {
				case report = <-done:
				case <-time.After(10 * time.Second):
					t.Fatalf("%s: no end, %v started", push.Kind, now.started)
				}
				for _, result := range report.Steps {
					got := map[cicd.Status]string{cicd.Passed: "ran", cicd.Failed: "failed", cicd.Cancelled: "cancelled", cicd.Skipped: "skipped"}[result.Status]
					if result.Cached {
						got = "cached"
					}
					if got != push.Status[result.Step] {
						t.Errorf("push %d, %s: %s is %s, the page says %s %s", push.N, push.Kind, result.Step, got, push.Status[result.Step], result.Log)
					}
				}
				if report.Status == cicd.Passed {
					green = next
				}
			}
		})
	}
}
