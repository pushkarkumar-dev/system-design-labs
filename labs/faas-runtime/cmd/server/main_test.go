package main

import (
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/faas-runtime/pkg/faas"
)

func small() faas.Function {
	f := faas.Primes(100)
	f.Timeout = 300 * time.Millisecond
	return f
}

func TestMain(m *testing.M) {
	faas.RoomMain(small()) // a room is this test program, started once more
	os.Exit(m.Run())
}

func TestOverHTTP(t *testing.T) {
	runtime, err := faas.NewRuntime(1, small(), faas.Processes{}, time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	defer runtime.Close()
	h := handler(map[string]*faas.Runtime{"primes": runtime})
	for _, c := range []struct {
		method, path, body string
		code               int
		contains           string
	}{
		{"POST", "/invoke/primes", "7", 200, "7 is a prime, ticket "},
		{"POST", "/invoke/primes", "9", 200, "9 is not a prime, ticket "},
		{"POST", "/invoke/primes", "hang", 504, "too long"},
		{"POST", "/invoke/primes", "crash", 502, "crashed"},
		{"POST", "/invoke/other", "7", 404, "no function"},
		{"GET", "/stats/other", "", 404, "no function"},
		{"GET", "/stats/primes", "", 200, `"calls":4,"cold":2,"crashes":1`},
	} {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(c.method, c.path, strings.NewReader(c.body)))
		if w.Code != c.code || !strings.Contains(w.Body.String(), c.contains) {
			t.Errorf("%s %s %q: %d %s, want %d with %q", c.method, c.path, c.body, w.Code, w.Body, c.code, c.contains)
		}
	}
}
