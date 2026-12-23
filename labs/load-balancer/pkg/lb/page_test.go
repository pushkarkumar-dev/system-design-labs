package lb_test

import (
	"encoding/json"
	"math"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/load-balancer/pkg/lb"
)

// The page of this lab has a small copy of the balancer in JavaScript. These are
// the cases that it has played, and the real code has to see the same.
// node tools/labs_check.mjs load-balancer --write makes the file again.
func TestThePageDoesWhatTheCodeDoes(t *testing.T) {
	raw, err := os.ReadFile("testdata/page.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []struct {
		Name    string
		Version int
		Trouble [][]any // at second, what, server (-1: all), value
		Seen    [][]any // once a second
	}
	if err := json.Unmarshal(raw, &cases); err != nil {
		t.Fatal(err)
	}
	if len(cases) == 0 {
		t.Fatal("no cases")
	}
	for _, c := range cases {
		version := []string{"v0", "v1", "v2", "v3"}[c.Version]
		s := lb.NewSim(version, 0, 1)
		rate := 70
		for step := 1; step <= len(c.Seen)*200; step++ {
			for _, event := range c.Trouble {
				if int(event[0].(float64))*200 != step-1 {
					continue
				}
				what, which := event[1].(string), int(event[2].(float64))
				value := 0.0
				if len(event) > 3 {
					value = event[3].(float64)
				}
				if what == "rate" {
					rate = int(value)
					continue
				}
				for i, server := range s.Servers {
					if which >= 0 && i != which {
						continue
					}
					switch what {
					case "work":
						server.Work = time.Duration(value) * time.Millisecond
					case "errors":
						server.Errors = value
					case "crash":
						s.Crash(server)
					case "start":
						s.Start(server)
					}
				}
			}
			s.Step(step*rate%200 < rate)
			if step%200 != 0 {
				continue
			}
			want := c.Seen[step/200-1]
			got := []any{s.Good, s.Failed, s.Second}
			var out strings.Builder
			for _, server := range s.Servers {
				got = append(got, server.Got)
			}
			for _, server := range s.Servers {
				got = append(got, server.Inside())
				out.WriteByte("ox"[map[bool]int{false: 0, true: 1}[server.Out]])
			}
			coins := 0.0
			if breaker, ok := s.Balancer.(*lb.Breaker); ok {
				coins = math.Round(breaker.Coins() * 100)
			}
			got = append(got, out.String(), coins)
			a, _ := json.Marshal(got)
			b, _ := json.Marshal(want)
			if string(a) != string(b) {
				t.Fatalf("%s, %s, second %d: the code sees %s, the page %s", version, c.Name, step/200, a, b)
			}
		}
	}
}
