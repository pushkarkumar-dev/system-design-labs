// Package v0 puts the time of day on every event.
//
// Every machine has a clock on its wall, and writes down what it shows. To see
// what happened first, sort by these times.
//
// What goes wrong: no two clocks agree, and now and then one of them is set
// back. When Ben's clock is five seconds slow, his answer gets an earlier time
// than the question. In the sorted log he answers before he was asked.
package v0

import (
	"cmp"
	"fmt"
)

type Stamp struct {
	Wall int64  // milliseconds since 1970, as this machine sees it
	Name string // the machine
}

// Clock is the clock of one machine.
type Clock struct {
	name string
	wall func() int64
}

func New(name string, wall func() int64) *Clock {
	return &Clock{name: name, wall: wall}
}

// Event gives the stamp for something that happens here.
func (c *Clock) Event() Stamp {
	return Stamp{c.wall(), c.name}
}

// Receive gives the stamp for a message that arrives here. A wall clock does
// not look at the stamp that came with the message.
func (c *Clock) Receive(msg Stamp) Stamp {
	return c.Event()
}

// Compare is the order in the log. Below zero means that s stands first.
func (s Stamp) Compare(other Stamp) int {
	return cmp.Or(
		cmp.Compare(s.Wall, other.Wall),
		cmp.Compare(s.Name, other.Name),
	)
}

func (s Stamp) String() string {
	return fmt.Sprintf("%d %s", s.Wall, s.Name)
}
