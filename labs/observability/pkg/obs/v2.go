package obs

import (
	"encoding/json"
	"io"
	"sync"
)

// Log is v2: one line for every request, with the name of the customer.
//
// Now you can search for Fay. But each service writes its own line, and stock
// was never told who is asking. The lines that you find say "2 seconds" in the
// gateway and in orders. The one that matters has no name on it.
//
// And it grows: v0 and v1 stay small forever, here every request costs a line.
type Log struct {
	mu    sync.Mutex
	out   io.Writer
	keep  int
	lines []Request
}

// NewLog writes to out, and keeps the last lines in memory to search in.
func NewLog(out io.Writer, keep int) *Log {
	return &Log{out: out, keep: keep}
}

func (l *Log) Done(r Request) {
	line, _ := json.Marshal(r) // numbers and words: this cannot fail
	l.mu.Lock()
	defer l.mu.Unlock()
	l.out.Write(append(line, '\n'))
	l.lines = append(l.lines, r)
	if len(l.lines) > l.keep {
		l.lines = l.lines[1:]
	}
}

// Match says which lines you are looking for.
type Match func(Request) bool

// Find searches the last lines, the oldest first.
func (l *Log) Find(match Match) []Request {
	l.mu.Lock()
	defer l.mu.Unlock()
	found := []Request{}
	for _, r := range l.lines {
		if match(r) {
			found = append(found, r)
		}
	}
	return found
}
