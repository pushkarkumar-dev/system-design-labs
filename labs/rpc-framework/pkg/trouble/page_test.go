package trouble

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net"
	"os"
	"regexp"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/rpc-framework/pkg/rpc"
	"github.com/pushkar1005/system-design-labs/labs/rpc-framework/pkg/stock"
)

// The page of this lab draws a pipe of its own (src/live/labs/rpc-framework/wire.js).
// testdata/page.json says what went through it, and what every caller heard.
// Here the real server gets the same questions, and the real client gets the
// same answers.
type pageCase struct {
	Name     string
	Version  int
	Lump     int  // so many bytes arrive at a time
	Together bool // all calls start at the same moment
	Dark     bool // a function panicked, and the server is gone
	Calls    []struct {
		Method   string
		Args     any
		Patience int // milliseconds, 0 is no limit
		Hears    string
		Says     string // the error, when the server sent it
	}
	Tape []string // ">" and what a caller wrote, "<" and what the server wrote
}

func pageCases(t *testing.T, try func(t *testing.T, c pageCase)) {
	text, err := os.ReadFile("testdata/page.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []pageCase
	if err := json.Unmarshal(text, &cases); err != nil {
		t.Fatal(err)
	}
	if len(cases) < 40 {
		t.Fatalf("only %d cases", len(cases))
	}
	for _, c := range cases {
		for i, message := range c.Tape { // every letter in the file is one byte
			bytes := make([]byte, 0, len(message))
			for _, letter := range message {
				bytes = append(bytes, byte(letter))
			}
			c.Tape[i] = string(bytes)
		}
		t.Run(Versions[c.Version].Name+", "+c.Name, func(t *testing.T) { try(t, c) })
	}
}

// ── the real server ──────────────────────────────────────────────────────────

// questions is a connection that brings the questions of the page and keeps
// what the server writes.
type questions struct {
	net.Conn
	in   []string
	mu   sync.Mutex
	out  []string
	want int
	all  chan struct{} // closed when the last answer is written
}

func (q *questions) Read(p []byte) (int, error) {
	if len(q.in) == 0 {
		select {
		case <-q.all:
		case <-time.After(5 * time.Second):
		}
		return 0, io.EOF
	}
	n := copy(p, q.in[0])
	if q.in[0] = q.in[0][n:]; q.in[0] == "" {
		q.in = q.in[1:]
	}
	return n, nil
}

func (q *questions) Write(p []byte) (int, error) {
	q.mu.Lock()
	defer q.mu.Unlock()
	if q.out = append(q.out, string(p)); len(q.out) == q.want {
		close(q.all)
	}
	return len(p), nil
}

func (q *questions) Close() error { return nil }

// Go says in many ways why something is not JSON. The page knows only one.
var reason = regexp.MustCompile(`not a request: .*`)

func TestTheServerAnswersLikeThePage(t *testing.T) {
	pageCases(t, func(t *testing.T, c pageCase) {
		if c.Dark {
			t.Skip("this panic ends the program, see TestAFunctionPanics")
		}
		q := &questions{all: make(chan struct{})}
		var want []string
		for _, message := range c.Tape {
			if message[0] == '>' {
				q.in = append(q.in, message[1:])
			} else {
				want = append(want, message[1:])
			}
		}
		q.want = len(want)
		walk := func(ctx context.Context) error { // v3 stops a walk that takes too long
			if _, limited := ctx.Deadline(); !limited {
				return nil
			}
			<-ctx.Done()
			return ctx.Err()
		}
		Versions[c.Version].Serve(&rpc.Lumps{Conn: q, Size: c.Lump}, stock.Room{Walk: walk}.Service())

		got := q.out
		if c.Version > 1 { // whoever is done first answers first
			slices.Sort(got)
			slices.Sort(want)
		}
		if len(got) != len(want) {
			t.Fatalf("%d answers, on the page %d\n%q\n%q", len(got), len(want), got, want)
		}
		for i := range got {
			if a, b := reason.ReplaceAllString(got[i], "not a request"), reason.ReplaceAllString(want[i], "not a request"); a != b {
				t.Errorf("answer %d is %q, on the page %q", i+1, got[i], want[i])
			}
		}
	})
}

// ── the real client ──────────────────────────────────────────────────────────

// answers is a connection that brings the answers of the page. Each one arrives
// when everything has been written that was written before it on the page.
type answers struct {
	net.Conn
	t     *testing.T
	tape  []string
	dark  bool
	mu    sync.Mutex
	ready chan string
	rest  string
	wrote chan struct{}
	end   time.Time
}

// How much time is left depends on the clock.
var left = regexp.MustCompile(`.{4}(.{4}.*"timeout_ms":)\d+`)

func (a *answers) Write(p []byte) (int, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if len(a.tape) == 0 {
		if !a.dark {
			a.t.Errorf("a caller writes %q, and nobody does on the page", p)
		}
		return 0, io.ErrClosedPipe
	}
	got, want := left.ReplaceAllString(string(p), "$1"), left.ReplaceAllString(a.tape[0][1:], "$1")
	if got != want {
		a.t.Errorf("a caller writes %q, on the page %q", p, a.tape[0][1:])
	}
	a.tape = a.tape[1:]
	for len(a.tape) > 0 && a.tape[0][0] == '<' {
		a.ready <- a.tape[0][1:]
		a.tape = a.tape[1:]
	}
	if len(a.tape) == 0 {
		close(a.ready)
	}
	a.wrote <- struct{}{}
	return len(p), nil
}

func (a *answers) Read(p []byte) (int, error) {
	if a.rest == "" {
		var late <-chan time.Time
		if !a.end.IsZero() {
			late = time.After(time.Until(a.end))
		}
		select {
		case message, more := <-a.ready:
			if !more {
				return 0, io.EOF
			}
			a.rest = message
		case <-late:
			return 0, os.ErrDeadlineExceeded
		}
	}
	n := copy(p, a.rest)
	a.rest = a.rest[n:]
	return n, nil
}

func (a *answers) SetDeadline(end time.Time) error { a.end = end; return nil }
func (a *answers) Close() error                    { return nil }

func TestTheCallersHearLikeOnThePage(t *testing.T) {
	pageCases(t, func(t *testing.T, c pageCase) {
		conn := &answers{t: t, tape: c.Tape, dark: c.Dark, ready: make(chan string, 1000), wrote: make(chan struct{}, 1000)}
		client := Versions[c.Version].Client(&rpc.Lumps{Conn: conn, Size: c.Lump})

		var all sync.WaitGroup
		for _, call := range c.Calls {
			all.Add(1)
			ask := func() {
				defer all.Done()
				ctx := context.Background()
				if call.Patience > 0 {
					limited, done := context.WithTimeout(ctx, time.Duration(call.Patience)*time.Millisecond)
					defer done()
					ctx = limited
				}
				var result json.RawMessage
				err := client.Call(ctx, call.Method, call.Args, &result)
				hears := string(result)
				if errors.Is(err, context.DeadlineExceeded) || errors.Is(err, os.ErrDeadlineExceeded) {
					hears = "gives up"
				} else if err != nil {
					hears = "an error"
				}
				if hears != call.Hears || call.Says != "" && err.Error() != call.Says {
					t.Errorf("%s(%v): %s, %v. On the page: %s, %s", call.Method, call.Args, hears, err, call.Hears, call.Says)
				}
			}
			// In v0 and v1 the callers stand in line anyway. Since v2 the next one
			// starts as soon as the one before has a number.
			if c.Together && c.Version > 1 {
				go ask()
				<-conn.wrote
			} else {
				ask()
			}
		}
		all.Wait()
		if rest := strings.Join(conn.tape, " "); rest != "" {
			t.Errorf("nobody has written %q", rest)
		}
	})
}
