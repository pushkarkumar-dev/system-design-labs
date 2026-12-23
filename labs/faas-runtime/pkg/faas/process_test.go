package faas

import (
	"errors"
	"os"
	"strings"
	"testing"
	"time"
)

// When a test opens a room, that room is this test program, started once more.
// So the program has to look first what it is: a room, or the tests.
func TestMain(m *testing.M) {
	RoomMain(realFunction())
	os.Exit(m.Run())
}

func realFunction() Function {
	f := Primes(100_000)
	f.Timeout = 300 * time.Millisecond
	return f
}

// Real processes and the real clock. There is no fixed time in here, because
// this may run on a slow machine.
func TestRealRooms(t *testing.T) {
	for _, version := range all {
		r, err := NewRuntime(version, realFunction(), Processes{}, time.Minute)
		if err != nil {
			t.Fatal(err)
		}
		defer r.Close()
		l := &lab{T: t, Runtime: r}

		l.call("99991", "99991", "99991")
		for i, answer := range l.answers {
			if l.errors[i] != nil || !strings.HasPrefix(answer, "99991 is a prime, ticket ") {
				t.Fatalf("v%d: %q %v", version, answer, l.errors[i])
			}
		}
		same := l.answers[0] == l.answers[1] && l.answers[1] == l.answers[2]
		if same != (version == 2) {
			t.Errorf("v%d: three rooms gave the tickets %q", version, l.answers)
		}

		l.call("hang")
		l.call("crash")
		if !errors.Is(l.errors[3], ErrTimeout) || !errors.Is(l.errors[4], ErrCrashed) {
			t.Errorf("v%d: got %v", version, l.errors[3:])
		}
		l.call("8")
		if l.errors[5] != nil || !strings.HasPrefix(l.answers[5], "8 is not a prime") {
			t.Errorf("v%d: after the mistakes: %q %v", version, l.answers[5], l.errors[5])
		}
		if s := l.Stats(); s.Calls != 6 || s.Timeouts != 1 || s.Crashes != 1 {
			t.Errorf("v%d: %+v", version, s)
		}
	}
}
