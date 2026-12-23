// A small slow website, so that the edge has something to stand in front of. It
// prints every question that arrives. Stop it with Ctrl+C to see what the edge
// does without it.
//
//	go run ./cmd/origin
//	go run ./cmd/origin -delay 3s -cache-control "max-age=5"
package main

import (
	"flag"
	"fmt"
	"log"
	"net/http"
	"sync/atomic"
	"time"
)

func main() {
	port := flag.Int("port", 9000, "port")
	delay := flag.Duration("delay", time.Second, "how long it needs for a page")
	cacheControl := flag.String("cache-control",
		"max-age=10, stale-while-revalidate=10, stale-if-error=60", "what caches may do with the page")
	flag.Parse()

	var asked atomic.Int64
	page := func(w http.ResponseWriter, r *http.Request) {
		log.Printf("question %d: %s %s", asked.Add(1), r.Method, r.URL.RequestURI())
		time.Sleep(*delay)
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.Header().Set("Cache-Control", *cacheControl)
		fmt.Fprintf(w, "%s, printed at %s\n", r.URL.Path, time.Now().Format(time.TimeOnly))
	}
	addr := fmt.Sprintf("127.0.0.1:%d", *port)
	log.Printf("the website is at http://%s", addr)
	log.Fatal(http.ListenAndServe(addr, http.HandlerFunc(page)))
}
