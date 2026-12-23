package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"dev.pushkar/kafka-lite/pkg/broker"
)

func start(t *testing.T) (call func(method, path, body string, want int) map[string]any) {
	b, err := broker.OpenBroker(t.TempDir(), broker.DefaultConfig())
	if err != nil {
		t.Fatal(err)
	}
	web := httptest.NewServer(routes(b))
	t.Cleanup(func() { web.Close(); b.Close() })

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

func TestServer_FromProducerToSavedPlace(t *testing.T) {
	call := start(t)
	call("POST", "/produce", `{"topic":"orders","message":"a"}`, 201)
	if out := call("POST", "/produce", `{"topic":"orders","message":"b"}`, 201); out["offset"] != 1.0 {
		t.Fatalf("second message: %v", out)
	}
	id := call("POST", "/groups/mail/join", `{"clientId":"java"}`, 201)["memberId"].(string)
	if out := call("GET", "/groups/mail/assignment?memberId="+id, "", 200); len(out["partitions"].([]any)) != 4 {
		t.Fatalf("alone in the group: %v", out)
	}
	msgs := call("GET", "/consume?topic=orders&offset=0", "", 200)["messages"].([]any)
	if len(msgs) != 2 || msgs[1].(map[string]any)["payload"] != "b" {
		t.Fatalf("messages: %v", msgs)
	}
	call("POST", "/groups/mail/heartbeat?memberId="+id, "", 200)
	call("POST", "/groups/mail/commit", `{"memberId":"`+id+`","topic":"orders","offset":2}`, 200)
	if out := call("GET", "/groups/mail/offset?topic=orders", "", 200); out["offset"] != 2.0 {
		t.Fatalf("saved place: %v", out)
	}
	call("GET", "/health", "", 200)
}

func TestServer_SaysWhatIsWrong(t *testing.T) {
	call := start(t)
	call("POST", "/produce", `{"topic":"../out","message":"a"}`, 400)
	call("POST", "/produce", `{"topic":"orders","partition":9}`, 400)
	call("POST", "/produce", `no JSON`, 400)
	call("POST", "/produce", `{"topic":"orders","message":"`+strings.Repeat("x", 1<<20+1)+`"}`, 413)
	call("POST", "/produce", `{"topic":"orders","message":"`+strings.Repeat("x", maxBody)+`"}`, 413)
	call("GET", "/consume?topic=orders&offset=x", "", 400)
	call("GET", "/consume?topic=orders&offset=0", "", 200) // nothing there yet
	call("POST", "/produce", `{"topic":"orders","message":"a"}`, 201)
	call("GET", "/consume?topic=orders&offset=7", "", 416)
	call("GET", "/consume?topic=orders&offset=-1", "", 416)
	call("POST", "/groups/mail/heartbeat?memberId=nobody", "", 409)
	call("GET", "/groups/mail/assignment?memberId=nobody", "", 409)
	call("POST", "/groups/mail/commit", `{"memberId":"nobody","topic":"orders","offset":1}`, 409)
}
