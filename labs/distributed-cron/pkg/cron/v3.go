package cron

import "time"

// v3 does the same as v2, and sends a key with every mail. The key says which
// report this is, so every node finds the same key for the same tick. When a
// report goes out twice, the mailbox knows the key and throws the second away.
//
// The work can still happen twice. It only does no harm any more.
func (n *Node) v3(now time.Time) {
	for _, job := range n.Jobs {
		for n.Store.Hold(n.Name) {
			last := n.Store.Last(job.Name)
			tick, found := job.due(last, now)
			if !found || !n.send(job, tick, key(job, tick)) {
				break
			}
			n.Store.Done(job.Name, tick)
		}
	}
}

func key(job Job, tick time.Time) string {
	return job.Name + " " + tick.UTC().Format(time.RFC3339)
}
