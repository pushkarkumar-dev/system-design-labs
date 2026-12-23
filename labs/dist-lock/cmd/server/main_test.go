package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/alicebob/miniredis/v2"
	"github.com/redis/go-redis/v9"

	"github.com/pushkar1005/system-design-labs/labs/dist-lock/pkg/v2"
	"github.com/pushkar1005/system-design-labs/labs/dist-lock/pkg/v3"
)

func ask(t *testing.T, server http.Handler, method, path, body string) string {
	t.Helper()
	w := httptest.NewRecorder()
	server.ServeHTTP(w, httptest.NewRequest(method, path, strings.NewReader(body)))
	text, _ := io.ReadAll(w.Body)
	if w.Code != 200 {
		return http.StatusText(w.Code)
	}
	return strings.TrimSpace(string(text))
}

// The same talk with the locks in memory and in Redis.
func TestTwoWorkersOverHTTP(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	small := miniredis.RunT(t)
	client := redis.NewClient(&redis.Options{Addr: small.Addr()})
	defer client.Close()

	for name, locks := range map[string]locker{
		"v2": inMemory{v2.NewLocks(func() time.Time { return now })},
		"v3": v3.NewLocks(client),
	} {
		server := newServer(locks, v2.NewDatabase())
		for i, step := range []struct{ method, path, body, want string }{
			{"POST", "/locks/account", `{"ttl_ms":5000}`, `{"token":1}`},
			{"GET", "/data/account?token=1", ``, `{"value":0}`},
			{"PUT", "/data/account", `{"token":1,"value":100}`, `{"value":100}`},
			{"POST", "/locks/account", `{"ttl_ms":5000}`, `Conflict`},
			{"POST", "/locks/account/renew", `{"token":1,"ttl_ms":5000}`, `{"ok":true}`},
			{"sleep", "", "", ""},
			{"POST", "/locks/account/renew", `{"token":1,"ttl_ms":5000}`, `{"ok":false}`},
			{"POST", "/locks/account", `{"ttl_ms":5000}`, `{"token":2}`},
			{"GET", "/data/account?token=2", ``, `{"value":100}`},
			{"PUT", "/data/account", `{"token":1,"value":90}`, `Conflict`},
			{"GET", "/data/account?token=1", ``, `Conflict`},
			{"DELETE", "/locks/account", `{"token":1}`, `{"ok":false}`},
			{"DELETE", "/locks/account", `{"token":2}`, `{"ok":true}`},
			{"GET", "/data/account", ``, `Bad Request`},
			{"PUT", "/data/account", `ninety`, `Bad Request`},
			{"GET", "/health", ``, `{"status":"ok"}`},
		} {
			if step.method == "sleep" {
				now = now.Add(5 * time.Second)
				small.FastForward(5 * time.Second)
				continue
			}
			if got := ask(t, server, step.method, step.path, step.body); got != step.want {
				t.Errorf("%s step %d, %s %s %s: got %s, want %s", name, i, step.method, step.path, step.body, got, step.want)
			}
		}
	}
}

func TestRedisIsAway(t *testing.T) {
	small := miniredis.RunT(t)
	client := redis.NewClient(&redis.Options{Addr: small.Addr(), MaxRetries: -1})
	defer client.Close()
	small.Close()
	server := newServer(v3.NewLocks(client), v2.NewDatabase())
	if got := ask(t, server, "POST", "/locks/account", `{}`); got != "Bad Gateway" {
		t.Errorf("nobody can know who has the lock, but the answer is %s", got)
	}
}
