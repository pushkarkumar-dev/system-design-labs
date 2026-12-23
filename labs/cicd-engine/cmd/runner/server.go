package main

import (
	"encoding/json"
	"mime"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"

	"github.com/pushkar1005/system-design-labs/labs/cicd-engine/pkg/cicd"
)

// keep is how many reports the server remembers.
const keep = 100

type answer struct {
	ID string `json:"id"`
	cicd.Report
}

// routes is the API: send a pipeline and wait for its report, or read an old
// report again. Whoever hangs up cancels the run.
func routes(engine cicd.Engine) http.Handler {
	var mu sync.Mutex
	var last int
	reports := map[string]answer{}

	mux := http.NewServeMux()
	mux.HandleFunc("POST /pipelines", func(w http.ResponseWriter, r *http.Request) {
		// A website that is open in a browser on this machine can send a POST to
		// us. It cannot call the body JSON without asking first, and we never
		// say yes. So without this check, any website could run commands here.
		if kind, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); kind != "application/json" {
			http.Error(w, "send it with Content-Type: application/json", http.StatusUnsupportedMediaType)
			return
		}
		var pipeline cicd.Pipeline
		body := http.MaxBytesReader(w, r.Body, 10<<20)
		if err := json.NewDecoder(body).Decode(&pipeline); err != nil {
			http.Error(w, "this is no pipeline: "+err.Error(), http.StatusBadRequest)
			return
		}
		report, err := engine.Run(r.Context(), pipeline)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		mu.Lock()
		last++
		done := answer{ID: strconv.Itoa(last), Report: report}
		reports[done.ID] = done
		delete(reports, strconv.Itoa(last-keep))
		mu.Unlock()
		send(w, done)
	})
	mux.HandleFunc("GET /pipelines/{id}", func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		found, ok := reports[r.PathValue("id")]
		mu.Unlock()
		if !ok {
			http.NotFound(w, r)
			return
		}
		send(w, found)
	})
	return mux
}

// guard stops the other way in. A website can point a name of its own at
// 127.0.0.1, and then the browser lets it send what it likes. Such a request
// still carries that name, so a server for this machine only refuses it.
func guard(addr string, next http.Handler) http.Handler {
	if host, _, err := net.SplitHostPort(addr); err != nil || !onlyThisMachine(host) {
		return next // it listens for others too, and they use other names
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		host, _, err := net.SplitHostPort(r.Host)
		if err != nil {
			host = strings.Trim(r.Host, "[]") // there is no port
		}
		if host != "localhost" && host != "127.0.0.1" && host != "::1" {
			http.Error(w, "this server answers to localhost only", http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// onlyThisMachine says whether nobody else can reach what listens there.
func onlyThisMachine(host string) bool {
	return host == "localhost" || net.ParseIP(host).IsLoopback()
}

func send(w http.ResponseWriter, a answer) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(a)
}
