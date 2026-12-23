package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/message-queue/pkg/queue"
)

func start(t *testing.T) (call func(method, path, body string, want int) map[string]any) {
	web := httptest.NewServer(routes(queue.NewManager(queue.RealClock{})))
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

func first(t *testing.T, out map[string]any) map[string]any {
	t.Helper()
	msgs := out["messages"].([]any)
	if len(msgs) != 1 {
		t.Fatalf("%d messages, want 1", len(msgs))
	}
	return msgs[0].(map[string]any)
}

func TestServer_FromSenderToDeadLetter(t *testing.T) {
	call := start(t)
	call("POST", "/queues", `{"name":"dead"}`, 201)
	call("POST", "/queues", `{"name":"orders","maxReceives":2,"deadLetters":"dead"}`, 201)
	id := call("POST", "/queues/orders/messages", `{"body":"a","group":"ada","key":"1"}`, 201)["id"]
	if again := call("POST", "/queues/orders/messages", `{"body":"a","group":"ada","key":"1"}`, 201)["id"]; again != id {
		t.Errorf("the same key gave the IDs %v and %v", id, again)
	}

	for try := 1.0; try <= 2; try++ {
		m := first(t, call("GET", "/queues/orders/messages?max=10", "", 200))
		if m["id"] != id || m["body"] != "a" || m["group"] != "ada" || m["receives"] != try {
			t.Errorf("try %v: %v", try, m)
		}
		if n := call("GET", "/queues/orders/counts", "", 200)["inFlight"]; n != 1.0 {
			t.Errorf("%v messages in flight, want 1", n)
		}
		call("POST", "/queues/orders/messages/"+m["receipt"].(string)+"/visibility", `{"seconds":0}`, 200)
	}
	if msgs := call("GET", "/queues/orders/messages", "", 200)["messages"].([]any); len(msgs) != 0 {
		t.Errorf("after two tries: %v", msgs)
	}
	receipt := first(t, call("GET", "/queues/dead/messages", "", 200))["receipt"].(string)
	call("DELETE", "/queues/dead/messages/"+receipt, "", 200)
	call("DELETE", "/queues/dead/messages/"+receipt, "", 410)
	call("GET", "/health", "", 200)
}

func TestServer_AWorkerCanWait(t *testing.T) {
	call := start(t)
	call("POST", "/queues", `{"name":"orders"}`, 201)
	call("POST", "/queues/orders/messages", `{"body":"later","delaySeconds":0.05}`, 201)
	begin := time.Now()
	first(t, call("GET", "/queues/orders/messages?waitSeconds=20", "", 200))
	if took := time.Since(begin); took > 10*time.Second {
		t.Errorf("the message was ready after 50 ms and came after %v", took)
	}
}

func TestServer_SaysWhatIsWrong(t *testing.T) {
	call := start(t)
	call("POST", "/queues", `{"name":"orders","deadLetters":"nowhere"}`, 400)
	call("POST", "/queues", `{"name":"orders","visibilitySeconds":0}`, 400)
	call("POST", "/queues", `no JSON`, 400)
	call("POST", "/queues", `{"name":"orders"}`, 201)
	call("POST", "/queues", `{"name":"orders"}`, 201) // the same one again
	call("POST", "/queues/orders/messages", `{"body":"`+strings.Repeat("x", 1<<20)+`"}`, 413)
	call("GET", "/queues/orders/messages?max=11", "", 400)
	call("GET", "/queues/orders/messages?max=x", "", 400)
	call("GET", "/queues/nowhere/messages", "", 404)
	call("DELETE", "/queues/orders/messages/x", "", 410)
	call("POST", "/queues/orders/messages/x/visibility", `{"seconds":9}`, 410)
}
