package queue

import (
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

const hide = 30 * time.Second

// eachVersion runs a test with all four. All of them keep these promises.
func eachVersion(t *testing.T, test func(t *testing.T, q Queue)) {
	c := newClock()
	for name, q := range map[string]Queue{
		"v0": NewPopQueue(),
		"v1": NewHidingQueue(hide, c),
		"v2": NewRetryQueue(hide, 3, NewRetryQueue(hide, 0, nil, c), c),
		"v3": NewGroupQueue(hide, 3, NewGroupQueue(hide, 0, nil, c), c),
	} {
		t.Run(name, func(t *testing.T) { test(t, q) })
	}
}

func bodies(msgs []Message) []string {
	out := []string{}
	for _, m := range msgs {
		out = append(out, m.Body)
	}
	return out
}

// expect checks which messages a worker got.
func expect(t *testing.T, got []Message, want ...string) {
	t.Helper()
	if !slices.Equal(bodies(got), want) {
		t.Fatalf("got %v, want %v", bodies(got), want)
	}
}

func sendAll(q Queue, bodies ...string) {
	for _, b := range bodies {
		q.Send(b)
	}
}

func TestQueue_GivesOutWhatWasSentTheOldestFirst(t *testing.T) {
	eachVersion(t, func(t *testing.T, q Queue) {
		expect(t, q.Receive(10))
		id := q.Send("a")
		sendAll(q, "b", "c", "d")

		first := q.Receive(1)
		expect(t, first, "a")
		if first[0].ID != id {
			t.Fatalf("the ID is %q, want %q", first[0].ID, id)
		}
		expect(t, q.Receive(2), "b", "c")
		expect(t, q.Receive(10), "d")
		expect(t, q.Receive(10))
	})
}

func TestQueue_TwoWorkersNeverGetTheSameMessage(t *testing.T) {
	eachVersion(t, func(t *testing.T, q Queue) {
		const messages = 1000
		var mu sync.Mutex
		seen := map[string]int{}
		var wg sync.WaitGroup
		for w := range 8 {
			wg.Add(1)
			go func() {
				defer wg.Done()
				for i := range messages / 8 {
					q.Send(fmt.Sprintf("%d-%d", w, i))
					for _, m := range q.Receive(3) {
						mu.Lock()
						seen[m.Body]++
						mu.Unlock()
						if !q.Delete(m.Receipt) {
							t.Errorf("%s could not be deleted", m.Body)
						}
					}
				}
			}()
		}
		wg.Wait()
		for _, m := range q.Receive(messages) {
			seen[m.Body]++
		}
		if len(seen) != messages {
			t.Errorf("%d messages came out, want %d", len(seen), messages)
		}
		for body, n := range seen {
			if n != 1 {
				t.Errorf("%s came %d times", body, n)
			}
		}
	})
}

// ── v0 ──────────────────────────────────────────────────────────────────────

func TestV0_ACrashLosesTheMessage(t *testing.T) {
	q := NewPopQueue()
	q.Send("send mail")
	q.Receive(1) // and the worker crashes
	expect(t, q.Receive(1))
}

// ── v1 ──────────────────────────────────────────────────────────────────────

func TestV1_ACrashBringsTheMessageBack(t *testing.T) {
	c := newClock()
	q := NewHidingQueue(hide, c)
	q.Send("send mail")
	first := q.Receive(1)[0] // and the worker crashes

	c.turn(hide - time.Nanosecond)
	expect(t, q.Receive(1))
	c.turn(time.Nanosecond)
	again := q.Receive(1)
	expect(t, again, "send mail")
	if again[0].ID != first.ID || again[0].Receipt == first.Receipt {
		t.Error("want the same ID with a new receipt")
	}
	if first.Receives != 1 || again[0].Receives != 2 {
		t.Errorf("the counts are %d and %d, want 1 and 2", first.Receives, again[0].Receives)
	}
}

func TestV1_ADeletedMessageNeverComesBack(t *testing.T) {
	c := newClock()
	q := NewHidingQueue(hide, c)
	q.Send("a")
	if !q.Delete(q.Receive(1)[0].Receipt) {
		t.Fatal("the worker with the receipt could not delete it")
	}
	c.turn(time.Hour)
	expect(t, q.Receive(1))
}

// slowJobs lets workers send a mail for five minutes. It takes them 40
// seconds, and there is always a free worker.
func slowJobs(q Queue, c *clock) (mails int) {
	type job struct {
		receipt string
		ends    time.Time
	}
	var jobs []job
	for range 30 {
		for _, m := range q.Receive(1) {
			jobs = append(jobs, job{m.Receipt, c.Now().Add(40 * time.Second)})
		}
		c.turn(10 * time.Second)
		for _, j := range jobs {
			if j.ends.Equal(c.Now()) {
				mails++
				q.Delete(j.receipt)
			}
		}
	}
	return mails
}

// The message is hidden for 30 seconds, but the job takes 40. Every worker is
// too late with its delete: the next one has the message already.
func TestV1_ASlowJobIsDoneAgainAndAgain(t *testing.T) {
	c := newClock()
	q := NewHidingQueue(30*time.Second, c)
	q.Send("send mail")
	if n := slowJobs(q, c); n != 9 {
		t.Errorf("%d mails in five minutes, want 9", n)
	}
	c = newClock()
	q = NewHidingQueue(50*time.Second, c)
	q.Send("send mail")
	if n := slowJobs(q, c); n != 1 {
		t.Errorf("hidden for longer than the job: %d mails, want 1", n)
	}
}

func TestV2_ASlowJobIsDoneThreeTimesAndCountsAsFailed(t *testing.T) {
	c := newClock()
	q, dead := newV2(c)
	q.Send("send mail")
	if n := slowJobs(q, c); n != 3 {
		t.Errorf("%d mails, want 3", n)
	}
	expect(t, dead.Receive(10), "send mail")
}

func TestV1_LateButStillTheLastOneWithIt(t *testing.T) {
	c := newClock()
	q := NewHidingQueue(hide, c)
	q.Send("a")
	m := q.Receive(1)[0]
	c.turn(time.Hour) // the time is over, but nobody else took it
	if !q.Delete(m.Receipt) {
		t.Error("the work is done, so the message should be gone")
	}
	expect(t, q.Receive(1))
}

func TestV1_AWorkerCanAskForMoreTime(t *testing.T) {
	c := newClock()
	q := NewHidingQueue(hide, c)
	q.Send("a")
	m := q.Receive(1)[0]
	c.turn(20 * time.Second)
	if !q.ChangeVisibility(m.Receipt, hide) {
		t.Fatal("no more time")
	}
	c.turn(29 * time.Second) // 49 s after it was taken
	expect(t, q.Receive(1))
	c.turn(time.Second)
	expect(t, q.Receive(1), "a")
	if q.ChangeVisibility(m.Receipt, 0) {
		t.Error("the first worker has lost the message and could still change it")
	}
}

func TestV1_AWorkerCanGiveAMessageBack(t *testing.T) {
	q := NewHidingQueue(hide, newClock())
	q.Send("a")
	q.ChangeVisibility(q.Receive(1)[0].Receipt, 0)
	expect(t, q.Receive(1), "a")
}

func TestV1_DeletingOneKeepsTheOrderOfTheOthers(t *testing.T) {
	c := newClock()
	q := NewHidingQueue(hide, c)
	sendAll(q, "0", "1", "2", "3")
	q.Delete(q.Receive(4)[2].Receipt)
	c.turn(hide)
	expect(t, q.Receive(4), "0", "1", "3")
}

func TestV1_AWrongReceiptDeletesNothing(t *testing.T) {
	q := NewHidingQueue(hide, newClock())
	q.Send("a")
	for _, wrong := range []string{"", "x"} {
		if q.Delete(wrong) || q.ChangeVisibility(wrong, hide) {
			t.Errorf("receipt %q was accepted", wrong)
		}
	}
	expect(t, q.Receive(1), "a")
}

func TestV1_AMessageThatAlwaysFailsComesBackForEver(t *testing.T) {
	c := newClock()
	q := NewHidingQueue(hide, c)
	q.Send("poison")
	for range 100 {
		expect(t, q.Receive(1), "poison")
		c.turn(hide)
	}
}

// ── v2 ──────────────────────────────────────────────────────────────────────

func newV2(c Clock) (q, dead *RetryQueue) {
	dead = NewRetryQueue(hide, 0, nil, c)
	return NewRetryQueue(hide, 3, dead, c), dead
}

func TestV2_AfterThreeTriesItIsADeadLetter(t *testing.T) {
	c := newClock()
	q, dead := newV2(c)
	id := q.Send("poison")
	for try := 1; try <= 3; try++ {
		got := q.Receive(1)
		expect(t, got, "poison")
		if got[0].Receives != try {
			t.Errorf("try %d has the count %d", try, got[0].Receives)
		}
		expect(t, dead.Receive(1))
		c.turn(hide)
	}
	q.Send("good")
	expect(t, q.Receive(10), "good")
	letters := dead.Receive(10)
	expect(t, letters, "poison")
	if letters[0].ID != id {
		t.Error("the dead letter has another ID")
	}
	if !dead.Delete(letters[0].Receipt) {
		t.Error("the dead letter could not be deleted")
	}
}

func TestV2_DoneInTheLastTryIsDone(t *testing.T) {
	c := newClock()
	q, dead := newV2(c)
	q.Send("a")
	for range 2 {
		q.Receive(1)
		c.turn(hide)
	}
	q.Delete(q.Receive(1)[0].Receipt)
	c.turn(hide)
	expect(t, q.Receive(1))
	expect(t, dead.Receive(1))
}

// Only handing out counts, not waiting. So these are back, not dead.
func TestV2_ReceivedOnceAndForgottenIsNotDead(t *testing.T) {
	c := newClock()
	q, dead := newV2(c)
	for range 100 {
		q.Send("a")
	}
	q.Receive(100)
	c.turn(time.Hour)
	if n := q.Counts().Ready; n != 100 {
		t.Errorf("%d messages are back, want 100", n)
	}
	if n := len(dead.Receive(100)); n != 0 {
		t.Errorf("%d dead letters, want 0", n)
	}
}

func TestV2_LaterMeansNotOneMomentEarlier(t *testing.T) {
	for _, delay := range []time.Duration{500 * time.Millisecond, 1900 * time.Millisecond, time.Hour} {
		c := newClock()
		q, _ := newV2(c)
		q.SendLater("later", delay)
		q.Send("now")
		got := q.Receive(10)
		expect(t, got, "now") // the one before does not hold it up
		q.Delete(got[0].Receipt)
		c.turn(delay - time.Nanosecond)
		expect(t, q.Receive(10))
		c.turn(time.Nanosecond)
		expect(t, q.Receive(10), "later")
	}
}

func TestV2_CountsSayWhereTheMessagesAre(t *testing.T) {
	c := newClock()
	q, _ := newV2(c)
	sendAll(q, "a", "b", "c")
	q.SendLater("d", time.Minute)
	q.Receive(1)
	if got, want := q.Counts(), (Counts{Ready: 2, InFlight: 1, Delayed: 1}); got != want {
		t.Errorf("got %+v, want %+v", got, want)
	}
	c.turn(time.Hour)
	if got, want := q.Counts(), (Counts{Ready: 4}); got != want {
		t.Errorf("an hour later: got %+v, want %+v", got, want)
	}
}

// Two things that v2 cannot do.
func TestV2_AFailedMessageIsOvertakenByTheNextOne(t *testing.T) {
	c := newClock()
	q, _ := newV2(c)
	sendAll(q, "open account", "pay in")
	q.Receive(1) // and the worker crashes
	expect(t, q.Receive(1), "pay in")
	c.turn(hide)
	expect(t, q.Receive(1), "open account")
}

func TestV2_ASenderThatTriesAgainSendsTwice(t *testing.T) {
	q, _ := newV2(newClock())
	sendAll(q, "pay 40", "pay 40") // the answer to the first call got lost
	expect(t, q.Receive(10), "pay 40", "pay 40")
}
