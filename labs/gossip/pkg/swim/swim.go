// Package swim answers one question: who is in the cluster right now? Nobody has
// the official list. Every node has its own, and they talk.
//
// There are four versions. All of them get the same calls:
//
//	v0.go  GossipNode     Twice a second a node sends its whole list to three
//	                      others. But a dead node stays on the lists for ever.
//	v1.go  CheckNode      Once a second a node asks another one: are you there?
//	                      No answer, not even through two helpers: dead. But a
//	                      node that was only slow is dead for ever too.
//	v2.go  SuspectNode    First there is only a suspicion, and the suspect can
//	                      object. But the whole list travels all the time, also
//	                      when nothing has happened.
//	v3.go  PiggybackNode  Only the news travel. They ride along on the questions
//	                      and answers that go out anyway.
//
// A node has no clock, no network and no goroutine of its own. Somebody gives it
// the time and the messages. In the tests that is a small simulation (sim.go),
// where a minute takes a few milliseconds. In real life it is a UDP socket
// (udp.go).
//
// v1 to v3 follow SWIM, a paper by Das, Gupta and Motivala (2002).
package swim

import (
	"fmt"
	"math/rand/v2"
	"slices"
	"time"
)

const (
	// GossipInterval is how often a node sends its list (v0 to v2).
	GossipInterval = 500 * time.Millisecond
	// Fanout is how many others get it.
	Fanout = 3
	// CheckInterval is how often a node checks another one. The answer has to
	// come before the next check.
	CheckInterval = 1 * time.Second
	// AnswerTime is how long a node waits before it asks the helpers.
	AnswerTime = 200 * time.Millisecond
	// Helpers is how many others try to reach a node that does not answer.
	Helpers = 2
	// SuspectTime is how long a suspect has to object (v2 and v3).
	SuspectTime = 5 * time.Second
	// MaxNews is how many news ride on one message (v3).
	MaxNews = 8
	// ListInterval is how often a node still asks another one for its whole list
	// (v3).
	ListInterval = 10 * time.Second
	// TickInterval is how often a node has to look at the clock.
	TickInterval = 50 * time.Millisecond
)

// Status is what a node believes about another one. A higher one is worse.
type Status int

const (
	Alive Status = iota
	Suspect
	Dead
)

var statusNames = []string{"alive", "suspect", "dead"}

func (s Status) String() string { return statusNames[s] }

// MarshalText writes the status as a word.
func (s Status) MarshalText() ([]byte, error) { return []byte(s.String()), nil }

// UnmarshalText refuses everything that is not a status.
func (s *Status) UnmarshalText(text []byte) error {
	i := slices.Index(statusNames, string(text))
	if i < 0 {
		return fmt.Errorf("no such status: %q", text)
	}
	*s = Status(i)
	return nil
}

// Member is one line of a list.
type Member struct {
	Addr   string `json:"addr"`
	Status Status `json:"status"`
	// Incarnation says how new the line is. Only the node itself raises it, to
	// object when the others think that it is gone.
	Incarnation uint64 `json:"incarnation"`
}

// Message is what nodes send to each other.
type Message struct {
	From   string   `json:"-"`                // the network knows it
	Kind   string   `json:"kind"`             // list, ping, ack, ask, list?
	Seq    uint64   `json:"seq,omitempty"`    // the number of the question
	Target string   `json:"target,omitempty"` // ask: please check this node
	For    string   `json:"for,omitempty"`    // ping, ack: who wants to know
	News   []Member `json:"news,omitempty"`
}

// Send puts a message on the network. It does not say whether it arrives.
type Send func(to string, m Message)

// Node is what all four versions can do. It is not safe for several goroutines.
type Node interface {
	// Join adds a node that is known from the start. One is enough.
	Join(seed string)
	// Tick has to be called every TickInterval.
	Tick(now time.Time)
	Receive(now time.Time, m Message)
	// Members returns the list, sorted by address.
	Members() []Member
	// Member returns one line of it.
	Member(addr string) (m Member, known bool)
}

// New makes a node of one version: "v0", "v1", "v2" or "v3".
func New(version, addr string, send Send, rng *rand.Rand) (Node, error) {
	switch version {
	case "v0":
		return NewGossipNode(addr, send, rng), nil
	case "v1":
		return NewCheckNode(addr, send, rng), nil
	case "v2":
		return NewSuspectNode(addr, send, rng), nil
	case "v3":
		return NewPiggybackNode(addr, send, rng), nil
	}
	return nil, fmt.Errorf("there is no version %q", version)
}
