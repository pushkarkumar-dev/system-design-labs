package faas

import (
	"math"
	"testing"
	"testing/synctest"
	"time"
)

func about(a, b float64) bool { return math.Abs(a-b) < b*1e-6 }

// A million calls of 1 ms with 128 MB are 125 GB-seconds: 1,000 seconds with an
// eighth of a GB. The old code was wrong by a factor of 1,000.
func TestAMillionCalls(t *testing.T) {
	var b Bill
	for range 1_000_000 {
		b.add(time.Millisecond, 128)
	}
	if !about(b.GBSeconds, 125) {
		t.Errorf("%v GB-seconds, want 125", b.GBSeconds)
	}
	if want := 125*0.0000166667 + 0.20; !about(b.Dollars(), want) {
		t.Errorf("$%v, want $%v", b.Dollars(), want)
	}
}

func TestEveryCallIsRoundedUp(t *testing.T) {
	for _, c := range []struct {
		took time.Duration
		ms   float64
	}{
		{time.Microsecond, 1}, {time.Millisecond, 1}, {1100 * time.Microsecond, 2},
		{1500 * time.Microsecond, 2}, {2 * time.Millisecond, 2}, {2001 * time.Microsecond, 3},
	} {
		var b Bill
		b.add(c.took, 1024)
		if !about(b.GBSeconds, c.ms/1000) {
			t.Errorf("%v: %v GB-seconds, want %v", c.took, b.GBSeconds, c.ms/1000)
		}
	}
}

// Waiting for Init is on the bill, and so is a call that was stopped. The old
// code forgot the calls that took too long.
func TestWhatIsOnTheBill(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		t.Cleanup(func() { time.Sleep(time.Hour) })
		l := begin(t, 1)
		gb := 128.0 / 1024
		seconds := 0.0
		for _, step := range []struct {
			input string
			took  time.Duration
		}{
			{"7", initTime + callTime}, {"7", callTime}, {"hang", l.Function.Timeout},
		} {
			l.call(step.input)
			seconds += step.took.Seconds()
			if got := l.Stats().Bill; !about(got.GBSeconds, seconds*gb) {
				t.Errorf("after %q: %v GB-seconds, want %v", step.input, got.GBSeconds, seconds*gb)
			}
		}
	})
}
