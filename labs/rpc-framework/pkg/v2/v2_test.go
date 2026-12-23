package v2

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/rpc-framework/pkg/rpc"
)

// patient is the time that every call in these tests has. None of them needs it:
// with it, a reply that never comes is an error and not a test that hangs.
func patient(t *testing.T) context.Context {
	ctx, done := context.WithTimeout(context.Background(), 5*time.Second)
	t.Cleanup(done)
	return ctx
}

func TestTheBytesOnTheWire(t *testing.T) {
	var wire bytes.Buffer
	writeFrame(&wire, 7, []byte("tea"))
	if want := []byte{0, 0, 0, 3, 0, 0, 0, 7, 't', 'e', 'a'}; !bytes.Equal(wire.Bytes(), want) {
		t.Errorf("got %v, want %v", wire.Bytes(), want)
	}
	number, body, err := readFrame(&wire)
	if number != 7 || string(body) != "tea" || err != nil {
		t.Errorf("read %d, %q, %v", number, body, err)
	}
	if _, _, err := readFrame(strings.NewReader(`{"method`)); err != rpc.ErrTooBig {
		t.Errorf("text instead of a header: got %v", err)
	}
}

// replies collects what n calls get, by the letter that each of them sent.
func replies(ctx context.Context, w *Wire, letters string) map[string]string {
	var mu sync.Mutex
	var all sync.WaitGroup
	got := map[string]string{}
	for _, l := range letters {
		all.Add(1)
		go func() {
			defer all.Done()
			body, err := w.Exchange(ctx, []byte(string(l)))
			mu.Lock()
			defer mu.Unlock()
			got[string(l)] = fmt.Sprint(string(body), err)
		}()
	}
	all.Wait()
	return got
}

func TestEveryReplyFindsItsCallInAnyOrder(t *testing.T) {
	here, there := net.Pipe()
	defer there.Close()
	go func() {
		type call struct {
			number uint32
			body   []byte
		}
		var calls []call
		for range 3 {
			number, body, _ := readFrame(there)
			calls = append(calls, call{number, body})
		}
		for i := 2; i >= 0; i-- { // the last one first
			writeFrame(there, calls[i].number, bytes.ToUpper(calls[i].body))
		}
	}()
	got := replies(patient(t), NewWire(here), "abc")
	for l, want := range map[string]string{"a": "A<nil>", "b": "B<nil>", "c": "C<nil>"} {
		if got[l] != want {
			t.Errorf("%s got %s", l, got[l])
		}
	}
}

func TestALateReplyIsThrownAway(t *testing.T) {
	here, there := net.Pipe()
	defer there.Close()
	w := NewWire(here)
	ctx, giveUp := context.WithCancel(patient(t))
	go func() {
		first, _, _ := readFrame(there)
		giveUp()
		second, _, _ := readFrame(there)
		writeFrame(there, first, []byte("late"))
		writeFrame(there, second, []byte("right"))
	}()
	if _, err := w.Exchange(ctx, nil); err != context.Canceled {
		t.Errorf("the first call got %v", err)
	}
	if body, err := w.Exchange(patient(t), nil); string(body) != "right" || err != nil {
		t.Errorf("the second call got %q, %v", body, err)
	}
	if n := len(w.open.replies); n != 0 {
		t.Errorf("%d calls are still on the list", n)
	}
}

// A server that never replies must not fill the list with calls that nobody
// waits for any more.
func TestACallThatGaveUpIsOffTheList(t *testing.T) {
	here, there := net.Pipe()
	defer there.Close()
	go io.Copy(io.Discard, there)
	w := NewWire(here)
	ctx, giveUp := context.WithCancel(patient(t))
	giveUp()
	for range 100 {
		w.Exchange(ctx, nil)
	}
	if n := len(w.open.replies); n != 0 {
		t.Errorf("%d calls are still on the list", n)
	}
}

// slowWrite is a connection whose Write returns only when the reply to it is
// already here and read. On a quick network that happens now and then.
type slowWrite struct {
	net.Conn
	answered chan struct{}
}

func (s slowWrite) Write(p []byte) (int, error) {
	n, err := s.Conn.Write(p)
	<-s.answered
	return n, err
}

func TestAReplyMayBeQuickerThanWrite(t *testing.T) {
	here, there := net.Pipe()
	defer there.Close()
	answered := make(chan struct{})
	go func() {
		number, _, _ := readFrame(there)
		writeFrame(there, number, []byte("quick"))
		// Nobody has the number 0. When this one is read, the reply before it is delivered.
		writeFrame(there, 0, nil)
		writeFrame(there, 0, nil)
		close(answered)
	}()
	w := NewWire(slowWrite{here, answered})
	body, err := w.Exchange(patient(t), nil)
	if string(body) != "quick" || err != nil {
		t.Errorf("got %q, %v", body, err)
	}
}

// Everybody who waits hears about the end, no matter who ends it, and so does
// everybody who comes later.
func TestNobodyWaitsForEver(t *testing.T) {
	for who, end := range map[string]func(here *Wire, there net.Conn){
		"the caller": func(here *Wire, _ net.Conn) { here.Close() },
		"the server": func(_ *Wire, there net.Conn) { there.Close() },
	} {
		for range 50 {
			here, there := net.Pipe()
			w := NewWire(here)
			go func() {
				for range 8 {
					readFrame(there)
				}
				end(w, there)
			}()
			for l, got := range replies(patient(t), w, "abcdefgh") {
				if got != fmt.Sprint("", ErrGone) {
					t.Fatalf("%s ends it: call %s got %s", who, l, got)
				}
			}
			if _, err := w.Exchange(patient(t), nil); err == nil {
				t.Fatalf("%s ends it: a later call got no error", who)
			}
		}
	}
}

// Fifty callers send long messages over one connection. If two frames mixed,
// the server would read text where a length has to be.
func TestLongFramesDoNotMix(t *testing.T) {
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer l.Close()
	echo := rpc.Service{"Echo": rpc.Func(func(_ context.Context, s string) (string, error) { return s, nil })}
	go rpc.Listen(l, func(c net.Conn) error { return Serve(c, echo) })
	conn, err := net.Dial("tcp", l.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	client := NewClient(conn)
	defer client.Close()

	var all sync.WaitGroup
	for i := range 50 {
		all.Add(1)
		go func() {
			defer all.Done()
			sent, got := strings.Repeat(string(rune('A'+i)), 100_000+i), ""
			err := client.Call(patient(t), "Echo", sent, &got)
			if err != nil || got != sent {
				t.Errorf("caller %d: %d of %d bytes came back, %v", i, len(got), len(sent), err)
			}
		}()
	}
	all.Wait()
}

// The end of a connection ends the work of its calls.
func TestTheServerStopsWhenTheCallerIsGone(t *testing.T) {
	here, there := net.Pipe()
	started, ended := make(chan struct{}), make(chan error)
	service := rpc.Service{"Wait": func(ctx context.Context, _ *rpc.Request) (any, error) {
		close(started)
		<-ctx.Done()
		ended <- ctx.Err()
		return nil, ctx.Err()
	}}
	go Serve(there, service)
	client := NewClient(here)
	go client.Call(patient(t), "Wait", nil, nil)
	<-started
	client.Close()
	if err := <-ended; !errors.Is(err, context.Canceled) {
		t.Errorf("got %v", err)
	}
}
