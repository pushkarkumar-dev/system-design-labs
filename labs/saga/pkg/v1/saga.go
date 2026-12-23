// Package v1 writes down every step, and goes on after a crash.
//
// Each answer of a shop becomes one line in a log on the disk, together with the
// receipt that the undo needs. When the coordinator starts again, it reads the
// log and skips what is done. It goes on in the direction in which the order was
// moving: forward, or back when a step has failed.
//
// What goes wrong: the call and its line in the log are two things. When the
// crash comes between them, the card is charged, but the log does not say so.
// After the restart it is charged again. And when the answer of a shop gets lost,
// the step counts as failed. It is not undone, because nobody knows that it has
// worked.
package v1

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
		receipt, err := step.Do(ctx, order, "")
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

// undo goes back, from the last step that has worked to the first one. When one
// undo fails, the others still have to happen.
func (c *Coordinator) undo(ctx context.Context, order shops.Order, past *orderlog.Past) (shops.State, error) {
	state := shops.Undone
	for _, step := range slices.Backward(c.steps) {
		receipt := past.Done[step.Name()]
		if receipt == "" || past.Undone[step.Name()] {
			continue
		}
		err := step.Undo(ctx, receipt)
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
