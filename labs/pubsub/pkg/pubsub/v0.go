package pubsub

import "sync"

// CallBroker is v0: the sender hands the message to one subscriber after the
// other, and waits for each of them.
//
// What is left open: the slowest subscriber decides how fast everybody is. If
// one hangs, the sender hangs too, and the subscribers after it get nothing.
type CallBroker struct {
	subs topics[*handler]
}

type handler struct {
	Filter
	handle func(Message)
}

func NewCallBroker() *CallBroker {
	return &CallBroker{}
}

// Subscribe calls handle for every message. The function that it returns ends
// this.
func (b *CallBroker) Subscribe(topic string, f Filter, handle func(Message)) (leave func()) {
	sub := &handler{f, handle}
	b.subs.add(topic, sub)
	return sync.OnceFunc(func() { b.subs.remove(topic, sub) })
}

func (b *CallBroker) Publish(m Message) string {
	m.ID = newID()
	for _, sub := range b.subs.of(m.Topic) {
		if sub.wants(m) {
			sub.handle(m.copy()) // and wait for it
		}
	}
	return m.ID
}
