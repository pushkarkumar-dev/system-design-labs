package pubsub

import (
	"context"
	"testing"
	"time"
)

func newV2(o Options) (*InboxBroker, *Inbox, *clock) {
	c := newClock()
	b := NewInboxBroker(c)
	return b, b.Subscribe("orders", o), c
}

func send(b *InboxBroker, bodies ...string) {
	for _, body := range bodies {
		b.Publish(Message{Topic: "orders", Body: body})
	}
}

func pull(t *testing.T, in *Inbox, want string) Message {
	t.Helper()
	m, ok := in.Pull()
	if !ok || m.Body != want {
		t.Fatalf("got %q (%v), want %q", m.Body, ok, want)
	}
	return m
}

func nothing(t *testing.T, in *Inbox) {
	t.Helper()
	if m, ok := in.Pull(); ok {
		t.Fatalf("got %q, want nothing", m.Body)
	}
}

func TestV2_OnlyDoneCountsAsDelivered(t *testing.T) {
	b, in, _ := newV2(Options{})
	send(b, "a")
	m := pull(t, in, "a")
	if s := in.Stats(); s != (Stats{Open: 1}) {
		t.Errorf("in work: %+v", s)
	}
	if !in.Ack(m) {
		t.Fatal("the answer was refused")
	}
	if s := in.Stats(); s != (Stats{Delivered: 1}) {
		t.Errorf("done: %+v", s)
	}
}

func TestV2_AfterACrashTheMessageComesAgain(t *testing.T) {
	b, in, c := newV2(Options{})
	send(b, "a")
	first := pull(t, in, "a") // and the worker crashes
	c.turn(10*time.Second - time.Nanosecond)
	nothing(t, in)
	c.turn(time.Nanosecond)
	second := pull(t, in, "a")
	if second.ID != first.ID || second.Try != 2 {
		t.Errorf("got try %d of %s, want try 2 of %s", second.Try, second.ID, first.ID)
	}
	if in.Ack(first) || in.Retry(first) || in.GiveUp(first) {
		t.Error("the first worker was too late, and its answer still counted")
	}
	if !in.Ack(second) {
		t.Error("the answer of the second worker was refused")
	}
}

func TestV2_ThePausesAreOneTwoAndFourSeconds(t *testing.T) {
	b, in, c := newV2(Options{})
	b.Publish(Message{Topic: "orders", Body: "bad", Key: "7", Attributes: map[string]string{"type": "order"}})
	begin := c.Now()
	var tries []time.Duration
	for range 100 { // 10 seconds in steps of 100 ms
		if m, ok := in.Pull(); ok {
			tries = append(tries, c.Now().Sub(begin))
			in.Retry(m)
		}
		c.turn(100 * time.Millisecond)
	}
	want := []time.Duration{0, time.Second, 3 * time.Second, 7 * time.Second}
	if len(tries) != 4 || tries[1] != want[1] || tries[2] != want[2] || tries[3] != want[3] {
		t.Errorf("tries at %v, want %v", tries, want)
	}
	if s := in.Stats(); s != (Stats{Retried: 3, Dead: 1}) {
		t.Errorf("%+v", s)
	}
	dead := in.TakeDead()
	expect(t, dead, "bad")
	if m := dead[0]; m.Key != "7" || m.Attributes["type"] != "order" || m.ID == "" || m.Try != 4 {
		t.Errorf("the dead letter has lost something: %+v", m)
	}
	expect(t, in.TakeDead())
}

func TestV2_NobodyWaitsBehindABadMessage(t *testing.T) {
	b, in, c := newV2(Options{Limit: 11})
	send(b, "bad", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10")
	in.Retry(pull(t, in, "bad"))
	expect(t, work(in), "1", "2", "3", "4", "5", "6", "7", "8", "9", "10") // no time has passed
	c.turn(time.Second)
	expect(t, work(in), "bad")
}

func TestV2_FourCrashesAreADeadLetterToo(t *testing.T) {
	b, in, c := newV2(Options{})
	send(b, "bad")
	for range 4 {
		pull(t, in, "bad")
		c.turn(10 * time.Second)
	}
	nothing(t, in)
	expect(t, in.TakeDead(), "bad")
}

func TestV2_GivingUpNeedsNoMoreTries(t *testing.T) {
	b, in, c := newV2(Options{})
	send(b, "bad")
	in.GiveUp(pull(t, in, "bad"))
	c.turn(time.Hour)
	nothing(t, in)
	expect(t, in.TakeDead(), "bad")
}

func TestV2_DropCostsOnlyTheSlowOne(t *testing.T) {
	b, slow, _ := newV2(Options{Limit: 10})
	fast := b.Subscribe("orders", Options{Limit: 10})
	got := 0
	for range 100 {
		send(b, "x")
		got += len(work(fast))
	}
	if s := slow.Stats(); got != 100 || s != (Stats{Open: 10, Dropped: 90}) {
		t.Errorf("fast got %d, slow: %+v", got, s)
	}
}

// A message in work, or one that waits for its next try, needs its place.
func TestV2_BlockWaitsUntilOneIsDone(t *testing.T) {
	b, in, _ := newV2(Options{Limit: 2, Full: Block})
	send(b, "a", "b")
	published := make(chan bool, 1)
	go func() { send(b, "c"); published <- true }()

	in.Retry(pull(t, in, "a"))
	m := pull(t, in, "b")
	notYet(t, published, "a message without room")
	in.Ack(m)
	soon(t, published, "the end of Publish")
	pull(t, in, "c")
}

func TestV2_WhoLeavesSetsTheSenderFree(t *testing.T) {
	b, in, _ := newV2(Options{Limit: 1, Full: Block})
	send(b, "a")
	published := make(chan bool, 1)
	go func() { send(b, "b"); published <- true }()
	notYet(t, published, "a message without room")
	in.Leave()
	soon(t, published, "the end of Publish")
}

// waiting starts a worker that waits. When this function returns, it has
// looked once and found nothing. The queue needs a message in work: the worker
// sets an alarm for it, after it has looked.
func waiting(ctx context.Context, c *clock, in *Inbox) (got chan string) {
	got = make(chan string, 1)
	go func() {
		m, ok := in.Wait(ctx)
		if !ok {
			m.Body = "nothing"
		}
		got <- m.Body
	}()
	<-c.set
	return got
}

func TestV2_AWaitingWorkerWakesUp(t *testing.T) {
	for name, change := range map[string]struct {
		do   func(b *InboxBroker, in *Inbox, c *clock, hangUp func())
		want string
	}{
		"for a new message": {func(b *InboxBroker, _ *Inbox, _ *clock, _ func()) { send(b, "new") }, "new"},
		"for the next try":  {func(_ *InboxBroker, _ *Inbox, c *clock, _ func()) { c.turn(10 * time.Second) }, "in work"},
		"when it hangs up":  {func(_ *InboxBroker, _ *Inbox, _ *clock, hangUp func()) { hangUp() }, "nothing"},
		"when it leaves":    {func(_ *InboxBroker, in *Inbox, _ *clock, _ func()) { in.Leave() }, "nothing"},
	} {
		t.Run(name, func(t *testing.T) {
			b, in, c := newV2(Options{})
			send(b, "in work")
			pull(t, in, "in work")
			ctx, hangUp := context.WithCancel(context.Background())
			defer hangUp()
			got := waiting(ctx, c, in)
			notYet(t, got, "an answer")
			change.do(b, in, c, hangUp)
			if body := soon(t, got, "an answer"); body != change.want {
				t.Errorf("got %q, want %q", body, change.want)
			}
		})
	}
}

// Two things that v2 cannot do.
func TestV2_AFailedMessageIsOvertaken(t *testing.T) {
	b, in, c := newV2(Options{})
	send(b, "order created", "order paid")
	in.Retry(pull(t, in, "order created"))
	expect(t, work(in), "order paid")
	c.turn(time.Second)
	expect(t, work(in), "order created")
}

func TestV2_TwoWorkersOvertakeEachOther(t *testing.T) {
	b, in, _ := newV2(Options{})
	send(b, "order created", "order paid")
	pull(t, in, "order created") // the first worker is still busy with it
	pull(t, in, "order paid")    // the second one has the next one already
}
