// Package v1 counts events and does not look at the time.
//
// Every machine has one number. It goes up by one with every event, and a
// message carries it along. Whoever gets a message with a higher number jumps
// to that number first. So an answer always has a higher number than its
// question, whatever the clocks on the walls say. (The usual name is Lamport
// clock.)
//
// What goes wrong: it only works in one direction. A cause always has the
// smaller number. But a smaller number does not mean that it was a cause. Ana
// has number 3 and Ben has number 7: did Ben know what Ana wrote, or did both
// write at the same time? The numbers look the same in both cases.
package v1

import (
	"cmp"
	"fmt"
	"sync"
)

type Stamp struct {
	N    int
	Name string // the machine. Two machines can have the same number
}

// Clock is the clock of one machine.
type Clock struct {
	name string
	mu   sync.Mutex
	n    int
}

func New(name string) *Clock {
	return &Clock{name: name}
}

// Event gives the stamp for something that happens here.
func (c *Clock) Event() Stamp {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.n++
	return Stamp{c.n, c.name}
}

// Receive gives the stamp for a message that arrives here. It is higher than
// the stamp of the message, and higher than everything that happened here.
func (c *Clock) Receive(msg Stamp) Stamp {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.n = max(c.n, msg.N) + 1
	return Stamp{c.n, c.name}
}

// Compare is the order in the log. Below zero means that s stands first. Two
// machines can have the same number, and then the name decides. Any rule would
// do, as long as everybody has the same one.
func (s Stamp) Compare(other Stamp) int {
	return cmp.Or(
		cmp.Compare(s.N, other.N),
		cmp.Compare(s.Name, other.Name),
	)
}

func (s Stamp) String() string {
	return fmt.Sprintf("%d %s", s.N, s.Name)
}
