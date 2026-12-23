package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
)

func ask(t *testing.T, h http.Handler, method, path, body string, want int, answer any) {
	t.Helper()
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest(method, path, strings.NewReader(body)))
	if w.Code != want {
		t.Errorf("%s %s: status %d, want %d: %s", method, path, w.Code, want, w.Body)
		return
	}
	if answer != nil {
		if err := json.Unmarshal(w.Body.Bytes(), answer); err != nil {
			t.Errorf("%s %s: %v in %s", method, path, err, w.Body)
		}
	}
}

func five(t *testing.T) http.Handler {
	h := newServer(100, 2).routes()
	for i := 1; i <= 5; i++ {
		ask(t, h, "POST", "/nodes", fmt.Sprintf(`{"name":"cache.0%d","addr":"10.0.0.%d:6379"}`, i, i), 201, nil)
	}
	return h
}

func TestRoute(t *testing.T) {
	h := newServer(100, 2).routes()
	ask(t, h, "GET", "/route?key=a", "", 503, nil)

	h = five(t)
	var got routeResponse
	ask(t, h, "GET", "/route?key=user:42", "", 200, &got)
	if got.Node == "" || got.Addr == "" || len(got.Copies) != 1 || got.Copies[0].Node == got.Node {
		t.Errorf("want a server and one copy on another server, got %+v", got)
	}
	ask(t, h, "GET", "/route", "", 400, nil)
}

func TestAServerComesBackWithANewAddress(t *testing.T) {
	h := newServer(100, 1).routes()
	ask(t, h, "POST", "/nodes", `{"name":"cache.01","addr":"10.0.0.1:6379"}`, 201, nil)
	ask(t, h, "POST", "/nodes", `{"name":"cache.01","addr":"10.0.0.99:6379"}`, 200, nil)

	var got routeResponse
	ask(t, h, "GET", "/route?key=a", "", 200, &got)
	if got.Addr != "10.0.0.99:6379" {
		t.Errorf("requests still go to %s", got.Addr)
	}
}

func TestRemovingAServer(t *testing.T) {
	h := newServer(100, 1).routes()
	ask(t, h, "POST", "/nodes", `{"name":"rack1/cache.01","addr":"10.0.0.1:6379"}`, 201, nil)
	ask(t, h, "DELETE", "/nodes/rack1", "", 404, nil)
	ask(t, h, "DELETE", "/nodes/rack1%2Fcache.01", "", 200, nil)
	ask(t, h, "DELETE", "/nodes/rack1%2Fcache.01", "", 404, nil)
	ask(t, h, "GET", "/route?key=a", "", 503, nil)
}

func TestStatsCountEveryKeyOnceAndEveryServer(t *testing.T) {
	h := five(t)
	for range 100 {
		ask(t, h, "GET", "/route?key=popular", "", 200, nil)
	}
	var got statsResponse
	ask(t, h, "GET", "/stats", "", 200, &got)
	if got.Keys != 1 || got.Max != 1 || got.Min != 0 || len(got.KeysPerNode) != 5 {
		t.Errorf("one key and five servers, got %+v", got)
	}
}

// With -race this fails if a handler forgets the lock.
func TestManyAtOnce(t *testing.T) {
	h := five(t)
	var wg sync.WaitGroup
	for i := range 20 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			name := fmt.Sprintf("extra-%d", i)
			ask(t, h, "POST", "/nodes", fmt.Sprintf(`{"name":%q,"addr":"10.0.1.%d:6379"}`, name, i), 201, nil)
			ask(t, h, "GET", fmt.Sprintf("/route?key=%d", i), "", 200, nil)
			ask(t, h, "GET", "/stats", "", 200, nil)
			ask(t, h, "DELETE", "/nodes/"+name, "", 200, nil)
		}()
	}
	wg.Wait()
	var got map[string]any
	ask(t, h, "GET", "/health", "", 200, &got)
	if got["nodes"] != 5.0 {
		t.Errorf("five servers are left, health says %v", got["nodes"])
	}
}
