// The server puts the lock server and the database of this lab into one
// program, so that workers in other programs can use them.
//
//	POST   /locks/{key}         {"ttl_ms":5000}              {"token":7}, or 409: somebody has the lock
//	POST   /locks/{key}/renew   {"token":7,"ttl_ms":5000}    {"ok":true}, or false when it is too late
//	DELETE /locks/{key}         {"token":7}                  {"ok":true}, or false when it is too late
//	GET    /data/{key}?token=7                               {"value":100}, or 409: the token is too old
//	PUT    /data/{key}          {"token":7,"value":90}       {"value":90}, or 409: the token is too old
//	GET    /health
//
// With -redis host:port the locks are in Redis (v3). Without it they are in the
// memory of this program (v2). The database is always in memory.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"strconv"
	"time"

	"github.com/redis/go-redis/v9"

	"github.com/pushkar1005/system-design-labs/labs/dist-lock/pkg/v2"
	"github.com/pushkar1005/system-design-labs/labs/dist-lock/pkg/v3"
)

func main() {
	port := flag.Int("port", 8080, "listens on 127.0.0.1 only; 0 takes a free one")
	redisAddr := flag.String("redis", "", "host:port of a Redis for the locks; empty means in memory")
	flag.Parse()

	var locks locker = inMemory{v2.NewLocks(time.Now)}
	if *redisAddr != "" {
		client := redis.NewClient(&redis.Options{Addr: *redisAddr})
		if err := client.Ping(context.Background()).Err(); err != nil {
			log.Fatal(err)
		}
		locks = v3.NewLocks(client)
	}
	listener, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", *port))
	if err != nil {
		log.Fatal(err)
	}
	log.Printf("listening on http://%s", listener.Addr())
	log.Fatal(http.Serve(listener, newServer(locks, v2.NewDatabase())))
}

// locker is what v2 and v3 have in common.
type locker interface {
	Acquire(ctx context.Context, key string, ttl time.Duration) (token int64, ok bool, err error)
	Renew(ctx context.Context, key string, token int64, ttl time.Duration) (bool, error)
	Release(ctx context.Context, key string, token int64) (bool, error)
}

type inMemory struct{ locks *v2.Locks }

func (m inMemory) Acquire(_ context.Context, key string, ttl time.Duration) (int64, bool, error) {
	token, ok := m.locks.Acquire(key, ttl)
	return token, ok, nil
}

func (m inMemory) Renew(_ context.Context, key string, token int64, ttl time.Duration) (bool, error) {
	return m.locks.Renew(key, token, ttl), nil
}

func (m inMemory) Release(_ context.Context, key string, token int64) (bool, error) {
	return m.locks.Release(key, token), nil
}

type request struct {
	Token int64 `json:"token"`
	TTL   int64 `json:"ttl_ms"`
	Value int   `json:"value"`
}

func (r request) ttl() time.Duration {
	if r.TTL <= 0 {
		return 5 * time.Second
	}
	return time.Duration(r.TTL) * time.Millisecond
}

func newServer(locks locker, db *v2.Database) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /locks/{key}", with(func(w http.ResponseWriter, r *http.Request, body request) {
		token, ok, err := locks.Acquire(r.Context(), r.PathValue("key"), body.ttl())
		if err == nil && !ok {
			http.Error(w, "somebody has the lock", http.StatusConflict)
			return
		}
		answer(w, map[string]int64{"token": token}, err)
	}))
	mux.HandleFunc("POST /locks/{key}/renew", with(func(w http.ResponseWriter, r *http.Request, body request) {
		ok, err := locks.Renew(r.Context(), r.PathValue("key"), body.Token, body.ttl())
		answer(w, map[string]bool{"ok": ok}, err)
	}))
	mux.HandleFunc("DELETE /locks/{key}", with(func(w http.ResponseWriter, r *http.Request, body request) {
		ok, err := locks.Release(r.Context(), r.PathValue("key"), body.Token)
		answer(w, map[string]bool{"ok": ok}, err)
	}))
	mux.HandleFunc("PUT /data/{key}", with(func(w http.ResponseWriter, r *http.Request, body request) {
		err := db.Save(r.PathValue("key"), body.Value, body.Token)
		answer(w, map[string]int{"value": body.Value}, err)
	}))
	mux.HandleFunc("GET /data/{key}", func(w http.ResponseWriter, r *http.Request) {
		token, err := strconv.ParseInt(r.URL.Query().Get("token"), 10, 64)
		if err != nil {
			http.Error(w, "token is missing", http.StatusBadRequest)
			return
		}
		value, err := db.Read(r.PathValue("key"), token)
		answer(w, map[string]int{"value": value}, err)
	})
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
		answer(w, map[string]string{"status": "ok"}, nil)
	})
	return mux
}

func with(do func(w http.ResponseWriter, r *http.Request, body request)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var body request
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<16)).Decode(&body); err != nil {
			http.Error(w, "this is not the JSON that I expect: "+err.Error(), http.StatusBadRequest)
			return
		}
		do(w, r, body)
	}
}

func answer(w http.ResponseWriter, body any, err error) {
	switch {
	case errors.Is(err, v2.ErrOldToken):
		http.Error(w, err.Error(), http.StatusConflict)
	case err != nil:
		http.Error(w, err.Error(), http.StatusBadGateway) // Redis does not answer
	default:
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(body)
	}
}
