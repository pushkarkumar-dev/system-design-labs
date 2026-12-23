package pubsub

import (
	"context"
	"fmt"
	"slices"
	"sync"
	"testing"
	"time"
)

// clock stands still until a test turns it. So a test can wait an hour in no
// time, and it knows exactly when something happens.
type clock struct {
	mu     sync.Mutex
	now    time.Time
	alarms map[chan time.Time]time.Time
	set    chan struct{} // gets one entry for each alarm that somebody sets
}

func newClock() *clock {
	return &clock{
		now:    time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC),
		alarms: map[chan time.Time]time.Time{},
		set:    make(chan struct{}, 1000),
	}
}

func (c *clock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.now
}

func (c *clock) After(d time.Duration) <-chan time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	ring := make(chan time.Time, 1)
	c.alarms[ring] = c.now.Add(d)
	c.set <- struct{}{}
	return ring
}

func (c *clock) turn(d time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.now = c.now.Add(d)
	for ring, at := range c.alarms {
		if !at.After(c.now) {
			ring <- c.now
			delete(c.alarms, ring)
		}
	}
}

// soon waits for something that should happen at once. The real 5 seconds are
// only there for a broken broker.
func soon[T any](t *testing.T, ch <-chan T, what string) T {
	t.Helper()
	select {
	case x := <-ch:
		return x
	case <-time.After(5 * time.Second):
		t.Fatalf("%s did not happen", what)
		panic("not reached")
	}
}

func notYet[T any](t *testing.T, ch <-chan T, what string) {
	t.Helper()
	select {
	case <-ch:
		t.Fatalf("%s happened too early", what)
	default:
	}
}

func bodies(msgs []Message) []string {
	out := []string{}
	for _, m := range msgs {
		out = append(out, m.Body)
	}
	return out
}

func expect(t *testing.T, got []Message, want ...string) {
	t.Helper()
	if !slices.Equal(bodies(got), want) {
		t.Fatalf("got %v, want %v", bodies(got), want)
	}
}

// drain takes everything out of a tube that is there now.
func drain(tube *Tube) (msgs []Message) {
	for {
		select {
		case m := <-tube.C:
			msgs = append(msgs, m)
		default:
			return msgs
		}
	}
}

// work pulls everything that is there now, and all of it works.
func work(in *Inbox) (msgs []Message) {
	for {
		m, ok := in.Pull()
		if !ok {
			return msgs
		}
		in.Ack(m)
		msgs = append(msgs, m)
	}
}

// one hides the differences between the versions from the tests that all of
// them have to pass.
type one struct {
	publish   func(Message) string
	subscribe func(topic string, f Filter) (take func() []Message, leave func())
}

func eachVersion(t *testing.T, test func(t *testing.T, b one)) {
	v0, v1 := NewCallBroker(), NewTubeBroker()
	inbox := func(b *InboxBroker) one {
		return one{b.Publish, func(topic string, f Filter) (func() []Message, func()) {
			in := b.Subscribe(topic, Options{Filter: f})
			return func() []Message { return work(in) }, in.Leave
		}}
	}
	for name, b := range map[string]one{
		"v0": {v0.Publish, func(topic string, f Filter) (func() []Message, func()) {
			var got []Message
			leave := v0.Subscribe(topic, f, func(m Message) { got = append(got, m) })
			return func() []Message { all := got; got = nil; return all }, leave
		}},
		"v1": {v1.Publish, func(topic string, f Filter) (func() []Message, func()) {
			tube := v1.Subscribe(topic, Options{Filter: f})
			return func() []Message { return drain(tube) }, tube.Leave
		}},
		"v2": inbox(NewInboxBroker(newClock())),
		"v3": inbox(NewKeyBroker(newClock())),
	} {
		t.Run(name, func(t *testing.T) { test(t, b) })
	}
}

func TestBroker_EverySubscriberGetsEveryMessage(t *testing.T) {
	eachVersion(t, func(t *testing.T, b one) {
		mail, _ := b.subscribe("orders", nil)
		stock, _ := b.subscribe("orders", nil)
		other, _ := b.subscribe("news", nil)

		first := b.publish(Message{Topic: "orders", Body: "a"})
		second := b.publish(Message{Topic: "orders", Body: "b"})
		if first == second || first == "" {
			t.Errorf("the IDs are %q and %q", first, second)
		}
		got := mail()
		expect(t, got, "a", "b")
		if got[0].ID != first || got[1].ID != second {
			t.Error("the subscriber sees other IDs than the sender")
		}
		expect(t, stock(), "a", "b")
		expect(t, other())
	})
}

func TestBroker_ACopyIsReallyACopy(t *testing.T) {
	eachVersion(t, func(t *testing.T, b one) {
		mail, _ := b.subscribe("orders", nil)
		stock, _ := b.subscribe("orders", nil)
		attributes := map[string]string{"type": "order"}
		b.publish(Message{Topic: "orders", Attributes: attributes})
		attributes["type"] = "changed by the sender"
		mail()[0].Attributes["type"] = "changed by mail"
		if got := stock()[0].Attributes["type"]; got != "order" {
			t.Errorf("stock sees %q", got)
		}
	})
}

func TestBroker_AFilterLetsSomeThrough(t *testing.T) {
	eachVersion(t, func(t *testing.T, b one) {
		big, _ := b.subscribe("orders", func(m Message) bool { return m.Attributes["size"] == "big" })
		b.publish(Message{Topic: "orders", Body: "a", Attributes: map[string]string{"size": "big"}})
		b.publish(Message{Topic: "orders", Body: "b", Attributes: map[string]string{"size": "small"}})
		b.publish(Message{Topic: "orders", Body: "c"})
		expect(t, big(), "a")
	})
}

func TestBroker_WhoLeavesGetsNothingMore(t *testing.T) {
	eachVersion(t, func(t *testing.T, b one) {
		mail, leave := b.subscribe("orders", nil)
		stock, _ := b.subscribe("orders", nil)
		b.publish(Message{Topic: "orders", Body: "a"})
		leave()
		leave() // twice is fine
		b.publish(Message{Topic: "orders", Body: "b"})
		expect(t, mail(), "a")
		expect(t, stock(), "a", "b")
	})
}

func TestBroker_WithoutSubscribersTheMessageIsGone(t *testing.T) {
	eachVersion(t, func(t *testing.T, b one) {
		b.publish(Message{Topic: "orders", Body: "too early"})
		mail, _ := b.subscribe("orders", nil)
		expect(t, mail())
	})
}

func TestBroker_ManySendersAtOnce(t *testing.T) {
	run := func(t *testing.T, publish func(Message) string, in chan Message) {
		var wg sync.WaitGroup
		for s := range 8 {
			wg.Add(1)
			go func() {
				defer wg.Done()
				for i := range 50 {
					publish(Message{Topic: "orders", Body: fmt.Sprintf("%d-%d", s, i)})
				}
			}()
		}
		seen := map[string]int{}
		for range 8 * 50 {
			seen[soon(t, in, "the next message").Body]++
		}
		wg.Wait()
		if len(seen) != 8*50 {
			t.Errorf("%d different messages, want 400", len(seen))
		}
	}
	t.Run("v1", func(t *testing.T) {
		b := NewTubeBroker()
		tube := b.Subscribe("orders", Options{Full: Block})
		run(t, b.Publish, tube.in)
	})
	t.Run("v2", func(t *testing.T) {
		b := NewInboxBroker(RealClock{})
		in := b.Subscribe("orders", Options{Full: Block})
		out := make(chan Message)
		ctx, stop := context.WithCancel(context.Background())
		defer stop()
		for range 3 {
			go func() {
				for {
					m, ok := in.Wait(ctx)
					if !ok {
						return
					}
					in.Ack(m)
					out <- m
				}
			}()
		}
		run(t, b.Publish, out)
	})
}
