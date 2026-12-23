// Package broker is a small Kafka: a log that many readers share.
//
// It exists in four versions, one file each. Each one solves the problem that
// the one before still has:
//
//	v0  a list in memory
//	v1  one file on the disk
//	v2  many files, each with a small index
//	v3  groups of readers, and the broker keeps their place
package broker

import "errors"

// Message is one entry of a log. Its number never changes.
type Message struct {
	Offset  int64
	Payload []byte
}

// Log is what v0, v1 and v2 have in common. Reading takes nothing away.
type Log interface {
	// Append adds a message at the end and returns its number.
	Append(payload []byte) (int64, error)
	// Read returns up to max messages, starting with the number from.
	Read(from int64, max int) ([]Message, error)
	// End is the number that the next message gets.
	End() int64
	Close() error
}

// ErrOffset means: there is no message with this number, and it is not the
// next one either. The reader has to choose a new place.
var ErrOffset = errors.New("no such offset in this log")
