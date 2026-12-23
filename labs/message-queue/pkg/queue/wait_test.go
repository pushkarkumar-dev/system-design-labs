package queue

import (
	"context"
	"testing"
	"time"
)

// waiting starts a worker that waits for a message. When this function
// returns, the worker has looked once and found nothing.
//
// It knows that from the alarms: the worker sets one for the end of its wait,
// and after it has looked, one for the next message that comes back. So the
// queue has to have a hidden message.
func waiting(t *testing.T, ctx context.Context, c *clock, q waitable, wait time.Duration) chan []Message {
	t.Helper()
	got := make(chan []Message, 1)
	go func() { got <- ReceiveWait(ctx, q, 1, wait) }()
	<-c.set
	<-c.set
	return got
}

func answer(t *testing.T, got chan []Message) []Message {
	t.Helper()
	select {
	case msgs := <-got:
		return msgs
	case <-time.After(5 * time.Second): // real time, only when it is broken
		t.Fatal("the worker still waits")
		return nil
	}
}

func stillWaits(t *testing.T, got chan []Message) {
	t.Helper()
	select {
	case msgs := <-got:
		t.Fatalf("the worker got %v already", bodies(msgs))
	default:
	}
}

func queueWithOneHidden() (*GroupQueue, *clock) {
	c := newClock()
	q, _ := newV3(c)
	q.Send("held")
	q.Receive(1)
	return q, c
}

func TestWait_AMessageThatIsThereComesAtOnce(t *testing.T) {
	q, _ := newV3(newClock())
	q.Send("a")
	expect(t, ReceiveWait(context.Background(), q, 1, MaxWait), "a")
}

func TestWait_ANewMessageWakesTheWorkerUp(t *testing.T) {
	q, c := queueWithOneHidden()
	got := waiting(t, context.Background(), c, q, MaxWait)
	q.Send("new")
	expect(t, answer(t, got), "new") // and the clock did not move
}

func TestWait_AMessageThatComesBackWakesTheWorkerUp(t *testing.T) {
	q, c := queueWithOneHidden()
	q.SendWith("later", Options{Delay: 1500 * time.Millisecond})
	got := waiting(t, context.Background(), c, q, MaxWait)
	c.turn(1499 * time.Millisecond)
	stillWaits(t, got)
	c.turn(time.Millisecond)
	expect(t, answer(t, got), "later")
}

func TestWait_AfterTheWaitTheAnswerIsNothing(t *testing.T) {
	q, c := queueWithOneHidden()
	got := waiting(t, context.Background(), c, q, 5*time.Second)
	c.turn(5*time.Second - time.Nanosecond)
	stillWaits(t, got)
	c.turn(time.Nanosecond)
	expect(t, answer(t, got))
}

func TestWait_TwentySecondsAreTheLimit(t *testing.T) {
	q, c := queueWithOneHidden()
	got := waiting(t, context.Background(), c, q, time.Hour)
	c.turn(MaxWait)
	expect(t, answer(t, got))
}

func TestWait_OneMessageGoesToOneOfTwoWorkers(t *testing.T) {
	q, c := queueWithOneHidden()
	first := waiting(t, context.Background(), c, q, MaxWait)
	second := waiting(t, context.Background(), c, q, MaxWait)
	q.Send("new")
	var lucky, other chan []Message
	select {
	case msgs := <-first:
		expect(t, msgs, "new")
		lucky, other = first, second
	case msgs := <-second:
		expect(t, msgs, "new")
		lucky, other = second, first
	case <-time.After(5 * time.Second):
		t.Fatal("nobody got the message")
	}
	c.turn(MaxWait)
	expect(t, answer(t, other))
	stillWaits(t, lucky)
}

func TestWait_AWorkerThatHangsUpTakesNothing(t *testing.T) {
	q, c := queueWithOneHidden()
	ctx, hangUp := context.WithCancel(context.Background())
	got := waiting(t, ctx, c, q, MaxWait)
	hangUp()
	expect(t, answer(t, got))
	q.Send("new")
	expect(t, q.Receive(1), "new")
}

// A message whose group is busy is not hidden, but nobody may have it. The
// worker has to wait for the one before it.
func TestWait_DeletingTheFirstOfAGroupWakesTheWorkerUp(t *testing.T) {
	c := newClock()
	q, _ := newV3(c)
	sendTo(q, "ada", "a1", "a2")
	a1 := q.Receive(1)[0]
	got := waiting(t, context.Background(), c, q, MaxWait)
	q.Delete(a1.Receipt)
	expect(t, answer(t, got), "a2")
}
