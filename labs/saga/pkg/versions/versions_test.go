package versions

import (
	"fmt"
	"math/rand/v2"
	"slices"
	"testing"

	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/shops"
)

const (
	done      = "done: stock 1, card 40, parcel 1"
	undone    = "undone: stock 0, card 0, parcel 0"
	forgotten = "crashed: stock 1, card 40, parcel 0" // paid, and nobody knows
	forFree   = "undone: stock 0, card 40, parcel 0"  // paid for nothing
	stuck     = "needs a person: stock 0, card 40, parcel 0"
	twice     = "done: stock 1, card 80, parcel 1" // paid two times
)

// Each story ends with what the coordinator says, and with what has really
// happened in the shops.
func TestEveryStoryInEveryVersion(t *testing.T) {
	ends := map[string][4]string{ // v0, v1, v2, v3
		"all three shops say yes":                                             {done, done, done, done},
		"the parcel shop says no":                                             {undone, undone, undone, undone},
		"the plug is pulled after the line about the card":                    {forgotten, done, done, done},
		"the plug is pulled between the card and its line":                    {forgotten, twice, done, done},
		"the plug is pulled on the way back, after the refund":                {"crashed: stock 1, card 0, parcel 0", undone, undone, undone},
		"the card is charged, but the answer gets lost":                       {forFree, forFree, undone, done},
		"the card service is away for one call":                               {undone, undone, undone, done},
		"the parcel shop says no, and the refund gets no answer":              {stuck, stuck, stuck, undone},
		"no refund for a long time, and later somebody sends the order again": {twice, undone, undone, undone},
		"the customer presses the button twice":                               {"done: stock 2, card 80, parcel 2", done, done, done},
	}
	if len(ends) != len(Stories) {
		t.Fatalf("%d stories, but %d ends", len(Stories), len(ends))
	}
	for _, story := range Stories {
		for i, version := range All {
			w := New(version)
			state := story.Play(w)
			got := fmt.Sprintf("%s: %s", state, w.Shops)
			if got != ends[story.Name][i] {
				t.Errorf("%s\n%s got  %s\n   want %s", story.Name, version, got, ends[story.Name][i])
			}
		}
	}
}

// After a no, nobody is asked for anything any more. A parcel for an order that is
// not paid would be a present.
func TestNobodyIsAskedAfterANo(t *testing.T) {
	for _, version := range All {
		w := New(version)
		w.Card.OnDo(shops.SaysNo)
		state := w.Order(Order1)
		if state != shops.Undone || slices.Contains(w.Moments, "before parcel") {
			t.Errorf("%s: %s after %q", version, state, w.Moments)
		}
	}
}

// Whatever goes wrong, and whenever the plug is pulled: in the end the customer
// has paid and gets the parcel, or nothing has happened at all.
func TestAllOrNothing(t *testing.T) {
	forward := []shops.Trouble{shops.Fine, shops.SaysNo, shops.Away, shops.LostAnswer}
	back := []shops.Trouble{shops.Fine, shops.Away, shops.LostAnswer}
	random := rand.New(rand.NewPCG(1, 2))
	for _, version := range []string{"v2", "v3"} {
		ends := map[string]int{}
		for range 2_000 {
			w := New(version)
			for _, shop := range w.All() {
				for range 3 {
					shop.OnDo(forward[random.IntN(len(forward))])
					shop.OnUndo(back[random.IntN(len(back))])
				}
			}
			w.PullAt = 1 + random.IntN(40)
			w.Order(Order1)
			for tries := 0; !finished(w); tries++ {
				if tries == 20 {
					t.Fatalf("%s: the order never ends: %s", version, w.Shops)
				}
				if random.IntN(3) == 0 {
					w.PullAt = len(w.Moments) + 1 + random.IntN(10)
				}
				w.Restart()
				if w.State(Order1.ID) == "" {
					w.Order(Order1) // the crash came before the first line
				}
			}
			end := fmt.Sprintf("%s: %s", w.State(Order1.ID), w.Shops)
			if end != done && end != undone {
				t.Fatalf("%s: %s after %q", version, end, w.Moments)
			}
			ends[end]++
		}
		if len(ends) != 2 {
			t.Errorf("%s: this test shows too little: %v", version, ends)
		}
		t.Logf("%s: %v", version, ends)
	}
}

func finished(w *World) bool {
	state := w.State(Order1.ID)
	return state == shops.Done || state == shops.Undone
}
