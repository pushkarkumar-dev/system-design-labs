// One node of the cluster, with a small HTTP API next to it. The Java client in
// java-integration/ talks to it.
//
//	GET  /members   the list of this node
//	GET  /health    how many of them are alive
//	POST /join      {"addr":"127.0.0.1:7946"}
//	GET  /stats     what this node has sent so far
//
// A cluster of three on one machine:
//
//	go run ./cmd/server --http-port 8080 --gossip-addr 127.0.0.1:7946
//	go run ./cmd/server --http-port 8081 --gossip-addr 127.0.0.1:7947 --join 127.0.0.1:7946
//	go run ./cmd/server --http-port 8082 --gossip-addr 127.0.0.1:7948 --join 127.0.0.1:7946
//
// Stop one of them and look at /members of another one.
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net/http"

	"dev.pushkar/gossip/pkg/swim"
)

func main() {
	httpPort := flag.Int("http-port", 8080, "port of the HTTP API")
	gossipAddr := flag.String("gossip-addr", "127.0.0.1:7946", "UDP address of this node, also its name")
	joinAddr := flag.String("join", "", "UDP address of a node that is in the cluster already")
	version := flag.String("version", "v3", "v0, v1, v2 or v3. All nodes of a cluster need the same one")
	flag.Parse()

	node, err := swim.Listen(*version, *gossipAddr)
	if err != nil {
		log.Fatal(err)
	}
	if *joinAddr != "" {
		if err := node.Join(*joinAddr); err != nil {
			log.Fatal(err)
		}
	}
	go node.Run(context.Background())

	addr := fmt.Sprintf("127.0.0.1:%d", *httpPort)
	log.Printf("node %s (%s), HTTP API on %s", node.Addr(), *version, addr)
	log.Fatal(http.ListenAndServe(addr, routes(node, *version)))
}

type statsResponse struct {
	SelfAddr     string `json:"selfAddr"`
	Version      string `json:"version"`
	MessagesSent int    `json:"messagesSent"`
	BytesSent    int    `json:"bytesSent"`
	SendErrors   int    `json:"sendErrors"`
	MemberCount  int    `json:"memberCount"`
	AliveCount   int    `json:"aliveCount"`
	SuspectCount int    `json:"suspectCount"`
	DeadCount    int    `json:"deadCount"`
}

func routes(node *swim.Process, version string) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /members", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, node.Members())
	})
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		count := countByStatus(node)
		writeJSON(w, map[string]any{
			"status":     "ok",
			"aliveCount": count[swim.Alive],
			"totalCount": len(node.Members()),
		})
	})
	mux.HandleFunc("POST /join", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Addr string `json:"addr"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Addr == "" {
			http.Error(w, `want {"addr":"host:port"}`, http.StatusBadRequest)
			return
		}
		if err := node.Join(body.Addr); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		writeJSON(w, map[string]string{"status": "joined", "peer": body.Addr})
	})
	mux.HandleFunc("GET /stats", func(w http.ResponseWriter, _ *http.Request) {
		count, sent := countByStatus(node), node.Stats()
		writeJSON(w, statsResponse{
			SelfAddr:     node.Addr(),
			Version:      version,
			MessagesSent: sent.Messages,
			BytesSent:    sent.Bytes,
			SendErrors:   sent.Failed,
			MemberCount:  count[swim.Alive] + count[swim.Suspect] + count[swim.Dead],
			AliveCount:   count[swim.Alive],
			SuspectCount: count[swim.Suspect],
			DeadCount:    count[swim.Dead],
		})
	})
	return mux
}

func countByStatus(node *swim.Process) map[swim.Status]int {
	count := map[swim.Status]int{}
	for _, m := range node.Members() {
		count[m.Status]++
	}
	return count
}

func writeJSON(w http.ResponseWriter, body any) {
	w.Header().Set("Content-Type", "application/json")
	if err := json.NewEncoder(w).Encode(body); err != nil {
		log.Printf("answer not sent: %v", err)
	}
}
