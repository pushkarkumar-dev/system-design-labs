package pubsub

import "time"

// NewKeyBroker is v3: v2 with one other function. Messages with the same key
// are delivered in their order: the next one waits until the one before it is
// done. Other keys go on, so two workers still help.
//
// The key could be the number of an order. Then "paid" never comes before
// "created", and a problem with one order does not stop the others.
//
// What is left open: after a dead letter, the next message of its key goes ahead
// without it. And a message can still come twice, in all versions from v2 on.
func NewKeyBroker(clock Clock) *InboxBroker {
	return &InboxBroker{clock: clock, pick: firstOfItsKey}
}

// firstOfItsKey finds the first message that a worker may have now, and that
// has no earlier one with its key.
func firstOfItsKey(open []*item, now time.Time) *item {
	busy := map[string]bool{}
	for _, m := range open {
		if busy[m.Key] {
			continue // an earlier one is not done
		}
		if !m.due.After(now) {
			return m
		}
		if m.Key != "" {
			busy[m.Key] = true
		}
	}
	return nil
}
