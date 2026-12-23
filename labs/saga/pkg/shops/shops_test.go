package shops

import (
	"context"
	"errors"
	"net/http/httptest"
	"testing"
	"time"
)

var (
	ctx   = context.Background()
	order = Order{ID: "order-1", Price: 40}
)

func TestTheSameKeyWorksOnlyOnce(t *testing.T) {
	s := New()
	first, _ := s.Card.Do(ctx, order, "order-1/card")
	again, _ := s.Card.Do(ctx, order, "order-1/card")
	if first != again || s.Card.Taken() != 40 {
		t.Fatalf("receipts %s and %s, and %d is charged", first, again, s.Card.Taken())
	}
}

func TestWithoutAKeyEveryCallCounts(t *testing.T) {
	s := New()
	s.Card.Do(ctx, order, "")
	s.Card.Do(ctx, order, "")
	if s.Card.Taken() != 80 {
		t.Fatalf("%d is charged, want 80", s.Card.Taken())
	}
}

// A call can be on its way for a long time. When it arrives after the undo, it
// must not work any more.
func TestACallThatComesAfterItsUndoDoesNothing(t *testing.T) {
	s := New()
	if err := s.Card.Cancel(ctx, "order-1/card"); err != nil {
		t.Fatalf("undo of something that never was: %v", err)
	}
	_, err := s.Card.Do(ctx, order, "order-1/card")
	if !errors.Is(err, ErrNo) || s.Card.Taken() != 0 {
		t.Fatalf("got %v, and %d is charged", err, s.Card.Taken())
	}
}

func TestAnUndoThatComesTwiceDoesNoHarm(t *testing.T) {
	s := New()
	s.Stock.Do(ctx, Order{ID: "order-0", Price: 10}, "order-0/stock")
	receipt, _ := s.Stock.Do(ctx, order, "order-1/stock")
	s.Stock.Undo(ctx, receipt)
	s.Stock.Undo(ctx, receipt)
	s.Stock.Cancel(ctx, "order-1/stock")
	if s.Stock.Taken() != 1 {
		t.Fatalf("%d are taken, want the 1 of the other order", s.Stock.Taken())
	}
}

func TestTheShelfIsEmptyAfterThree(t *testing.T) {
	s := New()
	for range 3 {
		if _, err := s.Stock.Do(ctx, order, ""); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := s.Stock.Do(ctx, order, ""); !errors.Is(err, ErrNo) {
		t.Fatalf("got %v, want a no", err)
	}
}

// Over a network there are three ends: yes, no, and no answer. The last one looks
// the same, no matter if the card was charged or not.
func TestTheThreeEndsOverANetwork(t *testing.T) {
	s := New()
	server := httptest.NewServer(s.Card)
	defer server.Close()
	card := NewRemote("card", server.URL, 5*time.Second)

	receipt, err := card.Do(ctx, order, "a")
	if receipt != "card-1" || err != nil {
		t.Fatalf("yes: got %q, %v", receipt, err)
	}
	_, err = card.Do(ctx, Order{ID: "order-2", Price: 500}, "b")
	if !errors.Is(err, ErrNo) || err.Error() != "the shop says no: 40 of 100 are taken" {
		t.Fatalf("no: got %v", err)
	}
	s.Card.OnDo(Away, LostAnswer)
	if _, err := card.Do(ctx, order, "c"); !errors.Is(err, ErrNoAnswer) || s.Card.Taken() != 40 {
		t.Fatalf("away: got %v, and %d is charged", err, s.Card.Taken())
	}
	if _, err := card.Do(ctx, order, "c"); !errors.Is(err, ErrNoAnswer) || s.Card.Taken() != 80 {
		t.Fatalf("lost answer: got %v, and %d is charged", err, s.Card.Taken())
	}
	if err := card.Cancel(ctx, "c"); err != nil || s.Card.Taken() != 40 {
		t.Fatalf("undo by key: got %v, and %d is charged", err, s.Card.Taken())
	}
	if err := card.Undo(ctx, "card-1"); err != nil || s.Card.Taken() != 0 {
		t.Fatalf("undo by receipt: got %v, and %d is charged", err, s.Card.Taken())
	}
}

// The shop would wait for ever here. Only the time limit of the caller ends it.
func TestTheTimeLimitReachesTheNetworkCall(t *testing.T) {
	arrived := make(chan bool)
	s := New()
	s.Card.Moment = func(name string) {
		if name == "before card" {
			arrived <- true
			<-arrived
		}
	}
	server := httptest.NewServer(s.Card)
	defer server.Close()
	defer close(arrived)

	limited, stop := context.WithCancel(ctx)
	go func() {
		<-arrived
		stop() // the time is over while the shop is still at work
	}()
	_, err := NewRemote("card", server.URL, time.Hour).Do(limited, order, "a")
	if !errors.Is(err, ErrNoAnswer) {
		t.Fatalf("got %v, want no answer", err)
	}
}
