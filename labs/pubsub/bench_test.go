// Benchmarks for the versions of the broker. Run them from the root of the
// repo:
//
//	node tools/bench-run.mjs pubsub --machine <name>
//
// The numbers belong to one machine, so there are none here.
package bench_test

import (
	"fmt"
	"testing"

	"github.com/pushkar1005/system-design-labs/labs/pubsub/pkg/pubsub"
)

var message = pubsub.Message{Topic: "orders", Body: "order 7"}

// One message for many subscribers, and all of them take it out. The work
// grows with the number of subscribers in every version.
func BenchmarkOneMessageForAll(b *testing.B) {
	for _, subscribers := range []int{1, 10, 100} {
		name := func(version string) string { return fmt.Sprintf("%s/subscribers-%d", version, subscribers) }

		b.Run(name("v0"), func(b *testing.B) {
			broker := pubsub.NewCallBroker()
			for range subscribers {
				broker.Subscribe("orders", nil, func(pubsub.Message) {})
			}
			b.ResetTimer()
			for range b.N {
				broker.Publish(message)
			}
		})
		b.Run(name("v1"), func(b *testing.B) {
			broker := pubsub.NewTubeBroker()
			var tubes []*pubsub.Tube
			for range subscribers {
				tubes = append(tubes, broker.Subscribe("orders", pubsub.Options{}))
			}
			b.ResetTimer()
			for range b.N {
				broker.Publish(message)
				for _, tube := range tubes {
					<-tube.C
				}
			}
		})
		for version, broker := range map[string]*pubsub.InboxBroker{
			"v2": pubsub.NewInboxBroker(pubsub.RealClock{}),
			"v3": pubsub.NewKeyBroker(pubsub.RealClock{}),
		} {
			var inboxes []*pubsub.Inbox
			for range subscribers {
				inboxes = append(inboxes, broker.Subscribe("orders", pubsub.Options{}))
			}
			b.Run(name(version), func(b *testing.B) {
				for range b.N {
					broker.Publish(message)
					for _, in := range inboxes {
						m, _ := in.Pull()
						in.Ack(m)
					}
				}
			})
		}
	}
}

// What a tube without room costs the sender: with Drop, nearly nothing.
func BenchmarkDrop(b *testing.B) {
	broker := pubsub.NewTubeBroker()
	tube := broker.Subscribe("orders", pubsub.Options{Limit: 1})
	broker.Publish(message)
	b.ResetTimer()
	for range b.N {
		broker.Publish(message)
	}
	if tube.Dropped() != int64(b.N) {
		b.Fatalf("%d messages were dropped, want %d", tube.Dropped(), b.N)
	}
}
