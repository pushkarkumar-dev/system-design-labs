// Package v0 undoes what has worked when a later step fails.
//
// An order needs three shops, and there is no transaction that spans all three.
// So each step has an undo. When a shop says no, the coordinator goes back and
// undoes the steps before it, the last one first. (The usual name is saga. An
// undo is called a compensation.)
//
// What goes wrong: all that the coordinator knows is in its memory. When it
// crashes after the card was charged, nobody knows about this order any more. The
// customer has paid, and no parcel ever leaves.
package v0

import (
	"context"
	"slices"

	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/shops"
)

// Run asks one shop after the other. When one of them fails, it undoes the ones
// before.
func Run(ctx context.Context, steps []shops.Step, order shops.Order) shops.State {
	var receipts []string
	for _, step := range steps {
		receipt, err := step.Do(ctx, order, "")
		if err != nil {
			return undo(ctx, steps, receipts)
		}
		receipts = append(receipts, receipt)
	}
	return shops.Done
}

// undo goes back, from the last step that has worked to the first one. When one
// undo fails, the others still have to happen.
func undo(ctx context.Context, steps []shops.Step, receipts []string) shops.State {
	state := shops.Undone
	for i, receipt := range slices.Backward(receipts) {
		err := steps[i].Undo(ctx, receipt)
		if err != nil {
			state = shops.NeedsAPerson
		}
	}
	return state
}
