// Package v3 counts events and stays close to the time of day.
//
// A stamp is a time and a small counter. Normally the time is what the clock on
// the wall shows, and the counter is 0. But a stamp must never be smaller than
// one that is known here already. When the clock on the wall is behind, the
// stamp keeps the higher time and counts up. So an answer always has a higher
// stamp than its question, a stamp is two numbers for any number of machines,
// and it still says what time it was. (The usual name is hybrid logical clock.)
//
// What goes wrong: a clock that is fast pulls everybody along. So a message
// from too far ahead is refused. And like v1, these stamps cannot tell that two
// events happened at the same time. Only v2 can.
package v3

import (
	"cmp"
	"fmt"
	"math"
	"sync"
)

// MaxAhead is how far the stamp of a message may be ahead of the clock on the
// wall here, in milliseconds. One minute.
const MaxAhead = 60_000

type Stamp struct {
	Wall    int64  // milliseconds since 1970: the highest time that was known
	Counter uint16 // counts the events for which Wall did not move
	Name    string // the machine
}

// Clock is the clock of one machine.
type Clock struct {
	name string
	wall func() int64
	mu   sync.Mutex
	last Stamp
}

func New(name string, wall func() int64) *Clock {
	return &Clock{name: name, wall: wall, last: Stamp{Name: name}}
}

// Event gives the stamp for something that happens here.
func (c *Clock) Event() Stamp {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.last = c.latest(c.wall(), c.last.next())
	return c.last
}

// Receive gives the stamp for a message that arrives here. It is higher than
// the stamp of the message, and higher than everything that happened here.
func (c *Clock) Receive(msg Stamp) (Stamp, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.wall()
	if msg.Wall > now+MaxAhead {
		return Stamp{}, tooFarAhead(msg, now)
	}
	c.last = c.latest(now, c.last.next(), msg.next())
	return c.last, nil
}

func tooFarAhead(msg Stamp, now int64) error {
	return fmt.Errorf("the message of %s is %d ms ahead of the clock here, and %d is the limit",
		msg.Name, msg.Wall-now, MaxAhead)
}

// latest takes the clock on the wall, unless one of the stamps is higher.
func (c *Clock) latest(now int64, stamps ...Stamp) Stamp {
	top := Stamp{Wall: now}
	for _, s := range stamps {
		if s.Compare(top) > 0 {
			top = s
		}
	}
	top.Name = c.name
	return top
}

// next is the smallest stamp after s. When the counter is full, the time goes
// up by one millisecond. Counting on would give 0, and the clock would run
// backwards.
func (s Stamp) next() Stamp {
	if s.Counter == math.MaxUint16 {
		return Stamp{Wall: s.Wall + 1}
	}
	return Stamp{Wall: s.Wall, Counter: s.Counter + 1}
}

// Compare is the order in the log. Below zero means that s stands first.
func (s Stamp) Compare(other Stamp) int {
	return cmp.Or(
		cmp.Compare(s.Wall, other.Wall),
		cmp.Compare(s.Counter, other.Counter),
		cmp.Compare(s.Name, other.Name),
	)
}

func (s Stamp) String() string {
	return fmt.Sprintf("%d+%d %s", s.Wall, s.Counter, s.Name)
}
