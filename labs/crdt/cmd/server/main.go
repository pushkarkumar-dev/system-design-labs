// The server is one more phone. It has its own copy of the shopping list, and
// it syncs with everybody who sends theirs. Nobody has to wait for it: the
// phones change their own lists while it is away.
//
//	GET  /list                       its copy
//	POST /add     {"item":"milk"}    change its copy
//	POST /remove  {"item":"milk"}
//	POST /sync    the copy of another phone; the answer is the copy of the server
//	GET  /health
//
// It keeps the list in memory only. So after a restart it is a new phone, and it
// needs a new name: see "What goes wrong" in pkg/v3.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"math/rand/v2"
	"net"
	"net/http"
	"sync"

	"github.com/pushkar1005/system-design-labs/labs/crdt/pkg/v3"
)

func main() {
	port := flag.Int("port", 8090, "listens on 127.0.0.1 only; 0 takes a free one")
	flag.Parse()

	name := fmt.Sprintf("server-%08x", rand.Uint32())
	listener, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", *port))
	if err != nil {
		log.Fatal(err)
	}
	log.Printf("%s listens on http://%s", name, listener.Addr())
	log.Fatal(http.Serve(listener, newServer(name)))
}

type server struct {
	mu   sync.Mutex // many requests at once, but one list
	list *v3.List
}

func newServer(name string) http.Handler {
	s := &server{list: v3.New(name)}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /list", func(w http.ResponseWriter, r *http.Request) {
		s.answer(w, func() error { return nil })
	})
	mux.HandleFunc("POST /add", s.change((*v3.List).Add))
	mux.HandleFunc("POST /remove", s.change((*v3.List).Remove))
	mux.HandleFunc("POST /sync", s.sync)
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprintln(w, `{"status":"ok"}`)
	})
	return mux
}

func (s *server) change(what func(l *v3.List, item string)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var body struct{ Item string }
		if !read(w, r, &body) {
			return
		}
		if body.Item == "" {
			http.Error(w, "which item?", http.StatusBadRequest)
			return
		}
		s.answer(w, func() error {
			what(s.list, body.Item)
			return nil
		})
	}
}

func (s *server) sync(w http.ResponseWriter, r *http.Request) {
	other := v3.New("")
	if !read(w, r, other) {
		return
	}
	s.answer(w, func() error {
		if err := s.list.Check(other); err != nil {
			return err
		}
		s.list.Merge(other)
		return nil
	})
}

// answer changes the list and sends it back, or says why it cannot.
func (s *server) answer(w http.ResponseWriter, change func() error) {
	s.mu.Lock()
	err := change()
	body, _ := json.Marshal(s.list)
	s.mu.Unlock()
	if err != nil {
		http.Error(w, err.Error(), http.StatusConflict)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Write(append(body, '\n'))
}

func read(w http.ResponseWriter, r *http.Request, into any) bool {
	err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(into)
	if err != nil {
		http.Error(w, "this is not the JSON that I expect: "+err.Error(), http.StatusBadRequest)
	}
	return err == nil
}
