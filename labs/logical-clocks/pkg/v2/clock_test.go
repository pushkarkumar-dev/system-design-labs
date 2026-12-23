package v2

import (
	"slices"
	"testing"
)

func TestReceiveTakesTheLargerNumberForEveryMachine(t *testing.T) {
	ana, ben := New("ana"), New("ben")
	ana.Event()
	ana.Event()
	ben.Event()
	ben.Event()
	ben.Event()
	if got := ben.Receive(ana.Event()).String(); got != "{ana:3 ben:4}" {
		t.Errorf("Ben has %s, want {ana:3 ben:4}", got)
	}
	// an old message does not turn anything back
	if got := ben.Receive(Stamp{"ana", map[string]int{"ana": 1}}).String(); got != "{ana:3 ben:5}" {
		t.Errorf("Ben has %s, want {ana:3 ben:5}", got)
	}
}

func TestWhatTwoStampsSay(t *testing.T) {
	stamp := func(numbers ...int) Stamp {
		seen := map[string]int{}
		for i, n := range numbers {
			seen[string(rune('a'+i))] = n
		}
		return Stamp{"a", seen}
	}
	for _, c := range []struct {
		a, b             Stamp
		before, together bool
	}{
		{stamp(1), stamp(2), true, false},
		{stamp(2), stamp(1), false, false},
		{stamp(1, 1), stamp(1, 2), true, false},
		{stamp(2, 1), stamp(1, 2), false, true},
		{stamp(1), stamp(0, 1), false, true},
		{stamp(1), stamp(1, 0), false, false}, // the same: a 0 says nothing
		{stamp(1, 2), stamp(1, 2), false, false},
	} {
		if c.a.Before(c.b) != c.before || c.a.AtTheSameTime(c.b) != c.together {
			t.Errorf("%v and %v: before %v, at the same time %v", c.a, c.b, c.a.Before(c.b), c.a.AtTheSameTime(c.b))
		}
	}
}

func TestAStampDoesNotChangeLater(t *testing.T) {
	ana := New("ana")
	first := ana.Event()
	ana.Event()
	if first.String() != "{ana:1}" {
		t.Errorf("the first stamp is %v now", first)
	}
}

// An effect, its cause, and something that nobody of the two knew about. They
// come in all six orders. When the third one was compared by the time of day,
// three of the six put the effect first.
func TestTheSortIsRightForEveryOrder(t *testing.T) {
	ana, ben, cem := New("ana"), New("ben"), New("cem")
	cause := ana.Event()
	effect := ben.Receive(cause)
	other := cem.Event()

	events := []Stamp{cause, effect, other}
	for _, order := range [][]int{{0, 1, 2}, {0, 2, 1}, {1, 0, 2}, {1, 2, 0}, {2, 0, 1}, {2, 1, 0}} {
		var log []Stamp
		for _, i := range order {
			log = append(log, events[i])
		}
		slices.SortFunc(log, Stamp.Compare)
		var names []string
		for _, s := range log {
			names = append(names, s.Name)
		}
		if !slices.Equal(names, []string{"ana", "cem", "ben"}) {
			t.Errorf("the order %v is sorted to %v", order, names)
		}
	}
}

func TestAHundredMachines(t *testing.T) {
	ana := New("ana")
	for i := range 99 {
		ana.Receive(New(string(rune('A' + i))).Event())
	}
	if got := len(ana.Event().Seen); got != 100 {
		t.Errorf("a stamp has %d numbers, want 100", got)
	}
}
