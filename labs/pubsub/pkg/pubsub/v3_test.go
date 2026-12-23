package pubsub

import (
	"fmt"
	"math/rand/v2"
	"testing"
	"time"
)

func newV3(o Options) (*InboxBroker, *Inbox, *clock) {
	c := newClock()
	b := NewKeyBroker(c)
	return b, b.Subscribe("orders", o), c
}

func sendKey(b *InboxBroker, key string, bodies ...string) {
	for _, body := range bodies {
		b.Publish(Message{Topic: "orders", Body: body, Key: key})
	}
}

func TestV3_TheNextOfAKeyWaitsUntilTheFirstIsDone(t *testing.T) {
	b, in, _ := newV3(Options{})
	sendKey(b, "7", "7 created", "7 paid")
	sendKey(b, "8", "8 created")
	first := pull(t, in, "7 created")
	pull(t, in, "8 created") // another key goes on
	nothing(t, in)
	in.Ack(first)
	pull(t, in, "7 paid")
}

func TestV3_AFailureHoldsUpItsOwnKeyOnly(t *testing.T) {
	b, in, c := newV3(Options{})
	sendKey(b, "7", "7 created", "7 paid")
	sendKey(b, "8", "8 created", "8 paid")
	in.Retry(pull(t, in, "7 created"))
	expect(t, work(in), "8 created", "8 paid")
	c.turn(time.Second)
	expect(t, work(in), "7 created", "7 paid")
}

func TestV3_WithoutAKeyNobodyWaits(t *testing.T) {
	b, in, _ := newV3(Options{})
	sendKey(b, "", "1", "2", "3")
	pull(t, in, "1")
	pull(t, in, "2")
	pull(t, in, "3")
}

// What v3 cannot do.
func TestV3_AfterADeadLetterTheKeyGoesOnWithoutIt(t *testing.T) {
	b, in, _ := newV3(Options{})
	sendKey(b, "7", "7 created", "7 paid")
	in.GiveUp(pull(t, in, "7 created"))
	expect(t, work(in), "7 paid")
}

// Four workers on one inbox. One answer in four is a failure, one in eight is
// a crash. Whatever happens: the messages of a key are done in their order.
func TestV3_AKeyStaysInOrderWhateverHappens(t *testing.T) {
	const keys, each = 4, 20
	for seed := range uint64(50) {
		random := rand.New(rand.NewPCG(seed, 0))
		b, in, c := newV3(Options{Limit: keys * each})
		for i := range each {
			for k := range keys {
				sendKey(b, fmt.Sprint(k), fmt.Sprint(i))
			}
		}
		var workers [4]*Message
		last := map[string]int{"0": -1, "1": -1, "2": -1, "3": -1}
		for in.Stats().Open > 0 {
			w := random.IntN(len(workers))
			if workers[w] == nil {
				if m, ok := in.Pull(); ok {
					workers[w] = &m
				}
			} else {
				m := *workers[w]
				workers[w] = nil
				switch n := random.IntN(8); {
				case n == 0: // a crash: no answer at all
				case n <= 2:
					in.Retry(m)
				case in.Ack(m):
					var number int
					fmt.Sscan(m.Body, &number)
					if number <= last[m.Key] {
						t.Fatalf("seed %d: key %s did %d after %d", seed, m.Key, number, last[m.Key])
					}
					last[m.Key] = number
				}
			}
			c.turn(time.Duration(random.IntN(500)) * time.Millisecond)
		}
		if s := in.Stats(); s.Delivered+s.Dead != keys*each {
			t.Fatalf("seed %d: some are lost: %+v", seed, s)
		}
	}
}
