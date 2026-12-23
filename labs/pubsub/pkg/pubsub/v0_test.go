package pubsub

import (
	"testing"
	"time"
)

func TestV0_TheSlowestDecides(t *testing.T) {
	c := newClock()
	b := NewCallBroker()
	for _, takes := range []time.Duration{10, 10, 200} {
		b.Subscribe("orders", nil, func(Message) { c.turn(takes * time.Millisecond) })
	}
	begin := c.Now()
	for range 5 {
		b.Publish(Message{Topic: "orders"})
	}
	if took := c.Now().Sub(begin); took != 1100*time.Millisecond {
		t.Errorf("5 messages took %v, want 5 times 10 + 10 + 200 ms", took)
	}
}

func TestV0_OneThatHangsStopsEverybody(t *testing.T) {
	b := NewCallBroker()
	hangs, goOn := make(chan bool, 1), make(chan bool)
	b.Subscribe("orders", nil, func(Message) { hangs <- true; <-goOn })
	last := make(chan bool, 1)
	b.Subscribe("orders", nil, func(Message) { last <- true })
	published := make(chan bool, 1)
	go func() {
		b.Publish(Message{Topic: "orders"})
		published <- true
	}()
	soon(t, hangs, "the first call")
	notYet(t, last, "the call of the second subscriber")
	notYet(t, published, "the end of Publish")
	close(goOn)
	soon(t, last, "the call of the second subscriber")
	soon(t, published, "the end of Publish")
}
