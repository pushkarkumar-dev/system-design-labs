// The cluster as a small web service, version 3 unless told otherwise.
//
// All nodes run in this one program, on the network of the package sim, and
// time passes as on the wall. Every node has a port of its own:
//
//	POST /command {"cmd":"SET x 1"}   answers when most nodes have it
//	GET  /state                       role, term, how far the log is safe
//	GET  /log                         the entries after the last snapshot
//	GET  /health
//
// Then break something. These work on every port:
//
//	POST /stop    this node is off, its memory is gone
//	POST /start   it starts again, with what is on its disk
//	POST /cut     its wires are cut
//	POST /heal    they are back
//
// Start it:
//
//	go run ./cmd/server --nodes 3 --base-port 8080
//	go run ./cmd/server --dir data        the disks are real files
//	go run ./cmd/server --version 0       to see what the other versions solve
//
// It listens on this computer only: there is no login.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"time"

	"dev.pushkar/raft/pkg/raft"
	"dev.pushkar/raft/pkg/sim"
)

// server owns the cluster. One lock is enough: a node needs microseconds for a
// message, and nobody waits for an answer while holding it.
type server struct {
	mu      sync.Mutex
	cluster *sim.Cluster
	patient time.Duration // how long a client waits for its OK
}

// run moves the clock of the cluster along with the real one.
func (s *server) run() {
	last := time.Now()
	for now := range time.Tick(2 * time.Millisecond) {
		ms := int(now.Sub(last).Milliseconds())
		last = last.Add(time.Duration(ms) * time.Millisecond)
		s.pass(min(ms, 100)) // a laptop that was asleep does not catch up hours
	}
}

func (s *server) pass(ms int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.cluster.Pass(ms)
}

type stateAnswer struct {
	ID          int    `json:"id"`
	State       string `json:"state"`
	Term        int    `json:"term"`
	Leader      int    `json:"leader"`      // 0: nobody that this node knows of
	CommitIndex int    `json:"commitIndex"` // up to here the log is safe
	LastIndex   int    `json:"lastIndex"`
	LogLen      int    `json:"logLen"` // entries after the snapshot
	IsLeader    bool   `json:"isLeader"`
}

type logEntry struct {
	Index int `json:"index"`
	raft.Entry
}

type commandAnswer struct {
	Committed bool   `json:"committed"`
	NodeID    int    `json:"nodeId"`
	Value     string `json:"value,omitempty"`
	Leader    int    `json:"leader,omitempty"`
	Error     string `json:"error,omitempty"`
}

// handler is the web side of one node.
func (s *server) handler(id int) http.Handler {
	mux := http.NewServeMux()

	// A node that is off does not answer. So there is an error and no state.
	look := func(show func(raft.State) any) http.HandlerFunc {
		return func(w http.ResponseWriter, _ *http.Request) {
			s.mu.Lock()
			defer s.mu.Unlock()
			if !s.cluster.IsUp(id) {
				answer(w, http.StatusServiceUnavailable, map[string]string{"error": "this node is off"})
				return
			}
			answer(w, http.StatusOK, show(s.cluster.State(id)))
		}
	}
	mux.HandleFunc("GET /state", look(func(n raft.State) any {
		return stateAnswer{
			ID: n.ID, State: n.Role.String(), Term: n.Term, Leader: n.Leader, CommitIndex: n.Committed,
			LastIndex: n.Last(), LogLen: len(n.Log) - 1, IsLeader: n.Role == raft.Leader,
		}
	}))
	mux.HandleFunc("GET /log", look(func(n raft.State) any {
		entries := []logEntry{}
		for i, e := range n.Log[1:] {
			entries = append(entries, logEntry{n.Snapshot.Index + 1 + i, e})
		}
		return entries
	}))
	mux.HandleFunc("GET /health", look(func(n raft.State) any {
		return map[string]any{"status": "ok", "nodeId": n.ID, "isLeader": n.Role == raft.Leader}
	}))
	mux.HandleFunc("POST /command", func(w http.ResponseWriter, r *http.Request) { s.command(w, r, id) })

	change := func(what func()) http.HandlerFunc {
		return func(w http.ResponseWriter, _ *http.Request) {
			s.mu.Lock()
			defer s.mu.Unlock()
			what()
			answer(w, http.StatusOK, map[string]any{"nodeId": id, "on": s.cluster.IsUp(id)})
		}
	}
	mux.HandleFunc("POST /stop", change(func() { s.cluster.Stop(id) }))
	mux.HandleFunc("POST /start", change(func() { s.cluster.Start(id) }))
	mux.HandleFunc("POST /cut", change(func() { s.cluster.Split(id) }))
	mux.HandleFunc("POST /heal", change(func() { s.cluster.Heal() }))
	return mux
}

// command waits until the entry is on most nodes. Without that there are two
// honest answers: "I do not lead", then nothing has happened, and "unknown".
// Nobody can say more about an entry that is still on its way.
func (s *server) command(w http.ResponseWriter, r *http.Request, id int) {
	var body struct {
		Cmd string `json:"cmd"`
	}
	err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&body)
	if err == nil {
		err = raft.Check(body.Cmd)
	}
	if err != nil {
		answer(w, http.StatusBadRequest, commandAnswer{NodeID: id, Error: err.Error()})
		return
	}

	s.mu.Lock()
	if !s.cluster.IsUp(id) {
		s.mu.Unlock()
		answer(w, http.StatusServiceUnavailable, commandAnswer{NodeID: id, Error: "this node is off"})
		return
	}
	request := s.cluster.Ask(id, body.Cmd)
	s.mu.Unlock()

	select {
	case <-request.Done:
	case <-time.After(s.patient):
	case <-r.Context().Done():
	}
	s.mu.Lock()
	s.cluster.Forget(request)
	a := request.Answer
	s.mu.Unlock()
	switch {
	case a.Yes:
		answer(w, http.StatusOK, commandAnswer{Committed: true, NodeID: id, Value: a.Value})
	case a.Kind == raft.Answer:
		answer(w, http.StatusServiceUnavailable, commandAnswer{NodeID: id, Leader: a.Leader, Error: "not the leader"})
	default:
		answer(w, http.StatusGatewayTimeout, commandAnswer{NodeID: id, Error: "unknown: it may still be carried out"})
	}
}

func answer(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(body); err != nil {
		log.Printf("answer: %v", err)
	}
}

func main() {
	nodes := flag.Int("nodes", 3, "how many nodes, 3 to 9")
	basePort := flag.Int("base-port", 8080, "the port of node 1, the others follow")
	version := flag.Int("version", 3, "which version of the lab, 0 to 3")
	dir := flag.String("dir", "", "keep the disks as files in this folder (versions 2 and 3)")
	flag.Parse()
	if *nodes < 3 || *nodes > 9 || *version < 0 || *version >= len(sim.Versions) {
		flag.Usage()
		os.Exit(2)
	}

	cluster := sim.New(*version, *nodes, uint32(time.Now().UnixNano()))
	if *dir != "" {
		if err := os.MkdirAll(*dir, 0o755); err != nil {
			log.Fatal(err)
		}
		for id := range cluster.Disks {
			cluster.Disks[id] = raft.FileDisk{Path: filepath.Join(*dir, fmt.Sprintf("node-%d.json", id))}
		}
	}
	cluster.StartAll()
	s := &server{cluster: cluster, patient: 3 * time.Second}

	for id := 1; id <= *nodes; id++ {
		address := fmt.Sprintf("127.0.0.1:%d", *basePort+id-1)
		log.Printf("node %d on http://%s", id, address)
		go func() { log.Fatal(http.ListenAndServe(address, s.handler(id))) }()
	}
	go s.run()

	leader := raft.Nobody
	for range time.Tick(20 * time.Millisecond) {
		s.mu.Lock()
		now := cluster.Leader()
		if now != leader && now != raft.Nobody {
			log.Printf("node %d leads in term %d", now, cluster.State(now).Term)
		}
		leader = now
		s.mu.Unlock()
	}
}
