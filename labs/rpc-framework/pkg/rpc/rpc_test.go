package rpc_test

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"github.com/pushkar1005/system-design-labs/labs/rpc-framework/pkg/rpc"
)

var service = rpc.Service{
	"Add":  rpc.Func(func(_ context.Context, n [2]int) (int, error) { return n[0] + n[1], nil }),
	"Fail": rpc.Func(func(context.Context, any) (any, error) { return nil, errors.New("no luck") }),
	"Odd":  rpc.Func(func(context.Context, any) (any, error) { return make(chan int), nil }),
	"Big":  rpc.Func(func(context.Context, any) (string, error) { return strings.Repeat("x", rpc.MaxBody), nil }),
}

func TestBytesInBytesOut(t *testing.T) {
	got := string(service.Answer(context.Background(), []byte(`{"method":"Add","args":[7,35]}`)))
	if got != `{"result":42}` {
		t.Errorf("got %s", got)
	}
}

// A caller that hears nothing waits for ever, so every mistake has to become a reply.
func TestEveryMistakeBecomesAReply(t *testing.T) {
	for request, want := range map[string]string{
		`{"method":"Add","args":[7,35`:    "not a request",
		`{"method":"Subtract","args":[]}`: `no such function: "Subtract"`,
		`{"method":"Add","args":"seven"}`: "bad arguments",
		`{"method":"Fail","args":null}`:   "no luck",
		`{"method":"Odd","args":null}`:    "unsupported type",
		`{"method":"Big","args":null}`:    "longer than",
	} {
		var reply rpc.Reply
		if err := json.Unmarshal(service.Answer(context.Background(), []byte(request)), &reply); err != nil {
			t.Errorf("%s: the reply is not JSON: %v", request, err)
		}
		if !strings.Contains(reply.Error, want) {
			t.Errorf("%s: got %q, want %q", request, reply.Error, want)
		}
	}
}

// here is a wire without a network.
type here struct{ asked *[]byte }

func (h here) Exchange(ctx context.Context, request []byte) ([]byte, error) {
	*h.asked = request
	return service.Answer(ctx, request), nil
}
func (h here) Close() error { return nil }

func TestCall(t *testing.T) {
	var asked []byte
	client := rpc.Client{Wire: here{&asked}}
	var sum int
	if err := client.Call(context.Background(), "Add", [2]int{7, 35}, &sum); err != nil || sum != 42 {
		t.Errorf("got %d, %v", sum, err)
	}
	if string(asked) != `{"method":"Add","args":[7,35]}` {
		t.Errorf("sent %s", asked)
	}
	if err := client.Call(context.Background(), "Fail", nil, nil); err == nil || err.Error() != "no luck" {
		t.Errorf("got %v", err)
	}
	asked = nil
	if err := client.Call(context.Background(), "Add", strings.Repeat("x", rpc.MaxBody), nil); err != rpc.ErrTooBig || asked != nil {
		t.Errorf("a request that is too big: got %v, and sent %d bytes", err, len(asked))
	}
}
