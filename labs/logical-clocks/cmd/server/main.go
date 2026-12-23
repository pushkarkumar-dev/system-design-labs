// The server is one machine that has all the clocks. Send it a message with
// your stamps, and it answers with its own.
//
//	POST /message  {"from":"java", "text":"lunch?", "wall":1800000000000, "lamport":1,
//	                "vector":{"java":1}, "hybrid":{"wall":1800000000000,"counter":0}}
//	GET  /health
//
// The stamps of the answer are later than yours in every clock but the one on
// the wall. A message from too far in the future is refused with 409.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"sync"
	"time"

	"dev.pushkar/logical-clocks/pkg/v0"
	"dev.pushkar/logical-clocks/pkg/v1"
	"dev.pushkar/logical-clocks/pkg/v2"
	"dev.pushkar/logical-clocks/pkg/v3"
)

func main() {
	port := flag.Int("port", 8080, "listens on 127.0.0.1 only; 0 takes a free one")
	name := flag.String("name", "go", "the name of this machine; no other one may have it")
	flag.Parse()

	listener, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", *port))
	if err != nil {
		log.Fatal(err)
	}
	log.Printf("%s listens on http://%s", *name, listener.Addr())
	wall := func() int64 { return time.Now().UnixMilli() }
	log.Fatal(http.Serve(listener, newServer(*name, wall)))
}

// message is one line of text with the stamps of all four clocks.
type message struct {
	From    string         `json:"from"`
	Text    string         `json:"text"`
	Wall    int64          `json:"wall"`
	Lamport int            `json:"lamport"`
	Vector  map[string]int `json:"vector"`
	Hybrid  hybrid         `json:"hybrid"`
}

type hybrid struct {
	Wall    int64  `json:"wall"`
	Counter uint16 `json:"counter"`
}

type server struct {
	name    string
	mu      sync.Mutex // one message after the other, so that the four stamps belong together
	wall    *v0.Clock
	lamport *v1.Clock
	vector  *v2.Clock
	hybrid  *v3.Clock
}

func newServer(name string, wall func() int64) http.Handler {
	s := &server{name: name, wall: v0.New(name, wall), lamport: v1.New(name), vector: v2.New(name), hybrid: v3.New(name, wall)}
	mux := http.NewServeMux()
	mux.HandleFunc("POST /message", s.message)
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprintln(w, `{"status":"ok"}`)
	})
	return mux
}

func (s *server) message(w http.ResponseWriter, r *http.Request) {
	var got message
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&got); err != nil {
		http.Error(w, "this is not the JSON that I expect: "+err.Error(), http.StatusBadRequest)
		return
	}
	if got.From == "" || got.From == s.name {
		http.Error(w, "the sender needs a name of its own", http.StatusBadRequest)
		return
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	// the hybrid clock first: when it refuses the message, the others must not see it
	_, err := s.hybrid.Receive(v3.Stamp{Wall: got.Hybrid.Wall, Counter: got.Hybrid.Counter, Name: got.From})
	if err != nil {
		http.Error(w, err.Error(), http.StatusConflict)
		return
	}
	s.lamport.Receive(v1.Stamp{N: got.Lamport, Name: got.From})
	s.vector.Receive(v2.Stamp{Name: got.From, Seen: got.Vector})

	// the answer is the next event
	h := s.hybrid.Event()
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(message{
		From:    s.name,
		Text:    "read: " + got.Text,
		Wall:    s.wall.Event().Wall,
		Lamport: s.lamport.Event().N,
		Vector:  s.vector.Event().Seen,
		Hybrid:  hybrid{h.Wall, h.Counter},
	})
}
