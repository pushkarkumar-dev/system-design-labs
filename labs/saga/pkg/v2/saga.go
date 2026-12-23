// Package v2 gives every call a key, and undoes what it is not sure about.
//
// The key is made of the order and the step, so it is the same after a restart.
// When a shop gets the same key again, it does nothing and gives the old receipt.
// Now it does no harm to repeat a step whose line in the log is missing. (The
// usual name is idempotency key.)
//
// A step that has failed is undone as well. Maybe it has worked, and only the
// answer got lost. The undo sends the key, so it needs no receipt. When nothing
// has happened, it does no harm.
//
// What goes wrong: it gives up at once. One lost answer, and the whole order is
// taken back. And when the card service is away for a second just when the refund
// is due, the money stays there until a person looks at it.
package v2

import (
	"context"
	"slices"

	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/orderlog"
	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/shops"
)

type Coordinator struct {
	log   *orderlog.Log
	steps []shops.Step
}

func New(log *orderlog.Log, steps []shops.Step) *Coordinator {
	return &Coordinator{log, steps}
}

// key is the name of one step of one order.
func key(order shops.Order, step shops.Step) string {
	return order.ID + "/" + step.Name()
}

// Run does what is left to do for an order. Only one Run at a time may work on
// the same order.
func (c *Coordinator) Run(ctx context.Context, order shops.Order) (shops.State, error) {
	past, err := c.log.Begin(order)
	if err != nil {
		return "", err
	}
	if past.Finished() {
		return past.State, nil
	}
	for _, step := range c.steps {
		if past.Failed != "" {
			break // never go forward again
		}
		if past.Done[step.Name()] != "" {
			continue
		}
		receipt, err := step.Do(ctx, order, key(order, step))
		err = c.log.Done(order, step, receipt, err)
		if err != nil {
			return "", err
		}
	}
	if past.Failed != "" {
		return c.undo(ctx, order, past)
	}
	return c.log.End(order, shops.Done)
}

// undo goes back, from the step that has failed to the first one. When one undo
// fails, the others still have to happen.
func (c *Coordinator) undo(ctx context.Context, order shops.Order, past *orderlog.Past) (shops.State, error) {
	state := shops.Undone
	for _, step := range slices.Backward(c.steps) {
		name := step.Name()
		asked := past.Done[name] != "" || past.Failed == name
		if !asked || past.Undone[name] {
			continue
		}
		err := step.Cancel(ctx, key(order, step))
		if err != nil {
			state = shops.NeedsAPerson
		}
		err = c.log.Undone(order, step, err)
		if err != nil {
			return "", err
		}
	}
	return c.log.End(order, state)
}
