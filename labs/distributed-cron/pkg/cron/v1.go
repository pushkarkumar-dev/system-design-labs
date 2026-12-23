package cron

import "time"

// v1 lets only one node work: the one that has the lease. The lease runs out by
// itself, so a dead node can not keep it for ever. But until then nobody works,
// and a tick in that time is lost.
func (n *Node) v1(now time.Time) {
	if !n.Store.Hold(n.Name) {
		return // another node does the work
	}
	for _, job := range n.Jobs {
		if job.When.Matches(now) {
			n.send(job, now, "")
		}
	}
}
