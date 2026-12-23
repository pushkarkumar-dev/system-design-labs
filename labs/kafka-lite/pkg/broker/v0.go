package broker

import (
	"bytes"
	"sync"
)

// MemLog is v0: a list in memory.
//
// A log is not a queue. Reading takes nothing away, so two readers that both
// start at 0 both get every message.
//
// What is left open: when the process ends, all messages are gone.
type MemLog struct {
	mu       sync.RWMutex
	messages [][]byte
}

func NewMemLog() *MemLog {
	return &MemLog{}
}

func (l *MemLog) Append(payload []byte) (int64, error) {
	l.mu.Lock()
	defer l.mu.Unlock()

	offset := int64(len(l.messages))
	l.messages = append(l.messages, bytes.Clone(payload))
	return offset, nil
}

func (l *MemLog) Read(from int64, max int) ([]Message, error) {
	l.mu.RLock()
	defer l.mu.RUnlock()

	end := int64(len(l.messages))
	if from < 0 || from > end {
		return nil, ErrOffset
	}
	var out []Message
	for n := from; n < end && len(out) < max; n++ {
		out = append(out, Message{n, l.messages[n]})
	}
	return out, nil
}

func (l *MemLog) End() int64 {
	l.mu.RLock()
	defer l.mu.RUnlock()
	return int64(len(l.messages))
}

func (l *MemLog) Close() error { return nil }
