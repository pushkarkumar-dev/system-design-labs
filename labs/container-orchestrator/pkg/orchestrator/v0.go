package orchestrator

import (
	"context"
	"time"
)

// V0 reacts to messages: a pod died, so start a pod. That is quick, and it works
// as long as every message arrives. It never looks whether the cluster is as it
// should be, so a message that gets lost is never repaired.
type V0 struct {
	cluster *Cluster
}

func (r *V0) Run(ctx context.Context) {
	for ctx.Err() == nil {
		changes, err := r.cluster.Watch(ctx)
		if err != nil {
			time.Sleep(time.Second) // the line is down, try again
			continue
		}
		for change := range changes {
			r.handle(change)
		}
	}
}

// handle: one message, one action.
func (r *V0) handle(change Change) {
	want := r.cluster.Wanted(change.Deployment)
	switch {
	case change.Pod == "": // somebody changed the deployment
		for _, pod := range r.cluster.Pods(want.Name) {
			r.cluster.Stop(pod.Name)
		}
		for range want.Replicas {
			r.cluster.Start(want)
		}
	case change.Status == Failed: // one pod died
		if r.cluster.Stop(change.Pod) {
			r.cluster.Start(want)
		}
	}
}
