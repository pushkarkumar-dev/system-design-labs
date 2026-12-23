package cron

import "time"

// v2 does not ask "is it nine now?". It asks "what is the last tick that is
// done, and what should have come after it?". So the next node with the lease
// finds what the one before it has missed.
//
// The mail comes first and the note second. In between, a node can die or
// freeze. Then the mail is out, nobody knows, and it goes out again.
func (n *Node) v2(now time.Time) {
	for _, job := range n.Jobs {
		for n.Store.Hold(n.Name) {
			last := n.Store.Last(job.Name)
			tick, found := job.due(last, now)
			if !found || !n.send(job, tick, "") {
				break // nothing to do, or the mail is not out
			}
			n.Store.Done(job.Name, tick)
		}
	}
}
