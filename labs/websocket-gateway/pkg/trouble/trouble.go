package trouble

import (
	"fmt"
	"net/http"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/v0"
	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/v1"
	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/v2"
	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/v3"
)

// Version is one position of the switch.
type Version struct {
	Name string
	New  func(pingEvery, pongWait time.Duration) http.Handler
}

var Versions = []Version{
	{"v0", func(_, _ time.Duration) http.Handler { return &v0.Gateway{} }},
	{"v1", func(_, _ time.Duration) http.Handler { return &v1.Gateway{} }},
	{"v2", func(every, wait time.Duration) http.Handler { return &v2.Gateway{PingEvery: every, PongWait: wait} }},
	{"v3", func(every, wait time.Duration) http.Handler {
		g := v3.New()
		g.PingEvery, g.PongWait = every, wait
		return g
	}},
}

// Event is something that goes wrong. It says what came of it.
type Event struct {
	Name string
	Try  func(w *World) string
}

var Events = []Event{
	{"cat is in a tunnel, ann says two things", Tunnel},
	{"cat is in a tunnel for 300 messages, then ann says one more", LongTunnel},
	{"cat's battery is empty", EmptyBattery},
	{"cat loses its line, misses five messages, and is back on a new line", NewLine},
}

// four lets ann, bob, cat and dan into the room, in this order.
func four(w *World) (ann, bob, cat, dan *Phone) {
	var phones [4]*Phone
	for i, user := range []string{"ann", "bob", "cat", "dan"} {
		phones[i], _ = w.Phone(user)
	}
	return phones[0], phones[1], phones[2], phones[3]
}

func Tunnel(w *World) string {
	ann, bob, cat, dan := four(w)
	cat.Tunnel()
	ann.Say("tea?")
	ann.Say("anybody?")
	w.Settle()
	return fmt.Sprintf("ann hears %d, bob %d, dan %d", len(ann.Texts()), len(bob.Texts()), len(dan.Texts()))
}

func LongTunnel(w *World) string {
	ann, _, cat, dan := four(w)
	cat.Tunnel()
	ann.Say("1")
	w.Settle()
	for i := 2; i <= 300; i++ {
		ann.Say(fmt.Sprint(i))
		if i%100 == 0 {
			w.Settle() // on a busy computer 300 at once are too quick for dan too
		}
	}
	meanwhile := len(dan.Texts())

	cat.Light()
	w.Settle()
	ann.Say("301")
	w.Settle()
	result := fmt.Sprintf("dan hears %d of 300 meanwhile. cat hears %d of 301", meanwhile, len(cat.Texts()))

	token, seen := cat.Token()
	last := cat.Heard()[len(cat.Heard())-1].Number
	if token == "" || last == seen {
		return result
	}
	again, _ := w.Back(cat)
	return result + fmt.Sprintf(", sees %d after %d, comes back and gets the other %d", last, seen, len(again.Texts()))
}

func EmptyBattery(w *World) string {
	ann, _, cat, _ := four(w)
	cat.Tunnel() // the gateway cannot tell the difference
	begin := time.Now()
	time.Sleep(w.Long)
	w.Settle()
	for _, e := range ann.Heard() {
		if e.Event.Event == "left" {
			return fmt.Sprintf("%s left after %v", e.User, e.At.Sub(begin).Round(100*time.Millisecond))
		}
	}
	return fmt.Sprintf("after %v the room is still: %s", w.Long, ann.Here())
}

func NewLine(w *World) string {
	ann, _, cat, dan := four(w)
	cat.Tunnel()
	for i := 1; i <= 5; i++ {
		ann.Say(fmt.Sprint(i))
	}
	w.Settle()
	if len(dan.Texts()) < 5 {
		return "the room stands still"
	}
	cat, _ = w.Back(cat)
	result := fmt.Sprintf("cat gets %d of 5, the room is: %s", len(cat.Texts()), cat.Here())

	time.Sleep(w.Long)
	w.Settle()
	for _, e := range cat.Heard() {
		if e.Event.Event == "left" {
			result += fmt.Sprintf(", then cat hears that %s left", e.User)
		}
	}
	return result
}
