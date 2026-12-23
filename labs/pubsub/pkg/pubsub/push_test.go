package pubsub

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

// web is a subscriber on the web that gives the same answer to everything.
func web(t *testing.T, status int) (url string, calls chan Message) {
	calls = make(chan Message, 100)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var m Message
		if err := json.NewDecoder(r.Body).Decode(&m); err != nil || r.Method != http.MethodPost {
			t.Errorf("%s with a body that is no message: %v", r.Method, err)
		}
		calls <- m
		w.Header().Set("Location", "/")
		w.WriteHeader(status)
	}))
	t.Cleanup(server.Close)
	return server.URL, calls
}

func startPush(t *testing.T, url string) (*InboxBroker, *Inbox, *clock) {
	b, in, c := newV3(Options{Limit: 1000})
	ctx, stop := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { Push(ctx, in, Webhook(url)); close(done) }()
	t.Cleanup(func() { stop(); <-done })
	return b, in, c
}

func eventually(t *testing.T, in *Inbox, want Stats) {
	t.Helper()
	for range 5000 {
		if in.Stats() == want {
			return
		}
		time.Sleep(time.Millisecond) // the push runs beside the test
	}
	t.Fatalf("got %+v, want %+v", in.Stats(), want)
}

func TestPush_SendsEveryMessageOnce(t *testing.T) {
	url, calls := web(t, 200)
	b, in, _ := startPush(t, url)
	for range 100 {
		b.Publish(Message{Topic: "orders", Body: "a", Attributes: map[string]string{"type": "order"}})
	}
	for range 100 {
		m := soon(t, calls, "a call")
		if m.Body != "a" || m.Attributes["type"] != "order" || m.Try != 1 {
			t.Fatalf("%+v", m)
		}
	}
	eventually(t, in, Stats{Delivered: 100})
	notYet(t, calls, "call 101")
}

func TestPush_AServerErrorIsWorthAnotherTry(t *testing.T) {
	for _, status := range []int{500, 503, 429} {
		url, calls := web(t, status)
		b, in, c := startPush(t, url)
		send(b, "a")
		soon(t, calls, "the first call")
		for _, pause := range []time.Duration{1, 2, 4} {
			soon(t, c.set, "the pause") // the push waits for the next try now
			notYet(t, calls, "a call without a pause")
			c.turn(pause * time.Second)
			soon(t, calls, "the next call")
		}
		eventually(t, in, Stats{Retried: 3, Dead: 1})
	}
}

func TestPush_OtherErrorsAreFinal(t *testing.T) {
	for _, status := range []int{400, 404, 302} {
		url, calls := web(t, status)
		b, in, _ := startPush(t, url)
		send(b, "a")
		soon(t, calls, "the call")
		eventually(t, in, Stats{Dead: 1})
		notYet(t, calls, "a second call")
	}
}

func TestPush_NoAnswerIsWorthAnotherTry(t *testing.T) {
	server := httptest.NewServer(http.NotFoundHandler())
	server.Close() // nobody is there
	b, in, c := startPush(t, server.URL)
	send(b, "a")
	soon(t, c.set, "the pause")
	if s := in.Stats(); s != (Stats{Open: 1}) {
		t.Errorf("%+v", s)
	}
}
