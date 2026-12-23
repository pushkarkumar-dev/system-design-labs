package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/pushkar1005/system-design-labs/labs/observability/pkg/obs"
	"github.com/pushkar1005/system-design-labs/labs/observability/pkg/shop"
)

func start(t *testing.T, v obs.Version) (call func(method, path, body string, into any) int) {
	t.Helper()
	store, err := shop.Open(v, obs.NewJumpClock())
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(routes(v, store.Gateway))
	t.Cleanup(func() { server.Close(); store.Close() })
	return func(method, path, body string, into any) int {
		t.Helper()
		r, _ := http.NewRequest(method, server.URL+path, strings.NewReader(body))
		res, err := http.DefaultClient.Do(r)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		if into != nil {
			if err := json.NewDecoder(res.Body).Decode(into); err != nil {
				t.Fatalf("%s %s: %v", method, path, err)
			}
		}
		return res.StatusCode
	}
}

func TestFromTheBarToTheTraceToTheService(t *testing.T) {
	v := obs.NewTracing(obs.NewHistogram(obs.Borders), obs.NewLog(io.Discard, 100), obs.RandomID)
	call := start(t, v)
	call("POST", "/buy?customer=ana&item=bread", "", nil)
	call("POST", "/buy?customer=fay&item=cake", "", nil)

	var bars []bar
	call("GET", "/bars?service=gateway", "", &bars)
	if bars[1].Count != 1 || bars[8].Count != 1 || bars[8].Upto != 2500 {
		t.Fatalf("bars %+v", bars)
	}
	var pieces []piece
	call("GET", "/traces/"+bars[8].Trace, "", &pieces)
	if len(pieces) != 3 || pieces[0].Customer != "fay" || pieces[2].Service != "stock" || pieces[2].Own != 1997 {
		t.Errorf("trace %+v", pieces)
	}
	var lines []obs.Request
	call("GET", "/log?customer=fay", "", &lines)
	if len(lines) != 2 {
		t.Errorf("lines %+v", lines)
	}
}

// Before the fix, every scrape and every health check was counted as a request.
func TestOnlyCustomersAreCounted(t *testing.T) {
	v := obs.NewAverage()
	call := start(t, v)
	call("POST", "/buy?customer=ana&item=bread", "", nil)
	for i := 0; i < 5; i++ {
		call("GET", "/health", "", nil)
		call("GET", "/metrics", "", nil)
	}
	if got := v.Mean("gateway"); got != 10 {
		t.Errorf("the average is %g ms, want 10: somebody else was counted", got)
	}
}

func TestAnotherProgramCanAddItsPiece(t *testing.T) {
	v := obs.NewTracing(obs.NewHistogram(obs.Borders), obs.NewLog(io.Discard, 100), obs.RandomID)
	call := start(t, v)
	good := `{"time":"2026-01-05T09:00:00Z","service":"web","status":200,"ms":12.5,"customer":"ana",
		"trace":"4bf92f3577b34da6a3ce929d0e0e4736","span":"00f067aa0ba902b7","parent":null}`
	if status := call("POST", "/spans", good, nil); status != 202 {
		t.Errorf("a good piece got a %d", status)
	}
	for _, bad := range []string{`{}`, `hello`, strings.Replace(good, "4bf9", "zzzz", 1), strings.Repeat(" ", 20_000) + good} {
		if status := call("POST", "/spans", bad, nil); status != 400 {
			t.Errorf("%.40q got a %d", bad, status)
		}
	}
	var pieces []piece
	call("GET", "/traces/4bf92f3577b34da6a3ce929d0e0e4736", "", &pieces)
	if len(pieces) != 1 || pieces[0].Service != "web" {
		t.Errorf("trace %+v", pieces)
	}
}
