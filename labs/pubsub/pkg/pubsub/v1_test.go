package pubsub

import (
	"testing"
	"time"
)

func TestV1_DropCostsOnlyTheSlowOne(t *testing.T) {
	b := NewTubeBroker()
	fast := b.Subscribe("orders", Options{Limit: 10})
	slow := b.Subscribe("orders", Options{Limit: 10})
	got := 0
	for range 100 { // slow takes nothing
		b.Publish(Message{Topic: "orders"})
		got += len(drain(fast))
	}
	if got != 100 || fast.Dropped() != 0 {
		t.Errorf("fast got %d and lost %d, want 100 and 0", got, fast.Dropped())
	}
	if n := len(drain(slow)); n != 10 || slow.Dropped() != 90 {
		t.Errorf("slow got %d and lost %d, want 10 and 90", n, slow.Dropped())
	}
}

// The sender gets as far as the slowest subscriber, plus its tube.
func TestV1_BlockMakesEverybodyAsSlowAsTheSlowest(t *testing.T) {
	b := NewTubeBroker()
	slow := b.Subscribe("orders", Options{Limit: 10, Full: Block})
	fast := b.Subscribe("orders", Options{Limit: 1000, Full: Block})
	published := make(chan string, 1000)
	go func() {
		for range 100 {
			published <- b.Publish(Message{Topic: "orders"})
		}
	}()
	for range 10 {
		soon(t, published, "a message that finds room")
	}
	for taken := range 90 {
		notYet(t, published, "a message without room")
		if n := len(fast.C); n != 10+taken {
			t.Fatalf("slow has taken %d, but fast got %d", taken, n)
		}
		<-slow.C
		soon(t, published, "the next message")
	}
}

func TestV1_WhoLeavesSetsTheSenderFree(t *testing.T) {
	b := NewTubeBroker()
	tube := b.Subscribe("orders", Options{Limit: 1, Full: Block})
	b.Publish(Message{Topic: "orders"})
	published := make(chan string, 1)
	go func() { published <- b.Publish(Message{Topic: "orders"}) }()
	time.Sleep(50 * time.Millisecond) // long enough for the sender to get stuck
	notYet(t, published, "a message without room")
	tube.Leave()
	soon(t, published, "the end of Publish")
}

// What v1 cannot do.
func TestV1_AMessageThatFailedIsGone(t *testing.T) {
	b := NewTubeBroker()
	tube := b.Subscribe("orders", Options{})
	b.Publish(Message{Topic: "orders", Body: "a"})
	<-tube.C // and the subscriber crashes
	expect(t, drain(tube))
}
