// Every event against every version of the gateway.
//
//	go run ./cmd/demo
//
// To keep it short, a phone gets a ping every second and has one more second to
// answer. The real gateway takes 30 and 10.
package main

import (
	"fmt"
	"io"
	"log"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/trouble"
)

func main() {
	log.SetOutput(io.Discard)
	for _, event := range trouble.Events {
		fmt.Println(event.Name)
		for _, version := range trouble.Versions {
			w := trouble.New(version.New(time.Second, time.Second), 3*time.Second)
			fmt.Printf("  %s  %s\n", version.Name, event.Try(w))
			w.Stop()
		}
		fmt.Println()
	}
}
