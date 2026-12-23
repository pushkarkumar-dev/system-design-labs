package dns_test

import (
	"fmt"
	"testing"
	"testing/synctest"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/dns-resolver/pkg/dns"
	"github.com/pushkar1005/system-design-labs/labs/dns-resolver/pkg/world"
)

// The tests run in a bubble of testing/synctest. Its clock jumps ahead when
// everybody waits, so five minutes in here take no time.

// address asks for a name, and returns the first address, or the code of the error.
func address(r *dns.Resolver, name string) string {
	a, _ := r.Resolve(dns.Question{Name: name, Type: dns.A})
	if len(a.Records) == 0 {
		return fmt.Sprint("code ", a.Code)
	}
	return a.Records[len(a.Records)-1].String()
}

// The same events for all three versions. "go test -v -run TestEvents ./pkg/dns"
// prints the table.
func TestEvents(t *testing.T) {
	const www, mail = "www.example.com.", "mail.example.com."
	cost := func(w *world.World, r *dns.Resolver, name string) int {
		before := w.Asked()
		address(r, name)
		return w.Asked() - before
	}
	events := []struct {
		name string
		want [3]int
		run  func(w *world.World, r *dns.Resolver) int
	}{
		{"www.example.com, the first time: questions", [3]int{3, 3, 3},
			func(w *world.World, r *dns.Resolver) int { return cost(w, r, www) }},
		{"the same name again: questions", [3]int{3, 0, 0},
			func(w *world.World, r *dns.Resolver) int { address(r, www); return cost(w, r, www) }},
		{"mail.example.com after that: questions", [3]int{3, 3, 1},
			func(w *world.World, r *dns.Resolver) int { address(r, www); return cost(w, r, mail) }},
		{"www again after 5 minutes: questions", [3]int{3, 3, 1},
			func(w *world.World, r *dns.Resolver) int {
				address(r, www)
				time.Sleep(5 * time.Minute)
				return cost(w, r, www)
			}},
		{"a name that does not exist, 10 times: questions", [3]int{30, 30, 3},
			func(w *world.World, r *dns.Resolver) (n int) {
				for range 10 {
					n += cost(w, r, "wwww.example.com.")
				}
				return n
			}},
		{"an alias into another zone: questions", [3]int{9, 9, 7},
			func(w *world.World, r *dns.Resolver) int { return cost(w, r, "www.shop.test.") }},
		{"the root is down, www is known: names found (www, mail)", [3]int{0, 1, 2},
			func(w *world.World, r *dns.Resolver) (n int) {
				address(r, www)
				w.SetDown("198.51.100.1", true)
				for _, name := range []string{www, mail} {
					if address(r, name) != "code 2" {
						n++
					}
				}
				return n
			}},
		{"www moves to a new address: seconds until we notice", [3]int{0, 300, 300},
			func(w *world.World, r *dns.Resolver) (seconds int) {
				address(r, www)
				w.Move(www, "192.0.2.99")
				for address(r, www) != "192.0.2.99" {
					time.Sleep(time.Second)
					seconds++
				}
				return seconds
			}},
	}
	for _, event := range events {
		var got [3]int
		for version := range 3 {
			t.Run(fmt.Sprintf("%s/v%d", event.name, version), func(t *testing.T) {
				synctest.Test(t, func(t *testing.T) {
					w := world.New()
					got[version] = event.run(w, dns.New(version, w.Network, world.Root))
				})
				if got[version] != event.want[version] {
					t.Errorf("got %d, want %d", got[version], event.want[version])
				}
			})
		}
		t.Logf("%-56s %4d %4d %4d", event.name, got[0], got[1], got[2])
	}
}
