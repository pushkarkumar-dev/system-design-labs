// The ring (v3) as a small HTTP server, so that a program in any language can
// ask where a key belongs.
//
// Routes:
//
//	POST   /nodes         {"name":"cache.01","addr":"10.0.0.1:6379","weight":1}
//	                      adds a server, or changes its address or its weight
//	DELETE /nodes/{name}  takes a server out
//	GET    /route?key=a   {"node":"cache.01","addr":"10.0.0.1:6379","copies":[...]}
//	GET    /stats         how the keys that somebody asked for are spread
//	GET    /health        {"status":"ok","nodes":5}
//
// Usage:
//
//	go run ./cmd/server --port 8080 --vnodes 100 --copies 2
//
// It listens on this computer only: there is no login.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"maps"
	"math"
	"net/http"
	"slices"
	"sync"

	"dev.pushkar/consistent-hashing/pkg/ring"
)

// sampleSize is how many different keys /stats remembers.
const sampleSize = 10_000

type server struct {
	mu    sync.Mutex // guards everything below
	ring  *ring.CopyRing
	addrs map[string]string // name → address
	asked map[string]bool   // the first different keys, for /stats
}

func newServer(vnodes, copies int) *server {
	return &server{
		ring:  ring.NewCopyRing(vnodes, copies),
		addrs: map[string]string{},
		asked: map[string]bool{},
	}
}

func (s *server) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /nodes", s.addNode)
	mux.HandleFunc("DELETE /nodes/{name}", s.removeNode)
	mux.HandleFunc("GET /route", s.route)
	mux.HandleFunc("GET /stats", s.stats)
	mux.HandleFunc("GET /health", s.health)
	return mux
}

type nodeRequest struct {
	Name   string `json:"name"`
	Addr   string `json:"addr"`
	Weight int    `json:"weight"`
}

// addNode also takes a server that is there already: after a restart it can have
// a new address. Its keys stay, because only the name decides the marks.
func (s *server) addNode(w http.ResponseWriter, r *http.Request) {
	var req nodeRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid JSON: "+err.Error(), http.StatusBadRequest)
		return
	}
	if req.Name == "" || req.Addr == "" {
		http.Error(w, "name and addr are required", http.StatusBadRequest)
		return
	}

	s.mu.Lock()
	_, known := s.addrs[req.Name]
	s.addrs[req.Name] = req.Addr
	s.ring.Add(ring.Node{Name: req.Name, Weight: req.Weight})
	s.mu.Unlock()

	if known {
		writeJSON(w, http.StatusOK, map[string]string{"status": "changed", "name": req.Name})
		return
	}
	writeJSON(w, http.StatusCreated, map[string]string{"status": "added", "name": req.Name})
}

func (s *server) removeNode(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")

	s.mu.Lock()
	_, known := s.addrs[name]
	delete(s.addrs, name)
	s.ring.Remove(name)
	s.mu.Unlock()

	if !known {
		http.Error(w, "no server with this name", http.StatusNotFound)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "removed", "name": name})
}

type place struct {
	Node string `json:"node"`
	Addr string `json:"addr"`
}

type routeResponse struct {
	place          // the first server: read here
	Copies []place `json:"copies"` // the others, in the order to try them
}

func (s *server) route(w http.ResponseWriter, r *http.Request) {
	key := r.URL.Query().Get("key")
	if key == "" {
		http.Error(w, "the parameter key is required", http.StatusBadRequest)
		return
	}

	s.mu.Lock()
	places := []place{}
	for _, node := range s.ring.Owners(key) {
		places = append(places, place{Node: node, Addr: s.addrs[node]})
	}
	if len(s.asked) < sampleSize {
		s.asked[key] = true
	}
	s.mu.Unlock()

	if len(places) == 0 {
		http.Error(w, "no servers on the ring", http.StatusServiceUnavailable)
		return
	}
	writeJSON(w, http.StatusOK, routeResponse{place: places[0], Copies: places[1:]})
}

type statsResponse struct {
	Nodes       int            `json:"nodes"`
	Keys        int            `json:"keys"`
	KeysPerNode map[string]int `json:"keysPerNode"`
	StdDev      float64        `json:"stdDevCV"` // as a part of the average
	Min         int            `json:"min"`
	Max         int            `json:"max"`
}

func (s *server) stats(w http.ResponseWriter, _ *http.Request) {
	s.mu.Lock()
	names := slices.Collect(maps.Keys(s.addrs))
	keys := slices.Collect(maps.Keys(s.asked))
	load := ring.Load(s.ring, names, keys)
	s.mu.Unlock()

	resp := statsResponse{Nodes: len(names), Keys: len(keys), KeysPerNode: load}
	if len(load) > 0 {
		counts := slices.Collect(maps.Values(load))
		resp.Min, resp.Max = slices.Min(counts), slices.Max(counts)
		resp.StdDev = math.Round(ring.Spread(load)*1000) / 1000
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *server) health(w http.ResponseWriter, _ *http.Request) {
	s.mu.Lock()
	nodes := len(s.addrs)
	s.mu.Unlock()
	writeJSON(w, http.StatusOK, map[string]any{"status": "ok", "nodes": nodes})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		log.Printf("writing the answer: %v", err)
	}
}

func main() {
	port := flag.Int("port", 8080, "HTTP port")
	vnodes := flag.Int("vnodes", 100, "marks on the ring for every server")
	copies := flag.Int("copies", 2, "servers that have a key, the first one included")
	flag.Parse()

	addr := fmt.Sprintf("127.0.0.1:%d", *port)
	log.Printf("ring server on http://%s, %d marks for every server, %d copies", addr, *vnodes, *copies)
	log.Fatal(http.ListenAndServe(addr, newServer(*vnodes, *copies).routes()))
}
