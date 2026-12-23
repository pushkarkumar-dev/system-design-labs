package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

type caller func(method, path, body string, want int) map[string]any

func start(t *testing.T) caller {
	web := httptest.NewServer(routes(newServer()))
	t.Cleanup(web.Close)

	return func(method, path, body string, want int) map[string]any {
		t.Helper()
		req, err := http.NewRequest(method, web.URL+path, strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		if res.StatusCode != want {
			t.Fatalf("%s %s answers %d, want %d", method, path, res.StatusCode, want)
		}
		if want >= 400 {
			return nil
		}
		if kind := res.Header.Get("Content-Type"); kind != "application/json" {
			t.Fatalf("%s %s answers with %q, want JSON", method, path, kind)
		}
		var out map[string]any
		if err := json.NewDecoder(res.Body).Decode(&out); err != nil {
			t.Fatal(err)
		}
		return out
	}
}

func messages(out map[string]any) (all []map[string]any) {
	for _, m := range out["messages"].([]any) {
		all = append(all, m.(map[string]any))
	}
	return all
}

func TestServer_EverySubscriberPullsItsOwnCopy(t *testing.T) {
	call := start(t)
	call("POST", "/subscriptions", `{"name":"mail","topic":"orders"}`, 201)
	call("POST", "/subscriptions", `{"name":"stock","topic":"orders","filter":{"type":"order"}}`, 201)
	for i := range 100 {
		kind := []string{"order", "refund"}[i%2]
		call("POST", "/topics/orders/messages", fmt.Sprintf(`{"body":"%d","attributes":{"type":"%s"}}`, i, kind), 201)
	}
	for name, want := range map[string]int{"mail": 100, "stock": 50} {
		got := 0
		for {
			msgs := messages(call("GET", "/subscriptions/"+name+"/messages", "", 200))
			if len(msgs) == 0 {
				break
			}
			got++
			call("POST", "/subscriptions/"+name+"/ack", fmt.Sprintf(`{"id":%q,"try":1}`, msgs[0]["id"]), 200)
		}
		stats := call("GET", "/subscriptions/"+name+"/stats", "", 200)
		if got != want || stats["delivered"] != float64(want) || stats["dropped"] != 0.0 || stats["open"] != 0.0 {
			t.Errorf("%s pulled %d, want %d; stats %v", name, got, want, stats)
		}
	}
}

func TestServer_ASubscriberThatStartsAgainFindsItsMessages(t *testing.T) {
	call := start(t)
	call("POST", "/subscriptions", `{"name":"mail","topic":"orders"}`, 201)
	call("POST", "/topics/orders/messages", `{"body":"a","key":"7"}`, 201)
	call("POST", "/subscriptions", `{"name":"mail","topic":"orders"}`, 201)
	call("POST", "/subscriptions", `{"name":"mail","topic":"news"}`, 409)

	m := messages(call("GET", "/subscriptions/mail/messages", "", 200))[0]
	if m["body"] != "a" || m["key"] != "7" || m["topic"] != "orders" || m["try"] != 1.0 {
		t.Errorf("%v", m)
	}
	call("POST", "/subscriptions/mail/retry", fmt.Sprintf(`{"id":%q,"try":1}`, m["id"]), 200)
	if s := call("DELETE", "/subscriptions/mail", "", 200); s["open"] != 1.0 {
		t.Errorf("%v", s)
	}
	call("GET", "/subscriptions/mail/messages", "", 404)
}

func TestServer_Pushes(t *testing.T) {
	call := start(t)
	calls := make(chan string, 100)
	subscriber := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var m struct{ Body string }
		if err := json.NewDecoder(r.Body).Decode(&m); err != nil {
			t.Error(err)
		}
		calls <- m.Body
		w.WriteHeader(404)
	}))
	defer subscriber.Close()
	call("POST", "/subscriptions", `{"name":"mail","topic":"orders","pushTo":"`+subscriber.URL+`"}`, 201)
	call("GET", "/subscriptions/mail/messages", "", 409)
	call("POST", "/topics/orders/messages", `{"body":"a"}`, 201)
	select {
	case body := <-calls:
		if body != "a" {
			t.Errorf("got %q", body)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("no call")
	}
	for range 5000 {
		if call("GET", "/subscriptions/mail/stats", "", 200)["dead"] == 1.0 {
			if dead := messages(call("DELETE", "/subscriptions/mail/dead", "", 200)); len(dead) != 1 || dead[0]["body"] != "a" {
				t.Errorf("the box: %v", dead)
			}
			return
		}
		time.Sleep(time.Millisecond)
	}
	t.Fatal("after a 404 there should be a dead letter")
}

func TestServer_AWorkerCanWait(t *testing.T) {
	call := start(t)
	call("POST", "/subscriptions", `{"name":"mail","topic":"orders"}`, 201)
	got := make(chan int, 1)
	go func() { got <- len(messages(call("GET", "/subscriptions/mail/messages?waitSeconds=20", "", 200))) }()
	call("POST", "/topics/orders/messages", `{"body":"a"}`, 201)
	select {
	case n := <-got:
		if n != 1 {
			t.Errorf("%d messages, want 1", n)
		}
	case <-time.After(10 * time.Second):
		t.Error("the message was there, and the worker still waits")
	}
}

func TestServer_SaysWhatIsWrong(t *testing.T) {
	call := start(t)
	call("POST", "/subscriptions", `{"topic":"orders"}`, 400)
	call("POST", "/subscriptions", `{"name":"mail"}`, 400)
	call("POST", "/subscriptions", `{"name":"mail","topic":"orders","whenFull":"explode"}`, 400)
	call("POST", "/subscriptions", `{"name":"mail","topic":"orders","limit":-1}`, 400)
	call("POST", "/subscriptions", `no JSON`, 400)
	call("POST", "/subscriptions", `{"name":"mail","topic":"orders"}`, 201)
	call("POST", "/topics/orders/messages", `{"body":"`+strings.Repeat("x", 1<<20)+`"}`, 413)
	call("GET", "/subscriptions/mail/messages?waitSeconds=x", "", 400)
	call("GET", "/subscriptions/mail/messages?waitSeconds=21", "", 400)
	call("POST", "/subscriptions/mail/ack", `{"id":"unknown","try":1}`, 410)
	call("GET", "/subscriptions/nobody/messages", "", 404)
	call("GET", "/health", "", 200)
}
