package v1

import (
	"sync"
	"testing"
)

func TestReceiveJumpsAndCounts(t *testing.T) {
	ana := New("ana")
	ana.Event()
	ana.Event()
	question := ana.Event()

	for _, c := range []struct {
		before int // events of Ben before the message comes
		want   int
	}{{0, 4}, {10, 11}} {
		ben := New("ben")
		for range c.before {
			ben.Event()
		}
		if got := ben.Receive(question); got != (Stamp{c.want, "ben"}) {
			t.Errorf("after %d events of his own Ben writes %v, want %d ben", c.before, got, c.want)
		}
	}
}

// The + 1 in Receive is needed. Without it, reading has the same number as
// writing, and then the names decide: Ana would read before Ben has written.
func TestTheReceiverHasAHigherNumber(t *testing.T) {
	for _, names := range [][2]string{{"ana", "ben"}, {"ben", "ana"}} {
		sent := New(names[0]).Event()
		got := New(names[1]).Receive(sent)
		if got.Compare(sent) <= 0 || got.N <= sent.N {
			t.Errorf("%s reads at %v what %s wrote at %v", names[1], got, names[0], sent)
		}
	}
}

func TestTheSameNumberOnTwoMachines(t *testing.T) {
	a, b := New("ana").Event(), New("ben").Event()
	if a.N != b.N || a.Compare(b) >= 0 || b.Compare(a) <= 0 {
		t.Errorf("%v and %v: the name has to decide", a, b)
	}
}

func TestManyGoroutinesOneClock(t *testing.T) {
	c := New("ana")
	var done sync.WaitGroup
	for range 100 {
		done.Add(1)
		go func() {
			defer done.Done()
			for range 100 {
				c.Event()
			}
		}()
	}
	done.Wait()
	if got := c.Event().N; got != 10_001 {
		t.Errorf("the next number is %d, want 10001", got)
	}
}
