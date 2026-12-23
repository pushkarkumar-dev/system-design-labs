// Benchmarks for the versions of the queue. Run them from the root of the repo:
//
//	node tools/bench-run.mjs message-queue --machine <name>
//
// The numbers belong to one machine, so there are none here.
package bench_test

import (
	"context"
	"fmt"
	"testing"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/message-queue/pkg/queue"
)

const hide = time.Hour

func versions() []struct {
	name string
	q    queue.Queue
} {
	c := queue.RealClock{}
	return []struct {
		name string
		q    queue.Queue
	}{
		{"v0", queue.NewPopQueue()},
		{"v1", queue.NewHidingQueue(hide, c)},
		{"v2", queue.NewRetryQueue(hide, 3, queue.NewRetryQueue(hide, 0, nil, c), c)},
		{"v3", queue.NewGroupQueue(hide, 3, queue.NewGroupQueue(hide, 0, nil, c), c)},
	}
}

// One message goes the whole way: send, receive, delete.
func BenchmarkOneMessage(b *testing.B) {
	for _, v := range versions() {
		b.Run(v.name, func(b *testing.B) {
			b.ReportAllocs()
			for i := 0; i < b.N; i++ {
				v.q.Send("payload")
				for _, m := range v.q.Receive(1) {
					v.q.Delete(m.Receipt)
				}
			}
		})
	}
}

// The same while other workers hold messages. Receive steps over all of them.
func BenchmarkOneMessageBehindOthers(b *testing.B) {
	for _, held := range []int{100, 10_000} {
		b.Run(fmt.Sprintf("held-%d", held), func(b *testing.B) {
			q := queue.NewHidingQueue(hide, queue.RealClock{})
			for i := 0; i < held; i++ {
				q.Send("held")
			}
			q.Receive(held)
			b.ResetTimer()
			for i := 0; i < b.N; i++ {
				q.Send("payload")
				for _, m := range q.Receive(1) {
					q.Delete(m.Receipt)
				}
			}
		})
	}
}

// From sending a message to the worker that waits for it. An echo worker
// deletes each message and tells the sender, who then sends the next one.
func BenchmarkWakeUpAWaitingWorker(b *testing.B) {
	q := queue.NewHidingQueue(hide, queue.RealClock{})
	ctx, stop := context.WithCancel(context.Background())
	defer stop()
	got := make(chan struct{})
	go func() {
		for ctx.Err() == nil {
			for _, m := range queue.ReceiveWait(ctx, q, 1, queue.MaxWait) {
				q.Delete(m.Receipt)
				got <- struct{}{}
			}
		}
	}()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		q.Send("wake up")
		<-got
	}
}
