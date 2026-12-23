// Package v3 asks again before it gives up.
//
// The keys of v2 make it safe to ask twice. So the coordinator stays the same,
// and only the steps change. When a shop does not answer, the step waits a little
// and asks again. Each time it waits longer.
//
// Forward and back are different. On the way forward a customer is waiting, so
// there are few tries, and a time limit for the whole order. An undo has to work
// in the end. It gets more tries, and the time limit does not count. When nothing
// helps, a person has to look at it.
//
// What is left: others can see an order that is only half done. The last item is
// gone from the shelf, and a moment later it is back. A real transaction would
// hide that.
package v3

import (
	"context"
	"errors"
	"math/rand/v2"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/orderlog"
	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/shops"
	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/v2"
)

// How often it asks, and how long it waits.
type How struct {
	Tries     int           // for one step
	UndoTries int           // for one undo
	Limit     time.Duration // for the way forward of one order
	Pause     time.Duration // after the first try, then twice as long each time
	MaxPause  time.Duration

	// The tests pass in their own, so that nothing is left to chance.
	Sleep  func(ctx context.Context, d time.Duration) error
	Random func(n int64) int64 // at least 0, less than n
}

var Usual = How{
	Tries: 3, UndoTries: 10, Limit: 10 * time.Second,
	Pause: 100 * time.Millisecond, MaxPause: 5 * time.Second,
	Sleep: sleep, Random: rand.Int64N,
}

type Coordinator struct {
	*v2.Coordinator
	limit time.Duration
}

func New(log *orderlog.Log, steps []shops.Step, how How) *Coordinator {
	var patient []shops.Step
	for _, step := range steps {
		patient = append(patient, Patient{step, how})
	}
	return &Coordinator{v2.New(log, patient), how.Limit}
}

func (c *Coordinator) Run(ctx context.Context, order shops.Order) (shops.State, error) {
	ctx, stop := context.WithTimeout(ctx, c.limit)
	defer stop()
	return c.Coordinator.Run(ctx, order)
}

// Patient is a step that asks again.
type Patient struct {
	shops.Step
	How
}

func (p Patient) Do(ctx context.Context, order shops.Order, key string) (receipt string, err error) {
	err = p.try(ctx, p.Tries, func() (err error) {
		receipt, err = p.Step.Do(ctx, order, key)
		return err
	})
	return receipt, err
}

func (p Patient) Cancel(ctx context.Context, key string) error {
	ctx = context.WithoutCancel(ctx) // the way back has no time limit
	return p.try(ctx, p.UndoTries, func() error {
		return p.Step.Cancel(ctx, key)
	})
}

// try asks until there is an answer, or until it has no tries or no time left.
func (p Patient) try(ctx context.Context, tries int, ask func() error) error {
	pause := p.Pause
	for {
		err := ask()
		tries--
		if !errors.Is(err, shops.ErrNoAnswer) || tries == 0 {
			return err
		}
		// Without the extra, all orders that failed together would come back
		// together.
		extra := time.Duration(p.Random(int64(pause)/5 + 1))
		if p.Sleep(ctx, pause+extra) != nil {
			return err
		}
		pause = min(2*pause, p.MaxPause)
	}
}

func sleep(ctx context.Context, d time.Duration) error {
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-time.After(d):
		return nil
	}
}
