package v3_test

import (
	"context"
	"math/rand/v2"
	"slices"
	"testing"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/orderlog"
	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/shops"
	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/v3"
)

var order = shops.Order{ID: "order-1", Price: 40}

// A test never really waits. It writes down how long it would have waited.
func start(random func(int64) int64) (c *v3.Coordinator, s *shops.Shops, waited *[]time.Duration) {
	waited = &[]time.Duration{}
	how := v3.Usual
	how.Random = random
	how.Sleep = func(ctx context.Context, d time.Duration) error {
		*waited = append(*waited, d)
		return ctx.Err()
	}
	log, _ := orderlog.Open(&orderlog.Memory{})
	s = shops.New()
	return v3.New(log, s.Steps(), how), s, waited
}

func noExtra(int64) int64 { return 0 }

func TestThreeTriesForward(t *testing.T) {
	c, s, waited := start(noExtra)
	s.Card.OnDo(shops.Away, shops.LostAnswer)
	state, _ := c.Run(context.Background(), order)
	if state != shops.Done || s.String() != "stock 1, card 40, parcel 1" {
		t.Fatalf("%s: %s", state, s)
	}
	want := []time.Duration{100 * time.Millisecond, 200 * time.Millisecond}
	if !slices.Equal(*waited, want) {
		t.Fatalf("waited %v, want %v", *waited, want)
	}
}

func TestANoIsAnAnswer(t *testing.T) {
	c, s, waited := start(noExtra)
	s.Card.OnDo(shops.SaysNo)
	state, _ := c.Run(context.Background(), order)
	if state != shops.Undone || len(*waited) != 0 {
		t.Fatalf("%s after %v", state, *waited)
	}
}

func TestAnUndoGetsTenTries(t *testing.T) {
	c, s, waited := start(noExtra)
	s.Parcel.OnDo(shops.SaysNo)
	s.Card.OnUndo(slices.Repeat([]shops.Trouble{shops.Away}, 9)...)
	state, _ := c.Run(context.Background(), order)
	if state != shops.Undone || s.String() != "stock 0, card 0, parcel 0" {
		t.Fatalf("%s: %s", state, s)
	}
	if len(*waited) != 9 || (*waited)[8] != v3.Usual.MaxPause {
		t.Fatalf("waited %v", *waited)
	}
}

// The time of the order runs out right after the card was charged. The way back
// must not run out of time, too.
func TestTheTimeLimitDoesNotStopTheWayBack(t *testing.T) {
	c, s, _ := start(noExtra)
	ctx, timeIsOver := context.WithCancel(context.Background())
	s.Parcel.Moment = func(name string) {
		if name == "before parcel" {
			timeIsOver()
		}
	}
	state, _ := c.Run(ctx, order)
	if state != shops.Undone || s.String() != "stock 0, card 0, parcel 0" {
		t.Fatalf("%s: %s", state, s)
	}
}

func TestTheOrderHasALimit(t *testing.T) {
	how := v3.Usual
	how.Limit = 0 // it is over before the first call
	how.Random = noExtra
	log, _ := orderlog.Open(&orderlog.Memory{})
	s := shops.New()
	state, _ := v3.New(log, s.Steps(), how).Run(context.Background(), order)
	if state != shops.Undone || s.String() != "stock 0, card 0, parcel 0" {
		t.Fatalf("%s: %s", state, s)
	}
}

// With the extra, two orders that failed at the same moment come back at two
// moments. The same seed gives the same pauses.
func TestThePausesAreSpread(t *testing.T) {
	pauses := func(seed uint64) []time.Duration {
		c, s, waited := start(rand.New(rand.NewPCG(seed, 0)).Int64N)
		s.Card.OnDo(shops.Away, shops.Away)
		c.Run(context.Background(), order)
		return *waited
	}
	one, two := pauses(1), pauses(2)
	if slices.Equal(one, two) || !slices.Equal(one, pauses(1)) {
		t.Fatalf("got %v and %v", one, two)
	}
	for i, least := range []time.Duration{100 * time.Millisecond, 200 * time.Millisecond} {
		if one[i] < least || one[i] > least+least/5 {
			t.Fatalf("pause %d is %v, want between %v and a fifth more", i+1, one[i], least)
		}
	}
}
