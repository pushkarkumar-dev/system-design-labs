package orchestrator

import (
	"context"
	"time"
)

// V2 compares like V1, but it takes an update in steps, inside two limits:
//
//   - there are never more than Replicas + MaxSurge pods
//   - never fewer than Replicas - MaxUnavailable of them answer
//
// Both are worked out from what runs now, in every look. So a new image that
// does not work stops the update by itself, and the old pods go on. What is
// left: it looks at every deployment in every round, also when nothing changed.
type V2 struct {
	cluster *Cluster
	every   time.Duration
}

func (r *V2) Run(ctx context.Context) {
	for ctx.Err() == nil {
		r.LookAtAll()
		time.Sleep(r.every)
	}
}

func (r *V2) LookAtAll() {
	for _, name := range r.cluster.Names() {
		r.reconcile(name)
	}
}

// reconcile takes the next step. Stopping comes first: on a full node a new pod
// has no place before an old one is gone.
func (r *V2) reconcile(name string) {
	want := r.cluster.Wanted(name)
	r.stopOld(want)
	r.startNew(want)
}

// stopOld stops what may not stay, as long as enough other pods answer.
func (r *V2) stopOld(want Deployment) {
	have := r.cluster.Pods(want.Name)
	_, leave := split(have, want)
	needed := want.Replicas - want.MaxUnavailable
	spare := countReady(have) - needed
	for _, pod := range leave {
		if pod.Status == Ready {
			if spare <= 0 {
				continue // still needed
			}
			spare--
		}
		r.cluster.Stop(pod.Name)
	}
}

// startNew starts what is missing, as long as there are not too many pods.
func (r *V2) startNew(want Deployment) {
	have := r.cluster.Pods(want.Name)
	stay, _ := split(have, want)
	missing := want.Replicas - len(stay)
	allowed := want.Replicas + want.MaxSurge
	room := allowed - len(have)
	for range min(missing, room) {
		r.cluster.Start(want)
	}
}

func countReady(pods []Pod) int {
	n := 0
	for _, pod := range pods {
		if pod.Status == Ready {
			n++
		}
	}
	return n
}
