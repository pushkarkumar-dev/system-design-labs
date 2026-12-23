package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/pushkar1005/system-design-labs/labs/stream-processor/pkg/stream"
)

func start(t *testing.T) (call func(method, path, body string, want int) string) {
	web := httptest.NewServer(routes())
	t.Cleanup(web.Close)

	return func(method, path, body string, want int) string {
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
		text, err := io.ReadAll(res.Body)
		if err != nil {
			t.Fatal(err)
		}
		if res.StatusCode != want {
			t.Fatalf("%s %s answers %d %s, want %d", method, path, res.StatusCode, text, want)
		}
		if kind := res.Header.Get("Content-Type"); want == 200 && kind != "application/json" {
			t.Fatalf("%s %s answers with %q, want JSON", method, path, kind)
		}
		return strings.TrimSpace(string(text))
	}
}

func TestServer_AddsUpTheExample(t *testing.T) {
	call := start(t)
	for range 2 { // PUT starts again from nothing
		call("PUT", "/streams/sales", `{"sizeSeconds":60,"lagSeconds":5}`, 200)
		sums, late := []int64{}, []int64{}
		for _, a := range stream.Example {
			body, err := json.Marshal(map[string]any{"events": []stream.Event{a.Event}})
			if err != nil {
				t.Fatal(err)
			}
			var out added
			if err := json.Unmarshal([]byte(call("POST", "/streams/sales/events", string(body), 200)), &out); err != nil {
				t.Fatal(err)
			}
			for _, r := range out.Ended {
				sums = append(sums, r.Sum)
			}
			for _, e := range out.Late {
				late = append(late, e.Value)
			}
		}
		if len(sums) != 3 || sums[0] != 70 || sums[1] != 140 || sums[2] != 70 || len(late) != 1 || late[0] != 80 {
			t.Errorf("sums %v, late %v", sums, late)
		}
		want := `{"results":[{"start":"2026-01-01T12:00:00Z","end":"2026-01-01T12:01:00Z","key":"shop","count":3,"sum":70},`
		if got := call("GET", "/streams/sales/results", "", 200); !strings.HasPrefix(got, want) {
			t.Errorf("got %s", got)
		}
	}
	call("GET", "/health", "", 200)
}

func TestServer_SaysWhatIsWrong(t *testing.T) {
	call := start(t)
	call("POST", "/streams/sales/events", `{"events":[]}`, 404)
	call("GET", "/streams/sales/results", "", 404)
	call("PUT", "/streams/sales", `no JSON`, 400)
	call("PUT", "/streams/sales", `{"sizeSeconds":0}`, 400)
	call("PUT", "/streams/sales", `{"sizeSeconds":10,"stepSeconds":20}`, 400)
	call("PUT", "/streams/sales", `{"sizeSeconds":86400,"stepSeconds":1}`, 400)
	call("PUT", "/streams/sales", `{"sizeSeconds":99999999999}`, 400)
	call("PUT", "/streams/sales", `{}`, 200)
	call("POST", "/streams/sales/events", `{"events":[{"time":"yesterday"}]}`, 400)
	call("POST", "/streams/sales/events", `{"events":"`+strings.Repeat("x", 1<<20)+`"}`, 413)
}
