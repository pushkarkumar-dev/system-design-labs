// The registry on the network. The Java client in java-integration/ uses it.
//
//	go run ./cmd/server
//
// Watch the list in one terminal:
//
//	curl -N localhost:8080/services/payment/watch
//
// and be a server in another one. The entry is gone after 30 seconds, unless you
// send the same line again:
//
//	curl -X PUT localhost:8080/services/payment/pay-1 -d '{"addr":"10.0.0.1:8080"}'
package main

import (
	"flag"
	"fmt"
	"log"
	"net/http"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/service-discovery/pkg/discovery"
)

func main() {
	port := flag.Int("port", 8080, "HTTP port")
	ttl := flag.Duration("ttl", discovery.TTL, "how long an entry lives without a heartbeat")
	flag.Parse()

	registry := discovery.NewWatchRegistry(*ttl, time.Now)
	go func() {
		for range time.Tick(discovery.SweepEvery) {
			registry.Sweep()
		}
	}()

	addr := fmt.Sprintf("127.0.0.1:%d", *port)
	log.Printf("registry on %s, an entry lives %s", addr, *ttl)
	log.Fatal(http.ListenAndServe(addr, discovery.Handler(registry)))
}
