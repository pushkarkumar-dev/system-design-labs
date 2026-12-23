// Package stock is the example that all versions serve: the stock room of a
// small shop. The shop's website runs on another machine and asks it.
package stock

import (
	"context"
	"fmt"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/rpc-framework/pkg/rpc"
)

type shelf struct {
	item   string
	pieces int
}

var shelves = []shelf{{"tea", 3}, {"milk", 5}, {"rice", 12}}

// Room is the stock room. Walk is the way along all shelves: it takes long, and
// it ends early when ctx ends.
type Room struct {
	Walk func(ctx context.Context) error
}

// Takes makes a Walk that takes this long.
func Takes(d time.Duration) func(context.Context) error {
	return func(ctx context.Context) error {
		select {
		case <-time.After(d):
			return nil
		case <-ctx.Done():
			return ctx.Err()
		}
	}
}

func (r Room) Service() rpc.Service {
	return rpc.Service{
		"Stock.Count":    rpc.Func(r.count),
		"Stock.CountAll": rpc.Func(r.countAll),
		"Stock.OnShelf":  rpc.Func(r.onShelf),
	}
}

// count is quick.
func (r Room) count(_ context.Context, item string) (int, error) {
	for _, s := range shelves {
		if s.item == item {
			return s.pieces, nil
		}
	}
	return 0, fmt.Errorf("we don't sell %s", item)
}

// countAll is slow.
func (r Room) countAll(ctx context.Context, _ any) (int, error) {
	if err := r.Walk(ctx); err != nil {
		return 0, err
	}
	all := 0
	for _, s := range shelves {
		all += s.pieces
	}
	return all, nil
}

// onShelf has a mistake: it trusts the number. Shelf 7 does not exist, so it panics.
func (r Room) onShelf(_ context.Context, number int) (string, error) {
	return shelves[number].item, nil
}
