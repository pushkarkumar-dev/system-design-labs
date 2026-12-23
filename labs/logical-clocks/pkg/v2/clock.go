// Package v2 keeps one number for every machine.
//
// A stamp says for each machine how many of its events were known here. So two
// stamps can be compared: when Ben's stamp knows everything that Ana's stamp
// knows, Ana's event came first. When each of them knows something that the
// other one does not, both happened at the same time: nobody could have known.
// (The usual name is vector clock.)
//
// What goes wrong: a stamp has as many numbers as there are machines, and it
// travels with every message. And no stamp says what time it was. "Show me
// everything before 10:05" cannot be answered.
package v2

import (
	"cmp"
	"fmt"
	"maps"
	"slices"
	"strings"
	"sync"
)

type Stamp struct {
	Name string         // the machine
	Seen map[string]int // for every machine: how many of its events were known
}

// Clock is the clock of one machine.
type Clock struct {
	name string
	mu   sync.Mutex
	seen map[string]int
}

// New makes the clock of one machine. Two machines must not have the same name.
func New(name string) *Clock {
	return &Clock{name: name, seen: map[string]int{}}
}

// Event gives the stamp for something that happens here.
func (c *Clock) Event() Stamp {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.count()
}

func (c *Clock) count() Stamp {
	c.seen[c.name]++
	return Stamp{c.name, maps.Clone(c.seen)}
}

// Receive gives the stamp for a message that arrives here. From now on, this
// machine knows everything that the sender knew.
func (c *Clock) Receive(msg Stamp) Stamp {
	c.mu.Lock()
	defer c.mu.Unlock()
	for name, n := range msg.Seen {
		c.seen[name] = max(c.seen[name], n)
	}
	return c.count()
}

// Knows says if everything that was known at other was also known at s.
func (s Stamp) Knows(other Stamp) bool {
	for name, n := range other.Seen {
		if n > s.Seen[name] {
			return false
		}
	}
	return true
}

// Before says if s can have been a reason for other.
func (s Stamp) Before(other Stamp) bool {
	return other.Knows(s) && !s.Knows(other)
}

// AtTheSameTime says that neither of the two could know about the other one.
func (s Stamp) AtTheSameTime(other Stamp) bool {
	return !other.Knows(s) && !s.Knows(other)
}

// Compare is the order in the log. Below zero means that s stands first.
//
// A cause is known to its effect, so the sum of its numbers is smaller. For two
// events at the same time any order is right, as long as the rule is the same
// for every pair. Never decide those by the time of day: with a clock that is
// wrong, A before B, B before C and C before A can all be true at once, and
// then the sort may put an answer above its question.
func (s Stamp) Compare(other Stamp) int {
	return cmp.Or(
		cmp.Compare(s.sum(), other.sum()),
		cmp.Compare(s.Name, other.Name),
	)
}

func (s Stamp) sum() int {
	sum := 0
	for _, n := range s.Seen {
		sum += n
	}
	return sum
}

func (s Stamp) String() string {
	var out []string
	for _, name := range slices.Sorted(maps.Keys(s.Seen)) {
		out = append(out, fmt.Sprintf("%s:%d", name, s.Seen[name]))
	}
	return "{" + strings.Join(out, " ") + "}"
}
