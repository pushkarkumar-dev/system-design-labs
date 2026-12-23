// Package rpc has what all versions share: a call, its reply, and the
// functions that somebody on another machine may call.
//
// Nothing in here knows about the network. How the bytes get to the other side
// and back is the job of v0, v1, v2 and v3.
package rpc

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
)

// MaxBody is the longest message that v1, v2 and v3 take. Without a limit,
// four bytes from a stranger could make us reserve 4 GB.
const MaxBody = 4 << 20

var ErrTooBig = fmt.Errorf("the message is longer than %d bytes", MaxBody)

// Request is a call as it travels: which function, and what to do it with.
type Request struct {
	Method string          `json:"method"`
	Args   json.RawMessage `json:"args"`
	// TimeoutMS says how long the caller still waits. Only v3 sends it.
	TimeoutMS int64 `json:"timeout_ms,omitempty"`
}

// Reply has a result or an error.
type Reply struct {
	Result json.RawMessage `json:"result,omitempty"`
	Error  string          `json:"error,omitempty"`
}

// ── the side that calls ──────────────────────────────────────────────────────

// Wire brings the bytes of a request to the other side, and the bytes of its
// reply back. This is where the versions differ.
type Wire interface {
	Exchange(ctx context.Context, request []byte) ([]byte, error)
	Close() error
}

// Client calls functions on the other side of a Wire.
type Client struct{ Wire }

// Call runs a function on the other side and waits for its result.
func (c Client) Call(ctx context.Context, method string, args, result any) error {
	req, err := NewRequest(method, args)
	if err != nil {
		return err
	}
	return Do(ctx, c.Wire, req, result)
}

// NewRequest packs the arguments of a call.
func NewRequest(method string, args any) (*Request, error) {
	packed, err := json.Marshal(args)
	if err != nil {
		return nil, fmt.Errorf("bad arguments: %w", err)
	}
	return &Request{Method: method, Args: packed}, nil
}

// Do sends a request and takes the reply apart: the result, or the error that
// the other side sent.
func Do(ctx context.Context, wire Wire, req *Request, result any) error {
	request, err := json.Marshal(req)
	if err != nil {
		return err
	}
	if len(request) > MaxBody {
		return ErrTooBig
	}
	body, err := wire.Exchange(ctx, request)
	if err != nil {
		return err
	}
	var reply Reply
	if err := json.Unmarshal(body, &reply); err != nil {
		return fmt.Errorf("not a reply: %w", err)
	}
	if reply.Error != "" {
		return errors.New(reply.Error)
	}
	if result == nil {
		return nil
	}
	return json.Unmarshal(reply.Result, result)
}

// ── the side that is called ──────────────────────────────────────────────────

// Handler does the work of one call.
type Handler func(ctx context.Context, req *Request) (any, error)

// Service knows its functions by name, for example "Stock.Count".
type Service map[string]Handler

// Func makes a Handler from an ordinary Go function: the arguments arrive as
// JSON and become a Go value first. gRPC generates this part from a .proto file.
func Func[A, R any](f func(context.Context, A) (R, error)) Handler {
	return func(ctx context.Context, req *Request) (any, error) {
		var args A
		if err := json.Unmarshal(req.Args, &args); err != nil {
			return nil, fmt.Errorf("bad arguments: %w", err)
		}
		return f(ctx, args)
	}
}

// Answer does one call: the bytes of a request go in, the bytes of a reply come
// out. Whatever goes wrong becomes a reply too, or the caller would wait for ever.
func (s Service) Answer(ctx context.Context, request []byte) []byte {
	result, err := s.run(ctx, request)
	if err != nil {
		return failed(err)
	}
	packed, err := json.Marshal(result)
	if err != nil {
		return failed(err)
	}
	reply, err := json.Marshal(Reply{Result: packed})
	if err != nil {
		return failed(err)
	}
	if len(reply) > MaxBody {
		return failed(ErrTooBig)
	}
	return reply
}

func (s Service) run(ctx context.Context, request []byte) (any, error) {
	var req Request
	if err := json.Unmarshal(request, &req); err != nil {
		return nil, fmt.Errorf("not a request: %w", err)
	}
	handle, ok := s[req.Method]
	if !ok {
		return nil, fmt.Errorf("no such function: %q", req.Method)
	}
	return handle(ctx, &req)
}

func failed(err error) []byte {
	reply, _ := json.Marshal(Reply{Error: err.Error()}) // a string always packs
	return reply
}

// Listen gives every connection its own goroutine. It returns when l is closed.
func Listen(l net.Listener, serve func(net.Conn) error) error {
	for {
		conn, err := l.Accept()
		if err != nil {
			return err
		}
		go serve(conn)
	}
}
