package orchestrator

import (
	"context"
	"time"
)

// V1 does not ask what happened. It compares what is wanted with what runs, and
// repairs the difference, again and again. So it does not matter why a pod is
// missing, or how long ago. But it repairs everything at once: during an update
// all old pods are gone before the first new one answers.
type V1 struct {
	cluster *Cluster
	every   time.Duration // the time between two looks
}

func (r *V1) Run(ctx context.Context) {
	for ctx.Err() == nil {
		r.LookAtAll()
		time.Sleep(r.every)
	}
}

// LookAtAll is one round: it compares every deployment once.
func (r *V1) LookAtAll() {
	for _, name := range r.cluster.Names() {
		r.reconcile(name)
	}
}

// reconcile makes one deployment as it should be.
func (r *V1) reconcile(name string) {
	want := r.cluster.Wanted(name)
	have := r.cluster.Pods(name)
	stay, leave := split(have, want)
	for _, pod := range leave {
		r.cluster.Stop(pod.Name)
	}
	for range want.Replicas - len(stay) {
		r.cluster.Start(want)
	}
}

// split says which pods may stay: alive, with the right image, not too many.
func split(have []Pod, want Deployment) (stay, leave []Pod) {
	for _, pod := range have {
		good := pod.Image == want.Image && pod.Status != Failed
		if good && len(stay) < want.Replicas {
			stay = append(stay, pod)
		} else {
			leave = append(leave, pod)
		}
	}
	return stay, leave
}
