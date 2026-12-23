package v3_test

import (
	"fmt"
	"net/url"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/trouble"
	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/v3"
)

// Time is not real in a bubble: it jumps to the next moment when something
// happens. The tests use the real times of the gateway, and take none.
func inABubble(t *testing.T, try func(w *trouble.World)) {
	synctest.Test(t, func(t *testing.T) {
		w := trouble.New(v3.New(), time.Hour)
		w.Settle = synctest.Wait
		defer w.Stop()
		try(w)
	})
}

func say(w *trouble.World, p *trouble.Phone, from, to int) {
	for i := from; i <= to; i++ {
		p.Say(fmt.Sprint(i))
	}
	w.Settle()
}

func TestTheNumbersComeInOrder(t *testing.T) {
	inABubble(t, func(w *trouble.World) {
		var phones []*trouble.Phone
		for i := range 8 {
			p, _ := w.Phone(fmt.Sprint("phone ", i))
			phones = append(phones, p)
		}
		for range 100 {
			for _, p := range phones {
				p.Say("all at once")
			}
			w.Settle()
		}
		for _, p := range phones {
			var last uint64
			for _, e := range p.Heard() {
				if e.Event.Event != "message" {
					continue
				}
				if e.Number != last+1 {
					t.Fatalf("%s hears %d after %d", p.User, e.Number, last)
				}
				last = e.Number
			}
			if last != 800 {
				t.Errorf("%s heard %d of 800", p.User, last)
			}
		}
	})
}

func TestOnlyTheLastHundredAreKept(t *testing.T) {
	inABubble(t, func(w *trouble.World) {
		ann, _ := w.Phone("ann")
		bob, _ := w.Phone("bob")
		say(w, ann, 1, 10)
		bob.Cut()
		say(w, ann, 11, 150)
		bob, _ = w.Back(bob)
		texts := bob.Texts()
		if len(texts) != 100 || texts[0] != "51" || texts[99] != "150" {
			t.Errorf("bob had 10 and got %d: %v", len(texts), texts)
		}
	})
}

func TestSomebodyNewGetsNothingOld(t *testing.T) {
	inABubble(t, func(w *trouble.World) {
		ann, _ := w.Phone("ann")
		say(w, ann, 1, 5)
		bob, _ := w.Phone("bob")
		if len(bob.Texts()) != 0 {
			t.Errorf("bob got %v", bob.Texts())
		}

		// He has heard nothing yet, but he knows where the room was.
		bob.Cut()
		say(w, ann, 6, 7)
		bob, _ = w.Back(bob)
		if got := strings.Join(bob.Texts(), " "); got != "6 7" {
			t.Errorf("bob came back and got %q", got)
		}
	})
}

func TestTheOldLineIsClosed(t *testing.T) {
	inABubble(t, func(w *trouble.World) {
		ann, _ := w.Phone("ann")
		old, _ := w.Phone("bob")
		heard := len(ann.Heard())
		bob, _ := w.Back(old)
		if !old.Over() {
			t.Error("the old line of bob is still open")
		}
		if len(ann.Heard()) != heard {
			t.Errorf("ann heard about it: %v", ann.Heard()[heard:])
		}
		if bob.Here() != "ann bob" {
			t.Errorf("the room is %s", bob.Here())
		}
	})
}

// The token that a phone gets at the door is too old after five minutes. Every
// ping brings a new one.
func TestAfterAnHourTheTokenIsStillGood(t *testing.T) {
	inABubble(t, func(w *trouble.World) {
		ann, _ := w.Phone("ann")
		time.Sleep(time.Hour)
		ann.Cut()
		time.Sleep(4 * time.Minute)
		if _, err := w.Back(ann); err != nil {
			t.Error(err)
		}
	})
}

func TestTokensThatAreNotGood(t *testing.T) {
	inABubble(t, func(w *trouble.World) {
		ann, _ := w.Phone("ann")
		token, _ := ann.Token()
		text, signature, _ := strings.Cut(token, ".")

		other := trouble.New(v3.New(), time.Hour)
		other.Settle = synctest.Wait
		defer other.Stop()
		stranger, _ := other.Phone("ann")
		foreign, _ := stranger.Token()

		// eyJ is how every token starts: {" in base64.
		for name, bad := range map[string]string{
			"changed":             strings.Replace(text, "eyJ", "eyK", 1) + "." + signature,
			"without a signature": text,
			"with an empty one":   text + ".",
			"of another gateway":  foreign,
			"something else":      "tea",
			"two tokens in one":   text + "." + signature + "." + signature,
		} {
			_, err := w.Dial("eve", url.Values{"token": {bad}})
			if err == nil || err.Error() != "the gateway says 401 Unauthorized" {
				t.Errorf("a token that is %s: %v", name, err)
			}
		}

		ann.Cut()
		time.Sleep(v3.TokenLife)
		if _, err := w.Back(ann); err == nil {
			t.Error("a token was good for longer than it says")
		}
	})
}

// The last one leaves and comes back: the room has to be there still. When no
// token for it can be good any more, it goes.
func TestAnEmptyRoomStaysForAWhile(t *testing.T) {
	inABubble(t, func(w *trouble.World) {
		ann, _ := w.Phone("ann")
		say(w, ann, 1, 41)
		ann.Cut()
		time.Sleep(v3.TokenLife - time.Minute)

		bob, _ := w.Phone("bob")
		say(w, bob, 42, 43)
		ann, err := w.Back(ann)
		if err != nil {
			t.Fatal(err)
		}
		if got := strings.Join(ann.Texts(), " "); got != "42 43" {
			t.Errorf("ann had 41 and got %q", got)
		}

		ann.Cut()
		bob.Cut()
		time.Sleep(v3.KeepEmpty + time.Second)
		cat, _ := w.Phone("cat")
		if _, seen := cat.Token(); seen != 0 {
			t.Errorf("a new room starts at %d", seen)
		}
	})
}

// A phone stays and says nothing: the room must not go while it is there.
func TestARoomWithSomebodyInItStays(t *testing.T) {
	inABubble(t, func(w *trouble.World) {
		ann, _ := w.Phone("ann")
		bob, _ := w.Phone("bob")
		say(w, ann, 1, 3)
		ann.Cut()
		time.Sleep(time.Hour)
		say(w, bob, 4, 4)
		if _, seen := bob.Token(); seen != 4 {
			t.Errorf("bob is at %d", seen)
		}
		cat, _ := w.Phone("cat")
		if cat.Here() != "bob cat" {
			t.Errorf("the room is %s", cat.Here())
		}
	})
}
