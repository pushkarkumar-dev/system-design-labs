package queue

import (
	"fmt"
	"math/rand/v2"
	"testing"
	"time"
)

func newV3(c Clock) (q, dead *GroupQueue) {
	dead = NewGroupQueue(hide, 0, nil, c)
	return NewGroupQueue(hide, 3, dead, c), dead
}

func sendTo(q *GroupQueue, group string, bodies ...string) {
	for _, b := range bodies {
		q.SendWith(b, Options{Group: group})
	}
}

func TestV3_AGroupWaitsForItsFirstMessage(t *testing.T) {
	q, _ := newV3(newClock())
	sendTo(q, "ada", "a1", "a2")
	sendTo(q, "bo", "b1")

	got := q.Receive(10)
	expect(t, got, "a1", "b1") // a2 waits, the other group does not
	expect(t, q.Receive(10))
	q.Delete(got[0].Receipt)
	expect(t, q.Receive(10), "a2")
}

func TestV3_ACrashDoesNotStopTheGroup(t *testing.T) {
	c := newClock()
	q, _ := newV3(c)
	sendTo(q, "ada", "a1", "a2")
	q.Receive(1) // and the worker crashes
	expect(t, q.Receive(1))
	c.turn(hide)
	got := q.Receive(10)
	expect(t, got, "a1") // the same one again, and not a2
	q.Delete(got[0].Receipt)
	expect(t, q.Receive(10), "a2")
}

func TestV3_ADelayHoldsTheWholeGroup(t *testing.T) {
	c := newClock()
	q, _ := newV3(c)
	q.SendWith("a1", Options{Group: "ada", Delay: time.Minute})
	sendTo(q, "ada", "a2")
	expect(t, q.Receive(10))
	c.turn(time.Minute)
	expect(t, q.Receive(10), "a1")
}

func TestV3_WithoutAGroupNobodyWaits(t *testing.T) {
	q, _ := newV3(newClock())
	sendTo(q, "", "1", "2", "3")
	expect(t, q.Receive(1), "1")
	expect(t, q.Receive(10), "2", "3")
}

// What v3 cannot do: the next one goes ahead without the dead letter.
func TestV3_BehindADeadLetterTheGroupGoesOn(t *testing.T) {
	c := newClock()
	q, dead := newV3(c)
	sendTo(q, "ada", "open account", "pay in")
	for range 3 {
		expect(t, q.Receive(10), "open account")
		c.turn(hide)
	}
	expect(t, q.Receive(10), "pay in")
	expect(t, dead.Receive(10), "open account")
}

func TestV3_TheSameKeyIsTheSameMessage(t *testing.T) {
	c := newClock()
	q, _ := newV3(c)
	pay := func() string { return q.SendWith("pay 40", Options{Key: "order-7"}) }

	id := pay()
	if pay() != id {
		t.Error("the second try has another ID")
	}
	got := q.Receive(10)
	expect(t, got, "pay 40")
	q.Delete(got[0].Receipt)

	c.turn(5*time.Minute - time.Nanosecond)
	if pay() != id {
		t.Error("the key was forgotten too early")
	}
	expect(t, q.Receive(10)) // done already, so not again
	c.turn(time.Nanosecond)
	if pay() == id {
		t.Error("after five minutes it is a new message")
	}
	expect(t, q.Receive(10), "pay 40")
}

func TestV3_OtherKeysAndNoKeyAreNewMessages(t *testing.T) {
	c := newClock()
	q, _ := newV3(c)
	for i := range 3 {
		q.SendWith("with a key", Options{Key: fmt.Sprint(i)})
		q.SendWith("without", Options{})
	}
	if n := len(q.Receive(10)); n != 6 {
		t.Errorf("%d messages, want 6", n)
	}
	c.turn(time.Hour)
	q.SendWith("x", Options{Key: "new"})
	if len(q.sent) != 1 || len(q.order) != 1 {
		t.Errorf("old keys stay in memory: %d and %d", len(q.sent), len(q.order))
	}
}

// Many workers, one crash in four, and the time moves on. Whatever happens:
// a group has one message in work at most, and its messages are done in order.
func TestV3_AGroupStaysInOrderWhateverHappens(t *testing.T) {
	for seed := range uint64(50) {
		random := rand.New(rand.NewPCG(seed, 0))
		c := newClock()
		q := NewGroupQueue(hide, 0, nil, c)
		const groups, each = 4, 20
		for i := range each {
			for g := range groups {
				sendTo(q, fmt.Sprint(g), fmt.Sprint(i))
			}
		}
		type job struct {
			Message
			until time.Time
		}
		working := map[string]job{} // group: what a worker has
		done := map[string]int{}
		for finished := 0; finished < groups*each; {
			for _, m := range q.Receive(1 + random.IntN(3)) {
				if j, busy := working[m.Group]; busy && j.until.After(c.Now()) {
					t.Fatalf("seed %d: %s and %s of group %s are out at once", seed, j.Body, m.Body, m.Group)
				}
				working[m.Group] = job{m, c.Now().Add(hide)}
			}
			for g := range groups {
				group := fmt.Sprint(g)
				j, busy := working[group]
				if !busy {
					continue
				}
				if random.IntN(4) == 0 {
					delete(working, group) // this worker has crashed
				} else if q.Delete(j.Receipt) {
					if j.Body != fmt.Sprint(done[group]) {
						t.Fatalf("seed %d: group %s did %s, want %d", seed, group, j.Body, done[group])
					}
					done[group]++
					finished++
					delete(working, group)
				}
			}
			c.turn(time.Duration(random.IntN(20)) * time.Second)
		}
	}
}

func TestManager_Rules(t *testing.T) {
	m := NewManager(newClock())
	create := func(name string, cfg Config) error {
		_, err := m.Create(name, cfg)
		return err
	}
	good := Config{Hide: hide, MaxReceives: 3, DeadLetters: "dead"}
	if create("orders", good) == nil {
		t.Error("the queue for the dead letters does not exist yet")
	}
	if err := create("dead", Config{Hide: hide}); err != nil {
		t.Fatal(err)
	}
	if err := create("orders", good); err != nil {
		t.Fatal(err)
	}
	if err := create("orders", good); err != nil {
		t.Errorf("the same queue again: %v", err)
	}
	if create("orders", Config{Hide: hide}) == nil {
		t.Error("the same name with other settings")
	}
	if create("", Config{Hide: hide}) == nil {
		t.Error("no name")
	}
	if create("x", Config{}) == nil {
		t.Error("no visibility timeout")
	}
	if create("x", Config{Hide: hide, DeadLetters: "dead"}) == nil {
		t.Error("no number of tries")
	}
	if create("x", Config{Hide: hide, MaxReceives: 3, DeadLetters: "orders"}) == nil {
		t.Error("dead letters of dead letters")
	}
	if m.Queue("orders") == nil || m.Queue("x") != nil {
		t.Error("Queue finds the wrong ones")
	}
}
