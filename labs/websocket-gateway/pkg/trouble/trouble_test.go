package trouble

import (
	"fmt"
	"testing"
	"testing/synctest"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/v2"
)

// In a synctest bubble time is not real: it jumps to the next moment when
// something happens. So an hour takes no time, and every run is the same.
func inABubble(t *testing.T, v Version, try func(w *World) string) string {
	var result string
	synctest.Test(t, func(t *testing.T) {
		w := New(v.New(v2.PingEvery, v2.PongWait), time.Hour)
		w.Settle = synctest.Wait
		result = try(w)
		w.Stop()
	})
	return result
}

// Every event against every version. This is the table on the page.
func TestEventsAndVersions(t *testing.T) {
	want := [][]string{
		{ // a tunnel
			"ann hears 1, bob 1, dan 0",
			"ann hears 2, bob 2, dan 2",
			"ann hears 2, bob 2, dan 2",
			"ann hears 2, bob 2, dan 2",
		},
		{ // a long tunnel
			"dan hears 0 of 300 meanwhile. cat hears 301 of 301",
			"dan hears 300 of 300 meanwhile. cat hears 258 of 301",
			"dan hears 300 of 300 meanwhile. cat hears 258 of 301",
			"dan hears 300 of 300 meanwhile. cat hears 258 of 301, sees 301 after 257, comes back and gets the other 44",
		},
		{ // an empty battery
			"after 1h0m0s the room is still: ann bob cat dan",
			"after 1h0m0s the room is still: ann bob cat dan",
			"cat left after 40s",
			"cat left after 40s",
		},
		{ // a new line
			"the room stands still",
			"cat gets 0 of 5, the room is: ann bob cat dan cat",
			"cat gets 0 of 5, the room is: ann bob cat dan cat, then cat hears that cat left",
			"cat gets 5 of 5, the room is: ann bob cat dan",
		},
	}
	for i, event := range Events {
		for j, version := range Versions {
			t.Run(fmt.Sprintf("%s/%s", version.Name, event.Name), func(t *testing.T) {
				got := inABubble(t, version, event.Try)
				if got != want[i][j] {
					t.Errorf("\ngot  %s\nwant %s", got, want[i][j])
				}
			})
		}
	}
}

// Many phones come, talk and go at the same time. It is here for the race
// detector (go test -race), and for a room that must be right in the end.
func TestALotAtOnce(t *testing.T) {
	for _, v := range Versions {
		got := inABubble(t, v, func(w *World) string {
			ann, _ := w.Phone("ann")
			for round := range 5 {
				var guests []*Phone
				for i := range 10 {
					p, _ := w.Phone(fmt.Sprintf("guest %d", i))
					guests = append(guests, p)
				}
				for _, p := range guests {
					p.Say("hello")
				}
				if round%2 == 0 {
					w.Settle()
				}
				for _, p := range guests {
					p.Cut()
				}
				w.Settle()
			}
			return ann.Here()
		})
		if got != "ann" {
			t.Errorf("%s: everybody else is gone, but the room is %s", v.Name, got)
		}
	}
}
