package cron

import "time"

// v0 is cron as it is on one machine: at every moment, look at the clock and at
// the list. Three machines have the same clock and the same list, so all three
// send the report.
func (n *Node) v0(now time.Time) {
	for _, job := range n.Jobs {
		if job.When.Matches(now) {
			n.send(job, now, "")
		}
	}
}
