package orchestrator

import (
	"context"
	"time"
)

// V3 takes the same steps as V2, but only where something changed. A message
// says where to look, never what to do. What to do comes from comparing, as in
// V1 and V2, so a message that comes twice or too late does no harm.
//
// One message that never comes would do harm. That is why V3 lists everything
// when it starts, and again every time the line has been down.
type V3 struct {
	V2
	queue   *Queue
	workers int
}

func (r *V3) Run(ctx context.Context) {
	context.AfterFunc(ctx, r.queue.Close)
	for range r.workers {
		go r.work()
	}
	r.listen(ctx)
}

// listen puts the name of everything that changed into the queue.
func (r *V3) listen(ctx context.Context) {
	for ctx.Err() == nil {
		changes, err := r.cluster.Watch(ctx)
		if err != nil {
			time.Sleep(time.Second) // the line is down, try again
			continue
		}
		// What happened before we listened? First watch, then list:
		// the other way round, a change in between gets lost.
		r.queue.Add(r.cluster.Names()...)
		for change := range changes {
			r.queue.Add(change.Deployment)
		}
	}
}

// work takes one name after the other and compares.
func (r *V3) work() {
	for {
		name, ok := r.queue.Take()
		if !ok {
			return
		}
		r.reconcile(name)
		r.queue.Done(name)
	}
}
