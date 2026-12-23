package raft

import "testing"

func TestCheck(t *testing.T) {
	for _, good := range []string{"SET x 1", "SET city New York", "TAKE seat7 Ana", "GET x", "DEL x"} {
		if err := Check(good); err != nil {
			t.Errorf("%q: %v", good, err)
		}
	}
	for _, bad := range []string{"", "SET", "SET x", "SET x ", "SET  1", "TAKE seat7", "GET", "GET x y", "HELLO x", "set x 1"} {
		if Check(bad) == nil {
			t.Errorf("%q was let in", bad)
		}
	}
}

func TestData(t *testing.T) {
	d := Data{}
	for _, step := range []struct{ cmd, value string }{
		{"SET x 1", "1"}, {"GET x", "1"}, {"SET x two words", "two words"},
		{"TAKE x 3", "two words"}, {"DEL x", ""}, {"TAKE x 3", "3"}, {"TAKE x 4", "3"},
		{"DEL x", ""}, {"GET x", ""}, {"", ""},
	} {
		if got := d.Do(step.cmd); got != step.value {
			t.Errorf("%q gave %q, not %q", step.cmd, got, step.value)
		}
	}
	if len(d) != 0 {
		t.Errorf("left over: %v", d)
	}
}

// The browser version of this lab has to roll the same numbers.
func TestRandIsTheSameEverywhere(t *testing.T) {
	r := NewRand(42)
	for i, want := range []int{956, 290, 704, 805, 978} {
		if got := r.Below(1000); got != want {
			t.Errorf("number %d is %d, not %d", i, got, want)
		}
	}
}
