package v3

import (
	"context"
	"encoding/json"
	"net"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/rpc-framework/pkg/rpc"
)

var background = context.Background()

func start(t *testing.T, service rpc.Service) (*Server, Client) {
	here, there := net.Pipe()
	server := NewServer(service)
	go server.Serve(there)
	client := NewClient(here)
	t.Cleanup(func() { client.Close() })
	return server, client
}

// The website asks the shop, and the shop asks the stock room. The stock room
// knows how long the website waits, though nobody told it directly.
func TestTheTimeGoesOnToTheNextServer(t *testing.T) {
	const wait = time.Hour
	left := make(chan time.Duration, 1)
	_, room := start(t, rpc.Service{"Room.Count": func(ctx context.Context, _ *rpc.Request) (any, error) {
		end, _ := ctx.Deadline()
		left <- time.Until(end)
		return 3, nil
	}})
	_, shop := start(t, rpc.Service{"Shop.Count": func(ctx context.Context, _ *rpc.Request) (any, error) {
		var n int
		return n, room.Call(ctx, "Room.Count", nil, &n)
	}})
	ctx, done := context.WithTimeout(background, wait)
	defer done()
	if err := shop.Call(ctx, "Shop.Count", nil, nil); err != nil {
		t.Fatal(err)
	}
	if got := <-left; got > wait || got < wait-time.Minute {
		t.Errorf("the stock room has %v left", got)
	}
}

func TestWithoutADeadlineThereIsNoLimit(t *testing.T) {
	_, client := start(t, rpc.Service{"Limited": func(ctx context.Context, _ *rpc.Request) (any, error) {
		_, limited := ctx.Deadline()
		return limited, nil
	}})
	limited := true
	if err := client.Call(background, "Limited", nil, &limited); err != nil || limited {
		t.Errorf("limited: %v, %v", limited, err)
	}
}

// catch keeps the request and never replies.
type catch struct{ request *rpc.Request }

func (c catch) Exchange(_ context.Context, request []byte) ([]byte, error) {
	return []byte(`{}`), json.Unmarshal(request, c.request)
}
func (c catch) Close() error { return nil }

// Half a millisecond left is 0 whole milliseconds, and 0 means "no limit".
func TestAlmostNoTimeIsNotNoLimit(t *testing.T) {
	ctx, done := context.WithDeadline(background, time.Now().Add(-time.Second))
	defer done()
	var sent rpc.Request
	Client{wire: catch{&sent}}.Call(ctx, "Stock.CountAll", nil, nil)
	if sent.TimeoutMS != 1 {
		t.Errorf("sent timeout_ms = %d", sent.TimeoutMS)
	}
}

func TestAPanicIsAnErrorAndIsCounted(t *testing.T) {
	server, client := start(t, rpc.Service{
		"Break": func(context.Context, *rpc.Request) (any, error) { panic("shelf 7 is not there") },
		"Work":  func(context.Context, *rpc.Request) (any, error) { return 1, nil },
	})
	for range 3 {
		if err := client.Call(background, "Break", nil, nil); err == nil || err.Error() != "panic: shelf 7 is not there" {
			t.Errorf("the caller got %v", err)
		}
	}
	if err := client.Call(background, "Work", nil, nil); err != nil {
		t.Errorf("a call after the panics: %v", err)
	}
	if got := server.Of("Break"); got != (Counts{Calls: 3, Errors: 3}) {
		t.Errorf("Break: %+v", got)
	}
	if got := server.Of("Work"); got != (Counts{Calls: 1}) {
		t.Errorf("Work: %+v", got)
	}
}

func TestTheFirstStepIsTheOutermostAndTheRequestStaysWhole(t *testing.T) {
	var order []string
	step := func(name string) Step {
		return func(next rpc.Handler) rpc.Handler {
			return func(ctx context.Context, req *rpc.Request) (any, error) {
				order = append(order, name+" in")
				defer func() { order = append(order, name+" out") }()
				return next(ctx, req)
			}
		}
	}
	service := around(rpc.Service{"Echo": func(_ context.Context, req *rpc.Request) (any, error) { return req.Args, nil }}, step("A"), step("B"))
	reply := service.Answer(background, []byte(`{"method":"Echo","args":[7,35]}`))
	if string(reply) != `{"result":[7,35]}` {
		t.Errorf("the arguments got lost on the way: %s", reply)
	}
	if want := []string{"A in", "B in", "B out", "A out"}; !slices.Equal(order, want) {
		t.Errorf("got %s", strings.Join(order, ", "))
	}
}
