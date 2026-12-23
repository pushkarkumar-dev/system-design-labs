package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/rate-limiter/pkg/ratelimit"
)

func server(t *testing.T, version int) func(url string) *httptest.ResponseRecorder {
	limiters := map[string]ratelimit.Limiter{}
	for tier, limit := range map[string]int{"free": 10, "premium": 1000} {
		l, err := newLimiter(version, limit, "127.0.0.1:1", time.Second, true)
		if err != nil {
			t.Fatal(err)
		}
		limiters[tier] = l
	}
	now := time.Unix(1_800_000_000, 0).Add(15500 * time.Millisecond)
	handler := newHandler(limiters, func() time.Time { return now })
	return func(url string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, httptest.NewRequest(http.MethodGet, url, nil))
		return w
	}
}

func body(w *httptest.ResponseRecorder) string { return strings.TrimSpace(w.Body.String()) }

func TestTheEleventhRequestIsRefused(t *testing.T) {
	// 15.5 s into the minute: v0 waits for the next minute, v1 for one token
	// (6 s), v2 until second 15 has left the window.
	for version, wait := range map[int]string{0: "45", 1: "6", 2: "61"} {
		get := server(t, version)
		for i := range 10 {
			if w := get("/check?key=ana"); w.Code != 200 {
				t.Fatalf("v%d, request %d: %d %s", version, i+1, w.Code, body(w))
			}
		}
		w := get("/check?key=ana")
		if w.Code != 429 || w.Header().Get("Retry-After") != wait {
			t.Errorf("v%d: want 429 and %s s, got %d and %q", version, wait, w.Code, w.Header().Get("Retry-After"))
		}
		if want := `{"allowed":false,"remaining":0,"retry_after":` + wait + `}`; body(w) != want {
			t.Errorf("v%d: want %s, got %s", version, want, body(w))
		}
		// A client that reads the type does not understand the answer otherwise.
		if got := w.Header().Get("Content-Type"); got != "application/json" {
			t.Errorf("v%d: the 429 is %q, want application/json", version, got)
		}
	}
}

func TestTiersCountAlone(t *testing.T) {
	get := server(t, 2)
	for range 10 {
		get("/check?key=ana&tier=free")
	}
	if w := get("/check?key=ana&tier=premium"); body(w) != `{"allowed":true,"remaining":999,"retry_after":0}` {
		t.Errorf("premium: %d %s", w.Code, body(w))
	}
}

func TestQuestionsThatMakeNoSense(t *testing.T) {
	get := server(t, 2)
	for _, url := range []string{"/check", "/check?tier=free", "/check?key=ana&tier=gold"} {
		if w := get(url); w.Code != 400 {
			t.Errorf("%s: want 400, got %d %s", url, w.Code, body(w))
		}
	}
}

func TestWithoutRedisTheServerStillAnswers(t *testing.T) {
	get := server(t, 3) // nothing listens on port 1
	if w := get("/check?key=ana"); w.Code != 200 {
		t.Errorf("want 200, got %d %s", w.Code, body(w))
	}
}
