// The machines of a content delivery network, to try them out by hand.
//
//	go run ./cmd/origin                       a slow website, on port 9000
//	go run ./cmd/edge -version 1 -cities 2    two machines, on ports 8080 and 8081
//	curl -i http://localhost:8080/news
//
// Two paths belong to the machine itself, the others to the website:
//
//	DELETE /edge/purge?url=/news    forget this page, in all cities
//	GET    /edge/stats              how the visitors of this city got their pages
//
// It listens on this computer only: there is no login, and nobody else should
// be able to empty the cache.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"sync"

	"github.com/pushkar1005/system-design-labs/labs/cdn-edge/pkg/cdn"
)

func main() {
	version := flag.Int("version", 1, "0 plain, 1 coalescing, 2 tiered")
	cities := flag.Int("cities", 1, "how many machines")
	port := flag.Int("port", 8080, "port of the first machine, the others get the next ones")
	room := flag.Int("room", 100, "room for copies in each machine, in megabytes")
	website := flag.String("origin", "http://localhost:9000", "the website behind the machines")
	flag.Parse()

	origin, err := url.Parse(*website)
	if err != nil || origin.Host == "" {
		log.Fatalf("%q is not the address of a website", *website)
	}
	if *version < 0 || *version > 2 || *cities < 1 || *room < 1 {
		log.Fatal("versions are 0 to 2, and there is at least one city and one megabyte")
	}

	network := cdn.NewNetwork(*version, *cities, *room<<20, http.DefaultTransport)
	for i, city := range network.Cities {
		addr := fmt.Sprintf("127.0.0.1:%d", *port+i)
		log.Printf("v%d, city %d: http://%s, in front of %s", *version, i, addr, origin)
		go func() { log.Fatal(http.ListenAndServe(addr, newServer(network, city, origin))) }()
	}
	select {}
}

func newServer(network *cdn.Network, city *cdn.Edge, origin *url.URL) http.Handler {
	var mu sync.Mutex
	stats := map[string]int{}
	visitors := cdn.Handler(city, origin)

	mux := http.NewServeMux()
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		visitors.ServeHTTP(w, r)
		how := w.Header().Get("X-Cache")
		if how == "" {
			how = "ERROR"
		}
		mu.Lock()
		defer mu.Unlock()
		stats[how]++
	})
	mux.HandleFunc("DELETE /edge/purge", func(w http.ResponseWriter, r *http.Request) {
		page := r.URL.Query().Get("url")
		if page == "" {
			http.Error(w, "which page? Say ?url=/news", http.StatusBadRequest)
			return
		}
		network.Purge(page)
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("GET /edge/stats", func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(stats)
	})
	return mux
}
