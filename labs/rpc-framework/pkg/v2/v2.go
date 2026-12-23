// Package v2 gives every call a number, and the reply carries the same number.
//
//	┌───────────┬───────────┬─────────────────────┐
//	│ length(4) │ number(4) │ body (length bytes) │
//	└───────────┴───────────┴─────────────────────┘
//
// Now many calls share one connection, and the replies may come back in any
// order. A reply that nobody waits for any more is thrown away.
//
// HTTP/2 does the same for gRPC: a length and a stream number stand in front of
// every piece.
//
// Two problems are left. Both are calls that go wrong, and others pay for them:
//
//   - When a caller gives up, the server does not hear of it. It works on for
//     nobody.
//   - When a function panics, the whole server ends, with everybody's calls.
//
// v3 puts a fence around every call.
package v2

import (
	"context"
	"encoding/binary"
	"errors"
	"io"
	"net"
	"sync"
	"sync/atomic"

	"github.com/pushkar1005/system-design-labs/labs/rpc-framework/pkg/rpc"
)

const headerSize = 8

// ErrGone does not say that nothing happened. The server may have done the
// work, and only the reply got lost.
var ErrGone = errors.New("the connection ended before the reply came")

// writeFrame hands over the whole frame in one Write. A connection finishes one
// Write before it starts the next, so the frames of two calls never mix.
func writeFrame(w io.Writer, number uint32, body []byte) error {
	frame := make([]byte, headerSize+len(body))
	size := uint32(len(body))
	binary.BigEndian.PutUint32(frame[0:4], size)
	binary.BigEndian.PutUint32(frame[4:8], number)
	copy(frame[headerSize:], body)
	_, err := w.Write(frame)
	return err
}

func readFrame(r io.Reader) (number uint32, body []byte, err error) {
	header := make([]byte, headerSize)
	if _, err = io.ReadFull(r, header); err != nil {
		return 0, nil, err
	}
	size := binary.BigEndian.Uint32(header[0:4])
	number = binary.BigEndian.Uint32(header[4:8])
	if size > rpc.MaxBody {
		return 0, nil, rpc.ErrTooBig
	}
	body = make([]byte, size)
	_, err = io.ReadFull(r, body)
	return number, body, err
}

// Serve gives every call its own goroutine. Whoever is done first replies first.
func Serve(conn net.Conn, service rpc.Service) error {
	defer conn.Close()
	ctx, hangUp := context.WithCancel(context.Background())
	defer hangUp() // nobody is left who could hear a reply
	for {
		number, request, err := readFrame(conn)
		if err != nil {
			return err
		}
		go func() {
			reply := service.Answer(ctx, request)
			writeFrame(conn, number, reply) // when this fails, readFrame fails too
		}()
	}
}

// Wire is the caller's end of the connection. Many calls can use it at once.
type Wire struct {
	conn net.Conn
	last atomic.Uint32
	open openCalls
}

func NewClient(conn net.Conn) rpc.Client { return rpc.Client{Wire: NewWire(conn)} }

func NewWire(conn net.Conn) *Wire {
	w := &Wire{conn: conn}
	w.open.replies = make(map[uint32]chan []byte)
	go w.readReplies()
	return w
}

// Exchange sends a request and waits for the reply with the same number.
func (w *Wire) Exchange(ctx context.Context, request []byte) ([]byte, error) {
	number := w.last.Add(1)
	reply := w.open.add(number) // first the note, then the call: a reply can be quick
	defer w.open.take(number)

	err := writeFrame(w.conn, number, request)
	if err != nil {
		return nil, err
	}
	select {
	case body, ok := <-reply:
		if !ok {
			return nil, ErrGone
		}
		return body, nil
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

// readReplies gives every reply to the call with its number.
func (w *Wire) readReplies() {
	for {
		number, body, err := readFrame(w.conn)
		if err != nil {
			w.open.end()
			return
		}
		reply := w.open.take(number)
		if reply != nil {
			reply <- body
		}
	}
}

func (w *Wire) Close() error { return w.conn.Close() }

// openCalls is the list of calls that wait for a reply.
//
// Only the one who takes a call off the list may answer it. So every call gets
// at most one answer, and answering never has to wait.
type openCalls struct {
	mu      sync.Mutex
	replies map[uint32]chan []byte
	ended   bool
}

func (o *openCalls) add(number uint32) chan []byte {
	o.mu.Lock()
	defer o.mu.Unlock()
	reply := make(chan []byte, 1)
	if o.ended {
		close(reply)
		return reply
	}
	o.replies[number] = reply
	return reply
}

// take returns nil when nobody waits for this number any more.
func (o *openCalls) take(number uint32) chan []byte {
	o.mu.Lock()
	defer o.mu.Unlock()
	reply := o.replies[number]
	delete(o.replies, number)
	return reply
}

// end tells everybody who waits that no reply will come.
func (o *openCalls) end() {
	o.mu.Lock()
	defer o.mu.Unlock()
	o.ended = true
	for number, reply := range o.replies {
		delete(o.replies, number)
		close(reply)
	}
}
