package passwords_test

import (
	"sync"
	"testing"
	"testing/synctest"

	"dev.pushkar/password-hashing/pkg/passwords"
)

// stuck is a hash that never ends before the test says so.
type stuck struct {
	passwords.Hasher
	mu     sync.Mutex
	inside int
	done   chan struct{}
}

func (s *stuck) Check(string, string) bool {
	s.mu.Lock()
	s.inside++
	s.mu.Unlock()
	<-s.done
	return true
}

func (s *stuck) Hash(string) (string, error) {
	s.Check("", "")
	return "", nil
}

// 100 people log in at the same moment. How many hashes run, and need their memory?
func TestLineLetsOnlyAFewHashesRun(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		rush := func(h passwords.Hasher) {
			for n := range 100 {
				if n%2 == 0 {
					go h.Check("sunshine", "a row")
				} else {
					go h.Hash("sunshine")
				}
			}
			synctest.Wait() // now everybody is inside or waits
		}
		alone := &stuck{done: make(chan struct{})}
		rush(alone)
		if alone.inside != 100 {
			t.Errorf("without a line %d hashes run, want all 100", alone.inside)
		}
		close(alone.done)

		inLine := &stuck{done: make(chan struct{})}
		rush(passwords.NewLine(inLine, 8))
		if inLine.inside != 8 {
			t.Errorf("with eight places %d hashes run", inLine.inside)
		}
		close(inLine.done)
		synctest.Wait()
		if inLine.inside != 100 {
			t.Errorf("only %d of 100 had their turn", inLine.inside)
		}
	})
}
