// Package pubsub is a small SNS: a sender publishes a message once, and every
// subscriber of the topic gets its own copy.
//
// It exists in four versions, one file each. Each one solves the problem that
// the one before still has:
//
//	v0  the sender hands the message to every subscriber itself
//	v1  every subscriber has a tube, and the sender goes on
//	v2  a message stays in the inbox until the work is done
//	v3  messages with the same key stay in order
//
// push.go sends the messages of an inbox to a web address.
//
// Everything is in memory. When the broker stops, all messages are gone.
package pubsub

import (
	"crypto/rand"
	"encoding/hex"
	"maps"
	"slices"
	"sync"
	"time"
)

// Message is what a sender publishes. The broker fills in the ID, and Try.
type Message struct {
	ID         string            `json:"id"`
	Topic      string            `json:"topic"`
	Body       string            `json:"body"`
	Attributes map[string]string `json:"attributes,omitempty"` // for filters
	Key        string            `json:"key,omitempty"`        // v3: the same key stays in order
	Try        int               `json:"try,omitempty"`        // v2: 1 for the first delivery
}

// copy makes a copy that shares nothing with the original.
func (m Message) copy() Message {
	m.Attributes = maps.Clone(m.Attributes)
	return m
}

// Filter says which messages a subscriber wants. No filter means all.
type Filter func(Message) bool

func (f Filter) wants(m Message) bool { return f == nil || f(m) }

// Options are what a subscriber can choose.
type Options struct {
	Filter
	Limit int    // how many messages may wait, 10 if you don't say
	Full  Policy // what happens to the next one
}

const defaultLimit = 10

// Policy is what the broker does when a subscriber is too slow.
type Policy int

const (
	Drop  Policy = iota // the message is lost for this subscriber, and counted
	Block               // the sender waits until there is room
)

// Clock is the time as the broker sees it. A test passes in a clock that it
// can turn, so no test has to wait.
type Clock interface {
	Now() time.Time
	After(time.Duration) <-chan time.Time
}

// RealClock is the one on the wall.
type RealClock struct{}

func (RealClock) Now() time.Time                         { return time.Now() }
func (RealClock) After(d time.Duration) <-chan time.Time { return time.After(d) }

func newID() string {
	b := make([]byte, 8)
	rand.Read(b) // never fails on the systems that Go supports
	return hex.EncodeToString(b)
}

// topics knows who subscribes to what. All versions use it.
type topics[S comparable] struct {
	mu   sync.Mutex
	subs map[string][]S
}

func (t *topics[S]) add(topic string, sub S) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.subs == nil {
		t.subs = map[string][]S{}
	}
	t.subs[topic] = append(t.subs[topic], sub)
}

func (t *topics[S]) remove(topic string, sub S) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.subs[topic] = slices.DeleteFunc(t.subs[topic], func(s S) bool { return s == sub })
}

// of returns the subscribers of a topic. It is a copy: nobody has to hold the
// lock while the message is on its way.
func (t *topics[S]) of(topic string) []S {
	t.mu.Lock()
	defer t.mu.Unlock()
	return slices.Clone(t.subs[topic])
}
