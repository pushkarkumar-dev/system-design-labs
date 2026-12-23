package cdn

import (
	"fmt"
	"testing"
	"testing/synctest"
	"time"
)

// The same events for all three versions. "go test -v -run TestEvents ./pkg/cdn"
// prints the table.
func TestEvents(t *testing.T) {
	events := []struct {
		name string
		want [3]int
		run  func(site *website, n *Network) int
	}{
		{"100 visitors at once, no copy yet: questions to the origin", [3]int{100, 1, 1},
			func(site *website, n *Network) int {
				crowd(n.Cities[:1], 100, "/")
				return site.asked()
			}},
		{"the copy is 61 s old: seconds the next visitor waits", [3]int{1, 0, 0},
			func(site *website, n *Network) int {
				visit(n.Cities[0], "/")
				time.Sleep(60 * time.Second)
				return int(visit(n.Cities[0], "/").waited.Seconds())
			}},
		{"the same with 100 visitors: questions to the origin", [3]int{100, 1, 1},
			func(site *website, n *Network) int {
				visit(n.Cities[0], "/")
				time.Sleep(60 * time.Second)
				crowd(n.Cities[:1], 100, "/")
				synctest.Wait()
				return site.asked() - 1
			}},
		{"the origin is down for 5 minutes, 100 visitors: errors", [3]int{100, 0, 0},
			func(site *website, n *Network) int {
				visit(n.Cities[0], "/")
				site.set("", true)
				time.Sleep(5 * time.Minute)
				return count(crowd(n.Cities[:1], 100, "/"), failed)
			}},
		{"100 visitors in each of 10 cities: questions to the origin", [3]int{1000, 10, 1},
			func(site *website, n *Network) int {
				crowd(n.Cities, 100, "/")
				return site.asked()
			}},
		{"room for 500 pages, a robot reads 600, then a visitor: questions", [3]int{1, 1, 0},
			func(site *website, n *Network) int {
				site.cacheControl = "max-age=86400"
				visit(n.Cities[0], "/")
				for page := range 600 {
					visit(n.Cities[0], fmt.Sprint("/archive/", page))
				}
				before := site.asked()
				visit(n.Cities[0], "/")
				return site.asked() - before
			}},
	}

	for _, event := range events {
		var got [3]int
		for version := range 3 {
			t.Run(fmt.Sprintf("%s/v%d", event.name, version), func(t *testing.T) {
				bubble(t, func(t *testing.T) {
					site := newWebsite()
					got[version] = event.run(site, NewNetwork(version, 10, mega/2, site))
				})
				if got[version] != event.want[version] {
					t.Errorf("got %d, want %d", got[version], event.want[version])
				}
			})
		}
		t.Logf("%-68s %5d %5d %5d", event.name, got[0], got[1], got[2])
	}
}
