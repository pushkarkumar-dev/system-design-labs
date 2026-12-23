// Package v3 puts a fence around every call: a call that goes wrong costs only
// the one who made it. The frames and the numbers are those of v2.
//
//   - The caller says how long it waits. When that time is over, the server
//     stops as well.
//   - A panic becomes an error for one caller, and the server goes on.
//   - Every call and every error is counted.
//
// The caller sends the time that is left, and not the moment when it ends: the
// clocks of two machines never show the same time. gRPC does it this way too.
//
// Still missing: a caller that gives up early, before its time is over, does
// not tell the server.
package v3

import (
	"context"
	"fmt"
	"net"
	"sync"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/rpc-framework/pkg/rpc"
	"github.com/pushkar1005/system-design-labs/labs/rpc-framework/pkg/v2"
)

// ── the side that calls ──────────────────────────────────────────────────────

type Client struct{ wire rpc.Wire }

func NewClient(conn net.Conn) Client { return Client{wire: v2.NewWire(conn)} }

// Call is the Call of the other versions, and also says how long it waits.
func (c Client) Call(ctx context.Context, method string, args, result any) error {
	req, err := rpc.NewRequest(method, args)
	if err != nil {
		return err
	}
	if end, ok := ctx.Deadline(); ok {
		left := time.Until(end).Milliseconds()
		req.TimeoutMS = max(1, left) // 0 would mean: take all the time you want
	}
	return rpc.Do(ctx, c.wire, req, result)
}

func (c Client) Close() error { return c.wire.Close() }

// ── the side that is called ──────────────────────────────────────────────────

// Step puts something around a function: before it, after it, or both.
type Step func(rpc.Handler) rpc.Handler

// Server is the server of v2 with three steps around every function.
type Server struct {
	Counter
	service rpc.Service
}

func NewServer(service rpc.Service) *Server {
	s := &Server{}
	s.service = around(service,
		s.Count, // outside, or it never sees a panic
		Recover,
		Limit,
	)
	return s
}

func (s *Server) Serve(conn net.Conn) error { return v2.Serve(conn, s.service) }

// around puts the steps around every function of a service. The first step is
// the outermost one: it sees a call first and its result last.
func around(service rpc.Service, steps ...Step) rpc.Service {
	wrapped := rpc.Service{}
	for name, handle := range service {
		for i := len(steps) - 1; i >= 0; i-- {
			handle = steps[i](handle)
		}
		wrapped[name] = handle
	}
	return wrapped
}

// Limit gives the function the time that its caller still waits. It cannot stop
// the function: nobody can do that in Go. The function has to look at its ctx.
func Limit(next rpc.Handler) rpc.Handler {
	return func(ctx context.Context, req *rpc.Request) (any, error) {
		if req.TimeoutMS > 0 {
			left := time.Duration(req.TimeoutMS) * time.Millisecond
			limited, done := context.WithTimeout(ctx, left)
			defer done()
			ctx = limited
		}
		return next(ctx, req)
	}
}

// Recover turns a panic into an error.
func Recover(next rpc.Handler) rpc.Handler {
	return func(ctx context.Context, req *rpc.Request) (result any, err error) {
		defer func() {
			if p := recover(); p != nil {
				err = fmt.Errorf("panic: %v", p)
			}
		}()
		return next(ctx, req)
	}
}

// Counter has the two numbers that a dashboard shows for every function.
type Counter struct {
	mu     sync.Mutex
	counts map[string]Counts
}

type Counts struct{ Calls, Errors int }

// Count counts a call when it goes in, and an error when it comes out.
func (c *Counter) Count(next rpc.Handler) rpc.Handler {
	return func(ctx context.Context, req *rpc.Request) (any, error) {
		c.add(req.Method, 1, 0)
		result, err := next(ctx, req)
		if err != nil {
			c.add(req.Method, 0, 1)
		}
		return result, err
	}
}

func (c *Counter) add(method string, calls, errors int) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.counts == nil {
		c.counts = map[string]Counts{}
	}
	old := c.counts[method]
	c.counts[method] = Counts{old.Calls + calls, old.Errors + errors}
}

// Of returns the counts of one function.
func (c *Counter) Of(method string) Counts {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.counts[method]
}
