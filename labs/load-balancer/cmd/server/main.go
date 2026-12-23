// The load balancer as a program. It stands in front of servers that are already
// running.
//
//	go run ./cmd/server -servers http://127.0.0.1:8081,http://127.0.0.1:8082
//
// GET /admin/servers shows how the servers are doing. All other requests go on to
// one of them.
package main

import (
	"encoding/json"
	"flag"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/load-balancer/pkg/lb"
)

func main() {
	addr := flag.String("addr", "127.0.0.1:8080", "where the balancer listens")
	list := flag.String("servers", "http://127.0.0.1:8081,http://127.0.0.1:8082,http://127.0.0.1:8083",
		"the servers behind it, with commas between them")
	version := flag.String("version", "v3", "v0, v1, v2 or v3")
	flag.Parse()

	balancer, err := lb.New(*version, strings.Split(*list, ",")...)
	if err != nil {
		log.Fatal(err)
	}
	proxy := lb.NewProxy(balancer)

	routes := http.NewServeMux()
	routes.HandleFunc("GET /admin/servers", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(proxy.Servers())
	})
	routes.Handle("/", proxy)

	server := &http.Server{Addr: *addr, Handler: routes, ReadHeaderTimeout: 10 * time.Second}
	log.Printf("balancer %s listens on %s, in front of %s", *version, *addr, *list)
	log.Fatal(server.ListenAndServe())
}
