// Package queue is a small SQS: jobs wait in a queue until a worker is done
// with them.
//
// It exists in four versions, one file each. Each one solves the problem that
// the one before still has:
//
//	v0  a message leaves the queue when a worker takes it
//	v1  it is only hidden, and gone when the worker says "done"
//	v2  after too many tries it goes to the dead letters
//	v3  messages of one group stay in order, and a sender may repeat itself
//
// Long polling (wait.go) works with every version from v1 on.
package queue

import (
	"crypto/rand"
	"encoding/hex"
	"time"
)

// Queue is what all versions have in common.
type Queue interface {
	Send(body string) (id string)
	Receive(max int) []Message
	Delete(receipt string) bool
}

// Message is what a worker gets.
type Message struct {
	ID       string
	Body     string
	Group    string // v3: messages of one group stay in order
	Receipt  string // the worker needs it to delete the message
	Receives int    // how often it was handed out, this time included
}

// Clock is the time as a queue sees it. A test passes in a clock that it can
// turn, so no test has to wait.
type Clock interface {
	Now() time.Time
	After(time.Duration) <-chan time.Time
}

// RealClock is the one on the wall.
type RealClock struct{}

func (RealClock) Now() time.Time                         { return time.Now() }
func (RealClock) After(d time.Duration) <-chan time.Time { return time.After(d) }

func newID() string {
	b := make([]byte, 16)
	rand.Read(b) // never fails on the systems that Go supports
	return hex.EncodeToString(b)
}
