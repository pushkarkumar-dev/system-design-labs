// The gateway as a server.
//
//	go run ./cmd/server -addr 127.0.0.1:8080 -version v3 -max 10000
//
// A phone opens ws://127.0.0.1:8080/ws?room=tea&user=ann. It listens on this
// computer only: there is no login.
package main

import (
	"flag"
	"log"
	"net/http"

	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/chat"
	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/trouble"
	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/v2"
)

func main() {
	addr := flag.String("addr", "127.0.0.1:8080", "where to listen")
	name := flag.String("version", "v3", "v0, v1, v2 or v3")
	max := flag.Int64("max", 10_000, "how many phones may be here at once")
	flag.Parse()

	for _, version := range trouble.Versions {
		if version.Name == *name {
			http.Handle("/ws", chat.Limit(*max, version.New(v2.PingEvery, v2.PongWait)))
			log.Printf("gateway %s listens on ws://%s/ws", *name, *addr)
			log.Fatal(http.ListenAndServe(*addr, nil))
		}
	}
	log.Fatalf("there is no version %q", *name)
}
