// The rate limiter as a small HTTP server. Other programs ask it before they
// do any work.
//
//	GET /check?key=ana&tier=free
//	    200 {"allowed":true,"remaining":99,"retry_after":0}
//	    429 {"allowed":false,"remaining":0,"retry_after":12}
//	GET /health
//	    200 {"status":"ok"}
//
// Usage:
//
//	go run ./cmd/server -version 2 -limit 100 -port 8080
//	go run ./cmd/server -version 3 -redis localhost:6379 -fail-open=false
//
// The tier decides about the limit, so the program that asks has to know the
// tier of its customer. Never take it from the customer's own request.
//
// It listens on this computer only: there is no login.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net/http"
	"strconv"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/rate-limiter/pkg/ratelimit"
)

func main() {
	version := flag.Int("version", 2, "0 fixed window, 1 token bucket, 2 sliding window, 3 shared in Redis")
	limit := flag.Int("limit", 100, "requests per minute for the free tier; basic gets 10 times, premium 100 times as many")
	redis := flag.String("redis", "localhost:6379", "address of Redis, for version 3")
	patience := flag.Duration("patience", 50*time.Millisecond, "how long version 3 waits for Redis")
	failOpen := flag.Bool("fail-open", true, "what version 3 does then: let everybody in (true) or nobody (false)")
	port := flag.Int("port", 8080, "port")
	flag.Parse()
	if *limit < 1 {
		log.Fatal("the limit has to be 1 or more")
	}

	limiters := map[string]ratelimit.Limiter{}
	for tier, limit := range map[string]int{"free": *limit, "basic": 10 * *limit, "premium": 100 * *limit} {
		l, err := newLimiter(*version, limit, *redis, *patience, *failOpen)
		if err != nil {
			log.Fatal(err)
		}
		limiters[tier] = l
	}

	addr := fmt.Sprintf("127.0.0.1:%d", *port)
	log.Printf("version %d, %d requests per minute, listening on http://%s", *version, *limit, addr)
	log.Fatal(http.ListenAndServe(addr, newHandler(limiters, clock())))
}

func newLimiter(version, limit int, redis string, patience time.Duration, failOpen bool) (ratelimit.Limiter, error) {
	switch version {
	case 0:
		return ratelimit.NewFixedWindow(limit), nil
	case 1:
		return ratelimit.NewTokenBucket(limit, limit), nil
	case 2:
		return ratelimit.NewSlidingWindow(limit), nil
	case 3:
		return ratelimit.NewSharedWindow(redis, limit, patience, failOpen), nil
	}
	return nil, fmt.Errorf("there is no version %d", version)
}

// clock is a clock that only goes forward, also when somebody sets the time of
// the computer back: it adds the time since the start to the time of the start.
func clock() func() time.Time {
	start := time.Now()
	return func() time.Time { return start.Add(time.Since(start)) }
}

type checkResponse struct {
	Allowed    bool `json:"allowed"`
	Remaining  int  `json:"remaining"`
	RetryAfter int  `json:"retry_after"` // whole seconds
}

func newHandler(limiters map[string]ratelimit.Limiter, now func() time.Time) http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /check", func(w http.ResponseWriter, r *http.Request) {
		key, tier := r.URL.Query().Get("key"), r.URL.Query().Get("tier")
		if tier == "" {
			tier = "free"
		}
		limiter, known := limiters[tier]
		if key == "" || !known {
			http.Error(w, "need a key, and a tier that exists", http.StatusBadRequest)
			return
		}

		answer := limiter.Allow(tier+":"+key, now())
		if answer.Err != nil {
			log.Printf("nobody counted this request, allowed=%v: %v", answer.Allowed, answer.Err)
		}
		if answer.Allowed {
			writeJSON(w, http.StatusOK, checkResponse{Allowed: true, Remaining: answer.Remaining})
			return
		}
		// Retry-After has whole seconds only. Round up: a client that comes
		// back a moment too early gets another no.
		seconds := max(1, int((answer.RetryAfter+time.Second-1)/time.Second))
		w.Header().Set("Retry-After", strconv.Itoa(seconds))
		writeJSON(w, http.StatusTooManyRequests, checkResponse{RetryAfter: seconds})
	})

	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	return mux
}

// writeJSON sets the headers before the status. After WriteHeader they are
// already on their way, and a header that is set later is dropped silently.
func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(body)
}
