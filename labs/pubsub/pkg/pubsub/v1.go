package pubsub

import (
	"sync"
	"sync/atomic"
)

// TubeBroker is v1: every subscriber has a tube of its own. The sender puts a
// copy into each one and goes on. The subscribers take them out at their own
// speed.
//
// A tube has an end. When it is full, there are two choices, and both hurt:
// Drop loses messages for the slow subscriber. Block makes the sender wait, and
// with it all the others. A tube without an end is no way out: it fills the
// memory.
//
// What is left open: a message is gone when it leaves the tube. If the work
// fails, or the subscriber crashes, nobody has it any more.
type TubeBroker struct {
	subs topics[*Tube]
}

// Tube is what a subscriber reads from.
type Tube struct {
	Options
	C       <-chan Message // take the messages out here
	Leave   func()         // no new messages from now on; can be called twice
	in      chan Message
	left    chan struct{} // closed when the subscriber leaves
	dropped atomic.Int64
}

func NewTubeBroker() *TubeBroker {
	return &TubeBroker{}
}

func (b *TubeBroker) Subscribe(topic string, o Options) *Tube {
	if o.Limit < 1 {
		o.Limit = defaultLimit
	}
	in := make(chan Message, o.Limit)
	t := &Tube{Options: o, C: in, in: in, left: make(chan struct{})}
	t.Leave = sync.OnceFunc(func() {
		b.subs.remove(topic, t)
		close(t.left)
	})
	b.subs.add(topic, t)
	return t
}

func (b *TubeBroker) Publish(m Message) string {
	m.ID = newID()
	for _, tube := range b.subs.of(m.Topic) {
		if tube.wants(m) {
			tube.put(m.copy())
		}
	}
	return m.ID
}

func (t *Tube) put(m Message) {
	if t.Full == Block {
		select {
		case t.in <- m: // waits for room
		case <-t.left:
		}
		return
	}
	select {
	case t.in <- m:
	default: // no room
		t.dropped.Add(1)
	}
}

// Dropped says how many messages found no room.
func (t *Tube) Dropped() int64 { return t.dropped.Load() }
